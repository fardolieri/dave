import { expect, it } from 'vitest';
import { enough, GRACE, hear, holding, isTeeth, LEAVES, OPENS, PLASTER, plastered, pull, settled, sharkAt, SHUTS, soreTooth, TEETH, tell, treated, TUG, type Mouth, type Teeth } from '../src/core/haulshark';
import { common, packBoat, parseBoat, tideAt, type BoatFrame } from '../src/core/haul';
import { drifterAt, VISIT } from '../src/core/hauldrift';
import { emperorAt } from '../src/core/haulemperor';
import { derbyAt } from '../src/core/haulderby';
import { calm } from '../src/core/haultune';

const mouth = (...pulls: [tooth: number, by: string, at: number][]): Mouth => new Map(pulls.map(([tooth, by, at]) => [tooth, { by, at: 1000 * at }]));

it('the shark comes every ten minutes, when nobody else is there, nor a wreck, a fishnado or a derby', () => {
  const from = new Map<number, number>();
  for (let age = 0; age < 3000; age += .5) {
    const it = sharkAt(age);
    if (!it) continue;
    if (!from.has(it.n)) { from.set(it.n, age); expect(it.since).toBeCloseTo(0); }
    expect(drifterAt(age), `at ${age}`).toBeNull();
    expect(emperorAt(age), `at ${age}`).toBeNull();
    expect(tideAt(age * 1000, 7).active, `a wreck at ${age}`).toBe(false);
    expect(calm(tideAt(age * 1000, 7).nado), `a fishnado at ${age}`).toBe(true);
    expect(derbyAt(age).left ?? derbyAt(age).call, `a derby at ${age}`).toBeNull();
  }
  expect([...from]).toEqual([[4, 601], [8, 1201], [12, 1801], [16, 2401]]);
  // There is time for the last tooth, for what comes of it and for the way down.
  expect(SHUTS + LEAVES).toBeLessThan(VISIT);
  expect(SHUTS + GRACE).toBeLessThan(VISIT);
});

it('any tooth can be the sore one, each about as often, and another on every visit', () => {
  const times = Array<number>(TEETH).fill(0);
  for (let room = 0; room < 400; room++) for (let n = 4; n < 44; n += 4) times[soreTooth(1766500000000 + 7919 * room, n)]!++;
  for (const n of times) { expect(n).toBeGreaterThan(400); expect(n).toBeLessThan(600); }
  const visits = Array.from({ length: 40 }, (_, i) => soreTooth(1766500000000, 4 * i));
  expect(new Set(visits).size).toBe(TEETH);
  expect(soreTooth(1766500000000, 4)).toBe(soreTooth(1766500000000, 4));
});

it('one tooth at a time can be pulled, while its mouth is open, and none that is out', () => {
  const none = mouth();
  expect(pull(none, 'me', 0, 590, 7)).toBeNull();
  expect(pull(none, 'me', 0, 601 + OPENS - .1, 7)).toBeNull();
  expect(pull(none, 'me', 0, 601 + SHUTS - TUG + .1, 7)).toBeNull();
  expect(pull(none, 'me', 0, 605, 7)).toBe(605000);
  const one = mouth([0, 'me', 605]);
  expect(pull(one, 'me', 0, 607, 7)).toBeNull();
  expect(pull(one, 'you', 0, 607, 7)).toBeNull();
  expect(pull(one, 'me', 1, 605 + TUG - .1, 7)).toBeNull();
  expect(pull(one, 'you', 1, 605 + TUG - .1, 7)).toBe(605000 + 1000 * TUG - 100);
  expect(pull(one, 'me', 1, 606, 7)).toBe(606000);
});

