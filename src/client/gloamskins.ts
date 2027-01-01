// GLOAM's skins: small pictures painted in code, one layer each of a single texture array, whose texels show up close and
// melt together afar. What grows and what stands bring their own (client/gloamflora.ts, client/gloammodels.ts); the
// ground's are here, with the few things every painter needs.
import * as THREE from 'three';
import { hash, mix } from '../core/gloam';
import { SKIN, SKINS, type Painter, type Skin } from './gloamtypes';

const N = SKIN;
const hue = (hex: number) => new THREE.Color().setHex(hex);
/** The island's own colours, laid over the ground's skins. */
export const PALETTE = { grass: hue(0x37763a), dry: hue(0x5e7c38), moss: hue(0x276440), sand: hue(0xb4a27e), wetSand: hue(0x6f6650), rock: hue(0x6b6c6c), soil: hue(0x5a4632), gold: hue(0xc8a861), ochre: hue(0xa0783e) };
/** Soft noise from 0 to 1 that repeats at the skin's edge: `cells` of it along a side. */
export function grain(x: number, y: number, cells: number, seed: number, cellsY = cells): number {
  const u = (x / N) * cells, v = (y / N) * cellsY, i = Math.floor(u), j = Math.floor(v), s = u - i, t = v - j;
  const a = s * s * (3 - 2 * s), b = t * t * (3 - 2 * t), w = (n: number, m: number) => ((n % m) + m) % m;
  const h = (p: number, q: number) => hash(w(p, cells), w(q, cellsY), seed);
  return (h(i, j) * (1 - a) + h(i + 1, j) * a) * (1 - b) + (h(i, j + 1) * (1 - a) + h(i + 1, j + 1) * a) * b;
}
/** The same in several sizes at once. */
export function grains(x: number, y: number, cells: number, seed: number, octaves = 4): number {
  let sum = 0, amp = 0.5, all = 0;
  for (let o = 0; o < octaves; o++) { sum += amp * grain(x, y, cells << o, seed + o); all += amp; amp *= 0.5; }
  return sum / all;
}
export type Ink = readonly [number, number, number];
/** A colour as one writes it: 0x55663a. */
export const ink = (hex: number): Ink => [(hex >> 16 & 255) / 255, (hex >> 8 & 255) / 255, (hex & 255) / 255];
export const blend = (a: Ink, b: Ink, t: number): Ink => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
/** Sets one texel; places past an edge come in at the other. */
export function dot(px: Float32Array, x: number, y: number, c: Ink, light = 1, alpha = 1): void {
  const o = ((((Math.floor(y) % N) + N) % N) * N + (((Math.floor(x) % N) + N) % N)) * 4;
  px[o] = c[0] * light; px[o + 1] = c[1] * light; px[o + 2] = c[2] * light; px[o + 3] = alpha;
}
/** Every texel by a rule. */
export const fill = (px: Float32Array, at: (x: number, y: number) => readonly [Ink, number]): void => {
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const [c, light] = at(x, y); dot(px, x, y, c, light); }
};
/** Colours in a few steps from dark to light, as a painter with few pots has them. */
export const steps = (pots: readonly Ink[], t: number): Ink => pots[Math.min(pots.length - 1, Math.max(0, Math.floor(t * pots.length)))]!;

/** Strokes laid over what is there: `count` of them, each `long` texels, thrown about by `seed`. */
export function strokes(px: Float32Array, count: number, seed: number, stroke: (n: number) => { x: number; y: number; dx: number; dy: number; long: number; c: Ink }): void {
  for (let n = 0; n < count; n++) {
    const s = stroke(n);
    for (let i = 0; i < s.long; i++) dot(px, s.x + s.dx * i, s.y + s.dy * i, s.c, 1 - 0.14 * hash(n, i, seed));
  }
}
const at = (n: number, k: number, seed: number) => hash(n, k, seed);

