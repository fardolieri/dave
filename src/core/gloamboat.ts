// The boat of GLOAM: one for everybody. Whoever took its helm last moves it, in their own app, and tells the others where
// it is with every frame of theirs; the newest helm holds. With nobody left who moves it, the next one keeps it.
import { JETTY, SEA, groundAt, smooth, type Land } from './gloam';

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
/** Which way the wind blows, always: from the open sea toward the island. */
export const WIND = { x: 0.8, z: 0.6 } as const;
/** `yaw` as a wayfarer's: at 0 its bow is toward -z. `v`: metres a second. `gear`: -1 back, 0 still, 1 oars, 2 half the sail, 3 all of it; `set`: how much of it is up by now. `rudder`: -1 left to 1 right. */
export type Ship = { x: number; z: number; yaw: number; v: number; turn: number; gear: number; set: number; rudder: number };
export const atBerth = (): Ship => ({ x: JETTY.berth.x, z: JETTY.berth.z, yaw: Math.PI / 2, v: 0, turn: 0, gear: 0, set: 0, rudder: 0 });
export const SEATS = 4;
/** Who keeps the boat: since when, and whether they sit at its helm, heard of and awake. */
export type Helm = { key: string; at: number; steers: boolean };
/**
 * Whether what is told of `next` holds from now on, instead of `own`, which one knew of. The newer does; but somebody who
 * steers does not lose it to one who only took it over because they could not hear them. Of two at once, the smaller key's.
 */
export const holds = (next: Helm, own: Helm): boolean => next.at > own.at ? next.steers || !own.steers : next.at === own.at && next.key !== own.key && (!own.key || next.key < own.key);

/** From the boat's own metres (right, back) to the island's. */
export const fromShip = (s: { x: number; z: number; yaw: number }, x: number, z: number): [number, number] => {
  const c = Math.cos(s.yaw), n = Math.sin(s.yaw);
  return [s.x + x * c + z * n, s.z - x * n + z * c];
};
/** And the other way. */
export const toShip = (s: { x: number; z: number; yaw: number }, x: number, z: number): [number, number] => {
  const c = Math.cos(s.yaw), n = Math.sin(s.yaw), dx = x - s.x, dz = z - s.z;
  return [dx * c - dz * n, dx * n + dz * c];
};

const HULL: readonly (readonly [number, number])[] = [[0, -3.6], [0.85, -2], [-0.85, -2], [1.25, 0], [-1.25, 0], [0.95, 2], [-0.95, 2], [0, 3.5]];
/** How badly it lies there: 0 with water under all of it, more the more it is on the sand, in the jetty or too far out. */
function stuck(land: Land, x: number, z: number, yaw: number): number {
  let sum = Math.max(0, Math.hypot(x, z) - SEA + 8);
  for (const [a, b] of HULL) {
    const [px, pz] = fromShip({ x, z, yaw }, a, b), out = JETTY.x - px, side = Math.abs(pz - JETTY.z);
    sum += Math.max(0, groundAt(land, px, pz) + 0.55);
    const into = Math.max(Math.min(JETTY.half - side, out, JETTY.long - out), Math.min(JETTY.broad - side, out - JETTY.long + JETTY.head, JETTY.long - out)) + 0.12;
    if (into > 0) sum += into;
  }
  return sum;
}

/** Which way the wind goes, seen from the boat, turned as `yaw` is: 0 along with it, more than that to its left, half a turn against it. */
export const windOver = (yaw: number): number => {
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
  return Math.atan2(fz * WIND.x - fx * WIND.z, fx * WIND.x + fz * WIND.z);
};

/** A step of `dt` seconds. `helm`: -1 left to 1 right; `wind` 0 to 1. Changes `s`. */
export function sail(land: Land, s: Ship, helm: number, wind: number, dt: number): void {
  const along = Math.cos(windOver(s.yaw)), ease = (by: number) => 1 - Math.exp(-by * dt);
  s.set += (clamp((s.gear - 1) / 2, 0, 1) - s.set) * ease(0.9);
  // It draws best with the wind from the side, and not at all close against it.
  const draws = smooth(-0.86, -0.3, along) * (1 - 0.2 * smooth(0.4, 1, along));
  const goal = s.gear < 0 ? -1.2 : s.gear === 0 ? 0 : Math.max(1.7, s.set * (2.4 + 7.5 * wind) * draws);
  s.v += (goal - s.v) * ease(goal > s.v ? 0.32 : 0.45);
  s.rudder += (clamp(helm, -1, 1) - s.rudder) * ease(4);
  s.turn += (-s.rudder * (s.v < -0.05 ? -1 : 1) * (0.1 + 0.085 * Math.min(4.5, Math.abs(s.v))) - s.turn) * ease(1.7);
  const yaw = s.yaw + s.turn * dt, x = s.x - Math.sin(yaw) * s.v * dt, z = s.z - Math.cos(yaw) * s.v * dt, was = stuck(land, s.x, s.z, s.yaw) + 1e-5;
  const to = (nx: number, nz: number, ny: number) => { if (stuck(land, nx, nz, ny) > was) return false; s.x = nx; s.z = nz; s.yaw = ny; return true; };
  if (to(x, z, yaw)) return;
  // What touches the sand or the jetty slides along it, as far as some part of the move does not make it worse,
  if (to(x, z, s.yaw) || to(x, s.z, yaw) || to(s.x, z, yaw) || to(x, s.z, s.yaw) || to(s.x, z, s.yaw) || to(s.x, s.z, yaw)) { s.v *= Math.exp(-0.9 * dt); s.turn *= Math.exp(-2 * dt); }
  else { s.v *= Math.exp(-7 * dt); s.turn = 0; }
  // and is slowly shoved off it.
  let best = was - 2e-5, off: [number, number] | null = null;
  for (let a = 0; a < 8; a++) { const nx = s.x + Math.cos(a * 0.7854) * 0.35 * dt, nz = s.z + Math.sin(a * 0.7854) * 0.35 * dt, bad = stuck(land, nx, nz, s.yaw); if (bad < best) { best = bad; off = [nx, nz]; } }
  if (off) [s.x, s.z] = off;
}

/**
 * How high the sea is at a spot, as it is drawn (client/gloamland.ts, `seaMesh`: the same sum), near the eye. `ground`: how
 * high the ground is there.
 */
export const swellAt = (x: number, z: number, time: number, wind: number, ground: number): number =>
  (Math.sin(x * 0.16 + time * 0.9) + Math.sin(z * 0.21 - time * 0.75 + x * 0.05) + 1.5 * Math.sin((x * WIND.x + z * WIND.z) * 0.085 - time * 0.8))
  * (0.05 + 0.12 * smooth(0.6, 9, -ground)) * (0.6 + 1.2 * wind);
