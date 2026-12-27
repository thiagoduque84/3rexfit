'use strict';
/* Ligacao do atendimento com o WhatsApp como aparelho conectado (biblioteca Baileys, nao oficial). Roda no computador Windows da academia, sempre ligado, sem abrir nada para a internet.
   A tela do sistema conversa com ele pelo banco: atendimento/pedido (conectar), atendimento/estado (QR e situacao) e atendimentoTeste (conversa de teste). */
const crypto = require('crypto'), fs = require('node:fs'), path = require('node:path');
const { txt, ENQUETE, JA_ASSUMIDA } = require('./atendimento');
const VELHA = 10 * 60e3, RESTRITO = 12 * 3600e3;
const MIDIA = { imageMessage: 'uma imagem', audioMessage: 'um áudio', videoMessage: 'um vídeo', ptvMessage: 'um vídeo', stickerMessage: 'uma figurinha', documentMessage: 'um arquivo', locationMessage: 'uma localização', liveLocationMessage: 'uma localização', contactMessage: 'um contato', contactsArrayMessage: 'um contato' };
const CAIXAS = ['ephemeralMessage', 'viewOnceMessage', 'viewOnceMessageV2', 'viewOnceMessageV2Extension', 'documentWithCaptionMessage'];
/* Conversa individual. Grupos, status e canais ficam de fora. */
const chatDe = k => { const m = /^(\d+)(?::\d+)?@(s\.whatsapp\.net|lid)$/.exec(k?.remoteJid || ''); return m && m[1] !== '0' ? m[1] + '@' + m[2] : ''; };
const soTel = j => /^(\d+)(?::\d+)?@s\.whatsapp\.net$/.exec(j || '')?.[1] || '';
const abreCaixa = c => { for (let i = 0; i < 5 && c; i++) { const k = CAIXAS.find(x => c[x]?.message); if (!k) break; c = c[k].message; } return c; };
const somDe = c => abreCaixa(c)?.audioMessage || null;
/* Toque na enquete da idade: a biblioteca abre o voto e devolve o codigo da opcao. Vira uma mensagem comum, com o texto da opcao. */
const CODIGOS = new Map(ENQUETE.opcoes.map(o => [crypto.createHash('sha256').update(o).digest('hex'), o]));
function votoDe(u) {
  const o = (u?.vote?.selectedOptions || []).map(x => CODIGOS.get(Buffer.from(x).toString('hex'))).filter(Boolean), k = u?.pollUpdateMessageKey;
  return o.length === 1 && k?.id && !k.fromMe ? { key: k, message: { conversation: o[0] }, messageTimestamp: Math.floor(Number(u.senderTimestampMs || Date.now()) / 1000), voto: true } : null;
}
function textoDe(c) {
  c = abreCaixa(c);
  if (!c) return '';
  const t = txt(c.conversation || c.extendedTextMessage?.text, 2000); if (t) return t;
  const k = Object.keys(MIDIA).find(x => c[x]); if (!k) return '';
  const leg = txt(c[k].caption, 2000); return `[enviou ${MIDIA[k]}]` + (leg ? ' ' + leg : '');
}

