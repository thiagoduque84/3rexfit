'use strict';
const test = require('node:test'), assert = require('node:assert'), { criarVez } = require('./vez');
const h = ms => ({ toMillis: () => ms });
const banco = x => ({ doc: () => ({ get: async () => ({ exists: !!x.d, data: () => x.d, updateTime: h(x.em || 0), readTime: h(x.agora) }) }) });
test('o celular espera o computador parar, inclusive o computador que ainda nao assina', async () => {
  const x = { d: { st: 'conectado' }, em: 1e6, agora: 1e6 + 60e3 }; let n = 0, avisos = 0;
  await criarVez({ db: banco(x), eu: 'celular-1', ao: () => avisos++, espera: async () => { n++; x.agora += 60e3; }, log() {} }).aguarda();
  assert.deepEqual([n, avisos], [2, 2]);
});
test('quem ja atende, ou encontra o banco vazio, segue sem esperar', async () => {
  const nunca = { espera: async () => assert.fail('esperou'), sair: () => assert.fail('saiu'), log() {} };
  for (const [eu, d] of [['celular-1', { de: 'celular-1' }], ['celular-1', null], [undefined, { st: 'conectado' }], ['computador', { de: 'computador' }]]) {
    const v = criarVez({ db: banco({ d, em: 1, agora: 2 }), eu, ...nunca }); await v.aguarda(); assert.equal(await v.confere(), true);
  }
});
test('se outro assumiu durante uma queda, sai em vez de atender junto', async () => {
  let saiu = 0; const v = criarVez({ db: banco({ d: { de: 'celular-1' }, em: 1, agora: 2 }), eu: 'computador', sair: () => saiu++, log() {} });
  assert.equal(await v.confere(), false); assert.equal(saiu, 1);
});
test('o celular assume do computador desconectado que ja assina; o computador nunca assume do celular ligado', async () => {
  const oc = async (eu, d) => { let n = 0; const x = { d, em: 1, agora: 2 }; await criarVez({ db: banco(x), eu, espera: async () => { n++; x.agora += 200e3; }, log() {} }).aguarda(); return n > 0; };
  assert.equal(await oc('celular-1', { de: 'computador', st: 'desconectado' }), false);
  for (const st of ['conectado', 'ligando', 'qr']) assert.equal(await oc('celular-1', { de: 'computador', st }), true, st);
  assert.equal(await oc('celular-1', { st: 'desconectado' }), true); // versao antiga do computador: precisa atualizar ou desligar
  assert.equal(await oc(undefined, { de: 'celular-1', st: 'desconectado' }), true); assert.equal(await oc('celular-2', { de: 'celular-1', st: 'desconectado' }), true);
});
