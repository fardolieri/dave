// Whoever drifts by (core/hauldrift.ts), and what they toss. Each is built looking along +x with the water at y = 0, its
// good side towards +z, and is a single draw. The gifts stand on y = 0, to be put on top of whatever is there.
import * as T from 'three';
import { glide, hoop, matte, model, pole, put, stack, type Brush, type Paint, type Point } from './haulkit';

const ink = 0x14283d, white = 0xfffaf0, brass = 0xffb42e, orange = 0xff8a26, yellow = 0xffd92e, blush = 0xff9fb0;

// A round head turned by `yaw` towards whoever watches. `on`: a place on it, by how far round from the middle of the
// face and how far up, and which way is out from there.
function head({ ball }: Brush, color: number, [x, y, z]: Point, [w, h, d]: Point, yaw: number) {
  ball(color, x, y, z, w, h, d);
  return (round: number, up: number, lift = 0): { at: Point; out: Point } => {
    const a = yaw + round, dx = Math.cos(up) * Math.cos(a), dy = Math.sin(up), dz = Math.cos(up) * Math.sin(a);
    const n = Math.hypot(dx / w, dy / h, dz / d);
    return { at: [x + dx * (w + lift), y + dy * (h + lift), z + dz * (d + lift)], out: [dx / w / n, dy / h / n, dz / d / n] };
  };
}
type On = ReturnType<typeof head>;
// Two eyes, two cheeks and a smile.
function face(m: Brush, on: On, { apart = .42, up = .16, size = .06, white: whites = false, smile = ink, wide = .3, low = -.34 }) {
  for (const side of [-1, 1]) {
    const eye = on(side * apart, up), cheek = on(side * apart * 1.6, up - .34);
    m.eye(eye.at, eye.out, size, whites);
    m.dome(blush, cheek.at, cheek.out, size * .95, size * .62, size * .24);
  }
  m.limb(smile, [-1, -.5, 0, .5, 1].map(f => on(f * wide, low + .12 * f * f, .004).at), [size * .16, size * .24, size * .16], { cols: 5, rows: 10 });
}

function duckling({ ball, eye }: Brush, x: number, y: number, z: number, size: number) {
  ball(yellow, x, y + .55 * size, z, size, .62 * size, .74 * size);
  ball(yellow, x + .5 * size, y + 1.36 * size, z + .1 * size, .56 * size, .54 * size, .54 * size);
  ball(orange, x + 1.05 * size, y + 1.28 * size, z + .22 * size, .3 * size, .12 * size, .24 * size, 0, -.4);
  eye([x + .82 * size, y + 1.5 * size, z + .5 * size], [.5, .1, .8], .1 * size, false);
}

// A flat piece of folded paper from the edge between `a` and `b` to the one between `d` and `c`, or to a corner. It is
// seen from both sides.
const sheet = ({ skin }: Brush, paint: Paint, a: Point, b: Point, c: Point, d = c) => {
  const mix = (p: readonly number[], q: readonly number[], f: number) => p.map((x, i) => x + (q[i]! - x) * f);
  skin((u, v) => mix(mix(a, b, v), mix(d, c, v), u) as unknown as Point, paint, typeof paint === 'number' ? 1 : 9, 1, undefined, undefined, true);
};
// Yesterday's paper, in columns too small to read.
const news: Paint = u => Math.floor(u * 9) % 2 ? 0xdad5c8 : 0xfffdf4;
// The boat every child can fold, or the hat it is upside down on nobody's head. `long`, `high` and `wide` are halves.
function paperBoat(m: Brush, long: number, high: number, wide: number, peak: number) {
  for (const side of [-1, 1]) {
    const mid: Point = [0, high * .8, side * wide];
    sheet(m, 0xfffdf4, [-long, high, 0], [-long * .5, 0, side * wide * .3], mid);
    sheet(m, news, [-long * .5, 0, side * wide * .3], [long * .5, 0, side * wide * .3], mid);
    sheet(m, 0xf4efe2, [long * .5, 0, side * wide * .3], [long, high, 0], mid);
    sheet(m, news, [-long * .5, high * .55, side * wide * .45], [long * .5, high * .55, side * wide * .45], [0, peak, 0]);
  }
  sheet(m, 0xf4efe2, [-long * .5, 0, -wide * .3], [-long * .5, 0, wide * .3], [long * .5, 0, wide * .3], [long * .5, 0, -wide * .3]);
}

