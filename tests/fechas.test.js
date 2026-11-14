const test = require('node:test');
const assert = require('node:assert/strict');
const {
  sumarFrecuencia,
  diasEntre,
  edadAnios,
  describirFrecuencia,
  esFechaValida,
} = require('../services/fechas');

test('sumarFrecuencia: días y semanas cruzan fin de mes y de año', () => {
  assert.equal(sumarFrecuencia('2026-01-30', 5, 'dias'), '2026-02-04');
  assert.equal(sumarFrecuencia('2026-12-28', 1, 'semanas'), '2027-01-04');
});

test('sumarFrecuencia: meses respeta el último día del mes', () => {
  assert.equal(sumarFrecuencia('2026-01-31', 1, 'meses'), '2026-02-28');
  assert.equal(sumarFrecuencia('2028-01-31', 1, 'meses'), '2028-02-29'); // bisiesto
  assert.equal(sumarFrecuencia('2026-11-15', 3, 'meses'), '2027-02-15');
});

test('sumarFrecuencia: años (29/02 cae en 28/02 si no es bisiesto)', () => {
  assert.equal(sumarFrecuencia('2028-02-29', 1, 'anios'), '2029-02-28');
  assert.equal(sumarFrecuencia('2026-05-10', 2, 'anios'), '2028-05-10');
});

test('sumarFrecuencia: datos inválidos devuelven null', () => {
  assert.equal(sumarFrecuencia('2026-02-30', 1, 'dias'), null);
  assert.equal(sumarFrecuencia('2026-01-01', 0, 'dias'), null);
  assert.equal(sumarFrecuencia('2026-01-01', 1.5, 'dias'), null);
  assert.equal(sumarFrecuencia('2026-01-01', 1, 'horas'), null);
  assert.equal(sumarFrecuencia(null, 1, 'dias'), null);
});

test('diasEntre y edadAnios', () => {
  assert.equal(diasEntre('2026-11-13', '2026-11-15'), 2);
  assert.equal(diasEntre('2026-11-13', '2026-11-10'), -3);
  assert.equal(edadAnios('2020-11-14', '2026-11-13'), 5); // cumple mañana
  assert.equal(edadAnios('2020-11-13', '2026-11-13'), 6); // cumple hoy
});

test('describirFrecuencia en singular y plural', () => {
  assert.equal(describirFrecuencia(1, 'meses'), 'cada mes');
  assert.equal(describirFrecuencia(3, 'meses'), 'cada 3 meses');
  assert.equal(describirFrecuencia(1, 'dias'), 'cada día');
  assert.equal(describirFrecuencia(null, 'dias'), null);
});

test('esFechaValida', () => {
  assert.equal(esFechaValida('2026-02-28'), true);
  assert.equal(esFechaValida('2026-02-29'), false);
  assert.equal(esFechaValida('13/11/2026'), false);
});
