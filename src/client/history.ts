import { idbDelete, idbGet, idbRead, idbRenew, idbSet, idbSome, local, type ParsedIdbKey } from './storage';
import { lineKey, mergeByAt, textKey, type PrivateThread, type StoredText } from '../core/chatlog';
import { parsePushPlace } from '../core/push';
import { held, localBudget, textsMay } from './budget';
import { IDB } from '../core/storedstate';
import { CHANGES_FROM, FROM_JOIN, withinKeep } from '../core/kept';
import { UNSENT_MAX, type UnsentText } from '../core/unsent';
import type { Identity } from '../core/protocol';
import type { StoredReaction } from '../core/reaction';
import { changedLines, type StoredChange, type UnsentChange } from '../core/change';

/** A delete from the server's history asked up to when the Room gets the ask (`forgettingOf`), not up to a time. */
export const FORGET_NOW = Number.MAX_SAFE_INTEGER;

/**
 * Chat history kept in this browser (ticket 09), one list per room, in the order of the Room's clock. What reached this
 * browser live, and what the server's history (ADR 0009) brought of what it missed. The window's four weeks of it
 * (core/kept.ts, HISTORY_KEEP_MS), as the server's, and no more than this browser's budget for texts and files together
 * allows (client/budget.ts), the oldest of any room going first.
 */
export type { StoredText };
export { lineKey, textKey };
const keyFor = (roomId: string): `history:${string}` => `history:${roomId}`;
/** Before rooms, this browser kept one history under a single key. */
const LEGACY_KEY = 'history';

type HistoryKey = `history:${string}`;
/** Each history's size, as JSON, and its oldest text's time, as last read or written: what the budget counts. */
const sizes = new Map<HistoryKey, { bytes: number; oldest: number }>();
function note(key: HistoryKey, list: readonly StoredText[]): void {
  held.texts -= sizes.get(key)?.bytes ?? 0;
  if (!list.length) { sizes.delete(key); return; }
  const bytes = JSON.stringify(list).length;
  sizes.set(key, { bytes, oldest: list[0]!.at });
  held.texts += bytes;
}

/** Read without what is older than the window (core/kept.ts, HISTORY_KEEP_MS): the next write leaves it out for good. */
const read = async (key: HistoryKey): Promise<StoredText[]> => {
  const now = Date.now();
  const list = (await idbRead(key as ParsedIdbKey)).filter((m) => withinKeep(m.at, now));
  note(key, list);
  return list;
};
const write = async (key: HistoryKey, list: StoredText[]): Promise<void> => {
  await idbSet(key, list);
  note(key, list);
};

/**
 * Texts past what this browser's budget leaves them (client/budget.ts, `textsMay`): the oldest go, whichever history they
 * are in, down to the oldest of the next history each time, until they fit. Files never push them below half the budget;
 * past it, files make room when the next one is kept (client/files.ts).
 */
async function makeRoom(): Promise<void> {
  const budget = await localBudget();
  while (held.texts > textsMay(budget) && sizes.size) {
    const byAge = [...sizes].sort((a, b) => a[1].oldest - b[1].oldest);
    const [key] = byAge[0]!;
    const next = byAge[1]?.[1].oldest ?? Infinity;
    const list = await read(key);
    let over = held.texts - textsMay(budget);
    let drop = 0;
    while (drop < list.length && over > 0 && (drop === 0 || list[drop]!.at <= next)) { over -= JSON.stringify(list[drop]).length; drop++; }
    await write(key, list.slice(drop));
  }
}

export function loadHistory(roomId: string): Promise<StoredText[]> {
  return read(keyFor(roomId));
}

let chain: Promise<void> = Promise.resolve();
/**
 * What this page shows and could not write: lines, by their history's key, and a room's whole list of changes or reactions,
 * by its own. They go with the next write of the same, or as somebody has to know that all is on disk (`saved`).
 */
