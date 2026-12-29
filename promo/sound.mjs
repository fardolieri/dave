// The clip's sound, made here note by note: sound.mjs <out.wav>. Times are the film's (plan.mjs).
import { writeFileSync } from 'node:fs';
import { T, DUR } from './plan.mjs';
const SR = 48000, N = Math.ceil(DUR * SR), L = new Float32Array(N), R = new Float32Array(N);
const hz = (n) => 440 * 2 ** ((n - 69) / 12);
let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
/** `f(t)`: a sample `t` seconds into a sound of `len` seconds, at `at`, `pan` −1 to 1. */
const put = (at, len, gain, pan, f) => { const a = Math.round(at * SR), l = gain * Math.cos((pan + 1) * Math.PI / 4), r = gain * Math.sin((pan + 1) * Math.PI / 4); for (let i = 0, n = len * SR; i < n && a + i < N; i++) { if (a + i < 0) continue; const s = f(i / SR) * Math.min(1, (n - i) / (SR * .01)); L[a + i] += s * l; R[a + i] += s * r; } };
const S = (f, t) => Math.sin(2 * Math.PI * f * t);
/** A wooden bar struck, as a marimba's. */
const bar = (at, n, g = .3, pan = 0, d = 5) => { const f = hz(n); put(at, 1.4, g, pan, (t) => Math.min(1, t / .003) * (S(f, t) * Math.exp(-t * d) + .28 * S(f * 3.93, t) * Math.exp(-t * d * 3.4) + .08 * S(f * 9.2, t) * Math.exp(-t * d * 8))); };
const bell = (at, n, g = .2, pan = 0) => { const f = hz(n); put(at, 1.8, g, pan, (t) => Math.min(1, t / .002) * (S(f, t) * Math.exp(-t * 3.2) + .4 * S(f * 2.01, t) * Math.exp(-t * 5) + .16 * S(f * 3.02, t) * Math.exp(-t * 8))); };
const bass = (at, n, len = .4, g = .3) => { const f = hz(n); put(at, len, g, 0, (t) => Math.min(1, t / .006) * Math.exp(-t * 4) * Math.tanh(1.5 * (S(f, t) + .3 * S(2 * f, t)))); };
const kick = (at, g = .55) => put(at, .3, g, 0, (t) => Math.min(1, t / .001) * Math.sin(2 * Math.PI * (48 * t + 5.2 * (1 - Math.exp(-t * 32)))) * Math.exp(-t * 13));
const hat = (at, g = .05, pan = .25) => { let p = 0; put(at, .06, g, pan, (t) => { const x = rnd(), y = x - p; p = x; return y * Math.exp(-t * 75); }); };
const clap = (at, g = .16) => { let p = 0, q = 0; put(at, .16, g, 0, (t) => { const x = rnd(); p += .45 * (x - p); q += .08 * (p - q); return (p - q) * (Math.exp(-t * 30) + .6 * Math.exp(-Math.max(0, t - .012) * 40)); }); };
const buzz = (at, len) => put(at, len, .3, 0, (t) => Math.min(1, t / .015, (len - t) / .02) * (Math.tanh(2.2 * S(168, t)) * (.75 + .25 * S(27, t)) * .5 + .12 * S(336, t)));
const pop = (at, f = 520, g = .22, pan = 0) => put(at, .12, g, pan, (t) => Math.min(1, t / .002) * Math.sin(2 * Math.PI * (f * t + f * 1.6 * t * t * 4)) * Math.exp(-t * 34));
const key = (at, g = .1) => { let p = 0; put(at, .03, g, rnd() * .3, (t) => { const x = rnd(); p += .5 * (x - p); return p * Math.exp(-t * 170) + .5 * S(1900, t) * Math.exp(-t * 260); }); };
const whoosh = (at, len, g = .1) => { let p = 0, q = 0; put(at, len, g, 0, (t) => { const k = t / len, c = .02 + .3 * k; const x = rnd(); p += c * (x - p); q += c * .3 * (p - q); return (p - q) * Math.sin(Math.PI * k) ** 2 * 2.4; }); };

