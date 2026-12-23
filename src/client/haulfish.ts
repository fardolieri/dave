// Whatever swims with a tail: fish, sharks, whales, rays, puffers and anglers.
import * as T from 'three';
import { glide, put, type Brush, type Point } from './haulkit';

// Draws one of them with the brush it is given, looking along +x around the origin. `c` is its colour, gold already
// when it is a golden one, and `id` its place in SPECIES.
export type Draw = (m: Brush, c: number, id: number, gold: boolean) => void;

const ink = 0x0e1a2c, white = 0xfffaf0, brass = 0xffb42e, glow = 0xfff49c, blush = 0xff8296;
// The bees' bands.
const soot = 0x2a1c12;
const pi = Math.PI, sides = [-1, 1] as const;

const mix = (a: number, b: number, f: number) => new T.Color(a).lerp(new T.Color(b), f).getHex();
// The same colour, lighter or darker by that much.
function shade(c: number, by: number) {
  const { h, s, l } = new T.Color(c).getHSL({ h: 0, s: 0, l: 0 }, T.SRGBColorSpace);
  return new T.Color().setHSL(h, by < 0 ? s * .85 : s, Math.max(.05, Math.min(.96, l + by)), T.SRGBColorSpace).getHex();
}
// A shade that shows on the colour itself: darker, or lighter where the colour is dark already.
const trim = (c: number, by = .13) => shade(c, new T.Color(c).getHSL({ h: 0, s: 0, l: 0 }, T.SRGBColorSpace).l < .42 ? by : -by);
const pale = (c: number) => mix(c, white, .82);

type Curve = (x: number) => number;
type Spot = readonly [x: number, y: number];
type Shape = {
  nose: number; tail: number; top: Curve; low: Curve; wide: Curve; round: [nose: number, tail: number];
  mid?: Curve; along?: Curve; bow?: number; square?: number;
};
// A body from its outline as seen from the side, `top` and `low` for every x, and how `wide` it is to either side.
// `round` is how far from each end it takes to close. The rings of it stand where `along` says and bow forward by
// `bow`, for stripes that follow the body. `square` above 2 makes it a box with round edges.
function torso({ nose, tail, top, low, wide, round, mid = x => (top(x) + low(x)) / 2,
  along = u => nose - (nose - tail) * (1 - Math.cos(pi * u)) / 2, bow = 0, square: q = 2 }: Shape) {
  const quarter = (d: number, r: number) => (1 - (1 - Math.max(0, Math.min(1, d / r))) ** q) ** (1 / q);
  const shut = (x: number) => Math.min(quarter(nose - x, round[0]), quarter(x - tail, round[1]));
  function point(x: number, angle: number): Point {
    const a = Math.cos(angle), b = Math.sin(angle), m = mid(x), s = shut(x) / (Math.abs(a) ** q + Math.abs(b) ** q) ** (1 / q);
    return [x, m + a * s * (a > 0 ? top(x) - m : m - low(x)), wide(x) * s * b];
  }
  // The angle at which the skin is that high.
  function angle(x: number, y: number) {
    const m = mid(x), h = (y > m ? top(x) - m : m - low(x)) * shut(x);
    const up = Math.max(-1, Math.min(1, (y - m) / Math.max(h, 1e-6)));
    return Math.atan2((1 - Math.abs(up) ** q) ** (1 / q), up);
  }
  function normal(x: number, a: number): Point {
    const e = .004, p = (dx: number, da: number) => new T.Vector3(...point(x + dx, a + da));
    const n = p(0, e).sub(p(0, -e)).cross(p(e, 0).sub(p(-e, 0))).normalize();
    return [n.x, n.y, n.z];
  }
  function on(x: number, a: number, lift = 0): Point {
    const p = point(x, a), n = normal(x, a);
    return [p[0] + n[0] * lift, p[1] + n[1] * lift, p[2] + n[2] * lift];
  }
  return {
    on, angle,
    at: (u: number, angle: number) => point(along(u) + bow * (Math.sin(pi * u) * Math.sin(angle)) ** 2, angle),
    // A place on the skin by where it is seen from the side.
    spot: (x: number, y: number, side: number, lift = 0) => on(x, angle(x, y) * side, lift),
    out: (x: number, y: number, side: number) => normal(x, angle(x, y) * side),
    // For a band of paint that ends at the height `y` gives.
    until: (y: Curve) => (u: number) => angle(along(u), y(along(u))),
  };
}
type Torso = ReturnType<typeof torso>;

