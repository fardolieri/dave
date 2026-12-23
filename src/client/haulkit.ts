// The brushes HAUL's models are made with. Every part of a model ends up in one mesh with its colours in the vertices,
// so a whole boat or fish is a single draw.
import * as T from 'three';

export type Point = readonly [x: number, y: number, z: number];
// One colour, or a colour by where on the surface: `u` along it and `v` around it, both from 0 to 1.
export type Paint = number | ((u: number, v: number) => number);
type Surface = (u: number, v: number) => Point;

// A value that glides through the keys given, as [where, how much].
export function glide(...keys: [at: number, value: number][]) {
  return (x: number) => {
    const last = keys.length - 1;
    if (x <= keys[0]![0]) return keys[0]![1];
    if (x >= keys[last]![0]) return keys[last]![1];
    const i = keys.findIndex(([at], n) => n < last && x < keys[n + 1]![0] && x >= at);
    const slope = (n: number) => n <= 0 || n >= last ? 0 : (keys[n + 1]![1] - keys[n - 1]![1]) / (keys[n + 1]![0] - keys[n - 1]![0]);
    const [a, b] = [keys[i]!, keys[i + 1]!], d = b[0] - a[0], f = (x - a[0]) / d;
    return (2 * f ** 3 - 3 * f ** 2 + 1) * a[1] + (f ** 3 - 2 * f ** 2 + f) * d * slope(i)
      + (3 * f ** 2 - 2 * f ** 3) * b[1] + (f ** 3 - f ** 2) * d * slope(i + 1);
  };
}

// Where a part goes: its place, its turn about x, y and z, and its size.
export function put(x: number, y: number, z: number, pitch = 0, yaw = 0, roll = 0, size: number | Point = 1) {
  const s = typeof size === 'number' ? new T.Vector3(size, size, size) : new T.Vector3(...size);
  return new T.Matrix4().compose(new T.Vector3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(pitch, yaw, roll, 'YXZ')), s);
}

// A corner that several faces share is kept once, if it has the same place, light and paint in all of them. In a smooth
// model that is one in five, and every frame works out only those.
function shared(geometry: T.BufferGeometry, parts: Record<string, number[]>) {
  const values = Object.values(parts).map(p => new Float32Array(p)), bits = values.map(v => new Int32Array(v.buffer));
  const count = values[0]!.length / 3, slots = 2 ** Math.ceil(Math.log2(2 * count + 2));
  const table = new Int32Array(slots).fill(-1), index = new Uint32Array(count);
  let kept = 0;
  for (let i = 0; i < count; i++) {
    let hash = 0;
    for (const b of bits) for (let k = 0; k < 3; k++) hash = Math.imul(hash ^ b[3 * i + k]!, 0x9e3779b1) ^ hash >>> 15;
    let slot = (hash ^ hash >>> 13) & slots - 1;
    const same = (n: number) => bits.every(b => b[3 * n] === b[3 * i] && b[3 * n + 1] === b[3 * i + 1] && b[3 * n + 2] === b[3 * i + 2]);
    while (table[slot]! >= 0 && !same(table[slot]!)) slot = slot + 1 & slots - 1;
    if (table[slot]! < 0) {
      for (const b of bits) b.copyWithin(3 * kept, 3 * i, 3 * i + 3);
      table[slot] = kept++;
    }
    index[i] = table[slot]!;
  }
  Object.keys(parts).forEach((name, n) => geometry.setAttribute(name, new T.BufferAttribute(values[n]!.slice(0, 3 * kept), 3)));
  geometry.setIndex(new T.BufferAttribute(index, 1));
}

export const matte = (smooth: boolean) => new T.MeshLambertMaterial({ vertexColors: true, flatShading: !smooth });

