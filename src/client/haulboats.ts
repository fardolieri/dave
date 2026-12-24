// Everyone's boat, bow along +x. The five hulls are lofted from the same few lines, and each step up has a deckhouse and
// fittings of its own, to be told apart from across the harbour. All of a boat is one mesh and a single draw.
import * as T from 'three';
import { cuts, glide, hoop, model, pole, put, round, square, stack, type Brush, type Paint, type Point } from './haulkit';

const ink = 0x14283d, cream = 0xfff1ca, white = 0xfffaf0, brass = 0xffb42e, red = 0xed493b, teak = 0xb86737, plank = 0xe7a962;
// Lit from within after dark (haullamps.ts).
export const glass = 0x1b5267;
const shine = 0x7fd4e0, steel = 0x9fb3c1, slate = 0x5d7183, rubber = 0x22303f, gold = 0xffc02e, pale = 0xffe08a;

// Where a skipper's feet are. The deck bulges up a little in the middle.
const DECK = .505;

type Lines = { stern: number; bow: number; beam: number; aft: number; low: number; high: number; ram?: number };
const LINES: Lines[] = [
  { stern: -1.58, bow: 1.7, beam: .79, aft: .74, low: .62, high: .92 },
  { stern: -1.64, bow: 1.76, beam: .82, aft: .78, low: .64, high: 1.02 },
  { stern: -1.72, bow: 1.8, beam: .84, aft: .86, low: .65, high: 1.12 },
  { stern: -1.74, bow: 1.8, beam: .87, aft: .84, low: .67, high: 1.2, ram: .3 },
  { stern: -1.78, bow: 1.84, beam: .87, aft: 1.04, low: .67, high: 1.16 },
];

// A hull's skin: a rounded stern, a full belly and a bow that flares out over its own forefoot. `u` runs from stern to
// bow and `t` from the keel up to the rail.
function lofted({ stern, bow, beam, aft, low, high, ram = 0 }: Lines) {
  const mid = -.15, turn = .42;
  const rail = glide([stern, aft], [-.7, low + .01], [.5, low], [1.15, low + (high - low) * .36], [bow, high]);
  const keel = glide([stern, 0], [stern + .5, -.2], [.9, -.22], [bow, -.1]);
  const along = (u: number) => u < turn ? mid - (mid - stern) * Math.cos(u / turn * Math.PI / 2)
    : mid + (bow - mid) * (u - turn) / (1 - turn);
  // One station of the hull: where it is, how far into the bow, how far round the stern, and from which height to which.
  const stations = new Map<number, { x: number; k: number; back: number; foot: number; tall: number }>();
  function station(u: number) {
    let at = stations.get(u);
    if (!at) {
      const x = along(u), foot = keel(x);
      at = { x, k: Math.max(0, (u - turn) / (1 - turn)), back: Math.cos(Math.min(1, u / turn) * Math.PI / 2), foot, tall: rail(x) - foot };
      stations.set(u, at);
    }
    return at;
  }
  const level = (u: number, y: number) => { const { foot, tall } = station(u); return Math.max(0, Math.min(1, (y - foot) / tall)); };
  function side(u: number, t: number): Point {
    const { x, k, back, foot, tall } = station(u), up = Math.min(1, t), y = foot + tall * up;
    // The ram is a snout at the waterline, as wide as it is long.
    const snout = ram && ram * k ** 4 * Math.exp(-(((y - .22) / .2) ** 2)), rake = .24 * back * back * (1 - up);
    const full = (1 - (1 - up) ** 2.4) ** .6;
    if (!k) return [x + rake, y, beam * (1 - back * back) ** .36 * full];
    const flare = .6 * up ** .5 + .4 * up ** 1.6;
    return [x - .5 * k * k * (1 - up) ** 1.6 + 1.5 * snout, y,
      beam * (1 - k ** 3) * (full + (flare - full) * k ** 1.4) + snout * Math.sqrt(1 - k ** 6)];
  }
  // Straight out over the rail.
  function out(u: number): readonly [number, number] {
    const near = Math.max(.002, Math.min(.998, u)), a = side(near - .001, 1), b = side(near + .001, 1);
    const l = Math.hypot(b[0] - a[0], b[2] - a[2]);
    return [-(b[2] - a[2]) / l, (b[0] - a[0]) / l];
  }
  // The place along the hull that is at `x` when it is as high as `y`.
  function place(x: number, y: number) {
    let from = 0, to = 1;
    for (let i = 0; i < 24; i++) {
      const u = (from + to) / 2;
      if (side(u, level(u, y))[0] < x) from = u; else to = u;
    }
    return from;
  }
  const wide = (x: number, y: number) => { const u = place(x, y); return side(u, level(u, y))[2]; };
  // For whatever hangs on the side: facing out of the hull, its middle on the skin.
  function on(x: number, y: number, z: number, lift = 0) {
    const w = wide(x, y), e = .02;
    const n = new T.Vector3(wide(x - e, y) - wide(x + e, y), wide(x, y - e) - wide(x, y + e), 2 * e).normalize();
    return put(x + n.x * lift, y + n.y * lift, z * (w + n.z * lift), -Math.asin(n.y), Math.atan2(n.x, z * n.z));
  }
  return { rail, side, level, out, place, wide, on, along };
}
type Hull = ReturnType<typeof lofted>;

