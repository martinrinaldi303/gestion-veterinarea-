// Reglas de cuentas, roles y estado. PURAS (sin base): testeadas en tests/cuentas.test.js.
// `admins` es la lista de ADMIN_EMAILS (config.cuentas.admins): esos correos son siempre admin.

const ROLES = ['usuario', 'admin'];
const ESTADOS = ['activo', 'suspendido'];
const RE_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function normalizarEmail(email) {
  return String(email || '').trim().toLowerCase();
}

function esEmailValido(email) {
  const e = normalizarEmail(email);
  return e.length <= 255 && RE_EMAIL.test(e);
}

function esAdminFijo(email, admins) {
  return admins.includes(normalizarEmail(email));
}

// El rol que vale: ADMIN_EMAILS manda sobre lo que diga la base.
function rolEfectivo(usuario, admins) {
  return esAdminFijo(usuario.email, admins) || usuario.rol === 'admin' ? 'admin' : 'usuario';
}

// ¿Puede entrar con Google? `existente` es la fila de usuarios con ese correo/ID, o null.
function decidirIngreso(existente, email, { admins, registroAbierto }) {
  if (existente) {
    return existente.estado === 'suspendido' ? { ok: false, motivo: 'suspendida' } : { ok: true };
  }
  if (registroAbierto || esAdminFijo(email, admins)) return { ok: true };
  return { ok: false, motivo: 'no-autorizada' };
}

// Valida un cambio de rol/estado hecho desde el panel. Devuelve el mensaje de error o null.
// `adminsActivos` = cuántos administradores activos hay hoy (incluido el objetivo).
function validarCambio({ actorId, objetivo, cambios, admins, adminsActivos }) {
  const esAdmin = rolEfectivo(objetivo, admins) === 'admin';
  const quitaAdmin = esAdmin && cambios.rol === 'usuario';
  const suspende = cambios.estado === 'suspendido' && objetivo.estado !== 'suspendido';

  if (esAdminFijo(objetivo.email, admins) && (quitaAdmin || suspende)) {
    return 'Es administrador fijo (ADMIN_EMAILS en .env): no se puede cambiar desde el panel.';
  }
  if (objetivo.id === actorId && (quitaAdmin || suspende)) {
    return 'No podés quitarte el rol de administrador ni suspender tu propia cuenta.';
  }
  if (esAdmin && (quitaAdmin || suspende) && adminsActivos <= 1) {
    return 'Tiene que quedar al menos un administrador activo.';
  }
  return null;
}

module.exports = {
  ROLES,
  ESTADOS,
  normalizarEmail,
  esEmailValido,
  esAdminFijo,
  rolEfectivo,
  decidirIngreso,
  validarCambio,
};
