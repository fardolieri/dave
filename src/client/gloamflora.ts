// What grows in GLOAM (gloamtypes.ts, `Flora`), and the skins it wears. A crown is made of cards: flat sheets wearing a
// picture of twigs and leaves that its alpha cuts out, so the sky shows between them. A card is lit as the crown it
// belongs to: its normals point out of the crown's middle, and its `color` is dark and cool deep inside and warm on the
// outside, which is all the depth a crown has. Every card is one sheet, drawn from both sides.
import * as THREE from 'three';
import { hash, mix, smooth } from '../core/gloam';
import { blend, dot, fill, grain, grains, ink, steps, type Ink } from './gloamskins';
import { SKIN, SKINS, type Flora, type Model, type Painter, type Skin, type Tree } from './gloamtypes';

const { cos, sin, PI, min, max, sqrt, round, floor, ceil, abs, hypot } = Math;
const N = SKIN;
// The same numbers every time: the `n`th of a row.
const dice = (row: number) => { let n = 0; return () => hash(n++, row, 7411); };
type Roll = () => number;
const pick = <T>(roll: Roll, from: readonly T[]): T => from[min(from.length - 1, floor(roll() * from.length))]!;

// ---- The skins.

// A cut-out that does not repeat keeps off its skin's edges, where `dot` would bring it in again at the other side.
let fenced = false;
const mark = (px: Float32Array, x: number, y: number, c: Ink, light = 1): void => {
  if (fenced && (x < 1.5 || y < 1.5 || x >= N - 2 || y >= N - 2)) return;
  dot(px, x, y, c, light);
};
/** A stroke from one spot to another, `w0` texels wide where it starts and `w1` where it ends; `c` by how far along it is and how far off its middle. */
function stroke(px: Float32Array, x0: number, y0: number, x1: number, y1: number, w0: number, w1: number, c: Ink | ((q: number, off: number) => Ink), light = 1): void {
  const far = hypot(x1 - x0, y1 - y0) || 1, n = ceil(far * 1.5), nx = -(y1 - y0) / far, ny = (x1 - x0) / far;
  for (let i = 0; i <= n; i++) {
    const q = i / n, w = mix(w0, w1, q), x = mix(x0, x1, q), y = mix(y0, y1, q);
    for (let k = 0; k < w; k++) { const off = k - (ceil(w) - 1) / 2; mark(px, round(x + nx * off), round(y + ny * off), typeof c === 'function' ? c(q, off) : c, light); }
  }
}
/** A leaf from its stalk at x, y toward `a`: pointed, widest before its middle, its lower half in `under`. */
function leaf(px: Float32Array, x: number, y: number, a: number, long: number, wide: number, c: Ink, under: Ink): void {
  const ca = cos(a), sa = sin(a), r = ceil(long) + 1, down = ca >= 0 ? -1 : 1, tx = x + ca * long, ty = y + sa * long;
  // One the fence would cut is left out, so no outline runs straight.
  if (fenced && (min(x, y, tx, ty) < 4 || max(x, y, tx, ty) > N - 5)) return;
  for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) {
    const s = (i * ca + j * sa) / long, t = (j * ca - i * sa) / wide;
    if (s < 0 || s > 1 || abs(t) > 0.5 * sin(PI * s ** 0.7) + 0.1) continue;
    mark(px, round(x) + i, round(y) + j, t * down > 0.08 ? under : c);
  }
}
/** Gives every empty texel the colour of the leaf nearest to it, so a card seen small has no dark fringe. */
function bleed(px: Float32Array): void {
  const has = new Uint8Array(N * N);
  let edge: number[] = [];
  for (let i = 0; i < N * N; i++) if (px[i * 4 + 3]! >= 0.5) { has[i] = 1; edge.push(i); }
  while (edge.length) {
    const next: number[] = [];
    for (const i of edge) {
      const x = i % N, y = (i - x) / N;
      for (let k = 0; k < 8; k++) {
        const to = ((y + [-1, 1, 0, 0, -1, -1, 1, 1][k]! + N) % N) * N + (x + [0, 0, -1, 1, -1, 1, -1, 1][k]! + N) % N;
        if (has[to]) continue;
        has[to] = 1; px[to * 4] = px[i * 4]!; px[to * 4 + 1] = px[i * 4 + 1]!; px[to * 4 + 2] = px[i * 4 + 2]!;
        next.push(to);
      }
    }
    edge = next;
  }
}
/** A cut-out: painted on nothing, with row `row` of the dice. `repeats`: to the sides, so its strokes run over the edges. */
const cut = (row: number, paint: (px: Float32Array, roll: Roll) => void, repeats = false): Painter => (px) => { px.fill(0); fenced = !repeats; paint(px, dice(row)); fenced = false; bleed(px); };

/** A painter's pots for leaves: what lies deep, what is between, and what the light finds. */
type Pots = { deep: readonly Ink[]; mid: readonly Ink[]; light: readonly Ink[] };
/**
 * A clump of leaves around a twig's end: dark ones all through it first, then the ones between, then light ones where
 * `lit` points, each leaf pointing out of the clump and hanging by `hang`.
 */
function clump(px: Float32Array, roll: Roll, x: number, y: number, r: number, lit: number, long: number, wide: number, pots: Pots, hang = 0, thick = 1): void {
  const lay = (n: number, pot: readonly Ink[], from: number, to: number, spread: number) => {
    for (let i = 0; i < n; i++) {
      const a = lit + (roll() - 0.5) * spread, d = r * mix(from, to, sqrt(roll())), c = pick(roll, pot);
      let turn = a + (roll() - 0.5) * 1.3;
      // Hanging: its end is pulled down.
      turn = Math.atan2(sin(turn) - hang, cos(turn));
      leaf(px, x + cos(a) * d - cos(turn) * long * 0.3, y + sin(a) * d - sin(turn) * long * 0.3, turn, long * (0.75 + 0.5 * roll()), wide * (0.8 + 0.4 * roll()), c, blend(c, pots.deep[0]!, 0.45));
    }
  };
  const n = thick * r * r / (long * wide);
  lay(round(n * 3.2), pots.deep, 0, 1, 2 * PI);
  lay(round(n * 2.3), pots.mid, 0.15, 1, 4.4);
  lay(round(n * 1.3), pots.light, 0.4, 1.05, 2.6);
}
/** A cloud of leaves that fills its card but for the corners: clumps in two rings around a middle one, twigs to each, lit from the upper right. */
function cloud(px: Float32Array, roll: Roll, g: { rx: number; ry: number; clumps: number; r: number; long: number; wide: number; hang?: number; thick?: number; y?: number }, pots: Pots, twig: Ink): void {
  const cx = N / 2, cy = g.y ?? N / 2, spots: [number, number, number][] = [[cx, cy, g.r * 1.1]];
  for (let i = 0; i < g.clumps; i++) {
    const near = i % 3 === 0, a = (i + 0.6 * roll()) * 2 * PI / g.clumps, d = near ? 0.42 + 0.14 * roll() : 0.8 + 0.2 * roll();
    spots.push([cx + cos(a) * g.rx * d, cy + sin(a) * g.ry * d, g.r * (0.75 + 0.5 * roll())]);
  }
  for (const [x, y] of spots) stroke(px, cx, cy - 4, x, y, 2, 1, twig);
  // From the back to the front: the higher clumps first, so each lower one lies over the lit top of the one behind.
  spots.sort((a, b) => b[1] - a[1]);
  for (const [x, y, r] of spots) clump(px, roll, x, y, r, 0.9 + (roll() - 0.5) * 0.5, g.long, g.wide, pots, g.hang, g.thick);
}

// Four plants to a picture, each in its own quarter, its foot at the middle of the quarter's lower edge.
const quarters = (row: number, plant: (px: Float32Array, roll: Roll, x: number, y: number, n: number) => void): Painter =>
  cut(row, (px, roll) => { for (let n = 0; n < 4; n++) plant(px, roll, (n % 2) * 64 + 32, floor(n / 2) * 64 + 1, n); });
const GREENS = (): Ink[] => [ink(0x26402a), ink(0x35582c), ink(0x4d7733), ink(0x6f963c)];
/** Low leaves around a plant's foot. */
function tussock(px: Float32Array, roll: Roll, x: number, y: number, n: number, long: number, greens: readonly Ink[]): void {
  for (let i = 0; i < n; i++) {
    const a = PI / 2 + (i / (n - 1) - 0.5) * 2.5 + (roll() - 0.5) * 0.3, l = long * (0.6 + 0.6 * roll()), c = greens[min(greens.length - 1, 1 + floor(roll() * 3))]!;
    stroke(px, x, y, x + cos(a) * l, y + sin(a) * l * 0.9, 4.6, 1, (q, off) => q > 0.7 ? greens[3]! : off < -1 ? greens[0]! : c);
  }
}

