const express = require('express');
const { db } = require('../config/db');
const { authenticate, optionalAuthenticate, authorize } = require('../middleware/auth');
const { isTodayOrFuture, isValidTimeString, cleanText } = require('../utils/validators');
const { createNotification } = require('../utils/notifications');

const router = express.Router();

// GET /api/requests
// - Default: open customer job requests (for workers looking for work, or public browse)
// - ?mine=true: authenticated customer's own requests (all statuses) + incoming worker offers
router.get('/', optionalAuthenticate, (req, res) => {
  const { category = '', mine = '' } = req.query;

  if (mine === 'true' && !req.user) {
    return res.status(401).json({ error: 'Authentication required.' });
  }

  const conditions = [];
  const params = [];

  if (mine === 'true') {
    conditions.push('jr.customer_id = ?');
    params.push(req.user.id);
  } else {
    conditions.push("jr.status = 'open'");
  }

  if (String(category).trim()) {
    conditions.push('(c.slug = ? OR c.id = ?)');
    params.push(String(category).trim(), Number(category) || -1);
  }

  const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

  const rows = db
    .prepare(
      `SELECT jr.*,
              c.name AS category_name,
              c.slug AS category_slug,
              c.icon AS category_icon,
              u.name AS customer_name,
              u.phone AS customer_phone,
              ap.name AS assigned_provider_name,
              (SELECT COUNT(*) FROM job_offers jo WHERE jo.request_id = jr.id) AS offer_count
       FROM job_requests jr
       JOIN categories c ON jr.category_id = c.id
       JOIN users u ON jr.customer_id = u.id
       LEFT JOIN users ap ON jr.assigned_provider_id = ap.id
       ${whereClause}
       ORDER BY jr.created_at DESC, jr.id DESC`
    )
    .all(...params);

  const myOfferStmt =
    req.user && req.user.role === 'provider'
      ? db.prepare(
          'SELECT id, proposed_price, message, status, created_at FROM job_offers WHERE request_id = ? AND provider_id = ?'
        )
      : null;

  const offersForOwnerStmt = db.prepare(
    `SELECT jo.*,
            u.name AS provider_name,
            u.specialty AS provider_specialty,
            u.phone AS provider_phone
     FROM job_offers jo
     JOIN users u ON jo.provider_id = u.id
     WHERE jo.request_id = ?
     ORDER BY jo.created_at ASC, jo.id ASC`
  );

  const requests = rows.map((r) => {
    const item = { ...r, my_offer: null, offers: [] };
    if (myOfferStmt) {
      item.my_offer = myOfferStmt.get(r.id, req.user.id) || null;
    }
    if (req.user && (req.user.id === r.customer_id || req.user.role === 'admin')) {
      item.offers = offersForOwnerStmt.all(r.id);
    }
    return item;
  });

  return res.json({ requests });
});

// POST /api/requests (Customer posts a new open job request)
router.post('/', authenticate, (req, res) => {
  try {
    const {
      category_id,
      title,
      description = '',
      address,
      preferred_date,
      preferred_time,
      budget
    } = req.body || {};

    const numCatId = Number(category_id);
    const trimmedTitle = cleanText(title, 140);
    const trimmedDesc = cleanText(description, 1000);
    const trimmedAddress = cleanText(address, 250);
    const numBudget = Number(budget);

    if (!numCatId || !trimmedTitle || !trimmedAddress || !preferred_date || !preferred_time) {
      return res.status(400).json({ error: 'Title, category, date, time, and address are required.' });
    }
    if (!Number.isFinite(numBudget) || numBudget < 0 || numBudget > 1000000) {
      return res.status(400).json({ error: 'Please provide a valid budget in EGP.' });
    }
    if (!isTodayOrFuture(preferred_date)) {
      return res.status(400).json({ error: 'Preferred date must be today or in the future.' });
    }
    if (!isValidTimeString(preferred_time)) {
      return res.status(400).json({ error: 'Preferred time must use HH:MM format.' });
    }

    const cat = db.prepare('SELECT id, name FROM categories WHERE id = ?').get(numCatId);
    if (!cat) {
      return res.status(400).json({ error: 'Invalid category.' });
    }

    const result = db
      .prepare(
        `INSERT INTO job_requests (
          customer_id, category_id, title, description, address, preferred_date, preferred_time, budget, status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'open')`
      )
      .run(
        req.user.id,
        numCatId,
        trimmedTitle,
        trimmedDesc,
        trimmedAddress,
        preferred_date.trim(),
        preferred_time.trim(),
        Math.round(numBudget * 100) / 100
      );

    const requestId = Number(result.lastInsertRowid);
    const created = db.prepare('SELECT * FROM job_requests WHERE id = ?').get(requestId);

    // Notify active providers about new work available
    const providers = db.prepare("SELECT id FROM users WHERE role = 'provider' AND is_active = 1").all();
    for (const p of providers) {
      if (p.id !== req.user.id) {
        createNotification({
          userId: p.id,
          type: 'job_request_new',
          title: `New Work Available (${cat.name})`,
          message: `${req.user.name} needs "${trimmedTitle}" (${numBudget} EGP) in ${trimmedAddress}.`,
          linkView: 'provider'
        });
      }
    }

    return res.status(201).json({ request: created });
  } catch (err) {
    console.error('Create job request error:', err);
    return res.status(500).json({ error: 'Failed to post job request.' });
  }
});

