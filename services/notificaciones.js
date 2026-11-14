const cron = require('node-cron');
const pool = require('../db/pool');
const config = require('../config');
const { enviar } = require('./mailer');
const { explicarError } = require('../db/errores');
const { describirFrecuencia } = require('./fechas');
const { ahoraEn, preferencias, debeAvisar } = require('./avisos');

// Avisos por correo. Cada usuario elige correo, hora y anticipación (services/avisos.js).
// Cada minuto se revisa a quién le llegó su hora hoy (en TZ_CRON) y se le manda UN correo con
// todas sus dosis por vencer, que quedan marcadas como avisadas.
//
// Sin cuenta de envío (MAIL_HOST + MAIL_USER) no se manda ni se marca nada: las dosis quedan
// pendientes y salen solas cuando se configure el correo.

const REINTENTO_MS = 15 * 60 * 1000; // si falla el SMTP, se reintenta a ese usuario en 15 min
const fallas = new Map(); // usuarioId -> momento de la última falla
let ultimoErrorRevision = 0;

const porDefecto = () => ({
  hora: config.notificaciones.horaEnvio,
  dias: config.notificaciones.diasAnticipacion,
});
const hoyLocal = (momento = new Date()) => ahoraEn(config.notificaciones.tz, momento).fecha;

const COLUMNAS_USUARIO = 'id, email, nombre, estado, aviso_activo, aviso_email, aviso_hora, aviso_dias, aviso_ultimo';

async function cargarUsuario(id) {
  const [r] = await pool.query(`SELECT ${COLUMNAS_USUARIO} FROM usuarios WHERE id = ?`, [id]);
  return r[0] || null;
}

// Dosis del usuario con próxima fecha entre hoy y hoy + días (fecha local, no la del server MySQL).
async function pendientesDe(usuarioId, hoy, dias) {
  const [rows] = await pool.query(
    `SELECT md.id, md.nombre, md.tipo, md.proxima_fecha, md.dosis,
            md.frecuencia_valor, md.frecuencia_unidad, m.id AS mascota_id, m.nombre AS mascota
     FROM medicaciones md
     JOIN mascotas m ON m.id = md.mascota_id
     WHERE m.usuario_id = ? AND md.activo = 1 AND md.notificado = 0
       AND m.activo = 1 AND m.fecha_deceso IS NULL
       AND md.proxima_fecha IS NOT NULL
       AND md.proxima_fecha >= ?
       AND md.proxima_fecha <= DATE_ADD(?, INTERVAL ? DAY)
     ORDER BY md.proxima_fecha, m.nombre`,
    [usuarioId, hoy, hoy, dias]
  );
  return rows;
}

function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]
  );
}

function fechaLatina(iso) {
  const [y, m, d] = String(iso).slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
}

function anticipacion(dias) {
  if (dias === 0) return 'el mismo día';
  return dias === 1 ? '1 día antes' : `${dias} días antes`;
}

function tablaDosis(items) {
  const celda = 'padding:10px 12px;border-bottom:1px solid #deebe7;font-size:14px;color:#131e1c';
  const titulo = 'padding:10px 12px;font-size:11px;color:#3e4944;text-transform:uppercase';
  const filas = items
    .map((i) => {
      const frec = describirFrecuencia(i.frecuencia_valor, i.frecuencia_unidad);
      return `<tr>
        <td style="${celda}"><a href="${config.baseUrl}/historial.html?id=${i.mascota_id}" style="color:#006b54;font-weight:600;text-decoration:none">${esc(i.mascota)}</a></td>
        <td style="${celda}">${esc(i.nombre)}<br><span style="color:#3e4944;font-size:12px">${esc(i.tipo)}${frec ? ` · ${frec}` : ''}</span></td>
        <td style="${celda};white-space:nowrap">${fechaLatina(i.proxima_fecha)}</td>
        <td style="${celda}">${esc(i.dosis) || '-'}</td>
      </tr>`;
    })
    .join('');
  return `<table style="width:100%;border-collapse:collapse">
    <thead><tr style="text-align:left;background:#eaf6f3">
      <th style="${titulo}">Mascota</th><th style="${titulo}">Medicación</th><th style="${titulo}">Fecha</th><th style="${titulo}">Dosis</th>
    </tr></thead>
    <tbody>${filas}</tbody>
  </table>`;
}

function construirHtml(nombre, items, { prueba = false, pref = null } = {}) {
  let cuerpo;
  if (prueba) {
    cuerpo = `<h2 style="margin:6px 0 4px;color:#131e1c;font-size:20px">Así te van a llegar los avisos</h2>
      <p style="margin:0 0 18px;color:#3e4944;font-size:14px">Hola ${esc(nombre)}, este es un correo de prueba.
      Tus avisos llegan a esta dirección a las <strong>${esc(pref.hora)} hs</strong>, ${anticipacion(pref.dias)} de cada dosis.</p>
      ${
        items.length
          ? `<p style="margin:0 0 12px;color:#3e4944;font-size:14px">Estas son las dosis que entran hoy en ese plazo:</p>${tablaDosis(items)}`
          : '<p style="margin:0;color:#3e4944;font-size:14px">Por ahora no tenés dosis dentro de ese plazo.</p>'
      }`;
  } else {
    cuerpo = `<h2 style="margin:6px 0 4px;color:#131e1c;font-size:20px">Recordatorio de medicación</h2>
      <p style="margin:0 0 18px;color:#3e4944;font-size:14px">Hola ${esc(nombre)}, estas dosis están por vencer:</p>
      ${tablaDosis(items)}
      <p style="margin:20px 0 0;color:#6e7a74;font-size:12px">Cuando la apliques, registrala en la ficha con "Registrar dosis" y se programa la próxima sola.</p>`;
  }
  return `
  <div style="font-family:Inter,Segoe UI,Arial,sans-serif;max-width:600px;margin:auto;background:#f0fcf8;padding:24px">
    <div style="background:#ffffff;border-radius:12px;padding:24px">
      <p style="margin:0;color:#006b54;font-size:12px;font-weight:700;letter-spacing:.06em;text-transform:uppercase">Gestión Veterinaria</p>
      ${cuerpo}
      <p style="margin:20px 0 0;color:#6e7a74;font-size:12px">Podés cambiar el correo, la hora o apagar los avisos desde la app, en
      <a href="${config.baseUrl}/app.html" style="color:#006b54">Recordatorios &gt; Configurar avisos</a>.</p>
    </div>
  </div>`;
}

