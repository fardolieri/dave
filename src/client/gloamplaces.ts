// GLOAM's old places (gloamtypes.ts, `Places`): the beacon on the cape and the ruin in the pine wood, with the two
// skins only they wear. Both are built of flat faces that wear a wall of squared stones, course by course, and of
// single stones where a hand or an eye comes close; what grows on them is limbs and cards, as in gloamflora.ts.
import { BEACON, hash, mix, smooth } from '../core/gloam';
import { EDGE, UP, between, cross, cut, dice, fan, flat, inner, less, limb, maker, plus, sheet, stroke, times, unit, type Maker, type Part, type Trait, type V3 } from './gloamflora';
import { dot, grain, ink, type Ink } from './gloamskins';
import { SKIN, type Model, type Painter, type Places, type Skin } from './gloamtypes';

const { cos, sin, PI, min, max, round, floor, abs, hypot } = Math;
const N = SKIN;
/** The wall's skin is laid 3.3 cm to a texel, a single stone's 3 cm. */
const TEX = 0.033, ASH = N * TEX, ROCK = N * 0.03;
/** The courses of `ashlar`, in texels from its foot: no two alike, as the stones came. */
const COURSES = [18, 14, 17, 15, 18, 14, 16, 16] as const;
/** How high `n` courses stand, in metres: a wall's top and its ledges lie on these, where the skin has its joints. */
const courses = (n: number): number => { let y = 0; for (let k = 0; k < n; k++) y += COURSES[k % 8]! * TEX; return y; };

// ---- The skins.

export const PLACE_SKINS: Partial<Record<Skin, Painter>> = {
  // A wall of old big squared stones, laid dry: each of its own grey, its upper edge worn pale, its joints dark and
  // deep, a corner gone here and there, moss in some joints and lichen on some faces. It goes around both ways.
  ashlar: cut(41, (px, roll) => {
    const pots = [ink(0x3d3c39), ink(0x4d4c48), ink(0x5f5d57), ink(0x737068), ink(0x88847a), ink(0x9d998d)], gap = [ink(0x100f0c), ink(0x1b1a15), ink(0x26301a)];
    const lichen = [[ink(0x7d6f2c), ink(0x9c8833), ink(0xb39d3e)], [ink(0x667057), ink(0x7f896b), ink(0x969f80)], [ink(0x8a887c), ink(0xa09d8f), ink(0xb2af9f)]];
    const open = new Uint8Array(N * N), cell = (x: number, y: number) => ((floor(y) % N + N) % N) * N + (floor(x) % N + N) % N;
    let y0 = 0;
    COURSES.forEach((high, k) => {
      const start = floor(roll() * 24);
      for (let x = start; x < start + N;) {
        let long = 15 + floor(roll() * 24);
        if (start + N - x - long < 13) long = start + N - x;
        const tone = 1 + roll() * 2.6, warm: Ink = roll() < 0.3 ? [1.08, 1, 0.9] : roll() < 0.3 ? [0.93, 0.98, 1.06] : [1, 1, 1], chip = floor(roll() * 7), seed = 410 + k * 31 + x;
        for (let j = 0; j < high; j++) for (let i = 0; i < long; i++) {
          const gone = (chip === 0 && i + (high - 1 - j) < 5) || (chip === 1 && long - 1 - i + j < 5) || (chip === 2 && long - 1 - i + (high - 1 - j) < 4);
          if (i === 0 || j === 0 || gone) { dot(px, x + i, y0 + j, gap[grain(x + i, y0 + j, 12, 430) > 0.62 ? 2 : (i + j) % 3 ? 0 : 1]!); open[cell(x + i, y0 + j)] = 1; continue; }
          const level = tone + (grain(x + i, y0 + j, 16, seed) - 0.5) * 1.6 + (grain(x + i, y0 + j, 48, seed + 1) - 0.5) + (j >= high - 2 ? 0.9 : j === 1 ? -0.8 : 0) + (i === 1 ? 0.3 : i === long - 1 ? -0.5 : 0);
          const c = pots[max(0, min(5, round(level)))]!;
          dot(px, x + i, y0 + j, [c[0] * warm[0], c[1] * warm[1], c[2] * warm[2]]);
        }
        x += long;
      }
      y0 += high;
    });
    for (let n = 0; n < 11; n++) {
      const cx = roll() * N, cy = roll() * N, r = 2 + roll() * 3, kind = lichen[floor(roll() * 3)]!;
      for (let dy = -6; dy <= 6; dy++) for (let dx = -6; dx <= 6; dx++) {
        const d = hypot(dx, dy) / r + (hash(dx + 50, dy + 50, 420 + n) - 0.5) * 0.7;
        if (d < 1 && !open[cell(cx + dx, cy + dy)]) dot(px, cx + dx, cy + dy, kind[d < 0.4 ? 2 : d < 0.75 ? 1 : 0]!);
      }
    }
  }, true),
  // Ivy that hangs: a thick edge of leaves along the top, and strands of them down from it, some long. It goes around
  // sideways; a card that climbs wears it upside down.
  ivy: cut(42, (px, roll) => {
    const pots = [ink(0x12240f), ink(0x1d3a17), ink(0x2c5220), ink(0x41702b), ink(0x5f8f3a)], stem = ink(0x3a2c1c), vein = ink(0x86a85a);
    const leaves: [number, number, number, number][] = [];
    for (let s = 0; s < 11; s++) {
      let x = (s + 0.5 * roll()) * N / 11, y = 126;
      const far = 40 + roll() * 84, lit = roll() < 0.4 ? 1 : 0;
      for (let d = 0; d < far; d += 4) {
        const nx = x + (roll() - 0.5) * 4.5, ny = y - 4;
        if (ny < 5) break;
        stroke(px, x, y, nx, ny, 1, 1, stem);
        x = nx; y = ny;
        leaves.push([round(x + (roll() < 0.5 ? -3 : 3)), round(y + roll() * 2), d > far - 12 ? 2 : 2 + floor(roll() * 2), lit]);
      }
    }
    for (let i = 0; i < 80; i++) leaves.push([round(roll() * N), round(124 - roll() ** 1.5 * 34), 2 + floor(roll() * 2), roll() < 0.4 ? 1 : 0]);
    // A leaf points down: two lobes above, a point below, a pale vein.
    for (const [x, y, r, lit] of leaves) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      const ax = abs(dx);
      if ((dy === r ? ax === 0 || ax > r - 1 : dy >= 0 ? ax > r : ax > r + dy) || y + dy < 2 || y + dy > 126) continue;
      dot(px, x + dx, y + dy, dx === 0 && dy < r - 1 && dy > -r ? vein : pots[max(0, min(4, 1 + lit + (dx < 0 ? 1 : 0) + (dy > 0 ? 1 : 0) - (ax === r || dy === -r ? 1 : 0)))]!);
    }
  }, true),
};

// ---- What both are built of.

