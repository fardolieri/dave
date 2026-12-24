// Penguins push each other into the sea. A skipper swims over to a friend with only the snorkel to be seen, comes up behind
// them and shoves, unless the friend sees it coming and taps the snorkel in time. Nobody loses anything by it but their
// dignity: whoever went in wears a starfish for a while.
import { isWho } from './rounds';

// In seconds: how long the way there is, until when before its end it is not too late to notice, how long whoever was
// noticed is startled, how long somebody is in the water, how long the way back is, and how long the starfish stays.
export const SNEAKS = 4.4, LATE = .35, STARTLED = 1.1, SOAKS = 2.3, BACK = 2.2, STARFISH = 90;
// How long until the same skipper can do it again, and how long somebody has peace after they were gone for.
export const RESTS = 50, SPARED = 20;

// Whom, and when they set off, in the room's ms. Told for as long as `on` has peace.
export type Shove = { to: string; at: number };
// One that was noticed: whose, when they had set off, and when that was. Two friends may come at once.
export type Spotted = { by: string; at: number; seen: number };

export const lands = (at: number) => at + 1000 * SNEAKS;
export const noticeable = (at: number, now: number) => now >= at + 600 && now < lands(at) - 1000 * LATE;
// When they are aboard their own boat again.
export const home = (at: number, seen?: number) => (seen === undefined ? lands(at) + 500 : seen + 1000 * STARTLED) + 1000 * BACK;
export const told = ({ at }: Shove, now: number) => now < at + 1000 * SPARED;

// The way over is on tiptoe: they stop now and then to look. From 0 to 1, and as long as they have swum for.
const tiptoe = (f: number) => { const n = 3 * f, i = Math.min(2, Math.floor(n)), g = Math.min(1, (n - i) / .72); return (i + g * g * (3 - 2 * g)) / 3; };
// Where they are on it at `now`, 0 at home and 1 behind their friend, and what they do: `since` is for how many seconds. Null: nothing.
export type Act = { doing: 'sneaking' | 'shoving' | 'startled' | 'leaving'; way: number; since: number };
export function acting(at: number, seen: number | undefined, now: number): Act | null {
  if (now < at || now >= home(at, seen)) return null;
  const end = seen ?? lands(at), far = tiptoe(Math.min(1, (end - at) / 1000 / SNEAKS));
  if (now < end) return { doing: 'sneaking', way: tiptoe((now - at) / 1000 / SNEAKS), since: (now - at) / 1000 };
  const pause = seen === undefined ? .5 : STARTLED, since = (now - end) / 1000;
  if (since < pause) return { doing: seen === undefined ? 'shoving' : 'startled', way: far, since };
  return { doing: 'leaving', way: far * (1 - (since - pause) / BACK), since: since - pause };
}
// For how long whoever was shoved has been in the water, in seconds. Null: they are not, or were not.
export function soaking(at: number, seen: number | undefined, now: number) {
  const since = (now - lands(at)) / 1000 - .12;
  return seen !== undefined || since < 0 || since >= SOAKS ? null : since;
}
// Whether somebody still has the starfish on that they came up with at `at`.
export const starred = (at: number | undefined, now: number) => at !== undefined && now >= at && now < at + 1000 * STARFISH;

const whole = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 0;
export function isShove(s: unknown): s is Shove {
  const { to, at } = (s ?? {}) as Partial<Shove>;
  return isWho(to) && whole(at);
}
export function isSpotted(n: unknown): n is Spotted {
  const { by, at, seen } = (n ?? {}) as Partial<Spotted>;
  return isWho(by) && whole(at) && whole(seen) && seen >= at && seen <= lands(at);
}
export const areSpotted = (n: unknown): n is Spotted[] => Array.isArray(n) && n.length <= 4 && n.every(isSpotted);
