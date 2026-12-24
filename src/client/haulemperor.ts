// The Emperor (core/haulemperor.ts): his barge, the swans that pull it, himself, and all the gold about him. Each is built
// looking along +x with the water at y = 0, its good side towards +z, and is a single draw.
import * as T from 'three';
import { ANSWER, RAIN, stately } from '../core/haulemperor';
import { glide, hoop, matte, model, pole, put, type Brush, type Point } from './haulkit';

const gold = 0xffb81f, pale = 0xffe28c, bronze = 0xc97a0e, crimson = 0xc1152f, wine = 0x7a0d2c, white = 0xfffaf0;
const ink = 0x10192b, slate = 0x2f4766, orange = 0xff9422, gem = 0x57e6ff, ruby = 0xff3b4e;
const { cos, sin, PI, abs, max, min, sqrt } = Math;

// The barge, high at both ends, with the sun behind where he stands.
const LONG = 2.05, DECK = .46, SUN: Point = [-.12, 2.72, -.5];
function barge() {
  const m = model(1, true), { ball, cone, dome, limb, skin } = m;
  const rim = (x: number) => .56 + .62 * abs(x / LONG) ** 3.2, beam = (x: number) => .68 * sqrt(max(0, 1 - abs(x / LONG) ** 2.6));
  // `v`: round the hull, from one rim under the keel to the other.
  const side = (x: number, v: number, lift = 0): Point => {
    const round = max(0, sin(PI * v)) ** .7;
    return [x, rim(x) - (rim(x) + .3 - 1.2 * abs(x / LONG) ** 5) * round, (beam(x) + lift) * cos(PI * v)];
  };
  skin((u, v) => side(LONG * (2 * u - 1), v), (_, v) => { const d = min(v, 1 - v); return d < .1 ? gold : d < .28 ? crimson : d < .32 ? pale : wine; }, 30, 32);
  for (const z of [0, 1]) limb(gold, Array.from({ length: 15 }, (_, i) => side(LONG * (i / 7 - 1), z)), [.05, .062, .05], { cols: 7, rows: 34 });
  // Planks, and a red carpet along the middle.
  skin((u, v) => { const x = .93 * LONG * (2 * u - 1); return [x, DECK, .94 * beam(x) * (2 * v - 1)]; }, (_, v) => abs(v - .5) < .2 ? crimson : abs(v - .5) < .24 ? pale : 0xb8743a, 12, 25, undefined, undefined, true);
  for (let i = -3; i <= 3; i++) for (const z of [.17, .83]) {
    const x = i * .47, at = side(x, z), out: Point = [0, .1, z < .5 ? 1 : -1];
    dome(gold, at, out, .15, .15, .045);
    dome(i % 2 ? gem : ruby, [at[0], at[1], at[2] + out[2] * .04], out, .07, .07, .035);
  }
  // It ends in a curl in front, and in a taller one behind.
  for (const [dir, k] of [[1, 1], [-1, 1.32]] as const) {
    const curl = ([[-.1, -.12], [.13, .22], [.2, .6], [.02, .86], [-.22, .76], [-.2, .55], [-.05, .54]] as const).map(([x, y]): Point => [dir * (LONG + x * k), 1.1 + y * k, 0]);
    limb(gold, curl, [.12, .115, .1, .085, .07, .055, .04], { cols: 10, rows: 34 });
    ball(ruby, dir * (LONG - .08 * k), 1.1 + .66 * k, 0, .075, .075, .075);
  }
  // The sun: a disc in a ring, rays long and short, a jewel on every other tip.
  const [sx, sy, sz] = SUN;
  for (const x of [-.45, .45]) pole(m, gold, [sx + x, DECK, sz], [sx + x, sy - .8, sz], .05);
  dome(wine, SUN, [0, 0, 1], .96, .96, .05);
  hoop(m, gold, put(sx, sy, sz + .02), .98, .075, 40, 8);
  hoop(m, pale, put(sx, sy, sz + .06), .82, .022, 34, 5);
  for (let i = 0; i < 20; i++) {
    const a = PI * (i / 10 + .5), long = i % 2 ? .3 : .52, r = 1.04 + long / 2;
    cone(i % 2 ? pale : gold, sx + r * cos(a), sy + r * sin(a), sz, .085, long, .04, a - PI / 2);
    if (i % 2 === 0) ball(i % 4 ? gem : ruby, sx + (1.1 + long) * cos(a), sy + (1.1 + long) * sin(a), sz, .05, .05, .05);
  }
  return m.finish();
}

