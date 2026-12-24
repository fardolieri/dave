import { expect, it } from 'vitest';
import { parseBoat } from '../src/core/haul';
import { AIR, BANG, burns, ends, follow, fuse, HUSH, isBomb, light, over, since, SOOT, sooty, stake, ticks, toss, victim, type Bomb } from '../src/core/haulbomb';

const [ann, ben, cem] = ['aaaaaaaaaaa', 'bbbbbbbbbbb', 'ccccccccccc'] as const, LIT = 5000, air = 1000 * AIR;
const lit = light(ann, LIT);

it('nobody can tell from outside how long a fuse is, but it is the same for all, and neither too short nor too long', () => {
  const all = Array.from({ length: 2000 }, (_, i) => fuse(i * 377));
  expect(Math.min(...all)).toBeGreaterThanOrEqual(8);
  expect(Math.max(...all)).toBeLessThan(15);
  for (let from = 8; from < 15; from++) expect(all.filter(s => s >= from && s < from + 1).length, `${from} s`).toBeGreaterThan(200);
  expect(ends(lit)).toBe(LIT + 1000 * fuse(LIT));
  // Two bombs that have burnt for as long tick alike, whatever is left of them.
  for (const s of [1, 3, 7]) expect(ticks(light(ann, 7000), 7000 + 1000 * s)).toBe(ticks(light(ben, 91000), 91000 + 1000 * s));
  expect([0, 2, 4, 6, 8].map(s => ticks(lit, LIT + 1000 * s))).toEqual([0, 3, 9, 16, 24]);
});

it('whoever has it throws it to somebody else, once they have it and as long as it burns, and not straight back if there is a third', () => {
  expect(toss(lit, ann, [ben], .5, LIT + air - 1)).toBeNull();
  expect(toss(lit, ben, [ann], .5, LIT + air)).toBeNull();
  const one = toss(lit, ann, [ben], .5, LIT + air)!;
  expect(one).toEqual({ lit: LIT, n: 1, at: LIT + air, by: ann, on: ben });
  expect(isBomb(one)).toBe(true);
  for (const roll of [0, .5, .999]) {
    expect(toss(one, ben, [ann, cem], roll, one.at + air)).toMatchObject({ n: 2, by: ben, on: cem });
    expect(toss(one, ben, [ann], roll, one.at + air)).toMatchObject({ on: ann });
  }
  expect(toss(one, ben, [ann], 0, ends(one))).toBeNull();
  expect(victim(one)).toBe(ben);
  expect(ends(one)).toBe(ends(lit));
});

it('alone it goes overboard, and the longer one dared to wait the more it brings', () => {
  const early = toss(lit, ann, [], .5, LIT + 1000)!, late = toss(lit, ann, [], .5, LIT + 7000)!;
  for (const wet of [early, late]) {
    expect(victim(wet)).toBeNull();
    expect(ends(wet)).toBe(wet.at + air);
    expect(toss(wet, ann, [ben], 0, wet.at + 10)).toBeNull();
  }
  expect(victim(lit)).toBe(ann);
  expect(stake(late, 1e9)).toBeGreaterThan(1.8 * stake(early, 1e9));
  expect(stake(lit, 1e9)).toBeCloseTo(3 + .8 * fuse(LIT));
  expect(stake(lit, LIT)).toBe(3);
});

it('nothing happens for a moment once the fuse is out, then it goes off, and then it is over', () => {
  const out = ends(lit);
  expect([burns(lit, out - 1), burns(lit, out)]).toEqual([true, false]);
  expect(since(lit, out)).toBeCloseTo(-HUSH);
  expect(since(lit, out + 1000 * HUSH)).toBeCloseTo(0);
  expect([over(lit, out + 1000 * (HUSH + BANG) - 5), over(lit, out + 1000 * (HUSH + BANG) + 5)]).toEqual([false, true]);
});

it('friends agree on who has it, whichever throw they hear of first, and a throw at the last moment still counts', () => {
  const at = Math.floor(ends(lit)) - 5, last = toss({ ...lit, n: 4, at: at - 2000, by: cem }, ann, [ben], 0, at)!, now = at + 200;
  expect(burns(last, now)).toBe(false);
  for (const [first, second] of [[lit, last], [last, lit]]) expect(follow(follow(undefined, first, now), second, now)).toEqual(last);
  // One that is heard of after the bang changes nothing.
  const bang = ends(lit) + 1000 * HUSH;
  expect(follow(lit, last, bang + 1)).toBe(lit);
  // Two lit at once: the first of them, for everybody.
  const other = light(cem, LIT + 40);
  expect(follow(lit, other, LIT + 100)).toBe(lit);
  expect(follow(other, lit, LIT + 100)).toEqual(lit);
  // What is over is gone, what is still to come waits, and nothing else in a frame is passed on.
  expect(follow(lit, undefined, bang + 1000 * BANG + 5)).toBeUndefined();
  expect(follow(undefined, light(ben, 9000), 9000 - air)).toBeUndefined();
  expect(follow(undefined, { ...lit, more: 'x' } as Bomb, LIT)).toEqual(lit);
});

it('soot stays for three minutes and comes off in the last half', () => {
  expect([undefined, 1000].map(at => sooty(at, 500))).toEqual([0, 0]);
  expect([0, 100, SOOT - 30, SOOT - 15, SOOT, SOOT + 9].map(s => sooty(1000, 1000 + 1000 * s))).toEqual([1, 1, 1, .5, 0, 0]);
});

it('a frame with a bomb that makes no sense has none', () => {
  const boat = { hull: 0, net: 0, cast: false, pin: -1, best: 0, caught: -1, tide: 0, pulls: [], pulling: false };
  expect(parseBoat(JSON.stringify({ ...boat, bomb: lit, soot: 7000 }))).toEqual({ ...boat, bomb: lit, soot: 7000 });
  for (const wrong of [null, 3, {}, { ...lit, at: LIT - 1 }, { ...lit, at: LIT + 15001 }, { ...lit, n: -1 }, { ...lit, n: 100 }, { ...lit, on: 'me' }, { ...lit, lit: 1.5 }]) {
    expect(parseBoat(JSON.stringify({ ...boat, bomb: wrong })), JSON.stringify(wrong)).toEqual(boat);
  }
  expect(parseBoat(JSON.stringify({ ...boat, soot: -1 }))).toEqual(boat);
});
