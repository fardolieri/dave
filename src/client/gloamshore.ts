// GLOAM's shore (gloamtypes.ts, `Shore`): what the sea left on the sand, what grows and stands in the water, and what
// marks the way up the mountain, with the four skins only they wear. Driftwood, the wreck and the cairns are built as
// what grows is (gloamflora.ts): limbs and cards. The stacks are beds of rock as the crags are (gloammodels.ts), and
// wear their cards as parts of the same model.
import { hash, mix, smooth } from '../core/gloam';
import { GIRTH, UP, between, cross, cut, dice, fan, flat, hoop, inner, less, limb, maker, plus, sheet, stroke, times, unit, type Maker, type Part, type Roll, type Trait, type V3 } from './gloamflora';
import { FINE, model, rocky, type Look, type Part as Lump } from './gloammodels';
import { dot, grain, ink, type Ink } from './gloamskins';
import { SKIN, type Model, type Painter, type Shore, type Skin } from './gloamtypes';

const { cos, sin, PI, min, max, round, floor, abs } = Math;
const N = SKIN;

// ---- The skins.

/**
 * A frond of wrack from x, y toward `a`: a flat band that bends and forks as it goes, bladders along it. It stays
 * within the square it is given, three texels off its edges.
 */
function frond(px: Float32Array, roll: Roll, x: number, y: number, a: number, far: number, wide: number, pots: readonly Ink[], light: number, box: readonly [number, number, number, number], level = 0): void {
  const bend = (roll() - 0.5) * 1.1, n = max(2, round(far / 4));
  for (let i = 0; i < n; i++) {
    const b = a + bend * i / n, nx = x + cos(b) * far / n, ny = y + sin(b) * far / n, w = max(2, wide * (1 - 0.3 * i / n));
    if (nx < box[0] + 3 + w / 2 || nx > box[2] - 4 - w / 2 || ny < box[1] + 3 + w / 2 || ny > box[3] - 4 - w / 2) return;
    // Its rib is dark, the side the light is on pale.
    stroke(px, x, y, nx, ny, w, w, (_, off) => pots[abs(off) < 0.6 && w > 3 ? 0 : off > 0 ? 2 : 1]!, light);
    if (w > 3 && i % 2 === 1 && roll() < 0.6) for (const s of [-1, 1]) { const bx = round(nx - sin(b) * s * w * 0.3), by = round(ny + cos(b) * s * w * 0.3); dot(px, bx, by, pots[3]!, light); dot(px, bx + 1, by, pots[3]!, light * 0.75); dot(px, bx, by + 1, pots[3]!, light * 1.15); dot(px, bx + 1, by + 1, pots[3]!, light * 0.9); }
    x = nx; y = ny;
  }
  if (level < 2 && far > 8) for (const s of [-1, 1]) frond(px, roll, x, y, a + bend + s * (0.3 + 0.35 * roll()), far * (0.5 + 0.3 * roll()), max(3, wide - 1.2), pots, light, box, level + 1);
}

