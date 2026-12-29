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
  return fr.join('\n') + (l.some(([, r]) => r !== 'equipe') ? `\n${!l.some(([, r]) => r === 'paga' || r === 'serie') ? 'Para marcar' : l.length > 1 || l[0][1] === 'serie' ? 'Para marcar (e pagar, quando é paga)' : 'Para pagar e marcar'}, é só escolher o dia e o horário por aqui: ${link}` : '');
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
  return sim + experimental(q, { mods, diaria, link });
}
/* A pessoa falou de alguem: nada pode ser feito com os dados de quem escreve. */
const GENTE = '(?:espos[oa]|mulher|marido|namorad[oa]|noiv[oa]|filh[oa]s?|mae|pai|irma|irmao|amig[oa]s?|sobrinh[oa]|cunhad[oa]|sogr[oa]|prim[oa]|ti[oa]|av[oo]|vizinh[oa]|colega|enteado|enteada|companheir[oa]|parceir[oa]|sogros|pais)';
const ALGUEM = new RegExp(`\\b(?:(?:a |o )?(?:minha|meu|minhas|meus) ${GENTE}|outra pessoa|(?:ela|ele) (?:quer|queria|vai|pode|gostaria|precisa)|(?:pra|para|pro) (?:ela|ele|uma? ${GENTE})|(?:nome|cpf|treino|plano|cadastro|matricula) (?:dela|dele))\\b`);
const SOCITOU = new RegExp(`${GENTE} (?:\\w+ )?(?:me )?(?:indicou|recomendou|falou|disse|treina|ja treina|faz|contou|passou)\\b`);
const PARAMIM = /\b(?:pra|para) mim\b|\bme (?:matricular|inscrever|cadastrar)\b|\b(?:meu (?:plano|treino|cadastro|nome|cpf)|minha (?:matricula|mensalidade|aula|ficha))\b|\b(?:sou eu|e meu|eu mesm[oa]|eu quero)\b/;
function paraOutra(t, antes = []) { // antes: as ultimas mensagens da pessoa, sem a atual
  const n = norm(t), cita = s => ALGUEM.test(s) && !SOCITOU.test(s); if (cita(n)) return true; if (PARAMIM.test(n) || ALGUEM.test(n)) return false;
  for (const x of [...antes].reverse().map(norm)) { if (cita(x)) return true; if (PARAMIM.test(x)) return false; } return false;
}
/* Quer marcar a experimental: o sistema manda o link, e a propria pessoa marca. */
const PRAELA = '\n\nVocê pode encaminhar o link pra pessoa ou abrir e preencher com os dados dela.';
const linkMarcar = (link, outra) => `É só escolher a modalidade, o dia e o horário por aqui: ${link}` + (outra ? PRAELA : '');
/* A pessoa respondeu ao convite do sistema para a experimental. dela: o que ela escreveu antes. Devolve o texto, ou '' quando a IA deve responder. */
function respondeConvite(t, dela, { mods, diaria, link }) {
  const n = /^\s*👍/u.test(t) ? 'sim' : norm(t).replace(/[^a-z0-9 ?]/g, ' ').replace(/\s+/g, ' ').trim();
  if (/^(?:nao|agora nao|hoje nao|nao obrigad[oa]|nao quero|nao precisa|sem interesse|depois eu vejo|vou pensar|vou ver|quem sabe depois|mais pra frente)(?: (?:muito )?obrigad[oa]| por enquanto| agora| valeu)*$/.test(n)) return 'Tudo bem! Qualquer dúvida, é só me chamar por aqui.';
  if (!/^(?:(?:oi|ah|opa|sim|ss|s|quero|eu quero|quero sim|queria|gostaria|claro|bora|vamos|vamos sim|vamos la|pode ser|pode|com certeza|tenho interesse|tenho|aceito|topo|ok|beleza|blz|isso|show|otimo|legal|adoraria|manda(?: o link)?|manda ai|me manda(?: o link)?|como (?:eu )?(?:faco|marco|agendo)(?: (?:pra|para) (?:marcar|agendar))?|marcar|agendar|fazer|uma|a|aula|experimental|por favor|sim por favor|muito)(?: |\?|$)+)+$/.test(n)) return '';
  const q = citadas(dela, mods).filter(k => regra(k) !== 'equipe');
  return q.some(k => regra(k) !== 'gratis') ? 'Boa! ' + experimental(q, { mods, diaria, link }) : 'Boa! ' + linkMarcar(link, false);
}
function pedeExperimental(t, antes, { mods, diaria, link }) {
  const n = norm(t); if (!TESTE.test(n) || n.length > 200 || PARCEIRO.test(n + ' ' + norm(antes)) || !/\b(?:marcar|agendar|fazer|quer\w*|gostaria|interesse|vamos|bora)\b/.test(n)) return '';
  if (/\b(?:cancelar|desmarcar|remarcar|trocar|marquei|marcada|marcado|agendada|agendei|fiz|fizemos|paguei|horarios?|vagas?|quanto|gratis|gratuita|custa|valor|filh\w*|crianca\w*|menor|\d+ anos|planos?|matricul\w*|endereco|onde|estacionamento|diferenca)\b/.test(n)) return '';
  const q = citadas(t, mods); if (q.some(k => regra(k) === 'equipe')) return ''; const outra = paraOutra(t);
  return q.some(k => regra(k) !== 'gratis') ? experimental(q, { mods, diaria, link }) + (outra ? PRAELA : '') : 'Claro! ' + linkMarcar(link, outra);
}

