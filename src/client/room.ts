import { createEffect, createMemo, createSignal, onCleanup, untrack } from 'solid-js';
import posthog, { onConsentChange, telemetryOn } from './posthog';
import { buildAuthMessage, fromBase64Url, randomHex, toBase64Url } from '../core/identity';
import { openChange, openFile, openPiece, openProfile, openReaction, openText, sealFile, sealPiece, sealProfile, sealReaction, sealText, type Profile } from '../core/sealed';
import { chipsOf, isLineRef, isReactionEmoji, mergeReaction, reactionKey, toggled, type Chip, type Reaction, type StoredReaction } from '../core/reaction';
import { changedLine, type StoredChange } from '../core/change';
import { createChanges } from './changes';
import type { createRoomPush, RoomPush } from './roompush';
import { keptInInbox, parsePushInbox, parsePushPlace, takenFromInbox } from '../core/push';
import { idbGet, idbUpdate } from './storage';
import { MAX_FILE_BYTES, MAX_FILE_NAME, PIECED_FROM, PIECE_BYTES, PULLS_AT_ONCE, formatSize, inlineKind, pullsByItself, type FileMeta } from '../core/attachment';
import type { VideoCard } from '../core/youtube';
import { createLinks, PullFailed, type PullError } from './links';
import { createCallEvents } from '../core/callevents';
import { createGameLinks } from './gamelinks';
import { createFileWatchdog } from './invariants';
import { awayLost } from './away';
import { exposeHooks } from './hooks';
import { big, dropFile, hashOf, holdSent, holdSentList, keepFile, keptFile, makePreview, noRoom, piecesOf, sweepFiles } from './files';
import {
  CHALLENGE_TIMED_OUT, CLOSE_AUTH_FAILED, CLOSE_SUPERSEDED, CLOSE_USED_UP, MAX_TEXT_LENGTH, PING_FRAME, PING_INTERVAL_MS,
  identityOf, isTextId, sameIdentity, type ClientMessage, type Identity, type KeptChange, type KeptEntry, type Person, type PrivateTextKey, type RequestId, type ServerMessage, type TextId, type WireIdentity, type WirePerson,
} from '../core/protocol';
import {
  afterJoin, afterWelcome, carried, declare, declared, forgetEnded, forgetWatch, inCallOnly, joinDeclares, leaveCall,
  type Carried, type Declaration,
} from '../core/declarations';
import { beat, heard, heartbeat, probe, probed, PROBE_TIMEOUT_MS } from '../core/heartbeat';
import { tooOld } from '../core/unsent';
import type { LocalIdentity } from './identity';
import { keepUnread, keptUnread } from './unread';
import { contactOf } from './contacts';
import { mergeByAt } from '../core/chatlog';
import { pieceTagOf } from '../core/rooms';
import { FROM_JOIN, KEPT_PIECE_BYTES, SYNC_COOLDOWN_MS, keptKind, keptPiecesOf, pieceId, syncSince, withinKeep } from '../core/kept';
import { CHALLENGE_TIMEOUT_MS, PIECE_RATE_PER_SECOND } from '../core/room';
import { dayEnds } from '../core/relayusage';
import { appendHistory, saved, changeHistory, clearHistory, doneForgetting, fileInHistory, FORGET_NOW, forgettingOf, historyFromAt, keepForgetting, historySyncedTo, keepHistoryFrom, keepHistorySynced, keepReactions, keepUnsent, lineKey, loadHistory, loadReactions, loadUnsent, type StoredText } from './history';

export type ServerStatus =
  | { kind: 'connecting' }
  | { kind: 'connected' }
  | { kind: 'reconnecting'; since: number }
  /** `usedUp`: the day's server time is used up (close code 4007), and when the day ends: the server says so itself. */
  | { kind: 'unavailable'; since: number; usedUp?: number }
  | { kind: 'refused'; reason: string }
  /** Another tab or window of this browser opened the room; this one stepped back (close code 4004). */
  | { kind: 'elsewhere' };

export type ChatLine =
  /**
   * `pending`: my own text the Room has not brought back yet; it waits at the end of the log, `at` my own clock's.
   * `edited`: when its writer changed it last (ADR 0016), by the Room's clock.
   */
  | { kind: 'text'; id: string; from: Identity; text: string; at: number; pending?: true; edited?: number }
  /** An attachment (ADR 0006); its bytes are in `attachment(file.hash)`. `pending`: mine, not back from the Room yet. */
  | { kind: 'file'; id: string; from: Identity; file: FileMeta; at: number; pending?: true }
  /** `roll`: the id of a `/yt` or `/gif` text of mine that sent no video or GIF (core/roll.ts, `rollsWaiting`). */
  | { kind: 'system'; id: string; text: string; at: number; roll?: string };

/** A friend's text as opened: the Room relayed it sealed (ADR 0005). An attachment's `text` is its name. */
export type Text = { from: Identity; text: string; at: number; id: TextId };


/**
 * Where an attachment's bytes are, in this browser. `idle`: not pulled, waits for a click. `waiting`: whoever has it is
 * not online. `pulling`: `received` bytes so far. `ready`: `url` is a blob URL of a type safe to show. `failed`: `reason`.
 */
export type Attachment =
  /** `partial`: bytes of a large file already on disk, from a pull that stopped; the next goes on from there (ticket 03). */
  | { status: 'idle'; partial?: number }
  | { status: 'waiting' }
  | { status: 'pulling'; received: number }
  | { status: 'ready'; url: string }
  /** `retryAt`: tried again by itself then, while a friend who has it stays online (attachments ticket 05). */
  | { status: 'failed'; reason: PullError; retryAt?: number };
/**
 * A pull that could not reach its friend, or lost her, is tried again by itself after these, while she stays online: a
 * tab frozen in a pocket, a link that dropped. Then it waits for a click. A friend busy with others is asked again every
 * BUSY_RETRY_MS for as long as she says so: she is there, only full (ticket 05).
 */
const RETRY_MS = [5_000, 15_000, 45_000];
/** Large files past their time are swept once a page. */
let sweptBig = false;
const BUSY_RETRY_MS = 15_000;
/** Attachments in the history from this recent are pulled by themselves, like new ones, when this browser lacks them. */
export const PULL_HISTORY_MS = 7 * 24 * 3600 * 1000;

const UNAVAILABLE_AFTER_MS = 30_000;
/** Texts shown remembered by writer and id, to show a text sent again only once (ticket 51); the oldest are forgotten. */
const SEEN_TEXTS_MAX = 1000;
const BACKOFF_MAX_MS = 30_000;
/**
 * How often a room asks again while the day's server time is used up (CLOSE_USED_UP): the answer costs the server next
 * to nothing, and comes sooner than the day's end should the limit be lifted. Each room a little apart from the others.
 */
const USED_UP_RETRY_MS = 5 * 60_000;
const USED_UP_SPREAD_MS = 30_000;
/**
 * A socket the server has not let in this long after it opened is given up and tried again. The handshake can hang on the
 * way to the Room, and no close comes for it: the app sat on "Connecting…" for good (nightly, ticket 48). Less than the
 * Room gives its challenge, counted from before the socket opened here, so the app is the one to give up; should the
 * Room's close come first all the same, it says CHALLENGE_TIMED_OUT, and the room is tried again.
 */
const HANDSHAKE_TIMEOUT_MS = CHALLENGE_TIMEOUT_MS - 1000;
/**
 * A socket still opening is given up once none of this tab's sockets got through opening, or failed, for this long. A
 * browser opens a page's sockets to one host one at a time (Chromium; RFC 6455 §4.1), so with many rooms the last wait for
 * the others' turns: a phone with 17 rooms gave up the last ones 10 s after asking, while they still waited or just as
 * the Room let them in, and each try again went to the back of the queue (ticket 102). An upgrade that hangs holds the
 * queue up, and is given up after this long. Never later than OPENING_MAX_MS after it was made, whatever the others do: a
 * browser that opens sockets side by side (over HTTP/2, maybe) has no queue for a hung one to hold up.
 */
const OPENING_STALLED_MS = 10_000;
const OPENING_MAX_MS = 30_000;
/** When one of this tab's sockets last got through opening, or failed to (`OPENING_STALLED_MS`), by `performance.now()`. */
let openingMovedAt = -Infinity;
/** What a handshake given up is reported as (no close event says it). */
const HANDSHAKE_GIVEN_UP = 4008;
/** What a socket given up for its unanswered pings (core/heartbeat.ts) is closed with, and reported as. */
const PINGS_UNANSWERED = 4009;
/** What a socket given up for an unanswered probe (core/heartbeat.ts, ticket 78) is closed with, and reported as. */
const PROBE_UNANSWERED = 4010;
/** Why this client gave a socket up itself, for `server_socket_closed`. */
const GIVEN_UP: Record<number, string> = { [HANDSHAKE_GIVEN_UP]: 'handshake_timeout', [PINGS_UNANSWERED]: 'pong_overdue', [PROBE_UNANSWERED]: 'probe_unanswered' };
/**
 * Rooms on a hidden phone whose socket is gone, with nothing to send and no call: each one's way to try again, taken as the
 * page is shown. A phone in a pocket lets its sockets go every few minutes, and each try again is a request to a Room, and
 * battery, for a page nobody looks at; a private message comes by push there (ADR 0017). A socket still up is left alone.
 */
const parkedRooms = new Set<() => void>();
/** A touch screen, by the one rule for every phone (client/attention.ts): a desktop's hidden tab goes on as always. */
const onTouch = (): boolean => matchMedia('(pointer: coarse)').matches;
/** The sockets this tab holds, one per room it shows. */
const sockets = new Set<WebSocket>();
/**
 * Each room's probe (`probe` below). A socket found silent says the network may have taken the tab's other sockets with
 * it (a router's reconnect, ticket 78), and the browser coming back online says the same: all are asked at once, rather
 * than each waiting for its heartbeat.
 */
const probes = new Set<() => void>();
const probeAll = (but?: () => void): void => { for (const p of probes) if (p !== but) p(); };
if (typeof window !== 'undefined') window.addEventListener('online', () => probeAll());
/**
 * A hidden page tries its rooms out of sight again only once one of its sockets has been let in and stayed this long, or
 * once it is shown (`heldBack`). The network a phone gives a page in the background comes for seconds to a minute or two
 * at a time: on 2026-12-10 one hidden phone let 21 rooms in every few minutes, all cut again within those minutes, 560
 * sockets in a day, each a request to a Room (ticket 111).
 */
const STEADY_MS = 120_000;
/** STEADY_MS, or what a test set for it (`window.__daveSteadyMs`). */
const steadyMs = (): number => (exposeHooks && (window as unknown as { __daveSteadyMs?: number }).__daveSteadyMs) || STEADY_MS;
/** When each of this tab's sockets the Room let in was let in, by `performance.now()`. */
const letIn = new Map<WebSocket, number>();
/**
 * Rooms out of sight on a hidden page, waiting to try again: each one's `open`. Let go all at once when the page is shown,
 * or when one of the tab's sockets has stayed let in for STEADY_MS: the room on screen, or the one whose call I am in,
 * which try again as always.
 */
const heldBack = new Set<() => void>();
/**
 * Each room's say in whether it tries again at once on a hidden page (`leads` below). With none that does, none would start
 * the clock that lets the others go (a room on screen refused, a private conversation with no room open): they go at once.
 */
const leaders = new Set<() => boolean>();
/** Lets the rooms held back go when no room of the tab tries again by itself any more. */
function leaderless(): void { if (heldBack.size && ![...leaders].some((l) => l())) letGo(); }
let steadyTimer: ReturnType<typeof setTimeout> | undefined;
function letGo(): void {
  clearTimeout(steadyTimer);
  const all = [...heldBack];
  heldBack.clear();
  for (const open of all) open();
}
/** Lets the rooms held back go once a socket let in has stayed STEADY_MS, checked when that is due. */
function watchSteady(): void {
  clearTimeout(steadyTimer);
  if (!heldBack.size || !letIn.size) return;
  const due = Math.min(...letIn.values()) + steadyMs() - performance.now();
  if (due <= 0) letGo();
  else steadyTimer = setTimeout(watchSteady, due);
}
/**
 * Rooms waiting out the backoff after a lost socket: each one's way to try at once. A page shown again tries them all then,
 * and not after the wait their failed tries grew to while it was hidden: a phone ten minutes in Doze, every try failing,
 * let its rooms in 11 and 19 s after the screen came on (ticket 112, Chrome for Android in an emulator).
 */
const backingOff = new Set<() => void>();
if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  letGo();
  for (const now of [...parkedRooms, ...backingOff]) now();
});
/**
 * One socket's life, for `server_socket_closed`: when it was asked for, by `performance.now()`, whether it opened, when the
 * Room let it in, when its last frame came.
 */
type Life = { askedAt: number; opened: boolean; welcomedAt: number | null; frameAt: number | null };

/**
 * How long after a sync's answer that says nothing of passes (ADR 0017) it is asked again, twice as long each time, and how
 * often on a socket: over the minutes a deploy takes to reach the Store, and never on and on, each ask being requests to it.
 */
const PASSES_ASKS = 3;
const passesAgainMs = (): number => (exposeHooks && (window as unknown as { __davePassesAgainMs?: number }).__davePassesAgainMs) || 60_000;
/** What waits here for a socket, and brings a parked room back (`parkedRooms`). */
const OUTBOUND: ReadonlySet<ClientMessage['t']> = new Set(['sealed', 'file', 'react', 'change', 'forget']);
const RATE_RETRY_MS = 2_000;
/** Between two pieces of a file going up to the server: under the Room's rate for them (core/room.ts). */
const PIECE_GAP_MS = Math.ceil(1250 / PIECE_RATE_PER_SECOND);
/**
 * A delete from the server (`forgetMine`) asks up to the Room's clock once the socket has sent what it held, waiting this
 * long at most, plus this margin: the time a frame takes to arrive, and how far the clock as the last welcome told it may
 * be behind the Room's.
 */
const FORGET_DRAIN_MS = 30_000;
const FORGET_MARGIN_MS = 3000;
/** How long a piece asked of the server may take to come. */
const FETCH_TIMEOUT_MS = 20_000;
/** How long the server has to say it keeps the pieces sent up, before what it did not say so of goes again. */
const ACK_WAIT_MS = 15_000;
/** How often a file's pieces go up in one page at most, the first time included. */
const KEEP_TRIES = 4;
/** The server among the friends a file is asked of (`candidates`): no friend's key looks like it. */
const SERVER = 'server';
/**
 * What a Room says to an auth it cannot read: one from before ADR 0010, after a rollback, says it to this app's. Tried
 * again, not taken for a wrong invite link.
 */
const AUTH_NOT_READ = 'unrecognised message';


/** A file made ready to send (`prepareFile`): its announcement but for the sealing, and what this browser keeps of it. */
export type PreparedFile = { picked: File; file: FileMeta; list: Uint8Array | null };

/**
 * Hashes a file and makes its preview: the slow part of sending it, done before it is handed to a room, so that it takes
 * its place among texts and files there at once. A large file is hashed a piece at a time, which takes a while, and is
 * served from the file picked: never copied, so it can be pulled while this tab stays open, and from friends who pulled
 * it after that (ticket 03).
 */
export async function prepareFile(picked: File, youtube?: VideoCard, gif?: true): Promise<PreparedFile> {
  const pieced = picked.size > PIECED_FROM;
  const [{ hash, list }, look] = await Promise.all([pieced ? piecesOf(picked) : hashOf(picked).then((h) => ({ hash: h, list: null })), makePreview(picked)]);
  const file: FileMeta = { name: picked.name.slice(0, MAX_FILE_NAME).trim() || 'file', type: picked.type.slice(0, 100), size: picked.size, hash, ...look, ...(pieced ? { piece: PIECE_BYTES } : {}), ...(youtube ? { youtube } : {}), ...(gif ? { gif } : {}) };
  return { picked, file, list };
}

/**
 * The client's view of one Room: one WebSocket with the challenge handshake,
 * reconnection with exponential backoff (spec §8.1), presence snapshots, and
 * ephemeral text. The call (WebRTC) is layered on top by createCall.
 */
