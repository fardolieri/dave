import { createEffect, createMemo, createRoot, createSignal, getOwner, onCleanup, runWithOwner, untrack } from 'solid-js';
import posthog from './posthog';
import { identityOf, sameIdentity, type Identity, type Person } from '../core/protocol';
import type { PrivateThread } from '../core/chatlog';
import type { Chip } from '../core/reaction';
import type { PairKey } from '../core/pairs';
import { pairSecret, verifyPrivateTextKey } from '../core/sealed';
import { authKeyOf, pieceKeyOf, roomIdOf, textKeyOf } from '../core/rooms';
import { forgetPrivate, loadPrivateThreads, touchPrivateThread } from './history';
import { local } from './storage';
import { pairIdentity, type LocalIdentity } from './identity';
import type { ChatLine, createRoom, PreparedFile } from './room';

type Room = ReturnType<typeof createRoom>;
/** Rooms of two made at once as a browser starts, and the gap between the rest (`slot`). */
const PAIRS_AT_ONCE = 8;
const PAIR_GAP_MS = 1500;
/** What a room of two needs to be made: the rest (my name and picture, the hold) the caller adds. `friend`: whose it is, by their own key. */
export type PairRoomOptions = { friend: string; identity: LocalIdentity; roomId: string; authKey: string; textKey: CryptoKey; pieceKey: CryptoKey; shown: () => boolean };

/** My room of two with a friend (ADR 0011): the room, the key I go by in it, and the friend's fingerprint to show them by. */
type Pair = { friend: string; room: Room; mine: string; fingerprint: string; key: string };


/**
 * My private conversations (ADR 0011): one per friend, each its own room of two, derived by both of us from our private
 * text keys (core/sealed.ts, `pairSecret`), which I go into under a key made for that conversation alone
 * (client/identity.ts, `pairIdentity`). It is a room like any other underneath: texts and files go sealed, the server
 * keeps them for whoever was away (ADR 0009), and the conversation syncs as a room does. The server sees a room of two
 * keys found nowhere else.
 *
 * A room of two is made for every friend whose private text key this browser has seen published in a room of mine
 * (`pairKeys`, kept), so a friend can write to me while we share no room online, and I get it when I come.
 *
 * What this adds to the rooms: the friend shown by their own key and fingerprint, not the one they go by there, and the
 * list of conversations (`privateThreads`).
 */
