// The still a friend sees on the card of a share they do not watch: one small picture of the screen, which the sharer's
// browser sends the friends in the call now and then as a call event (core/callevents.ts), sealed for the room. Nothing of
// the share itself flows to a friend who did not ask for it (spec §6.2).
import { MAX_PREVIEW_LENGTH, isPreview } from './attachment';

export const STILL_EVENT = 'share.still';
/** Its longest side, in pixels. */
export const STILL_SIDE = 480;
/** What goes out: the picture as a data URL, and how large the screen is. */
export type SentStill = { pic: string; w: number; h: number };
/** What a card shows: the picture, and the screen's width by its height. */
export type Still = { pic: string; ratio: number };

const side = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) > 0 && (v as number) <= 32_768;

/** A friend's still, if it is one: a picture of the kinds and the length a file's preview has. */
export function parseStill(data: unknown): Still | null {
  if (typeof data !== 'object' || data === null) return null;
  const { pic, w, h } = data as Record<string, unknown>;
  return typeof pic === 'string' && pic.length <= MAX_PREVIEW_LENGTH && isPreview(pic) && side(w) && side(h) ? { pic, ratio: w / h } : null;
}

type Someone = { publicKey: string; role: string; joinSeq?: number | null; viewers?: string[] };

/**
 * Who in the call sees my share as a card and not live, each with the join it is about: theirs, and mine, as a friend new
 * to the call, one who stopped watching and everyone after my own socket came back have no still of mine, or an old one.
 */
export function onlookers(people: readonly Someone[], me: string): string[] {
  const mine = people.find((p) => p.publicKey === me);
  if (mine?.role !== 'participant') return [];
  return people.filter((p) => p !== mine && p.role === 'participant' && !mine.viewers?.includes(p.publicKey)).map((p) => `${p.publicKey} ${p.joinSeq} ${mine.joinSeq}`);
}
