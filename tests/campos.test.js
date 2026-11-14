const test = require('node:test');
const assert = require('node:assert/strict');
const { procesarCampos } = require('../lib/campos');
const { SPEC, prepararMedicacion } = require('../lib/modelos');

test('alta: valida obligatorios y convierte números', () => {
  const d = procesarCampos(SPEC.mascota, { nombre: ' Rocky ', tipo_animal: 'Perro', peso_kg: '12,5' });
  assert.equal(d.nombre, 'Rocky');
  assert.equal(d.peso_kg, 12.5);
  assert.throws(() => procesarCampos(SPEC.mascota, { nombre: 'Rocky' }), /Tipo de animal/);
});

test('edición parcial: no toca lo que no viene y no deja borrar obligatorios', () => {
  assert.deepEqual(procesarCampos(SPEC.mascota, { notas: '' }, { parcial: true }), { notas: null });
  assert.throws(() => procesarCampos(SPEC.mascota, { nombre: '' }, { parcial: true }), /Nombre/);
});

test('rechaza fechas y valores de lista inválidos, ignora columnas desconocidas', () => {
  assert.throws(
    () => procesarCampos(SPEC.medicacion, { nombre: 'X', fecha_aplicacion: '2026-02-30' }),
    /fecha no es válida/
  );
  assert.throws(
    () => procesarCampos(SPEC.medicacion, { nombre: 'X', fecha_aplicacion: '2026-02-01', tipo: 'veneno' }),
    /no permitido/
  );
  const d = procesarCampos(SPEC.enfermedad, { nombre: 'Otitis', usuario_id: 99, 'activo=1;--': 1 });
  assert.deepEqual(Object.keys(d).sort(), ['estado', 'nombre']);
});

test('medicación: con frecuencia y sin próxima fecha, la calcula', () => {
  const d = prepararMedicacion(
    procesarCampos(SPEC.medicacion, {
      nombre: 'Pipeta',
      fecha_aplicacion: '2026-10-15',
      frecuencia_valor: '1',
      frecuencia_unidad: 'meses',
    })
  );
  assert.equal(d.proxima_fecha, '2026-11-15');
  assert.equal(d.tipo, 'antiparasitario'); // valor por defecto
});

test('medicación: frecuencia incompleta o próxima anterior a la aplicación => error', () => {
  assert.throws(
    () => prepararMedicacion({ nombre: 'X', fecha_aplicacion: '2026-10-15', frecuencia_valor: 2, frecuencia_unidad: null }),
    /frecuencia/
  );
  assert.throws(
    () => prepararMedicacion({ nombre: 'X', fecha_aplicacion: '2026-10-15', proxima_fecha: '2026-10-01' }),
    /anterior/
  );
});
