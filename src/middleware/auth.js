const jwt = require('jsonwebtoken');
const config = require('../config');

const ANONYMOUS_USER = 'anonymous';

function extractBearer(req) {
  const h = req.headers.authorization;
  if (!h || typeof h !== 'string') return null;
  const m = h.match(/^Bearer\s+(.+)$/i);
  return m ? m[1].trim() : null;
}

function authMiddleware(req, res, next) {
  const token = extractBearer(req);
  if (token) {
    try {
      const payload = jwt.verify(token, config.jwtSecret);
      req.userId = payload.sub || payload.userId || ANONYMOUS_USER;
      return next();
    } catch {
      return res.status(401).json({
        error: 'UNAUTHORIZED',
        message: 'Invalid or expired access_token',
      });
    }
  }
  if (config.authOptional) {
    req.userId = ANONYMOUS_USER;
    return next();
  }
  return res.status(401).json({
    error: 'UNAUTHORIZED',
    message: 'Missing Authorization: Bearer token',
  });
}

module.exports = { authMiddleware, extractBearer, ANONYMOUS_USER };

