'use strict';
/* Funções que rodam DENTRO das páginas. Cada uma precisa se bastar sozinha: o Chrome leva só o texto dela para a página.
   Nenhuma valida, cancela ou muda nada no Wellhub nem na TotalPass: só leem. */

/* Wellhub: lista de validados de hoje. A página é recarregada antes, o que atualiza as duas colunas. */
async function lerWellhub() {
  const dorme = ms => new Promise(r => setTimeout(r, ms)), linhas = e => (e.innerText || '').split('\n').map(s => s.trim()).filter(Boolean);
  const quadro = re => { for (const b of document.querySelectorAll('button')) { if (b.textContent.trim() !== 'Atualizar') continue; const m = (b.parentElement.textContent || '').replace(/\s+/g, ' ').match(re); if (m) return +m[1]; } return null; };
  const itens = () => [...document.querySelectorAll('li')].map(linhas).filter(l => l.length >= 3 && /^Validado às \d{1,2}h\d{2}$/.test(l[l.length - 1]));
  let total = null, l = [];
  for (let i = 0; i < 40; i++) {
    total = quadro(/(\d+) ?Check-ins validados/); l = itens();
    if (total !== null && l.length === total && i >= 6) break; // espera um pouco: a página abre com zero antes de receber a lista
    await dorme(500);
  }
  if (total === null) return { erro: 'abrir' };
  if (l.length < total) return { erro: 'lista' };
  return {
    pend: quadro(/(\d+) ?Check-ins para validar/) || 0,
    // conta do fim para o começo: quem vem pela primeira vez tem o selo "NOVO" na foto, antes do nome
    itens: l.map(x => { const [nome, produto, v] = x.slice(-3), h = v.match(/(\d{1,2})h(\d{2})/); return { p: 'W', nome, produto, hora: h[1].padStart(2, '0') + ':' + h[2] }; }).filter(x => !/^novo$/i.test(x.nome))
  };
}

/* TotalPass, aba "Validar Check-in": só diz se tem alguém esperando. */
async function lerPendentesTP() {
  for (let i = 0; i < 30; i++) {
    const t = document.querySelector('main')?.innerText || '';
    if (/Não encontramos nenhum check-in ativo/i.test(t)) return { pend: 0 };
    const n = document.querySelectorAll('tbody tr').length;
    if (n && i > 6) return { pend: n };
    await new Promise(r => setTimeout(r, 500));
  }
  return document.querySelector('[role=tab]') ? { pend: 0 } : { erro: 'abrir' };
}

/* TotalPass, aba "Histórico de visitas" de hoje, todas as folhas. */
async function lerHistoricoTP(dia) {
  const dorme = ms => new Promise(r => setTimeout(r, ms)), cel = (tr, id) => [...(tr.querySelector(`[data-testid="${id}"]`)?.querySelectorAll('p') || [])].map(p => p.textContent.trim());
  const ler = () => [...document.querySelectorAll('[data-testid="tableBody"] tr')].map(tr => {
    const [d, h] = cel(tr, 'dateTimeBodyCell'), [nome, cpf] = cel(tr, 'nameDocumentBodyCell');
    return { p: 'T', dia: (d || '').split('/').reverse().join('-'), hora: h || '', nome: nome || '', cpf: (cpf || '').replace(/\D/g, ''), ok: /\bValidado\b/.test(tr.innerText) };
  }).filter(x => x.nome);
  const marca = () => ler().map(x => x.hora + x.cpf).join();
  const qtd = () => { const m = (document.querySelector('main')?.innerText || '').match(/(\d+)\s+Resultados?/i); return m ? +m[1] : null; };
  let n = null;
  for (let i = 0; i < 40; i++) {
    n = qtd(); if (n !== null && (n === 0 ? i > 8 : ler().length > 0)) break;
    if (n === null && i > 8 && document.querySelector('[role=tab]') && /nenhum/i.test(document.querySelector('main').innerText)) { n = 0; break; }
    await dorme(500);
  }
  if (n === null) return { erro: document.querySelector('[role=tab]') ? 'lista' : 'abrir' };
  const todos = new Map();
  for (let f = 0; f < 30; f++) {
    ler().forEach(x => todos.set(x.dia + x.hora + x.cpf + x.nome, x));
    const b = document.querySelector('button[aria-label="Go to next page"]');
    if (!b || b.disabled || todos.size >= n) break;
    const antes = marca(); b.click();
    for (let i = 0; i < 20 && marca() === antes; i++) await dorme(400);
    await dorme(300);
  }
  return { itens: [...todos.values()].filter(x => x.ok && x.dia === dia).map(({ ok, dia: _, ...x }) => x), falta: todos.size < n };
}

