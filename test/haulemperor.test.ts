import { expect, it } from 'vitest';
import { ANSWER, answers, BOW, bow, bowedTo, emperorAt, isBow, near, RAIN, stately, WAITS, type Bow } from '../src/core/haulemperor';
import { packBoat, parseBoat, tideAt, type BoatFrame } from '../src/core/haul';
import { drifterAt, VISIT } from '../src/core/hauldrift';
import { derbyAt } from '../src/core/haulderby';

it('the Emperor comes every ten minutes, from the seventh on, when nobody else is passing and there is nothing to be missed', () => {
  const from = new Map<number, number>();
  for (let age = 0; age < 3000; age += .5) {
    const he = emperorAt(age);
    if (!he) continue;
    if (!from.has(he.n)) from.set(he.n, age);
    expect(drifterAt(age), `at ${age}`).toBeNull();
    expect(tideAt(age * 1000, 7).active, `a wreck at ${age}`).toBe(false);
    expect(tideAt(age * 1000, 7).nado, `a fishnado at ${age}`).toBeNull();
    expect(derbyAt(age).left ?? derbyAt(age).call, `a derby at ${age}`).toBeNull();
  }
  expect([...from]).toEqual([[3, 401], [7, 1001], [11, 1601], [15, 2201], [19, 2801]]);
});

it('he crosses all of the harbour, ever onwards, and more slowly in the middle', () => {
  expect(stately(0)).toBe(-1);
  expect(stately(.5)).toBe(0);
  expect(stately(1)).toBeCloseTo(1);
  const pace = (f: number) => stately(f + .01) - stately(f);
  for (let f = 0; f < .99; f += .01) expect(pace(f)).toBeGreaterThan(0);
  expect(pace(.5)).toBeLessThan(pace(.05) / 3);
});

it('one bows to him while he is near, again once one has got up, and on every visit for the first time', () => {
  expect(bow(undefined, 390)).toBeNull();
  // He is only just coming, and is about to be gone.
  expect(bow(undefined, 401.5)).toBeNull();
  expect(bow(undefined, 401 + VISIT - 1)).toBeNull();
  // Whoever comes last still sees all of his answer: it rains while he is there, and he bows before he is out of the picture,
  // which on a phone held upright is where he has 61 % of his way from the middle behind him (haulemperor.ts of the client).
  const last = Array.from({ length: 1000 }, (_, i) => i / 1000).filter(near).at(-1)!;
  expect((1 - last) * VISIT).toBeGreaterThan(WAITS + RAIN + .5);
  expect(stately(last + (WAITS + ANSWER) / VISIT)).toBeLessThan(.61);
  const one = bow(undefined, 410)!;
  expect(one).toEqual({ at: 410000, last: 410000 });
  expect(bow(one, 410 + BOW - .1)).toBeNull();
  const again = bow(one, 412)!;
  expect(again).toEqual({ at: 410000, last: 412000 });
  expect(bow(again, 1010)).toEqual({ at: 1010000, last: 1010000 });
  expect([one, again, bow(again, 1010)!].map(bowedTo)).toEqual([3, 3, 7]);
  // A room clock that is set back a little does not start another, and one that is set back a lot does not end them.
  expect(bow(again, 411.5)).toBeNull();
  const back = bow(again, 406);
  expect(back).toEqual({ at: 406000, last: 406000 });
  expect(isBow(back)).toBe(true);
});

it('he bows back to two friends or more, a moment after the second of them, however often one bows', () => {
  const at = (s: number, last = s): Bow => ({ at: 1000 * s, last: 1000 * last });
  expect(answers([], 3)).toBeNull();
  expect(answers([at(410, 420)], 3)).toBeNull();
  expect(answers([at(410), undefined], 3)).toBeNull();
  expect(answers([at(415), at(410, 420)], 3)).toBe(1000 * (415 + WAITS));
  // A third does not put it off, and who bowed the last time does not count.
  expect(answers([at(415), at(410), at(418)], 3)).toBe(1000 * (415 + WAITS));
  expect(answers([at(415), at(1010)], 7)).toBeNull();
  // One of the two leaves, or comes back and bows anew: he has made up his mind.
  const known = answers([at(410), at(415)], 3)!;
  expect(answers([at(415)], 3, known)).toBe(known);
  expect(answers([at(415), at(418)], 3, known)).toBe(known);
  // Word of an earlier one can still come late.
  expect(answers([at(415), at(410), at(412)], 3, known)).toBe(1000 * (412 + WAITS));
});

it('a bow travels with the boat, and one this app cannot read leaves the boat as it is', () => {
  const boat: BoatFrame = { hull: 0, net: 0, cast: false, pin: -1, best: 0, caught: -1, pulling: false, tide: 0, pulls: [] };
  const read = (bow: unknown) => parseBoat(packBoat({ ...boat, bow: bow as Bow }, 1));
  expect(read({ at: 410000, last: 412000 })!.bow).toEqual({ at: 410000, last: 412000 });
  for (const wrong of [null, 3, {}, { at: 1 }, { at: -1, last: 1 }, { at: 5, last: 4 }, { at: 1.5, last: 2 }, { at: 0, last: 1e6 }, { at: 'a', last: 'b' }]) {
    expect(isBow(wrong)).toBe(false);
    expect(read(wrong)).not.toBeNull();
    expect(read(wrong)!.bow).toBeUndefined();
  }
});
