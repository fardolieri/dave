// The ghost and its ship (core/haulghost.ts). The same sheet floats about by itself and hangs over whoever it has caught.
import * as T from 'three';
import { matte, model, put, type Point } from './haulkit';

const { cos, sin, PI } = Math;
const cloth = 0xf4fbff, hole = 0x101b33, blush = 0xffb9cf, wood = 0x3fae9c, dark = 0x1f6f6a, rag = 0xa9f5dc, lantern = 0xe6ffb0;

// A sheet with somebody under it, or nobody. It looks along x, as a penguin does, and fits over one.
function sheet() {
  const m = model(1, true);
  const at = (u: number, v: number): Point => {
    // From the top of the head down to a hem that hangs in folds.
    const a = 2 * PI * v, y = 1.16 - 1.12 * u ** 1.15, wide = u < .3 ? .37 * Math.sqrt(1 - (1 - u / .3) ** 2) : .37 + .13 * ((u - .3) / .7) ** 1.5;
    const fold = Math.max(0, u - .45) / .55, r = wide + .045 * fold * sin(7 * a) + .02 * fold * sin(3 * a + 1);
    return [r * cos(a), y + .05 * fold ** 3 * sin(7 * a + .6), r * sin(a)];
  };
  m.skin(at, (u, v) => u > .93 && sin(14 * PI * v) > .2 ? 0xd4eaf6 : cloth, 20, 56);
  for (const side of [-1, 1]) {
    const out = (a: number, y: number, r: number): Point => [r * cos(a), y, r * sin(a)];
    m.dome(hole, out(.4 * side, .82, .366), [cos(.4 * side), .1, sin(.4 * side)], .068, .1, .02);
    m.dome(0xffffff, out(.4 * side - .06, .855, .384), [cos(.4 * side), .1, sin(.4 * side)], .02, .026, .008);
    m.dome(blush, out(.74 * side, .7, .386), [cos(.74 * side), 0, sin(.74 * side)], .05, .03, .01);
  }
  // Ooooh.
  m.dome(hole, [.393, .62, 0], [1, 0, 0], .058, .082, .024);
  return m.finish();
}
// Its two arms, held out in front by whoever wants to frighten somebody.
function arms() {
  const m = model(1, true);
  for (const side of [-1, 1]) m.limb(cloth, [[.2, .6, .27 * side], [.42, .68, .3 * side], [.58, .74, .25 * side], [.62, .64, .23 * side]], [.09, .085, .07, .03], { cols: 10, rows: 16 });
  return m.finish();
}
// Seen from the side only, and never clearly.
function ship() {
  const m = model(1, true);
  m.plate(wood, [[-3.2, 1.9], [-3.3, .9], [-2.8, -.5], [2.4, -.5], [3.1, .55], [3.9, 1.15], [2.5, 1], [1.2, .75], [-1.2, .75], [-1.9, 1.15], [-2.1, 1.75]], 1.1);
  for (const [x, y] of [[-2.6, .9], [-1.5, .2], [-.6, .15], [.3, .15], [1.2, .15], [2.1, .3]] as const) m.box(dark, x, y, 0, .32, .3, 1.32);
  const mast = (x: number, high: number, lean: number) => m.limb(dark, [[x, .5, 0], [x + lean, high, 0]], [.1, .05], { cols: 6, rows: 4 });
  mast(-1.7, 4.3, -.2); mast(.1, 5.4, .1); mast(1.8, 4.4, .25);
  m.limb(dark, [[3.4, 1, 0], [5.1, 1.9, 0]], [.08, .03], { cols: 6, rows: 4 });
  // Torn below, and not two of them alike.
  const sail = (x: number, y: number, wide: number, high: number, torn: number) => {
    const low = Array.from({ length: 7 }, (_, i) => [wide * (1 - i / 3), -high * (.55 + .45 * (i % 2 ? .35 + .5 * sin(torn + i * 2.3) ** 2 : 1))] as const);
    m.plate(rag, [[-wide * .85, 0], [0, .06], [wide * .85, 0], ...low], .06, put(x, y, .12, 0, -.35, 0));
    m.limb(dark, [[x - wide * .9, y + .03, 0], [x + wide * .9, y + .03, 0]], [.045], { cols: 5, rows: 2 });
  };
  sail(-1.85, 4, .75, 1.15, 1); sail(-1.75, 2.65, .95, 1.3, 2);
  sail(.15, 5.05, .8, 1.2, 3); sail(.1, 3.7, 1.15, 1.75, 4);
  sail(1.98, 4.05, .7, 1.15, 5); sail(1.88, 2.7, .9, 1.35, 6);
  for (const [x, y] of LIGHTS) m.ball(lantern, x, y, .5, .14, .18, .14);
  return m.finish();
}
export const LIGHTS = [[-3.35, 2.25], [.25, 1.15], [3.75, 1.5]] as const;

const PARTS = { sheet, arms, ship };
const kept = new Map<keyof typeof PARTS, T.BufferGeometry>();
// Made once and shared, one to a picture ahead of time, as in haulchick.ts.
// Something with a light of its own, in its own colours, which the mist does not dim. One can look through it.
function pale(material: T.MeshLambertMaterial, light: number) {
  material.transparent = true;
  material.fog = false;
  material.emissive.setHex(light);
  material.onBeforeCompile = shader => { shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance *= vColor.rgb;'); };
}
export function spook(name: keyof typeof PARTS) {
  let geometry = kept.get(name);
  if (!geometry) {
    const mesh = PARTS[name]();
    mesh.material.dispose();
    kept.set(name, geometry = mesh.geometry);
  }
  return new T.Mesh(geometry, matte(true));
}
// Answers whether there was something to make.
export function conjure() {
  const next = (Object.keys(PARTS) as (keyof typeof PARTS)[]).find(name => !kept.has(name));
  if (next) spook(next).material.dispose();
  return !!next;
}

export function wreck() {
  const mesh = spook('ship');
  pale(mesh.material, 0x4a9a88);
  return mesh;
}
// One that floats by itself.
export function phantom() {
  const group = new T.Group(), body = spook('sheet'), reach = spook('arms');
  for (const { material } of [body, reach]) pale(material, 0x7fa4b4);
  group.add(body, reach);
  return {
    group,
    // `clear`: from 0, nothing of it, to 1. `grabs`: how far its arms are up.
    show(clear: number, grabs: number, t: number, still: boolean) {
      body.material.opacity = reach.material.opacity = Math.min(1, .9 * clear);
      reach.rotation.z = -.5 + .75 * grabs + (still ? 0 : .08 * sin(t * 3.1));
      reach.position.y = -.12 * (1 - grabs);
      body.rotation.y = still ? 0 : .06 * sin(t * 2.2);
    },
  };
}
