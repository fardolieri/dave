// GLOAM's models of what lies and stands (gloamtypes.ts): rock, fallen wood, the stones of the ring, the camp and the
// wayfarer, grown in code as plain geometry, and the skins they wear, painted in code. A corner's colour only tints its
// skin. Normals are soft over a form and hard over its real edges; cloth, hides and straw are single sheets, to be drawn
// from both sides with the normal they have.
import * as T from 'three';
import { hash, mix, smooth } from '../core/gloam';
import { LEG } from '../core/gloamgait';
import { blend, dot as spot, grain, grains, ink as pot, steps, type Ink } from './gloamskins';
import { SKIN, SKINS, type Folk, type Model, type Models, type Painter, type Sheet, type Skin } from './gloamtypes';

const { cos, sin, PI, min, max, sqrt, round, abs } = Math;
export type V3 = readonly [x: number, y: number, z: number];
/** How far it sways, how much light comes through, how much it glows at night, how much rain makes it shine. */
export type Trait = readonly [sway: number, through: number, glow: number, shine: number];
// One for the whole part, or by where on it: `u` along and `v` around, both 0 to 1, and the place itself.
type Paint = V3 | ((u: number, v: number, p: V3) => V3);
type Feel = Trait | ((u: number, v: number, p: V3) => Trait);
export type V2 = readonly [u: number, v: number];
// `uv`, where a part has it, is in metres over its own surface: around and along. `girth` is how far around it is closed.
export type Part = { p: V3[]; c: V3[]; t: Trait[]; f: [number, number, number][]; uv?: V2[]; girth?: number };

export const plus = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const less = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const times = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const unit = (a: V3): V3 => { const l = sqrt(dot(a, a)); return l > 1e-9 ? times(a, 1 / l) : [0, 1, 0]; };
export const between = (a: V3, b: V3, k: number): V3 => [mix(a[0], b[0], k), mix(a[1], b[1], k), mix(a[2], b[2], k)];
export const clamp = (v: number, a = 0, b = 1) => min(b, max(a, v));

// Tints are written as on a screen and kept linear: they lie over a skin, and white leaves it as painted.
const linear = (v: number) => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
export const ink = (hex: number): V3 => [linear((hex >> 16 & 255) / 255), linear((hex >> 8 & 255) / 255), linear((hex & 255) / 255)];
export const dim = (c: V3, k: number): V3 => times(c, k);
export const WHITE: V3 = [1, 1, 1];
export const BARK: Trait = [0, 0, 0, .4], STONE: Trait = [0, 0, 0, .9], CLOTH: Trait = [0, 0, 0, .15], METAL: Trait = [0, 0, 0, .8];

// The same numbers every time: the `n`th of a row.
export const dice = (row: number) => { let n = 0; return () => hash(n++, row, 9001); };

export function put(x: number, y: number, z: number, pitch = 0, yaw = 0, roll = 0, size: number | V3 = 1) {
  const s = typeof size === 'number' ? new T.Vector3(size, size, size) : new T.Vector3(...size);
  return new T.Matrix4().compose(new T.Vector3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(pitch, yaw, roll, 'YXZ')), s);
}
export function place(part: Part, m: T.Matrix4): Part {
  const v = new T.Vector3();
  part.p = part.p.map(p => { v.set(...p).applyMatrix4(m); return [v.x, v.y, v.z]; });
  return part;
}

// A sheet over a grid: `rows` along `u` and `cols` along `v`, closed around `v` unless told otherwise. Where it closes
// it has its first column twice, so a skin can go around it.
export function skin(at: (u: number, v: number) => V3, rows: number, cols: number, paint: Paint, feel: Feel, around = true): Part {
  const part: Part = { p: [], c: [], t: [], f: [], uv: [] }, w = cols + 1;
  for (let i = 0; i <= rows; i++) for (let j = 0; j < w; j++) {
    const u = i / rows, v = around && j === cols ? 0 : j / cols, p = at(u, v);
    part.p.push(p);
    part.c.push(typeof paint === 'function' ? paint(u, v, p) : paint);
    part.t.push(typeof feel === 'function' ? feel(u, v, p) : feel);
  }
  for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
    const a = i * w + j, b = a + 1, c = a + w, d = c + 1;
    part.f.push([a, b, c], [b, d, c]);
  }
  // How far along each row is, and how far around the widest of them.
  const far = (a: V3, b: V3) => sqrt(dot(less(a, b), less(a, b)));
  let along = 0, girth = 0;
  for (let i = 0; i <= rows; i++) {
    let step = 0, round = 0;
    for (let j = 0; j < w; j++) { if (i) step += far(part.p[i * w + j]!, part.p[(i - 1) * w + j]!) / w; if (j) round += far(part.p[i * w + j]!, part.p[i * w + j - 1]!); }
    along += step;
    girth = max(girth, round);
    for (let j = 0; j < w; j++) part.uv!.push([j / cols, along]);
  }
  part.uv = part.uv!.map(([u, v]) => [u * girth, v]);
  if (around) part.girth = girth;
  return part;
}
// Turned around the y axis: the outline as [how far out, how high], and `warp` to push it out of true.
export function lathe(outline: (readonly [number, number])[], cols: number, paint: Paint, feel: Feel, warp?: (p: V3, u: number, v: number) => V3): Part {
  const rows = outline.length - 1;
  return skin((u, v) => {
    const [r, y] = outline[round(u * rows)]!, a = 2 * PI * v, p: V3 = [r * cos(a), y, r * sin(a)];
    return warp ? warp(p, u, v) : p;
  }, rows, cols, paint, feel);
}
// A ball of `rows` by `cols`, `u` from its top to its bottom.
export function ball(at: V3, r: V3 | number, rows: number, cols: number, paint: Paint, feel: Feel, warp?: (p: V3, u: number, v: number) => V3): Part {
  const [rx, ry, rz] = typeof r === 'number' ? [r, r, r] : r;
  return skin((u, v) => {
    const a = PI * u, b = 2 * PI * v, p: V3 = [sin(a) * cos(b), cos(a), sin(a) * sin(b)], q = warp ? warp(p, u, v) : p;
    return [at[0] + rx * q[0], at[1] + ry * q[1], at[2] + rz * q[2]];
  }, rows, cols, paint, feel);
}
// A limb along a path, as thick at each of its points as `wide` says. `oval` flattens it, turning as it goes by `twist`.
export function tube(path: V3[], wide: number[] | ((u: number) => number), sides: number, paint: Paint, feel: Feel, oval = 0, twist = 0): Part {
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
export function lid(ring: V3[], paint: V3, feel: Trait): Part {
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
export function box(w: number, h: number, d: number, paint: Paint, feel: Feel): Part {
  return skin((u, v) => { const a = 2 * PI * (v + .125), k = sqrt(.5); return [w * k * cos(a) * (u > 0 && u < 1 ? 1 : 1e-4), h * (.5 - (u < .5 ? 0 : 1)), d * k * sin(a) * (u > 0 && u < 1 ? 1 : 1e-4)]; }, 3, 4, paint, feel);
}

export type Look = {
  /** `flat`: every facet shows. `smooth`: round. `round`: the normals are `out`'s, bent toward the smooth ones by `keep`. */
  how?: 'flat' | 'smooth' | 'round';
  out?: (p: V3, i: number) => V3;
  keep?: number;
  /** For a sheet that is not closed: a place it looks away from. */
  from?: V3;
  /** With `smooth`: two faces that meet at more than this angle keep a hard edge between them. */
  crease?: number;
  /** The skin it wears, and how many metres of the thing one whole skin covers. */
  skin?: Skin;
  size?: number;
  /**
   * How the skin lies on it. Nothing: by the part's own `uv`. `box`: flat on every face from the side it looks to most.
   * `round`: wound around the part, and flat from above where it looks up. `raw`: `uv` is the place on the skin itself.
   */
  wrap?: 'box' | 'round' | 'raw';
  /** The skin's v goes around the part and its u along. */
  turned?: boolean;
  /** The part's whole `uv` laid into this piece of the skin: u, v of one corner and of the other. */
  fit?: readonly [number, number, number, number];
  shift?: V2;
  /** Faces that look up more than this wear moss, and the rock under them greens toward it; none where `bare` says so. */
  moss?: number;
  bare?: (mid: V3) => boolean;
  /** Its faces look the way their corners are counted, each for itself: for flat pieces gathered from many places. */
  wound?: boolean;
  /** Laid over the part's own colour: by where a corner is, which way it looks, whether its face wears moss, and whether moss and bare faces meet in it. */
  tint?: (p: V3, n: V3, moss: boolean, edge: boolean) => V3;
};
/** Metres to a whole skin: texels of 2.5 cm on what a hand could hold, of 3.5 cm on rock, which is drawn up to twice its size. */
export const FINE = SKIN * .025, COARSE = SKIN * .035;
const skinAt = (name: Skin) => SKINS.indexOf(name);

export function model() {
  const pos: number[] = [], nor: number[] = [], rgb: number[] = [], trait: number[] = [], tile: number[] = [], index: number[] = [], seen = new Map<string, number>();
  const key = (p: V3) => `${round(p[0] * 1e4)},${round(p[1] * 1e4)},${round(p[2] * 1e4)}`;
  function corner(p: V3, n: V3, c: V3, t: Trait, uv: V2, layer: number) {
    const k = `${key(p)}|${key(n)}|${key(c)}|${t.map(v => round(v * 1e3)).join()}|${round(uv[0] * 1e4)},${round(uv[1] * 1e4)},${layer}`;
    let i = seen.get(k);
    if (i === undefined) { seen.set(k, i = pos.length / 3); pos.push(...p); nor.push(...n); rgb.push(...c); trait.push(...t); tile.push(uv[0], uv[1], layer); }
    return i;
  }
  function add(part: Part, look: Look = {}) {
    const { how = 'smooth', out, keep = 0, from, crease, size = FINE, wrap, turned, fit, shift = [0, 0], moss, tint } = look;
    const faces = part.f.map(f => {
      const [a, b, c] = [part.p[f[0]]!, part.p[f[1]]!, part.p[f[2]]!];
      return { f, n: cross(less(b, a), less(c, a)), mid: times(plus(plus(a, b), c), 1 / 3) };
    }).filter(face => dot(face.n, face.n) > 1e-14);
    // Which way is out: a closed part's faces say so together, wherever they are counted from.
    const middle = from ?? times(part.p.reduce(plus, [0, 0, 0]), 1 / part.p.length);
    const turnedOver = !look.wound && faces.reduce((sum, face) => sum + dot(face.n, less(face.mid, middle)), 0) < 0;
    for (const face of faces) if (turnedOver) { face.f = [face.f[0], face.f[2], face.f[1]]; face.n = times(face.n, -1); }
    // The skin: where each corner of a face is on it.
    const wide = part.uv ? part.uv.reduce((m, uv) => [max(m[0], uv[0]), max(m[1], uv[1])] as const, [1e-6, 1e-6] as const) : [1, 1] as const;
    const reach = sqrt(part.p.reduce((sum, p) => sum + (p[0] - middle[0]) ** 2 + (p[2] - middle[2]) ** 2, 0) / part.p.length) * 2 * PI / size, laps = max(1, round(reach));
    const mossy = (n: V3, mid: V3) => moss !== undefined && unit(n)[1] > moss && !look.bare?.(mid);
    const lies = (i: number, n: V3, green: boolean, first?: V2): V2 => {
      const p = part.p[i]!, m = unit(n);
      let uv: V2 = [0, 0];
      if (wrap === 'raw') uv = part.uv![i]!;
      else if (wrap === 'box' || wrap === 'round' && (m[1] > .7 || green)) uv = abs(m[1]) >= abs(m[0]) && abs(m[1]) >= abs(m[2]) || wrap === 'round' ? [p[0] / size, p[2] / size] : abs(m[0]) > abs(m[2]) ? [p[2] / size, p[1] / size] : [p[0] / size, p[1] / size];
      else if (wrap === 'round') {
        let u = Math.atan2(p[2] - middle[2], p[0] - middle[0]) / (2 * PI) * laps;
        if (first) u += laps * round((first[0] - shift[0] - u) / laps);
        uv = [u, p[1] / size];
      } else if (part.uv) {
        const [a, b] = part.uv[i]!;
        // Around something thin the skin does not close: better a seam than texels drawn out to threads.
        uv = fit ? [mix(fit[0], fit[2], a / wide[0]), mix(fit[1], fit[3], b / wide[1])] : [part.girth && part.girth / size > .45 ? a / part.girth * max(1, round(part.girth / size)) : a / size, b / size];
        if (turned) uv = [uv[1], uv[0]];
      }
      return [uv[0] + shift[0], uv[1] + shift[1]];
    };
    const layer = (green: boolean) => skinAt(green ? 'moss' : look.skin ?? 'plain'), grown = new Set<string>(), bare = new Set<string>();
    if (moss !== undefined) for (const { f, n, mid } of faces) for (const i of f) (mossy(n, mid) ? grown : bare).add(key(part.p[i]!));
    const hue = (i: number, n: V3, green: boolean) => { const at = key(part.p[i]!), k = tint?.(part.p[i]!, n, green, grown.has(at) && bare.has(at)); return k ? [part.c[i]![0] * k[0], part.c[i]![1] * k[1], part.c[i]![2] * k[2]] as const : part.c[i]!; };
    if (how === 'flat') {
      for (const { f, n, mid } of faces) { const green = mossy(n, mid), first = lies(f[0], n, green); index.push(...f.map((i, k) => corner(part.p[i]!, unit(n), hue(i, unit(n), green), part.t[i]!, k ? lies(i, n, green, first) : first, layer(green)))); }
      return;
    }
    const sums = new Map<string, V3>(), meet = new Map<string, V3[]>();
    for (const { f, n } of faces) for (const i of f) {
      // A leaf's two sides, or a sheet folded over, are counted to the side its `out` looks to.
      const way = how === 'round' && out && dot(n, out(part.p[i]!, i)) < 0 ? -1 : 1, k = key(part.p[i]!);
      sums.set(k, plus(sums.get(k) ?? [0, 0, 0], times(n, way)));
      if (crease !== undefined) meet.set(k, [...meet.get(k) ?? [], n]);
    }
    for (const { f, n, mid } of faces) {
      const normals = f.map(i => {
        const k = key(part.p[i]!);
        const soft = crease === undefined ? unit(sums.get(k)!) : unit(meet.get(k)!.filter(o => dot(unit(o), unit(n)) > cos(crease)).reduce(plus, [0, 0, 0]));
        return how === 'round' && out ? unit(between(unit(out(part.p[i]!, i)), soft, keep)) : soft;
      });
      const back = how === 'round' && dot(n, plus(plus(normals[0]!, normals[1]!), normals[2]!)) < 0, green = mossy(n, mid), first = lies(f[0], n, green);
      const ids = f.map((i, k) => corner(part.p[i]!, normals[k]!, hue(i, normals[k]!, green), part.t[i]!, k ? lies(i, n, green, first) : first, layer(green)));
      index.push(ids[0]!, ids[back ? 2 : 1]!, ids[back ? 1 : 2]!);
    }
  }
  function finish(): Model {
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new T.Float32BufferAttribute(nor, 3));
    geo.setAttribute('color', new T.Float32BufferAttribute(rgb, 3));
    geo.setAttribute('tile', new T.Float32BufferAttribute(tile, 3));
    geo.setAttribute('trait', new T.Float32BufferAttribute(trait, 4));
    geo.setIndex(index);
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
    return geo;
  }
  return { add, finish };
}
export type Maker = ReturnType<typeof model>;

// The skins of what lies and stands. Each is a height first, lit in the picture from above and a little from the left, so
// every edge has a bright lip and a dark foot, and then set in a few pots that run from a cool dark to a warm light.
const N = SKIN, floor = Math.floor, mod = (n: number, m: number) => ((n % m) + m) % m;
type Field = Float32Array;
export const field = (at: (x: number, y: number) => number): Field => { const h = new Float32Array(N * N); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) h[y * N + x] = at(x, y); return h; };
export const high = (h: Field, x: number, y: number) => h[mod(round(y), N) * N + mod(round(x), N)]!;
export const dig = (h: Field, x: number, y: number, by: number) => { h[mod(round(y), N) * N + mod(round(x), N)]! += by; };
// The nearest of the points scattered `cells` to a side: how far it is, how far the next one, and which it is.
export function cell(x: number, y: number, cells: number, seed: number, cellsY = cells): [near: number, next: number, which: number] {
  const u = x / N * cells, v = y / N * cellsY;
  let d1 = 9, d2 = 9, id = 0;
  for (let i = floor(u) - 1; i <= floor(u) + 1; i++) for (let j = floor(v) - 1; j <= floor(v) + 1; j++) {
    const wi = mod(i, cells), wj = mod(j, cellsY), d = Math.hypot(u - i - hash(wi, wj, seed), v - j - hash(wi, wj, seed + 1));
    if (d < d1) { d2 = d1; d1 = d; id = wi * 131 + wj; } else if (d < d2) d2 = d;
  }
  return [d1, d2, id];
}
// Lines scratched into a field, or laid on it: `count` of them, each going `dx`, `dy` a texel and straying from it.
export function scratch(h: Field, seed: number, count: number, g: { long: readonly [number, number]; dx: number; dy: number; stray: number; by: number; within?: (x: number, y: number) => boolean }) {
  for (let n = 0; n < count; n++) {
    let x = hash(n, 0, seed) * N, y = hash(n, 1, seed) * N;
    const long = mix(g.long[0], g.long[1], hash(n, 2, seed)), by = g.by * (.6 + .8 * hash(n, 3, seed));
    for (let i = 0; i < long; i++) {
      if (!g.within || g.within(x, y)) dig(h, x, y, by * max(0, sin(PI * (i + .5) / long)) ** .5);
      x += g.dx + (hash(n, i + 4, seed + 1) - .5) * g.stray * abs(g.dy);
      y += g.dy + (hash(n, i + 4, seed + 2) - .5) * g.stray * abs(g.dx);
    }
  }
}
// A field set in pots. `lip` is how strongly its edges catch the light, `rough` how much one texel differs from the next.
export function lay(px: Float32Array, h: Field, pots: readonly Ink[], g: { lip?: number; rough?: number; seed?: number; alpha?: (x: number, y: number) => boolean } = {}) {
  const { lip = 1, rough = .06, seed = 1 } = g;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const here = high(h, x, y), t = here + lip * (here - high(h, x, y + 1) + .6 * (here - high(h, x - 1, y))) + (hash(x, y, seed) - .5) * rough;
    spot(px, x, y, steps(pots, t), 1, !g.alpha || g.alpha(x, y) ? 1 : 0);
  }
}
// A round spot of lichen, pale at its rim.
export function rosette(px: Float32Array, cx: number, cy: number, r: number, rim: Ink, heart: Ink, seed: number) {
  for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) {
    const d = Math.hypot(x, y) + 1.2 * hash(round(cx) + x, round(cy) + y, seed);
    if (d < r && hash(x, y, seed + 1) > .22) spot(px, cx + x, cy + y, d > r - 1.6 ? rim : heart, .9 + .2 * hash(x, y, seed + 2));
  }
}

