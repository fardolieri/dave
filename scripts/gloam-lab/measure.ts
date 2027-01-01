// Plays a case through the game's own rules and gait and says in numbers how the legs went.
import { CELL, LAND, bodyAt, walk } from '@gloam/core/gloam';
import { LEG, createGait } from '@gloam/core/gloamgait';
import { CASES, wishOf, type Case } from './cases';

const n = LAND / CELL;
/** An even ground, `slope` up (or down) toward +z. */
export const landOf = (slope = 0, flat = 60) => {
  const heights = new Float32Array((n + 1) * (n + 1));
  for (let b = 0; b <= n; b++) for (let a = 0; a <= n; a++) heights[b * (n + 1) + a] = flat + slope * (b * CELL - LAND / 2);
  return { n, heights } as unknown as Parameters<typeof bodyAt>[0];
};
export type Frame = { t: number; v: number; yaw: number; x: number; z: number; feet: { x: number; y: number; z: number; up: boolean; wx: number; wz: number }[] };
export const played = (c: Case, fps = 60): Frame[] => {
  const slope = c.slope ?? 0, land = landOf(slope), ground = (_x: number, z: number) => 60 + slope * z, b = bodyAt(land, 0, 0, 0), gait = createGait(ground, 0.4), dt = 1 / fps, out: Frame[] = [];
  for (let t = -0.5; t < c.lasts; t += dt) {
    walk(land, b, t < 0 ? { x: 0, z: 0, run: false, jump: false } : wishOf(c, t, dt), [], dt);
    const pose = gait.go({ x: b.x, y: b.y, z: b.z, yaw: b.yaw, air: !b.ground && !b.swims, swims: b.swims, sneaks: c.sneaks === true, wet: c.sea ?? 0 }, dt, t + 10);
    if (t >= 0) out.push({ t, v: Math.hypot(b.vx, b.vz), yaw: b.yaw, x: b.x, z: b.z, feet: pose.feet.map((f, k) => ({ x: f.x, y: f.y, z: f.z, up: gait.feet[k]!.up, wx: gait.feet[k]!.at.x, wz: gait.feet[k]!.at.z })) });
  }
  return out;
};
const most = (a: number[], q = 1) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(q * s.length))]! : 0; };
/** In centimetres and milliseconds, what the eye trips over. */
export const judged = (fs: Frame[]) => {
  const out: number[] = [], cross: number[] = [], apart: number[] = [], whip: number[] = [], skate: number[] = [], jerk: number[] = [], downs: number[] = [], ups: number[] = [];
  const since = [0, 0];
  fs.forEach((f, i) => {
    const p = fs[i - 1], pp = fs[i - 2], dt = p ? f.t - p.t : 1;
    f.feet.forEach((a, k) => {
      const s = k ? -1 : 1, side = a.x * s;
      // Sideways from under its own hip joint, out or in over the middle.
      out.push(side - LEG.apart); cross.push(-side);
      const b = p?.feet[k], c = pp?.feet[k];
      if (!b) return;
      whip.push(Math.abs(a.x - b.x) / dt);
      if (c) jerk.push(Math.hypot(a.x - 2 * b.x + c.x, a.y - 2 * b.y + c.y, a.z - 2 * b.z + c.z) / dt / dt);
      if (!a.up && !b.up) skate.push(Math.hypot(a.wx - b.wx, a.wz - b.wz) / dt);
      if (a.up !== b.up) { (a.up ? downs : ups).push((f.t - since[k]!) * 1000); since[k] = f.t; }
    });
    apart.push(Math.abs(f.feet[0]!.x - f.feet[1]!.x));
  });
  const cm = (v: number) => Math.round(v * 100), ms = (v: number) => Math.round(v);
  return {
    'out cm': cm(most(out)), 'out 95%': cm(most(out, 0.95)), 'cross cm': cm(most(cross)), 'apart cm': cm(most(apart)), 'apart 95%': cm(most(apart, 0.95)),
    'sideways m/s': +most(whip, 0.99).toFixed(1), 'jerk g': Math.round(most(jerk, 0.99) / 9.81), 'skate m/s': +most(skate, 0.95).toFixed(1), 'skate max': +most(skate).toFixed(1), 'down ms': `${ms(most(downs.slice(2), 0.05))}–${ms(most(downs.slice(2), 0.95))}`, 'up ms': `${ms(most(ups.slice(2), 0.05))}–${ms(most(ups.slice(2), 0.95))}`,
  };
};
export const all = (names: string[], fps = 60) => Object.fromEntries(names.map((name) => [name, judged(played(CASES[name]!, fps))]));
