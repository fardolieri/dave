// What else the sea has to give: squids, turtles, crabs, bottles, chests and ships.
import * as T from 'three';
import { glide, put, type Brush, type Paint, type Point } from './haulkit';
import type { Draw } from './haulfish';

const ink = 0x0e1a2c, cream = 0xfff6e2, white = 0xffffff, brass = 0xffb42e, glow = 0xfff08a, pink = 0xff8fa6;
const teak = 0xa9612f, iron = 0x4c5a70, ruby = 0xff3b4e, gem = 0x57e6ff;
const TURN = 2 * Math.PI;

// A colour on its way to another. Every species keeps its own: what is lighter or darker on it is mixed from it.
function mix(from: number, to: number, f: number) {
  return [16, 8, 0].reduce((sum, at) => {
    const a = from >> at & 255, b = to >> at & 255;
    return sum | Math.round(a + (b - a) * f) << at;
  }, 0);
}
const light = (c: number, f = .5) => mix(c, cream, f);
const dark = (c: number, f = .35) => mix(c, 0x1a1040, f);

// A skin that parts are stuck on, by how high up it is and the angle around it.
type Skin = (high: number, around: number) => Point;
// Straight out of a skin at that spot, away from its other side.
function outward(at: Skin, high: number, around: number): Point {
  const v = (h: number, a: number) => new T.Vector3(...at(h, a));
  const n = v(high + .01, around).sub(v(high - .01, around)).cross(v(high, around + .01).sub(v(high, around - .01))).normalize();
  if (n.dot(v(high, around).sub(v(high, around + Math.PI))) < 0) n.negate();
  return [n.x, n.y, n.z];
}
const off = (at: Point, out: Point, far: number): Point => [at[0] + out[0] * far, at[1] + out[1] * far, at[2] + out[2] * far];
// A flat round spot `w` wide and `h` high, facing along `out`. Its rim goes under, so it hugs whatever is round.
function disc({ skin }: Brush, paint: Paint, at: Point, out: Point, w: number, h = w, thick = .02, cols = 9) {
  const n = new T.Vector3(...out).normalize(), side = new T.Vector3(0, 1, 0).cross(n).normalize(), up = n.clone().cross(side);
  skin((u, v) => {
    const r = Math.sqrt(u), p = new T.Vector3(...at).addScaledVector(n, thick - (thick + .14 * w) * u);
    p.addScaledVector(side, w * r * Math.cos(TURN * v)).addScaledVector(up, h * r * Math.sin(TURN * v));
    return [p.x, p.y, p.z];
  }, paint, 2, cols);
}
// A pane with a rim, on such a spot.
const pane = (glass: number, rim: number) => (u: number) => u < .5 ? glass : rim;
const spot = (m: Brush, paint: Paint, at: Skin, high: number, around: number, w: number, h = w, thick = .02, cols = 9) =>
  disc(m, paint, at(high, around), outward(at, high, around), w, h, thick, cols);

// Something with an outline of its own lying on a skin and swelling in the middle: a plate of a shell, a star. `on` gives
// the skin by two coordinates and how far above it, and `outline` is in those, smooth through the points.
type Flat = readonly [p: number, q: number];
type Cloth = (p: number, q: number, lift: number) => Point;
function patch({ skin }: Brush, paint: Paint, on: Cloth, outline: Flat[], hub: Flat, high: number, rows = 2, low = 0) {
  const edge = new T.CatmullRomCurve3(outline.map(([p, q]) => new T.Vector3(p, q, 0)), true, 'centripetal');
  const middle = new T.Vector3(...hub, 0);
  skin((u, v) => {
    const p = middle.clone().lerp(edge.getPoint((v % 1 + 1) % 1), Math.sin(u * Math.PI / 2));
    return on(p.x, p.y, low + high * Math.cos(u * Math.PI / 2) ** .7);
  }, paint, rows, outline.length * 3);
}
const ring = (n: number, r: (i: number) => number): Flat[] =>
  Array.from({ length: n }, (_, i) => [r(i) * Math.sin(i * TURN / n), r(i) * Math.cos(i * TURN / n)]);
// A star with five round points.
const star = (r: number) => ring(10, i => i % 2 ? r * .52 : r);

// In a straight line from point to point: at `f` points from the first.
type Pair = readonly [number, number];
function between(points: readonly Pair[], f: number): Pair {
  const i = Math.max(0, Math.min(points.length - 2, Math.floor(f))), g = Math.min(1, f - i), a = points[i]!, b = points[i + 1]!;
  return [a[0] + (b[0] - a[0]) * g, a[1] + (b[1] - a[1]) * g];
}
// The outline of something all the way round, `v` from 0 to 1.
type Section = (v: number) => Pair;
const circle = (r: number): Section => v => [r * Math.cos(TURN * v), r * Math.sin(TURN * v)];
const corners = (points: Pair[]): Section => v => between([...points, points[0]!], (v % 1 + 1) % 1 * points.length);
// A box with round edges, the rounder the closer `edge` is to 1.
const boxy = (high: number, deep: number, edge = .35): Section => v => {
  const soft = (f: number) => Math.abs(f) < .0001 ? 0 : Math.sign(f) * Math.abs(f) ** edge;
  return [high / 2 * soft(Math.sin(TURN * v)), deep / 2 * soft(Math.cos(TURN * v))];
};

// A bar bent into a ring that lies flat: `plan` is the way it goes.
function hoop({ skin }: Brush, paint: number, plan: Section, thick: number, place: T.Matrix4, cols = 12) {
  skin((u, v) => {
    const [x, z] = plan(v), k = 1 + thick * Math.cos(TURN * u) / Math.hypot(x, z);
    return [x * k, thick * Math.sin(TURN * u), z * k];
  }, paint, 5, cols, place);
}

// Whatever is long and has the same section all the way, with its two ends rounded off: a plank, a lid, a cabin. It runs
// along x, `long` in all. The section is around its own middle, as [y, z].
type Bar = { paint: number | ((v: number, cap: boolean) => number); section: Section; long: number; bevel: number; cols: number };
function beam({ skin }: Brush, { paint, section, long, bevel, cols }: Bar, place: T.Matrix4) {
  const soft = Math.min(1, bevel / Math.hypot(...section(.13)));
  const ends = [[0, 0], [0, 1 - soft], [.3, 1 - .3 * soft], [1, 1]] as const;
  skin((u, v) => {
    const [back, size] = between(ends, Math.min(u, 1 - u) * 7), x = long / 2 - bevel * back, [y, z] = section(v);
    return [u < .5 ? -x : x, y * size, z * size];
  }, typeof paint === 'number' ? paint : (u, v) => paint(v, Math.min(u, 1 - u) < 1 / 7), 7, cols, place);
}

// Whoever has their face all on one side, a squid or a crab, looks half at us instead of straight along +x.
const LOOK = .5;
const aim = (r: number, y: number, a: number): Point => [r * Math.cos(LOOK - a), y, r * Math.sin(LOOK - a)];
// Turns what is drawn facing +z the same way.
const facing = (at: Point) => put(...at, 0, Math.PI / 2 - LOOK);

