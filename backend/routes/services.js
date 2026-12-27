const express = require('express');
const { db } = require('../config/db');
const { authenticate, optionalAuthenticate, authorize } = require('../middleware/auth');
const { TIME_SLOTS, isValidHttpUrl, isValidDateString, cleanText } = require('../utils/validators');

const router = express.Router();

// GET /api/services/categories
router.get('/categories', (req, res) => {
  const categories = db
    .prepare(
      `SELECT c.*, COUNT(s.id) AS service_count
       FROM categories c
       LEFT JOIN services s ON s.category_id = c.id AND s.is_available = 1
       LEFT JOIN users u ON s.provider_id = u.id
       WHERE s.id IS NULL OR u.is_active = 1
       GROUP BY c.id
       ORDER BY c.name ASC`
    )
    .all();

  // Ensure categories whose services are all owned by inactive providers still appear with count 0
  const allCats = db.prepare('SELECT * FROM categories ORDER BY name ASC').all();
  const countMap = new Map(categories.map((c) => [c.id, c.service_count]));
  const merged = allCats.map((c) => ({ ...c, service_count: countMap.get(c.id) ?? 0 }));

  return res.json({ categories: merged });
});

// GET /api/services/favorites/ids
router.get('/favorites/ids', authenticate, (req, res) => {
  const rows = db.prepare('SELECT service_id FROM favorites WHERE user_id = ?').all(req.user.id);
  return res.json({ favoriteIds: rows.map((r) => r.service_id) });
});

// GET /api/services
router.get('/', optionalAuthenticate, (req, res) => {
  const {
    search = '',
    category = '',
    minPrice,
    maxPrice,
    minRating,
    location = '',
    providerId,
    includeUnavailable,
    favoritesOnly,
    sort = 'rating'
  } = req.query;

  if (favoritesOnly === 'true' && !req.user) {
    return res.json({ services: [] });
  }

  const conditions = [];
  const params = [req.user ? req.user.id : -1];

  const canSeeUnavailable =
    includeUnavailable === 'true' &&
    req.user &&
    (req.user.role === 'admin' || (req.user.role === 'provider' && Number(providerId) === req.user.id));

  if (!canSeeUnavailable) {
    conditions.push('s.is_available = 1');
    conditions.push('u.is_active = 1');
  }

  if (String(search).trim()) {
    conditions.push('(s.title LIKE ? OR s.description LIKE ? OR u.name LIKE ? OR c.name LIKE ? OR s.location LIKE ?)');
    const like = `%${String(search).trim()}%`;
    params.push(like, like, like, like, like);
  }

  if (String(category).trim()) {
    conditions.push('(c.slug = ? OR c.id = ?)');
    params.push(String(category).trim(), Number(category) || -1);
  }

  if (String(location).trim()) {
    conditions.push('s.location LIKE ?');
    params.push(`%${String(location).trim()}%`);
  }

  if (minPrice !== undefined && minPrice !== '') {
    const val = Number(minPrice);
    if (!Number.isFinite(val) || val < 0) {
      return res.status(400).json({ error: 'Invalid minPrice filter.' });
    }
    conditions.push('s.price >= ?');
    params.push(val);
  }

  if (maxPrice !== undefined && maxPrice !== '') {
    const val = Number(maxPrice);
    if (!Number.isFinite(val) || val < 0) {
      return res.status(400).json({ error: 'Invalid maxPrice filter.' });
    }
    conditions.push('s.price <= ?');
    params.push(val);
  }

  if (minRating !== undefined && minRating !== '') {
    const val = Number(minRating);
    if (!Number.isFinite(val) || val < 0 || val > 5) {
      return res.status(400).json({ error: 'Invalid minRating filter.' });
    }
    conditions.push('s.rating_avg >= ?');
    params.push(val);
  }

  if (providerId !== undefined && providerId !== '') {
    const val = Number(providerId);
    if (!Number.isInteger(val) || val <= 0) {
      return res.status(400).json({ error: 'Invalid providerId filter.' });
    }
    conditions.push('s.provider_id = ?');
    params.push(val);
  }

  if (favoritesOnly === 'true' && req.user) {
    conditions.push('fav.user_id IS NOT NULL');
  }

  const orderMap = {
    rating: 's.rating_avg DESC, s.rating_count DESC, s.created_at DESC',
    price_asc: 's.price ASC, s.rating_avg DESC',
    price_desc: 's.price DESC, s.rating_avg DESC',
    newest: 's.created_at DESC, s.id DESC',
    popular: 'completed_jobs DESC, s.rating_count DESC, s.rating_avg DESC',
    duration_asc: 's.duration_minutes ASC, s.price ASC'
  };
  const orderBy = orderMap[sort] || orderMap.rating;
  const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

  const services = db
    .prepare(
      `SELECT s.*,
              c.name AS category_name,
              c.slug AS category_slug,
              c.icon AS category_icon,
              u.name AS provider_name,
              u.phone AS provider_phone,
              u.bio AS provider_bio,
              CASE WHEN fav.user_id IS NOT NULL THEN 1 ELSE 0 END AS is_favorited,
              (SELECT COUNT(*) FROM bookings bk WHERE bk.service_id = s.id AND bk.status = 'completed') AS completed_jobs
       FROM services s
       JOIN categories c ON s.category_id = c.id
       JOIN users u ON s.provider_id = u.id
       LEFT JOIN favorites fav ON fav.service_id = s.id AND fav.user_id = ?
       ${whereClause}
       ORDER BY ${orderBy}`
    )
    .all(...params);

  return res.json({ services });
});

