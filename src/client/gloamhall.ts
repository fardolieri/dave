// The hall over GLOAM's camp, as it is built: a frame of hewn timber on a footing of stone, boards between its posts, a
// roof of thatch in courses over rafters that meet at the smoke hole, and all that stands and hangs in it. `HALL` and
// `ROOF` (core/gloam.ts) say how wide and how high, so the light, the walls one bumps into and the boards one stands on
// fit what is seen. y = 0 is its floor and the door is toward -x. Side `k` of its eight looks k eighths of a turn from
// +x: 2 is south, where the sun stands, 4 the door, 6 north, where the moss grows.
import * as T from 'three';
import { HALL, ROOF, hash, mix, roofAt, smooth } from '../core/gloam';
import { BARK, CLOTH, CREAM, EMBER, END, FINE, HAT, HUSK, IRON, MADDER, METAL, OCHRE, POD, SOOT, STONE, WHITE, WOVEN, ball, between, block, box, cross, dice, dig, dim, dot, field, ink, lathe, lay, less, metal, model, place, plus, put, rocky, rosette, sawn, scratch, skin, times, tube, unit, type Look, type Maker, type Part, type Trait, type V2, type V3 } from './gloammodels';
import { blend, dot as spot, grain, grains, ink as pot, type Ink } from './gloamskins';
import { SKIN, type Hall, type Model, type Painter, type Skin } from './gloamtypes';

const { cos, sin, PI, min, max, round, abs, floor, hypot } = Math;
const A = PI / 4, T8 = Math.tan(PI / 8), C8 = cos(PI / 8), N = SKIN, IN = HALL.half, OUT = HALL.half + HALL.thick, UP: V3 = [0, 1, 0];
const mod = (n: number, m: number) => ((n % m) + m) % m;

