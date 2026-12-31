// Preferencias de avisos por correo de cada usuario y cuándo le toca. PURO (sin base):
// testeado en tests/avisos.test.js.
//
// Cada usuario elige: si quiere avisos, a qué correo, a qué hora (en SU zona horaria,
// lib/zona.js, nunca la del servidor) y con cuántos días de anticipación. El servidor revisa cada minuto: a quien ya le
// llegó la hora hoy y todavía no recibió el aviso de hoy, se lo manda (si tiene dosis por vencer).
// Si el servidor estuvo apagado a esa hora, el aviso sale cuando vuelve, ese mismo día.

const { ahoraEn } = require('./fechas');

const RE_HORA = /^([01]\d|2[0-3]):[0-5]\d$/;
const DIAS_PERMITIDOS = [0, 1, 2, 3, 7];

function horaValida(hora) {
  return typeof hora === 'string' && RE_HORA.test(hora);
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

// Medicación cada N horas: su aviso sale cuando llega la hora de la dosis (contada desde la
// última aplicación), no en el resumen diario. Una dosis de hace más de un día ya no se avisa
// (por ejemplo, una cargada con una última aplicación vieja).
function tocaDosisPorHora(med, ahora) {
  if (med.frecuencia_unidad !== 'horas' || !med.proxima_fecha || !horaValida(med.proxima_hora)) return false;
  const proxima = `${String(med.proxima_fecha).slice(0, 10)} ${med.proxima_hora}`;
  const ahoraTxt = `${ahora.fecha} ${ahora.hora}`;
  if (proxima > ahoraTxt) return false;
  const [y, m, d] = ahora.fecha.split('-').map(Number);
  const ayer = new Date(Date.UTC(y, m - 1, d - 1)).toISOString().slice(0, 10);
  return proxima >= `${ayer} ${ahora.hora}`;
}

// Qué dosis es: la próxima fecha y, si es cada N horas, su hora. Cambia al registrar o reprogramar.
const claveDosis = (med) => [String(med.proxima_fecha || '').slice(0, 10), med.proxima_hora].filter(Boolean).join(' ');

// ¿Falta avisarle a ESTA persona? Cada una tiene su propia marca, así el aviso del dueño no tapa el
// de un cuidador ni al revés. fila: la medicación + es_dueno + avisada (avisos_cuidador.proxima).
function faltaAvisar(fila) {
  if (Number(fila.es_dueno) === 1) return !Number(fila.notificado);
  return (fila.avisada || null) !== claveDosis(fila);
}

// Recordatorio de alta: UN solo correo a quien entró hace 2 días o más y todavía no tiene ninguna
// mascota (ni propia ni de su familia). Sale a su hora de avisos. creadoEn: 'YYYY-MM-DD'.
const DIAS_RECORDATORIO_ALTA = 2;
function tocaRecordatorioAlta({ creadoEn, yaRecordado, mascotas, activo }, pref, ahora) {
  if (!activo || yaRecordado || mascotas > 0 || !creadoEn) return false;
  const limite = new Date(Date.UTC(+creadoEn.slice(0, 4), +creadoEn.slice(5, 7) - 1, +creadoEn.slice(8, 10) + DIAS_RECORDATORIO_ALTA));
  return ahora.fecha >= limite.toISOString().slice(0, 10) && ahora.hora >= pref.hora;
}

module.exports = { RE_HORA, DIAS_PERMITIDOS, horaValida, ahoraEn, preferencias, debeAvisar, tocaDosisPorHora, claveDosis, faltaAvisar, tocaRecordatorioAlta, DIAS_RECORDATORIO_ALTA };
