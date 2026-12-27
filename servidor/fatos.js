'use strict';
/* Conferencia do que a IA escreve sobre aula experimental, diaria, planos e horarios.
   A IA recebe os dados certos, mas pode misturar (ja disse que a experimental de HYROX era gratuita).
   Aqui cada frase e comparada com o cadastro. A frase que nao bate sai, e entra o texto do sistema no lugar. */
const DIAS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[!.,;]+/g, ' ').replace(/\s+/g, ' ').trim();
const brl = v => 'R$ ' + Number(v).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.');

/* "CrossTraining", "Cross Training" e "crossfit" sao a mesma modalidade para quem escreve. */
const chave = nome => { const n = norm(nome); return /^cross/.test(n) ? 'cross' : /hyrox/.test(n) ? 'hyrox' : /muscula/.test(n) ? 'muscula' : /pilates/.test(n) ? 'pilates' : n.split(' ')[0]; };
const acha = k => k === 'hyrox' ? 'h[iy]ro[xs]\\w*' : k.replace(/[^a-z0-9]/g, '.') + '\\w*';
const chaves = mods => [...new Set(Object.values(mods).map(m => chave(m.nome)))].filter(k => k.length > 3);
const citadas = (t, mods) => { const n = norm(t); return chaves(mods).filter(k => new RegExp('\\b' + acha(k)).test(n)); };
const nomeDe = (k, mods) => Object.values(mods).find(m => chave(m.nome) === k)?.nome || k;

/* Horarios das aulas da semana, por modalidade. */
function grade(aulas, nome, quer = () => true) {
  const g = {}; for (const a of Object.values(aulas).filter(a => !a.data && quer(nome(a.mod)))) ((g[nome(a.mod)] ||= {})[(a.dias || []).map(Number).sort().map(d => DIAS[d].slice(0, 3)).join(', ')] ||= []).push(a.hora + (a.fim ? '-' + a.fim : ''));
  return Object.entries(g).sort(([a], [b]) => a.localeCompare(b, 'pt-BR')).map(([m, x]) => `*${m}*\n` + Object.entries(x).map(([d, h]) => `${d}: ${[...new Set(h)].sort().join(', ')}`).join('\n')).join('\n\n');
}
const planosDe = ({ cfg, planos }) => Object.entries(planos).filter(([id, p]) => cfg.planos?.[id] === true && +p.valor > 0).map(([, p]) => p).sort((a, b) => a.valor - b.valor);
const linhaPlano = (p, mods) => `• *${p.nome}*: ${brl(p.valor)} (${p.periodo || 'Mensal'})${p.mods?.length ? '\n  ' + p.mods.map(m => (mods[m]?.nome || m) + (p.lim?.[m] ? ` ${p.lim[m]}x por semana` : ' livre')).join(', ') : ''}`;

/* O que vale para a experimental de cada modalidade. */
const regra = k => k === 'hyrox' ? 'paga' : k === 'muscula' ? 'serie' : k === 'pilates' ? 'equipe' : 'gratis';
function experimental(ks, { mods, diaria, link }) {
  const l = (ks.length ? ks : chaves(mods)).map(k => [k, regra(k)]).sort((a, b) => ['gratis', 'paga', 'serie', 'equipe'].indexOf(a[1]) - ['gratis', 'paga', 'serie', 'equipe'].indexOf(b[1])), v = brl(diaria);
  const fr = l.map(([k, r]) => { const n = nomeDe(k, mods); return r === 'gratis' ? `A aula experimental de ${n} é gratuita.` : r === 'paga' ? `A de ${n} é paga: ${v}, o valor de uma diária.` : r === 'serie' ? `A de ${n} é gratuita para quem já traz o próprio treino. Se a 3REX montar a série, custa ${v}, o valor de uma diária.` : `A de ${n} é combinada com a equipe.`; });
  if (fr.length) fr[0] = fr[0].replace(/^A de /, 'A aula experimental de ');
  return fr.join('\n') + (l.some(([, r]) => r === 'paga' || r === 'serie') ? `\n${l.length > 1 ? 'Quando é paga, você' : 'Você'} paga e marca por aqui: ${link}` : '');
}

