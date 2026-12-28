// What the server keeps of the rooms' chat (ADR 0009): every text and file announcement as the Room broadcast it, sealed,
// in one window for all rooms together, the oldest dropped first once it holds HISTORY_BUDGET_BYTES or is older than
// HISTORY_KEEP_MS. A browser asks for what it missed after every welcome (`sync`), so a friend who was away still gets it.
import { SIDE_SHARES, formatShare } from './relayusage';
import type { KeptChange, KeptEntry, KeptPass } from './protocol';

/**
 * The window: 80 % of the 5 GB of Durable Object storage the Workers Free plan gives the whole account
 * (developers.cloudflare.com/durable-objects/platform/pricing, 2026-11-03). The rest is for the rooms themselves and for
 * the previews' copies, which count against the same 5 GB. Free fails a write past it rather than billing.
 */
export const HISTORY_BUDGET_BYTES = 4_000_000_000;
/**
 * And for no longer than this (owner, 2026-11-07): four weeks, on the server and in every browser alike, whichever of the
 * two ends comes first. The server gives nothing older (`since`, `piece`) and drops it once a day (`PRUNE_AT_MS`); a
 * browser drops its texts and files older than this too (client/history.ts, client/files.ts).
 */
export const HISTORY_KEEP_MS = 28 * 24 * 3600_000;
/** When the server drops what is older than HISTORY_KEEP_MS: at 23:45 UTC, with what is left of the day's writes. */
export const PRUNE_AT_MS = (23 * 60 + 45) * 60_000;
/** The next prune after `now`: today's at PRUNE_AT_MS, or tomorrow's once that is past. */
export function nextPrune(now: number): number {
  const today = now - (now % (24 * 3600_000)) + PRUNE_AT_MS;
  return today > now ? today : today + 24 * 3600_000;
}
/** Whether something at `at` (the Room's clock) is still inside the window at `now`. */
export const withinKeep = (at: number, now: number): boolean => at > now - HISTORY_KEEP_MS;

/**
 * What one kept entry is counted as: its JSON, plus what its row and its two indexes cost on top (room, writer and id
 * twice over, and SQLite's own per-row overhead). Measured in workerd against `databaseSize`
 * (test/kept.test.ts), so that a full window stays inside the budget on disk too.
 */
export const ROW_OVERHEAD_BYTES = 512;
export const entryBytes = (json: string): number => new TextEncoder().encode(json).length + ROW_OVERHEAD_BYTES;

/**
 * The free plan's rows and requests are the account's, 100,000 rows written, 5 million read and 100,000 requests a day,
 * and each side, the live site and the previews, may use its share of them (SIDE_SHARES, core/relayusage.ts): the
 * figures below are of the whole account, scaled to that share (`historyShares`). The Rooms need theirs: a room's verifier is read on every
 * challenge, every socket is a request. So the history takes a share of each and no more, whoever asks: past it, until
 * 00:00 UTC, texts go out live but are not kept, a sync is answered `unavailable`, and a file's pieces are neither kept
 * nor given. Writes are counted as SQLite counts them, what a keep drops from the tail of the window included (one
 * piece of a file kept into a window full of texts drops hundreds of them at once), and the totals a keep, a piece
 * given or every SYNCS_PER_WRITE syncs write. A kept text is about four rows (its row, two indexes, the totals), seven
 * once the window is full. A sync is one request to the Store, asked on every welcome: a browser opens a socket per
 * room and one per friend (ADR 0011), and the browser suite against a preview a few thousand a run. What is left for
 * the Rooms, of the whole account's figures: 11,000 rows written (the syncs' own writes, below, go past the share), a
 * million read, and 60,000 requests less what keeps take; of a side's, its share of each.
 */
export const historyShares = (share: number): Omit<HistoryToday, 'day'> =>
  ({ syncs: Math.round(40_000 * share), written: Math.round(85_000 * share), read: Math.round(4_000_000 * share) });
