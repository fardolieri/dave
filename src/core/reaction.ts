// Reactions (ADR 0015): the emoji friends put under a text or a file of the chat. A reaction travels sealed like a text
// (core/sealed.ts, `sealReaction`), and is kept by the server and synced like one (ADR 0009). It names its line by the
// line's writer and id, and carries the reactor's whole set of emoji on it, so the newest set of each friend on a line is
// all there is to know: one that went missing on the way changes nothing once a later one came, and taking a reaction
// back is a set without it. Runtime-neutral: plain data and parsers.
import { MAX_PICTURE_LENGTH, MAX_REACTION_BODY_BYTES, identityOf, isIdentity, isPublicKeyText, isSingleEmoji, isTextId, type Identity } from './protocol';

/** The emoji one friend may put under one line at most. */
export const MAX_REACTIONS = 20;
/** Always first in a line's reaction bar, in this order (owner, 2026-12-10). */
export const QUICK_REACTIONS: readonly string[] = ['👍', '❤️', '😂', '😮', '😢', '🔥'];
/** How many of my own most recent reactions the bar shows after QUICK_REACTIONS: those not among them. */
export const RECENT_REACTIONS_SHOWN = 2;
/** How many of my most recent reactions this browser remembers (`reactionRecent`), newest first. */
export const RECENT_REACTIONS_MAX = 8;

/**
 * A reaction as its reactor seals it: which line (`on`: the line's writer's key and its id, `<key>:<id>`, as
 * client/history.ts `lineKey` names a line), the reactor's whole set of emoji on it now in the order they put them
 * there, and when they set it, by their own clock: of two sets of one reactor on one line the later wins. Signed with the
 * rest, so the server can neither change a set nor pass an older one off as newer.
 */
export type Reaction = { on: string; emoji: string[]; at: number };

/** One emoji a reaction may hold: one emoji exactly, as a profile picture is. */
export const isReactionEmoji = (e: unknown): e is string => typeof e === 'string' && e.length <= MAX_PICTURE_LENGTH && isSingleEmoji(e);

/** A line as a reaction names it: its writer's public key and its id. */
export function isLineRef(v: unknown): v is string {
  if (typeof v !== 'string') return false;
  const i = v.indexOf(':');
  return i > 0 && isPublicKeyText(v.slice(0, i)) && isTextId(v.slice(i + 1));
}

/**
 * A set as it may come: no more than MAX_REACTIONS short strings, none twice. Which of them are emoji is this browser's to
 * say (`isReactionEmoji`): one newer than it knows, from a friend's newer phone, is left out, and the rest shows.
 */
const isEmojiList = (v: unknown): v is string[] =>
  Array.isArray(v) && v.length <= MAX_REACTIONS && v.every((e) => typeof e === 'string' && e.length <= MAX_PICTURE_LENGTH) && new Set(v).size === v.length;

/** What is sealed: the reaction as JSON. */
export const reactionText = (r: Reaction): string => JSON.stringify({ on: r.on, emoji: r.emoji, at: r.at });

/** A reaction as opened, if it is one the app would send, without what this browser does not know as an emoji: null for anything else, never thrown. */
export function parseReaction(text: string): Reaction | null {
  if (new TextEncoder().encode(text).length > MAX_REACTION_BODY_BYTES) return null;
  try {
    const r = JSON.parse(text) as Partial<Reaction> | null;
    if (!r || typeof r !== 'object' || !isLineRef(r.on) || !isEmojiList(r.emoji) || !Number.isSafeInteger(r.at) || r.at! < 0) return null;
    return { on: r.on, emoji: r.emoji.filter(isReactionEmoji), at: r.at! };
  } catch {
    return null;
  }
}

/**
 * One friend's newest reaction to one line, as this browser keeps it (IndexedDB `reactions:<roomId>`): who (as their
 * profile was then), which line, their emoji each with when the Room took the set that put it there (its clock, one for
 * every friend: chips keep their places when a friend adds another), when the set was made (the reactor's clock), and
 * when the Room took it (its clock), by which it goes from the window as texts do (core/kept.ts, HISTORY_KEEP_MS). A set
 * taken back to none is kept too, so an older one that comes later does not bring it back.
 */
export type StoredReaction = { from: Identity; on: string; emoji: Array<[string, number]>; at: number; kept: number };

/** Where a friend's reaction to a line is kept: one per friend and line. */
export const reactionKey = (r: { from: { publicKey: string }; on: string }): string => `${r.from.publicKey} ${r.on}`;

/** Whether `a` is a later set than `b` of one friend on one line: by their clock, and for one moment by what it holds, so every browser picks the same. */
function later(a: { emoji: readonly string[]; at: number }, b: { emoji: readonly string[]; at: number }): boolean {
  if (a.at !== b.at) return a.at > b.at;
  return JSON.stringify(a.emoji) > JSON.stringify(b.emoji);
}

