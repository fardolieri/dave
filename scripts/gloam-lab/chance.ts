// A player at random on the real island: keys, a mouse, jumps, an uneven picture rate. The same one each time for a seed,
// so a moment that `hunt` found can be drawn.
import { bodyAt, groundAt, growLand, slipAt, walk } from '@gloam/core/gloam';

const { sin, cos, hypot } = Math;
const dice = (seed: number) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
let grown: ReturnType<typeof growLand> | null = null;
export const playerOf = (seed: number, jumps = true) => {
  const land = (grown ??= growLand()), r = dice(seed);
  let x = 0, z = 0;
  for (let i = 0; i < 400; i++) { x = (r() - 0.5) * 380; z = (r() - 0.5) * 380; const y = groundAt(land, x, z); if (y > 3 && y < 34 && slipAt(land, x, z) < 0.05) break; }
  const b = bodyAt(land, x, z, r() * 6), own = r();
  let t = 0, yaw = r() * 6, turn = 0, until = 0, flick = 0, keys = [0, 1, 1];
  const p = {
    land, b, own, t: 0, yaw, did: '',
    /** One picture on, by the seconds that it gives back. */
    step: (): number => {
      const dt = r() < 0.02 ? 1 / 30 : r() < 0.3 ? 1 / 75 : 1 / 60; let jump = false; t += dt;
      if (t > until) {
        until = t + 0.15 + r() * (r() < 0.3 ? 2.4 : 0.7);
        const w = r(); keys = [[0, 1], [0, 1], [1, 1], [-1, 1], [0, 1], [1, 0], [-1, 0], [0, -1], [0, 0], [1, -1]][Math.floor(w * 10)]!.concat(r() < 0.72 ? 1 : 0);
        if (jumps && r() < 0.12) jump = true;
        p.did = `${' AD'[keys[0]! < 0 ? 1 : keys[0]! > 0 ? 2 : 0]}${keys[1]! > 0 ? 'W' : keys[1]! < 0 ? 'S' : ' '}${keys[2] ? '^' : ' '}${jump ? ' jump' : ''}`;
      }
      if (t > flick) { flick = t + 0.2 + r() * 1.5; turn = r() < 0.45 ? 0 : (r() - 0.5) * (r() < 0.2 ? 12 : 3.5); }
      yaw += turn * dt; p.t = t; p.yaw = yaw;
      const l = hypot(keys[0]!, keys[1]!) || 1, sx = keys[0]! / l, sy = -keys[1]! / l;
      walk(land, b, { x: sx * cos(yaw) + sy * sin(yaw), z: sy * cos(yaw) - sx * sin(yaw), run: !!keys[2], jump }, [], dt);
      return dt;
    },
  };
  return p;
};
