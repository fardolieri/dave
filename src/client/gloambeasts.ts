// The island's animals (gloamtypes.ts, `Beasts`), and the skins they wear. A body is a few smooth hulls, low in corners,
// each given around its own joint and reaching past it into its neighbour, so no gap opens where it turns. What makes a
// hart shaggy is cards: strips of hanging fur whose alpha cuts the strands out, along its belly, chest, neck and legs.
// Every joint turns around x: with the nose toward -z a turn above 0 swings a hanging foot forward and lifts a nose.
import * as THREE from 'three';
import { hash, mix, smooth } from '../core/gloam';
import { blend, dot, fill, grain, grains, ink, steps, type Ink } from './gloamskins';
import { SKIN, SKINS, type Beast, type Beasts, type Bird, type Model, type Painter, type Skin } from './gloamtypes';

const { cos, sin, PI, min, max, sqrt, round, floor, ceil, abs, hypot, sign } = Math;
const N = SKIN;
// The same numbers every time: the `n`th of a row.
const dice = (row: number) => { let n = 0; return () => hash(n++, row, 9173); };
type Roll = () => number;

// ---- The skins.

// Several pictures share a skin, each in a pane of its own, and nothing is painted past a pane's edges; one as wide as
// the skin repeats to the sides. Without a pane the whole skin repeats.
type Pane = readonly [x0: number, y0: number, x1: number, y1: number];
let pane: Pane | null = null;
const mark = (px: Float32Array, x: number, y: number, c: Ink, light = 1): void => {
  x = round(x); y = round(y);
  if (pane) {
    if (pane[0] === 0 && pane[2] === N) x = ((x % N) + N) % N;
    if (x < pane[0] || y < pane[1] || x >= pane[2] || y >= pane[3]) return;
  }
  dot(px, x, y, c, light);
};
const within = (p: Pane, paint: () => void): void => { pane = p; paint(); pane = null; };
/** A stroke from one spot to another, `w0` texels wide where it starts and `w1` where it ends; `c` by how far along it is and how far off its middle. */
function stroke(px: Float32Array, x0: number, y0: number, x1: number, y1: number, w0: number, w1: number, c: Ink | ((q: number, off: number) => Ink), light = 1): void {
  const far = hypot(x1 - x0, y1 - y0) || 1, n = ceil(far * 1.5), nx = -(y1 - y0) / far, ny = (x1 - x0) / far;
  for (let i = 0; i <= n; i++) {
    const q = i / n, w = mix(w0, w1, q), x = mix(x0, x1, q), y = mix(y0, y1, q);
    for (let k = 0; k < w; k++) { const off = k - (ceil(w) - 1) / 2; mark(px, x + nx * off, y + ny * off, typeof c === 'function' ? c(q, off) : c, light); }
  }
}
/** A leaf from its stalk at x, y toward `a`: pointed, widest before its middle, its lower half in `under`. */
function leaf(px: Float32Array, x: number, y: number, a: number, long: number, wide: number, c: Ink, under: Ink): void {
  const ca = cos(a), sa = sin(a), r = ceil(long) + 1, down = ca >= 0 ? -1 : 1;
  for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) {
    const s = (i * ca + j * sa) / long, t = (j * ca - i * sa) / wide;
    if (s < 0 || s > 1 || abs(t) > 0.5 * sin(PI * s ** 0.7) + 0.1) continue;
    mark(px, round(x) + i, round(y) + j, t * down > 0.08 ? under : c);
  }
}
/** Gives every empty texel the colour of the paint nearest to it, so a card seen small has no dark fringe. */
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
/** Takes the paint off a pane, for a cut-out to be painted into. */
const bare = (px: Float32Array, p: Pane): void => { for (let y = p[1]; y < p[3]; y++) for (let x = p[0]; x < p[2]; x++) px.fill(0, (y * N + x) * 4, (y * N + x) * 4 + 4); };
const seen = (px: Float32Array, x: number, y: number): Ink => { const o = (y * N + x) * 4; return [px[o]!, px[o + 1]!, px[o + 2]!]; };

// The hart's pots: its red-brown hair from the shadow between the locks to their bleached tips, the pale of its muzzle,
// and what is caught in its coat.
const FUR: readonly Ink[] = [ink(0x32281f), ink(0x443527), ink(0x574431), ink(0x69533c), ink(0x7b634a), ink(0x8f775b)];
const PALE: readonly Ink[] = [ink(0x94875f), ink(0xab9f78), ink(0xc2b893), ink(0xd8d0b2)];
const MOSS: readonly Ink[] = [ink(0x3c4a26), ink(0x51632e), ink(0x6c7f3a)], LICHEN: readonly Ink[] = [ink(0x858e66), ink(0xa3ac7e), ink(0xc0c79a)], RUST: readonly Ink[] = [ink(0x7c3519), ink(0xad5a27), ink(0xd0883a)];
/** The fringes of `shag`, one above the other: the row each begins at and how many texels it hangs. Its texels are 2 cm. */
const FRINGE = { mane: [0, 22], belly: [22, 16], wisps: [38, 16], short: [54, 10], thin: [64, 10], tuft: [74, 6], fluff: [80, 6] } as const;
type Band = readonly [from: number, high: number];
/** What is caught in a coat, in the squares of `shag`'s top row: copper leaves, a beard of lichen, a green sprig, a cushion of moss. */
const CAUGHT = { leaves: 0, beard: 1, sprig: 2, moss: 3 } as const;
/**
 * Where a blanket's parts are on `wool`, whose texels are 2 cm too: the cloth from a hem up, going on along it without
 * end; the fringe at its ends, as `shag`'s; a ribbon from its knot (y = 87) down to its cut end.
 */
const WOOL = { cloth: [0, 0, N, 44], fringe: [44, 9], ribbon: [0, 56, 8, 88] } as const satisfies Record<string, Pane | Band>;
/**
 * And on `trim`, what is tied to it. Two ropes, plaited, that go on upward without end: of moss (its middle at x = 12)
 * and of bast (at 36), 16 texels around each. Beside them in squares, each from its stalk at the lower edge: two sprays
 * in blossom, a twig with young leaves, and two leaves alone.
 */
const TRIM = { moss: 4 / N, bast: 28 / N, around: 16 / N, every: 8, bloom: [64, 0, 96, 32], blooms: [96, 0, 128, 32], leaves: [64, 32, 96, 64], pair: [96, 32, 128, 64] } as const;

/** A hare's ear or a hart's, from its root at the pane's lower edge: `rim` around what `inside` gives for how far up it is and how far off its middle. */
function ear(px: Float32Array, p: Pane, wide: number, rim: Ink, inside: (q: number, off: number) => Ink): void {
  bare(px, p);
  const mid = (p[0] + p[2] - 1) / 2, high = p[3] - p[1] - 1;
  for (let y = p[1]; y < p[3]; y++) for (let x = p[0]; x < p[2]; x++) {
    const q = (y - p[1]) / high, half = wide * (q < 0.4 ? mix(0.55, 1, smooth(0, 0.4, q)) : 1 - ((q - 0.4) / 0.6) ** 1.7), off = abs(x - mid);
    if (off <= half) dot(px, x, y, off > half - 1.6 || q > 0.93 ? rim : inside(q, (x - mid) / wide));
  }
}

/** Small feathers in rows, each row half a feather beside the one before it: is this texel on the rim of one, which is a tone darker? */
const rim = (x: number, y: number): boolean => { const at = (y + (floor(x / 4) % 2) * 3) % 6; return x % 4 === 3 ? at > 0 && at < 5 : x % 4 === 2 && (at === 0 || at === 5); };

/** Where the finch's parts are on its skin. */
const PLUME = { body: [0, 0, 48, 32], head: [48, 0, 80, 32], tail: [80, 0, 112, 32], bill: [112, 0, 120, 8], leg: [120, 0, 128, 16], foot: [112, 16, 128, 32], folded: [0, 32, 48, 64], crest: [48, 32, 64, 64], upper: [0, 96, 64, 128], under: [64, 96, 128, 128] } as const satisfies Record<string, Pane>;
/**
 * A small bird's wing spread out, its tip at the pane's left and its fore edge at the top: quills from the arm straight back,
 * and from the hand in a fan that is the wing's round tip. The same outline from above and from below; `c` gives each
 * texel its colour from what it is (0 a quill of the hand, 1 one of the arm, 2 the bar over their roots, 3 the small
 * feathers before it), and for a quill how far along it is and how far off its middle, else where in the pane.
 */
function spread(px: Float32Array, p: Pane, c: (part: number, q: number, off: number) => Ink): void {
  bare(px, p);
  within(p, () => {
    const x = p[0], y = p[1], quill = (part: number, rx: number, ry: number, a: number, l: number) => stroke(px, x + rx, y + ry, x + rx + cos(a) * l, y + ry + sin(a) * l, 4, part ? 6 : 8, (q, off) => c(part, q, off));
    [20, 20, 20, 19, 18].forEach((l, k) => quill(1, 61 - k * 5.5, 27, -PI / 2 - 0.03 * k, l));
    [21, 22, 23, 23, 21, 17].forEach((l, k) => quill(0, 34 - k * 3.4, 27 - k * 0.4, -(95 + 13 * k) * PI / 180, l));
    for (let j = 15; j < 31; j++) for (let i = 8; i < 64; i++) {
      const fore = i < 34 ? 29.5 - (34 - i) * 0.31 : 30, deep = i < 34 ? 5 - (34 - i) * 0.12 : 11;
      if (j <= fore && j > fore - deep) mark(px, x + i, y + j, c(i >= 30 && j < fore - deep + 3 ? 2 : 3, i, j));
    }
  });
}

/**
 * Where the tarn's animals are on the skin they share. The bird: its body laid open (the breast at x = 0, the belly's
 * middle at y = 0), its head (the bill's root at x = 95, the throat at y = 0) and its neck (the breast at x = 96, the
 * throat at y = 0), bill and leg; a wing as it lies (the shoulder at x = 0), the crest (its root low at the left), a
 * foot's web (the ankle at y = 40), the left wing from above (as the finch's) and the tail's fan (its root at y = 64).
 * Its young: body and head, laid open as its own. The fish: laid open from the nose (x = 0) to the tail's root, its
 * belly at y = 98; the fin at its end (its root at x = 88) and one of its back. The dragonfly, in greys: its body
 * (the head at x = 64) and the two wings of one side (the hinge at x = 64, the fore wing above).
 */
const MERE = {
  body: [0, 0, 64, 40], head: [64, 0, 96, 32], neck: [96, 0, 112, 32], bill: [112, 0, 128, 8], leg: [112, 8, 120, 32], dart: [64, 32, 96, 40],
  folded: [0, 40, 64, 66], crest: [64, 40, 104, 64], web: [104, 40, 128, 64], upper: [0, 66, 64, 98], tail: [64, 64, 88, 88], chick: [88, 64, 128, 88],
  fish: [0, 98, 64, 128], chickHead: [64, 88, 88, 112], fluke: [88, 88, 112, 128], fin: [112, 88, 128, 112], gauze: [64, 112, 88, 128],
} as const satisfies Record<string, Pane>;

