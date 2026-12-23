// The guardians and the Titans: phoenixes, dragons and the crowned ones.
import * as T from 'three';
import { glide, put, type Brush, type Paint, type Point } from './haulkit';
import type { Draw } from './haulfish';

const ink = 0x0e1a2c, cream = 0xfff3d6, blush = 0xff9fb0;
const mix = (a: number, b: number, much: number) => new T.Color(a).lerp(new T.Color(b), much).getHex();
// The same colour in the shade.
const deep = (c: number) => new T.Color(c).offsetHSL(-.015, 0, -.1).getHex();
const point = (v: T.Vector3): Point => [v.x, v.y, v.z];

// What grows out of a body is gold, but ice on the two from the cold seas, teal on the eclipse and embers on the sun.
function trimOf(id: number, gold: boolean) {
  if (gold) return cream;
  if (id === 32 || id === 64) return 0xeafaff;
  return id === 34 ? 0x65fff8 : id === 87 ? 0xff5a2c : 0xffbb38;
}

// The line something grows along, a body from its tail to its head or a feather from its root to its tip. At `u` of
// the way: its middle, and from there the way ahead, to the right and to the belly. `broad` is where the right is.
function spine(path: Point[], broad: Point = [0, 0, 1]) {
  const curve = new T.CatmullRomCurve3(path.map(p => new T.Vector3(...p)), false, 'centripetal');
  const frame = (u: number) => {
    const f = T.MathUtils.clamp(u, 0, 1), ahead = curve.getTangentAt(f), right = new T.Vector3(...broad);
    right.addScaledVector(ahead, -right.dot(ahead)).normalize();
    return { at: curve.getPointAt(f), ahead, right, belly: ahead.clone().cross(right) };
  };
  // Every ring of a skin asks for the same few places over and over.
  const known = new Map<number, ReturnType<typeof frame>>();
  return (u: number) => {
    const here = known.get(u) ?? frame(u);
    known.set(u, here);
    return here;
  };
}
type Line = ReturnType<typeof spine>;
// The skin around such a line, for `body`: the angle 0 is the middle of the belly.
type Along = (u: number) => number;
const around = (line: Line, high: Along, wide: Along) => (u: number, angle: number): Point => {
  const { at, belly, right } = line(u);
  return point(at.clone().addScaledVector(belly, high(u) * Math.cos(angle)).addScaledVector(right, wide(u) * Math.sin(angle)));
};

// How broad a feather or a flame is on its way out: slim at the root, broadest at `belly` and pointed at the tip.
const blade = (wide: number, root = .4, belly = .62) => (u: number) =>
  wide * (u < belly ? root + (1 - root) * Math.sin(u / belly * Math.PI / 2) : (1 - ((u - belly) / (1 - belly)) ** 2) ** .8);
function feather({ skin }: Brush, paint: Paint, line: Line, wide: Along, thick: number, rows = 7) {
  const at = around(line, u => Math.min(thick, .35 * wide(u)), wide);
  // More rings towards the tip, where it turns.
  const along = (u: number) => 1 - (1 - u) ** 1.6;
  skin((u, v) => at(along(u), 2 * Math.PI * v), typeof paint === 'number' ? paint : (u, v) => paint(along(u), v), rows, 6);
}

// A head from the nape at `from` to the nose at `to`, along x: how high its middle is, half its height and half its width.
function skull(at: Point, from: number, to: number, mid: Along, high: Along, wide: Along) {
  return (u: number, angle: number): Point => {
    const x = from + (to - from) * (.5 - .5 * Math.cos(Math.PI * u));
    const shut = Math.sqrt(Math.max(0, 1 - Math.max(0, 1 - (x - from) / high(from), 1 - (to - x) / high(to)) ** 2));
    return [at[0] + x, at[1] + mid(x) - high(x) * shut * Math.cos(angle), at[2] + wide(x) * shut * Math.sin(angle)];
  };
}
// Straight out of a surface like that, for whatever lies on it.
function outward(at: (u: number, angle: number) => Point, u: number, angle: number): Point {
  const e = .004, step = (du: number, da: number) => new T.Vector3(...at(u + du, angle + da)).sub(new T.Vector3(...at(u - du, angle - da)));
  const n = step(0, e).cross(step(e, 0)).normalize();
  return point(n.multiplyScalar(n.z * angle < 0 ? -1 : 1));
}

