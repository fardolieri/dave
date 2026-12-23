import { describe, it, expect } from 'vitest';
import { addPull, beyond, BLOWS, breaks, buy, chart, CHEER_MS, chest, claim, closeCall, COCOA_MS, collect, companion, crewCatches, dread, duckTime, effort, FIGHT, GEAR, gilds, GULP, gulping, heat, hook, income, jackpot, land, lanternTime, LANTERNS, LIMIT, needle, OMEN, OUTFITS, PASSAGE, outfitOf, packBoat, parseBoat, rankName, RANKS, showdown, SHOW_MS, skylight, SPECIES, standing, STAR, swallower, sweep, TARGET, tideAt, total, VENTURE_PAY, wardrobe, zoneWidth, type BoatFrame, type Gear } from '../src/core/haul';
import { parseBuddy, parseOutfit, parseRun, parseSkipper, parseVoyage, voyage } from '../src/core/haulsave';
import { derbyAt } from '../src/core/haulderby';
import { drifterAt } from '../src/core/hauldrift';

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
    s.coins = 50;
    expect(buy(s, 'net', start)).toBe(true);
    expect(collect(s, start + 59999)).toBe(8);
    expect(collect(s, start + 60000)).toBe(1);
    expect(collect(s, start + 60000)).toBe(0);
    // Paid out of what the first net brought in the meantime, and not a coin of it at the second's rate.
    expect(buy(s, 'net', start + 60000 + 1450000)).toBe(true);
    expect(s.coins).toBe(8 + 1 + 241 - 250);
    const back = parseSkipper(JSON.stringify(s));
    expect(collect(back, start + 86400000)).toBe(income(back) * 120);
    expect(collect(back, start)).toBe(0);
    expect(collect(back, start + 10000)).toBe(6);
    expect(collect(back, start + 20000, 5)).toBe(33);
  });

  it('needs personal catches to sail, even with unlimited coins, and every boat is reachable solo', () => {
    const s = parseSkipper(null);
    s.coins = 100000;
    s.shared.push(0, 1, 2, 3);
    expect(buy(s, 'hull', 1)).toBe(false);
    s.shared.push(30);
    // Nor does the logbook of the days before: the boat asks for what this voyage landed.
    s.best = [1, 2, 3, 4, 5];
    s.best[30] = 6;
    expect(chart(s)).toEqual({ found: 0, need: 2, guardian: false, ready: false });
    expect(buy(s, 'hull', 1)).toBe(false);
    s.coins = 0;
    while (s.hull < 4 && s.landed < 600) {
      // Steady hands and no luck: never a mythic, no gear, no charm.
      land(s, hook(s.hull, 0, () => [0.6, 0.42, 0.2, 0.05][s.landed % 4]!), true, heat(10));
      expect(chart(s).found).toBeGreaterThan(0);
      if (!chart(s).guardian) land(s, { id: 30 + s.hull, weight: 1500, gold: false }, false);
      buy(s, 'hull', 1);
    }
    expect(s.hull).toBe(4);
    expect(s.coins).toBeGreaterThanOrEqual(0);
    for (const part of Object.keys(GEAR) as Gear[]) {
      s.coins = 100000000;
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

  it('lets something pass below about one tide in four, for everyone at once, with no shower and no wreck beside it', () => {
    let passages = 0;
    const tides = 400, waits = new Set<number>();
    for (const start of [174, 1765000000000]) {
      let last = 0;
      for (let tide = 0; tide < tides; tide++) {
        const seconds = [...Array(100).keys()].filter(second => tideAt((tide * 100 + second) * 1000, start).below !== null);
        if (!seconds.length) continue;
        passages++;
        waits.add(tide - last);
        last = tide;
        // Fourteen seconds on end, counted from 0, in the stretch the shower leaves free.
        expect(seconds).toHaveLength(PASSAGE);
        expect(seconds.at(-1)! - seconds[0]!).toBe(PASSAGE - 1);
        expect([10, 86]).toContain(seconds[0]);
        expect(seconds.map(second => tideAt((tide * 100 + second) * 1000, start).below)).toEqual([...Array(PASSAGE).keys()]);
        for (let second = seconds[0]! - 3; second < seconds.at(-1)! + 4; second++) {
          const t = tideAt((tide * 100 + second) * 1000, start);
          expect([t.starfall, t.active, t.storm]).toEqual([null, false, false]);
        }
      }
    }
    expect(passages).toBeGreaterThan(2 * tides / 4 * .7);
    expect(passages).toBeLessThan(2 * tides / 4 * 1.3);
    // Nobody can wait for it: two tides running at times, a dozen without at others.
    expect(waits.has(1)).toBe(true);
    expect(waits.size).toBeGreaterThan(8);
    // A room's first seconds are quiet, and the half second counts as the second it is in.
    expect(tideAt(0, 174).below).toBeNull();
    const first = [...Array(100000).keys()].find(second => tideAt(second * 1000, 174).below === 0)!;
    expect(tideAt(first * 1000 + 500, 174).below).toBe(.5);
    expect(tideAt(first * 1000 - 1, 174).below).toBeNull();
    expect(tideAt((first + PASSAGE) * 1000, 174).below).toBeNull();
  });

  it('sends a fishnado through the quiet water after a wreck now and then, never in the first minutes, a derby or a shower', () => {
    let blew = 0;
    const tides = 600;
    for (const start of [174, 1765000000000]) for (let tide = 0; tide < tides; tide++) {
      const at = (second: number) => tideAt((tide * 100 + second) * 1000, start);
      const seconds = [...Array(100).keys()].filter(second => (at(second).nado ?? -1) >= 0);
      if (!seconds.length) { expect(at(0).nado).toBeNull(); continue; }
      blew++;
      expect(tide).toBeGreaterThan(1);
      expect(seconds).toEqual([...Array(BLOWS).keys()].map(i => 78 + i));
      // It is known ahead, for whoever has to get ready for it, and gone when it is over.
      expect([at(70).nado, at(78).nado, at(97).nado, at(98).nado]).toEqual([-8, 0, 19, null]);
      for (const second of seconds) {
        const t = at(second), age = tide * 100 + second, derby = derbyAt(age);
        expect([t.starfall, t.below, t.active, t.storm, derby.left, derby.call, drifterAt(age)]).toEqual([null, null, false, false, null, null, null]);
      }
    }
    expect(blew / (2 * tides)).toBeGreaterThan(.18);
    expect(blew / (2 * tides)).toBeLessThan(.32);
  });

  it('lets a boat venture one water beyond its own, for half of what the fish pay there', () => {
    expect([0, 1, 2, 3, 4].map(beyond)).toEqual([1, 2, 3, 4, -1]);
    // The same plain fish of every water: half again as much as at home, half of what the boat that belongs there
    // earns, so the next boat is still worth its price.
    const plain = (water: number, multiplier = 1) => land(voyage(false), { id: water * 5, weight: SPECIES[water * 5]![3], gold: false }, false, multiplier);
    for (const hull of [0, 1, 2, 3]) {
      const far = plain(beyond(hull), VENTURE_PAY);
      expect(far / plain(hull)).toBeCloseTo(1.5, 1);
      expect(far / plain(beyond(hull))).toBeCloseTo(.5, 1);
    }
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

  it('offers a friend’s catch worth a fuss for a cheer, once and for ten seconds, and tells the room which', () => {
    const crew = crewCatches();
    // A plain fish is no fuss. A golden one is, and so is a rare one.
    crew.report('a', { tide: 0, landing: 1, caught: 0, gold: false }, 0);
    expect(crew.cheerable(1)).toBeNull();
    crew.report('a', { tide: 0, landing: 2, caught: 0, gold: true }, 1000);
    expect(crew.cheerable(1000 + CHEER_MS - 1)).toEqual({ key: 'a', landing: 2 });
    expect(crew.cheerable(1000 + CHEER_MS)).toBeNull();
    // The link repeats the boat: the same landing is not offered again once cheered. The next one is.
    crew.cheered();
    crew.report('a', { tide: 0, landing: 2, caught: 0, gold: true }, 2000);
    expect(crew.cheerable(2001)).toBeNull();
    crew.report('b', { tide: 0, landing: 7, caught: 3, gold: false }, 3000);
    expect(crew.cheerable(3001)).toEqual({ key: 'b', landing: 7 });
    // Their next landing takes the offer along, whatever it is: a cheer for the one before would reach nobody.
    crew.report('b', { tide: 0, landing: 8, caught: 0, gold: false }, 3500);
    expect(crew.cheerable(3501)).toBeNull();
    crew.report('b', { tide: 0, landing: 9, caught: 3, gold: false }, 3600);
    expect(crew.cheerable(3601)).toEqual({ key: 'b', landing: 9 });
    crew.report('b', { tide: 1, landing: 10, caught: 27, gold: false }, 3700);
    expect(crew.cheerable(3701)).toBeNull();
    crew.report('b', { tide: 1, landing: 11, caught: 3, gold: false }, 3800);
    expect(crew.cheerable(3801)).toEqual({ key: 'b', landing: 11 });
    // A friend who leaves takes the offer along. The crew's own salvage and a boat that counts no landings offer none.
    crew.leave('b');
    expect(crew.cheerable(3002)).toBeNull();
    crew.report('a', { tide: 0, landing: 3, caught: 27, gold: false }, 4000);
    crew.report('c', { tide: 0, landing: undefined, caught: 4, gold: false }, 4000);
    expect(crew.cheerable(4001)).toBeNull();

    // On the wire: a cheer comes through, and one this app cannot read costs the boat nothing but the cheer.
    const boat: BoatFrame = { hull: 0, net: 0, cast: false, pin: -1, best: 0, caught: -1, pulling: false, tide: 0, pulls: [] };
    const who = 'abcdefghijk';
    expect(parseBoat(packBoat({ ...boat, cheer: { to: who, landing: 4 } }, 1))?.cheer).toEqual({ to: who, landing: 4 });
    for (const cheer of [{ to: who, landing: 0 }, { to: 'x y', landing: 4 }, { to: who }, 'a', null]) {
      const parsed = parseBoat(packBoat({ ...boat, cheer: cheer as BoatFrame['cheer'] }, 1));
      expect(parsed?.hull).toBe(0);
      expect(parsed?.cheer).toBeUndefined();
    }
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
  expect([0, 1, 2, 3, 4].map(top => wardrobe(top, false))).toEqual([2, 3, 4, 5, 6]);
  // The last one is for the Atlas, which only the Leviathan sails.
  expect(wardrobe(4, true)).toBe(OUTFITS.length);
  expect(wardrobe(3, true)).toBe(5);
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

it('a run of catches pays more with every fish, hooks gold on every fifth cast and is told to friends', () => {
  // The first catch pays as ever, the eleventh half as much again, and no run pays more than that.
  expect([0, 1, 2, 9, 10, 11, 500].map(run => heat(run))).toEqual([1, 1.05, 1.1, 1.45, 1.5, 1.5, 1.5]);
  expect(heat(-3)).toBe(1);
  const pay = (run: number) => land(voyage(false), { id: 4, weight: SPECIES[4]![3], gold: false }, false, heat(run));
  expect(pay(4) / pay(0)).toBeCloseTo(1.2, 2);
  expect(pay(40)).toBe(pay(10));
  // Four in a row earn a golden cast, the fifth of the run. So do nine and fourteen.
  expect(Array.from({ length: 16 }, (_, run) => run).filter(gilds)).toEqual([4, 9, 14]);
  expect([null, '', '0', '12', '9999', '10000', '-1', '1.5', ' 1', 'x'].map(parseRun)).toEqual([0, 0, 0, 12, 9999, 0, 0, 0, 0, 0]);

  // A boat tells its run from the second catch. One that cannot be read costs the boat nothing but its flame,
  // and a boat of before the runs says nothing of one.
  const f: BoatFrame = { hull: 4, net: 8, pin: -1, cast: false, best: 0, caught: 2, pulling: true, tide: 1, pulls: [] };
  expect(parseBoat(packBoat({ ...f, run: 7 }, 1))?.run).toBe(7);
  expect(parseBoat(packBoat(f, 1))).not.toHaveProperty('run');
  for (const run of [1, 0, -1, 2.5, 10000, '3', null]) {
    const seen = parseBoat(JSON.stringify({ ...f, run }));
    expect(seen).toMatchObject({ hull: 4, caught: 2 });
    expect(seen).not.toHaveProperty('run');
  }
});

it('now and then a bigger fish of the same water swallows the one at the line, and never a boss, a treasure or a wreck', () => {
  // The first roll is whether, the second which, the third its weight.
  const rolls = (...n: number[]) => () => n.shift() ?? 0;
  expect(swallower({ id: 0, weight: 9, gold: false }, rolls(GULP, 0, 0))).toBeNull();
  expect(swallower({ id: 0, weight: 9, gold: true }, rolls(0, .5, 0))).toEqual({ id: 2, weight: Math.ceil(37 * .8), gold: true });
  expect(swallower({ id: 1, weight: 9, gold: false }, rolls(0, .99, 1))).toMatchObject({ id: 3, gold: false });
  for (let id = 0; id < SPECIES.length; id++) {
    let fish: { id: number; weight: number; gold: boolean } | null = { id, weight: 1, gold: false }, times = 0;
    for (let next = swallower(fish, () => 0); next; next = swallower(fish, () => 0)) {
      expect(Math.floor(next.id / 5)).toBe(Math.floor(id / 5));
      expect(next.id).toBeGreaterThan(fish.id);
      expect(next.id % 5).toBeGreaterThanOrEqual(2);
      expect(['chest', 'bottle', 'ship']).not.toContain(SPECIES[next.id]![1]);
      // Always worth more than what it swallowed, and never beyond a fight's fifteen seconds.
      expect(land(parseSkipper(null), next, false)).toBeGreaterThan(land(parseSkipper(null), fish, false));
      fish = next; times++;
    }
    if ((id >= 25 && id < 35) || id >= 85 || ['chest', 'bottle', 'ship'].includes(SPECIES[id]![1])) expect(times).toBe(0);
    // Every water has something for its plain fish to fear.
    else if (id % 5 < 2) expect(times).toBeGreaterThan(0);
    expect(times).toBeLessThan(4);
  }
  // Friends are told for as long as the fight can last, and not of one on a boat without a line, or at no time.
  const f: BoatFrame = { hull: 1, net: 0, pin: -1, cast: true, best: 0, caught: -1, pulling: false, tide: 1, pulls: [], gulped: 60000 };
  expect(parseBoat(packBoat(f, 1))?.gulped).toBe(60000);
  expect([50, 58.9, 60, 74.9, 75, 900].map(now => gulping(f, now))).toEqual([false, true, true, true, false, false]);
  expect(gulping({}, 60)).toBe(false);
  for (const bad of [{ ...f, cast: false }, { ...f, gulped: true }, { ...f, gulped: -1 }, { ...f, gulped: null }]) {
    const seen = parseBoat(JSON.stringify(bad));
    expect(seen).toMatchObject({ hull: 1 });
    expect(seen).not.toHaveProperty('gulped');
  }
});

it('fish landed make a rank, every rank brings a chest that is a prize in any sea, and friends are told the rank', () => {
  // Nine ranks by fish landed, the first after ten, and each is held until the next one's count.
  const at = [0, 10, 25, 50, 100, 175, 275, 400, 600];
  expect(RANKS).toHaveLength(at.length);
  at.forEach((landed, rank) => {
    expect(standing(landed)).toEqual({ rank, name: RANKS[rank], next: at[rank + 1] ?? 600 + STAR });
    if (rank) expect(standing(landed - 1).rank).toBe(rank - 1);
    expect(rankName(rank)).toBe(RANKS[rank]);
  });
  // Past the last rank every 200 fish add a star: there is always a next one.
  expect(standing(799)).toEqual({ rank: 8, name: 'Sea legend', next: 800 });
  expect(standing(800)).toEqual({ rank: 9, name: 'Sea legend ★1', next: 1000 });
  expect(standing(600 + 7 * STAR + 3)).toEqual({ rank: 15, name: 'Sea legend ★7', next: 600 + 8 * STAR });
  expect(rankName(15)).toBe('Sea legend ★7');
  let last = -1;
  for (let landed = 0; landed < 3000; landed++) {
    const { rank, next } = standing(landed);
    expect(rank - last).toBeGreaterThanOrEqual(0);
    expect(rank - last).toBeLessThanOrEqual(1);
    expect(next).toBeGreaterThan(landed);
    last = rank;
  }

  // A chest is worth so many of a water's plainest fish at full weight: 15 for the first rank, 80 from the last.
  const plain = (id: number) => land(voyage(false), { id, weight: SPECIES[id]![3], gold: false }, false);
  for (const [depth, id] of [[0, 0], [2, 10], [4, 20], [7, 35], [16, 80]] as const) {
    expect(chest(0, depth)).toBe(0);
    expect(chest(1, depth) / plain(id)).toBeCloseTo(15, 3);
    expect(chest(8, depth) / plain(id)).toBeCloseTo(80, 3);
    expect(chest(40, depth)).toBe(chest(8, depth));
    for (let rank = 2; rank <= 8; rank++) expect(chest(rank, depth)).toBeGreaterThan(chest(rank - 1, depth));
  }
  expect(chest(1, 0)).toBe(180);

  // A boat tells its skipper's rank once there is one. One that cannot be read costs the boat nothing but its
  // title, and a boat of before the ranks says nothing of one.
  const f: BoatFrame = { hull: 4, net: 8, pin: -1, cast: false, best: 0, caught: 2, pulling: true, tide: 1, pulls: [] };
  expect(parseBoat(packBoat({ ...f, rank: 3 }, 1))?.rank).toBe(3);
  expect(parseBoat(packBoat(f, 1))).not.toHaveProperty('rank');
  for (const rank of [0, -1, 2.5, 10000, '3', null]) {
    const seen = parseBoat(JSON.stringify({ ...f, rank }));
    expect(seen).toMatchObject({ hull: 4, caught: 2 });
    expect(seen).not.toHaveProperty('rank');
  }
});

it('a fight’s last five seconds are its danger, with a heart that beats ever faster, and a fish landed in the last three is a close call', () => {
  // Nothing before the bite, and nothing for the first ten seconds of a line that holds.
  expect(dread(-1, true)).toEqual({ level: 0, beats: 0 });
  expect(dread(0, false)).toEqual({ level: 0, beats: 0 });
  expect(dread(9.99, false)).toEqual({ level: 0, beats: 0 });
  // A line that has strained once is in danger all along, without a heartbeat until the last seconds.
  expect(dread(2, true)).toEqual({ level: .35, beats: 0 });
  // Then the danger rises to the end, over the strained line's too.
  expect(dread(10, false)).toEqual({ level: 0, beats: 1 });
  expect(dread(11, true)).toEqual({ level: .35, beats: 2 });
  expect(dread(13.2, false)).toEqual({ level: .64, beats: 4 });
  expect(dread(FIGHT, false)).toEqual({ level: 1, beats: 9 });
  expect(dread(FIGHT + 3, true)).toEqual({ level: 1, beats: 9 });
  // Nine beats: a second apart, then closer and closer, and never one taken back.
  const at: number[] = [];
  let last = 0, level = 0;
  for (let ms = 0; ms <= FIGHT * 1000; ms += 10) {
    const now = dread(ms / 1000, false);
    expect(now.beats - last === 0 || now.beats - last === 1).toBe(true);
    expect(now.level).toBeGreaterThanOrEqual(level);
    if (now.beats > last) at.push(ms / 1000);
    last = now.beats;
    level = now.level;
  }
  expect(at).toHaveLength(9);
  expect(at.slice(0, 3)).toEqual([10, 11, 12]);
  const gaps = at.slice(1).map((t, i) => Math.round((t - at[i]!) * 100) / 100);
  for (let i = 1; i < gaps.length; i++) expect(gaps[i]).toBeLessThanOrEqual(gaps[i - 1]!);
  expect(gaps.at(-1)).toBeLessThan(.4);

  expect([0, 11.99, 12, 14.9, FIGHT].map(closeCall)).toEqual([false, false, true, true, true]);
});

it('a boss fight is one storm on every screen: a bolt at the bite and at every leap, a thud at every fall, and no flicker', () => {
  expect(showdown(3, 1)).toBeNull();
  expect(showdown(36, 1)).toBeNull();
  for (const id of [30, 34, 85, SPECIES.length - 1]) {
    for (const seconds of [-OMEN - .01, 15, NaN, Infinity]) expect(showdown(id, seconds)).toBeNull();
    // The sky closes in while the line runs out, before any bolt.
    expect(showdown(id, -OMEN)).toEqual({ dark: 0, bolts: 0, since: Infinity, flash: 0, thud: 0 });
    expect(showdown(id, -OMEN / 2)).toMatchObject({ bolts: 0, flash: 0 });
    expect(showdown(id, -OMEN / 2)!.dark).toBeCloseTo(.5);
    expect(showdown(id, 0)).toEqual({ dark: 1, bolts: 1, since: 0, flash: 1, thud: 0 });
    const strikes = [0];
    let airborne = false, falls = 0;
    for (let ms = 1; ms < 15000; ms++) {
      const now = showdown(id, ms / 1000)!, leap = sweep(id, ms / 1000).leap !== null;
      // A bolt falls in the very millisecond the boss breaks the surface, and at no other time.
      expect(now.bolts - strikes.length).toBe(leap && !airborne ? 1 : 0);
      if (leap && !airborne) {
        expect(now.flash).toBeGreaterThan(.99);
        strikes.push(ms / 1000);
      }
      if (airborne && !leap) {
        expect(now.thud).toBeGreaterThan(.99);
        falls++;
      }
      if (leap || !falls) expect(now.thud).toBe(0);
      expect(now.dark).toBe(1);
      expect(Math.max(now.flash, now.thud)).toBeLessThanOrEqual(1);
      // Dark again well before the next one.
      if (ms / 1000 - strikes.at(-1)! > .8) expect(now.flash).toBeLessThan(.01);
      airborne = leap;
    }
    expect(strikes.length).toBeGreaterThanOrEqual(5);
    expect(falls).toBeGreaterThanOrEqual(3);
    // Two flickers a bolt, bolts more than a second and a half apart: never three flashes within a second.
    for (let i = 1; i < strikes.length; i++) expect(strikes[i]! - strikes[i - 1]!).toBeGreaterThan(1.5);
  }
});

it('never flashes a screen three times in a second, however many bosses are on lines there and whatever the room clock does', () => {
  // One fight alone loses nothing: every bolt of its own is seen for as long as it glows, as bright as it is.
  const alone = skylight();
  for (let ms = -2000; ms < 16000; ms += 16) {
    const fight = showdown(85, ms / 1000), glows = !!fight && fight.flash > .0601;
    const seen = alone([null, fight], [0, 700], 50 + ms / 1000);
    if (glows || !fight || fight.flash < .0599) expect(seen.strike).toBe(glows ? 1 : -1);
    if (seen.strike >= 0) expect(seen.flash).toBeCloseTo(fight!.flash, 6);
    else expect(seen.flash).toBe(0);
  }
  // Four at once, each with its own rhythm, on a fast screen and on one that draws twice a second. And a reconnect
  // sets the room's clock anew: a little back in the middle of a glow, or far enough on or back to look like a long quiet.
  const ids = [85, 30, SPECIES.length - 1, 34];
  const walks: [step: number, bites: number[], jumps: Record<number, number>][] = [
    [10, [0, 370, 810, 1290], {}], [10, [0, 900, 1000, 1100], {}], [16, [0, 40, 2950, 3000], {}], [500, [0, 370, 810, 1290], {}],
    [10, [0, 370, 810, 1290], { 320: -300, 2000: -310, 4210: 1500, 7000: -2500, 9050: 1300, 9300: -1300, 12000: -90, 12100: -90 }],
    [10, [0, 0, 0, 0], { 200: 1890, 300: -1890, 400: 1890, 500: -1890, 3000: 3290, 3100: -3290 }],
  ];
  for (const [step, bites, jumps] of walks) {
    const light = skylight(), rises: number[] = [];
    let shown = 0, ahead = 0;
    for (let ms = 0; ms < 17000; ms += step) {
      ahead += jumps[ms] ?? 0;
      const fights = ids.map((id, i) => showdown(id, (ms + ahead - bites[i]!) / 1000));
      const { strike, flash } = light(fights, bites, ms / 1000);
      expect(strike >= 0).toBe(flash > 0);
      if (strike >= 0) expect(fights[strike]).not.toBeNull();
      // The sky getting lighter from one picture to the next is the start of a flash.
      if (flash > shown + .05) rises.push(ms / 1000);
      shown = flash;
    }
    expect(rises.length).toBeGreaterThanOrEqual(8);
    for (let i = 2; i < rises.length; i++) expect(rises[i]! - rises[i - 2]!).toBeGreaterThan(1);
  }
  // The same, step by step. A bolt is let through.
  const light = skylight(), later = showdown(85, .32)!.flash;
  expect(light([{ bolts: 1, since: 0 }], [7], 10)).toEqual({ strike: 0, flash: 1 });
  // The room's clock goes back into its glow: it goes on fading by the screen's clock and does not start again.
  const faded = light([{ bolts: 1, since: .02 }], [7], 10.32);
  expect(faded.strike).toBe(0);
  expect(faded.flash).toBeCloseTo(later, 9);
  expect(later).toBeLessThan(.2);
  // The room's clock goes far on, to another fight's bolt: that one waits out the 1.2 s, and is seen if it still glows then.
  expect(light([{ bolts: 1, since: 1.6 }, { bolts: 2, since: 0 }], [7, 9], 10.6)).toEqual({ strike: -1, flash: 0 });
  expect(light([{ bolts: 1, since: 2.2 }, { bolts: 2, since: .3 }], [7, 9], 11.25).strike).toBe(1);
  // A screen that shows no sky for a moment (the tank) does not get the rest of a glow when it comes back.
  const tank = skylight();
  expect(tank([{ bolts: 1, since: 0 }], [7], 20).flash).toBe(1);
  expect(tank([{ bolts: 1, since: .05 }], [7], 20.05, true)).toEqual({ strike: -1, flash: 0 });
  expect(tank([{ bolts: 1, since: .1 }], [7], 20.1)).toEqual({ strike: -1, flash: 0 });
  // Nor does a bolt whose fight was gone for a picture.
  const gone = skylight();
  expect(gone([{ bolts: 1, since: 0 }], [7], 30).flash).toBe(1);
  expect(gone([null], [0], 30.05)).toEqual({ strike: -1, flash: 0 });
  expect(gone([{ bolts: 1, since: .1 }], [7], 30.1)).toEqual({ strike: -1, flash: 0 });
});

it('a boat with nothing to do goes on its break after a while, and anything it does ends that', () => {
  const idle = { cast: false, pulling: false }, all = breaks();
  // Nobody arrives with a mug in hand, and nobody unheard of has one.
  all.note('bob', idle, 5000);
  expect(all.cocoa('bob', 5000)).toBe(-1);
  expect(all.cocoa('carol', 1e9)).toBe(-1);
  // Hearing the same idle boat again does not start its clock over.
  for (let now = 5250; now < 5000 + COCOA_MS; now += 250) all.note('bob', idle, now);
  expect(all.cocoa('bob', 4999 + COCOA_MS)).toBe(-1);
  expect(all.cocoa('bob', 5000 + COCOA_MS)).toBe(0);
  expect(all.cocoa('bob', 8000 + COCOA_MS)).toBe(3);
  // A cast, a hand on the wreck or a dive ends it, and it is a whole break's wait from the end of that.
  let now = 100000;
  for (const busy of [{ cast: true, pulling: false }, { cast: false, pulling: true }, { ...idle, dive: { start: 1 } }]) {
    expect(all.cocoa('bob', now)).toBeGreaterThan(0);
    all.note('bob', busy, now);
    expect(all.cocoa('bob', now)).toBe(-1);
    all.note('bob', busy, now + 9000);
    // A page that froze with its line out still has it out.
    expect(all.cocoa('bob', now + 9000 + 2 * COCOA_MS)).toBe(-1);
    all.note('bob', idle, now + 9250);
    expect(all.cocoa('bob', now + 8999 + COCOA_MS)).toBe(-1);
    expect(all.cocoa('bob', now + 9000 + COCOA_MS)).toBe(0);
    now += 100000;
  }
  // Whoever leaves and comes back starts from then.
  all.leave('bob');
  expect(all.cocoa('bob', now)).toBe(-1);
  all.note('bob', idle, now);
  expect(all.cocoa('bob', now + COCOA_MS - 1)).toBe(-1);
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
