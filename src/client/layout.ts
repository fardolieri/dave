import { createSignal } from 'solid-js';
import { SMALL_SCREEN_QUERY } from '../core/settings';

// The phone layout (2026-12-10, Daniel's sketch): in a window as narrow as a phone's (styles.css, 700px) the rooms,
// Direct messages and my own row are in a menu that comes down from the top, opened from a button at the top left, and
// the room on screen keeps the screen: its name between that button and ⚙, the faces of its call in one row under it,
// which opens into the lists and the call's controls, then its chat. A wide window has the sidebar beside the chat.

const small = matchMedia(SMALL_SCREEN_QUERY);
const [isSmall, setSmall] = createSignal(small.matches);
small.addEventListener('change', () => setSmall(small.matches));

/** The phone layout is on screen: the window is a phone's, one column (a narrow window on a desktop too). */
export const topMenu = isSmall;
