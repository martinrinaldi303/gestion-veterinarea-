const cron = require('node-cron');
const pool = require('../db/pool');
const config = require('../config');
const { enviar } = require('./mailer');
const push = require('./push');
const { explicarError } = require('../db/errores');
const { describirFrecuencia, alcanceStock } = require('./fechas');
const { traducir, normalizarIdioma, fechaCorta, cantidad } = require('./idiomas');
const { ahoraDe, mismaHora, ciudadDe } = require('../lib/zona');
const { preferencias, debeAvisar, tocaDosisPorHora, claveDosis, faltaAvisar, tocaRecordatorioAlta } = require('./avisos');

// Avisos por correo. Cada usuario elige correo, hora y anticipación (services/avisos.js).
// Cada minuto se revisa a quién le llegó su hora hoy (en su zona, lib/zona.js) y se le manda UN correo con
// todas sus dosis por vencer, que quedan marcadas como avisadas.
// La medicación cada N horas va aparte: un correo cuando llega la hora de cada dosis (contada
// desde la última aplicación), a la dirección del usuario, y no entra en el resumen diario.
//
// Cada persona recibe SU aviso, con sus preferencias y sólo con las mascotas que ve: las propias y las
// que cuida (acceso_mascotas). Un refugio tiene animales en varios hogares: el aviso de uno nunca nombra
// al animal de otro, y que el dueño apague los suyos no deja sin aviso a quien los cuida. La marca de
// "ya avisada" también es de cada uno: medicaciones.notificado (dueño) y avisos_cuidador (cuidadores).
//
// El resumen diario también dice qué medicación se está por terminar (stockPorAvisar): a cada persona una
// vez cuando queda poco y otra cuando ya no alcanza para la próxima dosis (avisos_stock).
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

const COLUMNAS_USUARIO = 'id, email, nombre, estado, aviso_activo, aviso_email, aviso_hora, aviso_dias, aviso_ultimo, idioma, zona';
// Los correos salen en el idioma que la persona eligió en la app (usuarios.idioma; NULL = español).
const idiomaDe = (u) => normalizarIdioma(u && u.idioma) || 'es';
const TIPOS = { antiparasitario: 'Antiparasitario', vacuna: 'Vacuna', tratamiento: 'Tratamiento', otro: 'Otro' };

async function cargarUsuario(id) {
  const [r] = await pool.query(`SELECT ${COLUMNAS_USUARIO} FROM usuarios WHERE id = ?`, [id]);
  return r[0] || null;
}

// Cada dosis con lo que hace falta para avisarle a una persona (alias `a`: su acceso a la mascota).
// `dueno` viene sólo si la mascota es de otro; `avisada`, la última dosis que se le avisó a un cuidador.
const COLUMNAS_DOSIS = `md.id, md.nombre, md.tipo, md.proxima_fecha, md.proxima_hora, md.dosis,
            md.frecuencia_valor, md.frecuencia_unidad, md.notificado, m.id AS mascota_id, m.nombre AS mascota,
            a.es_dueno, IF(a.es_dueno = 1, NULL, COALESCE(d.nombre, d.email)) AS dueno, d.zona AS zona_dueno,
            ac.proxima AS avisada`;
const TABLAS_DOSIS = `medicaciones md
     JOIN mascotas m ON m.id = md.mascota_id
     JOIN usuarios d ON d.id = m.usuario_id
     JOIN acceso_mascotas a ON a.mascota_id = m.id
     LEFT JOIN avisos_cuidador ac ON ac.medicacion_id = md.id AND ac.usuario_id = a.usuario_id`;

