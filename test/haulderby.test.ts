import { expect, it } from 'vitest';
import { CALL, derbyAt, EVERY, GRACE, LASTS, OPENS, points, score, scoreboard, standings, type Entry } from '../src/core/haulderby';
import { packBoat, parseBoat, SPECIES, tideAt, type BoatFrame } from '../src/core/haul';

it('HAUL’s derby comes round every five minutes, counted down, in the quiet water between two wrecks', () => {
  let begun = 0;
  for (let age = 0; age < 3 * EVERY; age += .5) {
    const { n, left, call, settled } = derbyAt(age);
    if (left !== null || call !== null) expect(tideAt(age * 1000, 0).active).toBe(false);
    if (n > begun) {
      begun = n;
      expect(age).toBe(OPENS + (n - 1) * EVERY);
      expect(left).toBe(LASTS);
    }
    expect(n).toBe(begun);
    // Never two of them at once, and no result before the last catches have reached everyone.
    expect([left !== null, call !== null, settled].filter(Boolean).length).toBeLessThanOrEqual(settled && call !== null ? 2 : 1);
  }
  expect(begun).toBe(3);
  expect(derbyAt(OPENS - CALL - .1)).toMatchObject({ n: 0, left: null, call: null, settled: false });
  expect(derbyAt(OPENS - 2)).toMatchObject({ n: 0, left: null, call: 2, settled: false });
  expect(derbyAt(OPENS + LASTS + GRACE / 2)).toMatchObject({ n: 1, left: null, settled: false });
  expect(derbyAt(OPENS + LASTS + GRACE)).toMatchObject({ n: 1, left: null, settled: true });
});

it('a catch counts for how rare it is, not for the water it came from', () => {
  for (let tier = 0; tier < 5; tier++) {
    const worth = [0, 1, 2, 3, 4].map(water => points({ id: 5 * water + tier, gold: false }));
    expect(new Set(worth).size).toBe(1);
    if (tier) expect(worth[0]).toBeGreaterThan(points({ id: tier - 1, gold: false }));
  }
  expect(points({ id: 0, gold: true })).toBe(2);
  expect(points({ id: 0, gold: false }, true)).toBe(2);
  // A wreck is everyone's. Everything else there is to land counts.
  for (let id = 0; id < SPECIES.length; id++) expect(points({ id, gold: false }) > 0).toBe(id < 25 || id >= 30);
});

it('everyone sees the same standings: the most points, and of as many the first to have them', () => {
  const bob = score(score(null, 2, 4, 1000), 2, 3, 5000);
  expect(bob).toEqual({ n: 2, points: 7, at: 5000 });
  // The next derby starts from nothing.
  expect(score(bob, 3, 1, 9000)).toEqual({ n: 3, points: 1, at: 9000 });
  const boats = [['a', { n: 2, points: 7, at: 6000 }], ['b', bob], ['c', { n: 1, points: 99, at: 1 }], ['d', undefined], ['e', { n: 2, points: 9, at: 9000 }]] as const;
  expect(standings(boats, 2).map(({ key }) => key)).toEqual(['e', 'b', 'a']);
  expect(standings([...boats].reverse(), 2)).toEqual(standings(boats, 2));
});

// One screen from second to second: what `boats` says is there, and every result it hands out.
function watch(from: number, to: number, boats: (age: number) => Record<string, number | undefined>, read = scoreboard()) {
  const results: string[][] = [], crowns = new Map<number, string | undefined>();
  for (let age = from; age < to; age++) {
    const n = derbyAt(age).n;
    const { first, result } = read(age, new Map(Object.entries(boats(age)).map(([key, points]) => [key, points ? { n, points, at: points } satisfies Entry : undefined])));
    if (result) results.push(result.map(({ key }) => key));
    crowns.set(age, first);
  }
  return { results, crowns };
}
const END = OPENS + LASTS, TOLD = END + GRACE;

