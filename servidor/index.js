'use strict';
const functions = require('@google-cloud/functions-framework');
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { tratarAviso, chaveOk, formato } = require('./nucleo');
initializeApp();
const db = getFirestore();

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
    t.set(log, { origem: 'TotalPass', dia: r.dia, hora: r.hora, ok: r.ok, status: r.status, cid: r.cid, plano: r.plano });
    if (!r.ok) { t.set(db.doc('negados/' + r.dia), { lista: { [r.id]: { cid: r.cid, nome: r.nome, hora: r.hora, msg: r.msg } } }, { merge: true }); return; }
    // aula agendada hoje: marca a presenca
    const meus = r.cid ? Object.entries(g.data()?.lista || {}).filter(([, x]) => x.cid === r.cid && !x.pres) : [];
    let mod = '';
    if (meus.length) {
      const [aid, x] = meus[0], aula = x.aula ? await t.get(db.doc('aulas/' + x.aula)) : null;
      mod = aula?.data()?.mod || '';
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
functions.http('totalpass', async (req, res) => {
  if (req.method === 'GET') return res.status(200).send('3REX FIT: servidor no ar');
  if (req.method !== 'POST') return res.status(405).end();
  if (!chaveOk(req.query.k, process.env.WEBHOOK_KEY)) return res.status(403).end();
  try {
    const r = await tratarAviso(req.body, { validar, banco });
    console.log('totalpass:', r.r, '|', formato(req.body));
    res.status(r.http).json({ resultado: r.r });
  } catch (e) { console.error('totalpass: erro', e.code || e.message); res.status(500).end(); }
});