// Dosis de las mascotas que ve el usuario con próxima fecha entre hoy y hoy + días (fecha local, no la
// del server MySQL). Sin las de cada N horas, que se avisan a su hora (horariasPendientes).
async function pendientesDe(usuarioId, hoy, dias) {
  const [rows] = await pool.query(
    `SELECT ${COLUMNAS_DOSIS}
     FROM ${TABLAS_DOSIS}
     WHERE a.usuario_id = ? AND md.activo = 1
       AND m.activo = 1 AND m.fecha_deceso IS NULL
       AND md.proxima_fecha IS NOT NULL
       AND (md.frecuencia_unidad IS NULL OR md.frecuencia_unidad <> 'horas')
       AND md.proxima_fecha >= ?
       AND md.proxima_fecha <= DATE_ADD(?, INTERVAL ? DAY)
     ORDER BY md.proxima_fecha, m.nombre`,
    [usuarioId, hoy, hoy, dias]
  );
  return rows.filter(faltaAvisar);
}

// Dosis cada N horas a las que ya les llegó la hora (de todos, o de un usuario), agrupadas por
// la persona a la que hay que avisarle: { usuario, items }. La base trae un margen de días que cubre todas las zonas (de UTC-12 a UTC+14); la hora
// exacta, en la zona de cada dueño, la decide tocaDosisPorHora (pura).
async function horariasPendientes(momento, usuarioId = null) {
  const dia = momento.toISOString().slice(0, 10);
  const [rows] = await pool.query(
    `SELECT ${COLUMNAS_DOSIS},
            u.id AS usuario_id, u.email, u.nombre AS usuario, u.aviso_activo, u.aviso_email, u.idioma, u.zona
     FROM ${TABLAS_DOSIS}
     JOIN usuarios u ON u.id = a.usuario_id
     WHERE md.activo = 1 AND md.frecuencia_unidad = 'horas'
       AND m.activo = 1 AND m.fecha_deceso IS NULL
       AND u.estado = 'activo' AND u.aviso_activo = 1 ${usuarioId ? 'AND u.id = ?' : ''}
       AND md.proxima_fecha BETWEEN DATE_SUB(?, INTERVAL 2 DAY) AND DATE_ADD(?, INTERVAL 1 DAY)
     ORDER BY md.proxima_fecha, md.proxima_hora, m.nombre`,
    usuarioId ? [usuarioId, dia, dia] : [dia, dia]
  );
  const porUsuario = new Map();
  for (const r of rows) {
    const dueno = { zona: r.zona_dueno };
    if (!faltaAvisar(r) || !tocaDosisPorHora(r, ahoraDe(dueno, momento))) continue;
    if (!porUsuario.has(r.usuario_id)) {
      const { email, aviso_activo, aviso_email, idioma, zona } = r;
      porUsuario.set(r.usuario_id, {
        usuario: { id: r.usuario_id, nombre: r.usuario, email, aviso_activo, aviso_email, idioma, zona },
        items: [],
      });
    }
    // La hora es la del dueño: a quien está en otra zona se le aclara de dónde es.
    porUsuario.get(r.usuario_id).items.push({ ...r, hora_de: mismaHora(dueno, r, momento) ? null : ciudadDe(dueno) });
  }
  return [...porUsuario.values()];
}

// Medicación que se está por terminar y todavía no se le avisó a esta persona: cada fila con su
// `alcance`. De paso baja la marca de lo que se repuso, así la próxima vez se vuelve a avisar.
async function stockPorAvisar(usuarioId, momento) {
  const [rows] = await pool.query(
    `SELECT ${COLUMNAS_DOSIS}, md.stock, md.stock_unidad, md.stock_por_dosis, md.stock_aviso_dias, COALESCE(s.nivel, 0) AS nivel_avisado
     FROM ${TABLAS_DOSIS}
     LEFT JOIN avisos_stock s ON s.medicacion_id = md.id AND s.usuario_id = a.usuario_id
     WHERE a.usuario_id = ? AND md.activo = 1 AND md.stock IS NOT NULL
       AND m.activo = 1 AND m.fecha_deceso IS NULL
     ORDER BY m.nombre, md.nombre`,
    [usuarioId]
  );
  const pendientes = [];
  for (const md of rows) {
    const alcance = alcanceStock(md, ahoraDe({ zona: md.zona_dueno }, momento));
    if (alcance.nivel > md.nivel_avisado) pendientes.push({ ...md, alcance });
    else if (alcance.nivel < md.nivel_avisado) await marcarStock(usuarioId, [{ id: md.id, alcance }]);
  }
  return pendientes;
}