export const SHORE_SKINS: Partial<Record<Skin, Painter>> = {
  // Wrack, wet: brown, olive and purple, its bladders amber. On the left a heap of it seen from above, as long as the
  // skin is high; on the right two fronds on their stalks, each from the lower edge up.
  weed: cut(31, (px, roll) => {
    const kinds: Ink[][] = [[ink(0x150f0b), ink(0x2e2012), ink(0x4d3516), ink(0x9c7c36)], [ink(0x1a130d), ink(0x3a2915), ink(0x62481d), ink(0xb39244)], [ink(0x170f18), ink(0x301a2b), ink(0x4d2742), ink(0x96784a)], [ink(0x12120b), ink(0x272a15), ink(0x454623), ink(0xa38c3e)]];
    const heap = [0, 0, 64, N] as const;
    // The heap is one wet mass, of every kind in patches; over it lie the fronds that came last, and at its rim they
    // reach out of it.
    for (let y = 4; y < N - 4; y++) for (let x = 4; x < 60; x++) {
      if (Math.hypot((x - 32) / 26, (y - 64) / 58) + 0.4 * (grain(x, y, 9, 311) - 0.5) + 0.25 * (grain(x, y, 23, 312) - 0.5) > 0.84) continue;
      dot(px, x, y, kinds[floor(grain(x, y, 7, 313) * 3.99)]![grain(x, y, 30, 314) > 0.6 ? 1 : 0]!, 0.75 + 0.35 * grain(x, y, 44, 315));
    }
    for (let i = 0; i < 44; i++) {
      const q = i / 44, r = roll() ** 0.6, at = roll() * 2 * PI;
      frond(px, roll, 32 + cos(at) * r * 17, 64 + sin(at) * r * 46, i % 3 ? at + (roll() - 0.5) : roll() * 2 * PI, 9 + roll() * 14, 3.5 + roll() * 2.5, kinds[floor(roll() * 3.99)]!, 0.7 + 0.4 * q, heap);
    }
    for (let n = 0; n < 2; n++) {
      const x0 = 64 + n * 32, box = [x0, 0, x0 + 32, N] as const, pots = kinds[n ? 2 : 1]!;
      stroke(px, x0 + 16, 2, x0 + 15 + n * 2, 30, 3, 3, pots[1]!);
      for (const [y, a, far] of [[14, 0.8, 18], [20, 2.3, 22], [30, 1.15, 46], [30, 1.95, 54], [26, 1.55, 30]] as const) frond(px, roll, x0 + 16, y, a + (roll() - 0.5) * 0.3, far, 8, pots, 0.85 + 0.25 * roll(), box);
      for (const [y, a, far] of [[30, 1.5, 70], [28, 1.05, 34], [28, 2.05, 38]] as const) frond(px, roll, x0 + 16, y, a + (roll() - 0.5) * 0.2, far, 7, kinds[n ? 0 : 3]!, 1.05, box);
    }
  }),
  // What the sea grows on rock and wood, in the skin's lower half; it goes around. From the lowest water up: black slime
  // and weed, beds of mussels in it, over them barnacles, crowded and then fewer.
  barnacle: cut(32, (px, roll) => {
    const slime = [ink(0x0c100c), ink(0x151c12), ink(0x212a18), ink(0x333c1f)], shell = [ink(0x3a372f), ink(0x8f8b7c), ink(0xbdb8a6), ink(0xdedac8)], blue = [ink(0x0b0d15), ink(0x171d2e), ink(0x39445f)];
    for (let y = 0; y < 30; y++) for (let x = 0; x < N; x++) if (y < 9 + 12 * grain(x, 0, 9, 321) + 5 * grain(x, 3, 31, 322)) dot(px, x, y, slime[min(3, floor(grain(x, y, 20, 323) * 2.6 + y / 14))]!, 0.9 + 0.2 * hash(x, y, 324));
    for (let i = 0; i < 60; i++) {
      const x = roll() * N, y = 3 + roll() ** 1.4 * 20, a = PI / 2 + (roll() - 0.5) * 1.5, l = 4 + roll() * 2.5;
      stroke(px, x, y, x + cos(a) * l, y + sin(a) * l, 3, 1.5, (q, off) => blue[off > 0.4 && q < 0.7 ? 2 : q < 0.25 ? 0 : 1]!);
    }
    const beds = Array.from({ length: 22 }, () => [roll() * N, 8 + roll() ** 1.3 * 40, 3 + roll() * 7] as const);
    for (let i = 0; i < 420; i++) {
      const [bx, by, br] = beds[i % beds.length]!, x = round(bx + (roll() + roll() - 1) * br * 1.6), y = round(by + (roll() + roll() - 1) * br);
      if (y < 5 || y > 60 || roll() < (y - 14) / 60) continue;
      const big = roll() > 0.6;
      for (let dy = -1; dy <= (big ? 2 : 1); dy++) for (let dx = -1; dx <= (big ? 2 : 1); dx++) {
        const rim = dx === -1 || dy === -1 || dx === (big ? 2 : 1) || dy === (big ? 2 : 1);
        if (rim && abs(dx - (big ? 0.5 : 0)) + abs(dy - (big ? 0.5 : 0)) > (big ? 2.5 : 1.5)) continue;
        dot(px, x + dx, y + dy, rim ? shell[1 + (dy > 0 ? 2 : dx > 0 ? 1 : 0)]! : shell[0]!);
      }
    }
  }, true),
  // Reeds, two clumps side by side, each from under the water (the lowest quarter) to its tips: green below, paler
  // above, long leaves that leave the stalks and hang. The right one bears brown heads.
  reeds: cut(33, (px, roll) => {
    const pots = [ink(0x1b2316), ink(0x2e4424), ink(0x435c2a), ink(0x5f7636), ink(0x7d8840), ink(0x9a9650), ink(0xbbae72)], head = [ink(0x33200f), ink(0x57361c), ink(0x7c5330)];
    const tone = (y: number, lit = 0) => pots[max(0, min(6, floor((y - 2) / 24 + lit * (y > 70 ? 1 : 0.5))))]!;
    for (let n = 0; n < 2; n++) {
      const x0 = n * 64, stalks = 9;
      for (let i = 0; i < stalks; i++) {
        const heads = n === 1 && i % 2 === 0, tall = heads ? 84 + roll() * 24 : 66 + roll() * 56, lean = (roll() - 0.5) * 0.2 + (i / (stalks - 1) - 0.5) * 0.22;
        let x = x0 + 13 + (i + 0.7 * roll()) * 38 / stalks, a = PI / 2 - lean * 0.4;
        const knots: [number, number, number][] = [];
        for (let y = 2; y < tall; y += 5) {
          a -= lean * 0.08;
          const nx = x + cos(a) * 5, ny = min(tall, y + 5);
          if (nx < x0 + 5 || nx > x0 + 58) break;
          stroke(px, x, y, nx, ny, y < tall * 0.55 ? 2 : 1, y < tall * 0.5 ? 2 : 1, (_, off) => tone(y, off > 0.2 ? 1 : 0));
          if (y > 24 && y < tall * 0.8 && roll() < 0.42) knots.push([nx, ny, a]);
          x = nx;
        }
        // A leaf leaves the stalk steeply, bends out and lets its end hang.
        for (const [kx, ky, ka] of knots) {
          const side = roll() > 0.5 ? 1 : -1, far = 16 + roll() * 20;
          let lx = kx, ly = ky, la = ka - side * (0.25 + 0.2 * roll());
          for (let s = 0; s < far; s += 4) {
            la -= side * (0.1 + 0.16 * s / far);
            const nx = lx + cos(la) * 4, ny = ly + sin(la) * 4;
            if (nx < x0 + 4 || nx > x0 + 59 || ny > 123) break;
            stroke(px, lx, ly, nx, ny, s < far * 0.5 ? 2 : 1, 1, tone(ly, s > far * 0.5 ? 2 : 1));
            lx = nx; ly = ny;
          }
        }
        if (heads && x > x0 + 6 && x < x0 + 57) {
          for (let y = tall - 16; y < tall - 3; y++) for (let k = -1; k <= 1; k++) dot(px, round(x) + k, round(y), head[k + 1]!, y > tall - 6 || y < tall - 14 ? 0.85 : 1);
          for (let y = tall - 3; y < min(124, tall + 6); y++) dot(px, round(x), round(y), pots[5]!);
        }
      }
    }
  }),
  // Lilies. In the lowest quarter four pads from above, each slit to its middle from the right: green, its veins paler,
  // its rim red; the last one old and yellow. Over them two petals, white, blushing toward the foot, and the flower's heart.
  lily: cut(34, (px, roll) => {
    const greens = [[ink(0x2f4a1c), ink(0x46682a), ink(0x5f8436), ink(0x86a24e)], [ink(0x2a4420), ink(0x3f602e), ink(0x567a3c), ink(0x7c9a55)], [ink(0x35501e), ink(0x4f702a), ink(0x6b8c38), ink(0x93a853)], [ink(0x4d4a1c), ink(0x736a26), ink(0x948634), ink(0xb5a550)]], rim = ink(0x6d3a24), rot = ink(0x40301a);
    for (let n = 0; n < 4; n++) {
      const x0 = n * 32 + 15.5, y0 = 15.5, pots = greens[n]!, turn = roll() * 2;
      for (let y = 1; y < 31; y++) for (let x = -14; x <= 15; x++) {
        const dx = x - 0.5, dy = y - y0, r = Math.hypot(dx, dy), a = Math.atan2(dy, dx);
        if (r > 14 + 0.7 * sin(a * 3 + turn) || (abs(a) < 0.3 && r > 2)) continue;
        const vein = abs(((a + turn) * 11 / (2 * PI)) % 1 - 0.5) * r < 0.55 && r > 2.5;
        const c = r > 13 ? (hash(x, y, n + 341) > 0.35 ? rim : pots[1]!) : vein ? pots[3]! : pots[grain(x + n * 32, y, 19, 342) > 0.55 ? 2 : grain(x + n * 32, y, 31, 343) > 0.7 ? 0 : 1]!;
        dot(px, x0 + x, y, hash(floor(x / 2), floor(y / 2), n + 344) < (n === 3 ? 0.12 : 0.025) ? rot : c, (0.86 + 0.02 * r) * (0.94 + 0.12 * hash(x, y, 345)));
      }
    }
    const petal = [ink(0xf3e9e2), ink(0xe9d2d2), ink(0xd59fae), ink(0xb5758e)];
    for (let n = 0; n < 2; n++) for (let y = 40; y < 88; y++) {
      const v = (y - 40) / 48, half = 11 * sin(PI * min(1, 0.12 + 0.88 * v) ** 0.8) ** 0.7;
      for (let x = -12; x <= 12; x++) if (abs(x) <= half) dot(px, 16 + n * 32 + x, y, petal[min(3, floor((1 - v) * 3.2 + 0.9 * grain(x + n * 40, y, 27, 346) - 0.3 + (n ? 0.4 : 0)))] ?? petal[0]!, abs(x) < 1 ? 0.9 : 1);
    }
    for (let y = 40; y < 64; y++) for (let x = 66; x < 94; x++) dot(px, x, y, hash(x, y, 347) > 0.5 ? ink(0xe8b02c) : ink(0xb97a18));
  }),
};

// ---- The shapes.

const still = () => 0;
/** The squares of `weed`: the heap, and a frond. Of `barnacle`: the band. Of `reeds`: a clump. */
const HEAP: Part = [1 / N, 1 / N, 63 / N, 127 / N], FROND = (n: number): Part => [(65 + n * 32) / N, 1 / N, (95 + n * 32) / N, 127 / N];
const BAND_V = [1 / N, 62 / N] as const, CLUMP = (n: number): Part => [(n * 64 + 1) / N, 1 / N, (n * 64 + 63) / N, 127 / N];
/** Weed is wet: it shines, and light comes through it. */
const WET: Trait = [0, 0.55, 0, 1];
/** Wood the sea has bleached, laid over `deadwood`: paler toward a limb's end, and no two limbs quite alike. */
const bleached = (row: number, k = 1) => (u: number): V3 => times([1.16, 1.12, 1.04], k * mix(0.8, 1, u) * (0.9 + 0.2 * hash(row, 1, 811)));

/**
 * A stone: a box no corner of which is where it should be, its upper corners `drawn` in, with no face underneath. Its
 * skin lies flat on every face, `size` metres to a whole one. `wet` is its gloss; `soft` rounds its light, for a pebble.
 */
function stone(m: Maker, at: V3, half: V3, turn: number, row: number, skin: Skin, size: number, tint: V3, tip = 0, drawn = 0.78, wet = 0, soft = 0): void {
  const c = cos(turn), s = sin(turn);
  const ps = Array.from({ length: 8 }, (_, i): V3 => {
    const top = i & 2 ? drawn : 1, x = (i & 1 ? 1 : -1) * half[0] * top * (0.72 + 0.5 * hash(i, 1, row)), z = (i & 4 ? 1 : -1) * half[2] * top * (0.72 + 0.5 * hash(i, 3, row));
    const y = (i & 2 ? 1 : -1) * half[1] * (i & 2 ? 0.75 + 0.5 * hash(i, 2, row) : 1) + x * tip;
    return [at[0] + x * c - z * s, at[1] + y, at[2] + x * s + z * c];
  });
  for (const f of [[2, 3, 7, 6], [0, 1, 3, 2], [5, 4, 6, 7], [4, 0, 2, 6], [1, 5, 7, 3]]) {
    const q = f.map((i) => ps[i]!), mid = times(q.reduce(plus), 0.25);
    let n = unit(cross(less(q[1]!, q[0]!), less(q[3]!, q[0]!)));
    if (inner(n, less(mid, at)) < 0) n = times(n, -1);
    const lies = (p: V3): [number, number] => abs(n[1]) > 0.7 ? [p[0] / size, p[2] / size] : abs(n[0]) > abs(n[2]) ? [p[2] / size, p[1] / size] : [p[0] / size, p[1] / size];
    const ids = q.map((p) => { const [u, v] = lies(p); return m.corner(p, soft ? unit(plus(n, times(unit(less(p, [at[0], at[1] - half[1], at[2]])), soft))) : n, times(tint, n[1] < 0.3 ? 1.25 : 1.5), u + row * 0.37, v + row * 0.61, skin, [0, 0, 0, wet]); });
    m.face(ids[0]!, ids[1]!, ids[2]!); m.face(ids[0]!, ids[2]!, ids[3]!);
  }
}

