const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { db } = require('../config/db');
const { authenticate, JWT_SECRET } = require('../middleware/auth');
const { authRateLimiter } = require('../middleware/security');
const { isValidEmail, cleanText } = require('../utils/validators');
const { createNotification } = require('../utils/notifications');

const router = express.Router();

const PUBLIC_USER_COLS = 'id, name, email, phone, address, role, specialty, bio, is_active, created_at';

function signToken(user) {
  return jwt.sign({ id: user.id, role: user.role }, JWT_SECRET, {
    algorithm: 'HS256',
    expiresIn: '7d'
  });
}

// POST /api/auth/register
router.post('/register', authRateLimiter, async (req, res) => {
  try {
    const {
      name,
      email,
      password,
      phone = '',
      address = '',
      role = 'customer',
      specialty = '',
      bio = ''
    } = req.body || {};

    const trimmedName = cleanText(name, 100);
    const normalizedEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';

    if (!trimmedName || !normalizedEmail || typeof password !== 'string' || !password) {
      return res.status(400).json({ error: 'Name, email, and password are required.' });
    }
    if (!isValidEmail(normalizedEmail)) {
      return res.status(400).json({ error: 'Please provide a valid email address.' });
    }
    if (password.length < 6 || password.length > 128) {
      return res.status(400).json({ error: 'Password must be between 6 and 128 characters.' });
    }

    const allowedRole = role === 'provider' ? 'provider' : 'customer';

    const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(normalizedEmail);
    if (existing) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const result = db
      .prepare(
        `INSERT INTO users (name, email, password_hash, phone, address, role, specialty, bio)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        trimmedName,
        normalizedEmail,
        passwordHash,
        cleanText(phone, 40),
        cleanText(address, 250),
        allowedRole,
        allowedRole === 'provider' ? cleanText(specialty, 80) || 'General Technician' : '',
        cleanText(bio, 500)
      );

    const userId = Number(result.lastInsertRowid);
    const user = db.prepare(`SELECT ${PUBLIC_USER_COLS} FROM users WHERE id = ?`).get(userId);

    createNotification({
      userId,
      type: 'welcome',
      title: 'Welcome to HomeCare!',
      message:
        allowedRole === 'provider'
          ? 'Your Provider Studio is ready. Add your first service listing to start receiving bookings.'
          : 'Explore verified home professionals and use code WELCOME15 for 15% off your first booking!',
      linkView: allowedRole === 'provider' ? 'provider' : 'explore'
    });

    return res.status(201).json({ token: signToken(user), user });
  } catch (err) {
    console.error('Register error:', err);
    return res.status(500).json({ error: 'Failed to create account.' });
  }
});

// POST /api/auth/login
router.post('/login', authRateLimiter, async (req, res) => {
  try {
    const { email, password, expectedRole } = req.body || {};
    if (typeof email !== 'string' || typeof password !== 'string' || !email.trim() || !password) {
      return res.status(400).json({ error: 'Email and password are required.' });
    }

    const normalizedEmail = email.trim().toLowerCase();
    const userRow = db.prepare('SELECT * FROM users WHERE email = ?').get(normalizedEmail);

    if (!userRow || !(await bcrypt.compare(password, userRow.password_hash))) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }
    if (!userRow.is_active) {
      return res.status(403).json({ error: 'This account has been deactivated.' });
    }

    if (expectedRole && ['customer', 'provider', 'admin'].includes(expectedRole) && userRow.role !== expectedRole) {
      const portalLabel =
        expectedRole === 'provider' ? 'Worker Login' : expectedRole === 'customer' ? 'Client Login' : 'Admin Login';
      const actualLabel =
        userRow.role === 'provider' ? 'Worker' : userRow.role === 'customer' ? 'Client' : 'Admin';
      return res.status(403).json({
        error: `This is a ${actualLabel} account. Please sign in from the ${
          userRow.role === 'provider' ? 'Worker Login' : userRow.role === 'customer' ? 'Client Login' : 'Admin'
        } page (not ${portalLabel}).`
      });
    }

    const { password_hash, ...user } = userRow;
    return res.json({ token: signToken(user), user });
  } catch (err) {
    console.error('Login error:', err);
    return res.status(500).json({ error: 'Failed to log in.' });
  }
});

// GET /api/auth/me
router.get('/me', authenticate, (req, res) => {
  return res.json({ user: req.user });
});

// PUT /api/auth/me
router.put('/me', authenticate, (req, res) => {
  try {
    const { name, phone, address, specialty, bio } = req.body || {};
    if (name !== undefined && !cleanText(name, 100)) {
      return res.status(400).json({ error: 'Name cannot be empty.' });
    }

    db.prepare(
      `UPDATE users
       SET name = COALESCE(?, name),
           phone = COALESCE(?, phone),
           address = COALESCE(?, address),
           specialty = COALESCE(?, specialty),
           bio = COALESCE(?, bio)
       WHERE id = ?`
    ).run(
      name !== undefined ? cleanText(name, 100) : null,
      phone !== undefined ? cleanText(phone, 40) : null,
      address !== undefined ? cleanText(address, 250) : null,
      specialty !== undefined ? cleanText(specialty, 80) : null,
      bio !== undefined ? cleanText(bio, 500) : null,
      req.user.id
    );

    const updated = db.prepare(`SELECT ${PUBLIC_USER_COLS} FROM users WHERE id = ?`).get(req.user.id);
    return res.json({ user: updated });
  } catch (err) {
    console.error('Profile update error:', err);
    return res.status(500).json({ error: 'Failed to update profile.' });
  }
});

// PUT /api/auth/password
router.put('/password', authenticate, async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body || {};
    if (typeof currentPassword !== 'string' || typeof newPassword !== 'string' || !currentPassword || !newPassword) {
      return res.status(400).json({ error: 'Current password and new password are required.' });
    }
    if (newPassword.length < 6 || newPassword.length > 128) {
      return res.status(400).json({ error: 'New password must be between 6 and 128 characters.' });
    }

    const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(req.user.id);
    if (!row || !(await bcrypt.compare(currentPassword, row.password_hash))) {
      return res.status(401).json({ error: 'Current password is incorrect.' });
    }

    const nextHash = await bcrypt.hash(newPassword, 10);
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(nextHash, req.user.id);

    return res.json({ message: 'Password updated successfully.' });
  } catch (err) {
    console.error('Password update error:', err);
    return res.status(500).json({ error: 'Failed to update password.' });
  }
});

module.exports = router;