async function marcarStock(usuarioId, items) {
  if (!items.length) return;
  await pool.query(
    `INSERT INTO avisos_stock (medicacion_id, usuario_id, nivel) VALUES ${items.map(() => '(?, ?, ?)').join(', ')}
     ON DUPLICATE KEY UPDATE nivel = VALUES(nivel)`,
    items.flatMap((i) => [i.id, usuarioId, i.alcance.nivel])
  );
}

// Deja anotado que a esta persona ya se le avisaron estas dosis.
async function marcarAvisadas(usuarioId, items) {
  const propias = items.filter((i) => Number(i.es_dueno) === 1).map((i) => i.id);
  const ajenas = items.filter((i) => Number(i.es_dueno) !== 1);
  if (propias.length) {
    await pool.query(`UPDATE medicaciones SET notificado = 1 WHERE id IN (${propias.map(() => '?').join(', ')})`, propias);
  }
  if (ajenas.length) {
    await pool.query(
      `INSERT INTO avisos_cuidador (medicacion_id, usuario_id, proxima)
       VALUES ${ajenas.map(() => '(?, ?, ?)').join(', ')}
       ON DUPLICATE KEY UPDATE proxima = VALUES(proxima)`,
      ajenas.flatMap((i) => [i.id, usuarioId, claveDosis(i)])
    );
  }
}

function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]
  );
}

function anticipacion(dias, t) {
  if (dias === 0) return t('el mismo día');
  return dias === 1 ? t('1 día antes') : t('{n} días antes', { n: dias });
}

function tablaDosis(items, idioma = 'es') {
  const t = (s, v) => traducir(idioma, s, v);
  const celda = 'padding:10px 12px;border-bottom:1px solid #deebe7;font-size:14px;color:#131e1c';
  const titulo = 'padding:10px 12px;font-size:11px;color:#3e4944;text-transform:uppercase';
  const chico = 'color:#3e4944;font-size:12px';
  const filas = items
    .map((i) => {
      const frec = describirFrecuencia(i.frecuencia_valor, i.frecuencia_unidad, idioma);
      const tipo = TIPOS[i.tipo] ? t(TIPOS[i.tipo]) : i.tipo;
      return `<tr>
        <td style="${celda}"><a href="${config.baseUrl}/historial.html?id=${i.mascota_id}" style="color:#006b54;font-weight:600;text-decoration:none">${esc(i.mascota)}</a>${i.dueno ? `<br><span style="${chico}">${t('De {nombre}', { nombre: esc(i.dueno) })}</span>` : ''}</td>
        <td style="${celda}">${esc(i.nombre)}<br><span style="${chico}">${esc(tipo)}${frec ? ` · ${frec}` : ''}</span></td>
        <td style="${celda};white-space:nowrap">${fechaCorta(idioma, i.proxima_fecha)}${i.proxima_hora ? ` ${esc(i.proxima_hora)}` : ''}${i.hora_de ? `<br><span style="${chico}">${t('hora de {ciudad}', { ciudad: esc(i.hora_de) })}</span>` : ''}</td>
        <td style="${celda}">${esc(i.dosis) || '-'}</td>
      </tr>`;
    })
    .join('');
  return `<table style="width:100%;border-collapse:collapse">
    <thead><tr style="text-align:left;background:#eaf6f3">
      <th style="${titulo}">${t('Mascota')}</th><th style="${titulo}">${t('Medicación')}</th><th style="${titulo}">${t('Fecha')}</th><th style="${titulo}">${t('Dosis')}</th>
    </tr></thead>
    <tbody>${filas}</tbody>
  </table>`;
}