// Turns what is drawn around the z axis to stand on a surface that faces along `normal`.
const facing = (at: Point, normal: Point, size: number) =>
  new T.Matrix4().lookAt(new T.Vector3(...normal), new T.Vector3(), new T.Vector3(0, 1, 0))
    .scale(new T.Vector3(size, size, size)).setPosition(...at);

// Eyes on both sides, looking out and a little ahead. Their white is a shallow cap: a whole ball of it would cost as
// much as the fish. A heavy `lid` over them, lower in front, makes a grump.
function eyes(m: Brush, t: Torso, x: number, y: number, size: number, ahead = .3, lid?: number) {
  for (const side of sides) {
    const [nx, ny, nz] = t.out(x, y, side), look: Point = [nx + ahead, ny, nz], at = t.spot(x, y, side), place = facing(at, look, size);
    m.skin((u, v) => {
      const a = 2 * pi * v, r = 1.42 * Math.sin(u * 2.2), deep = Math.cos(u * 2.2);
      return [r * Math.cos(a), 1.08 * r * Math.sin(a), (deep > 0 ? .34 : .9) * deep];
    }, white, 3, 18, place);
    const n = new T.Vector3(...look).normalize().multiplyScalar(.12 * size);
    m.eye([at[0] + n.x, at[1] + n.y, at[2] + n.z], look, size, false);
    if (lid !== undefined) m.skin((u, v) => {
      const across = 1.46 * (2 * v - 1), rim = 1.1 * Math.sqrt(1.54 ** 2 - across ** 2);
      const edge = Math.min(rim - .03, .5 - .28 * side * across), up = edge + (rim - edge) * u;
      return [across, up, .85 * Math.sqrt(Math.max(0, 1 - (across ** 2 + (up / 1.1) ** 2) / 1.54 ** 2)) - .2];
    }, lid, 3, 10, place);
  }
}

// Paint on both sides of the skin, thickest in the middle: a cheek, a spot, or a star with so many `points`.
function mark(m: Brush, t: Torso, paint: number, x: number, y: number, w: number, h = w, points = 0, lift = .012) {
  for (const side of sides) m.skin((u, v) => {
    const a = 2 * pi * v + pi / 2, r = u * (points ? 1 - .55 * Math.abs(v * 2 * points % 2 - 1) : 1);
    return t.spot(x + w * r * Math.cos(a), y + h * r * Math.sin(a), side, lift * (1 - u * u));
  }, paint, w > .06 ? 2 : 1, points ? points * 2 : w > .15 ? 16 : 12);
}
const cheeks = (m: Brush, t: Torso, c: number, x: number, y: number, size: number) =>
  mark(m, t, mix(c, blush, .75), x, y, size, size * .66);

