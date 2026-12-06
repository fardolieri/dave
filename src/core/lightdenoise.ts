/**
 * Light noise removal: a classic spectral filter that takes the steady part of the noise (fans, hiss, hum) out of the
 * voice at a fraction of RNNoise's cost, for devices that cannot keep up with RNNoise (ticket 104). Runtime-neutral, so
 * it runs in the voice worker and in the worklet alike, and is unit-tested.
 *
 * Each 10 ms frame (480 samples at 48 kHz) is joined to the one before it, windowed (square-root Hann over 960 samples,
 * zero-padded to 1024) and turned into its spectrum. Per frequency bin the noise is followed as MCRA does (Cohen and
 * Berdugo, 2002): a bin whose smoothed power stands well above its lowest of the last second and a half or so holds
 * speech, and elsewhere the noise estimate follows the power (speech pauses often enough, steady noise does not). The
 * gain is a Wiener gain on the decision-directed a-priori SNR, which keeps what is left of the noise smooth rather than
 * chirping, and never goes below GAIN_FLOOR. Overlap-add puts the frames back
 * together: the output lags the input by one frame, as RNNoise's does.
 *
 * Written for phones that run JavaScript without a JIT (Vanadium with JIT off): every step counts there, so the FFT does
 * two radix-2 stages per pass, the real spectrum is split and merged a bin pair at a time, and the minimum over the
 * last windows is worked out once per window, not per frame.
 *
 * It also says how much the frame sounds like a voice, 0 to 1, for the voice gate (core/voicegate.ts): how far the
 * speech band (200 Hz to 4 kHz) stands above its noise, and whether what stands there is voiced, repeating at a pitch
 * for the last 30 ms. Typing stands above the noise as much as a voice does but never repeats, so it keeps the gate shut
 * while nobody speaks (ticket 105). Within a word the gate holds open, and a click then goes through as it would before.
 */

export const LIGHT_FRAME = 480;
const WINDOW = 960;
const N = 1024;
const HALF = N / 2; // the complex FFT that does the real one
const BINS = HALF + 1;
const RATE = 48000;

/**
 * Smoothing of each bin's power before its minimum is tracked, per frame: a time constant of some 20 ms, so a bin falls
 * back toward its noise in a short pause. Tuned on e2e/latency/speech.ogg with white, pink and fan noise added: 0.8 cost
 * the voice 3 dB under a fan at 5 dB SNR, 0.6 1.4 dB, at much the same noise left in the pauses.
 */
const SMOOTH = 0.6;
/** The minimum is taken over the subwindow under way and the SUBWINDOWS before it, of SUBWINDOW frames each: 1.4 to 1.6 s. */
const SUBWINDOW = 20;
const SUBWINDOWS = 7;
/** A bin holds speech while its smoothed power stands this far above its minimum (7 dB; MCRA's delta). */
const PRESENCE = 5;
/** How fast the chance of speech in a bin follows that, and how fast the noise follows the power where there is none. */
const PRESENCE_SMOOTH = 0.2;
const NOISE_SMOOTH = 0.95;
/** Decision-directed weight of the last frame's clean estimate (Ephraim and Malah's 0.98). */
const DD = 0.98;
/** The gain never goes below this, -18 dB: what is left of the noise stays a soft, even bed rather than chirps. */
export const GAIN_FLOOR = 0.125;
/** The speech band the voice is judged in, bins of 46.875 Hz. */
const VOICE_LO = Math.round(200 / (RATE / N));
const VOICE_HI = Math.round(4000 / (RATE / N));
/** The voice estimate is 0 at this many dB above the noise in the speech band and 1 at VOICE_FULL_DB. */
const VOICE_ZERO_DB = -3;
const VOICE_FULL_DB = 7;
/**
 * The band's excess over its noise is smoothed over frames, a time constant of some 30 ms, each frame's capped at 10 dB
 * so a loud syllable lets go of the gate soon after: a voice holds for many frames, while noise heavy in a few low bins
 * (a rumble, pink noise) jumps in single frames. Unsmoothed, those jumps held the gate open three quarters of the time
 * in low-passed noise; smoothed, a tenth or less, and a voice is taken for one a little more often.
 */