// The ground from above. Its greens are only the picture's light and dark: the island's own tints lie over them
// (client/gloamland.ts), so the paint here is bright and nearly grey where grass grows.
const GROUND_SKINS: Partial<Record<Skin, Painter>> = {
  meadow(px) {
    const pots = [ink(0x6f7a58), ink(0x8a9566), ink(0xa3ad78), ink(0xb9c08a), ink(0xccd09c)];
    fill(px, (x, y) => [steps(pots, grains(x, y, 8, 11) * 1.25 - 0.12), 1]);
    strokes(px, 520, 12, (n) => ({ x: at(n, 0, 13) * N, y: at(n, 1, 13) * N, dx: (at(n, 2, 13) - 0.5) * 0.9, dy: 1, long: 3 + Math.floor(at(n, 3, 13) * 5), c: pots[at(n, 4, 13) > 0.55 ? 4 : at(n, 4, 13) > 0.3 ? 3 : 0]! }));
  },
  turf(px) {
    const pots = [ink(0x5d6a4c), ink(0x748259), ink(0x8d9a68), ink(0xa5b07a)];
    fill(px, (x, y) => [steps(pots, grains(x, y, 12, 21) * 1.3 - 0.15), 0.94 + 0.12 * hash(x, y, 22)]);
  },
  soil(px) {
    const pots = [ink(0x3f2f22), ink(0x553f2c), ink(0x6a5038), ink(0x7f6246)];
    fill(px, (x, y) => [steps(pots, grains(x, y, 7, 31) * 1.35 - 0.16), 0.92 + 0.14 * hash(x, y, 32)]);
    // Pebbles, lit from above in the picture, half sunk.
    for (let n = 0; n < 46; n++) {
      const cx = at(n, 0, 33) * N, cy = at(n, 1, 33) * N, r = 1.2 + at(n, 2, 33) * 2.6, c = at(n, 3, 33) > 0.5 ? ink(0x7a6c5a) : ink(0x645c52);
      for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++) if (x * x * 0.8 + y * y * 1.2 < r * r) dot(px, cx + x, cy + y, c, y > 0.3 * r ? 1.22 : y < -0.4 * r ? 0.62 : 0.95);
    }
  },
  sand(px) {
    const pots = [ink(0xa08f6e), ink(0xb5a27e), ink(0xc7b58f), ink(0xd8c8a2)];
    fill(px, (x, y) => { const w = Math.sin(((y + 11 * grain(x, y, 4, 41)) / N) * Math.PI * 2 * 7) * 0.1; return [steps(pots, grains(x, y, 5, 42) * 1.2 - 0.1 + w), 0.985 + 0.03 * hash(x, y, 43)]; });
    for (let n = 0; n < 30; n++) dot(px, at(n, 0, 44) * N, at(n, 1, 44) * N, at(n, 2, 44) > 0.5 ? ink(0xeee4cc) : ink(0x7d705a));
  },
  cliff(px) {
    // Rock in a wall: broad light and dark first, strokes across it as of a wide brush, patches that are each a shade
    // of their own. Then ledges, every one short: a lit lip and a dark foot over it for a hand or two, then it steps
    // aside or ends. Then cracks. Beds ruled across the whole skin were stripes across a whole wall.
    const pots = [ink(0x44474b), ink(0x5b5c5c), ink(0x716f6a), ink(0x88847a), ink(0x9f998b)];
    fill(px, (x, y) => {
      const cx = Math.floor((((x + 16 * (grain(x, y, 2, 62, 3) - 0.5)) % N) + N) % N / 32), cy = Math.floor((((y + 12 * (grain(x, y, 2, 63, 3) - 0.5)) % N) + N) % N / 16);
      return [steps(pots, 0.04 + 0.5 * grains(x, y, 9, 53, 3) + 0.2 * grain(x + 3 * y, 3 * x - y, 2, 61, 9) + 0.22 * hash(cx, cy, 52)), 0.95 + 0.1 * hash(x, y, 54)];
    });
    for (let n = 0; n < 26; n++) {
      let y = Math.floor(at(n, 1, 57) * N);
      const x0 = Math.floor(at(n, 0, 57) * N), long = 9 + Math.floor(at(n, 2, 57) ** 2 * 34), lip = pots[at(n, 3, 57) > 0.5 ? 4 : 3]!, deep = at(n, 4, 57) > 0.7;
      for (let i = 0; i < long; i++) {
        const end = i < 2 || i > long - 3;
        dot(px, x0 + i, y, pots[deep && !end ? 0 : 1]!, deep ? 0.86 : 0.96);
        if (!end) dot(px, x0 + i, y - 1, lip);
        if (i > 3 && i < long - 6 && at(n, i, 58) > 0.6) dot(px, x0 + i, y - 2, lip, 0.94);
        if (at(n, i + 50, 58) > 0.86) y += at(n, i + 90, 58) > 0.5 ? 1 : -1;
      }
    }
    // They run straight for a few texels, then break aside: one that wavers at every texel looks sewn.
    for (let n = 0; n < 7; n++) {
      let x = Math.floor(at(n, 0, 55) * N), y = Math.floor(at(n, 1, 55) * N);
      const long = 14 + Math.floor(at(n, 2, 55) * 20), way = at(n, 3, 55) > 0.5 ? 1 : -1;
      for (let i = 0; i < long; i++) {
        dot(px, x, y, pots[0]!, i > 2 && i < long - 4 ? 0.74 : 0.9);
        if (i > 4 && i < long * 0.6) dot(px, x + 1, y, pots[0]!, 0.95);
        if (at(n, i + 4, 56) > 0.72) x += at(n, i + 40, 56) > 0.25 ? way : -way;
        y -= 1;
      }
    }
  },
  snow(px) {
    // Wind has laid it in low waves, crusted on top, blue where they turn away; a few grains catch the light.
    const pots = [ink(0xc4d2e2), ink(0xd2deea), ink(0xdee7f0), ink(0xe8eff5), ink(0xf2f6fa)];
    fill(px, (x, y) => { const w = Math.sin(((y + 15 * grain(x, y, 3, 81)) / N) * Math.PI * 2 * 5) * 0.13; return [steps(pots, grains(x, y, 6, 82) * 1.05 + 0.02 + w), 0.985 + 0.03 * hash(x, y, 83)]; });
    for (let n = 0; n < 70; n++) dot(px, at(n, 0, 84) * N, at(n, 1, 84) * N, at(n, 2, 84) > 0.3 ? ink(0xffffff) : ink(0x93a9c6));
  },
  paving(px) {
    // Flat stones laid by hand, no two alike, with earth and moss between them.
    const cells = 7, stones = [ink(0x6a6c6e), ink(0x7c7b77), ink(0x8d897f), ink(0x75777c)], gap = ink(0x2c2a22), moss = [ink(0x33452a), ink(0x4a5f30)], wide = N / cells;
    const mid = (i: number, j: number) => { const w = (n: number) => ((n % cells) + cells) % cells, a = w(i), b = w(j); return { x: (i + 0.5 + (hash(a, b, 71) - 0.5) * 0.62) * wide, y: (j + 0.5 + (hash(a, b, 72) - 0.5) * 0.62) * wide, own: hash(a, b, 73) }; };
    fill(px, (x, y) => {
      const i = Math.floor(x / wide), j = Math.floor(y / wide);
      let one = 1e9, two = 1e9, it = mid(i, j);
      for (let q = -1; q <= 1; q++) for (let p = -1; p <= 1; p++) {
        const m = mid(i + p, j + q), d = Math.hypot(x + 0.5 - m.x, y + 0.5 - m.y);
        if (d < one) { two = one; one = d; it = m; } else if (d < two) two = d;
      }
      const rim = two - one - 1.6 * grain(x, y, 24, 74), n = grains(x, y, 14, 75, 3);
      if (rim < 1.5) return [n > 0.52 ? moss[n > 0.6 ? 1 : 0]! : gap, 0.9 + 0.2 * hash(x, y, 76)];
      // Worn round: lit where it slopes up and to the left, dark at its other side, scuffed on top.
      const slope = rim < 4.5 ? ((it.x - x) * 0.5 + (y - it.y)) / wide : 0;
      return [stones[Math.floor(it.own * 4)]!, (0.88 + 0.26 * n + 0.16 * (it.own - 0.5)) * (1 + 0.55 * slope) * (hash(x, y, 77) > 0.94 ? 0.86 : 1)];
    });
  },
  litter(px) {
    const pots = [ink(0x2f2a1e), ink(0x41382a), ink(0x534732), ink(0x66573c)];
    fill(px, (x, y) => [steps(pots, grains(x, y, 9, 61) * 1.3 - 0.13), 1]);
    const leaf = [ink(0x7d6236), ink(0x8f5f33), ink(0x5a6638), ink(0x9a8550), ink(0x3a3324)];
    strokes(px, 420, 62, (n) => { const a = at(n, 2, 63) * 6.283; return { x: at(n, 0, 63) * N, y: at(n, 1, 63) * N, dx: Math.cos(a), dy: Math.sin(a), long: 2 + Math.floor(at(n, 3, 63) * 4), c: leaf[Math.floor(at(n, 4, 63) * 5)]! }; });
  },
};

/** All the skins as the graphics card has them. */
export async function skinTexture(rest: () => Promise<unknown>, ...sets: readonly Partial<Record<Skin, Painter>>[]): Promise<THREE.DataArrayTexture> {
  const side = N * N * 4, data = new Uint8Array(side * SKINS.length).fill(255), px = new Float32Array(side);
  const all = Object.assign({}, GROUND_SKINS, ...sets) as Partial<Record<Skin, Painter>>;
  for (const [i, name] of SKINS.entries()) {
    const paint = all[name];
    if (!paint) continue;
    await rest();
    px.fill(0);
    paint(px);
    for (let k = 0; k < side; k++) data[i * side + k] = Math.round(Math.min(1, Math.max(0, px[k]!)) * 255);
  }
  const t = new THREE.DataArrayTexture(data, N, N, SKINS.length);
  t.format = THREE.RGBAFormat;
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.NearestFilter;
  t.minFilter = THREE.NearestMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}
export { GROUND_SKINS };
