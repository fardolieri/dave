// The gnome (core/haulgnome.ts) on his raft, looking along +z at whoever watches, his boots at y = 0. All he gets up to is the
// same gnome with other arms (`arms`, which go wherever he goes) and other things around him (`set`, which stay on the water).
// Nothing about him moves: he is a garden gnome.
import * as T from 'three';
import { glide, matte, model, put, type Brush, type Point } from './haulkit';

const coat = 0x3f78d8, skin = 0xffc79e, blush = 0xff8f7d, snow = 0xfffaf0, red = 0xe8283c, boot = 0x6b3f22, ink = 0x14263a, brass = 0xffc53d, wood = 0xc98a4b, pink = 0xff7fb4;
const { cos, sin, PI } = Math;

function gnome() {
  const m = model(1, true), { ball, dome, eye, limb } = m, wide = glide([0, .27], [.25, .285], [.6, .22], [.85, .15], [1, .1]);
  for (const side of [-1, 1]) ball(boot, side * .12, .06, .07, .11, .075, .17, 0, side * .25);
  m.skin((u, v) => { const a = 2 * PI * v, r = wide(u); return [r * cos(a), .07 + .5 * u, .9 * r * sin(a)]; }, u => u > .34 && u < .47 ? 0x3a2418 : coat, 14, 26);
  m.box(brass, 0, .275, .252, .1, .085, .03);
  m.box(0x3a2418, 0, .275, .262, .055, .045, .03);
  ball(skin, 0, .64, 0, .185, .175, .17);
  for (const side of [-1, 1]) {
    ball(skin, side * .19, .64, -.01, .045, .06, .035);
    eye([side * .078, .7, .148], [side * .25, .1, 1], .036, false);
    dome(blush, [side * .125, .635, .125], [side * .8, 0, 1], .045, .032, .014);
    limb(snow, [[side * .03, .752, .172], [side * .085, .768, .165], [side * .145, .738, .125]], [.012, .022, .01], { cols: 6 });
    // Half a moustache.
    limb(snow, [[0, .595, .185], [side * .09, .57, .185], [side * .19, .6, .14]], [.045, .05, .008], { cols: 8, rows: 12 });
  }
  limb(snow, [[0, .6, .1], [0, .5, .16], [0, .41, .21], [0, .325, .25]], [.15, .17, .115, .012], { cols: 14, rows: 18, flat: .55 });
  ball(blush, 0, .632, .2, .062, .056, .062);
  // A hat too big for him, with its tip hanging over.
  limb(red, [[0, .77, -.02], [0, .92, -.03], [.02, 1.08, -.05], [.12, 1.23, -.05], [.25, 1.2, -.02]], [.225, .19, .125, .065, .012], { cols: 16, rows: 24 });
  limb(0xb81b2f, Array.from({ length: 17 }, (_, i) => { const a = i * PI / 8; return [.208 * cos(a), .808 - .012 * sin(a), -.015 + .195 * sin(a)] as const; }), [.032], { cols: 7, rows: 32 });
  return m.finish();
}

// Both arms: from the shoulder over the elbow to a mitten.
const arms = ({ ball, limb }: Brush, left: [Point, Point], right: [Point, Point] = left.map(([x, y, z]) => [-x, y, z] as const) as [Point, Point]) => {
  for (const [side, [elbow, hand]] of [[-1, left], [1, right]] as const) {
    limb(coat, [[side * .15, .5, 0], elbow, hand], [.075, .062, .055], { cols: 9, rows: 14 });
    ball(snow, ...hand, .065, .065, .065);
  }
};
function raft({ limb }: Brush) {
  for (let i = 0; i < 5; i++) limb(i % 2 ? wood : 0xb87a3e, [[-.5 + .02 * (i % 3), -.06, -.32 + .16 * i], [.5 - .02 * (i % 2), -.06, -.32 + .16 * i]], [.082], { cols: 9, rows: 6 });
  for (const x of [-.32, .32]) limb(0xf2dfb4, [[x, .02, -.42], [x, .032, 0], [x, .02, .42]], [.022], { cols: 6, rows: 8 });
}
const HIPS: [Point, Point] = [[-.33, .4, .02], [-.235, .28, .1]];

