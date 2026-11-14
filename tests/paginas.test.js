const test = require('node:test');
const assert = require('node:assert/strict');
const { versionar, calcularVersion } = require('../lib/paginas');

test('versiona sólo los JS y CSS propios', () => {
  const html = [
    '<link rel="icon" href="/icono.svg">',
    '<script src="https://cdn.tailwindcss.com/3.4.17"></script>',
    '<script src="/js/tw-config.js"></script>',
    '<link rel="stylesheet" href="/css/tema.css">',
    '<script src="/js/comun.js"></script>',
    '<a href="${esc(hrefGoogle)}">Google</a>',
  ].join('\n');
  const r = versionar(html, 'abc123');
  assert.match(r, /src="\/js\/tw-config\.js\?v=abc123"/);
  assert.match(r, /href="\/css\/tema\.css\?v=abc123"/);
  assert.match(r, /src="\/js\/comun\.js\?v=abc123"/);
  assert.match(r, /href="\/icono\.svg"/);
  assert.match(r, /src="https:\/\/cdn\.tailwindcss\.com\/3\.4\.17"/);
  assert.match(r, /href="\$\{esc\(hrefGoogle\)\}"/);
});

test('la versión es estable mientras no cambien los archivos', () => {
  const v = calcularVersion();
  assert.match(v, /^[0-9a-f]{10}$/);
  assert.equal(calcularVersion(), v);
});