// Driftwood, bleached silver. A whole trunk lies along x, its foot at -x, its roots in the air, washed clean of
// earth; its other end broke off. A forked limb, propped on its fork. A heap of sticks as a wave left them.
function drift(kind: number): Model {
  const m = maker(), roll = dice(300 + kind);
  if (kind === 0) {
    const x0 = -2.7, x1 = 3.1, thick = (x: number) => mix(0.3, 0.16, (x - x0) / (x1 - x0)) * (x < x0 + 0.6 ? mix(1.5, 1, (x - x0) / 0.6) : 1);
    const at = (x: number): V3 => [x, mix(0.5, 0.2, smooth(x0, x1, x)) + 0.03 * sin(x * 1.3), 0.2 * sin(x * 0.45 + 0.4)];
    const xs = [x0, x0 + 0.3, x0 + 0.6, -1, 0.4, 1.8, x1], sides = 8;
    limb(m, xs.map(at), xs.map(thick), sides, 'deadwood', bleached(1), still, 1, GIRTH, undefined, true);
    const ring = (x: number, r: number): V3[] => Array.from({ length: sides + 1 }, (_, j): V3 => { const c = at(x), a = 2 * PI * j / sides; return [x, c[1] - sin(a) * r, c[2] + cos(a) * r]; });
    // Its foot, between the roots; its other end, in splinters around a hollow.
    fan(m, plus(at(x0), [-0.22, 0, 0]), ring(x0, thick(x0)), 'deadwood', [0, 0, 1, 0.2], (p, _, v) => ({ n: [-1, (p[1] - at(x0)[1]) * v, p[2] * v], c: [0.86, 0.82, 0.76], t: [0, 0, 0, 0.3] }));
    const end = ring(x1, thick(x1)), mid = at(x1);
    for (let j = 0; j < sides; j++) {
      const a = 2 * PI * (j + 0.5) / sides, far = 0.12 + 0.45 * roll() + 0.3 * max(0, -sin(a)) ** 2;
      fan(m, [x1 + far, mid[1] - sin(a) * thick(x1) * 0.85, mid[2] + cos(a) * thick(x1) * 0.85], [end[j]!, end[j + 1]!], 'deadwood', [j / sides, (2.2 + far) / GIRTH, (j + 1) / sides, 2.2 / GIRTH], (p, _, v) => ({ n: [0.3, p[1] - mid[1], p[2] - mid[2]], c: v ? [1.1, 1.06, 1] : [1.3, 1.18, 1], t: [0, 0, 0, 0.3] }));
    }
    fan(m, at(x1 - 0.7), end, 'deadwood', [0, 0, 1, 0.4], () => ({ n: [1, 0.3, 0], c: [0.3, 0.26, 0.22], t: [0, 0, 0, 0.2] }));
    // The roots: they leave the foot to all sides and bend back over it, the upper ones long, a fork in some. What
    // pointed down is short: the sand has it.
    const foot = at(x0);
    for (let j = 0; j < 10; j++) {
      const a = j / 10 * 2 * PI + (roll() - 0.5) * 0.45, up = cos(a), o: V3 = [0, up, sin(a)], t: V3 = [0, -sin(a), up];
      const far = up > -0.25 ? 0.6 + 1.2 * roll() ** 1.3 : 0.4 + 0.3 * roll(), bend = (roll() < 0.5 ? -1 : 1) * (0.35 + 0.6 * roll()), back = 0.15 + 0.55 * roll();
      const on = (out: number, x: number, turn: number): V3 => plus(foot, plus([x, 0, 0], plus(times(o, out), times(t, turn))));
      const path = [on(0.2, 0.1, 0), on(0.3 + 0.3 * far, -0.18 - 0.1 * back, bend * 0.06 * far), on(0.3 + 0.68 * far, -0.3 - 0.4 * back * far, bend * 0.34 * far), on(0.3 + 0.92 * far, -0.3 - 0.75 * back * far, bend * 0.8 * far), on(0.3 + far, -0.2 - 1.05 * back * far, bend * 1.25 * far - 0.12 * far * t[1])];
      limb(m, path, [0.16, 0.115, 0.075, 0.04, 0], 4, 'deadwood', bleached(10 + j), still, 0.3, GIRTH);
      if (far > 0.9) limb(m, [path[2]!, plus(path[2]!, plus(times(t, -bend * 0.35 * far), plus(times(o, 0.2 * far), [-0.1, 0, 0]))), plus(path[2]!, plus(times(t, -bend * 0.75 * far), plus(times(o, 0.3 * far), [-0.3 * far, 0, 0])))], [0.05, 0.035, 0], 3, 'deadwood', bleached(30 + j), still, 0.1, GIRTH);
    }
    // What is left of its limbs: stubs, and one that still reaches up and forks.
    for (const [x, a, far] of [[-1.2, 0.7, 0.35], [0.1, -1.1, 0.5], [2.2, 0.3, 0.3], [1.6, 2.2, 0.3]] as const) {
      const o: V3 = [0.2, cos(a), sin(a)], from = plus(at(x), times(o, thick(x) * 0.7));
      limb(m, [from, plus(from, times(o, thick(x) * 0.3 + far))], [0.075, 0.05], 4, 'deadwood', bleached(50 + round(x * 3)), still, 0.2, GIRTH);
    }
    const from = plus(at(0.9), [0, 0.15, -0.1]), knee = plus(from, [0.25, 0.7, -0.4]), tip = plus(knee, [0.55, 0.75, -0.15]);
    limb(m, [from, knee, plus(knee, [0.3, 0.45, -0.15]), tip], [0.1, 0.075, 0.05, 0.02], 5, 'deadwood', bleached(60), still, 0.25, GIRTH);
    limb(m, [knee, plus(knee, [-0.25, 0.4, -0.45]), plus(knee, [-0.3, 0.8, -0.75])], [0.05, 0.035, 0], 3, 'deadwood', bleached(61), still, 0.12, GIRTH);
    return m.finish();
  }
  if (kind === 1) {
    // It lies on its thick end and on one arm of its fork; the other arm stands up.
    const fork: V3 = [0.35, 0.3, 0];
    limb(m, [[-1.3, 0.08, 0.15], [-0.5, 0.2, -0.05], fork], [0.1, 0.085, 0.07], 6, 'deadwood', bleached(70), still, 0.3, GIRTH);
    limb(m, [fork, [0.85, 0.2, 0.4], [1.25, 0.05, 0.75]], [0.06, 0.045, 0.02], 5, 'deadwood', bleached(71), still, 0.2, GIRTH);
    limb(m, [fork, [0.75, 0.62, -0.3], [1.05, 1.02, -0.4], [1.2, 1.3, -0.65]], [0.055, 0.045, 0.03, 0], 5, 'deadwood', bleached(72), still, 0.2, GIRTH);
    limb(m, [[0.75, 0.62, -0.3], [1.1, 0.7, -0.75]], [0.03, 0], 3, 'deadwood', bleached(73), still, 0.1, GIRTH);
    limb(m, [[-0.5, 0.2, -0.05], [-0.6, 0.45, -0.3]], [0.045, 0.03], 4, 'deadwood', bleached(74), still, 0.15, GIRTH);
    limb(m, [[-0.95, 0.13, 0.1], [-0.9, 0.2, 0.4]], [0.04, 0.025], 4, 'deadwood', bleached(75), still, 0.15, GIRTH);
    return m.finish();
  }
  // Sticks, one over the other, two of them propped.
  for (let i = 0; i < 7; i++) {
    const a = i * 2.4 + roll(), far = 0.4 + 0.45 * roll(), mid: V3 = [(roll() - 0.5) * 0.7, 0.03 + i * 0.022, (roll() - 0.5) * 0.7], d: V3 = [cos(a) * far, i > 4 ? 0.12 + 0.12 * roll() : 0.01, sin(a) * far], r = 0.016 + 0.02 * roll();
    limb(m, i === 3 ? [less(mid, d), plus(mid, [0, 0.03, 0]), plus(mid, d)] : [less(mid, d), plus(mid, d)], i === 3 ? [r, r * 0.9, r * 0.6] : [r, r * 0.6], 3, 'deadwood', bleached(80 + i), still, 0.1, GIRTH);
  }
  sheet(m, flat([-0.2, 0.05, 0.1], [0.6, 0.03, 0.2], [-0.07, 0.02, 0.13]), 'weed', FROND(1), () => ({ n: UP, c: [1, 1, 1], t: WET }));
  return m.finish();
}

