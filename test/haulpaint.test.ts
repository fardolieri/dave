import { expect, it } from 'vitest';
import { parseBoat } from '../src/core/haul';
import { HUES, isCoat, isFling, lacks, rainbow, RAINBOW, splat, washed, type Coat } from '../src/core/haulpaint';

it('a boat takes every colour once, and all six are a rainbow until it is washed off', () => {
  let coat: Coat = [];
  for (const hue of [3, 0, 5, 0, 1, 4]) coat = splat(coat, hue, 1000 + hue);
  expect(coat).toEqual([[3, 1003], [0, 1000], [5, 1005], [1, 1001], [4, 1004]]);
  expect([lacks(coat, 0), lacks(coat, 2), lacks(undefined, 2)]).toEqual([false, true, false]);
  expect(rainbow(coat, 5000)).toBeNull();
  coat = splat(coat, 2, 9000);
  expect(HUES.every((_, hue) => !lacks(coat, hue))).toBe(true);
  // The last blob is still in the air at first.
  expect([8999, 9000, 9000 + 1000 * RAINBOW - 500, 9000 + 1000 * RAINBOW].map(now => rainbow(coat, now))).toEqual([null, 0, RAINBOW - .5, null]);
  expect([8000, 9000, 9000 + 1000 * RAINBOW].map(now => washed(coat, now))).toEqual([false, false, true]);
  expect([washed([], 1e9), rainbow([], 1e9), rainbow(undefined, 1e9)]).toEqual([false, null, null]);
});

it('paint that cannot be read is left out, and the boat sails on', () => {
  expect([[], [[5, 0], [0, 12]]].every(isCoat)).toBe(true);
  expect([null, {}, [[6, 1]], [[1, 1], [1, 2]], [[-1, 1]], [[.5, 1]], [[1, -1]], [[1]], ['red'], [1, 2]].some(isCoat)).toBe(false);
  expect(isFling({ to: 'x', hue: 2, at: 5 })).toBe(true);
  expect([null, { to: 1, hue: 2, at: 5 }, { to: 'x', hue: 9, at: 5 }, { to: 'x', hue: 2, at: 5.5 }].some(isFling)).toBe(false);
  const boat = { hull: 0, net: 0, cast: false, pin: -1, best: 0, caught: -1, tide: 0, pulls: [], pulling: false };
  const read = (more: object) => parseBoat(JSON.stringify({ ...boat, ...more }));
  expect(read({ coat: [[9, 1]], fling: { to: 'nobody', hue: 1, at: 1 } })).toEqual(boat);
  expect(read({ coat: [[1, 4], [4, 7]] })).toEqual({ ...boat, coat: [[1, 4], [4, 7]] });
});
