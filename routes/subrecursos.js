const express = require('express');
const pool = require('../db/pool');
const { requireAuth } = require('../middleware/auth');
const { SPEC, TIPOS_MEDICACION, prepararMedicacion, conMedicaciones } = require('../lib/modelos');
const { procesarCampos, errorValidacion } = require('../lib/campos');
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
const { proximaDosis, momento, alcanceStock } = require('../services/fechas');
const { ahoraDe, zonaDe } = require('../lib/zona');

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
    crear: async (conn, mascotaId, datos, usuarioId) => {
      await validarVinculo(conn, mascotaId, datos);
      return insertarMedicacion(conn, { mascota_id: mascotaId, ...datos }, usuarioId);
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
          ? await def.crear(conn, m.id, datos, req.user.id)
          : await insertarRegistro(conn, tabla, m.id, datos, medicaciones, req.user.id);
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
      // Si cambia la próxima dosis (fecha u hora), su aviso vuelve a quedar pendiente.
      const cambia = (c) => c in datos && (datos[c] || null) !== (actual[c] || null);
      const extras = def.reiniciarAviso && (cambia('proxima_fecha') || cambia('proxima_hora')) ? ['notificado = 0'] : [];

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

// Registrar una dosis aplicada: queda en el historial y se reprograma la próxima según la
// frecuencia, contando desde ESA aplicación (fecha y, si es cada N horas, hora). Una aplicación
// anterior a la última sólo suma historial (no mueve el plan). Sin fecha: ahora, en la zona
// del dueño de la mascota (aunque la registre un cuidador desde otro país).
router.post('/medicaciones/:id/aplicar', async (req, res, next) => {
  try {
    const id = idValido(req.params.id);
    const med = id && (await registroDe(pool, 'medicaciones', req.user.id, id));
    if (!med || !med.activo) throw noEncontrado('Medicación no encontrada');

    const { fecha, hora } = procesarCampos(
      { fecha: { tipo: 'fecha', etiqueta: 'Fecha' }, hora: { tipo: 'hora', etiqueta: 'Hora' } },
      req.body,
      { parcial: true }
    );
    const [[dueno]] = await pool.query('SELECT u.zona FROM mascotas m JOIN usuarios u ON u.id = m.usuario_id WHERE m.id = ?', [med.mascota_id]);
    const ahora = ahoraDe(dueno);
    const porHoras = med.frecuencia_unidad === 'horas';
    const aplicada = fecha || ahora.fecha;
    const horaAplicada = porHoras ? hora || (fecha ? null : ahora.hora) : null;
    if (porHoras && !horaAplicada) {
      throw errorValidacion('Indicá la hora en que se aplicó: la próxima dosis se cuenta desde ahí.');
    }

    const moverPlan = momento(aplicada, horaAplicada) >= momento(med.fecha_aplicacion, med.hora_aplicacion);
    const p = moverPlan ? proximaDosis(aplicada, horaAplicada, med.frecuencia_valor, med.frecuencia_unidad) : null;
    const plan = moverPlan
      ? { fecha_aplicacion: aplicada, hora_aplicacion: horaAplicada, proxima_fecha: p ? p.fecha : null, proxima_hora: p ? p.hora : null }
      : { fecha_aplicacion: med.fecha_aplicacion, hora_aplicacion: med.hora_aplicacion, proxima_fecha: med.proxima_fecha, proxima_hora: med.proxima_hora };

    // Con stock cargado, la dosis lo descuenta (salvo que se pida que no: una que se había olvidado
    // anotar y que ya estaba contada). La resta la hace la base: dos personas a la vez no se pisan.
    const descontar = med.stock != null && !(req.body && req.body.descontar === false);
    const stock = await enTransaccion(async (conn) => {
      // Primero se toma la fila: el INSERT de la dosis la bloquea para lectura (por la clave foránea) y
      // después hay que escribirla; con dos personas a la vez, cada una esperaba a la otra (deadlock).
      await conn.query('SELECT id FROM medicaciones WHERE id = ? FOR UPDATE', [id]);
      await insertar(conn, 'dosis_aplicadas', { medicacion_id: id, fecha: aplicada, hora: horaAplicada, usuario_id: req.user.id });
      if (moverPlan) await actualizar(conn, 'medicaciones', id, plan, ['notificado = 0']);
      if (descontar) {
        await conn.query('UPDATE medicaciones SET stock = GREATEST(0, stock - COALESCE(stock_por_dosis, 1)) WHERE id = ? AND stock IS NOT NULL', [id]);
      }
      return stockDe(conn, id);
    });
    res.json({ ok: true, ...plan, ...stock });
  } catch (e) {
    next(e);
  }
});

async function stockDe(db, id) {
  const [[r]] = await db.query('SELECT stock, stock_unidad, stock_por_dosis, stock_aviso_dias FROM medicaciones WHERE id = ?', [id]);
  return r;
}

// Stock de una medicación: 'entrega' suma lo que llegó, 'recuento' reemplaza lo que había por lo que se
// contó (también es la primera carga) y 'dejar' deja de llevar la cuenta. Puede venir con la unidad,
// cuánto se usa por dosis y con cuántos días avisar. Lo puede hacer cualquiera que cuide a la mascota.
router.post('/medicaciones/:id/stock', async (req, res, next) => {
  try {
    const id = idValido(req.params.id);
    const med = id && (await registroDe(pool, 'medicaciones', req.user.id, id));
    if (!med || !med.activo) throw noEncontrado('Medicación no encontrada');

    const { accion, cantidad, ...ajustes } = procesarCampos(SPEC.stock, req.body, { parcial: true });
    if (!accion) throw errorValidacion('Falta completar: {campo}.', { campo: SPEC.stock.accion.etiqueta });
    for (const k of Object.keys(ajustes)) if (ajustes[k] == null) delete ajustes[k]; // vacío = no cambiarlo
    if (accion !== 'dejar') {
      if (cantidad == null) throw errorValidacion('Falta completar: {campo}.', { campo: SPEC.stock.cantidad.etiqueta });
      if (accion === 'entrega' && cantidad <= 0) throw errorValidacion('Escribí cuánto entregaron.');
      if (med.stock == null) {
        ajustes.stock_unidad = ajustes.stock_unidad || med.stock_unidad || 'unidades';
        ajustes.stock_por_dosis = ajustes.stock_por_dosis || med.stock_por_dosis || 1;
      }
    }

    const stock = await enTransaccion(async (conn) => {
      if (accion === 'dejar') {
        await conn.query('UPDATE medicaciones SET stock = NULL WHERE id = ?', [id]);
        await conn.query('DELETE FROM avisos_stock WHERE medicacion_id = ?', [id]);
        return stockDe(conn, id);
      }
      await actualizar(conn, 'medicaciones', id, ajustes);
      await conn.query(`UPDATE medicaciones SET stock = ${accion === 'entrega' ? 'COALESCE(stock, 0) + ?' : '?'} WHERE id = ?`, [cantidad, id]);
      const r = await stockDe(conn, id);
      // Un recuento que sólo cambia los ajustes (cuándo avisar) no es un movimiento.
      if (accion === 'entrega' || Number(med.stock) !== Number(r.stock) || med.stock == null) {
        await insertar(conn, 'stock_movimientos', {
          medicacion_id: id, usuario_id: req.user.id, tipo: accion, cantidad, queda: r.stock, fecha: ahoraDe(req.user).fecha,
        });
      }
      return r;
    });
    res.json({ ok: true, ...stock });
  } catch (e) {
    next(e);
  }
});

// Todas las medicaciones/vacunas activas del usuario (vista "Medicación y vacunas").
router.get('/medicaciones', async (req, res, next) => {
  try {
    const tipo = TIPOS_MEDICACION.includes(req.query.tipo) ? req.query.tipo : null;
    const [rows] = await pool.query(
      `SELECT md.*, m.nombre AS mascota, m.alergias, DATEDIFF(md.proxima_fecha, ?) AS dias, u.zona,
         e.nombre AS enfermedad, i.nombre AS intervencion
       FROM medicaciones md JOIN mascotas m ON m.id = md.mascota_id
       JOIN usuarios u ON u.id = m.usuario_id
       LEFT JOIN enfermedades e ON e.id = md.enfermedad_id AND e.mascota_id = md.mascota_id AND e.activo = 1
       LEFT JOIN intervenciones i ON i.id = md.intervencion_id AND i.mascota_id = md.mascota_id AND i.activo = 1
       WHERE m.id IN (SELECT a.mascota_id FROM acceso_mascotas a WHERE a.usuario_id = ?) AND m.activo = 1 AND m.fecha_deceso IS NULL AND md.activo = 1
         ${tipo ? 'AND md.tipo = ?' : ''}
       ORDER BY md.proxima_fecha IS NULL, md.proxima_fecha, md.proxima_hora, m.nombre`,
      [ahoraDe(req.user).fecha, req.user.id, ...(tipo ? [tipo] : [])]
    );
    res.json(rows.map((r) => ({ ...r, zona: zonaDe(r) }))); // las horas son las del dueño
  } catch (e) {
    next(e);
  }
});

module.exports = router;
