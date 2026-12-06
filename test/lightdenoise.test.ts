import { describe, expect, it } from 'vitest';
import { LIGHT_FRAME, createLightDenoiser } from '../src/core/lightdenoise';
import { createVoiceGate } from '../src/core/voicegate';

const RATE = 48000;
const F = LIGHT_FRAME;

/** The same noise every run. */
function noise(n: number, level: number, seed = 1): Float32Array {
  let s = seed;
  return Float32Array.from({ length: n }, () => { s = (s * 1664525 + 1013904223) >>> 0; return (s / 4294967296 - 0.5) * 2 * level * Math.sqrt(3); });
}
/**
 * Something like speech: syllables of 200 ms with 150 ms between them, each a voice at 140 Hz with its harmonics up to
 * 4 kHz falling off as speech's do, its pitch gliding a little.
 */
function speech(n: number, level: number): Float32Array {
  const out = new Float32Array(n);
  let phase = 0;
  for (let i = 0; i < n; i++) {
    phase += (2 * Math.PI * 140 * (1 + 0.05 * Math.sin((2 * Math.PI * i) / RATE))) / RATE;
    const inSyllable = i % (0.35 * RATE);
    if (inSyllable >= 0.2 * RATE) continue;
    const env = Math.sin((Math.PI * inSyllable) / (0.2 * RATE));
    let v = 0;
    for (let h = 1; h * 140 < 4000; h++) v += Math.sin(phase * h) / h;
    out[i] = v * env;
  }
  const rms = Math.sqrt(out.reduce((a, x) => a + x * x, 0) / n);
  return out.map((x) => (x / rms) * level);
}
/** Runs a signal through a fresh filter, frame by frame; the output is put back in step with the input (one frame late). */
function run(x: Float32Array): { y: Float32Array; voice: number[] } {
  const d = createLightDenoiser();
  const y = new Float32Array(x.length);
  const voice: number[] = [];
  for (let f = 0; f + F <= x.length; f += F) {
    const frame = x.slice(f, f + F);
    voice.push(d(frame));
    if (f >= F) y.set(frame, f - F);
  }
  return { y, voice: voice.slice(1) };
}
/**
 * Typing at a keyboard: each key a press and a softer release, each a burst of noise rung through three resonances of the
 * board, a thock (200 to 500 Hz) and two higher, 4 to 10 keys a second, over a quiet room. Modelled on a friend's
 * recording (ticket 105), which is not in the repository: what a keyboard sounds like can tell what was typed.
 */
function typing(n: number, level: number, seed = 1): Float32Array {
  let s = seed;
  const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  const x = new Float32Array(n);
  const len = Math.floor(0.04 * RATE);
  const click = (at: number, amp: number) => {
    const burst = Float32Array.from({ length: len }, (_, i) => (rnd() - 0.5) * 2 * Math.exp(-i / RATE / 0.003));
    for (const f of [200 + 300 * rnd(), 1500 + 2000 * rnd(), 4000 + 4000 * rnd()]) {
      const w = (2 * Math.PI * f) / RATE, r = 1 - w / 8, a1 = 2 * r * Math.cos(w), a2 = -r * r;
      let y1 = 0, y2 = 0;
      for (let i = 0; i < len && at + i < n; i++) { const y = (1 - r) * burst[i]! + a1 * y1 + a2 * y2; y2 = y1; y1 = y; x[at + i]! += amp * 8 * Math.sin(w) * y; }
    }
    for (let i = 0; i < len && at + i < n; i++) x[at + i]! += amp * burst[i]!;
  };
  for (let t = Math.floor(0.2 * RATE); t < n; t += Math.floor((0.1 + 0.15 * rnd()) * RATE)) {
    const amp = level * (0.5 + rnd());
    click(t, amp);
    click(t + Math.floor((0.06 + 0.06 * rnd()) * RATE), amp * 0.6);
  }
  const room = noise(n, level * 0.006, seed + 1);
  return x.map((v, i) => v + room[i]!);
}
const energy = (x: Float32Array, from: number, to: number) => { let e = 0; for (let i = from; i < to; i++) e += x[i]! * x[i]!; return e; };
const db = (r: number) => 10 * Math.log10(r);

