// The shark with the toothache (core/haulshark.ts): its head, looking along +z at whoever watches, the lower jaw on the
// water. Each part is a single draw.
import * as T from 'three';
import { OPENS, RISES, TEETH, TUG } from '../core/haulshark';
import { glide, matte, model, type Brush, type Point } from './haulkit';
import { shape } from './haulpenguin';

const blue = 0x5b86ad, dusk = 0x3f6488, pale = 0xf2f7fa, gum = 0xff7f96, roof = 0xc22f4e, dark = 0x3a0a1a, cloth = 0xfffaf0, dot = 0xff4d6a, ink = 0x14263a;
const { cos, sin, PI, abs, max, min } = Math;

// The edge of the mouth at `a` round it, a quarter turn being the middle of the front. `k`: how far in from it.
const rim = (a: number, k = 1): [x: number, z: number] => [1.14 * k * cos(a) * (1 - .16 * max(0, sin(a)) ** 2), 1.08 * k * sin(a)];
// The head over the mouth: `u` from the edge to the crown. The nose stands out in front.
const lift = glide([0, 0], [.2, .3], [.5, .82], [.8, 1.13], [1, 1.18]), close = glide([0, 1], [.2, 1.04], [.5, .9], [.8, .5], [1, 0]);
const nose = glide([0, .02], [.16, .22], [.32, .32], [.55, .14], [.8, 0], [1, 0]);
function skull(u: number, a: number, out = 0): Point {
  const [x, z] = rim(a, max(0, close(u)) + out), front = max(0, sin(a));
  return [x * (1 - .3 * nose(u) * front ** 2), lift(u) + out * sin(u * PI / 2), z + nose(u) * front ** 3];
}
const facing = (u: number, a: number): Point => {
  const e = .01, p = new T.Vector3(...skull(u, a)), n = new T.Vector3(...skull(u + e, a)).sub(p).cross(new T.Vector3(...skull(u, a + e)).sub(p)).normalize();
  if (n.y < 0) n.negate();
  return [n.x, n.y, n.z];
};
// The gums along the front, which the teeth stand in.
const gums = ({ limb }: Brush, y: number) => limb(gum, Array.from({ length: 13 }, (_, i) => { const [x, z] = rim(-.12 + (PI + .24) * i / 12, .93); return [x, y, z] as const; }), [.09, .115, .12, .115, .09], { cols: 9, rows: 36 });

function upper() {
  const m = model(1, true), { ball, dome, limb, skin } = m;
  skin((u, v) => skull(u, 2 * PI * v), u => u < .2 ? pale : blue, 20, 44);
  skin((u, v) => { const [x, z] = rim(2 * PI * v, 1 - u); return [x, .34 * (1 - (1 - u) ** 2), z]; }, u => u > .55 ? dark : roof, 8, 32, undefined, undefined, true);
  gums(m, .02);
  for (const side of [-1, 1]) dome(ink, skull(.36, PI / 2 + side * .26), facing(.36, PI / 2 + side * .26), .05, .032, .02, side * .5);
  // The cloth for its tooth, tied on top of the head: red dots, and two ends like the ears of a hare.
  const loop = (a: number): Point => [1.2 * cos(a) * (.94 + .06 * abs(cos(a))), 1.2 * sin(a) - .02, -.3];
  limb(cloth, Array.from({ length: 15 }, (_, i) => loop(-.06 + (PI + .12) * i / 14)), [.17], { cols: 10, rows: 46, flat: .3 });
  for (let i = 0; i < 11; i++) { const a = PI * (i + .5) / 11, p = loop(a); dome(dot, [p[0] + .045 * cos(a), p[1] + .045 * sin(a), p[2] + (i % 2 ? .08 : -.05)], [cos(a), sin(a), .2], .05, .05, .012); }
  for (const side of [-1, 1]) {
    limb(cloth, [[0, 1.3, -.3], [side * .28, 1.72, -.3], [side * .6, 1.92, -.26], [side * .7, 1.66, -.24], [side * .28, 1.4, -.28]], [.07, .17, .2, .17, .06], { cols: 9, rows: 24, flat: .4 });
    for (const [x, y, z] of [[.36, 1.68, -.2], [.58, 1.82, -.14], [.56, 1.64, -.13]] as const) dome(dot, [side * x, y, z], [0, .2, 1], .045, .045, .014);
  }
  ball(cloth, 0, 1.33, -.24, .15, .14, .13);
  return m.finish();
}