// A line over the skin from one side of the face to the other: where it crosses the `middle`, and then on by how it is
// seen from the side. It crosses below the tip of the nose, or `over` it.
type Line = (s: number) => readonly [x: number, angle: number];
function across(t: Torso, middle: number, rest: Spot[], over = false): Line {
  const keys = [[middle, over ? 0 : pi] as const, ...rest.map(([x, y]) => [x, t.angle(x, y)] as const)];
  const all = [...keys.slice(1).reverse().map(([x, a]) => [x, over ? -a : 2 * pi - a] as const), ...keys];
  const x = glide(...all.map((k, i): [number, number] => [i, k[0]])), a = glide(...all.map((k, i): [number, number] => [i, k[1]]));
  return s => [x(s * (all.length - 1)), a(s * (all.length - 1))];
}
function stroke(m: Brush, t: Torso, paint: number, path: Line, r: number, cols = 5, rows = 16) {
  m.limb(paint, Array.from({ length: 9 }, (_, i) => t.on(...path(i / 8))), [r * .7, r, r, r * .7], { cols, rows });
}
// A patch of paint between two such lines.
function patch(m: Brush, t: Torso, paint: number, above: Line, below: Line, rows: number, cols: number, lift = .012) {
  m.skin((u, v) => {
    const [ax, aa] = above(u), [bx, ba] = below(u);
    return t.on(ax + (bx - ax) * v, aa + (ba - aa) * v, lift);
  }, paint, rows, cols);
}

// A fin with rays of a second colour running out from its root, the `hub`, and a rim of a third.
type Web = readonly [skin: number, ray: number, rim: number];
function fin(m: Brush, paint: number | Web, outline: Spot[], thick: number, hub: Spot, rows = 2, place?: T.Matrix4) {
  m.plate(typeof paint === 'number' ? paint :
    (u, v) => paint[u > .67 ? 2 : Math.floor(v * outline.length * 3) % 3 === 1 ? 1 : 0], outline, thick, place, hub, rows);
}
// One on either side, drawn as from above: x along the body and y away from it. `droop` lets them hang.
function pair(m: Brush, paint: number | Web, outline: Spot[], thick: number, [x, y, z]: Point, droop: number) {
  for (const side of sides) fin(m, paint, outline, thick, [0, 0], 2, put(x, y, z * side, side * (pi / 2 + droop)));
}

function fish(m: Brush, c: number) {
  const t = torso({
    nose: .95, tail: -.8, round: [.5, .1],
    top: glide([-.8, .13], [-.45, .36], [0, .61], [.4, .6], [.95, .42]),
    low: glide([-.8, -.11], [-.45, -.34], [0, -.57], [.4, -.56], [.95, -.4]),
    wide: glide([-.8, .07], [-.45, .26], [0, .47], [.4, .5], [.95, .4]),
  });
  const web: Web = [c, trim(c, .1), mix(c, white, .4)];
  m.body(t.at, 20, [
    { paint: trim(c, .06), cols: 2, until: t.until(glide([-.8, .06], [0, .42], [.4, .52], [.75, .62])) },
    { paint: c, cols: 4, until: t.until(glide([-.8, -.06], [-.2, -.28], [.5, -.24], [.95, .01])) },
    { paint: pale(c), cols: 3 },
  ]);
  fin(m, web, [[-.66, 0], [-.95, .3], [-1.26, .5], [-1.4, .34], [-1.3, 0], [-1.4, -.34], [-1.26, -.5], [-.95, -.3]], .06, [-.76, 0], 3);
  fin(m, web, [[.34, .5], [.18, .8], [-.12, .92], [-.46, .8], [-.56, .5], [-.1, .38]], .05, [-.05, .5], 3);
  fin(m, web, [[-.08, -.46], [-.24, -.72], [-.48, -.72], [-.54, -.5], [-.4, -.3]], .04, [-.28, -.42]);
  pair(m, web, [[.09, 0], [.05, .26], [-.16, .42], [-.32, .34], [-.2, .02]], .035, [.14, -.14, .45], .75);
  eyes(m, t, .52, .12, .105);
  cheeks(m, t, c, .62, -.15, .085);
  stroke(m, t, ink, across(t, .9, [[.86, -.15], [.76, -.11]]), .018);
}