const phoenix: Draw = (m, c, id, gold) => {
  const { body, dome, eye, limb, skin } = m;
  const trim = trimOf(id, gold), dark = deep(c);
  const flame = (u: number) => mix(c, trim, T.MathUtils.smoothstep(u, .3, .85));
  // It leaps: the tail low behind, the chest out, the neck a swan's.
  const line = spine([[-.58, -.52, 0], [-.34, -.43, 0], [-.06, -.29, 0], [.2, -.14, 0], [.33, .12, 0], [.33, .38, 0],
    [.45, .62, 0]]);
  const girth = glide([0, .03], [.12, .11], [.36, .25], [.5, .275], [.66, .21], [.82, .14], [1, .14]);
  body(around(line, girth, girth), 18, [
    { paint: mix(cream, c, .12), cols: 3, until: glide([0, .2], [.3, .8], [.6, 1.05], [.85, .9], [1, .7]) },
    { paint: c, cols: 5 },
  ]);
  const head: Point = [.52, .66, 0], r = .265;
  const at = (h: number, angle: number): Point =>
    [head[0] + r * 1.03 * Math.sin(h) * Math.cos(angle), head[1] - r * Math.cos(h), r * .97 * Math.sin(h) * Math.sin(angle)];
  body((u, angle) => at(Math.PI * u, angle), 13, [
    { paint: c, cols: 2, until: glide([.6, 0], [.68, .2], [.8, .7]) },
    { paint: cream, cols: 4, until: glide([.08, 0], [.25, .8], [.5, 1.1], [.68, .98], [.8, .7]) },
    { paint: c, cols: 4 },
  ]);
  for (const side of [-1, 1]) {
    const facing = (h: number, a: number): Point => [Math.sin(h) * Math.cos(a), -Math.cos(h), side * Math.sin(h) * Math.sin(a)];
    eye(at(1.7, side * .62), facing(1.7, .62), .066, false);
    dome(blush, at(1.28, side * .95), facing(1.28, .95), .05, .033, .014);
  }
  limb(gold ? 0xff9422 : 0xffa928, [[.71, .64, 0], [.85, .635, 0], [.94, .57, 0]], [.08, .058, .012], { cols: 8, rows: 8 });
  // Flames for a crest, blown back.
  for (const [turn, long, z] of [[.4, .46, 0], [.9, .44, .1], [.9, .44, -.1], [1.4, .36, 0]] as const) {
    const x = head[0] - .8 * r * Math.sin(turn), y = head[1] + .8 * r * Math.cos(turn);
    const on = (far: number, a: number, out: number): Point => [x - far * Math.sin(a), y + far * Math.cos(a), z * out];
    const line = spine([on(0, 0, .6), on(long * .5, turn - .08, 1), on(long, turn + .2, 1.2)], [Math.cos(turn), Math.sin(turn), 0]);
    feather(m, flame, line, blade(.105, .5, .45), .05);
  }
  for (const side of [-1, 1]) {
    // A wing is an arm and the feathers along it, long at its end and short by the body, under a shorter layer. It is
    // held up and open to the front.
    const up = new T.Vector3(-.3, .9, .36 * side).normalize(), back = new T.Vector3(-.9, 0, .42 * side);
    back.addScaledVector(up, -back.dot(up)).normalize();
    const face = up.clone().cross(back), shoulder = new T.Vector3(.02, -.16, .15 * side);
    const inWing = (u: number, b: number) => shoulder.clone().addScaledVector(up, u).addScaledVector(back, b);
    const layer = (long: number, short: number, wide: Along, thick: number, paint: Paint, rows: number) => {
      for (let i = 0; i < 7; i++) {
        const f = i / 6, a = -.05 + 1.65 * f ** 1.1, l = long + (short - long) * f ** .8;
        const root = inWing(.54 - .5 * f, .02 + .05 * f);
        const way = up.clone().multiplyScalar(Math.cos(a)).addScaledVector(back, Math.sin(a));
        const across = back.clone().multiplyScalar(Math.cos(a)).addScaledVector(up, -Math.sin(a));
        const on = (far: number, bend: number) => point(root.clone().addScaledVector(way, far * l).addScaledVector(across, bend * l));
        // Each lies a little over the next.
        const line = spine([on(0, 0), on(.35, -.05), on(.7, 0), on(1, .18)], point(across.addScaledVector(face, .25)));
        feather(m, paint, line, wide, thick, rows);
      }
    };
    layer(1.02, .42, blade(.14), .02, flame, 7);
    layer(.5, .24, blade(.135, .4, .85), .055, dark, 5);
    limb(c, ([[-.04, 0], [.26, -.06], [.56, .02]] as const).map(([u, b]) => point(inWing(u, b))), [.12, .1, .06], { cols: 8, rows: 9 });
  }
  // The tail streams behind, an eye at the end of every feather.
  for (const [rise, z] of [[1, 0], [0, .26], [0, -.26]] as const) {
    const line = spine([[-.44, -.47, z * .1], [-.74, -.68 + .06 * rise, z * .5], [-1.08, -.7 + .3 * rise, z],
      [-1.34 + .08 * rise, -.46 + .5 * rise, z * 1.2], [-1.4 + .16 * rise, -.18 + .56 * rise, z * 1.2]], [.3, 1, -z * 1.2]);
    const wide = glide([0, .05], [.45, .055], [.66, .12], [.82, .17], [.94, .11], [1, 0]);
    feather(m, u => u > .93 ? trim : c, line, wide, .035, 12);
    for (const face of [-1, 1]) for (const [paint, size, lift] of [[trim, .115, .002], [dark, .066, .02]] as const) skin((u, v) => {
      const along = .81 + size * u * Math.cos(2 * Math.PI * v), across = size * u * Math.sin(2 * Math.PI * v);
      const { at, right, belly } = line(along);
      const high = .035 * Math.sqrt(1 - (across / wide(along)) ** 2) + lift + .02 * (1 - u * u);
      return point(at.clone().addScaledVector(right, across).addScaledVector(belly, face * high));
    }, paint, 2, 12);
  }
};