function lower() {
  const m = model(1, true), { ball, limb, plate, skin } = m;
  skin((u, v) => {
    const c = cos(u * PI / 2) ** .7, [x, z] = rim(2 * PI * v, u > .999 ? 0 : c);
    return [x, -.82 * sin(u * PI / 2), z];
  }, (_, v) => sin(2 * PI * v) > -.35 ? pale : blue, 14, 40);
  skin((u, v) => { const [x, z] = rim(2 * PI * v, 1 - u); return [x, -.26 * (1 - (1 - u) ** 2), z]; }, u => u > .7 ? dark : roof, 8, 32, undefined, undefined, true);
  gums(m, -.02);
  // Its throat, which fills the gap between the jaws, and the cheeks beside it.
  ball(dark, 0, .1, -.72, .94, .7, .36);
  for (const side of [-1, 1]) ball(blue, side * .98, .05, -.55, .22, .4, .42);
  limb(0xff9db3, [[0, .02, -.5], [0, .1, .05], [0, .06, .46], [0, -.04, .7]], [.3, .46, .44, .22], { cols: 14, rows: 22, flat: .38 });
  limb(0xe8708c, [[0, .27, -.1], [0, .24, .3], [0, .13, .6]], [.03, .035, .012], { cols: 6, rows: 12 });
  // All that is seen of the rest: the back behind it, and a fin on either side.
  limb(blue, [[0, .5, -.95], [0, -.2, -1.35], [0, -1.6, -1.5]], [.75, .95, .8], { cols: 18, rows: 14 });
  for (const side of [-1, 1]) plate(dusk, [[0, .28], [.5, .3], [1.05, -.02], [1.15, -.24], [.62, -.2], [.1, -.24]].map(([x, y]) => [side * x!, y!]), .1,
    new T.Matrix4().makeRotationFromEuler(new T.Euler(-.5, side * -.35, side * .22)).setPosition(side * 1, -.42, -.1));
  return m.finish();
}

// They stand up from its head, so that they look over the nose with the mouth wide open.
const EYE = [.4, 1.2, .3] as const;
function eyes() {
  const m = model(1, true), [x, y, z] = EYE;
  for (const side of [-1, 1]) {
    m.ball(blue, side * x, y - .04, z - .06, .31, .34, .27);
    m.eye([side * x, y + .05, z + .16], [side * .1, .1, 1], .2);
    // It is afraid of the dentist.
    m.limb(ink, [[side * (x - .24), y + .46, z + .12], [side * x, y + .43, z + .16], [side * (x + .28), y + .25, z + .08]], [.035, .06, .035], { cols: 7, rows: 12 });
  }
  return m.finish();
}
function shut() {
  const m = model(1, true), [x, y, z] = EYE;
  for (const side of [-1, 1]) {
    m.ball(blue, side * x, y - .04, z - .06, .31, .34, .27);
    m.limb(ink, [[side * (x + .15), y + .17, z + .17], [side * (x - .13), y + .04, z + .24], [side * (x + .15), y - .09, z + .19]], [.04, .055, .04], { cols: 8, rows: 16 });
    // A tear.
    m.ball(0x8be6ff, side * (x + .27), y - .08, z + .12, .075, .13, .075);
  }
  return m.finish();
}
// A tooth with its root at y = 0, the tip up.
function tooth() {
  const m = model(1, true), wide = glide([0, .6], [.25, 1], [.6, .78], [.88, .34], [1, 0]);
  m.skin((u, v) => { const a = 2 * PI * v, r = max(0, wide(u)); return [.2 * r * cos(a), .5 * u - .06, .13 * r * sin(a)]; }, 0xfffdf2, 9, 14);
  return m.finish();
}
// What is worn after a bite: two strips of plaster across a skipper's belly, and smaller ones over both eyes, as a mug hides the belly.
function plaster() {
  const m = model(1, true);
  for (const [y, angle, size, girth] of [[.33, 0, 1, .34], [.86, .82, .55, .27], [.86, -.82, .55, .27]] as const) for (const turn of [-1, 1]) m.skin((u, v) => {
    const long = .4 * size * (v - .5), wide = .115 * size * (u - .5), lift = .011 + .003 * turn + .012 * Math.sqrt(max(0, sin(PI * u) * sin(PI * v)));
    return shape(y + (wide + turn * long) * Math.SQRT1_2, angle + (long - turn * wide) * Math.SQRT1_2 / girth, lift);
  }, (_, v) => abs(v - .5) < .16 ? 0xffe3cb : 0xf59a62, 5, 13);
  return m.finish();
}