// Each with what he wears and holds, and what is around him.
type Scene = { arms(m: Brush): void; set(m: Brush): void };
const SCENES: Scene[] = [
  { arms: m => arms(m, HIPS), set: raft },
  // Along his towel, like a film star.
  { arms(m) {
    arms(m, [[-.34, .42, .12], [-.15, .3, .3]], [[.36, .62, .02], [.21, .78, .07]]);
    for (const side of [-1, 1]) {
      m.dome(ink, [side * .082, .7, .185], [side * .2, .05, 1], .075, .058, .02);
      m.limb(0xff4fa0, [[side * .15, .71, .165], [side * .2, .71, .05]], [.012], { cols: 5 });
    }
    m.box(0xff4fa0, 0, .71, .195, .05, .02, .02);
  }, set(m) {
    raft(m);
    m.skin((u, v) => [-.6 + 1.08 * v, .045 + .012 * sin(v * 9), -.3 + .6 * u], (_, v) => Math.floor(v * 9) % 2 ? snow : 0x35c4c9, 2, 27, undefined, undefined, true);
    // Something with an umbrella in it.
    m.tube(0xffb02e, .5, .15, .3, .055, .17, .055);
    m.cone(0xff4fa0, .53, .3, .3, .12, .06, .12, -.3);
  } },
  { arms(m) {
    arms(m, [[-.33, .42, .14], [-.27, .4, .36]]);
    // The Gull Street Journal, open.
    for (const side of [-1, 1]) m.skin((u, v) => [side * (.015 + .29 * v), .25 + .34 * u, .4 - .1 * v], (u, v) => u > .8 ? ink : v > .15 && v < .85 && Math.floor(u * 22) % 2 ? 0xaeb4bd : 0xfdfbf2, 22, 6, undefined, undefined, true);
  }, set(m) {
    raft(m);
    m.skin((u, v) => { const a = 2 * PI * v, r = glide([0, .15], [.3, .12], [.75, .25], [1, .27])(u); return [r * cos(a), .02 + .27 * u, .04 + 1.1 * r * sin(a)]; }, snow, 10, 24);
    m.limb(0xe9eef2, Array.from({ length: 17 }, (_, i) => { const a = i * PI / 8; return [.235 * cos(a), .3, .04 + .265 * sin(a)] as const; }), [.045], { cols: 8, rows: 32 });
    m.box(snow, 0, .5, -.31, .46, .42, .16);
    m.box(0xe9eef2, 0, .725, -.31, .5, .04, .19);
    m.ball(brass, .17, .62, -.215, .035, .035, .03);
    // And what else one needs.
    m.tube(snow, .44, .13, .2, .085, .13, .085);
    m.tube(0xd9c9ab, .44, .2, .2, .03, .012, .03);
  } },
  { arms: m => arms(m, [[-.36, .56, .06], [-.42, .78, .05]]), set(m) {
    const ring = Array.from({ length: 21 }, (_, i) => { const a = i * PI / 10; return [.4 * cos(a), .08, .42 * sin(a)] as const; });
    m.limb(pink, ring, [.17], { cols: 14, rows: 44 });
    m.limb(pink, [[.1, .16, .5], [.13, .42, .66], [.12, .72, .6], [.12, .9, .66], [.12, .86, .8]], [.12, .08, .07, .1, .07], { cols: 11, rows: 26 });
    m.limb(ink, [[.12, .85, .84], [.12, .8, .92], [.12, .71, .91]], [.055, .045, .01], { cols: 8, rows: 10 });
    for (const side of [-1, 1]) m.eye([.12 + side * .085, .92, .69], [side, .1, .5], .026, false);
    for (const side of [-1, 1]) m.limb(0xff9cc6, [[side * .42, .2, .16], [side * .55, .3, -.12], [side * .5, .4, -.38]], [.1, .11, .01], { cols: 9, rows: 14, flat: .45 });
  } },
  { arms(m) {
    arms(m, [[-.36, .34, .08], [-.33, .2, .24]]);
    for (const side of [-1, 1]) m.ball(brass, side * .33, .245, .25, .03, .03, .03);
    // He has got further with it than most.
    m.limb(brass, Array.from({ length: 25 }, (_, i) => { const a = i * PI / 12; return [.27 * cos(a), 1.4, .27 * sin(a)] as const; }), [.02], { cols: 6, rows: 40 });
  }, set(m) {
    raft(m);
    m.skin((u, v) => { const a = 2 * PI * v, r = .42 * u; return [r * cos(a), .05, r * sin(a)]; }, (u, v) => (Math.floor(v * 12) + Math.floor(u * 3)) % 2 ? 0x8a4fd0 : 0xffb347, 6, 24, undefined, undefined, true);
  } },
  { arms: m => arms(m, [[-.34, .72, .04], [-.33, 1.04, .02]]), set: raft },
  // Nobody will ever know.
  { arms(m) {
    for (const side of [-1, 1]) {
      m.limb(0x1f3556, [[side * .16, .52, 0], [side * .34, .38, .02], [side * .46, .2, .04]], [.09, .1, .02], { cols: 9, rows: 14, flat: .4 });
      m.limb(ink, [[side * .06, .645, .22], [side * .19, .68, .06], [side * .12, .7, -.16]], [.008], { cols: 5, rows: 12 });
      m.ball(0xff9422, side * .15, .035, .17, .12, .03, .2, 0, side * .3);
    }
    m.dome(0xe9730f, [0, .6, .24], [0, -.3, 1], .075, .03, .13);
    m.dome(0xff9422, [0, .635, .24], [0, .1, 1], .105, .05, .17);
    m.skin((u, v) => { const a = PI * (-.12 + 1.24 * v) , r = .3 + .012 * sin(PI * u); return [r * cos(a + PI), .08 + .46 * u, .93 * r * sin(a + PI)]; }, 0x1f3556, 6, 20, undefined, undefined, true);
  }, set: raft },
  { arms(m) {
    arms(m, [[-.34, .66, .06], [-.33, 1.02, .1]]);
    m.limb(0xb9c4ce, [[-.72, 1.03, .1], [.72, 1.03, .1]], [.024], { cols: 7, rows: 4 });
    // Two puffers. They do not mind.
    for (const side of [-1, 1]) {
      m.ball(0xffd257, side * .72, 1.03, .1, .2, .2, .2);
      for (let i = 0; i < 14; i++) {
        const y = 1 - 2 * (i + .5) / 14, a = i * 2.4, r = Math.sqrt(1 - y * y), n = new T.Vector3(r * cos(a), y, r * sin(a)), e = new T.Euler().setFromQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), n), 'YXZ');
        m.skin((u, v) => { const b = 2 * PI * v, k = .03 * (1 - u); return [k * cos(b), .08 * u, k * sin(b)]; }, 0xff9f2e, 1, 6, put(side * .72 + .19 * n.x, 1.03 + .19 * n.y, .1 + .19 * n.z, e.x, e.y, e.z));
      }
      for (const eye of [-1, 1]) m.eye([side * .72 + eye * .075, 1.08, .275], [eye * .3, .1, 1], .04);
      m.ball(blush, side * .72, .985, .295, .035, .026, .02);
    }
  }, set: raft },
];

