'use strict';
/* Avisos no celular do aluno, mesmo com o app fechado (Web Push).
   As mensagens sao as mesmas da aba Mensagens do app; as regras de data abaixo repetem ocorr() e msgsCli() das paginas.
   Um agendamento chama rodar() a cada 5 minutos. Os celulares ficam em aparelhos/{id}, gravados so pelo servidor. */
const crypto = require('crypto');
const { agoraBR, chaveOk } = require('./nucleo');
const { SITE, erro, soma } = require('./pagamento');
const { vigentes } = require('./treino');
const ESTADO = 'avisosEstado/geral', H12 = 12 * 36e5, FOLGA = 5000, MAXAP = 5;
const br = d => String(d).split('-').reverse().join('/');
const ms = (d, h) => Date.parse(`${d}T${h}:00-03:00`);
const horaDe = a => /^\d{2}:\d{2}$/.test(a.hora || '') ? a.hora : '08:00';
const idAp = u => crypto.createHash('sha256').update(u).digest('hex').slice(0, 40);

/* So os servicos oficiais de notificacao (Google, Apple, Mozilla, Microsoft): o endereco vem do celular e o servidor vai chama-lo. */
const HOSTS = /^(fcm\.googleapis\.com|([\w-]+\.)*push\.apple\.com|([\w-]+\.)*push\.services\.mozilla\.com|([\w-]+\.)*notify\.windows\.com)$/;
function inscricaoOk(s) {
  try {
    const u = new URL(s.endpoint), k = s.keys;
    return s.endpoint.length < 1000 && u.protocol === 'https:' && !u.port && !u.username && HOSTS.test(u.hostname) &&
      Buffer.from(k.p256dh, 'base64url').length === 65 && Buffer.from(k.auth, 'base64url').length === 16;
  } catch { return false; }
}

/* ---- mesmas contas do sistema ---- */
const cancOk = (k, t) => !!(k.cancelado && k.cancelado.data <= t);
const kAct = (k, t) => !cancOk(k, t) && (k.diaria ? k.inicio <= t && t <= k.fim : t <= soma(k.fim, 1)); // diaria: so no dia
const suspHoje = (k, t) => (k.susp || []).some(s => s.ini <= t && s.fim >= t);
const kList = c => {
  const m = { ...(c.contratos || {}) }; if (c.contrato?.venda && !m[c.contrato.venda]) m[c.contrato.venda] = c.contrato;
  return Object.values(m).filter(k => k && /^\d{4}-\d{2}-\d{2}$/.test(k.fim || ''));
};
const nPar = s => /^(wellhub|gympass|total)/i.test(s || '');
const parc = c => nPar(c.origem) && !kList(c).some(k => !k.diaria && !k.nf); // quem ja comprou plano aqui nao e mais do app parceiro
/* veio = ids de quem fez check-in ou reservou aula hoje; true quando foi pelo Wellhub ou pela TotalPass (diaria de um dia) */
function ativo(cid, c, t, veio) {
  const at = kList(c).filter(k => kAct(k, t));
  return at.length ? at.some(k => !suspHoje(k, t)) : veio.has(cid) && (veio.get(cid) || parc(c));
}
function noPub(cid, c, p, x) {
  if (!p || p === 'todos') return true; if (p === 'ativos') return ativo(cid, c, x.hoje, x.veio);
  const ks = kList(c).filter(k => kAct(k, x.hoje));
  if (p.startsWith('plano:')) return ks.some(k => k.planoId === p.slice(6));
  if (p.startsWith('mod:')) return ks.some(k => (x.planos[k.planoId]?.mods || []).includes(p.slice(4)));
  return !p.startsWith('cli:');
}
const temMusc = (c, x) => {
  const ks = kList(c).filter(k => kAct(k, x.hoje)); if (!ks.length) return parc(c); // com plano da 3REX, vale o plano
  return ks.some(k => { const m = x.planos[k.planoId]?.mods || []; return !m.length || m.includes('musc'); });
};
function texto(s, c, k, t) {
  const n = String(c.nome || '').split(' ')[0], nome = n.charAt(0).toUpperCase() + n.slice(1).toLowerCase();
  const pl = k?.plano || kList(c).filter(z => kAct(z, t)).map(z => z.plano).join(' + ');
  return String(s || '').replace(/\{nome\}/g, () => nome).replace(/\{plano\}/g, () => pl).replace(/\{vencimento\}/g, k ? br(k.fim) : '').replace(/\{academia\}/g, '3REX Training Club');
}
function ocorr(a, cid, c, x) {
  const o = [], t = x.hoje, cr = String(a.criado || '2000-01-01').slice(0, 10), dias = +a.dias || 0, poe = (key, d, k) => { if (d >= cr) o.push({ key, d, k }); };
  const l = kList(c).filter(k => !k.cancelado), ks = l.filter(k => !k.diaria && !l.some(k2 => k2 !== k && k2.planoId === k.planoId && k2.fim > k.fim));
  if (a.gat === 'cadastro' && c.criado) poe('c', soma(String(c.criado).slice(0, 10), dias));
  if (a.gat === 'aniv' && c.nascimento) [+t.slice(0, 4) - 1, +t.slice(0, 4)].forEach(y => poe('a' + y, y + c.nascimento.slice(4)));
  if (a.gat === 'vence') ks.filter(k => kAct(k, t)).forEach(k => poe('v' + k.fim, soma(k.fim, -dias), k));
  if (a.gat === 'vencido' && !ativo(cid, c, t, x.veio)) ks.forEach(k => poe('x' + k.fim, soma(k.fim, dias), k));
  if (a.gat === 'data' && a.data && (c.criado || '') <= a.data && noPub(cid, c, a.pub, x)) poe('d', a.data);
  return o;
}
/* treino montado pelo sistema: espera acabou ou o professor liberou */
const espera = (x, agora) => !!x.auto && !x.lib && (!!x.conf || (x.liberaEm && agora < x.liberaEm));

