'use strict';
const test = require('node:test'), assert = require('node:assert'), http = require('node:http');
const { criar, criarIA, contexto, precoOk, linkOk, cpfOk, telBR, lerIdade, seDiz, lerNome, lerNomeIdade, colher, esconde, duvida, querMatricula, textoPlano, textoTreino, semNome, semConvite } = require('./atendimento');
function banco(ini) {
  const D = structuredClone(ini); const mg = (a, b) => { for (const k in b) a[k] = b[k] && typeof b[k] === 'object' && !Array.isArray(b[k]) ? mg(a[k] || {}, b[k]) : b[k]; return a; };
  const semU = o => { if (o && typeof o === 'object') for (const k in o) { assert.notStrictEqual(o[k], undefined, 'campo vazio: ' + k); semU(o[k]); } }, snap = p => ({ id: p.split('/').pop(), exists: !!D[p], data: () => D[p] && structuredClone(D[p]) });
  const set = (p, v, o) => { semU(v); D[p] = o?.merge ? mg(D[p] || {}, structuredClone(v)) : structuredClone(v); };
  const doc = p => ({ p, get: async () => snap(p), set: async (v, o) => set(p, v, o) });
  const sob = c => Object.keys(D).filter(p => p.startsWith(c + '/') && !p.slice(c.length + 1).includes('/'));
  return { D, doc, collection: c => ({ get: async () => ({ docs: sob(c).map(snap) }), where: (k, _, v) => ({ limit: () => ({ get: async () => ({ docs: sob(c).filter(p => D[p][k] === v).map(snap) }) }) }) }),
    runTransaction: async f => { const w = []; const r = await f({ get: async x => { assert(!w.length); return snap(x.p); }, set: (x, v, o) => w.push([x.p, v, o]), update: (x, v) => w.push([x.p, { ...structuredClone(D[x.p]), ...v }]) }); w.forEach(a => set(...a)); return r; } };
}
const ini = { 'atendimento/config': { ligado: true, info: 'Rua Teste, 10', planos: { p1: true } },
  'planos/p1': { nome: 'Cross 3x', valor: 1189.9, periodo: 'Mensal', mods: ['cross'], lim: { cross: 3 } }, 'planos/p2': { nome: 'Plano secreto', valor: 50, mods: [] },
  'modalidades/cross': { nome: 'Cross' }, 'modalidades/musc': { nome: 'Musculação' }, 'modalidades/hyrox': { nome: 'HYROX' }, 'aulas/a1': { mod: 'cross', dias: [1, 3], hora: '18:30', fim: '19:20', prof: 'Ana', vagas: 1 }, 'aulas/m1': { mod: 'musc', dias: [5, 6], hora: '13:00', fim: '16:00' } };