// A big dark eye in a white that lies flat on the skin.
function gaze(m: Brush, at: Point, out: Point, size: number) {
  disc(m, 0xfffaf0, at, out, size * 1.42, size * 1.68, size * .28, 13);
  m.eye(off(at, out, size * .14), out, size, false);
}
// Two eyes, two cheeks and a smile. `apart` is how far round either eye is from the middle.
function face(m: Brush, at: Skin, high: number, apart: number, size: number, grin = .34) {
  for (const side of [-1, 1]) {
    gaze(m, at(high, side * apart), outward(at, high, side * apart), size);
    spot(m, pink, at, high - size * 1.75, side * (apart + size * 1.9), size * .85, size * .55, size * .12);
  }
  smile(m, at, high - size * 1.5, apart * grin, size * .5);
}
function smile({ limb }: Brush, at: Skin, high: number, wide: number, deep: number) {
  limb(ink, [-1, -.5, 0, .5, 1].map(f => at(high - deep * (1 - f * f), f * wide)), [deep * .3], { cols: 4, rows: 8 });
}

// An arm or a flipper along a path: `wide` to either side of it and `thick` times as much up and down. `under` is
// the paint of its underside, `half` how much of the way round that goes to either side. Gives where a spot in the middle
// of the underside is, and which way that looks.
function arm({ skin }: Brush, paint: number, under: number, path: Point[], wide: (u: number) => number,
  { thick = 1, rows = 9, cols = 7, half = .2 } = {}) {
  const curve = new T.CatmullRomCurve3(path.map(p => new T.Vector3(...p)), false, 'centripetal');
  const long = curve.getLength(), along = curve.getPoint(1).sub(curve.getPoint(0)).setY(0);
  // Level, and across the plane the arm bends in.
  const side = new T.Vector3(0, 1, 0).cross(along).normalize();
  const few = Math.round(cols * .4);
  // Worked out once for every place along it: a skin asks for each many times.
  const known = new Map<number, { p: T.Vector3; down: T.Vector3; across: T.Vector3 }>();
  const frame = (u: number) => {
    let f = known.get(u);
    if (!f) {
      const t = curve.getTangentAt(u), down = new T.Vector3().crossVectors(side, t).normalize();
      known.set(u, f = { p: curve.getPointAt(u), down, across: down.clone().cross(t) });
    }
    return f;
  };
  skin((w, v) => {
    const u = 1 - (1 - w) ** 1.5, { p, down, across } = frame(u), r = wide(u);
    const end = Math.min(1, (1 - u) * long / Math.max(r, .001)), round = r * Math.sqrt(Math.max(0, 1 - (1 - end) ** 2));
    const a = round * thick * Math.cos(TURN * v), b = round * Math.sin(TURN * v);
    return [p.x + a * down.x + b * across.x, p.y + a * down.y + b * across.y, p.z + a * down.z + b * across.z];
  }, (_, v) => v < half ? under : paint, rows, cols, undefined,
  (_, j) => j <= few ? -half + 2 * half * j / few : half + (1 - 2 * half) * (j - few) / (cols - few));
  return (u: number): [Point, Point] => {
    const { p, down } = frame(u);
    return [p.clone().addScaledVector(down, wide(u) * thick * .97).toArray(), down.toArray()];
  };
}

// A small crown standing at `at`, with five round points.
function crown({ skin, ball }: Brush, at: Point, r: number, lean = 0) {
  const place = put(...at, lean * .6, 0, lean);
  skin((u, v) => {
    const point = 1 - Math.abs(2 * (v * 5 % 1) - 1), k = r * (1 + .16 * u + .05 * Math.sin(Math.PI * u));
    return [k * Math.cos(TURN * v), r * u * (.62 + .6 * point), k * Math.sin(TURN * v)];
  }, u => u < .5 ? 0xffd97a : brass, 2, 20, place, undefined, true);
  const on = (x: number, y: number, z: number): Point => new T.Vector3(x, y, z).applyMatrix4(place).toArray();
  skin((u, v) => {
    const k = 1.02 * r * u ** .5;
    return [k * Math.cos(TURN * v), r * (.95 - .55 * u), k * Math.sin(TURN * v)];
  }, 0xd2203f, 2, 10, place);
  for (let i = 0; i < 5; i++) {
    const a = (i + .5) * TURN / 5;
    ball(i % 2 ? ruby : gem, ...on(1.17 * r * Math.cos(a), r * 1.24, 1.17 * r * Math.sin(a)), .035, .035, .035);
  }
}

function squid(m: Brush, c: number, id: number) {
  if (id === 26) return octopus(m, c);
  const { skin, dome, plate, limb } = m;
  const furnace = id === 59, choir = id === 88;
  const pale = furnace ? 0xffc53a : light(c, .62), deep = furnace ? iron : dark(c, .16);
  // The mantle is a tall soft hood, its tip nodding backwards, with a lip that hangs over the head.
  const reach = glide([0, 0], [.03, .1], [.1, .18], [.2, .26], [.4, .4], [.62, .5], [.8, .555], [.9, .56], [.96, .53], [1, .44]);
  const height = glide([0, 1.24], [.03, 1.225], [.1, 1.15], [.2, 1.02], [.4, .75], [.62, .47], [.8, .25], [.9, .14],
    [.96, .1], [1, .115]);
  const nod = (y: number) => -.2 * Math.max(0, y - .2) ** 2;
  const hood: Skin = (u, a) => {
    const [x, y, z] = aim(reach(u), height(u), a), [dx, , dz] = aim(nod(y), 0, 0);
    return [x + dx, y, z + dz];
  };
  skin((u, v) => hood(u, TURN * v), c, 12, 18);
  const girth = glide([-.62, 0], [-.58, .22], [-.44, .4], [-.24, .495], [-.02, .5], [.2, .45]);
  const head: Skin = (y, a) => aim(girth(y), y, a);
  skin((u, v) => head(-.62 + .82 * u, TURN * v), light(c, .3), 6, 16);
  face(m, head, -.1, .52, .099);
  if (choir) {
    // Singing at the top of its voice, in a ruff.
    dome(ink, head(-.25, 0), outward(head, -.25, 0), .085, .1, .03);
    dome(pink, head(-.3, 0), outward(head, -.27, 0), .05, .035, .04);
    for (const [y, r] of [[-.4, .64], [-.47, .7]] as const) {
      const pleat = (u: number, v: number) => aim(.36 + (r - .36) * u, y - .05 * u + .05 * u * Math.sin(10 * TURN * v), TURN * v);
      skin(pleat, white, 2, 60, undefined, undefined, true);
    }
  }
  for (const side of [-1, 1]) {
    // A fin like a big ear on either side.
    const place = put(...aim(-.08, .8, 0), 0, -LOOK + side * Math.PI / 2);
    plate(deep, [[.1, -.28], [.46, -.22], [.71, .02], [.62, .25], [.3, .28], [0, .34]], .06, place, [.1, 0], 2);
    // The two long arms are up in the air.
    const raised = [[.2, -.42], [.5, -.66], [.86, -.62], [1.1, -.3], [1.17, .06], [1.04, .3]] as const;
    arm(m, c, pale, raised.map(([r, y]) => aim(r, y, side * 1.45)),
      glide([0, .13], [.45, .08], [.68, .07], [.85, .15], [.94, .13], [1, .07]), { thick: .8 });
  }
  if (id === 76) for (let i = 0; i < 5; i++) {
    // Short fat feelers around the tip, as an anemone has.
    const [x, y, z] = hood(.12, i * TURN / 5), [ox, , oz] = aim(1, 0, i * TURN / 5);
    const at = (r: number, up: number): Point => [x + ox * r, y + up, z + oz * r];
    limb(u => u > .75 ? 0xfff26b : pale, [at(-.05, -.06), at(.13, .05), at(.21, .25)], [.085, .065, .09], { rows: 4, cols: 6 });
  }
  else for (const [u, a, r] of [[.42, .25, .08], [.33, -.3, .055], [.55, -.75, .065], [.5, 1.5, .08], [.6, 3, .085]] as const) {
    // A furnace has fire holes where others have spots.
    if (furnace) spot(m, pane(glow, iron), hood, u, a, r * 1.5, r * 1.5, .03);
    else spot(m, pale, hood, u, a, r);
  }
  const curl = [[.2, -.42], [.36, -.62], [.48, -.86], [.66, -1.03], [.86, -1.01], [.95, -.86], [.88, -.74], [.78, -.78]] as const;
  for (let i = 0; i < 6; i++) {
    const a = (i + .5) * Math.PI / 3, k = 1 + .1 * Math.sin(i * 2.4);
    arm(m, c, pale, curl.map(([r, y]) => aim(r * k, y * (.5 + .5 * k), a)),
      glide([0, .19], [.45, .145], [.8, .09], [1, .06]), { cols: 6 });
  }
}

