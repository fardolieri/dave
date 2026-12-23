// Tiny painted wooden models. Bake each one into a single draw, including all its fittings.
import * as T from 'three';
import { SPECIES } from '../core/haul';
import { glide, matte, model, put, type Point } from './haulkit';
import { FISH } from './haulfish';
import { BEASTS } from './haulbeasts';
import { FINDS } from './haulfinds';

const ink = 0x14283d, cream = 0xfff1ca, brass = 0xffb42e;
export function duckBoat(color: number) {
  const yellow = 0xffdc27, orange = 0xff650c;
  const body = model(1, true), shades = model(1, true), chicks = model(1, true);
  body.ball(yellow, -.17, .44, 0, 1.36, .76, .86);
  body.cone(yellow, -1.32, .78, 0, .41, 1.03, .44, .85);
  body.ball(yellow, .55, 1.48, 0, .82, .8, .79);
  body.ball(orange, 1.4, 1.29, 0, .5, .15, .46, .06);
  body.ball(0xaa3119, 1.39, 1.21, 0, .46, .07, .42);
  body.ball(orange, 1.35, 1.14, 0, .44, .1, .41);
  for (const sign of [-1, 1]) {
    body.ball(0xffbf13, -.42, .53, sign * .72, .81, .4, .21, -.18);
    body.ball(ink, .88, 1.62, sign * .69, .14, .18, .09);
    body.ball(0xffffff, .93, 1.68, sign * .77, .05, .06, .026);
    body.ball(0xff8832, .62, 1.32, sign * .77, .16, .08, .03);
    shades.box(ink, .93, 1.64, sign * .8, .76, .45, .11, -.05, sign * .36);
    shades.box(ink, 1.34, 1.72, sign * .34, .12, .09, .76);
    for (const x of [.8, .95]) shades.box(0x87faff, x, 1.65, sign * (.92 - (x - .8) * .36), .07, .37, .03, -.46, sign * .36);
  }
  body.tube(ink, .53, 2.15, 0, .61, .14, .51);
  body.ball(cream, .45, 2.29, 0, .61, .23, .53);
  body.tube(color, .47, 2.2, 0, .6, .09, .54);
  body.ball(brass, .62, 2.32, .49, .09, .09, .04);
  for (let i = 0; i < 3; i++) {
    const x = .72 - .78 * i;
    chicks.ball(yellow, x, .09, 0, .32, .19, .23);
    chicks.ball(yellow, x + .12, .34, 0, .21, .22, .21);
    chicks.ball(ink, x + .2, .37, .18, .045, .054, .034);
    chicks.ball(orange, x + .34, .29, 0, .12, .052, .12);
  }
  const group = new T.Group(), glasses = shades.finish(), ducklings = chicks.finish();
  group.add(body.finish(), glasses, ducklings);
  return { group, glasses, ducklings };
}

// The last few catches stay made. The same kinds come up again and again in one water, and the moment a fish breaks the
// surface is no time to build one. Whoever is done with a catch disposes of it as ever: the next picture with it in
// sends it to the GPU again.
const kept = new Map<string, T.BufferGeometry>();
export function specimen(id: number, gold = false) {
  const [, shape, tint] = SPECIES[id]!;
  const c = gold ? 0xffbe24 : tint;
  const name = `${id} ${gold}`, known = kept.get(name);
  if (known) {
    kept.delete(name);
    kept.set(name, known);
    return new T.Mesh(known, matte(true));
  }
  const m = model(1, true);
  ({ ...FISH, ...BEASTS, ...FINDS })[shape](m, c, id, gold);
  const mesh = m.finish();
  kept.set(name, mesh.geometry);
  if (kept.size > 16) kept.delete(kept.keys().next().value!);
  return mesh;
}

// Animate the small travelling specimens on the GPU. The broad fins beat more slowly than the tail.
function makeBuddy(id: number, gold: boolean) {
  const mesh = specimen(id, gold);
  const beat = { value: 0 };
  mesh.material.onBeforeCompile = shader => {
    shader.uniforms.beat = beat;
    shader.vertexShader = 'uniform float beat;\n' + shader.vertexShader.replace('#include <begin_vertex>', `
      vec3 transformed = position;
      float tail = max(0., -position.x - .14);
      float fin = max(0., abs(position.z) - .42);
      transformed.z += .21*tail*tail*sin(beat*8.+position.x*2.7);
      transformed.y += .44*fin*sin(beat*5.-fin*1.6)+.06*tail*sin(beat*4.);
    `);
  };
  mesh.material.emissive.setHex(gold ? 0x673200 : 0x091220);
  return { mesh, beat, id, gold };
}
export type Buddy = ReturnType<typeof makeBuddy>;