// The skins only the hall wears. Wood, thatch, furs and iron it has from what lies and stands (gloammodels.ts).
export const HALL_SKINS: Partial<Record<Skin, Painter>> = {
  floor(px) {
    // Six broad boards with the grain along them: each in two lengths with nails where they meet, trodden pale down
    // its middle, dark between it and the next.
    const pots = [pot(0x211a1b), pot(0x372c28), pot(0x4e4036), pot(0x675645), pot(0x806d57), pot(0x99866b)], edge = [0, 22, 43, 64, 86, 107, 128];
    const meets = (b: number) => floor(hash(b, 0, 501) * 64);
    const h = field((x, y) => {
      const b = edge.findIndex(e => e > x) - 1, from = x - edge[b]!, wide = edge[b + 1]! - edge[b]!, along = mod(y - meets(b), N);
      return (from === wide - 1 ? -.5 : along % 64 === 0 ? -.4 : .2) + .26 * hash(b, floor(along / 64), 502) + .2 * grain(x, y, 64, 503, 2) + .14 * grains(x + 31 * b, y, 4, 504, 2) + .1 * smooth(wide * .45, 0, abs(from - wide / 2));
    });
    for (let b = 0; b < 6; b++) for (const k of [0, 64]) for (const up of [-3, 3]) for (const side of [.25, .75]) dig(h, edge[b]! + (edge[b + 1]! - edge[b]!) * side, meets(b) + k + up, -.7);
    scratch(h, 505, 30, { long: [6, 24], dx: .2, dy: 1, stray: .8, by: -.1 });
    lay(px, h, pots, { lip: .8, seed: 506 });
  },
  footing(px) {
    // Stones laid dry in five rough courses: each its own grey with a lit upper edge, the joints deep and dark.
    const pots = [pot(0x1d1e22), pot(0x33353a), pot(0x4a4b4d), pot(0x626260), pot(0x7b7972), pot(0x959184)], rows = [0, 24, 52, 76, 104, 128];
    const h = field((x, y) => {
      const c = rows.findIndex(e => e > y) - 1, n = 3 + (c * 2) % 3, u = mod(x / N * n + hash(c, 0, 511), n), j = (k: number) => .4 * hash(mod(k, n), c, 512);
      const id = u - floor(u) < j(floor(u)) ? floor(u) - 1 : floor(u), dx = min(u - id - j(id), id + 1 + j(id + 1) - u) * N / n, dy = min(y - rows[c]!, rows[c + 1]! - 1 - y);
      return min(dx, dy) < .8 || hypot(max(0, 3.5 - dx), max(0, 3.5 - dy)) > 3.2 ? .02 : .3 + .34 * hash(mod(id, n), c, 513) + .26 * grains(x, y, 4, 514, 3) + .1 * smooth(0, 4, min(dx, dy));
    });
    scratch(h, 515, 10, { long: [5, 14], dx: .4, dy: -1, stray: 1.5, by: -.2 });
    lay(px, h, pots, { lip: 1, seed: 516 });
    for (let n = 0; n < 8; n++) rosette(px, hash(n, 0, 517) * N, hash(n, 1, 517) * N, 2 + floor(hash(n, 2, 517) * 3), pot(0x9ea389), n % 3 ? pot(0x858b74) : pot(0x6f8a4a), 518 + n);
  },
  carving(px) {
    // Cut into wood in four bands, to be worn one at a time: moths and lantern pods, the waves of the sea, a vine in
    // leaf, and two round fields with a moth and a pod. What stands out is pale with handling; what lies deep keeps a
    // little of its old paint.
    const pots = [pot(0x1f1616), pot(0x362620), pot(0x513c2b), pot(0x6f573a), pot(0x8e754f), pot(0xad9568)], bands = [0, 32, 52, 84, 128], paint = [pot(0x5e2a22), pot(0x1f4648), pot(0x3c4a28), pot(0x66501f)];
    const oval = (x: number, y: number, rx: number, ry: number) => (x / rx) ** 2 + (y / ry) ** 2;
    // How far a place stands out: 0 the ground, 1 the figure, between where the figure is cut into.
    const moth = (x: number, y: number, k = 1) => {
      const ax = abs(x) / k, v = y / k, wing = oval(ax - 6, v - 2.5, 6, 4.5);
      return ax < 1.3 && abs(v) < 5.5 ? 1 : wing < 1 ? (hypot(ax - 6.5, v - 3) < 1.5 ? .3 : wing > .7 ? 1 : .8) : oval(ax - 4.5, v + 3.5, 4, 3.2) < 1 ? .8 : ax > 1 && ax < 4.5 && abs(v - 5.5 - (ax - 1) * .8) < .7 ? .9 : 0;
    };
    const pod = (x: number, y: number, k = 1) => {
      const ax = abs(x) / k, v = y / k, t = (6 - v) / 14;
      return ax < .7 && v >= 6 && v < 16 ? .9 : v > 3.5 && v <= 6.5 && ax < 3.2 - (v - 3.5) * .5 ? 1 : t > 0 && t < 1 && ax < 4.6 * sin(PI * t ** .8) ** .7 ? (ax < .6 ? .45 : .85) : 0;
    };
    const out = (x: number, y: number): number => {
      const b = bands.findIndex(e => e > y) - 1, v = y - bands[b]!, last = bands[b + 1]! - bands[b]! - 1;
      if (v < 2 || v > last - 2) return .9;
      if (v === 2 || v === last - 2) return 0;
      if (b === 0) { const p = mod(x, 64); return max(moth(p - 20, v - 15), pod(p - 50, v - 14)); }
      if (b === 1) { const p = mod(x, 32), r = hypot(p - 17, v - 10); return r < 1.6 || r > 4.4 && r < 7 && (v > 10 || p < 17) || v < 6 && (p < 11 || p > 22) ? 1 : 0; }
      if (b === 2) {
        const stem = (at: number) => 15.5 + 6 * sin(2 * PI * at / 64), i = floor(x / 16), cx = 8 + 16 * i, side = i % 2 ? 1 : -1, dx = x - cx - 2, dy = v - stem(cx) - side * 6.5;
        const leaf = oval(dx * .77 + dy * .64 * side, dy * .77 - dx * .64 * side, 6.5, 3);
        return abs(v - stem(x)) < 1.3 ? 1 : leaf < 1 ? (abs(dy * .77 - dx * .64 * side) < .6 ? .4 : .85) : 0;
      }
      const p = mod(x, 64) - 32, q = v - 22, r = hypot(p, q), ray = mod(Math.atan2(q, p) / PI * 6, 1);
      return r > 17 && r < 20 ? 1 : r >= 20 ? (hypot(abs(p) - 27, abs(q) - 17) < 2.5 ? .8 : 0) : x < 64 ? moth(p, q, 1.5) : max(pod(p, q + 1, 1.3), r > 12 && r < 15.5 && ray < .3 ? .8 : 0);
    };
    lay(px, field((x, y) => .1 + .52 * out(x, y) + .16 * grain(x, y, 3, 521, 40) + .12 * grains(x, y, 4, 522, 2)), pots, { lip: .7, seed: 523 });
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (!out(x, y)) { const o = (y * N + x) * 4; spot(px, x, y, blend([px[o]!, px[o + 1]!, px[o + 2]!], paint[bands.findIndex(e => e > y) - 1]!, .4)); }
  },
  weave(px) {
    // A hanging as it came off the loom. From its foot: the fringe, the sea in two rows of waves, a lantern tree at
    // night with its pods alight and moths about it, a row of moths, a border.
    const night = pot(0x1d2a3c), sea = pot(0x1f4a52), foam = pot(0xd9d2b8), red = pot(0x9c3f2e), gold = pot(0xc9973e), bark = pot(0x7a5636), leaf = pot(0x3f6a45), glow = pot(0xf6dc96);
    // The tree's boughs, each out from the trunk, up and down again, and the pods that hang from them.
    const bough = (i: number, sx: number) => 34 + (25 - 7 * i) * sin(PI * .62 * sx / (18 + 16 * i)) - 11 * (sx / (18 + 16 * i)) ** 3;
    const pods = [0, 1, 2].flatMap(i => [.5, .97].map(t => [t * (18 + 16 * i), bough(i, t * (18 + 16 * i)) - 1] as const)), moths = [[24, 55], [44, 22], [12, 31], [54, 49], [33, 12]] as const;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const sx = abs(x - 63.5), v = y - 32;
      let c: Ink = night, there = 1;
      if (y < 10) { c = [foam, gold, red][floor(x / 4) % 3]!; there = x % 4 < 2 && y > 6 * hash(floor(x / 4), 0, 531) ? 1 : 0; }
      else if (y < 28) { const low = y < 19, crest = (low ? 15 : 24) - abs(mod(x + (low ? 0 : 8), 16) - 8) * .55; c = abs(y - crest) < 1 ? foam : y < crest ? sea : blend(sea, night, .6); }
      else if (y < 32 || y >= 96 && y < 100) c = y % 4 === 1 ? red : gold;
      else if (y < 96) {
        if (hash(x, y, 533) > .985) c = blend(night, foam, .5);
        for (const [mx, my] of moths) { const dx = abs(sx - mx), dy = v - my; if (dy === 0 && dx <= 2 || dy === 1 && dx === 2 || dy === -1 && dx === 1) c = foam; }
        for (const [cx, top] of pods) {
          const dx = abs(sx - cx), dy = top - v;
          if (hypot(dx, dy - 6.5) < 5.5) c = blend(c, gold, .28);
          if (dx < .6 && dy > 0 && dy < 4) c = gold;
          if (dx <= 1.6 && dy >= 4 && dy <= 9) c = dx > 1 || dy === 4 || dy === 9 ? gold : glow;
        }
        for (let i = 0; i < 3; i++) if (sx < 18 + 16 * i && abs(v - bough(i, sx)) < 1.15) c = bark;
        if (sx < 2.6 + max(0, 8 - v) * .45 && v < 36) c = bark;
        if (v < 3.5 + 1.5 * sin(x * .2)) c = leaf;
      } else if (y < 122) {
        const p = abs(mod(x, 32) - 16), q = y - 111, wing = q >= 0 ? (q < 4 ? 3 + 2.2 * q : (8 - q) * 2.6) : 6.5 + q * 1.1;
        c = p < 1 && abs(q) < 6 ? gold : p >= 1 && p < wing && q > -6 && q < 8 ? (p < wing - 1.5 && q !== 0 ? foam : gold) : 16 - p + abs(q) < 3 ? gold : red;
      } else c = mod(x + (y > 124 ? 4 : 0), 8) < 4 ? gold : night;
      spot(px, x, y, c, (.9 + .1 * ((x + y) % 2)) * (.94 + .12 * hash(x, y, 532)), there);
    }
  },
  clay(px) {
    // Fired clay, pale, so a tint makes a red pot or a green one of it: the rings of the wheel, a bare foot, a band
    // with a row of dots pressed into it, and a dark glaze that has run down from the lip.
    const pots = [pot(0x6b635b), pot(0x888076), pot(0xa49b8e), pot(0xbdb4a4), pot(0xd4ccba), pot(0xe8e2d0)];
    const run = (x: number) => 102 - 18 * grain(x, 0, 12, 541, 1) ** 2 - 3 * hash(floor(x / 2), 0, 542);
    lay(px, field((x, y) => .44 + .2 * grains(x, y, 5, 543, 3) + .08 * sin(2 * PI * y / 6.4) + (y < 8 ? -.24 - .1 * hash(x, y, 544) : 0) + (y > run(x) ? -.36 : y > run(x) - 1.5 ? .2 : 0)
      + (y >= 52 && y < 66 ? (y === 52 || y === 65 || hypot(mod(x, 8) - 3.5, y - 58.5) < 2.3 ? -.3 : .08) : 0)), pots, { lip: .5, rough: .05, seed: 545 });
  },
  herbs(px) {
    // What hangs from the beams to dry, eight of them, each in a field of 32 by 64 with its string at the top: sprigs
    // in flower, seed heads, broad leaves, three spent pods; fish on a stick, a plait of bulbs, skeins of dyed wool,
    // and slices of mushroom on a thread.
    const set = (n: number, x: number, y: number, c: Ink, light = 1) => { if (x >= 0 && x < 32 && y >= 0 && y < 64) spot(px, 32 * (n % 4) + x, 64 * floor(n / 4) + y, c, light * (.86 + .28 * hash(x + 32 * n, y, 551))); };
    const line = (n: number, x0: number, y0: number, x1: number, y1: number, c: Ink, each?: (x: number, y: number, i: number) => void) => {
      const long = max(abs(x1 - x0), abs(y1 - y0), 1);
      for (let i = 0; i <= long; i++) { const x = round(mix(x0, x1, i / long)), y = round(mix(y0, y1, i / long)); set(n, x, y, c); each?.(x, y, i); }
    };
    const blob = (n: number, cx: number, cy: number, rx: number, ry: number, c: (d: number, dx: number, dy: number) => Ink) => {
      for (let y = floor(cy - ry); y <= cy + ry; y++) for (let x = floor(cx - rx); x <= cx + rx; x++) { const d = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2; if (d <= 1) set(n, x, y, c(d, x - cx, y - cy)); }
    };
    const cord = pot(0xa08c64), stalk = pot(0x6f7550);
    for (let n = 0; n < 8; n++) if (n !== 4) { line(n, 16, 63, 16, 57, cord); line(n, 14, 58, 18, 58, cord); line(n, 15, 57, 17, 57, cord); }
    for (let i = 0; i < 7; i++) line(0, 16, 56, 3 + 4.3 * i, 4 + 9 * hash(i, 0, 552), stalk, (x, y, k) => { if (k > 40 - 2 * abs(i - 3)) { set(0, x - 1, y, pot(0x8f7fa8)); set(0, x + 1, y, pot(0xa99ac0)); } else if (k % 3 === 0) set(0, x + (k % 2 ? 1 : -1), y, pot(0x8d9a6e)); });
    for (let i = 0; i < 6; i++) { const x = 3 + 5.2 * i, y = 8 + 12 * hash(i, 0, 553); line(1, 16, 56, x, y, pot(0x8a6d3a)); blob(1, x, y, 3.2, 3.2, d => d > .55 ? pot(0xc9a24e) : pot(0x8c6a2c)); }
    for (let i = 0; i < 5; i++) { const x = 5 + 5.5 * ((i * 2) % 5), y = 28 + 7 * hash(i, 0, 554); line(2, 16, 56, x, y + 18, stalk); blob(2, x, y, 4.6, 20, (d, dx) => dx === 0 ? pot(0x4e4526) : d > .7 ? pot(0x6d6034) : i % 2 ? pot(0x857540) : pot(0x7a6a38)); }
    for (const [x, y] of [[8, 40], [16, 30], [24, 42]] as const) { line(3, 16, 56, x, y + 8, cord); blob(3, x, y - 2, 3.6, 8, (d, dx) => dx === 0 ? pot(0x7d6537) : d > .65 ? pot(0x8f7440) : pot(0xa88a52)); blob(3, x, y + 7, 3.2, 2.4, () => pot(0x5a4326)); }
    line(4, 2, 61, 29, 61, pot(0x6a5236)); line(4, 2, 62, 29, 62, pot(0x8a6f4a)); line(4, 16, 63, 16, 62, cord);
    for (const [i, x] of [6, 16, 26].entries()) {
      const y = 28 + 5 * (i % 2);
      line(4, x, 60, x, y + 14, cord); line(4, x, y + 13, x - 3, y + 18, pot(0x6f7a80)); line(4, x, y + 13, x + 3, y + 18, pot(0x6f7a80));
      blob(4, x, y, 3.7, 14, (d, dx) => dx < -1 ? pot(0x687378) : dx > 1.5 ? pot(0xc8cdc6) : pot(0xa4acab));
      set(4, x + 1, y - 10, pot(0x1c1c20));
    }
    line(5, 16, 56, 16, 6, pot(0xb7a36c), (x, y, i) => { if (i % 2) set(5, x + (i % 4 === 1 ? 1 : -1), y, pot(0x97844f)); });
    for (let i = 0; i < 7; i++) blob(5, 16 + (i % 2 ? 5 : -5), 50 - 6.6 * i, 4.6, 4.2, (d, _, dy) => d > .75 ? pot(0x9c7f5e) : dy < -1 ? pot(0xbfa988) : pot(0xdcd2b2));
    for (const [i, x] of [7, 16, 25].entries()) {
      const dye = [[pot(0x8b3526), pot(0xb04a34)], [pot(0xa87f2c), pot(0xd0a444)], [pot(0x245a58), pot(0x2f7a74)]][i]!;
      line(6, 16, 56, x, 52, cord);
      blob(6, x, 29 - 2 * i, 4.4, 23, (d, dx, dy) => mod(dy + dx * 2, 5) < 1 || d > .8 ? dye[0]! : dye[1]!);
      for (let k = -3; k <= 3; k++) set(6, x + k, 34 - 2 * i, cord);
    }
    line(7, 16, 56, 16, 5, cord);
    for (let i = 0; i < 7; i++) blob(7, 16 + (i % 2 ? 1.5 : -1.5), 51 - 7 * i, 5.2 - .3 * i, 2.7, d => d > .7 ? pot(0x7d6344) : d < .12 ? pot(0x9a7e58) : pot(0xbfa27a));
  },
  wicker(px) {
    // Withies woven around stakes, over one and under the next, and a plaited rim at the top of the skin.
    const pots = [pot(0x2a2016), pot(0x473722), pot(0x685330), pot(0x897140), pot(0xa89055), pot(0xc4ad70)];
    lay(px, field((x, y) => {
      if (y >= 116) return (y === 116 ? -.1 : .3) + .5 * max(0, sin(PI * mod(x + 2 * (y - 116), 10) / 10)) ** .6;
      const row = floor(y / 4), p = mod(x + (row % 2) * 8, 16);
      return (abs(p - 12) < 1.6 ? .62 : .2 + .5 * (.5 + .5 * cos(PI * (p - 4) / 8))) + .14 * hash(row, floor((x + (row % 2) * 8) / 16), 561) + (y % 4 === 0 ? -.3 : 0) + .1 * grain(x, y, 30, 562, 6);
    }), pots, { lip: .6, seed: 563 });
  },
  net(px) {
    // A fishing net: twine knotted in diamonds, and nothing between.
    const twine = [pot(0x5d5138), pot(0x86775a), pot(0xb3a480)];
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const a = mod(x + y, 16), b = mod(x - y, 16); if (a < 1 || b < 1) spot(px, x, y, twine[a < 2 && b < 2 ? 2 : hash(x, y, 571) < .4 ? 0 : 1]!); else if (a < 2 && b < 2) spot(px, x, y, twine[1]!); }
  },
};

