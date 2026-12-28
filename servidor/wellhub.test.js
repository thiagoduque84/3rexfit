const test = require('node:test'), assert = require('node:assert'), crypto = require('node:crypto');
const { criar, criarApi, porta, assinaturaOk, corpoSlot } = require('./wellhub'), registro = require('./registro'), { chaveOk } = require('./nucleo');
const APAGA = Symbol('apaga'), copia = o => o === undefined ? undefined : structuredClone(o);
function banco(d) { // imita o Firestore: merge profundo, leituras antes de gravacoes e transacoes uma de cada vez
  const limpa = v => { if (!v || typeof v !== 'object' || Array.isArray(v)) return v; const o = {}; for (const [k, x] of Object.entries(v)) if (x !== APAGA) o[k] = limpa(x); return o; };
  const junta = (a, b) => { for (const [k, v] of Object.entries(b)) { if (v === APAGA) delete a[k]; else if (v && typeof v === 'object' && !Array.isArray(v)) a[k] = Object.keys(v).length ? junta(a[k] && typeof a[k] === 'object' ? a[k] : {}, v) : {}; else a[k] = v; } return a; };
  const doc = p => ({ p, get: async () => ({ id: p.split('/').pop(), exists: p in d, data: () => copia(d[p]) }), set: async (v, o) => { d[p] = o?.merge ? junta(d[p] || {}, v) : limpa(v); } });
  const col = (c, fs = []) => ({ where: (k, _, v) => col(c, [...fs, [k, v]]), limit: () => col(c, fs), get: async () => { const docs = Object.keys(d).filter(p => p.startsWith(c + '/') && fs.every(([k, v]) => d[p][k] === v)).map(p => ({ id: p.split('/')[1], data: () => copia(d[p]) })); return { docs, empty: !docs.length }; } });
  let fila = Promise.resolve();
  const tx = async f => { let g = false; const w = []; const r = await f({ get: x => { assert.ok(!g, 'leitura depois de gravacao'); return x.get(); }, set: (x, v, o) => { g = true; w.push([x, v, o]); } }); for (const [x, v, o] of w) await x.set(v, o); return r; };
  return { doc, collection: c => col(c), runTransaction: f => { const r = fila.then(() => tx(f)); fila = r.catch(() => {}); return r; } };
}
const GYM = 77, SEG = 'mock-segredo', TK = 'mock-token', P = 501, ANA = '1000000000001', BIA = '1000000000002', RAZOES = ['CLASS_IS_FULL', 'USAGE_RESTRICTION', 'USER_IS_ALREADY_BOOKED', 'SPOT_NOT_AVAILABLE', 'USER_DOES_NOT_EXIST', 'CHECK_IN_AND_CANCELATION_WINDOWS_CLOSED', 'CLASS_HAS_BEEN_CANCELED', 'CLASS_NOT_FOUND', 'USER_PROFILE_CMS', 'PREREQUISITES', 'GENERAL_ERROR', 'TECHNICAL_ERROR'];