export function updateBuddy(group: T.Group, old: Buddy | undefined, id: number | undefined, gold = false) {
  if (old && old.id === id && old.gold === gold) return old;
  if (old) {
    group.remove(old.mesh);
    old.mesh.geometry.dispose();
    old.mesh.material.dispose();
  }
  if (id === undefined) return;
  const buddy = makeBuddy(id, gold);
  group.add(buddy.mesh);
  return buddy;
}

// A passing whale, built around a flexing spine. Bend the flukes with the tail and let the long
// pectoral fins roll independently. The same animal passes above the reef when you dive.
export function skywhale() {
  const m = model(1, true);
  const blue = 0x2b55a8, back = 0x203f86, rim = 0x49ffef, belly = 0xd9f1ff, pleat = 0xa9cfee;
  const tall = glide([-5.7, .05], [-5, .24], [-3.6, .52], [-1.6, 1.02], [.6, 1.42], [2.3, 1.38], [3.5, 1], [4.1, .6], [4.36, .1]);
  const spine = glide([-5.7, .3], [-3, .16], [0, 0], [4.36, -.12]);
  const along = glide([0, -5.7], [.55, .2], [.85, 3.3], [1, 4.36]);
  const at = (x: number, angle: number, lift = 0): Point => {
    const r = tall(x) + lift;
    return [x, spine(x) - r * Math.cos(angle), .94 * r * Math.sin(angle)];
  };
  // The pale throat runs forward into a smile, with the pleats humpbacks have.
  const throat = glide([-4.6, 0], [-2.4, .5], [.6, 1.05], [2.4, 1.2], [3.6, 1.42], [4.36, 1.62]);
  m.body((u, angle) => at(along(u), angle), 30, [
    { paint: (u, v) => along(u) > -.6 && along(u) < 3.3 && Math.floor(v * Math.PI / throat(along(u)) * 7) % 2 ? pleat : belly, cols: 7, until: u => throat(along(u)) },
    { paint: blue, cols: 6, until: () => 2.5 },
    { paint: back, cols: 3 },
  ]);
  for (const side of [-1, 1]) {
    m.eye(at(2.55, side * 1.62, -.02), [.25, .02, side], .15);
    // The mouth ends in a curl below the eye.
    m.limb(back, [3.9, 3.2, 2.6, 2.2].map((x, i) => at(x, side * (throat(x) + (i === 3 ? .1 : .015)), .005)), [.028, .034, .034, .02], { cols: 5, rows: 10 });
    m.plate(u => u > .72 ? rim : blue, [[0, .1], [.62, .5], [.78, 1.5], [.42, 2.6], [-.5, 3.35], [-.62, 2.5], [-.55, 1.3], [-.4, .3]], .13,
      put(.35, -.6, side * 1.05, side * (Math.PI / 2 + .5), 0, 0), [.08, 1.2]);
    m.plate(u => u > .7 ? rim : back, [[.5, 0], [.42, .7], [-.12, 1.5], [-.95, 2.05], [-.82, 1.35], [-.55, .7], [-.38, 0]], .1,
      put(-5.45, .28, side * .02, Math.PI / 2 * side, 0, 0), [-.1, .72]);
    for (let i = 0; i < 15; i++) {
      const x = 1.7 - i * .42, a = side * (1.95 + .13 * Math.cos(i * .7)), big = i % 4 === 0;
      m.dome(big ? 0xffe78e : rim, at(x, a), [0, -Math.cos(a), Math.sin(a)], big ? .12 : .07, big ? .12 : .07, .05);
    }
  }
  // A little fin far back, and a crest of ever smaller ones down the tail.
  [[-1.5, .62], [-2.35, .44], [-3.05, .33], [-3.65, .25]].forEach(([x, size], i) =>
    m.plate(i ? rim : back, [[.8, -.25], [.25, .55], [-.75, 1.05], [-.55, .3], [-.6, -.25]], .16, put(x!, spine(x!) + tall(x!) * .94, 0, 0, 0, 0, size!)));
  const mesh = m.finish();
  const pos = mesh.geometry.getAttribute('position');
  const rest = pos.array.slice();
  function swim(t: number) {
    for (let i = 0; i < pos.count; i++) {
      const x = rest[3 * i]!, z = rest[3 * i + 2]!;
      const bend = Math.max(0, -x - .8);
      const fin = Math.max(0, Math.abs(z) - 1.28);
      pos.setY(i, rest[i * 3 + 1]! + Math.sin(t * 2.5 + x * .49) * bend * bend * .051 + fin * .44 * Math.sin(t * 2.2));
    }
    pos.needsUpdate = true;
  }
  return { mesh, swim };
}