// POST /api/requests/:id/offers (Tradesperson applies / says "I can come!")
router.post('/:id/offers', authenticate, authorize('provider', 'admin'), (req, res) => {
  try {
    const requestId = Number(req.params.id);
    const { proposed_price, message } = req.body || {};

    const jobReq = db.prepare('SELECT * FROM job_requests WHERE id = ?').get(requestId);
    if (!jobReq) {
      return res.status(404).json({ error: 'Job request not found.' });
    }
    if (jobReq.status !== 'open') {
      return res.status(400).json({ error: 'This job request is no longer open.' });
    }
    if (jobReq.customer_id === req.user.id) {
      return res.status(400).json({ error: 'You cannot send an offer on your own request.' });
    }

    const priceVal =
      proposed_price !== undefined && proposed_price !== '' ? Number(proposed_price) : Number(jobReq.budget);
    if (!Number.isFinite(priceVal) || priceVal < 0 || priceVal > 1000000) {
      return res.status(400).json({ error: 'Please enter a valid price in EGP.' });
    }

    const cleanMsg =
      cleanText(message, 600) || `I'm available and can come on ${jobReq.preferred_date} at ${jobReq.preferred_time}.`;

    const existing = db
      .prepare('SELECT id FROM job_offers WHERE request_id = ? AND provider_id = ?')
      .get(requestId, req.user.id);

    let offerId;
    if (existing) {
      db.prepare(
        "UPDATE job_offers SET proposed_price = ?, message = ?, status = 'pending' WHERE id = ?"
      ).run(Math.round(priceVal * 100) / 100, cleanMsg, existing.id);
      offerId = existing.id;
    } else {
      const ins = db
        .prepare(
          "INSERT INTO job_offers (request_id, provider_id, proposed_price, message, status) VALUES (?, ?, ?, ?, 'pending')"
        )
        .run(requestId, req.user.id, Math.round(priceVal * 100) / 100, cleanMsg);
      offerId = Number(ins.lastInsertRowid);
    }

    const offer = db.prepare('SELECT * FROM job_offers WHERE id = ?').get(offerId);

    createNotification({
      userId: jobReq.customer_id,
      type: 'job_offer',
      title: `${req.user.name} can take your job!`,
      message: `${req.user.name} offered ${offer.proposed_price} EGP on "${jobReq.title}": "${cleanMsg.slice(0, 80)}"`,
      linkView: 'bookings'
    });

    return res.status(existing ? 200 : 201).json({ offer });
  } catch (err) {
    console.error('Send job offer error:', err);
    return res.status(500).json({ error: 'Failed to send offer.' });
  }
});