/* dep: { db, envia(inscricao, texto) => status http, agora() } */
function criar({ db, envia, agora = Date.now, log = console.log }) {
  const lista = async (col, d) => (await db.doc(col + '/' + d).get()).data()?.lista || {};
  const clientes = async cids => {
    const o = {}; for (let i = 0; i < cids.length; i += 200) (await db.getAll(...cids.slice(i, i + 200).map(c => db.doc('clientes/' + c)))).forEach(s => { if (s.exists) o[s.id] = s.data(); });
    return o;
  };

  async function ligar(b, quem) {
    if (!inscricaoOk(b.sub)) throw erro('Este celular não aceitou os avisos.');
    const q = await db.collection('clientes').where('cpf', '==', quem.cpf).limit(1).get(); if (q.empty) throw erro('Cadastro não encontrado.', 404);
    const cid = q.docs[0].id, id = idAp(b.sub.endpoint), { p256dh, auth } = b.sub.keys;
    // o mesmo celular com outro aluno passa a ser do ultimo que entrou
    await db.doc('aparelhos/' + id).set({ cid, em: agora(), sub: { endpoint: b.sub.endpoint, keys: { p256dh, auth } } });
    const meus = (await db.collection('aparelhos').where('cid', '==', cid).get()).docs.sort((x, y) => y.data().em - x.data().em);
    await Promise.all(meus.slice(MAXAP).map(d => d.ref.delete()));
    return { ok: true };
  }

  /* junta o que venceu depois de "de" e ate "ate": [cid, chave da mensagem no app, titulo, texto] */
  async function juntar(de, ate, est) {
    const t = agoraBR(new Date(ate)), dentro = z => z > de && z <= ate, sai = [], marca = {};
    const ap = {}; (await db.collection('aparelhos').get()).docs.forEach(d => { const x = d.data(); (ap[x.cid] = ap[x.cid] || []).push({ ref: d.ref, sub: x.sub }); });
    const auts = (await db.collection('automacoes').get()).docs.map(d => [d.id, d.data()]).filter(([, a]) => a.on && a.gat !== 'venda' && a.gat !== 'renov');
    // comunicado criado ou ligado depois da hora marcada tambem sai, uma vez so
    const vale = auts.filter(([id, a]) => {
      if (a.gat !== 'data') return [t.dia, soma(t.dia, -1)].some(d => dentro(ms(d, horaDe(a))));
      const z = a.data ? ms(a.data, horaDe(a)) : NaN; if (!(z <= ate && z > ate - H12) || est.enviados?.[id] === a.data) return false;
      marca[id] = a.data; return true;
    });
    const cids = Object.keys(ap); if (!cids.length) return { ap, sai, marca };
    const novas = (await db.collection('mensagens').where('d', '>=', soma(t.dia, -1)).get()).docs.filter(d => dentro(d.createTime.toMillis()));
    const treinos = {}, iso = [new Date(de).toISOString(), new Date(ate).toISOString()];
    for (const campo of ['liberaEm', 'libEm']) try {
      (await db.collectionGroup('treinos').where(campo, '>', iso[0]).where(campo, '<=', iso[1]).get()).docs.forEach(d => { treinos[d.ref.path] = d; });
    } catch (e) { log('avisos: treinos ainda sem indice', e.code || e.message); }
    const z8 = [t.dia, soma(t.dia, -1)].find(d => dentro(ms(d, '08:00')));
    if (!vale.length && !novas.length && !Object.keys(treinos).length && !z8) return { ap, sai, marca };

    const cli = await clientes(cids), planos = {}; (await db.collection('planos').get()).docs.forEach(d => { planos[d.id] = d.data(); });
    const veio = new Map(); if (vale.length) for (const c of ['checkins', 'agenda']) Object.values(await lista(c, t.dia)).forEach(x => x.cid && veio.set(x.cid, !!(veio.get(x.cid) || x.tp || x.wh || nPar(x.origem))));
    const x = { hoje: t.dia, planos, veio };
    const poe = (cid, key, tit, txt) => { const c = cli[cid]; if (c && ap[cid] && !c.lidas?.[key]) sai.push({ cid, key, tit, txt }); };
    for (const [id, a] of vale) for (const [cid, c] of Object.entries(cli)) for (const o of ocorr(a, cid, c, x))
      if (a.gat === 'data' || dentro(ms(o.d, horaDe(a)))) poe(cid, id + ':' + o.key, texto(a.tit, c, o.k, t.dia), texto(a.txt, c, o.k, t.dia));
    for (const d of novas) { const m = d.data(), cid = String(m.para || '').startsWith('cli:') ? m.para.slice(4) : ''; poe(cid, 'm:' + d.id, m.tit, m.txt); }
    for (const d of Object.values(treinos)) {
      const w = d.data(), quando = w.lib && w.libEm ? w.libEm : w.liberaEm; if (!w.auto || espera(w, iso[1]) || !(quando > iso[0] && quando <= iso[1])) continue;
      poe(d.ref.path.split('/')[1], 'tre:' + d.id + ':' + w.criado, 'Seu treino está pronto!', 'Abra a aba Treinos e escolha a série de hoje. Bom treino!');
    }
    // uma vez por dia, as 8h: treino que completou o prazo ontem
    if (z8) for (const cid of Object.keys(cli)) {
      const v = vigentes((await db.collection('clientes/' + cid + '/treinos').get()).docs.map(d => [d.id, d.data()]), iso[1]).find(([, w]) => w.auto || w.trc);
      if (v && v[1].validade && soma(v[1].validade, 1) === z8 && temMusc(cli[cid], x)) poe(cid, 'trv:' + v[0] + ':' + v[1].validade, 'Hora de trocar o treino', 'Seu treino completou o prazo. Abra a aba Treinos e toque em Solicitar troca de treino.');
    }
    return { ap, sai, marca };
  }

  async function rodar() {
    const ref = db.doc(ESTADO), ate = agora() - FOLGA, est = (await ref.get()).data();
    // primeira vez: comeca de agora, sem disparar o que ja passou
    if (!est) {
      const enviados = {}; (await db.collection('automacoes').get()).docs.forEach(d => { const a = d.data(); if (a.gat === 'data' && a.on && a.data && ms(a.data, horaDe(a)) <= ate) enviados[d.id] = a.data; });
      await ref.set({ ate, enviados }); return { ok: true, avisos: 0, primeira: true };
    }
    if (ate <= est.ate) return { ok: true, avisos: 0 };
    const { ap, sai, marca } = await juntar(Math.max(est.ate, ate - H12), ate, est);
    const velho = soma(agoraBR(new Date(ate)).dia, -3), enviados = Object.fromEntries(Object.entries({ ...est.enviados, ...marca }).filter(([, d]) => d > velho));
    // reserva este periodo antes de enviar: se duas chamadas correrem juntas, so uma envia
    const meu = await db.runTransaction(async tr => { if ((await tr.get(ref)).data()?.ate !== est.ate) return false; tr.set(ref, { ate, enviados }); return true; });
    if (!meu) return { ok: true, avisos: 0, ocupado: true };
    const fila = sai.flatMap(m => ap[m.cid].map(a => ({ a, corpo: JSON.stringify({ k: m.key, tit: String(m.tit || '3REX').slice(0, 100), txt: String(m.txt || '').slice(0, 400) }) })));
    let ok = 0, falhas = 0; const fora = new Map();
    for (let i = 0; i < fila.length; i += 20) await Promise.all(fila.slice(i, i + 20).map(async ({ a, corpo }) => {
      let s = await envia(a.sub, corpo); if (s === 0 || s === 429 || s >= 500) s = await envia(a.sub, corpo);
      if (s >= 200 && s < 300) ok++; else if (s === 404 || s === 410) fora.set(a.ref.path, a.ref); else { falhas++; log('avisos: envio recusado', s); }
    }));
    await Promise.all([...fora.values()].map(r => r.delete())); // app apagado ou avisos desligados no celular
    return { ok: true, avisos: ok, falhas, removidos: fora.size };
  }
  return { ligar, rodar };
}