function bathtub(m: Brush) {
  const { ball, cone, dome, limb, skin } = m;
  const pink = 0xff86a8, foam = [0xffffff, 0xe9f6ff, 0xf8feff], cat = 0xffa13d, stripe = 0xe06a14;
  // A tub with a rolled rim, higher at the back.
  const rim = glide([-1, .16], [-.3, .03], [1, 0]);
  const out = glide([0, .6], [.3, .84], [.62, .96], [.8, 1.04], [.88, 1.07], [.94, 1.03], [1, .95]), up = glide([0, -.16], [.3, .04], [.62, .4], [.8, .56], [.88, .62], [.94, .66], [1, .62]);
  skin((u, v) => {
    const a = 2 * Math.PI * v, x = Math.cos(a);
    return [x * out(u), up(u) + rim(x) * u * u, Math.sin(a) * out(u) * .56];
  }, u => u > .74 ? white : pink, 14, 30);
  for (const [x, z] of [[-.62, 1], [.62, 1], [-.62, -1], [.62, -1]] as const) {
    ball(brass, x, .05, z * .42, .13, .12, .1);
    ball(brass, x * 1.12, -.06, z * .5, .1, .07, .09);
  }
  for (let i = 0; i < 24; i++) {
    const a = i * 2.4, r = Math.sqrt((i + .5) / 24), x = .86 * r * Math.cos(a), z = .45 * r * Math.sin(a), s = .13 + .06 * Math.sin(i * 7);
    ball(foam[i % 3]!, x, .64 + rim(x) * .7 + .05 * Math.sin(i * 5), z, s, s * .9, s);
  }
  // More of it where it runs over, and one bubble that got away.
  for (const [x, y, s] of [[.42, .56, .12], [.56, .47, .09], [.36, .42, .07], [-.5, .6, .1]] as const) ball(0xffffff, x, y, .56, s, s, s * .7);
  ball(cat, -.16, .74, 0, .33, .36, .29);
  dome(white, [.02, .78, .2], [.55, .1, .8], .17, .2, .08);
  const on = head(m, cat, [-.1, 1.27, .05], [.37, .32, .35], .5);
  for (const side of [-1, 1]) {
    const ear = on(side * .62, .86, -.04).at;
    cone(cat, ear[0], ear[1] + .07, ear[2], .13, .27, .1, 0, 0, side * .2);
    cone(blush, ear[0] + .035, ear[1] + .05, ear[2] + .035, .075, .19, .06, 0, 0, side * .2);
    const jowl = on(side * .15, -.24, -.015);
    dome(white, jowl.at, jowl.out, .095, .075, .05);
    // Whiskers.
    for (const lift of [-.03, .05]) {
      const a = on(side * .34, -.2 + lift, .01).at, b = on(side * .85, -.16 + 3 * lift, .16).at;
      limb(white, [a, b], [.009], { cols: 4, rows: 2 });
    }
    // Paws over the edge.
    ball(cat, .2 + side * .15, .73, .5, .1, .085, .11);
    ball(white, .2 + side * .15, .7, .575, .085, .07, .06);
  }
  face(m, on, { apart: .4, up: .12, size: .062, wide: .2, low: -.42 });
  const nose = on(0, -.1, .03);
  dome(0xff6f8f, nose.at, nose.out, .042, .03, .03);
  for (const i of [-1, 0, 1]) {
    const mark = on(i * .2, .72 - .06 * Math.abs(i), -.004);
    dome(stripe, mark.at, mark.out, .028, .1, .016);
  }
  limb((u: number) => u > .78 ? white : Math.floor(u * 9) % 2 ? stripe : cat, [[-.55, .62, .02], [-.8, .98, .06], [-.72, 1.32, .1], [-.88, 1.6, .12], [-1.04, 1.62, .1]], [.075, .085, .08, .07], { rows: 26 });
  duckling(m, .55, .7, .2, .17);
  // The shower is the mast. It has been dripping since they left.
  limb(brass, [[.93, .5, -.16], [.95, 1.3, -.16], [.92, 1.9, -.16], [.68, 2.12, -.12], [.44, 2, -.06]], [.035, .035, .035, .035], { rows: 26 });
  cone(brass, .4, 1.9, -.05, .17, .17, .17, -.25);
  for (let i = 0; i < 5; i++) ball(0x8be0ff, .36 - .03 * i, 1.72 - .17 * i, -.05 + .05 * Math.sin(i * 9), .024, .045, .024);
}

