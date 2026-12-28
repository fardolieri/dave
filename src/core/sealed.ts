// Sealed texts (ADR 0005). A text leaves the writer's browser encrypted with the room's text key, which is derived from
// the shared secret and never reaches the server, and signed with the writer's identity key inside the encryption. The
// Room relays and keeps (ADR 0009) what it cannot read; a friend opens it and checks that the identity the server says it
// came from wrote it, for this room and under this id.
//
// Inside: signature (64 bytes) || UTF-8 text || 0x80 || zeros up to a multiple of 256 bytes, so the length on the wire
// says little. Outside: iv (12 bytes) || AES-GCM ciphertext and tag, base64url. The additional data binds the room and
// the id, so a sealed text cannot be passed off in another room or under another id.
//
// An attachment's announcement (ADR 0006) is sealed the same way under its own domain, `dave file v1`: its body is the
// file's description as JSON (core/attachment.ts), so a text cannot be passed off as a file or a file as a text.
//
// A private conversation (ADR 0011) is a room of two whose secret only its two browsers derive: ECDH between their private
// text keys (`pairSecret`), each browser's own and published signed by its identity key (`signPrivateTextKey`, ADR 0007).
// Its texts are sealed as any room's.
//
// A friend's profile (ADR 0010), the name and picture friends see, is sealed the same way under `dave profile v1`, with the
// room's text key, under the id `profile`: the server passes on and lists what it cannot read, and a friend opens it
// and checks that the identity it is listed under wrote it. The watch party a friend is in (core/party.ts) goes the same
// way under `dave watch party v1`, under the id `party`, and the game a friend plays (core/game.ts) under `dave game v1`,
// under the id `game`.
//
// A friend's reactions to a line (ADR 0015, core/reaction.ts) are sealed as a text is, under `dave reaction v1` and an id
// of their own: the line and the emoji are inside, so the server learns that someone reacted, not to what or with what.
//
// A change of a line (ADR 0016, core/change.ts), an edit or a delete, is sealed the same way, under `dave change v1` and
// an id of its own.
//
// A pass (ADR 0017, core/webpush.ts), what a friend's app needs to push to mine, is sealed the same way under `dave push
// pass v1`: whether there is one or it is taken back, the server sees the same length.
//
// WebCrypto only; runs unchanged in browsers, workerd and Node.
import { fromBase64Url, importPublicKey, signBytes, toBase64Url, verifyBytes } from './identity';
import { MAX_EVENT_BODY_BYTES, MAX_TEXT_LENGTH, normaliseName, normalisePicture } from './protocol';
import { MAX_FILE_BODY_BYTES, parseFileMeta, type FileMeta } from './attachment';
import { parseParty, partyText, type Party } from './party';
import { gameText, parseGame, type Game } from './game';
import { parseReaction, reactionText, type Reaction } from './reaction';
import { changeText, parseChange, type Change } from './change';
import { givenText, parseGiven, type Given } from './push';

const DOMAIN = 'dave text v1';
const FILE_DOMAIN = 'dave file v1';
const PRIVATE_TEXT_KEY_DOMAIN = 'dave private text key v1';
const PROFILE_DOMAIN = 'dave profile v1';
const PAIR_DOMAIN = 'dave pair room v1';
const PIECE_DOMAIN = 'dave file piece v1';
const PARTY_DOMAIN = 'dave watch party v1';
const PROFILE_ID = 'profile';
const PARTY_ID = 'party';
const GAME_DOMAIN = 'dave game v1';
const GAME_ID = 'game';
const EVENT_DOMAIN = 'dave call event v1';
const REACTION_DOMAIN = 'dave reaction v1';
const CHANGE_DOMAIN = 'dave change v1';
const GIVEN_DOMAIN = 'dave push pass v1';
const IV_BYTES = 12;
const TAG_BYTES = 16;
const SIGNATURE_BYTES = 64; // ECDSA P-256 as WebCrypto writes it: r || s
const BUCKET = 256;

const utf8 = (s: string) => new TextEncoder().encode(s);

/**
 * The bytes the writer signs and every friend verifies. Keys, room ids and text ids hold no newline; the text comes last.
 * `to`, the friend a private text is for, only in a private text's.
 */
