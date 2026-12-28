'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), vm = require('vm'), path = require('path'), crypto = require('crypto');
const { criar, criarEnvio, porta, inscricaoOk } = require('./avisos');
const T = s => Date.parse(s + '-03:00'), MIN = 60000;
const sub = n => ({ endpoint: 'https://fcm.googleapis.com/fcm/send/' + n, keys: { p256dh: Buffer.alloc(65, 4).toString('base64url'), auth: Buffer.alloc(16, 1).toString('base64url') } });
/* banco de mentira, com o pedaco do Firestore que o servidor usa */
function monta(docs = {}, inicio = '2026-12-25T07:58:00', status = () => 201) {
  const D = {}, C = {}; let hora = T(inicio); const saiu = [];
  const poe = (p, v) => { D[p] = v; C[p] = C[p] ?? hora; }; for (const p in docs) { D[p] = docs[p]; C[p] = 0; }
  const doc = p => ({ path: p, id: p.split('/').pop(), get: async () => snap(p), set: async v => poe(p, v), delete: async () => { delete D[p]; } });
  const snap = p => ({ id: p.split('/').pop(), ref: doc(p), exists: !!D[p], data: () => D[p], createTime: { toMillis: () => C[p] } });
  const busca = (acha, fs2 = [], n = 1e9) => ({
    where: (k, op, v) => busca(acha, [...fs2, x => op === '==' ? x[k] === v : op === '>=' ? x[k] >= v : op === '>' ? x[k] > v : x[k] <= v], n), limit: m => busca(acha, fs2, m),
    get: async () => { const l = Object.keys(D).filter(p => acha(p) && fs2.every(f => f(D[p]))).slice(0, n).map(snap); return { docs: l, empty: !l.length }; } });
  const db = { doc, getAll: async (...r) => r.map(x => snap(x.path)), collection: c => busca(p => p.startsWith(c + '/') && !p.slice(c.length + 1).includes('/')),
    collectionGroup: c => busca(p => p.split('/').at(-2) === c), runTransaction: f => f({ get: async r => snap(r.path), set: (r, v) => poe(r.path, v) }) };
  const av = criar({ db, agora: () => hora, log() {}, envia: async (s, c) => { const x = status(s); if (x === 201) saiu.push([s.endpoint.split('/').pop(), JSON.parse(c)]); return x; } });
  return { D, poe, av, saiu, chaves: () => saiu.map(([a, m]) => a + ' ' + m.k), vai: async s => { hora = T(s); return av.rodar(); }, anda: s => { hora = T(s); } };
}
const ANA = { nome: 'ANA SILVA', cpf: '1', nascimento: '1990-12-25', criado: '2026-01-10', contratos: { k1: { planoId: 'p1', plano: 'PLUS', inicio: '2026-12-01', fim: '2026-12-27' } } };
const base = o => ({ 'clientes/ana': ANA, 'clientes/bia': { nome: 'Bia', cpf: '2', nascimento: '1990-12-25' }, 'planos/p1': { mods: ['musc'] }, 'aparelhos/a': { cid: 'ana', em: 1, sub: sub('a') }, ...o });
const NIVER = { on: true, gat: 'aniv', hora: '08:00', tit: 'Parabéns, {nome}!', txt: 'Feliz dia', criado: '2026-01-01 08:00' };

