const express = require('express');
const { db } = require('../config/db');
const { authenticate } = require('../middleware/auth');
const { evaluatePromoCode } = require('./promos');
const { isTodayOrFuture, isValidTimeString, cleanText } = require('../utils/validators');
const { createNotification } = require('../utils/notifications');

const router = express.Router();

const ALLOWED_TRANSITIONS = {
  pending: ['confirmed', 'cancelled'],
  confirmed: ['in_progress', 'completed', 'cancelled'],
  in_progress: ['completed', 'cancelled'],
  completed: [],
  cancelled: []
};

const BASE_SELECT = `
  SELECT b.*,
         CASE WHEN b.custom_title IS NOT NULL AND b.custom_title != '' THEN b.custom_title ELSE s.title END AS service_title,
         s.duration_minutes AS service_duration,
         s.location AS service_location,
         c.name AS category_name,
         c.icon AS category_icon,
         cu.name AS customer_name,
         cu.email AS customer_email,
         cu.phone AS customer_phone,
         pr.name AS provider_name,
         pr.email AS provider_email,
         pr.phone AS provider_phone,
         r.id AS review_id,
         r.rating AS review_rating,
         r.comment AS review_comment,
         r.provider_reply AS review_provider_reply,
         (SELECT COUNT(*) FROM booking_messages bm WHERE bm.booking_id = b.id) AS message_count
  FROM bookings b
  JOIN services s ON b.service_id = s.id
  JOIN categories c ON s.category_id = c.id
  JOIN users cu ON b.customer_id = cu.id
  JOIN users pr ON b.provider_id = pr.id
  LEFT JOIN reviews r ON r.booking_id = b.id
`;

function canAccessBooking(user, booking) {
  if (!user || !booking) return false;
  if (user.role === 'admin') return true;
  return booking.customer_id === user.id || booking.provider_id === user.id;
}

// GET /api/bookings (scoped by role)
router.get('/', authenticate, (req, res) => {
  const { status, search = '' } = req.query;
  const conditions = [];
  const params = [];

  if (req.user.role === 'customer') {
    conditions.push('b.customer_id = ?');
    params.push(req.user.id);
  } else if (req.user.role === 'provider') {
    conditions.push('b.provider_id = ?');
    params.push(req.user.id);
  }

  if (status && status !== 'all') {
    conditions.push('b.status = ?');
    params.push(status);
  }

  if (String(search).trim()) {
    conditions.push('(s.title LIKE ? OR cu.name LIKE ? OR pr.name LIKE ? OR b.address LIKE ?)');
    const like = `%${String(search).trim()}%`;
    params.push(like, like, like, like);
  }

  const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const bookings = db
    .prepare(`${BASE_SELECT} ${whereClause} ORDER BY b.created_at DESC, b.id DESC`)
    .all(...params);

  return res.json({ bookings });
});

// GET /api/bookings/:id
router.get('/:id', authenticate, (req, res) => {
  const bookingId = Number(req.params.id);
  if (!Number.isInteger(bookingId) || bookingId <= 0) {
    return res.status(400).json({ error: 'Invalid booking ID.' });
  }

  const booking = db.prepare(`${BASE_SELECT} WHERE b.id = ?`).get(bookingId);
  if (!booking) {
    return res.status(404).json({ error: 'Booking not found.' });
  }
  if (!canAccessBooking(req.user, booking)) {
    return res.status(403).json({ error: 'Not authorized to view this booking.' });
  }

  return res.json({ booking });
});