function stripe(m: Brush, c: number, id: number) {
  const bee = id === 45, band = bee ? soot : white, ray = trim(c, .12), web: Web = [c, ray, band];
  const t = torso({
    nose: .92, tail: -.72, round: [.3, .1], bow: .16,
    top: glide([-.72, .14], [-.5, .34], [-.15, .7], [.2, .74], [.55, .45], [.92, .12]),
    low: glide([-.72, -.14], [-.5, -.34], [-.15, -.7], [.2, -.74], [.55, -.45], [.92, -.16]),
    wide: glide([-.72, .06], [-.4, .17], [.1, .3], [.5, .28], [.92, .15]),
    // Rings right at the edges of the bands.
    along: glide([0, .92], [3 / 20, .7], [6 / 20, .3], [8 / 20, .15], [11 / 20, -.1],
      [14 / 20, -.3], [17 / 20, -.52], [19 / 20, -.64], [1, -.72]),
  });
  const banded = [[6, 8], [11, 14], [17, 19]] as const;
  m.body(t.at, 20, [{ paint: u => banded.some(([from, to]) => u * 20 > from && u * 20 < to) ? band : c, cols: 8 }]);
  for (const up of [1, -1]) fin(m, web, ([[.4, .52], [.18, .82], [-.16, 1.02], [-.76, 1.1], [-.78, .9], [-.54, .34], [0, .5]] as Spot[])
    .map(([x, y]) => [x, y * up]), .045, [-.1, .55 * up], 3);
  fin(m, web, [[-.6, 0], [-.86, .28], [-1.16, .44], [-1.24, .3], [-1.12, 0], [-1.24, -.3], [-1.16, -.44], [-.86, -.28]], .05, [-.7, 0], 3);
  pair(m, [c, ray, ray], [[.07, 0], [.04, .22], [-.13, .36], [-.28, .28], [-.18, .02]], .03, [.16, -.12, .28], .7);
  eyes(m, t, .54, .12, .095);
  if (bee) for (const side of sides) {
    m.limb(band, [[.46, .5, side * .05], [.56, .74, side * .12], [.76, .86, side * .2]], [.022], { cols: 5, rows: 7 });
    m.ball(band, .77, .87, side * .205, .035, .035, .035);
  }
  stroke(m, t, ink, across(t, .87, [[.83, -.1], [.75, -.06]]), .016);
}

function shark(m: Brush, c: number) {
  const t = torso({
    nose: 1.2, tail: -.92, round: [.24, .1],
    top: glide([-.92, .12], [-.5, .24], [0, .42], [.45, .42], [.85, .26], [1.2, .08]),
    low: glide([-.92, -.06], [-.5, -.18], [0, -.38], [.45, -.42], [.85, -.24], [1.2, -.08]),
    wide: glide([-.92, .05], [-.5, .18], [0, .37], [.45, .42], [.85, .3], [1.2, .1]),
    mid: glide([-.92, .03], [0, 0], [.6, 0], [1.2, .02]),
  });
  const dark = trim(c, .08);
  m.body(t.at, 22, [
    { paint: c, cols: 5, until: t.until(glide([-.92, -.02], [-.4, -.06], [.1, -.14], [.6, -.02], [1.2, .02])) },
    { paint: pale(c), cols: 4 },
  ]);
  fin(m, c, [[-.8, .1], [-1, .36], [-1.3, .74], [-1.18, .22], [-1.08, .02], [-1.2, -.38], [-.98, -.24], [-.8, -.04]], .06, [-.9, .04], 3);
  fin(m, dark, [[.26, .34], [.08, .62], [-.18, .94], [-.2, .62], [-.22, .28], [0, .26]], .07, [0, .4]);
  fin(m, dark, [[-.42, .18], [-.64, .38], [-.64, .14]], .04, [-.55, .2]);
  pair(m, dark, [[.16, -.04], [.08, .3], [-.24, .66], [-.24, .3], [-.18, -.04]], .06, [.14, -.16, .3], .6);
  // The grin: dark, with a row of teeth along its upper edge.
  const lip = across(t, 1.02, [[.88, -.17], [.7, -.14], [.5, -.05]]);
  const jaw = across(t, .84, [[.74, -.34], [.6, -.25], [.5, -.05]]);
  patch(m, t, 0x5a1a2c, lip, jaw, 20, 3);
  patch(m, t, 0xffffff, lip, s => {
    const f = .12 + .6 * (1 - Math.abs(s * 20 % 2 - 1)), [ax, aa] = lip(s), [bx, ba] = jaw(s);
    return [ax + (bx - ax) * f, aa + (ba - aa) * f];
  }, 20, 1, .02);
  for (const side of sides) for (let i = 0; i < 3; i++) {
    const x = .24 - i * .1;
    m.limb(trim(c, .2), [t.spot(x + .03, .14, side), t.spot(x, .02, side), t.spot(x + .03, -.1, side)], [.014],
      { cols: 4, rows: 5 });
  }
  eyes(m, t, .72, .09, .1);
}

