// Notifications of private messages (ADR 0017): what the app, its service worker and the Room share. A push says only
// "look in this conversation" (`sealHint`), and says that to the two friends alone. The service worker then asks the Room
// for what this browser missed of that one conversation (`pushSyncBody`), and makes one notification of what is unread in
// it (`unreadLines`, `noteOf`). Runtime-neutral: plain data, parsers, WebCrypto.
import { inlineKind } from './attachment';
import { changedLine, type StoredChange } from './change';
import { lineKey, type StoredText } from './chatlog';
import { answerChallenge, fromBase64Url, toBase64Url } from './identity';
import { withinKeep } from './kept';
import { PASS_BODY_BYTES, isIdentity, isPublicKeyText, sameIdentity, type Identity, type KeptChange, type KeptEntry } from './protocol';
import { isRoomId } from './rooms';
import { PASS_LENGTH } from './webpush';

const utf8 = (s: string) => new TextEncoder().encode(s);
const isWhen = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 0;
const isPass = (v: unknown): v is string => typeof v === 'string' && v.length === PASS_LENGTH && /^[A-Za-z0-9_-]+$/.test(v);

// What I give a friend ---------------------------------------------------------------------------------------------

/**
 * What one friend's app was last told of pushing to mine (core/sealed.ts, `sealGiven`): a pass (core/webpush.ts), or none:
 * notifications are off, or this friend is muted. `gen`: my subscription's name, so my app knows its own pass is of the
 * one it has now. `at`: my clock, or just after the one before; the later one holds, and it says nothing more.
 */
export type Given = { pass: string | null; gen: string; at: number };

/** Padded with spaces to one length, which JSON does not mind: the server cannot tell a pass from none. */
export const givenText = (g: Given): string => JSON.stringify({ pass: g.pass, gen: g.gen, at: g.at }).padEnd(PASS_BODY_BYTES);

export function parseGiven(text: string): Given | null {
  if (text.length > PASS_BODY_BYTES) return null;
  try {
    const g = JSON.parse(text) as Partial<Given> | null;
    if (!g || typeof g !== 'object' || !(g.pass === null || isPass(g.pass)) || typeof g.gen !== 'string' || g.gen.length > 32 || !isWhen(g.at)) return null;
    return { pass: g.pass, gen: g.gen, at: g.at };
  } catch {
    return null;
  }
}

/** A friend is given a new pass once theirs is this old: long before it runs out (core/webpush.ts, PASS_KEEP_MS). */
export const GIVE_AGAIN_MS = 14 * 24 * 3600_000;

/**
 * Whether a friend is to be told anew: `last` is what the server has of mine, `kept` when it took it, `want` what holds now.
 * Never told and off: no. `now` and `kept` are the Room's clock, as `Given.at` may be months ahead of it. An age no pass can
 * have, below none, is a clock of mine set back since: given anew too.
 */
export function toGive(last: (Given & { kept: number }) | null, want: { on: boolean; gen: string }, now: number): boolean {
  if (!want.on) return !!last?.pass;
  return !last?.pass || last.gen !== want.gen || Math.abs(now - last.kept) > GIVE_AGAIN_MS;
}

// What a push says -------------------------------------------------------------------------------------------------

const HINT_DOMAIN = 'dave push hint v1';
const IV_BYTES = 12;
const HINT_BYTES = 32;
/** Every hint is as long: iv, padded time, tag, base64url. */
export const HINT_LENGTH = Math.ceil(((IV_BYTES + HINT_BYTES + 16) * 4) / 3);
export const isHint = (v: unknown): v is string => typeof v === 'string' && v.length === HINT_LENGTH && /^[A-Za-z0-9_-]+$/.test(v);

/**
 * All a push says: up to when there is news (`at`, the Room's clock), sealed with the conversation's text key. Neither
 * the Worker nor the push service learns which conversation it is of; the service worker finds the one whose key opens it.
 */
export async function sealHint(key: CryptoKey, roomId: string, at: number): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: utf8(`${HINT_DOMAIN}\n${roomId}`) as BufferSource }, key, utf8(String(at).padEnd(HINT_BYTES)) as BufferSource));
  const out = new Uint8Array(iv.length + sealed.length);
  out.set(iv);
  out.set(sealed, iv.length);
  return toBase64Url(out);
}

