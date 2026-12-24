// The octopus: every few minutes one comes up as somebody casts, grabs their chick and holds it up. Everybody with free
// flippers whacks it, and all their whacks count together. Whoever hit it most flies the chick home, and everyone who
// helped wears a hero's cape for a while. Left alone it gets bored and puts the chick back.
import { isWho } from './rounds';

// How many whacks it takes. In seconds: how long it takes to come up, how long it holds on, how long the flight home
// takes, and how long a cape is worn.
export const ENOUGH = 10, RISE = .7, HOLD = 16, FLIGHT = 3.4, CAPE = 240;
// The parts of the flight at which the hero has the chick, and puts it down.
export const CATCH = 2 / 7, HOME = 5 / 7;

// Of a chick. `at`: when it was grabbed, in the room's ms. `freed`: when the octopus let go, and `by` whom it was hit most.
export type Grab = { at: number; freed?: number; by?: string };
// Somebody's whacks for the chick that was grabbed from `to` at `at`.
export type Whacks = { to: string; at: number; n: number };

const ends = ({ at, freed }: Grab) => freed ?? at + 1000 * HOLD;
export const holds = (grab: Grab | undefined, now: number) => !!grab && now >= grab.at && now < ends(grab);
// Nothing of it is left to be seen.
export const past = (grab: Grab, now: number) => now >= ends(grab) + 1000 * (FLIGHT + .5);

// All whacks for one chick, and who gave them. `all`: by who they are from.
export function whacked(grab: Grab, to: string, all: [who: string, whacks: Whacks | undefined][]) {
  const by = all.flatMap(([who, w]) => w && w.to === to && w.at === grab.at && w.n > 0 ? [[who, w.n] as const] : []);
  return { n: by.reduce((sum, [, n]) => sum + n, 0), by };
}
// The skipper whose chick it is says when it is free, a moment ahead, so that every screen sees the flight from its start.
export function release(grab: Grab, to: string, all: [who: string, whacks: Whacks | undefined][], now: number): Grab {
  const { n, by } = whacked(grab, to, all);
  if (grab.freed !== undefined || n < ENOUGH || !holds(grab, now)) return grab;
  const [hero] = by.reduce((best, one) => one[1] > best[1] || one[1] === best[1] && one[0] < best[0] ? one : best);
  return { at: grab.at, freed: Math.min(ends(grab), Math.round(now) + 250), by: hero };
}

// What there is to see. `up`: how far the octopus is out of the water, from 0 to 1. `flight`: how far the hero has flown,
// from 0 to 1, and null without one.
export function scene(grab: Grab, now: number) {
  const since = (now - grab.at) / 1000, gone = (now - ends(grab)) / 1000;
  const flight = grab.by !== undefined && gone >= 0 ? gone / FLIGHT : null;
  return {
    up: Math.max(0, Math.min(1, since / RISE, 1 - gone / .8)),
    flight: flight !== null && flight < 1 ? flight : null,
    // Whether the chick is somewhere else than behind its boat.
    away: since >= 0 && (gone < 0 || (flight === null ? gone < .8 : flight < HOME)),
  };
}
export const caped = (since: number | undefined, now: number) => since !== undefined && now >= since && now < since + 1000 * CAPE;

const count = (n: unknown, max = Number.MAX_SAFE_INTEGER): n is number => Number.isSafeInteger(n) && (n as number) >= 0 && (n as number) <= max;
export function isGrab(g: unknown): g is Grab {
  const { at, freed, by } = (g ?? {}) as Partial<Grab>;
  return count(at) && (freed === undefined ? by === undefined : count(freed) && freed >= at && freed <= at + 1000 * HOLD && (by === undefined || isWho(by)));
}
export function isWhacks(w: unknown): w is Whacks {
  const { to, at, n } = (w ?? {}) as Partial<Whacks>;
  return isWho(to) && count(at) && count(n, 999);
}
export const isCape = (at: unknown): at is number => count(at);
