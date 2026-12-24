// The beach ball (core/haulball.ts), what it turns into, its shadow on the water and the splash it makes.
import * as T from 'three';
import { matte, model, type Point } from './haulkit';
import { splash } from './haultug';
import { LOOKS } from '../core/haulball';

const ink = 0x16202e, yellow = 0xffd02e;
// Every one of them is as big as a ball of radius 1. The painted ones roll, those with a face look along +z.
const globe = (u: number, v: number): Point => {
  const a = Math.PI * u, b = 2 * Math.PI * v;
  return [Math.sin(a) * Math.cos(b), Math.cos(a), Math.sin(a) * Math.sin(b)];
};
const on = (x: number, y: number, r = 1): Point => [r * x, r * y, r * Math.sqrt(Math.max(0, 1 - x * x - y * y))];

function beach() {
  const m = model(1, true), wedges = [0xff3f4e, 0xfffdf6, 0xffcf1f, 0xfffdf6, 0x2f9dff, 0xfffdf6];
  m.skin(globe, (u, v) => u < .08 || u > .92 ? 0xfffdf6 : wedges[Math.floor(v * 6) % 6]!, 24, 36);
  return m.finish();
}
// One slice is out of it, so that it is seen to be ripe.
function melon() {
  const m = model(1, true), cut = .24;
  m.skin(globe, (u, v) => {
    if (v < cut) return v < .02 || v > cut - .02 || u < .1 || u > .9 ? 0xf2ffd9 : 0xff4259;
    return Math.abs((v * 10 + .16 * Math.sin(u * 34)) % 1 - .5) < .2 ? 0x1c7a34 : 0x57c94a;
  }, 32, 50);
  for (let i = 0; i < 9; i++) {
    const at = globe(.26 + .24 * (i % 3), .06 + .06 * Math.floor(i / 3) + .02 * (i % 2));
    m.dome(ink, at, at, .045, .085, .03);
  }
  m.limb(0x6b8f2a, [[0, .97, 0], [.03, 1.14, 0], [.14, 1.2, .03]], [.07, .05, .04], { cols: 6 });
  return m.finish();
}
function puffer() {
  const m = model(1, true);
  m.skin(globe, u => u < .62 ? 0xffb92b : 0xfff3cf, 20, 28);
  for (let i = 0; i < 46; i++) {
    const y = 1 - 2 * (i + .5) / 46, r = Math.sqrt(1 - y * y), a = i * 2.39996, [x, z] = [r * Math.cos(a), r * Math.sin(a)];
    // None where the face is.
    if (z > .62 && y > -.62 && y < .62) continue;
    const turn = new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), new T.Vector3(x, y, z)), at = new T.Matrix4().makeRotationFromQuaternion(turn);
    m.skin((u, v) => [.075 * (1 - u) * Math.cos(2 * Math.PI * v), .96 + .26 * u, .075 * (1 - u) * Math.sin(2 * Math.PI * v)], y > -.3 ? 0xf07f14 : 0xffdf94, 2, 6, at);
  }
  for (const side of [-1, 1]) {
    m.eye(on(side * .4, .26), on(side * .4, .26), .17);
    m.dome(0xff8d7a, on(side * .62, -.1, .99), on(side * .62, -.1), .13, .08, .03);
    m.limb(0xff9a1c, [[side * .92, .05, .1], [side * 1.2, .16, .04], [side * 1.36, .02, 0]], [.16, .13, .05], { flat: .4 });
  }
  // Holding its breath.
  m.dome(0xf0604d, on(0, -.17), on(0, -.17), .16, .13, .1);
  m.dome(0x8a2030, on(0, -.17, 1.07), on(0, -.17), .07, .06, .05);
  return m.finish();
}
function disco() {
  const m = model(1, true), rows = 14, cols = 28, light = [0xffffff, 0xcfe4ff, 0x8fa9d8, 0xff9be0, 0x8ff4ff, 0xb9c6e6, 0xfff0a8];
  // A mirror for every face: its light is that of its middle.
  for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
    if ((i === 0 || i === rows - 1) && j % 2) continue;
    const glint = light[(i * 5 + j * 3 + i * j) % light.length]!, wide = i === 0 || i === rows - 1 ? 2 : 1;
    const corner = (u: number, v: number) => new T.Vector3(...globe((i + .05 + .9 * u) / rows, (j + (.05 + .9 * v) * wide) / cols));
    const [a, b, c, d] = [corner(0, 0), corner(1, 0), corner(1, 1), corner(0, 1)];
    m.skin((u, v) => a.clone().lerp(b, u).lerp(d.clone().lerp(c, u), v).toArray() as unknown as Point, glint, 1, 1, undefined, undefined, true);
  }
  m.ball(0x3a4468, 0, 0, 0, .97, .97, .97);
  m.tube(0xffc83a, 0, 1.03, 0, .13, .14, .13);
  return m.finish();
}
function sun() {
  const m = model(1, true);
  m.skin(globe, yellow, 18, 26);
  for (let i = 0; i < 12; i++) {
    const a = i * Math.PI / 6, long = i % 2 ? .3 : .44, at = new T.Matrix4().makeRotationZ(a);
    m.skin((u, v) => [.17 * (1 - u) * Math.cos(2 * Math.PI * v), .93 + long * u, .12 * (1 - u) * Math.sin(2 * Math.PI * v)], i % 2 ? 0xffa21a : 0xff8412, 3, 8, at);
  }
  for (const side of [-1, 1]) {
    m.dome(ink, on(side * .36, .2, 1.02), on(side * .22, .1), .32, .23, .09);
    m.dome(0xffffff, on(side * .36 - .1, .27, 1.1), on(side * .22, .1), .09, .045, .03, .5);
    m.dome(0xff7d5e, on(side * .6, -.18, .99), on(side * .6, -.18), .13, .08, .03);
    m.limb(ink, [on(side * .62, .24, 1.05), on(side * .86, .26, 1.03), on(side * .995, .1, 1.02)], [.045], { cols: 6 });
  }
  m.limb(ink, [on(-.12, .24, 1.07), on(0, .27, 1.08), on(.12, .24, 1.07)], [.05], { cols: 6 });
  m.limb(0x9a3412, [-.34, -.18, 0, .18, .34].map(x => on(x, -.42 + 1.1 * x * x, 1.01)), [.025, .05, .055, .05, .025], { cols: 6, rows: 16 });
  return m.finish();
}

