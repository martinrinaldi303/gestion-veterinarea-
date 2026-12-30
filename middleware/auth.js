// Exige que haya una sesión iniciada. Se usa solo en rutas /api, así que
// siempre responde 401 en JSON; el redirect al login lo maneja el front.
function requireAuth(req, res, next) {
  if (req.isAuthenticated && req.isAuthenticated()) return next();
  return res.status(401).json({ error: req.t('No autenticado') });
}

// Sólo administradores (rol calculado en deserializeUser: base + ADMIN_EMAILS).
function requireAdmin(req, res, next) {
  if (!(req.isAuthenticated && req.isAuthenticated())) {
    return res.status(401).json({ error: req.t('No autenticado') });
  }
  if (req.user.rol !== 'admin') {
    return res.status(403).json({ error: req.t('Sólo para administradores.') });
  }
  return next();
}

module.exports = { requireAuth, requireAdmin };
