const pool = require('../db/pool');

// Tablas hijas de `mascotas` que se pueden consultar por id (whitelist para SQL dinámico).
const TABLAS_HIJAS = new Set(['medicaciones', 'enfermedades', 'intervenciones', 'pesos', 'carnets']);

function noEncontrado(mensaje = 'No encontrado') {
  const e = new Error(mensaje);
  e.status = 404;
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

// Mascota sólo si pertenece al usuario (si no, null => 404 sin revelar que existe).
async function mascotaDe(db, usuarioId, mascotaId) {
  const [r] = await db.query('SELECT * FROM mascotas WHERE id = ? AND usuario_id = ?', [
    mascotaId,
    usuarioId,
  ]);
  return r[0] || null;
}

// Registro de una tabla hija sólo si su mascota pertenece al usuario.
async function registroDe(db, tabla, usuarioId, id) {
  if (!TABLAS_HIJAS.has(tabla)) throw new Error(`Tabla no permitida: ${tabla}`);
  const [r] = await db.query(
    `SELECT r.* FROM \`${tabla}\` r JOIN mascotas m ON m.id = r.mascota_id
     WHERE r.id = ? AND m.usuario_id = ?`,
    [id, usuarioId]
  );
  return r[0] || null;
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
  insertar,
  actualizar,
  sincronizarPeso,
};