const DRY: Trait = [0, 0, 0, 0.15], still = () => 0;
/** Where a face's skin lies at one of its corners: the corner, and which of the four it is. */
type Lies = (p: V3, i: number) => readonly [number, number];
/** A flat face of four corners, one after another around it, with the light's side `n`. */
function quad(m: Maker, q: readonly V3[], n: V3, skin: Skin, lies: Lies, tint: V3 | ((p: V3) => V3), t: Trait = DRY): void {
  const ids = q.map((p, i) => { const [u, v] = lies(p, i); return m.corner(p, n, typeof tint === 'function' ? tint(p) : tint, u, v, skin, t); });
  m.face(ids[0]!, ids[1]!, ids[2]!); m.face(ids[0]!, ids[2]!, ids[3]!);
}
/**
 * A squared stone: a box around `at` with the half sides a, b and c, no corner of it quite where it should be. `skip`
 * names the faces nobody sees ('a-', 'b+'). Its skin lies flat on each face, upright where the face is, `size` metres
 * to a whole one.
 */
function squared(m: Maker, at: V3, a: V3, b: V3, c: V3, row: number, skin: Skin, size: number, tint: V3, skip = '', off = 0.1, t: Trait = DRY): void {
  const ax = [a, b, c];
  const corner = (s: readonly number[]): V3 => { const k = (s[0]! > 0 ? 1 : 0) + (s[1]! > 0 ? 2 : 0) + (s[2]! > 0 ? 4 : 0), j = (n: number) => 1 + (hash(k, n, row) - 0.5) * off; return plus(at, plus(times(a, s[0]! * j(1)), plus(times(b, s[1]! * j(2)), times(c, s[2]! * j(3))))); };
  for (let d = 0; d < 3; d++) for (const s of [-1, 1]) {
    if (skip.includes('abc'[d]! + (s > 0 ? '+' : '-'))) continue;
    const n = times(unit(ax[d]!), s), u1 = unit(ax[(d + 1) % 3]!), u2 = unit(ax[(d + 2) % 3]!), [eu, ev] = abs(u1[1]) > abs(u2[1]) ? [u2, u1] : [u1, u2];
    const sign = (i: number, j: number) => { const r = [0, 0, 0]; r[d] = s; r[(d + 1) % 3] = i; r[(d + 2) % 3] = j; return r; };
    quad(m, [sign(-1, -1), sign(1, -1), sign(1, 1), sign(-1, 1)].map(corner), n, skin, (p) => [inner(p, eu!) / size + row * 0.37, inner(p, ev!) / size + row * 0.61], times(tint, n[1] > 0.5 ? 1.12 : n[1] < -0.5 ? 0.55 : 1), t);
  }
}
/** A stone that lies: `half` its sides, turned by `yaw` and tipped by `pitch`, with no face underneath. */
function lying(m: Maker, at: V3, half: V3, yaw: number, pitch: number, row: number, skin: Skin, tint: V3): void {
  const a: V3 = [cos(yaw) * cos(pitch), sin(pitch), sin(yaw) * cos(pitch)], c: V3 = [-sin(yaw), 0, cos(yaw)];
  squared(m, at, times(a, half[0]), times(unit(cross(c, a)), half[1]), times(c, half[2]), row, skin, ROCK, tint, 'b-', 0.22);
}
/** A band around `mid` from one ring to another, each face flat: a drum's wall, a rim, the inside of a basin. */
function band(m: Maker, mid: V3, r0: number, y0: number, r1: number, y1: number, sides: number, skin: Skin, around: number, v0: number, v1: number, tint: (k: number, top: boolean) => V3, t: Trait = DRY): void {
  const slope = unit([y1 - y0, r0 - r1, 0]), at = (a: number, r: number, y: number): V3 => [mid[0] + cos(a) * r, mid[1] + y, mid[2] + sin(a) * r];
  for (let k = 0; k < sides; k++) {
    const a0 = k * 2 * PI / sides, a1 = (k + 1) * 2 * PI / sides, am = (a0 + a1) / 2, n: V3 = [cos(am) * slope[0], slope[1], sin(am) * slope[0]];
    quad(m, [at(a0, r0, y0), at(a1, r0, y0), at(a1, r1, y1), at(a0, r1, y1)], n, skin, (_, i) => [(i === 0 || i === 3 ? k : k + 1) / sides * around, i < 2 ? v0 : v1], (p) => tint(k, p[1] > mid[1] + (y0 + y1) / 2), t);
  }
}
/** A round floor of wedges, each a slab of its own. */
function disc(m: Maker, mid: V3, r: number, sides: number, skin: Skin, size: number, tint: (k: number) => V3, t: Trait = DRY): void {
  for (let k = 0; k < sides; k++) {
    const ids = [mid, ...[k, k + 1].map((j): V3 => [mid[0] + cos(j * 2 * PI / sides) * r, mid[1], mid[2] + sin(j * 2 * PI / sides) * r])].map((p) => m.corner(p, UP, tint(k), p[0] / size + k * 0.31, p[2] / size + k * 0.17, skin, t));
    m.face(ids[0]!, ids[2]!, ids[1]!);
  }
}
/** The curl of the boat's stern post and the hall's gables, cut in stone: a spiral standing on a face, `out` of it. */
function curl(m: Maker, at: V3, along: V3, up: V3, r: number, tint: V3): void {
  const path = Array.from({ length: 10 }, (_, i): V3 => { const a = -0.6 + i * 1.02, far = r * (1 - 0.085 * i); return plus(at, plus(times(along, cos(a) * far), times(up, sin(a) * far))); });
  limb(m, path, path.map((_, i) => r * (0.2 - 0.012 * i)), 3, 'stone', () => tint, still, 1, 1.6, undefined, true);
}
/** A card of ivy: its upper edge from `a` to `b`, hanging `drop` and `out` from what it hangs on; its end sways. */
function ivy(m: Maker, a: V3, b: V3, drop: number, out: V3, part: Part, shade = 1, climbs = false): void {
  const rows = [1, 0.5, 0].map((v) => [a, b].map((p): V3 => plus(p, plus([0, -drop * v, 0], times(out, v * v)))));
  sheet(m, rows, 'ivy', climbs ? [part[0], part[3], part[2], part[1]] : part, (_, __, v) => ({ n: unit(plus(out, [0, 0.5, 0])), c: times([1, 1, 1], shade * (0.7 + 0.4 * (climbs ? 1 - v : v))), t: [climbs ? 0 : 0.4 * (1 - v) ** 1.5, 0.35, 0, 0.5] }));
}
const HUNG: Part = [0, EDGE, 0.5, 1 - EDGE], HUNG2: Part = [0.5, EDGE, 1, 1 - EDGE];

// ---- The beacon.

