// What the lab's harts do: the herd's own paces, a stop and a start, and a fright by the game's own rules (`shies`).
import { calm, minding, shies, type Comer, type Grazer } from '@gloam/core/gloamherd';

/** One of them now. */
export type Now = { x: number; z: number; yaw: number; speed: number; way: number; graze: number; looks?: number; sniffs?: boolean; up?: number };
export type Beast = { lasts: number; size?: number; crown?: boolean; /** Goes on by a step of `dt`, at `t`. */ step: (b: Now, t: number, dt: number) => void; /** One who comes to see them. */ comer?: (t: number) => Comer; slope?: number; /** Whether its rider is up, at `t`; always, if not said. */ on?: (t: number) => boolean; /** Where they stand while they are not: to its right, behind it, and how far turned from its way. */ stands?: [number, number, number] };
const ease = (v: number, to: number, by: number) => v + Math.max(-by, Math.min(by, to - v));
/** At the speed `of` gives for a moment, along a curve if `bends` gives one. */
const goes = (of: (t: number) => number, lasts: number, more: Partial<Beast> & { bends?: (t: number) => number; most?: number } = {}): Beast => ({
  lasts, crown: true, ...more,
  step(b, t, dt) {
    b.speed = ease(b.speed, of(t), (more.most ?? 2) * dt); b.yaw += (more.bends?.(t) ?? 0) * dt;
    b.x -= Math.sin(b.yaw) * b.speed * dt; b.z -= Math.cos(b.yaw) * b.speed * dt; b.way += b.speed * dt;
  },
});
export const BEASTS: Record<string, Beast> = {
  amble: goes(() => 0.8, 6), walk: goes(() => 1.65, 6), trot: goes(() => 3, 5), run: goes(() => 5, 5), flee: goes(() => 8, 4, { most: 9 }),
  fawn: goes(() => 1.65, 6, { size: 0.66, crown: false }), fawnflee: goes(() => 8, 4, { size: 0.66, crown: false, most: 9 }),
  /** As a herd moves on: a second to get going, a second to stop, and its nose in the grass. */
  stops: { ...goes((t) => (t > 1 && t < 5 ? 1.6 : 0), 9), step(b, t, dt) { goes((u) => (u > 1 && u < 5 ? 1.6 : 0), 9).step(b, t, dt); b.graze = t > 6 ? Math.min(1, b.graze + dt / 1.8) : Math.max(0, b.graze - dt / 1.5); } },
  bend: goes(() => 1.6, 7, { bends: (t) => 0.9 * Math.sin(t * 1.1) }), runbend: goes(() => 7, 5, { most: 9, bends: (t) => 1.4 * Math.sin(t * 2) }),
  uphill: goes(() => 1.6, 6, { slope: -0.35 }), downhill: goes(() => 1.6, 6, { slope: 0.35 }), fleeup: goes(() => 7.5, 4, { slope: -0.3, most: 9 }),
  /** At a gallop over something, and on. */
  // Somebody gets on, and off again: `strip rider:mounts`.
  mounts: { ...goes(() => 0, 4), on: (t) => t > 0.3 && t < 2.3 },
  /** From as far off as one can: `strip rider:steps --at 0.3,1.5 --from back`. */
  steps: { ...goes(() => 0, 4), on: (t) => t > 0.3, stands: [-2.3, 0.9, -1.1] },
  stepsright: { ...goes(() => 0, 4), on: (t) => t > 0.3, stands: [1.9, -1.2, 2] },
  leap: { ...goes(() => 9.5, 5, { most: 9 }), step(b, t, dt) { goes(() => 9.5, 5, { most: 9 }).step(b, t, dt); const q = t - 2; b.up = q > 0 ? Math.max(0, 6.3 * q - 8.5 * q * q) : 0; } },
  faster: goes((t) => Math.min(8, 0.9 * t), 10),
  /** Somebody runs up to it while it grazes. */
  bolts: (() => {
    const me: Grazer = { x: 0, z: 0, yaw: 0, speed: 0, way: 0, graze: 1, size: 1, crown: true }, s = calm(me, 0.4), comer = (t: number): Comer => ({ x: 4, z: 22 - Math.min(16, 5 * Math.max(0, t - 0.5)), speed: t > 0.5 && t < 3.7 ? 5 : 0 });
    return { lasts: 12, comer, step(b, t, dt) { if (t < 0) { b.graze = 1; return; } shies(me, s, [comer(t)], () => true, dt); Object.assign(b, { x: s.x, z: s.z, yaw: s.yaw, speed: s.speed, way: s.way, looks: undefined, sniffs: undefined }, minding(me, s)); } } satisfies Beast;
  })(),
};