// Where things are. A place in the hall: `off` from its middle toward side `side`, `by` metres along that wall and never
// past its corner, `y` over the boards. A corner is half a side on, and further out.
const span = (off: number, by: number) => max(-off * T8, min(off * T8, by));
const at = (side: number, off: number, by: number, y: number): V3 => { const a = side * A, b = span(off, by); return [cos(a) * off - sin(a) * b, y, sin(a) * off + cos(a) * b]; };
const way = (side: number): V3 => [cos(side * A), 0, sin(side * A)], along = (side: number): V3 => [-sin(side * A), 0, cos(side * A)];
const far = (p: V3) => max(abs(p[0]), abs(p[2]), (abs(p[0]) + abs(p[2])) * Math.SQRT1_2);
// The roof's line from the eaves up, by how far along it one has come: how far from the middle, how high.
const LONG = ROOF.map((_, i) => ROOF.slice(1, i + 1).reduce((sum, p, j) => sum + hypot(p[0] - ROOF[j]![0], p[1] - ROOF[j]![1]), 0));
function roofLine(s: number): [off: number, y: number] {
  let i = 1;
  while (i < ROOF.length - 1 && s > LONG[i]!) i++;
  const k = (s - LONG[i - 1]!) / (LONG[i]! - LONG[i - 1]!);
  return [mix(ROOF[i - 1]![0], ROOF[i]![0], k), mix(ROOF[i - 1]![1], ROOF[i]![1], k)];
}
const onRoof = (side: number, by: number, s: number, lift = 0): V3 => { const [off, y] = roofLine(s); return at(side, off, by, y + lift); };
const onHip = (side: number, s: number, lift = 0): V3 => { const [off, y] = roofLine(s); return at(side + .5, off / C8, 0, y + lift); };

// Flat pieces gathered into one part. Each has four corners, two below and two above them, looks away from `from`, and
// lies on its skin as `uv` says, in metres.
export const sheet = (): Part => ({ p: [], c: [], t: [], f: [], uv: [] });
export function quad(s: Part, a: V3, b: V3, c: V3, d: V3, from: V3, uv: readonly [V2, V2, V2, V2], paint: V3 = WHITE, feel: Trait = BARK) {
  const n = s.p.length, over = dot(cross(less(d, a), less(c, b)), less(between(a, d, .5), from)) < 0;
  s.p.push(a, b, c, d); s.uv!.push(...uv);
  for (let i = 0; i < 4; i++) { s.c.push(paint); s.t.push(feel); }
  s.f.push(over ? [n, n + 2, n + 1] : [n, n + 1, n + 2], over ? [n + 1, n + 2, n + 3] : [n + 1, n + 3, n + 2]);
}
// A wall or a slope of the roof, with holes through it: each from where to where along it, and from where to where up.
type Hole = readonly [from: number, to: number, low: number, high: number];
type Lies = (b: number, t: number) => V3;
function panel(s: Part, to: Lies, lie: (b: number, t: number) => V2, t0: number, t1: number, holes: readonly Hole[], from: V3, paint: V3 = WHITE, feel: Trait = BARK) {
  const piece = (p0: number, p1: number, q0: number, q1: number) => { if (p1 - p0 > 1e-4 && q1 - q0 > 1e-4) quad(s, to(p0, q0), to(p1, q0), to(p0, q1), to(p1, q1), from, [lie(p0, q0), lie(p1, q0), lie(p0, q1), lie(p1, q1)], paint, feel); };
  let b = -9;
  for (const [g0, g1, h0, h1] of holes.filter(h => h[3] > t0 && h[2] < t1).sort((x, y) => x[0] - y[0])) { piece(b, g0, t0, t1); piece(g0, g1, t0, max(t0, h0)); piece(g0, g1, min(t1, h1), t1); b = g1; }
  piece(b, 9, t0, t1);
}
// What one sees of a wall's thickness in a hole through it: from the one face to the other, all around.
function lining(s: Part, a: Lies, b: Lies, [g0, g1, h0, h1]: Hole) {
  const mid = a((g0 + g1) / 2, (h0 + h1) / 2);
  for (const [p, q] of [[[g0, h0], [g0, h1]], [[g1, h0], [g1, h1]], [[g0, h0], [g1, h0]], [[g0, h1], [g1, h1]]] as const) {
    const e0 = a(...p), e1 = a(...q), edge = between(e0, e1, .5), long = hypot(...less(e1, e0));
    quad(s, e0, e1, b(...p), b(...q), plus(edge, less(edge, mid)), [[0, 0], [0, long], [.06, 0], [.06, long]]);
  }
}
// A hewn timber along `path`: `w` across and `h` toward `up`, its corners a little out of true. `ends`: 1 shows its
// first end sawn through, 2 its last, 3 both.
export function timber(m: Maker, path: V3[], w: number, h: number, look: Look, up: V3 = UP, ends = 0, row = 0) {
  const last = path.length - 1, rings: V3[][] = [];
  m.add(skin((u, v) => {
    const i = round(u * last), j = round(v * 4) % 4, on = unit(less(path[min(last, i + 1)]!, path[max(0, i - 1)]!)), side = unit(cross(up, on)), top = cross(on, side), k = 1 + .1 * (hash(i * 4 + j, row, 71) - .5);
    return (rings[i] ??= [])[j] = plus(path[i]!, plus(times(side, (j === 0 || j === 3 ? .5 : -.5) * w * k), times(top, (j < 2 ? .5 : -.5) * h * k)));
  }, last, 4, WHITE, BARK), look);
  for (const end of [0, last]) if (ends & (end ? 2 : 1)) m.add(sawn(rings[end]!, path[end]!), END(path[end ? last - 1 : 1]!, look.tint?.(path[end]!, UP, false, false)));
}

// Wood within is brown, and black with smoke the higher it is. Out in the weather it has gone grey, and green low on
// the north side. Thatch is green there too.
const within = (p: V3) => far(p) < IN + .25 && p[1] < roofAt(far(p)) - .05;
const aged = (p: V3): V3 => within(p) ? dim([1, .93, .82], mix(1, .45, smooth(2.4, 8, p[1]))) : between([.74, .76, .8], [.5, .64, .4], .8 * smooth(1, -5, p[2]) * smooth(2.6, .2, p[1]));
const straw = (p: V3, n: V3): V3 => between([.8, .78, .74], [.42, .6, .3], .85 * smooth(.15, -.5, n[2]) * smooth(9.5, 2.5, p[1]));
const oak: Look = { skin: 'beam', size: FINE, crease: .9, tint: aged };
const boards: Look = { how: 'flat', wound: true, skin: 'plank', size: FINE, tint: aged };
// One band of the carving, laid as it is cut: `uv` is the place on the skin itself.
const carved: Look = { how: 'flat', wound: true, skin: 'carving', wrap: 'raw', tint: p => dim(aged(p), 1.2) };
const WAVES = [32 / N, 52 / N] as const, VINE = [52 / N, 84 / N] as const, MOTHS = [0, 32 / N] as const;

// Holes through the boards of each wall. Light comes in low through the south wall, whose eaves shade all above a
// knee's height at every hour, and through the walls beside it while the sun is low: there are the shutters.
const GAPS: Record<number, Hole[]> = {
  0: [[-1.63, -1.59, .5, 2.2]],
  1: [[-1.64, -1.58, .34, 2.26], [-.44, -.38, .34, 2.26], [.4, .72, 1.52, 1.92]],
  2: [[-1.6, -1.47, .3, .52], [-.44, -.38, .3, 1.2], [.8, .93, .3, .47], [1.57, 1.63, .3, 2]],
  3: [[-.72, -.4, 1.52, 1.92], [.37, .43, .34, 2.26], [1.57, 1.63, .34, 2.26]],
  4: [[-.96, .96, 0, 2.27]],
  5: [[1.18, 1.22, .6, 2.1]],
  7: [[-.42, -.38, .5, 2.2]],
};
// The flap in the south slope of the roof, where the sun of noon falls in on the fire: along the roof, and up its line.
const FLAP: Hole = [.3, .8, 4.4, 5];
const COURSES = [2, 3, 4, 4], PILLAR = [[.215, .06], [.2, .2], [.19, 1.46], [.215, 1.5], [.215, 1.86], [.19, 1.9], [.175, 4.02], [.25, 4.16], [.25, 4.4]] as const;

