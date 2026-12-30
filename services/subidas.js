const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');
const { traducir } = require('./idiomas');
const config = require('../config');

fs.mkdirSync(config.uploads.dir, { recursive: true });

// La extensión sale del tipo aceptado, nunca del nombre que manda el usuario.
const EXTENSION = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'application/pdf': '.pdf',
};

// Firmas binarias: el mimetype lo declara el navegador, así que se verifica el contenido real.
const FIRMAS = {
  'image/jpeg': (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  'image/png': (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  'image/gif': (b) => b.subarray(0, 4).toString('ascii') === 'GIF8',
  'image/webp': (b) =>
    b.subarray(0, 4).toString('ascii') === 'RIFF' && b.subarray(8, 12).toString('ascii') === 'WEBP',
  'application/pdf': (b) => b.subarray(0, 5).toString('ascii') === '%PDF-',
};

function errorSubida(mensaje, vars) {
  const e = new Error(traducir('es', mensaje, vars));
  e.status = 400;
  e.plantilla = mensaje; // lib/idioma.js lo traduce al idioma del pedido
  e.vars = vars;
  return e;
}

function crearSubida(tipos, descripcion) {
  return multer({
    storage: multer.diskStorage({
      destination: (req, file, cb) => cb(null, config.uploads.dir),
      filename: (req, file, cb) => cb(null, crypto.randomUUID() + EXTENSION[file.mimetype]),
    }),
    defParamCharset: 'utf8', // nombres con acentos
    limits: { fileSize: config.uploads.maxMb * 1024 * 1024, files: 1, fields: 5 },
    fileFilter: (req, file, cb) => {
      if (tipos.includes(file.mimetype)) return cb(null, true);
      return cb(errorSubida('Formato no permitido. Usá {formatos}.', { formatos: descripcion }));
    },
  }).single('archivo');
}

const subirImagen = crearSubida(
  ['image/jpeg', 'image/png', 'image/webp', 'image/gif'],
  'JPG, PNG, WEBP o GIF'
);
const subirCarnet = crearSubida(
  ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'],
  'JPG, PNG, WEBP o PDF'
);

async function verificarFirma(file) {
  const fh = await fs.promises.open(file.path, 'r');
  try {
    const buf = Buffer.alloc(12);
    await fh.read(buf, 0, 12, 0);
    const coincide = FIRMAS[file.mimetype] && FIRMAS[file.mimetype](buf);
    if (!coincide) throw errorSubida('El contenido del archivo no coincide con su formato.');
  } finally {
    await fh.close();
  }
}

// basename evita que un nombre guardado salga de la carpeta de uploads.
function rutaArchivo(nombre) {
  return path.join(config.uploads.dir, path.basename(String(nombre)));
}

function borrarArchivo(nombre) {
  if (nombre) fs.unlink(rutaArchivo(nombre), () => {});
}

// Manda un archivo de uploads/ (foto o carnet). Quien llama ya verificó que se puede ver.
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
      if (!err || res.headersSent) return;
      if (err.code === 'ENOENT') {
        const e = new Error('Archivo no encontrado');
        e.status = 404;
        return next(e);
      }
      next(err);
    }
  );
}

module.exports = { subirImagen, subirCarnet, verificarFirma, rutaArchivo, borrarArchivo, errorSubida, enviarArchivo };
