import { expect, it } from 'vitest';
import { packBoat, parseBoat, tideAt, type BoatFrame } from '../src/core/haul';
import { comingUp, DRIFTERS, drifterAt, FALL, FLIGHT, FULL, isPile, pilewatch, toppled, toss, VISIT, type Pile } from '../src/core/hauldrift';
import { derbyAt } from '../src/core/haulderby';

it('a drifter comes by every couple of minutes, each in turn, never while a wreck or a derby has everyone busy', () => {
  const visits = new Map<number, { kind: number; from: number; to: number }>();
  for (let age = 0; age < 3000; age += .25) {
    const d = drifterAt(age);
    if (!d) continue;
    expect(d.across).toBeGreaterThanOrEqual(0);
    expect(d.across).toBeLessThan(1);
    const seen = visits.get(d.n) ?? { kind: d.kind, from: age, to: age };
    expect(d.kind).toBe(seen.kind);
    visits.set(d.n, { ...seen, to: age });
    expect(tideAt(age * 1000, 7).active, `a wreck at ${age}`).toBe(false);
    const derby = derbyAt(age);
    expect(derby.left ?? derby.call, `a derby at ${age}`).toBeNull();
  }
  const all = [...visits.values()];
  // Nobody in the first minute and a half, and then two in every five, but for the shark, the Emperor and the golden rod.
  expect(all[0]!.from).toBeGreaterThan(90);
  expect(all.map(v => v.from)).toEqual([101, 701, 901, 1301, 1901, 2101, 2501]);
  expect(all.map(v => v.kind).slice(0, 5)).toEqual([0, 1, 2, 3, 0]);
  for (const { from, to } of all) expect(to - from).toBeCloseTo(VISIT, 0);
  expect(drifterAt(-1)).toBeNull();
});

it('knows who comes next, for the scene to have them ready', () => {
  for (let age = 0; age < 1300; age += 3.7) {
    let at = age;
    while (!drifterAt(at)) at += .1;
    expect(comingUp(age), `at ${age}`).toBe(drifterAt(at)!.kind);
  }
});

it('what they toss piles up on a head, one at a time, until one too many brings it all down', () => {
  const ago = pilewatch();
  let pile: Pile | null = null, age = 110;
  const next = (kind: number, at: number) => toss(pile, ago('a', pile, at), kind, at);
  for (let n = 1; n <= FULL; n++) {
    pile = next(n % 4, age)!;
    expect(pile.on).toHaveLength(n);
    // The next has to wait for this one to land.
    expect(next(0, age + FLIGHT / 2)).toBeNull();
    age += FLIGHT + .01;
    expect(toppled(pile.on, 1000)).toBe(false);
  }
  expect(pile!.on).toEqual([1, 2, 3, 0]);
  pile = next(2, age)!;
  expect(pile.on).toHaveLength(FULL + 1);
  expect(toppled(pile.on, FLIGHT + FALL / 2)).toBe(false);
  expect(next(1, age + FLIGHT + FALL / 2)).toBeNull();
  expect(toppled(pile.on, FLIGHT + FALL)).toBe(true);
  // And it starts again from the bottom.
  expect(next(1, age + FLIGHT + FALL + .01)!.on).toEqual([1]);
});

it('a room clock that is set back throws nothing again and brings back no pile that came down', () => {
  const ago = pilewatch(), one: Pile = { on: [3], at: 114000 }, all: Pile = { on: [0, 0, 0, 0, 0], at: 114000 };
  expect(ago('a', one, 114.5)).toBeCloseTo(.5);
  expect([116.2, 113.5, 111, 112, 114.5, 116.2].map(age => Math.round(10 * ago('a', one, age)) / 10)).toEqual([2.2, 2.2, Infinity, Infinity, Infinity, Infinity]);
  expect(toppled(all.on, ago('b', all, 116.2))).toBe(true);
  for (const age of [113.5, 111, 112, 114.5, 120]) expect(toppled(all.on, ago('b', all, age)), `at ${age}`).toBe(true);
  // The next one can be tossed at once, and is in the air like any other.
  const next = toss(one, ago('a', one, 112), 1, 112)!;
  expect(next.on).toEqual([3, 1]);
  expect(ago('a', next, 112.4)).toBeCloseTo(.4);
  // A friend whose clock is well ahead: theirs is there at once, and stays.
  expect([100, 113, 114.2].map(age => ago('c', one, age))).toEqual([Infinity, Infinity, Infinity]);
  // Nothing on it any more, or never.
  expect(ago('a', undefined, 113)).toBe(Infinity);
});

it('a pile travels with the boat, and one this app cannot draw leaves the boat as it is', () => {
  const boat: BoatFrame = { hull: 0, net: 0, cast: false, pin: -1, best: 0, caught: -1, pulling: false, tide: 0, pulls: [] };
  const read = (pile: unknown) => parseBoat(packBoat({ ...boat, pile: pile as Pile }, 1));
  expect(read({ on: [0, 3, 3], at: 5000 })!.pile).toEqual({ on: [0, 3, 3], at: 5000 });
  expect(read(undefined)!.pile).toBeUndefined();
  for (const wrong of [null, 3, {}, { on: [], at: 1 }, { on: [DRIFTERS.length], at: 1 }, { on: [-1], at: 1 }, { on: [.5], at: 1 }, { on: [1], at: -1 }, { on: [1], at: 'x' },
    { on: Array(FULL + 2).fill(1), at: 1 }, { on: 'abc', at: 1 }]) {
    expect(isPile(wrong)).toBe(false);
    const f = read(wrong);
    expect(f).not.toBeNull();
    expect(f!.pile).toBeUndefined();
  }
});
