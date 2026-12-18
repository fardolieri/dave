import { expect, it } from 'vitest';
import { buy, fight, hook, land, STARFALL, sweep, tideAt } from '../src/core/haul';
import { course, dive, FINISH, GATES, gateAt, joinable, needed } from '../src/core/hauldive';
import { parseSkipper } from '../src/core/haulsave';

// A fishing trip at 60 Hz. The clicker starts on the bite, the angler reads the moving target.
function trip(id: number, reel: number, interval: number, wait = false) {
  const skipper = { ...parseSkipper(null), reel };
  let wins = 0;
  for (let i = 0; i < 100; i++) {
    const line = fight(id, i * 0.61);
    let next = 0, left = line.max;
    for (let frame = 0; frame < 900; frame++) {
      if (frame < next) continue;
      const m = line.meter(frame / 60, skipper, false);
      if (wait && m.surge) continue;
      if (!interval && (!m.ready || Math.abs(m.position - m.center) > m.width * .15)) continue;
      left -= line.strike(m);
      next = frame + Math.max(interval, 12);
      if (line.misses >= 2) break;
      if (left <= 0) { wins++; break; }
    }
  }
  return wins;
}

it('blind clicking cannot clear a fishing ground, even with the best reel', () => {
  for (const id of [0, 4, 13, 24, 30, 34]) for (const reel of [0, 6]) {
    expect(trip(id, reel, 0)).toBe(100);
    for (const interval of [6, 15, 20, 30]) expect(trip(id, reel, interval)).toBeLessThan(5);
  }
});

it('every guardian can be landed without risking a counter, even on the first reel', () => {
  for (let id = 30; id < 35; id++) expect(trip(id, 0, 0, true)).toBe(100);
});

it('the leap gives one counter, a mistimed pull costs a heart and letting go costs nothing', () => {
  const s = parseSkipper(null);
  for (let id = 30; id < 35; id++) {
    const line = fight(id, 0), early = fight(id, 0), patient = fight(id, 0);
    let countered = false, missed = false;
    for (let ms = 0; ms < 4500; ms += 10) {
      const m = line.meter(ms / 1000, s, false);
      if (!m.surge) continue;
      const leap = sweep(id, ms / 1000).leap!;
      expect(m.position).toBeCloseTo(1 - leap);
      expect(m.lap).toBe(3);
      if (!missed) {
        expect(early.strike(m)).toBe(0);
        expect(early.misses).toBe(1);
        missed = true;
      }
      if (!countered && m.perfect) {
        expect(line.strike(m)).toBe(3);
        expect(line.strike(m)).toBe(0);
        expect(line.misses).toBe(1);
        countered = true;
      }
      patient.meter(ms / 1000, s, false);
    }
    expect(countered).toBe(true);
    expect(patient.misses).toBe(0);
    expect(patient.meter(4, s, false).surge).toBe(false);
  }
  for (let id = 0; id < 30; id++) expect(sweep(id, 2.7).leap).toBeNull();
});

it('a second click in the same sweep strains the line without advancing it', () => {
  const line = fight(0, 0);
  const m = line.meter(.5, parseSkipper(null), false);
  expect(line.strike(m)).toBe(2);
  expect(line.strike(m)).toBe(0);
  expect(line.misses).toBe(1);
});

it('every tide has one shared starfall clear of salvage, with different timing across tides', () => {
  const starts = new Set<number>();
  const room = 1797498017789;
  for (let tide = 0; tide < 100; tide++) {
    const seconds: number[] = [];
    for (let i = 0; i < 100; i++) {
      const t = tideAt(100000 * tide + i * 1000, room);
      if (t.starfall === null) continue;
      expect(t.active).toBe(false);
      expect(t.starfall).toBe(seconds.length);
      seconds.push(i);
    }
    expect(seconds).toHaveLength(STARFALL);
    starts.add(seconds[0]!);
  }
  expect(starts.size).toBeGreaterThan(10);
});

it('only consecutive perfect pulls gild a regular starfall cast, and extra clicks still snap it', () => {
  const s = parseSkipper(null);
  const line = fight(24, 0, true);
  function target(f: typeof line, lap: number, perfect = true) {
    for (let ms = 0; ms < 6000; ms++) {
      const m = f.meter(ms / 1000, s, false);
      if (m.lap === lap && m.perfect === perfect && Math.abs(m.position - m.center) < m.width * .4) return m;
    }
    throw new Error('No matching pull');
  }
  const first = target(line, 0);
  expect(line.strike(first)).toBe(2);
  expect(line.stars).toBe(1);
  expect(line.strike(first)).toBe(0);
  expect(line.stars).toBe(0);
  expect(line.misses).toBe(1);
  // An ordinary hit breaks the streak until gold is secured.
  for (const [i, stars] of [1, 0, 1, 2, 2].entries()) {
    const perfect = i !== 1 && i !== 4;
    expect(line.strike(target(line, i + 1, perfect))).toBe(perfect ? 2 : 1);
    expect(line.stars).toBe(stars);
  }
  expect(line.strike(target(line, 5))).toBe(0);
  expect(line.misses).toBe(2);
  for (const other of [fight(0, 0), fight(25, 0, true), fight(30, 0, true)]) {
    other.strike(target(other, 0));
    other.strike(target(other, 1));
    expect(other.stars).toBe(0);
  }
});