// Grandfather to them all: a great round head that sags a little, brows gone white, barnacles, and suckers on every arm.
function octopus(m: Brush, c: number) {
  const { skin, limb } = m;
  const pale = light(c, .68);
  const girth = glide([-.5, .3], [-.36, .5], [-.18, .6], [.05, .655], [.35, .715], [.62, .7], [.88, .56], [1.04, .34],
    [1.1, .16], [1.12, 0]);
  const head: Skin = (y, a) => {
    const [x, , z] = aim(girth(y), y, a), [dx, , dz] = aim(-.16 * Math.max(0, y + .1) ** 1.5, 0, 0);
    return [x + dx, y, z + dz];
  };
  const height = glide([0, -.5], [.8, .95], [.92, 1.08], [1, 1.12]);
  skin((u, v) => head(height(u), TURN * v), c, 15, 24);
  face(m, head, .1, .46, .125);
  for (const side of [-1, 1]) {
    limb(white, [head(.33, side * .2), head(.4, side * .43), head(.33, side * .68)], [.03, .065, .03], { cols: 7, rows: 10 });
  }
  for (const [y, a, r] of [[.62, -1.5, .1], [.5, -1.72, .075], [.72, -1.8, .065]] as const) {
    const n = outward(head, y, a), out = (d: number) => off(head(y, a), n, d);
    limb(0xe9dcc6, [out(-.05), out(r * .8)], [r * 1.2, r * .75], { cols: 8, rows: 6 });
    disc(m, 0x54465c, out(r * .8), n, r * .5, r * .5, .012);
  }
  limb(pale, [head(.62, -.5), head(.74, -.32), head(.8, -.1)], [.012, .02, .01], { cols: 5, rows: 8 });
  for (let i = -1; i <= 1; i++) {
    const y = .72 + .05 * i, a = -.32 + .14 * i;
    limb(pale, [head(y + .05, a - .04), head(y - .05, a + .04)], [.013], { cols: 5, rows: 4 });
  }
  const curl = [[.2, -.3], [.48, -.5], [.72, -.8], [1.02, -.92], [1.27, -.78], [1.3, -.52], [1.12, -.42], [1.02, -.56]] as const;
  for (let i = 0; i < 8; i++) {
    const a = (i + .5) * Math.PI / 4, k = 1 + .08 * Math.sin(i * 2.4), up = i % 2 ? .14 : 0;
    const sucker = arm(m, c, pale, curl.map(([r, y], n) => aim(r * k, y + up * n / 7, a)),
      glide([0, .24], [.35, .19], [.7, .115], [1, .06]), { rows: 15, cols: 8 });
    for (const u of [.42, .53, .63, .72, .8]) {
      const [at, out] = sucker(u), r = .075 - .045 * u;
      disc(m, light(c, .3), at, out, r, r, .02, 6);
    }
  }
}

// One round pillow with a clean gap cut in it.
const CLAW = [[0, -.36], [.32, -.24], [.45, .08], [.36, .42], [.18, .53], [.09, .28], [0, .12], [-.1, .27], [-.2, .42],
  [-.37, .26], [-.41, -.02], [-.26, -.27]] as const;

function crab(m: Brush, c: number, id: number) {
  const { skin, limb, plate } = m;
  const pale = light(c, .65), deep = dark(c, .3), empress = id === 85, eyes = empress ? .42 : .28, high = empress ? .66 : .75;
  // Half as wide again as it is deep, with a pale belly under the rim of its shell.
  const reach = glide([0, 0], [.08, .34], [.2, .66], [.333, .9], [.42, .99], [.5, 1], [.62, .93], [.78, .7], [.92, .34], [1, 0]);
  const height = glide([0, -.42], [.08, -.41], [.2, -.33], [.333, -.14], [.42, -.02], [.5, .07], [.62, .23], [.78, .38],
    [.92, .46], [1, .475]);
  const shell: Skin = (u, a) => {
    const r = reach(u), f = .62 * r * Math.cos(a), s = .84 * r * Math.sin(a);
    return aim(Math.hypot(f, s), height(u), Math.atan2(s, f));
  };
  skin((u, v) => shell(u, TURN * v), u => u < 1 / 3 ? pale : c, 12, 18);
  smile(m, shell, .5, .17, .055);
  const at = (f: number, y: number, s: number) => aim(Math.hypot(f, s), y, Math.atan2(s, f));
  for (const side of [-1, 1]) {
    spot(m, pink, shell, .5, side * .5, .085, .055);
    // Its eyes are on stalks.
    const stalk = [at(.3, .28, side * eyes * .9), at(.33, .52, side * eyes * .95), at(.33, high + .17, side * eyes)];
    limb(c, stalk, [.09, .07, .17, .18], { cols: 9, rows: 9 });
    gaze(m, at(.485, high, side * (eyes + .01)), aim(1, .08, side * .12), .087);
    const elbow = [at(.2, -.03, side * .7), at(.34, -.1, side), at(.36, .1, side * 1.14), at(.36, .3, side * 1.12)];
    limb(c, elbow, [.11, .1, .1, .12], { cols: 7, rows: 7 });
    const place = facing(at(.36, .48, side * 1.14)).multiply(put(0, 0, 0, -.12, side * .2, -side * .12, [side, 1, 1]));
    if (id === 57) {
      // This one's are a pair of scissors: two blades, their edges bright, and the bolt they turn on.
      for (const [paint, x] of [[0x8d9db3, .1], [0x9fb0c4, -.1]] as const) {
        const blade = [[-x * .6, -.16], [x * 1.1, 0], [x * 2.7, .42], [x * 2.7, .92], [-x * .7, .08]] as const;
        plate(u => u > .72 ? 0xe8f1f8 : paint, [...blade], .055, place.clone().multiply(put(0, 0, x * .35)), [x * .9, .2], 2);
      }
      for (const z of [-1, 1]) {
        const at = new T.Vector3(0, .06, z * .07).applyMatrix4(place), out = new T.Vector3(0, 0, z).transformDirection(place);
        disc(m, brass, at.toArray(), out.toArray(), .08, .08, .05, 7);
      }
    } else plate(c, [...CLAW], .19, place, [0, -.03], 2);
    for (let i = 0; i < 3; i++) {
      const a = side * (1.3 + i * .5), k = 1 - .06 * i;
      const leg = (r: number, y: number) => aim(r * k, y, a);
      limb(u => u > .72 ? deep : c, [leg(.6, -.12), leg(.92, -.1), leg(1.1, -.3), leg(1.13, -.58)], [.1, .085, .07, .03],
        { cols: 6, rows: 7 });
    }
  }
  for (const [u, a, r] of [[.75, 1.9, .09], [.68, 2.8, .11], [.72, 4.2, .1]] as const) spot(m, pale, shell, u, a, r);
  if (empress) {
    crown(m, at(.02, .455, 0), .29);
    for (let i = 0; i < 16; i++) m.ball(brass, ...shell(1 / 3, i * TURN / 16), .035, .035, .035);
  }
}

