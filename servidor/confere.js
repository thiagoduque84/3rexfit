'use strict';
/* Confere um programa recem baixado antes de o aplicativo do celular passar a usar ele. Uso: node confere.js <pasta nova>.
   Sai com 0 se pode usar, 3 se as pecas mudaram e e preciso instalar um aplicativo novo, 1 se veio com defeito. */
const fs = require('node:fs'), path = require('node:path');
const PARTES = ['zap', 'ensaio', 'vez', 'ouvido', 'atendimento', 'gemini', 'matricula', 'pagamento', 'confere'];
function confere(nova, base, baileys) {
  for (const p of PARTES) if (!fs.existsSync(path.join(nova, p + '.js'))) throw new Error('faltou ' + p + '.js');
  const dep = d => JSON.stringify(Object.entries(JSON.parse(fs.readFileSync(path.join(d, 'package.json'), 'utf8')).dependencies).sort());
  const pede = /\$BAILEYS = '([\d.]+)'/.exec(fs.readFileSync(path.join(nova, 'atendimento.ps1'), 'utf8'))?.[1];
  if (dep(nova) !== dep(base) || pede !== baileys) return 3;
  for (const p of PARTES) require(path.join(nova, p + '.js'));
  return 0;
}
module.exports = { confere };
if (require.main === module) {
  let c = 1; try { c = confere(path.resolve(process.argv[2]), process.env.DUDA_BASE, JSON.parse(fs.readFileSync(path.join(process.env.DUDA_BASE, 'node_modules/@whiskeysockets/baileys/package.json'), 'utf8')).version); } catch (e) { console.error('atualizacao:', e.stack); }
  process.exit(c);
}
