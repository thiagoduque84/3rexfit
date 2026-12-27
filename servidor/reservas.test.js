const test = require('node:test'), assert = require('node:assert');
const { criar, criarApi, ampm, ocorrencia } = require('./reservas');
const APAGA = Symbol('apaga'), copia = o => o === undefined ? undefined : structuredClone(o);
function banco(d) { // imita o Firestore: merge profundo e leituras antes de gravacoes
  const junta = (a, b) => { for (const [k, v] of Object.entries(b)) { if (v === APAGA) delete a[k]; else if (v && typeof v === 'object' && !Array.isArray(v)) a[k] = junta(a[k] && typeof a[k] === 'object' ? a[k] : {}, v); else a[k] = v; } return a; };
  const doc = p => ({ p, get: async () => ({ id: p.split('/').pop(), exists: p in d, data: () => copia(d[p]) }), set: async (v, o) => { d[p] = junta(o?.merge ? d[p] || {} : {}, v); } });
  const col = (c, fs = []) => ({ where: (k, _, v) => col(c, [...fs, [k, v]]), limit: () => col(c, fs), get: async () => { const docs = Object.keys(d).filter(p => p.startsWith(c + '/') && fs.every(([k, v]) => d[p][k] === v)).map(p => ({ id: p.split('/')[1], data: () => copia(d[p]) })); return { docs, empty: !docs.length }; } });
  return { doc, collection: c => col(c), runTransaction: async f => { let g = false; const w = []; const r = await f({ get: x => { assert.ok(!g, 'leitura depois de gravacao'); return x.get(); }, set: (x, v, o) => { g = true; w.push([x, v, o]); } }); for (const [x, v, o] of w) await x.set(v, o); return r; } };
}
const S1 = 'a'.repeat(24), S2 = 'b'.repeat(24), S3 = 'c'.repeat(24);
function cena({ conta = '', vagas = 3, agora = '2026-12-22T12:00:00-03:00', conf = 'confirmed', teste = false } = {}) {
  const d = { 'modalidades/cr': { nome: 'CrossTraining' }, 'modalidades/hy': { nome: 'HYROX' }, 'modalidades/mu': { nome: 'Musculação' }, 'modalidades/pi': { nome: 'Pilates' },
    'aulas/A1': { mod: 'cr', hora: '05:20', fim: '06:10', dias: [1, 2, 4], vagas, prof: 'Leo' }, 'aulas/A2': { mod: 'cr', hora: '18:30', fim: '19:20', dias: [1, 2, 4], vagas },
    'aulas/H1': { mod: 'hy', hora: '05:20', fim: '06:10', dias: [3, 5], vagas }, 'aulas/M1': { mod: 'mu', hora: '05:00', fim: '11:00', dias: [1, 2, 3, 4, 5], vagas: 0 }, 'aulas/P1': { mod: 'pi', hora: '08:00', fim: '09:00', dias: [3], vagas: 5 },
    'clientes/c1': { nome: 'ANA', cpf: '11122233344', origem: 'TotalPass' }, 'agenda/2026-12-23': { lista: { x1: { aula: 'H1', cid: 'z', nome: 'Z' } } } };
  const lá = { ev: {}, slots: [], ch: [], conf, queda: null }; let n = 0;
  const api = async (m, rota, b) => {
    lá.ch.push([m, rota, b]); if (lá.queda?.(m, rota)) return { ok: false, status: 500, j: null };
    if (lá.sub404 && rota.endsWith('/subscribe')) return { ok: false, status: 404, j: null };
    if (m === 'GET' && rota.startsWith('/partner/events/')) { const e = lá.ev[rota.slice(16)]; return e ? { ok: true, status: 200, j: e } : { ok: false, status: 404, j: {} }; }
    if (m === 'POST' && rota === '/partner/event-occurrence') { const j = { ...b, eventOccurrenceUuid: 'u' + ++n, eventId: 100 + n }; lá.ev[b.externalReference] = j; return { ok: true, status: 201, j }; }
    if (m === 'GET' && rota.startsWith('/partner/slot')) return { ok: true, status: 200, j: lá.slots };
    if (m === 'PUT' && rota.includes('confirmSlot')) return lá.conf === 'nao' ? { ok: false, status: 400, j: { message: "Place doesn't allow slot confirmation" } } : { ok: true, status: 200, j: { status: b.state === 'denied' ? 'denied' : lá.conf } };
    return { ok: true, status: 200, j: {} };
  };
  let t = new Date(agora);
  return { d, lá, hora: x => { t = new Date(x); }, s: criar({ db: banco(d), api, APAGA, segredo: 's', teste, conta, agora: () => t }), ag: (x = '2026-12-23') => d['agenda/' + x].lista, fez: r => lá.ch.filter(c => c[0] !== 'GET' && c[1].includes(r)) };
}
const av = (id = S1, cpf = '111.222.333-44', x = {}) => ({ event: { id: 'u1', title: 'HYROX' }, place: {}, user: { name: 'Ana', document_number: cpf, phone: '5527999990000', email: 'a@a.com' }, slot: { id, status: 'active', date: '2026-12-23T05:20:00.000Z' }, ...x });

