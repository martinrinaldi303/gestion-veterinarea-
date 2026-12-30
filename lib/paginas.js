// Las páginas HTML salen con los JS y CSS propios versionados: /js/comun.js?v=<hash>.
// En producción Cloudflare le dice al navegador que guarde .js y .css por 4 horas: sin la
// versión, después de un deploy la gente seguía viendo el JS viejo (por ejemplo, sin el botón
// "Configurar avisos") hasta recargar con Ctrl+F5. El HTML va con no-cache, así cada visita
// pide la página nueva, que apunta a archivos con otra versión y los baja de nuevo.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const RAIZ = path.join(__dirname, '..');
const PUBLICO = path.join(RAIZ, 'public');
const PAGINAS = {
  '/': 'index.html',
  '/index.html': 'index.html',
  '/app.html': 'app.html',
  '/historial.html': 'historial.html',
  '/privacidad.html': 'privacidad.html',
  '/ayuda.html': 'ayuda.html',
  '/compartido.html': 'compartido.html', // los links compartidos entran por /c/<token> (routes/compartir.js)
};
// Sólo los archivos propios (ruta absoluta /js/... o /css/...); los CDN y el ícono no se tocan.
const RE_RECURSO = /\b(src|href)="(\/(?:js|css)\/[\w.-]+\.(?:js|css))"/g;

function archivosVersionados() {
  const lista = [];
  for (const dir of ['js', 'css']) {
    const carpeta = path.join(PUBLICO, dir);
    for (const nombre of fs.readdirSync(carpeta).sort()) {
      const archivo = path.join(carpeta, nombre);
      if (fs.statSync(archivo).isFile()) lista.push(archivo);
    }
  }
  lista.push(path.join(RAIZ, 'services', 'fechas.js')); // se sirve como /js/fechas.js
  lista.push(path.join(RAIZ, 'services', 'idiomas.js')); // se sirve como /js/idiomas.js
  return lista;
}

// Cambia sólo cuando cambia el contenido de algún JS o CSS (no en cada reinicio).
function calcularVersion() {
  const h = crypto.createHash('sha1');
  for (const archivo of archivosVersionados()) {
    h.update(path.relative(RAIZ, archivo).replace(/\\/g, '/'));
    h.update(fs.readFileSync(archivo));
  }
  return h.digest('hex').slice(0, 10);
}

// La del proceso: se calcula una vez (los archivos sólo cambian con un deploy, que reinicia).
// /api/salud la informa y deploy/subir.sh la compara con la local para confirmar lo subido.
let versionActual = null;
function version() {
  if (!versionActual) versionActual = calcularVersion();
  return versionActual;
}

function versionar(html, v) {
  return html.replace(RE_RECURSO, (_, atributo, url) => `${atributo}="${url}?v=${v}"`);
}

function servirPaginas() {
  const v = version();
  return (req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();
    const archivo = PAGINAS[req.path];
    if (!archivo) return next();
    fs.readFile(path.join(PUBLICO, archivo), 'utf8', (err, html) => {
      if (err) return next(err);
      res.set('Cache-Control', 'no-cache');
      res.type('html').send(versionar(html, v));
    });
  };
}

module.exports = { servirPaginas, versionar, calcularVersion, version };
