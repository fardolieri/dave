// Moves something that lies on a game's picture without the page changing: by animations that stand still at where it is
// to be. A style set anew every picture is a change to the page every picture, and the session recorder (posthog.ts)
// writes each of those down and sends it: with four friends about, their names cost the page a sixth of what the whole
// picture does, and some 20 KB a second.

/** Farther than any screen is wide, in CSS pixels. What is to be beyond it stays there. */
const FAR = 9000;

/** To a place, from where it lies by itself, in CSS pixels; `shown`: how much of it is seen, 0 to 1. */
export type Glide = (x: number, y: number, shown?: number) => void;

export function glides(e: HTMLElement): Glide {
  const still = (frames: PropertyIndexedKeyframes, duration: number, at: number) => { const a = e.animate(frames, { duration, fill: 'both' }); a.pause(); a.currentTime = at; return a; };
  // A millisecond a pixel.
  const x = still({ translate: [`${-FAR}px 0px`, `${FAR}px 0px`] }, FAR * 2, FAR), y = still({ transform: [`translateY(${-FAR}px)`, `translateY(${FAR}px)`] }, FAR * 2, FAR);
  let seen: Animation | undefined, was = 1;
  return (left, top, shown = 1) => {
    x.currentTime = left + FAR; y.currentTime = top + FAR;
    if (shown === was) return;
    was = shown;
    (seen ??= still({ opacity: [0, 1] }, 1000, 1000)).currentTime = shown * 1000;
  };
}