export const THING_SKINS: Partial<Record<Skin, Painter>> = {
  rock(px) {
    // Broad light and dark first; then strokes across it as of a wide brush, a few big flats, each a shade of its own
    // with a lit lip, short cracks, lichen. No beds run through it: around a boulder they would be stripes.
    const pots = [pot(0x3d4046), pot(0x4b4e52), pot(0x5d5e5f), pot(0x706f6b), pot(0x84817a), pot(0x98938a), pot(0xaaa496)];
    const h = field((x, y) => {
      const [, , id] = cell(x, y, 3, 301, 4);
      return .06 + .5 * grains(x, y, 3, 303, 3) + .24 * grain(x + y, x - y, 2, 302, 9) + .14 * hash(id, 1, 304);
    });
    scratch(h, 306, 5, { long: [10, 26], dx: .3, dy: -1, stray: 1.6, by: -.22 });
    scratch(h, 305, 3, { long: [10, 22], dx: 1, dy: .25, stray: 1.4, by: -.2 });
    lay(px, h, pots, { lip: .8, seed: 307 });
    for (let n = 0; n < 7; n++) rosette(px, hash(n, 0, 308) * N, hash(n, 1, 308) * N, 2 + floor(hash(n, 2, 308) * 3), pot(0xa3a78c), n % 3 ? pot(0x8b917a) : pot(0xa48f4c), 309 + n);
  },
  moss(px) {
    // Cushions big and small, each lit on its upper side, deep and cool between them, with a pale sprig here and there.
    const pots = [pot(0x182d24), pot(0x234229), pot(0x30572e), pot(0x426b32), pot(0x5b8137), pot(0x7c9542)];
    const h = field((x, y) => { const [a] = cell(x, y, 13, 311), [b] = cell(x, y, 5, 312); return .14 + .36 * grains(x, y, 4, 313, 3) + .2 * max(0, 1 - a * a * 2) + .22 * max(0, 1 - b * 1.3); });
    lay(px, h, pots, { lip: .9, rough: .12, seed: 314 });
    for (let n = 0; n < 50; n++) spot(px, hash(n, 0, 315) * N, hash(n, 1, 315) * N, n % 4 ? pot(0x93a04c) : pot(0xb2b566));
  },
  stone(px) {
    // Old dark stone that has stood in the rain: broad stains, runnels down it, a crack or two, lichen in pale rings.
    const pots = [pot(0x282a33), pot(0x363944), pot(0x484b54), pot(0x5d6065), pot(0x767775), pot(0x908f85)];
    const h = field((x, y) => .16 + .6 * grains(x, y, 3, 321, 3) + .14 * grain(x, y, 3, 322, 12));
    scratch(h, 323, 22, { long: [14, 40], dx: 0, dy: -1, stray: .7, by: .1 });
    scratch(h, 324, 7, { long: [10, 30], dx: .25, dy: -1, stray: 1.3, by: -.3 });
    lay(px, h, pots, { lip: 1, rough: .035, seed: 326 });
    for (let n = 0; n < 9; n++) rosette(px, hash(n, 0, 327) * N, hash(n, 1, 327) * N, 3 + floor(hash(n, 2, 327) * 5), n % 4 ? pot(0xa7ab90) : pot(0x9c8f62), n % 4 ? pot(0x7f8672) : pot(0x7d7350), 328 + n);
  },
  log(px) {
    // Bark: narrow ridges that wander up the trunk and part, broken across here and there, dark in the furrows between.
    const pots = [pot(0x221b1c), pot(0x342925), pot(0x493a30), pot(0x5f4d3d), pot(0x77634d), pot(0x907c64)];
    lay(px, field((x, y) => {
      const lane = x / N * 26 + .9 * grain(x, y, 3, 331, 4) + .6 * grain(x, y, 8, 332, 10), i = mod(floor(lane), 26), f = lane - floor(lane);
      const plate = y / N * (4 + floor(hash(i, 0, 333) * 5)) + hash(i, 1, 333) + .3 * grain(x, y, 6, 334, 3), g = plate - floor(plate);
      return .08 + .34 * sin(PI * f) ** .5 + .16 * hash(i, floor(plate), 335) + .34 * grains(x, y, 4, 336, 3) - (g < .05 ? .12 : 0);
    }), pots, { lip: .8, seed: 337 });
  },
  logEnd(px) {
    // A trunk sawn through: its rings, the dark heart, the checks from the heart outward, and bark all around.
    const pots = [pot(0x3a2920), pot(0x5a412d), pot(0x7b5d3e), pot(0x9a7a51), pot(0xb69666), pot(0xceb180)];
    const h = field((x, y) => {
      const dx = x - 63.5, dy = y - 63.5, a = Math.atan2(dy, dx), r = Math.hypot(dx, dy) * (1 + .06 * sin(a * 3 + 1) + .03 * sin(a * 7)), ring = r / 4.7 + .3 * grain(x, y, 5, 341);
      return r > 57 ? .05 + .12 * hash(x, y, 342) : .42 + .26 * smooth(2, 44, r) - (ring - floor(ring) < .3 ? .2 : 0) + .1 * grains(x, y, 5, 343, 2) - (r > 54 ? .2 : 0);
    });
    for (let n = 0; n < 6; n++) { const a = n * 1.1 + hash(n, 0, 344) * .6, long = 16 + hash(n, 1, 344) * 38; for (let r = 3; r < long; r++) dig(h, 63.5 + r * cos(a + .003 * r), 63.5 + r * sin(a + .003 * r), -.4); }
    lay(px, h, pots, { lip: .5, seed: 345 });
  },
  plank(px) {
    // Eight boards side by side, the grain running up them: each its own tone, a bright edge, a dark gap, a knot or two.
    const pots = [pot(0x281e20), pot(0x412f28), pot(0x5b4330), pot(0x76593b), pot(0x917149), pot(0xab8a5b)];
    const h = field((x, y) => { const b = floor(x / 16); return (x % 16 === 15 ? -.5 : .2) + .3 * hash(b, 0, 351) + .2 * grain(x, y, 64, 352, 3) + .16 * grains(x + 37 * b, y, 4, 353, 2); });
    for (let n = 0; n < 6; n++) {
      const cx = 16 * floor(hash(n, 0, 354) * 8) + 4 + floor(hash(n, 1, 354) * 7), cy = floor(hash(n, 2, 354) * N);
      for (let y = -5; y <= 5; y++) for (let x = -3; x <= 3; x++) { const d = Math.hypot(x / 2.4, y / 3.8); if (d < 1.4 && mod(cx + x, 16) < 15) dig(h, cx + x, cy + y, d < .75 ? -.3 : .1); }
    }
    lay(px, h, pots, { lip: .9, seed: 355 });
  },
  beam(px) {
    // A pole hewn with a blade: long flats up it, the grain in them, and the checks of drying.
    const pots = [pot(0x241c1e), pot(0x392d29), pot(0x503f33), pot(0x695440), pot(0x846c51), pot(0x9e8664)];
    const h = field((x, y) => { const [, , id] = cell(x, y, 6, 361, 2); return .2 + .2 * hash(id, 0, 362) + .3 * grain(x, y, 40, 363, 2) + .18 * grains(x, y, 3, 364, 2); });
    scratch(h, 365, 12, { long: [20, 60], dx: 0, dy: 1, stray: .5, by: -.32 });
    lay(px, h, pots, { lip: .8, seed: 366 });
  },
  thatch(px) {
    // Courses of straw, each hanging over the one below with its ragged ends bright and the shade under them; the
    // lowest ends, at the foot of the skin, are cut out.
    const pots = [pot(0x1e1a1a), pot(0x332b26), pot(0x4b4031), pot(0x68593d), pot(0x88754a), pot(0xa9955d)];
    const hang = (x: number, k: number) => 2 + 8 * hash(floor((x + 2 * k) / 3), k, 371) + 4 * hash(x, k, 372), foot = (x: number, k: number) => 16 + 28 * k - hang(mod(x, N), mod(k, 4));
    lay(px, field((x, y) => {
      const k = floor((y - 16) / 28) + 1, over = foot(x, k), under = y >= over ? y - over : -1, k2 = under >= 0 ? k : k - 1;
      return .2 + .32 * hash(x, mod(k2, 4), 373) + .2 * grain(x, y, 64, 374, 5) + .12 * grains(x, y, 4, 375) + (under >= 0 ? .2 * smooth(3, 0, under) : -.34 * smooth(5, 0, over - y));
    }), pots, { lip: .5, rough: .1, seed: 376, alpha: (x, y) => y >= foot(x, 0) - 3 });
  },
  hide(px) {
    // Four skins sewn together: each darker down its back and toward its edges, with the thong over every seam.
    const pots = [pot(0x3d2b24), pot(0x5a412f), pot(0x785a3f), pot(0x947451), pot(0xaf9067), pot(0xc7ac82)];
    const h = field((x, y) => {
      const qx = x % 64, qy = y % 64, id = floor(x / 64) + 2 * floor(y / 64), edge = min(qx, 63 - qx, qy, 63 - qy);
      return .3 + .2 * hash(id, 0, 381) + .34 * grains(x + 50 * id, y, 4, 382) - .2 * smooth(6, 0, edge) - .1 * smooth(5, 0, abs(qx - 32 + 6 * (grain(x, y, 4, 383) - .5))) - (edge < 1 ? .3 : 0);
    });
    scratch(h, 384, 34, { long: [4, 14], dx: 1, dy: .3, stray: 1.2, by: .1 });
    lay(px, h, pots, { lip: .7, seed: 385 });
    const thong = pot(0xdccdaa);
    for (let i = 1; i < N; i += 4) for (const seam of [63, 127]) for (let k = -1; k <= 2; k++) { spot(px, seam + k, i + (k > 0 ? 1 : 0), thong, k === -1 || k === 2 ? .7 : 1); spot(px, i + (k > 0 ? 1 : 0), seam + k, thong, k === -1 || k === 2 ? .7 : 1); }
  },
  fur(px) {
    // A pelt, its hair lying downward in locks, pale at the tips; at the foot of the skin it hangs out ragged.
    const pots = [pot(0x231c1c), pot(0x392e29), pot(0x534439), pot(0x6f5f4d), pot(0x8e7d65), pot(0xafa083)];
    lay(px, field((x, y) => {
      const lock = mod(y + 16 * hash(floor(x / 2), 0, 391), 16);
      return .16 + .4 * grain(x, y, 42, 392, 6) + .26 * grains(x, y, 3, 393) + (lock < 3 ? .2 - .06 * lock : lock > 13 ? -.2 : 0);
    }), pots, { lip: .5, rough: .1, seed: 394, alpha: (x, y) => y >= 12 - (2 + 10 * hash(floor(x / 2), 1, 395)) * (.6 + .4 * hash(x, 2, 395)) });
  },
  felt(px) {
    // Thick undyed wool, pressed: soft clouds, a nap of short hairs every way. Pale, so a tint dyes it.
    const pots = [pot(0x6c675f), pot(0x847e74), pot(0x9a9488), pot(0xb0a99b), pot(0xc4bdad), pot(0xd7d1c1)];
    const h = field((x, y) => .22 + .5 * grains(x, y, 5, 401, 4) + .12 * grain(x, y, 32, 402));
    for (const [n, dx, dy] of [[0, 1, .4], [1, .3, 1], [2, 1, -.7]] as const) scratch(h, 403 + n, 60, { long: [2, 6], dx, dy, stray: .6, by: n === 1 ? -.14 : .14 });
    lay(px, h, pots, { lip: .5, rough: .07, seed: 406 });
  },
  cloth(px) {
    // Heavy cloth as it hangs, nearly white, since whoever wears it gives it a colour. Folds run down it and a seam up the
    // back; near its lower edge a band of trim between two lines, then the hem with its stitches, then the cloth worn to
    // threads and cut out.
    const pots = [pot(0x86858c), pot(0x9f9da0), pot(0xb6b3b0), pot(0xcac7c0), pot(0xddd9d0), pot(0xeeebe2)];
    const frayed = (x: number) => max(4 * hash(floor(x / 2), 0, 411) * hash(x, 1, 411), grain(x, 0, 14, 412, 1) > .68 ? 3 + 7 * (grain(x, 0, 14, 412, 1) - .68) / .32 : 0);
    lay(px, field((x, y) => {
      const fold = sin(2 * PI * (x / N * 4 + .22 * sin(2 * PI * x / N) + .05 * sin(2 * PI * (y / N + x / N * 3)))), zig = 10 + abs(mod(x, 10) - 5);
      let t = .5 + .26 * fold + .12 * grains(x, y, 4, 413, 3) + ((x + y) % 2 ? .02 : -.02) - .16 * smooth(12, 0, y);
      if (y === 8 || y === 17) t -= .3;
      if (y > 8 && y < 17 && (y === zig || y === zig + 1)) t -= .28;
      if (y === 4 || y === 6 && x % 4 < 2) t -= .28;
      if (y > 20 && (x === 0 || x === 2 && y % 4 < 2)) t -= .3;
      return t;
    }), pots, { lip: .35, rough: .04, seed: 414, alpha: (x, y) => y >= frayed(x) * .8 });
  },
  leather(px) {
    // Oiled leather with its creases and scuffs; along the foot of the skin a strap, stitched down both edges.
    const pots = [pot(0x2a1e1b), pot(0x412e25), pot(0x5a4130), pot(0x75573c), pot(0x91704d), pot(0xac8b63)];
    const h = field((x, y) => .24 + .42 * grains(x, y, 5, 421, 4) + .1 * grain(x, y, 24, 422) + (y === 0 || y === 15 ? -.3 : y === 1 || y === 14 ? .1 : (y === 3 || y === 12) && x % 4 < 2 ? .34 : 0));
    scratch(h, 423, 40, { long: [4, 12], dx: 1, dy: .5, stray: 1.4, by: -.16, within: (_, y) => mod(y, N) > 16 });
    scratch(h, 424, 30, { long: [3, 9], dx: .4, dy: 1, stray: 1.4, by: .14, within: (_, y) => mod(y, N) > 16 });
    lay(px, h, pots, { lip: .6, seed: 425 });
  },
  straw(px) {
    // Stalks thrown every way, the pale ones on top of the dull ones, standing out ragged at the top of the skin.
    const pots = [pot(0x3a2f1a), pot(0x5c4c24), pot(0x857033), pot(0xaa9245), pot(0xcab35d), pot(0xe4d386)];
    const h = field((x, y) => .14 + .22 * grains(x, y, 5, 431) + .12 * grain(x, y, 50, 432, 4));
    for (const [n, dx, dy] of [[0, .25, 1], [1, -.35, 1], [2, 1, .3], [3, .08, 1], [4, -.12, 1]] as const) for (const side of [0, 1])
      scratch(h, 433 + n, n === 2 ? 30 : 90, { long: [12, 40], dx, dy, stray: .25, by: (.16 + .07 * n) * (side ? .6 : 1), within: (x, y) => { if (side) dig(h, x + 1, y, .1 + .04 * n); return !side; } });
    lay(px, h, pots, { lip: .45, rough: .08, seed: 438, alpha: (x, y) => y < 108 || high(h, x, y) > .5 && y < 108 + 20 * hash(floor(x / 2), 0, 439) });
  },
  metal(px) {
    // Beaten metal, pale, so a tint makes iron or brass of it: a rubbed shine, hammer marks, a band of rivets at the foot.
    const pots = [pot(0x45464b), pot(0x606166), pot(0x7d7d7f), pot(0x9b9996), pot(0xb8b4ab), pot(0xd4cec0)];
    lay(px, field((x, y) => {
      const [d1] = cell(x, y, 9, 441), rivet = Math.hypot(mod(x, 16) - 7.5, y - 4.5);
      return .3 + .34 * grains(x, y, 3, 442, 3) + .1 * min(1, d1 * 1.4) + .14 * grain(x, y, 4, 443, 36) + (y === 9 || y === 0 ? -.3 : y < 9 && rivet < 2.2 ? .3 : 0);
    }), pots, { lip: .7, rough: .04, seed: 444 });
  },
  face(px) {
    // Skin everywhere, and in one corner, 64 texels by 32, a head unrolled: the face in the middle, hair beside and behind.
    const skins = [pot(0x86574b), pot(0xa6715a), pot(0xbe8868), pot(0xd19e7a), pot(0xe0b48e)], hair = [pot(0x1d181b), pot(0x30272a), pot(0x463935), pot(0x5f4f47)];
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) spot(px, x, y, steps(skins, .42 + .34 * grains(x, y, 6, 451)));
    for (let y = 0; y < 32; y++) for (let x = 0; x < 64; x++) {
      const side = min(abs(x - 47.5), 64 - abs(x - 47.5)), right = mod(x - 47.5, 64) < 32, haired = side > 11.5 + (y < 6 ? 6 : 0) - (y > 17 ? 1.5 : 0) || y >= 23 - (side > 6 ? 1 : 0) - floor(2 * hash(x, 0, 452));
      if (haired) { spot(px, x, y, steps(hair, .2 + .5 * grain(x, y, 40, 453, 3) + .25 * grains(x, y, 4, 454) + (y > 22 ? .1 : 0))); continue; }
      // Light on the brow, the cheeks and the chin; cool under the brow, beside the nose and under the lip.
      let t = .62 - .22 * smooth(6, 11.5, side) - (y < 3 ? .2 : 0) + .1 * smooth(3, 0, abs(y - 11)) * smooth(7, 4, side) + (y > 19 ? .06 : 0);
      if (y === 18 && side < 6.5) t -= .14;
      if (y < 17 && y > 10 && side < 2) t += side < 1 && right ? .14 : -.1;
      if (y === 10 && side < 2.6) t -= .2;
      if (y === 5 && side < 2.5) t -= .12;
      let c: Ink = steps(skins, t);
      if (y > 7 && y < 13 && side > 3.5 && side < 8) c = blend(c, pot(0xcf7f68), .3);
      if (y > 9 && y < 13 && side < 2) c = blend(c, pot(0xc9806a), .35);
      if (y === 7 && side < 3.2) c = pot(0x7a3f38);
      if (y === 6 && side < 2.2) c = pot(0xc27a6a);
      if ((y === 16 || y === 17) && side > 2 && side < 5.2) c = side > 3 && side < 4.6 ? pot(0x1a1413) : pot(0xdcd3c6);
      if (y === 15 && side > 2 && side < 5) c = blend(c, pot(0x7a4a40), .45);
      if (y === 19 && side > 1.6 && side < 6) c = hair[2]!;
      spot(px, x, y, c, .97 + .06 * hash(x, y, 455));
    }
  },
  rope(px) {
    // Three strands laid around each other.
    const pots = [pot(0x48392a), pot(0x69563a), pot(0x8a764d), pot(0xa99463), pot(0xc4b07d)];
    lay(px, field((x, y) => .12 + .62 * sin(PI * mod(x + 2 * y, 16) / 16) ** .7 + .2 * hash(x - floor(y / 2), floor(y / 3), 461)), pots, { lip: .5, seed: 462 });
  },
  ash(px) {
    // What a fire leaves: pale ash in flakes, and the black coals in it.
    const pots = [pot(0x161313), pot(0x292625), pot(0x433e3c), pot(0x625c58), pot(0x867f79), pot(0xa8a196)];
    lay(px, field((x, y) => { const [d1, , id] = cell(x, y, 14, 471); return hash(id, 0, 472) > .8 ? .04 + .2 * max(0, 1 - d1 * 2) : .4 + .4 * grains(x, y, 4, 473) + .12 * hash(id, 1, 474); }), pots, { lip: .8, rough: .08, seed: 475 });
  },
};