function sheep(m: Brush) {
  const { ball, cone, dome, limb } = m;
  const wool = [0xfff6e4, 0xffffff, 0xf4e8d2], dark = 0x51405c;
  ball(0xfff1da, 0, .52, 0, .5, .4, .38);
  for (let i = 0; i < 24; i++) {
    const y = 1 - 2 * (i + .5) / 24, r = Math.sqrt(1 - y * y), a = i * 2.4, s = .165 + .03 * Math.sin(i * 5);
    ball(wool[i % 3]!, .5 * r * Math.cos(a), .53 + .37 * y, .38 * r * Math.sin(a), s, s, s);
  }
  for (const [x, z, kick] of [[.27, .18, .1], [.27, -.18, -.08], [-.27, .18, -.12], [-.27, -.18, .06]] as const) {
    limb(dark, [[x, .25, z], [x + kick * .5, .04, z], [x + kick, -.15, z]], [.06, .055, .065], { cols: 7 });
  }
  ball(wool[1]!, -.63, .6, 0, .1, .1, .1);
  const on = head(m, dark, [.58, .74, .16], [.23, .27, .22], .62);
  for (const side of [-1, 1]) {
    const ear = on(side * 1.25, .4, .06).at;
    ball(dark, ear[0], ear[1], ear[2], .09, .055, .13, 0, 0, side * .5);
  }
  for (let i = 0; i < 7; i++) {
    const tuft = on(i * .9, i ? 1.02 : 1.5, .015).at;
    ball(wool[i % 3]!, tuft[0], tuft[1], tuft[2], .1, .09, .1);
  }
  face(m, on, { apart: .5, up: .12, size: .05, white: true, smile: 0xffd8c8, wide: .3, low: -.45 });
  // One big bunch of balloons, tied round the middle.
  const bunch = [[0xff4d5e, -.42, 1.86, .06], [0xffc62e, .08, 2.16, -.1], [0x35b8ff, .5, 1.8, -.04], [0xff7fc0, .06, 1.68, .28], [0x4fdc8a, -.1, 1.72, -.36]] as const;
  for (const [c, x, y, z] of bunch) {
    ball(c, x, y, z, .28, .335, .28);
    cone(c, x, y - .36, z, .05, .08, .05);
    dome(white, [x + .08, y + .16, z + .21], [.3, .5, .8], .045, .075, .02, .5);
    pole(m, white, [x, y - .38, z], [0, .92, 0], .009, .009, 4);
  }
}