const PARTS = { upper, lower, eyes, shut, tooth, plaster }, kept = new Map<string, T.BufferGeometry>();
type Part = keyof typeof PARTS;
export function piece(name: Part) {
  let geometry = kept.get(name);
  if (!geometry) {
    const mesh = PARTS[name]();
    mesh.material.dispose();
    kept.set(name, geometry = mesh.geometry);
  }
  return new T.Mesh(geometry, matte(true));
}
// Made once and shared, one to a picture ahead of time (haulchick.ts). Answers whether there was something to make.
export function sharpen() {
  const next = (Object.keys(PARTS) as Part[]).find(name => !kept.has(name));
  if (next) piece(next).material.dispose();
  return !!next;
}

// Where tooth `i` stands: the first four hang from the upper jaw, the others stand in the lower.
export const socket = (i: number): { x: number; z: number; turn: number } => {
  const a = PI / 2 + (1.5 - i % 4) * .56, [x, z] = rim(a, .93);
  return { x, z, turn: PI / 2 - a };
};

// How wide its mouth is `since` seconds into the visit, from 0 to 1.
const gape = (since: number) => { const f = max(0, min(1, (since - OPENS + .7) / .7)); return f * f * (3 - 2 * f); };
// How far out of the water: up in no time, and down again once `gone` seconds have passed since it had enough.
export const risen = (since: number, gone: number) => { const f = max(0, min(1, (since - RISES) / .8, 1 - (gone - .9) / .8)); return f * f * (3 - 2 * f); };

// `out`: a tooth that was pulled, how many seconds ago, and where whoever pulled it stands. `gone`: how many seconds ago it had enough, less than 0
// before that, and `snap` whether it has bitten.
type State = { since: number; out: { tooth: number; ago: number; to: T.Vector3 | null }[]; gone: number; snap: boolean; t: number; still: boolean };

