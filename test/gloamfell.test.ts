import { expect, it, vi } from 'vitest';
import { createAxe } from '../src/client/gloamaxe';
import { growLand, growWood, groundAt } from '../src/core/gloam';
import { FORGETS, GROWS, REGROWS, before, blowText, fallsFor, inRow, lying, newer, parseBlow, tips, trunksOf, type Fell } from '../src/core/gloamfell';

const land = growLand(), wood = growWood(land), trunks = trunksOf(wood);

it('GLOAM: what an axe did reaches a friend as it was told, and nonsense does not', () => {
  const fells: Fell[] = [{ tree: 3, hits: 2, at: 1_900_000_000_123, way: 1.25 }, { tree: trunks.length - 1, hits: 6, at: 5, way: -3 }];
  expect(parseBlow(blowText({ fells }), trunks.length)).toEqual({ fells });
  expect(parseBlow(blowText({ swing: 1234.4, kind: 2 }), trunks.length)).toEqual({ swing: 1234, kind: 2 });
  for (const t of ['["x"', '["x"]', '["x",0]', '["x",-1]', '["x",5,3]', '["x",5,1,1]', `["x",0,[${trunks.length},1,5,0]]`, '["x",0,[0.5,1,5,0]]', '["x",0,[1,0,5,0]]', '["x",0,[1,1,null,0]]', '["x",0,7]', 4]) expect(parseBlow(t, trunks.length)).toBeNull();
});

it('GLOAM: the blows of a row come one after the other, and start anew after a pause', () => {
  let last = { at: -1e9, kind: 0 };
  expect([0, 985, 1990, 2975, 4600].map((at) => (last = { at, kind: inRow(last, at) }).kind)).toEqual([0, 1, 2, 0, 0]);
});

it('GLOAM: two who strike one tree agree on it, whoever heard of whom first', () => {
  const at = 1_900_000_000_000, f = (hits: number, after: number, way = 0): Fell => ({ tree: 0, hits, at: at + after * 1000, way });
  for (const [a, b, want] of [
    [f(1, 0), f(2, 1), f(2, 1)], [f(2, 0), f(1, 1), f(2, 0)], [f(3, 0), f(1, FORGETS + 1), f(1, FORGETS + 1)],
    // Felled by both in one moment: it lies as the earlier blow drove it, and no later one stands it up again.
    [f(4, 0, 1), f(4, 0.2, 2), f(4, 0, 1)], [f(4, 0), f(1, 5), f(4, 0)], [f(4, 0), f(1, FORGETS + 9), f(4, 0)], [f(4, 0), f(1, 500), f(1, 500)], [f(3, 0), f(4, 1), f(4, 1)],
  ] as const) { expect(newer(a, b, 4)).toEqual(want); expect(newer(b, a, 4)).toEqual(want); }
});

it('GLOAM: a felled tree tips ever faster, lies on the ground it fell on, and an axe finds the one in front of it', () => {
  for (const t of trunks.filter((_, i) => i % 40 === 0)) {
    const to = lying(t, 1, (x, z) => groundAt(land, x, z)).to, lands = fallsFor(t.tall, to);
    expect(tips(lands * 0.5, t.tall, to)).toBeLessThan(to * 0.25);
    expect(tips(lands, t.tall, to)).toBeCloseTo(to, 1);
    expect(tips(lands + 5, t.tall, to)).toBeCloseTo(to, 3);
  }
  const t = trunks[0]!, all = trunks.keys(), b = { x: t.at.x + t.r + 1, z: t.at.z, yaw: Math.PI / 2 };
  expect(before(trunks, all, b)?.tree).toBe(0);
  expect(before([t], [0], { ...b, yaw: -Math.PI / 2 })).toBeNull();
});

it('GLOAM: a tree felled for everyone stands again for everyone, and only then an axe takes it', () => {
  vi.useFakeTimers();
  try {
    let cut = 0;
    const app = (say: (text: string) => void) => createAxe({ land, wood, stems: trunks.map((t) => ({ x: t.at.x, z: t.at.z, r: t.r })), roomNow: () => Date.now(), say, others: () => [], behind: 140, felled: () => { cut++; } });
    const bob = app(() => undefined), alice = app((text) => { bob.hears(text); }), tree = trunks.findIndex((t) => t.takes === 4), t = trunks[tree]!;
    const body = { x: t.at.x + t.r + 1, y: t.at.y, z: t.at.z, yaw: Math.PI / 2, vx: 0, vy: 0, vz: 0, ground: true, swims: false };
    const hews = (s: number) => { for (let i = 0; i < s * 20; i++) { vi.advanceTimersByTime(50); alice.go(body, body.yaw, true, performance.now(), 0.05); alice.settles(); bob.settles(); } };
    hews(6);
    expect(alice.fells.get(tree)?.hits).toBe(4);
    // Wood for one of them, who struck the last blow.
    expect(cut).toBe(1);
    expect(bob.fells.get(tree)).toEqual({ ...alice.fells.get(tree)!, at: Math.round(alice.fells.get(tree)!.at), way: expect.closeTo(alice.fells.get(tree)!.way, 2) });
    const fell = alice.fells.get(tree)!.at;
    vi.advanceTimersByTime((REGROWS + GROWS - 12) * 1000 - (Date.now() - fell));
    hews(6);
    expect(alice.fells.get(tree)?.at).toBe(fell);
    hews(8);
    expect(alice.fells.get(tree)?.at).toBeGreaterThan(fell);
    expect(bob.fells.get(tree)?.hits).toBe(alice.fells.get(tree)?.hits);
  } finally { vi.useRealTimers(); }
});
