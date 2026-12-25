'use strict';
const test = require('node:test'), assert = require('node:assert'), crypto = require('crypto'), http = require('node:http');
const { criar, criarIA, criarZap, porta, lerAviso, contexto, precoOk, telBR, assinaturaOk, chaveInterna } = require('./atendimento');
function banco(ini) {
  const D = structuredClone(ini), snap = p => ({ id: p.split('/').pop(), exists: !!D[p], data: () => D[p] && structuredClone(D[p]) });
  const set = (p, v, o) => { D[p] = o?.merge ? { ...D[p], ...structuredClone(v) } : structuredClone(v); };
  const doc = p => ({ p, get: async () => snap(p), set: async (v, o) => set(p, v, o) });
  const sob = c => Object.keys(D).filter(p => p.startsWith(c + '/'));
  return { D, doc, collection: c => ({ get: async () => ({ docs: sob(c).map(snap) }), where: (k, _, v) => ({ limit: () => ({ get: async () => ({ docs: sob(c).filter(p => D[p][k] === v).map(snap) }) }) }) }),
    runTransaction: async f => { const w = []; const r = await f({ get: async x => { assert(!w.length); return snap(x.p); }, set: (x, v, o) => w.push([x.p, v, o]) }); w.forEach(a => set(...a)); return r; } };
}
const ini = { 'atendimento/config': { ligado: true, info: 'Rua Teste, 10', planos: { p1: true } },
  'planos/p1': { nome: 'Cross 3x', valor: 1189.9, periodo: 'Mensal', mods: ['cross'], lim: { cross: 3 } }, 'planos/p2': { nome: 'Plano secreto', valor: 50, mods: [] },
  'modalidades/cross': { nome: 'Cross' }, 'aulas/a1': { mod: 'cross', dias: [1, 3], hora: '18:30', fim: '19:20', prof: 'Ana' } };
const T = '5527999990000', OK = { resposta: 'Oi! O Cross 3x custa R$ 1.189,90.', passar: false, motivo: '', interessado: false };
function monta({ r = OK, falhaZap = false, extra = {} } = {}) {
  const x = { t: Date.parse('2026-12-25T14:00:00-03:00'), env: [], ia: [] }, db = banco({ ...ini, ...extra });
  x.at = criar({ db, agora: () => new Date(x.t), espera: async () => {}, log() {}, ia: async a => { x.ia.push(a); await x.durante?.(); return r; },
    zap: async (p, t) => { if (falhaZap) throw new Error('fora'); x.env.push([p, t]); return 'w' + x.env.length; } });
  return Object.assign(x, { db, conv: () => db.D['conversas/' + T] });
}
const msg = (id, txt = 'Quanto custa?', de = 'cliente') => ({ de, conv: T, tel: T, id, txt, nome: 'Joana' });
const aviso = (value, field = 'messages') => ({ object: 'whatsapp_business_account', entry: [{ id: '1', changes: [{ field, value: { metadata: { phone_number_id: '77' }, ...value } }] }] });