/** Up to when a push says there is news, if this conversation's key opens it; null for any other. */
export async function openHint(key: CryptoKey, roomId: string, hint: string): Promise<number | null> {
  const bytes = isHint(hint) ? fromBase64Url(hint) : null;
  if (!bytes) return null;
  try {
    const at = Number(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.subarray(0, IV_BYTES) as BufferSource, additionalData: utf8(`${HINT_DOMAIN}\n${roomId}`) as BufferSource }, key, bytes.subarray(IV_BYTES) as BufferSource)));
    return isWhen(at) ? at : null;
  } catch {
    return null;
  }
}

/** Texts sent close together go as one push: at most one to a friend this often, and one after the last. */
export const PUSH_EVERY_MS = 15_000;
/** How long a friend's page on screen has to say a text came (`got`) before it is pushed. */
export const GOT_WAIT_MS = 3_000;

// What the service worker asks the Room ----------------------------------------------------------------------------

/**
 * A sync asked over HTTP, with no socket: it says who asks and proves it as a socket's challenge does (core/identity.ts,
 * `answerChallenge`), over the room, the time and where from, in place of a nonce the Room would have had to hand out.
 * The room is in the body, not in the address, which Cloudflare's logs of the Worker keep.
 */
export type PushSync = { room: string; publicKey: string; at: number; since: number; hmac: string; signature: string };
/** An ask from longer ago than this, or as far ahead, is not answered: its clock is off, or it is an old one played again. */
export const PUSH_SYNC_SKEW_MS = 2 * 60_000;
/** A friend's service worker is answered once per this at most. */
export const PUSH_SYNC_EVERY_MS = 1_000;

/** What an ask's proof is over. */
export const pushSyncBytes = (roomId: string, ask: { at: number; since: number }): Uint8Array => utf8(['dave push sync v1', roomId, String(ask.at), String(ask.since)].join('\n'));

export async function pushSyncBody(input: { roomId: string; authKey: string; publicKeyRaw: Uint8Array; privateKey: CryptoKey; at: number; since: number }): Promise<PushSync> {
  const { hmac, signature } = await answerChallenge({ ...input, nonce: pushSyncBytes(input.roomId, input) });
  return { room: input.roomId, publicKey: toBase64Url(input.publicKeyRaw), at: input.at, since: input.since, hmac: toBase64Url(hmac), signature: toBase64Url(signature) };
}

export function parsePushSync(text: string | null): PushSync | null {
  try {
    const a = JSON.parse(text ?? '') as Partial<PushSync> | null;
    if (!a || typeof a !== 'object' || typeof a.room !== 'string' || !isRoomId(a.room) || !isPublicKeyText(a.publicKey) || !isWhen(a.at) || !isWhen(a.since)) return null;
    if (typeof a.hmac !== 'string' || a.hmac.length !== 43 || typeof a.signature !== 'string' || a.signature.length !== 86) return null;
    return { room: a.room, publicKey: a.publicKey, at: a.at, since: a.since, hmac: a.hmac, signature: a.signature };
  } catch {
    return null;
  }
}

/** The Room's answer: a `sync`'s, in one piece. `upTo` as in a `history` frame: with `more`, the last entry's time. `now`: the Room's clock. */
export type PushSynced = { entries: Array<KeptEntry | KeptChange>; upTo: number; more: boolean; now: number };

// What the app leaves for its service worker, and it for the app ----------------------------------------------------

/** How much a notification says: who wrote and what, who wrote, or neither. */
export const PUSH_PREVIEWS = ['full', 'sender', 'private'] as const;
export type PushPreview = (typeof PUSH_PREVIEWS)[number];

/** My push subscription as this browser had it last: another endpoint is another one, and takes a new name (`Given.gen`). */
export type PushSub = { gen: string; endpoint: string };
export function parsePushSub(raw: string | null): PushSub | null {
  try {
    const s = JSON.parse(raw ?? '') as Partial<PushSub> | null;
    return s && typeof s === 'object' && typeof s.gen === 'string' && typeof s.endpoint === 'string' ? { gen: s.gen, endpoint: s.endpoint } : null;
  } catch {
    return null;
  }
}

/** A conversation as the service worker needs it: whose it is, as I see them, and what opens it. */
export type PushPair = { friend: Identity; roomId: string; authKey: string; textKey: CryptoKey };
/**
 * What I chose of notifications. `on`: by my own word, null for none of mine, which is on once the browser allows them.
 * `muted`: the friends whose messages bring none, by key.
 */
export type PushChoice = { on: boolean | null; preview: PushPreview; muted: readonly string[] };
export const NO_CHOICE: PushChoice = { on: null, preview: 'full', muted: [] };
/**
 * IndexedDB `pushSetup`: my choices, there alone, so the app and its service worker cannot differ on them, and my
 * conversations, none while notifications are off. Written by the app alone.
 */