// Weed as the tide leaves it. A line of flat heaps along x. A bunch still on its stone: fronds that arch out of the
// middle and lie down.
function weed(kind: number): Model {
  const m = maker(), roll = dice(310 + kind);
  if (kind === 0) {
    for (const [x, z, far, wide, high, turn] of [[-0.62, 0.05, 0.5, 0.3, 0.11, 0.12], [0.02, -0.1, 0.42, 0.24, 0.08, -0.25], [0.55, 0.08, 0.38, 0.27, 0.1, 0.3], [0.92, -0.05, 0.22, 0.15, 0.05, -0.1]] as const) {
      const along: V3 = [cos(turn) * far, 0, sin(turn) * far], side: V3 = [-sin(turn) * wide, 0, cos(turn) * wide];
      // It is highest in its middle and thin at its rim, which lies as the sand does.
      const rows = [-1, 0, 1].map((j) => [-1, 0, 1].map((i): V3 => plus([x, i || j ? 0.012 + 0.02 * roll() : high, z], plus(times(along, j * (i ? 0.92 : 1)), times(side, i * (j ? 0.9 : 1))))));
      sheet(m, rows, 'weed', HEAP, (p) => ({ n: [(p[0] - x) * 1.2, 1, (p[2] - z) * 1.2], c: times([1, 1, 1], p[1] > 0.04 ? 1.05 : 0.82), t: WET }));
    }
    for (let i = 0; i < 7; i++) {
      const x = -0.9 + i * 0.3 + 0.1 * roll(), a = (roll() - 0.5) * 2.4 + (i % 2 ? PI : 0) + PI / 2, far = 0.3 + 0.25 * roll(), d: V3 = [cos(a) * far, 0, sin(a) * far];
      sheet(m, [[plus([x, 0.05, 0], times(cross(UP, unit(d)), -0.09)), plus([x, 0.05, 0], times(cross(UP, unit(d)), 0.09))], [plus([x + d[0] * 0.5, 0.06, d[2] * 0.5], times(cross(UP, unit(d)), -0.11)), plus([x + d[0] * 0.5, 0.06, d[2] * 0.5], times(cross(UP, unit(d)), 0.11))], [plus([x + d[0], 0.012, d[2]], times(cross(UP, unit(d)), -0.1)), plus([x + d[0], 0.012, d[2]], times(cross(UP, unit(d)), 0.1))]], 'weed', FROND(i % 2), () => ({ n: [d[0] * 0.3, 1, d[2] * 0.3], c: [1, 1, 1], t: WET }));
    }
    return m.finish();
  }
  stone(m, [0, 0.03, 0], [0.13, 0.07, 0.1], 0.4, 311, 'stone', FINE, [0.5, 0.52, 0.5], 0, 0.78, 0.9);
  for (let i = 0; i < 12; i++) {
    const a = i * 2.4 + (roll() - 0.5) * 0.5, far = 0.4 + 0.35 * roll(), o: V3 = [cos(a), 0, sin(a)], s: V3 = [-sin(a), 0, cos(a)], lift = 0.1 + 0.16 * roll(), wide = 0.1 + 0.04 * roll();
    const row = (out: number, y: number, w: number): V3[] => [plus([o[0] * out, y, o[2] * out], times(s, -w)), plus([o[0] * out, y, o[2] * out], times(s, w))];
    sheet(m, [row(0.03, 0.08, wide * 0.4), row(far * 0.4, lift, wide), row(far * 0.78, lift * 0.45, wide * 1.1), row(far, 0.012, wide)], 'weed', FROND(i % 2), (_, __, v) => ({ n: [o[0] * 0.5, 1, o[2] * 0.5], c: times([1, 1, 1], 0.85 + 0.25 * v), t: WET }));
  }
  return m.finish();
}

// Small things in the sand, a handful to a patch a metre wide. Shells and a few pebbles; pebbles and a starfish; a
// crab's empty shell, its claws beside it. What is smaller than a texel wears none: `plain`, and its colour.
function bits(kind: number): Model {
  const m = maker(), roll = dice(350 + kind);
  const where = (): V3 => { const a = roll() * 2 * PI, r = 0.2 + 0.3 * roll() ** 0.7; return [cos(a) * r, 0, sin(a) * r]; };
  const part: Part = [0, 0, 1, 1];
  // A shell lies with its hollow down: ribs from its hinge to its rim, every other one dark.
  const shell = (at: V3, r: number, turn: number, c: V3) => {
    const hinge: V3 = [at[0] - cos(turn) * r * 0.75, 0.006, at[2] - sin(turn) * r * 0.75], rim = [-1.25, -0.75, -0.25, 0.25, 0.75, 1.25].map((k): V3 => [hinge[0] + cos(turn + k) * r * (1.75 - 0.2 * abs(k)), 0.004, hinge[2] + sin(turn + k) * r * (1.75 - 0.2 * abs(k))]);
    fan(m, [at[0], r * 0.42, at[2]], [hinge, ...rim, hinge], 'plain', part, (p, u, v) => ({ n: [p[0] - at[0], v ? 0.02 : 1, p[2] - at[2]], c: times(c, v ? (round(u * 7) % 2 ? 0.45 : 1) : 1.15), t: [0, 0, 0, 0.25] }));
  };
  const cone = (at: V3, r: number, c: V3) => fan(m, [at[0] + r * 0.2, r * 0.8, at[2]], hoop([at[0], 0.004, at[2]], r, 5, roll() * 6), 'plain', part, (p, _, v) => ({ n: [p[0] - at[0], v ? 0.4 : 1, p[2] - at[2]], c: times(c, v ? 0.7 : 1.1), t: [0, 0, 0, 0.25] }));
  const pebble = (at: V3, r: number, c: V3) => stone(m, [at[0], r * 0.2, at[2]], [r, r * 0.38, r * (0.6 + 0.3 * roll())], roll() * 3, 351 + round(r * 977), 'stone', FINE, c, (roll() - 0.5) * 0.5, 0.55, 0.3, 1.2);
  const GREYS: V3[] = [[0.95, 0.97, 1], [1.25, 1.16, 1.02], [0.7, 0.72, 0.78], [1.6, 1.56, 1.46], [1.1, 0.88, 0.72]], SHELLS: V3[] = [[0.56, 0.5, 0.42], [0.58, 0.38, 0.3], [0.4, 0.38, 0.46], [0.62, 0.58, 0.54], [0.36, 0.28, 0.34]];
  if (kind === 0) {
    for (let i = 0; i < 6; i++) shell(where(), 0.04 + 0.025 * roll(), roll() * 6, SHELLS[i % 5]!);
    for (let i = 0; i < 3; i++) cone(where(), 0.025 + 0.015 * roll(), SHELLS[(i + 2) % 5]!);
    for (let i = 0; i < 3; i++) pebble(where(), 0.035 + 0.03 * roll(), GREYS[i]!);
    return m.finish();
  }
  if (kind === 1) {
    for (let i = 0; i < 6; i++) pebble(where(), 0.03 + 0.035 * roll(), GREYS[i % 5]!);
    // The starfish: five arms around a middle that stands a little higher, one arm's end turned up.
    const at: V3 = [0.03, 0, -0.02], r = 0.13, turn = 0.3, ring = Array.from({ length: 11 }, (_, i): V3 => { const a = turn + i * PI / 5, out = i % 2 ? r * 0.36 : r * (0.9 + 0.2 * hash(i, 2, 352)); return [at[0] + cos(a) * out, i === 4 ? 0.03 : 0.006, at[2] + sin(a) * out]; });
    fan(m, [at[0], 0.03, at[2]], ring, 'plain', part, (p, u, v) => ({ n: [p[0] - at[0], 0.5, p[2] - at[2]], c: v ? (round(u * 10) % 2 ? [0.36, 0.07, 0.02] : [0.62, 0.17, 0.04]) : [0.7, 0.22, 0.05], t: [0, 0, 0, 0.25] }));
    shell([-0.3, 0, 0.2], 0.05, 1.3, SHELLS[3]!); cone([0.3, 0, 0.25], 0.03, SHELLS[1]!);
    return m.finish();
  }
  // The crab's shell: broad, its front edge toward -z, pale where the sun has had it. Its claws lie where they fell.
  const shellC: V3 = [0.27, 0.035, 0.018], rim = Array.from({ length: 9 }, (_, i): V3 => { const a = i * PI / 4; return [cos(a) * 0.1 * (1 + 0.12 * cos(2 * a)), 0.008 + (sin(a) > 0.5 ? 0.012 : 0), sin(a) * 0.07]; });
  fan(m, [0, 0.05, 0.005], rim, 'plain', part, (p, _, v) => ({ n: [p[0], v ? 0.3 : 1, p[2]], c: v ? times(shellC, 0.6) : [0.33, 0.05, 0.025], t: [0, 0, 0, 0.25] }));
  for (const side of [-1, 1]) {
    const a: V3 = [side * 0.07, 0.012, -0.05], b: V3 = [side * 0.17, 0.02, -0.13 - 0.02 * side], c: V3 = [side * 0.14, 0.03, -0.23];
    const claw = (p: V3, q: V3, w: number, tint: V3) => sheet(m, flat(p, less(q, p), times(unit(cross(less(q, p), UP)), w)), 'plain', part, (_, u, v) => ({ n: [0, 1, 0.2 * (u - 0.5)], c: times(tint, 0.75 + 0.4 * v), t: [0, 0, 0, 0.25] }));
    claw(a, b, 0.018, shellC); claw(b, c, 0.03, shellC);
    fan(m, plus(c, [side * 0.01, 0, -0.07]), [plus(c, [-0.03, 0, 0]), plus(c, [0, 0.012, 0.01]), plus(c, [0.03, 0, 0])], 'plain', part, (_, __, v) => ({ n: UP, c: v ? shellC : [0.25, 0.14, 0.12], t: [0, 0, 0, 0.25] }));
  }
  for (let i = 0; i < 4; i++) { const p: V3 = [(i < 2 ? -1 : 1) * (0.085 - (i % 2) * 0.02), 0.006, 0.01 + (i % 2) * 0.04], d: V3 = [(i < 2 ? -1 : 1) * (0.13 + 0.04 * roll()), 0, 0.03 + (i % 2) * 0.07 + 0.04 * roll()]; fan(m, plus(p, d), [plus(p, [0, 0, -0.016]), plus(p, [0, 0.014, 0]), plus(p, [0, 0, 0.016])], 'plain', part, (_, __, v) => ({ n: UP, c: times(shellC, v ? 0.9 : 0.6), t: [0, 0, 0, 0.25] })); }
  for (let i = 0; i < 3; i++) pebble(where(), 0.04 + 0.04 * roll(), GREYS[(i + 1) % 5]!);
  for (let i = 0; i < 3; i++) shell(where(), 0.035 + 0.02 * roll(), roll() * 6, SHELLS[(i + 3) % 5]!);
  return m.finish();
}

