// Una mascota cuidada por varias personas (un refugio con hogares de tránsito): el aviso de cada una,
// quién registró cada dosis y las alergias.
const test = require('node:test');
const assert = require('node:assert/strict');
const { claveDosis, faltaAvisar } = require('../services/avisos');
const { construirHtml } = require('../services/notificaciones');
const { mismaHora, ciudadDe } = require('../lib/zona');
const { armarCompartido } = require('../lib/compartir');
const { procesarCampos } = require('../lib/campos');
const { SPEC } = require('../lib/modelos');
const { detectar } = require('../services/intenciones');

const porHora = { proxima_fecha: '2026-12-30', proxima_hora: '20:00', frecuencia_unidad: 'horas' };
const porDia = { proxima_fecha: '2026-12-31', proxima_hora: null, frecuencia_unidad: 'dias' };

test('claveDosis: la fecha, y la hora sólo si es cada N horas', () => {
  assert.equal(claveDosis(porHora), '2026-12-30 20:00');
  assert.equal(claveDosis(porDia), '2026-12-31');
});

test('faltaAvisar: al dueño le vale su marca y al cuidador la suya', () => {
  // El dueño ya fue avisado; el cuidador todavía no.
  assert.equal(faltaAvisar({ ...porDia, es_dueno: 1, notificado: 1 }), false);
  assert.equal(faltaAvisar({ ...porDia, es_dueno: 0, notificado: 1, avisada: null }), true);
  // Al revés: que el cuidador ya tenga su aviso no tapa el del dueño.
  assert.equal(faltaAvisar({ ...porDia, es_dueno: 0, notificado: 0, avisada: '2026-12-31' }), false);
  assert.equal(faltaAvisar({ ...porDia, es_dueno: 1, notificado: 0, avisada: null }), true);
});

test('faltaAvisar: al reprogramarse la dosis, el cuidador vuelve a tener un aviso pendiente', () => {
  const avisado = { ...porHora, es_dueno: 0, avisada: '2026-12-30 20:00' };
  assert.equal(faltaAvisar(avisado), false);
  assert.equal(faltaAvisar({ ...avisado, proxima_fecha: '2026-12-31', proxima_hora: '04:00' }), true);
  assert.equal(faltaAvisar({ ...avisado, proxima_hora: '20:30' }), true);
});

test('mismaHora compara relojes; ciudadDe da un nombre legible', () => {
  const invierno = new Date('2026-12-30T12:00:00Z');
  const cordoba = { zona: 'America/Argentina/Cordoba' };
  assert.equal(mismaHora(cordoba, { zona: 'America/Argentina/Buenos_Aires' }, invierno), true);
  assert.equal(mismaHora(cordoba, { zona: 'Europe/Madrid' }, invierno), false);
  assert.equal(ciudadDe({ zona: 'America/Argentina/Buenos_Aires' }), 'Buenos Aires');
});

test('correo a un cuidador: dice de quién es la mascota y de dónde es la hora, sin HTML ajeno', () => {
  const item = {
    ...porHora, id: 1, nombre: 'Amoxicilina', tipo: 'tratamiento', dosis: '1', frecuencia_valor: 8,
    mascota_id: 7, mascota: 'Rocky', dueno: '<b>Refugio</b>', hora_de: 'Cordoba',
  };
  const html = construirHtml('Ana', [item], { porHora: true });
  assert.match(html, /De &lt;b&gt;Refugio&lt;\/b&gt;/);
  assert.doesNotMatch(html, /<b>Refugio/);
  assert.match(html, /hora de Cordoba/);
  // En la propia no va ninguna de las dos cosas.
  const propia = construirHtml('Ana', [{ ...item, dueno: null, hora_de: null }], { porHora: true });
  assert.doesNotMatch(propia, /hora de Cordoba|>De /);
  assert.match(construirHtml('Ana', [item], { porHora: true, idioma: 'en' }), /Cordoba time/);
});

const ficha = () => ({
  mascota: { nombre: 'Rocky', tipo_animal: 'Perro', fecha_nacimiento: null, fecha_deceso: null, peso_kg: null, tipo_alimento: null, alergias: 'Penicilina', notas: null, foto: null },
  medicaciones: [], enfermedades: [], intervenciones: [], pesos: [], carnets: [],
  aplicaciones: [
    { id: 1, fecha: '2026-12-30', hora: null, medicacion_id: 1, nombre: 'Antirrábica', tipo: 'vacuna', registrada_por: 'Hogar Ana' },
    { id: 2, fecha: '2026-12-30', hora: '12:00', medicacion_id: 2, nombre: 'Amoxicilina', tipo: 'tratamiento', registrada_por: 'Hogar Ana' },
  ],
});

test('link compartido: las alergias sólo en la ficha completa, y nunca quién registró la dosis', () => {
  assert.equal(armarCompartido('ficha', ficha(), 'A'.repeat(32)).mascota.alergias, 'Penicilina');
  assert.equal('alergias' in armarCompartido('carnet', ficha(), 'A'.repeat(32)).mascota, false);
  for (const alcance of ['carnet', 'ficha']) {
    assert.doesNotMatch(JSON.stringify(armarCompartido(alcance, ficha(), 'A'.repeat(32))), /Hogar Ana|registrada_por/);
  }
});

test('alergias: texto opcional; vacío se guarda como NULL', () => {
  assert.equal(procesarCampos(SPEC.mascota, { alergias: ' Pollo ' }, { parcial: true }).alergias, 'Pollo');
  assert.equal(procesarCampos(SPEC.mascota, { alergias: '' }, { parcial: true }).alergias, null);
  assert.throws(() => procesarCampos(SPEC.mascota, { alergias: 'x'.repeat(501) }, { parcial: true }));
});

test('asistente: preguntas por alergias, en los dos idiomas', () => {
  const mascotas = [{ id: 1, nombre: 'Rocky' }];
  for (const q of ['¿Quién tiene alergias?', '¿Es alérgico a alguna medicación?', '¿A qué comida es alérgica?', 'Who has allergies?', 'Is Rocky allergic to anything?']) {
    assert.equal(detectar(q, mascotas).intencion, 'alergias', q);
  }
  assert.equal(detectar('¿Qué enfermedades tienen?', mascotas).intencion, 'enfermedades');
});