// A block of wood with its edges taken off, standing on `y`.
function block(m: Brush, paint: number, x: number, y: number, z: number, w: number, h: number, d: number,
  { r = .08, edge = .03, yaw = 0, crown = 0 } = {}) {
  const b = 1 - 2 * edge / Math.min(w, d);
  stack(m, put(x, y, z, 0, yaw), [[1, 0, paint], [1, h - edge, paint], [b, h, paint], [0, h + crown]], square(w, d, r));
}
// A flat tile with round corners, bulging a little, for windows and doors. It faces along z of its place.
function tile({ skin }: Brush, paint: number, at: T.Matrix4, w: number, h: number, r = .05, thick = .02) {
  const ring = square(w, h, r);
  skin((u, v) => { const [x, y] = ring(v); return [x * u, y * u, thick * (1 - u * u)]; }, paint, 1, 12, at, cuts);
}
// A window in its frame, with the sky in it.
function pane(m: Brush, frame: number, at: T.Matrix4, w: number, h: number, r = .05) {
  tile(m, frame, at, w + .07, h + .07, r + .03);
  tile(m, glass, at.clone().multiply(put(0, 0, .012)), w, h, r);
  m.skin((u, v) => [w * (.09 * u - .3 + .22 * v), h * (.5 * v - .22), .034], shine, 1, 1, at, undefined, true);
}
// A pennant in the skipper's colour, streaming aft from the top of its pole.
function pennant(m: Brush, color: number, trim: number, x: number, y: number, z: number, long = .66, tall = .34) {
  m.skin((u, v) => [x - long * u, y - tall / 2 - .05 * u + (v - .5) * tall * (1 - .8 * u), z + .07 * u * Math.sin(u * 7)],
    (_, v) => Math.abs(v - .5) < .17 ? trim : color, 6, 3, undefined, undefined, true);
  m.ball(brass, x, y + .05, z, .06, .06, .06);
}

// Planks side by side, or the meshes of a net, with a thin seam between each and the next: where the cuts are, and
// whether something is on a seam.
const GAP = .1;
const seams = (j: number, n: number) => j <= 0 ? 0 : j >= 2 * n - 1 ? 1 : (Math.ceil(j / 2) + (j % 2 ? -GAP : GAP)) / n;
const seam = (v: number, n: number) => Math.abs(v * n - Math.round(v * n)) < GAP && v > GAP / n && v < 1 - GAP / n;

