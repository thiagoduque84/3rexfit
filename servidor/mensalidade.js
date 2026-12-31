'use strict';
/* Mensalidade paga por link da InfinitePay (Pix ou cartao) com baixa automatica: renova o contrato igual a recepcao. */
const crypto = require('crypto');
const { agoraBR } = require('./nucleo');
const { NOVA, erro, codOk, txId, metodo, repetido, soma } = require('./pagamento');
const pilates = require('./pilates');
const idOk = s => typeof s === 'string' && /^mn[a-f0-9]{32}$/.test(s);
const brl = v => 'R$ ' + Number(v).toFixed(2).replace('.', ',');
const br = d => String(d).split('-').reverse().join('/');
const refOk = s => typeof s === 'string' && /^[\w-]{1,80}$/.test(s);
/* Mesma conta do sistema (addP): soma os meses e segura no ultimo dia do mes. */
function addP(ini, per) {
  const m = { Mensal: 1, Trimestral: 3, Semestral: 6, Anual: 12 }[per]; if (!m) return ini;
  const [a, b, d] = ini.split('-').map(Number), x = new Date(Date.UTC(a, b - 1 + m, 1)), u = new Date(Date.UTC(x.getUTCFullYear(), x.getUTCMonth() + 1, 0)).getUTCDate();
  x.setUTCDate(Math.min(d, u)); return x.toISOString().slice(0, 10);
}
/* Ativo ou bloqueado: renova a partir do vencimento antigo. Inativo (1 dia de carencia + 15 bloqueado, ou 10 no Pilates, igual ao sistema): e plano novo, com a data de hoje. */
const LIM = 16, inativo = (k, hoje, lim = LIM) => hoje > soma(k.fim, lim);
function vigencia(k, per, hoje, lim) { const ini = inativo(k, hoje, lim) ? hoje : k.fim; return { ini, fim: addP(ini, per) }; }
/* Bolsista: o plano ainda existe na lista e o valor dele (ou o que ficou combinado com o aluno) e zero. Desconto de 100% na venda nao conta. */
const zero = v => v != null && v !== '' && +v === 0, bolsa = (k, p) => !!p && zero(k.preco ?? p.valor);
function criar({ db, api, aviso, agora = () => new Date() }) {
  const ped = id => db.doc('pagamentos/' + id), hojeBR = () => agoraBR(agora());
  /* acha o contrato e confere se ele pode ser renovado agora */
  async function acha(b, quem) {
    const kid = b.kid; if (!refOk(kid)) throw erro('Plano inválido.');
    let cid = b.cid, c;
    if (quem.equipe) { if (!refOk(cid)) throw erro('Aluno inválido.'); c = (await db.doc('clientes/' + cid).get()).data(); }
    else { const q = await db.collection('clientes').where('cpf', '==', quem.cpf).limit(1).get(); if (q.docs[0]) { cid = q.docs[0].id; c = q.docs[0].data(); } }
    const k = c?.contratos?.[kid], t = hojeBR(); if (!k) throw erro('Plano não encontrado. Fale com a recepção.', 404);
    if (k.cancelado) throw erro('Este plano foi cancelado. Fale com a recepção.', 409);
    if ((k.susp || []).some(s => s.ini <= t.dia && s.fim >= t.dia)) throw erro('Este plano está suspenso. Fale com a recepção.', 409);
    const p = refOk(k.planoId) ? (await db.doc('planos/' + k.planoId).get()).data() : null, per = p?.periodo || 'Mensal', lim = await pilates.limite(db, k, p, LIM);
    if (inativo(k, t.dia, lim)) throw erro('Este plano já encerrou. Fale com a recepção para contratar um plano novo.', 409);
    if (!quem.equipe && k.fim > soma(t.dia, 10)) throw erro('Este plano já está em dia.', 409);
    return { kid, cid, c, k, t, p, per, lim };
  }
  async function cobrar(b, quem, raiz = NOVA) {
    const { kid, cid, c, k, t, p, per, lim } = await acha(b, quem);
    // com a cobranca automatica ligada, pagar por fora cobraria duas vezes
    const au = c.auto; if (['ativa', 'recusada'].includes(au?.st) && (kid === au.kid || (k.planoId === au.planoId && !c.contratos[au.kid]))) throw erro('Este plano está na cobrança automática do cartão. Para pagar de outro jeito, cancele a cobrança automática antes.', 409);
    const valor = Math.round((+(k.preco ?? p?.valor ?? k.valor) || 0) * 100) / 100, v = vigencia(k, per, t.dia, lim);
    if (!(valor >= 1) || v.fim <= v.ini) throw erro('Este plano não pode ser pago online. Fale com a recepção.', 409);
    // Pilates tem horario fixo: o aluno escolhe antes de pagar, e ele entra no cadastro junto com a renovacao
    const fixo = quem.equipe ? null : await pilates.confere(db, { cid, k, p, fixo: b.fixo, dia: t.dia }), px = fixo ? { fixo, fixoAnt: c.fixo || null } : {};
    // o mesmo link vale enquanto nada mudou, para nao existirem dois links abertos da mesma mensalidade
    const via = quem.equipe ? 'equipe' : 'app', pend = db.doc('pagamentosAbertos/' + cid + '_' + kid + '_' + via), a = (await pend.get()).data();
    if (a && a.valor === valor && a.fim === v.fim && (await ped(a.id).get()).data()?.st === 'aguardando') { if (fixo) await ped(a.id).set(px, { merge: true }); return { id: a.id, url: a.url, valor, ...v }; }
    const id = 'mn' + crypto.randomBytes(16).toString('hex'), tel = String(c.telefone || '').replace(/\D/g, '');
    const url = await api.link({ order_nsu: id, items: [{ quantity: 1, price: Math.round(valor * 100), description: ('Mensalidade 3REX - ' + (k.plano || 'plano')).slice(0, 80) }], webhook_url: aviso,
      ...(quem.equipe ? {} : { redirect_url: raiz + '/aluno/' }), customer: { name: String(c.nome || 'Aluno 3REX').slice(0, 80), ...(tel.length === 10 || tel.length === 11 ? { phone_number: '+55' + tel } : {}) } });
    await ped(id).set({ st: 'aguardando', tipo: 'mensalidade', cid, kid, planoId: k.planoId || '', nome: c.nome || '', valor, per, lim, via, dia: t.dia, hora: t.hora, ...px });
    await pend.set({ id, url, valor, fim: v.fim });
    return { id, url, valor, ...v };
  }
  const automacao = async () => (await db.collection('automacoes').where('gat', '==', 'renov').limit(5).get()).docs.find(d => d.data().on);
  function avisa(tr, aut, id, cid, c, plano, fim, t) {
    if (!aut) return;
    const pn = String(c.nome || '').trim().split(' ')[0], nome = pn.charAt(0).toUpperCase() + pn.slice(1).toLowerCase();
    const f = x => String(x || '').replace(/\{nome\}/g, nome).replace(/\{plano\}/g, plano || '').replace(/\{vencimento\}/g, br(fim)).replace(/\{academia\}/g, '3REX Training Club');
    tr.set(db.doc('mensagens/' + id), { para: 'cli:' + cid, cpf: c.cpf || '', aid: aut.id, gat: 'renov', tit: f(aut.data().tit), txt: f(aut.data().txt), d: t.dia, h: t.hora });
  }
  /* Bolsista renova sozinho no app, sem pagamento: so o proprio contrato e so se o plano dele custa R$ 0. */
  async function renovar(b, quem) {
    if (quem.equipe || !quem.cpf) throw erro('A equipe renova pela ficha do aluno.', 403);
    const { kid, cid, k, t, p, per, lim } = await acha(b, quem);
    if (k.diaria || !bolsa(k, p)) throw erro('Este plano tem mensalidade. Feche o app, abra de novo e use Pagar mensalidade.', 409);
    const v = vigencia(k, per, t.dia, lim); if (v.fim <= v.ini) throw erro('Este plano não pode ser renovado no app. Fale com a recepção.', 409);
    const fixo = await pilates.confere(db, { cid, k, p, fixo: b.fixo, dia: t.dia }), aut = await automacao(), id = 'mn' + crypto.randomBytes(16).toString('hex');
    await db.runTransaction(async tr => {
      const rc = db.doc('clientes/' + cid), c = (await tr.get(rc)).data(), x = c?.contratos?.[kid];
      // dois toques, ou a equipe mexeu no contrato no mesmo instante: nao renova duas vezes
      if (!x || x.fim !== k.fim || x.cancelado || x.planoId !== k.planoId || (x.preco ?? null) !== (k.preco ?? null)) throw erro('Este plano acabou de mudar. Confira o vencimento no app.', 409);
      const { anterior, ...velho } = x, novos = { ...c.contratos }; delete novos[kid];
      novos[id] = { planoId: x.planoId, plano: x.plano || '', inicio: x.inicio < v.ini ? x.inicio : v.ini, fim: v.fim, valor: 0, mes: t.dia.slice(0, 7), ...(x.preco != null ? { preco: x.preco } : {}), anterior: { venda: kid, k: velho } };
      tr.update(rc, { contratos: novos, ...(fixo && !pilates.igual(c.fixo, fixo) ? { fixo: { ...fixo, desde: t.dia } } : {}) });
      tr.set(db.doc('vendas/' + t.dia.slice(0, 7)), { lista: { [id]: { cid, nome: c.nome || '', cpf: c.cpf || '', bruto: 0, desconto: 0, valor: 0, pagoEm: t.dia, hora: t.hora, comp: id.slice(-7).toUpperCase(), online: true, desc: x.plano || 'Bolsista', tipo: 'plano', planoId: x.planoId, inicio: v.ini, fim: v.fim, renovacao: true, renovaDe: kid,
        log: [{ d: t.dia, h: t.hora, t: `Renovação sem custo feita pelo aluno no app: vencimento passou de ${br(x.fim)} para ${br(v.fim)}.` }] } } }, { merge: true });
      avisa(tr, aut, id, cid, c, x.plano, v.fim, t);
    });
    return { st: 'pago', fim: v.fim, plano: k.plano || '' };
  }
  async function conferir(b) {
    const id = b.order_nsu, tx = b.transaction_nsu, slug = b.slug || b.invoice_slug; if (!idOk(id)) throw erro('Pedido inválido.');
    const s = (await ped(id).get()).data(); if (!s) throw erro('Pedido não encontrado.', 404);
    if (s.st !== 'aguardando') { await repetido({ db, api, agora, id, tx, slug, s }); return estado(id); }
    if (!codOk(tx) || !codOk(slug)) return { st: s.st };
    const m = await api.pago(id, tx, slug, s.valor); if (!m) return { st: s.st };
    await baixa(id, s, tx, m.metodo, metodo(m.metodo));
    return estado(id);
  }
  /* Pagamento ja conferido (InfinitePay aqui, Asaas em assinatura.js): renova o contrato e lanca no Financeiro, uma vez so. */
  async function baixa(id, s, tx, meio, forma) {
    const t = hojeBR(), aut = await automacao();
    await db.runTransaction(async tr => {
      const uso = db.doc('pagamentosTx/' + txId(tx)), rc = db.doc('clientes/' + s.cid);
      const [a, u, c0] = await Promise.all([tr.get(ped(id)), tr.get(uso), tr.get(rc)]);
      if (a.data().st !== 'aguardando') return;
      if (u.exists && u.data().id !== id) throw erro('Este pagamento já foi usado.', 409);
      const c = c0.data(), ks = c?.contratos || {}, base = { cid: c ? s.cid : '', nome: c?.nome || s.nome, cpf: c?.cpf || '', bruto: s.valor, desconto: 0, valor: s.valor, pagoEm: t.dia, hora: t.hora, comp: id.slice(-7).toUpperCase(), forma, online: true };
      const vend = db.doc('vendas/' + t.dia.slice(0, 7)); tr.set(uso, { id });
      // o contrato pode ter sido renovado na recepcao depois que o link saiu: segue no que esta valendo agora
      const kid = ks[s.kid] && !ks[s.kid].cancelado ? s.kid : Object.keys(ks).filter(x => ks[x].planoId === s.planoId && !ks[x].cancelado).sort((x, y) => (ks[x].fim < ks[y].fim ? 1 : -1))[0];
      if (!kid) {
        tr.set(vend, { lista: { [id]: { ...base, desc: 'Mensalidade paga online · conferir o plano do aluno', tipo: 'avulso' } } }, { merge: true });
        tr.set(ped(id), { st: 'pago', semPlano: true, metodo: meio, pagoEm: t.dia, pagoHora: t.hora }, { merge: true }); return;
      }
      const k = ks[kid], novo = inativo(k, t.dia, s.lim), v = vigencia(k, s.per, t.dia, s.lim), { anterior, ...velho } = k, novos = { ...ks }; if (!novo) delete novos[kid]; // link pago depois que o plano encerrou vira plano novo
      novos[id] = { planoId: k.planoId || '', plano: k.plano || '', inicio: !novo && k.inicio < v.ini ? k.inicio : v.ini, fim: v.fim, valor: s.valor, mes: t.dia.slice(0, 7), ...(k.preco != null ? { preco: k.preco } : {}), ...(novo ? {} : { anterior: { venda: kid, k: velho } }) };
      // se a equipe mudou o horario depois que o link saiu, vale o da equipe
      const { fixo, fixoAnt } = a.data(), troca = fixo && pilates.igual(c.fixo, fixoAnt) && !pilates.igual(c.fixo, fixo);
      tr.update(rc, { contratos: novos, ...(troca ? { fixo: { ...fixo, desde: t.dia } } : {}) });
      tr.set(vend, { lista: { [id]: { ...base, desc: k.plano || 'Mensalidade', tipo: 'plano', planoId: k.planoId || '', inicio: v.ini, fim: v.fim, ...(novo ? {} : { renovacao: true, renovaDe: kid }), log: [{ d: t.dia, h: t.hora, t: novo ? `Plano novo pago online (${forma}): vale de ${br(v.ini)} a ${br(v.fim)} (${brl(s.valor)}).` : `Renovação online (${forma}): vencimento passou de ${br(k.fim)} para ${br(v.fim)} (${brl(s.valor)}).` }] } } }, { merge: true });
      tr.set(ped(id), { st: 'pago', fim: v.fim, plano: k.plano || '', metodo: meio, pagoEm: t.dia, pagoHora: t.hora }, { merge: true });
      avisa(tr, aut, id, s.cid, c, k.plano, v.fim, t);
    });
  }
  async function estado(id) {
    if (!idOk(id)) throw erro('Pedido inválido.');
    const s = (await ped(id).get()).data(); if (!s) throw erro('Pedido não encontrado.', 404);
    return s.st === 'pago' ? { st: 'pago', fim: s.fim || '', plano: s.plano || '' } : { st: s.st };
  }
  return { idOk, cobrar, renovar, conferir, estado, baixa };
}
module.exports = { criar, addP, vigencia, LIM, refOk };