export function textBindingBytes(input: { roomId: string; id: string; from: string; to?: string; text: string }, domain = DOMAIN): Uint8Array {
  return utf8([domain, input.roomId, input.id, input.from, ...(input.to === undefined ? [] : [input.to]), input.text].join('\n'));
}

const additionalData = (roomId: string, id: string, domain = DOMAIN, to?: string) => utf8([domain, roomId, id, ...(to === undefined ? [] : [to])].join('\n'));

function pad(bytes: Uint8Array): Uint8Array {
  const out = new Uint8Array(Math.ceil((bytes.length + 1) / BUCKET) * BUCKET);
  out.set(bytes);
  out[bytes.length] = 0x80;
  return out;
}

function unpad(bytes: Uint8Array): Uint8Array | null {
  let end = bytes.length - 1;
  while (end >= 0 && bytes[end] === 0) end--;
  return end >= 0 && bytes[end] === 0x80 ? bytes.subarray(0, end) : null;
}

/** Writer side: the text sealed for this room, signed by `from` (the writer's own public key, base64url). */
export function sealText(input: { key: CryptoKey; privateKey: CryptoKey; roomId: string; id: string; from: string; text: string }): Promise<string> {
  return seal(input, DOMAIN);
}

/** Writer side: a file's announcement sealed for this room, signed by `from`. */
export function sealFile(input: { key: CryptoKey; privateKey: CryptoKey; roomId: string; id: string; from: string; file: FileMeta }): Promise<string> {
  return seal({ ...input, text: JSON.stringify(input.file) }, FILE_DOMAIN);
}

/** Writer side: my reactions to a line (core/reaction.ts), sealed for this room under their own id, signed by `from`. */
export function sealReaction(input: { key: CryptoKey; privateKey: CryptoKey; roomId: string; id: string; from: string; reaction: Reaction }): Promise<string> {
  return seal({ ...input, text: reactionText(input.reaction) }, REACTION_DOMAIN);
}

export type OpenedReaction = { ok: true; reaction: Reaction } | { ok: false; reason: 'unreadable' | 'bad signature' | 'bad key' | 'invalid reaction' };

/** Reader side: a friend's reactions, on the same terms as a text's. One the app would not send is refused. */
export async function openReaction(input: { key: CryptoKey; roomId: string; id: string; from: string; sealed: string }): Promise<OpenedReaction> {
  const opened = await open(input, REACTION_DOMAIN);
  if (!opened.ok) return { ok: false, reason: opened.reason === 'invalid text' ? 'invalid reaction' : opened.reason };
  const reaction = parseReaction(opened.text);
  return reaction ? { ok: true, reaction } : { ok: false, reason: 'invalid reaction' };
}

/** Writer side: a change of a line of mine (core/change.ts), sealed for this room under its own id, signed by `from`. */
export function sealChange(input: { key: CryptoKey; privateKey: CryptoKey; roomId: string; id: string; from: string; change: Change }): Promise<string> {
  return seal({ ...input, text: changeText(input.change) }, CHANGE_DOMAIN);
}

export type OpenedChange = { ok: true; change: Change } | { ok: false; reason: 'unreadable' | 'bad signature' | 'bad key' | 'invalid change' };

/** Reader side: a friend's change of a line of theirs, on the same terms as a text's. One the app would not send is refused. */
export async function openChange(input: { key: CryptoKey; roomId: string; id: string; from: string; sealed: string }): Promise<OpenedChange> {
  const opened = await open(input, CHANGE_DOMAIN);
  if (!opened.ok) return { ok: false, reason: opened.reason === 'invalid text' ? 'invalid change' : opened.reason };
  const change = parseChange(opened.text);
  return change ? { ok: true, change } : { ok: false, reason: 'invalid change' };
}

/** Writer side: the pass I give a friend (ADR 0017), or that I take it back, sealed for this room, signed by `from`. */
export function sealGiven(input: { key: CryptoKey; privateKey: CryptoKey; roomId: string; id: string; from: string; given: Given }): Promise<string> {
  return seal({ ...input, text: givenText(input.given) }, GIVEN_DOMAIN);
}

/** Reader side: the pass a friend gave me, or took back; null for anything the app would not send. */
export async function openGiven(input: { key: CryptoKey; roomId: string; id: string; from: string; sealed: string }): Promise<Given | null> {
  const opened = await open(input, GIVEN_DOMAIN);
  return opened.ok ? parseGiven(opened.text) : null;
}

