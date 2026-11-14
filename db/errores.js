// Errores de conexión con MySQL. mysql2 suele dejar e.message vacío (AggregateError),
// así que se decide siempre por e.code.
const CODIGOS_CONEXION = new Set([
  'ECONNREFUSED',
  'ECONNRESET',
  'ENOTFOUND',
  'ETIMEDOUT',
  'EHOSTUNREACH',
  'PROTOCOL_CONNECTION_LOST',
  'ER_ACCESS_DENIED_ERROR',
  'ER_BAD_DB_ERROR',
  'ER_CON_COUNT_ERROR',
]);

function esErrorDeConexion(e) {
  return Boolean(e && CODIGOS_CONEXION.has(e.code));
}

// Explicación legible para la consola y para la pantalla.
function explicarError(e) {
  switch (e && e.code) {
    case 'ECONNREFUSED':
      return 'MySQL no está corriendo. Inicialo (servicio MySQL80 como administrador, o MySQL desde el panel de XAMPP) y volvé a intentar.';
    case 'ER_ACCESS_DENIED_ERROR':
      return 'Usuario o contraseña de MySQL incorrectos. Revisá DB_USER y DB_PASSWORD en el archivo .env.';
    case 'ER_BAD_DB_ERROR':
      return 'La base de datos todavía no existe. Corré: npm run init-db';
    case 'ENOTFOUND':
      return 'No se encontró el servidor de base de datos. Revisá DB_HOST en el archivo .env.';
    case 'ETIMEDOUT':
    case 'EHOSTUNREACH':
      return 'El servidor de base de datos no responde. Revisá DB_HOST y DB_PORT en el archivo .env.';
    case 'PROTOCOL_CONNECTION_LOST':
    case 'ECONNRESET':
      return 'Se cortó la conexión con MySQL. Verificá que siga corriendo.';
    case 'ER_CON_COUNT_ERROR':
      return 'MySQL rechazó la conexión: demasiadas conexiones abiertas.';
    default:
      return (e && (e.message || e.code)) || String(e);
  }
}

module.exports = { esErrorDeConexion, explicarError };
