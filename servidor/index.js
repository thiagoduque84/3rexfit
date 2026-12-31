'use strict';
const functions = require('@google-cloud/functions-framework');
const { initializeApp } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const { tratarAviso, criarValidador, chaveOk, formato } = require('./nucleo');
const reservas = require('./reservas');
initializeApp({ projectId: 'rex-fit-10f0d' });
const db = getFirestore();
const { WEBHOOK_KEY, TP_PARCEIRO, TP_UNIDADE } = process.env;
const EU = 'https://southamerica-east1-rex-fit-10f0d.cloudfunctions.net/totalpass', dormir = ms => new Promise(f => setTimeout(f, ms));
/* Reservas so ligam depois do reservas.sh, que guarda as duas chaves no servidor. */
const res = TP_PARCEIRO && TP_UNIDADE ? reservas.criar({ conta: require('crypto').createHash('sha256').update(TP_UNIDADE).digest('hex').slice(0, 12), teste: TP_UNIDADE.startsWith('tp_sbx_'), db, APAGA: FieldValue.delete(), segredo: WEBHOOK_KEY, log: m => console.log('totalpass reservas:', m), api: reservas.criarApi({ parceiro: TP_PARCEIRO, unidade: TP_UNIDADE }) }) : null;

const banco = require('./registro').criar({ db, APAGA: FieldValue.delete(), origem: 'TotalPass', via: 'totalpass' });
const validar = criarValidador();
functions.http('totalpass', async (req, resp) => {
  if (req.method === 'GET') return resp.status(200).send('3REX FIT: servidor no ar');
  if (req.method !== 'POST') return resp.status(405).end();
  if (!chaveOk(req.get('x-chave') || req.query.k, WEBHOOK_KEY)) return resp.status(403).end();
  try {
    const acao = req.query.a;
    if (acao === 'sync' || acao === 'ligar' || acao === 'desligar') {
      if (!res) return resp.status(200).json({ ok: false, r: 'reservas ainda nao ligadas' });
      const z = acao === 'ligar' ? await res.ligar(EU + '?k=' + WEBHOOK_KEY) : acao === 'desligar' ? await res.desligar() : await res.sincronizar();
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
const pagamento = require('./pagamento'), mensalidade = require('./mensalidade'), matricula = require('./matricula');
const { getAuth } = require('firebase-admin/auth');
const { INFINITE_TAG } = process.env;
/* Mesma regra do firestore.rules: dono, equipe cadastrada ou aluno (CPF no login do app). */
async function quemE(cracha) {
  if (!cracha) return null;
  const u = await getAuth().verifyIdToken(cracha), em = String(u.email || '');
  const al = /^(\d{11})@aluno\.3rexfit\.app$/.exec(em); if (al) return (await db.doc('acessos/' + u.uid).get()).exists ? { cpf: al[1] } : null;
  if (u.email_verified && ['thiagoduque84@gmail.com', 'box3rex@outlook.com'].includes(em)) return { equipe: true };
  if ((await db.doc('equipe/' + u.uid).get()).exists) return { equipe: true };
  if (u.email_verified && em && !em.includes('/') && (await db.doc('equipe/' + em).get()).exists) return { equipe: true };
  return null;
}
const depPg = INFINITE_TAG ? { db, api: pagamento.criarApi(INFINITE_TAG), aviso: 'https://southamerica-east1-rex-fit-10f0d.cloudfunctions.net/pagamento?a=aviso' } : null;
functions.http('pagamento', depPg ? pagamento.porta(pagamento.criar(depPg), mensalidade.criar(depPg), quemE, console.log, matricula.criar(depPg)) : pagamento.porta(null));
/* Primeiro acesso do aluno: funcao separada, instalada pelo acesso.sh */
const acesso = require('./acesso');
functions.http('acesso', (req, resp) => acesso.porta(acesso.criar({ db, auth: getAuth() }), async () => { await getAuth().listUsers(1); await db.doc('config/checkin').get(); })(req, resp));
/* Avisos no celular do aluno: funcao separada, instalada pelo avisos.sh */
const avisos = require('./avisos');
const { AVISOS_PUBLICA, AVISOS_PRIVADA, AVISOS_CHAVE } = process.env;
functions.http('avisos', avisos.porta(AVISOS_PUBLICA && AVISOS_PRIVADA ? avisos.criar({ db, envia: avisos.criarEnvio({ publica: AVISOS_PUBLICA, privada: AVISOS_PRIVADA }) }) : null, quemE, { publica: AVISOS_PUBLICA, interna: AVISOS_CHAVE }));
/* Endereco de divulgacao (3rexfit.web.app): funcao separada, instalada pelo site.sh */
functions.http('site', require('./site').porta());
/* App dos professores de Pilates (/pilates/): funcao separada, instalada pelo professor.sh */
const professor = require('./professor');
functions.http('professor', professor.porta(professor.criar({ db, auth: getAuth(), APAGA: FieldValue.delete() }), { cracha: x => getAuth().verifyIdToken(x), quemE }));
/* Wellhub: funcao separada, instalada pelo wellhub.sh */
const wellhub = require('./wellhub');
const { WH_TOKEN, WH_SEGREDO, WH_UNIDADE, WH_PRODUTO, WH_AULAS, WH_TESTE, WH_SETUP, WH_CHAVE } = process.env;
const depWh = WH_TOKEN && WH_SEGREDO && WH_UNIDADE && WH_CHAVE ? { db, APAGA: FieldValue.delete(), segredo: WH_SEGREDO, gym: WH_UNIDADE, produto: +WH_PRODUTO || 0, comAulas: WH_AULAS === '1', teste: WH_TESTE === '1', log: x => console.log('wellhub:', x),
  registro: require('./registro').criar({ db, APAGA: FieldValue.delete(), origem: 'Wellhub', via: 'wellhub' }), api: wellhub.criarApi({ token: WH_TOKEN, gym: WH_UNIDADE, teste: WH_TESTE === '1', setup: WH_SETUP || '' }) } : null;
functions.http('wellhub', wellhub.porta(depWh ? wellhub.criar(depWh) : null, { segredo: WH_SEGREDO, chave: WH_CHAVE, chaveOk, eu: 'https://southamerica-east1-rex-fit-10f0d.cloudfunctions.net/wellhub' }));
/* Cobranca automatica no cartao (Asaas): funcao separada, instalada pelo asaas.sh */
const assinatura = require('./assinatura');
const { ASAAS_CHAVE, ASAAS_SEGREDO, ASAAS_SO } = process.env, apiAs = ASAAS_CHAVE && ASAAS_SEGREDO ? assinatura.criarApi(ASAAS_CHAVE) : null;
functions.http('cobranca', assinatura.porta(apiAs ? assinatura.criar({ db, api: apiAs, so: ASAAS_SO || '', mn: mensalidade.criar({ db }) }) : null, { segredo: ASAAS_SEGREDO, quem: quemE, chaveOk }));
