import { expect, it } from 'vitest';
import { parseBoat } from '../src/core/haul';
import { COUNTS, follow, GRACE, hit, inPlay, isBall, lands, LOOKS, lookOf, REST, RIPE, WET, where, type Ball } from '../src/core/haulball';

const [ann, ben] = ['aaaaaaaaaaa', 'bbbbbbbbbbb'] as const;
const serve = (now = 5000) => hit(undefined, now, ann)!;
// The first moment from `from` on at which it can be hit.
const ripe = (ball: Ball) => { let now = ball.at; while (!where(ball, now).ripe) now += 5; return now; };
const splash = (ball: Ball) => { let now = ball.at; while (where(ball, now).wet === null) now += 5; return now; };

it('a ball that floats is served, and then hit on its way down only', () => {
  const ball = serve();
  expect(ball).toEqual({ of: 5000, n: 1, at: 5000, by: ann, x: REST, y: 0 });
  expect(where(ball, 5000)).toMatchObject({ x: REST, y: 0, wet: null, ripe: false });
  const now = ripe(ball), at = where(ball, now);
  expect(at.y).toBeLessThanOrEqual(RIPE);
  expect(at.y).toBeGreaterThan(RIPE - .05);
  // It goes up from the water to the top first.
  const heights = Array.from({ length: 40 }, (_, i) => where(ball, 5000 + (now - 5000) * i / 40));
  expect(Math.max(...heights.map(({ y }) => y))).toBeGreaterThan(.99);
  expect(heights.some(h => h.ripe)).toBe(false);
  expect(hit(ball, now - 30, ben)).toBeNull();
  const next = hit(ball, now, ben)!;
  expect(next).toMatchObject({ of: 5000, n: 2, at: now, by: ben });
  // It goes on from where it was hit.
  expect(where(next, now).x).toBeCloseTo(at.x, 2);
  expect(where(next, now).y).toBeCloseTo(at.y, 2);
});

it('it can be saved right after it hit the water, and is served anew once it lies still', () => {
  const ball = serve(), wet = splash(ball);
  expect(hit(ball, wet + 1000 * GRACE - 20, ben)).toMatchObject({ of: 5000, n: 2, y: 0 });
  expect(hit(ball, wet + 1000 * GRACE + 20, ben)).toBeNull();
  expect([wet, wet + 1000 * WET - 20, wet + 1000 * WET + 20].map(now => inPlay(ball, now))).toEqual([true, true, false]);
  expect(hit(ball, wet + 1000 * WET + 20, ben)).toMatchObject({ of: Math.round(wet + 1000 * WET + 20), n: 1, by: ben });
  // It drifts back to where it floats.
  expect(where(ball, wet).x).toBeCloseTo(lands(ball), 1);
  expect(where(ball, wet + 30000).x).toBeCloseTo(REST);
  expect(inPlay(undefined, 5000)).toBe(false);
});

it('it always goes somewhere else, stays in the picture and comes back faster, but never too fast for a finger', () => {
  let ball = serve(), before = Infinity;
  for (let n = 1; n < 80; n++) {
    const to = lands(ball), wait = ripe(ball) - ball.at, open = splash(ball) - ripe(ball) + 1000 * GRACE;
    expect(Math.abs(to - ball.x)).toBeGreaterThanOrEqual(.349);
    expect(Math.abs(to)).toBeLessThanOrEqual(.8);
    // Between two hits, and how long there is to hit it.
    expect(wait).toBeGreaterThan(740);
    expect(open).toBeGreaterThan(480);
    if (n > 1) expect(wait).toBeLessThanOrEqual(before + 5);
    if (n > 1) before = wait;
    ball = hit(ball, ripe(ball), ann)!;
  }
  expect(ball.n).toBe(80);
});

it('it turns into something else the longer it stays up', () => {
  expect([1, 7, 8, 16, 26, 39, 40, 9999].map(n => LOOKS[lookOf(n)]![0])).toEqual(['Beach ball', 'Beach ball', 'Melon', 'Puffer', 'Disco ball', 'Disco ball', 'Sun', 'Sun']);
  expect(LOOKS[1][2]).toBeGreaterThan(COUNTS);
});

it('all friends follow the same ball, whatever order they hear of it in', () => {
  const ball = serve(), now = ripe(ball), a = hit(ball, now + 40, ann)!, b = hit(ball, now, ben)!, other = serve(now - 300);
  const all = [ball, a, b, other];
  for (const x of all) for (const y of all) expect(follow(x, y, now + 100), 'the same for both').toEqual(follow(y, x, now + 100));
  // Of two who hit it at once the first one did.
  for (const order of [[a, b, ball, other], [other, ball, b, a], [b, other, a, ball]]) {
    expect(order.reduce<Ball | undefined>((known, heard) => follow(known, heard, now + 100), undefined)).toBe(b);
  }
  // Somebody who has only just come and serves does not end a volley.
  expect(follow(b, other, now + 100)).toBe(b);
  // One that is over makes way for a new one, however long it was, and a clock that is far ahead has no say.
  const long = { ...ball, n: 40 }, fresh = serve(20000);
  expect(follow(long, fresh, 20100)).toBe(fresh);
  expect(follow(fresh, long, 20100)).toBe(fresh);
  expect(follow(long, serve(90000), 20000)).toBe(long);
  expect(follow(undefined, undefined, 5000)).toBeUndefined();
  // With both over it is the last one.
  expect(follow(long, fresh, 90000)).toBe(fresh);
});

it('a ball that cannot be read is left out, and the boat sails on', () => {
  const ball = serve();
  expect(isBall(ball)).toBe(true);
  expect([null, 3, {}, { ...ball, n: 0 }, { ...ball, n: 1.5 }, { ...ball, at: 4999 }, { ...ball, by: 'me' }, { ...ball, x: 1.2 }, { ...ball, y: -.1 }, { ...ball, y: NaN }].some(isBall)).toBe(false);
  const boat = { hull: 0, net: 0, cast: false, pin: -1, best: 0, caught: -1, tide: 0, pulls: [], pulling: false };
  expect(parseBoat(JSON.stringify({ ...boat, ball: { ...ball, x: 'left' } }))).toEqual(boat);
  expect(parseBoat(JSON.stringify({ ...boat, ball }))).toEqual({ ...boat, ball });
});
