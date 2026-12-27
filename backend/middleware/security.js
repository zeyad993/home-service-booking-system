function securityHeaders(req, res, next) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader(
    'Content-Security-Policy',
    [
      "default-src 'self'",
      "script-src 'self'",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' https://fonts.gstatic.com data:",
      "img-src 'self' data: https: http:",
      "connect-src 'self'",
      "frame-ancestors 'none'",
      "base-uri 'self'"
    ].join('; ')
  );
  next();
}

function createRateLimiter({
  windowMs = 15 * 60 * 1000,
  max = Number(process.env.AUTH_RATE_LIMIT_MAX) || 25,
  message = 'Too many attempts. Please wait a few minutes and try again.'
} = {}) {
  const hits = new Map();

  function middleware(req, res, next) {
    const now = Date.now();
    const key = req.ip || req.socket?.remoteAddress || 'unknown';
    const windowStart = now - windowMs;

    const timestamps = (hits.get(key) || []).filter((ts) => ts > windowStart);
    if (timestamps.length >= max) {
      res.setHeader('RateLimit-Limit', String(max));
      res.setHeader('RateLimit-Remaining', '0');
      return res.status(429).json({ error: message });
    }

    timestamps.push(now);
    hits.set(key, timestamps);
    res.setHeader('RateLimit-Limit', String(max));
    res.setHeader('RateLimit-Remaining', String(Math.max(0, max - timestamps.length)));
    return next();
  }

  middleware.reset = () => hits.clear();
  return middleware;
}

const authRateLimiter = createRateLimiter();

module.exports = { securityHeaders, createRateLimiter, authRateLimiter };