const dragon: Draw = (m, c, id, gold) => {
  const { body, cone, dome, eye, limb, plate } = m;
  const trim = trimOf(id, gold), dark = deep(c), pale = mix(cream, trim, .25);
  // Its way through the waves: down, over a hump and up into the neck, walked by the slope of it so that it never bends
  // sharper than it is thick.
  const slope = glide([0, -1.7], [.29, 1], [.55, -1.2], [.87, 1.7], [1, 1.4]), path: Point[] = [[-1.2, .2, 0]];
  for (let i = 0; i < 30; i++) {
    const [x, y] = path[i]!, a = slope((i + .5) / 30);
    path.push([x + .107 * Math.cos(a), y + .107 * Math.sin(a), 0]);
  }
  const line = spine(path);
  const girth = glide([0, .05], [.18, .12], [.32, .18], [.5, .22], [.72, .24], [.86, .215], [1, .185]);
  const rows = 44;
  body(around(line, girth, girth), rows, [
    { paint: u => Math.floor(u * rows) % 4 ? pale : mix(pale, c, .4), cols: 2, until: () => .85 },
    { paint: c, cols: 5 },
  ]);
  // Spikes down the back, none where it is hollow and they would meet.
  const spikes = [[.05, .11], [.11, .1], [.3, .17], [.37, .23], [.445, .28], [.52, .25], [.59, .18], [.89, .16], [.95, .23]] as const;
  for (const [u, size] of spikes) {
    const { at, ahead, belly } = line(u);
    const on = (along: number, out: number) =>
      point(at.clone().addScaledVector(ahead, along * size).addScaledVector(belly, -girth(u) * .9 - out * size));
    feather(m, trim, spine([on(.1, -.1), on(-.05, .5), on(-.5, 1.05)], point(ahead)), blade(size * .42, 1, .1), .035, 5);
  }
  const head = skull([.56, .52, 0], -.36, .54, glide([-.3, .02], [.05, .03], [.3, -.09], [.5, -.1]),
    glide([-.36, .28], [-.1, .35], [.06, .33], [.25, .22], [.4, .19], [.54, .18]),
    glide([-.36, .26], [-.1, .36], [.06, .345], [.25, .26], [.4, .26], [.54, .23]));
  const lip = glide([.22, 0], [.36, .5], [.47, 1.24], [.6, 1.12], [.8, 1.2], [1, 1.3]);
  body(head, 20, [{ paint: pale, cols: 3, until: lip }, { paint: c, cols: 6 }]);
  for (const side of [-1, 1]) {
    eye(head(.54, side * 2.05), outward(head, .54, side * 2.05), .085);
    dome(blush, head(.56, side * 1.5), outward(head, .56, side * 1.5), .06, .038, .014);
    dome(ink, head(.86, side * 2.5), outward(head, .86, side * 2.5), .026, .02, .012);
    limb(trim, [[.44, .8, side * .13], [.32, 1, side * .2], [.14, 1.12, side * .25], [.04, 1.28, side * .23]],
      [.075, .06, .045, .012], { cols: 7, rows: 9 });
    limb(trim, [[.25, 1.04, side * .22], [.26, 1.16, side * .28], [.33, 1.25, side * .3]], [.038, .032, .01], { cols: 5, rows: 6 });
    limb(trim, [[.94, .42, side * .22], [1.08, .33, side * .36], [1.0, .15, side * .43], [1.1, 0, side * .45],
      [1.22, .05, side * .45]], [.03, .026, .022, .018, .008], { cols: 4, rows: 22 });
    plate(u => u > .75 ? trim : c, [[.02, -.1], [.02, .12], [-.22, .32], [-.24, .12], [-.42, .02], [-.26, -.08], [-.22, -.24]],
      .04, put(.4, .52, side * .31, 0, side * .75, .15), [-.05, 0], 3);
    limb(c, [[.4, -.2, side * .14], [.55, -.27, side * .3], [.73, -.18, side * .29]], [.1, .09, .085], { cols: 7, rows: 8 });
    for (let i = -1; i <= 1; i++) cone(trim, .76, -.185, side * .29 + i * .052, .026, .11, .026, -1.75);
  }
  plate(u => u > .78 ? trim : u > .45 ? c : dark, [[.04, -.06], [.16, .16], [.12, .34], [-.02, .62], [-.12, .4], [-.3, .42], [-.26, .16], [-.1, -.04]],
    .05, put(-1.2, .16, 0, 0, 0, .1), [0, .1], 4);
};

