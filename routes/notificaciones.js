const express = require('express');
const { requireAuth } = require('../middleware/auth');
const { procesar } = require('../services/notificaciones');

const router = express.Router();

// Botón "Notificar": revisa ya las dosis del usuario logueado y le manda el aviso a su correo
// elegido, sin esperar su hora. Si tiene los avisos apagados responde { apagados: true }.
router.post('/notificaciones/probar', requireAuth, async (req, res, next) => {
  try {
    const r = await procesar(req.user.id);
    res.json(r);
  } catch (e) {
    next(e);
  }
});

module.exports = router;
