'use strict';
/* Libera quem ja usa o app: confere cada conta de aluno com a data de nascimento do cadastro e grava acessos/{uid}.
   Nao muda senha, nao apaga conta e pode rodar de novo. Chamado pelo acesso.sh. */
const { senhaDe, DOM } = require('./acesso');
const { TOKEN, API_KEY, PROJ = 'rex-fit-10f0d', IDT = 'https://identitytoolkit.googleapis.com', FST = 'https://firestore.googleapis.com' } = process.env;
const H = { Authorization: 'Bearer ' + TOKEN, 'x-goog-user-project': PROJ, 'Content-Type': 'application/json' };
const BD = `${FST}/v1/projects/${PROJ}/databases/(default)/documents`;
async function pede(url, o = {}) {
  const r = await fetch(url, { headers: H, ...o, signal: AbortSignal.timeout(30000) }), j = await r.json().catch(() => ({}));
  return { ok: r.ok, status: r.status, j, m: String(j.error?.message || '') };
}
const certo = (r, onde) => { if (!r.ok) throw new Error(onde + ': ' + r.status + ' ' + r.m.slice(0, 200)); return r.j; };
async function paginas(url, campo) {
  const l = []; let p = '';
  do { const j = certo(await pede(url + (p ? '&' + (campo === 'users' ? 'nextPageToken' : 'pageToken') + '=' + encodeURIComponent(p) : '')), campo); l.push(...(j[campo] || [])); p = (j[campo] || []).length ? j.nextPageToken : ''; } while (p);
  return l;
}
(async () => {
  const cli = {};
  for (const d of await paginas(BD + '/clientes?pageSize=300&mask.fieldPaths=cpf&mask.fieldPaths=nascimento', 'documents')) {
    const f = d.fields || {}, cpf = f.cpf?.stringValue; if (cpf) (cli[cpf] = cli[cpf] || []).push({ id: d.name.split('/').pop(), pw: senhaDe(f.nascimento?.stringValue) });
  }
  const contas = (await paginas(`${IDT}/v1/projects/${PROJ}/accounts:batchGet?maxResults=500`, 'users')).filter(u => String(u.email || '').endsWith(DOM));
  let ok = 0, de = 0;
  const uma = async u => {
    const email = u.email, cs = cli[email.split('@')[0]] || [];
    for (const c of cs) {
      if (!c.pw) continue;
      const r = await pede(`${IDT}/v1/accounts:signInWithPassword?key=${API_KEY}`, { method: 'POST', headers: { 'Content-Type': 'application/json', Referer: 'https://thiagoduque84.github.io/' }, body: JSON.stringify({ email, password: c.pw, returnSecureToken: false }) });
      if (r.ok) { certo(await pede(BD + '/acessos/' + u.localId, { method: 'PATCH', body: JSON.stringify({ fields: { cid: { stringValue: c.id }, email: { stringValue: email } } }) }), 'gravar'); ok++; return; }
      // senha diferente e esperado; qualquer outra recusa para tudo, antes de trocar as permissoes
      if (!/INVALID_LOGIN_CREDENTIALS|INVALID_PASSWORD|EMAIL_NOT_FOUND|USER_DISABLED|TOO_MANY_ATTEMPTS/.test(r.m)) certo(r, 'conferir');
    }
    de++;
  };
  for (let i = 0; i < contas.length; i += 5) await Promise.all(contas.slice(i, i + 5).map(uma));
  console.log(`- alunos que ja usam o app: ${contas.length} | liberados: ${ok} | vao precisar entrar de novo: ${de}`);
  // nenhum liberado e sinal de que a leitura falhou: melhor parar do que tirar todo mundo do app
  if (!ok) throw new Error('nenhum aluno foi liberado');
})().catch(e => { console.log('- parou: ' + e.message); process.exit(1); });