// GET /api/services/:id/availability?date=YYYY-MM-DD
router.get('/:id/availability', (req, res) => {
  const serviceId = Number(req.params.id);
  const { date } = req.query;

  if (!Number.isInteger(serviceId) || serviceId <= 0) {
    return res.status(400).json({ error: 'Invalid service ID.' });
  }
  if (!isValidDateString(date)) {
    return res.status(400).json({ error: 'A valid date (YYYY-MM-DD) is required.' });
  }

  const service = db
    .prepare(
      `SELECT s.id, s.provider_id, s.is_available, u.is_active
       FROM services s
       JOIN users u ON s.provider_id = u.id
       WHERE s.id = ?`
    )
    .get(serviceId);

  if (!service || !service.is_available || !service.is_active) {
    return res.status(404).json({ error: 'Service not found or unavailable.' });
  }

  const bookedRows = db
    .prepare(
      `SELECT scheduled_time
       FROM bookings
       WHERE provider_id = ?
         AND scheduled_date = ?
         AND status IN ('pending', 'confirmed', 'in_progress')`
    )
    .all(service.provider_id, date.trim());

  const bookedSet = new Set(bookedRows.map((r) => r.scheduled_time));
  const slots = TIME_SLOTS.map((time) => ({
    time,
    available: !bookedSet.has(time)
  }));

  return res.json({ date: date.trim(), slots });
});

// POST /api/services/:id/favorite
router.post('/:id/favorite', authenticate, (req, res) => {
  const serviceId = Number(req.params.id);
  if (!Number.isInteger(serviceId) || serviceId <= 0) {
    return res.status(400).json({ error: 'Invalid service ID.' });
  }

  const service = db.prepare('SELECT id FROM services WHERE id = ?').get(serviceId);
  if (!service) {
    return res.status(404).json({ error: 'Service not found.' });
  }

  const existing = db
    .prepare('SELECT 1 FROM favorites WHERE user_id = ? AND service_id = ?')
    .get(req.user.id, serviceId);

  if (existing) {
    db.prepare('DELETE FROM favorites WHERE user_id = ? AND service_id = ?').run(req.user.id, serviceId);
    return res.json({ favorited: false });
  }

  db.prepare('INSERT INTO favorites (user_id, service_id) VALUES (?, ?)').run(req.user.id, serviceId);
  return res.json({ favorited: true });
});

