// The big wave: now and then one rolls in from the horizon, under every boat in the harbour and away beneath whoever watches, at the
// same moment on every screen by the room's clock. Whoever taps as it has their boat at its highest leaps off it and turns over in the
// air, whoever is too early falls flat on their belly. Distances are the scene's: the sea is flat, `z` grows towards the camera.
import { tideAt } from './haul';

// In seconds: from the horizon until it is under my boat, how long all of it takes, from when until when around that a tap is a leap, and how
// far off the top it may be for a leap at all and for one worth more.
export const COMES = 7, LASTS = 10, OPENS = 2.2, SHUTS = .7, FAIR = .38, SPOT_ON = .15;
// For how long it is heard before it is there.
export const HEARD = 3.5;
// In every hundred seconds, once the wreck is gone.
const STARTS = 80;
// Where my boat is, how fast the wave is and how high at its highest.
const MINE = -.5, SPEED = 8.5, HIGH = 2.5;

// The one that is on its way or here at `age` (the room's seconds): which it is, and since when. None where a derby is about to begin, nor a
// fishnado.
export function waveAt(age: number, start: number) {
  const n = Math.floor(age / 100), since = age - 100 * n - STARTS;
  return age < 0 || since < 0 || since >= LASTS || n % 3 === 1 || tideAt(1000 * age, start).nado !== null ? null : { n, since };
}

const ease = (f: number) => { const x = Math.max(0, Math.min(1, f)); return x * x * (3 - 2 * x); };
// Where its crest is and how high: it rises as it comes in, and has spent itself by the time it is past the boats.
export function crestAt(since: number) {
  const z = MINE + SPEED * (since - COMES);
  return { z, high: HIGH * ease((z + 58) / 46) * (1 - .45 * ease((z - 2) / 9)) };
}
// How high the water stands over the sea at (x, z): steep in front, with a hollow before it, long behind, and the middle of it a little ahead.
// The sea draws the same (`WAVE` in haulsea.ts).
export function rise(x: number, z: number, crest: { z: number; high: number }) {
  const d = z - crest.z + .006 * x * x, bell = (f: number) => Math.exp(-f * f);
  return crest.high * (bell(d / (d > 0 ? 1.7 : 3.4)) - .14 * bell((d - 4.4) / 1.6));
}

// A leap: off which wave, when, in the room's ms, and how it went. 0: flat on the belly.
export type Leap = { n: number; at: number; good: 0 | 1 | 2 };
export const graded = (off: number): Leap['good'] => Math.abs(off) <= SPOT_ON ? 2 : Math.abs(off) <= FAIR ? 1 : 0;
// How long one is in the air, by how it went, and how long whoever fell flat takes to be on their feet again.
export const AIRS = [.55, 1.05, 1.35] as const, DAZED = .9;
// What it is worth in fish of the water it is in, with so many friends who made it off the same wave.
export const worth = (good: Leap['good'], friends: number) => [0, 1, 2.5][good]! * (1 + .5 * friends);
// How far through it somebody is at `now`: up in the air from 0 to 1, and then, only after a fall, lying there from 0 to 1.
export function leaping({ at, good }: Leap, now: number) {
  const since = (now - at) / 1000, air = AIRS[good];
  if (since < 0 || since >= air + (good ? 0 : DAZED)) return null;
  return { good, air: Math.min(1, since / air), down: Math.max(0, (since - air) / DAZED) };
}
// Told to the others for this long.
export const told = ({ at }: Leap, now: number) => now < at + 6000;

const whole = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 0;
export function isLeap(l: unknown): l is Leap {
  const { n, at, good } = (l ?? {}) as Partial<Leap>;
  return whole(n) && whole(at) && (good === 0 || good === 1 || good === 2);
}
