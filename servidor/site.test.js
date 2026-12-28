'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), zlib = require('zlib');
const { porta } = require('./site');
const vai = async (path, resposta, { method = 'GET', enc = '' } = {}) => {
  const z = { h: {}, url: null }, resp = { set(k, v) { z.h[k] = v; }, status(s) { z.s = s; return this; }, send(b) { z.b = b; }, end() {}, redirect(s, u) { z.s = s; z.para = u; } };
  await porta(async u => { z.url = u; return resposta; }, () => {})({ method, path, get: () => enc }, resp); return z;
};
const html = () => new Response('<h1>oi</h1>', { headers: { 'content-type': 'text/html' } });
test('a raiz é a página de links e as públicas passam', async () => {
  assert.equal((await vai('/', html())).url, 'https://thiagoduque84.github.io/3rexfit/links/');
  for (const p of ['/agendar/', '/aluno/icons/icon-192.png', '/planos/', '/favicon-192.png', '/links/f/logo.png']) assert.equal((await vai(p, html())).s, 200, p);
});
test('sistema da equipe, código e caminhos estranhos não passam', async () => {
  for (const p of ['/index.html', '/sistema/servidor/index.js', '/sistema/index.html', '/sistema//golpe.com/', '/servidor/index.js', '/aluno/../servidor/x.js', '//golpe.com/', '/aluno//x']) { const z = await vai(p, html()); assert.equal(z.s, 404, p); assert.equal(z.url, null); }
  assert.equal((await vai('/', html(), { method: 'POST' })).s, 405);
});
test('redirecionamento não mostra o endereço do GitHub', async () => {
  const ir = l => new Response(null, { status: 301, headers: { location: l } });
  assert.equal((await vai('/aluno', ir('https://thiagoduque84.github.io/3rexfit/aluno/'))).para, '/aluno/');
  assert.equal((await vai('/aluno', ir('https://golpe.com/3rexfit/aluno/'))).s, 404);
});
test('comprime texto e avisa 404', async () => {
  const z = await vai('/', html(), { enc: 'gzip, br' }); assert.equal(zlib.gunzipSync(z.b).toString(), '<h1>oi</h1>');
  assert.equal((await vai('/planos/', new Response('', { status: 404 }))).s, 404);
});
test('telas da equipe abrem no endereço novo', async () => {
  const G = 'https://thiagoduque84.github.io/3rexfit';
  for (const [p, u] of [['/sistema/', '/index.html'], ['/sistema/favicon-32.png', '/favicon-32.png'], ['/sistema/face/face-api.js', '/face/face-api.js'], ['/pro/', '/pro/'], ['/tv/', '/tv/']]) { const z = await vai(p, html()); assert.equal(z.s, 200, p); assert.equal(z.url, G + u); }
  assert.equal((await vai('/sistema', html())).para, '/sistema/'); assert.equal((await vai('/sistema/planos/', html())).para, '/planos/');
});