it('the sore tooth is pulled like any other until the shark snaps: nothing tells it apart before', () => {
  const pulls = mouth([0, 'a', 604], [2, 'a', 606], [3, 'b', 606.2]);
  const tugs = (sore: number) => treated(pulls, sore).out.map(({ tooth, by, at }) => ({ tooth, by, at }));
  expect(tugs(2)).toEqual(tugs(7));
  expect(tugs(2)).toHaveLength(3);
  // Friends can still pull while it is held, and get nothing for that. After the snap nobody can.
  const { out, end } = treated(pulls, 2);
  expect(end).toEqual({ snap: true, by: 'a', at: 606000 + 1000 * TUG });
  expect(out.map(({ worth }) => worth > 0)).toEqual([true, false, false]);
  expect(holding({ out, end }, 'b', 0, Infinity)).toBe(0);
  expect(pull(pulls, 'c', 4, 606.5, 2)).toBe(606500);
  expect(pull(pulls, 'c', 4, 606.7, 2)).toBeNull();
  expect(treated(mouth([2, 'a', 606], [3, 'b', 606 + TUG]), 2).out).toHaveLength(1);
});

it('each tooth is worth more than the one before, whoever bites off too much loses all of theirs, and the others keep theirs', () => {
  const safe = mouth([0, 'a', 604], [1, 'b', 605], [2, 'a', 606]);
  const { out, end } = treated(safe, 7);
  expect(end).toBeNull();
  expect(out.map(({ tooth }) => tooth)).toEqual([0, 1, 2]);
  expect(out[1]!.worth).toBeGreaterThan(out[0]!.worth);
  expect(out[2]!.worth).toBeGreaterThan(out[1]!.worth);
  // It counts once it is out.
  expect(holding({ out, end }, 'a', 0, 604000)).toBe(0);
  expect(holding({ out, end }, 'a', 0, 604000 + 1000 * TUG)).toBe(Math.ceil(common(0) * out[0]!.worth));
  expect(holding({ out, end }, 'a', 0, 610000)).toBe(Math.ceil(common(0) * (out[0]!.worth + out[2]!.worth)));
  const bitten = treated(mouth([0, 'a', 604], [1, 'b', 605], [2, 'a', 606]), 2);
  expect(bitten.end).toEqual({ snap: true, by: 'a', at: 606000 + 1000 * TUG });
  // Until it snaps nobody knows.
  expect(holding(bitten, 'a', 0, 606100)).toBeGreaterThan(0);
  expect(holding(bitten, 'a', 0, 607000)).toBe(0);
  expect(holding(bitten, 'b', 0, 607000)).toBe(Math.ceil(common(0) * bitten.out[1]!.worth));
});

it('with only the sore tooth left it is cured, and everything is worth double', () => {
  const all = mouth(...Array.from({ length: TEETH - 1 }, (_, i): [number, string, number] => [i, i % 2 ? 'b' : 'a', 604 + i]));
  const it = treated(all, TEETH - 1);
  expect(it.end).toEqual({ snap: false, by: 'a', at: 610000 + 1000 * TUG });
  const before = holding(it, 'a', 3, it.end!.at - 1), after = holding(it, 'a', 3, it.end!.at);
  expect(after).toBeGreaterThan(2 * before);
  const sum = it.out.reduce((n, { by, worth }) => by === 'a' ? n + worth : n, 0);
  expect(after).toBe(Math.ceil(2 * common(3) * sum));
  // Whoever goes for the sore one as the last of the others gives way is too late to spoil it.
  const late = treated(new Map([...all, [TEETH - 1, { by: 'b', at: 610300 }]]), TEETH - 1);
  expect(late.end).toEqual(it.end);
  expect(holding(late, 'b', 3, Infinity)).toBe(holding(it, 'b', 3, Infinity));
});

it('one more tooth pays on average, however many are out', () => {
  const worth = treated(mouth(...Array.from({ length: TEETH - 1 }, (_, i): [number, string, number] => [i, 'a', 604 + i])), TEETH - 1).out.map(pull => pull.worth);
  let held = 0;
  worth.forEach((more, k) => {
    const sore = 1 / (TEETH - k), then = (held + more) * (k === TEETH - 2 ? 2 : 1);
    expect((1 - sore) * then, `tooth ${k + 1}`).toBeGreaterThan(held);
    held += more;
  });
});

