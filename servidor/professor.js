'use strict';
/* App dos professores de Pilates (/pilates/). O professor nunca le nem grava no banco direto: tudo passa por aqui, e so sai daqui o que a tela dele usa
   (nome, plano, vencimento, horario e WhatsApp dos alunos que estao na agenda do turno dele). O horario e o mesmo clientes/{cid}.fixo da agenda do sistema: mudou em um lugar, mudou no outro. */
const { NOVA, SITE, raizDe, erro, soma } = require('./pagamento');
const { agoraBR } = require('./nucleo');
const { regras, tudo, turno, noTurno, igual, DIAS, LIM } = require('./pilates');
const DOM = '@prof.3rexfit.app', CAR = 1, EXTRA = 1; // EXTRA: a quinta vaga, que a equipe e o professor podem usar e o app do aluno nao mostra
const refOk = s => typeof s === 'string' && /^[\w-]{1,128}$/.test(s);
const sem = d => new Date(d + 'T12:00:00Z').getUTCDay(), entre = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
const br = d => String(d).split('-').reverse().join('/');
const quando = f => f ? f.dias.map(d => DIAS[d]).join(', ').replace(/, ([^,]*)$/, ' e $1') + ' às ' + f.hora : '';
/* numero para o link do WhatsApp, com o 55; '' = cadastro sem telefone que sirva */
const zap = t => { const d = String(t || '').replace(/\D/g, '').replace(/^0+/, ''); return /^\d{10,11}$/.test(d) ? '55' + d : /^55\d{10,11}$/.test(d) ? d : ''; };
const nomeTurno = t => t === 'm' ? 'da manhã' : 'da tarde e noite';
const cancelou = (k, dia) => !!k.cancelado && k.cancelado.data <= dia;
const acabou = (k, dia) => cancelou(k, dia) || dia > soma(k.fim, LIM);

