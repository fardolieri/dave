// The crate: every fish landed also goes into it, and it holds five. Sold, it pays for what matches, the more alike the
// better. Between casts its skipper chooses: throw some back and fish for a match, sell now, or let it ride. A line that
// snaps tips it over.
import { bossFish, depthOf } from './haul';
import { FIRST } from './haulatlas';

export const FULL = 5;
// What so many of a kind add, as a part of what they were worth. A single fish adds nothing.
const TIMES = [0, 0, .1, .4, 1, 2.5];

// `plain`: what it paid as it was landed, but for its gold: a golden one is worth more here by matching anything.
export type Crated = { id: number; gold: boolean; plain: number };

// A guardian is too big for it, and a wreck is the crew's.
export const fits = (id: number) => !bossFish(id) && depthOf(id) !== 5;

// `home`: the part of `pay` that fish of the home waters brought, for the day's haul.
export type Match = { id: number; at: number[]; pay: number; home: number };
// The matches in a crate, the best paid first: which species, the places of its fish, and what they add. All the golden
// ones go with the species that makes the most of them.
export function matches(crate: readonly Crated[]): Match[] {
  const places = (test: (f: Crated) => boolean) => crate.flatMap((f, i) => test(f) ? [i] : []);
  const jokers = places(f => f.gold), kinds = [...new Set(crate.filter(f => !f.gold).map(f => f.id))];
  const match = (id: number, at: number[]): Match => {
    const worth = (places: number[]) => Math.round(TIMES[Math.min(at.length, FULL)]! * places.reduce((sum, i) => sum + crate[i]!.plain, 0));
    return { id, at, pay: worth(at), home: worth(at.filter(i => crate[i]!.id < FIRST)) };
  };
  if (!kinds.length) return jokers.length > 1 ? [match(crate[jokers[0]!]!.id, jokers)] : [];
  const ways = kinds.map(joined => kinds.map(id => match(id, [...places(f => !f.gold && f.id === id), ...(id === joined ? jokers : [])]))
    .filter(({ at }) => at.length > 1).sort((a, b) => b.pay - a.pay));
  const total = (way: Match[]) => way.reduce((sum, { pay }) => sum + pay, 0);
  return ways.reduce((best, way) => total(way) > total(best) ? way : best);
}
export const price = (crate: readonly Crated[]) => matches(crate).reduce((sum, { pay }) => sum + pay, 0);
