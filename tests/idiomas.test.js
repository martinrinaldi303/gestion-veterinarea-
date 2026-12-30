const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { EN, traducir, normalizarIdioma, desdeAcceptLanguage, fechaCorta, fechaLarga } = require('../services/idiomas');
const { textoError } = require('../lib/idioma');
const { errorValidacion, procesarLista } = require('../lib/campos');

const RAIZ = path.join(__dirname, '..');

// Los archivos con textos para la persona: el front (public/js, sin las copias de terceros) y el servidor.
function archivosConTextos() {
  const lista = [path.join(RAIZ, 'server.js')];
  for (const dir of ['public/js', 'services', 'routes', 'lib', 'middleware']) {
    for (const f of fs.readdirSync(path.join(RAIZ, dir))) {
      if (!f.endsWith('.js') || f.startsWith('tailwind') || f === 'tw-config.js' || f === 'idiomas.js') continue;
      lista.push(path.join(RAIZ, dir, f));
    }
  }
  return lista;
}

// Las claves que el código manda a traducir: t('...'), plural(n, '...', '...') y los mensajes de error.
function clavesDelCodigo() {
  const lit = String.raw`'((?:[^'\\]|\\.)*)'`;
  const patrones = [
    new RegExp(String.raw`(?:^|[^\w$.])(?:t|req\.t|ctx\.t|errorValidacion|errorSubida|noEncontrado)\(\s*` + lit, 'g'),
    new RegExp(String.raw`\btraducir\([^,()]+,\s*` + lit, 'g'),
    new RegExp(String.raw`\bsoloDueno\([^,()]+,\s*` + lit, 'g'),
  ];
  const plural = new RegExp(String.raw`\b(?:plural|p)\([^,]+,\s*` + lit + String.raw`\s*,\s*` + lit, 'g');
  const claves = new Map(); // clave -> archivo
  for (const archivo of archivosConTextos()) {
    const src = fs.readFileSync(archivo, 'utf8');
    const agregar = (k) => claves.set(k.replace(/\\'/g, "'"), path.relative(RAIZ, archivo));
    let m;
    for (const re of patrones) while ((m = re.exec(src))) agregar(m[1]);
    while ((m = plural.exec(src))) {
      agregar(m[1]);
      agregar(m[2]);
    }
  }
  return claves;
}

// Los textos fijos del HTML que traduce Idiomas.traducirPagina: el contenido de cada elemento con
// data-t (con los espacios normalizados, igual que en el navegador), los atributos de data-t-attr,
// el <title data-t-titulo> y los t('...') de los scripts de la página.
function clavesDeLasPaginas() {
  const claves = new Map();
  const dir = path.join(RAIZ, 'public');
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.html'))) {
    const html = fs.readFileSync(path.join(dir, f), 'utf8');
    const agregar = (k) => claves.set(k.replace(/\s+/g, ' ').trim(), f);
    const apertura = /<(\w+)\b[^>]*\sdata-t(?=[\s>])[^>]*>/g;
    let m;
    while ((m = apertura.exec(html))) {
      const tag = m[1];
      let i = apertura.lastIndex;
      let nivel = 1;
      while (nivel > 0) {
        const abre = html.slice(i).search(new RegExp(`<${tag}[\\s>]`));
        const cierra = html.indexOf(`</${tag}>`, i);
        if (abre !== -1 && i + abre < cierra) {
          nivel++;
          i += abre + 1;
        } else {
          nivel--;
          if (nivel === 0) agregar(html.slice(apertura.lastIndex, cierra));
          i = cierra + tag.length + 3;
        }
      }
    }
    for (const etiqueta of html.matchAll(/<[^>]*\sdata-t-attr="([^"]+)"[^>]*>/g)) {
      for (const a of etiqueta[1].split(',')) {
        const valor = etiqueta[0].match(new RegExp(`\\s${a.trim()}="([^"]*)"`));
        if (valor) agregar(valor[1]);
      }
    }
    const titulo = html.match(/<title data-t-titulo>([^<]*)<\/title>/);
    if (titulo) agregar(titulo[1]);
    for (const s of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) {
      for (const k of s[1].matchAll(/(?:^|[^\w$.])t\(\s*'((?:[^'\\]|\\.)*)'/g)) agregar(k[1].replace(/\\'/g, "'"));
    }
  }
  return claves;
}