function tablaStock(items, idioma = 'es') {
  const t = (s, v) => traducir(idioma, s, v);
  const celda = 'padding:10px 12px;border-bottom:1px solid #deebe7;font-size:14px;color:#131e1c';
  const titulo = 'padding:10px 12px;font-size:11px;color:#3e4944;text-transform:uppercase';
  const chico = 'color:#3e4944;font-size:12px';
  const filas = items
    .map(
      (i) => `<tr>
        <td style="${celda}"><a href="${config.baseUrl}/historial.html?id=${i.mascota_id}" style="color:#006b54;font-weight:600;text-decoration:none">${esc(i.mascota)}</a>${i.dueno ? `<br><span style="${chico}">${t('De {nombre}', { nombre: esc(i.dueno) })}</span>` : ''}</td>
        <td style="${celda}">${esc(i.nombre)}</td>
        <td style="${celda};white-space:nowrap">${cantidad(idioma, i.stock, i.stock_unidad)}</td>
        <td style="${celda}">${i.alcance.hasta ? fechaCorta(idioma, i.alcance.hasta.fecha) : `<strong style="color:#ba1a1a">${t('No alcanza para la próxima dosis')}</strong>`}</td>
      </tr>`
    )
    .join('');
  return `<table style="width:100%;border-collapse:collapse">
    <thead><tr style="text-align:left;background:#eaf6f3">
      <th style="${titulo}">${t('Mascota')}</th><th style="${titulo}">${t('Medicación')}</th><th style="${titulo}">${t('Queda')}</th><th style="${titulo}">${t('Alcanza hasta')}</th>
    </tr></thead>
    <tbody>${filas}</tbody>
  </table>`;
}

function construirHtml(nombre, items, { prueba = false, pref = null, porHora = false, idioma = 'es', stock = [] } = {}) {
  const t = (s, v) => traducir(idioma, s, v);
  const hola = t('Hola {nombre},', { nombre: esc(nombre) });
  let cuerpo;
  if (prueba) {
    cuerpo = `<h2 style="margin:6px 0 4px;color:#131e1c;font-size:20px">${t('Así te van a llegar los avisos')}</h2>
      <p style="margin:0 0 18px;color:#3e4944;font-size:14px">${hola} ${t('este es un correo de prueba.')}
      ${t('Tus avisos llegan a esta dirección a las {hora}, {cuando} de cada dosis.', { hora: `<strong>${esc(pref.hora)}${idioma === 'es' ? ' hs' : ''}</strong>`, cuando: anticipacion(pref.dias, t) })}
      ${t('La medicación que se da cada tantas horas avisa aparte, a la hora de cada dosis.')}</p>
      ${
        items.length
          ? `<p style="margin:0 0 12px;color:#3e4944;font-size:14px">${t('Estas son las dosis que entran hoy en ese plazo:')}</p>${tablaDosis(items, idioma)}`
          : `<p style="margin:0;color:#3e4944;font-size:14px">${t('Por ahora no tenés dosis dentro de ese plazo.')}</p>`
      }`;
  } else if (porHora) {
    cuerpo = `<h2 style="margin:6px 0 4px;color:#131e1c;font-size:20px">${t('Es hora de la dosis')}</h2>
      <p style="margin:0 0 18px;color:#3e4944;font-size:14px">${hola} ${items.length === 1 ? t('ya es hora de esta dosis:') : t('ya es hora de estas dosis:')}</p>
      ${tablaDosis(items, idioma)}
      <p style="margin:20px 0 0;color:#6e7a74;font-size:12px">${t('Cuando la apliques, registrala en la ficha con "Registrar dosis" y la hora: la próxima se cuenta desde ahí.')}</p>`;
  } else {
    cuerpo = '';
    if (items.length) {
      cuerpo += `<h2 style="margin:6px 0 4px;color:#131e1c;font-size:20px">${t('Recordatorio de medicación')}</h2>
      <p style="margin:0 0 18px;color:#3e4944;font-size:14px">${hola} ${t('estas dosis están por vencer:')}</p>
      ${tablaDosis(items, idioma)}
      <p style="margin:20px 0 0;color:#6e7a74;font-size:12px">${t('Cuando la apliques, registrala en la ficha con "Registrar dosis" y se programa la próxima sola.')}</p>`;
    }
    if (stock.length) {
      const pedir = t('hay que conseguir más de esto:');
      cuerpo += `<h2 style="margin:${items.length ? 28 : 6}px 0 4px;color:#131e1c;font-size:20px">${t('Queda poca medicación')}</h2>
      <p style="margin:0 0 18px;color:#3e4944;font-size:14px">${items.length ? pedir[0].toUpperCase() + pedir.slice(1) : `${hola} ${pedir}`}</p>
      ${tablaStock(stock, idioma)}
      <p style="margin:20px 0 0;color:#6e7a74;font-size:12px">${t('Cuando llegue, cargala en la ficha con "Sumar entrega". La cuenta sale de las dosis registradas: si no coincide con lo que hay, corregila ahí mismo.')}</p>`;
    }
  }
  return `
  <div style="font-family:Inter,Segoe UI,Arial,sans-serif;max-width:600px;margin:auto;background:#f0fcf8;padding:24px">
    <div style="background:#ffffff;border-radius:12px;padding:24px">
      <p style="margin:0;color:#006b54;font-size:12px;font-weight:700;letter-spacing:.06em;text-transform:uppercase">Mi Fauna</p>
      ${cuerpo}
      <p style="margin:20px 0 0;color:#6e7a74;font-size:12px">${t('Podés cambiar el correo, la hora o apagar los avisos desde la app, en {lugar}.', {
        lugar: `<a href="${config.baseUrl}/app.html" style="color:#006b54">${t('Recordatorios')} &gt; ${t('Configurar avisos')}</a>`,
      })}</p>
    </div>
  </div>`;
}