// A swan with its wings up, a collar and a little crown, and the reins back to the barge.
function swans() {
  const m = model(1, true), { ball, cone, dome, eye, limb } = m;
  for (const [x, z] of [[2.95, .5], [3.5, -.5]] as const) {
    ball(white, x, .2, z, .66, .3, .34);
    ball(white, x + .32, .3, z, .32, .3, .27);
    cone(white, x - .66, .36, z, .16, .42, .12, .95);
    limb(white, [[x + .42, .3, z], [x + .76, .52, z], [x + .74, .92, z], [x + .52, 1.22, z], [x + .6, 1.52, z], [x + .82, 1.56, z]], [.2, .14, .1, .09, .1, .1], { cols: 10, rows: 30 });
    ball(white, x + .82, 1.53, z, .17, .135, .125);
    ball(orange, x + 1.03, 1.47, z, .15, .045, .065, -.22);
    ball(ink, x + .945, 1.53, z, .05, .055, .065, -.3);
    for (const side of [-1, 1]) {
      eye([x + .88, 1.57, z + side * .1], [.35, .12, side], .028, false);
      // Feathers, one over the other, like a sail.
      for (let i = 0; i < 6; i++) {
        const up = 1 - i * .13;
        limb(i % 2 ? white : 0xe6eefa, [[x + .3 - .1 * i, .34, z + side * .24], [x + .02 - .13 * i, .36 + .52 * up, z + side * (.4 + .02 * i)], [x - .5 - .1 * i, .42 + .82 * up, z + side * .34]], [.13, .14, .04], { cols: 7, rows: 12, flat: .45 });
      }
    }
    hoop(m, gold, put(x + .77, .76, z, PI / 2 - .1), .115, .034, 16, 6);
    for (let i = 0; i < 5; i++) { const a = i * 2 * PI / 5; cone(gold, x + .79 + .07 * cos(a), 1.7, z + .07 * sin(a), .035, .11, .035); }
    ball(gold, x + .79, 1.665, z, .085, .03, .085);
    // The rein hangs a little.
    limb(gold, [[x + .68, .74, z + .02], [(x + 2.2) / 2 + .2, .72, z * .6], [2.12, 1.02, 0]], [.02], { cols: 5, rows: 14 });
    dome(ruby, [x + .89, .76, z], [1, 0, .2], .04, .04, .02);
  }
  return m.finish();
}

