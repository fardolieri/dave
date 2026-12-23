import { expect, it } from 'vitest';
import { FULL, fits, matches, price, type Crated } from '../src/core/haulcrate';

const f = (id: number, plain = 100, gold = false): Crated => ({ id, plain, gold });

it('a crate pays for what matches, the more alike the better, and nothing for the rest', () => {
  expect(price([])).toBe(0);
  expect(price([f(0), f(1), f(2), f(3), f(4)])).toBe(0);
  const alike = [1, 2, 3, 4, 5].map(n => price(Array.from({ length: n }, () => f(1))));
  expect(alike).toEqual([0, 20, 120, 400, 1250]);
  // Two kinds are paid each for themselves, the better one first.
  expect(matches([f(0), f(1, 500), f(0), f(1, 700), f(0)])).toEqual([{ id: 0, at: [0, 2, 4], pay: 120, home: 120 }, { id: 1, at: [1, 3], pay: 120, home: 120 }]);
  expect(matches([f(0), f(2, 5000), f(0), f(2, 5000), f(0)]).map(m => m.id)).toEqual([2, 0]);
  // The fish are worth what they were landed for, so three rare ones beat four plain ones.
  expect(price([f(2, 600), f(2, 600), f(2, 600)])).toBeGreaterThan(price([f(0), f(0), f(0), f(0)]));
});

it('golden fish match anything, together and where they bring the most', () => {
  const gold = f(3, 100, true);
  expect(price([gold])).toBe(0);
  expect(matches([gold, f(0)])).toEqual([{ id: 0, at: [1, 0], pay: 20, home: 20 }]);
  expect(matches([f(0), f(0), gold, f(2, 2000), f(1)])).toEqual([{ id: 2, at: [3, 2], pay: 210, home: 210 }, { id: 0, at: [0, 1], pay: 20, home: 20 }]);
  expect(matches([f(0), f(0), f(0), gold, f(2, 150)])[0]).toEqual({ id: 0, at: [0, 1, 2, 3], pay: 400, home: 400 });
  // Two of them with nothing else are a pair, and five are five of a kind.
  expect(price([gold, f(4, 100, true)])).toBe(20);
  expect(price(Array(FULL).fill(gold))).toBe(1250);
  // One more never makes a crate worth less.
  for (let seed = 1; seed < 400; seed++) {
    const crate = Array.from({ length: 4 }, (_, i) => f(seed * (i + 3) % 5, 50 + seed * (i + 7) % 900, seed * (i + 1) % 6 === 0));
    expect(price([...crate, gold])).toBeGreaterThanOrEqual(price(crate));
  }
});

it('a golden fish from the Atlas matches at home, but the day’s haul gets what the home waters brought', () => {
  expect(matches([f(20), f(20), f(20), f(40, 90000, true)])).toEqual([{ id: 20, at: [0, 1, 2, 3], pay: 90300, home: 300 }]);
  expect(matches([f(40, 90000), f(40, 90000), f(20, 100, true)])).toEqual([{ id: 40, at: [0, 1, 2], pay: 72040, home: 40 }]);
});

it('a guardian, a Titan and the crew’s wreck do not fit into a crate', () => {
  expect([0, 24, 25, 29, 30, 34, 35, 84].map(fits)).toEqual([true, true, false, false, false, false, true, true]);
  expect(fits(85)).toBe(false);
});
