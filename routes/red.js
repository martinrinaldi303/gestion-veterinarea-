const express = require('express');
const QRCode = require('qrcode');
const config = require('../config');
const { requireAuth } = require('../middleware/auth');
const { direccionesRed } = require('../lib/red');

const router = express.Router();

// Direcciones para abrir la app desde el celular, cada una con su código QR (SVG).
// Pide sesión: no hace falta contarle la red interna a quien no entró.
router.get('/red', requireAuth, async (req, res, next) => {
  try {
    const direcciones = await Promise.all(
      direccionesRed(config.port).map(async (d) => ({
        ...d,
        qr: await QRCode.toString(d.url, {
          type: 'svg',
          margin: 1,
          errorCorrectionLevel: 'M',
          color: { dark: '#131e1cff', light: '#ffffffff' }, // siempre oscuro sobre blanco: se escanea mejor
        }),
      }))
    );
    res.json({ puerto: config.port, direcciones });
  } catch (e) {
    next(e);
  }
});

module.exports = router;
