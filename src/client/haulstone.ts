// The stone with the golden rod in it (core/haulstone.ts): the rock, whose middle is on the water, the rod, handle up and its
// foot where it goes into the rock, and the glint on it. Each is a single draw.
import * as T from 'three';
import { RISES } from '../core/haulstone';
import { glory } from './haulemperor';
import { glide, matte, model } from './haulkit';

const { cos, sin, PI, min, max } = Math;
const stone = 0x8f9aa8, wet = 0x55687a, moss = 0x86c95c, crack = 0x39434f, gold = 0xffc93c, deep = 0xd98e1c, cream = 0xfff3d6, gem = 0x4fe3ff, ruby = 0xff4d6a;

// How high the top is, and where on it somebody can stand: beside the rod, two in front and two behind them.
export const TOP = .92, STANDS = [[-.66, .16], [.66, .16], [-.5, -.42], [.5, -.42], [0, -.62]] as const;

const wide = glide([0, 1.42], [.3, 1.3], [.55, 1.16], [.75, 1.04], [.86, .84], [1, 0]), high = glide([0, -.9], [.3, -.1], [.55, .42], [.75, .78], [.86, .9], [1, TOP]);
const lump = (v: number, u: number) => 1 + (.07 * sin(6 * PI * v + 1) + .05 * sin(10 * PI * v + 4 * u) + .03 * sin(16 * PI * v + 2)) * (1 - u ** 4);
function rock() {
  const m = model(1, true);
  const at = (u: number, v: number, out = 0) => { const a = 2 * PI * v, r = wide(u) * lump(v, u) + out; return [r * cos(a), high(u) + .6 * out, .84 * r * sin(a)] as const; };
  const tide = (v: number) => .36 + .02 * sin(12 * PI * v), edge = (v: number) => .74 + .06 * sin(14 * PI * v) + .035 * sin(22 * PI * v);
  m.skin((u, v) => at(u * tide(v), v), wet, 4, 36);
  m.skin((u, v) => at(tide(v) + (.9 - tide(v)) * u, v), stone, 9, 36);
  // Moss, as thick as it is soft.
  m.skin((u, v) => at(edge(v) + (1 - edge(v)) * u, v, .035 * min(1, 9 * u) * min(1, 4 * (1 - u))), moss, 9, 48);
  m.ball(crack, 0, TOP - .02, 0, .1, .035, .09);
  // A step up to it, on either side.
  m.ball(stone, -1.32, .02, .42, .34, .24, .3, .1);
  m.ball(moss, -1.32, .17, .42, .27, .11, .24, .1);
  m.ball(wet, 1.36, -.06, .34, .3, .2, .28);
  // The sign of whoever put it there: a golden fish.
  const front = (x: number, y: number) => .84 * wide(.62) * Math.sqrt(max(0, 1 - (x / 1.2) ** 2)) + .02 + .16 * (.5 - y);
  m.dome(gold, [.05, .42, front(0, .42)], [0, .3, 1], .2, .125, .05);
  m.plate(gold, [[-.1, 0], [-.3, .13], [-.25, 0], [-.3, -.13]], .05, new T.Matrix4().makeRotationX(-.3).setPosition(.02, .42, front(-.2, .42) + .01));
  m.dome(crack, [.15, .455, front(.15, .455) + .045], [0, .3, 1], .022, .024, .012);
  // Whoever has moved in since: barnacles, a starfish, and flowers in the moss.
  for (const [x, y, r] of [[-.62, .22, .06], [-.5, .12, .045], [-.7, .08, .04], [.72, .18, .05], [.6, .07, .06]] as const) m.dome(cream, [x, y, front(x, y) + .02], [x * .6, .2, 1], r, r, r * .7);
  for (let i = 0; i < 5; i++) { const a = PI / 2 + i * .4 * PI; m.limb(0xff8a4c, [[.62, .55, front(.62, .55) - .02], [.62 + .13 * cos(a), .55 + .13 * sin(a), front(.62, .55) - .02]], [.05, .02], { cols: 6, rows: 4, flat: .6 }); }
  for (const [x, z, paint] of [[-.34, .52, 0xffffff], [.28, .6, 0xffa8d0], [.85, .18, 0xffffff], [-.9, .05, 0xffa8d0], [.1, -.55, 0xffe04a]] as const) {
    const y = .955 - .05 * (x * x + z * z);
    for (let i = 0; i < 5; i++) m.ball(paint, x + .045 * cos(i * .4 * PI), y + .02, z + .045 * sin(i * .4 * PI), .03, .018, .03);
    m.ball(gold, x, y + .035, z, .024, .02, .024);
  }
  return m.finish();
}
function rod() {
  const m = model(1, true);
  m.limb(u => u % .22 < .05 ? deep : gold, [[0, -1.3, 0], [0, -.4, 0], [0, .44, 0]], [.018, .036, .052], { cols: 9, rows: 30 });
  for (const y of [-1.02, -.7, -.36]) m.ball(deep, .055, y, 0, .034, .026, .026);
  // Two fins for a guard.
  for (const side of [-1, 1]) m.plate(gold, [[0, .36], [.2, .4], [.42, .58], [.36, .42], [.3, .36], [.2, .28], [0, .27]].map(([x, y]) => [side * x!, y!]), .09);
  m.ball(ruby, 0, .37, .06, .06, .06, .05);
  m.limb(u => u % .25 < .06 ? gold : cream, [[0, .44, 0], [0, .64, 0], [0, .86, 0]], [.062, .055, .066], { cols: 10, rows: 24 });
  // The reel, with its crank.
  m.tube(deep, 0, .56, .12, .15, .05, .15, 0, 0, PI / 2);
  m.tube(gold, 0, .56, .16, .13, .05, .13, 0, 0, PI / 2);
  m.ball(ruby, 0, .56, .19, .05, .05, .03);
  m.limb(deep, [[0, .56, .2], [.11, .62, .21]], [.018], { cols: 6 });
  m.ball(cream, .12, .625, .23, .034, .034, .04);
  // And a stone for a pommel that no jeweller has seen the like of.
  m.tube(gold, 0, .89, 0, .085, .05, .085);
  m.ball(gem, 0, .98, 0, .092, .1, .092);
  m.ball(0xffffff, -.035, 1.02, .06, .022, .022, .02);
  return m.finish();
}
function glint() {
  const m = model(1, true);
  for (let i = 0; i < 4; i++) for (const [size, turn] of [[1, 0], [.5, PI / 4]] as const) { const a = i * PI / 2 + turn; m.cone(0xffffff, .5 * size * -sin(a), .5 * size * cos(a), 0, .09 * size, size, .02, a); }
  return m.finish();
}

