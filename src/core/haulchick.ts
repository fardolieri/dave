// The chick: every boat tows one along in a swim ring. It begins as an egg, a few catches hatch it, and every one after
// that is a bite for it. It is there for its own sake: it earns nothing, wants nothing and outlives the day.
export const HATCH = 3;
// It wears half its shell for a hat until this many, and grows until so many. It never grows up.
const BARE = 25, GROWN = 150;

// `fed`: the catches it was there for. `pet`: when it was last stroked, in the room's ms.
export type Chick = { fed: number; pet?: number };

export const isEgg = (fed: number) => fed < HATCH;
export const inShell = (fed: number) => fed >= HATCH && fed < BARE;
// From 0 as it hatches to 1. Most of it comes early, where it is seen.
export const growth = (fed: number) => Math.sqrt(Math.min(1, Math.max(0, fed - HATCH) / (GROWN - HATCH)));

// The seconds that a stroke, a bite and the hatching take. The egg shakes until `OUT`, and then it is out.
export const LOVE = 2, BITE = .9, HATCHING = 2, OUT = 1.1;

// Whether it naps: at night, unless something has just happened to it.
// `since`: how many seconds ago that was. `sun`: from -1 to 1 (core/haul.ts).
export const asleep = (sun: number, since: number) => sun < -.35 && !(since >= 0 && since < 7);
// It blinks every few seconds, now and then twice.
export function blinks(t: number) {
  const n = Math.floor(t / 3.1), into = t - n * 3.1;
  return into < .13 || n % 3 === 0 && into > .26 && into < .39;
}

const whole = (n: unknown): n is number => Number.isSafeInteger(n) && (n as number) >= 0;
export function isChick(c: unknown): c is Chick {
  const { fed, pet } = (c ?? {}) as Partial<Chick>;
  return whole(fed) && fed <= 9999 && (pet === undefined || whole(pet));
}
