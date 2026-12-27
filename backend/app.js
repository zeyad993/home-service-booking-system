const path = require('path');
const express = require('express');
const cors = require('cors');
const { securityHeaders } = require('./middleware/security');

const authRoutes = require('./routes/auth');
const serviceRoutes = require('./routes/services');
const bookingRoutes = require('./routes/bookings');
const reviewRoutes = require('./routes/reviews');
const notificationRoutes = require('./routes/notifications');
const { router: promoRoutes } = require('./routes/promos');
const adminRoutes = require('./routes/admin');
const requestRoutes = require('./routes/requests');

function createApp() {
  const app = express();

  app.disable('x-powered-by');
  app.use(securityHeaders);
  app.use(
    cors({
      origin: process.env.CORS_ORIGIN ? process.env.CORS_ORIGIN.split(',') : true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']
    })
  );
  app.use(express.json({ limit: '100kb' }));

  // Health check
  app.get('/api/health', (req, res) => {
    res.json({
      status: 'ok',
      service: 'HomeCare — Home Service Booking System API',
      version: '2.0.0'
    });
  });

  // API Routes
  app.use('/api/auth', authRoutes);
  app.use('/api/services', serviceRoutes);
  app.use('/api/bookings', bookingRoutes);
  app.use('/api/reviews', reviewRoutes);
  app.use('/api/notifications', notificationRoutes);
  app.use('/api/promos', promoRoutes);
  app.use('/api/admin', adminRoutes);
  app.use('/api/requests', requestRoutes);

  // Serve Frontend static files
  const frontendDir = path.resolve(__dirname, '..', 'frontend');
  app.use(express.static(frontendDir));

  app.get('*', (req, res) => {
    if (req.path.startsWith('/api')) {
      return res.status(404).json({ error: 'API route not found.' });
    }
    return res.sendFile(path.join(frontendDir, 'index.html'));
  });

  // Centralized error handler (including malformed JSON / payload too large)
  app.use((err, req, res, next) => {
    if (err?.type === 'entity.too.large') {
      return res.status(413).json({ error: 'Request payload is too large.' });
    }
    if (err instanceof SyntaxError && 'body' in err) {
      return res.status(400).json({ error: 'Malformed JSON in request body.' });
    }
    console.error('Unhandled API error:', err);
    return res.status(500).json({ error: 'Internal server error.' });
  });

  return app;
}

const app = createApp();

module.exports = { app, createApp };