const VOICE_SMOOTH = 0.7;
const VOICE_CAP = 10;
/**
 * Voicing: the last 30 ms are summed down to 4 kHz and to 8 kHz (12 and 6 samples to one), the pitch is sought at 4 kHz
 * between 70 and 500 Hz (lags of 8 to 57), and how alike the 8 kHz signal is to itself one pitch on, -1 to 1, is how
 * voiced the frame is: the 2 to 4 kHz band keeps it honest, where a click is noise and a voice is still its harmonics.
 * Measured on a friend's recordings (ticket 105): a voice 0.93 at the median, typing at most 0.63, a room's quiet 0.7.
 */
const D4 = 12, D8 = 6, D4LEN = 120, D8LEN = 240, LAG_MIN = 8, LAG_MAX = 57;
/** The mean of the last three frames' voicing counts for nothing at VOICED_ZERO and in full at VOICED_FULL; the gate's 0.5 then asks for 0.725. */
const VOICED_ZERO = 0.6;
const VOICED_FULL = 0.85;
/** Silence in the input (an exact 0) must not divide by zero. */
const TINY = 1e-14;
/**
 * A frame whose mean square is under this (-100 dBFS) is digital silence: a muted microphone's zeros, not a room. It
 * leaves the noise as it was: followed, it would pull every bin's minimum to nothing, and for the second and a half
 * the minimum takes to forget that, the noise after it would all count as speech and pass whole, gate open.
 */
const SILENT = 1e-10;

/** Rewrites a 480-sample frame in place and returns how much it sounds like a voice, 0 to 1. */
export type LightDenoiser = (frame: Float32Array) => number;