// Manda a un usuario su resumen del día (dosis en plazo y medicación que se termina, en un solo correo)
// y deja todo marcado.
async function avisarA(u, momento = new Date()) {
  const pref = preferencias(u, porDefecto());
  const hoy = ahoraDe(u, momento).fecha;
  const items = await pendientesDe(u.id, hoy, pref.dias);
  const stock = await stockPorAvisar(u.id, momento);
  const avisos = items.length + stock.length;
  if (!avisos) return { avisos, destino: pref.destino };
  const idioma = idiomaDe(u);
  const asunto = traducir(idioma, items.length ? 'Recordatorio de medicación' : 'Queda poca medicación');
  await enviar({
    to: pref.destino,
    subject: `${asunto} (${items.length || stock.length})`,
    html: construirHtml(u.nombre || u.email, items, { idioma, stock }),
  });
  // y a sus dispositivos
  await push.avisarDosis(u, items);
  await push.avisarStock(u, stock);
  await marcarAvisadas(u.id, items);
  await marcarStock(u.id, stock);
  await pool.query('UPDATE usuarios SET aviso_ultimo = ? WHERE id = ?', [hoy, u.id]);
  return { avisos, destino: pref.destino };
}

// Un correo por usuario con sus dosis cada N horas que ya llegaron a su hora; quedan avisadas.
async function avisarHorarias({ usuario: u, items }) {
  const pref = preferencias(u, porDefecto());
  const idioma = idiomaDe(u);
  const t = (s, v) => traducir(idioma, s, v);
  await enviar({
    to: pref.destino,
    subject: items.length === 1
      ? t('Es hora de la dosis: {nombre} ({mascota})', { nombre: items[0].nombre, mascota: items[0].mascota })
      : t('Es hora de {n} dosis', { n: items.length }),
    html: construirHtml(u.nombre || u.email, items, { porHora: true, idioma }),
  });
  await push.avisarDosis(u, items, { porHora: true });
  await marcarAvisadas(u.id, items);
  return { avisos: items.length, destino: pref.destino };
}

