// Compartir la ficha de una mascota con un link (y su QR): carnet de vacunación o ficha completa.
// - `publico`: lo que ve quien abre el link, SIN sesión. Se monta antes de express-session (como
//   /api/salud): si fuera después, el requireAuth de los routers de /api le respondería 401.
// - `privado`: el dueño crea, lista y deja de compartir sus links (con sesión).
const fs = require('fs');
const path = require('path');
const express = require('express');
const QRCode = require('qrcode');
const pool = require('../db/pool');
const config = require('../config');
const { requireAuth } = require('../middleware/auth');
const { noEncontrado, idValido, mascotaDe, registroDe, soloDueno } = require('../lib/db');
const { errorValidacion } = require('../lib/campos');
const { datosFicha } = require('../lib/ficha');
const { versionar, version } = require('../lib/paginas');
const { enviarArchivo } = require('../services/subidas');
const { ALCANCES, nuevoToken, tokenValido, urlPublica, tituloCompartido, armarCompartido } = require('../lib/compartir');

const PAGINA = path.join(__dirname, '..', 'public', 'compartido.html');
// Un link compartido no se indexa ni manda el token a otros sitios como referer.
const PRIVADO = { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow', 'Referrer-Policy': 'no-referrer' };

const escHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// Link activo, de una mascota cuyo dueño tiene la cuenta activa. null si no (=> 404 sin más datos).
async function linkActivo(token) {
  if (!tokenValido(token)) return null;
  const [r] = await pool.query(
    `SELECT c.id, c.alcance, c.mascota_id, m.nombre
     FROM compartidos c
     JOIN mascotas m ON m.id = c.mascota_id
     JOIN usuarios u ON u.id = m.usuario_id
     WHERE c.token = ? AND c.activo = 1 AND u.estado = 'activo'`,
    [token]
  );
  return r[0] || null;
}

const noDisponible = () => noEncontrado('Este link ya no está disponible. Puede que su dueño haya dejado de compartirlo.');

// ------------------------------------------------------------------ público (sin sesión)
const publico = express.Router();

// La página, con el nombre de la mascota en el título: es lo que muestra WhatsApp al pegar el link.
publico.get('/c/:token', async (req, res, next) => {
  try {
    let html = versionar(await fs.promises.readFile(PAGINA, 'utf8'), version());
    const c = await linkActivo(req.params.token).catch(() => null); // con la base caída, título genérico
    if (c) {
      // En el idioma de quien abre el link (su navegador o la cookie): WhatsApp pide la página sin
      // cookie, así que la vista previa sale según el Accept-Language de WhatsApp.
      const titulo = escHtml(`${tituloCompartido(c.alcance, c.nombre, req.idioma)} · Mi Fauna`);
      // Reemplazo con función: con un texto, un "$'" o "$&" en el nombre de la mascota se
      // interpretaría como patrón de replace y desarmaría la página.
      html = html
        .replace(/<title[^>]*>[^<]*<\/title>/, () => `<title>${titulo}</title>`) // ya va traducido
        .replace(/(<meta property="og:title" content=")[^"]*/, (_, antes) => antes + titulo);
    }
    res.set(PRIVADO).type('html').send(html);
  } catch (e) {
    next(e);
  }
});

publico.get('/api/compartido/:token', async (req, res, next) => {
  try {
    const c = await linkActivo(req.params.token);
    if (!c) throw noDisponible();
    const [[mascota]] = await pool.query('SELECT * FROM mascotas WHERE id = ?', [c.mascota_id]);
    const ficha = await datosFicha(pool, mascota.id);
    await pool.query('UPDATE compartidos SET vistas = vistas + 1, ultima_vista = NOW() WHERE id = ?', [c.id]);
    res.set(PRIVADO).json(armarCompartido(c.alcance, { mascota, ...ficha }, req.params.token, req.idioma));
  } catch (e) {
    next(e);
  }
});

publico.get('/api/compartido/:token/foto', async (req, res, next) => {
  try {
    const c = await linkActivo(req.params.token);
    if (!c) throw noDisponible();
    const [[m]] = await pool.query('SELECT foto FROM mascotas WHERE id = ?', [c.mascota_id]);
    if (!m || !m.foto) throw noEncontrado('La mascota no tiene foto');
    enviarArchivo(res, next, m.foto, { ...PRIVADO, 'Cache-Control': 'private, max-age=3600' });
  } catch (e) {
    next(e);
  }
});

publico.get('/api/compartido/:token/carnets/:id', async (req, res, next) => {
  try {
    const c = await linkActivo(req.params.token);
    const id = idValido(req.params.id);
    if (!c || !id) throw noDisponible();
    const [[carnet]] = await pool.query(
      'SELECT archivo, nombre_original FROM carnets WHERE id = ? AND mascota_id = ? AND activo = 1',
      [id, c.mascota_id]
    );
    if (!carnet) throw noEncontrado('Carnet no encontrado');
    enviarArchivo(res, next, carnet.archivo, {
      ...PRIVADO,
      'Cache-Control': 'private, max-age=3600',
      'Content-Disposition': `inline; filename*=UTF-8''${encodeURIComponent(carnet.nombre_original || 'carnet')}`,
    });
  } catch (e) {
    next(e);
  }
});

// ------------------------------------------------------------------ dueño (con sesión)
const privado = express.Router();
privado.use(requireAuth);

async function paraElDueno(c, nombre, idioma) {
  const url = urlPublica(config.baseUrl, c.token);
  return {
    id: c.id,
    alcance: c.alcance,
    titulo: tituloCompartido(c.alcance, nombre, idioma),
    url,
    // siempre oscuro sobre blanco: se escanea mejor (igual que el QR de "Abrir en el celular")
    qr: await QRCode.toString(url, { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#131e1cff', light: '#ffffffff' } }),
    vistas: c.vistas,
    ultima_vista: c.ultima_vista,
    creado_en: c.creado_en,
  };
}

async function cargarMascota(req) {
  const id = idValido(req.params.id);
  const m = id && (await mascotaDe(pool, req.user.id, id));
  if (!m) throw noEncontrado('Mascota no encontrada');
  soloDueno(m, 'compartirla por link');
  return m;
}

const activosDe = (mascotaId) =>
  pool
    .query('SELECT * FROM compartidos WHERE mascota_id = ? AND activo = 1 ORDER BY id', [mascotaId])
    .then(([r]) => r);

privado.get('/mascotas/:id/compartidos', async (req, res, next) => {
  try {
    const m = await cargarMascota(req);
    res.json(await Promise.all((await activosDe(m.id)).map((c) => paraElDueno(c, m.nombre, req.idioma))));
  } catch (e) {
    next(e);
  }
});

// Un link activo por alcance: si ya hay uno, se devuelve ese (para cambiarlo, dejar de compartir
// y crear otro: el viejo deja de andar).
privado.post('/mascotas/:id/compartidos', async (req, res, next) => {
  try {
    const m = await cargarMascota(req);
    const alcance = req.body && req.body.alcance;
    if (!ALCANCES[alcance]) throw errorValidacion('Elegí qué compartir: el carnet de vacunación o la ficha completa.');
    const existente = (await activosDe(m.id)).find((c) => c.alcance === alcance);
    if (existente) return res.json(await paraElDueno(existente, m.nombre, req.idioma));
    const token = nuevoToken();
    const [r] = await pool.query('INSERT INTO compartidos (mascota_id, token, alcance) VALUES (?, ?, ?)', [m.id, token, alcance]);
    const [[nuevo]] = await pool.query('SELECT * FROM compartidos WHERE id = ?', [r.insertId]);
    res.status(201).json(await paraElDueno(nuevo, m.nombre, req.idioma));
  } catch (e) {
    next(e);
  }
});

// Dejar de compartir (baja lógica): el link deja de andar al instante.
privado.delete('/compartidos/:id', async (req, res, next) => {
  try {
    const id = idValido(req.params.id);
    const c = id && (await registroDe(pool, 'compartidos', req.user.id, id));
    if (!c) throw noEncontrado('Link no encontrado');
    soloDueno(c, 'dejar de compartirla');
    await pool.query('UPDATE compartidos SET activo = 0 WHERE id = ?', [id]);
    res.json({ ok: true });
  } catch (e) {
    next(e);
  }
});

module.exports = { publico, privado };