/** The live site's (worker/store.ts takes its side's): what the names below stand for. */
export const HISTORY_SHARES = historyShares(SIDE_SHARES.live);
export const WRITES_PER_DAY = HISTORY_SHARES.written;
export const SYNCS_PER_DAY = HISTORY_SHARES.syncs;
export const SYNC_ROWS_PER_DAY = HISTORY_SHARES.read;
/**
 * Syncs, and the rows they and fetches that found nothing read, are counted in memory and written with the totals every
 * this many syncs, or sooner with a keep: a row written per sync would be as many rows as syncs. These writes go on
 * past WRITES_PER_DAY, SYNCS_PER_DAY / SYNCS_PER_WRITE a day at most, or the syncs share would hold only until the next
 * eviction. What an eviction forgets is a few syncs of an idle object's, never of a busy one's, which stays awake.
 */
export const SYNCS_PER_WRITE = 10;

/**
 * Files the server keeps too (ADR 0009), encrypted in the browser: those up to this size, what a friend's app pulls by
 * itself (core/attachment.ts, PIECED_FROM). A larger one goes from friend to friend only: one 700 MB video would push
 * weeks of every room's texts out of the window.
 */
export const KEPT_FILE_MAX = 16 * 1024 * 1024;
/** Whether the server keeps a file of this kind: one of KEPT_FILE_MAX at most, not one that goes in large pieces. */
export const keptKind = (file: { size: number; piece?: number }): boolean => !file.piece && file.size <= KEPT_FILE_MAX;
/**
 * A kept file goes up and comes back in pieces of this many bytes, each its own entry in the window and its own frame:
 * as friends send each other files (core/attachment.ts, PIECE_BYTES), and well under the 2 MB a row of a Durable
 * Object's SQLite holds; a Durable Object takes frames up to 32 MiB (developers.cloudflare.com/durable-objects/platform/
 * limits, 2026-11-07). Larger pieces than the 256 KB before are fewer requests to the Store, rows and frames a file.
 */
export const KEPT_PIECE_BYTES = 1024 * 1024;
/** How many pieces a kept file has at most. */
export const KEPT_PIECES_MAX = Math.ceil(KEPT_FILE_MAX / KEPT_PIECE_BYTES);
/** How many pieces a file of `size` bytes goes in; an empty file is one empty piece. */
export const keptPiecesOf = (size: number): number => Math.max(1, Math.ceil(size / KEPT_PIECE_BYTES));
/** A piece as the window counts it: its sealed bytes, and its row as a text's. */
export const pieceBytes = (sealed: number): number => sealed + ROW_OVERHEAD_BYTES;
/** A piece's id among a room's entries: its file's hash and its place. */
export const pieceId = (hash: string, n: number): string => `${hash}:${n}`;

/**
 * The most one `sync` brings, oldest first: this many entries, or this many UTF-16 units of their JSON, whichever comes
 * first. More than that is said (`more`), and the browser asks on from there once it may (SYNC_COOLDOWN_MS): a browser
 * keeps all of the window, not the newest few, so a long absence comes in pages, with no gap between them.
 */
export const SYNC_MAX = 5000;
export const SYNC_BYTES_MAX = 4 * 1024 * 1024;
/** One `history` frame carries entries up to about this many UTF-16 units of JSON, at least one entry. */
export const SYNC_FRAME_BYTES = 256 * 1024;
/**
 * A browser asks for what came after the newest text it has, less this: the Room's clock is one object's, but the object
 * may move to another machine between two texts. What it has already is shown once anyway (by writer and id).
 */
export const SYNC_OVERLAP_MS = 5 * 60_000;
/** A socket asks once per this at most: a sync reads up to SYNC_MAX rows, which the free plan counts. */
export const SYNC_COOLDOWN_MS = 10_000;

/**
 * Where a room joined in this browser starts its history until its first welcome: past everything, so nothing is asked
 * before it, and the welcome's `at`, the Room's clock, becomes the start (client/history.ts, `historyFrom`).
 */
export const FROM_JOIN = Number.MAX_SAFE_INTEGER;

