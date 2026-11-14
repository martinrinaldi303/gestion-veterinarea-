const { esFechaValida } = require('../services/fechas');

function errorValidacion(mensaje) {
  const e = new Error(mensaje);
  e.status = 400;
  return e;
}

// Valida y normaliza el body según una especificación de campos.
// spec: { columna: { tipo: 'texto'|'fecha'|'numero'|'entero'|'lista', etiqueta, requerido, max, min, valores, defecto } }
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

module.exports = { procesarCampos, errorValidacion };
