import { expect, it } from 'vitest';
import { packBoat, parseBoat, type BoatFrame, tideAt } from '../src/core/haul';
import { AIRS, COMES, crestAt, DAZED, FAIR, graded, isLeap, LASTS, leaping, OPENS, rise, SHUTS, SPOT_ON, told, waveAt, worth } from '../src/core/haulwave';
import { visitAt } from '../src/core/hauldrift';
import { derbyAt } from '../src/core/haulderby';

it('the big wave comes about every other minute, and never into a derby, a fishnado, a wreck or a visit', () => {
  for (const start of [0, 1234567, 1766543210000]) {
    const seen = new Map<number, number>();
    for (let age = 0; age < 3600; age += .5) {
      const wave = waveAt(age, start);
      if (!wave) continue;
      seen.set(wave.n, (seen.get(wave.n) ?? 0) + .5);
      expect(wave.since).toBeCloseTo((age - 80) % 100);
      const tide = tideAt(1000 * age, start), derby = derbyAt(age);
      expect(tide.active || tide.nado !== null || derby.left !== null || derby.call !== null || visitAt(age)).toBeFalsy();
    }
    // All of each, and enough of them.
    expect([...seen.values()].every(s => s === LASTS)).toBe(true);
    expect(seen.size).toBeGreaterThan(9);
    expect(seen.size).toBeLessThan(25);
  }
  expect(waveAt(-1, 0)).toBe(null);
});

it('it rises on its way in, is under my boat after `COMES` seconds, and is past the harbour and lower when it is over', () => {
  const at = (since: number) => rise(0, -.5, crestAt(since));
  expect(crestAt(0).high).toBe(0);
  expect(Math.abs(at(0))).toBeLessThan(.001);
  const heights = Array.from({ length: 101 }, (_, i) => at(i / 10));
  const top = heights.indexOf(Math.max(...heights)) / 10;
  expect(Math.abs(top - COMES)).toBeLessThan(SPOT_ON);
  expect(at(COMES)).toBeGreaterThan(2);
  // There is a hollow in front of it, it is as good as gone in the end, and nothing jumps in between.
  expect(Math.min(...heights)).toBeLessThan(-.2);
  expect(at(LASTS)).toBeLessThan(.02);
  for (let since = 0; since < LASTS; since += .02) expect(Math.abs(at(since + .02) - at(since))).toBeLessThan(.25);
  // Friends further out have it earlier.
  const theirs = (since: number) => rise(3, -7, crestAt(since));
  expect(theirs(COMES - .8)).toBeGreaterThan(theirs(COMES));
});

it('the nearer to the top the leap, the better: it has to be right there to be worth something', () => {
  expect([0, SPOT_ON, -SPOT_ON, .2, FAIR, -FAIR, .4, -.4, -OPENS, SHUTS].map(graded)).toEqual([2, 2, 2, 1, 1, 1, 0, 0, 0, 0]);
  expect(worth(0, 7)).toBe(0);
  expect(worth(2, 0)).toBeGreaterThan(worth(1, 0));
  expect(worth(1, 2)).toBe(2 * worth(1, 0));
});

it('a leap takes as long as it is good, and whoever falls flat lies there for a moment', () => {
  const at = 50000;
  for (const good of [0, 1, 2] as const) {
    const leap = { n: 3, at, good }, air = 1000 * AIRS[good];
    expect(leaping(leap, at - 1)).toBe(null);
    expect(leaping(leap, at)).toEqual({ good, air: 0, down: 0 });
    expect(leaping(leap, at + air / 2)!.air).toBeCloseTo(.5);
    if (good) expect(leaping(leap, at + air)).toBe(null);
    else {
      expect(leaping(leap, at + air + 500 * DAZED)).toEqual({ good, air: 1, down: expect.closeTo(.5) });
      expect(leaping(leap, at + air + 1000 * DAZED + 1)).toBe(null);
    }
    expect(told(leap, at + air)).toBe(true);
    expect(told(leap, at + 6000)).toBe(false);
  }
});

it('friends are told of a leap, and one that is none is left out', () => {
  const boat: BoatFrame = { hull: 0, net: 0, cast: false, pin: -1, best: 0, caught: -1, pulling: false, tide: 0, pulls: [] };
  const leap = { n: 3, at: 50000, good: 2 as const };
  expect(isLeap(leap)).toBe(true);
  expect(parseBoat(packBoat({ ...boat, leap }, 1))?.leap).toEqual(leap);
  for (const bad of [null, 7, {}, { ...leap, n: -1 }, { ...leap, at: .5 }, { ...leap, good: 3 }, { ...leap, good: '2' }]) {
    expect(isLeap(bad)).toBe(false);
    const frame = parseBoat(packBoat({ ...boat, leap: bad as never }, 1));
    expect(frame).not.toBe(null);
    expect(frame!.leap).toBe(undefined);
  }
});