test('horario em AM/PM', () => { assert.deepEqual(['00:05', '05:20', '12:00', '18:30'].map(ampm), ['12:05 AM', '05:20 AM', '12:00 PM', '06:30 PM']); });
test('aula abre quando termina a do dia anterior', () => { const o = ocorrencia('A', { hora: '05:20', fim: '06:10' }, 'HYROX', '2027-01-01', 5); assert.deepEqual(o.bookingWindow, { minTimeToBook: '2026-12-31 06:10 AM', maxTimeToBook: '2027-01-01 05:19 AM' }); assert.equal(o.duration, 50); });
test('grade: so cross e hyrox, com as vagas livres, sem repetir', async () => {
  const c = cena(); let r = await c.s.sincronizar(); assert.equal(r.erros, 0);
  assert.deepEqual(Object.keys(c.lá.ev).sort(), ['3rex-A1-2026-12-24', '3rex-A2-2026-12-22', '3rex-A2-2026-12-24', '3rex-H1-2026-12-23']); // A1 de hoje ja passou
  assert.equal(c.lá.ev['3rex-H1-2026-12-23'].slots, 2);
  r = await c.s.sincronizar(); assert.equal(r.criadas + r.ajustadas, 0);
  c.ag().x2 = { aula: 'H1', cid: 'y' }; r = await c.s.sincronizar(); assert.equal(r.ajustadas, 1); assert.deepEqual(c.fez('/slot').pop()[2], { slots: 1 });
});
test('aula ja criada la nao duplica', async () => { const c = cena(); c.lá.ev['3rex-H1-2026-12-23'] = { eventOccurrenceUuid: 'velha', eventId: 7, slots: 2 }; await c.s.sincronizar(); assert.equal(c.d['integracoes/tpAulas'].ocor['2026-12-23_H1'].uuid, 'velha'); assert.equal(c.fez('event-occurrence').length, 3); });
test('reserva entra na agenda, confirma e repetida nao duplica', async () => {
  const c = cena(); assert.equal(await c.s.reserva(av()), 'agendada'); const k = 'tp' + S1; assert.deepEqual(c.ag()[k], { aula: 'H1', cid: 'c1', nome: 'ANA', via: 'totalpass', tp: S1, tpOk: true });
  assert.equal(await c.s.reserva(av()), 'ja estava na agenda'); assert.equal(Object.keys(c.ag()).length, 2); assert.equal(c.fez('confirmSlot').length, 1);
});
test('aluno novo e cadastrado sozinho, sem CPF exposto', async () => { const c = cena(); await c.s.reserva(av(S1, '55566677788')); const [id] = Object.keys(c.d).filter(x => x.startsWith('clientes/tp')); assert.equal(c.d[id].cpf, '55566677788'); assert.equal(c.d[id].telefone, '27999990000'); assert.equal(c.d[id].origem, 'TotalPass'); assert.ok(!JSON.stringify(c.ag()).includes('55566677788')); });
test('turma cheia e recusada', async () => { const c = cena({ vagas: 1 }); assert.match(await c.s.reserva(av()), /class_overbooked/); assert.deepEqual(c.fez('confirmSlot')[0][2], { state: 'denied', reason: 'class_overbooked' }); assert.equal(Object.keys(c.ag()).length, 1); });
test('ja agendado pela recepcao aproveita o lugar; segunda reserva e recusada', async () => { const c = cena(); c.ag().x9 = { aula: 'H1', cid: 'c1', nome: 'ANA' }; await c.s.reserva(av()); assert.equal(c.ag().x9.tp, S1); assert.match(await c.s.reserva(av(S2)), /user_already/); });
test('aluno cancela no app deles', async () => { const c = cena(); await c.s.reserva(av()); const b = av(); b.slot.status = 'canceled'; assert.equal(await c.s.reserva(b), 'cancelada'); assert.equal(Object.keys(c.ag()).length, 1); });
test('cancelamento nao apaga quem ja chegou nem aula que passou', async () => { const c = cena(); await c.s.reserva(av()); const b = av(); b.slot.status = 'expired'; c.ag()['tp' + S1].pres = '05:15'; await c.s.reserva(b); assert.ok(c.ag()['tp' + S1]); delete c.ag()['tp' + S1].pres; c.hora('2026-12-23T06:30:00-03:00'); await c.s.reserva(b); assert.ok(c.ag()['tp' + S1]); });
test('reserva perdida e cancelamento aparecem na sincronizacao', async () => { const c = cena(); const l = (st, id = S3) => ({ _id: id, status: st, eventId: 1, startTime: '05:20', slotDate: '2026-12-23T00:00:00.000Z', user: av().user, event: { id: 1, title: 'HYROX' } }); c.lá.slots = [l('active')]; let r = await c.s.sincronizar(); assert.equal(r.reservas, 1); assert.ok(c.ag()['tp' + S3]); c.lá.slots = [l('canceled')]; await c.s.sincronizar(); assert.ok(!c.ag()['tp' + S3]); });
test('recepcao tira o aluno: cancela la e nao volta', async () => { const c = cena(); await c.s.reserva(av()); delete c.ag()['tp' + S1]; c.d['tpFila/' + S1] = { feito: '' }; c.lá.slots = [{ _id: S1, status: 'confirmed', startTime: '05:20', slotDate: '2026-12-23T00:00:00.000Z', user: av().user, event: { title: 'HYROX' } }]; const r = await c.s.sincronizar(); assert.equal(r.canceladas, 1); assert.equal(c.fez('/partner/slot/' + S1)[0][0], 'DELETE'); assert.ok(!c.ag()['tp' + S1]); });
test('TotalPass sem confirmacao ligada, ou ja cancelada la', async () => { let c = cena({ conf: 'nao' }); assert.equal(await c.s.reserva(av()), 'agendada'); assert.equal(c.ag()['tp' + S1].tpOk, true); c = cena({ conf: 'failed' }); assert.match(await c.s.reserva(av()), /cancelada na/); assert.equal(Object.keys(c.ag()).length, 1); });
test('confirmacao que falhou tenta de novo', async () => { const c = cena(); c.lá.queda = (m, r) => r.includes('confirmSlot'); assert.match(await c.s.reserva(av()), /falta confirmar/); c.lá.queda = null; assert.equal(await c.s.reserva(av()), 'agendada'); assert.equal(c.ag()['tp' + S1].tpOk, true); });
test('aula excluida some la, menos se tiver reserva', async () => { const c = cena(); await c.s.sincronizar(); delete c.d['aulas/H1']; await c.s.sincronizar(); assert.equal(c.lá.ch.filter(x => x[0] === 'DELETE').length, 1); const e = cena(); await e.s.sincronizar(); await e.s.reserva(av(S1, undefined, { event: { id: e.d['integracoes/tpAulas'].ocor['2026-12-23_H1'].uuid } })); delete e.d['aulas/H1']; const r = await e.s.sincronizar(); assert.match(r.erro, /ainda tem reserva/); assert.equal(e.lá.ch.filter(x => x[0] === 'DELETE').length, 0); });
test('TotalPass fora do ar: nao quebra e solta a trava', async () => { const c = cena(); c.lá.queda = () => true; const r = await c.s.sincronizar(); assert.equal(r.ok, false); assert.equal(c.d['integracoes/totalpass'].trava, 0); });
test('duas sincronizacoes juntas', async () => { const c = cena(); c.d['integracoes/totalpass'] = { trava: Date.parse('2026-12-22T12:01:00-03:00') }; assert.equal((await c.s.sincronizar()).r, 'ocupado'); });
test('api: chave de teste so no ambiente de testes, renova o login', async () => {
  const u = []; let n = 0; const f = async (url, o) => { u.push(url); if (url.endsWith('/auth')) return new Response(JSON.stringify({ token: 't' + ++n })); return new Response('{}', { status: o.headers.Authorization === 'Bearer t1' ? 401 : 200 }); };
  const r = await criarApi({ parceiro: 'p', unidade: 'tp_sbx_1', fetch: f })('GET', '/partner/slot'); assert.equal(r.status, 200); assert.ok(u.every(x => x.startsWith('https://developers-api.totalpass.com/sandbox/'))); assert.equal(n, 2);
  const e = await criarApi({ parceiro: 'p', unidade: 'x', fetch: async x => { assert.ok(x.startsWith('https://booking-api.totalpass.com/')); return new Response('{}', { status: 401 }); } })('GET', '/a'); assert.equal(e.status, 'login 401');
});
test('ambiente de testes sem cadastro de aviso segue; em producao para', async () => {
  for (const teste of [true, false]) { const c = cena({ teste }); c.lá.sub404 = true; const r = await c.s.ligar('https://x'); assert.equal(r.ok, teste); assert.equal(r.aviso, teste ? 'so pela conferencia' : undefined); assert.equal(Object.keys(c.lá.ev).length, teste ? 4 : 0); } });