function shell(): Model {
  const m = model(), roll = dice(900);
  // The boards, the flags around the fire, and two steps of stone before the door.
  const rim = Array.from({ length: 8 }, (_, k) => at(k + .5, OUT / C8, 0, 0));
  m.add({ p: rim, c: rim.map(() => WHITE), t: rim.map((): Trait => [0, 0, 0, 0]), uv: rim.map((p): V2 => [p[2], p[0]]), f: [1, 2, 3, 4, 5, 6].map((i): [number, number, number] => [0, i, i + 1]) }, { how: 'flat', from: [0, -1, 0], skin: 'floor', size: FINE, tint: () => [.92, .87, .8] });
  m.add(lathe([[0, .04], [1.34, .04], [1.44, 0]], 12, WHITE, [0, 0, 0, 0]), { from: [0, -1, 0], crease: .5, skin: 'footing', wrap: 'box', size: FINE * 1.25, tint: p => dim(WHITE, mix(.45, .95, smooth(.6, 1.3, hypot(p[0], p[2])))) });
  for (const [x, top] of [[OUT + .17, -.085], [OUT + .51, -.255]] as const) m.add(place(block(905 + round(x * 9), [.2, .3, 1.3], 1, .035, .06), put(-x, top - .3, 0)), rocky(2, -1.4, 'stone', FINE * 1.3));

  // The footing: a low wall of laid stone, leaning in a little, with a big stone under every corner post.
  const stones = sheet();
  for (let k = 0; k < 8; k++) {
    const cols = k === 4 ? [-9, -1.75, -1.2, NaN, 1.2, 1.75, 9] : [-9, -1.5, -.75, 0, .75, 1.5, 9], jog = (i: number, row: number) => i % 6 ? hash(k * 7 + i, row, 901) - .5 : 0;
    const stone = (i: number, row: number): V3 => row > 2 ? at(k, 5.46, cols[i]!, .3 + .08 * jog(i, 5)) : at(k, [5.74, 5.67, 5.6][row]! + .05 * jog(i, row), cols[i]!, [-.75, -.18, .3][row]! + (row ? .08 * jog(i, row + 3) : 0));
    for (let i = 0; i < 6; i++) if (!Number.isNaN(cols[i]! + cols[i + 1]!)) for (const row of [0, 1, 2]) {
      const [a, b, c, d] = [stone(i, row), stone(i + 1, row), stone(i, row + 1), stone(i + 1, row + 1)], u0 = span(5.67, cols[i]!), u1 = span(5.67, cols[i + 1]!);
      quad(stones, a, b, c, d, row > 1 ? [0, -9, 0] : [0, 0, 0], [[u0, a[1]], [u1, b[1]], [u0, c[1] + (row > 1 ? .14 : 0)], [u1, d[1] + (row > 1 ? .14 : 0)]], WHITE, STONE);
    }
    m.add(place(block(910 + k, [.3, .5, .44], 2, .07, .3), put(...at(k + .5, 6.1, 0, -.2), 0, -(k + .5) * A, 0)), rocky(k > 4 ? .75 : 2, -.9, 'rock', FINE * 1.6));
  }
  m.add(stones, { crease: .8, wound: true, skin: 'footing', size: FINE * 1.25, tint: p => between(WHITE, [.6, .78, .5], .7 * smooth(.3, -.7, p[1]) * smooth(4, -4, p[2])) });

  // The frame, side by side: a post in every corner, the sill on the footing, a rail at the height of a chest, the
  // plate under the rafters, two posts between, and a bowed brace from each corner up to the plate.
  const trim = sheet(), inside = sheet(), outside = sheet(), cut = sheet();
  for (let k = 0; k < 8; k++) {
    const door = k === 4;
    timber(m, [at(k + .5, 5.75, 0, 0), at(k + .5, 5.75, 0, 2.66)], .5, .5, oak, way(k + .5), 0, k);
    for (const [a, b] of door ? [[-9, -1.07], [1.07, 9]] as const : [[-9, 9]] as const) {
      timber(m, [at(k, 5.38, a, .16), at(k, 5.38, b, .16)], .36, .28, oak, UP, 0, 10 + k);
      timber(m, [at(k, 5.33, a, 1.28), at(k, 5.33, b, 1.28)], .18, .14, oak, UP, 0, 20 + k);
    }
    timber(m, [at(k, 5.38, -9, 2.43), at(k, 5.38, 9, 2.43)], .36, .26, oak, UP, 0, 30 + k);
    for (const s of [-1, 1]) {
      timber(m, [at(k, 5.39, s * .96, door ? 0 : .3), at(k, 5.39, s * .96, 2.3)], .22, .32, oak, way(k), 0, 40 + k);
      timber(m, ([[1.93, 1.4], [1.78, 1.98], [1.47, 2.24], [1.14, 2.34]] as const).map(([by, y]) => at(k, 5.3, s * by, y)), .2, .1, oak, way(k), 0, 50 + k);
    }
    // The sea's waves run around the room on the plate.
    const wide = span(5.18, 9);
    quad(trim, at(k, 5.18, -9, 2.31), at(k, 5.18, 9, 2.31), at(k, 5.18, -9, 2.55), at(k, 5.18, 9, 2.55), at(k, 40, 0, 2), [[-wide / 1.54, WAVES[0]], [wide / 1.54, WAVES[0]], [-wide / 1.54, WAVES[1]], [wide / 1.54, WAVES[1]]]);
    // The boards between: one skin within and one without, and what a hole shows of their thickness.
    const holes = GAPS[k] ?? [], inner: Lies = (b, y) => at(k, 5.42, b, y), outer: Lies = (b, y) => at(k, 5.48, b, y);
    panel(inside, inner, (b, y) => [span(5.42, b), y], door ? 0 : .1, 2.72, holes, at(k, 40, 0, 1));
    panel(outside, outer, (b, y) => [span(5.48, b), y], door ? 0 : .1, 2.72, holes, [0, 1, 0]);
    if (!door) for (const hole of holes) lining(cut, inner, outer, hole);
  }
  m.add(inside, boards);
  m.add(outside, boards);
  m.add(cut, { ...boards, tint: p => dim(aged(p), .7) });
  // Over the door a beam with its ends showing, and moths and pods cut into its face.
  timber(m, [at(4, 5.38, -1.24, 2.27), at(4, 5.38, 1.24, 2.27)], .42, .24, oak, UP, 3, 60);
  quad(trim, at(4, 5.61, -1.2, 2.16), at(4, 5.61, 1.2, 2.16), at(4, 5.61, -1.2, 2.38), at(4, 5.61, 1.2, 2.38), [0, 2, 0], [[0, MOTHS[0]], [2.5, MOTHS[0]], [0, MOTHS[1]], [2.5, MOTHS[1]]]);

  // The roof. Boards within, on rafters: one up every hip, one up the middle of every side and one to each side of that.
  const deck = sheet(), thatch = sheet(), under = sheet(), eaves = sheet(), cap = sheet(), collar = sheet();
  for (let k = 0; k < 8; k++) {
    const holes = k === 2 ? [FLAP] : [], line = [-.3, LONG[1]!, LONG[2]!, LONG[3]!, LONG[4]! - .12];
    for (let i = 1; i < ROOF.length; i++) panel(deck, (b, s) => onRoof(k, b, s, -.12), (b, s) => [span(roofLine(s)[0], b), s], i === 1 ? -.12 : LONG[i - 1]!, LONG[i]!, holes, at(k, 30, 0, 40));
    timber(m, line.map(s => onHip(k, s, -.25)), .16, .2, oak, UP, 1, 70 + k);
    timber(m, line.map(s => onRoof(k, 0, s, -.23)), .13, .18, oak, UP, 1, 80 + k);
    for (const by of [-1.15, 1.15]) timber(m, [-.3, LONG[1]!, LONG[2]!, 4.93].map(s => onRoof(k, by, s, -.23)), .12, .18, oak, UP, 1, 90 + k + (by > 0 ? 8 : 0));
    // Thatch without, in courses: each lies on the one below with its ragged foot standing off it. Under them all one
    // more layer, dark and whole, so that no gap between two courses shows the boards.
    for (let i = 1; i < ROOF.length; i++) { const s0 = i === 1 ? -.14 : LONG[i - 1]!, s1 = LONG[i]!; panel(under, (b, s) => onRoof(k, b, s), (b, s) => [span(roofLine(s)[0], b), (18 + 108 * (s - s0) / (s1 - s0)) / N * FINE], s0, s1, holes, [0, 2, 0]); }
    let n = 0;
    for (let i = 1; i < ROOF.length; i++) for (let j = 0; j < COURSES[i - 1]!; j++, n++) {
      const run = (LONG[i]! - LONG[i - 1]!) / COURSES[i - 1]!, s0 = LONG[i - 1]! + j * run - (n ? .06 : .14), s1 = min(LONG[i]!, s0 + run + .34), shift = 3.2 * hash(n, k, 903);
      panel(thatch, (b, s) => onRoof(k, b, s, mix(.16, .02, (s - s0) / (s1 - s0))), (b, s) => [span(roofLine(s)[0], b) + shift, s - s0], s0, s1, holes, [0, 2, 0], dim(WHITE, .8 + .3 * hash(n, 1, 904)), [0, 0, 0, .5]);
    }
    const wide = span(roofLine(-.13)[0], 9);
    quad(eaves, onRoof(k, -9, -.12, -.13), onRoof(k, 9, -.12, -.13), onRoof(k, -9, -.14, .16), onRoof(k, 9, -.14, .16), [0, 2, 0], [[-wide, 1], [wide, 1], [-wide, 1.3], [wide, 1.3]]);
    // A pole up every hip holds the thatch down; its end stands out past the eaves and turns up, for a pod to hang from.
    m.add(tube([onHip(k, -.55, .52), onHip(k, -.22, .25), ...[0, 1, 2, 3, 4].map(i => onHip(k, LONG[i]! - (i === 4 ? .05 : 0), .21))], [.03, .05, .06, .06, .06, .055, .05], 4, WHITE, BARK), { skin: 'beam', size: FINE, tint: () => [.6, .62, .66] });

    // The ring beam, eight timbers lapped over one another at the corners with their ends showing, a vine cut into the
    // side toward the fire; four of them stand on a pillar each, with a brace to either hand. A smaller ring high up.
    const y = k % 2 ? 4.54 : 4.4, a = at(k, 3, -9, y), b = at(k, 3, 9, y), on = along(k);
    timber(m, [less(a, times(on, .32)), plus(b, times(on, .32))], .26, .28, oak, UP, 3, 100 + k);
    quad(trim, at(k, 2.855, -1.06, y - .13), at(k, 2.855, 1.06, y - .13), at(k, 2.855, -1.06, y + .13), at(k, 2.855, 1.06, y + .13), at(k, 40, 0, y), [[0, VINE[0]], [2, VINE[0]], [0, VINE[1]], [2, VINE[1]]]);
    timber(m, [at(k, 1.3, -9, 7.02), at(k, 1.3, 9, 7.02)], .16, .18, oak, UP, 0, 120 + k);
    if (k % 2) {
      const foot = at(k, 3, 0, 0), stand = (p: V3): V3 => [foot[0] + p[0] * C8 - p[2] * sin(PI / 8), p[1], foot[2] + p[0] * sin(PI / 8) + p[2] * C8];
      m.add(lathe([...PILLAR], 8, WHITE, BARK, stand), { ...oak, how: 'flat' });
      m.add(lathe([[.222, 1.5], [.222, 1.86]], 8, WHITE, BARK, stand), { how: 'flat', skin: 'carving', fit: [0, MOTHS[0], 1, MOTHS[1]], tint: p => dim(aged(p), 1.2) });
      m.add(place(block(920 + k, [.36, .09, .36], 1, .04, .1), put(foot[0], 0, foot[2], 0, roll() * 3, 0)), rocky(2, -1, 'stone', FINE * 1.3));
      for (const s of [-1, 1]) timber(m, ([[.17, 3.05], [.36, 3.72], [.72, 4.16], [1.08, 4.38]] as const).map(([by, up]) => at(k, 3, s * by, up)), .2, .12, oak, way(k), 0, 110 + k);
    }

    // Around the smoke hole a collar of timber, and over it on eight short posts a little roof of its own, wide in the
    // brim and steep in the crown: the sun falls in under the brim.
    const face = (off: number, y0: number, y1: number, from: V3) => { const w = span(off, 9); quad(collar, at(k, off, -9, y0), at(k, off, 9, y0), at(k, off, -9, y1), at(k, off, 9, y1), from, [[-w, y0], [w, y0], [-w, y1], [w, y1]]); };
    face(.74, 8.5, 8.8, [0, 8.6, 0]);
    face(.6, 8.4, 8.8, at(k, 9, 0, 8.6));
    quad(collar, at(k, .6, -9, 8.8), at(k, .6, 9, 8.8), at(k, .74, -9, 8.8), at(k, .74, 9, 8.8), [0, 0, 0], [[0, 0], [.5, 0], [0, .14], [.6, .14]]);
    timber(m, [at(k + .5, .7, 0, 8.78), at(k + .5, .7, 0, 9.36)], .07, .07, oak, way(k + .5), 0, 130 + k);
    const hat = [[.8, 9.28], [.4, 9.47], [.12, 9.72], [.002, 9.79]] as const;
    for (let i = 1, up = 0; i < hat.length; i++) {
      const [r0, y0] = hat[i - 1]!, [r1, y1] = hat[i]!, long = hypot(r1 - r0, y1 - y0), w0 = span(r0, 9), w1 = span(r1, 9);
      quad(cap, at(k, r0, -9, y0), at(k, r0, 9, y0), at(k, r1, -9, y1), at(k, r1, 9, y1), [0, 9, 0], [[-w0, up], [w0, up], [-w1, up + long], [w1, up + long]], WHITE, [0, 0, 0, .5]);
      quad(deck, at(k, r0, -9, y0 - .045), at(k, r0, 9, y0 - .045), at(k, r1, -9, y1 - .045), at(k, r1, 9, y1 - .045), at(k, 4, 0, 14), [[-w0, up], [w0, up], [-w1, up + long], [w1, up + long]]);
      up += long;
    }
  }
  m.add(deck, { ...boards, turned: true });
  m.add(thatch, { how: 'flat', wound: true, skin: 'thatch', size: FINE, tint: straw });
  m.add(under, { how: 'flat', wound: true, skin: 'thatch', size: FINE, tint: () => [.3, .28, .25] });
  m.add(cap, { how: 'flat', wound: true, skin: 'thatch', size: FINE, tint: straw });
  m.add(eaves, { how: 'flat', wound: true, skin: 'thatch', size: FINE, tint: () => [.5, .48, .44] });
  m.add(collar, { how: 'flat', wound: true, skin: 'beam', size: FINE, tint: aged });
  m.add(trim, carved);
  // Moss in cushions on the thatch, most of it to the north and low.
  for (let n = 0; n < 20; n++) {
    const k = [5, 6, 6, 7, 6, 5, 6, 7, 6, 4][n % 10]!, s = .25 + 4.6 * roll() ** 1.6, by = (roll() - .5) * 2 * (roofLine(s)[0] * T8 - .5), r = .22 + .3 * roll(), mid = onRoof(k, by, s, .24), tilt = unit(less(onRoof(k, by, s + .1), onRoof(k, by, s - .1)));
    const ring = Array.from({ length: 7 }, (_, i): V3 => { const a = 2 * PI * i / 7, far = r * (.7 + .6 * roll()); return plus(onRoof(k, by, s, .04), plus(times(along(k), far * cos(a)), times(tilt, far * .8 * sin(a)))); });
    m.add({ p: [mid, ...ring], c: ring.concat(mid).map(() => WHITE), t: ring.concat(mid).map((): Trait => [0, .1, 0, .3]), f: ring.map((_, i): [number, number, number] => [0, 1 + i, 1 + (i + 1) % 7]) }, { from: [0, 2, 0], skin: 'moss', wrap: 'box', size: FINE * 1.4, tint: p => dim([.8, .82, .66], p === mid ? 1 : .62) });
  }

  // The flap: a curb of four timbers around the hole, and its lid held open by a stick.
  const [f0, f1, s0, s1] = FLAP, slope = unit(less(onRoof(2, .5, s1), onRoof(2, .5, s0))), square = unit(cross(along(2), slope)), away = square[1] < 0 ? times(square, -1) : square;
  for (const [a, b] of [[[f0, s0], [f0, s1]], [[f1, s0], [f1, s1]], [[f0 - .035, s0], [f1 + .035, s0]], [[f0 - .035, s1], [f1 + .035, s1]]] as const) timber(m, [onRoof(2, a[0], a[1], .07), onRoof(2, b[0], b[1], .07)], .07, .4, oak, away, 0, 140);
  const hinge = onRoof(2, (f0 + f1) / 2, s1 + .02, .3), swing = unit(plus(times(away, .97), times(slope, .2))), tip = plus(hinge, times(swing, .72));
  timber(m, [hinge, tip], .04, .62, { skin: 'plank', size: FINE, crease: .9, tint: aged }, along(2), 0, 141);
  m.add(tube([onRoof(2, f0 + .1, s0, .3), plus(tip, times(along(2), -.16))], [.02, .02], 3, WHITE, BARK), oak);

  // The door's two leaves stand open outward, the one square to the wall and the other folded back against it, each
  // with its iron straps; and a shutter, hinged above and propped open, over each of the two openings.
  for (const [s, open] of [[1, 1.75], [-1, 2.6]] as const) {
    const hinge = at(4, OUT + .04, s * .86, 0), dir = plus(times(along(4), -s * cos(open)), times(way(4), sin(open))), flat = cross(dir, UP), mid = plus(hinge, times(dir, .43));
    timber(m, [plus(mid, [0, .03, 0]), plus(mid, [0, 2.12, 0])], .055, .85, { skin: 'plank', size: FINE, crease: .9, tint: aged }, dir, 0, 150 + s);
    for (const y of [.42, 1.72]) for (const f of [-1, 1]) timber(m, [plus(hinge, plus(times(flat, f * .034), [0, y, 0])), plus(hinge, plus(plus(times(dir, .8), times(flat, f * .034)), [0, y, 0]))], .09, .014, metal(IRON), flat, 0, 152);
  }
  for (const k of [1, 3]) for (const [b0, b1, y0, y1] of GAPS[k]!.filter(h => h[1] - h[0] > .2)) {
    for (const b of [b0 - .03, b1 + .03]) timber(m, [at(k, 5.46, b, y0 - .06), at(k, 5.46, b, y1 + .06)], .05, .18, oak, way(k), 0, 160);
    for (const y of [y0 - .03, y1 + .03]) timber(m, [at(k, 5.46, b0 - .05, y), at(k, 5.46, b1 + .05, y)], .18, .05, oak, UP, 0, 161);
    const top = at(k, 5.57, (b0 + b1) / 2, y1 + .05), swing = unit(plus(times(way(k), .78), [0, -.62, 0])), tip = plus(top, times(swing, .46));
    timber(m, [top, tip], .03, b1 - b0 + .1, { skin: 'plank', size: FINE, crease: .9, tint: aged }, along(k), 0, 162 + k);
    m.add(tube([at(k, 5.56, b0 + .05, y0 - .02), plus(tip, times(along(k), -.1))], [.014, .014], 3, WHITE, BARK), oak);
  }
  return m.finish();
}

