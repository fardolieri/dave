// The golden rod in the stone: every twenty minutes a rock comes up in everyone's harbour with a fishing rod of gold stuck
// in it, and everybody may tug at it. It does not budge until its time has come, and nobody knows when that is. Whoever is
// the first to tug at it then is the chosen one: all the others bow, and for a minute every fish they cast for is golden.
import { VISIT, visitAt } from './hauldrift';
import { isWho } from './rounds';

// In seconds of its visit: when the stone is up, from when on it can be tugged at, and when it goes down again with nobody
// chosen. How long a tug takes, for how long whoever has the rod holds it up, and for how long it is theirs.
export const RISES = 1.6, OPENS = 2, SINKS = 22, TUG = .8, POSE = 3.4, GOLDEN = 60;
// When it can come loose, at the earliest and how much later.
const LEAST = 7, MORE = 9;

export function stoneAt(age: number) {
  const visit = visitAt(age);
  return visit?.who === 'stone' ? { n: visit.n, since: visit.across * VISIT } : null;
}
// When it comes loose on visit `n`, in seconds of that, to the room that opened at `start`. The same for everybody, and nobody
// is told.
export function looseAt(start: number, n: number) {
  let x = Math.imul(start ^ Math.imul(n, 0x9e3779b1), 0x85ebca6b);
  x = Math.imul(x ^ x >>> 13, 0xc2b2ae35);
  return LEAST + MORE * ((x ^ x >>> 16) >>> 0) / 2 ** 32;
}

// The tug that got it out: whose, and when that began, in the room's ms.
export type Claim = { at: number; by: string };
export function worthy(at: number, start: number) {
  const it = stoneAt(at / 1000);
  return !!it && it.since >= looseAt(start, it.n) && it.since < SINKS - TUG;
}
// For how long it has been out of the stone, in seconds. Less than 0 while it is still being tugged at.
export const freed = ({ at }: Claim, now: number) => (now - at) / 1000 - TUG;
export const wields = (rod: Claim | undefined, who: string, now: number) => !!rod && rod.by === who && freed(rod, now) >= 0 && freed(rod, now) < GOLDEN;

// When my next tug is, in the room's ms, after the `last`. Null: not now.
export function heave(last: number | undefined, rod: Claim | undefined, age: number) {
  const it = stoneAt(age), now = Math.round(1000 * age);
  if (!it || it.since < OPENS || it.since >= SINKS - TUG || rod && freed(rod, now) >= 0) return null;
  return last !== undefined && Math.abs(now - last) < 1000 * TUG ? null : now;
}
// Everybody passes on whose it is, as long as it is anybody's, and nothing else that came with it. Of two who tugged after its time had
// come the first one has it.
export function follow(mine: Claim | undefined, heard: Claim | undefined, start: number, now: number): Claim | undefined {
  const good = (rod: Claim | undefined) => rod && worthy(rod.at, start) && rod.at <= now + 1000 * TUG && freed(rod, now) < GOLDEN ? rod : undefined;
  const a = good(mine), b = good(heard);
  return b && (!a || b.at < a.at || b.at === a.at && b.by < a.by) ? { at: b.at, by: b.by } : a;
}

export function isClaim(c: unknown): c is Claim {
  const { at, by } = (c ?? {}) as Partial<Claim>;
  return Number.isSafeInteger(at) && at! >= 0 && isWho(by);
}
