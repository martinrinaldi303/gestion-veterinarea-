const express = require('express');
const pool = require('../db/pool');
const { requireAuth } = require('../middleware/auth');
const { errorValidacion } = require('../lib/campos');
const { normalizarIdioma } = require('../services/idiomas');

// El idioma que eligió la persona (selector de la barra superior). Se guarda en la cuenta para
// que los correos, las notificaciones y el asistente le hablen en ese idioma.
const router = express.Router();
router.use('/idioma', requireAuth);

router.put('/idioma', async (req, res, next) => {
  try {
    const idioma = normalizarIdioma(req.body && req.body.idioma);
    if (!idioma) throw errorValidacion('Idioma no disponible.');
    await pool.query('UPDATE usuarios SET idioma = ? WHERE id = ?', [idioma, req.user.id]);
    res.json({ idioma });
  } catch (e) {
    next(e);
  }
});

module.exports = router;
