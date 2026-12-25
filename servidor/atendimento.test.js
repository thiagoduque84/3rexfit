'use strict';
const test = require('node:test'), assert = require('node:assert'), http = require('node:http');
const { criar, criarIA, contexto, precoOk, linkOk, cpfOk, telBR } = require('./atendimento');
function banco(ini) {
  const D = structuredClone(ini); const mg = (a, b) => { for (const k in b) a[k] = b[k] && typeof b[k] === 'object' && !Array.isArray(b[k]) ? mg(a[k] || {}, b[k]) : b[k]; return a; };
  const semU = o => { if (o && typeof o === 'object') for (const k in o) { assert.notEqual(o[k], undefined, 'campo vazio: ' + k); semU(o[k]); } }, snap = p => ({ id: p.split('/').pop(), exists: !!D[p], data: () => D[p] && structuredClone(D[p]) });
  const set = (p, v, o) => { semU(v); D[p] = o?.merge ? mg(D[p] || {}, structuredClone(v)) : structuredClone(v); };
  const doc = p => ({ p, get: async () => snap(p), set: async (v, o) => set(p, v, o) });
  const sob = c => Object.keys(D).filter(p => p.startsWith(c + '/'));
  return { D, doc, collection: c => ({ get: async () => ({ docs: sob(c).map(snap) }), where: (k, _, v) => ({ limit: () => ({ get: async () => ({ docs: sob(c).filter(p => D[p][k] === v).map(snap) }) }) }) }),
    runTransaction: async f => { const w = []; const r = await f({ get: async x => { assert(!w.length); return snap(x.p); }, set: (x, v, o) => w.push([x.p, v, o]) }); w.forEach(a => set(...a)); return r; } };
}
const ini = { 'atendimento/config': { ligado: true, info: 'Rua Teste, 10', planos: { p1: true } },
  'planos/p1': { nome: 'Cross 3x', valor: 1189.9, periodo: 'Mensal', mods: ['cross'], lim: { cross: 3 } }, 'planos/p2': { nome: 'Plano secreto', valor: 50, mods: [] },
  'modalidades/cross': { nome: 'Cross' }, 'modalidades/musc': { nome: 'Musculação' }, 'modalidades/hyrox': { nome: 'HYROX' }, 'aulas/a1': { mod: 'cross', dias: [1, 3], hora: '18:30', fim: '19:20', prof: 'Ana', vagas: 1 }, 'aulas/m1': { mod: 'musc', dias: [5, 6], hora: '13:00', fim: '16:00' } };
const T = '5527999990000', OK = { resposta: 'Oi! O Cross 3x custa R$ 1.189,90.', passar: false, motivo: '', interessado: false };
function monta({ r = OK, falhaZap = false, extra = {}, usa = null } = {}) {
  const x = { t: Date.parse('2026-12-25T14:00:00-03:00'), env: [], ia: [] }, db = banco({ ...ini, ...extra });
  x.at = criar({ db, matricula: x.mt = { pg: 'aguardando', cobrar: async p => (x.cob = p, { id: 'mt1', url: 'https://checkout.infinitepay.io/abc', valor: 1189.9 }), estado: async () => ({ st: x.mt.pg }) }, agora: () => new Date(x.t), espera: async () => {}, log() {}, ia: async a => { x.ia.push(a); await x.durante?.(); return usa ? usa(a.usar, a) : r; },
    zap: async (d, t) => { if (falhaZap) throw new Error('fora'); x.env.push([d.chat, t]); return 'w' + x.env.length; } });
  return Object.assign(x, { db, conv: () => db.D['conversas/' + T] });
}
const msg = (id, txt = 'Quanto custa?', de = 'cliente') => ({ de, conv: T, chat: T + '@c.us', tel: T, id, txt, nome: 'Joana' });