/**
 * What this browser keeps of a friend's reactions to a line once `next` came (`kept`: when the Room took it), `held` what
 * it kept before: null when `next` is not later, and nothing changes. An emoji the friend had there already keeps when
 * they first put it there.
 */
export function mergeReaction(held: StoredReaction | undefined, next: { from: Identity; reaction: Reaction; kept: number }): StoredReaction | null {
  const { reaction } = next;
  if (held && !later(reaction, { emoji: held.emoji.map(([e]) => e), at: held.at })) return null;
  const since = new Map(held?.emoji ?? []);
  return { from: next.from, on: reaction.on, emoji: reaction.emoji.map((e) => [e, since.get(e) ?? next.kept]), at: reaction.at, kept: next.kept };
}

/** One emoji under a line: who put it there, longest there first, and whether I am among them. */
export type Chip = { emoji: string; who: Identity[]; mine: boolean };

/**
 * The chips under every line, by line: an emoji's chip where it was first put, the others after it, so a chip keeps its
 * place while friends add theirs. Lines nobody reacts to are not in it.
 */
export function chipsOf(reactions: Iterable<StoredReaction>, me: string): Map<string, Chip[]> {
  const lines = new Map<string, Map<string, { who: Array<{ id: Identity; since: number }>; first: number; mine: boolean }>>();
  for (const r of reactions) {
    for (const [emoji, since] of r.emoji) {
      let line = lines.get(r.on);
      if (!line) lines.set(r.on, (line = new Map()));
      let chip = line.get(emoji);
      if (!chip) line.set(emoji, (chip = { who: [], first: since, mine: false }));
      chip.who.push({ id: r.from, since });
      chip.first = Math.min(chip.first, since);
      if (r.from.publicKey === me) chip.mine = true;
    }
  }
  const out = new Map<string, Chip[]>();
  for (const [on, line] of lines) {
    const chips = [...line].sort(([a, x], [b, y]) => x.first - y.first || (a < b ? -1 : a > b ? 1 : 0));
    out.set(on, chips.map(([emoji, c]) => ({ emoji, who: c.who.sort((a, b) => a.since - b.since).map((w) => w.id), mine: c.mine })));
  }
  return out;
}

/** My set after a tap on `emoji`: without it when I had it, with it last when I did not; the same when it is full. */
export function toggled(set: readonly string[], emoji: string): string[] {
  if (set.includes(emoji)) return set.filter((e) => e !== emoji);
  return set.length >= MAX_REACTIONS ? [...set] : [...set, emoji];
}

/** The bar's emoji: QUICK_REACTIONS, then my most recent others, RECENT_REACTIONS_SHOWN of them at most. */
export const reactionBar = (recent: readonly string[]): string[] =>
  [...QUICK_REACTIONS, ...recent.filter((e) => !QUICK_REACTIONS.includes(e)).slice(0, RECENT_REACTIONS_SHOWN)];

/** My recent reactions with `emoji` the newest. */
export const rememberedReaction = (recent: readonly string[], emoji: string): string[] => [emoji, ...recent.filter((e) => e !== emoji)].slice(0, RECENT_REACTIONS_MAX);

/** My recent reactions as read from localStorage (`reactionRecent`): anything but a list of emoji is dropped. */
export function parseRecentReactions(raw: string | null): string[] {
  try {
    const v: unknown = JSON.parse(raw ?? '[]');
    return Array.isArray(v) ? [...new Set(v.filter(isReactionEmoji))].slice(0, RECENT_REACTIONS_MAX) : [];
  } catch {
    return [];
  }
}

/** A room's reactions as read from IndexedDB: anything that is not one friend's reaction to one line is dropped. */
export function parseStoredReactions(raw: unknown): StoredReaction[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((x: unknown): StoredReaction[] => {
    const r = x as Partial<StoredReaction> | null;
    if (!r || typeof r !== 'object' || !isIdentity(r.from) || !isLineRef(r.on) || typeof r.at !== 'number' || typeof r.kept !== 'number') return [];
    if (!Array.isArray(r.emoji) || r.emoji.length > MAX_REACTIONS) return [];
    const emoji = r.emoji.filter((e): e is [string, number] => Array.isArray(e) && e.length === 2 && isReactionEmoji(e[0]) && typeof e[1] === 'number');
    if (emoji.length !== r.emoji.length || new Set(emoji.map(([e]) => e)).size !== emoji.length) return [];
    return [{ from: identityOf(r.from), on: r.on, emoji: emoji.map(([e, since]) => [e, since]), at: r.at, kept: r.kept }];
  });
}
