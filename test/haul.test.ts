import { describe, it, expect } from 'vitest';
import { addPull, buy, claim, collect, effort, GEAR, hook, income, land, LIMIT, needle, parseBoat, SPECIES, TARGET, tideAt, total, type Gear } from '../src/core/haul';
import { parseSkipper } from '../src/core/haulsave';

describe('HAUL', () => {
  it('settles whole ticks once at the old rate, with a two hour hold even over a reload or a clock reset', () => {
    const s = parseSkipper(null);
    const start = 12345678;
    s.coins = 35;
    expect(buy(s, 'net', start)).toBe(true);
    expect(collect(s, start + 59999)).toBe(5);
    expect(collect(s, start + 60000)).toBe(1);
    expect(collect(s, start + 60000)).toBe(0);
    expect(buy(s, 'net', start + 1150000)).toBe(true);
    expect(s.coins).toBe(0);
    const back = parseSkipper(JSON.stringify(s));
    expect(collect(back, start + 86400000)).toBe(income(back) * 120);
    expect(collect(back, start)).toBe(0);
    expect(collect(back, start + 10000)).toBe(3);
  });

  it('never overspends and can reach every boat without waiting for friends, rare catches or idle income', () => {
    const s = parseSkipper(null);
    expect(buy(s, 'hull', 1)).toBe(false);
    while (s.hull < 4 && s.landed < 100) {
      land(s, hook(s.hull, 0, () => 0.6), false);
      buy(s, 'hull', 1);
    }
    expect(s.hull).toBe(4);
    expect(s.coins).toBeGreaterThanOrEqual(0);
    for (const part of Object.keys(GEAR) as Gear[]) {
      s.coins = 100000;
      while (buy(s, part, 1)) expect(s[part]).toBeLessThanOrEqual(GEAR[part].cost.length);
      expect(s[part]).toBe(GEAR[part].cost.length);
    }
  });

  it('keeps records separate from gold finds and pays a premium for a clean finish', () => {
    const s = parseSkipper(null);
    const prize = hook(4, 6, () => 0);
    expect(prize.id).toBe(24);
    const gold = land(s, prize, false);
    const normal = land(s, { ...prize, gold: false }, false);
    expect(land(s, { ...prize, gold: false }, true)).toBeGreaterThan(normal);
    expect(gold).toBeGreaterThan(3 * normal);
    land(s, { ...prize, weight: 1 }, false);
    expect(s.best[24]).toBe(prize.weight);
    expect(s.gold).toEqual([24]);
    expect(parseSkipper(JSON.stringify(s)).best[24]).toBe(prize.weight);
    expect(needle(0.5)).toBe(needle(1.5));
    for (let id = 0; id < 25; id++) expect(effort(id)).toBeLessThanOrEqual(9);
  });

  it('uses the same wreck for late arrivals, and a single boat or replayed pulls cannot lift it', () => {
    const pulls = new Map<string, number>();
    const first = tideAt(32000, 174);
    expect(first.active).toBe(true);
    expect(tideAt(69999, 174).prize).toEqual(first.prize);
    expect(tideAt(70000, 174).active).toBe(false);
    expect(tideAt(132000, 174).prize).not.toEqual(first.prize);
    for (const n of [2, 4, 7, 4, 1]) addPull(pulls, 'a', n);
    expect(total(pulls)).toBe(LIMIT);
    expect(total(pulls)).toBeLessThan(TARGET);
    addPull(pulls, 'b', 4);
    expect(total(pulls)).toBe(TARGET);
  });

  it('does not pay a returning crew member twice even across games in two calls', () => {
    const s = parseSkipper(null);
    expect(claim(s, 'abcdefgh/1')).toBe(true);
    expect(claim(s, 'ijklmnop/1')).toBe(true);
    const back = parseSkipper(JSON.stringify(s));
    expect(claim(back, 'abcdefgh/1')).toBe(false);
    expect(claim(back, 'abcdefgh/2')).toBe(true);
  });

  it('rejects bad frames before the renderer or the logbook sees them', () => {
    const f = { hull: 4, net: 8, pin: -1, cast: false, best: 0, caught: 2, pulling: true, tide: 1, pulls: [['abcdefghijk', 6]] };
    expect(parseBoat(JSON.stringify(f))).toEqual(f);
    for (const bad of [{ pin: SPECIES.length }, { hull: -1 }, { pulls: [null] }, { pulls: [['a', 9]] }, { net: 1.5 }, { tide: '1' }]) {
      expect(parseBoat(JSON.stringify({ ...f, ...bad }))).toBeNull();
    }
  });
});