// Rock. A block of it is what is left of a box when a few more flats have taken its corners, with every edge bevelled
// `soft` metres wide, so it has big planes and the light rolls over where two of them meet. No face underneath.
export function block(row: number, half: V3, cuts: number, soft: number, lean = .22, taper = 0): Part {
  const roll = dice(row), flats: Flat[] = [], reach = (n: V3) => abs(n[0]) * half[0] + abs(n[1]) * half[1] + abs(n[2]) * half[2];
  for (let axis = 0; axis < 3; axis++) for (const sign of [1, -1]) {
    const n = [0, 0, 0].map((_, k) => k === axis ? sign : (roll() - .5) * (axis === 1 ? .1 : lean) + (k === 1 ? taper : 0)) as unknown as V3;
    flats.push([unit(n), half[axis]! / sqrt(dot(n, n))]);
  }
  // The weather takes upper corners sooner than lower ones.
  for (let i = 0; i < cuts; i++) { const n = unit([(roll() < .5 ? -1 : 1) * (.35 + roll()), roll() * 1.5 - .4, (roll() < .5 ? -1 : 1) * (.35 + roll())]); flats.push([n, reach(n) * mix(.66, .86, roll())]); }
  return hewn(flats, soft);
}
// A boulder: what wind and frost leave of a block, which is no box any more. `faces` flats look every way but down, each
// as far out as a ball squeezed into the box would reach there, or deeper, so it is round as a whole and no two of its
// sides are alike. `square` is how much of the box it keeps: a bed of a crag keeps some, a stone in a meadow none, and a
// slab nearly all of it, its top level and its sides upright. Its edges are not bevelled: with so many sides the
// normals round it (`crease`), at half a block's triangles.
export function boulder(row: number, half: V3, faces: number, square = 0): Part {
  const roll = dice(row), flats: Flat[] = [];
  const reach = (n: V3) => mix(sqrt((n[0] * half[0]) ** 2 + (n[1] * half[1]) ** 2 + (n[2] * half[2]) ** 2), abs(n[0]) * half[0] + abs(n[1]) * half[1] + abs(n[2]) * half[2], square);
  // The box it fits in comes first, as a block's does: the fourth flat is the one underneath.
  for (let axis = 0; axis < 3; axis++) for (const sign of [1, -1]) {
    const n = unit([0, 0, 0].map((_, k) => k === axis ? sign : (roll() - .5) * (axis === 1 ? (sign < 0 ? .1 : mix(.12, .06, square)) : mix(.5, .2, square))) as unknown as V3);
    flats.push([n, half[axis]! * abs(n[axis]!)]);
  }
  for (let i = 0; i < faces; i++) {
    // None of them looks far up, and those that lean up only take the corners of the top: the box's own top stays, a
    // flat one could stand on. Two that went deep met under it, and the boulder ended in a ridge, like a tent.
    const y = .6 - (i + .5) / faces, r = sqrt(max(0, 1 - y * y)), a = i * 2.39996 + roll() * .8;
    const n = unit([r * cos(a) + (roll() - .5) * .35, y + (roll() - .5) * .3, r * sin(a) + (roll() - .5) * .35]);
    // Most of the others only just touch it; a few go deep, and leave it a broad side. A slab's take its corners and no more.
    flats.push([n, reach(n) * (1.03 - (n[1] > .25 ? .1 : mix(.36, .2, square)) * roll() ** 2)]);
  }
  return hewn(flats, 0);
}
type Flat = [looks: V3, out: number];
// What lies inside all of `flats`, every edge bevelled `soft` metres wide, and no face on the fourth of them.
function hewn(flats: Flat[], soft: number): Part {
  // Its corners: where three flats meet inside all the others.
  const corners: { p: V3; on: number[] }[] = [];
  for (let i = 0; i < flats.length; i++) for (let j = i + 1; j < flats.length; j++) for (let k = j + 1; k < flats.length; k++) {
    const [a, b, c] = [flats[i]!, flats[j]!, flats[k]!], det = dot(a[0], cross(b[0], c[0]));
    if (abs(det) < 1e-6) continue;
    const p = times(plus(plus(times(cross(b[0], c[0]), a[1]), times(cross(c[0], a[0]), b[1])), times(cross(a[0], b[0]), c[1])), 1 / det);
    if (flats.some(([n, far]) => dot(n, p) > far + 1e-6)) continue;
    const same = corners.find(o => dot(less(o.p, p), less(o.p, p)) < 1e-8);
    if (same) { for (const f of [i, j, k]) if (!same.on.includes(f)) same.on.push(f); } else corners.push({ p, on: [i, j, k] });
  }
  // Around each flat its corners in order, each drawn in toward the flat's middle by the bevel.
  const part: Part = { p: [], c: [], t: [], f: [] }, at = new Map<string, number>(), rings: number[][] = [];
  const pin = (flat: number, corner: number, mid: V3) => {
    const p = corners[corner]!.p, to = less(mid, p), far = sqrt(dot(to, to));
    at.set(`${flat},${corner}`, part.p.length);
    part.p.push(plus(p, times(to, min(.42, soft / far)))); part.c.push(WHITE); part.t.push(STONE);
  };
  const face = (ids: number[]) => { for (let i = 1; i < ids.length - 1; i++) { const f: [number, number, number] = [ids[0]!, ids[i]!, ids[i + 1]!], [a, b, c] = f.map(k => part.p[k]!) as [V3, V3, V3]; part.f.push(dot(cross(less(b, a), less(c, a)), a) < 0 ? [f[0], f[2], f[1]] : f); } };
  const around = (mid: V3, axis: V3, ids: number[], where: (i: number) => V3) => {
    const u = unit(cross(axis, abs(axis[1]) < .9 ? [0, 1, 0] : [1, 0, 0])), v = cross(axis, u);
    return ids.map(i => ({ i, a: Math.atan2(dot(less(where(i), mid), v), dot(less(where(i), mid), u)) })).sort((x, y) => x.a - y.a).map(o => o.i);
  };
  const mids = flats.map((_, f) => { const mine = corners.filter(o => o.on.includes(f)); return times(mine.reduce((sum, o) => plus(sum, o.p), [0, 0, 0] as V3), 1 / max(1, mine.length)); });
  flats.forEach(([n], f) => {
    const mine = corners.map((_, i) => i).filter(i => corners[i]!.on.includes(f));
    rings.push(mine.length < 3 ? [] : around(mids[f]!, n, mine, i => corners[i]!.p));
    for (const i of rings[f]!) pin(f, i, mids[f]!);
  });
  flats.forEach((_, f) => {
    const ring = rings[f]!;
    if (f !== 3) face(ring.map(i => at.get(`${f},${i}`)!));
    // The bevel along every edge it shares with a later flat.
    ring.forEach((i, k) => {
      const j = ring[(k + 1) % ring.length]!, other = corners[i]!.on.find(g => g > f && rings[g]!.length && corners[j]!.on.includes(g));
      if (other !== undefined) face([at.get(`${f},${i}`)!, at.get(`${f},${j}`)!, at.get(`${other},${j}`)!, at.get(`${other},${i}`)!]);
    });
  });
  corners.forEach((o, i) => { const on = o.on.filter(f => rings[f]!.length); if (on.length > 2) face(around(o.p, unit(o.p), on, f => mids[f]!).map(f => at.get(`${f},${i}`)!)); });
  return part;
}
// How rock looks: its skin flat on every plane, moss where it lies flat enough, the moss dull where it ends and the
// rock under it stained green, and darker toward `foot`, where it stands in the ground.
export const rocky = (grown: number, foot = 0, skin: Skin = 'rock', size = COARSE, patches = 0): Look => ({
  how: 'smooth', crease: 1.1, skin, size, wrap: 'box', moss: grown, bare: mid => hash(round(mid[0] * .8), round(mid[1] * 2) * 7 + round(mid[2] * .8), 529) < patches,
  tint: (p, n, moss, edge) => moss ? (edge ? [.56, .6, .44] : WHITE) : dim(edge ? [.56, .74, .46] : WHITE, mix(.68, 1, smooth(foot, foot + .9, p[1])) * (n[1] < -.2 ? .8 : 1)),
});
// One boulder of a heap: where its middle is, half its width, height and depth, how it is tipped, and how many more
// sides it has than the eight a small stone does with. Its top is small, so the sides that lean up wear moss too.
type Lump = { row: number; at: V3; half: V3; tip?: V3; cuts?: number; /** A bed that broke off square: its top is flat, its sides stand. */ slab?: boolean };
function heap(m: Maker, lumps: Lump[], look: Look, dip: V3 = [0, 0, 0], square = 0) {
  for (const { row, at, half, tip = [0, 0, 0], cuts = 3, slab } of lumps) m.add(place(boulder(row, half, 8 + cuts, slab ? .85 : square), put(...at, tip[0] + dip[0], tip[1] + dip[1], tip[2] + dip[2])), { ...look, crease: 1.5, moss: .52 });
}

