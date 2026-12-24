// HAUL as if it were in the cinema: a first shot that pulls back from the lighthouse over the harbour to my boat, one from down at the
// water while a boss is on my line, and one half around whoever holds up a catch worth it. A shot is where the camera is and
// what it looks at, and how much of that counts (`on`, from 0 to 1) against its place at every other moment. `bare`: it goes by too close
// to everybody for their names to be in it.
export type Spot = readonly [x: number, y: number, z: number];
export type Shot = { at: Spot; look: Spot; on: number; bare?: true };

// In seconds: how long the first shot is, the one around a catch, and how long one takes to make way for the next, or for none.
export const RUNS = 4.6, POSES = 3.4, CUTS = .5;

const ease = (f: number) => { const x = Math.max(0, Math.min(1, f)); return Math.min(1, x * x * x * (x * (6 * x - 15) + 10)); };
const each = (of: (i: 0 | 1 | 2) => number): Spot => [of(0), of(1), of(2)];
const mix = (a: Spot, b: Spot, f: number) => each(i => a[i] + (b[i] - a[i]) * f);
// Along a curve through all of the places, without a stop at any.
function along(places: readonly Spot[], f: number): Spot {
  const n = places.length - 1, i = Math.min(n - 1, Math.floor(f * n)), g = f * n - i, place = (k: number) => places[Math.max(0, Math.min(n, i + k))]!;
  const [a, b, c, d] = [place(-1), place(0), place(1), place(2)];
  return each(k => b[k] + .5 * g * (c[k] - a[k] + g * (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k] + g * (3 * (b[k] - c[k]) + d[k] - a[k]))));
}

// The first shot, `since` seconds after its start. It ends where the camera always is.
const CRANE: Spot[] = [[-5, 3.4, -9], [-1.6, 2.9, -5.6], [1.3, 1.1, -.4], [1.9, 1.9, 5.4], [0, 4.65, 11]];
export function opening(since: number): Shot | null {
  if (since < 0 || since >= RUNS) return null;
  const f = since / RUNS;
  return { at: along(CRANE, ease(.12 + .88 * f)), look: mix([-11.5, 5, -20], [0, 2.12, 0], ease(1.35 * f)), on: 1 - ease((f - .8) / .2), bare: true };
}
// Around whoever holds up a catch, `since` it was landed: up close and from below.
export function posing(since: number): Shot | null {
  if (since < 0 || since >= POSES) return null;
  const f = since / POSES, a = -.62 + 1.1 * ease(f * 1.1);
  return { at: [9 * Math.sin(a), 1.5 + .9 * f, 9 * Math.cos(a)], look: [0, 2.35, .2], on: ease(since / .55) * (1 - ease((f - .72) / .28)) };
}
// Down at the water while a boss is on the line, `since` its bite: slowly nearer. On a tile that is as good as taller than wide (`aspect`)
// there is no room for all of it: there it is me on the left and the boss on the right.
export function staring(since: number, aspect: number): Shot | null {
  if (since < 0) return null;
  const near = Math.min(15, since);
  const aside = Math.max(0, Math.min(1, (1.3 - aspect) / .5));
  return { at: [-.2 - .04 * near + 1.3 * aside, 1.25, 9.9 - .07 * near + 1.2 * aside], look: [1.3 * aside, 2.5, -1], on: ease(since / .9) };
}

// Whatever is on next, or nothing: the camera never jumps. From the moment that `what` is another one it goes over to that from wherever it is,
// its own place included: a shot may be joined in the middle. Only what is on from the very start has nothing to come from.
export function director() {
  let on = '', from: Shot | null = null, last: Shot | null = null, since = 0, begun = false;
  return (what: string, shot: Shot | null, now: number): Shot | null => {
    if (what !== on) { on = what; from = last ?? (begun && shot ? { ...shot, on: 0 } : null); since = now; }
    begun = true;
    const f = from ? ease((now - since) / CUTS) : 1;
    if (f === 1) from = null;
    const next = !from ? shot : !shot ? { ...from, on: from.on * (1 - f) }
      // What counts for nothing yet has no say in where it is, either.
      : { at: mix(from.at, shot.at, f), look: mix(from.look, shot.look, f), on: from.on + (shot.on - from.on) * f };
    return last = next && next.on > 0 ? next : null;
  };
}