/* TotalPass, agenda: quem reservou as aulas de hoje que começam perto dos horários pedidos (em minutos). Abre a aula, lê "Alunos inscritos" e volta. */
async function lerAulasTP(dia, horas) {
  const dorme = ms => new Promise(r => setTimeout(r, ms)), min = h => { const [a, b] = h.split(':'); return +a * 60 + +b; };
  // em aba escondida o Chrome estica as esperas: conta pelo relógio e para no total de 75 segundos
  const lim = Date.now() + 75000, ate = async (f, t = 12000) => { const fim = Math.min(Date.now() + t, lim); for (;;) { const v = f(); if (v) return v; if (Date.now() >= fim) return null; await dorme(300); } };
  const eventos = () => [...document.querySelectorAll(`td[data-date="${dia}"] a`)].map(a => ({ a, h: (a.textContent.match(/(\d{2}:\d{2}) - \d{2}:\d{2}/) || [])[1] })).filter(x => x.h);
  await ate(() => document.querySelector(`td[data-date="${dia}"]`)); await ate(() => eventos().length, 6000);
  const perto = [...new Set(eventos().map(x => x.h))].filter(h => horas.some(c => min(h) >= c - 60 && min(h) <= c + 150)), out = [];
  let falta = !document.querySelector(`td[data-date="${dia}"]`);
  for (const h of perto) {
    if (Date.now() >= lim) { falta = true; break; }
    const ev = (await ate(() => eventos().length && eventos(), 9000) || []).find(x => x.h === h); if (!ev) { falta = true; continue; }
    ev.a.click();
    const ok = await ate(() => /\/event\//.test(location.pathname) && document.querySelector('input[name="startTime"]')?.value === h);
    if (ok) { await ate(() => document.querySelector('[data-testid="accordionContentUserName"]'), 2400); await dorme(200); }
    else falta = true;
    if (ok) out.push({ hora: h, titulo: document.querySelector('input[name="title"]')?.value || '', nomes: [...document.querySelectorAll('[data-testid="accordionContentUserName"]')].map(e => e.textContent.trim()) });
    if (/\/event\//.test(location.pathname)) history.back();
    await ate(() => !/\/event\//.test(location.pathname));
  }
  return { aulas: out, falta };
}

/* 3REX FIT: acha (ou cria) o aluno e ativa a diária. Usa a página do sistema já aberta com o login da equipe; não guarda senha nenhuma. */
async function gravar3rex(dia, itens) {
  const H = window.HOST; if (!H?.fs || !H.auth?.currentUser || H.mode !== 'sistema') return { erro: 'login' };
  const fs = H.fs, dig = s => String(s || '').replace(/\D/g, '');
  const toks = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z ]/g, ' ').split(/\s+/).filter(w => w && !/^(de|da|do|dos|das|e)$/.test(w)), norm = s => toks(s).join(' ');
  // o sistema aberto já acompanha estas listas ao vivo: escutar a mesma lista não gasta leitura do banco. Só vale quando veio inteira do servidor, senão um aluno que existe viraria cadastro novo
  const mem = c => new Promise((ok, no) => { let t, u; const fim = (f, v) => { clearTimeout(t); setTimeout(() => u && u()); f(v); }; t = setTimeout(() => fim(ok, []), 15000);
    u = fs.collection(c).onSnapshot({ includeMetadataChanges: true }, q => { if (!q.metadata.fromCache) fim(ok, q.docs.map(d => ({ id: d.id, ...d.data() }))); }, e => fim(no, e)); });
  const cli = await mem('clientes'), aul = await mem('aulas'); if (!cli.length || !aul.length) return { erro: 'espera' };
  const dow = new Date(dia + 'T12:00:00').getDay(), tem = m => aul.some(a => a.mod === m && (a.dias || []).map(Number).includes(dow));
  const modDe = t => { let m = /hyrox/i.test(t) ? 'hyrox' : /cross/i.test(t) ? 'cross' : /pilates/i.test(t) ? 'pilates' : 'musc'; if (m === 'cross' && !tem('cross') && tem('hyrox')) m = 'hyrox'; return m; }; // no dia de HYROX o Wellhub pode continuar escrevendo Cross
  const ref = fs.doc('checkins/' + dia), hoje = new Map(Object.values((await ref.get({ source: 'server' })).data()?.lista || {}).map(x => [x.cid, x]));
  const comPlano = c => Object.values(c.contratos || {}).concat(c.contrato || []).some(k => k?.fim >= dia && !k.cancelado);
  const daW = c => /^(wellhub|gympass)/i.test(c.origem || '');
  const hash = async s => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 18);
  const um = l => l.length === 1 ? l[0] : null, res = [], cks = {}, usado = new Set();
  const novo = async (x, id, obs) => {
    const c = { nome: x.nome.toUpperCase().slice(0, 80), cpf: x.p === 'T' && x.cpf.length === 11 ? x.cpf : '', telefone: '', nascimento: '', email: '', sexo: '', origem: x.p === 'W' ? 'Wellhub' : 'TotalPass', criado: dia,
      obs: (x.p === 'W' ? 'Cadastro criado sozinho pelo Wellhub. Complete o CPF e a data de nascimento.' : 'Cadastro criado sozinho pelo check-in da TotalPass.') + obs };
    await fs.doc('clientes/' + id).set(c); const n = { id, ...c }; cli.push(n); return n;
  };
  const acha = async x => {
    const n = norm(x.nome), iguais = cli.filter(c => norm(c.nome) === n);
    if (x.p === 'T' && x.cpf.length === 11) {
      const c = cli.find(c => dig(c.cpf) === x.cpf); if (c) return [c, 'cpf'];
      const s = iguais.filter(c => !dig(c.cpf)), y = um(s); // mesmo nome e ainda sem CPF: é o cadastro só com o nome
      if (y) { await fs.doc('clientes/' + y.id).update({ cpf: x.cpf }); y.cpf = x.cpf; return [y, 'nome']; }
      if (s.length) return [null, 'duvida'];
      return [await novo(x, Math.random().toString(36).slice(2, 9) + Date.now().toString(36), iguais.length ? ' Confira: existe outro cadastro com o mesmo nome e CPF diferente.' : ''), 'novo'];
    }
    const id = 'wn' + await hash(n), meu = cli.find(c => c.id === id); if (meu) return [meu, 'nome']; // criado antes por aqui, mesmo que o nome tenha sido corrigido
    if (iguais.length) { const y = um(iguais) || um(iguais.filter(daW)); return y ? [y, 'nome'] : [null, 'duvida']; }
    const a = toks(x.nome), par = a.length < 2 ? [] : cli.filter(c => { const b = toks(c.nome), [p, g] = a.length <= b.length ? [a, b] : [b, a]; return p.length >= 2 && p[0] === g[0] && p.every(w => g.includes(w)); });
    const y = um(par); if (y && daW(y) && !comPlano(y) && !usado.has(y.id) && (!hoje.has(y.id) || (hoje.get(y.id).via === 'wellhub' && hoje.get(y.id).hora === x.hora))) return [y, 'parecido'];
    return [await novo(x, id, par.length ? ' Confira: pode ser a mesma pessoa de ' + par.slice(0, 3).map(c => c.nome).join(', ') + '.' : ''), 'novo'];
  };
  for (const x of itens) {
    const [c, como] = await acha(x); if (!c) { res.push({ k: x.k, como, nome: x.nome }); continue; }
    const mod = modDe(x.produto || ''); usado.add(c.id);
    if (!hoje.has(c.id)) cks[(x.p === 'W' ? 'whw' : 'tpw') + c.id] = { cid: c.id, nome: c.nome, hora: x.hora, origem: x.p === 'W' ? 'Wellhub' : 'TotalPass', via: x.p === 'W' ? 'wellhub' : 'totalpass', mod };
    res.push({ k: x.k, como, nome: c.nome, lido: x.nome, cid: c.id, mod, ja: hoje.has(c.id) });
  }
  if (Object.keys(cks).length) await fs.runTransaction(async t => {
    const l = (await t.get(ref)).data()?.lista || {}, o = {};
    for (const [k, v] of Object.entries(cks)) if (!Object.values(l).some(y => y.cid === v.cid)) o[k] = v; // já entrou hoje: não conta duas vezes
    if (Object.keys(o).length) t.set(ref, { lista: o }, { merge: true });
  });
  return { res };
}
if (typeof module !== 'undefined') module.exports = { lerWellhub, lerPendentesTP, lerHistoricoTP, lerAulasTP, gravar3rex };