// Three rocks: a boulder with a smaller one against it, one that frost has split, and a low slab one can stand on.
function rock(kind: number): Model {
  const m = model();
  heap(m, ([
    [{ row: 500, at: [0, .5, 0], half: [1.1, 1.15, .9], tip: [.1, .3, -.1], cuts: 7 }, { row: 501, at: [1.05, .14, -.55], half: [.6, .5, .5], tip: [-.3, 1, .25], cuts: 4 }, { row: 502, at: [-.95, 0, .7], half: [.38, .28, .34], tip: [.2, 2, .1], cuts: 3 }],
    [{ row: 510, at: [-.5, .3, 0], half: [.6, .85, 1], tip: [.05, .2, .14], cuts: 5 }, { row: 511, at: [.6, .2, .05], half: [.52, .68, .88], tip: [-.06, .16, -.2], cuts: 5 }],
    [{ slab: true, row: 520, at: [0, .08, 0], half: [1.4, .4, 1.05], tip: [.04, .1, .06], cuts: 5 }, { slab: true, row: 521, at: [.3, .5, .2], half: [.9, .26, .7], tip: [.1, .9, .02], cuts: 4 }, { row: 522, at: [-1.2, 0, -.8], half: [.45, .26, .4], tip: [-.2, .4, .3], cuts: 3 }],
  ] as Lump[][])[kind]!, rocky(.7, -.1));
  return m.finish();
}

// A crag: rock breaking out of a slope that rises toward +z. Its beds lie on one another with the same dip, the lowest
// going down to -3 at the front, so it stands in the ground however steep the hill is, and each one set back from the
// one under it, toward where the hill takes them in.
function crag(kind: number): Model {
  const m = model();
  if (kind === 0) heap(m, [
    // Broad and layered: a long lowest bed in two blocks, two more beds over it, a cap, and a block that fell out.
    { row: 530, at: [-1.95, -1.35, -.6], half: [1.75, 1.75, 2], cuts: 4 },
    { row: 531, at: [1.7, -1.5, -.4], half: [1.9, 1.75, 1.9], tip: [0, .12, 0], cuts: 4 },
    { slab: true, row: 532, at: [-1.1, 1.2, .5], half: [2.3, .85, 1.5], tip: [0, -.08, 0], cuts: 4 },
    { row: 533, at: [2.2, 1, .75], half: [1.2, .8, 1.3], tip: [0, .2, 0], cuts: 3 },
    { slab: true, row: 534, at: [.3, 2.75, 1.25], half: [2, .8, 1.2], tip: [0, .1, 0], cuts: 4 },
    { row: 535, at: [-.6, 3.9, 1.7], half: [1, .5, .8], tip: [.05, .5, -.05], cuts: 3 },
    { row: 536, at: [3, -2.3, -2.7], half: [.8, .55, .7], tip: [-.2, .7, .1], cuts: 3 },
  ], rocky(.7, -2.6, 'rock', COARSE, .35), [.03, 0, .07], .3);
  else if (kind === 1) heap(m, [
    // Tall and split: two towers leaning apart over a cleft, a stone caught in it, a flake standing off one side, and
    // what came down lying at their foot.
    { row: 540, at: [-1.85, -.4, .25], half: [1.2, 2.65, 1.45], tip: [0, .25, .06], cuts: 4 },
    { row: 541, at: [-2.2, 3.4, .55], half: [.95, 1.6, 1.1], tip: [0, .8, .1], cuts: 5 },
    { row: 542, at: [-2.45, 5.1, .75], half: [.6, .45, .7], tip: [.1, .3, .2], cuts: 2 },
    { slab: true, row: 543, at: [1.5, -.9, .35], half: [1.45, 2.15, 1.5], tip: [0, -.25, -.05], cuts: 4 },
    { row: 544, at: [1.8, 2.3, .65], half: [1.1, 1.4, 1.15], tip: [0, .45, -.1], cuts: 5 },
    { row: 545, at: [-.25, 2, .4], half: [.55, .45, .6], tip: [.3, .5, .5], cuts: 4 },
    { slab: true, row: 546, at: [3.15, -.5, -.4], half: [.42, 1.8, .95], tip: [0, .25, -.22], cuts: 3 },
    { row: 547, at: [-1.3, -1.9, -1.75], half: [1.1, .8, .75], tip: [-.2, .5, .1], cuts: 3 },
    { row: 548, at: [.9, -2.2, -2], half: [.75, .55, .6], tip: [-.16, -.4, -.1], cuts: 2 },
  ], rocky(.7, -2.6, 'rock', COARSE, .35), [.02, 0, -.03], .3);
  else heap(m, [
    // Low and long: two hard beds stand out as shelves over softer rock that has weathered back under them.
    { row: 550, at: [0, -1.7, .3], half: [3.6, 1.5, 1.6], cuts: 3 },
    { row: 551, at: [-1.9, .25, -.5], half: [1.95, .52, 1.9], tip: [0, .08, 0], cuts: 3 },
    { row: 552, at: [1.85, .1, -.35], half: [1.8, .5, 1.75], tip: [0, -.1, -.03], cuts: 3 },
    { slab: true, row: 553, at: [.2, .95, .75], half: [2.9, .5, 1.1], cuts: 2 },
    { slab: true, row: 554, at: [-.55, 1.78, .3], half: [2.8, .46, 1.6], tip: [0, -.06, 0], cuts: 4 },
    { row: 555, at: [2.85, 1.45, .55], half: [.95, .4, 1.2], tip: [0, .3, -.22], cuts: 3 },
    { row: 556, at: [-1.2, 2.5, 1.35], half: [1.4, .45, .8], tip: [0, .5, 0], cuts: 4 },
    { row: 557, at: [2.3, -2.1, -2.6], half: [1, .32, .7], tip: [-.18, .3, .1], cuts: 3 },
  ], rocky(.7, -2.6, 'rock', COARSE, .35), [.03, 0, -.05], .3);
  return m.finish();
}

