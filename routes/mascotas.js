const express = require('express');
const pool = require('../db/pool');
const { requireAuth } = require('../middleware/auth');
const { SPEC, medicacionAnidada, conMedicaciones } = require('../lib/modelos');
const { procesarCampos, procesarLista } = require('../lib/campos');
const {
  noEncontrado,
  idValido,
  enTransaccion,
  mascotaDe,
  soloDueno,
  insertar,
  actualizar,
  insertarMedicacion,
  insertarRegistro,
  sincronizarPeso,
} = require('../lib/db');
const { ahoraDe, zonaDe } = require('../lib/zona');
const { datosFicha } = require('../lib/ficha');
const { faltaAvisar } = require('../services/avisos');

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

async function datosDueno(usuarioId) {
  const [[u]] = await pool.query('SELECT nombre, email, zona FROM usuarios WHERE id = ?', [usuarioId]);
  return { nombre: u ? u.nombre || u.email : null, zona: zonaDe(u) };
}

// `notificado` dice si se le avisó al dueño; a un cuidador se le muestra si se le avisó a ÉL.
async function conAvisoPropio(medicaciones, usuarioId, mascotaId) {
  const [r] = await pool.query(
    `SELECT ac.medicacion_id, ac.proxima FROM avisos_cuidador ac
     JOIN medicaciones md ON md.id = ac.medicacion_id
     WHERE ac.usuario_id = ? AND md.mascota_id = ?`,
    [usuarioId, mascotaId]
  );
  const avisada = new Map(r.map((x) => [x.medicacion_id, x.proxima]));
  return medicaciones.map((md) => ({ ...md, notificado: faltaAvisar({ ...md, es_dueno: 0, avisada: avisada.get(md.id) }) ? 0 : 1 }));
}

// Lista de mascotas con resumen (próxima dosis, cantidad de medicaciones/enfermedades)
router.get('/mascotas', async (req, res, next) => {
  try {
    const incluirBaja = req.query.incluirBaja === '1';
    const [rows] = await pool.query(
      `SELECT m.*, a.es_dueno, IF(a.es_dueno = 1, NULL, u.nombre) AS dueno,
         (SELECT MIN(md.proxima_fecha) FROM medicaciones md
           WHERE md.mascota_id = m.id AND md.activo = 1 AND md.proxima_fecha IS NOT NULL) AS proxima_dosis,
         (SELECT COUNT(*) FROM medicaciones md
           WHERE md.mascota_id = m.id AND md.activo = 1) AS cant_medicaciones,
         (SELECT COUNT(*) FROM enfermedades e
           WHERE e.mascota_id = m.id AND e.activo = 1 AND e.estado <> 'tratada') AS cant_enfermedades
       FROM mascotas m
       JOIN acceso_mascotas a ON a.mascota_id = m.id AND a.usuario_id = ?
       JOIN usuarios u ON u.id = m.usuario_id
       WHERE 1 = 1 ${incluirBaja ? '' : 'AND m.activo = 1 AND m.fecha_deceso IS NULL'}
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
    const { medicaciones, enfermedades, intervenciones, pesos, carnets, aplicaciones, entregas } = await datosFicha(pool, m.id);
    const propia = Number(m.es_dueno) === 1;
    const dueno = await datosDueno(m.usuario_id);
    res.json({
      // zona: las horas de la medicación son las del dueño (la ficha calcula "hoy" y "ahora" con ella)
      mascota: { ...aPublica(m), es_dueno: propia, dueno: propia ? null : dueno.nombre, zona: dueno.zona },
      medicaciones: propia ? medicaciones : await conAvisoPropio(medicaciones, req.user.id, m.id),
      enfermedades,
      intervenciones,
      pesos,
      // el nombre del archivo en el disco nunca sale del servidor
      carnets: carnets.map(({ archivo, ...c }) => ({ ...c, url: `/api/carnets/${c.id}/archivo` })),
      aplicaciones,
      entregas,
    });
  } catch (e) {
    next(e);
  }
});

// Alta guiada en UNA transacción: mascota + intervenciones + enfermedades (cada una con las
// medicaciones que se le indicaron) + el resto de la medicación. Se valida todo antes.
router.post('/mascotas', async (req, res, next) => {
  try {
    const datos = procesarCampos(SPEC.mascota, req.body);
    delete datos.fecha_deceso; // un alta nunca nace dada de baja
    const intervenciones = procesarLista(req.body.intervenciones, 'Intervención', conMedicaciones(SPEC.intervencion));
    const enfermedades = procesarLista(req.body.enfermedades, 'Enfermedad', conMedicaciones(SPEC.enfermedad));
    const medicaciones = procesarLista(req.body.medicaciones, 'Medicación', medicacionAnidada);

    const id = await enTransaccion(async (conn) => {
      const [r] = await insertar(conn, 'mascotas', { usuario_id: req.user.id, ...datos });
      const mascotaId = r.insertId;
      if (datos.peso_kg != null) {
        await insertar(conn, 'pesos', { mascota_id: mascotaId, fecha: ahoraDe(req.user).fecha, peso_kg: datos.peso_kg });
      }
      for (const it of intervenciones) {
        await insertarRegistro(conn, 'intervenciones', mascotaId, it.datos, it.medicaciones, req.user.id);
      }
      for (const en of enfermedades) {
        await insertarRegistro(conn, 'enfermedades', mascotaId, en.datos, en.medicaciones, req.user.id);
      }
      for (const md of medicaciones) {
        await insertarMedicacion(conn, { mascota_id: mascotaId, ...md }, req.user.id);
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
    if ('fecha_deceso' in datos && (datos.fecha_deceso || null) !== (m.fecha_deceso || null)) soloDueno(m, 'registrar o quitar su fallecimiento');
    const nuevoPeso = datos.peso_kg;
    delete datos.peso_kg;

    await enTransaccion(async (conn) => {
      await actualizar(conn, 'mascotas', m.id, datos);
      if (nuevoPeso != null && Number(nuevoPeso) !== Number(m.peso_kg)) {
        await insertar(conn, 'pesos', { mascota_id: m.id, fecha: ahoraDe(req.user).fecha, peso_kg: nuevoPeso });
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
    soloDueno(m, 'darla de baja');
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
    soloDueno(m, 'reactivarla');
    await pool.query('UPDATE mascotas SET activo = 1, fecha_deceso = NULL WHERE id = ?', [m.id]);
    res.json({ ok: true });
  } catch (e) {
    next(e);
  }
});

module.exports = router;
