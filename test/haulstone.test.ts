import { expect, it } from 'vitest';
import { packBoat, parseBoat, tideAt, type BoatFrame } from '../src/core/haul';
import { derbyAt } from '../src/core/haulderby';
import { drifterAt, VISIT } from '../src/core/hauldrift';
import { emperorAt } from '../src/core/haulemperor';
import { sharkAt } from '../src/core/haulshark';
import { follow, freed, GOLDEN, heave, isClaim, looseAt, OPENS, POSE, SINKS, stoneAt, TUG, wields, worthy, type Claim } from '../src/core/haulstone';
import { calm } from '../src/core/haultune';

const [ann, ben] = ['aaaaaaaaaaa', 'bbbbbbbbbbb'] as const, START = 7, FROM = 301, loose = looseAt(START, 2), at = (since: number) => Math.round(1000 * (FROM + since));

it('the stone comes every twenty minutes, from the sixth on, when nobody else is there, nor a wreck, a fishnado or a derby', () => {
  const from = new Map<number, number>();
  for (let age = 0; age < 4800; age += .5) {
    const it = stoneAt(age);
    if (!it) continue;
    if (!from.has(it.n)) { from.set(it.n, age); expect(it.since).toBeCloseTo(0); }
    expect([drifterAt(age), emperorAt(age), sharkAt(age)], `at ${age}`).toEqual([null, null, null]);
    expect(tideAt(age * 1000, 7).active, `a wreck at ${age}`).toBe(false);
    expect(calm(tideAt(age * 1000, 7).nado), `a fishnado at ${age}`).toBe(true);
    expect(derbyAt(age).left ?? derbyAt(age).call, `a derby at ${age}`).toBeNull();
  }
  expect([...from]).toEqual([[2, 301], [10, 1501], [18, 2701], [26, 3901]]);
  // There is time for whoever is the last to get it out to hold it up, and for the way down.
  expect(SINKS + POSE + 1.5).toBeLessThan(VISIT);
  // And the golden minute is over well before the next derby.
  expect(derbyAt(FROM + SINKS + GOLDEN)).toMatchObject({ left: null, call: null });
});

it('it can come loose at any moment from the seventh second on, and there is always time left to get it out', () => {
  const all = Array.from({ length: 2000 }, (_, i) => looseAt(1766500000000 + i * 977, 2 + 8 * (i % 5)));
  expect(Math.min(...all)).toBeGreaterThanOrEqual(7);
  expect(Math.max(...all)).toBeLessThan(16);
  for (let from = 7; from < 16; from++) expect(all.filter(s => s >= from && s < from + 1).length, `${from} s`).toBeGreaterThan(150);
  expect(16 + 2 * TUG).toBeLessThan(SINKS - TUG);
});

it('whoever tugs before its time tugs in vain, one tug at a time, and nobody tugs once it is out', () => {
  expect(heave(undefined, undefined, FROM + OPENS - .1)).toBeNull();
  const first = heave(undefined, undefined, FROM + OPENS)!;
  expect(first).toBe(at(OPENS));
  expect(heave(first, undefined, FROM + OPENS + TUG - .05)).toBeNull();
  expect(heave(first, undefined, FROM + OPENS + TUG)).toBe(at(OPENS + TUG));
  expect(worthy(at(loose - .1), START)).toBe(false);
  expect(worthy(at(loose + .1), START)).toBe(true);
  expect(worthy(at(SINKS), START)).toBe(false);
  expect(worthy(at(loose + .1) + 100000, START)).toBe(false);
  // As long as it is being tugged at nobody can tell that this was the one.
  const rod: Claim = { at: at(loose + .1), by: ann };
  expect(heave(undefined, rod, rod.at / 1000 + TUG / 2)).not.toBeNull();
  expect(heave(undefined, rod, rod.at / 1000 + TUG)).toBeNull();
  // A clock that is set back a little does not stop anybody for long.
  expect(heave(at(9), undefined, FROM + 5)).toBe(at(5));
});

it('of two who got it out the first one has it, on every app, whatever comes in first', () => {
  const now = at(loose + 1.5), one: Claim = { at: at(loose + .2), by: ben }, two: Claim = { at: at(loose + .5), by: ann }, tie: Claim = { at: one.at, by: ann };
  const all = (...list: (Claim | undefined)[]) => list.reduce((rod, heard) => follow(rod, heard, START, now), undefined);
  expect(all(one, two)).toEqual(one);
  expect(all(two, one)).toEqual(one);
  expect(all(one, tie)).toEqual(tie);
  expect(all(tie, one)).toEqual(tie);
  expect(all(one, undefined)).toEqual(one);
  // One from before its time, or from no visit at all, is nobody's, and nothing else is passed on.
  expect(all({ at: at(loose - .5), by: ann }, two)).toEqual(two);
  expect(all({ at: at(100), by: ann })).toBeUndefined();
  expect(all({ ...one, name: 'x' } as Claim)).toEqual(one);
  // Nor is one from ahead of the clock, until that gets there.
  expect(follow(undefined, one, START, one.at - 5000)).toBeUndefined();
});

it('it is theirs for a minute from when it is out, and then it is nobody\'s', () => {
  const rod: Claim = { at: at(loose + 1), by: ann }, out = rod.at + 1000 * TUG;
  expect([-1, 0, 30000, 1000 * GOLDEN - 1, 1000 * GOLDEN].map(ms => wields(rod, ann, out + ms))).toEqual([false, true, true, true, false]);
  expect(wields(rod, ben, out + 5)).toBe(false);
  expect(wields(undefined, ann, out)).toBe(false);
  expect(freed(rod, out + 2000)).toBeCloseTo(2);
  expect(follow(rod, undefined, START, out + 1000 * GOLDEN - 1)).toEqual(rod);
  expect(follow(rod, rod, START, out + 1000 * GOLDEN)).toBeUndefined();
});

it('a boat brings the last tug and whose the rod is, and one that makes no sense is left out', () => {
  const boat: BoatFrame = { hull: 1, net: 0, cast: false, pin: -1, best: 0, caught: -1, pulling: false, tide: 0, pulls: [] };
  const sent = { ...boat, heave: at(5), rod: { at: at(12), by: ann } };
  expect(parseBoat(packBoat(sent, 1))).toMatchObject({ heave: at(5), rod: { at: at(12), by: ann } });
  for (const rod of [null, 5, {}, { at: -1, by: ann }, { at: 1.5, by: ann }, { at: 1e99, by: ann }, { at: 5, by: '' }, { at: 5, by: 7 }]) {
    expect(isClaim(rod)).toBe(false);
    const f = parseBoat(JSON.stringify({ ...boat, sequence: 1, heave: 'x', rod }))!;
    expect(f).not.toHaveProperty('rod');
    expect(f).not.toHaveProperty('heave');
  }
});