type Trim = { rail: number; line: number; foot: number; bow?: number };
// Keel, waterline, the skipper's colour and a pale strake under the rail; planks inside, and a foredeck over the bow.
function shell(m: Brush, hull: Hull, color: number, { rail, line, foot, bow }: Trim) {
  const { side, level, out, place, wide } = hull;
  // An icebreaker's bow is plated, and its paint starts behind the plates.
  const from = (paint: number, plate = bow) => plate === undefined ? paint : (u: number) => u > .82 ? plate : paint;
  const upTo = (y: number, rise = 0) => (u: number) => Math.PI * level(u, y + rise * Math.max(0, u - .5) ** 2);
  const below = (d: number) => (u: number) => Math.PI * level(u, hull.rail(hull.along(u)) - d);
  m.body((u, angle) => { const [x, y, z] = side(u, Math.abs(angle) / Math.PI); return [x, y, Math.sign(angle) * z]; }, 21, [
    { paint: from(foot), cols: 1, until: upTo(.13, .5) },
    { paint: from(line), cols: 1, until: upTo(.185, .5) },
    { paint: from(color), cols: 3, until: below(.13) },
    { paint: cream, cols: 1 },
  ]);
  const squarish = (f: number) => Math.sign(f) * Math.abs(f) ** .6;
  // The rail goes round in one piece, from the bow by way of the stern.
  m.skin((u, v) => {
    const s = u * 2 - 1, [x, y, z] = side(Math.abs(s), 1), [ox, oz] = out(Math.abs(s)), a = (1.55 * v - .2) * Math.PI;
    const w = .06 * squarish(Math.cos(a)) - .008;
    return [x + ox * w, y + .038 * squarish(Math.sin(a)), Math.sign(s || 1) * (z + oz * w)];
  }, rail, 32, 5);
  // More cuts to the deck where the stern is round.
  const front = place(1.37, DECK), planks = 7;
  m.skin((u, v) => {
    const at = front * u ** 1.3, [x, , z] = side(at, level(at, DECK)), [ox, oz] = out(at), s = 2 * v - 1;
    return [x - ox * .03, DECK + .02 * (1 - s * s), s * (z - oz * .03)];
  }, (_, v) => seam(v, planks) ? teak : Math.floor(v * planks) % 2 ? plank : 0xf0b872, 8, planks * 2 - 1, undefined,
  (_, j) => seams(j, planks));
  for (const z of [-1, 1]) m.skin((u, v) => {
    const at = front * u, [ox, oz] = out(at), t = level(at, DECK), [x, y, w] = side(at, t + (1 - t) * v);
    return [x - ox * .045, y, z * (w - oz * .045)];
  }, cream, 12, 2, undefined, undefined, true);
  // The foredeck, and the bulkhead under its edge, which bulges aft so that it has only that one side.
  const top = place(1.33, 1.2);
  m.skin((u, v) => {
    const at = top + (.995 - top) * u, [x, y, z] = side(at, 1), s = 2 * v - 1;
    return [x, y - .01 + .03 * (1 - s * s), s * (z - .02)];
  }, plank, 5, 6);
  const [x, y] = side(top, 1);
  m.skin((u, v) => {
    const h = DECK - .02 + (y - DECK + .008) * u, s = 2 * v - 1;
    return [x + .02 - .015 * (1 - s * s), h + .03 * u * (1 - s * s), s * (wide(x, h) - .015)];
  }, cream, 3, 6);
  // The stem, from the keel by the waterline's cut to a post over the rail.
  const stem = [0, level(1, .255), .45, .7, .86, 1].map(t => { const [x, y] = side(1, t); return [x, y + .07 * t ** 8, 0] as const; });
  m.limb(rail, stem, [.03, .05, .06], { cols: 6, rows: 10 });
}
// Old tyres along the side, each on its rope.
function tyres(m: Brush, hull: Hull) {
  for (const z of [-1, 1]) for (const x of [-.95, -.05, .85]) {
    hoop(m, rubber, hull.on(x, .35, z, .035), .105, .05, 10, 5);
    const top = hull.rail(x);
    pole(m, cream, [x, top, z * (hull.wide(x, top) + .05)], [x, .43, z * (hull.wide(x, .43) + .055)], .012, .012, 4);
  }
}