const kept = new Map<string, T.BufferGeometry>();
// Made once and shared (haulchick.ts): the gnome himself, and for each of ANTICS his arms and his things.
export function part(name: 'gnome' | `${'arms' | 'set'}${number}`) {
  let geometry = kept.get(name);
  if (!geometry) {
    let mesh;
    if (name === 'gnome') mesh = gnome();
    else {
      const m = model(1, true);
      SCENES[+name.slice(-1)]![name.startsWith('arms') ? 'arms' : 'set'](m);
      mesh = m.finish();
    }
    mesh.material.dispose();
    kept.set(name, geometry = mesh.geometry);
  }
  return new T.Mesh(geometry, matte(true));
}
const names = (antic: number) => ['gnome', `arms${antic}`, `set${antic}`] as const;
export const packed = (antic: number) => names(antic).every(name => kept.has(name));
// One to a picture ahead of time. Answers whether there was something to make.
export function pack(antic: number) {
  const next = names(antic).find(name => !kept.has(name));
  if (next) part(next).material.dispose();
  return !!next;
}

// How he is placed on his raft, for each of ANTICS: where, and how far turned round x, y and z.
const POSES = [
  [0, .03, 0, 0, 0, .03], [.52, .3, .02, -.12, 0, PI / 2 - .12], [0, .26, .04, 0, 0, 0], [0, 0, 0, 0, .12, 0],
  [0, .4, 0, 0, 0, 0], [0, 1.16, 0, 0, 0, PI + .05], [0, .03, 0, 0, 0, -.06], [0, .03, 0, 0, 0, 0],
] as const;
export function stowaway() {
  const group = new T.Group(), body = new T.Group();
  let worn = -1, held: ReturnType<typeof part>[] = [];
  group.add(body);
  return { group,
    // What he does belongs to him in the air as well, but what is around him stays behind.
    show(antic: number, flying: boolean) {
      if (worn !== antic) {
        for (const mesh of held) { mesh.removeFromParent(); mesh.material.dispose(); }
        held = names(antic).map(name => part(name));
        body.add(held[0]!, held[1]!);
        group.add(held[2]!);
        const [x, y, z, pitch, turn, roll] = POSES[antic]!;
        body.position.set(x, y, z);
        body.rotation.set(pitch, turn, roll);
        worn = antic;
      }
      held[2]!.visible = !flying;
    },
    get antic() { return group.visible ? worn : null; } };
}