export type PushSetup = PushChoice & { pairs: PushPair[] };
export function parsePushSetup(raw: unknown): PushSetup | null {
  const s = raw as Partial<PushSetup> | null | undefined;
  if (!s || typeof s !== 'object' || !Array.isArray(s.pairs)) return null;
  const pairs = s.pairs.flatMap((x: unknown): PushPair[] => {
    const p = x as Partial<PushPair> | null;
    if (!p || typeof p !== 'object' || !isIdentity(p.friend) || typeof p.roomId !== 'string' || typeof p.authKey !== 'string' || !p.textKey || typeof p.textKey !== 'object') return [];
    return [{ friend: p.friend, roomId: p.roomId, authKey: p.authKey, textKey: p.textKey }];
  });
  return {
    on: typeof s.on === 'boolean' ? s.on : null,
    preview: PUSH_PREVIEWS.find((p) => p === s.preview) ?? 'private', // no telling what I chose: nothing is shown
    muted: Array.isArray(s.muted) ? s.muted.filter((k: unknown): k is string => typeof k === 'string') : [],
    pairs,
  };
}

/**
 * The setup with the conversations made so far. One this page has not made yet stays as the last page left it: a browser
 * that knows many friends takes a while to make them all (client/privates.ts, `slot`), and may be closed before.
 */
export function pushSetupOf(was: PushSetup | null, choice: PushChoice, pairs: readonly PushPair[]): PushSetup {
  const made = new Map(pairs.map((p) => [p.friend.publicKey, p]));
  const before = (was?.pairs ?? []).map((p) => made.get(p.friend.publicKey) ?? p); // in their places: a start makes them in any order
  for (const p of before) made.delete(p.friend.publicKey);
  return { ...choice, pairs: choice.on ? [...before, ...made.values()] : [] };
}
/** Whether two say the same. A conversation's keys go with its room id. */
export const samePushSetup = (a: PushSetup, b: PushSetup): boolean => a.on === b.on && a.preview === b.preview
  && a.muted.length === b.muted.length && a.muted.every((k, i) => k === b.muted[i])
  && a.pairs.length === b.pairs.length && a.pairs.every((p, i) => p.roomId === b.pairs[i]!.roomId && sameIdentity(p.friend, b.pairs[i]!.friend));

/**
 * IndexedDB `pushPlace:<roomId>`: where the app stands in a conversation, by the Room's clock, written once its lines are:
 * it has everything up to `synced`, its history starts after `from`, and the friend's lines up to `read` are read.
 */
export type PushPlace = { synced: number; from: number; read: number };
export function parsePushPlace(raw: unknown): PushPlace | null {
  const p = raw as Partial<PushPlace> | null | undefined;
  return p && typeof p === 'object' && isWhen(p.synced) && isWhen(p.from) && isWhen(p.read) ? { synced: p.synced, from: p.from, read: p.read } : null;
}

/**
 * IndexedDB `pushInbox:<roomId>`: what the service worker fetched, still sealed, and that it is all there is between
 * `since` and `upTo`: both in one write. The app takes the entries as a sync's and lets them go once it has kept them.
 * `ahead`: how far this device's clock was before the Room's then, so what has run out since is told by the Room's.
 */
export type PushInbox = { since: number; upTo: number; ahead: number; entries: Array<KeptEntry | KeptChange> };
export function parsePushInbox(raw: unknown): PushInbox | null {
  const b = raw as Partial<PushInbox> | null | undefined;
  if (!b || typeof b !== 'object' || !isWhen(b.since) || !isWhen(b.upTo) || !Number.isSafeInteger(b.ahead) || !Array.isArray(b.entries)) return null;
  const entries = b.entries.filter((x: unknown): x is KeptEntry | KeptChange => {
    const e = x as Partial<KeptEntry> | null;
    return !!e && typeof e === 'object' && typeof e.t === 'string' && typeof e.sealed === 'string' && typeof e.at === 'number' && typeof e.id === 'string' && typeof e.from?.publicKey === 'string';
  });
  return { since: b.since, upTo: b.upTo, ahead: b.ahead as number, entries };
}
/**
 * What of an inbox is still inside the window now, by the Room's clock as this device last knew it. `upTo`: up to when the
 * app has everything once it took that; null when something was left out, for this device's clock may have been set since,
 * and the Room still have it. The next sync then asks from before, and the Room says what is left.
 */
export function keptInInbox(box: PushInbox, now: number): { entries: PushInbox['entries']; upTo: number | null } {
  const entries = box.entries.filter((e) => withinKeep(e.at, now - box.ahead));
  return { entries, upTo: entries.length === box.entries.length ? box.upTo : null };
}

