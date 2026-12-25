// Edits and deletes in one room (ADR 0016, core/change.ts), as this browser has them: the newest change of each line, mine
// and friends', kept here (`changes:<roomId>`) and laid over every line the room shows or keeps, whichever came first; and
// mine that the server has not said it made, kept over a reload (`unsentChanges`) and sent again until it does. The lines
// themselves are client/room.ts's: `apply` tells it what changed.
import { changeRetryMs, changedLines, mergeChange, type StoredChange, type UnsentChange } from '../core/change';
import { sealChange, sealText } from '../core/sealed';
import { randomHex } from '../core/identity';
import { withinKeep } from '../core/kept';
import type { ClientMessage, ServerMessage, TextId } from '../core/protocol';
import { keepChanges, keepUnsentChanges, lineKey, loadChanges, loadUnsentChanges, type StoredText } from './history';

export function createChanges(opts: {
  roomId: string;
  key: CryptoKey;
  privateKey: CryptoKey;
  /** The key I go by in this room. */
  from: string;
  /** Sends a frame on the socket let in, if there is one. */
  send: (m: ClientMessage) => boolean;
  /** The tag the server keeps a deleted file's pieces under, or null while another line of mine has the file too. */
  tagOf: (hash: string, on: string) => Promise<string | null>;
  /** The Room's clock now, as near as it is known here. */
  now: () => number;
  /** These lines changed, by `lineKey`, and how: only what is news to this browser. */
  apply: (news: ReadonlyMap<string, StoredChange>) => void;
}) {
  const held = new Map<string, StoredChange>();
  /** The history was cleared here before what was kept was read: no words of it come back then (`clear`). */
  let cleared = false;
  const keep = (): void => { void keepChanges(opts.roomId, [...held.values()]); };
  const lay = (list: Iterable<StoredChange>): Map<string, StoredChange> => {
    const news = new Map<string, StoredChange>();
    for (const c of list) {
      const next = mergeChange(held.get(c.on), c);
      if (next) { held.set(c.on, next); news.set(c.on, next); }
    }
    return news;
  };
  /** Changes made or come: kept, then applied to the lines there are, where they are news. */
  const took = (list: Iterable<StoredChange>): void => {
    const news = lay(list);
    if (!news.size) return;
    keep();
    opts.apply(news);
  };

  /** Mine the server has not said it made, one per line, the newest. */
  let mine: UnsentChange[] = [];
  const asStored = (c: UnsentChange): StoredChange => ({ on: `${opts.from}:${c.on}`, text: c.text, at: c.at, kept: opts.now() });
  const keepMine = (): void => keepUnsentChanges(opts.roomId, mine);
  /** Reads what waits as the browser has it: as the room opens, and as this tab takes it back from another. */
  const readMine = (): void => {
    // One older than the window is of a line gone everywhere by now.
    mine = loadUnsentChanges(opts.roomId).filter((c) => withinKeep(c.at, Date.now()));
  };
  readMine();

  const loaded: Promise<void> = loadChanges(opts.roomId).catch((e: unknown) => { console.warn('changes not read', e); return []; }).then((list) => {
    lay(cleared ? list.filter((c) => c.text === null) : list);
    // Mine over them: written as they are made, where a reload right after may have cut the rest short.
    if (lay(mine.map(asStored)).size) keep();
  });

  /**
   * Seals a change of mine and sends it: on the socket let in, else with the next welcome. A text's words go a second time,
   * sealed as the text itself is, for the server to put in the place of what it keeps of it.
   */
  const sendOne = async (c: UnsentChange): Promise<void> => {
    const as = { key: opts.key, privateKey: opts.privateKey, roomId: opts.roomId, from: opts.from };
    const sealed = await sealChange({ ...as, id: c.id, change: { on: c.on, text: c.text, at: c.at } });
    const text = c.text === null ? null : await sealText({ ...as, id: c.on, text: c.text });
    const tag = c.hash === undefined ? null : await opts.tagOf(c.hash, `${opts.from}:${c.on}`);
    if (!mine.includes(c)) return; // a later change of the line took its place meanwhile, or this tab stepped back
    opts.send({ t: 'change', id: c.id, on: c.on, sealed, ...(text === null ? {} : { text }), ...(tag === null ? {} : { tag }) });
  };
  let retry: ReturnType<typeof setTimeout> | undefined;
  /** How often in a row the server did not take one. */
  let tries = 0;
  const sendMine = (): void => {
    clearTimeout(retry);
    retry = undefined;
    for (const c of mine) sendOne(c).catch((e: unknown) => console.error('sealing a change failed', e));
  };
  const again = (inMs: number): void => { retry ??= setTimeout(sendMine, inMs); };

  return {
    /** What was kept here is read. The room's lines are shown only then. */
    loaded,
    /** The newest change of every line changed, by `lineKey`; and of one. */
    held: held as ReadonlyMap<string, StoredChange>,
    of: (line: string): StoredChange | undefined => held.get(line),
    /** Lines kept as their changes leave them; the same list when none is of any of them. */
    over: (lines: readonly StoredText[]): readonly StoredText[] => changedLines(lines, lineKey, held),
    took,
    /**
     * Changes a line of mine: its text, or null to delete it. It shows at once, and goes to the friends and the server now
     * or with the next welcome. `hash`: a deleted file's whose pieces the server may keep.
     */
    make: (on: TextId, text: string | null, hash?: string): void => {
      const was = held.get(`${opts.from}:${on}`);
      if (was?.text === null) return;
      // Later than the change before it, by this clock, should it have gone back since.
      const c: UnsentChange = { id: randomHex(12), on, text, at: Math.max(Date.now(), (was?.at ?? 0) + 1), ...(hash === undefined ? {} : { hash }) };
      mine = [...mine.filter((m) => m.on !== on), c];
      keepMine();
      took([asStored(c)]);
      sendOne(c).catch((e: unknown) => console.error('sealing a change failed', e));
    },
    /** Every change of mine that waits, on the socket let in now. */
    sendMine: (): void => { tries = 0; sendMine(); },
    /** The server says whether it made one of mine. Not made (its share of the day used up, say), it goes again later. */
    answered: (m: Extract<ServerMessage, { t: 'changed' }>): void => {
      if (!mine.some((c) => c.id === m.id)) return; // a later one of the line waits, or none
      if (!m.done) { again(changeRetryMs(tries++)); return; }
      tries = 0;
      mine = mine.filter((c) => c.id !== m.id);
      keepMine();
    },
    /** The Room refused one for too many frames at once: all that wait go again in a moment. */
    refused: (inMs: number): void => { if (mine.length) again(inMs); },
    waiting: (): boolean => mine.length > 0,
    /** Another tab has the room, and what waits with it: it reads it from the browser. */
    stepBack: (): void => { mine = []; clearTimeout(retry); retry = undefined; },
    /** This tab has the room again: with what waits as the other left it. */
    takeBack: (): void => { readMine(); took(mine.map(asStored)); },
    /** What I wrote here goes from the server (`forgetMine`): no words of mine follow. What I deleted stays to be deleted. */
    forgetWords: (): void => { mine = mine.filter((c) => c.text === null); keepMine(); },
    /**
     * The history was cleared here: the edits go with their lines, words and all. That a line is deleted stays, saying
     * nothing of what it said: the server may bring the line once more before the delete reached it.
     */
    clear: (): void => {
      cleared = true;
      for (const [on, c] of held) if (c.text !== null) held.delete(on);
      keep();
    },
    stop: (): void => clearTimeout(retry),
  };
}