export const FLORA_SKINS: Partial<Record<Skin, Painter>> = {
  // A bough from above, its foot at the lower edge: twigs leave it to both sides, combed forward, needles on each, the
  // young growth at their ends pale.
  needles: cut(1, (px, roll) => {
    const deep = [ink(0x0c1f1e), ink(0x122b27)], mid = [ink(0x193c33), ink(0x215036)], light = [ink(0x336a3c), ink(0x5a8f44)], wood = ink(0x2b2119);
    const twigs: { x: number; y: number; a: number; long: number; out: number }[] = [{ x: 64, y: 1, a: PI / 2, long: 122, out: 0 }];
    for (let k = 0; k < 23; k++) {
      const t = (k + 0.5) / 23, side = k % 2 ? 1 : -1, long = 86 * (0.64 + 0.36 * smooth(-0.1, 0.3, t)) * (1 - t) ** 0.55 * (0.76 + 0.36 * roll()) + 6;
      const a = PI / 2 - side * (0.98 - 0.42 * t + (roll() - 0.5) * 0.16), x = 64, y = 3 + t * 112;
      twigs.push({ x, y, a, long, out: t });
      // Twigs of their own on the long ones.
      for (const q of [0.34, 0.62]) if (long * (1 - q) > 16) twigs.push({ x: x + cos(a) * long * q, y: y + sin(a) * long * q, a: a + side * (roll() > 0.5 ? 0.62 : -0.5), long: long * (1 - q) * 0.62, out: t });
    }
    const spray = (g: (typeof twigs)[number], over: boolean) => {
      for (let s = over ? 1 : 0; s <= g.long; s += over ? 2.6 : 1.7) {
        const q = s / g.long, x = g.x + cos(g.a) * s, y = g.y + sin(g.a) * s;
        for (const side of [-1, 1]) {
          const b = g.a + side * (0.95 - 0.4 * q) + (roll() - 0.5) * 0.3, l = (over ? 4.2 : 6.4) * (1 - 0.45 * q * q) * (0.8 + 0.4 * roll());
          const tone = 0.62 * q + 0.4 * g.out + (roll() - 0.5) * 0.3;
          const c = !over ? pick(roll, deep) : q > 0.78 ? light[tone > 0.62 ? 1 : 0]! : tone > 0.5 ? light[0]! : mid[tone > 0.26 ? 1 : 0]!;
          if (min(x, y) > 3 + 5 * roll() && max(x, y) < N - 4 - 5 * roll()) stroke(px, x, y, x + cos(b) * l, y + sin(b) * l, 1, 1, c);
        }
      }
    };
    for (const g of twigs) spray(g, false);
    for (const g of twigs) { stroke(px, g.x, g.y, g.x + cos(g.a) * g.long * 0.7, g.y + sin(g.a) * g.long * 0.7, g.out ? 1 : 3, 1, wood); }
    for (const g of twigs) spray(g, true);
  }),
  // Plates of bark in rows, the cracks between them deep, each lit along its upper edge.
  spireBark(px) {
    const pots = [ink(0x1c1613), ink(0x2d231f), ink(0x42342c), ink(0x574639), ink(0x6c5a48)], lichen = ink(0x636e56);
    fill(px, (x, y) => {
      const wx = x + 5 * (grain(x, y, 8, 21, 4) - 0.5), wy = (((y + 9 * (grain(x, y, 8, 22) - 0.5)) % N) + N) % N;
      const row = floor(wy / 32), u = (wx / N) * 10 + hash(row, 1, 23), col = ((floor(u) % 10) + 10) % 10, fx = u - floor(u), fy = wy / 32 - row;
      const edge = min(min(fx, 1 - fx) * 12.8, min(fy, 1 - fy) * 32), own = hash(col, row, 24);
      if (edge < 1.1) return [pots[0]!, 1];
      const tone = 0.22 + 0.42 * own + 0.34 * grain(x, y, 32, 25, 5) + (fy > 0.8 ? 0.2 : fy < 0.14 ? -0.16 : 0) + (edge < 2.2 ? -0.14 : 0);
      return [grains(x, y, 5, 26) > 0.66 && tone > 0.5 ? lichen : steps(pots, tone), 0.95 + 0.1 * hash(x, y, 27)];
    });
  },
  // A cloud of leaves on its twigs, for a crown.
  leaves: cut(3, (px, roll) => cloud(px, roll, { rx: 48, ry: 47, clumps: 18, r: 14, long: 7.5, wide: 4.6, thick: 1.15 },
    { deep: [ink(0x12302a), ink(0x1a3f28)], mid: [ink(0x2a5a25), ink(0x3d7226)], light: [ink(0x63962c), ink(0x94b93c)] }, ink(0x2c241c))),
  // Hanging sprays: thin twigs from a rounded top, a small leaf to either side all the way down.
  leavesLight: cut(4, (px, roll) => {
    const deep = [ink(0x2c5a34), ink(0x3a6e30)], mid = [ink(0x5b8f33), ink(0x7aa838)], light = [ink(0xa3c648), ink(0xcbd960)], wood = ink(0x4a3f2c);
    for (let i = 0; i < 46; i++) {
      const front = i / 45, short = i % 3 === 0, x0 = 14 + roll() * 100, off = (x0 - 64) / 50, y0 = 120 - 30 * off * off - 8 * roll();
      const far = short ? 24 + 30 * roll() : (62 + 52 * roll()) * (1 - 0.3 * off * off), lean = off * 0.2 + (roll() - 0.5) * 0.16, wave = roll() * 6;
      let x = x0, y = y0;
      for (let k = 0; k < far && y > 5; k++) {
        const q = k / far;
        x = min(118, max(9, x + lean + 0.35 * sin(k * 0.16 + wave))); y -= 1;
        dot(px, x, y, wood);
        if (k % 4 === (i % 4)) {
          const side = (k >> 2) % 2 ? 1 : -1, tone = front * 0.55 + q * 0.5 + (roll() - 0.5) * 0.3, c = tone > 0.72 ? pick(roll, light) : tone > 0.4 ? pick(roll, mid) : pick(roll, deep);
          leaf(px, x + side, y, -PI / 2 + side * (0.75 + 0.4 * roll()), 6.5 + 2 * roll(), 4.6, c, blend(c, deep[0]!, 0.4));
        }
      }
    }
  }),
  // Ridges that run up the trunk and break, deep furrows between them, moss in patches.
  broadBark(px) {
    const pots = [ink(0x221d19), ink(0x383029), ink(0x4f453a), ink(0x675b4c), ink(0x80725d)], moss = [ink(0x3f4d28), ink(0x566732)];
    fill(px, (x, y) => {
      const s = (x / N) * 7 + 0.9 * (grains(x, y, 3, 31, 2) - 0.5) + 0.3 * (grain(x, y, 4, 32, 10) - 0.5), f = abs(s - floor(s) - 0.5) * 2;
      const broken = grain(x, y, 7, 33, 12) < 0.22 ? -0.22 : 0;
      const tone = 0.92 - 0.8 * f ** 2 + broken + 0.26 * (grain(x, y, 28, 34, 6) - 0.5);
      const green = grains(x, y, 3, 35) - 0.3 * f;
      return [green > 0.5 && tone > 0.3 ? moss[tone > 0.62 ? 1 : 0]! : steps(pots, tone), 0.95 + 0.1 * hash(x, y, 36)];
    });
  },
  // The lantern trees' leaves: long ones that hang, in clumps one over the other.
  copper: cut(6, (px, roll) => cloud(px, roll, { rx: 47, ry: 43, clumps: 18, r: 14, long: 10, wide: 4.4, hang: 0.9, thick: 1.6, y: 70 },
    { deep: [ink(0x3d1716), ink(0x5c2418)], mid: [ink(0x8c3f1f), ink(0xad5a27)], light: [ink(0xd0883a), ink(0xeab65a)] }, ink(0x8a8272))),
  // Pale and smooth, its grain turning around the trunk, with the dark eyes old boughs leave.
  paleBark(px) {
    const pots = [ink(0x6a6253), ink(0x8f8674), ink(0xaaa08c), ink(0xc2b9a3), ink(0xd8d0bb)], dark = ink(0x3b332b);
    const eyes = [[30, 40, 7], [92, 104, 6], [70, 12, 4]] as const;
    fill(px, (x, y) => {
      for (const [ex, ey, r] of eyes) {
        const dx = min(abs(x - ex), N - abs(x - ex)) / 1.7, dy = min(abs(y - ey), N - abs(y - ey)), d = hypot(dx, dy) / r;
        if (d < 0.45) return [dark, 1];
        if (d < 1) return [pots[d < 0.7 ? 0 : 1]!, 1];
      }
      const s = (5 * x + 2 * y) / N + 1.6 * (grains(x, y, 4, 41, 3) - 0.5), f = abs(s - floor(s) - 0.5) * 2;
      // Dashes across the grain, as on a birch.
      const i = floor(x / 9), j = floor(y / 5), dash = hash(i, j, 43) < 0.2 && y % 5 === 2 && x % 9 < 3 + hash(i, j, 44) * 5;
      if (dash) return [pots[0]!, 1];
      const tone = f > 0.9 ? 0.05 : 0.34 + 0.5 * grains(x, y, 5, 42, 3) + 0.3 * (1 - f) - (f > 0.78 ? 0.2 : 0);
      return [steps(pots, tone), 0.96 + 0.08 * hash(x, y, 45)];
    });
  },
  // Bare twigs from the lower edge, forking as they go.
  twigs: cut(8, (px, roll) => {
    const pots = [ink(0x3a3028), ink(0x54483a), ink(0x6e624f)];
    const grow = (x: number, y: number, a: number, long: number, w: number, level: number) => {
      const x1 = x + cos(a) * long, y1 = y + sin(a) * long;
      stroke(px, x, y, x1, y1, w, max(1, w * 0.6), (_, off) => pots[off > 0.4 ? 2 : level > 2 ? 1 : 0]!);
      if (level > 4 || y1 > 120 || x1 < 5 || x1 > 122) return;
      const n = level < 1 ? 3 : 2, open = 0.5 + 0.3 * roll();
      for (let i = 0; i < n; i++) grow(x1, y1, a + (i / (n - 1) - 0.5) * 2 * open + (roll() - 0.5) * 0.3 + (PI / 2 - a) * 0.15, long * (0.62 + 0.3 * roll()), max(1, w * 0.62), level + 1);
      // A spur off its side.
      if (roll() > 0.4) grow(mix(x, x1, 0.55), mix(y, y1, 0.55), a + (roll() > 0.5 ? 0.9 : -0.9), long * 0.5, 1, level + 2);
    };
    grow(64, 0, PI / 2, 30, 4, 0);
  }),
  // Two fronds, side by side, their feet at the lower edge: a narrow one, and a broad one that has begun to rust.
  fern: cut(9, (px, roll) => {
    const greens = [ink(0x1c3b2a), ink(0x2a5527), ink(0x417427), ink(0x6b9a34)], rib = ink(0x86a04a), rust = [ink(0x7a5a24), ink(0xa8762c)];
    // The narrow one: a blade to each side every few texels, toothed, longest below its middle.
    for (let y = 8; y < 122; y += 6) {
      const t = (y - 8) / 114, long = 29 * sin(PI * t ** 0.62) ** 0.5 + 1;
      for (const side of [-1, 1]) for (let s = 1; s <= long; s++) {
        const q = s / long, w = max(1, round(5.2 * (1 - q ** 2))), lift = round(s * (0.22 + 0.3 * t));
        for (let k = 0; k < w; k++) {
          if (k === w - 1 && w > 1 && s % 2 === 0) continue;
          dot(px, 32 + side * s, y + lift + k, k === 0 ? greens[t < 0.3 ? 0 : 1]! : q > 0.72 || t > 0.86 ? greens[3]! : greens[q > 0.34 ? 2 : 1]!);
        }
      }
    }
    stroke(px, 32, 0, 32, 125, 2, 1, rib);
    // The broad one: its blades are fronds themselves, the lowest the longest.
    for (let y = 22; y < 124; y += 9) {
      const t = (y - 22) / 102, long = 29 * (1 - t) ** 0.6 + 2;
      for (const side of [-1, 1]) {
        const rusty = hash(y, side, 91) > 0.55, lean = 0.3 + 0.25 * t;
        for (let s = 2; s <= long; s += 3) {
          const q = s / long, x = 96 + side * s, at = y + s * lean, l = max(2, 5 * (1 - q * q) + 1);
          for (const up of [-1, 1]) stroke(px, x, at, x + side * 1.4, at + up * l, 2.6, 1, (p) => rusty && q > 0.5 ? rust[p > 0.5 || roll() > 0.6 ? 1 : 0]! : up < 0 ? greens[1]! : p > 0.6 || q > 0.75 ? greens[3]! : greens[2]!);
        }
        stroke(px, 96, y, 96 + side * long, y + long * lean, 1, 1, rib);
      }
    }
    stroke(px, 96, 0, 96, 125, 2, 1, rust[0]!);
  }),
  // Small round leaves, close together.
  shrub: cut(10, (px, roll) => cloud(px, roll, { rx: 49, ry: 48, clumps: 21, r: 13, long: 5.2, wide: 4.4, thick: 1.25 },
    { deep: [ink(0x16301f), ink(0x234425)], mid: [ink(0x36602a), ink(0x4b7a2e)], light: [ink(0x7a9f3a), ink(0xa6bd4e)] }, ink(0x3a2f24))),
  // Bulrushes: stalks with long leaves, and dark heads on the tall ones. It repeats to the sides.
  reed: cut(11, (px, roll) => {
    const greens = [ink(0x2f4a2c), ink(0x4a6a33), ink(0x6b8a3e), ink(0x93a653)], head = [ink(0x2e1c14), ink(0x4a2f1f), ink(0x6a4a30)];
    for (let i = 0; i < 40; i++) {
      const front = i / 39, x0 = roll() * N, tall = i % 3 === 0 ? 96 + 22 * roll() : 46 + 56 * roll(), lean = (roll() - 0.5) * 22, bend = i % 3 === 0 ? 0 : (roll() - 0.5) * 46, w = i % 3 === 0 ? 2 : 4.6;
      for (let y = 0; y < tall; y++) {
        const q = y / tall, x = x0 + lean * q + bend * q * q, wide = max(1, round(w * (1 - q ** 2)));
        for (let k = 0; k < wide; k++) dot(px, x + k, y, greens[min(3, floor(front * 2.4 + q * 1.4 + (k === 0 ? 0 : 0.7)))]!, mix(0.5, 1, smooth(0, 40, y)));
      }
      if (i % 3 === 0) for (let y = 0; y < 20; y++) for (let k = -2; k <= 2; k++) {
        if (y > 15 ? k !== 0 : (abs(k) === 2 && (y === 0 || y === 15))) continue;
        dot(px, x0 + lean + k, tall - 4 + y, head[k < 0 ? 0 : k > 0 ? 2 : 1]!);
      }
    }
  }, true),
  // Grass: bright and nearly without a colour of its own, which the ground under it gives; dark at the root. It
  // repeats to the sides.
  blade: cut(12, (px, roll) => {
    for (let i = 0; i < 66; i++) {
      const front = i / 65, low = i % 3 === 0, x0 = roll() * N, tall = low ? 28 + 44 * roll() : 66 + 56 * roll() ** 0.8, lean = (roll() - 0.5) * 30, bend = (roll() - 0.5) * 44 * (tall / 122), w = 4 + 3 * roll();
      const tint: Ink = blend([0.8, 1, 0.62], [1, 0.97, 0.6], roll() * roll()), tone = mix(0.55, 1, front) * (0.88 + 0.24 * roll());
      for (let y = 0; y < tall; y++) {
        const q = y / tall, x = x0 + lean * q + bend * q * q, wide = max(1, round(w * (1 - q ** 1.8)));
        for (let k = 0; k < wide; k++) dot(px, x + k, y, tint, tone * mix(0.16, 1, smooth(0, 62, y)) * (k === 0 && wide > 1 ? 0.76 : k === wide - 1 && wide > 3 ? 1.08 : 1));
      }
    }
  }, true),
  // Dry grass: thin stalks with their seed on top, a few blades at their feet.
  bladeDry: cut(13, (px, roll) => {
    const straw: Ink = [1, 0.93, 0.68], seed: Ink = [0.98, 0.78, 0.5];
    for (let i = 0; i < 60; i++) {
      const front = i / 59, low = i % 3 !== 0, x0 = roll() * N, tall = low ? 24 + 50 * roll() : 76 + 30 * roll(), lean = (roll() - 0.5) * 26, bend = (roll() - 0.5) * 36, tone = mix(0.6, 1, front) * (0.88 + 0.24 * roll());
      for (let y = 0; y < tall; y++) {
        const q = y / tall, x = x0 + lean * q + bend * q * q, wide = low ? max(1, round(4.2 * (1 - q ** 1.5))) : y < 40 ? 2 : 1;
        for (let k = 0; k < wide; k++) dot(px, x + k, y, straw, tone * mix(0.18, 1, smooth(0, 58, y)) * (k === 0 && wide > 1 ? 0.8 : 1));
      }
      // The ear: grains to either side of the stalk, and an awn on each.
      if (!low) for (let s = 0; s < 15; s += 2) {
        const side = (s >> 1) % 2 ? 1 : -1, x = x0 + lean + bend + side, y = tall - 2 + s;
        for (let j = 0; j < 3; j++) for (let k = 0; k < 2; k++) dot(px, x + side * k, y + j, seed, tone * (k ? 1 : 0.82));
        dot(px, x + side * 2, y + 3, straw, tone); dot(px, x + side * 3, y + 4, straw, tone);
      }
    }
  }, true),
  // Bells of a dusky blue, hanging from stems that nod.
  bloomBell: quarters(14, (px, roll, x, y, n) => {
    const greens = GREENS(), bell = [ink(0x2b2a6e), ink(0x4a4fa8), ink(0x7074cc), ink(0xaeb1f0)], stem = ink(0x4f6040);
    tussock(px, roll, x, y, 13, 27, greens);
    for (let i = 0; i < 3; i++) {
      const side = (i + n) % 2 ? 1 : -1, high = 40 + 9 * i + 5 * roll(), wide = side * (5 + 7 * roll() + 3 * i);
      const at = (q: number): [number, number] => [x + wide * q * q + side * 9 * smooth(0.7, 1, q), y + high * q - 7 * smooth(0.78, 1, q) ** 2];
      for (let s = 0; s <= 60; s++) dot(px, ...at(s / 60), stem);
      for (let b = 0; b < 4; b++) {
        const [bx, by] = at(0.56 + b * 0.145), rows = [2, 3, 4, 4, 5, 6, 6];
        rows.forEach((w, k) => { for (let j = 0; j < w; j++) { const cx = round(bx) - floor(w / 2) + j; dot(px, cx, round(by) - 1 - k, k === 6 ? (j === 2 || j === 3 ? bell[0]! : bell[3]!) : j === 0 ? bell[0]! : j >= w - 1 && k > 1 ? bell[2]! : bell[1]!); } });
        dot(px, bx, by, stem);
      }
    }
  }),
  // Pale umbels: flat heads of cream on stalks that fork, feathered leaves below.
  bloomPale: quarters(15, (px, roll, x, y, n) => {
    const greens = GREENS(), cream = [ink(0x9a9868), ink(0xcfc79c), ink(0xe9e2c4), ink(0xf8f4e0)], stem = ink(0x5f7244);
    for (let i = 0; i < 5; i++) {
      const a = PI / 2 + (i / 4 - 0.5) * 2.3, l = 15 + 8 * roll();
      for (let s = 2; s < l; s += 2) for (const up of [-1, 1]) stroke(px, x + cos(a) * s, y + sin(a) * s * 0.9, x + cos(a + up * 1.1) * 4 + cos(a) * s, y + sin(a) * s * 0.9 + sin(a + up * 1.1) * 4, 2, 1, greens[up > 0 ? 2 : 1]!);
    }
    const heads = [[0, 55, 13], [n % 2 ? 17 : -17, 43, 9], [n % 2 ? -14 : 15, 34, 7]] as const;
    for (const [dx, high, r] of heads) {
      const hx = x + dx + (roll() - 0.5) * 4, hy = y + high;
      stroke(px, x, y, x + dx * 0.3, y + high * 0.55, 2, 1, stem);
      // The rays under the head.
      for (let k = -2; k <= 2; k++) stroke(px, x + dx * 0.3, y + high * 0.55, hx + k * r * 0.42, hy - 1, 1, 1, stem);
      for (let j = -3; j <= 3; j++) for (let i = -r; i <= r; i++) {
        const d = (i / r) ** 2 + (j / 3.6) ** 2 - 0.12 * hash(i + n * 7, j, 151);
        if (d > 1 || (hash(i, j + n, 152) < 0.14 && abs(i) > 2)) continue;
        dot(px, hx + i, hy + j + round(1.5 * (1 - (i / r) ** 2)), j <= -2 ? cream[0]! : j === -1 ? cream[1]! : hash(i, j, 153) > 0.6 || j === 3 ? cream[3]! : cream[2]!);
      }
    }
  }),
  // Seed heads of a deep wine red, each alone on a thin stem.
  bloomWine: quarters(16, (px, roll, x, y, n) => {
    const greens = GREENS(), wine = [ink(0x3d0c1c), ink(0x64162b), ink(0x8a263c), ink(0xb84a58)], stem = ink(0x5c3d36);
    tussock(px, roll, x, y, 12, 24, greens);
    for (let i = 0; i < 5; i++) {
      const dx = (i - 2) * 9 + (roll() - 0.5) * 6 + (n % 2 ? 2 : -2), high = 30 + 22 * hash(i, n, 161) + (i === 2 ? 6 : 0), tall = 9 + floor(roll() * 4);
      for (let s = 0; s <= 50; s++) { const q = s / 50; dot(px, x + dx * q ** 1.5, y + high * q, stem); }
      // A leaf or two on the stem, in small pairs.
      for (const q of [0.3, 0.52]) { const lx = x + dx * q ** 1.5, ly = y + high * q, side = roll() > 0.5 ? 1 : -1; for (let s = 2; s < 9; s += 3) { dot(px, lx + side * s, ly + s * 0.6, greens[2]!); dot(px, lx + side * s, ly + s * 0.6 + 1, greens[3]!); dot(px, lx + side * (s + 1), ly + s * 0.6, greens[1]!); } }
      for (let j = 0; j < tall; j++) {
        const w = j === 0 || j >= tall - 1 ? 1 : j === 1 || j === tall - 2 ? 2 : 3;
        for (let k = -w; k <= w; k++) dot(px, x + dx + k, y + high + j, k === -w ? wine[0]! : j > tall * 0.55 && k > 0 ? wine[3]! : hash(k + i * 5, j, 162) > 0.62 ? wine[2]! : wine[1]!);
      }
    }
  }),
  // A lantern tree's pod, around and from its tip up: ribs, a bright belly, and the husk it hangs by.
  pod(px) {
    const husk = [ink(0x4f3a22), ink(0x77592f), ink(0x9a7a40)], body = [ink(0xd9a35a), ink(0xeec680), ink(0xfbe2a8), ink(0xfff4d2)];
    fill(px, (x, y) => {
      const v = y / N, rib = abs(x / 16 - floor(x / 16) - 0.5) * 2, edge = 0.74 + 0.08 * abs(x / 32 - floor(x / 32) - 0.5) * 2;
      if (v > edge) return [husk[rib < 0.25 ? 0 : v > edge + 0.05 && rib > 0.6 ? 2 : 1]!, 1];
      const tone = 0.3 + 0.62 * smooth(0.5, 0, abs(v - 0.4)) + 0.16 * rib - (rib < 0.2 ? 0.34 : 0) - (v > edge - 0.03 ? 0.3 : 0);
      return [steps(body, tone), 1];
    });
  },
};