// The plains' tall stones: beds of a harder rock that the land once tipped on edge, and that the wind has left standing
// when all around them went. Those of a group lean one way, over their thin side, the tallest farthest; a piece of one
// lies at their feet. Pale and bare: no moss holds on them. They are crags to all else (kinds 3 and 4, core's FINS).
/** How deep crags are set into the ground, at size 1. */
export const SUNK = 0.35;
export function fin(kind: number): Model {
  const m = model(), look: Look = { ...rocky(2, -.4, 'rock', COARSE), crease: 1.5, tint: (p, n) => dim([1.42, 1.32, 1.14], mix(.5, 1, smooth(-.3, 1.8, p[1])) * (n[1] < -.2 ? .8 : 1) * (.86 + .28 * hash(round(p[1] * 1.3), round(p[0] + p[2]), 571))) };
  // Each: its middle, half its width, height and thickness, how far it leans, and how it is turned.
  const blades: { row: number; at: V3; half: V3; lean: number; turn?: number; cuts?: number }[] = kind === 0 ? [
    { row: 560, at: [0, 3, 0], half: [1.45, 4.7, .5], lean: .3, cuts: 7 },
    { row: 561, at: [1.5, 1.7, -1.35], half: [1.05, 3.3, .42], lean: .27, turn: .12, cuts: 6 },
    { row: 562, at: [-1.35, .7, 1.5], half: [.8, 2, .36], lean: .36, turn: -.1, cuts: 5 },
    { row: 563, at: [-.6, 0, -2.5], half: [1.3, .32, .8], lean: .08, turn: .7, cuts: 3 },
  ] : [
    { row: 565, at: [0, 2.3, 0], half: [1.05, 3.9, .55], lean: .42, cuts: 7 },
    { row: 566, at: [.3, .3, -1.7], half: [.95, 1.5, .48], lean: .36, turn: -.15, cuts: 5 },
    { row: 567, at: [1.9, -.1, .9], half: [.7, .36, .95], lean: -.1, turn: .5, cuts: 3 },
  ];
  for (const { row, at, half, lean, turn = 0, cuts = 5 } of blades) m.add(place(boulder(row, half, 8 + cuts, .62), put(...at, lean, turn, 0)), look);
  return m.finish();
}

// Wood. The end of a trunk: its rings laid over the corners of `ring`, around `mid`.
export function sawn(ring: V3[], mid: V3, far = .43): Part {
  const n = ring.length, all = [...ring, mid];
  return { p: all, c: all.map(() => WHITE), t: all.map(() => BARK), uv: [...ring.map((_, j): V2 => [.5 + far * cos(2 * PI * j / n), .5 + far * sin(2 * PI * j / n)]), [.5, .5]], f: ring.map((_, j) => [n, j, (j + 1) % n] as [number, number, number]) };
}
export const END = (from: V3, tint: V3 = WHITE): Look => ({ how: 'flat', skin: 'logEnd', wrap: 'raw', from, tint: () => tint });
// A cushion of moss, and a shelf of fungus out of the side of a trunk, banded as it grew.
const cushion = (m: Maker, row: number, at: V3, r: V3) => m.add(ball(at, r, 3, 7, WHITE, [0, .1, 0, .3], (p, u, v) => times(p, 1 + .3 * (hash(round(v * 7) % 7, round(u * 3), row) - .5))), { skin: 'moss', wrap: 'box', size: FINE * 1.4, tint: p => dim([.8, .8, .7], mix(.4, 1, smooth(at[1] - r[1] * .4, at[1] + r[1] * .8, p[1]))) });
function shelf(m: Maker, at: V3, turn: number, r: number) {
  const part: Part = { p: [at], c: [WHITE], t: [[0, .2, 0, .5]], uv: [[.5, .5]], f: [[0, 1, 2], [0, 2, 3], [0, 3, 4]] };
  for (let i = 0; i < 4; i++) { const a = turn + (i - 1.5) * .75; part.p.push(plus(at, [r * cos(a), .035 - .025 * abs(i - 1.5), r * sin(a)])); part.c.push(WHITE); part.t.push([0, .2, 0, .5]); part.uv!.push([.5 + .3 * cos(i * .5), .5 + .3 * sin(i * .5)]); }
  m.add(part, { how: 'round', out: () => [cos(turn) * .3, 1, sin(turn) * .3], skin: 'felt', wrap: 'box', size: FINE * .5, tint: p => dim([1, .93, .78], mix(.75, 1.15, smooth(0, r, Math.hypot(p[0] - at[0], p[2] - at[2])))) });
}
// What fell in the wood: a trunk lying along x with its roots torn up at one end and the break at the other, a stump
// with its roots, and a broken one still standing, bare above where the bark has gone.
function fallen(kind: number): Model {
  const m = model(), roll = dice(600 + kind), grey: V3 = [.82, .82, .8];
  const bark = (green: (p: V3) => number = () => 0): Look => ({ skin: 'log', size: FINE, tint: (p, n) => between(WHITE, [.42, .72, .34], .9 * smooth(.25, .75, n[1]) * green(p)) });
  const patchy = (p: V3) => smooth(.3, .6, hash(round(p[0] * 1.6), round(p[2] * 1.6), 601 + kind));
  if (kind === 0) {
    // The trunk, a little bowed, thick at the roots (-x).
    const xs = [-2.95, -2.5, -1.3, 0, 1.3, 2.5, 3], wide = [.42, .34, .31, .28, .25, .21, .2];
    const axis = (x: number): V3 => [x, .25 + .05 * cos(x * .9) + .03 * x, .14 * sin(x * .8 + .5)];
    const splinter = [.3, -.05, .5, .05, .12, -.1, .65, 0], rings: V3[][] = [];
    m.add(skin((u, v) => {
      const i = round(u * 6), a = 2 * PI * v, j = round(v * 8) % 8, c = axis(xs[i]!), r = wide[i]! * (1 + .08 * sin(a * 3 + i));
      return (rings[i] ??= [])[j] = [c[0] + (i === 6 ? splinter[j]! : 0), c[1] + r * sin(a), c[2] + r * cos(a)];
    }, 6, 8, WHITE, BARK), bark(patchy));
    m.add(sawn(rings[6]!, axis(2.72)), END(axis(4), [.8, .76, .7]));
    // The roots, torn out of the ground with the soil still between them.
    const c = axis(-2.95);
    m.add(place(lump(614, 0, [.3, .66, .7], .2, WHITE, BARK), put(c[0] - .12, c[1] + .08, c[2], 0, 0, .1)), { skin: 'soil', wrap: 'box', size: FINE, tint: () => [.78, .7, .66] });
    for (let i = 0; i < 6; i++) {
      const a = i * 1.05 + .5 * roll(), far = .75 + .5 * roll(), d: V3 = [0, sin(a), cos(a)], from = plus(c, plus(times(d, .2), [.1, .05, 0]));
      m.add(tube([from, plus(from, plus(times(d, far * .5), [-.28, 0, 0])), plus(from, plus(times(d, far), [-.38 - .2 * roll(), .12 * cos(a * 3), 0]))], [.13, .085, .02], 4, WHITE, BARK), { skin: 'log', size: FINE, tint: () => [.8, .74, .7] });
    }
    // Broken boughs: some it rests on, some in the air, one long one with a twig.
    for (const [x, a, long] of [[-1.5, 1.9, .7], [-.6, -.5, .9], [.5, 1.2, 1.7], [1.5, 3.6, .8], [2.2, .4, .6], [.9, -1.9, .8]] as const) {
      const at = axis(x), d: V3 = [-.35, sin(a), cos(a)], foot = plus(at, times(d, .12)), end = plus(at, plus(times(d, .27 + long), [0, a < 0 || a > PI ? 0 : -.15 * long, 0]));
      m.add(tube([foot, plus(between(foot, end, .5), [.12 * long, .06 * long, 0]), end], [.085, .06, .02], 3, WHITE, BARK), { skin: 'log', size: FINE, tint: () => grey });
      if (long > 1.5) m.add(tube([between(foot, end, .6), plus(between(foot, end, .8), [.3, .25, -.3])], [.035, .012], 3, WHITE, BARK), { skin: 'log', size: FINE, tint: () => grey });
    }
    cushion(m, 620, plus(axis(-1.7), [0, .24, .03]), [.46, .13, .24]);
    cushion(m, 621, plus(axis(.3), [0, .21, -.02]), [.36, .11, .2]);
    for (const [x, turn, r] of [[-.9, -PI / 2, .2], [-.6, -PI / 2 + .3, .14], [1, PI / 2, .17], [1.25, PI / 2 - .2, .12]] as const) { const at = axis(x); shelf(m, [at[0], at[1] + .05 + .1 * roll(), at[2] + Math.sign(turn) * .25], turn, r); }
  } else if (kind === 1) {
    // The stump: its foot runs out into roots, its top is broken off aslant, with one side left standing higher.
    const outline = [[.8, -.5], [.62, .02], [.47, .28], [.42, .62], [.4, .95]] as const, lobe = (v: number) => .5 + .5 * cos(2 * PI * v * 5), rim: V3[] = [];
    m.add(lathe([...outline], 10, WHITE, BARK, (p, u, v) => {
      const k = 1 + lobe(v) * mix(.45, 0, smooth(0, .7, u)) + .06 * sin(v * 40), j = round(v * 10) % 10, q: V3 = [p[0] * k, p[1] + (u === 1 ? [0, .1, .34, .42, .16, -.1, -.2, -.05, .1, -.12][j]! : 0), p[2] * k];
      return u === 1 ? rim[j] = q : q;
    }), bark(p => p[1] < .6 && p[2] > -.1 ? 1 : 0));
    m.add(sawn(rim, [.02, .8, 0]), END([0, 3, 0], [.86, .8, .72]));
    for (let i = 0; i < 5; i++) {
      const a = 2 * PI * i / 5, d: V3 = [cos(a), 0, sin(a)], s: V3 = [-d[2], 0, d[0]], far = 1.1 + .7 * roll(), bend = (roll() - .5) * .7;
      m.add(tube([plus(times(d, .45), [0, .2, 0]), plus(plus(times(d, .45 + far * .45), times(s, bend * .4)), [0, .09, 0]), plus(plus(times(d, .45 + far * .8), times(s, bend)), [0, 0, 0]), plus(plus(times(d, .45 + far), times(s, bend * 1.3)), [0, -.3, 0])], [.2, .13, .08, .03], 4, WHITE, BARK, .25), bark(p => p[2] > 0 ? .8 : 0));
    }
    cushion(m, 632, [.1, .2, .52], [.42, .16, .3]);
    cushion(m, 633, [-.5, .12, .28], [.3, .12, .26]);
    cushion(m, 634, [.12, .93, .22], [.2, .07, .16]);
    for (const [a, y, r] of [[-1.2, .45, .2], [-.9, .62, .15], [-1.5, .7, .12]] as const) shelf(m, [.42 * cos(a), y, .42 * sin(a)], a, r);
  } else {
    // The broken one: bark to above one's head, bare grey wood over that, the break in splinters, and the stubs of
    // its boughs as a spire carries them.
    const heights = [-.5, .4, 1.5, 2.5, 2.52, 3.2, 3.8], wide = [.5, .32, .29, .265, .245, .235, .22], lean = (y: number): V3 => [.009 * y * y, y, -.02 * y], high = [.1, .8, .35, -.4, -.55, -.1, .3, -.2], rim: V3[] = [];
    const trunk = skin((u, v) => {
      const i = round(u * 6), a = 2 * PI * v, j = round(v * 8) % 8, c = lean(heights[i]! + (i === 6 ? high[j]! : i === 3 ? .25 * hash(j, 0, 641) : 0)), r = wide[i]! * (1 + .07 * sin(a * 2 + i));
      const p: V3 = [c[0] + r * cos(a), c[1], c[2] + r * sin(a)];
      return i === 6 ? rim[j] = p : p;
    }, 6, 8, WHITE, BARK);
    // Bark below the fourth ring, bare wood above the fifth: two parts of one grid.
    m.add({ ...trunk, f: trunk.f.slice(0, 48) }, bark(p => p[1] < .9 && p[2] > 0 ? 1 : 0));
    m.add({ ...trunk, f: trunk.f.slice(64) }, { skin: 'beam', size: FINE, tint: () => [.9, .92, .95] });
    m.add(sawn(rim, lean(3.3)), END(lean(6), [.74, .74, .74]));
    for (let i = 0; i < 3; i++) {
      const a = .7 + i * 2.1 + roll() * .5, d: V3 = [cos(a), 0, sin(a)];
      m.add(tube([plus(times(d, .22), [0, .4, 0]), plus(times(d, .7), [0, .12, 0]), plus(times(d, 1.15), [0, -.3, 0])], [.16, .1, .04], 5, WHITE, BARK), bark());
    }
    for (let i = 0; i < 6; i++) {
      const y = 1.7 + .33 * i + .15 * roll(), a = i * 2.4 + roll(), long = (i === 2 ? 2 : 1 + .7 * roll()) * (1 - .08 * i), d: V3 = [cos(a), 0, sin(a)], foot = lean(y);
      const mid = plus(foot, plus(times(d, long * .5), [0, .05 * long, 0])), end = plus(foot, plus(times(d, long), [.2 * d[2], -.32 * long, -.2 * d[0]]));
      m.add(tube([foot, mid, end], [.07, .045, .012], 4, WHITE, [.1, 0, 0, .4]), { skin: 'beam', size: FINE, tint: () => grey });
      if (i % 2 === 0) m.add(tube([between(foot, mid, .8), plus(between(mid, end, .2), [.25 * d[2], .3, -.25 * d[0]])], [.03, .008], 3, WHITE, [.2, 0, 0, .4]), { skin: 'beam', size: FINE, tint: () => grey });
    }
    cushion(m, 642, [.05, .08, .44], [.36, .14, .26]);
    for (const [a, y, r] of [[2.2, 1.1, .2], [2.5, 1.45, .15], [1.9, 1.75, .13]] as const) { const at = lean(y); shelf(m, [at[0] + .28 * cos(a), y, at[2] + .28 * sin(a)], a, r); }
  }
  return m.finish();
}

