// The Christmas tree: from the first of December until Epiphany it floats in everyone's harbour, and every fish that anybody
// lands hops onto it and hangs there as a bauble. Once it is full its star comes down and it lights up, and whoever has a
// fish on it finds a present under it. After a while the fish jump back into the sea, and it is trimmed anew.
import { SPECIES } from './haul';
import { isWho } from './rounds';

// `day`: the voyage's (core/haulday.ts).
export function yule(day: number) {
  const date = new Date(day * 86400000), month = date.getUTCMonth();
  return month === 11 || month === 0 && date.getUTCDate() <= 6;
}

// How many it holds.
export const FULL = 12;
// In seconds: until a fish that was landed sets off for it, how long it flies, how long the tree is lit, from when on the
// presents are under it, and how long before the end one that nobody opened opens itself.
export const SHOWN = 1.5, FLY = 1.1, LIT = 45, DROPPED = 2.2, LATE = 5;
// How long a present takes from the tree to its skipper, and how long they are Santa Claus after that.
export const HOPS = .6, SUIT = 300;

// Whose, when it sets off, in the room's ms, and what: a species, or -1 for any golden one.
export type Bauble = [by: string, at: number, id: number];
// `from`: since when it is this tree, bare at first, in the room's ms.
export type Tree = { from: number; hung: Bauble[] };

const first = (a: Bauble, b: Bauble) => a[1] - b[1] || (a[0] < b[0] ? -1 : Number(a[0] > b[0]));
// Since when the lights are on, in the room's ms. Null: it is not full yet.
export const litAt = ({ hung }: Tree) => hung.length < FULL ? null : hung[FULL - 1]![1] + 1000 * FLY;
// The tree there is at `now`: this one, or the next, once this one has been lit for long enough.
export function current(tree: Tree, now: number): Tree {
  const lit = litAt(tree);
  return lit === null || now < lit + 1000 * LIT ? tree : { from: lit + 1000 * LIT, hung: [] };
}
// For how long it has been lit, in seconds. Null: not yet.
export function shining(tree: Tree, now: number) {
  const lit = litAt(tree);
  return lit === null || now < lit ? null : (now - lit) / 1000;
}

// One more fish on it, unless it is full. By a clock that is behind it still comes after the tree and after their one before.
export function hang(tree: Tree, by: string, id: number, now: number): Tree {
  const it = current(tree, now), before = it.hung.findLast(([who]) => who === by);
  const at = Math.max(it.from, Math.round(now + 1000 * SHOWN), before ? before[1] + 1 : 0);
  return it.hung.length < FULL ? { from: it.from, hung: [...it.hung, [by, at, id] as Bauble].sort(first) } : it;
}
// Everybody passes on the whole tree, so whoever comes later has it too. It is full with the first dozen that anybody
// knows of, and of two trees the later one counts.
export function follow(mine: Tree, heard: Tree | undefined, now: number): Tree {
  const a = current(mine, now);
  // Not one by a clock that is not the room's.
  const ahead = now + 1000 * SHOWN + 2000;
  if (!heard || heard.from > ahead || heard.hung.some(([, at]) => at > ahead)) return a;
  const b = current(heard, now);
  if (a.from !== b.from) return a.from > b.from ? a : { from: b.from, hung: b.hung };
  const more = b.hung.filter(([by, at]) => !a.hung.some(([who, when]) => who === by && when === at));
  return more.length ? { from: a.from, hung: [...a.hung, ...more].sort(first).slice(0, FULL) } : a;
}
// How many of the fish on it are `who`'s, or of those that set off after `paid`.
export const share = ({ hung }: Tree, who: string, paid = -1) => hung.filter(([by, at]) => by === who && at > paid).length;
// Whether whoever got a present at `at`, in the room's ms, is still in what was in it.
export const suited = (at: number | undefined, now: number) => at !== undefined && now >= at && now < at + 1000 * SUIT;

const whole = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 0;
export function isTree(t: unknown): t is Tree {
  const { from, hung } = (t ?? {}) as Partial<Tree>;
  return whole(from) && Array.isArray(hung) && hung.length <= FULL && hung.every((b, i) => Array.isArray(b) && b.length === 3 && isWho(b[0]) && whole(b[1])
    && b[1] >= from && Number.isInteger(b[2]) && b[2] >= -1 && b[2] < SPECIES.length && (!i || first(hung[i - 1]!, b) < 0));
}
