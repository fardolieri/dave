// The crew are penguins. Each is drawn from its feet up, looking along +x, so a boat can turn it to the camera.
// The skipper's flippers are meshes of their own and can wave. A deckhand is a single draw.
import * as T from 'three';
import { model } from './haulmodels';

const ink = 0x14283d, cream = 0xfff1ca, orange = 0xff8a1f, brass = 0xffb42e, gem = 0x57e6ff, ruby = 0xff3b4e;
const gold = 0xffbe24;
type Brush = ReturnType<typeof model>;

function figure({ ball, cone }: Brush, coat: number) {
  ball(coat, 0, .5, 0, .32, .47, .3);
  ball(cream, .1, .44, 0, .25, .35, .24);
  cone(coat, -.3, .2, 0, .09, .22, .12, 1.9);
  for (const side of [-1, 1]) {
    ball(cream, .19, .73, side * .12, .13, .12, .11);
    ball(0xffffff, .27, .77, side * .115, .07, .08, .07);
    ball(ink, .32, .775, side * .12, .036, .046, .04);
    ball(0xffffff, .348, .795, side * .105, .014, .016, .014);
    ball(0xff8fa8, .29, .66, side * .2, .045, .03, .045);
    ball(orange, .13, .035, side * .15, .18, .045, .1);
  }
  cone(orange, .37, .68, 0, .085, .2, .095, -Math.PI / 2);
}

// Beads around the neck, where the body is 0.31 wide and 0.29 deep.
function collar({ ball }: Brush, n: number, size: number, paint: (i: number) => number, y = .62) {
  for (let i = 0; i < n; i++) {
    const a = i * 2 * Math.PI / n;
    ball(paint(i), .33 * Math.cos(a), y + .012 * Math.sin(i * 5), .31 * Math.sin(a), size, size, size);
  }
}
function shades({ box }: Brush, frame: number, lens: number) {
  for (const side of [-1, 1]) {
    box(frame, .335, .775, side * .115, .03, .11, .17);
    box(lens, .352, .775, side * .115, .012, .075, .13);
  }
  box(frame, .34, .79, 0, .025, .03, .08);
}
function crown({ ball, cone, tube }: Brush) {
  tube(brass, 0, .915, 0, .2, .08, .19);
  ball(0xc2183a, 0, .97, 0, .17, .1, .16);
  for (let i = 0; i < 6; i++) {
    const a = i * Math.PI / 3;
    cone(brass, .17 * Math.cos(a), 1.01, .16 * Math.sin(a), .04, .13, .04);
    ball(i % 2 ? ruby : gem, .17 * Math.cos(a), 1.08, .16 * Math.sin(a), .024, .024, .024);
  }
  ball(gem, .2, .915, 0, .02, .035, .035);
}