// The stones of the ring: a needle, one cleft in two at the top, and a slab with an eye for the low sun to look through.
// Old dark stone, soft at its edges, mossy at the foot.
function standing(kind: number): Model {
  const m = model(), look: Look = { how: 'smooth', crease: .95, skin: 'stone', size: SKIN * .05, wrap: 'box', tint: p => between([.5, .72, .42], WHITE, smooth(.1, 1.3, p[1] + .5 * hash(round(p[0] * 3), round(p[2] * 3), 650))) };
  // A pillar as rings from the ground up: each [how high, how wide, how deep, how far it leans].
  const pillar = (rings: (readonly [number, number, number, number, number])[], sides: number, row: number) => {
    const at = rings.map(([y, w, d, lx, lz], i) => Array.from({ length: sides }, (_, j): V3 => {
      const a = .4 + 2 * PI * (j + (hash(j, row, 7) - .5) * .4) / sides, k = .85 + .3 * hash(j * 5 + i, row, 8);
      return [lx + w * k * cos(a), y + (i === rings.length - 1 ? (hash(j, row, 9) - .5) * .5 : 0), lz + d * k * sin(a)];
    }));
    m.add(skin((u, v) => at[round(u * (rings.length - 1))]![round(v * sides) % sides]!, rings.length - 1, sides, WHITE, STONE), look);
    m.add(lid(at[at.length - 1]!, WHITE, STONE), { ...look, from: [rings[0]![3], 0, rings[0]![4]] });
  };
  if (kind === 0) pillar([[-.6, .95, .62, 0, 0], [.9, .9, .58, .05, 0], [2.4, .74, .5, .2, .05], [3.9, .52, .4, .42, .12], [5.2, .2, .2, .62, .2]], 6, 160);
  else if (kind === 1) {
    pillar([[-.6, 1.05, .6, 0, 0], [1.3, 1, .56, 0, .04], [2.5, .62, .46, -.42, .08], [3.8, .44, .36, -.7, .1], [4.9, .16, .2, -.95, .12]], 5, 161);
    pillar([[-.6, .8, .5, .25, 0], [1.4, .7, .48, .3, 0], [2.6, .5, .4, .56, -.04], [3.5, .36, .3, .8, -.06], [4.1, .14, .16, .92, -.08]], 5, 162);
  } else {
    // The slab's rim and the rim of its eye, corner for corner, and the same again behind.
    const n = 10, high = 4.5, eye: V3 = [.05, 3.2, 0];
    const rim = ([[-.95, -.6], [.95, -.6], [1.05, 1.2], [1.12, 2.6], [.98, 3.7], [.55, 4.4], [-.1, 4.5], [-.7, 4.15], [-1.05, 3.3], [-1.08, 1.6]] as const).map(([x, y], j): V3 => [x + (hash(j, 170, 1) - .5) * .16, y, 0]);
    const hole = Array.from({ length: n }, (_, j): V3 => { const a = -PI / 2 - .3 + 2 * PI * j / n, r = .58 + .08 * hash(j, 171, 1); return [eye[0] + r * cos(a), eye[1] + r * 1.12 * sin(a), 0]; });
    const thick = (p: V3, inner: boolean, j: number) => (inner ? .34 : .2) * (.8 + .4 * hash(j, 172, inner ? 1 : 2)) * mix(1.25, .8, clamp(p[1] / high));
    const lean = (p: V3, z: number): V3 => [p[0], p[1], z + .09 * p[1]];
    const loop = (ring: V3[], inner: boolean, side: number) => ring.map((p, j) => lean(p, side * thick(p, inner, j)));
    const band = (a: V3[], b: V3[]) => skin((u, v) => (u < .5 ? a : b)[round(v * n) % n]!, 1, n, WHITE, STONE);
    for (const side of [-1, 1]) m.add(band(loop(rim, false, side), loop(hole, true, side)), { ...look, from: lean([0, 2, 0], -side * 3) });
    m.add(band(loop(rim, false, -1), loop(rim, false, 1)), { ...look, from: lean([0, 2, 0], 0) });
    m.add(band(loop(hole, true, -1), loop(hole, true, 1)), { ...look, from: lean([eye[0], eye[1], 0], 0) });
  }
  return m.finish();
}

// The camp. Tints of what is dyed or burnt, and the pod that lights it.
export const MADDER = ink(0xb5503c), OCHRE = ink(0xd0a040), CREAM = ink(0xe6dcc0), IRON = ink(0x4a4744), BRASS = ink(0xd9ac58), SOOT = ink(0x2a2624), EMBER = ink(0xff7a30), POD = ink(0xf4b964), HUSK = ink(0x8b6b3d);
export const wood = (skin: Skin = 'log', tint: V3 = WHITE): Look => ({ skin, size: FINE, tint: () => tint });
export const metal = (tint: V3): Look => ({ skin: 'metal', size: FINE * .6, tint: () => tint });
// A pod from a lantern tree on its thread, hanging from `at`.
function pod(m: Maker, at: V3, string: number, sway: number) {
  m.add(tube([at, plus(at, [0, -string, 0])], [.012, .012], 3, HUSK, u => [sway * u, 0, 0, .3]));
  m.add(lathe([[0, 0], [.07, -.07], [.13, -.26], [0, -.42]], 5, u => u < .3 ? HUSK : POD, u => [sway, .5, u < .3 ? .15 : 1, .3], p => plus(p, plus(at, [0, -string, 0]))));
}

// The fire's place: a ring of stones black on the side of the fire, ash, wood leaned together with its ends aglow,
// and a kettle on a crook over it.
function hearth(): Model {
  const m = model(), roll = dice(210);
  for (let i = 0; i < 8; i++) {
    const a = i * 2 * PI / 8 + (roll() - .5) * .25, r = .68 + .06 * roll();
    m.add(place(block(700 + i, [.2 + .06 * roll(), .15 + .05 * roll(), .16 + .04 * roll()], 2, .045, .5), put(r * cos(a), .1, r * sin(a), (roll() - .5) * .3, -a + PI / 2 + (roll() - .5), (roll() - .5) * .3)),
      { ...rocky(2, -.2, 'stone', FINE * 1.3), tint: p => dim(WHITE, mix(.4, 1, smooth(.5, .74, Math.hypot(p[0], p[2])))) });
  }
  m.add(lathe([[0, .06], [.36, .05], [.62, .015]], 8, WHITE, [0, 0, 0, .1]), { from: [0, -1, 0], skin: 'ash', wrap: 'box', size: FINE * .7 });
  // Four logs leaned into a cone, charred where they meet, with the fire still in their cracks.
  for (let i = 0; i < 4; i++) {
    const a = .5 + i * 2 * PI / 4 + (roll() - .5) * .4, foot: V3 = [.46 * cos(a), .07, .46 * sin(a)], head: V3 = [-.07 * cos(a + 1), .52 + .08 * roll(), -.07 * sin(a + 1)];
    const log = tube([foot, between(foot, head, .45), between(foot, head, .7), head, plus(head, times(unit(less(head, foot)), .01))], [.078, .075, .07, .06, 1e-3], 6,
      (u, v) => u < .4 ? WHITE : u < .6 || hash(round(v * 6), i, 230) < .5 ? SOOT : times(EMBER, 2.2), (u, v) => [0, 0, u > .6 && hash(round(v * 6), i, 230) >= .5 ? .6 : 0, .2]);
    m.add(log, wood());
    m.add(sawn(log.p.slice(0, 6), foot), END(head));
  }
  for (let i = 0; i < 5; i++) { const a = roll() * 2 * PI, r = .1 + .22 * roll(); m.add(ball([r * cos(a), .08, r * sin(a)], [.07, .045, .06], 2, 4, EMBER, [0, 0, 1, 0]), { how: 'flat' }); }
  // The crook: a bent pole set in the ground, and the kettle on its chain.
  const hook: V3 = [.12, 1.32, .05], hangs = hook[1] - .3;
  m.add(tube([[1.02, -.2, .3], [.98, .5, .28], [.86, 1.1, .22], [.56, 1.42, .14], hook, plus(hook, [-.1, -.06, 0])], [.045, .04, .035, .03, .026, .02], 5, WHITE, BARK), wood('beam'));
  m.add(tube([hook, plus(hook, [0, -.3, 0])], [.01, .01], 3, WHITE, METAL), metal(IRON));
  m.add(lathe([[0, .01], [.045, 0], [.11, -.02], [.155, -.1], [.145, -.19], [.085, -.25], [0, -.255]], 8, WHITE, METAL, p => plus(p, [hook[0], hangs - .08, hook[2]])), { ...metal(IRON), tint: p => dim(IRON, p[1] < hangs - .22 ? .5 : 1) });
  m.add(tube(Array.from({ length: 5 }, (_, i): V3 => { const a = PI * i / 4; return [hook[0] + .125 * cos(a), hangs - .1 + .1 * sin(a), hook[2]]; }), [.009, .009, .009, .009, .009], 3, WHITE, METAL), metal(IRON));
  m.add(tube([[hook[0] + .12, hangs - .15, hook[2]], [hook[0] + .21, hangs - .1, hook[2]], [hook[0] + .25, hangs - .06, hook[2]]], [.03, .022, .014], 4, WHITE, METAL), metal(IRON));
  return m.finish();
}

