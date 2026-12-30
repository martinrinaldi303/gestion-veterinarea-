const express = require('express');
const pool = require('../db/pool');
const config = require('../config');
const { requireAuth } = require('../middleware/auth');
const { errorValidacion } = require('../lib/campos');
const { esEmailValido, normalizarEmail } = require('../lib/cuentas');
const { zonaValida } = require('../services/fechas');
const { zonaDe } = require('../lib/zona');
const { horaValida, preferencias, DIAS_PERMITIDOS } = require('../services/avisos');
const { enviarPrueba } = require('../services/notificaciones');

// Preferencias de avisos del usuario logueado: a qué correo, a qué hora (y en qué zona
// horaria) y con cuánta anticipación.
const router = express.Router();
router.use('/avisos', requireAuth);

const ESPERA_PRUEBA_MS = 60 * 1000; // un correo de prueba por minuto por usuario
const ultimaPrueba = new Map();

const porDefecto = () => ({
  hora: config.notificaciones.horaEnvio,
  dias: config.notificaciones.diasAnticipacion,
});

async function cargar(id) {
  const [r] = await pool.query(
    'SELECT id, email, aviso_activo, aviso_email, aviso_hora, aviso_dias, aviso_ultimo, zona FROM usuarios WHERE id = ?',
    [id]
  );
  return r[0];
}

function respuesta(u) {
  const pref = preferencias(u, porDefecto());
  return {
    activo: pref.activo,
    email: u.aviso_email || '', // lo elegido ('' = el correo de la cuenta)
    destino: pref.destino,
    emailCuenta: u.email,
    hora: pref.hora,
    dias: pref.dias,
    ultimo: pref.ultimo,
    opcionesDias: DIAS_PERMITIDOS,
    zona: zonaDe(u),
    envioActivo: config.mail.configurado,
  };
}

router.get('/avisos', async (req, res, next) => {
  try {
    res.json(respuesta(await cargar(req.user.id)));
  } catch (e) {
    next(e);
  }
});

router.put('/avisos', async (req, res, next) => {
  try {
    const b = req.body || {};
    const cambios = {};
    if (b.activo !== undefined) {
      cambios.aviso_activo = [true, 1, '1', 'true'].includes(b.activo) ? 1 : 0;
    }
    if (b.email !== undefined) {
      const email = normalizarEmail(b.email);
      if (email && !esEmailValido(email)) {
        throw errorValidacion('Escribí un correo válido, o dejalo vacío para usar el de tu cuenta.');
      }
      // Igual al de la cuenta = sin preferencia propia (si la cuenta cambia de correo, lo sigue).
      cambios.aviso_email = email && email !== normalizarEmail(req.user.email) ? email : null;
    }
    if (b.hora !== undefined) {
      if (!horaValida(b.hora)) throw errorValidacion('Elegí una hora válida.');
      cambios.aviso_hora = b.hora;
    }
    if (b.dias !== undefined) {
      const dias = Number(b.dias);
      if (!DIAS_PERMITIDOS.includes(dias)) throw errorValidacion('Elegí una anticipación de la lista.');
      cambios.aviso_dias = dias;
    }
    if (b.zona !== undefined) {
      if (!zonaValida(b.zona)) throw errorValidacion('Elegí una zona horaria de la lista.');
      if (b.zona !== req.user.zona) {
        cambios.zona = b.zona;
        // "El último día avisado" era de la otra zona: sin esto, al pasar a una donde todavía es ayer
        // se salteaba un día. No repite avisos, porque las dosis ya avisadas quedan marcadas.
        cambios.aviso_ultimo = null;
      }
    }
    const cols = Object.keys(cambios); // nombres fijos de esta función, nunca del cliente
    if (!cols.length) throw errorValidacion('No hay cambios.');
    await pool.query(`UPDATE usuarios SET ${cols.map((c) => `${c} = ?`).join(', ')} WHERE id = ?`, [
      ...cols.map((c) => cambios[c]),
      req.user.id,
    ]);
    res.json(respuesta(await cargar(req.user.id)));
  } catch (e) {
    next(e);
  }
});

// La zona que detectó el navegador: sólo se guarda si la cuenta todavía no tiene ninguna (nunca pisa
// la elegida, por ejemplo al abrir la app de viaje). Devuelve la que quedó.
router.put('/avisos/zona', async (req, res, next) => {
  try {
    const { zona } = req.body || {};
    if (!zonaValida(zona)) throw errorValidacion('Elegí una zona horaria de la lista.');
    await pool.query('UPDATE usuarios SET zona = ?, aviso_ultimo = NULL WHERE id = ? AND zona IS NULL', [zona, req.user.id]);
    res.json({ zona: zonaDe(await cargar(req.user.id)) });
  } catch (e) {
    next(e);
  }
});

// Manda un correo de prueba al destino elegido (no marca ninguna dosis como avisada).
router.post('/avisos/prueba', async (req, res, next) => {
  try {
    const antes = ultimaPrueba.get(req.user.id) || 0;
    const espera = Math.ceil((antes + ESPERA_PRUEBA_MS - Date.now()) / 1000);
    if (espera > 0) {
      const e = errorValidacion('Esperá {n} segundos para mandar otra prueba.', { n: espera });
      e.status = 429;
      throw e;
    }
    ultimaPrueba.set(req.user.id, Date.now());
    res.json(await enviarPrueba(req.user.id));
  } catch (e) {
    next(e);
  }
});

module.exports = router;
