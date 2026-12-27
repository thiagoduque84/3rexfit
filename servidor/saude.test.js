'use strict';
const test = require('node:test'), assert = require('node:assert'), S = require('./saude');
test('entende o que a pessoa conta, e nao confunde conversa comum com queixa', () => {
  for (const [t, id] of [['Tenho hérnia de disco', 'hernia-disco'], ['dor no joelho', 'joelho'], ['meu ombro tá doendo', 'ombro'], ['minha mãe tem artrose no joelho', 'artrose'], ['fiz cirurgia no menisco', 'cirurgia'], ['sou hipertensa', 'pressao-alta'], ['tô grávida', 'gravidez'], ['uso ozempic', 'caneta'], ['tenho crise de ansiedade', 'mental'], ['todo dolorido do treino de ontem', 'muscular'], ['tomo remédio controlado', 'remedio'], ['travei a coluna', 'coluna'], ['tenho síndrome de Ehlers', 'outro'], ['quero morrer', 'vida'], ['aperto no peito', 'peito']]) assert.equal(S.responde(t)?.id, id, t);
  for (const t of ['não tenho problema de coração', 'sem dor no joelho', 'quero me matar de treinar', 'treino de ombro', 'tem problema se eu atrasar?', 'problema no app', 'aula em pé, sem problema', 'ansiosa pra começar', 'precisa de atestado médico?', 'vocês têm fisioterapeuta?', 'bom dia']) assert.equal(S.responde(t), null, t);
});
test('esconde a parte de saude e deixa o resto', () => {
  assert.equal(S.semSaude('Tenho pressão alta, quanto custa?'), S.MASCARA + ', quanto custa?'); assert(S.temResto('Tenho pressão alta, quanto custa?')); assert(!S.temResto('Tenho pressão alta, posso treinar?')); assert.equal(S.semSaude('qual o horário?'), 'qual o horário?');
});
test('textos: sem repetir assunto, curtos, sem valor nem link', () => {
  const ids = [...S.URGENTE, ...S.TEMAS].map(x => x.id); assert.equal(new Set(ids).size, ids.length);
  for (const x of [...S.URGENTE, ...S.TEMAS]) for (const k of ['t', 'm', 'a', 'p']) if (x[k]) { assert(x[k].length < 480, x.id + k + x[k].length); assert.doesNotMatch(x[k], /R\$|http|—/); }
  for (const x of S.TEMAS.filter(x => x.lib)) assert.match(x.t, /médico|libera|cardiologista|obstetra|cirurgião|oncologista|ortopedista|nefrologista|oftalmologista|reumatologista|atendimento|médica/, x.id);
});
test('continua o assunto e, quando acaba, chama a equipe', () => {
  let u = S.responde('tenho hérnia de disco'); for (const [q, k] of [['e o hyrox, posso?', 'a'], ['o que devo evitar?', 'm'], ['e pilates?', 'p']]) { u = S.responde(q, u); assert.equal(u?.usou.at(-1), k, q); } assert.equal(S.responde('o que mais evitar?', u).passa, true); assert.equal(S.responde('obrigada!', u), null); assert.equal(S.responde('qual o valor? posso pagar no pix?', u), null);
});
