'use strict';
importScripts('leitores.js');
const W = 'https://partners.gympass.com/validation/3rex-academia-serra', T = 'https://booking.totalpass.com/br/', S = 'https://thiagoduque84.github.io/3rexfit/';
const PAG = { w: [W, 'https://partners.gympass.com/*'], t: [T + 'check-ins?period=today&tab=1', 'https://booking.totalpass.com/*'], s: [S, S + '*'] };
const NOME = { w: 'Wellhub', t: 'TotalPass', s: '3REX FIT' };
const dorme = ms => new Promise(r => setTimeout(r, ms));
const agora = () => { const d = new Date(), z = n => String(n).padStart(2, '0'); return { dia: `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`, hora: z(d.getHours()) + ':' + z(d.getMinutes()), min: d.getHours() * 60 + d.getMinutes() }; };
const min = h => { const [a, b] = h.split(':'); return +a * 60 + +b; };
const norm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const local = chrome.storage.local, ses = chrome.storage.session;

/* Abas próprias, fixadas no começo da janela: assim não recarrega a página que a recepção está usando. */
async function aba(k) {
  const { abas = {} } = await ses.get('abas'); let t = null;
  if (abas[k]) t = await chrome.tabs.get(abas[k]).catch(() => null);
  if (!t) t = (await chrome.tabs.query({ pinned: true, url: PAG[k][1] })).find(x => !Object.values(abas).includes(x.id) && !(k === 's' && /\/3rexfit\/\w/.test(x.url))) || null; // depois de reabrir o Chrome
  let nova = false;
  if (!t) {
    if (!(await chrome.windows.getAll({ windowTypes: ['normal'] })).length) throw new Error('sem janela');
    t = await chrome.tabs.create({ url: PAG[k][0], pinned: true, active: false }); nova = true;
  }
  await chrome.tabs.update(t.id, { autoDiscardable: false }).catch(() => {});
  abas[k] = t.id; await ses.set({ abas }); return { id: t.id, nova };
}
async function carregou(id) { await dorme(400); for (let i = 0; i < 60; i++) { const t = await chrome.tabs.get(id); if (t.status === 'complete' && !t.discarded) return t; await dorme(500); } throw new Error('demorou'); }
async function ir(id, url) { const t = await chrome.tabs.get(id); if (t.url === url) await chrome.tabs.reload(id); else await chrome.tabs.update(id, { url }); return carregou(id); }
async function roda(id, func, args = [], world = 'ISOLATED') { const [r] = await chrome.scripting.executeScript({ target: { tabId: id }, func, args, world }); if (!r?.result) throw new Error('sem resposta'); if (r.result.erro) throw new Error(r.result.erro); return r.result; }

const MOTIVO = { w: { abrir: 'A página do Wellhub não abriu a lista. Entre de novo no Portal do Parceiro.', lista: 'A lista do Wellhub não carregou inteira.' }, t: { abrir: 'A TotalPass pediu login ou não abriu. Entre de novo no portal.', lista: 'O histórico da TotalPass não carregou.' }, s: { login: 'O 3REX FIT está sem login. Abra a aba fixada e entre com o acesso da equipe.', espera: 'O 3REX FIT ainda está carregando.' } };
async function situacao(k, erro, extra = {}) {
  const { sit = {} } = await local.get('sit'), a = sit[k] || {}, h = agora();
  sit[k] = erro ? { ...a, erro: MOTIVO[k][erro] || 'Sem resposta. Confira a internet e a página. (' + String(erro).slice(0, 90) + ')', falhas: (a.falhas || 0) + 1 } : { ok: h.dia + ' ' + h.hora, falhas: 0, avisado: false, ...extra };
  if (sit[k].falhas >= 2 && !a.avisado) { sit[k].avisado = true; avisa('erro-' + k, NOME[k] + ': as diárias pararam', sit[k].erro + ' Enquanto isso, a recepção precisa conferir na mão.'); }
  await local.set({ sit });
  const ruim = Object.values(sit).some(x => x.falhas >= 2);
  await chrome.action.setBadgeText({ text: ruim ? '!' : '' }); if (ruim) await chrome.action.setBadgeBackgroundColor({ color: '#d32f2f' });
}
const avisa = (id, title, message) => chrome.notifications.create(id, { type: 'basic', iconUrl: 'icone-192.png', title, message, priority: 2, requireInteraction: true });
/* Quem ainda valida é o Next Fit. Se alguém ficar esperando demais, a academia deixa de receber: avisa a recepção. */
async function pendentes(k, n) {
  const { pend = {} } = await local.get('pend'), p = pend[k], t = Date.now(), lim = k === 'w' ? 8 : 20;
  if (!n) delete pend[k]; else if (!p || t - p.visto > 6 * 60000) pend[k] = { desde: t, visto: t }; else { p.visto = t; if (!p.avisado && t - p.desde > lim * 60000) { p.avisado = true; avisa('pend-' + k, NOME[k] + ': check-in esperando validação', 'Tem check-in há mais de ' + lim + ' minutos sem validar. Valide na página do ' + NOME[k] + '.'); } }
  await local.set({ pend });
}

