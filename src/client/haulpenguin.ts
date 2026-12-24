// The crew are penguins. Each is drawn from its feet up, looking along +x, so a boat can turn it to the camera.
// The skipper's flippers are meshes of their own and can wave. A deckhand is a single draw.
import * as T from 'three';
import { glide, model, put, type Brush, type Point } from './haulkit';

const ink = 0x0e1a2c, white = 0xfffaf0, orange = 0xff9422, brass = 0xffb42e, gem = 0x57e6ff, ruby = 0xff3b4e;
// The coat everyone wears, and the legend's.
const navy = 0x1f3556, gold = 0xffbe24;

// One soft shape from the seat to the top of a big round head, a little narrower at the neck.
const BASE = .03, TOP = 1.03;
const girth = glide([.03, .2], [.08, .272], [.16, .325], [.27, .345], [.4, .318], [.52, .285], [.62, .296], [.74, .318], [.85, .294], [.93, .23], [.99, .13], [1.03, .06]);
export function shape(y: number, angle: number, lift = 0): Point {
  const shut = Math.sqrt(Math.max(0, Math.min(1, (y - BASE) / .05, (TOP - y) / .05)));
  const r = girth(y) * shut + lift;
  return [r * Math.cos(angle) + .03 * Math.exp(-(((y - .25) / .16) ** 2)), y, r * Math.sin(angle)];
}
// Straight out of the body at that spot, for whatever is stuck on it.
export function outward(y: number, angle: number): Point {
  const e = .01, slope = (girth(y + e) - girth(y - e)) / (2 * e), k = Math.hypot(1, slope);
  return [Math.cos(angle) / k, -slope / k, Math.sin(angle) / k];
}
// The white runs from the belly up into a face like a heart: `brow` is where the coat comes down between the eyes.
const front = glide([.03, 0], [.1, .62], [.26, .92], [.42, .8], [.54, .68], [.64, .84], [.76, 1.02], [.86, .95], [.94, .56]);
const brow = glide([.84, 0], [.88, .16], [.94, .56]);

// `fine` is how closely the skin is cut: a deckhand is small and there are many.
function figure({ ball, body, dome, eye }: Brush, coat: number, fine = 3) {
  // More rings where it closes, and one right where the heart's two tops are.
  const height = glide([0, .03], [.08, .06], [.7, .82], [.86, .94], [1, TOP]);
  body((u, angle) => shape(height(u), angle), 10 * fine - 2, [
    { paint: coat, cols: fine - 1, until: u => brow(height(u)) },
    { paint: white, cols: fine + 2, until: u => front(height(u)) },
    { paint: coat, cols: 2 * fine },
  ]);
  ball(coat, -.33, .13, 0, .11, .05, .09, -.35);
  for (const side of [-1, 1]) {
    const look = .43 * side, cheek = .74 * side;
    eye(shape(.772, look, -.004), outward(.772, look), .054, false);
    dome(0xffa3b1, shape(.685, cheek, -.004), outward(.7, cheek), .05, .032, .012);
    ball(orange, .16, .034, side * .135, .15, .034, .085, 0, -side * .22);
    for (let i = -1; i <= 1; i++) ball(orange, .285, .034, side * .163 + i * .05, .045, .03, .032);
  }
  // A short broad beak, a shade darker below.
  ball(0xe9730f, .335, .674, 0, .07, .026, .06);
  ball(orange, .35, .695, 0, .092, .034, .078, -.12);
}

