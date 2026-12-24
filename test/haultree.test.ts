import { expect, it } from 'vitest';
import { packBoat, parseBoat, type BoatFrame } from '../src/core/haul';
import { current, FLY, follow, FULL, hang, isTree, LIT, litAt, share, shining, SHOWN, SUIT, suited, yule, type Tree } from '../src/core/haultree';

const [ada, ben, cem] = ['ada', 'ben', 'cem'].map(name => name.padEnd(11, '_')) as [string, string, string];
const bare: Tree = { from: 0, hung: [] };
const many = (n: number, from = 1000, who = [ada, ben]) => Array.from({ length: n }).reduce<Tree>((tree, _, i) => hang(tree, who[i % who.length]!, i, from + 3000 * i), bare);

it('it is Christmas in the harbour from the first of December until Epiphany', () => {
  const day = (date: string) => Date.parse(date) / 86400000;
  for (const date of ['2026-12-01', '2026-12-24', '2026-12-31', '2027-01-01', '2027-01-06']) expect(yule(day(date)), date).toBe(true);
  for (const date of ['2026-11-30', '2027-01-07', '2027-02-01', '2026-07-24']) expect(yule(day(date)), date).toBe(false);
});

it('a dozen fish light the tree, there is no room for more, and once it was lit for long enough the next one is bare', () => {
  const nearly = many(FULL - 1);
  expect([litAt(nearly), shining(nearly, 1e9)]).toEqual([null, null]);
  expect(current(nearly, 1e9)).toBe(nearly);
  const tree = hang(nearly, ben, 7, 90000), lit = 90000 + 1000 * (SHOWN + FLY), over = lit + 1000 * LIT;
  expect(litAt(tree)).toBe(lit);
  expect([shining(tree, lit - 1), shining(tree, lit), shining(tree, lit + 2500)]).toEqual([null, 0, 2.5]);
  // Neither before it is lit nor while it is.
  for (const now of [90100, lit + 1000, over - 1]) expect(hang(tree, ada, 3, now)).toBe(tree);
  expect(current(tree, over)).toEqual({ from: over, hung: [] });
  expect(hang(tree, ada, 3, over + 500)).toEqual({ from: over, hung: [[ada, over + 500 + 1000 * SHOWN, 3]] });
  expect([share(tree, ada), share(tree, ben), share(tree, cem)]).toEqual([6, 6, 0]);
});

it('by a clock that is behind a fish still hangs on the tree there is, and friends can make sense of it', () => {
  const next: Tree = { from: 90000, hung: [[ada, 91000, 1]] };
  const one = hang(next, ben, 2, 87000), two = hang(hang(one, ben, 3, 87000), ada, 4, 87000);
  expect(one.hung).toEqual([[ben, 90000, 2], [ada, 91000, 1]]);
  expect(two.hung).toEqual([[ben, 90000, 2], [ben, 90001, 3], [ada, 91000, 1], [ada, 91001, 4]]);
  expect(isTree(one) && isTree(two)).toBe(true);
});

it('friends who hang fish at once have all of them on the tree, whoever hears whom first, and light it at the same moment', () => {
  const same = many(10), now = 60000;
  const a = hang(hang(same, ada, 1, now), ada, 2, now + 400), b = hang(hang(same, ben, 3, now + 100), ben, 4, now + 200), c = hang(same, cem, 5, now + 50);
  const later = now + 700, one = follow(follow(a, b, later), c, later), other = follow(follow(c, b, later), a, later);
  expect(one).toEqual(other);
  expect(one.hung).toHaveLength(FULL);
  // The first dozen of them.
  expect(one.hung.slice(10).map(([by, , id]) => [by, id])).toEqual([[ada, 1], [cem, 5]]);
  expect(litAt(one)).toBe(now + 50 + 1000 * (SHOWN + FLY));
  // Nothing new to hear changes nothing.
  expect(follow(one, a, later)).toEqual(one);
  expect(follow(one, undefined, later)).toBe(one);
});

