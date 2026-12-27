'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), os = require('node:os'), path = require('node:path'), { EventEmitter } = require('node:events');
const { criarOuvido, pedacos, limpa, reduz } = require('./ouvido');
test('corta audio longo no silencio, sem perder nada; frases inventadas saem', () => {
  const s = new Float32Array(70 * 16000).fill(0.5); s.fill(0, 24 * 16000, 24.2 * 16000); const l = pedacos(s); assert(Math.abs(l[0].length / 16000 - 24.1) < 0.2); assert(l.every(p => p.length <= 28.1 * 16000)); assert.equal(l.reduce((a, p) => a + p.length, 0), s.length);
  for (const t of ['Legendas pela comunidade Amara.org', '[Música]', ' ... ', 'Obrigado por assistir!']) assert.equal(limpa(t), '', t); assert.equal(limpa(' Oi, quanto custa? '), 'Oi, quanto custa?'); assert.equal(reduz(new Float32Array(480), 48000).length, 160);
});
test('processo a parte: um audio por vez, queda e demora viram texto vazio', async () => {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'ouv')); let abertos = 0, modo = 'ok';
  const o = criarOuvido({ pasta, prazo: 60, log() {}, abre: () => { abertos++; const p = new EventEmitter(); p.kill = () => {}; p.send = m => setImmediate(() => modo === 'ok' ? p.emit('message', { id: m.id, texto: 'ouvi ' + m.buf }) : modo === 'cai' ? p.emit('exit') : 0); return p; } });
  assert.equal(await o.ouve('a'), ''); assert.equal(abertos, 0); for (const a of ['small-encoder.int8.onnx', 'small-decoder.int8.onnx', 'small-tokens.txt']) fs.writeFileSync(path.join(pasta, a), '');
  assert.deepEqual(await Promise.all([o.ouve('a'), o.ouve('b')]), ['ouvi a', 'ouvi b']); assert.equal(abertos, 1); modo = 'cai'; assert.equal(await o.ouve('c'), ''); modo = 'ok'; assert.equal(await o.ouve('d'), 'ouvi d'); assert.equal(abertos, 2); modo = 'some'; assert.equal(await o.ouve('e'), ''); modo = 'ok'; assert.equal(await o.ouve('f'), 'ouvi f'); o.fecha();
});