// Cuentas activas, sin mascotas (propias ni de su familia), a las que todavía no se les recordó.
async function recordarAltas(momento) {
  const [cuentas] = await pool.query(
    `SELECT ${COLUMNAS_USUARIO}, DATE_FORMAT(u.creado_en, '%Y-%m-%d') AS creado
     FROM usuarios u
     WHERE u.estado = 'activo' AND u.aviso_activo = 1 AND u.recordatorio_alta IS NULL
       AND NOT EXISTS (SELECT 1 FROM acceso_mascotas a JOIN mascotas m ON m.id = a.mascota_id
                       WHERE a.usuario_id = u.id AND m.activo = 1)`
  );
  let enviados = 0;
  for (const u of cuentas) {
    const pref = preferencias(u, porDefecto());
    const ahora = ahoraDe(u, momento);
    if (!tocaRecordatorioAlta({ creadoEn: u.creado, yaRecordado: false, mascotas: 0, activo: pref.activo }, pref, ahora)) continue;
    const falla = fallas.get(u.id);
    if (falla && momento.getTime() - falla < REINTENTO_MS) continue;
    try {
      await enviar({ to: pref.destino, subject: traducir(idiomaDe(u), 'Te falta un paso para que Mi Fauna te avise'), html: htmlRecordatorioAlta(u) });
      await pool.query('UPDATE usuarios SET recordatorio_alta = ? WHERE id = ?', [ahora.fecha, u.id]);
      fallas.delete(u.id);
      enviados++;
      console.log(`[avisos] Recordatorio de alta a ${pref.destino}`);
    } catch (e) {
      fallas.set(u.id, momento.getTime());
      console.error(`[avisos] No se pudo mandar el recordatorio de alta a ${pref.destino}: ${explicarError(e)}`);
    }
  }
  return enviados;
}

function htmlRecordatorioAlta(u) {
  const nombre = esc((u.nombre || '').split(' ')[0] || '');
  const t = (s, v) => traducir(idiomaDe(u), s, v);
  const p = 'margin:0 0 14px;color:#3e4944;font-size:14px;line-height:1.6';
  return `
  <div style="font-family:Inter,Segoe UI,Arial,sans-serif;max-width:600px;margin:auto;background:#f0fcf8;padding:24px">
    <div style="background:#ffffff;border-radius:12px;padding:24px">
      <p style="margin:0;color:#006b54;font-size:12px;font-weight:700;letter-spacing:.06em;text-transform:uppercase">Mi Fauna</p>
      <h2 style="margin:6px 0 12px;color:#131e1c;font-size:20px">${nombre ? t('Hola {nombre}, todavía no cargaste a tu mascota', { nombre }) : t('Hola, todavía no cargaste a tu mascota')}</h2>
      <p style="${p}">${t('Te lleva un par de minutos: su nombre, su medicación o sus vacunas y cada cuánto van. Con eso calculamos solas las próximas dosis y te avisamos antes de cada una.')}</p>
      <p style="${p}">${t('Si alguien de tu familia ya la cargó, pedile que te sume desde la ficha de la mascota, en <strong>Familia</strong>, con este correo: {correo}.', { correo: esc(u.email) })}</p>
      <p style="margin:0"><a href="${config.baseUrl}/app.html" style="display:inline-block;background:#006b54;color:#ffffff;text-decoration:none;padding:10px 18px;border-radius:8px;font-weight:600">${t('Cargar a mi mascota')}</a></p>
      <p style="margin:20px 0 0;color:#6e7a74;font-size:12px">${t('Es el único recordatorio de este tipo. Podés apagar los avisos desde la app, en Recordatorios &gt; Configurar avisos.')}</p>
    </div>
  </div>`;
}

