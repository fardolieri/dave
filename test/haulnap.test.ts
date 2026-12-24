import { expect, it } from 'vitest';
import { packBoat, parseBoat, type BoatFrame } from '../src/core/haul';
import { berth, BORED, EVERY, FIRST, hopping, LIES, lullaby, SLOW } from '../src/core/haulnap';
import { TUNES } from '../src/core/haultune';

it('a bored fish jumps now and then, and is aboard long before the next', () => {
  expect(hopping(5000, 5000)).toBe(null);
  expect(hopping(5000, 4999 + 1000 * FIRST)).toBe(null);
  expect(hopping(5000, 5000 + 1000 * FIRST)).toEqual({ n: 0, since: 0 });
  const second = hopping(5000, 5250 + 1000 * (FIRST + EVERY))!;
  expect(second.n).toBe(1);
  expect(second.since).toBeCloseTo(.25);
  expect(hopping(5000, 4000 + 1000 * (FIRST + EVERY))!.since).toBeGreaterThan(5 * BORED);
  // Nobody is on the flamingo yet when the first comes.
  expect(FIRST).toBeGreaterThan(2 * LIES);
});

it('flamingos float side by side, in rows about the same middle, and never two in one place', () => {
  expect(berth(0, 1, 2)).toEqual({ across: 0, back: 0 });
  expect([0, 1, 2].map(i => berth(i, 3, 2))).toEqual([{ across: -.5, back: 0 }, { across: .5, back: 0 }, { across: 0, back: 1 }]);
  expect([0, 1, 2].map(i => berth(i, 3, 4).across)).toEqual([-1, 0, 1]);
  for (const abreast of [2, 4]) for (let n = 1; n <= 8; n++) {
    const all = Array.from({ length: n }, (_, i) => berth(i, n, abreast));
    expect(new Set(all.map(({ across, back }) => `${across} ${back}`)).size).toBe(n);
    for (let back = 0; back <= all.at(-1)!.back; back++) {
      const row = all.filter(b => b.back === back).map(b => b.across);
      expect(row.length).toBeLessThanOrEqual(abreast);
      expect(row.reduce((a, b) => a + b, 0)).toBeCloseTo(0);
    }
  }
});

it('the music box plays every note of a tune, in turn and ever slower, and not before the flamingo floats', () => {
  for (const tune of TUNES) {
    const notes = lullaby(tune);
    expect(notes.map(({ tone }) => tone)).toEqual(tune.notes.map(({ tone }) => tone));
    expect(notes[0]!.at).toBeGreaterThan(LIES);
    notes.forEach(({ at }, i) => { if (i) expect(at - notes[i - 1]!.at).toBeGreaterThanOrEqual(SLOW * (tune.notes[i]!.at - tune.notes[i - 1]!.at) - 1e-9); });
    // It is over within two minutes.
    expect(notes.at(-1)!.at).toBeLessThan(120);
  }
});

it('a friend hears since when somebody is asleep, and nothing that is no time', () => {
  const boat: BoatFrame = { hull: 0, net: 0, cast: false, pin: -1, best: 0, caught: -1, pulling: false, tide: 0, pulls: [] };
  const heard = (more: object) => parseBoat(packBoat({ ...boat, ...more } as BoatFrame, 1));
  expect(heard({ nap: 1300000 })).toMatchObject({ nap: 1300000 });
  for (const nap of [null, -1, 1.5, '7', {}, Infinity]) expect(heard({ nap })).not.toHaveProperty('nap');
});