// The rod stands in a brass holder beside the skipper, where either flipper reaches it. It is a mesh of its own, for a
// fish to bend.
const TIP: Point = [2.04, 2.14, .22];
const bow = (y: number, drag: number) => drag * Math.min(1, Math.max(0, (y - .84) / (TIP[1] - .84))) ** 2;
export function rod() {
  const m = model(1, true);
  stack(m, put(1, .5, .16), [[.09, 0, brass], [.09, .035, brass], [.055, .05, brass], [.05, .14, brass], [.062, .15, brass],
    [.062, .18, brass], [.03, .18]], round, 7);
  const path: Point[] = [[1.08, .84, .166], [1.15, 1.02, .17], [1.32, 1.4, .182], [1.62, 1.82, .2], TIP];
  m.limb((u: number) => Math.floor(u * 15) % 4 === 3 ? brass : u > .93 ? red : 0x26364a, path, [.03, .026, .02, .014, .01], { cols: 5, rows: 15 });
  m.limb(0xd9a066, [[.998, .6, .16], [1.05, .75, .163], [1.105, .91, .167]], [.045, .038, .045], { cols: 6, rows: 5 });
  // The reel, with its crank.
  stack(m, put(1.21, .93, .21, Math.PI / 2), [[.02, 0, brass], [.095, 0, brass], [.095, .02, red], [.066, .025, red],
    [.066, .075, red], [.095, .08, brass], [.095, .1, brass], [0, .105]], round, 10);
  pole(m, ink, [1.21, .93, .33], [1.27, .99, .33], .014, .014, 4);
  m.ball(cream, 1.275, .995, .345, .026, .026, .03);
  const mesh = m.finish(), tip = new T.Vector3(...TIP), at = mesh.geometry.getAttribute('position'), rest = at.array.slice();
  let bent = 0;
  // `drag`: how hard the line pulls, from 0 for a straight rod to 1 and a bit. Under 0 it whips back.
  function bend(drag: number) {
    if (Math.abs(drag - bent) < .003) return;
    bent = drag;
    for (let i = 0; i < at.count; i++) {
      const x = rest[3 * i]!, y = rest[3 * i + 1]!, by = bow(y, drag);
      at.setXY(i, x + .28 * by, y - .62 * by);
    }
    at.needsUpdate = true;
    tip.set(TIP[0] + .28 * drag, TIP[1] - .62 * drag, TIP[2]);
  }
  return { mesh, tip, bend };
}

function dinghy(m: Brush, hull: Hull, color: number) {
  for (const [x, w] of [[-1.24, .3], [-.16, .2]] as const) {
    const reach = Math.min(hull.wide(x - w / 2, .57), hull.wide(x + w / 2, .57)) - .03;
    block(m, teak, x, .56, 0, w, .06, 2 * reach, { r: .03, edge: .02 });
  }
  // A small outboard with a tiller.
  block(m, red, -1.73, .84, 0, .36, .27, .3, { r: .11, edge: .05, crown: .03 });
  block(m, white, -1.73, .91, 0, .375, .05, .315, { r: .11, edge: .01 });
  block(m, ink, -1.72, -.05, 0, .15, .92, .12, { r: .04 });
  pole(m, ink, [-1.6, .93, 0], [-1.16, .99, .02], .024, .032);
  m.ball(ink, -1.16, .99, .02, .034, .034, .034);
  // The oars lie along the rails in their rowlocks, blades aft.
  for (const z of [-1, 1]) {
    const a: Point = [.12, hull.rail(.12) + .06, z * (hull.wide(.12, 1) - .03)], b: Point = [-1.5, .82, z * .58];
    const at = (f: number): Point => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
    m.limb(teak, [a, at(.5), b], [.028], { cols: 6, rows: 8 });
    m.limb((u: number) => u > .62 ? white : color, [at(.8), at(1), at(1.28)], [.03, .09, .1], { cols: 8, rows: 10, flat: .25 });
    hoop(m, brass, put(...at(.3), 0, Math.PI / 2), .045, .014, 8, 4);
  }
  pole(m, teak, [-.98, .5, -.2], [-.98, 2, -.2], .035, .025);
  pennant(m, color, white, -.98, 2.02, -.2);
  hoop(m, u => (u * 4 + .25) % 1 < .5 ? red : white, put(-.98, 1.12, -.15, 0, .1), .17, .058, 16, 7);
}

export const roofOf = (hull: number) => [.52, 1.48, 1.6, 1.84, 1.9][hull]!;
// And of the foredeck, where a lookout stands.
export const bowOf = (hull: number) => [.88, .95, 1.02, 1.09, 1.05][hull]!;

// A house on deck, `long` from its front at x .04, with a roof in the skipper's colour as high as `roofOf`.
function house(m: Brush, long: number, deep: number, top: number, wall: number, skirt: number) {
  const x = .04 - long / 2, h = top - .5;
  stack(m, put(x, .5, 0), [[1, 0, skirt], [1, .28, skirt], [.985, .29, wall], [.985, h - .05, wall], [.9, h, wall], [0, h]], square(long, deep * 2, .12));
}
function roof(m: Brush, color: number, x: number, top: number, w: number, d: number, trim = color) {
  const b = 1 - .08 / d;
  stack(m, put(x, top - .11, 0), [[1, 0, trim], [1, .03, color], [1, .05, color], [b, .09, color], [0, .125]], square(w, d, .16));
}

