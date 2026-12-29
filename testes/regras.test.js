/* Testa firestore.rules contra o emulador do Firestore (nunca toca no banco de verdade).
   Rodar: npm i && npx firebase-tools emulators:exec --only firestore --project demo-3rex "npm test" */
import { test, before, beforeEach, after } from 'node:test';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertSucceeds as ok, assertFails as nao } from '@firebase/rules-unit-testing';
import { doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, deleteField, collection, query, where, limit } from 'firebase/firestore';

const [host, port] = (process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080').split(':');
const dia = n => new Date(Date.now() - 3 * 36e5 + n * 864e5).toISOString().slice(0, 10); // horario de Brasilia
const H = dia(0), A = dia(1), CPF = '11111111111', CPF2 = '22222222222';
let env, ana, bia, falso, naoConferida, visita, dono, prof;
const R = (cid, nome, o = {}) => ({ aula: 'cross6', cid, nome, via: 'app', ...o });
const C = (cid, nome, o = {}) => ({ cid, nome, hora: '06:10', origem: 'Particular', via: 'app', mod: 'cross', res: [{ mod: 'cross', n: 1, cap: 3, rest: 2, lim: true }], ...o });
const X = (o = {}) => ({ aula: 'cross6', lid: 'l1', nome: 'Visita', exp: true, hora: '', serie: '', valor: 0, via: 'online', ...o });
const por = (db, p, item) => setDoc(doc(db, p), { lista: item }, { merge: true }); // mesmo jeito que o app grava
const tira = (db, p, k) => por(db, p, { [k]: deleteField() });

before(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-3rex', firestore: { host, port: +port, rules: readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8') } });
  const al = (u, c) => env.authenticatedContext(u, { email: c + '@aluno.3rexfit.app', email_verified: false }).firestore();
  ana = al('u1', CPF); bia = al('u2', CPF2); falso = al('u3', '99999999999'); naoConferida = al('u4', CPF);
  visita = env.authenticatedContext('v1', { firebase: { sign_in_provider: 'anonymous' } }).firestore();
  dono = env.authenticatedContext('d1', { email: 'box3rex@outlook.com', email_verified: true }).firestore();
  prof = env.authenticatedContext('p1', { email: 'prof@x.com', email_verified: false }).firestore();
});
after(() => env.cleanup());
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async c => {
    const s = (p, d) => setDoc(doc(c.firestore(), p), d);
    await s('clientes/ana', { nome: 'Ana', cpf: CPF, contratos: {} }); await s('clientes/bia', { nome: 'Bia', cpf: CPF2 });
    await s('equipe/p1', { nome: 'Prof' });
    await s('aulas/cross6', { mod: 'cross', hora: '06:00' }); await s('aulas/hyrox7', { mod: 'hyrox', hora: '07:00' }); await s('aulas/musc', { mod: 'musc', hora: '05:00', fim: '22:00' });
    await s('acessos/u1', { cid: 'ana' }); await s('acessos/u2', { cid: 'bia' }); await s('acessos/u3', { cid: 'x' });
    const l = { a1: R('ana', 'Ana'), b1: R('bia', 'Bia'), tp1: { aula: 'cross6', cid: 'ana', nome: 'Ana', tp: 'z', via: 'totalpass' }, wh1: { aula: 'cross6', cid: 'ana', nome: 'Ana', wh: 'BK_1', via: 'wellhub' } };
    for (const d of [H, A, dia(-30)]) await s('agenda/' + d, { lista: l });
    await s('checkins/' + H, { lista: { b1: C('bia', 'Bia') } }); await s('checkins/' + dia(-30), { lista: { b1: C('bia', 'Bia') } });
    await s('assinaturas/ana', { cid: 'ana', planoId: 'p', valor: 199, st: 'pendente', cob: {}, log: [{ t: 'criada' }] });
    await s('assinaturas/bia', { cid: 'bia', valor: 199, st: 'falha', cob: {}, log: [] });
  });
});