// A log to sit on, a blanket over one end of it, and a stump beside it with somebody's mug.
function seat(): Model {
  const m = model(), long = 2.3, r = .27, mid = r - .04;
  // Around the log from its front: flat on top, where one sits.
  const around = (a: number, k: number): V3 => [0, mid + r * k * min(sin(a), .82), -r * k * cos(a)], bent = (u: number) => .12 * sin(u * 3), ends: V3[][] = [[], []];
  m.add(skin((u, v) => {
    const [, y, z] = around(2 * PI * v, 1 - .12 * u), p: V3 = [(u - .5) * long, y, z + bent(u)];
    if (u === 0 || u === 1) ends[u]![round(v * 8) % 8] = p;
    return p;
  }, 3, 8, WHITE, BARK), { ...wood(), tint: (p, n) => n[1] > .8 ? [1.12, 1.08, 1] : WHITE });
  ends.forEach((ring, end) => m.add(sawn(ring, [(end - .5) * long, mid, bent(end)]), END([0, mid, 0])));
  m.add(tube([[.55, mid + r * .6, .2], [.64, mid + r * 1.5, .42]], [.055, .03], 5, WHITE, BARK), wood());
  // The blanket, striped, over the log and down in front and behind, its two ends fringed.
  const stripes = [MADDER, CREAM, MADDER, OCHRE, MADDER, MADDER, CREAM, MADDER, MADDER];
  for (const side of [-1, 1]) m.add(skin((u, v) => {
    const a = side * mix(.75, 0, u) * PI, hangs = max(0, abs(a) - PI / 2), x = -.82 + .52 * v + .03 * sin(u * 6 + side), z = bent((x + long / 2) / long);
    return [x, hangs ? mid - hangs * (a < 0 ? .36 : .22) : mid + r * 1.08 * min(cos(a), .84), z + r * 1.08 * (hangs ? Math.sign(a) : sin(a)) * (1 + hangs * .12)];
  }, 5, 8, (_, v) => stripes[round(v * 8)]!, [.1, .15, 0, .1], false), { how: 'round', out: p => [0, p[1] - mid + .1, p[2]], keep: .5, skin: 'cloth', size: SKIN * .02 });
  // The stump and the mug.
  const at: V3 = [1.75, 0, -.45], top: V3[] = [];
  m.add(lathe([[.3, -.15], [.24, .12], [.22, .42]], 8, WHITE, BARK, (p, u, v) => { const q = plus([p[0] * (1 + .12 * sin(v * 17)), p[1], p[2]], at); return u === 1 ? top[round(v * 8) % 8] = q : q; }), wood());
  m.add(sawn(top, plus(at, [0, .42, 0])), END(at));
  const mug: V3 = [at[0] + .03, .42, at[2] - .02];
  m.add(lathe([[.045, 0], [.052, .1], [.042, .1], [.038, .03], [0, .03]], 6, WHITE, BARK, p => plus(p, mug)), { ...wood('plank', [1.1, 1.05, .95]), turned: true });
  m.add(tube([plus(mug, [.05, .08, 0]), plus(mug, [.088, .07, 0]), plus(mug, [.088, .035, 0]), plus(mug, [.05, .025, 0])], [.01, .01, .01, .01], 3, WHITE, BARK), wood('beam'));
  return m.finish();
}

// The shelter: hoops of bent wood, each smaller than the one before, hides sewn together over them, straw laid over
// the ridge against the rain, open to the front. Inside, a bed of straw with a fur on it.
function shelter(): Model {
  const m = model(), roll = dice(240), wide = 2, high = 2.25, deep = 2.7, front = -.5;
  // On its shell: `a` from the ground on the left over the top to the right, `b` from the mouth to the back.
  const on = (a: number, b: number, off = 0): V3 => {
    const c = cos(b * PI / 2), s = sin(b * PI / 2), up = sin(a * PI) ** .8;
    return [-(wide * mix(c, 1, .12) + off) * cos(a * PI), (high * c ** .8 + off) * up - (1 - up) * .05, front + deep * s - .35 * up * (1 - b) + off * s];
  };
  // The hides: four around and three deep, each seam of the skin on a seam of the shell; darker within.
  const shell = (off: number) => { const part = skin((u, v) => on(v, u, off), 6, 12, WHITE, [.04, .3, 0, .3], false); part.uv = part.p.map((_, k): V2 => [(k % 13) / 12 * 2, floor(k / 13) / 6 * 1.5]); return part; };
  m.add(shell(0), { from: [0, .5, 1], skin: 'hide', wrap: 'raw' });
  const inside = shell(-.03);
  inside.f = inside.f.map(([a, b, c]) => [a, c, b]);
  m.add(inside, { from: [0, 30, 60], skin: 'hide', wrap: 'raw', tint: () => [.42, .4, .4] });
  // Straw over the ridge, hanging down both sides in two courses.
  for (const side of [0, 1]) m.add(skin((u, v) => on(side ? mix(.8, .5, u) : mix(.2, .5, u), mix(-.06, .8, v), .07 + .05 * sin(u * PI)), 3, 6, WHITE, [.05, .3, 0, .2], false), { from: [0, .5, 1], skin: 'thatch', size: FINE });
  m.add(tube(Array.from({ length: 6 }, (_, i) => on(.5, i / 5 * .84 - .06, .15)), [.04, .04, .04, .04, .035, .03], 5, WHITE, BARK), wood('beam'));
  // The hoops, the first one stout, three poles from the mouth to the ground behind, and rope where they cross.
  for (const [b, r, sides, n] of [[0, .055, 6, 9], [.33, .034, 4, 7], [.6, .03, 4, 6], [.82, .026, 4, 5]] as const)
    m.add(tube(Array.from({ length: n + 1 }, (_, i) => { const p = on(i / n, b, r * .6); return i % n ? p : plus(p, [0, -.25, 0]); }), Array.from({ length: n + 1 }, () => r), sides, WHITE, BARK), wood('beam'));
  for (const a of [.27, .5, .73]) {
    m.add(tube(Array.from({ length: 6 }, (_, i) => on(a, i / 5 * 1.02 - .04, .05)), [.032, .032, .032, .032, .03, .026], 4, WHITE, BARK), wood('beam'));
    m.add(tube([on(a - .012, 0, .04), on(a + .012, 0, .04)], [.075, .075], 6, WHITE, CLOTH), { skin: 'rope', size: FINE * .4, turned: true });
  }
  // The bed: straw standing up around its edge, a fur over it, and a rolled blanket.
  const bed = (p: V3, v: number): V3 => [p[0] * 1.3 * (1 + .12 * sin(v * 25)), p[1], p[2] * .8 + .6];
  m.add(lathe([[1.02, 0], [1.07, .12], [1.03, .24]], 12, WHITE, [.1, .4, 0, .1], (p, _, v) => bed(p, v)), { skin: 'straw', size: FINE, fit: [0, .7, 3, 1], tint: p => dim([.9, .86, .8], mix(.6, 1, p[1] / .24)) });
  m.add(lathe([[0, .13], [.6, .12], [1, .06]], 10, WHITE, [0, 0, 0, .1], (p, _, v) => bed(p, v)), { from: [0, -1, 0], skin: 'straw', wrap: 'box', size: FINE, shift: [0, .1], tint: () => [.8, .76, .7] });
  m.add(lathe([[0, .17], [.5, .16], [.82, .1], [.86, .07]], 9, WHITE, [0, 0, 0, .1], (p, _, v) => [p[0] * 1.15 * (1 + .2 * sin(v * 19)) - .2, p[1], p[2] * .7 * (1 + .15 * cos(v * 13)) + .7]), { from: [0, -1, 0], skin: 'fur', wrap: 'box', size: FINE, shift: [0, .2] });
  const rolled = tube([[.35, .22, 1.15], [.75, .23, 1.05], [1.15, .22, .92]], [.13, .14, .13], 7, (u, v) => round(u * 2) % 2 ? MADDER : dim(CREAM, .85 + .15 * (round(v * 7) % 2)), CLOTH);
  m.add(rolled, { skin: 'felt', size: FINE });
  for (const k of [0, 14]) m.add(sawn(rolled.p.slice(k + (k ? 2 : 0), k + (k ? 2 : 0) + 7), rolled.p.slice(k + (k ? 2 : 0), k + (k ? 2 : 0) + 7).reduce(plus, [0, 0, 0]).map(v => v / 7) as unknown as V3, .3), { how: 'flat', skin: 'felt', wrap: 'box', size: FINE, from: [.75, .22, 1.05], tint: () => dim(CREAM, .7) });
  // Over the mouth: a fur hung from the first hoop, ribbons for the wind, and a pod that glows.
  m.add(skin((u, v) => plus(on(mix(.36, .64, v), 0, .07), [0, -.42 * (1 - u) * (1 + .15 * sin(v * 9)), -.06 - .05 * (1 - u)]), 2, 5, WHITE, u => [.4 * (1 - u), .2, 0, .2], false), { how: 'round', out: () => [0, .3, -1], skin: 'fur', size: FINE });
  for (let i = 0; i < 3; i++) {
    const top = on(.24 + .035 * i, 0, .06), long = .5 + .3 * roll();
    m.add(skin((u, v) => plus(top, [(v - .5) * .08, -long * (1 - u), -.05 - .04 * (1 - u)]), 2, 1, [MADDER, OCHRE, CREAM][i]!, u => [1 - u, .5, 0, .1], false), { how: 'round', out: () => [0, .3, -1], skin: 'cloth', size: SKIN * .02, shift: [.3 + .2 * i, 0] });
  }
  pod(m, plus(on(.7, 0, 0), [0, -.05, -.03]), .4, .5);
  return m.finish();
}

// The wayfarer, the feet at 0: where the parts hang together. `HAND` is where the lamp's handle goes, from the left
// arm's joint in that arm's own mirrored metres.
const HIP = LEG.high, WAIST = 1.02, NECK: V3 = [0, 1.47, 0], ARM: V3 = [.205, 1.4, 0], ELBOW = -.28, WRIST = -.6;
export const HAND: readonly [number, number, number] = [.012, -.67, -.035];
// Cloth has finer texels than wood. Cloak, mantle, tunic and sleeves are nearly white and take the wayfarer's own colour
// from the view; the tunic and the cloak's lining are the same cloth in shade.
export const WOVEN = SKIN * .02, HAT = ink(0x6f5646), TROUSER = ink(0x59606f), BOOT = ink(0x9a8470), STRAP = ink(0x8a7462), BEDROLL = ink(0xb9a88c), COPPER = ink(0xc98845);
const leather = (tint: V3, laps = 1): Look => ({ skin: 'leather', fit: [0, 0, laps, .125], tint: () => tint });

