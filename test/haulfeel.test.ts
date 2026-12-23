import { expect, it } from 'vitest';
import { climb, heave, HEAVE, reach } from '../src/core/haulfeel';

it('a pull is felt at once, harder the better it was, a miss the other way, and it swings out to nothing', () => {
  const felt = (power: number) => Array.from({ length: 200 }, (_, i) => heave(i / 200 * HEAVE, power));
  const [miss, plain, perfect, counter] = [0, 1, 2, 3].map(felt);
  const top = (all: number[]) => Math.max(...all);
  expect(top(plain!)).toBeGreaterThan(.45);
  expect(top(perfect!)).toBeGreaterThan(1.5 * top(plain!));
  expect(top(counter!)).toBeGreaterThan(1.3 * top(perfect!));
  expect(plain!.indexOf(top(plain!)) / 200 * HEAVE).toBeLessThan(.1);
  expect(Math.min(...miss!)).toBeLessThan(-.35);
  expect(miss!.findIndex(n => n < 0)).toBeLessThan(miss!.findIndex(n => n > 0));
  for (const all of [miss!, plain!, perfect!, counter!]) {
    expect(all[0]).toBeCloseTo(0);
    // Nothing jumps, and the second half of it is only a shiver.
    all.forEach((n, i) => { if (i) expect(Math.abs(n - all[i - 1]!)).toBeLessThan(.12); });
    expect(Math.max(...all.slice(120).map(Math.abs))).toBeLessThan(.05);
  }
  for (const never of [-1, HEAVE, 60, Infinity, NaN]) expect(heave(never, 2)).toBe(0);
});

it('a fish comes nearer with every pull and its notes climb to the octave, whether it takes three pulls or sixteen', () => {
  for (const pulls of [3, 7, 16]) {
    const done = Array.from({ length: pulls }, (_, i) => i / pulls);
    const notes = done.map(climb);
    expect(notes[0]).toBe(1);
    expect(notes).toEqual([...notes].sort((a, b) => a - b));
    if (pulls > 5) expect(notes.at(-1)).toBe(2);
    done.forEach((d, i) => { if (i) expect(reach(d)).toBeLessThan(reach(done[i - 1]!)); });
  }
  expect([climb(1), reach(0)]).toEqual([2, 1]);
  // Never so near that it is under the boat, and a boss leaps where it was cast.
  expect(reach(1)).toBeGreaterThan(.6);
  expect(reach(.9, true)).toBe(1);
});
