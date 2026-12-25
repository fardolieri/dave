import { env, exports } from 'cloudflare:workers';
import { runInDurableObject } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { HISTORY_BUDGET_BYTES, KEPT_FILE_MAX, ROW_OVERHEAD_BYTES, keptKind, WRITES_PER_DAY, SYNCS_PER_DAY, SYNCS_PER_WRITE, SYNC_FRAME_BYTES, SYNC_ROWS_PER_DAY, SYNC_OVERLAP_MS, FROM_JOIN, HISTORY_KEEP_MS, PRUNE_AT_MS, nextPrune, entryBytes, formatHistoryUsage, historyFrames, parseHistoryUsage, syncSince } from '../src/core/kept';
import { insertByAt, mergeByAt } from '../src/core/chatlog';
import { exportPublicKey, generateIdentityKeyPair, toBase64Url } from '../src/core/identity';
import { onMessage, type LineChange, type SocketState } from '../src/core/room';
import type { KeptChange, KeptEntry, ServerMessage } from '../src/core/protocol';
import { newBucket } from '../src/core/ratelimit';
import type { Store } from '../src/worker/store';
import { forgetHistoryUsage } from '../src/worker/historyusage';
import { authFrame, nameOf, openRoomSocket, type Challenge } from './harness';
import { roomIdOf } from '../src/core/rooms';

// The server's history (ADR 0009): one Store keeps every room's sealed texts and file announcements in one window, and a
// browser asks after every welcome for what it missed.

/** An hour ago: inside the window (HISTORY_KEEP_MS), whenever the tests run. */
const T0 = Date.now() - 3600_000;
const entry = (n: number, over: Partial<KeptEntry> = {}): KeptEntry => ({
  t: 'sealed', from: { publicKey: `pk${n % 3}`, fingerprint: 'abc234', profile: 'cHJvZmlsZQ' }, sealed: 'c2VhbGVk'.repeat(40), at: T0 + n, id: `id${n}`, ...over,
});
/** What a sync of the Store brings, its entries' ids; null when it cannot say. */
const ids = (got: { entries: Array<KeptEntry | KeptChange> } | null) => got && got.entries.map((e) => e.id);
/** A Store of its own per test: the window is the object's, and tests must not see each other's entries. */
const store = (name: string) => env.STORE.get(env.STORE.idFromName(name));

