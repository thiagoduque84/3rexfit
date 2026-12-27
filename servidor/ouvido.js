'use strict';
/* Transforma o audio do WhatsApp em texto no proprio computador (modelo Whisper pequeno, pelo sherpa-onnx). A voz de ninguem sai daqui.
   Roda em um processo a parte: a conta e pesada, e assim nao trava o atendimento. Depois de 10 minutos sem audio, o processo fecha e devolve a memoria. */
const fs = require('node:fs'), path = require('node:path'), { fork, spawn } = require('node:child_process');
const ARQS = ['small-encoder.int8.onnx', 'small-decoder.int8.onnx', 'small-tokens.txt'], HZ = 16000, MAX_S = 180, PARADO = 10 * 60e3;

/* pasta: onde o instalador deixou o modelo. ouve(buffer ogg) devolve o texto, ou '' quando nao deu para entender. */
function criarOuvido({ pasta, prazo = 240e3, log = console.log, abre = () => fork(__filename, ['processo', pasta], { stdio: 'ignore', serialization: 'advanced', windowsHide: true }) }) {
  let p = null, fila = Promise.resolve(), n = 0, dorme = null; const fecha = () => { const x = p; p = null; x?.kill(); };
  const um = buf => new Promise(ok => {
    clearTimeout(dorme); const id = ++n; let t; if (!p) p = abre(); const eu = p;
    const fim = r => { clearTimeout(t); eu.off('message', chega); eu.off('exit', caiu); eu.off('error', caiu); dorme = setTimeout(fecha, PARADO); dorme.unref?.(); ok(r); };
    const chega = m => { if (m.id !== id) return; if (m.erro) log('ouvido:', m.erro); fim(m.texto || ''); }, caiu = () => { if (p === eu) p = null; log('ouvido: o processo caiu'); fim(''); };
    t = setTimeout(() => { log('ouvido: demorou demais'); fecha(); fim(''); }, prazo); eu.on('message', chega); eu.on('exit', caiu); eu.on('error', caiu); eu.send({ id, buf }, e => { if (e) caiu(); });
  });
  const pronto = () => ARQS.every(a => fs.existsSync(path.join(pasta, a)));
  return { pronto, fecha, ouve: buf => { if (!pronto()) return Promise.resolve(''); const r = fila.then(() => um(buf)); fila = r.catch(() => {}); return r; } };
}

/* O modelo entende ate 30 segundos por vez: corta no ponto mais silencioso entre 20 e 28 segundos. */
function pedacos(s) {
  const l = [], passo = HZ / 10; let i = 0;
  while (s.length - i > 28 * HZ) {
    let melhor = i + 28 * HZ, m = Infinity; for (let j = i + 20 * HZ; j < i + 28 * HZ; j += passo) { let e = 0; for (let k = j; k < j + passo; k += 4) e += s[k] * s[k]; if (e < m) { m = e; melhor = j + passo / 2; } }
    l.push(s.subarray(i, melhor)); i = melhor;
  }
  l.push(s.subarray(i)); return l;
}
/* No silencio, o modelo costuma inventar frases de legenda de video. */
const limpa = t => /^(?:\W*(?:legendas?|legendado|tradu[cç][aã]o|transcri[cç][aã]o)\b.*|.*amara\.org.*|\W*(?:inscreva-se|obrigado por assistir).*|[\W_]*|\W*\[.*\]\W*|\W*\(.*\)\W*)$/i.test(t.trim()) ? '' : t.trim();
/* 48 kHz para 16 kHz, com media dos 3 pontos */
function reduz(a, hz) { const k = hz / HZ; if (k === 1) return a; const r = new Float32Array(Math.floor(a.length / k)); for (let i = 0; i < r.length; i++) { let s = 0, c = 0; for (let j = Math.floor(i * k); j < Math.floor((i + 1) * k) && j < a.length; j++) { s += a[j]; c++; } r[i] = c ? s / c : 0; } return r; }

/* No Android, a conta e feita por um programa a parte (android/escuta.c), que recebe o som e devolve uma linha por pedaco. Ele fecha no fim e devolve a memoria. */
const escuta = (prog, pasta, l) => new Promise((ok, ruim) => {
  const p = spawn(prog, ARQS.map(a => path.join(pasta, a)), { stdio: ['pipe', 'pipe', 'ignore'] }); let r = ''; p.stdout.setEncoding('utf8').on('data', d => { r += d; }); p.on('error', ruim); p.stdin.on('error', () => {});
  p.on('close', c => { const t = r.split('\n').slice(0, -1); if (c === 0 && t.length === l.length) ok(t); else ruim(new Error('escuta: ' + c)); });
  for (const x of l) { const n = Buffer.alloc(4); n.writeInt32LE(x.length); p.stdin.write(n); p.stdin.write(Buffer.from(x.buffer, x.byteOffset, x.byteLength)); } p.stdin.end();
});

async function criarMotor(pasta, prog = process.env.DUDA_ESCUTA) {
  const s = prog ? null : require('sherpa-onnx-node'), { OggOpusDecoder } = await import('ogg-opus-decoder'), f = a => path.join(pasta, a);
  const r = s && new s.OfflineRecognizer({ featConfig: { sampleRate: HZ, featureDim: 80 }, modelConfig: { whisper: { encoder: f(ARQS[0]), decoder: f(ARQS[1]), language: 'pt', task: 'transcribe', tailPaddings: -1 }, tokens: f(ARQS[2]), numThreads: Math.max(1, Math.min(4, require('node:os').cpus().length >> 1)) } });
  return async buf => {
    const d = new OggOpusDecoder(); await d.ready; let a; try { a = await d.decodeFile(new Uint8Array(buf)); } finally { d.free(); }
    if (!a.samplesDecoded || a.samplesDecoded / a.sampleRate > MAX_S) return '';
    const x = reduz(a.channelData[0], a.sampleRate); let e = 0; for (const v of x) e += v * v; if (Math.sqrt(e / x.length) < 0.002) return ''; // silencio
    if (prog) return (await escuta(prog, pasta, pedacos(x))).map(limpa).filter(Boolean).join(' ').slice(0, 2000);
    const l = []; for (const p of pedacos(x)) { const st = r.createStream(); st.acceptWaveform({ samples: p, sampleRate: HZ }); r.decode(st); l.push(limpa(r.getResult(st).text)); }
    return l.filter(Boolean).join(' ').slice(0, 2000);
  };
}
module.exports = { criarOuvido, pedacos, limpa, reduz, MAX_S };

if (require.main === module) {
  const [, , modo, pasta, arq] = process.argv;
  if (modo === 'processo') {
    const m = criarMotor(pasta); m.catch(() => {}); let fila = Promise.resolve();
    process.on('message', ({ id, buf }) => { fila = fila.then(async () => process.send({ id, texto: await (await m)(buf) })).catch(e => process.send({ id, erro: String(e.message).slice(0, 200) })); }); process.on('disconnect', () => process.exit());
  } else if (modo === 'arquivo') { const o = criarOuvido({ pasta }); o.ouve(fs.readFileSync(arq)).then(t => { console.log(t); o.fecha(); }); }
}
