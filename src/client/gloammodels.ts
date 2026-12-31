// GLOAM's models (gloamtypes.ts): whatever stands on the island, the camp and the wayfarer, grown in code as plain
// geometry with its colour and its traits in every corner. No light is painted in, only how dark it is deep inside a
// crown. Leaves, ribbons and a blanket are single sheets, to be drawn from both sides with the normal they have; a
// crown's normals point out of its middle, so it is lit as one soft shape.
import * as T from 'three';
import { hash, mix, smooth } from '../core/gloam';
import type { Folk, Model, Models } from './gloamtypes';

const { cos, sin, PI, min, max, sqrt, round, abs } = Math;
type V3 = readonly [x: number, y: number, z: number];
/** How far it sways, how much light comes through, how much it glows at night, how much rain makes it shine. */
type Trait = readonly [sway: number, through: number, glow: number, shine: number];
// One for the whole part, or by where on it: `u` along and `v` around, both 0 to 1, and the place itself.
type Paint = V3 | ((u: number, v: number, p: V3) => V3);
type Feel = Trait | ((u: number, v: number, p: V3) => Trait);
type Part = { p: V3[]; c: V3[]; t: Trait[]; f: [number, number, number][] };

const plus = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const less = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const times = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V3): V3 => { const l = sqrt(dot(a, a)); return l > 1e-9 ? times(a, 1 / l) : [0, 1, 0]; };
const between = (a: V3, b: V3, k: number): V3 => [mix(a[0], b[0], k), mix(a[1], b[1], k), mix(a[2], b[2], k)];
const clamp = (v: number, a = 0, b = 1) => min(b, max(a, v));

// Colours are written as on a screen and kept linear.
const linear = (v: number) => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
const ink = (hex: number): V3 => [linear((hex >> 16 & 255) / 255), linear((hex >> 8 & 255) / 255), linear((hex & 255) / 255)];
const dim = (c: V3, k: number): V3 => times(c, k);

// The ground's colours, which the grass, the moss on the stones and the land (gloamland.ts) share.
const GRASS = ink(0x55663a), DRY = ink(0x8d8352), MOSS = ink(0x40593a), SAND = ink(0x9c9179), WET_SAND = ink(0x6a6354), ROCK = ink(0x4a4d55), SOIL = ink(0x49392c);
const colour = (c: V3) => new T.Color().setRGB(c[0], c[1], c[2]);
/** The same, linear, for the land. */
export const PALETTE = { grass: colour(GRASS), dry: colour(DRY), moss: colour(MOSS), sand: colour(SAND), wetSand: colour(WET_SAND), rock: colour(ROCK), soil: colour(SOIL) };

const NEEDLE = ink(0x2e4a3d), NEEDLE_TIP = ink(0x5a7148), NEEDLE_DEEP = ink(0x1b2c29), SPIRE_BARK = ink(0x4c3e36);
const PALE_BARK = ink(0xb8ae9c), PALE_FOOT = ink(0x777262), COPPER = ink(0xa9592b), COPPER_LIGHT = ink(0xc98845), COPPER_DEEP = ink(0x6a321f);
const POD = ink(0xf4b964), HUSK = ink(0x8b6b3d);
const BASALT = ROCK, BASALT_DARK = ink(0x34363d), BASALT_PALE = ink(0x62656b), LICHEN = ink(0x8f9677), OCHRE_LICHEN = ink(0xa48f4c);
const FERN = ink(0x3b5c37), FERN_TIP = ink(0x6a8845);
const WOOD = ink(0x6b5139), WOOD_PALE = ink(0xb39a73), WOOD_DARK = ink(0x3d2e23), CHAR = ink(0x1c1917), EMBER = ink(0xe8622a), ASH = ink(0x57534f);
const HIDE = ink(0xa48a68), HIDE_PALE = ink(0xc2ad8a), HIDE_DARK = ink(0x7a6249), FUR = ink(0x5d4d3f);
const FELT_DARK = ink(0x3b404e), FELT_CREAM = ink(0xbcae90), HAT = ink(0x4a3a31), MADDER = ink(0xa33f2e), OCHRE = ink(0xc6953a);
const SKIN = ink(0xc99676), NOSE = ink(0xc9806a), EYE = ink(0x17130f), BOOT = ink(0x54402f), IRON = ink(0x2e2b2a), BRASS = ink(0x9a7a3d);

const BARK: Trait = [0, 0, 0, .4], STONE: Trait = [0, 0, 0, .9], CLOTH: Trait = [0, 0, 0, .15], METAL: Trait = [0, 0, 0, .8];

// The same numbers every time: the `n`th of a row.
const dice = (row: number) => { let n = 0; return () => hash(n++, row, 9001); };

function put(x: number, y: number, z: number, pitch = 0, yaw = 0, roll = 0, size: number | V3 = 1) {
  const s = typeof size === 'number' ? new T.Vector3(size, size, size) : new T.Vector3(...size);
  return new T.Matrix4().compose(new T.Vector3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(pitch, yaw, roll, 'YXZ')), s);
}
function place(part: Part, m: T.Matrix4): Part {
  const v = new T.Vector3();
  part.p = part.p.map(p => { v.set(...p).applyMatrix4(m); return [v.x, v.y, v.z]; });
  return part;
}