// POST /api/requests/:id/offers/:offerId/accept (Customer accepts a worker's offer -> creates confirmed booking!)
router.post('/:id/offers/:offerId/accept', authenticate, (req, res) => {
  try {
    const requestId = Number(req.params.id);
    const offerId = Number(req.params.offerId);

    const jobReq = db.prepare('SELECT * FROM job_requests WHERE id = ?').get(requestId);
    if (!jobReq) {
      return res.status(404).json({ error: 'Job request not found.' });
    }
    if (req.user.role !== 'admin' && jobReq.customer_id !== req.user.id) {
      return res.status(403).json({ error: 'Only the customer who posted this request can accept an offer.' });
    }
    if (jobReq.status !== 'open') {
      return res.status(400).json({ error: 'This request has already been assigned or closed.' });
    }

    const offer = db
      .prepare('SELECT * FROM job_offers WHERE id = ? AND request_id = ?')
      .get(offerId, requestId);
    if (!offer) {
      return res.status(404).json({ error: 'Offer not found.' });
    }

    // Find an existing service for this provider (prefer matching category), or create a hidden reference service if they have none
    let refService =
      db
        .prepare('SELECT id FROM services WHERE provider_id = ? AND category_id = ? LIMIT 1')
        .get(offer.provider_id, jobReq.category_id) ||
      db.prepare('SELECT id FROM services WHERE provider_id = ? LIMIT 1').get(offer.provider_id);

    if (!refService) {
      const createdSvc = db
        .prepare(
          `INSERT INTO services (provider_id, category_id, title, description, price, duration_minutes, location, is_available)
           VALUES (?, ?, ?, ?, ?, 60, ?, 0)`
        )
        .run(
          offer.provider_id,
          jobReq.category_id,
          jobReq.title,
          jobReq.description || 'Custom job request',
          offer.proposed_price,
          jobReq.address
        );
      refService = { id: Number(createdSvc.lastInsertRowid) };
    }

    // Create confirmed booking with custom_title = jobReq.title
    const bkRes = db
      .prepare(
        `INSERT INTO bookings (
          customer_id, service_id, provider_id, scheduled_date, scheduled_time,
          address, notes, subtotal_price, discount_amount, promo_code, total_price,
          status, payment_status, custom_title
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, '', ?, 'confirmed', 'unpaid', ?)`
      )
      .run(
        jobReq.customer_id,
        refService.id,
        offer.provider_id,
        jobReq.preferred_date,
        jobReq.preferred_time,
        jobReq.address,
        jobReq.description || '',
        offer.proposed_price,
        offer.proposed_price,
        jobReq.title
      );

    const bookingId = Number(bkRes.lastInsertRowid);

    // Seed initial booking chat message with the worker's offer message
    db.prepare('INSERT INTO booking_messages (booking_id, sender_id, message) VALUES (?, ?, ?)').run(
      bookingId,
      offer.provider_id,
      offer.message
    );

    // Update request & offer statuses
    db.prepare(
      "UPDATE job_requests SET status = 'assigned', assigned_provider_id = ?, booking_id = ? WHERE id = ?"
    ).run(offer.provider_id, bookingId, requestId);
    db.prepare("UPDATE job_offers SET status = 'accepted' WHERE id = ?").run(offerId);
    db.prepare("UPDATE job_offers SET status = 'declined' WHERE request_id = ? AND id != ?").run(
      requestId,
      offerId
    );

    createNotification({
      userId: offer.provider_id,
      type: 'offer_accepted',
      title: 'Offer Accepted — Job Confirmed!',
      message: `${req.user.name} accepted your ${offer.proposed_price} EGP offer for "${jobReq.title}".`,
      linkView: 'provider',
      bookingId
    });

    return res.json({ bookingId, message: 'Offer accepted and booking confirmed.' });
  } catch (err) {
    console.error('Accept offer error:', err);
    return res.status(500).json({ error: 'Failed to accept offer.' });
  }
});

// PATCH /api/requests/:id/cancel
router.patch('/:id/cancel', authenticate, (req, res) => {
  const requestId = Number(req.params.id);
  const jobReq = db.prepare('SELECT * FROM job_requests WHERE id = ?').get(requestId);
  if (!jobReq) {
    return res.status(404).json({ error: 'Job request not found.' });
  }
  if (req.user.role !== 'admin' && jobReq.customer_id !== req.user.id) {
    return res.status(403).json({ error: 'Not authorized to cancel this request.' });
  }
  if (jobReq.status !== 'open') {
    return res.status(400).json({ error: 'Only open requests can be cancelled.' });
  }

  db.prepare("UPDATE job_requests SET status = 'cancelled' WHERE id = ?").run(requestId);
  return res.json({ message: 'Job request cancelled.' });
});

module.exports = router;
