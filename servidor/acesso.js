'use strict';
/* Primeiro acesso do app do aluno: quem confere CPF e data de nascimento e o servidor, nao a tela.
   So quem passa por aqui ganha o registro acessos/{uid}, que o firestore.rules exige para o aluno ler ou gravar. */
const { SITE } = require('./pagamento');
const DOM = '@aluno.3rexfit.app', MAX = 6, ESPERA = 30 * 60000;
const erro = (m, http) => Object.assign(new Error(m), { http, publico: true });
/* O aluno digita os 8 numeros da data (DDMMAAAA) e o app manda para ca DDMMAA, a chave que as contas guardam desde o inicio (AAAA-MM-DD no cadastro) */
const senhaDe = n => /^\d{4}-\d{2}-\d{2}$/.test(n || '') ? n.slice(8, 10) + n.slice(5, 7) + n.slice(2, 4) : '';

function criar({ db, auth, agora = Date.now }) {
  const nada = e => { if (e.code === 'auth/user-not-found') return null; throw e; };
  /* conta a tentativa antes de conferir, para varias ao mesmo tempo nao passarem do limite */
  const conta = cpf => db.runTransaction(async t => {
    const ref = db.doc('acessosTent/' + cpf), x = (await t.get(ref)).data(), v = x && x.ate > agora() ? x : { n: 0, ate: agora() + ESPERA };
    if (v.n >= MAX) return false;
    t.set(ref, { n: v.n + 1, ate: v.ate }); return true;
  });
  return async function entrar({ cpf, senha }) {
    if (typeof cpf !== 'string' || !/^\d{11}$/.test(cpf) || typeof senha !== 'string' || !/^\d{6}$/.test(senha)) throw erro('Confira o CPF e a senha.', 400);
    const cs = (await db.collection('clientes').where('cpf', '==', cpf).limit(5).get()).docs, NAO = 'CPF ou senha incorretos. Se precisar, fale com a recepção da 3REX.';
    if (!cs.length) throw erro(NAO, 403);
    if (!await conta(cpf)) throw erro('Muitas tentativas. Espere 30 minutos ou fale com a recepção.', 429);
    const c = cs.find(d => senhaDe(d.data().nascimento) === senha);
    if (!c) throw erro(NAO, 403);
    const email = cpf + DOM, u = await auth.getUserByEmail(email).catch(nada);
    if (u && (await db.doc('acessos/' + u.uid).get()).exists) await auth.updateUser(u.uid, { password: senha }); // data corrigida no cadastro
    else {
      // conta que ninguem conferiu: sai a antiga e entra uma nova, para quem a criou perder o acesso
      if (u) await auth.deleteUser(u.uid);
      const n = await auth.createUser({ email, password: senha });
      await db.doc('acessos/' + n.uid).set({ cid: c.id, email });
    }
    await db.doc('acessosTent/' + cpf).set({ n: 0, ate: 0 });
    return { ok: true };
  };
}
function porta(entrar, saude, log = console.log) {
  return async (req, resp) => {
    resp.set('Access-Control-Allow-Origin', SITE); resp.set('Vary', 'Origin'); resp.set('Cache-Control', 'no-store');
    if (req.method === 'OPTIONS') { resp.set('Access-Control-Allow-Methods', 'GET, POST'); resp.set('Access-Control-Allow-Headers', 'Content-Type'); resp.set('Access-Control-Max-Age', '3600'); return resp.status(204).end(); }
    try {
      if (req.method === 'GET') { await saude(); return resp.status(200).json({ ok: true }); }
      if (req.method !== 'POST') return resp.status(405).end();
      const z = await entrar(req.body && typeof req.body === 'object' ? req.body : {});
      log('acesso: ok'); return resp.status(200).json(z);
    } catch (e) {
      log('acesso erro:', e.publico ? e.http : e.code || e.message); // nunca mostra CPF nem senha
      return resp.status(e.http || 500).json({ erro: e.publico ? e.message : 'Não deu certo agora. Tente de novo em alguns minutos.' });
    }
  };
}
module.exports = { criar, porta, senhaDe, DOM };
