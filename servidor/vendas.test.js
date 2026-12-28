'use strict';
/* Site de vendas: a vitrine dos planos e a matricula de quem compra sem estar cadastrado. */
const test = require('node:test'), assert = require('node:assert');
const { criar } = require('./matricula'), pag = require('./pagamento');
function banco(ini) {
  const D = structuredClone(ini), mg = (a, b) => { for (const k in b) a[k] = b[k] && typeof b[k] === 'object' && !Array.isArray(b[k]) ? mg(a[k] || {}, b[k]) : b[k]; return a; };
  const semU = o => { if (o && typeof o === 'object') for (const k in o) { assert.notStrictEqual(o[k], undefined, 'campo vazio: ' + k); semU(o[k]); } };
  const snap = p => ({ id: p.split('/').pop(), exists: !!D[p], data: () => D[p] && structuredClone(D[p]) }), set = (p, v, o) => { semU(v); D[p] = o?.merge ? mg(D[p] || {}, structuredClone(v)) : structuredClone(v); };
  const lista = (c, f = () => true) => ({ docs: Object.keys(D).filter(p => p.startsWith(c + '/') && f(D[p])).map(snap) });
  return { D, doc: p => ({ p, get: async () => snap(p), set: async (v, o) => set(p, v, o) }), collection: c => ({ get: async () => lista(c), where: (k, op, v) => ({ limit: () => ({ get: async () => lista(c, x => op === '<' ? typeof x[k] === 'string' && x[k] < v : x[k] === v) }) }) }),
    runTransaction: async f => { const w = []; const r = await f({ get: async x => { assert(!w.length, 'leitura depois da gravacao'); return x.p ? snap(x.p) : x.get(); }, set: (x, v, o) => w.push([x.p, v, o]) }); w.forEach(a => set(...a)); return r; } };
}
const ini = { 'atendimento/config': { planos: { prem: true, pil: true, dia: true, velho: false, zero: true }, endereco: 'Rua X, 1', mapa: 'javascript:alert(1)', info: 'segredo da equipe' },
  'planos/prem': { nome: '3REX PREMIUM', valor: 137, periodo: 'Mensal', mods: ['musc', 'hyrox', 'sumiu'], lim: {} }, 'planos/pil': { nome: 'PILATES 2X', valor: 210, periodo: 'Mensal', mods: ['p1'], lim: { p1: 2 } }, 'planos/dia': { nome: 'Diária', valor: 20, periodo: 'Diária', mods: ['musc'] },
  'planos/velho': { nome: 'Antigo', valor: 99, periodo: 'Mensal', mods: ['musc'] }, 'planos/zero': { nome: 'BOLSA', valor: 0, mods: ['musc'] },
  'modalidades/musc': { nome: 'Musculação' }, 'modalidades/hyrox': { nome: 'HYROX' }, 'modalidades/p1': { nome: 'Pilates' }, 'modalidades/outra': { nome: 'Outra' },
  'aulas/a': { mod: 'hyrox', dias: [3, 5], hora: '18:30', fim: '19:20', vagas: 20 }, 'aulas/b': { mod: 'hyrox', dias: ['3', '5'], hora: '05:20', vagas: 20 }, 'aulas/c': { mod: 'musc', dias: [6], hora: '07:30', fim: '11:00' }, 'aulas/d': { mod: 'hyrox', data: '2026-12-31', dias: [4], hora: '07:30' } };