// Beads around the neck.
function collar({ ball }: Brush, n: number, size: number, paint: (i: number) => number, y = .57) {
  for (let i = 0; i < n; i++) {
    const [px, py, pz] = shape(y + .012 * Math.sin(i * 5), i * 2 * Math.PI / n, .02);
    ball(paint(i), px, py, pz, size, size, size);
  }
}
// A band of cloth around the body from `low` to `high`, bulging a little.
function wrap({ skin }: Brush, paint: number, low: number, high: number, thick: number, rows = 5) {
  skin((u, v) => shape(low + (high - low) * u, 2 * Math.PI * v, -.01 + thick * Math.sqrt(Math.sin(Math.PI * u))), paint, rows, 24);
}
export function shades({ box, limb, dome }: Brush, frame: number, lens: number) {
  for (const side of [-1, 1]) {
    const a = .42 * side;
    dome(frame, shape(.775, a, .02), outward(.775, a), .098, .078, .02);
    dome(lens, shape(.775, a, .03), outward(.775, a), .078, .06, .018);
    dome(0xffffff, shape(.803, a - .07, .046), outward(.775, a), .022, .01, .004, .6);
    limb(frame, [shape(.785, side * .7, .012), shape(.785, side * 1.1, .012), shape(.775, side * 1.6, .01)], [.012], { cols: 5 });
  }
  box(frame, .345, .79, 0, .02, .022, .07);
}
function crown({ ball, cone, tube, skin }: Brush) {
  const at = (h: number, a: number, r: number): Point => [r * Math.cos(a), h, r * Math.sin(a)];
  skin((u, v) => at(.935 + .1 * u, 2 * Math.PI * v, .195 + .02 * u + .012 * Math.sin(Math.PI * u)), brass, 3, 24);
  tube(0xffd36b, 0, .94, 0, .212, .022, .212);
  ball(0xd2203f, 0, 1.03, 0, .185, .09, .185);
  for (let i = 0; i < 6; i++) {
    const a = i * Math.PI / 3, [x, , z] = at(0, a, .2);
    cone(brass, x, 1.075, z, .055, .13, .055);
    ball(i % 2 ? ruby : gem, x * 1.02, 1.15, z * 1.02, .03, .03, .03);
    ball(i % 2 ? gem : ruby, x * 1.07, .985, z * 1.07, .02, .026, .02);
  }
}
// A heart lying on the belly or anywhere else on the body.
function heart({ plate }: Brush, paint: number, y: number, size: number) {
  const [x, , z] = shape(y, 0, .004), [, tilt] = outward(y, 0);
  plate(paint, [[0, -1], [.62, -.38], [.95, .25], [.72, .78], [.3, .8], [0, .48], [-.3, .8], [-.72, .78], [-.95, .25], [-.62, -.38]].map(([a, b]) => [a! * size, b! * size]),
    size * .32, put(x, y, z, 0, Math.PI / 2, 0).multiply(new T.Matrix4().makeRotationX(-Math.asin(tilt))));
}

// What was in a present from under the Christmas tree (haultree.ts), after all the looks there are to earn.
export const SANTA = 7;