describe('the Store', () => {
  it('keeps entries per room, once per writer and id, and gives those after a time, oldest first, an answer\'s worth at a time', async () => {
    await runInDurableObject(store('keeps'), (s: Store) => {
      for (let n = 1; n <= 6; n++) s.keep('roomA', entry(n));
      s.keep('roomB', entry(7));
      // The writer's app sent text 2 again after a lost socket: the Room broadcast it again, with a later time.
      s.keep('roomA', entry(2, { at: T0 + 100 }));
      expect(ids(s.since('roomA', 0))).toEqual(['id1', 'id2', 'id3', 'id4', 'id5', 'id6']);
      expect(ids(s.since('roomA', T0 + 3)), 'after a time only').toEqual(['id4', 'id5', 'id6']);
      expect(s.since('roomA', 0, undefined, 2), 'the oldest of them, and that there are more').toEqual({ entries: [entry(1), entry(2)], more: true });
      expect(s.since('roomA', 0, undefined, 100, 2 * JSON.stringify(entry(1)).length + 1), 'as many as fit in the bytes').toEqual({ entries: [entry(1), entry(2)], more: true });
      expect(s.since('roomA', T0 + 4, undefined, 2), 'the rest').toEqual({ entries: [entry(5), entry(6)], more: false });
      expect(s.since('roomB', 0)).toEqual({ entries: [entry(7)], more: false });
      expect(s.since('roomC', 0)).toEqual({ entries: [], more: false });
      expect(s.usage(5)).toMatchObject({ bytes: 7 * entryBytes(JSON.stringify(entry(1))), budget: HISTORY_BUDGET_BYTES, entries: 7, oldest: entry(1).at, asOf: 5 });
    });
  });

  it('keeps the pieces of a file in the same window as the texts, gives them back one by one, and never in a sync', async () => {
    await runInDurableObject(store('pieces'), (s: Store) => {
      const piece = (fill: number, size = 1000) => new Uint8Array(size).fill(fill);
      expect(s.keepPiece('roomA', 'pkA', 'tagA:0', piece(1), T0 + 1)).toBe(true);
      s.keep('roomA', entry(1));
      expect(s.keepPiece('roomA', 'pkA', 'tagA:1', piece(2), T0 + 2)).toBe(true);
      expect(s.keepPiece('roomA', 'pkA', 'tagA:1', piece(9), T0 + 3), 'sent again after a lost socket: kept once, the later').toBe(true);
      expect(s.piece('roomA', 'tagA:1')).toEqual(piece(9));
      expect(s.piece('roomA', 'tagA:2'), 'not kept').toBeNull();
      expect(s.piece('roomB', 'tagA:0'), "another room's").toBeNull();
      expect(ids(s.since('roomA', 0)), 'a sync brings texts and announcements only').toEqual(['id1']);
      expect(s.usage().entries).toBe(3);
      expect(s.usage().bytes).toBe(2 * (1000 + ROW_OVERHEAD_BYTES) + entryBytes(JSON.stringify(entry(1))));
    });
  });

  it('keeps a reaction in the same window as the texts and syncs it, marked so that a Store from before reactions would not (ADR 0015)', async () => {
    await runInDurableObject(store('reactions'), (s: Store, state) => {
      s.keep('roomA', entry(1));
      s.keep('roomA', entry(2, { t: 'react' }));
      expect(ids(s.since('roomA', 0))).toEqual(['id1', 'id2']);
      // A Store from before reactions asks for `piece = 0`: rolled back to it, the site gives an app from before them no
      // reaction to fail to open as a text, and to report as tampering.
      expect(state.storage.sql.exec<{ id: string }>('SELECT id FROM entries WHERE piece = 0').toArray().map((r) => r.id)).toEqual(['id1']);
      expect(s.usage().entries).toBe(2);
      expect(s.forget('roomA', entry(2).from.publicKey, T0 + 10), 'my reactions go with my texts').toBe(true);
      expect(ids(s.since('roomA', 0))).toEqual(['id1']);
    });
  });

  /** A change of line `on` of the writer of entry 1, as the Room hands it over. */
  const changed = (on: string, id: string, at: number, over: Partial<LineChange> = {}): LineChange => {
    const { publicKey, fingerprint } = entry(1).from;
    return { writer: publicKey, on, entry: { t: 'change', from: { publicKey, fingerprint }, sealed: 'Y2hhbmdl', at: T0 + at, id }, ...over };
  };

  it('an edit takes the place of what the text said, and is kept beside it for whoever has it already (ADR 0016)', async () => {
    await runInDurableObject(store('edit'), (s: Store) => {
      s.keep('roomA', entry(1));
      s.keep('roomA', entry(2));
      const first = changed('id1', 'c1', 10, { text: 'Zmlyc3Q' });
      expect(s.change('roomA', first)).toBe(true);
      expect(s.since('roomA', 0)!.entries, 'the text where it was, saying what it says now').toEqual([entry(1, { sealed: 'Zmlyc3Q' }), entry(2), first.entry]);
      const second = changed('id1', 'c2', 20, { text: 'c2Vjb25k' });
      expect(s.change('roomA', second)).toBe(true);
      const kept = [entry(1, { sealed: 'c2Vjb25k' }), entry(2), second.entry];
      expect(s.since('roomA', 0)!.entries, 'the newest edit alone').toEqual(kept);
      const written = s.usage().today!.written;
      expect(s.change('roomA', { ...second, entry: { ...second.entry, at: T0 + 30 } }), 'sent again, its answer lost').toBe(true);
      expect(s.usage().today!.written, 'made already: nothing written').toBe(written);
      expect(s.since('roomA', 0)!.entries).toEqual(kept);
      expect(s.usage()).toMatchObject({ entries: 3, bytes: kept.reduce((n, e) => n + entryBytes(JSON.stringify(e)), 0) });
      // The text not kept (its keep failed, the window went past it): friends who have it learn of the edit all the same.
      expect(s.change('roomA', changed('id9', 'c9', 40, { text: 'bmluZQ' }))).toBe(true);
      expect(ids(s.since('roomA', T0 + 30))).toEqual(['c9']);
      // A text of the same id by someone else, or in another room, is another text.
      s.keep('roomB', entry(1));
      s.keep('roomA', entry(5, { id: 'id1' }));
      s.change('roomA', changed('id1', 'c3', 50, { text: 'dGhpcmQ' }));
      expect(s.since('roomB', 0)!.entries).toEqual([entry(1)]);
      expect(s.since('roomA', 0)!.entries).toContainEqual(entry(5, { id: 'id1' }));
    });
  });

  it('a delete drops the line, its edit and the pieces of its file, and nothing brings the line back (ADR 0016)', async () => {
    await runInDurableObject(store('delete'), (s: Store) => {
      const me = entry(1).from.publicKey;
      const tag = 'h'.repeat(43);
      s.keep('roomA', entry(1));
      s.change('roomA', changed('id1', 'c1', 10, { text: 'Zmlyc3Q' }));
      s.keep('roomA', entry(4, { t: 'file' }));
      s.keepPiece('roomA', me, `${tag}:0`, new Uint8Array(100), T0 + 5);
      s.keepPiece('roomA', me, `${tag}:1`, new Uint8Array(100), T0 + 6);
      s.keepPiece('roomA', 'pkOther', `${tag}:0`, new Uint8Array(100), T0 + 7);
      s.keep('roomA', entry(2));
      const gone = changed('id1', 'c2', 20);
      expect(s.change('roomA', gone)).toBe(true);
      expect(s.since('roomA', 0)!.entries, 'what is left of it says that it is gone, and nothing else').toEqual([entry(2), entry(4, { t: 'file' }), gone.entry]);
      const fileGone = changed('id4', 'c3', 30, { tag });
      expect(s.change('roomA', fileGone)).toBe(true);
      expect(ids(s.since('roomA', 0))).toEqual(['id2', 'c2', 'c3']);
      expect(s.piece('roomA', `${tag}:1`)).toBeNull();
      expect(s.piece('roomA', `${tag}:0`), "a friend's own copy is theirs").not.toBeNull();
      const { entries, bytes } = s.usage();
      expect({ entries, bytes }).toEqual({ entries: 4, bytes: [entry(2), gone.entry, fileGone.entry].reduce((n, e) => n + entryBytes(JSON.stringify(e)), 100 + ROW_OVERHEAD_BYTES) });
      // Sent again by an app that never saw it come back; edited by one that did not know; deleted again.
      s.keep('roomA', entry(1, { at: T0 + 40 }));
      expect(s.change('roomA', changed('id1', 'c4', 50, { text: 'bGF0ZQ' }))).toBe(true);
      expect(s.change('roomA', changed('id1', 'c5', 60))).toBe(true);
      expect(ids(s.since('roomA', 0))).toEqual(['id2', 'c2', 'c3']);
      // What I wrote is forgotten; that I deleted a line is not, or a friend who is away would keep it.
      expect(s.change('roomA', changed('id7', 'c7', 70, { text: 'c2V2ZW4' }))).toBe(true);
      expect(s.forget('roomA', me, T0 + 100)).toBe(true);
      expect(ids(s.since('roomA', 0))).toEqual(['id2', 'c2', 'c3']);
    });
  });

  it('says a change is not made once the day\'s writes are used up, and makes it the next day; changes go from the window as texts do', async () => {
    await runInDurableObject(store('change-share'), (s: Store, state) => {
      const now = Date.now();
      const old = now - HISTORY_KEEP_MS + 60_000;
      s.keep('roomA', entry(1, { at: old }), HISTORY_BUDGET_BYTES, now);
      s.keep('roomA', entry(4, { at: old + 1 }), HISTORY_BUDGET_BYTES, now);
      const at = (c: LineChange, t: number): LineChange => ({ ...c, entry: { ...c.entry, at: t } });
      expect(s.change('roomA', at(changed('id1', 'c1', 0), now), HISTORY_BUDGET_BYTES, now)).toBe(true);
      state.storage.sql.exec('UPDATE totals SET kept = ?', WRITES_PER_DAY);
      const edit = at(changed('id4', 'c4', 0, { text: 'bmV3' }), now + 1);
      expect(s.change('roomA', edit, HISTORY_BUDGET_BYTES, now)).toBe(false);
      expect(s.change('roomA', at(changed('id1', 'c2', 0), now + 1), HISTORY_BUDGET_BYTES, now), 'deleted already').toBe(true);
      expect(s.since('roomA', 0, now)!.entries, 'nothing of it half made').toEqual([entry(4, { at: old + 1 }), at(changed('id1', 'c1', 0), now).entry]);
      const tomorrow = now + 24 * 3600_000;
      expect(s.change('roomA', edit, HISTORY_BUDGET_BYTES, tomorrow)).toBe(true);
      // The line goes four weeks from when it was written, however often it was changed; what says so stays longer.
      expect(s.prune(tomorrow), 'the text alone, the rows behind it in the order of their time').toBe(1);
      expect(ids(s.since('roomA', 0, tomorrow))).toEqual(['c1', 'c4']);
      expect(s.prune(now + HISTORY_KEEP_MS + 2)).toBe(2);
      expect(s.usage(tomorrow).entries).toBe(0);
    });
  });

  it('a change kept into a full window drops the oldest, as a text does', async () => {
    await runInDurableObject(store('change-full'), (s: Store) => {
      const size = entryBytes(JSON.stringify(entry(1)));
      for (let n = 1; n <= 4; n++) s.keep('roomA', entry(n));
      expect(s.change('roomA', changed('id4', 'c1', 10, { text: entry(4).sealed }), 4 * size)).toBe(true);
      expect(ids(s.since('roomA', 0))).toEqual(['id2', 'id3', 'id4', 'c1']);
    });
  });

  // Nov 2026, review of #126: a file sent again in the same room has the same piece ids (its tag is the file's), and the
  // pieces kept the first send's time: four weeks after that they went, the second send's announcement still kept.
  it('a file I send again in the same room keeps its pieces four weeks from the second send', async () => {
    await runInDurableObject(store('again'), (s: Store) => {
      const day = 24 * 3600_000;
      expect(s.keepPiece('roomA', 'pkA', 'tagA:0', new Uint8Array(10).fill(1), T0, undefined, T0)).toBe(true);
      expect(s.keepPiece('roomA', 'pkA', 'tagA:0', new Uint8Array(10).fill(2), T0 + 27 * day, undefined, T0 + 27 * day)).toBe(true);
      s.prune(T0 + 30 * day);
      expect(s.piece('roomA', 'tagA:0', T0 + 30 * day), 'kept from the second send').toEqual(new Uint8Array(10).fill(2));
      expect(s.usage().entries, 'one copy').toBe(1);
      expect(s.usage().bytes).toBe(10 + ROW_OVERHEAD_BYTES);
    });
  });

  it('keeps the same file sent by two friends as two copies, and gives either', async () => {
    await runInDurableObject(store('copies'), (s: Store) => {
      expect(s.keepPiece('roomA', 'pkA', 'tagA:0', new Uint8Array(10).fill(1), T0 + 1)).toBe(true);
      expect(s.keepPiece('roomA', 'pkB', 'tagA:0', new Uint8Array(10).fill(2), T0 + 2)).toBe(true);
      expect(s.usage().entries).toBe(2);
      expect(s.piece('roomA', 'tagA:0')).not.toBeNull();
      expect(s.forget('roomA', 'pkA', T0 + 10)).toBe(true);
      expect(s.piece('roomA', 'tagA:0'), "the other friend's copy stays").toEqual(new Uint8Array(10).fill(2));
    });
  });

  it('forgets what one friend wrote in one room up to a time, texts, announcements and pieces, and nothing else', async () => {
    await runInDurableObject(store('forget'), (s: Store) => {
      const mine = (n: number, at: number) => entry(n, { at: T0 + at, from: { ...entry(n).from, publicKey: 'pkMe' } });
      s.keep('roomA', mine(1, 10));
      s.keep('roomA', entry(2, { at: T0 + 11 }));
      s.keep('roomA', { ...mine(3, 12), t: 'file' });
      s.keepPiece('roomA', 'pkMe', 'tagA:0', new Uint8Array(100), T0 + 13);
      s.keep('roomB', mine(4, 14));
      s.keep('roomA', mine(5, 30));
      const before = s.usage();
      expect(s.forget('roomA', 'pkMe', T0 + 20)).toBe(true);
      expect(ids(s.since('roomA', 0)), "a friend's text, and mine after the time, stay").toEqual(['id2', 'id5']);
      expect(s.piece('roomA', 'tagA:0')).toBeNull();
      expect(ids(s.since('roomB', 0)), 'another room is not this one').toEqual(['id4']);
      expect(s.usage().entries).toBe(before.entries - 3);
      expect(s.usage().bytes).toBe(before.bytes - entryBytes(JSON.stringify(mine(1, 10))) - entryBytes(JSON.stringify({ ...mine(3, 12), t: 'file' })) - (100 + ROW_OVERHEAD_BYTES));
      expect(s.forget('roomA', 'pkMe', T0 + 20), 'nothing left to forget is done').toBe(true);
    });
  });

  it('a forget past what the day can write goes as far as the share goes, and on from there when asked again', async () => {
    await runInDurableObject(store('forget-share'), (s: Store, state) => {
      const day = Date.now();
      for (let n = 1; n <= 30; n++) s.keep('roomA', entry(n, { from: { ...entry(n).from, publicKey: 'pkMe' } }), HISTORY_BUDGET_BYTES, day);
      // Room left today for 10 more drops, not 30.
      state.storage.sql.exec('UPDATE totals SET kept = ?', WRITES_PER_DAY - 1 - 10 * 4);
      expect(s.forget('roomA', 'pkMe', T0 + 100, day)).toBe(false);
      expect(s.since('roomA', 0, day)!.entries.length).toBe(20);
      state.storage.sql.exec('UPDATE totals SET kept = ?', WRITES_PER_DAY - 1);
      expect(s.forget('roomA', 'pkMe', T0 + 100, day), 'the share is used up').toBe(false);
      expect(s.since('roomA', 0, day)!.entries.length).toBe(20);
      expect(s.forget('roomA', 'pkMe', T0 + 100, day + 24 * 3600_000), 'the day after').toBe(true);
      expect(ids(s.since('roomA', 0, day + 24 * 3600_000))).toEqual([]);
    });
  });

  it('gives nothing older than four weeks, and drops it once a day within what is left of the day\'s writes', async () => {
    await runInDurableObject(store('keep'), (s: Store, state) => {
      const now = Date.now();
      const old = (n: number) => entry(n, { at: now - HISTORY_KEEP_MS - 1000 + n });
      for (let n = 1; n <= 5; n++) s.keep('roomA', old(n), HISTORY_BUDGET_BYTES, now);
      s.keepPiece('roomA', 'pkA', 'tagA:0', new Uint8Array(10), now - HISTORY_KEEP_MS - 1, HISTORY_BUDGET_BYTES, now);
      s.keep('roomA', entry(6, { at: now - 1000 }), HISTORY_BUDGET_BYTES, now);
      // Not dropped yet, but not given either.
      expect(ids(s.since('roomA', 0, now))).toEqual(['id6']);
      expect(s.piece('roomA', 'tagA:0', now)).toBeNull();
      expect(s.usage(now).entries).toBe(7);
      // Room for two drops today: the two oldest go, the rest the next day.
      state.storage.sql.exec('UPDATE totals SET kept = ?', WRITES_PER_DAY - 1 - 2 * 4);
      expect(s.prune(now)).toBe(2);
      expect(s.usage(now).entries).toBe(5);
      const tomorrow = now + 24 * 3600_000;
      expect(s.prune(tomorrow)).toBe(4);
      expect(s.usage(tomorrow)).toMatchObject({ entries: 1, bytes: entryBytes(JSON.stringify(entry(6, { at: now - 1000 }))) });
      expect(s.prune(tomorrow), 'nothing left to drop').toBe(0);
    });
  });

  it('prunes next at 23:45 UTC, today\'s or tomorrow\'s', () => {
    const day = Date.UTC(2026, 10, 7);
    expect(nextPrune(day + 3600_000)).toBe(day + PRUNE_AT_MS);
    expect(nextPrune(day + PRUNE_AT_MS)).toBe(day + 24 * 3600_000 + PRUNE_AT_MS);
    expect(nextPrune(day + PRUNE_AT_MS + 1)).toBe(day + 24 * 3600_000 + PRUNE_AT_MS);
    expect(new Date(nextPrune(day)).toISOString()).toBe('2026-11-07T23:45:00.000Z');
  });

  it('a piece kept into a full window drops as many texts as it takes, and counts what that writes', async () => {
    await runInDurableObject(store('tail'), (s: Store, state) => {
      // Texts all of one size: ids of one length.
      const text = (n: number) => entry(n, { id: `id${String(n).padStart(3, '0')}` });
      const size = entryBytes(JSON.stringify(text(1)));
      const budget = size * 50;
      for (let n = 1; n <= 50; n++) s.keep('roomA', text(n), budget);
      const written = () => state.storage.sql.exec<{ kept: number }>('SELECT kept FROM totals').one().kept;
      const before = written();
      // One piece the size of ten texts: the ten oldest go, and what that wrote counts against the day.
      expect(s.keepPiece('roomA', 'pkA', 'tagA:0', new Uint8Array(size * 10 - ROW_OVERHEAD_BYTES), T0 + 1, budget)).toBe(true);
      expect(ids(s.since('roomA', 0))).toEqual(Array.from({ length: 40 }, (_, i) => text(i + 11).id));
      expect(written() - before, 'the texts dropped count against the day too, as SQLite counts rows written').toBeGreaterThanOrEqual(10 + 1);
      expect(s.usage().bytes).toBe(budget);
      // The window keeps its order: the piece goes before texts kept after it.
      for (let n = 51; n <= 90; n++) s.keep('roomA', text(n), budget);
      expect(s.piece('roomA', 'tagA:0'), 'the texts before it go first').not.toBeNull();
      for (let n = 91; n <= 100; n++) s.keep('roomA', text(n), budget);
      expect(s.piece('roomA', 'tagA:0')).toBeNull();
    });
  });

  it('a fetch that finds nothing writes nothing, and counts what it read against the day\'s share', async () => {
    await runInDurableObject(store('misses'), (s: Store, state) => {
      const day = Date.UTC(2026, 10, 5, 10);
      s.keepPiece('roomA', 'pkA', 'tagA:0', new Uint8Array(10), day, HISTORY_BUDGET_BYTES, day);
      const totals = () => state.storage.sql.exec<{ kept: number; read: number }>('SELECT kept, read FROM totals').one();
      const before = totals();
      for (let i = 0; i < 5; i++) expect(s.piece('roomA', `nothing:${i}`, day)).toBeNull();
      expect(totals(), 'no write for a miss').toEqual(before);
      // Misses that read the day's share away: then nothing is given, not even what is kept, nor a sync.
      (s as unknown as { pending: { day: string; syncs: number; read: number } }).pending = { day: '2026-11-05', syncs: 0, read: SYNC_ROWS_PER_DAY };
      expect(s.piece('roomA', 'tagA:0', day)).toBeNull();
      expect(s.since('roomA', 0, day)).toBeNull();
      expect(s.piece('roomA', 'tagA:0', day + 24 * 3600_000), 'the day after').toEqual(new Uint8Array(10));
    });
  });

  it('keeps no more than its daily share of the free plan\'s rows, and starts again the next day (UTC)', async () => {
    await runInDurableObject(store('share'), (s: Store, state) => {
      const day = Date.UTC(2026, 10, 4, 10);
      state.storage.sql.exec('UPDATE totals SET day = ?, kept = ?', '2026-11-04', WRITES_PER_DAY - 1);
      expect(s.keep('roomA', entry(1), HISTORY_BUDGET_BYTES, day)).toBe(true);
      expect(s.keep('roomA', entry(2), HISTORY_BUDGET_BYTES, day), 'the share used up').toBe(false);
      expect(s.keep('roomA', entry(1), HISTORY_BUDGET_BYTES, day), 'one kept already, the share used up: kept').toBe(true);
      expect(ids(s.since('roomA', 0, day))).toEqual(['id1']);
      const next = day + 24 * 3600_000;
      expect(s.keep('roomA', entry(2), HISTORY_BUDGET_BYTES, next), 'a new day').toBe(true);
      state.storage.sql.exec('UPDATE totals SET read = ?', SYNC_ROWS_PER_DAY);
      expect(s.since('roomA', 0, next), 'rows read used up: not known, which is not none').toBeNull();
      state.storage.sql.exec('UPDATE totals SET read = 0, syncs = ?', SYNCS_PER_DAY);
      expect(s.since('roomA', 0, next), 'syncs used up').toBeNull();
      state.storage.sql.exec('UPDATE totals SET syncs = ?', SYNCS_PER_DAY - 1);
      expect(ids(s.since('roomA', 0, next)), 'the last sync of the day').toEqual(['id1', 'id2']);
      expect(s.since('roomA', 0, next)).toBeNull();
      expect(ids(s.since('roomA', 0, next + 24 * 3600_000)), 'the day after').toEqual(['id1', 'id2']);
    });
  });

  it('counts syncs in memory and writes them with the totals every few, or with a keep; About sees them all', async () => {
    await runInDurableObject(store('pending'), (s: Store, state) => {
      const day = Date.UTC(2026, 10, 5, 10);
      s.keep('roomA', entry(1), HISTORY_BUDGET_BYTES, day);
      const row = () => state.storage.sql.exec<{ kept: number; syncs: number; read: number }>('SELECT kept, syncs, read FROM totals').one();
      const before = row();
      for (let i = 1; i < SYNCS_PER_WRITE; i++) s.since('roomA', 0, day);
      expect(row(), 'nothing written yet').toEqual(before);
      expect(s.usage(day).today, 'but counted').toMatchObject({ day: '2026-11-05', syncs: SYNCS_PER_WRITE - 1 });
      s.since('roomA', 0, day);
      expect(row(), 'the tenth writes them, and counts its own write').toMatchObject({ kept: before.kept + 1, syncs: SYNCS_PER_WRITE });
      expect(row().read).toBeGreaterThan(before.read);
      s.since('roomA', 0, day);
      s.keep('roomA', entry(2), HISTORY_BUDGET_BYTES, day);
      expect(row().syncs, 'a keep writes what is pending').toBe(SYNCS_PER_WRITE + 1);
      expect(s.usage(day)).toMatchObject({ today: { day: '2026-11-05', syncs: SYNCS_PER_WRITE + 1 }, shares: { syncs: SYNCS_PER_DAY, written: WRITES_PER_DAY, read: SYNC_ROWS_PER_DAY } });
      s.since('roomA', 0, day);
      expect(s.usage(day + 24 * 3600_000).today, 'a new day starts from none, what was pending of the last one dropped').toEqual({ day: '2026-11-06', syncs: 0, written: 0, read: 0 });
      // The share of writes used up: syncs are still written every few, or an eviction would forget them, and their share.
      state.storage.sql.exec('UPDATE totals SET kept = ?', WRITES_PER_DAY);
      const used = row();
      for (let i = 0; i < SYNCS_PER_WRITE; i++) s.since('roomA', 0, day);
      expect(row()).toMatchObject({ kept: WRITES_PER_DAY + 1, syncs: used.syncs + SYNCS_PER_WRITE });
    });
  });

  it('drops the oldest entries of all rooms once the window is full, and counts what is left', async () => {
    await runInDurableObject(store('window'), (s: Store) => {
      const size = entryBytes(JSON.stringify(entry(10)));
      const budget = size * 5;
      for (let n = 10; n <= 14; n++) s.keep(n % 2 ? 'roomA' : 'roomB', entry(n), budget);
      expect(s.usage().entries).toBe(5);
      s.keep('roomA', entry(15), budget); // one too many: the oldest of all goes, roomB's
      expect(ids(s.since('roomB', 0))).toEqual(['id12', 'id14']);
      expect(ids(s.since('roomA', 0))).toEqual(['id11', 'id13', 'id15']);
      expect(s.usage()).toMatchObject({ bytes: size * 5, entries: 5, oldest: entry(11).at });
      s.keep('roomB', entry(16, { sealed: 'c2VhbGVk'.repeat(120) }), budget); // a longer one makes room for itself
      expect(s.usage().bytes).toBeLessThanOrEqual(budget);
      expect(ids(s.since('roomA', 0))).toEqual(['id13', 'id15']);
    });
  });

  it('counts an entry as at least what it costs on disk, so a full window fits the budget there too', async () => {
    await runInDurableObject(store('disk'), (s: Store, state) => {
      const before = state.storage.sql.databaseSize;
      for (let n = 0; n < 2000; n++) s.keep(`room${n % 5}`, { ...entry(n), from: { publicKey: toBase64Url(new Uint8Array(65).fill(n % 7)), fingerprint: 'abc234', profile: 'cHJvZmlsZQ' }, id: n.toString(16).padStart(24, '0') });
      expect(s.usage().bytes).toBeGreaterThanOrEqual(state.storage.sql.databaseSize - before);
    });
  });
});

