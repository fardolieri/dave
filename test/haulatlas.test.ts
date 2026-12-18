import { expect, it } from 'vitest';
import { fight, hook, land, packBoat, parseBoat, SPECIES, type BoatFrame } from '../src/core/haul';
import { atlasTrack, bounty, contract, FIRST, frontier, logCatch, parseAtlas, SEAS, TITANS } from '../src/core/haulatlas';
import { ATLAS, course, credits, dive, LEGS, lengthOf, marked, needed, pearlRate, ROUTES, spare, TRACKS, validDive } from '../src/core/hauldive';
import { parseSkipper } from '../src/core/haulsave';

it('plays all 100 crossings with a perfect solo pilot and times the actual courses, casts and fights', () => {
  const a = parseAtlas(null), s = parseSkipper(null);
  a.sea = 1;
  let seed = 8, diving = 0, fishing = 0, casts = 0;
  function roll() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  }
  for (let route = 0; route < ROUTES; route++) {
    expect(a.route).toBe(route);
    expect(a.sea).toBe(frontier(a) + 1);
    for (; a.leg < LEGS; a.leg++) {
      const track = atlasTrack(a);
      const run = dive(0, 0, track);
      const copy = dive(0, 0, track);
      for (const g of run.gates) {
        if (g.rule === 'switch') run.advance(g.at - 560, g.first);
        if (g.rule !== 'drift') run.advance(g.at - 180, g.fork ?? g.lane);
        run.advance(g.at);
      }
      expect(run.score().count).toBe(lengthOf(track));
      expect(run.failed).toBe(false);
      expect(validDive(run.me)).toBe(true);
      const f: BoatFrame = { dive: run.me, cast: false, pulling: false, tide: 0, hull: 4, net: 8, pin: -1, best: 0, caught: -1, pulls: [] };
      const peer = parseBoat(packBoat(f, 1))!.dive!;
      copy.meet(peer);
      copy.meet(peer);
      copy.advance(copy.finish);
      expect(copy.score().beacons).toBe(3);
      expect(marked(peer, run.next - 1)).toBe(true);
      diving += run.finish;
    }
    for (let n = 0; n < 100; n++) {
      const c = contract(a);
      const prize = c.boss ? { id: c.id, weight: SPECIES[c.id]![3], gold: false } : hook(6 + a.sea, 6, roll);
      const line = fight(prize.id, roll() * 6.28, casts % 8 === 0);
      let left = line.max, stars = 0, t = 0;
      for (; t < 15000; t += 20) {
        const m = line.meter(t / 1000, { ...s, reel: 6 }, false);
        if (!m.ready || !m.perfect) continue;
        left -= line.strike(m);
        stars++;
        if (left <= 0) break;
      }
      expect(left).toBeLessThanOrEqual(0);
      fishing += 1550 + roll() * 1550 + t + 850;
      casts++;
      prize.gold ||= line.stars === 2;
      land(s, prize, true, bounty(a));
      if (logCatch(a, prize.id, prize.weight >= SPECIES[prize.id]![3], prize.gold, true, true, stars)) break;
    }
    expect(a.route).toBe(route + 1);
    expect(parseAtlas(JSON.stringify(a))).toEqual(a);
  }
  const hours = (diving + fishing) / 3600000;
  expect(hours).toBeGreaterThan(9);
  expect(hours).toBeLessThan(12);
  expect(Number.isSafeInteger(s.coins)).toBe(true);
  expect(SPECIES.length).toBe(TITANS + SEAS.length);
});

it('does not count old catches, salvage, premature boss wins or repeated species towards a new objective', () => {
  const a = parseAtlas('{"sea":1,"route":2,"leg":3}');
  for (const id of [FIRST, FIRST, 25, 30, FIRST + 5, TITANS]) logCatch(a, id, true, true, true, true, 4);
  expect(a.fish).toBe(2);
  expect(contract(a).progress).toBe(1);
  expect(contract(a).boss).toBe(false);
  expect(parseAtlas('{"route":-1,"leg":4,"sea":99,"forge":21}')).toEqual(parseAtlas(null));
});

it('a wrong order, early pulse, extra tap or a turn on a red cross costs the ring', () => {
  const d = dive(0, 0, TRACKS - 1);
  const seen = new Set<string>();
  for (const g of d.gates) {
    seen.add(g.rule);
    if (g.rule === 'switch' || g.rule === 'ring') d.advance(g.at - 400, g.lane);
    d.advance(g.at - (g.rule === 'pulse' ? g.window + 1 : 100), g.lane);
    d.advance(g.at);
  }
  expect(seen.size).toBe(4);
  expect(d.score().count).toBe(0);
  expect(d.failed).toBe(true);
  const bad = { ...d.me, extra: [1, 2] };
  expect(validDive(bad)).toBe(false);
  expect(validDive({ ...bad, extra: Array(12).fill(0) })).toBe(false);
  expect(validDive({ ...bad, track: TRACKS })).toBe(false);
  expect(validDive({ ...bad, track: ATLAS, extra: [1, 0, 0, 0, 16, 0] })).toBe(false);
});

