// Three pods off a glowing tree; then ducked in the grass with them held out, a wild hart comes, and after three it is a friend.
export const hour = 0.7;
const E = 3, B = 1;
export default async ({ go, until, put, press, page }) => {
  await go(0.1, {}, false);
  const at = await page.evaluate(() => { const old = [0, 1, 3, 4, 6, 7, 8, 10, 11, 13, 14, 16, 17], near = (list, x, z) => list.map((o) => ({ ...o, d: Math.hypot(o.x - x, o.z - z) })).sort((a, b) => a.d - b.d)[0]; const h = near(window.g_ann.bond().harts.map((h, i) => ({ i, x: h.x, z: h.z })).filter((h) => old.includes(h.i)), -138, 20), t = near(window.g_ann.trees(), -120, 30); const all = window.g_ann.bond().harts; let to = null; for (let k = -8; k <= 8; k++) for (const far of [9, 11, 13]) { const a = 1.3 + k * 0.15, x = h.x + Math.sin(a) * far, z = h.z + Math.cos(a) * far, d = Math.min(...all.map((o) => Math.hypot(o.x - x, o.z - z))); if (!to || d - 0.3 * far > to.d) to = { x, z, a, d: d - 0.3 * far }; } return { x: h.x, z: h.z, i: h.i, tx: t.x, tz: t.z, d: h.d, to }; });
  console.log('hart', at.i, 'at', at.x.toFixed(0), at.z.toFixed(0), 'tree', at.tx.toFixed(0), at.tz.toFixed(0), 'apart', at.d.toFixed(0));
  await put(at.tx + 1.5, at.tz + 1.2, Math.atan2(1.5, 1.2), 0.1);
  await go(0.6, {}, false); await go(0.5);
  for (let i = 0; i < 3; i++) { await press(E); await go(0.3); }
  await go(0.3);
  await put(at.to.x, at.to.z, at.to.a, -0.07);
  await press(B); await go(0.6, {}, false);
  await go(1);
  await until((s) => s.near < 7.5, 60, false);
  await until((s) => s.pods < 3, 20);
  await go(1);
  await until((s) => s.pods < 1, 20);
  await go(3.4);
};
