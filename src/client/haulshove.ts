// What penguins need to push each other into the sea (core/haulshove.ts): goggles with a snorkel, the starfish and the weed
// that whoever went in comes up with, and the water that flies. Each is a single draw.
import * as T from 'three';
import { matte, model, type Point } from './haulkit';
import { outward, shape } from './haulpenguin';

const { cos, sin, PI } = Math;
const rubber = 0xff7a2e, dark = 0x24324a, glass = 0xbdf1ff, star = 0xff8f3f, dot = 0xffd9a0, weed = 0x3fa45b, foam = 0xf4fdff, sea = 0x9fe4f2;

// Goggles around both eyes, and a snorkel that is higher than every hat but the silliest.
function snorkel() {
  const m = model(1, true), rim = (a: number, out: number): Point => shape(.775 + .1 * sin(a), .8 * cos(a), out);
  m.limb(rubber, Array.from({ length: 25 }, (_, i) => rim(i * PI / 12, .025)), [.03], { cols: 7, rows: 48 });
  m.limb(dark, [shape(.775, .78, .012), shape(.79, 1.5, .012), shape(.8, PI, .012), shape(.79, -1.5, .012), shape(.775, -.78, .012)], [.026], { cols: 6, rows: 24, flat: .5 });
  // The light on the glass.
  for (const [a, y] of [[-.5, .82], [-.4, .8], [.36, .82]] as const) m.dome(glass, shape(y, a, .03), outward(y, a), .035, .012, .006, .7);
  const [x, y, z] = shape(.655, .55, .02);
  m.limb(u => u > .86 || u < .12 ? rubber : dark, [[x, y, z], [x + .05, y - .03, z + .14], [.1, .72, .44], [.02, .98, .47], [-.02, 1.34, .47], [-.02, 1.46, .47]], [.03, .036, .038, .038, .038, .046], { cols: 9, rows: 34 });
  return m.finish();
}
// A starfish on the belly, and weed over the shoulder.
function starfish() {
  const m = model(1, true), y = .33, a = .3;
  for (let i = 0; i < 5; i++) {
    const turn = PI / 2 + i * .4 * PI + .2, tip = shape(y + .15 * sin(turn), a + .46 * cos(turn), .012);
    m.limb(star, [shape(y, a, .02), tip], [.055, .018], { cols: 7, rows: 6, flat: .7 });
    m.dome(dot, shape(y + .07 * sin(turn), a + .21 * cos(turn), .05), outward(y, a), .013, .013, .008);
  }
  m.ball(star, ...shape(y, a, .02), .06, .06, .06);
  m.limb(weed, [shape(.56, -2.2, .02), shape(.62, -1.5, .03), shape(.56, -1, .035), shape(.44, -.72, .035), shape(.3, -.62, .04)], [.03, .05, .045, .04, .012], { cols: 7, rows: 24, flat: .4 });
  m.limb(weed, [shape(.95, -.5, .02), shape(.88, -.85, .05), shape(.8, -1.05, .05), shape(.68, -1.1, .07)], [.02, .045, .04, .012], { cols: 7, rows: 18, flat: .4 });
  return m.finish();
}
// Drops all around a crown of water. It is grown and thrown up as a whole.
function splash() {
  const m = model(1, true);
  for (let i = 0; i < 18; i++) {
    const a = i * PI / 9 + .3 * sin(i * 5), r = .5 + .3 * sin(i * 7) ** 2, y = .35 + .5 * sin(i * 3.7) ** 2;
    m.limb(i % 3 ? foam : sea, [[.55 * r * cos(a), y * .3, .55 * r * sin(a)], [r * cos(a), y, r * sin(a)]], [.03, .075], { cols: 7, rows: 6 });
    m.ball(i % 2 ? foam : sea, r * cos(a) * 1.12, y + .1, r * sin(a) * 1.12, .06, .07, .06);
  }
  return m.finish();
}
// The ring on the water around whoever swims in it.
function ring() {
  const m = model(1, true);
  m.limb(foam, Array.from({ length: 25 }, (_, i): Point => [.46 * cos(i * PI / 12), 0, .46 * sin(i * PI / 12)]), [.035], { cols: 5, rows: 40, flat: .35 });
  return m.finish();
}

const PROPS = { snorkel, starfish, splash, ring };
export type Prop = keyof typeof PROPS;
// Made once and shared, one to a picture ahead of time, as in haulchick.ts.
const kept = new Map<Prop, T.BufferGeometry>();
export function prop(name: Prop) {
  let geometry = kept.get(name);
  if (!geometry) {
    const mesh = PROPS[name]();
    mesh.material.dispose();
    kept.set(name, geometry = mesh.geometry);
  }
  return new T.Mesh(geometry, matte(true));
}
// Answers whether there was something to make.
export function pocket() {
  const next = (Object.keys(PROPS) as Prop[]).find(name => !kept.has(name));
  if (next) prop(next).material.dispose();
  return !!next;
}