function snail(m: Brush) {
  const { ball, cone, dome, limb, skin } = m;
  const skinTone = 0xffc58a, china = 0xf6fbff, blue = 0x2f7fe0;
  // It goes to sea on its own saucer.
  stack(m, put(0, 0, 0, 0, 0, 0, [1.12, 1, .78]), [[.5, -.05, china], [.86, .03, blue], [.93, .07, china], [1, .13, china], [.95, .13, china], [.6, .06, china], [0, .05, china]], undefined, 30);
  limb(skinTone, [[-.95, .12, 0], [-.5, .16, 0], [.1, .17, 0], [.56, .24, .02], [.74, .5, .06], [.76, .78, .1]], [.05, .16, .19, .19, .15, .15], { rows: 26, cols: 12 });
  const on = head(m, skinTone, [.79, .9, .12], [.22, .2, .21], .72);
  face(m, on, { apart: .5, up: -.02, size: .001, smile: 0xa34c36, wide: .42, low: -.28 });
  for (const side of [-1, 1]) {
    const from = on(side * .6, .8, -.03).at, to: Point = [from[0] + .1, from[1] + .3, from[2] + side * .07];
    limb(skinTone, [from, [from[0] + .02, from[1] + .16, from[2] + side * .02], to], [.045, .035, .045], { cols: 7 });
    ball(skinTone, ...to, .085, .085, .085);
    m.eye([to[0] + .035, to[1] + .01, to[2] + .06], [.62, .05, .76], .058);
    const cheek = on(side * .72, -.22);
    dome(blush, cheek.at, cheek.out, .055, .036, .014);
  }
  // The pot is the shell: spout behind, handle in front.
  const belly = glide([0, .28], [.12, .42], [.45, .58], [.72, .48], [.9, .28], [1, .22]);
  skin((u, v) => { const a = 2 * Math.PI * v, r = belly(u); return [-.22 + r * Math.cos(a), .24 + .84 * u, r * Math.sin(a)]; },
    u => u < .1 || u > .84 && u < .92 ? blue : china, 18, 24);
  stack(m, put(-.22, 1.06, 0), [[.25, 0, blue], [.24, .04, china], [.17, .11, china], [.06, .14, china], [0, .14, china]], undefined, 18);
  ball(blue, -.22, 1.25, 0, .075, .075, .075);
  limb(china, [[-.62, .52, 0], [-.86, .6, 0], [-.94, .82, 0], [-1.1, 1.02, 0]], [.13, .1, .075, .07], { rows: 18, cols: 10 });
  cone(blue, -1.115, 1.03, 0, .075, .05, .075, .62);
  hoop(m, blue, put(.32, .72, 0), .22, .045, 20, 8);
  // A big flower with its petals on the side one sees.
  for (let i = 0; i < 6; i++) {
    const a = i * Math.PI / 3;
    dome(blue, [-.22 + .16 * Math.cos(a), .66 + .15 * Math.sin(a), .55 - .02 * Math.abs(Math.sin(a))], [0, .06, 1], .075, .075, .025);
  }
  dome(brass, [-.22, .66, .565], [0, .05, 1], .075, .075, .035);
  for (const [i, s] of [.09, .12, .15].entries()) ball(white, -1.18 - .1 * i, 1.2 + .2 * i, .04 * i, s, s, s);
}

function frog(m: Brush) {
  const { ball, dome, limb, skin } = m;
  const green = 0x5fcf4a, belly = 0xeaf7b0, red = 0xff4654;
  paperBoat(m, 1.2, .5, .52, 1.16);
  // It sits in the bow, in front of the fold.
  ball(green, .52, .55, .12, .27, .3, .25);
  dome(belly, [.64, .52, .3], [.62, .05, .78], .17, .22, .06);
  const on = head(m, green, [.55, .95, .17], [.33, .23, .3], .8);
  for (const side of [-1, 1]) {
    const lid = on(side * .62, .78, -.02).at;
    ball(green, lid[0], lid[1] + .03, lid[2], .125, .13, .125);
    m.eye([lid[0] + .06, lid[1] + .055, lid[2] + .075], [.62, .12, .78], .075);
    const cheek = on(side * .8, -.12);
    dome(blush, cheek.at, cheek.out, .065, .042, .014);
    // A nostril each.
    const nose = on(side * .1, .2);
    dome(0x2f8a2a, nose.at, nose.out, .013, .013, .008);
    limb(green, [[.52 + side * .1, .42, .12 + side * .22], [.68, .4, .16 + side * .3], [.66, .5, .2 + side * .34]], [.075, .06, .055], { cols: 7 });
  }
  limb(0x1f5f24, [-1, -.5, 0, .5, 1].map(f => on(f * .78, -.26 + .24 * f * f, .004).at), [.012, .018, .012], { cols: 5, rows: 14 });
  // An umbrella, for it is wet out here.
  limb(green, [[.36, .66, .2], [.2, .74, .34], [.08, .9, .3]], [.06, .05, .065], { cols: 7 });
  pole(m, brass, [.08, .7, .3], [.02, 1.95, .2], .024);
  limb(brass, [[.08, .72, .3], [.09, .6, .32], [.16, .56, .36], [.2, .63, .38]], [.026], { cols: 6 });
  const wide = .82;
  skin((u, v) => {
    const a = 2 * Math.PI * v, scallop = 1 - .07 * u * Math.abs(Math.sin(4 * a));
    return [.02 + wide * Math.sin(u * 1.35) * scallop * Math.cos(a), 1.98 - .5 * (1 - Math.cos(u * 1.35)) - .05 * u * Math.abs(Math.sin(4 * a)), .2 + wide * Math.sin(u * 1.35) * scallop * Math.sin(a)];
  }, (_, v) => Math.floor(v * 8) % 2 ? white : red, 7, 32, undefined, undefined, true);
  ball(brass, .02, 2.03, .2, .045, .07, .045);
}