/* Uma conexao com o WhatsApp. b: biblioteca Baileys. ao: { muda(st, extra), chega(mensagem), restrito(ate) }. A sessao fica na pasta. */
function criarLinha({ b, pasta, ao, dorme = ms => new Promise(f => setTimeout(f, ms)), log = console.log }) {
  const mudo = { level: 'silent', child: () => mudo, trace() {}, debug() {}, info() {}, warn() {}, error() {} };
  const esperando = new Map(); let s = null, creds = null, st = 'desconectado', falhas = 0, vez = 0;
  const muda = (n, x = {}) => { st = n; return ao.muda(n, x); }, limpa = () => fs.rmSync(pasta, { recursive: true, force: true });
  const fecha = () => { vez++; const x = s; s = null; if (x) try { x.end(undefined); } catch { /* ja fechada */ } };
  async function abre() {
    fecha(); const eu = vez, { state, saveCreds } = await b.useMultiFileAuthState(pasta), { version } = await b.fetchLatestWaWebVersion({ signal: AbortSignal.timeout(10000) });
    if (eu !== vez) return; creds = state.creds;
    s = b.makeWASocket({ auth: { creds, keys: b.makeCacheableSignalKeyStore(state.keys, mudo) }, version, logger: mudo, browser: b.Browsers.windows('Chrome'), countryCode: 'BR', markOnlineOnConnect: false, syncFullHistory: false, emitOwnEvents: false });
    const fila = f => (...a) => { if (eu === vez) Promise.resolve(f(...a)).catch(e => log('linha:', String(e.message).slice(0, 200))); };
    s.ev.on('creds.update', () => saveCreds().catch(e => log('linha: sessao nao gravada', e.message)));
    s.ev.on('messages.upsert', fila(async ({ messages }) => { for (const m of messages) await ao.chega(m); }));
    s.ev.on('messages.update', fila(async l => { for (const { key, update } of l) { for (const u of update.pollUpdates || []) { const v = votoDe(u); if (v) await ao.chega(v); } if (update.status === 0) esperando.get(key?.id)?.(String(update.messageStubParameters?.[0] || 'sem codigo')); } }));
    s.ev.on('connection.update', fila(async u => {
      if (u.reachoutTimeLock?.isActive) ao.restrito(+(u.reachoutTimeLock.timeEnforcementEnds || 0));
      if (u.qr) await muda('qr', { qr: u.qr });
      if (u.connection === 'open') { falhas = 0; await muda('conectado'); }
      if (u.connection === 'close') await caiu(u.lastDisconnect?.error?.output?.statusCode, eu);
    }));
  }
  async function caiu(cod, eu) {
    s = null; log('linha: caiu', cod);
    if (cod === 515) return abre(); // o WhatsApp pede para reabrir logo depois de conectar o aparelho
    if (!creds?.account) { fecha(); limpa(); return muda('desconectado', { erro: 'O código venceu ou a conexão falhou. Toque em Conectar de novo.' }); }
    if (cod === 401 || cod === 411) { fecha(); limpa(); return muda('desconectado', { erro: 'Este aparelho foi desconectado pelo celular.' }); }
    if (cod === 403) { fecha(); return muda('desconectado', { erro: 'O WhatsApp recusou o número. Abra o WhatsApp no celular e veja se há algum aviso.' }); } // nao insiste: insistir piora
    falhas++; await muda('ligando'); await dorme(cod === 440 ? 300e3 : Math.min(300e3, 3000 * 2 ** falhas)); if (eu === vez) return abre().catch(e => { log('linha:', e.message); return caiu(0, vez); });
  }
  const temSessao = () => { try { return !!JSON.parse(fs.readFileSync(path.join(pasta, 'creds.json'))).account; } catch { return fs.existsSync(path.join(pasta, 'creds.json.bak')); } };
  const viva = () => { if (!s || st !== 'conectado') throw new Error('whatsapp desconectado'); return s; };
  return {
    st: () => st, temSessao,
    /* Sem sessao gravada, uma falha ao abrir volta para desconectado, para o botao Conectar aparecer de novo na tela. */
    abre: async () => {
      if (['conectado', 'qr'].includes(st) && s) return; await muda('ligando');
      try { await abre(); } catch (e) { if (temSessao()) throw e; log('linha: nao abriu', String(e.message).slice(0, 200)); fecha(); await muda('desconectado', { erro: 'Não deu certo agora. Toque em Conectar de novo.' }); }
    },
    async sair() { const x = s; if (x && creds?.account) await x.logout().catch(() => {}); fecha(); limpa(); await muda('desconectado'); },
    codigo: async tel => { if (st !== 'qr') throw new Error('sem conexao aberta'); return (await s.requestPairingCode(tel)).replace(/^(.{4})(.{4})$/, '$1-$2'); },
    baixa: async m => b.downloadMediaMessage(m, 'buffer', {}, { logger: mudo, reuploadRequest: viva().updateMediaMessage }),
    telefone: async lid => soTel(await s?.signalRepository.lidMapping.getPNForLID(lid)),
    visto: async chaves => { if (chaves.length) await viva().readMessages(chaves); },
    digitando: (chat, sim) => viva().sendPresenceUpdate(sim ? 'composing' : 'paused', chat),
    /* a recusa do WhatsApp chega logo depois do envio, em separado */
    async enviar(chat, conteudo, id) {
      const x = viva(); let volta; const nao = new Promise(f => { volta = f; }); esperando.set(id, volta);
      try { await x.sendMessage(chat, typeof conteudo === 'string' ? { text: conteudo, linkPreview: null } : conteudo, { messageId: id }); const cod = await Promise.race([nao, dorme(4000)]); if (cod) throw Object.assign(new Error('whatsapp recusou: ' + cod), { cod }); } finally { esperando.delete(id); }
    }
  };
}

