const express = require('express');
const pool = require('../db/pool');
const { requireAuth } = require('../middleware/auth');
const { SPEC, prepararMedicacion } = require('../lib/modelos');
const { procesarCampos, errorValidacion } = require('../lib/campos');
const {
  noEncontrado,
  idValido,
  enTransaccion,
  mascotaDe,
  insertar,
  actualizar,
  sincronizarPeso,
} = require('../lib/db');
const { hoyISO } = require('../services/fechas');

const router = express.Router();
router.use(requireAuth);

// Nunca se expone el nombre del archivo: el front usa una URL autenticada.
// ?v= cambia cuando cambia la foto (evita que el navegador muestre la vieja).
function aPublica(m) {
  const { foto, ...resto } = m;
  return { ...resto, foto_url: foto ? `/api/mascotas/${m.id}/foto?v=${foto.slice(0, 8)}` : null };
}

async function cargar(req) {
  const id = idValido(req.params.id);
  const m = id && (await mascotaDe(pool, req.user.id, id));
  if (!m) throw noEncontrado('Mascota no encontrada');
  return m;
}

// Valida una lista de sub-registros del alta e indica cuál falló ("Medicación 2: ...").
function validarLista(lista, etiqueta, spec, preparar) {
  if (lista === undefined) return [];
  if (!Array.isArray(lista)) throw errorValidacion(`${etiqueta}: formato inválido.`);
  if (lista.length > 30) throw errorValidacion(`${etiqueta}: demasiados registros.`);
  return lista.map((item, i) => {
    try {
      const datos = procesarCampos(spec, item);
      return preparar ? preparar(datos) : datos;
    } catch (e) {
      e.message = `${etiqueta} ${i + 1}: ${e.message}`;
      throw e;
    }
  });
}

// Lista de mascotas con resumen (próxima dosis, cantidad de medicaciones/enfermedades)
router.get('/mascotas', async (req, res, next) => {
  try {
    const incluirBaja = req.query.incluirBaja === '1';
    const [rows] = await pool.query(
      `SELECT m.*,
         (SELECT MIN(md.proxima_fecha) FROM medicaciones md
           WHERE md.mascota_id = m.id AND md.activo = 1 AND md.proxima_fecha IS NOT NULL) AS proxima_dosis,
         (SELECT COUNT(*) FROM medicaciones md
           WHERE md.mascota_id = m.id AND md.activo = 1) AS cant_medicaciones,
         (SELECT COUNT(*) FROM enfermedades e
           WHERE e.mascota_id = m.id AND e.activo = 1 AND e.estado <> 'tratada') AS cant_enfermedades
       FROM mascotas m
       WHERE m.usuario_id = ? ${incluirBaja ? '' : 'AND m.activo = 1 AND m.fecha_deceso IS NULL'}
       ORDER BY (m.activo = 1 AND m.fecha_deceso IS NULL) DESC, m.nombre`,
      [req.user.id]
    );
    res.json(rows.map(aPublica));
  } catch (e) {
    next(e);
  }
});