// `smooth` is for whatever lives: round, with the paint's edges drawn on the skin. Without it every facet shows, as on
// the islands. `detail` is for the balls of the faceted kind, a smooth one takes what its size needs.
export function model(detail = 1, smooth = false) {
  const pos: number[] = [], rgb: number[] = [], nor: number[] = [];
  function part(geo: T.BufferGeometry, color: number, x: number, y: number, z: number, w: number, h: number, d: number, roll = 0, yaw = 0, pitch = 0) {
    geo.scale(w, h, d).rotateX(pitch).rotateZ(roll).rotateY(yaw).translate(x, y, z);
    add(geo, color);
  }
  function add(geo: T.BufferGeometry, color: number) {
    const p = geo.getAttribute('position'), n = geo.getAttribute('normal'), c = new T.Color(color);
    for (let i = 0; i < (geo.index?.count ?? p.count); i++) {
      const j = geo.index?.getX(i) ?? i;
      pos.push(p.getX(j), p.getY(j), p.getZ(j));
      nor.push(n.getX(j), n.getY(j), n.getZ(j));
      rgb.push(c.r, c.g, c.b);
    }
    geo.dispose();
  }
  type Args = [color: number, x: number, y: number, z: number, w: number, h: number, d: number, roll?: number, yaw?: number, pitch?: number];
  // Few faces for what is small: the light still falls on it as on a ball.
  function sphere(r: number) {
    const geo = new T.IcosahedronGeometry(1, !smooth ? detail : r > .3 ? 3 : r > .13 ? 2 : r > .035 ? 1 : 0);
    if (smooth) geo.setAttribute('normal', geo.getAttribute('position').clone());
    return geo;
  }
  const box = (...a: Args) => part(new T.BoxGeometry(), ...a);
  const ball = (...a: Args) => part(sphere(Math.max(Math.abs(a[4]), Math.abs(a[5]), Math.abs(a[6]))), ...a);
  const cone = (...a: Args) => part(new T.ConeGeometry(1, 1, smooth ? 14 : 8), ...a);
  const tube = (...a: Args) => part(new T.CylinderGeometry(1, 1, 1, smooth ? 20 : 12), ...a);

  // A ball pressed flat onto a surface: `w` wide, `h` high and `d` deep, facing along `normal`. Eyes, cheeks, spots.
  function dome(color: number, [x, y, z]: Point, normal: Point, w: number, h: number, d: number, spin = 0) {
    const turn = new T.Quaternion().setFromRotationMatrix(new T.Matrix4().lookAt(new T.Vector3(...normal), new T.Vector3(), new T.Vector3(0, 1, 0)));
    add(sphere(Math.max(w, h)).applyMatrix4(new T.Matrix4().compose(new T.Vector3(x, y, z),
      turn.multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 0, 1), spin)), new T.Vector3(w, h, d))), color);
  }

  // An eye looking along `normal`: the white of it, a dark pupil and the light in it. Everything alive in HAUL has the
  // same. Without `white` it is all pupil, as a penguin's.
  function eye(at: Point, normal: Point, size: number, white = true) {
    const n = new T.Vector3(...normal).normalize(), side = new T.Vector3(0, 1, 0).cross(n).normalize(), up = n.clone().cross(side);
    const spot = (x: number, y: number, z: number): Point => {
      const p = new T.Vector3(...at).addScaledVector(side, x * size).addScaledVector(up, y * size).addScaledVector(n, z * size);
      return [p.x, p.y, p.z];
    };
    if (white) dome(0xfffaf0, at, normal, size * 1.3, size * 1.4, size * .5);
    const lift = white ? .3 : 0;
    dome(0x0e1a2c, spot(0, 0, lift), normal, size, size * (white ? 1.1 : 1.3), size * .42);
    dome(0xffffff, spot(-.26, .45, lift + .34), normal, size * .36, size * .4, size * .16);
    dome(0xffffff, spot(.34, -.42, lift + .32), normal, size * .17, size * .18, size * .14);
  }

  // Any surface, from a function. The light falls on it as on the smooth thing it stands for, however few faces it has,
  // and it finds out by itself which side is the outside: away from the middle of each ring. `both`: cloth and the like,
  // which can be seen from the inside too.
  function skin(at: Surface, paint: Paint, rows: number, cols: number, place?: T.Matrix4, columns: (u: number, j: number) => number = (_, j) => j / cols, both = false) {
    const point = (u: number, v: number) => {
      const p = new T.Vector3(...at(u, v));
      return place ? p.applyMatrix4(place) : p;
    };
    const e = .0015, middle = new T.Vector3();
    const grid: { p: T.Vector3; n: T.Vector3 }[][] = [];
    let out = 0;
    for (let i = 0; i <= rows; i++) {
      // Right at an end everything meets in one point, so the light is taken from just beside it.
      const u = i / rows, near = Math.min(1 - 2 * e, Math.max(2 * e, u)), row = [];
      if (i % 4 === 1 || rows === 1) {
        middle.set(0, 0, 0);
        for (let j = 0; j < 8; j++) middle.addScaledVector(point(near, j / 8), 1 / 8);
      }
      for (let j = 0; j <= cols; j++) {
        const v = columns(u, j), here = point(near, v);
        // Measured to both sides: at a crease or an edge there can be nothing on one of them.
        const n = point(near + e, v).sub(point(near - e, v)).cross(point(near, v + e).sub(point(near, v - e))).normalize();
        if (i % 4 === 1 || rows === 1) out += n.dot(here) - n.dot(middle);
        row.push({ p: near === u ? here : point(u, v), n });
      }
      grid.push(row);
    }
    const sign = out < 0 ? -1 : 1, c = new T.Color();
    for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
      const q = [grid[i]![j]!, grid[i + 1]![j]!, grid[i + 1]![j + 1]!, grid[i]![j + 1]!];
      c.setHex(typeof paint === 'number' ? paint : paint((i + .5) / rows, (columns((i + .5) / rows, j) + columns((i + .5) / rows, j + 1)) / 2));
      for (const face of both ? [sign, -sign] : [sign]) for (const k of face > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]) {
        const { p, n } = q[k]!;
        pos.push(p.x, p.y, p.z);
        nor.push(n.x * face, n.y * face, n.z * face);
        rgb.push(c.r, c.g, c.b);
      }
    }
  }

  // A body with the same on either side, painted in bands that run from one end of it to the other. `at` takes how far
  // along (0 to 1) and the angle from the middle of the first band (0) round to the middle of the last (pi, or -pi on
  // the other side). A band ends at the angle `until` gives for each place along the body, so its edge is a clean line
  // however it curves: the faces are cut to it.
  function body(at: (u: number, angle: number) => Point, rows: number,
    bands: { paint: Paint; cols: number; until?: (u: number) => number }[], place?: T.Matrix4) {
    const half = bands.reduce((n, b) => n + b.cols, 0);
    const angle = (u: number, j: number) => {
      let from = 0, left = j;
      for (const { until, cols } of bands) {
        const to = Math.max(from, Math.min(Math.PI, until ? until(u) : Math.PI));
        if (left <= cols) return from + (to - from) * left / cols;
        from = to; left -= cols;
      }
      return Math.PI;
    };
    const band = (n: number) => {
      let left = n;
      for (const b of bands) { if (left < b.cols) return b; left -= b.cols; }
      return bands.at(-1)!;
    };
    // One side at a time, each band a skin of its own strip of angles.
    for (const side of [-1, 1]) {
      let from = 0;
      for (let n = 0; n < half; n += band(n).cols) {
        const b = band(n), start = from;
        skin((u, v) => at(u, side * v * Math.PI), typeof b.paint === 'number' ? b.paint : (u, v) => (b.paint as (u: number, v: number) => number)(u, v), rows, b.cols, place,
          (u, j) => angle(u, start + j) / Math.PI);
        from += b.cols;
      }
    }
  }

  // A round limb along a curve through `path`: an arm, a tail, a horn. `radius` goes from its first point to its last,
  // and both ends are rounded off. `flat` below 1 presses it flat, seen along `up`.
  function limb(paint: Paint, path: Point[], radius: number[], { cols = 8, rows = path.length * 4, flat = 1 } = {}) {
    const curve = new T.CatmullRomCurve3(path.map(p => new T.Vector3(...p)), false, 'centripetal');
    const long = curve.getLength(), frames = curve.computeFrenetFrames(64, false);
    const wide = (u: number) => {
      const f = Math.min(radius.length - 1, u * (radius.length - 1)), i = Math.min(radius.length - 2, Math.floor(f));
      const r = radius.length < 2 ? radius[0]! : radius[i]! + (radius[i + 1]! - radius[i]!) * T.MathUtils.smoothstep(f - i, 0, 1);
      const end = Math.min(1, Math.min(u, 1 - u) * long / Math.max(r, .001));
      return r * Math.sqrt(Math.max(0, 1 - (1 - end) ** 2));
    };
    // More rings where the ends round off.
    const along = (u: number) => T.MathUtils.clamp(u - .1 * Math.sin(2 * Math.PI * u), 0, 1);
    // A ring is asked for once for every column of it.
    const rings = new Map<number, { p: T.Vector3; n: T.Vector3; b: T.Vector3 }>();
    function ring(w: number) {
      const u = along(w), f = u * 64, i = Math.min(63, Math.floor(f)), r = wide(u);
      const n = frames.normals[i]!.clone().lerp(frames.normals[i + 1]!, f - i).setLength(r * flat);
      const b = frames.binormals[i]!.clone().lerp(frames.binormals[i + 1]!, f - i).setLength(r);
      const made = { p: curve.getPointAt(u), n, b };
      rings.set(w, made);
      return made;
    }
    skin((w, v) => {
      const { p, n, b } = rings.get(w) ?? ring(w), c = Math.cos(2 * Math.PI * v), s = Math.sin(2 * Math.PI * v);
      return [p.x + n.x * c + b.x * s, p.y + n.y * c + b.y * s, p.z + n.z * c + b.z * s];
    }, paint, rows, cols);
  }

  // A fin, a wing or a leaf: a smooth outline through the points given (in x and y, all of it in sight of `hub`), as
  // thick as `thick` at the hub and thin at the edge. `paint` gets how far out from the hub, and how far round.
  function plate(paint: Paint, outline: (readonly [x: number, y: number])[], thick: number, place?: T.Matrix4, hub?: readonly [number, number], rows = 3) {
    const edge = new T.CatmullRomCurve3(outline.map(([x, y]) => new T.Vector3(x, y, 0)), true, 'centripetal');
    const [hx, hy] = hub ?? outline.reduce(([x, y], p) => [x + p[0] / outline.length, y + p[1] / outline.length] as const, [0, 0] as const);
    const n = outline.length * 3;
    const rim = Array.from({ length: n }, (_, i) => edge.getPoint(i / n));
    for (const side of [-1, 1]) skin((u, v) => {
      const f = ((v % 1) + 1) % 1 * n, i = Math.floor(f) % n;
      const p = rim[i]!.clone().lerp(rim[(i + 1) % n]!, f - Math.floor(f));
      const s = Math.sin(u * Math.PI / 2);
      return [hx + (p.x - hx) * s, hy + (p.y - hy) * s, side * thick * Math.cos(u * Math.PI / 2)];
    }, paint, rows, n, place);
  }

  function finish() {
    const geometry = new T.BufferGeometry();
    if (smooth) shared(geometry, { position: pos, normal: nor, color: rgb });
    else {
      geometry.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
      geometry.setAttribute('color', new T.Float32BufferAttribute(rgb, 3));
      geometry.computeVertexNormals();
    }
    return new T.Mesh(geometry, matte(smooth));
  }
  return { box, ball, cone, tube, dome, eye, skin, body, limb, plate, finish };
}
export type Brush = ReturnType<typeof model>;

