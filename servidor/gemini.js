'use strict';
/* IA do atendimento pelo Gemini, do Google, no plano gratis. Mesmo contrato do criarIA (atendimento.js).
   O limite gratis e por modelo e por dia: quando um acaba, usa o proximo; quando todos acabam, avisa com { cota: true }. */
const { REGRAS, FERRAMENTAS, FORMATO, PASSOS, txt } = require('./atendimento');
const BASE = 'https://generativelanguage.googleapis.com/v1beta/', RESERVA = ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3.8-flash'], ASSINA = 'context_engineering_is_the_way_to_go';
const semExtra = o => Array.isArray(o) ? o.map(semExtra) : o && typeof o === 'object' ? Object.fromEntries(Object.entries(o).filter(([k]) => k !== 'additionalProperties').map(([k, v]) => [k, semExtra(v)])) : o;
const funcao = f => ({ name: f.name, description: f.description, ...(Object.keys(f.input_schema.properties).length ? { parameters: semExtra(f.input_schema) } : {}) });
const TOOLS = [{ functionDeclarations: [...FERRAMENTAS.map(funcao), { name: 'responder', description: 'Envia a resposta para o cliente. Termine sempre com ela, sozinha.', parameters: semExtra(FORMATO.schema) }] }];
/* os leves primeiro: tem limite gratis bem maior; entre iguais, o mais novo */
const ordena = l => l.map(n => /^(?:models\/)?(gemini-(\d+(?:\.\d+)?)-flash(-lite)?)$/.exec(n)).filter(Boolean).sort((a, b) => !!b[3] - !!a[3] || b[2] - a[2]).map(m => m[1]);
/* o limite do dia zera a meia-noite do horario do Pacifico */
const viraDia = t => { const [h, m] = new Date(t).toLocaleTimeString('en-GB', { timeZone: 'America/Los_Angeles', hour: '2-digit', minute: '2-digit' }).split(':').map(Number); return t + ((24 - h) * 60 - m) * 60e3; };