const unsaved = new Map<HistoryKey, StoredText[]>();
/** Lines of one room that wait to be written, at most: past it the disk takes nothing, and they are let go (`letGo`). */
export const UNSAVED_MAX = 200;
/** Rooms with lines let go of, until this page is reloaded or the history cleared: how far they are synced stays before those. */
const lost = new Set<HistoryKey>();
/** Lets a room's waiting lines go. The next page asks the server for them again: the room is synced up to before the oldest. */
function letGo(key: HistoryKey, lines: readonly StoredText[]): void {
  unsaved.delete(key);
  lost.add(key);
  const roomId = key.slice('history:'.length);
  const before = Math.max(1, lines.reduce((least, l) => Math.min(least, l.at), Infinity) - 1);
  for (const mark of ['historySynced', 'changesSynced'] as const) {
    const all = local.read(mark);
    if ((all[roomId] ?? 0) > before) local.set(mark, JSON.stringify({ ...all, [roomId]: before }));
  }
}
const unkept = new Map<`changes:${string}` | `reactions:${string}`, readonly unknown[]>();
const allSaved = (roomId: string): boolean => !unsaved.has(keyFor(roomId)) && !lost.has(keyFor(roomId)) && !unkept.has(changesKeyFor(roomId)) && !unkept.has(reactionsKeyFor(roomId));
/** Whether all this page has of a room is on disk, once the writes queued before are done and those that failed were tried again. */
export async function saved(roomId: string): Promise<boolean> {
  await chain;
  if (unsaved.has(keyFor(roomId))) void appendTo(keyFor(roomId), []);
  for (const key of [changesKeyFor(roomId), reactionsKeyFor(roomId)] as const) { const list = unkept.get(key); if (list) void keepList(key, list, true); }
  await chain;
  return allSaved(roomId);
}
/** Writes a room's list of changes or reactions, all of it. `again`: one that failed, unless a newer one was written or failed since. */
function keepList(key: `changes:${string}` | `reactions:${string}`, list: readonly unknown[], again = false): Promise<void> {
  chain = chain.then(async () => { if (again && unkept.get(key) !== list) return; await idbSet(key, list); unkept.delete(key); }).catch((e) => { unkept.set(key, list); console.warn(`${key.split(':')[0]} write failed`, e); });
  return chain;
}
/**
 * Appends one line, de-duplicated by key, and by writer and id: a text sent again (another tab of mine took it over, say)
 * comes back with another time. Trims to the cap. Writes are serialised.
 */
export function appendHistory(roomId: string, ...m: StoredText[]): Promise<void> {
  return appendTo(keyFor(roomId), m);
}

/** Several in one read and one write: a sync's batch (ADR 0009). */
function appendTo(key: HistoryKey, more: StoredText[]): Promise<void> {
  chain = chain.then(async () => {
    const items = [...(unsaved.get(key) ?? []), ...more];
    unsaved.set(key, items); // until it is written
    const list = await read(key);
    // By writer and id; by writer and time only a room's texts from before ids (`lineKey`), which no server sends again.
    const keys = (m: StoredText) => (m.id !== undefined ? [`id ${m.from.publicKey}:${m.id}`] : [`at ${textKey(m)}`]);
    const held = new Set(list.flatMap(keys));
    // Each against the history and the batch's earlier ones it keeps, as one by one did.
    const fresh = items.filter((m) => {
      const k = keys(m);
      if (k.some((x) => held.has(x))) return false;
      for (const x of k) held.add(x);
      return true;
    });
    // By the Room's clock, those the server's history brought too.
    if (fresh.length) await write(key, mergeByAt(list, fresh));
    unsaved.delete(key);
    if (fresh.length) await makeRoom();
  }).catch((e) => {
    console.warn('history write failed', e);
    const waiting = unsaved.get(key);
    if (waiting && waiting.length > UNSAVED_MAX) letGo(key, waiting);
  });
  return chain;
}

