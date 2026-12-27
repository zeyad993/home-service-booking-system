const express = require('express');
const { db } = require('../config/db');
const { authenticate, authorize } = require('../middleware/auth');
const { cleanText, slugify, isValidDateString } = require('../utils/validators');

const router = express.Router();

router.use(authenticate, authorize('admin'));

// GET /api/admin/stats
router.get('/stats', (req, res) => {
  const totalUsers = db.prepare('SELECT COUNT(*) AS count FROM users').get().count;
  const totalProviders = db.prepare("SELECT COUNT(*) AS count FROM users WHERE role = 'provider'").get().count;
  const totalCustomers = db.prepare("SELECT COUNT(*) AS count FROM users WHERE role = 'customer'").get().count;
  const totalServices = db.prepare('SELECT COUNT(*) AS count FROM services').get().count;
  const totalBookings = db.prepare('SELECT COUNT(*) AS count FROM bookings').get().count;
  const activePromos = db.prepare('SELECT COUNT(*) AS count FROM promo_codes WHERE is_active = 1').get().count;
  const avgRating =
    db.prepare('SELECT COALESCE(ROUND(AVG(rating), 2), 0) AS avg FROM reviews').get().avg;
  const totalRevenue =
    db
      .prepare(
        "SELECT COALESCE(ROUND(SUM(total_price), 2), 0) AS total FROM bookings WHERE status != 'cancelled' AND payment_status = 'paid'"
      )
      .get().total;

  const bookingsByStatus = db
    .prepare('SELECT status, COUNT(*) AS count FROM bookings GROUP BY status')
    .all();

  const revenueByCategory = db
    .prepare(
      `SELECT c.name, c.icon,
              COUNT(b.id) AS booking_count,
              COALESCE(ROUND(SUM(CASE WHEN b.status != 'cancelled' AND b.payment_status = 'paid' THEN b.total_price ELSE 0 END), 2), 0) AS revenue
       FROM categories c
       LEFT JOIN services s ON s.category_id = c.id
       LEFT JOIN bookings b ON b.service_id = s.id
       GROUP BY c.id
       ORDER BY revenue DESC, booking_count DESC`
    )
    .all();

  return res.json({
    stats: {
      totalUsers,
      totalProviders,
      totalCustomers,
      totalServices,
      totalBookings,
      totalRevenue,
      activePromos,
      avgRating,
      bookingsByStatus,
      revenueByCategory
    }
  });
});

// GET /api/admin/users
router.get('/users', (req, res) => {
  const { search = '', role = '' } = req.query;
  const conditions = [];
  const params = [];

  if (String(search).trim()) {
    conditions.push('(name LIKE ? OR email LIKE ? OR phone LIKE ?)');
    const like = `%${String(search).trim()}%`;
    params.push(like, like, like);
  }
  if (role && ['customer', 'provider', 'admin'].includes(role)) {
    conditions.push('role = ?');
    params.push(role);
  }

  const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const users = db
    .prepare(
      `SELECT id, name, email, phone, address, role, is_active, created_at
       FROM users
       ${whereClause}
       ORDER BY created_at DESC, id DESC`
    )
    .all(...params);

  return res.json({ users });
});

// PATCH /api/admin/users/:id/toggle
router.patch('/users/:id/toggle', (req, res) => {
  const userId = Number(req.params.id);
  if (userId === req.user.id) {
    return res.status(400).json({ error: 'You cannot deactivate your own admin account.' });
  }
  const user = db.prepare('SELECT id, is_active FROM users WHERE id = ?').get(userId);
  if (!user) {
    return res.status(404).json({ error: 'User not found.' });
  }

  const nextState = user.is_active ? 0 : 1;
  db.prepare('UPDATE users SET is_active = ? WHERE id = ?').run(nextState, userId);

  const updated = db
    .prepare('SELECT id, name, email, phone, address, role, is_active, created_at FROM users WHERE id = ?')
    .get(userId);
  return res.json({ user: updated });
});