// A sheet over a grid: `rows` along `u` and `cols` along `v`, closed around `v` unless told otherwise.
function skin(at: (u: number, v: number) => V3, rows: number, cols: number, paint: Paint, feel: Feel, around = true): Part {
  const part: Part = { p: [], c: [], t: [], f: [] }, w = around ? cols : cols + 1;
  for (let i = 0; i <= rows; i++) for (let j = 0; j < w; j++) {
    const u = i / rows, v = j / cols, p = at(u, v);
    part.p.push(p);
    part.c.push(typeof paint === 'function' ? paint(u, v, p) : paint);
    part.t.push(typeof feel === 'function' ? feel(u, v, p) : feel);
  }
  for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
    const a = i * w + j, b = i * w + (j + 1) % w, c = a + w, d = b + w;
    part.f.push([a, b, c], [b, d, c]);
  }
  return part;
}
// Turned around the y axis: the outline as [how far out, how high], and `warp` to push it out of true.
function lathe(outline: (readonly [number, number])[], cols: number, paint: Paint, feel: Feel, warp?: (p: V3, u: number, v: number) => V3): Part {
  const rows = outline.length - 1;
  return skin((u, v) => {
    const [r, y] = outline[round(u * rows)]!, a = 2 * PI * v, p: V3 = [r * cos(a), y, r * sin(a)];
    return warp ? warp(p, u, v) : p;
  }, rows, cols, paint, feel);
}
// A ball of `rows` by `cols`, `u` from its top to its bottom.
function ball(at: V3, r: V3 | number, rows: number, cols: number, paint: Paint, feel: Feel, warp?: (p: V3, u: number, v: number) => V3): Part {
  const [rx, ry, rz] = typeof r === 'number' ? [r, r, r] : r;
  return skin((u, v) => {
    const a = PI * u, b = 2 * PI * v, p: V3 = [sin(a) * cos(b), cos(a), sin(a) * sin(b)], q = warp ? warp(p, u, v) : p;
    return [at[0] + rx * q[0], at[1] + ry * q[1], at[2] + rz * q[2]];
  }, rows, cols, paint, feel);
}
// A limb along a path, as thick at each of its points as `wide` says. `oval` flattens it, turning as it goes by `twist`.
function tube(path: V3[], wide: number[] | ((u: number) => number), sides: number, paint: Paint, feel: Feel, oval = 0, twist = 0): Part {
  const last = path.length - 1, frames: [V3, V3][] = [];
  let side: V3 = [1, 0, 0];
  for (let i = 0; i <= last; i++) {
    const along = unit(less(path[min(last, i + 1)]!, path[max(0, i - 1)]!));
    if (i === 0 && abs(along[0]) > .9) side = [0, 0, 1];
    side = unit(less(side, times(along, dot(side, along))));
    frames.push([side, cross(along, side)]);
  }
  return skin((u, v) => {
    const i = round(u * last), [n, b] = frames[i]!, a = 2 * PI * v;
    const r = (typeof wide === 'function' ? wide(u) : wide[i]!) * (1 - oval * (.5 + .5 * cos(2 * (a + twist * u))));
    return plus(path[i]!, plus(times(n, r * cos(a)), times(b, r * sin(a))));
  }, last, sides, paint, feel);
}
// A flat lid over a ring of points.
function lid(ring: V3[], paint: V3, feel: Trait): Part {
  const part: Part = { p: [...ring], c: ring.map(() => paint), t: ring.map(() => feel), f: [] };
  for (let i = 1; i < ring.length - 1; i++) part.f.push([0, i, i + 1]);
  return part;
}
// A lump with `detail` 0 for 20 faces or 1 for 80, pushed in and out by `rough`.
function lump(row: number, detail: number, r: V3, rough: number, paint: Paint, feel: Feel): Part {
  const geo = new T.IcosahedronGeometry(1, detail), at = geo.getAttribute('position'), part: Part = { p: [], c: [], t: [], f: [] };
  for (let i = 0; i < at.count; i++) {
    const x = at.getX(i), y = at.getY(i), z = at.getZ(i), k = 1 + rough * (hash(round(x * 50), round(y * 50) * 131 + round(z * 50), row) - .5) * 2;
    const p: V3 = [x * k * r[0], y * k * r[1], z * k * r[2]], u = .5 - .5 * y, v = Math.atan2(z, x) / (2 * PI) + .5;
    part.p.push(p);
    part.c.push(typeof paint === 'function' ? paint(u, v, p) : paint);
    part.t.push(typeof feel === 'function' ? feel(u, v, p) : feel);
    if (i % 3 === 2) part.f.push([i - 2, i - 1, i]);
  }
  geo.dispose();
  return part;
}
function box(w: number, h: number, d: number, paint: Paint, feel: Feel): Part {
  return skin((u, v) => { const a = 2 * PI * (v + .125), k = sqrt(.5); return [w * k * cos(a) * (u > 0 && u < 1 ? 1 : 1e-4), h * (.5 - (u < .5 ? 0 : 1)), d * k * sin(a) * (u > 0 && u < 1 ? 1 : 1e-4)]; }, 3, 4, paint, feel);
}

type Look = {
  /** `flat`: every facet shows. `smooth`: round. `round`: the normals are `out`'s, bent toward the smooth ones by `keep`. */
  how?: 'flat' | 'smooth' | 'round';
  out?: (p: V3, i: number) => V3;
  keep?: number;
  /** For a sheet that is not closed: a place it looks away from. */
  from?: V3;
};

function model() {
  const pos: number[] = [], nor: number[] = [], rgb: number[] = [], trait: number[] = [], index: number[] = [], seen = new Map<string, number>();
  const key = (p: V3) => `${round(p[0] * 1e4)},${round(p[1] * 1e4)},${round(p[2] * 1e4)}`;
  function corner(p: V3, n: V3, c: V3, t: Trait) {
    const k = `${key(p)}|${key(n)}|${key(c)}|${t.map(v => round(v * 1e3)).join()}`;
    let i = seen.get(k);
    if (i === undefined) { seen.set(k, i = pos.length / 3); pos.push(...p); nor.push(...n); rgb.push(...c); trait.push(...t); }
    return i;
  }
  function add(part: Part, { how = 'smooth', out, keep = 0, from }: Look = {}) {
    const faces = part.f.map(f => {
      const [a, b, c] = [part.p[f[0]]!, part.p[f[1]]!, part.p[f[2]]!];
      return { f, n: cross(less(b, a), less(c, a)), mid: times(plus(plus(a, b), c), 1 / 3) };
    }).filter(face => dot(face.n, face.n) > 1e-14);
    // Which way is out: a closed part's faces say so together, wherever they are counted from.
    const middle = from ?? times(part.p.reduce(plus, [0, 0, 0]), 1 / part.p.length);
    const turned = faces.reduce((sum, face) => sum + dot(face.n, less(face.mid, middle)), 0) < 0;
    for (const face of faces) if (turned) { face.f = [face.f[0], face.f[2], face.f[1]]; face.n = times(face.n, -1); }
    if (how === 'flat') {
      for (const { f, n } of faces) index.push(...f.map(i => corner(part.p[i]!, unit(n), part.c[i]!, part.t[i]!)));
      return;
    }
    const sums = new Map<string, V3>();
    for (const { f, n } of faces) for (const i of f) {
      // A leaf's two sides, or a sheet folded over, are counted to the side its `out` looks to.
      const way = how === 'round' && out && dot(n, out(part.p[i]!, i)) < 0 ? -1 : 1, k = key(part.p[i]!);
      sums.set(k, plus(sums.get(k) ?? [0, 0, 0], times(n, way)));
    }
    for (const { f, n } of faces) {
      const normals = f.map(i => {
        const soft = unit(sums.get(key(part.p[i]!))!);
        return how === 'round' && out ? unit(between(unit(out(part.p[i]!, i)), soft, keep)) : soft;
      });
      const back = how === 'round' && dot(n, plus(plus(normals[0]!, normals[1]!), normals[2]!)) < 0;
      const ids = f.map((i, k) => corner(part.p[i]!, normals[k]!, part.c[i]!, part.t[i]!));
      index.push(ids[0]!, ids[back ? 2 : 1]!, ids[back ? 1 : 2]!);
    }
  }
  function finish(): Model {
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new T.Float32BufferAttribute(nor, 3));
    geo.setAttribute('color', new T.Float32BufferAttribute(rgb, 3));
    geo.setAttribute('trait', new T.Float32BufferAttribute(trait, 4));
    geo.setIndex(index);
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
    return geo;
  }
  return { add, finish };
}
type Maker = ReturnType<typeof model>;

// A bough, a frond or a blade: a tongue that leaves `root` toward `turn`, `long` metres out, folded along its middle.
// `rise` and `droop` are how it climbs and then hangs, `lift` how its tip turns up again, `sweep` how it curls sideways.
type Tongue = { root: V3; turn: number; long: number; wide: number; rise: number; droop: number; lift?: number; sweep?: number; fold?: number; tilt?: number };
function tongue(g: Tongue, paint: (q: number, edge: boolean) => V3, feel: (q: number, edge: boolean) => Trait) {
  const { root, turn, long, wide, rise, droop, lift = 0, sweep = 0, fold = .5, tilt = .55 } = g;
  const spine = (q: number): V3 => {
    const a = turn + sweep * q * q, r = long * q;
    return [root[0] + r * cos(a), root[1] + long * (rise * q - droop * q * q + lift * q * smooth(.6, 1, q)), root[2] + r * sin(a)];
  };
  const part: Part = { p: [], c: [], t: [], f: [[0, 1, 2], [0, 2, 3], [1, 4, 5], [1, 5, 2], [2, 5, 6], [2, 6, 3], [4, 7, 5], [5, 7, 6]] }, outs: V3[] = [];
  const pin = (p: V3, q: number, edge: boolean) => {
    part.p.push(p); part.c.push(paint(q, edge)); part.t.push(feel(q, edge));
    const a = turn + sweep * q * q;
    outs.push([cos(a), tilt, sin(a)]);
  };
  pin(spine(0), 0, false);
  for (const [q, w] of [[.42, 1], [.8, .62]] as const) {
    const at = spine(q), ahead = less(spine(q + .02), spine(q - .02)), side = unit([-ahead[2], 0, ahead[0]]), half = wide * w / 2;
    pin(plus(at, [-side[0] * half, -fold * half, -side[2] * half]), q, true);
    pin(at, q, false);
    pin(plus(at, [side[0] * half, -fold * half, side[2] * half]), q, true);
  }
  pin(spine(1), 1, false);
  return { part, look: { how: 'round', out: (_: V3, i: number) => outs[i]!, keep: .3 } as Look };
}

