// Web Push for private messages (ADR 0017), as the Worker sends it: straight to the browser's push service, encrypted to
// the browser (RFC 8291) and signed with this server's key (VAPID, RFC 8292). And passes: what a friend's app is given
// instead of my subscription.
//
// A pass is a push subscription sealed with a key only the Worker has. The Worker keeps none of it: whoever wants to push
// brings the pass, the Worker opens it, sends, and forgets. Each friend gets a pass of their own, sealed anew, so neither
// they nor the server's stored conversations can tell two passes for one browser from passes for two.
//
// WebCrypto only; runs unchanged in browsers, workerd and Node.
import { fromBase64Url, toBase64Url } from './identity';

/** A browser's push subscription, as `PushSubscription.toJSON()` has it. */
export type PushTarget = { endpoint: string; p256dh: string; auth: string };

/** Longer than any push service's address seen; it has to fit a pass (`PASS_BYTES`). */
export const MAX_ENDPOINT_LENGTH = 800;
/** How long a pass is good for. An app gives its friends new ones long before (client/push.ts). */
export const PASS_KEEP_MS = 90 * 24 * 3600_000;
/** How many passes one ask brings, always: the server is not to learn from it how many friends I have. */
export const PASSES_PER_ASK = 32;

const IV_BYTES = 12;
const TAG_BYTES = 16;
/** What is sealed in a pass, padded: every pass is as long as any other. */
const PASS_BYTES = 1024;
/** A pass as text: iv, padded subscription, tag, base64url. */
export const PASS_LENGTH = Math.ceil(((IV_BYTES + PASS_BYTES + TAG_BYTES) * 4) / 3);
const PASS_DOMAIN = 'dave push pass v1';

const utf8 = (s: string) => new TextEncoder().encode(s);
const concat = (...parts: Uint8Array[]): Uint8Array => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
};

/**
 * Whether an address is one of a real browser's push service: Chrome's and those built on it, Firefox's, Safari's, Edge's.
 * The Worker posts nowhere else, or a made-up subscription would have it knock on any door.
 */
export function isPushEndpoint(endpoint: unknown): endpoint is string {
  if (typeof endpoint !== 'string' || endpoint.length > MAX_ENDPOINT_LENGTH) return false;
  let url: URL;
  try { url = new URL(endpoint); } catch { return false; }
  if (url.protocol !== 'https:' || url.port !== '' || url.username !== '' || url.password !== '' || url.pathname.length < 2) return false;
  const host = url.hostname;
  return host === 'fcm.googleapis.com' || host === 'updates.push.services.mozilla.com' || host.endsWith('.push.apple.com') || host.endsWith('.notify.windows.com');
}

/** A subscription as a browser gives it, or null for anything a push could not go to. */
export function parsePushTarget(v: unknown): PushTarget | null {
  const t = v as Partial<PushTarget> | null;
  if (!t || typeof t !== 'object' || !isPushEndpoint(t.endpoint) || typeof t.p256dh !== 'string' || typeof t.auth !== 'string') return null;
  const point = fromBase64Url(t.p256dh);
  if (point?.length !== 65 || point[0] !== 0x04 || fromBase64Url(t.auth)?.length !== 16) return null;
  return { endpoint: t.endpoint, p256dh: t.p256dh, auth: t.auth };
}

/** The Worker's keys (the secret PUSH_KEYS, made by scripts/push-keys.mjs): its VAPID key pair and what seals passes. */
export type PushKeys = { publicKey: string; sign: CryptoKey; pass: CryptoKey };

/** The keys from the secret's JSON `{ vapid: { x, y, d }, pass }`; null for anything else: no push on this server. */
export async function importPushKeys(secret: string | undefined): Promise<PushKeys | null> {
  if (!secret) return null;
  try {
    const { vapid, pass } = JSON.parse(secret) as { vapid: { x: string; y: string; d: string }; pass: string };
    const [x, y, passKey] = [fromBase64Url(vapid.x), fromBase64Url(vapid.y), fromBase64Url(pass)];
    if (x?.length !== 32 || y?.length !== 32 || passKey?.length !== 32) return null;
    return {
      publicKey: toBase64Url(concat(new Uint8Array([4]), x, y)),
      sign: await crypto.subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', x: vapid.x, y: vapid.y, d: vapid.d }, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']),
      pass: await crypto.subtle.importKey('raw', passKey as BufferSource, 'AES-GCM', false, ['encrypt', 'decrypt']),
    };
  } catch {
    return null;
  }
}

/**
 * A pass opened: where to push, and its `topic`. The push service keeps one push of a topic for a browser that is off, the
 * newest. The topic is the pass's own, random: it tells the push service nothing but that pushes came by one pass.
 */