// GET /api/services/:id
router.get('/:id', optionalAuthenticate, (req, res) => {
  const serviceId = Number(req.params.id);
  if (!Number.isInteger(serviceId) || serviceId <= 0) {
    return res.status(400).json({ error: 'Invalid service ID.' });
  }

  const service = db
    .prepare(
      `SELECT s.*,
              c.name AS category_name,
              c.slug AS category_slug,
              c.icon AS category_icon,
              u.name AS provider_name,
              u.email AS provider_email,
              u.phone AS provider_phone,
              u.bio AS provider_bio,
              u.is_active AS provider_active,
              CASE WHEN fav.user_id IS NOT NULL THEN 1 ELSE 0 END AS is_favorited,
              (SELECT COUNT(*) FROM bookings bk WHERE bk.service_id = s.id AND bk.status = 'completed') AS completed_jobs
       FROM services s
       JOIN categories c ON s.category_id = c.id
       JOIN users u ON s.provider_id = u.id
       LEFT JOIN favorites fav ON fav.service_id = s.id AND fav.user_id = ?
       WHERE s.id = ?`
    )
    .get(req.user ? req.user.id : -1, serviceId);

  if (!service) {
    return res.status(404).json({ error: 'Service not found.' });
  }

  const isOwnerOrAdmin = req.user && (req.user.role === 'admin' || req.user.id === service.provider_id);
  if ((!service.is_available || !service.provider_active) && !isOwnerOrAdmin) {
    return res.status(404).json({ error: 'Service not found.' });
  }

  const reviews = db
    .prepare(
      `SELECT r.*, u.name AS customer_name
       FROM reviews r
       JOIN users u ON r.customer_id = u.id
       WHERE r.service_id = ?
       ORDER BY r.created_at DESC, r.id DESC`
    )
    .all(service.id);

  return res.json({ service, reviews });
});