// A tier of a spire: boughs in one skirt around the trunk, each hanging to a point and swept the same way around, with
// a fold between every two. `long` is each bough's own length.
function skirt(root: V3, long: number[], turn: number, g: { rise: number; droop: number; sweep: number }, lit: number, sway: number) {
  const n = long.length, part: Part = { p: [], c: [], t: [], f: [] }, outs: V3[] = [];
  const pin = (a: number, r: number, y: number, c: V3, t: Trait) => { part.p.push([root[0] + r * cos(a), root[1] + y, root[2] + r * sin(a)]); part.c.push(dim(c, lit)); part.t.push(t); outs.push(r ? [cos(a), .6, sin(a)] : [0, 1, 0]); };
  const mean = long.reduce((a, b) => a + b, 0) / n;
  pin(0, 0, g.rise * mean, dim(NEEDLE_DEEP, .8), [sway, .2, 0, .45]);
  for (let i = 0; i < n; i++) {
    const a = turn + 2 * PI * i / n, l = long[i]!, next = long[(i + 1) % n]!;
    pin(a + g.sweep * .2, .5 * l, g.rise * mean * .28 - g.droop * l * .12, NEEDLE, [mix(sway, 1, .35), .55, 0, .45]);
    pin(a + PI / n + g.sweep * .12, .36 * (l + next) / 2, -.2 * (l + next) / 2, dim(NEEDLE_DEEP, 1.1), [mix(sway, 1, .2), .35, 0, .45]);
    pin(a + g.sweep, l, -g.droop * l, between(NEEDLE, NEEDLE_TIP, .75), [1, .85, 0, .45]);
    const ridge = 1 + 3 * i, fold = ridge + 1, tip = ridge + 2, before = 1 + 3 * ((i + n - 1) % n) + 1, after = 1 + 3 * ((i + 1) % n);
    part.f.push([0, ridge, fold], [0, fold, after], [ridge, tip, fold], [before, tip, ridge]);
  }
  return { part, look: { how: 'round', out: (_: V3, i: number) => outs[i]!, keep: .35 } as Look };
}

// A spire: a bare foot, then skirt on skirt of hanging boughs, all swept the same way around, a longer bough reaching
// out here and there with its tip turned up, and a thin leader over them all.
function spire(kind: number): Model {
  const m = model(), roll = dice(11 + kind);
  const tall = [13.2, 15, 11.4][kind]!, bare = [.24, .36, .17][kind]! * tall, wide = [2.7, 2.2, 3.1][kind]!, tiers = [12, 12, 10][kind]!, nod = [.55, .9, .4][kind]!;
  const lean = (roll() - .5) * 1.3, heel = (roll() - .5) * 1.3, sweep = kind === 1 ? -.55 : .55;
  // The leader nods: its last metre hangs over to one side, and the highest skirts with it.
  const axis = (y: number): V3 => { const k = clamp(y / tall), over = smooth(.86, 1, k); return [lean * k * k + nod * over * over, y - .35 * nod * over * over, heel * k * k + .3 * nod * over * over]; };
  const thick = (y: number) => y < .4 ? mix(.46, .3, (y + .5) / .9) : .3 * (1 - y / tall) ** .8 + .025;
  const heights = [-.5, .4, bare, mix(bare, tall, .5), tall * .9, tall * .96, tall];
  m.add(tube(heights.map(axis), heights.map(thick), 5, (u, v) => dim(SPIRE_BARK, (u > .45 ? .7 : u < .1 ? .85 : 1) * (.9 + .2 * hash(round(v * 5), round(u * 5), 3 + kind))),
    u => [.3 * u * u, 0, 0, .4]));
  // A dead stub or two on the bare foot.
  for (let i = 0; i < 2; i++) {
    const y = mix(1.4, bare - .5, roll()), a = roll() * 2 * PI, at = axis(y), far = .5 + .4 * roll();
    m.add(tube([at, plus(at, [far * cos(a), .18 * far, far * sin(a)])], [.07, .015], 3, dim(SPIRE_BARK, .8), BARK));
  }
  for (let k = 0; k < tiers; k++) {
    const t = k / (tiers - 1), y = mix(bare, tall - .7, t ** .92), long = mix(wide, .5, t ** .72) * (k % 2 ? .86 : 1), n = round(mix(9, 4, t ** .8));
    const lit = mix(.66, 1.08, t), sway = .3 * (y / tall) ** 2, turn = k * 2.4 + roll(), droop = mix(.62, .3, t) * (.85 + .3 * roll());
    const each = Array.from({ length: n }, () => long * (.72 + .5 * roll()));
    const { part, look } = skirt(axis(y), each, turn, { rise: mix(.34, 1.1, t ** 2), droop, sweep }, lit, sway);
    m.add(part, look);
    // The reaching bough, on the lower skirts only.
    if (k % 2 === 0 && k < tiers - 3) {
      const far = long * (1.25 + .2 * roll());
      const reach = tongue({ root: axis(y - .15), turn: turn + (.5 + Math.floor(roll() * n)) * 2 * PI / n, long: far, wide: .3 + .3 * far, rise: .16, droop: .52, lift: .3, sweep, fold: .5 },
        (q, edge) => dim(q < .6 ? between(NEEDLE_DEEP, NEEDLE, (q / .6) ** .7) : between(NEEDLE, NEEDLE_TIP, (q - .6) / .4 * .8), lit * (edge ? .86 : 1)),
        (q, edge) => [mix(sway, 1, q ** 1.3), mix(.25, edge ? .85 : .7, q), 0, .45]);
      m.add(reach.part, reach.look);
    }
  }
  return m.finish();
}

