// Idioma de cada pedido (services/idiomas.js tiene los textos). Se decide en este orden:
//   1. X-Idioma: lo manda api() del front en cada pedido (el idioma de esa pestaña).
//   2. La cookie `idioma`: la pone el front al cargar (sirve para las páginas y los redirects).
//   3. usuarios.idioma: el que eligió en su cuenta (también lo usan los correos y los avisos).
//   4. Accept-Language del navegador; si no es inglés, español.
// req.idioma se calcula al pedirlo (después de passport ya hay req.user) y req.t traduce.
const { normalizarIdioma, desdeAcceptLanguage, traducir } = require('../services/idiomas');

function leerCookie(req, nombre) {
  const m = String(req.headers.cookie || '').match(new RegExp(`(?:^|;\\s*)${nombre}=([^;]*)`));
  return m ? m[1] : null;
}

function idiomaDe(req) {
  return (
    normalizarIdioma(req.get('X-Idioma')) ||
    normalizarIdioma(leerCookie(req, 'idioma')) ||
    (req.user && normalizarIdioma(req.user.idioma)) ||
    desdeAcceptLanguage(req.get('Accept-Language'))
  );
}

function idioma(req, res, next) {
  Object.defineProperty(req, 'idioma', { get: () => idiomaDe(req), configurable: true });
  req.t = (texto, vars) => traducir(req.idioma, texto, vars);
  next();
}

// Mensaje de un error de validación (lib/campos.js), 404 o 403 en el idioma del pedido: la
// plantilla con sus valores (los que son texto también se traducen, como el nombre de un campo)
// y el rótulo de la lista, "Enfermedad 1, medicación 2" -> "Condition 1, medication 2".
function textoError(idiomaPedido, e) {
  const vars = {};
  for (const [k, v] of Object.entries(e.vars || {})) vars[k] = typeof v === 'string' ? traducir(idiomaPedido, v) : v;
  const texto = traducir(idiomaPedido, e.plantilla || e.message, vars);
  if (!e.rotulo) return texto;
  const rotulo = e.rotulo
    .split(', ')
    .map((p) => p.replace(/^(.*?) (\d+)$/, (m, palabra, n) => `${traducir(idiomaPedido, palabra)} ${n}`))
    .join(', ');
  return `${rotulo}: ${texto}`;
}

module.exports = { idioma, idiomaDe, textoError };
