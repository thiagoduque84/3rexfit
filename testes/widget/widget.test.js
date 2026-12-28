/* O widget do celular tem que mostrar os mesmos números da página inicial do sistema, e cada toque tem que abrir a parte certa.
   Abre o sistema de verdade num navegador e roda a leitura do widget em Java, os dois contra o banco de mentira com as regras de firestore.rules. Nada toca no banco real.
   Rodar numa pasta com firebase@10.14.1, @firebase/rules-unit-testing@3, playwright e o json-20240303.jar do Maven (JAR=...), em rex-fit-10f0d:
   npx firebase-tools emulators:exec --only firestore,auth --project rex-fit-10f0d "node --test widget.test.js" */
const { test, before, after } = require('node:test'), as = require('node:assert'), fs = require('fs'), path = require('path'), http = require('http'), { execFileSync } = require('child_process');
const { initializeTestEnvironment } = require('@firebase/rules-unit-testing'), { doc, setDoc } = require('firebase/firestore'), { chromium } = require('playwright');
const RAIZ = process.env.RAIZ || path.join(__dirname, '../..'), JAR = process.env.JAR, SAIDA = process.env.SAIDA || '/tmp/widget-teste', AUTH = 'http://127.0.0.1:9099', BANCO = 'http://127.0.0.1:8080', MAIL = 'box3rex@outlook.com', PW = 'senha-de-teste';
const p2 = n => String(n).padStart(2, '0'), ld = d => d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()), dia = n => { const d = new Date(); d.setHours(12); d.setDate(d.getDate() + n); return ld(d); }, H = dia(0), hora = n => { const d = new Date(Date.now() + n * 6e4); return ld(d) === H ? p2(d.getHours()) + ':' + p2(d.getMinutes()) : n < 0 ? '00:00' : '23:59'; };
const hx = n => String(n).repeat(32).slice(0, 32), k = (ini, fim, o = {}) => ({ plano: 'Cross Mensal', planoId: 'cm', inicio: dia(ini), fim: dia(fim), ...o });
const nasc = n => '1990' + dia(n).slice(4), todos = [0, 1, 2, 3, 4, 5, 6];
const cli = (nome, contratos, o = {}) => ({ nome, cpf: '11111111111', telefone: '27999990000', nascimento: '1985-01-01', origem: 'Particular', criado: dia(-90), foto: 'data:image/png;base64,AAAA', contratos, ...o });
const venda = (cid, nome, o = {}) => ({ tipo: 'plano', cid, nome, desc: 'Cross Mensal', planoId: 'cm', valor: 189.9, pagoEm: H, hora: '00:01', ...o });
const DADOS = {
  'config/acesso': { ok: true }, 'modalidades/cross': { nome: 'Cross' }, 'modalidades/hyrox': { nome: 'HYROX' }, 'modalidades/musc': { nome: 'Musculação' },
  'planos/cm': { nome: 'Cross Mensal', periodo: 'Mensal', valor: 189.9, itens: [] }, 'planos/di': { nome: 'Diária', periodo: 'Diária', valor: 20, itens: [] },
  'aulas/musc': { mod: 'musc', hora: '00:00', fim: '23:59', dias: todos, vagas: 0 }, 'aulas/agora': { mod: 'cross', hora: hora(-20), fim: hora(40), dias: todos, vagas: 12, prof: 'Prof' }, 'aulas/dep-tv-ois': { mod: 'hyrox', hora: hora(60), fim: hora(120), dias: todos.map(String), vagas: '10' },
  'aulas/passou': { mod: 'cross', hora: '00:00', fim: '00:00', dias: todos, vagas: 12 }, 'aulas/outrodia': { mod: 'cross', hora: '23:58', fim: '23:59', dias: [(new Date().getDay() + 3) % 7], vagas: 12 }, 'aulas/esp': { mod: 'cross', hora: '09:00', fim: '10:00', dias: [], data: dia(1), vagas: 20 },
  ['diasEspeciais/' + dia(1)]: { nome: 'Teste', aulas: ['esp'] },
  'clientes/a1': cli('MARIA DA SILVA', { v1: k(-10, 20) }), 'clientes/a2': cli('JOÃO SOUZA', { v2: k(-32, -1) }, { nascimento: nasc(0) }), 'clientes/a3': cli('Bia Reis', { v3: k(-35, -5) }), 'clientes/a4': cli('Caio Lima', { v4: k(-60, -20) }),
  'clientes/a5': cli('Davi Melo', { v5: k(-90, -40) }), 'clientes/a6': cli('Eva Luz', { v6: k(-27, 3) }), 'clientes/a7': cli('Fabi Cruz', { v7: k(-10, 20, { cancelado: { data: dia(-2) } }) }), 'clientes/a8': cli('Gil Paz', { v8: k(-10, 20, { cancelado: { data: dia(5) } }) }),
  'clientes/a9': cli('Hugo Dias', { [hx('a')]: k(0, 30) }), 'clientes/b1': cli('Iara Nunes', { r0: k(-30, 0), r1: k(0, 30) }), 'clientes/b2': cli('Joel Neto', {}, { contrato: { ...k(-5, 25), venda: 'z9' } }), 'clientes/b3': cli('Lia Prado', { ['hx' + hx('b')]: k(0, 0, { diaria: true }) }),
  'clientes/b4': cli('Malu Teles', { n1: k(0, 30, { anterior: { venda: 'x0', k: k(-30, 0) } }) }), 'clientes/b5': cli('Nina Well', {}, { origem: 'Wellhub', nascimento: nasc(1) }), 'clientes/b6': cli('Otto Fim', { q1: k(-50, -18), q2: k(0, 30) }),
  ['vendas/' + H.slice(0, 7)]: { lista: { v1: venda('a1', 'Maria', { pagoEm: H.slice(0, 7) + '-01', valor: 250 }), ['mt' + hx('a')]: venda('a9', 'HUGO DIAS', { valor: '189.90', hora: '00:03' }), r1: venda('b1', 'Iara Nunes'), rr: venda('a6', 'Eva Luz', { renovacao: true }), ['hx' + hx('b')]: venda('b3', 'Lia Prado', { planoId: 'di', valor: 20 }),
    n1: venda('b4', 'Malu Teles'), ['mn' + hx('c')]: venda('a1', 'Maria', { tipo: 'avulso', desc: 'Mensalidade', hora: '00:07' }), ['mn' + hx('d')]: venda('a6', 'Eva Luz', { renovacao: true, hora: '00:08' }), ['st' + hx('e')]: venda('a3', 'Bia Reis', { via: 'whatsapp', hora: '00:09' }), ['st' + hx('f')]: venda('a5', 'Davi Melo', { via: 'site', hora: '00:10' }),
    ['r' + hx('a').slice(0, 16)]: venda('', 'Alguém', { tipo: 'avulso', desc: 'Pagamento a conferir', hora: '00:11' }), dd: venda('', 'Rui Sá', { tipo: 'avulso', desc: 'Diária', hora: '00:12' }), c2: venda('a1', 'Maria', { hora: '00:13' }), sn: venda('b2', '', { hora: '00:14' }), on: venda('a1', 'Maria', { pagoEm: dia(-1) }), av: { tipo: 'avulso', nome: 'Água', desc: 'Água', valor: 4.5, pagoEm: H, hora: '00:02' }, q2: venda('b6', 'Otto Fim'), cc: venda('a7', 'Fabi Cruz', { cancelado: { data: H } }) } },
  ['pagamentos/mn' + hx('c')]: { via: 'equipe', cid: 'a1' }, ['pagamentos/mn' + hx('d')]: { cid: 'a6' },
  ['checkins/' + H]: { lista: { c1: { cid: 'a1', nome: 'Maria', hora: '00:05', mod: 'cross' }, c2: { cid: 'b5', nome: 'Nina', hora: '00:04', mod: 'cross', origem: 'Wellhub' } } },
  ['agenda/' + H]: { lista: { g1: { aula: 'agora', cid: 'a1', nome: 'Maria', pres: '00:05' }, g2: { aula: 'agora', cid: 'a6', nome: 'Eva' }, g3: { aula: 'dep-tv-ois', cid: 'a8', nome: 'Gil' }, g4: { aula: 'dep-tv-ois', lid: 'l1', nome: 'Visita', exp: true, hora: '', via: 'online' }, g5: { aula: 'musc', lid: 'l2', nome: 'Outra', exp: true, hora: '23:59', via: 'whatsapp' } } },
  ['agenda/' + dia(1)]: { lista: { t1: { aula: 'esp', cid: 'a1', nome: 'Maria' } } },
  'leads/l1': { nome: 'Visita', tel: '27988880000', criado: H, hora: '00:02', origem: 'Agendamento online', aulas: { g4: { data: H, aula: 'dep-tv-ois', mod: 'hyrox', hora: hora(60), via: 'online', em: { d: H, h: '00:02' } } } },
  'conversas/5527900000001': { st: 'equipe', espera: true, ult: 3 }, 'conversas/5527900000002': { st: 'ia', espera: false, ult: 2 }, 'conversas/5527900000003': { st: 'equipe', espera: true, ult: 1 },
  'atendimento/estado': { em: Date.now(), st: 'conectado', qr: '' }, 'atendimento/config': { ligado: true },
};
let env, nav, pg, srv, w;
before(async () => {
  env = await initializeTestEnvironment({ projectId: 'rex-fit-10f0d', firestore: { host: '127.0.0.1', port: 8080, rules: fs.readFileSync(RAIZ + '/firestore.rules', 'utf8') } });
  await env.clearFirestore(); await env.withSecurityRulesDisabled(async c => { const f = c.firestore(); for (const [p, d] of Object.entries(DADOS)) await setDoc(doc(f, p), d); });
  const j = (u, b) => fetch(AUTH + u, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner' }, body: JSON.stringify(b) }).then(r => r.json());
  for (const [e, v] of [[MAIL, true], ['fora@x.com', true]]) { const u = await j('/identitytoolkit.googleapis.com/v1/accounts:signUp?key=x', { email: e, password: PW }); await j('/identitytoolkit.googleapis.com/v1/projects/rex-fit-10f0d/accounts:update', { localId: u.localId, emailVerified: v }); }
  const C = SAIDA + '/classes', J = RAIZ + '/android-widget/java/br/com/trexfit/sistema/'; fs.mkdirSync(C, { recursive: true });
  execFileSync('javac', ['-encoding', 'UTF-8', '-nowarn', '-cp', JAR, '-d', C, J + 'Banco.java', J + 'Regras.java', J + 'Leitura.java', path.join(RAIZ, 'testes/widget/Confere.java')], { stdio: 'pipe' });
  roda = (m, s) => execFileSync('java', ['-Dfile.encoding=UTF-8', '-Dstdout.encoding=UTF-8', '-cp', C + ':' + JAR, 'br.com.trexfit.sistema.Confere', AUTH, BANCO, m, s], { stdio: 'pipe' }).toString();
  srv = http.createServer((q, r) => { const f = path.join(RAIZ, decodeURIComponent(q.url.split('?')[0]).replace(/\/$/, '/index.html')); fs.readFile(f, (e, b) => { r.writeHead(e ? 404 : 200, { 'Content-Type': /html$/.test(f) ? 'text/html; charset=utf-8' : 'application/octet-stream' }); r.end(b); }); }).listen(8099);
  nav = await chromium.launch(); pg = await nav.newPage({ viewport: { width: 412, height: 900 } });
  const F = path.dirname(require.resolve('firebase/package.json'));
  await pg.route('https://www.gstatic.com/firebasejs/**', q => { const n = path.basename(new URL(q.request().url()).pathname); let b = fs.readFileSync(F + '/' + n, 'utf8');
    if (n.includes('firestore')) b += `;{const i=firebase.initializeApp;firebase.initializeApp=(...a)=>{const x=i.apply(firebase,a);if(a[0].projectId==='rex-fit-10f0d'){x.auth().useEmulator('${AUTH}');x.firestore().useEmulator('127.0.0.1',8080)}return x}}`; return q.fulfill({ contentType: 'text/javascript', body: b }); });
  await pg.goto('http://127.0.0.1:8099/'); await pg.fill('#hl_e', MAIL); await pg.fill('#hl_p', PW); await pg.click('#hlf button'); await pg.waitForFunction(() => document.querySelector('#ik .ch.gr b')?.textContent > 0); await pg.waitForTimeout(1500);
  const x = JSON.parse(roda(MAIL, PW)); w = x.resumo; fs.writeFileSync(SAIDA + '/dados.json', JSON.stringify(x.dados));
}, { timeout: 90000 });
let roda;
after(async () => { await nav?.close(); srv?.close(); await env?.cleanup(); });

test('mesmos números da página inicial', async () => {
  const s = await pg.evaluate(() => { const t = s => document.querySelector(s)?.textContent || '', n = s => +(s.match(/\d+/)?.[0] ?? 0), ks = [...document.querySelectorAll('#ik>.in-k')], de = r => ks.find(x => x.textContent.includes(r)), v = de('vencido');
    return { ativos: n(de('alunos ativos').querySelector('b').textContent), cadastrados: n(de('alunos ativos').querySelector('small').textContent), checkins: n(de('check-ins hoje').querySelector('b').textContent), vencidos: n(v.querySelector('b').textContent), vencendo: n(v.querySelector('small').textContent.match(/^\d+ vence/)?.[0] || '0'),
      mes: Math.round(+de('recebido').querySelector('b').textContent.replace(/[^\d,]/g, '').replace(',', '.') * 100), conversas: n(t('#atn')), aniversarios: [...document.querySelectorAll('#ian small')].filter(x => x.textContent.startsWith('Hoje')).length, aulas: t('#ia') }; });
  const { aulas, ...nums } = s, igual = {}; for (const q of Object.keys(nums)) igual[q] = w[q]; console.log(w); as.deepEqual(nums, igual);
  for (const q of ['ativos', 'vencidos', 'vencendo', 'conversas', 'aniversarios']) as.ok(w[q] > 0, q + ' zerado: o exemplo não testa nada');
});
test('mesmas transações do quadro do sistema', async () => {
  await pg.waitForFunction(() => /Sistema/.test([...document.querySelectorAll('#imt .in-rl .in-l')].find(x => /Mensalidade/.test(x.textContent))?.textContent)); // o sistema busca depois por onde a mensalidade foi paga
  const s = await pg.evaluate(() => [...document.querySelectorAll('#imt .in-rl .in-l')].map(x => { const n = x.querySelector('.n>b').textContent.trim().split(/\s+/)[0].toLowerCase(); return [x.querySelector('.hr small').textContent.trim(), x.querySelector('.in-ty').textContent, x.querySelector('.in-or').textContent.trim(), n[0].toUpperCase() + n.slice(1), / · cancelado$/.test(x.querySelector('small').textContent)].join('|'); }));
  console.log(w.transacoes); as.deepEqual(w.transacoes.slice().sort(), s.sort()); const tem = i => new Set(w.transacoes.map(x => x.split('|')[i])); as.deepEqual([tem(1).size, tem(2).size], [5, 5], 'o exemplo precisa ter os 5 tipos e as 5 origens');
});
test('aulas, experimentais e valor de hoje', () => { as.deepEqual(w.aulas, [[H, 'agora', 2, 1, true], [H, 'dep-tv-ois', 2, 0, false], [dia(1), 'esp', 1, 0, false]]); as.equal(w.experimentais, 2); as.equal(w.hoje, Math.round(100 * Object.values(DADOS["vendas/" + H.slice(0, 7)].lista).filter(v => v.pagoEm === H).reduce((s, v) => s + +v.valor, 0))); });
test('cada toque abre a parte certa', async () => {
  const vai = async (h, f, a) => { await pg.evaluate(x => { location.hash = x; }, h); await pg.waitForFunction(f, a, { timeout: 6000 }); await pg.waitForTimeout(300); };
  const topo = id => { const r = document.getElementById(id).closest('section').getBoundingClientRect(); return r.top >= 0 && r.top < innerHeight * 0.75; };
  for (const [h, id] of [['inicio-vencendo', 'ivb'], ['inicio-matriculas', 'imt'], ['inicio-experimentais', 'iex'], ['inicio-aniversarios', 'ianb']]) { await vai('clientes', () => !document.getElementById('ik')); await vai(h, topo, id); await vai(h, topo, id); }
  await vai('inicio-aula-' + H + '-dep-tv-ois', () => /HYROX/.test(document.querySelector('#mb h2')?.textContent) && /Visita/.test(document.getElementById('mb').textContent));
  await vai('inicio-aula-' + dia(1) + '-esp', () => /09:00/.test(document.querySelector('#mb h2')?.textContent) && /MARIA/i.test(document.getElementById('mb').textContent));
  await vai('inicio-vencendo', () => document.getElementById('mo').style.display === 'none');
  for (const [h, t] of [['recepcao', 'Check-ins de hoje'], ['atendimento', 'Atendimento'], ['clientes', 'Clientes'], ['financeiro', 'Financeiro'], ['agenda', 'Agenda']]) await vai(h, x => document.querySelector('#v h1')?.textContent.includes(x), t);
  // abrindo do zero, com o sistema fechado antes
  await pg.goto('about:blank'); await pg.goto('http://127.0.0.1:8099/#inicio-aula-' + H + '-dep-tv-ois'); await pg.waitForFunction(() => /HYROX/.test(document.querySelector('#mb h2')?.textContent)); as.ok(!await pg.evaluate(() => document.body.classList.contains('tvm')));
  await pg.goto('about:blank'); await pg.goto('http://127.0.0.1:8099/#inicio-vencendo'); await pg.waitForFunction(topo, 'ivb'); await pg.waitForTimeout(2500); as.ok(await pg.evaluate(topo, 'ivb')); await pg.screenshot({ path: SAIDA + '/vencendo.png' });
});
test('quem não é da equipe não entra', () => { as.throws(() => roda('fora@x.com', PW), e => /403/.test(e.stderr)); as.throws(() => roda(MAIL, 'errada123'), e => /400/.test(e.stderr)); });