/* A IA nao pode dizer que fez algo no sistema. exp: aulas experimentais que o sistema confirma; pago: pagamento aprovado; aluno: numero reconhecido.
   Devolve '' ou o tipo do que foi dito sem confirmacao: 'marcar' | 'pago' | 'outro' | 'equipe'. */
const HIP = /\b(?:quando|se|caso|depois (?:de|que)|antes (?:de|que)|assim que|apos|ao|precis\w*|dev\w+|podem?|poder\w*|tem que|ser|sao|sem|nao|nunca|ainda|sempre|qualquer|cada|quem)\b/;
const COND = /\b(?:quando|se|caso|assim que|depois que|apos)\b/; // vale para a frase toda: "assim que pagar, a matricula fica ativa"
const FIZ = /\b(marquei|agendei|reservei|encaixei|garanti|confirmei|remarquei|desmarquei|cancelei|matriculei|inscrevi|cadastrei|troquei|alterei|tranquei)\b/;
const FAREI = /\b(?:vou|irei|posso|consigo|deixa que eu|deixa eu|ja)\s+(?:(?:ja|te|lhe|a|o|ela|ele|so|deixar|entao|agora)\s+)*(marcar|agendar|reservar|encaixar|garantir|remarcar|desmarcar|cancelar|trancar)\b/;
const FEITO = /\b(marcad|agendad|reservad|garantid|confirmad|remarcad|desmarcad|matriculad|inscrit|cancelad|trancad|trocad)([oa]s?)\b/g;
const PAGOU = /\b(?:pagamento|pix|mensalidade)\b[^,;:!?]{0,40}\b(?:aprovad|confirmad|caiu|recebid|entrou|chegou)\w*|\brecebemos (?:o )?(?:seu )?pagamento\b|\b(?:matricula|plano)\b[^,;:!?]{0,30}\b(?:ativ[oa]|ativad[oa]|feita|concluida|confirmada|finalizada)\b/;
const CHAMOU = /\b(?:avisei|chamei|acionei|comuniquei|repassei)\b.{0,30}\b(?:equipe|pessoal|recepcao|professor\w*)\b|\bvou (?:avisar|chamar|repassar|verificar|confirmar|checar|pedir|passar|ver)\b.{0,40}\b(?:equipe|pessoal|recepcao|professor\w*)\b|\b(?:anotei|registrei)\b.{0,20}\b(?:pedido|recado|solicitacao|reclamacao)\b/;
const tipoDe = v => /^(?:mar[cq]|agend|reserv|encaix|garant|confirm)/.test(v) ? 'marcar' : 'outro';
function afirmou(resposta, { exp = [], pago = false, aluno = false, passar = false, chamada = false } = {}) {
  const bateExp = s => { const h = horas(s).map(x => x.v), d = [...semAcento(s).matchAll(/\bdia (\d{1,2})\b|\b(\d{1,2})\/\d{1,2}/g)].map(m => +(m[1] || m[2])); return exp.some(x => { const [a, b] = String(x.hora || '').split(':'); return h.every(v => v === +a * 60 + +(b || 0)) && d.every(v => v === +String(x.data).slice(8)); }); };
  for (const s of frases(resposta)) {
    const n = semAcento(s); if (/\?\s*$/.test(s.trim())) continue;
    const fiz = n.match(FIZ); if (fiz) return tipoDe(fiz[1]);
    const farei = n.match(FAREI); if (farei && !/\bnao\b/.test(n.slice(0, farei.index))) return tipoDe(farei[1]);
    const pg = n.match(PAGOU); if (pg && !pago && !COND.test(n.slice(0, pg.index)) && !HIP.test(n.slice(0, pg.index).split(/[,;:!]/).pop() + pg[0])) return 'pago';
    if (!pg) for (const m of n.matchAll(FEITO)) {
      const pre = n.slice(0, m.index).split(/[,;:!]/).pop(), pos = n.slice(m.index + m[0].length);
      if (COND.test(n.slice(0, m.index)) || HIP.test(pre) || /\be\s$/.test(pre) && /^\s+(?:pel[oa]|por|n[oa]|com|direto)\b/.test(pos) || /s$/.test(m[2]) && !/\b(?:suas?|seus?|estao|ficaram|foram|pront\w*)\b/.test(n) || /\b(?:feriado|fechad\w)\b/.test(n)) continue;
      const tipo = tipoDe(m[1]); if (tipo === 'marcar' && bateExp(s) || /^(?:matriculad|inscrit)/.test(m[1]) && (pago || aluno)) continue; return tipo;
    }
    if (/\b(?:espero|esperamos|aguardo|aguardamos)\b.{0,40}\bas \d/.test(n) && !bateExp(s)) return 'marcar';
  }
  return !passar && !chamada && frases(resposta).some(s => !/\?\s*$/.test(s.trim()) && CHAMOU.test(semAcento(s)) && !/\b(?:se|caso|quer que|nao)\b/.test(semAcento(s))) ? 'equipe' : '';
}
module.exports = { chave, chaves, citadas, nomeDe, grade, planosDe, linhaPlano, experimental, confere, perguntaExperimental, pedeExperimental, respondeConvite, PARCEIRO, paraOutra, linkMarcar, afirmou, TESTE, regra };
