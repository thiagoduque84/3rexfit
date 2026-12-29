'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path'), T = require('./treino');
test('montador igual ao das tres paginas', () => {
  const b = fs.readFileSync(path.join(__dirname, 'treino.js'), 'utf8').split(/\/\*<\/?montador>\*\/\n/)[1]; assert(b.length > 15000);
  for (const p of ['index.html', 'aluno/index.html', 'pro/index.html']) assert(fs.readFileSync(path.join(__dirname, '..', p), 'utf8').includes(b), p + ': o montador mudou em um lugar só');
});
test('todo treino respeita nivel, dor, tempo e saude', () => {
  const M = Object.fromEntries(Object.values(T.TG).flat().map(([n, a, b]) => [n, [a, b]]));
  for (const niv of 'abc') for (const obj of ['emag', 'massa', 'forca', 'saude']) for (const dias of '123456') for (const foco of ['tudo', 'inf', 'sup']) for (const dor of [['nao'], ['j'], ['l', 'o']]) for (const sau of ['nao', 'pres']) for (let k = 1; k <= 6; k++)
    for (const s of T.montaTreino({ niv, obj, dias, foco, dor, sau: [sau] }, [], { nv: niv, k }, 30).sessoes) {
      const m = T.tTempo(s.ex), q = [niv, obj, dias, foco, dor, sau, k].join(); assert(m >= 45 && m <= 57, q + ' ' + m); assert.equal(new Set(s.ex.map(e => e.n)).size, s.ex.length, q);
      for (const e of s.ex) { assert(M[e.n][0].includes(niv) && !dor.some(d => M[e.n][1].includes(d)), q + e.n); if (sau !== 'nao') assert(!e.bs && !e.tc, q); }
      const g = {}; s.ex.forEach((e, i) => e.bs && (g[e.bs] ||= []).push(i)); for (const l of Object.values(g)) assert(l.length > 1 && l.length < 4 && l.at(-1) - l[0] === l.length - 1 && +s.ex[l.at(-1)].i > 0, q);
    }
});
test('sobe de nivel: primeiro bi-set no iniciante, mais bi-sets no intermediario, fases no avancado', () => {
  const r = { obj: 'massa', dias: '3', foco: 'tudo', dor: ['nao'], sau: ['nao'] }, bi = (nv, k) => T.montaTreino({ ...r, niv: nv }, [], { nv, k }, 30).sessoes.reduce((s, x) => s + new Set(x.ex.map(e => e.bs).filter(Boolean)).size, 0);
  assert.equal(bi('a', 1), 0); assert(bi('a', 3) > 0); assert(bi('b', 3) > bi('b', 1)); const o = k => T.montaTreino({ ...r, niv: 'c' }, [], { nv: 'c', k }, 30).obs; assert.match(o(1), /volume/); assert.match(o(2), /força/); assert.match(o(3), /intensidade.*Tri-set/); assert.match(o(4), /volume/);
});
test('le as respostas em numero ou por escrito', () => {
  for (const [k, t, v, cap] of [['freq', '1', 'bem'], ['freq', 'vim pouco', 'pouco'], ['freq', 'mais ou menos', 'meio'], ['sent', 'fácil demais', 'leve'], ['obj', 'quero emagrecer', 'emag'], ['dias', '4x', '4'], ['dias', 'quatro', '4'], ['dias', '6', undefined, 5], ['dor', '2 e 4', ['j', 'o']], ['dor', 'não', ['nao']], ['dor', 'não, só o joelho', ['j']], ['dor', 'tornozelo', ['x']], ['sau', 'nenhuma', ['nao']], ['sau', 'pressão alta', ['pres']], ['sau', 'diabetes', ['x']], ['sent', '9', undefined], ['dor', 'batata', undefined], ['igual', 'mudar', 'nao'], ['antes', 'sim', 'sim'], ['niv', 'dois', 'b']]) assert.deepEqual(T.ler(k, t, cap), v, k + ': ' + t);
  for (const [t, v] of [['quero trocar meu treino', true], ['posso trocar o treino?', true], ['troca meu treino aí', true], ['quero um treino novo', true], ['meu treino venceu', true], ['quando troca o treino?', false], ['quero trocar o horário do treino', false], ['trocar um exercício do treino', false], ['qual o treino de hoje?', false], ['quero mudar de plano', false]]) assert.equal(T.querTroca(t), v, t);
});
test('encerramento programado: vale ate o ultimo dia e encerra sozinho', () => {
  const c = { contratos: { a: { planoId: 'p', inicio: '2026-12-01', fim: '2026-12-26', cancelado: { data: '2026-12-27', prog: true } } } }, p = { p: { mods: ['musc'] } };
  assert.equal(T.musculacao(c, p, '2026-12-26').ok, true); assert.equal(T.musculacao(c, p, '2026-12-27').semPlano, true);
});
/* Treinos importados do Next Fit: troca liberada pelo aluno a partir de 11/01/2027. */
const NF = o => ['nf1', { nf: 1, nome: '3REX - FB - A/B', nivel: 'Avançado', criado: '2025-03-01', validade: '', sessoes: [{ nome: 'A', ex: [{ n: 'Leg horizontal', s: '3', r: '10', c: '', i: '40', o: '' }] }], ...o }];
const AUTO = ['auto', { auto: true, lib: true, nome: 'Treino A', criado: '2027-01-12', validade: '2027-02-11', sessoes: [] }], ESP = ['auto', { ...AUTO[1], lib: false, conf: true }], PROF = ['p', { nome: 'Do professor', criado: '2027-01-02', validade: '2027-03-02', sessoes: [] }];
const ISO = d => d + 'T15:00:00.000Z', vale = (l, d) => T.vigentes(l, ISO(d)).map(([i, x]) => [i, !!x.trc, x.validade]);
test('importado: vale ate 10/01/2027, o novo entra no lugar e o do professor tira a troca', () => {
  assert.deepEqual(vale([NF()], '2027-01-10'), [['nf1', true, '2027-01-10']]); assert.deepEqual(vale([NF({ validade: '2027-02-01' })], '2027-01-10'), [['nf1', true, '2027-02-01']]);
  assert.deepEqual(vale([NF(), ESP], '2027-01-12'), [['nf1', true, '2027-01-10']]); assert.deepEqual(vale([NF(), AUTO], '2027-01-12'), [['auto', false, '2027-02-11']]);
  assert.deepEqual(vale([NF(), PROF], '2027-01-12'), [['nf1', false, ''], ['p', false, '2027-03-02']]); assert.deepEqual(vale([PROF], '2027-03-12'), [['p', false, '2027-03-02']]);
});
test('importado: antes do dia 11 a conversa diz a data; depois faz o questionario completo', () => {
  const c = { origem: 'Wellhub', nascimento: '1990-01-01' }, ini = (dia, o) => T.comecar({ c, lista: [NF()], planos: {}, dia, iso: ISO(dia), ...o });
  let z = ini('2027-01-10'); assert(!z.ficha && !z.passar); assert.match(z.diz, /11\/01\/2027/); assert.equal(ini('2027-01-10', { dor: true }).passar, true);
  z = ini('2027-01-11'); assert.deepEqual(z.ficha.args.passos, ['freq', 'sent', 'niv', 'obj', 'dias', 'foco', 'dor', 'sau']);
  let f = z.ficha, p; for (const r of ['1', '2', '2', '2', '4', '1', '1', '1']) { p = T.passo(f, r); f = p.ficha; } assert.equal(p.pronto.niv, 'b');
  const m = dor => T.montar({ r: { ...p.pronto, dor }, c, lista: [NF()], dia: '2027-01-11', hora: '10:00', agora: new Date(ISO('2027-01-11')), min: 120, cedo: false });
  assert.equal(m(['nao']).x.validade, '2027-02-10'); assert.equal(m(['nao']).x.nivel, 'Intermediário'); assert.equal(m(['nao']).conf.length, 0); assert.deepEqual(m(['j']).conf, ['dor ou lesão']);
  assert.equal(T.comecar({ c, lista: [NF(), PROF], planos: {}, dia: '2027-01-12', iso: ISO('2027-01-12') }).passar, true);
});
test('paginas: mesma regra de vigencia e troca do servidor', () => {
  for (const p of ['index.html', 'aluno/index.html', 'pro/index.html']) for (const dia of ['2027-01-10', '2027-01-11', '2027-01-12']) {
    const s = fs.readFileSync(path.join(__dirname, '..', p), 'utf8'), cod = s.slice(s.indexOf('const tEspera='), s.indexOf('function trocaBox')).replace(/const tVal=.*/, '');
    const g = new Function('today', 'Date', cod + ';return{tVis,tVenc}')(() => dia, class extends Date { constructor(...a) { a.length ? super(...a) : super(ISO(dia)); } });
    for (const l of [[NF()], [NF(), AUTO], [NF(), ESP], [NF(), PROF], [PROF], [AUTO]]) { const o = Object.fromEntries(l), sit = T.situacao(l, dia, ISO(dia)); assert.deepEqual(g.tVis(o), Object.fromEntries(T.vigentes(l, ISO(dia))), p); assert.equal(g.tVenc(o)?.[0], sit.auto && !sit.cedo ? sit.auto[0] : undefined, p + dia); }
  }
});

