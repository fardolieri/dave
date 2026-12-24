import { expect, it } from 'vitest';
import { parseBoat } from '../src/core/haul';
import { ANTICS, comes, follow, HOP, hostOf, isGnome, shoo, type Gnome } from '../src/core/haulgnome';

const [ann, ben, cem] = ['aaaaaaaaaaa', 'bbbbbbbbbbb', 'ccccccccccc'] as const, crew = [cem, ann, ben];

it('the gnome does all he can think of before he does anything again, in whichever order', () => {
  for (let step = 1; step < ANTICS.length; step += 2) for (const from of ANTICS.keys()) {
    const seen = new Set<number>();
    for (let i = 0, antic = from; i < ANTICS.length; i++) seen.add(antic = comes(antic, step));
    expect([...seen].sort()).toEqual([...ANTICS.keys()]);
  }
});

it('he is at the same boat for everybody, and goes to another when whoever has him leaves', () => {
  expect(hostOf(undefined, crew)).toBe(hostOf(undefined, [...crew].reverse()));
  const gnome: Gnome = { on: cem, at: 5000 };
  expect(hostOf(gnome, crew)).toBe(cem);
  expect(hostOf(gnome, [ben, ann])).toBe(ann);
  expect(hostOf(gnome, [ben])).toBe(ben);
});

it('whoever taps him sends him to somebody else, unless nobody else is there or he is in the air', () => {
  for (const host of crew) {
    const to = [0, .3, .6, .999].map(roll => shoo({ on: host, at: 0 }, crew, roll, 5000.4)!);
    expect(new Set(to.map(({ on }) => on))).toEqual(new Set(crew.filter(who => who !== host)));
    expect(to.every(g => g.at === 5000 && isGnome(g))).toBe(true);
  }
  expect(shoo(undefined, [ann], .5, 5000)).toEqual({ on: ann, at: 5000 });
  expect(shoo(undefined, [ann, ben], .5, 5000)).toEqual({ on: ben, at: 5000 });
  const gnome: Gnome = { on: ann, at: 5000 };
  expect(shoo(gnome, crew, 0, 5000 + 1000 * HOP - 1)).toBeNull();
  expect(shoo(gnome, crew, 0, 5000 + 1000 * HOP)).toMatchObject({ on: ben });
});

it('friends agree on where he is, whichever of two taps they hear of first', () => {
  const [one, two, tie]: Gnome[] = [{ on: ann, at: 5000 }, { on: ben, at: 5200 }, { on: cem, at: 5200 }];
  for (const [first, second] of [[one, two], [two, one], [two, tie], [tie, two]]) expect(follow(follow(undefined, first, 5300), second, 5300)).toEqual(two);
  expect(follow(one, undefined, 5300)).toBe(one);
  // One from a clock that is far ahead would have him for good. It waits, and mine from before my clock was put right goes.
  const late = { on: ben, at: 5300 + 1000 * HOP };
  expect(follow(one, late, 5300)).toBe(one);
  expect(follow(one, late, 5301)).toEqual(late);
  expect(follow(late, one, 5300)).toEqual(one);
  // Whatever else is in a frame is not passed on.
  expect(follow(undefined, { ...one, more: 'x'.repeat(3000) } as Gnome, 5300)).toEqual(one);
});

it('a frame with a gnome who makes no sense has none', () => {
  const frame = (gnome: unknown) => parseBoat(JSON.stringify({ t: 'haul', hull: 0, net: 0, cast: false, pin: -1, best: 0, caught: -1, tide: 3, pulls: [], pulling: false, gnome }));
  expect(frame({ on: ann, at: 5000 })!.gnome).toEqual({ on: ann, at: 5000 });
  for (const wrong of [null, 7, {}, { on: ann }, { on: 'x', at: 5000 }, { on: ann, at: -1 }, { on: ann, at: 1.5 }]) expect(frame(wrong)?.gnome, JSON.stringify(wrong)).toBeUndefined();
});
