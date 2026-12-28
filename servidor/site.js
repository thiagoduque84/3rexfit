'use strict';
/* Endereco de divulgacao da 3REX: mostra as paginas publicas do GitHub Pages sem o endereco do GitHub aparecer.
   A raiz e a pagina de links. O que muda no GitHub aparece aqui sozinho em alguns minutos. */
const zlib = require('zlib');
const { SITE, RAIZ } = require('./pagamento');
// so o que e do publico: o sistema da equipe continua apenas no endereco dele
const LIVRE = /^\/(links|agendar|planos|aluno|face)(\/[\w.-]+)*\/?$|^\/[\w-]+\.(png|ico|jpg|webp|svg)$/;
const TEXTO = /^(text\/|image\/svg|application\/(javascript|json|manifest))/;
function porta(busca = fetch, log = console.log) {
  return async (req, resp) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return resp.status(405).end();
    const p = req.path === '/' ? '/links/' : req.path;
    if (!LIVRE.test(p) || p.includes('..')) return resp.status(404).send('Página não encontrada.');
    try {
      const r = await busca(RAIZ + p, { redirect: 'manual', signal: AbortSignal.timeout(20000) });
      if (r.status >= 300 && r.status < 400) { // /aluno vira /aluno/
        const u = new URL(r.headers.get('location') || '', RAIZ + p); if (u.origin !== SITE || !u.pathname.startsWith('/3rexfit/')) return resp.status(404).end();
        return resp.redirect(301, u.pathname.slice('/3rexfit'.length));
      }
      if (r.status !== 200) { resp.set('Cache-Control', 'public, max-age=0, s-maxage=60'); return resp.status(r.status === 404 ? 404 : 502).send(r.status === 404 ? 'Página não encontrada.' : 'Tente de novo em instantes.'); }
      const tipo = r.headers.get('content-type') || 'application/octet-stream'; let corpo = Buffer.from(await r.arrayBuffer());
      resp.set('Content-Type', tipo); resp.set('Cache-Control', 'public, max-age=60, s-maxage=600');
      if (TEXTO.test(tipo)) { resp.set('Vary', 'Accept-Encoding'); if (/\bgzip\b/.test(req.get('accept-encoding') || '')) { corpo = zlib.gzipSync(corpo); resp.set('Content-Encoding', 'gzip'); } }
      return resp.status(200).send(corpo);
    } catch (e) { log('site erro:', p, e.message); return resp.status(502).send('Tente de novo em instantes.'); }
  };
}
module.exports = { porta };
