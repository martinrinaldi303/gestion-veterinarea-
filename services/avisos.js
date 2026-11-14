// Preferencias de avisos por correo de cada usuario y cuándo le toca. PURO (sin base):
// testeado en tests/avisos.test.js.
//
// Cada usuario elige: si quiere avisos, a qué correo, a qué hora (en la zona TZ_CRON, no la del
// servidor) y con cuántos días de anticipación. El servidor revisa cada minuto: a quien ya le
// llegó la hora hoy y todavía no recibió el aviso de hoy, se lo manda (si tiene dosis por vencer).
// Si el servidor estuvo apagado a esa hora, el aviso sale cuando vuelve, ese mismo día.

const RE_HORA = /^([01]\d|2[0-3]):[0-5]\d$/;
const DIAS_PERMITIDOS = [0, 1, 2, 3, 7];

function horaValida(hora) {
  return typeof hora === 'string' && RE_HORA.test(hora);
}

// Fecha y hora "de reloj" en una zona horaria: { fecha: 'YYYY-MM-DD', hora: 'HH:MM' }.
function ahoraEn(zona, momento = new Date()) {
  const partes = new Intl.DateTimeFormat('en-CA', {
    timeZone: zona,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(momento);
  const v = Object.fromEntries(partes.map((p) => [p.type, p.value]));
  return { fecha: `${v.year}-${v.month}-${v.day}`, hora: `${v.hour}:${v.minute}` };
}

// Preferencias efectivas de un usuario (fila de `usuarios`), con los valores por defecto del .env.
function preferencias(usuario, { hora, dias }) {
  return {
    activo: usuario.aviso_activo === undefined ? true : Boolean(Number(usuario.aviso_activo)),
    destino: usuario.aviso_email || usuario.email,
    hora: horaValida(usuario.aviso_hora) ? usuario.aviso_hora : hora,
    dias: usuario.aviso_dias == null ? dias : Number(usuario.aviso_dias),
    ultimo: usuario.aviso_ultimo ? String(usuario.aviso_ultimo).slice(0, 10) : null,
  };
}

// ¿Le toca el aviso ahora? Una vez por día, a partir de su hora.
function debeAvisar(pref, ahora) {
  if (!pref.activo) return false;
  if (pref.ultimo && pref.ultimo >= ahora.fecha) return false;
  return ahora.hora >= pref.hora;
}

module.exports = { RE_HORA, DIAS_PERMITIDOS, horaValida, ahoraEn, preferencias, debeAvisar };
