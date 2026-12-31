// Stock de una medicación: para cuánto alcanza, cuándo avisar y cómo se cuenta.
const test = require('node:test');
const assert = require('node:assert/strict');
const { alcanceStock, UNIDADES_STOCK } = require('../services/fechas');
const { EN, CANTIDADES, cantidad } = require('../services/idiomas');
const { textoStock } = require('../services/push');
const { construirHtml } = require('../services/notificaciones');
const { procesarCampos } = require('../lib/campos');
const { SPEC } = require('../lib/modelos');
const { detectar } = require('../services/intenciones');

const AHORA = { fecha: '2027-01-01', hora: '10:00' };
const med = (o) => ({ stock: 12, stock_por_dosis: 1, frecuencia_valor: 1, frecuencia_unidad: 'dias', proxima_fecha: '2027-01-01', proxima_hora: null, ...o });
const alcance = (o) => alcanceStock(med(o), AHORA);

test('sin stock cargado no hay cuenta', () => {
  assert.equal(alcance({ stock: null }), null);
  assert.equal(alcance({ stock: undefined }), null);
});

test('una por día: alcanza hasta la última dosis que se puede dar', () => {
  const a = alcance({});
  assert.equal(a.dosis, 12);
  assert.equal(a.hasta.fecha, '2027-01-12');
  assert.equal(a.falta.fecha, '2027-01-13');
  assert.equal(a.nivel, 0);
});

test('avisa con la anticipación elegida (7 días si nadie eligió)', () => {
  assert.equal(alcance({ stock: 8 }).nivel, 0);
  assert.equal(alcance({ stock: 7 }).nivel, 1);
  assert.equal(alcance({ stock: 7, stock_aviso_dias: 3 }).nivel, 0);
  assert.equal(alcance({ stock: 12, stock_aviso_dias: 15 }).nivel, 1);
  assert.equal(alcance({ stock: 0 }).nivel, 2);
  assert.equal(alcance({ stock: 0, stock_aviso_dias: 0 }).nivel, 0); // tratamiento corto: no avisar
});

test('cada N horas: cuenta desde la próxima dosis, con su hora', () => {
  const a = alcance({ frecuencia_valor: 8, frecuencia_unidad: 'horas', proxima_hora: '14:00', stock: 4 });
  assert.deepEqual(a.hasta, { fecha: '2027-01-02', hora: '14:00' });
  assert.deepEqual(a.falta, { fecha: '2027-01-02', hora: '22:00' });
});

test('medios comprimidos y decimales, sin errores de redondeo', () => {
  assert.equal(alcance({ stock: 3, stock_por_dosis: 0.5 }).dosis, 6);
  assert.equal(alcance({ stock: 0.3, stock_por_dosis: 0.1 }).dosis, 3);
  assert.equal(alcance({ stock: 0.5, stock_por_dosis: 1 }).dosis, 0); // medio no alcanza para uno entero
});

test('una pipeta trimestral en cero no urge hasta que se acerca la próxima', () => {
  const pipeta = { stock: 0, frecuencia_valor: 3, frecuencia_unidad: 'meses' };
  assert.equal(alcance({ ...pipeta, proxima_fecha: '2027-04-01' }).nivel, 0);
  assert.equal(alcance({ ...pipeta, proxima_fecha: '2027-01-08' }).nivel, 2);
});

test('una dosis atrasada se cuenta desde hoy, no desde la fecha vieja', () => {
  const a = alcance({ stock: 2, proxima_fecha: '2026-12-10' });
  assert.equal(a.hasta.fecha, '2027-01-02');
});

test('sin frecuencia no hay fecha: avisa sólo cuando no queda', () => {
  const suelta = { frecuencia_valor: null, frecuencia_unidad: null, proxima_fecha: null };
  assert.deepEqual(alcance({ ...suelta, stock: 5 }), { dosis: 5, hasta: null, falta: null, dias: null, nivel: 0 });
  assert.equal(alcance({ ...suelta, stock: 0 }).nivel, 2);
});