// A lantern tree: a twisted pale trunk that forks low into crooked limbs, each carrying a flat pad of copper leaves,
// with seed pods hanging on threads under them.
function lantern(kind: number): Model {
  const m = model(), roll = dice(31 + kind);
  const tall = [7, 6.3, 7.9][kind]!, limbs = [4, 3, 4][kind]!, lop = [.25, 1.1, .1][kind]!;
  const fork: V3 = [.25 * (roll() - .5) + .3 * lop, [2.2, 1.9, 2.7][kind]!, .3 * (roll() - .5)];
  const bark = (u: number, v: number, p: V3) => dim(between(PALE_FOOT, PALE_BARK, smooth(-.2, 1.2, p[1])), .88 + .2 * hash(round(v * 7), round(u * 4), 40 + kind));
  m.add(tube([[0, -.5, 0], [0, .15, 0], [.2, fork[1] * .45, .12], [-.1 + fork[0] * .5, fork[1] * .78, -.12], fork], [.6, .42, .35, .31, .3], 7, bark, BARK, .22, 2.5));
  for (let i = 0; i < 3; i++) {
    const a = i * 2.1 + roll(), d: V3 = [cos(a), 0, sin(a)];
    m.add(tube([plus(times(d, .25), [0, .42, 0]), plus(times(d, .72), [0, .1, 0]), plus(times(d, 1.15), [0, -.3, 0])], [.17, .12, .05], 4, bark, BARK));
  }
  // Where the pads sit: one to a limb, and one on top in the middle.
  const pads: { at: V3; r: V3 }[] = [], crown: V3 = [fork[0] + .5 * lop, tall - 2.2, fork[2]];
  for (let i = 0; i <= limbs; i++) {
    const top = i === limbs, a = 1 + i * 2 * PI / limbs + (roll() - .5) * .6, far = top ? .3 : 1.9 + roll() * .8, d: V3 = [cos(a), 0, sin(a)], s: V3 = [-d[2], 0, d[0]];
    const r: V3 = top ? [1.75, .9, 1.6] : [1.4 + roll() * .45, .72 + roll() * .2, 1.25 + roll() * .4];
    const end: V3 = [fork[0] + d[0] * far + (top ? 0 : lop * 1.2), top ? tall - r[1] * 1.15 : mix(fork[1] + 1.7, tall - 2, roll()), fork[2] + d[2] * far];
    const rise = end[1] - fork[1], kink = (roll() - .5) * .9;
    const path = [fork, plus(plus(between(fork, end, .35), [0, rise * .12, 0]), times(s, kink)), plus(plus(between(fork, end, .72), [0, rise * .1, 0]), times(s, -kink * .7)), end];
    m.add(tube(path, top ? [.24, .17, .12, .05] : [.2, .15, .1, .05], 4, (u, v, p) => dim(bark(u, v, p), 1 - .3 * u), u => [.25 * u, 0, 0, .4]));
    pads.push({ at: plus(end, [0, r[1] * .2, 0]), r });
  }
  pads.forEach(({ at, r }, i) => {
    const turn = roll() * PI;
    // Flat underneath, and lobed around so no two look alike.
    const pad = ball([0, 0, 0], 1, 4, 7, (u, _, p) => dim(between(between(COPPER_DEEP, COPPER, smooth(.9, .2, u)), COPPER_LIGHT, smooth(.45, 0, u) * (.5 + .5 * hash(round(p[0] * 9), round(p[2] * 9), 50 + i))), i === limbs ? 1.04 : .92),
      u => [.45 + .3 * sin(PI * u), .75, 0, .5],
      (p, u, v) => { const k = 1 + .22 * (hash(round(v * 7), round(u * 4), 60 + 7 * i + kind) - .5) * 2; return [p[0] * k, p[1] < 0 ? p[1] * .4 : p[1] * (1 + .5 * (hash(round(v * 7), 1, 61 + i) - .5) * sqrt(1 - p[1] * p[1])), p[2] * k]; });
    m.add(place(pad, put(...at, 0, turn, (roll() - .5) * .25, r)), { how: 'round', out: p => plus(times(unit(less(p, at)), .6), times(unit(less(p, crown)), .6)), keep: .3 });
  });
  // The pods, well under the pads so they hang against the sky.
  const pods = [9, 7, 10][kind]!;
  for (let i = 0; i < pods; i++) {
    const { at, r } = pads[i % pads.length]!, a = roll() * 2 * PI, far = .25 + .5 * roll(), string = .45 + 1.1 * roll(), size = .85 + .4 * roll();
    const top: V3 = [at[0] + r[0] * far * cos(a), at[1] - r[1] * .25, at[2] + r[2] * far * sin(a)], low = plus(top, [0, -string, 0]);
    m.add(tube([top, low], [.014, .014], 3, HUSK, u => [mix(.6, 1, u), 0, 0, .3]));
    m.add(lathe([[0, 0], [.07, -.07], [.13, -.26], [0, -.42]].map(([x, y]) => [x! * size, y! * size] as const), 5, u => u < .3 ? HUSK : POD, u => [1, .5, u < .3 ? .15 : 1, .3], p => plus(p, low)));
  }
  return m.finish();
}

// Basalt: a stand of six-sided columns, a boulder, and a low step of columns worn down.
const stone = (row: number) => (u: number, v: number, p: V3) => {
  const speck = hash(round(p[0] * 3), round(p[1] * 3) * 17 + round(p[2] * 3), row), up = smooth(.55, .1, u);
  return between(dim(between(BASALT_DARK, BASALT, .3 + .7 * speck), .85 + .3 * up), speck > .8 ? OCHRE_LICHEN : LICHEN, up * (speck > .55 ? .4 : .1));
};
// A column from under the ground to `high`, its top cut at a slant.
function column(m: Maker, row: number, at: V3, r: number, high: number, sides: number, lean: V3 = [0, 0, 0], taper = .9, paint = stone(row)) {
  const roll = dice(row), slant = [(roll() - .5) * .5, (roll() - .5) * .5], turn = roll() * PI;
  const ring = (u: number) => Array.from({ length: sides }, (_, j): V3 => {
    const a = turn + 2 * PI * (j + (hash(j, row, 5) - .5) * .35) / sides, k = r * (1 - (1 - taper) * u) * (.86 + .28 * hash(j, row, 6));
    const x = k * cos(a), z = k * sin(a);
    return [at[0] + x + lean[0] * u, at[1] + mix(-.4, high + slant[0]! * x + slant[1]! * z, u), at[2] + z + lean[2] * u];
  });
  const rings = [ring(0), ring(1)];
  m.add(skin((u, v) => rings[round(u)]![round(v * sides) % sides]!, 1, sides, (u, v, p) => paint(1 - u * .6, v, p), STONE), { how: 'flat' });
  m.add(lid(rings[1]!, between(paint(0, 0, rings[1]![0]!), LICHEN, .25), STONE), { how: 'flat', from: at });
}
function rock(kind: number): Model {
  const m = model(), roll = dice(71 + kind);
  if (kind === 0) for (let i = 0; i < 5; i++) {
    const a = i * 2.4 + roll(), far = i ? .42 + .25 * roll() : 0;
    column(m, 80 + i, [far * cos(a), 0, far * sin(a)], .36 + .16 * roll(), i ? .45 + 1.1 * roll() : 1.75, 6, [.12, 0, .06], .96);
  } else if (kind === 1) {
    m.add(place(lump(77, 1, [1.05, .78, .88], .2, (u, v, p) => stone(78)(u, v, p), STONE), put(0, .28, 0, .1, .4, .08)), { how: 'flat' });
  } else {
    for (let i = 0; i < 5; i++) { const a = .3 + (i - 1) * PI / 3; column(m, 90 + i, i ? [.74 * cos(a), 0, .74 * sin(a)] : [0, 0, 0], .43, [.62, .34, .8, .22, .46][i]! + .1 * roll(), 6, [0, 0, 0], 1); }
  }
  return m.finish();
}

// A fern: narrow fronds out of one foot, the inner ones upright and the outer ones arching low, all hanging at the tip.
function fern(kind: number): Model {
  const m = model(), roll = dice(101 + kind), fronds = [7, 6, 7][kind]!;
  for (let i = 0; i < fronds; i++) {
    const low = i % 2, long = [.6, .5, .72][kind]! * (low ? 1.1 : .8) * (.85 + .3 * roll()), high = [.6, .66, .42][kind]! * (low ? .55 : 1) * (.85 + .15 * roll()), rise = 2.8 * high / long;
    const { part, look } = tongue({ root: [0, .02, 0], turn: i * 2 * PI / fronds + roll() * .5, long, wide: .1 + .16 * long, rise, droop: rise * .7, sweep: (roll() - .5) * .7, fold: .3, tilt: 1.3 },
      (q, edge) => dim(between(dim(FERN, .55), between(FERN, FERN_TIP, .7 * smooth(.5, 1, q)), smooth(0, .45, q)), edge ? .88 : 1.04),
      q => [q ** 1.2, mix(.4, .85, q), 0, .5]);
    m.add(part, look);
  }
  return m.finish();
}

