// What the lab's people do: keys and a camera over time, as a player gives them. The game's own rules (`walk`) make the
// movement out of it, so a case shows what a player sees.

/** `keys`: [from second, right, ahead, run, jump], until the next one. `looks`: which way the camera looks, in radians, by the second. */
export type Case = { lasts: number; keys: [number, number, number, number?, number?][]; looks?: (t: number) => number; slope?: number; /** In so many metres of water. */ sea?: number; /** How far the stick is tilted. */ tilt?: number; sneaks?: boolean; /** Pods in their hand. */ pods?: number };

const R = 1;
/** Ahead all the time, the sideways key in turn: none, right, none, left, each for `each` seconds. */
const weave = (each: number, run: number, from = 1.2, till = 6): Case['keys'] => {
  const keys: Case['keys'] = [[0, 0, 1, run]];
  for (let i = 0, t = from; t < till; i++, t += each) keys.push([t, [1, 0, -1, 0][i % 4]!, 1, run]);
  return [...keys, [till, 0, 1, run]];
};
export const CASES: Record<string, Case> = {
  run: { lasts: 5, keys: [[0, 0, 1, R]] },
  walk: { lasts: 5, keys: [[0, 0, 1]] },
  /** What a player does all the time: W held, A and D now and then. */
  weave: { lasts: 7, keys: weave(0.45, R) },
  weavequick: { lasts: 7, keys: weave(0.25, R) },
  weavewalk: { lasts: 7, keys: weave(0.55, 0) },
  /** Straight from W+D to W+A and back: a right angle each time. */
  zigzag: { lasts: 7, keys: [[0, 0, 1, R], [1.2, 1, 1, R], [1.8, -1, 1, R], [2.4, 1, 1, R], [3, -1, 1, R], [3.6, 1, 1, R], [4.2, -1, 1, R], [4.8, 0, 1, R]] },
  /** The mouse swings the camera to and fro while they run ahead. */
  sweep: { lasts: 7, keys: [[0, 0, 1, R]], looks: (t) => 0.6 * Math.sin(Math.max(0, t - 1) * 2.6) },
  /** Small corrections, as with a thumb on the glass. */
  nudge: { lasts: 7, keys: [[0, 0, 1, R]], looks: (t) => 0.16 * Math.sin(Math.max(0, t - 1) * 7) + 0.1 * Math.sin(Math.max(0, t - 1) * 4.1) },
  circle: { lasts: 7, keys: [[0, 0, 1, R]], looks: (t) => Math.max(0, t - 1) * 1.6 },
  circlewalk: { lasts: 7, keys: [[0, 0, 1]], looks: (t) => Math.max(0, t - 1) * 1.6 },
  corner: { lasts: 4, keys: [[0, 0, 1, R], [1.5, 1, 0, R]] },
  about: { lasts: 4, keys: [[0, 0, 1, R], [1.5, 0, -1, R]] },
  stop: { lasts: 4, keys: [[0, 0, 1, R], [2, 0, 0]] },
  stoplate: { lasts: 4, keys: [[0, 0, 1, R], [2.13, 0, 0]] },
  stopwalk: { lasts: 4, keys: [[0, 0, 1], [2, 0, 0]] },
  starts: { lasts: 6, keys: [[0, 0, 0], [0.5, 0, 1, R], [1.1, 0, 0], [1.9, 1, 0], [2.5, 0, 0], [3.4, 0, -1, R], [4.2, 0, 0]] },
  leap: { lasts: 4, keys: [[0, 0, 1, R], [1.6, 0, 1, R, 1], [1.7, 0, 1, R]] },
  uphill: { lasts: 7, keys: weave(0.45, R), slope: -0.35 },
  /** With the stick half way: this slowly they walk. */
  stroll: { lasts: 6, keys: [[0, 0, 1]], tilt: 0.5 },
  strollweave: { lasts: 7, keys: weave(0.7, 0), tilt: 0.5 },
  creep: { lasts: 6, keys: weave(1, 0), tilt: 0.62, sneaks: true },
  /** Up to a hart with three pods, and they hold them out. */
  offers: { lasts: 5, keys: [[0, 0, 1], [2, 0, 0]], tilt: 0.62, sneaks: true, pods: 3 },
  wade: { lasts: 6, keys: weave(1, 0), sea: 0.5 },
  swim: { lasts: 6, keys: [[0, 0, 1]], sea: 5 },
  /** Out of treading the water into a stroke, round a bend, back the other way, and still again. */
  swims: { lasts: 9, keys: [[0, 0, 0], [1.5, 0, 1], [4, 1, 1], [5.2, 0, -1], [7, 0, 0]], sea: 5 },
  downhill: { lasts: 7, keys: weave(0.45, R), slope: 0.35 },
};
/** What the player wants at a moment. `now` a step of `dt`. */
export const wishOf = (c: Case, t: number, dt: number) => {
  const at = c.keys.filter((k) => k[0] <= t + 1e-6).at(-1) ?? [0, 0, 0], l = Math.hypot(at[1], at[2]) || 1, sx = at[1] / l, sy = -at[2] / l, yaw = -(c.looks?.(t) ?? 0);
  const by = c.tilt ?? 1;
  return { x: by * (sx * Math.cos(yaw) + sy * Math.sin(yaw)), z: by * (sy * Math.cos(yaw) - sx * Math.sin(yaw)), run: !!at[3], jump: c.keys.some((k) => k[4] && Math.abs(k[0] - t) < dt / 2) };
};