describe('a sync', () => {
  it('keeps files up to KEPT_FILE_MAX, not one that goes in large pieces', () => {
    expect(keptKind({ size: 0 })).toBe(true);
    expect(keptKind({ size: KEPT_FILE_MAX })).toBe(true);
    expect(keptKind({ size: KEPT_FILE_MAX + 1 })).toBe(false);
    expect(keptKind({ size: 1000, piece: 1024 * 1024 })).toBe(false);
  });

  it('splits what it brings into frames of about SYNC_FRAME_BYTES, the last one marked with up to when, one empty frame for nothing', () => {
    expect(historyFrames([], 77)).toEqual([{ t: 'history', entries: [], last: true, upTo: 77 }]);
    expect(historyFrames(null, 77), 'not known: no up to when').toEqual([{ t: 'history', entries: [], last: true, unavailable: true }]);
    const big = Array.from({ length: 300 }, (_, n) => entry(n, { sealed: 'A'.repeat(2000) }));
    const frames = historyFrames(big, 77);
    expect(frames.length).toBeGreaterThan(1);
    expect(frames.flatMap((f) => f.entries)).toEqual(big);
    for (const f of frames) expect(JSON.stringify(f).length).toBeLessThan(SYNC_FRAME_BYTES + 3000);
    expect(frames.map((f) => f.last ?? false)).toEqual([...frames.slice(1).map(() => false), true]);
    expect(frames.map((f) => f.upTo)).toEqual([...frames.slice(1).map(() => undefined), 77]);
  });

  it('asks from where it last had everything less the overlap, from where its history starts at the earliest, from the start for nothing', () => {
    expect(syncSince(null, null)).toBe(0);
    expect(syncSince(1_000_000_000, null)).toBe(1_000_000_000 - SYNC_OVERLAP_MS);
    expect(syncSince(1_000_000_000, 1_000_000_500)).toBe(1_000_000_500);
    expect(syncSince(null, 7)).toBe(7);
    // Joined and not synced yet: past everything, so the first sync brings nothing and says where the Room's clock is.
    expect(syncSince(null, FROM_JOIN)).toBe(FROM_JOIN);
    expect(syncSince(1_000_000_000, FROM_JOIN)).toBe(FROM_JOIN);
  });

  it('places a text the server brought where its time says, a live one last', () => {
    const at = (...xs: number[]) => xs.map((n) => ({ at: n }));
    expect(insertByAt(at(1, 3, 5), { at: 4 })).toEqual(at(1, 3, 4, 5));
    expect(insertByAt(at(1, 3), { at: 9 })).toEqual(at(1, 3, 9));
    expect(insertByAt(at(2, 3), { at: 1 })).toEqual(at(1, 2, 3));
    const same = insertByAt([{ at: 3, n: 'first' }], { at: 3, n: 'second' });
    expect(same.map((x) => x.n), 'after one of the same time').toEqual(['first', 'second']);
    const merged = mergeByAt([{ at: 1, n: 'a' }, { at: 5, n: 'b' }], [{ at: 9, n: 'z' }, { at: 5, n: 'x' }, { at: 0, n: 'w' }, { at: 5, n: 'y' }]);
    expect(merged.map((x) => x.n), 'a batch the same as one by one').toEqual(['w', 'a', 'b', 'x', 'y', 'z']);
    // A list out of order (a system line on this browser's clock, ahead): the same places as one by one, too.
    const list = [{ at: 10, n: 't10' }, { at: 5000, n: 'sys' }, { at: 20, n: 't20' }, { at: 30, n: 't30' }];
    const items = [{ at: 25, n: 's25' }, { at: 1, n: 's1' }];
    expect(mergeByAt(list, items)).toEqual(items.reduce((l, x) => insertByAt(l, x), list));
  });

  it('is answered once per SYNC_COOLDOWN_MS per socket; what goes out to the room is handed over to be kept', async () => {
    const person = { publicKey: 'pkA', fingerprint: 'abc234', profile: 'cHJvZmlsZQ', role: 'visitor' as const, joinSeq: null, sharing: false, muted: false };
    const state: SocketState = { stage: 'attached', person, bucket: newBucket(0), attachedAt: 0 };
    const asked: number[] = [];
    const ctx = { authKey: 'a', now: 1000, others: [], mintIce: async () => ({ iceServers: [], turnUser: null }), history: async (since: number) => { asked.push(since); return { entries: [entry(1)], more: false }; } };
    const first = await onMessage(state, JSON.stringify({ t: 'sync', since: 42 }), ctx);
    expect((await first.after!()).replies).toEqual([{ t: 'history', entries: [entry(1)], last: true, upTo: 1000 }]);
    expect(asked).toEqual([42]);
    const again = await onMessage(first.state, JSON.stringify({ t: 'sync', since: 42 }), { ...ctx, now: 2000 });
    expect(again.replies).toEqual([{ t: 'error', reason: 'asked too soon', ref: 'sync' }]);
    const later = await onMessage(again.state, JSON.stringify({ t: 'sync', since: 42 }), { ...ctx, now: 11_000 });
    expect(later.after).toBeDefined();
    for (const bad of [-1, 1.5, '7', undefined]) {
      expect((await onMessage(state, JSON.stringify({ t: 'sync', since: bad }), ctx)).replies[0]).toMatchObject({ t: 'error', reason: 'unrecognised message', ref: 'sync' });
    }
    // An answer that stopped short says so, up to its last entry; one the Store could not give says that.
    const short = await onMessage(state, JSON.stringify({ t: 'sync', since: 0 }), { ...ctx, history: async () => ({ entries: [entry(1), entry(2)], more: true }) });
    expect((await short.after!()).replies).toEqual([{ t: 'history', entries: [entry(1), entry(2)], last: true, upTo: entry(2).at, more: true }]);
    const none = await onMessage(state, JSON.stringify({ t: 'sync', since: 0 }), { ...ctx, history: async () => null });
    expect((await none.after!()).replies).toEqual([{ t: 'history', entries: [], last: true, unavailable: true }]);
    // A piece sent up is answered with whether it is kept, and whether to send it again; kept under its sender, at the
    // Room's clock.
    const tag = 'h'.repeat(43);
    for (const [kept, reply] of [['kept', { ok: true }], ['not today', { ok: false }], ['failed', { ok: false, again: true }]] as const) {
      const calls: unknown[][] = [];
      const out = await onMessage(state, JSON.stringify({ t: 'piece', tag, n: 1, sealed: 'c2Vh' }), { ...ctx, keepPiece: async (...a: unknown[]) => { calls.push(a); return kept; } });
      expect((await out.after!()).replies).toEqual([{ t: 'kept', tag, n: 1, ...reply }]);
      expect(calls).toEqual([['pkA', `${tag}:1`, 'c2Vh', 1000]]);
    }
    const fetched = await onMessage(state, JSON.stringify({ t: 'fetch', tag, n: 1 }), { ...ctx, piece: async (id: string) => (id === `${tag}:1` ? 'c2Vh' : null) });
    expect((await fetched.after!()).replies).toEqual([{ t: 'piece', tag, n: 1, sealed: 'c2Vh' }]);
    const missing = await onMessage(state, JSON.stringify({ t: 'fetch', tag, n: 2 }), { ...ctx, piece: async () => null });
    expect((await missing.after!()).replies).toEqual([{ t: 'piece', tag, n: 2 }]);
    // A forget deletes what this socket's friend wrote, up to the Room's clock or the time it names, once per cooldown.
    const forgets: unknown[][] = [];
    const forget = async (...a: unknown[]) => { forgets.push(a); return forgets.length > 1; };
    const f1 = await onMessage(state, JSON.stringify({ t: 'forget' }), { ...ctx, forget });
    expect((await f1.after!()).replies).toEqual([{ t: 'forgot', before: 1000, done: false }]);
    expect((await onMessage(f1.state, JSON.stringify({ t: 'forget', before: 900 }), { ...ctx, forget, now: 2000 })).replies).toEqual([{ t: 'error', reason: 'asked too soon', ref: 'forget' }]);
    const f2 = await onMessage(f1.state, JSON.stringify({ t: 'forget', before: 900 }), { ...ctx, forget, now: 11_000 });
    expect((await f2.after!()).replies).toEqual([{ t: 'forgot', before: 900, done: true }]);
    expect(forgets).toEqual([['pkA', 1000], ['pkA', 900]]);
    for (const bad of [-1, 1.5, '7', null]) {
      expect((await onMessage(state, JSON.stringify({ t: 'forget', before: bad }), ctx)).replies[0]).toMatchObject({ t: 'error', reason: 'unrecognised message', ref: 'forget' });
    }
    const sent = await onMessage(state, JSON.stringify({ t: 'file', sealed: 'c2Vh', id: 'f1' }), ctx);
    expect(sent.keep).toEqual({ t: 'file', from: { publicKey: 'pkA', fingerprint: 'abc234', profile: 'cHJvZmlsZQ' }, sealed: 'c2Vh', at: 1000, id: 'f1' });
    expect(sent.broadcast).toEqual([sent.keep]);
  });

  it('passes reactions on and keeps them as texts, and gives them only to an app that asks for them (ADR 0015)', async () => {
    const person = { publicKey: 'pkA', fingerprint: 'abc234', profile: 'cHJvZmlsZQ', role: 'visitor' as const, joinSeq: null, sharing: false, muted: false };
    const state: SocketState = { stage: 'attached', person, bucket: newBucket(0), attachedAt: 0 };
    const ctx = { authKey: 'a', now: 1000, others: [], mintIce: async () => ({ iceServers: [], turnUser: null }) };
    const sent = await onMessage(state, JSON.stringify({ t: 'react', sealed: 'c2Vh', id: 'r1' }), ctx);
    expect(sent.keep).toEqual({ t: 'react', from: { publicKey: 'pkA', fingerprint: 'abc234', profile: 'cHJvZmlsZQ' }, sealed: 'c2Vh', at: 1000, id: 'r1' });
    expect(sent.broadcast).toEqual([sent.keep]);
    const kept = [entry(1), entry(2, { t: 'react' }), entry(3), entry(4, { t: 'react' })];
    const sync = async (m: object, more = false) => (await (await onMessage(state, JSON.stringify(m), { ...ctx, history: async () => ({ entries: kept, more }) })).after!()).replies;
    expect(await sync({ t: 'sync', since: 0, reactions: true })).toEqual([{ t: 'history', entries: kept, last: true, upTo: 1000 }]);
    // An app from before them would open one as a text and report a server that tampers: it gets the texts alone.
    expect(await sync({ t: 'sync', since: 0 })).toEqual([{ t: 'history', entries: [entry(1), entry(3)], last: true, upTo: 1000 }]);
    // An answer cut short goes on from its last entry, a reaction left out or not: else that app would ask for it again,
    // and the next answer could be reactions alone, all left out.
    expect(await sync({ t: 'sync', since: 0 }, true)).toEqual([{ t: 'history', entries: [entry(1), entry(3)], last: true, upTo: entry(4).at, more: true }]);
  });
});