// Reeds: a clump is cards of stalks that stand in the water, from 0.6 m under it, turned every way and leaning out a
// little; they bend more the higher they are. The tall ones bear heads, the middle ones none, the low ones a few.
function reed(kind: number): Model {
  const m = maker(), roll = dice(320 + kind), tall = [2.4, 2.0, 1.6][kind]! + 0.6, cards = [8, 9, 7][kind]!;
  for (let i = 0; i < cards; i++) {
    const a = i * PI / cards + (roll() - 0.5) * 0.4, r = 0.34 * roll() ** 0.7, at = roll() * 2 * PI, high = tall * (0.8 + 0.2 * roll()), half = high * 62 / 126 / 2;
    const foot: V3 = [cos(at) * r, -0.6, sin(at) * r], side: V3 = [cos(a) * half, 0, sin(a) * half], out: V3 = [cos(at) * 0.22 + (roll() - 0.5) * 0.2, 0, sin(at) * 0.22 + (roll() - 0.5) * 0.2];
    const rows = [0, 0.3, 0.65, 1].map((v) => { const mid = plus(foot, [out[0] * v * v, high * v, out[2] * v * v]); return [less(mid, side), plus(mid, side)]; });
    sheet(m, rows, 'reeds', CLUMP(kind === 0 ? (i % 4 ? 1 : 0) : kind === 1 ? 0 : i % 3 ? 0 : 1), (_, __, v) => ({ n: [out[0] * 2 + side[2] * 0.3, 1, out[2] * 2 - side[0] * 0.3], c: times([1, 1, 1], 0.72 + 0.34 * v), t: [v ** 1.5, 0.42, 0, 0.4] }));
  }
  return m.finish();
}

// Lilies: pads that lie on the water, big and small, none over another by more than its rim, each a little tilted; in two
// of the three patches flowers stand open among them. Their stalks are under water, where nobody looks.
function pads(kind: number): Model {
  const m = maker(), roll = dice(345 + kind), lie: [number, number, number][] = [];
  for (let n = 0; n < 60 && lie.length < [13, 10, 15][kind]!; n++) {
    const r = 0.16 + 0.2 * roll(), far = 1.35 * roll() ** 0.6, at = roll() * 2 * PI, x = cos(at) * far, z = sin(at) * far;
    if (lie.every(([a, b, q]) => Math.hypot(a - x, b - z) > (q + r) * 0.93)) lie.push([x, z, r]);
  }
  lie.forEach(([x, z, r], i) => {
    const turn = roll() * 2 * PI, tx = (roll() - 0.5) * 0.05, tz = (roll() - 0.5) * 0.05, y = 0.028 + 0.004 * (i % 3), old = i % 7 === 6 ? 3 : i % 3, tone = 0.85 + 0.3 * roll();
    const corner = (q: number, a: number): number => {
      const dx = cos(a + turn) * q * r, dz = sin(a + turn) * q * r;
      return m.corner([x + dx, y + dx * tx + dz * tz + (q > 0.9 ? 0.014 : 0), z + dz], [0.25 * cos(a + turn) * q, 1, 0.25 * sin(a + turn) * q], times([1, 1, 1], tone), (old * 32 + 16 + cos(a) * q * 15) / N, (16 + sin(a) * q * 15) / N, 'lily', [0.02, 0.3, 0, 1]);
    };
    const mid = corner(0, 0), rim = Array.from({ length: 9 }, (_, k) => corner(1.05, k * PI / 4));
    for (let k = 0; k < 8; k++) m.face(mid, rim[k + 1]!, rim[k]!);
  });
  for (let i = 0; i < [2, 0, 1][kind]!; i++) {
    const [x, z, r] = lie[2 + i * 3]!, a0 = roll() * 2 * PI, c: V3 = [x + cos(a0) * (r + 0.07), 0.03, z + sin(a0) * (r + 0.07)];
    for (const [count, far, high, n] of [[7, 0.125, 0.05, 1], [6, 0.085, 0.1, 0]] as const) for (let k = 0; k < count; k++) {
      const a = a0 + (k + n * 0.5) * 2 * PI / count, o: V3 = [cos(a), 0, sin(a)], s: V3 = [-sin(a) * 0.036, 0, cos(a) * 0.036];
      const rows = [0, 0.55, 1].map((v) => { const p = plus(c, [o[0] * far * v, high * v ** 0.7, o[2] * far * v]); return [less(p, s), plus(p, s)]; });
      sheet(m, rows, 'lily', [(n * 32 + 4) / N, 41 / N, (n * 32 + 28) / N, 87 / N], () => ({ n: [o[0] * 0.5, 1, o[2] * 0.5], c: [1, 1, 1], t: [0.02, 0.5, 0, 0.3] }));
    }
    fan(m, plus(c, [0, 0.055, 0]), hoop(plus(c, [0, 0.02, 0]), 0.032, 5), 'lily', [67 / N, 41 / N, 92 / N, 62 / N], () => ({ n: UP, c: [1, 1, 1], t: [0.02, 0.4, 0, 0.2] }));
  }
  return m.finish();
}

// ---- The stacks, of blocks (gloammodels.ts).

