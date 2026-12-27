'use strict';
/* Regras do check-in da TotalPass. Sem acesso direto a rede ou banco, para poder ser testado sozinho. */
const crypto = require('crypto');
const dig = s => String(s ?? '').replace(/\D/g, '');

function agoraBR(d = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(d).map(x => [x.type, x.value]));
  return { dia: `${p.year}-${p.month}-${p.day}`, hora: `${p.hour}:${p.minute}` };
}
function chaveOk(recebida, certa) {
  if (!certa || typeof recebida !== 'string') return false;
  const h = s => crypto.createHash('sha256').update(s).digest();
  return crypto.timingSafeEqual(h(recebida), h(certa));
}
/* So aceita enderecos de validacao da propria TotalPass: o link vem dentro do aviso. */
function linkValido(u) {
  try {
    const x = new URL(u);
    return x.protocol === 'https:' && !x.port && !x.username && /(^|\.)totalpass\.com(\.br)?$/.test(x.hostname) && x.pathname.length > 1;
  } catch { return false; }
}
const idDe = link => 'tp' + crypto.createHash('sha256').update(new URL(link).pathname + new URL(link).search).digest('hex').slice(0, 20);

/* Todos os enderecos oficiais da TotalPass que vieram no aviso, em qualquer nivel: [campo, endereco]. */
function links(o, n = 0) {
  if (!o || typeof o !== 'object' || n > 4) return [];
  return Object.entries(o).slice(0, 40).flatMap(([k, v]) => typeof v === 'string' ? (v.length < 600 && linkValido(v) ? [[k.slice(0, 30), v]] : []) : links(v, n + 1));
}

/* Formato do aviso para diagnostico: nomes de campos e endereco com os codigos escondidos, nunca valores pessoais. */
function formato(a) {
  const campos = (o, n = 0) => o && typeof o === 'object' && !Array.isArray(o) ? '{' + Object.keys(o).slice(0, 20).map(k => k.slice(0, 30) + (n < 2 && o[k] && typeof o[k] === 'object' ? campos(o[k], n + 1) : '')).join(',') + '}' : typeof o;
  let link = typeof a?.endpoint;
  try { const x = new URL(a.endpoint); link = x.protocol + '//' + x.host + x.pathname.split('/').map(p => p.length > 24 || (p.length > 8 && /\d/.test(p)) ? '***' : p).join('/') + (x.search ? '?***' : ''); } catch { if (link === 'string') link = 'texto que nao e endereco'; }
  const outros = links(a).map(([k, u]) => { const x = new URL(u); return k + '=' + x.host + x.pathname.split('/').map(p => p.length > 24 || (p.length > 8 && /\d/.test(p)) ? '***' : p).join('/') + (x.search ? '?***' : ''); });
  return `tipo=${String(a?.type).slice(0, 40)} link=${link} campos=${campos(a)}${outros.length ? ' links=' + outros.slice(0, 4).join(' ; ') : ''}`;
}

/* Confirma o check-in no link da TotalPass. Se a rede falhar, tenta de novo: o check-in vale so 90 minutos.
   incerto = uma tentativa anterior ficou sem resposta e pode ter valido la. */
const fora = st => st === 0 || st === 429 || st >= 500;
function criarValidador({ fetch: f = fetch, dormir = ms => new Promise(k => setTimeout(k, ms)), esperas = [1000, 3000] } = {}) {
  const uma = async link => {
    try {
      for (let u = link, n = 0; ; n++) {
        const r = await f(u, { method: 'POST', redirect: 'manual', headers: { 'Content-Type': 'application/json' }, body: '{}', signal: AbortSignal.timeout(10000) });
        const vai = r.status >= 300 && r.status < 400 && r.headers.get('location');
        if (vai && n < 3) { const x = new URL(vai, u).href; if (linkValido(x)) { u = x; continue; } } // mudou de endereco: segue so dentro da TotalPass
        return { status: r.status, texto: (await r.text()).slice(0, 2000) };
      }
    } catch { return { status: 0, texto: '' }; }
  };
  return async link => {
    let v = await uma(link), incerto = false;
    for (const ms of esperas) { if (!fora(v.status)) break; incerto = incerto || v.status !== 429; await dormir(ms); v = await uma(link); }
    return { ...v, incerto };
  };
}

/* dep: { validar(link) -> {status, texto, incerto}, banco: { jaTratado(id), acharCliente(cpf), gravar(r), falhou(r) } } */
async function tratarAviso(corpo, dep, quando = new Date()) {
  const a = corpo && typeof corpo === 'object' ? corpo : {};
  if (a.type !== 'CHECK_IN_CREATED') return { http: 200, r: 'ignorado' };
  if (!linkValido(a.endpoint)) return { http: 400, r: 'link invalido' };
  const id = idDe(a.endpoint), { dia, hora } = agoraBR(quando);
  if (await dep.banco.jaTratado(id)) return { http: 200, r: 'repetido' };

  const v = await dep.validar(a.endpoint);
  const usado = /check_in_not_available/i.test(v.texto || '');
  const ok = (v.status >= 200 && v.status < 300) || (v.status === 422 && usado && !!v.incerto);
  const u = a.user || {}, cpf = dig(u.document_number);
  const cli = cpf.length === 11 ? await dep.banco.acharCliente(cpf) : null;
  const nome = String(cli?.nome || u.name || 'Aluno TotalPass').trim().slice(0, 80);
  if (fora(v.status)) { // avisa a recepcao, mas nao da como tratado: permite nova tentativa
    await dep.banco.falhou({ id, dia, hora, nome, cid: cli?.id || '', msg: 'A TotalPass não respondeu. Fale com a recepção.' });
    return { http: 502, r: 'totalpass fora do ar' };
  }
  const msg = ok ? '' : usado ? 'Este check-in já foi usado. Faça outro no app da TotalPass.' : /expir/i.test(v.texto || '') ? 'Check-in da TotalPass expirou. Faça outro no app.' : 'A TotalPass não liberou este check-in.';
  await dep.banco.gravar({ id, dia, hora, ok, msg, nome, cid: cli?.id || '', plano: String(a.check_in?.plan_code || '').slice(0, 60), status: v.status });
  return { http: 200, r: ok ? 'validado' : 'recusado' };
}
/* Feriados e horarios especiais (diasEspeciais/{dia}: { nome, fechado, aulas: [ids] }): existindo, so valem as aulas da lista, no lugar da grade da semana.
   A mesma regra esta nas telas (aulasDia) e no firestore.rules (rola). */
const aulaNoDia = (aid, a, dia, esp) => esp ? (esp.aulas || []).includes(aid) : (a.dias || []).map(Number).includes(new Date(dia + 'T12:00:00Z').getUTCDay());
module.exports = { aulaNoDia, criarValidador, links, tratarAviso, formato, linkValido, chaveOk, agoraBR, idDe, dig };