const TESTE = /\b(?:experimenta\w*|aula teste|aula de teste|aula gratis|aula gratuita|dia de teste)\b/;
const GRATIS = /\b(?:gratis|gratuit\w*|sem custo|de graca|nao (?:paga|custa)|cortesia)\b/, NAOGRATIS = /\bnao (?:e|eh|sao|sai|fica) (?:de )?(?:gratis|gratuit\w*|graca)\b/, PAGO = /r\$|\b(?:pag[ao]\w*|custa\w*|diaria)\b/;
const PARCEIRO = /\b(?:wellhub|well hub|hub|gympass|total ?pass)\b/;
const NEGA = /\b(?:nao|sem|exceto|menos|fecha\w*|nem)\b/;
const frases = s => String(s).match(/[^\n]*?(?:[.!?…]+(?=\s|$)|\n|$)\s*/g).filter(Boolean);
const valores = s => [...String(s).matchAll(/R\$\s*(\d[\d.]*(?:,\d{1,2})?)/g)].map(m => ({ i: m.index, v: Number(m[1].replace(/\.(?=\d{3})/g, '').replace(/\.$/, '').replace(',', '.')) }));
const horas = s => [...String(s).matchAll(/\b(\d{1,2})(?::(\d{2})|\s?h(?:oras?|s)?(\d{2})?(?![a-z]))/gi)].filter(m => +m[1] >= 5 && +m[1] < 24 && !/^\s*(?:de antecedência|antes|de duração|de aula)/i.test(s.slice(m.index + m[0].length))).map(m => ({ i: m.index, v: +m[1] * 60 + +(m[2] || m[3] || 0) }));
/* semAcento guarda o tamanho do texto, para as posicoes continuarem valendo */
const semAcento = s => [...String(s)].map(c => { const x = c.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); return x.length === c.length ? x : c; }).join('');
function diasDe(s) {
  const n = semAcento(s), D = DIAS.map(d => semAcento(d)), r = [];
  for (const m of n.matchAll(new RegExp(`\\b(${D.join('|')})s?(?:-feira)?(?: (?:a|ate) (${D.join('|')})\\b)?`, 'g'))) { const a = D.indexOf(m[1]), b = m[2] ? D.indexOf(m[2]) : a; for (let d = a; ; d = (d + 1) % 7) { r.push({ i: m.index, v: d }); if (d === b) break; } }
  return r;
}
/* cada valor pertence ao nome que vem antes dele, ou ao que vem depois: aceita se um dos dois jeitos fecha */
const bate = (vals, nomes, vale) => !vals.length || !nomes.length || ['antes', 'depois'].some(lado => vals.every(x => {
  const a = nomes.filter(n => n.i <= x.i).at(-1), d = nomes.find(n => n.i > x.i), n = lado === 'antes' ? a || d : d || a; return vale(n.k, x.v);
}));

