const test = require('node:test');
const assert = require('node:assert/strict');
const {
  normalizarEmail,
  esEmailValido,
  rolEfectivo,
  decidirIngreso,
  validarCambio,
} = require('../lib/cuentas');

const ADMINS = ['jefe@gmail.com'];

test('normaliza y valida correos', () => {
  assert.equal(normalizarEmail('  Jefe@Gmail.COM '), 'jefe@gmail.com');
  assert.equal(esEmailValido('ana@gmail.com'), true);
  assert.equal(esEmailValido('ana@gmail'), false);
  assert.equal(esEmailValido('ana gmail.com'), false);
  assert.equal(esEmailValido(''), false);
});

test('ADMIN_EMAILS manda sobre lo que diga la base', () => {
  assert.equal(rolEfectivo({ email: 'JEFE@gmail.com', rol: 'usuario' }, ADMINS), 'admin');
  assert.equal(rolEfectivo({ email: 'ana@gmail.com', rol: 'admin' }, ADMINS), 'admin');
  assert.equal(rolEfectivo({ email: 'ana@gmail.com', rol: 'usuario' }, ADMINS), 'usuario');
});

test('ingreso: una cuenta suspendida no entra', () => {
  const r = decidirIngreso({ estado: 'suspendido' }, 'ana@gmail.com', { admins: ADMINS, registroAbierto: true });
  assert.deepEqual(r, { ok: false, motivo: 'suspendida' });
});

test('ingreso con registro cerrado: sólo cuentas agregadas o admins fijos', () => {
  const cerrado = { admins: ADMINS, registroAbierto: false };
  assert.deepEqual(decidirIngreso(null, 'nuevo@gmail.com', cerrado), { ok: false, motivo: 'no-autorizada' });
  assert.equal(decidirIngreso(null, 'jefe@gmail.com', cerrado).ok, true);
  assert.equal(decidirIngreso({ estado: 'activo' }, 'agregada@gmail.com', cerrado).ok, true);
  assert.equal(decidirIngreso(null, 'nuevo@gmail.com', { admins: ADMINS, registroAbierto: true }).ok, true);
});

test('el panel no puede tocar a un admin fijo', () => {
  const jefe = { id: 1, email: 'jefe@gmail.com', rol: 'admin', estado: 'activo' };
  const base = { actorId: 2, objetivo: jefe, admins: ADMINS, adminsActivos: 3 };
  assert.match(validarCambio({ ...base, cambios: { rol: 'usuario' } }), /fijo/);
  assert.match(validarCambio({ ...base, cambios: { estado: 'suspendido' } }), /fijo/);
});

test('nadie se quita el rol ni se suspende a sí mismo', () => {
  const yo = { id: 5, email: 'ana@gmail.com', rol: 'admin', estado: 'activo' };
  const base = { actorId: 5, objetivo: yo, admins: ADMINS, adminsActivos: 3 };
  assert.match(validarCambio({ ...base, cambios: { rol: 'usuario' } }), /propia cuenta/);
  assert.match(validarCambio({ ...base, cambios: { estado: 'suspendido' } }), /propia cuenta/);
});

test('siempre queda al menos un administrador activo', () => {
  const otro = { id: 7, email: 'beto@gmail.com', rol: 'admin', estado: 'activo' };
  const base = { actorId: 5, objetivo: otro, admins: [], adminsActivos: 1 };
  assert.match(validarCambio({ ...base, cambios: { rol: 'usuario' } }), /al menos un administrador/);
  assert.equal(validarCambio({ ...base, adminsActivos: 2, cambios: { rol: 'usuario' } }), null);
});

test('la marca de refugio sin cargo no choca con las reglas de rol y estado', () => {
  const jefe = { id: 1, email: 'jefe@gmail.com', rol: 'admin', estado: 'activo' };
  const base = { actorId: 1, objetivo: jefe, admins: ADMINS, adminsActivos: 1 };
  assert.equal(validarCambio({ ...base, cambios: { sin_cargo: 1 } }), null);
  assert.equal(validarCambio({ ...base, cambios: { sin_cargo: 0 } }), null);
  // Y no sirve para colar otro cambio.
  assert.match(validarCambio({ ...base, cambios: { sin_cargo: 1, estado: 'suspendido' } }), /fijo/);
});

test('cambios permitidos devuelven null', () => {
  const usuario = { id: 9, email: 'caro@gmail.com', rol: 'usuario', estado: 'activo' };
  const base = { actorId: 5, objetivo: usuario, admins: ADMINS, adminsActivos: 1 };
  assert.equal(validarCambio({ ...base, cambios: { rol: 'admin' } }), null);
  assert.equal(validarCambio({ ...base, cambios: { estado: 'suspendido' } }), null);
  assert.equal(validarCambio({ ...base, objetivo: { ...usuario, estado: 'suspendido' }, cambios: { estado: 'activo' } }), null);
});
