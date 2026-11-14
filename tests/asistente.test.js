const test = require('node:test');
const assert = require('node:assert/strict');
const { detectar, normalizar } = require('../services/intenciones');

const MASCOTAS = [
  { id: 1, nombre: 'Rocky' },
  { id: 2, nombre: 'Michi' },
  { id: 3, nombre: 'Don Pepe' },
  { id: 4, nombre: 'Pepe' },
];

const intencion = (q) => detectar(q, MASCOTAS).intencion;

test('normalizar quita acentos, signos y mayúsculas', () => {
  assert.equal(normalizar('¿Cuántos AÑOS tiene?'), 'cuantos anos tiene');
});

test('preguntas generales', () => {
  assert.equal(intencion('¿Cuántas mascotas tengo?'), 'resumen');
  assert.equal(intencion('¿Cuánto pesan?'), 'peso');
  assert.equal(intencion('¿Qué medicación toca pronto?'), 'proximas');
  assert.equal(intencion('¿Qué dosis están atrasadas?'), 'atrasadas');
  assert.equal(intencion('¿Cada cuánto toman la medicación?'), 'frecuencia');
  assert.equal(intencion('dosis aplicadas por mes'), 'historial');
  assert.equal(intencion('¿Qué comen?'), 'alimento');
  assert.equal(intencion('ayuda'), 'ayuda');
});

test('"enfermedades" no se confunde con "edad"', () => {
  assert.equal(intencion('¿Qué enfermedades tienen?'), 'enfermedades');
  assert.equal(intencion('¿Qué edad tienen?'), 'edad');
});

test('"¿Cuándo nació?" es edad, no próximas dosis', () => {
  assert.equal(intencion('¿Cuándo nació Michi?'), 'edad');
  assert.equal(intencion('¿Cuándo le toca el remedio a Michi?'), 'proximas');
});

test('detecta la mascota nombrada (el nombre más largo gana)', () => {
  assert.equal(detectar('¿Cuánto pesa Rocky?', MASCOTAS).mascota.id, 1);
  assert.equal(detectar('vacunas de don pepe', MASCOTAS).mascota.id, 3);
  assert.equal(detectar('vacunas de pepe', MASCOTAS).mascota.id, 4);
  assert.equal(detectar('¿Está castrado Rocky?', MASCOTAS).intencion, 'intervenciones');
});

test('sólo el nombre de la mascota => ficha', () => {
  const r = detectar('Contame de Michi', MASCOTAS);
  assert.equal(r.intencion, 'ficha');
  assert.equal(r.mascota.id, 2);
});

test('el nombre de la mascota no dispara intenciones', () => {
  const r = detectar('Pipeta', [{ id: 9, nombre: 'Pipeta' }]);
  assert.equal(r.intencion, 'ficha');
});

test('pregunta incomprensible => resumen no entendido', () => {
  const r = detectar('hola qué tal', MASCOTAS);
  assert.equal(r.intencion, 'resumen');
  assert.equal(r.entendida, false);
});
