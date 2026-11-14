const multer = require('multer');
const config = require('../config');
const { esErrorDeConexion, explicarError } = require('../db/errores');

// Manejador central de errores. Nunca vuelca el stack al cliente.
// - Base caída        -> 503 con explicación (una sola línea en consola)
// - Archivo inválido  -> 400
// - Validación (e.status < 500) -> ese status con su mensaje
// - Resto             -> 500 genérico (stack sólo en consola)
// eslint-disable-next-line no-unused-vars
module.exports = function manejarErrores(err, req, res, next) {
  if (res.headersSent) return next(err);

  if (esErrorDeConexion(err)) {
    console.error(`[db] Sin conexión (${err.code}): ${explicarError(err)}`);
    return res.status(503).json({
      error: 'No hay conexión con la base de datos.',
      detalle: explicarError(err),
      codigo: err.code,
    });
  }

  if (err instanceof multer.MulterError) {
    const msg =
      err.code === 'LIMIT_FILE_SIZE'
        ? `El archivo supera el máximo de ${config.uploads.maxMb} MB.`
        : 'No se pudo subir el archivo.';
    return res.status(400).json({ error: msg });
  }

  if (err.status && err.status < 500) {
    return res.status(err.status).json({ error: err.message });
  }

  console.error(err);
  return res.status(500).json({ error: 'Error interno del servidor.' });
};