// One name per look, in the order a skipper earns them (core/haul.ts, OUTFITS).
function dress(m: Brush, look: number, tint: number) {
  const { ball, box, cone, tube } = m;
  if (look === 1) {
    // A party hat that will not sit straight, and a bow tie.
    cone(0xff3d9a, .03, 1.12, 0, .17, .42, .17, -.18);
    tube(0xfff26b, 0, .915, 0, .19, .035, .19);
    ball(0xfff26b, .07, 1.34, 0, .06, .06, .06);
    for (const side of [-1, 1]) cone(ruby, .35, .585, side * .085, .06, .15, .07, 0, 0, -side * Math.PI / 2);
    ball(0xc81e3a, .365, .585, 0, .035, .04, .035);
  } else if (look === 2) {
    tube(0xffffff, 0, .955, 0, .3, .09, .29);
    tube(0x1d3557, 0, .89, 0, .25, .06, .24);
    ball(ink, .2, .865, 0, .17, .025, .2, -.2);
    ball(brass, .245, .9, 0, .03, .045, .045);
    tube(0x1d3557, 0, .6, 0, .325, .06, .305);
    for (const side of [-1, 1]) {
      ball(0x7a4526, .36, .612, side * .07, .045, .032, .08);
      ball(0x7a4526, .34, .632, side * .15, .03, .03, .03);
      ball(brass, 0, .7, side * .27, .09, .03, .07);
    }
    for (const y of [.5, .4]) ball(brass, .35, y, 0, .02, .025, .025);
  } else if (look === 3) {
    // A mohawk in every colour, shades and a medallion.
    const rainbow = [ruby, 0xff9a1f, 0xffe14a, 0x3ddc84, 0x35b8ff, 0xb46bff];
    rainbow.forEach((paint, i) => {
      const x = .17 - i * .075;
      cone(paint, x, .59 + .47 * Math.sqrt(1 - x * x / .1024), 0, .05, .24, .045, .15 - i * .12);
    });
    shades(m, 0xff2fa0, 0x1a1030);
    for (let i = -3; i <= 3; i++) {
      const a = i / 3;
      ball(brass, .3 + .055 * (1 - a * a), .6 - .13 * (1 - a * a), .2 * a, .028, .028, .028);
    }
    ball(brass, .37, .43, 0, .03, .07, .07);
    ball(gem, .395, .43, 0, .015, .03, .03);
  } else if (look === 4) {
    // A feather boa, a tiara and a heart worn on the belly.
    collar(m, 12, .085, i => i % 2 ? 0xffa3d7 : 0xff5fb2);
    for (const [x, y] of [[.25, .5], [.27, .4], [.24, .31]] as const) ball(0xff5fb2, x, y, .2, .07, .07, .07);
    for (let i = -2; i <= 2; i++) {
      const a = i * .44;
      cone(brass, .17 * Math.cos(a), .95 + .03 * (2 - Math.abs(i)), .16 * Math.sin(a), .03, .08 + .045 * (2 - Math.abs(i)), .03);
    }
    ball(gem, .17, 1.06, 0, .026, .026, .026);
    for (const side of [-1, 1]) {
      ball(0x2b1b3d, .34, .775, side * .115, .025, .1, .1);
      ball(0xffffff, .362, .81, side * .14, .008, .02, .02);
      ball(0xff3d7f, .352, .455, side * .037, .02, .045, .045);
    }
    box(0x2b1b3d, .345, .79, 0, .02, .02, .06);
    cone(0xff3d7f, .352, .4, 0, .02, .09, .078, 0, 0, Math.PI);
  } else if (look === 5 || look === 6) {
    // An ermine collar, white with black tips, and a crown. The legend needs no cape: the coat is gold.
    if (look === 5) ball(0x6b2fb3, -.1, .43, 0, .3, .44, .37);
    else shades(m, ink, 0x23395d);
    tube(0xffffff, 0, .59, 0, .345, .11, .325);
    for (let i = 0; i < 8; i++) {
      const a = (i + .5) * Math.PI / 4;
      ball(ink, .35 * Math.cos(a), .59 + .02 * (i % 2 ? 1 : -1), .33 * Math.sin(a), .02, .032, .02);
    }
    crown(m);
  } else {
    // The sou'wester everyone starts in, and a scarf in the boat's colour.
    tube(brass, -.02, .87, 0, .37, .05, .35);
    ball(brass, 0, .93, 0, .26, .17, .25);
    ball(brass, -.24, .82, 0, .2, .05, .26, -.35);
    tube(tint, 0, .615, 0, .325, .075, .305);
    box(tint, -.08, .47, .29, .1, .24, .05, .15);
  }
}

export function penguin(look: number, tint: number) {
  const coat = look === 6 ? gold : ink;
  const body = model();
  figure(body, coat);
  dress(body, look, tint);
  const group = new T.Group();
  const flippers = [-1, 1].map(side => {
    const wing = model();
    wing.ball(coat, 0, -.2, 0, .13, .25, .05);
    const mesh = wing.finish();
    mesh.position.set(0, .67, side * .3);
    return mesh;
  });
  group.add(body.finish(), ...flippers);
  return { group, flippers, look };
}
export type Penguin = ReturnType<typeof penguin>;

// A deckhand in a bobble hat.
export function deckhand(cap: number) {
  const m = model();
  figure(m, ink);
  m.ball(cap, 0, .9, 0, .25, .17, .24);
  m.tube(cap, 0, .86, 0, .3, .06, .28);
  m.ball(cream, 0, 1.08, 0, .07, .07, .07);
  for (const side of [-1, 1]) m.ball(ink, 0, .47, side * .31, .13, .25, .05, 0, 0, -side * .25);
  return m.finish();
}