/**
 * `allNews`: everything the server's history brings counts as missed (unread), even into a browser that held nothing of
 * the room: a room of two (ADR 0011) is new to this browser only once, when its first texts are news indeed.
 * `shown`: whether the room is the one on screen, where what comes is read as it comes.
 * `inCall`: whether I am in this room's call, or on my way in. `push`: a private conversation's notifications (ADR 0017),
 * made with what they need of the room.
 */
export function createRoom(opts: { identity: LocalIdentity; roomId: string; authKey: string; textKey: CryptoKey; pieceKey: CryptoKey; name: string; picture: string | null; hold?: () => boolean; allNews?: boolean; shown?: () => boolean; eager?: () => boolean; inCall?: () => boolean; push?: (room: Pick<Parameters<typeof createRoomPush>[1], 'send' | 'roomNow' | 'online' | 'takeInbox' | 'probe'>) => RoomPush }) {
  /**
   * The latest of everything this friend declares (core/declarations.ts): the auth of every socket carries her name,
   * picture and opt-in, the welcome is followed by what changed meanwhile, her join by what she declared in the call.
   */
  const latest = declared(opts.name, opts.picture, telemetryOn());
  const [status, setStatus] = createSignal<ServerStatus>({ kind: 'connecting' });
  /** Me and everyone attached as the Room lists us, profiles sealed (ADR 0010); `you` and `people` have them opened. */
  const [wireYou, setYou] = createSignal<WirePerson | null>(null);
  const [wirePeople, setPeople] = createSignal<WirePerson[]>([]);
  /**
   * Profiles opened, by writer and sealed text, each once; null for one that does not open (core/sealed.ts,
   * `openProfile`). By writer too: one friend's profile listed under another's key must be checked, not taken from here.
   * `profilesOpening` holds those under way, so a presence that comes meanwhile does not open them again. `profilesOpened` counts
   * those done, so what shows them reads again.
   */
  const profiles = new Map<string, Profile | null>();
  const profilesOpening = new Map<string, Promise<Profile | null>>();
  const [profilesOpened, setProfilesOpened] = createSignal(0);
  /**
   * The last profile of each friend that presence listed and that opened: what they show as while a new one opens, or one
   * does not open. Not from a text's tag, which may be older: a live one by moments, one the server's history brought
   * (ADR 0009) by weeks.
   */
  const lastProfile = new Map<string, Profile>();
  const profileKey = (w: WireIdentity): string => `${w.publicKey} ${w.profile}`;
  /** Opens a profile, once per writer and sealed text. */
  function openProfileOf(w: WireIdentity): Promise<Profile | null> {
    const k = profileKey(w);
    const known = profiles.get(k);
    if (known !== undefined) return Promise.resolve(known);
    let under = profilesOpening.get(k);
    if (!under) {
      under = openProfile({ key: opts.textKey, roomId: opts.roomId, from: w.publicKey, sealed: w.profile }).then((p) => {
        if (!p) console.warn('profile rejected'); // only a server that tampers, or a client that cheats, sends one
        profiles.set(k, p);
        setProfilesOpened((n) => n + 1);
        return p;
      }, (e: unknown) => {
        // WebCrypto failed here: not cached, and asked again in a moment, when what shows it reads again.
        console.error('opening a profile failed', e);
        setTimeout(() => setProfilesOpened((n) => n + 1), RATE_RETRY_MS);
        return null;
      }).finally(() => profilesOpening.delete(k));
      profilesOpening.set(k, under);
    }
    return under;
  }
  /**
   * An identity as shown, from one as the Room lists it: its profile as opened, or while it is being opened (a moment, the
   * first time) or should it not open, the last of theirs that did; else, for me, my name as I declared it; else the name
   * I know them by, else their fingerprint. Reads `profilesOpened`, so a reactive caller shows the name once it is open.
   */
  function shown(w: WireIdentity, listed = true): Identity {
    profilesOpened();
    const opened = profiles.get(profileKey(w));
    if (opened === undefined) void openProfileOf(w);
    if (opened && listed) lastProfile.set(w.publicKey, opened);
    const mine = w.publicKey === opts.identity.publicKey ? carried(latest) : null;
    const p: Profile | undefined = opened ?? lastProfile.get(w.publicKey) ?? (mine ? { name: mine.name, ...(mine.picture ? { picture: mine.picture } : {}) } : undefined);
    const name = p?.name ?? contactOf(w.publicKey)?.name ?? w.fingerprint;
    return { publicKey: w.publicKey, fingerprint: w.fingerprint, name, ...(p?.picture ? { picture: p.picture } : {}) };
  }
  /** An identity a text came with, once its profile is open: the name it was sent under. */
  async function fromOf(w: WireIdentity): Promise<Identity> {
    await openProfileOf(w);
    return untrack(() => shown(w, false));
  }
  const personOf = ({ profile: _sealed, publicKey, fingerprint, ...rest }: WirePerson): Person => ({ ...rest, ...shown({ publicKey, fingerprint, profile: _sealed }) });
  /**
   * The same object for a friend who shows the same as before, so lists keyed by object do not draw them again. Every
   * presence still notifies (the call reconciles on each, client/call.ts), only with the friends unchanged in it as before.
   */
  const samePerson = (a: Person, b: Person): boolean => {
    const keys = new Set([...Object.keys(a), ...Object.keys(b)]) as Set<keyof Person>;
    for (const k of keys) if (a[k] !== b[k] && JSON.stringify(a[k]) !== JSON.stringify(b[k])) return false;
    return true;
  };
  let shownBefore = new Map<string, Person>();
  const you = createMemo((): Person | null => { const w = wireYou(); return w ? personOf(w) : null; }, { equals: (a, b) => a === b || (!!a && !!b && samePerson(a, b)) });
  /** The presence last shown, and as what: a profile opening that changes nobody in it does not notify. */
  let shownFrom: { wire: WirePerson[]; out: Person[] } | null = null;
  const people = createMemo((): Person[] => {
    const wire = wirePeople();
    const next = new Map<string, Person>();
    const out = wire.map((w) => {
      const p = personOf(w);
      const was = shownBefore.get(w.publicKey);
      const kept = was && samePerson(was, p) ? was : p;
      next.set(w.publicKey, kept);
      return kept;
    });
    shownBefore = next;
    if (shownFrom?.wire === wire && shownFrom.out.length === out.length && out.every((p, i) => p === shownFrom!.out[i])) return shownFrom.out;
    shownFrom = { wire, out };
    return out;
  });
  /** My profile sealed for this room, as last sealed: sealed again once my name or picture changes, or the last seal failed. */
  let mySealed: { name: string; picture: string | null; sealed: Promise<string> } | null = null;
  function myProfile(): Promise<string> {
    const { name, picture } = carried(latest);
    if (mySealed?.name !== name || mySealed.picture !== picture) {
      const profile = { name, ...(picture ? { picture } : {}) };
      const sealingNow = { name, picture, sealed: sealProfile({ key: opts.textKey, privateKey: opts.identity.keys.privateKey, roomId: opts.roomId, from: opts.identity.publicKey, profile }) };
      sealingNow.sealed.catch(() => { if (mySealed === sealingNow) mySealed = null; });
      mySealed = sealingNow;
    }
    return mySealed.sealed;
  }
  const [lines, setLines] = createSignal<ChatLine[]>([]);
  /** Texts from others that arrived live while this room was not the one on screen; kept over a reload (client/unread.ts). */
  const [unread, setUnreadSignal] = createSignal(keptUnread('unreadRooms', opts.roomId));
  // Once the room is left, nothing is kept for it any more: a text let in on its way out must not bring a count back.
  let unreadLeft = false;
  const setUnread = (next: (n: number) => number) => setUnreadSignal((n) => { const v = next(n); if (v !== n && !unreadLeft) keepUnread('unreadRooms', opts.roomId, v); return v; });
  /**
   * When the oldest text was written that was unread as the room was read, this time on screen: the log folds nothing
   * from there on, however old (`ChatLog`, client/ChatLog.tsx). What the server kept for a friend who was away comes with the
   * Room's clock of when it was written, which may be the evening before. Null when nothing was unread.
   */
  const [readFrom, setReadFrom] = createSignal<number | null>(null);
  /**
   * When the oldest text counted unread was written, by the Room's clock; 0 with none. Kept over a reload with the count
   * (`unreadSince`); a count kept by the app before this has none.
   */
  let unreadSince = untrack(unread) > 0 ? keptUnread('unreadSince', opts.roomId) : 0;
  const keepSince = (at: number) => { if (at !== unreadSince) { unreadSince = at; if (!unreadLeft) keepUnread('unreadSince', opts.roomId, at); notes?.place(); } };
  const countUnread = (n: number, from: number) => {
    // On screen, what comes is read as it comes, as `markRead` would read it: no count, and one older than what was unread
    // holds the log open from there. Counted and read a flush later, the badge came and went unseen, and the log folded
    // with the new lines and the old `readFrom`.
    if (opts.shown && untrack(opts.shown)) { setReadFrom((was) => (was === null ? from : Math.min(was, from))); notes?.place(); return; }
    keepSince(unreadSince ? Math.min(unreadSince, from) : from);
    setUnread((v) => v + n);
  };
  const noneUnread = () => { keepSince(0); setUnread(() => 0); };
  const listeners = new Set<(m: ServerMessage) => void>();
  const textListeners = new Set<(m: Text) => void>();
  let nextId = 1;
  /**
   * Own texts not back from the Room yet, oldest first. The network can drop a socket under a text (1006, the Room none the
   * wiser), and the text was gone for everyone: each is sent again on the next socket, until it comes back or is refused.
   */
  const unconfirmed = loadUnsent(opts.roomId);
  /** `unconfirmed` as shown: after the lines, as waiting. */
  const [pending, setPending] = createSignal([...unconfirmed]);
  /**
   * My attachments not back from the Room yet, with their sealed announcement once sealed: sent again on the next socket,
   * like texts. Not kept over a reload.
   */
  const [pendingFiles, setPendingFiles] = createSignal<Array<{ id: string; file: FileMeta; at: number; sealed?: string }>>([]);
  const [attachments, setAttachments] = createSignal<Record<string, Attachment>>({});
  /** The same, read at once: a signal's write shows to readers only after the batch (client/contacts.ts). */
  const attachmentNow = new Map<string, Attachment>();
  const setAttachment = (hash: string, a: Attachment) => { attachmentNow.set(hash, a); setAttachments((all) => ({ ...all, [hash]: a })); };
  /** Files announced in this room, by hash: the only ones a friend may pull from me here. */
  const announced = new Set<string>();
  /** Blob URLs handed out, revoked when the room goes. */
  const urls: string[] = [];
  /** Drops the texts that waited too long to be sent, with a line saying so. */
  const dropTooOld = () => {
    const now = Date.now();
    const old = unconfirmed.filter((u) => tooOld(u, now));
    if (!old.length) return;
    unconfirmed.splice(0, unconfirmed.length, ...unconfirmed.filter((u) => !old.includes(u)));
    unconfirmedChanged();
    push({ kind: 'system', text: `Not sent: ${old.length === 1 ? 'a text' : `${old.length} texts`} written more than a day ago.`, at: now });
  };
  /** `unconfirmed` changed: it shows, and is kept for a reload, whose welcome sends it again (client/history.ts). */
  const unconfirmedChanged = (keep = true) => {
    setPending([...unconfirmed]);
    if (keep) keepUnsent(opts.roomId, unconfirmed);
  };
  /**
   * `publicKey:id` of the texts shown, oldest first: one sent again may have reached us the first time, before a reload of
   * ours too, so the history's ids count.
   */
  const seenTexts = new Set<string>();
  /** Whether a writer's text of this id was shown already; remembers it if not. */
  const seen = (publicKey: string, id: string): boolean => {
    const key = `${publicKey}:${id}`;
    if (seenTexts.has(key)) return true;
    seenTexts.add(key);
    if (seenTexts.size > SEEN_TEXTS_MAX) seenTexts.delete(seenTexts.values().next().value!);
    return false;
  };
  /** Edits and deletes of this room's lines (ADR 0016), friends' and mine, laid over every line shown or kept here. */
  const changes = createChanges({
    roomId: opts.roomId, key: opts.textKey, privateKey: opts.identity.keys.privateKey, from: opts.identity.publicKey,
    send: (m) => send(m),
    now: () => roomNow() ?? Date.now(),
    tagOf: async (hash, on) => {
      await historyLoaded.catch(() => {});
      const other = untrack(lines).some((l) => l.kind === 'file' && l.file.hash === hash && l.id !== on && l.from.publicKey === opts.identity.publicKey);
      return other || untrack(pendingFiles).some((f) => f.file.hash === hash) ? null : tagOf(hash);
    },
    apply: (news) => linesChanged(news),
  });
  // Recent history from this browser, loaded once; live lines append after it.
  const fromStored = (m: StoredText): ChatLine => {
    const id = lineKey(m);
    if (m.file) return { kind: 'file', id, from: m.from, file: m.file, at: m.at };
    const edited = changes.of(id)?.kept;
    return { kind: 'text', id, from: m.from, text: m.text, at: m.at, ...(edited === undefined ? {} : { edited }) };
  };
  /** The history is loaded: until then, a friend's pull of a file announced before this page opened waits for it. */
  /** The newest line this browser had of the room when the page opened, by the Room's clock; null for none. */
  let heldNewest: number | null = null;
  const historyLoaded = Promise.all([loadHistory(opts.roomId), changes.loaded]).then(([kept]) => {
    for (const m of kept) if (m.id !== undefined) seen(m.from.publicKey, m.id);
    // A change kept a moment before the page went, and its line not yet: the line is changed now.
    const stored = changes.over(kept);
    if (stored !== kept) void changeHistory(opts.roomId, changes.held);
    // A private text kept here by the app of PR #88 belongs to its conversation now, which never had it: left out.
    const held = stored.filter((m) => !m.to);
    for (const m of held) if (heldNewest === null || m.at > heldNewest) heldNewest = m.at;
    setLines((l) => [...held.map(fromStored), ...l]);
    const now = Date.now();
    // An unread count goes with its texts, past the window's four weeks (core/kept.ts): it would point at nothing. By when
    // it is from, not only for none being here: a page reloaded before a text was written here finds none either.
    if (!withinKeep(unreadSince, now) && !held.some((m) => m.from.publicKey !== opts.identity.publicKey)) noneUnread();
    // An older picture this browser no longer keeps is pulled on a click: every start would pull them all again.
    arrivedTogether(stored.flatMap((m) => (m.file ? [{ file: m.file, from: m.from.publicKey, at: m.at }] : [])));
  });
  /**
   * Friends' reactions to this room's lines (ADR 0015), mine among them: each one's newest set on each line, by
   * `reactionKey`, as kept here (`reactions:<roomId>`) and as the Room brings them, live or from its history. Changed only
   * once what was kept here is read, so a write never leaves out what was.
   */
  const reactionsHeld = new Map<string, StoredReaction>();
  const [reactionsChanged, setReactionsChanged] = createSignal(0);
  const reactionsLoaded: Promise<void> = loadReactions(opts.roomId).then((list) => {
    // Cleared before they were read (a conversation deleted as its room of two is made): what was kept is gone.
    if (clears) return;
    for (const r of list) reactionsHeld.set(reactionKey(r), r);
    setReactionsChanged((n) => n + 1);
  }, (e: unknown) => console.warn('reactions not read', e));
  /**
   * My reactions not back from the Room yet, by line, each with its sealed frame once sealed: shown at once over what the
   * Room has of mine, and sent again on every socket until they come back. A newer one on a line replaces the one before,
   * which its set holds. Not kept over a reload.
   */
  const myReactions = new Map<string, { id: TextId; reaction: Reaction; sealed?: string }>();
  /** Mine go again after the Room refused some as too many at once (`sendMyReactions`): one timer for every refusal. */
  let reactRetry: ReturnType<typeof setTimeout> | undefined;
  /** My reaction of this id came back from the Room, or can never: it is no longer waiting. */
  const reactionBack = (id: string): void => {
    for (const [on, r] of myReactions) if (r.id === id) { myReactions.delete(on); setReactionsChanged((n) => n + 1); }
  };
  /** Reactions the Room brought, opened: kept where later than what was here, and written once. */
  function tookReactions(got: ReadonlyArray<{ from: Identity; reaction: Reaction; kept: number }>): void {
    let changed = false;
    for (const g of got) {
      const key = reactionKey({ from: g.from, on: g.reaction.on });
      const next = mergeReaction(reactionsHeld.get(key), g);
      if (next) { reactionsHeld.set(key, next); changed = true; }
    }
    if (!changed) return;
    setReactionsChanged((n) => n + 1);
    void keepReactions(opts.roomId, [...reactionsHeld.values()]);
  }
  /** Me as the Room has me, or before it does, as I declare myself. */
  const myIdentity = (): Identity => {
    const { name, picture } = carried(latest);
    return you() ?? { publicKey: opts.identity.publicKey, fingerprint: opts.identity.fingerprint, name, ...(picture ? { picture } : {}) };
  };
  /**
   * My waiting lines as last shown, by what they show: each stays the same object while I show the same, so the chat's rows
   * do not run again for every line that arrives before it.
   */
  const waitingLines = new WeakMap<object, Extract<ChatLine, { from: Identity }>>();
  const waitingLine = (source: object, line: Extract<ChatLine, { from: Identity }>): ChatLine => {
    const was = waitingLines.get(source);
    if (was && sameIdentity(was.from, line.from)) return was;
    waitingLines.set(source, line);
    return line;
  };
  const push = (line: { kind: 'text'; id: string; from: Identity; text: string; at: number; edited?: number } | { kind: 'file'; id: string; from: Identity; file: FileMeta; at: number } | { kind: 'system'; text: string; at: number; roll?: string }) =>
    setLines((l) => [...l, 'id' in line ? (line as ChatLine) : ({ ...line, id: `sys-${nextId++}` } as ChatLine)]);
  /**
   * Lines a change made news of (client/changes.ts): edited in their place, or gone, from the log, from the history kept
   * here and from what is unread. A file goes with its last line in the room.
   */
  function linesChanged(news: ReadonlyMap<string, StoredChange>): void {
    let gone: Array<Exclude<ChatLine, { kind: 'system' }>> = [];
    let left: ChatLine[] = [];
    // Read as they are now, those that came in the same moment too: the signal shows a write only after it.
    setLines((all) => {
      gone = [];
      left = all.flatMap((l): ChatLine[] => {
        const change = l.kind === 'system' ? undefined : news.get(l.id);
        if (!change || l.kind === 'system') return [l];
        if (change.text === null) { gone.push(l); return []; }
        return [l.kind === 'text' ? { ...l, text: change.text, edited: change.kept } : l];
      });
      return left;
    });
    void changeHistory(opts.roomId, changes.held);
    const unreadGone = unreadSince ? gone.filter((l) => l.from.publicKey !== opts.identity.publicKey && l.at >= unreadSince).length : 0;
    if (unreadGone) {
      let still = 0;
      setUnread((n) => (still = Math.max(0, n - unreadGone)));
      if (!still) noneUnread();
    }
    if (gone.some((l) => l.from.publicKey !== opts.identity.publicKey)) notes?.gone();
    const files = new Map(gone.flatMap((l) => (l.kind === 'file' ? [[l.file.hash, l.file] as const] : [])));
    for (const [hash, file] of files) {
      if (left.some((l) => l.kind === 'file' && l.file.hash === hash) || untrack(pendingFiles).some((f) => f.file.hash === hash)) continue;
      letGo(hash);
      // Its bytes too, unless another room of this browser shows it, or it was sent here again meanwhile.
      void fileInHistory(hash).then((used) => { if (!used && !announced.has(hash)) return dropFile(file); });
    }
  }
  let ws: WebSocket | null = null;
  /** The socket the server has let in (its welcome came), and how many sockets it has let in so far. */
  let welcomed: WebSocket | null = null;
  let welcomes = 0;
  /** The socket the Room last said on who is here (`presence`), which comes just after its welcome. */
  let toldWho: WebSocket | null = null;
  let attempt = 0;
  let downSince: number | null = null;
  let everConnected = false;
  /** What the last auth carried. */
  let authCarried: Carried | null = null;
  /** `welcomes` when the join went out: the Room has this friend in its call on that socket, until her leave. */
  let callOn: { socket: number } | null = null;
  const inCall = (): boolean => welcomed !== null && callOn?.socket === welcomes;
  let stopped = false;
  /**
   * The room is gone (left, the app closed). `stopped` is also true for a tab another took the room from, whose pulls go
   * on and must still say how they ended: what shows when it takes the room back.
   */
  let disposed = false;
  let reconnectTimer: ReturnType<typeof setTimeout> | undefined;
  let pingTimer: ReturnType<typeof setInterval> | undefined;
  let probeTimer: ReturnType<typeof setTimeout> | undefined;
  /** Pings the open socket out of turn and gives it up if it stays silent (`probe` below); null while none is open. */
  let probeSocket: (() => void) | null = null;
  const probeHere = (): void => probeSocket?.();
  probes.add(probeHere);
  let unavailableTimer: ReturnType<typeof setTimeout> | undefined;

  /**
   * Texts go out sealed (ADR 0005), in the order written: sealing takes a moment, and the Room answers texts in the order
   * they came. One sealed while there is no socket let in is not sent, and waits for the next welcome like any other.
   */
  let sealing: Promise<void> = Promise.resolve();
  const sendText = (u: { id: string; text: string }): void => {
    sealing = sealing.then(async () => {
      const sealed = await sealText({ key: opts.textKey, privateKey: opts.identity.keys.privateKey, roomId: opts.roomId, id: u.id, from: opts.identity.publicKey, text: u.text });
      if (!unconfirmed.some((x) => x.id === u.id)) return; // dropped while it was sealed (`dropUnsent`)
      sendLine({ t: 'sealed', sealed, id: u.id });
    }).catch((e: unknown) => console.error('sealing a text failed', e));
  };
  /** My reactions not back from the Room yet, sealed, on the socket let in; those still sealing go once sealed. */
  const sendMyReactions = (): void => { for (const r of myReactions.values()) if (r.sealed) send({ t: 'react', sealed: r.sealed, id: r.id }); };
  /** A file of mine going out: kept, held for pulls, and shown here from its own bytes. */
  const holdOwnFile = ({ picked, file, list }: PreparedFile): void => {
    holdSent(file.hash, picked);
    if (list) holdSentList(file.hash, list);
    else void keepFile(file.hash, picked);
    hold({ file, from: opts.identity.publicKey, at: Date.now() });
    if (attachmentNow.get(file.hash)?.status !== 'ready') show(file, picked);
  };
  /** A prepared file into the chat and on its way (ADR 0006): see `sendPrepared` below. */
  const sendPrepared = ({ picked, file, list }: PreparedFile): void => {
    if (picked.size > MAX_FILE_BYTES) { push({ kind: 'system', text: `Not sent: ${picked.name} is ${formatSize(picked.size)}.`, at: Date.now() }); return; }
    if (stopped) return;
    const id = randomHex(12);
    const at = Date.now();
    holdOwnFile({ picked, file, list });
    announced.add(file.hash);
    setPendingFiles((p) => [...p, { id, file, at }]);
    // Kept by the server too, sealed, for friends who cannot pull it from anyone online (ADR 0009): not a large one.
    if (keptKind(file)) { uploads.set(file.hash, { file, blob: picked, of: keptPiecesOf(file.size), kept: new Set(), tries: 0 }); void pumpUploads(); }
    sealing = sealing.then(async () => {
      const sealed = await sealFile({ key: opts.textKey, privateKey: opts.identity.keys.privateKey, roomId: opts.roomId, id, from: opts.identity.publicKey, file });
      // Kept for the next socket, which sends it again; friends show an id they have shown already no more.
      if (!untrack(pendingFiles).some((f) => f.id === id)) return; // dropped while it was sealed (`dropUnsent`)
      setPendingFiles((p) => p.map((f) => (f.id === id ? { ...f, sealed } : f)));
      sendLine({ t: 'file', sealed, id });
    }).catch((e: unknown) => console.error('sealing a file failed', e));
    posthog.capture('file_sent', { bytes: file.size, inline: inlineKind(file.type) ?? 'none', preview: !!file.preview, youtube: !!file.youtube, gif: !!file.gif });
  };
  /** A text or file of mine out; in a private conversation the server says when it keeps it, for the friend's push. */
  const sendLine = (m: Extract<ClientMessage, { t: 'sealed' | 'file' }>): void => {
    if (send(notes?.able() ? { ...m, ack: true } : m)) notes?.sent(m.id);
  };
  /** Friends' texts are opened in the order the Room sent them, so they show in that order too. */
  let opening: Promise<void> = Promise.resolve();

  /**
   * Write a frame if the socket is open and let in; returns whether it went out, so a caller can re-assert what was dropped.
   * Before the welcome the server takes any frame but the auth for a stranger's, and its error for a wrong invite link.
   */
  const send = (m: ClientMessage): boolean => {
    if (ws?.readyState !== WebSocket.OPEN || welcomed !== ws) {
      // Something to send after all, on a hidden phone's room that had nothing: it goes with the next welcome.
      if (OUTBOUND.has(m.t) && parkedRooms.has(unparkRoom)) unparkRoom();
      return false;
    }
    ws.send(JSON.stringify(m));
    return true;
  };

  /**
   * Declares something anew (core/declarations.ts): the latest value is kept, and goes out on every socket from now on.
   * Returns whether it went out now; one that did not goes out once the Room lets this friend in again (or in its call
   * again, for what only a friend in the call declares).
   */
  function declareLatest(d: Declaration): boolean {
    declare(latest, d);
    return (!inCallOnly(d) || inCall()) && sendDeclaration(d);
  }
  /** A declaration out on this socket: my profile sealed first (ADR 0010), everything else as it is. */
  function sendDeclaration(d: Declaration): boolean {
    if (d.t !== 'profile') return send(d);
    const socket = welcomed;
    if (ws?.readyState !== WebSocket.OPEN || !socket || socket !== ws) return false;
    const sealed = myProfile();
    // Only the newest: two renames in a row seal side by side, and the first may finish last.
    void sealed.then((profile) => { if (welcomed === socket && mySealed?.sealed === sealed) send({ t: 'profile', profile }); }, (e: unknown) => {
      // Sealed again in a moment, the latest name then: else friends would keep the old one until the next socket.
      console.error('sealing my profile failed', e);
      // Not when a newer seal is under way or went out meanwhile: that one carries the latest.
      setTimeout(() => { if (welcomed === socket && mySealed === null) sendDeclaration({ t: 'profile', ...carried(latest) }); }, RATE_RETRY_MS);
    });
    return true;
  }

  /**
   * What one `history` frame brought from the server's history (ADR 0009), all at once: every entry is opened first, and
   * nothing else happens before all are; then, should the room still be this tab's and its history not cleared since the
   * sync was asked, every line is shown, kept, counted and pulled in one go, a new device's 500 in one change of the chat
   * and one write of the history. Otherwise none of it is, and the next welcome's sync brings it again: the room is not
   * synced any further (`historySynced`) until an answer is shown in full.
   */
  async function receivedKept(frame: Extract<ServerMessage, { t: 'history' }>, asked: Asked, socket: WebSocket): Promise<void> {
    await takeKept(frame.entries, asked, () => !stopped && welcomed === socket);
    // All of it in: this room has everything up to when the Room asked, and what comes live on this socket from now on.
    if (frame.last && frame.upTo !== undefined && !asked.dropped) {
      if (frame.more) {
        // Stopped short of all there is (core/kept.ts, SYNC_MAX): everything before its last entry is here; the rest is
        // asked for from there once the Room takes another sync, as news only if this answer's was.
        const upTo = frame.upTo;
        markSynced(upTo - 1);
        paging = { socket, since: upTo - 1, came: asked.came };
        setTimeout(() => askHistory(socket, { since: upTo - 1, came: asked.came }), SYNC_COOLDOWN_MS + 250);
        return;
      }
      paging = null;
      syncedOn = socket;
      markSynced(frame.upTo);
    }
  }
  /** This room has everything up to `at`: a sync asks from there, and so does the service worker, once it is on disk. */
  const markSynced = (at: number): void => { keepHistorySynced(opts.roomId, at); notes?.place(); };
  /** Opens what the server kept and shows it all at once (`receivedKept`); `asked.dropped` when it could not, or `still` says not to. */
  async function takeKept(entries: ReadonlyArray<KeptEntry | KeptChange>, asked: Asked, still: () => boolean): Promise<void> {
    // An entry of another shape (one an earlier build kept, before ADR 0010 sealed the tag) is not this app's to show, nor
    // one of a kind it does not know.
    const known = (m: KeptEntry | KeptChange): boolean => typeof m.from?.publicKey === 'string'
      && (m.t === 'change' || (['sealed', 'file', 'react'].includes(m.t) && typeof m.from.profile === 'string'));
    const opened = await Promise.all(entries.filter(known).map(async (m) => {
      const where = { key: opts.textKey, roomId: opts.roomId, id: m.id, from: m.from.publicKey, sealed: m.sealed };
      if (m.t === 'change') return { m, o: await openChange(where), from: null };
      const o = m.t === 'file' ? await openFile(where) : m.t === 'react' ? await openReaction(where) : await openText(where);
      // The writer's name as it was then, sealed in the entry's tag (ADR 0010), for an entry that opens.
      const from = o.ok ? await fromOf(m.from) : null;
      return { m, o, from };
    }));
    await historyLoaded.catch(() => {});
    await reactionsLoaded;
    // A tag WebCrypto failed to open is not cached (openProfileOf): shown now, its fallback name would be kept for good.
    const failed = opened.some((x) => x.from && !profiles.has(profileKey(x.m.from)));
    if (!still() || asked.clears !== clears || failed) { asked.dropped = true; return; }
    showKept(opened, asked);
  }
  /** What this browser had of the room as the page opened is shown, the worker's part too: with no line until then, it only looks empty. */
  const [opened, setOpened] = createSignal(false);
  /**
   * What the service worker fetched for a notification (ADR 0017): taken as a sync's answer, and let go of once it is on
   * disk here. In turn with what comes live, before a sync is asked, which then asks from where the worker left off.
   * `early`: it was read as the room was made, which holds unless the conversation was cleared since.
   */
  function takeInbox(early?: Promise<unknown>): Promise<void> {
    opening = opening.then(async () => {
      await notesReady;
      const box = parsePushInbox(await (early && !clears ? early : idbGet<unknown>(`pushInbox:${opts.roomId}`)));
      if (!box || stopped) return;
      const asked: Asked = { came: 'missed', clears };
      const from = historyFromAt(opts.roomId) ?? 0;
      const kept = keptInInbox(box, Date.now());
      await takeKept(kept.entries.filter((e) => e.at > from), asked, () => !stopped);
      setOpened(true); // before it is on disk, which takes longer
      // On disk, what an earlier take showed and could not write too.
      if (asked.dropped || !(await saved(opts.roomId)) || stopped || asked.clears !== clears) return;
      // All there is since a point this browser had everything up to: it has everything up to the inbox's end, if it took all.
      if (kept.upTo !== null && box.since <= (historySyncedTo(opts.roomId) ?? Infinity)) markSynced(kept.upTo);
      await idbUpdate(`pushInbox:${opts.roomId}`, (now) => takenFromInbox(parsePushInbox(now), box) ?? undefined);
    }).catch((e: unknown) => console.warn('what the service worker fetched could not be taken', e));
    return opening;
  }
  function showKept(opened: Array<{ m: KeptEntry | KeptChange; o: Awaited<ReturnType<typeof openText>> | Awaited<ReturnType<typeof openFile>> | Awaited<ReturnType<typeof openReaction>> | Awaited<ReturnType<typeof openChange>>; from: Identity | null }>, asked: Asked): void {
    // Changes first: a line that came with its change shows as it is now, and one deleted never does.
    changes.took(opened.flatMap(({ m, o }) => (o.ok && 'change' in o ? [{ on: `${m.from.publicKey}:${o.change.on}`, text: o.change.text, at: o.change.at, kept: m.at }] : [])));
    // Lines shown already, also those `seenTexts` has forgotten: a sync can reach back past what this browser has had
    // (client/history.ts, `historySyncedTo`).
    const here = new Set(untrack(lines).map((l) => l.id));
    const lines_: ChatLine[] = [];
    const stored: StoredText[] = [];
    const files: FileArrival[] = [];
    const reactions: Array<{ from: Identity; reaction: Reaction; kept: number }> = [];
    let confirmed = false;
    let news = 0;
    let newsFrom = Infinity;
    for (const { m, o, from } of opened) {
      const own = m.from.publicKey === opts.identity.publicKey;
      // My own text the Room took, whether or not it opens here: sending it again cannot help (as a live one, `received`).
      const i = own && m.t === 'sealed' ? unconfirmed.findIndex((u) => u.id === m.id) : -1;
      if (i >= 0) { unconfirmed.splice(i, 1); confirmed = true; }
      if (own && m.t === 'file') setPendingFiles((p) => p.filter((f) => f.id !== m.id));
      if (own && m.t === 'react') reactionBack(m.id);
      // The server has it, whose word that it does went with the socket before.
      if (own && (m.t === 'sealed' || m.t === 'file')) notes?.saved(m.id, m.at);
      if (!o.ok) {
        const kind = m.t === 'file' ? 'file' : m.t === 'react' ? 'reaction' : m.t === 'change' ? 'change' : 'text';
        console.warn(`${kind} rejected: ${o.reason}`);
        posthog.capture('text_rejected', { reason: o.reason, writer: m.from.fingerprint, own, sealed_length: m.sealed.length, ...(kind !== 'text' ? { kind } : {}), kept: true });
        continue;
      }
      // A reaction is no line of its own, nor news: it goes under its line, should that be here or come.
      if ('reaction' in o) { if (from) reactions.push({ from, reaction: o.reaction, kept: m.at }); continue; }
      if ('change' in o || !from || seen(m.from.publicKey, m.id)) continue;
      const id = lineKey({ from, at: m.at, id: m.id });
      const change = changes.of(id);
      if (here.has(id) || change?.text === null) continue;
      if ('file' in o) {
        lines_.push({ kind: 'file', id, from, file: o.file, at: m.at });
        stored.push({ from, text: o.file.name, at: m.at, id: m.id, file: o.file });
        files.push({ file: o.file, from: m.from.publicKey, at: m.at });
      } else {
        const text = change?.text ?? o.text;
        lines_.push({ kind: 'text', id, from, text, at: m.at, ...(change ? { edited: change.kept } : {}) });
        stored.push({ from, text, at: m.at, id: m.id });
      }
      if (!own) { news++; newsFrom = Math.min(newsFrom, m.at); }
    }
    if (confirmed) unconfirmedChanged();
    tookReactions(reactions);
    if (!lines_.length) return;
    // One the server's history brought pulls by itself as one in this browser's history does: a recent one.
    arrivedTogether(files);
    setLines((l) => mergeByAt(l, lines_));
    void appendHistory(opts.roomId, ...stored);
    // Missed while away: unread, without a chime, a batch arriving at once. New to this browser: not news at all.
    if (news && asked.came === 'missed') countUnread(news, newsFrom);
  }

  /**
   * A sealed text from the Room: shown and kept if it opens with the room's key and was signed by the friend the Room says
   * sent it. One that does not is dropped with a warning: only a server that tampers, or a client that cheats, sends one.
   */
  async function received(m: Extract<ServerMessage, { t: 'sealed' }>): Promise<void> {
    const opened = await openText({ key: opts.textKey, roomId: opts.roomId, id: m.id, from: m.from.publicKey, sealed: m.sealed });
    // A room forgotten or cleared meanwhile, or a tab that stepped back: nothing to show, and nothing to write back.
    if (stopped) return;
    const own = m.from.publicKey === opts.identity.publicKey;
    // My own text came back: the Room took it, whether or not it opens here, so sending it again cannot help.
    const i = own ? unconfirmed.findIndex((u) => u.id === m.id) : -1;
    if (i >= 0) { unconfirmed.splice(i, 1); unconfirmedChanged(); }
    if (!opened.ok) {
      // A server that reads or forges, or a friend's app that seals wrong: either is urgent, so the session briefing and the
      // night shift look for this event first (scripts/claude/session-start.sh). The writer by fingerprint only.
      console.warn(`text rejected: ${opened.reason}`);
      posthog.capture('text_rejected', { reason: opened.reason, writer: m.from.fingerprint, own, sealed_length: m.sealed.length });
      if (i >= 0) push({ kind: 'system', text: 'Not sent: your text came back unreadable.', at: Date.now() });
      return;
    }
    // Seen before only once the history is in: after a reload, one the Room brings again before that would count twice.
    await historyLoaded.catch(() => {});
    const from = await fromOf(m.from);
    if (stopped || seen(m.from.publicKey, m.id)) return;
    const id = lineKey({ from, at: m.at, id: m.id });
    // Changed already: sent again after its change, by an app that never saw the first one come back.
    const change = changes.of(id);
    const text = changedLine<Text>({ from, text: opened.text, at: m.at, id: m.id }, change);
    if (!text) return;
    push({ kind: 'text', id, from: text.from, text: text.text, at: text.at, ...(change ? { edited: change.kept } : {}) });
    void appendHistory(opts.roomId, text);
    if (!own) {
      notes?.came(m.from.publicKey, m.id); // shown: only now is it here
      countUnread(1, m.at);
      for (const l of textListeners) l(text);
    }
  }

  /**
   * A friend's reactions to a line, from the Room (ADR 0015): kept and shown under the line if they open and are later than
   * what was here of them. Never news: no count, no cue.
   */
  async function receivedReaction(m: Extract<ServerMessage, { t: 'react' }>): Promise<void> {
    const opened = await openReaction({ key: opts.textKey, roomId: opts.roomId, id: m.id, from: m.from.publicKey, sealed: m.sealed });
    if (stopped) return;
    const own = m.from.publicKey === opts.identity.publicKey;
    // Mine came back: the Room took it, whether or not it opens here, so sending it again cannot help.
    if (own) reactionBack(m.id);
    if (!opened.ok) {
      console.warn(`reaction rejected: ${opened.reason}`);
      posthog.capture('text_rejected', { reason: opened.reason, writer: m.from.fingerprint, own, sealed_length: m.sealed.length, kind: 'reaction' });
      return;
    }
    await reactionsLoaded;
    const from = await fromOf(m.from);
    if (stopped) return;
    tookReactions([{ from, reaction: opened.reaction, kept: m.at }]);
  }

  /**
   * A friend's change of a line of theirs, or mine back from the Room (ADR 0016): the line is edited or gone here, if the
   * change opens and is the newest of it. Never news: no count, no cue. The writer is whoever signed it, so it can be of
   * no line of anyone else's.
   */
  async function receivedChange(m: KeptChange): Promise<void> {
    const opened = await openChange({ key: opts.textKey, roomId: opts.roomId, id: m.id, from: m.from.publicKey, sealed: m.sealed });
    if (stopped) return;
    if (!opened.ok) {
      console.warn(`change rejected: ${opened.reason}`);
      posthog.capture('text_rejected', { reason: opened.reason, writer: m.from.fingerprint, own: m.from.publicKey === opts.identity.publicKey, sealed_length: m.sealed.length, kind: 'change' });
      return;
    }
    await historyLoaded.catch(() => {});
    if (stopped) return;
    const { on, text, at } = opened.change;
    changes.took([{ on: `${m.from.publicKey}:${on}`, text, at, kept: m.at }]);
  }

  /** An attachment's announcement from the Room: shown like a text, then its bytes are looked for (`arrived`). */
  async function receivedFile(m: Extract<ServerMessage, { t: 'file' }>): Promise<void> {
    const opened = await openFile({ key: opts.textKey, roomId: opts.roomId, id: m.id, from: m.from.publicKey, sealed: m.sealed });
    if (stopped) return;
    const own = m.from.publicKey === opts.identity.publicKey;
    if (own) setPendingFiles((p) => p.filter((f) => f.id !== m.id));
    if (!opened.ok) {
      console.warn(`file rejected: ${opened.reason}`);
      posthog.capture('text_rejected', { reason: opened.reason, writer: m.from.fingerprint, own, sealed_length: m.sealed.length, kind: 'file' });
      return;
    }
    await historyLoaded.catch(() => {}); // as a text's (received)
    const from = await fromOf(m.from);
    if (stopped || seen(m.from.publicKey, m.id)) return;
    const { file } = opened;
    const id = lineKey({ from, at: m.at, id: m.id });
    if (changes.of(id)?.text === null) return; // deleted already (received)
    push({ kind: 'file', id, from, file, at: m.at });
    void appendHistory(opts.roomId, { from, text: file.name, at: m.at, id: m.id, file });
    void arrived({ file, from: m.from.publicKey, at: m.at });
    if (!own) {
      notes?.came(m.from.publicKey, m.id); // shown: only now is it here
      countUnread(1, m.at);
      for (const l of textListeners) l({ from, text: file.name, at: m.at, id: m.id });
    }
  }

  /**
   * What a socket's `sync` was asked with: `missed` when this browser held some of the room, or its history has a start,
   * so what comes is news; `old` when it is new to a room of two. `clears`: how often the history was cleared here by
   * then; an answer to a sync asked before a clear is not shown after it.
   */
  type Asked = { came: 'missed' | 'old'; clears: number; dropped?: true };
  const asks = new WeakMap<WebSocket, Asked>();
  /** How often this room's history was cleared here. */
  let clears = 0;
  /** Where the last answer on a socket stopped short, until one that does not (`askHistory`'s `on`). */
  let paging: { socket: WebSocket; since: number; came: Asked['came'] } | null = null;
  /** How often this socket's sync was asked again for want of a word of passes (`passesAgainMs`). */
  let passesAsked = 0;
  /** The socket whose sync was answered in full and shown: what comes live on it moves `historySynced` on. */
  let syncedOn: WebSocket | null = null;
  /**
   * Asks the server's history (ADR 0009) for what this room got after the newest text this browser has of it, once the
   * history here is read: after every welcome, so texts sent while the socket was down come too. From where its history
   * here starts at the earliest (`historyFrom`): what came before this browser joined, or was cleared, stays out.
   */
  function askHistory(socket: WebSocket, on?: { since: number; came: Asked['came'] }): void {
    void historyLoaded.catch(() => {}).then(() => (notes ? takeInbox() : undefined)).then(() => {
      if (stopped || welcomed !== socket) return;
      const passes = notes?.able() ? { passes: true as const } : {};
      // On from where an answer stopped short: exactly there, with no overlap, which a long absence could fill alone.
      if (on) {
        asks.set(socket, { came: on.came, clears });
        send({ t: 'sync', since: Math.max(on.since, historyFromAt(opts.roomId) ?? 0), reactions: true, changes: true, ...passes });
        return;
      }
      const from = historyFromAt(opts.roomId);
      // Nothing held and no start: a room of two new to this browser, so nothing it brings is news. Otherwise it is.
      asks.set(socket, { came: newestAt() === null && from === null && !opts.allNews ? 'old' : 'missed', clears });
      // A room this browser held before the mark was kept: from its newest text when the page opened, as near as it can
      // know. Not from one that came since: a text that came live says nothing of what the server kept before it, and must
      // not move where a first sync asks from (the mark below, once asked).
      const synced = historySyncedTo(opts.roomId);
      const since = syncSince(synced ?? heldNewest, from);
      // Marked before it is asked: should no answer come in full, a text that comes live (newestAt) must not move the next
      // ask past what the server kept before it. 1 for 0, which the mark cannot hold, and asks from 0 all the same.
      if (synced === null) keepHistorySynced(opts.roomId, Math.max(since, 1));
      send({ t: 'sync', since, reactions: true, changes: true, ...passes });
    });
  }
  /** Asks the server to delete what I wrote here (`forgetMine`), should that wait to be done: up to a time, always. */
  function askForget(): void {
    const before = forgettingOf(opts.roomId);
    if (before !== null && before !== FORGET_NOW) send({ t: 'forget', before });
  }
  /** The Room's clock less this browser's, as of the last welcome; null before one. */
  let roomClock: number | null = null;
  const roomNow = (): number | null => roomClock === null ? null : Date.now() + roomClock;
  const { events, receive } = createCallEvents({
    roomId: opts.roomId, key: opts.textKey, privateKey: opts.identity.keys.privateKey, from: opts.identity.publicKey,
    session: () => inCall() ? callOn : null, now: roomNow, send: (sealed) => send({ t: 'event', sealed }),
  });
  /** A text or file came live: on a socket synced in full, this room has everything up to it. */
  const liveKept = (socket: WebSocket, at: number): void => { if (syncedOn === socket && !stopped) markSynced(at); };
  /** The time of the newest text or file shown, by the Room's clock; null for none. */
  const newestAt = (): number | null => untrack(lines).reduce<number | null>((n, l) => (l.kind !== 'system' && (n === null || l.at > n) ? l.at : n), null);

  // With the history, before anything of this page's is written: a read waits for the writes asked for before it, and what
  // the worker fetched is what I opened dave for.
  const [placeRead, inboxRead] = opts.push ? [idbGet<unknown>(`pushPlace:${opts.roomId}`), idbGet<unknown>(`pushInbox:${opts.roomId}`)] : [];
  inboxRead?.catch(() => {}); // said by the one who takes it
  const notes = opts.push?.({
    send: (m) => send(m), roomNow: () => roomNow() ?? Date.now(), online: () => untrack(people).some((p) => p.publicKey !== opts.identity.publicKey),
    takeInbox: () => { void takeInbox(); }, probe: () => probeHere(),
  });
  /** What the last page left of this conversation's reading is taken up; before that nothing the worker fetched is. */
  const notesReady: Promise<void> = !notes ? Promise.resolve() : Promise.all([historyLoaded, placeRead, notes.ready]).then(([, kept]) => {
    if (stopped) return;
    const place = parsePushPlace(kept);
    // One this app left as the room stands. Another that has been here since, as after a rollback, moved the room's mark and
    // not this: what was read then is not known here, and not unread again.
    const read = notes.on() && place?.synced === (historySyncedTo(opts.roomId) ?? 0) ? place.read : null;
    // Lines that came to this conversation open on a hidden page, which the browser then threw away: nobody read them.
    if (read !== null && !untrack(unread)) {
      const missed = untrack(lines).filter((l) => l.kind !== 'system' && l.from.publicKey !== opts.identity.publicKey && l.at > read);
      if (missed.length) countUnread(missed.length, missed[0]!.at);
    }
    notes.stands(() => ({ unreadSince, newest: newestAt() }), read);
  }).catch((e: unknown) => console.warn('push place not read', e));
  void (notes ? takeInbox(inboxRead) : historyLoaded.catch(() => {})).then(() => setOpened(true));

  // A file announced here, to anyone in the room who asks: in a room of two (ADR 0011), the friend alone.
  const links = createLinks({ identity: opts.identity, send: (m) => send(m), serves: async (hash) => {
    await historyLoaded;
    return announced.has(hash);
  } });
  /** Links to the other players of the call's game (client/gamelinks.ts): their ICE servers come as a file link's. */
  const gameLinks = createGameLinks({ identity: opts.identity, send: (m) => send(m), iceServers: links.iceServers });
  /** A file's announcement: who wrote it, and when, by the Room's clock. */
  type FileArrival = { file: FileMeta; from: string; at: number };
  /**
   * Who announced each file, by hash, oldest first: any of them has it (ticket 02: anyone who pulled it, too). `at`: when
   * it was announced last.
   */
  const holders = new Map<string, { file: FileMeta; from: string[]; at: number }>();
  const online = (key: string): boolean => people().some((p) => p.publicKey === key);
  /** The friends a file can be pulled from now: those who announced it and are online, newest announcement first. */
  const reachable = (hash: string): string[] => [...(holders.get(hash)?.from ?? [])].reverse().filter((k) => k !== opts.identity.publicKey && online(k));
  /**
   * Friends asked for a file in this round who did not give it (not there, unreachable, busy). A round ends when no one
   * is left to ask; then the retry schedule, or the wait for a friend to come online, takes over (attachments ticket 02).
   */
  const asked = new Map<string, Set<string>>();
  /**
   * The round's most hopeful reason so far, which it ends on: a friend busy with others has it, one who could not be
   * reached may, one who said "not there" has not. The last friend asked is often one who never pulled it.
   */
  const roundReason = new Map<string, PullError>();
  const HOPE: PullError[] = ['busy', 'unreachable', 'lost', 'damaged', 'not there'];
  /**
   * Friends who said a file is "not there", and when: not asked for it again for NOT_THERE_MS, across rounds. Else a
   * file nobody online has asked every friend again on each presence update, a mute or a rename included (review of
   * PR #71). Past that they may have pulled it meanwhile.
   */
  const notThere = new Map<string, Map<string, number>>();
  const NOT_THERE_MS = 10 * 60_000;
  const saidNotThere = (hash: string, key: string): boolean => Date.now() - (notThere.get(hash)?.get(key) ?? -Infinity) < NOT_THERE_MS;
  /**
   * Friends a link could not be opened to lately (`unreachable`), and when: for UNREACHED_MS they are asked for any file
   * after the server, not before it. Else every file waited the whole connect timeout of a link to the same friend, two
   * at a time, before the server gave it at once (report of 2026-11-17: six YouTube cards took a minute). Still asked
   * for what the server does not keep; forgotten when they give a file, or come online again.
   */
  const unreached = new Map<string, number>();
  const UNREACHED_MS = 2 * 60_000;
  const unreachedLately = (key: string): boolean => Date.now() - (unreached.get(key) ?? -Infinity) < UNREACHED_MS;
  /** A new round: everyone may be asked again but those who said "not there" lately. */
  const newRound = (hash: string): void => { asked.delete(hash); roundReason.delete(hash); };
  /**
   * Whom to ask for a file, in order: friends who announced it, newest first, then every other friend online, who may
   * have pulled it (ticket 02). A friend without it answers "not there", and the next is asked. Not asked again within a
   * round: those who did not give it. Friends who could not be reached lately go after the server.
   */
  const candidates = (hash: string): string[] => {
    const tried = asked.get(hash);
    const announcers = reachable(hash);
    const others = people().map((p) => p.publicKey).filter((k) => k !== opts.identity.publicKey && !announcers.includes(k));
    // The server last (ADR 0009): friends online first, which costs nobody anything; it when none of them gives it.
    const file = holders.get(hash)?.file;
    const server = file && keptOnServer(file) ? [SERVER] : [];
    const friends = [...announcers, ...others];
    const late = new Set(friends.filter(unreachedLately));
    return [...friends.filter((k) => !late.has(k)), ...server, ...late].filter((k, i, all) => all.indexOf(k) === i && !tried?.has(k) && !saidNotThere(hash, k));
  };
  const hold = ({ file, from, at }: FileArrival): void => {
    const known = holders.get(file.hash);
    if (!known) { holders.set(file.hash, { file, from: [from], at }); return; }
    if (!known.from.includes(from)) known.from.push(from);
    known.at = Math.max(known.at, at);
  };
  /** Files whose turn to be pulled has not come: the newest goes first (`nextPull`). */
  const queue: string[] = [];
  let pulling = 0;
  /** The pulls running, by hash, to cancel them. */
  const aborts = new Map<string, AbortController>();
  /** When each running pull started or last received bytes, for the watchdog; and those whose bytes are all here and being kept. */
  const movedAt = new Map<string, number>();
  const saving = new Set<string>();

  // Large files past their time go, once a page (ticket 03), and kept ones past the window's four weeks (ADR 0009).
  if (!sweptBig) { sweptBig = true; void big.sweep(); void sweepFiles(); }

  /** Tries again so far, and the timer of the next, per file. */
  const retries = new Map<string, { tries: number; timer?: ReturnType<typeof setTimeout> }>();
  /**
   * Whether anyone can be asked for a file: on a socket still open, once the Room said on it who is here. Without one no
   * ask goes out; on the welcome alone, a page just opened knows of no friend, and would ask the server for what they
   * have (ADR 0009).
   */
  const canAsk = (): boolean => welcomed !== null && toldWho === welcomed && welcomed.readyState === WebSocket.OPEN;
  /**
   * Files wanted while nobody can be asked, which says nothing of who has them: not failed, nor waiting for a friend.
   * Shown as under way, and asked for as soon as the Room has said who is here.
   */
  const parked = new Set<string>();
  const park = (hash: string, received = 0): void => { parked.add(hash); setAttachment(hash, { status: 'pulling', received }); };
  function askParked(): void {
    for (const hash of [...parked]) {
      parked.delete(hash);
      setAttachment(hash, { status: 'idle' });
      want(hash);
    }
  }
  /**
   * A file no line of the room has any more (ADR 0016): not served, pulled, sent up or shown here from now on. A pull of it
   * under way ends as one that is not the file's any more, and keeps nothing.
   */
  function letGo(hash: string): void {
    announced.delete(hash);
    holders.delete(hash);
    uploads.delete(hash);
    const queued = queue.indexOf(hash);
    if (queued >= 0) queue.splice(queued, 1);
    const pull = aborts.get(hash);
    aborts.delete(hash);
    movedAt.delete(hash);
    saving.delete(hash);
    pull?.abort();
    stopRetry(hash);
    newRound(hash);
    notThere.delete(hash);
    const was = attachmentNow.get(hash);
    if (was?.status === 'ready') URL.revokeObjectURL(was.url);
    attachmentNow.delete(hash);
    setAttachments(({ [hash]: _gone, ...all }) => all);
  }
  const stopRetry = (hash: string): void => { clearTimeout(retries.get(hash)?.timer); retries.delete(hash); parked.delete(hash); };
  /** A pull failed while a friend who has it is online: tried again later, by itself, if the schedule has a try left. */
  function failed(hash: string, reason: PullError): void {
    const was = retries.get(hash) ?? { tries: 0 };
    clearTimeout(was.timer);
    const delay = reason === 'busy' ? BUSY_RETRY_MS : reason === 'unreachable' || reason === 'lost' ? RETRY_MS[was.tries] : undefined;
    if (delay === undefined) { retries.delete(hash); setAttachment(hash, { status: 'failed', reason }); return; }
    const retryAt = Date.now() + delay;
    const timer = setTimeout(() => {
      const now = attachmentNow.get(hash);
      if (stopped || now?.status !== 'failed' || now.retryAt !== retryAt) return;
      setAttachment(hash, { status: 'idle' });
      want(hash);
    }, delay);
    retries.set(hash, { tries: reason === 'busy' ? was.tries : was.tries + 1, timer });
    setAttachment(hash, { status: 'failed', reason, retryAt });
  }

  /**
   * Every try again whose time has come is made now: after an outage, or when this tab takes the room back, a timer that
   * fired meanwhile found no socket or a tab not in charge (review of PR #70).
   */
  function retryDue(): void {
    const now = Date.now();
    for (const [hash, a] of [...attachmentNow]) {
      if (a.status !== 'failed' || a.retryAt === undefined || a.retryAt > now) continue;
      clearTimeout(retries.get(hash)?.timer);
      setAttachment(hash, { status: 'idle' });
      want(hash);
    }
  }

  /** Shows a file from bytes I hold: a blob URL of its own type if it shows inline, else one that only downloads. */
  function show(file: FileMeta, blob: Blob): void {
    stopRetry(file.hash);
    asked.delete(file.hash);
    roundReason.delete(file.hash);
    const url = URL.createObjectURL(new Blob([blob], { type: inlineKind(file.type) ? file.type : 'application/octet-stream' }));
    urls.push(url);
    setAttachment(file.hash, { status: 'ready', url });
  }

  /**
   * What a history brought at once, oldest first. The newest is looked up first, and so is the first to be pulled: the chat
   * opens at its end, and two pulls start before the rest is in the queue (report of 2026-12-31). Who announced a file is
   * told before, in the order they did.
   */
  function arrivedTogether(files: readonly FileArrival[]): void {
    const now = Date.now();
    for (const f of files) hold(f);
    for (const f of [...files].reverse()) void arrived(f, now - f.at < PULL_HISTORY_MS);
  }

  /** A file announced in this room, live or from the history: shown from the store, or pulled, or left for a click. */
  /** `byItself`: pulled by itself if it shows inline (`pullsByItself`), or `'asked'`: whatever it is, it was clicked. */
  async function arrived(arrival: FileArrival, byItself: boolean | 'asked' = true): Promise<void> {
    const { file } = arrival;
    announced.add(file.hash);
    hold(arrival);
    // Known already: one waiting for a friend who is away may come from this one.
    if (attachmentNow.has(file.hash)) { if (attachmentNow.get(file.hash)!.status === 'waiting') want(file.hash); return; }
    setAttachment(file.hash, { status: 'idle' });
    const kept = await keptFile(file.hash);
    if (stopped || !announced.has(file.hash)) return; // or deleted meanwhile
    if (kept) show(file, kept);
    else if (byItself === 'asked' || (byItself && pullsByItself(file))) want(file.hash);
    else if (file.piece) {
      // A pull of it that stopped, before a reload too: the button says how far it got, and goes on from there.
      const partial = await big.verified(file.hash);
      if (partial && attachmentNow.get(file.hash)?.status === 'idle') setAttachment(file.hash, { status: 'idle', partial });
    }
  }

  /** Files a test set a status of on purpose (the `pretend` hook): left as they are. */
  const pretended = new Set<string>();
  /** Asks for a file's bytes: pulled when its holder is online and a pull is free, else it waits. */
  function want(hash: string): void {
    if (pretended.has(hash)) return;
    const holder = holders.get(hash);
    const now = attachmentNow.get(hash);
    if (!holder || now?.status === 'ready' || now?.status === 'pulling' || queue.includes(hash)) return;
    if (!canAsk()) { park(hash); return; }
    // Nobody left to ask in a round that was cut short (a cancel, a lost socket): a new one.
    if (!candidates(hash).length && asked.has(hash)) newRound(hash);
    if (!candidates(hash).length) {
      newRound(hash);
      settle(hash);
      return;
    }
    setAttachment(hash, { status: 'pulling', received: 0 });
    queue.push(hash);
    queueMicrotask(nextPull); // once every file wanted with this one is in the queue
  }

  /**
   * Nobody online can be asked for a file: everyone said "not there" lately. It waits while one who announced it is away;
   * otherwise nobody has it, and it says so, a click asking again.
   */
  /**
   * My files the server is to keep (ADR 0009), by hash, until it said it keeps every piece (`kept`). A pass sends what it
   * has not said so of, file by file, those sent meanwhile included; one starts on a welcome, on a new file, and once
   * after ACK_WAIT_MS while something is left. Each file has KEEP_TRIES passes in this page, counted as they start, a
   * socket lost half way included. One the server will not keep today, or this browser cannot read any more, is let go:
   * friends online pull it from me, as before.
   */
  const uploads = new Map<string, { file: FileMeta; blob: Blob; of: number; kept: Set<number>; tries: number }>();
  /** The socket a pass runs on: one at a time; a newer socket's takes over, and the older ends at its next piece. */
  let pumpOn: WebSocket | null = null;
  /**
   * Pieces sent on the socket let in and not answered yet: the Room answers each, `kept` or an error. A probe waits while
   * any are out (ticket 78): on a slow uplink its ping sits behind them, in buffers `bufferedAmount` does not count.
   */
  let piecesOut = 0;
  /** A pass waiting for the piece it sent last to be answered: called when none are out any more, or the socket is new. */
  let answered: (() => void) | undefined;
  function pieceAnswered(): void {
    piecesOut = Math.max(0, piecesOut - 1);
    if (piecesOut === 0) { answered?.(); answered = undefined; }
  }
  let pumpAgain: ReturnType<typeof setTimeout> | undefined;
  async function pumpUploads(): Promise<void> {
    const socket = welcomed;
    if (!socket || pumpOn === socket || stopped) return;
    pumpOn = socket;
    clearTimeout(pumpAgain);
    let sent = 0;
    try {
      // Live: a file sent while the pass runs comes after the others.
      for (const [hash, u] of uploads) {
        if (u.tries >= KEEP_TRIES) { uploads.delete(hash); continue; }
        u.tries++;
        try {
          for (let n = 0; n < u.of; n++) {
            // One piece on the socket at a time: a text written meanwhile waits for that one only, not for the whole file
            // (report of 2026-11-12: on a phone's uplink, a text sent after a picture came long after it). Every piece is
            // answered, `kept` or an error, however slow the line; one lost with its socket is let go of by the next
            // welcome. No timer: one would send the next piece while the last still sits in the browser's buffers.
            if (welcomed !== socket || pumpOn !== socket) return; // the next socket's pass goes on, and waits in its stead
            if (piecesOut > 0) await new Promise<void>((r) => { answered = r; });
            if (welcomed !== socket || pumpOn !== socket) return;
            if (!uploads.has(hash)) break; // all kept, or let go, meanwhile
            if (u.kept.has(n)) continue;
            const bytes = new Uint8Array(await u.blob.slice(n * KEPT_PIECE_BYTES, (n + 1) * KEPT_PIECE_BYTES).arrayBuffer());
            const sealed = await sealPiece({ key: opts.textKey, roomId: opts.roomId, hash, n, of: u.of, bytes });
            const tag = await tagOf(hash);
            // Let go meanwhile (a delete from the server, say): a piece sent now would be kept after it.
            if (uploads.get(hash) !== u) break;
            if (welcomed !== socket || !send({ t: 'piece', tag, n, sealed: toBase64Url(sealed) })) return;
            piecesOut++;
            // Under the Room's rate for pieces (core/room.ts) once past its burst: on a fast line answers come quicker.
            if (++sent >= PIECE_RATE_PER_SECOND) await new Promise((r) => setTimeout(r, PIECE_GAP_MS));
          }
        } catch (e) {
          // This browser cannot read the file any more (a phone took back the file picked): let go, the rest go on.
          console.warn('a file could not be kept on the server', e);
          uploads.delete(hash);
        }
      }
    } finally {
      if (pumpOn === socket) pumpOn = null;
      // What the server has not said it keeps by then goes once more on this socket.
      if (uploads.size && welcomed === socket) pumpAgain = setTimeout(() => { if (welcomed === socket) void pumpUploads(); }, ACK_WAIT_MS);
    }
  }
  /** The server's word on a piece sent up (`kept`): one failed for a moment goes again with the next pass. */
  function keptPiece(m: Extract<ServerMessage, { t: 'kept' }>): void {
    const hash = tagged.get(m.tag);
    const u = hash === undefined ? undefined : uploads.get(hash);
    if (!u || hash === undefined) return;
    if (!m.ok) { if (!m.again) uploads.delete(hash); return; } // not today: friends online pull it from me, as before
    u.kept.add(m.n);
    if (u.kept.size >= u.of) { uploads.delete(hash); posthog.capture('file_kept', { bytes: u.file.size, pieces: u.of }); }
  }
  /** Files' tags (core/rooms.ts, pieceTagOf), the name their pieces go by on the server, by hash; and their hashes by tag. */
  const tags = new Map<string, Promise<string>>();
  const tagged = new Map<string, string>();
  function tagOf(hash: string): Promise<string> {
    let tag = tags.get(hash);
    if (!tag) {
      tag = pieceTagOf(opts.pieceKey, hash).then((t) => { tagged.set(t, hash); return t; });
      tags.set(hash, tag);
      tag.catch(() => tags.delete(hash));
    }
    return tag;
  }

  /** `fetch`es waiting for their `piece`, by piece id (the file's tag and the piece's place): the sealed piece, 'missing' when the server has none, null for no answer. */
  const fetching = new Map<string, (sealed: string | 'missing' | null) => void>();
  async function fetchPiece(hash: string, n: number, signal: AbortSignal): Promise<string | 'missing' | null> {
    const tag = await tagOf(hash);
    const id = pieceId(tag, n);
    return new Promise((resolve) => {
      fetching.get(id)?.(null);
      if (signal.aborted || !send({ t: 'fetch', tag, n })) { resolve(null); return; }
      const timer = setTimeout(() => done(null), FETCH_TIMEOUT_MS);
      const abort = () => done(null);
      signal.addEventListener('abort', abort, { once: true });
      function done(sealed: string | 'missing' | null) { clearTimeout(timer); signal.removeEventListener('abort', abort); if (fetching.get(id) === done) fetching.delete(id); resolve(sealed); }
      fetching.set(id, done);
    });
  }
  /** Whether the server may keep a file (core/kept.ts), and there is a socket to ask it on. */
  const keptOnServer = (file: FileMeta): boolean => keptKind(file) && welcomed !== null;
  /**
   * A file from the server's history (ADR 0009), as a pull from it: its pieces fetched one by one, opened with the room's
   * key, and the whole checked against the hash its announcement signed. Fails as a pull from a friend does: "not there"
   * when the server does not have it all, "damaged" when what it has does not check out, "lost" with no answer.
   */
  async function fromServer(hash: string, file: FileMeta, progress: (received: number) => void, signal: AbortSignal): Promise<Blob> {
    const of = keptPiecesOf(file.size);
    const parts: Uint8Array[] = [];
    let received = 0;
    for (let n = 0; n < of; n++) {
      const sealed = await fetchPiece(hash, n, signal);
      if (sealed === null) throw new PullFailed('lost');
      if (sealed === 'missing') throw new PullFailed('not there');
      const raw = fromBase64Url(sealed);
      const bytes = raw ? await openPiece({ key: opts.textKey, roomId: opts.roomId, hash, n, of, sealed: raw }) : null;
      if (!bytes) { console.warn('kept file rejected: unreadable'); throw new PullFailed('damaged'); }
      parts.push(bytes);
      received += bytes.length;
      progress(received);
    }
    const blob = new Blob(parts as BlobPart[], { type: file.type });
    if ((await hashOf(blob)) !== hash) { console.warn('kept file rejected: wrong hash'); throw new PullFailed('damaged'); }
    return blob;
  }

  function settle(hash: string): void {
    stopRetry(hash);
    const away = (holders.get(hash)?.from ?? []).some((k) => k !== opts.identity.publicKey && !online(k));
    setAttachment(hash, away ? { status: 'waiting' } : { status: 'failed', reason: 'not there' });
  }

  function nextPull(): void {
    while (pulling < PULLS_AT_ONCE && queue.length && !stopped) {
      // The newest: at the end of the chat, where it opens. A history comes in several frames, its oldest first.
      const hash = queue.reduce((a, b) => (holders.get(b)!.at > holders.get(a)!.at ? b : a));
      queue.splice(queue.indexOf(hash), 1);
      // The queue behind a dropped socket ended as "waiting for Alice to come online", the server having it all along.
      if (!canAsk()) { park(hash); continue; }
      const { file } = holders.get(hash)!;
      let from = candidates(hash)[0];
      // Its turn came with nobody left in its round (a friend left while it was queued): a new round, or it settles.
      // Straight to "waiting" left it there with a sender online who had only been busy (review round 2 of PR #71).
      if (!from) { newRound(hash); from = candidates(hash)[0]; }
      if (!from) { settle(hash); continue; }
      pulling++;
      const started = Date.now();
      const abort = new AbortController();
      aborts.set(hash, abort);
      movedAt.set(hash, Date.now());
      // A pull cancelled and asked again before it ended runs beside the new one: only the pull still in `aborts` is the
      // file's, and only it may touch what the file shows and its bookkeeping (review of PR #69).
      const current = () => aborts.get(hash) === abort;
      const moved = () => { if (current()) movedAt.set(hash, Date.now()); };
      let got = 0;
      const progress = (received: number) => { got = received; moved(); if (!disposed && current() && !abort.signal.aborted) setAttachment(hash, { status: 'pulling', received }); };
      // A large file comes in pieces, each checked and written to disk as it comes, from where an earlier pull of it
      // stopped (ticket 03); what it got is kept when it breaks off. Nothing of it is held but the piece under way.
      const run = async (): Promise<Blob> => {
        if (from === SERVER) return fromServer(hash, file, progress, abort.signal);
        if (!file.piece) return (await links.pull(from, hash, file.size, progress, abort.signal, moved))!;
        if (!big.available()) throw new PullFailed('no room');
        const piece = file.piece;
        try {
          return await big.exclusive(hash, async () => {
            if (abort.signal.aborted) throw new PullFailed('lost');
            // Complete already (another room pulled it), or every segment on disk from a pull that died before the
            // end: nothing to ask anyone for (review of PR #72).
            const complete = await big.complete(hash);
            if (complete) return complete;
            const writer = await big.writer(hash, file.size, piece);
            if (writer.start >= file.size) return writer.done();
            const sink = { list: await big.list(hash), keepList: (list: Uint8Array) => big.keepList(hash, list), start: writer.start, write: writer.write };
            try {
              await links.pull(from, hash, file.size, progress, abort.signal, moved, { piece, sink });
            } catch (e) {
              await writer.end();
              throw e;
            }
            return writer.done();
          });
        } catch (e) {
          // No room left, or no storage at all (a private window): said so, not tried again (review of PR #72).
          throw noRoom(e) ? new PullFailed('no room') : e;
        }
      };
      void run()
        .then(async (blob) => {
          if (from !== SERVER) unreached.delete(from);
          // Let go meanwhile (the room left): not kept, not shown here.
          if (!current()) return;
          saving.add(hash); // a large file takes a while to write on a slow phone: not a pull gone quiet
          posthog.capture('file_pulled', { bytes: file.size, ms: Date.now() - started, inline: inlineKind(file.type) ?? 'none', pieced: !!file.piece, source: from === SERVER ? 'server' : 'friend' });
          // On disk already, outside the budget.
          if (file.piece) { if (!disposed && current()) show(file, blob); return; }
          // Shown from the store's copy, which is on disk: the pulled one is in memory, as large as the file.
          await keepFile(hash, blob);
          const kept = await keptFile(hash);
          if (!disposed && current()) show(file, kept ?? blob);
        })
        .catch((e: unknown) => {
          // Cancelled: back to waiting for a click, and not pulled by itself again.
          if (abort.signal.aborted) { posthog.capture('file_pull_cancelled', { bytes: file.size }); if (!disposed && current()) {
              setAttachment(hash, { status: 'idle' });
              // What a large one kept on disk: every piece it checked, which the next pull goes on after (ticket 03).
              if (file.piece && got) void big.verified(hash).then((partial) => { if (partial && attachmentNow.get(hash)?.status === 'idle') setAttachment(hash, { status: 'idle', partial }); });
            }
            return;
          }
          let reason: PullError = e instanceof PullFailed ? e.reason : 'lost';
          posthog.capture('file_pull_failed', { reason, bytes: file.size, source: from === SERVER ? 'server' : 'friend' });
          if (!(e instanceof PullFailed)) console.error('pulling a file failed', e);
          if (disposed || !current()) return;
          // Its ask could not go out, which says nothing of the friend. Not a try: it is asked for again as soon as the Room
          // lets this tab back in and says who is here (review of PR #70).
          if (!canAsk()) { park(hash, got); return; }
          // Someone else may have it: asked at once, not counted as a try. When nobody is left, the round ends.
          (asked.get(hash) ?? asked.set(hash, new Set()).get(hash)!).add(from);
          if (from !== SERVER && reason === 'unreachable') unreached.set(from, Date.now());
          // The server's "not there" may be an upload still on its way: asked again next round. Its damaged copy stays so.
          if (from === SERVER ? reason === 'damaged' : reason === 'not there') (notThere.get(hash) ?? notThere.set(hash, new Map()).get(hash)!).set(from, Date.now());
          const best = roundReason.get(hash);
          if (!best || HOPE.indexOf(reason) < HOPE.indexOf(best)) roundReason.set(hash, reason);
          // No room here is no friend's doing: asking another would end the same way.
          if (reason !== 'no room' && candidates(hash).length) { setAttachment(hash, { status: 'idle' }); want(hash); return; }
          const ended = reason === 'no room' ? reason : roundReason.get(hash)!;
          newRound(hash);
          // Someone has it, busy or out of reach (whether they announced it or only pulled it): tried again on the
          // schedule. Everyone said "not there": it waits for one who announced it, or says nobody has it.
          if (ended !== 'not there' && ended !== 'damaged') failed(hash, ended);
          else if (!reachable(hash).length) settle(hash);
          else failed(hash, ended);
        })
        .finally(() => {
          if (current()) { aborts.delete(hash); movedAt.delete(hash); saving.delete(hash); }
          pulling--;
          nextPull();
        });
    }
  }

  // What the chat shows of each attachment against what the pulls have (attachments ticket 04, core/invariants.ts).
  // A tab another took the room from is not in charge of it, and one the Room has not let in, or not told who is here, can
  // ask nobody: their view is not judged until then.
  const watchdog = createFileWatchdog(() => ({
    at: Date.now(),
    files: stopped || !canAsk() ? [] : [...attachmentNow].map(([hash, a], i) => ({
      key: String(i), status: a.status, running: aborts.has(hash) || queue.includes(hash), active: aborts.has(hash) && !saving.has(hash),
      movedAt: movedAt.get(hash) ?? null, holderOnline: reachable(hash).some((k) => !saidNotThere(hash, k)), retryAt: a.status === 'failed' ? (a.retryAt ?? null) : null,
    })),
  }));
  if (exposeHooks) {
    // Inspection hooks for the e2e suite, per room id: the watchdog's reports, and a status set against the pulls, so a
    // test can break each invariant on purpose. Absent in the builds friends get.
    const w = window as unknown as { __daveFiles?: Record<string, unknown> };
    w.__daveFiles = {
      ...w.__daveFiles,
      [opts.roomId]: {
        invariants: () => watchdog.violations(),
        attachments: () => Object.fromEntries([...attachmentNow].map(([h, a]) => [h, a.status])),
        // Held there: nothing pulls it meanwhile, as a presence update would for a file pretended to wait.
        pretend: (hash: string, status: 'pulling' | 'waiting') => { pretended.add(hash); setAttachment(hash, status === 'pulling' ? { status, received: 0 } : { status }); },
      },
    };
  }

  // A friend who holds a file I wait for came online: pull it now. One whose pull failed for a link that did not come up
  // or dropped (a tab frozen in the background, a phone that changed networks) is tried again when they come back.
  let wasOnline = new Set<string>();
  createEffect(() => people(), (ps) => {
    const now = new Set(ps.map((p) => p.publicKey));
    const back = (hash: string) => (holders.get(hash)?.from ?? []).some((k) => now.has(k) && !wasOnline.has(k));
    for (const k of now) if (!wasOnline.has(k)) unreached.delete(k);
    for (const [hash, a] of attachmentNow) {
      // Only on someone coming online, not on every update (a mute, a rename): a waiting file asks the newcomer.
      const newcomer = [...now].some((k) => !wasOnline.has(k));
      if ((a.status === 'waiting' && newcomer) || (a.status === 'failed' && (a.reason === 'unreachable' || a.reason === 'lost') && back(hash))) untrack(() => want(hash));
    }
    wasOnline = now;
    if (canAsk()) untrack(askParked);
  });

  function open() {
    if (stopped) return;
    const scheme = location.protocol === 'https:' ? 'wss' : 'ws';
    const socket = new WebSocket(`${scheme}://${location.host}/ws/${opts.roomId}`);
    ws = socket;
    sockets.add(socket);
    const life: Life = { askedAt: performance.now(), opened: false, welcomedAt: null, frameAt: null };
    /** Whether the socket is still opening, maybe waiting its turn behind this tab's others (`OPENING_STALLED_MS`). */
    let connecting = true;
    const doneConnecting = () => {
      if (!connecting) return;
      connecting = false;
      openingMovedAt = performance.now();
    };
    /** Gives the socket up: its close could come late or never, with a server or a network that does not answer. */
    const giveUp = (code: number) => {
      socket.onopen = socket.onmessage = socket.onclose = null;
      doneConnecting();
      if (code === HANDSHAKE_GIVEN_UP) socket.close();
      else socket.close(code, code === PROBE_UNANSWERED ? 'probe unanswered' : 'pings unanswered');
      lost(socket, code, life);
    };
    const handshakeOver = () => {
      if (ws !== socket || welcomed === socket || stopped) return;
      // Still waiting its turn while the tab's other sockets get through: not stuck, only late.
      const now = performance.now();
      const wait = Math.min(OPENING_STALLED_MS - (now - openingMovedAt), OPENING_MAX_MS - (now - life.askedAt));
      if (connecting && wait > 0) { handshake = setTimeout(handshakeOver, wait); return; }
      giveUp(HANDSHAKE_GIVEN_UP);
    };
    let handshake = setTimeout(handshakeOver, OPENING_STALLED_MS);
    const beats = heartbeat(Date.now());

    const check = () => {
      if (ws !== socket || socket.readyState !== WebSocket.OPEN) return;
      // A file's pieces still going out, or not answered yet: on a slow uplink the ping sits behind them, and no answer is
      // due. A socket dead with pieces out is left to the heartbeat, as before the probe.
      const verdict = probed(beats, Date.now(), socket.bufferedAmount > 0 || piecesOut > 0);
      if (verdict === 'dead') return giveUp(PROBE_UNANSWERED);
      if (verdict === 'again') socket.send(PING_FRAME);
      if (verdict !== 'alive') probeTimer = setTimeout(check, PROBE_TIMEOUT_MS);
    };
    probeSocket = () => {
      // Only once let in: before the welcome any frame but the auth counts as a failed attempt, and the handshake has a
      // deadline of its own.
      if (welcomed !== socket || socket.readyState !== WebSocket.OPEN || !probe(beats, Date.now())) return;
      socket.send(PING_FRAME);
      clearTimeout(probeTimer);
      probeTimer = setTimeout(check, PROBE_TIMEOUT_MS);
    };

    socket.onopen = () => {
      // Open at last: the Room has its time to let it in from here.
      life.opened = true;
      doneConnecting();
      clearTimeout(handshake);
      handshake = setTimeout(handshakeOver, HANDSHAKE_TIMEOUT_MS);
      pingTimer = setInterval(() => {
        if (socket.readyState !== WebSocket.OPEN) return;
        // A socket the network cut without a close (ticket 54) would otherwise look open for good, its texts gone into it.
        if (beat(beats, Date.now()) === 'ping') socket.send(PING_FRAME);
        else giveUp(PINGS_UNANSWERED);
      }, PING_INTERVAL_MS);
    };

    socket.onmessage = async (e) => {
      heard(beats);
      life.frameAt = Date.now();
      const m = JSON.parse(e.data as string) as ServerMessage;
      switch (m.t) {
        case 'challenge': {
          const { name, picture, telemetry } = carried(latest);
          // My name and picture go sealed for the room (ADR 0010): the server lists what it cannot read.
          let profile: string;
          try {
            profile = await myProfile();
          } catch (e) {
            // Sealed again on the next socket (myProfile forgets a failed seal), which the close brings.
            console.error('sealing my profile failed', e);
            socket.close(1000, 'profile not sealed');
            return;
          }
          const auth = await buildAuthMessage({ authKey: opts.authKey, nonce: m.nonce, publicKeyRaw: opts.identity.publicKeyRaw, privateKey: opts.identity.keys.privateKey, profile });
          // Nobody has entered this room yet: our answer also hands the server the verifier (ADR 0004). The PostHog
          // opt-in rides along, so the server reports this socket's refused frames only with consent (ticket 32).
          // Closed while signing (the page reloading, another tab taking over): nothing to answer.
          if (socket.readyState !== WebSocket.OPEN) return;
          authCarried = { name, picture, telemetry };
          socket.send(JSON.stringify({ ...auth, ...(m.fresh ? { authKey: opts.authKey } : {}), ...(telemetry ? { telemetry: true } : {}), ...(opts.identity.privateTexts ? { privateTexts: opts.identity.privateTexts.published } : {}) }));
          return;
        }
        case 'welcome':
          clearTimeout(handshake);
          life.welcomedAt = Date.now();
          welcomed = socket;
          piecesOut = 0;
          answered?.();
          answered = undefined;
          welcomes++;
          notes?.welcome(m.passes === true);
          passesAsked = 0;
          // The browser logs a socket it could not open as an error of its own (a reset or a 500 on the upgrade, tickets 55
          // and 60), and the app cannot quiet it. This line says the room got over it; the e2e suite excuses those errors
          // for this room only when it follows them (e2e/fixtures.ts). The id's start only: enough to tell a test's rooms
          // apart, and a recording that kept console lines would not have the room.
          if (attempt > 0) console.info(`[recovered] room ${opts.roomId.slice(0, 8)}: let in after ${attempt} lost socket${attempt === 1 ? '' : 's'}`);
          attempt = 0;
          letIn.set(socket, performance.now());
          watchSteady();
          setYou(m.you);
          // The Room's clock, as near as this browser can tell it: a delete from the server asks up to it (`forgetMine`).
          if (typeof m.at === 'number') roomClock = m.at - Date.now();
          // Joined by the link: the history starts here, by the Room's clock, which this browser's own may not be.
          if (typeof m.at === 'number' && historyFromAt(opts.roomId) === FROM_JOIN) keepHistoryFrom(opts.roomId, m.at);
          // A delete asked before there was a socket: up to now, by the Room's clock; what is sent below comes after it.
          if (typeof m.at === 'number' && forgettingOf(opts.roomId) === FORGET_NOW) keepForgetting(opts.roomId, m.at);
          // A rename, a picture or an opt-in changed while the handshake ran went to no socket; the auth had the old one.
          if (authCarried) for (const d of afterWelcome(latest, authCarried)) sendDeclaration(d);
          // What I wrote here is to go from the server's history: asked first, so the texts sent again below stay.
          askForget();
          // Texts the last socket took and never brought back, or written while there was none, in their order; the Room
          // answers them in that order too. One that waited a day is not sent: it would come out of the blue.
          dropTooOld();
          for (const u of unconfirmed) sendText(u);
          for (const f of pendingFiles()) if (f.sealed) sendLine({ t: 'file', sealed: f.sealed, id: f.id });
          // All of mine go now: a retry the last socket waited for is this one's to wait for, should it refuse some too.
          clearTimeout(reactRetry);
          reactRetry = undefined;
          sendMyReactions();
          // Before the history is asked for, which then has them made.
          changes.sendMine();
          retryDue();
          askHistory(socket);
          void pumpUploads();
          setStatus({ kind: 'connected' });
          if (everConnected) {
            // No line in the chat about it: the status pill already shows the outage live, and dated lines that stayed
            // in the history piled up on flaky links (reports of Sep 16 and 20). A dead socket is only noticed when
            // a ping goes unanswered, so the gap sent here can be shorter than the real one.
            posthog.capture('server_reconnected', { down_ms: downSince ? Date.now() - downSince : 0 });
          }
          everConnected = true;
          downSince = null;
          clearTimeout(unavailableTimer);
          return;
        case 'presence':
          // A friend gone from it keeps their file links: a link does not need the socket, which a phone changing
          // networks drops for a moment. A link to one who is gone for good fails or stalls by itself (client/links.ts).
          forgetEnded(latest, m.people);
          toldWho = socket;
          setPeople(m.people);
          return;
        case 'sealed':
          opening = opening.then(() => received(m)).catch((e: unknown) => console.error('opening a text failed', e)).then(() => liveKept(socket, m.at));
          return;
        case 'file':
          opening = opening.then(() => receivedFile(m)).catch((e: unknown) => console.error('opening a file failed', e)).then(() => liveKept(socket, m.at));
          return;
        case 'react':
          opening = opening.then(() => receivedReaction(m)).catch((e: unknown) => console.error('opening a reaction failed', e)).then(() => liveKept(socket, m.at));
          return;
        case 'change':
          opening = opening.then(() => receivedChange(m)).catch((e: unknown) => console.error('opening a change failed', e)).then(() => liveKept(socket, m.at));
          return;
        case 'pass':
          if (socket === welcomed) notes?.pass(m);
          return;
        case 'saved':
          notes?.saved(m.id, m.at);
          return;
        case 'got':
          notes?.got(m.id);
          return;
        case 'changed':
          if (socket === welcomed) changes.answered(m);
          return;
        case 'history': {
          // What the server kept while this browser was away (ADR 0009), opened in turn with what comes live.
          const asked = asks.get(socket);
          if (m.passes || m.unavailable) { if (socket === welcomed) notes?.passes(m.passes ?? null); }
          // No word of passes: the Store is still of the version before them, minutes after a deploy (worker/room.ts).
          else if (m.last && !m.more && notes?.able() && passesAsked < PASSES_ASKS) setTimeout(() => askHistory(socket), passesAgainMs() * 2 ** passesAsked++);
          if (asked) opening = opening.then(() => receivedKept(m, asked, socket)).catch((e: unknown) => { asked.dropped = true; console.error('opening what the server kept failed', e); });
          return;
        }
        case 'piece':
          fetching.get(pieceId(m.tag, m.n))?.(m.sealed ?? 'missing');
          return;
        case 'kept':
          if (socket === welcomed) pieceAnswered();
          keptPiece(m);
          return;
        case 'forgot': {
          // All gone up to what was asked: done. An answer to an earlier ask, before a later Clear, is not; nor one the
          // server's share ran out on, which is asked again after the next welcome.
          const asked = forgettingOf(opts.roomId);
          if (asked !== null && m.done && m.before >= asked) doneForgetting(opts.roomId);
          return;
        }
        case 'event':
          if (socket === welcomed) void receive(m);
          return;
        case 'link':
          if (gameLinks.owns(m.data.link)) gameLinks.onLink(m.from, m.data);
          else links.onMessage(m);
          return;
        case 'linkice':
          links.onMessage(m);
          return;
        case 'error':
          if (you()) {
            // After the welcome an error means a frame of ours was dropped. Chat-related ones are said in the chat;
            // signaling ones, and any the server cannot attribute, are a developer concern and would only confuse in the
            // chat: an oversized signal once showed as "Not sent" (ticket 30).
            posthog.capture('frame_dropped', { ref: m.ref ?? 'unknown', reason: m.reason });
            if (m.ref === 'link' || m.ref === 'linkice') return; // the pull that sent it times out and says so
            if (m.ref === 'party') return; // a Room from before refuses a longer party (ADR 0013): the declaration stays as it was
            if (m.ref === 'event') return; // transient, never retried
            if (m.ref === 'game') return; // a game declared as the call was left: it ends with it
            if (m.ref === 'piece' && socket === welcomed) pieceAnswered();
            if (m.ref === 'piece' || m.ref === 'fetch') return; // a fetch says so by its answer not coming; a piece not kept goes again
            if (m.ref === 'sync') {
              // Too many frames at once (a reconnect sends all that waited first): asked again in a moment. Asked too soon
              // after another: that one brings what there is.
              if (m.reason === 'rate limited') setTimeout(() => askHistory(socket), RATE_RETRY_MS);
              // Asked on from a short answer a moment too soon: asked again once it may be.
              else if (paging?.socket === socket) { const on = paging; setTimeout(() => askHistory(socket, on), SYNC_COOLDOWN_MS); }
              return;
            }
            if (m.ref === 'forget') {
              // Asked again so soon after another (a second Clear), or too many frames at once: asked again once it may be.
              setTimeout(() => { if (welcomed === socket) askForget(); }, m.reason === 'rate limited' ? RATE_RETRY_MS : SYNC_COOLDOWN_MS);
              return;
            }
            if (m.ref === 'react') {
              // Too many frames at once (a reconnect sends all that waited first): mine go again in a moment, all of them
              // once, however many were refused. Refused for anything else, they would be again: they go, and show as
              // before. (A Room from before reactions names no frame it does not know, ADR 0015: they wait, as for a socket.)
              if (m.reason === 'rate limited') reactRetry ??= setTimeout(() => { reactRetry = undefined; if (welcomed === socket) sendMyReactions(); }, RATE_RETRY_MS);
              else if (myReactions.size) { console.warn('reaction dropped', m.reason); myReactions.clear(); setReactionsChanged((n) => n + 1); }
              return;
            }
            if (m.ref === 'change') {
              // As reactions. Refused for anything else, it would be again: it waits all the same, for a Room that takes it.
              if (m.reason === 'rate limited') changes.refused(RATE_RETRY_MS);
              else console.warn('change dropped', m.reason);
              return;
            }
            if (m.ref === 'file') {
              // The Room answers in order: the oldest attachment still waiting was refused.
              const at = Date.now();
              opening = opening.then(() => {
                if (stopped || welcomed !== socket) return;
                push({ kind: 'system', text: `Not sent: ${m.reason}.`, at });
                setPendingFiles((p) => p.slice(1));
              });
              return;
            }
            if (!m.ref || m.ref === 'signal' || m.ref === 'ice') console.warn('dropped', m.ref ?? 'unknown', m.reason);
            else if (m.ref === 'sealed' || m.ref === 'text') {
              // The Room answers texts in the order they came: a refusal is for the oldest one still waiting, once the texts
              // the Room brought back before it are opened. The chat said it was not sent, so it is not sent again.
              const at = Date.now();
              opening = opening.then(() => {
                // Another tab took over, or the room was left: the waiting texts are no longer this socket's to drop.
                if (stopped || welcomed !== socket) return;
                push({ kind: 'system', text: `Not sent: ${m.reason}.`, at });
                if (unconfirmed.shift()) unconfirmedChanged();
              });
            } else push({ kind: 'system', text: `Dropped: ${m.reason}.`, at: Date.now() });
          } else if (m.reason === AUTH_NOT_READ) {
            // Not our secret: a Room that cannot read this app's auth, as one rolled back to before ADR 0010 cannot. Tried
            // again until the update bar brings the version it can: refused, the room would stop for good. A warning, as
            // an auth of ours the Room cannot read is a bug anywhere else.
            console.warn(`room ${opts.roomId.slice(0, 8)}: the server cannot read this app's auth; trying again`);
            socket.close(1000, 'auth not read');
          } else if (status().kind !== 'refused') {
            // A wrong answer during the handshake: our stored secret is wrong. Retrying cannot help.
            setStatus({ kind: 'refused', reason: m.reason });
            stopped = true;
            socket.close(1000, 'refused');
          }
          return;
        case 'pong':
          return;
        case 'call':
          // The Room has this friend in its call on this socket again: what she declared in it is said again, the asks
          // to watch a share among it. The answer goes on to the call (client/call.ts).
          if (socket === welcomed && inCall()) for (const d of afterJoin(latest, people())) sendDeclaration(d);
          break;
        case 'left':
          forgetWatch(latest, m.publicKey);
          break;
      }
      for (const l of listeners) l(m);
    };

    socket.onclose = (e) => { clearTimeout(handshake); doneConnecting(); lost(socket, e.code, life, e.reason); };
  }

  /** A socket is gone, closed or given up: try again after a while, unless the close says that cannot help. */
  function lost(socket: WebSocket, code: number, life: Life, reason?: string) {
    lostHere(socket, code, life, reason);
    // A room that led the others back on a hidden page (`leads`) and stops here leaves them to wait for nothing.
    if (stopped) leaderless();
  }
  function lostHere(socket: WebSocket, code: number, life: Life, reason?: string) {
    const rooms = sockets.size;
    sockets.delete(socket);
    letIn.delete(socket);
    clearInterval(pingTimer);
    clearTimeout(probeTimer);
    if (ws === socket) { ws = null; probeSocket = null; }
    if (welcomed === socket) welcomed = null;
    for (const done of [...fetching.values()]) done(null);
    setYou(null);
    if (stopped) return;
    if (life.welcomedAt !== null) awayLost('socket'); // one let in: a try that never got in loses nothing
    if (code === PINGS_UNANSWERED || code === PROBE_UNANSWERED) probeAll(probeHere);
    // What tells a network that cut one socket from a phone that lost its network, or a tab asleep (ticket 54).
    const now = Date.now();
    posthog.capture('server_socket_closed', {
      code,
      ever_connected: everConnected,
      age_ms: life.welcomedAt === null ? null : now - life.welcomedAt,
      since_frame_ms: life.frameAt === null ? null : now - life.frameAt,
      // A try that never got in: refused by the browser itself (at once), by the network (a way there and back), or open
      // and then cut. An iPhone had one room refused 14 times, its six others open all along, and nothing told which
      // (ticket 117).
      opened: life.opened,
      tried_ms: life.welcomedAt === null ? Math.round(performance.now() - life.askedAt) : null,
      visible: document.visibilityState === 'visible',
      online: navigator.onLine,
      rooms,
      ...(GIVEN_UP[code] ? { reason: GIVEN_UP[code] } : {}),
    });
    if (code === CLOSE_SUPERSEDED) {
      stopped = true;
      // The room is another tab's now, and so are the texts still out: it took them from the browser's storage as it
      // opened. Kept here, they would be sent when this one takes the room back, maybe hours later.
      unconfirmed.length = 0;
      unconfirmedChanged(false);
      changes.stepBack();
      setStatus({ kind: 'elsewhere' });
      return;
    }
    // A challenge the Room timed out is no wrong answer: tried again below, as any socket lost.
    if (code === CLOSE_AUTH_FAILED && reason !== CHALLENGE_TIMED_OUT) {
      stopped = true;
      setStatus({ kind: 'refused', reason: 'the invite link is wrong or has been rotated' });
      return;
    }
    if (code === CLOSE_USED_UP) {
      // No Room was asked, and none will be until the day ends (UTC): said as it is, and asked again seldom.
      clearTimeout(unavailableTimer);
      downSince ??= now;
      const until = dayEnds(now);
      setStatus({ kind: 'unavailable', since: downSince, usedUp: until });
      reconnectTimer = setTimeout(() => { if (!parkRoom()) open(); }, Math.min(until - now, USED_UP_RETRY_MS) + Math.random() * USED_UP_SPREAD_MS);
      return;
    }
    if (downSince === null) {
      downSince = Date.now();
      const since = downSince;
      // Escalate on a clock of its own, not only when a further attempt fails (spec §7.2).
      unavailableTimer = setTimeout(() => { if (downSince === since && !stopped) setStatus({ kind: 'unavailable', since }); }, UNAVAILABLE_AFTER_MS);
    }
    const down = Date.now() - downSince;
    setStatus(down >= UNAVAILABLE_AFTER_MS ? { kind: 'unavailable', since: downSince } : { kind: 'reconnecting', since: downSince });
    const delay = Math.min(BACKOFF_MAX_MS, 1000 * 2 ** attempt) * (0.5 + Math.random() / 2);
    attempt++;
    reconnectTimer = setTimeout(() => { backingOff.delete(tryNow); again(); }, delay);
    backingOff.add(tryNow);
  }
  /**
   * The wait after a lost socket cut short: the page was shown again (`backingOff`). Should this try fail too (a phone out
   * of Doze may show the page a moment before its network is back), the next ones come a second or two after, as after a
   * first loss, not after the wait the failed tries while hidden had grown to.
   */
  function tryNow(): void {
    backingOff.delete(tryNow);
    clearTimeout(reconnectTimer);
    attempt = Math.min(attempt, 1);
    if (!stopped) open();
  }

  /** On a hidden phone, with no call and nothing of mine to go out: waits to be shown (`parkedRooms`). Whether it does. */
  function parkRoom(): boolean {
    if (document.visibilityState !== 'hidden' || !onTouch()) return false;
    if ((opts.inCall && untrack(opts.inCall)) || unconfirmed.length || untrack(pendingFiles).length || uploads.size || myReactions.size || changes.waiting() || forgettingOf(opts.roomId) !== null) return false;
    parkedRooms.add(unparkRoom);
    return true;
  }
  /** Tries at once, as if the socket had only just gone: the time since is the page's, not an outage's. */
  function unparkRoom(): void {
    parkedRooms.delete(unparkRoom);
    if (stopped) return;
    attempt = Math.min(attempt, 1);
    clearTimeout(unavailableTimer);
    const since = Date.now();
    downSince = since;
    unavailableTimer = setTimeout(() => { if (downSince === since && !stopped) setStatus({ kind: 'unavailable', since }); }, UNAVAILABLE_AFTER_MS);
    setStatus({ kind: 'reconnecting', since });
    open();
  }

  const eager = opts.eager ?? opts.shown;
  /**
   * Whether this room tries again at once on a hidden page: the one on screen, or the one whose call I am in (`eager`),
   * every room without either option, and one with texts of mine still to go out, or edits and deletes.
   */
  const leads = (): boolean => !stopped && (!eager || untrack(eager) || unconfirmed.length > 0 || changes.waiting());
  leaders.add(leads);
  /**
   * Tries again, unless the page is hidden, this room out of sight, and no socket of the tab has stayed (`heldBack`). With
   * no other room to try again by itself, this one does.
   */
  function again(): void {
    if (stopped || parkRoom()) return;
    // A room a hidden phone does not park has its own reason to come back, whichever room is on screen.
    if (document.visibilityState !== 'hidden' || onTouch() || leads() || ![...leaders].some((l) => l !== leads && l())) return open();
    heldBack.add(open);
    watchSteady();
  }

  // The first connection waits while `hold` says so: a new version downloading as the app opens (ticket 36) would only
  // show friends to take them away again with its reload, and they would see this browser come, go and come back.
  if (!opts.hold) open();
  else {
    let begun = false;
    createEffect(() => opts.hold!(), (held) => { if (!held && !begun) { begun = true; open(); } });
  }
  // Only once let in (`send`): before the welcome, any frame but the auth counts as a failed attempt, and the reply would
  // read as a refusal. A change during the handshake goes out with the welcome instead.
  const offConsent = onConsentChange((on) => { declareLatest({ t: 'telemetry', on }); });
  onCleanup(() => {
    offConsent();
    stopped = true;
    disposed = true;
    clearTimeout(pumpAgain);
    for (const r of retries.values()) clearTimeout(r.timer);
    changes.stop();
    watchdog.stop();
    delete (window as unknown as { __daveFiles?: Record<string, unknown> }).__daveFiles?.[opts.roomId];
    links.close();
    gameLinks.close();
    for (const url of urls) URL.revokeObjectURL(url);
    clearTimeout(reconnectTimer);
    clearTimeout(unavailableTimer);
    clearInterval(pingTimer);
    clearTimeout(probeTimer);
    probes.delete(probeHere);
    parkedRooms.delete(unparkRoom);
    notes?.stop();
    heldBack.delete(open);
    backingOff.delete(tryNow);
    leaders.delete(leads);
    // After the rest of a disposal: every room of a workspace going away (another tab took over) leaves `heldBack` first,
    // and none of them is opened only to be closed again in the same pass.
    queueMicrotask(leaderless);
    if (ws) { sockets.delete(ws); letIn.delete(ws); }
    ws?.close(1000, 'bye');
  });

  /** The chips under every line (core/reaction.ts), mine not back from the Room yet in place of what it has of mine. */
  const chips = createMemo((): Map<string, Chip[]> => {
    reactionsChanged();
    if (!myReactions.size) return chipsOf(reactionsHeld.values(), opts.identity.publicKey);
    const all = new Map(reactionsHeld);
    const me = myIdentity();
    for (const [on, { reaction }] of myReactions) {
      const key = reactionKey({ from: me, on });
      // Taken by the Room about when I made it, as near as its clock is known here.
      const mine = mergeReaction(all.get(key), { from: me, reaction, kept: reaction.at + (roomClock ?? 0) });
      if (mine) all.set(key, mine);
    }
    return chipsOf(all.values(), opts.identity.publicKey);
  });

  /** The id a line's writer gave it, from the line's (`lineKey`). */
  const textIdOf = (line: string): string => line.slice(line.lastIndexOf(':') + 1);
  /** A line of mine that can be changed: one the Room brought back, not one still on its way. */
  const mineOf = (line: string): Exclude<ChatLine, { kind: 'system' }> | null => {
    const l = stopped ? undefined : untrack(lines).find((x) => x.id === line);
    return l && l.kind !== 'system' && l.from.publicKey === opts.identity.publicKey && isTextId(textIdOf(line)) ? l : null;
  };

  return {
    roomId: opts.roomId,
    opened,
    status,
    you,
    people,
    // Keep the last snapshot for the call during an outage. Only count it as Online once this
    // socket has its own presence frame, which comes after the welcome.
    hasPresence: createMemo(() => {
      wirePeople();
      return status().kind === 'connected' && welcomed !== null && toldWho === welcomed;
    }),
    /** The chat: what came back from the Room, then my own texts still on their way, as waiting. */
    lines: createMemo((): ChatLine[] => {
      const waiting = pending();
      const files = pendingFiles();
      if (!waiting.length && !files.length) return lines();
      const me = myIdentity();
      const mine = [
        // Files first: one sent with a text in the same millisecond was handed over first, and stays first (a stable sort).
        ...files.map((f) => waitingLine(f, { kind: 'file', id: `pending:${f.id}`, from: me, file: f.file, at: f.at, pending: true })),
        ...waiting.map((u) => waitingLine(u, { kind: 'text', id: `pending:${u.id}`, from: me, text: u.text, at: u.at, pending: true })),
      ].sort((a, b) => a.at - b.at);
      return [...lines(), ...mine];
    }, { equals: (a, b) => a.length === b.length && a.every((l, i) => l === b[i]) }),
    /** The reactions under a line (ADR 0015), by its id (`lineKey`): mine not back from the Room yet in place of what it has of mine. */
    reactions: (line: string): Chip[] => chips().get(line) ?? [],
    /**
     * Puts my reaction with `emoji` under a line, by its id, or takes it back when it is there (ADR 0015): it shows at once,
     * and goes as my whole set on that line, which friends take over what they had of mine. Like a text, it waits for a
     * socket, and goes again on the next one should the last take it without bringing it back; a reload forgets it.
     */
    react: (line: string, emoji: string): void => {
      if (stopped || !isLineRef(line) || !isReactionEmoji(emoji)) return;
      const waiting = myReactions.get(line)?.reaction;
      const kept = reactionsHeld.get(reactionKey({ from: opts.identity, on: line }));
      const had = waiting ? waiting.emoji : (kept?.emoji.map(([e]) => e) ?? []);
      const emojiNow = toggled(had, emoji);
      if (emojiNow.length === had.length) return; // full: nothing changes
      // Later than any set of mine before it, by this clock, should it have gone back since.
      const reaction: Reaction = { on: line, emoji: emojiNow, at: Math.max(Date.now(), (waiting?.at ?? kept?.at ?? 0) + 1) };
      const mine: { id: TextId; reaction: Reaction; sealed?: string } = { id: randomHex(12), reaction };
      myReactions.set(line, mine);
      setReactionsChanged((n) => n + 1);
      sealing = sealing.then(async () => {
        const sealed = await sealReaction({ key: opts.textKey, privateKey: opts.identity.keys.privateKey, roomId: opts.roomId, id: mine.id, from: opts.identity.publicKey, reaction });
        // A later one took its place while it was sealed, or it was dropped (`dropUnsent`): that one goes, or none.
        if (myReactions.get(line) !== mine) return;
        mine.sealed = sealed;
        send({ t: 'react', sealed, id: mine.id });
      }).catch((e: unknown) => console.error('sealing a reaction failed', e));
      posthog.capture('reaction_sent', { added: emojiNow.length > had.length });
    },
    /** Changes what a text of mine says (ADR 0016), by the line's id (`lineKey`), for everyone who has it or will. */
    editText: (line: string, text: string): void => {
      const was = mineOf(line);
      if (was?.kind !== 'text' || was.text === text || !text.trim() || text.length > MAX_TEXT_LENGTH) return;
      changes.make(textIdOf(line), text);
      posthog.capture('message_edited');
    },
    /** Deletes a text or a file of mine for everyone, by the line's id: gone here at once. */
    deleteLine: (line: string): void => {
      const was = mineOf(line);
      if (!was) return;
      changes.make(textIdOf(line), null, was.kind === 'file' && keptKind(was.file) ? was.file.hash : undefined);
      posthog.capture('message_deleted', { file: was.kind === 'file' });
    },
    /** Where an attachment's bytes are (`Attachment`); undefined before its announcement is shown. */
    attachment: (hash: string): Attachment | undefined => attachments()[hash],
    /** The same, read at once, for a decision made in the moment it changed (signal writes are batched). */
    attachmentNow: (hash: string): Attachment | undefined => attachmentNow.get(hash),
    /** Stops a pull, running or queued; the file waits for a click again, at once, whatever the pull is waiting on. */
    cancelPull: (hash: string): void => {
      newRound(hash);
      const queued = queue.indexOf(hash);
      if (queued >= 0) queue.splice(queued, 1);
      aborts.get(hash)?.abort();
      stopRetry(hash);
      const now = attachmentNow.get(hash);
      if (now?.status === 'pulling' || (now?.status === 'failed' && now.retryAt)) setAttachment(hash, { status: 'idle' });
    },
    /** Pulls a file that waits for a click, or one that failed. */
    pull: (hash: string): void => { const a = attachmentNow.get(hash); if (a?.status === 'idle' || a?.status === 'failed') { stopRetry(hash); newRound(hash); notThere.delete(hash); setAttachment(hash, { status: 'idle' }); want(hash); } },
    unread,
    /**
     * The room is on screen: nothing in it is unread. `opening`: it came on screen just now, so what was read the time
     * before no longer holds the log open (`readFrom`).
     */
    markRead: (opening = false) => {
      const from = unreadSince || null;
      setReadFrom((was) => (opening || was === null ? from : from === null ? was : Math.min(was, from)));
      noneUnread();
    },
    readFrom,
    /** Sends an event (a text, a signal, a request for ICE servers) on the socket let in, if there is one. */
    send,
    /** Links to the other players of the call's game (client/game.ts). */
    gameLinks,
    declare: declareLatest,
    /**
     * Enters the call on this socket. The join is an event (client/call.ts waits for its answer); what it declares, muted
     * and sharing, comes from the latest declarations. Returns whether it went out.
     */
    join: (id: RequestId): boolean => {
      if (!send({ t: 'join', ...joinDeclares(latest), id })) return false;
      callOn = { socket: welcomes };
      return true;
    },
    /** Leaves the call, if the Room has this friend in it on this socket; what she declared in the call ends with it. */
    leave: (): void => {
      if (inCall()) send({ t: 'leave' });
      callOn = null;
      leaveCall(latest);
    },
    /** The Room has this friend in its call on the socket let in: her join went out on it, and no leave since. */
    inCall,
    /** Counts the sockets the server has let in; read without waiting for any effect, so a frame can name its socket. */
    welcomes: () => welcomes,
    /** The Room's clock now, as the last welcome told it (off by the time that frame took); null before one. */
    roomNow,
    events,
    /**
     * Sends a text, or keeps it for the next socket while there is none. It shows as waiting until the Room brings it back;
     * a socket lost meanwhile sends it again on the next one.
     */
    sendText: (text: string): string | null => {
      // The Room cannot read a sealed text to refuse it, and friends would drop it unseen (core/sealed.ts): said here instead.
      if (text.length > MAX_TEXT_LENGTH) { push({ kind: 'system', text: `Not sent: message longer than ${MAX_TEXT_LENGTH} characters.`, at: Date.now() }); return null; }
      const id = randomHex(12);
      unconfirmed.push({ id, text, at: Date.now() });
      unconfirmedChanged();
      sendText({ id, text });
      posthog.capture('message_sent');
      return id;
    },
    /**
     * Sends a file (ADR 0006), prepared beforehand (`prepareFile`): it is kept here, and its announcement goes sealed, with
     * a preview for a picture or a video. Friends pull the bytes from this browser. Like a text, it waits for a socket, and
     * goes again on the next one if the last took it without bringing it back; unlike a text, a reload forgets it. It goes
     * at once: after what was sent before it and before what is sent after it, a text among them.
     */
    sendPrepared,
    /**
     * A `/yt` or `/gif` of mine, the text of that id (`sendText`), sent no video or GIF, and why: a line in this browser's
     * log alone, as the room's own say what was not sent.
     */
    rollEnded: (text: string, rolled: string): void => { push({ kind: 'system', text, at: Date.now(), roll: rolled }); },
    /**
     * Deletes everything I wrote in this room from the server's history (ADR 0009): texts, file announcements and the
     * pieces of my files, up to when the Room gets the ask; what friends have already stays theirs. Asked again after
     * every welcome until the server says all of it is gone. My files still going up stop.
     */
    forgetMine: (): void => {
      // Mine and not on the server yet: they never go. My files still going up stop.
      uploads.clear();
      if (unconfirmed.length) { unconfirmed.length = 0; unconfirmedChanged(); }
      setPendingFiles([]);
      if (myReactions.size) { myReactions.clear(); setReactionsChanged((n) => n + 1); }
      changes.forgetWords();
      // Up to the next welcome's clock, should this page close or lose its socket first; or, with a socket, up to the Room's
      // clock once what this one still has to send is out, and a moment more for it to arrive (FORGET_MARGIN_MS): an end of
      // its own, so an ask repeated after a lost answer deletes nothing written since.
      keepForgetting(opts.roomId, FORGET_NOW);
      const socket = welcomed;
      const settle = (waited: number): void => {
        if (stopped || welcomed !== socket || !socket || roomClock === null || forgettingOf(opts.roomId) !== FORGET_NOW) return;
        if (socket.bufferedAmount > 0 && waited < FORGET_DRAIN_MS) { setTimeout(() => settle(waited + 100), 100); return; }
        keepForgetting(opts.roomId, Date.now() + roomClock + FORGET_MARGIN_MS);
        askForget();
      };
      settle(0);
    },
    /** Empties the local history; the server's (ADR 0009) is asked for what comes after this moment only, from now on. */
    clearHistory: async () => {
      // The newest text's time, by the Room's clock, which a sync asks by: this browser's own may run ahead or behind.
      clears++;
      // Its reactions too, here first: one that comes meanwhile is on a line gone, and goes with the window.
      const at = newestAt() ?? Date.now();
      notes?.drop();
      reactionsHeld.clear();
      myReactions.clear();
      setReactionsChanged((n) => n + 1);
      changes.clear();
      await clearHistory(opts.roomId, at);
      setLines([]);
      noneUnread();
      notes?.place();
    },
    /** My texts and files not sent yet go unsent: their conversation was deleted (client/privates.ts). */
    dropUnsent: (): void => {
      if (unconfirmed.length) { unconfirmed.length = 0; unconfirmedChanged(); }
      setPendingFiles([]);
      if (myReactions.size) { myReactions.clear(); setReactionsChanged((n) => n + 1); }
    },
    /** The time of the newest text or file shown, by the Room's clock; null for none. */
    newestAt,
    /** The room is forgotten in this browser: nothing of it is unread any more. */
    forgetUnread: () => { noneUnread(); unreadLeft = true; },
    /**
     * Something says the network may have changed under the socket (an ICE restart, ticket 78): ping it now, and give it
     * up if no frame comes within PROBE_TIMEOUT_MS, rather than at the heartbeat's pace. What waited on it goes again on
     * the next socket.
     */
    probe: probeHere,
    /** Dev aid for scripts/drive.mjs: drops the socket so the reconnect path runs. */
    dropSocket: () => ws?.close(),
    /** Change the name everyone sees; presence brings it back. A later reconnect authenticates with it too. */
    rename: (next: string) => { declareLatest({ t: 'profile', name: next, picture: carried(latest).picture }); },
    /** Choose the emoji everyone sees as your avatar, or null for the initial; presence brings it back. */
    setPicture: (next: string | null) => { declareLatest({ t: 'profile', name: carried(latest).name, picture: next }); },
    /** After stepping back for another tab: reconnect here, which supersedes that tab in turn. */
    takeOver: () => {
      if (status().kind !== 'elsewhere') return;
      // What the other tab still had out, as it left it.
      unconfirmed.push(...loadUnsent(opts.roomId));
      changes.takeBack();
      // One tab at a time runs the app (client/tablock.ts); this is the backstop for a browser without Web Locks.
      unconfirmedChanged(false);
      stopped = false; attempt = 0; downSince = null; setStatus({ kind: 'connecting' }); open();
      nextPull(); // pulls queued while another tab had the room
    },
    /** Fires for texts from other people (for the message cue). */
    onText: (l: (m: Text) => void) => { textListeners.add(l); return () => textListeners.delete(l); },
    /** Messages the room store does not handle itself (call, left, signal, ice) go to subscribers. */
    subscribe: (l: (m: ServerMessage) => void) => { listeners.add(l); return () => listeners.delete(l); },
  };
}
