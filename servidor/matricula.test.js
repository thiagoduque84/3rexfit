'use strict';
const test = require('node:test'), assert = require('node:assert');
const { criar } = require('./matricula'), pag = require('./pagamento');
function banco(ini) {
  const D = structuredClone(ini); const mg = (a, b) => { for (const k in b) a[k] = b[k] && typeof b[k] === 'object' && !Array.isArray(b[k]) ? mg(a[k] || {}, b[k]) : b[k]; return a; };
  const semU = o => { if (o && typeof o === 'object') for (const k in o) { assert.notEqual(o[k], undefined, 'campo vazio: ' + k); semU(o[k]); } };
  const snap = p => ({ id: p.split('/').pop(), exists: !!D[p], data: () => D[p] && structuredClone(D[p]) }), set = (p, v, o) => { semU(v); D[p] = o?.merge ? mg(D[p] || {}, structuredClone(v)) : structuredClone(v); };
  return { D, doc: p => ({ p, get: async () => snap(p), set: async (v, o) => set(p, v, o) }), collection: c => ({ where: (k, _, v) => ({ limit: () => ({ get: async () => ({ docs: Object.keys(D).filter(p => p.startsWith(c + '/') && D[p][k] === v).map(snap) }) }) }) }),
    runTransaction: async f => { const w = []; const r = await f({ get: async x => { assert(!w.length); return snap(x.p); }, set: (x, v, o) => w.push([x.p, v, o]) }); w.forEach(a => set(...a)); return r; } };
}
const ini = { 'planos/p1': { nome: 'Cross 3x', valor: 189.9, periodo: 'Mensal' }, 'planos/zero': { nome: 'BOLSA', valor: 0 }, 'clientes/a': { nome: 'JOANA LIMA', cpf: '52998224725', telefone: '27999990000' },
  'clientes/b': { nome: 'BIA', contratos: { k: { planoId: 'p1', plano: 'Cross 3x', inicio: '2026-12-01', fim: '2027-01-01' } } }, 'leads/l1': { nome: 'Joana', tel: '27999990000' }, 'automacoes/v': { gat: 'venda', on: true, tit: 'Oi {nome}', txt: '{plano} até {vencimento}' } };
function monta() {
  const db = banco(ini), ped = [], pagos = [], api = { link: async c => (ped.push(c), 'https://checkout.infinitepay.io/' + ped.length), pago: async (o, t, s, v) => (pagos.push(v), t.startsWith('tx') ? { metodo: 'pix' } : null) }, dep = { db, api, aviso: 'https://x/?a=aviso', agora: () => new Date('2026-12-25T10:00:00-03:00') };
  return { db, ped, pagos, mt: criar(dep), pg: pag.criar(dep) };
}
const J = { cid: 'a', planoId: 'p1', conv: 'c1' }, paga = (x, tx = 'tx-1') => ({ order_nsu: x.id, transaction_nsu: tx, invoice_slug: 'abcd' });
test('contrato e venda so nascem com o pagamento confirmado, uma vez', async () => {
  const { db, ped, pagos, mt } = monta(), x = await mt.cobrar(J); assert.equal(ped[0].items[0].price, 18990); assert.equal(ped[0].customer.phone_number, '+5527999990000'); assert.equal((await mt.cobrar(J)).url, x.url); assert.equal(ped.length, 1);
  assert.equal((await mt.conferir(paga(x, 'falso'))).st, 'aguardando'); assert.equal(db.D['clientes/a'].contratos, undefined); assert(!db.D['vendas/2026-12']);
  assert.deepEqual(await mt.conferir(paga(x)), { st: 'pago', fim: '2027-01-25', plano: 'Cross 3x' }); await mt.conferir(paga(x)); assert(pagos.every(v => v === 189.9));
  const k = db.D['clientes/a'].contratos; assert.deepEqual(Object.keys(k), [x.id]); assert.deepEqual([k[x.id].inicio, k[x.id].fim, k[x.id].valor], ['2026-12-25', '2027-01-25', 189.9]);
  const v = Object.values(db.D['vendas/2026-12'].lista); assert.equal(v.length, 1); assert.deepEqual([v[0].tipo, v[0].valor, v[0].cid], ['plano', 189.9, 'a']);
  assert.equal(db.D['leads/l1'].cid, 'a'); assert.equal(db.D['mensagens/' + x.id].txt, 'Cross 3x até 25/01/2027'); assert.deepEqual([db.D['pagamentos/' + x.id].avisado, db.D['pagamentos/' + x.id].conv], [false, 'c1']);
  await mt.conferir(paga(x, 'tx-2')); const l = Object.values(db.D['vendas/2026-12'].lista); assert.equal(l.length, 2); assert.match(l[1].desc, /REPETIDO/); assert.equal(Object.keys(db.D['clientes/a'].contratos).length, 1);
});
test('quem ja tem plano, plano de graca e dados errados nao geram link', async () => {
  const { mt, ped } = monta(); await assert.rejects(mt.cobrar({ ...J, cid: 'b' }), /já tem um plano/); await assert.rejects(mt.cobrar({ ...J, planoId: 'zero' }), /não pode ser pago/); await assert.rejects(mt.cobrar({ ...J, cid: 'x/y' }), /inválidos/); await assert.rejects(mt.cobrar({ ...J, cid: 'nao' }), /não encontrado/); assert.equal(ped.length, 0);
});
test('recepcao vendeu antes do pagamento: nao cria dois planos', async () => {
  const { db, mt } = monta(), x = await mt.cobrar(J); db.D['clientes/a'].contratos = { r: { fim: '2027-01-25' } }; assert.equal((await mt.conferir(paga(x))).st, 'pago');
  assert.deepEqual(Object.keys(db.D['clientes/a'].contratos), ['r']); assert.equal(db.D['pagamentos/' + x.id].conferir, true); assert.match(Object.values(db.D['vendas/2026-12'].lista)[0].desc, /conferir/);
});
test('o aviso da InfinitePay chega na matricula; pagamento de outro pedido nao vale', async () => {
  const { db, mt, pg } = monta(), x = await mt.cobrar(J), P = pag.porta(pg, null, async () => null, () => {}, mt); let s;
  await P({ method: 'POST', query: { a: 'aviso' }, body: paga(x), get() {} }, { set() {}, status(n) { s = n; return this; }, json() {}, end() {} }); assert.equal(s, 200); assert.equal(db.D['pagamentos/' + x.id].st, 'pago');
  db.D['clientes/c'] = { nome: 'CAIO', telefone: '27988880000' }; const y = await mt.cobrar({ ...J, cid: 'c' }); await assert.rejects(mt.conferir(paga(y)), /já foi usado/); assert.equal(db.D['clientes/c'].contratos, undefined);
});
test('quem pagou so a diaria da experimental pode se matricular e recebe as boas-vindas', async () => {
  const { db, mt } = monta(); db.D['clientes/a'].contratos = { d: { plano: 'Diária', inicio: '2026-12-24', fim: '2026-12-24', diaria: true } };
  const x = await mt.cobrar(J); assert.equal((await mt.conferir(paga(x))).st, 'pago'); assert.deepEqual(Object.keys(db.D['clientes/a'].contratos).sort(), ['d', x.id].sort()); assert(!db.D['pagamentos/' + x.id].conferir); assert(db.D['mensagens/' + x.id]);
});