// POST /api/bookings (create a booking)
router.post('/', authenticate, (req, res) => {
  try {
    const { service_id, scheduled_date, scheduled_time, address, notes = '', promo_code = '' } = req.body || {};

    const numServiceId = Number(service_id);
    const trimmedAddress = cleanText(address, 250);

    if (!numServiceId || !scheduled_date || !scheduled_time || !trimmedAddress) {
      return res.status(400).json({ error: 'Service, date, time, and address are required.' });
    }
    if (trimmedAddress.length < 4) {
      return res.status(400).json({ error: 'Please provide a complete service address.' });
    }
    if (!isTodayOrFuture(scheduled_date)) {
      return res.status(400).json({ error: 'Scheduled date must be a valid date today or in the future.' });
    }
    if (!isValidTimeString(scheduled_time)) {
      return res.status(400).json({ error: 'Scheduled time must use HH:MM format.' });
    }

    const service = db
      .prepare(
        `SELECT s.*, u.is_active AS provider_active
         FROM services s
         JOIN users u ON s.provider_id = u.id
         WHERE s.id = ?`
      )
      .get(numServiceId);

    if (!service || !service.is_available || !service.provider_active) {
      return res.status(404).json({ error: 'Service is not available.' });
    }
    if (service.provider_id === req.user.id) {
      return res.status(400).json({ error: 'You cannot book your own service.' });
    }

    const cleanDate = scheduled_date.trim();
    const cleanTime = scheduled_time.trim();

    // Prevent double-booking the same provider at the same date + time slot
    const slotConflict = db
      .prepare(
        `SELECT id FROM bookings
         WHERE provider_id = ?
           AND scheduled_date = ?
           AND scheduled_time = ?
           AND status IN ('pending', 'confirmed', 'in_progress')`
      )
      .get(service.provider_id, cleanDate, cleanTime);

    if (slotConflict) {
      return res.status(409).json({
        error: 'This provider is already booked for the selected date and time slot. Please choose another time.'
      });
    }

    let pricing;
    try {
      pricing = evaluatePromoCode(promo_code, service.price);
    } catch (promoErr) {
      return res.status(promoErr.statusCode || 400).json({ error: promoErr.message });
    }

    const appliedCode = pricing.promo ? pricing.promo.code : '';
    if (pricing.promo) {
      db.prepare('UPDATE promo_codes SET usage_count = usage_count + 1 WHERE id = ?').run(pricing.promo.id);
    }

    const result = db
      .prepare(
        `INSERT INTO bookings (
          customer_id, service_id, provider_id, scheduled_date, scheduled_time,
          address, notes, subtotal_price, discount_amount, promo_code, total_price,
          status, payment_status
        )
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', 'unpaid')`
      )
      .run(
        req.user.id,
        service.id,
        service.provider_id,
        cleanDate,
        cleanTime,
        trimmedAddress,
        cleanText(notes, 600),
        pricing.subtotal,
        pricing.discountAmount,
        appliedCode,
        pricing.totalPrice
      );

    const bookingId = Number(result.lastInsertRowid);
    const created = db.prepare(`${BASE_SELECT} WHERE b.id = ?`).get(bookingId);

    createNotification({
      userId: service.provider_id,
      type: 'booking_new',
      title: 'New Booking Request',
      message: `${req.user.name} requested "${service.title}" on ${cleanDate} at ${cleanTime}.`,
      linkView: 'provider',
      bookingId
    });

    return res.status(201).json({ booking: created });
  } catch (err) {
    console.error('Create booking error:', err);
    return res.status(500).json({ error: 'Failed to create booking.' });
  }
});