/* D: { cfg, planos, mods, aulas, dias, fotos, aprendeu }. Devolve { resposta, trocou: ['experimental' | 'preco' | 'horario' | 'parceiro'] } */
function confere(resposta, { t, antes = '', D, fontes = [], diaria, link }) {
  const { mods, aulas, cfg } = D, P = planosDe(D), nt = norm(t), daPergunta = citadas(t, mods), tTeste = TESTE.test(nt);
  const apelidos = new Map(); for (const p of P) { const n = semAcento(p.nome).trim().replace(/^plano /, ''); for (const a of [n, n.split(' ')[0]]) if (a === n || a.length > 2 && !chaves(mods).includes(chave(a))) apelidos.set(a, [...(apelidos.get(a) || []), p]); }
  const nomesDePlano = s => { const n = semAcento(s), r = []; for (const [a, ps] of [...apelidos].sort((x, y) => y[0].length - x[0].length)) for (const m of n.matchAll(new RegExp('(?<![a-z0-9])' + a.replace(/[^a-z0-9 ]/g, '.') + '(?![a-z0-9])', 'g'))) if (!r.some(x => m.index >= x.i && m.index < x.f)) r.push({ i: m.index, f: m.index + a.length, k: ps }); for (const m of n.matchAll(/\bdiaria\b/g)) if (!r.some(x => m.index >= x.i && m.index < x.f)) r.push({ i: m.index, f: m.index + 6, k: [{ nome: 'Diária', valor: diaria }] }); return r.sort((x, y) => x.i - y.i); };
  const posMods = s => { const n = semAcento(s); return chaves(mods).flatMap(k => [...n.matchAll(new RegExp('\\b' + acha(k), 'g'))].map(m => ({ i: m.index, k }))).sort((a, b) => a.i - b.i); };
  /* horarios que valem: a agenda do sistema, mais o que a equipe escreveu ou pos em imagem sobre a modalidade */
  const texto = [cfg.funciona, cfg.info, ...(D.aprendeu || []).map(x => x.r)].filter(Boolean).join('\n'), extra = k => [...texto.split('\n').filter(l => citadas(l, mods).includes(k) || k === 'muscula' && !citadas(l, mods).length), ...Object.values(D.fotos || {}).filter(f => citadas(f.texto, mods).includes(k)).map(f => f.texto), ...fontes].join('\n');
  const vale = new Map(), sabe = k => { if (!vale.has(k)) { const l = Object.values(aulas).filter(a => !a.data && chave(mods[a.mod]?.nome) === k), min = h => { const [a, b] = String(h || '').split(':'); return +a * 60 + +(b || 0); }, x = extra(k); const hx = horas(x), abre = k !== 'muscula' ? [] : hx.slice(1).flatMap((z, i) => /^[:\dh]*(?:oras?)?\s*(?:às|as|a|até|ate|-|–)\s*$/i.test(x.slice(hx[i].i, z.i)) ? [[hx[i].v, z.v]] : []); vale.set(k, { l: [...l.map(a => [min(a.hora), a.fim ? min(a.fim) : min(a.hora)]), ...abre], h: new Set(horas(x).map(z => z.v)), d: new Set([...l.flatMap(a => (a.dias || []).map(Number)), ...diasDe(x).map(z => z.v)]), tem: l.length > 0 || horas(x).length > 0 }); } return vale.get(k); };
  const horaOk = (k, v) => { const s = sabe(k); return !s.tem || s.h.has(v) || s.l.some(([a, b]) => v === a || v === b || k === 'muscula' && v > a && v < b); }, diaOk = (k, v) => { const s = sabe(k); return !s.d.size || s.d.has(v); };
  const especial = /\b(?:feriado|natal|ano novo|reveillon|vespera|carnaval)\b|\d{1,2}\/\d{1,2}/.test(nt + ' ' + norm(resposta));

  let ultimas = [], trocou = [], ruins = [], alvo = new Set(), planosRuins = new Set(), alvoH = new Set(); const partes = frases(resposta);
  partes.forEach((s, i) => {
    const n = norm(s), aqui = citadas(s, mods), M = aqui.length ? aqui : ultimas.length ? ultimas : daPergunta.length ? daPergunta : citadas(antes, mods); if (aqui.length) ultimas = aqui;
    const nomes = nomesDePlano(s), vs = valores(s), soPlano = nomes.some(x => x.k[0].nome !== 'Diária'), ruim = tipo => { ruins.push(i); trocou.push(tipo); };
    if ((PARCEIRO.test(n) || PARCEIRO.test(nt)) && TESTE.test(n) && !NEGA.test(n)) return ruim('parceiro');
    const livre = GRATIS.test(n) && !NAOGRATIS.test(n), pago = NAOGRATIS.test(n) || PAGO.test(n.replace(/nao (?:paga|custa)\w*/g, '')) || vs.length > 0;
    const outro = /\b(?:taxa|matricula|estacionamento|aplicativo|wi ?fi|instalar|agua|avaliacao)\b/.test(n) && !TESTE.test(n);
    if (!outro && !(soPlano && !TESTE.test(n)) && (TESTE.test(n) || tTeste || livre && /\b(?:diaria|aula)\b/.test(n)) && (livre || pago) && !fontes.some(f => /Gratuita\./.test(f))) {
      const serie = /\b(?:serie|proprio treino|treino (?:pronto|proprio)|montar|monte|monta)\b/.test(n), certo = k => { const r = regra(k); return r === 'gratis' ? livre && !pago : r === 'paga' ? pago && !livre : r === 'serie' ? serie : false; };
      if (!M.length || !M.every(certo) || vs.some(x => x.v !== diaria)) { (M.length ? M : daPergunta).forEach(k => alvo.add(k)); return ruim('experimental'); }
    }
    if (vs.length && nomes.length && !bate(vs, nomes, (ps, v) => ps.some(p => +p.valor === v))) { nomes.forEach(x => x.k.forEach(p => planosRuins.add(p))); return ruim('preco'); }
    if (especial || NEGA.test(n)) return;
    const hs = horas(s), ds = diasDe(s); if (!hs.length && !ds.length) return;
    const pos = posMods(s), ms = pos.length ? pos : M.map(k => ({ i: 0, k })); if (!ms.length) return;
    const certo = pos.length ? bate(hs, ms, horaOk) && bate(ds, ms, diaOk) : hs.every(x => M.some(k => horaOk(k, x.v))) && ds.every(x => M.some(k => diaOk(k, x.v)));
    if (!certo) { ms.forEach(x => alvoH.add(x.k)); ruim('horario'); }
  });
  if (!ruins.length) return { resposta, trocou };
  const certo = {
    experimental: () => experimental([...alvo], { mods, diaria, link }),
    parceiro: () => 'Pelo Wellhub e pelo TotalPass não temos aula experimental: Cross e HYROX você reserva pelo app deles, e na musculação é só chegar e fazer o check-in.',
    preco: () => [...planosRuins].map(p => p.nome === 'Diária' && !p.mods ? `A diária custa ${brl(diaria)}.` : linhaPlano(p, mods)).join('\n'),
    horario: () => { const g = grade(aulas, id => mods[id]?.nome || id, x => alvoH.has(chave(x))); return g || (alvoH.has('muscula') && cfg.funciona ? 'Funcionamento: ' + String(cfg.funciona).slice(0, 500) : ''); } };
  const feito = new Set(), r = partes.map((s, i) => { const j = ruins.indexOf(i); if (j < 0) return s; const tipo = trocou[j]; if (feito.has(tipo)) return ''; feito.add(tipo); const c = certo[tipo](); return c ? '\n' + c + '\n' : ''; }).join('').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  return { resposta: r, trocou: [...new Set(trocou)], vazio: !r };
}

