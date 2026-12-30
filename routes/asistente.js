const express = require('express');
const { requireAuth } = require('../middleware/auth');
const { responder } = require('../services/asistente');

const router = express.Router();

router.post('/asistente', requireAuth, async (req, res, next) => {
  try {
    const pregunta = String(req.body.pregunta || '').slice(0, 500);
    res.json(await responder(req.user.id, pregunta, req.idioma, req.user.zona));
  } catch (e) {
    next(e);
  }
});

module.exports = router;
