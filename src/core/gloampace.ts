// How many of its pixels GLOAM's picture is drawn with: as many as the machine can take and still go on smoothly. Told
// how long every picture took, it says when to draw with another share of them, or that fewer pixels are no help. Where
// they are none, as on many a phone, more of them may cost nothing either: then it is given those.

/** The least share of the pixels: below that it is a blur, and a lighter picture is better. */
export const LEAST = 0.42;
/** Longer than that a picture, and one sees it: under 48 a second. */
const SLOW = 21, LOOK = 45;

export type Pace = {
  /** The share of the pixels to draw with, 0.42 to 1. */
  readonly share: number;
  /** One more picture, `ms` after the last. 'share' if the share is another one now; 'lighter' if it goes at less than 25 pictures a second whatever the share: once, and the share may be another one with it. */
  took(ms: number): 'share' | 'lighter' | null;
};

/** `from`: the share to begin with, and to go back to. Below 1, for a screen with more pixels than one needs: then it goes up from there as long as it goes smoothly, and as far below it as from 1. */
export function createPace(from = 1): Pace {
  let share = from, seen: number[] = [], skip = 60, before = 0, dropped = false, over = false, calm = 0, slow = 0, wait = from < 1 ? 3 : 12, tried = 0, held = 0;
  /** What it goes back to when fewer are no help, and how long a picture took before more were tried, while they are: once. */
  let home = from, sharp = 0, sharpened = from >= 1;
  const change = (to: number): 'share' | null => {
    const next = Math.min(1, Math.max(LEAST * from, to));
    if (Math.abs(next - share) < 0.01) return null;
    share = next;
    skip = Math.max(skip, 12); // the first pictures at a new size are slow by themselves
    return 'share';
  };
  return {
    get share() { return share; },
    took(ms: number): 'share' | 'lighter' | null {
      if (over || ms > 400) return null; // a page that was asleep says nothing
      if (skip > 0) { skip--; return null; }
      seen.push(ms);
      if (seen.length < LOOK) return null;
      // A hitch here and there is no measure: the longest and the shortest are left out.
      const sorted = seen.sort((a, b) => a - b).slice(4, -4), mean = sorted.reduce((s, v) => s + v, 0) / sorted.length;
      seen = [];
      if (sharp && mean > SLOW) {
        const worse = mean > sharp * 1.06;
        if (!worse) home = share;
        if (!worse && share < 1) return change(share * 1.25);
        sharp = 0;
        skip = 600;
        return change(home);
      }
      sharp = 0;
      if (mean <= SLOW) {
        dropped = false; slow = held = 0;
        if (tried && ++tried > 8) { tried = 0; wait = 12; }
        // It goes well: after a while a few more pixels are tried, and where that was too much, after twice as long the next time.
        if (share < 1 && ++calm >= wait) { calm = 0; tried = 1; return change(share * 1.25); }
        return null;
      }
      calm = 0;
      // Once may have been a hitch.
      if (++slow < 2) return null;
      slow = 0;
      if (tried) { tried = 0; wait = Math.min(400, wait * 2); }
      // Fewer pixels, and it takes as long as ever: something else holds it up, or the screen itself is that slow.
      const helps = !dropped || mean < before * 0.93;
      if (helps && share > LEAST * from) { before = mean; dropped = true; return change(share * Math.max(0.62, Math.min(0.88, 17 / mean))); }
      dropped = false;
      if (helps && mean <= 40) return null;
      // It may only have been busy for a moment. The same again a while later, and it holds.
      held++;
      skip = 600;
      const back = helps ? null : change(home);
      if (mean > 40 && held > 1) { over = true; return 'lighter'; }
      if (!helps && !sharpened && mean <= 40) {
        sharpened = true;
        sharp = Math.max(before, mean);
        skip = 12;
        return change(home * 1.25);
      }
      if (held > 2) over = true;
      return back;
    },
  };
}
