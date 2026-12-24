import { expect, it } from 'vitest';
import { CUTS, director, opening, POSES, posing, RUNS, staring, type Shot } from '../src/core/haulfilm';

// Where the camera is with a shot on, as the scene works it out.
const HOME = { at: [0, 4.65, 11], look: [0, 2.12, 0] };
const camera = (shot: Shot | null) => (['at', 'look'] as const).flatMap(k => HOME[k].map((v, i) => v + ((shot?.[k][i] ?? v) - v) * (shot?.on ?? 0)));
const wide = (s: number) => staring(s, 1.8), tall = (s: number) => staring(s, .6);
const far = (a: number[], b: number[]) => Math.max(...a.map((v, i) => Math.abs(v - b[i]!)));

it('every shot stays over the water and in front of what there is to see, and ends where the camera always is', () => {
  for (const [shot, lasts] of [[opening, RUNS], [posing, POSES], [wide, 15], [tall, 15]] as const) {
    expect(shot(-.01)).toBe(null);
    for (let s = 0; s < lasts; s += .05) {
      const { at, look, on } = shot(s)!;
      expect(at[1]).toBeGreaterThan(.9);
      // It never turns round: there is nothing behind the harbour.
      expect(look[2]).toBeLessThan(at[2] - 4);
      expect(on).toBeGreaterThanOrEqual(0);
      expect(on).toBeLessThanOrEqual(1);
    }
  }
  expect([opening(RUNS), posing(POSES)]).toEqual([null, null]);
  for (const shot of [opening(RUNS - .01), posing(POSES - .01), posing(0), wide(0), tall(0)]) expect(far(camera(shot), camera(null))).toBeLessThan(.02);
  // The first one starts at once, far from there.
  expect(opening(0)!.on).toBe(1);
  expect(opening(0)!.at[2]).toBeLessThan(-6);
});

it('the camera never jumps, whatever ends when and whatever comes next', () => {
  // The first shot is skipped, a boss bites, is landed, and its catch makes way for the next cast. A page is open for a while over the last fight.
  const cuts: [until: number, what: string, shot: (s: number) => Shot | null][] = [[1.4, 'opening', opening], [3, '', () => null], [7.3, 'boss', s => tall(s - 3)],
    [8.5, 'catch', s => posing(s - 7.3)], [8.7, '', () => null], [9.2, 'boss 2', s => wide(s - 8.7)], [12, '', () => null], [14, 'boss 2', s => wide(s - 8.7)], [16, '', () => null]];
  const direct = director(), dt = 1 / 60;
  let last: number[] | null = null, widest = 0;
  for (let s = 0; s < 16; s += dt) {
    const [, what, shot] = cuts.find(([until]) => s < until)!, now = camera(direct(what, shot(s), s));
    if (last) widest = Math.max(widest, far(now, last));
    last = now;
  }
  // The fastest is the skip: some 14 of the sea's units in half a second.
  expect(widest).toBeLessThan(1.1);
  expect(last).toEqual(camera(null));
});

it('whoever fights a boss and the boss are both in the picture, on a phone as well', () => {
  for (const aspect of [.6, .8, 1, 1.8]) for (const s of [1, 6, 14]) {
    const { at, look } = staring(s, aspect)!, turned = Math.atan2(look[0] - at[0], at[2] - look[2]);
    // My penguin, and where the tail of a boss is as it leaps: as wide as the scene's camera sees, at 42 degrees from top to bottom.
    for (const x of [-.4, 3.4]) expect(Math.abs(Math.atan2(x - at[0], at[2]) - turned)).toBeLessThan(Math.atan(aspect * Math.tan(21 * Math.PI / 180)));
  }
});

it('a shot that is over is let go of within half a second', () => {
  const direct = director();
  expect(direct('boss', wide(5), 0)!.on).toBe(1);
  expect(direct('', null, .01)!.on).toBeGreaterThan(.9);
  expect(direct('', null, CUTS / 2)!.on).toBeCloseTo(.5, 1);
  expect(direct('', null, .02 + CUTS)).toBe(null);
  expect(direct('', null, 9)).toBe(null);
  // Nor do the names come back before the camera is away from them.
  direct('opening', opening(1), 10);
  expect(direct('opening', opening(2), 11)!.bare).toBe(true);
  expect(direct('', null, 11.2)!.bare).toBe(true);
});