function cutter(m: Brush, color: number) {
  const top = roofOf(1);
  house(m, 1, .44, top - .05, cream, teak);
  roof(m, color, -.46, top, 1.2, 1.1);
  for (const z of [-1, 1]) for (const x of [-.68, -.24]) pane(m, white, put(x, 1.08, z * .434, 0, z > 0 ? 0 : Math.PI), .27, .3);
  for (const z of [-.2, .2]) pane(m, white, put(.034, 1.1, z, 0, Math.PI / 2), .24, .28);
  // A small sail aft keeps its nose into the wind.
  pole(m, teak, [-1.2, .5, 0], [-1.2, 2.62, 0], .042, .028);
  pole(m, teak, [-1.17, .98, 0], [-1.95, 1.06, 0], .03, .022);
  m.skin((u, v) => {
    const w = (1 - u) * (1 - .12 * Math.sin(Math.PI * u)) + .03;
    return [-1.24 - .68 * w * v, 1.03 + 1.2 * u + .08 * v * (1 - u), .1 * Math.sin(Math.PI * v) * Math.sin(Math.PI * Math.min(1, u + .1))];
  }, u => u > .55 && u < .72 ? color : white, 12, 5, undefined, undefined, true);
  pennant(m, color, white, -1.2, 2.64, 0, .5, .28);
}

// A funnel leaning aft, in bands.
function funnel(m: Brush, paint: number, band: number, x: number, y: number, z: number, r: number, h: number) {
  stack(m, put(x, y, z, 0, 0, .13), [[r * 1.1, 0, paint], [r, h * .5, band], [r, h * .72, ink], [r, h - .04, ink],
    [r * 1.14, h - .03, ink], [r * 1.14, h, ink], [r * .8, h, 0x05080d], [0, h - .05]], round, 9);
}
// The catch in its net: a full bag with its neck tied, and two tails that did not fit.
function net(m: Brush, x: number, y: number, z: number, size: number) {
  const wide = glide([0, 0], [.08, .55], [.3, .95], [.5, 1], [.75, .62], [.9, .2], [1, .1]), rows = 6, cols = 8;
  m.skin((u, v) => {
    const j = u * (2 * rows - 1), from = seams(Math.floor(j), rows), h = from + (seams(Math.floor(j) + 1, rows) - from) * (j % 1);
    const [a, b] = round(v + h * .3), r = wide(h) * size;
    return [x + a * r, y + (h - 1) * 2.1 * size, z + b * r];
  }, (u, v) => {
    const i = Math.floor(u * (2 * rows - 1)), j = Math.floor(v * cols);
    return i % 2 || Math.abs(v * cols - Math.round(v * cols)) < GAP ? 0xe0863c : [0xb9dde4, 0x8fbccb, 0xd9eef0][(i + j) % 3]!;
  }, 2 * rows - 1, 2 * cols, undefined, (_, j) => (Math.floor(j / 2) + (j % 2 ? GAP : -GAP)) / cols);
  hoop(m, brass, put(x, y - .22 * size, z, Math.PI / 2), size * .2, size * .07, 8, 4);
  for (const [dy, yaw, roll] of [[-1.05, .4, -.95], [-1.15, Math.PI - .4, -1.3]] as const) {
    m.plate(0x5f9db3, [[0, 0], [.16, .3], [.24, .46], [0, .34], [-.24, .46], [-.16, .3]].map(([a, b]) => [a! * size * 1.3, b! * size * 1.3]),
      .02, put(x, y + dy * size, z, 0, yaw, roll).multiply(put(0, .78 * size, 0)), [0, .2 * size], 1);
  }
}

function trawler(m: Brush, color: number) {
  const top = roofOf(2);
  house(m, 1.2, .5, top - .05, cream, teak);
  roof(m, color, -.56, top, 1.4, 1.24);
  for (const z of [-1, 1]) for (const x of [-.92, -.56, -.2]) pane(m, white, put(x, 1.2, z * .494, 0, z > 0 ? 0 : Math.PI), .23, .3);
  for (const z of [-.24, .24]) pane(m, white, put(.034, 1.2, z, 0, Math.PI / 2), .3, .3);
  funnel(m, red, white, -1.02, top - .03, -.24, .16, .56);
  // The boom swings the net in over the stern.
  pole(m, teak, [-1.32, .5, 0], [-1.32, 2.62, 0], .055, .035);
  pole(m, brass, [-1.32, 1.56, 0], [-1.88, 2.3, 0], .05, .038);
  hoop(m, brass, put(-1.32, 1.58, 0, Math.PI / 2), .05, .03, 8, 4);
  m.ball(brass, -1.88, 2.3, 0, .06, .06, .06);
  pole(m, ink, [-1.32, 2.33, 0], [-1.88, 2.32, 0], .012, .012, 4);
  pole(m, ink, [-1.88, 2.28, 0], [-1.88, 1.9, 0], .014, .014, 4);
  net(m, -1.88, 1.94, 0, .28);
  pennant(m, color, white, -1.32, 2.64, 0, .5, .28);
}

