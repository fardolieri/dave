// Times every RNNoise build in a folder (scripts/rnnoise-bench/variants.sh) on the same audio, and compares its output
// with the build that ships (avx-float): node scripts/rnnoise-bench/bench.mjs <dir> [runs] > table.md
// The audio is made here, seeded, so every machine gets the same: a voice-like tone in syllables over fan noise and
// typing, 60 s. RNNoise does the same work on every frame whatever it holds, so the timing hardly depends on it.
// A build this engine cannot run (wasm SIMD off) gets a row saying so.
import { readFileSync, readdirSync } from 'node:fs';
import os from 'node:os';

const [dir, runsArg] = process.argv.slice(2);
const RUNS = Number(runsArg ?? 5);
const F = 480;
const RATE = 48000;
const SECONDS = 60;
const REFERENCE = 'avx-float';

function audio() {
  let seed = 1;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
  const x = new Float32Array(RATE * SECONDS);
  let phase = 0, lp = 0, keyAt = -1e9, nextKey = 0, keyAmp = 0;
  for (let t = 0; t < x.length; t++) {
    const s = t / RATE;
    lp = 0.97 * lp + 0.03 * rnd();
    let v = 0.4 * lp + 0.004 * rnd() + 0.003 * Math.sin(2 * Math.PI * 100 * s);
    if (s % 6 < 4) {
      phase += (2 * Math.PI * (130 + 20 * Math.sin(2 * Math.PI * 0.7 * s))) / RATE;
      let h = 0;
      for (let k = 1; k <= 12; k++) h += Math.sin(k * phase) / k;
      v += 0.08 * Math.max(0, Math.sin(Math.PI * 4 * s)) ** 1.5 * h;
    }
    if (s % 6 >= 3 && t >= nextKey) { keyAt = t; keyAmp = 0.2 + 0.1 * Math.abs(rnd()); nextKey = t + RATE * (0.1 + 0.12 * Math.abs(rnd())); }
    const k = (t - keyAt) / RATE;
    if (k < 0.02) v += keyAmp * rnd() * Math.exp(-k / 0.003);
    x[t] = v;
  }
  return x;
}
const input = audio();
const frames = Math.floor(input.length / F);

async function load(path) {
  const { instance } = await WebAssembly.instantiate(readFileSync(path), { env: { emscripten_notify_memory_growth: () => {} } });
  instance.exports._initialize?.();
  return instance.exports;
}
/** One pass over the audio, as client/denoise.ts calls it: scaled in, processed, scaled out, timed per frame. */
function pass(e) {
  const st = e.rnnoise_create(0), inP = e.malloc(F * 4), outP = e.malloc(F * 4);
  const out = new Float32Array(frames * F), voice = new Float32Array(frames), times = new Float64Array(frames);
  for (let f = 0; f < frames; f++) {
    const t0 = performance.now();
    const inp = new Float32Array(e.memory.buffer, inP, F);
    for (let i = 0; i < F; i++) inp[i] = input[f * F + i] * 32768;
    voice[f] = e.rnnoise_process_frame(st, outP, inP);
    const o = new Float32Array(e.memory.buffer, outP, F);
    for (let i = 0; i < F; i++) out[f * F + i] = o[i] / 32768;
    times[f] = performance.now() - t0;
  }
  e.rnnoise_destroy(st); e.free(inP); e.free(outP);
  return { out, voice, times };
}
const median = (a) => { const s = [...a].sort((p, q) => p - q); return s[Math.floor(s.length / 2)]; };
const quantile = (a, q) => { const s = [...a].sort((p, r) => p - r); return s[Math.floor(s.length * q)]; };

const names = readdirSync(dir).filter((n) => n.endsWith('.wasm')).map((n) => n.slice(0, -5))
  .sort((a, b) => (a === REFERENCE ? -1 : b === REFERENCE ? 1 : a.localeCompare(b)));
console.log(`**${process.arch}**, ${os.cpus()[0]?.model ?? '?'} × ${os.cpus().length}, Node ${process.version}${process.execArgv.length ? ` \`${process.execArgv.join(' ')}\`` : ''}: ${frames} frames, median of ${RUNS} runs, the first second of each left out\n`);
console.log('| build | ms a frame | p95 | load % | × shipped | MB | memory MB | output against shipped | voice Δ max | gate agrees |');
console.log('|---|---|---|---|---|---|---|---|---|---|');
let ref = null, refMs = null;
for (const n of names) {
  const size = (readFileSync(`${dir}/${n}.wasm`).length / 1e6).toFixed(2);
  let e;
  try { e = await load(`${dir}/${n}.wasm`); } catch (err) { console.log(`| ${n} | cannot run here: ${String(err.message).slice(0, 60)} | | | | ${size} | | | | |`); continue; }
  const meds = [], p95s = [];
  let first = null;
  for (let r = 0; r < RUNS; r++) {
    const res = pass(e);
    const t = res.times.slice(100);
    meds.push(median(t)); p95s.push(quantile(t, 0.95));
    first ??= res;
  }
  const ms = median(meds), p95 = median(p95s);
  let against = '', vmax = '', agree = '';
  if (n === REFERENCE) { ref = first; refMs = ms; against = 'is shipped'; }
  else if (ref) {
    let s = 0, d = 0, vm = 0, ag = 0;
    for (let i = 0; i < ref.out.length; i++) { s += ref.out[i] ** 2; d += (ref.out[i] - first.out[i]) ** 2; }
    for (let f = 0; f < frames; f++) { vm = Math.max(vm, Math.abs(ref.voice[f] - first.voice[f])); ag += (ref.voice[f] >= 0.5) === (first.voice[f] >= 0.5); }
    against = d === 0 ? 'identical' : `${(10 * Math.log10(d / s)).toFixed(1)} dB`;
    vmax = vm.toFixed(3); agree = `${((100 * ag) / frames).toFixed(2)} %`;
  }
  const speed = refMs ? (refMs / ms).toFixed(2) : '';
  console.log(`| ${n} | ${ms.toFixed(3)} | ${p95.toFixed(3)} | ${(ms * 10).toFixed(1)} | ${speed} | ${size} | ${(e.memory.buffer.byteLength / 1e6).toFixed(1)} | ${against} | ${vmax} | ${agree} |`);
}
