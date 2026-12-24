// The chick that every boat tows along (core/haulchick.ts): an egg in a doughnut to swim in, then a ball of grey down
// with a face. Drawn from the water up, looking along +x like the crew.
import * as T from 'three';
import { asleep, BITE, blinks, growth, HATCH, HATCHING, inShell, isEgg, LOVE, OUT, type Chick } from '../core/haulchick';
import { glide, hoop, matte, model, put, type Brush, type Point } from './haulkit';

const down = 0xb4c2d3, pale = 0xe3eaf1, ink = 0x1b2536, white = 0xfffaf0, shell = 0xfff1d6, speck = 0xe0a878, orange = 0xff9422;

// A round bottom in the ring and a head nearly as big as the rest: that is what makes it a baby.
const BASE = .02, TOP = .98;
const girth = glide([.02, .16], [.1, .27], [.22, .315], [.36, .29], [.46, .262], [.56, .29], [.7, .318], [.82, .27], [.91, .17], [.98, .05]);
function shape(y: number, angle: number, lift = 0): Point {
  const shut = Math.sqrt(Math.max(0, Math.min(1, (y - BASE) / .05, (TOP - y) / .05)));
  const r = girth(y) * shut + lift;
  return [r * Math.cos(angle), y, r * Math.sin(angle)];
}
function outward(y: number, angle: number): Point {
  const e = .01, slope = (girth(y + e) - girth(y - e)) / (2 * e), k = Math.hypot(1, slope);
  return [Math.cos(angle) / k, -slope / k, Math.sin(angle) / k];
}
// A pale belly, and above the neck a white face under a dark cap.
const front = glide([.02, 0], [.12, .7], [.3, .95], [.44, .6], [.5, .85], [.6, 1.1], [.72, 1.12], [.82, .85], [.88, 0]);

function body() {
  const m = model(1, true), { ball, limb, dome } = m;
  const height = (u: number) => BASE + (TOP - BASE) * (u - .06 * Math.sin(2 * Math.PI * u));
  m.body((u, angle) => shape(height(u), angle), 26, [
    { paint: u => height(u) < .47 ? pale : white, cols: 6, until: u => front(height(u)) },
    { paint: u => height(u) < .47 ? down : ink, cols: 6 },
  ]);
  for (const side of [-1, 1]) dome(0xff9fb0, shape(.585, side * .74, -.004), outward(.585, side * .74), .058, .038, .014);
  ball(0xe9730f, .3, .578, 0, .05, .02, .044);
  ball(orange, .318, .6, 0, .07, .03, .056, -.12);
  // The down stands up on its head, and there is a tail to wag.
  for (const [x, z, high] of [[.02, 0, .13], [-.04, .045, .09], [-.05, -.05, .1]] as const) limb(ink, [[x * .3, .94, z * .4], [x, .98 + high * .6, z], [x * 2.4 + .03, .98 + high, z * 1.7]], [.03, .022, .006], { cols: 5 });
  ball(down, -.31, .16, 0, .09, .055, .08, -.5);
  return m.finish();
}
// Both flippers in one: made hanging down, and turned over it holds them up.
const SHOULDER = .4;
function wings() {
  const m = model(1, true);
  for (const side of [-1, 1]) m.plate(down, [[0, .04], [.07, 0], [.085, -.11], [.055, -.22], [0, -.26], [-.05, -.21], [-.075, -.1], [-.06, 0]], .036, put(0, 0, side * .262, -side * .5));
  return m.finish();
}
const LOOK = .685;
function eyes() {
  const m = model(1, true);
  for (const side of [-1, 1]) m.eye(shape(LOOK, side * .43, -.004), outward(LOOK, side * .43), .063, false);
  return m.finish();
}
// Shut, in a curve: as made it is glad, and turned over it sleeps.
function lids() {
  const m = model(1, true);
  for (const side of [-1, 1]) {
    const path = [-1, -.5, 0, .5, 1].map((f): Point => { const [x, y, z] = shape(LOOK + .035 * (1 - f * f) - .015, side * .43 + .19 * f, .01); return [x, y - LOOK, z]; });
    m.limb(ink, path, [.016], { cols: 6, rows: 10 });
  }
  return m.finish();
}

