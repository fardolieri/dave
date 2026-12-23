// How a pull on the line feels: the rod, the boat and the skipper give to it, the float comes nearer, and its note
// climbs. `power` is what the pull was worth (`fight` in haul.ts), 0 for a miss.

// How long a pull is felt, in seconds.
export const HEAVE = 1;
const FORCE = [-.4, .5, .8, 1.15], RISE = .06;
// How hard the line drags `since` seconds after a pull: all at once, then it swings out. A miss lets it go slack first.
export function heave(since: number, power: number): number {
  if (!(since > 0 && since < HEAVE)) return 0;
  const after = Math.max(0, since - RISE) / (HEAVE - RISE);
  return FORCE[power]! * Math.min(1, since / RISE) * (1 - after) ** 4 * Math.cos(after * 14);
}

// How far out the float is with `done` of the fish's pulls made, from 0 to 1: as far as it was cast, and then ever nearer.
// A boss takes all of that line back while it leaps, or it would come down in the boat.
export const reach = (done: number, leaps = false) => leaps ? 1 : 1 - .3 * done;

// How fast to play a pull's sound. However many pulls a fish takes, its last ones are an octave over the first.
const SCALE = [0, 2, 4, 7, 9, 12];
export const climb = (done: number) => 2 ** (SCALE[Math.min(SCALE.length - 1, Math.floor(done * SCALE.length))]! / 12);