describe('light noise removal', () => {
  it('lowers steady noise by more than 12 dB once it has heard it, and does not take it for a voice', () => {
    const x = noise(5 * RATE, 0.05);
    const { y, voice } = run(x);
    const from = 2 * RATE, to = 4.9 * RATE;
    expect(db(energy(x, from, to) / energy(y, from, to))).toBeGreaterThan(12);
    expect(Math.max(...voice.slice(from / F, to / F))).toBeLessThan(0.5);
  });

  it('passes a voice over that noise nearly whole, and takes the noise out between its syllables', () => {
    const n = 6 * RATE;
    const clean = speech(n, 0.1);
    const hum = noise(n, 0.1 / Math.sqrt(10)); // 10 dB below the voice
    const x = clean.map((v, i) => v + hum[i]!);
    const { y, voice } = run(x);
    const syllable = 0.35 * RATE;
    let voiceIn = 0, voiceOut = 0, err = 0, gapIn = 0, gapOut = 0, frames = 0, heard = 0;
    for (let s = Math.ceil((2 * RATE) / syllable) * syllable; s + syllable < n; s += syllable) {
      // The middle of each syllable, and the middle of the gap after it.
      const a = s + 0.05 * RATE, b = s + 0.15 * RATE;
      voiceIn += energy(clean, a, b);
      voiceOut += energy(y, a, b);
      for (let i = a; i < b; i++) err += (y[i]! - clean[i]!) ** 2;
      gapIn += energy(x, s + 0.23 * RATE, s + 0.32 * RATE);
      gapOut += energy(y, s + 0.23 * RATE, s + 0.32 * RATE);
      for (let f = Math.ceil(a / F); f < Math.floor(b / F); f++) { frames++; if (voice[f]! >= 0.5) heard++; }
    }
    expect(Math.abs(db(voiceOut / voiceIn)), 'the voice keeps its level').toBeLessThan(1.5);
    expect(db(voiceIn / err), 'and is closer to the clean voice than the noisy one was (10 dB)').toBeGreaterThan(12);
    expect(db(gapIn / gapOut), 'the noise between syllables is lowered').toBeGreaterThan(10);
    expect(heard / frames, 'the gate would take it for a voice').toBeGreaterThan(0.95);
  });

  it('takes noise heavy in its low bins for no voice either: the gate stays shut', () => {
    // White noise through a one-pole low-pass, a rumble: most of its power in a few low bins, which jump frame to frame.
    const w = noise(10 * RATE, 1);
    let lp = 0;
    const x = w.map((v) => (lp = 0.98 * lp + 0.02 * v) * 0.5);
    const { voice } = run(x);
    const gate = createVoiceGate();
    const open = voice.map((v) => gate(v, 0.5)).slice((3 * RATE) / F).filter(Boolean).length;
    expect(open / (voice.length - (3 * RATE) / F)).toBeLessThan(0.15);
  });

  it('keeps typing out of the call while nobody speaks: the gate stays shut on a keyboard, and a voice still opens it (ticket 105)', () => {
    for (const seed of [1, 2, 3]) {
      const { voice } = run(typing(8 * RATE, 0.02, seed));
      const gate = createVoiceGate();
      const open = voice.map((v) => gate(v, 0.5)).slice(RATE / F).filter(Boolean).length;
      expect(open, `keyboard ${seed}: frames the gate let through`).toBe(0);
    }
    // The same keyboard under the speech-like voice of the test above: the voice is still taken for one.
    const n = 6 * RATE;
    const clean = speech(n, 0.1);
    const keys = typing(n, 0.05);
    const { voice } = run(clean.map((v, i) => v + keys[i]!));
    const syllable = 0.35 * RATE;
    let frames = 0, heard = 0;
    for (let s = Math.ceil((2 * RATE) / syllable) * syllable; s + syllable < n; s += syllable) {
      for (let f = Math.ceil((s + 0.05 * RATE) / F); f < Math.floor((s + 0.15 * RATE) / F); f++) { frames++; if (voice[f]! >= 0.5) heard++; }
    }
    expect(heard / frames, 'the voice among the clicks').toBeGreaterThan(0.9);
  });

  it('after a muted microphone\'s silence, the noise is lowered at once, not taken for a voice', () => {
    const x = noise(6 * RATE, 0.05);
    x.fill(0, 3 * RATE, 4 * RATE); // muted for a second: the track gives zeros
    const { y, voice } = run(x);
    const from = 4 * RATE + 2 * F, to = 5 * RATE; // from two frames on, as the windows leave the silence
    expect(db(energy(x, from, to) / energy(y, from, to))).toBeGreaterThan(12);
    expect(Math.max(...voice.slice(4 * RATE / F, to / F))).toBeLessThan(0.5);
  });

  it('passes silence as silence', () => {
    const { y, voice } = run(new Float32Array(RATE));
    expect(y.every((v) => v === 0)).toBe(true);
    expect(voice.every((v) => v === 0)).toBe(true);
  });
});