// ---- The shapes.

type V3 = readonly [x: number, y: number, z: number];
/** How far it sways, how much light comes through, how much it glows at night, how much rain makes it shine. */
type Trait = readonly [sway: number, through: number, glow: number, shine: number];
const plus = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const less = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const times = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const inner = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const long = (a: V3) => sqrt(inner(a, a));
const unit = (a: V3): V3 => { const l = long(a); return l > 1e-9 ? times(a, 1 / l) : [0, 1, 0]; };
const between = (a: V3, b: V3, k: number): V3 => [mix(a[0], b[0], k), mix(a[1], b[1], k), mix(a[2], b[2], k)];
const UP: V3 = [0, 1, 0];
const AT = Object.fromEntries(SKINS.map((s, i) => [s, i])) as Record<Skin, number>;
// What is laid over a skin's paint (`color`): 1 leaves it as painted. Deep in a crown it is dark and cool, outside warm.
const DEEP: V3 = [0.3, 0.4, 0.52], OUT: V3 = [1.16, 1.1, 0.86], NEEDLE: V3 = [1, 1.04, 0.94];
// How much rain makes a leaf shine.
const LEAF = 0.45;

function maker() {
  const pos: number[] = [], nor: number[] = [], rgb: number[] = [], tile: number[] = [], trait: number[] = [], index: number[] = [];
  return {
    corner(p: V3, n: V3, c: V3, u: number, v: number, skin: Skin, t: Trait): number {
      pos.push(...p); nor.push(...unit(n)); rgb.push(...c); tile.push(u, v, AT[skin]); trait.push(...t);
      return pos.length / 3 - 1;
    },
    face(a: number, b: number, c: number): void { index.push(a, b, c); },
    finish(): Model {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(rgb, 3));
      geo.setAttribute('tile', new THREE.Float32BufferAttribute(tile, 3));
      geo.setAttribute('trait', new THREE.Float32BufferAttribute(trait, 4));
      geo.setIndex(index);
      geo.computeBoundingBox();
      geo.computeBoundingSphere();
      return geo;
    },
  };
}
type Maker = ReturnType<typeof maker>;

