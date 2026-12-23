import { describe, expect, it } from 'vitest';
import { aloft, BEAT, BOAT, CROSSING, HANG, lasts, nightfall, over, program, RISE, skywatch, VOYAGE, WHOLE_ATLAS, type Show } from '../src/core/haulshow';
import { packBoat, parseBoat, type BoatFrame } from '../src/core/haul';

const kinds = [BOAT, VOYAGE, CROSSING, WHOLE_ATLAS];
// Every moment a set of shows has anything in the air, 20 to the second.
function* moments(shows: Show[]) {
  const from = Math.min(...shows.map(show => show.at / 1000)), to = Math.max(...shows.map(show => show.at / 1000 + lasts(show)));
  for (let now = from - 1; now < to + 1; now += .05) yield now;
}

describe('HAUL’s fireworks', () => {
  it('are the same rockets for everyone who knows when they started, and others the next time', () => {
    for (const of of kinds) {
      const show = { at: 734512, of };
      const first = JSON.stringify(program(show));
      // Enough others in between that the first is worked out anew.
      for (let i = 0; i < 40; i++) expect(JSON.stringify(program({ at: 734513 + i * 977, of }))).not.toBe(first);
      expect(JSON.stringify(program(show))).toBe(first);
    }
  });

  it('are a short salute for a boat and a show for a voyage, a crossing and the Atlas, all of it on the picture', () => {
    for (let i = 0; i < 50; i++) for (const of of kinds) {
      const show = { at: 1000 + i * 7919, of };
      expect(lasts(show)).toBeGreaterThan(of === BOAT ? 6 : 20);
      expect(lasts(show)).toBeLessThan(of === BOAT ? 9 : 26);
      for (const burst of program(show)) {
        expect(Math.abs(burst.x)).toBeLessThanOrEqual(.8);
        expect(burst.y).toBeGreaterThan(.2);
        expect(burst.y).toBeLessThan(.9);
        // None is on its way up before the show has begun.
        expect(burst.opens - RISE).toBeGreaterThan(show.at / 1000);
      }
    }
  });

  // What a screen shows that forgets each show as it ends, and hears of each `late` seconds into it.
  function* screen(shows: Show[], late: number[]) {
    for (const now of moments(shows)) {
      const known = shows.flatMap((show, i) => {
        const from = show.at / 1000 + late[i]!;
        return now < from || over(show, now) ? [] : [{ ...show, from }];
      });
      yield { now, sky: aloft(known, now) };
    }
  }
  const crowds = Array.from({ length: 30 }, (_, i) => Array.from({ length: 1 + i % 5 }, (_, n) =>
    ({ at: 50000 + i * 1237 + n * (i % 7) * 613, of: kinds[(i + n) % 4]! })));

  it('never flash more than three times in a second, however many friends celebrate at once and whenever they are heard', () => {
    for (const [i, shows] of crowds.entries()) for (const late of [[0, 0, 0, 0, 0], [i % 3, 5, 0, i % 11, 2]]) {
      // A flash is a burst that was not there a moment ago, however old it is as it appears.
      let before = new Set<number>();
      const flashes: number[] = [];
      for (const { now, sky } of screen(shows, late)) {
        const lit = new Set(sky.filter(burst => burst.age >= 0).map(burst => burst.beat));
        if ([...lit].some(beat => !before.has(beat))) flashes.push(now);
        before = lit;
      }
      if (late.every(seconds => !seconds)) expect(flashes.length).toBeGreaterThan(3);
      // The clock of this test ticks 20 times a second, so each is up to a tick late.
      expect(flashes.filter((at, n) => n > 2 && at - flashes[n - 3]! < 1 - 1e-6)).toEqual([]);
    }
    expect(3 * BEAT).toBeGreaterThan(1);
    // One show alone has a beat for every one of its rockets.
    for (const of of kinds) for (let i = 0; i < 300; i++) {
      const beats = program({ at: 90000 + i * 37, of }).map(burst => burst.beat);
      expect(new Set(beats).size).toBe(beats.length);
    }
  });

  it('start over when the room’s clock jumps or the page stood still, instead of opening all at once', () => {
    const faults: string[] = [];
    const gaps = [[12, 0], [2, 0], [.3, 0], [-.3, 0], [-9, 0], [0, 6], [0, 1.5]] as const;
    for (const [leap, still] of gaps) for (const [i, shows] of crowds.slice(0, 10).entries()) {
      const watch = skywatch(), known = shows.map(show => ({ ...show, from: 0 }));
      const start = shows[0]!.at / 1000, jump = 4 + i % 5;
      let before = new Set<number>(), last = -9;
      for (let drawn = 0; drawn < 35; drawn += .05) {
        const real = drawn + (drawn > jump ? still : 0);
        const open = watch(known, start + real + (drawn > jump ? leap : 0), real).filter(burst => burst.age >= 0);
        const fresh = open.filter(burst => !before.has(burst.beat));
        before = new Set(open.map(burst => burst.beat));
        if (!fresh.length) continue;
        // One at a time, a beat after the one before, and opening now rather than long open.
        if (fresh.length > 1 || real - last < BEAT - .051 || fresh[0]!.age > .051) faults.push(`${i}, ${leap}, ${still}: ${fresh.length} at ${real}`);
        last = real;
      }
      // Whatever is still to come of a long show goes on.
      if (shows.some(({ of }) => of !== BOAT) && last < jump) faults.push(`${i}, ${leap}, ${still}: over at ${last}`);
    }
    expect(faults).toEqual([]);
  });

  it('go up and come down one by one, whatever other show begins, ends or is heard of late', () => {
    const faults: string[] = [];
    for (const [i, shows] of crowds.entries()) for (const late of [[0, 0, 0, 0, 0], [i % 3, 5, 0, i % 11, 2]]) {
      let before = new Map<number, ReturnType<typeof aloft>[number]>();
      for (const { now, sky } of screen(shows, late)) {
        const flying = new Map(sky.map(burst => [burst.beat, burst]));
        for (const [beat, { colour, x, age }] of flying) {
          // It starts from the water, and stays the same rocket until its last spark is out.
          const known = before.get(beat);
          if (known ? known.colour !== colour || known.x !== x : age > .06 - RISE) faults.push(`${i}: ${beat} comes on at ${now}, ${age} old`);
        }
        for (const [beat, { age }] of before) if (!flying.has(beat) && age < HANG - .06) faults.push(`${i}: ${beat} goes out at ${now}, ${age} old`);
        before = flying;
      }
    }
    expect(faults).toEqual([]);
  });

  it('bring the evening on gently, and take it away after the last sparks', () => {
    const show = { at: 60000, of: VOYAGE }, end = 60 + lasts(show);
    let before = 0;
    for (const now of moments([show])) {
      const dark = nightfall([show], now);
      expect(Math.abs(dark - before)).toBeLessThan(.06);
      before = dark;
      // Dark by the time the first opens, and until all but the last sparks are out.
      if (now > 61.6 && now < end - HANG + 1) expect(dark).toBe(1);
      if (now < 60 || now > end) expect(dark).toBe(0);
    }
    expect(nightfall([], 60)).toBe(0);
  });

  it('reach a friend with the boat, and one that cannot be read leaves the boat there without them', () => {
    const boat: BoatFrame = { hull: 1, net: 0, cast: false, pin: -1, best: 0, caught: -1, pulling: false, tide: 0, pulls: [] };
    expect(parseBoat(packBoat({ ...boat, show: { at: 4100, of: VOYAGE } }, 1))!.show).toEqual({ at: 4100, of: VOYAGE });
    for (const show of [null, 7, 'now', {}, { at: -1, of: 0 }, { at: 1.5, of: 0 }, { at: 10, of: 4 }, { at: 10 }, { of: 1 }, { at: '9', of: 1 }]) {
      const heard = parseBoat(JSON.stringify({ ...boat, show }))!;
      expect(heard.hull).toBe(1);
      expect(heard.show).toBeUndefined();
    }
  });
});
