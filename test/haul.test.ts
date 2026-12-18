import { describe, it, expect } from 'vitest';
import { addPull, buy, chart, claim, collect, companion, crewCatches, duckTime, effort, GEAR, hook, income, jackpot, land, lanternTime, LANTERNS, LIMIT, needle, OUTFITS, outfitOf, packBoat, parseBoat, SHOW_MS, SPECIES, TARGET, tideAt, total, wardrobe, zoneWidth, type BoatFrame, type Gear } from '../src/core/haul';
import { parseBuddy, parseOutfit, parseSkipper, parseVoyage, voyage } from '../src/core/haulsave';

describe('HAUL', () => {
  it('a reply extends the first horn, but repeated frames from the same boat cannot start a parade', () => {
    const a = { honk: 0 }, b = { honk: 6500 };
    const crew = [a, b];
    expect(duckTime(0, a, crew)).toEqual({ seconds: 0, together: false });
    expect(duckTime(6500, a, [a])).toMatchObject({ together: false });
    expect(duckTime(7000, a, [a])).toBeNull();
    expect(duckTime(6499, b, crew)).toBeNull();
    for (const boat of crew) {
      expect(duckTime(6500, boat, crew)?.together).toBe(true);
      expect(duckTime(13499, boat, crew)?.together).toBe(true);
      expect(duckTime(13500, boat, crew)).toBeNull();
    }
    expect(duckTime(0, a, [a, { honk: 0 }])?.together).toBe(true);
    expect(duckTime(7000, a, [a, { honk: 7000 }])).toBeNull();
  });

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

  it('needs personal catches to sail, even with unlimited coins, and every boat is reachable solo', () => {
    const s = parseSkipper(null);
    s.coins = 100000;
    s.shared.push(0, 1, 2, 3);
    expect(buy(s, 'hull', 1)).toBe(false);
    s.best = [1, 2];
    s.shared.push(30);
    expect(buy(s, 'hull', 1)).toBe(false);
    s.coins = 0;
    while (s.hull < 4 && s.landed < 100) {
      land(s, hook(s.hull, 0, () => [0.6, 0.42, 0.2, 0.05][s.landed % 4]!), false);
      expect(chart(s).found).toBeGreaterThan(0);
      if (!chart(s).guardian) land(s, { id: 30 + s.hull, weight: 1500, gold: false }, false);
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

  it('shares the moment of surfacing, including zero, and lets the lights fade for everyone', () => {
    expect(lanternTime(0, undefined)).toBeNull();
    expect(lanternTime(0, 0)).toBe(0);
    expect(lanternTime(42000, 42250)).toBeNull();
    expect(lanternTime(50500, 42250)).toBe(8.25);
    expect(lanternTime(42250 + 1000 * LANTERNS, 42250)).toBeNull();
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
    expect(crew.boosted).toBe(false);
    crew.report('a', fish, 0);
    crew.report('b', fish, 50);
    crew.expire(SHOW_MS + 50);
    expect(crew.boosted).toBe(true);
    crew.pull();
    crew.report('a', fish, SHOW_MS + 80);
    expect(crew.boosted).toBe(false);
    crew.report('b', { ...fish, landing: 2 }, SHOW_MS + 100);
    crew.pull();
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

  it('takes a living catch or gift along and remembers an explicit choice to sail alone', () => {
    const s = parseSkipper(null);
    s.best[4] = s.best[8] = s.best[25] = 100;
    expect(companion(s, null)).toBe(-1);
    s.shared.push(31);
    expect(companion(s, parseBuddy(null))).toBe(31);
    s.best[0] = 32;
    expect(companion(s, parseBuddy('31'))).toBe(31);
    expect(companion(s, parseBuddy('0'))).toBe(0);
    expect(companion(s, parseBuddy('-1'))).toBe(-1);
    expect(companion(s, parseBuddy('3'))).toBe(-1);
    expect(companion(s, parseBuddy('42'))).toBe(-1);
    expect(parseBuddy('')).toBeNull();
    expect(parseBuddy('1.5')).toBeNull();
  });

  it('rejects bad frames before the renderer or the logbook sees them', () => {
    const f: BoatFrame = { hull: 4, net: 8, pin: -1, cast: false, best: 0, caught: 2, pulling: true, tide: 1, pulls: [['abcdefghijk', 6]] };
    expect(parseBoat(JSON.stringify(f))).toEqual(f);
    expect(parseBoat(packBoat({ ...f, honk: 123 }, 3))?.honk).toBe(123);
    for (const honk of [-1, 1.1, '1', null]) expect(parseBoat(JSON.stringify({ ...f, honk }))).toBeNull();
    expect(parseBoat(packBoat({ ...f, raised: 135000 }, 3))?.raised).toBe(135000);
    for (const raised of [null, 99999, 200000, 135000.5, '135000']) {
      expect(parseBoat(JSON.stringify({ ...f, raised }))).toBeNull();
    }
    const duel = { ...f, cast: true, challenge: { id: 33, bite: 84301 } };
    expect(parseBoat(packBoat(duel, 7))).toMatchObject(duel);
    for (const challenge of [null, { id: 29, bite: 1 }, { id: 35, bite: 1 }, { id: 30, bite: -1 }]) {
      expect(parseBoat(JSON.stringify({ ...duel, challenge }))).toBeNull();
    }
    expect(parseBoat(JSON.stringify({ ...duel, cast: false }))).toBeNull();
    const landed = { ...f, landing: 12, gold: true, buddy: 30, buddyGold: true };
    expect(parseBoat(JSON.stringify(landed))).toEqual(landed);
    const guardian = { ...landed, caught: -1, guardian: 31, display: 33, dive: { start: 2600, lane: -1, hits: 150, forks: 0 } };
    expect(parseBoat(JSON.stringify(guardian))).toMatchObject({ caught: 31, pin: 33, dive: guardian.dive });
    const packet = packBoat({ ...landed, pin: 31, caught: 34, dive: guardian.dive }, 3);
    expect(JSON.parse(packet)).toMatchObject({ pin: -1, caught: -1 });
    expect(parseBoat(packet)).toMatchObject({ pin: 31, caught: 34 });
    const surfaced = parseBoat(packBoat(landed, 4))!;
    expect(parseBoat(packet, surfaced)).toBeNull();
    expect(parseBoat(packBoat(landed, 5), surfaced)).not.toBeNull();
    for (const bad of [{ buddy: -1 }, { buddy: 4 }, { buddy: '1' }, { buddy: SPECIES.length }, { buddyGold: 1 },
      { sequence: '1' }, { dive: { ...guardian.dive, lane: 2 } }, { dive: null }, { display: 35 }, { guardian: -1 }, { gold: 'false' }, { landing: -1 }, { caught: SPECIES.length },
      { pin: SPECIES.length }, { hull: -1 }, { pulls: [null] }, { pulls: [['a', 9]] }, { net: 1.5 }, { tide: '1' }]) {
      expect(parseBoat(JSON.stringify({ ...f, ...bad }))).toBeNull();
    }
  });
});

it('a skipper wears what the boat has earned, and a look nobody can draw costs no boat its place', () => {
  const s = voyage(false);
  expect(wardrobe(s, false)).toBe(2);
  expect([1, 2, 3, 4].map(hull => wardrobe({ ...s, hull }, false))).toEqual([3, 4, 5, 6]);
  // The last one is for the Atlas, which only the Leviathan sails.
  expect(wardrobe({ ...s, hull: 4 }, true)).toBe(OUTFITS.length);
  expect(wardrobe({ ...s, hull: 3 }, true)).toBe(5);
  // Until someone chooses, the same key wears the same one of the first two on every screen.
  expect(outfitOf('abcdefghijk', null)).toBe(outfitOf('abcdefghijk', undefined, 2));
  expect(new Set(['abcdefghijk', 'abcdefghijl'].map(key => outfitOf(key, null)))).toEqual(new Set([0, 1]));
  expect(outfitOf('abcdefghijk', 5)).toBe(5);
  expect(outfitOf('abcdefghijk', 5, 6)).toBe(5);
  expect(outfitOf('abcdefghijk', 5, 5)).toBeLessThan(2);
  expect([null, '', '0', '6', '9', '10', '-1', '1.5', ' 1', 'x'].map(parseOutfit)).toEqual([null, null, 0, 6, 9, null, null, null, null, null]);
  expect(outfitOf('abcdefghijk', parseOutfit('9'), 7)).toBeLessThan(2);

  const f: BoatFrame = { hull: 4, net: 8, pin: -1, cast: false, best: 0, caught: 2, pulling: true, tide: 1, pulls: [] };
  expect(parseBoat(packBoat({ ...f, look: 6 }, 1))?.look).toBe(6);
  for (const look of [7, -1, 1.5, '3', null]) {
    const seen = parseBoat(JSON.stringify({ ...f, look }));
    expect(seen).toMatchObject({ hull: 4, caught: 2 });
    expect(seen).not.toHaveProperty('look');
  }
});

it('makes a fuss about gold, guardians, Titans and the rarer three of every five', () => {
  expect([0, 1, 2, 3, 4, 26, 36, 37].map(id => jackpot({ id, gold: false }))).toEqual([false, false, true, true, true, false, false, true]);
  expect([0, 30, 34, 85, SPECIES.length - 1].map(id => jackpot({ id, gold: id === 0 }))).toEqual([true, true, true, true, true]);
});

it('every original player gets the badge and a fresh boat just once', () => {
  expect(voyage(false).beta).toBe(false);
  const fresh = voyage(true);
  expect(fresh).toEqual({ ...parseSkipper(null), beta: true });
  fresh.hull = 4;
  expect(parseVoyage(JSON.stringify(fresh))).toEqual(fresh);
  expect(parseVoyage(null)).toBeNull();
});