// One name per look, in the order a skipper earns them (core/haul.ts, OUTFITS).
function dress(m: Brush, look: number, tint: number) {
  const { ball, box, cone, tube, limb, skin, dome } = m;
  if (look === 1) {
    // A striped party hat that will not sit straight, and a bow tie.
    skin((u, v) => {
      const r = .175 * (1 - u), a = 2 * Math.PI * v;
      return [.02 + .075 * u + r * Math.cos(a), .955 + .4 * u - .05 * r * Math.cos(a) / .175, r * Math.sin(a)];
    }, (u, v) => (u * 3.2 + v) % 1 < .42 ? 0xfff26b : 0xff3d9a, 16, 24);
    limb(0x59e0ff, Array.from({ length: 13 }, (_, i) => {
      const a = i * Math.PI / 6;
      return [.02 + .176 * Math.cos(a), .972 - .05 * Math.cos(a), .176 * Math.sin(a)] as const;
    }), [.024], { rows: 24, cols: 6 });
    ball(0xfff26b, .1, 1.37, 0, .06, .06, .06);
    for (const side of [-1, 1]) ball(ruby, .312, .575, side * .075, .035, .052, .07, 0, 0, side * .25);
    ball(0xc81e3a, .33, .575, 0, .034, .034, .03);
  } else if (look === 2) {
    // A captain's cap with a badge, a moustache, gold on the shoulders and buttons down the front.
    skin((u, v) => {
      const r = glide([0, .245], [.35, .3], [.75, .31], [1, 0])(u), a = 2 * Math.PI * v;
      return [-.01 + r * Math.cos(a), .985 + .1 * Math.sin(u * 1.6) + .06 * r * Math.cos(a) / .3, r * Math.sin(a)];
    }, 0xffffff, 8, 26);
    skin((u, v) => { const a = 2 * Math.PI * v; return [.25 * Math.cos(a), .915 + .085 * u + .02 * Math.cos(a), .25 * Math.sin(a)]; }, 0x16315a, 2, 26);
    ball(ink, .235, .915, 0, .12, .02, .17, -.28);
    dome(brass, [.262, .985, 0], [1, .2, 0], .045, .045, .02);
    wrap(m, 0x16315a, .53, .59, .03);
    for (const side of [-1, 1]) {
      limb(0x8a5230, [[.355, .655, side * .01], [.36, .635, side * .06], [.335, .632, side * .115], [.3, .665, side * .155]], [.03, .032, .018, .006], { cols: 7 });
      ball(brass, 0, .575, side * .28, .1, .03, .07, 0, 0, side * .45);
      for (let i = -1; i <= 1; i++) ball(0xffd36b, i * .055, .55, side * .345, .022, .035, .022);
    }
    for (const y of [.46, .36, .26]) dome(brass, shape(y, 0), outward(y, 0), .024, .024, .014);
  } else if (look === 3) {
    // A mohawk in every colour, shades and a medallion.
    const rainbow = [ruby, 0xff9a1f, 0xffe14a, 0x3ddc84, 0x35b8ff, 0xb46bff];
    rainbow.forEach((paint, i) => {
      const a = -.62 + i * .36, x = .2 * Math.cos(a + Math.PI / 2) * -1, y = .83 + .2 * Math.sin(a + Math.PI / 2);
      const [dx, dy] = [-Math.cos(a + Math.PI / 2), Math.sin(a + Math.PI / 2)];
      limb(paint, [[-x * 1, y, 0], [-(x + dx * .13), y + dy * .13, 0], [-(x + dx * .2) - .05, y + dy * .24, 0]], [.075, .06, .012], { cols: 8, flat: .55 });
    });
    shades(m, 0xff2fa0, 0x1a1030);
    limb(brass, [-2.6, -1.5, -.9, -.4, 0, .4, .9, 1.5, 2.6].map(a => shape(a * a > 2.25 ? .57 : .57 - .15 * Math.cos(a) ** 2, a, .012)), [.014], { cols: 5, rows: 24 });
    dome(brass, shape(.4, 0, .012), outward(.4, 0), .072, .072, .022);
    dome(gem, shape(.4, 0, .03), outward(.4, 0), .034, .034, .014);
  } else if (look === 4) {
    // A feather boa, a tiara, heart-shaped glasses and long lashes.
    collar(m, 15, .078, i => i % 2 ? 0xffa3d7 : 0xff5fb2);
    for (const [y, a] of [[.5, .55], [.41, .6], [.32, .56], [.24, .62]] as const) { const [x, , z] = shape(y, a, .02); ball(y % .18 < .09 ? 0xff5fb2 : 0xffa3d7, x, y, z, .066, .066, .066); }
    limb(brass, Array.from({ length: 7 }, (_, i) => shape(.945 - .012 * Math.abs(i - 3), (i - 3) * .42, .012)), [.016], { cols: 6, rows: 18 });
    for (let i = -2; i <= 2; i++) {
      const [x, y, z] = shape(.96, i * .4, 0), tall = .13 - .03 * Math.abs(i);
      cone(brass, x, y + tall / 2, z, .03, tall, .03);
      ball(i % 2 ? 0xff5fb2 : gem, x, y + tall, z, .024, .024, .024);
    }
    for (const side of [-1, 1]) {
      const a = .42 * side, [x, , z] = shape(.775, a, .026);
      m.plate(0xff3d7f, [[0, -1], [.62, -.38], [.95, .25], [.72, .78], [.3, .8], [0, .48], [-.3, .8], [-.72, .78], [-.95, .25], [-.62, -.38]].map(([p, q]) => [p! * .098, q! * .092]),
        .022, put(x, .775, z, 0, Math.PI / 2 - a, 0));
      dome(0xffffff, shape(.81, a - .1, .05), outward(.775, a), .018, .012, .005, .5);
      limb(0xff3d7f, [shape(.785, side * .7, .012), shape(.785, side * 1.1, .012), shape(.775, side * 1.6, .01)], [.011], { cols: 5 });
    }
    box(0xff3d7f, .35, .785, 0, .02, .02, .06);
    heart(m, 0xff3d7f, .34, .075);
  } else if (look === 5 || look === 6) {
    // An ermine collar, white with black tips, and a crown. The legend needs no cape: the coat is gold.
    if (look === 5) skin((u, v) => {
      // It hangs from the collar, spread behind and to the sides, in folds.
      const a = Math.PI + (v - .5) * (3.1 + .5 * u), r = .3 + .2 * u + .018 * u * Math.sin(v * 34);
      return [r * Math.cos(a), .56 - .5 * u, r * 1.12 * Math.sin(a)];
    }, (u, v) => u > .88 || v < .06 || v > .94 ? 0xffd36b : 0x7a35c9, 8, 30, undefined, undefined, true);
    else shades(m, ink, 0x2b4468);
    wrap(m, 0xffffff, .505, .605, .055, 6);
    for (let i = 0; i < 9; i++) {
      const a = (i + .5) * 2 * Math.PI / 9, y = .555 + .018 * (i % 2 ? 1 : -1);
      dome(ink, shape(y, a, .038), outward(y, a), .014, .024, .01);
    }
    crown(m);
  } else if (look === SANTA) {
    // A red hat that flops over to one side, a beard that is not quite straight, and a belt with a buckle.
    m.limb(0xe3263c, [[0, .92, 0], [-.01, 1.1, .01], [-.06, 1.27, .06], [-.1, 1.3, .19], [-.1, 1.2, .3]], [.3, .235, .15, .085, .045], { cols: 18, rows: 24 });
    for (let i = 0; i < 14; i++) { const a = i * Math.PI / 7; ball(white, .285 * Math.cos(a), .935 + .012 * (i % 2), .285 * Math.sin(a), .075, .068, .075); }
    ball(white, -.1, 1.15, .33, .085, .085, .085);
    for (let i = 0; i < 9; i++) {
      const a = (i - 4) * .235, long = .13 - .012 * Math.abs(i - 4) ** 1.4, [x, y, z] = shape(.6 + .012 * Math.abs(i - 4), a, .03);
      ball(white, x, y - long * .5, z, .062, long, .062);
    }
    for (const side of [-1, 1]) limb(white, [shape(.66, side * .03, .05), shape(.655, side * .2, .055), shape(.69, side * .4, .03)], [.04, .038, .008], { cols: 7 });
    wrap(m, ink, .2, .265, .02);
    box(brass, shape(.232, 0, .02)[0], .232, 0, .03, .105, .13);
    box(ink, shape(.232, 0, .03)[0], .232, 0, .03, .055, .075);
    collar(m, 15, .055, () => white);
  } else {
    // The sou'wester everyone starts in, and a scarf in the boat's colour.
    skin((u, v) => {
      const a = 2 * Math.PI * v, back = .5 - .5 * Math.cos(a);
      const r = glide([0, .285], [.55, .33], [1, .375])(u) + .1 * u * back;
      return [r * Math.cos(a), .925 - .012 * u - .075 * u * back + .035 * u * u * (1 - back), r * Math.sin(a) * .98];
    }, 0xf5a81c, 4, 26, undefined, undefined, true);
    skin((u, v) => {
      const a = 2 * Math.PI * v, r = .292 * Math.cos(u * Math.PI / 2) ** .8;
      return [r * Math.cos(a) - .005, .92 + .215 * Math.sin(u * Math.PI / 2), r * Math.sin(a)];
    }, 0xffc53a, 7, 24);
    ball(0xf5a81c, -.005, 1.14, 0, .035, .022, .035);
    wrap(m, tint, .52, .605, .05, 6);
    limb(tint, [shape(.55, 1.05, .035), shape(.46, 1.1, .055), shape(.35, 1.02, .045)], [.055, .06, .062], { cols: 8, flat: .45 });
  }
}