// A tuft of grass: a few bent blades, lit as the ground under them is.
function grass(): Model {
  const m = model(), roll = dice(120), part: Part = { p: [], c: [], t: [], f: [] }, outs: V3[] = [];
  for (let i = 0; i < 7; i++) {
    const a = i * 2.4 + roll(), high = i === 0 ? .72 : .3 + .3 * roll(), out = .1 + .25 * roll() * high, d: V3 = [cos(a), 0, sin(a)], s: V3 = [-d[2] * .04, 0, d[0] * .04];
    const foot = times(d, .06 * roll()), mid = plus(foot, [d[0] * out * .4, high * .58, d[2] * out * .4]), tip = plus(foot, [d[0] * out, high, d[2] * out]), n = part.p.length;
    part.p.push(less(foot, s), plus(foot, s), less(mid, times(s, .7)), plus(mid, times(s, .7)), tip);
    part.c.push(...[.62, .62, 1, 1, 0].map(k => k ? dim(GRASS, k) : between(GRASS, DRY, .55)));
    part.t.push(...[0, 0, .4, .4, 1].map((k): Trait => [k, .3 + .5 * k, 0, .4]));
    part.f.push([n, n + 1, n + 2], [n + 1, n + 3, n + 2], [n + 2, n + 3, n + 4]);
    for (let k = 0; k < 5; k++) outs.push([d[0] * .35, 1, d[2] * .35]);
  }
  m.add(part, { how: 'round', out: (_, i) => outs[i]! });
  return m.finish();
}

// The stones of the ring: a needle, one cleft in two at the top, and a slab with an eye for the low sun to look through.
function standing(kind: number): Model {
  const m = model();
  // Mossy at the foot, pale with lichen toward the top.
  const paint = (high: number) => (_: number, v: number, p: V3) => {
    const k = clamp(p[1] / high), speck = hash(round(p[0] * 2.5), round(p[1] * 2.5) * 17 + round(p[2] * 2.5), 150 + kind);
    return between(between(between(BASALT_DARK, BASALT, .35 + .65 * speck), MOSS, smooth(.3, 0, k) * .8), speck > .6 ? LICHEN : BASALT_PALE, smooth(.3, 1, k) * (.2 + .4 * speck));
  };
  // A pillar as rings from the ground up: each [how high, how wide, how deep, how far it leans].
  const pillar = (rings: (readonly [number, number, number, number, number])[], sides: number, high: number, row: number) => {
    const at = rings.map(([y, w, d, lx, lz], i) => Array.from({ length: sides }, (_, j): V3 => {
      const a = .4 + 2 * PI * (j + (hash(j, row, 7) - .5) * .4) / sides, k = .85 + .3 * hash(j * 5 + i, row, 8);
      return [lx + w * k * cos(a), y + (i === rings.length - 1 ? (hash(j, row, 9) - .5) * .5 : 0), lz + d * k * sin(a)];
    }));
    m.add(skin((u, v) => at[round(u * (rings.length - 1))]![round(v * sides) % sides]!, rings.length - 1, sides, paint(high), STONE), { how: 'flat' });
    m.add(lid(at[at.length - 1]!, paint(high)(0, 0, [0, high, 0]), STONE), { how: 'flat', from: [rings[0]![3], 0, rings[0]![4]] });
  };
  if (kind === 0) pillar([[-.6, .95, .62, 0, 0], [.9, .9, .58, .05, 0], [2.4, .74, .5, .2, .05], [3.9, .52, .4, .42, .12], [5.2, .2, .2, .62, .2]], 6, 5.2, 160);
  else if (kind === 1) {
    pillar([[-.6, 1.05, .6, 0, 0], [1.3, 1, .56, 0, .04], [2.5, .62, .46, -.42, .08], [3.8, .44, .36, -.7, .1], [4.9, .16, .2, -.95, .12]], 5, 4.9, 161);
    pillar([[-.6, .8, .5, .25, 0], [1.4, .7, .48, .3, 0], [2.6, .5, .4, .56, -.04], [3.5, .36, .3, .8, -.06], [4.1, .14, .16, .92, -.08]], 5, 4.9, 162);
  } else {
    // The slab's rim and the rim of its eye, corner for corner, and the same again behind.
    const n = 10, high = 4.5, eye: V3 = [.05, 3.2, 0];
    const rim = ([[-.95, -.6], [.95, -.6], [1.05, 1.2], [1.12, 2.6], [.98, 3.7], [.55, 4.4], [-.1, 4.5], [-.7, 4.15], [-1.05, 3.3], [-1.08, 1.6]] as const).map(([x, y], j): V3 => [x + (hash(j, 170, 1) - .5) * .16, y, 0]);
    const hole = Array.from({ length: n }, (_, j): V3 => { const a = -PI / 2 - .3 + 2 * PI * j / n, r = .58 + .08 * hash(j, 171, 1); return [eye[0] + r * cos(a), eye[1] + r * 1.12 * sin(a), 0]; });
    const thick = (p: V3, inner: boolean, j: number) => (inner ? .34 : .2) * (.8 + .4 * hash(j, 172, inner ? 1 : 2)) * mix(1.25, .8, clamp(p[1] / high));
    const lean = (p: V3, z: number): V3 => [p[0], p[1], z + .09 * p[1]];
    const loop = (ring: V3[], inner: boolean, side: number) => ring.map((p, j) => lean(p, side * thick(p, inner, j)));
    const band = (a: V3[], b: V3[]) => skin((u, v) => (u < .5 ? a : b)[round(v * n) % n]!, 1, n, paint(high), STONE);
    for (const side of [-1, 1]) m.add(band(loop(rim, false, side), loop(hole, true, side)), { how: 'flat', from: lean([0, 2, 0], -side * 3) });
    m.add(band(loop(rim, false, -1), loop(rim, false, 1)), { how: 'flat', from: lean([0, 2, 0], 0) });
    m.add(band(loop(hole, true, -1), loop(hole, true, 1)), { how: 'flat', from: lean([eye[0], eye[1], 0], 0) });
  }
  return m.finish();
}

const log = (u: number, v: number) => dim(WOOD, .82 + .3 * hash(round(v * 8), round(u * 3), 200));