// Manda a un usuario su aviso (si tiene dosis en plazo) y deja todo marcado.
async function avisarA(u, hoy) {
  const pref = preferencias(u, porDefecto());
  const items = await pendientesDe(u.id, hoy, pref.dias);
  if (!items.length) return { avisos: 0, destino: pref.destino };
  await enviar({
    to: pref.destino,
    subject: `Recordatorio de medicación (${items.length})`,
    html: construirHtml(u.nombre || u.email, items),
  });
  const ids = items.map((i) => i.id);
  await pool.query(`UPDATE medicaciones SET notificado = 1 WHERE id IN (${ids.map(() => '?').join(', ')})`, ids);
  await pool.query('UPDATE usuarios SET aviso_ultimo = ? WHERE id = ?', [hoy, u.id]);
  return { avisos: items.length, destino: pref.destino };
}

// Revisión periódica (cada minuto): a quién le llegó su hora hoy.
async function revisar(momento = new Date()) {
  if (!config.mail.configurado) return { enviados: 0, sinCorreo: true };
  const ahora = ahoraEn(config.notificaciones.tz, momento);
  const [usuarios] = await pool.query(
    `SELECT ${COLUMNAS_USUARIO} FROM usuarios WHERE estado = 'activo' AND aviso_activo = 1`
  );
  let enviados = 0;
  for (const u of usuarios) {
    const pref = preferencias(u, porDefecto());
    if (!debeAvisar(pref, ahora)) continue;
    const falla = fallas.get(u.id);
    if (falla && momento.getTime() - falla < REINTENTO_MS) continue;
    try {
      const r = await avisarA(u, ahora.fecha);
      fallas.delete(u.id);
      if (r.avisos) {
        enviados += r.avisos;
        console.log(`[avisos] ${r.avisos} dosis avisadas a ${r.destino}`);
      }
    } catch (e) {
      fallas.set(u.id, momento.getTime());
      console.error(`[avisos] No se pudo avisar a ${pref.destino}: ${explicarError(e)}. Se reintenta en 15 minutos.`);
    }
  }
  return { enviados, ahora };
}

// Botón "Notificar": revisa YA las dosis del usuario, sin esperar su hora.
async function procesar(usuarioId) {
  const u = await cargarUsuario(usuarioId);
  const pref = preferencias(u, porDefecto());
  if (!pref.activo) return { avisos: 0, apagados: true, destino: pref.destino };
  if (!config.mail.configurado) {
    const items = await pendientesDe(u.id, hoyLocal(), pref.dias);
    console.log(`[mail:simulado] Para: ${pref.destino} | ${items.length} dosis por vencer (sin cuenta de envío: no se marcan)`);
    return { avisos: items.length, destinatarios: items.length ? 1 : 0, destino: pref.destino, simulado: true };
  }
  const r = await avisarA(u, hoyLocal());
  return { avisos: r.avisos, destinatarios: r.avisos ? 1 : 0, destino: r.destino, simulado: false };
}

// Correo de prueba al destino elegido: muestra cómo llegan los avisos. No marca nada.
async function enviarPrueba(usuarioId) {
  const u = await cargarUsuario(usuarioId);
  const pref = preferencias(u, porDefecto());
  const items = await pendientesDe(u.id, hoyLocal(), pref.dias);
  await enviar({
    to: pref.destino,
    subject: 'Prueba de avisos - Gestión Veterinaria',
    html: construirHtml(u.nombre || u.email, items, { prueba: true, pref }),
  });
  return { destino: pref.destino, dosis: items.length, simulado: !config.mail.configurado };
}

function iniciarCron() {
  // node-cron 4: noOverlap saltea un minuto si la revisión anterior todavía no terminó (por
  // ejemplo, con el SMTP lento), así nunca hay dos revisiones a la vez mandando el mismo aviso.
  // Para eso el callback devuelve la promesa.
  cron.schedule(
    '* * * * *',
    () =>
      revisar().catch((e) => {
        // Con la base caída no se llena el log: un aviso cada 10 minutos alcanza.
        if (Date.now() - ultimoErrorRevision > 10 * 60 * 1000) {
          ultimoErrorRevision = Date.now();
          console.error(`[avisos] No se pudieron revisar los avisos: ${explicarError(e)}`);
        }
      }),
    { name: 'avisos', timezone: config.notificaciones.tz, noOverlap: true }
  );
  console.log(
    config.mail.configurado
      ? `[avisos] Activos: cada usuario elige su hora (por defecto ${config.notificaciones.horaEnvio}, ${config.notificaciones.tz}).`
      : '[avisos] Sin cuenta de envío (MAIL_HOST y MAIL_USER en .env): los avisos quedan pendientes hasta configurarla.'
  );
}

module.exports = { iniciarCron, revisar, procesar, enviarPrueba, avisarA, construirHtml };
