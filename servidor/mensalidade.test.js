'use strict';
const test = require('node:test'), assert = require('node:assert');
const { criar, addP, vigencia } = require('./mensalidade');
const { porta, criar: diaria } = require('./pagamento');
function banco(ini) {
  const D = structuredClone(ini); const mg = (a, b) => { for (const k in b) { if (b[k] && typeof b[k] === 'object' && !Array.isArray(b[k])) a[k] = mg(a[k] || {}, b[k]); else a[k] = b[k]; } return a; };
  const semU = o => { if (o && typeof o === 'object') for (const k in o) { assert.notEqual(o[k], undefined, 'campo vazio: ' + k); semU(o[k]); } };
  const snap = p => ({ id: p.split('/').pop(), exists: !!D[p], data: () => D[p] && structuredClone(D[p]) });
  const set = (p, v, o) => { semU(v); D[p] = o?.merge ? mg(D[p] || {}, structuredClone(v)) : structuredClone(v); }, up = (p, v) => { semU(v); assert(D[p]); Object.assign(D[p], structuredClone(v)); };
  const doc = p => ({ p, get: async () => snap(p), set: async (v, o) => set(p, v, o) });
  return { D, doc, collection: c => ({ get: async () => ({ docs: Object.keys(D).filter(p => p.startsWith(c + '/')).map(snap) }), where: (k, _, v) => ({ limit: () => ({ get: async () => ({ docs: Object.keys(D).filter(p => p.startsWith(c + '/') && D[p][k] === v).map(snap) }) }) }) }),
    runTransaction: async f => { const w = []; const r = await f({ get: async x => { assert(!w.length); return snap(x.p); }, set: (x, v, o) => w.push(() => set(x.p, v, o)), update: (x, v) => w.push(() => up(x.p, v)) }); w.forEach(a => a()); return r; } };
}
const ini = {
  'planos/prem': { nome: 'PREMIUM', valor: 137, periodo: 'Mensal' }, 'planos/bolsa': { nome: 'BOLSISTA', valor: 0 },
  'clientes/a': { nome: 'ANA LIMA', cpf: '11111111111', telefone: '27999990000', foto: 'x', contratos: { k1: { planoId: 'prem', plano: 'PREMIUM', inicio: '2026-11-26', fim: '2026-12-26', valor: 130, preco: 129.9, mes: '2026-11', anterior: { venda: 'k0', k: {} } }, k9: { planoId: 'bolsa', plano: 'BOLSISTA', inicio: '2026-11-26', fim: '2026-12-26', valor: 0 } } },
  'clientes/b': { nome: 'BIA', cpf: '22222222222', contratos: { z: { planoId: 'prem', plano: 'PREMIUM', inicio: '2026-12-01', fim: '2027-01-20', valor: 137 } } },
  'automacoes/r': { gat: 'renov', on: true, tit: 'Renovado!', txt: '{nome}, {plano} até {vencimento}' }
};
function monta(pagos = ['tx-1', 'tx-2']) {
  const db = banco(ini), ped = [], api = { link: async c => (ped.push(c), 'https://checkout.infinitepay.io/' + ped.length), pago: async (o, t, s, v) => pagos.includes(t) && (v === undefined || v > 0) ? { metodo: 'pix' } : null };
  const dep = { db, api, aviso: 'https://x/?a=aviso', agora: () => new Date('2026-12-24T10:00:00-03:00') };
  return { db, ped, mn: criar(dep), pg: diaria(dep) };
}
const AL = { cpf: '11111111111' }, EQ = { equipe: true };
test('datas iguais as do sistema', () => {
  assert.equal(addP('2026-12-31', 'Mensal'), '2027-01-31'); assert.equal(addP('2027-01-31', 'Mensal'), '2027-02-28'); assert.equal(addP('2026-11-30', 'Trimestral'), '2027-02-28'); assert.equal(addP('2026-12-10', 'Diária'), '2026-12-10');
  assert.deepEqual(vigencia({ fim: '2026-12-10' }, 'Mensal', '2026-12-24'), { ini: '2026-12-10', fim: '2027-01-10' });
  assert.deepEqual(vigencia({ fim: '2026-10-10' }, 'Mensal', '2026-12-24'), { ini: '2026-12-24', fim: '2027-01-24' });
});
test('aluno paga e o plano renova sozinho, uma vez so', async () => {
  const { db, ped, mn } = monta(), x = await mn.cobrar({ kid: 'k1', cid: 'b', valor: 1 }, AL);
  assert.equal(ped[0].items[0].price, 12990); assert.deepEqual([x.ini, x.fim], ['2026-12-26', '2027-01-26']); assert.equal(ped[0].redirect_url, 'https://3rexfit.web.app/aluno/');
  assert.equal((await mn.cobrar({ kid: 'k1' }, AL)).url, x.url); assert.equal(ped.length, 1);
  assert.equal((await mn.conferir({ order_nsu: x.id, transaction_nsu: 'falso', slug: 'abcd' })).st, 'aguardando'); assert.ok(db.D['clientes/a'].contratos.k1);
  assert.deepEqual(await mn.conferir({ order_nsu: x.id, transaction_nsu: 'tx-1', invoice_slug: 'abcd' }), { st: 'pago', fim: '2027-01-26', plano: 'PREMIUM' });
  await mn.conferir({ order_nsu: x.id, transaction_nsu: 'tx-1', slug: 'abcd' });
  const c = db.D['clientes/a']; assert.deepEqual(Object.keys(c.contratos).sort(), ['k9', x.id].sort()); assert.equal(c.foto, 'x');
  const k = c.contratos[x.id]; assert.deepEqual([k.inicio, k.fim, k.preco, k.anterior.venda, k.anterior.k.anterior], ['2026-11-26', '2027-01-26', 129.9, 'k1', undefined]);
  const v = Object.values(db.D['vendas/2026-12'].lista); assert.equal(v.length, 1); assert.equal(v[0].valor, 129.9); assert.equal(v[0].tipo, 'plano');
  assert.equal(db.D['mensagens/' + x.id].txt, 'Ana, PREMIUM até 26/01/2027');
  await mn.conferir({ order_nsu: x.id, transaction_nsu: 'tx-2', slug: 'abcd' }); await mn.conferir({ order_nsu: x.id, transaction_nsu: 'tx-2', slug: 'abcd' });
  const l = Object.values(db.D['vendas/2026-12'].lista); assert.equal(l.length, 2); assert.match(l[1].desc, /REPETIDO/); assert.equal(db.D['clientes/a'].contratos[x.id].fim, '2027-01-26');
});
test('aluno nao mexe no plano dos outros nem paga o que nao deve', async () => {
  const { mn } = monta();
  await assert.rejects(mn.cobrar({ kid: 'z', cid: 'b' }, AL), /não encontrado/); await assert.rejects(mn.cobrar({ kid: 'z' }, { cpf: '22222222222' }), /em dia/);
  await assert.rejects(mn.cobrar({ kid: 'k9' }, AL), /pago online/); await assert.rejects(mn.cobrar({ kid: '../x' }, AL), /inválido/); assert.ok(await mn.cobrar({ cid: 'b', kid: 'z' }, EQ));
});
test('renovado na recepcao antes do pagamento, e plano cancelado', async () => {
  const { db, mn } = monta(), x = await mn.cobrar({ cid: 'a', kid: 'k1' }, EQ), ks = db.D['clientes/a'].contratos;
  ks.novo = { ...ks.k1, fim: '2027-01-26' }; delete ks.k1; assert.equal((await mn.conferir({ order_nsu: x.id, transaction_nsu: 'tx-1', slug: 'abcd' })).fim, '2027-02-26');
  const m = monta(), y = await m.mn.cobrar({ cid: 'a', kid: 'k1' }, EQ); m.db.D['clientes/a'].contratos.k1.cancelado = { data: '2026-12-24' };
  await m.mn.conferir({ order_nsu: y.id, transaction_nsu: 'tx-1', slug: 'abcd' }); assert.match(Object.values(m.db.D['vendas/2026-12'].lista)[0].desc, /conferir o plano/);
});
test('porta: cobrar pede login; aviso separa mensalidade de diaria', async () => {
  const { mn, pg, db } = monta(), P = porta(pg, mn, async c => c === 'ok' ? AL : null, () => {});
  const vai = async (a, body, auth) => { const r = {}; await P({ method: 'POST', query: { a }, body, get: () => auth }, { set() {}, status(s) { r.s = s; return this; }, json(j) { r.j = j; }, end() {} }); return r; };
  assert.equal((await vai('cobrar', { kid: 'k1' })).s, 401); const x = await vai('cobrar', { kid: 'k1' }, 'Bearer ok'); assert.equal(x.s, 200);
  assert.deepEqual(await vai('aviso', { order_nsu: x.j.id, transaction_nsu: 'tx-1', invoice_slug: 'abcd' }), { s: 200, j: { ok: true } }); assert.equal(db.D['pagamentos/' + x.j.id].st, 'pago');
  const d = await vai('novo', { nome: 'Joao Teste', tel: '27999990000', ok: true }); assert.equal((await vai('aviso', { order_nsu: d.j.id, transaction_nsu: 'tx-2', invoice_slug: 'abcd' })).s, 200); assert.equal(db.D['pagamentos/' + d.j.id].st, 'pago');
  assert.equal((await vai('aviso', { order_nsu: 'zzz' })).s, 200);
});
test('bloqueado renova do vencimento antigo; inativo e plano novo', async () => {
  const m = monta(), k = m.db.D['clientes/a'].contratos.k1; k.fim = '2026-12-08';
  const x = await m.mn.cobrar({ kid: 'k1' }, AL); assert.deepEqual([x.ini, x.fim], ['2026-12-08', '2027-01-08']);
  k.fim = '2026-12-07'; await assert.rejects(m.mn.cobrar({ kid: 'k1' }, AL), /encerrou/); await assert.rejects(m.mn.cobrar({ cid: 'a', kid: 'k1' }, EQ), /encerrou/);
  assert.equal((await m.mn.conferir({ order_nsu: x.id, transaction_nsu: 'tx-1', slug: 'abcd' })).fim, '2027-01-24');
  const c = m.db.D['clientes/a'].contratos; assert.ok(c.k1); assert.deepEqual([c[x.id].inicio, c[x.id].fim, c[x.id].anterior], ['2026-12-24', '2027-01-24', undefined]);
  const v = Object.values(m.db.D['vendas/2026-12'].lista)[0]; assert.equal(v.renovacao, undefined); assert.match(v.log[0].t, /Plano novo/);
});
test('bolsista renova sozinho sem pagar, uma vez so', async () => {
  const { db, ped, mn } = monta(), r = await mn.renovar({ kid: 'k9' }, AL); assert.deepEqual(r, { st: 'pago', fim: '2027-01-26', plano: 'BOLSISTA' }); assert.equal(ped.length, 0);
  const ks = db.D['clientes/a'].contratos, id = Object.keys(ks).find(x => x !== 'k1'); assert.ok(ks.k1); assert.equal(ks.k9, undefined); assert.deepEqual([ks[id].inicio, ks[id].fim, ks[id].valor, ks[id].anterior.venda], ['2026-11-26', '2027-01-26', 0, 'k9']);
  const v = Object.values(db.D['vendas/2026-12'].lista); assert.equal(v.length, 1); assert.deepEqual([v[0].valor, v[0].renovacao, v[0].renovaDe], [0, true, 'k9']); assert.equal(db.D['mensagens/' + id].txt, 'Ana, BOLSISTA até 26/01/2027');
  await assert.rejects(mn.renovar({ kid: 'k9' }, AL), /não encontrado/); await assert.rejects(mn.renovar({ kid: id }, AL), /em dia/);
  // dois toques ao mesmo tempo: os dois passam na conferencia, e a transacao (uma de cada vez, como no banco) so deixa um
  const m = monta(), rt = m.db.runTransaction; let fila = Promise.resolve(); m.db.runTransaction = f => (fila = fila.catch(() => {}).then(() => rt(f)));
  const d = await Promise.allSettled([m.mn.renovar({ kid: 'k9' }, AL), m.mn.renovar({ kid: 'k9' }, AL)]); assert.equal(d.filter(x => x.status === 'fulfilled').length, 1); assert.equal(Object.keys(m.db.D['vendas/2026-12'].lista).length, 1);
});
test('quem paga nunca renova de graca', async () => {
  const { db, mn } = monta(), c = db.D['clientes/a'].contratos, nao = (e, q = AL, kid = 'k1') => assert.rejects(mn.renovar({ kid, cid: 'a', valor: 0, preco: 0 }, q), e);
  await nao(/tem mensalidade/); c.k1.valor = 0; delete c.k1.preco; await nao(/tem mensalidade/); // vendido com 100% de desconto
  c.k1.planoId = 'apagado'; await nao(/tem mensalidade/); c.k9.preco = 50; await nao(/tem mensalidade/, AL, 'k9'); delete c.k9.preco;
  await nao(/não encontrado/, { cpf: '22222222222' }, 'k9'); await nao(/equipe/, EQ, 'k9');
  c.k9.cancelado = { data: '2026-12-26' }; await nao(/cancelado/, AL, 'k9'); delete c.k9.cancelado; c.k9.susp = [{ ini: '2026-12-20', fim: '2026-12-30' }]; await nao(/suspenso/, AL, 'k9'); delete c.k9.susp;
  c.k9.fim = '2026-12-01'; await nao(/encerrou/, AL, 'k9'); assert.equal(db.D['vendas/2026-12'], undefined);
});
test('porta: renovar pede login e o GET avisa o app', async () => {
  const { mn, pg } = monta(), P = porta(pg, mn, async c => c === 'ok' ? AL : null, () => {});
  const vai = async (method, a, body, auth) => { const r = {}; await P({ method, query: { a }, body, get: () => auth }, { set() {}, status(s) { r.s = s; return this; }, json(j) { r.j = j; }, end() {} }); return r; };
  assert.equal((await vai('GET')).j.bolsa, true); assert.equal((await vai('POST', 'renovar', { kid: 'k9' })).s, 401); assert.equal((await vai('POST', 'renovar', { kid: 'k9' }, 'Bearer ok')).j.fim, '2027-01-26');
});