const crown: Draw = (m, c, id, gold) => {
  const { body, dome, eye, plate, skin } = m;
  const trim = trimOf(id, gold), dark = deep(c), pale = mix(cream, trim, .4);
  // The tail is rolled up in front, the belly out, the neck arched like a horse's.
  const curl: Point[] = Array.from({ length: 10 }, (_, i) => {
    const f = i / 9, a = Math.PI * (3.35 - 2.35 * f), r = .07 + .27 * f ** 1.1;
    return [.13 + r * Math.cos(a), -.68 + r * Math.sin(a), 0];
  });
  const line = spine([...curl, [-.18, -.4, 0], [-.12, -.12, 0], [-.09, .14, 0], [-.09, .38, 0], [-.06, .6, 0]]);
  const girth = glide([0, 0], [.025, .035], [.3, .085], [.52, .14], [.64, .21], [.76, .32], [.87, .26], [.95, .19], [1, .18]);
  const rows = 48;
  const proud = glide([.55, 1], [.78, 1.3], [1, 1.1]);
  const at = (u: number, angle: number, lift = 0) =>
    around(line, u => girth(u) * (Math.cos(angle) > 0 ? proud(u) : .85) + lift, u => girth(u) + lift)(u, angle);
  body(at, rows, [
    { paint: u => Math.floor(u * rows) % 4 ? pale : mix(pale, c, .4), cols: 3, until: () => .95 },
    { paint: c, cols: 5 },
  ]);
  // A collar where the neck goes into the head.
  skin((u, v) => at(.9 + .055 * u, 2 * Math.PI * v, .045 * Math.sin(Math.PI * u) - .005), trim, 5, 22);
  dome(trim, at(.885, 0), outward(at, .885, .001), .075, .075, .025);
  dome(dark, at(.885, 0, .015), outward(at, .885, .001), .05, .05, .025);
  const head = skull([.02, .72, 0], -.36, .58, glide([-.3, .02], [.05, .02], [.3, -.1], [.6, -.14]),
    glide([-.36, .28], [-.08, .35], [.08, .32], [.27, .15], [.4, .1], [.58, .125]),
    glide([-.36, .26], [-.08, .35], [.08, .33], [.27, .155], [.4, .1], [.58, .12]));
  body(head, 20, [{ paint: pale, cols: 3, until: glide([.25, 0], [.45, .8], [.7, 1.2], [1, 1.4]) }, { paint: c, cols: 6 }]);
  for (const side of [-1, 1]) {
    eye(head(.52, side * 2), outward(head, .52, side * 2), .085);
    dome(blush, head(.52, side * 1.4), outward(head, .52, side * 1.4), .055, .036, .014);
    plate(u => u > .75 ? trim : c, [[.02, -.1], [.02, .12], [-.2, .28], [-.24, .1], [-.4, .02], [-.26, -.08], [-.2, -.22]],
      .04, put(-.12, .68, side * .3, 0, side * .75, .1), [-.05, 0], 3);
  }
  // The fin on its back.
  plate(u => u > .78 ? trim : u > .45 ? c : dark, [[.05, -.3], [.05, .3], [-.16, .36], [-.22, .22], [-.36, .18], [-.34, .02], [-.42, -.1],
    [-.28, -.18], [-.2, -.32]], .05, put(-.3, .02, 0), [0, 0], 4);
  // The crown: a band, and crystals grown out of it.
  const crystal = (foot: Point, way: Point, w: number, h: number) => {
    const turn = new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), new T.Vector3(...way).normalize());
    const place = new T.Matrix4().compose(new T.Vector3(...foot), turn, new T.Vector3(w, h, w));
    for (let i = 0; i < 6; i++) for (const [low, high, from, to] of [[.7, 1, 0, .68], [1, .02, .68, 1]] as const) {
      const corner = (k: number, r: number, y: number) => new T.Vector3(r * Math.cos(k * Math.PI / 3), y, r * Math.sin(k * Math.PI / 3));
      skin((u, v) => {
        const r = low + (high - low) * u, y = from + (to - from) * u;
        return v > .5 ? [0, y, 0] : point(corner(i, r, y).lerp(corner(i + 1, r, y), 4 * v - .5));
      }, [trim, mix(trim, 0xffffff, .25), deep(deep(trim))][i % 3]!, 1, 1, place, (_, j) => .125 + .25 * j);
    }
  };
  skin((u, v) => {
    const a = 2 * Math.PI * v, b = Math.PI * (1.3 * u - .4), r = .205 + .05 * Math.cos(b);
    return [-.04 + r * Math.cos(a), 1.02 + .05 * Math.sin(b), r * Math.sin(a)];
  }, trim, 6, 24);
  for (let i = 0; i < 7; i++) {
    const a = i * 2 * Math.PI / 7, x = Math.cos(a), z = Math.sin(a);
    crystal([-.04 + .19 * x, 1.03, .19 * z], [.28 * x, 1, .28 * z], .06, .32 + .06 * x);
    const b = a + Math.PI / 7;
    dome(dark, [-.04 + .25 * Math.cos(b), 1.02, .25 * Math.sin(b)], [Math.cos(b), 0, Math.sin(b)], .03, .03, .02);
  }
  crystal([-.04, 1.02, 0], [0, 1, 0], .1, .46);
};

export const BEASTS = { phoenix, dragon, crown } satisfies Record<string, Draw>;