async function seal(input: { key: CryptoKey; privateKey: CryptoKey; roomId: string; id: string; from: string; to?: string; text: string }, domain: string): Promise<string> {
  const signature = await signBytes(input.privateKey, textBindingBytes(input, domain));
  const text = utf8(input.text);
  const inner = new Uint8Array(signature.length + text.length);
  inner.set(signature);
  inner.set(text, signature.length);
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const sealed = new Uint8Array(await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: additionalData(input.roomId, input.id, domain, input.to) as BufferSource }, input.key, pad(inner) as BufferSource,
  ));
  const out = new Uint8Array(iv.length + sealed.length);
  out.set(iv);
  out.set(sealed, iv.length);
  return toBase64Url(out);
}

export type OpenedText = { ok: true; text: string } | { ok: false; reason: 'unreadable' | 'bad signature' | 'bad key' | 'invalid text' };

/**
 * Reader side: the text, if it was sealed with this room's key under this id and signed by `from`, the identity the
 * server attributed it to. Anything else is refused with the reason, never thrown.
 */
export async function openText(input: { key: CryptoKey; roomId: string; id: string; from: string; sealed: string }): Promise<OpenedText> {
  const opened = await open(input, DOMAIN);
  if (!opened.ok) return opened;
  // A friend's client keeps to the same rules as the composer; one that does not is not shown.
  if (opened.text.trim().length === 0 || opened.text.length > MAX_TEXT_LENGTH) return { ok: false, reason: 'invalid text' };
  return opened;
}

export type OpenedFile = { ok: true; file: FileMeta } | { ok: false; reason: 'unreadable' | 'bad signature' | 'bad key' | 'invalid file' };

/** Reader side: a file's announcement, on the same terms as a text's. One that does not describe a file is refused. */
export async function openFile(input: { key: CryptoKey; roomId: string; id: string; from: string; sealed: string }): Promise<OpenedFile> {
  const opened = await open(input, FILE_DOMAIN);
  if (!opened.ok) return { ok: false, reason: opened.reason === 'invalid text' ? 'invalid file' : opened.reason };
  let file: FileMeta | null = null;
  try {
    file = opened.text.length <= MAX_FILE_BODY_BYTES ? parseFileMeta(JSON.parse(opened.text)) : null;
  } catch { /* not JSON */ }
  return file ? { ok: true, file } : { ok: false, reason: 'invalid file' };
}

async function open(input: { key: CryptoKey; roomId: string; id: string; from: string; to?: string; sealed: string }, domain: string): Promise<OpenedText> {
  const bytes = fromBase64Url(input.sealed);
  if (!bytes || bytes.length < IV_BYTES + TAG_BYTES + BUCKET) return { ok: false, reason: 'unreadable' };
  let inner: Uint8Array | null;
  try {
    inner = unpad(new Uint8Array(await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: bytes.subarray(0, IV_BYTES) as BufferSource, additionalData: additionalData(input.roomId, input.id, domain, input.to) as BufferSource },
      input.key, bytes.subarray(IV_BYTES) as BufferSource,
    )));
  } catch {
    return { ok: false, reason: 'unreadable' };
  }
  if (!inner || inner.length < SIGNATURE_BYTES) return { ok: false, reason: 'unreadable' };
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(inner.subarray(SIGNATURE_BYTES));
  } catch {
    return { ok: false, reason: 'invalid text' };
  }
  const raw = fromBase64Url(input.from);
  const publicKey = raw && (await importPublicKey(raw));
  if (!publicKey) return { ok: false, reason: 'bad key' };
  const ok = await verifyBytes(publicKey, inner.subarray(0, SIGNATURE_BYTES), textBindingBytes({ ...input, text }, domain));
  if (!ok) return { ok: false, reason: 'bad signature' };
  return { ok: true, text };
}

/**
 * A piece of a file the server keeps (ADR 0009), sealed in the browser with the room's text key: AES-GCM, the room, the
 * file's hash, the piece's place and how many there are as the additional data, so the server can neither read a piece
 * nor pass one off for another. Not signed: the file's hash is, in its announcement, and the whole file is checked
 * against it once it is put together. Out: iv (12 bytes) || ciphertext and tag.
 */
