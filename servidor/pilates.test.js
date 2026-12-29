'use strict';
const test = require('node:test'), assert = require('node:assert');
const { criar } = require('./mensalidade');
const pega = (o, k) => k.split('.').reduce((x, y) => x?.[y], o);
function banco(D) {
  const mg = (a, b) => { for (const k in b) { if (b[k] && typeof b[k] === 'object' && !Array.isArray(b[k])) a[k] = mg(a[k] || {}, b[k]); else a[k] = b[k]; } return a; };
  const snap = p => ({ id: p.split('/').pop(), exists: !!D[p], data: () => D[p] && structuredClone(D[p]) }), set = (p, v, o) => { D[p] = o?.merge ? mg(D[p] || {}, structuredClone(v)) : structuredClone(v); };
  const doc = p => ({ p, get: async () => snap(p), set: async (v, o) => set(p, v, o) }), col = (c, f = () => true) => ({ limit: () => col(c, f), where: (k, _, v) => col(c, x => pega(x, k) === v), get: async () => ({ docs: Object.keys(D).filter(p => p.startsWith(c + '/') && f(D[p])).map(snap) }) });
  return { D, doc, collection: c => col(c), runTransaction: f => f({ get: async x => snap(x.p), set: (x, v, o) => set(x.p, v, o), update: (x, v) => Object.assign(D[x.p], structuredClone(v)) }) };
}
function monta() {
  const D = { 'modalidades/pilates': { nome: 'Pilates' }, 'planos/p2': { nome: 'PILATES 2X - Manhã', valor: 210, periodo: 'Mensal', mods: ['pilates'], lim: { pilates: 2 } }, 'planos/pr': { nome: 'PREMIUM', valor: 137, periodo: 'Mensal', mods: ['cross'] } };
  for (const h of ['07:00', '08:00', '15:30']) D['aulas/' + h] = { mod: 'pilates', hora: h, dias: [1, 2, 3, 4], vagas: 4 };
  const c = (i, x, fim = '2026-12-31', pl = 'p2') => { D['clientes/' + i] = { nome: i, cpf: i, contratos: { ['k' + i]: { planoId: pl, plano: D['planos/' + pl].nome, inicio: '2026-11-30', fim, valor: 1 } }, ...x }; };
  c('eu'); c('cross', {}, undefined, 'pr'); for (const i of [1, 2, 3, 4]) c('o' + i, { fixo: { hora: '07:00', dias: [1, 3], desde: '2026-12-01' } }, i === 4 ? '2026-12-01' : undefined);
  const db = banco(D); let n = 0; return { D, mn: criar({ db, aviso: 'x', agora: () => new Date('2026-12-29T10:00:00-03:00'), api: { link: async () => 'u' + ++n, pago: async () => ({ metodo: 'pix' }) } }) };
}
const EU = { cpf: 'eu' }, paga = (mn, id) => mn.conferir({ order_nsu: id, transaction_nsu: 'tx-1', slug: 'abcd' });
test('so cobra com dias e horario certos, e grava no cadastro depois de pago', async () => {
  const { D, mn } = monta(), vai = fixo => mn.cobrar({ kid: 'keu', fixo }, EU);
  await assert.rejects(vai(), /Marque os dias/); await assert.rejects(vai({ hora: '07:00', dias: [1] }), /Marque os dias/); await assert.rejects(vai({ hora: '15:30', dias: [1, 3] }), /turno/); await assert.rejects(vai({ hora: '08:00', dias: [1, 5] }), /não tem 08:00 em Sex/);
  const x = await vai({ hora: '07:00', dias: [3, 1] }); assert.equal(D['clientes/eu'].fixo, undefined);
  const y = await vai({ hora: '08:00', dias: [1, 2] }); assert.equal(y.id, x.id); // mudou de ideia: mesmo link, horario novo
  assert.equal((await paga(mn, x.id)).st, 'pago'); assert.deepEqual(D['clientes/eu'].fixo, { hora: '08:00', dias: [1, 2], desde: '2026-12-29' }); assert.ok(D['clientes/eu'].contratos[x.id]);
});
test('no app o limite e o da grade: o quinto so a equipe coloca', async () => {
  const { D, mn } = monta(); D['clientes/o4'].contratos.ko4.fim = '2026-12-20'; // bloqueado ainda ocupa a vaga
  await assert.rejects(mn.cobrar({ kid: 'keu', fixo: { hora: '07:00', dias: [1, 3] } }, EU), /lotado em Seg/); assert.ok(await mn.cobrar({ kid: 'keu', fixo: { hora: '07:00', dias: [2, 4] } }, EU));
  D['clientes/o4'].contratos.ko4.cancelado = { data: '2026-12-22' }; assert.ok(await mn.cobrar({ kid: 'keu', fixo: { hora: '07:00', dias: [1, 3] } }, EU));
});
test('mudanca feita pela equipe depois do link vale mais', async () => {
  const { D, mn } = monta(), x = await mn.cobrar({ kid: 'keu', fixo: { hora: '08:00', dias: [1, 2] } }, EU);
  D['clientes/eu'].fixo = { hora: '07:00', dias: [2, 4], desde: '2026-12-29' }; await paga(mn, x.id); assert.equal(D['clientes/eu'].fixo.hora, '07:00');
});
test('outros planos, e Pilates fora da grade, seguem como antes', async () => {
  const { D, mn } = monta(), x = await mn.cobrar({ kid: 'kcross' }, { cpf: 'cross' }); await paga(mn, x.id); assert.equal('fixo' in D['clientes/cross'], false);
  for (const k of Object.keys(D)) if (k.startsWith('aulas/')) delete D[k]; assert.ok(await mn.cobrar({ kid: 'keu' }, EU));
});