/** A card among blocks: rows of points as `sheet` takes them, wearing `part` of a skin. */
function card(rows: readonly (readonly V3[])[], part: Part, tint: (u: number, v: number) => V3, feel: (u: number, v: number) => Trait): Lump {
  const s: Lump = { p: [], c: [], t: [], f: [], uv: [] }, w = rows[0]!.length;
  rows.forEach((row, j) => row.forEach((p, i) => { const u = i / (w - 1), v = j / (rows.length - 1); s.p.push(p); s.c.push(tint(u, v)); s.t.push(feel(u, v)); s.uv!.push([mix(part[0], part[2], u), mix(part[1], part[3], v)]); }));
  for (let j = 0; j < rows.length - 1; j++) for (let i = 0; i < w - 1; i++) { const a = j * w + i; s.f.push([a, a + 1, a + w + 1], [a, a + w + 1, a + w]); }
  return s;
}
/**
 * Rock the sea left standing: a pillar around `at`, from `low` to `high`, half as wide as `wide` says at a height; it
 * leans by `lean` on its way up. Ribs run up it, no two alike, and across them its beds, each a little farther in or out
 * than the one below, so that there are ledges.
 */
type Pillar = { row: number; at: readonly [number, number]; low?: number; high: number; wide: (y: number) => number; lean?: readonly [number, number]; around?: number };
function pillar({ row, at, low = -5.5, high, wide, lean = [0, 0], around = 11 }: Pillar) {
  const roll = dice(row), turn = roll() * PI;
  const ribs = Array.from({ length: around }, (_, i) => { const deep = i % 2 ? 0.84 : 1.1; return { a: turn + (2 * PI * (i + 0.6 * (roll() - 0.5))) / around, foot: deep + 0.2 * (roll() - 0.5), head: deep + 0.4 * (roll() - 0.5), short: roll() ** 2 * min(2.4, 0.16 * high) }; });
  const on = (i: number, y: number, bed: number, off = 0): V3 => {
    const rib = ribs[i % around]!, q = (y - low) / (high - low), up = max(0, y / high), r = wide(y) * mix(rib.foot, rib.head, q) * bed + off;
    return [at[0] + lean[0] * up * up + cos(rib.a) * r, y, at[1] + lean[1] * up * up + sin(rib.a) * r];
  };
  const p: V3[] = [], f: [number, number, number][] = [];
  // The beds dip a little, all the same way.
  const dips = (v: V3): V3 => [v[0], v[1] + 0.09 * (v[0] - at[0]) + 0.06 * (v[2] - at[1]), v[2]];
  for (let y = low, bed = 1; y < high - 0.3;) {
    const last = y > high - 1, to = last ? high : y < 0 ? 0.2 : min(high - 0.4, y + 0.5 + 2.4 * roll() ** 1.6), chips = Array.from({ length: around }, () => 0.94 + 0.12 * roll() ** 2);
    for (let i = 0; i < around; i++) p.push(dips(on(i, y, bed * chips[i]!)));
    // Some beds lean out over the one below, some back, and none of them is worn alike all around; the ribs break off at the top.
    const back = 0.93 + 0.12 * roll();
    for (let i = 0; i < around; i++) { const v = on(i, last ? high : to - 0.05, bed * chips[i]! * (back + 0.07 * (roll() - 0.5))); p.push(dips(last ? [v[0], v[1] - ribs[i]!.short, v[2]] : v)); }
    y = to; bed = 0.93 + 0.14 * roll();
  }
  const rows = p.length / around, ring = (j: number, i: number) => j * around + (i % around);
  for (let j = 0; j < rows - 1; j++) for (let i = 0; i < around; i++) f.push([ring(j, i), ring(j + 1, i), ring(j + 1, i + 1)], [ring(j, i), ring(j + 1, i + 1), ring(j, i + 1)]);
  const top = dips([at[0] + lean[0], high + 0.25, at[1] + lean[1]]);
  p.push(top);
  for (let i = 0; i < around; i++) f.push([ring(rows - 1, i), p.length - 1, ring(rows - 1, i + 1)]);
  return { part: { p, f, c: p.map((): V3 => [1, 1, 1]), t: p.map((): Trait => [0, 0, 0, 0.5]) } as Lump, on, top, around, wide: wide(high) };
}
/** What a pillar's half width is on its way up: `foot` under the sea, worn to `neck` where the waves reach, `chest` over that and `head` on top. */
const worn = (foot: number, neck: number, chest: number, head: number, high: number) => (y: number) => y < 1 ? mix(foot, neck, smooth(-3.5, 0.6, y)) : mix(mix(neck, chest, smooth(1, 3.4, y)), head, smooth(3.4, high, y));
// The first is a tower with a lower one at its side, the second a needle and two stumps, the third a gate the sea broke
// through: two that still hold what lay between them.
const STACKS: readonly (readonly Pillar[])[] = [
  [{ row: 800, at: [0, 0], high: 12.6, wide: worn(3.7, 2.5, 3, 2.1, 12.6), lean: [0.9, 0.2] }, { row: 801, at: [2.9, 1.2], high: 6.2, wide: worn(2.4, 1.7, 1.9, 1.3, 6.2), lean: [0.5, 0.2], around: 9 }],
  [{ row: 810, at: [0, 0], high: 14.4, wide: worn(3, 1.7, 2, 0.8, 14.4), lean: [0.7, -0.3], around: 10 }, { row: 811, at: [3.5, 0.5], high: 4.4, wide: worn(2.2, 1.4, 1.5, 1.1, 4.4), around: 8 }, { row: 812, at: [-2.6, 1.9], high: 2.1, wide: worn(1.9, 1.3, 1.3, 0.9, 2.1), around: 7 }],
  [{ row: 820, at: [-3.5, 0], high: 8.8, wide: worn(3.2, 2, 2.3, 2.4, 8.8), lean: [0.3, 0.1] }, { row: 821, at: [3.9, 0.3], high: 8.2, wide: worn(2.5, 1.4, 1.6, 1.8, 8.2), lean: [-0.5, 0], around: 9 }],
];
function stack(kind: number): Model {
  const m = model(), roll = dice(330 + kind), all = STACKS[kind]!.map(pillar), top = max(...all.map((s) => s.top[1]));
  // Wet and dark where the sea reaches, pale from the gulls toward the top; grass where it is level.
  const look: Look = {
    ...rocky(0.8, 0, 'cliff', 10, 0), how: 'flat', bare: (mid) => mid[1] < 2.4 || hash(round(mid[0]), round(mid[1]) * 7 + round(mid[2]), 331) < 0.4,
    tint: (p, n, moss, edge) => moss ? (edge ? [0.6, 0.66, 0.42] : [1.05, 1.1, 0.8]) : times(between(between([0.3, 0.36, 0.32], [1.05, 1.03, 1], smooth(0.1, 2.2, p[1])), [1.3, 1.27, 1.2], 0.7 * smooth(top - 4, top, p[1])), n[1] < -0.2 ? 0.62 : 1),
  };
  for (const s of all) m.add(s.part, look);
  if (kind === 2) {
    // What still lies across.
    const around = 8, n = 6, p: V3[] = [], f: [number, number, number][] = [];
    for (let k = 0; k <= n; k++) for (let i = 0; i < around; i++) {
      const q = k / n, a = (2 * PI * i) / around, thick = 1.25 + 0.55 * abs(q * 2 - 1) ** 2, r = 0.88 + 0.26 * roll();
      p.push([mix(-3.1, 3.3, q) + 0.5 * (roll() - 0.5), 7.35 - 0.2 * q + 0.35 * sin(PI * q) + sin(a) * r * (sin(a) > 0 ? 1.05 : thick), 0.15 + cos(a) * r * 1.6]);
    }
    for (let k = 0; k < n; k++) for (let i = 0; i < around; i++) { const a = k * around + i, b = k * around + (i + 1) % around; f.push([a, a + around, b + around], [a, b + around, b]); }
    m.add({ p, f, c: p.map((): V3 => [1, 1, 1]), t: p.map((): Trait => [0, 0, 0, 0.5]) }, look);
  }
  // Around what stands in the water, the band of what grows there, and weed that hangs from it.
  for (const s of all) {
    const wet = (skin: 'barnacle' | 'weed'): Look => ({ skin, wrap: 'raw', how: 'round', out: (p) => [p[0] - s.top[0], 0.25, p[2] - s.top[2]], keep: 0 });
    const corners = Array.from({ length: s.around + 1 }, (_, i) => i), laps = max(2, round((2 * PI * s.wide * 1.4) / (N * 0.02)));
    const band = card([corners.map((i) => s.on(i, -0.5, 1, 0.16)), corners.map((i) => s.on(i, 0.95, 1, 0.12))], [0, BAND_V[0], laps, BAND_V[1]], () => [1, 1, 1], () => [0, 0, 0, 1]);
    m.add(band, wet('barnacle'));
    for (let i = 0; i < 3; i++) {
      const k = floor(i * s.around / 3 + roll() * 2), a = s.on(k, 0.4 + 0.3 * roll(), 1, 0.2), b = s.on(k + 1, a[1], 1, 0.2), c = between(a, b, 0.55), far = 0.6 + 0.4 * roll();
      m.add(card([[a, c], [plus(a, [0, -far, 0]), plus(c, [0, -far, 0])]], FROND(i % 2), (_, v) => times([1, 1, 1], 1 - 0.3 * v), (_, v) => [0.3 * v, 0.55, 0, 1]), wet('weed'));
    }
    // Grass on its top, in the wind.
    for (let i = 0; i < 4; i++) {
      const a = i * 2.4 + roll(), k = 0.15 + 0.3 * roll(), foot: V3 = [s.top[0] + cos(a) * k * s.wide, s.top[1] - 0.2 - 1.1 * k, s.top[2] + sin(a) * k * s.wide], face = roll() * PI, u = roll(), high = 0.5 + 0.25 * roll();
      m.add(card(flat(foot, [0.05, high, 0.03], [cos(face) * 0.4, 0, sin(face) * 0.4]), [u, 0.5 / N, u + 0.6, 1 - 0.5 / N], (_, v) => times([0.3, 0.5, 0.2], 0.7 + 0.4 * v), (_, v) => [v, 0.4, 0, 0.5]), { skin: 'blade', wrap: 'raw', how: 'round', out: () => UP, keep: 0 });
    }
  }
  return m.finish();
}

