import { expect, it } from 'vitest';
import { packBoat, parseBoat, type BoatFrame } from '../src/core/haul';
import { acting, BACK, home, isSpotted, isShove, lands, LATE, noticeable, SNEAKS, soaking, SOAKS, SPARED, STARFISH, starred, STARTLED, told } from '../src/core/haulshove';

const [ada, ben] = ['ada', 'ben'].map(name => name.padEnd(11, '_')) as [string, string];

it('whoever is not noticed gets there on tiptoe, shoves and swims home again', () => {
  const at = 50000, there = lands(at);
  expect([acting(at, undefined, at - 1), acting(at, undefined, home(at))]).toEqual([null, null]);
  let before = 0;
  for (let ms = at; ms < there; ms += 50) {
    const { doing, way } = acting(at, undefined, ms)!;
    expect(doing).toBe('sneaking');
    expect(way).toBeGreaterThanOrEqual(before);
    before = way;
  }
  // They have stood still for a moment before that.
  expect([acting(at, undefined, there - 1)!.way, acting(at, undefined, there - 200)!.way]).toEqual([1, 1]);
  expect(acting(at, undefined, there + 100)).toEqual({ doing: 'shoving', way: 1, since: .1 });
  expect(acting(at, undefined, there + 500)).toEqual({ doing: 'leaving', way: 1, since: 0 });
  expect(acting(at, undefined, home(at) - 1)!.way).toBeLessThan(.001);
  expect(home(at) - there).toBe(500 + 1000 * BACK);
});

it('whoever is noticed goes home from where they were, and nobody goes in', () => {
  const at = 50000, seen = at + 2000, far = acting(at, undefined, seen)!.way;
  expect([noticeable(at, at + 599), noticeable(at, at + 600), noticeable(at, lands(at) - 1000 * LATE - 1), noticeable(at, lands(at) - 1000 * LATE)]).toEqual([false, true, true, false]);
  expect(far).toBeGreaterThan(0);
  expect(far).toBeLessThan(1);
  expect(acting(at, seen, seen + 500)).toEqual({ doing: 'startled', way: far, since: .5 });
  expect(acting(at, seen, seen + 1000 * (STARTLED + BACK / 2))!.way).toBeCloseTo(far / 2);
  expect(acting(at, seen, home(at, seen))).toBe(null);
  for (let ms = at; ms < at + 1000 * (SNEAKS + SOAKS + 1); ms += 100) expect(soaking(at, seen, ms)).toBe(null);
});

it('whoever is shoved is in the water for a moment and has a starfish on for a while', () => {
  const at = 50000, there = lands(at);
  expect([soaking(at, undefined, there), soaking(at, undefined, there + 120 + 1000 * SOAKS)]).toEqual([null, null]);
  expect(soaking(at, undefined, there + 1120)).toBeCloseTo(1);
  expect([starred(undefined, there), starred(there, there - 1), starred(there, there), starred(there, there + 1000 * STARFISH)]).toEqual([false, false, true, false]);
  expect([told({ to: ben, at }, at + 1000 * SPARED - 1), told({ to: ben, at }, at + 1000 * SPARED)]).toEqual([true, false]);
  // Everybody has heard of it for as long as there is something to see of it.
  expect(home(at, there)).toBeLessThan(at + 1000 * SPARED);
});

it('a boat brings its mischief along, and what makes no sense is left out without losing the boat', () => {
  const boat: BoatFrame = { hull: 0, net: 0, cast: false, pin: -1, best: 0, caught: -1, pulling: false, tide: 0, pulls: [] };
  const heard = (more: object) => parseBoat(packBoat({ ...boat, ...more } as BoatFrame, 1))!;
  const shove = { to: ben, at: 5000 }, one = { by: ada, at: 5000, seen: 7000 }, spotted = [one, { by: ben, at: 5100, seen: 7300 }];
  expect(isShove(shove) && isSpotted(one)).toBe(true);
  expect(heard({ shove, spotted, dunked: 9400 })).toMatchObject({ shove, spotted, dunked: 9400 });
  for (const off of [one, Array(5).fill(one), [one, null]]) expect(heard({ spotted: off })).toEqual({ ...boat, sequence: 1 });
  for (const off of [null, 5, {}, { to: '?', at: 5 }, { to: ben }, { to: ben, at: -1 }, { to: ben, at: 1.5 }]) expect(heard({ shove: off })).toEqual({ ...boat, sequence: 1 });
  for (const off of [null, 5, {}, { ...one, by: 5 }, { ...one, seen: 4999 }, { ...one, seen: lands(5000) + 1 }, { by: ada, at: 5000 }]) expect(heard({ spotted: [off], dunked: -1 })).toEqual({ ...boat, sequence: 1 });
});
