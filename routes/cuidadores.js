// Familia: otras cuentas que cuidan una mascota. El dueño las suma por correo; apenas esa persona
// entra con Google (con ese correo) ve la mascota, puede cargar datos y registrar dosis. No puede
// darla de baja, compartirla por link ni sumar a otros. Un cuidador puede salirse solo.
// El acceso lo resuelve la vista acceso_mascotas (db/schema.sql). Nada se borra: activo = 0.
const express = require('express');
const pool = require('../db/pool');
const config = require('../config');
const { requireAuth } = require('../middleware/auth');
const { noEncontrado, idValido, mascotaDe, registroDe, soloDueno } = require('../lib/db');
const { errorValidacion } = require('../lib/campos');
const { normalizarEmail, esEmailValido } = require('../lib/cuentas');
const { enviar } = require('../services/mailer');
const { traducir, normalizarIdioma } = require('../services/idiomas');

const MAXIMO = 10;
const router = express.Router();
router.use(requireAuth);

const escHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

async function cargarMascota(req) {
  const id = idValido(req.params.id);
  const m = id && (await mascotaDe(pool, req.user.id, id));
  if (!m) throw noEncontrado('Mascota no encontrada');
  return m;
}

// Cuidadores activos, con el nombre de la cuenta si ya entró a Mi Fauna.
async function listar(mascotaId) {
  const [r] = await pool.query(
    `SELECT c.id, c.email, c.creado_en, u.nombre, u.foto_url, (u.id IS NOT NULL) AS ya_entro
     FROM cuidadores c LEFT JOIN usuarios u ON u.email = c.email
     WHERE c.mascota_id = ? AND c.activo = 1 ORDER BY c.id`,
    [mascotaId]
  );
  return r.map((c) => ({ ...c, ya_entro: Boolean(c.ya_entro) }));
}

router.get('/mascotas/:id/cuidadores', async (req, res, next) => {
  try {
    const m = await cargarMascota(req);
    res.json({ es_dueno: Number(m.es_dueno) === 1, cuidadores: await listar(m.id) });
  } catch (e) {
    next(e);
  }
});

router.post('/mascotas/:id/cuidadores', async (req, res, next) => {
  try {
    const m = await cargarMascota(req);
    soloDueno(m, 'sumar a otras personas');
    const email = normalizarEmail(req.body && req.body.email);
    if (!esEmailValido(email)) throw errorValidacion('Escribí el correo de la cuenta de Google de esa persona.');
    if (email === normalizarEmail(req.user.email)) throw errorValidacion('Ese es tu propio correo: vos ya sos el dueño.');
    const actuales = await listar(m.id);
    if (actuales.some((c) => c.email === email)) throw errorValidacion('Esa persona ya cuida a esta mascota.');
    if (actuales.length >= MAXIMO) throw errorValidacion('Puede haber hasta {n} personas por mascota.', { n: MAXIMO });

    await pool.query(
      `INSERT INTO cuidadores (mascota_id, email) VALUES (?, ?)
       ON DUPLICATE KEY UPDATE activo = 1, creado_en = CURRENT_TIMESTAMP`,
      [m.id, email]
    );

    // Invitación por correo (si falla, la persona igual queda sumada).
    let invitacion = 'sin-correo';
    if (config.mail.configurado) {
      try {
        // En el idioma de quien la recibe si ya tiene cuenta; si no, en el de quien la suma.
        const [ya] = await pool.query('SELECT idioma FROM usuarios WHERE email = ?', [email]);
        const idioma = normalizarIdioma(ya[0] && ya[0].idioma) || req.idioma;
        const t = (s, v) => traducir(idioma, s, v);
        const quien = escHtml(req.user.nombre || req.user.email);
        await enviar({
          to: email,
          subject: t('{quien} te sumó para cuidar a {mascota} en Mi Fauna', { quien: req.user.nombre || t('Alguien'), mascota: m.nombre }),
          html: `<div style="font-family:Inter,Segoe UI,Arial,sans-serif;max-width:600px;margin:auto;background:#f0fcf8;padding:24px">
            <div style="background:#ffffff;border-radius:12px;padding:24px">
              <p style="margin:0;color:#006b54;font-size:12px;font-weight:700;letter-spacing:.06em;text-transform:uppercase">Mi Fauna</p>
              <h1 style="font-size:20px;margin:12px 0">${t('{quien} te sumó para cuidar a {mascota}', { quien, mascota: escHtml(m.nombre) })}</h1>
              <p style="color:#3e4944;font-size:14px;line-height:1.6">${t('Vas a poder ver su ficha, su medicación y sus vacunas, y registrar las dosis que le des. Así nadie se la da dos veces.')}</p>
              <p style="color:#3e4944;font-size:14px;line-height:1.6">${t('También te vamos a avisar por correo cuando le toque una dosis. Lo podés cambiar o apagar en Recordatorios &gt; Configurar avisos.')}</p>
              <p style="color:#3e4944;font-size:14px;line-height:1.6">${t('Entrá con tu cuenta de Google de este correo ({correo}):', { correo: escHtml(email) })}</p>
              <p><a href="${config.baseUrl}/" style="display:inline-block;background:#006b54;color:#fff;text-decoration:none;padding:10px 18px;border-radius:8px;font-weight:600">${t('Abrir Mi Fauna')}</a></p>
            </div>
          </div>`,
        });
        invitacion = 'enviada';
      } catch (err) {
        console.error(`[cuidadores] No se pudo mandar la invitación a ${email}: ${err.message}`);
        invitacion = 'fallo';
      }
    }
    res.status(201).json({ cuidadores: await listar(m.id), invitacion });
  } catch (e) {
    next(e);
  }
});

// Quitar a un cuidador: lo hace el dueño, o el propio cuidador para salirse.
router.delete('/cuidadores/:id', async (req, res, next) => {
  try {
    const id = idValido(req.params.id);
    const c = id && (await registroDe(pool, 'cuidadores', req.user.id, id));
    if (!c || !c.activo) throw noEncontrado('No encontrado');
    const esElMismo = normalizarEmail(c.email) === normalizarEmail(req.user.email);
    if (!esElMismo) soloDueno(c, 'quitar a otras personas');
    await pool.query('UPDATE cuidadores SET activo = 0 WHERE id = ?', [id]);
    res.json({ ok: true, salio: esElMismo });
  } catch (e) {
    next(e);
  }
});

module.exports = router;