describe('a change of a line (ADR 0016)', () => {
  const person = { publicKey: 'pkA', fingerprint: 'abc234', profile: 'cHJvZmlsZQ', role: 'visitor' as const, joinSeq: null, sharing: false, muted: false };
  const state: SocketState = { stage: 'attached', person, bucket: newBucket(0), attachedAt: 0 };
  const ctx = { authKey: 'a', now: 1000, others: [], mintIce: async () => ({ iceServers: [], turnUser: null }) };

  it('goes to the room at once, under whoever sent it, then to the history, whose word its writer gets', async () => {
    const tag = 'h'.repeat(43);
    const entry_ = { t: 'change', from: { publicKey: 'pkA', fingerprint: 'abc234' }, sealed: 'c2Vh', at: 1000, id: 'c1' };
    for (const [with_, done] of [[{ text: 'dGV4dA' }, true], [{ tag }, false], [{}, true]] as const) {
      const asked: LineChange[] = [];
      const out = await onMessage(state, JSON.stringify({ t: 'change', id: 'c1', on: 'a1', sealed: 'c2Vh', ...with_ }), { ...ctx, change: async (c: LineChange) => { asked.push(c); return done; } });
      expect(out.broadcast, 'nothing of it but the change: the line, its text and its file are the server\'s to act on').toEqual([entry_]);
      expect(out.keep, 'not kept as a text is').toBeUndefined();
      expect(asked, 'only once it went out').toEqual([]);
      expect((await out.after!()).replies).toEqual([{ t: 'changed', id: 'c1', done }]);
      expect(asked).toEqual([{ writer: 'pkA', on: 'a1', entry: entry_, ...with_ }]);
    }
  });

  it('is given only to an app that asks for changes', async () => {
    const change: KeptChange = { t: 'change', from: { publicKey: 'pk1', fingerprint: 'abc234' }, sealed: 'c2Vh', at: T0 + 3, id: 'c1' };
    const kept = [entry(1), entry(2, { t: 'react' }), change];
    const sync = async (m: object) => (await (await onMessage(state, JSON.stringify({ t: 'sync', since: 0, ...m }), { ...ctx, history: async () => ({ entries: kept, more: true }) })).after!()).replies;
    const answer = (entries: unknown[]) => [{ t: 'history', entries, last: true, upTo: T0 + 3, more: true }];
    expect(await sync({ reactions: true, changes: true })).toEqual(answer(kept));
    expect(await sync({ reactions: true })).toEqual(answer([entry(1), entry(2, { t: 'react' })]));
    expect(await sync({})).toEqual(answer([entry(1)]));
    // A Room from before them would give it (rolled back, the Store keeping it): no profile, by which the apps of then
    // tell what is not theirs to show (client/room.ts, `receivedKept`), and drop it without a word of tampering.
    expect('profile' in change.from).toBe(false);
  });
});

