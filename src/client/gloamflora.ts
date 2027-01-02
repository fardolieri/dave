// What grows in GLOAM (gloamtypes.ts, `Flora`), and the skins it wears. A leafy crown is a few big clumps, one to a
// bough: each a handful of large cards that wear a whole mass of leaves, folded, so the crown is closed from outside
// and the sky shows only between clumps. A clump is lit as one soft ball: its cards' normals point out of its middle,
// and their `color` is dark and cool inside it and under it and warm on top. Every card is drawn from both sides, and
// each costs a phone its whole area, leaf or not: so few cards, and full ones.
// The deep wood is at the end: pines with bare trunks and boughs that hang in tiers, what grows under them, and their dead.
import * as THREE from 'three';
import { hash, mix, smooth } from '../core/gloam';
import { blend, dot, fill, grain, grains, ink, steps, type Ink } from './gloamskins';
import { SKIN, SKINS, type Flora, type Model, type Painter, type Skin, type Tree } from './gloamtypes';

const { cos, sin, PI, min, max, sqrt, round, floor, ceil, abs, hypot, atan2 } = Math;
const N = SKIN;
const mod = (n: number, m: number) => ((n % m) + m) % m;
// The same numbers every time: the `n`th of a row.
export const dice = (row: number) => { let n = 0; return () => hash(n++, row, 7411); };
export type Roll = () => number;
const pick = <T>(roll: Roll, from: readonly T[]): T => from[min(from.length - 1, floor(roll() * from.length))]!;

// ---- The skins.

