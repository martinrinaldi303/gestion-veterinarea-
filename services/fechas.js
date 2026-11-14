// Utilidades de fechas PURAS (sin base, sin zona horaria): trabajan con 'YYYY-MM-DD'.
// Testeadas en tests/fechas.test.js.
//
// Es UMD: en Node se usa con require(), y el MISMO archivo se sirve al navegador en
// /js/fechas.js (ver server.js) como window.Fechas. Así el front calcula la próxima
// dosis con exactamente la misma regla que el servidor.
(function (raiz, fabrica) {
  if (typeof module === 'object' && module.exports) module.exports = fabrica();
  else raiz.Fechas = fabrica();
})(typeof self !== 'undefined' ? self : this, function () {
  const UNIDADES = ['dias', 'semanas', 'meses', 'anios'];

  const NOMBRES_UNIDAD = {
    dias: ['día', 'días'],
    semanas: ['semana', 'semanas'],
    meses: ['mes', 'meses'],
    anios: ['año', 'años'],
  };

  const RE_FECHA = /^\d{4}-\d{2}-\d{2}$/;

  function pad(n) {
    return String(n).padStart(2, '0');
  }

  function aISO(y, m, d) {
    return `${y}-${pad(m)}-${pad(d)}`;
  }

  function partes(iso) {
    const [y, m, d] = iso.split('-').map(Number);
    return { y, m, d };
  }

  function esFechaValida(iso) {
    if (typeof iso !== 'string' || !RE_FECHA.test(iso)) return false;
    const { y, m, d } = partes(iso);
    const t = new Date(Date.UTC(y, m - 1, d));
    return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
  }

  function diasEnMes(y, m) {
    return new Date(Date.UTC(y, m, 0)).getUTCDate();
  }

  // Fecha local de hoy (la de la PC donde corre el código).
  function hoyISO(ahora = new Date()) {
    return aISO(ahora.getFullYear(), ahora.getMonth() + 1, ahora.getDate());
  }

  // Suma "cada cuánto" a una fecha. Meses/años respetan fin de mes (31/01 + 1 mes = 28 o 29/02).
  function sumarFrecuencia(iso, valor, unidad) {
    const n = Number(valor);
    if (!esFechaValida(iso) || !Number.isInteger(n) || n <= 0 || !UNIDADES.includes(unidad)) {
      return null;
    }
    const { y, m, d } = partes(iso);
    if (unidad === 'dias' || unidad === 'semanas') {
      const t = new Date(Date.UTC(y, m - 1, d));
      t.setUTCDate(t.getUTCDate() + (unidad === 'dias' ? n : n * 7));
      return t.toISOString().slice(0, 10);
    }
    const total = m - 1 + (unidad === 'meses' ? n : n * 12);
    const ny = y + Math.floor(total / 12);
    const nm = (total % 12) + 1;
    return aISO(ny, nm, Math.min(d, diasEnMes(ny, nm)));
  }

  // Días de `desde` a `hasta` (positivo si `hasta` es posterior).
  function diasEntre(desde, hasta) {
    if (!esFechaValida(desde) || !esFechaValida(hasta)) return null;
    const a = partes(desde);
    const b = partes(hasta);
    return Math.round((Date.UTC(b.y, b.m - 1, b.d) - Date.UTC(a.y, a.m - 1, a.d)) / 86400000);
  }

  // Años cumplidos a una fecha dada.
  function edadAnios(nacimiento, hoy = hoyISO()) {
    if (!esFechaValida(nacimiento) || !esFechaValida(hoy)) return null;
    const n = partes(nacimiento);
    const h = partes(hoy);
    let a = h.y - n.y;
    if (h.m < n.m || (h.m === n.m && h.d < n.d)) a--;
    return Math.max(a, 0);
  }

  // "cada mes", "cada 3 meses", "cada día"...
  function describirFrecuencia(valor, unidad) {
    const n = Number(valor);
    if (!Number.isInteger(n) || n <= 0 || !NOMBRES_UNIDAD[unidad]) return null;
    const [sing, plur] = NOMBRES_UNIDAD[unidad];
    return n === 1 ? `cada ${sing}` : `cada ${n} ${plur}`;
  }

  return {
    UNIDADES,
    esFechaValida,
    hoyISO,
    sumarFrecuencia,
    diasEntre,
    edadAnios,
    describirFrecuencia,
  };
});