// What stands in the hall is made where that is easy, around its own foot, and then set in its place. Long things lie
// along z as they are made, with their front toward +x; the rest have it toward -z.
export const slab = (x: number, y: number, z: number, w: number, h: number, d: number): Part => place(box(w, h, d, WHITE, BARK), put(x, y + h / 2, z));
export const sawnWood = (tint: V3 = [.95, .9, .82]): Look => ({ skin: 'plank', size: FINE, wrap: 'box', crease: .9, tint: () => tint });
export const pole: Look = { skin: 'beam', size: FINE, tint: () => [.95, .88, .78] };
const clay = (tint: V3, from = 0): Look => ({ skin: 'clay', fit: [0, from, 2, 1], tint: () => tint });
const dyed = (tint: V3): Look => ({ skin: 'felt', size: FINE, wrap: 'box', tint: () => tint });
const TEAL = ink(0x3f7f86), RUST = ink(0xc0623f), FLAX = ink(0xc4b48a), CRUST = ink(0xb9783c), GLAZES = [RUST, TEAL, CREAM, OCHRE, ink(0x6e6a66)];
// Pots, each from its foot up: a tall jar with its cork, a squat one with a lid, a bottle, a bowl.
const JARS = [
  [[.07, 0], [.1, .05], [.11, .16], [.08, .24], [.055, .27], [.065, .3], [0, .3]],
  [[.08, 0], [.12, .06], [.12, .12], [.09, .16], [.03, .18], [.035, .21], [0, .21]],
  [[.05, 0], [.06, .1], [.025, .17], [.02, .25], [.03, .26], [0, .26]],
  [[.05, 0], [.1, .045], [.11, .075], [.1, .075], [0, .03]],
] as const;
const jar = (m: Maker, kind: number, at: V3, tint: V3, size = 1) => m.add(lathe(JARS[kind]!.map(([r, y]) => [r * size, y * size] as const), 5, WHITE, STONE, p => plus(p, at)), clay(tint, kind === 3 ? .3 : 0));
// A blanket rolled up, in stripes, along z or across; a wayfarer's hat; a fur thrown over the edge of a seat at x = `edge`.
export const rolled = (m: Maker, at: V3, long: number, a: V3, b: V3, across = false) => m.add(tube([-.5, -.17, .17, .5].map((k): V3 => [at[0] + (across ? k * long : 0), at[1], at[2] + (across ? 0 : k * long)]), [.075, .09, .09, .075], 6, u => round(u * 3) % 2 ? a : b, CLOTH), { skin: 'felt', size: FINE });
const hat = (m: Maker, at: T.Matrix4) => m.add(place(lathe([[0, .19], [.07, .15], [.105, .03], [.3, 0]], 7, WHITE, CLOTH, (p, u, v) => [p[0], p[1] - (u === 1 ? .04 * sin(2 * PI * v) : 0), p[2]]), at), { from: new T.Vector3(0, -1, 0).applyMatrix4(at).toArray(), skin: 'felt', size: FINE * .8, wrap: 'box', tint: () => HAT });
const fur = (m: Maker, edge: number, high: number, z: number, wide: number, tint: V3, row: number) => m.add(skin((u, v) => {
  const t = [0, .16, .32, .6, .95][round(u * 4)]!, zz = z + (v - .5) * wide * (1 + .1 * sin(u * 5 + row)), wave = .015 * sin(v * 9 + row);
  return t < .33 ? [edge + .012 + .02 * sin(v * 7 + row) * (1 - u), high + .012 - (.32 - t) + wave, zz] : [edge + .012 - (t - .32) * .86, high + .014 + wave + .012 * sin(t * 9), zz];
}, 4, 4, WHITE, [0, .15, 0, .1], false), { from: [edge - .2, high - .3, z], skin: 'fur', size: FINE, tint: () => tint });

