// What of a stone stops a wayfarer of GLOAM, worked out from the stone itself: round posts that cover it where it stands
// between the knee and the head over the ground there. A slab is thin and may lean, lie half in the earth or not show at
// all on a slope: one post around all of it would stop them in thin air.
import type { Thing } from './gloam';

const { cos, sin, hypot, floor, ceil, min, max } = Math;
/** Metres: how fine the stone is looked at, and how low and high over the ground it is in one's way. */
const CELL = 0.15, LOW = 0.15, HIGH = 1.6;
/** Round posts never fit a corner: how far one may be over the stone's edge. */
const OVER = 0.1;

/** `at`: its corners, three numbers each, three corners to a side. `sink`: how deep it is set in, at size 1. */
export function postsOf(at: ArrayLike<number>, t: Thing, sink: number, ground: (x: number, z: number) => number): { x: number; z: number; r: number }[] {
  const c = cos(t.turn), s = sin(t.turn), half = 64, n = half * 2, rock = new Uint8Array(n * n);
  // Where its skin is that low: every side of it, looked at spot by spot.
  for (let i = 0; i < at.length; i += 9) {
    const long = max(...[0, 3, 6].map((k) => { const j = (k + 3) % 9; return hypot(at[i + k]! - at[i + j]!, at[i + k + 1]! - at[i + j + 1]!, at[i + k + 2]! - at[i + j + 2]!); })) * t.size, steps = max(1, ceil((1.5 * long) / CELL));
    for (let a = 0; a <= steps; a++) for (let b = 0; a + b <= steps; b++) {
      const on = (k: number) => (at[i + k]! * a + at[i + 3 + k]! * b + at[i + 6 + k]! * (steps - a - b)) / steps * t.size, px = on(0), pz = on(2), x = px * c + pz * s, z = pz * c - px * s, y = t.y - sink * t.size + on(1) - ground(t.x + x, t.z + z);
      const u = floor(x / CELL) + half, v = floor(z / CELL) + half;
      if (y > LOW && y < HIGH && u >= 0 && v >= 0 && u < n && v < n) rock[v * n + u] = 1;
    }
  }
  // What one cannot get to from outside is stone too.
  const open = new Uint8Array(n * n), ways = [0];
  open[0] = 1;
  while (ways.length) { const k = ways.pop()!, u = k % n, v = (k - u) / n; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) { const p = u + a, q = v + b, o = q * n + p; if (p >= 0 && q >= 0 && p < n && q < n && !open[o] && !rock[o]) { open[o] = 1; ways.push(o); } } }
  const left: { u: number; v: number; r: number }[] = [];
  for (let v = 0; v < n; v++) for (let u = 0; u < n; u++) if (!open[v * n + u]) {
    let r = 8;
    for (let b = -8; b <= 8; b++) for (let a = -8; a <= 8; a++) if (open[min(n - 1, max(0, v + b)) * n + min(n - 1, max(0, u + a))]) r = min(r, hypot(a, b));
    left.push({ u, v, r: (r - 0.5) * CELL + OVER });
  }
  // The widest that fits first, and then others where that leaves something over.
  left.sort((p, q) => q.r - p.r || p.v - q.v || p.u - q.u);
  const posts: { x: number; z: number; r: number }[] = [];
  for (const p of left) {
    const x = t.x + (p.u - half + 0.5) * CELL, z = t.z + (p.v - half + 0.5) * CELL;
    if (!posts.some((q) => hypot(q.x - x, q.z - z) < q.r + 0.12)) posts.push({ x, z, r: p.r });
  }
  return posts;
}
