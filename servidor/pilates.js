'use strict';
/* Horario fixo do Pilates escolhido pelo aluno ao renovar no app. Mesma regra da tela (index.html, "Pilates: horario fixo"): turno e quantidade de dias do plano, e vaga.
   Aqui vale o numero de vagas da grade; a vaga a mais de cada horario e so da equipe, no sistema. */
const { erro, soma } = require('./pagamento');
const DIAS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'], LIM = 11; // 1 dia de carencia + 10 bloqueado (nos outros planos, 15)
const sem = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const turno = n => { const m = /manha/.test(sem(n)), t = /tarde|noite/.test(sem(n)); return m === t ? '' : m ? 'm' : 't'; };
const noTurno = (h, t) => !t || (t === 'm') === (h < '12:00');
const igual = (a, b) => (a?.hora || '') === (b?.hora || '') && String(a?.dias || '') === String(b?.dias || '');
const tudo = async (db, c) => Object.fromEntries((await db.collection(c).get()).docs.map(d => [d.id, d.data()]));
/* o que e Pilates: ePil olha a modalidade; pil, o plano (ou o nome dele, se o plano foi apagado) */
function regras(mods) {
  const ePil = m => m === 'pilates' || /pilates/i.test(mods[m]?.nome || '');
  return { ePil, pil: (q, nome) => q?.mods?.length ? q.mods.some(ePil) : /pilates/i.test(q?.nome || nome || ''), vezes: p => Math.max(0, ...Object.entries(p?.lim || {}).filter(([m]) => ePil(m)).map(([, x]) => +x || 0)) };
}
/* null = plano sem Pilates, ou Pilates ainda fora da grade */
async function confere(db, { cid, k, p, fixo, dia }) {
  const { ePil, pil, vezes } = regras(await tudo(db, 'modalidades'));
  if (!pil(p, k.plano)) return null;
  const gr = Object.values(await tudo(db, 'aulas')).filter(a => !a.data && ePil(a.mod) && (a.dias || []).length); if (!gr.length) return null;
  const hora = fixo?.hora, dias = Array.isArray(fixo?.dias) ? [...new Set(fixo.dias)].sort() : [], n = vezes(p);
  if (!/^\d\d:\d\d$/.test(hora || '') || !dias.length || !dias.every(d => Number.isInteger(d) && d >= 0 && d <= 6) || (n && dias.length !== n)) throw erro('Marque os dias e o horário do Pilates para continuar. Se não aparecer, feche o app e abra de novo.');
  if (!noTurno(hora, turno(p?.nome || k.plano))) throw erro('Esse horário não é do turno do seu plano. Escolha outro ou fale com a 3REX.', 409);
  const planos = await tudo(db, 'planos'), vale = c => Object.values(c.contratos || {}).some(x => !x.diaria && !(x.cancelado && x.cancelado.data <= dia) && dia <= soma(x.fim, LIM) && pil(planos[x.planoId], x.plano));
  const outros = (await db.collection('clientes').where('fixo.hora', '==', hora).get()).docs.filter(d => d.id !== cid).map(d => d.data()).filter(vale);
  for (const d of dias) { const a = gr.find(x => x.hora === hora && x.dias.map(Number).includes(d)), v = +a?.vagas || 0;
    if (!a) throw erro(`O Pilates não tem ${hora} em ${DIAS[d]}. Escolha outro horário.`, 409);
    if (v && outros.filter(c => c.fixo.dias.includes(d)).length >= v) throw erro(`O horário ${hora} está lotado em ${DIAS[d]}. Escolha outro ou fale com a 3REX.`, 409); }
  return { hora, dias };
}
/* dias depois do vencimento em que o plano ainda renova pelo vencimento antigo. outro = o prazo dos outros planos */
const limite = async (db, k, p, outro) => regras(await tudo(db, 'modalidades')).pil(p, k.plano) ? LIM : outro;
module.exports = { confere, igual, limite, regras, tudo, turno, noTurno, DIAS, LIM };
