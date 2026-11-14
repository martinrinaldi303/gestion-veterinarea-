const test = require('node:test');
const assert = require('node:assert/strict');
const { horaValida, ahoraEn, preferencias, debeAvisar } = require('../services/avisos');

const DEFAULTS = { hora: '08:00', dias: 1 };
const ZONA = 'America/Argentina/Buenos_Aires'; // UTC-3, sin horario de verano

test('horaValida acepta HH:MM de 00:00 a 23:59', () => {
  assert.equal(horaValida('08:30'), true);
  assert.equal(horaValida('23:59'), true);
  assert.equal(horaValida('24:00'), false);
  assert.equal(horaValida('8:30'), false);
  assert.equal(horaValida(null), false);
});

test('ahoraEn usa la hora argentina aunque el servidor esté en UTC', () => {
  assert.deepEqual(ahoraEn(ZONA, new Date('2026-11-14T11:30:00Z')), { fecha: '2026-11-14', hora: '08:30' });
  // 02:30 UTC del 15 todavía es el 14 a la noche en Argentina
  assert.deepEqual(ahoraEn(ZONA, new Date('2026-11-15T02:30:00Z')), { fecha: '2026-11-14', hora: '23:30' });
  // medianoche: 00:xx, nunca 24:xx
  assert.deepEqual(ahoraEn(ZONA, new Date('2026-11-15T03:05:00Z')), { fecha: '2026-11-15', hora: '00:05' });
});

test('preferencias: sin configurar usa el correo de la cuenta y los valores del .env', () => {
  const p = preferencias({ email: 'ana@gmail.com', aviso_activo: 1 }, DEFAULTS);
  assert.deepEqual(p, { activo: true, destino: 'ana@gmail.com', hora: '08:00', dias: 1, ultimo: null });
});

test('preferencias: respeta lo que eligió el usuario (incluido "el mismo día")', () => {
  const p = preferencias(
    { email: 'ana@gmail.com', aviso_activo: 1, aviso_email: 'familia@gmail.com', aviso_hora: '20:15', aviso_dias: 0, aviso_ultimo: '2026-11-13' },
    DEFAULTS
  );
  assert.deepEqual(p, { activo: true, destino: 'familia@gmail.com', hora: '20:15', dias: 0, ultimo: '2026-11-13' });
  assert.equal(preferencias({ email: 'a@b.com', aviso_activo: 0 }, DEFAULTS).activo, false);
});

test('debeAvisar: a partir de su hora, una sola vez por día', () => {
  const pref = { activo: true, hora: '08:00', ultimo: null };
  assert.equal(debeAvisar(pref, { fecha: '2026-11-14', hora: '07:59' }), false);
  assert.equal(debeAvisar(pref, { fecha: '2026-11-14', hora: '08:00' }), true);
  assert.equal(debeAvisar(pref, { fecha: '2026-11-14', hora: '15:40' }), true); // el server estuvo apagado: sale igual
  assert.equal(debeAvisar({ ...pref, ultimo: '2026-11-14' }, { fecha: '2026-11-14', hora: '09:00' }), false);
  assert.equal(debeAvisar({ ...pref, ultimo: '2026-11-13' }, { fecha: '2026-11-14', hora: '09:00' }), true);
  assert.equal(debeAvisar({ ...pref, activo: false }, { fecha: '2026-11-14', hora: '09:00' }), false);
});
