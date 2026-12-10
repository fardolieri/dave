import { createSignal } from 'solid-js';
import { rememberedReaction } from '../core/reaction';
import { local } from './storage';

// The emoji this browser reacted with last, newest first (`reactionRecent`): a line's reaction bar shows the newest two
// that are not among its own (core/reaction.ts, `reactionBar`). One list for every room, as the picker's recent emoji.
const [recent, setRecent] = createSignal<string[]>(local.read('reactionRecent'));

export const recentReactions = recent;

/** I reacted with `emoji`: it goes first. */
export function rememberReaction(emoji: string): void {
  const next = rememberedReaction(recent(), emoji);
  setRecent(next);
  local.set('reactionRecent', JSON.stringify(next));
}
