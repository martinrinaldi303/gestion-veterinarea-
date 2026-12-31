const { UNIDADES, UNIDADES_STOCK, sumarFrecuencia, proximaDosis } = require('../services/fechas');
const { procesarCampos, procesarLista, errorValidacion } = require('./campos');

const TIPOS_MEDICACION = ['antiparasitario', 'vacuna', 'tratamiento', 'otro'];
const TIPOS_INTERVENCION = ['castracion', 'cirugia', 'otro'];
const ESTADOS_ENFERMEDAD = ['activa', 'tratada', 'cronica'];

// Campos aceptados por cada tipo de registro (ver lib/campos.js).
const SPEC = {
  mascota: {
    nombre: { tipo: 'texto', etiqueta: 'Nombre', requerido: true, max: 120 },
    tipo_animal: { tipo: 'texto', etiqueta: 'Tipo de animal', requerido: true, max: 60 },
    peso_kg: { tipo: 'numero', etiqueta: 'Peso', min: 0.01, max: 999 },
    fecha_nacimiento: { tipo: 'fecha', etiqueta: 'Fecha de nacimiento' },
    fecha_deceso: { tipo: 'fecha', etiqueta: 'Fecha de deceso' },
    tipo_alimento: { tipo: 'texto', etiqueta: 'Alimento', max: 160 },
    alergias: { tipo: 'texto', etiqueta: 'Alergias', max: 500 },
    notas: { tipo: 'texto', etiqueta: 'Observaciones', max: 2000 },
  },
  medicacion: {
    tipo: { tipo: 'lista', etiqueta: 'Tipo', valores: TIPOS_MEDICACION, defecto: 'antiparasitario' },
    nombre: { tipo: 'texto', etiqueta: 'Nombre del medicamento', requerido: true, max: 160 },
    fecha_aplicacion: { tipo: 'fecha', etiqueta: 'Última aplicación', requerido: true },
    hora_aplicacion: { tipo: 'hora', etiqueta: 'Hora de la última aplicación' },
    proxima_fecha: { tipo: 'fecha', etiqueta: 'Próxima dosis' },
    dosis: { tipo: 'texto', etiqueta: 'Dosis', max: 120 },
    frecuencia_valor: { tipo: 'entero', etiqueta: 'Frecuencia', min: 1, max: 999 },
    frecuencia_unidad: { tipo: 'lista', etiqueta: 'Unidad de frecuencia', valores: UNIDADES },
    notas: { tipo: 'texto', etiqueta: 'Notas', max: 2000 },
    // Para qué se indicó (opcional, como mucho uno). Que sea de la misma mascota lo verifica
    // validarVinculo (lib/db.js); dentro del alta o de una enfermedad lo pone el servidor.
    enfermedad_id: { tipo: 'entero', etiqueta: 'Enfermedad asociada', min: 1, max: 2147483647 },
    intervencion_id: { tipo: 'entero', etiqueta: 'Intervención asociada', min: 1, max: 2147483647 },
  },
  enfermedad: {
    nombre: { tipo: 'texto', etiqueta: 'Enfermedad', requerido: true, max: 160 },
    fecha_diagnostico: { tipo: 'fecha', etiqueta: 'Fecha de diagnóstico' },
    estado: { tipo: 'lista', etiqueta: 'Estado', valores: ESTADOS_ENFERMEDAD, defecto: 'activa' },
    notas: { tipo: 'texto', etiqueta: 'Notas', max: 2000 },
  },
  intervencion: {
    tipo: { tipo: 'lista', etiqueta: 'Tipo', valores: TIPOS_INTERVENCION, defecto: 'cirugia' },
    nombre: { tipo: 'texto', etiqueta: 'Intervención', requerido: true, max: 160 },
    fecha: { tipo: 'fecha', etiqueta: 'Fecha' },
    notas: { tipo: 'texto', etiqueta: 'Notas', max: 2000 },
  },
  // Stock de una medicación (POST /api/medicaciones/:id/stock). No va en `medicacion`: la cantidad sólo
  // cambia con una entrega, un recuento o una dosis, para que quede anotado quién y cuándo.
  stock: {
    accion: { tipo: 'lista', etiqueta: 'Acción', valores: ['entrega', 'recuento', 'dejar'], requerido: true },
    cantidad: { tipo: 'numero', etiqueta: 'Cantidad', min: 0, max: 99999 },
    stock_unidad: { tipo: 'lista', etiqueta: 'Unidad', valores: UNIDADES_STOCK },
    stock_por_dosis: { tipo: 'numero', etiqueta: 'Cuánto se usa en cada dosis', min: 0.01, max: 9999 },
    stock_aviso_dias: { tipo: 'entero', etiqueta: 'Aviso', min: 0, max: 90 },
  },
  peso: {
    peso_kg: { tipo: 'numero', etiqueta: 'Peso', requerido: true, min: 0.01, max: 999 },
    fecha: { tipo: 'fecha', etiqueta: 'Fecha', requerido: true },
  },
};

