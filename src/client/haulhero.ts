// The rescue (core/haulhero.ts): an octopus that holds up a chick, the cape of whoever helped, and the hero's way home.
import * as T from 'three';
import { CATCH } from '../core/haulhero';
import { glide, matte, model, type Point } from './haulkit';

const skin = 0xc04be0, deep = 0x8a2bb4, pale = 0xffb3ec, ink = 0x24103a;
// Drawn looking along +x like the crew. Its arm is a part of its own, to sway and to be drawn down.
function head() {
  const m = model(1, true), high = glide([0, -.35], [.12, -.1], [.3, .12], [.62, .72], [.86, 1.06], [1, 1.12]);
  const wide = glide([-.35, .5], [-.1, .44], [.12, .46], [.4, .62], [.72, .6], [.98, .36], [1.12, .02]);
  m.skin((u, v) => { const y = high(u), r = wide(y), a = 2 * Math.PI * v; return [r * Math.cos(a) * .94, y, r * Math.sin(a)]; }, skin, 18, 26);
  const on = (y: number, a: number, lift = 0): Point => [(wide(y) + lift) * .94 * Math.cos(a), y, (wide(y) + lift) * Math.sin(a)];
  for (let i = 0; i < 9; i++) { const a = 1.7 + i * .39, y = .5 + .42 * (i * .618 % 1); m.dome(deep, on(y, a, -.01), [Math.cos(a), .3, Math.sin(a)], .06 + .04 * (i % 3), .06 + .03 * (i % 2), .02); }
  for (const side of [-1, 1]) m.dome(pale, on(.3, side * .82, -.012), [Math.cos(.82), 0, side * Math.sin(.82)], .1, .06, .02);
  // A grin with one tooth in it.
  m.limb(ink, [-.42, -.2, 0, .2, .42].map((a, i) => on(.2 + .07 * Math.abs(i - 2) ** 1.4 * .5, a, .004)), [.012, .03, .034, .03, .012], { cols: 6, rows: 16 });
  m.box(0xfffaf0, on(.17, .16)[0] + .02, .185, .075, .03, .07, .07);
  // Two of its other arms, curling out of the water on either side.
  for (const side of [-1, 1]) {
    m.limb(skin, [[-.1, -.3, side * .72], [0, .16, side * .92], [.02, .5, side * 1.12], [.02, .62, side * 1.36], [.02, .44, side * 1.46], [.02, .36, side * 1.33]], [.16, .15, .12, .08, .055, .03], { rows: 26 });
    for (const [y, z] of [[.1, 1.02], [.3, 1.13], [.46, 1.24]] as const) m.dome(pale, [.02, y, side * z], [0, -.35, side], .05, .05, .025);
  }
  return m.finish();
}
function eyes() {
  const m = model(1, true);
  for (const side of [-1, 1]) {
    m.eye([.54, .62, side * .23], [1, .1, side * .32], .115);
    // It means it.
    m.limb(ink, [[.62, .75, side * .1], [.6, .82, side * .25], [.5, .9, side * .4]], [.035, .045, .02], { cols: 6 });
  }
  return m.finish();
}
// > <
function shut() {
  const m = model(1, true);
  for (const side of [-1, 1]) for (const up of [-1, 1]) m.limb(ink, [[.6, .62, side * .12], [.57, .62 + up * .13, side * .33]], [.032], { cols: 6 });
  return m.finish();
}
// The end of it goes once round the ring that the chick sits in. `HELD`: where that is, over the root of the arm.
const HELD: Point = [0, 1.55, 0];
function arm() {
  const m = model(1, true), round = Array.from({ length: 9 }, (_, i): Point => {
    const a = -.4 + i * .72, r = .52 - .008 * i;
    return [r * Math.cos(a), HELD[1] - .02 + .035 * i - (i === 0 ? .06 : 0), r * Math.sin(a)];
  });
  m.limb(skin, [[.1, -.4, -.12], [.34, .25, -.2], [.62, .8, -.24], [.68, 1.25, -.26], ...round], [.21, .19, .165, .14, .115, .1, .085, .07, .055, .03], { rows: 70, cols: 10 });
  for (let i = 0; i < 6; i++) m.dome(pale, [.22 + .28 * Math.sin(i * .32), .1 + .2 * i, -.02 - .025 * i], [-.7, .1, .7], .06, .06, .03);
  return m.finish();
}
// A star for a badge, red cloth, and folds in it. It hangs from the neck of a penguin (haulpenguin.ts), over whatever it wears.
function cloak() {
  const m = model(1, true);
  m.skin((u, v) => {
    const a = Math.PI + (v - .5) * (2.3 + 1 * u), r = .33 + .3 * u + .03 * u * Math.sin(v * 30);
    return [r * Math.cos(a), .02 - .62 * u, r * 1.1 * Math.sin(a)];
  }, (u, v) => u > .9 || v < .05 || v > .95 ? 0xffd23f : 0xf0283c, 9, 30, undefined, undefined, true);
  // Around the neck, and the clasp.
  m.limb(0xf0283c, Array.from({ length: 9 }, (_, i): Point => { const a = i / 8 * 2 * Math.PI + .001; return [.33 * Math.cos(a), .02 - .03 * Math.cos(a), .33 * Math.sin(a)]; }), [.045], { cols: 7, rows: 26 });
  m.dome(0xffd23f, [.345, -.02, 0], [1, 0, 0], .06, .06, .03);
  return m.finish();
}

