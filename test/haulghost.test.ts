import { expect, it } from 'vitest';
import { BOO, comes, CREEPS, dropped, eerie, FLEES, FROM, gone, hides, isHaunt, LOOKS, looking, nightOf, reaches, SHEET, sheeted, spooking, UNTIL } from '../src/core/haulghost';
import { mistAt, packBoat, parseBoat, sunAt, type BoatFrame } from '../src/core/haul';

it('a ghost sets off in the mist late in the night, once at most, and the mist is still up as it arrives', () => {
  for (let n = 0; n < 5; n++) for (let roll = 0; roll < 1; roll += .09) {
    const at = comes(260 * n + 10, roll);
    expect(nightOf(at)).toBe(n);
    expect(at - 260 * n).toBeGreaterThanOrEqual(FROM);
    expect(at - 260 * n).toBeLessThan(UNTIL);
    for (let s = at; s <= at + CREEPS; s++) expect(eerie(s)).toBe(true);
    // Whoever joins in the middle of it has a moment to look about.
    const late = comes(260 * n + 180, roll);
    expect(late).toBeGreaterThanOrEqual(Math.max(at, 260 * n + 183));
  }
  expect(comes(260 + 202, .5)).toBe(Infinity);
  // There is no looking behind oneself by day.
  for (let s = 0; s < 1040; s++) if (eerie(s)) { expect(mistAt(s)).toBeGreaterThan(.15); expect(sunAt(s)).toBeLessThan(.65); }
});

it('whoever looks round all the time never meets it', () => {
  let at = comes(20, 0), looks = 0;
  for (let s = FROM - 1; s < 230; s += 2.5) { if (s >= at) looks++; at = hides(at, s, Math.random()); }
  expect(looks).toBe(0);
  expect(at).toBe(Infinity);
  expect(hides(182, 180, 0)).toBe(187);
  // One look does not call it, nor one that is not coming at all.
  expect(hides(184, 165, 1)).toBe(184);
  expect(hides(Infinity, 165, 0)).toBe(Infinity);
});

it('it comes nearer in three goes, and either has whoever it was after or is startled', () => {
  const haunt = { at: 5000 }, way = (s: number) => spooking(haunt, 5000 + 1000 * s)!.way;
  expect(spooking(haunt, 4999)).toBe(null);
  expect(way(0)).toBe(0);
  let waits = 0;
  for (let s = 0; s < CREEPS - .1; s += .1) {
    expect(way(s + .1)).toBeGreaterThanOrEqual(way(s));
    expect(spooking(haunt, 5000 + 1000 * s)!.doing).toBe('creeping');
    if (!spooking(haunt, 5000 + 1000 * s)!.glides) waits++;
  }
  expect(waits).toBeGreaterThan(40);
  expect(way(CREEPS - .01)).toBeCloseTo(1);
  const end = reaches(haunt);
  expect(spooking(haunt, end)).toMatchObject({ doing: 'boo', way: 1, since: 0 });
  expect(spooking(haunt, end + 1000 * BOO)).toBe(null);
  // Its sheet stays over them for a good while.
  expect(sheeted(haunt, end)).toBe(false);
  expect(sheeted(haunt, end + 1000 * BOO)).toBe(true);
  expect(sheeted(haunt, end + 1000 * SHEET)).toBe(false);
  expect([end + 1000 * SHEET - 1, end + 1000 * SHEET].map(now => gone(haunt, now))).toEqual([false, true]);
  const seen = { at: 5000, seen: 9000 };
  expect(spooking(seen, 9000)).toMatchObject({ doing: 'fleeing', since: 0, way: way(4) });
  expect(spooking(seen, 9000 + 1000 * FLEES)).toBe(null);
  expect(sheeted(seen, end + 5000)).toBe(false);
  expect(gone(seen, 9000 + 5000)).toBe(true);
});

it('what it drops is more the sooner it is seen', () => {
  const at = 5000, of = (s: number) => dropped({ at, seen: at + 1000 * s });
  expect(dropped({ at })).toBe(0);
  expect(of(0)).toBe(6);
  expect(of(3)).toBeGreaterThan(of(6));
  expect(of(CREEPS - .1)).toBeGreaterThan(2);
});

it('a look round is there and back again', () => {
  const f = (s: number) => looking(1000, 1000 + 1000 * s);
  expect(looking(undefined, 5)).toBe(0);
  expect([f(-1), f(0), f(LOOKS)]).toEqual([0, 0, 0]);
  expect(f(LOOKS / 2)).toBe(1);
});

it('friends are told of a ghost, and one that is none is left out', () => {
  const boat: BoatFrame = { hull: 0, net: 0, cast: false, pin: -1, best: 0, caught: -1, pulling: false, tide: 0, pulls: [] };
  const heard = (more: object) => parseBoat(packBoat({ ...boat, ...more } as BoatFrame, 1))!;
  expect(heard({ haunt: { at: 5000 }, peek: 4000 })).toMatchObject({ haunt: { at: 5000 }, peek: 4000 });
  expect(heard({ haunt: { at: 5000, seen: 9000 } }).haunt).toEqual({ at: 5000, seen: 9000 });
  for (const bad of [null, 3, {}, { at: -1 }, { at: 1.5 }, { at: 5000, seen: 4000 }, { at: 5000, seen: 5000 + 1000 * CREEPS }, { at: 5000, seen: '6000' }]) {
    expect(isHaunt(bad)).toBe(false);
    expect(heard({ haunt: bad }).haunt).toBe(undefined);
  }
  expect(heard({ peek: 'x' }).peek).toBe(undefined);
});