const B = BEACON, OUT = B.wide + B.stair, STEPS = 32, FLAT = 0.06, RUN = 0.86 / STEPS, INNER = B.wide - 0.4, COLS = 24, CROWN = courses(16);
/** A place on the beacon: how far around (0 to 1, from +x toward +z), how far out, how high. */
const ring = (t: number, r: number, y: number): V3 => [cos(t * 2 * PI) * r, y, sin(t * 2 * PI) * r];
const outAt = (t: number): V3 => [cos(t * 2 * PI), 0, sin(t * 2 * PI)], alongAt = (t: number): V3 => [-sin(t * 2 * PI), 0, cos(t * 2 * PI)];
/** core `beaconAt` on the stair: the line the feet follow. */
const lineAt = (t: number) => B.high * min(1, max(0, (t - FLAT) / 0.86));
/** The wall leans in as it rises, and its last course steps out again to bear the floor. */
const wallR = (y: number) => y > CROWN ? mix(B.wide - 0.26, B.wide + 0.1, smooth(CROWN, CROWN + 0.3, y)) : mix(B.wide, B.wide - 0.26, max(0, y) / CROWN);
/** How far around north is: the model is turned by `from`, and north is -z. */
const NORTH = ((-PI / 2 - B.from) / (2 * PI) + 2) % 1;
const north = (t: number) => { const d = abs(((t - NORTH) % 1 + 1.5) % 1 - 0.5); return 1 - smooth(0.1, 0.3, d); };
/** Old stone: darker and damp toward the ground, green where the sun never comes. */
const old = (t: number, y: number, k = 1): V3 => times(between([1.12, 1.1, 1.04], [0.66, 0.92, 0.56], 0.8 * north(t) * (1 - 0.7 * smooth(1, 9, y))), k * mix(0.76, 1.08, smooth(-0.5, 7, y)));
const TREAD: V3 = [1.5, 1.47, 1.4], WARM: V3 = [1.62, 1.46, 1.24], IRON: V3 = [0.1, 0.09, 0.085];

