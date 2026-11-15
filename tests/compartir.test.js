const test = require('node:test');
const assert = require('node:assert/strict');
const { nuevoToken, tokenValido, urlPublica, tituloCompartido, armarCompartido } = require('../lib/compartir');

// Una ficha como la arman datosFicha + la fila de la mascota (con datos que NO deben salir).
const ficha = () => ({
  mascota: {
    id: 7, usuario_id: 3, nombre: 'Firulais', tipo_animal: 'Perro', fecha_nacimiento: '2020-05-10',
    fecha_deceso: null, peso_kg: 12.5, tipo_alimento: 'Balanceado', notas: 'Alérgico al pollo',
    foto: 'a1b2c3d4-e5f6-foto-secreta.jpg', activo: 1,
  },
  medicaciones: [
    { id: 1, mascota_id: 7, tipo: 'vacuna', nombre: 'Antirrábica', dosis: '1 dosis', frecuencia_valor: 1, frecuencia_unidad: 'anios', fecha_aplicacion: '2026-04-29', hora_aplicacion: null, proxima_fecha: '2027-04-29', proxima_hora: null, notas: 'Lote 123', notificado: 1, enfermedad_id: null, intervencion_id: null },
    { id: 2, mascota_id: 7, tipo: 'tratamiento', nombre: 'Otomax', dosis: '5 gotas', frecuencia_valor: 8, frecuencia_unidad: 'horas', fecha_aplicacion: '2026-11-15', hora_aplicacion: '08:00', proxima_fecha: '2026-11-15', proxima_hora: '16:00', notas: null, notificado: 0, enfermedad_id: 4, intervencion_id: null },
  ],
  enfermedades: [{ id: 4, mascota_id: 7, nombre: 'Otitis', estado: 'activa', fecha_diagnostico: '2026-11-10', notas: 'Oído derecho', activo: 1 }],
  intervenciones: [{ id: 9, mascota_id: 7, tipo: 'castracion', nombre: 'Castración', fecha: null, notas: null, activo: 1 }],
  pesos: [{ id: 5, fecha: '2026-11-01', peso_kg: 12.5 }],
  carnets: [{ id: 11, nombre_original: 'carnet.pdf', mime: 'application/pdf', tamano: 1000, archivo: 'uuid-en-disco.pdf' }],
  aplicaciones: [
    { id: 21, fecha: '2026-04-29', hora: null, medicacion_id: 1, nombre: 'Antirrábica', tipo: 'vacuna' },
    { id: 22, fecha: '2026-11-15', hora: '08:00', medicacion_id: 2, nombre: 'Otomax', tipo: 'tratamiento' },
  ],
});
const TOKEN = 'A'.repeat(32);

test('token: 32 caracteres base64url, distinto cada vez', () => {
  const a = nuevoToken();
  assert.equal(tokenValido(a), true);
  assert.notEqual(a, nuevoToken());
  assert.equal(tokenValido('corto'), false);
  assert.equal(tokenValido(`${'A'.repeat(31)}/`), false);
  assert.equal(tokenValido(undefined), false);
});

test('url y título del link', () => {
  assert.equal(urlPublica('https://mifauna.miiaia.com/', TOKEN), `https://mifauna.miiaia.com/c/${TOKEN}`);
  assert.equal(tituloCompartido('carnet', 'Firulais'), 'Carnet de vacunación de Firulais');
  assert.equal(tituloCompartido('ficha', 'Firulais'), 'Ficha de salud de Firulais');
});

test('carnet: sólo vacunas, sus dosis y el carnet escaneado', () => {
  const d = armarCompartido('carnet', ficha(), TOKEN);
  assert.deepEqual(d.vacunas.map((v) => v.nombre), ['Antirrábica']);
  assert.deepEqual(d.vacunasAplicadas, [{ nombre: 'Antirrábica', fecha: '2026-04-29', hora: null }]);
  assert.equal(d.mascota.castrado, true);
  assert.equal(d.mascota.foto_url, `/api/compartido/${TOKEN}/foto?v=a1b2c3d4`);
  assert.deepEqual(d.carnets, [{ nombre: 'carnet.pdf', pdf: true, url: `/api/compartido/${TOKEN}/carnets/11` }]);
  for (const clave of ['medicaciones', 'enfermedades', 'intervenciones', 'pesos', 'dosisAplicadas']) {
    assert.equal(clave in d, false, clave);
  }
  for (const clave of ['peso_kg', 'notas', 'tipo_alimento']) assert.equal(clave in d.mascota, false, clave);
  assert.doesNotMatch(JSON.stringify(d), /Otomax|Otitis|Alérgico/);
});

test('ficha completa: todo, con la medicación asociada a su enfermedad', () => {
  const d = armarCompartido('ficha', ficha(), TOKEN);
  assert.deepEqual(d.medicaciones.map((m) => [m.nombre, m.para, m.proxima_hora]), [['Otomax', 'Otitis', '16:00']]);
  assert.equal(d.enfermedades[0].notas, 'Oído derecho');
  assert.equal(d.mascota.notas, 'Alérgico al pollo');
  assert.equal(d.pesos.length, 1);
  assert.deepEqual(d.dosisAplicadas.map((a) => a.nombre), ['Otomax']);
});

test('nunca salen datos internos: usuario, ids, archivos en disco, estado del aviso', () => {
  for (const alcance of ['carnet', 'ficha']) {
    const json = JSON.stringify(armarCompartido(alcance, ficha(), TOKEN));
    for (const prohibido of ['usuario_id', 'mascota_id', 'notificado', 'enfermedad_id', 'intervencion_id', 'foto-secreta', 'uuid-en-disco', '"activo"', '"id"']) {
      assert.equal(json.includes(prohibido), false, `${alcance}: ${prohibido}`);
    }
  }
});
