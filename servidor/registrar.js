'use strict';
/* Avisa a TotalPass para qual endereco mandar os check-ins. Le tudo de variaveis de ambiente e nao mostra as chaves. */
const { PARTNER_KEY, PLACE_KEY, WEBHOOK_URL } = process.env;
const pega = (o, n = 0) => { if (!o || typeof o !== 'object' || n > 4) return null; for (const k of ['token', 'access_token', 'accessToken', 'jwt']) if (typeof o[k] === 'string') return o[k]; for (const v of Object.values(o)) { const t = pega(v, n + 1); if (t) return t; } return null; };
async function chama(url, metodo, corpo, token) {
  try {
    const r = await fetch(url, { method: metodo, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, body: JSON.stringify(corpo), signal: AbortSignal.timeout(20000) });
    const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch {} return { ok: r.ok, status: r.status, j };
  } catch (e) { return { ok: false, status: 'sem conexao', j: null }; }
}
(async () => {
  for (const [nome, base] of [['producao', 'https://gym-service-api.totalpass.com'], ['testes', 'https://gym-service-api.staging.totalpass.com']]) {
    const a = await chama(base + '/partner/auth', 'POST', { partner_api_key: PARTNER_KEY, place_api_key: PLACE_KEY });
    const token = a.ok ? pega(a.j) : null;
    console.log(`- login no servidor de ${nome}: ${token ? 'ok' : 'nao aceito (' + a.status + ')'}`);
    if (!token) continue;
    const corpo = { webhook_url: WEBHOOK_URL, webhook_type: 'CHECKIN' };
    let w = await chama(base + '/partner/webhook/create', 'POST', corpo, token);
    if (!w.ok) w = await chama(base + '/partner/webhook/update', 'PUT', corpo, token);
    console.log(`- cadastro do endereco: ${w.ok ? 'ok' : 'falhou (' + w.status + ')'}`);
    process.exit(w.ok ? 0 : 1);
  }
  process.exit(1);
})();
