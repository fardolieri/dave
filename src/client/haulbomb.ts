// The bomb of HAUL's hot potato (core/haulbomb.ts): itself, looking along +z and round its own middle, the bang it goes off
// with, the fish that come down after it, and the eyes of whoever it went off on. Each is a single draw.
import * as T from 'three';
import { outward, shape } from './haulpenguin';
import { glide, matte, model, type Point } from './haulkit';

const { cos, sin, PI, min, max, sqrt, exp } = Math;
const ink = 0x232838, brass = 0xc9973f, rope = 0xe8d3a2, orange = 0xff9422, blush = 0xff8f9d;

// Round, and rather worried about it.
function bomb() {
  const m = model(1, true);
  m.ball(ink, 0, 0, 0, .42, .42, .42);
  m.ball(0x6c7590, -.17, .22, .29, .07, .045, .035, .6, -.5);
  m.tube(brass, .1, .43, 0, .13, .12, .13, -.22);
  m.limb(rope, [[.12, .48, 0], [.16, .62, 0], [.27, .7, .02], [.34, .8, .02]], [.034], { cols: 6, rows: 10 });
  for (const side of [-1, 1]) {
    m.eye([side * .145, .05, .385], [side * .28, .05, 1], .085);
    m.limb(0xf2f4ff, [[side * .06, .235, .37], [side * .15, .25, .345], [side * .23, .19, .335]], [.012, .02, .008], { cols: 5 });
    m.dome(blush, [side * .26, -.09, .31], [side * .8, -.1, 1], .05, .032, .02);
  }
  m.dome(0x0a0d16, [0, -.135, .395], [0, -.25, 1], .048, .06, .02);
  return m.finish();
}
// What burns at the end of the fuse.
function spark() {
  const m = model(1, true);
  for (let i = 0; i < 8; i++) {
    const a = i * PI / 4, long = i % 2 ? .13 : .23;
    m.cone(i % 2 ? 0xff7a1f : 0xffe04a, .5 * long * -sin(a), .5 * long * cos(a), 0, .045, long, .045, a);
  }
  m.ball(0xffffff, 0, 0, 0, .07, .07, .07);
  return m.finish();
}
const puff = () => { const m = model(1, true); m.ball(0xffffff, 0, 0, 0, 1, 1, 1); return m.finish(); };
// A bang as in a comic: one jagged star behind another.
function star() {
  const m = model(1, true);
  ([[0xff4a26, 1.25, 0], [0xffb01f, 1, .06], [0xfff3a8, .62, .12]] as const).forEach(([paint, size, z]) => {
    const n = 26, edge = (v: number): Point => {
      const f = v * n, i = Math.floor(f), at = (k: number) => { const r = size * (k % 2 ? .62 : 1 + .16 * sin(k * 5)), a = 2 * PI * k / n; return [r * cos(a), r * sin(a)] as const; };
      const [a, b] = [at(i % n), at((i + 1) % n)];
      return [a[0] + (b[0] - a[0]) * (f - i), a[1] + (b[1] - a[1]) * (f - i), z];
    };
    m.skin((u, v) => { const [x, y] = edge(v % 1); return [x * u, y * u, z + .02 * (1 - u)]; }, paint, 1, n, undefined, undefined, true);
  });
  return m.finish();
}
// A plain little fish, in one of three colours.
const fish = (paint: number) => () => {
  const m = model(1, true);
  m.limb(paint, [[-.3, 0, 0], [0, .02, 0], [.32, 0, 0]], [.04, .19, .1], { cols: 9, rows: 12, flat: .6 });
  m.plate(paint, [[-.26, 0], [-.5, .2], [-.44, 0], [-.5, -.2]], .03);
  for (const side of [-1, 1]) m.eye([.2, .05, side * .075], [.25, .1, side], .036);
  return m.finish();
};
// All that is still white about whoever has just been blown up, and what is left of their hairdo.
function soot() {
  const m = model(1, true);
  for (const side of [-1, 1]) m.eye(shape(.78, side * .43, .012), outward(.78, side * .43), .07);
  for (const [x, y, z, r] of [[-.12, 1.2, .1, .075], [-.05, 1.34, -.03, .055], [-.13, 1.45, .06, .035]] as const) m.ball(0x4b5060, x, y, z, r, r, r);
  return m.finish();
}

const PARTS = { bomb, spark, puff, star, sprat: fish(0x4fd0ff), perch: fish(0xff9f43), dab: fish(0xffe04a), soot }, kept = new Map<string, T.BufferGeometry>();
type Part = keyof typeof PARTS;
// Made once and shared, one to a picture ahead of time (haulchick.ts). Answers whether there was something to make.
export function charge(name: Part) {
  let geometry = kept.get(name);
  if (!geometry) {
    const mesh = PARTS[name]();
    mesh.material.dispose();
    kept.set(name, geometry = mesh.geometry);
  }
  return new T.Mesh(geometry, matte(true));
}
export function stock() {
  const next = (Object.keys(PARTS) as Part[]).find(name => !kept.has(name));
  if (next) charge(next).material.dispose();
  return !!next;
}
export const stocked = () => kept.size === Object.keys(PARTS).length;

// Where whatever was thrown at `f` of its way (0 to 1) is, turning over in a high arc.
export const arc = (from: T.Vector3, to: T.Vector3, f: number, high: number) => from.clone().lerp(to, f).add(new T.Vector3(0, 4 * high * f * (1 - f), 0));