export function dentist(scene: T.Scene) {
  let guest: ReturnType<typeof surface> | undefined;
  function surface() {
    const group = new T.Group(), top = new T.Group(), low = new T.Group(), open = piece('eyes'), hurt = piece('shut');
    // Both jaws turn about the corner of the mouth.
    for (const [jaw, names] of [[top, [piece('upper'), open, hurt]], [low, [piece('lower')]]] as const) {
      jaw.position.z = -1;
      for (const mesh of names) { mesh.position.z = 1; jaw.add(mesh); }
      group.add(jaw);
    }
    const teeth = Array.from({ length: TEETH }, (_, i) => {
      const mesh = piece('tooth');
      (i < TEETH / 2 ? top : low).add(mesh);
      return mesh;
    });
    scene.add(group);
    return { group, top, low, open, hurt, teeth };
  }
  return {
    get here() { return !!guest; },
    ready: () => Object.keys(PARTS).every(name => kept.has(name)),
    leave() {
      if (!guest) return;
      guest.group.removeFromParent();
      guest.group.traverse(o => { if (o instanceof T.Mesh) { o.geometry.dispose(); o.material.dispose(); } });
      guest = undefined;
    },
    // `at`: where its chin is. Answers where every tooth is, or was.
    draw({ since, out, gone, snap, t, still }: State, at: T.Vector3, size: number) {
      guest ??= surface();
      const { group, top, low, open, hurt, teeth } = guest, sway = still ? 0 : 1;
      // It flinches as each is pulled, as if it were about to snap: more each time.
      const flinch = still ? 0 : out.reduce((most, { ago }, i) => max(most, ago > TUG && gone < 0 ? (.2 + .05 * i) * Math.exp(-(ago - TUG) * 5) * abs(cos((ago - TUG) * 13)) : 0), 0);
      const tugged = out.some(({ ago }) => ago < TUG), bite = snap && gone >= 0, up = still ? Number(since > RISES && gone < (snap ? .9 : 2.2)) : risen(since, snap ? gone : gone - 1.3);
      const wide = bite ? max(0, 1 - gone / .07) : gape(still ? 9 : since) * (1 - flinch) * (gone >= 0 ? max(.25, 1 - gone / .5) : 1);
      const lunge = bite && !still ? sin(PI * min(1, gone / .5)) : 0;
      group.position.set(at.x + sway * (.05 * sin(t * .9) + (tugged ? .03 * sin(t * 47) : 0)) * size, at.y - 3.4 * size * (1 - up) + sway * .04 * size * sin(t * 1.7) + .25 * size * lunge, at.z + 1.1 * size * lunge);
      // Once it is done it nods, whoever was at it.
      group.rotation.set(-.1 + .3 * lunge + (gone >= 0 && !snap ? sway * .16 * sin(gone * 8) * max(0, 1 - gone / 2.4) : 0), sway * .07 * sin(t * .7), sway * (.03 * sin(t * 1.3) + (tugged ? .025 * sin(t * 39) : 0)));
      group.scale.setScalar(size);
      top.rotation.x = -.5 * wide;
      low.rotation.x = .16 * wide;
      hurt.visible = tugged || out.some(({ ago }) => ago < TUG + .5) || bite;
      open.visible = !hurt.visible;
      group.updateMatrixWorld();
      const spots: { tooth: number; at: T.Vector3; out: boolean }[] = [];
      teeth.forEach((mesh, i) => {
        const { x, z, turn } = socket(i), upper = i < TEETH / 2, mine = out.find(({ tooth }) => tooth === i), jaw = upper ? top : low, root = upper ? .02 : -.02;
        mesh.position.set(x, root, z + 1);
        mesh.rotation.set(upper ? PI : 0, upper ? -turn : turn, 0);
        mesh.scale.setScalar(1);
        mesh.visible = true;
        spots.push({ tooth: i, at: jaw.localToWorld(new T.Vector3(x, upper ? -.22 : .22, z + 1)), out: !!mine });
        if (!mine) return;
        const f = mine.ago / TUG, fly = (mine.ago - TUG) / .75;
        if (f < 1) {
          // It gives, bit by bit.
          mesh.position.y += (upper ? -1 : 1) * .16 * f * f;
          mesh.rotation.z = still ? 0 : .22 * sin(mine.ago * 34) * f;
          mesh.scale.set(1 - .12 * f, 1 + .22 * f, 1 - .12 * f);
        } else if (fly >= 1 || still || !mine.to || snap && gone >= 0) mesh.visible = false;
        else {
          // And off it goes, to whoever pulled it.
          const from = jaw.localToWorld(mesh.position.clone()), way = from.lerp(mine.to, fly);
          way.y += 1.6 * size * 4 * fly * (1 - fly) * .6;
          mesh.position.copy(jaw.worldToLocal(way));
          mesh.rotation.set(fly * 9, fly * 5, fly * 7);
          mesh.scale.setScalar(1.15 - .4 * fly);
        }
      });
      return spots;
    },
  };
}
