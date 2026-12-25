// Edits and deletes of my own lines (ADR 0016). A change travels sealed like a text (core/sealed.ts, `sealChange`) and
// names its line by the text's id alone: the writer is whoever signed it, so a change can only ever be of its writer's
// own line. Of the changes of one line the newest is all there is to know, and a delete is the last: nothing that comes
// after it, or late, brings the line back. Runtime-neutral: plain data and parsers.
import { MAX_CHANGE_BODY_BYTES, MAX_TEXT_LENGTH, isTextId, type TextId } from './protocol';
import { isLineRef } from './reaction';

/**
 * A change as its writer seals it: the line's id (`on`), what it says now, or null once deleted, and when the writer
 * changed it, by their own clock: of two edits of one line the later wins. Signed with the rest, so the server can
 * neither write one nor pass an older one off as newer.
 */
export type Change = { on: TextId; text: string | null; at: number };

/** Whether a text is one a line may say: the composer sends no other, nor does an edit. */
const isLineText = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0 && v.length <= MAX_TEXT_LENGTH;
const isWhen = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 0;

/** What is sealed: the change as JSON. */
export const changeText = (c: Change): string => JSON.stringify({ on: c.on, text: c.text, at: c.at });

/** A change as opened, if it is one the app would send: null for anything else, never thrown. */
export function parseChange(text: string): Change | null {
  if (new TextEncoder().encode(text).length > MAX_CHANGE_BODY_BYTES) return null;
  try {
    const c = JSON.parse(text) as Partial<Change> | null;
    if (!c || typeof c !== 'object' || !isTextId(c.on) || !(c.text === null || isLineText(c.text)) || !isWhen(c.at)) return null;
    return { on: c.on, text: c.text, at: c.at };
  } catch {
    return null;
  }
}

/**
 * The newest change of one line as this browser keeps it (IndexedDB `changes:<roomId>`): the line as client/history.ts
 * `lineKey` names it (`<writer's key>:<id>`), what it says now (null: deleted), when it was changed (the writer's clock),
 * and when the Room took the change (its clock), by which it goes from the window as texts do (core/kept.ts,
 * HISTORY_KEEP_MS): after its line, which is older.
 */
export type StoredChange = { on: string; text: string | null; at: number; kept: number };

/** What this browser keeps of a line once `next` came, `held` what it kept before; null when `next` changes nothing. */
export function mergeChange(held: StoredChange | undefined, next: StoredChange): StoredChange | null {
  if (!held) return next;
  if (held.text === null) return null;
  if (next.text === null || next.at > held.at) return next;
  // Two edits in one moment: by what they say, so every browser picks the same.
  return next.at === held.at && next.text > held.text ? next : null;
}

/** A line as a change leaves it: the same one when nothing changed it, null once deleted. Only a text can be edited. */
export function changedLine<T extends { text: string; file?: unknown }>(line: T, change: StoredChange | undefined): T | null {
  if (!change) return line;
  if (change.text === null) return null;
  return line.file !== undefined || line.text === change.text ? line : { ...line, text: change.text };
}

/** A list of lines as their changes leave them; the same list when no change is of any of them. */
export function changedLines<T extends { text: string; file?: unknown }>(lines: readonly T[], keyOf: (line: T) => string, changes: ReadonlyMap<string, StoredChange>): readonly T[] {
  let changed = false;
  const out = lines.flatMap((l) => {
    const now = changedLine(l, changes.get(keyOf(l)));
    if (now !== l) changed = true;
    return now ? [now] : [];
  });
  return changed ? out : lines;
}

/** A room's changes as read from IndexedDB: anything that is not one change of one line is dropped. */
export function parseStoredChanges(raw: unknown): StoredChange[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((x: unknown): StoredChange[] => {
    const c = x as Partial<StoredChange> | null;
    if (!c || typeof c !== 'object' || !isLineRef(c.on) || !(c.text === null || isLineText(c.text)) || !isWhen(c.at) || typeof c.kept !== 'number') return [];
    return [{ on: c.on, text: c.text, at: c.at, kept: c.kept }];
  });
}

/**
 * A change of mine the server has not said it keeps (localStorage `unsentChanges`), one per line, the newest: sent again
 * on every socket until it does. `hash`: the deleted file's, whose pieces the server is to drop with it.
 */
export type UnsentChange = Change & { id: TextId; hash?: string };

/** By room id; anything that is not a change of mine is dropped. */
export function parseUnsentChanges(raw: string | null): Record<string, UnsentChange[]> {
  if (!raw) return {};
  let v: unknown;
  try { v = JSON.parse(raw); } catch { return {}; }
  if (!v || typeof v !== 'object' || Array.isArray(v)) return {};
  const out: Record<string, UnsentChange[]> = {};
  for (const [room, list] of Object.entries(v as Record<string, unknown>)) {
    if (!Array.isArray(list)) continue;
    const changes = list.flatMap((x: unknown): UnsentChange[] => {
      const c = x as Partial<UnsentChange> | null;
      if (!c || typeof c !== 'object' || !isTextId(c.id) || !isTextId(c.on) || !(c.text === null || isLineText(c.text)) || !isWhen(c.at)) return [];
      return [{ id: c.id, on: c.on, text: c.text, at: c.at, ...(typeof c.hash === 'string' ? { hash: c.hash } : {}) }];
    });
    if (changes.length) out[room] = changes;
  }
  return out;
}

/** How long after the server did not take changes of mine they go again, by how often it has not: at last once an hour. */
export const changeRetryMs = (tries: number): number => [5_000, 60_000, 10 * 60_000][tries] ?? 3600_000;