// Asleep: three slow notes. Then the phone buzzes, and the tune starts.
bar(.1, 67, .16, -.2, 3); bar(.6, 64, .15, .1, 3); bar(1.1, 60, .15, -.1, 3); bass(.1, 36, 1.4, .14);
buzz(T.buzz, .2); buzz(T.buzz + .3, .24); bell(T.buzz + .12, 88, .15, -.15); bell(T.buzz + .24, 93, .16, .15);
const B = .5, from = T.tune, till = T.end;
const chords = [[48, 64, 67, 72], [45, 64, 69, 72], [41, 65, 69, 72], [43, 62, 67, 71]]; // C Am F G
const riff = [72, null, 76, 79, null, 76, 74, null, 72, null, 76, 81, null, 79, 76, null];
for (let i = 0; from + i * B / 2 < till - .01; i++) {
  const at = from + i * B / 2, bar4 = Math.floor(i / 4) % 4, c = chords[bar4], quiet = at > T.type - .05 && at < T.send - .05;
  if (i % 2 === 0) kick(at, quiet ? .2 : .32);
  if (i % 4 === 2 && !quiet) clap(at);
  hat(at + (i % 2 ? .02 : 0), i % 2 ? .07 : .035, i % 2 ? .3 : -.3);
  if (i % 4 !== 3) bass(at, c[0] - (i % 4 === 0 ? 12 : 0), .3, .15);
  const n = riff[i % 16]; if (n && !quiet) bar(at, n, .27, i % 4 < 2 ? -.25 : .25);
  if (i % 4 === 0) for (const m of c.slice(1)) bar(at, m, .1, .1, 4);
}
pop(.05, 300, .14); pop(T.pizza, 420); pop(T.card, 620, .18); key(T.tap, .3); whoosh(T.tap, .5, .12);
for (const at of T.keys) key(at, .2); pop(T.send, 700, .28); whoosh(T.send, .25, .06);
whoosh(T.look - .2, .45, .1); T.picks.forEach((at, i) => pop(at, 480 + 120 * i, .24, -.4 + .4 * i));
key(T.enable, .3); whoosh(T.enable, .55, .14);
// The end: one full chord, and the two notes of the notification again.
kick(T.end, .55); bass(T.end, 36, 1.6, .34); for (const [i, n] of [60, 64, 67, 72, 76].entries()) bar(T.end + i * .03, n, .15, -.4 + i * .2, 2.6);
bell(T.end + .5, 88, .13, -.15); bell(T.end + .62, 93, .14, .15); pop(T.cta, 520, .2);
for (const [i, n] of [72, 76, 79, 84].entries()) bar(T.end + 1.75 + i * .25, n, .13, -.3 + i * .2, 3.4); bass(T.end + 2.5, 36, 1, .14);
let peak = 0; for (let i = 0; i < N; i++) { L[i] = Math.tanh(L[i] * 1.1); R[i] = Math.tanh(R[i] * 1.1); peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i])); }
const b = Buffer.alloc(44 + N * 4); b.write('RIFF', 0); b.writeUInt32LE(36 + N * 4, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22); b.writeUInt32LE(SR, 24); b.writeUInt32LE(SR * 4, 28); b.writeUInt16LE(4, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(N * 4, 40);
for (let i = 0; i < N; i++) { const fade = Math.min(1, (N - i) / (SR * .5)), g = .86 / peak * fade; b.writeInt16LE(Math.round(L[i] * g * 32767), 44 + i * 4); b.writeInt16LE(Math.round(R[i] * g * 32767), 46 + i * 4); }
writeFileSync(process.argv[2] ?? 'sound.wav', b); console.log('sound', DUR, 's, peak before', peak.toFixed(2));