/* Wellhub de mentira: mesmas rotas, campos obrigatorios e recusas do manual (/booking, /access e /v1/systems). */
function cena({ agora = '2026-12-22T12:00:00-03:00', vagas = 3, aulas = true, produto = P, extra = {}, segredo = SEG } = {}) {
  let t = new Date(agora), n = 0; const L = { turmas: {}, slots: {}, res: {}, ck: {}, avisos: {}, ch: [], queda: null, logs: [] };
  const d = { 'modalidades/cr': { nome: 'CrossTraining' }, 'modalidades/hy': { nome: 'HYROX' }, 'modalidades/mu': { nome: 'Musculação' }, 'modalidades/pi': { nome: 'Pilates' },
    'aulas/A1': { mod: 'cr', hora: '05:20', fim: '06:10', dias: [1, 2, 4], vagas, prof: 'Leo' }, 'aulas/A2': { mod: 'cr', hora: '18:30', fim: '19:20', dias: [1, 2, 4], vagas },
    'aulas/H1': { mod: 'hy', hora: '05:20', fim: '06:10', dias: [3, 5], vagas }, 'aulas/M1': { mod: 'mu', hora: '05:00', fim: '11:00', dias: [1, 2, 3, 4, 5], vagas: 0 }, 'aulas/P1': { mod: 'pi', hora: '08:00', fim: '09:00', dias: [3], vagas: 5 },
    'clientes/c1': { nome: 'ANA SOUZA', cpf: '11122233344', email: 'Ana@a.com', origem: 'Wellhub' }, 'agenda/2026-12-23': { lista: { x1: { aula: 'H1', cid: 'z', nome: 'Z' } } }, ...extra };
  const R = (status, j) => new Response(j === undefined ? null : typeof j === 'string' ? j : JSON.stringify(j), { status });
  const slotRuim = b => !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d-03:00$/.test(b.occur_date) || Date.parse(b.occur_date) <= t.getTime() || !(b.length_in_minutes >= 1 && b.length_in_minutes <= 200) || !(b.total_capacity >= 0) || !(b.total_booked >= 0 && b.total_booked <= b.total_capacity) || typeof b.product_id !== 'number' || Date.parse(b.cancellable_until) > Date.parse(b.occur_date) || Date.parse(b.booking_window.opens_at) >= Date.parse(b.occur_date) || Date.parse(b.booking_window.closes_at) > Date.parse(b.occur_date);
  const f = async (url, o) => {
    const u = new URL(url), m = o.method, r = u.pathname, b = o.body && JSON.parse(o.body); L.ch.push([m, r, b]); const q = L.queda?.(m, r); if (q === 'depois') { L.queda = null; await f(url, o); throw new Error('sem resposta'); } if (q) return R(q);
    if (o.headers.Authorization !== 'Bearer ' + TK) return R(401);
    if (r.startsWith('/v1/systems/')) { assert.equal(u.host, 'api.partners-integrations.gympass.com'); if (m === 'GET') return R(200, { webhooks: Object.values(L.avisos) }); for (const w of b.webhooks || [b.webhook]) { if (!w.url || !w.secret) return R(400); L.avisos[w.event] = w; } return R(204); }
    assert.equal(u.host, 'api.partners.gympass.com');
    if (r === '/access/v1/validate') { if (o.headers['X-Gym-Id'] !== String(GYM)) return R(400); const c = L.ck[b.gympass_id]; if (!c) return R(404, { message: 'Check-In not found in database' }); if (c.ok) return R(400, { message: 'Check-In already validated' }); if (t.getTime() - c.em > 20 * 60000) return R(400, { message: 'Check-In expired' }); c.ok = true; return R(200); }
    if (r === `/setup/v1/gyms/${GYM}/products`) return R(200, { gym_id: GYM, products: [{ product_id: P, name: 'Aulas', virtual: false }, { product_id: 9, name: 'Online', virtual: true }] });
    let x = r.match(/^\/booking\/v2\/gyms\/77\/bookings\/(.+)$/);
    if (x) { const k = L.res[x[1]]; if (!k) return R(404); if (!['RESERVED', 'REJECTED', 'CANCELLED_BY_GYM'].includes(b.status) || (b.status === 'REJECTED' && !RAZOES.includes(b.reason_category))) return R(400); if (b.status !== 'CANCELLED_BY_GYM' && (k.st !== 'PENDENTE' || t.getTime() - k.em > 15 * 60000)) return R(409); k.st = b.status; k.razao = b.reason_category; return R(204); }
    x = r.match(/^\/booking\/v1\/gyms\/77\/classes(?:\/(\d+))?(?:\/slots(?:\/(\d+))?)?$/); assert.ok(x, 'rota desconhecida ' + r);
    if (!r.includes('/slots')) { if (m === 'GET') return R(200, { classes: Object.values(L.turmas) }); const cs = b.classes || [b]; if (cs.some(c => !c.name || !c.description || typeof c.bookable !== 'boolean' || typeof c.visible !== 'boolean' || typeof c.product_id !== 'number')) return R(400); if (m === 'PUT') { Object.assign(L.turmas[x[1]], b); return R(200); } return R(201, { classes: cs.map(c => (L.turmas[++n] = { ...c, id: n })) }); }
    const turma = L.turmas[x[1]]; assert.ok(turma, 'turma inexistente');
    if (m === 'GET') return R(200, { results: Object.values(L.slots).filter(s => s.class_id === +x[1]).map(s => ({ ...s, occur_date: new Date(s.occur_date).toISOString().replace('.000Z', 'Z[UTC]') })) });
    if (m === 'POST') { if (slotRuim(b)) return R(400); assert.equal(b.product_id, turma.product_id); if (Object.values(L.slots).some(s => s.class_id === +x[1] && s.occur_date === b.occur_date)) return R(409); const s = L.slots[++n] = { ...b, id: n, class_id: +x[1] }; return R(201, { metadata: {}, results: [s] }); }
    const s = L.slots[x[2]]; if (!s) return R(404);
    if (m === 'DELETE') { delete L.slots[x[2]]; return R(204); }
    if (m === 'PUT') { if (slotRuim(b)) return R(400); assert.equal(b.product_id, turma.product_id); Object.assign(s, b); return R(200, { results: [s] }); }
    if (b.total_booked > b.total_capacity) return R(400); Object.assign(s, b); return R(204);
  };
  const db = banco(d), log = z => L.logs.push(z), w = criar({ db, APAGA, api: criarApi({ token: TK, gym: GYM, fetch: f }), registro: registro.criar({ db, APAGA, origem: 'Wellhub', via: 'wellhub' }), segredo: SEG, gym: String(GYM), produto, comAulas: aulas, log, agora: () => t, dormir: async () => {} });
  const cha = [], p = porta(w, { segredo, chave: 'k', chaveOk, eu: 'https://eu/wellhub', log, espera: 20, fetch: async u => { cha.push(u); if (L.semChamada) throw new Error('x'); await chama({}, { a: 'um', id: new URL(u).searchParams.get('id') }, { 'x-chave': 'k' }); } });
  async function chama(b, query = {}, h = {}, cru = Buffer.from(JSON.stringify(b))) { let st = 0, j = null; const hs = Object.fromEntries(Object.entries(h).map(([k, v]) => [k.toLowerCase(), v])); await p({ method: 'POST', query, body: b, rawBody: cru, get: k => hs[k.toLowerCase()] }, { status(s) { st = s; return this; }, json(x) { j = x; return this; }, end() { return this; }, send() { return this; } }); return { st, j }; }
  const ass = b => crypto.createHmac('sha1', SEG).update(JSON.stringify(b)).digest('hex').toUpperCase();
  const manda = (tipo, e) => { const b = { event_type: tipo, event_data: e }; return chama(b, {}, { 'X-Gympass-Signature': ass(b) }); };
  let k = 0;
  return { d, L, w, manda, chama, ass, cha, hora: x => { t = new Date(x); }, ag: (x = '2026-12-23') => d['agenda/' + x].lista,
    slot: (hora = '2026-12-23T05:20') => Object.values(L.slots).find(s => s.occur_date.startsWith(hora)),
    async pede(bn, token = ANA, u = {}, s) { s = s || this.slot(); L.res[bn] = { st: 'PENDENTE', em: t.getTime() }; const e = { user: { unique_token: token, name: 'Ana Souza', email: 'ana@a.com', ...u }, slot: { id: s.id, gym_id: GYM, class_id: s.class_id, booking_number: bn }, timestamp: t.getTime(), event_id: 'ev' + ++k }; this.ult = e; return manda('booking-requested', e); },
    chega(token = ANA, u = {}) { L.ck[token] = { em: t.getTime() }; return manda('checkin', { user: { unique_token: token, first_name: 'Ana', last_name: 'Souza', email: 'ana@a.com', ...u }, gym: { id: GYM }, timestamp: Math.floor(t.getTime() / 1000) }); } };
}
const CK = c => Object.values(c.d['checkins/2026-12-22']?.lista || {}), NEG = c => Object.values(c.d['negados/2026-12-22']?.lista || {});

