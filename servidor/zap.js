'use strict';
/* Ligacao do atendimento com o WhatsApp por um aparelho conectado (WAHA, nao oficial). Roda sempre ligado, num servidor proprio, sem porta aberta para a internet.
   A tela do sistema conversa com ele pelo banco: atendimento/pedido (conectar), atendimento/estado (QR e situacao) e atendimentoTeste (conversa de teste). */
const crypto = require('crypto'), http = require('node:http');
const { txt } = require('./atendimento');
const VELHA = 10 * 60e3;
const MIDIA = { image: 'uma imagem', audio: 'um áudio', video: 'um vídeo', sticker: 'uma figurinha', document: 'um arquivo', location: 'uma localização', contact: 'um contato' };
const assinado = (cru, h, segredo) => { const a = Buffer.from(String(h || '')), b = Buffer.from(crypto.createHmac('sha512', segredo).update(cru).digest('hex')); return a.length === b.length && crypto.timingSafeEqual(a, b); };
/* Conversa individual do aviso. O id traz sempre o contato: true_5527...@c.us_ABC. Grupos, status e canais ficam de fora. */
const chatDe = p => { const m = /^(?:true|false)_(\d+@(?:c\.us|s\.whatsapp\.net|lid))_/.exec(String(p?.id || '')); return m ? m[1].replace('@s.whatsapp.net', '@c.us') : ''; };
function textoDe(p) {
  const corpo = txt(p.body, 2000), M = p._data?.Message || {}, tipo = Object.keys(MIDIA).find(k => String(p.media?.mimetype || '').startsWith(k + '/') || Object.keys(M).some(x => x.toLowerCase().startsWith(k) && x.endsWith('Message')));
  if (!p.hasMedia && !(tipo && !corpo)) return corpo;
  return `[enviou ${MIDIA[tipo] || 'um arquivo'}]` + (corpo ? ' ' + corpo : '');
}
const codigo = e => /\b(463|475)\b/.exec(String(e))?.[1];

function criarWaha({ base, chave, busca = fetch, sessao = 'default' }) {
  const vai = async (metodo, rota, corpo) => {
    const r = await busca(base + rota, { method: metodo, headers: { 'X-Api-Key': chave, 'Content-Type': 'application/json' }, ...(corpo ? { body: JSON.stringify({ session: sessao, ...corpo }) } : {}), signal: AbortSignal.timeout(30000) });
    const t = await r.text(); let j = {}; try { j = JSON.parse(t); } catch { /* sem corpo */ }
    if (!r.ok) throw Object.assign(new Error('waha: http ' + r.status + (codigo(t) ? ' erro ' + codigo(t) : '')), { status: r.status }); return j || {};
  };
  const S = '/api/sessions/' + sessao;
  return {
    sessao: () => vai('GET', S).catch(e => { if (e.status === 404) return null; throw e; }),
    criar: config => vai('POST', '/api/sessions', { name: sessao, config }), iniciar: () => vai('POST', S + '/start'), reiniciar: () => vai('POST', S + '/restart'), sair: () => vai('POST', S + '/logout'),
    qr: async () => String((await vai('GET', `/api/${sessao}/auth/qr?format=raw`)).value || ''),
    codigo: async tel => String((await vai('POST', `/api/${sessao}/auth/request-code`, { phoneNumber: tel })).code || ''),
    telefone: async lid => String((await vai('GET', `/api/${sessao}/lids/${encodeURIComponent(lid)}`)).pn || '').replace(/@.*/, '').replace(/\D/g, ''),
    visto: chatId => vai('POST', '/api/sendSeen', { chatId }), digitando: (chatId, sim) => vai('POST', sim ? '/api/startTyping' : '/api/stopTyping', { chatId }),
    enviar: (chatId, text, id) => vai('POST', '/api/sendText', { chatId, text, id, linkPreview: false })
  };
}

/* Envio com ritmo de gente: um de cada vez, com "digitando" pelo tamanho do texto e pausa entre um e outro. Erro 463 ou 475 do WhatsApp para tudo por 12 horas. */
function criarEnvio({ waha, espera = ms => new Promise(f => setTimeout(f, ms)), acaso = Math.random, agora = Date.now }) {
  const meus = new Set(); let fila = Promise.resolve(), parado = 0;
  const um = async (chat, texto) => {
    if (agora() < parado) throw new Error('whatsapp restringiu o numero: envio parado');
    const id = '3EB0' + crypto.randomBytes(9).toString('hex').toUpperCase(); meus.add(id); if (meus.size > 500) meus.delete(meus.values().next().value);
    await waha.visto(chat).catch(() => {}); await waha.digitando(chat, true).catch(() => {});
    await espera(Math.min(15000, 2000 + texto.length * 35) + acaso() * 3000); await waha.digitando(chat, false).catch(() => {});
    try { await waha.enviar(chat, texto, id); } catch (e) { if (codigo(e.message)) parado = agora() + 12 * 3600e3; throw e; }
    await espera(2000 + acaso() * 3000); return id;
  };
  return { meu: idAviso => meus.has(String(idAviso).split('_').pop()), parado: () => agora() < parado,
    zap: (d, texto) => { const r = fila.then(() => um(d.chat, texto)); fila = r.catch(() => {}); return r; } };
}

