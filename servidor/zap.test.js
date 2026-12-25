'use strict';
const test = require('node:test'), assert = require('node:assert'), crypto = require('crypto'), http = require('node:http');
const { criar, criarWaha, criarEnvio, chatDe, textoDe } = require('./zap');
const AGORA = Date.parse('2026-12-25T14:00:00-03:00'), SEG = 'segredo', T = '5527999990000';
const msg = (x = {}) => ({ id: `false_${T}@c.us_ABC`, timestamp: AGORA / 1000, fromMe: false, source: 'app', body: 'oi', hasMedia: false, _data: { Info: { PushName: 'Joana' } }, ...x });
function monta({ sessao = null, ligado = true } = {}) {
  const x = { est: {}, cham: [], g: [], r: [], sessao }, c = n => async (...a) => { x.cham.push([n, ...a]); };
  const waha = { sessao: async () => x.sessao, criar: c('criar'), iniciar: c('iniciar'), reiniciar: c('reiniciar'), sair: c('sair'), qr: async () => 'QR1', codigo: async t => (x.cham.push(['codigo', t]), 'ABCD-1234'), telefone: async l => l.startsWith('77') ? T : '' };
  const at = { config: async () => ({ ligado }), guardar: async m => (x.g.push(m), m.de === 'cliente'), responder: async (...a) => (x.r.push(a), 'respondida'), teste: async b => { if (b.ruim) throw Object.assign(new Error('Escreva uma mensagem.'), { publico: true }); if (b.cai) throw new Error('chave secreta'); return { resposta: 'oi' }; } };
  const envio = { meu: id => id.endsWith('MEU'), parado: () => !!x.parado };
  x.z = criar({ db: { doc: () => ({ set: async v => Object.assign(x.est, v) }) }, at, waha, envio, segredo: SEG, aviso: 'http://eu/', agora: () => AGORA, log() {} }); return x;
}
test('so conversas individuais; grupos, status e canais ficam de fora', () => {
  assert.equal(chatDe(msg()), T + '@c.us'); assert.equal(chatDe({ id: `true_${T}@s.whatsapp.net_X` }), T + '@c.us'); assert.equal(chatDe({ id: 'false_123@lid_X' }), '123@lid');
  for (const id of ['false_120363@g.us_X_5527@c.us', 'false_status@broadcast_X', 'false_1@newsletter_X', '', null]) assert.equal(chatDe({ id }), '');
  assert.equal(textoDe({ body: '', hasMedia: true, media: { mimetype: 'audio/ogg' } }), '[enviou um áudio]'); assert.equal(textoDe({ body: 'olha', hasMedia: true, media: null, _data: { Message: { imageMessage: {} } } }), '[enviou uma imagem] olha'); assert.equal(textoDe({ body: 'oi' }), 'oi'); assert.equal(textoDe({ body: '', _data: { Message: { reactionMessage: {} } } }), '');
});
test('mensagem do cliente, da equipe, da propria IA, antiga e com numero oculto', async () => {
  const x = monta(), m = await x.z.mensagem(msg()); assert.deepEqual(m, { conv: T, chat: T + '@c.us', tel: T, id: 'ABC', txt: 'oi', nome: 'Joana', de: 'cliente' });
  assert.equal(await x.z.mensagem(msg({ fromMe: true, id: `true_${T}@c.us_E` })), null); assert.equal(x.g.at(-1).de, 'equipe'); assert.equal(x.g.at(-1).nome, '');
  const n = x.g.length; for (const p of [{ fromMe: true, source: 'api' }, { fromMe: true, id: `true_${T}@c.us_MEU` }, { timestamp: AGORA / 1000 - 3600 }, { body: '' }]) assert.equal(await x.z.mensagem(msg(p)), null); assert.equal(x.g.length, n);
  assert.deepEqual([(await x.z.mensagem(msg({ id: 'false_771@lid_A' }))).conv, x.g.at(-1).chat], [T, '771@lid']); const o = await x.z.mensagem(msg({ id: 'false_881@lid_A' })); assert.deepEqual([o.conv, o.tel], ['881_lid', '']);
  assert.equal((await x.z.mensagem(msg({ id: 'false_991@lid_A', _data: { Info: { SenderAlt: '5527988887777:3@s.whatsapp.net' } } }))).tel, '5527988887777');
  const d = monta({ ligado: false }); assert.equal(await d.z.mensagem(msg()), null); assert.equal(d.g.length, 0);
});
test('aviso sem assinatura certa e recusado', async t => {
  const x = monta(), s = http.createServer(x.z.rota); await new Promise(f => s.listen(0, f)); t.after(() => s.close());
  const vai = (b, k = SEG) => { const c = JSON.stringify(b); return fetch('http://127.0.0.1:' + s.address().port, { method: 'POST', body: c, headers: { 'X-Webhook-Hmac': crypto.createHmac('sha512', k).update(c).digest('hex') } }).then(r => r.status); };
  const b = { event: 'message.any', payload: msg() }; assert.equal(await vai(b, 'errado'), 403); assert.equal(x.g.length, 0); assert.equal(await vai(b), 200); assert.deepEqual(x.r, [[T, 'ABC']]);
  assert.equal(await vai({ event: 'session.status', payload: { status: 'SCAN_QR_CODE' } }), 200); assert.deepEqual([x.est.st, x.est.qr, x.est.em], ['qr', 'QR1', AGORA]); await vai({ event: 'session.status', payload: { status: 'WORKING' } }); assert.deepEqual([x.est.st, x.est.qr], ['conectado', '']);
});
test('pedidos da tela: conectar, codigo, desconectar; antigo ou repetido nao vale', async () => {
  const x = monta(); await x.z.pedido({ id: 'a', acao: 'conectar' }, AGORA - 200e3); assert.equal(x.cham.length, 0); await x.z.pedido({ id: 'a', acao: 'conectar' }, AGORA); await x.z.pedido({ id: 'a', acao: 'conectar' }, AGORA);
  assert.deepEqual(x.cham.map(c => c[0]), ['criar', 'iniciar']); const c = x.cham[0][1]; assert.deepEqual(c.ignore, { status: true, groups: true, channels: true, broadcast: true }); assert.equal(c.webhooks[0].hmac.key, SEG);
  for (const [st, n] of [['STOPPED', 'iniciar'], ['FAILED', 'reiniciar']]) { x.sessao = { status: st }; await x.z.pedido({ id: st, acao: 'conectar' }, AGORA); assert.equal(x.cham.at(-1)[0], n); }
  const k = x.cham.length; x.sessao = { status: 'WORKING' }; await x.z.pedido({ id: 'w', acao: 'conectar' }, AGORA); assert.equal(x.cham.length, k); assert.equal(x.est.st, 'conectado');
  await x.z.pedido({ id: 'c', acao: 'codigo', tel: '12' }, AGORA); assert.match(x.est.erro, /DDD/); await x.z.pedido({ id: 'd', acao: 'codigo', tel: T }, AGORA); assert.deepEqual([x.est.codigo, x.est.erro], ['ABCD-1234', '']); await x.z.pedido({ id: 'e', acao: 'desconectar' }, AGORA); assert.equal(x.est.st, 'desconectado');
});
test('conversa de teste devolve a resposta sem mostrar erro interno', async () => {
  const x = monta(), vai = async (b, em = AGORA) => { let r = null; await x.z.testar({ set: async v => { r = v; } }, b, em); return r; };
  assert.deepEqual(await vai({}), { r: { resposta: 'oi' } }); assert.match((await vai({ ruim: 1 })).erro, /Escreva/); assert.doesNotMatch((await vai({ cai: 1 })).erro, /secreta/); assert.equal(await vai({}, AGORA - 200e3), null); assert.equal(await vai({ r: {} }), null);
});
test('envio: um por vez, com digitando e pausa; restricao do WhatsApp para tudo', async () => {
  const l = []; let t = AGORA, falha = ''; const n = k => async (c, x) => { l.push([k, c, x]); }, waha = { visto: n('visto'), digitando: n('dig'), enviar: async (c, x, id) => { if (falha) throw new Error(falha); l.push(['env', c, x, id]); } };
  const e = criarEnvio({ waha, espera: async ms => { l.push(['espera', ms]); }, acaso: () => 0, agora: () => t }); const [a] = await Promise.all([e.zap({ chat: 'A' }, 'oi'), e.zap({ chat: 'B' }, 'x'.repeat(900))]);
  assert.deepEqual(l.map(x => x[0]), Array(2).fill(['visto', 'dig', 'espera', 'dig', 'env', 'espera']).flat()); assert(l[2][1] >= 2000); assert.equal(l[8][1], 15000); assert(e.meu(`true_${T}@c.us_${a}`)); assert(!e.meu('true_1@c.us_Z'));
  falha = 'waha: http 500'; await assert.rejects(e.zap({ chat: 'A' }, 'oi')); assert(!e.parado()); falha = 'waha: http 500 erro 463'; await assert.rejects(e.zap({ chat: 'A' }, 'oi')); assert(e.parado()); falha = ''; await assert.rejects(e.zap({ chat: 'A' }, 'oi'), /parado/); t += 13 * 3600e3; assert(await e.zap({ chat: 'A' }, 'oi'));
});
test('cliente do WAHA: chave, sessao inexistente e erro sem vazar dados', async () => {
  let r = { status: 404, t: '{}' }, q; const w = criarWaha({ base: 'http://w', chave: 'k', busca: async (u, o) => { q = [u, o]; return { ok: r.status < 300, status: r.status, text: async () => r.t }; } });
  assert.equal(await w.sessao(), null); assert.equal(q[1].headers['X-Api-Key'], 'k'); r = { status: 201, t: '{"code":"AB"}' }; assert.equal(await w.codigo(T), 'AB'); await w.enviar('A', 'oi', 'ID'); assert.deepEqual(JSON.parse(q[1].body), { session: 'default', chatId: 'A', text: 'oi', id: 'ID', linkPreview: false });
  r = { status: 500, t: '{"message":"server returned error 463 para 5527"}' }; await assert.rejects(w.enviar('A', 'oi'), e => /463/.test(e.message) && !/5527/.test(e.message));
});