it('the result is told once, and the winner stays it until the next derby, also after going home', () => {
  const { results, crowns } = watch(0, OPENS + EVERY + 10, age => age < OPENS + 9 || derbyAt(age).n > 1 ? { me: 0, bob: 0 }
    : age < TOLD + 7 ? { me: 3, bob: 20 } : { me: 3 });
  expect(results).toEqual([['bob', 'me']]);
  expect(crowns.get(OPENS + 5)).toBeUndefined();
  expect(crowns.get(OPENS + 20)).toBe('bob');
  expect(crowns.get(OPENS + EVERY - 1)).toBe('bob');
  expect(crowns.get(OPENS + EVERY)).toBeUndefined();
});

it('who leaves before the end is out of the derby, and who leaves after it is not', () => {
  const gone = (at: number) => watch(OPENS, TOLD + 5, age => age < at ? { me: 3, bob: 20, cleo: 2 } : { me: 3, cleo: 2 }).results;
  expect(gone(END - 3)).toEqual([['me', 'cleo']]);
  expect(gone(END + 1)).toEqual([['bob', 'me', 'cleo']]);
});

it('there is nothing to win for one alone at the end, for one who came later, or without a catch', () => {
  expect(watch(OPENS, TOLD + 5, () => ({ me: 9 })).results).toEqual([]);
  expect(watch(OPENS, TOLD + 5, age => age < END - 3 ? { me: 9, bob: 2 } : { me: 9 }).results).toEqual([]);
  expect(watch(OPENS, TOLD + 5, () => ({ me: 0, bob: 0 })).results).toEqual([]);
  // Nor for one who slept from before the end until after it.
  const slept = scoreboard();
  expect(watch(OPENS, OPENS + 15, () => ({ me: 9, bob: 2 }), slept).results).toEqual([]);
  expect(watch(TOLD + 90, TOLD + 95, () => ({ me: 9, bob: 2 }), slept).results).toEqual([]);
  const late = watch(TOLD + 10, TOLD + 20, age => age < TOLD + 12 ? { me: 0 } : { me: 0, bob: 5 });
  expect(late.results).toEqual([]);
  // But the crown is over the right head as soon as that boat is heard of.
  expect(late.crowns.get(TOLD + 13)).toBe('bob');
});

it('a last catch in the last moment counts, and a clock that jumps back hands out no second cup', () => {
  const read = scoreboard();
  expect(watch(OPENS, TOLD + 5, age => ({ me: age > END ? 4 : 0, bob: 0 }), read).results).toEqual([['me']]);
  expect(watch(OPENS + 30, TOLD + 5, () => ({ me: 4, bob: 0 }), read).results).toEqual([]);
  expect(watch(OPENS + EVERY, TOLD + EVERY + 5, () => ({ me: 4, bob: 0 }), read).results).toEqual([['me']]);
});

it('the derby reaches a friend with the boat, and one that cannot be read leaves the boat there without it', () => {
  const boat: BoatFrame = { hull: 1, net: 0, cast: false, pin: -1, best: 0, caught: -1, pulling: false, tide: 0, pulls: [] };
  expect(parseBoat(packBoat({ ...boat, derby: { n: 1, points: 7, at: 180000 }, cups: 3 }, 1))).toMatchObject({ derby: { n: 1, points: 7, at: 180000 }, cups: 3 });
  // None won yet, but racing.
  expect(parseBoat(packBoat({ ...boat, cups: 0 }, 1))!.cups).toBe(0);
  for (const derby of [null, 7, {}, { n: 0, points: 1, at: 1 }, { n: 1, points: 0, at: 1 }, { n: 1, points: 1.5, at: 1 }, { n: 1, points: 1, at: -1 }, { n: '1', points: 1, at: 1 }]) {
    const heard = parseBoat(JSON.stringify({ ...boat, derby, cups: -1 }))!;
    expect(heard.hull).toBe(1);
    expect(heard.derby).toBeUndefined();
    expect(heard.cups).toBeUndefined();
  }
});
