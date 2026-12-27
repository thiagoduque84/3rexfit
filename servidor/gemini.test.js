'use strict';
const test = require('node:test'), assert = require('node:assert');
const { criarGemini, ordena, viraDia } = require('./gemini');
const OK = { resposta: 'Oi!', passar: false, motivo: '', interessado: false }, call = (name, args = {}, x = {}) => ({ functionCall: { name, args, id: 'i-' + name }, ...x });
const boa = (...parts) => ({ status: 200, j: { candidates: [{ content: { role: 'model', parts } }] } }), dia = { status: 429, j: { error: { status: 'RESOURCE_EXHAUSTED', details: [{ violations: [{ quotaId: 'GenerateRequestsPerDayPerProjectPerModel-FreeTier' }] }] } } }, minuto = { status: 429, j: { error: { details: [{ quotaId: 'PerMinute' }] } } };
const NOMES = ['models/gemini-3.8-flash', 'models/gemini-3.1-flash-lite', 'models/gemini-3.5-flash-lite', 'models/gemini-3.1-pro-preview', 'models/gemini-3.1-flash-image'];
function monta(resp, lista = NOMES) {
  const x = { ped: [], t: Date.parse('2026-12-27T14:00:00Z'), usos: [] };
  x.ia = criarGemini({ chave: 'K', agora: () => x.t, log() {}, busca: async (u, o) => { const m = /models\/([\w.-]+):gen/.exec(u)?.[1]; assert.equal(o.headers['x-goog-api-key'], 'K'); assert(!u.includes('K')); if (!m) return { status: lista ? 200 : 500, json: async () => ({ models: (lista || []).map(name => ({ name, supportedGenerationMethods: ['generateContent'] })) }) };
    x.ped.push([m, JSON.parse(o.body)]); const r = resp(m, x.ped.length); return { status: r.status, json: async () => r.j }; } });
  x.vai = (usar = async (n, d) => { x.usos.push([n, d]); return 'feito'; }) => x.ia({ ctx: 'CTX', agora: 'domingo', estado: 'novo', usar, msgs: [{ de: 'ia', txt: 'solta' }, { de: 'cliente', txt: 'oi' }, { de: 'cliente', txt: 'preço?' }] }); return x;
}
test('ordem dos modelos e virada do dia', () => {
  assert.deepEqual(ordena(NOMES), ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3.8-flash']); assert.equal(new Date(viraDia(Date.parse('2026-12-27T14:00:00Z'))).toISOString(), '2026-12-28T08:00:00.000Z');
});
test('responde e usa ferramentas, devolvendo a assinatura e o id', async () => {
  const x = monta((m, n) => n === 1 ? boa(call('conferir_pagamento', {}, { thoughtSignature: 'S' }), call('responder', OK)) : boa(call('responder', OK))); assert.deepEqual(await x.vai(), { ...OK, anexos: [], fontes: ['feito'] }); assert.deepEqual(x.usos.map(u => u[0]), ['conferir_pagamento']);
  const [, a] = x.ped[0], [, b] = x.ped[1]; assert.equal(a.toolConfig.functionCallingConfig.mode, 'ANY'); assert.match(a.systemInstruction.parts[0].text, /CTX/); assert.deepEqual(a.contents, [{ role: 'user', parts: [{ text: 'oi' }, { text: 'preço?' }] }]); assert(!JSON.stringify(a.tools).includes('additionalProperties')); assert(!JSON.stringify(a.tools).includes('cpf'));
  assert.equal(b.contents[1].parts[0].thoughtSignature, 'S'); assert.deepEqual(b.contents[2].parts.map(p => p.functionResponse.id), ['i-conferir_pagamento', 'i-responder']);
});
test('le a imagem: titulo na primeira linha, resto e a descricao', async () => {
  const x = monta(() => boa({ text: '# Título: Nossos planos\n- Lite: R$ 120/mês\n**Plus**: R$ 130/mês' })); assert.deepEqual(await x.ia.ler('image/jpeg', 'QUJD'), { nome: 'Nossos planos', texto: 'Lite: R$ 120/mês\nPlus: R$ 130/mês' }); assert.deepEqual(x.ped[0][1].contents[0].parts[0], { inlineData: { mimeType: 'image/jpeg', data: 'QUJD' } }); assert.equal(await monta(() => boa({ text: 'x' })).ia.ler('image/jpeg', 'QQ'), null);
});
test('ficha encerra a vez; erro da ferramenta volta para a IA; resposta ruim vira null', async () => {
  const x = monta(() => boa(call('iniciar_matricula', { plano: 'p' }))); assert.equal((await x.vai(async () => ({ fim: 'Qual é o seu nome?' }))).resposta, 'Qual é o seu nome?'); assert.equal(x.ped.length, 1);
  const y = monta((m, n) => n === 1 ? boa(call('iniciar_matricula')) : boa(call('responder', OK))); await y.vai(async () => { throw Object.assign(new Error('não existe'), { publico: true }); }); assert.match(y.ped[1][1].contents[2].parts[0].functionResponse.response.result, /ERRO: não existe/);
  for (const r of [{ status: 200, j: {} }, boa({ text: 'solto' }), boa(call('responder', { resposta: '' }))]) assert.equal(await monta(() => r).vai(), null);
});
test('limite do dia: passa para o proximo modelo, lembra, e volta no dia seguinte; por minuto espera 1 minuto', async () => {
  let r = m => m === 'gemini-3.5-flash-lite' ? dia : boa(call('responder', OK)); const x = monta(m => r(m)); await x.vai(); await x.vai(); assert.deepEqual(x.ped.map(p => p[0]), ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3.1-flash-lite']);
  r = () => dia; await assert.rejects(x.vai(), e => e.cota === true && e.publico && /limite grátis/.test(e.message)); const n = x.ped.length; await assert.rejects(x.vai(), e => e.cota); assert.equal(x.ped.length, n); x.t += 24 * 3600e3; r = () => boa(call('responder', OK)); await x.vai(); assert.equal(x.ped.at(-1)[0], 'gemini-3.5-flash-lite');
  const y = monta(() => minuto); await assert.rejects(y.vai(), e => e.cota); y.t += 61e3; await assert.rejects(y.vai(), e => e.cota); assert.equal(y.ped.length, 6);
});
test('troca de modelo no meio usa assinatura neutra; chave recusada e modelo fora do ar', async () => {
  const x = monta((m, n) => n === 1 ? boa(call('conferir_pagamento', {}, { thoughtSignature: 'S' })) : m === 'gemini-3.5-flash-lite' ? minuto : boa(call('responder', OK))); await x.vai(); assert.equal(x.ped.at(-1)[0], 'gemini-3.1-flash-lite'); assert.match(x.ped.at(-1)[1].contents[1].parts[0].thoughtSignature, /^context_/);
  await assert.rejects(monta(() => ({ status: 400, j: { error: { message: 'API key not valid' } } })).vai(), /chave do Gemini/); await assert.rejects(monta(() => ({ status: 503, j: {} })).vai(), e => !e.cota); const s = monta(m => m === 'gemini-3.5-flash-lite' ? { status: 404, j: {} } : boa(call('responder', OK)), null); assert.equal((await s.vai()).resposta, 'Oi!');
});
