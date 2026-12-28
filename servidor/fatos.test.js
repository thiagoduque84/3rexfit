'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const { confere, perguntaExperimental, pedeExperimental, paraOutra, afirmou, experimental, citadas, chaves } = require('./fatos');
const mods = { c: { nome: 'CrossTraining' }, h: { nome: 'HYROX' }, m: { nome: 'Musculação' }, p: { nome: 'Pilates' } }, LINK = 'https://x.test/agendar/';
const H = ['05:20', '06:10', '07:00', '08:00', '16:00', '17:00', '18:30', '19:30'], aulas = {};
H.forEach((h, i) => { aulas['c' + i] = { mod: 'c', dias: [1, 2, 4], hora: h }; aulas['h' + i] = { mod: 'h', dias: [3, 5], hora: h }; });
const planos = { l: { nome: 'Lite', valor: 120, mods: ['c'], lim: { c: 3 } }, u: { nome: 'Plus', valor: 130, mods: ['c', 'h'] }, r: { nome: 'Premium', valor: 137, mods: ['c', 'h', 'm'] }, p2: { nome: 'Pilates 2x', valor: 210, mods: ['p'] }, p3: { nome: 'Pilates 3x', valor: 240, mods: ['p'] } };
const D = { mods, aulas, planos, cfg: { planos: { l: true, u: true, r: true, p2: true, p3: true }, funciona: 'Segunda a sexta, das 5h às 11h e das 16h às 21h30\nSábado, das 7h30 às 11h', info: 'Pix ou cartão' }, dias: {}, fotos: { f: { nome: 'Horários', texto: 'HORÁRIOS PILATES\nSEGUNDA À QUINTA\n6:00 7:00 8:00 9:00 10:00 15:30 16:30 17:30 18:30 19:30' } }, aprendeu: [] };
const c = (r, t = '', antes = '', fontes = []) => confere(r, { t, antes, fontes, D, diaria: 20, link: LINK });

