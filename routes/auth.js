const express = require('express');
const passport = require('../config/passport');
const config = require('../config');
const pool = require('../db/pool');
const { olvidar } = require('../lib/actividad');
const { explicarError } = require('../db/errores');

const router = express.Router();

// Motivos de rechazo que el login sabe explicar (index.html, ?error=...)
const MOTIVOS = new Set(['suspendida', 'no-autorizada']);

// Inicio del flujo OAuth de Google (sólo si hay credenciales en .env).
// prompt=select_account: en una PC compartida cada persona elige su propia cuenta.
router.get('/google', (req, res, next) => {
  if (!config.google.clientId || !config.google.clientSecret) {
    return res.redirect('/?error=google');
  }
  return passport.authenticate('google', { scope: ['profile', 'email'], prompt: 'select_account' })(
    req,
    res,
    next
  );
});

// Vuelta de Google. Los rechazos (cuenta suspendida, no autorizada, error de Google) vuelven al
// login con un motivo, en vez de un error en crudo.
router.get('/google/callback', (req, res, next) => {
  passport.authenticate('google', (err, user, info) => {
    if (err) {
      console.error(`[google] No se pudo completar el ingreso: ${explicarError(err)}`);
      return res.redirect('/?error=auth');
    }
    if (!user) {
      const motivo = info && MOTIVOS.has(info.message) ? info.message : 'auth';
      return res.redirect(`/?error=${motivo}`);
    }
    return req.logIn(user, (e) => (e ? next(e) : res.redirect('/app.html')));
  })(req, res, next);
});

// Login de desarrollo (sin Google). Sólo si ALLOW_DEV_LOGIN=true en .env
router.post('/dev', async (req, res, next) => {
  if (!config.allowDevLogin) {
    return res.status(403).json({ error: req.t('Login de desarrollo deshabilitado') });
  }
  try {
    const email = 'demo@local.test';
    const [rows] = await pool.query('SELECT id, estado FROM usuarios WHERE email = ?', [email]);
    let id;
    if (rows[0]) {
      if (rows[0].estado === 'suspendido') {
        return res.status(403).json({ error: req.t('La cuenta demo está suspendida por un administrador.') });
      }
      id = rows[0].id;
      await pool.query('UPDATE usuarios SET ultimo_ingreso = NOW() WHERE id = ?', [id]);
    } else {
      const [r] = await pool.query(
        'INSERT INTO usuarios (email, nombre, ultimo_ingreso) VALUES (?, ?, NOW())',
        [email, 'Usuario Demo']
      );
      id = r.insertId;
    }
    return req.login({ id }, (err) => (err ? next(err) : res.json({ ok: true })));
  } catch (e) {
    return next(e);
  }
});

// Usuario actual (incluye el rol: el front muestra el panel de administración si es admin).
// También sirve de "latido" para saber quién está en línea.
router.get('/me', (req, res) => {
  if (req.isAuthenticated()) return res.json({ user: req.user });
  return res.status(401).json({ user: null });
});

// Cerrar sesión
router.post('/logout', (req, res, next) => {
  if (req.user) olvidar(req.user.id);
  req.logout((err) => (err ? next(err) : res.json({ ok: true })));
});

module.exports = router;