function foam(m: Brush) {
  for (let i = 0; i < 13; i++) {
    const a = i * 2.4, r = .19 * Math.sqrt((i + .3) / 13), s = .1 + .022 * Math.sin(i * 5);
    m.ball(i % 3 ? 0xffffff : 0xe3f4ff, r * Math.cos(a), .085 + .06 * (1 - r / .19), r * Math.sin(a), s, s * .85, s);
  }
  duckling(m, -.01, .19, 0, .095);
}
function balloonDog({ limb, ball }: Brush) {
  const pink = 0xff5fae, dark = 0xe23a90;
  limb(pink, [[-.17, .17, 0], [.13, .17, 0]], [.062], { cols: 10, rows: 10 });
  for (const x of [-.17, .12]) for (const z of [-1, 1]) limb(pink, [[x, .16, z * .03], [x + .01, .004, z * .085]], [.05], { cols: 9, rows: 8 });
  limb(pink, [[-.2, .19, 0], [-.27, .33, 0]], [.04], { cols: 8, rows: 8 });
  limb(pink, [[.15, .19, 0], [.19, .31, 0]], [.045], { cols: 8, rows: 8 });
  for (const z of [-1, 1]) limb(pink, [[.18, .33, z * .03], [.12, .43, z * .08]], [.043], { cols: 9, rows: 8 });
  limb(pink, [[.19, .33, 0], [.34, .32, 0]], [.052], { cols: 10, rows: 8 });
  for (const [x, y] of [[-.18, .17], [.15, .18], [.19, .33]] as const) ball(dark, x, y, 0, .03, .03, .03);
  ball(dark, .345, .32, 0, .022, .022, .022);
}
function teacup(m: Brush) {
  const china = 0xf6fbff, blue = 0x2f7fe0;
  stack(m, put(0, 0, 0), [[.12, 0, china], [.24, .03, blue], [.265, .05, china], [.25, .05, china], [0, .025, china]], undefined, 22);
  stack(m, put(0, .03, 0), [[.075, 0, china], [.13, .05, china], [.17, .12, china], [.185, .19, blue], [.195, .215, china], [.175, .215, china], [.155, .165, 0xb5652a], [0, .165, 0xb5652a]], undefined, 22);
  hoop(m, china, put(.2, .145, 0), .062, .018, 14, 7);
  for (let i = 0; i < 5; i++) {
    const a = i * 2 * Math.PI / 5;
    m.dome(blue, [.158 * Math.cos(a), .135, .158 * Math.sin(a)], [Math.cos(a), -.3, Math.sin(a)], .03, .03, .012);
  }
}
const paperHat = (m: Brush) => paperBoat(m, .3, .13, .2, .33);

const VISITORS = [bathtub, sheep, snail, frog], GIFTS = [foam, balloonDog, teacup, paperHat];
// How much room each gift takes up in a pile.
export const TALL = [.28, .32, .2, .27];

// Each is built once and kept. That takes a moment, long enough to spoil a pull with a fish on the line, so `prepare` is
// for when there is none. Whoever is done with one disposes of it as ever: the next picture with it in sends it to the
// GPU again.
const kept = new Map<(m: Brush) => void, T.BufferGeometry>();
function made(draw: (m: Brush) => void) {
  let geometry = kept.get(draw);
  if (!geometry) {
    const m = model(1, true);
    draw(m);
    kept.set(draw, geometry = m.finish().geometry);
  }
  return new T.Mesh(geometry, matte(true));
}
export const drifter = (kind: number) => made(VISITORS[kind]!);
export const gift = (kind: number) => made(GIFTS[kind]!);
export const prepared = (kind: number) => kept.has(VISITORS[kind]!) && kept.has(GIFTS[kind]!);
export function prepare(kind: number) {
  if (!prepared(kind)) for (const mesh of [drifter(kind), gift(kind)]) mesh.material.dispose();
}