/**
 * An inbox with one more answer in it, each entry once (by writer and id, a line apart from its change), none past the
 * window: by the Room's clock, as the answer says it (`now`: this device's). A phone's own may be weeks ahead, and what it dropped would be gone, the
 * app being told that everything up to `upTo` is here.
 */
export function addToInbox(box: PushInbox | null, since: number, got: PushSynced, now: number): PushInbox {
  const ahead = now - got.now;
  // One that does not reach where this answer starts would leave a gap between them: the answer alone, then.
  if (!box || box.upTo < since) return { since, upTo: got.upTo, ahead, entries: got.entries };
  const held = new Set(box.entries.map(entryKey));
  const entries = [...box.entries, ...got.entries.filter((e) => !held.has(entryKey(e)))].filter((e) => withinKeep(e.at, got.now));
  return { since: Math.min(box.since, since), upTo: Math.max(box.upTo, got.upTo), ahead, entries };
}
const entryKey = (e: KeptEntry | KeptChange): string => `${e.t} ${e.from.publicKey} ${e.id}`;

/** An inbox once the app has kept what it `took`: what came meanwhile stays, and it goes with its last entry. */
export function takenFromInbox(box: PushInbox | null, took: PushInbox): PushInbox | null {
  if (!box) return null;
  const gone = new Set(took.entries.map(entryKey));
  const entries = box.entries.filter((e) => !gone.has(entryKey(e)));
  return entries.length || box.upTo > took.upTo ? { ...box, entries } : null;
}

/** IndexedDB `pushOpen`: the notification I tapped, for the page it opens. */
export type PushOpen = { friend: Identity; at: number };
/** A tap this long ago is no reason any more to open a conversation: the page did not come. */
export const PUSH_OPEN_MS = 60_000;
export function parsePushOpen(raw: unknown): PushOpen | null {
  const o = raw as Partial<PushOpen> | null | undefined;
  return o && typeof o === 'object' && isIdentity(o.friend) && isWhen(o.at) ? { friend: o.friend, at: o.at } : null;
}

// The notification -------------------------------------------------------------------------------------------------

/** What is unread in a conversation, oldest first: the friend's lines after `after`, each once, as their changes leave them. `now`: the Room's clock. */
export function unreadLines(input: { lines: readonly StoredText[]; changes: ReadonlyMap<string, StoredChange>; mine: string; after: number; now: number }): StoredText[] {
  const out = new Map<string, StoredText>();
  for (const l of input.lines) {
    if (l.from.publicKey === input.mine || l.at <= input.after || !withinKeep(l.at, input.now)) continue;
    const now = changedLine(l, input.changes.get(lineKey(l)));
    if (now) out.set(lineKey(l), now);
  }
  return [...out.values()].sort((a, b) => a.at - b.at);
}

/** The tag of a notification that says only that there is a message, of whichever conversation; one of a conversation has its room's id. */
export const ANY_NOTE = 'direct-message';

/** As many of the last lines as a notification shows; a phone shows about that many. */
const NOTE_LINES = 5;
const NOTE_LINE_MAX = 200;
const lineText = (l: Pick<StoredText, 'text' | 'file'>): string => {
  if (!l.file) return l.text.length > NOTE_LINE_MAX ? `${l.text.slice(0, NOTE_LINE_MAX)}…` : l.text;
  if (l.file.gif) return 'GIF';
  if (l.file.youtube) return l.file.youtube.title ?? 'Video';
  const kind = inlineKind(l.file.type);
  return kind === 'image' ? 'Photo' : kind === 'video' ? 'Video' : l.file.name;
};

/**
 * What the notification of a conversation says. `missing`: what the push was for could not be fetched in time, so there
 * is more than `unread`. `friend`: their name as I see it.
 */
export function noteOf(input: { preview: PushPreview; friend: string; unread: ReadonlyArray<Pick<StoredText, 'text' | 'file'>>; missing: boolean }): { title: string; body: string } {
  const { preview, friend, unread, missing } = input;
  if (preview === 'private') return { title: 'Dave', body: 'New message' };
  if (preview === 'sender') return { title: friend, body: missing || unread.length < 2 ? 'New message' : `${unread.length} new messages` };
  // More than fit: how many first, which a phone shows of a notification folded up too.
  const count = unread.length > NOTE_LINES ? [`${unread.length} new messages`] : [];
  return { title: friend, body: [...count, ...unread.slice(-NOTE_LINES).map(lineText), ...(missing || !unread.length ? ['New message'] : [])].join('\n') };
}