function beacon(): Model {
  const m = maker(), roll = dice(440);
  // The wall, course by course: each stands a little in or out of the one below, and where it does there is a ledge.
  // What the stair hides is left out.
  const ys = [-1.5, 0, ...Array.from({ length: 16 }, (_, k) => courses(k + 1)), CROWN + 0.3, B.high];
  const push = (k: number) => (k < 1 || k > 16 ? 0 : [-0.035, 0, 0, 0.035][floor(hash(k, 3, 441) * 4)]!);
  const W = (j: number, k: number, off: number): V3 => ring(j / COLS, wallR(ys[k]!) + off + (k > 1 && k < 18 ? (hash(j % COLS, k, 442) - 0.5) * 0.05 : 0), ys[k]!);
  const hidden = (j: number, k: number) => { const line = lineAt(j / COLS); return line >= B.high || ys[k + 1]! < line - 0.3; };
  for (let k = 0; k < ys.length - 1; k++) for (let j = 0; j < COLS; j++) {
    if (hidden(j, k)) continue;
    const tm = (j + 0.5) / COLS, o = outAt(tm), shade = 0.9 + 0.2 * hash(k, 5, 443), u: Lies = (p, i) => [(i === 0 || i === 3 ? j : j + 1) / COLS * 4, p[1] / ASH];
    quad(m, [W(j, k, push(k)), W(j + 1, k, push(k)), W(j + 1, k + 1, push(k)), W(j, k + 1, push(k))], [o[0], 0.03, o[2]], 'ashlar', u, (p) => old(tm, p[1], shade));
    if (k + 2 < ys.length && push(k) !== push(k + 1) && !hidden(j, k + 1)) {
      const up = push(k) > push(k + 1);
      quad(m, [W(j, k + 1, push(k)), W(j + 1, k + 1, push(k)), W(j + 1, k + 1, push(k + 1)), W(j, k + 1, push(k + 1))], up ? UP : [0, -1, 0], 'ashlar', (p, i) => [u(p, i)[0], p[1] / ASH + (i > 1 ? 0.02 : 0)], up ? times(between(old(tm, ys[k + 1]!), [0.6, 0.9, 0.45], 0.5), 1.1) : times(old(tm, ys[k + 1]!), 0.5));
    }
  }

  // The stair: every step a tread, a riser and the wall under its outer edge, down into the ground. A tread lies in
  // the middle of the line it stands for: its front half a rise above, its back half a rise below.
  const treadY = (i: number) => B.high * (i + 0.5) / STEPS, gone = new Set([4, 5, 11, 17, 18, 24, 29]);
  for (let i = 0; i < STEPS; i++) {
    const t0 = FLAT + i * RUN, t1 = t0 + RUN, tm = (t0 + t1) / 2, y = treadY(i), prev = i ? treadY(i - 1) : 0.05, rim = OUT - (gone.has(i) ? 0.2 : 0), shade = 0.85 + 0.3 * hash(i, 1, 445);
    const slab: Lies = (p) => [p[0] / ROCK + i * 0.37, p[2] / ROCK + i * 0.61], face: Lies = (p, k) => [(k === 0 || k === 3 ? 0 : 0.5) + i * 0.23, p[1] / ROCK];
    const back: V3 = times(alongAt(t0), -1), tread = times(between(TREAD, [0.8, 1.1, 0.6], 0.35 * north(tm)), shade);
    quad(m, [ring(t0, INNER, y), ring(t0, rim, y), ring(t1, rim, y), ring(t1, INNER, y)], UP, 'stone', slab, tread);
    quad(m, [ring(t0, INNER, prev), ring(t0, rim, prev), ring(t0, rim, y), ring(t0, INNER, y)], back, 'stone', face, times(tread, 0.6));
    if (gone.has(i)) {
      // A stone is missing at the edge: the step below goes on under it, and grass has taken the place.
      quad(m, [ring(t0, rim, prev), ring(t0, OUT, prev), ring(t1, OUT, prev), ring(t1, rim, prev)], UP, 'stone', slab, times(tread, 0.8));
      quad(m, [ring(t0, rim, prev), ring(t1, rim, prev), ring(t1, rim, y), ring(t0, rim, y)], outAt(tm), 'stone', face, times(tread, 0.7));
      quad(m, [ring(t1, rim, prev), ring(t1, OUT, prev), ring(t1, OUT, y), ring(t1, rim, y)], times(alongAt(t1), -1), 'stone', face, times(tread, 0.6));
      sheet(m, flat(ring(tm, OUT - 0.1, prev - 0.02), [0, 0.34 + 0.12 * roll(), 0], times(alongAt(tm), 0.24)), 'blade', [0.1 + 0.4 * roll(), EDGE, 0.5 + 0.4 * roll(), 1 - EDGE], (_, __, v) => ({ n: UP, c: [0.36, 0.6, 0.24], t: [v, 0.7, 0, 0.5] }));
    }
    const top = gone.has(i) ? prev : y;
    quad(m, [ring(t0, OUT, -1.5), ring(t1, OUT, -1.5), ring(t1, OUT, top), ring(t0, OUT, top)], outAt(tm), 'ashlar', (p, k) => [(k === 0 || k === 3 ? t0 : t1) * 6, p[1] / ASH], (p) => old(tm, p[1], 0.9 + 0.16 * hash(i, 2, 445)));
    // Moss lies where tread and wall meet, and nobody steps.
    if (i % 3 === 1) quad(m, [ring(tm, B.wide - 0.1, y + 0.012), ring(tm, B.wide + 0.3 + 0.2 * roll(), y + 0.012), ring(t1, B.wide + 0.45, y + 0.012), ring(t1, B.wide - 0.1, y + 0.012)], UP, 'moss', (p) => [p[0] / 1.6, p[2] / 1.6], [0.8, 0.92, 0.6], [0, 0.2, 0, 0.3]);
  }
  // The landing at its top, the wall it ends in, which stands over the first step, and the flat stone before that.
  for (let s = 0; s < 3; s++) {
    const t0 = 0.92 + s * 0.08 / 3, t1 = t0 + 0.08 / 3, tm = (t0 + t1) / 2;
    quad(m, [ring(t0, INNER, B.high), ring(t0, OUT, B.high), ring(t1, OUT, B.high), ring(t1, INNER, B.high)], UP, 'stone', (p) => [p[0] / ROCK + s * 0.4, p[2] / ROCK], times(TREAD, 0.9 + 0.1 * s));
    quad(m, [ring(t0, OUT, -1.5), ring(t1, OUT, -1.5), ring(t1, OUT, B.high), ring(t0, OUT, B.high)], outAt(tm), 'ashlar', (p, k) => [(k === 0 || k === 3 ? t0 : t1) * 6, p[1] / ASH], (p) => old(tm, p[1]));
  }
  quad(m, [ring(0.92, INNER, treadY(STEPS - 1)), ring(0.92, OUT, treadY(STEPS - 1)), ring(0.92, OUT, B.high), ring(0.92, INNER, B.high)], times(alongAt(0.92), -1), 'stone', (p, k) => [k === 0 || k === 3 ? 0 : 0.5, p[1] / ROCK], times(TREAD, 0.6));
  quad(m, [ring(0, INNER, -1.5), ring(0, OUT, -1.5), ring(0, OUT, B.high), ring(0, INNER, B.high)], [0, 0, 1], 'ashlar', (p) => [p[0] / ASH, p[1] / ASH], (p) => old(0, p[1], 0.94));
  for (const [r, y, row] of [[3.3, 1.3, 1], [3.75, 3.4, 2], [3.2, 5.6, 3], [3.6, 7.5, 4]] as const) squared(m, [r, y, 0.02], [0.2 + 0.08 * hash(row, 1, 447), 0, 0], [0, 0.17, 0], [0, 0, 0.07], 446 + row, 'stone', ROCK, times(TREAD, 0.8), 'c-');
  quad(m, [ring(0.002, B.wide - 0.3, 0.05), ring(0.002, OUT + 0.15, 0.05), ring(FLAT, OUT + 0.15, 0.05), ring(FLAT, B.wide - 0.3, 0.05)], UP, 'stone', (p) => [p[0] / ROCK, p[2] / ROCK], times(TREAD, 0.92));
  quad(m, [ring(0.002, OUT + 0.15, -0.3), ring(FLAT, OUT + 0.15, -0.3), ring(FLAT, OUT + 0.15, 0.05), ring(0.002, OUT + 0.15, 0.05)], outAt(0.03), 'stone', (p, k) => [k === 0 || k === 3 ? 0 : 0.4, p[1] / ROCK], times(TREAD, 0.6));

  // Stones that stand out of the wall where a hand goes along it, by the stair.
  for (let i = 1; i < STEPS; i++) {
    if (hash(i, 5, 450) > 0.78) continue;
    const t = FLAT + (i + 0.2 + 0.6 * roll()) * RUN, y = treadY(i) + 0.55 + 1.2 * roll(), h = roll();
    if (y > CROWN - 0.25) continue;
    squared(m, ring(t, wallR(y) + 0.035, y), times(outAt(t), 0.075), [0, 0.12 + 0.1 * h, 0], times(alongAt(t), 0.17 + 0.16 * roll()), 451 + i, 'stone', ROCK, times(between(WARM, [0.8, 1.1, 0.6], 0.4 * north(t)), 0.75 + 0.3 * roll()), 'a-', 0.16);
  }

  // The doorway at its foot, walled up long ago with smaller stones: where the stair begins, on the land side. Its
  // lintel bears the curl.
  const door = [0.008, 0.03, 0.052];
  for (let s = 0; s < 2; s++) quad(m, [ring(door[s]!, wallR(0) + 0.06, 0), ring(door[s + 1]!, wallR(0) + 0.06, 0), ring(door[s + 1]!, wallR(1.85) + 0.06, 1.85), ring(door[s]!, wallR(1.85) + 0.06, 1.85)], outAt(0.03), 'ashlar', (p, k) => [(k === 0 || k === 3 ? s : s + 1) * 0.19 + 0.3, p[1] / ASH * 2.1], (p) => times([1.2, 1.1, 0.94], 0.8 + 0.1 * p[1]));
  for (const t of [0.003, 0.057]) for (let k = 0; k < 2; k++) squared(m, ring(t, wallR(0.5 + k) + 0.05, 0.45 + k * 0.93), times(outAt(t), 0.13), [0, 0.47, 0], times(alongAt(t), 0.14), 480 + k + round(t * 1000), 'stone', ROCK, times(TREAD, 0.84 + 0.14 * k), 'a-b-', 0.08);
  squared(m, ring(0.03, wallR(2.05) + 0.06, 2.07), times(outAt(0.03), 0.17), [0, 0.21, 0], times(alongAt(0.03), 0.68), 486, 'stone', ROCK, times(TREAD, 1.02), 'a-', 0.06);
  curl(m, plus(ring(0.03, wallR(2.05) + 0.235, 2.07), [0, 0, 0]), alongAt(0.03), UP, 0.15, times(TREAD, 1.25));
  // One narrow window toward the land, dark, between its stones.
  const wt = 0.2, wy = 5.75, wr = wallR(wy);
  quad(m, [ring(wt - 0.009, wr + 0.07, wy - 0.5), ring(wt + 0.009, wr + 0.07, wy - 0.5), ring(wt + 0.009, wr + 0.05, wy + 0.5), ring(wt - 0.009, wr + 0.05, wy + 0.5)], outAt(wt), 'plain', () => [0, 0], [0.012, 0.012, 0.015]);
  for (const s of [-1, 1]) squared(m, ring(wt + s * 0.0135, wr + 0.03, wy), times(outAt(wt), 0.11), [0, 0.52, 0], times(alongAt(wt), 0.075), 488 + s, 'stone', ROCK, times(TREAD, 0.95), 'a-', 0.06);
  for (const s of [-1, 1]) squared(m, ring(wt, wr + 0.04, wy + s * 0.6), times(outAt(wt), 0.13), [0, 0.1, 0], times(alongAt(wt), 0.3), 490 + s, 'stone', ROCK, times(TREAD, s > 0 ? 1.05 : 0.9), 'a-', 0.08);

  // Its top: a floor of slabs, a low wall around it that has lost stones, open where the stair comes in.
  disc(m, [0, B.high, 0], B.wide + 0.1, 12, 'stone', ROCK * 1.4, (k) => times(TREAD, 0.8 + 0.25 * hash(k, 1, 455)));
  const HIGHS = [0.9, 0.85, 0.6, 0.3, 0.25, 0.7, 0.95, 0.9, 0.5, 0.2, 0.22, 0.45, 0.8, 0.95, 0.6, 0.3, 0.55, 0.9, 0.85, 0.4, 0.25, 0.3, 0.7, 0.9, 0.55];
  HIGHS.forEach((h, i) => {
    const t = (i + 0.5) / 28;
    squared(m, ring(t, B.wide - 0.15, B.high + h / 2), times(outAt(t), 0.19), [0, h / 2, 0], times(alongAt(t), 0.287), 456 + i, 'ashlar', ASH, old(t, B.high, 0.9 + 0.2 * hash(i, 2, 455)), 'b-', 0.08);
  });

  // The basket of iron on its stone, its bars ending in curls, and the wood in it. The fire is not ours.
  const base = B.high + 0.22, iron = () => IRON, bar = 0.022;
  band(m, [0, B.high, 0], 0.64, 0, 0.6, 0.22, 8, 'stone', 1, 0, 0.22 / ROCK, (k) => times(TREAD, 0.7 + 0.2 * hash(k, 1, 458)));
  disc(m, [0, base, 0], 0.6, 8, 'stone', ROCK, (k) => times(TREAD, 0.5 + 0.1 * hash(k, 2, 458)));
  for (const [y, r, sides] of [[0.55, 0.31, 8], [1, 0.56, 10]] as const) limb(m, Array.from({ length: sides + 1 }, (_, j) => ring(j / sides, r, B.high + y)), Array.from({ length: sides + 1 }, () => bar * 1.2), 3, 'metal', iron, still, 1, 1.6, undefined, true);
  for (let i = 0; i < 8; i++) {
    const t = (i + 0.5) / 8, path = [ring(t, 0.31, B.high + 0.55), ring(t, 0.5, B.high + 0.74), ring(t, 0.56, B.high + 1)];
    if (i % 2 === 0) path.push(ring(t, 0.6, B.high + 1.16), ring(t, 0.7, B.high + 1.2), ring(t, 0.72, B.high + 1.12));
    limb(m, path, path.map((_, k) => (k < 3 ? bar : bar * (1 - 0.25 * (k - 2)))), 3, 'metal', iron, still, 1, 1.6, undefined, true);
  }
  for (let i = 0; i < 3; i++) { const t = i / 3 + 0.04; limb(m, [ring(t, 0.52, base), ring(t, 0.4, B.high + 0.42), ring(t, 0.31, B.high + 0.55)], [bar * 1.3, bar * 1.3, bar * 1.3], 3, 'metal', iron, still, 1, 1.6, undefined, true); }
  disc(m, [0, B.high + 0.56, 0], 0.31, 6, 'metal', 1, () => times(IRON, 0.6));
  for (let i = 0; i < 5; i++) { const t = i / 5 + 0.07; limb(m, [ring(t, 0.24, B.high + 0.6), ring(t + 0.5, 0.06 + 0.05 * roll(), B.high + 1.18 + 0.12 * roll())], [0.075, 0.065], 5, 'log', (u) => times([0.8, 0.74, 0.68], 0.7 + 0.4 * u), still); }
  for (let i = 0; i < 2; i++) limb(m, [ring(0.2 + i * 0.3, 0.42, B.high + 0.94 + 0.1 * i), ring(0.7 + i * 0.3, 0.44, B.high + 0.98 + 0.1 * i)], [0.07, 0.06], 5, 'log', () => [0.74, 0.68, 0.62], still);

  // Ivy on the north side: up the wall over the stair, and down the stair's own wall from its edge.
  for (let i = 0; i < 4; i++) {
    const t = NORTH - 0.11 + i * 0.07, y = lineAt(t) + 0.1, high = 2.2 + 1.2 * hash(i, 1, 460), r = (v: number) => wallR(y + high * v) + 0.09;
    sheet(m, [0, 0.5, 1].map((v) => [ring(t, r(v), y + high * v), ring(t + 0.075, r(v), y + high * v + 0.3)]), 'ivy', [i * 0.27, 1 - EDGE, i * 0.27 + 0.5, EDGE], (_, __, v) => ({ n: plus(outAt(t + 0.04), [0, 0.4, 0]), c: times([1, 1, 1], 0.75 + 0.3 * (1 - v)), t: [0, 0.3, 0, 0.5] }));
    const s = NORTH - 0.14 + i * 0.085, top = lineAt(s) - 0.05;
    ivy(m, ring(s, OUT + 0.06, top), ring(s + 0.07, OUT + 0.06, top + 0.55), 2 + 1.4 * hash(i, 2, 460), times(outAt(s), 0.08), i % 2 ? HUNG2 : HUNG, 0.9);
  }
  return m.finish();
}

