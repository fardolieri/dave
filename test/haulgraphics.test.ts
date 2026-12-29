import { expect, it } from 'vitest';
import { every, GRAPHICS, parseGraphics, sharpness } from '../src/core/haulgraphics';

// A phone, a phone on its side, a tile on a desktop and a whole screen, each with its pixels for one of the page's.
const SCREENS = [[360, 523, 3], [514, 128, 2], [870, 341, 2], [870, 341, 1], [1920, 1080, 1], [2560, 1440, 1.5]] as const;

const steps = (w: number, h: number, density: number, software: boolean) =>
  GRAPHICS.map(g => sharpness(g, w, h, density, software)) as [number, number, number];

it('every step down has a third fewer pixels at least, on every screen, and none has more than the screen', () => {
  for (const [w, h, density] of SCREENS) {
    const [high, medium, low] = steps(w, h, density, false);
    expect(high).toBeLessThanOrEqual(density);
    expect(medium ** 2).toBeLessThan(.67 * high ** 2);
    expect(low ** 2).toBeLessThan(.67 * medium ** 2);
  }
});

it('without a GPU a small canvas is as sharp on Low as it can be, and no step up is less sharp', () => {
  expect(steps(480, 300, 1, true)).toEqual([1, 1, 1]);
  for (const [w, h, density] of SCREENS) {
    const [high, medium, low] = steps(w, h, density, true);
    expect(high).toBeGreaterThanOrEqual(medium);
    expect(medium).toBeGreaterThanOrEqual(low);
  }
});

it('a big canvas has only so many pixels to draw, the fewest on Low without a GPU', () => {
  const pixels = (...of: Parameters<typeof sharpness>) => Math.round(of[1] * of[2] * sharpness(...of) ** 2);
  expect(pixels('high', 2560, 1440, 1.5, false)).toBe(2200000);
  expect(pixels('low', 2560, 1440, 1.5, false)).toBe(360000);
  expect(pixels('low', 2560, 1440, 1.5, true)).toBe(150000);
  // What was chosen counts without a GPU too.
  expect(pixels('high', 2560, 1440, 1.5, true)).toBe(2200000);
});

it('only Low draws fewer pictures', () => {
  expect(GRAPHICS.map(every)).toEqual([15, 15, 31]);
});

it('what is stored is one of the three or nothing', () => {
  expect(GRAPHICS.map(parseGraphics)).toEqual([...GRAPHICS]);
  for (const raw of [null, '', 'ultra', 'High', '1']) expect(parseGraphics(raw)).toBe(null);
});