test('falhas aparecem no resultado', async () => { const c = cena(); c.lá.queda = (m, r) => r === '/partner/event-occurrence'; const r = await c.s.sincronizar(); assert.equal(r.ok, false); assert.deepEqual(r.falhas, ['criar aula 500']); });
test('portal testa com aula inventada: confirma so no ambiente de testes', async () => {
  for (const teste of [true, false]) { const c = cena({ teste }); const antes = Object.keys(c.d).length; const r = await c.s.reserva(av(S1, undefined, { event: { id: 'zz', title: 'Yoga' } }));
    assert.match(r, teste ? /portal confirmado/ : /recusada: canceled_event/); assert.equal(c.fez('confirmSlot')[0][2].state, teste ? 'confirmed' : 'denied'); assert.equal(Object.keys(c.d).length, antes); assert.equal(Object.keys(c.ag()).length, 1); } });
test('link de confirmacao: usa o da TotalPass e ignora outros', async () => {
  const L = 'https://developers-api.totalpass.com/sandbox/partner/slot/confirmSlot/' + S1;
  for (const [u, certo] of [[L, true], ['https://admin.totalpass.com/webhook_confirmations/abc?x=1', true], ['https://mal.com/confirmSlot/x', false], ['https://booking-api.totalpass.com.mal.com/confirmSlot/x', false], ['http://booking-api.totalpass.com/confirmSlot/x', false]]) { const c = cena(); const b = av(); b.slot.confirmation_url = u; assert.equal(await c.s.reserva(b), 'agendada'); assert.equal(c.lá.ch.some(x => x[1] === u), certo); }
  const c = cena(); const b = av(); b.slot.confirmation_url = L; c.lá.queda = (m, r) => r === L; assert.equal(await c.s.reserva(b), 'agendada'); assert.equal(c.fez('confirmSlot').length, 2);
});
test('portal: link que so aceita POST; em producao so PUT', async () => {
  const L = 'https://admin.totalpass.com/webhook_confirmations/abc123'; for (const teste of [true, false]) { const c = cena({ teste }); c.lá.queda = (m, r) => r === L && m !== 'POST'; await c.s.reserva({ ...av(), confirmation_url: L }); assert.equal(c.lá.ch.some(x => x[0] === 'POST' && x[1] === L), teste); assert.ok(c.ag()['tp' + S1].tpOk); } });
