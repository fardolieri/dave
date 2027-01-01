import { expect, it } from 'vitest';
import { TARN, growLand, groundAt } from '../src/core/gloam';
import { createMere } from '../src/core/gloammere';

it('GLOAM: the birds of the tarn stay on its water, a row of chicks behind the old one, and whoever comes later finds them in the same place', () => {
  const land = growLand(), early = createMere(), late = createMere(), from = 1_900_000_000_000, eye = { x: TARN.x, z: TARN.z - 22 };
  let leaps = 0, shallowest = -9, row = 0, apart = 0;
  for (let i = 0; i < 30 * 240; i++) {
    const t = i / 30, a = early.go(from + t * 1000, t, eye, [], 0.5);
    for (const b of a.birds) shallowest = Math.max(shallowest, groundAt(land, b.x, b.z));
    for (let k = 3; k < 7; k++) row = Math.max(row, Math.hypot(a.birds[k]!.x - a.birds[k - 1]!.x, a.birds[k]!.z - a.birds[k - 1]!.z));
    if (t < 120) continue;
    const b = late.go(from + t * 1000, t, eye, [], 0.5);
    if (a.fish && b.fish && a.fish.x === b.fish.x) leaps++; else if (a.fish || b.fish) leaps = -1e9;
    if (t > 200) apart = Math.max(apart, Math.hypot(a.birds[0]!.x - b.birds[0]!.x, a.birds[0]!.z - b.birds[0]!.z));
  }
  expect(shallowest).toBeLessThan(-0.6);
  expect(row).toBeLessThan(5);
  expect(apart).toBeLessThan(3);
  expect(leaps).toBeGreaterThan(0);
  // Somebody runs up to them: they are off, and farther from them soon after.
  const first = early.go(from + 240_000, 240, eye, [], 0.5).birds[0]!, comer = { x: first.x + 4, z: first.z, speed: 5.5 }, was = 4;
  let told = '';
  for (let i = 1; i < 60 * 5; i++) for (const e of early.go(from + 240_000 + i * 17, 240 + i / 60, eye, [comer], 0.5).told) told += e.what;
  expect(told).toContain('flap');
  expect(Math.hypot(first.x - comer.x, first.z - comer.z)).toBeGreaterThan(was + 2);
});

it.each([[0.1, 3], [0.6, 3], [0.1, 7], [0.1, 10]])('GLOAM: two friends see the birds flee to the same side from who swims round in the tarn, %s radians a second %s m from its middle', (pace, out) => {
  const a = createMere(), b = createMere(), from = 1_900_000_000_000, eye = { x: TARN.x, z: TARN.z - 22 };
  let apart = 0, longest = 0, close = 0;
  const swimmer = (t: number) => ({ x: TARN.x + Math.cos(t * pace) * out, z: TARN.z + Math.sin(t * pace) * out, speed: out * pace });
  let q = { x: 0, z: 0 };
  for (let i = 0; i < 30 * 300; i++) {
    const t = i / 30, p = a.go(from + t * 1000, 500 + t, eye, [swimmer(t)], 0.5).birds[0]!;
    // The friend's page draws two pictures of three, and hears of the swimmer a little late.
    if (i % 3) q = b.go(from + t * 1000 + 40, 77 + t, eye, [swimmer(Math.max(0, t - 0.15))], 0.5).birds[0]!;
    else continue;
    apart = Math.hypot(p.x - q.x, p.z - q.z) > 5 ? apart + 1 / 20 : 0; longest = Math.max(longest, apart);
    if (t > 5 && Math.hypot(p.x - swimmer(t).x, p.z - swimmer(t).z) < 3) close += 1 / 20;
  }
  expect(longest).toBeLessThan(6);
  expect(close).toBeLessThan(6);
});