// POST /api/services (provider or admin)
router.post('/', authenticate, authorize('provider', 'admin'), (req, res) => {
  try {
    const {
      category_id,
      title,
      description,
      price,
      duration_minutes = 60,
      location = 'Cairo, Egypt',
      image_url = ''
    } = req.body || {};

    const trimmedTitle = cleanText(title, 140);
    const trimmedDesc = cleanText(description, 1500);
    const numPrice = Number(price);
    const numDuration = Number(duration_minutes);
    const numCatId = Number(category_id);

    if (!numCatId || !trimmedTitle || !trimmedDesc || price === undefined || price === '') {
      return res.status(400).json({ error: 'Category, title, description, and price are required.' });
    }
    if (!Number.isFinite(numPrice) || numPrice < 0 || numPrice > 1000000) {
      return res.status(400).json({ error: 'Price must be a valid non-negative number.' });
    }
    if (!Number.isInteger(numDuration) || numDuration < 15 || numDuration > 720) {
      return res.status(400).json({ error: 'Duration must be an integer between 15 and 720 minutes.' });
    }
    if (!isValidHttpUrl(image_url)) {
      return res.status(400).json({ error: 'Image URL must use http:// or https://.' });
    }

    const cat = db.prepare('SELECT id FROM categories WHERE id = ?').get(numCatId);
    if (!cat) {
      return res.status(400).json({ error: 'Invalid category.' });
    }

    const result = db
      .prepare(
        `INSERT INTO services (provider_id, category_id, title, description, price, duration_minutes, location, image_url)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        req.user.id,
        numCatId,
        trimmedTitle,
        trimmedDesc,
        Math.round(numPrice * 100) / 100,
        numDuration,
        cleanText(location, 120) || 'Cairo, Egypt',
        cleanText(image_url, 1024)
      );

    const created = db.prepare('SELECT * FROM services WHERE id = ?').get(Number(result.lastInsertRowid));
    return res.status(201).json({ service: created });
  } catch (err) {
    console.error('Create service error:', err);
    return res.status(500).json({ error: 'Failed to create service.' });
  }
});

// PUT /api/services/:id (owner provider or admin)
router.put('/:id', authenticate, authorize('provider', 'admin'), (req, res) => {
  try {
    const serviceId = Number(req.params.id);
    if (!Number.isInteger(serviceId) || serviceId <= 0) {
      return res.status(400).json({ error: 'Invalid service ID.' });
    }

    const existing = db.prepare('SELECT * FROM services WHERE id = ?').get(serviceId);
    if (!existing) {
      return res.status(404).json({ error: 'Service not found.' });
    }
    if (req.user.role !== 'admin' && existing.provider_id !== req.user.id) {
      return res.status(403).json({ error: 'You can only edit your own services.' });
    }

    const { category_id, title, description, price, duration_minutes, location, image_url, is_available } =
      req.body || {};

    if (category_id !== undefined) {
      const cat = db.prepare('SELECT id FROM categories WHERE id = ?').get(Number(category_id));
      if (!cat) return res.status(400).json({ error: 'Invalid category.' });
    }
    if (title !== undefined && !cleanText(title, 140)) {
      return res.status(400).json({ error: 'Service title cannot be empty.' });
    }
    if (description !== undefined && !cleanText(description, 1500)) {
      return res.status(400).json({ error: 'Service description cannot be empty.' });
    }
    if (price !== undefined) {
      const numPrice = Number(price);
      if (!Number.isFinite(numPrice) || numPrice < 0 || numPrice > 1000000) {
        return res.status(400).json({ error: 'Price must be a valid non-negative number.' });
      }
    }
    if (duration_minutes !== undefined) {
      const numDur = Number(duration_minutes);
      if (!Number.isInteger(numDur) || numDur < 15 || numDur > 720) {
        return res.status(400).json({ error: 'Duration must be an integer between 15 and 720 minutes.' });
      }
    }
    if (image_url !== undefined && !isValidHttpUrl(image_url)) {
      return res.status(400).json({ error: 'Image URL must use http:// or https://.' });
    }

    db.prepare(
      `UPDATE services
       SET category_id = COALESCE(?, category_id),
           title = COALESCE(?, title),
           description = COALESCE(?, description),
           price = COALESCE(?, price),
           duration_minutes = COALESCE(?, duration_minutes),
           location = COALESCE(?, location),
           image_url = COALESCE(?, image_url),
           is_available = COALESCE(?, is_available)
       WHERE id = ?`
    ).run(
      category_id !== undefined ? Number(category_id) : null,
      title !== undefined ? cleanText(title, 140) : null,
      description !== undefined ? cleanText(description, 1500) : null,
      price !== undefined ? Math.round(Number(price) * 100) / 100 : null,
      duration_minutes !== undefined ? Number(duration_minutes) : null,
      location !== undefined ? cleanText(location, 120) : null,
      image_url !== undefined ? cleanText(image_url, 1024) : null,
      is_available !== undefined ? (is_available ? 1 : 0) : null,
      serviceId
    );

    const updated = db.prepare('SELECT * FROM services WHERE id = ?').get(serviceId);
    return res.json({ service: updated });
  } catch (err) {
    console.error('Update service error:', err);
    return res.status(500).json({ error: 'Failed to update service.' });
  }
});

// DELETE /api/services/:id (owner provider or admin)
router.delete('/:id', authenticate, authorize('provider', 'admin'), (req, res) => {
  const serviceId = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM services WHERE id = ?').get(serviceId);
  if (!existing) {
    return res.status(404).json({ error: 'Service not found.' });
  }
  if (req.user.role !== 'admin' && existing.provider_id !== req.user.id) {
    return res.status(403).json({ error: 'You can only delete your own services.' });
  }

  db.prepare('DELETE FROM services WHERE id = ?').run(serviceId);
  return res.json({ message: 'Service deleted successfully.' });
});

module.exports = router;