test('feriado: a aula nao vai para a TotalPass e a reserva e recusada; horario especial vai', async () => {
  const c = cena(); c.d['diasEspeciais/2026-12-23'] = { nome: 'Feriado', fechado: true, aulas: [] }; c.d['diasEspeciais/2026-12-24'] = { nome: 'Véspera', fechado: false, aulas: ['e20261224-hy-0730'] };
  c.d['aulas/e20261224-hy-0730'] = { mod: 'hy', hora: '07:30', fim: '08:20', dias: [], data: '2026-12-24', vagas: 3 };
  await c.s.sincronizar(); assert.deepEqual(Object.keys(c.lá.ev).sort(), ['3rex-A2-2026-12-22', '3rex-e20261224-hy-0730-2026-12-24']);
  await c.s.reserva(av()); assert.deepEqual(Object.keys(c.ag()), ['x1']);
});
test('saindo do ambiente de testes: esquece os codigos de teste e cria as aulas de verdade', async () => {
  const velho = { ocor: { '2026-12-23_H1': { uuid: 'de-teste', slots: 2 } } };
  let c = cena({ conta: 'real' }); c.d['integracoes/tpAulas'] = structuredClone(velho); let r = await c.s.sincronizar(); assert.equal(r.criadas, 4); assert.equal(c.d['integracoes/tpAulas'].conta, 'real'); assert.notEqual(c.d['integracoes/tpAulas'].ocor['2026-12-23_H1'].uuid, 'de-teste'); assert.ok(!c.lá.ch.some(x => x[1].includes('de-teste')));
  r = await c.s.sincronizar(); assert.equal(r.criadas, 0);
  c = cena({ conta: 'tst', teste: true }); c.d['integracoes/tpAulas'] = structuredClone(velho); await c.s.sincronizar(); assert.equal(c.d['integracoes/tpAulas'].ocor['2026-12-23_H1'].uuid, 'de-teste');
});
test('conferencia nao cancela reserva de aula desconhecida, so mostra o problema', async () => { const c = cena(); c.lá.slots = [{ _id: S3, status: 'active', startTime: '09:15', slotDate: '2026-12-23T00:00:00.000Z', user: av().user, event: { title: 'Yoga' } }]; const r = await c.s.sincronizar(); assert.match(r.erro, /sem aula igual/); assert.equal(c.fez('confirmSlot').length, 0); assert.ok(!c.lá.ch.some(x => x[0] === 'DELETE')); });
test('desligar: tira as aulas do app deles e preserva quem ja reservou', async () => { const c = cena(); await c.s.sincronizar(); const u = c.d['integracoes/tpAulas'].ocor['2026-12-23_H1'].uuid; await c.s.reserva(av(S1, undefined, { event: { id: u } })); const r = await c.s.desligar(); assert.deepEqual(r, { ok: true, r: 'desligado', removidas: 3, escondidas: 1, erros: 0 }); assert.ok(c.ag()['tp' + S1]); assert.equal(c.fez('/status')[0][2].occurrencesToUpdate[0].occurrenceUuid, u); assert.deepEqual(c.fez('/partner/webhook')[0].slice(0, 2), ['DELETE', '/partner/webhook']); });
