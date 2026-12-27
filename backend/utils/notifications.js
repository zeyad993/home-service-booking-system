const { db } = require('../config/db');
const { cleanText } = require('./validators');

function createNotification({ userId, type = 'info', title, message, linkView = '', bookingId = null }) {
  if (!userId || !title || !message) return null;
  try {
    const res = db
      .prepare(
        `INSERT INTO notifications (user_id, type, title, message, link_view, booking_id)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(
        Number(userId),
        cleanText(type, 30) || 'info',
        cleanText(title, 140),
        cleanText(message, 400),
        cleanText(linkView, 40),
        bookingId ? Number(bookingId) : null
      );
    return Number(res.lastInsertRowid);
  } catch (err) {
    console.error('Notification creation error:', err);
    return null;
  }
}

module.exports = { createNotification };