test('contexto leva so os planos marcados, com horario e preco', () => {
  const c = contexto({ cfg: ini['atendimento/config'], planos: { p1: ini['planos/p1'], p2: ini['planos/p2'] }, mods: { cross: { nome: 'Cross' } }, aulas: { a: ini['aulas/a1'] } });
  assert.match(c, /Cross 3x: R\$ 1\.189,90 \(Mensal\)\. Inclui: Cross 3x por semana/); assert.match(c, /Cross: segunda, quarta, 18:30 às 19:20, com Ana/); assert.match(c, /Rua Teste/); assert.doesNotMatch(c, /secreto/);
});
test('trava de preco', () => {
  const c = 'R$ 1.189,90 e R$ 20,00.';
  assert(precoOk('Fica R$ 1.189,90. A diária é R$20', c)); assert(precoOk('Sem valor', c)); assert(!precoOk('Faço por R$ 99,90', c)); assert(!precoOk('R$ 1.189', c));
});
test('telefone igual ao do cadastro, com ou sem o 9', () => {
  assert.equal(telBR('5527999990000'), '27999990000'); assert.equal(telBR('552799990000'), '27999990000'); assert.equal(telBR('552733330000'), '2733330000');
});
test('le mensagens, midias e respostas da equipe; ignora outro numero e reacoes', () => {
  const contacts = [{ wa_id: T, profile: { name: 'Joana' } }];
  const l = lerAviso(aviso({ contacts, messages: [{ from: T, id: 'a', type: 'text', text: { body: 'oi' } }, { from: T, id: 'b', type: 'audio', audio: {} }, { from: T, id: 'c', type: 'reaction', reaction: { emoji: 'x' } }] }), '77');
  assert.deepEqual(l.map(x => [x.txt, x.nome]), [['oi', 'Joana'], ['[enviou um áudio]', 'Joana']]);
  assert.equal(lerAviso(aviso({ messages: [{ from: T, id: 'a', type: 'text', text: { body: 'oi' } }] }), '88').length, 0);
  assert.equal(lerAviso(aviso({ messages: [{ from_user_id: 'BR.123456', id: 'a', type: 'text', text: { body: 'oi' } }] }), '77')[0].conv, 'BR.123456');
  assert.equal(lerAviso(aviso({ message_echoes: [{ to: T, id: 'e', type: 'text', text: { body: 'eu cuido' } }] }, 'smb_message_echoes'), '77')[0].de, 'equipe');
  assert.deepEqual(lerAviso({}, '77'), []); assert.deepEqual(lerAviso(null, '77'), []);
});
test('responde, guarda a conversa e nao repete', async () => {
  const x = monta(); assert.equal(await x.at.guardar(msg('m1')), true);
  assert.equal(await x.at.responder(T, 'm1'), 'respondida'); assert.equal(await x.at.guardar(msg('m1')), false);
  assert.equal(await x.at.responder(T, 'm1'), 'nao enviada'); assert.equal(x.env.length, 1); assert.deepEqual(x.conv().msgs.map(m => m.de), ['cliente', 'ia']);
  assert.match(x.ia[0].agora, /^sexta, 25\/12\/2026, 14:00$/);
});
test('varias mensagens seguidas geram uma resposta so', async () => {
  const x = monta(); await x.at.guardar(msg('m1')); await x.at.guardar(msg('m2'));
  assert.equal(await x.at.responder(T, 'm1'), 'chegou outra mensagem'); assert.equal(await x.at.responder(T, 'm2'), 'respondida'); assert.equal(x.env.length, 1);
});
test('equipe respondeu pelo celular: a IA para e volta depois de 12 horas', async () => {
  const x = monta(); await x.at.guardar(msg('m1')); await x.at.guardar(msg('e1', 'Oi, aqui é o Thiago', 'equipe')); await x.at.guardar(msg('m2'));
  assert.equal(await x.at.responder(T, 'm2'), 'com a equipe'); assert.equal(x.env.length, 0); assert.equal(x.conv().espera, true);
  x.t += 13 * 3600e3; await x.at.guardar(msg('m3')); assert.equal(await x.at.responder(T, 'm3'), 'respondida'); assert.equal(x.conv().st, 'ia');
});
test('equipe assume enquanto a IA pensa: nada e enviado', async () => {
  const x = monta(); x.durante = () => x.at.guardar(msg('e1', 'Deixa comigo', 'equipe')); await x.at.guardar(msg('m1'));
  assert.equal(await x.at.responder(T, 'm1'), 'nao enviada'); assert.equal(x.env.length, 0);
});
test('passa para a equipe quando a IA pede, inventa preco ou nao responde', async () => {
  for (const [r, motivo, envia] of [[{ ...OK, resposta: 'Vou chamar a equipe.', passar: true, motivo: 'Quer cancelar' }, /cancelar/, /chamar/], [{ ...OK, resposta: 'Faço por R$ 10,00' }, /fora da tabela/, /equipe/], [null, /não conseguiu/, /equipe/]]) {
    const x = monta({ r }); await x.at.guardar(msg('m1')); await x.at.responder(T, 'm1');
    assert.equal(x.conv().st, 'equipe'); assert.equal(x.conv().espera, true); assert.match(x.conv().motivo, motivo); assert.match(x.env[0][1], envia); assert.doesNotMatch(x.env[0][1], /10,00/);
  }
});
test('falha no envio avisa a equipe; limite diario; desligado', async () => {
  const x = monta({ falhaZap: true }); await x.at.guardar(msg('m1')); await assert.rejects(x.at.responder(T, 'm1')); assert.equal(x.conv().motivo, 'Falha ao responder');
  const y = monta(); y.db.D['conversas/' + T] = { st: 'ia', msgs: Array.from({ length: 30 }, (_, i) => ({ id: 'i' + i, de: 'ia', txt: 'a', em: y.t })) }; await y.at.guardar(msg('m1'));
  assert.equal(await y.at.responder(T, 'm1'), 'limite do dia'); assert.equal(y.env.length, 0);
  const z = monta({ extra: { 'atendimento/config': {} } }); await z.at.guardar(msg('m1')); assert.equal(await z.at.responder(T, 'm1'), 'desligado');
});
test('interessado vira oportunidade uma vez; aluno nao vira', async () => {
  const r = { ...OK, interessado: true }, x = monta({ r }); await x.at.guardar(msg('m1')); await x.at.responder(T, 'm1'); await x.at.guardar(msg('m2')); await x.at.responder(T, 'm2');
  const l = Object.entries(x.db.D).filter(([k]) => k.startsWith('leads/')); assert.equal(l.length, 1); assert.equal(l[0][1].tel, '27999990000'); assert.equal(l[0][1].origem, 'WhatsApp');
  const y = monta({ r, extra: { 'clientes/c1': { telefone: '27999990000' } } }); await y.at.guardar(msg('m1')); await y.at.responder(T, 'm1');
  assert.equal(y.ia[0].aluno, true); assert(!Object.keys(y.db.D).some(k => k.startsWith('leads/')));
});
test('porta: assinatura, verificacao da Meta e teste so para a equipe', async () => {
  const env = { segredo: 's3', verifica: 'v1', fone: '77' }, cham = [], x = monta();
  const p = porta({ at: x.at, env, quem: async c => c === 'eq' ? { equipe: true } : c === 'al' ? { cpf: '1' } : null, chamar: async b => cham.push(b), log() {} });
  const vai = async (method, query, body, h = {}) => { const r = { h: {} }, cru = Buffer.from(JSON.stringify(body ?? {})); const resp = { set(k, v) { r.h[k] = v; }, type() { return this; }, status(s) { r.s = s; return this; }, json(j) { r.j = j; }, send(t) { r.t = t; }, end() {} };
    await p({ method, query, body, rawBody: cru, get: k => k === 'x-hub-signature-256' && h.assina ? 'sha256=' + crypto.createHmac('sha256', h.assina).update(cru).digest('hex') : h[k] }, resp); return r; };
  const c = aviso({ messages: [{ from: T, id: 'a', type: 'text', text: { body: 'oi' } }] });
  assert.equal((await vai('POST', {}, c)).s, 403); assert.equal((await vai('POST', {}, c, { assina: 'errado' })).s, 403); assert.equal(cham.length, 0);
  assert.equal((await vai('POST', {}, c, { assina: 's3' })).s, 200); assert.deepEqual(cham, [{ conv: T, id: 'a' }]);
  assert.equal((await vai('POST', { a: 'depois' }, cham[0])).s, 403); assert.equal((await vai('POST', { a: 'depois' }, cham[0], { 'x-chave': chaveInterna('s3') })).s, 200); assert.equal(x.env.length, 1);
  assert.equal((await vai('GET', { 'hub.mode': 'subscribe', 'hub.verify_token': 'v1', 'hub.challenge': '123' })).t, '123'); assert.equal((await vai('GET', { 'hub.mode': 'subscribe', 'hub.verify_token': 'x' })).s, 403);
  const t = { msgs: [{ de: 'cliente', txt: 'oi' }] };
  assert.equal((await vai('POST', { a: 'teste' }, t)).s, 401); assert.equal((await vai('POST', { a: 'teste' }, t, { authorization: 'Bearer al' })).s, 401);
  assert.equal((await vai('POST', { a: 'teste' }, t, { authorization: 'Bearer eq' })).j.resposta, OK.resposta); assert.equal((await vai('POST', { a: 'teste' }, { msgs: [] }, { authorization: 'Bearer eq' })).s, 400);
  assert.equal(assinaturaOk(Buffer.from('x'), 'sha256=0', ''), false);
});
test('pedido real do SDK a um servidor de mentira', async t => {
  let Anthropic; try { Anthropic = require('@anthropic-ai/sdk'); } catch { return t.skip('SDK nao instalado'); }
  let ped, fim = 'end_turn', texto = JSON.stringify(OK);
  const s = http.createServer((q, r) => { let b = ''; q.on('data', d => b += d).on('end', () => { ped = { url: q.url, beta: q.headers['anthropic-beta'], ...JSON.parse(b) }; r.setHeader('content-type', 'application/json'); r.end(JSON.stringify({ id: 'm', type: 'message', role: 'assistant', model: 'x', stop_reason: fim, content: [{ type: 'thinking', thinking: '', signature: 'x' }, { type: 'text', text: texto }], usage: { input_tokens: 1, output_tokens: 1 } })); }); });
  await new Promise(f => s.listen(0, f)); t.after(() => s.close());
  const ia = criarIA(new Anthropic({ apiKey: 'teste', baseURL: 'http://127.0.0.1:' + s.address().port, maxRetries: 0 })), a = { ctx: 'CTX', agora: 'sexta', aluno: false, msgs: [{ de: 'ia', txt: 'solta' }, { de: 'cliente', txt: 'oi' }, { de: 'equipe', txt: 'olá' }, { de: 'cliente', txt: 'preço?' }] };
  assert.deepEqual(await ia(a), OK); assert.deepEqual(ped.messages.map(m => m.role), ['user', 'assistant', 'user']); assert.match(ped.beta, /server-side-fallback/); assert.equal(ped.output_config.format.type, 'json_schema'); assert.match(ped.system[0].text, /CTX$/);
  fim = 'refusal'; assert.equal(await ia(a), null); fim = 'end_turn'; texto = '{"resposta":'; assert.equal(await ia(a), null);
});
test('envio pela API da Meta: telefone, codigo e erro', async () => {
  const l = [], z = ok => criarZap({ token: 't', fone: '77', busca: async (u, o) => { l.push([u, JSON.parse(o.body)]); return { ok, status: ok ? 200 : 400, json: async () => ok ? { messages: [{ id: 'w' }] } : { error: { code: 131047 } } }; } });
  assert.equal(await z(true)(T, 'oi'), 'w'); await z(true)('BR.123456', 'oi'); assert.equal(l[0][1].to, T); assert.equal(l[1][1].recipient, 'BR.123456'); assert.match(l[0][0], /\/77\/messages$/);
  await assert.rejects(z(false)(T, 'oi'), /131047/);
});
