'use strict';
/* Matricula paga por link da InfinitePay: plano novo para quem se cadastrou pelo WhatsApp. O contrato e a venda so nascem com o pagamento aprovado. */
const crypto = require('crypto');
const { agoraBR } = require('./nucleo');
const { erro, codOk, txId, metodo, repetido, soma } = require('./pagamento');
const { addP } = require('./mensalidade');
const idOk = s => typeof s === 'string' && /^mt[a-f0-9]{32}$/.test(s);
const refOk = s => typeof s === 'string' && /^[\w-]{1,80}$/.test(s);
const VALE = 16; // vencido ha ate 16 dias ainda renova o plano antigo, igual ao sistema
// a diaria paga da experimental fica como contrato de um dia e nao conta como plano
const emDia = (c, dia) => Object.values({ ...(c.contratos || {}), ...(c.contrato?.venda ? { _: c.contrato } : {}) }).some(k => !k.cancelado && !k.diaria && dia <= soma(k.fim, VALE));
function criar({ db, api, aviso, agora = () => new Date() }) {
  const ped = id => db.doc('pagamentos/' + id);
  async function cobrar({ cid, planoId, conv }) {
    if (!refOk(cid) || !refOk(planoId)) throw erro('Dados inválidos.');
    const [c, p] = (await Promise.all([db.doc('clientes/' + cid).get(), db.doc('planos/' + planoId).get()])).map(x => x.data()), t = agoraBR(agora());
    if (!c) throw erro('Cadastro não encontrado. Passe para a equipe.'); if (!p) throw erro('Plano não encontrado.');
    if (emDia(c, t.dia)) throw erro('Esta pessoa já tem um plano. A renovação é pelo app; para trocar de plano, passe para a equipe.');
    const valor = Math.round((+p.valor || 0) * 100) / 100, per = p.periodo || 'Mensal';
    if (!(valor >= 1) || addP(t.dia, per) <= t.dia) throw erro('Este plano não pode ser pago online. Passe para a equipe.');
    // um link aberto por pessoa: o mesmo plano no mesmo dia reaproveita o link
    const pend = db.doc('pagamentosAbertos/' + cid + '_matricula'), a = (await pend.get()).data();
    if (a && a.planoId === planoId && a.valor === valor && a.dia === t.dia && (await ped(a.id).get()).data()?.st === 'aguardando') return { id: a.id, url: a.url, valor };
    const id = 'mt' + crypto.randomBytes(16).toString('hex'), tel = String(c.telefone || '').replace(/\D/g, '');
    const url = await api.link({ order_nsu: id, items: [{ quantity: 1, price: Math.round(valor * 100), description: ('Matricula 3REX - ' + p.nome).slice(0, 80) }], webhook_url: aviso,
      customer: { name: String(c.nome).slice(0, 80), ...(tel.length === 10 || tel.length === 11 ? { phone_number: '+55' + tel } : {}) } });
    await ped(id).set({ st: 'aguardando', tipo: 'matricula', cid, planoId, plano: p.nome, nome: c.nome, valor, per, via: 'whatsapp', conv, avisado: false, dia: t.dia, hora: t.hora });
    await pend.set({ id, url, planoId, valor, dia: t.dia });
    return { id, url, valor };
  }
  async function conferir(b) {
    const id = b.order_nsu, tx = b.transaction_nsu, slug = b.slug || b.invoice_slug; if (!idOk(id)) throw erro('Pedido inválido.');
    const s = (await ped(id).get()).data(); if (!s) throw erro('Pedido não encontrado.', 404);
    if (s.st !== 'aguardando') { await repetido({ db, api, agora, id, tx, slug, s }); return estado(id); }
    if (!codOk(tx) || !codOk(slug)) return { st: s.st };
    const m = await api.pago(id, tx, slug, s.valor); if (!m) return { st: s.st };
    const t = agoraBR(agora()), fim = addP(t.dia, s.per), c1 = (await db.doc('clientes/' + s.cid).get()).data();
    const aut = (await db.collection('automacoes').where('gat', '==', 'venda').limit(5).get()).docs.find(d => d.data().on);
    const lead = c1 && (await db.collection('leads').where('tel', '==', c1.telefone).limit(5).get()).docs.find(d => !d.data().cid);
    await db.runTransaction(async tr => {
      const uso = db.doc('pagamentosTx/' + txId(tx)), rc = db.doc('clientes/' + s.cid);
      const [a, u, c0] = await Promise.all([tr.get(ped(id)), tr.get(uso), tr.get(rc)]);
      if (a.data().st !== 'aguardando') return;
      if (u.exists && u.data().id !== id) throw erro('Este pagamento já foi usado.', 409);
      const c = c0.data(), vend = db.doc('vendas/' + t.dia.slice(0, 7)), base = { cid: c ? s.cid : '', nome: c?.nome || s.nome, cpf: c?.cpf || '', bruto: s.valor, desconto: 0, valor: s.valor, pagoEm: t.dia, hora: t.hora, comp: id.slice(-7).toUpperCase(), forma: metodo(m.metodo), online: true };
      const pg = { st: 'pago', metodo: m.metodo, pagoEm: t.dia, pagoHora: t.hora }; tr.set(uso, { id });
      if (!c || emDia(c, t.dia)) { // a recepcao vendeu um plano, ou apagou o cadastro, depois que o link saiu
        tr.set(vend, { lista: { [id]: { ...base, desc: 'Matrícula paga online · conferir o plano do aluno', tipo: 'avulso' } } }, { merge: true }); tr.set(ped(id), { ...pg, conferir: true }, { merge: true }); return;
      }
      tr.set(rc, { contratos: { [id]: { planoId: s.planoId, plano: s.plano, inicio: t.dia, fim, valor: s.valor, mes: t.dia.slice(0, 7) } } }, { merge: true });
      tr.set(vend, { lista: { [id]: { ...base, desc: s.plano, tipo: 'plano', planoId: s.planoId, inicio: t.dia, fim, log: [{ d: t.dia, h: t.hora, t: 'Matrícula pelo WhatsApp, paga online (' + metodo(m.metodo) + ').' }] } } }, { merge: true });
      tr.set(ped(id), { ...pg, fim }, { merge: true });
      if (lead) tr.set(db.doc('leads/' + lead.id), { cid: s.cid, matriculado: t.dia }, { merge: true });
      if (aut && !Object.values(c.contratos || {}).some(k => !k.diaria)) {
        const pn = String(c.nome).trim().split(' ')[0], f = x => String(x || '').replace(/\{nome\}/g, pn.charAt(0).toUpperCase() + pn.slice(1).toLowerCase()).replace(/\{plano\}/g, s.plano).replace(/\{vencimento\}/g, fim.split('-').reverse().join('/')).replace(/\{academia\}/g, '3REX Training Club');
        tr.set(db.doc('mensagens/' + id), { para: 'cli:' + s.cid, cpf: c.cpf || '', aid: aut.id, gat: 'venda', tit: f(aut.data().tit), txt: f(aut.data().txt), d: t.dia, h: t.hora });
      }
    });
    return estado(id);
  }
  async function estado(id) {
    if (!idOk(id)) throw erro('Pedido inválido.');
    const s = (await ped(id).get()).data(); if (!s) throw erro('Pedido não encontrado.', 404);
    return s.st === 'pago' ? { st: 'pago', fim: s.fim || '', plano: s.plano || '' } : { st: s.st };
  }
  return { idOk, cobrar, conferir, estado };
}
module.exports = { criar };