const reactionsKeyFor = (roomId: string): `reactions:${string}` => `reactions:${roomId}`;
/**
 * A room's reactions (ADR 0015, core/reaction.ts) as this browser keeps them, without what is older than the window, as
 * texts: one per friend and line, so few and small, and out of the budget the texts count against (client/budget.ts).
 */
export async function loadReactions(roomId: string): Promise<StoredReaction[]> {
  const now = Date.now();
  return IDB['reactions:<roomId>'].parse(await idbGet<unknown>(reactionsKeyFor(roomId))).filter((r) => withinKeep(r.kept, now));
}
/** Keeps a room's reactions, all of them, after the history's writes queued before. */
export function keepReactions(roomId: string, list: readonly StoredReaction[]): Promise<void> {
  return keepList(reactionsKeyFor(roomId), list);
}

const changesKeyFor = (roomId: string): `changes:${string}` => `changes:${roomId}`;
/**
 * The newest change of each line of a room (ADR 0016, core/change.ts), without what is older than the window, as
 * reactions. They stay beside the history, which has the lines as the changes left them, for a line that comes after its
 * change: from the server's history, or sent again.
 */
export async function loadChanges(roomId: string): Promise<StoredChange[]> {
  const now = Date.now();
  return IDB['changes:<roomId>'].parse(await idbGet<unknown>(changesKeyFor(roomId))).filter((c) => withinKeep(c.kept, now));
}
/** Keeps a room's changes, all of them, after the history's writes queued before. */
export function keepChanges(roomId: string, list: readonly StoredChange[]): Promise<void> {
  return keepList(changesKeyFor(roomId), list);
}
/** The lines kept of a room as their changes leave them: edited, or gone. */
export function changeHistory(roomId: string, changes: ReadonlyMap<string, StoredChange>): Promise<void> {
  chain = chain.then(async () => {
    const waiting = unsaved.get(keyFor(roomId));
    if (waiting) unsaved.set(keyFor(roomId), [...changedLines(waiting, lineKey, changes)]);
    const list = await read(keyFor(roomId));
    const next = changedLines(list, lineKey, changes);
    if (next !== list) await write(keyFor(roomId), [...next]);
  }).catch((e) => console.warn('history change failed', e));
  return chain;
}
/** Whether a line kept here, of any room, still has this file, once the writes queued before are done. True when it cannot tell. */
export async function fileInHistory(hash: string): Promise<boolean> {
  await chain;
  return idbSome('history:', (v) => IDB['history:<roomId>'].parse(v).some((m) => m.file?.hash === hash)).catch(() => true);
}

/** Deletes a private conversation's place in the list; its texts are its room of two's (client/privates.ts). */
export function forgetPrivate(friend: string): Promise<void> {
  chain = chain.then(async () => {
    await idbSet('privateThreads', (await readThreads()).filter((t) => t.friend.publicKey !== friend));
  }).catch((e) => console.warn('private conversation delete failed', e));
  return chain;
}

/**
 * My private conversations, most recent first (core/chatlog.ts), without those whose last text is older than the window:
 * `read` leaves out all of their texts, so they would open on nothing. A new text lists one again.
 */
const readThreads = async (): Promise<PrivateThread[]> => {
  const now = Date.now();
  return IDB.privateThreads.parse(await idbGet<unknown>('privateThreads')).filter((t) => withinKeep(t.at, now));
};
/** Read after the writes queued before it, so a conversation deleted a moment ago is not listed. */
export function loadPrivateThreads(): Promise<PrivateThread[]> {
  const read_ = chain.then(readThreads);
  chain = read_.then(() => {}, () => {});
  return read_;
}
/** A text came or went in the conversation with `friend`: it goes to the top of the list, with their latest name. */
export function touchPrivateThread(friend: Identity, at: number): Promise<void> {
  chain = chain.then(async () => {
    const list = await readThreads();
    const was = list.find((t) => t.friend.publicKey === friend.publicKey);
    const next = [{ friend, at: Math.max(at, was?.at ?? 0) }, ...list.filter((t) => t !== was)].sort((a, b) => b.at - a.at);
    await idbSet('privateThreads', next);
  }).catch((e) => console.warn('private conversation list write failed', e));
  return chain;
}

