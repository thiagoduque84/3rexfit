'use strict';
const test = require('node:test'), assert = require('node:assert');
const { criar, porta } = require('./professor');
const pega = (o, k) => k.split('.').reduce((x, y) => x?.[y], o), APAGA = { apaga: 1 };
function monta() {
  const D = {}, U = {}; let n = 0;
  const mg = (a, b) => { for (const k in b) if (b[k]?.apaga) delete a[k]; else a[k] = b[k] && typeof b[k] === 'object' && !Array.isArray(b[k]) ? mg(a[k] || {}, b[k]) : b[k]; return a; };
  const snap = p => ({ id: p.split('/').pop(), exists: !!D[p], data: () => D[p] && structuredClone(D[p]) }), set = (p, v, o) => { D[p] = o?.merge ? mg(D[p] || {}, structuredClone(v)) : structuredClone(v); };
  const doc = p => ({ p, get: async () => snap(p), set: async (v, o) => set(p, v, o), delete: async () => { delete D[p]; } });
  const op = { '==': (a, b) => a === b, '<': (a, b) => a < b, '>=': (a, b) => a >= b };
  const col = (c, f = () => true) => ({ limit: () => col(c, f), orderBy: () => col(c, f), select: () => col(c, f), where: (k, o, v) => col(c, x => pega(x, k) !== undefined && op[o](pega(x, k), v)), get: async () => ({ docs: Object.keys(D).filter(p => p.startsWith(c + '/') && f(D[p])).map(snap) }) });
  const db = { doc, collection: c => col(c), runTransaction: f => f({ get: async x => x.p ? snap(x.p) : x.get(), set: (x, v, o) => set(x.p, v, o), update: (x, v) => { for (const k in v) if (v[k] === APAGA) delete D[x.p][k]; else D[x.p][k] = structuredClone(v[k]); } }) };
  const auth = { getUserByEmail: async e => { const u = Object.entries(U).find(([, x]) => x.email === e); if (!u) throw Object.assign(new Error(), { code: 'auth/user-not-found' }); return { uid: u[0] }; }, createUser: async o => { const uid = 'u' + ++n; U[uid] = o; return { uid }; }, updateUser: async (i, o) => { Object.assign(U[i], o); }, deleteUser: async i => { delete U[i]; } };
  Object.assign(D, { 'modalidades/pilates': { nome: 'Pilates' }, 'modalidades/cross': { nome: 'Cross' }, 'planos/pm': { nome: 'PILATES 2X - Manhã', mods: ['pilates'], lim: { pilates: 2 } }, 'planos/pt': { nome: 'PILATES 2X - Tarde/Noite', mods: ['pilates'], lim: { pilates: 2 } }, 'planos/cr': { nome: 'LITE', mods: ['cross'] } });
  for (const h of ['07:00', '08:00', '18:30']) D['aulas/p' + h.slice(0, 2)] = { mod: 'pilates', hora: h, fim: '', dias: [1, 2, 3, 4], vagas: 4 }; D['aulas/x'] = { mod: 'cross', hora: '07:00', dias: [1], vagas: 9 };
  const al = (i, fim, fixo, pl = 'pm', x = {}) => { D['clientes/' + i] = { nome: i, cpf: '111', telefone: '(27) 99999-0000', contratos: { k: { planoId: pl, plano: D['planos/' + pl].nome, inicio: '2026-11-01', fim, ...x } }, ...(fixo ? { fixo: { hora: fixo[0], dias: fixo[1], desde: '2026-11-01' } } : {}) }; };
  const S = criar({ db, auth, APAGA, agora: () => new Date('2026-12-29T10:00:00-03:00') }), M = { uid: 'pm', nome: 'Manhã', turno: 'm' }; // terca-feira
  return { D, U, S, M, al, ...S.doProf, ...S.daEquipe };
}
const dia = (v, d) => v.dias.find(x => x.d === d), turma = (v, d, h) => dia(v, d).turmas.find(x => x.hora === h);
test('agenda: so o turno, com dias que faltam, vencido, bloqueado 10 dias e inativo', async () => {
  const x = monta(); x.al('ativa', '2027-01-10', ['07:00', [2, 4]]); x.al('venceuontem', '2026-12-28', ['07:00', [2, 4]]); x.al('ultimo', '2026-12-18', ['07:00', [2, 4]]); x.al('saiu', '2026-12-17', ['07:00', [2, 4]]); x.al('tarde', '2027-01-10', ['18:30', [2, 4]], 'pt'); x.al('antigo', '2026-10-01', ['07:00', [2, 4]]);
  const v = await x.ver(x.M), t = turma(v, '2026-12-29', '07:00'), a = i => v.al.find(y => y.cid === i);
  assert.deepEqual(t.al.sort(), ['ativa', 'ultimo', 'venceuontem']); assert.deepEqual(v.dias.map(y => y.d), ['2026-12-29', '2026-12-30', '2026-12-31', '2027-01-04']); assert.ok(v.dias.every(d => d.turmas.every(y => y.hora < '12')));
  assert.equal(a('ativa').n, 12); assert.equal(a('venceuontem').st, 'venceu'); assert.equal(a('ultimo').st, 'bloq'); assert.equal(a('ultimo').n, -11); assert.equal(a('ultimo').sai, 1);
  assert.deepEqual(v.avisos.map(y => [y.cid, y.fora]), [['saiu', '2026-12-29']]); // o antigo nao vira aviso
  assert.equal(a('ativa').zap, '5527999990000'); assert.ok(!/cpf|"111"/.test(JSON.stringify(v))); // o CPF nunca sai
  await x.ciente(x.M, { cid: 'saiu', fora: '2026-12-29' }); assert.equal((await x.ver(x.D['professores/pm'] && { ...x.M, ...x.D['professores/pm'] })).avisos.length, 0);
});
test('encerrado pela equipe avisa, suspenso fica, feriado e reposicao aparecem', async () => {
  const x = monta(); x.al('enc', '2027-01-20', ['07:00', [2, 4]], 'pm', { cancelado: { data: '2026-12-27' } }); x.al('susp', '2027-01-20', ['07:00', [2, 4]], 'pm', { susp: [{ ini: '2026-12-20', fim: '2027-01-05' }] });
  x.D['diasEspeciais/2026-12-31'] = { nome: 'Véspera', fechado: true, aulas: [] }; x.D['agenda/2026-12-29'] = { lista: { a: { aula: 'p07', nome: 'Visita', exp: true }, 'fx-susp-0700': { aula: '', fora: 'p07', cid: 'susp', nome: 'susp', pres: '' } } };
  const v = await x.ver(x.M), t = turma(v, '2026-12-29', '07:00'); assert.equal(v.avisos[0].encerrou, true); assert.equal(v.al[0].st, 'susp'); assert.deepEqual(t.fora, ['susp']); assert.deepEqual(t.avulsos, [{ id: 'a', nome: 'Visita', exp: true, pres: '' }]); assert.match(dia(v, '2026-12-31').aviso, /fechada · Véspera/);
});
test('lista para incluir: ativos do turno, com ou sem horario', async () => {
  const x = monta(); x.al('b', '2027-01-10'); x.al('a', '2027-01-10', ['07:00', [2, 4]]); x.al('bloq', '2026-12-20'); x.al('tarde', '2027-01-10', null, 'pt'); x.al('cross', '2027-01-10', null, 'cr');
  const l = (await x.alunos(x.M)).al; assert.deepEqual(l.map(y => y.cid), ['a', 'b']); assert.ok(!/27/.test(JSON.stringify(l).replace(/2027/g, ''))); // telefone so de quem esta na agenda
});
test('incluir, remanejar e tirar mudam o mesmo cadastro do sistema e ficam anotados', async () => {
  const x = monta(); x.al('a', '2027-01-10'); await x.mudar(x.M, { cid: 'a', hora: '07:00', dias: [4, 2] }); assert.deepEqual(x.D['clientes/a'].fixo, { hora: '07:00', dias: [2, 4], desde: '2026-12-29' });
  await x.mudar(x.M, { cid: 'a', hora: '08:00', dias: [1, 3] }); assert.equal(x.D['clientes/a'].fixo.hora, '08:00'); await x.tirar(x.M, { cid: 'a' }); assert.equal('fixo' in x.D['clientes/a'], false);
  assert.deepEqual(Object.keys(x.D).filter(k => k.startsWith('professoresLog/')).map(k => x.D[k].oque), ['incluiu em Ter e Qui às 07:00', 'mudou de Ter e Qui às 07:00 para Seg e Qua às 08:00', 'tirou de Seg e Qua às 08:00']);
});
test('recusas: turno, dias do plano, inativo, lotado so no sexto', async () => {
  const x = monta(), vai = (cid, hora, dias) => x.mudar(x.M, { cid, hora, dias }); x.al('a', '2027-01-10'); x.al('t', '2027-01-10', ['18:30', [1, 2]], 'pt'); x.al('ina', '2026-12-01'); for (const i of [1, 2, 3, 4]) x.al('o' + i, '2027-01-10', ['07:00', [2, 4]]);
  await assert.rejects(vai('a', '18:30', [2, 4]), /turno/); await assert.rejects(vai('t', '07:00', [2, 4]), /tarde e noite/); await assert.rejects(x.tirar(x.M, { cid: 't' }), /outro turno/); await assert.rejects(vai('a', '07:00', [2]), /2x/); await assert.rejects(vai('a', '07:00', [2, 5]), /Sex/); await assert.rejects(vai('ina', '07:00', [2, 4]), /não está ativo/);
  await vai('a', '07:00', [2, 4]); x.al('b', '2027-01-10'); await assert.rejects(vai('b', '07:00', [2, 3]), /lotado em Ter/); await vai('b', '07:00', [1, 3]);
});
test('logins: cria, troca senha, nao repete, e derruba conta criada por fora', async () => {
  const x = monta(); x.U.fora = { email: 'bia@prof.3rexfit.app', password: 'xxxxxx' }; const { uid } = await x.conta({ nome: 'Bia', login: 'Bia', senha: 'abc123', turno: 'm' }); assert.equal(x.U.fora, undefined); assert.equal(x.U[uid].password, 'abc123');
  await assert.rejects(x.conta({ nome: 'Outra', login: 'bia', senha: 'abc123', turno: 't' }), /Já existe/); await assert.rejects(x.conta({ nome: 'Lu', login: 'a b', senha: 'abc123', turno: 't' }), /login/); await assert.rejects(x.conta({ nome: 'Lu', login: 'lua', senha: '1', turno: 't' }), /senha/);
  await x.conta({ uid, nome: 'Bia', login: 'bia', turno: 't' }); assert.equal(x.U[uid].password, 'abc123'); assert.equal(x.D['professores/' + uid].turno, 't'); assert.ok(!JSON.stringify(await x.contas()).includes('abc123'));
  await x.contaTirar({ uid }); assert.deepEqual([x.U, x.D['professores/' + uid]], [{}, undefined]);
});
test('porta: aluno e professor nao entram na parte da equipe, e sem login nada sai', async () => {
  const x = monta(); x.D['professores/pp'] = { nome: 'P', turno: 'm' }; const h = porta(x.S, { cracha: async t => { if (t === 'p') return { uid: 'pp' }; if (t === 'aluno') return { uid: 'al' }; throw 1; }, quemE: async t => t === 'eq' ? { equipe: true } : t === 'aluno' ? { cpf: '1' } : null, log() {} });
  const chama = async (a, tk) => { let st; const r = { set() {}, status(s) { st = s; return this; }, json() { return this; }, end() { return this; } }; await h({ method: 'POST', query: { a }, body: {}, get: k => k === 'authorization' ? 'Bearer ' + tk : '' }, r); return st; };
  assert.deepEqual([await chama('ver', 'p'), await chama('ver', 'aluno'), await chama('ver', ''), await chama('contas', 'p'), await chama('contas', 'aluno'), await chama('contas', 'eq'), await chama('constructor', 'eq')], [200, 401, 401, 401, 401, 200, 404]);
});
test('presenca: qualquer turma do turno, vai para a agenda e o check-in, e desfaz', async () => {
  const x = monta(); x.al('a', '2027-01-10', ['08:00', [2, 4]]); x.al('b', '2027-01-10', ['08:00', [2, 4]]); x.al('c', '2027-01-10', ['07:00', [2, 4]]); x.al('t', '2027-01-10', ['18:30', [2, 4]], 'pt'); const D = x.D, H = '2026-12-29';
  const vai = (cid, aula, d = H, on = true) => x.presenca(x.M, { cid, aula, d, on });
  D['agenda/' + H] = { lista: { r1: { aula: 'p08', cid: 'z', nome: 'Reposição' }, v1: { aula: 'p08', nome: 'Visita', exp: true, lid: 'L' }, w1: { aula: 'p08', cid: 'w', nome: 'Well', wh: 'x' }, m1: { aula: 'x', cid: 'm', nome: 'Outra' } } }; D['leads/L'] = { aulas: { v1: { aula: 'p08' } } };
  assert.equal((await vai('a', 'p08')).pres, '08:00'); await vai('a', 'p08'); // a aula ja acabou as 9h: vale o horario dela
  assert.deepEqual(D['agenda/' + H].lista['fx-a-0800'], { aula: 'p08', cid: 'a', nome: 'a', fixo: true, pres: '08:00', presVia: 'professor' });
  assert.deepEqual(D['agenda/' + H].chamada, { p08: { hora: '08:00', por: 'Manhã', al: { a: 'a', b: 'b' } } });
  assert.deepEqual(D['checkins/' + H].lista, { 'pf-a-0800': { cid: 'a', nome: 'a', hora: '08:00', origem: 'Particular', via: 'professor', mod: 'pilates' } });
  await vai('c', 'p07'); let tu = turma(await x.ver(x.M), H, '08:00'); assert.deepEqual(tu.pres, { a: '08:00' }); assert.deepEqual(tu.al.sort(), ['a', 'b']);
  for (const id of ['r1', 'v1', 'w1']) await x.presenca(x.M, { id, aula: 'p08', d: H, on: true }); assert.equal(D['leads/L'].aulas.v1.pres, '08:00'); assert.deepEqual(Object.keys(D['checkins/' + H].lista).sort(), ['pf-a-0800', 'pf-c-0700', 'pf-z-0800']);
  await vai('a', 'p08', H, false); await x.presenca(x.M, { id: 'v1', aula: 'p08', d: H, on: false }); assert.equal(D['agenda/' + H].lista['fx-a-0800'], undefined); assert.equal(D['checkins/' + H].lista['pf-a-0800'], undefined); assert.deepEqual(D['agenda/' + H].lista.v1, { aula: 'p08', nome: 'Visita', exp: true, lid: 'L' });
  await assert.rejects(vai('t', 'p18'), /não acontece/); await assert.rejects(x.presenca(x.M, { id: 'm1', aula: 'x', d: H, on: true }), /não acontece/); await assert.rejects(vai('c', 'p08'), /não está nesta turma/); await assert.rejects(vai('a', 'p08', '2026-12-31'), /não começou/); await assert.rejects(vai('a', 'p08', '2026-12-21'), /últimos 7/);
  await assert.rejects(x.presenca({ ...x.M, turno: 't' }, { cid: 't', aula: 'p18', d: H, on: true }), /não começou/);
});
test('presenca: dia que passou, check-in que ja existia e mudanca de horario depois da aula', async () => {
  const x = monta(), D = x.D, H = '2026-12-29'; x.al('a', '2027-01-10', ['07:00', [2, 4]]); D['checkins/' + H] = { lista: { q: { cid: 'a', nome: 'a', hora: '06:50', via: 'app', mod: 'pilates' } } };
  await x.presenca(x.M, { cid: 'a', aula: 'p07', d: '2026-12-24', on: true }); const v = await x.ver(x.M); assert.deepEqual(v.antes.map(y => y.d), ['2026-12-22', '2026-12-23', '2026-12-24', '2026-12-28']); assert.deepEqual(v.antes[2].turmas[0].pres, { a: '07:00' });
  await x.presenca(x.M, { cid: 'a', aula: 'p07', d: H, on: true }); assert.deepEqual(Object.keys(D['checkins/' + H].lista), ['q']);
  await x.mudar(x.M, { cid: 'a', hora: '08:00', dias: [2, 4] }); assert.equal(D['clientes/a'].fixo.desde, '2026-12-30'); assert.deepEqual(turma(await x.ver(x.M), H, '08:00').al, []);
  D['agenda/' + H].lista['fx-a-0700'].presVia = ''; await assert.rejects(x.presenca(x.M, { cid: 'a', aula: 'p07', d: H, on: false }), /recepção/);
});