// An egg-shaped head, by how high above its middle and the angle from +x.
const egg = ([x, y, z]: Point, rx: number, ry: number, rz: number): Skin => (h, a) => {
  const r = Math.sqrt(Math.max(0, 1 - (h / ry) ** 2));
  return [x + rx * r * Math.cos(a), y + h, z + rz * r * Math.sin(a)];
};

function turtle(m: Brush, c: number, id: number) {
  const { skin, limb, ball } = m;
  const [lantern, caldera, stone, engine, diamond, nebula, ironclad] = [7, 18, 42, 58, 62, 78, 89].map(n => n === id);
  const hide = light(c, .28), island = id === 27;
  // The shell between its plates, the plates, and the rim.
  const [base, plates, rim] = lantern ? [dark(c, .55), glow, light(c, .5)]
    : caldera ? [0xffb52e, mix(c, 0x2c1830, .78), mix(c, 0x2c1830, .55)]
    : stone ? [dark(c, .45), mix(c, 0xb9bcb0, .55), mix(c, 0xe4e2d2, .6)] : engine || ironclad ? [0x2b3446, iron, brass]
    : nebula ? [0xff7be0, dark(c, .55), light(c, .45)] : [dark(c, .4), c, light(c, .66)];
  // The shell seen from above: `p` towards the head and `q` to the side, 1 at the rim.
  const shell = (p: number, q: number, lift = 0): Point =>
    [-.1 + (.86 + lift) * p, .02 + (.62 + lift) * Math.max(0, 1 - p * p - q * q) ** .62, (.74 + lift) * q];
  const around = (r: number, a: number): Flat => [r * Math.cos(a), r * Math.sin(a)];
  skin((u, v) => shell(...around(Math.sin(u * Math.PI / 2), TURN * v)), base, 5, 20);
  skin((u, v) => {
    const a = TURN * v, b = TURN * u, out = .1 * Math.cos(b);
    return [-.1 + (.87 + out) * Math.cos(a), .02 + .075 * Math.sin(b) - .2 * out, (.75 + out) * Math.sin(a)];
  }, rim, 4, 24);
  // Its belly.
  skin((u, v) => {
    const r = Math.sin(u * Math.PI / 2);
    return [-.1 + .8 * r * Math.cos(TURN * v), .02 - .24 * Math.cos(u * Math.PI / 2), .68 * r * Math.sin(TURN * v)];
  }, light(c, .66), 2, 14);
  if (!island) {
    if (!caldera) patch(m, plates, shell, Array.from({ length: 6 }, (_, i) => around(.37, i * TURN / 6)), [0, 0], .05);
    for (let i = 0; i < 6; i++) {
      const a = (i + .5) * TURN / 6, turned = (points: Flat[]) => points.map(([r, b]) => around(r, a + b));
      const six = turned([[.42, 0], [.49, .36], [.87, .42], [.93, 0], [.87, -.42], [.49, -.36]]);
      patch(m, plates, shell, six, around(.66, a), .05);
      // Diamonds, rivets or stars on it.
      if (diamond) patch(m, white, shell, turned([[.5, 0], [.66, .22], [.83, 0], [.66, -.22]]), around(.66, a), .025, 2, .05);
      const on: Skin = (r, b) => shell(...around(r, b), .048);
      if (engine || ironclad) for (const b of ironclad ? [-.24, .24] : [0]) spot(m, brass, on, .72, a + b, .055, .055, .035, 5);
      if (nebula) for (const [r, b, size] of [[.58, -.1, .035], [.74, .2, .05], [.8, -.15, .025]] as const) {
        spot(m, i % 2 ? white : glow, on, r, a + b * (i % 3 - .6), size, size, .012, 5);
      }
    }
  }
  const [tx, ty] = shell(0, 0);
  if (lantern) {
    // A lantern stands on the shell, its light in every plate.
    const bronze = 0x8a5428;
    limb(glow, [[tx, ty, 0], [tx, ty + .46, 0]], [.14, .19, .19, .12], { cols: 10, rows: 7 });
    for (const [y, r] of [[.05, .17], [.4, .15]] as const) hoop(m, bronze, circle(r), .035, put(tx, ty + y, 0), 10);
    m.cone(bronze, tx, ty + .49, 0, .19, .16, .19);
    for (let i = 0; i < 4; i++) {
      const a = i * TURN / 4 + .4, at = (r: number, y: number): Point => [tx + r * Math.cos(a), ty + y, r * Math.sin(a)];
      limb(bronze, [at(.17, .05), at(.215, .22), at(.16, .4)], [.02], { cols: 4, rows: 4 });
    }
  } else if (caldera) {
    // A little volcano, and what runs down it.
    const slope = glide([0, .46], [.4, .3], [.75, .19], [1, .2]);
    const cone: Skin = (h, a) => [tx + slope(h) * Math.cos(a), ty - .1 + .5 * h, slope(h) * Math.sin(a)];
    skin((u, v) => cone(u, TURN * v), plates, 5, 16);
    disc(m, pane(glow, 0xff8a1c), [tx, ty + .39, 0], [.001, 1, 0], .2, .2, .06, 12);
    for (const [a, h] of [[1.2, .3], [2.9, .5], [4.4, .15], [5.9, .45]] as const) {
      limb(0xff9a1c, [cone(.98, a), cone(.7, a + .1), cone(h, a)], [.05, .04, .06], { cols: 6, rows: 6 });
    }
  } else if (stone) {
    // Someone has stacked stones on it.
    const cairn = [[0, .08, .25, .12, 0xe8e6da], [.04, .26, .17, .09, 0x8b9490], [-.02, .4, .115, .07, 0xf4f1e4]] as const;
    for (const [x, y, r, h, paint] of cairn) {
      ball(mix(c, paint, .7), tx + x, ty + y, 0, r, h, r * .9, x * 3);
    }
  } else if (engine) {
    // Its funnel, with steam up.
    limb(iron, [[tx, ty - .06, 0], [tx, ty + .36, 0]], [.15, .12, .12, .17], { cols: 8, rows: 5 });
    hoop(m, brass, circle(.15), .035, put(tx, ty + .33, 0), 8);
    for (const [x, y] of [[0, .42], [-.12, .56], [-.27, .7]] as const) ball(white, tx + x, ty + y, 0, .125, .11, .125);
  } else if (nebula) {
    patch(m, glow, shell, star(.25), [0, 0], .05, 2, .05);
  } else if (ironclad) {
    // A turret with two guns, and a helmet with a crest.
    limb(iron, [[tx, ty - .04, 0], [tx, ty + .1, 0]], [.36, .34], { cols: 16, rows: 4 });
    ball(c, tx, ty + .1, 0, .31, .22, .31);
    limb(brass, [[tx, ty + .28, 0], [tx, ty + .4, 0]], [.09, .06], { cols: 8, rows: 4 });
    for (const side of [-1, 1]) {
      limb(iron, [[tx + .1, ty + .14, side * .13], [tx + .72, ty + .26, side * .13]], [.075, .065], { cols: 8, rows: 4 });
      limb(brass, [[tx + .6, ty + .235, side * .13], [tx + .78, ty + .275, side * .13]], [.1], { cols: 8, rows: 6 });
      disc(m, ink, [tx + .77, ty + .273, side * .13], [1, .2, 0], .055, .055, .02, 8);
    }
    skin((u, v) => {
      const r = Math.sin(u * Math.PI / 2), a = TURN * v;
      return [1.04 + .33 * r * Math.cos(a), .34 + .29 * Math.cos(u * Math.PI / 2) + .05 * r * Math.cos(a), .31 * r * Math.sin(a)];
    }, iron, 6, 20, undefined, undefined, true);
    limb(brass, [[1.3, .52, 0], [1.16, .66, 0], [.96, .66, 0], [.76, .5, 0]], [.05, .075, .075, .03], { cols: 8, rows: 10 });
  } else if (island) isle(m, shell);
  limb(hide, [[.6, .02, 0], [.85, .1, 0], [1, .2, 0]], [.2, .18, .18], { cols: 9, rows: 4 });
  const head = egg([1.06, .27, 0], .3, .29, .28);
  ball(hide, 1.06, .27, 0, .3, .29, .28);
  face(m, head, .05, .72, .087, .7);
  const under = light(c, .66);
  for (const side of [-1, 1]) {
    const front: Point[] = [[.4, -.06, side * .5], [.62, -.12, side * .84], [.56, -.24, side * 1.14], [.3, -.36, side * 1.36]];
    arm(m, hide, under, front, glide([0, .15], [.3, .19], [.6, .2], [.85, .13], [1, .07]), { thick: .3 });
    const back: Point[] = [[-.6, -.06, side * .4], [-.86, -.12, side * .64], [-1.08, -.2, side * .74]];
    arm(m, hide, under, back, glide([0, .13], [.5, .16], [1, .1]), { thick: .3, rows: 6, cols: 6 });
  }
  limb(hide, [[-.8, -.02, 0], [-1.05, -.06, 0], [-1.18, -.02, 0]], [.1, .07, .02], { cols: 6, rows: 5 });
}