const PARTS = { rock, rod, glint }, kept = new Map<string, T.BufferGeometry>();
type Part = keyof typeof PARTS;
export function hewn(name: Part) {
  let geometry = kept.get(name);
  if (!geometry) {
    const mesh = PARTS[name]();
    mesh.material.dispose();
    kept.set(name, geometry = mesh.geometry);
  }
  return new T.Mesh(geometry, matte(true));
}
// Made once and shared, one to a picture ahead of time (haulchick.ts). Answers whether there was something to make.
export function hew() {
  const next = (Object.keys(PARTS) as Part[]).find(name => !kept.has(name));
  if (next) hewn(next).material.dispose();
  return !!next;
}
export const quarried = () => Object.keys(PARTS).every(name => kept.has(name));

const smooth = (f: number) => { const k = max(0, min(1, f)); return k * k * (3 - 2 * k); };
// How long whoever tugs takes to leap over to it, or back, in seconds.
export const LEAP = .36;

// `pillar`: the light from above that falls on it.
export function quarry(scene: T.Scene, pillar: () => T.Mesh<T.BufferGeometry, T.ShaderMaterial>) {
  let guest: ReturnType<typeof surface> | undefined;
  function surface() {
    const mass = hewn('rock'), prize = hewn('rod'), star = hewn('glint'), shaft = pillar(), light = glory();
    prize.material.emissive.set(0x5a3a00);
    star.material.emissive.set(0xffffff);
    shaft.frustumCulled = light.frustumCulled = false;
    scene.add(mass, prize, star, shaft, light);
    return { mass, prize, star, shaft, light };
  }
  return {
    get here() { return !!guest; },
    // Whether the rod is out of it.
    out: false,
    leave() {
      if (!guest) return;
      // The parts are shared, the light is not.
      for (const mesh of Object.values(guest)) { mesh.removeFromParent(); mesh.material.dispose(); }
      guest.shaft.geometry.dispose();
      guest.light.geometry.dispose();
      guest = undefined;
    },
    // `since`: how long it has been there, and `gone` how long ago it began to go down again, less than 0 before that. Answers how far up it is.
    rise(at: T.Vector3, size: number, { since, gone, t, still }: { since: number; gone: number; t: number; still: boolean }) {
      guest ??= surface();
      const up = still ? Number(gone < .8) : smooth(since / RISES) * (1 - smooth(gone / 1.5)), rough = still ? 0 : 4 * up * (1 - up);
      guest.mass.position.set(at.x + .03 * size * rough * sin(t * 61), -2.3 * size * (1 - up), at.z);
      guest.mass.rotation.z = .02 * rough * sin(t * 47);
      guest.mass.scale.setScalar(size);
      return up;
    },
    // `pull`: how hard it is being tugged at, from 0 to 1. `free`: for how long it has been out, less than 0 before that, and `hand` where it is
    // held then, if anybody holds it. Answers where its handle is, or was.
    show(size: number, { pull, free, lasts, hand, up, t, still, night }: { pull: number; free: number; lasts: number; hand: T.Vector3 | null; up: number; t: number; still: boolean; night: number }) {
      const { mass, prize, star, shaft, light } = guest!, foot = mass.position.clone(), out = this.out = free >= 0, sway = still ? 0 : 1;
      foot.y += (TOP - .02) * size;
      const handle = foot.clone(); handle.y += .7 * size;
      prize.visible = !out || free < lasts;
      prize.scale.setScalar(size);
      if (!out) {
        // It gives a little and slips back, and hums for a moment after that.
        prize.position.copy(foot); prize.position.y += .1 * size * pull;
        prize.rotation.set(sway * .05 * pull * sin(t * 53), .35, -.1 + sway * pull * .07 * sin(t * 43));
      } else {
        // Out, over once, and up.
        const f = still ? 1 : smooth(free / .4), to = hand ?? foot.clone().setY(foot.y + 1.2 * size);
        prize.position.lerpVectors(foot, to, f);
        prize.position.y += 2.2 * size * f * (1 - f);
        prize.rotation.set(0, .35 * (1 - f), -.1 + (PI + .3) * f + (1 - f) * f * 8);
        // Whoever holds it has it by the handle.
        prize.position.add(new T.Vector3(0, -.62 * size * f, 0).applyEuler(prize.rotation));
      }
      prize.updateMatrixWorld();
      const shine = out ? smooth(min(free / .3, (lasts - free) / .5)) : 0;
      prize.localToWorld(star.position.set(0, out ? -1.2 : .98, .1));
      star.visible = prize.visible;
      star.rotation.z = still ? 0 : t * .9;
      star.scale.setScalar(size * (.1 + .3 * shine + (still ? .1 : .22 * max(0, sin(t * 2.3)) ** 6)));
      // Behind whoever stands in it.
      shaft.position.set(foot.x, foot.y - .1 * size, foot.z - .5 * size);
      shaft.scale.set(.5 * size * (1 + .5 * shine), 1, .5 * size * (1 + .5 * shine));
      shaft.material.uniforms.t!.value = still ? 0 : t;
      shaft.material.uniforms.fade!.value = up * (out ? .42 * shine : .42);
      light.visible = shine > 0 || !out;
      light.position.copy(out ? prize.position : handle);
      light.scale.setScalar(size * (out ? 2.2 + 1.6 * shine : 1.5));
      light.material.uniforms.t!.value = still ? 0 : 5 * t;
      light.material.uniforms.light!.value = out ? .95 * shine : up * (.3 + .25 * night + sway * .06 * sin(t * 2.1));
      return handle;
    },
  };
}