/* Envio com ritmo de gente: um de cada vez, com "digitando" e pausa entre um e outro. Se o WhatsApp restringir o numero (463 ou 475), para tudo por 12 horas. */
/* conteudo(anexo): transforma a imagem ou a localizacao no formato do WhatsApp */
function criarEnvio({ linha, conteudo, espera = ms => new Promise(f => setTimeout(f, ms)), acaso = Math.random, agora = Date.now }) {
  const meus = new Set(), lidas = new Map(); let fila = Promise.resolve(), parado = 0;
  /* desde: hora da mensagem da pessoa. A resposta sai de 3 a 5 segundos depois dela; se a IA demorar mais que isso, sai logo. */
  const um = async (chat, texto, anexo, desde) => {
    if (agora() < parado) throw new Error('whatsapp restringiu o numero: envio parado');
    const id = '3EB0' + crypto.randomBytes(9).toString('hex').toUpperCase(); meus.add(id); if (meus.size > 500) meus.delete(meus.values().next().value);
    const l = lidas.get(chat) || []; lidas.delete(chat); await linha.visto(l).catch(() => {}); const manda = anexo ? await conteudo(anexo) : texto;
    if (!anexo) await linha.digitando(chat, true).catch(() => {});
    await espera(anexo ? 800 + acaso() * 700 : Math.max(700, (desde || agora()) + 3000 + acaso() * 2000 - agora())); if (!anexo) await linha.digitando(chat, false).catch(() => {});
    try { await linha.enviar(chat, manda, id); } catch (e) { if (['463', '475'].includes(e.cod)) parado = agora() + RESTRITO; throw e; }
    await espera(1000 + acaso() * 1000); return id;
  };
  return { meu: id => meus.has(id), parado: () => agora() < parado, parar: ate => { parado = Math.max(parado, ate || agora() + RESTRITO); },
    chegou: (chat, chave) => lidas.set(chat, [...(lidas.get(chat) || []), chave].slice(-20)),
    zap: (d, texto, anexo, desde) => { const r = fila.then(() => um(d.chat, texto, anexo, desde)); fila = r.catch(() => {}); return r; } };
}

/* Imagem que a equipe cadastrou na tela, ou a localizacao da academia. */
const criarConteudo = db => async a => {
  if (a.tipo === 'enquete') return { poll: { name: ENQUETE.nome, values: ENQUETE.opcoes, selectableCount: 1 } };
  if (a.tipo === 'local') return a.link ? a.link : { location: { degreesLatitude: a.lat, degreesLongitude: a.lng, name: '3REX Training Club', address: a.endereco || '' } };
  const d = (await db.doc('atendimentoImagens/' + a.id).get()).data(), m = /^data:(image\/jpeg);base64,(.+)$/.exec(d?.img || ''); if (!m) throw new Error('imagem nao encontrada: ' + a.id);
  return { image: Buffer.from(m[2], 'base64'), mimetype: m[1], ...(d.w && d.h ? { width: d.w, height: d.h } : {}), ...(d.mini ? { jpegThumbnail: d.mini } : {}) };
};