// POST /api/admin/categories
router.post('/categories', (req, res) => {
  try {
    const { name, icon = '🔧', description = '' } = req.body || {};
    const trimmedName = cleanText(name, 60);
    const slug = slugify(trimmedName);

    if (!trimmedName || !slug) {
      return res.status(400).json({ error: 'Category name is required.' });
    }

    const exists = db
      .prepare('SELECT id FROM categories WHERE LOWER(name) = LOWER(?) OR slug = ?')
      .get(trimmedName, slug);
    if (exists) {
      return res.status(409).json({ error: 'A category with this name already exists.' });
    }

    const result = db
      .prepare('INSERT INTO categories (name, slug, icon, description) VALUES (?, ?, ?, ?)')
      .run(trimmedName, slug, cleanText(icon, 10) || '🔧', cleanText(description, 200));

    const category = db.prepare('SELECT * FROM categories WHERE id = ?').get(Number(result.lastInsertRowid));
    return res.status(201).json({ category });
  } catch (err) {
    console.error('Create category error:', err);
    return res.status(500).json({ error: 'Failed to create category.' });
  }
});

// GET /api/admin/promos
router.get('/promos', (req, res) => {
  const promos = db.prepare('SELECT * FROM promo_codes ORDER BY created_at DESC, id DESC').all();
  return res.json({ promos });
});

// POST /api/admin/promos
router.post('/promos', (req, res) => {
  try {
    const { code, discount_type, discount_value, min_order = 0, max_discount = null, expires_at = null } =
      req.body || {};

    const cleanCode = cleanText(code, 30).toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    const numValue = Number(discount_value);
    const numMinOrder = Number(min_order || 0);
    const numMaxDiscount =
      max_discount !== null && max_discount !== undefined && max_discount !== '' ? Number(max_discount) : null;

    if (!cleanCode || cleanCode.length < 3) {
      return res.status(400).json({ error: 'Promo code must be at least 3 alphanumeric characters.' });
    }
    if (!['percent', 'fixed'].includes(discount_type)) {
      return res.status(400).json({ error: 'Discount type must be percent or fixed.' });
    }
    if (!Number.isFinite(numValue) || numValue <= 0 || (discount_type === 'percent' && numValue > 90)) {
      return res.status(400).json({ error: 'Invalid discount value (percentage must be between 1 and 90).' });
    }
    if (!Number.isFinite(numMinOrder) || numMinOrder < 0) {
      return res.status(400).json({ error: 'Minimum order must be non-negative.' });
    }
    if (numMaxDiscount !== null && (!Number.isFinite(numMaxDiscount) || numMaxDiscount <= 0)) {
      return res.status(400).json({ error: 'Max discount must be a positive number when set.' });
    }
    if (expires_at && !isValidDateString(expires_at)) {
      return res.status(400).json({ error: 'Expiry date must use YYYY-MM-DD format.' });
    }

    const exists = db.prepare('SELECT id FROM promo_codes WHERE UPPER(code) = ?').get(cleanCode);
    if (exists) {
      return res.status(409).json({ error: 'Promo code already exists.' });
    }

    const result = db
      .prepare(
        `INSERT INTO promo_codes (code, discount_type, discount_value, min_order, max_discount, expires_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(cleanCode, discount_type, numValue, numMinOrder, numMaxDiscount, expires_at ? expires_at.trim() : null);

    const promo = db.prepare('SELECT * FROM promo_codes WHERE id = ?').get(Number(result.lastInsertRowid));
    return res.status(201).json({ promo });
  } catch (err) {
    console.error('Create promo error:', err);
    return res.status(500).json({ error: 'Failed to create promo code.' });
  }
});

// PATCH /api/admin/promos/:id/toggle
router.patch('/promos/:id/toggle', (req, res) => {
  const promoId = Number(req.params.id);
  const promo = db.prepare('SELECT * FROM promo_codes WHERE id = ?').get(promoId);
  if (!promo) {
    return res.status(404).json({ error: 'Promo code not found.' });
  }
  const next = promo.is_active ? 0 : 1;
  db.prepare('UPDATE promo_codes SET is_active = ? WHERE id = ?').run(next, promoId);
  const updated = db.prepare('SELECT * FROM promo_codes WHERE id = ?').get(promoId);
  return res.json({ promo: updated });
});

module.exports = router;