// A beach, a green hill, trees, a hut and a lighthouse: somebody lives on this one.
function isle(m: Brush, shell: Cloth) {
  const { limb, cone, ball, skin } = m;
  patch(m, 0xffe2a0, shell, ring(12, i => .84 + .05 * Math.sin(i * 2.6)), [0, 0], .05, 5, .01);
  patch(m, 0x7ccb4a, shell, ring(12, i => .68 + .06 * Math.sin(i * 2.6 + .5)), [0, 0], .07, 5, .045);
  const ground = (p: number, q: number) => shell(p, q, .1);
  for (const [p, q, h] of [[-.42, .16, .62], [-.3, -.3, .5], [-.12, .42, .42]] as const) {
    const [x, y, z] = ground(p, q);
    limb(teak, [[x, y - .06, z], [x, y + h * .4, z]], [h * .09], { cols: 6, rows: 3 });
    [0x23774f, 0x2f8f55, 0x45a95a].forEach((leaf, i) => {
      const r = h * (.36 - .08 * i);
      cone(leaf, x, y + h * (.38 + .24 * i), z, r, h * .44, r);
    });
  }
  const [x, y, z] = ground(.2, -.2);
  skin((u, v) => {
    const r = .13 - .045 * u;
    return [x + r * Math.cos(TURN * v), y - .05 + .5 * u, z + r * Math.sin(TURN * v)];
  }, u => Math.floor(u * 5) % 2 ? ruby : white, 5, 14);
  limb(ink, [[x, y + .43, z], [x, y + .48, z]], [.12], { cols: 12, rows: 3 });
  limb(glow, [[x, y + .44, z], [x, y + .6, z]], [.075], { cols: 10, rows: 5 });
  cone(ruby, x, y + .63, z, .11, .12, .11);
  const [hx, hy, hz] = ground(.3, .28);
  beam(m, { paint: cream, section: boxy(.2, .2), long: .24, bevel: .03, cols: 12 }, put(hx, hy + .04, hz, 0, .5));
  const roof: Section = v => [.11 * Math.max(-.2, Math.cos(TURN * v)), .17 * Math.sin(TURN * v)];
  beam(m, { paint: 0xe0603c, section: roof, long: .3, bevel: .02, cols: 12 }, put(hx, hy + .16, hz, 0, .5));
  for (const [p, q, r] of [[.5, .02, .07], [0, .08, .09], [.05, -.52, .07]] as const) {
    ball(0x3f9d4d, ...ground(p, q), r, r * .8, r);
  }
}

// The two sides of a bottle that are painted: ours first.
const US = Math.PI / 2 - .39;

function bottle(m: Brush, c: number, id: number) {
  const { skin, limb, ball } = m;
  const frozen = id === 14, deep = frozen ? mix(c, 0x24408f, .45) : mix(c, 0x141a5c, .74);
  const reach = glide([0, 0], [.05, .34], [.12, .48], [.3, .655], [.45, .67], [.6, .56], [.72, .36], [.8, .235],
    [.88, .215], [1, .215]);
  const height = glide([0, -.84], [.05, -.84], [.12, -.76], [.3, -.42], [.45, -.13], [.6, .16], [.72, .35], [.8, .47],
    [.88, .6], [1, .76]);
  const glass: Skin = (u, a) => [reach(u) * Math.cos(a), height(u), reach(u) * Math.sin(a)];
  // What is in it fills the belly; the glass above that is pale and empty.
  skin((u, v) => glass(u, TURN * v), u => u < 1 / 16 ? c : u < 9 / 16 ? deep : u < 10 / 16 ? c : light(c, .5), 16, 24);
  hoop(m, light(c, .7), circle(.235), .055, put(0, .72, 0), 18);
  beam(m, { paint: 0xc98a4b, section: circle(.19), long: .36, bevel: .04, cols: 12 }, put(0, .87, 0, 0, 0, Math.PI / 2));
  for (const turn of [US, US + Math.PI]) {
    // The side of it, laid out flat around the middle of what is painted there.
    const on = (p: number, q: number, lift: number): Point => {
      const a = turn - p / .67, [x, y, z] = glass(.41 + q * .5, a);
      return [x + Math.cos(a) * lift, y, z + Math.sin(a) * lift];
    };
    const front: Point = [Math.cos(turn), 0, Math.sin(turn)];
    if (frozen) {
      // A clock that has stopped, under the ice.
      patch(m, brass, on, ring(8, () => .41), [0, 0], .03);
      patch(m, cream, on, ring(8, () => .34), [0, 0], .025, 2, .02);
      for (const [p, q] of ring(4, () => .27)) disc(m, ink, on(p, q, .04), front, .03, .03, .012, 6);
      for (const [a, r, w] of [[-.9, .15, .028], [.75, .22, .02]] as const) {
        limb(ink, [0, .5, 1].map(f => on(f * r * Math.sin(a), f * r * Math.cos(a), .055)), [w], { cols: 5, rows: 4 });
      }
      disc(m, ruby, on(0, 0, .055), front, .038, .038, .035, 7);
    } else {
      // A star, and its light around it.
      patch(m, u => mix(deep, c, u < 1 / 3 ? 1 : u < 2 / 3 ? .6 : .3), on, ring(8, () => .46), [0, 0], .01, 3, .008);
      patch(m, glow, on, star(.23), [0, 0], .06, 3, .02);
      const sparks = [[.62, .2, .06], [.72, -.14, .04], [-.55, -.3, .055], [.5, -.42, .04],
        [-.8, -.12, .04], [.95, .04, .05]] as const;
      for (const [p, q, r] of sparks) {
        const spark = ring(8, i => i % 2 ? r * .45 : r * 1.3).map(([a, b]) => [p + a, q + b] as const);
        patch(m, white, on, spark, [p, q], .015, 1, .009);
      }
    }
    // Where the light runs down the glass.
    const shine = [[-.7, .04], [-.67, .22], [-.52, .34], [-.46, .29], [-.58, .18], [-.62, .03]] as const;
    patch(m, white, on, [...shine], [-.62, .18], .012, 2, .006);
  }
  if (frozen) {
    // Snow on the cork, and icicles from the lip.
    ball(white, 0, 1.05, 0, .23, .075, .23);
    for (let i = 0; i < 9; i++) {
      const [x, z] = circle(.25)(i / 9), low = .55 - .07 * Math.sin(i * 2.3);
      limb(0xe9f7ff, [[x, .72, z], [x, low, z]], [.055, .008], { cols: 5, rows: 4 });
    }
  }
}

