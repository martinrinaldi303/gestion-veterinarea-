// Defensas de HTTP comunes a toda la app. Las funciones de decisión son puras y están testeadas
// en tests/seguridad.test.js; los middlewares se montan en server.js antes que todo lo demás.
//
// - forzarHttps: en producción Cloudflare (SSL "Flexible") le habla a nginx por http, así que el
//   protocolo real del visitante llega en la cabecera CF-Visitor. Si entró por http se lo manda a
//   https; si entró por https se lo avisa a Express (X-Forwarded-Proto), para que la cookie de
//   sesión salga con Secure (nunca viaja sin cifrar), y se agrega HSTS (el navegador recuerda ir
//   siempre por https). En local no hay CF-Visitor: no cambia nada.
// - cabeceras: nadie puede meter la app en un iframe (clickjacking), el navegador no "adivina"
//   tipos de archivo y el referer no lleva rutas internas a otros sitios.
// - mismoOrigen: un POST/PUT/DELETE de otro origen se rechaza. La cookie SameSite=Lax ya frena a
//   sitios ajenos, pero no a otros subdominios de miiaia.com (cuentan como el mismo "sitio").

const METODOS_SEGUROS = new Set(['GET', 'HEAD', 'OPTIONS']);

// 'https' | 'http' | null, a partir de CF-Visitor ({"scheme":"https"}).
function esquemaVisitante(cfVisitor) {
  if (!cfVisitor) return null;
  try {
    const s = JSON.parse(cfVisitor).scheme;
    return s === 'https' || s === 'http' ? s : null;
  } catch {
    return null;
  }
}

// El Origin del pedido apunta al mismo host que atiende el pedido (con puerto).
function mismoHost(origin, host) {
  if (!origin || !host) return false;
  try {
    return new URL(origin).host.toLowerCase() === String(host).toLowerCase();
  } catch {
    return false;
  }
}

// Sin Origin (herramientas, navegadores viejos) se deja pasar: ahí protege la cookie SameSite.
function origenPermitido(metodo, origin, host) {
  if (METODOS_SEGUROS.has(String(metodo).toUpperCase())) return true;
  if (!origin) return true;
  return mismoHost(origin, host);
}

function forzarHttps(baseUrl) {
  const destino = new URL(baseUrl);
  const enHttps = destino.protocol === 'https:';
  return (req, res, next) => {
    const esquema = esquemaVisitante(req.get('cf-visitor'));
    if (esquema === 'https') {
      req.headers['x-forwarded-proto'] = 'https';
      res.set('Strict-Transport-Security', 'max-age=31536000');
    } else if (esquema === 'http' && enHttps) {
      // 308 conserva el método; el destino es siempre nuestro dominio (BASE_URL), nunca el Host.
      return res.redirect(308, destino.origin + req.originalUrl);
    }
    return next();
  };
}

const CABECERAS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Content-Security-Policy': "frame-ancestors 'none'; base-uri 'self'; object-src 'none'",
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()',
};

function cabeceras(req, res, next) {
  res.set(CABECERAS);
  next();
}

function mismoOrigen(req, res, next) {
  if (origenPermitido(req.method, req.get('origin'), req.get('host'))) return next();
  return res.status(403).json({ error: req.t ? req.t('Pedido rechazado: viene de otro sitio.') : 'Pedido rechazado: viene de otro sitio.' });
}

module.exports = { esquemaVisitante, mismoHost, origenPermitido, forzarHttps, cabeceras, mismoOrigen, CABECERAS };
