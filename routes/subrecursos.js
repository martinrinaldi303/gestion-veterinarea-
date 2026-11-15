const express = require('express');
const pool = require('../db/pool');
const { requireAuth } = require('../middleware/auth');
const { SPEC, TIPOS_MEDICACION, prepararMedicacion, conMedicaciones } = require('../lib/modelos');
const { procesarCampos } = require('../lib/campos');
const {
  noEncontrado,
  idValido,
  enTransaccion,
  mascotaDe,
  registroDe,
  insertar,
  actualizar,
  insertarMedicacion,
  insertarRegistro,
  validarVinculo,
  sincronizarPeso,
} = require('../lib/db');
const { hoyISO, sumarFrecuencia } = require('../services/fechas');

const router = express.Router();
router.use(requireAuth);

// Registros que cuelgan de una mascota. Rutas explícitas por tabla (sin comodines
// tipo /:recurso/:id, que se "comían" rutas de otros routers).
const RECURSOS = {
  medicaciones: {
    spec: SPEC.medicacion,
    preparar: prepararMedicacion,
    // la primera aplicación también queda en el historial de dosis (insertarMedicacion), y la
    // enfermedad o intervención a la que se asocia tiene que ser de la misma mascota
    crear: async (conn, mascotaId, datos) => {
      await validarVinculo(conn, mascotaId, datos);
      return insertarMedicacion(conn, { mascota_id: mascotaId, ...datos });
    },
    validarEdicion: (db, actual, datos) => validarVinculo(db, actual.mascota_id, datos, actual),
    reiniciarAviso: true, // si cambia la próxima dosis, vuelve a quedar pendiente de mail
  },
  // Se pueden cargar junto con varias medicaciones para ellas (body.medicaciones).
  enfermedades: { spec: SPEC.enfermedad, conMedicaciones: conMedicaciones(SPEC.enfermedad) },
  intervenciones: { spec: SPEC.intervencion, conMedicaciones: conMedicaciones(SPEC.intervencion) },
  pesos: { spec: SPEC.peso, sincronizarPeso: true },
};

for (const [tabla, def] of Object.entries(RECURSOS)) {
  // Crear
  router.post(`/mascotas/:mascotaId/${tabla}`, async (req, res, next) => {
    try {
      const mascotaId = idValido(req.params.mascotaId);
      const m = mascotaId && (await mascotaDe(pool, req.user.id, mascotaId));
      if (!m) throw noEncontrado('Mascota no encontrada');

      let datos;
      let medicaciones = [];
      if (def.conMedicaciones) ({ datos, medicaciones } = def.conMedicaciones(req.body));
      else datos = procesarCampos(def.spec, req.body);
      if (def.preparar) datos = def.preparar(datos);

      const id = await enTransaccion(async (conn) => {
        const nuevo = def.crear
          ? await def.crear(conn, m.id, datos)
          : await insertarRegistro(conn, tabla, m.id, datos, medicaciones);
        if (def.sincronizarPeso) await sincronizarPeso(conn, m.id);
        return nuevo;
      });
      res.status(201).json({ id });
    } catch (e) {
      next(e);
    }
  });

  // Editar
  router.put(`/${tabla}/:id`, async (req, res, next) => {
    try {
      const id = idValido(req.params.id);
      const actual = id && (await registroDe(pool, tabla, req.user.id, id));
      if (!actual || !actual.activo) throw noEncontrado();

      let datos = procesarCampos(def.spec, req.body, { parcial: true });
      if (def.preparar) datos = def.preparar(datos, actual);
      if (def.validarEdicion) await def.validarEdicion(pool, actual, datos);
      const extras = def.reiniciarAviso && 'proxima_fecha' in datos ? ['notificado = 0'] : [];

      await enTransaccion(async (conn) => {
        await actualizar(conn, tabla, id, datos, extras);
        if (def.sincronizarPeso) await sincronizarPeso(conn, actual.mascota_id);
      });
      res.json({ ok: true });
    } catch (e) {
      next(e);
    }
  });

  // Baja lógica
  router.delete(`/${tabla}/:id`, async (req, res, next) => {
    try {
      const id = idValido(req.params.id);
      const actual = id && (await registroDe(pool, tabla, req.user.id, id));
      if (!actual) throw noEncontrado();
      await enTransaccion(async (conn) => {
        await conn.query(`UPDATE \`${tabla}\` SET activo = 0 WHERE id = ?`, [id]);
        if (def.sincronizarPeso) await sincronizarPeso(conn, actual.mascota_id);
      });
      res.json({ ok: true });
    } catch (e) {
      next(e);
    }
  });
}

// Registrar una dosis aplicada: queda en el historial y se reprograma la próxima
// según la frecuencia. Una fecha vieja sólo suma historial (no mueve el plan).
router.post('/medicaciones/:id/aplicar', async (req, res, next) => {
  try {
    const id = idValido(req.params.id);
    const med = id && (await registroDe(pool, 'medicaciones', req.user.id, id));
    if (!med || !med.activo) throw noEncontrado('Medicación no encontrada');

    const { fecha } = procesarCampos({ fecha: { tipo: 'fecha', etiqueta: 'Fecha' } }, req.body, {
      parcial: true,
    });
    const aplicada = fecha || hoyISO();
    const moverPlan = aplicada >= med.fecha_aplicacion;
    const proxima = moverPlan
      ? sumarFrecuencia(aplicada, med.frecuencia_valor, med.frecuencia_unidad)
      : med.proxima_fecha;

    await enTransaccion(async (conn) => {
      await insertar(conn, 'dosis_aplicadas', { medicacion_id: id, fecha: aplicada });
      if (moverPlan) {
        await conn.query(
          'UPDATE medicaciones SET fecha_aplicacion = ?, proxima_fecha = ?, notificado = 0 WHERE id = ?',
          [aplicada, proxima, id]
        );
      }
    });
    res.json({ ok: true, fecha_aplicacion: moverPlan ? aplicada : med.fecha_aplicacion, proxima_fecha: proxima });
  } catch (e) {
    next(e);
  }
});

// Todas las medicaciones/vacunas activas del usuario (vista "Medicación y vacunas").
router.get('/medicaciones', async (req, res, next) => {
  try {
    const tipo = TIPOS_MEDICACION.includes(req.query.tipo) ? req.query.tipo : null;
    const [rows] = await pool.query(
      `SELECT md.*, m.nombre AS mascota, DATEDIFF(md.proxima_fecha, CURDATE()) AS dias,
         e.nombre AS enfermedad, i.nombre AS intervencion
       FROM medicaciones md JOIN mascotas m ON m.id = md.mascota_id
       LEFT JOIN enfermedades e ON e.id = md.enfermedad_id AND e.mascota_id = md.mascota_id AND e.activo = 1
       LEFT JOIN intervenciones i ON i.id = md.intervencion_id AND i.mascota_id = md.mascota_id AND i.activo = 1
       WHERE m.usuario_id = ? AND m.activo = 1 AND m.fecha_deceso IS NULL AND md.activo = 1
         ${tipo ? 'AND md.tipo = ?' : ''}
       ORDER BY md.proxima_fecha IS NULL, md.proxima_fecha, m.nombre`,
      tipo ? [req.user.id, tipo] : [req.user.id]
    );
    res.json(rows);
  } catch (e) {
    next(e);
  }
});

module.exports = router;