/** A fresh filter: give it each 480-sample frame in turn. */
export function createLightDenoiser(): LightDenoiser {
  const rev = new Uint16Array(HALF);
  for (let i = 0, bits = Math.log2(HALF); i < HALF; i++) {
    let r = 0;
    for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b);
    rev[i] = r;
  }
  // The FFT's passes: block sizes L, two radix-2 stages (L and 2L) at once where they fit, with their twiddles in order.
  type Pass = { l: number; double: boolean; cos: Float64Array; sin: Float64Array };
  const passes: Pass[] = [];
  for (let l = 2; l <= HALF; ) {
    const double = l * 2 <= HALF;
    const span = double ? l * 2 : l; // twiddles of the last stage in the pass: W_span^j, j < span / 2
    const cos = new Float64Array(span / 2);
    const sin = new Float64Array(span / 2);
    for (let j = 0; j < span / 2; j++) { cos[j] = Math.cos((2 * Math.PI * j) / span); sin[j] = Math.sin((2 * Math.PI * j) / span); }
    passes.push({ l, double, cos, sin });
    l = double ? l * 4 : l * 2;
  }
  const cosR = new Float64Array(BINS);
  const sinR = new Float64Array(BINS);
  for (let k = 0; k < BINS; k++) { cosR[k] = Math.cos((2 * Math.PI * k) / N); sinR[k] = Math.sin((2 * Math.PI * k) / N); }
  const win = new Float64Array(WINDOW);
  for (let i = 0; i < WINDOW; i++) win[i] = Math.sqrt(0.5 - 0.5 * Math.cos((2 * Math.PI * i) / WINDOW)); // periodic: squared, the halves sum to 1

  const input = new Float64Array(WINDOW); // the last two frames
  const tail = new Float64Array(LIGHT_FRAME); // the second half of the last frame's output, waiting to be added
  const zr = new Float64Array(HALF);
  const zi = new Float64Array(HALF);
  const xr = new Float64Array(BINS);
  const xi = new Float64Array(BINS);
  const smooth = new Float64Array(BINS);
  const noise = new Float64Array(BINS);
  const presence = new Float64Array(BINS); // the chance of speech in each bin, smoothed
  const clean = new Float64Array(BINS); // the last frame's estimate of the clean power, for the decision-directed SNR
  const minNow = new Float64Array(BINS); // the minimum in the subwindow under way
  const minPast = new Float64Array(BINS); // the minimum over the SUBWINDOWS finished subwindows before it
  const mins = new Float64Array(BINS * SUBWINDOWS); // each finished subwindow's, oldest overwritten first
  let inSub = 0;
  let sub = 0;
  let started = false;

  /** In place, unscaled; `sign` -1 forward, 1 inverse. */
  function fft(re: Float64Array, im: Float64Array, sign: number): void {
    for (let i = 0; i < HALF; i++) {
      const j = rev[i]!;
      if (j > i) { let t = re[i]!; re[i] = re[j]!; re[j] = t; t = im[i]!; im[i] = im[j]!; im[j] = t; }
    }
    for (const { l, double, cos, sin } of passes) {
      const h = l >> 1;
      if (!double) {
        for (let j = 0; j < h; j++) {
          const wr = cos[j]!, wi = sign * sin[j]!;
          for (let a = j; a < HALF; a += l) {
            const b = a + h;
            const br = re[b]!, bi = im[b]!;
            const tr = wr * br - wi * bi, ti = wr * bi + wi * br;
            const ar = re[a]!, ai = im[a]!;
            re[b] = ar - tr; im[b] = ai - ti; re[a] = ar + tr; im[a] = ai + ti;
          }
        }
        continue;
      }
      // Stage L: (p0, p1) and (p2, p3) by W_L^j = W_2L^2j. Stage 2L: (p0, p2) by W_2L^j, (p1, p3) by W_2L^(j + L/2),
      // which is W_2L^j turned a quarter (times -i forward, i inverse).
      const step = l * 2;
      for (let j = 0; j < h; j++) {
        const w1r = cos[2 * j]!, w1i = sign * sin[2 * j]!;
        const w2r = cos[j]!, w2i = sign * sin[j]!;
        const w3r = -sign * w2i, w3i = sign * w2r;
        for (let p0 = j; p0 < HALF; p0 += step) {
          const p1 = p0 + h, p2 = p0 + l, p3 = p2 + h;
          let r1 = re[p1]!, i1 = im[p1]!;
          let t = w1r * r1 - w1i * i1; i1 = w1r * i1 + w1i * r1; r1 = t;
          let r3 = re[p3]!, i3 = im[p3]!;
          t = w1r * r3 - w1i * i3; i3 = w1r * i3 + w1i * r3; r3 = t;
          const r0 = re[p0]!, i0 = im[p0]!, r2 = re[p2]!, i2 = im[p2]!;
          const ar = r0 + r1, ai = i0 + i1, br = r0 - r1, bi = i0 - i1; // after stage L: p0, p1
          let cr = r2 + r3, ci = i2 + i3, dr = r2 - r3, di = i2 - i3; // p2, p3
          t = w2r * cr - w2i * ci; ci = w2r * ci + w2i * cr; cr = t;
          t = w3r * dr - w3i * di; di = w3r * di + w3i * dr; dr = t;
          re[p0] = ar + cr; im[p0] = ai + ci; re[p2] = ar - cr; im[p2] = ai - ci;
          re[p1] = br + dr; im[p1] = bi + di; re[p3] = br - dr; im[p3] = bi - di;
        }
      }
    }
  }

  let ratio = 0; // the speech band's excess over its noise, smoothed
  const d4 = new Float32Array(D4LEN), d8 = new Float32Array(D8LEN), voicing = new Float32Array(3);
  const u4 = new Float32Array(D4LEN), u8 = new Float32Array(D8LEN);
  const sq = new Float64Array(D8LEN + 1); // in single precision a sharp tap far above the room left nothing of the differences
  /** Centres d into u, and keeps u's running squares in sq for corr. */
  const centre = (d: Float32Array, u: Float32Array, n: number) => {
    let m = 0;
    for (let i = 0; i < n; i++) m += d[i]!;
    m /= n;
    sq[0] = 0;
    for (let i = 0; i < n; i++) { const v = d[i]! - m; u[i] = v; sq[i + 1] = sq[i]! + v * v; }
  };
  /** How alike the centred buffer is to itself L samples on, -1 to 1. */
  const corr = (u: Float32Array, n: number, L: number) => {
    let r = 0;
    for (let i = 0, j = L; j < n; i++, j++) r += u[i]! * u[j]!;
    return r / Math.sqrt((sq[n - L]! - sq[0]!) * (sq[n]! - sq[L]!) + TINY);
  };
  return (frame) => {
    input.copyWithin(0, LIGHT_FRAME);
    let energy = 0;
    for (let i = 0; i < LIGHT_FRAME; i++) { const v = frame[i]!; input[LIGHT_FRAME + i] = v; energy += v * v; }
    const silent = energy < SILENT * LIGHT_FRAME;
    // The frame summed down for the voicing: 80 samples at 8 kHz, then those in pairs, 40 at 4 kHz.
    d8.copyWithin(0, LIGHT_FRAME / D8);
    d4.copyWithin(0, LIGHT_FRAME / D4);
    for (let j = D8LEN - LIGHT_FRAME / D8, i = 0; j < D8LEN; j++) { let a = 0; for (const e = i + D8; i < e; i++) a += frame[i]!; d8[j] = a; }
    for (let j = D4LEN - LIGHT_FRAME / D4, k = D8LEN - LIGHT_FRAME / D8; j < D4LEN; j++, k += 2) d4[j] = d8[k]! + d8[k + 1]!;
    // Windowed and packed: even samples real, odd ones imaginary; 960 to 1023 are the zero padding.
    for (let n = 0, i = 0; i < WINDOW; n++, i += 2) { zr[n] = input[i]! * win[i]!; zi[n] = input[i + 1]! * win[i + 1]!; }
    for (let n = WINDOW / 2; n < HALF; n++) { zr[n] = 0; zi[n] = 0; }
    fft(zr, zi, -1);
    // Split into the real signal's spectrum, bins 0 to 512, a pair (k, 512 - k) at a time from the same two values.
    xr[0] = zr[0]! + zi[0]!; xi[0] = 0; xr[HALF] = zr[0]! - zi[0]!; xi[HALF] = 0;
    for (let k = 1; k <= HALF / 2; k++) {
      const b = HALF - k;
      const ar = zr[k]!, ai = zi[k]!, br = zr[b]!, bi = zi[b]!;
      const er = (ar + br) / 2, ei = (ai - bi) / 2; // the even samples' spectrum at k (conjugated at b)
      const or = (ai + bi) / 2, oi = (br - ar) / 2; // the odd samples'
      const c = cosR[k]!, s = sinR[k]!;
      const tr = c * or + s * oi, ti = c * oi - s * or; // odd times e^(-2πik/N); at b it is the conjugate turned by -1
      xr[k] = er + tr; xi[k] = ei + ti;
      xr[b] = er - tr; xi[b] = ti - ei;
    }

    // Noise per bin (MCRA), then the gain.
    if (!started && !silent) {
      for (let k = 0; k < BINS; k++) { const p = xr[k]! * xr[k]! + xi[k]! * xi[k]!; smooth[k] = p; minNow[k] = p; noise[k] = p; clean[k] = p; }
      minPast.fill(Infinity);
      mins.fill(Infinity);
      started = true;
    }
    const closing = !silent && ++inSub === SUBWINDOW;
    let speech = 0;
    let floor = 0;
    for (let k = 0; k < BINS; k++) {
      const r = xr[k]!, i = xi[k]!;
      const p = r * r + i * i;
      if (silent) {
        // Nothing heard: the noise stays as it was, and the gain follows from it.
        const prio = DD * (clean[k]! / (noise[k]! + TINY));
        let g = prio / (1 + prio);
        if (g < GAIN_FLOOR) g = GAIN_FLOOR;
        clean[k] = g * g * p;
        xr[k] = r * g;
        xi[k] = i * g;
        continue;
      }
      const s = SMOOTH * smooth[k]! + (1 - SMOOTH) * p;
      smooth[k] = s;
      let m = minNow[k]!;
      if (s < m) { m = s; minNow[k] = s; }
      const past = minPast[k]!;
      // Speech where the smoothed power stands well above the lowest of late; elsewhere the noise follows the power.
      const pr = PRESENCE_SMOOTH * presence[k]! + (s > PRESENCE * (m < past ? m : past) ? 1 - PRESENCE_SMOOTH : 0);
      presence[k] = pr;
      const follow = NOISE_SMOOTH + (1 - NOISE_SMOOTH) * pr;
      const n = follow * noise[k]! + (1 - follow) * p + TINY;
      noise[k] = n;
      const excess = p - n;
      const prio = DD * (clean[k]! / n) + (excess > 0 ? (1 - DD) * (excess / n) : 0);
      let g = prio / (1 + prio);
      if (g < GAIN_FLOOR) g = GAIN_FLOOR;
      clean[k] = g * g * p;
      xr[k] = r * g;
      xi[k] = i * g;
      if (k >= VOICE_LO && k <= VOICE_HI) { if (excess > 0) speech += excess; floor += n; }
    }
    if (closing) {
      // The subwindow ends: it replaces the oldest, and the minimum over the finished ones is worked out again.
      inSub = 0;
      mins.set(minNow, sub * BINS);
      sub = (sub + 1) % SUBWINDOWS;
      minPast.fill(Infinity);
      for (let w = 0; w < SUBWINDOWS; w++) {
        for (let k = 0, o = w * BINS; k < BINS; k++, o++) { const v = mins[o]!; if (v < minPast[k]!) minPast[k] = v; }
      }
      minNow.fill(Infinity);
    }

    // Back to time: merged into the half-size complex spectrum a pair at a time, inverse FFT, unpacked.
    for (let k = 0; k <= HALF / 2; k++) {
      const b = HALF - k;
      const ar = xr[k]!, ai = xi[k]!, br = xr[b]!, bi = xi[b]!;
      const er = (ar + br) / 2, ei = (ai - bi) / 2;
      const dr = (ar - br) / 2, di = (ai + bi) / 2;
      const c = cosR[k]!, s = sinR[k]!;
      const or = dr * c - di * s, oi = dr * s + di * c; // times e^(+2πik/N)
      zr[k] = er - oi; zi[k] = ei + or;
      if (k === 0 || k === HALF / 2) continue;
      // At b the even part is the conjugate of k's, and the odd part the conjugate of k's: d at b is -conj(d at k) and
      // e^(2πib/N) is -e^(-2πik/N).
      zr[b] = er + oi; zi[b] = or - ei;
    }
    fft(zr, zi, 1);
    // Sample i of the output: the second half of the last window plus the first half of this one.
    for (let n = 0, i = 0; i < LIGHT_FRAME; n++, i += 2) {
      frame[i] = tail[i]! + (zr[n]! / HALF) * win[i]!;
      frame[i + 1] = tail[i + 1]! + (zi[n]! / HALF) * win[i + 1]!;
    }
    for (let n = LIGHT_FRAME / 2, i = LIGHT_FRAME; i < WINDOW; n++, i += 2) {
      tail[i - LIGHT_FRAME] = (zr[n]! / HALF) * win[i]!;
      tail[i + 1 - LIGHT_FRAME] = (zi[n]! / HALF) * win[i + 1]!;
    }

    voicing.copyWithin(0, 1);
    voicing[2] = 0;
    if (silent) return 0;
    ratio = VOICE_SMOOTH * ratio + (1 - VOICE_SMOOTH) * Math.min(speech / floor, VOICE_CAP);
    const db = 10 * Math.log10(ratio + TINY);
    const level = Math.min(1, Math.max(0, (db - VOICE_ZERO_DB) / (VOICE_FULL_DB - VOICE_ZERO_DB)));
    if (level === 0) return 0; // nothing above the noise: the voicing is not worked out, which saves its cost most of the time
    centre(d4, u4, D4LEN);
    let lag = LAG_MIN, best = -1;
    for (let L = LAG_MIN; L <= LAG_MAX; L++) { const c = corr(u4, D4LEN, L); if (c > best) { best = c; lag = L; } }
    centre(d8, u8, D8LEN);
    let voiced = -1;
    for (let L = 2 * lag - 1; L <= 2 * lag + 1; L++) { const c = corr(u8, D8LEN, L); if (c > voiced) voiced = c; }
    voicing[2] = voiced;
    const v = (voicing[0]! + voicing[1]! + voicing[2]!) / 3;
    return level * Math.min(1, Math.max(0, (v - VOICED_ZERO) / (VOICED_FULL - VOICED_ZERO)));
  };
}