const hoje = () => new Date('2026-12-28T10:00:00-03:00');
function monta() {
  const db = banco(ini), ped = [], api = { link: async c => (ped.push(c), 'https://checkout.infinitepay.io/' + ped.length), pago: async (o, t) => t.startsWith('tx') ? { metodo: 'pix' } : null }, dep = { db, api, aviso: 'https://x/?a=aviso', agora: hoje };
  return { db, ped, mt: criar(dep), pg: pag.criar(dep) };
}
const P = { nome: 'Joana Lima', tel: '(27) 99999-0000', cpf: '529.982.247-25', nascimento: '1990-03-05', email: 'j@x.com', sexo: 'Feminino', ok: true, planoId: 'prem', valor: 137 }, paga = (x, tx = 'tx-1') => ({ order_nsu: x.id, transaction_nsu: tx, slug: 'abcd' });
const contratos = db => Object.entries(db.D).filter(([k, v]) => k.startsWith('clientes/') && v.contratos);
test('vitrine: so os planos liberados, sem dado interno', async () => {
  const v = await monta().mt.vitrine(); assert.deepEqual(v.planos.map(p => p.id), ['prem', 'pil', 'dia']); assert.deepEqual(v.planos.map(p => p.compra), [true, false, false]); assert.deepEqual(v.planos[0].mods, ['musc', 'hyrox']);
  assert.deepEqual(v.mods.hyrox.grade, [{ dias: [3, 5], horas: ['05:20', '18:30'] }]); assert.deepEqual(v.mods.musc.grade, [{ dias: [6], horas: ['07:30-11:00'] }]); assert(!v.mods.outra); assert.equal(v.mapa, ''); assert(!JSON.stringify(v).includes('segredo'));
});
test('compra: aluno, plano e venda so nascem com o pagamento, uma vez', async () => {
  const { db, ped, mt } = monta(), x = await mt.pedir(P); assert.match(x.id, /^st[a-f0-9]{32}$/); assert.equal(ped[0].items[0].price, 13700); assert.match(ped[0].redirect_url, /\/planos\/$/);
  assert.equal((await mt.conferir(paga(x, 'falso'))).st, 'aguardando'); assert.equal(contratos(db).length, 0);
  assert.deepEqual(await mt.conferir(paga(x)), { st: 'pago', fim: '2027-01-28', plano: '3REX PREMIUM', conferir: false }); await mt.conferir(paga(x));
  const [[, c]] = contratos(db); assert.equal(contratos(db).length, 1); assert.deepEqual([c.nome, c.cpf, c.telefone, c.nascimento, c.criado], ['Joana Lima', '52998224725', '27999990000', '1990-03-05', '2026-12-28']); assert.deepEqual([c.contratos[x.id].inicio, c.contratos[x.id].fim, c.contratos[x.id].planoId], ['2026-12-28', '2027-01-28', 'prem']);
  const v = Object.values(db.D['vendas/2026-12'].lista); assert.equal(v.length, 1); assert.deepEqual([v[0].tipo, v[0].valor, v[0].via], ['plano', 137, 'site']); assert.equal(db.D['pagamentos/' + x.id].cad, null); assert(!Object.keys(db.D).some(k => k.startsWith('leads/')));
});
test('CPF ja cadastrado: mesmo nascimento ganha o plano sem mudar o cadastro', async () => {
  const { db, mt } = monta(); db.D['clientes/z'] = { nome: 'JOANA', cpf: '52998224725', nascimento: '1990-03-05', telefone: '1' }; db.D['leads/l'] = { nome: 'Jo', tel: '27999990000' };
  const x = await mt.pedir(P); await mt.conferir(paga(x)); const c = db.D['clientes/z']; assert.deepEqual([c.nome, c.telefone, Object.keys(c.contratos)], ['JOANA', '1', [x.id]]); assert.equal(contratos(db).length, 1); assert.equal(db.D['leads/l'].cid, 'z');
});
test('nascimento diferente ou plano ativo: nada muda no aluno e a equipe confere', async () => {
  for (const [z, re] of [[{ nascimento: '1980-01-01' }, /outra data/], [{ nascimento: '1990-03-05', contratos: { k: { fim: '2027-01-10' } } }, /já tem um plano/]]) {
    const { db, mt } = monta(); db.D['clientes/z'] = { nome: 'JOANA', cpf: '52998224725', ...z }; const antes = structuredClone(db.D['clientes/z']), x = await mt.pedir(P), r = await mt.conferir(paga(x));
    assert.deepEqual([r.st, r.conferir], ['pago', true]); assert.deepEqual(db.D['clientes/z'], antes); assert.equal(Object.keys(db.D).filter(k => k.startsWith('clientes/')).length, 1);
    const l = Object.entries(db.D).filter(([k]) => k.startsWith('leads/')); assert.equal(l.length, 1); assert.match(l[0][1].obs, re); assert.match(Object.values(db.D['vendas/2026-12'].lista)[0].desc, /conferir/);
  }
});
test('pagou depois que os dados sairam do pedido: o dinheiro aparece e a equipe refaz o cadastro', async () => {
  const { db, mt } = monta(), x = await mt.pedir(P); Object.assign(db.D['pagamentos/' + x.id], { cad: null, cadAte: null }); assert.equal((await mt.conferir(paga(x))).conferir, true);
  assert.equal(contratos(db).length, 0); assert.equal(Object.values(db.D['vendas/2026-12'].lista)[0].valor, 137); assert.match(Object.entries(db.D).find(([k]) => k.startsWith('leads/'))[1].obs, /refazer o cadastro/);
});
test('dados errados, plano fora da vitrine, Pilates e preco velho nao geram link', async () => {
  const { mt, ped } = monta(), nao = (x, re) => assert.rejects(mt.pedir({ ...P, ...x }), re);
  await nao({ cpf: '11111111111' }, /CPF/); await nao({ nascimento: '2012-01-01' }, /menores/); await nao({ nome: 'Joana' }, /completo/); await nao({ ok: false }, /autorização/); await nao({ planoId: 'velho' }, /não está à venda/); await nao({ planoId: 'pil' }, /não está à venda/); await nao({ planoId: 'dia' }, /não está à venda/); await nao({ planoId: 'nada' }, /não está à venda/); await nao({ planoId: 'a/b' }, /plano/); await nao({ valor: 1 }, /mudou/); assert.equal(ped.length, 0);
});
test('a porta atende a vitrine, a compra e o aviso da InfinitePay', async () => {
  const { db, ped, mt, pg } = monta(), P2 = pag.porta(pg, null, async () => null, () => {}, mt), chama = async (method, a, body) => { let s, j; await P2({ method, query: { a }, body, get: () => 'https://3rexfit.web.app' }, { set() {}, status(n) { s = n; return this; }, json(x) { j = x; }, end() {} }); return [s, j]; };
  assert.equal((await chama('GET', 'planos'))[1].planos.length, 3); const [s, x] = await chama('POST', 'matricular', P); assert.equal(s, 200); assert.equal(ped[0].redirect_url, 'https://3rexfit.web.app/planos/'); assert.equal((await chama('POST', 'aviso', paga(x)))[0], 200); assert.equal((await chama('POST', 'estado', { id: x.id }))[1].st, 'pago'); assert.equal(contratos(db).length, 1);
  assert.equal((await chama('POST', 'matricular', { ...P, cpf: '1' }))[0], 400);
});