// Revisión periódica (cada minuto): a quién le llegó su hora hoy, según su zona.
async function revisar(momento = new Date()) {
  if (!config.mail.configurado) return { enviados: 0, sinCorreo: true };
  const [usuarios] = await pool.query(
    `SELECT ${COLUMNAS_USUARIO} FROM usuarios WHERE estado = 'activo' AND aviso_activo = 1`
  );
  let enviados = 0;
  for (const u of usuarios) {
    const pref = preferencias(u, porDefecto());
    const ahora = ahoraDe(u, momento);
    if (!debeAvisar(pref, ahora)) continue;
    const falla = fallas.get(u.id);
    if (falla && momento.getTime() - falla < REINTENTO_MS) continue;
    try {
      const r = await avisarA(u, momento);
      fallas.delete(u.id);
      if (r.avisos) {
        enviados += r.avisos;
        console.log(`[avisos] ${r.avisos} avisos a ${r.destino}`);
      }
    } catch (e) {
      fallas.set(u.id, momento.getTime());
      console.error(`[avisos] No se pudo avisar a ${pref.destino}: ${explicarError(e)}. Se reintenta en 15 minutos.`);
    }
  }

  // Primer uso: un único correo a quien entró hace 2 días o más y no cargó ninguna mascota.
  enviados += await recordarAltas(momento);

  // Cada N horas: a la hora de cada dosis, sin esperar la hora del resumen diario.
  for (const grupo of await horariasPendientes(momento)) {
    const uid = grupo.usuario.id;
    const falla = fallas.get(uid);
    if (falla && momento.getTime() - falla < REINTENTO_MS) continue;
    try {
      const r = await avisarHorarias(grupo);
      fallas.delete(uid);
      enviados += r.avisos;
      console.log(`[avisos] ${r.avisos} dosis por hora avisadas a ${r.destino}`);
    } catch (e) {
      fallas.set(uid, momento.getTime());
      console.error(`[avisos] No se pudo avisar a ${preferencias(grupo.usuario, porDefecto()).destino}: ${explicarError(e)}. Se reintenta en 15 minutos.`);
    }
  }
  return { enviados };
}

// Botón "Notificar": revisa YA las dosis del usuario, sin esperar su hora.
async function procesar(usuarioId) {
  const u = await cargarUsuario(usuarioId);
  const pref = preferencias(u, porDefecto());
  if (!pref.activo) return { avisos: 0, apagados: true, destino: pref.destino };
  const momento = new Date();
  const hoy = ahoraDe(u, momento).fecha;
  const [horarias] = await horariasPendientes(momento, u.id);
  if (!config.mail.configurado) {
    const items = await pendientesDe(u.id, hoy, pref.dias);
    const total = items.length + (horarias ? horarias.items.length : 0);
    console.log(`[mail:simulado] Para: ${pref.destino} | ${total} dosis por vencer (sin cuenta de envío: no se marcan)`);
    return { avisos: total, destinatarios: total ? 1 : 0, destino: pref.destino, simulado: true };
  }
  const r = await avisarA(u, momento);
  const rh = horarias ? await avisarHorarias(horarias) : { avisos: 0 };
  const avisos = r.avisos + rh.avisos;
  return { avisos, destinatarios: avisos ? 1 : 0, destino: r.destino, simulado: false };
}

// Correo de prueba al destino elegido: muestra cómo llegan los avisos. No marca nada.
async function enviarPrueba(usuarioId) {
  const u = await cargarUsuario(usuarioId);
  const pref = preferencias(u, porDefecto());
  const items = await pendientesDe(u.id, ahoraDe(u).fecha, pref.dias);
  const idioma = idiomaDe(u);
  await enviar({
    to: pref.destino,
    subject: traducir(idioma, 'Prueba de avisos - Mi Fauna'),
    html: construirHtml(u.nombre || u.email, items, { prueba: true, pref, idioma }),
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
      ? `[avisos] Activos: cada usuario elige su hora (por defecto ${config.notificaciones.horaEnvio}) y su zona (por defecto ${config.notificaciones.tz}).`
      : '[avisos] Sin cuenta de envío (MAIL_HOST y MAIL_USER en .env): los avisos quedan pendientes hasta configurarla.'
  );
}

module.exports = { iniciarCron, revisar, procesar, enviarPrueba, avisarA, construirHtml };