/* dep: { db, at, waha, envio, segredo, aviso (endereco deste servidor), agora(), log } */
function criar({ db, at, waha, envio, segredo, aviso, agora = Date.now, log = console.log }) {
  const est = db.doc('atendimento/estado'), lids = new Map(); let st = '', ultPedido = '';
  const estado = async x => { if (x.st) st = x.st; await est.set({ erro: '', ...x, em: agora() }, { merge: true }); };
  const config = { client: { deviceName: '3REX FIT', browserName: 'Chrome' }, ignore: { status: true, groups: true, channels: true, broadcast: true }, webhooks: [{ url: aviso, events: ['message.any', 'session.status'], hmac: { key: segredo }, retries: { policy: 'constant', delaySeconds: 5, attempts: 5 } }] };
  const NOME = { WORKING: 'conectado', SCAN_QR_CODE: 'qr', STARTING: 'ligando' };
  async function situacao(s) {
    const n = NOME[s] || 'desconectado';
    if (n === 'qr') await estado({ st: n, qr: await waha.qr().catch(() => '') }); else await estado({ st: n, qr: '', ...(n === 'ligando' ? {} : { codigo: '' }), ...(envio.parado() ? { erro: 'O WhatsApp restringiu o número. As respostas estão paradas por 12 horas.' } : {}) });
  }
  async function bater() { const s = await waha.sessao().catch(() => null); await situacao(s?.status); }
  /* em: hora em que o banco recebeu, para nao depender do relogio de quem clicou. Pedido antigo, de antes de reiniciar, nao vale. */
  async function pedido(p, em) {
    if (!p?.id || p.id === ultPedido || agora() - em > 120e3) return; ultPedido = p.id;
    try {
      if (p.acao === 'desconectar') { await waha.sair(); return await estado({ st: 'desconectado', qr: '', codigo: '' }); }
      if (p.acao === 'codigo') {
        const tel = String(p.tel || '').replace(/\D/g, ''); if (!/^55\d{10,11}$/.test(tel)) return await est.set({ erro: 'Confira o número com DDD.' }, { merge: true });
        return await est.set({ codigo: await waha.codigo(tel), erro: '' }, { merge: true });
      }
      if (p.acao === 'conectar') { await estado({ st: 'ligando', qr: '', codigo: '' }); const s = await waha.sessao(); if (!s) { await waha.criar(config); await waha.iniciar(); } else if (s.status === 'FAILED') await waha.reiniciar(); else if (s.status === 'STOPPED') await waha.iniciar(); else await situacao(s.status); }
    } catch (e) { log('zap: pedido', p.acao, e.message); await est.set({ erro: 'Não deu certo agora. Tente de novo em 1 minuto.', em: agora() }, { merge: true }); }
  }
  async function telefone(chat, p) {
    if (chat.endsWith('@c.us')) return chat.replace(/@.*/, '');
    if (lids.has(chat)) return lids.get(chat);
    const alt = /^(\d+)(?::\d+)?@s\.whatsapp\.net$/.exec(p._data?.Info?.SenderAlt || '')?.[1], t = (!p.fromMe && alt) || await waha.telefone(chat).catch(() => '');
    if (t) lids.set(chat, t); return t;
  }
  async function mensagem(p) {
    const chat = chatDe(p), t = textoDe(p || {}); if (!chat || !t || (p.timestamp && agora() - p.timestamp * 1000 > VELHA)) return null;
    if (p.fromMe && (p.source === 'api' || envio.meu(p.id))) return null; // resposta da propria IA
    if ((await at.config()).ligado !== true) return null;
    const tel = await telefone(chat, p), m = { conv: tel || chat.replace('@', '_'), chat, tel, id: String(p.id).split('_').pop(), txt: t, nome: p.fromMe ? '' : txt(p._data?.Info?.PushName, 80), de: p.fromMe ? 'equipe' : 'cliente' };
    return await at.guardar(m) ? m : null;
  }
  const rota = async (req, resp) => {
    const l = []; let n = 0; for await (const c of req) { n += c.length; if (n > 2e6) { resp.writeHead(413).end(); return; } l.push(c); }
    const cru = Buffer.concat(l); if (req.method !== 'POST' || !assinado(cru, req.headers['x-webhook-hmac'], segredo)) { resp.writeHead(403).end(); return; }
    try {
      const b = JSON.parse(cru); let m = null;
      if (b.event === 'session.status') await situacao(b.payload?.status); else if (b.event === 'message.any') m = await mensagem(b.payload);
      resp.writeHead(200).end();
      if (m) at.responder(m.conv, m.id).then(z => log('atendimento:', z), e => log('atendimento erro:', e.status || '', String(e.message).slice(0, 200)));
    } catch (e) { log('zap erro:', String(e.message).slice(0, 200)); if (!resp.headersSent) resp.writeHead(500).end(); }
  };
  /* Depois de reiniciar, retoma quem escreveu ha pouco e ficou sem resposta. */
  async function retomar() {
    for (const c of (await db.collection('conversas').where('ult', '>', agora() - VELHA).get()).docs) {
      const d = c.data(), m = (d.msgs || []).at(-1); if (m?.de === 'cliente' && d.resp !== m.id) at.responder(c.id, m.id).then(z => log('atendimento retomado:', z), e => log('atendimento erro:', String(e.message).slice(0, 200)));
    }
  }
  async function testar(ref, x, em) {
    if (x.r || x.erro || agora() - em > 120e3) return;
    try { await ref.set({ r: await at.teste(x) }, { merge: true }); } catch (e) { log('teste:', e.status || '', String(e.message).slice(0, 200)); await ref.set({ erro: e.publico ? e.message : 'A IA não respondeu agora. Tente de novo.' }, { merge: true }); }
  }
  return { rota, pedido, bater, mensagem, retomar, testar, situacao, atual: () => st };
}
module.exports = { criar, criarWaha, criarEnvio, chatDe, textoDe };