export const BEAST_SKINS: Partial<Record<Skin, Painter>> = {
  // The hart's hide: short hair that lies close, toward v = 0 and back, toward u = 1, in a few tones near to one another,
  // so that from a few steps away it is one brown, a little darker here and there. What is shaggy hangs from it (`shag`).
  coat(px) {
    const roll = dice(1), tone = (x: number, y: number) => 0.5 + 0.22 * (grains(x, y, 4, 301, 2) - 0.5);
    // (Mixed, not in steps: a few pots make patches of it, and the patches make it a tent.)
    const hair = (t: number): Ink => { const k = min(1, max(0, t)) * (FUR.length - 1.001), i = floor(k); return blend(FUR[i]!, FUR[i + 1]!, k - i); };
    fill(px, (x, y) => [hair(tone(x, y)), 1]);
    within([0, 0, N, N], () => {
      for (let n = 0; n < 1500; n++) {
        const x = roll() * N, y = roll() * N, long = 3 + roll() * 4, t = tone(x, y) + (roll() - 0.5) * 0.34;
        for (const up of [0, N]) stroke(px, x, y + up, x + 1 + roll() * 2, y + up - long, 1, 1, (q) => hair(t + 0.1 * q));
      }
    });
    // A little moss, where it stays damp.
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (grains(x, y, 4, 303, 3) + 0.1 * hash(x, y, 304) > 0.82) dot(px, x, y, steps(MOSS, 0.3 + 0.5 * hash(x, y, 305)));
  },
  // Fur that hangs: seven fringes, each whole along its upper edge and in strands below, and a row of what is caught in it.
  shag(px) {
    px.fill(0);
    const roll = dice(2);
    for (const [name, [from, high]] of Object.entries(FRINGE)) within([0, from, N, from + high], () => {
      const thin = name === 'wisps' || name === 'thin' || name === 'fluff', top = from + high - 1;
      // Pointed locks side by side, each to its own length: long dark ones behind, shorter and lighter ones before them.
      for (let layer = 0; layer < 2; layer++) for (let x = layer * 2; x < N + 3;) {
        const wide = (thin ? 2.5 : 3.5) + roll() * (2.5 + high * 0.12), gone = roll() < (thin ? 0.3 : 0.08) + 0.14 * layer;
        const hangs = (high - 1) * (layer ? 0.3 + 0.45 * roll() : roll() < 0.3 ? 0.45 + 0.2 * roll() : 0.75 + 0.25 * roll()), lean = (roll() - 0.5) * (1.5 + high * 0.2), tone = layer ? 0.5 + 0.2 * roll() : 0.26 + 0.22 * roll(), pots = thin && roll() < 0.1 ? LICHEN : FUR;
        if (!gone) for (let d = 0; d <= hangs; d++) {
          const q = d / hangs, half = wide / 2 * (1 - q ** 1.7), mid = x + wide / 2 + lean * q * q;
          for (let i = floor(mid - half); i <= mid + half; i++) mark(px, i, top - d, steps(pots, tone + 0.24 * q + (hash(i, layer, from) - 0.5) * 0.3 - (i + 1 > mid + half ? 0.2 : 0)));
        }
        x += wide * (gone ? 0.7 : layer ? 1.3 : 0.86);
      }
    });
    for (const [x, y] of [[40, 8], [97, 30], [15, 46]] as const) leaf(px, x, y, 4 + roll(), 4.5, 2.6, RUST[2]!, RUST[0]!);
    const cell = (n: number, paint: (x: number) => void) => within([n * 32 + 1, 97, n * 32 + 31, 127], () => paint(n * 32 + 16));
    cell(CAUGHT.leaves, (x) => {
      stroke(px, x, 98, x + 2, 112, 1.6, 1, FUR[1]!);
      for (const [dx, dy, a] of [[0, 101, 2.5], [1, 105, 0.6], [2, 110, 1.6], [0, 99, 0.2], [1, 107, 2.7]] as const) leaf(px, x + dx, dy, a, 10 + roll() * 3, 5, RUST[1 + floor(roll() * 2)]!, RUST[0]!);
    });
    cell(CAUGHT.beard, (x) => {
      for (let i = 0; i < 9; i++) {
        const fx = x + (roll() - 0.5) * 16, half = 110 + roll() * 6, c = LICHEN[floor(roll() * 3)]!;
        stroke(px, x + (roll() - 0.5) * 6, 126, fx, half, 2.4, 1.4, c);
        for (const side of [-1, 1]) stroke(px, fx, half, fx + side * (1 + roll() * 4), 99 + roll() * 8, 1.4, 1, blend(c, LICHEN[0]!, 0.4));
      }
    });
    cell(CAUGHT.sprig, (x) => {
      stroke(px, x, 98, x + 2, 124, 1.5, 1, FUR[1]!);
      for (let i = 0; i < 8; i++) leaf(px, x + i * 0.25, 100 + i * 3, i % 2 ? 0.5 : 2.6, 9 - i * 0.5, 4.2, MOSS[1 + (i % 2)]!, MOSS[0]!);
    });
    cell(CAUGHT.moss, (x) => {
      for (let i = 0; i < 22; i++) { const a = PI / 2 + (roll() - 0.5) * 2.4, l = 9 + roll() * 12; stroke(px, x + (roll() - 0.5) * 12, 98, x + cos(a) * l, 98 + sin(a) * l, 3, 1, (q) => steps(MOSS, 0.1 + 0.9 * q)); }
      for (let i = 0; i < 5; i++) mark(px, x + (roll() - 0.5) * 18, 112 + roll() * 9, LICHEN[2]!);
    });
    bleed(px);
  },
  // The hart's head, slit under the jaw and laid open: the poll at x = 0, the nose at 95, the jaw's middle at y = 0, the
  // forehead's at 63, one half for both sides. Beside it an ear from within and from without, and a hoof.
  hartFace(px) {
    const roll = dice(3);
    fill(px, (x, y) => [steps(FUR, 0.3 + 0.4 * grains(x, y, 9, 321, 2)), 1]);
    within([0, 0, 96, 64], () => {
      for (let y = 0; y < 64; y++) for (let x = 0; x < 96; x++) {
        const g = grains(x, y, 10, 322, 2), brow = smooth(46, 60, y) * smooth(52, 30, x);
        // Pale around the mouth and up the nose, under the jaw, and in a ring around the eye.
        const pale = max(smooth(60, 76, x + 12 * (g - 0.5) - 0.16 * abs(y - 26)), 0.8 * smooth(15, 3, y + 8 * (g - 0.5)) * smooth(10, 30, x), 0.62 * smooth(8.5, 5, hypot(x - 33, (y - 41) * 1.25)));
        mark(px, x, y, pale > 0.38 + 0.24 * hash(x, y, 328) ? steps(PALE, -0.25 + 0.95 * pale + 0.5 * (g - 0.5)) : steps(FUR, 0.56 + 0.4 * (g - 0.5) - 0.12 * brow + 0.14 * smooth(46, 63, y) * smooth(42, 60, x)));
      }
      // Short hair, lying back from the nose.
      for (let n = 0; n < 230; n++) { const x = floor(4 + roll() * 88), y = floor(1 + roll() * 62), c = seen(px, x, y), k = roll() > 0.5 ? 1.16 : 0.8; stroke(px, x, y, x - 3 - roll() * 3, y - 1 - roll() * 2, 1, 1, c, k); }
      // The nose, bare and dark, and its nostril; the mouth, which ends in a small upward turn.
      for (let y = 34; y < 62; y++) for (let x = 84; x < 96; x++) if (x > 88.5 + 0.022 * (y - 48) ** 2) mark(px, x, y, ink(y > 57 ? 0x4a3d37 : 0x2a211d), 0.9 + 0.2 * hash(x, y, 323));
      for (const [x, y] of [[91, 46], [92, 46], [92, 45], [93, 44], [93, 43], [92, 47], [94, 43]] as const) mark(px, x, y, ink(0x0d0908));
      stroke(px, 95, 21, 76, 18, 1, 1, ink(0x2b2018));
      stroke(px, 76, 18, 72, 20, 1, 1, ink(0x2b2018));
      for (let x = 78; x < 96; x++) for (let y = 12; y < 18; y++) mark(px, x, y, PALE[y > 15 ? 3 : 2]!, 0.94 + 0.1 * hash(x, y, 324));
      // The eye: large and dark, a lid that lies a little over it, a light under it, and the sky in it.
      const ex = 33, ey = 41, dark = ink(0x0f0b08);
      for (let y = -3; y <= 3; y++) for (let x = -5; x <= 5; x++) if ((x / 4.4) ** 2 + (y / 3.1) ** 2 < 1) mark(px, ex + x, ey + y, y < -1 ? ink(0x33200f) : dark);
      for (let x = -4; x <= 4; x++) { mark(px, ex + x, ey + 3 - (abs(x) > 2 ? 1 : 0), ink(0x1a130d)); mark(px, ex + x, ey - 3 + (abs(x) > 2 ? 1 : 0) - 1, PALE[2]!); }
      for (let x = -3; x <= 4; x++) mark(px, ex + x, ey + 4, FUR[1]!);
      for (const [x, y] of [[-5, 1], [-6, 2], [-7, 3], [-6, 0]] as const) mark(px, ex + x, ey + y, ink(0x1a130d));
      stroke(px, ex + 5, ey - 1, ex + 10, ey - 4, 1, 1, FUR[0]!);
      mark(px, ex + 1, ey + 1, ink(0xf6f1e4)); mark(px, ex + 2, ey + 1, ink(0xf6f1e4)); mark(px, ex + 1, ey, ink(0x8f98a6));
    });
    const inside = blend(PALE[2]!, ink(0xb07868), 0.4);
    ear(px, [96, 0, 128, 64], 14, FUR[1]!, (q, off) => abs(off) < 0.22 && q < 0.45 ? ink(0x3d2a22) : hash(floor(off * 40), floor(q * 9 + off * 3), 325) < 0.3 ? PALE[3]! : blend(inside, FUR[2]!, smooth(0.5, 1, q)));
    ear(px, [96, 64, 128, 128], 14, FUR[4]!, (q, off) => steps(FUR, 0.5 - 0.42 * smooth(0.55, 0.95, q) + 0.3 * (grain(off * 40 + 64, q * 50, 16, 326) - 0.5)));
    // A hoof: from its upper rim (x = 0) to the ground, and around it from its heel (y = 64) to the cleft in front.
    const horn = [ink(0x1c1916), ink(0x2d2824), ink(0x443d35), ink(0x5f564a)];
    within([0, 64, 32, 96], () => {
      for (let y = 64; y < 96; y++) for (let x = 0; x < 32; x++) mark(px, x, y, y > 92 ? horn[0]! : steps(horn, 0.3 + 0.35 * grain(x * 3, y, 32, 327) + (x % 7 === 3 ? 0.25 : 0) + (x > 27 ? 0.3 : 0) - (x < 3 ? 0.3 : 0)));
    });
    bleed(px);
  },
  // The hare: its body laid open as the hart's head (x to 63, its tail at 0), its head (64 to 95, the nose at 95), an ear;
  // above them the heather that grows on it, and the fur of its legs, pale below.
  hare(px) {
    const roll = dice(4), fur = [ink(0x4a3f33), ink(0x64553f), ink(0x7e6c50), ink(0x978463), ink(0xb09d78)], pale = [ink(0xb3a68c), ink(0xd0c6ad), ink(0xe8e1cd)];
    fill(px, (x, y) => {
      const g = grains(x, y, 14, 341, 2), body = y < 64 ? y / 63 : 0.6, low = y < 64 ? smooth(16, 6, y + 8 * (g - 0.5)) : smooth(92, 84, y);
      if (low > 0.5) return [steps(pale, 0.2 + 0.9 * g), 1];
      return [steps(fur, 0.6 + 0.45 * (g - 0.5) - 0.25 * smooth(0.8, 1, body) + (hash(x, y, 342) < 0.14 ? -0.22 : hash(x, y, 343) < 0.1 ? 0.2 : 0)), 1];
    });
    within([64, 0, 96, 64], () => {
      // The eye, with the pale ring a hare has; the nose; a cheek.
      const ex = 79, ey = 42;
      for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++) { const d = hypot(x, y * 1.15); if (d < 4.6) mark(px, ex + x, ey + y, d < 3 ? ink(0x120d0a) : pale[1]!); }
      mark(px, ex + 1, ey + 1, ink(0xf6f1e4));
      for (let y = 26; y < 44; y++) for (let x = 92; x < 96; x++) mark(px, x, y, ink(y > 38 ? 0x3a2622 : 0xd9cdb6));
      for (let n = 0; n < 5; n++) stroke(px, 90, 30 + n, 78 + roll() * 4, 22 + n * 3, 1, 1, pale[2]!);
    });
    ear(px, [96, 0, 128, 64], 11, fur[1]!, (q, off) => q > 0.8 ? ink(0x1d1814) : abs(off) < 0.5 ? blend(pale[1]!, ink(0xb9857a), 0.5) : fur[3]!);
    // Heather: woody sprigs from the lower edge, small leaves along them, bells toward their ends.
    bare(px, [0, 64, 64, 128]);
    within([1, 65, 63, 127], () => {
      const green = [ink(0x3b4a34), ink(0x52663d), ink(0x6f8449)], bell = [ink(0x7c2f4f), ink(0xa8476a), ink(0xcf7f97)];
      for (let i = 0; i < 13; i++) {
        const a = PI / 2 + (i / 12 - 0.5) * 2.1 + (roll() - 0.5) * 0.2, l = 34 + roll() * 24, x1 = 32 + cos(a) * l, y1 = 65 + sin(a) * l;
        stroke(px, 32 + (roll() - 0.5) * 8, 65, x1, y1, 2.4, 1, (q) => q < 0.3 ? ink(0x4b3a2a) : green[0]!);
        for (let k = 3; k < l; k += 2) {
          const q = k / l, x = 32 + cos(a) * k, y = 65 + sin(a) * k, out = (k % 4 < 2 ? 1 : -1) * (1.5 + roll() * 2);
          mark(px, x - sin(a) * out, y + cos(a) * out, q > 0.55 && roll() < 0.75 ? bell[floor(roll() * 3)]! : green[1 + floor(roll() * 2)]!);
          if (q > 0.6) mark(px, x - sin(a) * out * 1.8, y + cos(a) * out * 1.8 - 1, bell[1 + floor(roll() * 2)]!);
        }
      }
    });
    bleed(px);
  },
  // The gull: its left wing from above (the tip at x = 0, its fore edge at y = 127) over its body, laid open (the bill at
  // x = 0, to 79), and the fan of its tail (its root at y = 63).
  gull(px) {
    px.fill(0);
    const roll = dice(5), white = [ink(0xc4c9cc), ink(0xdcdfe0), ink(0xf1f1ee)], grey = [ink(0x7f8a93), ink(0x9aa5ad), ink(0xb5bec4)], tip = [ink(0x1f2125), ink(0x2f3236), ink(0x44484d)];
    within([0, 64, N, N], () => {
      // The quills, each to its own length, some of them short or gone; then the smaller feathers over their roots.
      for (let x = 1; x < N - 1; x += 5.4) {
        const out = 1 - x / N, long = 106 - mix(38, 26, out) * (0.82 + 0.28 * roll()) - (roll() < 0.16 ? 9 : 0), dark = smooth(0.62, 0.8, out + 0.08 * roll());
        if (roll() < 0.06) continue;
        for (let y = floor(long); y < 108; y++) for (let k = 0; k < 5; k++) {
          const round = y - long < 2 && (k === 0 || k === 4);
          if (!round) mark(px, x + k + (106 - y) * 0.08 * out * 4, y, dark > 0.5 ? (y - long < 3 && out < 0.93 ? white[2]! : steps(tip, 0.3 + 0.2 * k)) : steps(grey, 0.3 + 0.17 * k - (k === 4 ? 0.3 : 0)));
        }
      }
      for (let y = 100; y < 126; y++) for (let x = 3; x < N; x++) {
        const out = 1 - x / N, edge = 126 - (out > 0.75 ? (out - 0.75) * 60 : 0);
        if (y < edge && y > 100 + 3 * sin(x * 1.1)) mark(px, x, y, out > 0.8 ? steps(tip, 0.5 + 0.4 * hash(x, y, 351)) : y > 120 ? white[1 + floor(hash(x, y, 352) * 2)]! : steps(grey, 0.45 + 0.5 * grains(x, y, 20, 353, 2) + (y % 6 === 0 ? -0.3 : 0)));
      }
    });
    within([0, 0, 80, 64], () => {
      for (let y = 0; y < 64; y++) for (let x = 0; x < 80; x++) {
        const g = grains(x, y, 12, 354, 2), back = smooth(40, 46, y + 4 * (g - 0.5)) * smooth(22, 30, x);
        mark(px, x, y, x < 9 ? (x > 5 && y > 30 ? ink(0xb5402a) : blend(ink(0xd9a22e), ink(0xf0c84c), g)) : back > 0.5 ? (x > 68 ? steps(tip, g) : steps(grey, 0.2 + 0.8 * g)) : steps(white, 0.35 + 0.9 * g - 0.5 * smooth(18, 0, y)));
      }
      for (const [x, y] of [[15, 40], [16, 40], [15, 41], [16, 41], [17, 40]] as const) mark(px, x, y, ink(0x15110f));
      mark(px, 16, 41, ink(0xf0efe8));
    });
    within([81, 1, 127, 64], () => {
      for (let i = 0; i < 9; i++) {
        const a = -PI / 2 + (i / 8 - 0.5) * 0.9, l = 50 + roll() * 11 - (roll() < 0.2 ? 9 : 0);
        stroke(px, 104, 63, 104 + cos(a) * l, 63 + sin(a) * l, 6, 7, (q, off) => q > 0.86 && roll() < 0.9 ? white[2]! : q > 0.62 ? steps(tip, 0.4 + 0.1 * off) : steps(white, 0.6 + 0.12 * off));
      }
    });
    bleed(px);
  },
  // The finch: its body laid open (the breast at x = 0, to 47, the belly's middle at y = 0), its head (the bill's root at
  // x = 79), the fan of its tail (its root at y = 31), its bill, a leg and a foot; over them a wing as it lies against the
  // body (the shoulder at x = 0) and a leaf of the two on its head; at the top its left wing from above (the tip at x = 0,
  // its fore edge at y = 127) and beside that from below.
  finch(px) {
    px.fill(0);
    const rust = [ink(0x6e2614), ink(0x9c3d1c), ink(0xbf5a28)], gold = [ink(0xc9973f), ink(0xe2bb5e), ink(0xf0d98f)], teal = [ink(0x12343a), ink(0x1b4f55), ink(0x2a7075)], amber = [ink(0xc95f14), ink(0xe5821c), ink(0xf6ad38)], horn = [ink(0x8f4519), ink(0xc46a2a), ink(0xf0a030)];
    within(PLUME.body, () => {
      for (let y = 0; y < 32; y++) for (let x = 0; x < 48; x++) {
        const back = y > 19 + max(0, 7 - x) * 1.2, rump = x > 37 && y > 13, edge = rim(x, y);
        mark(px, x, y, rump ? gold[edge ? 1 : 2]! : back ? rust[edge ? 0 : 1]! : gold[y < 8 ? 2 : edge && y > 11 && x < 30 ? 0 : 1]!);
      }
    });
    within(PLUME.head, () => {
      for (let y = 0; y < 32; y++) for (let x = 48; x < 80; x++) {
        const cap = y > 22 - 4 * smooth(70, 79, x) - 10 * smooth(56, 48, x);
        mark(px, x, y, cap ? rust[rim(x, y) ? 1 : 2]! : gold[y < 7 || x > 73 ? 2 : y < 13 ? 1 : 2]!);
      }
      // A dark line from behind the eye to the nape; the eye, large, with the sky in it.
      stroke(px, 65, 16, 54, 13, 2, 2, teal[1]!);
      for (let y = -3; y <= 3; y++) for (let x = -3; x <= 3; x++) if (hypot(x, y) < 3.2) mark(px, 68 + x, 16 + y, ink(0x14100c));
      mark(px, 69, 17, ink(0xf6f1e4)); mark(px, 70, 17, ink(0xf6f1e4));
    });
    within(PLUME.tail, () => {
      // The outer feathers first, so those in the middle lie on them.
      for (const i of [0, 6, 1, 5, 2, 4, 3]) {
        const a = -PI / 2 + (i / 6 - 0.5) * 0.85, l = 29 - (i === 3 ? 3 : abs(i - 3) === 1 ? 1.5 : 0);
        stroke(px, 96, 31, 96 + cos(a) * l, 31 + sin(a) * l, 4, 6, (q, off) => i % 6 === 0 ? gold[off > 1 ? 0 : 1]! : q > 0.82 ? gold[1]! : teal[off > 1 ? 0 : 1]!);
      }
    });
    within(PLUME.bill, () => { for (let y = 0; y < 8; y++) for (let x = 112; x < 120; x++) mark(px, x, y, horn[x > 117 ? 0 : y > 3 ? 2 : 1]!); });
    within(PLUME.leg, () => { for (let y = 0; y < 16; y++) for (let x = 120; x < 128; x++) mark(px, x, y, horn[y % 4 === 0 || x > 125 ? 0 : 1]!); });
    within(PLUME.foot, () => {
      for (const [x, y] of [[114, 31], [120, 31.5], [126, 31], [120, 16]] as const) stroke(px, 120, 21, x, y, 2.4, 1, horn[1]!);
    });
    // The wing as it lies: small feathers on the shoulder, a pale bar, and the quills, side by side to their tips.
    within(PLUME.folded, () => {
      for (let j = 0; j < 32; j++) for (let i = 0; i < 48; i++) {
        const top = 29 - 0.18 * i, low = 3 + (i < 12 ? (12 - i) ** 2 * 0.09 : (i - 12) * 0.45);
        if (j < low || j > top) continue;
        const across = (j - low) / max(1, top - low) * 4.999, lies = i - 0.35 * (j - 16);
        mark(px, i, 32 + j, lies < 15 ? rust[rim(i, j) ? 0 : 1]! : lies < 18 ? gold[1]! : across % 1 < 0.28 && i < 44 ? teal[0]! : teal[floor(across) > 2 ? 2 : 1]!);
      }
    });
    within(PLUME.crest, () => leaf(px, 56, 33, PI / 2, 29, 12, rust[2]!, rust[1]!));
    spread(px, PLUME.upper, (part, q, off) => part === 3 ? (q < 33 ? teal[0]! : rust[rim(31 - off, q) ? 0 : 1]!) : part === 2 ? gold[1]! : teal[(off > 1.2 ? 0 : 1) + part]!);
    spread(px, PLUME.under, (part, q, off) => part === 3 ? amber[2]! : part === 2 ? gold[1]! : q > 0.78 ? teal[0]! : amber[off > 1.2 ? 0 : 1]!);
    bleed(px);
  },
  // What lives on the tarn (`MERE`). The bird in three pots: soot over its back, neck and crown, cream along the
  // waterline, on its cheek and down its throat, and the copper of the lantern trees on its breast and in its crest.
  mere(px) {
    px.fill(0);
    const roll = dice(6), soot = [ink(0x14191b), ink(0x1d2629), ink(0x29363a), ink(0x384a4d)], cream = [ink(0xb9ad8c), ink(0xd4c9a6), ink(0xe9e0c2), ink(0xf4eeda)], copper = [...RUST, ink(0xe8a654)];
    const horn = [ink(0x8a6a3a), ink(0xc9a35a), ink(0xe6c987)], shank = [ink(0x4f3a1e), ink(0x6e5226), ink(0x8b6a30)], dark = ink(0x0e0a08), glint = ink(0xf6f1e4);
    const eye = (x: number, y: number, r: number, iris: Ink) => {
      for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) if (hypot(i, j) < r) mark(px, x + i, y + j, hypot(i, j) < r - 1.2 ? dark : iris);
      mark(px, x + 1, y + 1, glint);
    };
    within(MERE.body, () => {
      for (let y = 0; y < 40; y++) for (let x = 0; x < 64; x++) {
        // The flank's pale feathers end in a row of tips, barred; the line rises over the breast and under the tail.
        const g = grains(x, y, 16, 361, 2), line = 21.5 + 1.6 * abs(sin(x * PI / 5)) + 7 * smooth(13, 0, x) + 6 * smooth(54, 63, x);
        if (y > line) mark(px, x, y, soot[(rim(x, y) ? 1 : 2) - (y > 36 ? 1 : 0)]!);
        else if (x < 9 + 5 * g) mark(px, x, y, copper[rim(x, y) ? 0 : y < 8 ? 2 : 1]!);
        else mark(px, x, y, line - y < 4.5 && x % 4 === 1 ? soot[3]! : cream[y < 6 ? 1 : g > 0.55 || x > 55 ? 3 : 2]!);
      }
    });
    within(MERE.head, () => {
      for (let y = 0; y < 32; y++) for (let i = 0; i < 32; i++) {
        // A dark cap over a pale cheek; behind that the neck's copper comes up to it.
        const cap = y > 15 + 1.2 * sin(i * 0.9);
        mark(px, 64 + i, y, cap ? soot[(rim(i, y) ? 1 : 2) - (y > 27 ? 1 : 0)]! : i < 3 + 0.45 * y + (y % 3) ? copper[rim(i, y) ? 0 : 1]! : cream[y < 5 ? 2 : 3]!);
      }
      stroke(px, 85, 18, 95, 15, 2, 2, soot[0]!);
      eye(85, 18, 3.1, copper[2]!);
    });
    within(MERE.neck, () => {
      // Copper down its nape and around its foot, pale down the throat.
      for (let y = 0; y < 32; y++) for (let i = 0; i < 16; i++) mark(px, 96 + i, y, y > 15 + 1.2 * sin(i * 1.3) || i < 7 + (y % 3) ? copper[rim(i, y) ? 0 : y > 27 ? 2 : 1]! : cream[i < 10 ? 2 : 3]!);
    });
    within(MERE.bill, () => { for (let y = 0; y < 8; y++) for (let x = 112; x < 128; x++) mark(px, x, y, x > 123 ? soot[1]! : horn[y > 5 ? 0 : y > 2 ? 2 : 1]!); });
    within(MERE.leg, () => { for (let y = 8; y < 32; y++) for (let x = 112; x < 120; x++) mark(px, x, y, shank[y % 4 === 0 ? 0 : x > 117 ? 1 : 2]!); });
    // The wing as it lies: small feathers on the shoulder, a little of the white bar, and the quills with a brown edge.
    within(MERE.folded, () => {
      for (let j = 0; j < 26; j++) for (let i = 0; i < 64; i++) {
        const top = 24 - 0.08 * i, low = 2 + (i < 10 ? (10 - i) ** 2 * 0.08 : (i - 10) * 0.3);
        if (j < low || j > top) continue;
        const across = (j - low) / max(1, top - low) * 4.999, lies = i - 0.4 * (j - 13);
        mark(px, i, 40 + j, lies < 22 ? soot[rim(i, j) ? 1 : 2]! : lies < 27 && j < low + 7 ? cream[3]! : across % 1 < 0.25 && i < 58 ? blend(soot[0]!, copper[0]!, 0.45) : soot[floor(across) % 2 ? 2 : 1]!);
      }
    });
    // The crest: plumes from one root, swept back, the lowest the longest; dark where they begin and bright at their ends.
    within(MERE.crest, () => {
      for (let k = 0; k < 9; k++) {
        const a = 0.02 + 0.055 * k + (roll() - 0.5) * 0.04, l = 36 - 1.5 * k + roll() * 2, y = 42 + k * 0.5;
        stroke(px, 66, y, 66 + cos(a) * l, y + sin(a) * l, 3.4, 1.2, (q, off) => steps(copper, 0.1 + 0.88 * q - (off > 0.7 ? 0.22 : 0)));
      }
    });
    // Three toes from the ankle, and the skin between them, which ends in two bights.
    within(MERE.web, () => {
      for (let j = 0; j < 24; j++) for (let i = 0; i < 24; i++) {
        const q = j / 23, off = abs(i - 11.5) / 11.5, toe = min(off, abs(off - q)) * 11.5 < 1.2;
        if (off > q + 0.1 || q > 1 - 0.2 * sin(PI * min(1, off / max(q, 0.02))) && !toe) continue;
        mark(px, 104 + i, 40 + j, toe ? shank[2]! : shank[(i + j) % 5 === 0 ? 0 : 1]!);
      }
    });
    // The spread wing: dark, but for the arm's quills, which are white to their tips' dark band and show only now.
    spread(px, MERE.upper, (part, q, off) => part === 3 ? soot[rim(round(q), round(off)) ? 1 : 2]! : part === 2 ? cream[2]! : part === 1 ? (q > 0.82 ? soot[1]! : cream[off > 1.2 ? 1 : 3]!) : soot[off > 1.2 ? 0 : 1]!);
    within(MERE.tail, () => {
      for (const i of [0, 6, 1, 5, 2, 4, 3]) {
        const a = PI / 2 + (i / 6 - 0.5) * 0.95, l = 22 - (i === 3 ? 2 : 0);
        stroke(px, 76, 64, 76 + cos(a) * l, 64 + sin(a) * l, 3, 5, (q, off) => i % 6 === 0 ? cream[off > 1 ? 2 : 3]! : q > 0.85 ? cream[2]! : soot[off > 1 ? 0 : 1]!);
      }
    });
    // Its young, in down: grey above, pale below, no clear line between; a first copper on its crown.
    const down = [ink(0x4a453b), ink(0x625c4d), ink(0x7d7560), ink(0x9c9479)];
    within(MERE.chick, () => {
      for (let j = 0; j < 24; j++) for (let i = 0; i < 40; i++) {
        const g = grains(88 + i, 64 + j, 16, 372, 2);
        mark(px, 88 + i, 64 + j, j < 6 + 6 * g ? cream[g > 0.55 ? 3 : 2]! : steps(down, 0.2 + 0.75 * g - 0.2 * smooth(18, 23, j)));
      }
      // It lies in short streaks, light ones and dark.
      for (let n = 0; n < 70; n++) { const x = 88 + roll() * 40, y = 73 + roll() * 15, l = 2 + roll() * 2; stroke(px, x, y, x + l, y + (roll() - 0.5) * 1.5, 1, 1, down[n % 3 ? 3 : 0]!); }
    });
    within(MERE.chickHead, () => {
      for (let j = 0; j < 24; j++) for (let i = 0; i < 24; i++) {
        const h = hash(i, j, 373);
        mark(px, 64 + i, 88 + j, j > 18 && i > 9 && i < 21 && h > 0.3 ? copper[h > 0.7 ? 2 : 1]! : j < 11 + (h < 0.25 ? 2 : 0) - 6 * smooth(8, 0, i) ? cream[h > 0.75 ? 3 : 2]! : steps(down, 0.25 + 0.7 * grains(64 + i, 88 + j, 16, 374, 2)));
      }
      eye(81, 101, 2.3, dark);
    });
    // The fish: scales, olive on the back, brass down the flank, milk under it, and here and there one that throws the
    // light back; a bare head, and a few copper spots.
    const olive = [ink(0x2b3519), ink(0x3d4a22), ink(0x55632e)], brass = [ink(0x85835a), ink(0xa5a274), ink(0xc6c29a)], milk = [ink(0xd6d3bd), ink(0xece8d8), ink(0xfbf8ee)], amber = [ink(0x5e4a1e), ink(0x8c6a28), ink(0xb88a3a)];
    within(MERE.fish, () => {
      for (let j = 0; j < 30; j++) for (let i = 0; i < 64; i++) {
        const bare = i < 13 - abs(j - 14) * 0.2, scale = !bare && rim(i, j), wet = !bare && j < 21 && hash(i, j, 381) > 0.93;
        mark(px, i, 98 + j, wet ? ink(0xffffff) : i === 13 && j > 4 && j < 24 ? olive[0]! : j > 20 ? olive[j > 26 ? 0 : scale ? 1 : 2]! : j > 8 ? brass[scale ? 0 : j > 15 ? 1 : 2]! : milk[scale ? 0 : j < 4 ? 2 : 1]!);
      }
      for (let n = 0; n < 9; n++) {
        const x = floor(17 + roll() * 42), y = 98 + floor(10 + roll() * 10);
        mark(px, x, y, copper[1]!); mark(px, x + 1, y, copper[2]!); mark(px, x, y + 1, copper[2]!); mark(px, x + 1, y + 1, copper[3]!);
      }
      eye(6, 114, 3.1, ink(0xd9a632));
    });
    // Its fins, rayed: the forked one of its tail, and one that stands on its back.
    within(MERE.fluke, () => {
      for (let j = 0; j < 40; j++) for (let i = 0; i < 24; i++) {
        const q = i / 23, off = abs(j - 19.5), half = mix(3.5, 19.5, q ** 0.8);
        if (off > half || off < (q - 0.5) * 22) continue;
        mark(px, 88 + i, 88 + j, amber[(off / half * 5) % 1 < 0.25 ? 0 : q > 0.8 ? 2 : 1]!);
      }
    });
    within(MERE.fin, () => {
      for (let j = 0; j < 24; j++) for (let i = 0; i < 16; i++) {
        const q = i / 15, high = 23 * (q < 0.35 ? sqrt(q / 0.35) : 1 - 0.8 * ((q - 0.35) / 0.65) ** 1.5);
        if (j <= high) mark(px, 112 + i, 88 + j, amber[(i + floor(j * 0.35)) % 3 === 0 ? 0 : j > high - 3 ? 2 : 1]!);
      }
    });
    // The dragonfly, for a tint to colour: a striped chest, a ringed tail; its wings pale, veined, a dark mark near each tip.
    const grey = (k: number): Ink => [k, k, k];
    within(MERE.dart, () => {
      for (let j = 0; j < 8; j++) for (let i = 0; i < 32; i++) mark(px, 64 + i, 32 + j, grey(i < 4 ? 0.55 : i < 14 ? (j % 4 === 1 ? 0.25 : 0.95) : i % 4 === 0 ? 0.2 : (i >> 2) % 2 ? 1 : 0.82));
    });
    within(MERE.gauze, () => {
      for (let j = 0; j < 16; j++) for (let i = 0; i < 24; i++) {
        // The hind wing in the lower rows, the broader one at its root; nothing between them but at the hinge; the fore wing.
        const hind = j < 8, off = abs(j - (hind ? 3.5 : 12)), half = min(3.5, (hind ? 1.6 : 0.8) + i * (hind ? 0.5 : 0.3)) * (i > 19 ? sqrt((23.6 - i) / 4.6) : 1), edge = off > half - 1 && j > (hind ? 3.5 : 12);
        if (off <= half || i < 2 && j > 2 && j < 14) mark(px, 64 + i, 112 + j, grey(edge && i > 17 && i < 21 ? 0.2 : edge ? 0.45 : i % 5 === 4 || off < 0.6 && i < 16 ? 0.58 : 0.74));
      }
    });
    bleed(px);
  },
  // Wool as it came off the loom, undyed: whoever's hart wears it gives it their colour (client/gloamlight.ts, `dye`), so
  // all of it is pale, and what is woven into it is only lighter and darker. From a hem up: an edge, small diamonds in a
  // band between two lines, then the cloth, in twill, and a stripe in it.
  wool(px) {
    px.fill(0);
    const roll = dice(7), pots = [ink(0x77746d), ink(0x95918a), ink(0xb3aea3), ink(0xcfcabd), ink(0xe7e3d6), ink(0xf8f5ec)];
    within(WOOL.cloth, () => {
      for (let y = 0; y < 44; y++) for (let x = 0; x < N; x++) {
        const lozenge = abs(x % 8 - 3.5) + abs(y - 5);
        let t = 0.64 + 0.2 * (grains(x, y, 6, 391, 2) - 0.5) - ((x + y) % 4 ? 0 : 0.12);
        if (y === 0 || y === 10) t = 0.2; else if (y === 1 || y === 9) t = 0.95; else if (y < 9) t = lozenge < 1 ? 0.25 : lozenge < 3.2 ? 0.95 : 0.4;
        else if (y === 18 || y === 19) t = 0.3 + 0.1 * (x % 2); else if (y === 21) t = 0.95;
        mark(px, x, y, steps(pots, t), 0.95 + 0.1 * hash(x, y, 392));
      }
    });
    // The warp's ends, knotted in bunches under the last thread.
    within([0, WOOL.fringe[0], N, WOOL.fringe[0] + WOOL.fringe[1]], () => {
      const top = WOOL.fringe[0] + WOOL.fringe[1] - 1;
      for (let x = 0; x < N; x++) { mark(px, x, top, pots[2]!); mark(px, x, top - 1, pots[x % 4 === 3 ? 1 : 3]!); }
      for (let x = 0; x < N; x += 4) {
        const hangs = 4 + floor(roll() * 3.99), lean = roll() < 0.3 ? 1 : 0;
        for (let d = 0; d < hangs; d++) for (let k = 0; k < 3; k++) if (d < hangs - 1 || k === 1) mark(px, x + k + (d > 3 ? lean : 0), top - 2 - d, pots[k === 1 ? 5 : d % 3 ? 4 : 3]!);
      }
    });
    // A ribbon: a light thread down its middle, its end cut in two points.
    within(WOOL.ribbon, () => {
      for (let y = 56; y < 88; y++) for (let x = 0; x < 8; x++) if (abs(x - 3.5) >= (60 - y) * 0.9 - 0.4) mark(px, x, y, pots[x === 0 || x === 7 ? 2 : x === 3 || x === 4 ? 5 : 4]!, y % 3 ? 1 : 0.93);
    });
    bleed(px);
  },
  // What is tied to it (`TRIM`): nothing of this takes a colour.
  trim(px) {
    px.fill(0);
    const roll = dice(8), bast = [ink(0x4a3a26), ink(0x6b5638), ink(0x8c744b), ink(0xab9261), ink(0xc4ad7c)], green = [ink(0x26321a), ...MOSS, ink(0x8a9a4c)];
    const petal = [ink(0xe3cfc4), ink(0xf3e9da), ink(0xfdf9ee)], heart = [ink(0xd9a22e), ink(0xf0c84c)], young = [ink(0x5f7a34), ink(0x84a243), ink(0xa9c45c), ink(0xcbdc7e)], twig = ink(0x6e6552);
    // The ropes: three strands, each over the next, so that their lines meet in points along the middle.
    for (let y = 0; y < N; y++) for (let x = 0; x < 48; x++) {
      const lies = ((y + 1.6 * abs(x % 8 - 3.5)) % 8) / 8, t = lies < 0.2 ? 0.05 : 0.25 + 0.7 * lies + 0.14 * (hash(x, y, 395) - 0.5);
      dot(px, x, y, x < 24 ? (hash(x, y, 396) > 0.93 ? LICHEN[1]! : steps(green, t)) : steps(bast, t));
    }
    // Five small petals around a golden middle; a bud.
    const blossom = (x: number, y: number) => {
      const spin = roll() * 1.3;
      for (let k = 0; k < 5; k++) { const a = spin + k * 2 * PI / 5, cx = round(x + cos(a) * 2.9), cy = round(y + sin(a) * 2.9); for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (i * j === 0 || k % 2) mark(px, cx + i, cy + j, petal[hypot(cx + i - x, cy + j - y) < 2.4 ? 0 : (k + i + j) % 3 ? 2 : 1]!); }
      mark(px, x, y, heart[1]!); mark(px, x + 1, y, heart[0]!); mark(px, x, y + 1, heart[0]!); mark(px, x - 1, y, heart[1]!); mark(px, x, y - 1, heart[1]!);
    };
    const bud = (x: number, y: number) => { mark(px, x, y, petal[0]!); mark(px, x, y + 1, petal[1]!); mark(px, x + 1, y + 1, petal[2]!); };
    const cell = (p: Pane, paint: (x: number, y: number) => void) => within([p[0] + 1, p[1], p[2] - 1, p[3] - 1], () => paint(p[0] + 16, p[1]));
    cell(TRIM.bloom, (x, y) => {
      stroke(px, x, y, x - 2, y + 12, 1.6, 1, twig); stroke(px, x - 2, y + 12, x + 3, y + 24, 1, 1, twig); stroke(px, x - 1, y + 8, x + 8, y + 14, 1, 1, twig); stroke(px, x - 2, y + 13, x - 9, y + 19, 1, 1, twig);
      for (const [dx, dy] of [[4, 25], [9, 14], [-9, 20], [-4, 8], [-3, 26]] as const) blossom(x + dx, y + dy);
      bud(x + 6, y + 20); bud(x - 8, y + 12); bud(x + 4, y + 5); bud(x + 11, y + 22);
    });
    cell(TRIM.blooms, (x, y) => {
      stroke(px, x, y, x + 2, y + 11, 1.6, 1, twig); stroke(px, x + 2, y + 11, x - 4, y + 22, 1, 1, twig); stroke(px, x + 1, y + 6, x - 7, y + 10, 1, 1, twig); stroke(px, x + 2, y + 12, x + 9, y + 21, 1, 1, twig);
      for (const [dx, dy] of [[-5, 25], [-9, 11], [9, 22], [5, 12], [1, 19]] as const) blossom(x + dx, y + dy);
      bud(x - 10, y + 19); bud(x + 8, y + 6); bud(x + 2, y + 28);
    });
    cell(TRIM.leaves, (x, y) => {
      stroke(px, x, y, x + 1, y + 20, 1.6, 1, twig);
      for (const [dy, a, long] of [[4, 0.5, 11], [8, 2.6, 12], [13, 0.8, 11], [17, 2.3, 10], [20, 1.5, 10]] as const) leaf(px, x + 0.5, y + dy, a, long, 5.5, young[2 + floor(roll() * 2)]!, young[1]!);
    });
    cell(TRIM.pair, (x, y) => {
      stroke(px, x, y, x, y + 7, 1.6, 1, twig);
      leaf(px, x, y + 6, 1.05, 24, 10, young[2]!, young[0]!); leaf(px, x, y + 6, 2.2, 20, 9, young[3]!, young[1]!);
      stroke(px, x, y + 6, x + 10, y + 24, 1, 1, young[0]!);
    });
    bleed(px);
  },
};

