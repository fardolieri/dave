import { DurableObject } from 'cloudflare:workers';
import { HISTORY_BUDGET_BYTES, HISTORY_KEEP_MS, KEPT_PIECES_MAX, SYNC_BYTES_MAX, SYNC_MAX, historyShares, nextPrune, SYNCS_PER_WRITE, entryBytes, pieceBytes, pieceId, type HistoryToday, type HistoryUsage } from '../core/kept';
import { SIDE_SHARES } from '../core/relayusage';
import { sideOfWorker } from './relayusage';
import { PASS_KEEP_MS } from '../core/webpush';
import { GIVE_AGAIN_MS } from '../core/push';
import type { KeptChange, KeptEntry, KeptPass } from '../core/protocol';
import type { LineChange } from '../core/room';

/** The one Store there is: every room's history in one window (ADR 0009). */
export const STORE_NAME = 'history';

/** Today, UTC, as the free plan's daily rows count it. */
const dayOf = (now: number): string => new Date(now).toISOString().slice(0, 10);

/** `written`: rows written today, what keeps drop from the window's tail included (the column `kept`). */
type Totals = { bytes: number; entries: number; day: string; written: number; read: number; syncs: number };
/** How many friends' passes a room keeps (`keepPass`), each no longer than the protocol lets in (MAX_SEALED_PASS_LENGTH). */
export const PASSES_KEPT = 8;
/** The writer the pieces of files were kept under before they were kept under their sender's key (`piece`). */
const PIECES = '';
/**
 * What a row is (the column `piece`): a text or a file announcement, a piece of a file, or a reaction (ADR 0015). A
 * reaction is a text to every Room and app since, but not to a Store from before it: rolled back to one, the site keeps
 * reactions out of syncs (it asks for `piece = 0`), and an app from before them never takes one for a text that does not
 * open.
 */
const TEXT = 0;
const PIECE = 1;
const REACTION = 2;
/**
 * The two kinds of change of a line (ADR 0016), which every Store since reactions hands out in a sync: the newest edit of
 * a text, under `editId`, beside the text itself, which says what the edit says; and a line deleted, under the line's own
 * id, so the line sent again (ticket 51) is not kept again.
 */
const EDIT = 3;
const GONE = 4;
/** The id a text's newest edit is kept under: no text has it (`isTextId`), nor a piece of a file. */
const editId = (on: string): string => `e:${on}`;
/**
 * What SQLite writes to drop one entry, at most: its row, its two indexes and, for a piece, the pieces' index. A `forget`
 * drops no more at once than today's share of writes has room for.
 */
const ROWS_PER_DROP = 4;

/**
 * The server's copy of every room's texts and file announcements (ADR 0009), as the Rooms broadcast them, and the
 * pieces of the files they announce, up to KEPT_FILE_MAX: all sealed, so it reads none of them. One object for all rooms, so the window is one, oldest first across them: past
 * HISTORY_BUDGET_BYTES, the entries kept longest go, whichever room they are of. Rooms hand it what they broadcast
 * (`keep`, `keepPiece`) and ask it for what a friend missed (`since`, `piece`); the About dialog asks how full it is
 * (`usage`). A piece is an entry like a text, marked `piece`, under its sender's key and the id `<tag>:<n>`, its sealed
 * bytes the entry: one window, one order, one tail. The same file sent by two friends is kept twice, each sender's copy
 * theirs to delete (`forget`), which drops every entry a friend wrote in a room, pieces too.
 *
 * `bytes` per row is what it is counted as (core/kept.ts, entryBytes); `totals` holds their sum, so neither a keep nor
 * the About dialog adds them all up, and what today used of the free plan's rows: rows written, rows syncs and fetches
 * read, and syncs. Kept in storage, syncs and what they read a few at a time (`pending`, SYNCS_PER_WRITE): this object is
 * evicted between syncs minutes apart.
 */
