'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), os = require('node:os'), path = require('node:path'), { EventEmitter } = require('node:events');
const { criar, criarLinha, criarEnvio, criarConteudo, chatDe, textoDe, votoDe, esperando } = require('./zap');
const AGORA = Date.parse('2026-12-25T14:00:00-03:00'), T = '5527999990000', J = T + '@s.whatsapp.net';
const msg = (key = {}, x = {}) => ({ key: { remoteJid: J, id: 'ABC', fromMe: false, ...key }, messageTimestamp: AGORA / 1000, pushName: 'Joana', message: { conversation: 'oi' }, ...x });
function monta({ ligado = true } = {}) {
  const x = { est: {}, cham: [], g: [], r: [], lidas: [], st: 'desconectado' }, c = (n, r) => async (...a) => { x.cham.push([n, ...a]); if (x.falha) throw new Error('fora'); return r; };
  const linha = { st: () => x.st, abre: c('abre'), sair: c('sair'), codigo: c('codigo', 'ABCD-1234'), telefone: async l => l.startsWith('77') ? T : '' };
  const at = { aprender: async () => false, config: async () => ({ ligado }), guardar: async m => (x.g.push(m), m.de === 'cliente'), responder: async (...a) => (x.r.push(a), 'respondida'), teste: async b => { if (b.ruim) throw Object.assign(new Error('Escreva uma mensagem.'), { publico: true }); if (b.cai) throw new Error('chave secreta'); return { resposta: 'oi' }; } };
  const envio = { meu: id => id === 'MEU', parado: () => !!x.parado, chegou: (...a) => x.lidas.push(a) };
  const docs = [['a', { msgs: [{ id: '1', de: 'cliente' }] }], ['b', { msgs: [{ id: '2', de: 'ia' }] }], ['c', { resp: '3', msgs: [{ id: '3', de: 'cliente' }] }]].map(([id, d]) => ({ id, data: () => d }));
  x.z = criar({ db: { doc: () => ({ set: async v => Object.assign(x.est, v) }), collection: () => ({ where: () => ({ get: async () => ({ docs }) }) }) }, at, linha, envio, agora: () => AGORA, acaso: () => 0.5, espera: async ms => { x.esperou = ms; }, log() {} }); return x;
}
test('so conversas individuais; grupos, status e canais ficam de fora; texto e midias', () => {
  assert.equal(chatDe({ remoteJid: J }), J); assert.equal(chatDe({ remoteJid: T + ':12@s.whatsapp.net' }), J); assert.equal(chatDe({ remoteJid: '123@lid' }), '123@lid');
  for (const remoteJid of ['120363@g.us', 'status@broadcast', '1@newsletter', '0@s.whatsapp.net', '1@bot', '', null]) assert.equal(chatDe({ remoteJid }), ''); assert.equal(chatDe(undefined), '');
  assert.equal(textoDe({ extendedTextMessage: { text: 'oi' } }), 'oi'); assert.equal(textoDe({ ephemeralMessage: { message: { conversation: 'some' } } }), 'some'); assert.equal(textoDe({ audioMessage: {} }), '[enviou um áudio]'); assert.equal(textoDe({ imageMessage: { caption: 'olha' } }), '[enviou uma imagem] olha');
  for (const c of [{ reactionMessage: { text: 'x' } }, { protocolMessage: {} }, {}, null, undefined]) assert.equal(textoDe(c), '');
});
test('mensagem do cliente, da equipe, da propria IA, antiga e com numero oculto', async () => {
  const x = monta(), m = await x.z.chega(msg()); assert.deepEqual(m, { conv: T, chat: J, tel: T, id: 'ABC', txt: 'oi', nome: 'Joana', de: 'cliente' }); assert.deepEqual(x.r, [[T, 'ABC']]); assert.equal(x.lidas.length, 1);
  assert.equal(await x.z.mensagem(msg({ fromMe: true, id: 'E' })), null); assert.equal(x.g.at(-1).de, 'equipe'); assert.equal(x.g.at(-1).nome, '');
  const n = x.g.length; for (const p of [msg({ fromMe: true, id: 'MEU' }), msg({}, { messageTimestamp: AGORA / 1000 - 3600 }), msg({}, { message: null }), msg({ remoteJid: '1@g.us' })]) assert.equal(await x.z.mensagem(p), null); assert.equal(x.g.length, n);
  assert.deepEqual([(await x.z.mensagem(msg({ remoteJid: '771@lid' }))).conv, x.g.at(-1).chat], [T, '771@lid']); const o = await x.z.mensagem(msg({ remoteJid: '881@lid' })); assert.deepEqual([o.conv, o.tel], ['881_lid', '']);
  assert.equal((await x.z.mensagem(msg({ remoteJid: '991@lid', remoteJidAlt: '5527988887777@s.whatsapp.net' }))).tel, '5527988887777');
  const d = monta({ ligado: false }); assert.equal(await d.z.chega(msg()), null); assert.equal(d.g.length, 0);
});
test('pedidos da tela: conectar, codigo, desconectar; antigo ou repetido nao vale', async () => {
  const x = monta(); await x.z.pedido({ id: 'a', acao: 'conectar' }, AGORA - 200e3); assert.equal(x.cham.length, 0); await x.z.pedido({ id: 'a', acao: 'conectar' }, AGORA); await x.z.pedido({ id: 'a', acao: 'conectar' }, AGORA); assert.deepEqual(x.cham, [['abre']]);
  await x.z.pedido({ id: 'c', acao: 'codigo', tel: '12' }, AGORA); assert.match(x.est.erro, /DDD/); await x.z.pedido({ id: 'd', acao: 'codigo', tel: T }, AGORA); assert.deepEqual([x.est.codigo, x.est.erro], ['ABCD-1234', '']);
  await x.z.mudou('qr', { qr: 'Q' }); assert.deepEqual([x.est.st, x.est.qr, x.est.codigo], ['qr', 'Q', 'ABCD-1234']); await x.z.mudou('conectado'); assert.deepEqual([x.est.st, x.est.qr, x.est.codigo, x.est.em], ['conectado', '', '', AGORA]);
  await x.z.pedido({ id: 'e', acao: 'desconectar' }, AGORA); assert.deepEqual(x.cham.at(-1), ['sair']); x.falha = 1; await x.z.pedido({ id: 'f', acao: 'conectar' }, AGORA); assert.match(x.est.erro, /Tente de novo/); x.parado = 1; await x.z.bater(); assert.match(x.est.erro, /restringiu/);
});
test('retoma so quem ficou sem resposta', async () => { const x = monta(); await x.z.retomar(); assert.deepEqual(x.r, [['a', '1']]); });
test('conversa de teste devolve a resposta sem mostrar erro interno', async () => {
  const x = monta(), vai = async (b, em = AGORA) => { let r = null; await x.z.testar({ set: async v => { r = v; } }, b, em); return r; };
  assert.deepEqual(await vai({}), { r: { resposta: 'oi' } }); assert.equal(x.esperou, 4000); assert.match((await vai({ ruim: 1 })).erro, /Escreva/); assert.doesNotMatch((await vai({ cai: 1 })).erro, /secreta/); assert.equal(await vai({}, AGORA - 200e3), null); assert.equal(await vai({ r: {} }), null);
});
test('envio: um por vez, com digitando e pausa; restricao do WhatsApp para tudo', async () => {
  const l = []; let t = AGORA, cod = ''; const n = k => async (c, x) => { l.push([k, c, x]); }, linha = { visto: n('visto'), digitando: n('dig'), enviar: async (c, x, id) => { if (cod) throw Object.assign(new Error('recusou'), { cod }); l.push(['env', c, x, id]); } };
  const e = criarEnvio({ linha, espera: async ms => { l.push(['espera', ms]); }, acaso: () => 0, agora: () => t }); e.chegou('A', { id: 'k1' }); e.chegou('A', { id: 'k2' }); const [a] = await Promise.all([e.zap({ chat: 'A' }, 'oi'), e.zap({ chat: 'B' }, 'x'.repeat(900))]);
  assert.deepEqual(l.map(x => x[0]), Array(2).fill(['visto', 'dig', 'espera', 'dig', 'env', 'espera']).flat()); assert.deepEqual(l[0][1].map(k => k.id), ['k1', 'k2']); assert.deepEqual(l[6][1], []); assert.equal(l[2][1], 3000); assert.equal(l[8][1], 3000); assert(e.meu(a)); assert(!e.meu('Z'));
  l.length = 0; await e.zap({ chat: 'A' }, 'oi', null, t - 2500); await e.zap({ chat: 'A' }, 'oi', null, t - 60e3); assert.deepEqual(l.filter(x => x[0] === 'espera').map(x => x[1]), [700, 1000, 700, 1000]); await e.zap({ chat: 'A' }, 'oi', null, t - 1000); assert.equal(l.filter(x => x[0] === 'espera')[4][1], 2000); // desconta o que a IA ja demorou
  cod = '500'; await assert.rejects(e.zap({ chat: 'A' }, 'oi')); assert(!e.parado()); cod = '463'; await assert.rejects(e.zap({ chat: 'A' }, 'oi')); assert(e.parado()); cod = ''; await assert.rejects(e.zap({ chat: 'A' }, 'oi'), /parado/); t += 13 * 3600e3; assert(await e.zap({ chat: 'A' }, 'oi')); e.parar(t + 5); assert(e.parado());
});
test('linha: QR, conectar, queda, recusa e aparelho removido', async t => {
  const raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'zap-')), pasta = path.join(raiz, 's'); t.after(() => fs.rmSync(raiz, { recursive: true, force: true }));
  const ss = [], est = [], rest = [], creds = {}, esperas = [], tique = () => new Promise(f => setTimeout(f, 15));
  const b = { Browsers: { windows: n => ['Windows', n, '10'] }, makeCacheableSignalKeyStore: k => k, fetchLatestWaWebVersion: async () => ({ version: [1, 2, 3] }), useMultiFileAuthState: async p => { fs.mkdirSync(p, { recursive: true }); return { state: { creds, keys: {} }, saveCreds: async () => fs.writeFileSync(path.join(p, 'creds.json'), JSON.stringify(creds)) }; },
    makeWASocket: c => { const s = { c, ev: new EventEmitter(), end() {}, logout: async () => { s.saiu = 1; }, requestPairingCode: async () => 'ABCDEFGH', sendMessage: async (j, m, o) => { s.env = [j, m, o]; if (m.text === 'ruim') setTimeout(() => s.ev.emit('messages.update', [{ key: { id: o.messageId }, update: { status: 0, messageStubParameters: ['463'] } }]), 2); }, readMessages: async () => {}, sendPresenceUpdate: async () => {} }; ss.push(s); return s; } };
  const L = criarLinha({ b, pasta, ao: { muda: async (s, x) => { est.push([s, x.erro || x.qr || '']); }, chega: async () => {}, restrito: a => rest.push(a) }, dorme: async ms => { esperas.push(ms); await new Promise(f => setTimeout(f, 8)); }, log() {} });
  const evento = async u => { ss.at(-1).ev.emit('connection.update', u); await tique(); }, cai = c => evento({ connection: 'close', lastDisconnect: { error: { output: { statusCode: c } } } });
  assert.equal(L.temSessao(), false); await assert.rejects(L.codigo(T), /sem conexao/); await L.abre(); await evento({ qr: 'Q1' }); assert.deepEqual(est.at(-1), ['qr', 'Q1']); assert.equal(await L.codigo(T), 'ABCD-EFGH'); assert.equal(ss[0].c.markOnlineOnConnect, false);
  await cai(408); assert.equal(est.at(-1)[0], 'desconectado'); assert(!fs.existsSync(pasta)); assert.equal(ss.length, 1);
  await L.abre(); creds.account = {}; ss.at(-1).ev.emit('creds.update'); await tique(); assert(L.temSessao()); await cai(515); assert.equal(ss.length, 3); await evento({ connection: 'open' }); assert.equal(L.st(), 'conectado');
  await L.enviar(J, 'oi', 'ID1'); assert.deepEqual(ss[2].env, [J, { text: 'oi', linkPreview: null }, { messageId: 'ID1' }]); await assert.rejects(L.enviar(J, 'ruim', 'ID2'), e => e.cod === '463'); await evento({ reachoutTimeLock: { isActive: true, timeEnforcementEnds: new Date(5) } }); assert.deepEqual(rest, [5]);
  esperas.length = 0; await cai(428); await tique(); assert.equal(ss.length, 4); assert.deepEqual(esperas, [6000]); await assert.rejects(L.enviar(J, 'oi', 'x'), /desconectado/); ss[2].ev.emit('connection.update', { connection: 'open' }); await tique(); assert.equal(L.st(), 'ligando');
  await cai(403); await tique(); assert.equal(ss.length, 4); assert.match(est.at(-1)[1], /recusou/); assert(L.temSessao()); await L.abre(); await evento({ connection: 'open' }); await cai(401); assert.match(est.at(-1)[1], /desconectado pelo celular/); assert(!fs.existsSync(pasta));
  await L.abre(); await evento({ connection: 'open' }); await L.sair(); assert(ss.at(-1).saiu); assert.equal(L.st(), 'desconectado');
  // falha ao abrir logo depois de desconectar: nao fica preso em ligando, e o Conectar seguinte funciona
  const abreAuth = b.useMultiFileAuthState; b.useMultiFileAuthState = async () => { throw new Error('EPERM'); }; await L.abre(); assert.deepEqual([est.at(-2)[0], est.at(-1)[0]], ['ligando', 'desconectado']); assert.match(est.at(-1)[1], /Conectar de novo/);
  b.useMultiFileAuthState = abreAuth; await L.abre(); await evento({ qr: 'Q2' }); assert.equal(L.st(), 'qr');
});
test('imagem e localizacao no formato do WhatsApp; leitura da imagem nova', async () => {
  const D = { 'atendimentoImagens/f': { img: 'data:image/jpeg;base64,QUJD', w: 10, h: 20, mini: 'QQ==' }, 'atendimentoFotos/f': { nome: '', ler: true } }, db = { doc: p => ({ get: async () => ({ data: () => D[p] }), set: async v => { D[p] = { ...D[p], ...v }; } }) }, c = criarConteudo(db);
  assert.deepEqual(await c({ tipo: 'foto', id: 'f' }), { image: Buffer.from('ABC'), mimetype: 'image/jpeg', width: 10, height: 20, jpegThumbnail: 'QQ==' }); await assert.rejects(c({ tipo: 'foto', id: 'x' })); assert.equal((await c({ tipo: 'local', lat: -20.1, lng: -40.2 })).location.degreesLatitude, -20.1); assert.equal(await c({ tipo: 'local', link: 'https://m' }), 'https://m');
  const env = [], e = criarEnvio({ conteudo: c, espera: async () => {}, linha: { visto: async () => {}, digitando: async () => { env.push('dig'); }, enviar: async (h, x) => { env.push(x); } } }); await e.zap({ chat: 'A' }, '', { tipo: 'foto', id: 'f' }); assert.equal(env.length, 1); assert(env[0].image);
  const n = [], z = ler => criar({ db, at: {}, linha: {}, envio: {}, ler, log() {} }); await z(async (...a) => { n.push(a); return { nome: 'Planos', texto: 'Lite' }; }).lerFoto('f', D['atendimentoFotos/f']); assert.deepEqual(n, [['image/jpeg', 'QUJD']]); assert.deepEqual(D['atendimentoFotos/f'], { nome: 'Planos', ler: false, erro: '', texto: 'Lite' });
  D['atendimentoFotos/f'].ler = true; await z(async () => { throw new Error('x'); }).lerFoto('f', D['atendimentoFotos/f']); assert.match(D['atendimentoFotos/f'].erro, /Escreva/); assert.equal(D['atendimentoFotos/f'].ler, false);
});
test('audio vira texto; sem entender, longo demais ou contato protegido fica como estava', async () => {
  let pode = true, volta = 'Quanto custa o plano?'; const g = [], ouvidos = [], z = criar({ db: { doc: () => ({}) }, linha: { telefone: async () => '', baixa: async m => { ouvidos.push(m.key.id); return Buffer.from('x'); } }, envio: { meu: () => false, chegou() {} }, ouve: async () => { if (volta === 'erro') throw new Error('x'); return volta; }, agora: () => AGORA, log() {},
    at: { config: async () => ({ ligado: true }), podeOuvir: async () => pode, guardar: async m => (g.push(m), true) } }), vai = async (s = 5) => { await z.mensagem(msg({}, { message: { audioMessage: { seconds: s } } })); const m = g.at(-1); return [m.txt, m.audio]; };
  assert.deepEqual(await vai(), ['Quanto custa o plano?', true]); assert.deepEqual(await vai(400), ['[enviou um áudio]', undefined]); volta = ''; assert.deepEqual(await vai(), ['[enviou um áudio]', undefined]); volta = 'erro'; assert.deepEqual(await vai(), ['[enviou um áudio]', undefined]); const n = ouvidos.length; pode = false; await vai(); assert.equal(ouvidos.length, n);
});
test('toque na enquete da idade vira mensagem da pessoa', async () => {
  const h = o => require('node:crypto').createHash('sha256').update(o).digest(), u = (o, k = {}) => ({ pollUpdateMessageKey: { remoteJid: J, id: 'V1', fromMe: false, ...k }, vote: { selectedOptions: o.map(h) }, senderTimestampMs: AGORA });
  assert.equal(votoDe(u(['Sou menor de 18 anos'])).message.conversation, 'Sou menor de 18 anos'); for (const x of [u([]), u(['outra']), u(['Tenho 18 anos ou mais'], { fromMe: true })]) assert.equal(votoDe(x), null);
  const g = [], z = criar({ db: { doc: () => ({}) }, linha: { telefone: async () => '' }, envio: { meu: () => false, chegou() {} }, agora: () => AGORA, log() {}, at: { config: async () => ({ ligado: true }), guardar: async m => (g.push(m), true) } });
  await z.mensagem(votoDe(u(['Tenho 18 anos ou mais']))); assert.deepEqual([g[0].txt, g[0].voto, g[0].de, g[0].conv], ['Tenho 18 anos ou mais', true, 'cliente', T]);
  assert.deepEqual((await criarConteudo({})({ tipo: 'enquete' })).poll.values, ['Tenho 18 anos ou mais', 'Sou menor de 18 anos']);
});
test('conversas que precisam da equipe, para o aviso no celular', () => {
  const c = (id, d) => ({ id, data: () => d }), l = esperando([
    c('a', { nome: 'Ana', tel: T, motivo: 'Quer falar com uma pessoa', msgs: [{ de: 'cliente', txt: 'segredo', em: 5 }, { de: 'ia', txt: 'ja aviso', em: 9 }], ult: 9 }),
    c('b', { nome: '', tel: 'x', motivo: 'A equipe respondeu pelo celular', msgs: [{ de: 'cliente', txt: 'oi', em: 7 }], ult: 7 })]);
  assert.deepEqual(l, [{ id: 'b', nome: '', tel: '', motivo: 'Mandou mensagem e espera a equipe', em: 7 }, { id: 'a', nome: 'Ana', tel: T, motivo: 'Quer falar com uma pessoa', em: 5 }]); assert.doesNotMatch(JSON.stringify(l), /segredo/);
  assert.equal(esperando([c('d', { motivo: 'Quer cancelar', chamou: 3, msgs: [{ de: 'cliente', txt: 'oi', em: 8 }] })])[0].em, 3); // a Duda respondeu outra coisa depois: nao toca de novo
  assert.equal(esperando(Array.from({ length: 40 }, (_, i) => c('c' + i, {}))).length, 30);
});
test('reassumir: so conectado, so o que venceu, uma vez por conversa', async () => {
  const x = monta(), v = []; let solta; x.z = criar({ db: { doc: () => ({}) }, linha: { st: () => x.st }, envio: { parado: () => !!x.parado }, agora: () => AGORA, espera: async () => {}, log() {}, at: { venceu: d => d.v, vigiar: c => (v.push(c), new Promise(f => { solta = f; })) } });
  const l = [{ id: 'a', d: { v: true } }, { id: 'b', d: { v: false } }]; await x.z.vigiar(l); assert.deepEqual(v, []);
  x.st = 'conectado'; const p = x.z.vigiar(l); await x.z.vigiar(l); assert.deepEqual(v, ['a']); solta('respondida'); await p;
  x.parado = true; await x.z.vigiar(l); assert.deepEqual(v, ['a']);
});
