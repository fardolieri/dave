import { describe, it, expect } from 'vitest';
import { addPull, buy, claim, collect, crewCatches, effort, GEAR, hook, income, land, LIMIT, needle, parseBoat, SHOW_MS, SPECIES, TARGET, tideAt, total, zoneWidth, type Gear } from '../src/core/haul';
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

  it('shows a catch through a recast, without replaying repeated or late landings', () => {
    const crew = crewCatches();
    const fish = { tide: 0, landing: 2, caught: 1, gold: true };
    crew.report('a', fish, 0);
    crew.report('a', { ...fish, caught: -1 }, 200);
    crew.report('a', fish, 300);
    crew.report('a', { ...fish, landing: 1, caught: 3 }, 400);
    expect(crew.active.get('a')).toEqual({ id: 1, gold: true, at: 0 });
    crew.expire(SHOW_MS);
    crew.report('a', fish, SHOW_MS + 1);
    expect(crew.active.size).toBe(0);
    crew.report('a', { ...fish, landing: 3 }, SHOW_MS + 2);
    expect(crew.active.get('a')?.at).toBe(SHOW_MS + 2);
    crew.leave('a');
    crew.report('a', { ...fish, landing: 1 }, SHOW_MS + 3);
    expect(crew.active.get('a')?.at).toBe(SHOW_MS + 3);
  });

  it('banks one wider pull from a friend, even if the fish is gone or another one arrives', () => {
    const s = parseSkipper(null);
    const crew = crewCatches();
    const fish = { tide: 0, landing: 1, caught: 1 };
    expect(crew.pull(s, 0.3)).toBe(false);
    crew.report('a', fish, 0);
    crew.report('b', fish, 50);
    crew.expire(SHOW_MS + 50);
    expect(crew.boosted).toBe(true);
    expect(crew.pull(s, 0.3)).toBe(true);
    crew.report('a', fish, SHOW_MS + 80);
    expect(crew.pull(s, 0.3)).toBe(false);
    crew.report('b', { ...fish, landing: 2 }, SHOW_MS + 100);
    expect(crew.pull(s, 0)).toBe(false);
    expect(crew.boosted).toBe(false);
    crew.report('a', { ...fish, landing: 2, caught: 25 }, SHOW_MS + 150);
    expect(crew.boosted).toBe(false);
    s.reel = GEAR.reel.cost.length;
    expect(zoneWidth(s, true)).toBeGreaterThan(zoneWidth(s));
    expect(zoneWidth(s, true)).toBeLessThan(1);
  });

  it('shows shared salvage once even with older boats and a late report after our win', () => {
    const crew = crewCatches();
    const prize = { tide: 1, caught: 25 };
    crew.report('a', prize, 10);
    crew.report('b', prize, 20);
    crew.report('c', { tide: 1, caught: 3 }, 30);
    expect(crew.active.size).toBe(2);
    crew.won(1);
    crew.report('d', prize, 1000);
    expect([...crew.active.keys()]).toEqual(['c']);
    crew.report('d', { tide: 2, caught: 26 }, 101000);
    expect(crew.active.get('d')?.id).toBe(26);
  });

  it('rejects bad frames before the renderer or the logbook sees them', () => {
    const f = { hull: 4, net: 8, pin: -1, cast: false, best: 0, caught: 2, pulling: true, tide: 1, pulls: [['abcdefghijk', 6]] };
    expect(parseBoat(JSON.stringify(f))).toEqual(f);
    const landed = { ...f, landing: 12, gold: true };
    expect(parseBoat(JSON.stringify(landed))).toEqual(landed);
    for (const bad of [{ gold: 'false' }, { landing: -1 }, { caught: SPECIES.length },
      { pin: SPECIES.length }, { hull: -1 }, { pulls: [null] }, { pulls: [['a', 9]] }, { net: 1.5 }, { tide: '1' }]) {
      expect(parseBoat(JSON.stringify({ ...f, ...bad }))).toBeNull();
    }
  });
});