it('crews share a course, score each gate once, and can join after the start', () => {
  const a = dive(678, 678), b = dive(678, 678 + gateAt(2));
  expect(b.next).toBe(3);
  expect(a.gates).toEqual(b.gates);
  expect(a.gates).not.toEqual(course(300));
  for (const [i, gate] of a.gates.entries()) {
    expect(gate.lane).not.toBe(a.gates[i - 1]?.lane ?? 0);
    for (const d of [a, b]) {
      d.advance(678 + gate.at - 200, gate.lane);
      d.advance(678 + gate.at);
    }
    a.meet(b.me);
    a.meet(b.me);
  }
  expect(a.score()).toEqual({ count: GATES, together: GATES - 3, split: 0, beacons: 0, bonus: 0, points: GATES * 2 - 3 });
  expect(b.chain).toBe(GATES - 3);
  const idle = dive(678, 678);
  idle.advance(678 + FINISH);
  expect(idle.score().count).toBe(0);
});

it('sharing a fork pays for different routes and never counts a message twice', () => {
  const a = dive(0, 0), b = dive(0, 0);
  for (const gate of a.gates) {
    a.advance(gate.at - 100, gate.lane);
    b.advance(gate.at - 100, gate.fork ?? gate.lane);
    a.advance(gate.at);
    b.advance(gate.at);
    a.meet(b.me);
    b.meet(a.me);
    a.meet(b.me);
  }
  expect(a.score()).toEqual({ count: 18, together: 18, split: 4, beacons: 3, bonus: 12, points: 60 });
  expect(b.score()).toEqual(a.score());
  expect([0, 1, 4].map(needed)).toEqual([15, 25, 53]);
});

it('a solo rescue needs three clean stretches ending on blue, with one stretch to spare', () => {
  const d = dive(0, 0);
  for (const [i, gate] of d.gates.entries()) {
    if (i !== 2) d.advance(gate.at - 100, gate.fork ?? gate.lane);
    d.advance(gate.at);
    expect(d.score().beacons).toBe(Math.max(0, Math.floor((i + 1) / 4) - 1));
  }
  expect(d.score()).toMatchObject({ count: 17, bonus: 12, points: 29 });
});

it('a friend can save a missed stretch, even with late frames, but a spectator earns nothing', () => {
  const a = dive(0, 0), b = dive(0, 0), idle = dive(0, 0);
  for (const gate of a.gates) {
    if (gate.fork === null) continue;
    a.advance(gate.at - 100, gate.lane);
    b.advance(gate.at - 100, gate.fork);
    a.advance(gate.at);
    b.advance(gate.at);
    if (a.next === 12) break;
  }
  expect(a.score().beacons).toBe(0);
  a.meet({ ...b.me, start: 5 });
  expect(a.score().beacons).toBe(0);
  a.meet(b.me);
  a.meet(b.me);
  b.meet(a.me);
  expect(a.score()).toEqual({ count: 3, together: 3, split: 3, beacons: 3, bonus: 12, points: 27 });
  expect(b.score()).toEqual(a.score());
  idle.meet(a.me);
  idle.meet(b.me);
  expect(idle.score().beacons).toBe(0);
  idle.advance(FINISH);
  expect(idle.score()).toMatchObject({ beacons: 3, count: 0, bonus: 0, points: 0 });
});

it('a blue ring and three hits by another rider do not make a clean stretch', () => {
  const d = dive(0, 0);
  d.advance(FINISH);
  d.meet({ start: 0, lane: 0, hits: 0x7777, forks: 0 });
  d.meet({ start: 0, lane: 0, hits: 0x8888, forks: 0x8888 });
  expect(d.score().beacons).toBe(0);
});

it('ten minutes at the same spot cannot earn another boat, even with full gear and all the coins', () => {
  for (const interval of [55, 120, 200, 320, 500, 700, 1000]) {
    const s = { ...parseSkipper(null), coins: 999999, luck: 6, reel: 6, shared: [0, 1, 30] };
    let t = 0, attempts = 0;
    while (t < 600000) {
      const n = ++attempts;
      const fish = hook(0, s.luck, () => .5 + .49 * Math.sin(n * 7.31));
      const line = fight(fish.id, n * .63);
      const bite = t + 2325 + Math.sin(n * 93) * 775;
      let left = line.max, again = bite;
      for (; t < bite + 15000; t += interval) {
        if (t < again) continue;
        again = t + 190;
        left -= line.strike(line.meter((t - bite) / 1000, s, false));
        if (line.misses >= 2 || left <= 0) break;
      }
      if (left <= 0) land(s, fish, false);
      expect(buy(s, 'hull', t)).toBe(false);
      t += 900;
    }
    expect(attempts).toBeGreaterThan(50);
    expect(s.hull).toBe(0);
    if (interval <= 320) expect(s.landed).toBe(0);
  }
  // One tap for every ring, always to the same side: some are taken, never enough.
  let best = 0;
  for (let start = 0; start < 100; start++) for (const lane of [-1, 0, 1]) {
    const d = dive(start, start);
    for (const gate of d.gates) d.advance(start + gate.at - 300, lane);
    d.advance(start + FINISH);
    best = Math.max(best, d.score().count);
  }
  expect(best).toBeGreaterThan(0);
  expect(best).toBeLessThan(needed(0));
});

it('only offers a shared course if the remaining rings can still pay for the risk', () => {
  expect(joinable(7000, 0)).toBe(true);
  expect(joinable(7000, 2)).toBe(false);
  for (let round = 0; round < 10; round++) {
    for (let now = 0; now < 11000; now += 100) {
      if (!joinable(now, round)) continue;
      const run = dive(0, now, round);
      expect(run.gates.filter(g => g.at >= now + 1000).length).toBeGreaterThanOrEqual(needed(round));
    }
  }
});