/* treino novo a partir do atual */
const EX = (n, s = '3', r = '12', i = '45', x = {}) => ({ n, s, r, c: '', i, o: '', ...x });
const ATUAL = () => ({ nome: 'Treino', nf: 1, nivel: 'Intermediário', sessoes: [
  { nome: 'A', ex: [EX('Supino Reto - Barra', '4', '10', '60', { c: '20kg' }), EX('Supino inclinado máquina'), EX('Voador'), EX('Tríceps corda'), EX('Tríceps francês'), EX('Elevação lateral')] },
  { nome: 'B', ex: [EX('Leg horizontal', '4'), EX('Agachamento no Smith'), EX('Cadeira extensora'), EX('Mesa flexora'), EX('Máquina Glúteo'), EX('Panturrilha em pé', '4', '15'), EX('Esteira', '1', '10 min', '')] },
  { nome: 'C', ex: [EX('Puxada frente', '4'), EX('Remada baixa'), EX('Remada curvada'), EX('Rosca direta', '3', '12', '45', { o: 'cotovelo parado' }), EX('Rosca martelo')] }] });
const RB = { exp: 'atual', niv: 'b', obj: 'massa', dias: '3', foco: 'tudo', dor: ['nao'], sau: ['nao'], freq: 'bem', sent: 'certo' };
const nomes = x => x.sessoes.flatMap(s => s.ex.map(e => e.n)), series = x => x.sessoes.flatMap(s => s.ex).reduce((t, e) => t + +e.s, 0);

