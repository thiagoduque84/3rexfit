'use strict';
const test = require('node:test'), assert = require('node:assert');
const { criar, criarApi, porta } = require('./pagamento');
function banco(ini) {
  const D = structuredClone(ini); const mg = (a, b) => { for (const k in b) { if (b[k] && typeof b[k] === 'object' && !Array.isArray(b[k])) a[k] = mg(a[k] || {}, b[k]); else a[k] = b[k]; } return a; };
  const snap = p => ({ id: p.split('/').pop(), exists: !!D[p], data: () => D[p] && structuredClone(D[p]) });
  const set = (p, v, o) => { D[p] = o?.merge ? mg(D[p] || {}, structuredClone(v)) : structuredClone(v); };
  const doc = p => ({ p, get: async () => snap(p), set: async (v, o) => set(p, v, o) });
  return { D, doc, collection: c => ({ where: (k, op, v) => ({ limit: () => ({ get: async () => ({ docs: Object.keys(D).filter(p => p.startsWith(c + '/') && (op === '<' ? typeof D[p][k] === 'string' && D[p][k] < v : D[p][k] === v)).map(snap) }) }) }) }),
    runTransaction: async f => { const w = []; const r = await f({ get: async x => { assert(!w.length); return x.p ? snap(x.p) : x.get(); }, set: (x, v, o) => w.push([x.p, v, o]) }); w.forEach(a => set(...a)); return r; } };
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
  await porta(null)({ method: 'GET', query: {} }, resp); assert.deepEqual(r, { s: 200, j: { ligado: false, valor: 20, mensal: false, musc: false } });
});
/* ---- cadastro completo: quem paga entra como aluno com a diaria ---- */
const CAD = { ...P, cpf: '529.982.247-25', nascimento: '1990-03-05', email: 'j@x.com', sexo: 'Masculino', obj: 'Competir' }, CPF = '52998224725';
const paga = async (pg, d = CAD, tx = 'tx-1') => { const { id } = await pg.novo(d); return [id, await pg.conferir({ order_nsu: id, transaction_nsu: tx, slug: 'abcd' })]; };
const clis = db => Object.entries(db.D).filter(([p]) => p.startsWith('clientes/'));
test('CPF novo: vira aluno com a diaria, que passa para o dia da aula', async () => {
  const { db, pg } = monta(), { id } = await pg.novo(CAD); assert.equal(clis(db).length, 0); assert.equal(db.D['pagamentos/' + id].cad.cpf, CPF);
  const st = await pg.conferir({ order_nsu: id, transaction_nsu: 'tx-1', slug: 'abcd' }); assert.deepEqual(st, { st: 'pago', nome: 'Joao Teste', tel: '27999990000', mod: 'hyrox', cad: true });
  const [[p, c]] = clis(db), cid = p.split('/')[1]; assert.equal(clis(db).length, 1);
  assert.deepEqual([c.nome, c.cpf, c.telefone, c.nascimento, c.sexo, c.origem, c.criado], ['Joao Teste', CPF, '27999990000', '1990-03-05', 'Masculino', 'Particular', '2026-12-23']);
  assert.deepEqual(c.contratos[id], { planoId: 'diaria-hyrox', plano: 'Diária HYROX', inicio: '2026-12-23', fim: '2026-12-23', valor: 20, mes: '2026-12', diaria: true });
  assert.deepEqual(db.D['planos/diaria-hyrox'].mods, ['hyrox']); assert.equal(db.D['pagamentos/' + id].cad, null);
  const l = Object.entries(db.D).find(([q]) => q.startsWith('leads/'))[1]; assert.equal(l.cid, cid); assert.equal(l.diaria, true);
  await pg.agendar({ id, data: '2026-12-25', aula: 'h1', nome: 'Outro Nome', tel: '1' });
  const k = clis(db)[0][1].contratos[id]; assert.deepEqual([k.inicio, k.fim, k.diaria], ['2026-12-25', '2026-12-25', true]);
  const v = db.D['vendas/2026-12'].lista[id]; assert.deepEqual([v.cid, v.tipo, v.planoId, v.inicio, v.fim, v.valor, v.pagoEm], [cid, 'plano', 'diaria-hyrox', '2026-12-25', '2026-12-25', 20, '2026-12-23']);
  const g = Object.values(db.D['agenda/2026-12-25'].lista)[0]; assert.deepEqual([g.cid, g.nome, g.pago, g.exp], [cid, 'Joao Teste', true, true]);
});
test('CPF ja cadastrado: mesmo nascimento ganha a diaria; nascimento diferente nao mexe no cadastro', async () => {
  const velho = { nome: 'Joao da Silva', cpf: CPF, telefone: '27911112222', nascimento: '1990-03-05', contratos: { k1: { planoId: 'p', fim: '2026-01-01' } } };
  const a = monta(); a.db.D['clientes/j'] = structuredClone(velho); const [id, st] = await paga(a.pg);
  assert.equal(clis(a.db).length, 1); const c = a.db.D['clientes/j']; assert.equal(c.nome, 'Joao da Silva'); assert.equal(c.telefone, '27911112222'); assert.ok(c.contratos.k1 && c.contratos[id].diaria);
  const b = monta(); b.db.D['clientes/j'] = { ...structuredClone(velho), nascimento: '1980-01-01' }; const [id2, st2] = await paga(b.pg);
  assert.equal(clis(b.db).length, 1); assert.deepEqual(b.db.D['clientes/j'].contratos, velho.contratos); assert.deepEqual(st2, st); // a pagina nao conta a diferenca
  assert.match(Object.entries(b.db.D).find(([q]) => q.startsWith('leads/'))[1].obs, /outra data de nascimento/);
  await b.pg.agendar({ id: id2, data: '2026-12-25', aula: 'h1' }); assert.equal(Object.values(b.db.D['agenda/2026-12-25'].lista)[0].cid, undefined);
});
test('usa o plano de diaria que ja existe e nao cobra de novo quem volta', async () => {
  const { db, pg } = monta(new Set(['tx-1', 'tx-2'])); db.D['planos/dd'] = { nome: 'Diária', valor: 20, periodo: 'Diária', mods: ['hyrox', 'cross'] };
  const [id] = await paga(pg), [id2] = await paga(pg, CAD, 'tx-2'); assert.equal(db.D['planos/diaria-hyrox'], undefined);
  assert.equal(clis(db).length, 1); assert.deepEqual(Object.keys(clis(db)[0][1].contratos).sort(), [id, id2].sort()); assert.equal(clis(db)[0][1].contratos[id].planoId, 'dd');
  assert.equal(Object.keys(db.D).filter(q => q.startsWith('leads/')).length, 1);
});
test('cadastro com dados ruins nao gera link; dados de quem nao pagou saem depois', async () => {
  const { db, ped, pg } = monta();
  await assert.rejects(pg.novo({ ...CAD, cpf: '11111111111' }), /CPF/); await assert.rejects(pg.novo({ ...CAD, cpf: '' }), /CPF/); await assert.rejects(pg.novo({ ...CAD, nascimento: '1990-02-31' }), /nascimento/);
  await assert.rejects(pg.novo({ ...CAD, nascimento: '2008-12-24' }), /menores/); assert.equal(ped.length, 0); await pg.novo({ ...CAD, nascimento: '2008-12-23' });
  db.D['pagamentos/velho'] = { st: 'aguardando', cad: { cpf: CPF }, cadAte: '2026-12-01' }; await pg.novo(CAD); assert.equal(db.D['pagamentos/velho'].cad, null);
});
test('musculacao com serie: paga antes, escolhe a chegada e ganha a diaria de musculacao', async () => {
  const { db, ped, pg } = monta(new Set(['tx-1', 'tx-2'])); db.D['aulas/m1'] = { mod: 'musc', dias: [3, 5], hora: '05:00', fim: '22:00', vagas: 0 };
  await assert.rejects(pg.novo({ ...P, mod: 'musc' }), /CPF/); await assert.rejects(pg.novo({ ...CAD, mod: 'constructor' }), /modalidade/);
  const [id, st] = await paga(pg, { ...CAD, mod: 'musc' }); assert.equal(st.mod, 'musc'); assert.equal(ped[0].items[0].price, 2000);
  const go = o => pg.agendar({ id, data: '2026-12-25', aula: 'm1', chegada: '18:30', ...o });
  await assert.rejects(go({ aula: 'h1' }), /disponível/); for (const chegada of [undefined, '18:10', '22:00', '04:30', '99:99']) await assert.rejects(go({ chegada }), /disponível/);
  await assert.rejects(go({ data: '2026-12-23', chegada: '18:00' }), /disponível/); assert.deepEqual(await go(), { ok: true, data: '2026-12-25', hora: '18:30' });
  const g = Object.values(db.D['agenda/2026-12-25'].lista)[0]; assert.deepEqual([g.hora, g.serie, g.pago], ['18:30', 'nossa', true]);
  const k = clis(db)[0][1].contratos[id]; assert.deepEqual([k.planoId, k.plano, k.inicio, k.diaria], ['diaria-musc', 'Diária Musculação', '2026-12-25', true]); assert.deepEqual(db.D['planos/diaria-musc'].mods, ['musc']);
  const [id2] = await paga(pg, CAD, 'tx-2'); await assert.rejects(pg.agendar({ id: id2, data: '2026-12-25', aula: 'm1', chegada: '18:30' }), /disponível/); assert.equal(clis(db).length, 1);
});
test('feriado fecha o dia e horario especial troca as aulas', async () => {
  const { db, pg } = monta(), { id } = await pg.novo(P); await pg.conferir({ order_nsu: id, transaction_nsu: 'tx-1', slug: 'abcd' });
  db.D['aulas/e20261224-hyrox-0730'] = { mod: 'hyrox', dias: [], data: '2026-12-24', hora: '07:30', fim: '08:20', vagas: 28 };
  await assert.rejects(pg.agendar({ ...P, id, data: '2026-12-24', aula: 'e20261224-hyrox-0730' }), /disponível/);
  db.D['diasEspeciais/2026-12-25'] = { nome: 'Natal', fechado: true, aulas: [] }; db.D['diasEspeciais/2026-12-24'] = { nome: 'Véspera', fechado: false, aulas: ['e20261224-hyrox-0730'] };
  await assert.rejects(pg.agendar({ ...P, id, data: '2026-12-25', aula: 'h1' }), /disponível/); assert.equal(db.D['agenda/2026-12-25'], undefined);
  assert.deepEqual(await pg.agendar({ ...P, id, data: '2026-12-24', aula: 'e20261224-hyrox-0730' }), { ok: true, data: '2026-12-24', hora: '07:30' });
});
test('depois de pagar, volta para o endereço de onde a pessoa veio, e só para endereço da 3REX', async () => {
  for (const [origin, volta] of [['https://3rex.netlify.app', 'https://3rex.netlify.app/agendar/'], ['https://thiagoduque84.github.io', 'https://thiagoduque84.github.io/3rexfit/agendar/'], ['https://golpe.com', 'https://thiagoduque84.github.io/3rexfit/agendar/'], [undefined, 'https://thiagoduque84.github.io/3rexfit/agendar/']]) {
    const { ped, pg } = monta(), resp = { set() {}, status() { return this; }, json() {}, end() {} };
    await porta(pg, null, undefined, () => {})({ method: 'POST', query: { a: 'novo' }, body: P, get: h => (h === 'origin' ? origin : undefined) }, resp);
    assert.equal(ped[0].redirect_url, volta);
  }
});