test('assinatura: certa entra; errada, alterada ou sem segredo e recusada', async () => {
  const c = cena(), b = { event_type: 'checkin', event_data: {} };
  assert.equal((await c.chama(b, {}, { 'x-gympass-signature': c.ass(b) })).st, 200);
  for (const h of [{}, { 'x-gympass-signature': 'ABC' }, { 'x-gympass-signature': c.ass({ ...b, x: 1 }) }]) assert.equal((await c.chama(b, {}, h)).st, 401);
  const s = cena({ segredo: '' }), vazia = crypto.createHmac('sha1', '').update(JSON.stringify(b)).digest('hex').toUpperCase(); assert.equal((await s.chama(b, {}, { 'x-gympass-signature': vazia })).st, 401); assert.equal(assinaturaOk(Buffer.from('a'), vazia, ''), false);
  assert.equal((await c.chama({}, { a: 'sync' }, { 'x-chave': 'errada' })).st, 403);
});
test('check-in: valida, entra no dia, liga o aluno pelo e-mail e apaga os dados do aviso', async () => {
  const c = cena(); assert.deepEqual(await c.chega(), { st: 200, j: { resultado: 'recebido' } });
  assert.equal(c.L.ck[ANA].ok, true); assert.equal(CK(c).length, 1); assert.deepEqual([CK(c)[0].cid, CK(c)[0].origem, CK(c)[0].via, CK(c)[0].hora], ['c1', 'Wellhub', 'wellhub', '12:00']); assert.equal(c.d['clientes/c1'].wellhub, ANA);
  const ev = Object.entries(c.d).filter(([k]) => k.startsWith('whEventos/')); assert.equal(ev.length, 1); assert.equal(ev[0][1].corpo, undefined); assert.ok(!JSON.stringify(c.L.logs).match(/ana|souza/i));
});
test('check-in repetido e os dois avisos do mesmo check-in contam uma vez', async () => {
  const c = cena(); c.hora('2026-12-22T18:10:00-03:00'); c.d['agenda/2026-12-22'] = { lista: { w: { aula: 'A2', cid: 'c1', nome: 'ANA', wh: 'BK_1', whOk: true } } }; c.d['clientes/c1'].wellhub = ANA;
  await Promise.all([c.chega(), c.manda('checkin-booking-occurred', { booking: { booking_number: 'BK_1' }, user: { unique_token: ANA }, gym: { id: GYM }, timestamp: 1 })]); await c.chega();
  assert.equal(CK(c).length, 1); assert.equal(CK(c)[0].mod, 'cr'); assert.equal(NEG(c).length, 0); assert.deepEqual([c.ag('2026-12-22').w.pres, c.ag('2026-12-22').w.presVia], ['18:10', 'wellhub']);
});
test('aluno novo e cadastrado sozinho; o mesmo numero nao cria dois', async () => {
  const c = cena(); await c.w.sincronizar(); const u = { name: 'Bia Lima', first_name: 'Bia', last_name: 'Lima', email: 'bia@b.com' }; await Promise.all([c.chega(BIA, u), c.pede('BK_1', BIA, u)]);
  const l = Object.entries(c.d).filter(([k, v]) => k.startsWith('clientes/') && v.wellhub === BIA); assert.equal(l.length, 1); assert.equal(l[0][1].nome, 'BIA LIMA'); assert.match(l[0][1].obs, /Complete o CPF/); assert.ok(!l[0][0].includes(BIA));
});
test('aluno novo do check-in ate o app: a recepcao completa CPF e nascimento, ele entra, e o proximo check-in cai no mesmo cadastro', async () => {
  const c = cena(), u = { first_name: 'Bia', last_name: 'Lima', email: 'bia@b.com' }; await c.chega(BIA, u); const cid = CK(c)[0].cid, cli = c.d['clientes/' + cid], senha = '050390'; assert.equal(cli.nome, 'BIA LIMA');
  const contas = [], naoTem = async () => { throw Object.assign(new Error(), { code: 'auth/user-not-found' }); }, entrar = require('./acesso').criar({ db: { doc: p => ({ p, get: async () => ({ exists: p in c.d, data: () => c.d[p] }), set: async v => { c.d[p] = v; } }),
    collection: k => ({ where: (f, _, v) => ({ limit: () => ({ get: async () => ({ docs: Object.keys(c.d).filter(p => p.startsWith(k + '/') && c.d[p][f] === v).map(p => ({ id: p.split('/')[1], data: () => c.d[p] })) }) }) }) }),
    runTransaction: f => f({ get: r => r.get(), set: (r, v) => r.set(v) }) }, auth: { getUserByEmail: naoTem, createUser: async o => { contas.push(o); return { uid: 'u1' }; } } });
  await assert.rejects(entrar({ cpf: '11144477735', senha }), { http: 403 });
  Object.assign(cli, { cpf: '11144477735', nascimento: '1990-03-05', telefone: '27999990000' });
  assert.deepEqual(await entrar({ cpf: '11144477735', senha }), { ok: true }); assert.equal(c.d['acessos/u1'].cid, cid); assert.equal(contas.length, 1);
  await c.chega(BIA, {}); assert.equal(Object.values(c.d).filter(x => x?.wellhub === BIA).length, 1); assert.equal(CK(c).length, 1);
});
test('duvida sobre quem e nao liga sozinho; e-mail da familia tambem nao', async () => {
  let c = cena({ extra: { 'clientes/c2': { nome: 'ANA SOUZA', cpf: '2', origem: 'Wellhub' } } }); await c.chega(); assert.equal(c.d['clientes/c1'].wellhub, undefined); assert.match(Object.values(c.d).find(x => x.wellhub === ANA).obs, /mesma pessoa/);
  c = cena(); await c.chega(BIA, { first_name: 'Beto', last_name: 'Souza' }); assert.equal(c.d['clientes/c1'].wellhub, undefined);
  c = cena(); c.d['clientes/c1'].wellhub = BIA; await c.chega(); assert.equal(c.d['clientes/c1'].wellhub, BIA);
});
test('particular com plano em dia continua particular; vencido passa a Wellhub', async () => { for (const [fim, o] of [['2027-01-10', 'Particular'], ['2026-11-10', 'Wellhub']]) { const c = cena(); Object.assign(c.d['clientes/c1'], { origem: 'Particular', contratos: { v: { fim } } }); await c.chega(); assert.equal(c.d['clientes/c1'].origem, o); assert.equal(c.d['clientes/c1'].wellhub, ANA); } });
test('check-in recusado aparece para a recepcao, e um novo no mesmo dia corrige', async () => {
  const c = cena(); await c.chega(); const x = cena(); await x.manda('checkin', { user: { unique_token: ANA }, gym: { id: GYM }, timestamp: 5 }); assert.match(NEG(x)[0].msg, /não liberou/); assert.equal(CK(x).length, 0);
  x.hora('2026-12-22T12:30:00-03:00'); await x.chega(); assert.equal(CK(x).length, 1); assert.equal(NEG(x).length, 0);
});
test('Wellhub fora do ar: avisa a recepcao e valida na conferencia, dentro dos 20 minutos; depois disso, expira', async () => {
  for (const [volta, ok] of [['12:05', true], ['12:25', false]]) { const c = cena({ aulas: false }); c.L.queda = () => 503; await c.chega(); assert.match(NEG(c)[0].msg, /Portal do Parceiro/); c.L.queda = null; c.hora(`2026-12-22T${volta}:00-03:00`); const r = await c.w.sincronizar(); assert.equal(r.tratados, 1);
    assert.equal(CK(c).length, ok ? 1 : 0); if (ok) assert.equal(CK(c)[0].hora, '12:00'); else assert.match(NEG(c)[0].msg, /expirou/); }
});
test('validou la, mas a resposta se perdeu: conta como validado', async () => { const c = cena(); c.L.queda = (m, r) => r.includes('validate') && 'depois'; await c.chega(); assert.equal(CK(c).length, 1); assert.equal(NEG(c).length, 0); });
test('servidor nao conseguiu chamar a si mesmo: a conferencia trata o aviso', async () => { const c = cena({ aulas: false }); c.L.semChamada = true; assert.equal((await c.chega()).st, 200); assert.equal(CK(c).length, 0); await c.w.sincronizar(); assert.equal(CK(c).length, 1); });
test('aviso de outra unidade ou desconhecido e ignorado', async () => { const c = cena(); assert.equal((await c.manda('checkin', { user: { unique_token: ANA }, gym: { id: 5 }, timestamp: 1 })).j.resultado, 'de outra unidade'); assert.equal((await c.manda('outro', {})).j.resultado, 'ignorado'); assert.equal(c.L.ch.length, 0); });