/**
 * A trunk or a branch along `path`, `wide[i]` thick at each of its points, its skin `around` times around and once every
 * `per` metres along. It closes to a point where it is 0 thick at an end, and else at its last end in a blunt cap, which is what
 * a fork's knuckle is. Its foot stays open, in the ground or inside what it grows out of. `tint`, `sway` and `glow` by
 * how far along it is; what glows is no wood, and lets light through.
 */
function limb(m: Maker, path: readonly V3[], wide: readonly number[], sides: number, skin: Skin, tint: (u: number) => V3, sway: (u: number) => number, around = 1, per = 1.6, glow?: (u: number) => number): void {
  const last = path.length - 1, rings: number[][] = [], feel = (u: number): Trait => glow ? [sway(u), 0.5, glow(u), 0.3] : [sway(u), 0, 0, 0.4];
  let side: V3 = [1, 0, 0], far = 0, along: V3 = UP;
  for (let i = 0; i <= last; i++) {
    const u = i / last, point = wide[i] === 0 && (i === last || i === 0);
    along = unit(less(path[min(last, i + 1)]!, path[max(0, i - 1)]!));
    if (i === 0 && abs(along[0]) > 0.9) side = [0, 0, 1];
    side = unit(less(side, times(along, inner(side, along))));
    const other = cross(along, side);
    if (i) far += long(less(path[i]!, path[i - 1]!));
    rings.push(Array.from({ length: point ? 1 : sides + 1 }, (_, j) => {
      const a = 2 * PI * j / sides, out = plus(times(side, cos(a)), times(other, sin(a)));
      return m.corner(plus(path[i]!, times(out, wide[i]!)), point ? along : out, tint(u), point ? 0.5 : j / sides * around, far / per, skin, feel(u));
    }));
  }
  if (wide[last]! > 0) rings.push([m.corner(plus(path[last]!, times(along, wide[last]! * 0.7)), along, tint(1), 0.5, (far + wide[last]!) / per, skin, feel(1))]);
  for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < sides; j++) {
    const a = rings[i]!, b = rings[i + 1]!;
    if (b.length === 1) m.face(a[j]!, a[j + 1]!, b[0]!);
    else if (a.length === 1) m.face(a[0]!, b[j + 1]!, b[j]!);
    else { m.face(a[j]!, a[j + 1]!, b[j + 1]!); m.face(a[j]!, b[j + 1]!, b[j]!); }
  }
}

/** How a card's corner is lit and tinted: by where it is, and where on the card, `u` across and `v` along. */
type Shade = (p: V3, u: number, v: number) => { n: V3; c: V3; t: Trait };
/** A card wearing `part` of a skin (u0, v0, u1, v1): rows of points from its v0 edge to its v1 edge, each from u0 to u1. */
function sheet(m: Maker, rows: readonly (readonly V3[])[], skin: Skin, part: readonly [number, number, number, number], shade: Shade): void {
  const ids = rows.map((row, j) => row.map((p, i) => {
    const u = i / (row.length - 1), v = j / (rows.length - 1), s = shade(p, u, v);
    return m.corner(p, s.n, s.c, mix(part[0], part[2], u), mix(part[1], part[3], v), skin, s.t);
  }));
  for (let j = 0; j < rows.length - 1; j++) for (let i = 0; i < rows[j]!.length - 1; i++) {
    const a = ids[j]![i]!, b = ids[j]![i + 1]!, c = ids[j + 1]![i + 1]!, d = ids[j + 1]![i]!;
    m.face(a, b, c); m.face(a, c, d);
  }
}
// A whole skin, but for half a texel at its edges, where the other edge would show.
const EDGE = 0.5 / N, WHOLE = [EDGE, EDGE, 1 - EDGE, 1 - EDGE] as const, TURNED = [1 - EDGE, EDGE, EDGE, 1 - EDGE] as const;
/** A flat card: `foot` the middle of its v0 edge, `up` from there to the middle of its v1 edge, `side` half its width. */
const flat = (foot: V3, up: V3, side: V3): V3[][] => [[less(foot, side), plus(foot, side)], [less(plus(foot, up), side), plus(plus(foot, up), side)]];