function icebreaker(m: Brush, color: number, hull: Hull) {
  const top = roofOf(3);
  house(m, 1.42, .52, 1.24, white, slate);
  for (const z of [-1, 1]) for (const x of [-1.1, -.68, -.26]) pane(m, slate, put(x, .97, z * .514, 0, z > 0 ? 0 : Math.PI), .16, .16, .08);
  // The ram ends in a solid nose.
  const [x, y] = hull.side(1, hull.level(1, .24));
  m.ball(steel, x - .05, y, 0, .13, .1, .1);
  // The bridge has windows all the way round, leaning out over the deck.
  stack(m, put(-.44, 1.2, 0), [[.94, 0, color], [1, .03, color], [1, .13, glass], [1.05, .43, white], [1.05, top - 1.28]],
    square(1.02, 1.16, .16));
  for (const z of [-1, 1]) for (const x of [-.34, 0, .34]) {
    pole(m, white, [-.44 + x, 1.32, z * .58], [-.44 + x * 1.05, 1.64, z * .61], .022, .022, 4);
  }
  for (const z of [-.2, .2]) pole(m, white, [.068, 1.32, z], [.095, 1.64, z * 1.05], .022, .022, 4);
  roof(m, color, -.44, top, 1.2, 1.34);
  funnel(m, color, white, -1.2, 1.2, 0, .17, .72);
  // Radar: a bar that sweeps, on a mast over the deckhand's head, and a dome that listens.
  pole(m, slate, [-.98, 1.2, -.3], [-.98, 2.62, -.3], .055, .035);
  block(m, slate, -.9, 2.3, -.3, .3, .05, .2, { edge: .015 });
  block(m, white, -.98, 2.6, -.3, .1, .13, .7, { r: .04, edge: .03, yaw: .75 });
  block(m, red, -.98, 2.64, -.3, .11, .05, .18, { r: .04, edge: .01, yaw: .75 });
  stack(m, put(-.2, top, -.36), [[.09, 0, slate], [.09, .06, white], [.15, .12, white], [.155, .2, white], [.11, .3, white], [0, .34]],
    round, 12);
  // A searchlight over the foredeck.
  stack(m, put(.06, top + .1, .34, Math.PI / 2, Math.PI / 2), [[.05, -.1, slate], [.09, -.06, slate], [.09, .05, 0xfff3a8], [0, .08]],
    round, 9);
  pole(m, slate, [-1.62, .8, 0], [-1.78, 1.96, 0], .03, .022);
  pennant(m, color, white, -1.78, 1.96, 0, .5, .3);
}