// Taller than any of the crew and black of face, with the gold of his kind on the cheeks and the breast.
const TALL = 2.12;
const girth = glide([.02, .3], [.1, .46], [.34, .575], [.62, .57], [.95, .475], [1.22, .375], [1.4, .335], [1.56, .355], [1.74, .365], [1.92, .3], [2.04, .19], [TALL, .06]);
function shape(y: number, a: number, lift = 0): Point {
  const shut = sqrt(max(0, min(1, (y + .01) / .06, (TALL - y) / .06))), r = girth(y) * shut + lift;
  return [r * cos(a) + .07 * Math.exp(-(((y - .62) / .38) ** 2)), y, r * sin(a)];
}
function outward(y: number, a: number): Point {
  const e = .01, slope = (girth(y + e) - girth(y - e)) / (2 * e), k = Math.hypot(1, slope);
  return [cos(a) / k, -slope / k, sin(a) / k];
}
const front = glide([.02, 0], [.12, .72], [.5, 1.08], [.95, 1.02], [1.2, .8], [1.36, .42], [1.44, 0]);
function emperor() {
  const m = model(1, true), { ball, body, cone, dome, eye, limb, skin } = m;
  const height = glide([0, .02], [.08, .06], [.74, 1.6], [.9, 2.02], [1, TALL]), mix = new T.Color(), warm = new T.Color(0xffc02e);
  body((u, a) => shape(height(u), a), 34, [
    { paint: u => mix.setHex(white).lerp(warm, max(0, min(1, (height(u) - .86) / .46))).getHex(), cols: 9, until: u => front(height(u)) },
    { paint: ink, cols: 2, until: u => { const f = front(height(u)); return f && f + .14; } },
    { paint: u => height(u) > 1.4 ? ink : slate, cols: 9 },
  ]);
  ball(slate, -.52, .12, 0, .2, .07, .15, -.3);
  for (const side of [-1, 1]) {
    ball(orange, .3, .04, side * .24, .25, .055, .14, 0, -side * .2);
    for (let i = -1; i <= 1; i++) ball(orange, .52, .045, side * .28 + i * .08, .07, .045, .05);
    // The patch behind the cheek, bright at the top, that runs down to the breast.
    const a = side * 1.18;
    dome(0xff9d1c, shape(1.62, a, -.02), outward(1.62, a), .15, .2, .04, side * .25);
    dome(0xffc83a, shape(1.46, side * 1.02, -.02), outward(1.46, side), .12, .17, .035, side * .5);
    // Lids at half height: he has seen it all.
    const look = side * .5, at = shape(1.735, look, -.006), out = outward(1.735, look);
    eye(at, out, .062);
    dome(0x26344e, [at[0] + .012 * out[0], at[1] + .058, at[2] + .012 * out[2]], [out[0], out[1] + .35, out[2]], .1, .058, .05, side * .2);
    limb(pale, [-.24, 0, .24].map(d => shape(1.85 - .5 * d * d - side * d * .16, look + d, .012)), [.008, .02, .008], { cols: 5, rows: 8 });
  }
  // A long fine bill, turned down at the tip.
  limb(ink, [[.28, 1.655, 0], [.48, 1.665, 0], [.66, 1.6, 0], [.72, 1.55, 0]], [.09, .062, .035, .01], { cols: 9, rows: 16 });
  limb(0xff7a3c, [[.3, 1.61, 0], [.46, 1.615, 0], [.62, 1.565, 0]], [.075, .05, .012], { cols: 8, rows: 12 });
  // The cloak: from under the collar, wide behind him, with a hem of ermine.
  skin((u, v) => {
    const a = PI + (v - .5) * (3.5 + .5 * u), r = .4 + .34 * u + .022 * u * sin(v * 44);
    return [r * cos(a) - .62 * u ** 2.4 * max(0, -cos(a)), 1.3 - 1.25 * u, r * 1.14 * sin(a)];
  }, (u, v) => u > .87 ? u > .91 && u < .96 && Math.floor(v * 54) % 5 === 2 ? ink : white : u > .83 || v < .03 || v > .97 ? gold : u > .74 && u < .78 ? pale : crimson, 24, 54, undefined, undefined, true);
  skin((u, v) => { const a = 2 * PI * v; return shape(1.14 + .27 * u, a, -.01 + .15 * sqrt(max(0, sin(PI * u))) * (1 - .25 * max(0, cos(a)))); }, white, 7, 30);
  for (let i = 0; i < 13; i++) {
    const a = (i + .5) * 2 * PI / 13, y = 1.28 + .05 * (i % 2 ? 1 : -1), at = shape(y, a, .13 * (1 - .25 * max(0, cos(a))));
    dome(ink, at, outward(y, a), .024, .044, .014);
  }
  // A chain over it, and what hangs from it.
  limb(gold, [-1.5, -.9, -.4, 0, .4, .9, 1.5].map(a => shape(1.2 - .26 * cos(a) ** 2, a, .13 - .09 * cos(a) ** 2)), [.028], { cols: 6, rows: 34 });
  dome(gold, shape(.88, 0, .03), outward(.88, 0), .13, .13, .035);
  dome(gem, shape(.88, 0, .06), outward(.88, 0), .065, .065, .03);
  crown(m);
  // The flipper that is on the far side rests on his belly.
  limb(slate, [shape(1.12, -1.4, .02), shape(.86, -1.15, .09), shape(.72, -.6, .07)], [.09, .13, .05], { cols: 9, rows: 16, flat: .45 });
  return m.finish();
}
function crown({ ball, cone, limb, skin }: Brush) {
  const at = (h: number, a: number, r: number): Point => [r * cos(a), h, r * sin(a)];
  skin((u, v) => at(1.93 + .14 * u, 2 * PI * v, .285 + .03 * u + .014 * sin(PI * u)), gold, 3, 28);
  ball(wine, 0, 2.08, 0, .27, .17, .27);
  for (let i = 0; i < 8; i++) {
    const a = i * PI / 4, tip = at(0, a, .315);
    if (i % 2) cone(gold, tip[0], 2.13, tip[2], .06, .14, .06);
    else {
      // Four arches meet under the orb.
      limb(gold, [at(2.06, a, .315), at(2.24, a, .31), at(2.35, a, .17), at(2.33, a, .02)], [.036, .034, .03, .03], { cols: 7, rows: 14 });
      for (const [h, r] of [[2.2, .345], [2.32, .25]] as const) ball(0xffffff, ...at(h, a, r), .026, .026, .026);
    }
    ball(i % 2 ? gem : ruby, ...at(2, a, .32), .035, .04, .035);
    if (i % 2) ball(0xffffff, tip[0], 2.21, tip[2], .032, .032, .032);
  }
  ball(gold, 0, 2.4, 0, .07, .07, .07);
  for (const [w, h, y] of [[.022, .13, 2.51], [.05, .022, 2.52]] as const) ball(pale, 0, y, 0, w, h, w);
}
// His near flipper and the sceptre in it, from the shoulder. On top of it is a fish, what else.
const SHOULDER: Point = [.02, 1.12, .44], TIP: Point = [.16, .72, .52];
function arm() {
  const m = model(1, true), { ball, cone, dome, eye, limb } = m, [x, y, z] = TIP;
  limb(slate, [[0, 0, 0], [-.02, -.26, .2], [.06, -.42, .42], [.19, -.38, .56]], [.09, .15, .12, .05], { cols: 9, rows: 18, flat: .5 });
  pole(m, gold, [x, -1.02, z], [x, y - .16, z], .032);
  for (const h of [-1.02, -.2, .3]) ball(pale, x, h, z, .055, .05, .055);
  ball(ruby, x, y - .19, z, .06, .06, .06);
  ball(gold, x + .02, y, z, .21, .135, .075);
  cone(gold, x - .24, y, z, .12, .17, .045, -PI / 2);
  cone(pale, x, y + .14, z, .08, .12, .03);
  dome(pale, [x + .06, y - .01, z + .06], [0, 0, 1], .045, .1, .02);
  eye([x + .13, y + .035, z + .06], [.2, .1, 1], .026);
  return m.finish();
}

