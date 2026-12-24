// The Emperor: every ten minutes the greatest penguin of all sails through everyone's harbour in a golden barge that swans
// pull. Whoever bows to him is blessed: the next fish on their line is a golden one. As soon as two have bowed he bows
// back to all of them, and it rains gold.
import { VISIT, visitAt } from './hauldrift';

// How long a bow takes, how long after the second friend's he answers with his own, how long that takes, and for how long
// it rains gold. In seconds.
export const BOW = 1.7, WAITS = 1.3, ANSWER = 2.8, RAIN = 5;

// Who bowed when during one visit, in the room's ms: the first time and the last.
export type Bow = { at: number; last: number };

export function emperorAt(age: number) {
  const visit = visitAt(age);
  return visit?.who === 'emperor' ? { n: visit.n, across: visit.across } : null;
}
// The visit a bow was for.
export const bowedTo = ({ at }: Bow) => emperorAt(at / 1000)?.n;
// Where on his way he is, from -1 to 1. He takes his time in the middle of it.
export const stately = (across: number) => { const f = 2 * across - 1; return .4 * f + .6 * f ** 3; };
// Whether he is near enough to be bowed to, with time left to answer before he is out of the picture, a narrow one too.
export const near = (across: number) => across > .07 && across < .74;

// My next bow, once I have got up from the one before. Null: not now.
export function bow(mine: Bow | undefined, age: number): Bow | null {
  const he = emperorAt(age), now = Math.round(age * 1000);
  if (!he || !near(he.across)) return null;
  const since = mine ? now - mine.last : Infinity;
  if (since > -2000 && since < 1000 * BOW) return null;
  return { at: mine && bowedTo(mine) === he.n ? Math.min(mine.at, now) : now, last: now };
}
// When he bows back on visit `n`, in the room's ms. Null: not yet, or not to one alone. Once he is to (`known`) he does,
// whoever leaves or comes back meanwhile.
export function answers(bows: Iterable<Bow | undefined>, n: number, known: number | null = null) {
  const second = [...bows].flatMap(b => b && bowedTo(b) === n ? [b.at] : []).sort((a, b) => a - b)[1];
  const answer = second === undefined ? Infinity : second + 1000 * WAITS;
  return known === null && answer === Infinity ? null : Math.min(known ?? Infinity, answer);
}

export function isBow(b: unknown): b is Bow {
  const { at, last } = (b ?? {}) as Partial<Bow>;
  return Number.isSafeInteger(at) && Number.isSafeInteger(last) && at! >= 0 && last! >= at! && last! - at! <= 1000 * VISIT;
}