// A cut-out that does not repeat keeps off the edges of its pen, where `dot` would bring it in again at the other side or
// in its neighbour: the whole skin, or one square of a skin that holds several pictures. A leaf stays `shy` texels off them.
type Pen = readonly [x0: number, y0: number, x1: number, y1: number, shy: number];
let pen: Pen | null = null;
const mark = (px: Float32Array, x: number, y: number, c: Ink, light = 1): void => {
  if (pen && (x < pen[0] + 1.5 || y < pen[1] + 1.5 || x >= pen[2] - 2 || y >= pen[3] - 2)) return;
  dot(px, x, y, c, light);
};
/** A stroke from one spot to another, `w0` texels wide where it starts and `w1` where it ends; `c` by how far along it is and how far off its middle. */
export function stroke(px: Float32Array, x0: number, y0: number, x1: number, y1: number, w0: number, w1: number, c: Ink | ((q: number, off: number) => Ink), light = 1): void {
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
  if (pen && (min(x, tx) < pen[0] + pen[4] || min(y, ty) < pen[1] + pen[4] || max(x, tx) > pen[2] - pen[4] - 1 || max(y, ty) > pen[3] - pen[4] - 1)) return;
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
export const cut = (row: number, paint: (px: Float32Array, roll: Roll) => void, repeats = false): Painter => (px) => { px.fill(0); pen = repeats ? null : [0, 0, N, N, 4]; paint(px, dice(row)); pen = null; bleed(px); };

/** A painter's pots for leaves: what lies deep, what is between, and what the light finds. */
type Pots = { deep: readonly Ink[]; mid: readonly Ink[]; light: readonly Ink[] };
/** A kind of tree's sprays: how many leaves each has, a leaf's length and width in texels, how far the leaves hang from the twig, and their pots. */
type Sprays = { leaves: readonly [number, number]; long: number; wide: number; hang: number; pots: Pots; twig: Ink };
/**
 * A spray: a twig from x, y toward `a`, `far` texels long, that bends as it goes, a leaf to either side by turns and one
 * at its end. The dark leaves first; those toward its end and on its upper side catch the light, by `lit`.
 */
function spray(px: Float32Array, roll: Roll, x: number, y: number, a: number, far: number, g: Sprays, lit = 1): void {
  const n = round(mix(g.leaves[0], g.leaves[1], roll())), bend = (roll() - 0.5) * 1.1 / far, leaves: [number, number, number, number, number][] = [];
  let next = 1;
  for (let k = 0; k <= far; k++) {
    const q = k / far;
    a += bend;
    x += cos(a); y += sin(a);
    mark(px, round(x), round(y), g.twig);
    if (k < far * (0.14 + 0.86 * next / (n - 1)) && k < far) continue;
    const end = k >= far, side = next % 2 ? 1 : -1;
    let turn = end ? a : a + side * (1.1 - 0.4 * q + (roll() - 0.5) * 0.4);
    turn = Math.atan2(sin(turn) - g.hang, cos(turn));
    leaves.push([x, y, turn, g.long * (1 - 0.2 * q) * (0.85 + 0.3 * roll()), (0.2 + 0.62 * q + (sin(turn) > 0.2 ? 0.14 : -0.1) + (roll() - 0.5) * 0.36) * lit]);
    next++;
  }
  for (const [lx, ly, turn, long, tone] of leaves.sort((p, q) => p[4] - q[4])) {
    const c = pick(roll, tone > 0.68 ? g.pots.light : tone > 0.36 ? g.pots.mid : g.pots.deep);
    leaf(px, lx, ly, turn, long, g.wide * (0.85 + 0.3 * roll()), c, blend(c, g.pots.deep[0]!, 0.45));
  }
}
/**
 * A skin of sprays. Eight in its upper half, each in a square of 32 texels, its twig from the middle of the square's
 * lower edge: these are what a crown's cards wear close by. Under them two bunches of many sprays out of one spot, for
 * the dark middle of a clump and for a whole clump afar; `down`: the sprays of a bunch hang.
 */
const sprays = (row: number, g: Sprays, down = false): Painter => cut(row, (px, roll) => {
  for (let n = 0; n < 8; n++) {
    const x0 = (n % 4) * 32, y0 = 64 + floor(n / 4) * 32, lean = (roll() - 0.5) * 0.5;
    pen = [x0, y0, x0 + 32, y0 + 32, 1];
    // Its two side twigs first, then the leader over them.
    [-1, 1, n % 2 ? -1 : 1].forEach((side, k) => spray(px, roll, x0 + 15.5 - lean * (9 - k * 3), y0 + 4 + k * 4.5 + roll() * 2, PI / 2 + lean + side * (0.8 + 0.25 * roll()), 12 + roll() * 3 - k * 2, { ...g, leaves: [4, 5] }, 0.75));
    spray(px, roll, x0 + 15.5 - lean * 11, y0 + 2, PI / 2 + lean, 22 + roll() * 2, { ...g, leaves: [7, 8] });
  }
  for (let n = 0; n < 2; n++) {
    pen = [n * 64, 0, n * 64 + 64, 64, 1];
    const x = n * 64 + 32, y = down ? 58 : 23;
    // The dark ones all around first, then those the light finds.
    for (let i = 0; i < 34; i++) {
      const front = i >= 15, turn = (roll() - 0.5) * (down ? 1.5 : front ? 3.2 : 4.8), a = (down ? -PI / 2 : PI / 2) + turn, off = roll() * 12;
      spray(px, roll, x + cos(a) * off + (down ? (roll() - 0.5) * 34 : 0), y + sin(a) * off, a, (down ? 30 + roll() * 16 : 17 + roll() * 9) * (1 - 0.1 * abs(turn)), g, front ? 0.75 + 0.35 * (1 - abs(turn) / 2.3) : 0.3);
    }
  }
  pen = [0, 0, N, N, 4];
});

/**
 * A skin that is one whole clump of a crown, seen from its side: a dark heart of leaves every way, so that nothing shows
 * through its middle, and on it tufts of sprays, each out of its own spot. The upper tufts first and the lower over them:
 * each shows its top, which is in the light, and hides the dark underside of the one above, as the heaps of a cloud do.
 * Its rim is the leaves that stand out of it. `down`: a cap of tufts, and under it sprays that hang long.
 */
const mass = (row: number, g: Sprays, down = false): Painter => cut(row, (px, roll) => {
  pen = [0, 0, N, N, 2];
  const mid = down ? 88 : 63;
  for (let i = 0; i < 300; i++) {
    const a = roll() * 2 * PI, r = sqrt(roll()), c = pick(roll, g.pots.deep);
    leaf(px, 64 + cos(a) * r * 52, mid + sin(a) * r * (down ? 22 : 50), down ? -PI / 2 + (roll() - 0.5) * 1.6 : roll() * 2 * PI, g.long * (0.9 + 0.4 * roll()), g.wide * (0.9 + 0.3 * roll()), c, blend(c, g.pots.deep[0]!, 0.45));
  }
  if (down) for (let i = 0; i < 34; i++) {
    // The strands behind first, dark, then those in front; none ends where its neighbour does.
    const x = 10 + 108 * ((i * 0.618 + roll() * 0.1) % 1), y = 64 + 34 * roll(), a = -PI / 2 + (roll() - 0.5) * 0.44;
    spray(px, roll, x, y, a, min(y - 7, 38 + 26 * roll() - 0.3 * abs(x - 64)), g, i < 13 ? 0.4 : 0.8 + 0.3 * roll());
  }
  const rows = down ? [[106, 42, 64, 86], [92, 24, 48, 74, 100]] : [[101, 40, 66, 92], [78, 20, 48, 78, 106], [53, 26, 60, 94], [30, 42, 78]];
  for (const [y, ...xs] of rows) for (const x of xs) {
    const tx = x + (roll() - 0.5) * 7, ty = y! + (roll() - 0.5) * 7, high = mix(0.66, 1.05, smooth(20, 100, ty)), n = 15;
    // A tuft: the sprays that point down and away first, dark; the ones that stand, in the light, last.
    for (let i = 0; i < n; i++) {
      const turn = (down ? 1.8 : 2.7) * (1 - i / (n - 1)) * (i % 2 ? 1 : -1) + (roll() - 0.5) * 0.3, a = PI / 2 + turn + (tx - 64) * -0.006, off = roll() * 5;
      spray(px, roll, tx + cos(a) * off, ty + sin(a) * off, a, (15 + roll() * 9) * (1 - 0.07 * abs(turn)), g, high * mix(0.32, 1.08, smooth(2.5, 0.5, abs(turn))));
    }
  }
  pen = [0, 0, N, N, 4];
});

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

/** A needle waiting to be painted: where it begins and ends, and how light it is. The dark ones go on first. */
type Needle = [x0: number, y0: number, x1: number, y1: number, tone: number];
/** A whorl of a pine's needles out of one spot: around `a`, `open` to either side of it. */
function whorl(roll: Roll, into: Needle[], x: number, y: number, a: number, open: number, long: number, lit: number): void {
  for (let n = round(5 + open * 3.4); n > 0; n--) {
    const b = a + (roll() - 0.5) * 2 * open, l = long * (0.68 + 0.42 * roll());
    into.push([x, y, x + cos(b) * l, y + sin(b) * l, lit * (0.2 + 0.8 * roll())]);
  }
}
const PINE: Pots = { deep: [ink(0x0b1d1c), ink(0x10282a)], mid: [ink(0x183a34), ink(0x22503c)], light: [ink(0x3b6e42), ink(0x67964a)] };
const needled = (px: Float32Array, roll: Roll, needles: Needle[]): void => {
  for (const [x0, y0, x1, y1, tone] of needles.sort((p, q) => p[4] - q[4])) stroke(px, x0, y0, x1, y1, 1, 1, tone > 0.62 ? PINE.light[tone > 0.84 ? 1 : 0]! : tone > 0.3 ? PINE.mid[tone > 0.46 ? 1 : 0]! : pick(roll, PINE.deep));
};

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
  leaves: sprays(3, { leaves: [9, 13], long: 4.7, wide: 3.1, hang: 0.15, pots: { deep: [ink(0x12302a), ink(0x1a3f28)], mid: [ink(0x2a5a25), ink(0x3d7226)], light: [ink(0x63962c), ink(0x94b93c)] }, twig: ink(0x2c241c) }),
  // The pale tree's: narrow leaves in pairs, on twigs that hang.
  leavesLight: sprays(4, { leaves: [10, 14], long: 5, wide: 2.5, hang: 0.5, pots: { deep: [ink(0x2a5534), ink(0x376832)], mid: [ink(0x4f8236), ink(0x69963a)], light: [ink(0x8aae44), ink(0xa9c056)] }, twig: ink(0x4a3f2c) }, true),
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
  // A whole clump of each, for the broad trees' crowns.
  clump: mass(10, { leaves: [9, 13], long: 4.7, wide: 3.1, hang: 0.15, pots: { deep: [ink(0x12302a), ink(0x1a3f28)], mid: [ink(0x2a5a25), ink(0x3d7226)], light: [ink(0x63962c), ink(0x94b93c)] }, twig: ink(0x2c241c) }),
  clumpLight: mass(11, { leaves: [10, 14], long: 5, wide: 2.5, hang: 0.5, pots: { deep: [ink(0x2a5534), ink(0x376832)], mid: [ink(0x4f8236), ink(0x69963a)], light: [ink(0x8aae44), ink(0xa9c056)] }, twig: ink(0x4a3f2c) }, true),
  // The lantern trees' leaves: long ones that hang. Their twigs are dark: pale ones stand in a crown like needles.
  clumpCopper: mass(12, { leaves: [9, 13], long: 5, wide: 2.7, hang: 0.4, pots: { deep: [ink(0x3d1716), ink(0x5c2418)], mid: [ink(0x8c3f1f), ink(0xad5a27)], light: [ink(0xd0883a), ink(0xeab65a)] }, twig: ink(0x4a2a1e) }),
  copper: sprays(6, { leaves: [8, 12], long: 5.3, wide: 2.5, hang: 0.7, pots: { deep: [ink(0x3d1716), ink(0x5c2418)], mid: [ink(0x8c3f1f), ink(0xad5a27)], light: [ink(0xd0883a), ink(0xeab65a)] }, twig: ink(0x4a2a1e) }),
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
  shrub: sprays(10, { leaves: [10, 14], long: 3.6, wide: 3, hang: 0, pots: { deep: [ink(0x16301f), ink(0x234425)], mid: [ink(0x36602a), ink(0x4b7a2e)], light: [ink(0x7a9f3a), ink(0xa6bd4e)] }, twig: ink(0x3a2f24) }),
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
  // Grass: narrow blades one can count, each of one plain colour that goes from dark and cool at its foot to a light
  // green at its tip, and between them one looks into the dark of the tuft. The green is the ground's under it. It
  // repeats to the sides.
  blade: cut(12, (px, roll) => {
    const foot: Ink = [0.5, 0.86, 0.78], tip: Ink = [0.98, 1.06, 0.72], cool: Ink = [0.8, 1.05, 0.8];
    for (let i = 0; i < 46; i++) {
      const front = i / 45, low = i % 3 === 0, x0 = (i * 0.618034 % 1) * N, tall = low ? 30 + 40 * roll() : 70 + 50 * roll(), lean = (roll() - 0.5) * 30, bend = (roll() - 0.5) * 56 * (tall / 122), w = low ? 3 + 1.5 * roll() : 3.6 + 1.9 * roll();
      const end = blend(tip, cool, roll() * 0.8), tone = mix(0.62, 1, front) * (0.9 + 0.2 * roll());
      for (let y = 0; y < tall; y++) {
        const q = y / tall, x = x0 + lean * q + bend * q * q, wide = max(1, round(w * (1 - q ** 2.4))), c = blend(foot, end, smooth(0.1, 0.85, q)), light = tone * mix(0.2, 1.1, smooth(0, 0.8, y / 122 * 0.55 + q * 0.45));
        // A dark edge toward its neighbour, so each stands out, and a lighter side where it is folded.
        for (let k = 0; k < wide; k++) dot(px, x + k, y, c, light * (k === 0 && wide > 2 ? 0.66 : k * 2 >= wide ? 1.1 : 0.95));
      }
    }
  }, true),
  // The low brush of the old wood's floor, knee-high: wiry stems close together, small leaves in pairs up each, dark
  // and deep below, paler where the light reaches its tops. Its upper edge is ragged. It repeats to the sides.
  brush: cut(23, (px, roll) => {
    const deep = [ink(0x0f2a1e), ink(0x163524)], mid = [ink(0x1f4e2c), ink(0x2d642d)], light = [ink(0x4c8636), ink(0x76a63f)], twig = ink(0x2a2119);
    for (let i = 0; i < 44; i++) {
      // Those behind first, and they are the tall ones.
      const front = i / 43, x0 = (i * 0.618034 % 1) * N, tall = mix(mix(74, 112, roll()), mix(34, 78, roll()), front), lean = (roll() - 0.5) * 34, bend = (roll() - 0.5) * 30;
      const at = (y: number): [number, number] => { const q = y / tall; return [x0 + lean * q + bend * q * q, 3 + y]; };
      for (let y = 0; y < tall; y++) dot(px, ...at(y), twig, mix(0.5, 1, y / tall));
      for (let y = 5 + 3 * roll(), side = 1; y < tall + 2; y += 3.4 + 1.6 * roll(), side = -side) {
        const q = y / tall, [x, h] = at(min(y, tall)), a = PI / 2 + side * (0.75 + 0.5 * roll()) - lean / 90, tone = q * 0.62 + front * 0.3 + roll() * 0.22, pots = tone < 0.42 ? deep : tone < 0.74 ? mid : light;
        const c = pots[floor(roll() * pots.length)]!, long = 6.2 + 2.2 * roll();
        leaf(px, x, h, a, long, long * 0.62, c, blend(c, deep[0]!, 0.45));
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
      // The ear: no wider than three texels, which is two fingers on the card: a grain to one side and then the other, light
      // at its tip, and now and then an awn.
      if (!low) for (let s = 0; s < 19; s++) {
        const side = (s >> 1) % 2 ? 1 : -1, x = x0 + lean + bend + lean * s / 90, y = tall - 2 + s, lit = tone * (0.84 + 0.26 * roll());
        dot(px, x, y, seed, lit * 0.84);
        if (s < 17) dot(px, x + side, y, seed, lit * (s % 2 ? 1.12 : 0.9));
        if (s % 5 === 3) for (let j = 1; j < 3; j++) dot(px, x + side * (1 + j * 0.5), y + j, straw, lit * 1.05);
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
  // A pine's bark: tall plates, each in layers that flake, lit along its upper edge, the cracks between them deep.
  // It has little colour of its own: the trunk lays dark over it at its foot and warm high up.
  pineBark(px) {
    const pots = [ink(0x15110f), ink(0x2a211d), ink(0x43362f), ink(0x5d4c42), ink(0x776456), ink(0x917d6a)], lichen = ink(0x67705a), raw = ink(0x6a4630);
    const W = 16, H = 5;
    fill(px, (x, y) => {
      const u = ((x + 5 * (grain(x, y, 6, 211, 9) - 0.5)) / N) * W, v = ((y + 7 * (grain(x, y, 7, 212, 5) - 0.5)) / N) * H;
      // The two plates whose middles are nearest: where they are as near as each other, the crack.
      let a = 9, b = 9, id = 0, above = 0;
      for (let j = floor(v) - 1; j <= floor(v) + 1; j++) for (let i = floor(u) - 1; i <= floor(u) + 1; i++) {
        const wi = mod(i, W), wj = mod(j, H), py = j + 0.2 + 0.6 * hash(wi, wj, 214), d = hypot(u - i - 0.15 - 0.7 * hash(wi, wj, 213), (v - py) * 2.1);
        if (d < a) { b = a; a = d; id = wi + wj * W; above = v - py; } else if (d < b) b = d;
      }
      const edge = b - a, wide = 0.1 + 0.12 * grain(x, y, 5, 215);
      if (edge < wide) return [pots[edge < wide * 0.5 ? 0 : 1]!, 1];
      // Layers, like the lines of a map, the highest in the plate's middle.
      const layer = floor(edge * 4.5 + 1.2 * grain(x, y, 10, 216, 5)) / 3;
      const tone = 0.2 + 0.3 * hash(id, 2, 217) + 0.3 * min(1, layer) + 0.2 * (grain(x, y, 40, 218, 8) - 0.5) + (above > 0.13 ? 0.12 : above < -0.14 ? -0.1 : 0);
      if (edge < wide + 0.09 && hash(id, 3, 219) > 0.5) return [raw, 0.8 + 0.2 * hash(x, y, 220)];
      return [grains(x, y, 12, 221, 2) > 0.8 && tone > 0.5 ? lichen : steps(pots, tone), 0.95 + 0.1 * hash(x, y, 222)];
    });
  },
  // A pine's needles. Along the skin's upper edge its young growth, in whorls on its twigs, the shoot in each pale: four
  // upright sprays. Under them a bough from its side: its twig along the top, from the trunk's end to its tip, and from
  // it twiglets that hang, combed toward the tip, thick with fine needles, none as long as its neighbour. So it is a
  // ragged curtain, dark under the twig and where it is deep, pale at its ends, and no outline of a frond.
  pineNeedles: cut(17, (px, roll) => {
    const wood = ink(0x2a1f1a), shoot = ink(0xb7c47a);
    type Twig = [x0: number, y0: number, x1: number, y1: number, w: number];
    const lay = (twigs: Twig[], needles: Needle[], shoots: [number, number][]) => {
      needled(px, roll, needles.filter((n) => n[4] <= 0.3));
      for (const [x0, y0, x1, y1, w] of twigs) stroke(px, x0, y0, x1, y1, w, max(1, w - 1), wood);
      needled(px, roll, needles.filter((n) => n[4] > 0.3));
      for (const [x, y] of shoots) mark(px, round(x), round(y), shoot);
    };
    for (let n = 0; n < 4; n++) {
      pen = [n * 32, 96, n * 32 + 32, 128, 1];
      const twigs: Twig[] = [], needles: Needle[] = [], shoots: [number, number][] = [];
      const x = n * 32 + 15.5, a = PI / 2 + (roll() - 0.5) * 0.3, long = 15.5 + 3 * roll(), ends: [number, number, number][] = [[x + cos(a) * long, 98 + sin(a) * long, a]];
      twigs.push([x, 98, ends[0]![0], ends[0]![1], 1]);
      whorl(roll, needles, x, 100, PI / 2, 1.9, 5, 0.4);
      [0.3, 0.58].forEach((q, k) => {
        const b = a + ((k + n) % 2 ? 1 : -1) * (0.7 + 0.25 * roll()), l = 7 + 2.5 * roll(), x0 = x + cos(a) * long * q, y0 = 98 + sin(a) * long * q;
        twigs.push([x0, y0, x0 + cos(b) * l, y0 + sin(b) * l, 1]);
        ends.push([x0 + cos(b) * l, y0 + sin(b) * l, b]);
      });
      for (const [ex, ey, b] of ends) { whorl(roll, needles, ex, ey, b, 1.45, 6.6, 1); shoots.push([ex + cos(b), ey + sin(b)]); }
      lay(twigs, needles, shoots);
    }
    {
      pen = [0, 0, N, 73, 1];
      // Its twig wanders: drawn straight, it would be a ruled line through the needles from wherever one looks.
      const twigs: Twig[] = [], needles: Needle[] = [], shoots: [number, number][] = [], wander = roll() * 6, twig = (x: number) => 55.5 + 2.7 * sin(x * 0.083 + wander) + 1.6 * sin(x * 0.21 + 2 * wander);
      for (let x = 3; x < 122; x += 7) twigs.push([x, twig(x), min(122, x + 7), twig(min(122, x + 7)), 1]);
      const hang = (x: number, y: number, long: number, lit: number, up = false) => {
        let a = (up ? PI / 2 : -PI / 2) + (roll() - 0.3) * 0.9;
        const bend = up ? (roll() - 0.5) * 0.2 : (roll() - 0.5) * 0.16 - 0.02 * Math.sign(a + PI / 2);
        for (let far = 0; far < long; far += 2.2) {
          whorl(roll, needles, x, y, a, 1.1, 4 + 1.6 * roll(), lit * mix(0.45, 1.15, far / long));
          twigs.push([x, y, x + cos(a) * 2.2, y + sin(a) * 2.2, 1]);
          x += cos(a) * 2.2; y += sin(a) * 2.2; a += bend;
        }
        if (lit > 0.7) shoots.push([x, y]);
      };
      // It begins short at the bough's root and ends in nearly nothing, and halfway (NOTCH) it is torn up to the twig: a
      // curtain that began or ended at its full depth would do so with a ruled edge, and so would a half of it.
      const tear = roll() * 6, taper = (x: number) => (1 - 0.62 * smooth(60, 126, x)) * (0.22 + 0.78 * smooth(0, 30, x)) * (0.5 + 0.5 * abs(sin(x * 0.11 + tear)) ** 0.6) * (0.12 + 0.88 * smooth(0, 11, abs(x - NOTCH + 5))) * (1 - 0.85 * smooth(106, 125, x));
      // Around the twig itself needles every way, so its line is not seen.
      for (let x = 3; x < 124; x += 2.4) { const thin = 1 - 0.6 * smooth(108, 124, x); whorl(roll, needles, x + roll(), twig(x), -PI / 2 + 0.3, 1.3, (5 + 2 * roll()) * thin, 0.32); whorl(roll, needles, x + roll(), twig(x) + 0.5, PI / 2 - 0.5, 1.2, (3 + 2 * roll()) * thin, 0.75); }
      // Those behind first, dark; then those in front.
      for (let i = 0; i < 20; i++) { const x = 3 + i * 6 + roll() * 3; hang(x, twig(x), (20 + 34 * roll()) * taper(x), 0.42); }
      for (let i = 0; i < 17; i++) { const x = 4 + i * 7 + roll() * 4; hang(x, twig(x), (14 + 38 * roll()) * taper(x), 1); }
      // And over the twig they stand, in tufts, most of them low and a few tall: a bough's back is no ruled line, from
      // below or from its side.
      for (let x = 4; x < 122; x += 3 + 5 * roll()) hang(x, twig(x) + 1, min(65 - twig(x), (1.5 + 12 * roll() ** 2) * min(1, 0.25 + 1.5 * taper(x)) * (1 - 0.7 * smooth(104, 122, x))), 0.8 + 0.3 * roll(), true);
      lay(twigs, needles, shoots);
    }
    pen = [0, 0, N, N, 4];
  }),
  // Wood that has stood dead for years: silver, its grain running up it and opening in long cracks, a knot or two.
  deadwood(px) {
    const pots = [ink(0x2a2623), ink(0x4a4540), ink(0x6b655d), ink(0x8a847a), ink(0xa7a195), ink(0xc1bbad)];
    const knots = [[38, 30, 5], [97, 88, 6]] as const;
    fill(px, (x, y) => {
      let pull = 0, eye = 9;
      for (const [kx, ky, r] of knots) { const dx = min(abs(x - kx), N - abs(x - kx)), dy = min(abs(y - ky), N - abs(y - ky)) / 2.2, d = hypot(dx, dy) / r; eye = min(eye, d); if (d < 3) pull += (x < kx ? -1 : 1) * (3 - d) * 0.22; }
      if (eye < 0.55) return [pots[eye < 0.3 ? 0 : 1]!, 1];
      // The grain parts around a knot.
      const lane = (x / N) * 24 + pull + 1.1 * grain(x, y, 3, 231, 5) + 0.5 * grain(x, y, 9, 232, 14), i = mod(floor(lane), 24), f = lane - floor(lane);
      if (hash(i, 0, 233) < 0.3 && f < 0.16 && grain(x, y, 2, 234 + i, 6) > 0.4) return [pots[0]!, 1];
      const tone = 0.3 + 0.32 * hash(i, 1, 235) + 0.3 * grains(x, y, 4, 236, 2) + (f > 0.78 ? 0.12 : f < 0.22 ? -0.1 : 0) + 0.14 * (grain(x, y, 48, 237, 4) - 0.5) - (eye < 1 ? 0.2 : 0);
      return [steps(pots, tone), 0.95 + 0.1 * hash(x, y, 238)];
    });
  },
  // What is small under the pines, several pictures in one skin. Below, two sprigs of the berry bush, their feet at the
  // lower edge. Over them on the left, sticks and fallen needles from above. On the right four squares: a toadstool's
  // cap from its rim (v = 0) up to its top, its stem under its gills, a bracket fungus from the wood out to its rim,
  // and the scales of a cone.
  underwood: cut(18, (px, roll) => {
    const greens = [ink(0x1a3824), ink(0x285a2a), ink(0x41802d), ink(0x6da636)], wine = [ink(0x5c1c26), ink(0x8c2c34)], stem = ink(0x3c2e22), blue = [ink(0x171c40), ink(0x2c3b80), ink(0x8fa0e0)];
    for (let n = 0; n < 2; n++) {
      pen = [n * 64, 0, n * 64 + 64, 64, 2];
      const leaves: [number, number, number, number][] = [], berries: [number, number][] = [];
      const twig = (x: number, y: number, a: number, long: number, side: boolean) => {
        const bend = (roll() - 0.5) * 0.035;
        for (let s = 0; s < long; s++) {
          a += bend + (side ? 0 : (PI / 2 - a) * 0.01);
          x += cos(a); y += sin(a);
          mark(px, round(x), round(y), stem);
          if (s > 3 && s % 3 === 0) leaves.push([x, y, a + (s % 2 ? 1 : -1) * (0.85 + (roll() - 0.5) * 0.6), 0.25 + 0.75 * (s / long) * (0.6 + 0.4 * roll())]);
          if (s > 9 && roll() < 0.1) berries.push([x + (roll() - 0.5) * 5, y - 2 - roll() * 3]);
          if (!side && s > 8 && s < long - 8 && roll() < 0.09) twig(x, y, a + (roll() > 0.5 ? 0.8 : -0.8), 9 + roll() * 9, true);
        }
        if (roll() > 0.3) leaves.push([x, y, a, 1]);
      };
      for (let i = 0; i < 7; i++) twig(n * 64 + 32 + (i - 3) * 1.6, 1, PI / 2 + (i / 6 - 0.5) * 2.3 + (roll() - 0.5) * 0.25, 26 + roll() * 28, false);
      for (const [x, y, a, tone] of leaves.sort((p, q) => p[3] - q[3])) {
        const red = roll() < 0.05, c = red ? wine[tone > 0.5 ? 1 : 0]! : greens[min(3, floor(tone * 3.4 + roll() * 0.6))]!;
        leaf(px, x, y, a, 6.2 + 1.4 * roll(), 4.4, c, blend(c, greens[0]!, 0.5));
      }
      for (const [x, y] of berries) [[1, 0, 1], [0, 1, 1], [1, 1, 2], [2, 1, 1], [0, 2, 0], [1, 2, 1], [2, 2, 0], [1, 3, 0]].forEach(([i, j, c]) => mark(px, round(x) + i!, round(y) + j!, blue[c!]!));
    }
    // Sticks and needles as they fell, thick in the middle of the picture and thin at its rim.
    pen = [0, 64, 64, 128, 2];
    const rust = [ink(0x5f3a1c), ink(0x85522a), ink(0xa9763a)], stick = [ink(0x352b24), ink(0x5a4c3f), ink(0x857664)];
    for (let i = 0; i < 150; i++) {
      const far = 28 * roll() ** 0.7, at = roll() * 2 * PI, x = 32 + cos(at) * far, y = 96 + sin(at) * far, a = roll() * 2 * PI, l = 4 + roll() * 4, c = pick(roll, rust);
      for (const off of [-0.18, 0.18]) stroke(px, x, y, x + cos(a + off) * l, y + sin(a + off) * l, 1, 1, c);
    }
    for (let i = 0; i < 7; i++) {
      const a = roll() * PI, l = 16 + roll() * 12, x = 32 + (roll() - 0.5) * 24, y = 96 + (roll() - 0.5) * 24, w = 1.6 + roll() * 1.6;
      const tone = (_: number, off: number) => stick[off > 0.4 ? 2 : off < -0.4 ? 0 : 1]!;
      stroke(px, x - cos(a) * l, y - sin(a) * l, x + cos(a) * l, y + sin(a) * l, w + 0.8, w, tone);
      if (roll() > 0.35) { const b = a + (roll() > 0.5 ? 0.7 : -0.7), q = (roll() - 0.3) * l; stroke(px, x + cos(a) * q, y + sin(a) * q, x + cos(a) * q + cos(b) * l * 0.5, y + sin(a) * q + sin(b) * l * 0.5, w, 1, tone); }
    }
    pen = null;
    // The four squares, each whole.
    const cap = [ink(0x2c5560), ink(0x4d8588), ink(0x86b9ac), ink(0xcfe8d8), ink(0xeef7e8)], bone = [ink(0x857859), ink(0xb5ad90), ink(0xd9d3ba), ink(0xeee9d6)];
    const shelf = [ink(0x432a1b), ink(0x74462a), ink(0xa3642c), ink(0x8a5a3c), ink(0xc68b44)], scale = [ink(0x2f2016), ink(0x5a3d26), ink(0x86633a), ink(0xb08d58)];
    for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
      const t = y / 31;
      // The cap: pale and ribbed at its rim, dusky on top, with pale flecks.
      const fleck = t > 0.26 && t < 0.56 && hash(x >> 2, y >> 2, 241) > 0.7 && (x & 3) === 1 && (y & 3) < 2, rib = t < 0.45 && x % 4 === 0;
      dot(px, 64 + x, 64 + y, fleck ? cap[4]! : cap[max(0, min(3, floor(3.99 - 3.6 * smooth(0.04, 0.8, t) + (hash(x >> 1, y >> 1, 242) - 0.5) * 0.5)) - (rib ? 1 : 0))]!);
      // The stem, stained where it leaves the ground, a ring around it; over it the gills, in the cap's shadow by the stem.
      if (y < 16) dot(px, 96 + x, 64 + y, y < 2 ? bone[0]! : y === 10 || y === 11 ? bone[y === 10 ? 1 : 3]! : bone[x % 3 === 0 ? 1 : 2]!);
      else dot(px, 96 + x, 64 + y, x % 2 ? bone[y < 20 ? 0 : 1]! : bone[y < 20 ? 1 : y > 28 ? 3 : 2]!);
      // The bracket: bands that follow its rim, the rim pale.
      const band = floor((y + 1.6 * sin(x * 0.55) + 20) / 3.4);
      dot(px, 64 + x, 96 + y, y > 28 ? ink(0xe8d9a8) : y > 25 ? ink(0xd4ab5e) : shelf[mod(band * 3, 5)]!, 0.92 + 0.16 * hash(x, y, 243));
      // The cone: scales in rows, each row set against the next, their tips light.
      const row = floor(y / 4), sx = abs(mod(x + (row % 2) * 4, 8) - 4), fy = y % 4;
      dot(px, 96 + x, 96 + y, sx > 3 - fy ? (fy === 0 ? scale[0]! : scale[3]!) : sx === 3 - fy || fy === 0 && sx === 0 ? scale[0]! : scale[fy > 1 ? 2 : 1]!);
    }
  }),
};

// ---- The shapes.

export type V3 = readonly [x: number, y: number, z: number];
/**
 * How far it sways, how much light comes through, how much it glows at night, how much rain makes it shine. A glow below
 * 0 is none, and a leaf's way of saying how far under the skin of its clump it is, in metres; under -8 it says as well,
 * before its point, that only some trees of the kind carry this part, and which such part it is (client/gloamlight.ts).
 */
export type Trait = readonly [sway: number, through: number, glow: number, shine: number];
export const plus = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const less = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const times = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
export const inner = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const long = (a: V3) => sqrt(inner(a, a));
export const unit = (a: V3): V3 => { const l = long(a); return l > 1e-9 ? times(a, 1 / l) : [0, 1, 0]; };
export const between = (a: V3, b: V3, k: number): V3 => [mix(a[0], b[0], k), mix(a[1], b[1], k), mix(a[2], b[2], k)];
export const UP: V3 = [0, 1, 0];
const AT = Object.fromEntries(SKINS.map((s, i) => [s, i])) as Record<Skin, number>;
// What is laid over a skin's paint (`color`): 1 leaves it as painted. Deep in a crown it is dark and cool, outside warm.
const DEEP: V3 = [0.3, 0.4, 0.52], OUT: V3 = [1.16, 1.1, 0.86], NEEDLE: V3 = [1, 1.04, 0.94];
// How much rain makes a leaf shine.
const LEAF = 0.45;

export function maker() {
  const pos: number[] = [], nor: number[] = [], rgb: number[] = [], tile: number[] = [], trait: number[] = [], index: number[] = [];
  return {
    /** `closed`: nothing is cut out of this face, also where its skin is a cut-out. */
    corner(p: V3, n: V3, c: V3, u: number, v: number, skin: Skin, t: Trait, closed = false): number {
      pos.push(...p); nor.push(...unit(n)); rgb.push(...c); tile.push(u, v, AT[skin] + (closed ? 0.25 : 0)); trait.push(...t);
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
export type Maker = ReturnType<typeof maker>;

/**
 * A trunk or a branch along `path`, `wide[i]` thick at each of its points, its skin `around` times around and once every
 * `per` metres along. It closes to a point where it is 0 thick at an end, and else at its last end in a blunt cap, which is what
 * a fork's knuckle is; none where it is `open`, hollow or broken. Its foot stays open, in the ground or inside what it grows out of. `tint`, `sway` and `glow` by
 * how far along it is; what glows is no wood, and lets light through.
 */
export function limb(m: Maker, path: readonly V3[], wide: readonly number[], sides: number, skin: Skin, tint: (u: number) => V3, sway: (u: number) => number, around = 1, per = 1.6, glow?: (u: number) => number, open = false): void {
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
  if (wide[last]! > 0 && !open) rings.push([m.corner(plus(path[last]!, times(along, wide[last]! * 0.7)), along, tint(1), 0.5, (far + wide[last]!) / per, skin, feel(1))]);
  for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < sides; j++) {
    const a = rings[i]!, b = rings[i + 1]!;
    if (b.length === 1) m.face(a[j]!, a[j + 1]!, b[0]!);
    else if (a.length === 1) m.face(a[0]!, b[j + 1]!, b[j]!);
    else { m.face(a[j]!, a[j + 1]!, b[j + 1]!); m.face(a[j]!, b[j + 1]!, b[j]!); }
  }
}

/** How a card's corner is lit and tinted: by where it is, and where on the card, `u` across and `v` along. */
export type Shade = (p: V3, u: number, v: number) => { n: V3; c: V3; t: Trait };
/** A card wearing `part` of a skin (u0, v0, u1, v1): rows of points from its v0 edge to its v1 edge, each from u0 to u1. */
export function sheet(m: Maker, rows: readonly (readonly V3[])[], skin: Skin, part: readonly [number, number, number, number], shade: Shade): void {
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
export const EDGE = 0.5 / N;
const WHOLE = [EDGE, EDGE, 1 - EDGE, 1 - EDGE] as const, TURNED = [1 - EDGE, EDGE, EDGE, 1 - EDGE] as const;
// The middle of a skin that is one whole clump (`mass`): leaves every way. What holes it has, a heart does not show.
const HEART = [36 / N, 34 / N, 92 / N, 90 / N] as const;
// The same of one whose sprays hang: the cap of tufts they hang from.
const HUNG = [42 / N, 88 / N, 86 / N, 118 / N] as const;
/** A flat card: `foot` the middle of its v0 edge, `up` from there to the middle of its v1 edge, `side` half its width. */
export const flat = (foot: V3, up: V3, side: V3): V3[][] => [[less(foot, side), plus(foot, side)], [less(plus(foot, up), side), plus(plus(foot, up), side)]];

type Bough = { rise: number; droop: number; lift: number; fold: number; wide: number; rows: number; lit: number; sway: number; keel: number; };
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

/** Where a clump of leaves sits: a twig's end, and how far the clump reaches around it. `of`: the branch it is on; `inner`: where twigs part, inside the crown. */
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
  /** A clump's reach. */
  r: number;
};
/**
 * A branch and all that grows out of it. Each has its own dice by its `id`, so the tree is the same close by and afar,
 * where its twigs are not drawn.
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
  // Afar the trunk is one piece from under the ground and its branches are spikes, their twigs left out; the clumps are where they are close by.
  else if (level === 0) limb(m, [[0, -0.6, 0], end], [h.foot * 1.35, wide(1)], 3, h.bark, tint, sway, around);
  else if (!twig) limb(m, [from, end], [thick, 0], 3, h.bark, tint, sway);
  if (twig) { buds.push({ at: end, r: h.r * (0.75 + 0.5 * roll()), of: id >> 2, inner: false }); return; }
  if (level) buds.push({ at: end, r: h.r * 1.1, of: id, inner: true });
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
 * A crown's leaves: its middle and how far it reaches each way, its skin, what is laid over the paint at the sprays' ends
 * and deep inside. `squat`: how high its clumps are for their width; `hang`: how far its sprays hang, 1 straight down,
 * less only those at a clump's rim; `long`: a spray's length; `thick`: the sprays to a clump that reaches a metre.
 */
type Leafage = { skin: Skin; /** Where `skin` is a whole clump: the skin of its single sprays. */ sprays?: Skin; out: V3; deep: V3; squat: number; hang: number; long: readonly [number, number]; thick: number; /** Small enough to be lit as one ball, not clump by clump. */ whole?: boolean; /** Each clump has a heart, and needs fewer cards around it. */ closed?: boolean };
type Crown = Leafage & { heart: V3; r: V3 };
const crownOf = (buds: readonly Bud[], g: Leafage): Crown => {
  const heart = times(buds.reduce((sum, b) => plus(sum, b.at), [0, 0, 0] as V3), 1 / buds.length);
  const r = buds.reduce((far, b): V3 => [max(far[0], abs(b.at[0] - heart[0]) + b.r), max(far[1], abs(b.at[1] - heart[1]) + b.r), max(far[2], abs(b.at[2] - heart[2]) + b.r)], [1, 1, 1] as V3);
  return { ...g, heart, r };
};
// A leaf skin's squares (`sprays`): one of the eight sprays, one of the two bunches.
const SPRAY = (n: number): readonly [number, number, number, number] => { const x = (n % 4) * 32, y = 64 + floor(n / 4) * 32; return [(x + 1) / N, (y + 1) / N, (x + 31) / N, (y + 31) / N]; };
const BUNCH = (n: number): readonly [number, number, number, number] => [(n * 64 + 1) / N, 1 / N, (n * 64 + 63) / N, 63 / N];
const turned = (part: readonly [number, number, number, number]): readonly [number, number, number, number] => [part[2], part[1], part[0], part[3]];
/** A spray on its card: from `root` along `to`, `half` wide to each side, folded along its twig, its halves rising toward `face` by `fold`. */
function sprig(m: Maker, root: V3, to: V3, half: number, face: V3, fold: number, skin: Skin, part: readonly [number, number, number, number], shade: Shade): void {
  const side = times(unit(cross(to, face)), half * cos(fold)), lift = times(face, half * sin(fold)), tip = plus(root, to);
  sheet(m, [[plus(less(root, side), lift), root, plus(plus(root, side), lift)], [plus(less(tip, side), lift), tip, plus(plus(tip, side), lift)]], skin, part, shade);
}
/**
 * A clump of leaves around `at`. Close by: a few boughs of many sprays, folded, that open out of its middle like a
 * rosette, which is its mass, and single sprays out of it to all sides but straight down, each turned a little off the
 * way out so that it shows its face, a few of them long. Afar: three cards of many sprays that cross, as large as the
 * clump. `lit`: how light it is; `share` of the sprays a whole clump has.
 */
function bunch(m: Maker, roll: Roll, at: V3, r: number, crown: Crown, far: boolean, lit = 1, share = 1): void {
  const rel: V3 = [(at[0] - crown.heart[0]) / crown.r[0], (at[1] - crown.heart[1]) / crown.r[1], (at[2] - crown.heart[2]) / crown.r[2]];
  const o = unit(plus(unit(rel), [0, 0.5, 0])), down = crown.hang >= 1, reach = r + 0.55 * crown.long[1];
  // How much of the day finds it: less deep in the crown and at its underside.
  const open = lit * mix(0.62, 1, smooth(0.15, 0.85, long(rel))) * mix(0.76, 1, smooth(-0.9, 0.5, rel[1]));
  const shade = (tone: number, through: number): Shade => (p, _, v) => {
    const d = less(p, crown.whole ? [crown.heart[0], crown.heart[1] * 0.6, crown.heart[2]] : at), q = long([d[0], d[1] / crown.squat, d[2]]) / (crown.whole ? max(crown.r[0], crown.r[2]) : reach), light = open * tone * mix(0.34, 1, smooth(0.1, 0.9, q)) * mix(0.7, 1, smooth(-0.9, 0.4, (p[1] - at[1]) / reach));
    return { n: plus(plus(unit(d), times(o, 0.45)), [0, 0.3, 0]), c: times(between(crown.deep, crown.out, light), mix(0.8, 1.05, light)), t: [0.4 + 0.5 * v, through, 0, LEAF] };
  };
  const yaw = roll() * PI, whole = (q: readonly [number, number, number, number]) => q;
  if (far) {
    // Two that stand and one that lies, what one sees of a clump from below.
    const wide = down ? 0.7 * reach : reach, high = wide * (down ? 1.6 : 1.15 * crown.squat);
    for (let i = 0; i < 3; i++) {
      const a = yaw + i * PI / 2 + (roll() - 0.5) * 0.5, lean = (roll() - 0.5) * 0.4, part = (roll() > 0.5 ? turned : whole)(BUNCH(i % 2));
      if (i < 2) sheet(m, flat(plus(at, down ? [0, high * 0.42, 0] : [0, -high * 0.7, 0]), down ? [-sin(a) * lean * wide, -high * 2, cos(a) * lean * wide] : [-sin(a) * lean * wide, high * 2, cos(a) * lean * wide], [cos(a) * wide, 0, sin(a) * wide]), crown.skin, part, shade(0.87, 0.75));
      else if (!down) sheet(m, flat(plus(at, [sin(a) * wide * 0.66, 0.1 * r, -cos(a) * wide * 0.66]), [-sin(a) * wide * 2, 0.12 * r, cos(a) * wide * 2], [cos(a) * wide, 0, sin(a) * wide]), crown.skin, part, shade(0.8, 0.85));
    }
    return;
  }
  const squash = (d: V3): V3 => [d[0], d[1] * crown.squat, d[2]];
  for (let i = 0; i < (share < 1 ? 2 : 6); i++) {
    // Four around and two that cross on top; where sprays hang, three curtains through its middle.
    const a = yaw + i * PI / 2 + (roll() - 0.5) * 0.7, wide = reach * (0.52 + 0.14 * roll()), part = (roll() > 0.5 ? turned : whole)(BUNCH(i % 2));
    if (down) { if (i < 3) sprig(m, plus(at, [0, wide * 0.8, 0]), [sin(a) * 0.3 * wide, -wide * (2.3 + 1.7 * roll()), cos(a) * 0.3 * wide], wide * 0.8, [-sin(a + i * 0.6), 0, cos(a + i * 0.6)], 0.7, crown.skin, part, shade(0.8, 0.8)); continue; }
    const d = i < 4 ? unit(plus([cos(a) * 0.8, 0.3 + 0.4 * roll(), sin(a) * 0.8], times(o, 0.4))) : unit(plus(plus(o, [0, 0.9, 0]), [cos(a) * 0.35, 0, sin(a) * 0.35]));
    sprig(m, plus(at, squash(times(d, -0.5 * wide))), squash(times(d, 1.9 * wide)), wide, unit(less(i < 4 ? UP : [cos(a), 0, sin(a)], times(d, i < 4 ? d[1] : inner(d, [cos(a), 0, sin(a)])))), 0.5 + 0.35 * roll(), crown.skin, part, shade(0.84, 0.8));
  }
  const n = round(crown.thick * share * (0.35 + 0.65 * r)), deep = 0;
  for (let i = 0; i < n + deep; i++) {
    const within = i >= n;
    const y = within ? 1 - (i - n + 0.5) / deep * 2 : 1 - (i + 0.5) / n * 1.5, turn = yaw + i * 2.4, flatly = sqrt(max(0, 1 - y * y));
    const d = unit(plus(plus([flatly * cos(turn), y, flatly * sin(turn)], times(o, 0.3)), [(roll() - 0.5) * 0.4, (roll() - 0.5) * 0.4, (roll() - 0.5) * 0.4]));
    const root = plus(at, down ? [d[0] * r * (0.3 + 0.6 * roll()), r * (0.5 - 0.5 * roll()), d[2] * r * (0.3 + 0.6 * roll())] : times(squash(d), r * (within ? 0.05 : 0.2 + 0.5 * roll())));
    const off = unit(plus(unit(cross(d, [roll() - 0.5, roll() - 0.5, roll() - 0.5])), [0, 0.6 * (1 - d[1] * d[1]), 0])), tilt = 0.35 + 0.65 * roll();
    const hangs = down ? 1.7 : crown.hang * smooth(0.6, -0.3, d[1]) * 1.3;
    const to = unit(plus(plus(times(d, cos(tilt)), times(off, sin(tilt))), [0, -hangs, 0])), length = mix(crown.long[0], crown.long[1], roll()) * min(1.1, 0.55 + 0.5 * r) * (within ? 0.8 : roll() < 0.12 ? 1.3 : 1);
    // Turned around its twig as it comes: were all their faces to look out of the clump, every one at its rim would be seen
    // from its edge, a line. Folded deep, one half of it shows from wherever.
    const out: V3 = [roll() - 0.5, roll() - 0.5, roll() - 0.5], across = less(out, times(to, inner(out, to))), face = long(across) > 0.1 ? unit(across) : unit(cross(to, off));
    sprig(m, root, times(to, length), length * (0.5 + 0.1 * roll()), face, (0.65 + 0.35 * roll()) * (roll() < 0.5 ? 1 : -1), crown.skin, (roll() > 0.5 ? turned : whole)(SPRAY(floor(roll() * 8))), shade(1, 0.88));
    // A strand: a second spray goes on from the first one's end, and from some a third.
    if (down && i % 2) for (let k = 1; k <= (i % 4 === 1 ? 2 : 1); k++) sprig(m, plus(root, times(to, length * 0.9 * k)), times(unit(plus(to, [(roll() - 0.5) * 0.3, -0.4, (roll() - 0.5) * 0.3])), length * 0.9), length * 0.42, face, -(0.55 + 0.3 * roll()), crown.skin, SPRAY(floor(roll() * 8)), shade(1, 0.9));
  }
}

/**
 * A clump of a broad tree's crown: all the leaves on one bough's twigs as one closed mass, `r` wide each way. Each of its
 * cards wears a whole clump of leaves and is folded along its middle, so one half of it shows from wherever: two stand
 * crossed in it, its body, and four leave its middle to all sides, rising a little, its floor from below and its rim
 * from the side. A few single sprays stand out of it. Afar the two that stand, unfolded, and one that lies: the same
 * outline. Where the sprays hang, three hang around it instead, a skirt. A `closed` crown's clump has a heart, a lump
 * of dark leaves, and around it fewer cards: one that stands, three that leave. `lit`: how light it is; `part`: its
 * heart alone, or its leaves alone.
 */
function clump(m: Maker, roll: Roll, at: V3, r: number, crown: Crown, far: boolean, lit = 1, part: 'all' | 'heart' | 'leaves' = 'all'): void {
  const rel: V3 = [(at[0] - crown.heart[0]) / crown.r[0], (at[1] - crown.heart[1]) / crown.r[1], (at[2] - crown.heart[2]) / crown.r[2]];
  const o = unit(plus(unit(rel), [0, 0.5, 0])), down = crown.hang >= 1, high = r * crown.squat * (down ? 1.25 : 0.85);
  // How much of the day finds it: less deep in the crown and at its underside.
  const open = lit * mix(0.62, 1, smooth(0.15, 0.85, long(rel))) * mix(0.76, 1, smooth(-0.9, 0.5, rel[1]));
  // All its cards are lit as one round thing: by where a spot is in the clump, not by which card it is on, so two
  // that cross agree where they meet. Each spot says how far it is under the clump's skin (the glow below 0), and the
  // sun's shadow is asked for out there: the cards throw none on each other.
  const shade = (tone: number, sway: number): Shade => (p, _, v) => {
    const d = less(p, at), round: V3 = [d[0], d[1] / crown.squat, d[2]], light = open * tone * mix(0.42, 1, smooth(-0.8, 0.5, d[1] / high));
    return { n: plus(plus(unit(round), times(o, 0.45)), [0, 0.3, 0]), c: times(between(crown.deep, crown.out, light), mix(0.8, 1.05, light)), t: [sway + 0.4 * v, 0.8, -0.3 - max(0.3, 1.1 * r - long(round)), LEAF] };
  };
  const yaw = roll() * PI, whole = () => roll() > 0.5 ? TURNED : WHOLE;
  // Its heart: a closed lump inside the cards, wearing the dark middle of the clump's skin, its holes closed. Through
  // a crown of these no sky shows, and what lies behind one is not drawn. Where the sprays hang it is small and sits
  // up under their cap: between thin strands a heart as big as the clump showed, a dark scale behind every one.
  if (crown.closed && part !== 'leaves') {
    const of = down ? HUNG : HEART, [low, mid, tall, wide] = down ? [0.12, 0.34, 0.66, 0.46] : [-0.62, -0.05, 0.8, 0.62];
    const dark = shade(down ? 0.86 : 0.7, 0.2), corner = (p: V3, u: number, v: number): number => { const s = dark(p, u, v); return m.corner(p, s.n, s.c, mix(of[0], of[2], u), mix(of[1], of[3], v), crown.skin, s.t, true); };
    const foot = corner([at[0], at[1] + low * high, at[2]], 0.5, 0), top = corner([at[0], at[1] + tall * high, at[2]], 0.5, 1);
    const rim = [0, 1, 2, 3].map((i) => corner([at[0] + cos(yaw + i * PI / 2) * r * wide, at[1] + mid * high, at[2] + sin(yaw + i * PI / 2) * r * wide], i % 2, 0.45));
    // Afar only its upper half, a tent: nobody is under a tree that far off, and half of it is half to draw.
    for (let i = 0; i < 4; i++) { if (!far) m.face(foot, rim[i]!, rim[(i + 1) % 4]!); m.face(top, rim[(i + 1) % 4]!, rim[i]!); }
  }
  if (part === 'heart') return;
  // Its body: one card that stands, along the way out of the crown: seen from its face where the clump is at the
  // crown's rim, which is where a leafy outline is wanted, and from its edge where the clump is before the crown, its
  // heart. In the crown's middle, where there is no way out, two that cross.
  const off: V3 = [at[0] - crown.heart[0], 0, at[2] - crown.heart[2]], amid = !crown.closed || long(off) < 0.3 * max(crown.r[0], crown.r[2]);
  for (let i = 0; i < 2; i++) {
    const a = (amid ? yaw + i * PI / 2 : atan2(off[2], off[0])) + (roll() - 0.5) * 0.5, wide = r * 0.86, f: V3 = [-sin(a), 0, cos(a)], lean = times(f, (roll() - 0.5) * 0.3 * r), fold = roll() > 0.5 ? 0.3 : -0.3, part = whole();
    if (i && crown.closed && (far || !amid)) continue;
    const foot = less(plus(at, [0, down ? -high * 1.2 : -high * 0.95, 0]), times(lean, 0.5)), up = plus([0, high * 1.95, 0], lean);
    if (far) sheet(m, flat(foot, up, [cos(a) * wide, 0, sin(a) * wide]), crown.skin, part, shade(0.92, 0.3));
    else sprig(m, foot, up, wide, f, fold, crown.skin, part, shade(0.92, 0.3));
  }
  // Afar, what the others are from below, and to the sun at noon, which sees those that stand from their edges: its
  // heart, or without one a card that lies low in the clump and is dark: from the side a card that lies is a streak, and
  // a light one shows.
  if (far) {
    const a = yaw + roll(), wide = r * 1.02;
    if (!down && !crown.closed) sheet(m, flat(plus(at, [sin(a) * wide, -0.2 * high, -cos(a) * wide]), [-sin(a) * wide * 2, 0.1 * r, cos(a) * wide * 2], [cos(a) * wide, 0, sin(a) * wide]), crown.skin, whole(), shade(0.6, 0.3));
    return;
  }
  for (let i = 0, n = down || crown.closed ? 3 : 4; i < n; i++) {
    const a = yaw + PI / 4 + i * 2 * PI / n + (roll() - 0.5) * 0.6, out: V3 = [cos(a), 0, sin(a)], length = r * (1.05 + 0.2 * roll()), fold = (0.4 + 0.3 * roll()) * (i % 2 ? 1 : -1), part = whole();
    if (down) {
      // From under the top of the clump out and down; the picture's foot is the card's low end.
      const to = unit([out[0] * 0.5, 1, out[2] * 0.5]), l = high * (1.25 + 0.4 * roll());
      sprig(m, plus(at, plus(times(out, 0.3 * r), times(to, 0.4 * high - l))), times(to, l), r * 0.55, unit(less(out, times(to, inner(out, to)))), fold, crown.skin, part, shade(0.92, 0.3));
      continue;
    }
    const d = unit(plus([out[0], 0.32 + 0.4 * roll(), out[2]], times(o, 0.25)));
    sprig(m, plus(at, [-d[0] * 0.08 * r, -0.3 * high, -d[2] * 0.08 * r]), [d[0] * length, d[1] * length * crown.squat, d[2] * length], r * 0.56, unit(less(UP, times(d, d[1]))), fold, crown.skin, part, shade(0.92, 0.3));
  }
  for (let i = 0; i < 4; i++) {
    // Out of its top and its sides, each turned a little off the way out so that it shows its face.
    const y = 0.85 - i * 0.32, turn = yaw + i * 2.4 + roll(), flatly = sqrt(max(0, 1 - y * y));
    const d = unit(plus([flatly * cos(turn), y, flatly * sin(turn)], times(o, 0.3))), root = plus(at, [d[0] * r * 0.62, d[1] * high * 0.62, d[2] * r * 0.62]);
    const off = unit(cross(d, [roll() - 0.5, roll() - 0.5, roll() - 0.5])), to = unit(plus(plus(d, times(off, 0.5)), [0, down ? -1.6 : -crown.hang * (1 - y), 0])), length = mix(crown.long[0], crown.long[1], roll());
    sprig(m, root, times(to, length), length * 0.55, unit(cross(to, off)), (0.5 + 0.3 * roll()) * (roll() < 0.5 ? 1 : -1), crown.sprays ?? crown.skin, (roll() > 0.5 ? turned : (q: readonly [number, number, number, number]) => q)(SPRAY(floor(roll() * 8))), shade(0.98, 0.4));
  }
}

// The broad trees: one slender and pale, its leaves in hanging sprays; one stout, forked low, its crown wide; one that
// the wind has bent, its crown streaming away from it.
const BROADS: readonly (Habit & { leaf: Skin; /** A whole clump of it, and how far a clump reaches past its twigs' ends, in clumps' reaches. */ mass: Skin; round: number; out: V3; squat: number; thick: number })[] = [
  { row: 40, tall: 16.6, leaf: 'leavesLight', mass: 'clumpLight', round: 1.2, out: [0.88, 0.96, 0.86], squat: 1, thick: 17, bark: 'broadBark', tint: [2.5, 2.45, 2.3], sides: [6, 5, 4, 3], foot: 0.27, lean: unit([0.04, 1, -0.03]),
    far: [7.5, 5.4, 3, 1.5], parts: [3, 3, 2, 1], forks: [5, 3, 2], open: [0.5, 0.66, 0.8], lead: 0.14, thin: 0.48, up: [0, 0.7, 0.3, -0.2], kink: 0.13, wind: [0, 0, 0], r: 0.82 },
  { row: 41, tall: 16.7, leaf: 'leaves', mass: 'clump', round: 0.6, out: OUT, squat: 1.15, thick: 17, bark: 'broadBark', tint: [1, 1, 1], sides: [7, 5, 3, 3], foot: 0.55, lean: unit([0.05, 1, 0.02]),
    far: [5.4, 7, 3.9, 2.2], parts: [3, 3, 2, 1], forks: [5, 3, 3], open: [0.72, 0.85, 1], lead: 0.1, thin: 0.6, up: [0, 0.8, 0.35, 0.15], kink: 0.2, wind: [0, 0, 0], r: 1 },
  { row: 42, tall: 11, leaf: 'leaves', mass: 'clump', round: 1.5, out: [1.02, 1, 0.8], squat: 1, thick: 19, bark: 'broadBark', tint: [0.86, 0.84, 0.86], sides: [6, 5, 3, 3], foot: 0.34, lean: unit([0.36, 1, 0.08]),
    far: [6.5, 5, 3.4, 2.2], parts: [3, 3, 2, 1], forks: [3, 3, 3], open: [0.5, 0.6, 0.8], lead: 0.7, thin: 0.66, up: [0, 0.3, 0.1, -0.05], kink: 0.2, wind: [0.9, -0.08, 0.22], r: 0.95 },
];
function broad(kind: number, far: boolean): Model {
  const m = maker(), h = BROADS[kind]!, roll = dice(h.row + 7), buds = grow(m, h, far), ends = buds.filter((b) => !b.inner);
  // The pale one's sprays hang, long and thin enough to see through.
  const crown = crownOf(ends, { skin: h.mass, sprays: h.leaf, out: h.out, deep: kind ? DEEP : [0.55, 0.66, 0.62], squat: h.squat, hang: kind ? 0.25 : 1, long: kind ? [0.7, 1] : [0.6, 0.85], thick: h.thick, closed: true });
  // A clump to each bough: around the ends of its twigs, which stay inside it. Each has its own dice, so it is the same close by and afar.
  const clumps: { seed: number; at: V3; r: number; lit: number; leaves: boolean }[] = [];
  for (const of of new Set(ends.map((b) => b.of))) {
    const own = ends.filter((b) => b.of === of), mid = times(own.reduce((sum, b) => plus(sum, b.at), [0, 0, 0] as V3), 1 / own.length);
    clumps.push({ seed: h.row * 31 + of, at: mid, r: own.reduce((most, b) => max(most, long(less(b.at, mid))), 0) + h.r * h.round, lit: 1, leaves: true });
  }
  // Where its boughs part, one more that is all heart, in the others' shade: the crown's middle is closed. The pale one's
  // is open, under a roof that hangs, and the bent one's boughs part on the wind's side, which is bare.
  if (kind === 1) for (const b of buds) if (b.inner && b.of <= h.forks[0]!) clumps.push({ seed: h.row * 31 + b.of, at: b.at, r: h.r * 1.8, lit: 0.7, leaves: false });
  // All the hearts before any leaves: where a heart is drawn, the leaves behind it need not be.
  for (const c of clumps) clump(m, dice(c.seed), c.at, c.r, crown, far, c.lit, 'heart');
  for (const c of clumps) if (c.leaves) clump(m, dice(c.seed), c.at, c.r, crown, far, c.lit, 'leaves');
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
  // A cloud to each limb: one flat clump over the ends of its twigs, as the broad trees have them, the sprays at its
  // rim hanging.
  const ends = buds.filter((b) => !b.inner), crown = crownOf(ends, { skin: 'clumpCopper', sprays: 'copper', out: COPPER, deep: [0.5, 0.4, 0.46], squat: 0.6, hang: 0.55, long: [0.55, 0.85], thick: 18 });
  for (const of of new Set(ends.map((b) => b.of))) {
    // The same places close by and afar.
    const own = ends.filter((b) => b.of === of), place = dice(h.row * 31 + of), mid = times(own.reduce((sum, b) => plus(sum, b.at), [0, 0, 0] as V3), 1 / own.length);
    const at: V3 = [mid[0], max(mid[1] + 0.35, 3.4), mid[2]], r = own.reduce((most, b) => max(most, hypot(b.at[0] - mid[0], b.at[2] - mid[2])), 0) + 1.25;
    clump(m, dice(h.row * 37 + of), at, r * 1.12, crown, far);
    // The pods, under the cloud so they hang against the sky.
    for (let i = 0; i < (far ? 1 : 2); i++) {
      const a = place() * 2 * PI, off = r * (0.2 + 0.4 * place()), size = 1.15 + 0.45 * place(), from: V3 = [at[0] + cos(a) * off, at[1] - 0.3, at[2] + sin(a) * off], string = min(0.7 + 0.9 * place(), from[1] - 0.44 * size - 1.75), low = plus(from, [0, -string, 0]);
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

/** A young spire, `tall` from `at` up: a thin stem, and `tiers` of boughs around it that shorten to its tip. */
function young(m: Maker, roll: Roll, at: V3, tall: number, tiers: number, far: boolean): void {
  const k = tall / 2.3, turns = roll() * 6, up = (y: number): V3 => [at[0], at[1] + y * k, at[2]];
  limb(m, far ? [up(-0.3), up(2.3)] : [up(-0.3), plus(up(1.15), [0.03 * k, 0, 0.02 * k]), up(2.3)], far ? [0.045 * k, 0] : [0.045 * k, 0.03 * k, 0], far ? 3 : 4, 'spireBark', () => [1, 1, 1], (u) => 0.3 * u);
  for (let i = 0; i < tiers; i++) {
    const t = i / (tiers - 1), y = mix(0.2, 2.3 - 0.4, t), n = far ? 2 : i < 6 ? 4 : 3, own = mix(1.05, 0.3, t ** 0.9) * (far ? 1.2 : 1) * k;
    for (let j = 0; j < n; j++) {
      const a = turns + i * 2.4 + 2 * PI * (j + (roll() - 0.5) * 0.5) / n;
      bough(m, up(y), a, own * (0.8 + 0.4 * roll()), { rise: mix(0.25, 0.8, t), droop: mix(0.6, 0.1, t) + (far ? 0.1 : 0), lift: mix(0.25, 0, t), fold: far ? 0.5 : 0.8, wide: far ? 2 : 1.2, rows: 1, lit: mix(0.72, 1.08, t), sway: 0.3 * t, keel: far ? 0 : 1 }, far);
    }
  }
  if (!far) for (let i = 0; i < 2; i++) sheet(m, flat(up(2.3 - 0.45), [0, 0.6 * k, 0], [cos(turns + i * PI / 2) * 0.2 * k, 0, sin(turns + i * PI / 2) * 0.2 * k]), 'needles', WHOLE, (_, __, v) => ({ n: UP, c: times(NEEDLE, 0.85), t: [0.5 + 0.5 * v, 0.9, 0, LEAF] }));
}

/**
 * A young pine, 3 m: a thin stem and boughs from the ground up, long below and short under its tip, a cone of torn
 * fans with no bare trunk yet. The boughs are the old pines' (`shag`).
 */
function sapling(m: Maker, roll: Roll, far: boolean): void {
  const tall = 3, turns = roll() * 6, up = (y: number): V3 => [0.05 * y, y, 0.03 * y], tiers = far ? 4 : 6;
  limb(m, far ? [up(-0.3), up(tall)] : [up(-0.3), up(tall * 0.5), up(tall)], far ? [0.06, 0] : [0.06, 0.04, 0], far ? 3 : 4, 'pineBark', () => [0.9, 0.86, 0.84], (u) => 0.3 * u);
  for (let i = 0; i < tiers; i++) {
    const t = i / (tiers - 1), y = mix(0.45, tall - 0.5, t ** 0.9), n = far ? 3 : t < 0.5 ? 4 : 3, own = mix(1.3, 0.42, t ** 0.85) * (far ? 1.1 : 1);
    for (let j = 0; j < n; j++) shag(m, roll, up(y), turns + i * 2.4 + 2 * PI * (j + (roll() - 0.5) * 0.5) / n, own * (0.85 + 0.3 * roll()), { rise: mix(0.05, 0.45, t), droop: mix(0.5, 0.3, t), lit: mix(0.62, 0.96, t), sway: 0.1 + 0.3 * t, out: own * 0.42, down: own * 0.6 }, far);
  }
  if (!far) for (let k = 0; k < 2; k++) {
    const b = turns + k * 3, to = unit([cos(b) * 0.25, 1, sin(b) * 0.25]);
    sprig(m, up(tall - 0.3), times(to, 0.6), 0.3, unit(cross(to, [cos(b + 1.6), 0.2, sin(b + 1.6)])), 0.6, 'pineNeedles', SHOOT(k), (_, __, v) => ({ n: [cos(b) * 0.4, 1, sin(b) * 0.4], c: times(between(DEEP, NEEDLE, 0.6 + 0.4 * v), 0.96), t: [0.4 + 0.4 * v, 0.6, 0, LEAF] }));
  }
}

// A young spire, a round bush, and a scruffy one of the heath, half of it bare twigs; and the young pine of the old wood.
function shrub(kind: number, far: boolean): Model {
  const m = maker(), roll = dice(60 + kind);
  if (kind === 0) { young(m, roll, [0, 0, 0], 2.3, far ? 5 : 8, far); return m.finish(); }
  if (kind === 3) { sapling(m, roll, far); return m.finish(); }
  const round = kind === 1, wide = round ? 1.1 : 1, high = round ? 1.6 : 1.1, n = far ? 3 : round ? 12 : 8, buds: Bud[] = [];
  for (let i = 0; i < n; i++) {
    // A dome of them: a ring low and outside, a ring over it, some on top.
    const t = far ? 0.5 : i / (n - 1), a = i * 2.4 + roll(), out = (far ? 0.4 : sqrt(1 - t * 0.9)) * (0.75 + 0.25 * roll()), r = (round ? 0.48 : 0.36) * (0.8 + 0.4 * roll()) * (far ? 1.15 : 1);
    buds.push({ at: [cos(a) * out * wide * 0.72, high * (far ? 0.48 : mix(0.28, 0.7, t ** 0.8) * (round ? 1 : 0.55 + 0.9 * roll())), sin(a) * out * wide * 0.72], r, of: 0, inner: false });
  }
  const crown = crownOf(buds, { skin: 'shrub', out: round ? [0.92, 0.98, 0.8] : [0.96, 0.9, 0.72], deep: DEEP, squat: round ? 1 : 0.8, hang: 0, long: [0.32, 0.5], thick: round ? 12 : 9, whole: true });
  // Its stems: bare twigs from the ground, and on the heath more of them than leaves.
  const stems = far ? (round ? 0 : 2) : round ? 3 : 7;
  for (let i = 0; i < stems; i++) {
    const a = i * 2.4 + roll() * 2, l = round ? 1.2 : 0.9 + 0.7 * roll(), lean = round ? 0.25 : 0.25 + 0.5 * roll(), d: V3 = [cos(a) * lean, 1, sin(a) * lean];
    sheet(m, flat([cos(a) * 0.08, -0.15, sin(a) * 0.08], times(unit(d), l + 0.15), [-sin(a + 0.6) * l * 0.42, 0, cos(a + 0.6) * l * 0.42]), 'twigs', WHOLE, (_, __, v) => ({ n: [d[0], 0.8, d[2]], c: round ? [0.8, 0.78, 0.74] : [0.95, 0.86, 0.8], t: [0.6 * v, 0, 0, 0.3] }));
  }
  for (const b of buds) bunch(m, roll, b.at, b.r * 0.85, crown, far, round ? 0.8 : 0.76);
  return m.finish();
}

// A fern: fronds out of one foot, the inner ones upright and the outer ones arching low. The first is all narrow
// fronds, the second bracken on its stalks, rusting, the third small and young.
function fern(kind: number): Model {
  const m = maker();
  fronds(m, dice(70 + kind), kind, [12, 9, 9][kind]!, [0, 0, 0], 1);
  return m.finish();
}
/** A fern's fronds, `n` of them out of `foot`. */
function fronds(m: Maker, roll: Roll, kind: number, n: number, foot: V3, size: number): void {
  for (let i = 0; i < n; i++) {
    const broad = kind === 1 ? i % 3 !== 2 : kind === 0 && i % 6 === 5, upright = i < 3, a = i * 2.4 + roll() * 0.7;
    const far = [1.05, 1.35, 0.7][kind]! * (upright ? 0.82 : 1) * (0.8 + 0.4 * roll()) * size, rise = upright ? 1.2 : broad ? 1.05 : 0.55 + 0.45 * roll(), droop = upright ? 0.45 : broad ? 1 : 0.6 + 0.4 * roll();
    const d: V3 = [cos(a), 0, sin(a)], side: V3 = [-sin(a) * far * (broad ? 0.27 : 0.24), 0, cos(a) * far * (broad ? 0.27 : 0.24)];
    let at: V3 = plus(foot, [d[0] * 0.05 * size, -0.06 * size, d[2] * 0.05 * size]);
    const rows = [0, 1, 2].map((j) => {
      if (j) { const tilt = rise - droop * (j - 1); at = plus(at, [d[0] * cos(tilt) * far / 2, sin(tilt) * far / 2, d[2] * cos(tilt) * far / 2]); }
      return [less(at, side), plus(at, side)];
    });
    sheet(m, rows, 'fern', broad ? [0.5, 0, 1, 1] : [0, 0, 0.5, 1], (_, __, v) => ({ n: [d[0] * (0.2 + 0.5 * v), 1, d[2] * (0.2 + 0.5 * v)], c: times(between([0.55, 0.66, 0.72], [1.1, 1.08, 0.92], v), upright ? 0.9 : 1), t: [v, broad ? 0.5 : 0.75, 0, LEAF] }));
  }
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
// meadow, the second taller and thinner, the third dry, with its seed. They spread from a narrow foot, and how far out on
// its card a blade stands goes along as its glow, which grass has none of: client/gloamland.ts draws the outer ones shorter.
function tuft(kind: number): Model {
  const m = maker(), roll = dice(90 + kind);
  for (let i = 0; i < 3; i++) {
    const dry = kind === 2 && i < 2, a = i * PI / 3 + roll() * 0.5, wide = [0.96, 0.82, 0.86][kind]! * (0.86 + 0.2 * roll()), high = dry ? 0.9 : [0.62, 0.86, 0.5][kind]! * (0.84 + 0.2 * roll());
    const d: V3 = [cos(a) * wide / 2, 0, sin(a) * wide / 2], out: V3 = [-sin(a), 0, cos(a)], lean = (i % 2 ? 1 : -1) * high * (0.2 + 0.16 * roll()), off = (roll() - 0.5) * 0.12, u = roll();
    sheet(m, [0, 0.5, 1].map((v) => { const mid = plus(times(out, off + lean * v * v), [0, -0.05 + (high + 0.05) * v, 0]); const by = times(d, 0.74 + 0.4 * v); return [less(mid, by), plus(mid, by)]; }), dry ? 'bladeDry' : 'blade', [u, EDGE, u + 1, 1 - EDGE],
      (_, w, v) => ({ n: plus(UP, times(out, 0.3 * Math.sign(lean) * v)), c: [1, 1, 1], t: [v, 0.8, 2 * w - 1, 0.5] }));
  }
  return m.finish();
}

// ---- The deep wood.

export type Part = readonly [number, number, number, number];
// The squares of `pineNeedles`: an upright spray, and a bough from its side, its twig along the upper edge.
/** How high the needle curtain's picture is, and how much of that is over its twig. */
const CURTAIN = 71, NOTCH = 64, OVER = (CURTAIN - 57) / (CURTAIN - 1);
const SHOOT = (n: number): Part => [(n * 32 + 1) / N, 97 / N, (n * 32 + 31) / N, 127 / N];
// The squares of `underwood`.
const BERRY = (n: number): Part => [(n * 64 + 1) / N, 1 / N, (n * 64 + 63) / N, 63 / N];
const STICKS: Part = [1 / N, 65 / N, 63 / N, 127 / N], CAP: Part = [64.5 / N, 64.5 / N, 95.5 / N, 95.5 / N], STEM: Part = [96.5 / N, 64.5 / N, 127.5 / N, 79.5 / N], GILLS: Part = [96.5 / N, 80.5 / N, 127.5 / N, 95.5 / N];
const SHELF: Part = [64.5 / N, 96.5 / N, 95.5 / N, 127.5 / N], SCALES: Part = [96.5 / N, 96.5 / N, 127.5 / N, 127.5 / N];
// What is laid over a pine's needles in the light, warmer than a spire's, and over its bark: dark and cool at its foot,
// warm where the bark is young, high up. Over dead wood.
const PINE_LIT: V3 = [0.98, 1.04, 0.88], BARK_LOW: V3 = [0.8, 0.78, 0.82], BARK_HIGH: V3 = [1.62, 1.1, 0.7], SILVER: V3 = [0.84, 0.82, 0.8], /** What died on a tree that lives: dark, in its shade. */ DEAD: V3 = [0.4, 0.36, 0.33];
// A skin's texels are 2 cm on a trunk: once around takes a trunk 0.4 m thick, a limb is a part of it.
export const GIRTH = 2.56;

/** A fan from `tip` to a row of points around it, wearing `part` from its v0 edge at the tip to its v1 edge at the row. */
export function fan(m: Maker, tip: V3, row: readonly V3[], skin: Skin, part: Part, shade: Shade): void {
  const s = shade(tip, 0.5, 0), a = m.corner(tip, s.n, s.c, (part[0] + part[2]) / 2, part[1], skin, s.t);
  const ids = row.map((p, i) => { const u = i / (row.length - 1), q = shade(p, u, 1); return m.corner(p, q.n, q.c, mix(part[0], part[2], u), part[3], skin, q.t); });
  for (let i = 0; i < row.length - 1; i++) m.face(a, ids[i]!, ids[i + 1]!);
}
/** A ring of `sides` points around `mid`, lying flat, its first given again at the end. */
export const hoop = (mid: V3, r: number, sides: number, turn = 0): V3[] => Array.from({ length: sides + 1 }, (_, j): V3 => [mid[0] + cos(turn + 2 * PI * j / sides) * r, mid[1], mid[2] + sin(turn + 2 * PI * j / sides) * r]);

/** A pine's bough: how it leaves (`rise`) and hangs (`droop`), how light it is and how it sways. Afar, where one stands for all of a limb's: how far its sides reach out and down. */
type Shag = { rise: number; droop: number; lit: number; sway: number; out?: number; down?: number; /** Only some trees of its kind carry it: which of those parts it is, from 0 (client/gloamlight.ts). */ some?: number };
/**
 * A bough of a pine, `long` from `root` toward `a`: a shaggy mass that hangs. Two curtains of needles leave its twig to
 * either side and down, like a steep roof, the one wider than the other; a long bough forks halfway, so from below it
 * is no feather, and across the fork hangs one more curtain, so that it has a body from its end too. All of them are
 * lit as the one mass they are, by which way the bough leaves the tree, and ask for the sun's shadow a little outside
 * themselves (the glow below 0). Afar (`plain`) one roof alone, its sides alike.
 */
function shag(m: Maker, roll: Roll, root: V3, a: number, long: number, g: Shag, plain = false): void {
  const out = g.out ?? long * 0.34, down = g.down ?? long * 0.68;
  const feel = (u: number, v: number): Trait => [mix(g.sway, 1, (0.2 + 0.5 * u) * (1 - 0.5 * v)), 0.5, -0.45 - (g.some === undefined ? 0 : 10 + g.some), LEAF];
  // Dark at the twig and near the trunk, as its paint is; the needles' ends are in the light.
  const tint = (u: number, v: number) => times(between(DEEP, PINE_LIT, mix(1, 0.4, v > 1 - OVER ? 0.5 : v / (1 - OVER)) * mix(0.72, 1, u)), g.lit);
  // A stretch of it, from `q0` to `q1` of the bough's length: what is painted there, on a twig of its own.
  const stretch = (from: V3, a: number, far: number, rise: number, droop: number, q0: number, q1: number, ks: readonly number[]) => {
    const d: V3 = [cos(a), 0, sin(a)], s: V3 = [-sin(a), 0, cos(a)], ridge = (k: number): V3 => [from[0] + d[0] * far * k, from[1] + far * (rise * k - droop * k * k), from[2] + d[2] * far * k];
    for (const side of [-1, 1]) {
      const w = out * (plain ? 1 : 0.65 + 0.7 * roll()), deep = down * (plain ? 1 : 0.85 + 0.3 * roll());
      // A curtain goes on past the twig, up and over to the other side, as far as its needles stand there: the two cross.
      const hem = (k: number): V3 => { const q = mix(q0, q1, k); return [s[0] * side * w * (1 - 0.35 * q), -deep * (1 - 0.3 * q), s[2] * side * w * (1 - 0.35 * q)]; };
      // Afar it ends at the twig: what stands over that is too small to see there, and a fifth of the card.
      sheet(m, [ks.map((k) => plus(ridge(k), hem(k))), ks.map((k) => plain ? ridge(k) : less(ridge(k), times(hem(k), OVER / (1 - OVER))))], 'pineNeedles', [mix(1, 127, q0) / N, 1 / N, mix(1, 127, q1) / N, (plain ? 57 : CURTAIN) / N],
        (_, u, v) => { const q = mix(q0, q1, u), w = plain ? v * (1 - OVER) : v; return { n: [d[0] * (0.3 + 0.4 * q) + s[0] * side * 0.45, 0.62, d[2] * (0.3 + 0.4 * q) + s[2] * side * 0.45], c: tint(q, w), t: feel(q, w) }; });
    }
    return ridge;
  };
  const across = (at: V3, a: number, q: number) => {
    const d: V3 = [cos(a), 0, sin(a)], s: V3 = [-sin(a), 0, cos(a)], w = long * 0.3 * (1 - 0.3 * q), h = down * (1.05 - 0.25 * q), turned = roll() < 0.5, lean = 0.18 * h;
    sheet(m, flat(plus(at, [d[0] * lean, -h, d[2] * lean]), times([-d[0] * lean, h, -d[2] * lean], 1 / (1 - OVER)), times(s, w)), 'pineNeedles', [(turned ? NOTCH : 2) / N, 1 / N, (turned ? 2 : NOTCH) / N, CURTAIN / N], (_, u, v) => ({ n: [d[0] * (0.3 + 0.4 * q) + s[0] * (u - 0.5) * 0.6, 0.62, d[2] * (0.3 + 0.4 * q) + s[2] * (u - 0.5) * 0.6], c: times(tint(q, v), 0.94), t: feel(q, v) }));
  };
  if (plain || long <= 1.5) {
    const ridge = stretch(root, a, long, g.rise, g.droop, 0, 1, plain ? [0, 1] : [0, 0.5, 1]);
    if (!plain) across(ridge(0.5), a, 0.5);
    return;
  }
  const fork = 0.46 + 0.14 * roll(), at = stretch(root, a, long * fork, g.rise, g.droop * fork, 0, fork, [0, 1])(1);
  // The two ends begin inside the first stretch, where their own ruled beginnings are not seen.
  for (const side of [-1, 1]) stretch(less(at, [cos(a) * long * 0.1, 0, sin(a) * long * 0.1]), a + side * (0.28 + 0.3 * roll()), long * (1 - fork) * (0.85 + 0.3 * roll()), g.rise - 2 * g.droop * fork, g.droop * (1 - fork), fork, 1, [0, 1]);
  // A low bough is so large that this curtain would be a square bib before the trunk, from where the bough points at one.
  if (g.some === undefined) across(at, a, fork);
}

// A pine: a trunk bare to well over one's head, with the stubs of the boughs it shed and a dead one or two, its bark
// dark and cracked below and warm above; in its upper half limbs that sag below and rise above, their boughs of
// needles hanging from them in tiers, with sky between. The first stands straight and tall, the second has one
// lazy bend, the third is old: thick, forked high, the one leader dead and bare.
function pine(kind: number, far: boolean): Model {
  const m = maker(), roll = dice(100 + kind), old = kind === 2;
  const tall = [21, 17.5, 18.5][kind]!, foot = [0.42, 0.36, 0.5][kind]!, bare = [9, 7, 6.5][kind]!, fork = old ? 10.4 : tall + 1;
  const lean = [0.5, 0.3, 0][kind]!, drift = [0, 1.5, 0.3][kind]!;
  const axis = (y: number): V3 => {
    const k = max(0, y) / tall, over = max(0, y - fork) / (tall - fork);
    return [lean * k + drift * smooth(0.2, 0.62, k) + (old ? 1.9 * over ** 0.8 : 0), y, 0.3 * lean * k - 0.4 * drift * smooth(0.3, 0.7, k) + (old ? 0.5 * over : 0)];
  };
  const thick = (y: number) => foot * (y < 0.9 ? mix(1.7, 1, smooth(-0.6, 0.9, y)) : mix(1, 0.22, (y / tall) ** 1.5)) * (y > fork ? 0.74 : 1);
  const bark = (y: number): V3 => between(BARK_LOW, BARK_HIGH, smooth(0.3, 0.6, y / tall)), sway = (y: number) => 0.2 * (y / tall) ** 2;
  const stem = (heights: readonly number[], sides: number) => limb(m, heights.map(axis), heights.map(thick), sides, 'pineBark', (u) => bark(heights[round(u * (heights.length - 1))]!), (u) => sway(heights[round(u * (heights.length - 1))]!), 1, GIRTH);
  const top = min(tall, fork);
  stem(far ? [-0.6, bare * 0.6, mix(bare, top, 0.5), top] : [-0.6, 0.05, 0.9, 3, bare * 0.72, bare, mix(bare, top, 0.3), mix(bare, top, 0.6), mix(bare, top, 0.85), top], far ? 3 : 8);
  if (old) stem(far ? [fork - 0.5, tall] : [fork - 0.5, mix(fork, tall, 0.3), mix(fork, tall, 0.65), tall], far ? 3 : 6);
  const dead = (u: number): V3 => times(DEAD, mix(0.78, 1, u)), twigs = (at: V3, to: V3, wide: V3, hold: number) => sprig(m, at, to, long(wide), unit(cross(wide, to)), 0.6, 'twigs', WHOLE, () => ({ n: [to[0], 0.7, to[2]], c: [0.34, 0.31, 0.29], t: [hold, 0, 0, 0.3] }));
  // On the bare trunk: stubs, snapped to a point, and thin dead boughs that still hold their twigs, dark against the
  // light between the trunks.
  if (!far) for (let i = 0, n = [5, 4, 6][kind]!; i < n; i++) {
    const y = mix(2.3, bare - 0.5, (i + roll()) / n), a = roll() * 2 * PI, o: V3 = [cos(a), 0, sin(a)], at = plus(axis(y), times(o, thick(y) * 0.6));
    if (i % 2 === 1) {
      const l = 1.7 + 1.3 * roll(), mid = plus(at, [o[0] * l * 0.5, 0.06 * l, o[2] * l * 0.5]), end = plus(at, [o[0] * l, -0.22 * l, o[2] * l]);
      limb(m, [at, mid, end], [0.05, 0.034, 0.014], 3, 'deadwood', dead, () => sway(y), 0.12, GIRTH);
      // Their twigs hang, on a card folded along its stem: one that lay flat, or was seen from its edge, would be a
      // pale line at the height of one's eyes.
      twigs(mid, times(unit(less(end, mid)), l * 0.62), [-o[2] * l * 0.12, -l * 0.24, o[0] * l * 0.12], sway(y));
      twigs(plus(at, times(o, l * 0.2)), [o[0] * l * 0.3 - o[2] * l * 0.2, -0.3 * l, o[2] * l * 0.3 + o[0] * l * 0.2], [o[0] * l * 0.2 + o[2] * l * 0.1, 0.1 * l, o[2] * l * 0.2 - o[0] * l * 0.1], sway(y));
    } else {
      const l = 0.22 + 0.5 * roll();
      limb(m, [at, plus(at, [o[0] * (l + thick(y) * 0.4), l * 0.35, o[2] * (l + thick(y) * 0.4)])], [0.07, 0], 4, 'deadwood', dead, () => sway(y), 0.16, GIRTH);
    }
  }
  // Low on the trunk, three large boughs: torn fans that hang so low that one walks under them. Every pine's model has
  // them and the look shows them on some trees only, rather on those by a way; what all trees keep is the bare limb
  // each hangs from.
  for (let i = 0; i < 3; i++) {
    const plan = dice(200 + kind * 5 + i), y = 4.2 + 0.8 * i + 0.5 * plan(), a = plan() * 2 * PI + i * 2.2, long = 3.2 + 1.1 * plan(), o: V3 = [cos(a), 0, sin(a)], root = plus(axis(y), times(o, thick(y) * 0.4));
    const g: Shag = { rise: 0.12, droop: 0.5, lit: 0.8, sway: sway(y) + 0.2, out: long * 0.28, down: long * 0.36, some: i }, on = (q: number): V3 => [root[0] + o[0] * long * q, root[1] + long * (g.rise * q - g.droop * q * q), root[2] + o[2] * long * q];
    if (!far) limb(m, [root, on(0.15), on(0.3)], [0.06, 0.045, 0.02], 3, 'pineBark', () => times(bark(y), 0.7), () => sway(y), 0.16, GIRTH);
    shag(m, roll, plus(root, [0, 0.03, 0]), a, long, g, far);
  }
  // The crown: boughs in tiers up the trunk's upper half, each tier turned against the one below it, a bough missing
  // here and there. Low in the crown a bough hangs from the end of a bare limb and more from the limb's sides, so the
  // crown is wider below than above; high up they leave the trunk itself, and under every tier one hangs from the trunk
  // in the tier's shade, so it is dense there. Afar a limb and all it carries are one bough, as long and as low as
  // they reach.
  const tiers = [10, 8, 9][kind]!, turns = dice(190 + kind)() * 6, wide = [1, 0.88, 1.08][kind]!;
  const shoots = (at: V3, n: number, lit: number, hold: number) => {
    // Young growth stands on a bough, pale at its ends.
    for (let k = 0; k < n; k++) {
      const b = roll() * 6, l = 0.75 + 0.4 * roll(), to = unit([cos(b) * 0.4, 1, sin(b) * 0.4]);
      sprig(m, plus(at, [cos(b) * 0.25, -0.1, sin(b) * 0.25]), times(to, l), l * 0.5, unit(cross(to, [cos(b + 1.6), 0.2, sin(b + 1.6)])), (0.5 + 0.4 * roll()) * (roll() < 0.5 ? 1 : -1), 'pineNeedles', SHOOT(floor(roll() * 4)),
        (_, __, v) => ({ n: [cos(b) * 0.4, 1, sin(b) * 0.4], c: times(between(DEEP, NEEDLE, 0.6 + 0.4 * v), lit * 0.96), t: [mix(hold, 1, 0.3 + 0.5 * v), 0.6, 0, LEAF] }));
    }
  };
  for (let j = 0; j < tiers; j++) {
    // What near and far must agree on comes from dice of the tier's own.
    const plan = dice(140 + kind * 20 + j), t = (j + 0.5 * plan()) / tiers, level = mix(bare, tall - 1.6, t ** 0.9), n = round(mix(4.7, 3, t)), turn = turns + j * 2.1;
    for (let i = 0; i < n; i++) {
      const a = turn + 2 * PI * (i + 0.6 * (plan() - 0.5)) / n, gone = plan() < 0.18, reach = mix(4.5, 1.45, t ** 0.75) * wide * (0.72 + 0.4 * plan()), y = level + (plan() - 0.5) * 0.6, slope = mix(-0.02, 0.42, t) + (plan() - 0.5) * 0.14;
      if (gone && j) continue;
      const o: V3 = [cos(a), 0, sin(a)], from = axis(y), root = plus(from, times(o, thick(y) * 0.5)), own = min(2.2, max(1.2, reach * 0.62)), arm = reach - own * 0.85 < 0.4 ? 0 : reach - own * 0.85, sag = 0.22;
      const on = (q: number): V3 => [root[0] + o[0] * arm * q, root[1] + arm * (slope * q - sag * q * q), root[2] + o[2] * arm * q];
      const lit = mix(0.62, 0.92, t), hold = sway(y) + 0.25, droop = mix(0.6, 0.42, t), tip = arm ? slope - 2 * sag + 0.12 : slope * 0.5 + 0.1;
      if (far) {
        const long = arm + own, end = arm * (slope - sag) + own * (tip - droop);
        shag(m, roll, plus(root, [0, 0.1, 0]), a, long, { rise: end / long, droop: 0, lit: lit * 0.92, sway: hold, out: own * (arm > 0.9 ? 0.62 : 0.4), down: own * 0.68 }, true);
        continue;
      }
      if (arm) {
        const r = min(thick(y) * 0.5, 0.05 + 0.025 * arm);
        limb(m, [from, on(0.5), on(1)], [r, r * 0.72, r * 0.4], 3, 'pineBark', () => times(bark(y), 0.86), (u) => mix(sway(y), hold, u), min(1, r * 2 * PI / GIRTH), GIRTH);
      }
      shag(m, roll, plus(on(1), [0, 0.04, 0]), a + (roll() - 0.5) * 0.3, own * (0.9 + 0.2 * roll()), { rise: tip, droop, lit, sway: hold });
      for (let k = 0, sides = arm > 1.7 ? 2 : arm > 0.9 ? 1 : 0; k < sides; k++) {
        const q = (k + 0.45 + 0.3 * roll()) / (sides + 0.2), side = (i + k) % 2 ? 1 : -1;
        shag(m, roll, plus(on(q), [0, 0.04, 0]), a + side * (0.95 + 0.4 * roll()), max(1.2, own * (0.72 + 0.2 * roll())), { rise: 0.1, droop: droop + 0.1 * roll(), lit: lit * 0.84, sway: hold });
      }
      if (roll() < 0.4) shoots(plus(on(1), [0, 0.1, 0]), 1, lit, hold);
    }
    if (far) continue;
    const y = level - 0.55;
    shag(m, roll, plus(axis(y), [0, 0.1, 0]), turn + 1 + roll(), mix(1.7, 1.2, t), { rise: 0.1, droop: 0.62, lit: mix(0.56, 0.74, t), sway: sway(y) + 0.15 });
  }
  // Its top is a point: short boughs that hang from under the leader, and the leader's shoots.
  for (let i = 0, n = far ? 2 : 4; i < n; i++) shag(m, roll, axis(tall - 0.55), turns + 2 * PI * (i + 0.3 * roll()) / n, (1 + 0.2 * roll()) * (far ? 1.15 : 1), { rise: 0, droop: 0.7, lit: 0.94, sway: sway(tall) + 0.2 }, far);
  if (!far) shoots(axis(tall), 2, 0.96, sway(tall) + 0.2);
  if (!old) return m.finish();
  // The old one's other leader: dead, its bark gone, its top snapped, a few limbs left on it with their twigs.
  const up = (q: number): V3 => plus(axis(fork - 0.4), [-2 * q ** 0.9, 6.4 * q, -0.6 * q]), girth = (q: number) => mix(0.3, 0.1, q);
  const qs = far ? [0, 1] : [0, 0.3, 0.62, 0.9, 1];
  limb(m, qs.map(up), qs.map((q) => q === 1 ? 0 : girth(q)), far ? 3 : 6, 'deadwood', dead, (u) => sway(fork + 5 * u), 1, GIRTH);
  for (let i = 0; i < (far ? 3 : 5); i++) {
    const q = 0.2 + (far ? 0.27 : 0.16) * i + 0.06 * roll(), a = PI + (roll() - 0.5) * 2.6, o: V3 = [cos(a), 0, sin(a)], l = (3 - 1.7 * q) * (0.7 + 0.5 * roll()), at = up(q), mid = plus(at, [o[0] * l * 0.55, l * 0.12, o[2] * l * 0.55]), end = plus(at, [o[0] * l, l * (0.05 + 0.3 * roll()), o[2] * l]);
    limb(m, far ? [at, end] : [at, mid, end], far ? [0.07, 0] : [0.075, 0.05, 0.02], 3, 'deadwood', dead, () => sway(fork + 5 * q), 0.16, GIRTH);
    if (!far) twigs(mid, times(unit(less(end, at)), l * 0.7), [-o[2] * l * 0.14, -l * 0.26, o[0] * l * 0.14], sway(fork + 5 * q));
  }
  return m.finish();
}

// What stands in drifts in the shade under the pines: a patch of the berry bush, a handful of toadstools whose caps
// glow faintly at night, and dead sticks and cones as they fell, a few blades of grass through them.
function under(kind: number): Model {
  const m = maker(), roll = dice(110 + kind);
  if (kind === 0) {
    // Sprigs on cards: a few nearly upright in the middle, a ring around them that leans out, and a wider one that
    // leans more: a low carpet, wider than a man is tall.
    for (let i = 0; i < 28; i++) {
      const ring = i < 6 ? 0 : i < 15 ? 1 : 2, a = i * 2.4 + roll(), out = [0.04 + 0.14 * roll(), 0.3 + 0.16 * roll(), 0.56 + 0.26 * roll()][ring]!, high = [0.48, 0.4 + 0.08 * roll(), 0.3 + 0.1 * roll()][ring]!, face = a + PI / 2 + (roll() - 0.5) * 1.1;
      const o: V3 = [cos(a), 0, sin(a)], lean = [0.2, 0.34, 0.55][ring]!;
      sheet(m, flat([o[0] * out, -0.03, o[2] * out], [o[0] * high * lean, high, o[2] * high * lean], [cos(face) * high * 0.55, 0, sin(face) * high * 0.55]), 'underwood', i % 3 ? BERRY(i % 2) : turned(BERRY(i % 2)),
        (_, __, v) => ({ n: [o[0] * 0.4, 1, o[2] * 0.4], c: times([1, 1, 1], 0.7 + 0.36 * v), t: [0.6 * v, 0.7, 0, LEAF] }));
    }
    return m.finish();
  }
  if (kind === 1) {
    // A toadstool: a stem, a pointed cap that droops at its rim, and the gills under it. The small ones have none.
    const stool = (at: V3, high: number, wide: number, tilt: V3, sides: number, gills: boolean) => {
      const tip = plus(at, [tilt[0] * high, high, tilt[2] * high]), neck = plus(at, [tilt[0] * high * 0.66, high * 0.66, tilt[2] * high * 0.66]), turn = roll() * 6;
      const rim = hoop(plus(at, [tilt[0] * high * 0.64, high * 0.64, tilt[2] * high * 0.64]), wide, sides, turn).map((p, j): V3 => [p[0], p[1] + wide * 0.16 * sin(j * 2.1 + turn), p[2]]);
      const spoke = (mid: V3) => (p: V3): V3 => [p[0] - mid[0], 0, p[2] - mid[2]];
      sheet(m, [hoop(plus(at, [0, -0.04, 0]), wide * 0.3, 3, turn), hoop(neck, wide * 0.2, 3, turn)], 'underwood', STEM, (p, _, v) => ({ n: spoke(v ? neck : at)(p), c: [1, 1, 1], t: [0.1 * v, 0.3, 0.06, 0.3] }));
      fan(m, tip, rim, 'underwood', [CAP[0], CAP[3], CAP[2], CAP[1]], (p, _, v) => ({ n: v ? plus(unit(spoke(tip)(p)), [0, 0.7, 0]) : UP, c: [1, 1, 1], t: [0.12, 0.45, 0.25, 0.5] }));
      if (gills) fan(m, neck, [...rim].reverse(), 'underwood', GILLS, (p, _, v) => ({ n: v ? plus(unit(spoke(tip)(p)), [0, -1.4, 0]) : [0, -1, 0], c: [0.9, 0.9, 0.9], t: [0.12, 0.5, 0.1, 0.3] }));
    };
    stool([0, 0, 0], 0.34, 0.135, [0.1, 0, 0.05], 5, true);
    stool([0.2, 0, 0.1], 0.25, 0.115, [0.22, 0, 0.1], 5, true);
    stool([-0.19, 0, 0.14], 0.2, 0.095, [-0.3, 0, 0.12], 4, true);
    stool([-0.05, 0, -0.23], 0.16, 0.075, [0.05, 0, -0.25], 4, false);
    // One has only just come up.
    fan(m, [0.24, 0.075, -0.12], hoop([0.24, 0.005, -0.12], 0.05, 3), 'underwood', [CAP[0], CAP[3], CAP[2], CAP[1]], (p, _, v) => ({ n: v ? [p[0] - 0.24, 0.03, p[2] + 0.12] : UP, c: [1, 1, 1], t: [0, 0.45, 0.25, 0.5] }));
    return m.finish();
  }
  // What fell: needles and twigs lying on the ground, two cards of them, the one a little over the other.
  const lying: Shade = () => ({ n: UP, c: [1, 1, 1], t: [0, 0.1, 0, 0.3] });
  sheet(m, flat([-0.75, 0.03, 0.05], [1.5, 0.03, -0.1], [0.05, 0, 0.75]), 'underwood', STICKS, lying);
  sheet(m, flat([0.6, 0.06, -0.65], [-0.6, -0.02, 0.75], [0.44, 0, 0.36]), 'underwood', turned(STICKS), lying);
  // A branch that broke in falling and lies propped on its own fork, two sticks by it; two cones; a few blades of grass.
  const grey = (): V3 => [0.86, 0.82, 0.76], still = () => 0;
  limb(m, [[-0.75, 0.04, 0.3], [0, 0.2, 0.05], [0.7, 0.06, -0.3]], [0.036, 0.03, 0.02], 3, 'deadwood', grey, still, 0.12, GIRTH);
  limb(m, [[0, 0.2, 0.05], [0.3, 0.02, 0.5]], [0.024, 0], 3, 'deadwood', grey, still, 0.12, GIRTH);
  limb(m, [[0.15, 0.035, 0.7], [0.5, 0.05, -0.55]], [0.026, 0.018], 3, 'deadwood', grey, still, 0.12, GIRTH);
  limb(m, [[-0.55, 0.03, -0.5], [0.1, 0.045, -0.2]], [0.022, 0.015], 3, 'deadwood', grey, still, 0.12, GIRTH);
  for (const [x, z, a, l] of [[-0.25, 0.1, 0.6, 0.17], [0.4, 0.3, 2.3, 0.14]] as const) {
    const d: V3 = [cos(a) * l / 2, 0, sin(a) * l / 2], mid: V3 = [x, l * 0.26, z], ring = [0, 1, 2, 3, 0].map((j): V3 => plus(plus(mid, times(d, -0.2)), [-d[2] / l * l * 0.52 * cos(j * PI / 2), l * 0.26 * sin(j * PI / 2), d[0] / l * l * 0.52 * cos(j * PI / 2)]));
    const shade: Shade = (p) => ({ n: less(p, mid), c: [1, 0.96, 0.9], t: [0, 0, 0, 0.3] });
    fan(m, less(mid, d), ring, 'underwood', SCALES, shade);
    fan(m, plus(mid, d), [...ring].reverse(), 'underwood', [SCALES[0], SCALES[3], SCALES[2], SCALES[1]], shade);
  }
  for (let i = 0; i < 2; i++) {
    const a = 1 + i * 2.2, u = roll(), side: V3 = [cos(a) * 0.17, 0, sin(a) * 0.17];
    sheet(m, flat([0.25 - i * 0.5, -0.03, 0.2 - i * 0.3], [0.04, 0.36 + 0.1 * i, 0.03], side), 'blade', [u, EDGE, u + 0.4, 1 - EDGE], (_, __, v) => ({ n: UP, c: [0.34, 0.6, 0.24], t: [v, 0.8, 0, 0.5] }));
  }
  return m.finish();
}

/**
 * Moss on a trunk: a fleece over `path`, where the trunk is `wide[i]` thick, on the side that looks toward `face`,
 * `half(i)` around it to either side. It lies in cushions, `deep` at most, and its edges are ragged.
 */
function fleece(m: Maker, path: readonly V3[], wide: readonly number[], face: V3, half: (i: number) => number, deep: number, row: number): void {
  const cols = 4, last = path.length - 1;
  let far = 0;
  const vs: number[] = [], rows = path.map((p, i) => {
    const along = unit(less(path[min(last, i + 1)]!, path[max(0, i - 1)]!)), c0 = unit(less(face, times(along, inner(face, along)))), c1 = cross(along, c0);
    if (i) far += long(less(p, path[i - 1]!));
    vs.push(far);
    return Array.from({ length: cols + 1 }, (_, j): V3 => {
      const edge = j === 0 || j === cols || i === 0 || i === last, a = (j / cols - 0.5) * 2 * half(i) * (j === 0 || j === cols ? 0.78 + 0.44 * hash(i, j, row) : 1);
      return plus(p, times(plus(times(c0, cos(a)), times(c1, sin(a))), wide[i]! + (edge ? 0.006 : deep * (0.45 + 0.55 * hash(i, j, row + 1)))));
    });
  });
  const girth = 2 * half(round(last / 2)) * wide[round(last / 2)]!;
  sheet(m, rows, 'moss', [0, 0, max(0.25, girth / 1.6), far / 1.6], (p, u, v) => {
    const i = round(v * last), edge = u === 0 || u === 1 || i === 0 || i === last;
    return { n: less(p, path[i]!), c: edge ? [0.44, 0.5, 0.36] : times([0.74, 0.78, 0.62], 0.8 + 0.4 * hash(round(u * 4), i, row)), t: [0, 0.3, 0, 0.5] };
  });
}
/** A bracket fungus on a trunk at `at`: a shelf that stands `deep` out of it toward `out`, `wide` to each side. */
function bracket(m: Maker, at: V3, out: V3, wide: number, deep: number): void {
  const s: V3 = [-out[2], 0, out[0]], rim = [-1, -0.72, 0, 0.72, 1].map((k): V3 => plus(plus(at, times(s, k * wide)), plus(times(out, deep * (1 - k * k) ** 0.6), [0, -0.02 - 0.03 * abs(k), 0])));
  fan(m, plus(at, [0, 0.05, 0]), rim, 'underwood', SHELF, (_, __, v) => ({ n: plus(UP, times(out, 0.5 * v)), c: [1, 1, 1], t: [0, 0.1, 0, 0.5] }));
  fan(m, plus(at, [0, -0.05, 0]), [...rim].reverse(), 'underwood', GILLS, () => ({ n: [out[0] * 0.5, -1, out[2] * 0.5], c: [0.86, 0.82, 0.7], t: [0, 0.1, 0, 0.3] }));
}

// The dead giants of the wood. The first fell long ago and lies along x, its foot at -x: the plate of its roots stands
// up there with the earth still in it, moss lies all along its top, ferns and a young spire grow out of it, and where
// it broke its end is all splinters. The second still stands: a trunk without a top, hollow, its bark gone above a
// man's reach, moss up one side and brackets up the other, the piece that broke off lying at its foot.
function giant(kind: number): Model {
  const m = maker(), roll = dice(120 + kind);
  if (kind === 0) {
    const x0 = -4.6, x1 = 5.4, thick = (x: number) => mix(0.5, 0.36, (x - x0) / (x1 - x0)) * (x < -4 ? mix(1, 1.3, (-4 - x) / 0.6) : 1);
    // It lies on its roots and on the stubs of its limbs, not in the grass: one sees under it at its foot.
    const at = (x: number): V3 => [x, mix(1.12, 0.52, smooth(x0, 3.2, x)) + 0.04 * sin(x * 1.1), 0.14 * sin(x * 0.45 + 1)];
    const xs = [x0, -4, -2.8, -1.2, 0.4, 2, 3.5];
    limb(m, xs.map(at), xs.map(thick), 10, 'pineBark', () => [0.7, 0.68, 0.7], () => 0, 1, GIRTH, undefined, true);
    // Its far end has lost its bark, and ends in splinters around a hollow.
    const bare = [3.3, 4.4, x1], lean = (x: number) => thick(x) * 0.93, end = at(x1), sides = 10;
    limb(m, bare.map(at), bare.map(lean), sides, 'deadwood', () => times(SILVER, 0.9), () => 0, 1, GIRTH, undefined, true);
    const ring = Array.from({ length: sides + 1 }, (_, j): V3 => [x1, end[1] + cos(2 * PI * j / sides) * lean(x1), end[2] + sin(2 * PI * j / sides) * lean(x1)]);
    for (let j = 0; j < sides; j++) {
      const a = 2 * PI * (j + 0.5) / sides, far = 0.15 + 0.5 * roll() + 0.5 * max(0, cos(a)) ** 2;
      fan(m, [x1 + far, end[1] + cos(a) * lean(x1) * 0.86, end[2] + sin(a) * lean(x1) * 0.86], [ring[j]!, ring[j + 1]!], 'deadwood', [j / sides, (2.1 + far) / GIRTH, (j + 1) / sides, 2.1 / GIRTH], (p, _, v) => ({ n: [0.3, p[1] - end[1], p[2] - end[2]], c: v ? times(SILVER, 0.9) : [1.25, 1.05, 0.8], t: [0, 0, 0, 0.3] }));
    }
    fan(m, at(x1 - 0.9), ring, 'deadwood', [0, 0, 1, 0.4], () => ({ n: [1, 0.3, 0], c: [0.26, 0.2, 0.17], t: [0, 0, 0, 0.2] }));
    // The plate of its roots: earth toward -x, where it was torn out of the ground, and on its other side the floor of
    // the wood, stood on end. Its rim is as ragged as the roots that hold it.
    const mid: V3 = [x0 - 0.3, 1.12, 0], sidesP = 12, reach = Array.from({ length: sidesP }, (_, j) => 1.3 * (0.6 + 0.66 * hash(j, 1, 761)) + 0.25 * max(0, cos(2 * PI * j / sidesP)));
    const loop = (x: number, part: number, wobble: number): V3[] => Array.from({ length: sidesP + 1 }, (_, j): V3 => { const k = j % sidesP, a = 2 * PI * k / sidesP, r = reach[k]! * part; return [mid[0] + x + wobble * (hash(k, 2, 762 + round(part * 10)) - 0.5), mid[1] + cos(a) * r, mid[2] + sin(a) * r]; });
    const out = (p: V3, x: number): V3 => [x, (p[1] - mid[1]) * 0.6, (p[2] - mid[2]) * 0.6];
    const clod = (p: V3, k: number) => hash(round(p[1] * 9), round(p[2] * 9), 765 + k);
    const earth: Shade = (p) => ({ n: [-1, (p[1] - mid[1]) * 0.25 + clod(p, 0) - 0.5, (p[2] - mid[2]) * 0.25 + clod(p, 1) - 0.5], c: times([0.5, 0.43, 0.4], mix(0.6, 1, smooth(0, 1.8, p[1])) * (0.75 + 0.5 * clod(p, 2))), t: [0, 0, 0, 0.3] });
    fan(m, plus(mid, [-0.52, 0.1, 0]), loop(-0.42, 0.4, 0.2), 'soil', [0, 0, 2, 0.4], earth);
    sheet(m, [loop(-0.42, 0.4, 0.2), loop(-0.3, 0.76, 0.3), loop(-0.04, 1, 0.2)], 'soil', [0, 0.4, 2, 1.3], earth);
    sheet(m, [loop(-0.04, 1, 0.2), loop(0.3, 0.8, 0.16)], 'moss', [0, 0, 3, 0.3], (p) => ({ n: out(p, 0.4), c: times([0.8, 0.8, 0.62], mix(0.55, 1, smooth(0, 1.6, p[1]))), t: [0, 0.2, 0, 0.4] }));
    sheet(m, [loop(0.3, 0.8, 0.16), loop(0.62, 0.5, 0)], 'litter', [0, 0, 3, 0.4], (p) => ({ n: out(p, 1), c: times([1, 0.96, 0.86], mix(0.6, 1, smooth(0, 1.6, p[1]))), t: [0, 0, 0, 0.3] }));
    // Its roots run over the earth like the spokes of a wheel and stand out past its rim, torn off, the wood pale where
    // it broke; thin ones stand out of it between them, and fine ones hang.
    for (let j = 0; j < sidesP; j++) {
      const a = 2 * PI * j / sidesP, up = cos(a), o: V3 = [0, up, sin(a)], t: V3 = [0, -sin(a), up], r = reach[j]!, bend = (roll() - 0.5) * 0.9, past = 0.25 + 0.75 * roll();
      if (up < -0.6) continue;
      const pale = (u: number): V3 => times([1.0, 0.8, 0.6], mix(0.5, 1, u));
      const on = (far: number, x: number, turn: number): V3 => plus(mid, plus([x, 0, 0], plus(times(o, far), times(t, turn))));
      limb(m, [on(r * 0.2, -0.5, 0), on(r * 0.72, -0.34, bend * 0.4), on(r + past * 0.5, -0.22 + (roll() - 0.5) * 0.3, bend * 0.7), on(r + past, -0.3 + (roll() - 0.5) * 0.8, bend * 1.15 - 0.2 * past * t[1])], [0.17, 0.13, 0.085, 0.035], 4, 'deadwood', pale, () => 0, 0.25, GIRTH);
      if (j % 2) {
        const from = on(r * (0.3 + 0.4 * roll()), -0.36, (roll() - 0.5) * 0.5), l = 0.5 + 0.6 * roll();
        limb(m, [from, plus(from, [-l * 0.8, l * (0.25 * up - 0.35), l * (0.3 * o[2] + roll() - 0.5)])], [0.045, 0.012], 3, 'deadwood', pale, () => 0, 0.1, GIRTH);
      } else sheet(m, flat(on(r * 0.9, -0.3, bend * 0.5), [-0.25, -0.7, (roll() - 0.5) * 0.4], [0.1, 0, 0.28]), 'twigs', WHOLE, () => ({ n: [-1, 0.3, 0], c: [0.7, 0.6, 0.5], t: [0, 0, 0, 0.2] }));
    }
    // Moss along its top; on it ferns and a young spire. Stubs of its limbs, one of them long, two it lies on; brackets
    // on its side.
    for (const [k, ms] of [[-4.2, -3.5, -2.7, -1.9, -1.2, -0.6], [-0.1, 0.5, 1.2, 1.9, 2.4], [2.9, 3.5, 4.1, 4.5]].entries())
      fleece(m, ms.map(at), ms.map((x) => (x > 3.4 ? lean(x) : thick(x)) + 0.012), [0, 1, [0.25, -0.3, 0.15][k]!], (i) => (i === 0 || i === ms.length - 1 ? 0.35 : [1.15, 0.85, 0.6][k]! * (0.7 + 0.6 * hash(i, 3, 763 + k))), 0.09, 764 + k * 5);
    const crest = (x: number, a = 0): V3 => plus(at(x), [0, cos(a) * (thick(x) + 0.03), sin(a) * (thick(x) + 0.03)]);
    fronds(m, roll, 2, 6, crest(-2.7, 0.3), 0.9); fronds(m, roll, 0, 5, crest(0.2, -0.35), 0.62); fronds(m, roll, 2, 6, crest(2.1, 0.2), 0.8);
    young(m, roll, plus(crest(-1.3, -0.1), [0, 0.1, 0]), 1.5, 6, false);
    for (const [x, a, l] of [[-0.6, 0.9, 0.5], [1.3, -0.5, 1.9], [2.7, 1.2, 0.4], [-3.1, -1.25, 0.6], [0.6, 2.75, 0.45], [-1.7, -2.6, 0.75]] as const) {
      const o: V3 = [0.12, cos(a), sin(a)], from = plus(at(x), times(o, thick(x) * 0.7));
      limb(m, l > 1 ? [from, plus(from, times(o, thick(x) * 0.3 + l * 0.5)), plus(from, [o[0] * l + 0.3, o[1] * l, o[2] * l + 0.2])] : [from, plus(from, times(o, thick(x) * 0.3 + l))], l > 1 ? [0.1, 0.07, 0.04] : [0.09, 0.06], 4, 'deadwood', (u) => times(SILVER, mix(0.75, 1, u)), () => 0, 0.2, GIRTH);
    }
    for (const [x, a, w] of [[2.5, 1.9, 0.22], [2.95, 2.1, 0.16], [2.2, 2.3, 0.13], [-3.6, -1.9, 0.2]] as const) bracket(m, plus(at(x), [0, cos(a) * thick(x), sin(a) * thick(x)]), [0, 0, Math.sign(sin(a))], w, w * 0.9);
    return m.finish();
  }
  // The snag.
  const sides = 9, tall = 4.5, axis = (y: number): V3 => [0.25 * (y / 5.6) ** 2 + 0.05 * sin(y * 1.3), y, -0.12 * (y / 5.6)], thick = (y: number) => y < 0.9 ? mix(0.66, 0.42, smooth(-0.5, 0.9, y)) : mix(0.42, 0.3, (y - 0.9) / 4);
  const ring = (y: number, more = 0, rise?: (j: number) => number): V3[] => Array.from({ length: sides + 1 }, (_, j): V3 => { const a = 2 * PI * (j % sides) / sides, high = y + (rise ? rise(j % sides) : 0), c = axis(high), r = thick(high) + more; return [c[0] + cos(a) * r, high, c[2] + sin(a) * r]; });
  const outward = (p: V3): V3 => { const c = axis(p[1]); return [p[0] - c[0], 0, p[2] - c[2]]; };
  sheet(m, [0.9, 2.3, 3.5, tall].map((y) => ring(y)), 'deadwood', [0, 0.35, 1, tall / GIRTH], (p) => ({ n: outward(p), c: times(SILVER, mix(0.8, 1.06, smooth(1, 4, p[1]))), t: [0, 0, 0, 0.4] }));
  // Its top: shards, the tallest on one side, around the hollow.
  const rim = ring(tall);
  for (let j = 0; j < sides; j++) {
    const a = 2 * PI * (j + 0.5) / sides, high = tall + 0.2 + 0.35 * roll() + 1 * max(0, cos(a - 0.9)) ** 3, c = axis(high);
    fan(m, [c[0] + cos(a) * thick(tall) * 0.86, high, c[2] + sin(a) * thick(tall) * 0.86], [rim[j]!, rim[j + 1]!], 'deadwood', [j / sides, high / GIRTH, (j + 1) / sides, tall / GIRTH], (p) => ({ n: outward(p), c: times(SILVER, 1.06), t: [0, 0, 0, 0.4] }));
  }
  fan(m, axis(tall - 1.1), rim, 'deadwood', [0, 0, 1, 0.4], () => ({ n: UP, c: [0.2, 0.16, 0.14], t: [0, 0, 0, 0.2] }));
  // The bark it still has, to an uneven height, and its roots.
  const torn = (j: number) => 1.7 * hash(j, 4, 771) * hash(j, 5, 771) + (j < 3 ? 0.9 : 0);
  sheet(m, [ring(-0.5, 0.03), ring(0.3, 0.03), ring(1, 0.03), ring(1.5, 0.03, torn)], 'pineBark', [0, 0, 1, 2.2 / GIRTH], (p) => ({ n: outward(p), c: times(BARK_LOW, mix(0.7, 0.95, smooth(0, 1.5, p[1]))), t: [0, 0, 0, 0.4] }));
  for (let i = 0; i < 5; i++) {
    const a = i * 1.26 + roll() * 0.7, o: V3 = [cos(a), 0, sin(a)], l = 0.5 + 0.9 * roll(), s: V3 = [-o[2] * (roll() - 0.5) * 0.5, 0, o[0] * (roll() - 0.5) * 0.5];
    limb(m, [plus(times(o, 0.22), [0, 0.35 + 0.4 * roll(), 0]), plus(plus(times(o, 0.5 + l * 0.3), s), [0, 0.12, 0]), plus(times(o, 0.5 + l), [0, -0.3, 0])], [0.2, 0.13, 0], 4, 'pineBark', () => times(BARK_LOW, 0.8), () => 0, 0.4, GIRTH);
  }
  // Moss up one side, from the ground; brackets up the other, one over the next.
  const ys = [-0.3, 0.25, 0.8, 1.4, 2, 2.6];
  fleece(m, ys.map(axis), ys.map((y) => thick(y) + 0.035), [-0.5, 0, 0.85], (i) => mix(1.7, 0.3, (i / 5) ** 0.8) * (0.65 + 0.7 * hash(i, 6, 772)), 0.08, 772);
  for (let i = 0; i < 6; i++) {
    const y = 0.8 + i * 0.5 + 0.2 * roll(), a = -0.9 + (roll() - 0.5) * 0.9, o: V3 = [cos(a), 0, sin(a)], w = 0.36 - 0.035 * i - 0.08 * roll();
    bracket(m, plus(axis(y), times(o, thick(y) + 0.02)), o, w, w * 0.85);
  }
  // Stubs of its limbs, one long with its twigs; the top that broke off, at its foot, moss on it too; ferns by it.
  for (const [y, a, l] of [[2.7, 2.4, 0.4], [3.4, 0.4, 1.5], [3.9, 4.2, 0.5], [2, 5.3, 0.3]] as const) {
    const o: V3 = [cos(a), 0.3, sin(a)], from = plus(axis(y), times(o, thick(y) * 0.6)), end = plus(from, times(o, thick(y) * 0.4 + l));
    limb(m, l > 1 ? [from, plus(from, times(o, l * 0.5)), plus(end, [0, -0.25, 0])] : [from, end], l > 1 ? [0.08, 0.055, 0.03] : [0.08, 0.055], 4, 'deadwood', (u) => times(SILVER, mix(0.8, 1, u)), () => 0, 0.18, GIRTH);
    if (l > 1) sprig(m, plus(from, times(o, l * 0.5)), [o[0] * l * 0.6, -0.1, o[2] * l * 0.6], 0.42, unit([o[2], 0.4, -o[0]]), 0.6, 'twigs', WHOLE, () => ({ n: [o[0], 0.7, o[2]], c: [0.64, 0.6, 0.56], t: [0, 0, 0, 0.3] }));
  }
  const lies: V3[] = [[1.25, 0.2, 1.1], [1.33, 0.22, 1.07], [2.3, 0.19, 0.72], [3.35, 0.15, 0.2]];
  limb(m, lies, [0, 0.27, 0.25, 0.21], 7, 'deadwood', () => times(SILVER, 0.86), () => 0, 0.7, GIRTH);
  fleece(m, lies.slice(1), [0.275, 0.255, 0.215], UP, (i) => (i === 1 ? 1.1 : 0.5), 0.06, 773);
  fronds(m, roll, 2, 6, [-0.75, 0, 0.5], 1); fronds(m, roll, 0, 6, [0.7, 0, -0.75], 0.7);
  return m.finish();
}

export function growFlora(): Flora {
  const three = <T>(make: (kind: number) => T): T[] => [0, 1, 2].map(make);
  const both = (make: (kind: number, far: boolean) => Model) => three((kind): Tree => ({ near: make(kind, false), far: make(kind, true) }));
  return { spires: both(spire), broads: both(broad), lanterns: both(lantern), pines: both(pine), giants: [0, 1].map(giant), shrubs: [0, 1, 2, 3].map((kind): Tree => ({ near: shrub(kind, false), far: shrub(kind, true) })), ferns: three(fern), blooms: three(bloom), under: three(under), grass: three(tuft) };
}