function criarEnvio({ publica, privada }) {
  return async (sub, corpo) => {
    try {
      const wp = await import('web-push');
      return (await wp.sendNotification(sub, corpo, { TTL: 86400, urgency: 'high', timeout: 15000, vapidDetails: { subject: SITE + '/3rexfit/', publicKey: publica, privateKey: privada } })).statusCode;
    } catch (e) { return e.statusCode || 0; }
  };
}
function porta(av, quem, env, log = console.log) {
  return async (req, resp) => {
    resp.set('Access-Control-Allow-Origin', SITE); resp.set('Vary', 'Origin'); resp.set('Cache-Control', 'no-store');
    if (req.method === 'OPTIONS') { resp.set('Access-Control-Allow-Methods', 'GET, POST'); resp.set('Access-Control-Allow-Headers', 'Content-Type, Authorization'); resp.set('Access-Control-Max-Age', '3600'); return resp.status(204).end(); }
    try {
      if (!av) return resp.status(503).json({ erro: 'Avisos ainda não ligados.' });
      if (req.method === 'GET') return resp.status(200).json({ chave: env.publica });
      if (req.method !== 'POST') return resp.status(405).end();
      if (req.query.a === 'rodar') {
        if (!chaveOk(req.get('x-chave'), env.interna)) return resp.status(403).end();
        const z = await av.rodar(); log('avisos:', JSON.stringify(z)); return resp.status(200).json(z);
      }
      const q = await quem((/^Bearer (.+)$/.exec(req.get('authorization') || '') || [])[1]).catch(() => null);
      if (!q?.cpf) return resp.status(401).json({ erro: 'Entre de novo no app.' });
      return resp.status(200).json(await av.ligar(req.body && typeof req.body === 'object' ? req.body : {}, q));
    } catch (e) {
      log('avisos erro:', e.publico ? e.http : e.code || e.message);
      return resp.status(e.http || 500).json({ erro: e.publico ? e.message : 'Não deu certo agora. Tente de novo em alguns minutos.' });
    }
  };
}
module.exports = { criar, criarEnvio, porta, inscricaoOk };
