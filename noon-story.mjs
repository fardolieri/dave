// Noon's weak spots, each one picture, and the same spots at dusk, at night and in rain, to see those stay as they are.
export const hour = 0.5;
const places = process.env.SPOTS ? JSON.parse(process.env.SPOTS) : [
  ['meadow', -100, 60, 2.4, -0.06, 0.45, 'clear'], ['deep', 20, 10, -0.6, 0.02, 0.5, 'clear'], ['down', -100, 60, 2.4, -0.55, 0.5, 'clear'],
  ['limes', -100, 60, 1.2, 0.12, 0.5, 'clear'], ['crag', 24, 4, 0.9, -0.1, 0.5, 'clear'], ['far', 62, 92, 0.6, -0.05, 0.5, 'clear'],
  ['dusk', -100, 60, 2.4, -0.06, 0.7, 'clear'], ['night', 20, 10, -0.6, 0.02, 0.95, 'clear'], ['rain', 20, 10, -0.6, 0.02, 0.5, 'rain'],
  ...(process.env.MORE ? JSON.parse(process.env.MORE) : []),
];
const ONLY = process.env.ONLY?.split(',');
export default async ({ go, put, page }) => {
  for (const [name, x, z, yaw, pitch, hour, sky] of places) {
    if (ONLY && !ONLY.includes(name)) continue;
    await page.evaluate(([hour, sky]) => window.g_ann.pin({ hour, sky }), [hour, sky]);
    await put(x, z, yaw, pitch);
    await go(0.5, { walk: [0, -1] }, false);
    await go(0.5, { walk: [0, -1] });
  }
};