/* ---- o que ja funciona continua funcionando ---- */
test('aluno reserva: dia com gente, dia vazio e ate 6 dias a frente', async () => {
  await ok(por(ana, 'agenda/' + A, { n1: R('ana', 'Ana', { aula: 'hyrox7' }) }));
  for (const n of [2, 6]) await ok(setDoc(doc(ana, 'agenda/' + dia(n)), { lista: { n1: R('ana', 'Ana') } }));
});
test('aluno cancela a propria reserva', () => ok(tira(ana, 'agenda/' + A, 'a1')));
test('aluno faz check-in: primeiro do dia ou depois de outros', async () => {
  await ok(por(ana, 'checkins/' + H, { n: C('ana', 'Ana') }));
  await env.withSecurityRulesDisabled(c => deleteDoc(doc(c.firestore(), 'checkins/' + H)));
  await ok(setDoc(doc(ana, 'checkins/' + H), { lista: { n: C('ana', 'Ana', { res: null }) } }));
});
test('aluno marca presenca na propria aula de hoje', () => ok(por(ana, 'agenda/' + H, { a1: { pres: '06:10' } })));
test('entrada negada fica registrada', async () => {
  const x = { cid: 'ana', nome: 'Ana', hora: '06:10', msg: 'Limite', res: null };
  await ok(getDoc(doc(ana, 'negados/' + H))); await ok(setDoc(doc(ana, 'negados/' + H), { lista: { n: x } }));
  await ok(por(bia, 'negados/' + H, { m: { ...x, cid: 'bia', nome: 'Bia' } }));
});
test('aluno le a semana (vagas e limite semanal)', async () => {
  for (let n = -6; n <= 12; n++) for (const c of ['agenda/', 'checkins/']) await ok(getDoc(doc(ana, c + dia(n))));
});
test('dia cheio: 300 registros na lista', async () => {
  const l = {}; for (let i = 0; i < 300; i++) l['k' + i] = C('c' + i, 'Aluno ' + i);
  await env.withSecurityRulesDisabled(c => setDoc(doc(c.firestore(), 'checkins/' + H), { lista: l }));
  await ok(por(ana, 'checkins/' + H, { n: C('ana', 'Ana') }));
});
test('aluno cadastra o cartao (pendente ou recusado, com ou sem historico)', async () => {
  const c = { band: 'Visa', fim: '4242' };
  await ok(setDoc(doc(ana, 'assinaturas/ana'), { cartao: c, st: 'ativa', log: [{ t: 'criada' }, { t: 'cartao' }] }, { merge: true }));
  await ok(setDoc(doc(bia, 'assinaturas/bia'), { cartao: c, st: 'ativa', log: [{ t: 'cartao' }] }, { merge: true }));
});
test('login do aluno e assinatura inexistente', async () => {
  await ok(getDocs(query(collection(ana, 'clientes'), where('cpf', '==', CPF), limit(1)))); await ok(getDoc(doc(ana, 'assinaturas/ana')));
});
test('pagina publica agenda experimental', async () => {
  await ok(por(visita, 'agenda/' + A, { v: X() })); await ok(por(visita, 'agenda/' + dia(3), { v: X({ serie: 'nossa', valor: 20 }) }));
});
test('dono e professor continuam podendo tudo', async () => {
  for (const db of [dono, prof]) {
    await ok(por(db, 'agenda/' + A, { a1: { pres: '06:00', presVia: 'professor' } })); await ok(tira(db, 'agenda/' + A, 'b1'));
    await ok(por(db, 'checkins/' + H, { z: C('ana', 'Ana', { via: 'professor' }) })); await ok(tira(db, 'checkins/' + H, 'z'));
    await ok(updateDoc(doc(db, 'assinaturas/ana'), { st: 'pausada', valor: 10 })); await ok(getDocs(collection(db, 'checkins')));
    await ok(por(db, 'agenda/' + A, { b1: R('bia', 'Bia') }));
  }
});

