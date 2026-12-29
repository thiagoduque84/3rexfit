'use strict';
/* Pagamentos online pelo Checkout Integrado da InfinitePay: diaria da experimental de HYROX e de musculacao com serie (aqui) e mensalidades (mensalidade.js).
   O valor e sempre definido aqui. O aluno so marca a aula depois que a InfinitePay confirma o pagamento. */
const crypto = require('crypto');
const { agoraBR, aulaNoDia } = require('./nucleo');
const VALOR = 20, SITE = 'https://thiagoduque84.github.io', RAIZ = SITE + '/3rexfit', NOVA = 'https://3rexfit.web.app'; // SITE e RAIZ: onde os arquivos ficam. NOVA: endereco que a gente divulga
/* Depois de pagar, a pessoa volta para o mesmo endereco em que estava. So valem os enderecos da 3REX. */
// os tres nomes que o site.sh tenta reservar, nesta ordem
const RAIZES = { [SITE]: RAIZ, ...Object.fromEntries(['3rexfit', '3rex-fit', '3rextraining'].map(n => ['https://' + n + '.web.app', 'https://' + n + '.web.app'])) };
const raizDe = origem => (Object.hasOwn(RAIZES, origem || '') ? RAIZES[origem] : NOVA);
const BASE = 'https://api.checkout.infinitepay.io';
const dig = s => String(s ?? '').replace(/\D/g, '');
const txt = (s, n) => (typeof s === 'string' ? s : '').replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
const idOk = s => typeof s === 'string' && /^hx[a-f0-9]{32}$/.test(s);
const txId = tx => crypto.createHash('sha256').update(tx).digest('hex').slice(0, 40);
const metodo = m => 'InfinitePay · ' + (m === 'pix' ? 'Pix' : 'Cartão');
const codOk = s => typeof s === 'string' && /^[\w.-]{4,120}$/.test(s);
const erro = (m, http = 400) => Object.assign(new Error(m), { http, publico: true });
const cpfOk = d => /^\d{11}$/.test(d) && !/^(\d)\1+$/.test(d) && [9, 10].every(n => { let t = 0; for (let i = 0; i < n; i++) t += +d[i] * (n + 1 - i); return (t * 10 % 11) % 10 === +d[n]; });
const GUARDA = 7; // dias que o cadastro de quem nao pagou fica no pedido
/* O que se paga na pagina de agendamento. pid e o plano criado quando ainda nao existe um de diaria com a modalidade. */
const MODS = {
  hyrox: { nome: 'HYROX', serie: '', pid: 'diaria-hyrox', plano: { nome: 'Diária HYROX', valor: VALOR, periodo: 'Diária', mods: ['hyrox'], lim: { hyrox: 1 } } },
  musc: { nome: 'musculação', serie: 'nossa', pid: 'diaria-musc', plano: { nome: 'Diária Musculação', valor: VALOR, periodo: 'Diária', mods: ['musc'], lim: {} } }
};
const min = s => { const [h, m] = String(s).split(':'); return +h * 60 + +m; };
/* Musculacao e um periodo aberto: a pessoa escolhe a chegada, de 30 em 30 minutos (igual a pagina). */
const chegadaOk = (a, h) => /^\d\d:\d\d$/.test(h || '') && min(h) >= min(a.hora) && min(h) <= min(a.fim || a.hora) - 30 && (min(h) - min(a.hora)) % 30 === 0;
const soma = (d, n) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };

const pessoa = b => {
  const nome = txt(b.nome, 80), tel = dig(b.tel);
  if (nome.split(' ').length < 2) throw erro('Escreva o nome completo.');
  if (tel.length < 10 || tel.length > 13) throw erro('Escreva o WhatsApp com DDD.');
  return { nome, tel };
};
/* Dados do cadastro de aluno. Nunca diz se o CPF ja existe: a pagina e publica. */
const cadastro = (b, hoje) => {
  const cpf = dig(b.cpf), nasc = String(b.nascimento || ''), d = new Date(nasc + 'T12:00:00Z');
  if (!cpfOk(cpf)) throw erro('CPF inválido. Confira os números.');
  if (!/^\d{4}-\d\d-\d\d$/.test(nasc) || isNaN(d) || d.toISOString().slice(0, 10) !== nasc || nasc > hoje || +hoje.slice(0, 4) - +nasc.slice(0, 4) > 110) throw erro('Confira a data de nascimento.');
  if (+hoje.slice(0, 4) - +nasc.slice(0, 4) - (hoje.slice(5) < nasc.slice(5) ? 1 : 0) < 18) throw erro('Para menores de 18 anos, o responsável precisa falar com a 3REX.');
  return { cpf, nascimento: nasc, email: txt(b.email, 120), sexo: ['Feminino', 'Masculino'].includes(b.sexo) ? b.sexo : '', obj: txt(b.obj, 200) };
};
/* Quem comecou e nao pagou: os dados pessoais saem do pedido depois de alguns dias. */
async function limpa(db, hoje) {
  const q = await db.collection('pagamentos').where('cadAte', '<', hoje).limit(20).get();
  await Promise.all(q.docs.map(d => db.doc('pagamentos/' + d.id).set({ cad: null, cadAte: null }, { merge: true })));
}

function criarApi(handle, busca = fetch) {
  const post = async (rota, corpo) => {
    const r = await busca(BASE + rota, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ handle, ...corpo }), signal: AbortSignal.timeout(15000) });
    const j = await r.json().catch(() => ({}));
    return { ok: r.ok, status: r.status, j };
  };
  return {
    async link(corpo) {
      const { ok, status, j } = await post('/links', corpo);
      const u = [j.url, j.link, j.checkout_url, j.data?.url].find(x => typeof x === 'string');
      let h = ''; try { const x = new URL(u); if (x.protocol === 'https:') h = x.hostname; } catch { /* sem endereco */ }
      if (!ok || !/(^|\.)infinitepay\.(io|com\.br)$/.test(h)) throw Object.assign(new Error('link: http ' + status + ' campos ' + Object.keys(j).slice(0, 10)), { http: 502 });
      return u;
    },
    async pago(order_nsu, transaction_nsu, slug, valor = VALOR) {
      const { ok, status, j } = await post('/payment_check', { order_nsu, transaction_nsu, slug });
      if (status >= 500) throw Object.assign(new Error('conferencia: http ' + status), { http: 502 });
      return ok && j.success === true && j.paid === true && Number(j.amount) >= Math.round(valor * 100) ? { metodo: txt(j.capture_method, 20) } : null;
    }
  };
}

