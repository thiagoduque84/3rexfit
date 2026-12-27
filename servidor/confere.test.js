'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), os = require('node:os'), path = require('node:path'), { confere } = require('./confere');
function pasta(muda = {}) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'conf-')); for (const p of ['zap', 'ensaio', 'vez', 'ouvido', 'atendimento', 'gemini', 'matricula', 'pagamento', 'confere']) fs.writeFileSync(path.join(d, p + '.js'), 'module.exports = 1;');
  fs.writeFileSync(path.join(d, 'package.json'), '{"dependencies":{"a":"1","b":"2"}}'); fs.writeFileSync(path.join(d, 'atendimento.ps1'), "$BAILEYS = '7.3.0'");
  for (const [n, t] of Object.entries(muda)) t === null ? fs.rmSync(path.join(d, n)) : fs.writeFileSync(path.join(d, n), t); return d;
}
test('programa bom passa; com defeito ou faltando parte, nao', () => {
  const b = pasta(); assert.equal(confere(pasta({ 'package.json': '{"dependencies":{"b":"2","a":"1"}}' }), b, '7.3.0'), 0);
  assert.throws(() => confere(pasta({ 'zap.js': 'isto nao ( e codigo' }), b, '7.3.0')); assert.throws(() => confere(pasta({ 'gemini.js': "require('peca-que-nao-existe')" }), b, '7.3.0')); assert.throws(() => confere(pasta({ 'vez.js': null }), b, '7.3.0'), /vez/);
});
test('peca nova pede um aplicativo novo', () => {
  const b = pasta(); assert.equal(confere(pasta({ 'package.json': '{"dependencies":{"a":"1","b":"3"}}' }), b, '7.3.0'), 3); assert.equal(confere(pasta({ 'atendimento.ps1': "$BAILEYS = '8.0.0'" }), b, '7.3.0'), 3);
});
test('o instalador do computador continua dizendo qual e a peca do WhatsApp', () => assert.match(fs.readFileSync(path.join(__dirname, 'atendimento.ps1'), 'utf8'), /\$BAILEYS = '[\d.]+'/));
