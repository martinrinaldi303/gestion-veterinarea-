const pool = require('../db/pool');
const { errorValidacion } = require('./campos');

// Tablas hijas de `mascotas` que se pueden consultar por id (whitelist para SQL dinámico).
const TABLAS_HIJAS = new Set(['medicaciones', 'enfermedades', 'intervenciones', 'pesos', 'carnets', 'compartidos', 'cuidadores']);

function noEncontrado(mensaje = 'No encontrado') {
  const e = new Error(mensaje);
  e.status = 404;
  e.plantilla = mensaje;
  return e;
}

function idValido(v) {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : null;
}

// Ejecuta fn(conn) dentro de una transacción; si algo falla, no queda nada a medias.
async function enTransaccion(fn) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const resultado = await fn(conn);
    await conn.commit();
    return resultado;
  } catch (e) {
    await conn.rollback().catch(() => {});
    throw e;
  } finally {
    conn.release();
  }
}

// Mascota sólo si el usuario puede verla: es su dueño o la cuida (vista acceso_mascotas).
// Si no, null => 404 sin revelar que existe. Trae es_dueno (1 o 0).
async function mascotaDe(db, usuarioId, mascotaId) {
  const [r] = await db.query(
    `SELECT m.*, a.es_dueno FROM mascotas m
     JOIN acceso_mascotas a ON a.mascota_id = m.id AND a.usuario_id = ?
     WHERE m.id = ?`,
    [usuarioId, mascotaId]
  );
  return r[0] || null;
}

// Registro de una tabla hija sólo si el usuario puede ver su mascota. Trae es_dueno.
async function registroDe(db, tabla, usuarioId, id) {
  if (!TABLAS_HIJAS.has(tabla)) throw new Error(`Tabla no permitida: ${tabla}`);
  const [r] = await db.query(
    `SELECT r.*, a.es_dueno FROM \`${tabla}\` r
     JOIN acceso_mascotas a ON a.mascota_id = r.mascota_id AND a.usuario_id = ?
     WHERE r.id = ?`,
    [usuarioId, id]
  );
  return r[0] || null;
}

// Lo que sólo puede hacer el dueño (dar de baja, links compartidos, cuidadores): 403 para un
// cuidador, que sí puede ver y cargar datos.
function soloDueno(registro, accion = 'hacer esto') {
  if (registro && Number(registro.es_dueno) === 1) return;
  const e = errorValidacion('Sólo el dueño de la mascota puede {accion}.', { accion });
  e.status = 403;
  throw e;
}

// INSERT/UPDATE a partir de un objeto. Las columnas salen de lib/modelos.js, nunca del cliente.
function insertar(db, tabla, datos) {
  const cols = Object.keys(datos);
  return db.query(
    `INSERT INTO \`${tabla}\` (${cols.map((c) => `\`${c}\``).join(', ')})
     VALUES (${cols.map(() => '?').join(', ')})`,
    cols.map((c) => datos[c])
  );
}

function actualizar(db, tabla, id, datos, extras = []) {
  const cols = Object.keys(datos);
  const sets = cols.map((c) => `\`${c}\` = ?`).concat(extras);
  if (!sets.length) return Promise.resolve();
  return db.query(`UPDATE \`${tabla}\` SET ${sets.join(', ')} WHERE id = ?`, [
    ...cols.map((c) => datos[c]),
    id,
  ]);
}

// Una medicación nueva: su primera aplicación también queda en el historial de dosis, con quién la
// cargó (usuarioId).
async function insertarMedicacion(db, datos, usuarioId) {
  const [r] = await insertar(db, 'medicaciones', datos);
  await insertar(db, 'dosis_aplicadas', {
    medicacion_id: r.insertId,
    fecha: datos.fecha_aplicacion,
    hora: datos.hora_aplicacion || null,
    usuario_id: usuarioId || null,
  });
  return r.insertId;
}

// Tablas a las que se puede asociar una medicación, y su columna en `medicaciones`.
const VINCULOS = { enfermedades: 'enfermedad_id', intervenciones: 'intervencion_id' };

// Un registro de la ficha con las medicaciones que se indicaron para él (enfermedad o
// intervención; pesos y demás no llevan). Devuelve el id del registro.
async function insertarRegistro(db, tabla, mascotaId, datos, medicaciones = [], usuarioId = null) {
  if (medicaciones.length && !VINCULOS[tabla]) throw new Error(`${tabla} no lleva medicaciones`);
  const [r] = await insertar(db, tabla, { mascota_id: mascotaId, ...datos });
  for (const md of medicaciones) {
    await insertarMedicacion(db, { mascota_id: mascotaId, ...md, [VINCULOS[tabla]]: r.insertId }, usuarioId);
  }
  return r.insertId;
}

// La enfermedad o intervención de una medicación tiene que ser de la misma mascota y estar
// activa. En una edición sólo se revisa si cambió (un vínculo viejo no traba otros cambios).
async function validarVinculo(db, mascotaId, datos, actual = {}) {
  for (const [tabla, col] of Object.entries(VINCULOS)) {
    if (datos[col] == null || datos[col] === actual[col]) continue;
    const [r] = await db.query(
      `SELECT id FROM \`${tabla}\` WHERE id = ? AND mascota_id = ? AND activo = 1`,
      [datos[col], mascotaId]
    );
    if (!r.length) {
      throw errorValidacion(
        tabla === 'enfermedades'
          ? 'La enfermedad elegida no está en la ficha de esta mascota.'
          : 'La intervención elegida no está en la ficha de esta mascota.'
      );
    }
  }
}

// mascotas.peso_kg = último peso activo del historial (o NULL si no queda ninguno).
function sincronizarPeso(db, mascotaId) {
  return db.query(
    `UPDATE mascotas SET peso_kg = (
       SELECT p.peso_kg FROM pesos p
       WHERE p.mascota_id = ? AND p.activo = 1
       ORDER BY p.fecha DESC, p.id DESC LIMIT 1)
     WHERE id = ?`,
    [mascotaId, mascotaId]
  );
}

module.exports = {
  noEncontrado,
  idValido,
  enTransaccion,
  mascotaDe,
  registroDe,
  soloDueno,
  insertar,
  actualizar,
  insertarMedicacion,
  insertarRegistro,
  validarVinculo,
  sincronizarPeso,
};