function leviathan(m: Brush, color: number, hull: Hull) {
  const top = roofOf(4);
  stack(m, put(-.67, .5, 0), [[1, 0, teak], [1, .28, teak], [.985, .29, cream], [.985, .7, gold], [1.07, .7, gold], [1.07, .76, gold],
    [0, .77]], square(1.42, 1, .12));
  stack(m, put(-.46, 1.26, 0), [[1, 0, cream], [1, top - 1.36, cream], [.9, top - 1.3]], square(1, .84, .12));
  roof(m, color, -.46, top, 1.14, .98, gold);
  for (const z of [-1, 1]) {
    const yaw = z > 0 ? 0 : Math.PI;
    for (const x of [-1.1, -.66, -.22]) pane(m, gold, put(x, .96, z * .494, 0, yaw), .22, .26, .1);
    for (const x of [-.72, -.2]) pane(m, gold, put(x, 1.55, z * .418, 0, yaw), .26, .28, .1);
  }
  for (const z of [-.18, .18]) pane(m, gold, put(.036, 1.55, z, 0, Math.PI / 2), .2, .26, .09);
  funnel(m, color, gold, -1.2, 1.24, 0, .17, 1.05);
  funnel(m, color, gold, -.18, top, -.14, .15, .56);
  pole(m, gold, [-.7, top, -.3], [-.7, 2.8, -.3], .03, .022);
  pennant(m, color, pale, -.7, 2.82, -.3, .56, .3);
  for (const z of [-1, 1]) for (const x of [-.95, -.05, .85]) {
    stack(m, hull.on(x, .39, z).multiply(put(0, 0, 0, Math.PI / 2)), [[.12, 0, gold], [.075, .035, glass], [0, .03]], round, 8);
  }
  beast(m, color);
}
// The Leviathan itself, all gold: its head looks out over the bow and its tail stands up at the stern.
function beast(m: Brush, color: number) {
  m.limb(gold, [[1.6, .74, 0], [1.88, .98, 0], [2.02, 1.26, 0], [1.96, 1.52, 0], [2.04, 1.62, 0]], [.1, .14, .12, .11, .12], { rows: 8 });
  m.limb((u: number) => u > .8 ? pale : gold, [[1.9, 1.62, 0], [2.08, 1.65, 0], [2.24, 1.58, 0], [2.38, 1.54, 0]],
    [.12, .175, .13, .115], { cols: 9, rows: 8 });
  for (const z of [-1, 1]) {
    m.eye([2.13, 1.69, z * .142], [.45, .2, z], .046, false);
    m.limb(pale, [[2.02, 1.77, z * .08], [1.9, 1.9, z * .11], [1.74, 1.93, z * .14]], [.04, .03, .008], { cols: 5, rows: 5 });
    m.plate(color, [[0, .06], [-.18, .16], [-.34, .13], [-.25, 0], [-.3, -.12], [-.13, -.12], [0, -.06]], .025,
      put(1.98, 1.62, z * .13, 0, z * .5), [-.1, 0], 1);
    m.ball(ink, 2.355, 1.61, z * .05, .018, .018, .018);
  }
  // Its mane runs down the neck.
  for (const [x, y, roll] of [[1.84, 1.42, 1.45], [1.84, 1.2, 1.75]] as const) {
    m.plate(color, [[-.11, 0], [0, .2], [.11, 0], [0, -.06]], .035, put(x, y, 0, 0, 0, roll), [0, .03], 1);
  }
  m.limb(gold, [[-1.4, .6, 0], [-1.72, .84, 0], [-1.94, 1.14, 0], [-1.96, 1.46, 0], [-1.88, 1.7, 0]], [.17, .16, .12, .075, .05], { rows: 8 });
  m.plate((u: number) => u > .5 ? color : gold,
    [[0, -.1], [.15, .04], [.33, .28], [.36, .46], [0, .2], [-.36, .46], [-.33, .28], [-.15, .04]], .05,
    put(-1.89, 1.64, 0, 0, 0, .05), [0, .08], 2);
}

// Where each boat has its lamp: the smallest on its mast, the others under the front of the roof, over the skipper.
export const LAMPS: Point[] = [[-.7, 1.62, -.2], [.27, 1.24, .4], [.3, 1.34, .46], [.36, 1.52, .5], [.3, 1.62, .4]];
function lamp(m: Brush, hull: number) {
  const [x, y, z] = LAMPS[hull]!;
  if (hull) pole(m, brass, [x - .24, y + .2, z], [x + .01, y + .2, z], .018);
  else pole(m, teak, [-.98, 1.72, z], [x + .02, y + .23, z], .022, .018);
  hoop(m, brass, put(x, y + .16, z), .045, .012, 10, 4);
  stack(m, put(x, y, z), [[.075, -.13, brass], [.09, -.1, brass], [.07, -.085, glass], [.095, 0, glass], [.065, .08, brass], [.1, .085, brass],
    [.03, .14, brass], [0, .145]], round, 10);
}

const TRIMS: Trim[] = [
  { rail: teak, line: white, foot: ink },
  { rail: teak, line: white, foot: ink },
  { rail: teak, line: white, foot: 0x8f2a2a },
  { rail: ink, line: white, foot: ink, bow: steel },
  { rail: gold, line: gold, foot: ink },
];
export function boat(color: number, hull: number) {
  const m = model(1, true), lines = lofted(LINES[hull]!);
  shell(m, lines, color, TRIMS[hull]!);
  if (hull < 4) tyres(m, lines);
  if (hull === 0) dinghy(m, lines, color);
  else [cutter, trawler, icebreaker, leviathan][hull - 1]!(m, color, lines);
  lamp(m, hull);
  return m.finish();
}