/* ---- o que passa a ser bloqueado ---- */
test('nao mexe na reserva de outro aluno', async () => {
  await nao(tira(ana, 'agenda/' + A, 'b1')); await nao(por(ana, 'agenda/' + A, { b1: { aula: 'x' } }));
  await nao(por(ana, 'agenda/' + H, { b1: { pres: '06:10' } })); await nao(por(ana, 'agenda/' + A, { b1: { cid: 'ana', nome: 'Ana' } }));
  await nao(por(ana, 'agenda/' + A, { n: R('bia', 'Bia') })); await nao(por(ana, 'agenda/' + A, { n: R('ana', 'Bia') }));
});
test('nao apaga nem troca o dia inteiro', async () => {
  for (const c of ['agenda/', 'checkins/']) { await nao(deleteDoc(doc(ana, c + H))); await nao(setDoc(doc(ana, c + H), { lista: {} })); }
  await nao(setDoc(doc(ana, 'agenda/' + A), { lista: { n: R('ana', 'Ana') } }));
  await nao(por(ana, 'agenda/' + A, { n: R('ana', 'Ana'), b1: deleteField() })); await nao(por(ana, 'agenda/' + A, { a1: deleteField(), b1: deleteField() }));
  await nao(setDoc(doc(ana, 'agenda/' + A), { outra: 1 }, { merge: true }));
});
test('nao cria check-in de outro, de outro dia, nem apaga', async () => {
  await nao(por(ana, 'checkins/' + H, { n: C('bia', 'Bia') })); await nao(por(ana, 'checkins/' + dia(-3), { n: C('ana', 'Ana') }));
  await nao(por(ana, 'checkins/' + dia(4), { n: C('ana', 'Ana') })); await nao(tira(ana, 'checkins/' + H, 'b1')); await nao(tira(bia, 'checkins/' + H, 'b1'));
  await nao(por(ana, 'negados/' + H, { n: { cid: 'bia', nome: 'Bia', hora: '1', msg: 'x' } }));
});
test('nao se passa por TotalPass nem cancela reserva da TotalPass', async () => {
  await nao(por(ana, 'agenda/' + A, { n: R('ana', 'Ana', { tp: 'q' }) })); await nao(tira(ana, 'agenda/' + A, 'tp1')); await nao(por(ana, 'agenda/' + A, { n: R('ana', 'Ana', { wh: 'q' }) })); await nao(tira(ana, 'agenda/' + A, 'wh1'));
});
test('nao le o historico antigo nem baixa tudo', async () => {
  for (const c of ['agenda', 'checkins', 'negados']) { await nao(getDoc(doc(ana, c + '/' + dia(-30)))); await nao(getDocs(collection(ana, c))); }
});
test('assinatura: nao muda valor, cobranca, status solto nem a de outro', async () => {
  const c = { band: 'Visa', fim: '4242' }, log = [{ t: 'criada' }, { t: 'cartao' }], u = o => setDoc(doc(ana, 'assinaturas/ana'), { cartao: c, st: 'ativa', log, ...o }, { merge: true });
  await nao(u({ valor: 1 })); await nao(u({ cob: { x: { st: 'paga' } } })); await nao(u({ ult: H })); await nao(u({ st: 'paga' }));
  await nao(u({ log: [{ t: 'mudei' }, { t: 'cartao' }] })); await nao(u({ log: [] }));
  await nao(updateDoc(doc(ana, 'assinaturas/bia'), { cartao: c, st: 'ativa', log: [{ t: 'c' }] })); await nao(deleteDoc(doc(ana, 'assinaturas/ana')));
});
test('CPF sem cadastro nao grava nada', async () => {
  await nao(por(falso, 'agenda/' + A, { n: R('ana', 'Ana') })); await nao(por(falso, 'checkins/' + H, { n: C('x', 'X') })); await nao(tira(falso, 'agenda/' + A, 'a1'));
});
test('visita nao mexe em reserva nem usa nome de aluno', async () => {
  await nao(por(visita, 'agenda/' + A, { n: X({ cid: 'ana' }) })); await nao(por(visita, 'agenda/' + dia(3), { n: R('ana', 'Ana') }));
  await nao(tira(visita, 'agenda/' + A, 'a1')); await nao(getDoc(doc(visita, 'agenda/' + A)));
});
test('visita nao marca HYROX sem pagar nem se diz paga', async () => {
  for (const d of [A, dia(3)]) {
    await nao(por(visita, 'agenda/' + d, { n: X({ aula: 'hyrox7', valor: 20 }) })); await nao(por(visita, 'agenda/' + d, { n: X({ aula: 'hyrox7', valor: 20, pago: true }) }));
    await nao(por(visita, 'agenda/' + d, { n: X({ pago: true }) })); await nao(por(visita, 'agenda/' + d, { n: X({ aula: 'nao-existe' }) }));
  }
  await nao(por(visita, 'agenda/' + A, { n: X({ aula: 'musc', hora: '18:00', serie: 'nossa', valor: 20 }) })); await nao(por(visita, 'agenda/' + A, { n: X({ aula: 'musc', hora: '18:00' }) }));
  await ok(por(visita, 'agenda/' + A, { m: X({ aula: 'musc', hora: '18:00', serie: 'propria' }) }));
  await ok(por(prof, 'agenda/' + A, { n: X({ aula: 'hyrox7', valor: 20, via: 'recepção' }) }));
});
test('aluno nao cancela aula com diaria paga, mas marca presenca', async () => {
  await por(dono, 'agenda/' + H, { pg: { ...X({ cid: 'ana', aula: 'hyrox7', valor: 20, pago: true }) } });
  await nao(tira(ana, 'agenda/' + H, 'pg')); await ok(por(ana, 'agenda/' + H, { pg: { pres: '07:00' } }));
});
test('aluno poe, troca e tira a propria foto de perfil, e so a dele', async () => {
  const p = doc(ana, 'clientes/ana'); await ok(setDoc(p, { foto: 'data:image/jpeg;base64,QQ==' }, { merge: true })); await ok(setDoc(p, { foto: 'data:image/jpeg;base64,Qg==' }, { merge: true }));
  await ok(updateDoc(p, { foto: deleteField() })); await nao(setDoc(doc(ana, 'clientes/bia'), { foto: 'x' }, { merge: true })); await nao(setDoc(p, { foto: 'x', nome: 'Outra' }, { merge: true }));
});
test('aluno guarda os proprios treinos concluidos, e so os dele', async () => {
  const p = doc(ana, 'clientes/ana'), l = [{ d: H, i: 0, n: 'A' }];
  await ok(setDoc(p, { seq: { t1: l } }, { merge: true })); await ok(setDoc(p, { seq: { t2: l, t1: deleteField() } }, { merge: true })); await ok(setDoc(p, { foto: 'x' }, { merge: true }));
  await nao(setDoc(doc(ana, 'clientes/bia'), { seq: { t1: l } }, { merge: true })); await nao(setDoc(p, { seq: { t1: l }, nome: 'Outra' }, { merge: true })); await nao(setDoc(p, { seq: 'x' }, { merge: true }));
  await nao(setDoc(p, { seq: Object.fromEntries([...Array(50)].map((_, i) => ['t' + i, l])) }, { merge: true })); await nao(setDoc(doc(naoConferida, 'clientes/ana'), { seq: { t1: l } }, { merge: true }));
  await ok(setDoc(doc(prof, 'clientes/ana'), { seq: { t1: l } }, { merge: true }));
});
test('conta que o servidor nao conferiu nao le nem grava nada', async () => {
  const db = naoConferida;
  await nao(getDocs(query(collection(db, 'clientes'), where('cpf', '==', CPF), limit(1)))); await nao(getDoc(doc(db, 'clientes/ana')));
  for (const p of ['planos/p', 'agenda/' + H, 'checkins/' + H, 'assinaturas/ana', 'config/treino']) await nao(getDoc(doc(db, p)));
  await nao(por(db, 'agenda/' + A, { n: R('ana', 'Ana') })); await nao(setDoc(doc(db, 'acessos/u4'), { cid: 'ana' })); await nao(getDoc(doc(db, 'acessos/u1')));
});
test('aluno nao mexe no proprio registro de acesso', async () => { await nao(setDoc(doc(ana, 'acessos/u1'), { cid: 'bia' })); await nao(deleteDoc(doc(ana, 'acessos/u1'))); });
test('feriado e horario especial: so entram as aulas da lista do dia', async () => {
  const Q = 'e' + A.replace(/-/g, '') + '-hyrox-0730', q = { aula: Q };
  await por(dono, 'agenda/' + H, {}); await setDoc(doc(dono, 'aulas/' + Q), { mod: 'cross', hora: '07:30', dias: [], data: A });
  await nao(por(ana, 'agenda/' + A, { n: R('ana', 'Ana', q) })); // ainda nao esta na lista de nenhum dia
  await setDoc(doc(dono, 'diasEspeciais/' + A), { nome: 'Vespera', fechado: false, aulas: [Q] }); await setDoc(doc(dono, 'diasEspeciais/' + dia(3)), { nome: 'Feriado', fechado: true, aulas: [] });
  for (const db of [ana, visita]) { await ok(getDoc(doc(db, 'diasEspeciais/' + A))); await ok(getDocs(collection(db, 'diasEspeciais'))); await nao(setDoc(doc(db, 'diasEspeciais/' + A), { aulas: ['cross6'] })); }
  await nao(getDoc(doc(naoConferida, 'diasEspeciais/' + A)));
  await nao(por(ana, 'agenda/' + A, { n: R('ana', 'Ana') })); await ok(por(ana, 'agenda/' + A, { n: R('ana', 'Ana', q) }));
  await nao(por(visita, 'agenda/' + A, { v: X() })); await ok(por(visita, 'agenda/' + A, { v: X(q) }));
  await nao(setDoc(doc(ana, 'agenda/' + dia(3)), { lista: { n: R('ana', 'Ana') } })); await nao(por(visita, 'agenda/' + dia(3), { v: X() }));
  await nao(por(ana, 'agenda/' + dia(2), { n: R('ana', 'Ana', q) })); await ok(tira(ana, 'agenda/' + A, 'a1')); // cancelar continua valendo
  await ok(por(prof, 'agenda/' + dia(3), { n: R('ana', 'Ana') }));
});