// ---- The wreck.

// The boat's lines (gloamharbour.ts), a size larger: `z` along it, its bow at -z; `s` from the keel (0) around the
// bilge to the gunwale (1); `side` which one.
const BIG = 1.22, FORE = 3.4 * BIG, AFT = 3.7 * BIG, TURN = 1.97;
const reach = (z: number) => min(1, abs(z) / (z < 0 ? FORE : AFT));
const beam = (z: number) => 1.25 * BIG * (1 - reach(z) ** (z < 0 ? 2 : 2.3)), sheer = (z: number) => BIG * (0.64 + (z < 0 ? 0.6 : 0.46) * reach(z) ** 2.6), keel = (z: number) => BIG * (-0.55 + 0.7 * reach(z) ** 3.5);
const hullAt = (z: number, s: number, side: number, off = 0): V3 => { const a = s * TURN; return [side * (beam(z) * sin(a) ** 0.8 + off), keel(z) + (sheer(z) - keel(z)) * (1 - cos(a)) / (1 - cos(TURN)), z]; };
// It lies along x, its bow at -x, heeled over onto its right side and sunk in the sand to above its keel, the stern
// a little higher than the bow: of the right side only the heads of the ribs look out.
const HEEL = 0.34, SUNK = 0.4;
const lay = (p: V3): V3 => { const y = p[1] - keel(0); return [p[2], -p[0] * sin(HEEL) + y * cos(HEEL) - SUNK + 0.05 * p[2], p[0] * cos(HEEL) + y * sin(HEEL)]; };
// Wood that lies in wet sand is dark and green where it leaves it, and silver above.
const weathered = (y: number): V3 => between([0.4, 0.45, 0.36], [0.96, 0.93, 0.88], smooth(0.02, 0.75, y));
const timber = (m: Maker, path: readonly V3[], wide: readonly number[], sides: number, open = false) => limb(m, path, wide, sides, 'deadwood', (u) => weathered(path[round(u * (path.length - 1))]![1]), still, 0.25, GIRTH, undefined, open);

// A boat like ours, long dead: its keel, the stem broken short, the stern post with its curl still whole, ribs, the
// high side's nearly all there and the low side's worn to stumps, a few planks left on them, a beam across, a rope
// from the curl and a scrap of net over two ribs.
function wreck(): Model {
  const m = maker(), roll = dice(340);
  const zs = [-FORE, -3.2, -1.6, 0, 1.6, 3.2, AFT - 0.35];
  timber(m, zs.map((z) => lay([0, keel(z), z])), zs.map(() => 0.1), 4);
  // The stem leans out over where the water was, and ends in a break.
  const stem: V3[] = [[0, keel(-FORE) - 0.1, -FORE + 0.2], [0, 0.35, -FORE - 0.12], [0, 0.95, -FORE - 0.4], [0.03, 1.25, -FORE - 0.52]];
  timber(m, stem.map(lay), [0.12, 0.105, 0.085, 0.065], 4);
  // The stern post, and the curl it ends in: once and a quarter around, ever tighter, and a little to one side as a
  // snail's is, so it is a curl from astern too.
  const C = { z: 3.2 * BIG, y: 2.85 * BIG, r: 0.7 * BIG, from: -0.6, to: 2 * PI + 0.9 }, curl = (a: number): V3 => { const r = C.r * Math.exp(-0.2 * (a - C.from)); return [-0.055 * (a - C.from), C.y + r * sin(a), C.z + r * cos(a)]; };
  const turns = Array.from({ length: 10 }, (_, i) => curl(mix(C.from, C.to, i / 9)));
  const post: V3[] = [[0, keel(AFT - 0.35) - 0.1, AFT - 0.4], [0, 0.85, AFT - 0.02], [0, 2.1, AFT + 0.22], ...turns];
  timber(m, post.map(lay), post.map((_, i) => i < 3 ? 0.13 - 0.01 * i : mix(0.105, 0.04, (i - 3) / 9)), 5);
  // The ribs, each from beside the keel up the bilge: how far up the high side's and the low side's still go.
  const ribs: readonly (readonly [number, number, number])[] = [[-3.5, 0.9, 0], [-2.8, 1, 0.92], [-2.05, 0.72, 0], [-1.3, 1, 1], [-0.5, 1, 0.88], [0.3, 0.86, 0], [1.1, 1, 0.96], [1.9, 0.6, 0], [2.7, 1, 0.9], [3.4, 0.9, 0], [4, 0.8, 0]];
  for (const [z, high, low] of ribs) for (const side of [-1, 1]) {
    const to = side < 0 ? high : low, ss = (side < 0 ? [0.1, 0.3, 0.55, 0.8, 1] : [0.62, 0.8, 1]).filter((s) => s < to - 0.08).concat(to), lean = (roll() - 0.5) * 0.12;
    if (!to) continue;
    timber(m, ss.map((s) => lay(plus(hullAt(z, s, side, -0.06), [0, 0, lean * s]))), ss.map((s) => mix(0.095, 0.07, s)), 4, to < 1);
  }
  // The wale that ran along their heads still does, from the middle to the post.
  const wale = [...ribs.slice(5).map(([z]) => hullAt(z, 1, -1, 0.03)), hullAt(AFT - 0.03, 1, -1)];
  timber(m, wale.map(lay), wale.map(() => 0.06), 4);
  // Planks: [which strake, which side, from which rib to which]. Low down, where the sand kept them, most are there.
  const strakes = [0, 0.17, 0.32, 0.46, 0.6, 0.74, 0.87, 1];
  for (const [j, side, from, to] of [[1, -1, 1, 9], [2, -1, 2, 7], [3, -1, 3, 5], [3, -1, 7, 9], [5, -1, 0, 2], [6, -1, 8, 10], [6, 1, 3, 6]] as const) {
    const rows = ribs.slice(from, to + 1).map(([z], i, all) => { const sag = (i === 0 || i === all.length - 1 ? 0.05 : 0) * (j > 3 ? 1 : 0); return [lay(plus(hullAt(z, strakes[j]!, side, 0.02), [0, -sag, 0])), lay(plus(hullAt(z, strakes[j + 1]! - 0.01, side, 0.02), [0, -sag, 0]))]; });
    const far = ribs[to]![0] - ribs[from]![0], u = hash(j, from, 341);
    sheet(m, rows, 'deadwood', [u, 0, u + 0.09, far / GIRTH], (p) => ({ n: [0, 0.5, -side], c: times(weathered(p[1]), 0.92 + 0.14 * hash(j, from, 342)), t: [0, 0, 0, 0.4] }));
  }
  // A beam still across it, from rib to rib; another that fell in.
  timber(m, [lay(hullAt(1.1, 0.84, -1, -0.05)), lay(hullAt(1.1, 0.94, 1, -0.05))], [0.055, 0.055], 4);
  timber(m, [lay(hullAt(-1.3, 0.3, -1, -0.1)), lay([0.5, keel(-1.6) + 0.25, -2.3])], [0.05, 0.05], 4);
  // Barnacles on the post's foot and on the stem's.
  for (const [at, r] of [[lay([0, 0.5, AFT - 0.16]), 0.115], [lay([0, 0.2, -FORE - 0.05]), 0.105]] as const) {
    sheet(m, [hoop(plus(at, [0, -0.3, 0]), r, 6), hoop(plus(at, [0.03, 0.25, 0.1]), r, 6)], 'barnacle', [0, BAND_V[0] + 0.08, 0.5, BAND_V[1]], (p) => ({ n: [p[0] - at[0], 0, p[2] - at[2]], c: [1, 1, 1], t: [0, 0, 0, 0.9] }));
  }
  // A rope from the curl down to the sand, and on along it.
  const knot = lay(turns[4]!), ground = (x: number, z: number): V3 => [x, 0.03, z];
  limb(m, [knot, plus(knot, [0.05, -1, 0.1]), [knot[0] + 0.12, 0.5, knot[2] + 0.2], ground(knot[0] + 0.2, knot[2] + 0.35), ground(knot[0] - 0.5, knot[2] + 0.8), ground(knot[0] - 1.3, knot[2] + 0.6), ground(knot[0] - 1.8, knot[2] + 0.9)], [0.022, 0.022, 0.022, 0.022, 0.022, 0.022, 0.022], 3, 'rope', () => [0.62, 0.58, 0.5], (u) => u < 0.3 ? 0.25 * sin(PI * u / 0.3) : 0, 0.15, 0.96);
  // A scrap of net over two ribs of the high side, down to the sand.
  const a = lay(hullAt(-1.3, 1, -1, 0.02)), b = lay(hullAt(-0.5, 1, -1, 0.02)), out: V3 = [0, 0, -1];
  const hang = (p: V3, drop: number, off: number): V3 => [p[0] + 0.1 * off, max(0.02, p[1] - drop), p[2] + out[2] * off];
  sheet(m, [[plus(a, [-0.3, -0.5, 0]), a, b, plus(b, [0.35, -0.7, 0])], [hang(a, 0.9, 0.2), hang(a, 0.6, 0.3), hang(b, 0.65, 0.3), hang(b, 1.2, 0.2)].map((p, i): V3 => [p[0] + (i === 0 ? -0.35 : i === 3 ? 0.4 : 0), p[1], p[2]]), [hang(a, 1.6, 0.5), hang(a, 1.5, 0.7), hang(b, 1.5, 0.75), hang(b, 1.7, 0.5)].map((p, i): V3 => [p[0] + (i === 0 ? -0.2 : i === 3 ? 0.3 : 0), p[1], p[2]])], 'net', [0, 0, 0.75, 0.8], (_, __, v) => ({ n: [0, 0.4, -1], c: [0.8, 0.78, 0.7], t: [0.35 * sin(PI * v), 0.3, 0, 0.3] }));
  // Weed that caught on it.
  for (const [z, s, side] of [[-2.8, 0.5, -1], [0.3, 0.6, -1], [2.7, 0.45, -1], [1.1, 0.3, 1]] as const) {
    const p = lay(hullAt(z, s, side, 0.03));
    sheet(m, flat(p, [0.05, -min(0.55, p[1] - 0.02), -side * 0.08], [0.11, 0, 0.02]), 'weed', FROND(round(z + 3) % 2), (_, __, v) => ({ n: [0, 0.4, -side], c: times([1, 1, 1], 1 - 0.25 * v), t: [0.3 * v, 0.55, 0, 1] }));
  }
  return m.finish();
}