it('keeps new species and longer dives out of fields checked by the old fleet', () => {
  const d = dive(0, 0, ATLAS);
  const boat = { hull: 4, net: 8, pin: FIRST, caught: TITANS, buddy: FIRST + 1, best: 7000,
    cast: true, challenge: { id: TITANS, bite: 1024 }, pulling: false, tide: 0, pulls: [], dive: d.me };
  const packet = packBoat(boat, 12);
  const old = JSON.parse(packet);
  expect(old).toMatchObject({ pin: -1, caught: -1 });
  for (const key of ['buddy', 'display', 'guardian', 'challenge', 'dive']) expect(old[key]).toBeUndefined();
  expect(parseBoat(packet)).toMatchObject(boat);
  old.atlas.challenge.id = 99;
  expect(parseBoat(JSON.stringify(old))).toBeNull();
});

it('each sea raises the pressure and deliberate inputs can beat every course without a friend', () => {
  for (let i = 0; i < TRACKS; i++) {
    const d = dive(176, 176, i);
    for (const gate of d.gates) {
      if (gate.rule === 'switch') d.advance(176 + gate.at - 560, gate.first);
      if (gate.rule !== 'drift') d.advance(176 + gate.at - 200, gate.lane);
      d.advance(176 + gate.at);
    }
    expect(d.score().count).toBe(d.gates.length);
    if (i > 0 && i < 5) expect(d.finish).toBeGreaterThan(dive(176, 176, i - 1).finish);
  }
  for (const track of [1, 4, ATLAS, TRACKS - 1]) {
    const d = dive(0, 0, track);
    for (let t = 0; t <= d.finish; t += 90) d.advance(t, t % 3 - 1);
    expect(d.failed).toBe(true);
    expect(d.score().count).toBe(0);
  }
});

it('the last course takes a careful pilot, not a perfect one, and a careless one cannot pass it', () => {
  // Slip on a plain ring or a rest with chance p, on a late hit with 1.5 p, on a two-step turn with 2 p.
  let seed = 7;
  const roll = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
  function cleared(track: number, p: number) {
    let wins = 0;
    for (let n = 0; n < 2000; n++) {
      let slips = 0;
      for (const g of course(n * 977, track)) if (roll() < p * (g.rule === 'pulse' ? 1.5 : g.rule === 'switch' ? 2 : 1)) slips++;
      if (slips <= spare(track)) wins++;
    }
    return wins / 2000;
  }
  expect(cleared(4, .07)).toBeGreaterThan(.6);
  expect(cleared(ATLAS, .1)).toBeGreaterThan(.6);
  expect(cleared(TRACKS - 1, .04)).toBeGreaterThan(.35);
  expect(cleared(TRACKS - 1, .04)).toBeLessThan(.6);
  expect(cleared(TRACKS - 1, .1)).toBeLessThan(.02);
  expect([0, 4, 9, ATLAS, TRACKS - 1].map(spare)).toEqual([3, 5, 7, 9, 6]);
  for (let t = 0; t < TRACKS; t++) expect(needed(t)).toBe(lengthOf(t) - spare(t));
  expect(spare(TRACKS - 1) / lengthOf(TRACKS - 1)).toBeLessThan(spare(ATLAS) / lengthOf(ATLAS) / 2);
});

it('a pearl is worth more on every deeper course, so riding along on an easier one cannot pay a deep rate', () => {
  expect([0, 4, 9, ATLAS, TRACKS - 1].map(pearlRate)).toEqual([1, 16, 16, 200, 102400]);
  for (let t = 1; t < TRACKS; t++) expect(pearlRate(t)).toBeGreaterThanOrEqual(pearlRate(t - 1));
});

it('a friend’s course counts for my own voyage only if it asks at least as many pearls', () => {
  // The first leg of the next crossing is shorter than the last leg of this one, and the first Atlas
  // course shorter than a fourth dive in a row at home.
  expect([needed(ATLAS + 17), needed(ATLAS + 18), needed(9), needed(ATLAS)]).toEqual([79, 67, 101, 67]);
  expect(credits(ATLAS + 18, ATLAS + 17)).toBe(false);
  expect(credits(ATLAS, 9)).toBe(false);
  expect(credits(0, TRACKS - 1)).toBe(false);
  expect(credits(TRACKS - 1, 0)).toBe(true);
  expect(credits(ATLAS + 17, ATLAS + 18)).toBe(true);
  for (let t = 0; t < TRACKS; t++) expect(credits(t, t)).toBe(true);
});
