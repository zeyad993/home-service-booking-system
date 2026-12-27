const express = require('express');
const { db } = require('../config/db');
const { authenticate } = require('../middleware/auth');

const router = express.Router();

router.use(authenticate);

// GET /api/notifications
router.get('/', (req, res) => {
  const notifications = db
    .prepare(
      `SELECT *
       FROM notifications
       WHERE user_id = ?
       ORDER BY created_at DESC, id DESC
       LIMIT 35`
    )
    .all(req.user.id);

  const unreadCount = db
    .prepare('SELECT COUNT(*) AS count FROM notifications WHERE user_id = ? AND is_read = 0')
    .get(req.user.id).count;

  return res.json({ notifications, unreadCount });
});

// PATCH /api/notifications/read-all
router.patch('/read-all', (req, res) => {
  db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ? AND is_read = 0').run(req.user.id);
  return res.json({ message: 'All notifications marked as read.', unreadCount: 0 });
});

// PATCH /api/notifications/:id/read
router.patch('/:id/read', (req, res) => {
  const notifId = Number(req.params.id);
  const notif = db.prepare('SELECT id, user_id FROM notifications WHERE id = ?').get(notifId);
  if (!notif || notif.user_id !== req.user.id) {
    return res.status(404).json({ error: 'Notification not found.' });
  }

  db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ?').run(notifId);
  const unreadCount = db
    .prepare('SELECT COUNT(*) AS count FROM notifications WHERE user_id = ? AND is_read = 0')
    .get(req.user.id).count;

  return res.json({ unreadCount });
});

module.exports = router;
