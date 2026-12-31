'use strict';
const test = require('node:test'), assert = require('node:assert');
const { criar, criarApi, porta } = require('./assinatura'), mensalidade = require('./mensalidade'), { chaveOk } = require('./nucleo');
function banco(ini) {
  const D = structuredClone(ini), mg = (a, b) => { for (const k in b) { if (b[k] && typeof b[k] === 'object' && !Array.isArray(b[k])) a[k] = mg(a[k] || {}, b[k]); else a[k] = b[k]; } return a; };
  const semU = o => { if (o && typeof o === 'object') for (const k in o) { assert.notEqual(o[k], undefined, 'campo vazio: ' + k); semU(o[k]); } };
  const snap = p => ({ id: p.split('/').pop(), exists: !!D[p], data: () => D[p] && structuredClone(D[p]) });
  const set = (p, v, o) => { semU(v); D[p] = o?.merge ? mg(D[p] || {}, structuredClone(v)) : structuredClone(v); }, up = (p, v) => { semU(v); assert(D[p]); Object.assign(D[p], structuredClone(v)); };
  const doc = p => ({ p, get: async () => snap(p), set: async (v, o) => set(p, v, o) }); let fila = Promise.resolve();
  return { D, doc, collection: c => ({ get: async () => ({ docs: Object.keys(D).filter(p => p.startsWith(c + '/')).map(snap) }), where: (k, _, v) => ({ limit: () => ({ get: async () => ({ docs: Object.keys(D).filter(p => p.startsWith(c + '/') && D[p][k] === v).map(snap) }) }) }) }),
    runTransaction: f => (fila = fila.catch(() => {}).then(async () => { const w = []; const r = await f({ get: async x => { assert(!w.length); return snap(x.p); }, set: (x, v, o) => w.push(() => set(x.p, v, o)), update: (x, v) => w.push(() => up(x.p, v)) }); w.forEach(a => a()); return r; })) };
}
const ini = {
  'planos/prem': { nome: 'PREMIUM', valor: 137, periodo: 'Mensal' }, 'planos/lite': { nome: 'LITE', valor: 120, periodo: 'Mensal' }, 'planos/tri': { nome: 'TRI', valor: 300, periodo: 'Trimestral' }, 'planos/bolsa': { nome: 'BOLSISTA', valor: 0 }, 'planos/pil': { nome: 'PILATES 2X', valor: 210, periodo: 'Mensal', mods: ['pilates'] },
  'modalidades/pilates': { nome: 'Pilates' },
  'clientes/a': { nome: 'ANA LIMA', cpf: '11111111111', telefone: '27999990000', contratos: { k1: { planoId: 'prem', plano: 'PREMIUM', inicio: '2026-12-05', fim: '2027-01-05', valor: 137 }, kb: { planoId: 'bolsa', plano: 'BOLSISTA', inicio: '2026-12-01', fim: '2027-01-10', valor: 0 }, kp: { planoId: 'pil', plano: 'PILATES 2X', inicio: '2026-12-01', fim: '2027-01-10', valor: 210 } } },
  'clientes/b': { nome: 'BIA', cpf: '22222222222', contratos: { z: { planoId: 'prem', plano: 'PREMIUM', inicio: '2026-11-30', fim: '2027-01-30', valor: 137 }, v: { planoId: 'prem', plano: 'PREMIUM', inicio: '2026-11-20', fim: '2026-12-20', valor: 137 } } }
};
const AL = { cpf: '11111111111' }, BI = { cpf: '22222222222' }, EQ = { equipe: true }, R = 'https://3rexfit.web.app';
/* Asaas de mentira, com as rotas que a gente usa */
function monta(so) {
  const db = banco(ini), rel = { t: '2027-01-02T10:00:00-03:00' }, A = { subs: {}, pays: {}, cks: {}, log: [] }; let n = 0;
  const falta = () => Object.assign(new Error('404'), { asaas: 404 });
  const api = { teste: false, chama: async (m, rota, c) => {
    A.log.push(m + ' ' + rota); const u = new URL('https://x' + rota), [, q, id, s] = u.pathname.split('/'), P = u.searchParams;
    if (m === 'PUT' && q === 'customers') { if (A.semCli) throw falta(); assert.deepEqual(c, { notificationDisabled: true }); A.mudo = id; return {}; }
    if (m === 'GET' && q === 'customers') return { data: P.get('cpfCnpj') === '11111111111' ? [{ id: 'cus_velho' }, { id: 'cus_1' }] : [] };
    if (m === 'POST' && q === 'checkouts') { assert.ok(!c.customer); if (c.customerData && A.recusa) throw Object.assign(new Error('400'), { asaas: 400 }); A.ult = c; const i = 'ck-' + ++n; A.cks[i] = c; return { id: i }; }
    if (m === 'GET' && q === 'payments' && id) { if (!A.pays[id]) throw falta(); return A.pays[id]; }
    if (m === 'GET' && q === 'payments') return { data: A.semCk ? [] : Object.values(A.pays).filter(x => x.ck === P.get('checkoutSession')) };
    if (m === 'GET' && s === 'payments') return { data: Object.values(A.pays).filter(x => x.subscription === id).map(({ subscription, ...x }) => x) };
    if (m === 'GET' && q === 'subscriptions' && !id) return { data: Object.values(A.subs).filter(x => x.customer === P.get('customer')) };
    if (m === 'GET' && q === 'subscriptions') { if (!A.subs[id]) throw falta(); return A.subs[id]; }
    if (m === 'PUT' && q === 'subscriptions') return A.travaValor ? A.subs[id] : Object.assign(A.subs[id], { value: c.value });
    if (m === 'DELETE' && q === 'subscriptions') { if (!A.subs[id] || A.subs[id].deleted) throw falta(); A.subs[id].deleted = true; return {}; }
    throw new Error('rota nova: ' + m + ' ' + rota);
  } };
  const agora = () => new Date(rel.t), as = criar({ db, api, agora, so, mn: mensalidade.criar({ db, agora }) });
  /* o aluno digita o cartao: nascem a assinatura e a primeira cobranca */
  const conclui = o => { const ck = db.D['asaas/' + o.id].checkout, c = A.cks[ck], s = 'sub_' + ++n, p = 'pay_' + ++n; A.subs[s] = { id: s, customer: 'cus_1', checkoutSession: ck, value: c.items[0].value, status: 'ACTIVE', dateCreated: '2027-01-02' }; A.pays[p] = { id: p, ck, subscription: s, customer: 'cus_1', status: 'PENDING', dueDate: c.subscription.nextDueDate, value: c.items[0].value, invoiceUrl: 'https://www.asaas.com/i/' + p }; return { s, p, ck }; };
  const prox = (s, due) => { const p = 'pay_' + ++n; A.pays[p] = { id: p, subscription: s, customer: A.subs[s].customer, status: 'PENDING', dueDate: due, value: A.subs[s].value, invoiceUrl: 'https://www.asaas.com/i/' + p }; return p; };
  const ev = (event, id, tipo = 'payment') => as.aviso({ id: 'evt', event, [tipo]: { id, customer: (A.pays[id] || A.subs[id] || {}).customer } });
  return { db, A, as, rel, conclui, prox, ev, auto: c => db.D['clientes/' + (c || 'a')].auto, ks: () => db.D['clientes/a'].contratos, vendas: m => Object.values(db.D['vendas/' + m]?.lista || {}) };
}
const ativa = async m => { const o = await m.as.ativar({ kid: 'k1', ok: true }, AL, R), x = m.conclui(o); assert.deepEqual(await m.as.conferir({ id: o.id }, AL), { st: 'ativa', prox: '2027-01-05', valor: 137 }); return { o, ...x }; };