// Made once and shared, one to a picture ahead of time (haulchick.ts).
const PARTS = { barge, swans, emperor, arm }, kept = new Map<string, T.BufferGeometry>();
type Part = keyof typeof PARTS;
export function part(name: Part) {
  let geometry = kept.get(name);
  if (!geometry) {
    const mesh = PARTS[name]();
    mesh.material.dispose();
    kept.set(name, geometry = mesh.geometry);
  }
  return new T.Mesh(geometry, matte(true));
}
// Answers whether there was something to make.
export function robe() {
  const next = (Object.keys(PARTS) as Part[]).find(name => !kept.has(name));
  if (next) part(next).material.dispose();
  return !!next;
}

// How far down somebody is, `since` seconds after their bow began: down at once, held, and up again. 0 to 1. `still`: either
// down or not.
export const bent = (since: number, lasts: number, still = false) => {
  if (still) return Number(since >= 0 && since < lasts);
  const f = max(0, min(1, since / (.2 * lasts), (lasts - since) / (.28 * lasts)));
  return f * f * (3 - 2 * f);
};

// The light he stands in. It always faces whoever looks, from a little behind the sun, and turns slowly.
export function glory() {
  return new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({
    transparent: true, depthWrite: false, blending: T.AdditiveBlending, uniforms: { light: { value: 0 }, t: { value: 0 } },
    vertexShader: `varying vec2 p;
      void main(){
        p=position.xy;
        vec4 at=modelViewMatrix*vec4(0.,0.,0.,1.);
        float wide=length(modelMatrix[0].xyz);
        at.xyz+=vec3(p*wide,-.45*wide);
        gl_Position=projectionMatrix*at;
      }`,
    fragmentShader: `varying vec2 p; uniform float light,t;
      void main(){
        float r=length(p), a=atan(p.y,p.x);
        float rays=pow(.5+.5*sin(9.*a+t*.21),3.)+.7*pow(.5+.5*sin(14.*a-t*.16+1.),4.);
        gl_FragColor=vec4(1.,.76,.34,light*(.75*exp(-r*2.6)+.5*rays*exp(-r*1.7))*(1.-smoothstep(.45,1.,r)));
      }`,
  }));
}