// The fire's place: a ring of stones, ash, wood leaned together with its ends aglow, and a kettle on a crook over it.
function hearth(): Model {
  const m = model(), roll = dice(210);
  for (let i = 0; i < 8; i++) {
    const a = i * 2 * PI / 8 + (roll() - .5) * .25, r = .66 + .06 * roll();
    m.add(place(lump(211 + i, 0, [.2 + .06 * roll(), .15 + .05 * roll(), .16 + .04 * roll()], .22, (u, v, p) => dim(stone(220 + i)(u * .5 + .5, v, p), p[0] * cos(a) + p[2] * sin(a) < 0 ? .55 : 1), STONE),
      put(r * cos(a), .09, r * sin(a), 0, -a + PI / 2 + (roll() - .5), 0)), { how: 'flat' });
  }
  m.add(lathe([[0, .05], [.36, .04], [.62, .01]], 8, u => between(CHAR, ASH, u), [0, 0, 0, .1]), { from: [0, -1, 0] });
  // Four logs leaned into a cone, charred and glowing where they meet.
  for (let i = 0; i < 4; i++) {
    const a = .5 + i * 2 * PI / 4 + (roll() - .5) * .4, foot: V3 = [.44 * cos(a), .06, .44 * sin(a)], head: V3 = [-.07 * cos(a + 1), .5 + .08 * roll(), -.07 * sin(a + 1)];
    const burnt = (u: number, v: number) => u > .55 ? between(CHAR, EMBER, (hash(round(v * 5), i, 230) > .55 ? .55 : .08)) : between(log(u, v), CHAR, smooth(.2, .55, u));
    m.add(tube([foot, between(foot, head, .6), head, plus(head, times(unit(less(head, foot)), .01))], [.075, .07, .06, 1e-3], 5, burnt, u => [0, 0, u > .55 ? .55 : 0, .2]));
    m.add(lid(Array.from({ length: 5 }, (_, j): V3 => { const b = 2 * PI * j / 5, n = unit(less(head, foot)), s = unit(cross(n, [0, 1, 0])), t = cross(n, s); return plus(foot, plus(times(s, .075 * cos(b)), times(t, .075 * sin(b)))); }), WOOD_PALE, BARK), { how: 'flat', from: head });
  }
  for (let i = 0; i < 4; i++) {
    const a = roll() * 2 * PI, r = .1 + .2 * roll();
    m.add(ball([r * cos(a), .07, r * sin(a)], [.07, .045, .06], 2, 4, EMBER, [0, 0, 1, 0]), { how: 'flat' });
  }
  // The crook: a bent pole set in the ground, and the kettle on its chain.
  const hook: V3 = [.12, 1.32, .05];
  m.add(tube([[1.02, -.2, .3], [.98, .5, .28], [.86, 1.1, .22], [.56, 1.42, .14], hook, plus(hook, [-.1, -.06, 0])], [.045, .04, .035, .03, .026, .02], 4, (u, v) => dim(log(u, v), .8), BARK));
  m.add(tube([hook, plus(hook, [0, -.3, 0])], [.008, .008], 3, IRON, METAL));
  const hangs = hook[1] - .3;
  m.add(lathe([[0, .01], [.045, 0], [.11, -.02], [.15, -.1], [.14, -.19], [.08, -.25], [0, -.255]], 8, u => u < .35 ? dim(IRON, 1.5) : u > .7 ? CHAR : IRON, METAL, p => plus(p, [hook[0], hangs - .08, hook[2]])));
  m.add(tube(Array.from({ length: 5 }, (_, i): V3 => { const a = PI * i / 4; return [hook[0] + .12 * cos(a), hangs - .1 + .1 * sin(a), hook[2]]; }), [.008, .008, .008, .008, .008], 3, IRON, METAL));
  m.add(tube([[hook[0] + .12, hangs - .15, hook[2]], [hook[0] + .21, hangs - .1, hook[2]], [hook[0] + .25, hangs - .06, hook[2]]], [.03, .022, .014], 4, IRON, METAL));
  return m.finish();
}

// A log to sit on, a blanket over one end of it, and a stump beside it with somebody's mug.
function seat(): Model {
  const m = model(), long = 2.3, r = .27, mid = r - .04;
  // Around the log from its front: flat on top, where one sits.
  const around = (a: number, k: number): V3 => [0, mid + r * k * min(sin(a), .82), -r * k * cos(a)];
  const bent = (u: number) => .12 * sin(u * 3);
  const bark = (u: number, v: number, p: V3) => between(dim(log(u, v), .85), MOSS, p[1] > mid + r * .6 && u > .62 ? .5 : 0);
  m.add(skin((u, v) => { const [, y, z] = around(2 * PI * v, 1 - .12 * u); return [(u - .5) * long, y, z + bent(u)]; }, 3, 8, bark, BARK));
  for (const end of [0, 1]) {
    const k = 1 - .12 * end, x = (end - .5) * long;
    m.add(skin((u, v) => { const [, y, z] = around(2 * PI * v, k * [1, .78, .001][round(u * 2)]!); return [x + (end ? .015 : -.015) * min(1, u * 2), y, z + bent(end)]; }, 2, 8, u => u < .4 ? dim(WOOD, .8) : between(WOOD_PALE, WOOD, .25), BARK), { from: [0, mid, 0] });
  }
  m.add(tube([[.55, mid + r * .7, .2], [.64, mid + r * 1.5, .42]], [.055, .03], 4, (u, v) => dim(log(u, v), .8), BARK));
  // The blanket, striped, over the log and down in front and behind.
  const stripes = [MADDER, FELT_CREAM, MADDER, OCHRE, MADDER, MADDER, FELT_CREAM, MADDER];
  m.add(skin((u, v) => {
    const a = mix(-.75, .75, u) * PI, hangs = max(0, abs(a) - PI / 2), x = -.82 + .52 * v + .03 * sin(u * 11), z = bent((x + long / 2) / long);
    return [x, hangs ? mid - hangs * (a < 0 ? .36 : .22) : mid + r * 1.08 * min(cos(a), .84), z + r * 1.08 * (hangs ? Math.sign(a) : sin(a)) * (1 + hangs * .12)];
  }, 8, 2, u => dim(stripes[min(7, Math.floor(u * 7.99))]!, .95), [.1, .15, 0, .1], false), { how: 'round', out: p => [0, p[1] - mid + .1, p[2]], keep: .5 });
  // The stump and the mug.
  const at: V3 = [1.75, 0, -.45];
  m.add(lathe([[.3, -.15], [.24, .12], [.22, .4], [.2, .42], [0, .42]], 7, (u, v) => u > .7 ? between(WOOD_PALE, WOOD, .2 + .5 * (round(u * 4) % 2)) : dim(log(u, v), .8), BARK, (p, _, v) => plus([p[0] * (1 + .12 * sin(v * 17)), p[1], p[2]], at)));
  const mug: V3 = [at[0] + .03, .42, at[2] - .02];
  m.add(lathe([[.045, 0], [.05, .1], [.04, .1], [.036, .03], [0, .03]], 6, u => u > .5 ? WOOD_DARK : WOOD_PALE, BARK, p => plus(p, mug)));
  m.add(tube([plus(mug, [.048, .08, 0]), plus(mug, [.085, .07, 0]), plus(mug, [.085, .035, 0]), plus(mug, [.048, .025, 0])], [.01, .01, .01, .01], 3, WOOD_PALE, BARK));
  return m.finish();
}

