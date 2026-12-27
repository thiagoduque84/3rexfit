'use strict';
/* Endereco para onde a TotalPass manda os check-ins. Le tudo de variaveis de ambiente e nunca mostra chaves nem enderecos inteiros.
   Uso: node registrar.js ver | reservas | ligar | voltar. GUARDA = arquivo onde fica o endereco que estava la antes. */
const fs = require('fs');
const { agoraBR } = require('./nucleo');
const GYM = 'https://gym-service-api.totalpass.com', BOOK = 'https://booking-api.totalpass.com';

function criar({ parceiro, unidade, nosso, guarda, fetch: f = fetch, diz = console.log, arq = fs, hoje = () => new Date() }) {
  const chama = async (url, metodo, corpo, token) => {
    try {
      const r = await f(url, { method: metodo, redirect: 'error', headers: { ...(corpo ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: 'Bearer ' + token } : {}) }, ...(corpo ? { body: JSON.stringify(corpo) } : {}), signal: AbortSignal.timeout(20000) });
      let j = null; try { j = JSON.parse(await r.text()); } catch {} return { ok: r.ok, status: r.status, j };
    } catch { return { ok: false, status: 'sem conexao', j: null }; }
  };
  const quem = u => { if (!u) return 'nenhum sistema'; const base = x => x.split('?')[0]; if (base(u) === base(nosso)) return '3REX FIT'; try { return 'outro sistema (' + new URL(u).host + ')'; } catch { return 'outro sistema'; } };
  const entrar = async base => { const a = await chama(base + '/partner/auth', 'POST', { partner_api_key: parceiro, place_api_key: unidade }); return { status: a.status, token: a.ok && typeof a.j?.token === 'string' ? a.j.token : '' }; };
  /* '' = nenhum endereco cadastrado; null = nao deu para ler */
  const atual = async tk => { const r = await chama(GYM + '/partner/webhook/get', 'GET', null, tk); return r.ok && Array.isArray(r.j) ? (r.j.find(x => x.webhookType === 'CHECKIN' && !x.deletedAt)?.url || '') : null; };
  const lerGuarda = () => { try { return JSON.parse(arq.readFileSync(guarda, 'utf8')); } catch { return null; } };

  async function comeca() {
    const l = await entrar(GYM);
    if (!l.token) { diz(`- chaves nao aceitas pela TotalPass (${l.status})`); return null; }
    const url = await atual(l.token);
    if (url === null) { diz('- nao consegui ler para onde vao os check-ins hoje'); return null; }
    return { tk: l.token, url };
  }
  /* So olha: nao altera nada na TotalPass. */
  async function ver() {
    const c = await comeca(); if (!c) return 2;
    diz('- chaves aceitas pela TotalPass: sim'); diz('- check-ins vao hoje para: ' + quem(c.url));
    return 0;
  }
  /* So olha se da para ligar as reservas de aulas. 0 = livre, 3 = ja e nosso, 4 = ha aulas de outro sistema, 1 = nao deu para saber. */
  async function reservas() {
    const b = await entrar(BOOK); if (!b.token) { diz(`- reservas de aulas: nao consegui consultar (${b.status})`); return 1; }
    const w = await chama(BOOK + '/partner/webhook', 'GET', null, b.token);
    if (!w.ok) { diz(`- reservas de aulas: nao consegui consultar (${w.status})`); return 1; }
    const dono = quem(w.j?.placeWebhookUrl); diz('- reservas de aulas vao hoje para: ' + dono);
    if (dono === '3REX FIT') return 3;
    let n = 0;
    for (let i = 0; i < 8; i++) {
      const d = agoraBR(new Date(hoje().getTime() + i * 864e5)).dia, e = await chama(BOOK + '/partner/events?eventDate=' + d, 'GET', null, b.token);
      if (e.status === 404) continue; // nenhuma aula no dia
      if (!e.ok || !Array.isArray(e.j)) { diz(`- aulas publicadas: nao consegui consultar (${e.status})`); return 1; }
      n += e.j.flatMap(x => x.EventOccurrences || []).filter(o => !o.deletedAt && !/inactive|cancel/i.test(o.status || '') && !String(o.externalReference || '').startsWith('3rex-')).length;
    }
    diz('- aulas que outro sistema publicou no app da TotalPass, ate daqui a 7 dias: ' + n);
    return n ? 4 : 0;
  }
  const poe = async (tk, url, tem) => chama(GYM + (tem ? '/partner/webhook/update' : '/partner/webhook/create'), tem ? 'PUT' : 'POST', { webhook_url: url, webhook_type: 'CHECKIN' }, tk);
  async function ligar() {
    const c = await comeca(); if (!c) return 2;
    if (c.url === nosso) { diz('- os check-ins ja vem para o 3REX FIT'); return 0; }
    // guarda antes de trocar; um endereco nosso antigo nao substitui o do outro sistema
    if (quem(c.url) !== '3REX FIT') arq.writeFileSync(guarda, JSON.stringify({ url: c.url }), { mode: 0o600 });
    const r = await poe(c.tk, nosso, !!c.url);
    if (!r.ok) { diz(`- a TotalPass nao aceitou o endereco (${r.status})`); return 1; }
    if (await atual(c.tk) !== nosso) { diz('- a TotalPass aceitou, mas o endereco nao aparece trocado'); return 1; }
    diz('- check-ins agora vao para: 3REX FIT'); return 0;
  }
  async function voltar() {
    const g = lerGuarda(); if (!g) { diz('- nao ha endereco anterior guardado neste terminal'); return 1; }
    const c = await comeca(); if (!c) return 2;
    if (c.url === g.url) { diz('- ja estava como antes'); return 0; }
    if (quem(c.url) !== '3REX FIT') { diz('- hoje os check-ins vao para ' + quem(c.url) + '. Nao mexi.'); return 1; }
    const r = g.url ? await poe(c.tk, g.url, true) : await chama(GYM + '/partner/webhook/delete/CHECKIN', 'DELETE', null, c.tk);
    if (!r.ok || await atual(c.tk) !== g.url) { diz(`- a TotalPass nao confirmou a volta (${r.status})`); return 1; }
    diz('- check-ins voltaram para: ' + quem(g.url)); return 0;
  }
  return { ver, reservas, ligar, voltar };
}
module.exports = { criar };
if (require.main === module) {
  const e = process.env, acao = process.argv[2];
  if (!['ver', 'reservas', 'ligar', 'voltar'].includes(acao)) { console.error('uso: ver, reservas, ligar ou voltar'); process.exit(1); }
  criar({ parceiro: e.PARTNER_KEY, unidade: e.PLACE_KEY, nosso: e.WEBHOOK_URL, guarda: e.GUARDA })[acao]().then(c => process.exit(c), () => { console.log('- erro inesperado'); process.exit(1); });
}