it('a friend who was away brings fish that light the tree earlier than it was, and nobody has a present for the same fish twice', () => {
  const every = (by: string, from: number) => (tree: Tree) => Array.from({ length: 6 }).reduce<Tree>((t, _, i) => hang(t, by, i, from + 25000 * i), tree);
  const here = every(ben, 13000)(every(ada, 5000)(bare)), away = every(cem, 9000)(bare), lit = litAt(here)!;
  const paid = here.hung.findLast(([by]) => by === ada)![1];
  expect([share(here, ada), share(here, ada, paid)]).toEqual([6, 0]);
  const both = follow(here, away, lit + 5000);
  expect([share(both, ada), share(both, ada, paid)]).toEqual([4, 0]);
  // By then it is long over, and one on the next tree counts.
  const next = hang(both, ada, 1, lit + 6000);
  expect(litAt(both)! + 1000 * LIT).toBeLessThan(lit);
  expect([next.hung.length, share(next, ada, paid)]).toEqual([1, 1]);
});

it('whoever comes later has the tree there is, and what is long over or still to come by another clock does not count', () => {
  const old = many(FULL), over = litAt(old)! + 1000 * LIT, next = hang(old, cem, 9, over + 1000);
  expect(follow(bare, old, 50000)).toEqual(old);
  expect(follow(old, next, over + 1200)).toEqual(next);
  expect(follow(next, old, over + 1200)).toBe(next);
  // A friend who has slept through it still sends the one before.
  expect(follow(bare, old, over + 5)).toEqual({ from: over, hung: [] });
  expect(follow(next, { from: over + 60000, hung: [] }, over + 1200)).toBe(next);
  expect(follow(next, { from: over, hung: [...next.hung, [ada, over + 99000, 1]] }, over + 1200)).toBe(next);
});

it('whoever got a present is Santa Claus for a while', () => {
  expect([suited(undefined, 5000), suited(6000, 5000), suited(5000, 5000), suited(5000, 4999 + 1000 * SUIT), suited(5000, 5000 + 1000 * SUIT)]).toEqual([false, false, true, true, false]);
});

it('a boat brings the tree along, and one that makes no sense is left out without losing the boat', () => {
  const boat: BoatFrame = { hull: 0, net: 0, cast: false, pin: -1, best: 0, caught: -1, pulling: false, tide: 0, pulls: [] };
  const heard = (more: object) => parseBoat(packBoat({ ...boat, ...more } as BoatFrame, 1))!;
  const tree = many(FULL);
  expect(isTree(tree) && isTree(bare)).toBe(true);
  expect(heard({ tree, santa: 5 })).toMatchObject({ tree, santa: 5 });
  // A long evening in the room's milliseconds, all of them golden: it leaves plenty of room in a frame.
  expect(JSON.stringify(many(FULL, 80000000)).length).toBeLessThan(500);
  const [first, second] = tree.hung as [Tree['hung'][number], Tree['hung'][number]];
  for (const off of [null, 5, {}, { from: -1, hung: [] }, { from: 0 }, { from: 0, hung: {} }, { from: 0, hung: [5] }, { from: 0, hung: [[ada, 5]] }, { from: 0, hung: [['?', 5, 1]] },
    { from: 9, hung: [[ada, 5, 1]] }, { from: 0, hung: [[ada, 5.5, 1]] }, { from: 0, hung: [[ada, 5, -2]] }, { from: 0, hung: [[ada, 5, 9999]] }, { from: 0, hung: [[ada, 5, 1.5]] },
    { from: 0, hung: [second, first] }, { from: 0, hung: [first, first] }, { from: 0, hung: [...tree.hung, [ada, 9e9, 1]] }]) {
    expect(isTree(off), JSON.stringify(off)).toBe(false);
    expect(heard({ tree: off, santa: -1 })).toEqual({ ...boat, sequence: 1 });
  }
});