test('contexto leva so os planos marcados, com horario e preco', () => {
  const c = contexto({ cfg: ini['atendimento/config'], planos: { p1: ini['planos/p1'], p2: ini['planos/p2'] }, mods: { cross: { nome: 'Cross' } }, aulas: { a: ini['aulas/a1'] } });
  assert.match(c, /Cross 3x \[plano p1\]: R\$ 1\.189,90 \(Mensal\)\. Inclui: Cross 3x por semana/); assert.match(c, /Cross: segunda, quarta, 18:30 às 19:20, com Ana/); assert.match(c, /Rua Teste/); assert.doesNotMatch(c, /secreto/);
});
test('trava de preco', () => {
  const c = 'R$ 1.189,90 e R$ 20,00.';
  assert(precoOk('Fica R$ 1.189,90. A diária é R$20', c)); assert(precoOk('Sem valor', c)); assert(!precoOk('Faço por R$ 99,90', c)); assert(!precoOk('R$ 1.189', c));
});
test('telefone igual ao do cadastro, com ou sem o 9', () => {
  assert.equal(telBR('5527999990000'), '27999990000'); assert.equal(telBR('552799990000'), '27999990000'); assert.equal(telBR('552733330000'), '2733330000');
});
test('trava de link', () => {
  const f = ['https://a.com/x']; assert(linkOk('Entre em https://a.com/x.', f)); assert(linkOk('sem link', f)); assert(!linkOk('https://a.com/y', f)); assert(!linkOk('http://golpe.com', f));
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
  const y = monta(); y.db.D['conversas/' + T] = { st: 'ia', msgs: Array.from({ length: 40 }, (_, i) => ({ id: 'i' + i, de: 'ia', txt: 'a', em: y.t })) }; await y.at.guardar(msg('m1'));
  assert.equal(await y.at.responder(T, 'm1'), 'limite do dia'); assert.equal(y.env.length, 0);
  const z = monta({ extra: { 'atendimento/config': {} } }); await z.at.guardar(msg('m1')); assert.equal(await z.at.responder(T, 'm1'), 'desligado');
});
test('interessado vira oportunidade uma vez; aluno nao vira', async () => {
  const r = { ...OK, interessado: true }, x = monta({ r }); await x.at.guardar(msg('m1')); await x.at.responder(T, 'm1'); await x.at.guardar(msg('m2')); await x.at.responder(T, 'm2');
  const l = Object.entries(x.db.D).filter(([k]) => k.startsWith('leads/')); assert.equal(l.length, 1); assert.equal(l[0][1].tel, '27999990000'); assert.equal(l[0][1].origem, 'WhatsApp');
  const y = monta({ r, extra: { 'clientes/c1': { telefone: '27999990000' } } }); await y.at.guardar(msg('m1')); await y.at.responder(T, 'm1');
  assert.match(y.ia[0].estado, /está no cadastro/); assert(!Object.keys(y.db.D).some(k => k.startsWith('leads/')));
});
const CPF = '52998224725', DADOS = { nome: 'joana  lima', cpf: '529.982.247-25', nascimento: '1990-03-05', email: '' };
/* roda as ferramentas pela conversa, como a IA faria; devolve o que cada uma respondeu */
async function conversa(x, id, ...usos) {
  const out = []; x.usa = async usar => { for (const [n, d] of usos) out.push(await usar(n, d || {}).catch(e => { if (!e.publico) throw e; return 'ERRO ' + e.message; })); return { ...OK, resposta: 'Certo! ' + (out.join(' ').match(/https:\/\/checkout\S+/)?.[0] || ''), fontes: out }; };
  await x.at.guardar(msg(id, 'meu cpf é ' + DADOS.cpf)); await x.at.responder(T, id); return out;
}
const comUso = o => { const x = monta({ ...o, usa: (u, a) => x.usa(u, a) }); return x; };
test('experimental: mostra horarios, marca na agenda e nao marca duas vezes nem turma cheia', async () => {
  const x = comUso(), [h, m] = await conversa(x, 'm1', ['ver_horarios_experimental', { modalidade: 'cross' }], ['ver_horarios_experimental', { modalidade: 'musculacao' }]);
  assert.match(h, /segunda 28\/12\/2026 \| data 2026-12-28 \| turma a1 \| hora 18:30/); assert.match(m, /sexta 25\/12\/2026 .*chegada das 14:30 às 15:30/);
  const P = { nome: 'Joana Lima', data: '2026-12-28', aula: 'a1', hora: '18:30', serie: 'nao_se_aplica' };
  const r = await conversa(x, 'm2', ['marcar_experimental', { ...P, data: '2026-12-29' }], ['marcar_experimental', { ...P, nome: 'Joana' }], ['marcar_experimental', P], ['marcar_experimental', { ...P, data: '2026-12-30' }]);
  assert.match(r[0], /^ERRO.*não existe/); assert.match(r[1], /nome completo/); assert.match(r[2], /^Marcada: Cross, segunda 28\/12\/2026 às 18:30\. Gratuita/); assert.match(r[3], /Já existe/);
  const a = Object.values(x.db.D['agenda/2026-12-28'].lista); assert.equal(a.length, 1); assert.equal(a[0].exp, true);
  const l = Object.entries(x.db.D).filter(([k]) => k.startsWith('leads/')); assert.equal(l.length, 1); assert.equal(Object.values(l[0][1].aulas)[0].data, '2026-12-28'); assert.equal(l[0][0], 'leads/' + a[0].lid);
  const y = comUso({ extra: { 'agenda/2026-12-28': { lista: { z: { aula: 'a1' } } } } }); assert.match((await conversa(y, 'm1', ['marcar_experimental', P]))[0], /lotar/); assert.equal(Object.keys(y.db.D['agenda/2026-12-28'].lista).length, 1);
  assert.match((await conversa(comUso(), 'm1', ['ver_horarios_experimental', { modalidade: 'HYROX' }]))[0], /agendar\//);
  const s = comUso(), [e, ok] = await conversa(s, 'm1', ['marcar_experimental', { ...P, data: '2026-12-26', aula: 'm1', hora: '14:00' }], ['marcar_experimental', { ...P, data: '2026-12-26', aula: 'm1', hora: '14:00', serie: 'nossa' }]); assert.match(e, /treino/); assert.match(ok, /R\$ 20,00/);
});
test('matricula: cadastra, gera link, confere e da as boas-vindas uma vez so', async () => {
  const x = comUso(), r = await conversa(x, 'm1', ['gerar_pagamento', { plano: 'p1' }], ['cadastrar', DADOS], ['gerar_pagamento', { plano: 'p2' }], ['gerar_pagamento', { plano: 'p1' }], ['conferir_pagamento']);
  assert.match(r[0], /cadastro primeiro/); assert.equal(r[1], 'Cadastro feito.'); assert.match(r[2], /não encontrado/); assert.match(r[3], /1\.189,90: https:\/\/checkout/); assert.match(r[4], /ainda não/);
  const [k, c] = Object.entries(x.db.D).find(([q]) => q.startsWith('clientes/')); assert.deepEqual([c.nome, c.cpf, c.telefone, c.nascimento], ['JOANA LIMA', CPF, '27999990000', '1990-03-05']);
  assert.deepEqual(x.cob, { cid: k.slice(9), planoId: 'p1', conv: T }); assert.match(x.env[0][1], /checkout/); assert.doesNotMatch(JSON.stringify(x.conv().msgs), /529\.?982/);
  x.db.D['pagamentos/mt1'] = { st: 'aguardando', avisado: false, conv: T, plano: 'Cross 3x', fim: '2027-01-25' }; assert.equal(await x.at.boasVindas('mt1'), 'nada a avisar'); x.db.D['pagamentos/mt1'].st = 'pago'; x.mt.pg = 'pago';
  assert.equal(await x.at.boasVindas('mt1'), 'avisado'); assert.equal(await x.at.boasVindas('mt1'), 'nada a avisar'); assert.equal(x.env.length, 3); assert.match(x.env[1][1], /aprovado, Joana! .*25\/01\/2027/); assert.match(x.env[2][1], /\/aluno\/[^]*rosto[^]*Agende/);
  assert.match((await conversa(x, 'm2', ['conferir_pagamento']))[0], /aprovado/); assert.match(x.ia.at(-1).estado, /matrícula ativa/);
});
test('cadastro que precisa de gente vai para a equipe, sem contar dados de ninguem', async () => {
  assert(cpfOk(CPF)); assert(!cpfOk('52998224724')); assert(!cpfOk('11111111111'));
  const x = comUso({ extra: { 'clientes/z': { cpf: CPF, nome: 'OUTRA PESSOA', telefone: '27911110000', nascimento: '1980-01-01' } } });
  const r = await conversa(x, 'm1', ['cadastrar', { ...DADOS, cpf: '123' }], ['cadastrar', { ...DADOS, nascimento: '1990-02-31' }], ['cadastrar', { ...DADOS, nascimento: '2010-01-01' }], ['cadastrar', DADOS], ['gerar_pagamento', { plano: 'p1' }]);
  assert.match(r[0], /CPF inválido/); assert.match(r[1], /nascimento inválida/); assert.match(r[2], /menor de 18/); assert.match(r[3], /conferido/); assert.doesNotMatch(r[3], /OUTRA|2791111/); assert.match(r[4], /cadastro primeiro/); assert.equal(x.cob, undefined);
});
test('contato marcado para nunca responder', async () => {
  const x = monta(); x.db.D['conversas/' + T] = { st: 'equipe', nunca: true, ate: x.t + 3e12, msgs: [] }; await x.at.guardar(msg('e', 'oi', 'equipe')); await x.at.guardar(msg('m1')); assert.equal(await x.at.responder(T, 'm1'), 'com a equipe'); assert(!x.conv().espera); assert(x.conv().ate > x.t + 2e12);
});
test('teste da tela nao grava nada e guarda o andamento', async () => {
  const x = comUso(), antes = JSON.stringify(x.db.D); let out;
  x.usa = async u => { out = [await u('cadastrar', DADOS), await u('gerar_pagamento', { plano: 'p1' }), await u('marcar_experimental', { nome: 'Joana Lima', data: '2026-12-28', aula: 'a1', hora: '18:30', serie: 'nao_se_aplica' })]; return { ...OK, fontes: out }; };
  const r = await x.at.teste({ msgs: [{ de: 'cliente', txt: 'oi' }] }); assert.equal(JSON.stringify(x.db.D), antes); assert.equal(x.env.length, 0); assert.equal(r.estado.cad.nome, 'joana lima'); assert.equal(r.fontes, undefined); await assert.rejects(x.at.teste({ msgs: [] }), /Escreva/);
});
test('pedido real do SDK a um servidor de mentira', async t => {
  let Anthropic; try { Anthropic = require('@anthropic-ai/sdk'); } catch { return t.skip('SDK nao instalado'); }
  let ped, fila = [], fim = 'end_turn', texto = JSON.stringify(OK);
  const s = http.createServer((q, r) => { let b = ''; q.on('data', d => b += d).on('end', () => { ped = { url: q.url, beta: q.headers['anthropic-beta'], ...JSON.parse(b) }; r.setHeader('content-type', 'application/json'); r.end(JSON.stringify({ id: 'm', type: 'message', role: 'assistant', model: 'x', stop_reason: fila[0] ? 'tool_use' : fim, content: [{ type: 'thinking', thinking: '', signature: 'x' }, fila.shift() || { type: 'text', text: texto }], usage: { input_tokens: 1, output_tokens: 1 } })); }); });
  await new Promise(f => s.listen(0, f)); t.after(() => s.close());
  const usos = [], ia = criarIA(new Anthropic({ apiKey: 'teste', baseURL: 'http://127.0.0.1:' + s.address().port, maxRetries: 0 })), a = { ctx: 'CTX', agora: 'sexta', estado: 'novo', usar: async (n, d) => { usos.push([n, d]); if (n === 'cadastrar') throw Object.assign(new Error('CPF inválido'), { publico: true }); return 'ok'; }, msgs: [{ de: 'ia', txt: 'solta' }, { de: 'cliente', txt: 'oi' }, { de: 'equipe', txt: 'olá' }, { de: 'cliente', txt: 'preço?' }] };
  assert.deepEqual(await ia(a), { ...OK, fontes: [] }); assert.equal(ped.tools.length, 5); assert(ped.tools.every(x => x.strict)); assert.deepEqual(ped.messages.map(m => m.role), ['user', 'assistant', 'user']); assert.match(ped.beta, /server-side-fallback/); assert.equal(ped.output_config.format.type, 'json_schema'); assert.match(ped.system[0].text, /CTX$/);
  fim = 'refusal'; assert.equal(await ia(a), null); fim = 'end_turn'; texto = '{"resposta":'; assert.equal(await ia(a), null);
  fila = [{ type: 'tool_use', id: 't1', name: 'cadastrar', input: { cpf: '1' } }, { type: 'tool_use', id: 't2', name: 'conferir_pagamento', input: {} }]; texto = JSON.stringify(OK);
  assert.deepEqual((await ia(a)).fontes, ['CPF inválido', 'ok']); assert.deepEqual(usos.map(u => u[0]), ['cadastrar', 'conferir_pagamento']); assert.equal(ped.messages.at(-3).content[0].is_error, true); assert.equal(ped.messages.at(-1).content[0].tool_use_id, 't2'); assert.equal(ped.messages.at(-2).content[0].type, 'thinking');
});