type Bough = { rise: number; droop: number; lift: number; fold: number; wide: number; rows: number; lit: number; sway: number; keel: number };
/**
 * A bough of needles: a card that leaves `root` toward `a`, `far` metres out, folded along its middle like a roof,
 * hanging as it goes and lifting its end. Under its ridge hangs half a card more, the `keel`, so it has a body from
 * every side.
 */
function bough(m: Maker, root: V3, a: number, far: number, g: Bough, plain = false): void {
  const d: V3 = [cos(a), 0, sin(a)], s: V3 = [-sin(a), 0, cos(a)], half = g.wide * far / 2;
  const ridge = Array.from({ length: g.rows + 1 }, (_, j): V3 => {
    const q = j / g.rows;
    return [root[0] + d[0] * far * q, root[1] + far * (g.rise * q - g.droop * q * q + g.lift * q * smooth(0.5, 1, q)), root[2] + d[2] * far * q];
  });
  const tint = (v: number, edge: boolean) => times(between(DEEP, NEEDLE, smooth(0.05, 0.85, v) * (edge ? 0.8 : 1)), g.lit);
  // Afar it is one flat card.
  sheet(m, ridge.map((mid) => [plus(mid, [-s[0] * half, -g.fold * half, -s[2] * half]), ...(plain ? [] : [mid]), plus(mid, [s[0] * half, -g.fold * half, s[2] * half])]), 'needles', WHOLE, (_, u, v) => ({
    n: [d[0] * (0.2 + 0.65 * v) + s[0] * (u - 0.5) * 1.1, 1 - 0.4 * v, d[2] * (0.2 + 0.65 * v) + s[2] * (u - 0.5) * 1.1],
    c: tint(v, u !== 0.5), t: [mix(g.sway, 1, v ** 1.3), mix(0.6, 0.95, v), 0, LEAF],
  }));
  if (g.keel) sheet(m, ridge.map((mid) => [mid, plus(mid, [0, -g.keel * half, 0])]), 'needles', [0.5, 0, 1, 1], (_, u, v) => ({
    n: [d[0] * (0.35 + 0.6 * v), 0.55 - 0.5 * u, d[2] * (0.35 + 0.6 * v)],
    c: times(tint(v, u > 0), 1 - 0.3 * u), t: [mix(g.sway, 1, v ** 1.3), mix(0.6, 0.95, v), 0, LEAF],
  }));
}

// A spire: a bare dark foot with a few dead twigs, then bough over bough around the trunk, wide below and short at the
// top, each tier turned against the one under it, with gaps where boughs broke off. Afar, each tier is four cards that
// slope like a roof.
function spire(kind: number, far: boolean): Model {
  const m = maker(), roll = dice(20 + kind);
  const tall = [13.6, 12.2, 9.6][kind]!, bare = [0.36, 0.2, 0.13][kind]! * tall, reach = [3.3, 3.1, 1.8][kind]!, foot = [0.3, 0.27, 0.16][kind]!, lost = [0.28, 0.05, 0.1][kind]!;
  const lean = (roll() - 0.5) * 1.1, heel = (roll() - 0.5) * 1.1, wave = roll() * 6;
  const axis = (y: number): V3 => { const k = y / tall; return [lean * k * k + 0.14 * sin(k * 7 + wave) * k, y, heel * k * k + 0.14 * cos(k * 5 + wave) * k]; };
  const thick = (y: number) => y >= tall ? 0 : foot * (y < 0.6 ? mix(1.55, 1, smooth(-0.6, 0.6, y)) : (1 - y / tall) ** 0.85 + 0.04);
  const heights = far ? [-0.6, bare, tall] : [-0.6, 0.05, 0.8, bare, mix(bare, tall, 0.35), mix(bare, tall, 0.7), tall];
  limb(m, heights.map(axis), heights.map(thick), far ? 3 : 6, 'spireBark', (u) => times([1, 1, 1], u < 0.3 ? 1 : 0.62), (u) => 0.25 * u * u, foot > 0.2 ? 2 : 1);
  // Dead twigs on the bare foot.
  if (!far) for (let i = 0; i < [5, 3, 2][kind]!; i++) {
    const y = mix(1.5, bare - 0.3, roll()), a = roll() * 2 * PI, l = 0.9 + 0.9 * roll(), d: V3 = [cos(a), -0.12, sin(a)], tilt = (roll() - 0.5) * 1.6;
    sheet(m, flat(axis(y), times(d, l), [-sin(a) * cos(tilt) * l * 0.4, sin(tilt) * l * 0.4, cos(a) * cos(tilt) * l * 0.4]), 'twigs', WHOLE, () => ({ n: [d[0], 0.6, d[2]], c: [0.8, 0.8, 0.8], t: [0.1, 0, 0, 0.3] }));
  }
  const tiers = far ? [11, 11, 9][kind]! : [18, 17, 14][kind]!, turns = roll() * 6;
  for (let k = 0; k < tiers; k++) {
    const t = k / (tiers - 1), y = mix(bare, tall - 0.9, t ** 0.94), n = far ? 4 : round(mix(6, 4, t)), turn = turns + k * 2.4;
    // An old one has lost its shape: some tiers reach far out, some hardly.
    const own = reach * (1 - 0.84 * t ** 0.82) * (kind === 0 ? 0.62 + 0.62 * hash(round(t * 40), 3, 21) : 0.9 + 0.2 * hash(round(t * 40), 3, 21 + kind));
    const g: Bough = { rise: mix(0.1, 0.7, t ** 1.5), droop: mix(0.78, 0.12, t), lift: mix(0.3, 0, t), fold: mix(0.6, 0.9, t), wide: mix(0.95, 1.15, t), rows: t > 0.5 ? 1 : 2, lit: mix(0.62, 1.08, t ** 0.8), sway: 0.25 * (y / tall) ** 2, keel: 1 };
    for (let i = 0; i < n; i++) {
      const a = turn + 2 * PI * (i + (roll() - 0.5) * 0.6) / n, out = own * (0.74 + 0.46 * roll()), gone = roll() < lost, pick = roll();
      if (far) {
        const b = turn + 2 * PI * i / n, d: V3 = [cos(b), 0, sin(b)], l = own * mix(0.98, 1.3, t), slope = mix(0.55, 0.3, t);
        sheet(m, flat(axis(y + 0.25), [d[0] * l, -l * slope, d[2] * l], [-d[2] * l * 0.72, -0.15 * l, d[0] * l * 0.72]), 'needles', WHOLE, (_, u, v) => ({
          n: [d[0] * (0.3 + 0.6 * v), 0.9 - 0.3 * v, d[2] * (0.3 + 0.6 * v)], c: times(between(DEEP, NEEDLE, smooth(0.05, 0.85, v) * 0.92), g.lit * 0.94), t: [mix(g.sway, 1, v ** 1.3), mix(0.6, 0.95, v), 0, LEAF] }));
        continue;
      }
      if (gone) continue;
      bough(m, axis(y + (pick - 0.5) * 0.3), a, out, g);
      // Close to the trunk a short dark one, so the crown has a heart.
      if (t < 0.8 && i % 2 === 0) bough(m, axis(y - 0.3), a + PI / n, out * 0.5, { ...g, rise: g.rise + 0.2, droop: g.droop * 0.6, rows: 1, lit: g.lit * 0.62, wide: 1.3, keel: 0 });
      // Under an old tree's boughs their twigs hang long.
      if (kind === 0 && t < 0.6 && pick < 0.6) {
        const d: V3 = [cos(a), 0, sin(a)], top = plus(axis(y), [d[0] * out * 0.6, out * (g.rise * 0.6 - g.droop * 0.36), d[2] * out * 0.6]);
        sheet(m, flat(top, [0, -out * 0.7, 0], times(d, out * 0.3)), 'needles', WHOLE, (_, __, v) => ({ n: [d[0], 0.5, d[2]], c: times(between(DEEP, NEEDLE, 0.25 + 0.45 * v), g.lit), t: [0.4 + 0.6 * v, 0.8, 0, LEAF] }));
      }
    }
  }
  // The leader: two cards crossed on the tip.
  for (let i = 0; i < (far ? 1 : 2); i++) {
    const a = turns + i * PI / 2, l = [0.9, 1.05, 1.1][kind]!;
    sheet(m, flat(axis(tall - l * 0.8), [0, l * 1.05, 0], [cos(a) * l * 0.36, 0, sin(a) * l * 0.36]), 'needles', WHOLE, (_, u, v) => ({ n: [cos(a) * (u - 0.5), 1, sin(a) * (u - 0.5)], c: times(NEEDLE, 0.8), t: [0.4 + 0.6 * v, 0.9, 0, LEAF] }));
  }
  return m.finish();
}

