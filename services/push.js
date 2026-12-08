// Notificaciones push al celular o a la PC (la app instalada o el navegador). Se mandan junto con
// los avisos por correo (services/notificaciones.js) al dueño de la mascota Y a su familia
// (cuidadores). Necesitan las claves VAPID en .env (npm run vapid); sin ellas no se manda nada.
// Una suscripción que el navegador dio de baja (404/410) se borra sola.
const webpush = require('web-push');
const pool = require('../db/pool');
const config = require('../config');

if (config.push.configurado) {
  webpush.setVapidDetails(config.push.sujeto, config.push.publica, config.push.privada);
}

// Arma el texto de un aviso con varias dosis. PURO (testeado en tests/push.test.js).
function textoAviso(items, { porHora = false } = {}) {
  const linea = (i) => `${i.nombre} para ${i.mascota}`;
  if (items.length === 1) {
    return {
      title: porHora ? `Es hora de la dosis de ${items[0].mascota}` : `Se acerca una dosis de ${items[0].mascota}`,
      body: linea(items[0]),
    };
  }
  return {
    title: porHora ? `Es hora de ${items.length} dosis` : `Se acercan ${items.length} dosis`,
    body: items.slice(0, 3).map(linea).join(' · ') + (items.length > 3 ? ` y ${items.length - 3} más` : ''),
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

// Aviso de dosis: al dueño y a la familia de cada mascota de la lista. Nunca tira error:
// si el push falla, el correo ya salió igual.
async function avisarDosis(items, opciones = {}) {
  if (!config.push.configurado || !items.length) return 0;
  try {
    const mascotas = [...new Set(items.map((i) => i.mascota_id))];
    const [r] = await pool.query(
      `SELECT DISTINCT usuario_id FROM acceso_mascotas WHERE mascota_id IN (${mascotas.map(() => '?').join(', ')})`,
      mascotas
    );
    return await enviarA(r.map((x) => x.usuario_id), { ...textoAviso(items, opciones), tag: opciones.porHora ? 'dosis-hora' : 'dosis' });
  } catch (e) {
    console.error(`[push] ${e.message}`);
    return 0;
  }
}

module.exports = { enviarA, avisarDosis, textoAviso };
