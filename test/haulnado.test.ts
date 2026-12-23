import { expect, it } from 'vitest';
import { BLOWS, chest } from '../src/core/haul';
import { COW, eye, flyers, GOLD, loot, SCHOOL } from '../src/core/haulnado';

const moments = Array.from({ length: BLOWS * 20 }, (_, i) => i / 20);

it('fish come and go in the fishnado, each only once, some of them golden, and one cow', () => {
  const seen = new Map<number, { kind: number; from: number; to: number }>();
  for (const since of moments) {
    const all = flyers(since);
    expect(all.length).toBeLessThanOrEqual(SCHOOL + 1);
    expect(new Set(all.map(({ key }) => key)).size).toBe(all.length);
    for (const { key, kind, flown } of all) {
      expect(flown).toBeGreaterThanOrEqual(0);
      expect(flown).toBeLessThan(1);
      const known = seen.get(key);
      // The same fish all the way, without a gap.
      if (known) { expect(known.kind).toBe(kind); expect(since - known.to).toBeLessThan(.051); known.to = since; }
      else seen.set(key, { kind, from: since, to: since });
    }
  }
  const kinds = [...seen.values()].map(({ kind }) => kind), count = (kind: number) => kinds.filter(k => k === kind).length;
  expect(count(COW)).toBe(1);
  expect(count(GOLD)).toBeGreaterThan(4);
  for (const kind of [0, 1, 2]) expect(count(kind)).toBeGreaterThan(12);
  // The sky is full of them, from soon after it comes until just before it goes.
  for (const since of moments) if (since > 4 && since < BLOWS - 5) expect(flyers(since).length).toBeGreaterThan(SCHOOL * .7);
  expect(flyers(0).length).toBeLessThan(3);
  expect(flyers(BLOWS - .01).length).toBeLessThan(3);
});

it('they fly up out of the sea and back into it, in one go, and hang still for whoever wants less motion', () => {
  const step = 1 / 20, last = new Map<number, number[]>(), hung = new Map<number, string>();
  for (const since of moments) {
    for (const { key, turn, out, up } of flyers(since)) {
      const at = [Math.cos(turn) * out, up, Math.sin(turn) * out], before = last.get(key);
      expect(up).toBeGreaterThanOrEqual(0);
      expect(Math.hypot(...at)).toBeLessThan(7);
      if (before) expect(Math.hypot(...at.map((n, i) => n - before[i]!)) / step).toBeLessThan(14);
      last.set(key, at);
    }
    for (const { key, turn, out, up } of flyers(since, true)) {
      expect(hung.get(key) ?? `${turn} ${out} ${up}`).toBe(`${turn} ${out} ${up}`);
      hung.set(key, `${turn} ${out} ${up}`);
    }
  }
});

it('all of it together is worth more than a won derby and less than three, in any water', () => {
  const all = new Map(moments.flatMap(since => flyers(since)).map(({ key, kind }) => [key, kind]));
  for (const depth of [0, 2, 4, 7, 15]) {
    const sum = [...all.values()].reduce((n, kind) => n + loot(kind, depth), 0);
    expect(sum).toBeGreaterThan(chest(1, depth));
    expect(sum).toBeLessThan(3 * chest(1, depth));
    expect(loot(0, depth)).toBeLessThan(loot(GOLD, depth));
    expect(loot(GOLD, depth)).toBeLessThan(loot(COW, depth));
  }
});

it('the twister comes in from one side, stays about the middle for most of it, and leaves by the other', () => {
  expect(eye(0).across).toBeLessThan(-1.1);
  expect(eye(BLOWS).across).toBeGreaterThan(1.1);
  expect([eye(0).strength, eye(BLOWS / 2).strength, eye(BLOWS).strength]).toEqual([0, 1, 0]);
  const middle = moments.filter(since => Math.abs(eye(since).across) < .5);
  expect(middle.length / moments.length).toBeGreaterThan(.6);
});
