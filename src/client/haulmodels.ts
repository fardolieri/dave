// Tiny painted wooden models. Bake each one into a single draw, including all its fittings.
import * as T from 'three';
import { SPECIES } from '../core/haul';

const ink = 0x14283d, cream = 0xfff1ca, brass = 0xffb42e, red = 0xed493b, teak = 0xb86737;
const pi = Math.PI;
export function model(detail = 1) {
  const pos: number[] = [], rgb: number[] = [];
  function part(geo: T.BufferGeometry, color: number, x: number, y: number, z: number, w: number, h: number, d: number, roll = 0, yaw = 0, pitch = 0) {
    geo.scale(w, h, d).rotateX(pitch).rotateZ(roll).rotateY(yaw).translate(x, y, z);
    const p = geo.getAttribute('position'), c = new T.Color(color);
    for (let i = 0; i < (geo.index?.count ?? p.count); i++) {
      const j = geo.index?.getX(i) ?? i;
      pos.push(p.getX(j), p.getY(j), p.getZ(j));
      rgb.push(c.r, c.g, c.b);
    }
    geo.dispose();
  }
  type Args = [color: number, x: number, y: number, z: number, w: number, h: number, d: number, roll?: number, yaw?: number, pitch?: number];
  const box = (...a: Args) => part(new T.BoxGeometry(), ...a);
  const ball = (...a: Args) => part(new T.IcosahedronGeometry(1, detail), ...a);
  const cone = (...a: Args) => part(new T.ConeGeometry(1, 1, 8), ...a);
  const tube = (...a: Args) => part(new T.CylinderGeometry(1, 1, 1, 12), ...a);
  function finish() {
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    geometry.setAttribute('color', new T.Float32BufferAttribute(rgb, 3));
    geometry.computeVertexNormals();
    return new T.Mesh(geometry, new T.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
  }
  return { box, ball, cone, tube, finish };
}

export function duckBoat(color: number) {
  const yellow = 0xffdc27, orange = 0xff650c;
  const body = model(2), shades = model(), chicks = model();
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

export function boat(color: number, hull: number, net: number) {
  const { box, ball, cone, tube, finish } = model();
  // Bow to starboard on screen. Broad rubbing strake, tapered keel, planked deck.
  for (const [y, radius, height, paint] of [
    [0.02, 0.88, 0.46, ink], [0.25, 0.98, 0.34, color], [0.4, 1, 0.08, cream],
    [0.48, 1.02, 0.1, teak], [0.535, 0.94, 0.04, 0xe7a962],
  ] as const) tube(paint, 0, y, 0, 1.68 * radius, height, 0.8 * radius);
  for (let i = -4; i <= 4; i++) box(teak, i * 0.31, 0.557, 0, 0.015, 0.008, 1.41 - i * i * 0.036);
  for (const side of [-1, 1]) {
    for (const i of [-1, 0, 1]) {
      const x = i * 0.99, z = (0.82 - Math.abs(i) * 0.15) * side;
      ball(ink, x, 0.28, z, 0.165, 0.17, 0.088);
      ball(0x637386, x, 0.28, z * 1.09, 0.084, 0.084, 0.05);
    }
    if (!hull) box(teak, -0.55, 0.625, side * 0.54, 2.26, 0.07, 0.09, -0.18, side * 0.24);
  }
  box(teak, -0.65, 0.62, 0, 0.41, 0.14, 1.25);
  box(ink, -1.54, 0.5, 0, 0.38, 0.46, 0.37);
  box(red, -1.54, 0.76, 0, 0.41, 0.13, 0.4);
  const roof = hull ? 1.38 + hull * 0.1 : 0.55;
  if (hull) {
    box(cream, -0.56, (roof + 0.55) / 2, 0, 1.16, roof - 0.55, 0.97);
    for (const i of [-1, 1]) {
      for (let j = 0; j < 3; j++) box(0x1b5267, -0.92 + j * 0.36, roof - 0.27, i * 0.49, 0.28, 0.38, 0.03);
      box(0xffcd58, 0.03, roof - 0.27, i * 0.21, 0.08, 0.36, 0.34);
    }
    box(color, -0.56, roof, 0, 1.38, 0.15, 1.19);
    tube(red, -1, roof + 0.26, 0, 0.14, 0.42, 0.14);
    tube(ink, -1, roof + 0.46, 0, 0.17, 0.13, 0.17);
    if (hull >= 2) {
      box(brass, -1.24, 1.22, -0.44, 0.09, 1.6, 0.09, 0.42);
      box(brass, -1.8, 1.94, -0.44, 0.93, 0.09, 0.1);
      box(ink, -2.17, 1.56, -0.44, 0.025, 0.76, 0.025);
      ball(ink, -2.17, 1.15, -0.44, 0.12, 0.12, 0.12);
    }
    if (hull >= 3) {
      box(cream, -0.45, roof + 0.3, 0, 0.54, 0.44, 0.64);
      box(ink, -0.45, roof + 0.36, 0, 0.58, 0.19, 0.67);
      if (hull === 4) ball(brass, -0.48, roof + 0.54, 0, 0.38, 0.25, 0.38);
    }
  }
  const mast = hull ? -0.21 : -0.94;
  tube(ink, mast, roof + 0.74, -0.21, 0.031, 1.51, 0.031);
  cone(color, mast - 0.36, roof + 1.23, -0.21, 0.22, 0.72, 0.053, pi / 2);
  ball(brass, mast, roof + 1.51, -0.21, 0.075, 0.075, 0.075);
  // A bundled up skipper and the net crew.
  function sailor(x: number, y: number, z: number, size: number, cap: number) {
    ball(ink, x, y, z, 0.32 * size, 0.47 * size, 0.3 * size);
    ball(cream, x + 0.1 * size, y - 0.06 * size, z + 0.11 * size, 0.23 * size, 0.34 * size, 0.21 * size);
    ball(brass, x + 0.24 * size, y + 0.12 * size, z + 0.23 * size, 0.115 * size, 0.07 * size, 0.11 * size);
    for (const i of [-1, 1]) ball(ink, x + (0.17 + i * 0.094) * size, y + 0.21 * size, z + (0.19 - i * 0.09) * size, 0.04 * size, 0.05 * size, 0.04 * size);
    tube(cap, x, y + 0.36 * size, z, 0.34 * size, 0.083 * size, 0.34 * size);
    ball(cap, x, y + 0.39 * size, z, 0.26 * size, 0.18 * size, 0.26 * size);
  }
  sailor(0.54, 0.97, 0, 1, brass);
  if (net) sailor(-0.65, roof + 0.29, 0.25, 0.62, red);
  if (net > 2) sailor(1.13, 0.78, -0.19, 0.56, color);
  box(ink, 1.36, 1.47, 0.22, 0.044, 1.94, 0.044, -0.78);
  ball(brass, 0.87, 0.96, 0.25, 0.11, 0.11, 0.09);
  return finish();
}

export function specimen(id: number, gold = false) {
  const [, shape, tint] = SPECIES[id]!;
  const c = gold ? 0xffbe24 : tint;
  const { ball, box, cone, tube, finish } = model();
  if (shape === 'crab') {
    ball(c, 0, .08, 0, .89, .52, .66);
    ball(cream, 0, -.13, 0, .84, .33, .61);
    for (const side of [-1, 1]) {
      for (let i = 0; i < 4; i++) {
        const x = side * (.64 + i * .12);
        ball(c, x, -.24, i * .24 - .51, .1, .48, .1, .94 * side);
        cone(c, x + .47 * side, -.59, i * .24 - .51, .12, .62, .1, (pi + .53) * side);
      }
      ball(c, side * .93, .12, .54, .12, .5, .15, -.91 * side);
      for (const jaw of [-1, 1]) ball(c, side * 1.21 + jaw * .16, .55, .58, .168, .38, .23, -jaw * .44);
      tube(c, .32 * side, .54, .39, .061, .31, .06);
      ball(cream, .32 * side, .72, .39, .18, .19, .18);
      ball(ink, .32 * side, .72, .51, .13, .14, .1);
      ball(0xffffff, .32 * side + .04, .77, .59, .043, .048, .038);
    }
  } else if (shape === 'phoenix' || shape === 'crown' || shape === 'dragon') {
    const ice = shape === 'crown', bird = shape === 'phoenix';
    const trim = ice ? 0xefffff : gold ? cream : id === 34 ? 0x65fff8 : 0xffc448;
    // A curling spine, swept fins and a fan of flight feathers.
    for (let i = 0; i < 13; i++) {
      const t = i / 12, r = .36 - .28 * t;
      const x = .34 - t * 1.55, y = .18 - .52 * Math.sin(t * 3.9);
      ball(c, x, y, 0, r, r, r);
      if (i % 2 === 0) cone(trim, x, y + r, 0, r * .42, r * 1.42, r * .35, .43);
    }
    for (const side of [-1, 1]) {
      for (let i = 0; i < 6; i++) {
        const f = i / 5;
        ball(i % 2 ? trim : c, -.15 - f * .46, .38 - f * .57, side * (.62 + f * .23),
          .21, bird ? 1.14 - f * .53 : .77 - f * .34, .11, .55 + f * .92, .23 * side, side * .78);
      }
      cone(trim, .45, .87, side * .18, .094, .61, .095, .49, 0, side * .26);
      ball(cream, .78, .52, .265 * side, .129, .141, .079);
      ball(ink, .82, .53, .315 * side, .075, .091, .043);
      ball(0xffffff, .84, .56, .35 * side, .023, .026, .02);
      ball(trim, -1.23, .56 + side * .15, .12 * side, .33, .093, .14, -side * .66);
    }
    ball(c, .64, .48, 0, .42, .37, .334);
    if (bird) cone(trim, 1.08, .42, 0, .16, .43, .14, -1.79);
    else ball(trim, .95, .34, 0, .31, .135, .245);
    if (ice) for (let i = -2; i <= 2; i++) cone(trim, .68 + .106 * i, .97, 0, .083, .66 - .14 * Math.abs(i), .1, -i * .22);
    else if (!bird) for (const side of [-1, 1]) for (let i = 0; i < 9; i++) {
      ball(trim, 1.12 + .27 * Math.sin(i * .49), .33 - i * .082, side * (.19 + .038 * i), .035, .066, .035);
    }
  } else if (shape === 'chest') {
    box(teak, 0, 0, 0, 1.65, 0.97, 1);
    tube(teak, 0, 0.46, 0, 0.51, 1.61, 0.51, pi / 2);
    for (const x of [-0.63, 0.63]) {
      box(c, x, 0, 0, 0.16, 1, 1.04);
      tube(c, x, 0.46, 0, 0.54, 0.16, 0.54, pi / 2);
    }
    box(brass, 0, 0.37, 0, 1.71, 0.14, 1.09);
    box(c, 0, 0.25, 0.55, 0.3, 0.36, 0.08);
  } else if (shape === 'ship') {
    tube(ink, 0, -0.36, 0, 1.38, 0.39, 0.44);
    box(cream, -0.1, -0.06, 0, 1.91, 0.31, 0.67);
    box(c, -0.19, 0.16, 0, 1.63, 0.17, 0.6);
    for (let j = 0; j < 3; j++) {
      tube(c, j * 0.48 - 0.72, 0.45, 0, 0.13, 0.46, 0.13);
      tube(ink, j * 0.48 - 0.72, 0.67, 0, 0.135, 0.12, 0.135);
    }
    for (let j = 0; j < 8; j++) for (const side of [-1, 1]) box(ink, j * 0.23 - 0.91, -0.03, side * 0.34, 0.14, 0.14, 0.03);
  } else if (shape === 'bottle') {
    ball(c, 0, -0.21, 0, 0.64, 0.66, 0.64);
    tube(c, 0, 0.56, 0, 0.24, 0.66, 0.24);
    tube(teak, 0, 0.95, 0, 0.18, 0.26, 0.18);
    tube(brass, 0, 0.78, 0, 0.28, 0.11, 0.28);
    ball(cream, 0, -0.15, 0, 0.39, 0.27, 0.68);
  } else {
    let eyeX = 0.57, eyeZ = 0.34, eyeY = 0.09;
    if (shape === 'angler') {
      ball(c, -.12, .03, 0, .93, .72, .66);
      ball(ink, .59, -.19, 0, .39, .36, .51, -.18);
      for (let i = 0; i < 9; i++) {
        const a = i * .235;
        ball(c, .11 + i * .116, .62 + .61 * Math.sin(a * 1.52), 0, .105, .078, .064, .86 * Math.cos(a * 1.52));
        for (const side of [-1, 1]) cone(cream, .95 - .024 * (i - 4) ** 2, -.19 + side * .21, (i - 4) * .096, .052, .21, .051, side > 0 ? pi : 0);
      }
      ball(0x90fff5, 1.1, .61, 0, .205, .205, .205);
      for (const sign of [-1, 1]) ball(c, -1.08, .24 * sign, 0, .19, .44, .12, -.46 * sign);
      eyeX = .42; eyeY = .23; eyeZ = .42;
    } else if (shape === 'squid') {
      ball(c, 0, 0.42, 0, 0.65, 0.78, 0.65);
      for (let i = 0; i < 8; i++) {
        const a = i * pi / 4;
        ball(c, Math.sin(a) * 0.54, -0.47, Math.cos(a) * 0.54, 0.15, 0.74, 0.15, 0, a, -0.5);
      }
      eyeX = 0.47; eyeY = 0.29; eyeZ = 0.37;
    } else if (shape === 'turtle') {
      ball(c, 0, 0.07, 0, 0.86, 0.52, 0.8);
      ball(cream, 0, -0.16, 0, 0.92, 0.21, 0.85);
      ball(c, 0.92, 0.02, 0, 0.36, 0.32, 0.31);
      for (const x of [-1, 1]) for (const z of [-1, 1]) ball(c, 0.51 * x, -0.27, z * 0.78, 0.24, 0.14, 0.52, 0, x * z * 0.4);
      if (id === 27) {
        ball(0xc3ce51, 0, 0.52, 0, 0.56, 0.1, 0.5);
        for (const [x, z, h] of [[-0.18, 0.1, 0.49], [0.14, -0.18, 0.71], [0.24, 0.21, 0.32]] as const) {
          tube(teak, x, 0.68, z, 0.042, 0.19, 0.042);
          cone(0x267558, x, 0.67 + h / 2, z, 0.18, h, 0.18);
          cone(0x5ca548, x, 0.8 + h / 2, z, 0.14, h, 0.14);
        }
      } else {
        for (let j = 0; j < 6; j++) tube(brass, 0.44 * Math.sin(j * pi / 3), 0.46, 0.42 * Math.cos(j * pi / 3), 0.18, 0.12, 0.18);
      }
      eyeX = 1.03; eyeZ = 0.25;
    } else if (shape === 'puff') {
      ball(c, 0, 0, 0, 0.85, 0.83, 0.83);
      for (let j = 0; j < 11; j++) {
        const a = j * pi * 2 / 11;
        cone(cream, -0.86 * Math.sin(a), 0.86 * Math.cos(a), 0, 0.145, 0.32, 0.145, a);
      }
      eyeZ = 0.55;
    } else {
      const ray = shape === 'ray', whale = shape === 'whale';
      const h = ray ? 0.22 : whale ? 0.68 : 0.51;
      ball(c, 0, 0, 0, 1.01, h, 0.47);
      ball(cream, 0.13, -h * 0.36, 0, 0.84, h * 0.69, 0.45);
      for (const side of [-1, 1]) {
        ball(c, -1.02, side * 0.17, 0, 0.39, 0.15, 0.11, -side * 0.72);
        ball(c, -0.15, -0.06, side * 0.48, 0.34, 0.095, ray ? 1.13 : 0.39, 0, -side * 0.5, -side * 0.24);
      }
      if (!ray) cone(c, -0.16, h, 0, 0.29, shape === 'shark' ? 0.81 : 0.46, 0.09, 0.42);
      if (shape === 'stripe') for (let j = -1; j <= 1; j++) ball(cream, j * 0.39 - 0.13, 0, 0, 0.11, h * 1.02, 0.49 - 0.07 * Math.abs(j), 0.14);
      if (id === 13) cone(cream, 1.22, 0.35, 0, 0.11, 1.2, 0.11, -1.26);
      if (whale || ray || shape === 'shark') {
        for (let j = 0; j < 7; j++) {
          const x = j * 0.14 - 0.61;
          const y = h * (0.76 + 0.12 * Math.sin(j)) * Math.sqrt(1 - x * x);
          ball(id === 29 ? brass : cream, x, y, 0, 0.042, 0.042, 0.33);
        }
      }
      if (ray) eyeY = 0.14;
    }
    for (const side of [-1, 1]) {
      ball(cream, eyeX, eyeY, side * eyeZ, 0.145, 0.148, 0.14);
      ball(ink, eyeX + 0.04, eyeY, side * (eyeZ + 0.04), 0.12, 0.12, 0.12);
      ball(0xffffff, eyeX + 0.08, eyeY + 0.045, side * (eyeZ + 0.133), 0.034, 0.034, 0.034);
    }
  }
  return finish();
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
  const m = model();
  const blue = 0x244083, rim = 0x49ffef, belly = 0xc3ebff;
  m.ball(blue, .7, 0, 0, 3.6, 1.48, 1.31);
  m.ball(belly, .96, -.47, 0, 3.31, 1.13, 1.27);
  m.ball(blue, 2.08, .14, 0, 2.26, 1.12, 1.25);
  for (let i = 0; i < 10; i++) {
    const r = 1.23 - .099 * i;
    m.ball(blue, -1.3 - i * .42, .16, 0, r * 1.45, r, r * .93);
  }
  for (const side of [-1, 1]) {
    m.ball(blue, -5.53, .16, side * 1.06, .69, .18, 1.74, 0, -side * .52);
    m.ball(rim, -5.8, .14, side * 1.23, .42, .165, 1.53, 0, -side * .61);
    m.ball(0x1465a4, -.26, -.44, side * 2.02, .78, .23, 2.39, .17, -side * .89, side * .14);
    m.ball(rim, -.69, -.48, side * 2.12, .48, .18, 2.18, .17, -side * .94, side * .14);
    m.ball(ink, 2.39, .09, side * 1.21, .24, .24, .13);
    m.ball(brass, 2.39, .09, side * 1.29, .156, .156, .089);
    m.ball(ink, 2.42, .1, side * 1.34, .095, .1, .06);
    m.ball(0xffffff, 2.47, .16, side * 1.39, .048, .052, .022);
    for (let i = 0; i < 21; i++) {
      const t = i / 20, x = 1.94 - t * 6.7;
      const z = x > -1 ? 1.31 - .064 * (x - .7) ** 2 : 1.17 - (-1 - x) * .224;
      const r = i % 4 === 0 ? .127 : .067;
      m.ball(i % 4 ? rim : 0xffe78e, x, .36 + .14 * Math.cos(i * .49), z * side, r, r, r);
    }
    for (let i = 0; i < 5; i++) m.ball(0x709dcc, 1.61 + i * .34, -.93, side * (.99 - i * .07), .045, .48, .053, -.47);
  }
  for (let i = 0; i < 8; i++) {
    const x = .76 - i * .52, r = 1.49 - i * i * .015;
    m.cone(i % 2 ? 0x4089cf : rim, x, r, 0, .39, .59 + .4 * Math.sin(i * .52), .18, .62);
  }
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
