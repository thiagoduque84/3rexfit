// node --test testes/extensao.test.js  (nomes e CPFs inventados)
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { gravar3rex, lerWellhub } = createRequire(import.meta.url)('../extensao-checkins/leitores.js');
const DIA = '2026-12-29'; // terça
function banco(clientes, lista = {}, aulas = { a: { mod: 'cross', dias: [2] }, b: { mod: 'hyrox', dias: [3] } }, pronto = true) {
  const d = { ['checkins/' + DIA]: { lista } }; for (const [c, o] of [['clientes', clientes], ['aulas', aulas]]) for (const k in o) d[c + '/' + k] = o[k];
  const snap = p => ({ exists: !!d[p], data: () => d[p] });
  const doc = p => ({ p, get: async () => snap(p), set: async v => { d[p] = v; }, update: async v => Object.assign(d[p], v) });
  const fs = { doc, collection: c => ({ onSnapshot: (_, f) => { setTimeout(() => f({ metadata: { fromCache: !pronto }, docs: Object.keys(d).filter(k => k.startsWith(c + '/')).map(k => ({ id: k.slice(c.length + 1), data: () => d[k] })) })); return () => {}; } }),
    runTransaction: f => f({ get: async r => snap(r.p), set: (r, v) => { d[r.p] = { lista: { ...d[r.p]?.lista, ...v.lista } }; } }) };
  globalThis.window = { HOST: { fs, auth: { currentUser: {} }, mode: 'sistema' } }; return d;
}
const W = (nome, produto = 'Musculação', hora = '06:00') => ({ k: 'W|' + nome + '|' + hora, p: 'W', nome, produto, hora }), T = (nome, cpf, produto = 'Musculação') => ({ k: 'T|' + cpf + '|07:00', p: 'T', nome, cpf, produto, hora: '07:00' });
const lista = d => Object.values(d['checkins/' + DIA].lista), clis = d => Object.keys(d).filter(k => k.startsWith('clientes/'));

test('nome igual, sem ligar para acento e maiúscula, ativa a diária', async () => {
  const d = banco({ c1: { nome: 'JOÃO DA SILVA PRADO' } }), r = await gravar3rex(DIA, [W('Joao Silva Prado', 'Cross training')]);
  assert.equal(r.res[0].como, 'nome'); assert.deepEqual(lista(d), [{ cid: 'c1', nome: 'JOÃO DA SILVA PRADO', hora: '06:00', origem: 'Wellhub', via: 'wellhub', mod: 'cross' }]);
});
test('quem não existe ganha cadastro só com o nome, e no outro dia é achado mesmo com o nome corrigido', async () => {
  const d = banco({ c1: { nome: 'OUTRA PESSOA' } }); let r = await gravar3rex(DIA, [W('Rita Nova')]); assert.equal(r.res[0].como, 'novo'); const id = r.res[0].cid;
  assert.equal(d['clientes/' + id].nome, 'RITA NOVA'); assert.equal(d['clientes/' + id].cpf, '');
  d['clientes/' + id].nome = 'RITA NOVA DE SOUZA'; d['checkins/' + DIA].lista = {}; r = await gravar3rex(DIA, [W('Rita Nova')]); assert.equal(r.res[0].cid, id); assert.equal(clis(d).length, 2);
});
test('TotalPass acha pelo CPF, mesmo com nome diferente', async () => { banco({ c1: { nome: 'ANA', cpf: '111.222.333-44' } }); assert.equal((await gravar3rex(DIA, [T('Ana Paula Lima', '11122233344')])).res[0].cid, 'c1'); });
test('TotalPass com CPF diferente não usa o cadastro de mesmo nome', async () => { banco({ c1: { nome: 'ANA LIMA', cpf: '99988877766' } }); const r = await gravar3rex(DIA, [T('Ana Lima', '11122233344')]); assert.equal(r.res[0].como, 'novo'); });
test('TotalPass preenche o CPF do cadastro que só tinha o nome', async () => { const d = banco({ c1: { nome: 'ANA LIMA', cpf: '' } }); await gravar3rex(DIA, [T('Ana Lima', '11122233344')]); assert.equal(d['clientes/c1'].cpf, '11122233344'); });
test('dois com o mesmo nome: não chuta', async () => { const d = banco({ c1: { nome: 'ANA LIMA' }, c2: { nome: 'ANA LIMA' } }); assert.equal((await gravar3rex(DIA, [W('Ana Lima')])).res[0].como, 'duvida'); assert.equal(lista(d).length, 0); assert.equal(clis(d).length, 2); });
test('nome mais comprido só vale se for único, do Wellhub e sem plano', async () => {
  banco({ c1: { nome: 'ANA LIMA COSTA', origem: 'Wellhub' } }); assert.equal((await gravar3rex(DIA, [W('Ana Lima')])).res[0].como, 'parecido');
  banco({ c1: { nome: 'ANA LIMA COSTA', origem: 'Particular' } }); assert.equal((await gravar3rex(DIA, [W('Ana Lima')])).res[0].como, 'novo');
  banco({ c1: { nome: 'ANA LIMA COSTA', origem: 'Wellhub', contratos: { k: { fim: '2027-01-10' } } } }); assert.equal((await gravar3rex(DIA, [W('Ana Lima')])).res[0].como, 'novo');
});
test('quem já entrou hoje não conta duas vezes, nem lendo de novo', async () => {
  const d = banco({ c1: { nome: 'ANA LIMA' } }, { x: { cid: 'c1', origem: 'Particular' } }); await gravar3rex(DIA, [W('Ana Lima')]); await gravar3rex(DIA, [W('Ana Lima', 'Musculação', '18:00')]); assert.equal(lista(d).length, 1);
});
test('dia só de HYROX: Cross do Wellhub vira HYROX', async () => { const d = banco({ c1: { nome: 'ANA LIMA' } }, {}, { b: { mod: 'hyrox', dias: [2] } }); await gravar3rex(DIA, [W('Ana Lima', 'Cross training')]); assert.equal(lista(d)[0].mod, 'hyrox'); });
test('sem login não grava', async () => { banco({}); window.HOST.auth.currentUser = null; assert.equal((await gravar3rex(DIA, [W('A B')])).erro, 'login'); });
test('nome parecido lido de novo no mesmo dia continua sendo a mesma pessoa', async () => {
  const d = banco({ c1: { nome: 'ANA LIMA COSTA', origem: 'Wellhub' } }); await gravar3rex(DIA, [W('Ana Lima')]); const r = await gravar3rex(DIA, [W('Ana Lima')]);
  assert.equal(r.res[0].cid, 'c1'); assert.equal(clis(d).length, 1); assert.equal(lista(d).length, 1);
});

test('Wellhub: o selo NOVO da foto não vira o nome do aluno', async () => {
  const li = t => ({ innerText: t }), bot = t => ({ textContent: 'Atualizar', parentElement: { textContent: t } });
  const antes = globalThis.document;
  globalThis.document = { querySelectorAll: s => s === 'button' ? [bot('0 Check-ins para validar Atualizar'), bot('2 Check-ins validados Atualizar')] : [li('NOVO\nAna de Lima\nCross training\nValidado às 07h53'), li('Bia Souza\nMusculação\nValidado às 6h42')] };
  try {
    assert.deepEqual(await lerWellhub(), { pend: 0, itens: [{ p: 'W', nome: 'Ana de Lima', produto: 'Cross training', hora: '07:53' }, { p: 'W', nome: 'Bia Souza', produto: 'Musculação', hora: '06:42' }] });
  } finally { globalThis.document = antes; }
});