function criarGemini({ chave, modelo = '', busca = fetch, agora = Date.now, log = console.log }) {
  const pausa = new Map(); let lista = null, ate = 0;
  const pede = async (rota, corpo) => {
    const r = await busca(BASE + rota, { method: corpo ? 'POST' : 'GET', headers: { 'x-goog-api-key': chave, 'Content-Type': 'application/json' }, ...(corpo ? { body: JSON.stringify(corpo) } : {}), signal: AbortSignal.timeout(60000) });
    return { status: r.status, j: await r.json().catch(() => ({})) };
  };
  async function modelos() {
    if (modelo) return [modelo]; if (lista && agora() < ate) return lista;
    const r = await pede('models?pageSize=1000').catch(() => ({ status: 0, j: {} })), l = ordena((r.j.models || []).filter(m => m.supportedGenerationMethods?.includes('generateContent')).map(m => m.name));
    lista = l.length ? l : RESERVA; ate = agora() + (l.length ? 24 : 1) * 3600e3; return lista;
  }
  /* Devolve { j, m }. Troca de modelo quando o limite acaba, o modelo saiu do ar ou esta cheio. */
  async function gera(corpo, preferido) {
    const l = await modelos(); let cota = false, ult = '';
    for (const m of [...new Set([preferido, ...l].filter(Boolean))]) {
      if ((pausa.get(m) || 0) > agora()) { cota = true; continue; }
      if (preferido && m !== preferido) for (const c of corpo.contents) for (const p of c.parts) if (p.functionCall) p.thoughtSignature = ASSINA; // a assinatura do outro modelo nao vale neste
      let r; try { r = await pede(`models/${m}:generateContent`, corpo); } catch (e) { ult = e.name; continue; }
      if (r.status === 200) return { j: r.j, m };
      const e = r.j.error || {}; ult = r.status + ' ' + (e.status || ''); log('gemini:', m, ult);
      if (r.status === 429) { const dia = JSON.stringify(e.details || '').includes('PerDay'); pausa.set(m, dia ? viraDia(agora()) : agora() + 60e3); cota = true; }
      else if (r.status === 404) pausa.set(m, agora() + 24 * 3600e3);
      else if (r.status === 401 || r.status === 403 || (r.status === 400 && /API key/i.test(e.message || ''))) throw Object.assign(new Error('A chave do Gemini não foi aceita. Gere outra e instale de novo.'), { publico: true, status: r.status });
    }
    throw Object.assign(new Error('gemini: ' + (ult || 'sem modelo')), cota ? { cota: true, publico: true, message: 'O limite grátis da IA acabou por enquanto. Tente mais tarde.' } : {});
  }
  /* Le uma imagem de divulgacao da academia, para a IA poder tirar duvidas sobre ela. Quem confere e a equipe, na tela. */
  const LER = 'Esta é uma imagem de divulgação de uma academia. Na primeira linha, escreva só um título curto, de até 5 palavras. Nas linhas seguintes, escreva em português tudo o que ela informa: planos, valores, dias, horários e regras, uma informação por linha. Copie os números exatamente. Se algo puder ser entendido de dois jeitos, escreva igual está na imagem. Não inclua telefone nem rede social. Sem Markdown e sem comentários.';
  async function ler(mime, base64) {
    const r = await gera({ contents: [{ role: 'user', parts: [{ inlineData: { mimeType: mime, data: base64 } }, { text: LER }] }], generationConfig: { maxOutputTokens: 6000 } }, '');
    const l = (r.j.candidates?.[0]?.content?.parts || []).map(p => p.thought ? '' : p.text || '').join('').split('\n').map(x => x.replace(/^[#*\s-]+|\*+/g, '').trim()).filter(Boolean);
    return l.length > 1 ? { nome: l[0].replace(/^t[ií]tulo:\s*/i, '').slice(0, 60), texto: l.slice(1).join('\n').slice(0, 2500) } : null;
  }
  return Object.assign(async ({ ctx, agora: hoje, estado, msgs, usar }) => {
    const contents = [], fontes = []; let m = '';
    for (const x of msgs) { const role = x.de === 'cliente' ? 'user' : 'model'; if (!contents.length && role === 'model') continue; if (contents.at(-1)?.role === role) contents.at(-1).parts.push({ text: x.txt }); else contents.push({ role, parts: [{ text: x.txt }] }); }
    for (let i = 0; i < PASSOS; i++) {
      const r = await gera({ systemInstruction: { parts: [{ text: `${REGRAS}\n\n${ctx}\n\nAgora: ${hoje}.\nSituação desta conversa: ${estado}\nPara falar com o cliente, use sempre a função responder.` }] }, contents, tools: TOOLS, toolConfig: { functionCallingConfig: { mode: 'ANY' } }, generationConfig: { maxOutputTokens: 6000 } }, m); m = r.m;
      const c = r.j.candidates?.[0]?.content, ch = (c?.parts || []).filter(p => p.functionCall).map(p => p.functionCall), uso = ch.filter(f => f.name !== 'responder');
      if (!ch.length) return null;
      if (!uso.length) {
        const j = ch[0].args || {}; if (typeof j.resposta !== 'string' || !j.resposta.trim() || typeof j.passar !== 'boolean') return null;
        return { resposta: j.resposta.trim().slice(0, 3500), passar: j.passar, motivo: txt(j.motivo, 120), interessado: j.interessado === true, anexos: Array.isArray(j.anexos) ? j.anexos : [], fontes };
      }
      const res = [];
      for (const f of ch) {
        let t; if (f.name === 'responder') t = 'Ainda não enviada: veja antes o resultado das outras funções e responda de novo.';
        else { try { t = await usar(f.name, f.args || {}); } catch (e) { if (!e.publico) throw e; t = 'ERRO: ' + e.message; } if (t?.fim) return { resposta: t.fim, passar: false, motivo: '', interessado: true, fontes: [t.fim] }; fontes.push(t); }
        res.push({ functionResponse: { name: f.name, response: { result: t }, ...(f.id ? { id: f.id } : {}) } });
      }
      contents.push({ role: 'model', parts: c.parts }, { role: 'user', parts: res });
    }
    return null;
  }, { ler });
}
module.exports = { criarGemini, ordena, viraDia };
