// What a penguin needs for a nap (core/haulnap.ts): a flamingo to float on, sunglasses with a coconut to go with them, a letter
// to snore with, and the fish that is bored enough to jump aboard. Each is a single draw.
import * as T from 'three';
import { hoop, matte, model, put, type Point } from './haulkit';
import { shades } from './haulpenguin';

const { cos, sin, PI } = Math;
const pink = 0xff7fae, rose = 0xff5c97, blush = 0xffb3cf, white = 0xfffaf0, black = 0x2a2230, husk = 0x8a5a34, straw = 0xff5f6d, green = 0x4fc67a, sky = 0xe9fbff, silver = 0x9fdcf0, blue = 0x3f9fd0;

// How far whoever lies in it leans back.
export const LEAN = .95;
// The ring from the water up, looking along +x: one big enough to sit down in, with a proud neck in front.
function flamingo() {
  const m = model(1, true), { ball, dome, eye, limb, plate } = m;
  hoop(m, (_, v) => v > .5 ? rose : pink, put(0, .1, 0, PI / 2), .6, .2, 44, 14);
  limb(pink, [[.6, .12, 0], [.86, .34, 0], [.92, .66, 0], [.74, .92, 0], [.72, 1.16, 0], [.9, 1.28, 0]], [.2, .15, .115, .1, .1, .1], { cols: 14, rows: 40 });
  ball(pink, .93, 1.27, 0, .17, .145, .135);
  // A beak that turns down, and dips its tip in ink.
  limb(u => u < .3 ? white : u < .62 ? blush : black, [[1.03, 1.27, 0], [1.17, 1.24, 0], [1.24, 1.13, 0], [1.22, 1.03, 0]], [.085, .08, .06, .03], { cols: 10, rows: 22 });
  for (const side of [-1, 1]) {
    eye([.99, 1.32, side * .115], [.35, .3, side], .042, false);
    dome(rose, [.93, 1.22, side * .128], [.1, -.1, side], .04, .026, .01);
    // Wings that are only for show, one feather over the other.
    for (const [x, y, size, paint] of [[-.02, .2, 1, rose], [.05, .26, .74, pink], [.1, .3, .5, blush]] as const) {
      plate(paint, [[.34, 0], [.2, .17], [-.08, .2], [-.36, .3], [-.5, .24], [-.42, .06], [-.2, -.1], [.12, -.12]].map(([a, b]) => [a! * size, b! * size] as const), .05, put(x, y, side * (.76 + .03 * (1 - size)), side * -.32));
    }
  }
  for (const [a, high] of [[-.35, .26], [0, .36], [.35, .26]] as const) limb(a ? pink : rose, [[-.66, .2, a * .3], [-.86, .3 + high * .4, a * .5], [-.98, .28 + high, a * .7]], [.08, .075, .02], { cols: 8, rows: 12, flat: .6 });
  return m.finish();
}
// For a skipper who lies in it: sunglasses, and a coconut that stands upright on the belly.
function drink() {
  const m = model(1, true), { ball, limb, skin } = m;
  shades(m, 0xff4d86, 0x3a2350);
  const at = put(.4, .4, 0, 0, 0, -LEAN), to = (x: number, y: number, z: number): Point => { const p = new T.Vector3(x, y, z).applyMatrix4(at); return [p.x, p.y, p.z]; };
  skin((u, v) => { const a = u * 2.25, r = .15 * sin(a); return [r * cos(2 * PI * v), .15 - .15 * cos(a), r * sin(2 * PI * v)]; }, (u, v) => u > .93 ? white : (v * 9 + 3 * u) % 1 < .18 ? 0x6f4526 : husk, 12, 20, at);
  ball(sky, ...to(0, .235, 0), .112, .014, .112, -LEAN);
  limb(u => (u * 9) % 1 < .5 ? straw : white, [to(-.02, .2, .03), to(-.05, .42, .05), to(-.13, .48, .06)], [.017], { cols: 6, rows: 30 });
  // The little umbrella.
  limb(husk, [to(.03, .2, -.03), to(.08, .47, -.09)], [.01], { cols: 5 });
  skin((u, v) => to(.08 + .15 * u * cos(2 * PI * v), .48 - .075 * u * u, -.09 + .15 * u * sin(2 * PI * v)), (_, v) => Math.floor(v * 8) % 2 ? green : 0xfff26b, 4, 16, undefined, undefined, true);
  return m.finish();
}
function zed() {
  const m = model(1, true);
  for (const y of [-1, 1]) m.box(sky, 0, y * .11, 0, .24, .055, .05);
  m.box(sky, 0, 0, 0, .27, .06, .05, .72);
  return m.finish();
}
// As long as a flipper, and in no hurry.
function sprat() {
  const m = model(1, true), { ball, eye, limb, plate } = m;
  limb((_, v) => v > .5 ? silver : blue, [[-.24, 0, 0], [0, .015, 0], [.2, 0, 0]], [.03, .1, .055], { cols: 12, rows: 16, flat: .75 });
  plate(blue, [[-.2, 0], [-.38, .13], [-.33, 0], [-.38, -.13]], .02, undefined, [-.27, 0]);
  plate(blue, [[.06, .07], [-.02, .17], [-.12, .13], [-.08, .06]], .015);
  for (const side of [-1, 1]) eye([.15, .02, side * .055], [.4, .1, side], .02);
  ball(straw, .235, -.012, 0, .014, .012, .03);
  return m.finish();
}

const PROPS = { flamingo, drink, zed, sprat };
export type Cosy = keyof typeof PROPS;
// Made once and shared, one to a picture ahead of time, as in haulchick.ts.
const kept = new Map<Cosy, T.BufferGeometry>();
export function cosy(name: Cosy) {
  let geometry = kept.get(name);
  if (!geometry) {
    const mesh = PROPS[name]();
    mesh.material.dispose();
    kept.set(name, geometry = mesh.geometry);
  }
  return new T.Mesh(geometry, matte(true));
}
// Answers whether there was something to make.
export function plump() {
  const next = (Object.keys(PROPS) as Cosy[]).find(name => !kept.has(name));
  if (next) cosy(next).material.dispose();
  return !!next;
}