const wing = [[0, .05], [.085, 0], [.105, -.14], [.085, -.29], [.03, -.42], [-.035, -.4], [-.08, -.27], [-.095, -.12], [-.075, 0]] as const;

// A whole penguin in what it has on, first its figure and then both flippers.
export function tailor(look: number, tint: number) {
  const coat = look === 6 ? gold : look === SANTA ? 0xd8233a : navy;
  const body = model(1, true);
  figure(body, coat);
  dress(body, look, tint);
  const parts = [body, ...[-1, 1].map(() => {
    const flipper = model(1, true);
    flipper.plate(coat, [...wing], .042);
    return flipper;
  })].map(part => part.finish());
  parts[0]!.geometry.computeBoundingBox();
  // `top`: how high the hat reaches.
  return { look, parts, top: parts[0]!.geometry.boundingBox!.max.y };
}
export type Suit = ReturnType<typeof tailor>;

export function penguin(look: number, tint: number) {
  const { parts, top } = tailor(look, tint), group = new T.Group();
  group.add(...parts);
  return { group, parts, flippers: parts.slice(1), look, top };
}
export type Penguin = ReturnType<typeof penguin>;
// It puts on the other suit and keeps whatever else it carries. What it had on is in that suit then.
export function change(p: Penguin, suit: Suit) {
  p.parts.forEach((part, i) => { const other = suit.parts[i]!; [part.geometry, other.geometry] = [other.geometry, part.geometry]; });
  [p.look, suit.look] = [suit.look, p.look];
  [p.top, suit.top] = [suit.top, p.top];
}

