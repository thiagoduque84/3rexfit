'use strict';
/* Grava no banco o resultado de um check-in vindo da TotalPass ou do Wellhub: check-ins do dia, presenca na aula reservada e avisos da recepcao. */
module.exports.criar = ({ db, APAGA, origem, via }) => ({
  jaTratado: async id => (await db.doc('integracoesLog/' + id).get()).exists,
  validado: async id => !!(await db.doc('integracoesLog/' + id).get()).data()?.ok,
  acharCliente: async cpf => {
    const q = await db.collection('clientes').where('cpf', '==', cpf).limit(1).get();
    return q.empty ? null : { id: q.docs[0].id, nome: q.docs[0].data().nome };
  },
  falhou: async r => { await db.doc('negados/' + r.dia).set({ lista: { [r.id]: { cid: r.cid, nome: r.nome, hora: r.hora, msg: r.msg } } }, { merge: true }); },
  gravar: r => db.runTransaction(async t => {
    const log = db.doc('integracoesLog/' + r.id), ck = db.doc('checkins/' + r.dia), ag = db.doc('agenda/' + r.dia), ng = db.doc('negados/' + r.dia);
    const [l, c, g, n] = await Promise.all([t.get(log), t.get(ck), t.get(ag), t.get(ng)]);
    if (l.exists && (l.data().ok || !r.ok)) return; // um 'validado' corrige um 'recusado' de aviso repetido, nunca o contrario
    // no Firestore, todas as leituras vem antes da primeira gravacao
    const meus = r.ok && r.cid ? Object.entries(g.data()?.lista || {}).filter(([, x]) => x.cid === r.cid && !x.pres) : [];
    const l2 = await Promise.all(meus.map(async ([aid, x]) => [aid, x.aula ? (await t.get(db.doc('aulas/' + x.aula))).data() : null, x]));
    t.set(log, { origem, dia: r.dia, hora: r.hora, ok: r.ok, status: r.status, cid: r.cid, plano: r.plano || '' });
    if (!r.ok) { t.set(ng, { lista: { [r.id]: { cid: r.cid, nome: r.nome, hora: r.hora, msg: r.msg } } }, { merge: true }); return; }
    if (n.data()?.lista?.[r.id]) t.set(ng, { lista: { [r.id]: APAGA } }, { merge: true });
    // aula agendada hoje: marca a presenca
    let mod = '';
    if (meus.length) {
      // mais de uma aula no dia: vale a da reserva que veio no aviso; sem ela, a de horario mais perto do check-in
      const min = h => { const [a, b] = String(h || '0:0').split(':'); return +a * 60 + +b; }, minha = x => r.wh && x[2].wh === r.wh ? 0 : 1;
      l2.sort((a, b) => minha(a) - minha(b) || Math.abs(min(a[1]?.hora) - min(r.hora)) - Math.abs(min(b[1]?.hora) - min(r.hora)));
      const [aid, aula] = l2[0];
      mod = aula?.mod || '';
      t.set(ag, { lista: { [aid]: { pres: r.hora, presVia: via } } }, { merge: true });
    }
    const ja = r.cid && Object.values(c.data()?.lista || {}).some(x => x.cid === r.cid);
    if (!ja) t.set(ck, { lista: { [r.id]: { cid: r.cid, nome: r.nome, hora: r.hora, origem, via, ...(mod ? { mod } : {}) } } }, { merge: true });
  })
});