/* Pergunta direta sobre a experimental (se pode, se tem, quanto custa): o sistema responde sozinho. */
const OUTRO = /\d|\b(?:marcar|agendar|remarcar|desmarcar|cancelar|hoje|amanha|segunda|terca|quarta|quinta|sexta|sabado|domingo|horarios?|horas?|manha|tarde|noite|planos?|mensal\w*|matricul\w*|endereco|onde|estacionamento|fiz|fizemos|marquei|marcada|paguei|filh\w*|crianca\w*|esposa|marido|amig\w*|diferenca)\b/;
function perguntaExperimental(t, antes, { mods, diaria, link }) {
  const n = norm(t); if (!TESTE.test(n) || OUTRO.test(n) || PARCEIRO.test(n + ' ' + norm(antes)) || n.length > 160) return '';
  if (!/\?/.test(t) && !/\b(?:quero|queria|gostaria|posso|pode|tem|como|quanto|qual|e paga|e gratis|e gratuita|interesse)\b/.test(n)) return '';
  let q = citadas(t, mods); if (!q.length) { const c = citadas(antes, mods); if (/\b(?:dess[ae]s?|ness[ae]s?|dest[ae]s?|del[ae]s?|duas|dois|ambas)\b/.test(n) || c.length <= 2) q = c; }
  const sim = /\b(?:posso|pode|podem|tem|temos|consigo|da pra|da para|fazem|oferecem)\b/.test(n) && !/\b(?:quanto|gratis|gratuita|paga|valor|custa)\b/.test(n) ? 'Pode sim! ' : '';
  const k = q.length ? q : chaves(mods); return sim + experimental(q, { mods, diaria, link }) + (k.length > 1 ? '\n\nQual você quer fazer?' : regra(k[0]) === 'gratis' ? '\n\nMe diz qual dia fica bom pra você, que eu vejo os horários.' : '');
}
module.exports = { chave, chaves, citadas, nomeDe, grade, planosDe, linhaPlano, experimental, confere, perguntaExperimental, regra };
