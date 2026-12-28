import { randomHex } from '../core/identity';
import { GOT_WAIT_MS, PUSH_EVERY_MS, sealHint, toGive, type Given } from '../core/push';
import { openGiven, sealGiven } from '../core/sealed';
import type { ClientMessage, KeptPass, TextId } from '../core/protocol';
import { keepPushPlace } from './history';
import { exposeHooks } from './hooks';
import { sendPush } from './push';

/** How long a text to a friend who is not online waits for others written right after it, to go as one push. */
const GATHER_MS = 1_000;
/** A push the network or the push service did not take goes again after these. */
const RETRY_MS = [5_000, 30_000];

/** This browser's notifications (client/push.ts, `createPushes`), as one conversation needs them. */
type Mine = {
  want: (friend: string) => { on: boolean; gen: string } | null;
  take: () => Promise<{ pass: string; gen: string } | null>;
  isOn: () => boolean;
  ready: Promise<void>;
  closeNotes: (roomId: string) => void;
};
/** What a private conversation's room tells its notifications (client/room.ts), and asks of them. */
export type RoomPush = ReturnType<typeof createRoomPush>;

/**
 * Notifications in one private conversation (ADR 0017). My side: the friend's app has a pass of mine while mine are on and
 * they are not muted, and is told when that changes. Theirs: a text of mine the server keeps is pushed to them, unless a
 * page of theirs on screen says it came (`got`). Several in a row go as one push, PUSH_EVERY_MS apart at most.
 */