// In the order of LOOKS. Made once and shared, one to a picture ahead of time.
const MAKE = [beach, melon, puffer, disco, sun], kept: T.BufferGeometry[] = [];
const FACE = [false, false, true, false, true];
export function look(i: number) {
  if (!kept[i]) { const mesh = MAKE[i]!(); kept[i] = mesh.geometry; mesh.material.dispose(); }
  return kept[i];
}
// Answers whether there was something to make.
export function inflate() {
  const next = LOOKS.findIndex((_, i) => !kept[i]);
  if (next >= 0) look(next);
  return next >= 0;
}

export function beachball(scene: T.Scene) {
  const mesh = new T.Mesh(look(0), matte(true)), spray = splash(), turn = new T.Quaternion(), roll = new T.Vector3();
  const shade = new T.Mesh(new T.CircleGeometry(1, 24).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ color: 0x04263c, transparent: true, depthWrite: false }));
  let shown = 0, x = 0;
  // Names are drawn over everything else. It flies past in front of them.
  mesh.material.transparent = true;
  mesh.renderOrder = 12;
  scene.add(mesh, shade, spray.group);
  return {
    get shown() { return mesh.visible ? shown : null; },
    hide() { mesh.visible = shade.visible = spray.group.visible = false; },
    // `at`: its middle. `size`: its radius. `high`: how far up it is, from 0 to 1. `since`: seconds since it was hit. `wet`:
    // seconds since it fell in, null while it has not, and `fell` where across that was.
    draw(at: T.Vector3, size: number, kind: number, { high, since, wet, fell, t, still }: { high: number; since: number; wet: number | null; fell: number; t: number; still: boolean }) {
      mesh.visible = shade.visible = true;
      // What is shared is let go of here, or it would keep this scene for as long as the page is open.
      if (kind !== shown) { mesh.geometry.dispose(); mesh.geometry = look(shown = kind); }
      mesh.position.copy(at);
      // It rolls the way it goes, and what has a face keeps looking here.
      const dx = at.x - x;
      x = at.x;
      if (FACE[kind]) mesh.quaternion.setFromEuler(new T.Euler(still ? 0 : .12 * Math.sin(t * 3.1), 0, still ? 0 : .3 * Math.sin(t * 2.3)));
      else if (still) mesh.quaternion.setFromEuler(new T.Euler(.5, .4, .35));
      else mesh.quaternion.premultiply(turn.setFromAxisAngle(roll.set(-.35 - .5 * high, .25, -Math.sign(dx)).normalize(), wet === null ? .09 : .006));
      // Flat for a moment as it is hit, and again as it falls in.
      const from = wet === null ? since : wet, dent = still || from > .5 ? 0 : .3 * Math.exp(-from * 9) * Math.cos(from * 34);
      mesh.scale.set(size * (1 + dent), size * (1 - dent), size * (1 + dent));
      if (wet !== null && !still) mesh.position.y += .07 * size * Math.sin(t * 2.1) - .5 * size * Math.exp(-wet * 5) * Math.sin(Math.min(1, wet / .3) * Math.PI);
      // Now and then it hops, for somebody to come and play: never out from under the button that lies where it floats.
      const hop = t % 6 / .8;
      if (wet !== null && wet > 4 + t % 6 && hop < 1 && !still) mesh.position.y += 2 * size * hop * (1 - hop);
      shade.position.set(at.x, .13, at.z + .1 * size);
      shade.scale.setScalar(size * (1.05 - .45 * high));
      shade.material.opacity = .34 - .2 * high;
      spray.group.position.set(fell, .14, at.z);
      spray.group.scale.setScalar(size * 2.2);
      spray.show(still || wet === null ? -1 : wet, 2);
    },
  };
}