export class Store extends DurableObject<Env> {
  /**
   * Its daily shares, within its side's share of the free plan (core/kept.ts, `historyShares`): a preview's Store is the
   * previews', any other the live site's.
   */
  private readonly shares: Omit<HistoryToday, 'day'>;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.shares = historyShares(SIDE_SHARES[sideOfWorker(env) ?? 'live']);
    const sql = ctx.storage.sql;
    sql.exec(`CREATE TABLE IF NOT EXISTS entries (seq INTEGER PRIMARY KEY, room TEXT NOT NULL, writer TEXT NOT NULL, id TEXT NOT NULL, at INTEGER NOT NULL, bytes INTEGER NOT NULL, entry TEXT NOT NULL)`);
    // A text the writer's app sent again after a lost socket (ticket 51) is broadcast again under the same id: kept once.
    sql.exec('CREATE UNIQUE INDEX IF NOT EXISTS entries_by_id ON entries (room, writer, id)');
    sql.exec('CREATE INDEX IF NOT EXISTS entries_by_at ON entries (room, at)');
    // Pieces were kept under no writer (`PIECES`) before they were kept under their sender's; a sync brings none.
    if (!sql.exec<{ name: string }>('PRAGMA table_info(entries)').toArray().some((c) => c.name === 'piece')) {
      sql.exec('ALTER TABLE entries ADD COLUMN piece INTEGER NOT NULL DEFAULT 0');
      sql.exec('UPDATE entries SET piece = 1 WHERE writer = ?', PIECES);
    }
    // A friend's app fetches a piece by its id, not knowing who sent it up.
    sql.exec('CREATE INDEX IF NOT EXISTS pieces_by_id ON entries (room, id) WHERE piece = 1');
    sql.exec(`CREATE TABLE IF NOT EXISTS totals (one INTEGER PRIMARY KEY CHECK (one = 1), bytes INTEGER NOT NULL, entries INTEGER NOT NULL, day TEXT NOT NULL, kept INTEGER NOT NULL, read INTEGER NOT NULL, syncs INTEGER NOT NULL)`);
    sql.exec(`INSERT OR IGNORE INTO totals (one, bytes, entries, day, kept, read, syncs) VALUES (1, 0, 0, '', 0, 0, 0)`);
    // Everyone's last pass in a room (ADR 0017): apart from the window, which would let one go long before it runs out.
    sql.exec('CREATE TABLE IF NOT EXISTS passes (room TEXT NOT NULL, writer TEXT NOT NULL, at INTEGER NOT NULL, entry TEXT NOT NULL, PRIMARY KEY (room, writer)) WITHOUT ROWID');
    // The daily prune (`alarm`): set once, and again by every run.
    void ctx.blockConcurrencyWhile(async () => {
      if ((await ctx.storage.getAlarm()) === null) await ctx.storage.setAlarm(nextPrune(Date.now()));
    });
  }

  /**
   * Once a day, near the end of the free plan's day (PRUNE_AT_MS), drops every entry older than HISTORY_KEEP_MS, oldest
   * first, as far as what is left of the day's share of writes goes; what does not fit goes the next day. A sync gives
   * none of it meanwhile (`since`, `piece`).
   */
  async alarm(): Promise<void> {
    try {
      this.prune();
      this.prunePasses();
    } finally {
      await this.ctx.storage.setAlarm(nextPrune(Date.now()));
    }
  }

  /** Drops entries older than HISTORY_KEEP_MS, oldest first, within today's share of writes. How many it dropped. */
  prune(now = Date.now()): number {
    const sql = this.ctx.storage.sql;
    return this.ctx.storage.transactionSync(() => {
      const t = this.totals(now);
      const fits = Math.floor((this.shares.written - t.written - 1) / ROWS_PER_DROP);
      if (fits <= 0) return 0;
      // The oldest, read lazily up to the first inside the window: only those rows are read.
      const cutoff = now - HISTORY_KEEP_MS;
      let last: number | null = null;
      let count = 0;
      const old = sql.exec<{ seq: number; at: number }>('SELECT seq, at FROM entries ORDER BY seq');
      for (const row of old) {
        if (row.at > cutoff || count >= fits) break;
        last = row.seq;
        count++;
      }
      t.read += old.rowsRead;
      if (last === null) { this.setTotals(t); return 0; }
      const dropped = sql.exec<{ bytes: number }>('DELETE FROM entries WHERE seq <= ? RETURNING bytes', last);
      const rows = dropped.toArray();
      for (const r of rows) t.bytes -= r.bytes;
      t.entries -= rows.length;
      t.written += dropped.rowsWritten + 1; // and the totals
      this.setTotals(t);
      return rows.length;
    });
  }

  /**
   * Keeps a pass (ADR 0017) in the place of its writer's last. False when today's share of writes is used up: their app
   * sees at its next sync that it is not here, and gives it again. A room keeps PASSES_KEPT at most: two are all a
   * room of two has, and a room's sync brings every one of them.
   *
   * Dated back by up to GIVE_AGAIN_MS, at random: a browser gives all its friends theirs in one moment, and rows of one
   * time would say which conversations are one person's, which nothing kept here may (ADR 0011). Their apps read it only
   * as the pass's age, and give a new one that much sooner.
   */
  keepPass(room: string, given: KeptPass, now = Date.now()): boolean {
    const pass: KeptPass = { ...given, at: given.at - Math.floor(Math.random() * GIVE_AGAIN_MS) };
    const sql = this.ctx.storage.sql;
    return this.ctx.storage.transactionSync(() => {
      const t = this.totals(now);
      if (t.written >= this.shares.written) return false;
      t.written += sql.exec('INSERT OR REPLACE INTO passes (room, writer, at, entry) VALUES (?, ?, ?, ?)', room, pass.from.publicKey, pass.at, JSON.stringify(pass)).rowsWritten + 1; // and the totals
      const over = sql.exec('DELETE FROM passes WHERE room = ? AND writer NOT IN (SELECT writer FROM passes WHERE room = ? ORDER BY at DESC, writer LIMIT ?)', room, room, PASSES_KEPT);
      over.toArray();
      t.read += over.rowsRead;
      t.written += over.rowsWritten;
      this.setTotals(t);
      return true;
    });
  }

  /** What a socket's sync brings: `since`, and everyone's last pass in the room (ADR 0017), asked for in one request. */
  sinceWithPasses(room: string, since: number, now = Date.now()): { entries: Array<KeptEntry | KeptChange>; more: boolean; passes: KeptPass[] } | null {
    const got = this.since(room, since, now);
    if (!got) return null;
    const cursor = this.ctx.storage.sql.exec<{ entry: string }>('SELECT entry FROM passes WHERE room = ?', room);
    const passes = cursor.toArray().map((r) => JSON.parse(r.entry) as KeptPass);
    this.count(now, 0, cursor.rowsRead);
    return { ...got, passes };
  }

  /** Drops the passes that have run out (core/webpush.ts, PASS_KEEP_MS), within today's share of writes. */
  private prunePasses(now = Date.now()): void {
    this.ctx.storage.transactionSync(() => {
      const t = this.totals(now);
      if (t.written >= this.shares.written) return;
      const dropped = this.ctx.storage.sql.exec('DELETE FROM passes WHERE at < ?', now - PASS_KEEP_MS);
      dropped.toArray();
      t.read += dropped.rowsRead;
      t.written += dropped.rowsWritten + 1; // and the totals
      this.setTotals(t);
    });
  }

  /** Syncs, and rows read by them and by fetches that found nothing, today, not yet written with the totals. */
  private pending = { day: '', syncs: 0, read: 0 };

  /** The totals, today's counts reset on a new day, and what is pending of today counted in. */
  private totals(now: number): Totals {
    const t = this.ctx.storage.sql.exec<Totals>('SELECT bytes, entries, day, kept AS written, read, syncs FROM totals').one();
    const day = dayOf(now);
    const today = t.day === day ? { ...t } : { ...t, day, written: 0, read: 0, syncs: 0 };
    if (this.pending.day === day) {
      today.syncs += this.pending.syncs;
      today.read += this.pending.read;
    }
    return today;
  }

  /** Writes the totals, what was pending with them. */
  private setTotals(t: Totals): void {
    this.ctx.storage.sql.exec('UPDATE totals SET bytes = ?, entries = ?, day = ?, kept = ?, read = ?, syncs = ?', t.bytes, t.entries, t.day, t.written, t.read, t.syncs);
    this.pending = { day: t.day, syncs: 0, read: 0 };
  }

  /**
   * Counts syncs and rows read today, written with the totals every SYNCS_PER_WRITE syncs: past the share of writes too
   * (its syncs share / SYNCS_PER_WRITE rows at most), or an eviction would forget them and the syncs share with them.
   */
  private count(now: number, syncs: number, read: number): void {
    const day = dayOf(now);
    if (this.pending.day !== day) this.pending = { day, syncs: 0, read: 0 };
    this.pending.syncs += syncs;
    this.pending.read += read;
    if (this.pending.syncs < SYNCS_PER_WRITE) return;
    const t = this.totals(now);
    t.written += 1;
    this.setTotals(t);
  }

  /**
   * Keeps one entry of `room`, then drops the oldest of all rooms until the window is within `budget` again. False when
   * today's share of writes is used up (`shares`); a text kept already is no keep.
   */
  keep(room: string, entry: KeptEntry, budget = HISTORY_BUDGET_BYTES, now = Date.now()): boolean {
    const json = JSON.stringify(entry);
    return this.put(room, entry.from.publicKey, entry.id, entry.at, entryBytes(json), json, budget, now, entry.t === 'react' ? REACTION : TEXT);
  }

  /**
   * Keeps a piece of a file (`pieceId`), sealed, as `keep` keeps a text: under its sender, at `at` by the Room's clock, in
   * the same window, dropping its oldest.
   */
  keepPiece(room: string, writer: string, id: string, sealed: Uint8Array, at: number, budget = HISTORY_BUDGET_BYTES, now = Date.now()): boolean {
    return this.put(room, writer, id, at, pieceBytes(sealed.length), sealed, budget, now, PIECE);
  }

  private put(room: string, writer: string, id: string, at: number, bytes: number, entry: string | Uint8Array, budget: number, now: number, piece: typeof TEXT | typeof PIECE | typeof REACTION): boolean {
    const sql = this.ctx.storage.sql;
    return this.ctx.storage.transactionSync(() => {
      const t = this.totals(now);
      // A piece of mine kept from an earlier send (a file I sent again in this room has the same ids) is not this one: it
      // goes, and this one is kept at the end of the window, so it stays four weeks from now. A text kept is kept.
      if (t.written >= this.shares.written) return sql.exec(`SELECT 1 FROM entries WHERE room = ? AND writer = ? AND id = ? AND (piece != ${PIECE} OR at >= ?)`, room, writer, id, at).toArray().length > 0;
      if (piece === PIECE) {
        const older = sql.exec<{ bytes: number }>('DELETE FROM entries WHERE room = ? AND writer = ? AND id = ? AND at < ? RETURNING bytes', room, writer, id, at);
        for (const o of older) { t.bytes -= o.bytes; t.entries -= 1; }
        t.written += older.rowsWritten;
      }
      const insert = sql.exec('INSERT INTO entries (room, writer, id, at, bytes, entry, piece) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING RETURNING seq', room, writer, id, at, bytes, entry, piece);
      const added = insert.toArray();
      if (added.length === 0) return true;
      t.bytes += bytes;
      t.entries += 1;
      t.written += insert.rowsWritten + 1; // and the totals
      this.trim(t, budget);
      this.setTotals(t);
      return true;
    });
  }

  /** Drops the oldest of all rooms until the window is within `budget` again, counted in `t`. */
  private trim(t: Totals, budget: number): void {
    if (t.bytes <= budget) return;
    const sql = this.ctx.storage.sql;
    // As many as it takes and no more: read lazily, so only those rows are read.
    let last: number | null = null;
    for (const old of sql.exec<{ seq: number; bytes: number }>('SELECT seq, bytes FROM entries ORDER BY seq')) {
      if (t.bytes <= budget) break;
      t.bytes -= old.bytes;
      t.entries -= 1;
      last = old.seq;
    }
    if (last === null) return;
    const dropped = sql.exec('DELETE FROM entries WHERE seq <= ?', last);
    dropped.toArray();
    t.written += dropped.rowsWritten;
  }

  /**
   * Makes a change of a line of `writer`'s (ADR 0016). An edit puts what the line says now in the place of what is kept of
   * it, where it stays as long as it would have, and keeps the change itself at the end of the window, for whoever has the
   * line already. A delete drops the line, its edit and the pieces of its file, and keeps the change alone. A line not kept
   * (any more) is changed all the same: a friend may have it. True once made, however often it is asked; false when
   * today's share of writes is used up: to be asked again.
   */
  change(room: string, { writer, on, entry, text, tag }: LineChange, budget = HISTORY_BUDGET_BYTES, now = Date.now()): boolean {
    const sql = this.ctx.storage.sql;
    return this.ctx.storage.transactionSync(() => {
      const t = this.totals(now);
      const rows = sql.exec<{ seq: number; id: string; bytes: number; entry: string; piece: number }>(`SELECT seq, id, bytes, entry, piece FROM entries WHERE room = ? AND writer = ? AND id IN (?, ?) AND piece != ${PIECE}`, room, writer, on, editId(on)).toArray();
      const line = rows.find((r) => r.id === on);
      const edit = rows.find((r) => r.id !== on);
      // Deleted is deleted; and this very edit is made already, its answer lost on the way.
      if (line?.piece === GONE || (text !== undefined && edit && (JSON.parse(edit.entry) as KeptChange).id === entry.id)) return true;
      if (t.written >= this.shares.written) return false;
      const drop = (ids: string[]) => {
        const dropped = sql.exec<{ bytes: number }>(`DELETE FROM entries WHERE room = ? AND writer = ? AND id IN (${ids.map(() => '?').join(', ')}) RETURNING bytes`, room, writer, ...ids);
        for (const d of dropped) { t.bytes -= d.bytes; t.entries -= 1; }
        t.written += dropped.rowsWritten;
      };
      const add = (id: string, piece: typeof EDIT | typeof GONE) => {
        const json = JSON.stringify(entry);
        const bytes = entryBytes(json);
        // Anew, not in the old row's place: the rows are in the order the Rooms' clocks had, which `prune` goes by.
        const added = sql.exec('INSERT INTO entries (room, writer, id, at, bytes, entry, piece) VALUES (?, ?, ?, ?, ?, ?, ?)', room, writer, id, entry.at, bytes, json, piece);
        t.bytes += bytes;
        t.entries += 1;
        t.written += added.rowsWritten;
      };
      if (text === undefined) {
        drop([on, editId(on), ...(tag === undefined ? [] : Array.from({ length: KEPT_PIECES_MAX }, (_, n) => pieceId(tag, n)))]);
        add(on, GONE);
      } else {
        const kept = line && (JSON.parse(line.entry) as KeptEntry);
        if (kept?.t === 'sealed') {
          const json = JSON.stringify({ ...kept, sealed: text });
          const bytes = entryBytes(json);
          t.written += sql.exec('UPDATE entries SET entry = ?, bytes = ? WHERE seq = ?', json, bytes, line!.seq).rowsWritten;
          t.bytes += bytes - line!.bytes;
        }
        if (edit) drop([editId(on)]);
        add(editId(on), EDIT);
      }
      t.written += 1; // the totals
      this.trim(t, budget);
      this.setTotals(t);
      return true;
    });
  }

  /** A piece of a file `room` keeps, sealed; null when it is not kept (any more), or today's share of rows read is used up. */
  piece(room: string, id: string, now = Date.now()): Uint8Array | null {
    const t = this.totals(now);
    if (t.read >= this.shares.read || t.written >= this.shares.written) return null;
    const cursor = this.ctx.storage.sql.exec<{ entry: ArrayBuffer }>('SELECT entry FROM entries WHERE room = ? AND id = ? AND piece = 1 AND at > ? LIMIT 1', room, id, now - HISTORY_KEEP_MS);
    const row = cursor.toArray()[0];
    // A miss writes nothing: a friend's app asks for a file nobody online has, which the server may never have had. What
    // misses read is counted in memory, against the same share, and written with the next totals: an eviction before
    // that forgets it, the Room's rate bounds it.
    if (!row || !(row.entry instanceof ArrayBuffer)) {
      this.count(now, 0, cursor.rowsRead + 1); // and the totals
      return null;
    }
    t.read += cursor.rowsRead;
    t.written += 1; // the totals
    this.setTotals(t);
    return new Uint8Array(row.entry);
  }

  /**
   * The entries of `room` kept after `since` (the Room's clock), oldest first: `max` of them, or `maxBytes` of their JSON,
   * at most, and whether there are more after those. Null once today's share of rows read or of syncs is used up
   * (`shares`): not known, which is not none.
   */
  since(room: string, since: number, now = Date.now(), max = SYNC_MAX, maxBytes = SYNC_BYTES_MAX): { entries: Array<KeptEntry | KeptChange>; more: boolean } | null {
    const t = this.totals(now);
    if (t.read >= this.shares.read || t.syncs >= this.shares.syncs) return null;
    // Texts, file announcements, reactions and changes of lines: not the pieces of files, which a browser asks for one by one (`piece`).
    // Nothing older than the window, though today's prune may not have dropped it yet.
    const from = Math.max(since, now - HISTORY_KEEP_MS);
    // Read lazily: one row past what fits says there is more, and no more rows are read than that.
    const cursor = this.ctx.storage.sql.exec<{ entry: string }>(`SELECT entry FROM entries WHERE room = ? AND at > ? AND piece != ${PIECE} ORDER BY at, seq`, room, from);
    const entries: Array<KeptEntry | KeptChange> = [];
    let bytes = 0;
    let more = false;
    for (const row of cursor) {
      if (entries.length >= max || (entries.length > 0 && bytes + row.entry.length > maxBytes)) { more = true; break; }
      entries.push(JSON.parse(row.entry) as KeptEntry | KeptChange);
      bytes += row.entry.length;
    }
    this.count(now, 1, cursor.rowsRead);
    return { entries, more };
  }

  /**
   * Drops every entry `writer` wrote in `room` up to `before` (the Room's clock): texts, their edits, file announcements
   * and pieces of files. That a line is deleted stays: it says nothing of what the line said, and a friend who was away
   * would keep the line without it. True when all are gone; false when today's share of writes had room for only some, or none: asked again, it
   * goes on from there.
   */
  forget(room: string, writer: string, before: number, now = Date.now()): boolean {
    const sql = this.ctx.storage.sql;
    return this.ctx.storage.transactionSync(() => {
      const t = this.totals(now);
      const fits = Math.floor((this.shares.written - t.written - 1) / ROWS_PER_DROP);
      if (fits <= 0) return false;
      const dropped = sql.exec<{ bytes: number }>(`DELETE FROM entries WHERE seq IN (SELECT seq FROM entries WHERE room = ? AND writer = ? AND at <= ? AND piece != ${GONE} LIMIT ?) RETURNING bytes`, room, writer, before, fits);
      const rows = dropped.toArray();
      t.read += dropped.rowsRead;
      for (const r of rows) t.bytes -= r.bytes;
      t.entries -= rows.length;
      t.written += dropped.rowsWritten + 1; // and the totals
      this.setTotals(t);
      return rows.length < fits;
    });
  }

  /** How full the window is, since when it reaches back, and what today used of the daily shares. */
  usage(now = Date.now()): HistoryUsage {
    const { bytes, entries, day, syncs, written, read } = this.totals(now);
    const oldest = this.ctx.storage.sql.exec<{ at: number }>('SELECT at FROM entries ORDER BY seq LIMIT 1').toArray()[0]?.at ?? null;
    return { bytes, budget: HISTORY_BUDGET_BYTES, entries, oldest, asOf: now, today: { day, syncs, written, read }, shares: this.shares };
  }
}
