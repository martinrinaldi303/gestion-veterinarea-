const test = require('node:test');
const assert = require('node:assert/strict');
const { tocaRecordatorioAlta } = require('../services/avisos');
const { textoAviso } = require('../services/push');
const { vencimiento } = require('../lib/sesiones');

const pref = { hora: '08:00' };
const base = { creadoEn: '2026-12-01', yaRecordado: false, mascotas: 0, activo: true };

test('recordatorio de alta: recién a los 2 días y a su hora', () => {
  assert.equal(tocaRecordatorioAlta(base, pref, { fecha: '2026-12-02', hora: '10:00' }), false); // 1 día
  assert.equal(tocaRecordatorioAlta(base, pref, { fecha: '2026-12-03', hora: '07:59' }), false); // antes de su hora
  assert.equal(tocaRecordatorioAlta(base, pref, { fecha: '2026-12-03', hora: '08:00' }), true);
  assert.equal(tocaRecordatorioAlta(base, pref, { fecha: '2027-01-15', hora: '09:00' }), true); // cuenta vieja
});

test('recordatorio de alta: nunca con mascotas, avisos apagados o si ya se mandó', () => {
  const ahora = { fecha: '2026-12-10', hora: '09:00' };
  assert.equal(tocaRecordatorioAlta({ ...base, mascotas: 1 }, pref, ahora), false);
  assert.equal(tocaRecordatorioAlta({ ...base, activo: false }, pref, ahora), false);
  assert.equal(tocaRecordatorioAlta({ ...base, yaRecordado: true }, pref, ahora), false);
  assert.equal(tocaRecordatorioAlta({ ...base, creadoEn: null }, pref, ahora), false);
});

test('recordatorio de alta: cruza fin de mes', () => {
  assert.equal(tocaRecordatorioAlta({ ...base, creadoEn: '2026-12-30' }, pref, { fecha: '2027-01-01', hora: '08:30' }), true);
  assert.equal(tocaRecordatorioAlta({ ...base, creadoEn: '2026-12-31' }, pref, { fecha: '2027-01-01', hora: '08:30' }), false);
});

test('texto de la notificación push', () => {
  const uno = textoAviso([{ nombre: 'Pipeta', mascota: 'Firulais' }]);
  assert.equal(uno.title, 'Se acerca una dosis de Firulais');
  assert.equal(uno.body, 'Pipeta para Firulais');
  assert.equal(textoAviso([{ nombre: 'Amoxicilina', mascota: 'Michi' }], { porHora: true }).title, 'Es hora de la dosis de Michi');
  const cinco = textoAviso([1, 2, 3, 4, 5].map((n) => ({ nombre: `Med ${n}`, mascota: 'Rocky' })));
  assert.equal(cinco.title, 'Se acercan 5 dosis');
  assert.match(cinco.body, /Med 1 para Rocky · Med 2 para Rocky · Med 3 para Rocky y 2 más/);
});

test('vencimiento de una sesión guardada', () => {
  assert.equal(vencimiento({ cookie: { expires: '2026-12-14T10:00:00.000Z' } }), Date.parse('2026-12-14T10:00:00.000Z'));
  assert.equal(vencimiento({ cookie: {} }, 1000), 1000 + 24 * 60 * 60 * 1000); // sin vencimiento: un día
  assert.equal(vencimiento(null, 5), 5 + 24 * 60 * 60 * 1000);
});