export function createPrivates(opts: {
  identity: LocalIdentity;
  rooms: () => Array<{ room: Room; name: string }>;
  makeRoom: (o: PairRoomOptions) => Room;
}) {
  const me = opts.identity.publicKey;
  const owner = getOwner();
  let disposed = false;
  const disposers = new Map<string, () => void>();
  onCleanup(() => { disposed = true; for (const d of disposers.values()) d(); disposers.clear(); });

  /** Conversations deleted before their room of two was made, and whether what I wrote goes from the server too. */
  const deletedEarly = new Map<string, boolean>();
  /** The rooms of two made so far, by friend. */
  const pairs = new Map<string, Pair>();
  const [pairsChanged, setPairsChanged] = createSignal(0);
  const pairOf = (friend: string): Pair | undefined => { pairsChanged(); return pairs.get(friend); };
  /** Friends whose room of two is being made: known here, so nothing is said to be missing meanwhile (`blocked`, `opened`). */
  const making = new Map<string, string>();
  /**
   * Rooms of two connect one every PAIR_GAP_MS at most, after the first few: a browser that knows many friends opens a
   * socket for each as it starts, and the Worker lets an IP open 60 a minute (wrangler.jsonc), its rooms' among them.
   */
  let nextStart = 0;
  let started = 0;
  /** Pairs waiting for their slot, by friend: the one whose conversation is opened, or about to be, goes at once (`open`, `expect`). */
  const queued = new Map<string, () => void>();
  let expected: string | null = null;
  const slot = async (friend: string): Promise<void> => {
    if (started++ < PAIRS_AT_ONCE || untrack(openWith) === friend || expected === friend) return;
    const now = Date.now();
    const at = Math.max(now, nextStart);
    nextStart = at + PAIR_GAP_MS;
    if (at > now) await new Promise<void>((resolve) => { const t = setTimeout(go, at - now); function go() { clearTimeout(t); queued.delete(friend); resolve(); } queued.set(friend, go); });
  };

  /** Makes the room of two with a friend, from their private text key; one there already for another key goes first. */
  async function makePair(friend: string, k: PairKey): Promise<void> {
    const privateTexts = opts.identity.privateTexts;
    if (!privateTexts || friend === me || pairs.get(friend)?.key === k.key || making.get(friend) === k.key) return;
    making.set(friend, k.key);
    try {
      // The key I go by is read meanwhile: with a notification tapped, this is what its conversation waits for.
      const [secret, identity] = await Promise.all([pairSecret({ mine: privateTexts.keys.privateKey, theirs: k.key, me, them: friend }), pairIdentity(friend)]);
      if (!secret) return;
      const [roomId, authKey, textKey, pieceKey] = await Promise.all([roomIdOf(secret), authKeyOf(secret), textKeyOf(secret), pieceKeyOf(secret)]);
      if (disposed || making.get(friend) !== k.key) return;
      await slot(friend);
      if (disposed || making.get(friend) !== k.key) return;
      disposers.get(friend)?.();
      const room = runWithOwner(owner, () => createRoot((dispose) => {
        disposers.set(friend, dispose);
        const room = opts.makeRoom({ friend, identity, roomId, authKey, textKey, pieceKey, shown: () => openWith() === friend });
        watch(friend, room);
        return room;
      }));
      // Deleted before its room of two was made: cleared now, what waited to go dropped, and what I wrote deleted from the
      // server if asked.
      const deleted = deletedEarly.get(friend);
      if (deleted !== undefined) {
        deletedEarly.delete(friend);
        room.dropUnsent();
        if (deleted) room.forgetMine();
        void room.clearHistory();
      }
      const pair = { friend, room, mine: identity.publicKey, fingerprint: k.fingerprint, key: k.key };
      pairs.set(friend, pair);
    } catch (e) {
      console.warn('room of two not made', e);
    } finally {
      if (making.get(friend) === k.key) { making.delete(friend); setPairsChanged((n) => n + 1); }
    }
  }

  // Every friend whose key I kept, from the start; every friend whose key a room of mine lists, checked, from then on.
  const known = local.read('pairKeys');
  for (const [friend, k] of Object.entries(known)) void makePair(friend, k);
  const checking = new Set<string>();
  createEffect(() => opts.rooms().flatMap((l) => l.room.people()).filter((p) => p.publicKey !== me && p.privateTexts), (people) => {
    for (const p of people) {
      const published = p.privateTexts!;
      const check = `${p.publicKey}:${published.key}`;
      if (known[p.publicKey]?.key === published.key) { void makePair(p.publicKey, known[p.publicKey]!); continue; }
      if (checking.has(check)) continue;
      checking.add(check);
      void verifyPrivateTextKey({ identity: p.publicKey, key: published.key, sig: published.sig }).then((ok) => {
        if (!ok) { console.warn('private text key rejected'); return; } // only a server that tampers, or a client that cheats
        const k: PairKey = { key: published.key, sig: published.sig, fingerprint: p.fingerprint };
        known[p.publicKey] = k;
        local.set('pairKeys', JSON.stringify({ ...local.read('pairKeys'), [p.publicKey]: k }));
        void makePair(p.publicKey, k);
      }).finally(() => checking.delete(check));
    }
  });

  // What is decided on is kept in plain values, mirrored to signals for the screen (client/contacts.ts).
  /** The conversations, most recent first: those kept, and one opened that has no text yet. */
  let threadList: PrivateThread[] = [];
  const [threads, setThreads] = createSignal<PrivateThread[]>([]);
  const commitThreads = (next: PrivateThread[]) => { threadList = next.sort((a, b) => b.at - a.at); setThreads([...threadList]); };
  /**
   * Conversations deleted in this page, and when: a list read before the delete does not bring them back, nor their
   * room of two's lines from before it; a text after it does.
   */
  const forgotten = new Map<string, number>();
  const loaded = loadPrivateThreads().then((kept) => {
    const now = threadList;
    commitThreads([...now.map((n) => ({ ...n, at: Math.max(n.at, kept.find((k) => k.friend.publicKey === n.friend.publicKey)?.at ?? 0) })), ...kept.filter((t) => !now.some((n) => n.friend.publicKey === t.friend.publicKey) && !forgotten.has(t.friend.publicKey))]);
  }, (e: unknown) => console.warn('private conversation list read failed', e));
  const addThread = (friend: Identity, at: number) => {
    forgotten.delete(friend.publicKey);
    const was = threadList.find((t) => t.friend.publicKey === friend.publicKey);
    if (was && was.at >= at && sameIdentity(was.friend, friend)) return;
    commitThreads([{ friend, at: Math.max(at, was?.at ?? 0) }, ...threadList.filter((t) => t !== was)]);
    if (at > 0) void touchPrivateThread(friend, Math.max(at, was?.at ?? 0));
  };

  /** A friend as shown: as a room of mine lists them now, else as the conversation list had them, else as our room of two does, else `fallback`. */
  const friendNow = (friend: string, fallback?: Identity): Identity => {
    const listed = whereIs(friend)[0]?.person;
    if (listed) return identityOf(listed);
    const thread = threadList.find((t) => t.friend.publicKey === friend)?.friend;
    if (thread) return thread;
    const pair = pairs.get(friend);
    const there = pair ? pair.room.people().find((p) => p.publicKey !== pair.mine) : undefined;
    if (fallback && (!there || there.name === there.fingerprint)) return fallback; // there, and their name not opened yet
    return { publicKey: friend, fingerprint: pair?.fingerprint ?? known[friend]?.fingerprint ?? '', name: there?.name ?? 'Friend', ...(there?.picture ? { picture: there.picture } : {}) };
  };

  /**
   * A line of a room of two as the conversation shows it: by the friend's own key and fingerprint, or mine, not by the
   * keys we go by there. The same object for the same line, so the chat does not draw it again.
   */
  const shownLines = new WeakMap<ChatLine, ChatLine>();
  const asShown = (pair: Pair, l: ChatLine): ChatLine => {
    if (l.kind === 'system') return l;
    let shown = shownLines.get(l);
    if (!shown) {
      shown = { ...l, from: shownAs(pair, l.from) };
      shownLines.set(l, shown);
    }
    return shown;
  };
  /** Who wrote or reacted in a room of two, as the conversation shows them: by the friend's own key, or mine. */
  const shownAs = (pair: Pair, from: Identity): Identity => {
    const mine = from.publicKey === pair.mine;
    return { publicKey: mine ? me : pair.friend, fingerprint: mine ? opts.identity.fingerprint : pair.fingerprint, name: from.name, ...(from.picture ? { picture: from.picture } : {}) };
  };

  /** Keeps the conversation list in step with a room of two: listed once it has a line, at its newest, and its cue. */
  function watch(friend: string, room: Room): void {
    createEffect(() => {
      const pair = pairs.get(friend);
      const last = room.lines().filter((l) => l.kind !== 'system').at(-1);
      const shown = last && pair ? asShown(pair, last) : null;
      return shown && shown.kind !== 'system' ? { at: shown.at, from: shown.from } : null;
    }, (last) => {
      if (!last || last.at <= (forgotten.get(friend) ?? -Infinity)) return;
      // Their name as they wrote last, if they did: they may be online in none of my rooms.
      untrack(() => addThread(last.from.publicKey === friend ? identityOf(last.from) : friendNow(friend), last.at));
    });
    const stop = room.onText(() => { for (const l of textListeners) l(); });
    onCleanup(stop);
  }

  const textListeners = new Set<() => void>();
  /** The friend whose conversation is open, by key: on screen, or behind my own page, which is over it as over a room. */
  const [conversation, setConversation] = createSignal<string | null>(null);
  const [ownPage, setOwnPage] = createSignal(false);
  /** The friend whose conversation is on screen, by key, or me while my own page is; null while a room is. */
  const openWith = (): string | null => (ownPage() ? me : conversation());
  // Nothing is unread in the conversation on screen: it is read as it comes on screen, and what comes while it is up is
  // read as it comes (`shown`, client/room.ts).
  createEffect(() => { const k = openWith(); return k ? pairOf(k) : undefined; }, (pair) => {
    if (pair && untrack(pair.room.unread) > 0) pair.room.markRead();
  });

  /** A conversation only looked at (a click on a friend is how I see who they are) leaves the list again as I leave it. */
  const dropIfEmpty = (friend: string | null): void => {
    if (!friend || threadList.find((t) => t.friend.publicKey === friend)?.at) return;
    if (pairs.get(friend)?.room.lines().length) return;
    commitThreads(threadList.filter((t) => t.friend.publicKey !== friend));
  };

  /** A room that can carry anything: not one refused, or stepped back for another tab. */
  const usable = (room: Room): boolean => room.status().kind !== 'refused' && room.status().kind !== 'elsewhere';
  /** Where a friend is now: the rooms of mine that list them, with their entry there. Not a room refused or stepped back. */
  const whereIs = (friend: string): Array<{ room: Room; name: string; person: Person }> =>
    opts.rooms().flatMap((l) => {
      if (!usable(l.room)) return [];
      const person = l.room.people().find((p) => p.publicKey === friend);
      return person ? [{ ...l, person }] : [];
    });

  const listed = createMemo((): PrivateThread[] => threads(), { equals: (a, b) => a.length === b.length && a.every((t, i) => t.at === b[i]!.at && sameIdentity(t.friend, b[i]!.friend)) });

  return {
    /** The conversations, most recent first. */
    threads: listed,
    unread: (friend: string): number => (openWith() === friend ? 0 : pairOf(friend)?.room.unread() ?? 0),
    /** From where the conversation was unread as it was read, this time on screen: its log folds nothing from there on. */
    readFrom: (friend: string): number | null => pairOf(friend)?.room.readFrom() ?? null,
    openWith, conversation,
    /** Resolves once the kept conversation list is in: a friend is known by it, should no room list them yet. */
    loaded,
    /** The friends whose room of two is made, by key, and one of them as shown now. */
    friends: (): string[] => { pairsChanged(); return [...pairs.keys()]; },
    friendNow: (friend: string, fallback?: Identity): Identity => { threads(); return friendNow(friend, fallback); },
    /** The rooms of two made so far, as they are now: for what a time hidden did to them (client/away.ts). */
    rooms: () => [...pairs.values()].map((p) => p.room),
    /** The conversation with this friend is to open as soon as it can: its room of two waits for no other. */
    expect: (friend: string): void => { expected = friend; queued.get(friend)?.(); },
    /** Puts the conversation with this friend on screen: it is read, and listed from now on. With myself there is none: my own page. */
    open: (friend: Identity): void => {
      const key = friend.publicKey;
      const opening = openWith() !== key;
      if (key === me) { setOwnPage(true); posthog.capture('profile_opened', { own: true }); return; }
      if (conversation() !== key) dropIfEmpty(untrack(conversation));
      if (!threadList.some((t) => t.friend.publicKey === key)) addThread(identityOf(friend), 0);
      setConversation(key);
      setOwnPage(false);
      queued.get(key)?.(); // its room of two, waiting to connect: now
      pairs.get(key)?.room.markRead(opening);
      posthog.capture('private_opened');
    },
    /** Back to the room on screen. */
    close: (): void => { dropIfEmpty(untrack(conversation)); setConversation(null); setOwnPage(false); },
    /** Off my own page, back to what it is over. */
    closeOwn: (): void => { setOwnPage(false); },
    /** Fires for a friend's private text that came live, once per text (the message cue). */
    onText: (l: () => void) => { textListeners.add(l); return () => { textListeners.delete(l); }; },
    /** A conversation's lines: our room of two's, my own still on their way last. */
    lines: (friend: string): ChatLine[] => {
      const pair = pairOf(friend);
      return pair ? pair.room.lines().map((l) => asShown(pair, l)) : [];
    },
    /** The reactions under a line of the conversation (ADR 0015), by who reacted as the conversation shows them. */
    reactions: (friend: string, line: string): Chip[] => {
      const pair = pairOf(friend);
      return pair ? pair.room.reactions(line).map((c) => ({ ...c, who: c.who.map((w) => shownAs(pair, w)) })) : [];
    },
    /** Puts my reaction under a line of the conversation, or takes it back (client/room.ts, `react`). */
    react: (friend: string, line: string, emoji: string): void => { pairs.get(friend)?.room.react(line, emoji); },
    /** Changes what a text of mine in the conversation says, or deletes a line of mine (ADR 0016; client/room.ts). */
    editText: (friend: string, line: string, text: string): void => { pairs.get(friend)?.room.editText(line, text); },
    deleteLine: (friend: string, line: string): void => { pairs.get(friend)?.room.deleteLine(line); },
    /** Whether a text to this friend would go out now: our room of two is connected. */
    connected: (friend: string): boolean => pairOf(friend)?.room.status().kind === 'connected',
    /** Whether the conversation shows what this browser has of it: a moment after the page opened it only looks empty. */
    opened: (friend: string): boolean => { const pair = pairOf(friend); return pair ? pair.room.opened() : !making.has(friend); },
    /** Our room of two, if made: its state is the conversation's. */
    via: (friend: string): Room | null => pairOf(friend)?.room ?? null,
    /**
     * Deletes a conversation from this browser: its texts, what the server keeps of it from here on, its place in the list;
     * with `mine`, what I wrote in it from the server's history too (ADR 0009).
     */
    forget: (friend: string, mine = false): void => {
      if (untrack(conversation) === friend) setConversation(null);
      // By the Room's clock, as the room clears it (`clearHistory`): the newest line's, else this browser's.
      forgotten.set(friend, pairs.get(friend)?.room.newestAt() ?? Date.now());
      commitThreads(threadList.filter((t) => t.friend.publicKey !== friend));
      // What waits to go to them goes unsent; what the server keeps of it is not brought back (`historyFrom`).
      const pair = pairs.get(friend);
      if (pair) {
        pair.room.dropUnsent();
        if (mine) pair.room.forgetMine();
        void pair.room.clearHistory();
      } else deletedEarly.set(friend, mine);
      void forgetPrivate(friend);
      posthog.capture('private_forgotten', { mine });
    },
    whereIs,
    /** The rooms where I see the friend now, connected ones only: a room down still lists who was there before. */
    onlineIn: (friend: string): string[] => whereIs(friend).filter((w) => w.room.status().kind === 'connected').map((w) => w.name),
    /** Why I cannot write to this friend now, or null when I can: once our room of two is made, whether they are online or not. */
    blocked: (friend: string): string | null => {
      if (!opts.identity.privateTexts) return "this browser can't keep a private text key";
      const pair = pairOf(friend);
      if (pair) {
        const status = pair.room.status().kind;
        return status === 'elsewhere' ? 'open in another tab of this browser' : status === 'refused' ? 'the server refused this conversation' : null;
      }
      if (making.has(friend)) return null; // a text sent now stays in the composer (`send`)
      const there = whereIs(friend);
      if (there.length && !there.some((w) => w.person.privateTexts)) return "their app can't take private texts (out of date?)";
      if (there.length) return 'getting ready…';
      // A conversation listed from before: their key comes with them, the next time we share a room online.
      return threads().some((t) => t.friend.publicKey === friend && t.at > 0) ? 'you can write once you both are online in one of your rooms' : 'not met in any of your rooms yet';
    },
    /** Where a file in a conversation is, in this browser (client/room.ts, `Attachment`). */
    attachment: (hash: string, friend: string) => pairOf(friend)?.room.attachment(hash),
    pull: (hash: string, friend: string): void => pairs.get(friend)?.room.pull(hash),
    cancelPull: (hash: string, friend: string): void => pairs.get(friend)?.room.cancelPull(hash),
    /** Sends a file to a friend through our room of two; false when it is not made. */
    sendFile: (friend: string, prepared: PreparedFile): boolean => {
      const pair = pairs.get(friend);
      if (!pair || !usable(pair.room)) return false;
      pair.room.sendPrepared(prepared);
      posthog.capture('private_text_sent', { file: true });
      return true;
    },
    /**
     * Sends a private text through our room of two: its id; null for one too long, which the conversation says was not
     * sent; false when the room is not made, and the text stays in the composer.
     */
    send: (friend: string, text: string): string | null | false => {
      const pair = pairs.get(friend);
      if (!pair || !usable(pair.room)) return false;
      const id = pair.room.sendText(text);
      posthog.capture('private_text_sent');
      return id;
    },
    /** A `/yt` or `/gif` of mine to a friend sent no video or GIF (client/room.ts, `rollEnded`). */
    rollEnded: (friend: string, text: string, rolled: string): void => { pairs.get(friend)?.room.rollEnded(text, rolled); },
    /** My name and picture changed: in every room of two too. */
    rename: (name: string): void => { for (const p of pairs.values()) p.room.rename(name); },
    setPicture: (picture: string | null): void => { for (const p of pairs.values()) p.room.setPicture(picture); },
    /** Taking the rooms back from another tab: the rooms of two too. */
    takeOver: (): void => { for (const p of pairs.values()) p.room.takeOver(); },
  };
}
