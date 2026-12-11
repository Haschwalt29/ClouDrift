const jwt = require('jsonwebtoken');

function unauthorized(res, message) {
  return res.status(401).json({
    error: {
      message,
      details: null,
    },
  });
}

function requireAuth(req, res, next) {
  const header = req.get('Authorization');

  if (!header || !header.startsWith('Bearer ')) {
    return unauthorized(res, 'Authentication required');
  }

  const token = header.slice('Bearer '.length).trim();

  if (!token) {
    return unauthorized(res, 'Authentication required');
  }

  let payload;
  try {
    payload = jwt.verify(token, process.env.JWT_SECRET);
  } catch {
    return unauthorized(res, 'Invalid or expired token');
  }

  if (!payload.id) {
    return unauthorized(res, 'Invalid or expired token');
  }

  req.user = { id: payload.id };
  return next();
}

module.exports = { requireAuth };
