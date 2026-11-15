const test = require('node:test');
const assert = require('node:assert/strict');
const { esquemaVisitante, mismoHost, origenPermitido, forzarHttps } = require('../lib/seguridad');

test('lee el protocolo real del visitante desde CF-Visitor', () => {
  assert.equal(esquemaVisitante('{"scheme":"https"}'), 'https');
  assert.equal(esquemaVisitante('{"scheme":"http"}'), 'http');
  assert.equal(esquemaVisitante(undefined), null);
  assert.equal(esquemaVisitante('basura'), null);
  assert.equal(esquemaVisitante('{"scheme":"ftp"}'), null);
});

test('compara el Origin con el host que atiende el pedido', () => {
  assert.equal(mismoHost('https://mifauna.miiaia.com', 'mifauna.miiaia.com'), true);
  assert.equal(mismoHost('http://192.168.0.16:3000', '192.168.0.16:3000'), true);
  assert.equal(mismoHost('https://miiaia.com', 'mifauna.miiaia.com'), false); // otro subdominio
  assert.equal(mismoHost('https://mifauna.miiaia.com.evil.com', 'mifauna.miiaia.com'), false);
  assert.equal(mismoHost('null', 'mifauna.miiaia.com'), false);
  assert.equal(mismoHost('http://localhost:3001', 'localhost:3000'), false); // otro puerto
});

test('sólo frena pedidos que cambian datos y vienen de otro origen', () => {
  const host = 'mifauna.miiaia.com';
  assert.equal(origenPermitido('GET', 'https://otro.com', host), true);
  assert.equal(origenPermitido('POST', 'https://mifauna.miiaia.com', host), true);
  assert.equal(origenPermitido('POST', undefined, host), true); // sin Origin: protege SameSite
  assert.equal(origenPermitido('POST', 'https://miiaia.com', host), false);
  assert.equal(origenPermitido('delete', 'https://otro.com', host), false);
  assert.equal(origenPermitido('PUT', 'null', host), false);
});

// Middleware con pedidos y respuestas mínimos.
function correr(mw, cfVisitor, url = '/app.html?x=1') {
  const req = { headers: {}, originalUrl: url, get: (h) => (h.toLowerCase() === 'cf-visitor' ? cfVisitor : undefined) };
  const res = {
    cabeceras: {},
    set(k, v) { this.cabeceras[k] = v; return this; },
    redirect(codigo, destino) { this.redireccion = { codigo, destino }; },
  };
  let siguio = false;
  mw(req, res, () => { siguio = true; });
  return { req, res, siguio };
}

test('http -> https detrás de Cloudflare, siempre a nuestro dominio', () => {
  const mw = forzarHttps('https://mifauna.miiaia.com');
  const r = correr(mw, '{"scheme":"http"}', '/historial.html?id=3');
  assert.deepEqual(r.res.redireccion, { codigo: 308, destino: 'https://mifauna.miiaia.com/historial.html?id=3' });
  assert.equal(r.siguio, false);
});

test('https detrás de Cloudflare: Express lo sabe (cookie Secure) y va HSTS', () => {
  const r = correr(forzarHttps('https://mifauna.miiaia.com'), '{"scheme":"https"}');
  assert.equal(r.siguio, true);
  assert.equal(r.req.headers['x-forwarded-proto'], 'https');
  assert.match(r.res.cabeceras['Strict-Transport-Security'], /max-age=\d+/);
});

test('en local (sin Cloudflare) no cambia nada', () => {
  const r = correr(forzarHttps('http://localhost:3000'), undefined);
  assert.equal(r.siguio, true);
  assert.equal(r.res.redireccion, undefined);
  assert.equal(r.req.headers['x-forwarded-proto'], undefined);
});