export type Ring = (v: number) => readonly [x: number, z: number];
export const round: Ring = v => [Math.cos(2 * Math.PI * v), Math.sin(2 * Math.PI * v)];
// A rectangle with round corners. The corners and the straights between them get half of `v` each.
export const square = (w: number, d: number, r: number): Ring => v => {
  const f = (v % 1 + 1) % 1 * 4, q = Math.floor(f), half = (f - q) * 2, a = (q + Math.min(1, half)) * Math.PI / 2;
  const on = Math.max(0, half - 1), corners = [[1, 1], [-1, 1], [-1, -1], [1, -1]] as const;
  const [fx, fz] = corners[q]!, [tx, tz] = corners[(q + 1) % 4]!;
  return [(fx + (tx - fx) * on) * (w / 2 - r) + r * Math.cos(a), (fz + (tz - fz) * on) * (d / 2 - r) + r * Math.sin(a)];
};
// Where to cut such a rectangle: two faces to a corner and one to a straight.
export const cuts = (_: number, j: number) => (Math.floor(j / 3) + j % 3 / 4) / 4;

// Rings on top of each other: how big, how high, and the paint from there up to the next. Everything turned on a lathe
// (funnels, bollards, lamps), and with `square` rings every house and roof.
export function stack({ skin }: Brush, at: T.Matrix4, keys: [size: number, y: number, paint?: number][], ring = round, cols = 14) {
  const n = keys.length - 1;
  skin((u, v) => {
    const i = Math.min(n - 1, Math.floor(u * n)), f = u * n - i, [x, z] = ring(v), a = keys[i]!, b = keys[i + 1]!;
    const size = a[0] + (b[0] - a[0]) * f;
    return [x * size, a[1] + (b[1] - a[1]) * f, z * size];
  }, u => keys[Math.floor(u * n)]![2]!, n, ring === round ? cols : 12, at, ring === round ? undefined : cuts);
}
// A ring, as a lifebuoy or a tyre is, facing along z of its place.
export function hoop({ skin }: Brush, paint: Paint, at: T.Matrix4, size: number, thick: number, rows = 12, cols = 6) {
  skin((u, v) => {
    const a = 2 * Math.PI * u, b = 2 * Math.PI * v, r = size + thick * Math.cos(b);
    return [r * Math.cos(a), r * Math.sin(a), thick * Math.sin(b)];
  }, paint, rows, cols, at);
}
// A straight pole, open at both ends: something sits on them.
export function pole({ skin }: Brush, paint: number, a: Point, b: Point, from: number, to = from, cols = 7) {
  const foot = new T.Vector3(...a), way = new T.Vector3(...b).sub(foot), long = way.length();
  const turn = new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), way.normalize());
  const at = new T.Matrix4().makeRotationFromQuaternion(turn).setPosition(foot);
  skin((u, v) => { const [x, z] = round(v), r = from + (to - from) * u; return [x * r, long * u, z * r]; }, paint, 1, cols, at);
}