it('of two who pulled the same tooth the first has it, whoever is heard first, and a tooth stays out as its friend leaves', () => {
  const a: Teeth = { n: 4, pulls: [[3, 605200, 'a'.repeat(11)]] }, b: Teeth = { n: 4, pulls: [[3, 605100, 'b'.repeat(11)], [4, 606000, 'b'.repeat(11)]] };
  for (const order of [[a, b], [b, a]]) {
    const m: Mouth = new Map();
    for (const teeth of order) hear(m, teeth, 4);
    expect(m.get(3)).toEqual({ by: 'b'.repeat(11), at: 605100 });
    hear(m, undefined, 4);
    // One from another visit does not count.
    hear(m, { n: 8, pulls: [[5, 1205000, 'c'.repeat(11)]] }, 4);
    expect([...m.keys()].sort()).toEqual([3, 4]);
    // Whoever comes later has it from anybody.
    const later: Mouth = new Map();
    hear(later, tell(m, 4), 4);
    expect(later).toEqual(m);
    expect(isTeeth(tell(m, 4))).toBe(true);
  }
});

it('it is paid once a friend\'s last pull has had the time to get here', () => {
  const none = { since: 5, ...treated(mouth([0, 'a', 604]), 7) };
  expect(settled(none, 5, 606000)).toBe(false);
  expect(enough(none, 606000)).toBeLessThan(0);
  expect(settled(none, SHUTS, 601000 + 1000 * SHUTS)).toBe(false);
  expect(settled(none, SHUTS + GRACE, 0)).toBe(true);
  expect(enough({ ...none, since: SHUTS + 2 }, 0)).toBe(2);
  const snap = { since: 5, ...treated(mouth([0, 'a', 604]), 0) }, end = 604000 + 1000 * TUG;
  expect(settled(snap, 4, end)).toBe(false);
  expect(settled(snap, 5, end + 1000 * GRACE)).toBe(true);
  expect(enough(snap, end + 500)).toBeCloseTo(.5);
});

it('teeth and a bite travel with the boat, and what this app cannot read leaves the boat as it is', () => {
  const boat: BoatFrame = { hull: 0, net: 0, cast: false, pin: -1, best: 0, caught: -1, pulling: false, tide: 0, pulls: [] };
  const read = (teeth: unknown, bitten?: unknown) => parseBoat(packBoat({ ...boat, teeth: teeth as Teeth, bitten: bitten as number }, 1))!;
  const teeth = { n: 4, pulls: [[0, 605000, 'abcdefghijk']] };
  expect(read(teeth, 606000)).toMatchObject({ teeth, bitten: 606000 });
  for (const wrong of [null, 3, {}, { n: 4 }, { n: -1, pulls: [] }, { n: 4, pulls: [[8, 1, 'abcdefghijk']] }, { n: 4, pulls: [[1.5, 1, 'abcdefghijk']] }, { n: 4, pulls: [[1, -1, 'abcdefghijk']] }, { n: 4, pulls: [[1, 1]] }, { n: 4, pulls: [[1, 1, 7]] }, { n: 4, pulls: [3] }, { n: 4, pulls: Array(9).fill([1, 1, 'abcdefghijk']) }]) {
    expect(isTeeth(wrong)).toBe(false);
    expect(read(wrong).teeth).toBeUndefined();
  }
  for (const wrong of ['a', -1, null]) expect(read(undefined, wrong).bitten).toBeUndefined();
  expect(plastered(undefined, 5)).toBe(false);
  expect([606000, 606000 + 1000 * PLASTER - 1, 606000 + 1000 * PLASTER, 605999].map(now => plastered(606000, now))).toEqual([true, true, false, false]);
});
