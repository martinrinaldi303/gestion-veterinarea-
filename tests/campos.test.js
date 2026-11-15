const test = require('node:test');
const assert = require('node:assert/strict');
const { procesarCampos, procesarLista } = require('../lib/campos');
const { SPEC, prepararMedicacion, medicacionAnidada, conMedicaciones } = require('../lib/modelos');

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

test('medicación: se asocia a una enfermedad o a una intervención, no a las dos', () => {
  const base = { nombre: 'Otomax', fecha_aplicacion: '2026-11-01' };
  const d = prepararMedicacion(procesarCampos(SPEC.medicacion, { ...base, enfermedad_id: '3', intervencion_id: '' }));
  assert.equal(d.enfermedad_id, 3);
  assert.equal(d.intervencion_id, null);
  assert.throws(() => prepararMedicacion({ ...base, enfermedad_id: 3, intervencion_id: 4 }), /no a las dos/);
  // En una edición se mira contra lo que ya tenía guardado.
  assert.throws(() => prepararMedicacion({ intervencion_id: 4 }, { ...base, enfermedad_id: 3 }), /no a las dos/);
  assert.doesNotThrow(() => prepararMedicacion({ enfermedad_id: null, intervencion_id: 4 }, { ...base, enfermedad_id: 3 }));
});

test('medicación dentro de otro registro: el vínculo nunca lo pone el cliente', () => {
  const d = medicacionAnidada({ nombre: 'Meloxicam', fecha_aplicacion: '2026-11-01', enfermedad_id: 99, intervencion_id: 98 });
  assert.equal('enfermedad_id' in d, false);
  assert.equal('intervencion_id' in d, false);
  assert.equal(d.nombre, 'Meloxicam');
});

test('enfermedad con varias medicaciones: valida todo e indica cuál falló', () => {
  const procesar = conMedicaciones(SPEC.enfermedad);
  const { datos, medicaciones } = procesar({
    nombre: 'Otitis',
    medicaciones: [
      { tipo: 'tratamiento', nombre: 'Otomax', fecha_aplicacion: '2026-11-01', frecuencia_valor: '1', frecuencia_unidad: 'dias' },
      { tipo: 'tratamiento', nombre: 'Limpiador ótico', fecha_aplicacion: '2026-11-01' },
    ],
  });
  assert.equal(datos.nombre, 'Otitis');
  assert.equal(medicaciones.length, 2);
  assert.equal(medicaciones[0].proxima_fecha, '2026-11-02');
  assert.deepEqual(procesar({ nombre: 'Otitis' }).medicaciones, []);

  // Sola (POST de la ficha): "Medicación 2: ..."
  assert.throws(
    () => procesar({ nombre: 'Otitis', medicaciones: [{ nombre: 'A', fecha_aplicacion: '2026-11-01' }, { nombre: '' }] }),
    /^Error: Medicación 2: Falta completar: Nombre del medicamento\.$/
  );
  // Dentro del alta: "Enfermedad 1, medicación 2: ..." (sin repetir el prefijo)
  assert.throws(
    () =>
      procesarLista([{ nombre: 'Otitis', medicaciones: [{ nombre: 'A', fecha_aplicacion: '2026-11-01' }, { nombre: '' }] }], 'Enfermedad', procesar),
    (e) => e.status === 400 && e.message === 'Enfermedad 1, medicación 2: Falta completar: Nombre del medicamento.'
  );
  assert.throws(() => procesarLista([{ nombre: '' }], 'Intervención', conMedicaciones(SPEC.intervencion)), /^Error: Intervención 1: Falta completar/);
  assert.throws(() => procesar({ nombre: 'Otitis', medicaciones: 'muchas' }), /Medicación: formato inválido/);
  assert.throws(() => procesarLista(new Array(31).fill({}), 'Enfermedad', procesar), /demasiados/);
});

test('medicación cada N horas: la próxima se cuenta desde la fecha y hora de la última aplicación', () => {
  const d = prepararMedicacion(
    procesarCampos(SPEC.medicacion, {
      nombre: 'Amoxicilina', fecha_aplicacion: '2026-11-15', hora_aplicacion: '21:00',
      frecuencia_valor: '5', frecuencia_unidad: 'horas', proxima_fecha: '2026-12-01',
    })
  );
  // La próxima que mande el cliente no cuenta: se calcula desde la aplicación.
  assert.equal(d.proxima_fecha, '2026-11-16');
  assert.equal(d.proxima_hora, '02:00');
  assert.throws(
    () => prepararMedicacion({ nombre: 'X', fecha_aplicacion: '2026-11-15', frecuencia_valor: 5, frecuencia_unidad: 'horas' }),
    /hora de la última aplicación/
  );
  assert.throws(() => procesarCampos(SPEC.medicacion, { nombre: 'X', fecha_aplicacion: '2026-11-15', hora_aplicacion: '8' }), /hora no es válida/);
});

test('medicación cada N horas: al editar se recalcula y al pasar a días se limpia la hora', () => {
  const actual = {
    nombre: 'Amoxicilina', fecha_aplicacion: '2026-11-15', hora_aplicacion: '08:00',
    frecuencia_valor: 5, frecuencia_unidad: 'horas', proxima_fecha: '2026-11-15', proxima_hora: '13:00',
  };
  const editada = prepararMedicacion({ hora_aplicacion: '10:30' }, actual);
  assert.equal(editada.proxima_hora, '15:30');
  const aDias = prepararMedicacion({ frecuencia_valor: 1, frecuencia_unidad: 'dias', proxima_fecha: null }, actual);
  assert.equal(aDias.hora_aplicacion, null);
  assert.equal(aDias.proxima_hora, null);
  assert.equal(aDias.proxima_fecha, '2026-11-16');
});