function folk(): Folk {
  // Rings around the body from below upward, each [how high, half as wide, half as deep], `folds` of them at the hem.
  const robe = (from: number, rings: (readonly [number, number, number])[], cols: number, folds: number, deep: number, hang = 0) => skin((u, v) => {
    const k = u * (rings.length - 1), i = min(rings.length - 2, floor(k)), f = k - i, [y, w, d] = [0, 1, 2].map(n => mix(rings[i]![n]!, rings[i + 1]![n]!, f)) as [number, number, number];
    const a = 2 * PI * v, hem = (1 - u) ** 1.5, wave = 1 + deep * hem * sin(a * folds + 1.3);
    return [w * wave * cos(a), y - from - hang * hem * (.5 + .5 * sin(a)), d * wave * sin(a)];
  }, rings.length - 1, cols, WHITE, u => [.12 * (1 - u), .05, 0, .15]);
  // A sheet's corners, each told which of its points it is; its rows are counted from the top, the part's from the hem.
  const sheet = (m: ReturnType<typeof model>, parts: readonly Part[], rows: number, cols: number, closed: boolean): Sheet => {
    const made = m.finish(), at = made.getAttribute('position'), of = new Uint16Array(at.count), side = new Int8Array(at.count), rest = new Float32Array(rows * cols * 3);
    const point = (i: number) => (rows - 1 - floor(i / cols)) * cols + i % cols;
    parts[0]!.p.forEach((p, i) => rest.set(p, point(i) * 3));
    for (let i = 0; i < at.count; i++) {
      let least = 9;
      parts.forEach((part, k) => part.p.forEach((p, j) => { const d = abs(p[0] - at.getX(i)) + abs(p[1] - at.getY(i)) + abs(p[2] - at.getZ(i)); if (d < least - 1e-6) { least = d; of[i] = point(j); side[i] = k ? -1 : 1; } }));
    }
    return { model: made, rest, rows, cols, closed, of, side };
  };
  // The tunic to the middle of the thigh, its skirt a sheet of its own, and the belt over it with a pouch.
  const under = robe(HIP, [[.55, .25, .215], [.69, .22, .19], [.84, .19, .155], [.99, .165, .125]], 12, 5, .07), skirt = model();
  skirt.add(under, { skin: 'cloth', size: WOVEN, shift: [.2, 0], tint: () => [.36, .36, .38] });
  const hips = model(), body = model();
  body.add(robe(WAIST, [[.96, .163, .123], [1.06, .16, .12], [1.26, .19, .135], [1.39, .2, .12], [1.47, .07, .07]], 10, 5, 0), { skin: 'cloth', size: WOVEN, shift: [.2, 0], tint: () => [.36, .36, .38] });
  hips.add(robe(HIP, [[.955, .178, .138], [1.02, .172, .132]], 10, 0, 0), leather(STRAP, 2));
  hips.add(place(box(.05, .06, .016, WHITE, METAL), put(.02, .988 - HIP, -.142)), { how: 'flat', ...metal(BRASS) });
  hips.add(place(block(800, [.075, .085, .04], 2, .018), put(.2, .9 - HIP, -.02, 0, .25, -.08)), { how: 'smooth', crease: 1.1, skin: 'leather', wrap: 'box', size: FINE, shift: [.3, .4], tint: () => STRAP });
  // The cloak: from the shoulders down the back to the knee, between the arms, so that from behind one sees them and the
  // legs at work; in deep folds, longest in the middle. The skin's seam runs down it there. A lining inside it, in shade.
  const cloak = (off: number) => {
    const part = skin((u, v) => {
      const hem = (1 - u) ** 1.25, a = mix(-1, 1, v) * mix(1.3, 1, hem), fold = 1 + (.17 * hem + .02) * sin(a * 7.4 + .6 + 1.2 * u) + .03 * hem * sin(a * 15);
      const w = mix(.205, .25, hem) * (1 + .3 * (fold - 1)) - off, d = mix(.155, .36, hem) * fold - off, y = mix(1.435, .47 + .1 * (1 - cos(a * 1.4)) / 2 + .02 * sin(a * 7.4 + 2), hem ** .9);
      return [w * sin(a), y - WAIST, d * cos(a) + .02 * hem];
    }, 7, 12, WHITE, u => [.25 * (1 - u), .08, 0, .15], false);
    return part;
  };
  const outer = cloak(0), wide = outer.uv!.reduce((m, uv) => max(m, uv[0]), 0), cape = model();
  cape.add(outer, { from: [0, 1 - WAIST, 0], skin: 'cloth', size: WOVEN, shift: [-wide / 2 / WOVEN, 0] });
  const lining = cloak(.014);
  lining.f = lining.f.map(([a, b, c]) => [a, c, b]);
  cape.add(lining, { from: [0, 1 - WAIST, 3], skin: 'cloth', size: WOVEN, shift: [.11, .3], tint: () => [.45, .45, .47] });
  // The mantle over the shoulders, its own hem trimmed, a stand of collar, a clasp where it closes.
  body.add(robe(WAIST, [[1.2, .272, .222], [1.31, .262, .19], [1.41, .235, .152], [1.475, .1, .095], [1.52, .09, .092]], 14, 6, .06, .07), { skin: 'cloth', size: WOVEN, shift: [.03, 0] });
  body.add(place(lathe([[0, .012], [.028, .006], [.03, -.004], [0, -.008]], 6, WHITE, METAL), put(.0, 1.4 - WAIST, -.158, -PI / 2 + .2)), metal(BRASS));
  // What they carry: a rolled blanket across the back in two straps, and the strap that holds it, over the right
  // shoulder and under the left arm.
  const high: V3 = [.2, 1.37 - WAIST, .2], low: V3 = [-.21, 1.05 - WAIST, .235], along = unit(less(low, high));
  const roll = tube([high, between(high, low, .33), between(high, low, .67), low], [.066, .074, .074, .066], 7, WHITE, CLOTH);
  body.add(roll, { skin: 'felt', size: FINE * .7, tint: () => BEDROLL });
  for (const k of [0, 3]) { const ring = roll.p.slice(k * 8, k * 8 + 7); body.add(sawn(ring, plus(k ? low : high, times(along, k ? .012 : -.012)), .3), { how: 'flat', skin: 'logEnd', wrap: 'raw', from: between(high, low, .5), tint: () => dim(BEDROLL, 1.1) }); }
  for (const k of [.22, .78]) { const at = between(high, low, k); body.add(tube([plus(at, times(along, -.022)), plus(at, times(along, .022))], [.08, .08], 7, WHITE, CLOTH), leather(STRAP, 1.5)); }
  const strap = [[.2, 1.3, .17], [.21, 1.44, .04], [.15, 1.4, -.14], [0, 1.22, -.165], [-.17, 1.06, -.13], [-.215, 1, .03], [-.17, 1.04, .19]].map(([x, y, z]): V3 => [x!, y! - WAIST, z!]);
  body.add(tube(strap, strap.map(() => .026), 4, WHITE, CLOTH, .55), leather(STRAP, 3));

  // The head: a face with a nose of its own, hair as the skin paints it, and the wide soft hat, its brim down at the
  // back and its crown slumped.
  const head = model();
  head.add(ball([0, .135, -.004], [.083, .128, .096], 7, 10, WHITE, [0, .1, 0, .2], (p, u) => { const jaw = mix(1, .7, smooth(.55, 1, u)); return [p[0] * jaw, p[1], p[2] * mix(1, .86, smooth(.55, 1, u)) - .012 * smooth(.6, 1, u)]; }), { skin: 'face', fit: [0, .25, .5, 0] });
  const nose: Part = { p: [[0, .142, -.094], [-.017, .092, -.09], [.017, .092, -.09], [0, .097, -.122]], c: [WHITE, WHITE, WHITE, WHITE], t: [CLOTH, CLOTH, CLOTH, CLOTH], uv: [[.371, .117], [.363, .086], [.379, .086], [.371, .09]], f: [[0, 1, 3], [0, 3, 2], [1, 2, 3]] };
  head.add(nose, { how: 'smooth', from: [0, .12, 0], skin: 'face', wrap: 'raw' });
  const droop = (v: number) => .5 + .5 * sin(2 * PI * v), slump = (y: number): V3 => { const k = smooth(.2, .42, y); return [.04 * k, 0, .07 * k * k]; };
  head.add(lathe([[.098, .19], [.106, .245], [.1, .3], [.076, .355], [.04, .392], [0, .4]], 10, WHITE, [0, 0, 0, .2],
    (p, u, v) => plus([p[0] * (1 + .06 * sin(2 * PI * v * 2 + 2) * u), p[1] - .014 * sin(2 * PI * v * 3) * smooth(.5, 1, u), p[2] * 1.12], slump(p[1]))), { skin: 'felt', size: FINE * .8, tint: () => HAT });
  head.add(lathe([[.1, .198], [.2, .19], [.33, .15], [.322, .136], [.19, .168], [.092, .176]], 14, WHITE, u => [u > .2 && u < .8 ? .08 : 0, 0, 0, .2],
    (p, u, v) => { const edge = sin(PI * u) ** .7, far = 1 + edge * (.16 * droop(v) - .1 * (1 - droop(v))); return [p[0] * far, p[1] + edge * (.022 * sin(2 * PI * v * 3 + .5) - .075 * droop(v) + .03 * (1 - droop(v)) ** 2), p[2] * far * 1.06]; }), { skin: 'felt', size: FINE * .8, tint: p => dim(HAT, p[1] < .17 - .06 * smooth(0, .3, p[2]) ? .55 : 1) });
  head.add(lathe([[.104, .2], [.108, .238]], 10, WHITE, CLOTH, p => [p[0], p[1], p[2] * 1.12]), leather(STRAP, 1.5));
  // A leaf of a lantern tree in the band.
  head.add({ p: [[.11, .22, -.02], [.17, .3, -.05], [.15, .33, .02], [.2, .4, -.01]], c: [dim(COPPER, .6), COPPER, COPPER, COPPER], t: [CLOTH, [.2, .7, 0, .4], [.2, .7, 0, .4], [.4, .7, 0, .4]], f: [[0, 1, 2], [1, 3, 2]] }, { how: 'round', out: () => [1, .4, -.2] });

  // An arm: a sleeve wide at the cuff, and a glove.
  const arm = model();
  arm.add(tube([[.012, -.585, -.03], [.012, -.48, -.022], [.013, -.35, -.01], [.014, ELBOW, -.006], [.012, -.21, -.004], [0, 0, 0], [0, .045, 0]], [.064, .058, .053, .056, .057, .064, .04], 7, WHITE, CLOTH), { skin: 'cloth', size: WOVEN, shift: [.4, .22], tint: () => [.58, .56, .55] });
  arm.add(ball([HAND[0], -.645, HAND[2]], [.04, .062, .046], 4, 6, WHITE, CLOTH), { skin: 'leather', size: FINE, wrap: 'box', shift: [.2, .3], tint: () => STRAP });
  arm.add(ball([HAND[0] - .026, -.63, HAND[2] - .042], [.02, .034, .022], 3, 5, WHITE, CLOTH), { skin: 'leather', size: FINE, wrap: 'box', shift: [.2, .3], tint: () => STRAP });

  // A leg: a thick trouser, and a boot with its top turned down.
  const leg = model();
  leg.add(tube([[0, .03, 0], [0, -.2, 0], [0, -.35, -.006], [0, -.42, -.014], [0, -.49, -.004], [0, -.58, 0]], [.094, .084, .07, .07, .064, .06], 7, WHITE, CLOTH), { skin: 'felt', size: FINE * .8, tint: () => TROUSER });
  leg.add(tube([[0, -.49, 0], [0, -.555, 0], [0, -.57, 0], [0, -.74, .006], [0, -.84, .012]], [.082, .08, .066, .058, .066], 7, WHITE, [0, 0, 0, .4]), { skin: 'leather', size: FINE, tint: () => BOOT });
  leg.add(ball([0, -.835, -.055], [.066, .05, .135], 4, 7, WHITE, [0, 0, 0, .4], p => [p[0], max(p[1], -.9), p[2]]), { skin: 'leather', size: FINE, wrap: 'box', shift: [.3, .4], tint: p => dim(BOOT, p[1] < -.87 ? .45 : 1) });

  // The lamp: a pod from a lantern tree in a cage of brass, on a ring.
  const lamp = model(), brass = metal(BRASS);
  lamp.add(tube(Array.from({ length: 9 }, (_, i): V3 => { const a = PI / 2 + 2 * PI * i / 8; return [.034 * cos(a), -.034 + .034 * sin(a), 0]; }).slice(0, 8).concat([[0, 0, 0]]), Array.from({ length: 9 }, () => .007), 3, WHITE, METAL), brass);
  lamp.add(lathe([[0, -.062], [.02, -.07], [.05, -.1], [.082, -.118], [.07, -.124], [0, -.12]], 8, WHITE, METAL), brass);
  for (let i = 0; i < 4; i++) {
    const a = PI / 4 + i * PI / 2;
    lamp.add(tube(([[.074, -.118], [.092, -.19], [.08, -.26], [.052, -.305]] as const).map(([r, y]): V3 => [r * cos(a), y, r * sin(a)]), [.007, .007, .007, .007], 3, WHITE, METAL), brass);
  }
  lamp.add(lathe([[0, -.3], [.058, -.302], [.05, -.325], [0, -.33]], 8, WHITE, METAL), brass);
  lamp.add(lathe([[0, -.128], [.036, -.15], [.064, -.215], [.05, -.275], [0, -.3]], 8, u => u < .2 ? HUSK : POD, u => [0, .5, u < .2 ? .2 : 1, .3]));

  // The axe: its haft along -z from the hand, a little bent, bound where one holds it; the edge looks down.
  const axe = model(), haft: V3[] = [[0, .012, .13], [0, .004, .05], [0, 0, -.1], [0, .006, -.28], [0, .002, -.47], [0, 0, -.52]];
  axe.add(tube(haft, [.021, .016, .015, .0155, .017, .016], 5, WHITE, BARK), { skin: 'beam', size: FINE * .6, turned: true, tint: () => [1.15, .95, .72] });
  axe.add(tube([[0, .001, .035], [0, 0, -.05]], [.0205, .0195], 5, WHITE, CLOTH), leather(STRAP, 1.5));
  // Its head: a thick poll, drawn out to an edge that bows.
  const iron: [number, number, number, number][] = [[.045, .02, .032, .03], [.01, .021, .034, .034], [-.03, .016, .036, .034], [-.075, .009, .05, .04], [-.118, .0015, .078, .052]];
  const head2: Part = { p: [], c: [], t: [], f: [], uv: [] };
  iron.forEach(([y, thick, fore, aft], i) => {
    for (const [x, z] of [[thick, -fore], [thick, aft], [-thick, aft], [-thick, -fore]] as const) { head2.p.push([x, y + (i === 4 ? .012 : 0), -.462 + z]); head2.c.push(i === 4 ? [1.9, 1.9, 2] : WHITE); head2.t.push([0, 0, 0, 1]); head2.uv!.push([z, y]); }
    if (i) for (let k = 0; k < 4; k++) { const a = (i - 1) * 4 + k, b = (i - 1) * 4 + (k + 1) % 4; head2.f.push([a, b, a + 4], [b, b + 4, a + 4]); }
  });
  head2.f.push([0, 2, 1], [0, 3, 2]);
  axe.add(head2, { how: 'smooth', crease: .7, skin: 'metal', wrap: 'box', size: FINE * .5, tint: p => p[1] < -.09 ? [1.5, 1.5, 1.6] : dim(IRON, 1.9) });

  return {
    axe: axe.finish(), hips: hips.finish(), chest: body.finish(), skirt: sheet(skirt, [under], 4, 13, true), cloak: sheet(cape, [outer, lining], 8, 13, false), head: head.finish(), arm: arm.finish(), leg: leg.finish(), lamp: lamp.finish(),
    joints: { waist: WAIST, neck: [...NECK], arm: [...ARM] }, bends: { arm: [ELBOW, WRIST], leg: [-LEG.thigh, -LEG.thigh - LEG.shin] },
  };
}

export function growModels(): Models {
  const three = <M>(make: (kind: number) => M) => [0, 1, 2].map(make);
  return { rocks: three(rock), crags: [...three(crag), fin(0), fin(1)], logs: three(fallen), stones: three(standing), hearth: hearth(), seat: seat(), shelter: shelter(), folk: folk() };
}
