export const hart = '0', hour = 0.69;
const E = 3, A = 0;
export default async ({ go, until, put, press }) => {
  await put(-112, 36, 0.9, -0.08);
  await go(1.2, {}, false);
  await go(0.5);
  await press(E);
  await until((s) => s.can === 'ride', 8);
  await go(0.5);
  await press(E);
  await go(1.1);
  await go(1.3, { walk: [0, -0.62] });
  await go(1.6, { walk: [0, -0.88] });
  await go(2.2, { walk: [0, -1], look: [0.32, 0.04] });
  await press(A);
  await go(1.5, { walk: [0, -1], look: [0, 0] });
  await go(1.6, { walk: [0, -1], look: [-0.5, 0] });
  await go(1.2, { walk: [0, -1], look: [0, 0] });
};
