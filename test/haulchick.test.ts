import { expect, it } from 'vitest';
import { packBoat, parseBoat, type BoatFrame } from '../src/core/haul';
import { asleep, blinks, growth, HATCH, inShell, isChick, isEgg, type Chick } from '../src/core/haulchick';

it('an egg hatches on the third catch, wears its shell for a while, and grows with every bite without ever growing up', () => {
  expect([0, 1, 2, 3, 4].map(isEgg)).toEqual([true, true, true, false, false]);
  expect([0, 2, 3, 24, 25, 9999].map(inShell)).toEqual([false, false, true, true, false, false]);
  expect([0, HATCH, 9999].map(growth)).toEqual([0, 0, 1]);
  for (let fed = HATCH; fed < 150; fed++) expect(growth(fed + 1)).toBeGreaterThan(growth(fed));
  // The first bites show the most.
  expect(growth(HATCH + 10)).toBeGreaterThan(.25);
});

it('it sleeps at night, unless it was just fed or stroked, and blinks now and then by day', () => {
  expect(asleep(-1, Infinity)).toBe(true);
  expect(asleep(-1, 60)).toBe(true);
  expect(asleep(-1, 3)).toBe(false);
  expect(asleep(1, Infinity)).toBe(false);
  expect(asleep(0, Infinity)).toBe(false);
  let shut = 0;
  for (let t = 0; t < 93; t += .01) shut += Number(blinks(t));
  expect(shut / 9300).toBeGreaterThan(.03);
  expect(shut / 9300).toBeLessThan(.08);
});

it('a chick travels with the boat, and one this app cannot read leaves the boat as it is', () => {
  const boat: BoatFrame = { hull: 0, net: 0, cast: false, pin: -1, best: 0, caught: -1, pulling: false, tide: 0, pulls: [] };
  const read = (chick: unknown) => parseBoat(packBoat({ ...boat, chick: chick as Chick }, 1));
  expect(read({ fed: 0 })!.chick).toEqual({ fed: 0 });
  expect(read({ fed: 41, pet: 5000 })!.chick).toEqual({ fed: 41, pet: 5000 });
  expect(read(undefined)!.chick).toBeUndefined();
  for (const wrong of [null, 3, 'x', {}, { fed: -1 }, { fed: 1.5 }, { fed: 10000 }, { fed: '3' }, { fed: 3, pet: -1 }, { fed: 3, pet: null }]) {
    expect(isChick(wrong)).toBe(false);
    const f = read(wrong);
    expect(f).not.toBeNull();
    expect(f!.chick).toBeUndefined();
  }
});