// ---- The shapes.

type V3 = readonly [x: number, y: number, z: number];
/** How far it sways, how much light comes through, how much it glows at night, how much rain makes it shine (2: it is wet as it is). */
type Trait = readonly [sway: number, through: number, glow: number, shine: number];
const plus = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const less = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const times = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const inner = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const long = (a: V3) => sqrt(inner(a, a));
const unit = (a: V3): V3 => { const l = long(a); return l > 1e-9 ? times(a, 1 / l) : [0, 1, 0]; };
const between = (a: V3, b: V3, k: number): V3 => [mix(a[0], b[0], k), mix(a[1], b[1], k), mix(a[2], b[2], k)];
const UP: V3 = [0, 1, 0], AHEAD: V3 = [0, 0, -1], WHITE: V3 = [1, 1, 1];
const AT = Object.fromEntries(SKINS.map((s, i) => [s, i])) as Record<Skin, number>;
// Hair shines a little in the rain.
const HAIR: Trait = [0, 0, 0, 0.5];
// The metres a skin covers where its texels are 3 cm, and those of `shag`.
const SPAN = N * 0.03, STRAND = 0.02;

/** Collects a model's corners; `finish` gives them from `joint`, the place the model turns around. */
function maker() {
  const pos: number[] = [], nor: number[] = [], rgb: number[] = [], tile: number[] = [], trait: number[] = [], index: number[] = [];
  return {
    corner(p: V3, n: V3, c: V3, u: number, v: number, skin: Skin, t: Trait): number {
      pos.push(...p); nor.push(...unit(n)); rgb.push(...c); tile.push(u, v, AT[skin]); trait.push(...t);
      return pos.length / 3 - 1;
    },
    face(a: number, b: number, c: number): void { index.push(a, b, c); },
    finish(joint: V3 = [0, 0, 0]): Model {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos.map((p, i) => p - joint[i % 3]!), 3));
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

/** A hull's rib: its middle, half its width, and how far it reaches from there to the hull's `face` side and to the other. */
type Rib = readonly [at: V3, wide: number, top: number, low: number];
/** A smooth hull over ribs that stand across its path; `face`: about where their tops look; `full`: 1 an ellipse, less is boxier. Both its halves are alike. */
type Form = { ribs: readonly Rib[]; face: V3; full: number };
const stand = (f: Form, i: number, q = 0): { at: V3; up: V3; along: V3 } => {
  const last = f.ribs.length - 1, along = q ? unit(less(f.ribs[i + 1]![0], f.ribs[i]![0])) : unit(less(f.ribs[min(last, i + 1)]![0], f.ribs[max(0, i - 1)]![0]));
  const up: V3 = [0, -along[2], along[1]];
  return { at: q ? between(f.ribs[i]![0], f.ribs[i + 1]![0], q) : f.ribs[i]![0], up: inner(up, f.face) < 0 ? times(up, -1) : up, along };
};
/** A spot on a hull's skin: `s` ribs along it, `a` around it from its low side (-PI/2) over its flank (0) to its top, on the left (-1) or the right, `sunk` metres under the skin. */
function onto(f: Form, s: number, a: number, side: number, sunk = 0): V3 {
  const i = min(f.ribs.length - 2, max(0, floor(s))), q = s - i, A = f.ribs[i]!, B = f.ribs[i + 1]!, { at, up } = stand(f, i, max(q, 1e-6));
  const c = max(0, cos(a)) ** f.full, sn = sin(a), tall = mix(sn > 0 ? A[2] : A[3], sn > 0 ? B[2] : B[3], q) - sunk;
  return plus(plus(at, [side * (mix(A[1], B[1], q) - sunk) * c, 0, 0]), times(up, tall * sign(sn) * abs(sn) ** f.full));
}
/** Where a hull's corner is on its skin, from how far along the hull it is and how far around (both in metres), and half the way around there. */
type Wear = (far: number, around: number, half: number, p: V3) => readonly [number, number];
/** Hair that hangs around a hull, from its top down both sides. */
const flank = (u: number, v: number): Wear => (far, around, half) => [u + far / SPAN, v - (half - around) / SPAN];
/** Hair that hangs straight down a hull that rises, as a neck's: laid on from the side. */
const draped = (u: number, v: number): Wear => (_, around, half, p) => [u + (p[2] + 0.7 * (half - around)) / SPAN, v + p[1] / SPAN];
/** Hair that lies along it, as down a leg. */
const shank = (u: number, v: number): Wear => (far, around) => [u + around / SPAN, v - far / SPAN];
/** A pane of a skin: along the hull from x0 to x1 over `far` metres, around it from y0 to y1. */
const paned = (x0: number, y0: number, x1: number, y1: number, far: number, from = 0): Wear => (at, around, half) => [(x0 + 0.5 + (x1 - x0 - 1) * min(1, max(0, (at + from) / far))) / N, (y0 + 0.5 + (y1 - y0 - 1) * around / half) / N];
/**
 * Draws a hull, `sides` corners to each half of a rib. `caps`: how far past its first and its last rib it closes in a
 * point; 0 leaves that end open, inside something. `tint` by where a corner is and how far up its rib (0 to 1).
 */
function hull(m: Maker, f: Form, sides: number, skin: Skin, wear: Wear, tint: (p: V3, up: number) => V3, caps: readonly [number, number] = [0, 0], feel: Trait = HAIR): void {
  const L = 2 * sides - 2, last = f.ribs.length - 1, at: V3[] = [], mid: V3[] = [], uv: (readonly [number, number])[] = [], faces: [number, number, number][] = [];
  let far = 0, half = 0;
  f.ribs.forEach(([middle, wide, top, low], i) => {
    const { up } = stand(f, i), ring: [number, number][] = [], around = [0];
    if (i) far += long(less(middle, f.ribs[i - 1]![0]));
    for (let k = 0; k < sides; k++) { const a = -PI / 2 + PI * k / (sides - 1), s = sin(a); ring.push([wide * max(0, cos(a)) ** f.full, (s > 0 ? top : low) * sign(s) * abs(s) ** f.full]); }
    for (let k = 1; k < sides; k++) around.push(around[k - 1]! + hypot(ring[k]![0] - ring[k - 1]![0], ring[k]![1] - ring[k - 1]![1]));
    half = around[sides - 1]!;
    for (let j = 0; j < L; j++) {
      const k = j < sides ? j : L - j, [x, y] = ring[k]!;
      at.push(plus(plus(middle, [(j < sides ? -1 : 1) * x, 0, 0]), times(up, y))); mid.push(middle); uv.push(wear(far, around[k]!, half, at[at.length - 1]!));
    }
    if (i) for (let j = 0; j < L; j++) { const a = (i - 1) * L + j, b = (i - 1) * L + (j + 1) % L; faces.push([a, b, b + L], [a, b + L, a + L]); }
  });
  for (const end of [0, 1] as const) {
    if (!caps[end]) continue;
    const i = end ? last : 0, { along } = stand(f, i), tip = plus(f.ribs[i]![0], times(along, (end ? 1 : -1) * caps[end]));
    at.push(tip); mid.push(f.ribs[i]![0]); uv.push(wear(end ? far + caps[1] : -caps[0], end ? half / 2 : 0, end ? half : 1, tip));
    for (let j = 0; j < L; j++) faces.push([i * L + j, i * L + (j + 1) % L, at.length - 1]);
  }
  // Smooth: every corner looks the way its faces do, and out of the hull.
  const n = at.map((): [number, number, number] => [0, 0, 0]);
  for (const [a, b, c] of faces) { const w = cross(less(at[b]!, at[a]!), less(at[c]!, at[a]!)); for (const i of [a, b, c]) { const o = inner(w, less(at[i]!, mid[i]!)) < 0 ? -1 : 1; n[i]![0] += w[0] * o; n[i]![1] += w[1] * o; n[i]![2] += w[2] * o; } }
  const ids = at.map((p, i) => m.corner(p, long(n[i]!) > 1e-12 ? n[i]! : less(p, mid[i]!), tint(p, (i < f.ribs.length * L ? [...Array(L).keys()].map((j) => j < sides ? j : L - j)[i % L]! : sides / 2) / (sides - 1)), uv[i]![0], uv[i]![1], skin, feel));
  for (const [a, b, c] of faces) m.face(ids[a]!, ids[b]!, ids[c]!);
}

/**
 * Fur that hangs: a strip of one of `shag`'s fringes from `roots`, each hanging by what `fall` gives for it and for how
 * far along the strip it is. Lit as the body it hangs on: `out` is its normal there. Its tips sway, a little, and stand
 * in and out by turns, so the strip is no flat sheet.
 */
function fringe(m: Maker, roots: readonly V3[], fall: (p: V3, q: number) => V3, band: Band, out: (p: V3) => V3, tint: V3 = WHITE, sway = 0.2, from = 0, skin: Skin = 'shag'): void {
  let far = from, was = -1;
  roots.forEach((p, i) => {
    if (i) far += long(less(p, roots[i - 1]!)) / STRAND;
    const n = out(p), f = fall(p, i / (roots.length - 1));
    const root = m.corner(p, n, times(tint, 0.74), far / N, (band[0] + band[1] - 0.5) / N, skin, HAIR);
    m.corner(plus(plus(p, f), times(unit(n), (i % 2 ? 0.08 : -0.08) * long(f))), plus(n, times(unit(f), 0.3)), tint, far / N, (band[0] + 0.5) / N, skin, [sway, 0.35, 0, 0.5]);
    if (i) { m.face(was, root, root + 1); m.face(was, root + 1, was + 1); }
    was = root;
  });
}
/** A card that wears one of the squares of `shag`'s top row: `foot` the middle of its lower edge, `up` to the middle of its upper, `side` half its width. */
function caught(m: Maker, what: number, foot: V3, up: V3, side: V3, n: V3, tint: V3 = WHITE): void {
  const u0 = (what * 32 + 1.5) / N, u1 = (what * 32 + 30.5) / N, v0 = 97.5 / N, v1 = 126.5 / N, t: Trait = [0.3, 0.6, 0, 0.4];
  const a = m.corner(less(foot, side), n, tint, u0, v0, 'shag', [0, 0.6, 0, 0.4]), b = m.corner(plus(foot, side), n, tint, u1, v0, 'shag', [0, 0.6, 0, 0.4]);
  const c = m.corner(plus(plus(foot, up), side), n, tint, u1, v1, 'shag', t), d = m.corner(less(plus(foot, up), side), n, tint, u0, v1, 'shag', t);
  m.face(a, b, c); m.face(a, c, d);
}
/** A flat card of four corners, a, b along its v0 edge, wearing a pane of a skin. */
function card(m: Maker, a: V3, b: V3, c: V3, d: V3, skin: Skin, p: Pane, n: V3, tint: V3, t: Trait): void {
  const u0 = (p[0] + 0.5) / N, u1 = (p[2] - 0.5) / N, v0 = (p[1] + 0.5) / N, v1 = (p[3] - 0.5) / N;
  const i = m.corner(a, n, tint, u0, v0, skin, t); m.corner(b, n, tint, u1, v0, skin, t); m.corner(c, n, tint, u1, v1, skin, t); m.corner(d, n, tint, u0, v1, skin, t);
  m.face(i, i + 1, i + 2); m.face(i, i + 2, i + 3);
}
/**
 * A branch along `path`, `wide[i]` thick at each of its points, its skin `around` times around and once every `per`
 * metres along, from `from` on; it closes to a point where it is 0 thick at an end. `feel` by how far along it is.
 */
function limb(m: Maker, path: readonly V3[], wide: readonly number[], sides: number, skin: Skin, tint: V3, around: number, per: number, feel: (u: number) => Trait, from = 0): void {
  const last = path.length - 1, rings: number[][] = [];
  let side: V3 = [1, 0, 0], far = 0;
  for (let i = 0; i <= last; i++) {
    const u = i / last, point = wide[i] === 0, along = unit(less(path[min(last, i + 1)]!, path[max(0, i - 1)]!));
    if (i === 0 && abs(along[0]) > 0.9) side = [0, 0, 1];
    side = unit(less(side, times(along, inner(side, along))));
    const other = cross(along, side);
    if (i) far += long(less(path[i]!, path[i - 1]!));
    rings.push(Array.from({ length: point ? 1 : sides + 1 }, (_, j) => {
      const a = 2 * PI * j / sides, out = plus(times(side, cos(a)), times(other, sin(a)));
      return m.corner(plus(path[i]!, times(out, wide[i]!)), point ? times(along, i ? 1 : -1) : out, tint, from + (point ? 0.5 * around : j / sides * around), far / per, skin, feel(u));
    }));
  }
  for (let i = 0; i < last; i++) for (let j = 0; j < sides; j++) {
    const a = rings[i]!, b = rings[i + 1]!;
    if (b.length === 1 && a.length > 1) m.face(a[j]!, a[j + 1]!, b[0]!);
    else if (a.length === 1 && b.length > 1) m.face(a[0]!, b[j + 1]!, b[j]!);
    else if (a.length > 1) { m.face(a[j]!, a[j + 1]!, b[j + 1]!); m.face(a[j]!, b[j + 1]!, b[j]!); }
  }
}
/**
 * Cloth: its corners in rows, each row from one edge to the other. Smooth, and lit from outside, which is away from
 * what `mid` gives for a corner. `wear`: where on the skin a corner is, by its row and its place in that.
 */
function drape(m: Maker, rows: readonly (readonly V3[])[], skin: Skin, wear: (i: number, j: number) => readonly [number, number], tint: (i: number, j: number) => V3, mid: (p: V3) => V3, feel: Trait): void {
  const wide = rows[0]!.length, at = rows.flat(), n = at.map((): [number, number, number] => [0, 0, 0]), faces: [number, number, number][] = [];
  for (let i = 0; i + 1 < rows.length; i++) for (let j = 0; j + 1 < wide; j++) { const a = i * wide + j; faces.push([a, a + 1, a + wide + 1], [a, a + wide + 1, a + wide]); }
  for (const f of faces) { const w = cross(less(at[f[1]]!, at[f[0]]!), less(at[f[2]]!, at[f[0]]!)); for (const k of f) { const o = inner(w, less(at[k]!, mid(at[k]!))) < 0 ? -1 : 1; n[k]![0] += w[0] * o; n[k]![1] += w[1] * o; n[k]![2] += w[2] * o; } }
  const ids = at.map((p, k) => m.corner(p, n[k]!, tint(floor(k / wide), k % wide), ...wear(floor(k / wide), k % wide), skin, feel));
  for (const [a, b, c] of faces) m.face(ids[a]!, ids[b]!, ids[c]!);
}

// ---- The hart. All of it is laid out as it stands, in metres from the ground between its feet; each part is then given
// from its joint.

const HART = { body: [0, 1.15, 0], neck: [0, 1.22, -0.52], tail: [0, 1.34, 0.82], fore: [-0.235, 1.02, -0.42], hind: [-0.215, 1.08, 0.5], knee: [0, -0.5, 0], hock: [0, -0.5, 0.15], foreHoof: [0, -0.43, 0], hindHoof: [0, -0.49, -0.05] } as const satisfies Omit<Beast['joints'], 'ear'>;
/** Ribs across a path that runs level: z, the height it is widest at, half its width, its top and its underside. */
const level = (rows: readonly (readonly [number, number, number, number, number])[]): Rib[] => rows.map(([z, y, wide, top, low]) => [[0, y, z], wide, top - y, y - low]);
/** Ribs of a leg at `x`: the height, z, half its width, and how far it reaches forward and back. */
const leg = (x: number, rows: readonly (readonly [number, number, number, number, number])[]): Rib[] => rows.map(([y, z, wide, front, back]) => [[x, y, z], wide, front, back]);
/** Ribs along a straight line from `from`: how far along, half the width, up and down; `bow` lifts each off the line. */
const along = (from: V3, dir: V3, up: V3, rows: readonly (readonly [number, number, number, number, number?])[]): Rib[] => rows.map(([s, wide, top, low, bow]) => [plus(plus(from, times(dir, s)), times(up, bow ?? 0)), wide, top, low]);

const TRUNK: Form = { face: UP, full: 0.86, ribs: level([
  [-0.74, 1.12, 0.2, 1.4, 0.88], [-0.56, 1.14, 0.31, 1.61, 0.79], [-0.33, 1.16, 0.355, 1.7, 0.76], [-0.08, 1.14, 0.35, 1.58, 0.78],
  [0.18, 1.15, 0.345, 1.48, 0.84], [0.42, 1.18, 0.33, 1.49, 0.93], [0.62, 1.2, 0.295, 1.46, 1], [0.79, 1.22, 0.2, 1.37, 1.06],
]) };
// The neck rises from deep in the chest, where it is a ball in the body, so it can go all the way down to the grass.
const RISE: V3 = [0, sin(0.62), -cos(0.62)], NAPE: V3 = [0, cos(0.62), sin(0.62)];
const NECK: Form = { face: UP, full: 0.92, ribs: along(HART.neck, RISE, NAPE, [
  [-0.13, 0.16, 0.22, 0.22], [0, 0.2, 0.29, 0.3], [0.18, 0.17, 0.24, 0.26, -0.015], [0.38, 0.135, 0.175, 0.2, -0.03], [0.58, 0.108, 0.135, 0.15, -0.02], [0.74, 0.095, 0.112, 0.125, 0.01], [0.86, 0.088, 0.1, 0.11, 0.04],
]) };
// The head hangs a little from the neck's end: a long face.
const NOSE: V3 = [0, -sin(0.49), -cos(0.49)], BROW: V3 = [0, cos(0.49), -sin(0.49)], POLL: V3 = plus(plus(HART.neck, times(RISE, 0.88)), times(NAPE, 0.045));
const HEAD: Form = { face: UP, full: 0.9, ribs: along(POLL, NOSE, BROW, [[0, 0.106, 0.108, 0.145], [0.08, 0.12, 0.112, 0.145], [0.165, 0.131, 0.112, 0.138], [0.29, 0.094, 0.09, 0.11, 0.008], [0.44, 0.078, 0.075, 0.085, 0.012], [0.56, 0.08, 0.072, 0.082, 0.006], [0.65, 0.066, 0.055, 0.064, -0.006]]) };
const FORE: readonly [Form, Form, Form] = [
  { face: AHEAD, full: 0.95, ribs: leg(HART.fore[0], [[1.24, -0.42, 0.08, 0.12, 0.12], [1.02, -0.42, 0.115, 0.15, 0.16], [0.84, -0.42, 0.095, 0.115, 0.125], [0.68, -0.42, 0.074, 0.085, 0.085], [0.57, -0.42, 0.064, 0.07, 0.066], [0.52, -0.42, 0.07, 0.08, 0.07], [0.47, -0.42, 0.058, 0.064, 0.058]]) },
  { face: AHEAD, full: 1, ribs: leg(HART.fore[0], [[0.52, -0.42, 0.057, 0.062, 0.058], [0.4, -0.42, 0.046, 0.05, 0.05], [0.2, -0.42, 0.043, 0.047, 0.05], [0.115, -0.42, 0.053, 0.056, 0.062], [0.07, -0.42, 0.05, 0.06, 0.052]]) },
  { face: AHEAD, full: 0.9, ribs: leg(HART.fore[0], [[0.085, -0.42, 0.056, 0.066, 0.054], [0, -0.42, 0.07, 0.105, 0.058]]) },
];
const HIND: readonly [Form, Form, Form] = [
  { face: AHEAD, full: 0.95, ribs: leg(HART.hind[0], [[1.27, 0.5, 0.09, 0.16, 0.14], [1.08, 0.5, 0.125, 0.21, 0.18], [0.92, 0.52, 0.11, 0.185, 0.14], [0.78, 0.57, 0.085, 0.115, 0.1], [0.66, 0.62, 0.066, 0.076, 0.072], [0.58, 0.65, 0.066, 0.07, 0.082], [0.53, 0.655, 0.055, 0.06, 0.064]]) },
  { face: AHEAD, full: 1, ribs: leg(HART.hind[0], [[0.58, 0.65, 0.055, 0.06, 0.062], [0.44, 0.64, 0.045, 0.05, 0.052], [0.2, 0.615, 0.043, 0.047, 0.05], [0.115, 0.605, 0.053, 0.056, 0.062], [0.07, 0.6, 0.05, 0.06, 0.052]]) },
  { face: AHEAD, full: 0.9, ribs: leg(HART.hind[0], [[0.085, 0.6, 0.056, 0.066, 0.054], [0, 0.6, 0.07, 0.105, 0.058]]) },
];
const DROOP: V3 = [0, -sin(0.6), cos(0.6)];
const DOCK: Form = { face: UP, full: 1, ribs: along(HART.tail, DROOP, [0, cos(0.6), sin(0.6)], [[-0.07, 0.05, 0.045, 0.045], [0.04, 0.055, 0.05, 0.05], [0.14, 0.045, 0.04, 0.04], [0.22, 0.026, 0.022, 0.022]]) };

// What is laid over the coat: pale under the belly, darker toward the back and along it, and dark down the legs.
const pelt = (_p: V3, up: number): V3 => between([2.1, 2.02, 1.88], times([1, 0.98, 0.95], up > 0.96 ? 0.62 : mix(1.08, 0.84, smooth(0.45, 0.95, up))), smooth(0.08, 0.34, up));
/** And around the tail, on the trunk and the thighs behind, a pale patch, which the others see when one runs. */
const hide = (p: V3, up: number, by = pelt(p, up)): V3 => between(by, [2.9, 2.85, 2.75], 0.9 * smooth(0.58, 0.7, p[2]) * smooth(0.95, 0.75, up) * smooth(0.72, 0.9, p[1]));
const sock = (p: V3): V3 => times([0.92, 0.9, 0.9], mix(0.56, 0.84, smooth(0.1, 0.6, p[1])));
/** Looks out from the animal's middle line, and a little up. */
const outward = (p: V3): V3 => unit([p[0] * 2.4, 0.45, 0]);
const span = (n: number, from: number, to: number): number[] => Array.from({ length: n }, (_, i) => mix(from, to, i / (n - 1)));

function hartBody(): Model {
  const m = maker();
  hull(m, TRUNK, 9, 'coat', flank(0.1, 0.62), hide, [0.07, 0.07]);
  // Under the belly: one curtain along its middle, long at the chest, and a skirt to each side of it.
  const under = (q: number) => mix(0.36, 0.16, q ** 0.8);
  fringe(m, span(8, 0.3, 6.6).map((s) => onto(TRUNK, s, -PI / 2, 1, 0.07)), (_, q) => [0, -under(q) * (0.9 + 0.2 * sin(q * 9)), 0], FRINGE.mane, () => [0.5, 0.3, 0], [0.86, 0.84, 0.8]);
  for (const side of [-1, 1]) {
    fringe(m, span(8, 0.5, 6.8).map((s) => onto(TRUNK, s, -0.95, side, 0.04)), (_, q) => [side * 0.07, -under(q) * 0.72, 0.03], FRINGE.belly, outward, [0.92, 0.9, 0.86], 0.2, side * 17 + 40);
    fringe(m, span(8, 0.4, 6.7).map((s) => onto(TRUNK, s, -0.5, side, 0.03)), (_, q) => [side * 0.09, -under(q) * (0.5 + 0.12 * sin(q * 14)), 0.04], FRINGE.wisps, outward, [1.04, 1.02, 0.97], 0.16, side * 9 + 93);
  }
  // Across it, so it is shaggy from the front and from behind as well.
  for (const [s, hangs, band] of [[1.2, 0.4, FRINGE.mane], [2.6, 0.3, FRINGE.belly], [4.1, 0.24, FRINGE.belly], [5.6, 0.2, FRINGE.wisps]] as const) {
    fringe(m, [-1.05, -1.3, -PI / 2, -1.3, -1.05].map((a, i) => onto(TRUNK, s, a, i < 2 ? -1 : 1, 0.05)), (p) => [p[0] * 0.25, -hangs * (1 - abs(p[0])), 0], band, () => [0, 0.3, s < 3 ? -1 : 1], [0.85, 0.83, 0.8], 0.2, s * 37);
  }
  // The chest's bib, around its front.
  fringe(m, [[-0.1, -1], [-0.75, -1], [-1.3, -1], [-PI / 2, 1], [-1.3, 1], [-0.75, 1], [-0.1, 1]].map(([a, side]) => onto(TRUNK, 0.35, a!, side!, 0.05)), (p) => [p[0] * 0.3, -0.42 + 0.5 * abs(p[0]), -0.07], FRINGE.mane, (p) => unit([p[0] * 2, 0.3, -1]), [0.95, 0.93, 0.88], 0.2, 9);
  // A crest over the withers, which the neck's goes on from.
  fringe(m, span(5, 0.5, 3.2).map((s) => onto(TRUNK, s, PI / 2, 1, 0.04)), (_, q) => [0, 0.11 - 0.04 * q, 0.06], FRINGE.short, () => [0.5, 0.8, 0], [0.8, 0.78, 0.74], 0.25, 77);
  // What is caught on its back, before and behind where a friend's blanket lies.
  caught(m, CAUGHT.moss, onto(TRUNK, 2.2, 1.25, -1, 0.03), [-0.03, 0.15, 0], [0, 0, 0.1], [-0.4, 1, 0]);
  caught(m, CAUGHT.leaves, onto(TRUNK, 5.85, 1.05, 1, 0.02), [0.07, 0.1, 0.02], [0.02, 0, 0.09], [0.5, 1, 0], [1.1, 1, 0.9]);
  caught(m, CAUGHT.beard, onto(TRUNK, 5.3, 0.75, -1, 0.02), [-0.04, -0.2, 0], [0, 0, 0.1], [-1, 0.5, 0]);
  return m.finish(HART.body);
}

function hartNeck(): Model {
  const m = maker();
  hull(m, NECK, 7, 'coat', draped(0.55, 0.3), (p, up) => times(pelt(p, up), 0.96), [0.12, 0.05]);
  hull(m, HEAD, 8, 'hartFace', paned(0, 0, 96, 64, 0.765, 0.07), () => WHITE, [0.07, 0.04]);
  // The mane: a curtain under the throat, one to each side of it, and a crest that stands along the nape.
  const hang = (q: number) => mix(0.44, 0.2, q);
  fringe(m, span(7, 1.1, 5.6).map((s) => onto(NECK, s, -PI / 2, 1, 0.06)), (_, q) => [0, -hang(q), -0.1 * hang(q)], FRINGE.mane, () => [0.6, 0.3, -0.2], [0.9, 0.88, 0.84], 0.22, 50);
  for (const side of [-1, 1]) {
    fringe(m, span(6, 0.9, 5.4).map((s) => onto(NECK, s, -0.8, side, 0.04)), (_, q) => [side * 0.08, -hang(q) * 0.82, -0.04], FRINGE.belly, outward, WHITE, 0.2, side * 13 + 30);
    fringe(m, span(5, 1.2, 5).map((s) => onto(NECK, s, -0.15, side, 0.03)), (_, q) => [side * 0.07, -hang(q) * 0.6, -0.02], FRINGE.wisps, outward, [1.04, 1.02, 0.97], 0.15, side * 29 + 60);
    // The cheek's ruff.
    fringe(m, span(3, 0, 2.6).map((s) => onto(HEAD, s, -0.75, side, 0.02)), () => [side * 0.03, -0.13, 0.05], FRINGE.short, outward, [1.05, 1.03, 0.98], 0.15, side * 7 + 20);
  }
  fringe(m, span(7, 1.4, 6).map((s) => onto(NECK, s, PI / 2, 1, 0.04)), (_, q) => [0, 0.1 - 0.03 * q, 0.07], FRINGE.short, () => [0.5, 0.8, 0], [0.8, 0.78, 0.74], 0.25, 3);
  // A beard under the jaw, and a lock between the ears.
  fringe(m, span(4, 1.6, 4.6).map((s) => onto(HEAD, s, -PI / 2, 1, 0.02)), (_, q) => [0, -0.15 + 0.07 * q, 0.04], FRINGE.short, () => [0.6, 0.2, -0.3], [1.06, 1.04, 1], 0.25, 64);
  fringe(m, [-1, 0, 1].map((x) => plus(onto(HEAD, 0.15, PI / 2 - 0.5 * abs(x), x || 1, 0.015), [0, 0, 0])), (p) => plus(times(NOSE, 0.12), [p[0] * 0.3, 0.02, 0]), FRINGE.tuft, () => [0, 0.8, -0.5], [0.85, 0.83, 0.78], 0.25, 90);
  return m.finish(HART.neck);
}
// The ears: out to the sides and a little back, hollow to the front; what one sees from behind is fur. They turn, each
// for itself, so each is a part of its own, around its root.
const EAR = onto(HEAD, 0.3, 0.95, -1, 0.02);
function hartEar(): Model {
  const m = maker(), side = -1;
  const to = times(unit([side * 0.8, 0.42, 0.42]), 0.27), wide = times(unit(cross(to, [0, 0.25, -1])), 0.075 * side), back: V3 = [0, -0.012, 0.02], n = unit([side * 0.3, 0.5, -0.8]);
  for (const [pane, off, tint] of [[[96, 0, 128, 64], [0, 0, 0], WHITE], [[96, 64, 128, 128], back, [0.9, 0.88, 0.84]]] as const) {
    const a = plus(less(EAR, wide), off), b = plus(plus(EAR, wide), off);
    card(m, a, b, plus(b, to), plus(a, to), 'hartFace', pane, n, tint, [0.08, 0.3, 0, 0.4]);
  }
  return m.finish(EAR);
}

// The pods' own light, as on the lantern trees, and the bark's tone. A pod cannot swing: it hangs a little forward, between
// what would be right for a head carried high and for one at the grass.
const HANG: V3 = [0, -cos(0.35), -sin(0.35)];
const POD: V3 = [1, 0.8, 0.5], HUSK: V3 = [0.25, 0.16, 0.07], PALE_BARK: V3 = [0.9, 0.87, 0.8];
/** A pod on its `string` under `from`, 0.2 m long at `size` 1. */
function hung(m: Maker, from: V3, string: number, size: number): void {
  const low = plus(from, times(HANG, string));
  card(m, plus(low, [-0.006, 0, 0]), plus(low, [0.006, 0, 0]), plus(from, [0.006, 0.01, 0]), plus(from, [-0.006, 0.01, 0]), 'plain', [0, 0, 2, 2], [0, 0.3, -1], HUSK, [0.2, 0, 0, 0.3]);
  limb(m, [0.2, 0.115, 0.04, 0].map((d): V3 => plus(low, times(HANG, d * size))), [0, 0.062 * size, 0.04 * size, 0], 5, 'pod', POD, 1, 0.2 * size, (u) => [0.2, 0.5, u > 0.7 ? 0.15 : 1, 0.3]);
}
/**
 * The crown's two boughs as they grew from the head, kinked and forked as a lantern tree's, the left one first: the beam,
 * its forks (one over the brow, one out to the side, one up behind, one before the top), the ends pods hang from in
 * their order, and the pods of those that carry one.
 */
const BOUGHS = (() => {
  const roll = dice(40);
  return ([-1, 1] as const).map((side) => {
    // No two alike: the right one is the taller.
    const foot = onto(HEAD, 0.75, 1.1, side, 0.03), k = side > 0 ? 1.08 : 0.96, j = (): number => (roll() - 0.5) * 0.05;
    const at = (x: number, y: number, z: number): V3 => plus(foot, [side * (x * k + j()), y * k + j(), z * k + j()]);
    const beam = [foot, at(0.09, 0.14, 0.1), at(0.27, 0.25, 0.27), at(0.33, 0.46, 0.34), at(0.27, 0.66, 0.36), at(0.33, 0.8, 0.44)];
    const forks: [V3, V3[], number][] = [
      [beam[1]!, [at(0.12, 0.32, -0.02), at(0.08, 0.47, -0.1)], 0.021],
      [beam[2]!, [at(0.45, 0.3, 0.36), at(0.58, 0.46, 0.38)], 0.022],
      [beam[3]!, [at(0.42, 0.6, 0.5), at(0.52, 0.72, 0.56)], 0.018],
      [beam[4]!, [at(0.18, 0.8, 0.26), at(0.13, 0.93, 0.22)], 0.014],
    ];
    // Pods under the ends, three to a bough at most.
    const ends = [forks[1]![1][1]!, beam[5]!, forks[0]![1][1]!, forks[2]![1][1]!];
    const pods = ends.slice(0, side > 0 ? 3 : 2).map((_, i) => { const size = 0.95 + 0.2 * roll() - 0.05 * i; return { size, string: 0.04 + 0.05 * roll() }; });
    return { side, beam, forks, ends, pods };
  });
})();
/** The crown: the boughs, pods hanging from their ends, a few leaves it still wears, and lichen. */
function hartCrown(): Model {
  const m = maker(), wood = (): Trait => [0, 0, 0, 0.4];
  const bough = (path: readonly V3[], thick: readonly number[]) => limb(m, path, thick, path.length > 4 ? 5 : 4, 'paleBark', PALE_BARK, 0.16, 1.9, wood);
  for (const { side, beam, forks, ends, pods } of BOUGHS) {
    bough(beam, [0.04, 0.034, 0.029, 0.023, 0.016, 0]);
    for (const [from, path, thick] of forks) bough([from, ...path], [thick, thick * 0.75, 0]);
    pods.forEach(({ size, string }, i) => hung(m, plus(ends[i]!, [0, 0.01, 0]), string, size));
    caught(m, CAUGHT.leaves, forks[2]![1][0]!, [side * 0.12, 0.2, -0.03], [0.02, 0, 0.1], [side, 0.6, 0], [1.1, 1, 0.9]);
    caught(m, CAUGHT.beard, between(beam[2]!, beam[3]!, side > 0 ? 0.3 : 0.7), [0, -0.2, 0], [side * 0.03, 0, 0.09], [side, 0.5, 0]);
    if (side > 0) caught(m, CAUGHT.leaves, forks[3]![1][0]!, [-0.05, 0.17, -0.1], [0.09, 0, 0.03], [0, 0.6, -1], [1.05, 1, 0.9]);
    else caught(m, CAUGHT.sprig, forks[0]![1][0]!, [-0.03, 0.17, -0.1], [0.08, 0, 0.02], [0, 0.6, -1]);
  }
  return m.finish(HART.neck);
}

/** A leg's three parts: `forms` its upper part, its cannon and the hoof; `bend`, where the cannon hangs, and `pastern`, where the hoof turns under it. */
function hartLeg(forms: readonly [Form, Form, Form], joint: V3, bend: V3, pastern: V3, hind: boolean): [Model, Model, Model] {
  const upper = maker(), lower = maker(), foot = maker(), [thigh, shin, hoof] = forms, x = joint[0];
  hull(upper, thigh, 5, 'coat', shank(hind ? 0.3 : 0.7, 0.9), (p, up) => hide(p, 0.5 + 0.3 * up, times(pelt(p, 0.5 + 0.3 * up), mix(0.86, 1, smooth(0.55, 1, p[1])))), [0.08, 0.035]);
  // Feathers behind it and on its outer side.
  const back = hind ? 0.24 : 0.19;
  fringe(upper, span(4, 1.2, 5).map((s) => onto(thigh, s, -PI / 2, 1, 0.03)), (_, q) => [0, -back * (1 - 0.4 * q), 0.07], FRINGE.short, () => [-0.6, 0.3, 0.6], [0.86, 0.84, 0.8], 0.2, hind ? 40 : 0);
  fringe(upper, span(4, 0.9, 4.3).map((s) => onto(thigh, s, hind ? 0.5 : 0.2, -1, 0.02)), (_, q) => [-0.045, -0.2 + 0.07 * q, 0.03], FRINGE.thin, () => [-1, 0.4, 0], WHITE, 0.16, hind ? 75 : 21);
  hull(lower, shin, 4, 'coat', shank(hind ? 0.1 : 0.45, 0.55), sock, [0.045, 0]);
  hull(foot, hoof, 4, 'hartFace', paned(0, 64, 32, 96, 0.085), () => [0.9, 0.9, 0.9], [0, 0.004], [0, 0, 0, 0.8]);
  // The tuft over the hoof, all around, and a few hairs down the shin's back.
  const z = shin.ribs[3]![0][2];
  fringe(lower, [0, 1, 2, 3, 4, 5, 6].map((i): V3 => [x + cos(i * PI / 3) * 0.05, 0.13, z + sin(i * PI / 3) * 0.055]), (p) => [(p[0] - x) * 0.7, -0.115, (p[2] - z) * 0.7], FRINGE.tuft, (p) => unit([p[0] - x, 0.02, p[2] - z]), [1, 0.97, 0.9], 0.12, hind ? 30 : 0);
  fringe(lower, span(3, 0.3, 2.8).map((s) => onto(shin, s, -PI / 2, 1, 0.012)), () => [0, -0.07, 0.05], FRINGE.fluff, () => [-0.6, 0.3, 0.6], [0.7, 0.68, 0.64], 0.12, hind ? 9 : 50);
  return [upper.finish(joint), lower.finish(plus(joint, bend)), foot.finish(plus(plus(joint, bend), pastern))];
}

function hartTail(): Model {
  const m = maker();
  hull(m, DOCK, 4, 'coat', shank(0.2, 0.4), (p, up) => pelt(p, 0.4 + 0.6 * up), [0.03, 0.03]);
  for (const side of [-1, 0, 1]) fringe(m, span(3, 0.6, 3).map((s) => onto(DOCK, s, side ? -0.3 : -PI / 2, side || 1, 0.015)), (_, q) => plus(times(DROOP, 0.07 + 0.06 * q), [side * 0.03, -0.09, 0]), FRINGE.short, () => unit([side, 0.3, 0.6]), side ? [0.9, 0.88, 0.84] : [1.15, 1.12, 1.05], 0.25, side * 20 + 40);
  return m.finish(HART.tail);
}

// ---- What a hart wears that has a friend among the wayfarers. Laid out on the hart as it stands, and given from the
// joint of the part it lies on, so it is hung as that is.

/** How many ribs along the trunk a place at `z` is. */
const ribAt = (z: number): number => { let i = 0; while (i < TRUNK.ribs.length - 2 && TRUNK.ribs[i + 1]![0][2] < z) i++; return i + (z - TRUNK.ribs[i]![0][2]) / (TRUNK.ribs[i + 1]![0][2] - TRUNK.ribs[i]![0][2]); };
// Wool drinks the rain; a rope shines a little in it. Bast is the paler. A plait's skin goes once up it in so many metres.
const WOOLLY: Trait = [0, 0, 0, 0.2], ROPE = (): Trait => [0, 0, 0, 0.5], BAST: V3 = [1, 0.97, 0.9], PLAIT = 0.56;
/**
 * The blanket: thick wool over the withers and the back. In front it is folded back on itself, where the hart's crest
 * is under it: it lies double there and ends in a step, behind which one sits. Down each flank it hangs a hand's
 * breadth or two, in soft folds, to a fringe. A girth of plaited bast holds it, from a peg of wood on either side.
 */
function hartBlanket(): Model {
  const m = maker();
  // Around the back from its ridge, as far as the blanket lies on it: where the flank turns under, it hangs.
  const around = [PI / 2, 1.1, 0.7, 0.32, 0], J = around.length + 1, FOLD = 4;
  // From the front: where along the back, how thick it lies on the ridge, how far it hangs. The first is the fold's
  // underside and the last the rear edge: both tucked in.
  const rows = [[-0.225, 0, 0.13], [-0.243, 0.04, 0.14], [-0.21, 0.084, 0.15], [-0.08, 0.08, 0.165], [0.05, 0.072, 0.15], [0.056, 0.032, 0.15], [0.17, 0.03, 0.175], [0.3, 0.03, 0.15], [0.41, 0.03, 0.125], [0.452, 0.026, 0.085], [0.464, 0, 0.075]] as const;
  const grid = rows.map(([z, thick, hangs], i) => Array.from({ length: 2 * J + 1 }, (_, c): V3 => {
    const side = c < J ? -1 : 1, k = abs(c - J), on = onto(TRUNK, ribAt(z), around[min(k, 4)]!, side, -thick * mix(1, 0.7, min(k, 4) / 4) - 0.004 * hash(i, c, 43));
    // What hangs does so in folds, a hand apart: in and out along the hem, which is nowhere as low as beside it.
    const fold = 0.024 * sin(z * 26 + side), down = hangs * (1 + 0.2 * sin(z * 19 + side * 2));
    return k < 5 ? on : plus(on, k === 5 ? [side * (0.012 + 0.45 * fold), -0.5 * down, 0] : [side * (0.03 + fold), -down, 0.014 * sin(z * 11 + side)]);
  }));
  // The weave runs up from the hems; on the fold it runs from its free edge forward, so the band of diamonds lies across the back there.
  const far = (a: V3, b: V3) => long(less(a, b)), at = (metres: number) => (0.5 + metres / STRAND) / N;
  const up = grid.map((row) => { const d = row.map(() => 0); for (let c = 1; c <= J; c++) { d[c] = d[c - 1]! + far(row[c]!, row[c - 1]!); d[2 * J - c] = d[2 * J - c + 1]! + far(row[2 * J - c]!, row[2 * J - c + 1]!); } return d; });
  const across = grid[FOLD]!.map((_, c, row) => row.slice(1, c + 1).reduce((sum, p, k) => sum + far(p, row[k]!), 0));
  const back = (i: number, c: number) => { let d = 0; for (let r = i; r < FOLD; r++) d += far(grid[r]![c]!, grid[r + 1]![c]!); return d; };
  drape(m, grid.slice(0, FOLD + 2), 'wool', (i, c) => [at(across[c]!), at(i > FOLD ? 0 : back(i, c))], () => WHITE, () => [0, 1.15, -0.08], WOOLLY);
  drape(m, grid.slice(FOLD + 1), 'wool', (i, c) => [at(rows[i + FOLD + 1]![0] + 2), at(up[i + FOLD + 1]![c]!)], () => WHITE, () => [0, 1.15, 0.25], WOOLLY);
  for (const c of [0, 2 * J]) fringe(m, grid.slice(1, 10).map((row) => row[c]!), () => [(c ? 1 : -1) * 0.012, -0.075, 0], WOOL.fringe, outward, WHITE, 0, c ? 31 : 0, 'wool');
  // The girth: down the blanket's outside from its peg, under at the hem, and around the belly.
  const zg = -0.05, s = ribAt(zg), held = (c: number, out: number, down = 0): V3 => { const p = between(grid[3]![c]!, grid[4]![c]!, (zg - rows[3][0]) / (rows[4][0] - rows[3][0])); return [p[0] + sign(p[0]) * out, p[1] - down, zg]; };
  const under = [-0.5, -0.95, -1.32].map((a) => onto(TRUNK, s, a, -1, -0.022)), right = ([x, y, z]: V3): V3 => [-x, y, z];
  const girth = [plus(held(1, 0.02), [0, 0.02, 0]), held(1, 0.022), held(0, 0.024, 0.012), ...under, onto(TRUNK, s, -PI / 2, 1, -0.022), ...[...under].reverse().map(right), held(2 * J, 0.024, 0.012), held(2 * J - 1, 0.022), plus(held(2 * J - 1, 0.02), [0, 0.02, 0])];
  limb(m, girth, girth.map((_, i) => i % (girth.length - 1) ? 0.019 : 0), 4, 'trim', BAST, TRIM.around, PLAIT, ROPE, TRIM.bast);
  for (const c of [1, 2 * J - 1]) {
    const peg = held(c, 0.034);
    limb(m, [-0.055, -0.045, 0.045, 0.055].map((z): V3 => plus(peg, [0, 0, z])), [0, 0.011, 0.011, 0], 4, 'paleBark', [0.6, 0.5, 0.38], 0.16, 1.9, () => [0, 0, 0, 0.4]);
  }
  return m.finish(HART.body);
}

/**
 * The collar: moss rope, plaited, around the neck's foot. It rests on the nape before the withers and hangs low and
 * loose under the throat. On top a grip of bast stands over the crest, for a rider's hand; at either shoulder a pod
 * hangs from it, so one that has no crown is found at night too; a ribbon in the friend's colour, young leaves, moss.
 */
function hartCollar(): Model {
  const m = maker(), axis = plus(HART.neck, times(RISE, 0.42));
  // So far around from the nape, down the right side and up the left, and so far out from the rope's middle.
  const lies = (t: number, out = 0): V3 => { const a = PI / 2 - min(t, 2 * PI - t), low = (1 - sin(a)) / 2; return onto(NECK, mix(2.8, 2.38, low), a, t > PI ? -1 : 1, -0.022 - 0.04 * low * low - out); };
  const ring = Array.from({ length: 13 }, (_, k) => lies(k / 12 * 2 * PI));
  limb(m, ring, ring.map(() => 0.022), 4, 'trim', WHITE, TRIM.around, PLAIT, ROPE, TRIM.moss);
  // The grip: an arch over the nape that leans back toward the withers.
  const lean = unit([0, 0.78, 0.62]), feet = [lies(0.3, -0.01), lies(2 * PI - 0.3, -0.01)] as const, top = plus(lies(0), times(lean, 0.13));
  limb(m, [feet[0], plus(plus(feet[0], times(lean, 0.085)), [-0.006, 0, 0]), top, plus(plus(feet[1], times(lean, 0.085)), [0.006, 0, 0]), feet[1]], [0.014, 0.014, 0.014, 0.014, 0.014], 4, 'trim', BAST, TRIM.around, PLAIT, ROPE, TRIM.bast);
  // The pods, out on the flanks of the neck, where its mane does not hang before them.
  for (const [t, size] of [[PI / 2 - 0.1, 1.14], [1.5 * PI + 0.16, 1.04]] as const) hung(m, plus(lies(t, 0.034), [0, -0.012, 0]), 0.045, size);
  // The ribbon, knotted around the rope on the left: two ends down the neck before it, one shorter.
  const knot = 2 * PI - 0.72, along = times(RISE, 0.024);
  for (const tail of [[[2.96, 0.42], [3.06, -0.02]], [[3.16, 0.6], [3.34, 0.28]]] as const) {
    const path = [lies(knot, 0.016), ...tail.map(([ribs, a]) => onto(NECK, ribs, a, -1, -0.03))];
    drape(m, path.map((p) => [less(p, along), plus(p, along)]), 'wool', (i, j) => [(WOOL.ribbon[0] + 0.5 + 7 * j) / N, (WOOL.ribbon[3] - 0.5 - 15.5 * i) / N], () => WHITE, () => axis, [0, 0.2, 0, 0.2]);
  }
  // Two young leaves stuck under it on the right, and moss that grows on it.
  const sprig = lies(0.62, 0.01), stands = times(unit([0.5, 0.45, 0.75]), 0.14), wide = times(unit(cross(stands, [1, 0.5, 0])), 0.055);
  card(m, less(sprig, wide), plus(sprig, wide), plus(plus(sprig, wide), stands), plus(less(sprig, wide), stands), 'trim', TRIM.pair, [1, 0.6, 0], [0.82, 0.86, 0.8], [0, 0.6, 0, 0.4]);
  caught(m, CAUGHT.moss, lies(2 * PI - 1.9, -0.005), [-0.07, 0.03, -0.02], [0, 0.03, 0.05], [-1, 0.4, 0]);
  caught(m, CAUGHT.moss, lies(1.25, -0.005), [0.05, 0.06, 0.02], [0, 0.03, -0.05], [1, 0.5, 0]);
  return m.finish(HART.neck);
}

/** The crown in bloom: pods on the ends that had none, sprays of small pale blossoms along the boughs, young leaves at their tips. */
function hartBloom(): Model {
  const m = maker(), roll = dice(44), petal: Trait = [0, 0.7, 0.05, 0.3], green: Trait = [0, 0.7, 0, 0.4];
  /** One of `trim`'s squares, from its stalk at `foot`, `up` long and `wide`, seen best from where `n` looks. */
  const sprig = (pane: Pane, foot: V3, up: V3, wide: number, n: V3, t: Trait) => { const side = times(unit(cross(up, n)), wide / 2); card(m, less(foot, side), plus(foot, side), plus(plus(foot, side), up), plus(less(foot, side), up), 'trim', pane, n, WHITE, t); };
  const on = (from: V3, to: V3, far: number): V3 => times(unit(less(to, from)), far);
  for (const { side, beam, forks, ends, pods } of BOUGHS) {
    ends.slice(pods.length).forEach((end) => hung(m, plus(end, [0, 0.01, 0]), 0.04 + 0.05 * roll(), 0.9 + 0.2 * roll()));
    const [brow, out, , last] = forks.map(([, path]) => path) as [V3[], V3[], V3[], V3[]];
    // The two fullest sprays are two cards that cross, so they are there from every side.
    for (const n of [[side, 0.3, 0.4], [-0.4 * side, 0.3, 1]] as const) sprig(TRIM.bloom, last[1]!, on(last[0]!, last[1]!, 0.19), 0.17, n, petal);
    for (const n of [[side * 0.2, 0.4, 1], [side, 0.4, -0.2]] as const) sprig(TRIM.blooms, between(beam[3]!, beam[4]!, 0.55), [side * 0.13, 0.13, 0.03], 0.17, n, petal);
    sprig(TRIM.blooms, out[0]!, [side * 0.05, 0.17, 0.02], 0.16, [side * 0.3, 0.3, -1], petal);
    sprig(TRIM.bloom, beam[2]!, [-side * 0.04, 0.16, -0.06], 0.15, [side, 0.4, 0.2], petal);
    sprig(TRIM.leaves, beam[5]!, on(beam[4]!, beam[5]!, 0.16), 0.13, [side, 0.5, 0], green);
    sprig(TRIM.leaves, brow[1]!, on(brow[0]!, brow[1]!, 0.14), 0.12, [side * 0.3, 0.5, -1], green);
    sprig(TRIM.leaves, out[1]!, on(out[0]!, out[1]!, 0.15), 0.12, [0, 0.5, -1], green);
  }
  return m.finish(HART.neck);
}

/** A pod picked, as it hangs from the hand by its stalk: fuller than one on a crown, and brighter. */
function pickedPod(): Model {
  const m = maker();
  limb(m, [[0, 0, 0], [0.005, -0.02, 0.003], [0, -0.042, 0]], [0.0045, 0.0035, 0.006], 3, 'plain', HUSK, 1, 1, () => [0, 0, 0, 0.3]);
  limb(m, [0.16, 0.136, 0.104, 0.064, 0.04].map((d): V3 => [0, -d, 0]), [0, 0.025, 0.038, 0.028, 0], 6, 'pod', times(POD, 1.25), 1, 0.12, (u) => [0, 0.5, u > 0.7 ? 0.15 : 1, 0.3]);
  return m.finish();
}

function hart(): Beast {
  return { body: hartBody(), neck: hartNeck(), crown: hartCrown(), worn: { back: hartBlanket(), neck: hartCollar(), crown: hartBloom() }, ear: hartEar(), fore: hartLeg(FORE, HART.fore, HART.knee, HART.foreHoof, false), hind: hartLeg(HIND, HART.hind, HART.hock, HART.hindHoof, true), tail: hartTail(), joints: { ...HART, ear: less(EAR, HART.neck) } as Beast['joints'] };
}

// ---- The hare, as it sits.

// Its joints: the head on the trunk, the ear's root, the shoulder and the paw under it, the hip, and under that the heel
// and the toes of the long foot.
const HARE = { head: [0, 0.19, -0.15], ear: [-0.022, 0.25, -0.18], shoulder: [0, 0.1, -0.12], paw: [0, 0.02, -0.14], hip: [0, 0.095, 0.075], heel: [0, 0.025, 0.12], toes: [0, 0.02, -0.03] } as const;
function hare(): Beasts['hare'] {
  const body = maker(), skull = maker(), lug = maker(), arms = maker(), thighs = maker(), feet = maker(), fur = (p: V3): V3 => WHITE;
  const trunk: Form = { face: UP, full: 0.95, ribs: level([[-0.16, 0.125, 0.045, 0.18, 0.075], [-0.09, 0.11, 0.068, 0.188, 0.04], [0, 0.105, 0.085, 0.215, 0.02], [0.09, 0.1, 0.09, 0.225, 0.015], [0.165, 0.085, 0.06, 0.16, 0.025]]) };
  hull(body, trunk, 5, 'hare', paned(63, 0, 0, 64, 0.425, 0.05), fur, [0.05, 0.03]);
  const face: V3 = [0, -0.15, -0.99], head: Form = { face: UP, full: 0.95, ribs: along([0, 0.218, -0.165], face, [0, 0.99, -0.15], [[0, 0.043, 0.042, 0.045], [0.05, 0.047, 0.042, 0.045], [0.1, 0.034, 0.03, 0.034], [0.135, 0.022, 0.018, 0.022]]) };
  hull(skull, head, 4, 'hare', paned(64, 0, 96, 64, 0.18, 0.03), fur, [0.03, 0.015]);
  // A round neck about the joint it turns on, so that no way of holding its head leaves a gap.
  hull(skull, { face: UP, full: 1, ribs: level([[-0.195, 0.19, 0.043, 0.048, 0.048], [-0.15, 0.182, 0.054, 0.056, 0.056], [-0.11, 0.178, 0.043, 0.044, 0.044]].map(([z, y, wide, top, low]) => [z!, y!, wide!, y! + top!, y! - low!])) }, 4, 'hare', paned(63, 0, 0, 64, 0.425, 0.05), fur, [0, 0.02]);
  // The ears, long, up and a little apart; a pale scut; the forelegs, set down before it.
  for (const side of [-1, 1]) {
    const root: V3 = [side * 0.022, 0.25, -0.18], to: V3 = [side * 0.04, 0.16, 0.055], wide: V3 = [0.027, 0, side * 0.009];
    if (side < 0) card(lug, less(root, wide), plus(root, wide), plus(plus(root, wide), to), plus(less(root, wide), to), 'hare', [96, 0, 128, 64], [side * 0.3, 0.2, -1], WHITE, [0.1, 0.4, 0, 0.3]);
    hull(arms, { face: AHEAD, full: 1, ribs: leg(side * 0.042, [[0.1, -0.12, 0.02, 0.02, 0.02], [0.02, -0.14, 0.016, 0.03, 0.014]]) }, 3, 'hare', paned(64, 127, 96, 80, 0.1), fur, [0, 0.015]);
  }
  hull(body, { face: UP, full: 1, ribs: level([[0.175, 0.1, 0.03, 0.135, 0.07], [0.22, 0.11, 0.022, 0.135, 0.085]]) }, 3, 'hare', paned(100, 70, 120, 90, 0.06), () => [1.1, 1.1, 1.1], [0, 0.02]);
  // The heather on its back: three cards that cross.
  for (let i = 0; i < 3; i++) {
    const a = i * 1.05 + 0.3, side: V3 = [cos(a) * 0.085, 0, sin(a) * 0.085], foot: V3 = [0, 0.185, 0.03 + (i - 1) * 0.03], up: V3 = [sin(a) * 0.02, 0.15, (i - 1) * 0.03];
    card(body, less(foot, side), plus(foot, side), plus(plus(foot, up), side), plus(less(foot, side), up), 'hare', [0, 64, 64, 128], [0, 1, 0], WHITE, [0.4, 0.6, 0, 0.4]);
  }
  // The hind legs: a round thigh against the flank and a long foot under it.
  for (const side of [-1, 1]) {
    hull(thighs, { face: UP, full: 1, ribs: level([[0.0, 0.1, 0.02, 0.15, 0.05], [0.07, 0.1, 0.035, 0.185, 0.03], [0.13, 0.085, 0.028, 0.15, 0.03]]).map(([at, ...rest]): Rib => [[side * 0.078, at[1], at[2]], ...rest]) }, 4, 'hare', paned(64, 127, 127, 100, 0.2, 0.03), fur, [0.03, 0.03]);
    hull(feet, { face: UP, full: 1, ribs: level([[-0.03, 0.018, 0.016, 0.032, 0.004], [0.04, 0.022, 0.021, 0.042, 0.002], [0.12, 0.03, 0.022, 0.055, 0.008]]).map(([at, ...rest]): Rib => [[side * 0.075, at[1], at[2]], ...rest]) }, 3, 'hare', paned(64, 127, 127, 100, 0.19, 0.02), (p) => p[1] < 0.012 ? [1.5, 1.45, 1.35] : WHITE, [0.02, 0.02]);
  }
  return {
    body: body.finish(), head: skull.finish(HARE.head), ear: lug.finish(HARE.ear), fore: arms.finish(HARE.shoulder), thigh: thighs.finish(HARE.hip), foot: feet.finish(HARE.heel),
    joints: { head: [...HARE.head], ear: less(HARE.ear, HARE.head) as [number, number, number], shoulder: [...HARE.shoulder], paw: less(HARE.paw, HARE.shoulder) as [number, number, number], hip: [...HARE.hip], heel: less(HARE.heel, HARE.hip) as [number, number, number], toes: less(HARE.toes, HARE.heel) as [number, number, number] },
  };
}

// ---- The gull, on the wing.

const GULL = { wing: [-0.045, 0.018, -0.03], bend: [-0.27, 0, 0] } as const satisfies Bird['joints'];
function gull(): Bird {
  const body = maker(), inner = maker(), outer = maker(), feather: Trait = [0, 0.5, 0, 0.3], up: V3 = [0, 1, 0];
  hull(body, { face: UP, full: 1, ribs: level([[-0.2, 0.012, 0.012, 0.024, 0], [-0.16, 0.02, 0.03, 0.052, -0.01], [-0.08, 0, 0.05, 0.05, -0.05], [0.03, 0, 0.055, 0.05, -0.055], [0.13, 0.005, 0.035, 0.035, -0.025], [0.19, 0.01, 0.012, 0.02, 0]]) }, 4, 'gull', paned(0, 0, 80, 64, 0.445, 0.045), () => WHITE, [0.045, 0.01], [0, 0, 0, 0.3]);
  card(body, [0.02, 0.012, 0.16], [-0.02, 0.012, 0.16], [-0.075, 0.012, 0.31], [0.075, 0.012, 0.31], 'gull', [127, 63, 81, 1], up, WHITE, feather);
  // A wing is a card with a rib along its middle, a little arched; the quills' ends are its picture's.
  const wing = (m: Maker, root: V3, x0: number, x1: number, lead: readonly [number, number], trail: readonly [number, number], u0: number, u1: number) => {
    const rows = [lead, [mix(lead[0], trail[0], 0.4), mix(lead[1], trail[1], 0.4)] as const, trail], ids = rows.map(([za, zb], j) => [[x0, za, u0], [x1, zb, u1]].map(([x, z, u]) =>
      m.corner([root[0] + x!, root[1] + (j === 1 ? 0.014 : 0), root[2] + z!], [0, 1, j === 0 ? -0.4 : j === 2 ? 0.2 : 0], WHITE, u! / N, (127.5 - j * 31.5 - (j === 2 ? 0.5 : 0)) / N, 'gull', [j === 2 ? 0.05 : 0, 0.5, 0, 0.3])));
    for (let j = 0; j < 2; j++) { m.face(ids[j]![0]!, ids[j]![1]!, ids[j + 1]![1]!); m.face(ids[j]![0]!, ids[j + 1]![1]!, ids[j + 1]![0]!); }
  };
  const shoulder: V3 = GULL.wing, elbow = plus(shoulder, GULL.bend);
  wing(inner, shoulder, 0.01, -0.28, [-0.07, -0.085], [0.11, 0.09], 127.5, 71);
  wing(outer, elbow, 0, -0.33, [-0.085, 0.0], [0.09, 0.075], 71, 0.5);
  return { body: body.finish(), wing: [inner.finish(shoulder), outer.finish(elbow)], joints: { wing: [...GULL.wing], bend: [...GULL.bend] } };
}

// ---- The finch, as it flies. On the ground its body and head are the same, its wings lie against it and its legs stand
// under it: `high` is how far its middle is over the ground then.

const FINCH = { wing: [-0.028, 0.018, -0.018], bend: [-0.078, 0, 0], neck: [0, 0.024, -0.046], high: 0.07 } as const;
const PLUMP: Form = { face: UP, full: 0.85, ribs: level([[-0.062, 0, 0.025, 0.03, -0.02], [-0.034, -0.008, 0.04, 0.04, -0.038], [0.002, -0.01, 0.045, 0.04, -0.043], [0.04, -0.002, 0.035, 0.035, -0.028], [0.07, 0.012, 0.016, 0.026, -0.002]]) };
function finch(): Beasts['finch'] {
  const body = maker(), skull = maker(), inner = maker(), outer = maker(), shut = maker(), legs = maker(), plume: Trait = [0, 0, 0, 0.3], quill: Trait = [0, 0.5, 0, 0.3], horn: Trait = [0, 0, 0, 0.6];
  const at = (p: Pane, x: number, y: number): readonly [number, number] => [(p[0] + 0.5 + (p[2] - p[0] - 1) * x) / N, (p[1] + 0.5 + (p[3] - p[1] - 1) * y) / N];
  hull(body, PLUMP, 4, 'finch', paned(...PLUME.body, 0.17, 0.018), () => WHITE, [0.018, 0.02], plume);
  // The tail, held a little up, its fan its picture's: folded along its middle as a roof, so it is seen from the side too.
  const fan = [0.054, 0.124].map((z, far) => [-1, 0, 1].map((x) => body.corner([x * 0.036, (far ? 0.03 : 0.012) + (x ? 0 : 0.013), z], [x * 0.5, 1, 0], WHITE, ...at(PLUME.tail, (x + 1) / 2, 1 - far), 'finch', quill)));
  for (let i = 0; i < 2; i++) { body.face(fan[0]![i]!, fan[0]![i + 1]!, fan[1]![i + 1]!); body.face(fan[0]![i]!, fan[1]![i + 1]!, fan[1]![i]!); }
  // A round head, large for the body, and a short stout bill.
  hull(skull, { face: UP, full: 1, ribs: along([0, 0.036, -0.036], AHEAD, UP, [[0, 0.019, 0.019, 0.02], [0.022, 0.029, 0.028, 0.027], [0.044, 0.023, 0.022, 0.023]]) }, 4, 'finch', paned(...PLUME.head, 0.068, 0.012), () => WHITE, [0.012, 0.012], plume);
  const root: V3 = [0, 0.031, -0.086], bill = ([[0, 0.041, -0.086], [-0.0095, 0.025, -0.086], [0.0095, 0.025, -0.086]] as const).map((p, i) => skull.corner(p, less(p, root), WHITE, ...at(PLUME.bill, 0, i ? 0 : 1), 'finch', horn));
  const tip = skull.corner([0, 0.029, -0.118], AHEAD, WHITE, ...at(PLUME.bill, 1, 0.5), 'finch', horn);
  for (let i = 0; i < 3; i++) skull.face(bill[i]!, bill[(i + 1) % 3]!, tip);
  // Two leaves on its head, apart as a sprout's.
  for (const side of [-1, 1]) {
    const foot: V3 = [side * 0.002, 0.058, -0.064], up: V3 = [side * 0.012, 0.03, 0.026], wide = times(unit([0, 0.026, -0.03]), 0.0085);
    card(skull, less(foot, wide), plus(foot, wide), plus(plus(foot, wide), up), plus(less(foot, wide), up), 'finch', PLUME.crest, [side * 0.5, 1, 0], WHITE, [0.1, 0.5, 0, 0.3]);
  }
  // A wing: its upper side a little arched, and under it, flat, the side that flashes when it goes up. That one is lit as
  // the upper side is: the sun shines through it.
  const wing = (m: Maker, joint: V3, x0: number, x1: number, u0: number, u1: number) => {
    const fore = -0.04, aft = 0.055, rows = [[fore, 0, 1, -0.4], [mix(fore, aft, 0.35), 0.008, 0.65, 0], [aft, 0, 0, 0.2]] as const;
    const ids = rows.map(([z, y, v, lean]) => [[x0, u0], [x1, u1]].map(([x, u]) => m.corner([joint[0] + x!, joint[1] + y, joint[2] + z], [0, 1, lean], WHITE, ...at(PLUME.upper, u!, v), 'finch', quill)));
    for (let j = 0; j < 2; j++) { m.face(ids[j]![0]!, ids[j]![1]!, ids[j + 1]![1]!); m.face(ids[j]![0]!, ids[j + 1]![1]!, ids[j + 1]![0]!); }
    const low = [[x0, fore, u0, 1], [x1, fore, u1, 1], [x1, aft, u1, 0], [x0, aft, u0, 0]].map(([x, z, u, v]) => m.corner([joint[0] + x!, joint[1] - 0.002, joint[2] + z!], UP, WHITE, ...at(PLUME.under, u!, v!), 'finch', [0, 0.8, 0.1, 0.2]));
    m.face(low[0]!, low[1]!, low[2]!); m.face(low[0]!, low[2]!, low[3]!);
  };
  // The arm begins a little inside the body; the hand is the longer part, and has that much more of the picture.
  const shoulder: V3 = FINCH.wing, elbow = plus(shoulder, FINCH.bend), arm = 0.006 - FINCH.bend[0], hand = 0.104, split = hand / (arm + hand);
  wing(inner, shoulder, 0.006, FINCH.bend[0], 1, split);
  wing(outer, elbow, 0, -hand, split, 0);
  // The wings laid against the flanks, their tips together over the tail's root.
  for (const side of [-1, 1]) {
    const cols: (readonly [V3, V3, number])[] = [[onto(PLUMP, 0.45, 0.85, side, -0.004), onto(PLUMP, 0.45, -0.35, side, -0.004), 0], [onto(PLUMP, 2.3, 0.8, side, -0.005), onto(PLUMP, 2.3, -0.3, side, -0.005), 0.42], [[side * 0.012, 0.036, 0.1], [side * 0.017, 0.012, 0.1], 1]];
    const ids = cols.map(([top, low, u]) => [[top, 0.9], [low, 0.1]].map(([p, v]) => shut.corner(p as V3, [side, 0.5, 0], WHITE, ...at(PLUME.folded, u, v as number), 'finch', quill)));
    for (let i = 0; i < 2; i++) { shut.face(ids[i]![0]!, ids[i]![1]!, ids[i + 1]![1]!); shut.face(ids[i]![0]!, ids[i + 1]![1]!, ids[i + 1]![0]!); }
  }
  // Thin legs, each a card that stands aslant so it is seen from every side, and toes flat on the ground.
  for (const side of [-1, 1]) {
    const hip: V3 = [side * 0.016, -0.024, 0.016], ankle: V3 = [side * 0.017, -FINCH.high, 0.006], thick: V3 = [0.003, 0, -0.002 * side], sole = -FINCH.high + 0.002;
    card(legs, less(hip, thick), plus(hip, thick), plus(ankle, thick), less(ankle, thick), 'finch', PLUME.leg, [side * 0.5, 0.3, -0.8], WHITE, horn);
    card(legs, [ankle[0] - 0.013, sole, ankle[2] + 0.014], [ankle[0] + 0.013, sole, ankle[2] + 0.014], [ankle[0] + 0.013, sole, ankle[2] - 0.028], [ankle[0] - 0.013, sole, ankle[2] - 0.028], 'finch', PLUME.foot, UP, WHITE, horn);
  }
  return { body: body.finish(), head: skull.finish(FINCH.neck), wing: [inner.finish(shoulder), outer.finish(elbow)], folded: shut.finish(), legs: legs.finish(), joints: { wing: [...FINCH.wing], bend: [...FINCH.bend], neck: [...FINCH.neck], high: FINCH.high } };
}

// ---- What lives on the tarn. The bird as it swims: y = 0 is the water.

/** A spot in a pane: `x` along it and `y` up it, from 0 to 1. */
const inPane = (p: Pane, x: number, y: number): readonly [number, number] => [(p[0] + 0.5 + (p[2] - p[0] - 1) * x) / N, (p[1] + 0.5 + (p[3] - p[1] - 1) * y) / N];
/** A bill: a point before a root that is `wide` to each side, `up` above its middle and `down` below it. */
function beak(m: Maker, root: V3, tip: V3, wide: number, up: number, down: number, t: Trait): void {
  const ring = ([[0, up, 0], [-wide, 0, 0], [0, -down, 0], [wide, 0, 0]] as const).map((off, i) => m.corner(plus(root, off), off, WHITE, ...inPane(MERE.bill, 0, i === 0 ? 1 : i === 2 ? 0 : 0.5), 'mere', t));
  const end = m.corner(tip, less(tip, root), WHITE, ...inPane(MERE.bill, 1, 0.5), 'mere', t);
  for (let i = 0; i < 4; i++) m.face(ring[i]!, ring[(i + 1) % 4]!, end);
}

const MEREHEN = { neck: [0, 0.05, -0.14], tail: [0, 0.04, 0.175], wing: [-0.06, 0.062, -0.075], bend: [-0.13, 0, 0], foot: [-0.045, -0.02, 0.115] } as const satisfies Beasts['mere']['joints'];
const AFLOAT: Form = { face: UP, full: 0.9, ribs: level([
  [-0.19, 0.01, 0.035, 0.05, -0.02], [-0.14, 0.008, 0.066, 0.08, -0.04], [-0.07, 0.005, 0.083, 0.092, -0.05], [0, 0.005, 0.088, 0.09, -0.052],
  [0.07, 0.006, 0.08, 0.08, -0.045], [0.13, 0.01, 0.06, 0.066, -0.03], [0.18, 0.02, 0.032, 0.055, -0.005],
]) };
function mere(): Beasts['mere'] {
  const body = maker(), skull = maker(), stern = maker(), shut = maker(), inner = maker(), outer = maker(), paddle = maker();
  const plume: Trait = [0, 0, 0, 0.4], quill: Trait = [0, 0.5, 0, 0.4], horn: Trait = [0, 0, 0, 0.8], back: V3 = [0, 0, 1];
  hull(body, AFLOAT, 5, 'mere', paned(...MERE.body, 0.425, 0.03), () => WHITE, [0.03, 0.025], plume);
  // The neck begins as a ball around its joint, inside the breast, and rises in a slow bend; the head looks level from its top.
  const neck: Form = { face: back, full: 1, ribs: [[[0, 0.015, -0.118], 0.03, 0.03, 0.03], [[0, 0.055, -0.14], 0.036, 0.036, 0.034], [[0, 0.105, -0.13], 0.025, 0.026, 0.024], [[0, 0.155, -0.136], 0.02, 0.022, 0.021], [[0, 0.195, -0.155], 0.021, 0.022, 0.022]] };
  hull(skull, neck, 4, 'mere', paned(...MERE.neck, 0.215, 0.02), () => WHITE, [0.02, 0], plume);
  const nose: V3 = [0, -0.12, -0.993], brow: V3 = [0, 0.993, -0.12], poll: V3 = [0, 0.2, -0.15];
  hull(skull, { face: UP, full: 1, ribs: along(poll, nose, brow, [[0, 0.022, 0.024, 0.023], [0.03, 0.029, 0.028, 0.026], [0.062, 0.022, 0.021, 0.02], [0.085, 0.013, 0.013, 0.012]]) }, 4, 'mere', paned(...MERE.head, 0.099, 0.014), () => WHITE, [0.014, 0], plume);
  beak(skull, plus(poll, times(nose, 0.085)), plus(plus(poll, times(nose, 0.142)), times(brow, -0.004)), 0.012, 0.011, 0.009, horn);
  // The crest: two leaves of plumes from the crown, swept back and a little up, apart as a V.
  const root = plus(plus(poll, times(nose, 0.05)), times(brow, 0.022)), sweep = unit([0, 0.3, 0.95]), rise: V3 = [0, sweep[2], -sweep[1]];
  for (const side of [-1, 1]) {
    const out = plus(times(rise, 0.072 * cos(0.75)), [side * 0.072 * sin(0.75), 0, 0]), a = less(root, times(sweep, 0.008)), b = plus(a, times(sweep, 0.16));
    card(skull, a, b, plus(b, out), plus(a, out), 'mere', MERE.crest, [side * 0.6, 0.8, 0], WHITE, [0.1, 0.5, 0, 0.4]);
  }
  // The tail: a short fan, cocked, folded along its middle as a roof.
  const fan = [[0.162, 0.028, 0.03, 0.3], [0.275, 0.078, 0.055, 0.5]].map(([z, y, wide, u], far) => [-1, 0, 1].map((x) => stern.corner([x * wide!, y! + (x ? 0 : 0.014), z!], [x * 0.5, 1, 0], WHITE, ...inPane(MERE.tail, 0.5 + x * u!, far), 'mere', quill)));
  for (let i = 0; i < 2; i++) { stern.face(fan[0]![i]!, fan[0]![i + 1]!, fan[1]![i + 1]!); stern.face(fan[0]![i]!, fan[1]![i + 1]!, fan[1]![i]!); }
  // The wings laid over the back, down to where the flank is pale, their tips together over the tail's root.
  for (const side of [-1, 1]) {
    const cols: (readonly [V3, V3, number])[] = [[onto(AFLOAT, 1.35, 1.2, side, -0.005), onto(AFLOAT, 1.35, 0.22, side, -0.005), 0], [onto(AFLOAT, 3.7, 1.15, side, -0.007), onto(AFLOAT, 3.7, 0.25, side, -0.007), 0.56], [[side * 0.014, 0.072, 0.205], [side * 0.03, 0.048, 0.205], 1]];
    const ids = cols.map(([top, low, u]) => [[top, 0.92], [low, 0.06]].map(([p, v]) => shut.corner(p as V3, [side, 0.6, 0], WHITE, ...inPane(MERE.folded, u, v as number), 'mere', quill)));
    for (let i = 0; i < 2; i++) { shut.face(ids[i]![0]!, ids[i]![1]!, ids[i + 1]![1]!); shut.face(ids[i]![0]!, ids[i + 1]![1]!, ids[i + 1]![0]!); }
  }
  // A spread wing, a little arched: the arm from inside the body, and the hand.
  const wing = (m: Maker, joint: V3, x0: number, x1: number, u0: number, u1: number) => {
    const fore = -0.05, aft = 0.08, rows = [[fore, 0, 1, -0.4], [mix(fore, aft, 0.35), 0.012, 0.65, 0], [aft, 0, 0, 0.2]] as const;
    const ids = rows.map(([z, y, v, lean]) => [[x0, u0], [x1, u1]].map(([x, u]) => m.corner([joint[0] + x!, joint[1] + y, joint[2] + z], [0, 1, lean], WHITE, ...inPane(MERE.upper, u!, v), 'mere', quill)));
    for (let j = 0; j < 2; j++) { m.face(ids[j]![0]!, ids[j]![1]!, ids[j + 1]![1]!); m.face(ids[j]![0]!, ids[j + 1]![1]!, ids[j + 1]![0]!); }
  };
  const shoulder: V3 = MEREHEN.wing, elbow = plus(shoulder, MEREHEN.bend), arm = 0.01 - MEREHEN.bend[0], hand = 0.18, split = hand / (arm + hand);
  wing(inner, shoulder, 0.01, MEREHEN.bend[0], 1, split);
  wing(outer, elbow, 0, -hand, split, 0);
  // The left leg, set far back: a shank aslant, and the web under it, trailing.
  const hip: V3 = MEREHEN.foot, ankle = plus(hip, [-0.006, -0.04, 0.025]), thick: V3 = [0.005, 0, 0.003], trail = times(unit([-0.1, -0.6, 0.8]), 0.058), splay: V3 = [0.029, 0, 0];
  card(paddle, less(hip, thick), plus(hip, thick), plus(ankle, thick), less(ankle, thick), 'mere', MERE.leg, [-0.5, 0.2, -0.8], WHITE, horn);
  card(paddle, less(ankle, splay), plus(ankle, splay), plus(plus(ankle, trail), splay), plus(less(ankle, splay), trail), 'mere', MERE.web, [0, 0.8, 0.6], WHITE, [0, 0.4, 0, 0.8]);
  return { body: body.finish(), head: skull.finish(MEREHEN.neck), tail: stern.finish(MEREHEN.tail), folded: shut.finish(), wing: [inner.finish(shoulder), outer.finish(elbow)], foot: paddle.finish(hip), joints: { neck: [...MEREHEN.neck], tail: [...MEREHEN.tail], wing: [...MEREHEN.wing], bend: [...MEREHEN.bend], foot: [...MEREHEN.foot] } };
}

// Its young: two balls of down, the head large for the body.
const CHICK = { neck: [0, 0.034, -0.03] } as const;
function chick(): Beasts['chick'] {
  const body = maker(), skull = maker(), fluff: Trait = [0, 0.2, 0, 0.3];
  hull(body, { face: UP, full: 1, ribs: level([[-0.05, 0.006, 0.032, 0.046, -0.02], [-0.015, 0.004, 0.048, 0.06, -0.03], [0.03, 0.004, 0.045, 0.054, -0.027], [0.066, 0.012, 0.024, 0.04, -0.006]]) }, 4, 'mere', paned(...MERE.chick, 0.156, 0.02), () => WHITE, [0.02, 0.02], fluff);
  hull(skull, { face: UP, full: 1, ribs: along([0, 0.064, -0.018], AHEAD, UP, [[0, 0.025, 0.025, 0.025], [0.027, 0.032, 0.031, 0.03], [0.054, 0.021, 0.021, 0.021]]) }, 4, 'mere', paned(...MERE.chickHead, 0.08, 0.014), () => WHITE, [0.014, 0.012], fluff);
  beak(skull, [0, 0.06, -0.078], [0, 0.057, -0.104], 0.008, 0.007, 0.006, [0, 0, 0, 0.8]);
  return { body: body.finish(), head: skull.finish(CHICK.neck), joints: { neck: [...CHICK.neck] } };
}

// The fish, as it leaps: wet all over, its fins thin enough for the sun.
const FISH = { tail: [0, 0, 0.085] } as const;
function fish(): Beasts['fish'] {
  const body = maker(), tail = maker(), wet: Trait = [0, 0, 0, 2], fin: Trait = [0, 0.7, 0, 2], side: V3 = [1, 0.3, 0];
  const trunk: Form = { face: UP, full: 1, ribs: level([[-0.19, 0, 0.016, 0.02, -0.022], [-0.13, 0.002, 0.03, 0.046, -0.042], [-0.05, 0.004, 0.038, 0.062, -0.054], [0.03, 0.004, 0.034, 0.056, -0.046], [0.1, 0.003, 0.022, 0.04, -0.032]]) };
  hull(body, trunk, 4, 'mere', paned(0, 98, 53, 128, 0.32, 0.03), () => WHITE, [0.03, 0], wet);
  // The fin on its back, one under it, and one behind each gill, held out.
  card(body, [0, 0.05, -0.06], [0, 0.05, 0.045], [0, 0.1, 0.045], [0, 0.1, -0.06], 'mere', MERE.fin, side, WHITE, fin);
  card(body, [0, -0.04, 0.02], [0, -0.04, 0.08], [0, -0.075, 0.08], [0, -0.075, 0.02], 'mere', MERE.fin, side, WHITE, fin);
  for (const s of [-1, 1]) {
    const from = onto(trunk, 1.25, -0.75, s, 0.004), out: V3 = [s * 0.03, -0.03, 0.045], wide: V3 = [s * 0.012, 0.02, 0.008];
    card(body, less(from, wide), plus(from, wide), plus(plus(from, wide), out), plus(less(from, wide), out), 'mere', MERE.fin, [s, -0.4, 0], WHITE, fin);
  }
  // The tail begins inside the body, so it can bend there.
  hull(tail, { face: UP, full: 1, ribs: level([[0.06, 0.003, 0.02, 0.038, -0.03], [0.11, 0.002, 0.016, 0.03, -0.025], [0.17, 0, 0.006, 0.02, -0.018]]) }, 3, 'mere', paned(46, 98, 64, 128, 0.11), () => WHITE, [0, 0], wet);
  card(tail, [0, -0.06, 0.155], [0, -0.06, 0.235], [0, 0.06, 0.235], [0, 0.06, 0.155], 'mere', MERE.fluke, side, WHITE, fin);
  return { body: body.finish(), tail: tail.finish(FISH.tail), joints: { tail: [...FISH.tail] } };
}

// The dragonfly: its wings' hinge is the line it is laid along, so its body hangs a little under that.
function dart(): Beasts['dart'] {
  const body = maker(), wing = maker(), gauze = (x: number): Trait => [x, 1, 0, 0.6];
  hull(body, { face: UP, full: 1, ribs: level([[-0.034, -0.006, 0.006, 0, -0.012], [-0.02, -0.007, 0.008, 0.002, -0.015], [-0.006, -0.006, 0.005, -0.001, -0.011], [0.044, -0.005, 0.003, -0.002, -0.008]]) }, 3, 'mere', paned(...MERE.dart, 0.088, 0.005), () => WHITE, [0.005, 0.005], [0, 0, 0, 0.8]);
  const ids = ([[0, 0.008, 0, 0], [0, -0.032, 0, 1], [-0.06, -0.036, 1, 1], [-0.06, 0.012, 1, 0]] as const).map(([x, z, u, v]) => wing.corner([x, 0, z], UP, WHITE, ...inPane(MERE.gauze, u, v), 'mere', gauze(u)));
  wing.face(ids[0]!, ids[1]!, ids[2]!); wing.face(ids[0]!, ids[2]!, ids[3]!);
  return { body: body.finish(), wing: wing.finish() };
}

export function growBeasts(): Beasts {
  return { hart: hart(), pod: pickedPod(), hare: hare(), gull: gull(), finch: finch(), mere: mere(), chick: chick(), fish: fish(), dart: dart() };
}
