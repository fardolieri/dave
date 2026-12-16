import { expect, it } from 'vitest';
import { fight } from '../src/core/haul';
import { course, dive, FINISH, GATES, gateAt } from '../src/core/hauldive';
import { parseSkipper } from '../src/core/haulsave';

// A fishing trip at 60 Hz. The clicker starts on the bite, the angler reads the moving target.
function trip(id: number, reel: number, interval: number) {
  const skipper = { ...parseSkipper(null), reel };
  let wins = 0;
  for (let i = 0; i < 100; i++) {
    const line = fight(id, i * 0.61);
    let next = 0, left = line.max;
    for (let frame = 0; frame < 900; frame++) {
      if (frame < next) continue;
      const m = line.meter(frame / 60, skipper, false);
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

it('a second click in the same sweep strains the line without advancing it', () => {
  const line = fight(0, 0);
  const m = line.meter(.5, parseSkipper(null), false);
  expect(line.strike(m)).toBe(2);
  expect(line.strike(m)).toBe(0);
  expect(line.misses).toBe(1);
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
  expect(a.score()).toEqual({ count: GATES, together: GATES - 3, points: GATES * 2 - 3 });
  expect(b.chain).toBe(GATES - 3);
  const idle = dive(678, 678);
  idle.advance(678 + FINISH);
  expect(idle.score().count).toBe(0);
});