/* dep: { db, api, aviso (endereco do nosso servidor), agora() } */
/* O link da InfinitePay aceita ser pago mais de uma vez. O segundo pagamento entra no Financeiro para alguem conferir e devolver. */
async function repetido({ db, api, agora, id, tx, slug, s }) {
  if (!codOk(tx) || !codOk(slug)) return;
  const uso = db.doc('pagamentosTx/' + txId(tx)); if ((await uso.get()).exists) return;
  const c = await api.pago(id, tx, slug, s.valor); if (!c) return;
  const t = agoraBR(agora());
  await db.runTransaction(async tr => {
    if ((await tr.get(uso)).exists) return;
    tr.set(uso, { id, repetido: true });
    tr.set(db.doc('vendas/' + t.dia.slice(0, 7)), { lista: { ['r' + txId(tx).slice(0, 16)]: { cid: s.cid || '', nome: s.nome, cpf: '', desc: 'PAGAMENTO REPETIDO · conferir e devolver', bruto: s.valor, desconto: 0, valor: s.valor, pagoEm: t.dia, hora: t.hora, comp: txId(tx).slice(0, 7).toUpperCase(), tipo: 'avulso', forma: metodo(c.metodo) } } }, { merge: true });
  });
}
function criar({ db, api, aviso, agora = () => new Date() }) {
  const ped = id => db.doc('pagamentos/' + id);
  async function novo(b, raiz = NOVA) {
    const p = pessoa(b); if (b.ok !== true) throw erro('Marque a autorização de contato para continuar.');
    const mod = b.mod === undefined ? 'hyrox' : b.mod; if (!Object.hasOwn(MODS, mod)) throw erro('Escolha a modalidade.');
    const id = 'hx' + crypto.randomBytes(16).toString('hex'), t = agoraBR(agora()), cad = b.cpf === undefined && mod === 'hyrox' ? null : cadastro(b, t.dia);
    await limpa(db, t.dia).catch(() => {});
    const url = await api.link({ order_nsu: id, items: [{ quantity: 1, price: VALOR * 100, description: 'Diaria 3REX - aula experimental ' + (mod === 'musc' ? 'musculacao' : 'HYROX') }], redirect_url: raiz + '/agendar/', webhook_url: aviso,
      customer: { name: p.nome, phone_number: '+' + (p.tel.length > 11 ? p.tel : '55' + p.tel) } });
    await ped(id).set({ st: 'aguardando', ...p, valor: VALOR, mod, dia: t.dia, hora: t.hora, ...(cad ? { cad, cadAte: soma(t.dia, GUARDA) } : {}) });
    return { id, url };
  }
  /* Confirma na propria InfinitePay. O aviso que chega nao tem assinatura, entao nunca vale sozinho. */
  async function conferir(b) {
    const id = b.order_nsu, tx = b.transaction_nsu, slug = b.slug || b.invoice_slug;
    if (!idOk(id)) throw erro('Pedido inválido.');
    const s = (await ped(id).get()).data(); if (!s) throw erro('Pedido não encontrado.', 404);
    if (s.st !== 'aguardando') { await repetido({ db, api, agora, id, tx, slug, s }); return estado(id); }
    if (!codOk(tx) || !codOk(slug)) return { st: s.st };
    const c = await api.pago(id, tx, slug); if (!c) return { st: s.st };
    const t = agoraBR(agora()), q = await db.collection('leads').where('tel', '==', s.tel).limit(5).get();
    const k = s.cad || null, md = MODS[s.mod] || MODS.hyrox;
    const pl = k ? (await db.collection('planos').where('periodo', '==', 'Diária').limit(20).get()).docs.find(d => +d.data().valor === VALOR && (d.data().mods || []).includes(s.mod)) : null;
    await db.runTransaction(async tr => {
      const uso = db.doc('pagamentosTx/' + txId(tx));
      const [a, u, agr] = await Promise.all([tr.get(ped(id)), tr.get(uso), k ? tr.get(db.collection('clientes').where('cpf', '==', k.cpf).limit(5)) : { docs: [] }]);
      if (a.data().st !== 'aguardando') return;
      if (u.exists && u.data().id !== id) throw erro('Este pagamento já foi usado.', 409);
      /* CPF novo: entra como aluno. CPF ja cadastrado com o mesmo nascimento: ganha a diaria e nada mais muda. Nascimento diferente: so oportunidade, para a equipe conferir. */
      const dono = k && agr.docs.find(d => d.data().nascimento === k.nascimento), cid = !k || (agr.docs.length && !dono) ? '' : dono ? dono.id : 'c' + id.slice(2, 16);
      const jaTem = q.docs.find(d => !d.data().cid || d.data().cid === cid), lid = jaTem ? jaTem.id : 'l' + id.slice(2, 16);
      const pg = { id, valor: VALOR, dia: t.dia, mod: s.mod }, tel = s.tel.length > 11 && s.tel.startsWith('55') ? s.tel.slice(2) : s.tel;
      const obs = k && !cid ? { obs: 'Pagou a diária com o CPF ' + k.cpf + ', que já está cadastrado com outra data de nascimento. Conferir.' } : {}, liga = cid ? { cid, diaria: true } : {};
      const plano = pl ? pl.data().nome : md.plano.nome, planoId = pl ? pl.id : md.pid;
      if (cid) {
        if (!pl) tr.set(db.doc('planos/' + planoId), md.plano);
        const contratos = { [id]: { planoId, plano, inicio: t.dia, fim: t.dia, valor: VALOR, mes: t.dia.slice(0, 7), diaria: true } };
        tr.set(db.doc('clientes/' + cid), dono ? { contratos } : { nome: s.nome, cpf: k.cpf, telefone: tel, nascimento: k.nascimento, email: k.email, sexo: k.sexo, origem: 'Particular', obs: 'Cadastro feito no agendamento online.' + (k.obj ? ' Objetivo: ' + k.obj : ''), criado: t.dia, contratos }, { merge: true });
      }
      tr.set(uso, { id });
      tr.set(ped(id), { st: 'pago', lid, metodo: c.metodo, pagoEm: t.dia, pagoHora: t.hora, ...(k ? { cad: null, cadAte: null, comCad: true, email: k.email, obj: k.obj, ...(cid ? { cid } : {}) } : {}) }, { merge: true });
      if (jaTem) tr.set(db.doc('leads/' + lid), { pagoExp: pg, perdido: false, ...liga, ...obs }, { merge: true });
      else tr.set(db.doc('leads/' + lid), { nome: s.nome, tel: s.tel, email: k?.email || '', obj: k?.obj || '', origem: 'Agendamento online', criado: t.dia, hora: t.hora, contato: true, aulas: {}, pagoExp: pg, ...liga, ...obs });
      tr.set(db.doc('vendas/' + t.dia.slice(0, 7)), { lista: { [id]: { cid, nome: s.nome, cpf: cid ? k.cpf : '', desc: cid ? plano : 'Diária · aula experimental ' + md.nome, bruto: VALOR, desconto: 0, valor: VALOR, pagoEm: t.dia, hora: t.hora, comp: id.slice(-7).toUpperCase(), forma: metodo(c.metodo),
        ...(cid ? { tipo: 'plano', planoId, inicio: t.dia, fim: t.dia, online: true } : { tipo: 'avulso' }) } } }, { merge: true });
    });
    return estado(id);
  }
  async function estado(id) {
    if (!idOk(id)) throw erro('Pedido inválido.');
    const s = (await ped(id).get()).data(); if (!s) throw erro('Pedido não encontrado.', 404);
    return s.st === 'aguardando' ? { st: s.st } : { st: s.st, nome: s.nome, tel: s.tel, mod: s.mod, cad: s.comCad === true, ...(s.data ? { data: s.data, hora: s.aulaHora } : {}) };
  }
  async function agendar(b) {
    const { id, data, aula } = b; if (!idOk(id)) throw erro('Pedido inválido.');
    if (!/^\d{4}-\d\d-\d\d$/.test(data || '') || typeof aula !== 'string' || !/^[\w-]{1,60}$/.test(aula)) throw erro('Escolha o dia e o horário.');
    const t = agoraBR(agora()); if (data < t.dia || data > soma(t.dia, 7)) throw erro('Escolha um dia dos próximos 7 dias.');
    return db.runTransaction(async tr => {
      const ref = db.doc('agenda/' + data); const [s0, a0, g0, e0] = await Promise.all([tr.get(ped(id)), tr.get(db.doc('aulas/' + aula)), tr.get(ref), tr.get(db.doc('diasEspeciais/' + data))]);
      const s = s0.data(), a = a0.data(); if (!s) throw erro('Pedido não encontrado.', 404);
      if (s.st === 'agendado') return { ok: true, data: s.data, hora: s.aulaHora };
      if (s.st !== 'pago') throw erro('O pagamento ainda não foi confirmado.', 402);
      const p = s.comCad ? s : pessoa(b), email = s.comCad ? '' : txt(b.email, 120), obj = s.comCad ? '' : txt(b.obj, 200); // com cadastro, valem os dados que ja foram pagos
      if (!a || a.mod !== s.mod || !aulaNoDia(aula, a, data, e0.data()) || (s.mod === 'musc' ? !chegadaOk(a, b.chegada) : false) || (data === t.dia && (s.mod === 'musc' ? b.chegada : a.hora) <= t.hora)) throw erro('Este horário não está mais disponível. Escolha outro.', 409);
      const hora = s.mod === 'musc' ? b.chegada : a.hora, serie = (MODS[s.mod] || MODS.hyrox).serie;
      const v = +a.vagas || 0, n = Object.values(g0.data()?.lista || {}).filter(x => x.aula === aula).length;
      if (v && n >= v) throw erro('Essa turma acabou de lotar. Escolha outro horário.', 409);
      const ag = id.slice(2, 18), k0 = s.cid ? (await tr.get(db.doc('clientes/' + s.cid))).data() : null;
      tr.set(ref, { lista: { [ag]: { aula, lid: s.lid, ...(s.cid ? { cid: s.cid } : {}), nome: p.nome, exp: true, hora: s.mod === 'musc' ? hora : '', serie, valor: VALOR, pago: true, via: 'online' } } }, { merge: true });
      tr.set(db.doc('leads/' + s.lid), { nome: p.nome, tel: p.tel, ...(email ? { email } : {}), ...(obj ? { obj } : {}), perdido: false, aulas: { [ag]: { data, aula, mod: a.mod, hora, serie, valor: VALOR, pago: true, ped: id } } }, { merge: true });
      if (k0?.contratos?.[id]) { // a diaria passa a valer no dia da aula
        tr.set(db.doc('clientes/' + s.cid), { contratos: { [id]: { inicio: data, fim: data } } }, { merge: true });
        tr.set(db.doc('vendas/' + s.pagoEm.slice(0, 7)), { lista: { [id]: { inicio: data, fim: data } } }, { merge: true });
      }
      tr.set(ped(id), { st: 'agendado', data, aula, aulaHora: hora }, { merge: true });
      return { ok: true, data, hora };
    });
  }
  return { novo, conferir, estado, agendar };
}
/* pg: diaria; mn: mensalidades; mt: matriculas do WhatsApp e do site de vendas; quem(cracha) -> { equipe: true } | { cpf } | null */
function porta(pg, mn = null, quem = async () => null, log = console.log, mt = null) {
  return async (req, resp) => {
    resp.set('Access-Control-Allow-Origin', SITE); resp.set('Vary', 'Origin'); resp.set('Cache-Control', 'no-store');
    if (req.method === 'OPTIONS') { resp.set('Access-Control-Allow-Methods', 'GET, POST'); resp.set('Access-Control-Allow-Headers', 'Content-Type, Authorization'); resp.set('Access-Control-Max-Age', '3600'); return resp.status(204).end(); }
    if (req.method === 'GET' && req.query.a === 'planos') { // vitrine do site de vendas
      if (!mt) return resp.status(503).end();
      try { return resp.status(200).json(await mt.vitrine()); } catch (e) { log('pagamento erro: planos', e.message); return resp.status(500).end(); }
    }
    if (req.method === 'GET') return resp.status(200).json({ ligado: !!pg, valor: VALOR, mensal: !!mn, musc: !!pg, pilates: !!mn, bolsa: !!mn });
    if (req.method !== 'POST' || !pg) return resp.status(pg ? 405 : 503).end();
    const b = req.body && typeof req.body === 'object' ? req.body : {}, a = req.query.a, raiz = raizDe(req.get?.('origin'));
    const doMes = [mn, mt].find(x => x?.idOk(b.order_nsu || b.id)) || pg;
    try {
      let z = null;
      if (a === 'novo') z = await pg.novo(b, raiz);
      else if (a === 'conferir' || a === 'aviso') z = await doMes.conferir(b);
      else if (a === 'estado') z = await doMes.estado(b.id);
      else if (a === 'agendar') z = await pg.agendar(b);
      else if (a === 'matricular' && mt) z = await mt.pedir(b, raiz);
      else if ((a === 'cobrar' || a === 'renovar') && mn) {
        const u = await quem(String(req.get('authorization') || '').replace(/^Bearer /, '')).catch(() => null);
        if (!u) throw erro('Entre de novo no sistema para continuar.', 401);
        z = a === 'renovar' ? await mn.renovar(b, u) : await mn.cobrar(b, u, raiz);
      }
      if (!z) return resp.status(404).end();
      log('pagamento:', a, z.st || 'ok');
      return resp.status(200).json(a === 'aviso' ? { ok: true } : z);
    } catch (e) {
      log('pagamento erro:', a, e.message);
      // aviso que nunca vai dar certo: responde ok para a InfinitePay nao ficar repetindo
      if (a === 'aviso' && e.publico) return resp.status(200).json({ ok: false });
      return resp.status(e.http || 500).json({ erro: e.publico ? e.message : 'Não deu certo agora. Tente de novo em alguns minutos.' });
    }
  };
}
module.exports = { criar, criarApi, porta, VALOR, SITE, RAIZ, NOVA, raizDe, erro, codOk, txId, metodo, repetido, soma, pessoa, cadastro, limpa, GUARDA };