export type Pass = PushTarget & { made: number; topic: string };

export async function sealPass(key: CryptoKey, target: PushTarget, now: number): Promise<string> {
  // By the day: of two passes, the minute they were made in would say they are one browser's.
  const made = now - (now % (24 * 3600_000));
  const topic = toBase64Url(crypto.getRandomValues(new Uint8Array(24)));
  const text = utf8(JSON.stringify({ ...target, made, topic } satisfies Pass));
  if (text.length > PASS_BYTES) throw new Error('subscription too long');
  const padded = new Uint8Array(PASS_BYTES).fill(0x20);
  padded.set(text);
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const sealed = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: utf8(PASS_DOMAIN) as BufferSource }, key, padded as BufferSource);
  return toBase64Url(concat(iv, new Uint8Array(sealed)));
}

/** A pass opened, if this server made it and it is not past PASS_KEEP_MS; null for anything else, never thrown. */
export async function openPass(key: CryptoKey, pass: string, now: number): Promise<Pass | null> {
  const bytes = pass.length === PASS_LENGTH ? fromBase64Url(pass) : null;
  if (!bytes) return null;
  try {
    const text = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.subarray(0, IV_BYTES) as BufferSource, additionalData: utf8(PASS_DOMAIN) as BufferSource }, key, bytes.subarray(IV_BYTES) as BufferSource);
    const p = JSON.parse(new TextDecoder().decode(text)) as Partial<Pass>;
    const target = parsePushTarget(p);
    if (!target || typeof p.made !== 'number' || typeof p.topic !== 'string' || now - p.made > PASS_KEEP_MS) return null;
    return { ...target, made: p.made, topic: p.topic };
  } catch {
    return null;
  }
}

/** The `Authorization` header a push goes with (RFC 8292): signed for this push service alone, for twelve hours. */
export async function vapidHeader(keys: PushKeys, endpoint: string, contact: string, now: number): Promise<string> {
  const part = (v: unknown) => toBase64Url(utf8(JSON.stringify(v)));
  const claims = `${part({ typ: 'JWT', alg: 'ES256' })}.${part({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: contact })}`;
  const signature = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, keys.sign, utf8(claims) as BufferSource);
  return `vapid t=${claims}.${toBase64Url(new Uint8Array(signature))}, k=${keys.publicKey}`;
}

const ECDH = { name: 'ECDH', namedCurve: 'P-256' } as const;
const RECORD_BYTES = 4096;

async function hkdf(salt: Uint8Array, secret: Uint8Array, info: Uint8Array, bytes: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey('raw', secret as BufferSource, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: salt as BufferSource, info: info as BufferSource }, key, bytes * 8));
}

/**
 * A push's body, encrypted to the browser it goes to (RFC 8291, `aes128gcm` of RFC 8188, one record). `fixed`: the key pair
 * and salt of the RFC's example, for the test; made anew for every push otherwise.
 */
export async function encryptPush(target: Pick<PushTarget, 'p256dh' | 'auth'>, payload: Uint8Array, fixed?: { keys: CryptoKeyPair; salt: Uint8Array }): Promise<Uint8Array> {
  const theirs = fromBase64Url(target.p256dh)!;
  const auth = fromBase64Url(target.auth)!;
  const keys = fixed?.keys ?? (await crypto.subtle.generateKey(ECDH, true, ['deriveBits']) as CryptoKeyPair);
  const salt = fixed?.salt ?? crypto.getRandomValues(new Uint8Array(16));
  const mine = new Uint8Array(await crypto.subtle.exportKey('raw', keys.publicKey) as ArrayBuffer);
  const publicKey = await crypto.subtle.importKey('raw', theirs as BufferSource, ECDH, false, []);
  // Workers types spell the field `$public`; every runtime takes `public`.
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: publicKey } as unknown as Parameters<SubtleCrypto['deriveBits']>[0], keys.privateKey, 256));
  const secret = await hkdf(auth, shared, concat(utf8('WebPush: info\0'), theirs, mine), 32);
  const [content, nonce] = await Promise.all([hkdf(salt, secret, utf8('Content-Encoding: aes128gcm\0'), 16), hkdf(salt, secret, utf8('Content-Encoding: nonce\0'), 12)]);
  const key = await crypto.subtle.importKey('raw', content as BufferSource, 'AES-GCM', false, ['encrypt']);
  // 0x02 ends the last record.
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce as BufferSource }, key, concat(payload, new Uint8Array([2])) as BufferSource));
  const header = new Uint8Array(16 + 4 + 1);
  header.set(salt);
  new DataView(header.buffer).setUint32(16, RECORD_BYTES);
  header[20] = mine.length;
  return concat(header, mine, sealed);
}
