'use strict';
const test = require('node:test'), assert = require('node:assert');
const { criar, criarApi, porta } = require('./pagamento');
function banco(ini) {
  const D = structuredClone(ini); const mg = (a, b) => { for (const k in b) { if (b[k] && typeof b[k] === 'object' && !Array.isArray(b[k])) a[k] = mg(a[k] || {}, b[k]); else a[k] = b[k]; } return a; };
  const snap = p => ({ id: p.split('/').pop(), exists: !!D[p], data: () => D[p] && structuredClone(D[p]) });
  const set = (p, v, o) => { D[p] = o?.merge ? mg(D[p] || {}, structuredClone(v)) : structuredClone(v); };
  const doc = p => ({ p, get: async () => snap(p), set: async (v, o) => set(p, v, o) });
  return { D, doc, collection: c => ({ where: (k, _, v) => ({ limit: () => ({ get: async () => ({ docs: Object.keys(D).filter(p => p.startsWith(c + '/') && D[p][k] === v).map(snap) }) }) }) }),
    runTransaction: async f => { const w = []; const r = await f({ get: async x => { assert(!w.length); return snap(x.p); }, set: (x, v, o) => w.push([x.p, v, o]) }); w.forEach(a => set(...a)); return r; } };
}
const quando = () => new Date('2026-12-23T18:00:00-03:00');
const ini = { 'aulas/h1': { mod: 'hyrox', dias: [3, 5], hora: '18:30', fim: '19:20', vagas: 2 }, 'aulas/h0': { mod: 'hyrox', dias: [3, 5], hora: '05:20', vagas: 28 }, 'aulas/c1': { mod: 'cross', dias: [3], hora: '19:30', vagas: 28 } };
const P = { nome: 'Joao Teste', tel: '(27) 99999-0000', ok: true };
function monta(pagos = new Set(['tx-1'])) {
  const db = banco(ini), ped = [], api = { link: async c => (ped.push(c), 'https://checkout.infinitepay.io/x'), pago: async (o, t) => pagos.has(t) ? { metodo: 'pix' } : null };
  return { db, ped, pg: criar({ db, api, aviso: 'https://x/?a=aviso', agora: quando }) };
}
test('caminho completo: paga, marca, entra na agenda e no financeiro', async () => {
  const { db, ped, pg } = monta(), { id, url } = await pg.novo({ ...P, valor: 1, price: 1 });
  assert.equal(ped[0].items[0].price, 2000); assert.match(url, /infinitepay/);
  await assert.rejects(pg.agendar({ ...P, id, data: '2026-12-23', aula: 'h1' }), /ainda não foi confirmado/);
  assert.equal((await pg.conferir({ order_nsu: id, transaction_nsu: 'tx-falso', slug: 'abcd' })).st, 'aguardando');
  assert.equal((await pg.conferir({ order_nsu: id, transaction_nsu: 'tx-1', invoice_slug: 'abcd' })).st, 'pago');
  await pg.conferir({ order_nsu: id, transaction_nsu: 'tx-1', slug: 'abcd' });
  const v = Object.values(db.D['vendas/2026-12'].lista); assert.equal(v.length, 1); assert.equal(v[0].valor, 20);
  assert.equal(Object.keys(db.D).filter(k => k.startsWith('leads/')).length, 1);
  await assert.rejects(pg.agendar({ ...P, id, data: '2026-12-23', aula: 'h0' }), /disponível/);
  await assert.rejects(pg.agendar({ ...P, id, data: '2026-12-23', aula: 'c1' }), /disponível/);
  await assert.rejects(pg.agendar({ ...P, id, data: '2026-12-24', aula: 'h1' }), /disponível/);
  await assert.rejects(pg.agendar({ ...P, id, data: '2027-01-08', aula: 'h1' }), /próximos 7/);
  assert.deepEqual(await pg.agendar({ ...P, id, data: '2026-12-23', aula: 'h1' }), { ok: true, data: '2026-12-23', hora: '18:30' });
  await pg.agendar({ ...P, id, data: '2026-12-25', aula: 'h1' });
  assert.equal(db.D['agenda/2026-12-25'], undefined);
  const g = Object.values(db.D['agenda/2026-12-23'].lista); assert.equal(g.length, 1); assert.equal(g[0].pago, true); assert.equal(g[0].exp, true);
});
test('o mesmo pagamento nao serve para dois pedidos', async () => {
  const { pg } = monta(), a = await pg.novo(P), b = await pg.novo(P);
  await pg.conferir({ order_nsu: a.id, transaction_nsu: 'tx-1', slug: 'abcd' });
  await assert.rejects(pg.conferir({ order_nsu: b.id, transaction_nsu: 'tx-1', slug: 'abcd' }), /já foi usado/);
});
test('turma cheia, dados ruins e valor menor', async () => {
  const { db, pg } = monta(); db.D['agenda/2026-12-23'] = { lista: { a: { aula: 'h1' }, b: { aula: 'h1' } } };
  const { id } = await pg.novo(P); await pg.conferir({ order_nsu: id, transaction_nsu: 'tx-1', slug: 'abcd' });
  await assert.rejects(pg.agendar({ ...P, id, data: '2026-12-23', aula: 'h1' }), /lotar/);
  await assert.rejects(pg.novo({ nome: 'Joao', tel: '27999990000', ok: true }), /completo/); await assert.rejects(pg.novo({ ...P, ok: false }), /autorização/);
  await assert.rejects(pg.estado('../clientes/x'), /inválido/);
  const api = amount => criarApi('tag', async () => ({ ok: true, status: 200, json: async () => ({ success: true, paid: true, amount, capture_method: 'pix' }) }));
  assert.equal(await api(100).pago('o', 't', 's'), null); assert.ok(await api(2000).pago('o', 't', 's'));
  const l = url => criarApi('tag', async () => ({ ok: true, status: 200, json: async () => ({ url }) })).link({});
  await assert.rejects(l('https://infinitepay.io.golpe.com/x')); await assert.rejects(l(undefined)); assert.ok(await l('https://checkout.infinitepay.com.br/x'));
});
test('porta desligada avisa a pagina', async () => {
  const r = {}, resp = { set() {}, status(s) { r.s = s; return this; }, json(j) { r.j = j; }, end() {} };
  await porta(null)({ method: 'GET', query: {} }, resp); assert.deepEqual(r, { s: 200, j: { ligado: false, valor: 20, mensal: false } });
});