/**
 * Empties a room's history in this browser, its reactions too. Its history starts at `at` from now on (`historyFrom`):
 * the server's (ADR 0009) is asked for what came after it only, so what was cleared stays cleared.
 */
export function clearHistory(roomId: string, at = Date.now()): Promise<void> {
  keepHistoryFrom(roomId, at);
  chain = chain.then(async () => { unsaved.delete(keyFor(roomId)); lost.delete(keyFor(roomId)); unkept.delete(reactionsKeyFor(roomId)); await write(keyFor(roomId), []); await idbDelete(reactionsKeyFor(roomId)); await idbDelete(`pushInbox:${roomId}`); }).catch((e) => console.warn('history clear failed', e));
  return chain;
}

/**
 * Up to when this browser had everything of the room (ADR 0009), by the Room's clock: moved on by a sync answered in full
 * and by texts that came live after one, never by a text that came while what it missed was not in yet. A sync asks from
 * there (core/kept.ts, syncSince).
 */
export const historySyncedTo = (roomId: string): number | null => {
  const synced = local.read('historySynced')[roomId];
  if (synced === undefined) return null;
  // An app from before edits and deletes (ADR 0016) moves only its own mark, past changes it was never sent: from where
  // an app that takes them last had them all, or from their first day.
  return Math.min(synced, local.read('changesSynced')[roomId] ?? CHANGES_FROM);
};
export function keepHistorySynced(roomId: string, at: number): void {
  if (lost.has(keyFor(roomId))) return;
  for (const key of ['historySynced', 'changesSynced'] as const) {
    const all = local.read(key);
    if ((all[roomId] ?? 0) < at) local.set(key, JSON.stringify({ ...all, [roomId]: at }));
  }
}

/**
 * Where this browser's history of a room starts, by the Room's clock: when it joined the room by its link, or last cleared
 * it. Nothing older is asked of the server's history. None for a room held before starts were kept (and rooms of two,
 * which both friends read from their first text): everything the server keeps.
 */
export const historyFromAt = (roomId: string): number | null => local.read('historyFrom')[roomId] ?? null;
export function keepHistoryFrom(roomId: string, at: number): void {
  local.set('historyFrom', JSON.stringify({ ...local.read('historyFrom'), [roomId]: at }));
}
/** A room new to this browser: its history starts where the Room's clock is at its first welcome (core/kept.ts, FROM_JOIN). */
export const startHistoryAtJoin = (roomId: string): void => keepHistoryFrom(roomId, FROM_JOIN);

/**
 * Tells the service worker where the app stands in a private conversation (ADR 0017), after the writes queued before: it
 * must not find a text missing that this says is here. So it says how far the app is now, not once it is written, when a
 * later text may be on its way to the disk; and no further than before while something of the room could not be written.
 * `read`: up to when the friend's lines are read.
 */
export function keepPushPlace(roomId: string, read: number): Promise<void> {
  const [synced, from] = [historySyncedTo(roomId) ?? 0, historyFromAt(roomId) ?? 0];
  chain = chain.then(() => idbRenew(`pushPlace:${roomId}`, (raw) => {
    const was = parsePushPlace(raw);
    const place = { synced: allSaved(roomId) ? synced : Math.min(synced, was?.synced ?? 0), from, read };
    return was?.synced === place.synced && was.from === from && was.read === read ? raw : place;
  })).catch((e) => console.warn('push place write failed', e));
  return chain;
}

/**
 * Rooms where what I wrote is to be deleted from the server's history (ADR 0009) and the server has not said all of it
 * is gone, by room id: up to when, by the Room's clock, or FORGET_NOW for up to when the Room gets the ask. Asked again
 * after every welcome until it is (client/room.ts, `forgetMine`).
 */