function criar({ db, auth, APAGA, agora = () => new Date() }) {
  const hoje = () => agoraBR(agora());
  async function base() {
    const [mods, planos, aulas] = await Promise.all(['modalidades', 'planos', 'aulas'].map(c => tudo(db, c))), r = regras(mods);
    /* contratos de Pilates da pessoa, do que vence por ultimo para o mais antigo (mesma leitura do sistema, com o campo antigo "contrato") */
    const contratos = c => Object.values({ ...(c.contrato?.venda ? { [c.contrato.venda]: c.contrato } : {}), ...(c.contratos || {}) }).filter(k => !k.diaria && k.fim && r.pil(planos[k.planoId], k.plano)).sort((a, b) => b.fim.localeCompare(a.fim));
    return { ...r, planos, aulas, contratos, turnoDe: k => turno(planos[k.planoId]?.nome || k.plano), vezesDe: k => r.vezes(planos[k.planoId]) };
  }
  const grade = (B, t) => Object.entries(B.aulas).filter(([, a]) => !a.data && B.ePil(a.mod) && (a.dias || []).length && noTurno(a.hora, t)).map(([id, a]) => ({ id, hora: a.hora, fim: a.fim || '', dias: a.dias.map(Number), vagas: +a.vagas || 0 })).sort((a, b) => a.hora.localeCompare(b.hora));
  const fixos = t => db.collection('clientes').where('fixo.hora', t === 'm' ? '<' : '>=', '12:00').get();
  /* a situacao que aparece no quadrado. sai = primeiro dia fora da agenda */
  function situacao(B, c, dia) {
    const vivos = B.contratos(c).filter(k => !acabou(k, dia)), k = vivos[0]; if (!k) return null;
    const s = vivos.some(x => (x.susp || []).some(y => y.ini <= dia && y.fim >= dia)) ? 'susp' : k.cancelado ? 'encerra' : k.fim >= dia ? 'ativo' : dia <= soma(k.fim, CAR) ? 'venceu' : 'bloq';
    const fim = k.cancelado ? soma(k.cancelado.data, -1) : k.fim, sai = k.cancelado ? k.cancelado.data : soma(k.fim, LIM + 1);
    return { k, inicio: vivos.map(x => x.inicio).sort()[0], d: { st: s, fim, n: entre(dia, fim), sai: entre(dia, sai), plano: k.plano || '', vezes: B.vezesDe(k) } };
  }
  const ficha = (id, c, s) => ({ cid: id, nome: c.nome || '', fixo: c.fixo ? { hora: c.fixo.hora, dias: c.fixo.dias } : null, ...s.d });

  async function ver(p) {
    const t = hoje(), dias = [...Array(7)].map((_, i) => soma(t.dia, i));
    const [B, q, ...ds] = await Promise.all([base(), fixos(p.turno), ...dias.map(async d => { const [e, a] = await Promise.all([db.doc('diasEspeciais/' + d).get(), db.doc('agenda/' + d).get()]); return { d, e: e.data(), l: a.data()?.lista || {} }; })]);
    const gr = grade(B, p.turno), al = [], avisos = [], C = {};
    for (const x of q.docs) {
      const c = x.data(), s = situacao(B, c, t.dia);
      if (s) { C[x.id] = { c, s }; al.push({ ...ficha(x.id, c, s), zap: zap(c.telefone) }); continue; }
      const k = B.contratos(c)[0]; if (!k) continue;
      const fora = [soma(k.fim, LIM + 1), k.cancelado?.data].filter(Boolean).sort()[0];
      if (p.vistos?.[x.id] !== fora && entre(fora, t.dia) <= 30) avisos.push({ cid: x.id, nome: c.nome || '', hora: quando(c.fixo), fim: k.fim, encerrou: cancelou(k, t.dia), fora });
    }
    const lista = ds.map(({ d, e, l }) => {
      const w = sem(d), au = Object.entries(B.aulas).filter(([id, a]) => B.ePil(a.mod) && noTurno(a.hora, p.turno) && (e ? (e.aulas || []).includes(id) : !a.data && (a.dias || []).map(Number).includes(w))).sort((a, b) => a[1].hora.localeCompare(b[1].hora));
      if (!au.length && !(e && gr.some(a => a.dias.includes(w)))) return null;
      return { d, w, aviso: e ? (e.fechado ? 'Academia fechada' : 'Horário especial') + (e.nome ? ' · ' + e.nome : '') : '', turmas: au.map(([id, a]) => {
        const reg = Object.values(l), vem = Object.entries(C).filter(([, { c, s }]) => c.fixo.hora === a.hora && c.fixo.dias.includes(w) && d >= (c.fixo.desde || '') && s.inicio <= d && B.contratos(c).some(k => k.inicio <= d && !cancelou(k, d) && d <= soma(k.fim, LIM))).map(([cid]) => cid);
        const fora = vem.filter(cid => reg.some(x => x.cid === cid && x.fora === id && !x.aula));
        // quem marcou so neste dia (reposicao, experimental): aparece, mas o horario fixo dele nao muda
        const avulsos = reg.filter(x => x.aula === id && !(x.cid && vem.includes(x.cid))).map(x => ({ nome: x.nome || '', exp: !!x.exp }));
        return { hora: a.hora, fim: a.fim || '', vagas: +a.vagas || 0, al: vem, fora, avulsos };
      }) };
    }).filter(Boolean);
    return { nome: p.nome, turno: p.turno, hoje: t.dia, extra: EXTRA, grade: gr, al, dias: lista, avisos: avisos.sort((a, b) => b.fora.localeCompare(a.fora)) };
  }
  /* todos os ativos no Pilates que cabem no turno do professor */
  async function alunos(p) {
    const t = hoje(), [B, q] = await Promise.all([base(), db.collection('clientes').select('nome', 'contratos', 'contrato', 'fixo').get()]);
    return { al: q.docs.map(x => { const c = x.data(), s = situacao(B, c, t.dia); return s && s.d.st !== 'bloq' && noTurno(p.turno === 'm' ? '06:00' : '18:00', B.turnoDe(s.k)) ? ficha(x.id, c, s) : null; }).filter(Boolean).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')) };
  }
  const anota = (tr, p, t, cid, nome, o) => tr.set(db.doc('professoresLog/' + t.dia + '-' + t.hora.replace(':', '') + '-' + Math.random().toString(36).slice(2, 8)), { em: agora().getTime(), dia: t.dia, hora: t.hora, por: p.nome, cid, nome, oque: o });
  async function mudar(p, b) {
    if (!refOk(b.cid)) throw erro('Escolha o aluno.');
    const hora = String(b.hora || ''), dias = Array.isArray(b.dias) ? [...new Set(b.dias)].sort() : [], t = hoje(), B = await base(), gr = grade(B, p.turno);
    if (!/^\d\d:\d\d$/.test(hora) || !noTurno(hora, p.turno)) throw erro('Escolha um horário do seu turno.');
    if (!dias.length || !dias.every(d => Number.isInteger(d) && d >= 0 && d <= 6)) throw erro('Escolha os dias da semana.');
    return db.runTransaction(async tr => {
      const rc = db.doc('clientes/' + b.cid), [x, q] = await Promise.all([tr.get(rc), tr.get(db.collection('clientes').where('fixo.hora', '==', hora))]), c = x.data(), s = c && situacao(B, c, t.dia);
      if (!s) throw erro('Este aluno não está ativo no Pilates.', 409);
      const tk = B.turnoDe(s.k); if (!noTurno(hora, tk)) throw erro(`O plano deste aluno é ${nomeTurno(tk)}.`, 409);
      if (s.d.vezes && dias.length !== s.d.vezes) throw erro(`O plano é ${s.d.vezes}x por semana: escolha ${s.d.vezes} dia${s.d.vezes > 1 ? 's' : ''}.`);
      const outros = q.docs.filter(d => d.id !== b.cid && situacao(B, d.data(), t.dia)).map(d => d.data().fixo.dias);
      for (const d of dias) {
        const a = gr.find(y => y.hora === hora && y.dias.includes(d)); if (!a) throw erro(`O Pilates não tem ${hora} em ${DIAS[d]}.`, 409);
        if (a.vagas && outros.filter(y => y.includes(d)).length >= a.vagas + EXTRA) throw erro(`${hora} está lotado em ${DIAS[d]}. Escolha outro horário.`, 409);
      }
      if (igual(c.fixo, { hora, dias })) return { ok: true };
      const fixo = { hora, dias, desde: s.inicio > t.dia ? s.inicio : t.dia };
      tr.update(rc, { fixo }); anota(tr, p, t, b.cid, c.nome || '', c.fixo ? `mudou de ${quando(c.fixo)} para ${quando(fixo)}` : `incluiu em ${quando(fixo)}`);
      return { ok: true };
    });
  }
  async function tirar(p, b) {
    if (!refOk(b.cid)) throw erro('Escolha o aluno.'); const t = hoje();
    return db.runTransaction(async tr => {
      const rc = db.doc('clientes/' + b.cid), c = (await tr.get(rc)).data();
      if (!c?.fixo) return { ok: true }; if (!noTurno(c.fixo.hora, p.turno)) throw erro('Este aluno agora está no outro turno.', 409);
      tr.update(rc, { fixo: APAGA }); anota(tr, p, t, b.cid, c.nome || '', `tirou de ${quando(c.fixo)}`); return { ok: true };
    });
  }
  async function ciente(p, b) {
    if (!refOk(b.cid) || !/^\d{4}-\d\d-\d\d$/.test(b.fora || '')) throw erro('Aviso inválido.');
    await db.doc('professores/' + p.uid).set({ vistos: { [b.cid]: b.fora } }, { merge: true }); return { ok: true };
  }

  /* ---- daqui para baixo, so a equipe: logins dos professores ---- */
  const nada = e => { if (e.code === 'auth/user-not-found') return null; throw e; };
  async function contas() {
    const [q, l] = await Promise.all([db.collection('professores').get(), db.collection('professoresLog').orderBy('em', 'desc').limit(40).get()]);
    return { contas: q.docs.map(d => { const { nome, login, turno: tu } = d.data(); return { uid: d.id, nome, login, turno: tu }; }).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')), log: l.docs.map(d => { const { dia, hora, por, cid, nome, oque } = d.data(); return { dia, hora, por, cid, nome, oque }; }) };
  }
  async function conta(b) {
    const nome = String(b.nome || '').trim().slice(0, 60), login = String(b.login || '').trim().toLowerCase(), senha = String(b.senha || ''), tu = b.turno;
    if (nome.length < 2) throw erro('Escreva o nome do professor.'); if (!/^[a-z0-9][a-z0-9._-]{2,29}$/.test(login)) throw erro('O login precisa ter de 3 a 30 letras ou números, sem espaço nem acento.');
    if (!['m', 't'].includes(tu)) throw erro('Escolha o turno.'); if ((!b.uid || senha) && (senha.length < 6 || senha.length > 60)) throw erro('A senha precisa ter pelo menos 6 letras ou números.');
    const email = login + DOM, u = await auth.getUserByEmail(email).catch(nada); let uid = b.uid || '';
    if (uid && (!refOk(uid) || !(await db.doc('professores/' + uid).get()).exists)) throw erro('Este acesso não existe mais. Atualize a página.', 404);
    if (u && u.uid !== uid) {
      if ((await db.doc('professores/' + u.uid).get()).exists) throw erro('Já existe um professor com este login.', 409);
      await auth.deleteUser(u.uid); // conta que ninguem da equipe criou: sai, para quem a fez perder o acesso
    }
    if (uid) await auth.updateUser(uid, { email, ...(senha ? { password: senha } : {}) }); else uid = (await auth.createUser({ email, password: senha })).uid;
    await db.doc('professores/' + uid).set({ nome, login, turno: tu }, { merge: true }); return { ok: true, uid };
  }
  async function contaTirar(b) {
    if (!refOk(b.uid) || !(await db.doc('professores/' + b.uid).get()).exists) throw erro('Este acesso não existe mais.', 404);
    await db.doc('professores/' + b.uid).delete(); await auth.deleteUser(b.uid).catch(nada); return { ok: true };
  }
  const prof = async uid => { const p = (await db.doc('professores/' + uid).get()).data(); return p && ['m', 't'].includes(p.turno) ? { ...p, uid } : null; };
  return { prof, doProf: { ver, alunos, mudar, tirar, ciente }, daEquipe: { contas, conta, contaTirar } };
}
function porta(S, { cracha, quemE, log = console.log }) {
  return async (req, resp) => {
    const o = req.get('origin') || ''; resp.set('Access-Control-Allow-Origin', o === SITE || raizDe(o) === o ? o : NOVA); resp.set('Vary', 'Origin'); resp.set('Cache-Control', 'no-store');
    if (req.method === 'OPTIONS') { resp.set('Access-Control-Allow-Methods', 'GET, POST'); resp.set('Access-Control-Allow-Headers', 'Content-Type, Authorization'); resp.set('Access-Control-Max-Age', '3600'); return resp.status(204).end(); }
    if (req.method === 'GET') return resp.status(200).json({ ok: true });
    if (req.method !== 'POST') return resp.status(405).end();
    const a = String(req.query.a || ''), b = req.body && typeof req.body === 'object' ? req.body : {}, tk = String(req.get('authorization') || '').replace(/^Bearer /, '');
    try {
      let z;
      if (Object.hasOwn(S.doProf, a)) {
        const u = tk && await cracha(tk).catch(() => null), p = u && await S.prof(u.uid); if (!p) throw erro('Entre de novo com seu login e sua senha.', 401);
        z = await S.doProf[a](p, b);
      } else if (Object.hasOwn(S.daEquipe, a)) {
        const u = tk && await quemE(tk).catch(() => null); if (!u?.equipe) throw erro('Entre de novo no sistema para continuar.', 401);
        z = await S.daEquipe[a](b);
      } else return resp.status(404).end();
      return resp.status(200).json(z);
    } catch (e) {
      log('professor erro:', a, e.publico ? e.http || 400 : e.code || e.message); // nunca mostra nome nem senha
      return resp.status(e.publico ? e.http || 400 : 500).json({ erro: e.publico ? e.message : 'Não deu certo agora. Tente de novo em instantes.' });
    }
  };
}
module.exports = { criar, porta, DOM };
