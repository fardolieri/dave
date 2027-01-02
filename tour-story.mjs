// Short runs through different places and light, each 1.5 s of every picture, to look for what pops, flickers or looks poor while one moves.
export const hour = 0.45;
const places = [
  ['meadow', -100, 60, 2.4, -0.06, 0.45, 'clear'], ['wood', -30, 20, 1.2, -0.02, 0.33, 'clear'], ['tarn', 62, 92, 0.6, -0.05, 0.3, 'clear'],
  ['deep', 20, 10, -0.6, 0.02, 0.5, 'clear'], ['climb', 0, 0, 0, 0, 0.66, 'clear'], ['ruin', -12, 128, -0.4, -0.02, 0.74, 'clear'], ['night', -110, 44, -1.1, -0.03, 0.95, 'clear'], ['shore', -168, 50, 0.7, -0.04, 0.55, 'rain'],
];
const ONLY = process.env.ONLY?.split(',');
export default async ({ go, put, page }) => {
  for (const [name, x, z, yaw, pitch, hour, sky] of places) {
    if (ONLY && !ONLY.includes(name)) continue;
    const at = name === 'climb' ? process.env.CLIMB.split(',').map(Number) : [x, z, yaw];
    await page.evaluate(([hour, sky]) => window.g_ann.pin({ hour, sky }), [hour, sky]);
    await put(at[0], at[1], at[2], pitch);
    await go(0.5, { walk: [0, -1] }, false);
    await go(Number(process.env.LONG ?? 1.5), { walk: [0, -1] });
  }
};
