const { UNIDADES, sumarFrecuencia } = require('../services/fechas');
const { errorValidacion } = require('./campos');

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
    notas: { tipo: 'texto', etiqueta: 'Observaciones', max: 2000 },
  },
  medicacion: {
    tipo: { tipo: 'lista', etiqueta: 'Tipo', valores: TIPOS_MEDICACION, defecto: 'antiparasitario' },
    nombre: { tipo: 'texto', etiqueta: 'Nombre del medicamento', requerido: true, max: 160 },
    fecha_aplicacion: { tipo: 'fecha', etiqueta: 'Última aplicación', requerido: true },
    proxima_fecha: { tipo: 'fecha', etiqueta: 'Próxima dosis' },
    dosis: { tipo: 'texto', etiqueta: 'Dosis', max: 120 },
    frecuencia_valor: { tipo: 'entero', etiqueta: 'Frecuencia', min: 1, max: 999 },
    frecuencia_unidad: { tipo: 'lista', etiqueta: 'Unidad de frecuencia', valores: UNIDADES },
    notas: { tipo: 'texto', etiqueta: 'Notas', max: 2000 },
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
  peso: {
    peso_kg: { tipo: 'numero', etiqueta: 'Peso', requerido: true, min: 0.01, max: 999 },
    fecha: { tipo: 'fecha', etiqueta: 'Fecha', requerido: true },
  },
};

// Regla de negocio de "cada cuánto": si hay frecuencia y no se indicó próxima dosis,
// se calcula = última aplicación + frecuencia. `actual` es el registro previo (edición).
function prepararMedicacion(datos, actual = {}) {
  const f = { ...actual, ...datos };
  const hayValor = f.frecuencia_valor != null;
  const hayUnidad = f.frecuencia_unidad != null;
  if (hayValor !== hayUnidad) {
    throw errorValidacion('Completá la frecuencia (cantidad y unidad) o dejá las dos vacías.');
  }
  if (f.proxima_fecha == null && hayValor && f.fecha_aplicacion) {
    datos.proxima_fecha = sumarFrecuencia(f.fecha_aplicacion, f.frecuencia_valor, f.frecuencia_unidad);
  }
  const proxima = datos.proxima_fecha !== undefined ? datos.proxima_fecha : f.proxima_fecha;
  if (proxima && f.fecha_aplicacion && proxima < f.fecha_aplicacion) {
    throw errorValidacion('La próxima dosis no puede ser anterior a la última aplicación.');
  }
  return datos;
}

module.exports = {
  SPEC,
  TIPOS_MEDICACION,
  TIPOS_INTERVENCION,
  ESTADOS_ENFERMEDAD,
  prepararMedicacion,
};
