'use strict';
/* Matricula paga por link da InfinitePay: plano novo para quem se cadastrou pelo WhatsApp (mt...) ou comprou no site de vendas (st...). O contrato e a venda so nascem com o pagamento aprovado. */
const crypto = require('crypto');
const { agoraBR } = require('./nucleo');
const { NOVA, erro, codOk, txId, metodo, repetido, soma, pessoa, cadastro, limpa, GUARDA } = require('./pagamento');
const { addP } = require('./mensalidade');
const idOk = s => typeof s === 'string' && /^(mt|st)[a-f0-9]{32}$/.test(s);
const refOk = s => typeof s === 'string' && /^[\w-]{1,80}$/.test(s);
const VALE = 16, VALEP = 11; // vencido ha ate 16 dias (11 no Pilates) ainda renova o plano antigo, igual ao sistema
// a diaria paga da experimental fica como contrato de um dia e nao conta como plano
const emDia = (c, dia) => Object.values({ ...(c.contratos || {}), ...(c.contrato?.venda ? { _: c.contrato } : {}) }).some(k => !k.cancelado && !k.diaria && dia <= soma(k.fim, /pilates/i.test(k.plano || '') ? VALEP : VALE));
const pilates = (p, mods) => (p.mods || []).some(m => /pilates/i.test(mods[m]?.nome || m));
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
  const tudo = async c => Object.fromEntries((await db.collection(c).get()).docs.map(d => [d.id, d.data()]));
  /* O que o site mostra: os mesmos planos que a equipe marcou para a Duda informar. Nada daqui e particular. */
  async function vitrine() {
    const [cfg, planos, mods, aulas] = await Promise.all([db.doc('atendimento/config').get().then(x => x.data() || {}), tudo('planos'), tudo('modalidades'), tudo('aulas')]), t = agoraBR(agora());
    const l = Object.entries(planos).filter(([id, p]) => cfg.planos?.[id] === true && +p.valor >= 1).map(([id, p]) => {
      const per = p.periodo || 'Mensal', ms = (p.mods || []).filter(m => mods[m]);
      // Pilates depende de vaga: quem fecha e a equipe
      return { id, nome: p.nome, valor: +p.valor, periodo: per, mods: ms, lim: Object.fromEntries(ms.filter(m => +p.lim?.[m] > 0).map(m => [m, +p.lim[m]])), pilates: pilates(p, mods), compra: !pilates(p, mods) && addP(t.dia, per) > t.dia };
    });
    const usa = new Set(l.flatMap(p => p.mods)), grade = {};
    for (const a of Object.values(aulas)) if (!a.data && usa.has(a.mod)) { const d = (a.dias || []).map(Number).sort().join(''); ((grade[a.mod] ||= {})[d] ||= new Set()).add(a.hora + (a.fim && !(+a.vagas > 0) ? '-' + a.fim : '')); }
    return { planos: l, mods: Object.fromEntries([...usa].map(m => [m, { nome: mods[m].nome, grade: Object.entries(grade[m] || {}).sort().map(([d, h]) => ({ dias: [...d].map(Number), horas: [...h].sort() })) }])),
      endereco: String(cfg.endereco || '').slice(0, 300), mapa: /^https:\/\//.test(cfg.mapa || '') ? cfg.mapa : '' };
  }
  /* Compra no site: a pagina e publica, entao nunca diz se o CPF ja existe. O aluno so nasce com o pagamento aprovado. */
  async function pedir(b, raiz = NOVA) {
    const p = pessoa(b), t = agoraBR(agora()), cad = cadastro(b, t.dia); if (b.ok !== true) throw erro('Marque a autorização para continuar.');
    if (!refOk(b.planoId)) throw erro('Escolha o plano.');
    const [cfg, pl] = (await Promise.all([db.doc('atendimento/config').get(), db.doc('planos/' + b.planoId).get()])).map(x => x.data()), per = pl?.periodo || 'Mensal', valor = Math.round((+pl?.valor || 0) * 100) / 100;
    if (!pl || cfg?.planos?.[b.planoId] !== true || !(valor >= 1) || addP(t.dia, per) <= t.dia || pilates(pl, await tudo('modalidades'))) throw erro('Este plano não está à venda pelo site. Fale com a 3REX pelo WhatsApp.', 409);
    if (b.valor !== undefined && +b.valor !== valor) throw erro('O valor deste plano mudou. Atualize a página para ver o preço de agora.', 409);
    await limpa(db, t.dia).catch(() => {});
    const id = 'st' + crypto.randomBytes(16).toString('hex');
    const url = await api.link({ order_nsu: id, items: [{ quantity: 1, price: Math.round(valor * 100), description: ('Matricula 3REX - ' + pl.nome).slice(0, 80) }], redirect_url: raiz + '/planos/', webhook_url: aviso,
      customer: { name: p.nome, phone_number: '+' + (p.tel.length > 11 ? p.tel : '55' + p.tel) } });
    await ped(id).set({ st: 'aguardando', tipo: 'matricula', ...p, planoId: b.planoId, plano: pl.nome, valor, per, via: b.de === 'whatsapp' ? 'whatsapp' : 'site', dia: t.dia, hora: t.hora, cad, cadAte: soma(t.dia, GUARDA) });
    return { id, url, valor };
  }
  async function conferir(b) {
    const id = b.order_nsu, tx = b.transaction_nsu, slug = b.slug || b.invoice_slug; if (!idOk(id)) throw erro('Pedido inválido.');
    const s = (await ped(id).get()).data(); if (!s) throw erro('Pedido não encontrado.', 404);
    if (s.st !== 'aguardando') { await repetido({ db, api, agora, id, tx, slug, s }); return estado(id); }
    if (!codOk(tx) || !codOk(slug)) return { st: s.st };
    const m = await api.pago(id, tx, slug, s.valor); if (!m) return { st: s.st };
    const t = agoraBR(agora()), fim = addP(t.dia, s.per), site = id.startsWith('st'), k = s.cad || null;
    const zap = site ? (s.tel.length > 11 && s.tel.startsWith('55') ? s.tel.slice(2) : s.tel) : (await db.doc('clientes/' + s.cid).get()).data()?.telefone;
    const aut = (await db.collection('automacoes').where('gat', '==', 'venda').limit(5).get()).docs.find(d => d.data().on);
    const lead = zap && (await db.collection('leads').where('tel', '==', zap).limit(5).get()).docs.find(d => !d.data().cid);
    await db.runTransaction(async tr => {
      const uso = db.doc('pagamentosTx/' + txId(tx));
      const [a, u, c0] = await Promise.all([tr.get(ped(id)), tr.get(uso), site ? (k ? tr.get(db.collection('clientes').where('cpf', '==', k.cpf).limit(5)) : { docs: [] }) : tr.get(db.doc('clientes/' + s.cid))]);
      if (a.data().st !== 'aguardando') return;
      if (u.exists && u.data().id !== id) throw erro('Este pagamento já foi usado.', 409);
      /* No site: CPF novo entra como aluno; CPF ja cadastrado com o mesmo nascimento ganha o plano; nascimento diferente, ou pago depois que os dados sairam do pedido, a equipe confere. */
      const dono = k && c0.docs.find(d => d.data().nascimento === k.nascimento), novo = k && !c0.docs.length;
      const cid = !site ? s.cid : dono ? dono.id : novo ? 'c' + id.slice(2, 16) : '', rc = cid && db.doc('clientes/' + cid);
      const c = !site ? c0.data() : dono ? dono.data() : novo ? { nome: s.nome, cpf: k.cpf, telefone: zap, nascimento: k.nascimento, email: k.email, sexo: k.sexo, origem: 'Particular', obs: 'Cadastro feito no site de vendas.', criado: t.dia } : undefined;
      const vend = db.doc('vendas/' + t.dia.slice(0, 7)), base = { cid: c ? cid : '', nome: c?.nome || s.nome, cpf: c?.cpf || '', bruto: s.valor, desconto: 0, valor: s.valor, pagoEm: t.dia, hora: t.hora, comp: id.slice(-7).toUpperCase(), forma: metodo(m.metodo), online: true, ...(site ? { via: s.via } : {}) };
      const pg = { st: 'pago', metodo: m.metodo, pagoEm: t.dia, pagoHora: t.hora, ...(site ? { cad: null, cadAte: null, cid } : {}) }; tr.set(uso, { id });
      if (!c || emDia(c, t.dia)) { // a recepcao vendeu um plano, ou apagou o cadastro, depois que o link saiu
        if (site) { // a equipe precisa saber quem e e o que comprou
          const obs = `Pagou o plano ${s.plano} no site${k ? ' com o CPF ' + k.cpf : ''}, ` + (!k ? 'mas demorou e precisa refazer o cadastro' : c ? 'mas já tem um plano ativo' : 'que já está cadastrado com outra data de nascimento') + '. Conferir.';
          tr.set(db.doc('leads/' + (lead ? lead.id : 'l' + id.slice(2, 16))), lead ? { obs, perdido: false } : { nome: s.nome, tel: zap, email: k?.email || '', obj: '', origem: 'Site de vendas', criado: t.dia, hora: t.hora, contato: true, aulas: {}, obs }, { merge: true });
        }
        tr.set(vend, { lista: { [id]: { ...base, desc: 'Matrícula paga online · conferir o plano do aluno', tipo: 'avulso' } } }, { merge: true }); tr.set(ped(id), { ...pg, conferir: true }, { merge: true }); return;
      }
      tr.set(rc, { ...(novo ? c : {}), contratos: { [id]: { planoId: s.planoId, plano: s.plano, inicio: t.dia, fim, valor: s.valor, mes: t.dia.slice(0, 7) } } }, { merge: true });
      tr.set(vend, { lista: { [id]: { ...base, desc: s.plano, tipo: 'plano', planoId: s.planoId, inicio: t.dia, fim, log: [{ d: t.dia, h: t.hora, t: 'Matrícula pelo ' + (site ? 'site' : 'WhatsApp') + ', paga online (' + metodo(m.metodo) + ').' }] } } }, { merge: true });
      tr.set(ped(id), { ...pg, fim }, { merge: true });
      if (lead) tr.set(db.doc('leads/' + lead.id), { cid, matriculado: t.dia }, { merge: true });
      if (aut && !Object.values(c.contratos || {}).some(k => !k.diaria)) {
        const pn = String(c.nome).trim().split(' ')[0], f = x => String(x || '').replace(/\{nome\}/g, pn.charAt(0).toUpperCase() + pn.slice(1).toLowerCase()).replace(/\{plano\}/g, s.plano).replace(/\{vencimento\}/g, fim.split('-').reverse().join('/')).replace(/\{academia\}/g, '3REX Training Club');
        tr.set(db.doc('mensagens/' + id), { para: 'cli:' + cid, cpf: c.cpf || '', aid: aut.id, gat: 'venda', tit: f(aut.data().tit), txt: f(aut.data().txt), d: t.dia, h: t.hora });
      }
    });
    return estado(id);
  }
  async function estado(id) {
    if (!idOk(id)) throw erro('Pedido inválido.');
    const s = (await ped(id).get()).data(); if (!s) throw erro('Pedido não encontrado.', 404);
    return s.st === 'pago' ? { st: 'pago', fim: s.fim || '', plano: s.plano || '', ...(id.startsWith('st') ? { conferir: s.conferir === true } : {}) } : { st: s.st };
  }
  return { idOk, cobrar, conferir, estado, vitrine, pedir };
}
module.exports = { criar };
