import { expect, it } from 'vitest';
import { BEACON, CAMP, HALL, groundAt, growLand } from '../src/core/gloam';
import { BURNS, COLD, GLOWS, MOST, beside, blazeText, burns, fedAt, glows, layable, learnt, lies, parseBlaze, spent, stacked, type Blaze } from '../src/core/gloamfire';

const T = 1_900_000_000_000;

it('GLOAM: a fire catches, burns down to embers and is gone, and wood has it burn on', () => {
  const b: Blaze = { x: 1, z: 2, laid: T, lit: T, fed: T }, at = (s: number, of = b) => [burns(of, T + s * 1000), glows(of, T + s * 1000), lies(of, T + s * 1000)];
  expect(at(0)[0]).toBe(0);
  expect(at(5)[0]).toBe(1);
  expect(at(BURNS / 2)).toEqual([1, 1, 1]);
  expect(at(BURNS)).toEqual([0, 1, 1]);
  expect(at(BURNS + GLOWS)).toEqual([0, 0, 1]);
  expect(at(BURNS + GLOWS + COLD)[2]).toBe(0);
  expect(spent(b, T + (BURNS + GLOWS + COLD) * 1000)).toBe(true);
  expect(at(BURNS, fedAt(b, T + 200_000))[0]).toBe(1);
  // One that burnt down catches anew, its stones where they were.
  const again = fedAt(b, T + (BURNS + 90) * 1000);
  expect(at(BURNS + 90, again)).toEqual([0, expect.closeTo(0.4), 1]);
  expect(at(BURNS + 95, again)[0]).toBe(1);
});

it('GLOAM: the logs of a fire stand from the first moment until its embers fade, and again when it is fed', () => {
  const b: Blaze = { x: 1, z: 2, laid: T, lit: T, fed: T }, late = T + (BURNS + 20) * 1000, cold = T + (BURNS + GLOWS) * 1000;
  expect([stacked(b, T), stacked(b, late), stacked(b, cold), stacked(fedAt(b, cold), cold)]).toEqual([true, true, false, true]);
});

it('GLOAM: two apps that hear of the same fires in another order know the same', () => {
  const told: Blaze[] = Array.from({ length: MOST + 3 }, (_, i) => ({ x: i * 10, z: 5, laid: T + i, lit: T + i, fed: T + i })), fed = { ...told[7]!, fed: T + 90_000 };
  const one = new Map<string, Blaze>(), two = new Map<string, Blaze>();
  for (const b of [...told, fed]) learnt(one, b);
  for (const b of [fed, ...told.toReversed()]) learnt(two, b);
  expect(one.size).toBe(MOST);
  expect(new Map([...two].sort())).toEqual(new Map([...one].sort()));
  expect(one.get('700:50')!.fed).toBe(T + 90_000);
});

it('GLOAM: of what is told of fires only what can be is believed', () => {
  const b = { x: 12.3, z: -4.5, laid: T - 9, lit: T, fed: T + 5000 };
  expect(parseBlaze(blazeText([b]), T + 6000)).toEqual([b]);
  expect(parseBlaze(blazeText([b]), T + 3_600_000)).toEqual([]);
  for (const bad of ['["b",[1,2,3,4]]', '["b",[1,2,null,4,5]]', blazeText([{ ...b, fed: T + 200_000 }]), blazeText([{ ...b, x: 900 }]), blazeText([{ ...b, fed: T - 5 }]), '["b"', '["x",0]', 7]) expect(parseBlaze(bad, T + 6000)).toBeNull();
});

it('GLOAM: a fire is laid on dry open ground, not in the hall, by the camp, in the sea or beside another', () => {
  const land = growLand(), at = (x: number, z: number, near: { x: number; z: number; r: number }[] = [], all: Blaze[] = []) => layable(land, x, z, near, all);
  expect(at(-112, 36)).toBe(true);
  expect(at(-112, 36, [{ x: -111.5, z: 36, r: 0.3 }])).toBe(false);
  expect(at(-112, 36, [], [{ x: -110, z: 36, laid: T, lit: T, fed: T }])).toBe(false);
  // From the beacon's stair the ground at its foot is out of reach.
  const foot = { x: BEACON.x + 5.2, z: BEACON.z }, ground = groundAt(land, foot.x, foot.z);
  expect([beside(land, foot, ground), beside(land, foot, ground + BEACON.high)]).toEqual([true, false]);
  for (const [x, z] of [[HALL.x, HALL.z], [CAMP.x + 2, CAMP.z], [-240, 30]]) expect(at(x!, z!)).toBe(false);
});
