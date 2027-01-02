// Fells a tree by the shore at dusk, lights a fire with the wood, sits down by it, and it gets dark.
export const hour = 0.7;
const AXE = 2, FIRE = 11, SIT = 13;
const ease = (u) => u * u * (3 - 2 * u);
export default async ({ go, put, page, pad, step }) => {
  const [x, z] = JSON.parse(process.env.TREE ?? '[-179,-58.3]'), yaw = Number(process.env.YAW ?? 1.57), off = Number(process.env.OFF ?? 1.35);
  await put(x + Math.sin(yaw) * off, z + Math.cos(yaw) * off, yaw, -0.08);
  await go(1.2, {}, false);
  const many = () => page.evaluate(() => window.g_ann.fires().wood);
  await pad({ down: [AXE] });
  for (let i = 0; i < 24 * 9 && !(await many()); i++) await step();
  await go(0.2, { down: [] }); await go(3.4, { look: [0.1, -0.05] });
  await go(0.05, { look: [0, 0] });
  // A few steps aside, out of the trunk's way.
  await go(1.5, { walk: [0.9, 0.25] }); await go(0.4, { walk: [0, 0] });
  await pad({ down: [FIRE] }); await step(); await step(); await pad({ down: [] });
  await go(2.2, {});
  await pad({ down: [SIT] }); await step(); await step(); await pad({ down: [] });
  const n = 24 * Number(process.env.LONG ?? 13);
  await pad({ look: [0.34, 0.02] });
  for (let i = 0; i < n; i++) { const u = i / n; await page.evaluate((h) => window.g_ann.pin({ hour: h, sky: 'clear' }), 0.7 + 0.2 * ease(Math.min(1, u * 1.25))); if (i === Math.round(n * 0.72)) await pad({ look: [0, 0] }); await step(); }
  await pad({ look: [0, 0] });
  console.log(JSON.stringify(await page.evaluate(() => [window.g_ann.fires(), window.g_ann.fells(), window.g_ann.me()])));
};
