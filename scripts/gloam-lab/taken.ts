// The game's gait with a recorded round in place of its own: for choosing a walk before it is built in. `window.takes`
// holds what tools made of a recording (a pose at evenly parted moments of one round), `window.take` the name of the one that whoever appears next gets.
import { createGait as own, type Goer, type Pose } from '@gloam/core/gloamgait';
export * from '@gloam/core/gloamgait';

export type Take = { speed: number; long: number; hips: number[][]; chest: number[][]; head: number[][]; footR: number[][]; footL: number[][]; armR: number[][]; armL: number[][] };
declare global { interface Window { takes?: Record<string, Take>; take?: string } }

/** A row between two of the round's moments. */
const at = (rows: number[][], q: number, out: number[]) => {
  const f = (((q % 1) + 1) % 1) * rows.length, i = Math.floor(f) % rows.length, a = rows[i]!, b = rows[(i + 1) % rows.length]!, e = f - Math.floor(f);
  for (let k = 0; k < a.length; k++) out[k] = a[k]! + (b[k]! - a[k]!) * e;
  return out;
};
export const createGait: typeof own = (floor, seed = 0) => {
  const gait = own(floor, seed), go = gait.go.bind(gait), mine = window.take ?? ''; let round = 0, px = NaN, pz = 0;
  return Object.assign(gait, { go(w: Goer, dt: number, time: number, looks: { yaw: number; pitch: number } | null = null): Pose {
    const pose = go(w, dt, time, looks), t = window.takes?.[mine], v = Number.isNaN(px) ? 0 : Math.hypot(w.x - px, w.z - pz) / Math.max(dt, 1e-4);
    px = w.x; pz = w.z;
    if (!t || v < 0.4) return pose;
    // Faster than it was recorded: the steps get longer, and quicker by as much.
    const by = Math.sqrt(v / t.speed), r: number[] = [], h = pose.hips, c = pose.chest, e = pose.head;
    round = (round + (v * dt) / (t.long * by)) % 1;
    at(t.hips, round, r); h.x = r[0]!; h.high = r[1]!; h.z = r[2]!; h.pitch = r[3]!; h.yaw = r[4]!; h.roll = r[5]!;
    at(t.chest, round, r); c.pitch = r[0]!; c.yaw = r[1]!; c.roll = r[2]!;
    e.pitch = -0.85 * (h.pitch + c.pitch); e.yaw = -0.8 * (h.yaw + c.yaw); e.roll = -0.8 * (h.roll + c.roll);
    for (const k of [0, 1] as const) {
      const f = pose.feet[k], a = pose.arms[k];
      at(k ? t.footL : t.footR, round, r); f.x = r[0]!; f.y = r[1]!; f.z = h.z + (r[2]! - h.z) * by; f.pitch = r[3]!; f.yaw = r[4]!;
      at(k ? t.armL : t.armR, round, r); a.swing = r[0]!; a.out = r[1]!; a.turn = r[2]!; a.bend = r[3]!;
    }
    return pose;
  } });
};
