import { describe, expect, it } from 'vitest';
import { costsOf, middle, type Pair, type Timed } from '../src/core/gloamcosts';

describe('what GLOAM\'s settings cost', () => {
  it('is the middle of what each picture took more with it than without, and a hitch here and there is none of it', () => {
    const pairs = new Map<Timed, Pair[]>([
      ['nothing', [[8, 8], [8.1, 8], [8, 8.1], [8, 8]]],
      ['far', [[9, 8], [9, 8], [9, 8], [9, 8]]],
      ['grass', [[6.5, 8], [6.4, 8], [6.6, 8], [6.5, 95]]],
      ['sun', [[7, 8], [7, 8], [7, 8], [60, 8]]],
    ]), found = costsOf(pairs, 10);
    expect(found.each.grass).toBeCloseTo(1.55, 1);
    // The shadows far off are thrown for one picture in ten, and are the sun's too.
    expect(found.each.sun).toBeCloseTo(1.1, 5);
    expect(found.picture).toBeCloseTo(8.1, 1);
    expect(found.nothing).toBeCloseTo(0, 5);
    expect(Object.keys(found.each)).toEqual(['grass', 'sun']);
    // Two readings of a setting are not enough to tell.
    expect(costsOf(new Map<Timed, Pair[]>([['grass', [[6, 8], [6, 8]]]]), 10).each).toEqual({});
  });
  it('has one reading of a slow machine for what it is', () => expect([middle([900]), middle([1, 2]), middle([3, 1, 90]), middle([])]).toEqual([900, 1.5, 3, 0]));
});