// The crown that hangs over whoever leads the derby or won the last one, whatever is on their head already.
export function prizeCrown() {
  const m = model(1, true);
  crown(m);
  const mesh = m.finish();
  // Built where a crowned head wears it. Here it turns about itself.
  mesh.geometry.translate(0, -1.03, 0);
  return mesh;
}

// A deckhand in a bobble hat.
export function deckhand(cap: number) {
  const m = model(1, true);
  figure(m, navy, 2);
  m.skin((u, v) => {
    const a = 2 * Math.PI * v, r = .305 * Math.cos(u * Math.PI / 2) ** .75;
    return [r * Math.cos(a), .9 + .22 * Math.sin(u * Math.PI / 2), r * Math.sin(a)];
  }, cap, 7, 26);
  m.skin((u, v) => {
    const a = 2 * Math.PI * v, r = .295 + .035 * Math.sin(Math.PI * u);
    return [r * Math.cos(a), .87 + .085 * u, r * Math.sin(a)];
  }, white, 5, 24);
  m.ball(white, 0, 1.15, 0, .085, .085, .085);
  for (const side of [-1, 1]) m.plate(navy, [...wing], .042, put(0, .53, side * .275, -side * .28));
  return m.finish();
}

type Stage = { x: number; y: number; z: number; size: number; turn: number };
// Lean back into the reel, leap and spin for a catch, then dance for as long as a big one is counted.
// `cheer` is the time since the catch in seconds.
// `rest`, from 0 to 1, is how far they have settled down with their cocoa.
export function pose(p: Penguin, at: Stage, t: number, reel: number, cheer: number, party: boolean, still: boolean, rest = 0) {
  const leap = still ? 1 : Math.min(1, cheer / .9);
  const dance = party && !still && leap === 1 && cheer < 3.5 ? 1 : 0;
  const air = leap < 1 ? Math.sin(Math.PI * leap) : 0;
  const beat = Math.sin(t * 9);
  const stretch = still ? 1 : 1 + .12 * air + .015 * Math.sin(t * 2.3) + dance * .05 * beat;
  p.group.position.set(at.x, at.y + at.size * (.55 * air + dance * .13 * Math.abs(beat) - .06 * rest), at.z);
  p.group.rotation.set(0, at.turn + (leap < 1 ? 2 * Math.PI * leap * leap * (3 - 2 * leap) : dance * .45 * Math.sin(t * 4.5)),
    .16 * reel + .09 * rest + (still ? 0 : .04 * Math.sin(t * 1.3)) + dance * .1 * beat);
  p.group.scale.set(at.size / Math.sqrt(stretch), at.size * stretch, at.size / Math.sqrt(stretch));
  p.flippers.forEach((flipper, i) => {
    const side = i ? 1 : -1;
    const up = leap < 1 ? 2.3 * air : dance * (1.5 + .8 * Math.sin(t * 9 + i * Math.PI));
    // Now and then a quick shake of both flippers, for no reason at all.
    const idle = still ? 0 : .1 * Math.sin(t * 2.3 + i) + (t % 7 < .7 ? .5 * Math.abs(Math.sin(t * 14)) : 0);
    // Both of them around the belly to the mug on a break.
    flipper.position.set(.09 * rest, .53, side * (.275 + .045 * rest));
    flipper.rotation.set(-side * (.28 + up + idle * (1 - reel)) * (1 - rest), side * .42 * rest,
      reel * (.9 + (i ? .35 * Math.sin(t * 11) : 0)) + rest * (1.4 + .3 * sip(t, still)));
  });
}

// A sip every few seconds, from 0 to 1 and back.
export const sip = (t: number, still: boolean) => still ? 0 : Math.sin(Math.PI * Math.min(1, t % 6.5 / 1.6));
