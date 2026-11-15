const { esFechaValida, horaValida } = require('../services/fechas');

function errorValidacion(mensaje) {
  const e = new Error(mensaje);
  e.status = 400;
  return e;
}

// Valida y normaliza el body según una especificación de campos.
// spec: { columna: { tipo: 'texto'|'fecha'|'hora'|'numero'|'entero'|'lista', etiqueta, requerido, max, min, valores, defecto } }
// - Sólo devuelve columnas declaradas en spec (whitelist => los nombres de columna nunca vienen del cliente).
// - '' se guarda como NULL (salvo que sea requerido, que da error).
// - parcial=true (edición): los campos ausentes no se tocan.
function procesarCampos(spec, body, { parcial = false } = {}) {
  const fuente = body && typeof body === 'object' ? body : {};
  const datos = {};

  for (const [campo, regla] of Object.entries(spec)) {
    const crudo = fuente[campo];

    if (crudo === undefined) {
      if (parcial) continue;
      if (regla.requerido) throw errorValidacion(`Falta completar: ${regla.etiqueta}.`);
      if (regla.defecto !== undefined) datos[campo] = regla.defecto;
      continue;
    }

    const valor = typeof crudo === 'string' ? crudo.trim() : crudo;
    if (valor === '' || valor === null) {
      if (regla.requerido) throw errorValidacion(`Falta completar: ${regla.etiqueta}.`);
      datos[campo] = regla.defecto !== undefined && !parcial ? regla.defecto : null;
      continue;
    }

    datos[campo] = convertir(regla, valor);
  }
  return datos;
}

function convertir(regla, valor) {
  switch (regla.tipo) {
    case 'texto': {
      const s = String(valor);
      if (regla.max && s.length > regla.max) {
        throw errorValidacion(`${regla.etiqueta}: máximo ${regla.max} caracteres.`);
      }
      return s;
    }
    case 'fecha': {
      const s = String(valor);
      if (!esFechaValida(s)) throw errorValidacion(`${regla.etiqueta}: la fecha no es válida.`);
      return s;
    }
    case 'hora': {
      const s = String(valor);
      if (!horaValida(s)) throw errorValidacion(`${regla.etiqueta}: la hora no es válida (HH:MM).`);
      return s;
    }
    case 'numero':
    case 'entero': {
      const n = Number(String(valor).replace(',', '.'));
      if (!Number.isFinite(n) || (regla.tipo === 'entero' && !Number.isInteger(n))) {
        throw errorValidacion(`${regla.etiqueta}: tiene que ser un número${regla.tipo === 'entero' ? ' entero' : ''}.`);
      }
      if (regla.min != null && n < regla.min) throw errorValidacion(`${regla.etiqueta}: mínimo ${regla.min}.`);
      if (regla.max != null && n > regla.max) throw errorValidacion(`${regla.etiqueta}: máximo ${regla.max}.`);
      return n;
    }
    case 'lista': {
      if (!regla.valores.includes(valor)) throw errorValidacion(`${regla.etiqueta}: valor no permitido.`);
      return valor;
    }
    default:
      throw new Error(`Tipo de campo desconocido: ${regla.tipo}`);
  }
}

// Valida una lista de registros que viene dentro del body (alta guiada, una enfermedad con sus
// medicaciones) e indica cuál falló: "Medicación 2: ...". procesar(item, rotulo) devuelve los
// datos de un ítem; si adentro valida otra lista, le pasa `${rotulo}, medicación` como etiqueta
// y el error sale como "Enfermedad 1, medicación 2: ..." (sin repetir el prefijo).
function procesarLista(lista, etiqueta, procesar, { max = 30 } = {}) {
  if (lista === undefined || lista === null) return [];
  if (!Array.isArray(lista)) throw errorValidacion(`${etiqueta}: formato inválido.`);
  if (lista.length > max) throw errorValidacion(`${etiqueta}: demasiados registros (máximo ${max}).`);
  return lista.map((item, i) => {
    const rotulo = `${etiqueta} ${i + 1}`;
    try {
      return procesar(item, rotulo);
    } catch (e) {
      if (e.status === 400 && !e.conRotulo) {
        e.message = `${rotulo}: ${e.message}`;
        e.conRotulo = true;
      }
      throw e;
    }
  });
}

module.exports = { procesarCampos, procesarLista, errorValidacion };
