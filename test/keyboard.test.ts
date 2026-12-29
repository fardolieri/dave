import { describe, expect, it } from 'vitest';
import { keyboardWatch } from '../src/core/keyboard';

type Look = [width: number, height: number, inField: boolean];
/** What it says at each of these, one after the other. */
const says = (...looks: Look[]) => { const away = keyboardWatch(); return looks.map((l) => away(...l)); };
/** Upright, the page without a field in focus first; then in the field, at each of these heights. */
const inField = (...heights: number[]) => says([390, 780, false], ...heights.map((h): Look => [390, h, true])).slice(1);

describe('keyboardWatch', () => {
  it('says the keyboard is away once it was out and the height is back, each time', () => {
    expect(inField(780, 400, 780, 400, 780)).toEqual([false, false, true, false, true]);
  });
  it('says nothing of a keyboard that never came: a real one, a desktop window', () => {
    expect(inField(780, 760, 780)).toEqual([false, false, false]);
  });
  it('takes no address bar and no row of suggestions for a keyboard', () => {
    expect(inField(724, 780), 'the address bar').toEqual([false, false]);
    expect(inField(400, 455, 400), 'the suggestions').toEqual([false, false, false]);
    expect(inField(400, 724), 'away, the address bar there meanwhile').toEqual([false, true]);
  });
  it('a keyboard that grows and shrinks, as for its search, is out all along', () => {
    expect(inField(400, 220, 400, 780)).toEqual([false, false, false, true]);
  });
  it('a field left and entered again with the keyboard away has it away still, until it comes', () => {
    expect(says([390, 780, false], [390, 400, true], [390, 780, true], [390, 780, false], [390, 780, true], [390, 400, true]))
      .toEqual([false, false, true, true, true, false]);
  });
  it('a keyboard out before anything was known of the page is seen as it goes', () => {
    expect(says([390, 400, true], [390, 780, true], [390, 400, true])).toEqual([false, true, false]);
  });
  it('a phone turned and back has the keyboard as it is, not as it was', () => {
    const out: Look[] = [[390, 780, false], [390, 400, true]];
    expect(says(...out, [844, 160, true], [390, 400, true]).at(-1), 'out all along').toBe(false);
    expect(says(...out, [844, 160, true], [844, 390, true], [390, 780, true]).at(-1), 'put away on its side').toBe(true);
    expect(says(...out, [640, 360, true]).at(-1), 'gone with the turn').toBe(true);
  });
  it('a window made smaller with no field in focus, as two apps share the screen, is its whole height from then on', () => {
    expect(says([390, 780, false], [390, 390, false], [390, 390, true], [390, 150, true], [390, 390, true])).toEqual([false, false, false, false, true]);
  });
});
