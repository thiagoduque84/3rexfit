'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { criarRegistro, provar } = require('./ensaio');
const novo = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ensaio-')), 'e.json');

test('conta as paradas, tambem quando o programa foi fechado e aberto de novo', () => {
  const arq = novo(); let t = 1e12; const agora = () => t, a = criarRegistro({ arq, agora });
  a.bate(); t += 30e3; a.bate(); assert.equal(a.ver().paradas, 0);
  t += 10 * 60e3; a.bate(); assert.equal(a.ver().paradas, 1); assert.equal(a.ver().lista[0].fechou, false);
  t += 60 * 60e3; const b = criarRegistro({ arq, agora }); b.bate();
  assert.equal(b.ver().paradas, 2); assert.equal(b.ver().maior, 60 * 60e3); assert.equal(b.ver().lista[1].fechou, true); assert.equal(b.ver().desde, 1e12);
});
test('uma prova que falha nao impede as outras, e a repeticao atualiza a mesma linha', async () => {
  const r = criarRegistro({ arq: novo() }); let ruim = true;
  const p = { banco: async () => { if (ruim) throw new Error('caiu'); }, trava: () => new Promise(() => {}), ia: async () => {} };
  await provar(r, p, 20); assert.deepEqual(r.ver().provas.map(x => x.ok), [false, false, true]);
  ruim = false; await provar(r, p, 20); assert.equal(r.ver().provas.length, 3); assert.deepEqual([r.ver().provas[0].ok, r.ver().provas[0].falhas], [true, 1]);
});
