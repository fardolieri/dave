// Where one can sit down in GLOAM besides by a fire: on the trunks that lie in the wood and on the beach, with the legs
// to the side one came from.
import { groundAt, mix, smooth, type Land, type Thing, type Wood } from './gloam';

const { PI, cos, sin } = Math;
/** A place to sit: where, which way one looks from it, and how high it is over the ground there. */
export type Perch = { x: number; y: number; z: number; yaw: number; high: number };

/** Along a trunk from its middle, and the side the legs are on: where no bough or moss is in the way. Its top there, as client/gloammodels.ts and client/gloamshore.ts have it. */
const FALLEN = [[-0.95, -1], [1, 1], [1, -1], [-1.25, 1]] as const, DRIFTED = [[-0.5, 1], [0.4, 1], [-0.5, -1]] as const;
const fallen = (u: number): [number, number] => [0.48 + 0.05 * cos(0.9 * u) + 0.005 * u, 0.14 * sin(0.8 * u + 0.5)];
const drifted = (u: number): [number, number] => { const q = (u + 2.7) / 5.8; return [mix(0.4, 0.1, smooth(0, 1, q)) + 0.03 * sin(1.3 * u) + mix(0.3, 0.16, q), 0.2 * sin(0.45 * u + 0.4)]; };

/** Every one of them, in an order all apps have alike. None where the trunk lies over a dip, or sunk. */
export function perchesOf(land: Land, wood: Wood): Perch[] {
  const on = (all: readonly Thing[], places: typeof FALLEN | typeof DRIFTED, top: typeof fallen) => all.filter((t) => t.kind === 0).flatMap((t) => places.map(([u, side]): Perch => {
    const [up, off] = top(u), v = (off + 0.05 * side) * t.size, c = cos(t.turn), s = sin(t.turn), x = t.x + c * u * t.size + s * v, z = t.z - s * u * t.size + c * v, y = groundAt(land, x, z);
    return { x, y, z, yaw: side > 0 ? t.turn + PI : t.turn, high: t.y + up * t.size - y };
  }));
  return [...on(wood.logs, FALLEN, fallen), ...on(wood.drift, DRIFTED, drifted)].filter((p) => p.high > 0.3 && p.high < 0.66);
}