// A bench for along a wall: a thick board on three slabs. On it a fur, and cushions, a rolled blanket with somebody's
// hat, or a second fur; a fourth kind is bare.
function bench(kind: number): Model {
  const m = model(), wood = sawnWood();
  m.add(slab(0, .38, 0, .5, .07, 2.5), wood);
  for (const z of [-1.05, 0, 1.05]) m.add(slab(0, 0, z, .4, .38, .07), wood);
  m.add(slab(0, .14, 0, .07, .1, 2.1), wood);
  if (kind > 2) return m.finish();
  fur(m, .25, .45, [-.5, .45, -.7][kind]!, 1.1, WHITE, kind);
  if (kind === 0) for (const [z, tint] of [[.62, MADDER], [1, OCHRE]] as const) m.add(ball([-.03, .51, z], [.19, .07, .17], 3, 6, WHITE, CLOTH), dyed(tint));
  if (kind === 1) { rolled(m, [-.05, .54, -.75], .5, MADDER, CREAM); hat(m, put(.02, .46, -.25, .1, 1, .12)); }
  if (kind === 2) { fur(m, .25, .45, .6, .8, [.8, .8, .88], 7); jar(m, 3, [.05, .47, 1.1], RUST); }
  return m.finish();
}
// The long table on its two trestles, laid: a bowl of apples, a loaf on its board, a jug and cups, bowls, a cheese.
function table(): Model {
  const m = model(), wood = sawnWood([.9, .84, .74]), top = .77;
  m.add(slab(0, .7, 0, .82, .07, 2.4), wood);
  for (const z of [-.85, .85]) { for (const x of [-1, 1]) m.add(tube([[x * .37, 0, z], [x * .2, .7, z]], [.05, .045], 4, WHITE, BARK), pole); m.add(slab(0, .3, z, .52, .08, .06), wood); }
  m.add(slab(0, .32, 0, .08, .1, 1.9), wood);
  jar(m, 3, [0, top, .05], TEAL, 1.6);
  for (const [x, z, tint] of [[-.04, .02, RUST], [.05, .1, OCHRE], [.03, -.03, RUST], [-.03, .12, ink(0x9aa84a)]] as const) m.add(ball([x, top + .1, z], .038, 2, 5, tint, CLOTH), { how: 'smooth' });
  m.add(slab(.04, top, -.62, .28, .02, .42), sawnWood([1.05, .95, .8]));
  m.add(ball([.04, top + .075, -.6], [.1, .062, .16], 3, 6, WHITE, CLOTH), dyed(CRUST));
  jar(m, 0, [-.22, top, .58], RUST, 1.1);
  m.add(tube([[-.22, top + .28, .68], [-.22, top + .24, .76], [-.22, top + .12, .74], [-.22, top + .08, .68]], [.012, .012, .012, .012], 3, WHITE, STONE), clay(RUST));
  for (const [x, z, tint] of [[.2, .46, CREAM], [-.08, .98, TEAL], [.24, -.22, CREAM]] as const) m.add(lathe([[.03, 0], [.04, .075], [.033, .075], [0, .02]], 5, WHITE, STONE, p => plus(p, [x, top, z])), clay(tint, .5));
  for (const [x, z, tint] of [[.22, .88, OCHRE], [-.22, -.28, CREAM], [-.2, -.98, RUST]] as const) jar(m, 3, [x, top, z], tint);
  m.add(lathe([[0, 0], [.11, 0], [.12, .035], [.11, .07], [0, .07]], 7, WHITE, CLOTH, p => plus(p, [.14, top, 1.02])), dyed([.95, .82, .45]));
  return m.finish();
}
// A stool: a slice of a trunk on three legs.
function stool(): Model {
  const m = model(), top: V3[] = [];
  m.add(lathe([[0, .39], [.16, .39], [.18, .46]], 7, WHITE, BARK, (p, u, v) => u === 1 ? top[round(v * 7) % 7] = p : p), { skin: 'log', size: FINE });
  m.add(sawn(top, [0, .46, 0]), END([0, 0, 0]));
  for (let i = 0; i < 3; i++) { const a = i * 2.1 + .3; m.add(tube([[.2 * cos(a), 0, .2 * sin(a)], [.09 * cos(a), .42, .09 * sin(a)]], [.03, .026], 4, WHITE, BARK), pole); }
  return m.finish();
}
// A shelf on two pegs, with what stands on it.
function shelf(kind: number): Model {
  const m = model(), roll = dice(970 + kind);
  m.add(slab(0, 0, 0, .28, .04, .86), sawnWood());
  for (const z of [-.36, .36]) m.add(tube([[-.13, -.2, z], [.1, -.02, z]], [.02, .02], 4, WHITE, BARK), pole);
  for (let z = -.32; z < .3;) { const what = floor(roll() * 4), size = .85 + .4 * roll(), r = .12 * size; if (z + r > .34) break; jar(m, what, [(roll() - .5) * .05, .04, z + r - .04], GLAZES[floor(roll() * GLAZES.length)]!, size); z += 2 * r + .01 + .05 * roll(); }
  return m.finish();
}
// The woven hanging on its rod, and a net with its floats: both for a wall behind them, at +z.
function hanging(): Model {
  const m = model(), cloth = skin((u, v) => [(v - .5) * 1.5, .9 + 1.36 * u, .03 * sin(v * 9 + 1) * (1 - u)], 2, 3, WHITE, [.05, .2, 0, .1], false);
  cloth.uv = cloth.p.map((_, i): V2 => [(i % 4) / 3, floor(i / 4) / 2]);
  m.add(cloth, { from: [0, 1.5, 5], skin: 'weave', wrap: 'raw' });
  m.add(tube([[-.84, 2.27, 0], [.84, 2.27, 0]], [.022, .022], 4, WHITE, BARK), pole);
  return m.finish();
}
function net(): Model {
  const m = model();
  m.add(skin((u, v) => [(v - .5) * 2.2, 2.22 - .85 * u - .14 * abs(sin(2 * PI * v)) * (1 - .4 * u), -.03 - .06 * sin(v * 7) * u], 2, 4, WHITE, [.1, .3, 0, .1], false), { from: [0, 1.5, 5], skin: 'net', size: SKIN * .012 });
  for (const v of [0, .25, .5, .75, 1]) m.add(ball([(v - .5) * 2.2, 2.2 - (v * 4 % 2 ? .14 : 0), -.04], .05, 2, 5, [.8, .6, .35], CLOTH));
  return m.finish();
}
// By the door: a rail with pegs, three cloaks and a hat on them, boots under them and two staffs leaned in the corner.
function rack(): Model {
  const m = model();
  m.add(slab(0, 1.74, .04, 1.1, .08, .04), sawnWood());
  for (const [i, tint] of [MADDER, TEAL, OCHRE].entries()) {
    const x = -.36 + .34 * i;
    m.add(tube([[x, 1.79, .04], [x, 1.82, -.07]], [.016, .016], 4, WHITE, BARK), pole);
    m.add(skin((u, v) => { const a = v - .5, wide = mix(.5, .1, u ** 1.5); return [x + a * wide + .01 * sin(u * 7 + i), mix(.5 + .06 * i, 1.8, u), -.03 - .11 * (1 - 4 * a * a) * (1 - .6 * u) + .025 * sin(v * 14 + i) * (1 - u)]; }, 4, 5, WHITE, [.1, .15, 0, .1], false),
      { from: [x, 1, .6], skin: 'cloth', size: WOVEN, tint: () => tint });
    m.add(ball([x, 1.73, -.06], [.09, .12, .07], 3, 5, WHITE, CLOTH), dyed(dim(tint, .8)));
  }
  m.add(tube([[.46, 1.79, .04], [.46, 1.82, -.07]], [.016, .016], 4, WHITE, BARK), pole);
  hat(m, put(.46, 1.7, -.12, -1.2, 0, 0));
  for (const [x, z] of [[-.3, -.1], [-.17, -.12], [.2, -.1], [.33, -.08]] as const) {
    m.add(tube([[x, 0, z], [x, .3, z + .02]], [.06, .05], 5, WHITE, CLOTH), { skin: 'leather', size: FINE, shift: [0, .3], tint: () => [.8, .7, .6] });
    m.add(ball([x, .045, z - .08], [.052, .045, .1], 2, 5, WHITE, CLOTH), { skin: 'leather', size: FINE, wrap: 'box', shift: [0, .3], tint: () => [.8, .7, .6] });
  }
  for (const [x, lean] of [[.68, .12], [.76, -.06]] as const) m.add(tube([[x, 0, -.3], [x + lean, 1.65, .02]], [.022, .018], 4, WHITE, BARK), pole);
  return m.finish();
}
// Split wood stacked against a wall with its ends to the room, and the block it is split on with the axe in it.
function woodpile(): Model {
  const m = model(), roll = dice(980);
  for (let row = 0; row < 4; row++) for (let i = 0; i < (row > 2 ? 4 : 5); i++) {
    const r = .07 + .02 * roll(), x = (i - 2 + (row % 2) * .5) * .175, y = .085 + row * .145, front = -.26 + .08 * roll(), log = tube([[x, y, front], [x + (roll() - .5) * .03, y, .3]], [r, r], 5, WHITE, BARK);
    m.add(log, { skin: 'log', size: FINE });
    m.add(sawn(log.p.slice(0, 5), [x, y, front]), END([x, y, 1], [.9, .82, .7]));
  }
  return m.finish();
}
function choppingBlock(): Model {
  const m = model(), top: V3[] = [];
  m.add(lathe([[.27, 0], [.24, .2], [.23, .4]], 7, WHITE, BARK, (p, u, v) => { const q: V3 = [p[0] * (1 + .1 * sin(v * 17)), p[1], p[2]]; return u === 1 ? top[round(v * 7) % 7] = q : q; }), { skin: 'log', size: FINE });
  m.add(sawn(top, [0, .4, 0]), END([0, 0, 0]));
  m.add(tube([[.02, .44, .02], [.3, .78, .3]], [.02, .018], 4, WHITE, BARK), pole);
  m.add(place(box(.05, .16, .13, WHITE, METAL), put(.03, .47, .03, 0, -.78, -.7)), metal(IRON));
  return m.finish();
}
// A chest with iron over it and a moth and a pod cut into its front, two blankets on its lid.
function chest(): Model {
  const m = model(), front = sheet();
  m.add(slab(0, 0, 0, .9, .42, .5), sawnWood([.8, .74, .66]));
  m.add(slab(0, .42, 0, .94, .1, .54), sawnWood([.86, .8, .7]));
  for (const x of [-.4, 0, .4]) { m.add(slab(x, 0, -.257, .06, .53, .012), metal(IRON)); m.add(slab(x, .52, 0, .06, .012, .56), metal(IRON)); }
  for (const [i, x] of [-.2, .2].entries()) quad(front, [x - .15, .06, -.253], [x + .15, .06, -.253], [x - .15, .36, -.253], [x + .15, .36, -.253], [x, .2, 1], [[i * .5 + .03, 85 / N], [i * .5 + .47, 85 / N], [i * .5 + .03, 127 / N], [i * .5 + .47, 127 / N]]);
  m.add(front, { how: 'flat', wound: true, skin: 'carving', wrap: 'raw' });
  rolled(m, [-.1, .6, -.1], .5, TEAL, CREAM, true);
  rolled(m, [.12, .6, .1], .46, OCHRE, MADDER, true);
  return m.finish();
}
// A barrel, shut or full of water; a sack; a great crock with its lid; a basket of wool, of kindling or of roots.
export function barrel(open: boolean): Model {
  const m = model();
  m.add(lathe([[.25, 0], [.31, .2], [.33, .44], [.31, .68], [.26, .86]], 9, WHITE, BARK), { skin: 'plank', size: FINE, tint: () => [.85, .8, .72] });
  for (const y of [.16, .66]) m.add(lathe([[.312 + (y < .4 ? -.008 : .004), y], [.322 - (y < .4 ? -.004 : .008), y + .06]], 9, WHITE, METAL), metal(IRON));
  m.add(lathe([[0, open ? .72 : .82], [.26, open ? .72 : .82]], 9, open ? [.1, .16, .2] : WHITE, [0, 0, 0, open ? 1 : .3]), open ? { from: [0, -1, 0] } : { from: [0, -1, 0], skin: 'plank', wrap: 'box', size: FINE, tint: () => [.8, .75, .68] });
  if (open) m.add(tube([[.1, .7, .05], [.3, 1.02, .16]], [.014, .014], 3, WHITE, BARK), pole);
  return m.finish();
}
function sack(row: number): Model {
  const m = model();
  m.add(ball([0, .22, 0], [.24, .24, .2], 4, 6, WHITE, CLOTH, (p, u, v) => times(p, 1 + .14 * (hash(round(v * 6) % 6, round(u * 4), row) - .5) + (u > .6 ? .12 : 0))), dyed(FLAX));
  m.add(lathe([[.05, .42], [.03, .47], [.08, .55]], 5, WHITE, CLOTH), dyed(dim(FLAX, .85)));
  return m.finish();
}
function crock(tint: V3, size: number): Model {
  const m = model();
  m.add(lathe(([[.12, 0], [.2, .12], [.23, .3], [.19, .46], [.12, .52], [.14, .56]] as const).map(([r, y]) => [r * size, y * size] as const), 7, WHITE, STONE), clay(tint));
  m.add(lathe([[0, .585 * size], [.1 * size, .58 * size], [.15 * size, .56 * size]], 7, WHITE, BARK), { from: [0, -1, 0], skin: 'plank', wrap: 'box', size: FINE });
  return m.finish();
}
export function basket(what: number): Model {
  const m = model(), roll = dice(985 + what);
  m.add(lathe([[.15, 0], [.22, .12], [.25, .27]], 8, WHITE, BARK), { skin: 'wicker', fit: [0, .4, 3, 1], tint: () => [.92, .86, .76] });
  m.add(lathe([[0, .19], [.235, .19]], 8, [.3, .26, .2], BARK), { from: [0, -1, 0] });
  for (let i = 0; i < 5; i++) {
    const a = i * 1.3 + roll(), r = .11 * (i ? 1 : 0), at: V3 = [r * cos(a), .23, r * sin(a)];
    if (what === 0) m.add(ball(at, [.1, .08, .1], 2, 5, WHITE, CLOTH), dyed(CREAM));
    else if (what === 1) m.add(tube([[at[0] - .12, .2, at[2] - .1 * cos(a)], [at[0] + .14, .34 + .04 * i, at[2] + .12 * cos(a)]], [.02, .016], 3, WHITE, BARK), pole);
    else m.add(ball(at, [.07, .06, .065], 2, 5, i % 2 ? RUST : OCHRE, CLOTH), {});
  }
  return m.finish();
}
// One of the eight things that hang to dry (the skin `herbs`): two cards crossed, hanging from their middle.
export function bundle(n: number): Model {
  const m = model(), cards = sheet(), u = (n % 4) / 4, v = floor(n / 4) / 2;
  for (const [dx, dz] of [[.155, 0], [0, .155]] as const) quad(cards, [-dx, -.62, -dz], [dx, -.62, dz], [-dx, 0, -dz], [dx, 0, dz], [dz * 9, -.3, -dx * 9], [[u, v], [u + .25, v], [u, v + .5], [u + .25, v + .5]], WHITE, [0, .4, 0, .1]);
  m.add(cards, { how: 'flat', wound: true, skin: 'herbs', wrap: 'raw' });
  return m.finish();
}
export function merge(all: Model[]): Model {
  const out = new T.BufferGeometry(), index: number[] = [];
  let base = 0;
  for (const g of all) { const ids = g.getIndex()!; for (let i = 0; i < ids.count; i++) index.push(ids.getX(i) + base); base += g.getAttribute('position').count; }
  for (const [name, size] of [['position', 3], ['normal', 3], ['color', 3], ['tile', 3], ['trait', 4]] as const) out.setAttribute(name, new T.Float32BufferAttribute(all.flatMap(g => Array.from(g.getAttribute(name).array)), size));
  out.setIndex(index);
  out.computeBoundingBox();
  out.computeBoundingSphere();
  return out;
}