type Stage = { x: number; y: number; z: number; size: number; turn: number };
// Lean back into the reel, leap and spin for a catch, then dance for as long as a big one is counted.
// `cheer` is the time since the catch in seconds.
// `rest`, from 0 to 1, is how far they have settled down with their cocoa.
export function pose(p: Penguin, at: Stage, t: number, reel: number, cheer: number, party: boolean, still: boolean, rest = 0) {
  const leap = still ? 1 : Math.min(1, cheer / .9);
  const dance = party && !still && leap === 1 && cheer < 3.5 ? 1 : 0;
  const air = leap < 1 ? Math.sin(Math.PI * leap) : 0;
  const beat = Math.sin(t * 9);
  const stretch = still ? 1 : 1 + .12 * air + .015 * Math.sin(t * 2.3) + dance * .05 * beat;
  p.group.position.set(at.x, at.y + at.size * (.55 * air + dance * .13 * Math.abs(beat) - .06 * rest), at.z);
  p.group.rotation.set(0, at.turn + (leap < 1 ? 2 * Math.PI * leap * leap * (3 - 2 * leap) : dance * .45 * Math.sin(t * 4.5)),
    .16 * reel + .09 * rest + (still ? 0 : .04 * Math.sin(t * 1.3)) + dance * .1 * beat);
  p.group.scale.set(at.size / Math.sqrt(stretch), at.size * stretch, at.size / Math.sqrt(stretch));
  p.flippers.forEach((flipper, i) => {
    const side = i ? 1 : -1;
    const up = leap < 1 ? 2.3 * air : dance * (1.5 + .8 * Math.sin(t * 9 + i * Math.PI));
    // Now and then a quick shake of both flippers, for no reason at all.
    const idle = still ? 0 : .1 * Math.sin(t * 2.3 + i) + (t % 7 < .7 ? .5 * Math.abs(Math.sin(t * 14)) : 0);
    // Both of them around the mug on a break.
    flipper.rotation.set(-side * (.28 + up + idle * (1 - reel)) * (1 - rest), side * .55 * rest,
      reel * (.9 + (i ? .35 * Math.sin(t * 11) : 0)) + rest * (1.2 + .3 * sip(t, still)));
  });
}

// A sip every few seconds, from 0 to 1 and back.
const sip = (t: number, still: boolean) => still ? 0 : Math.sin(Math.PI * Math.min(1, t % 6.5 / 1.6));

// A mug of cocoa with marshmallows, the steam off it and the warm light around whoever holds it.
export function cocoa() {
  const cup = model();
  cup.tube(ruby, 0, 0, 0, .115, .22, .115);
  cup.tube(0xffffff, 0, .03, 0, .118, .05, .118);
  cup.tube(0x5a2d16, 0, .111, 0, .095, .01, .095);
  for (const [x, z] of [[.03, .035], [-.03, -.03]] as const) cup.box(cream, x, .125, z, .055, .05, .055, 0, x * 20);
  const mug = cup.finish();
  const steam = [0, 1].map(() => {
    const puff = model();
    for (let i = 0; i < 3; i++) puff.ball(0xffffff, .035 * Math.sin(i * 2.6), .085 * i, .03 * Math.cos(i * 2.6), .05 - .008 * i, .06, .05 - .008 * i);
    const mesh = puff.finish();
    mesh.material.transparent = true;
    mesh.material.depthWrite = false;
    return mesh;
  });
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const g = canvas.getContext('2d')!, warm = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  warm.addColorStop(0, '#ffa23cff');
  warm.addColorStop(.45, '#ff7a1c78');
  warm.addColorStop(1, '#ff6a1000');
  g.fillStyle = warm;
  g.fillRect(0, 0, 64, 64);
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  const glow = new T.Sprite(new T.SpriteMaterial({ map, blending: T.AdditiveBlending, transparent: true, depthWrite: false }));
  const group = new T.Group();
  group.add(mug, ...steam, glow);
  // `night`, from 0 to 1: the light is there by day too, and carries further in the dark.
  function show(t: number, rest: number, night: number, still: boolean) {
    const up = sip(t, still);
    group.visible = rest > 0;
    mug.position.set(.46 - .03 * up, .5 + .13 * up, 0);
    mug.rotation.z = .55 * up;
    mug.scale.setScalar(rest);
    steam.forEach((puff, i) => {
      const f = still ? .35 + .3 * i : (t * .42 + i / 2) % 1;
      puff.position.set(.47 + (still ? 0 : .03 * Math.sin(t * 1.7 + i * 3) * f), .66 + .42 * f, 0);
      puff.scale.setScalar(rest * (.6 + .9 * f));
      puff.material.opacity = .55 * rest * (1 - up) * Math.sin(Math.PI * f);
    });
    glow.position.set(.2, .55, 0);
    glow.scale.setScalar(2.2 + .7 * night);
    glow.material.opacity = rest * (.45 + .4 * night) * (still ? 1 : 1 + .07 * Math.sin(t * 5.3) * Math.sin(t * 2.1));
  }
  return { group, show };
}