// ---- The ruin.

/** A wall of the house: from a to b along its middle, and how many courses are left of it, stretch by stretch. */
type Wall = { a: readonly [number, number]; b: readonly [number, number]; tops: readonly number[]; row: number };
const THICK = 0.7, DOOR: V3 = [-1.5, 0, -3.65], SPRING = 2.3;
// The back wall is the highest, with what was a window; the sides go down toward the front, which is all but gone
// but for the arch of its door.
const WALLS: readonly Wall[] = [
  { a: [-5.8, 3.65], b: [5.8, 3.65], tops: [4, 5, 7, 8, 8, 7, 6, 2, 2, 6, 7, 6, 5, 3, 3, 4], row: 500 },
  { a: [-5.45, 3.3], b: [-5.45, -4], tops: [4, 4, 5, 3, 3, 2, 2, 1, 1, 2], row: 520 },
  { a: [5.45, 3.3], b: [5.45, -4], tops: [4, 3, 3, 3, 3, 2, 2, 1, 0, 1], row: 540 },
  { a: [-5.1, -3.65], b: [-3.3, -3.65], tops: [1, 2, 3], row: 560 },
  { a: [0.3, -3.65], b: [5.1, -3.65], tops: [4, 3, 1, 0, 0, 1, 2], row: 580 },
];
/** Stone in the wood: green from the ground up, where it never dries. */
const damp = (y: number, k = 1): V3 => times(between([1.08, 1.07, 1.02], [0.6, 0.86, 0.52], 0.7 * (1 - smooth(0.1, 2.4, y))), k);
/** Blocks that fell and lie where they fell: x, z, half sides, yaw, pitch. */
const FELL: readonly (readonly [number, number, number, number, number, number, number])[] = [
  [2.9, -4.6, 0.38, 0.24, 0.26, 0.5, 0.12], [3.6, -5.0, 0.3, 0.22, 0.24, 1.9, -0.2], [3.3, -2.9, 0.36, 0.25, 0.25, 2.6, 0.1], [4.3, -4.5, 0.27, 0.2, 0.2, 0.9, 0.3],
  [0.2, 2.6, 0.4, 0.26, 0.27, 0.2, 0.08], [-0.7, 2.3, 0.3, 0.22, 0.25, 1.2, -0.15], [0.9, 4.7, 0.36, 0.24, 0.26, 2.2, 0.2], [-4.6, -2.6, 0.34, 0.23, 0.25, 0.8, 0.1],
  [-6.3, -2.2, 0.32, 0.22, 0.24, 2.9, 0.25], [-3.7, -4.9, 0.36, 0.25, 0.27, 0.3, 0.2], [0.9, -4.8, 0.3, 0.22, 0.22, 1.4, -0.1], [3.9, 1.9, 0.42, 0.26, 0.28, 0.1, 0.05],
];
const BASIN = 1.15, TREE: V3 = [5.45, courses(3), 0.4];
const LEAVES = (n: number): Part => { const x = (n % 4) * 32, y = 64 + floor(n / 4) * 32; return [(x + 1) / N, (y + 1) / N, (x + 31) / N, (y + 31) / N]; };