test('cantidades enormes no rompen la cuenta ni avisan', () => {
  const a = alcance({ stock: 99999, frecuencia_valor: 999, frecuencia_unidad: 'anios' });
  assert.equal(a.hasta, null);
  assert.equal(a.nivel, 0);
});

test('cada unidad tiene su texto, en singular y plural y en los dos idiomas', () => {
  assert.deepEqual(Object.keys(CANTIDADES).sort(), [...UNIDADES_STOCK].sort());
  for (const textos of Object.values(CANTIDADES)) for (const s of textos) assert.ok(EN[s], s);
  assert.equal(cantidad('es', 1, 'comprimidos'), '1 comprimido');
  assert.equal(cantidad('es', 0.5, 'comprimidos'), '0,5 comprimidos');
  assert.equal(cantidad('en', 2, 'comprimidos'), '2 tablets');
  assert.equal(cantidad('es', 3, 'algo raro'), '3 unidades');
});

test('la cantidad no se puede cambiar por la edición de la medicación', () => {
  assert.equal('stock' in procesarCampos(SPEC.medicacion, { stock: 50 }, { parcial: true }), false);
  assert.throws(() => procesarCampos(SPEC.stock, { accion: 'regalar' }, { parcial: true }));
  assert.throws(() => procesarCampos(SPEC.stock, { accion: 'entrega', cantidad: -3 }, { parcial: true }));
  assert.equal(procesarCampos(SPEC.stock, { accion: 'recuento', cantidad: '2,5' }, { parcial: true }).cantidad, 2.5);
});

const item = (o = {}) => {
  const m = med({ id: 1, nombre: 'Enalapril', mascota_id: 7, mascota: 'Rocky', stock: 3, stock_unidad: 'comprimidos', ...o });
  return { ...m, alcance: alcanceStock(m, AHORA) };
};

test('notificación de stock', () => {
  assert.deepEqual(textoStock([item()]), { title: 'Queda poca medicación de Rocky', body: 'Enalapril: queda para 3 dosis' });
  assert.equal(textoStock([item({ stock: 1 })]).body, 'Enalapril: queda para una sola dosis');
  assert.equal(textoStock([item({ stock: 0 })]).body, 'Enalapril: no alcanza para la próxima dosis');
  assert.equal(textoStock([item({ stock: 0 })], { idioma: 'en' }).body, 'Enalapril: not enough for the next dose');
  assert.match(textoStock([1, 2, 3, 4].map((n) => item({ mascota: `M${n}` }))).body, /M1 · .*M3 y 1 más$/);
});

test('correo: el stock va solo o debajo de las dosis, sin HTML ajeno', () => {
  const stock = [item({ mascota: '<i>Rocky</i>' }), item({ stock: 0, mascota: 'Luna' })];
  const solo = construirHtml('Ana', [], { stock });
  assert.match(solo, /Hola Ana, hay que conseguir más de esto:/);
  assert.match(solo, /3 comprimidos/);
  assert.match(solo, /03\/01\/2027/);
  assert.match(solo, /No alcanza para la próxima dosis/);
  assert.doesNotMatch(solo, /<i>Rocky|Recordatorio de medicación/);
  const juntos = construirHtml('Ana', [item()], { stock });
  assert.ok(juntos.indexOf('Recordatorio de medicación') < juntos.indexOf('Queda poca medicación'));
  assert.equal(juntos.split('Hola Ana').length, 2); // saluda una sola vez
});

test('asistente: preguntas por lo que queda, sin tapar las otras', () => {
  for (const q of ['¿Cuántas pastillas quedan?', '¿Qué medicación hay que comprar?', '¿Cuánto queda de Enalapril?', '¿Hasta cuándo alcanza?', 'What is running low?', 'How many pills are left?']) {
    assert.equal(detectar(q, []).intencion, 'stock', q);
  }
  assert.equal(detectar('¿Qué medicación toca pronto?', []).intencion, 'proximas');
  assert.equal(detectar('¿Qué pastilla toma?', []).intencion, 'proximas');
  assert.equal(detectar('¿Cuántas mascotas tengo?', []).intencion, 'resumen');
});
