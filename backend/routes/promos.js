const express = require('express');
const { db } = require('../config/db');
const { authenticate } = require('../middleware/auth');

const router = express.Router();

function evaluatePromoCode(rawCode, subtotal) {
  const numericSubtotal = Number(subtotal);
  if (!Number.isFinite(numericSubtotal) || numericSubtotal < 0) {
    throw new Error('Invalid order subtotal.');
  }

  const trimmed = typeof rawCode === 'string' ? rawCode.trim().toUpperCase() : '';
  if (!trimmed) {
    return { promo: null, subtotal: numericSubtotal, discountAmount: 0, totalPrice: numericSubtotal };
  }

  const promo = db.prepare('SELECT * FROM promo_codes WHERE UPPER(code) = ?').get(trimmed);
  if (!promo || !promo.is_active) {
    const err = new Error('Promo code is invalid or inactive.');
    err.statusCode = 400;
    throw err;
  }

  if (promo.expires_at) {
    const today = new Date().toISOString().slice(0, 10);
    if (promo.expires_at < today) {
      const err = new Error('This promo code has expired.');
      err.statusCode = 400;
      throw err;
    }
  }

  if (numericSubtotal < Number(promo.min_order || 0)) {
    const err = new Error(`Promo code ${promo.code} requires a minimum booking of ${promo.min_order} EGP.`);
    err.statusCode = 400;
    throw err;
  }

  let discount =
    promo.discount_type === 'percent'
      ? Math.round(numericSubtotal * (Number(promo.discount_value) / 100) * 100) / 100
      : Number(promo.discount_value);

  if (promo.max_discount !== null && promo.max_discount !== undefined && Number(promo.max_discount) > 0) {
    discount = Math.min(discount, Number(promo.max_discount));
  }

  const discountAmount = Math.min(numericSubtotal, Math.max(0, Math.round(discount * 100) / 100));
  const totalPrice = Math.max(0, Math.round((numericSubtotal - discountAmount) * 100) / 100);

  return {
    promo: {
      id: promo.id,
      code: promo.code,
      discount_type: promo.discount_type,
      discount_value: promo.discount_value,
      min_order: promo.min_order,
      max_discount: promo.max_discount
    },
    subtotal: numericSubtotal,
    discountAmount,
    totalPrice
  };
}

// POST /api/promos/validate
router.post('/validate', authenticate, (req, res) => {
  try {
    const { code, subtotal } = req.body || {};
    if (!code || typeof code !== 'string' || !code.trim()) {
      return res.status(400).json({ error: 'Please enter a promo code.' });
    }
    const result = evaluatePromoCode(code, subtotal);
    return res.json(result);
  } catch (err) {
    return res.status(err.statusCode || 400).json({ error: err.message || 'Invalid promo code.' });
  }
});

module.exports = { router, evaluatePromoCode };
