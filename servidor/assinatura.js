'use strict';
/* Cobranca automatica da mensalidade no cartao, pelo Asaas. So isso: Pix e cartao avulso continuam na InfinitePay (mensalidade.js).
   O cartao e digitado na pagina do Asaas e nunca passa por aqui. Todo aviso e conferido no proprio Asaas antes de valer.
   Banco: asaas/{id} (pedido de ativacao), asaasSub/{assinatura} (de quem e) e clientes/{cid}.auto (o que o app mostra). */
const crypto = require('crypto');
const { agoraBR } = require('./nucleo');
const { SITE, RAIZ, NOVA, erro, soma, raizDe } = require('./pagamento');
const { addP, LIM, refOk } = require('./mensalidade');
const pilates = require('./pilates');
const CICLO = { Mensal: 'MONTHLY', Trimestral: 'QUARTERLY', Semestral: 'SEMIANNUALLY', Anual: 'YEARLY' }, MINIMO = 5, VALE = 60; // minutos do link
const FORMA = 'Asaas · Cartão automático', ORIGENS = [SITE, 'https://3rexfit.web.app', 'https://3rex-fit.web.app', 'https://3rextraining.web.app'];
const idOk = s => typeof s === 'string' && /^as[a-f0-9]{32}$/.test(s), cod = s => typeof s === 'string' && /^[\w-]{4,80}$/.test(s);
const curto = s => crypto.createHash('sha256').update(s).digest('hex').slice(0, 32);
const br = d => String(d).split('-').reverse().join('/'), brl = v => 'R$ ' + Number(v).toFixed(2).replace('.', ',');
const noAsaas = u => { try { const x = new URL(u); return x.protocol === 'https:' && /(^|\.)asaas\.com$/.test(x.hostname) ? u : ''; } catch { return ''; } };
const PAGO = ['CONFIRMED', 'RECEIVED'], VOLTOU = ['REFUNDED', 'CHARGEBACK_REQUESTED', 'CHARGEBACK_DISPUTE'];
const EVENTOS = ['CHECKOUT_PAID', 'SUBSCRIPTION_CREATED', 'SUBSCRIPTION_DELETED', 'SUBSCRIPTION_INACTIVATED', 'PAYMENT_CREATED', 'PAYMENT_CONFIRMED', 'PAYMENT_RECEIVED', 'PAYMENT_CREDIT_CARD_CAPTURE_REFUSED', 'PAYMENT_OVERDUE', 'PAYMENT_REFUNDED', 'PAYMENT_CHARGEBACK_REQUESTED'];

function criarApi(chave, busca = fetch) {
  const teste = chave.startsWith('$aact_hmlg_'), base = teste ? 'https://api-sandbox.asaas.com/v3' : 'https://api.asaas.com/v3';
  return { teste, async chama(metodo, rota, corpo) {
    const r = await busca(base + rota, { method: metodo, headers: { access_token: chave, 'User-Agent': '3rexfit', 'Content-Type': 'application/json' }, ...(corpo ? { body: JSON.stringify(corpo) } : {}), signal: AbortSignal.timeout(20000) });
    const j = await r.json().catch(() => ({}));
    // so o codigo do erro vai para o registro: a descricao pode trazer dado do aluno. Na pagina do cartao vai o motivo, sem nada do que foi preenchido
    const tira = t => Object.values(corpo?.customerData || {}).map(String).filter(v => v.length > 2).reduce((x, v) => x.split(v).join('***'), t);
    const q = rota.split(/[/?]/)[1], motivo = (j.errors || []).map(e => q === 'checkouts' ? `${e.code} (${tira(String(e.description || '')).slice(0, 160)})` : e.code).join(', ').slice(0, q === 'checkouts' ? 900 : 120);
    if (!r.ok) throw Object.assign(new Error(`asaas ${metodo} ${q}: http ${r.status} ${motivo}`), { http: 502, asaas: r.status });
    return j;
  } };
}