/** Where a cluster of leaves sits: a twig's end, and how far the cluster reaches around it. `of`: the branch it is on; `inner`: where twigs part, inside the crown. */
type Bud = { at: V3; r: number; of: number; inner: boolean };
/** How a tree grows: every number by how many forks lie between a branch and the root, the trunk first. */
type Habit = {
  row: number; tall: number; bark: Skin; tint: V3; sides: readonly number[]; foot: number; lean: V3;
  /** How long, and how many parts a branch is drawn in. */
  far: readonly number[]; parts: readonly number[];
  /** How many branches leave one, how far they turn away from it, how far the first of them does (0: it goes straight on), and how thick the others are beside it. */
  forks: readonly number[]; open: readonly number[]; lead: number; thin: number;
  /** How much a branch turns up as it goes, how crooked it is, and which way the wind has bent it. */
  up: readonly number[]; kink: number; wind: V3;
  /** A cluster's reach. `spikes`: afar its second branches are drawn too, where the crown does not hide them. */
  r: number; spikes?: boolean;
};
/**
 * A branch and all that grows out of it. Each has its own dice by its `id`, so the tree is the same close by and afar,
 * where only the trunk and its first branches are drawn and a few big clusters stand for the many.
 */
function branch(m: Maker, h: Habit, buds: Bud[], far: boolean, id: number, level: number, from: V3, dir: V3, thick: number): void {
  const roll = dice(h.row * 977 + id), n = h.parts[level]!, twig = level >= h.forks.length, length = h.far[level]! * (level ? 0.78 + 0.44 * roll() : 1);
  const path: V3[] = [from];
  let d = dir, side = unit(cross(dir, [0.3, 0.2, 0.9]));
  for (let i = 1; i <= n; i++) {
    side = unit(cross(d, cross(side, d)));
    const turn = roll() * 2 * PI, off = plus(times(side, cos(turn)), times(cross(d, side), sin(turn)));
    d = unit(plus(plus(d, times(UP, h.up[level]! / n)), plus(times(h.wind, level / n), times(off, level || i > 1 ? h.kink : 0))));
    path.push(plus(path[i - 1]!, times(d, length / n)));
  }
  const wide = (q: number) => thick * (twig ? 1 - q : 1 - 0.36 * q), end = path[n]!;
  const sway = (q: number) => 0.3 * smooth(h.tall * 0.3, h.tall, mix(from[1], end[1], q)) * (level ? 1 : q * q);
  const tint = (u: number) => times(h.tint, level ? 1 - 0.25 * u : 1), around = thick > 0.3 ? 2 : 1;
  if (!far) limb(m, path, path.map((_, i) => wide(i / n)), h.sides[level]!, h.bark, tint, sway, around);
  // Afar the trunk is one piece from under the ground, its branches are spikes, and a branch's twigs are one cluster.
  else if (level === 0) limb(m, [[0, -0.6, 0], end], [h.foot * 1.35, wide(1)], 3, h.bark, tint, sway, around);
  else if (level < 2 || h.spikes) limb(m, [from, end], [thick, 0], 3, h.bark, tint, sway);
  if (twig) { buds.push({ at: end, r: h.r * (0.75 + 0.5 * roll()), of: id >> 2, inner: false }); return; }
  if (far && level === h.forks.length - 1) { buds.push({ at: plus(end, times(d, h.far[level + 1]! * 0.45)), r: h.r * 1.65, of: id, inner: false }); return; }
  if (level && !far) buds.push({ at: end, r: h.r * 1.1, of: id, inner: true });
  const at = (q: number): V3 => { const f = q * n, i = min(n - 1, floor(f)); return between(path[i]!, path[i + 1]!, f - i); };
  const forks = h.forks[level]!, around2 = roll() * 2 * PI;
  for (let k = 0; k < forks; k++) {
    // The first goes on from the end, as thick as the end is, its foot inside it; the others leave from inside along the way.
    const first = k === 0, q = first ? 0.86 : mix(0.42, 0.96, (k - 0.5 + (roll() - 0.5) * 0.6) / (forks - 1)), open = h.open[level]! * (first ? h.lead : 0.8 + 0.4 * roll());
    const a = around2 + 2 * PI * (k + (roll() - 0.5) * 0.5) / forks, off = plus(times(side, cos(a)), times(cross(d, side), sin(a)));
    branch(m, h, buds, far, id * 4 + k + 1, level + 1, at(q), unit(plus(times(d, cos(open)), times(off, sin(open)))), first ? wide(1) * 1.04 : wide(q) * h.thin);
  }
}
/** A tree's foot, widening into the ground, with the trunk and all its branches on it. */
function grow(m: Maker, h: Habit, far: boolean): Bud[] {
  const buds: Bud[] = [], low = times(h.lean, -0.6 / h.lean[1]);
  if (!far) limb(m, [low, times(h.lean, 0.05), times(h.lean, 0.8)], [h.foot * 1.65, h.foot * 1.25, h.foot], h.sides[0]!, h.bark, () => h.tint, () => 0, h.foot > 0.3 ? 2 : 1);
  branch(m, h, buds, far, 0, 0, times(h.lean, 0.6), h.lean, h.foot * 1.03);
  return buds;
}

/**
 * What its leaves are lit as: the crown's middle, how far it reaches each way, its skin, and what is laid over its paint
 * outside. `upright`: its cards hang from their twigs, higher than wide. `squat`: how high its clusters are for their width.
 */
type Crown = { heart: V3; r: V3; skin: Skin; out: V3; deep: V3; upright: boolean; squat: number };
const crownOf = (buds: readonly Bud[], skin: Skin, out: V3, upright = false, squat = 1, deep = DEEP): Crown => {
  const heart = times(buds.reduce((sum, b) => plus(sum, b.at), [0, 0, 0] as V3), 1 / buds.length);
  const r = buds.reduce((far, b): V3 => [max(far[0], abs(b.at[0] - heart[0]) + b.r), max(far[1], abs(b.at[1] - heart[1]) + b.r), max(far[2], abs(b.at[2] - heart[2]) + b.r)], [1, 1, 1] as V3);
  return { heart, r, skin, out, deep, upright, squat };
};
/**
 * A cluster of leaves around `at`: `core` cards that cross in its middle, dark, the heart one looks into, and `outer`
 * ones off the middle that face out of the crown and catch the light.
 */
function cluster(m: Maker, roll: Roll, at: V3, r: number, crown: Crown, core: number, outer: number, lit = 1): void {
  const rel: V3 = [(at[0] - crown.heart[0]) / crown.r[0], (at[1] - crown.heart[1]) / crown.r[1], (at[2] - crown.heart[2]) / crown.r[2]];
  const o = unit(plus(unit(rel), [0, 0.5, 0]));
  const base = times(between(crown.deep, crown.out, smooth(0.2, 0.9, long(rel))), lit * mix(0.7, 1.06, smooth(-0.8, 0.7, rel[1])));
  const high = crown.squat * (crown.upright ? 1.25 : 1), hang: V3 = crown.upright ? [0, -0.5 * r, 0] : [0, 0, 0];
  const card = (mid: V3, right: V3, up: V3, tone: number, through: number) => {
    sheet(m, flat(less(mid, up), times(up, 2), right), crown.skin, roll() > 0.5 ? TURNED : WHOLE, (p, _, v) => ({
      n: plus(plus(o, times(unit(less(p, at)), 0.7)), [0, 0.2, 0]), c: times(base, tone * (0.88 + 0.24 * v)), t: [0.55 + 0.45 * (crown.upright ? 1 - v : v), through, 0, LEAF],
    }));
  };
  const yaw = roll() * PI;
  for (let i = 0; i < core; i++) {
    const a = yaw + i * PI / 2 + (roll() - 0.5) * 0.5, lean = (roll() - 0.5) * 0.5;
    // Two that stand, and one that lies under them: the ceiling one sees from below.
    if (i < 2) card(plus(at, hang), [cos(a) * r, 0, sin(a) * r], [-sin(a) * lean * r, r * high, cos(a) * lean * r], core === 1 ? 0.78 : 0.52, 0.7);
    else card(plus(at, [0, -0.3 * r, 0]), [cos(a) * r, 0.2 * lean * r, sin(a) * r], [-sin(a) * r, 0.25 * r, cos(a) * r], 0.46, 0.85);
  }
  for (let i = 0; i < outer; i++) {
    const a = roll() * 2 * PI, y = roll() * 1.4 - 0.5, w: V3 = [cos(a), y, sin(a)];
    let dir = unit(plus(o, times(w, 0.95)));
    if (crown.upright) dir = unit([dir[0], dir[1] * 0.3, dir[2]]);
    const flatways = unit(cross(abs(dir[1]) > 0.95 ? [1, 0, 0] : UP, dir)), upward = cross(dir, flatways), spin = crown.upright ? (roll() - 0.5) * 0.4 : (roll() - 0.5) * 1.6, half = r * (0.78 + 0.3 * roll());
    card(plus(plus(at, hang), times(dir, r * 0.55)), times(plus(times(flatways, cos(spin)), times(upward, sin(spin))), half), times(plus(times(upward, cos(spin)), times(flatways, -sin(spin))), half * high), 1 + 0.12 * roll(), 0.9);
  }
}

