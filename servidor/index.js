'use strict';
const functions = require('@google-cloud/functions-framework');
const { initializeApp } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const { tratarAviso, chaveOk, formato } = require('./nucleo');
const reservas = require('./reservas');
initializeApp({ projectId: 'rex-fit-10f0d' });
const db = getFirestore();
const { WEBHOOK_KEY, TP_PARCEIRO, TP_UNIDADE } = process.env;
const EU = 'https://southamerica-east1-rex-fit-10f0d.cloudfunctions.net/totalpass', dormir = ms => new Promise(f => setTimeout(f, ms));
/* Reservas so ligam depois do reservas.sh, que guarda as duas chaves no servidor. */
const res = TP_PARCEIRO && TP_UNIDADE ? reservas.criar({ teste: TP_UNIDADE.startsWith('tp_sbx_'), db, APAGA: FieldValue.delete(), segredo: WEBHOOK_KEY, log: m => console.log('totalpass reservas:', m), api: reservas.criarApi({ parceiro: TP_PARCEIRO, unidade: TP_UNIDADE }) }) : null;

const banco = {
  jaTratado: async id => (await db.doc('integracoesLog/' + id).get()).exists,
  acharCliente: async cpf => {
    const q = await db.collection('clientes').where('cpf', '==', cpf).limit(1).get();
    return q.empty ? null : { id: q.docs[0].id, nome: q.docs[0].data().nome };
  },
  gravar: r => db.runTransaction(async t => {
    const log = db.doc('integracoesLog/' + r.id), ck = db.doc('checkins/' + r.dia), ag = db.doc('agenda/' + r.dia);
    const [l, c, g] = await Promise.all([t.get(log), t.get(ck), t.get(ag)]);
    if (l.exists) return;
    // no Firestore, todas as leituras vem antes da primeira gravacao
    const meus = r.ok && r.cid ? Object.entries(g.data()?.lista || {}).filter(([, x]) => x.cid === r.cid && !x.pres) : [];
    const l2 = await Promise.all(meus.map(async ([aid, x]) => [aid, x.aula ? (await t.get(db.doc('aulas/' + x.aula))).data() : null]));
    t.set(log, { origem: 'TotalPass', dia: r.dia, hora: r.hora, ok: r.ok, status: r.status, cid: r.cid, plano: r.plano });
    if (!r.ok) { t.set(db.doc('negados/' + r.dia), { lista: { [r.id]: { cid: r.cid, nome: r.nome, hora: r.hora, msg: r.msg } } }, { merge: true }); return; }
    // aula agendada hoje: marca a presenca
    let mod = '';
    if (meus.length) {
      // mais de uma aula no dia: vale a de horario mais perto do check-in
      const min = h => { const [a, b] = String(h || '0:0').split(':'); return +a * 60 + +b; };
      l2.sort((a, b) => Math.abs(min(a[1]?.hora) - min(r.hora)) - Math.abs(min(b[1]?.hora) - min(r.hora)));
      const [aid, aula] = l2[0];
      mod = aula?.mod || '';
      t.set(ag, { lista: { [aid]: { pres: r.hora, presVia: 'totalpass' } } }, { merge: true });
    }
    const ja = r.cid && Object.values(c.data()?.lista || {}).some(x => x.cid === r.cid);
    if (!ja) t.set(ck, { lista: { [r.id]: { cid: r.cid, nome: r.nome, hora: r.hora, origem: 'TotalPass', via: 'totalpass', ...(mod ? { mod } : {}) } } }, { merge: true });
  })
};
async function validar(link) {
  try {
    const r = await fetch(link, { method: 'POST', redirect: 'manual', headers: { 'Content-Type': 'application/json' }, body: '{}', signal: AbortSignal.timeout(15000) });
    return { status: r.status, texto: (await r.text()).slice(0, 2000) };
  } catch (e) { return { status: 0, texto: '' }; }
}
functions.http('totalpass', async (req, resp) => {
  if (req.method === 'GET') return resp.status(200).send('3REX FIT: servidor no ar');
  if (req.method !== 'POST') return resp.status(405).end();
  if (!chaveOk(req.get('x-chave') || req.query.k, WEBHOOK_KEY)) return resp.status(403).end();
  try {
    const acao = req.query.a;
    if (acao === 'sync' || acao === 'ligar') {
      if (!res) return resp.status(200).json({ ok: false, r: 'reservas ainda nao ligadas' });
      const z = acao === 'ligar' ? await res.ligar(EU + '?k=' + WEBHOOK_KEY) : await res.sincronizar();
      console.log('totalpass reservas:', JSON.stringify(z)); return resp.status(200).json(z);
    }
    const rs = [req.body, req.body?.data, req.body?.booking].find(x => x && typeof x === 'object' && x.slot);
    if (rs) {
      const tratar = async quando => {
        const z = res ? await res.reserva(rs) : 'reservas nao ligadas';
        console.log('totalpass reserva:', z, '| status', String(rs.slot.status).slice(0, 20), '|', quando, '|', formato(req.body)); return z;
      };
      /* A TotalPass so espera a confirmacao depois do nosso "recebi". Por isso o servidor responde na hora e
         chama a si mesmo para tratar a reserva em seguida (depois da resposta, a nuvem pausa este pedido). */
      if (acao === 'depois') {
        await dormir(2000); const z = await tratar('depois da resposta');
        if (z.startsWith('teste do portal')) { await dormir(4000); await res.reserva(rs); }
        return resp.status(200).json({ resultado: z });
      }
      const chamada = fetch(EU + '?a=depois', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-chave': WEBHOOK_KEY }, body: JSON.stringify(req.body) }).then(r => r.ok, () => false);
      const foi = await Promise.race([chamada, dormir(700).then(() => true)]);
      return resp.status(200).json({ resultado: foi ? 'recebido' : await tratar('na hora') });
    }
    const r = await tratarAviso(req.body, { validar, banco });
    console.log('totalpass:', r.r, '|', formato(req.body));
    resp.status(r.http).json({ resultado: r.r });
  } catch (e) { console.error('totalpass: erro', e.code || e.message); resp.status(500).end(); }
});
/* Pagamentos online (InfinitePay): funcao separada, instalada pelo pagamento.sh */
const pagamento = require('./pagamento'), mensalidade = require('./mensalidade');
const { getAuth } = require('firebase-admin/auth');
const { INFINITE_TAG } = process.env;
/* Mesma regra do firestore.rules: dono, equipe cadastrada ou aluno (CPF no login do app). */
async function quemE(cracha) {
  if (!cracha) return null;
  const u = await getAuth().verifyIdToken(cracha), em = String(u.email || '');
  const al = /^(\d{11})@aluno\.3rexfit\.app$/.exec(em); if (al) return { cpf: al[1] };
  if (u.email_verified && ['thiagoduque84@gmail.com', 'box3rex@outlook.com'].includes(em)) return { equipe: true };
  if ((await db.doc('equipe/' + u.uid).get()).exists) return { equipe: true };
  if (u.email_verified && em && !em.includes('/') && (await db.doc('equipe/' + em).get()).exists) return { equipe: true };
  return null;
}
const depPg = INFINITE_TAG ? { db, api: pagamento.criarApi(INFINITE_TAG), aviso: 'https://southamerica-east1-rex-fit-10f0d.cloudfunctions.net/pagamento?a=aviso' } : null;
functions.http('pagamento', depPg ? pagamento.porta(pagamento.criar(depPg), mensalidade.criar(depPg), quemE) : pagamento.porta(null));
/* Atendimento por IA no WhatsApp: funcao separada, instalada pelo atendimento.sh */
const atendimento = require('./atendimento');
const { ANTHROPIC_API_KEY, IA_MODELO, ZAP_TOKEN, ZAP_FONE, ZAP_SEGREDO, ZAP_VERIFICA } = process.env;
const ATD = 'https://southamerica-east1-rex-fit-10f0d.cloudfunctions.net/atendimento';
const atd = () => {
  if (!ANTHROPIC_API_KEY) return null;
  const Anthropic = require('@anthropic-ai/sdk');
  return atendimento.criar({ db, ia: atendimento.criarIA(new Anthropic({ timeout: 40000, maxRetries: 1 }), IA_MODELO || undefined), zap: atendimento.criarZap({ token: ZAP_TOKEN, fone: ZAP_FONE }) });
};
functions.http('atendimento', atendimento.porta({ at: atd(), quem: quemE, env: { segredo: ZAP_SEGREDO, verifica: ZAP_VERIFICA, fone: ZAP_FONE },
  /* A Meta quer resposta rapida; o servidor chama a si mesmo e responde ao cliente nesse segundo pedido. */
  chamar: b => Promise.race([dormir(700), fetch(ATD + '?a=depois', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-chave': atendimento.chaveInterna(ZAP_SEGREDO) }, body: JSON.stringify(b) }).catch(e => console.error('atendimento: chamada', e.message))]) }));