function chest(m: Brush, c: number, id: number) {
  const { limb, ball, skin } = m;
  const molten = id === 19, wood = molten ? 0x54364a : 0xb06a35, other = molten ? 0x432a3e : 0x9a5529;
  // Planks with round faces: `n` of them from one end to the other of what `at` gives, as [how far along, how far out].
  const boards = (n: number, at: (f: number, out: number) => Pair) => Array.from({ length: n * 3 + 1 }, (_, i) =>
    at((Math.floor(i / 3) + [0, .14, .86][i % 3]!) / n, i % 3 ? .026 : 0));
  const trunk = [...boards(3, (f, out) => [-.4 + .8 * f, .44 + out]), ...boards(3, (f, out) => [.4 - .8 * f, -.44 - out])];
  const shade = (n: number) => (v: number, cap: boolean) => cap || Math.floor(v * n / 3) % 2 === 0 ? wood : other;
  beam(m, { paint: shade(20), section: corners(trunk), long: 1.6, bevel: .05, cols: 20 }, put(0, -.24, 0));
  const hinge = put(0, .17, -.43, -.66);
  const at = (x: number, y: number, z: number) => hinge.clone().multiply(put(x, y, z));
  // The lid is half a barrel, in staves, dark inside.
  const vault = boards(5, (f, out) => [(.45 + out) * .86 * Math.sin(f * Math.PI), (.45 + out) * Math.cos(f * Math.PI)]);
  const inside = (v: number, cap: boolean) => !cap && v > 15 / 16 ? dark(other, .45) : shade(16)(v, cap);
  beam(m, { paint: inside, section: corners(vault), long: 1.62, bevel: .05, cols: 16 }, at(0, .04, .45));
  // Its iron, in the colour of the chest.
  const strap = (v: number): Pair =>
    v > .9 ? [0, -.515 + 10.3 * (v - .9)] : [.453 * Math.sin(v / .9 * Math.PI), .515 * Math.cos(v / .9 * Math.PI)];
  hoop(m, c, boxy(1.66, .98, .12), .055, put(0, .13, 0), 16);
  hoop(m, c, boxy(1.66, .98, .12), .055, at(0, .03, .45), 16);
  for (const x of [-.5, .5]) {
    beam(m, { paint: c, section: boxy(.84, 1.04, .2), long: .17, bevel: .025, cols: 8 }, put(x, -.25, 0));
    beam(m, { paint: c, section: strap, long: .17, bevel: .025, cols: 10 }, at(x, .06, .45));
    disc(m, light(c, .6), [x, -.52, .51], [0, 0, 1], .04, .04, .03, 6);
  }
  // The lock and its keyhole.
  beam(m, { paint: light(c, .25), section: boxy(.34, .1, .4), long: .32, bevel: .05, cols: 8 }, put(0, .02, .53));
  disc(m, ink, [0, .05, .58], [0, 0, 1], .045, .045, .012, 7);
  limb(ink, [[0, .04, .575], [0, -.06, .575]], [.02, .03], { cols: 5, rows: 3 });
  // What is in it is heaped up in the middle.
  const heap = (x: number, z: number) => .1 + .3 * Math.max(0, 1 - (x / .82) ** 2) ** .7 * Math.max(0, 1 - ((z + .05) / .6) ** 2);
  const inner = boxy(.92, 1.56, .5);
  skin((u, v) => {
    const r = Math.sin(u * Math.PI / 2), [z, x] = inner(v).map(f => f * r) as [number, number];
    return [x, heap(x, z) + .02 * Math.sin(x * 14) * Math.cos(z * 11), z];
  }, molten ? 0xff7a1a : 0xffc02e, 4, 16);
  if (molten) {
    for (const [x, z] of [[-.45, .2], [-.1, .28], [.35, .16], [.1, 0]] as const) {
      ball(0xffd84a, x, heap(x, z), z, .125, .06, .125);
    }
    // It runs over the edge and down the front, and glows through the cracks.
    for (const [x, low, w] of [[-.28, -.2, .07], [.3, -.38, .08], [.68, -.05, .06]] as const) {
      const run: Point[] = [[x, heap(x, .3), .3], [x, .2, .5], [x, .06, .55], [x, low, .52]];
      limb(0xff9a24, run, [w, w, w * .8, w * 1.15], { cols: 6, rows: 7 });
    }
    for (const side of [-1, 1]) for (const [x, y] of [[-.7, -.3], [.02, -.42], [.72, -.42]] as const) {
      const crack = [[-.08, .16], [.02, .05], [-.04, -.03], [.07, -.14]].map(([a, b]): Point => [x + a!, y + b!, side * .473]);
      limb(0xff9a24, crack, [.012, .022, .02, .008], { cols: 4, rows: 6 });
    }
    return;
  }
  // Coins all over the heap, and a few gems among them.
  const lie = (paint: Paint, x: number, z: number, r: number, thick: number, cols: number, tilt = 0) => {
    const slope = (dx: number, dz: number) => (heap(x - dx, z - dz) - heap(x + dx, z + dz)) / .04;
    disc(m, paint, [x, heap(x, z) + .015, z], [slope(.02, 0) + tilt, 1, slope(0, .02) + Math.abs(tilt)], r, r, thick, cols);
  };
  for (let i = 0; i < 13; i++) {
    const r = Math.sqrt((i + .5) / 13), a = i * 2.4;
    lie(pane(0xffe27a, 0xf09c18), .66 * r * Math.cos(a), .02 + .34 * r * Math.sin(a), .115, .045, 8, .35 * Math.sin(i * 1.9));
  }
  for (const [x, z, paint] of [[-.43, .27, ruby], [-.04, .3, 0x3ddc84], [.5, .24, gem], [-.12, .1, 0xb46bff]] as const) {
    lie(paint, x, z, .09, .1, 6);
  }
  // The crown that gave it its name, and the kelp that has grown over the lid and down the sides.
  const lid = (x: number, y: number, z: number): Point => new T.Vector3(x, y, z).applyMatrix4(hinge).toArray();
  crown(m, lid(.12, .33, .72), .2, -.12);
  const over = Array.from({ length: 8 }, (_, i) => {
    const f = .07 + .12 * i, a = f * Math.PI;
    return lid(-.3 + .05 * Math.sin(f * 15), .05 + .455 * Math.sin(a), .45 + .515 * Math.cos(a));
  });
  const down = Array.from({ length: 6 }, (_, i): Point => [.72 + .04 * Math.sin(i * 2), .2 - .12 * i, i ? .5 : .44]);
  for (const path of [over, down]) limb(0x3f9d5b, path, [.03, .06, .035, .065, .035, .06, .015], { cols: 5, rows: 9 });
}

