const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const { db } = require('../config/db');

const JWT_SECRET =
  process.env.JWT_SECRET && process.env.JWT_SECRET.length >= 24
    ? process.env.JWT_SECRET
    : crypto.randomBytes(32).toString('hex');

const USER_SELECT =
  'SELECT id, name, email, phone, address, role, specialty, bio, is_active, created_at FROM users WHERE id = ?';

function resolveUserFromHeader(authHeader) {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return { user: null, error: 'missing' };
  }
  const token = authHeader.slice(7).trim();
  if (!token) {
    return { user: null, error: 'missing' };
  }
  try {
    const payload = jwt.verify(token, JWT_SECRET, { algorithms: ['HS256'] });
    const user = db.prepare(USER_SELECT).get(Number(payload.id));
    if (!user) {
      return { user: null, error: 'not_found' };
    }
    if (!user.is_active) {
      return { user: null, error: 'deactivated' };
    }
    return { user, error: null };
  } catch {
    return { user: null, error: 'invalid' };
  }
}

function authenticate(req, res, next) {
  const { user, error } = resolveUserFromHeader(req.headers.authorization);
  if (error === 'missing') {
    return res.status(401).json({ error: 'Authentication required. Please log in.' });
  }
  if (error === 'not_found') {
    return res.status(401).json({ error: 'User account not found.' });
  }
  if (error === 'deactivated') {
    return res.status(403).json({ error: 'Account is deactivated. Contact support.' });
  }
  if (error || !user) {
    return res.status(401).json({ error: 'Invalid or expired session token.' });
  }
  req.user = user;
  return next();
}

function optionalAuthenticate(req, res, next) {
  const { user } = resolveUserFromHeader(req.headers.authorization);
  req.user = user || null;
  return next();
}

function authorize(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({ error: 'You do not have permission to perform this action.' });
    }
    return next();
  };
}

module.exports = { authenticate, optionalAuthenticate, authorize, JWT_SECRET };
