import { expect, it } from 'vitest';
import { parseBoat } from '../src/core/haul';
import { calm } from '../src/core/haultune';
import { CAPE, caped, CATCH, ENOUGH, FLIGHT, HOLD, holds, HOME, isGrab, isWhacks, past, release, RISE, scene, whacked, type Whacks } from '../src/core/haulhero';

const [ann, ben, cem] = ['aaaaaaaaaaa', 'bbbbbbbbbbb', 'ccccccccccc'] as const, at = 5000;
const by = (...hits: [string, number][]): [string, Whacks][] => hits.map(([who, n]) => [who, { to: ann, at, n }]);

it('everybody’s whacks count together, and whoever hit it most is the hero', () => {
  expect(whacked({ at }, ann, [...by([ann, 3], [ben, 4]), [cem, { to: ben, at, n: 5 }], [cem, { to: ann, at: 1, n: 5 }], [cem, undefined]]).n).toBe(7);
  expect(release({ at }, ann, by([ann, ENOUGH - 1]), 7000)).toEqual({ at });
  expect(release({ at }, ann, by([ann, 4], [ben, ENOUGH - 4]), 7000)).toEqual({ at, freed: 7250, by: ben });
  // On a tie every app names the same one.
  expect(release({ at }, ann, by([cem, 5], [ben, 5]), 7000).by).toBe(ben);
  expect(release({ at }, ann, by([ben, 5], [cem, 5]), 7000).by).toBe(ben);
  // It lets go once, and not when it has gone.
  const free = release({ at }, ann, by([ben, ENOUGH]), 7000);
  expect(release(free, ann, by([ben, ENOUGH], [cem, 40]), 7100)).toBe(free);
  expect(release({ at }, ann, by([ben, 40]), at + 1000 * HOLD)).toEqual({ at });
});

it('the octopus comes up, holds on and sinks, and the hero has the chick for the middle of the flight', () => {
  const grab = { at }, free = { at, freed: 9000, by: ben }, on = (f: number) => 9000 + 1000 * FLIGHT * f;
  expect([at - 1, at, at + 1000 * HOLD - 1, at + 1000 * HOLD].map(now => holds(grab, now))).toEqual([false, true, true, false]);
  expect(scene(grab, at + 500 * RISE).up).toBeCloseTo(.5);
  expect(scene(grab, at + 8000)).toEqual({ up: 1, flight: null, away: true });
  // Bored, it puts the chick back and nobody flies.
  expect(scene(grab, at + 1000 * HOLD + 400)).toMatchObject({ flight: null, away: true });
  expect(scene(grab, at + 1000 * HOLD + 900)).toEqual({ up: 0, flight: null, away: false });
  expect(holds(free, 9000)).toBe(false);
  expect(scene(free, on(CATCH))).toMatchObject({ up: 0, away: true });
  expect(scene(free, on(HOME) + 1)).toMatchObject({ away: false });
  expect(scene(free, on(HOME) + 1).flight).toBeCloseTo(HOME, 2);
  expect(scene(free, on(1))).toEqual({ up: 0, flight: null, away: false });
  expect([past(free, on(1)), past(free, on(1) + 600)]).toEqual([false, true]);
  // All of it fits before a fishnado that is not near enough to keep it from starting.
  expect(calm(-(HOLD + FLIGHT))).toBe(false);
  expect([undefined, at + 1, at, at - 1000 * CAPE].map(since => caped(since, at))).toEqual([false, false, true, false]);
});

it('a grab that cannot be read is left out, and the boat sails on', () => {
  expect([{ at }, { at, freed: at + 9, by: ben }, { at, freed: at }].every(isGrab)).toBe(true);
  expect([null, {}, { at: -1 }, { at, by: ben }, { at, freed: at - 1 }, { at, freed: at + 1000 * HOLD + 1 }, { at, freed: at, by: 'me' }].some(isGrab)).toBe(false);
  expect(isWhacks({ to: ben, at, n: 3 })).toBe(true);
  expect([null, { to: 'x', at, n: 1 }, { to: ben, at, n: -1 }, { to: ben, at, n: 1000 }, { to: ben, n: 1 }].some(isWhacks)).toBe(false);
  const boat = { hull: 0, net: 0, cast: false, pin: -1, best: 0, caught: -1, tide: 0, pulls: [], pulling: false };
  expect(parseBoat(JSON.stringify({ ...boat, grab: { at: 'now' }, whacks: 3, hero: -4 }))).toEqual(boat);
  const good = { ...boat, grab: { at }, whacks: { to: ben, at, n: 3 }, hero: 77 };
  expect(parseBoat(JSON.stringify(good))).toEqual(good);
});