// Ficha completa (historial sanitario)
router.get('/mascotas/:id', async (req, res, next) => {
  try {
    const m = await cargar(req);
    const q = (sql) => pool.query(sql, [m.id]).then(([r]) => r);
    const [medicaciones, enfermedades, intervenciones, pesos, carnets, aplicaciones] =
      await Promise.all([
        q(`SELECT * FROM medicaciones WHERE mascota_id = ? AND activo = 1
           ORDER BY proxima_fecha IS NULL, proxima_fecha, nombre`),
        q(`SELECT * FROM enfermedades WHERE mascota_id = ? AND activo = 1
           ORDER BY estado = 'tratada', fecha_diagnostico DESC`),
        q(`SELECT * FROM intervenciones WHERE mascota_id = ? AND activo = 1
           ORDER BY fecha IS NULL, fecha DESC`),
        q(`SELECT id, fecha, peso_kg FROM pesos WHERE mascota_id = ? AND activo = 1
           ORDER BY fecha, id`),
        q(`SELECT id, nombre_original, mime, tamano, creado_en FROM carnets
           WHERE mascota_id = ? AND activo = 1 ORDER BY id DESC`),
        q(`SELECT d.id, d.fecha, d.medicacion_id, md.nombre, md.tipo
           FROM dosis_aplicadas d JOIN medicaciones md ON md.id = d.medicacion_id
           WHERE md.mascota_id = ? AND md.activo = 1
           ORDER BY d.fecha DESC, d.id DESC`),
      ]);
    res.json({
      mascota: aPublica(m),
      medicaciones,
      enfermedades,
      intervenciones,
      pesos,
      carnets: carnets.map((c) => ({ ...c, url: `/api/carnets/${c.id}/archivo` })),
      aplicaciones,
    });
  } catch (e) {
    next(e);
  }
});

// Alta guiada: mascota + intervenciones + medicaciones (con frecuencia) en UNA transacción.
router.post('/mascotas', async (req, res, next) => {
  try {
    const datos = procesarCampos(SPEC.mascota, req.body);
    delete datos.fecha_deceso; // un alta nunca nace dada de baja
    const intervenciones = validarLista(req.body.intervenciones, 'Intervención', SPEC.intervencion);
    const medicaciones = validarLista(
      req.body.medicaciones,
      'Medicación',
      SPEC.medicacion,
      prepararMedicacion
    );

    const id = await enTransaccion(async (conn) => {
      const [r] = await insertar(conn, 'mascotas', { usuario_id: req.user.id, ...datos });
      const mascotaId = r.insertId;
      if (datos.peso_kg != null) {
        await insertar(conn, 'pesos', { mascota_id: mascotaId, fecha: hoyISO(), peso_kg: datos.peso_kg });
      }
      for (const it of intervenciones) {
        await insertar(conn, 'intervenciones', { mascota_id: mascotaId, ...it });
      }
      for (const md of medicaciones) {
        const [rm] = await insertar(conn, 'medicaciones', { mascota_id: mascotaId, ...md });
        await insertar(conn, 'dosis_aplicadas', { medicacion_id: rm.insertId, fecha: md.fecha_aplicacion });
      }
      return mascotaId;
    });
    res.status(201).json({ id });
  } catch (e) {
    next(e);
  }
});

// Edición. Si cambia el peso, se agrega un punto al historial de peso.
router.put('/mascotas/:id', async (req, res, next) => {
  try {
    const m = await cargar(req);
    const datos = procesarCampos(SPEC.mascota, req.body, { parcial: true });
    const nuevoPeso = datos.peso_kg;
    delete datos.peso_kg;

    await enTransaccion(async (conn) => {
      await actualizar(conn, 'mascotas', m.id, datos);
      if (nuevoPeso != null && Number(nuevoPeso) !== Number(m.peso_kg)) {
        await insertar(conn, 'pesos', { mascota_id: m.id, fecha: hoyISO(), peso_kg: nuevoPeso });
        await sincronizarPeso(conn, m.id);
      }
    });
    res.json({ ok: true });
  } catch (e) {
    next(e);
  }
});

// Baja lógica (nada se borra)
router.delete('/mascotas/:id', async (req, res, next) => {
  try {
    const m = await cargar(req);
    await pool.query('UPDATE mascotas SET activo = 0 WHERE id = ?', [m.id]);
    res.json({ ok: true });
  } catch (e) {
    next(e);
  }
});

// Reactivar: quita la baja y la fecha de deceso
router.post('/mascotas/:id/reactivar', async (req, res, next) => {
  try {
    const m = await cargar(req);
    await pool.query('UPDATE mascotas SET activo = 1, fecha_deceso = NULL WHERE id = ?', [m.id]);
    res.json({ ok: true });
  } catch (e) {
    next(e);
  }
});

module.exports = router;
