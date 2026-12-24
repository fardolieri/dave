// Whoever does nothing at all for a while is asleep on a flamingo. It drifts out from the boat, the controls fade away, a
// music box plays the water's tune once, very slowly, and now and then a fish is so bored that it jumps aboard by itself.
// Whoever touches anything is up again. Friends who doze at the same time float side by side, and nobody plays tricks on them.
import { LEAD, type Tune } from './haultune';

// In seconds: how long somebody has to leave the game alone, how long the way to the flamingo is and how long the one back, when the
// first fish jumps and how long until the next, and for how long it is in the air.
export const DOZES = 45, LIES = 1.6, WAKES = .7, FIRST = 9, EVERY = 18, BORED = 1.1;

// The fish that jumped last, for somebody who lay down at `at`, both in the room's ms: the how many-th it is and for how many
// seconds it has. Null before the first.
export function hopping(at: number, now: number) {
  const since = (now - at) / 1000 - FIRST, n = Math.floor(since / EVERY);
  return since < 0 ? null : { n, since: since - n * EVERY };
}

// Where the `i`-th of `n` flamingos floats, with so many of them abreast: in widths of one, from the middle of the first row.
// A row that is shorter lies in the gaps of the one before it.
export function berth(i: number, n: number, abreast: number): { across: number; back: number } {
  const back = Math.floor(i / abreast), row = Math.min(abreast, n - back * abreast);
  return { across: i % abreast - (row - 1) / 2, back };
}

// The music box takes its time. It starts once the flamingo floats, and slows down towards the end as if it had to be wound up.
export const SLOW = 1.9;
export function lullaby(tune: Tune) {
  const long = tune.lasts * SLOW;
  return tune.notes.map(({ tone, at }) => {
    const f = at * SLOW / long;
    return { tone, at: LIES + LEAD + at * SLOW * (1 + .25 * f ** 4) };
  });
}