// The broad trees: one slender and pale, its leaves in hanging sprays; one stout, forked low, its crown wide; one that
// the wind has bent, its crown streaming away from it.
const BROADS: readonly (Habit & { leaf: Skin; out: V3; squat: number })[] = [
  { row: 40, tall: 11.5, leaf: 'leavesLight', out: [1.1, 1.08, 0.9], squat: 1, bark: 'broadBark', tint: [2.5, 2.45, 2.3], sides: [6, 5, 4, 3], foot: 0.2, lean: unit([0.04, 1, -0.03]),
    far: [5.2, 3.3, 2.2, 1.2], parts: [3, 3, 2, 1], forks: [4, 3, 2], open: [0.62, 0.7, 0.8], lead: 0.14, thin: 0.48, up: [0, 0.5, 0.3, -0.2], kink: 0.13, wind: [0, 0, 0], r: 0.82 },
  { row: 41, tall: 10, leaf: 'leaves', out: OUT, squat: 1, bark: 'broadBark', tint: [1, 1, 1], sides: [7, 5, 3, 3], foot: 0.5, lean: unit([0.05, 1, 0.02]),
    far: [2.2, 3.7, 2.8, 1.9], parts: [3, 3, 2, 1], forks: [3, 4, 3], open: [0.8, 0.9, 1], lead: 0.8, thin: 0.66, up: [0, 0.36, 0.26, 0.15], kink: 0.2, wind: [0, 0, 0], r: 1 },
  { row: 42, tall: 7.5, leaf: 'leaves', out: [1.02, 1, 0.8], squat: 0.7, bark: 'broadBark', tint: [0.86, 0.84, 0.86], sides: [6, 5, 3, 3], foot: 0.28, lean: unit([0.36, 1, 0.08]),
    far: [3.6, 3.2, 2.6, 1.9], parts: [3, 3, 2, 1], forks: [2, 3, 3], open: [0.5, 0.6, 0.8], lead: 0.7, thin: 0.66, up: [0, 0.16, 0, -0.05], kink: 0.2, wind: [0.9, -0.08, 0.22], r: 0.95, spikes: true },
];
function broad(kind: number, far: boolean): Model {
  const m = maker(), h = BROADS[kind]!, roll = dice(h.row + 7), buds = grow(m, h, far);
  const crown = crownOf(buds, h.leaf, h.out, kind === 0, h.squat, kind ? DEEP : [0.55, 0.66, 0.62]);
  // The pale one is thin enough to see through: fewer cards to a twig.
  // Afar no dark hearts show between the cards, so the cards themselves are darker.
  for (const b of buds) cluster(m, roll, b.at, b.r, crown, b.inner ? (kind ? 2 : 1) : far || !kind ? 1 : 3, b.inner ? 1 : far || !kind ? 2 : 3, far ? (kind ? 0.8 : 0.92) : 1);
  // The wind's side is bare: dead twigs stand against it.
  if (kind === 2 && !far) for (const b of buds.filter((b) => b.inner).slice(0, 4)) {
    const l = 1.2 + 0.6 * roll(), d: V3 = [-0.8, 0.5 + 0.4 * roll(), (roll() - 0.5) * 0.8];
    sheet(m, flat(b.at, times(d, l), [0.1 * l, 0.1 * l, 0.42 * l]), 'twigs', WHOLE, () => ({ n: [-0.5, 0.8, 0], c: [0.8, 0.8, 0.8], t: [0.3, 0, 0, 0.3] }));
  }
  return m.finish();
}

// A lantern tree: a pale trunk, short and crooked, that parts low into a few limbs, each holding up a flat cloud of
// copper leaves that hang at its rim; under the clouds pods hang on threads, and glow at night.
const LANTERNS: readonly Habit[] = [
  { row: 50, tall: 7, bark: 'paleBark', tint: [1, 1, 1], sides: [7, 5, 3], foot: 0.36, lean: unit([0.06, 1, -0.04]),
    far: [1.9, 3, 1.5], parts: [3, 3, 2], forks: [4, 2], open: [1.05, 0.75], lead: 0.3, thin: 0.7, up: [0, 0.5, 0.1], kink: 0.4, wind: [0, 0, 0], r: 1 },
  { row: 51, tall: 6.3, bark: 'paleBark', tint: [1, 1, 1], sides: [7, 5, 3], foot: 0.33, lean: unit([0.3, 1, 0.1]),
    far: [1.6, 2.9, 1.5], parts: [3, 3, 2], forks: [3, 2], open: [1.1, 0.8], lead: 0.75, thin: 0.75, up: [0, 0.42, 0.1], kink: 0.45, wind: [0.12, 0, 0.04], r: 1 },
  { row: 52, tall: 7.9, bark: 'paleBark', tint: [1, 1, 1], sides: [7, 5, 3], foot: 0.4, lean: unit([-0.05, 1, 0.08]),
    far: [2.5, 3.2, 1.6], parts: [3, 3, 2], forks: [4, 2], open: [1, 0.7], lead: 0.2, thin: 0.68, up: [0, 0.55, 0.1], kink: 0.38, wind: [0, 0, 0], r: 1 },
];
const COPPER: V3 = [1.1, 1.02, 0.88], POD: V3 = [1, 0.8, 0.5], HUSK: V3 = [0.25, 0.16, 0.07];
function lantern(kind: number, far: boolean): Model {
  const m = maker(), h = LANTERNS[kind]!, roll = dice(h.row + 7), buds = grow(m, h, far);
  // Roots that stand out of the ground around the foot.
  if (!far) for (let i = 0; i < 3; i++) {
    const a = i * 2.1 + roll(), d: V3 = [cos(a), 0, sin(a)];
    limb(m, [plus(times(d, h.foot * 0.5), [0, 0.5, 0]), plus(times(d, h.foot * 1.9), [0, 0.12, 0]), plus(times(d, h.foot * 3.2), [0, -0.3, 0])], [h.foot * 0.5, h.foot * 0.36, h.foot * 0.16], 4, h.bark, () => [0.86, 0.84, 0.8], () => 0);
  }
  // A cloud to each limb, over the ends of its twigs.
  const limbs = [...new Set(buds.map((b) => b.of))], heart = times(buds.reduce((sum, b) => plus(sum, b.at), [0, 0, 0] as V3), 1 / buds.length);
  for (const of of limbs) {
    const own = buds.filter((b) => b.of === of), mid = times(own.reduce((sum, b) => plus(sum, b.at), [0, 0, 0] as V3), 1 / own.length);
    const at = plus(mid, [0, far ? 0.5 : 0.35, 0]), r = (far ? 2 : own.reduce((most, b) => max(most, hypot(b.at[0] - mid[0], b.at[2] - mid[2])), 0) + 1.25) * (0.92 + 0.16 * roll());
    const rel = less(at, heart), top = smooth(-1.5, 1.5, rel[1]), base = times(COPPER, mix(0.78, 1.06, top));
    const shade = (tone: number, through: number): Shade => (p, _, v) => ({ n: plus(plus(unit(less(p, plus(at, [0, -0.8, 0]))), times(unit(rel), 0.4)), [0, 0.35, 0]), c: times(base, tone * (0.86 + 0.28 * v)), t: [0.5 + 0.5 * (1 - v), through, 0, LEAF] });
    const turn = roll() * PI, part = () => roll() > 0.5 ? TURNED : WHOLE;
    // The cloud's top: a sheet that lies, high in its middle and hanging at its corners.
    const c = cos(turn), z = sin(turn);
    sheet(m, [-1, 0, 1].map((v) => [-1, 0, 1].map((u): V3 => plus(at, [(u * c - v * z) * r * 0.86, (0.3 - 0.36 * (u * u + v * v) + (far ? 0 : 0.1 * (roll() - 0.5))) * r, (u * z + v * c) * r * 0.86]))), 'copper', part(), (p, u, v) => ({ ...shade(1, 0.9)(p, u, v), c: times(base, u === 0.5 && v === 0.5 ? 1.1 : 0.98), t: [0.6, 0.9, 0, LEAF] }));
    // Its rim: cards that hang, leaning out at the bottom, and two that cross in its middle, dark.
    const hangs = far ? 3 : 7;
    for (let i = 0; i < hangs + (far ? 0 : 2); i++) {
      const inside = i >= hangs, a = turn + (inside ? (i - hangs) * PI / 2 : 2 * PI * (i + 0.5 * roll()) / hangs), d: V3 = [cos(a), 0, sin(a)], out = inside ? 0 : r * (far ? 0.42 : 0.42 + 0.3 * roll()), half = r * (inside ? 0.95 : far ? 0.95 : 0.6 + 0.22 * roll()), high = min((at[1] - 1.9) / 0.8, (far ? 2 : 1.5 + 0.7 * roll()) * (inside ? 0.8 : 1));
      sheet(m, flat(plus(at, [d[0] * (out + 0.2 * high), -high * 0.8, d[2] * (out + 0.2 * high)]), [-d[0] * 0.28 * high, high, -d[2] * 0.28 * high], [-d[2] * half, 0, d[0] * half]), 'copper', part(), shade(inside ? 0.6 : 0.94, inside ? 0.7 : 0.9));
    }
    // The pods, under the cloud so they hang against the sky.
    for (let i = 0; i < (far ? 1 : 2); i++) {
      const a = roll() * 2 * PI, off = r * (0.2 + 0.4 * roll()), size = 1.15 + 0.45 * roll(), from: V3 = [at[0] + cos(a) * off, at[1] - 0.3, at[2] + sin(a) * off], string = min(0.7 + 0.9 * roll(), from[1] - 0.44 * size - 1.75), low = plus(from, [0, -string, 0]);
      if (far) {
        // Afar a pod is two cards on their points.
        for (const [dx, dz] of [[1, 0], [0, 1]] as const) {
          const w: V3 = [dx * 0.13 * size, 0, dz * 0.13 * size], mid = plus(low, [0, -0.22 * size, 0]);
          sheet(m, [[plus(low, [0, -0.44 * size, 0]), plus(mid, w)], [less(mid, w), low]], 'pod', [0.4, 0.1, 0.6, 0.7], () => ({ n: [cos(a), 0.4, sin(a)], c: times(POD, 0.7), t: [1, 0.5, 1, 0.3] }));
        }
        continue;
      }
      sheet(m, flat(low, [0, string, 0], [0.012, 0, 0.012]), 'plain', WHOLE, () => ({ n: [cos(a), 0.3, sin(a)], c: HUSK, t: [0.8, 0, 0, 0.3] }));
      limb(m, [-0.44, -0.25, -0.09, 0].map((y): V3 => [low[0], low[1] + y * size, low[2]]), [0, 0.13 * size, 0.085 * size, 0], 4, 'pod', () => POD, () => 1, 1, 0.44 * size, (u) => u > 0.7 ? 0.15 : 1);
    }
  }
  return m.finish();
}