// ---- The cairns.

// Stones piled by hand: flat ones, ring on ring, each ring smaller, one stone set on top. The first is tall and
// whole. The second holds a pole, and on the pole strips of cloth, faded, that the wind takes. The third is old:
// lower, broad, some of its stones on the ground beside it.
function cairn(kind: number): Model {
  const m = maker(), roll = dice(360 + kind);
  const rings = [[6, 5, 4, 3, 2, 1, 1], [5, 4, 3, 2], [7, 5, 3, 1]][kind]!, wide = [0.5, 0.46, 0.62][kind]!;
  let y = -0.06;
  rings.forEach((count, k) => {
    const part = k / rings.length, r = wide * (1 - part) ** 0.85 * (count > 1 ? 1 : 0), high = (kind === 2 ? 0.12 : 0.105) * (1 - 0.25 * part) * (count === 1 && k === rings.length - 1 ? 1.5 : 1);
    for (let i = 0; i < count; i++) {
      const a = i * 2 * PI / count + k * 0.9 + (roll() - 0.5) * 0.3, far = r * (0.62 + 0.12 * roll()), long = min(0.3, max(0.16, r * 0.75 + 0.1)) * (0.85 + 0.3 * roll());
      const green = between([0.62, 0.74, 0.5], [1, 1, 1], smooth(-0.05, 0.35, y + 0.2 * roll())), shade = 0.82 + 0.3 * roll();
      stone(m, [cos(a) * far, y + high, sin(a) * far], [long, high, long * (0.6 + 0.25 * roll())], a + PI / 2 + (roll() - 0.5) * 0.5, 361 + kind * 40 + k * 7 + i, 'stone', FINE * 1.3, times(green, shade), (roll() - 0.5) * 0.25);
    }
    y += high * 1.72;
  });
  if (kind === 2) for (let i = 0; i < 5; i++) { const a = 0.6 + i * 1.1 + roll() * 0.4, far = 0.75 + 0.35 * roll(); stone(m, [cos(a) * far, 0.03, sin(a) * far], [0.2 + 0.08 * roll(), 0.09, 0.14 + 0.05 * roll()], roll() * 3, 440 + i, 'stone', FINE * 1.3, [0.66, 0.76, 0.54], (roll() - 0.5) * 0.5); }
  if (kind === 1) {
    // The pole stands in the pile, out of true. The strips are tied under its top, each of its own colour and length.
    const foot: V3 = [0.03, 0.2, 0], top: V3 = [0.2, 2.7, 0.08], at = (q: number) => between(foot, top, q);
    limb(m, [foot, at(0.5), top], [0.035, 0.03, 0.022], 5, 'deadwood', () => [0.95, 0.9, 0.82], (u) => 0.06 * u * u, 0.25, GIRTH);
    const dyes: V3[] = [[0.95, 0.38, 0.3], [1.05, 0.78, 0.34], [0.46, 0.62, 0.9], [1, 0.96, 0.86], [0.85, 0.45, 0.62]];
    for (let i = 0; i < 5; i++) {
      const q = 0.96 - i * 0.055, a = i * 2.2 + roll(), far = 0.6 + 0.5 * roll(), o: V3 = [cos(a), 0, sin(a)], s: V3 = [-sin(a) * 0.065, 0, cos(a) * 0.065], root = at(q), u = roll() * 0.8;
      const rows = [0, 0.35, 0.7, 1].map((v) => { const mid = plus(root, [o[0] * far * 0.45 * v ** 0.8, -far * v ** 1.4 * 0.85, o[2] * far * 0.45 * v ** 0.8]); return [less(mid, s), plus(mid, s)]; });
      sheet(m, rows, 'cloth', [u, 0.98, u + 0.05, 0.98 - far / 2.56], (_, __, v) => ({ n: [o[0], 0.5, o[2]], c: times(dyes[i]!, 0.9 + 0.1 * v), t: [v ** 0.8, 0.45, 0, 0.15] }));
    }
    // The cord that holds them.
    limb(m, [at(0.72), at(0.98)], [0.03, 0.028], 4, 'rope', () => [0.7, 0.64, 0.54], (u) => 0.06 * (0.72 + 0.26 * u) ** 2, 0.25, 0.3);
  }
  return m.finish();
}

export function growShore(): Shore {
  const three = <T>(make: (kind: number) => T): T[] => [0, 1, 2].map(make);
  return { drift: three(drift), weed: [0, 1].map(weed), bits: three(bits), reeds: three(reed), pads: three(pads), stacks: three(stack), wreck: wreck(), cairns: three(cairn) };
}
