// The ghost. Late in the night the mist comes up and a ghost ship with it, and now and then a ghost creeps up behind a skipper. Everybody in the
// harbour sees it but the one it is behind: their friends have to tell them. Alone, a light that flickers and a whisper have to do. Whoever
// looks round in time gives it a fright and has what it drops, whoever does not wears its sheet for a while. Nobody loses anything by it.
import { mistAt } from './haul';

// In seconds: how long it creeps, how long it is startled, how long the fright takes, how long the sheet stays on, how long a look round
// takes and how long until the next.
export const CREEPS = 12, FLEES = 1.5, BOO = 1.3, SHEET = 40, LOOKS = 1.3, RESTS = 2.2;
// From when until when in a day of 260 seconds it sets off: it is dark, and by the time it is there the mist is still up.
export const FROM = 161, UNTIL = 192;
const DAY = 260;

// Whether the mist is thick enough for somebody to look behind them.
export const eerie = (second: number) => mistAt(second) > .2;
export const nightOf = (second: number) => Math.floor(second / DAY);
// When it sets off in the night of `second`, and when that is after somebody looked round for nothing, if it was `planned`: it waits until they
// have calmed down, and never comes any sooner for it. So whoever looks all the time never meets it. Infinity: not this night. `roll` is from 0 to 1.
export function comes(second: number, roll: number) {
  const day = DAY * nightOf(second), at = Math.max(day + FROM + roll * (UNTIL - FROM - 8), second + 3 + 3 * roll);
  return at < day + UNTIL ? at : Infinity;
}
export function hides(planned: number, second: number, roll: number) {
  const at = Math.max(planned, second + 7 + 6 * roll);
  return at < DAY * nightOf(second) + UNTIL ? at : Infinity;
}

// One that has set off, in the room's ms, and when whoever it is behind looked round, if they did in time.
export type Haunt = { at: number; seen?: number };
export const reaches = ({ at }: Haunt) => at + 1000 * CREEPS;

// It glides a bit nearer three times, and waits. From 0 out in the mist to 1 right behind them.
const creep = (f: number) => { const n = 3 * f, i = Math.min(2, Math.floor(n)), g = Math.min(1, (n - i) / .6); return (i + g * g * (3 - 2 * g)) / 3; };
// What it does at `now`: where it is, for how many seconds it has done that, and whether it glides just now. Null: there is none.
export type Spook = { doing: 'creeping' | 'fleeing' | 'boo'; way: number; since: number; glides: boolean };
export function spooking(haunt: Haunt, now: number): Spook | null {
  const { at, seen } = haunt, end = seen ?? reaches(haunt), f = (Math.min(now, end) - at) / 1000 / CREEPS;
  if (now < at) return null;
  if (now < end) return { doing: 'creeping', way: creep(f), since: (now - at) / 1000, glides: 3 * f % 1 < .6 };
  const since = (now - end) / 1000;
  return since >= (seen === undefined ? BOO : FLEES) ? null : { doing: seen === undefined ? 'boo' : 'fleeing', way: creep(f), since, glides: false };
}
// Whether they have its sheet over their head, and whether all of it is over.
export const sheeted = (haunt: Haunt, now: number) => haunt.seen === undefined && now >= reaches(haunt) + 600 * BOO && now < reaches(haunt) + 1000 * SHEET;
export const gone = (haunt: Haunt, now: number) => now < haunt.at || now >= (haunt.seen === undefined ? reaches(haunt) + 1000 * SHEET : haunt.seen + 5000);

// What it drops, in fish of the water one is in: more the sooner it was seen. And for each friend who was there to say so.
export const dropped = ({ at, seen }: Haunt) => seen === undefined ? 0 : 2 + 4 * Math.max(0, 1 - (seen - at) / 1000 / CREEPS);
export const TOLD = 1;

// How far round somebody is who began to look behind them at `at`, from 0 to 1 and back.
export function looking(at: number | undefined, now: number) {
  const f = at === undefined ? -1 : (now - at) / 1000 / LOOKS, ease = (x: number) => { const g = Math.max(0, Math.min(1, x)); return g * g * (3 - 2 * g); };
  return f < 0 || f >= 1 ? 0 : ease(f / .2) * (1 - ease((f - .75) / .25));
}

const whole = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 0;
export function isHaunt(h: unknown): h is Haunt {
  const { at, seen } = (h ?? {}) as Partial<Haunt>;
  return whole(at) && (seen === undefined || whole(seen) && seen >= at && seen < at + 1000 * CREEPS);
}