const EGG = .8;
const hull = (y: number) => .3 * Math.sqrt(Math.max(0, 1 - ((y - .36) / (y < .36 ? .36 : EGG - .36)) ** 2));
const around = (y: number, a: number, lift = 0): Point => [(hull(y) + lift) * Math.cos(a), y, (hull(y) + lift) * Math.sin(a)];
// `cracks`: the catches it was there for. Each has left one.
function egg(cracks: number) {
  const m = model(1, true), out = (y: number, a: number): Point => [Math.cos(a), 1.6 * (y - .36), Math.sin(a)];
  m.skin((u, v) => around(EGG * (.5 - .5 * Math.cos(Math.PI * u)), 2 * Math.PI * v), shell, 18, 24);
  for (let i = 0; i < 15; i++) {
    const y = .24 + .47 * i / 15, a = i * 2.4 + .9, r = .022 + .02 * (i * .37 % 1);
    m.dome(speck, around(y, a, -.004), out(y, a), r * 1.25, r, .012, i);
  }
  const zig = (from: number, y: number, steps: number) => m.limb(0x6b4a35,
    Array.from({ length: steps }, (_, i) => around(y + (i % 2 ? .055 : -.02) + .01 * i, from + i * .19, .002)), [.004, .012, .012, .004], { cols: 5, rows: 4 * steps });
  if (cracks > 0) zig(-.5, .56, 5);
  if (cracks > 1) zig(.3, .5, 6);
  return m.finish();
}
// The top of the shell with a jagged brim, a little askew.
function hat() {
  const m = model(1, true);
  m.skin((u, v) => {
    const jag = Math.abs((v * 9) % 1 - .5) * .15, y = 1.03 - (.19 + jag) * u ** 1.6, r = .29 * Math.sin(Math.min(1, u * 1.02) * Math.PI / 2) ** .85;
    return [r * Math.cos(2 * Math.PI * v), y, r * Math.sin(2 * Math.PI * v)];
  }, shell, 6, 36, undefined, undefined, true);
  for (let i = 0; i < 7; i++) {
    const a = i * 2.4 + .5, r = .13 + .09 * (i % 3) / 2;
    m.dome(speck, [r * Math.cos(a), 1.035 - .19 * (r / .29) ** 2.4, r * Math.sin(a)], [Math.cos(a) * r * 3, 1, Math.sin(a) * r * 3], .03, .024, .01, i);
  }
  return m.finish();
}
// Bits of shell that fly off as it hatches, where they are when they have gone as far as they go.
function bits() {
  const m = model(1, true);
  for (let i = 0; i < 11; i++) {
    const a = i * 2.4, r = .55 + .3 * (i * .618 % 1);
    m.plate(i % 3 ? shell : speck, [[-.07, -.05], [.06, -.07], [.09, .04], [0, .09], [-.08, .05]], .012, put(r * Math.cos(a), .5 + .6 * (i * .37 % 1), r * Math.sin(a), i, i * 2, i * 3));
  }
  return m.finish();
}

// Made once and shared by every chick. Building them all takes longer than a picture lasts, so whoever is about to hatch
// has them made ahead, one to a picture.
const PARTS = { body, wings, eyes, lids, hat, bits }, kept = new Map<string, T.BufferGeometry>();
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
function ahead() {
  const next = (Object.keys(PARTS) as Part[]).find(name => !kept.has(name));
  if (next) part(next).material.dispose();
}