function whale(m: Brush, tint: number, id: number, gold: boolean) {
  const narwhal = id === 13, sky = id === 29, orca = id === 53;
  const c = orca && !gold ? shade(tint, -.24) : tint;
  const t = torso({
    nose: 1.05, tail: -1.12, round: [.7, .08],
    top: glide([-1.12, .64], [-.85, .4], [-.5, .4], [0, .62], [.45, .7], [1.05, .6]),
    low: glide([-1.12, .5], [-.85, .14], [-.5, -.18], [0, -.52], [.45, -.62], [1.05, -.52]),
    wide: glide([-1.12, .06], [-.85, .15], [-.5, .36], [0, .62], [.45, .7], [1.05, .58]),
    mid: glide([-1.12, .57], [-.85, .27], [-.5, .11], [0, .05], [.45, 0], [1.05, -.08]),
  });
  // The mouth runs along the edge of the pale throat. An orca's white licks up its flank.
  const seam = orca ? glide([-1.12, .5], [-.75, .12], [-.42, .2], [-.12, -.3], [.4, -.24], [.8, -.18], [1.05, -.08])
    : glide([-1.12, .5], [-.5, 0], [0, -.26], [.4, -.24], [.8, -.18], [1.05, -.08]);
  const edge = t.until(seam), belly = orca ? white : pale(c), groove = mix(c, white, .55);
  m.body(t.at, 22, [
    { paint: c, cols: 6, until: edge },
    { paint: (u, v) => !orca && u < .5 && Math.floor((v * pi - edge(u)) / (pi - edge(u)) * 7) % 2 ? groove : belly, cols: 7 },
  ]);
  // The flukes stand up on the tail and spread like a leaf.
  for (const side of sides) fin(m, c, [[.1, -.02], [.05, .26], [-.12, .56], [-.36, .74], [-.34, .3], [-.24, -.02]], .055, [-.08, .05], 2,
    put(-1.04, .56, 0, 0, 0, -.9).multiply(put(0, 0, 0, side * (pi / 2 - .35))));
  pair(m, trim(c, .07), [[.16, -.04], [.14, .3], [-.06, .74], [-.22, .74], [-.22, .3], [-.14, -.04]], .06, [.12, -.24, .5], .6);
  const mouth = across(t, 1.049, [...[1, .87, .72].map((x): Spot => [x, seam(x)]), [.56, seam(.56) + .06]]);
  stroke(m, t, mix(c, ink, .7), mouth, .016, 5, 20);
  eyes(m, t, .66, .08, .085);
  if (orca) {
    mark(m, t, white, .42, .26, .2, .11);
    fin(m, c, [[.2, .5], [.06, .9], [-.14, 1.24], [-.22, 1.2], [-.2, .8], [-.26, .46]], .06, [-.02, .6]);
  } else if (narwhal) {
    // The tusk is drawn round and round, so its stripes wind up it.
    m.skin((u, v) => {
      const a = 2 * pi * (v + 2.2 * u), r = .075 * (1 - u) ** .8;
      return [.9 + .95 * u, .18 + .3 * u + r * Math.cos(a), r * Math.sin(a)];
    }, (_, v) => v * 2 % 1 < .5 ? 0xfff1ca : 0xe9b872, 14, 8);
  } else {
    m.ball(trim(c, .07), .3, .665, 0, .11, .04, .1);
    m.ball(mix(c, ink, .7), .3, .69, 0, .05, .022, .045);
  }
  if (sky) for (const [x, y, r] of [[.3, .46, .13], [-.02, .36, .09], [-.3, .26, .11], [-.56, .24, .07], [-.8, .3, .055]] as const)
    mark(m, t, gold ? white : 0xffd34d, x, y, r, r, 5, .02);
}

