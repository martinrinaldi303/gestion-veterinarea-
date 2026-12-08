// Sesiones de login guardadas en MySQL (tabla `sesiones`), para que un deploy o un reinicio no
// deslogueen a todos (antes vivían en la memoria del proceso). Sin dependencias nuevas: usa el
// mismo pool de la app. Cada 15 minutos borra las vencidas.
const session = require('express-session');

// Vencimiento de una sesión en milisegundos: el de su cookie, o un día si no trae.
function vencimiento(s, ahora = Date.now()) {
  const e = s && s.cookie && s.cookie.expires;
  const t = e ? new Date(e).getTime() : NaN;
  return Number.isFinite(t) ? t : ahora + 24 * 60 * 60 * 1000;
}

class AlmacenMysql extends session.Store {
  constructor(pool, { limpiarCadaMs = 15 * 60 * 1000 } = {}) {
    super();
    this.pool = pool;
    const t = setInterval(() => this.limpiar().catch(() => {}), limpiarCadaMs);
    t.unref();
  }

  get(sid, cb) {
    this.pool
      .query('SELECT datos FROM sesiones WHERE sid = ? AND expira > ?', [sid, Date.now()])
      .then(([r]) => cb(null, r[0] ? JSON.parse(r[0].datos) : null))
      .catch((e) => cb(e));
  }

  set(sid, s, cb = () => {}) {
    this.pool
      .query(
        `INSERT INTO sesiones (sid, expira, datos) VALUES (?, ?, ?)
         ON DUPLICATE KEY UPDATE expira = VALUES(expira), datos = VALUES(datos)`,
        [sid, vencimiento(s), JSON.stringify(s)]
      )
      .then(() => cb(null))
      .catch((e) => cb(e));
  }

  touch(sid, s, cb = () => {}) {
    this.pool
      .query('UPDATE sesiones SET expira = ? WHERE sid = ?', [vencimiento(s), sid])
      .then(() => cb(null))
      .catch((e) => cb(e));
  }

  destroy(sid, cb = () => {}) {
    this.pool
      .query('DELETE FROM sesiones WHERE sid = ?', [sid])
      .then(() => cb(null))
      .catch((e) => cb(e));
  }

  limpiar() {
    return this.pool.query('DELETE FROM sesiones WHERE expira <= ?', [Date.now()]);
  }
}

module.exports = { AlmacenMysql, vencimiento };
