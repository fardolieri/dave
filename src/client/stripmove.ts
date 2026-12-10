import { flush } from 'solid-js';

// The call's row of the phone layout opening into the box under it, and shutting (App.tsx, `callStrip`), as a view
// transition of only what moves (styles.css, `html.strip-moving`): the faces fly from the row down into their rows in
// the box and back up, one after the other, and the box unfolds from under the row. The rest of the page is not
// captured: the row's buttons, the chat, a share, a look's moving background go on live under them, and take taps.

/** The faces leave one after the other, the first one first, this far apart. */
const FACE_STAGGER_MS = 28;

/** Where the transition under way takes the box (open or shut), until its change is made. */
let goingTo: boolean | null = null;
/** Transitions started and not yet over: a new one skips the one under way, whose end must not take the class away. */
let running = 0;
/** The transition under way, while one is. */
let current: ViewTransition | null = null;

// Something opening over the page (the menu, a card, a picture made big, a dialog) ends a flight under way at once, at
// its end: Chromium draws a view transition over the top layer, the faces would fly over it. `beforetoggle` does not
// bubble: heard on its way down.
document.addEventListener('beforetoggle', (e) => { if ((e as ToggleEvent).newState === 'open') current?.skipTransition(); }, true);

/**
 * Opens or shuts the box (`open` says which) by `change`, as a view transition. At once in a browser without them, with
 * less motion asked for, in a hidden tab, which gets no frames to show one in, and under something open over the page.
 */
export function moveStrip(open: boolean, change: () => void): void {
  if (goingTo === open) return; // a tap on the composer shuts it twice: its pointerdown, then its focus
  if (!('startViewTransition' in document) || matchMedia('(prefers-reduced-motion: reduce)').matches || document.visibilityState !== 'visible' ||
    document.querySelector(':popover-open, dialog[open]')) { change(); return; }
  const root = document.documentElement;
  root.classList.add('strip-moving'); // the names, for the old state's picture too
  running++;
  goingTo = open;
  const move = (current = document.startViewTransition(() => {
    if (goingTo === open) goingTo = null;
    change();
    flush(); // the new state on the page now, for its picture
  }));
  move.ready.then(() => {
    for (const a of document.getAnimations()) {
      const effect = a.effect as KeyframeEffect | null;
      const face = /^::view-transition-group\(strip-face-(\d+)\)$/.exec(effect?.pseudoElement ?? '');
      if (effect && face) effect.updateTiming({ delay: Number(face[1]) * FACE_STAGGER_MS });
    }
  }, () => {}); // skipped: the change is made all the same
  void move.finished.catch(() => {}).finally(() => {
    if (current === move) current = null;
    if (--running === 0) root.classList.remove('strip-moving');
  });
}
