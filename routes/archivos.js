const express = require('express');
const pool = require('../db/pool');
const { requireAuth } = require('../middleware/auth');
const { noEncontrado, idValido, mascotaDe, registroDe } = require('../lib/db');
const {
  subirImagen,
  subirCarnet,
  verificarFirma,
  rutaArchivo,
  borrarArchivo,
  errorSubida,
} = require('../services/subidas');

const router = express.Router();
router.use(requireAuth);

// Verifica que la mascota sea del usuario ANTES de recibir el archivo.
async function cargarMascota(req, res, next) {
  try {
    const id = idValido(req.params.id);
    const m = id && (await mascotaDe(pool, req.user.id, id));
    if (!m) throw noEncontrado('Mascota no encontrada');
    req.mascota = m;
    next();
  } catch (e) {
    next(e);
  }
}

function enviarArchivo(res, next, nombre, encabezados = {}) {
  res.sendFile(
    rutaArchivo(nombre),
    {
      headers: {
        'Cache-Control': 'private, max-age=604800',
        'X-Content-Type-Options': 'nosniff',
        ...encabezados,
      },
    },
    (err) => {
      if (err && !res.headersSent) next(err.code === 'ENOENT' ? noEncontrado('Archivo no encontrado') : err);
    }
  );
}

// ---- Foto de la mascota ----
router.post('/mascotas/:id/foto', cargarMascota, subirImagen, async (req, res, next) => {
  try {
    if (!req.file) throw errorSubida('No se recibió ninguna imagen.');
    await verificarFirma(req.file);
    await pool.query('UPDATE mascotas SET foto = ? WHERE id = ?', [req.file.filename, req.mascota.id]);
    borrarArchivo(req.mascota.foto); // la anterior ya no la usa nadie
    res.json({ foto_url: `/api/mascotas/${req.mascota.id}/foto?v=${req.file.filename.slice(0, 8)}` });
  } catch (e) {
    if (req.file) borrarArchivo(req.file.filename);
    next(e);
  }
});

router.get('/mascotas/:id/foto', cargarMascota, (req, res, next) => {
  if (!req.mascota.foto) return next(noEncontrado('La mascota no tiene foto'));
  return enviarArchivo(res, next, req.mascota.foto);
});

router.delete('/mascotas/:id/foto', cargarMascota, async (req, res, next) => {
  try {
    await pool.query('UPDATE mascotas SET foto = NULL WHERE id = ?', [req.mascota.id]);
    borrarArchivo(req.mascota.foto);
    res.json({ ok: true });
  } catch (e) {
    next(e);
  }
});

// ---- Carnet de vacunación (imagen o PDF) ----
router.post('/mascotas/:id/carnets', cargarMascota, subirCarnet, async (req, res, next) => {
  try {
    if (!req.file) throw errorSubida('No se recibió ningún archivo.');
    await verificarFirma(req.file);
    const [r] = await pool.query(
      `INSERT INTO carnets (mascota_id, archivo, nombre_original, mime, tamano)
       VALUES (?, ?, ?, ?, ?)`,
      [
        req.mascota.id,
        req.file.filename,
        (req.file.originalname || 'carnet').slice(0, 255),
        req.file.mimetype,
        req.file.size,
      ]
    );
    res.status(201).json({ id: r.insertId, url: `/api/carnets/${r.insertId}/archivo` });
  } catch (e) {
    if (req.file) borrarArchivo(req.file.filename);
    next(e);
  }
});

router.get('/carnets/:id/archivo', async (req, res, next) => {
  try {
    const id = idValido(req.params.id);
    const c = id && (await registroDe(pool, 'carnets', req.user.id, id));
    if (!c || !c.activo) throw noEncontrado('Carnet no encontrado');
    const nombre = encodeURIComponent(c.nombre_original || 'carnet');
    enviarArchivo(res, next, c.archivo, {
      'Content-Disposition': `inline; filename*=UTF-8''${nombre}`,
    });
  } catch (e) {
    next(e);
  }
});

// Baja lógica: el archivo se conserva (nada se borra).
router.delete('/carnets/:id', async (req, res, next) => {
  try {
    const id = idValido(req.params.id);
    const c = id && (await registroDe(pool, 'carnets', req.user.id, id));
    if (!c) throw noEncontrado('Carnet no encontrado');
    await pool.query('UPDATE carnets SET activo = 0 WHERE id = ?', [id]);
    res.json({ ok: true });
  } catch (e) {
    next(e);
  }
});

module.exports = router;