/* O que ja vai preenchido na pagina: nome e CPF do cadastro e o que o aluno completou no app. O Asaas so aceita com endereco inteiro: faltou algo, vai em branco.
   O endereco nao fica guardado no 3REX FIT. */
function dadosDe(c, b) {
  const s = (x, n) => String(x ?? '').trim().slice(0, n), num = x => s(x, 40).replace(/\D/g, ''), mail = x => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s(x, 120)) ? s(x, 120) : '', cel = x => (num(x).length === 11 ? num(x) : '');
  const e = b.end && typeof b.end === 'object' ? b.end : {}, d = { name: s(c.nome, 100), cpfCnpj: num(c.cpf), email: mail(c.email) || mail(b.email), phone: cel(c.telefone) || cel(b.tel), address: s(e.rua, 120), addressNumber: s(e.num, 10), postalCode: num(e.cep), province: s(e.bairro, 60) };
  if (d.cpfCnpj.length !== 11 || d.postalCode.length !== 8 || Object.values(d).some(v => !v)) return null;
  return { ...d, ...(/^\d{7}$/.test(String(e.ibge ?? '')) ? { city: +e.ibge } : {}) };
}
const pagina = ({ id, volta, plano, valor, per, due, dados }) => ({ ...(dados ? { customerData: dados } : {}), billingTypes: ['CREDIT_CARD'], chargeTypes: ['RECURRENT'], minutesToExpire: VALE, externalReference: id,
  callback: { successUrl: volta + id, cancelUrl: volta + 'nao', expiredUrl: volta + 'nao' }, items: [{ name: 'Mensalidade 3REX', description: String(plano || 'Plano').slice(0, 100), quantity: 1, value: valor }], subscription: { cycle: CICLO[per], nextDueDate: due } });
const VOLTA = '/aluno/?auto=';