test('grade: so cross e hyrox, uma turma por modalidade, com as vagas certas e sem repetir', async () => {
  const c = cena(); let r = await c.w.sincronizar(); assert.equal(r.ok, true, JSON.stringify([r, c.L.logs])); assert.deepEqual(Object.values(c.L.turmas).map(x => x.reference).sort(), ['3rex-cr', '3rex-hy']);
  assert.deepEqual(Object.values(c.L.slots).map(x => x.occur_date).sort(), ['2026-12-22T18:30:00-03:00', '2026-12-23T05:20:00-03:00', '2026-12-24T05:20:00-03:00', '2026-12-24T18:30:00-03:00']);
  assert.deepEqual([c.slot().total_capacity, c.slot().total_booked, c.slot().booking_window.opens_at], [3, 1, '2026-12-22T06:10:00-03:00']);
  r = await c.w.sincronizar(); assert.equal(r.criadas + r.ajustadas, 0); c.ag().x2 = { aula: 'H1', cid: 'y', tp: 'daTotalPass' }; r = await c.w.sincronizar(); assert.equal(r.ajustadas, 1); assert.equal(c.slot().total_booked, 2);
});
test('resposta perdida ao criar turma ou aula nao duplica', async () => { for (const rota of [/classes$/, /slots$/]) { const c = cena(); c.L.queda = (m, r) => m === 'POST' && rota.test(r) && 'depois'; await c.w.sincronizar(); const r = await c.w.sincronizar(); assert.equal(r.ok, true, JSON.stringify([r, c.L.logs])); assert.equal(Object.keys(c.L.turmas).length, 2); assert.equal(Object.keys(c.L.slots).length, 4); assert.equal(Object.keys(c.d['integracoes/whAulas'].ocor).length, 4); } });
test('mudou o horario ou o nome: atualiza la', async () => { const c = cena(); await c.w.sincronizar(); c.d['aulas/H1'].hora = '05:30'; c.d['modalidades/hy'].nome = 'HYROX 3REX'; await c.w.sincronizar(); assert.ok(c.slot('2026-12-23T05:30')); assert.equal(Object.keys(c.L.slots).length, 4); assert.ok(Object.values(c.L.turmas).some(x => x.name === 'HYROX 3REX')); });
test('feriado: sai do app deles, menos se tiver reserva', async () => { const F = { nome: 'F', fechado: true, aulas: [] }; let c = cena(); await c.w.sincronizar(); c.d['diasEspeciais/2026-12-23'] = F; await c.w.sincronizar(); assert.equal(c.slot(), undefined); c = cena(); await c.w.sincronizar(); await c.pede('BK_1'); c.d['diasEspeciais/2026-12-23'] = F; const r = await c.w.sincronizar(); assert.match(r.erro, /ainda tem reserva/); assert.ok(c.slot()); await c.pede('BK_2', BIA, { name: 'Bia' }); assert.equal(c.L.res.BK_2.razao, 'CLASS_HAS_BEEN_CANCELED'); });
test('reserva: entra na agenda, confirma, ajusta as vagas; repetida nao duplica', async () => {
  const c = cena(); await c.w.sincronizar(); await c.pede('BK_1'); assert.equal(c.L.res.BK_1.st, 'RESERVED'); assert.deepEqual(c.ag().whBK_1, { aula: 'H1', cid: 'c1', nome: 'ANA SOUZA', via: 'wellhub', wh: 'BK_1', whOk: true }); assert.equal(c.slot().total_booked, 2);
  assert.equal((await c.manda('booking-requested', c.ult)).j.resultado, 'repetido'); assert.equal(Object.keys(c.ag()).length, 2);
});
test('recusas: cheia, ja reservada, aula desconhecida, ja comecou', async () => {
  let c = cena({ vagas: 1 }); await c.w.sincronizar(); await c.pede('BK_1'); assert.equal(c.L.res.BK_1.razao, 'CLASS_IS_FULL'); assert.equal(Object.keys(c.ag()).length, 1);
  c = cena(); await c.w.sincronizar(); await c.pede('BK_1'); await c.pede('BK_2'); assert.equal(c.L.res.BK_2.razao, 'USER_IS_ALREADY_BOOKED'); await c.pede('BK_3', BIA, {}, { id: 999, class_id: 1 }); assert.equal(c.L.res.BK_3.razao, 'CLASS_NOT_FOUND');
  const s = c.slot(); c.hora('2026-12-23T05:21:00-03:00'); await c.pede('BK_4', BIA, { name: 'Bia' }, s); assert.equal(c.L.res.BK_4.razao, 'CHECK_IN_AND_CANCELATION_WINDOWS_CLOSED');
});
test('duas pessoas na ultima vaga: so uma entra', async () => { const c = cena({ vagas: 2 }); await c.w.sincronizar(); await Promise.all([c.pede('BK_1'), c.pede('BK_2', BIA, { name: 'Bia Lima', email: 'b@b.com' })]); assert.deepEqual([c.L.res.BK_1.st, c.L.res.BK_2.st].sort(), ['REJECTED', 'RESERVED']); assert.equal(Object.keys(c.ag()).length, 2); });
test('aluno cancela no app; cancelamento que chega antes do pedido tambem vale', async () => {
  const c = cena(); await c.w.sincronizar(); await c.pede('BK_1'); await c.manda('booking-late-canceled', { ...c.ult, event_id: 'z1' }); assert.deepEqual(Object.keys(c.ag()), ['x1']); assert.equal(c.slot().total_booked, 1);
  const s = c.slot(); await c.manda('booking-canceled', { user: { unique_token: ANA }, slot: { id: s.id, gym_id: GYM, booking_number: 'BK_2' }, event_id: 'z2' }); await c.pede('BK_2'); assert.equal(c.L.res.BK_2.st, 'PENDENTE'); assert.deepEqual(Object.keys(c.ag()), ['x1']);
});
test('recepcao tira o aluno: cancela no Wellhub', async () => { const c = cena(); await c.w.sincronizar(); await c.pede('BK_1'); delete c.ag().whBK_1; c.d['whFila/BK_1'] = { feito: '' }; const r = await c.w.sincronizar(); assert.equal(r.canceladas, 1); assert.equal(c.L.res.BK_1.st, 'CANCELLED_BY_GYM'); assert.equal(c.slot().total_booked, 1); });
test('confirmacao falhou: tenta de novo; passou do prazo, libera o lugar', async () => {
  let c = cena(); await c.w.sincronizar(); c.L.queda = (m, r) => r.includes('/v2/') && 429; await c.pede('BK_1'); assert.equal(c.ag().whBK_1.whOk, undefined); c.L.queda = null; c.hora('2026-12-22T12:05:00-03:00'); await c.w.sincronizar(); assert.equal(c.L.res.BK_1.st, 'RESERVED'); assert.equal(c.ag().whBK_1.whOk, true);
  c = cena(); await c.w.sincronizar(); c.L.queda = (m, r) => r.includes('/v2/') && 429; await c.pede('BK_1'); c.hora('2026-12-22T12:16:00-03:00'); await c.w.sincronizar(); assert.deepEqual(Object.keys(c.ag()), ['x1']);
});
test('confirmou la e a resposta se perdeu: mantem o lugar. Nao aceita: libera, sem tirar quem a recepcao ja tinha posto', async () => {
  let c = cena(); await c.w.sincronizar(); c.L.queda = (m, r) => r.includes('/v2/') && 'depois'; await c.pede('BK_1'); assert.equal(c.L.res.BK_1.st, 'RESERVED'); assert.equal(c.ag().whBK_1.whOk, true);
  c = cena(); await c.w.sincronizar(); c.ag().x9 = { aula: 'H1', cid: 'c1', nome: 'ANA' }; c.L.queda = (m, r) => r.includes('/v2/') && 404; await c.pede('BK_1'); assert.deepEqual(c.ag().x9, { aula: 'H1', cid: 'c1', nome: 'ANA' });
});
test('ligar: so com produto certo e sem aulas de outro sistema; ver nao mostra segredo nem muda nada', async () => {
  let c = cena({ produto: 0 }), r = await c.w.ligar('https://eu/wellhub'); assert.equal(r.r, 'escolher produto'); assert.equal(Object.keys(c.L.avisos).length, 0);
  c = cena({ produto: 9 }); assert.equal((await c.w.ligar('https://eu/wellhub')).r, 'escolher produto');
  c = cena(); c.L.turmas[900] = { id: 900, name: 'Cross', visible: true, reference: 'nf1' }; assert.match((await c.w.ligar('https://eu/wellhub')).r, /outro sistema/); assert.equal(Object.keys(c.L.slots).length, 0);
  c = cena(); c.L.avisos.checkin = { event: 'checkin', url: 'https://outro.com/x', secret: 'segredo-deles' }; r = await c.w.ver('https://eu/wellhub'); assert.deepEqual(r.avisos, [{ tipo: 'checkin', para: 'outro.com' }]); assert.ok(!JSON.stringify(r).includes('segredo')); assert.ok(c.L.ch.every(x => x[0] === 'GET'));
  r = await c.w.ligar('https://eu/wellhub'); assert.equal(r.avisos, 'ligados'); assert.equal(r.ok, true); assert.equal(Object.keys(c.L.avisos).length, 5); assert.ok(Object.values(c.L.avisos).every(x => x.url === 'https://eu/wellhub' && x.secret === SEG)); assert.ok(!JSON.stringify([r, c.L.logs]).includes(SEG));
  c = cena({ aulas: false }); r = await c.w.ligar('https://eu/wellhub'); assert.deepEqual(Object.keys(c.L.avisos), ['checkin']); assert.equal(Object.keys(c.L.slots).length, 0);
});
test('saindo dos testes, esquece os codigos antigos', async () => { const c = cena(); c.d['integracoes/whAulas'] = { conta: 'outra', ocor: { '2026-12-23_H1': { slot: 1, turma: 1 } }, turmas: { hy: { id: 1, nome: 'HYROX', produto: P } } }; await c.w.sincronizar(); assert.equal(Object.keys(c.L.slots).length, 4); assert.ok(c.d['integracoes/whAulas'].conta !== 'outra'); });
test('api de testes usa o endereco de testes; sem endereco de cadastro nao chama a rede', async () => { const u = [], a = criarApi({ token: 't', gym: 1, teste: true, fetch: async x => { u.push(x); return new Response('{}'); } }); await a('GET', '/booking/v1/health'); assert.equal((await a('GET', '/v1/systems/gyms')).status, 'sem endereco'); assert.deepEqual(u, ['https://apitesting.partners.gympass.com/booking/v1/health']); });
test('registro da TotalPass continua igual', async () => { const d = { 'aulas/A1': { mod: 'cr', hora: '05:20' }, 'agenda/2026-12-22': { lista: { a: { aula: 'A1', cid: 'c1' } } } }, g = registro.criar({ db: banco(d), APAGA, origem: 'TotalPass', via: 'totalpass' }); await g.gravar({ id: 'tp1', dia: '2026-12-22', hora: '05:15', ok: true, nome: 'ANA', cid: 'c1', plano: 'TP1', status: 200 }); assert.deepEqual(d['checkins/2026-12-22'].lista.tp1, { cid: 'c1', nome: 'ANA', hora: '05:15', origem: 'TotalPass', via: 'totalpass', mod: 'cr' }); assert.equal(d['agenda/2026-12-22'].lista.a.presVia, 'totalpass'); assert.equal(await g.jaTratado('tp1'), true); });
test('desligar esconde as aulas e preserva quem reservou; ligar mostra de novo', async () => { const c = cena(); await c.w.ligar('https://eu/wellhub'); await c.pede('BK_1'); assert.deepEqual(await c.w.desligar(), { ok: true, r: 'desligado', escondidas: 2, erros: 0 }); assert.ok(Object.values(c.L.turmas).every(x => !x.visible)); assert.ok(c.ag().whBK_1); assert.equal(Object.keys(c.L.slots).length, 4); await c.w.ligar('https://eu/wellhub'); assert.ok(Object.values(c.L.turmas).every(x => x.visible)); assert.equal(Object.keys(c.L.turmas).length, 2); assert.equal(Object.keys(c.L.slots).length, 4); });
