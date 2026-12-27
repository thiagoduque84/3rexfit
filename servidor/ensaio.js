'use strict';
/* Ensaio da Duda num celular ou tablet Android: prova que o aparelho aguenta ficar ligado e alcanca tudo que ela usa. NAO conecta no WhatsApp e nao grava nada no banco,
   para nao atrapalhar a Duda que esta atendendo em outro computador. O resultado fica em um arquivo, que a tela do aplicativo mostra. */
const fs = require('node:fs'), os = require('node:os');
const BATE = 30e3, FALTA = 150e3, PROVA = 30 * 60e3;

/* Guarda desde quando roda e cada buraco sem sinal de vida, inclusive os de antes de o programa ser aberto de novo. */
function criarRegistro({ arq, agora = Date.now }) {
  let e; try { e = JSON.parse(fs.readFileSync(arq, 'utf8')); } catch { /* primeira vez */ }
  if (!e?.desde) e = { desde: agora(), em: agora(), paradas: 0, maior: 0, lista: [], provas: [], abriu: 0 };
  e.abriu++; let novo = true;
  const grava = () => { fs.writeFileSync(arq + '.novo', JSON.stringify(e)); fs.renameSync(arq + '.novo', arq); };
  return {
    bate(x = {}) {
      const t = agora(), d = t - e.em;
      if (d > FALTA) { e.paradas++; e.maior = Math.max(e.maior, d); e.lista = [...e.lista, { ate: new Date(t).toISOString(), min: Math.round(d / 60e3), fechou: novo }].slice(-30); }
      novo = false; e.em = t; Object.assign(e, x); grava();
    },
    prova(nome, erro = '') { const i = e.provas.findIndex(p => p.nome === nome), a = e.provas[i], p = { nome, ok: !erro, erro, falhas: (a?.falhas || 0) + (erro ? 1 : 0) }; if (i < 0) e.provas.push(p); else e.provas[i] = p; grava(); },
    ver: () => e
  };
}
/* testes: { nome: funcao }. Um que falha nao impede os outros. O erro vai sem dados, so com o motivo curto. */
async function provar(reg, testes, prazo = 60e3) {
  for (const [nome, f] of Object.entries(testes)) {
    let t; try { await Promise.race([f(), new Promise((_, ruim) => { t = setTimeout(() => ruim(new Error('demorou demais')), prazo); })]); reg.prova(nome); }
    catch (e) { console.error(nome, e.stack || e); reg.prova(nome, String(e.cause?.code || e.message).slice(0, 120)); } finally { clearTimeout(t); }
  }
}
module.exports = { criarRegistro, provar };

async function principal() {
  const { GEMINI_API_KEY, ANTHROPIC_API_KEY, IA_MODELO, DUDA_ESTADO } = process.env;
  process.on('unhandledRejection', e => { console.error('parou:', e?.stack || e); process.exit(1); });
  const reg = criarRegistro({ arq: DUDA_ESTADO }), mb = n => Math.round(n / 1048576);
  const bate = () => reg.bate({ modo: 'ensaio', node: process.version, memoria: mb(process.memoryUsage().rss), livre: mb(os.freemem()), total: mb(os.totalmem()) });
  bate(); setInterval(bate, BATE); console.log(new Date().toISOString(), 'ensaio no ar', process.version);
  const { initializeApp } = require('firebase-admin/app'), { getFirestore } = require('firebase-admin/firestore'), atd = require('./atendimento');
  initializeApp({ projectId: 'rex-fit-10f0d' }); const db = getFirestore();
  const ia = GEMINI_API_KEY ? require('./gemini').criarGemini({ chave: GEMINI_API_KEY, modelo: IA_MODELO }) : atd.criarIA(new (require('@anthropic-ai/sdk'))({ timeout: 60000, maxRetries: 2 }), IA_MODELO || undefined);
  const at = atd.criar({ db, matricula: null, zap: async () => { throw new Error('ensaio'); }, ia });
  const sempre = {
    'Sistema da academia': async () => { if (!(await db.doc('atendimento/config').get()).exists) throw new Error('sem a configuração'); },
    'Caminho até o WhatsApp': async () => { const r = await fetch('https://web.whatsapp.com/', { signal: AbortSignal.timeout(20000), headers: { 'user-agent': 'Mozilla/5.0' } }); if (r.status >= 500) throw new Error('código ' + r.status); }
  };
  const todas = { ...sempre, 'Programa do WhatsApp': async () => { const b = await import('@whiskeysockets/baileys'); if (!b.makeWASocket) throw new Error('incompleto'); b.initAuthCreds(); }, 'Resposta da IA': async () => { const r = await at.teste({ msgs: [{ de: 'cliente', txt: 'Oi, quais são os horários do cross?' }] }); if (!r.resposta) throw new Error('sem resposta'); } };
  await provar(reg, todas);
  /* o acesso novo do Google pode levar alguns minutos para valer: o que falhou e tentado de novo logo */
  setInterval(() => provar(reg, Object.fromEntries(Object.entries(todas).filter(([n]) => reg.ver().provas.some(p => p.nome === n && !p.ok)))), 3 * 60e3);
  setInterval(() => provar(reg, sempre), PROVA);
}
if (require.main === module) principal().catch(e => { console.error('parou:', e.stack); process.exit(1); });