function ray(m: Brush, c: number, id: number, gold: boolean) {
  const queen = id === 48;
  // The back and both wings are one surface, drawn from one tip to the other. It banks as in a turn, so that whoever
  // looks from the side sees its back and not an edge.
  const front = glide([0, .6], [.2, .58], [.38, .42], [.8, .2], [1.1, -.12], [1.32, -.54]);
  const back = glide([0, -.6], [.2, -.54], [.6, -.4], [.95, -.4], [1.32, -.56]);
  const thick = glide([0, .3], [.2, .27], [.42, .12], [.8, .06], [1.32, .005]);
  const arch = glide([0, 0], [.4, .02], [.8, .1], [1.32, .06]);
  const [cos, sin] = [Math.cos(.45), Math.sin(.45)];
  const bank = ([x, y, z]: Point): Point => [x, y * cos - z * sin, y * sin + z * cos];
  const at = (z: number, angle: number, lift = 0): Point => {
    const w = Math.abs(z), a = front(w), b = back(w);
    return bank([(a + b) / 2 + (a - b) / 2 * Math.sin(angle), arch(w) + thick(w) * Math.cos(angle) + lift, z]);
  };
  // A place on its back, or on its belly.
  const on = (x: number, z: number, lift = 0, belly = false) => {
    const w = Math.abs(z), a = front(w), b = back(w), angle = Math.asin(Math.max(-1, Math.min(1, (2 * x - a - b) / (a - b))));
    return belly ? at(z, pi - angle, -lift) : at(z, angle, lift);
  };
  // An oval painted there, `long` along the body and `wide` across.
  const spot = (paint: number, x: number, z: number, long: number, wide: number, belly = false) => m.skin((u, v) => {
    const a = 2 * pi * v;
    return on(x + long * u * Math.cos(a), z + wide * u * Math.sin(a), .01 * (1.1 - u * u), belly);
  }, paint, Math.min(long, wide) > .05 ? 2 : 1, 12);
  const span = (u: number) => -1.32 * Math.cos(pi * u) * (1 - .2 * Math.sin(pi * u) ** 2);
  const dark = trim(c);
  m.body((u, a) => at(span(u), a), 28, [
    { paint: (u, v) => queen && Math.abs(span(u)) < .5 && Math.floor(v / .4 * 5) % 2 ? soot : c, cols: 5, until: () => pi * .4 },
    { paint: dark, cols: 1, until: () => pi * .54 },
    { paint: pale(c), cols: 4 },
  ]);
  m.limb(dark, [[-.5, .02, 0], [-.85, .06, 0], [-1.08, .15, 0], [-1.28, .3, 0]], [.075, .04, .022, .012], { cols: 6, rows: 12 });
  for (const side of sides) {
    const horn: Point[] = [[.4, -.01, side * .22], [.64, -.02, side * .29], [.8, -.04, side * .25], [.88, -.06, side * .17]];
    m.limb(c, horn.map(bank), [.12, .11, .075, .02], { cols: 7, rows: 9 });
    m.eye(on(.33, side * .33, -.02), bank([.35, .75, side]), .09);
    if (!queen) for (const [x, z, r] of [[.02, .3, .085], [-.2, .2, .06], [-.12, .5, .065], [.1, .56, .045], [-.3, .4, .04]] as const)
      spot(mix(c, white, .6), x, side * z, r, r);
    // Gills.
    for (let i = 0; i < 3; i++) spot(mix(c, white, .35), .2 - i * .11, side * (.2 - i * .02), .018, .08, true);
  }
  if (queen) {
    const [x, y, z] = on(.16, 0);
    m.skin((u, v) => {
      const a = 2 * pi * v, r = .13 + .03 * u;
      return [r * Math.cos(a), -.03 + u * (.12 + .11 * Math.abs(v * 10 % 2 - 1)), r * Math.sin(a)];
    }, gold ? white : 0xffe27a, 1, 20, put(x, y, z, .45), undefined, true);
    m.ball(0xd2203f, x, y + .05, z + .02, .129, .07, .129, 0, 0, .45);
  }
  // It smiles below the edge.
  m.limb(ink, [-.17, -.09, 0, .09, .17].map(z => bank([.585 - z * z, -.05 + 1.6 * z * z, z])), [.012, .018, .018, .012], { cols: 5, rows: 10 });
}

