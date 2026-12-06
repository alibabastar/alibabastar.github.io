const jwt = require('jsonwebtoken');
const SECRET = process.env.JWT_SECRET || 'hotspot-secret-key-change-in-prod';

function requireAuth(req, res, next) {
  const token = req.cookies && req.cookies.token;
  if (!token) return res.redirect('/login');
  try {
    req.user = jwt.verify(token, SECRET);
    next();
  } catch {
    res.clearCookie('token');
    res.redirect('/login');
  }
}

function requireAdmin(req, res, next) {
  requireAuth(req, res, () => {
    if (req.user.role !== 'admin') return res.status(403).send('Admin only');
    next();
  });
}

module.exports = { requireAuth, requireAdmin, SECRET };
