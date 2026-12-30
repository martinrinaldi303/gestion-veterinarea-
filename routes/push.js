// Notificaciones push de cada usuario: el front pide la clave pública, el navegador crea la
// suscripción y la guardamos (una por dispositivo). Ver services/push.js.
const express = require('express');
const pool = require('../db/pool');
const config = require('../config');
const { requireAuth } = require('../middleware/auth');
const { errorValidacion } = require('../lib/campos');
const push = require('../services/push');

const router = express.Router();
router.use('/push', requireAuth);

const ultimaPrueba = new Map(); // usuarioId -> momento (una prueba por minuto)

router.get('/push', async (req, res, next) => {
  try {
    const [[c]] = await pool.query('SELECT COUNT(*) AS n FROM push_suscripciones WHERE usuario_id = ?', [req.user.id]);
    res.json({ activo: config.push.configurado, clave: config.push.publica || null, dispositivos: c.n });
  } catch (e) {
    next(e);
  }
});

function leerSuscripcion(body) {
  const s = body && body.suscripcion;
  const endpoint = s && typeof s.endpoint === 'string' ? s.endpoint : '';
  const keys = (s && s.keys) || {};
  if (!/^https:\/\/[^\s]{10,690}$/.test(endpoint) || typeof keys.p256dh !== 'string' || typeof keys.auth !== 'string' ||
      keys.p256dh.length > 255 || keys.auth.length > 255) {
    throw errorValidacion('El navegador no devolvió una suscripción válida.');
  }
  return { endpoint, p256dh: keys.p256dh, auth: keys.auth };
}

router.post('/push/suscribir', async (req, res, next) => {
  try {
    if (!config.push.configurado) throw errorValidacion('Las notificaciones todavía no están activadas en el servidor.');
    const s = leerSuscripcion(req.body);
    // Un dispositivo es de una sola cuenta: si otra lo tenía (PC compartida), pasa a esta.
    await pool.query(
      `INSERT INTO push_suscripciones (usuario_id, endpoint, p256dh, auth) VALUES (?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE usuario_id = VALUES(usuario_id), p256dh = VALUES(p256dh), auth = VALUES(auth)`,
      [req.user.id, s.endpoint, s.p256dh, s.auth]
    );
    res.status(201).json({ ok: true });
  } catch (e) {
    next(e);
  }
});

router.post('/push/desuscribir', async (req, res, next) => {
  try {
    const endpoint = req.body && typeof req.body.endpoint === 'string' ? req.body.endpoint : '';
    await pool.query('DELETE FROM push_suscripciones WHERE usuario_id = ? AND endpoint = ?', [req.user.id, endpoint]);
    res.json({ ok: true });
  } catch (e) {
    next(e);
  }
});

router.post('/push/prueba', async (req, res, next) => {
  try {
    const antes = ultimaPrueba.get(req.user.id) || 0;
    const espera = Math.ceil((antes + 60000 - Date.now()) / 1000);
    if (espera > 0) {
      const e = errorValidacion('Esperá {n} segundos para mandar otra prueba.', { n: espera });
      e.status = 429;
      throw e;
    }
    ultimaPrueba.set(req.user.id, Date.now());
    const enviados = await push.enviarA([req.user.id], {
      title: 'Mi Fauna',
      body: req.t('Así te van a llegar los avisos de las dosis.'),
      tag: 'prueba',
    });
    res.json({ enviados });
  } catch (e) {
    next(e);
  }
});

module.exports = router;