let rodando = false;
async function ciclo(forcado) {
  if (rodando) return; const cfg = await local.get(['pausado', 'feitos']); if (cfg.pausado && !forcado) return;
  const h = agora(); if (!forcado && (h.min < 285 || h.min > 1350)) return; // das 4h45 às 22h30
  rodando = true; const vivo = setInterval(() => chrome.runtime.getPlatformInfo(() => {}), 20000); await ses.set({ lendo: true });
  try {
    const feitos = cfg.feitos?.dia === h.dia ? cfg.feitos : { dia: h.dia, k: {} }; let novos = [];
    const grava = async lista => {
      try {
        const { id, nova: ab } = await aba('s'), { diaS } = await ses.get('diaS');
        if (!ab && diaS !== h.dia) await chrome.tabs.reload(id); await carregou(id); // recarrega uma vez por dia, para pegar a versão nova do sistema
        await ses.set({ diaS: h.dia });
        let r = null;
        for (let i = 0; ; i++) try { r = await roda(id, gravar3rex, [h.dia, lista.sort((a, b) => a.hora.localeCompare(b.hora))], 'MAIN'); break; } catch (e) { if (i >= 5) { await ses.remove('diaS'); throw e; } await dorme(3000); }
        const reg = r.res.map(x => ({ ...x, p: x.k[0], hora: x.k.slice(-5), dia: h.dia }));
        reg.forEach(x => feitos.k[x.k] = 1);
        const { hist: ant = [] } = await local.get('hist'), hist = [...reg.reverse(), ...ant].filter(x => x.dia === h.dia).slice(0, 300);
        await local.set({ feitos, hist }); await situacao('s', '', { n: hist.length });
        const duv = reg.filter(x => x.como === 'duvida'); if (duv.length) avisa('duvida', 'Confira quem é', duv.map(x => x.nome).join(', ') + ': tem mais de um cadastro com esse nome. A diária não foi ativada.');
      } catch (e) { await situacao('s', e.message); }
    };
    const nova = x => { x.k = x.p + '|' + (x.cpf || norm(x.nome)) + '|' + x.hora; return !feitos.k[x.k]; };
    try {
      const { id } = await aba('w'); await ir(id, W); const r = await roda(id, lerWellhub);
      if (r.itens.some(x => min(x.hora) > h.min + 15)) r.itens = []; // horário que ainda não chegou: a lista é de ontem
      novos.push(...r.itens.filter(nova)); await pendentes('w', r.pend); await situacao('w', '', { n: r.itens.length, pend: r.pend });
    } catch (e) { await situacao('w', e.message); }
    if (novos.length) { await grava(novos); novos = []; } // já ativa os do Wellhub, sem esperar a TotalPass
    try {
      const { id } = await aba('t'); await ir(id, T + 'check-ins?period=today&tab=0'); const p = await roda(id, lerPendentesTP);
      await ir(id, T + 'check-ins?period=today&tab=1'); const r = await roda(id, lerHistoricoTP, [h.dia]), l = r.itens.filter(nova);
      if (l.length) { // a lista escreve "Musculação" para todos: a modalidade certa está em quem reservou a aula
        await ir(id, T + 'booking'); const a = await roda(id, lerAulasTP, [h.dia, l.map(x => min(x.hora))]).catch(() => ({ aulas: [], falta: true }));
        for (const x of l) { const m = a.aulas.filter(u => u.nomes.some(n => norm(n) === norm(x.nome))).sort((p, q) => Math.abs(min(p.hora) - min(x.hora)) - Math.abs(min(q.hora) - min(x.hora)))[0]; x.produto = m?.titulo || 'Musculação'; }
      }
      novos.push(...l); await pendentes('t', p.pend); await situacao('t', r.falta ? 'lista' : '', { n: r.itens.length, pend: p.pend });
    } catch (e) { await situacao('t', e.message); }
    await grava(novos);
  } finally { clearInterval(vivo); rodando = false; await ses.set({ lendo: false }); }
}
const liga = async () => { if (!await chrome.alarms.get('ler')) await chrome.alarms.create('ler', { periodInMinutes: 2, delayInMinutes: .5 }); };
chrome.runtime.onInstalled.addListener(() => { liga(); ciclo(); });
chrome.runtime.onStartup.addListener(liga);
chrome.alarms.onAlarm.addListener(a => { if (a.name === 'ler') return ciclo(); });
chrome.runtime.onMessage.addListener((m, _, r) => { if (m === 'ler') ciclo(true); r(true); });
liga(); ses.set({ lendo: false });