// PATCH /api/bookings/:id/status
router.patch('/:id/status', authenticate, (req, res) => {
  try {
    const bookingId = Number(req.params.id);
    const { status } = req.body || {};
    const validStatuses = ['pending', 'confirmed', 'in_progress', 'completed', 'cancelled'];

    if (!validStatuses.includes(status)) {
      return res.status(400).json({ error: 'Invalid booking status.' });
    }

    const booking = db.prepare(`${BASE_SELECT} WHERE b.id = ?`).get(bookingId);
    if (!booking) {
      return res.status(404).json({ error: 'Booking not found.' });
    }

    if (req.user.role === 'customer') {
      if (booking.customer_id !== req.user.id) {
        return res.status(403).json({ error: 'Not authorized to modify this booking.' });
      }
      if (status !== 'cancelled' || !['pending', 'confirmed'].includes(booking.status)) {
        return res.status(400).json({ error: 'Customers can only cancel pending or confirmed bookings.' });
      }
    } else if (req.user.role === 'provider') {
      if (booking.provider_id !== req.user.id) {
        return res.status(403).json({ error: 'Not authorized to modify this booking.' });
      }
    }

    const allowedNext = ALLOWED_TRANSITIONS[booking.status] || [];
    if (!allowedNext.includes(status)) {
      return res.status(400).json({
        error: `Cannot transition booking from "${booking.status}" to "${status}".`
      });
    }

    const newPaymentStatus =
      status === 'cancelled' && booking.payment_status === 'paid' ? 'refunded' : booking.payment_status;

    db.prepare(
      `UPDATE bookings
       SET status = ?, payment_status = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(status, newPaymentStatus, bookingId);

    const updated = db.prepare(`${BASE_SELECT} WHERE b.id = ?`).get(bookingId);

    if (req.user.id === booking.customer_id) {
      createNotification({
        userId: booking.provider_id,
        type: 'booking_cancelled',
        title: 'Booking Cancelled',
        message: `${booking.customer_name} cancelled booking #${booking.id} (${booking.service_title}).`,
        linkView: 'provider',
        bookingId
      });
    } else {
      const label = status.replace('_', ' ');
      createNotification({
        userId: booking.customer_id,
        type: 'booking_status',
        title: `Booking ${label.charAt(0).toUpperCase() + label.slice(1)}`,
        message: `Your booking for "${booking.service_title}" is now ${label}.${
          newPaymentStatus === 'refunded' ? ' Your payment was automatically refunded.' : ''
        }`,
        linkView: 'bookings',
        bookingId
      });
    }

    return res.json({ booking: updated });
  } catch (err) {
    console.error('Update booking status error:', err);
    return res.status(500).json({ error: 'Failed to update booking status.' });
  }
});

// PATCH /api/bookings/:id/reschedule
router.patch('/:id/reschedule', authenticate, (req, res) => {
  try {
    const bookingId = Number(req.params.id);
    const { scheduled_date, scheduled_time } = req.body || {};

    if (!isTodayOrFuture(scheduled_date) || !isValidTimeString(scheduled_time)) {
      return res.status(400).json({ error: 'A valid future/today date and HH:MM time are required.' });
    }

    const booking = db.prepare(`${BASE_SELECT} WHERE b.id = ?`).get(bookingId);
    if (!booking) {
      return res.status(404).json({ error: 'Booking not found.' });
    }
    if (req.user.role !== 'admin' && booking.customer_id !== req.user.id) {
      return res.status(403).json({ error: 'Only the customer or an admin can reschedule this booking.' });
    }
    if (!['pending', 'confirmed'].includes(booking.status)) {
      return res.status(400).json({ error: 'Only pending or confirmed bookings can be rescheduled.' });
    }

    const cleanDate = scheduled_date.trim();
    const cleanTime = scheduled_time.trim();

    const conflict = db
      .prepare(
        `SELECT id FROM bookings
         WHERE provider_id = ?
           AND scheduled_date = ?
           AND scheduled_time = ?
           AND status IN ('pending', 'confirmed', 'in_progress')
           AND id != ?`
      )
      .get(booking.provider_id, cleanDate, cleanTime, bookingId);

    if (conflict) {
      return res.status(409).json({
        error: 'The provider is already booked at that date and time. Please select another slot.'
      });
    }

    db.prepare(
      `UPDATE bookings
       SET scheduled_date = ?, scheduled_time = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(cleanDate, cleanTime, bookingId);

    const updated = db.prepare(`${BASE_SELECT} WHERE b.id = ?`).get(bookingId);

    createNotification({
      userId: booking.provider_id,
      type: 'booking_rescheduled',
      title: 'Booking Rescheduled',
      message: `${booking.customer_name} rescheduled "${booking.service_title}" to ${cleanDate} at ${cleanTime}.`,
      linkView: 'provider',
      bookingId
    });

    return res.json({ booking: updated });
  } catch (err) {
    console.error('Reschedule booking error:', err);
    return res.status(500).json({ error: 'Failed to reschedule booking.' });
  }
});

// PATCH /api/bookings/:id/pay (simulated payment)
router.patch('/:id/pay', authenticate, (req, res) => {
  const bookingId = Number(req.params.id);
  const { payment_method = 'card' } = req.body || {};
  const allowedMethods = ['card', 'wallet', 'cash'];

  if (!allowedMethods.includes(payment_method)) {
    return res.status(400).json({ error: 'Invalid payment method. Choose card, wallet, or cash.' });
  }

  const booking = db.prepare(`${BASE_SELECT} WHERE b.id = ?`).get(bookingId);
  if (!booking) {
    return res.status(404).json({ error: 'Booking not found.' });
  }
  if (req.user.role !== 'admin' && booking.customer_id !== req.user.id) {
    return res.status(403).json({ error: 'Not authorized to pay for this booking.' });
  }
  if (booking.status === 'cancelled') {
    return res.status(400).json({ error: 'Cannot pay for a cancelled booking.' });
  }
  if (booking.payment_status === 'paid') {
    return res.status(400).json({ error: 'This booking has already been paid.' });
  }

  db.prepare(
    `UPDATE bookings
     SET payment_status = 'paid', payment_method = ?, updated_at = datetime('now')
     WHERE id = ?`
  ).run(payment_method, bookingId);

  const updated = db.prepare(`${BASE_SELECT} WHERE b.id = ?`).get(bookingId);

  createNotification({
    userId: booking.provider_id,
    type: 'payment',
    title: 'Payment Received',
    message: `Payment of ${booking.total_price} EGP (${payment_method}) received for booking #${booking.id}.`,
    linkView: 'provider',
    bookingId
  });

  return res.json({ booking: updated });
});