type Stand = [x: number, z: number, r: number, low: boolean];
function wall(m: Maker, w: Wall, stands: Stand[]): void {
  const n = w.tops.length, dx = w.b[0] - w.a[0], dz = w.b[1] - w.a[1], far = hypot(dx, dz), along: V3 = [dx / far, 0, dz / far], side: V3 = [-along[2], 0, along[0]], h = THICK / 2;
  const edge = (i: number) => (i <= 0 ? 0 : i >= n ? far : far * (i + (hash(i, 1, w.row) - 0.5) * 0.4) / n), at = (d: number, s: number, y: number): V3 => [w.a[0] + along[0] * d + side[0] * s, y, w.a[1] + along[2] * d + side[2] * s];
  const top = (i: number) => (i < 0 || i >= n || !w.tops[i] ? 0 : courses(w.tops[i]!) - (hash(i, 2, w.row) < 0.3 ? 0.1 : 0));
  for (let i = 0; i < n; i++) {
    const y = top(i), d0 = edge(i), d1 = edge(i + 1), shade = 0.86 + 0.26 * hash(i, 3, w.row);
    if (!y) continue;
    for (const s of [-1, 1]) quad(m, [at(d0, s * h, -0.8), at(d1, s * h, -0.8), at(d1, s * h, y), at(d0, s * h, y)], times(side, s), 'ashlar', (p, k) => [(k === 0 || k === 3 ? d0 : d1) / ASH + w.row * 0.13 + s * 0.3, p[1] / ASH], (p) => damp(p[1], shade));
    const green = hash(i, 4, w.row) < 0.6;
    quad(m, [at(d0, -h, y), at(d1, -h, y), at(d1, h, y), at(d0, h, y)], UP, green ? 'moss' : 'stone', (p) => [p[0] / (green ? 1.6 : ROCK), p[2] / (green ? 1.6 : ROCK)], green ? [0.8, 0.9, 0.62] : times(TREAD, 0.8 * shade), green ? [0, 0.2, 0, 0.3] : DRY);
    for (const [j, d, dir] of [[i - 1, d0, -1], [i + 1, d1, 1]] as const) {
      const low = top(j) || -0.8;
      if (low < y) quad(m, [at(d, -h, low), at(d, h, low), at(d, h, y), at(d, -h, y)], times(along, dir), 'ashlar', (p, k) => [(k === 0 || k === 3 ? 0 : THICK) / ASH + i * 0.31, p[1] / ASH], (p) => damp(p[1], shade * 0.9));
    }
    // A stone or two lie loose on a broken top.
    if (hash(i, 6, w.row) < 0.4) lying(m, at((d0 + d1) / 2, (hash(i, 7, w.row) - 0.5) * 0.2, y + 0.13), [0.24 + 0.1 * hash(i, 8, w.row), 0.15, 0.2], hash(i, 9, w.row) * 3, 0.1, w.row + i, 'stone', times(TREAD, 0.75 + 0.3 * hash(i, 5, w.row)));
    for (let d = d0 + 0.3; d < d1 + 0.01; d += 0.55) { const p = at(min(d, d1 - 0.2), 0, 0); stands.push([round(p[0] * 100) / 100, round(p[2] * 100) / 100, 0.42, y < 1.2]); }
  }
}

