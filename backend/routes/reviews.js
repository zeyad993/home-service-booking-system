const express = require('express');
const { db } = require('../config/db');
const { authenticate, authorize } = require('../middleware/auth');
const { cleanText } = require('../utils/validators');
const { createNotification } = require('../utils/notifications');

const router = express.Router();

// POST /api/reviews
router.post('/', authenticate, (req, res) => {
  try {
    const { booking_id, rating, comment = '' } = req.body || {};
    const numericRating = Number(rating);
    const numBookingId = Number(booking_id);

    if (!Number.isInteger(numBookingId) || !Number.isInteger(numericRating) || numericRating < 1 || numericRating > 5) {
      return res.status(400).json({ error: 'Booking ID and an integer rating between 1 and 5 are required.' });
    }

    const booking = db
      .prepare(
        `SELECT b.*, s.title AS service_title
         FROM bookings b
         JOIN services s ON b.service_id = s.id
         WHERE b.id = ?`
      )
      .get(numBookingId);

    if (!booking) {
      return res.status(404).json({ error: 'Booking not found.' });
    }
    if (booking.customer_id !== req.user.id) {
      return res.status(403).json({ error: 'You can only review your own bookings.' });
    }
    if (booking.status !== 'completed') {
      return res.status(400).json({ error: 'You can only review completed bookings.' });
    }

    const existing = db.prepare('SELECT id FROM reviews WHERE booking_id = ?').get(booking.id);
    if (existing) {
      return res.status(409).json({ error: 'This booking has already been reviewed.' });
    }

    const trimmedComment = cleanText(comment, 800);
    const result = db
      .prepare(
        `INSERT INTO reviews (booking_id, customer_id, service_id, rating, comment)
         VALUES (?, ?, ?, ?, ?)`
      )
      .run(booking.id, req.user.id, booking.service_id, numericRating, trimmedComment);

    db.prepare(
      `UPDATE services
       SET rating_avg = COALESCE((SELECT ROUND(AVG(rating), 1) FROM reviews WHERE service_id = ?), 0),
           rating_count = (SELECT COUNT(*) FROM reviews WHERE service_id = ?)
       WHERE id = ?`
    ).run(booking.service_id, booking.service_id, booking.service_id);

    const review = db
      .prepare(
        `SELECT r.*, u.name AS customer_name
         FROM reviews r
         JOIN users u ON r.customer_id = u.id
         WHERE r.id = ?`
      )
      .get(Number(result.lastInsertRowid));

    createNotification({
      userId: booking.provider_id,
      type: 'review',
      title: `New ${numericRating}★ Review Received`,
      message: `${req.user.name} rated "${booking.service_title}" ${numericRating}/5 stars.`,
      linkView: 'provider',
      bookingId: booking.id
    });

    return res.status(201).json({ review });
  } catch (err) {
    console.error('Create review error:', err);
    return res.status(500).json({ error: 'Failed to submit review.' });
  }
});

// PATCH /api/reviews/:id/reply (provider owner or admin)
router.patch('/:id/reply', authenticate, authorize('provider', 'admin'), (req, res) => {
  try {
    const reviewId = Number(req.params.id);
    const replyText = cleanText(req.body?.reply, 600);

    if (!replyText) {
      return res.status(400).json({ error: 'Reply text is required.' });
    }

    const row = db
      .prepare(
        `SELECT r.*, s.provider_id, s.title AS service_title
         FROM reviews r
         JOIN services s ON r.service_id = s.id
         WHERE r.id = ?`
      )
      .get(reviewId);

    if (!row) {
      return res.status(404).json({ error: 'Review not found.' });
    }
    if (req.user.role !== 'admin' && row.provider_id !== req.user.id) {
      return res.status(403).json({ error: 'You can only reply to reviews on your own services.' });
    }

    db.prepare(`UPDATE reviews SET provider_reply = ?, replied_at = datetime('now') WHERE id = ?`).run(
      replyText,
      reviewId
    );

    const updated = db
      .prepare(
        `SELECT r.*, u.name AS customer_name
         FROM reviews r
         JOIN users u ON r.customer_id = u.id
         WHERE r.id = ?`
      )
      .get(reviewId);

    createNotification({
      userId: row.customer_id,
      type: 'review_reply',
      title: 'Provider Replied to Your Review',
      message: `${req.user.name} responded to your review on "${row.service_title}".`,
      linkView: 'bookings',
      bookingId: row.booking_id
    });

    return res.json({ review: updated });
  } catch (err) {
    console.error('Review reply error:', err);
    return res.status(500).json({ error: 'Failed to save reply.' });
  }
});

// GET /api/reviews/service/:serviceId
router.get('/service/:serviceId', (req, res) => {
  const reviews = db
    .prepare(
      `SELECT r.*, u.name AS customer_name
       FROM reviews r
       JOIN users u ON r.customer_id = u.id
       WHERE r.service_id = ?
       ORDER BY r.created_at DESC, r.id DESC`
    )
    .all(Number(req.params.serviceId));

  return res.json({ reviews });
});

module.exports = router;
