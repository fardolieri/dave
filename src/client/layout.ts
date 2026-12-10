import { createSignal } from 'solid-js';
import { SMALL_SCREEN_QUERY } from '../core/settings';
import posthog from './posthog';
import { local } from './storage';

// The phone layout being tried out (2026-12-10, Daniel's sketch): the rooms, Direct messages and my own row are in a
// menu that comes down from the top, opened from a button where "dave" was, and the room on screen keeps the screen:
// its name between that button and ⚙, the faces of its call in one row under it, which opens into the lists and the
// call's controls, then its chat. Behind a switch in the ⚙ menu (`dave.topMenu`), off until switched on, and only where
// the phone's one column is (styles.css, 700px): a wide window keeps its sidebar either way.

let switched = local.read('topMenu');
const [on, setOn] = createSignal(switched);
const small = matchMedia(SMALL_SCREEN_QUERY);
const [isSmall, setSmall] = createSignal(small.matches);
// Which layout a friend's events and recordings are from: the one on screen, so not the new one in a wide window
// with the switch on. Only with the opt-in, as every event.
const tell = () => posthog.register({ top_menu: switched && small.matches });
small.addEventListener('change', () => { setSmall(small.matches); tell(); });
tell();

/** The window is a phone's: one column (a narrow window on a desktop too). */
export const smallScreen = isSmall;
/** The switch, whatever the window. */
export const topMenuOn = on;
/** The new phone layout is on screen: switched on, in a window narrow enough for it. */
export const topMenu = (): boolean => on() && isSmall();

export function setTopMenu(next: boolean): void {
  local.set('topMenu', String(next));
  switched = next;
  setOn(next);
  tell();
  posthog.capture('phone_layout_switched', { top_menu: next });
}