test('o caso real: experimental de Cross e de HYROX nao e tudo gratuito', () => {
  const r = c('Pode sim, Sylvia! A aula experimental de CrossTraining e de HYROX é gratuita. Você quer fazer CrossTraining ou HYROX?', 'Posso fazer uma aula experimental dessa modalidades?');
  assert.deepEqual(r.trocou, ['experimental']); assert.match(r.resposta, /^Pode sim, Sylvia!/); assert.match(r.resposta, /CrossTraining é gratuita\.\nA de HYROX é paga: R\$ 20,00/); assert.match(r.resposta, /Você quer fazer CrossTraining ou HYROX\?$/); assert.doesNotMatch(r.resposta, /HYROX é gratuita/);
});
test('frases erradas sao trocadas pelo que esta no sistema', () => {
  for (const [r, t, tipo, tem] of [
    ['A experimental é gratuita!', 'quanto custa a experimental de hyrox?', 'experimental', /HYROX é paga: R\$ 20,00/], ['É de graça sim.', 'a aula experimental do hyrox é paga?', 'experimental', /HYROX é paga/], ['Todas as aulas experimentais são gratuitas.', 'tem aula experimental?', 'experimental', /R\$ 20,00/],
    ['A experimental de Cross custa R$ 20,00.', 'experimental de cross', 'experimental', /CrossTraining é gratuita/], ['A experimental de musculação é gratuita.', 'posso experimentar a musculação?', 'experimental', /Se a 3REX montar a série, custa R\$ 20,00/], ['A aula experimental de HYROX custa R$ 120,00.', '', 'experimental', /R\$ 20,00/],
    ['A diária custa R$ 120,00.', 'quanto é a diária?', 'preco', /diária custa R\$ 20,00/], ['O Lite sai por R$ 130,00.', 'quanto é o lite?', 'preco', /\*Lite\*: R\$ 120,00/], ['O Plus é R$ 137 e o Premium é R$ 130.', '', 'preco', /\*Plus\*: R\$ 130,00[^]*\*Premium\*: R\$ 137,00/], ['O Pilates 2x custa R$ 240,00.', '', 'preco', /Pilates 2x\*: R\$ 210,00/],
    ['O HYROX é segunda, terça e quinta.', 'quais os dias do hyrox?', 'horario', /\*HYROX\*\nqua, sex/], ['Tem Cross às 9h.', '', 'horario', /\*CrossTraining\*\nseg, ter, qui/], ['Temos às 21h.', 'que horas tem cross?', 'horario', /05:20/], ['O Cross é quarta e sexta e o HYROX é segunda, terça e quinta.', '', 'horario', /HYROX/],
    ['Pelo Wellhub você pode fazer uma aula experimental.', 'tenho wellhub', 'parceiro', /não temos aula experimental/]]) {
    const x = c(r, t); assert.deepEqual(x.trocou, [tipo], r); assert.match(x.resposta, tem, r); assert(!x.resposta.includes(r), r);
  }
});
test('frases certas passam sem mudanca', () => {
  for (const [r, t] of [
    ['A experimental de Cross é gratuita.', 'experimental de cross é paga?'], ['No HYROX você paga a diária de R$ 20,00 e marca pelo link ' + LINK, 'posso experimentar hyrox?'], ['A de musculação é gratuita pra quem traz o próprio treino.', 'experimental de musculação'], ['Não é gratuita: no HYROX a experimental custa R$ 20.', ''],
    ['A diária custa R$ 20,00.', 'quanto é a diária'], ['O Lite é R$ 120, o Plus R$ 130 e o Premium R$ 137.', 'planos'], ['Por R$ 120 você tem o Lite e por R$ 130 o Plus.', ''], ['O Pilates 2x sai R$ 210,00 e o Pilates 3x R$ 240,00.', ''], ['Os planos não têm taxa de matrícula, é grátis.', 'tem taxa?'],
    ['O Cross é segunda, terça e quinta, e o HYROX é quarta e sexta.', ''], ['Segunda, terça e quinta tem Cross; quarta e sexta, HYROX.', ''], ['Tem HYROX às 5h20, 6h10, 7h, 8h, 16h, 17h, 18h30 e 19h30.', ''], ['A musculação abre de segunda a sexta, das 5h às 11h e das 16h às 21h30.', ''], ['Pode vir às 8h, a musculação está aberta.', ''], ['O Pilates é de segunda a quinta, às 15h30 e 18h30.', ''], ['Não temos HYROX na segunda.', ''],
    ['Agende com 12h de antecedência.', 'cross'], ['Pelo Wellhub não temos aula experimental.', 'tenho wellhub'], ['Temos sim, e o estacionamento é gratuito.', 'tem estacionamento?'], ['No dia 01/01 o Cross é às 9h.', 'e no feriado?']]) assert.deepEqual(c(r, t), { resposta: r, trocou: [] }, r);
  assert.deepEqual(c('Tem Cross sexta às 9h.', 'experimental de cross', '', ['sexta 26/12 às 09:00']).trocou, []); // veio da ferramenta
});
test('pergunta direta sobre a experimental: o sistema responde', () => {
  const p = (t, a = '') => perguntaExperimental(t, a, { mods, diaria: 20, link: LINK });
  assert.match(p('Posso fazer uma aula experimental dessa modalidades?', 'Qual a diferença do Cross para o hyrox\nO CrossTraining usa... o HYROX mistura corrida'), /^Pode sim! A aula experimental de CrossTraining é gratuita\.\nA de HYROX é paga: R\$ 20,00, o valor de uma diária\.\nPara marcar \(e pagar, quando é paga\), é só escolher o dia e o horário por aqui: https:\/\/x\.test\/agendar\/$/);
  assert.match(p('tem aula experimental?'), /CrossTraining[^]*HYROX[^]*Musculação[^]*Pilates/); assert.match(p('a experimental de hyrox é paga?'), /^A aula experimental de HYROX é paga: R\$ 20,00/); assert.doesNotMatch(p('a experimental de hyrox é paga?'), /Cross|Qual você/); assert.match(p('Quanto custa a experimental de crossfit?'), /^A aula experimental de CrossTraining é gratuita\./);
  for (const t of ['quero marcar a experimental de cross amanhã', 'experimental de cross às 18:30', 'fiz a aula experimental ontem', 'quanto custa o plano?', 'tenho wellhub, posso fazer experimental?', 'quais os horários da experimental?']) assert.equal(p(t), '', t);
});
test('reconhece a modalidade como as pessoas escrevem', () => {
  assert.deepEqual(chaves(mods), ['cross', 'hyrox', 'muscula', 'pilates']); for (const [t, k] of [['HORÁRIOS CROSS', ['cross']], ['cross training', ['cross']], ['crossfit e hirox', ['cross', 'hyrox']], ['musculaçao', ['muscula']]]) assert.deepEqual(citadas(t, mods), k, t); assert.match(experimental(['pilates'], { mods, diaria: 20, link: LINK }), /combinada com a equipe/);
});
test('quer marcar a experimental: sai o link; o resto continua com a IA', () => {
  const p = (t, a = '') => pedeExperimental(t, a, { mods, diaria: 20, link: LINK });
  for (const t of ['quero marcar uma aula experimental', 'Minha esposa quer marcar uma aula experimental', 'queria fazer uma experimental de cross amanhã']) assert.match(p(t), /x\.test\/agendar/, t);
  assert.match(p('minha amiga quer fazer experimental de hyrox'), /R\$ 20,00[^]*agendar[^]*encaminhar/); assert.doesNotMatch(p('quero marcar uma aula experimental'), /encaminhar/);
  for (const t of ['quero cancelar a aula experimental', 'meu filho quer fazer uma aula experimental', 'quero experimental de pilates', 'quais horários pra fazer experimental?', 'quero marcar experimental pelo wellhub', 'quero me matricular']) assert.equal(p(t), '', t);
});
test('fala por outra pessoa', () => {
  for (const t of ['Minha esposa quer marcar uma aula', 'é pro meu amigo', 'ela quer fazer o plano plus', 'quero matricular minha mãe', 'o nome dela é Ana']) assert(paraOutra(t), t);
  for (const t of ['quero me matricular', 'meu amigo me indicou vocês', 'minha esposa já treina aí', 'quero o plano plus', 'qual o meu treino?']) assert(!paraOutra(t), t);
  assert(paraOutra('quero marcar amanhã às 16h', ['Minha esposa quer marcar', 'Cross'])); assert(!paraOutra('quero ver meu treino', ['Minha esposa quer marcar'])); assert(!paraOutra('e os horários?', ['Minha esposa quer marcar', 'agora é pra mim']));
});
test('a IA so afirma o que o sistema confirma', () => {
  for (const [r, tipo] of [['Prontinho, aula de Cross marcada para amanhã, dia 28, às 16h!', 'marcar'], ['Marquei pra você.', 'marcar'], ['Vou marcar pra ela amanhã.', 'marcar'], ['Tudo certo, sua vaga está garantida.', 'marcar'], ['Já deixei agendada.', 'marcar'], ['Te esperamos amanhã às 16h!', 'marcar'], ['Sua matrícula foi cancelada.', 'outro'], ['Tranquei seu plano.', 'outro'], ['Pagamento confirmado, obrigado!', 'pago'], ['Sua matrícula já está ativa.', 'pago'], ['Você já está matriculado!', 'outro'], ['Já avisei a equipe sobre isso.', 'equipe'], ['Vou verificar com a equipe.', 'equipe'], ['Anotei seu pedido.', 'equipe']]) assert.equal(afirmou(r), tipo, r);
  for (const r of ['As aulas são agendadas pelo app.', 'Quando o pagamento for aprovado, eu aviso aqui.', 'Você quer deixar marcada?', 'Depois de marcada, é só chegar.', 'A experimental é marcada pelo link.', 'Precisa ser agendada antes.', 'Sua aula ainda não está marcada.', 'Você marca pelo link.', 'Posso chamar alguém da equipe, se quiser.', 'O plano Plus dá direito a cross e HYROX.', 'Pode pagar no Pix ou no cartão.', 'As aulas de sexta foram canceladas por causa do feriado.', 'Cross é segunda, terça e quinta, às 16:00.', 'Não consigo marcar por aqui, mas você marca no link.', 'O pagamento é feito por Pix ou cartão.', 'Assim que pagar, sua matrícula fica ativa.']) assert.equal(afirmou(r), '', r);
  const exp = [{ data: '2026-12-28', hora: '16:00' }]; assert.equal(afirmou('Sua aula está marcada para 28/12 às 16h.', { exp }), ''); assert.equal(afirmou('Sua aula está marcada para 29/12 às 16h.', { exp }), 'marcar'); assert.equal(afirmou('Pagamento aprovado!', { pago: true }), ''); assert.equal(afirmou('Já avisei a equipe.', { passar: true }), '');
});