function ruin(): Pick<Places, 'ruin' | 'glows' | 'stands'> {
  const m = maker(), g = maker(), roll = dice(600), stands: Stand[] = [];
  for (const w of WALLS) wall(m, w, stands);

  // The arch of the door: two piers of big stones, a stone that juts on each, and the ring of wedges they bear, its
  // middle one with the curl. Over its left shoulder a little of the wall is still up.
  const [x0, , z0] = DOOR, deep = 0.36, cy = SPRING + 0.14;
  for (const s of [-1, 1]) {
    for (let k = 0; k < 4; k++) squared(m, [x0 + s * 1.42, (k + 0.5) * SPRING / 4, z0], [0.42, 0, 0], [0, SPRING / 8, 0], [0, 0, deep], 610 + k + s * 5, 'stone', ROCK, times(damp(k * 0.6, 1.75), 0.85 + 0.3 * roll()), k ? 'b-b+' : 'b+', 0.09);
    squared(m, [x0 + s * 1.4, SPRING + 0.07, z0], [0.5, 0, 0], [0, 0.07, 0], [0, 0, deep + 0.06], 620 + s, 'stone', ROCK, times(TREAD, 0.95), '', 0.05);
    stands.push([x0 + s * 1.42, z0, 0.42, false]);
  }
  const P = (r: number, a: number, z: number): V3 => [x0 + cos(a) * r, cy + sin(a) * r, z0 + z];
  for (let k = 0; k < 9; k++) {
    const key = k === 4, a0 = k * PI / 9 + 0.012, a1 = (k + 1) * PI / 9 - 0.012, am = (a0 + a1) / 2, ri = 1 + (hash(k, 1, 625) - 0.5) * 0.05, ro = 1.48 + (hash(k, 2, 625) - 0.5) * 0.08 + (key ? 0.12 : 0), d = deep + (key ? 0.05 : (hash(k, 3, 625) - 0.5) * 0.04);
    const tint = times(WARM, (0.85 + 0.3 * hash(k, 4, 625)) * (key ? 1.12 : 1)), front: Lies = (p) => [p[0] / ROCK + k * 0.37, p[1] / ROCK + k * 0.61], round: Lies = (p, i) => [p[2] / ROCK + k * 0.4, (i === 0 || i === 3 ? a0 : a1) * 1.2 / ROCK * 3];
    for (const s of [-1, 1]) quad(m, [P(ri, a0, s * d), P(ro, a0, s * d), P(ro, a1, s * d), P(ri, a1, s * d)], [0, 0, s], 'stone', front, tint);
    quad(m, [P(ri, a0, -d), P(ri, a1, -d), P(ri, a1, d), P(ri, a0, d)], [-cos(am), -sin(am), 0], 'stone', round, times(tint, 0.7));
    quad(m, [P(ro, a0, -d), P(ro, a1, -d), P(ro, a1, d), P(ro, a0, d)], [cos(am), sin(am), 0], 'stone', round, times(tint, sin(am) > 0.6 ? 0.9 : 1));
  }
  curl(m, [x0, cy + 1.3, z0 - deep - 0.075], [1, 0, 0], UP, 0.15, times(TREAD, 1.2));
  for (const [x, y, hx, hy, row] of [[-1.66, cy + 0.3, 0.3, 0.26, 630], [-1.52, cy + 0.82, 0.27, 0.25, 631], [-0.98, cy + 1.4, 0.3, 0.2, 632]] as const) squared(m, [x0 + x, y, z0], [hx, 0, 0], [0, hy, 0], [0, 0, deep - 0.02], row, 'stone', ROCK, times(TREAD, 0.8 + 0.25 * roll()), '', 0.12);
  // Ivy hangs from it: over its right shoulder and into the door, down its right pier, and behind.
  ivy(m, [x0 - 0.3, cy + 1.56, z0 - deep - 0.07], [x0 + 1.15, cy + 1.2, z0 - deep - 0.07], 1.5, [0, 0, -0.1], HUNG, 1);
  ivy(m, [x0 + 0.95, cy + 1.0, z0 - deep - 0.08], [x0 + 1.95, cy + 0.25, z0 - deep - 0.08], 1.9, [0.05, 0, -0.08], HUNG2, 0.85);
  ivy(m, [x0 + 0.5, cy + 1.5, z0 + deep + 0.07], [x0 - 1.2, cy + 1.3, z0 + deep + 0.07], 1.7, [0, 0, 0.1], HUNG2, 0.9);
  ivy(m, [-4.4, courses(8) + 0.05, 3.65 - THICK / 2 - 0.06], [-2.4, courses(8) + 0.05, 3.65 - THICK / 2 - 0.06], 2.6, [0, 0, -0.08], [0.1, EDGE, 0.9, 1 - EDGE], 0.8);

  squared(m, [0, courses(5) + 0.23, 3.65], [1.02, 0, 0], [0, 0.23, 0], [0, 0, THICK / 2 + 0.03], 636, 'stone', ROCK, times(WARM, 0.9), '', 0.05);
  // The floor: slabs where they still lie, none where ferns have come up between them, and one under the arch.
  for (let i = -4; i <= 4; i++) for (let j = -2; j <= 2; j++) {
    const x = i * 1.12 + (j % 2 ? 0.4 : 0), z = j * 1.18 - 0.1;
    if (hypot(x, z) < BASIN + 0.55 || abs(x) > 4.9 || hash(i, j, 640) < 0.34 + 0.12 * smooth(0, 5, x)) continue;
    const y = 0.035 + 0.03 * hash(i, j, 641), c = (sx: number, sz: number): V3 => [x + sx * (0.5 + 0.08 * hash(i * 2 + sx, j * 2 + sz, 642)), y, z + sz * (0.53 + 0.08 * hash(i * 2 + sx, j * 2 + sz, 643))];
    quad(m, [c(-1, -1), c(1, -1), c(1, 1), c(-1, 1)], UP, 'stone', (p) => [p[0] / (ROCK * 1.3) + i * 0.37, p[2] / (ROCK * 1.3) + j * 0.61], times(between(TREAD, [0.8, 1.1, 0.6], 0.5 * hash(i, j, 644)), 0.75 + 0.3 * hash(i, j, 645)));
  }
  quad(m, [[x0 - 1, 0.06, z0 - 0.75], [x0 + 1, 0.06, z0 - 0.75], [x0 + 1, 0.06, z0 + 0.6], [x0 - 1, 0.06, z0 + 0.6]], UP, 'stone', (p) => [p[0] / (ROCK * 1.3), p[2] / (ROCK * 1.3)], times(TREAD, 0.9));
  FELL.forEach(([x, z, hx, hy, hz, yaw, pitch], i) => { lying(m, [x, hy * 0.75, z], [hx, hy, hz], yaw, pitch, 650 + i, 'stone', times(damp(0.6, 1.4), 0.8 + 0.3 * hash(i, 1, 650))); stands.push([x, z, 0.35, true]); });

  // The basin in the middle, knee high, and the still dark water in it.
  const rim = (k: number, top: boolean) => times(damp(top ? 0.9 : 0, 1.4), 0.85 + 0.25 * hash(k, 1, 660));
  band(m, [0, 0, 0], BASIN + 0.04, -0.3, BASIN, 0.5, 12, 'stone', 2, 0, 0.8 / ROCK, rim);
  band(m, [0, 0, 0], BASIN, 0.5, BASIN - 0.27, 0.5, 12, 'stone', 2, 0.3, 0.3 + 0.27 / ROCK, (k) => times(TREAD, 0.85 + 0.25 * hash(k, 2, 660)));
  band(m, [0, 0, 0], BASIN - 0.27, 0.5, BASIN - 0.3, 0.3, 12, 'stone', 2, 0.6, 0.66, () => times(TREAD, 0.45));
  disc(m, [0, 0.39, 0], BASIN - 0.27, 12, 'plain', 1, () => [0.012, 0.028, 0.034], [0, 0, 0, 1]);
  stands.push([0, 0, 0.6, true]);
  for (let k = 0; k < 8; k++) stands.push([round(cos(k * PI / 4) * 75) / 100, round(sin(k * PI / 4) * 75) / 100, 0.45, true]);

  // A young tree stands on the right wall, its roots over the stones and down both faces into the ground.
  const bark = (u: number): V3 => times([1.05, 1.02, 0.95], mix(0.8, 1.05, u));
  const trunk: V3[] = [plus(TREE, [0, -0.08, 0]), plus(TREE, [-0.16, 1.0, 0.06]), plus(TREE, [-0.46, 2.2, -0.1]), plus(TREE, [-0.6, 3.4, 0.02]), plus(TREE, [-0.66, 4.5, -0.04])];
  limb(m, trunk, [0.17, 0.13, 0.1, 0.07, 0.035], 6, 'paleBark', bark, (u) => 0.12 * u * u);
  for (let i = 0; i < 6; i++) {
    const s = i % 2 ? 1 : -1, dz = [-1, -0.75, -0.1, 0.25, 0.8, 1][i]!, w = 0.8 + 0.4 * hash(i, 1, 670);
    limb(m, [plus(TREE, [0, 0.03, 0]), plus(TREE, [s * 0.27, 0.06, dz * 0.35]), plus(TREE, [s * 0.42, -0.35, dz * 0.75]), plus(TREE, [s * 0.44, -1.05, dz * 1.1]), [TREE[0] + s * 0.75, -0.12, TREE[2] + dz * 1.45]], [0.11, 0.1, 0.08, 0.065, 0.045].map((v) => v * w), 5, 'paleBark', (u) => times(bark(1 - u), 0.85), still, 1, 1.6, undefined, true);
  }
  for (let i = 0; i < 7; i++) {
    const from = between(trunk[min(4, 2 + (i >> 1))]!, trunk[min(4, 3 + (i >> 1))]!, i % 2 ? 0.7 : 0.2), a = i * 2.4 + 0.5, far = 1.7 - 0.14 * i, out: V3 = [cos(a), 0, sin(a)], end = plus(from, plus(times(out, far), [0, 0.5 + 0.2 * roll(), 0]));
    limb(m, [from, plus(between(from, end, 0.5), [0, 0.14, 0]), end], [0.045, 0.03, 0.012], 3, 'paleBark', bark, (u) => 0.2 + 0.4 * u);
    for (let k = 0; k < 4; k++) {
      const at = plus(between(from, end, 0.35 + 0.25 * k), [0, 0.02 + 0.1 * (k % 2), 0]), turn = a + (k - 1.5) * 0.8, d: V3 = [cos(turn), 0.16 - 0.14 * k, sin(turn)], across = times(unit(cross(d, UP)), 0.6);
      sheet(m, flat(plus(at, times(d, -0.3)), times(d, 1.2), across), 'leavesLight', LEAVES((i * 3 + k) % 8), (_, __, v) => ({ n: [d[0] * 0.3, 1, d[2] * 0.3], c: times([1, 1, 1], 0.8 + 0.3 * v), t: [0.5 + 0.4 * v, 0.6, 0, 0.3] }));
    }
  }

  // What glows: moss in the joints and small caps in threes, around the basin's foot and on its rim, and up the right
  // side of the arch as far as its crown. It is what one sees first between the trunks at night.
  const GLOW: Trait = [0, 0.3, 1, 0.3], TEAL: V3 = [0.5, 1.6, 1.3];
  // Moss in a joint from a to b on a face that looks toward n: ragged, thinning toward b, not equally bright along it.
  const seam = (a: V3, b: V3, n: V3, wide: number, row: number) => {
    const d = less(b, a), far = hypot(d[0], d[1], d[2]), across = times(unit(cross(n, d)), wide), ids: number[][] = [];
    for (let i = 0; i <= 3; i++) {
      const mid = plus(plus(a, times(d, i / 3)), times(n, 0.014)), w = i === 3 ? 0.25 : (1.2 - 0.25 * i) * (0.6 + 0.8 * hash(i, row, 682)), bright = 0.4 + 0.6 * hash(i, row, 683);
      ids.push([-1, 1].map((s) => g.corner(plus(mid, times(across, s * w)), n, times(TEAL, bright), far * i / 3 / 1.6 + row * 0.13, s * wide * w / 1.6 + row * 0.29, 'moss', [0, 0.2, bright, 0.3])));
    }
    for (let i = 0; i < 3; i++) { g.face(ids[i]![0]!, ids[i]![1]!, ids[i + 1]![1]!); g.face(ids[i]![0]!, ids[i + 1]![1]!, ids[i + 1]![0]!); }
  };
  // A patch of it on the floor.
  const patch = (at: V3, r: number, row: number) => {
    const mid = g.corner(at, UP, TEAL, at[0] / 1.6, at[2] / 1.6, 'moss', [0, 0.2, 0.9, 0.3]);
    const ids = Array.from({ length: 7 }, (_, i) => { const a = i * 2 * PI / 7, far = r * (0.5 + 0.9 * hash(i, row, 680)), p: V3 = [at[0] + cos(a) * far, at[1], at[2] + sin(a) * far * 0.75]; return g.corner(p, UP, times(TEAL, 0.6), p[0] / 1.6, p[2] / 1.6, 'moss', [0, 0.2, 0.35, 0.3]); });
    for (let i = 0; i < 7; i++) g.face(mid, ids[(i + 1) % 7]!, ids[i]!);
  };
  const caps = (at: V3, n: V3, row: number) => {
    for (let i = 0; i < 3; i++) {
      const r = 0.035 + 0.03 * hash(i, row, 681), side = unit(cross(n, abs(n[1]) > 0.8 ? [1, 0, 0] : UP)), mid = plus(at, plus(times(side, (i - 1) * 0.09), plus(times(n, r * 0.9), [0, abs(n[1]) > 0.8 ? 0.03 : (i - 1) * 0.05, 0])));
      fan(g, plus(mid, [0, r * 0.7, 0]), Array.from({ length: 6 }, (_, j): V3 => [mid[0] + cos(j * 2 * PI / 5) * r, mid[1], mid[2] + sin(j * 2 * PI / 5) * r]), 'plain', [0, 0, 1, 1], (_, __, w) => ({ n: UP, c: w ? [0.12, 0.5, 0.42] : [0.35, 0.8, 0.68], t: GLOW }));
    }
  };
  // Around the basin: where it stands on the floor, up some of its joints, along its rim inside.
  for (let k = 0; k < 12; k++) {
    const a0 = k * PI / 6, a1 = a0 + PI / 6, at = (a: number, r: number, y: number): V3 => [cos(a) * r, y, sin(a) * r], o: V3 = [cos(a0), 0, sin(a0)];
    if (k % 4 !== 3) seam(at(a0, BASIN + 0.1, 0.075), at(a1, BASIN + 0.1, 0.075), UP, 0.07 + 0.08 * hash(k, 1, 684), k);
    if (k % 3 === 0) seam(at(a0, BASIN + 0.03, 0.06), at(a0, BASIN + 0.01, 0.5), o, 0.035, 20 + k);
    if (k % 3 === 1) seam(at(a0, BASIN - 0.25, 0.515), at(a1, BASIN - 0.25, 0.515), UP, 0.035, 40 + k);
    if (k % 3 === 0) caps(at(a0 + 0.2, BASIN + 0.3 + 0.15 * roll(), 0.07), UP, k);
    if (k % 4 === 1) caps(at(a0, BASIN - 0.1, 0.5), UP, 30 + k);
  }
  // A trail of it on the floor from the arch to the basin.
  for (let k = 0; k < 6; k++) patch([mix(x0 + 0.2, -0.75, k / 5) + 0.5 * (roll() - 0.5), 0.078, mix(z0 + 0.5, -1.25, k / 5) + 0.3 * (roll() - 0.5)], 0.2 + 0.14 * roll(), k);
  // Up the right side of the arch: the joints of its pier, toward the door and in it, and of the wedges above as far
  // as its crown.
  for (let k = 1; k <= 4; k++) {
    const y = k * SPRING / 4 - (k === 4 ? 0.02 : 0), far = 0.25 + 0.55 * hash(k, 2, 684), in2 = 0.15 + 0.5 * hash(k, 3, 684);
    if (k !== 2) seam([x0 + 0.97, y, z0 - deep - 0.035], [x0 + 0.97 + far, y + 0.03 * (k - 2), z0 - deep - 0.035], [0, 0, -1], 0.028, 60 + k);
    if (k !== 3) seam([x0 + 0.965, y, z0 - deep - 0.01], [x0 + 0.965, y - 0.02 * k, z0 - deep + in2], [-1, 0, 0], 0.028, 70 + k);
    if (k % 2) caps([x0 + 1.0, y - 0.3, z0 - deep], [-0.7, 0, -0.7], 60 + k);
  }
  for (let k = 1; k <= 4; k++) { const a = k * PI / 9; seam(P(1.02, a, -deep - 0.065), P(1.36 + 0.1 * hash(k, 4, 684), a, -deep - 0.065), [0, 0, -1], 0.035, 90 + k); if (k % 2) caps(P(1.02, a - 0.17, -deep * 0.4), [-cos(a), -sin(a), 0], 80 + k); }
  return { ruin: m.finish(), glows: g.finish(), stands };
}

/** The old places. */
export function growPlaces(): Places {
  return { beacon: beacon(), ...ruin() };
}