// The shelter: hoops of bent wood, each smaller than the one before, hides woven over them, open to the front.
function shelter(): Model {
  const m = model(), roll = dice(240), wide = 2, high = 2.25, deep = 2.7, front = -.5;
  // On its shell: `a` from the ground on the left over the top to the right, `b` from the mouth to the back.
  const on = (a: number, b: number, off = 0): V3 => {
    const c = cos(b * PI / 2), s = sin(b * PI / 2), up = sin(a * PI) ** .8;
    return [-(wide * mix(c, 1, .12) + off) * cos(a * PI), (high * c ** .8 + off) * up - (1 - up) * .05, front + deep * s - .35 * up * (1 - b) + off * s];
  };
  const hides = [HIDE, HIDE_PALE, HIDE_DARK, HIDE, HIDE_PALE];
  const hide = (u: number, v: number) => dim(hides[(Math.floor(u * 5 - 1e-6) * 2 + Math.floor(v * 8 - 1e-6) * 3) % 5]!, .9 + .2 * hash(Math.floor(u * 5 - 1e-6), Math.floor(v * 8 - 1e-6), 241));
  // Each patch of hide by itself, so every one keeps its colour: outside, and darker within.
  for (let i = 0; i < 5; i++) for (let j = 0; j < 8; j++) {
    const patch = (off: number) => skin((u, v) => on((j + v) / 8, (i + u) / 5, off), 1, 1, hide((i + .5) / 5, (j + .5) / 8), [.04, .35, 0, .3], false);
    m.add(patch(0), { how: 'flat', from: [0, .5, 1] });
    const inside = patch(-.03);
    inside.c = inside.c.map(c => dim(c, .5));
    inside.f = inside.f.map(([a, b, c]) => [a, c, b]);
    m.add(inside, { how: 'flat', from: [0, 30, 60] });
  }
  // The hoops, the first one stout, and three poles from the mouth to the ground behind.
  const pole = (u: number, v: number) => dim(log(u, v), .7);
  for (const [b, r, sides, n] of [[0, .05, 5, 9], [.33, .032, 3, 7], [.6, .03, 3, 6], [.82, .026, 3, 5]] as const)
    m.add(tube(Array.from({ length: n + 1 }, (_, i) => { const p = on(i / n, b, r * .6); return i % n ? p : plus(p, [0, -.25, 0]); }), Array.from({ length: n + 1 }, () => r), sides, pole, BARK));
  for (const a of [.27, .5, .73]) m.add(tube(Array.from({ length: 6 }, (_, i) => on(a, i / 5 * 1.02 - .04, .05)), [.03, .03, .03, .03, .028, .024], 3, pole, BARK));
  // A bed of furs and a rolled blanket inside.
  m.add(lathe([[0, .06], [.8, .05], [1.05, .01]], 7, (_, v) => dim(FUR, .85 + .3 * hash(round(v * 7), 0, 242)), [0, 0, 0, .1], (p, _, v) => [p[0] * 1.3 * (1 + .15 * sin(v * 25)), p[1], p[2] * .8 + .55]), { from: [0, -1, 0] });
  m.add(tube([[-.95, .16, .95], [-.3, .17, 1.1], [.3, .16, 1.12]], [.13, .14, .13], 6, (u, v) => round(u * 2) % 2 ? MADDER : dim(FELT_CREAM, .85 + .15 * (round(v * 6) % 2)), CLOTH));
  for (const [x, z, turn] of [[-.95, .95, -.23], [.3, 1.12, -.03]] as const) m.add(place(lathe([[0, .02], [.13, 0], [0, -.02]], 6, dim(FELT_CREAM, .7), CLOTH), put(x, .16, z, 0, turn, PI / 2)));
  // Over the mouth: ribbons for the wind, and a pod that glows.
  for (let i = 0; i < 3; i++) {
    const a = .42 + .08 * i, top = on(a, 0, .05), long = .45 + .3 * roll(), ribbon: Part = { p: [], c: [], t: [], f: [[0, 1, 2], [1, 3, 2], [2, 3, 4], [3, 5, 4]] };
    for (let k = 0; k < 3; k++) for (const side of [-1, 1]) {
      ribbon.p.push(plus(top, [side * .035, -long * k / 2, -.04 - .03 * k]));
      ribbon.c.push([MADDER, OCHRE, FELT_CREAM][i]!);
      ribbon.t.push([k * .5, .5, 0, .1]);
    }
    m.add(ribbon, { how: 'round', out: () => [0, .3, -1] });
  }
  const hung = plus(on(.58, 0, 0), [0, -.05, -.03]);
  m.add(tube([hung, plus(hung, [0, -.4, 0])], [.012, .012], 3, HUSK, u => [.5 * u, 0, 0, .3]));
  m.add(lathe([[0, 0], [.07, -.07], [.13, -.26], [0, -.42]], 5, u => u < .3 ? HUSK : POD, u => [.5, .5, u < .3 ? .15 : 1, .3], p => plus(p, plus(hung, [0, -.4, 0]))));
  return m.finish();
}

// The wayfarer, the feet at 0: where the parts hang together. `HAND` is where the lamp's handle goes, from the left
// arm's joint in that arm's own mirrored metres.
const HIP = .5, NECK: V3 = [0, 1.13, 0], ARM: V3 = [.27, .97, 0], LEG: V3 = [.105, .48, 0];
export const HAND: readonly [number, number, number] = [.035, -.465, -.03];
// The view lays each wayfarer's own colour over body and arms (gloamlight.ts, `own`), so those are greys: a dark coat,
// a pale mantle. Head, legs and lamp keep the colours they have here.
const COAT = ink(0x56575d), MANTLE = ink(0xdbd4c4), SCARF = ink(0xece5d3), SCARF_DARK = ink(0xa5a196), MITT = ink(0xcdc5b2), SACK = ink(0x6b5e51), ROLL = ink(0xbab3a4), STRAP = ink(0x3a342f);