const PUFFS = 22, FISH = 15;
const golden = (i: number) => i * 2.39996;
const hot = [new T.Color(0xffffff), new T.Color(0xffe66b), new T.Color(0xff9a2e), new T.Color(0x5b6072), new T.Color(0xa9b0c0)];
const heat = (f: number, into: T.Color) => { const k = min(3.999, max(0, f) * 4), i = Math.floor(k); return into.lerpColors(hot[i]!, hot[i + 1]!, k - i); };
const swell = glide([0, .15], [.1, 1], [.35, 1.12], [.62, .8], [1, 0]);

export function powder(scene: T.Scene) {
  const group = new T.Group();
  scene.add(group);
  type Piece = ReturnType<typeof charge>;
  let live: { bomb: Piece; spark: Piece } | undefined, bang: { puffs: Piece[]; star: Piece; fish: Piece[] } | undefined;
  const clear = (all: Piece[]) => { for (const mesh of all) { mesh.removeFromParent(); mesh.material.dispose(); } };
  function leave() {
    if (live) clear([live.bomb, live.spark]);
    if (bang) clear([...bang.puffs, bang.star, ...bang.fish]);
    live = bang = undefined;
  }
  return { leave,
    get here() { return live ? 'bomb' as const : bang ? 'bang' as const : null; },
    // `beat`: how far it is into a tick, from 0 to 1. `red`: how hot it looks. `out`: whether the fuse is out.
    hold(at: T.Vector3, size: number, { beat, red, out, spin, t, still }: { beat: number; red: number; out: boolean; spin: number; t: number; still: boolean }) {
      if (bang) leave();
      if (!live) { live = { bomb: charge('bomb'), spark: charge('spark') }; group.add(live.bomb, live.spark); live.bomb.add(live.spark); }
      const { bomb, spark } = live, throb = still ? 0 : (1 - beat) ** 3;
      bomb.position.copy(at);
      bomb.rotation.set(0, still ? 0 : .25 * sin(t * 2.1), spin + (still || out ? 0 : .06 * sin(t * 31) * red));
      bomb.scale.setScalar(size * (out ? .86 : 1 + (.05 + .16 * red) * throb));
      bomb.material.emissive.setRGB(out ? 0 : (.15 + .75 * red) * (still ? .5 : throb), 0, 0);
      spark.visible = !out;
      spark.position.set(.35, .84, .03);
      spark.rotation.z = still ? 0 : t * 9;
      spark.scale.setScalar(still ? 1 : 1 + .35 * sin(t * 43));
      spark.material.emissive.set(0x885500);
    },
    // `s` seconds after it went off. In the water it is mostly water.
    blow(at: T.Vector3, size: number, s: number, { wet, lasts, still, facing }: { wet: boolean; lasts: number; still: boolean; facing: T.Quaternion }) {
      if (live) leave();
      if (!bang) {
        bang = { puffs: Array.from({ length: PUFFS }, () => charge('puff')), star: charge('star'), fish: Array.from({ length: FISH }, (_, i) => charge((['sprat', 'perch', 'dab'] as const)[i % 3]!)) };
        group.add(...bang.puffs, bang.star, ...bang.fish);
      }
      const { puffs, star, fish } = bang, f = s / lasts;
      star.visible = s < .5 && !still;
      star.position.copy(at);
      star.quaternion.copy(facing).multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 0, 1), .3));
      star.scale.setScalar(size * 2.1 * min(1, .35 + s * 9) * min(1, (.5 - s) * 6));
      star.material.emissive.set(0x884400);
      puffs.forEach((mesh, i) => {
        // Evenly over a ball, the lower half of it pressed flat on the water.
        const y = 1 - 2 * (i + .5) / PUFFS, r = sqrt(1 - y * y), a = golden(i), far = size * (1.05 + .5 * sin(i * 7)) * (still ? .9 : 1 - exp(-6 * s)), age = min(1, (s + .05 * sin(i * 3)) / (1.5 + .6 * sin(i * 5) ** 2));
        mesh.visible = age < 1;
        mesh.position.set(at.x + far * r * cos(a), at.y + far * (y < 0 ? .5 : .95) * y + size * .75 * s * (y + 1), at.z + .6 * far * r * sin(a));
        mesh.scale.setScalar(size * (.5 + .2 * sin(i * 11)) * swell(max(0, age)));
        const { color, emissive } = mesh.material;
        if (wet) { color.set(i % 3 ? 0xffffff : 0xa8f0ff); emissive.setScalar(.25 * exp(-3 * s)); }
        else emissive.copy(heat(age * 1.5, color)).multiplyScalar(.85 * exp(-3.4 * s));
      });
      fish.forEach((mesh, i) => {
        const a = golden(i) + 1, wide = size * (1.7 + 2.6 * ((i * .618) % 1)), up = size * (6.2 + 2.6 * ((i * .382) % 1)), k = s - .04;
        const high = at.y + up * k - 5.1 * size * k * k;
        mesh.visible = !still && k > 0 && high > -.1 && f < 1;
        mesh.position.set(at.x + wide * k * cos(a), high, at.z + .7 * wide * k * sin(a));
        mesh.rotation.set(0, a, i + k * (i % 2 ? 7 : -6));
        mesh.scale.setScalar(size * .85);
      });
    } };
}
// Black all over, or as far as it has come off by now (`black`, 0 to 1).
const COAL = new T.Color(0x23242c), CLEAN = new T.Color(0xffffff);
export function blacken(group: T.Object3D, black: number, but?: T.Object3D) {
  for (const mesh of group.children) if (mesh !== but && mesh instanceof T.Mesh && mesh.material instanceof T.MeshLambertMaterial) mesh.material.color.lerpColors(CLEAN, COAL, black);
}
