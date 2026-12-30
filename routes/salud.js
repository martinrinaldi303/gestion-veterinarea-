const express = require('express');
const pool = require('../db/pool');
const config = require('../config');
const { explicarError } = require('../db/errores');
const { esEstaPC } = require('../lib/red');
const { version } = require('../lib/paginas');

const router = express.Router();

// Estado del sistema. Se monta ANTES de la sesión: responde aunque la base esté caída.
// El login y la app lo usan para mostrar un aviso claro y qué botones de ingreso hay.
router.get('/salud', async (req, res) => {
  const info = {
    // Huella de los JS y CSS que está sirviendo (deploy/subir.sh la compara con la local).
    version: version(),
    googleHabilitado: Boolean(config.google.clientId && config.google.clientSecret),
    // Google sólo vuelve a esta dirección: desde el celular (otra dirección) no se puede usar.
    baseUrl: config.baseUrl,
    // Pedido hecho desde la misma PC donde corre la app (aunque sea por la IP de la red).
    mismoEquipo: esEstaPC(req.socket.remoteAddress),
    devLogin: config.allowDevLogin,
    mailConfigurado: config.mail.configurado,
    avisos: {
      diasAntes: config.notificaciones.diasAnticipacion,
      hora: config.notificaciones.horaEnvio,
    },
  };
  try {
    await pool.query('SELECT 1');
    res.json({ db: true, ...info });
  } catch (e) {
    res.status(503).json({ db: false, motivo: req.t(explicarError(e)), codigo: e.code, ...info });
  }
});

module.exports = router;