/** Where one bumps into what stands in the hall, once it is grown: x and z from its middle, and how far around. */
export const HALL_STANDS: [x: number, z: number, r: number][] = [];

function things(): Model {
  const all: Model[] = [], roll = dice(930), m = model();
  // `front` is the way its front looks from where it stands: 0 toward the hall's middle.
  const toward = (side: number, off: number, by = 0, y = 0, turn = 0) => put(...at(side, off, by, y), 0, PI / 2 - side * A + turn, 0);
  const set = (g: Model, to: T.Matrix4, bump = 0, ...more: (readonly [number, number])[]) => {
    all.push(g.clone().applyMatrix4(to));
    for (const [x, z] of bump ? [[0, 0] as const, ...more] : []) { const p = new T.Vector3(x, 0, z).applyMatrix4(to); HALL_STANDS.push([round(p.x * 100) / 100, round(p.z * 100) / 100, round(bump * 100) / 100]); }
  };
  HALL_STANDS.length = 0;

  // The hearth: a ring of stones black toward the fire, the ash in it, and an iron arm on a post that holds the kettle
  // over the fire's edge, lower than the flames, so its shadow lies on the floor and not on the walls.
  for (let i = 0; i < 11; i++) {
    const a = i * 2 * PI / 11 + (roll() - .5) * .2, r = .73 + .04 * roll();
    m.add(place(block(941 + i, [.2 + .05 * roll(), .16 + .06 * roll(), .15 + .03 * roll()], 2, .045, .5), put(r * cos(a), .13, r * sin(a), (roll() - .5) * .25, -a + PI / 2 + (roll() - .5) * .6, (roll() - .5) * .25)),
      { ...rocky(2, -.2, 'stone', FINE * 1.3), tint: p => dim(WHITE, mix(.35, 1, smooth(.5, .78, hypot(p[0], p[2])))) });
  }
  m.add(lathe([[0, .1], [.36, .09], [.6, .05]], 8, WHITE, [0, 0, 0, .1]), { from: [0, -1, 0], skin: 'ash', wrap: 'box', size: FINE * .7 });
  const turn = .55, out: V3 = [cos(turn), 0, sin(turn)], foot = times(out, .93), hook = plus(times(out, .36), [0, 1.3, 0]), iron = metal(dim(IRON, .8));
  m.add(tube([foot, plus(foot, [0, 1.42, 0])], [.032, .026], 5, WHITE, METAL), iron);
  m.add(tube([plus(foot, [0, 1.36, 0]), plus(between(foot, hook, .5), [0, .7, 0]), hook, plus(hook, [0, -.05, 0])], [.02, .018, .015, .012], 4, WHITE, METAL), iron);
  m.add(tube([plus(foot, [0, .92, 0]), plus(between(foot, hook, .55), [0, .64, 0])], [.012, .012], 3, WHITE, METAL), iron);
  m.add(tube([plus(hook, [0, -.05, 0]), [hook[0], .93, hook[2]]], [.01, .01], 3, WHITE, METAL), { skin: 'rope', size: FINE * .3, tint: () => IRON });
  m.add(lathe([[0, 0], [.1, .01], [.17, .1], [.18, .21], [.13, .3], [.1, .31], [.115, .33]], 8, WHITE, METAL, p => plus(p, [hook[0], .5, hook[2]])), { ...iron, tint: p => dim(IRON, p[1] < .6 ? .4 : .8) });
  m.add(tube([-1, -.5, 0, .5, 1].map((k): V3 => [hook[0] + .11 * k * -out[2], .83 + .1 * cos(k * PI / 2), hook[2] + .11 * k * out[0]]), [.008, .008, .008, .008, .008], 3, WHITE, METAL), iron);
  all.push(m.finish());

  // Along six walls a bench; before the seventh, across the fire from the door, the table with a bench behind it and
  // stools before it, the woven hanging on the wall and shelves to either side of that.
  for (const [i, k] of [1, 2, 3, 5, 6, 7].entries()) set(bench(i % 3), toward(k, 4.9, 0, 0, PI / 2), .34, [0, -.95], [0, -.32], [0, .32], [0, .95]);
  set(table(), toward(0, 3.85, 0, 0, PI / 2), .5, [0, -.8], [0, .8]);
  set(bench(3), toward(0, 4.7, 0, 0, PI / 2), .3, [0, -.9], [0, .9]);
  const seat = stool();
  for (const [by, off] of [[-.75, 3.05], [.1, 3], [.85, 3.1]] as const) set(seat, toward(0, off, by, 0, roll() * 3), .2);
  set(seat, toward(6.5, 2.45, 0, 0, 1), .2);
  set(hanging(), toward(0, 5.17));
  for (const [i, [by, y]] of ([[-1.5, 1.36], [-1.5, 1.84], [1.5, 1.36], [1.5, 1.84]] as const).entries()) set(shelf(i), toward(0, 5.28, by, y, PI / 2));
  // By the door the rack on one hand and the firewood on the other; a rug from the door to the fire.
  set(rack(), toward(4, 5.37, 1.52));
  set(woodpile(), toward(4, 4.88, -1.5), .35, [-.25, 0], [.25, 0]);
  set(choppingBlock(), toward(3.5, 4.55, 0, 0, 2), .28);
  const rug = model(), mat = sheet();
  for (const s of [-1, 1]) quad(mat, [-3.75, .012, s * .44], [-1.95, .012, s * .44], [-3.75, .012, 0], [-1.95, .012, 0], [0, -1, 0], [[0, 10.5 / N], [.703, 10.5 / N], [0, 31.5 / N], [.703, 31.5 / N]], WHITE, [0, 0, 0, 0]);
  rug.add(mat, { how: 'flat', wound: true, skin: 'weave', wrap: 'raw' });
  all.push(rug.finish());
  // In the corners: a barrel and sacks, crocks, baskets, the chest, what one takes to sea, the water.
  set(barrel(false), toward(.5, 5), .34);
  set(sack(1), toward(.5, 4.55, .5, 0, 1), .25);
  set(sack(2), toward(.5, 4.6, -.45, 0, 2.5), .25);
  for (const [i, [off, by, size]] of ([[5, 0, 1.15], [4.62, .42, .9], [4.7, -.42, 1]] as const).entries()) set(crock(GLAZES[i]!, size), toward(1.5, off, by, 0, i * 2), .24 * size);
  set(basket(0), toward(2.5, 4.95), .26);
  set(basket(2), toward(2.5, 4.6, .46, 0, 1), .26);
  set(sack(3), toward(2.5, 4.62, -.46, 0, 4), .25);
  set(basket(1), toward(3.5, 4.95, -.1), .26);
  set(chest(), toward(5.5, 4.86), .34, [-.28, 0], [.28, 0]);
  set(net(), toward(6, 5.2));
  for (const [by, lean] of [[-.15, .5], [.12, .35]] as const) {
    const paddle = model(), top: V3 = [lean, 1.75, .3];
    paddle.add(tube([[0, 0, 0], between([0, 0, 0], top, .68), top], [.02, .02, .018], 4, WHITE, BARK), pole);
    paddle.add(ball(between([0, 0, 0], top, .84), [.085, .3, .014], 3, 5, WHITE, BARK), sawnWood([.9, .86, .8]));
    set(paddle.finish(), toward(6.5, 4.95, by));
  }
  set(basket(1), toward(6.5, 4.6, .45, 0, 2), .26);
  set(barrel(true), toward(7.5, 5), .34);
  set(crock(GLAZES[4]!, .8), toward(7.5, 4.6, -.4), .2);

  // From the ring beam and from the plates along the walls hang bundles to dry, each on its string.
  const kinds = [0, 1, 2, 3, 4, 5, 6, 7].map(bundle), cords = model();
  const hang = (top: V3, string: number, n: number) => { cords.add(tube([top, plus(top, [0, -string, 0])], [.006, .006], 3, HUSK, [0, 0, 0, .2])); set(kinds[n]!, put(top[0], top[1] - string, top[2], 0, roll() * 3, 0)); };
  for (let k = 0; k < 8; k++) {
    for (const by of [-.8, -.15, .85]) if (roll() < .8) hang(at(k, 3, by + .2 * (roll() - .5), k % 2 ? 4.4 : 4.26), .85 + .6 * roll(), floor(roll() * 8));
    if (k % 4) for (const by of [-1.6, -.55, .5, 1.55]) if (roll() < .7) hang(at(k, 5.1, by + .3 * (roll() - .5), 2.3), .08 + .25 * roll(), floor(roll() * 8));
  }
  all.push(cords.finish());
  return merge(all);
}