const T = '5527999990000', OK = { resposta: 'Oi! O Cross 3x custa R$ 1.189,90.', passar: false, motivo: '', interessado: false };
function monta({ r = OK, falhaZap = false, extra = {}, usa = null, adulto = true } = {}) {
  const x = { t: Date.parse('2026-12-25T14:00:00-03:00'), env: [], ia: [] }, db = banco({ ...ini, ...extra });
  x.at = criar({ db, matricula: x.mt = { pg: 'aguardando', cobrar: async p => (x.cob = p, { id: 'mt1', url: 'https://checkout.infinitepay.io/abc', valor: 1189.9 }), estado: async () => ({ st: x.mt.pg }) }, agora: () => new Date(x.t), espera: async () => {}, log() {}, ia: async a => { x.ia.push(a); await x.durante?.(); return usa ? usa(a.usar, a) : r; },
    zap: async (d, t, a) => { if (a) { if (x.anxFalha) throw new Error('fora'); (x.anx ||= []).push(a); return 'a'; } if (falhaZap === true || falhaZap-- > 0) throw new Error('fora'); x.env.push([d.chat, t]); return 'w' + x.env.length; } });
  if (adulto) db.D['conversas/' + T] = { adulto: true, msgs: [] };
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
  const x = monta({ falhaZap: true }); await x.at.guardar(msg('m1')); await assert.rejects(x.at.responder(T, 'm1')); assert.equal(x.conv().motivo, 'A resposta não saiu no WhatsApp');
  const y = monta(); y.db.D['conversas/' + T] = { adulto: true, st: 'ia', msgs: Array.from({ length: 40 }, (_, i) => ({ id: 'i' + i, de: 'ia', txt: 'a', em: y.t })) }; await y.at.guardar(msg('m1'));
  assert.equal(await y.at.responder(T, 'm1'), 'limite de respostas'); assert.equal(y.env.length, 1); assert.match(y.env[0][1], /Aguarda/); await y.at.guardar(msg('m1b')); await y.at.responder(T, 'm1b'); assert.equal(y.env.length, 1); y.t += 7 * 3600e3; assert.match(await diz(y, 'm2', 'qual o horário?'), /./);
  const z = monta({ extra: { 'atendimento/config': {} } }); await z.at.guardar(msg('m1')); assert.equal(await z.at.responder(T, 'm1'), 'desligado');
});
test('chamou a equipe e ninguem respondeu: segue respondendo o que sabe, com o pedido marcado', async () => {
  const P = { ...OK, resposta: 'Vou chamar a equipe.', passar: true, motivo: 'Pergunta sobre bicicletário' }; let r = P; const x = monta({ usa: () => r, extra: { 'atendimento/config': { ...ini['atendimento/config'], funciona: 'Segunda a sexta, das 5h às 11h' } } });
  assert.match(await diz(x, 'm1', 'tem bicicletário?'), /chamar a equipe/); const c1 = x.conv().chamou; assert(c1);
  x.t += 60e3; assert.match(await diz(x, 'm2', 'oi'), /Como posso te ajudar/); r = { ...OK, resposta: 'De segunda a sexta, das 5h às 11h.' }; assert.match(await diz(x, 'm3', 'quais os horários da musculação?'), /5h às 11h/); assert.match(x.ia.at(-1).estado, /equipe já foi chamada/);
  let c = x.conv(); assert.deepEqual([c.st, c.espera, c.motivo, c.chamou], ['equipe', true, 'Pergunta sobre bicicletário', c1]);
  x.t += 13 * 3600e3; assert.match(await diz(x, 'm4', 'e no sábado?'), /5h/); assert.equal(x.conv().espera, true); // depois de 12 horas o pedido nao se perde
  const e = msg('e1', 'Tem sim, fica do lado da recepção.', 'equipe'); await x.at.guardar(e); x.db.D['conversas/' + T].aprende = x.t; assert.equal(await x.at.aprender(e), true); assert.equal(Object.entries(x.db.D).find(([k]) => k.startsWith('atendimentoAprender/'))[1].q, 'tem bicicletário?');
  const n = x.env.length; await x.at.guardar(msg('m5', 'e o horário?')); assert.equal(await x.at.responder(T, 'm5'), 'com a equipe'); assert.equal(x.env.length, n); // alguem da equipe assumiu
});
test('equipe ja chamada: pede para aguardar uma vez, soma o motivo; menor de idade continua so com a equipe', async () => {
  let r = { ...OK, resposta: 'Vou chamar a equipe.', passar: true, motivo: 'Quer cancelar' }; const x = monta({ usa: () => r }); await diz(x, 'm1', 'quero cancelar'); r = { ...r, motivo: 'Pediu desconto' }; x.t += 1000; await x.at.guardar(msg('m2', 'e tem desconto?'));
  assert.match(x.env[0][1], /Aguarda um pouquinho/); await x.at.responder(T, 'm2'); assert.equal(x.env.length, 2); assert.match(x.env[1][1], /Já chamei a equipe.*Aguarda/); assert.equal(x.conv().motivo, 'Pediu desconto; antes: Quer cancelar');
  await x.at.guardar(msg('m2b', 'tai?')); assert.equal(await x.at.responder(T, 'm2b'), 'a equipe ja foi chamada'); assert.equal(x.env.length, 2); assert.equal(x.conv().chamou, x.t); assert.equal(await x.at.responder(T, 'm2b'), 'nao enviada');
  const y = monta({ adulto: false }); await diz(y, 'm1', 'oi'); await diz(y, 'm2', 'tenho 15'); const n = y.env.length; await diz(y, 'm3', 'quais os horários?'); assert.equal(y.env.length, n); assert.equal(y.ia.length, 0);
});
const PASSA = { ...OK, resposta: 'Vou chamar a equipe.', passar: true, motivo: 'Quer cancelar' };
test('ninguem da equipe respondeu em 5 minutos: a Duda reassume e responde o que ficou parado', async () => {
  let r = PASSA; const x = monta({ usa: () => r }); await diz(x, 'm1', 'quero cancelar'); await diz(x, 'm2', 'consegue ver?'); await x.at.guardar(msg('m3', 'está me ouvindo?')); await x.at.responder(T, 'm3'); assert.equal(x.env.length, 2);
  x.t += 4 * 60e3; assert.equal(await x.at.vigiar(T), ''); assert.equal(x.env.length, 2);
  r = { ...OK, resposta: 'Estou aqui, sim!' }; x.t += 61e3; assert.equal(await x.at.vigiar(T), 'respondida'); assert.equal(x.env.length, 3); assert.match(x.env[2][1], /Estou aqui/); assert.match(x.ia.at(-1).estado, /reassumiu/);
  assert.equal(x.conv().espera, true); assert.match(x.conv().motivo, /Quer cancelar/); x.t += 6 * 60e3; assert.equal(await x.at.vigiar(T), ''); assert.equal(x.env.length, 3); // uma vez so; o pedido continua marcado
});
test('reassumir: a IA ainda quer passar, ou a pessoa ficou esperando calada: recado proprio, sem novo aviso', async () => {
  for (const cala of [false, true]) { const x = monta({ r: PASSA }); await diz(x, 'm1', 'quero cancelar'); if (!cala) { await diz(x, 'm2', 'consegue ver?'); await x.at.guardar(msg('m3', 'está me ouvindo?')); await x.at.responder(T, 'm3'); }
    const n = x.env.length; x.t += 5 * 60e3; await x.at.vigiar(T); assert.equal(x.env.length, n + 1); assert.match(x.env[n][1], /ainda não conseguiu te responder/); assert.equal(x.conv().espera, true); await x.at.vigiar(T); assert.equal(x.env.length, n + 1); }
});
test('devolvida pela tela: responde na hora o que ficou pendente, uma vez', async () => {
  const volta = { st: 'ia', ate: 0, nunca: false, motivo: '', espera: false, vigia: true };
  const x = monta(); await diz(x, 'm1', 'quanto custa?'); await x.at.guardar(msg('e1', 'Já te falo', 'equipe')); await x.at.guardar(msg('m2', 'está aí?')); assert.equal(await x.at.responder(T, 'm2'), 'com a equipe'); const n = x.env.length;
  x.t += 20 * 60e3; assert.equal(x.at.venceu(x.conv()), false); assert.equal(await x.at.vigiar(T), ''); // a equipe esta na conversa: nao interrompe
  Object.assign(x.conv(), volta); assert.equal(x.at.venceu(x.conv()), true); assert.equal(await x.at.vigiar(T), 'respondida'); assert.equal(x.env.length, n + 1); assert.equal(await x.at.vigiar(T), '');
  Object.assign(x.conv(), volta); assert.equal(await x.at.vigiar(T), ''); assert.equal(x.env.length, n + 1); // nada pendente: nao manda nada
  /* conversa muda da versao anterior: ja reservada (resp) e sem resposta */
  const y = monta(); y.db.D['conversas/' + T] = { ...volta, adulto: true, chat: 'c', tel: T, resp: 'v1', msgs: [{ id: 'v1', de: 'cliente', txt: 'Tai?', em: y.t - 600e3 }] }; assert.equal(await y.at.vigiar(T), 'respondida'); assert.equal(y.env.length, 1);
});
test('reassumir nunca vale para menor de idade nem para contato so da equipe', async () => {
  for (const z of [{ menor: true }, { nunca: true }]) { const x = monta({ r: PASSA }); await diz(x, 'm1', 'quero cancelar'); Object.assign(x.conv(), z); const n = x.env.length; x.t += 6 * 60e3; assert.equal(await x.at.vigiar(T), ''); assert.equal(x.env.length, n); assert.equal(x.conv().vigia, false); }
});
test('falha da IA: a pessoa recebe o aviso para aguardar e depois a resposta', async () => {
  let cai = true; const x = monta({ usa: () => { if (cai) throw new Error('fora do ar'); return { ...OK, resposta: 'Voltei!' }; } }); await x.at.guardar(msg('m1', 'tem estacionamento?')); await assert.rejects(x.at.responder(T, 'm1')); assert.match(x.env[0][1], /Aguarda/);
  cai = false; x.t += 5 * 60e3; assert.equal(await x.at.vigiar(T), 'respondida'); assert.match(x.env.at(-1)[1], /Voltei/);
});
test('falha passageira da IA: tenta de novo antes de chamar a equipe', async () => {
  let n = 0; const x = monta({ usa: () => { if (!n++) throw new Error('caiu'); return OK; } }); assert.equal(await diz(x, 'm1', 'tem estacionamento?'), OK.resposta + '\n\nE como posso te chamar?'); assert.equal(n, 2); assert.equal(x.conv().st, 'ia');
});
test('interessado vira oportunidade uma vez; aluno nao vira', async () => {
  const r = { ...OK, interessado: true }, x = monta({ r }); await x.at.guardar(msg('m1')); await x.at.responder(T, 'm1'); await x.at.guardar(msg('m2')); await x.at.responder(T, 'm2');
  const l = Object.entries(x.db.D).filter(([k]) => k.startsWith('leads/')); assert.equal(l.length, 1); assert.equal(l[0][1].tel, '27999990000'); assert.equal(l[0][1].origem, 'WhatsApp');
  const y = monta({ r, extra: { 'clientes/c1': { telefone: '27999990000' } } }); await y.at.guardar(msg('m1')); await y.at.responder(T, 'm1');
  assert.match(y.ia[0].estado, /número reconhecido/); assert(!Object.keys(y.db.D).some(k => k.startsWith('leads/')));
});
const CPF = '52998224725', DADOS = { nome: 'joana  lima', cpf: '529.982.247-25', nascimento: '1990-03-05', email: '' };
/* roda as ferramentas pela conversa, como a IA faria; devolve o que cada uma respondeu */
async function conversa(x, id, ...usos) {
  const out = []; x.usa = async usar => { for (const [n, d] of usos) out.push(await usar(n, d || {}).then(z => z.fim ? 'FICHA ' + z.fim : z).catch(e => { if (!e.publico) throw e; return 'ERRO ' + e.message; })); return { ...OK, resposta: 'Certo! ' + (out.join(' ').match(/https:\/\/checkout\S+/)?.[0] || ''), fontes: out }; };
  await x.at.guardar(msg(id, 'quero me matricular, meu cpf é ' + DADOS.cpf)); await x.at.responder(T, id); return out;
}
/* mensagem do cliente respondida; devolve o texto enviado */
const diz = async (x, id, t) => { await x.at.guardar(msg(id, t)); const n = x.env.length; await x.at.responder(T, id); return x.env.length > n ? x.env.at(-1)[1] : ''; };
const comUso = o => { const x = monta({ ...o, usa: (u, a) => x.usa(u, a) }); return x; };
test('experimental: a Duda mostra os horarios, mas nao marca', async () => {
  const x = comUso(), [h, m, k] = await conversa(x, 'm1', ['ver_horarios_experimental', { modalidade: 'cross' }], ['ver_horarios_experimental', { modalidade: 'musculacao' }], ['marcar_experimental', { data: '2026-12-28', aula: 'a1', hora: '18:30' }]);
  assert.match(h, /segunda 28\/12\/2026 \| data 2026-12-28 \| turma a1 \| hora 18:30/); assert.match(m, /sexta 25\/12\/2026 .*chegada das 14:30 às 15:30/); assert.match(k, /desconhecida/); assert(!Object.keys(x.db.D).some(k => k.startsWith('agenda/')));
  assert.match((await conversa(comUso(), 'm1', ['ver_horarios_experimental', { modalidade: 'HYROX' }]))[0], /agendar\//);
});
test('o caso real: experimental para a esposa. Manda o link, nao marca e nao diz que marcou', async () => {
  let r; const x = monta({ usa: () => r }); Object.assign(x.conv(), { cad: { cid: 'c9', nome: 'Carlos Souza' }, chamar: 'Carlos' });
  assert.match(await diz(x, 'm1', 'Minha esposa quer marcar uma aula experimental'), /agendar\/\?de=whatsapp[^]*encaminhar o link pra pessoa ou abrir e preencher com os dados dela/); assert.equal(x.ia.length, 0);
  r = { ...OK, resposta: 'Prontinho, aula de Cross marcada para amanhã, dia 28, às 16h! É só pedir pra ela chegar uns 10 minutinhos antes, tá bom?' };
  const t = await diz(x, 'm2', 'Quero marcar amanha as 16h'); assert.match(t, /agendar\/\?de=whatsapp/); assert.match(t, /encaminhar/); assert.doesNotMatch(t, /marcada|Prontinho/); assert.match(x.ia.at(-1).estado, /outra pessoa/); assert(!Object.keys(x.db.D).some(k => k.startsWith('agenda/')));
});
test('aula marcada pelo link: a Duda pode confirmar, porque esta no sistema', async () => {
  const lead = h => ({ 'leads/l1': { tel: '27999990000', aulas: { a: { data: '2026-12-28', hora: h, mod: 'cross', aula: 'a1' }, b: { data: '2026-12-29', hora: '07:00', mod: 'cross', aula: 'a1', cancel: true } } } }), r = { ...OK, resposta: 'Sim, sua aula está marcada para segunda, dia 28, às 18:30.' };
  const x = monta({ r, extra: lead('18:30') }); assert.match(await diz(x, 'm1', 'minha aula ficou marcada?'), /está marcada para segunda/); assert.match(x.ia[0].estado, /confirmada pelo sistema: Cross, 28\/12\/2026 às 18:30\./);
  const y = monta({ r, extra: lead('16:00') }); assert.doesNotMatch(await diz(y, 'm1', 'minha aula ficou marcada?'), /18:30/);
});
test('outra pessoa: matricula, dados e treino nao usam o cadastro de quem escreve', async () => {
  const x = comUso({ extra: ALUNO() }); x.usa = async u => { x.o = []; for (const [n, d] of [['iniciar_matricula', { plano: 'p1' }], ['meus_dados', { assunto: 'plano' }], ['trocar_treino', {}]]) x.o.push(await u(n, d).then(z => 'FOI ' + JSON.stringify(z), e => { if (!e.publico) throw e; return e.message; })); return OK; };
  await diz(x, 'm1', 'quero matricular minha esposa'); for (const m of x.o) assert.match(m, /próprio WhatsApp/); assert(!x.conv().ficha);
  await diz(x, 'm2', 'quero trocar o treino da minha esposa'); assert.equal(x.ia.length, 2); assert(!x.conv().ficha);
  const y = comUso(); await conversa(y, 'm1', ['iniciar_matricula', { plano: 'p1' }]); assert(y.conv().ficha); assert.match(await diz(y, 'm2', 'é pra minha mãe'), /outra pessoa/); assert.equal(y.conv().ficha, null);
  const z = comUso({ extra: {} }); Object.assign(z.conv(), { cad: { cid: 'c9', nome: 'Carlos Souza' } }); assert.match((await conversa(z, 'm1', ['iniciar_matricula', { plano: 'p1' }]))[0], /FICHA .*no cadastro de Carlos Souza:\nhttps:\/\/checkout/);
});
test('a IA nao confirma o que o sistema nao fez', async () => {
  for (const [r, t, e] of [['Pronto, cancelei sua matrícula!', 'cancela pra mim', /Aguarda/], ['Seu pagamento foi aprovado!', 'paguei', /Aguarda/], ['Vou confirmar com a equipe e já te falo.', 'tem armário?', /Vou confirmar com a equipe/]]) {
    const x = monta({ r: { ...OK, resposta: r } }); assert.match(await diz(x, 'm1', t), e, r); assert.equal(x.conv().espera, true, r);
  }
});
test('matricula: o sistema recolhe os dados sem a IA, gera link, confere e da as boas-vindas uma vez so', async () => {
  const x = comUso(), r = await conversa(x, 'm1', ['conferir_pagamento'], ['cadastrar', DADOS], ['iniciar_matricula', { plano: 'p2' }], ['iniciar_matricula', { plano: 'p1' }]);
  assert.match(r[0], /Nenhum link/); assert.match(r[1], /desconhecida/); assert.match(r[2], /não encontrado/); assert.match(r[3], /Cross 3x, R\$ 1\.189,90.*[^]*nome completo/); const n = x.ia.length;
  assert.match(await diz(x, 'm2', 'joana lima'), /CPF\?/); assert.match(await diz(x, 'm3', '529.982.247-24'), /não confere/); assert.match(await diz(x, 'm4', '529.982.247-25'), /nascimento/); assert.match(await diz(x, 'm5', '5/3/1991'), /e-mail/); assert.match(await diz(x, 'm6', 'pular'), /CPF: 529\.982\.247-25\nNascimento: 05\/03\/1991\nE-mail: não informado/);
  assert.match(await diz(x, 'm7', 'não'), /O que precisa/); assert.match(await diz(x, 'm8', 'o nascimento é 05/03/1990'), /05\/03\/1990/); assert(!Object.keys(x.db.D).some(k => k.startsWith('clientes/'))); assert.match(await diz(x, 'm9', 'Sim, tudo certo'), /https:\/\/checkout/); assert.equal(x.ia.length, n);
  const [k, c] = Object.entries(x.db.D).find(([q]) => q.startsWith('clientes/')); assert.deepEqual([c.nome, c.cpf, c.telefone, c.nascimento], ['JOANA LIMA', CPF, '27999990000', '1990-03-05']);
  assert.deepEqual(x.cob, { cid: k.slice(9), planoId: 'p1', conv: T }); assert.doesNotMatch(JSON.stringify(x.conv().msgs), /529\.?982\.?247-?25/); assert.equal(x.conv().ficha, null);
  await conversa(x, 'n1'); assert.doesNotMatch(JSON.stringify([x.ia.at(-1).msgs, x.ia.at(-1).estado]), /joana|529|1990|1991/i); x.env.length = 1;
  x.db.D['pagamentos/mt1'] = { st: 'aguardando', avisado: false, conv: T, plano: 'Cross 3x', fim: '2027-01-25' }; assert.equal(await x.at.boasVindas('mt1'), 'nada a avisar'); x.db.D['pagamentos/mt1'].st = 'pago'; x.mt.pg = 'pago';
  assert.equal(await x.at.boasVindas('mt1'), 'avisado'); assert.equal(await x.at.boasVindas('mt1'), 'nada a avisar'); assert.equal(x.env.length, 4); assert.match(x.env[1][1], /aprovado, Joana! .*25\/01\/2027/); assert.match(x.env[2][1], /\/aluno\/[^]*Login:[^]*CPF[^]*Senha:[^]*05031990/); assert.match(x.env[3][1], /facial[^]*agende[^]*Treinos/);
  assert.match((await conversa(x, 'n2', ['conferir_pagamento']))[0], /aprovado/); assert.match(x.ia.at(-1).estado, /matrícula ativa/);
});
test('cadastro que precisa de gente vai para a equipe, sem contar dados de ninguem', async () => {
  assert(cpfOk(CPF)); assert(!cpfOk('52998224724')); assert(!cpfOk('11111111111'));
  const x = comUso({ extra: { 'clientes/z': { cpf: CPF, nome: 'OUTRA PESSOA', telefone: '27911110000', nascimento: '1980-01-01' } } });
  const matr = async (y, nasc) => { await conversa(y, 'm1', ['iniciar_matricula', { plano: 'p1' }]); await diz(y, 'm2', 'Joana Lima\n529.982.247-25\n' + nasc + '\njo@x.com'); return diz(y, 'm3', 'sim'); };
  assert.match(await matr(x, '05/03/1990'), /equipe/); assert.match(x.conv().motivo, /conferido/); assert.doesNotMatch(x.env.at(-1)[1], /OUTRA|2791111/); assert.equal(x.conv().st, 'equipe'); assert.equal(x.cob, undefined);
  const m = comUso(); assert.match(await matr(m, '05/03/2012'), /equipe/); assert.match(m.conv().motivo, /menor de 18/);
  const e = comUso(); await conversa(e, 'm1', ['iniciar_matricula', { plano: 'p1' }]); for (const i of [2, 3]) await diz(e, 'm' + i, 'xx'); assert.match(await diz(e, 'm4', '?!'), /Certo/); await diz(e, 'm5', '...'); assert.equal(e.conv().st, 'equipe');
});
test('ficha: pergunta no meio vai para a IA e o cadastro continua; desistir para', async () => {
  const x = comUso(); await conversa(x, 'm1', ['iniciar_matricula', { plano: 'p1' }]); x.usa = async () => ({ ...OK, resposta: 'Abre cedo.' }); assert.match(await diz(x, 'm2', 'que horas abre?'), /Abre cedo\.\n\nQuando quiser continuar a matrícula, é só me mandar o seu nome completo/); assert.match(await diz(x, 'm3', 'Joana Lima'), /CPF/); assert.match(await diz(x, 'm4', 'cancelar'), /parei/); assert.equal(x.conv().ficha, null);
});
test('calma: escolher modalidade nao comeca matricula; so quando a pessoa pede', async () => {
  for (const [t, i, r] of [['musculação', 'Qual modalidade?', false], ['quero musculação', '', false], ['gostei do plus', '', false], ['qual o valor da matrícula?', '', false], ['ainda não quero fechar', '', false], ['sim', 'Quer conhecer?', false], ['sim', 'Quer fazer a matrícula?', true], ['quero me matricular', '', true], ['quero o plus', '', true]]) assert.equal(querMatricula(t, i), r, t);
  const x = comUso(); let z; x.usa = async usar => { z = await usar('iniciar_matricula', { plano: 'p1' }); return { ...OK, resposta: 'O Cross é bem legal!' }; }; assert.match(await diz(x, 'm1', 'musculação'), /legal/); assert.match(z, /^Não comecei/); assert(!x.conv().ficha);
  x.db.D['planos/p1'].mods = ['pilates']; x.db.D['modalidades/pilates'] = { nome: 'Pilates' }; assert.match((await conversa(x, 'm2', ['iniciar_matricula', { plano: 'p1' }]))[0], /ERRO.*equipe.*Pilates/);
});
test('duvida no meio do cadastro nao vira nome, mesmo sem interrogacao', async () => {
  for (const t of ['aceita o hub', 'vocês aceitam wellhub', 'tem estacionamento', 'mas antes queria saber do pilates']) { assert(duvida(t), t); assert.deepEqual(colher(t, 'nome'), {}, t); } for (const t of ['Joana Lima', 'Teresa Costa Pinto', 'meu nome é Ana Souza']) assert(!duvida(t), t);
  const x = comUso(); await conversa(x, 'm1', ['iniciar_matricula', { plano: 'p1' }]); const n = x.ia.length; x.usa = async () => ({ ...OK, resposta: 'Aceitamos sim!' }); assert.match(await diz(x, 'm2', 'aceita o hub'), /Aceitamos sim!\n\nQuando quiser continuar a matrícula/); assert.equal(x.ia.length, n + 1); assert.equal(x.conv().ficha.passo, 'nome');
  assert.match(await diz(x, 'm3', 'pera aí'), /sem pressa/); assert.match(await diz(x, 'm4', 'Joana Lima'), /CPF/); assert.match(await diz(x, 'm5', 'e pode pagar no pix'), /Aceitamos/); assert.equal(x.conv().ficha.passo, 'cpf'); assert.match(await diz(x, 'm6', 'vou pensar'), /parei/); assert.equal(x.conv().ficha, null);
});
test('anexos: imagem e localizacao saem depois do texto; codigo inventado e ignorado; falha chama a equipe', async () => {
  const extra = { 'atendimento/config': { ...ini['atendimento/config'], endereco: 'Rua B, 2', ponto: '-20.15, -40.18' }, 'atendimentoFotos/f1': { nome: 'Planos', texto: 'Lite: R$ 120/mês', ord: 1 } }, x = monta({ extra, r: { ...OK, resposta: 'Claro! Vou te mandar a tabela. O Lite é R$ 120.', anexos: ['[anexo f1]', 'f9', 'local', 'f1'] } });
  await diz(x, 'm1', 'quais os planos e onde fica?'); assert.deepEqual(x.anx, [{ tipo: 'foto', id: 'f1', nome: 'Planos' }, { tipo: 'local', nome: 'Localização', lat: -20.15, lng: -40.18, endereco: 'Rua B, 2' }]); assert.match(x.ia[0].ctx, /\[anexo f1\] imagem "Planos"[^]*R\$ 120[^]*\[anexo local\]/); assert.match(x.ia[0].ctx, /<pilates>/);
  assert.deepEqual(x.conv().msgs.at(-1).anexos, ['Planos', 'Localização']); await diz(x, 'm2', 'e o plus?'); assert.match(x.ia[1].estado, /já mandados nesta conversa: Planos, Localização/);
  const y = monta({ extra: { 'atendimento/config': { ...extra['atendimento/config'], ponto: '', mapa: 'https://maps.app.goo.gl/abc' } }, r: { ...OK, anexos: ['local'] } }); y.anxFalha = true; await diz(y, 'm1', 'endereço'); assert.equal(y.conv().st, 'equipe'); assert.match(y.conv().motivo, /mandar: Localização/);
  const s = monta({ extra }), t = await s.at.teste({ msgs: [{ de: 'cliente', txt: 'menu' }], estado: { adulto: true } }); assert.deepEqual((await s.at.teste({ msgs: [{ de: 'cliente', txt: 'menu' }, { de: 'ia', txt: t.resposta, menu: true }, { de: 'cliente', txt: '5' }], estado: { adulto: true } })).anexos.map(a => a.tipo), ['local']);
});
test('aluno reconhecido pelo telefone: nome na saudacao, sem ir para a IA', async () => {
  const extra = { 'clientes/c1': { nome: 'JOANA DE SOUZA LIMA', telefone: '27999990000', nascimento: '1990-01-01', contratos: { k: { planoId: 'p1', plano: 'Premium', inicio: '2026-12-01', fim: '2027-01-04' } } }, 'clientes/c1/treinos/auto': { nome: 'Treino A', auto: true, lib: true, criado: '2026-12-01', validade: '2026-12-31' }, 'agenda/2026-12-28': { lista: { a: { aula: 'a1', cid: 'c1' }, b: { aula: 'a1', cid: 'outro' } } } };
  const x = comUso({ adulto: false, extra }); assert.match(await diz(x, 'm1', 'Boa tarde'), /^Boa tarde, Joana! Tudo bem\? Eu sou a Duda/); assert.equal(x.ia.length, 0);
  x.usa = async () => ({ ...OK, resposta: 'Claro, [nome]! O Cross custa R$ 1.189,90.' }); assert.match(await diz(x, 'm2', 'aqui é a Joana Lima, quanto custa?'), /^Claro, Joana! O Cross/); await diz(x, 'm3', 'e o horário?'); assert.doesNotMatch(JSON.stringify([x.ia.at(-1).msgs, x.ia.at(-1).estado]), /joana|lima|souza/i); assert.match(x.ia.at(-1).estado, /reconhecido/);
  const pede = async (id, assunto) => { x.usa = async u => { const t = await u('meus_dados', { assunto }); return { ...OK, resposta: t.fim, fontes: [t.fim] }; }; return diz(x, id, 'e o meu?'); };
  assert.match(await pede('m4', 'plano'), /Premium está ativo e vence em 04\/01\/2027 \(faltam 10 dias\)/); assert.match(await pede('m5', 'treino'), /vale até 31\/12\/2026 \(faltam 6 dias\)/); const a = await pede('m6', 'aulas'); assert.match(a, /segunda 28\/12\/2026, 18:30: Cross/); assert.equal(a.match(/28\/12/g).length, 1);
  x.usa = null; x.usa = async () => OK; await diz(x, 'm7', 'obrigada'); assert.doesNotMatch(JSON.stringify(x.ia.at(-1).msgs), /Premium|04\/01|Treino A/);
});
const ALUNO = (x = {}, tr = {}) => ({ 'planos/pm': { nome: 'Plus', valor: 150, mods: ['musc'], lim: { musc: 5 } }, 'clientes/c1': { nome: 'JOANA LIMA', telefone: '27999990000', nascimento: '1990-01-01', contratos: { k: { planoId: 'pm', plano: 'Plus', inicio: '2026-12-01', fim: '2027-01-20' } }, anam: { exp: 'atual', niv: 'b', obj: 'massa', dias: '4', foco: 'tudo', dor: ['nao'], sau: ['nao'] }, ...x },
  'clientes/c1/treinos/auto': { nome: 'Treino A', auto: true, lib: true, nivel: 'Intermediário', criado: '2026-11-20', validade: '2026-12-20', perf: { obj: 'massa', niv: 'b', ciclo: 1, dias: '4', foco: 'tudo', dor: [] }, sessoes: [{ nome: 'A', ex: [{ n: 'Supino Reto - Barra' }] }], ...tr } });
const novo = x => Object.entries(x.db.D).filter(([k]) => /c1\/treinos\/auto-/.test(k)).map(e => e[1])[0];
test('troca de treino pela conversa: pergunta, monta, grava no sistema como o app e nada de saude vai para a IA', async () => {
  const x = monta({ extra: ALUNO() }); assert.match(await diz(x, 'm1', 'quero trocar meu treino'), /Conseguiu seguir[^]*\*1\* Quase todos/); assert.match(await diz(x, 'm2', '1'), /como você achou/); assert.match(await diz(x, 'm3', 'no ponto'), /ganhar massa, 4x por semana.*corpo todo/); assert.match(await diz(x, 'm4', 'sim'), /dor ou lesão/); assert.match(await diz(x, 'm5', 'não'), /condições/);
  const f = await diz(x, 'm6', '1'); assert.match(f, /nível intermediário.*aparece no app.*hoje às 16:00.*bi-set/); assert.equal(x.ia.length, 0); const n = novo(x); assert(x.db.D['clientes/c1/treinos/auto-2026-12-25']); assert.deepEqual([n.auto, n.lib, n.conf, n.criado, n.validade, n.perf.ciclo], [true, false, false, '2026-12-25', '2027-01-24', 2]); assert.equal(n.liberaEm, '2026-12-25T19:00:00.000Z');
  const c = x.db.D['clientes/c1']; assert.equal(c.nome, 'JOANA LIMA'); assert.deepEqual([c.anam.freq, c.anam.niv, c.anam.visto], ['bem', 'b', false]); assert.equal(x.conv().ficha, null); assert.match(await diz(x, 'm7', 'quero trocar de treino'), /a caminho.*16:00/);
  await diz(x, 'm8', 'e quanto custa o Cross?'); assert.doesNotMatch(JSON.stringify(x.ia.at(-1).msgs), /massa|intermediário/);
});
test('troca: dor ou pedido antes do prazo espera o professor; nivel sobe; nao mexe em treino do professor nem de quem nao tem musculacao', async () => {
  let nq = 0; const vai = async (x, l) => { let r; for (const t of l) r = await diz(x, 'q' + ++nq, t); return r; };
  const a = monta({ extra: ALUNO() }); assert.match(await vai(a, ['quero trocar meu treino', '1', '2', 'sim', 'joelho e ombro', 'nenhuma']), /professor vai conferir.*dor/); assert.equal(novo(a).conf, true); assert.deepEqual(novo(a).perf.dor, ['j', 'o']);
  const b = monta({ extra: ALUNO({}, { validade: '2027-01-10' }) }); assert.match(await vai(b, ['quero trocar meu treino']), /vale até 10\/01\/2027[^]*professor confere/); assert.match(await vai(b, ['sim', '1', '1', 'sim', '1', '1']), /ainda está no prazo/); assert.equal(novo(b).perf.ciclo, 1); assert.deepEqual(b.db.D['clientes/c1'].anam.conf, ['troca antes do prazo']);
  const n = monta({ extra: ALUNO({}, { validade: '2027-01-10' }) }); assert.match(await vai(n, ['quero trocar meu treino', 'não']), /segue firme/); assert(!novo(n)); assert.equal(n.conv().ficha, null);
  const s = monta({ extra: ALUNO({}, { perf: { niv: 'b', ciclo: 6 } }) }); assert.match(await vai(s, ['quero trocar meu treino', '1', '2', 'sim', '1', '1']), /subiu para o nível avançado/); assert.equal(novo(s).perf.niv, 'c');
  const p = monta({ extra: ALUNO({}, { auto: false }) }); assert.match(await vai(p, ['quero trocar meu treino']), /montado direto pelo professor/); assert.equal(p.conv().st, 'equipe');
  const m = monta({ extra: { ...ALUNO(), 'planos/pm': { nome: 'Cross', valor: 1, mods: ['cross'] } } }); assert.match(await vai(m, ['quero trocar meu treino']), /não inclui musculação/);
  const d = monta({ extra: ALUNO() }); assert.match(await vai(d, ['quero trocar meu treino', '1', 'quanto custa o Cross?']), /1\.189,90[^]*continuar a troca do treino/); assert.equal(d.conv().ficha.passo, 'sent');
  const e = monta({ extra: ALUNO() }); assert.match(await vai(e, ['quero trocar meu treino, tô com dor no joelho']), /Dor no joelho[^]*Conseguiu seguir/); const w = monta(); await vai(w, ['quero trocar meu treino']); assert.equal(w.ia.length, 1); assert(!w.conv().ficha);
  const t = monta({ extra: ALUNO() }); let est = {}, msgs = []; for (const q of ['quero trocar meu treino', '1', '2', 'sim', '1', '1']) { msgs.push({ de: 'cliente', txt: q }); const r = await t.at.teste({ tel: '27999990000', msgs, estado: est }); est = r.estado; msgs.push({ de: 'ia', txt: r.resposta }); } assert.match(msgs.at(-1).txt, /Prontinho/); assert(!novo(t));
});
test('saude: o sistema responde, a IA nao recebe, urgencia chama a equipe', async () => {
  const x = monta(); assert.match(await diz(x, 'm1', 'tenho hérnia de disco, posso treinar?'), /hérnia de disco não quer dizer ficar parado/); assert.match(await diz(x, 'm2', 'e o cross, posso?'), /ficam pra depois/); assert.equal(x.ia.length, 0); assert.equal(x.conv().st, 'ia');
  const r = await diz(x, 'm3', 'tenho pressão alta também, quanto custa o Cross?'); assert.match(r, /Pressão alta e treino combinam[^]*1\.189,90/); assert.doesNotMatch(JSON.stringify([x.ia[0].msgs, x.ia[0].estado]), /h[ée]rnia|press[ãa]o/i); await diz(x, 'm4', 'e o horário?'); assert.match(JSON.stringify(x.ia[1].msgs), /1\.189,90/); assert.doesNotMatch(JSON.stringify(x.ia[1].msgs), /h[ée]rnia|press[ãa]o/i);
  const u = monta({ adulto: false }); assert.match(await diz(u, 'm1', 'tô com uma dor no peito'), /192/); assert.equal(u.conv().st, 'equipe'); assert.match(u.conv().motivo, /URGENTE/); assert.equal(u.ia.length, 0);
  const o = monta(); await diz(o, 'm1', 'tô com dor'); assert.match(await diz(o, 'm2', 'no ombro, faz uma semana'), /dor no ombro/); const f = comUso(); await conversa(f, 'm1', ['iniciar_matricula', { plano: 'p1' }]); assert.match(await diz(f, 'm2', 'tenho asma'), /bombinha[^]*continuar a matrícula/); assert.equal(f.conv().ficha.passo, 'nome');
  const q = monta({ extra: ALUNO() }); assert.match(await diz(q, 'm1', 'meu joelho dói'), /quero trocar meu treino/);
  const c = monta({ r: null }); assert.match(await diz(c, 'm1', 'tenho asma, qual o valor?'), /bombinha[^]*equipe/); assert.equal(c.conv().st, 'equipe');
});
test('dados do cadastro so com um cadastro, de maior de idade', async () => {
  const c = (nome, n) => ({ nome, telefone: '27999990000', nascimento: n }), tenta = async extra => { const x = comUso({ extra }); return [(await conversa(x, 'm1', ['meus_dados', { assunto: 'plano' }]))[0], x]; };
  const [a, x] = await tenta({ 'clientes/a': c('Ana Lima', '1980-01-01'), 'clientes/b': c('Bia Lima', '2012-01-01') }); assert.match(a, /^ERRO/); assert.match(x.ia[0].estado, /mais de um cadastro/); assert.match((await tenta({}))[0], /^ERRO/); assert.match((await tenta({ 'clientes/b': c('Bia Lima', '2012-01-01') }))[0], /^ERRO/);
  const s = monta({ extra: { 'clientes/a': c('Ana Lima', '1980-01-01') } }); assert.match((await s.at.teste({ tel: '(27) 99999-0000', msgs: [{ de: 'cliente', txt: 'oi' }] })).resposta, /, Ana!/);
});
test('textos do plano e do treino', () => {
  const D = '2026-12-25', k = x => ({ contratos: { a: { planoId: 'p', plano: 'Lite', fim: '2026-12-27', ...x } } });
  assert.match(textoPlano(k(), D), /faltam 2 dias[^]*renovar pelo app/); assert.match(textoPlano(k({ fim: '2026-12-20' }), D), /venceu em 20\/12\/2026 \(faz 5 dias\)/); assert.match(textoPlano(k({ fim: '2026-11-01' }), D), /Não achei/); assert.match(textoPlano(k({ susp: [{ ini: '2026-12-01', fim: '2026-12-26' }] }), D), /suspenso até 26/); assert.match(textoPlano(k({ cancelado: { data: '2026-12-20' } }), D), /Não achei/); assert.match(textoPlano(k({ fim: '2026-12-26', cancelado: { data: '2026-12-27', prog: true } }), D), /encerramento programado para 26\/12\/2026\.$/); assert.match(textoPlano({ origem: 'Wellhub' }, D), /Wellhub/);
  const r = textoPlano({ contratos: { a: { planoId: 'p', plano: 'Lite', fim: '2026-12-27' }, b: { planoId: 'p', plano: 'Lite', inicio: '2026-12-27', fim: '2027-01-27' } } }, D); assert.match(r, /27\/01\/2027/); assert.doesNotMatch(r, /27\/12/);
  assert.match(textoTreino([['x', { nome: 'B', validade: '2026-12-20', auto: true, lib: true }]], D, D), /Já dá pra trocar: peça a troca aqui comigo ou no app/); assert.match(textoTreino([['x', { nome: 'B', auto: true, lib: false, conf: true }]], D, D), /sendo preparado/); assert.match(textoTreino([], D, D), /Não achei/); assert.equal(semNome('Oi, sou a JOANA lima, da Limeira', 'Joana de Lima'), 'Oi, sou a [nome], da Limeira');
});
test('aprende com a equipe: vira sugestao sem dados pessoais, e so entra depois de aprovada', async () => {
  const pas = { ...OK, resposta: 'Vou chamar a equipe.', passar: true, motivo: 'Não sabe' }, x = monta({ r: pas }); let n = 0; const eq = async t => { const m = msg('e' + ++n, t, 'equipe'); await x.at.guardar(m); return x.at.aprender(m); }, sug = () => Object.entries(x.db.D).filter(([k]) => k.startsWith('atendimentoAprender/')).map(a => a[1]);
  await diz(x, 'm1', 'Aqui é a Joana, tem bicicletário? meu zap é 27 99999-0000'); assert.equal(await eq('Tem sim, Joana! Fica do lado da recepção.'), true); assert.equal(await eq('Só trazer o cadeado.'), true); assert.equal(sug().length, 1); assert.deepEqual([sug()[0].q, sug()[0].r, sug()[0].st], ['Aqui é a [nome], tem bicicletário? meu zap é [número]', 'Tem sim, [nome]! Fica do lado da recepção.\nSó trazer o cadeado.', 'novo']);
  const y = monta({ extra: { 'atendimentoAprender/a': { q: 'tem bicicletário?', r: 'Tem, do lado da recepção.', st: 'ok' }, 'atendimentoAprender/b': { q: 'desconto?', r: 'Dou R$ 10 pra você', st: 'novo' } } }); await diz(y, 'm1', 'oi, tem bicicletário?'); assert.match(y.ia[0].ctx, /do lado da recepção/); assert.doesNotMatch(y.ia[0].ctx, /R\$ 10 pra/);
  const z = monta({ adulto: false }); await diz(z, 'm1', 'oi'); await diz(z, 'm2', 'tenho 15'); const e = msg('e1', 'Oi! Pede pro seu responsável me chamar aqui.', 'equipe'); await z.at.guardar(e); assert.equal(await z.at.aprender(e), false); const w = monta(); await diz(w, 'm1', 'preço?'); const v = msg('e1', 'Oi, aqui é o professor da academia.', 'equipe'); await w.at.guardar(v); assert.equal(await w.at.aprender(v), false);
});
test('colhe dados soltos e esconde dados pessoais da IA', () => {
  assert.deepEqual(colher('me chamo Ana Souza', 'nome'), { nome: 'Ana Souza' }); assert.deepEqual(colher('quero saber o preço', 'nome'), {}); assert.deepEqual(colher('31/02/1990', 'nascimento'), {}); assert.deepEqual(colher('05031990', 'nascimento'), { nascimento: '1990-03-05' }); assert.deepEqual(colher('não tenho', 'email'), { email: '' });
  assert.equal(esconde('sou 529.982.247-25, ana@x.com, 05/03/1990, (27) 99999-0000'), 'sou [número], [e-mail], [data], [número]'); assert.equal(esconde('R$ 189,90 às 18:30 dia 28/12'), 'R$ 189,90 às 18:30 dia 28/12');
});
test('menu de 1 a 6 responde sem a IA; numero solto fora do menu vai para a IA', async () => {
  const x = monta({ extra: { 'atendimento/config': { ...ini['atendimento/config'], endereco: 'Rua A, 1', funciona: 'seg a sex, 5h às 22h' } } }); assert.match(await diz(x, 'm1', 'Oi, boa tarde!'), /^Boa tarde! Tudo bem\? Eu sou a Duda, assistente virtual[^*]*$/); assert.match(await diz(x, 'm1b', 'menu'), /\*6\*/);
  assert.match(await diz(x, 'm2', '1'), /5h às 22h[^]*\*Cross\*\nseg, qua: 18:30-19:20/); const p = await diz(x, 'm3', '2'); assert.match(p, /Cross 3x\*: R\$ 1\.189,90/); assert.doesNotMatch(p, /secreto/); assert.match(await diz(x, 'm4', '5'), /Rua A, 1/); assert.match(await diz(x, 'm5', '4'), /HYROX.*R\$ 20,00/); assert.equal(x.ia.length, 0);
  await diz(x, 'm6', '3'); assert.equal(x.ia.length, 1); assert.equal(await diz(x, 'm7', 'oi'), 'Oi! Tudo bem? Como posso te ajudar?'); await diz(x, 'm7b', 'tudo bem'); assert.equal(x.ia.length, 2); await diz(x, 'm8', 'menu'); assert.match(await diz(x, 'm9', '6'), /equipe/); assert.equal(x.conv().st, 'equipe'); assert.equal(x.ia.length, 2);
});
test('nome da assistente vem da tela', async () => {
  const x = monta({ extra: { 'atendimento/config': { ...ini['atendimento/config'], nome: 'Bia' } } }); assert.match(await diz(x, 'm1', 'oi'), /Eu sou a Bia,/); await diz(x, 'm2', 'quanto custa?'); assert.match(x.ia[0].ctx, /^Seu nome: Bia,/);
});
test('limite gratis acabou: menu segura a conversa e a equipe e avisada', async () => {
  const x = comUso(); x.usa = async () => { throw Object.assign(new Error('limite'), { cota: true, publico: true }); };
  assert.match(await diz(x, 'm1', 'vocês têm bicicleta?'), /avisei a equipe[^]*\*1\*/); assert.deepEqual([x.conv().st, x.conv().espera], ['ia', true]); assert.match(x.conv().motivo, /limite grátis/); assert.match(await diz(x, 'm2', '2'), /planos/); await diz(x, 'm3', 'e esteira?'); await diz(x, 'm4', 'e bola?'); assert.equal(x.conv().st, 'equipe');
});
test('contato marcado para nunca responder', async () => {
  const x = monta(); x.db.D['conversas/' + T] = { adulto: true, st: 'equipe', nunca: true, ate: x.t + 3e12, msgs: [] }; await x.at.guardar(msg('e', 'oi', 'equipe')); await x.at.guardar(msg('m1')); assert.equal(await x.at.responder(T, 'm1'), 'com a equipe'); assert(!x.conv().espera); assert(x.conv().ate > x.t + 2e12);
});
test('idade: pergunta antes da IA, e so o maior de 18 chega nela', async () => {
  for (const [t, r] of [['sim', 'adulto'], ['Sim, mas não sei o preço', 'adulto'], ['não', 'menor'], ['tenho 17', 'menor'], ['16', 'menor'], ['não, tenho 20', 'adulto'], ['sou menor', 'menor'], ['tenho não', 'menor'], ['tenho', 'adulto'], ['quanto custa', '']]) assert.equal(lerIdade(t), r, t); assert.equal(seDiz('tenho 10 anos de treino'), ''); assert.equal(seDiz('minha filha tem 12 anos'), '');
  const x = monta({ adulto: false }); assert.match(await diz(x, 'm1', 'Quanto custa o cross?'), /assistente virtual[^]*me fala o seu nome e a sua idade, por favor\?$/); assert.equal(x.ia.length, 0); assert.match(await diz(x, 'm2', 'oxe'), /não entendi/); assert.match(await diz(x, 'm3', '32'), /1\.189,90/); assert.equal(x.ia.length, 1); assert.match(x.ia[0].estado, /acabou de confirmar/); assert.equal(x.conv().adulto, true);
  await diz(x, 'm4', 'e o horário?'); assert.doesNotMatch(x.ia[1].estado, /confirmar/); assert.match(await diz(x, 'm5', 'é que eu tenho 15 anos'), /equipe/); assert.equal(x.ia.length, 2); assert.equal(x.conv().menor, true); x.t += 20 * 3600e3; assert.equal(await diz(x, 'm6', 'oi?'), ''); assert.deepEqual([x.conv().st, x.conv().espera, x.ia.length], ['equipe', true, 2]);
  const y = monta({ adulto: false }); await diz(y, 'm1', 'oi'); assert.equal(await diz(y, 'm2', '32'), 'Certo! Como posso te chamar?'); assert.equal(await diz(y, 'm2a', 'Ana Paula'), 'Prazer, Ana! Você já é aluno da 3REX ou quer conhecer a academia?'); assert.equal(y.conv().chamar, 'Ana Paula'); await diz(y, 'm2b', 'menu'); assert.match(await diz(y, 'm3', '2'), /Cross 3x/); assert.equal(y.ia.length, 0);
  const z = monta({ adulto: false }); await diz(z, 'm1', 'oi'); assert.match(await diz(z, 'm2', '15'), /^Valeu por avisar! Como você é menor de idade, vou passar o seu atendimento pra alguém da nossa equipe/); assert.equal(z.conv().motivo, 'Menor de 18 anos'); assert.equal(z.ia.length, 0); const w = monta({ adulto: false }); for (const i of [1, 2, 3]) await diz(w, 'm' + i, 'bla'); assert.equal(w.conv().st, 'equipe'); assert.equal(w.ia.length, 0);
});
test('idade pelo cadastro: aluno maior nao e perguntado; menor vai direto para a equipe', async () => {
  const c = n => ({ telefone: '27999990000', nascimento: n }), a = monta({ adulto: false, extra: { 'clientes/a': c('1990-01-01') } }); assert.match(await diz(a, 'm1', 'preço?'), /1\.189/);
  const b = monta({ adulto: false, extra: { 'clientes/a': c('2012-01-01') } }); assert.match(await diz(b, 'm1', 'preço?'), /avisei a equipe/); assert.deepEqual([b.conv().st, b.conv().menor, b.conv().espera, b.ia.length], ['equipe', true, true, 0]); assert.equal(await diz(b, 'm2', 'alô'), '');
  Object.assign(b.db.D['conversas/' + T], { st: 'ia', ate: 0, menor: false, adulto: true }); assert.match(await diz(b, 'm3', 'preço?'), /1\.189/); const d = monta({ adulto: false, extra: { 'clientes/a': c('2012-01-01'), 'clientes/b': c('1980-01-01') } }); assert.match(await diz(d, 'm1', 'preço?'), /sua idade/);
});
test('teste da tela nao grava nada e guarda o andamento', async () => {
  const x = comUso(), antes = JSON.stringify(x.db.D); let out;
  x.usa = async u => { const t = await u('iniciar_matricula', { plano: 'p1' }); return { ...OK, resposta: t.fim, fontes: [t.fim] }; }; let r, estado = { adulto: true }; const msgs = [];
  for (const t of ['quero me matricular', 'Joana Lima', CPF, '05/03/1990', 'pular', 'sim']) { msgs.push({ de: 'cliente', txt: t }); r = await x.at.teste({ msgs, estado }); estado = r.estado; msgs.push({ de: 'ia', txt: r.resposta, menu: r.menu, priv: r.priv }); }
  assert.match(r.resposta, /link-de-teste/); assert.equal(estado.ficha, null); assert.equal(JSON.stringify(x.db.D), antes); assert.equal(x.env.length, 0); assert.equal(estado.cad.nome, 'Joana Lima'); assert.equal(r.fontes, undefined); await assert.rejects(x.at.teste({ msgs: [] }), /Escreva/);
});
test('pedido real do SDK a um servidor de mentira', async t => {
  let Anthropic; try { Anthropic = require('@anthropic-ai/sdk'); } catch { return t.skip('SDK nao instalado'); }
  let ped, fila = [], fim = 'end_turn', texto = JSON.stringify(OK);
  const s = http.createServer((q, r) => { let b = ''; q.on('data', d => b += d).on('end', () => { ped = { url: q.url, beta: q.headers['anthropic-beta'], ...JSON.parse(b) }; r.setHeader('content-type', 'application/json'); r.end(JSON.stringify({ id: 'm', type: 'message', role: 'assistant', model: 'x', stop_reason: fila[0] ? 'tool_use' : fim, content: [{ type: 'thinking', thinking: '', signature: 'x' }, fila.shift() || { type: 'text', text: texto }], usage: { input_tokens: 1, output_tokens: 1 } })); }); });
  await new Promise(f => s.listen(0, f)); t.after(() => s.close());
  const usos = [], ia = criarIA(new Anthropic({ apiKey: 'teste', baseURL: 'http://127.0.0.1:' + s.address().port, maxRetries: 0 })), a = { ctx: 'CTX', agora: 'sexta', estado: 'novo', usar: async (n, d) => { usos.push([n, d]); if (n === 'iniciar_matricula') throw Object.assign(new Error('CPF inválido'), { publico: true }); return 'ok'; }, msgs: [{ de: 'ia', txt: 'solta' }, { de: 'cliente', txt: 'oi' }, { de: 'equipe', txt: 'olá' }, { de: 'cliente', txt: 'preço?' }] };
  assert.deepEqual(await ia(a), { ...OK, anexos: [], fontes: [] }); assert.equal(ped.tools.length, 5); assert(ped.tools.every(x => x.strict)); assert.deepEqual(ped.messages.map(m => m.role), ['user', 'assistant', 'user']); assert.match(ped.beta, /server-side-fallback/); assert.equal(ped.output_config.format.type, 'json_schema'); assert.match(ped.system[0].text, /CTX$/);
  fim = 'refusal'; assert.equal(await ia(a), null); fim = 'end_turn'; texto = '{"resposta":'; assert.equal(await ia(a), null);
  fila = [{ type: 'tool_use', id: 't1', name: 'iniciar_matricula', input: { plano: '1' } }, { type: 'tool_use', id: 't2', name: 'conferir_pagamento', input: {} }]; texto = JSON.stringify(OK);
  assert.deepEqual((await ia(a)).fontes, ['CPF inválido', 'ok']); assert.deepEqual(usos.map(u => u[0]), ['iniciar_matricula', 'conferir_pagamento']); assert.equal(ped.messages.at(-3).content[0].is_error, true); assert.equal(ped.messages.at(-1).content[0].tool_use_id, 't2'); assert.equal(ped.messages.at(-2).content[0].type, 'thinking');
});
test('so responde o que perguntaram: tira convite do fim, menos de quem tocou no assunto', () => {
  const c = (...t) => t.map(x => ({ de: 'cliente', txt: x })), s = (r, t, ...antes) => semConvite(r, t, c(...antes, t));
  assert.equal(s('Legal! Com o Wellhub vale o Basic+. Quer vir conhecer a academia ou fazer uma aula experimental?', 'todas', 'aceitam wellhub?'), 'Legal! Com o Wellhub vale o Basic+.');
  assert.equal(s('Temos sim 😊 Tem alguma dúvida sobre a academia ou quer conferir o pagamento da sua matrícula?', 'tem estacionamento?'), 'Temos sim 😊');
  for (const [r, t, a] of [['Aceitamos sim! Me conta, qual modalidade você quer?', 'quais os horários?', ''], ['Temos! Quer marcar uma aula experimental?', 'sim', 'dá pra experimentar?'], ['Quer fazer uma aula experimental?', 'oi moça', ''], ['Abre às 5:00. Tem estacionamento também.', 'que horas abre?', '']]) assert.equal(s(r, t, a), r);
  assert.equal(s('Aceitamos o Basic+. Quer fazer uma aula experimental?', 'e com wellhub?', 'quero experimentar'), 'Aceitamos o Basic+.');
});
test('idade escrita: numero, por extenso, ano ou data; na duvida, pergunta de novo', () => {
  const D = '2026-12-27';
  for (const [r, l] of [['adulto', ['32', '32 anos', 'tenho 32', 'Tenho 32 anos, quanto custa?', 'trinta e dois', 'tenho trinta e dois anos', 'vinte', 'dezoito', '18', 'sim, 45', '05/03/1990', '5/3/90', 'nasci em 1990', '1990', 'sou de 90', '5 de março de 1990', '27/12/2008', 'vou fazer 19', 'sou de maior', 'maior de 18', 'sou adulto', 'tenho mais de 18', 'Tenho 18 anos ou mais', '32 e vc?']],
    ['menor', ['15', 'quinze', 'tenho dezesseis anos', '17 anos', 'sim, tenho 17', '28/12/2008', '2012', 'nasci em 2011', 'vou fazer 18', 'faço 18 mês que vem', 'não tenho 18', 'ainda não', 'tenho 9 anos', 'Sou menor de 18 anos']],
    ['', ['2008', 'tenho 2 filhos', 'tenho um filho de 10', 'meu filho tem 15 anos', 'tenho medo', 'não entendi', 'não sei', 'quanto custa', '200', '18:30', 'R$ 120', 'sou aluno', 'treino há 5 anos', 'oxe', 'qual o menor preço?', '32/50/1990']]]) for (const t of l) assert.equal(lerIdade(t, D), r, t);
  for (const t of ['tenho 10 anos de treino', 'estou com 6 anos parado', 'fiz 12 anos de muay thai', '05/03/2015', 'tenho 32']) assert.equal(seDiz(t, D), '', t); assert.equal(seDiz('nasci em 2011', D), 'menor'); assert.equal(seDiz('tenho quinze anos', D), 'menor');
});
test('le o nome so quando e nome', () => {
  for (const [t, r] of [['Ana', 'Ana'], ['ana paula', 'ana paula'], ['Me chamo Carlos, quanto custa?', 'Carlos'], ['sou o João', 'João'], ['oi, sou a Maria Clara', 'Maria Clara'], ['Pode me chamar de Bia', 'Bia'], ['aqui é o Pedro da Silva', 'Pedro da Silva'], ['Joana, quanto custa?', 'Joana'], ['João e quero saber o preço', '']]) assert.equal(lerNome(t, true, 'Joana'), r, t);
  for (const t of ['sim', 'quanto custa?', 'não quero dizer', 'pra que?', 'Legal, quanto custa?', 'musculação', 'sou aluno', 'sou a mãe da Ana', 'obrigado', 'ok', '27 99999-0000', 'kkkk']) assert.equal(lerNome(t, true, 'Joana'), '', t);
  assert.equal(lerNome('Ana', false), ''); assert.equal(lerNome('meu nome é Ana', false), 'Ana');
});
test('pergunta o nome uma vez, responde a duvida antes e nao manda o nome para a IA', async () => {
  const x = monta({ r: { ...OK, resposta: 'Temos sim, [nome].' } }); assert.equal(await diz(x, 'm1', 'tem estacionamento?'), 'Temos sim.\n\nE como posso te chamar?'); assert.equal(await diz(x, 'm2', 'Carlos Souza'), 'Prazer, Carlos! Se surgir outra dúvida, é só mandar por aqui.'); assert.equal(x.ia.length, 1);
  assert.equal(await diz(x, 'm3', 'aqui o Carlos de novo, tem chuveiro?'), 'Temos sim, Carlos.'); assert.doesNotMatch(JSON.stringify(x.ia), /Carlos|Souza/); assert.match(x.ia[1].estado, /nome dela é conhecido/); assert.match(await diz(x, 'm4', 'oi'), /^Oi, Carlos!/);
  const y = monta(); await diz(y, 'm1', 'tem estacionamento?'); assert.equal(await diz(y, 'm2', 'e chuveiro?'), OK.resposta); assert.equal(y.conv().chamar, undefined); // nao disse: segue sem insistir
  const z = monta({ extra: ALUNO() }); assert.doesNotMatch(await diz(z, 'm1', 'tem estacionamento?'), /te chamar/); const w = monta(); assert.doesNotMatch(await diz(w, 'm1', 'obrigado'), /te chamar/);
  const v = monta({ adulto: false }); await diz(v, 'm1', 'tem chuveiro?'); assert.match(await diz(v, 'm2', 'trinta e dois'), /1\.189,90\.\n\nE como posso te chamar\?$/); assert.equal(v.conv().adulto, true);
});
test('nome dela: resposta curta, sem a IA', async () => {
  const x = monta(); for (const [i, t] of ['qual seu nome mesmo?', 'Quem é você?', 'como vc se chama?'].entries()) assert.equal(await diz(x, 'm' + i, t), 'Eu sou a Duda, assistente virtual da 3REX Training Club 😊' + (i ? '' : '\n\nE como posso te chamar?')); assert.equal(x.ia.length, 0);
});
test('oi horas depois: so cumprimento, sem repetir a localizacao', async () => {
  const L = { ...OK, resposta: 'Rua B, 2. Vou te mandar a localização certinha.', anexos: ['local'] }, x = monta({ r: L, extra: { 'atendimento/config': { ...ini['atendimento/config'], endereco: 'Rua B, 2', ponto: '-20.15, -40.18' } } });
  const manda = async (id, t) => { const n = (x.anx || []).length, r = await diz(x, id, t); return [r, (x.anx || []).length - n]; };
  assert.deepEqual(await manda('m1', 'qual o endereço?'), [L.resposta + '\n\nE como posso te chamar?', 1]);
  x.db.D['conversas/' + T].msgs.forEach(m => { m.em -= 5 * 3600e3; }); const n = x.ia.length; assert.deepEqual(await manda('m2', 'Oi'), ['Oi! Tudo bem? Como posso te ajudar?', 0]); assert.equal(x.ia.length, n);
  for (const [i, t] of ['Pq me mandou a localização?', 'por quê?', 'obrigado', 'qual o valor?', 'não pedi a localização', 'por que a localização?'].entries()) assert.deepEqual(await manda('n' + i, t), ['Rua B, 2.', 0], t);
  for (const [i, t] of ['me manda a localização de novo', 'onde fica mesmo?', 'vc não mandou a localização', 'como chego aí?'].entries()) assert.equal((await manda('s' + i, t))[1], 1, t);
});
test('informacao errada da IA nao sai: experimental, preco e horario vem do sistema', async () => {
  const extra = { 'modalidades/cross': { nome: 'CrossTraining' }, 'aulas/h1': { mod: 'hyrox', dias: [3, 5], hora: '07:00' } }, e = r => monta({ extra, r: { ...OK, resposta: r } });
  const a = e('Pode sim! A aula experimental de CrossTraining e de HYROX é gratuita.'), t1 = await diz(a, 'm1', 'Posso fazer uma aula experimental de cross e hyrox?'); assert.equal(a.ia.length, 0); assert.match(t1, /CrossTraining é gratuita\.\nA de HYROX é paga: R\$ 20,00/);
  const t2 = await diz(a, 'm2', 'tem estacionamento e a experimental dos dois é grátis hoje?'); assert.equal(a.ia.length, 1); assert.match(t2, /HYROX é paga: R\$ 20,00/); assert.doesNotMatch(t2, /HYROX é gratuita/); assert.match(a.ia[0].ctx, /HYROX: NÃO é gratuita/);
  assert.match(await diz(e('O Cross 3x custa R$ 20,00.'), 'm1', 'quanto é?'), /Cross 3x\*: R\$ 1\.189,90/); assert.match(await diz(e('O HYROX é segunda às 9h.'), 'm1', 'que dia tem?'), /\*HYROX\*\nqua, sex: 07:00/);
  const b = monta({ extra: { ...extra, 'atendimentoFotos/fc': { nome: 'a', texto: 'HORÁRIOS CROSS 5:20' }, 'atendimentoFotos/fh': { nome: 'b', texto: 'HORÁRIOS HYROX 7:00' } }, r: { ...OK, resposta: 'Vou te mandar.', anexos: ['fc'] } }); await diz(b, 'm1', 'horários do hyrox?'); assert.deepEqual(b.anx.map(z => z.id), ['fh']);
});
test('horarios: imagem da modalidade certa e horas no texto', async () => {
  const foto = m => ({ nome: 'Horários', texto: `HORÁRIOS ${m} MANHÃ 5:20` }), extra = { 'modalidades/cx': { nome: 'Cross' }, 'modalidades/hx': { nome: 'HYROX' }, 'aulas/h1': { mod: 'hx', dias: [3, 5], hora: '05:20' }, 'aulas/h2': { mod: 'hx', dias: [3, 5], hora: '18:30' }, 'atendimentoFotos/fc': foto('CROSS'), 'atendimentoFotos/fh': foto('HYROX') };
  const r = { ...OK, resposta: 'As aulas de HYROX rodam de quarta e sexta. Vou te mandar os horários detalhados.', anexos: ['fc'] }, x = monta({ r, extra }), t = await diz(x, 'm1', 'Quais os horários do HYROX?');
  assert.deepEqual(x.anx.map(a => a.id), ['fh']); assert.match(t, /\*HYROX\*\nqua, sex: 05:20, 18:30/); assert.doesNotMatch(t, /Cross/);
  const y = monta({ r, extra: { ...extra, 'atendimentoFotos/fh': { nome: 'Planos', texto: 'Cross e HYROX' } } }), u = await diz(y, 'm1', 'Quais os horários do HYROX?'); assert.equal((y.anx || []).length, 0); assert.doesNotMatch(u, /Vou te mandar/); assert.match(u, /05:20, 18:30/);
});
test('Pilates: antes de chamar a equipe, manda valores e horarios', async () => {
  const P = { ...OK, resposta: 'Vou passar pra equipe.', passar: true, motivo: 'Pilates' }, I = { ...OK, resposta: 'Claro! Vou te mandar os valores e horários.', anexos: ['f1'] }, x = monta({ usa: (_, a) => /ATENÇÃO/.test(a.estado) ? I : P, extra: { 'atendimentoFotos/f1': { nome: 'Pilates', texto: 'Pilates 2x R$ 210,00' } } });
  assert.match(await diz(x, 'm1', 'queria fazer pilates'), /valores e horários/); assert.equal(x.anx.length, 1); assert.equal(x.conv().st, 'ia'); assert.equal(x.ia.length, 2);
  assert.match(await diz(x, 'm2', 'quero fazer pilates de manhã, tem vaga?'), /equipe/); assert.equal(x.ia.length, 3); assert.equal(x.conv().st, 'equipe');
});
test('Wellhub e TotalPass nos dados da IA', () => { const c = contexto({ cfg: {}, planos: {}, mods: {}, aulas: {} }); assert.match(c, /Basic\+ ou qualquer um acima[^]*TP1\+ ou qualquer um acima[^]*Não valem para Pilates[^]*Não existe aula experimental/); });
test('link da experimental nao chama a equipe; e quando chama, sempre avisa', async () => {
  const L = 'Você marca por aqui: https://3rexfit.web.app/agendar/?de=whatsapp', vai = async (r, t = 'e como eu faço pra conhecer?') => { const x = monta({ r: { ...OK, anexos: [], passar: true, motivo: 'Quer experimental', ...r } }); x.conv().chamar = 'Ana'; return [await diz(x, 'm1', t), x.conv()]; };
  for (const f of [' Te aguardamos aqui!', '', ' Fico no aguardo!']) { const [m, c] = await vai({ resposta: L + f }); assert.match(m, /agendar/); assert.doesNotMatch(m, /passar o seu atendimento/); assert.deepEqual([c.st, c.espera], ['ia', false]); }
  { const [m, c] = await vai({ resposta: L + ' Te aguardamos!' }, 'quero falar com alguém sobre a aula'); assert.match(m, /Vou passar o seu atendimento/); assert.equal(c.st, 'equipe'); }
  for (const f of ['A nossa equipe te aguarda!', 'Fico no aguardo.', 'Aguardamos você.']) { const [m, c] = await vai({ resposta: f }, 'tem bicicletário?'); assert.match(m, /Aguarda um pouquinho/, f); assert.equal(c.st, 'equipe'); }
});
const LINK = { ...OK, anexos: [], resposta: 'Imagina! É só marcar por aqui: https://3rexfit.web.app/agendar/?de=whatsapp' }, VINTE = 20 * 60e3;
test('depois do link: em 20 minutos ve se marcou e pergunta uma vez; sem chamar a equipe', async () => {
  const x = await parou({ r: LINK }, 'como conheço a academia?'), n = x.env.length; assert.equal(x.conv().st, 'ia'); x.t += VINTE - 1000; assert.equal(x.at.venceu(x.conv()), false); assert.equal(await x.at.vigiar(T), ''); assert.equal(x.env.length, n);
  x.t += 1000; assert.equal(x.at.venceu(x.conv()), true); assert.equal(await x.at.vigiar(T), 'perguntou se conseguiu marcar'); assert.equal(x.env.at(-1)[1], 'Oi, Claudia! Conseguiu marcar a sua aula? Se teve algum problema com o link, me fala, que eu te ajudo 😊'); assert.equal(x.conv().st, 'ia'); x.t += VINTE * 2; assert.equal(await x.at.vigiar(T), ''); assert.equal(x.env.length, n + 1);
  const ia = x.ia.length; assert.equal(await diz(x, 'r1', 'ainda não'), 'Sem problema! Quando puder, é só usar o link que eu te mandei. Se travar em alguma parte, me fala.'); assert.equal(x.ia.length, ia); assert.equal(x.conv().st, 'ia'); x.t += VINTE; assert.equal(await x.at.vigiar(T), '');
  assert.match(await diz(x, 'r2', 'não estou conseguindo marcar'), /Vou passar o seu atendimento[^]*Aguarda/); assert.deepEqual([x.conv().st, x.conv().espera], ['equipe', true]); assert.match(x.conv().motivo, /conseguindo marcar/);
});
test('depois do link: agradeceu, continua valendo; ja marcou, vai pensar ou a equipe entrou, nao pergunta', async () => {
  let r = LINK; const o = { r }, y = monta({ usa: () => r }); y.conv().chamar = 'Ana'; await diz(y, 'a', 'como conheço a academia?'); r = { ...OK, resposta: 'Imagina!', anexos: [] }; y.t += 60e3; await diz(y, 'b', 'obrigada'); y.t += VINTE; assert.equal(await y.at.vigiar(T), 'perguntou se conseguiu marcar'); assert.equal(await diz(y, 'c', 'Sim, deu certo'), 'Que bom! Qualquer dúvida, é só me chamar por aqui.');
  const m = await parou(o, 'como conheço a academia?'), n = m.env.length; m.db.D['leads/l1'] = { tel: '27999990000', aulas: { k: { data: '2026-12-28', aula: 'a1', hora: '18:30', mod: 'cross' } } }; m.t += VINTE; assert.equal(await m.at.vigiar(T), ''); assert.equal(m.env.length, n); assert.equal(m.conv().vigia, false);
  const p = await parou(o, 'como conheço a academia?'); await diz(p, 'v', 'vou pensar'); const k = p.env.length; p.t += VINTE; assert.equal(await p.at.vigiar(T), ''); assert.equal(p.env.length, k);
  const e = await parou(o, 'como conheço a academia?'); await e.at.guardar(msg('e1', 'Oi, aqui é da equipe', 'equipe')); const q = e.env.length; e.t += VINTE; assert.equal(await e.at.vigiar(T), ''); assert.equal(e.env.length, q);
});
test('depois do link: o que e problema e o que nao e', async () => {
  for (const [t, eq] of [['não consegui', 1], ['deu erro aqui', 1], ['o link não abre', 1], ['não to conseguindo agendar', 1], ['a página não carrega', 1], ['não vou conseguir ir hoje', 0], ['não consigo ir de manhã, tem à noite?', 0], ['qual o endereço?', 0], ['tem horário de noite?', 0]]) { const x = await parou({ r: LINK }, 'como conheço a academia?'); await diz(x, 'z', t); assert.equal(x.conv().st, eq ? 'equipe' : 'ia', t); }
});
test('confirmacao da gravacao se perde depois da resposta: nao repete, nao duplica e nao chama a equipe', async () => {
  for (const vezes of [1, 9]) {
    const x = monta(); x.conv().chamar = 'Ana'; const original = x.db.runTransaction.bind(x.db); let n = 0;
    x.db.runTransaction = async f => { const r = await original(f); if ((x.conv().msgs || []).at(-1)?.de === 'ia' && n++ < vezes) throw new Error('DEADLINE_EXCEEDED'); return r; };
    assert.match(await diz(x, 'm1', 'quanto custa?'), /1\.189/); assert.equal(x.env.length, 1); assert.deepEqual([x.conv().st, x.conv().espera, x.conv().msgs.length], ['ia', false, 2]);
  }
});
test('chamou so por falha: quando consegue responder, a marca sai sozinha', async () => {
  const x = monta({ falhaZap: 2 }); x.conv().chamar = 'Ana'; await x.at.guardar(msg('m1')); await assert.rejects(x.at.responder(T, 'm1')); assert.equal(x.conv().espera, true);
  x.t += 5 * 60e3 + 1000; await x.at.vigiar(T); assert.match(x.env.at(-1)[1], /1\.189/); assert.deepEqual([x.conv().st, x.conv().espera, x.conv().motivo], ['ia', false, '']);
});
test('falha no envio: tenta de novo, e nunca chama a equipe calada', async () => {
  const foto = { 'atendimentoFotos/f1': { nome: 'Horários', texto: 'horários' } }, x = monta({ extra: foto, r: { ...OK, resposta: 'Segue a imagem dos horários.', anexos: ['f1'] } }); x.conv().chamar = 'Ana'; x.anxFalha = true; await diz(x, 'm1', 'me manda a imagem dos horários?');
  assert.match(x.env.at(-1)[1], /mandar a imagem agora[^]*equipe[^]*Aguarda/); assert.equal(x.conv().st, 'equipe'); assert.equal(x.conv().msgs.at(-1).passou, 1); assert.match(x.conv().motivo, /Horários/);
  const y = monta({ falhaZap: 1 }); y.conv().chamar = 'Ana'; assert.match(await diz(y, 'm1', 'quanto custa?'), /1\.189/); assert.equal(y.conv().st, 'ia'); // caiu uma vez: tenta de novo
  const z = monta({ falhaZap: 2 }); z.conv().chamar = 'Ana'; await z.at.guardar(msg('m1')); await assert.rejects(z.at.responder(T, 'm1')); assert.match(z.env.at(-1)[1], /Vou passar o seu atendimento/); assert.equal(z.conv().pend, 'm1');
});
test('nome e idade na mesma resposta', () => {
  const D = '2026-12-27', l = (t, z) => { const r = lerNomeIdade(t, z, D, false); return [r.nome, r.idade]; };
  for (const [t, n, i] of [['Ana, 32', 'Ana', 'adulto'], ['ana paula 25 anos', 'ana paula', 'adulto'], ['Meu nome é Carlos e tenho 40 anos', 'Carlos', 'adulto'], ['me chamo João, 15 anos', 'João', 'menor'], ['Carlos Souza\n32', 'Carlos Souza', 'adulto'], ['Oi, boa tarde! Maria, 17', 'Maria', 'menor'],
    ['Sou o Pedro e tenho dezesseis anos', 'Pedro', 'menor'], ['Ana trinta e dois', 'Ana', 'adulto'], ['32 anos, Ana', 'Ana', 'adulto'], ['Ana', 'Ana', ''], ['32', '', 'adulto'], ['tenho 16', '', 'menor'], ['Joana 05/03/1990', 'Joana', 'adulto'], ['Ana - 28', 'Ana', 'adulto'], ['Ana, 32. Quanto custa o cross?', 'Ana', 'adulto'],
    ['Lucas, maior de idade', 'Lucas', 'adulto'], ['Lucas, sou menor', 'Lucas', 'menor'], ['Bia tenho 22 e quero musculação', 'Bia', 'adulto'], ['nome: Ana idade: 30', 'Ana', 'adulto'], ['Oi, sou a Ana, 32', 'Ana', 'adulto'], ['João da Silva, 41', 'João da Silva', 'adulto'], ['sim', '', ''], ['não', '', ''], ['quanto custa?', '', ''], ['informações', '', ''], ['pra que?', '', ''], ['quero pro meu filho de 10 anos', '', ''], ['meu filho tem 15 anos', '', ''], ['cross 3x por semana', '', ''], ['não quero dizer', '', ''], ['É pro meu filho, Pedro, 12 anos', '', ''], ['Ana, meu filho tem 12', '', ''], ['Ana, não tenho 18 ainda', '', 'menor'], ['Gostaria de saber valores. Ana 30', 'Ana', 'adulto'], ['Bruna (27)', 'Bruna', 'adulto'], ['oxe', '', '']]) assert.deepEqual(l(t), [n, i], t);
});
test('comeco: uma mensagem so pede nome e idade; depois chama pelo nome e responde o que ela queria', async () => {
  const novo = (o = {}) => monta({ adulto: false, ...o }), x = novo(); assert.match(await diz(x, 'm1', 'Boa tarde, quanto custa o cross?'), /^Boa tarde! Tudo bem\? Eu sou a Duda, assistente virtual da 3REX Training Club 😊\n\nPra gente começar o seu atendimento, me fala o seu nome e a sua idade, por favor\?$/); assert.equal(x.anx, undefined); assert.equal(x.ia.length, 0);
  const r = await diz(x, 'm2', 'Ana Paula, 32'); assert.match(r, /^Prazer, Ana! /); assert.match(r, /1\.189,90/); assert.doesNotMatch(r, /te chamar/); assert.deepEqual([x.conv().adulto, x.conv().chamar, x.ia.length], [true, 'Ana Paula', 1]); assert.doesNotMatch(JSON.stringify(x.ia), /Paula/); assert.doesNotMatch(await diz(x, 'm3', 'e tem chuveiro?'), /Prazer|te chamar/);
  const y = novo(); await diz(y, 'm1', 'oi'); assert.equal(await diz(y, 'm2', 'Carlos 40'), 'Prazer, Carlos! Você já é aluno da 3REX ou quer conhecer a academia?');
  const z = novo(); await diz(z, 'm1', 'oi'); assert.equal(await diz(z, 'm2', 'Lia, 15'), 'Valeu por avisar, Lia! Como você é menor de idade, vou passar o seu atendimento pra alguém da nossa equipe, tá? Aguarda um pouquinho, que já te respondem por aqui 😊'); assert.deepEqual([z.conv().menor, z.conv().st, z.ia.length], [true, 'equipe', 0]);
  const w = novo(); await diz(w, 'm1', 'oi'); assert.equal(await diz(w, 'm2', 'Rita'), 'Prazer, Rita! E quantos anos você tem?'); assert.match(await diz(w, 'm3', '29'), /^Certo, Rita! Você já é aluno/);
  const v = novo(); await diz(v, 'm1', 'oi'); assert.equal(await diz(v, 'm2', 'quanto custa o cross?'), 'Já te respondo! Antes, só preciso do seu nome e da sua idade, por favor.'); assert.match(await diz(v, 'm3', 'Rui, 50'), /^Prazer, Rui! [^]*1\.189,90/);
  const u = novo(); assert.match(await diz(u, 'm1', 'Oi, me chamo Bia, quanto custa?'), /tarde, Bia![^]*me fala a sua idade, por favor\?$/); const q = novo(); await diz(q, 'm1', 'oi'); assert.match(await diz(q, 'm2', 'sim'), /não entendi/); assert.equal(q.conv().adulto, undefined);
});
test('pergunta antiga com opcoes de toque ainda e entendida depois da atualizacao', async () => {
  const antiga = () => { const x = monta({ adulto: false }); x.db.D['conversas/' + T] = { st: 'ia', msgs: [{ de: 'cliente', txt: 'quanto custa?', em: x.t - 2000 }, { de: 'ia', txt: 'Me diz uma coisa: você tem 18 anos ou mais?', em: x.t - 1000, idade: 1 }] }; return x; };
  const x = antiga(); assert.match(await diz(x, 'v1', 'Tenho 18 anos ou mais'), /1\.189/); assert.equal(await x.at.guardar({ ...msg('v2', 'Tenho 18 anos ou mais'), voto: true }), false);
  assert.match(await diz(antiga(), 'v1', 'sim'), /1\.189/); const y = antiga(); assert.match(await diz(y, 'v1', 'Sou menor de 18 anos'), /menor de idade/); assert.equal(y.ia.length, 0);
});
const especiais = { 'aulas/e20261231-hyrox-0730': { mod: 'hyrox', dias: [], data: '2026-12-31', hora: '07:30', fim: '08:20', vagas: 28 }, 'aulas/e20261231-musc-0730': { mod: 'musc', dias: [], data: '2026-12-31', hora: '07:30', fim: '11:00', vagas: 0 },
  'diasEspeciais/2026-12-24': { nome: 'Véspera', fechado: true, aulas: [] }, 'diasEspeciais/2026-12-28': { nome: 'Feriado <b>municipal', fechado: true, aulas: [] }, 'diasEspeciais/2026-12-31': { nome: 'Véspera de Ano Novo', fechado: false, aulas: ['e20261231-hyrox-0730', 'e20261231-musc-0730'] }, 'diasEspeciais/2027-01-01': { nome: 'Ano Novo', fechado: true, aulas: [] } };
test('feriados: a IA recebe os dias de hoje em diante, sempre atualizados', async () => {
  const x = monta({ extra: especiais }); await x.at.guardar(msg('m1', 'Abre dia 31?')); await x.at.responder(T, 'm1'); const c = x.ia[0].ctx;
  assert.match(c, /quinta, 31\/12\/2026 \(Véspera de Ano Novo\): horário especial, funciona só HYROX às 07:30; Musculação das 07:30 às 11:00\./); assert.match(c, /sexta, 01\/01\/2027 \(Ano Novo\): FECHADO/); assert.doesNotMatch(c, /24\/12\/2026|<b>/);
  assert.doesNotMatch(c.split('</horarios>')[0], /07:30/); // a aula de um dia so nao entra na grade da semana
  delete x.db.D['diasEspeciais/2027-01-01']; await x.at.guardar(msg('m2', 'E dia 1?')); await x.at.responder(T, 'm2'); assert.doesNotMatch(x.ia[1].ctx, /01\/01\/2027/);
});
test('feriados: experimental so nos horarios que vao acontecer', async () => {
  let v, m; const x = monta({ extra: especiais, usa: async u => { v = await u('ver_horarios_experimental', { modalidade: 'Cross' }); m = await u('ver_horarios_experimental', { modalidade: 'Musculação' });
    return OK; } });
  await x.at.guardar(msg('m1', 'Quais os horários da experimental?')); await x.at.responder(T, 'm1');
  assert.doesNotMatch(v.split('Dias especiais')[0], /2026-12-28/); assert.match(v, /2026-12-30/); assert.match(m, /data 2026-12-31 \| turma e20261231-musc-0730 \| chegada das 07:30 às 10:30/); assert.doesNotMatch(m, /data 2027-01-01/);
});

const INFO = { ...OK, resposta: 'As aulas de Cross duram 50 minutos.' }, CINCO = 5 * 60e3;
async function parou(o = {}, ...ts) { const x = monta({ usa: () => o.r || INFO, extra: o.extra || {}, adulto: true }); Object.assign(x.conv(), { chamar: 'Claudia', ...(o.d || {}) }); for (const [i, t] of (ts.length ? ts : ['como funciona o cross?', 'Quanto tempo de aula?']).entries()) await diz(x, 'c' + i, t); return x; }
test('parou de responder: em 5 minutos pergunta da experimental, sem link, uma vez; com interesse, manda o link', async () => {
  const x = await parou(), n = x.env.length; assert.equal(x.conv().vigia, true); x.t += CINCO - 1000; assert.equal(x.at.venceu(x.conv()), false); assert.equal(await x.at.vigiar(T), ''); assert.equal(x.env.length, n);
  x.t += 1000; assert.equal(x.at.venceu(x.conv()), true); assert.equal(await x.at.vigiar(T), 'convidou para a experimental'); assert.equal(x.env.length, n + 1); assert.equal(x.env[n][1], 'E aí, Claudia, vamos marcar uma aula experimental pra você conhecer as nossas modalidades?');
  x.t += CINCO * 2; assert.equal(await x.at.vigiar(T), ''); assert.equal(x.conv().vigia, false); const ia = x.ia.length;
  assert.match(await diz(x, 'r1', 'Quero sim!'), /^Boa! É só escolher a modalidade, o dia e o horário por aqui: https:\S+agendar\/\?de=whatsapp\n\nNão marcamos aula experimental para alunos Wellhub/); assert.equal(x.ia.length, ia);
  x.t += CINCO; assert.equal(await x.at.vigiar(T), ''); assert.equal(x.env.length, n + 2); // nao convida de novo
});
test('resposta ao convite: nao quer, e duvida vai para a IA', async () => {
  for (const [t, e, usaIA] of [['Não, obrigada', /^Tudo bem!/, 0], ['quanto custa a aula?', /./, 1]]) { const x = await parou(); x.t += CINCO; await x.at.vigiar(T); const ia = x.ia.length; assert.match(await diz(x, 'r1', t), e); assert.equal(x.ia.length - ia, usaIA); if (usaIA) assert.match(x.ia.at(-1).estado, /perguntar se ela quer fazer uma aula experimental/); }
  const h = await parou({}, 'como é o hyrox?'); h.t += CINCO; await h.at.vigiar(T); assert.match(await diz(h, 'r1', 'bora'), /HYROX é paga: R\$ 20,00[^]*agendar/);
});
test('convite nao sai quando nao cabe', async () => {
  const cl = { 'clientes/c1': { nome: 'JOANA', telefone: '27999990000' } }, ld = { 'leads/l1': { tel: '27999990000', aulas: { a: { data: '2026-12-20', hora: '18:30' } } } };
  for (const [nome, o, ...ts] of [['pilates', {}, 'como funciona o pilates?'], ['cross e pilates', {}, 'tem cross e pilates?'], ['wellhub', {}, 'aceitam wellhub no cross?'], ['sem interesse', {}, 'vocês têm estacionamento?'], ['vai pensar', {}, 'quanto custa o cross?', 'ok, vou pensar'],
    ['aluno', { extra: cl }], ['ja marcou', { extra: ld }], ['em matricula', { d: { cad: { cid: 'c', nome: 'Claudia Lima' } } }], ['passou para a equipe', { r: PASSA }], ['outra pessoa', {}, 'minha esposa quer saber do cross'], ['ja convidada', { d: { convidou: Date.parse('2026-12-20') } }]]) {
    const x = await parou(o, ...ts), n = x.env.length; x.t += CINCO; await x.at.vigiar(T); assert(!x.env.slice(n).some(e => /experimental/.test(e[1])), nome);
  }
  const e = await parou(); await e.at.guardar(msg('e1', 'Oi, aqui é da recepção', 'equipe')); e.t += CINCO; assert.equal(await e.at.vigiar(T), ''); // a equipe entrou
  const f = await parou(); f.t += 60 * 60e3; assert.equal(await f.at.vigiar(T), ''); assert.equal(f.conv().vigia, false); // o celular ficou desligado: nao manda atrasado
  const g = await parou(); g.t += CINCO; await g.at.guardar(msg('g1', 'e o preço?')); assert.equal(await g.at.vigiar(T), ''); assert.equal(g.conv().convidar, 0); // voltou a escrever
});

test('todo link da experimental leva o aviso do Wellhub e do TotalPass, uma vez por mensagem', async () => {
  const x = monta({ usa: () => ({ ...OK, resposta: 'É por aqui: https://3rexfit.web.app/agendar/?de=whatsapp' }) }), conta = t => t.split('Não marcamos aula experimental').length - 1; x.conv().chamar = 'Claudia';
  for (const t of ['quero marcar uma aula experimental', 'a experimental de hyrox é paga?', 'menu', '4', 'qual o link mesmo?']) { const r = await diz(x, 'm' + t, t); assert.equal(conta(r), t === 'menu' ? 0 : 1, t); if (t !== 'menu') assert.match(r, /alunos Wellhub e TotalPass.*reserve a aula pelo seu aplicativo.*check-in na recepção.*não precisa reservar\.$/, t); }
  assert.equal(conta(await diz(x, 'm9', 'quero marcar uma experimental de cross')), 1); assert.equal(x.ia.length, 1); // o aviso anterior nao conta como conversa de Wellhub
  const y = monta({ r: { ...OK, resposta: 'Aceitamos o Wellhub Basic+.' } }); assert.equal(conta(await diz(y, 'm1', 'aceitam wellhub?')), 0);
});