// The doughnut it swims in, glazed in the boat's colour.
function ring(tint: number) {
  const m = model(1, true);
  hoop(m, 0xd99a55, put(0, .06, 0, -Math.PI / 2), .37, .15, 28, 12);
  // It has run down the sides a little, here more and there less.
  m.skin((u, v) => {
    const a = 2 * Math.PI * v, low = -.12 - .16 * Math.sin(a * 5) - .1 * Math.sin(a * 8 + 1), b = low + (Math.PI - 2 * low) * u;
    const r = .37 + (.15 + .016 * Math.sqrt(Math.sin(Math.PI * u))) * Math.cos(b);
    return [r * Math.cos(a), .06 + (.15 + .016 * Math.sqrt(Math.sin(Math.PI * u))) * Math.sin(b), r * Math.sin(a)];
  }, tint, 10, 44);
  const candy = [0xfffaf0, 0xffe14a, 0xff5fb2, 0x57e6ff, 0x9b6bff];
  for (let i = 0; i < 26; i++) {
    const a = 2 * Math.PI * (i * .7549 % 1), b = .3 + 1.9 * (i * .5698 % 1), r = .37 + .167 * Math.cos(b), turn = i * 1.7;
    const at = (f: number): Point => [r * Math.cos(a) + .035 * f * Math.cos(turn), .06 + .167 * Math.sin(b), r * Math.sin(a) + .035 * f * Math.sin(turn)];
    m.limb(candy[i % candy.length]!, [at(-1), at(1)], [.015], { cols: 5, rows: 4 });
  }
  return m.finish();
}

