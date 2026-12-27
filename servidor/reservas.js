'use strict';
/* Reservas da TotalPass (Booking API): espelha a grade no app deles, recebe reservas e devolve cancelamentos.
   Rede e banco entram por parametro, para poder ser testado sozinho. */
const crypto = require('crypto');
const { agoraBR, aulaNoDia, dig, links } = require('./nucleo');
const DIAS = 3;                          // hoje e os 2 dias seguintes
const FORA = /pilates|muscula/i;         // pilates nao aceita TotalPass; musculacao nao tem agendamento
const CANC = /cancel|denied|fail|expired/i;
const HEX = /^[\w-]{6,64}$/;

const soma = (d, n) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const mins = h => { const [a, b] = String(h || '0:0').split(':'); return +a * 60 + +b; };
const hm = m => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
const ampm = h => { const m = mins(h), H = Math.floor(m / 60); return String(H % 12 || 12).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0') + (H < 12 ? ' AM' : ' PM'); };
const norm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
const chave = (aid, dia) => dia + '_' + aid;
const refDe = (aid, dia) => '3rex-' + aid + '-' + dia;

/* Aula no formato da TotalPass. Abre no dia anterior, quando termina aquele mesmo horario (mesma regra do app do aluno). */
function ocorrencia(aid, a, titulo, dia, slots) {
  const ini = mins(a.hora), fim = Math.max(mins(a.fim || a.hora), ini + 1);
  return {
    title: titulo, responsible: a.prof || '3REX Training Club', duration: a.fim ? fim - ini : 50, slots, timezone: 'pt-BR',
    eventDate: dia, startTime: ampm(a.hora), status: 'ACTIVE', externalReference: refDe(aid, dia),
    bookingWindow: { minTimeToBook: soma(dia, -1) + ' ' + ampm(a.fim || a.hora), maxTimeToBook: dia + ' ' + ampm(hm(ini - 1)) }
  };
}

/* Aceita o aviso (webhook) e o item da lista de reservas, que tem formatos diferentes. */
function lerReserva(b) {
  const s = b?.slot || b || {}, e = b?.event || {}, u = b?.user || {};
  return {
    id: String(s.id || s._id || ''), status: String(s.status || ''), uuid: String(e.eventOccurrenceUuid || b?.eventOccurrenceUuid || e.id || ''),
    eventId: String(b?.eventId ?? ''), titulo: String(e.title || ''), data: String(s.date || b?.slotDate || ''), hora: String(b?.startTime || '').slice(0, 5),
    link: (l => (l.find(([k]) => /confirm/i.test(k)) || l.find(([k, u]) => /confirm/i.test(u)) || l.find(([k]) => k === 'endpoint') || [])[1] || '')(links(b)), // so enderecos da propria TotalPass
    nome: String(u.name || 'Aluno TotalPass').trim().slice(0, 80), cpf: dig(u.document_number), tel: dig(u.phone), email: String(u.email || '').trim().slice(0, 120)
  };
}

/* Descobre a aula e o dia: primeiro pelo codigo guardado; se nao houver, pelo nome, dia e hora. */
function acharAula(r, ocor, aulas, mods, esp = {}) {
  for (const f of [o => r.uuid && o.uuid === r.uuid, o => r.eventId && String(o.eventId) === r.eventId]) {
    const k = Object.keys(ocor).filter(x => f(ocor[x]));
    if (k.length === 1) return { dia: k[0].slice(0, 10), aid: k[0].slice(11) };
  }
  const c = [];
  const m = r.data.match(/^(\d{4}-\d{2}-\d{2})(?:T(\d{2}:\d{2}))?/);
  if (m) { c.push([m[1], r.hora || m[2]]); const d = new Date(r.data); if (/Z|[+-]\d{2}:?\d{2}$/.test(r.data) && !isNaN(d)) { const x = agoraBR(d); c.push([x.dia, r.hora || x.hora]); } }
  const ach = new Set();
  for (const [dia, hora] of c) for (const [aid, a] of Object.entries(aulas))
    if (a.hora === hora && aulaNoDia(aid, a, dia, esp[dia]) && norm(mods[a.mod]?.nome) === norm(r.titulo)) ach.add(chave(aid, dia));
  if (ach.size !== 1) return null;
  const k = [...ach][0]; return { dia: k.slice(0, 10), aid: k.slice(11) };
}

/* conta = marca da chave da unidade: os codigos das aulas guardados com outra chave (ex.: a de teste) nao valem. */
function criar({ db, api, APAGA, segredo, teste = false, conta = '', log = () => {}, agora = () => new Date() }) {
  const todos = async c => Object.fromEntries((await db.collection(c).get()).docs.map(d => [d.id, d.data()]));
  const ler = async p => { const s = await db.doc(p).get(); return s.exists ? s.data() : null; };
  const ctx = async () => { const [aulas, mods, esp, o] = await Promise.all([todos('aulas'), todos('modalidades'), todos('diasEspeciais'), ler('integracoes/tpAulas')]); const outra = !!o?.ocor && (o.conta ? o.conta !== conta : !!conta && !teste); return { aulas, mods, esp, outra, ocor: outra ? {} : o?.ocor || {} }; };

  async function cliente(r, dia) {
    if (r.cpf.length !== 11) return { cid: '', nome: r.nome };
    const q = await db.collection('clientes').where('cpf', '==', r.cpf).limit(1).get();
    if (!q.empty) return { cid: q.docs[0].id, nome: q.docs[0].data().nome || r.nome };
    const cid = 'tp' + crypto.createHmac('sha256', segredo).update(r.cpf).digest('hex').slice(0, 18), nome = r.nome.toUpperCase();
    await db.doc('clientes/' + cid).set({ nome, cpf: r.cpf, telefone: r.tel.length > 11 ? r.tel.replace(/^55/, '') : r.tel, nascimento: '', email: r.email, sexo: '', origem: 'TotalPass', obs: 'Cadastro criado sozinho pela reserva na TotalPass.', criado: dia }, { merge: true });
    return { cid, nome };
  }
  const itemDe = (lista, slot) => Object.keys(lista).find(k => lista[k].tp === slot);

  /* Usa o link que veio no aviso; se ele nao servir, usa o caminho da documentacao. */
  async function responder(r, corpo) {
    let x = null; const tent = [];
    // a documentacao usa PUT; no ambiente de testes, se nao servir, tenta os outros jeitos
    if (r.link) for (const m of teste ? ['PUT', 'POST', 'PATCH'] : ['PUT']) { x = await api(m, r.link, corpo); tent.push(m + ' ' + x.status + ' ' + JSON.stringify(x.j?.message ?? x.j?.status ?? '').slice(0, 80)); if (x.ok) break; }
    if (!x?.ok) { const l = tent.join(', ') || 0; x = await api('PUT', '/partner/slot/confirmSlot/' + r.id, corpo); log(`resposta ${corpo.state}: link ${l || 'nao veio'}, caminho ${x.status} ${String(x.j?.status || x.j?.message || '').slice(0, 80)}`); }
    else log(`resposta ${corpo.state}: link ${tent.join(', ')}`);
    return x;
  }
  async function recusar(r, motivo) {
    const x = await responder(r, { state: 'denied', reason: motivo });
    if (!x.ok) await api('DELETE', '/partner/slot/' + r.id);
    return 'recusada: ' + motivo;
  }
  async function confirmar(r, dia, k) {
    const x = await responder(r, { state: 'confirmed' });
    const naoUsa = x.status === 400 && /allow slot confirmation/i.test(JSON.stringify(x.j || ''));
    if (x.ok && CANC.test(x.j?.status || '')) { await tirar(r.id, dia); return 'cancelada na TotalPass'; }
    if (x.ok || naoUsa) { await db.doc('agenda/' + dia).set({ lista: { [k]: { tpOk: true } } }, { merge: true }); return 'agendada'; }
    log('confirmacao falhou ' + x.status); return 'agendada, falta confirmar';
  }
  const tirar = (slot, dia) => db.runTransaction(async t => {
    const ref = db.doc('agenda/' + dia), s = await t.get(ref), l = s.data()?.lista || {}, k = itemDe(l, slot);
    if (!k || l[k].pres) return false;
    t.set(ref, { lista: { [k]: APAGA } }, { merge: true }); return true;
  });

  /* conferindo = veio da lista de reservas, nao de um aviso novo: ali nunca recusa por falta de aula, so mostra na Agenda que ha algo a ver. */
  async function reserva(corpo, c, conferindo = false) {
    const r = lerReserva(corpo);
    if (!HEX.test(r.id)) return 'reserva sem codigo';
    c = c || await ctx();
    const onde = acharAula(r, c.ocor, c.aulas, c.mods, c.esp), a = onde && c.aulas[onde.aid], t0 = agoraBR(agora());
    const passou = onde && (onde.dia < t0.dia || (onde.dia === t0.dia && (a?.hora || '') <= t0.hora));
    if (CANC.test(r.status)) { if (!onde || passou) return 'ignorada'; return await tirar(r.id, onde.dia) ? 'cancelada' : 'ignorada'; }
    if (passou) return 'ignorada';
    const lp = (await ler('agenda/' + (onde?.dia || t0.dia)))?.lista || {}, kp = itemDe(lp, r.id);
    if (kp && lp[kp].tpOk) return 'ja estava na agenda';
    if (await ler('tpFila/' + r.id)) return 'ja cancelada pela academia';
    if (onde && a && !aulaNoDia(onde.aid, a, onde.dia, c.esp[onde.dia])) return /^confirmed$/i.test(r.status) ? 'ignorada' : recusar(r, 'canceled_event'); // o dia fechou ou mudou de horario
    if (!onde || !a) {
      if (/^confirmed$/i.test(r.status)) return 'ignorada';
      log(`reserva sem aula correspondente: "${r.titulo.slice(0, 40)}" ${r.data.slice(0, 25)} status ${r.status.slice(0, 20)}`);
      // o portal testa com uma aula inventada e espera a confirmacao; com alunos de verdade, aula desconhecida e sempre recusada
      if (teste) { const x = await responder(r, { state: 'confirmed' }); return x.ok ? 'teste do portal confirmado (aula fora da grade)' : 'teste do portal nao confirmou'; }
      return conferindo ? 'sem aula na grade' : recusar(r, 'canceled_event');
    }
    const cli = await cliente(r, t0.dia), v = +a.vagas || 0, novo = 'tp' + r.id;
    const z = await db.runTransaction(async t => {
      const ref = db.doc('agenda/' + onde.dia), s = await t.get(ref), l = s.data()?.lista || {}, k = itemDe(l, r.id);
      if (k) return { k, ok: l[k].tpOk };
      const daAula = Object.entries(l).filter(([, x]) => x.aula === onde.aid), meu = cli.cid && daAula.find(([, x]) => x.cid === cli.cid);
      if (meu && meu[1].tp) return { nega: 'user_already_in_class' };
      if (meu) { t.set(ref, { lista: { [meu[0]]: { tp: r.id, via: 'totalpass' } } }, { merge: true }); return { k: meu[0] }; }
      if (v && daAula.length >= v) return { nega: 'class_overbooked' };
      t.set(ref, { lista: { [novo]: { aula: onde.aid, cid: cli.cid, nome: cli.nome, via: 'totalpass', tp: r.id } } }, { merge: true }); return { k: novo };
    });
    if (z.nega) return recusar(r, z.nega);
    return z.ok ? 'ja estava na agenda' : confirmar(r, onde.dia, z.k);
  }

  async function sincronizar() {
    const est = db.doc('integracoes/totalpass'), ms = agora().getTime();
    const livre = await db.runTransaction(async t => { const s = await t.get(est); if ((s.data()?.trava || 0) > ms) return false; t.set(est, { trava: ms + 180000 }, { merge: true }); return true; });
    if (!livre) return { ok: true, r: 'ocupado' };
    const n = { criadas: 0, ajustadas: 0, removidas: 0, reservas: 0, canceladas: 0, erros: 0 }, falhas = new Set(); let erro = '';
    const falhou = (o, x) => { n.erros++; falhas.add(o + ' ' + x.status); erro = erro || o + ' (' + x.status + ')'; log(o + ' ' + x.status + ' ' + JSON.stringify(x.j?.message ?? '').slice(0, 200)); };
    try {
      const { dia: hoje, hora } = agoraBR(agora()), dias = [...Array(DIAS)].map((_, i) => soma(hoje, i));
      // 1. cancelamentos feitos na recepcao
      for (const { id } of (await db.collection('tpFila').where('feito', '==', '').limit(50).get()).docs) {
        if (!HEX.test(id)) continue;
        const x = await api('DELETE', '/partner/slot/' + id);
        if (x.ok || x.status === 400 || x.status === 404) { await db.doc('tpFila/' + id).set({ feito: hoje }, { merge: true }); n.canceladas++; } else falhou('cancelar reserva', x);
      }
      // 2. reservas: recupera o que tenha se perdido no caminho
      const c = await ctx();
      if (c.outra) await db.doc('integracoes/tpAulas').set({ conta, ocor: {} });
      else if (conta) await db.doc('integracoes/tpAulas').set({ conta }, { merge: true });
      const ls = await api('GET', `/partner/slot?slotDateFrom=${hoje}&slotDateTo=${soma(hoje, DIAS)}`);
      if (ls.ok && Array.isArray(ls.j)) for (const s of ls.j) { try { const z = await reserva(s, c, true); if (/^(agendada|cancelada)/.test(z)) n.reservas++; else if (z === 'sem aula na grade') erro = erro || 'ha reserva na TotalPass sem aula igual na grade'; } catch (e) { n.erros++; erro = erro || 'ler reserva'; log('reserva ' + e.message); } }
      else if (ls.status === 404) falhas.add('ler reservas 404'); // pode ser so lista vazia
      else falhou('ler reservas', ls);
      // 3. grade: cria as aulas e ajusta as vagas que sobraram
      const vale = new Set();
      for (const d of dias) {
        const lista = Object.values((await ler('agenda/' + d))?.lista || {});
        for (const [aid, a] of Object.entries(c.aulas)) {
          const nome = c.mods[a.mod]?.nome, v = +a.vagas || 0;
          if (!nome || !v || FORA.test(nome) || !aulaNoDia(aid, a, d, c.esp[d])) continue;
          const k = chave(aid, d); vale.add(k);
          if (d === hoje && mins(a.hora) - 1 <= mins(hora)) continue;
          const da = lista.filter(x => x.aula === aid), tp = da.filter(x => x.tp).length, slots = Math.max(tp, v - (da.length - tp)), o = c.ocor[k];
          if (o) {
            if (o.slots === slots) continue;
            const x = await api('PUT', '/partner/event-occurrence/' + o.uuid + '/slot', { slots });
            if (x.ok) { await db.doc('integracoes/tpAulas').set({ ocor: { [k]: { slots } } }, { merge: true }); n.ajustadas++; } else falhou('ajustar vagas', x);
            continue;
          }
          if (!slots) continue;
          let x = await api('GET', '/partner/events/' + refDe(aid, d)); // ja existe la? evita criar repetida
          if (!x.ok && x.status !== 404) { falhou('conferir aula', x); continue; }
          if (!x.ok) x = await api('POST', '/partner/event-occurrence', ocorrencia(aid, a, nome, d, slots));
          const uuid = x.j?.eventOccurrenceUuid;
          if (!x.ok || !uuid) { falhou('criar aula', x); continue; }
          await db.doc('integracoes/tpAulas').set({ ocor: { [k]: { uuid, eventId: x.j.eventId ?? '', slots: +x.j.slots || slots } } }, { merge: true }); n.criadas++;
        }
      }
      // 4. aula tirada da grade: some do app deles, desde que ninguem tenha reservado
      for (const [k, o] of Object.entries(c.ocor)) {
        const d = k.slice(0, 10), aid = k.slice(11); let limpa = d < soma(hoje, -7);
        if (!limpa && d >= hoje && !vale.has(k)) {
          const com = Object.values((await ler('agenda/' + d))?.lista || {}).some(x => x.aula === aid && x.tp);
          if (com) { erro = erro || 'aula excluida da grade ainda tem reserva da TotalPass'; continue; }
          const x = await api('DELETE', '/partner/event-occurrence/' + o.uuid);
          if (x.ok || x.status === 404) { limpa = true; n.removidas++; } else falhou('remover aula', x);
        }
        if (limpa) await db.doc('integracoes/tpAulas').set({ ocor: { [k]: APAGA } }, { merge: true });
      }
      await est.set({ trava: 0, dia: hoje, hora, erro, n }, { merge: true });
      return { ok: !n.erros, r: 'sincronizado', ...n, erro, falhas: [...falhas] };
    } catch (e) { await est.set({ trava: 0, erro: 'falha no servidor' }, { merge: true }).catch(() => {}); throw e; }
  }

  /* Liga a conta: login, endereco dos avisos, confirmacao de vaga e primeira sincronizacao. */
  async function ligar(url) {
    const p = await api('POST', '/partner/webhook/subscribe', { webhook_url: url });
    // o ambiente de testes deles nao tem este cadastro (404): sem o aviso, a conferencia a cada 5 minutos busca as reservas
    if (!p.ok && !(teste && p.status === 404)) return { ok: false, r: 'endereco nao aceito', status: p.status };
    const f = await api('PUT', '/partner/places/update-configs', { hasSlotConfirmation: true });
    return { aviso: p.ok ? 'ligado' : 'so pela conferencia', confirmacao: f.ok ? 'ligada' : 'nao aceita (' + f.status + ')', ...(await sincronizar()) };
  }
  /* Desfaz o ligar: ninguem mais reserva por la. Aula com reserva so some da vitrine; a reserva fica valendo. */
  async function desligar() {
    const w = await api('DELETE', '/partner/webhook'), f = await api('PUT', '/partner/places/update-configs', { hasSlotConfirmation: false });
    const n = { removidas: 0, escondidas: 0, erros: (w.ok || w.status === 404 ? 0 : 1) + (f.ok ? 0 : 1) }, { dia: hoje } = agoraBR(agora()), c = await ctx();
    for (const [k, o] of Object.entries(c.ocor)) {
      const d = k.slice(0, 10), aid = k.slice(11); if (d < hoje) continue;
      const com = Object.values((await ler('agenda/' + d))?.lista || {}).some(x => x.aula === aid && x.tp);
      const x = com ? await api('POST', '/partner/event-occurrence/status', { occurrencesToUpdate: [{ occurrenceUuid: o.uuid, status: 'HIDDEN' }] }) : await api('DELETE', '/partner/event-occurrence/' + o.uuid);
      if (!x.ok && x.status !== 404) { n.erros++; continue; }
      n[com ? 'escondidas' : 'removidas']++; await db.doc('integracoes/tpAulas').set({ ocor: { [k]: APAGA } }, { merge: true });
    }
    await db.doc('integracoes/totalpass').set({ dia: '', erro: '' }, { merge: true }); // tira o aviso da Agenda
    return { ok: !n.erros, r: 'desligado', ...n };
  }
  return { reserva, sincronizar, ligar, desligar };
}

/* Cliente da API. Chave de teste (tp_sbx_) so fala com o ambiente de testes. */
function criarApi({ parceiro, unidade, fetch: f = fetch }) {
  const base = String(unidade).startsWith('tp_sbx_') ? 'https://developers-api.totalpass.com/sandbox' : 'https://booking-api.totalpass.com';
  let token = '', ate = 0;
  const cru = async (metodo, rota, corpo, tk) => {
    try {
      const r = await f(rota.startsWith('https://') ? rota : base + rota, { method: metodo, redirect: 'error', headers: { ...(corpo ? { 'Content-Type': 'application/json' } : {}), ...(tk ? { Authorization: 'Bearer ' + tk } : {}) }, ...(corpo ? { body: JSON.stringify(corpo) } : {}), signal: AbortSignal.timeout(15000) });
      let j = null; try { j = JSON.parse(await r.text()); } catch {}
      return { ok: r.ok, status: r.status, j };
    } catch { return { ok: false, status: 0, j: null }; }
  };
  const entrar = async () => {
    const r = await cru('POST', '/partner/auth', { partner_api_key: parceiro, place_api_key: unidade });
    token = r.ok && typeof r.j?.token === 'string' ? r.j.token : ''; ate = Date.now() + 20 * 3600000; return r;
  };
  return async (metodo, rota, corpo) => {
    if (!token || Date.now() > ate) { const e = await entrar(); if (!token) return { ok: false, status: 'login ' + e.status, j: null }; }
    let r = await cru(metodo, rota, corpo, token);
    if (r.status === 401) { await entrar(); if (token) r = await cru(metodo, rota, corpo, token); }
    return r;
  };
}
module.exports = { criar, criarApi, lerReserva, acharAula, ocorrencia, ampm, soma };