/**
 * Where a browser asks from: after the point it last had everything up to (less the overlap), or after where its history
 * of the room starts (joined or last cleared), whichever is later; from the start when it has neither, a room this
 * browser held before starts were kept. The point is the room's `historySynced` (client/history.ts), or for a room
 * synced before it was kept, the newest text it holds.
 */
export function syncSince(syncedTo: number | null, from: number | null): number {
  return Math.max(0, syncedTo === null ? 0 : syncedTo - SYNC_OVERLAP_MS, from ?? 0);
}

/**
 * From when edits and deletes (ADR 0016) can be in the server's history: the day they shipped. The app from before them,
 * in a tab still open that day, syncs past them and moves `historySynced` on, so a browser that has not synced a room
 * with an app that takes them asks from here once (client/history.ts, `historySyncedTo`), or a line deleted meanwhile
 * would stay with that friend. Four weeks after that day nothing asks from before the window, and it can go.
 */
export const CHANGES_FROM = Date.UTC(2026, 11, 25);

type HistoryFrame = { t: 'history'; entries: Array<KeptEntry | KeptChange>; last?: true; upTo?: number; more?: true; unavailable?: true; passes?: KeptPass[] };
/**
 * Entries in frames of about SYNC_FRAME_BYTES each, in order; one empty frame for none, so the answer always comes. The
 * last says up to when (`upTo`, the Room's clock), or that the server could not say (null entries); with `more`, that
 * there is more after it, `upTo` then being the time of the last entry. `passes`: everyone's last pass (ADR 0017).
 */
export function historyFrames(entries: ReadonlyArray<KeptEntry | KeptChange> | null, upTo: number, more = false, passes?: KeptPass[]): HistoryFrame[] {
  if (entries === null) return [{ t: 'history', entries: [], last: true, unavailable: true }];
  const frames: HistoryFrame[] = [];
  let page: Array<KeptEntry | KeptChange> = [];
  let size = 0;
  for (const e of entries) {
    const n = JSON.stringify(e).length;
    if (page.length > 0 && size + n > SYNC_FRAME_BYTES) { frames.push({ t: 'history', entries: page }); page = []; size = 0; }
    page.push(e);
    size += n;
  }
  frames.push({ t: 'history', entries: page, last: true, upTo, ...(more ? { more: true as const } : {}), ...(passes ? { passes } : {}) });
  return frames;
}

/** What the Worker's `/history-usage` answers, for the About dialog: the window's fill, and the oldest entry it still has. */
/** What today (UTC) used of the history's daily shares, as the Store counts them, and the shares. */
export type HistoryToday = { day: string; syncs: number; written: number; read: number };

export type HistoryUsage = { bytes: number; budget: number; entries: number; oldest: number | null; asOf: number; today?: HistoryToday; shares?: Omit<HistoryToday, 'day'> };

const num = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0;

/** `today` and `shares` only when the Worker sent both, whole: a Worker from before them sends neither. */
export function parseHistoryUsage(json: unknown): HistoryUsage | null {
  const u = json as Partial<HistoryUsage> | null;
  if (!u || !num(u.bytes) || !num(u.budget) || u.budget === 0 || !num(u.entries) || !num(u.asOf) || !(u.oldest === null || num(u.oldest))) return null;
  const usage: HistoryUsage = { bytes: u.bytes, budget: u.budget, entries: u.entries, oldest: u.oldest, asOf: u.asOf };
  const t = u.today as Partial<HistoryToday> | undefined;
  const s = u.shares as Partial<HistoryToday> | undefined;
  if (t && s && typeof t.day === 'string' && num(t.syncs) && num(t.written) && num(t.read) && num(s.syncs) && num(s.written) && num(s.read) && s.syncs > 0 && s.written > 0 && s.read > 0) {
    usage.today = { day: t.day, syncs: t.syncs, written: t.written, read: t.read };
    usage.shares = { syncs: s.syncs, written: s.written, read: s.read };
  }
  return usage;
}

/** "1.2 MB of 4 GB (<0.1%)", as the relay's line. */
export const formatHistoryUsage = (u: HistoryUsage): string => formatShare(u.bytes, u.budget);