// Made once and shared, one to a picture ahead of time (haulchick.ts).
const PARTS = { head, eyes, shut, arm, cloak }, kept = new Map<string, T.BufferGeometry>();
type Part = keyof typeof PARTS;
function part(name: Part) {
  let geometry = kept.get(name);
  if (!geometry) {
    const mesh = PARTS[name]();
    mesh.material.dispose();
    kept.set(name, geometry = mesh.geometry);
  }
  return new T.Mesh(geometry, matte(true));
}
// Answers whether there was something to make.
export function rehearse() {
  const next = (Object.keys(PARTS) as Part[]).find(name => !kept.has(name));
  if (next) part(next).material.dispose();
  return !!next;
}
export function cape() {
  const mesh = part('cloak');
  mesh.position.y = .56;
  return mesh;
}

export function octopus() {
  const group = new T.Group(), body = part('head'), open = part('eyes'), hurt = part('shut'), grip = part('arm'), self = new T.Group();
  self.add(body, open, hurt);
  group.add(self, grip);
  grip.position.set(-.95, 0, 0);
  const red = [body, grip].map(({ material }) => material.emissive);
  return {
    group,
    // `up`: how far out of the water. `hits`: how many of the whacks it takes it has had, from 0 to 1. `hit`: how many
    // seconds ago the last was. `gone`: whether it has let go. `side`: 1 to hold the chick on the left of it.
    show(up: number, hits: number, hit: number, gone: boolean, t: number, side: number, still: boolean) {
      const ouch = still ? 0 : Math.max(0, 1 - hit / .22), wave = still ? 0 : 1;
      self.position.set(0, -1.5 * (1 - up) - .16 * ouch, 0);
      self.scale.set(1 + .16 * ouch, 1 - .24 * ouch, 1 + .16 * ouch);
      self.rotation.set(wave * .06 * Math.sin(t * 2.1), -Math.PI / 2 + side * .3 + (gone && !still ? 9 * (1 - up) : wave * .12 * Math.sin(t * 1.3)), wave * .05 * Math.sin(t * 1.7));
      open.visible = hit > .3 && !gone;
      hurt.visible = !open.visible;
      grip.position.x = -.95 * side;
      grip.scale.set(side, 1, 1);
      grip.position.y = -2.1 * (1 - up);
      grip.rotation.set(wave * .07 * Math.sin(t * 2.6), 0, wave * (.09 * Math.sin(t * 3.1) + .16 * ouch * Math.sin(t * 60)));
      for (const color of red) color.setRGB(.5 * hits + .35 * ouch, 0, 0);
    },
    // Where the chick is held, in the world.
    held: (at: T.Vector3) => grip.localToWorld(at.set(...HELD)),
  };
}

// The hero's way: from their boat (`from`) to where the chick is (`held`), round in a loop, past the place behind its boat
// (`home`), and back. `size`: how big things are. Answers for a part of the way where that is and which way it goes.
export function flight(from: T.Vector3, held: T.Vector3, home: T.Vector3, size: number) {
  const by = (p: T.Vector3, x: number, y: number, z: number) => new T.Vector3(p.x + x * size, p.y + y * size, p.z + z * size);
  // Towards the middle of the picture, where there is room.
  const side = held.x < 0 ? 1 : -1;
  const curve = new T.CatmullRomCurve3([from, by(from, side * -.2, 1.5, .4), by(held, 0, .75, 0), by(held, side * 2.2, 1.7, -.3), by(held, side * 1.7, -.1, .8),
    by(home, 0, .95, 0), by(home, side * -.1, 1.8, -.7), from], false, 'centripetal');
  return (f: number) => ({ at: curve.getPoint(Math.max(0, Math.min(1, f))), way: curve.getTangent(Math.max(.001, Math.min(.999, f))) });
}
// How far a chick that was let go is up in the air until the hero has it, over where it was held.
export const toss = (f: number) => f < CATCH ? 4 * (f / CATCH) * (1 - f / CATCH) : 0;