const HEART = [[0, -1], [.62, -.38], [.95, .25], [.72, .78], [.3, .8], [0, .48], [-.3, .8], [-.72, .78], [-.95, .25], [-.62, -.38]] as const;
const heart = ({ plate }: Brush) => plate(0xff4f79, HEART.map(([x, y]) => [x * .13, y * .13]), .05);
const snore = ({ limb }: Brush) => limb(white, [[-.08, .09, 0], [.08, .09, 0], [.075, .08, 0], [-.075, -.08, 0], [-.08, -.09, 0], [.08, -.09, 0]], [.02], { cols: 5, rows: 24 });
// Three of them, going up one after the other: hearts for a stroke, Zs for a nap.
function rising(draw: (m: Brush) => void) {
  const m = model(1, true), at = new T.Object3D();
  draw(m);
  const { geometry, material } = m.finish();
  material.dispose();
  const mesh = new T.InstancedMesh(geometry, new T.MeshBasicMaterial({ vertexColors: true }), 3);
  mesh.frustumCulled = false;
  // `far`: how far up each is, from 0 to 1, or outside of that for one that is not there.
  return { mesh, show(far: (i: number) => number, sway: number, high: number) {
    let some = false;
    for (let i = 0; i < 3; i++) {
      const f = far(i), here = f > 0 && f < 1;
      some ||= here;
      at.position.set(sway * (i - 1) * .3 + .1 * Math.sin(f * 7 + i * 2), high + .85 * f, 0);
      at.rotation.z = .3 * Math.sin(f * 6 + i);
      at.scale.setScalar(here ? Math.min(1, f * 6, (1 - f) * 3.5) * (.8 + .25 * ((i + 1) % 2)) : 0);
      at.updateMatrix();
      mesh.setMatrixAt(i, at.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.visible = some;
  } };
}

export function chick(tint: number) {
  const group = new T.Group(), float = new T.Group(), self = new T.Group();
  const hearts = rising(heart), dreams = rising(snore);
  // The hearts and Zs face whoever watches, however it turns.
  group.add(float, hearts.mesh, dreams.mesh);
  float.add(ring(tint), self);
  let made = -1, glowing = false, dreaming = false, parts: { flippers: T.Mesh; open: T.Mesh; shut: T.Mesh } | undefined, burst: T.Mesh | undefined;
  const clear = () => { for (const o of [...self.children] as T.Mesh<T.BufferGeometry, T.Material>[]) { o.removeFromParent(); o.geometry.dispose(); o.material.dispose(); } parts = undefined; };
  // Its looks change at a few of its catches only.
  const looks = (fed: number) => isEgg(fed) ? fed : inShell(fed) ? HATCH : HATCH + 1;
  function dress(fed: number) {
    const now = looks(fed);
    if (now === made) return;
    made = now;
    clear();
    if (isEgg(fed)) { self.add(egg(fed)); return; }
    parts = { flippers: part('wings'), open: part('eyes'), shut: part('lids') };
    parts.flippers.position.y = SHOULDER;
    parts.shut.position.y = LOOK;
    self.add(part('body'), ...Object.values(parts));
    if (inShell(fed)) {
      const cap = part('hat');
      cap.rotation.z = -.12;
      self.add(cap);
    }
  }
  // `ate`: how many seconds ago it was fed, Infinity for not since this boat came. `sun`: from -1 to 1. `glance`: which
  // way it looks, about the vertical. `scared`: somebody has it who should not.
  function show({ fed, pet }: Chick, t: number, { ate, sun, still, turn, scared = false }: { ate: number; sun: number; still: boolean; turn: number; scared?: boolean }) {
    const loved = pet === undefined ? Infinity : t - pet / 1000, love = loved >= 0 && loved < LOVE ? loved / LOVE : -1;
    glowing = love >= 0;
    const hatching = fed === HATCH && ate < HATCHING, coming = hatching && ate < OUT && !still;
    dress(coming ? HATCH - 1 : fed);
    if (fed === HATCH - 1 && ate > BITE) ahead();
    const born = isEgg(fed) || coming ? -1 : hatching ? (ate - OUT) / (HATCHING - OUT) : 1;
    const nap = !scared && born >= 0 && asleep(sun, Math.min(ate, loved < 0 ? Infinity : loved)), glad = love >= 0 || ate < BITE + .5;
    dreaming = nap;
    // A hop for every bite, and little ones for as long as it is stroked.
    const bite = ate < BITE && !coming ? ate / BITE : -1;
    const hop = still ? 0 : bite >= 0 ? Math.sin(Math.PI * bite) : love >= 0 ? .28 * Math.abs(Math.sin(love * Math.PI * 5)) * (1 - love) : 0;
    const breath = still ? 0 : (nap ? .035 : .018) * Math.sin(t * (nap ? 1.7 : 3.1));
    const squash = breath + (still ? 0 : bite >= 0 ? .16 * Math.cos(bite * Math.PI * 4) * (1 - bite) : 0);
    const size = isEgg(fed) || coming ? .8 : .72 + .42 * growth(fed);
    float.scale.setScalar(.8 + .25 * (size - .72));
    self.scale.set(1 + squash, 1 - squash, 1 + squash).multiplyScalar(size / float.scale.x * (!still && born >= 0 && born < 1 ? 1 + .35 * Math.sin(born * Math.PI * 3) * (1 - born) : 1));
    self.position.y = .42 * hop;
    // The nearer it is to hatching the more often the egg stirs.
    const stir = still || !isEgg(fed) && !coming ? 0 : coming ? .22 : (t % (5 - 1.6 * fed) < .7 || love >= 0 ? .13 : .02);
    if (scared && !still) self.position.y = .09 * Math.abs(Math.sin(t * 13));
    self.rotation.set(stir * Math.sin(t * 23) + (nap ? .12 : 0), 0, stir * .6 * Math.sin(t * 17) + (nap ? -.1 : 0));
    float.rotation.y = turn + (still ? 0 : (nap ? .1 : .38) * Math.sin(t * .47) + .08 * Math.sin(t * 1.9));
    if (parts) {
      const shut = nap || !scared && (glad || !still && blinks(t));
      parts.open.visible = !shut;
      parts.shut.visible = shut;
      parts.shut.scale.y = nap ? -1 : 1;
      parts.flippers.scale.y = still || bite < 0 && love < 0 && !scared ? .97 : -Math.cos(t * 26) * .9 || .1;
    }
    if (burst ? born < 0 || born >= 1 : born > 0 && born < 1 && !still) {
      if (burst) { burst.removeFromParent(); burst.geometry.dispose(); (burst.material as T.Material).dispose(); burst = undefined; }
      else group.add(burst = part('bits'));
    }
    if (burst) {
      burst.scale.setScalar(.3 + 1.1 * Math.sqrt(born));
      burst.position.y = .9 * born - 1.7 * born * born;
    }
    const high = (isEgg(fed) || coming ? .8 : 1) * size + .2;
    hearts.show(i => love < 0 ? -1 : still ? .35 + .1 * i : love * 1.5 - i * .24, 1, high);
    dreams.show(i => !nap ? -1 : still ? .3 + .22 * i : (t * .3 + i / 3) % 1, .25, high);
  }
  return { group, show, get egg() { return !parts; }, get loved() { return glowing; }, get napping() { return dreaming; } };
}