function puff(m: Brush, c: number, id: number) {
  const salt = id === 61, r = .78;
  const t = torso({ nose: r, tail: -r, round: [r, r], top: () => r, low: () => -r, wide: () => r, square: salt ? 5 : 2 });
  const ray = trim(c, .1), web: Web = [c, ray, ray], edge = glide([-r, -.3], [0, -.24], [r, -.12]);
  m.body(t.at, 16, [{ paint: c, cols: 5, until: t.until(edge) }, { paint: pale(c), cols: 4 }]);
  // Spikes all round, but for the face and where the fins are.
  const n = 49, tip = id === 11 ? 0xa9dcff : white;
  for (let i = 0; i < n; i++) {
    const y = 1 - (2 * i + 1) / n, a = i * 2.39996, w = Math.sqrt(1 - y * y);
    const x = w * Math.cos(a), z = w * Math.sin(a);
    const face = x > .62 && y > -.55 && y < .66 || Math.hypot(x - .67, y - .2) < .36;
    if (face || x < -.93 || Math.abs(z) > .85 && y < .1 || id === 16 && y > .8) continue;
    const side = z < 0 ? -1 : 1, low = y * r < edge(x * r);
    m.skin((u, v) => {
      const s = .075 * (1 - u) ** 1.5, b = 2 * pi * v;
      return [s * Math.cos(b), s * Math.sin(b), -.03 + .22 * u];
    }, u => low ? white : u > .5 ? tip : c, 2, 5, facing(t.spot(x * r, y * r, side), t.out(x * r, y * r, side), 1));
  }
  fin(m, web, [[-.7, 0], [-.92, .18], [-1.14, .26], [-1.2, 0], [-1.14, -.26], [-.92, -.18]], .05, [-.76, 0]);
  pair(m, web, [[.09, 0], [.08, .2], [-.08, .3], [-.22, .22], [-.12, 0]], .035, [.06, -.06, .76], .5);
  eyes(m, t, .52, .16, .105);
  cheeks(m, t, c, .58, -.14, .1);
  if (id === 11) {
    // A snowball has a carrot for a nose, and a smile of coal.
    m.cone(0xff8a1f, .96, .02, 0, .1, .48, .1, -pi / 2);
    for (let i = -2; i <= 2; i++) m.dome(ink, t.on(.72 - .02 * i * i, pi - .45 * i), t.on(.72, pi - .45 * i), .035, .035, .02);
  } else {
    m.dome(mix(c, 0xff5d73, .7), [r - .015, -.06, 0], [1, -.08, 0], .1, .078, .05);
    m.dome(0x4a1526, [r + .02, -.06, 0], [1, -.08, 0], .055, .036, .025);
  }
  if (id === 16) {
    // Butter on a hot potato, running down its sides.
    m.skin((u, v) => {
      const a = 2 * pi * v, w = u * (.5 + .11 * Math.sin(4 * a + 1));
      const h = Math.sqrt(1 - w * w) * (r + .03 * Math.sqrt(1 - u ** 4));
      return [w * r * Math.cos(a), h, w * r * Math.sin(a)];
    }, 0xffdf5e, 3, 16);
    m.box(0xfff3b0, .02, r + .06, 0, .3, .14, .28, .06, .5);
  }
}