/* dep: { db, api, mn (mensalidade), agora, so (fase de teste: so este CPF ativa) } */
function criar({ db, api, mn, so = '', agora = () => new Date(), log = console.log }) {
  const ped = id => db.doc('asaas/' + id), hojeBR = () => agoraBR(agora()), get = r => api.chama('GET', r);
  async function aluno(b, quem) {
    if (quem.equipe) { if (!refOk(b.cid)) throw erro('Aluno inválido.'); const c = (await db.doc('clientes/' + b.cid).get()).data(); if (!c) throw erro('Aluno não encontrado.', 404); return { cid: b.cid, c }; }
    const d = (await db.collection('clientes').where('cpf', '==', quem.cpf).limit(1).get()).docs[0]; if (!d) throw erro('Cadastro não encontrado. Fale com a recepção.', 404);
    return { cid: d.id, c: d.data() };
  }
  const ligada = c => ['ativa', 'recusada'].includes(c?.auto?.st);
  const planoDe = async k => refOk(k.planoId) ? (await db.doc('planos/' + k.planoId).get()).data() : null;
  const valorDe = (k, p) => Math.round((+(k.preco ?? p?.valor ?? k.valor) || 0) * 100) / 100;

  /* So o aluno ativa, porque e ele quem digita o cartao e autoriza. */
  async function ativar(b, quem, raiz) {
    if (quem.equipe || !quem.cpf) throw erro('Quem ativa é o aluno, no app dele.', 403);
    if (so && quem.cpf !== so) throw erro('A cobrança automática ainda não está disponível.', 409);
    if (b.ok !== true) throw erro('Marque a autorização para continuar.');
    const { cid, c } = await aluno(b, quem), k = refOk(b.kid) ? c.contratos?.[b.kid] : null, t = hojeBR();
    if (!k) throw erro('Plano não encontrado. Fale com a recepção.', 404);
    if (ligada(c)) throw erro('Você já está na cobrança automática.', 409);
    const p = await planoDe(k), per = p?.periodo || 'Mensal', valor = valorDe(k, p);
    if (k.cancelado || k.diaria || !CICLO[per] || valor < MINIMO) throw erro('Este plano não tem cobrança automática. Fale com a recepção.', 409);
    if ((k.susp || []).some(s => s.fim >= t.dia)) throw erro('Este plano tem uma suspensão. Fale com a recepção.', 409);
    if (pilates.regras(await pilates.tudo(db, 'modalidades')).pil(p, k.plano) && !c.fixo) throw erro('Peça à recepção para marcar o seu horário fixo do Pilates e depois ative.', 409);
    // dias 29 a 31 cobram no dia 28: assim a cobranca nunca cai depois do vencimento num mes curto
    const due = k.fim.slice(8) > '28' ? k.fim.slice(0, 8) + '28' : k.fim;
    if (due < t.dia) throw erro('Pague esta mensalidade primeiro. Depois é só ativar, e as próximas saem sozinhas no cartão.', 409);
    const dados = dadosDe(c, b), pre = dados ? curto(JSON.stringify(dados)) : '';
    const pend = db.doc('asaasAbertos/' + cid), a = (await pend.get()).data();
    if (a && (a.pre || '') === pre && a.kid === b.kid && a.valor === valor && a.due === due && a.ate > +agora() && (await ped(a.id).get()).data()?.st === 'aguardando') return { id: a.id, url: a.url, valor, due };
    const id = 'as' + crypto.randomBytes(16).toString('hex');
    const abre = d => api.chama('POST', '/checkouts', pagina({ id, volta: raiz + VOLTA, plano: k.plano, valor, per, due, dados: d }));
    // se o Asaas recusar algum dado, a pagina abre em branco e o aluno preenche la
    const z = await abre(dados).catch(e => { if (!dados || e.asaas !== 400) throw e; log('cobranca: pagina preenchida recusada,', e.message); return abre(null); });
    if (!cod(z.id)) throw Object.assign(new Error('asaas: pagina sem codigo'), { http: 502 });
    const url = noAsaas(z.link) || `https://${api.teste ? 'sandbox.' : ''}asaas.com/checkoutSession/show?id=${z.id}`;
    await ped(id).set({ st: 'aguardando', cid, kid: b.kid, planoId: k.planoId || '', plano: k.plano || '', nome: c.nome || '', valor, per, due, cpf: quem.cpf, checkout: z.id, dia: t.dia, hora: t.hora, teste: api.teste });
    await pend.set({ id, url, pre, kid: b.kid, valor, due, ate: +agora() + (VALE - 5) * 60000 });
    return { id, url, valor, due };
  }
  /* Liga a assinatura do Asaas ao aluno. Se ele concluiu duas paginas, a segunda e apagada na hora. */
  async function liga(id, sub) {
    const dup = await db.runTransaction(async tr => {
      const o = (await tr.get(ped(id))).data(), rc = db.doc('clientes/' + o.cid), c = (await tr.get(rc)).data();
      if (o.st !== 'aguardando') return o.sub !== sub;
      const outra = !c || (ligada(c) && c.auto.id !== id); tr.set(db.doc('asaasSub/' + sub), { id });
      tr.set(ped(id), { st: outra ? 'repetida' : 'ativa', sub, ligadaEm: hojeBR().dia }, { merge: true });
      if (!outra) tr.update(rc, { auto: { id, st: 'ativa', kid: o.kid, planoId: o.planoId, plano: o.plano, valor: o.valor, per: o.per, prox: o.due, desde: hojeBR().dia, ...(o.teste ? { teste: true } : {}) } });
      return outra;
    });
    if (dup) return apaga(sub);
    // o cadastro nasce na pagina do Asaas com os avisos ligados (sao cobrados): quem avisa e o app da 3REX
    try { const x = await get('/subscriptions/' + sub); if (cod(x.customer)) await api.chama('PUT', '/customers/' + x.customer, { notificationDisabled: true }); } catch (e) { log('cobranca: avisos do Asaas ficaram ligados,', e.message); }
  }
  const apaga = sub => api.chama('DELETE', '/subscriptions/' + sub).catch(e => { if (e.asaas !== 404) throw e; });
  /* Procura a assinatura que nasceu do pedido: pela pagina de pagamento e, se nao vier, pelo CPF do aluno. */
  async function procura(id, o) {
    if (o.st !== 'aguardando') return o.sub || '';
    const l = (await get(`/payments?checkoutSession=${o.checkout}&limit=10`)).data || [];
    let sub = l.map(x => x.subscription).find(cod);
    if (!sub && o.cpf) for (const c of (await get(`/customers?cpfCnpj=${o.cpf}&limit=10`)).data || []) {
      if (cod(c.id)) sub ||= ((await get(`/subscriptions?customer=${c.id}&limit=50`)).data || []).find(x => cod(x.id) && !x.deleted && x.checkoutSession === o.checkout)?.id; }
    if (sub) await liga(id, sub); return sub || '';
  }
  /* de quem e a assinatura. Desconhecida: ela diz de qual pagina nasceu, e a pagina diz de qual pedido */
  async function dono(sub) {
    const ja = async () => { const d = (await db.doc('asaasSub/' + sub).get()).data(); return d ? { id: d.id, o: (await ped(d.id).get()).data() } : null; };
    const d = await ja(); if (d) return d;
    const x = await get('/subscriptions/' + sub).catch(e => { if (e.asaas === 404) return {}; throw e; });
    const ck = [x.checkoutSession, ...(x.id && !cod(x.checkoutSession) ? (await get(`/subscriptions/${sub}/payments?limit=5`)).data || [] : []).map(p => p.checkoutSession)].find(cod); if (!ck) return null;
    const q = (await db.collection('asaas').where('checkout', '==', ck).limit(1).get()).docs[0]; if (q?.data().st !== 'aguardando') return null;
    await liga(q.id, sub); return ja();
  }
  const mexe = (cid, id, f) => db.runTransaction(async tr => { const rc = db.doc('clientes/' + cid), c = (await tr.get(rc)).data(); if (!c || c.auto?.id !== id) return; const n = f(c.auto, c); if (n) tr.update(rc, { auto: { ...c.auto, ...n } }); });
  const recado = async (chave, cid, tit, txt) => { const c = (await db.doc('clientes/' + cid).get()).data(), t = hojeBR(), r = db.doc('mensagens/as' + curto(chave)); if (!c || (await r.get()).exists) return;
    await r.set({ para: 'cli:' + cid, cpf: c.cpf || '', aid: '', gat: 'cobranca', tit, txt, d: t.dia, h: t.hora }); };
  /* O contrato que a assinatura paga. Ele muda de codigo a cada renovacao e quando a equipe troca o plano. */
  function contrato(c, a) {
    const ks = c?.contratos || {}, vale = x => ks[x] && !ks[x].cancelado && !ks[x].diaria; if (vale(a.kid)) return a.kid;
    const l = Object.keys(ks).filter(vale).sort((x, y) => (ks[x].fim < ks[y].fim ? 1 : -1)); return l.find(x => ks[x].planoId === a.planoId) || (l.length === 1 ? l[0] : '');
  }
  /* p: a cobranca, lida do Asaas. Serve para aviso repetido, atrasado ou fora de ordem. */
  async function trata(p) {
    if (!cod(p?.id) || !cod(p.subscription)) return 'nao e assinatura';
    const d = await dono(p.subscription); if (!d) return 'assinatura de fora do app';
    const { id, o } = d, c = (await db.doc('clientes/' + o.cid).get()).data(), a = c?.auto?.id === id ? c.auto : o;
    if (PAGO.includes(p.status)) {
      const mid = 'mn' + curto('asaas:' + p.id), rp = db.doc('pagamentos/' + mid);
      if ((await rp.get()).data()?.st !== 'pago') {
        const t = hojeBR(), kid = contrato(c, a), k = c?.contratos?.[kid], pl = k ? await planoDe(k) : null;
        const s = { st: 'aguardando', tipo: 'mensalidade', via: 'auto', cid: o.cid, kid: kid || '', planoId: k?.planoId || a.planoId, nome: o.nome, valor: +p.value, per: o.per, lim: k ? await pilates.limite(db, k, pl, LIM) : LIM, dia: t.dia, hora: t.hora, asaas: p.id };
        await rp.set(s); await mn.baixa(mid, s, 'asaas-' + p.id, 'credit_card', FORMA);
      }
      const prox = addP(String(p.dueDate), o.per);
      await mexe(o.cid, id, (x, cl) => ({ prox: prox > x.prox ? prox : x.prox, ...(cl.contratos?.[mid] ? { kid: mid, planoId: cl.contratos[mid].planoId } : {}), ...(x.st === 'recusada' && x.cobr === p.id ? { st: 'ativa', cobr: '', fatura: '' } : {}) }));
      return 'pago';
    }
    if (VOLTOU.includes(p.status)) { await mexe(o.cid, id, () => ({ alerta: `Pagamento de ${brl(p.value)} (vencimento ${br(p.dueDate)}) devolvido ou contestado no cartão. Confira no Asaas.` })); return 'devolvido'; }
    return 'aberto';
  }
  async function recusou(p) {
    const d = cod(p?.subscription) && await dono(p.subscription); if (!d || !['PENDING', 'OVERDUE'].includes(p.status)) return 'nada';
    let foi = false; await mexe(d.o.cid, d.id, x => { if (!ligada({ auto: x })) return null; foi = true; return { st: 'recusada', cobr: p.id, fatura: noAsaas(p.invoiceUrl) }; });
    if (foi) await recado('recusa:' + p.id, d.o.cid, 'O cartão não passou', `Não conseguimos cobrar a sua mensalidade de ${brl(p.value)} no cartão. Abra o Início do app para pagar no Pix ou com outro cartão.`);
    return 'recusado';
  }
  async function aviso(b) {
    const ev = String(b?.event || ''), x = b?.payment || b?.subscription || b?.checkout || {}; if (!cod(x.id)) return 'sem codigo';
    if (ev.startsWith('PAYMENT_')) { const p = await get('/payments/' + x.id); return ev === 'PAYMENT_OVERDUE' || ev === 'PAYMENT_CREDIT_CARD_CAPTURE_REFUSED' ? recusou(p) : trata(p); }
    if (ev === 'CHECKOUT_PAID') { const q = (await db.collection('asaas').where('checkout', '==', x.id).limit(1).get()).docs[0]; return q ? (await procura(q.id, q.data()) ? 'ligada' : 'ainda nao apareceu') : 'pagina de fora do app'; }
    if (ev === 'SUBSCRIPTION_CREATED') return await dono(x.id) ? 'ligada' : 'ainda nao apareceu';
    if (ev === 'SUBSCRIPTION_DELETED' || ev === 'SUBSCRIPTION_INACTIVATED') {
      const s = await get('/subscriptions/' + x.id).catch(e => { if (e.asaas === 404) return { deleted: true }; throw e; }); if (!s.deleted && s.status === 'ACTIVE') return 'continua ativa';
      const d = (await db.doc('asaasSub/' + x.id).get()).data(), o = d && (await ped(d.id).get()).data(); if (!o) return 'nada';
      await mexe(o.cid, d.id, y => ligada({ auto: y }) ? { st: 'cancelada', em: hojeBR().dia, por: 'Asaas', cobr: '', fatura: '' } : null); return 'cancelada';
    }
    return 'nada';
  }
  /* O app chama na volta da pagina e quando a data da cobranca passou: cobre um aviso que nao chegou. */
  async function conferir(b, quem) {
    const { cid, c } = await aluno(b, quem), id = idOk(b.id) ? b.id : c.auto?.id; if (!id) return { st: 'nenhuma' };
    const o = (await ped(id).get()).data(); if (!o || o.cid !== cid) throw erro('Pedido não encontrado.', 404);
    const sub = await procura(id, o);
    if (sub) for (const p of (await get(`/subscriptions/${sub}/payments?limit=20`)).data || []) if (PAGO.includes(p.status) && p.dueDate >= soma(hojeBR().dia, -60)) await trata({ ...p, subscription: sub });
    const n = (await db.doc('clientes/' + cid).get()).data().auto; return n?.id === id ? { st: n.st, prox: n.prox, valor: n.valor } : { st: 'aguardando' };
  }
  async function minha(b, quem) {
    const { cid, c } = await aluno(b, quem); if (!ligada(c)) throw erro('A cobrança automática não está ativa.', 409);
    const o = (await ped(c.auto.id).get()).data(); if (!cod(o?.sub)) throw erro('Assinatura não encontrada.', 404); return { cid, c, id: c.auto.id, o };
  }
  async function cancelar(b, quem) {
    const { cid, id, o } = await minha(b, quem);
    // vai pagar por fora: se o cartao passou nesse meio tempo, renova e nao deixa pagar de novo
    if (b.pagar) for (const p of (await get(`/subscriptions/${o.sub}/payments?limit=20`)).data || []) if (PAGO.includes(p.status) && !((await db.doc('pagamentos/mn' + curto('asaas:' + p.id)).get()).data()?.st === 'pago')) { await trata({ ...p, subscription: o.sub }); throw erro('O cartão acabou de passar e o seu plano foi renovado. Não precisa pagar.', 409); }
    await apaga(o.sub);
    await mexe(cid, id, () => ({ st: 'cancelada', em: hojeBR().dia, por: quem.equipe ? 'equipe' : 'aluno', cobr: '', fatura: '' }));
    await ped(id).set({ st: 'cancelada', canceladaEm: hojeBR().dia }, { merge: true }); return { st: 'cancelada' };
  }
  /* Depois de trocar o plano ou o preco: o cartao passa a ser cobrado no valor de hoje do contrato. So a equipe. */
  async function ajustar(b, quem) {
    if (!quem.equipe) throw erro('Só a equipe muda o valor.', 403);
    const { cid, c, id, o } = await minha(b, quem), kid = contrato(c, c.auto), k = c.contratos?.[kid], p = k && await planoDe(k); if (!k) throw erro('Não achei o plano ativo deste aluno.', 409);
    const valor = valorDe(k, p), per = p?.periodo || 'Mensal'; if (per !== o.per || valor < MINIMO) throw erro('Este plano tem outro período ou não tem valor. Cancele a cobrança automática e peça para o aluno ativar de novo.', 409);
    const z = await api.chama('PUT', '/subscriptions/' + o.sub, { value: valor, updatePendingPayments: true });
    if (+z.value !== valor) throw erro('O Asaas não aceitou o valor novo. Cancele a cobrança automática e peça para o aluno ativar de novo.', 409);
    await ped(id).set({ valor }, { merge: true }); await mexe(cid, id, () => ({ valor, kid, planoId: k.planoId || '', plano: k.plano || '' }));
    if (valor !== c.auto.valor) await recado(`valor:${id}:${valor}:${hojeBR().dia}`, cid, 'Valor da cobrança automática', `A sua mensalidade no cartão passa a ser de ${brl(valor)} (${k.plano || 'seu plano'}).`);
    return { st: 'ativa', valor };
  }
  const posso = async (b, quem) => ({ st: !so || quem.cpf === so ? 'sim' : 'nao' });
  return { posso, so: !!so, ativar, aviso, conferir, cancelar, ajustar };
}
/* quem(cracha) igual ao pagamento; chaveOk compara sem vazar tempo */
function porta(as, { segredo, quem, chaveOk, log = console.log }) {
  return async (req, resp) => {
    const org = req.get('origin'), a = req.query.a;
    resp.set('Access-Control-Allow-Origin', ORIGENS.includes(org) ? org : SITE); resp.set('Vary', 'Origin'); resp.set('Cache-Control', 'no-store');
    if (req.method === 'OPTIONS') { resp.set('Access-Control-Allow-Methods', 'GET, POST'); resp.set('Access-Control-Allow-Headers', 'Content-Type, Authorization'); resp.set('Access-Control-Max-Age', '3600'); return resp.status(204).end(); }
    if (req.method === 'GET') return resp.status(200).json({ ligado: !!as, so: !!as?.so });
    if (req.method !== 'POST' || !as) return resp.status(as ? 405 : 503).end();
    const b = req.body && typeof req.body === 'object' ? req.body : {};
    try {
      if (a === 'aviso') {
        if (!chaveOk(req.get('asaas-access-token'), segredo)) return resp.status(403).end();
        const r = await as.aviso(b); log('cobranca aviso:', String(b.event).slice(0, 50), r); return resp.status(200).json({ ok: true });
      }
      if (!['posso', 'ativar', 'conferir', 'cancelar', 'ajustar'].includes(a)) return resp.status(404).end();
      const u = await quem(String(req.get('authorization') || '').replace(/^Bearer /, '')).catch(() => null); if (!u) throw erro('Entre de novo no app para continuar.', 401);
      const z = await as[a](b, u, raizDe(org)); log('cobranca:', a, z.st || 'ok'); return resp.status(200).json(z);
    } catch (e) { log('cobranca erro:', a, e.message); return resp.status(e.http || 500).json({ erro: e.publico ? e.message : 'Não deu certo agora. Tente de novo em alguns minutos.' }); }
  };
}
module.exports = { criar, criarApi, porta, EVENTOS, FORMA };
/* usado pelo asaas.sh: confere a chave e deixa um unico aviso configurado no Asaas */
if (require.main === module) (async () => {
  const { ASAAS_CHAVE, ASAAS_SEGREDO, ASAAS_URL, ASAAS_EMAIL } = process.env, api = criarApi(ASAAS_CHAVE);
  if (process.argv[2] === 'conferir') { await api.chama('GET', '/customers?limit=1'); return console.log('ok'); }
  // abre e fecha uma pagina de cartao em cada endereco do app: mostra o que o Asaas recusa antes de instalar. Nada e cobrado
  if (process.argv[2] === 'provar') {
    const prova = async (raiz, dados) => { const z = await api.chama('POST', '/checkouts', pagina({ id: 'prova', volta: raiz + VOLTA, plano: 'Teste', valor: MINIMO, per: 'Mensal', due: soma(agoraBR(new Date()).dia, 5), dados })); await api.chama('POST', `/checkouts/${z.id}/cancel`).catch(() => {}); };
    for (const raiz of [NOVA, RAIZ]) await prova(raiz);
    // pessoa inventada (CPF de exemplo): se a pagina preenchida for recusada, a instalacao segue, porque o app abre em branco
    try { await prova(NOVA, dadosDe({ nome: 'Pessoa de Teste', cpf: '24971563792', email: 'teste@example.com', telefone: '27999990000' }, { end: { cep: '01001000', num: '1', rua: 'Praca da Se', bairro: 'Se', ibge: '3550308' } })); } catch (e) { return console.log('Aviso: a pagina ja preenchida foi recusada e vai abrir em branco. Mande esta linha para o Claude: ' + e.message); }
    return console.log('A pagina do cartao abriu certa, em branco e ja preenchida.');
  }
  const url = ASAAS_URL + '?a=aviso', corpo = { name: '3REX FIT', url, email: ASAAS_EMAIL, enabled: true, interrupted: false, apiVersion: 3, authToken: ASAAS_SEGREDO, sendType: 'SEQUENTIALLY', events: EVENTOS };
  const ja = ((await api.chama('GET', '/webhooks')).data || []).find(w => w.url === url);
  await api.chama(ja ? 'PUT' : 'POST', '/webhooks' + (ja ? '/' + ja.id : ''), corpo); console.log('ok');
})().catch(e => { console.log(e.message); process.exit(1); });
