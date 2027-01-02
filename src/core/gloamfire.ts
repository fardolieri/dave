// Campfires in GLOAM that somebody lit: where one may burn, how it catches, burns down and is ash, and how the others
// hear of it. Nobody keeps them: whoever lights one tells where and when, by the Room's clock, and from that every app
// knows how it stands with it.
import { BEACON, CAMP, LAND, beaconAt, groundAt, hallOff, jettyAt, smooth, steepAt, type Land, type Post } from './gloam';

const { abs, hypot, max, min, round } = Math;
/** `laid`: when its stones were, `lit`: when it last caught, `fed`: when it last got wood, all by the Room's clock. */
export type Blaze = { x: number; z: number; laid: number; lit: number; fed: number };

/** How long one load of wood burns, how long its embers glow after that, and how long stones and ash lie there then: seconds. */
export const BURNS = 360, GLOWS = 50, COLD = 150;
/** How many burn at once at most, and how many fires' wood one carries, and gets from a tree. */
export const MOST = 6, CARRIES = 6, GIVES = 2;
/** How far off one it takes wood, and how far in front of whoever lights it a new one is laid, in metres. */
export const FEEDS = 3.6, LAYS = 1.45;
const CATCHES = 3.2, SINKS = 5, SATED = 20;

const since = (then: number, now: number) => max(0, (now - then) / 1000);
/** How high it burns, 0 to 1: it catches in a few seconds, and over its last minute goes down to embers. */
export const burns = (b: Blaze, now: number): number => smooth(0.3, CATCHES, since(b.lit, now)) * (1 - smooth(BURNS - 50, BURNS, since(b.fed, now)));
/** How bright its embers are, 0 to 1. Under one that burnt down and was fed they are warm already. */
export const glows = (b: Blaze, now: number): number => (b.lit > b.laid ? 0.4 + 0.6 * smooth(0, 2, since(b.lit, now)) : smooth(0.3, 2 * CATCHES, since(b.lit, now))) * (1 - smooth(BURNS, BURNS + GLOWS, since(b.fed, now)));
/** Whether its logs still stand, and have not fallen in to ash. */
export const stacked = (b: Blaze, now: number): boolean => since(b.fed, now) < BURNS + 0.6 * GLOWS;
/** How much of it stands there, 0 to 1: it is laid in a moment, and sinks into the ground at the end. */
export const lies = (b: Blaze, now: number): number => smooth(-0.25, 0.35, since(b.laid, now)) * (1 - smooth(BURNS + GLOWS + COLD - SINKS, BURNS + GLOWS + COLD, since(b.fed, now)));
/** Whether nothing of it is left. */
export const spent = (b: Blaze, now: number): boolean => since(b.fed, now) >= BURNS + GLOWS + COLD;

/** Whether it would take more wood: not one that just got some. */
export const hungry = (b: Blaze, now: number): boolean => since(b.fed, now) > SATED;
/** What wood laid on it makes of it: one that burnt down has to catch anew. */
export const fedAt = (b: Blaze, now: number): Blaze => ({ ...b, lit: burns(b, now) > 0.1 ? b.lit : now, fed: now });

/** What tells one from another: where it is, to the decimetre. */
export const spotOf = (b: { x: number; z: number }): string => `${round(b.x * 10)}:${round(b.z * 10)}`;
/** What one app knows of all of them and hears of one of them, made one, whoever tells whom: of each what was told of it last. No more than `MOST`: of more, those that got wood last. */
export function learnt(all: Map<string, Blaze>, b: Blaze): void {
  const k = spotOf(b), was = all.get(k);
  const last = !was || b.fed > was.fed || (b.fed === was.fed && b.lit < was.lit) ? b : was;
  all.set(k, { ...last, laid: min(last.laid, (was ?? b).laid, b.laid) });
  if (all.size <= MOST) return;
  const [oldest] = [...all].sort(([p, a], [q, c]) => a.fed - c.fed || (p < q ? -1 : 1))[0]!;
  all.delete(oldest);
}

/** Whether somebody `y` metres up stands on the ground where a fire is or may be: not over it on the beacon's stair, nor under it on the shore. */
export const beside = (land: Land, b: { x: number; z: number }, y: number): boolean => abs(groundAt(land, b.x, b.z) - y) < 1.5;
/** Whether a fire may burn there: on ground that is dry, open and not steep, with nothing in its way, and not beside another. */
export function layable(land: Land, x: number, z: number, near: readonly Post[], all: Iterable<Blaze>): boolean {
  if (groundAt(land, x, z) < 0.7 || steepAt(land, x, z) > 0.42 || hallOff(x, z) < 8 || jettyAt(x, z) !== null || beaconAt(x, z) !== null) return false;
  if (hypot(x - CAMP.x, z - CAMP.z) < 5 || hypot(x - BEACON.x, z - BEACON.z) < 5) return false;
  for (const p of near) if (hypot(p.x - x, p.z - z) < p.r + 0.7) return false;
  for (const b of all) if (hypot(b.x - x, b.z - z) < 2.2) return false;
  return true;
}

export const blazeText = (all: readonly Blaze[]): string => JSON.stringify(['b', ...all.map((b) => [round(b.x * 10) / 10, round(b.z * 10) / 10, round(b.laid), round(b.lit), round(b.fed)])]);
/** What a friend told of fires, if it was that. Of one that is said to be lit or fed after `now`, nothing is believed. */
export function parseBlaze(text: unknown, now: number): Blaze[] | null {
  if (typeof text !== 'string' || text.length > 1000 || !text.startsWith('["b"')) return null;
  let v: unknown;
  try { v = JSON.parse(text); } catch { return null; }
  if (!Array.isArray(v) || v.length > MOST + 1) return null;
  const all: Blaze[] = [];
  for (const b of v.slice(1) as unknown[]) {
    if (!Array.isArray(b) || b.length !== 5 || !b.every((n) => typeof n === 'number' && Number.isFinite(n))) return null;
    const [x, z, laid, lit, fed] = b as [number, number, number, number, number];
    if (abs(x) > LAND / 2 || abs(z) > LAND / 2 || laid < 0 || lit < laid || fed < lit || fed > now + 60_000) return null;
    all.push({ x, z, laid, lit, fed });
  }
  return all.filter((b) => !spent(b, now));
}