export function createRoomPush(pushes: Mine, opts: {
  friend: string; roomId: string; textKey: CryptoKey; privateKey: CryptoKey;
  /** The key I go by in this room. */
  from: string;
  send: (m: ClientMessage) => boolean;
  /** The Room's clock, as near as this browser knows it. */
  roomNow: () => number;
  /** Whether the friend is attached to the room now. */
  online: () => boolean;
  /** Takes what the service worker fetched while this page was not looking (client/room.ts, `takeInbox`). */
  takeInbox: () => void;
  /** Asks the room's socket for a sign of life: news came for it by push, which it should have brought. */
  probe: () => void;
}) {
  /** The Room on this socket takes passes, as its welcome said. */
  let able = false;
  /** What the server has of mine as of this socket's sync, and what the friend gave me: undefined until it said. */
  let mine: (Given & { kept: number }) | null | undefined;
  let theirs: Given | null | undefined;
  /** Whether `theirs` is as the server has it now: while this socket's sync is out, they may have given another meanwhile. */
  let known = false;
  /** A pass of theirs the server said is no good any more: nothing is pushed until they give another. */
  let dead: string | null = null;
  let stopped = false;
  const every = (exposeHooks && (window as unknown as { __davePushEveryMs?: number }).__davePushEveryMs) || PUSH_EVERY_MS;

  /** Passes are opened in the order they came. */
  let chain: Promise<void> = Promise.resolve();
  const inTurn = (work: () => Promise<void>): void => { chain = chain.then(work).catch((e: unknown) => console.error('a pass could not be handled', e)); };
  async function took(m: KeptPass): Promise<void> {
    const given = await openGiven({ key: opts.textKey, roomId: opts.roomId, id: m.id, from: m.from.publicKey, sealed: m.sealed });
    if (!given) { console.warn('pass rejected'); return; } // only a server that tampers, or a client that cheats
    if (m.from.publicKey === opts.from) { if (!mine || given.at >= mine.at) mine = { ...given, kept: m.at }; return; }
    if (!theirs || given.at >= theirs.at) theirs = given;
  }

  /** Tells the friend's app how mine stands, where that is not what the server has. */
  function check(): void {
    inTurn(() => settle(null));
    place();
  }
  let taking = false;
  /** `taken`: a pass to give, had for this. Without one it is asked for, not in turn: theirs come in meanwhile. */
  async function settle(taken: { pass: string; gen: string } | null): Promise<void> {
    if (stopped || !able || mine === undefined) return;
    const want = pushes.want(opts.friend);
    if (!want || !toGive(mine, want, opts.roomNow())) return;
    if (want.on && taken?.gen !== want.gen) {
      if (taking) return;
      taking = true;
      void pushes.take().then((t) => {
        taking = false;
        if (t) inTurn(() => settle(t));
        else if (pushes.want(opts.friend)?.gen !== want.gen) check(); // changed while it was fetched
      });
      return;
    }
    const given: Given = { pass: want.on ? taken!.pass : null, gen: want.gen, at: Math.max(Date.now(), (mine?.at ?? 0) + 1) };
    const id = randomHex(12);
    const sealed = await sealGiven({ key: opts.textKey, privateKey: opts.privateKey, roomId: opts.roomId, id, from: opts.from, given });
    // Lost with its socket or not kept, the next sync shows the one before, and it is given again.
    if (!stopped && opts.send({ t: 'pass', sealed, id })) mine = { ...given, kept: opts.roomNow() };
  }

  /** My texts out, oldest first, each with when the server took it once it said it keeps it. */
  const out = new Map<TextId, number | null>();
  /** Up to when there is news to push, sealed, and when that goes. */
  let ready: { at: number; hint: string } | null = null;
  let dueAt: number | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let pushedAt = -Infinity;
  let tries = 0;
  /** Which news still counts: a push under way as the news was dropped is not tried again. */
  let era = 0;
  /** Lets go of what waits to be pushed, and of what the server keeps already. */
  const discard = (): void => {
    era++;
    ready = null;
    dueAt = null;
    tries = 0;
    clearTimeout(timer);
    for (const [id, at] of out) if (at !== null) out.delete(id);
  };
  const hidden = (): boolean => document.visibilityState === 'hidden';

  function plan(): void {
    clearTimeout(timer);
    if (!theirs?.pass || theirs.pass === dead) {
      // They take no pushes, or none by the pass I have: nothing waits for one that may come one day. While that is as
      // the last socket had it, it waits for this one's sync.
      if (known) discard();
      return;
    }
    if (stopped || !ready) return;
    const now = Date.now();
    // From the first text that waits, so one after another does not put the push off for good.
    dueAt ??= Math.max(now + (opts.online() ? GOT_WAIT_MS : GATHER_MS), pushedAt + every);
    // A page out of sight may be stopped any moment, and its timers with it: at once then, the first of several texts the
    // server takes one after another; the others wait their turn, together. Should the friend be looking, their service
    // worker shows nothing.
    if (hidden()) dueAt = Math.min(dueAt, Math.max(now, pushedAt + every));
    if (hidden() && dueAt <= now) { go(); return; }
    timer = setTimeout(go, dueAt - now);
  }
  function go(): void {
    clearTimeout(timer);
    const pass = theirs?.pass;
    const news = ready;
    if (stopped || !news || !pass || pass === dead) return;
    ready = null;
    dueAt = null;
    pushedAt = Date.now();
    for (const [id, at] of out) if (at !== null && at <= news.at) out.delete(id);
    const mine = era;
    void sendPush(pass, news.hint).then((r) => {
      if (r.ok) { tries = 0; return; }
      if (r.status !== 410 && r.status !== 400 && r.status !== 404) throw new Error(String(r.status));
      dead = pass;
      // They gave another meanwhile, or this socket's sync may bring one: by that one, then.
      if (era === mine && (!known || (theirs?.pass && theirs.pass !== pass))) ready ??= news;
      plan();
    }).catch(() => {
      if (stopped || era !== mine) return;
      const wait = RETRY_MS[tries++];
      if (wait === undefined) { tries = 0; return; }
      // With what came meanwhile, if anything did.
      ready ??= news;
      dueAt ??= Date.now() + wait;
      clearTimeout(timer);
      timer = setTimeout(go, Math.max(0, dueAt - Date.now()));
    });
  }
  /** As the page leaves the screen what waits goes, its turn or not. */
  const left = (): void => { if (hidden()) go(); else place(); };
  document.addEventListener('visibilitychange', left);
  window.addEventListener('pagehide', go);

  /** Up to when the friend's lines are read, as last told to the service worker. */
  let read: number | null = null;
  let placing = false;
  /** A line of the friend's was deleted since the service worker was last told. */
  let lineGone = false;
  let standing: (() => { unreadSince: number; newest: number | null }) | null = null;
  /** Tells the service worker where this room stands (client/history.ts, `keepPushPlace`), once for all of a moment's changes. */
  function place(gone = false): void {
    lineGone ||= gone;
    if (placing || stopped || !standing || !pushes.isOn()) return;
    placing = true;
    void Promise.resolve().then(() => {
      placing = false;
      if (stopped) return;
      const { unreadSince, newest } = standing!();
      const was = read;
      // A conversation open on a page nobody looks at is not read: what comes meanwhile is a notification's to say.
      if (unreadSince) read = Math.max(read ?? 0, unreadSince - 1);
      else if (read === null || !hidden()) read = Math.max(read ?? 0, newest ?? 0);
      // Read here, or deleted by its writer with nothing else unread, on screen or not: a notification says no more of it.
      if (!unreadSince && ((!hidden() && read !== was) || (lineGone && (newest ?? 0) <= (read ?? 0)))) pushes.closeNotes(opts.roomId);
      lineGone = false;
      void keepPushPlace(opts.roomId, read ?? 0);
    });
  }

  return {
    /** A socket was let in: nothing is known of passes until its sync is answered. */
    welcome: (takesPasses: boolean): void => { able = takesPasses; mine = undefined; known = false; },
    on: (): boolean => pushes.isOn(),
    /** Before, `on` does not know yet. */
    ready: pushes.ready,
    /** Whether the server is to say that it keeps a text (`ack`). */
    able: (): boolean => able,
    /** Everyone's last pass, with a sync's answer: none of mine there means none is kept. Null: the server could not say. */
    passes: (list: readonly KeptPass[] | null): void => {
      inTurn(async () => {
        // Not told is not that they gave none since: a pass had before still serves, and if it is found dead, or there is
        // none, the news waits for the next sync.
        if (!list) return;
        known = true;
        mine = null;
        // The server's word on what it has of theirs, too: a delete there is one here.
        for (const m of list) await took(m);
        theirs ??= null;
      });
      check();
      inTurn(async () => plan());
    },
    pass: (m: KeptPass): void => { inTurn(async () => { await took(m); if (m.from.publicKey !== opts.from) known = true; plan(); }); },
    /** A text or file of mine went out; the server keeps it; a page of theirs on screen has it. */
    sent: (id: TextId): void => { if (able) out.set(id, out.get(id) ?? null); },
    saved: (id: TextId, at: number): void => {
      if (!out.has(id) || out.get(id) !== null) return;
      out.set(id, at);
      void sealHint(opts.textKey, opts.roomId, at).then((hint) => {
        if (stopped || !out.has(id)) return; // they have it already
        if (!ready || at > ready.at) ready = { at, hint };
        tries = 0;
        plan();
      });
    },
    got: (id: TextId): void => {
      if (!out.has(id)) return;
      // They look at the app: what went before it they have too.
      for (const k of out.keys()) { out.delete(k); if (k === id) break; }
      if (![...out.values()].some((at) => at !== null)) discard();
    },
    /** A friend's text came: their app need not push it, if I am looking at mine and gave them a pass. */
    came: (from: string, id: TextId): void => { if (able && mine?.pass && !hidden()) opts.send({ t: 'got', to: from, id }); },
    place: (): void => place(),
    /** A line of the friend's was deleted, by them, and is gone from here. */
    gone: (): void => place(true),
    /** The history here is read: how the room stands from now on, and up to when it was read as the last page left it. */
    stands: (f: NonNullable<typeof standing>, was: number | null): void => { standing = f; read = was; place(); },
    check,
    /** A push came while this page is on screen, so the socket may be dead: it is asked, and what the worker has is taken. */
    news: (): void => { opts.probe(); opts.takeInbox(); },
    /** The page is looked at again: what the worker fetched meanwhile is taken, whether or not a socket comes. */
    shown: (): void => { opts.takeInbox(); },
    /** A cleared conversation leaves neither a push to send nor a preview on this device. */
    drop: (): void => { out.clear(); discard(); pushes.closeNotes(opts.roomId); },
    stop: (): void => {
      go(); // what is due and kept goes now: the page closes, or another tab takes over
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', left);
      window.removeEventListener('pagehide', go);
    },
  };
}