export async function sealPiece(input: { key: CryptoKey; roomId: string; hash: string; n: number; of: number; bytes: Uint8Array }): Promise<Uint8Array> {
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const additionalData = utf8([PIECE_DOMAIN, input.roomId, input.hash, String(input.n), String(input.of)].join('\n'));
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: additionalData as BufferSource }, input.key, input.bytes as BufferSource));
  const out = new Uint8Array(iv.length + sealed.length);
  out.set(iv);
  out.set(sealed, iv.length);
  return out;
}

/** A kept piece opened, if it was sealed for this room, file, place and count; null for anything else, never thrown. */
export async function openPiece(input: { key: CryptoKey; roomId: string; hash: string; n: number; of: number; sealed: Uint8Array }): Promise<Uint8Array | null> {
  if (input.sealed.length < IV_BYTES + TAG_BYTES) return null;
  const additionalData = utf8([PIECE_DOMAIN, input.roomId, input.hash, String(input.n), String(input.of)].join('\n'));
  try {
    return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: input.sealed.subarray(0, IV_BYTES) as BufferSource, additionalData: additionalData as BufferSource }, input.key, input.sealed.subarray(IV_BYTES) as BufferSource));
  } catch {
    return null;
  }
}

/** A friend's profile as opened: the name and picture friends see. */
export type Profile = { name: string; picture?: string };

/** Writer side: my profile sealed for this room, signed by `from` (my public key, base64url). */
export function sealProfile(input: { key: CryptoKey; privateKey: CryptoKey; roomId: string; from: string; profile: Profile }): Promise<string> {
  const { name, picture } = input.profile;
  return seal({ ...input, id: PROFILE_ID, text: JSON.stringify({ name, ...(picture ? { picture } : {}) }) }, PROFILE_DOMAIN);
}

/**
 * Reader side: a profile, if it was sealed with this room's key and signed by `from`, the identity it is listed under, and
 * holds a name and picture as the composer makes them (the server can no longer check them). Null for anything else.
 */
export async function openProfile(input: { key: CryptoKey; roomId: string; from: string; sealed: string }): Promise<Profile | null> {
  const opened = await open({ ...input, id: PROFILE_ID }, PROFILE_DOMAIN);
  if (!opened.ok) return null;
  try {
    const p = JSON.parse(opened.text) as Partial<Profile> | null;
    if (!p || typeof p.name !== 'string' || normaliseName(p.name) !== p.name) return null;
    if (p.picture !== undefined && (typeof p.picture !== 'string' || normalisePicture(p.picture) !== p.picture)) return null;
    return { name: p.name, ...(p.picture ? { picture: p.picture } : {}) };
  } catch {
    return null;
  }
}

/**
 * Writer side: the watch party I am in (core/party.ts), sealed for this room under its own domain and signed by `from`,
 * as my profile is: the server learns that I am in a party, not what it plays.
 */
export function sealParty(input: { key: CryptoKey; privateKey: CryptoKey; roomId: string; from: string; party: Party }): Promise<string> {
  return seal({ ...input, id: PARTY_ID, text: partyText(input.party) }, PARTY_DOMAIN);
}

/** Reader side: a friend's watch party, if it was sealed with this room's key and signed by `from`; null for anything else. */
export async function openParty(input: { key: CryptoKey; roomId: string; from: string; sealed: string }): Promise<Party | null> {
  const opened = await open({ ...input, id: PARTY_ID }, PARTY_DOMAIN);
  return opened.ok ? parseParty(opened.text) : null;
}

/** Writer side: the game I play (core/game.ts), sealed as my watch party is: the server learns that I play, not what. */
export function sealGame(input: { key: CryptoKey; privateKey: CryptoKey; roomId: string; from: string; game: Game }): Promise<string> {
  return seal({ ...input, id: GAME_ID, text: gameText(input.game) }, GAME_DOMAIN);
}

/** Reader side: a friend's game, if it was sealed with this room's key and signed by `from`; null for anything else, a game this app does not know too. */
export async function openGame(input: { key: CryptoKey; roomId: string; from: string; sealed: string }): Promise<Game | null> {
  const opened = await open({ ...input, id: GAME_ID }, GAME_DOMAIN);
  return opened.ok ? parseGame(opened.text) : null;
}