// `at`: whose boat it is, from where on it they bow, and how many seconds ago they first did and last did.
export type Bower = { at: T.Vector3; first: number; last: number };
// Where in the harbour he goes: behind the first row of boats, so that he is in nobody's way.
export const FAR = -8.6;
// How many of them the sparks fly to at once.
const MANE = 3;

export function procession(scene: T.Scene, few: boolean) {
  const SPARKS = few ? 14 : 44, STREAM = few ? 7 : 16, COINS = few ? 36 : 110;
  let party: ReturnType<typeof arrive> | undefined, yaw = 0;
  const sparks = new T.InstancedMesh(new T.OctahedronGeometry(1), new T.MeshBasicMaterial({ color: 0xffe07a, fog: false }), SPARKS + MANE * STREAM);
  const coins = new T.InstancedMesh(new T.CylinderGeometry(1, 1, .3, 10), new T.MeshStandardMaterial({ color: 0xffc326, emissive: 0x9c4505, roughness: .36 }), COINS);
  const light = glory(), one = new T.Object3D(), tip = new T.Vector3(), to = new T.Vector3();
  for (const mesh of [sparks, coins, light]) { mesh.frustumCulled = false; mesh.visible = false; scene.add(mesh); }
  function arrive() {
    const group = new T.Group(), ship = part('barge'), team = part('swans'), self = new T.Group(), body = part('emperor'), hand = part('arm');
    hand.position.set(...SHOULDER);
    self.add(body, hand);
    self.scale.setScalar(1.24);
    ship.add(self);
    group.add(ship, team);
    scene.add(group);
    return { group, ship, team, self, hand, warm: [ship, team, body, hand].map(({ material }) => material.emissive) };
  }
  const put1 = (mesh: T.InstancedMesh, i: number, size: number, tall = 1) => {
    one.scale.set(size, size * tall, size);
    one.updateMatrix();
    mesh.setMatrixAt(i, one.matrix);
  };
  return {
    get here() { return !!party; },
    // For their shaders to be ready before he comes.
    shaders: [light, sparks, coins],
    ready: () => Object.keys(PARTS).every(name => kept.has(name)),
    leave() {
      sparks.visible = coins.visible = light.visible = false;
      if (!party) return;
      party.group.removeFromParent();
      party.group.traverse(o => { if (o instanceof T.Mesh) { o.geometry.dispose(); o.material.dispose(); } });
      party = undefined;
    },
    // `answer`: how many seconds ago he began to bow back, and less than 0 before that. `wide`: half of the picture's width out there, `night`: how
    // dark it is, from 0 to 1. Answers where he is and how big.
    draw({ n, across }: { n: number; across: number }, { t, dt, wide, size, night, bowers, answer, still }:
      { t: number; dt: number; wide: number; size: number; night: number; bowers: Bower[]; answer: number; still: boolean }) {
      party ??= arrive();
      const { group, ship, team, self, hand, warm } = party, dir = n % 2 ? 1 : -1, sway = still ? 0 : 1;
      // From where the swans are not in the picture yet to where the stern no longer is.
      group.position.set(still ? 0 : dir * (stately(across) * (wide + 3.7 * size) - 1.2 * size), 0, FAR);
      group.scale.set(dir * size, size, size);
      ship.position.y = sway * .045 * sin(t * 1.1);
      ship.rotation.set(sway * .018 * sin(t * .9), 0, sway * .016 * sin(t * 1.3 + 1));
      team.position.set(sway * .07 * sin(t * 1.9), sway * .035 * sin(t * 1.9 + 1), 0);
      team.rotation.z = sway * .025 * sin(t * 1.9 + 2);
      self.position.set(SUN[0] + .02, DECK, .02);
      // He looks out over everybody, and turns to whoever bowed to him last.
      const last = bowers.reduce<Bower | undefined>((best, b) => b.last < 2.6 && (!best || b.last < best.last) ? b : best, undefined), back = answer >= 0 && answer < ANSWER;
      let want = -.62 + sway * .2 * sin(t * .37);
      if (back) want = -1.35;
      else if (last) { group.updateMatrixWorld(); const p = ship.worldToLocal(to.copy(last.at)); want = max(-2.4, min(.1, Math.atan2(-p.z, p.x - self.position.x))); }
      yaw = still ? want : yaw + (want - yaw) * min(1, dt / 380);
      const nod = last && !back ? bent(last.last - .45, 1.5, still) : 0, low = back ? bent(answer, ANSWER, still) : 0;
      self.rotation.set(0, yaw, -.2 * nod - .62 * low + sway * .012 * sin(t * 1.5));
      hand.rotation.set(sway * .03 * sin(t * 1.5), 0, -.5 * nod + .5 * low);
      const shine = bent(answer, RAIN, still);
      light.material.uniforms.light!.value = .5 + .3 * night + .45 * shine + sway * .05 * sin(t * 1.7);
      light.material.uniforms.t!.value = still ? 0 : t;
      for (const glow of warm) glow.setRGB(.045 * night, .03 * night, .015 * night);
      group.updateMatrixWorld();
      ship.localToWorld(light.position.set(...SUN));
      light.scale.setScalar(3.4 * size);

      light.visible = sparks.visible = true;
      let i = 0;
      // They rise out of his wake,
      for (; i < SPARKS; i++) {
        const a = i * .618 % 1, b = i * .414 % 1, f = still ? b : (t * (.13 + .07 * a) + b) % 1;
        one.position.set(group.position.x + dir * size * (-3.4 + 6.4 * a - .5 * f), size * (.1 + (1.2 + 2.6 * b) * f), FAR + size * (1.1 * sin(i * 2.4) + .2));
        one.rotation.set(0, still ? 0 : t * 2 + i, 0);
        put1(sparks, i, size * .05 * sin(PI * f) * (still ? 1 : .55 + .45 * sin(t * 7 + i * 2.1)), 1.9);
      }
      // and fly from the sceptre to whoever bows to him the first time, and round them.
      hand.localToWorld(tip.set(...TIP));
      const blest = bowers.filter(b => b.first >= 0 && b.first < 4).slice(0, MANE);
      for (let k = 0; k < MANE; k++) for (let j = 0; j < STREAM; j++, i++) {
        const b = blest[k], f = b ? (b.first - .5 - .05 * j * 16 / STREAM) / .85 : -1;
        if (!b || f <= 0 && !still) { one.position.set(0, -9, 0); put1(sparks, i, 0); continue; }
        const fly = still ? 1 : min(1, f), on = still ? .5 : max(0, min(1, (f - 1) / 2.1)), a = j * 2 * PI / STREAM + (still ? 0 : b.first * 3.4);
        to.set(b.at.x + .62 * size * .6 * cos(a) * min(1, on * 5), b.at.y + size * (.1 + .75 * on), b.at.z + .62 * size * .6 * sin(a) * min(1, on * 5));
        one.position.lerpVectors(tip, to, fly * fly * (3 - 2 * fly));
        one.position.y += 1.6 * size * 4 * fly * (1 - fly);
        one.rotation.set(0, a, 0);
        put1(sparks, i, size * .06 * (1 - on ** 3), 1.9);
      }
      sparks.instanceMatrix.needsUpdate = true;

      coins.visible = !still && answer > .5 && answer < RAIN + .5;
      if (!coins.visible) return group.position;
      for (let j = 0; j < COINS; j++) {
        const a = j * .618 % 1, b = j * .414 % 1, fall = (answer - .5 - 3 * b) / 1.6;
        one.position.set((2 * a - 1) * wide * .85 * (.55 + .45 * b), fall < 0 ? -9 : 8.5 - 8.6 * fall ** 1.35, 1.5 - 9 * (j * .754 % 1));
        one.rotation.set(j + t * 5, j * 2, t * 3.3 + j);
        put1(coins, j, fall < 0 || fall > 1 ? 0 : .2 * min(1, size));
      }
      coins.instanceMatrix.needsUpdate = true;
      return group.position;
    },
  };
}