export const forgettingOf = (roomId: string): number | null => local.read('historyForget')[roomId] ?? null;
export function keepForgetting(roomId: string, before: number): void {
  local.set('historyForget', JSON.stringify({ ...local.read('historyForget'), [roomId]: before }));
}
export function doneForgetting(roomId: string): void {
  const all = local.read('historyForget');
  if (!(roomId in all)) return;
  delete all[roomId];
  if (Object.keys(all).length) local.set('historyForget', JSON.stringify(all));
  else local.remove('historyForget');
}

/** Forgetting a room: its history goes with it, as the question before it says. The link brings the room back, not the lines. */
export function forgetHistory(roomId: string): Promise<void> {
  forgetUnsent(roomId);
  keepUnsentChanges(roomId, []);
  // Rejoined by its link, the room is new to this browser, and starts again from then (`startHistoryAtJoin`).
  // A delete from the server not finished yet goes too: there is no socket left to ask on.
  for (const key of ['historyFrom', 'historySynced', 'changesSynced', 'historyForget'] as const) {
    const all = local.read(key);
    if (!(roomId in all)) continue;
    delete all[roomId];
    if (Object.keys(all).length) local.set(key, JSON.stringify(all));
    else local.remove(key);
  }
  chain = chain.then(async () => { unsaved.delete(keyFor(roomId)); lost.delete(keyFor(roomId)); unkept.delete(reactionsKeyFor(roomId)); unkept.delete(changesKeyFor(roomId)); await idbDelete(keyFor(roomId)); note(keyFor(roomId), []); await idbDelete(reactionsKeyFor(roomId)); await idbDelete(changesKeyFor(roomId)); await idbDelete(`pushInbox:${roomId}`); await idbDelete(`pushPlace:${roomId}`); }).catch((e) => console.warn('history delete failed', e));
  return chain;
}

/**
 * My own texts in a room that the Room has not brought back yet (core/unsent.ts), as a reload finds them. localStorage,
 * not IndexedDB: written as the text goes out, it must be there before a reload right after, with no write in flight.
 */
export const loadUnsent = (roomId: string): UnsentText[] => (local.read('unsent')[roomId] ?? []).slice(-UNSENT_MAX);

/** Keeps a room's texts not back from the Room yet; every room's entry is read afresh, so only this one changes. */
export function keepUnsent(roomId: string, texts: UnsentText[]): void {
  const all = local.read('unsent');
  if (texts.length) all[roomId] = texts.slice(-UNSENT_MAX);
  else delete all[roomId];
  if (Object.keys(all).length) local.set('unsent', JSON.stringify(all));
  else local.remove('unsent');
}

export const forgetUnsent = (roomId: string): void => keepUnsent(roomId, []);

/** My changes of lines (ADR 0016) the server has not said it made, as a reload finds them: written as they are made, as texts are. */
export const loadUnsentChanges = (roomId: string): UnsentChange[] => local.read('unsentChanges')[roomId] ?? [];
export function keepUnsentChanges(roomId: string, changes: readonly UnsentChange[]): void {
  const all = local.read('unsentChanges');
  if (changes.length) all[roomId] = [...changes];
  else if (roomId in all) delete all[roomId];
  else return;
  if (Object.keys(all).length) local.set('unsentChanges', JSON.stringify(all));
  else local.remove('unsentChanges');
}

/** One-time: the history from before rooms belongs to the room the old single secret became. */
export function adoptLegacyHistory(roomId: string): Promise<void> {
  chain = chain.then(async () => {
    const legacy = await idbRead(LEGACY_KEY);
    if (legacy.length > 0 && (await idbGet(keyFor(roomId))) === undefined) await idbSet(keyFor(roomId), legacy);
    await idbDelete(LEGACY_KEY);
  }).catch((e) => console.warn('history migration failed', e));
  return chain;
}