// A young spire, a round bush, and a scruffy one of the heath, half of it bare twigs.
function shrub(kind: number, far: boolean): Model {
  const m = maker(), roll = dice(60 + kind);
  if (kind === 0) {
    const tall = 2.3, tiers = far ? 5 : 8, turns = roll() * 6;
    limb(m, far ? [[0, -0.3, 0], [0, tall, 0]] : [[0, -0.3, 0], [0.03, tall * 0.5, 0.02], [0, tall, 0]], far ? [0.045, 0] : [0.045, 0.03, 0], far ? 3 : 4, 'spireBark', () => [1, 1, 1], (u) => 0.3 * u);
    for (let k = 0; k < tiers; k++) {
      const t = k / (tiers - 1), y = mix(0.2, tall - 0.4, t), n = far ? 2 : k < 6 ? 4 : 3, own = mix(1.05, 0.3, t ** 0.9) * (far ? 1.2 : 1);
      for (let i = 0; i < n; i++) {
        const a = turns + k * 2.4 + 2 * PI * (i + (roll() - 0.5) * 0.5) / n;
        bough(m, [0, y, 0], a, own * (0.8 + 0.4 * roll()), { rise: mix(0.25, 0.8, t), droop: mix(0.6, 0.1, t) + (far ? 0.1 : 0), lift: mix(0.25, 0, t), fold: far ? 0.5 : 0.8, wide: far ? 2 : 1.2, rows: 1, lit: mix(0.72, 1.08, t), sway: 0.3 * t, keel: far ? 0 : 1 }, far);
      }
    }
    if (!far) for (let i = 0; i < 2; i++) sheet(m, flat([0, tall - 0.45, 0], [0, 0.6, 0], [cos(turns + i * PI / 2) * 0.2, 0, sin(turns + i * PI / 2) * 0.2]), 'needles', WHOLE, (_, __, v) => ({ n: UP, c: times(NEEDLE, 0.85), t: [0.5 + 0.5 * v, 0.9, 0, LEAF] }));
    return m.finish();
  }
  const round = kind === 1, wide = round ? 1.1 : 1, high = round ? 1.6 : 1.1, n = far ? 3 : round ? 12 : 8, buds: Bud[] = [];
  for (let i = 0; i < n; i++) {
    // A dome of them: a ring low and outside, a ring over it, some on top.
    const t = far ? 0.5 : i / (n - 1), a = i * 2.4 + roll(), out = (far ? 0.4 : sqrt(1 - t * 0.9)) * (0.75 + 0.25 * roll()), r = (round ? 0.48 : 0.36) * (0.8 + 0.4 * roll()) * (far ? 1.6 : 1);
    buds.push({ at: [cos(a) * out * wide * 0.72, high * (far ? 0.48 : mix(0.28, 0.7, t ** 0.8) * (round ? 1 : 0.55 + 0.9 * roll())), sin(a) * out * wide * 0.72], r, of: 0, inner: false });
  }
  const crown = crownOf(buds, 'shrub', round ? OUT : [1.02, 0.94, 0.74], false, round ? 1 : 0.8);
  // Its stems: bare twigs from the ground, and on the heath more of them than leaves.
  const stems = far ? (round ? 0 : 2) : round ? 3 : 7;
  for (let i = 0; i < stems; i++) {
    const a = i * 2.4 + roll() * 2, l = round ? 1.2 : 0.9 + 0.7 * roll(), lean = round ? 0.25 : 0.25 + 0.5 * roll(), d: V3 = [cos(a) * lean, 1, sin(a) * lean];
    sheet(m, flat([cos(a) * 0.08, -0.15, sin(a) * 0.08], times(unit(d), l + 0.15), [-sin(a + 0.6) * l * 0.42, 0, cos(a + 0.6) * l * 0.42]), 'twigs', WHOLE, (_, __, v) => ({ n: [d[0], 0.8, d[2]], c: round ? [0.8, 0.78, 0.74] : [0.95, 0.86, 0.8], t: [0.6 * v, 0, 0, 0.3] }));
  }
  for (const b of buds) cluster(m, roll, b.at, b.r, crown, far ? 1 : 2, far ? (round ? 2 : 1) : round ? 3 : 2, round ? 1 : 0.86);
  return m.finish();
}

// A fern: fronds out of one foot, the inner ones upright and the outer ones arching low. The first is all narrow
// fronds, the second bracken on its stalks, rusting, the third small and young.
function fern(kind: number): Model {
  const m = maker(), roll = dice(70 + kind), fronds = [12, 9, 9][kind]!;
  for (let i = 0; i < fronds; i++) {
    const broad = kind === 1 ? i % 3 !== 2 : kind === 0 && i % 6 === 5, upright = i < 3, a = i * 2.4 + roll() * 0.7;
    const far = [1.05, 1.35, 0.7][kind]! * (upright ? 0.82 : 1) * (0.8 + 0.4 * roll()), rise = upright ? 1.2 : broad ? 1.05 : 0.55 + 0.45 * roll(), droop = upright ? 0.45 : broad ? 1 : 0.6 + 0.4 * roll();
    const d: V3 = [cos(a), 0, sin(a)], side: V3 = [-sin(a) * far * (broad ? 0.27 : 0.24), 0, cos(a) * far * (broad ? 0.27 : 0.24)];
    let at: V3 = [d[0] * 0.05, -0.06, d[2] * 0.05];
    const rows = [0, 1, 2].map((j) => {
      if (j) { const tilt = rise - droop * (j - 1); at = plus(at, [d[0] * cos(tilt) * far / 2, sin(tilt) * far / 2, d[2] * cos(tilt) * far / 2]); }
      return [less(at, side), plus(at, side)];
    });
    sheet(m, rows, 'fern', broad ? [0.5, 0, 1, 1] : [0, 0, 0.5, 1], (_, __, v) => ({ n: [d[0] * (0.2 + 0.5 * v), 1, d[2] * (0.2 + 0.5 * v)], c: times(between([0.55, 0.66, 0.72], [1.1, 1.08, 0.92], v), upright ? 0.9 : 1), t: [v, 0.85, 0, LEAF] }));
  }
  return m.finish();
}

// What is in flower: bells that glow a little at night, pale umbels, and dark red heads. A few plants around a middle
// one, each a card or two, lit as the ground they stand on.
function bloom(kind: number): Model {
  const m = maker(), roll = dice(80 + kind), skin = (['bloomBell', 'bloomPale', 'bloomWine'] as const)[kind]!, high = [0.52, 0.74, 0.64][kind]!, e = 0.5 / N;
  for (let i = 0; i < [11, 9, 10][kind]!; i++) {
    const middle = i < 3, a = i * 2.4 + roll(), out = middle ? 0.03 : 0.18 + 0.36 * roll(), size = (middle ? 1 : 0.62 + 0.34 * roll()) * high, face = middle ? i * PI / 3 + 0.3 : roll() * PI, q = (i + floor(roll() * 2)) % 4;
    const foot: V3 = [cos(a) * out, -0.03, sin(a) * out], x = (q % 2) * 0.5, y = floor(q / 2) * 0.5;
    sheet(m, flat(foot, [cos(a) * out * 0.3, size, sin(a) * out * 0.3], [cos(face) * size * 0.5, 0, sin(face) * size * 0.5]), skin, [x + e, y + e, x + 0.5 - e, y + 0.5 - e],
      (_, __, v) => ({ n: [cos(a) * 0.35, 1, sin(a) * 0.35], c: times([1, 1, 1], 0.84 + 0.22 * v), t: [v, 0.7, kind === 0 ? 0.14 * v : 0, 0.4] }));
  }
  return m.finish();
}

// A tuft of grass: three cards through one foot, each bent outward at the top. The first is the thick green of the
// meadow, the second taller and thinner, the third dry, with its seed.
function tuft(kind: number): Model {
  const m = maker(), roll = dice(90 + kind);
  for (let i = 0; i < 3; i++) {
    const dry = kind === 2 && i < 2, a = i * PI / 3 + roll() * 0.5, wide = [0.96, 0.82, 0.86][kind]! * (0.86 + 0.2 * roll()), high = dry ? 0.9 : [0.62, 0.86, 0.5][kind]! * (0.84 + 0.2 * roll());
    const d: V3 = [cos(a) * wide / 2, 0, sin(a) * wide / 2], out: V3 = [-sin(a), 0, cos(a)], lean = (i % 2 ? 1 : -1) * high * (0.2 + 0.16 * roll()), off = (roll() - 0.5) * 0.12, u = roll();
    sheet(m, [0, 0.5, 1].map((v) => { const mid = plus(times(out, off + lean * v * v), [0, -0.05 + (high + 0.05) * v, 0]); return [less(mid, d), plus(mid, d)]; }), dry ? 'bladeDry' : 'blade', [u, EDGE, u + 1, 1 - EDGE],
      (_, __, v) => ({ n: plus(UP, times(out, 0.3 * Math.sign(lean) * v)), c: [1, 1, 1], t: [v, 0.8, 0, 0.5] }));
  }
  return m.finish();
}

export function growFlora(): Flora {
  const three = <T>(make: (kind: number) => T): T[] => [0, 1, 2].map(make);
  const both = (make: (kind: number, far: boolean) => Model) => three((kind): Tree => ({ near: make(kind, false), far: make(kind, true) }));
  return { spires: both(spire), broads: both(broad), lanterns: both(lantern), shrubs: both(shrub), ferns: three(fern), blooms: three(bloom), grass: three(tuft) };
}