// A hull from its stern at -x to its bow, with a deck on top. `wide`, `keel` and `rail` go by how far along it is, `rake`
// is how far the bow leans out over the water.
type Along = (u: number) => number;
type Hull = { from: number; to: number; rake: number; wide: Along; keel: Along; rail: Along };
const DECK = .7 * Math.PI;
// By the angle from the keel round to the middle of the deck, on the side towards us.
function side(h: Hull, u: number, a: number): Point {
  const low = h.keel(u), high = h.rail(u), f = Math.min(1, a / DECK) * Math.PI / 2, up = 1 - Math.cos(f) ** 1.15;
  const wide = h.wide(u) * (a > DECK ? 1 - (a - DECK) / (Math.PI - DECK) : Math.sin(f) ** .62);
  return [h.from + (h.to - h.from) * u + h.rake * u ** 5 * up, low + (high - low) * up, wide];
}
// How far round the hull a height is.
function level(h: Hull, u: number, y: number) {
  const f = Math.min(1, Math.max(0, (y - h.keel(u)) / (h.rail(u) - h.keel(u))));
  return Math.acos((1 - f) ** (1 / 1.15)) / (Math.PI / 2) * DECK;
}
// Where the hull is at that height, and straight out of it there, on either side.
function flank(h: Hull, u: number, y: number, s: number): [Point, Point] {
  const a = level(h, u, y), [x, , z] = side(h, u, a), v = (k: number, b: number) => new T.Vector3(...side(h, k, b));
  const n = v(u + .01, a).sub(v(u - .01, a)).cross(v(u, a - .02).sub(v(u, a + .02))).normalize();
  if (n.z < 0) n.negate();
  return [[x, y, s * z], [n.x, n.y, s * n.z]];
}
// Painted `below` up to the water `line` and `above` from there, and closed off at the stern.
function hull(m: Brush, h: Hull, line: number, below: number, above: number, deck: number, stern: number, rail: number) {
  m.body((u, a) => { const [x, y, z] = side(h, u, Math.abs(a)); return [x, y, Math.sign(a) * z]; }, 20, [
    { paint: below, cols: 3, until: u => level(h, u, line) },
    { paint: above, cols: 4, until: () => DECK },
    { paint: deck, cols: 1 },
  ]);
  const middle = (h.keel(0) + h.rail(0)) / 2;
  m.skin((u, v) => {
    const a = (v - .5) * TURN, [x, y, z] = side(h, 0, Math.abs(a)), k = Math.sin(u * Math.PI / 2);
    return [x - .07 * Math.cos(u * Math.PI / 2), middle + (y - middle) * k, Math.sign(a) * z * k];
  }, stern, 3, 20);
  for (const s of [-1, 1]) {
    const edge = Array.from({ length: 15 }, (_, i): Point => {
      const [x, y, z] = side(h, .005 + .985 * i / 14, DECK);
      return [x, y + .01, s * z];
    });
    m.limb(rail, edge, [.034], { cols: 5, rows: 18 });
  }
}
function porthole(m: Brush, h: Hull, u: number, y: number, r: number, rim: number, glass: number) {
  for (const s of [-1, 1]) {
    const [at, out] = flank(h, u, y, s);
    disc(m, pane(glass, rim), at, out, r, r, .022, 7);
  }
}

// The gilded wreck: a galleon with a high stern, gold all over, and the sea has grown onto it.
function galleon(m: Brush, c: number) {
  const { limb, skin, ball } = m;
  const pale = light(c, .55), rich = dark(c, .3), wood = 0x8a4b2a, green = 0x3f9d5b;
  const h: Hull = {
    from: -1.12, to: .9, rake: .24,
    wide: glide([0, .32], [.06, .37], [.3, .43], [.6, .42], [.8, .31], [.93, .15], [1, 0]),
    keel: glide([0, -.4], [.15, -.6], [.5, -.68], [.75, -.62], [.9, -.46], [1, -.16]),
    rail: glide([0, .56], [.2, .5], [.27, .42], [.33, .1], [.42, .02], [.62, .02], [.7, .08], [.76, .26], [1, .4]),
  };
  hull(m, h, -.38, wood, c, 0xc98a4b, rich, pale);
  for (const s of [-1, 1]) {
    const strake = Array.from({ length: 12 }, (_, i) => flank(h, .01 + .95 * i / 11, -.19 + .09 * (i / 5.5 - 1) ** 2, s)[0]);
    limb(rich, strake, [.026], { cols: 5, rows: 14 });
    // Barnacles and a starfish on the hull.
    patch(m, 0xff6f59, (p, q, lift) => off(...flank(h, .5 + p * .5, -.42 + q, s), lift), star(.13), [0, 0], .035, 2, .006);
    for (const [u, y, r] of [[.72, -.36, .05], [.77, -.3, .035], [.75, -.43, .032], [.2, -.38, .05]] as const) {
      const [at, out] = flank(h, u, y, s);
      disc(m, 0xe9dcc6, at, out, r, r, .035, 6);
    }
  }
  for (const u of [.4, .52, .64]) porthole(m, h, u, -.07, .066, rich, ink);
  for (const u of [.07, .17]) porthole(m, h, u, .28, .085, rich, glow);
  for (const z of [-.18, 0, .18]) {
    disc(m, pane(glow, wood), [-1.168, .28, z], [-1, 0, z], .085, .13, .025, 10);
  }
  // Square sails, set so that they show from the side.
  const [fx, fz] = [Math.cos(.75), Math.sin(.75)];
  const sail = (x: number, y: number, wide: number, high: number, striped: boolean) => {
    const [ox, oz] = [fz * wide * .56, fx * wide * .56];
    limb(wood, [[x + ox, y, -oz], [x - ox, y, oz]], [.026], { cols: 5, rows: 4 });
    skin((u, v) => {
      const f = (v - .5) * wide * (1 + .12 * u), middle = 1 - (2 * v - 1) ** 2;
      const blown = .03 + .42 * high * Math.sin(Math.PI * (.08 + .84 * u)) * (.25 + .75 * middle);
      return [x - fz * f + fx * blown, y - high * u * (1 - .05 * middle), fx * f + fz * blown];
    }, (_, v) => striped && Math.floor(v * 5) % 2 ? light(c, .25) : cream, 5, striped ? 10 : 7, undefined, undefined, true);
  };
  for (const [x, foot, top] of [[-.74, .45, 1.2], [-.14, 0, 1.42], [.46, .02, 1.18]] as const) {
    limb(wood, [[x, foot - .2, 0], [x, top, 0]], [.05, .024], { cols: 7, rows: 4 });
    // A pennant that comes to a point.
    skin((u, v) => [x - .02 - .3 * u, top - .08 - .1 * (v - .5) * (1 - u) + .025 * Math.sin(u * 5), .03 * Math.sin(u * 6)],
      0xe5404f, 5, 1, undefined, undefined, true);
  }
  sail(-.74, 1.06, .56, .42, false);
  sail(-.14, 1.24, .58, .36, false);
  sail(-.14, .8, .92, .52, true);
  sail(.46, 1.02, .5, .32, false);
  sail(.46, .64, .74, .42, true);
  // The bowsprit, a gilded scroll under it and a sail out to its tip.
  limb(wood, [[.86, .32, 0], [1.42, .62, 0]], [.05, .028], { cols: 7, rows: 4 });
  const scroll: Point[] = [[.9, -.06, 0], [1.06, .06, 0], [1.19, .24, 0], [1.2, .4, 0], [1.1, .42, 0], [1.1, .33, 0]];
  limb(pale, scroll, [.05, .06, .05, .035], { cols: 6, rows: 10 });
  skin((u, v) => {
    const [x, y] = between([[.49, 1.08], between([[1.38, .62], [.84, .42]], v)], u);
    return [x, y, .12 * Math.sin(Math.PI * v) * Math.sin(Math.PI * u)];
  }, cream, 5, 4, undefined, undefined, true);
  // A lantern at the stern, still lit.
  limb(rich, [[-1.08, .5, 0], [-1.14, .68, 0]], [.03], { cols: 6, rows: 4 });
  ball(glow, -1.15, .76, 0, .085, .1, .085);
  m.cone(rich, -1.15, .89, 0, .09, .09, .09);
  // Some of what it carried, still on deck.
  ball(0xffcf4a, .14, .03, 0, .24, .13, .2);
  for (const [x, y, z, paint] of [[.2, .12, .1, ruby], [.06, .13, -.05, gem], [.27, .09, -.07, 0x3ddc84]] as const) {
    ball(paint, x, y, z, .05, .05, .05);
  }
  // Kelp over the rail.
  for (const [u, s, long] of [[.36, 1, .42], [.4, 1, .3], [.86, 1, .4], [.34, -1, .4], [.72, -1, .46]] as const) {
    const [x, y, z] = side(h, u, DECK);
    limb(green, [0, .1, .4, .7, 1].map(f => {
      const low = y + .05 - long * f, at = f < .1 ? [x, low, z - .06] : flank(h, u, Math.min(low, y - .01), 1)[0];
      return [at[0]! + .04 * Math.sin(f * 9 + u * 20), low, s * (at[2]! + .025)] as const;
    }), [.03, .045, .04, .012], { cols: 5, rows: 8 });
  }
}

