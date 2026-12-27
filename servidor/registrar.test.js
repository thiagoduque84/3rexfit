const test = require('node:test'), assert = require('node:assert');
const { criar } = require('./registrar');
const NOSSO = 'https://x.cloudfunctions.net/totalpass?k=segredo', OUTRO = 'https://api.outro.com/tp?t=oculto';
function cena(url, { chave = true, engana = false } = {}) {
  const la = { url, ch: [] }, arqs = {}, txt = [];
  const j = (o, s = 200) => new Response(JSON.stringify(o), { status: s });
  const f = async (u, o) => {
    const p = new URL(u), b = o.body && JSON.parse(o.body); la.ch.push(o.method + ' ' + p.host.split('-')[0] + p.pathname);
    if (p.pathname === '/partner/auth') return chave ? j({ token: 't' }, 201) : j({}, 401);
    if (p.host.startsWith('booking')) return p.pathname === '/partner/webhook' ? j({ placeWebhookUrl: la.res ?? null }) : la.aulas ? j(la.aulas) : j({ message: 'Occurrences not found' }, 404);
    if (p.pathname.endsWith('/get')) return j(la.url ? [{ webhookType: 'CHECKIN', url: la.url, deletedAt: null }] : []);
    if (p.pathname.endsWith('/create')) { if (la.url) return j({}, 400); la.url = b.webhook_url; return j({}, 201); }
    if (p.pathname.endsWith('/update')) { if (!la.url) return j({}, 400); if (!engana) la.url = b.webhook_url; return j({}); }
    if (o.method === 'DELETE') { la.url = ''; return j(true); }
  };
  const arq = { writeFileSync: (n, t) => { arqs[n] = t; }, readFileSync: n => { if (!(n in arqs)) throw new Error('x'); return arqs[n]; } };
  return { la, arqs, txt, mudou: () => la.ch.filter(x => !/^GET|auth$/.test(x)), r: criar({ parceiro: 'pk', unidade: 'uk', nosso: NOSSO, guarda: 'g', fetch: f, arq, diz: t => txt.push(t) }) };
}
test('ver nao altera nada e nao mostra segredo', async () => { const c = cena(OUTRO); assert.equal(await c.r.ver(), 0); assert.deepEqual(c.mudou(), []); const t = c.txt.join('\n'); assert.match(t, /check-ins vao hoje para: outro sistema \(api\.outro\.com\)/); assert.ok(!/oculto|segredo|pk|uk/.test(t)); });
test('troca de outro sistema e volta', async () => { const c = cena(OUTRO); assert.equal(await c.r.ligar(), 0); assert.equal(c.la.url, NOSSO); assert.equal(await c.r.ligar(), 0); assert.equal(c.mudou().length, 1); assert.equal(await c.r.voltar(), 0); assert.equal(c.la.url, OUTRO); });
test('sem sistema antes: cria e, ao voltar, remove', async () => { const c = cena(''); assert.equal(await c.r.ligar(), 0); assert.equal(c.la.url, NOSSO); assert.equal(await c.r.voltar(), 0); assert.equal(c.la.url, ''); });
test('ligar de novo com outra chave nossa nao perde o endereco do outro sistema', async () => { const c = cena(OUTRO); await c.r.ligar(); c.la.url = NOSSO.replace('segredo', 'velha'); assert.equal(await c.r.ligar(), 0); assert.equal(JSON.parse(c.arqs.g).url, OUTRO); });
test('chave recusada ou troca nao confirmada', async () => { let c = cena(OUTRO, { chave: false }); assert.equal(await c.r.ligar(), 2); assert.deepEqual(c.mudou(), []); c = cena(OUTRO, { engana: true }); assert.equal(await c.r.ligar(), 1); });
test('voltar nao mexe se outro sistema ja assumiu', async () => { const c = cena(OUTRO); await c.r.ligar(); c.la.url = 'https://terceiro.com/x'; assert.equal(await c.r.voltar(), 1); assert.equal(c.la.url, 'https://terceiro.com/x'); });
test('reservas: livre, nosso, ou com aulas de outro sistema', async () => {
  let c = cena(OUTRO); assert.equal(await c.r.reservas(), 0); assert.deepEqual(c.mudou(), []);
  c = cena(OUTRO); c.la.res = OUTRO; assert.equal(await c.r.reservas(), 0); // endereco antigo, mas nenhuma aula publicada
  c = cena(OUTRO); c.la.res = NOSSO; assert.equal(await c.r.reservas(), 3);
  c = cena(OUTRO); c.la.aulas = [{ EventOccurrences: [{ status: 'ACTIVE', deletedAt: null }, { status: 'INACTIVE' }, { status: 'ACTIVE', externalReference: '3rex-A-2026-12-28' }] }]; assert.equal(await c.r.reservas(), 4); assert.match(c.txt.pop(), /7 dias: 8$/);
  c = cena(OUTRO); c.la.aulas = { erro: 1 }; assert.equal(await c.r.reservas(), 1); c = cena(OUTRO, { chave: false }); assert.equal(await c.r.reservas(), 1);
});
