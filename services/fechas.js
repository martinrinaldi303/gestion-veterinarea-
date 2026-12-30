// Utilidades de fechas PURAS (sin base): trabajan con 'YYYY-MM-DD' y, para las frecuencias en horas,
// con 'HH:MM' (hora de reloj en la zona del dueño de la mascota, lib/zona.js). La zona sólo importa
// para saber qué día y qué hora es AHORA (ahoraEn). Testeadas en tests/fechas.test.js.
//
// Es UMD: en Node se usa con require(), y el MISMO archivo se sirve al navegador en
// /js/fechas.js (ver server.js) como window.Fechas. Así el front calcula la próxima
// dosis con exactamente la misma regla que el servidor.
(function (raiz, fabrica) {
  if (typeof module === 'object' && module.exports) module.exports = fabrica();
  else raiz.Fechas = fabrica();
})(typeof self !== 'undefined' ? self : this, function () {
  const UNIDADES = ['horas', 'dias', 'semanas', 'meses', 'anios'];
  const UNIDADES_FECHA = ['dias', 'semanas', 'meses', 'anios']; // las que no necesitan hora

  const NOMBRES_UNIDAD = {
    horas: ['hora', 'horas'],
    dias: ['día', 'días'],
    semanas: ['semana', 'semanas'],
    meses: ['mes', 'meses'],
    anios: ['año', 'años'],
  };
  const NOMBRES_UNIDAD_EN = {
    horas: ['hour', 'hours'],
    dias: ['day', 'days'],
    semanas: ['week', 'weeks'],
    meses: ['month', 'months'],
    anios: ['year', 'years'],
  };
  // En el navegador, el idioma de la página (services/idiomas.js lo pone en <html lang>).
  const idiomaPorDefecto = () => (typeof document !== 'undefined' && document.documentElement.lang === 'en' ? 'en' : 'es');

  const RE_FECHA = /^\d{4}-\d{2}-\d{2}$/;
  const RE_HORA = /^([01]\d|2[0-3]):[0-5]\d$/;

  const horaValida = (h) => typeof h === 'string' && RE_HORA.test(h);
  const esPorHoras = (unidad) => unidad === 'horas';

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

  // ---- zona horaria
  const formatos = new Map(); // zona -> Intl.DateTimeFormat (crearlo es lento)
  function formatoDe(zona) {
    if (!formatos.has(zona)) {
      formatos.set(zona, new Intl.DateTimeFormat('en-CA', {
        timeZone: zona, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
      }));
    }
    return formatos.get(zona);
  }

  // Un nombre IANA que este entorno conoce ('Europe/Madrid'), no un desfasaje como '+02:00'.
  function zonaValida(zona) {
    if (typeof zona !== 'string' || zona.length > 64 || !/^[A-Za-z][A-Za-z0-9_+\-/]*$/.test(zona)) return false;
    try {
      formatoDe(zona);
      return true;
    } catch (e) {
      return false;
    }
  }

  // Fecha y hora "de reloj" en una zona horaria: { fecha: 'YYYY-MM-DD', hora: 'HH:MM' }.
  function ahoraEn(zona, momento = new Date()) {
    const v = Object.fromEntries(formatoDe(zona).formatToParts(momento).map((p) => [p.type, p.value]));
    return { fecha: `${v.year}-${v.month}-${v.day}`, hora: `${v.hour}:${v.minute}` };
  }

  // SÓLO en el navegador: desde acá, "hoy" y "ahora" son los de esa zona (la de la cuenta, o la del
  // dueño en la ficha de una mascota). En el servidor hay muchas personas a la vez: usar lib/zona.js.
  let zonaActual = null;
  function usarZona(zona) {
    zonaActual = zonaValida(zona) ? zona : null;
  }

  // Fecha de hoy: en `zona`, en la elegida con usarZona o, si no hay, la de la PC.
  function hoyISO(ahora = new Date(), zona = zonaActual) {
    if (zona) return ahoraEn(zona, ahora).fecha;
    return aISO(ahora.getFullYear(), ahora.getMonth() + 1, ahora.getDate());
  }

  // Hora de ahora, 'HH:MM', con la misma regla que hoyISO.
  function horaActual(ahora = new Date(), zona = zonaActual) {
    if (zona) return ahoraEn(zona, ahora).hora;
    return `${pad(ahora.getHours())}:${pad(ahora.getMinutes())}`;
  }

  // Suma "cada cuánto" a una fecha. Meses/años respetan fin de mes (31/01 + 1 mes = 28 o 29/02).
  // Las horas no van acá: necesitan la hora de la aplicación (ver proximaDosis).
  function sumarFrecuencia(iso, valor, unidad) {
    const n = Number(valor);
    if (!esFechaValida(iso) || !Number.isInteger(n) || n <= 0 || !UNIDADES_FECHA.includes(unidad)) {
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

  // Próxima dosis a partir de la ÚLTIMA APLICACIÓN: { fecha, hora } o null si falta algo.
  // Con frecuencia en horas el reloj arranca en la fecha y hora de esa aplicación (nunca en el
  // momento en que se cargó el dato) y la hora es obligatoria; con días o más, hora = null.
  function proximaDosis(fecha, hora, valor, unidad) {
    if (!esPorHoras(unidad)) {
      const f = sumarFrecuencia(fecha, valor, unidad);
      return f ? { fecha: f, hora: null } : null;
    }
    const n = Number(valor);
    if (!esFechaValida(fecha) || !horaValida(hora) || !Number.isInteger(n) || n <= 0) return null;
    const { y, m, d } = partes(fecha);
    const [hh, mm] = hora.split(':').map(Number);
    const t = new Date(Date.UTC(y, m - 1, d, hh + n, mm));
    return { fecha: t.toISOString().slice(0, 10), hora: t.toISOString().slice(11, 16) };
  }

  // 'YYYY-MM-DD HH:MM' para comparar momentos como texto (sin hora = 00:00).
  const momento = (fecha, hora) => `${fecha} ${hora || '00:00'}`;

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
  function describirFrecuencia(valor, unidad, idioma = idiomaPorDefecto()) {
    const n = Number(valor);
    if (!Number.isInteger(n) || n <= 0 || !NOMBRES_UNIDAD[unidad]) return null;
    if (idioma === 'en') {
      const [s, p] = NOMBRES_UNIDAD_EN[unidad];
      return n === 1 ? `every ${s}` : `every ${n} ${p}`;
    }
    const [sing, plur] = NOMBRES_UNIDAD[unidad];
    return n === 1 ? `cada ${sing}` : `cada ${n} ${plur}`;
  }

  return {
    UNIDADES,
    esFechaValida,
    horaValida,
    esPorHoras,
    zonaValida,
    ahoraEn,
    usarZona,
    hoyISO,
    horaActual,
    sumarFrecuencia,
    proximaDosis,
    momento,
    diasEntre,
    edadAnios,
    describirFrecuencia,
  };
});