/** A call event has its own signature domain. Sign the time too, so an old frame cannot play again as a new one. */
export type CallEvent = { name: string; sentAt: number; data?: unknown };
const eventName = (v: unknown): v is string => typeof v === 'string' && /^[a-zA-Z0-9._-]{1,64}$/.test(v);
export async function sealEvent(input: { key: CryptoKey; privateKey: CryptoKey; roomId: string; from: string; event: CallEvent }): Promise<string> {
  const text = JSON.stringify(input.event);
  if (!eventName(input.event.name) || utf8(text).length > MAX_EVENT_BODY_BYTES) throw new Error('invalid call event');
  return seal({ ...input, id: 'event', text }, EVENT_DOMAIN);
}

export async function openEvent(input: { key: CryptoKey; roomId: string; from: string; sealed: string }): Promise<CallEvent | null> {
  const opened = await open({ ...input, id: 'event' }, EVENT_DOMAIN);
  if (!opened.ok || utf8(opened.text).length > MAX_EVENT_BODY_BYTES) return null;
  try {
    const event = JSON.parse(opened.text) as CallEvent | null;
    return event && eventName(event.name) && Number.isSafeInteger(event.sentAt) ? event : null;
  } catch {
    return null;
  }
}

const ECDH = { name: 'ECDH', namedCurve: 'P-256' } as const;

/** Client side: this browser's key for private texts, an ECDH P-256 keypair whose private half never leaves it. */
export function generatePrivateTextKeyPair(): Promise<CryptoKeyPair> {
  return crypto.subtle.generateKey(ECDH, false, ['deriveBits']) as Promise<CryptoKeyPair>;
}

const privateTextKeyBytes = (identity: string, key: string) => utf8([PRIVATE_TEXT_KEY_DOMAIN, identity, key].join('\n'));

/**
 * The identity's signature over its key for private texts, so a server that hands out another key in its place is
 * found out: friends seal private texts only to a key its identity signed (`verifyPrivateTextKey`).
 */
export async function signPrivateTextKey(input: { privateKey: CryptoKey; identity: string; key: string }): Promise<string> {
  return toBase64Url(await signBytes(input.privateKey, privateTextKeyBytes(input.identity, input.key)));
}

/** Whether `key` is the key for private texts that `identity` signed, and a valid P-256 point. */
export async function verifyPrivateTextKey(input: { identity: string; key: string; sig: string }): Promise<boolean> {
  const raw = fromBase64Url(input.identity);
  const signature = fromBase64Url(input.sig);
  const publicKey = raw && (await importPublicKey(raw));
  if (!publicKey || !signature || !(await importPrivateTextKey(input.key))) return false;
  return verifyBytes(publicKey, signature, privateTextKeyBytes(input.identity, input.key));
}

/**
 * The secret of the room of two that is my private conversation with a friend (ADR 0011): ECDH between my private text
 * key and theirs, as they published it signed, through HKDF bound to both identities, in an order both agree on. The same
 * both ways, and only the two of us can derive it: being in the room is what says it is them. Null for a key that is no
 * point. Base64url, as an invite secret, so the room id, its auth key and its text key come from it as any room's.
 */
export async function pairSecret(input: { mine: CryptoKey; theirs: string; me: string; them: string }): Promise<string | null> {
  const theirs = await importPrivateTextKey(input.theirs);
  if (!theirs) return null;
  // Workers types spell the field `$public`; every runtime takes `public`.
  const shared = await crypto.subtle.deriveBits({ name: 'ECDH', public: theirs } as unknown as Parameters<SubtleCrypto['deriveBits']>[0], input.mine, 256);
  const hkdf = await crypto.subtle.importKey('raw', shared, 'HKDF', false, ['deriveBits']);
  const pair = [input.me, input.them].sort().join('\n');
  const bits = await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(32) as BufferSource, info: utf8(`${PAIR_DOMAIN}\n${pair}`) as BufferSource }, hkdf, 256);
  return toBase64Url(new Uint8Array(bits));
}

async function importPrivateTextKey(key: string): Promise<CryptoKey | null> {
  const raw = fromBase64Url(key);
  if (!raw || raw.length !== 65 || raw[0] !== 0x04) return null;
  try {
    return await crypto.subtle.importKey('raw', raw as BufferSource, ECDH, true, []);
  } catch {
    return null;
  }
}

