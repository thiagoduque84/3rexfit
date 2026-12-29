'use strict';
const $ = i => document.getElementById(i), NOME = { w: 'Wellhub', t: 'TotalPass', s: '3REX FIT' }, MOD = { cross: 'Cross', hyrox: 'HYROX', musc: 'Musculação', pilates: 'Pilates' };
const el = (t, x, c) => { const e = document.createElement(t); e.textContent = x; if (c) e.className = c; return e; };
async function mostra() {
  const { sit = {}, hist = [], pausado } = await chrome.storage.local.get(['sit', 'hist', 'pausado']), { lendo } = await chrome.storage.session.get('lendo'), d = new Date(), hoje = [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2, '0')).join('-');
  $('h').textContent = lendo ? 'lendo…' : pausado ? 'pausado' : 'a cada 2 min'; $('pa').textContent = pausado ? 'Ligar' : 'Pausar'; $('ler').disabled = !!lendo;
  $('s').replaceChildren(...['w', 't', 's'].map(k => {
    const x = sit[k], e = el('div', '', 's' + (!x ? ' v' : x.falhas ? ' e' : '')); e.append(el('b', NOME[k]));
    e.append(el('small', !x ? 'Ainda não leu' : x.falhas ? x.erro : 'Lido às ' + x.ok.slice(11) + (k === 's' ? '' : ' · ' + x.n + ' validados hoje' + (x.pend ? ' · ' + x.pend + ' esperando' : '')))); return e;
  }));
  const l = hist.filter(x => x.dia === hoje);
  $('l').replaceChildren(el('b', l.filter(x => x.cid).length + ' alunos lidos hoje'), ...l.map(x => {
    const e = el('div', x.nome); e.append(document.createElement('br'), el('small', x.hora + ' · ' + (x.p === 'W' ? 'Wellhub' : 'TotalPass') + (x.mod ? ' · ' + MOD[x.mod] : '')));
    const n = { novo: 'cadastro novo, só com o nome', parecido: 'confira: veio como ' + x.lido, duvida: 'nome repetido: ative na mão' }[x.como]; if (n) e.append(el('small', ' · ' + n, 't')); return e;
  }));
}
$('ler').onclick = () => chrome.runtime.sendMessage('ler'); $('pa').onclick = async () => { const { pausado } = await chrome.storage.local.get('pausado'); await chrome.storage.local.set({ pausado: !pausado }); };
chrome.storage.onChanged.addListener(mostra); mostra();