test('aniversario: sai na hora, uma vez, so para quem ligou os avisos', async () => {
  const x = monta(base({ 'automacoes/n': NIVER })); await x.vai('2026-12-25T07:58:00'); await x.vai('2026-12-25T07:59:00'); assert.equal(x.saiu.length, 0);
  assert.equal((await x.vai('2026-12-25T08:03:00')).avisos, 1); await x.vai('2026-12-25T08:08:00');
  assert.deepEqual(x.saiu, [['a', { k: 'n:a2026', tit: 'Parabéns, Ana!', txt: 'Feliz dia' }]]);
});
test('primeira vez nao dispara o que ja passou', async () => {
  const x = monta(base({ 'automacoes/n': NIVER, 'automacoes/d': { on: true, gat: 'data', data: '2026-12-25', hora: '08:00', tit: 'x' } }));
  assert((await x.vai('2026-12-25T10:00:00')).primeira); await x.vai('2026-12-25T10:05:00'); assert.equal(x.saiu.length, 0);
});
test('desligada, ja lida ou de um aluno sem aparelho: nao envia', async () => {
  for (const o of [{ 'automacoes/n': { ...NIVER, on: false } }, { 'automacoes/n': NIVER, 'clientes/ana': { ...ANA, lidas: { 'n:a2026': true } } }, { 'automacoes/n': NIVER, 'aparelhos/a': { cid: 'x', em: 1, sub: sub('a') } }]) {
    const x = monta(base(o)); await x.vai('2026-12-25T07:58:00'); await x.vai('2026-12-25T08:03:00'); assert.equal(x.saiu.length, 0);
  }
});
test('comunicado criado depois da hora sai uma vez, e o publico e respeitado', async () => {
  const x = monta(base({ 'aparelhos/b': { cid: 'bia', em: 1, sub: sub('b') } })); await x.vai('2026-12-25T09:00:00');
  x.poe('automacoes/d', { on: true, gat: 'data', data: '2026-12-25', hora: '08:00', pub: 'ativos', tit: 'Aulão' }); x.poe('automacoes/m', { on: true, gat: 'data', data: '2026-12-25', hora: '08:00', pub: 'mod:pilates', tit: 'Pilates' });
  await x.vai('2026-12-25T09:05:00'); x.poe('automacoes/d', { ...x.D['automacoes/d'], tit: 'Aulão!' }); await x.vai('2026-12-25T09:10:00'); assert.deepEqual(x.chaves(), ['a d:d']);
});
test('mensagem para um aluno (plano novo, cartao recusado) e treino pronto', async () => {
  const x = monta(base()); await x.vai('2026-12-25T09:00:00'); x.anda('2026-12-25T09:02:00');
  x.poe('mensagens/z', { para: 'cli:ana', cpf: '1', tit: 'Plano ativo', txt: 'ok', d: '2026-12-25', h: '09:02' });
  const tr = o => ({ auto: true, lib: false, conf: false, criado: '2026-12-25', liberaEm: new Date(T('2026-12-25T09:30:00')).toISOString(), ...o }); x.poe('clientes/ana/treinos/auto', tr());
  await x.vai('2026-12-25T09:05:00'); assert.deepEqual(x.chaves(), ['a m:z']); await x.vai('2026-12-25T09:35:00'); assert.deepEqual(x.chaves().slice(1), ['a tre:auto:2026-12-25']);
  x.poe('clientes/ana/treinos/auto', tr({ conf: true, liberaEm: new Date(T('2026-12-25T09:38:00')).toISOString() })); await x.vai('2026-12-25T09:40:00'); assert.equal(x.saiu.length, 2);
});
test('treino importado do Next Fit: aviso de troca as 8h de 11/01/2027, uma vez; com treino do professor, nao', async () => {
  const c = { nome: 'Ana', cpf: '1', origem: 'Wellhub' }, nf = { nf: 7, nome: 'FB', criado: '2025-03-01', validade: '' };
  for (const [o, n] of [[{}, 1], [{ 'clientes/ana/treinos/p': { nome: 'Prof', criado: '2027-01-03' } }, 0]]) {
    const x = monta(base({ 'clientes/ana': c, 'clientes/ana/treinos/nf7': nf, ...o }), '2027-01-10T07:58:00'); for (const h of ['2027-01-10T07:58:00', '2027-01-10T08:03:00', '2027-01-11T07:58:00', '2027-01-11T08:03:00', '2027-01-11T08:08:00', '2027-01-12T07:58:00', '2027-01-12T08:03:00']) { await x.vai(h); if (h < '2027-01-11T08:00') assert.equal(x.saiu.length, 0); }
    assert.deepEqual(x.chaves(), n ? ['a trv:nf7:2027-01-10'] : []);
  }
});
test('aparelho que saiu e apagado; falha do servico tenta de novo', async () => {
  const x = monta(base({ 'automacoes/n': NIVER }), undefined, () => 410); await x.vai('2026-12-25T07:58:00'); assert.equal((await x.vai('2026-12-25T08:03:00')).removidos, 1); assert(!x.D['aparelhos/a']);
  let n = 0; const y = monta(base({ 'automacoes/n': NIVER }), undefined, () => (n++ ? 201 : 503)); await y.vai('2026-12-25T07:58:00'); assert.equal((await y.vai('2026-12-25T08:03:00')).avisos, 1);
});
test('duas chamadas juntas: so uma envia', async () => {
  const x = monta(base({ 'automacoes/n': NIVER })); await x.vai('2026-12-25T07:58:00'); x.anda('2026-12-25T08:03:00'); await Promise.all([x.av.rodar(), x.av.rodar()]); assert.equal(x.saiu.length, 1);
});
test('ligar: grava o aparelho do proprio aluno, no maximo 5, e recusa endereco estranho', async () => {
  const x = monta(base()); for (let i = 0; i < 7; i++) { x.anda('2026-12-25T10:0' + i + ':00'); await x.av.ligar({ sub: sub('c' + i), cid: 'bia' }, { cpf: '1' }); }
  const l = Object.values(x.D).filter(v => v.sub); assert.equal(l.length, 5); assert(l.every(v => v.cid === 'ana'));
  for (const e of ['http://fcm.googleapis.com/x', 'https://evil.com/x', 'https://fcm.googleapis.com.evil.com/x', 'https://169.254.169.254/x', 'https://fcm.googleapis.com:99/x']) assert(!inscricaoOk({ ...sub('a'), endpoint: e }), e);
  assert(inscricaoOk({ ...sub('a'), endpoint: 'https://web.push.apple.com/abc' })); await assert.rejects(x.av.ligar({}, { cpf: '1' }), { http: 400 });
});
test('porta: sem chave nao roda, sem login nao liga', async () => {
  const pede = async (av, o) => { let st, j; const r = { set() {}, status(s) { st = s; return r; }, json(v) { j = v; return r; }, end() { return r; } }; const h = o.h || {}; await porta(av, async t => (t === 'ok' ? { cpf: '1' } : t === 'prof' ? { equipe: true } : null), { publica: 'P', interna: 'K' }, () => {})({ method: 'POST', query: {}, get: k => h[k], ...o }, r); return [st, j]; };
  const av = { rodar: async () => ({ ok: true }), ligar: async () => ({ ok: true }) };
  assert.equal((await pede(null, { method: 'GET' }))[0], 503); assert.deepEqual(await pede(av, { method: 'GET' }), [200, { chave: 'P' }]);
  assert.equal((await pede(av, { query: { a: 'rodar' } }))[0], 403); assert.equal((await pede(av, { query: { a: 'rodar' }, h: { 'x-chave': 'K' } }))[0], 200);
  for (const [t, s] of [['', 401], ['Bearer x', 401], ['Bearer prof', 401], ['Bearer ok', 200]]) assert.equal((await pede(av, { h: { authorization: t } }))[0], s);
});
test('o aviso vai cifrado para o servico de notificacao', async () => {
  const wp = await import('web-push'), v = wp.generateVAPIDKeys(), e = crypto.createECDH('prime256v1'); e.generateKeys();
  const d = wp.generateRequestDetails({ endpoint: 'https://fcm.googleapis.com/fcm/send/a', keys: { p256dh: e.getPublicKey('base64url'), auth: crypto.randomBytes(16).toString('base64url') } }, 'segredo', { vapidDetails: { subject: 'https://thiagoduque84.github.io/3rexfit/', publicKey: v.publicKey, privateKey: v.privateKey } });
  assert(!d.body.includes('segredo')); assert.equal(await criarEnvio({ publica: 'x', privada: 'y' })(sub('a'), 'x'), 0);
});
/* As regras existem aqui e nas paginas. Este teste roda o codigo da pagina do aluno e exige as mesmas mensagens. */
test('mesmas mensagens que o app mostra', async () => {
  const L = fs.readFileSync(path.join(__dirname, '../aluno/index.html'), 'utf8').split('\n'), pega = (a, b) => { const i = L.findIndex(l => l.startsWith(a)), f = L.findIndex((l, n) => n >= i && l.startsWith(b)); assert(i > 0 && f >= i, a); return L.slice(i, f + 1).join('\n'); };
  const FIM = '2026-12-25T12:00:00', cod = ['const p2=n=>String(n).padStart(2,"0");let AP=null;const isM=m=>m==="musc";', pega('const ld=', 'const now='), pega('const fd=', 'const fd='), pega('const addD=', 'const addD='), pega('const S={', 'const S={'), pega('const cancOk', 'function cStat'), pega('const nPar', 'const dParc'), pega('const rPar', 'const rPar'), pega('function kList', 'const planosAtivos'), pega('const suspHoje', 'const suspHoje'), pega('const parc=', 'const parc='), pega('const pn=', 'const pn='), pega('const GAT=', 'function msgsCli').replace(/function msgsCli.*$/, ''), pega('function msgsCli', '  return out.sort')].join('\n');
  class Dt extends Date { constructor(...a) { a.length ? super(...a) : super(FIM); } }
  const k = (fim, o) => ({ planoId: 'p1', plano: 'PLUS', inicio: '2026-01-01', fim, ...o }), cli = {
    ana: ANA, venc: { nome: 'V', contratos: { a: k('2026-12-22') } }, renov: { nome: 'R', contratos: { a: k('2026-12-22'), b: k('2027-01-22') } }, canc: { nome: 'C', contratos: { a: k('2026-12-28', { cancelado: { data: '2026-12-01' } }) } },
    susp: { nome: 'S', contratos: { a: k('2026-12-28', { susp: [{ ini: '2026-12-20', fim: '2026-12-26' }] }) } }, well: { nome: 'W', origem: 'Wellhub', nascimento: '2000-12-25' }, well2: { nome: 'X', origem: 'Wellhub' }, volta: { nome: 'Y', contratos: { a: k('2026-12-22') } }, comprou: { nome: 'Z', origem: 'TotalPass', contratos: { a: k('2026-12-28') } }, saiu: { nome: 'K', origem: 'TotalPass', contratos: { a: k('2026-11-01') } }, novo: { nome: 'N', criado: '2026-12-23' }, amanha: { nome: 'M', nascimento: '1980-12-26' }, dia: { nome: 'D', contratos: { a: k('2026-12-25', { inicio: '2026-12-25', diaria: true }) } }, diaFoi: { nome: 'F', contratos: { a: k('2026-12-22', { inicio: '2026-12-22', diaria: true }) } }, diaVem: { nome: 'G', contratos: { a: k('2026-12-28', { inicio: '2026-12-28', diaria: true }) } }, antigo: { nome: 'O', contrato: { venda: 'z', ...k('2026-12-28') } } };
  const aut = { n: NIVER, c: { gat: 'cadastro', dias: 2 }, v3: { gat: 'vence', dias: 3 }, v2: { gat: 'vence', dias: 2 }, x: { gat: 'vencido', dias: 3 }, d1: { gat: 'data', data: '2026-12-25', pub: 'todos' }, d2: { gat: 'data', data: '2026-12-25', pub: 'ativos' }, d3: { gat: 'data', data: '2026-12-25', pub: 'plano:p1' }, d4: { gat: 'data', data: '2026-12-25', pub: 'mod:musc' }, d5: { gat: 'data', data: '2026-12-26', pub: 'todos' }, off: { gat: 'aniv', on: false } };
  for (const a in aut) aut[a] = { on: true, hora: '09:00', tit: '{nome} {plano} {vencimento}', txt: a, criado: '2026-01-01 08:00', ...aut[a] };
  const pla = { p1: { nome: 'PLUS', mods: ['musc'] } }, chk = { q: { cid: 'well2' }, q2: { cid: 'volta', origem: 'TotalPass' }, q3: { cid: 'venc' } }, cx = vm.createContext({ Date: Dt });
  const noApp = JSON.parse(vm.runInContext(cod + `;(d=>{Object.assign(S,{pla:d.pla,aut:d.aut,chk:d.chk});for(const i in d.cli)S.cli[i]=deco(d.cli[i],i);return JSON.stringify(Object.keys(S.cli).flatMap(i=>msgsCli(i).filter(m=>m.d===today()).map(m=>[i,m.key,m.tit,m.txt].join('|'))).sort())})(${JSON.stringify({ pla, aut, chk, cli })})`, cx));
  const docs = { 'planos/p1': pla.p1, 'checkins/2026-12-25': { lista: chk } }; for (const a in aut) docs['automacoes/' + a] = aut[a]; for (const c in cli) { docs['clientes/' + c] = cli[c]; docs['aparelhos/' + c] = { cid: c, em: 1, sub: sub(c) }; }
  const x = monta(docs); await x.vai('2026-12-25T00:01:00'); await x.vai('2026-12-25T08:30:00'); await x.vai(FIM);
  assert(noApp.length > 20); assert.deepEqual(x.saiu.map(([c, m]) => [c, m.k, m.tit, m.txt].join('|')).sort(), noApp);
});
