'use strict';
/* Wellhub: valida os check-ins, espelha a grade de Cross e HYROX no app deles e responde as reservas.
   Rede e banco entram por parametro, para poder ser testado sozinho.
   Cada aviso e guardado em whEventos antes de responder (o Wellhub espera so 1 segundo) e tratado em seguida.
   O que falhar e tentado de novo pela conferencia a cada 5 minutos, dentro dos prazos: 15 min para a reserva e 20 min para o check-in. */
const crypto = require('crypto');
const { agoraBR, aulaNoDia, dig } = require('./nucleo');
const DIAS = 3;                          // hoje e os 2 dias seguintes, como na TotalPass
const FORA = /pilates|muscula/i;         // pilates nao aceita Wellhub; musculacao nao tem agendamento
const MIN = 60000, PRAZO_RESERVA = 14 * MIN, DESISTE = 60 * MIN;
const BN = /^[\w-]{3,64}$/, TOKEN = /^\d{13}$/;
const EVENTOS_CHECKIN = ['checkin'], EVENTOS_AULA = ['booking-requested', 'booking-canceled', 'booking-late-canceled', 'checkin-booking-occurred'];

const soma = (d, n) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const mins = h => { const [a, b] = String(h || '0:0').split(':'); return +a * 60 + +b; };
const iso = (dia, h) => `${dia}T${h}:00-03:00`; // Espirito Santo, sem horario de verao
const marca = (...x) => crypto.createHash('sha256').update(x.join('|')).digest('hex').slice(0, 24);
const norm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase().replace(/\s+/g, ' ');
const chave = (aid, dia) => dia + '_' + aid;
const refDe = mod => '3rex-' + mod;
const fora = st => st === 0 || st === 401 || st === 403 || st === 429 || st >= 500 || typeof st !== 'number';