// Regla de negocio de "cada cuánto": si hay frecuencia y no se indicó próxima dosis,
// se calcula = última aplicación + frecuencia. `actual` es el registro previo (edición).
// Cada N horas: el reloj arranca en la fecha y HORA de la última aplicación (obligatoria) y la
// próxima se calcula siempre acá, nunca la manda el cliente. Con días o más no se guarda hora.
function prepararMedicacion(datos, actual = {}) {
  const f = { ...actual, ...datos };
  if (f.enfermedad_id != null && f.intervencion_id != null) {
    throw errorValidacion('Una medicación se asocia a una enfermedad o a una intervención, no a las dos.');
  }
  const hayValor = f.frecuencia_valor != null;
  const hayUnidad = f.frecuencia_unidad != null;
  if (hayValor !== hayUnidad) {
    throw errorValidacion('Completá la frecuencia (cantidad y unidad) o dejá las dos vacías.');
  }
  if (hayValor && f.frecuencia_unidad === 'horas') {
    if (!f.hora_aplicacion) {
      throw errorValidacion('Con una frecuencia en horas, completá la hora de la última aplicación: la próxima dosis se cuenta desde ahí.');
    }
    const p = proximaDosis(f.fecha_aplicacion, f.hora_aplicacion, f.frecuencia_valor, 'horas');
    datos.proxima_fecha = p.fecha;
    datos.proxima_hora = p.hora;
    return datos;
  }
  // Sin frecuencia en horas la hora no se usa: si quedó de antes, se limpia.
  if (f.hora_aplicacion != null) datos.hora_aplicacion = null;
  if (f.proxima_hora != null) datos.proxima_hora = null;
  if (f.proxima_fecha == null && hayValor && f.fecha_aplicacion) {
    datos.proxima_fecha = sumarFrecuencia(f.fecha_aplicacion, f.frecuencia_valor, f.frecuencia_unidad);
  }
  const proxima = datos.proxima_fecha !== undefined ? datos.proxima_fecha : f.proxima_fecha;
  if (proxima && f.fecha_aplicacion && proxima < f.fecha_aplicacion) {
    throw errorValidacion('La próxima dosis no puede ser anterior a la última aplicación.');
  }
  return datos;
}

// Una medicación que llega dentro de otro registro (alta guiada, enfermedad, intervención).
// El vínculo lo pone el servidor con el id que acaba de crear, nunca el cliente.
function medicacionAnidada(item) {
  const datos = procesarCampos(SPEC.medicacion, item);
  delete datos.enfermedad_id;
  delete datos.intervencion_id;
  return prepararMedicacion(datos);
}

// Enfermedad o intervención con varias medicaciones para ella: { datos, medicaciones }.
// Como `procesar` de procesarLista recibe el rótulo ("Enfermedad 1") y los errores salen
// "Enfermedad 1, medicación 2: ..."; sola (un POST de la ficha), "Medicación 2: ...".
function conMedicaciones(spec) {
  return (item, rotulo) => ({
    datos: procesarCampos(spec, item),
    medicaciones: procesarLista(
      item && item.medicaciones,
      rotulo ? `${rotulo}, medicación` : 'Medicación',
      medicacionAnidada
    ),
  });
}

module.exports = {
  SPEC,
  TIPOS_MEDICACION,
  TIPOS_INTERVENCION,
  ESTADOS_ENFERMEDAD,
  prepararMedicacion,
  medicacionAnidada,
  conMedicaciones,
};