const marcas = (s) => [...String(s).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
const sinIngles = (claves) =>
  [...claves].filter(([k]) => !Object.prototype.hasOwnProperty.call(EN, k)).map(([k, a]) => `${a}: ${k}`);

test('todo texto que el código manda a traducir tiene su versión en inglés', () => {
  assert.deepEqual(sinIngles(clavesDelCodigo()), []);
});

test('los textos fijos de las páginas (data-t, data-t-attr, título) tienen su versión en inglés', () => {
  assert.deepEqual(sinIngles(clavesDeLasPaginas()), []);
});

test('cada traducción conserva los mismos {valores} que el texto en español', () => {
  const distintos = Object.entries(EN).filter(([es, en]) => marcas(es).join() !== marcas(en).join());
  assert.deepEqual(distintos, []);
});

test('ninguna traducción está vacía ni tiene emojis', () => {
  const emoji = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
  const mal = Object.entries(EN).filter(([, en]) => !String(en).trim() || emoji.test(en));
  assert.deepEqual(mal, []);
});

test('traducir: el español es la clave, completa los {valores} y lo que no está queda igual', () => {
  assert.equal(traducir('es', 'Mascota no encontrada'), 'Mascota no encontrada');
  assert.equal(traducir('en', 'Mascota no encontrada'), 'Pet not found');
  assert.equal(traducir('en', 'Esperá {n} segundos para mandar otra prueba.', { n: 30 }), 'Wait 30 seconds to send another test.');
  assert.equal(traducir('en', 'Un texto que no está'), 'Un texto que no está');
  // un valor con llaves no se vuelve a reemplazar
  assert.equal(traducir('es', 'Hola {nombre},', { nombre: '{n}' }), 'Hola {n},');
});

test('elegir idioma: normalizar y Accept-Language', () => {
  assert.equal(normalizarIdioma('en-US'), 'en');
  assert.equal(normalizarIdioma('ES'), 'es');
  assert.equal(normalizarIdioma('fr'), null);
  assert.equal(normalizarIdioma(undefined), null);
  assert.equal(desdeAcceptLanguage('en-GB,en;q=0.9'), 'en');
  assert.equal(desdeAcceptLanguage('es-AR,es;q=0.9,en;q=0.8'), 'es');
  // una PC en inglés que también tiene español: español (el inglés es para quien no lee español)
  assert.equal(desdeAcceptLanguage('en-US,en;q=0.9,es-419;q=0.8'), 'es');
  assert.equal(desdeAcceptLanguage('fr-FR,en;q=0.5'), 'en');
  assert.equal(desdeAcceptLanguage('fr-FR'), 'es');
  assert.equal(desdeAcceptLanguage(undefined), 'es');
});

test('fechas en texto sin correrse de día', () => {
  assert.equal(fechaCorta('es', '2026-11-15'), '15/11/2026');
  assert.equal(fechaCorta('en', '2026-11-15'), '15 Nov 2026');
  assert.equal(fechaLarga('es', '2026-11-15'), 'domingo 15 de noviembre');
  assert.equal(fechaLarga('en', '2026-11-15'), 'Sunday, November 15');
});

test('los errores de validación salen en el idioma del pedido, con el rótulo de la lista', () => {
  const e = errorValidacion('Falta completar: {campo}.', { campo: 'Última aplicación' });
  assert.equal(e.message, 'Falta completar: Última aplicación.');
  assert.equal(textoError('en', e), 'Missing: Last dose.');
  let error;
  try {
    procesarLista([{}], 'Enfermedad', (item, rotulo) =>
      procesarLista([{}], `${rotulo}, medicación`, () => {
        throw errorValidacion('{campo}: valor no permitido.', { campo: 'Tipo' });
      })
    );
  } catch (err) {
    error = err;
  }
  assert.equal(error.message, 'Enfermedad 1, medicación 1: Tipo: valor no permitido.');
  assert.equal(textoError('en', error), 'Condition 1, medication 1: Type: value not allowed.');
  assert.equal(textoError('es', error), error.message);
});
