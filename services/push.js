// Notificaciones push al celular o a la PC (la app instalada o el navegador). Se mandan junto con el
// aviso por correo de cada persona (services/notificaciones.js), sea dueña o cuidadora, y sólo con las
// dosis de las mascotas que ella ve. Necesitan las claves VAPID en .env (npm run vapid); sin ellas no se manda nada.
// Una suscripción que el navegador dio de baja (404/410) se borra sola.
const webpush = require('web-push');
const pool = require('../db/pool');
const config = require('../config');
const { traducir, normalizarIdioma } = require('./idiomas');

if (config.push.configurado) {
  webpush.setVapidDetails(config.push.sujeto, config.push.publica, config.push.privada);
}

// Arma el texto de un aviso con varias dosis. PURO (testeado en tests/push.test.js).
function textoAviso(items, { porHora = false, idioma = 'es' } = {}) {
  const t = (s, v) => traducir(idioma, s, v);
  const linea = (i) => t('{nombre} para {mascota}', { nombre: i.nombre, mascota: i.mascota });
  if (items.length === 1) {
    const vars = { mascota: items[0].mascota };
    return {
      title: porHora ? t('Es hora de la dosis de {mascota}', vars) : t('Se acerca una dosis de {mascota}', vars),
      body: linea(items[0]),
    };
  }
  const n = { n: items.length };
  return {
    title: porHora ? t('Es hora de {n} dosis', n) : t('Se acercan {n} dosis', n),
    body: items.slice(0, 3).map(linea).join(' · ') + (items.length > 3 ? ` ${t('y {n} más', { n: items.length - 3 })}` : ''),
  };
}

// Medicación que se termina. items: filas con su `alcance` (alcanceStock). PURO.
function textoStock(items, { idioma = 'es' } = {}) {
  const t = (s, v) => traducir(idioma, s, v);
  if (items.length === 1) {
    const [i] = items;
    const n = i.alcance.dosis;
    const vars = { nombre: i.nombre, n };
    return {
      title: t('Queda poca medicación de {mascota}', { mascota: i.mascota }),
      body: n === 0
        ? t('{nombre}: no alcanza para la próxima dosis', vars)
        : n === 1 ? t('{nombre}: queda para una sola dosis', vars) : t('{nombre}: queda para {n} dosis', vars),
    };
  }
  return {
    title: t('Queda poca medicación'),
    body: items.slice(0, 3).map((i) => t('{nombre} para {mascota}', { nombre: i.nombre, mascota: i.mascota })).join(' · ') +
      (items.length > 3 ? ` ${t('y {n} más', { n: items.length - 3 })}` : ''),
  };
}

async function suscripcionesDe(usuarioIds) {
  if (!usuarioIds.length) return [];
  const [r] = await pool.query(
    `SELECT s.id, s.endpoint, s.p256dh, s.auth FROM push_suscripciones s
     JOIN usuarios u ON u.id = s.usuario_id
     WHERE s.usuario_id IN (${usuarioIds.map(() => '?').join(', ')}) AND u.estado = 'activo'`,
    usuarioIds
  );
  return r;
}

// Manda un mensaje a todos los dispositivos de esos usuarios. Devuelve cuántos llegaron.
async function enviarA(usuarioIds, mensaje) {
  if (!config.push.configurado) return 0;
  const subs = await suscripcionesDe([...new Set(usuarioIds)]);
  let enviados = 0;
  const datos = JSON.stringify({ url: '/app.html#medicacion', ...mensaje });
  for (const s of subs) {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, datos, { TTL: 6 * 60 * 60 });
      enviados++;
    } catch (e) {
      if (e.statusCode === 404 || e.statusCode === 410) {
        await pool.query('DELETE FROM push_suscripciones WHERE id = ?', [s.id]);
      } else {
        console.error(`[push] No se pudo mandar una notificación: ${e.statusCode || ''} ${e.message}`);
      }
    }
  }
  return enviados;
}

// Aviso de dosis a UNA persona, en su idioma (usuarios.idioma; NULL = español). `items` son las dosis
// que le tocan a ella: nunca pasar acá las de otro, que pueden ser de mascotas que no ve (un refugio
// tiene animales en varios hogares). Nunca tira error: si el push falla, el correo ya salió igual.
async function avisarDosis(usuario, items, { porHora = false } = {}) {
  if (!config.push.configurado || !items.length) return 0;
  try {
    const idioma = normalizarIdioma(usuario.idioma) || 'es';
    return await enviarA([usuario.id], { ...textoAviso(items, { porHora, idioma }), tag: porHora ? 'dosis-hora' : 'dosis' });
  } catch (e) {
    console.error(`[push] ${e.message}`);
    return 0;
  }
}

// Igual que avisarDosis: a UNA persona, con lo de las mascotas que ella ve.
async function avisarStock(usuario, items) {
  if (!config.push.configurado || !items.length) return 0;
  try {
    const idioma = normalizarIdioma(usuario.idioma) || 'es';
    return await enviarA([usuario.id], { ...textoStock(items, { idioma }), tag: 'stock', url: '/app.html#dashboard' });
  } catch (e) {
    console.error(`[push] ${e.message}`);
    return 0;
  }
}

module.exports = { enviarA, avisarDosis, avisarStock, textoAviso, textoStock };