// GET /api/bookings/:id/messages
router.get('/:id/messages', authenticate, (req, res) => {
  const bookingId = Number(req.params.id);
  const booking = db.prepare('SELECT id, customer_id, provider_id FROM bookings WHERE id = ?').get(bookingId);
  if (!booking) {
    return res.status(404).json({ error: 'Booking not found.' });
  }
  if (!canAccessBooking(req.user, booking)) {
    return res.status(403).json({ error: 'Not authorized to view messages for this booking.' });
  }

  const messages = db
    .prepare(
      `SELECT m.*, u.name AS sender_name, u.role AS sender_role
       FROM booking_messages m
       JOIN users u ON m.sender_id = u.id
       WHERE m.booking_id = ?
       ORDER BY m.created_at ASC, m.id ASC`
    )
    .all(bookingId);

  return res.json({ messages });
});

// POST /api/bookings/:id/messages
router.post('/:id/messages', authenticate, (req, res) => {
  try {
    const bookingId = Number(req.params.id);
    const booking = db.prepare(`${BASE_SELECT} WHERE b.id = ?`).get(bookingId);
    if (!booking) {
      return res.status(404).json({ error: 'Booking not found.' });
    }
    if (!canAccessBooking(req.user, booking)) {
      return res.status(403).json({ error: 'Not authorized to message on this booking.' });
    }

    const text = cleanText(req.body?.message, 1000);
    if (!text) {
      return res.status(400).json({ error: 'Message text is required.' });
    }

    const result = db
      .prepare('INSERT INTO booking_messages (booking_id, sender_id, message) VALUES (?, ?, ?)')
      .run(bookingId, req.user.id, text);

    const created = db
      .prepare(
        `SELECT m.*, u.name AS sender_name, u.role AS sender_role
         FROM booking_messages m
         JOIN users u ON m.sender_id = u.id
         WHERE m.id = ?`
      )
      .get(Number(result.lastInsertRowid));

    const recipients = new Set([booking.customer_id, booking.provider_id]);
    recipients.delete(req.user.id);
    for (const recipientId of recipients) {
      const targetRoleView = recipientId === booking.provider_id ? 'provider' : 'bookings';
      createNotification({
        userId: recipientId,
        type: 'message',
        title: `New Message on Booking #${booking.id}`,
        message: `${req.user.name}: "${text.slice(0, 90)}${text.length > 90 ? '…' : ''}"`,
        linkView: targetRoleView,
        bookingId
      });
    }

    return res.status(201).json({ message: created });
  } catch (err) {
    console.error('Booking message error:', err);
    return res.status(500).json({ error: 'Failed to send message.' });
  }
});

module.exports = router;