function angler(m: Brush, c: number, id: number) {
  const t = torso({
    nose: 1.02, tail: -.85, round: [.34, .12],
    top: glide([-.85, .2], [-.4, .56], [.05, .74], [.45, .56], [.8, .08], [1.02, -.16]),
    low: glide([-.85, -.16], [-.4, -.5], [.1, -.72], [.6, -.74], [1.02, -.56]),
    wide: glide([-.85, .1], [-.4, .42], [.1, .66], [.6, .66], [1.02, .5]),
    mid: glide([-.85, 0], [.1, -.1], [.6, -.32], [1.02, -.38]),
  });
  const ray = trim(c, .12), web: Web = [c, ray, ray];
  m.body(t.at, 22, [
    { paint: c, cols: 6, until: t.until(glide([-.85, -.1], [0, -.34], [.5, -.44], [1.02, -.38])) },
    { paint: mix(c, white, .55), cols: 3 },
  ]);
  // The mouth opens upwards, between the forehead and a lower lip with the teeth in it.
  const gum = across(t, .68, [[.61, .24], [.53, .1], [.45, -.1], [.38, -.3]], true);
  const lip = across(t, .92, [[.86, -.1], [.68, -.22], [.38, -.3]], true);
  patch(m, t, 0x2a0f22, gum, lip, 14, 4);
  stroke(m, t, shade(c, .07), lip, .08, 6, 16);
  for (const [s, tall] of [[.17, .2], [.28, .15], [.39, .3], [.56, .18], [.7, .28], [.83, .18]] as const) {
    const [x, y, z] = t.on(...lip(s), .02);
    m.cone(white, x, y + tall / 2, z, .07, tall, .07);
  }
  fin(m, web, [[-.72, 0], [-.92, .3], [-1.2, .42], [-1.32, 0], [-1.2, -.42], [-.92, -.3]], .06, [-.8, 0]);
  pair(m, web, [[.09, 0], [.08, .24], [-.1, .38], [-.28, .28], [-.16, 0]], .04, [-.1, -.3, .56], .5);
  eyes(m, t, .3, .34, .1, .35, trim(c, .06));
  m.limb(trim(c, .16), [[.2, .6, 0], [.22, .98, 0], [.6, 1.2, 0], [1, 1.1, 0], [1.12, .9, 0]], [.05, .03, .026], { cols: 6, rows: 12 });
  // What it fishes with: a light, a bolt for the fork lightning, and the ferryman's lantern.
  if (id === 71) {
    fin(m, 0xffe23d, [[1.15, .96], [.95, .62], [1.09, .64], [1.02, .34], [1.29, .72], [1.14, .7], [1.26, .96]], .06, [1.12, .67]);
  } else if (id === 91) {
    m.tube(glow, 1.13, .68, 0, .11, .24, .11);
    m.tube(brass, 1.13, .55, 0, .14, .05, .14);
    m.cone(brass, 1.13, .86, 0, .16, .13, .16);
    for (let i = 0; i < 4; i++) {
      const a = i * pi / 2 + .4;
      m.box(brass, 1.13 + .115 * Math.cos(a), .68, .115 * Math.sin(a), .025, .26, .025, 0, -a);
    }
  } else {
    m.ball(glow, 1.13, .79, 0, .13, .13, .13);
    m.dome(0xffffff, [1.18, .85, .08], [.4, .6, .6], .045, .035, .015);
  }
}

export const FISH = { fish, stripe, shark, whale, ray, puff, angler } satisfies Record<string, Draw>;