test('o treino novo e outra serie, com a mesma divisao e os mesmos musculos, e avanca', () => {
  const at = ATUAL(), copia = JSON.stringify(at), x = T.montaTreino(RB, at, { nv: 'b', k: 1 }, 30), g = s => [...new Set(s.ex.map(e => T.tGrupo(e.n)).filter(Boolean))];
  assert.equal(JSON.stringify(at), copia, 'nao mexe no treino atual'); assert.deepEqual(x.sessoes.map(s => s.nome), ['A', 'B', 'C']);
  at.sessoes.forEach((s, i) => { for (const m of g(s)) assert(g(x.sessoes[i]).includes(m), s.nome + ' ' + m); });
  assert(x.evo.troca >= 15, JSON.stringify(x.evo)); assert(series(x) > series(at)); assert(x.sessoes.some(s => s.ex.some(e => e.bs))); assert.match(x.obs, /a partir do seu treino anterior/);
});
test('forca: o principal do dia fica, com a carga; o resto muda', () => {
  const x = T.montaTreino({ ...RB, obj: 'forca' }, ATUAL(), { nv: 'b', k: 1 }, 30); for (const n of ['Supino Reto - Barra', 'Leg horizontal', 'Puxada frente']) assert(nomes(x).includes(n), n);
  assert.equal(x.sessoes[0].ex[0].c, '20kg'); assert(x.evo.fica <= 5, JSON.stringify(x.evo));
});
test('achou pesado ou veio pouco: troca, sem aumentar', () => {
  const at = ATUAL(), p = T.montaTreino({ ...RB, sent: 'pesado' }, at, { nv: 'b', k: 1 }, 30), q = T.montaTreino({ ...RB, freq: 'pouco' }, at, { nv: 'b', k: 1 }, 30);
  assert(series(p) < series(at)); assert(series(q) <= series(at)); assert.match(p.obs, /mais leve/); for (const x of [p, q]) { assert.equal(nomes(x).length, nomes(at).length); assert(x.evo.troca >= 15); }
});
test('dor tira o que machuca, inclusive com nome do Next Fit', () => {
  const j = nomes(T.montaTreino({ ...RB, dor: ['j'] }, ATUAL(), { nv: 'b', k: 1 }, 30)).join('|'); assert.doesNotMatch(j, /Agachamento|extensora/i); assert.match(j, /Flexora/i);
  assert.doesNotMatch(nomes(T.montaTreino({ ...RB, dor: ['o'] }, ATUAL(), { nv: 'b', k: 1 }, 30)).join('|'), /Supino|Elevação Lateral|francês/i);
});
test('monta do zero quando o atual nao serve de base', () => {
  assert(T.tServe(ATUAL(), 3, 'tudo')); assert(!T.tServe(ATUAL(), 1, 'tudo')); assert(!T.tServe(ATUAL(), 6, 'tudo')); assert(!T.tServe(null, 3)); assert(!T.tServe({ sessoes: [{ nome: 'A', ex: [EX('Bike'), EX('Corrida')] }] }, 1));
  assert(!T.tServe({ sessoes: [ATUAL().sessoes[1]] }, 1, 'sup')); assert.equal(T.montaTreino({ ...RB, dias: '6' }, ATUAL(), { nv: 'b', k: 1 }, 30).evo, undefined);
});
test('trocas seguidas, em todos os perfis: treino sempre inteiro', () => {
  let n = 0, fica = 0, tot = 0, muito = 0, pior = [0]; for (const niv of 'abc') for (const obj of ['emag', 'massa', 'forca', 'saude']) for (const dias of ['1', '2', '3', '4', '5', '6']) for (const foco of ['tudo', 'inf', 'sup']) for (const dor of [['nao'], ['j'], ['l'], ['o'], ['j', 'l', 'o']]) for (const [sau, freq, sent] of [['nao', 'bem', 'certo'], ['nao', 'bem', 'leve'], ['nao', 'pouco', 'pesado'], ['pres', 'meio', 'certo']]) for (const base of [null, ATUAL()]) {
    const r = { niv, obj, dias, foco, dor, sau: [sau], freq, sent }; let ev = { nv: niv, k: 1 }, at = base;
    for (let m = 0; m < 4; m++) {
      const x = T.montaTreino(r, at, ev, 30), q = [niv, obj, dias, foco, dor, sau, sent, base ? 'nf' : 'zero', m].join(); n++; assert(x.sessoes.length && x.sessoes.length <= 6, q); assert(!/undefined|NaN/.test(JSON.stringify(x)), q);
      for (const s of x.sessoes) {
        assert(s.ex.length >= 3, q + ' poucos'); assert.equal(new Set(s.ex.map(e => e.n)).size, s.ex.length, q + ' repetido');
        const t = T.tTempo(s.ex.map(e => ({ s: parseInt(e.s) || 1, i: parseInt(e.i) || 0 }))); assert(t <= 60, q + ' ' + t);
        s.ex.forEach((e, i) => { assert(+e.s >= 1 && +e.s <= 5, q); const p = s.ex[i + 1]?.bs === e.bs, a = s.ex[i - 1]?.bs === e.bs; if (e.bs) { assert(p || a, q + ' bi-set sem par'); assert.equal(e.i === '0', p, q + ' descanso'); if (sau !== 'nao') assert.fail(q + ' bi-set com cuidado de saude'); } else assert.notEqual(e.i, '0', q); });
      }
      if (x.evo && obj !== 'forca') { fica += x.evo.fica; tot += x.evo.fica + x.evo.troca; const an = new Set(nomes(at)), nv = nomes(x), ig = nv.filter(y => an.has(y) && T.tGrupo(y)).length / nv.length; if (ig > pior[0]) pior = [ig, q]; if (ig > .5) muito++; }
      at = { ...x, perf: { niv: ev.nv, ciclo: ev.k } }; ev = T.tEvolui({ ...r, niv: ev.nv }, at.perf);
    }
  }
  console.log(n + ' treinos, ' + Math.round(fica / tot * 100) + '% continuam, ' + muito + ' com mais da metade igual, pior ' + pior);
});