describe('through the Worker', () => {
  function inbox(ws: WebSocket) {
    const frames: ServerMessage[] = [];
    let arrived = () => {};
    ws.addEventListener('message', (e) => { frames.push(JSON.parse(e.data as string)); arrived(); });
    async function until(ok: (m: ServerMessage) => boolean): Promise<ServerMessage> {
      for (;;) {
        const found = frames.find(ok);
        if (found) return found;
        await new Promise<void>((resolve) => { arrived = resolve; });
      }
    }
    return { frames, until };
  }
  async function enter(secret: string, name: string) {
    const keys = await generateIdentityKeyPair();
    const ws = await openRoomSocket(secret);
    const box = inbox(ws);
    const auth = await authFrame((await box.until((m) => m.t === 'challenge')) as Challenge, keys, secret, name);
    ws.send(JSON.stringify(auth));
    await box.until((m) => m.t === 'welcome');
    return { ws, box, publicKey: toBase64Url(await exportPublicKey(keys.publicKey)) };
  }

  it('a friend who was not there gets the texts and files sent meanwhile, and only those of her room', async () => {
    const secret = `kept-${Math.random().toString(36).slice(2)}`;
    const alice = await enter(secret, 'Alice');
    alice.ws.send(JSON.stringify({ t: 'sealed', sealed: 'b25l', id: 'one' }));
    alice.ws.send(JSON.stringify({ t: 'file', sealed: 'ZmlsZQ', id: 'two' }));
    await alice.box.until((m) => m.t === 'file');
    const other = await enter(`${secret}-other`, 'Carol');
    other.ws.send(JSON.stringify({ t: 'sealed', sealed: 'b3RoZXI', id: 'elsewhere' }));
    await other.box.until((m) => m.t === 'sealed');
    // Kept as the Room hands it over, after its broadcast: Bob asks until both are there.
    let entries: Array<KeptEntry | KeptChange> = [];
    for (let i = 0; i < 50 && entries.length < 2; i++) {
      const bob = await enter(secret, 'Bob');
      bob.ws.send(JSON.stringify({ t: 'sync', since: 0 }));
      entries = ((await bob.box.until((m) => m.t === 'history')) as Extract<ServerMessage, { t: 'history' }>).entries;
      bob.ws.close();
    }
    expect(entries.map((e) => [e.t, e.id, e.sealed, e.t !== 'change' && nameOf(e.from.profile), e.from.publicKey])).toEqual([['sealed', 'one', 'b25l', 'Alice', alice.publicKey], ['file', 'two', 'ZmlsZQ', 'Alice', alice.publicKey]]);
    alice.ws.close();
    other.ws.close();
  });

  it('a file announcement the Store failed to keep is kept on another try, so a friend away still learns of it (ticket 92)', async () => {
    const secret = `kept-${Math.random().toString(36).slice(2)}`;
    const alice = await enter(secret, 'Alice');
    // The Store's next keep from this room throws, as on a preview on 2026-11-17, and works again after that.
    await runInDurableObject(env.ROOM.get(env.ROOM.idFromName(await roomIdOf(secret))), (room) => {
      const r = room as unknown as { store: () => Record<string, unknown> };
      const store = r.store.bind(r);
      let failed = false;
      r.store = () => {
        const s = store();
        return new Proxy(s, { get: (t, p) => (p === 'keep' && !failed ? () => { failed = true; return Promise.reject(new Error('the Store failed')); } : t[p as string]) });
      };
    });
    alice.ws.send(JSON.stringify({ t: 'file', sealed: 'ZmlsZQ', id: 'picture' }));
    await alice.box.until((m) => m.t === 'file');
    // A sync waits for the room's keeps under way, its tries again among them.
    const bob = await enter(secret, 'Bob');
    bob.ws.send(JSON.stringify({ t: 'sync', since: 0 }));
    const history = (await bob.box.until((m) => m.t === 'history')) as Extract<ServerMessage, { t: 'history' }>;
    expect(history.entries.map((e) => [e.t, e.id])).toEqual([['file', 'picture']]);
    bob.ws.close();
    alice.ws.close();
  });

  it('a friend who was away gets a text as it was edited, a deleted one not at all, and both changes; her keeps failing meanwhile lose nothing (ADR 0016)', async () => {
    const secret = `kept-${Math.random().toString(36).slice(2)}`;
    const alice = await enter(secret, 'Alice');
    const sync = async (name: string) => {
      const friend = await enter(secret, name);
      friend.ws.send(JSON.stringify({ t: 'sync', since: 0, reactions: true, changes: true }));
      const history = (await friend.box.until((m) => m.t === 'history')) as Extract<ServerMessage, { t: 'history' }>;
      friend.ws.close();
      return history.entries.map((e) => [e.t, e.id, e.sealed]);
    };
    for (const [id, sealed] of [['one', 'b25l'], ['two', 'dHdv']]) alice.ws.send(JSON.stringify({ t: 'sealed', sealed, id }));
    // Right behind them: after their keeps, whatever those take.
    alice.ws.send(JSON.stringify({ t: 'change', id: 'c1', on: 'one', sealed: 'ZWRpdA', text: 'dW5v' }));
    alice.ws.send(JSON.stringify({ t: 'change', id: 'c2', on: 'two', sealed: 'Z29uZQ' }));
    expect(await alice.box.until((m) => m.t === 'changed' && m.id === 'c2')).toEqual({ t: 'changed', id: 'c2', done: true });
    expect(alice.box.frames.filter((m) => m.t === 'change').map((m) => m.t === 'change' && [m.id, m.from.publicKey, 'profile' in m.from])).toEqual([['c1', alice.publicKey, false], ['c2', alice.publicKey, false]]);
    expect(await sync('Bob')).toEqual([['sealed', 'one', 'dW5v'], ['change', 'c1', 'ZWRpdA'], ['change', 'c2', 'Z29uZQ']]);
    // The Store fails: said so, and the same change sent again is made then.
    await runInDurableObject(env.ROOM.get(env.ROOM.idFromName(await roomIdOf(secret))), (room) => {
      const r = room as unknown as { store: () => Record<string, unknown> };
      const store_ = r.store.bind(r);
      let failed = false;
      r.store = () => new Proxy(store_(), { get: (t, p) => (p === 'change' && !failed ? () => { failed = true; return Promise.reject(new Error('the Store failed')); } : t[p as string]) });
    });
    const again = JSON.stringify({ t: 'change', id: 'c3', on: 'one', sealed: 'd2Vn' });
    alice.ws.send(again);
    expect(await alice.box.until((m) => m.t === 'changed' && m.id === 'c3')).toEqual({ t: 'changed', id: 'c3', done: false });
    alice.ws.send(again);
    await alice.box.until((m) => m.t === 'changed' && m.id === 'c3' && m.done);
    expect(await sync('Carol')).toEqual([['change', 'c2', 'Z29uZQ'], ['change', 'c3', 'd2Vn']]);
    alice.ws.close();
  });

  it('/history-usage says how full the window is, in JSON', async () => {
    forgetHistoryUsage();
    const res = await exports.default.fetch(new Request('https://dave.test/history-usage'));
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('application/json');
    const u = parseHistoryUsage(await res.json());
    expect(u).not.toBeNull();
    expect(u!.budget).toBe(HISTORY_BUDGET_BYTES);
    expect(formatHistoryUsage({ ...u!, bytes: 1_234_567 })).toBe('1.2 MB of 4 GB (<0.1%)');
    expect(formatHistoryUsage({ ...u!, bytes: 3_000_000_000 })).toBe('3 GB of 4 GB (75%)');
    expect(parseHistoryUsage({ error: 'unavailable' })).toBeNull();
    expect(u!.today, 'today\'s use of the shares').toMatchObject({ syncs: expect.any(Number), written: expect.any(Number), read: expect.any(Number) });
    expect(u!.shares).toEqual({ syncs: SYNCS_PER_DAY, written: WRITES_PER_DAY, read: SYNC_ROWS_PER_DAY });
    const old = { bytes: 1, budget: 2, entries: 1, oldest: null, asOf: 3 };
    expect(parseHistoryUsage({ ...old, today: { day: '2026-11-05', syncs: 1, written: 2, read: 3 } }), 'no shares: neither').toEqual(old);
    expect(parseHistoryUsage({ ...old, today: { day: '2026-11-05', syncs: -1, written: 2, read: 3 }, shares: { syncs: 1, written: 1, read: 1 } })).toEqual(old);
  });
});
