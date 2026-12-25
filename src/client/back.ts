import { createEffect } from 'solid-js';

/** Escape and a phone's Back, for what was opened last; not in every browser. */
export const CloseWatcher = (window as unknown as { CloseWatcher?: new () => { onclose: (() => void) | null; destroy: () => void } }).CloseWatcher;

/**
 * On a phone Back takes away what is open over the room (a conversation, my own page, a name being typed), the last opened
 * first, and not dave with my call in it. A browser without close watchers leaves, as it does from the room. Not where
 * there are keys: Escape does the same there, and would take what I am writing along.
 */
export function backCloses(open: () => unknown, close: () => void): void {
  createEffect(() => (matchMedia('(pointer: coarse)').matches && open()) || null, (on) => {
    if (!on || !CloseWatcher) return;
    const watcher = new CloseWatcher();
    watcher.onclose = close;
    return () => watcher.destroy();
  });
}
