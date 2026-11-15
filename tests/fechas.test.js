const test = require('node:test');
const assert = require('node:assert/strict');
const {
  sumarFrecuencia,
  diasEntre,
  edadAnios,
  describirFrecuencia,
  esFechaValida,
  proximaDosis,
  momento,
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

test('proximaDosis: cada N horas cuenta desde la fecha y hora de la última aplicación', () => {
  assert.deepEqual(proximaDosis('2026-11-15', '08:00', 5, 'horas'), { fecha: '2026-11-15', hora: '13:00' });
  assert.deepEqual(proximaDosis('2026-11-15', '21:30', 5, 'horas'), { fecha: '2026-11-16', hora: '02:30' });
  assert.deepEqual(proximaDosis('2026-12-31', '20:00', 8, 'horas'), { fecha: '2027-01-01', hora: '04:00' });
  assert.deepEqual(proximaDosis('2026-11-15', '08:00', 72, 'horas'), { fecha: '2026-11-18', hora: '08:00' });
  // Sin hora no hay cómo contar: no se inventa la de ahora.
  assert.equal(proximaDosis('2026-11-15', null, 5, 'horas'), null);
  assert.equal(proximaDosis('2026-11-15', '25:00', 5, 'horas'), null);
});

test('proximaDosis: con días o más es la fecha de siempre y sin hora', () => {
  assert.deepEqual(proximaDosis('2026-10-15', '08:00', 1, 'meses'), { fecha: '2026-11-15', hora: null });
  assert.deepEqual(proximaDosis('2026-10-15', null, 2, 'dias'), { fecha: '2026-10-17', hora: null });
  assert.equal(proximaDosis('2026-10-15', null, null, null), null);
  assert.equal(sumarFrecuencia('2026-10-15', 5, 'horas'), null); // las horas necesitan la hora
});

test('describirFrecuencia y momento con horas', () => {
  assert.equal(describirFrecuencia(5, 'horas'), 'cada 5 horas');
  assert.equal(describirFrecuencia(1, 'horas'), 'cada hora');
  assert.ok(momento('2026-11-15', '13:00') > momento('2026-11-15', '08:00'));
  assert.ok(momento('2026-11-16', null) > momento('2026-11-15', '23:59'));
});