// The lost liner: three raked funnels over white decks, and every light on board still burning.
function liner(m: Brush, c: number) {
  const { limb, skin, ball } = m;
  const night = 0x1c2b4a, paint = 0xfffaf0;
  const h: Hull = {
    from: -1.26, to: 1.12, rake: .16,
    wide: glide([0, .12], [.04, .24], [.12, .32], [.3, .36], [.65, .35], [.82, .24], [.94, .1], [1, 0]),
    keel: glide([0, -.34], [.08, -.52], [.25, -.6], [.8, -.6], [.93, -.52], [1, -.38]),
    rail: glide([0, .06], [.2, 0], [.55, -.01], [.8, .06], [1, .2]),
  };
  hull(m, h, -.36, c, night, 0xd99b5c, night, paint);
  for (const s of [-1, 1]) {
    limb(paint, Array.from({ length: 12 }, (_, i) => flank(h, .01 + .97 * i / 11, -.355, s)[0]), [.014], { cols: 3, rows: 16 });
  }
  for (let i = 0; i < 9; i++) porthole(m, h, .1 + i * .093, -.14 + .05 * Math.max(0, i - 5) / 3, .046, brass, glow);
  // Two long decks with round ends, and the bridge on top.
  const deck = (x: number, y: number, long: number, wide: number, high: number, lights: number) => {
    const up = (h: number) => put(x, h, 0, 0, 0, Math.PI / 2), roof = boxy(long + .05, wide + .05, .5);
    beam(m, { paint, section: boxy(long, wide, .5), long: high, bevel: .03, cols: 16 }, up(y + high / 2));
    beam(m, { paint: light(c, .2), section: roof, long: .035, bevel: .012, cols: 16 }, up(y + high));
    for (let i = 0; i < lights; i++) for (const s of [-1, 1]) {
      const k = .86 * ((i + .5) / lights * 2 - 1), z = wide / 2 * (1 - k ** 4) ** .25 - .002;
      disc(m, glow, [x + k * long / 2, y + high * .48, s * z], [k ** 3 * .6, 0, s], .036, .042, .014, 6);
    }
  };
  deck(-.12, -.03, 1.56, .54, .24, 8);
  deck(-.16, .21, 1.22, .42, .19, 6);
  deck(.27, .4, .3, .4, .17, 2);
  for (const z of [-.1, 0, .1]) disc(m, night, [.415, .49, z], [1, 0, z], .035, .05, .016, 6);
  // Straight up, a white band, a black top that is a little wider, and down into the dark.
  const funnel = [[.125, 0], [.125, .28], [.125, .37], [.125, .46], [.137, .56], [.1, .55], [0, .5]] as const;
  for (const x of [-.62, -.28, .04]) {
    skin((u, v) => {
      const [r, y] = between(funnel, u * 6);
      return [1.15 * r * Math.cos(TURN * v), y, r * Math.sin(TURN * v)];
    }, u => u > .5 ? ink : u > 1 / 6 && u < 1 / 3 ? paint : c, 6, 16, put(x, .39, 0, 0, 0, .16));
  }
  // Lifeboats, under their canvas.
  const boat = glide([0, .006], [.2, .045], [.5, .055], [.8, .045], [1, .02]);
  for (const x of [-.45, .05]) for (const z of [-.25, .25]) {
    arm(m, 0xffe3b0, 0xb5713a, [[x - .13, .28, z], [x, .265, z * 1.02], [x + .13, .28, z]], boat, { rows: 5, cols: 6, half: .3 });
  }
  // Lamps on a line from the bow over both masts to the stern.
  const line: Point[] = [[1.22, .22, 0], [.76, 1.14, 0], [-.92, 1.14, 0], [-1.24, .1, 0]];
  for (const x of [.76, -.92]) limb(0xc98a4b, [[x, 0, 0], [x, 1.18, 0]], [.03, .018], { cols: 6, rows: 3 });
  for (const [n, lamps] of [3, 7, 3].entries()) {
    const [ax, ay] = line[n]!, [bx, by] = line[n + 1]!;
    const at = (f: number): Point => [ax + (bx - ax) * f, ay + (by - ay) * f - .06 * Math.sin(Math.PI * f), 0];
    limb(night, [0, .25, .5, .75, 1].map(at), [.007], { cols: 3, rows: 7 });
    for (let i = 0; i < lamps; i++) {
      const [x, y] = at((i + .5) / lamps);
      ball(i % 2 ? glow : 0xffc94a, x, y - .025, 0, .032, .035, .032);
    }
  }
}
const ship: Draw = (m, c, id) => id === 28 ? liner(m, c) : galleon(m, c);

export const FINDS = {
  squid, turtle, crab, bottle, chest, ship,
} satisfies Record<string, Draw>;