const HUNG = [[0, .45, 1.1], [1, -.55, .7], [2, .5, 1.25], [3, .55, .8], [4, -.5, 1], [5, -.5, .75], [6, -.45, 1.2], [7, .6, .9]] as const;
/** Where the pods over one's head glow, from the middle of the hall's floor. */
export const HUNG_AT: readonly V3[] = HUNG.map(([k, by, string]) => plus(at(k, 3, by, k % 2 ? 4.4 : 4.26), [0, -string - .24, 0]));

// What always glows: the fire's wood where it burns and the embers under it, and the lantern pods: one under every
// corner of the eaves, and those that hang from the ring beam over the heads of whoever sits by the fire.
function lamps(): Model {
  const m = model(), roll = dice(990);
  for (let i = 0; i < 5; i++) {
    const a = .5 + i * 2 * PI / 5 + (roll() - .5) * .4, foot: V3 = [.5 * cos(a), .1, .5 * sin(a)], head: V3 = [-.08 * cos(a + 1), .58 + .1 * roll(), -.08 * sin(a + 1)];
    const log = tube([foot, between(foot, head, .45), between(foot, head, .72), head], [.085, .08, .075, .06], 5, (u, v) => u < .4 ? WHITE : u < .6 || hash(round(v * 5), i, 991) < .5 ? SOOT : times(EMBER, 2.2), (u, v) => [0, 0, u > .6 && hash(round(v * 5), i, 991) >= .5 ? .6 : 0, .2]);
    m.add(log, { skin: 'log', size: FINE });
    m.add(sawn(log.p.slice(0, 5), foot), END(head));
  }
  for (let i = 0; i < 6; i++) { const a = roll() * 2 * PI, r = .1 + .26 * roll(); m.add(ball([r * cos(a), .12, r * sin(a)], [.08, .05, .07], 2, 4, EMBER, [0, 0, 1, 0]), { how: 'flat' }); }
  const pod = (top: V3, string: number) => {
    m.add(tube([top, plus(top, [0, -string, 0])], [.008, .008], 3, HUSK, [0, 0, 0, .2]));
    m.add(lathe([[0, 0], [.1, -.1], [.12, -.27], [0, -.44]], 5, u => [POD[0], POD[1] * (1 - .3 * u), POD[2] * (1 - .55 * u)], u => [0, .5, u < .2 ? .12 : 1.1, .2], p => plus(p, plus(top, [0, -string, 0]))), { skin: 'pod', fit: [0, 1, 2, 0] });
  };
  for (let k = 0; k < 8; k++) pod(onHip(k, -.55, .5), .1);
  for (const [k, by, string] of HUNG) pod(at(k, 3, by, k % 2 ? 4.4 : 4.26), string);
  return m.finish();
}

export function growHall(): Hall {
  return { shell: shell(), things: things(), lamps: lamps() };
}
