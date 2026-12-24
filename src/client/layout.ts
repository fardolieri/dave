import { createSignal } from 'solid-js';
import { SMALL_SCREEN_QUERY } from '../core/settings';
import { local } from './storage';

// The phone layout (2026-12-10, Daniel's sketch): in a window as narrow as a phone's (styles.css, 700px) the rooms
// and Direct messages are in a menu that comes down from the top, opened from a button at the top left, and the room on
// screen keeps the screen: who is online between that button and ⚙, its name and the faces of its call in one row under
// them, which unfolds into the call by name and its controls, then its chat. A wide window has the sidebar beside the chat.

const small = matchMedia(SMALL_SCREEN_QUERY);
const [isSmall, setSmall] = createSignal(small.matches);
small.addEventListener('change', () => setSmall(small.matches));

/** The phone layout is on screen: the window is a phone's, one column (a narrow window on a desktop too). */
export const topMenu = isSmall;

// The rooms whose call I left unfolded there (`dave.openCalls`): each stays as I left it, whatever I do in its chat,
// open the menu or another room, or load the page again.
const [openCalls, setOpenCalls] = createSignal<string[]>(local.read('openCalls'));
/** A room's call is unfolded in the phone layout. */
export const callOpen = (roomId: string): boolean => openCalls().includes(roomId);
/** Unfolds or folds a room's call, for good; a room left is folded, so nothing of it stays stored. */
export function keepCallOpen(roomId: string, open: boolean): void {
  const stored = local.read('openCalls'); // read again: another tab may have changed it since
  if (stored.includes(roomId) === open && callOpen(roomId) === open) return;
  const next = stored.filter((id) => id !== roomId);
  if (open) next.push(roomId);
  setOpenCalls(next);
  local.set('openCalls', JSON.stringify(next));
}
