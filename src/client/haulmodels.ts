// Tiny painted wooden models. Bake each one into a single draw, including all its fittings.
import * as T from 'three';
import { SPECIES } from '../core/haul';

const ink = 0x14283d, cream = 0xfff1ca, brass = 0xffb42e, red = 0xed493b, teak = 0xb86737;
const pi = Math.PI;
export function model() {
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
  const ball = (...a: Args) => part(new T.IcosahedronGeometry(1, 1), ...a);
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
  if (shape === 'chest') {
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
    if (shape === 'squid') {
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
