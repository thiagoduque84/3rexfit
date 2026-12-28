'use strict';
const test = require('node:test'), assert = require('node:assert');
const { criar, porta, senhaDe } = require('./acesso');
const CPF = '11111111111', EM = CPF + '@aluno.3rexfit.app';
function monta(users = {}, docs = {}) {
  const D = { 'clientes/ana': { cpf: CPF, nascimento: '1990-03-05' }, ...docs }, U = { ...users }; let n = 0, hora = 1e6;
  const snap = p => ({ id: p.split('/').pop(), exists: !!D[p], data: () => D[p] });
  const doc = p => ({ p, get: async () => snap(p), set: async v => { D[p] = v; } });
  const db = { doc, collection: c => ({ where: (k, _, v) => ({ limit: () => ({ get: async () => ({ docs: Object.keys(D).filter(p => p.startsWith(c + '/') && D[p][k] === v).map(snap) }) }) }) }),
    runTransaction: f => f({ get: async r => snap(r.p), set: (r, v) => { D[r.p] = v; } }) };
  const auth = {
    getUserByEmail: async e => { const u = Object.entries(U).find(([, x]) => x.email === e); if (!u) throw Object.assign(new Error(), { code: 'auth/user-not-found' }); return { uid: u[0] }; },
    createUser: async o => { const uid = 'novo' + ++n; U[uid] = o; return { uid }; }, updateUser: async (i, o) => { Object.assign(U[i], o); }, deleteUser: async i => { delete U[i]; } };
  return { D, U, passa: m => { hora += m * 60000; }, entrar: criar({ db, auth, agora: () => hora }) };
}
test('chave da conta continua sendo DDMMAA', () => { assert.equal(senhaDe('1990-03-05'), '050390'); assert.equal(senhaDe(''), ''); assert.equal(senhaDe(undefined), ''); });
test('primeiro acesso certo cria a conta e libera', async () => {
  const x = monta(); assert.deepEqual(await x.entrar({ cpf: CPF, senha: '050390' }), { ok: true });
  assert.deepEqual(x.U, { novo1: { email: EM, password: '050390' } }); assert.equal(x.D['acessos/novo1'].cid, 'ana');
});
test('data errada, CPF sem cadastro e cadastro sem data: mesma resposta e nada criado', async () => {
  for (const [cpf, senha, docs] of [[CPF, '010101'], ['99999999999', '050390'], [CPF, '050390', { 'clientes/ana': { cpf: CPF } }]]) {
    const x = monta({}, docs); await assert.rejects(x.entrar({ cpf, senha }), { http: 403, message: /CPF ou senha incorretos/ }); assert.deepEqual(x.U, {});
  }
  for (const b of [{}, { cpf: { a: 1 }, senha: '050390' }, { cpf: CPF, senha: '' }]) await assert.rejects(monta().entrar(b), { http: 400 });
});
test('conta nunca conferida e trocada por uma nova', async () => {
  const x = monta({ velha: { email: EM, password: 'outra1' } }); await x.entrar({ cpf: CPF, senha: '050390' });
  assert.deepEqual(Object.keys(x.U), ['novo1']); assert(!x.D['acessos/velha']);
});
test('data corrigida no cadastro: mantem a conta e atualiza a senha', async () => {
  const x = monta({ u1: { email: EM, password: '010190' } }, { 'acessos/u1': { cid: 'ana' } }); await x.entrar({ cpf: CPF, senha: '050390' });
  assert.equal(x.U.u1.password, '050390'); assert.equal(Object.keys(x.U).length, 1);
});
test('limite de tentativas, e libera depois da espera', async () => {
  const x = monta(); for (let i = 0; i < 6; i++) await assert.rejects(x.entrar({ cpf: CPF, senha: '010101' }), { http: 403 });
  await assert.rejects(x.entrar({ cpf: CPF, senha: '050390' }), { http: 429 }); x.passa(31); assert((await x.entrar({ cpf: CPF, senha: '050390' })).ok);
});
test('porta nao mostra erro interno', async () => {
  let st, j; const resp = { set() {}, status(s) { st = s; return this; }, json(x) { j = x; return this; }, end() { return this; } };
  await porta(async () => { throw new Error('segredo'); }, async () => {}, () => {})({ method: 'POST', body: {} }, resp); assert.equal(st, 500); assert(!JSON.stringify(j).includes('segredo'));
});