test('ativa sem cobrar na hora: a primeira cobranca e no vencimento do plano', async () => {
  const m = monta(), o = await m.as.ativar({ kid: 'k1', ok: true, valor: 1 }, AL, R); assert.deepEqual([o.valor, o.due], [137, '2027-01-05']); assert.match(o.url, /^https:\/\/asaas\.com\/checkoutSession\/show\?id=ck-/);
  assert.deepEqual([m.A.ult.billingTypes, m.A.ult.chargeTypes, m.A.ult.subscription, m.A.ult.items[0].value], [['CREDIT_CARD'], ['RECURRENT'], { cycle: 'MONTHLY', nextDueDate: '2027-01-05' }, 137]); assert.equal(m.A.ult.callback.successUrl, R + '/aluno/?auto=' + o.id);
  assert.equal((await m.as.ativar({ kid: 'k1', ok: true }, AL, R)).id, o.id); assert.equal((await m.as.conferir({ id: o.id }, AL)).st, 'aguardando'); assert.equal(m.auto(), undefined);
  m.conclui(o); assert.equal((await m.as.conferir({ id: o.id }, AL)).st, 'ativa'); assert.ok(m.ks().k1); assert.equal(m.vendas('2027-01').length, 0); await assert.rejects(m.as.ativar({ kid: 'k1', ok: true }, AL, R), /já está/);
});
test('todo mes o cartao paga e o plano renova, uma vez por cobranca', async () => {
  const m = monta(), { s, p } = await ativa(m); m.rel.t = '2027-01-05T08:00:00-03:00'; await m.ev('PAYMENT_CONFIRMED', p); assert.ok(m.ks().k1); // aviso sem o Asaas confirmar nao vale
  m.A.pays[p].status = 'CONFIRMED'; await Promise.all([m.ev('PAYMENT_CONFIRMED', p), m.ev('PAYMENT_CONFIRMED', p)]); m.A.pays[p].status = 'RECEIVED'; await m.ev('PAYMENT_RECEIVED', p);
  let k = Object.keys(m.ks()).find(x => x.startsWith('mn')); assert.equal(m.ks().k1, undefined); assert.equal(m.ks()[k].fim, '2027-02-05'); assert.deepEqual([m.auto().st, m.auto().prox, m.auto().kid], ['ativa', '2027-02-05', k]);
  const v = m.vendas('2027-01'); assert.equal(v.length, 1); assert.deepEqual([v[0].valor, v[0].forma, v[0].renovacao, v[0].online], [137, 'Asaas · Cartão automático', true, true]);
  m.rel.t = '2027-02-05T08:00:00-03:00'; const p2 = m.prox(s, '2027-02-05'); m.A.pays[p2].status = 'CONFIRMED'; await m.as.conferir({}, AL); await m.ev('PAYMENT_CONFIRMED', p2); // o app achou antes do aviso
  k = m.auto().kid; assert.equal(m.ks()[k].fim, '2027-03-05'); assert.equal(m.auto().prox, '2027-03-05'); assert.equal(m.vendas('2027-02').length, 1); await m.ev('PAYMENT_RECEIVED', p); assert.equal(m.auto().prox, '2027-03-05');
});
test('fim do mes: cobra no dia 28 e nunca depois do vencimento', async () => {
  const m = monta(), o = await m.as.ativar({ kid: 'z', ok: true }, BI, R); assert.equal(o.due, '2027-01-28'); const { s, p } = m.conclui(o); await m.as.conferir({ id: o.id }, BI);
  let due = o.due, pg = p; for (const fim of ['2027-02-28', '2027-03-28', '2027-04-28']) { m.rel.t = due + 'T09:00:00-03:00'; m.A.pays[pg].status = 'CONFIRMED'; await m.ev('PAYMENT_CONFIRMED', pg); const k = m.db.D['clientes/b'].contratos[m.auto('b').kid]; assert.equal(k.fim, fim); due = m.auto('b').prox; assert.ok(due <= fim); pg = m.prox(s, due); }
});
test('cartao recusado avisa uma vez, e volta quando o aluno paga a fatura', async () => {
  const m = monta(), { p } = await ativa(m); m.rel.t = '2027-01-05T08:00:00-03:00'; await m.ev('PAYMENT_CREDIT_CARD_CAPTURE_REFUSED', p); m.A.pays[p].status = 'OVERDUE'; await m.ev('PAYMENT_OVERDUE', p);
  assert.deepEqual([m.auto().st, m.auto().fatura], ['recusada', 'https://www.asaas.com/i/' + p]); const r = Object.keys(m.db.D).filter(x => x.startsWith('mensagens/')); assert.equal(r.length, 1); assert.equal(m.db.D[r[0]].para, 'cli:a'); assert.equal(m.vendas('2027-01').length, 0);
  m.rel.t = '2027-01-07T08:00:00-03:00'; m.A.pays[p].status = 'CONFIRMED'; await m.ev('PAYMENT_CONFIRMED', p); assert.deepEqual([m.auto().st, m.auto().fatura, m.ks()[m.auto().kid].fim], ['ativa', '', '2027-02-05']);
  await m.ev('PAYMENT_CREDIT_CARD_CAPTURE_REFUSED', p); assert.equal(m.auto().st, 'ativa'); // aviso atrasado
});
test('cancelar: o aluno so mexe na dele, e a equipe tambem consegue', async () => {
  const m = monta(), { s } = await ativa(m); await assert.rejects(m.as.cancelar({ cid: 'a' }, BI), /não está ativa/); assert.deepEqual(await m.as.cancelar({ cid: 'b' }, AL), { st: 'cancelada' }); assert.equal(m.A.subs[s].deleted, true); assert.deepEqual([m.auto().st, m.auto().por], ['cancelada', 'aluno']); assert.ok(m.ks().k1);
  const n = monta(), y = await ativa(n); await n.as.cancelar({ cid: 'a' }, EQ); assert.equal(n.auto().por, 'equipe'); assert.ok(n.A.subs[y.s].deleted); await n.ev('SUBSCRIPTION_DELETED', y.s, 'subscription'); assert.equal(n.auto().por, 'equipe');
  const o = await n.as.ativar({ kid: 'k1', ok: true }, AL, R); assert.notEqual(o.id, y.o.id); n.conclui(o); assert.equal((await n.as.conferir({ id: o.id }, AL)).st, 'ativa');
});
test('se o cancelamento falhar no Asaas, continua aparecendo como ativa', async () => {
  const m = monta(), { s } = await ativa(m), d = m.A.subs[s]; Object.defineProperty(m.A.subs, s, { get() { throw Object.assign(new Error('fora'), { asaas: 500 }); } }); await assert.rejects(m.as.cancelar({}, AL), /fora/); assert.equal(m.auto().st, 'ativa'); assert.ok(!d.deleted);
});
test('apagada no painel do Asaas aparece cancelada; aviso falso nao', async () => {
  const m = monta(), { s } = await ativa(m); await m.ev('SUBSCRIPTION_DELETED', s, 'subscription'); assert.equal(m.auto().st, 'ativa'); m.A.subs[s].deleted = true; await m.ev('SUBSCRIPTION_DELETED', s, 'subscription'); assert.equal(m.auto().st, 'cancelada');
});
test('troca de plano: segue o contrato novo e a equipe atualiza o valor', async () => {
  const m = monta(), { s, p } = await ativa(m), k = m.ks(); k.k2 = { ...k.k1, planoId: 'lite', plano: 'LITE' }; delete k.k1; delete k.kb; delete k.kp;
  await assert.rejects(m.as.ajustar({}, AL), /equipe/); assert.equal((await m.as.ajustar({ cid: 'a' }, EQ)).valor, 120); assert.equal(m.A.subs[s].value, 120); assert.deepEqual([m.auto().valor, m.auto().plano], [120, 'LITE']);
  m.A.pays[p].value = 120; m.A.pays[p].status = 'CONFIRMED'; m.rel.t = '2027-01-05T08:00:00-03:00'; await m.ev('PAYMENT_CONFIRMED', p); assert.deepEqual([m.ks()[m.auto().kid].plano, m.ks()[m.auto().kid].fim], ['LITE', '2027-02-05']);
  m.ks()[m.auto().kid].planoId = 'prem'; m.A.travaValor = true; await assert.rejects(m.as.ajustar({ cid: 'a' }, EQ), /não aceitou/); assert.equal(m.auto().valor, 120); m.ks()[m.auto().kid].planoId = 'tri'; await assert.rejects(m.as.ajustar({ cid: 'a' }, EQ), /período/);
});
test('duas paginas concluidas: a segunda assinatura e apagada', async () => {
  const m = monta(), o1 = await m.as.ativar({ kid: 'k1', ok: true }, AL, R); m.rel.t = '2027-01-02T12:00:00-03:00'; const o2 = await m.as.ativar({ kid: 'k1', ok: true }, AL, R); assert.notEqual(o1.id, o2.id);
  const a = m.conclui(o1), b = m.conclui(o2); await m.as.conferir({ id: o1.id }, AL); await m.as.conferir({ id: o2.id }, AL); assert.ok(!m.A.subs[a.s].deleted); assert.equal(m.A.subs[b.s].deleted, true); assert.equal(m.auto().id, o1.id);
});
test('aluno fechou a tela: o aviso liga sozinho, com ou sem a busca pela pagina', async () => {
  for (const semCk of [false, true]) { const m = monta(), o = await m.as.ativar({ kid: 'k1', ok: true }, AL, R), { s, ck } = m.conclui(o); m.A.semCk = semCk; await (semCk ? m.ev('SUBSCRIPTION_CREATED', s, 'subscription') : m.as.aviso({ event: 'CHECKOUT_PAID', checkout: { id: ck } })); assert.equal(m.auto().st, 'ativa'); assert.equal(m.db.D['asaasSub/' + s].id, o.id); }
});
test('quem nao pode ativar', async () => {
  const m = monta(), nao = (kid, e, q = AL, ok = true) => assert.rejects(m.as.ativar({ kid, ok, cid: 'a' }, q, R), e);
  await nao('k1', /autorização/, AL, false); await nao('k1', /aluno/, EQ); await nao('z', /não encontrado/); await nao('../x', /não encontrado/); await nao('kb', /não tem cobrança/); await nao('kp', /Pilates/); await nao('v', /Pague esta/, BI);
  m.ks().k1.susp = [{ ini: '2027-01-10', fim: '2027-01-20' }]; await nao('k1', /suspensão/); delete m.ks().k1.susp; m.ks().k1.cancelado = { data: '2027-01-03' }; await nao('k1', /não tem cobrança/); assert.equal(m.A.log.length, 0);
});
test('contrato encerrado e mesmo assim cobrado: entra no Financeiro para conferir', async () => {
  const m = monta(), { p } = await ativa(m); for (const x of Object.values(m.ks())) x.cancelado = { data: '2027-01-03' }; m.rel.t = '2027-01-05T08:00:00-03:00'; m.A.pays[p].status = 'CONFIRMED'; await m.ev('PAYMENT_CONFIRMED', p);
  assert.match(m.vendas('2027-01')[0].desc, /conferir o plano/); assert.equal(m.auto().st, 'ativa');
});
test('estorno e contestacao marcam a ficha; cobranca de fora do app e ignorada', async () => {
  const m = monta(), { p } = await ativa(m); m.A.pays[p].status = 'CHARGEBACK_REQUESTED'; await m.ev('PAYMENT_CHARGEBACK_REQUESTED', p); assert.match(m.auto().alerta, /contestado/);
  m.A.pays.pay_x = { id: 'pay_x', status: 'CONFIRMED', value: 10, customer: 'cus_zz' }; assert.equal(await m.ev('PAYMENT_CONFIRMED', 'pay_x'), 'nao e assinatura'); m.A.pays.pay_y = { ...m.A.pays.pay_x, id: 'pay_y', subscription: 'sub_zz' }; assert.equal(await m.ev('PAYMENT_CONFIRMED', 'pay_y'), 'assinatura de fora do app');
});
test('com a cobranca automatica ligada, nao da para pagar tambem pela InfinitePay', async () => {
  const m = monta(); await ativa(m); const mn = mensalidade.criar({ db: m.db, api: {}, agora: () => new Date(m.rel.t) }); await assert.rejects(mn.cobrar({ kid: 'k1' }, AL), /cobrança automática/);
});
test('porta: aviso sem o segredo nao passa, acoes pedem login e o erro do Asaas nao aparece', async () => {
  const m = monta(), S = 's'.repeat(40), log = [], P = porta(m.as, { segredo: S, quem: async c => c === 'ok' ? AL : null, chaveOk, log: (...x) => log.push(x.join(' ')) });
  const vai = async (a, body, h = {}, method = 'POST', PP = P) => { const r = { h: {} }; await PP({ method, query: { a }, body, get: k => h[k] }, { set(k, v) { r.h[k] = v; }, status(s) { r.s = s; return this; }, json(j) { r.j = j; }, end() {} }); return r; };
  assert.equal((await vai('aviso', { event: 'X' })).s, 403); assert.equal((await vai('aviso', { event: 'X' }, { 'asaas-access-token': 'errado' })).s, 403); assert.equal((await vai('aviso', { event: 'X' }, { 'asaas-access-token': S })).s, 200);
  assert.equal((await vai('ativar', { kid: 'k1', ok: true })).s, 401); const x = await vai('ativar', { kid: 'k1', ok: true }, { authorization: 'Bearer ok', origin: 'https://3rexfit.web.app' }); assert.equal(x.s, 200); assert.equal(x.h['Access-Control-Allow-Origin'], 'https://3rexfit.web.app');
  assert.notEqual((await vai('', {}, { origin: 'https://mau.com' }, 'GET')).h['Access-Control-Allow-Origin'], 'https://mau.com'); assert.equal((await vai('constructor', {}, { authorization: 'Bearer ok' })).s, 404); assert.deepEqual((await vai('', {}, {}, 'GET', porta(null, {}))).j, { ligado: false, so: false });
  const api = criarApi('$aact_prod_x', async (u, o) => { assert.match(u, /^https:\/\/api\.asaas\.com/); assert.equal(o.headers.access_token, '$aact_prod_x'); return { ok: false, status: 400, json: async () => ({ errors: [{ code: 'invalid', description: 'CPF 111' }] }) }; });
  const e = await api.chama('GET', '/customers?x=1').catch(z => z); assert.equal(e.message, 'asaas GET customers: http 400 invalid'); assert.equal(criarApi('$aact_hmlg_x').teste, true);
});
test('a pagina vai sem cadastro: acha a assinatura pelo CPF, desliga os avisos do Asaas e registra o motivo de uma recusa', async () => {
  const m = monta(), o = await m.as.ativar({ kid: 'k1', ok: true }, AL, R), { s, ck } = m.conclui(o); m.A.semCk = true; m.A.subs.sub_o = { ...m.A.subs[s], id: 'sub_o', checkoutSession: 'outra' };
  await m.as.aviso({ event: 'CHECKOUT_PAID', checkout: { id: ck } }); assert.equal(m.db.D['asaas/' + o.id].sub, s); assert.equal(m.A.mudo, 'cus_1');
  assert.equal(await m.ev('SUBSCRIPTION_CREATED', 'sub_o', 'subscription'), 'ainda nao apareceu'); const n = monta(); n.A.semCli = true; await ativa(n); // avisos ligados nao impedem a ativacao
  const api = criarApi('$aact_prod_x', async () => ({ ok: false, status: 400, json: async () => ({ errors: [{ code: 'invalid_object', description: 'O campo address deve ser informado.' }] }) }));
  assert.match((await api.chama('POST', '/checkouts', {}).catch(z => z)).message, /campo address/); assert.doesNotMatch((await api.chama('POST', '/customers', {}).catch(z => z)).message, /address/);
});
test('pagina preenchida: nome e CPF do cadastro, resto do app; faltou ou foi recusado, abre em branco', async () => {
  const end = { cep: '29160-000', num: '12', rua: 'Rua A', bairro: 'Centro', ibge: '3205002' }, b = { kid: 'k1', ok: true, email: 'ana@x.com', tel: '27888880000', nome: 'OUTRA', cpf: '99999999999', end };
  let m = monta(), o = await m.as.ativar({ kid: 'k1', ok: true }, AL, R); assert.equal(m.A.ult.customerData, undefined); const o2 = await m.as.ativar(b, AL, R); assert.notEqual(o2.id, o.id); assert.equal((await m.as.ativar(b, AL, R)).id, o2.id);
  assert.deepEqual(m.A.ult.customerData, { name: 'ANA LIMA', cpfCnpj: '11111111111', email: 'ana@x.com', phone: '27999990000', address: 'Rua A', addressNumber: '12', postalCode: '29160000', province: 'Centro', city: 3205002 }); assert.doesNotMatch(JSON.stringify(m.db.D), /Rua A|29160000/);
  m.conclui(o2); assert.equal((await m.as.conferir({ id: o2.id }, AL)).st, 'ativa');
  for (const x of [{ ...b, email: 'nada' }, { ...b, end: { ...end, num: '' } }, { ...b, end: 'x' }]) { m = monta(); await m.as.ativar(x, AL, R); assert.equal(m.A.ult.customerData, undefined); }
  m = monta(); m.A.recusa = true; assert.ok((await m.as.ativar(b, AL, R)).url); assert.equal(m.A.ult.customerData, undefined);
  const api = criarApi('$aact_prod_x', async () => ({ ok: false, status: 400, json: async () => ({ errors: [{ code: 'x', description: 'CEP 29160000 de ANA LIMA ruim' }] }) })); assert.equal((await api.chama('POST', '/checkouts', m.A.ult && { customerData: { name: 'ANA LIMA', postalCode: '29160000' } }).catch(z => z)).message, 'asaas POST checkouts: http 400 x (CEP *** de *** ruim)');
});
test('fase de teste: so o CPF escolhido ve e ativa', async () => {
  const m = monta('11111111111'); assert.equal(m.as.so, true); assert.equal((await m.as.posso({}, AL)).st, 'sim'); assert.equal((await m.as.posso({}, BI)).st, 'nao'); await assert.rejects(m.as.ativar({ kid: 'z', ok: true }, BI, R), /disponível/); assert.ok((await m.as.ativar({ kid: 'k1', ok: true }, AL, R)).url);
});
test('recusado e vai pagar no Pix: sai do Asaas antes; se o cartao passou no meio, nao paga de novo', async () => {
  const m = monta(), { s, p } = await ativa(m); m.rel.t = '2027-01-05T08:00:00-03:00'; await m.ev('PAYMENT_CREDIT_CARD_CAPTURE_REFUSED', p); const mn = mensalidade.criar({ db: m.db, aviso: 'x', api: { link: async () => 'https://checkout.infinitepay.io/1' }, agora: () => new Date(m.rel.t) });
  await assert.rejects(mn.cobrar({ kid: 'k1' }, AL), /cobrança automática/); await m.as.cancelar({ pagar: true }, AL); assert.ok(m.A.subs[s].deleted); assert.equal((await mn.cobrar({ kid: 'k1' }, AL)).valor, 137);
  const n = monta(), y = await ativa(n); n.rel.t = m.rel.t; await n.ev('PAYMENT_CREDIT_CARD_CAPTURE_REFUSED', y.p); n.A.pays[y.p].status = 'CONFIRMED'; await assert.rejects(n.as.cancelar({ pagar: true }, AL), /acabou de passar/); assert.ok(!n.A.subs[y.s].deleted); assert.deepEqual([n.auto().st, n.ks()[n.auto().kid].fim], ['ativa', '2027-02-05']);
});
test('quem tem dois planos continua pagando o outro pelo app', async () => {
  const m = monta(); await ativa(m); m.ks().k5 = { planoId: 'lite', plano: 'LITE', inicio: '2026-12-05', fim: '2027-01-05', valor: 120 }; const mn = mensalidade.criar({ db: m.db, aviso: 'x', api: { link: async () => 'https://checkout.infinitepay.io/1' }, agora: () => new Date(m.rel.t) }); assert.equal((await mn.cobrar({ kid: 'k5' }, AL)).valor, 120);
});
