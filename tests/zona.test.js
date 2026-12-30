const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const Fechas = require('../services/fechas');
const { zonaDe, ahoraDe } = require('../lib/zona');
const { debeAvisar, tocaDosisPorHora } = require('../services/avisos');
const config = require('../config');

const { zonaValida, ahoraEn } = Fechas;

test('zonaValida: nombres IANA que existen, nada más', () => {
  for (const z of ['Europe/Madrid', 'America/Argentina/Buenos_Aires', 'America/Buenos_Aires', 'America/Port-au-Prince', 'Etc/GMT+3', 'UTC']) {
    assert.equal(zonaValida(z), true, z);
  }
  for (const z of ['Marte/Base', '+02:00', '', null, undefined, 3, {}, "Europe/Madrid'; --", 'a'.repeat(65)]) {
    assert.equal(zonaValida(z), false, String(z));
  }
});

test('ahoraEn: el mismo instante es otra hora, y hasta otro día, en cada zona', () => {
  const momento = new Date('2026-12-30T23:30:00Z');
  assert.deepEqual(ahoraEn('America/Argentina/Buenos_Aires', momento), { fecha: '2026-12-30', hora: '20:30' });
  assert.deepEqual(ahoraEn('Europe/Madrid', momento), { fecha: '2026-12-31', hora: '00:30' });
  assert.deepEqual(ahoraEn('Asia/Kolkata', momento), { fecha: '2026-12-31', hora: '05:00' });
});

test('ahoraEn respeta el horario de verano', () => {
  assert.equal(ahoraEn('Europe/Madrid', new Date('2026-07-01T10:00:00Z')).hora, '12:00');
  assert.equal(ahoraEn('Europe/Madrid', new Date('2026-12-01T10:00:00Z')).hora, '11:00');
});

test('hoyISO y horaActual: la zona pedida gana a la de usarZona, y una inválida no se usa', () => {
  const momento = new Date('2026-12-30T23:30:00Z');
  try {
    Fechas.usarZona('Europe/Madrid');
    assert.equal(Fechas.hoyISO(momento), '2026-12-31');
    assert.equal(Fechas.horaActual(momento), '00:30');
    assert.equal(Fechas.hoyISO(momento, 'America/New_York'), '2026-12-30');
    assert.equal(Fechas.horaActual(momento, 'America/New_York'), '18:30');
  } finally {
    Fechas.usarZona('no existe'); // vuelve a la de la PC
  }
  const pc = new Date(2026, 0, 5, 9, 7);
  assert.equal(Fechas.hoyISO(pc), '2026-01-05');
  assert.equal(Fechas.horaActual(pc), '09:07');
});

test('zonaDe: la de la cuenta o, si no tiene o está mal, la del servidor (TZ_CRON)', () => {
  assert.equal(zonaDe({ zona: 'Europe/Madrid' }), 'Europe/Madrid');
  assert.equal(zonaDe({ zona: null }), config.notificaciones.tz);
  assert.equal(zonaDe({ zona: 'Marte/Base' }), config.notificaciones.tz);
  assert.equal(zonaDe(null), config.notificaciones.tz);
});

test('a las 8 de Madrid avisa a quien está en Madrid y no a quien está en Buenos Aires', () => {
  const pref = { activo: true, hora: '08:00', ultimo: null };
  const momento = new Date('2026-12-30T07:00:00Z');
  assert.equal(debeAvisar(pref, ahoraDe({ zona: 'Europe/Madrid' }, momento)), true);
  assert.equal(debeAvisar(pref, ahoraDe({ zona: 'America/Argentina/Buenos_Aires' }, momento)), false);
  // cuatro horas después, a las 8 de Buenos Aires
  assert.equal(debeAvisar(pref, ahoraDe({ zona: 'America/Argentina/Buenos_Aires' }, new Date('2026-12-30T11:00:00Z'))), true);
});

test('una dosis cada N horas se avisa a su hora en la zona del dueño', () => {
  const med = { frecuencia_unidad: 'horas', proxima_fecha: '2026-12-31', proxima_hora: '00:30' };
  const momento = new Date('2026-12-30T23:30:00Z');
  assert.equal(tocaDosisPorHora(med, ahoraDe({ zona: 'Europe/Madrid' }, momento)), true);
  assert.equal(tocaDosisPorHora(med, ahoraDe({ zona: 'America/Argentina/Buenos_Aires' }, momento)), false);
});

test('las consultas no usan la fecha del servidor de la base (CURDATE)', () => {
  const RAIZ = path.join(__dirname, '..');
  const mal = [];
  for (const dir of ['routes', 'services', 'lib']) {
    for (const f of fs.readdirSync(path.join(RAIZ, dir)).filter((x) => x.endsWith('.js'))) {
      const codigo = fs.readFileSync(path.join(RAIZ, dir, f), 'utf8').replace(/^\s*\/\/.*$/gm, '').replace(/\/\/ .*$/gm, '');
      if (/CURDATE|CURRENT_DATE/i.test(codigo)) mal.push(`${dir}/${f}`);
    }
  }
  assert.deepEqual(mal, []);
});