/* dep: { db, at, linha, envio, ler(mime, base64), agora(), log } */
function criar({ db, at, linha, envio, vez = null, ler = null, ouve = null, agora = Date.now, espera = ms => new Promise(f => setTimeout(f, ms)), acaso = Math.random, log = console.log }) {
  const est = db.doc('atendimento/estado'); let ultPedido = '';
  const RESTR = 'O WhatsApp restringiu o número. As respostas estão paradas.';
  const eu = vez ? { de: vez.eu } : {};
  const mudou = async (st, { qr = '', erro = '' } = {}) => (!vez || await vez.confere()) && est.set({ ...eu, st, qr, erro: erro || (envio.parado() ? RESTR : ''), em: agora(), ...(['qr', 'ligando'].includes(st) ? {} : { codigo: '' }) }, { merge: true });
  const bater = async () => (!vez || await vez.confere()) && est.set({ ...eu, st: linha.st(), em: agora(), ...(envio.parado() ? { erro: RESTR } : {}) }, { merge: true });
  /* em: hora em que o banco recebeu, para nao depender do relogio de quem clicou. Pedido antigo, de antes de reiniciar, nao vale. */
  async function pedido(p, em) {
    if (!p?.id || p.id === ultPedido || agora() - em > 120e3) return; ultPedido = p.id;
    try {
      if (p.acao === 'desconectar') return await linha.sair();
      if (p.acao === 'conectar') { await est.set({ codigo: '' }, { merge: true }); return await linha.abre(); }
      if (p.acao === 'codigo') {
        const tel = String(p.tel || '').replace(/\D/g, ''); if (!/^55\d{10,11}$/.test(tel)) return await est.set({ erro: 'Confira o número com DDD.' }, { merge: true });
        await est.set({ codigo: await linha.codigo(tel), erro: '' }, { merge: true });
      }
    } catch (e) { log('zap: pedido', p.acao, e.message); await est.set({ erro: 'Não deu certo agora. Tente de novo em 1 minuto.', em: agora() }, { merge: true }); }
  }
  async function mensagem(m) {
    const k = m?.key, chat = chatDe(k);
    let t = textoDe(m?.message), audio = false; const quando = Number(m?.messageTimestamp || 0) * 1000;
    if (!chat || !t || !k.id || agora() - quando > VELHA || (k.fromMe && envio.meu(k.id))) return null;
    if ((await at.config()).ligado !== true) return null;
    const tel = soTel(chat) || soTel(k.remoteJidAlt) || await linha.telefone(chat).catch(() => '');
    const conv = tel || chat.replace('@', '_'), som = somDe(m.message);
    if (som && ouve && Number(som.seconds || 0) <= 180 && await at.podeOuvir(conv)) try { const f = await ouve(await linha.baixa(m)); if (f) { t = txt(f, 2000); audio = true; } } catch (e) { log('audio:', String(e.message).slice(0, 200)); }
    const x = { conv, chat, tel, id: k.id, txt: t, ...(audio ? { audio } : {}), ...(m.voto ? { voto: true } : {}), nome: k.fromMe ? '' : txt(m.pushName, 80), de: k.fromMe ? 'equipe' : 'cliente' };
    if (!k.fromMe) envio.chegou(chat, k);
    const responde = await at.guardar(x); if (k.fromMe) await at.aprender(x).catch(e => log('aprender:', String(e.message).slice(0, 200)));
    return responde ? x : null;
  }
  const responde = (conv, id, q = '') => at.responder(conv, id).then(z => log('atendimento' + q + ':', z), e => log('atendimento erro:', e.status || '', String(e.message).slice(0, 200)));
  const chega = async m => { const x = await mensagem(m); if (x) responde(x.conv, x.id); return x; };
  /* Depois de reiniciar, retoma quem escreveu ha pouco e ficou sem resposta. */
  async function retomar() {
    for (const c of (await db.collection('conversas').where('ult', '>', agora() - VELHA).get()).docs) {
      const d = c.data(), m = (d.msgs || []).at(-1); if (m?.de === 'cliente' && d.resp !== m.id) responde(c.id, m.id, ' retomado');
    }
  }
  async function testar(ref, x, em) {
    if (x.r || x.erro || agora() - em > 120e3) return;
    const t0 = agora(); // de 3 a 5 segundos, contando o tempo da IA: na tela, o mesmo ritmo do WhatsApp
    try { const r = await at.teste(x); await espera(Math.max(0, 3000 + acaso() * 2000 - (agora() - t0))); await ref.set({ r }, { merge: true }); } catch (e) { log('teste:', e.status || '', String(e.message).slice(0, 200)); await ref.set({ erro: e.publico ? e.message : 'A IA não respondeu agora. Tente de novo.' }, { merge: true }); }
  }
  /* Imagem nova na tela: a IA escreve o que ela mostra, e a equipe confere. */
  const lendo = new Set();
  async function lerFoto(id, x) {
    if (x?.ler !== true || lendo.has(id)) return; lendo.add(id); const ref = db.doc('atendimentoFotos/' + id), falha = 'Não consegui ler esta imagem. Escreva abaixo o que ela mostra.';
    try {
      const m = /^data:(image\/jpeg);base64,(.+)$/.exec((await db.doc('atendimentoImagens/' + id).get()).data()?.img || ''), r = m && ler ? await ler(m[1], m[2]) : null;
      if ((await ref.get()).data()?.ler === true) await ref.set(r ? { ler: false, erro: '', texto: r.texto, nome: x.nome || r.nome } : { ler: false, erro: falha }, { merge: true });
    } catch (e) { log('imagem:', e.status || '', String(e.message).slice(0, 200)); await ref.set({ ler: false, erro: falha }, { merge: true }); } finally { lendo.delete(id); }
  }
  /* Conversas com algo pendente: uma de cada vez por conversa. */
  const vigiando = new Set();
  async function vigiar(docs) {
    const ids = docs.filter(c => at.venceu(c.d)).map(c => c.id); // so le o banco quando ha o que fazer
    if (linha.st() !== 'conectado' || envio.parado()) return;
    await Promise.all(ids.filter(c => !vigiando.has(c)).map(async c => { vigiando.add(c); try { const r = await at.vigiar(c); if (r) log('atendimento reassumiu:', r); } catch (e) { log('atendimento reassumir:', String(e.message).slice(0, 200)); } finally { vigiando.delete(c); } }));
  }
  return { mudou, bater, pedido, mensagem, chega, retomar, testar, lerFoto, vigiar };
}
/* Conversas marcadas como "Precisa de voce", para o aplicativo do celular avisar. em: a hora em que a Duda chamou a equipe; se a equipe ja tinha assumido, a ultima mensagem da pessoa. O texto dela nao vai junto. */
const esperando = docs => docs.map(c => { const d = c.data(); return { id: c.id, nome: txt(d.nome, 80), tel: /^\d{10,15}$/.test(d.tel || '') ? d.tel : '', motivo: !d.motivo || JA_ASSUMIDA.test(d.motivo) ? 'Mandou mensagem e espera a equipe' : txt(d.motivo, 160), em: (!d.humano && !JA_ASSUMIDA.test(d.motivo || '') && d.chamou) || (d.msgs || []).findLast(m => m.de === 'cliente')?.em || d.ult || 0 }; }).sort((a, b) => b.em - a.em).slice(0, 30);
const gravaJson = (arq, x) => { fs.writeFileSync(arq + '.novo', JSON.stringify(x)); fs.renameSync(arq + '.novo', arq); };
module.exports = { criar, criarLinha, criarEnvio, criarConteudo, chatDe, textoDe, votoDe, esperando };