function folk(): Folk {
  // The body: a coat to the knee, a mantle over the shoulders, a scarf, and the pack with its bedroll.
  const body = model(), wave = (v: number, n: number, far: number) => far * sin(2 * PI * v * n + 1);
  // Seen from above the front is at v = .75, the back at .25.
  const back = (v: number) => .5 + .5 * sin(2 * PI * v);
  body.add(lathe([[0, 1.14], [.1, 1.12], [.2, 1.02], [.235, .8], [.262, .52], [.31, .29], [.3, .27], [.2, .3], [0, .3]], 12,
    u => u > .7 ? dim(COAT, .4) : dim(COAT, mix(1, .8, smooth(.3, .62, u))), u => [u > .5 && u < .8 ? .15 : 0, 0, 0, .15],
    (p, u, v) => [p[0] * .92 * (1 + (u > .55 ? wave(v, 3, .03) : 0)), p[1] - HIP + (u > .55 && u < .8 ? wave(v, 2, .012) - .03 * back(v) : 0), p[2] * .86 * (1 + (u > .55 ? wave(v, 3, .03) : 0))]));
  body.add(lathe([[0, 1.15], [.1, 1.145], [.22, 1.09], [.32, .98], [.37, .8], [.36, .78], [.25, .84]], 14,
    u => u > .9 ? dim(MANTLE, .45) : dim(MANTLE, mix(1.02, .84, smooth(.3, .7, u))), u => [u > .55 ? .15 : 0, .08, 0, .15],
    (p, u, v) => { const hem = smooth(.3, .7, u), k = 1 + hem * wave(v, 4, .035); return [p[0] * 1.1 * k, p[1] - HIP + hem * (wave(v, 3, .015) - .07 * back(v)), p[2] * .9 * k + .02 * hem]; }));
  // The scarf, wound thick, one end down the front.
  body.add(lathe([[.09, 1.13], [.16, 1.14], [.175, 1.19], [.14, 1.24], [.09, 1.23]], 9, (u, v) => round(v * 9 + u * 2) % 2 ? SCARF : SCARF_DARK, CLOTH, (p, _, v) => [p[0], p[1] - HIP + .02 * sin(2 * PI * v), p[2] * .95 - .01]));
  body.add(tube([[.11, 1.17 - HIP, -.13], [.16, 1.09 - HIP, -.24], [.185, 1 - HIP, -.3], [.2, .92 - HIP, -.335], [.2, .915 - HIP, -.335]], [.07, .08, .085, .095, .001], 4, u => round(u * 4) % 2 ? SCARF_DARK : SCARF, u => [.3 * u, .1, 0, .15], .62));
  // The pack: a sack, the bedroll strapped across its top, a tin cup on its side.
  body.add(ball([0, .86 - HIP, .36], [.19, .2, .13], 4, 7, (_, __, p) => dim(SACK, p[2] > .4 ? 1 : .7), CLOTH));
  body.add(tube([[-.25, 1.07 - HIP, .37], [-.1, 1.075 - HIP, .38], [.1, 1.075 - HIP, .38], [.25, 1.07 - HIP, .37]], [.082, .09, .09, .082], 7, (u, v) => abs(u - .5) > .15 && abs(u - .5) < .4 ? STRAP : dim(ROLL, .8 + .2 * (round(v * 7) % 2)), CLOTH));
  for (const side of [-1, 1]) body.add(place(lathe([[0, .012], [.082, 0], [0, -.012]], 7, SCARF, CLOTH), put(side * .25, 1.07 - HIP, .37, 0, 0, PI / 2)));
  body.add(lathe([[.04, 0], [.045, -.08], [0, -.08]], 6, BRASS, METAL, p => plus(p, [.2, .82 - HIP, .4])), { from: [.2, .78 - HIP, .4] });
  // Three wooden toggles down the coat.
  for (let i = 0; i < 3; i++) body.add(place(box(.07, .022, .022, SCARF, BARK), put(.012, .7 - .12 * i - HIP, -.222 - .012 * i, 0, 0, .25)), { how: 'flat' });

  // The head: a round face with a round nose under a wide soft hat, its brim down at the back and its crown slumped.
  const head = model(), by = NECK[1];
  head.add(ball([0, 1.265 - by, 0], [.17, .16, .165], 5, 10, (u, v, p) => between(SKIN, NOSE, p[2] < -.1 && abs(p[0]) > .06 && u > .5 && u < .75 ? .45 : 0), [0, .1, 0, .2]));
  head.add(ball([0, 1.235 - by, -.17], [.048, .044, .046], 3, 6, NOSE, [0, .15, 0, .25]));
  for (const side of [-1, 1]) head.add(ball([side * .068, 1.285 - by, -.148], [.023, .03, .012], 3, 6, EYE, [0, 0, 0, .9]));
  const droop = (v: number) => .5 + .5 * sin(2 * PI * v);
  const slump = (y: number): V3 => { const k = smooth(1.36, 1.62, y); return [.045 * k, 0, .075 * k * k]; };
  head.add(lathe([[.17, 1.345], [.176, 1.4], [.165, 1.46], [.125, 1.53], [.07, 1.585], [0, 1.6]], 12,
    (u, v) => u < .12 ? OCHRE : dim(HAT, mix(.95, 1.1, u) * (.94 + .12 * hash(round(v * 12), round(u * 5), 260))), [0, 0, 0, .2],
    (p, u, v) => plus([p[0] * (1 + .05 * sin(2 * PI * v * 2 + 2) * u), p[1] - by - .014 * sin(2 * PI * v * 3) * smooth(.5, 1, u), p[2] * 1.04], slump(p[1]))));
  head.add(lathe([[.168, 1.352], [.29, 1.335], [.415, 1.285], [.405, 1.268], [.28, 1.312], [.155, 1.325]], 14,
    u => u > .5 ? dim(HAT, .45) : dim(HAT, mix(1, .88, u * 2)), u => [u > .2 && u < .8 ? .08 : 0, 0, 0, .2],
    (p, u, v) => { const edge = sin(PI * u) ** .7, far = 1 + edge * (.14 * droop(v) - .1 * (1 - droop(v))); return [p[0] * far, p[1] - by + edge * (.022 * sin(2 * PI * v * 3 + .5) - .06 * droop(v) + .035 * (1 - droop(v)) ** 2), p[2] * far]; }));
  // A sprig from a lantern tree in the band.
  for (let i = 0; i < 2; i++) {
    const { part, look } = tongue({ root: [.165, 1.37 - by, -.03 + .04 * i], turn: -.25 + .5 * i, long: .17 + .03 * i, wide: .12, rise: 1.3 - .5 * i, droop: .5, fold: .2, tilt: .4 }, q => between(COPPER_DEEP, COPPER_LIGHT, q), q => [.3 * q, .7, 0, .4]);
    head.add(part, look);
  }

  // An arm: a wide sleeve, thin where it hides under the mantle, and a mitten, a little out from the body.
  const arm = model(), cuff: V3 = [HAND[0] - .005, -.35, HAND[2] + .01];
  arm.add(tube([[0, .03, 0], [0, 0, 0], [.015, -.16, -.008], cuff, plus(cuff, [0, .03, 0])], [.03, .05, .074, .09, .05], 7, u => u > .9 ? dim(COAT, .4) : dim(COAT, u > .7 ? .95 : 1.1), CLOTH));
  arm.add(ball([HAND[0], -.43, HAND[2]], [.056, .075, .058], 4, 6, MITT, CLOTH));
  arm.add(ball([HAND[0] - .03, -.415, HAND[2] - .052], [.026, .04, .028], 3, 5, MITT, CLOTH));

  // A leg: short, in a thick trouser and a soft boot with a round toe.
  const leg = model();
  leg.add(tube([[0, .02, 0], [0, -.24, 0], [0, -.27, 0], [0, -.3, 0], [0, -.42, .005], [0, -.48, .01]], [.088, .08, .1, .094, .086, .08], 7,
    u => u < .5 ? dim(FELT_DARK, .8) : u < .62 ? between(BOOT, FELT_CREAM, .5) : BOOT, u => [0, 0, 0, u < .5 ? .15 : .4]));
  leg.add(ball([0, -.43, -.07], [.082, .05, .12], 4, 7, BOOT, [0, 0, 0, .4], p => [p[0], max(p[1], -1), p[2]]));
  leg.add(lid(Array.from({ length: 7 }, (_, j): V3 => { const a = 2 * PI * j / 7; return [.08 * cos(a), -.48, .01 + .08 * sin(a)]; }), dim(BOOT, .5), BARK), { how: 'flat', from: [0, 0, 0] });

  // The lamp: a pod from a lantern tree in a cage of brass, on a ring.
  const lamp = model();
  lamp.add(tube(Array.from({ length: 9 }, (_, i): V3 => { const a = PI / 2 + 2 * PI * i / 8; return [.034 * cos(a), -.034 + .034 * sin(a), 0]; }).slice(0, 8).concat([[0, 0, 0]]), Array.from({ length: 9 }, () => .007), 3, BRASS, METAL));
  lamp.add(lathe([[0, -.062], [.02, -.07], [.05, -.1], [.082, -.118], [.07, -.124], [0, -.12]], 8, u => dim(BRASS, u > .7 ? .5 : .9), METAL));
  for (let i = 0; i < 4; i++) {
    const a = PI / 4 + i * PI / 2;
    lamp.add(tube(([[.074, -.118], [.092, -.19], [.08, -.26], [.052, -.305]] as const).map(([r, y]): V3 => [r * cos(a), y, r * sin(a)]), [.007, .007, .007, .007], 3, BRASS, METAL));
  }
  lamp.add(lathe([[0, -.3], [.058, -.302], [.05, -.325], [0, -.33]], 8, dim(BRASS, .8), METAL));
  lamp.add(lathe([[0, -.128], [.036, -.15], [.064, -.215], [.05, -.275], [0, -.3]], 8, u => u < .2 ? HUSK : POD, u => [0, .5, u < .2 ? .2 : 1, .3]));

  return { body: body.finish(), head: head.finish(), arm: arm.finish(), leg: leg.finish(), lamp: lamp.finish(), joints: { hip: HIP, neck: [...NECK], arm: [...ARM], leg: [...LEG] } };
}

export function growModels(): Models {
  const three = <M>(make: (kind: number) => M) => [0, 1, 2].map(make);
  return { spires: three(spire), lanterns: three(lantern), rocks: three(rock), ferns: three(fern), grass: grass(), stones: three(standing), hearth: hearth(), seat: seat(), shelter: shelter(), folk: folk() };
}