if (require.main === module) {
  const { initializeApp } = require('firebase-admin/app'), { getFirestore } = require('firebase-admin/firestore'), Anthropic = require('@anthropic-ai/sdk');
  const { ANTHROPIC_API_KEY, IA_MODELO, INFINITE_TAG, WAHA_API_KEY, WAHA_URL, ZAP_SEGREDO, ZAP_AVISO } = process.env;
  if (!ANTHROPIC_API_KEY || !WAHA_API_KEY || !ZAP_SEGREDO) throw new Error('faltam chaves');
  initializeApp({ projectId: 'rex-fit-10f0d' }); const db = getFirestore(), pg = require('./pagamento'), atd = require('./atendimento');
  const matricula = INFINITE_TAG ? require('./matricula').criar({ db, api: pg.criarApi(INFINITE_TAG), aviso: 'https://southamerica-east1-rex-fit-10f0d.cloudfunctions.net/pagamento?a=aviso' }) : null;
  const waha = criarWaha({ base: WAHA_URL, chave: WAHA_API_KEY }), envio = criarEnvio({ waha });
  const at = atd.criar({ db, matricula, zap: envio.zap, ia: atd.criarIA(new Anthropic({ timeout: 60000, maxRetries: 2 }), IA_MODELO || undefined) });
  const z = criar({ db, at, waha, envio, segredo: ZAP_SEGREDO, aviso: ZAP_AVISO }), cai = e => { console.error('banco:', e.message); process.exit(1); }; // o docker liga de novo
  http.createServer(z.rota).listen(8080);
  db.doc('atendimento/pedido').onSnapshot(s => { if (s.exists) z.pedido(s.data(), s.updateTime.toMillis()); }, cai);
  db.collection('atendimentoTeste').onSnapshot(q => q.docChanges().forEach(c => { if (c.type === 'added') z.testar(c.doc.ref, c.doc.data(), c.doc.createTime.toMillis()); }), cai);
  db.collection('pagamentos').where('avisado', '==', false).where('st', '==', 'pago').onSnapshot(q => q.docChanges().forEach(c => { if (c.type === 'added') at.boasVindas(c.doc.id).then(r => console.log('boas-vindas:', r), e => console.error('boas-vindas:', e.message)); }), cai);
  const bate = () => z.bater().catch(e => console.error('estado:', e.message)); bate();
  setInterval(bate, 60000); setInterval(() => { if (['qr', 'ligando'].includes(z.atual())) bate(); }, 10000); z.retomar().catch(e => console.error('retomar:', e.message));
  console.log('atendimento no ar');
}