/* Diario em arquivo, com no maximo 2 MB, sem o conteudo das conversas. */
function diario(arq) {
  const util = require('node:util'), grava = (...a) => { try { if (fs.existsSync(arq) && fs.statSync(arq).size > 1e6) fs.renameSync(arq, arq + '.antigo'); fs.appendFileSync(arq, new Date().toISOString() + ' ' + util.format(...a) + '\r\n'); } catch { /* disco cheio nao derruba o atendimento */ } };
  console.log = console.error = console.warn = console.info = grava;
}
async function principal() {
  const { ANTHROPIC_API_KEY, GEMINI_API_KEY, IA_MODELO, ZAP_PASTA, ZAP_DIARIO, DUDA_APARELHO, DUDA_ESTADO } = process.env; let { INFINITE_TAG } = process.env;
  if (ZAP_DIARIO) diario(ZAP_DIARIO); const reg = DUDA_ESTADO ? require('./ensaio').criarRegistro({ arq: DUDA_ESTADO }) : null; // no celular, a tela do aplicativo le este arquivo
  const cai = e => { console.error('parou:', e?.stack || e); try { reg?.bate({ modo: 'valer', st: 'erro', erro: /PERMISSION_DENIED/.test(e?.message) ? 'Falta liberar o acesso no Google.' : String(e?.message || e).slice(0, 160) }); } catch { /* disco cheio */ } process.exit(1); }; process.on('uncaughtException', cai); process.on('unhandledRejection', cai); // o Windows (ou o aplicativo do celular) liga de novo
  if (!(GEMINI_API_KEY || ANTHROPIC_API_KEY) || !ZAP_PASTA) throw new Error('faltam chaves');
  // so um por computador: dois ao mesmo tempo estragam a sessao do WhatsApp
  await new Promise((ok, ruim) => require('node:net').createServer().once('error', ruim).listen(47831, '127.0.0.1', ok));
  const { initializeApp } = require('firebase-admin/app'), { getFirestore } = require('firebase-admin/firestore'), b = await import('@whiskeysockets/baileys');
  initializeApp({ projectId: 'rex-fit-10f0d' }); const db = getFirestore();
  const vez = require('./vez').criarVez({ db, eu: DUDA_APARELHO || undefined, sair: () => cai(new Error('outro aparelho assumiu o atendimento')), ao: () => reg?.bate({ modo: 'valer', st: 'espera', erro: '' }) });
  await vez.aguarda();
  if (DUDA_APARELHO && !INFINITE_TAG) { const t = (await db.doc('atendimento/aparelho').get()).data()?.tag; if (/^[A-Za-z0-9._-]{2,60}$/.test(t || '')) INFINITE_TAG = t; }
  const pg = require('./pagamento'), atd = require('./atendimento');
  const matricula = INFINITE_TAG ? require('./matricula').criar({ db, api: pg.criarApi(INFINITE_TAG), aviso: 'https://southamerica-east1-rex-fit-10f0d.cloudfunctions.net/pagamento?a=aviso' }) : null;
  let z; const linha = criarLinha({ b, pasta: ZAP_PASTA, ao: { muda: (...a) => Promise.race([z.mudou(...a).catch(e => console.error('estado:', e.message)), new Promise(f => setTimeout(f, 5000))]), /* sem internet o banco nao responde, e isso nao pode impedir de tentar reconectar */ chega: m => z.chega(m), restrito: ate => { envio.parar(ate); return z.bater(); } } }), envio = criarEnvio({ linha, conteudo: criarConteudo(db) });
  const ouvido = require('./ouvido').criarOuvido({ pasta: path.join(path.dirname(ZAP_PASTA), 'ouvido') }); // o instalador deixa o modelo de audio ali
  const ia = GEMINI_API_KEY ? require('./gemini').criarGemini({ chave: GEMINI_API_KEY, modelo: IA_MODELO }) : atd.criarIA(new (require('@anthropic-ai/sdk'))({ timeout: 60000, maxRetries: 2 }), IA_MODELO || undefined);
  const at = atd.criar({ db, matricula, zap: envio.zap, ia }); z = criar({ db, at, linha, envio, vez, ler: ia.ler, ouve: ouvido.pronto() ? ouvido.ouve : null });
  await z.mudou('desconectado'); console.log('atendimento no ar'); console.log('audio:', ouvido.pronto() ? 'pronto' : 'sem o modelo');
  db.doc('atendimento/pedido').onSnapshot(s => { if (s.exists) z.pedido(s.data(), s.updateTime.toMillis()); }, cai);
  db.collection('atendimentoTeste').onSnapshot(q => q.docChanges().forEach(c => { if (c.type === 'added') z.testar(c.doc.ref, c.doc.data(), c.doc.createTime.toMillis()); }), cai);
  db.collection('atendimentoFotos').onSnapshot(q => q.docChanges().forEach(c => { if (c.type !== 'removed') z.lerFoto(c.doc.id, c.doc.data()); }), cai);
  let pendentes = []; db.collection('conversas').where('vigia', '==', true).onSnapshot(q => { pendentes = q.docs.map(c => ({ id: c.id, d: c.data() })); z.vigiar(pendentes); }, cai); setInterval(() => z.vigiar(pendentes), 15000); // devolvida na tela, ou ninguem da equipe respondeu
  setInterval(() => z.bater().catch(e => console.error('estado:', e.message)), 60000);
  if (reg) { const conta = () => { const st = linha.st(); reg.bate({ modo: 'valer', st, erro: '', audio: ouvido.pronto(), matricula: !!matricula, ...(st === 'conectado' ? { conectou: true } : {}) }); }; conta(); setInterval(conta, 15000); }
  if (reg) db.collection('conversas').where('espera', '==', true).onSnapshot(q => { try { gravaJson(path.join(path.dirname(DUDA_ESTADO), 'esperando.json'), esperando(q.docs)); } catch (e) { console.error('aviso:', e.message); } }, cai); // o aplicativo avisa no celular
  if (linha.temSessao()) await linha.abre().catch(cai);
  // quem pagou ou escreveu enquanto o computador estava desligado: so depois que o WhatsApp voltar
  let ouvindo = false; setInterval(() => {
    if (ouvindo || linha.st() !== 'conectado') return; ouvindo = true; z.retomar().catch(e => console.error('retomar:', e.message));
    db.collection('pagamentos').where('avisado', '==', false).where('st', '==', 'pago').onSnapshot(q => q.docChanges().forEach(c => { if (c.type === 'added') at.boasVindas(c.doc.id).then(r => console.log('boas-vindas:', r), e => console.error('boas-vindas:', e.message)); }), cai);
  }, 2000);
}
if (require.main === module) principal(); // um erro na partida cai no unhandledRejection, que registra e sai
