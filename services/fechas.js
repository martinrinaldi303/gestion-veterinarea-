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

  // ---- stock de una medicación
  const UNIDADES_STOCK = ['comprimidos', 'ml', 'pipetas', 'sobres', 'unidades'];
  const AVISO_STOCK = 7; // días de anticipación si nadie eligió otra cosa
  const DIAS_POR_UNIDAD = { horas: 1 / 24, dias: 1, semanas: 7, meses: 30, anios: 365 };
  const MAX_DIAS_STOCK = 3650; // más de diez años: no tiene sentido dar una fecha

  // Para cuánto alcanza lo que queda. med: la fila de la medicación (stock, stock_por_dosis,
  // stock_aviso_dias, proxima_fecha...). ahora: { fecha, hora } en la zona del dueño.
  // null si no se lleva la cuenta. Si no:
  //   dosis  cuántas dosis completas quedan
  //   hasta  la última dosis que se puede dar { fecha, hora }, o null (ninguna, o sin frecuencia)
  //   falta  la primera que ya no se puede dar: para ese día hay que tener más
  //   dias   días de hoy a `falta`
  //   nivel  0 alcanza, 1 queda poco, 2 no alcanza para la próxima dosis
  // El nivel mira cuándo hace falta la próxima, no sólo cuánto queda: una pipeta cada 3 meses se
  // termina el día que se pone, pero recién hay que pedir otra cerca de la siguiente.
  function alcanceStock(med, ahora) {
    if (med.stock == null) return null;
    const porDosis = Number(med.stock_por_dosis) || 1;
    const dosis = Math.floor(Number(med.stock) / porDosis + 1e-9);
    const aviso = med.stock_aviso_dias == null ? AVISO_STOCK : Number(med.stock_aviso_dias);
    const r = { dosis, hasta: null, falta: null, dias: null, nivel: 0 };

    const valor = Number(med.frecuencia_valor);
    const unidad = med.frecuencia_unidad;
    const conPlan = med.proxima_fecha && Number.isInteger(valor) && valor > 0 && UNIDADES.includes(unidad);
    if (conPlan && dosis * valor * DIAS_POR_UNIDAD[unidad] <= MAX_DIAS_STOCK) {
      const horas = esPorHoras(unidad);
      // Una dosis atrasada se da ahora: contar desde la fecha vieja daría una que ya pasó.
      let base = { fecha: String(med.proxima_fecha).slice(0, 10), hora: horas ? med.proxima_hora : null };
      if (momento(base.fecha, base.hora) < momento(ahora.fecha, horas ? ahora.hora : null)) {
        base = { fecha: ahora.fecha, hora: horas ? ahora.hora : null };
      }
      const despues = (n) => (n === 0 ? base : proximaDosis(base.fecha, base.hora, valor * n, unidad));
      r.falta = despues(dosis);
      r.hasta = dosis > 0 ? despues(dosis - 1) : null;
      r.dias = r.falta ? diasEntre(ahora.fecha, r.falta.fecha) : null;
    }
    if (aviso > 0) {
      const cerca = r.dias == null ? !conPlan && dosis === 0 : r.dias <= aviso;
      if (cerca) r.nivel = dosis === 0 ? 2 : 1;
    }
    return r;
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
    UNIDADES_STOCK,
    AVISO_STOCK,
    alcanceStock,
    edadAnios,
    describirFrecuencia,
  };
});