/* Assinatura: HMAC-SHA1 do corpo exatamente como chegou, em hexadecimal maiusculo. Sem segredo, recusa tudo. */
function assinaturaOk(cru, recebida, segredo) {
  if (!segredo || !cru || typeof recebida !== 'string') return false;
  const a = Buffer.from(crypto.createHmac('sha1', segredo).update(cru).digest('hex').toUpperCase()), b = Buffer.from(recebida.trim());
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
function idDoEvento(b) {
  const e = b?.event_data || {}, tipo = String(b?.event_type || '');
  if (tipo === 'checkin') return marca(tipo, e.user?.unique_token, e.gym?.id, e.timestamp);
  if (tipo === 'checkin-booking-occurred') return marca(tipo, e.booking?.booking_number);
  return marca(tipo, e.event_id || (e.slot?.booking_number + '|' + e.timestamp));
}
/* Aula no formato do Wellhub. Abre no dia anterior, quando termina aquele mesmo horario (mesma regra do app do aluno). */
function corpoSlot(a, dia, cap, res, produto) {
  const ini = mins(a.hora), fim = mins(a.fim), prof = String(a.prof || '').trim().slice(0, 100);
  return {
    occur_date: iso(dia, a.hora), status: 1, length_in_minutes: Math.min(200, fim > ini ? fim - ini : 50), total_capacity: cap, total_booked: res, product_id: produto, virtual: false,
    cancellable_until: iso(dia, a.hora), booking_window: { opens_at: iso(soma(dia, -1), a.fim || a.hora), closes_at: iso(dia, a.hora) },
    ...(prof ? { instructors: [{ name: prof, substitute: false }] } : {})
  };
}

function criar({ db, api, registro, APAGA, segredo, gym, produto = 0, comAulas = false, teste = false, log = () => {}, agora = () => new Date(), dormir = ms => new Promise(f => setTimeout(f, ms)) }) {
  const conta = marca(gym, teste ? 'teste' : 'real'), GY = '/booking/v1/gyms/' + gym;
  const todos = async c => Object.fromEntries((await db.collection(c).get()).docs.map(d => [d.id, d.data()]));
  const ler = async p => { const s = await db.doc(p).get(); return s.exists ? s.data() : null; };
  const guardaAulas = o => db.doc('integracoes/whAulas').set(o, { merge: true });
  /* Os codigos guardados com outra conta (ex.: a de teste) nao valem. */
  const ctx = async () => { const [aulas, mods, esp, o] = await Promise.all([todos('aulas'), todos('modalidades'), todos('diasEspeciais'), ler('integracoes/whAulas')]); const outra = !!o && o.conta !== conta; return { aulas, mods, esp, outra, ocor: outra ? {} : o?.ocor || {}, turmas: outra ? {} : o?.turmas || {} }; };
  const itemDe = (lista, bn) => Object.keys(lista).find(k => lista[k].wh === bn);
  const insiste = async (...p) => { let x = await api(...p), incerto = false; for (const ms of [1000, 3000]) { if (!fora(x.status) || x.status === 401 || x.status === 403) break; incerto = incerto || x.status !== 429; await dormir(ms); x = await api(...p); } return { ...x, incerto }; };

  /* Acha o aluno pelo numero do Wellhub; se nao achar, pelo cadastro que ja existe; se nao houver, cria. */
  async function cliente(token, u, dia) {
    const q = await db.collection('clientes').where('wellhub', '==', token).limit(1).get();
    if (!q.empty) return { cid: q.docs[0].id, nome: q.docs[0].data().nome || 'Aluno Wellhub' };
    const nome = String(u.name || [u.first_name, u.last_name].filter(Boolean).join(' ') || '').trim().slice(0, 80), email = norm(u.email).slice(0, 120), tel = dig(u.phone_number).replace(/^55(?=\d{10,11}$)/, '');
    const pri = norm(nome).split(' ')[0], achou = new Map();
    if (nome) for (const [id, c] of Object.entries(await todos('clientes'))) {
      const n = norm(c.nome), daWh = /^(wellhub|gympass)/i.test(c.origem || '');
      const contato = (email && norm(c.email) === email) || (tel.length >= 10 && dig(c.telefone).replace(/^55(?=\d{10,11}$)/, '') === tel);
      if ((contato && n.split(' ')[0] === pri) || (daWh && pri !== norm(nome) && n === norm(nome))) achou.set(id, c);
    }
    const livres = [...achou].filter(([, c]) => !c.wellhub);
    if (achou.size === 1 && livres.length === 1) {
      const [cid, c] = livres[0], temPlano = Object.values(c.contratos || {}).concat(c.contrato || []).some(k => (k?.fim || '') >= dia);
      await db.doc('clientes/' + cid).set({ wellhub: token, ...(temPlano ? {} : { origem: 'Wellhub' }) }, { merge: true });
      return { cid, nome: c.nome || nome };
    }
    // duvida nao vira ligacao automatica: cria outro cadastro e avisa a equipe nas observacoes
    const cid = 'wh' + crypto.createHmac('sha256', segredo).update(token).digest('hex').slice(0, 18), nm = (nome || 'Aluno Wellhub ' + token.slice(-4)).toUpperCase();
    await db.doc('clientes/' + cid).set({ nome: nm, cpf: '', telefone: tel, nascimento: '', email, sexo: '', origem: 'Wellhub', wellhub: token, criado: dia,
      obs: 'Cadastro criado sozinho pelo Wellhub. Complete o CPF e a data de nascimento.' + (achou.size ? ' Confira: pode ser a mesma pessoa de outro cadastro (' + [...achou.values()].map(c => c.nome).slice(0, 3).join(', ') + ').' : '') }, { merge: true });
    return { cid, nome: nm };
  }

  async function checkin(ev, e) {
    const token = String(e.user?.unique_token || '');
    if (!TOKEN.test(token)) return 'check-in sem numero do Wellhub';
    const { dia, hora } = agoraBR(new Date(ev.em)), id = 'wh' + marca(token, dia).slice(0, 20); // um check-in por pessoa por dia
    if (await registro.validado(id)) return 'repetido';
    const cli = await cliente(token, e.user, dia), r = { id, dia, hora, cid: cli.cid, nome: cli.nome, wh: e.booking?.booking_number || '' };
    const v = await insiste('POST', '/access/v1/validate', { gympass_id: token });
    if (fora(v.status)) {
      await registro.falhou({ ...r, msg: 'O Wellhub não respondeu. Valide no Portal do Parceiro em até 20 minutos.' });
      log('check-in: validacao falhou ' + v.status); return null; // tenta de novo na conferencia
    }
    const usado = /already validated/i.test(v.texto || '');
    let ok = v.ok || (usado && v.incerto);
    if (!ok && usado) { await dormir(3000); if (await registro.validado(id)) return 'repetido'; } // o outro aviso do mesmo check-in pode ter validado agora
    const msg = ok ? '' : usado ? 'Check-in já validado hoje no Wellhub. Confira no Portal do Parceiro.' : /expired/i.test(v.texto || '') ? 'Check-in do Wellhub expirou. Faça outro no app.' : /cancel/i.test(v.texto || '') ? 'Check-in cancelado no Wellhub. Faça outro no app.' : 'O Wellhub não liberou este check-in. Peça para fazer outro no app.';
    await registro.gravar({ ...r, ok, msg, status: v.status });
    return ok ? 'validado' : 'recusado ' + v.status;
  }

  const responder = (bn, corpo) => insiste('PATCH', `/booking/v2/gyms/${gym}/bookings/${bn}`, corpo);
  const lotacao = (lista, aid, a) => { const n = Object.values(lista).filter(x => x.aula === aid).length, v = +a.vagas || 0; return { cap: v, res: Math.min(n, v) }; };
  async function ajusta(c, k) {
    const o = c.ocor[k], a = c.aulas[k.slice(11)]; if (!o || !a) return { ok: true };
    const { cap, res } = lotacao((await ler('agenda/' + k.slice(0, 10)))?.lista || {}, k.slice(11), a);
    if (o.cap === cap && o.res === res) return { ok: true, igual: true };
    const x = await api('PATCH', `${GY}/classes/${o.turma}/slots/${o.slot}`, { total_capacity: cap, total_booked: res });
    if (x.ok) { await guardaAulas({ ocor: { [k]: { cap, res } } }); Object.assign(o, { cap, res }); }
    return x;
  }
  const tirar = (bn, dia) => db.runTransaction(async t => {
    const ref = db.doc('agenda/' + dia), s = await t.get(ref), l = s.data()?.lista || {}, k = itemDe(l, bn);
    if (!k || l[k].pres) return false;
    t.set(ref, { lista: { [k]: APAGA } }, { merge: true }); return true;
  });
  /* Pedido que o Wellhub nao aceitou: tira o lugar que ele criou; o de quem ja estava na aula pela recepcao fica. */
  const desfaz = (bn, dia) => db.runTransaction(async t => {
    const ref = db.doc('agenda/' + dia), s = await t.get(ref), k = itemDe(s.data()?.lista || {}, bn);
    if (k) t.set(ref, { lista: { [k]: k === 'wh' + bn ? APAGA : { wh: APAGA, via: APAGA } } }, { merge: true });
  });
  const slotDe = (c, e) => Object.keys(c.ocor).find(k => String(c.ocor[k].slot) === String(e.slot?.id));

  async function reserva(ev, e) {
    const bn = String(e.slot?.booking_number || ''), token = String(e.user?.unique_token || '');
    if (!BN.test(bn)) return 'reserva sem codigo';
    if (await ler('whFila/' + bn)) return 'ja cancelada';
    const c = await ctx(), k = slotDe(c, e), dia = k?.slice(0, 10), aid = k?.slice(11), a = k && c.aulas[aid], t0 = agoraBR(agora());
    const nega = async cat => { const x = await responder(bn, { status: 'REJECTED', reason_category: cat }); if (fora(x.status)) { log('recusa falhou ' + x.status); return null; } return 'recusada: ' + cat; };
    if (agora().getTime() - ev.em > PRAZO_RESERVA) { // o Wellhub ja recusou sozinho
      const it = k && ((await ler('agenda/' + dia))?.lista || {}), kk = it && itemDe(it, bn);
      if (kk && !it[kk].whOk && !ev.incerto) { await desfaz(bn, dia); await ajusta(c, k); }
      return 'fora do prazo';
    }
    if (!TOKEN.test(token)) return nega('USER_DOES_NOT_EXIST');
    if (!k) return nega('CLASS_NOT_FOUND');
    if (!a || !aulaNoDia(aid, a, dia, c.esp[dia])) return nega('CLASS_HAS_BEEN_CANCELED');
    if (dia < t0.dia || (dia === t0.dia && a.hora <= t0.hora)) return nega('CHECK_IN_AND_CANCELATION_WINDOWS_CLOSED');
    const cli = await cliente(token, e.user, t0.dia), v = +a.vagas || 0, novo = 'wh' + bn;
    const z = await db.runTransaction(async t => {
      const ref = db.doc('agenda/' + dia), s = await t.get(ref), l = s.data()?.lista || {}, ja = itemDe(l, bn);
      if (ja) return { k: ja, ok: l[ja].whOk };
      const daAula = Object.entries(l).filter(([, x]) => x.aula === aid), meu = daAula.find(([, x]) => x.cid === cli.cid);
      if (meu && (meu[1].wh || meu[1].tp)) return { nega: 'USER_IS_ALREADY_BOOKED' };
      if (meu) { t.set(ref, { lista: { [meu[0]]: { wh: bn, via: 'wellhub' } } }, { merge: true }); return { k: meu[0] }; }
      if (daAula.length >= v) return { nega: 'CLASS_IS_FULL' };
      t.set(ref, { lista: { [novo]: { aula: aid, cid: cli.cid, nome: cli.nome, via: 'wellhub', wh: bn } } }, { merge: true }); return { k: novo };
    });
    if (z.nega) return nega(z.nega);
    if (z.ok) return 'ja estava na agenda';
    const x = await responder(bn, { status: 'RESERVED' }), incerto = ev.incerto || x.incerto;
    if (fora(x.status)) { if (x.status === 0 || x.status >= 500) await db.doc('whEventos/' + ev.id).set({ incerto: true }, { merge: true }); log('confirmacao falhou ' + x.status); return null; }
    if (!x.ok && !incerto) { await desfaz(bn, dia); await ajusta(c, k); return 'nao aceita pelo Wellhub ' + x.status; }
    // depois de uma tentativa sem resposta, um erro pode querer dizer "ja respondida": mantem o lugar
    await db.runTransaction(async t => { const ref = db.doc('agenda/' + dia), s = await t.get(ref), kk = itemDe(s.data()?.lista || {}, bn); if (kk) t.set(ref, { lista: { [kk]: { whOk: true } } }, { merge: true }); });
    await ajusta(c, k);
    return 'agendada';
  }
  async function cancelada(e) {
    const bn = String(e.slot?.booking_number || ''); if (!BN.test(bn)) return 'cancelamento sem codigo';
    const c = await ctx(), k = slotDe(c, e), hoje = agoraBR(agora()).dia;
    await db.doc('whFila/' + bn).set({ feito: hoje, por: 'aluno' }, { merge: true }); // se o pedido chegar depois, nao entra
    if (!k) return 'cancelada, sem aula na grade';
    const foi = await tirar(bn, k.slice(0, 10)); await ajusta(c, k);
    return foi ? 'cancelada' : 'ignorada';
  }

  /* Guarda o aviso. Devolve o codigo quando e novo. */
  async function receber(b) {
    const tipo = String(b?.event_type || ''), e = b?.event_data || {};
    if (![...EVENTOS_CHECKIN, ...EVENTOS_AULA].includes(tipo)) return { r: 'ignorado' };
    if (String(e.gym?.id ?? e.slot?.gym_id ?? '') !== String(gym)) return { r: 'de outra unidade' };
    const id = idDoEvento(b), ref = db.doc('whEventos/' + id);
    const novo = await db.runTransaction(async t => { if ((await t.get(ref)).exists) return false; t.set(ref, { tipo, corpo: JSON.stringify(e), em: agora().getTime(), feito: '', trava: 0 }); return true; });
    return novo ? { r: 'recebido', id } : { r: 'repetido' };
  }
  async function processar(id) {
    if (!/^[a-f0-9]{24}$/.test(id)) return 'codigo invalido';
    const ref = db.doc('whEventos/' + id), ms = agora().getTime();
    const ev = await db.runTransaction(async t => { const s = await t.get(ref), d = s.data(); if (!s.exists || d.feito || (d.trava || 0) > ms) return null; t.set(ref, { trava: ms + 90000 }, { merge: true }); return { ...d, id }; });
    if (!ev) return 'ja tratado';
    let z = null;
    try {
      const e = JSON.parse(ev.corpo);
      z = ev.tipo.startsWith('checkin') ? await checkin(ev, e) : ev.tipo === 'booking-requested' ? await reserva(ev, e) : await cancelada(e);
    } catch (x) { log('aviso ' + ev.tipo + ' com erro: ' + (x.code || x.message)); }
    if (!z && ms - ev.em > DESISTE) z = 'desistiu';
    // tratado: apaga os dados pessoais que vieram no aviso
    await ref.set(z ? { feito: z, corpo: APAGA, trava: 0 } : { trava: 0 }, { merge: true });
    log(ev.tipo + ': ' + (z || 'vai tentar de novo')); return z || 'vai tentar de novo';
  }

  const corpoTurma = nome => ({ name: nome.slice(0, 255), description: `Aula de ${nome} na 3REX Training Club.`, bookable: true, visible: true, product_id: produto });
  const listaTurmas = async () => { const x = await api('GET', GY + '/classes'); return { ...x, l: Array.isArray(x.j) ? x.j : x.j?.classes || x.j?.results || [] }; };

  async function sincronizar() {
    const est = db.doc('integracoes/wellhub'), ms = agora().getTime();
    const livre = await db.runTransaction(async t => { const s = await t.get(est); if ((s.data()?.trava || 0) > ms) return false; t.set(est, { trava: ms + 180000 }, { merge: true }); return true; });
    if (!livre) return { ok: true, r: 'ocupado' };
    const n = { tratados: 0, criadas: 0, ajustadas: 0, removidas: 0, canceladas: 0, erros: 0 }, falhas = new Set(); let erro = '';
    const falhou = (o, x) => { n.erros++; falhas.add(o + ' ' + x.status); erro = erro || o + ' (' + x.status + ')'; log(o + ' ' + x.status + ' ' + String(x.texto || '').slice(0, 200)); };
    try {
      const { dia: hoje, hora } = agoraBR(agora()), dias = [...Array(DIAS)].map((_, i) => soma(hoje, i));
      // 1. avisos que ficaram pelo caminho
      for (const { id } of (await db.collection('whEventos').where('feito', '==', '').limit(50).get()).docs) { const z = await processar(id); if (z === 'vai tentar de novo') { n.erros++; erro = erro || 'aviso do Wellhub sem resposta'; } else n.tratados++; }
      if (comAulas) {
        // 2. cancelamentos feitos na recepcao
        for (const { id } of (await db.collection('whFila').where('feito', '==', '').limit(50).get()).docs) {
          if (!BN.test(id)) continue;
          const x = await api('PATCH', `/booking/v2/gyms/${gym}/bookings/${id}`, { status: 'CANCELLED_BY_GYM' });
          if (fora(x.status)) { falhou('cancelar reserva', x); continue; }
          if (!x.ok) log('cancelar reserva ' + x.status + ' ' + String(x.texto || '').slice(0, 200)); // ja cancelada ou recusada la
          await db.doc('whFila/' + id).set({ feito: hoje }, { merge: true }); n.canceladas++;
        }
        const c = await ctx();
        if (c.outra) await db.doc('integracoes/whAulas').set({ conta, ocor: {}, turmas: {} }); else await guardaAulas({ conta });
        await grade(c, dias, hoje, hora, n, falhou, m => { erro = erro || m; });
      }
      await est.set({ trava: 0, dia: hoje, hora, erro, n }, { merge: true });
      return { ok: !n.erros && !erro, r: 'sincronizado', ...n, erro, falhas: [...falhas] };
    } catch (e) { await est.set({ trava: 0, erro: 'falha no servidor' }, { merge: true }).catch(() => {}); throw e; }
  }
  async function grade(c, dias, hoje, hora, n, falhou, avisa) {
    if (!produto) return avisa('falta escolher o produto do Wellhub');
    const usa = Object.entries(c.aulas).filter(([, a]) => c.mods[a.mod]?.nome && +a.vagas > 0 && !FORA.test(c.mods[a.mod].nome));
    // turmas: uma por modalidade
    let la = null;
    for (const mod of new Set(usa.map(([, a]) => a.mod))) {
      const nome = c.mods[mod].nome, t = c.turmas[mod]; if (t && t.nome === nome && t.produto === produto) continue;
      let id = t?.id;
      if (!id) { la = la || await listaTurmas(); if (!la.ok) { falhou('ler turmas', la); return; } id = la.l.find(x => x.reference === refDe(mod))?.id; } // ja existe la? evita criar repetida
      const x = id ? await api('PUT', GY + '/classes/' + id, { ...corpoTurma(nome), reference: refDe(mod) }) : await api('POST', GY + '/classes', { classes: [{ ...corpoTurma(nome), reference: refDe(mod) }] });
      id = id || (x.j?.classes || x.j?.results || [])[0]?.id;
      if (!x.ok || !id) { falhou('criar turma', x); continue; }
      c.turmas[mod] = { id, nome, produto }; await guardaAulas({ turmas: { [mod]: c.turmas[mod] } });
    }
    // aulas de cada dia
    const vale = new Set();
    for (const d of dias) {
      const lista = (await ler('agenda/' + d))?.lista || {};
      for (const [aid, a] of usa) {
        if (!aulaNoDia(aid, a, d, c.esp[d])) continue;
        const k = chave(aid, d); vale.add(k);
        if (d === hoje && a.hora <= hora) continue;
        const turma = c.turmas[a.mod]; if (!turma || turma.produto !== produto) continue; // a aula precisa ter o mesmo produto da turma
        const { cap, res } = lotacao(lista, aid, a), o = c.ocor[k], jeito = [a.hora, a.fim || '', a.prof || '', produto].join('|'), corpo = corpoSlot(a, d, cap, res, produto);
        if (o) {
          if (o.jeito === jeito) { const x = await ajusta(c, k); if (!x.ok) falhou('ajustar vagas', x); else if (!x.igual) n.ajustadas++; continue; }
          const x = await api('PUT', `${GY}/classes/${o.turma}/slots/${o.slot}`, corpo);
          if (x.ok) { await guardaAulas({ ocor: { [k]: { cap, res, jeito } } }); n.ajustadas++; } else falhou('mudar aula', x);
          continue;
        }
        const S = `${GY}/classes/${turma.id}/slots`; let x = await api('POST', S, corpo), slot = x.j?.results?.[0]?.id;
        if (x.status === 409) { // criada antes, mas a resposta se perdeu
          const q = await api('GET', `${S}?from=${encodeURIComponent(iso(d, '00:00'))}&to=${encodeURIComponent(iso(d, '23:59'))}`), quando = s => Date.parse(String(s || '').replace(/\[.*\]$/, ''));
          const usados = new Set(Object.values(c.ocor).map(y => String(y.slot)));
          slot = (q.j?.results || []).find(y => quando(y.occur_date) === Date.parse(corpo.occur_date) && !usados.has(String(y.id)))?.id; if (slot) x = await api('PUT', `${S}/${slot}`, corpo);
        }
        if (!x.ok || !slot) { falhou('criar aula', x); continue; }
        c.ocor[k] = { slot, turma: turma.id, cap, res, jeito }; await guardaAulas({ ocor: { [k]: c.ocor[k] } }); n.criadas++;
      }
    }
    // aula tirada da grade: some do app deles, desde que ninguem tenha reservado (apagar la cancela as reservas)
    for (const [k, o] of Object.entries(c.ocor)) {
      const d = k.slice(0, 10); let limpa = d < soma(hoje, -7);
      if (!limpa && d >= hoje && !vale.has(k)) {
        if (Object.values((await ler('agenda/' + d))?.lista || {}).some(x => x.aula === k.slice(11) && x.wh)) { avisa('aula excluida da grade ainda tem reserva do Wellhub'); continue; }
        const x = await api('DELETE', `${GY}/classes/${o.turma}/slots/${o.slot}`);
        if (x.ok || x.status === 404) { limpa = true; n.removidas++; } else falhou('remover aula', x);
      }
      if (limpa) await guardaAulas({ ocor: { [k]: APAGA } });
    }
  }

  const W = `/v1/systems/gyms/${gym}/webhooks`;
  const host = u => { try { return new URL(u).host; } catch { return '?'; } };
  /* So olha, nao muda nada. A lista de avisos traz segredos: daqui so saem o tipo e o site de destino. */
  async function ver(url = '') {
    const p = await api('GET', `/setup/v1/gyms/${gym}/products`), t = await listaTurmas(), w = await api('GET', W);
    return { ok: p.ok, produtos: (p.j?.products || []).map(x => ({ id: x.product_id, nome: x.name, online: !!x.virtual })), status: p.status, turmasDeOutroSistema: t.ok ? t.l.filter(x => x.visible !== false && !String(x.reference || '').startsWith('3rex-')).length : 'nao li (' + t.status + ')',
      avisos: w.ok ? (w.j?.webhooks || []).map(x => ({ tipo: x.event, para: url && String(x.url).split('?')[0] === url.split('?')[0] ? '3REX FIT' : host(x.url) })) : 'nao li (' + w.status + ')' };
  }
  /* Cadastra o endereco dos avisos e publica as aulas. */
  async function ligar(url) {
    const v = await ver(url); if (!v.ok) return { ok: false, r: 'chave ou unidade nao aceita', status: v.status };
    if (comAulas) {
      if (!v.produtos.some(x => x.id === produto && !x.online)) return { ok: false, r: 'escolher produto', produtos: v.produtos };
      if (v.turmasDeOutroSistema !== 0) return { ok: false, r: 'outro sistema ainda tem aulas publicadas', turmas: v.turmasDeOutroSistema };
    }
    const quero = [...EVENTOS_CHECKIN, ...(comAulas ? EVENTOS_AULA : [])], item = event => ({ event, url, secret: segredo, additional_data: true, internal_product: false }), tem = Array.isArray(v.avisos) ? v.avisos.map(x => x.tipo) : [];
    let avisos = 'ligados';
    const novos = quero.filter(x => !tem.includes(x)), rs = novos.length ? [await api('POST', W, { webhooks: novos.map(item) })] : [];
    for (const x of quero.filter(x => tem.includes(x))) rs.push(await api('PUT', W + '/' + x, { webhook: item(x) }));
    const ruim = rs.find(x => !x.ok);
    if (ruim) { if (!teste) return { ok: false, r: 'endereco dos avisos nao aceito', status: ruim.status }; avisos = 'combinar com o contato do Wellhub (' + ruim.status + ')'; }
    return { avisos, ...(await sincronizar()) };
  }
  /* Esconde as aulas do app deles: ninguem mais reserva por la, e quem ja reservou continua. Os check-ins seguem. O ligar mostra de novo. */
  async function desligar() {
    const c = await ctx(), n = { escondidas: 0, erros: 0 };
    for (const t of Object.values(c.turmas)) { const x = await api('PUT', GY + '/classes/' + t.id, { ...corpoTurma(t.nome), product_id: t.produto, visible: false }); if (x.ok) n.escondidas++; else n.erros++; }
    if (!n.erros) await guardaAulas({ turmas: APAGA });
    return { ok: !n.erros, r: 'desligado', ...n };
  }
  return { receber, processar, sincronizar, ver, ligar, desligar };
}

/* Cliente da API. O cadastro dos avisos fica em outro endereco; o de testes dele so o contato do Wellhub informa (setup). */
function criarApi({ token, gym, teste = false, setup = '', fetch: f = fetch }) {
  const base = teste ? 'https://apitesting.partners.gympass.com' : 'https://api.partners.gympass.com', cad = setup || (teste ? '' : 'https://api.partners-integrations.gympass.com');
  return async (metodo, rota, corpo) => {
    const b = rota.startsWith('/v1/systems/') ? cad : base;
    if (!b) return { ok: false, status: 'sem endereco', j: null, texto: '' };
    try {
      const r = await f(b + rota, { method: metodo, redirect: 'error', headers: { Accept: 'application/json', Authorization: 'Bearer ' + token, ...(corpo ? { 'Content-Type': 'application/json' } : {}), ...(rota.startsWith('/access/') ? { 'X-Gym-Id': String(gym) } : {}) }, ...(corpo ? { body: JSON.stringify(corpo) } : {}), signal: AbortSignal.timeout(10000) });
      const texto = (await r.text()).slice(0, 2e6); let j = null; try { j = JSON.parse(texto); } catch {}
      return { ok: r.ok, status: r.status, j, texto };
    } catch { return { ok: false, status: 0, j: null, texto: '' }; }
  };
}

/* Porta da funcao na nuvem. w = null enquanto as chaves nao foram colocadas. */
function porta(w, { segredo, chave, chaveOk, eu, log = console.log, fetch: f = fetch, espera = 500 }) {
  return async (req, resp) => {
    if (req.method === 'GET') return resp.status(200).send('3REX FIT: Wellhub ' + (w ? 'no ar' : 'ainda sem chaves'));
    if (req.method !== 'POST') return resp.status(405).end();
    try {
      const acao = req.query.a;
      if (acao) {
        if (!chaveOk(req.get('x-chave'), chave)) return resp.status(403).end();
        if (!w) return resp.status(200).json({ ok: false, r: 'sem chaves' });
        const z = acao === 'um' ? { r: await w.processar(String(req.query.id || '')) } : acao === 'sync' ? await w.sincronizar() : acao === 'ver' ? await w.ver(eu) : acao === 'ligar' ? await w.ligar(eu) : acao === 'desligar' ? await w.desligar() : null;
        if (!z) return resp.status(400).end();
        log('wellhub ' + acao + ': ' + JSON.stringify(z)); return resp.status(200).json(z);
      }
      if (!w || !assinaturaOk(req.rawBody, req.get('x-gympass-signature'), segredo)) { log('wellhub: assinatura recusada' + (segredo ? '' : ' (segredo nao configurado)')); return resp.status(401).end(); }
      const z = await w.receber(req.body);
      /* A nuvem pausa este pedido depois da resposta, e o Wellhub so espera 1 segundo: o servidor chama a si mesmo para tratar o aviso. */
      if (z.id) { let relogio; await Promise.race([f(eu + '?a=um&id=' + z.id, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-chave': chave }, body: '{}' }).catch(() => {}), new Promise(k => { relogio = setTimeout(k, espera); })]); clearTimeout(relogio); }
      return resp.status(200).json({ resultado: z.r });
    } catch (e) { log('wellhub: erro ' + (e.code || e.message)); return resp.status(500).end(); }
  };
}
module.exports = { criar, criarApi, porta, assinaturaOk, corpoSlot, idDoEvento };
/* Uso no wellhub.sh, antes de instalar: node wellhub.js (so olha; as chaves vem de variaveis de ambiente) */
if (require.main === module) {
  const { WH_TOKEN: token, WH_UNIDADE: gym, WH_TESTE, WH_SETUP: setup } = process.env, teste = WH_TESTE === '1';
  criar({ api: criarApi({ token, gym, teste, setup }), gym, teste }).ver(process.env.WH_URL).then(v => { console.log(JSON.stringify(v)); process.exit(v.ok ? 0 : 2); });
}
