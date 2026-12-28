import { isHint, parsePushSync, PUSH_SYNC_SKEW_MS } from '../core/push';
import { HISTORY_KEEP_MS } from '../core/kept';
import { MAX_ENDPOINT_LENGTH, PASS_LENGTH, PASSES_PER_ASK, encryptPush, importPushKeys, openPass, parsePushTarget, sealPass, vapidHeader, type PushKeys } from '../core/webpush';
import { usedUpToday } from './relayusage';
import { json, upTo } from './ytsearch';

/**
 * Notifications of private messages (ADR 0017):
 * - `GET /push/key`: this server's VAPID public key, which a browser subscribes with; 204 without PUSH_KEYS, and the app
 *   offers no notifications.
 * - `POST /push/passes`: a browser's push subscription for PASSES_PER_ASK passes (core/webpush.ts), one for each friend it
 *   gives one to. Nothing is kept.
 * - `POST /push/send`: a pass and a hint, from a friend's app: the hint goes to the browser the pass is of. The ask names no
 *   room and nobody, and no Room is told: who pushes to whom stays apart from the conversations the server keeps (ADR 0011).
 * - `POST /push/sync`: what a service worker missed of one room, named in the body (worker/room.ts, `pushSync`), in two
 *   requests to Durable Objects, the Room's and the Store's.
 *
 * What goes wrong is logged by its status or its name alone, never an address, a pass or a hint.
 */
export const PUSH_PREFIX = '/push/';

/** How long the Worker waits for a push service. */
const PUSH_WAIT_MS = 10_000;
/** A sync's ask, with room to spare. */
const MAX_SYNC_BYTES = 1024;

const empty = (status: number): Response => new Response(null, { status, headers: { 'cache-control': 'no-store' } });

/** The keys, imported once per isolate; a deploy with other keys starts new ones. */
let imported: { secret: string; keys: Promise<PushKeys | null> } | null = null;
function keysOf(env: Env): Promise<PushKeys | null> {
  const secret = env.PUSH_KEYS;
  if (!secret) return Promise.resolve(null);
  if (imported?.secret !== secret) imported = { secret, keys: importPushKeys(secret) };
  return imported.keys;
}

/** Under the limit per IP that sockets have (wrangler.jsonc), counted apart from them. `what`: what is counted, for whom. */
async function allowed(env: Env, what: string): Promise<boolean> {
  return !env.UPGRADE_LIMIT || (await env.UPGRADE_LIMIT.limit({ key: what })).success;
}
const ipOf = (request: Request): string => request.headers.get('cf-connecting-ip') ?? 'unknown';

export async function push(request: Request, env: Env, keepAlive: (call: Promise<unknown>) => void): Promise<Response> {
  const what = new URL(request.url).pathname.slice(PUSH_PREFIX.length);
  try {
    if (what === 'key' && request.method === 'GET') {
      const keys = await keysOf(env);
      return keys ? json({ key: keys.publicKey }) : empty(204);
    }
    if (request.method !== 'POST') return empty(404);
    if (what === 'passes') return await passes(request, env);
    if (what === 'send') return await send(request, env);
    if (what === 'sync') return await sync(request, env, keepAlive);
    return empty(404);
  } catch (e) {
    // Its name alone: a message could carry the address of a push.
    console.log('push request failed', JSON.stringify({ reason: e instanceof Error ? e.name : 'unknown' }));
    return empty(500);
  }
}

const parsed = (text: string | null): Record<string, unknown> | null => {
  try {
    const v: unknown = JSON.parse(text ?? '');
    return v && typeof v === 'object' ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
};

async function passes(request: Request, env: Env): Promise<Response> {
  const keys = await keysOf(env);
  if (!keys) return empty(404);
  if (!(await allowed(env, `push-passes ${ipOf(request)}`))) return empty(429);
  const target = parsePushTarget(parsed(await upTo(request.body, MAX_ENDPOINT_LENGTH + 512)));
  if (!target) return empty(400);
  return json({ passes: await Promise.all(Array.from({ length: PASSES_PER_ASK }, () => sealPass(keys.pass, target, Date.now()))) });
}

async function send(request: Request, env: Env): Promise<Response> {
  const keys = await keysOf(env);
  if (!keys) return empty(404);
  if (!(await allowed(env, `push-send ${ipOf(request)}`))) return empty(429);
  const body = parsed(await upTo(request.body, PASS_LENGTH + 512));
  if (!body || typeof body.pass !== 'string' || !isHint(body.hint)) return empty(400);
  const now = Date.now();
  const pass = await openPass(keys.pass, body.pass, now);
  // Not this server's, or run out: as one whose subscription is gone, the friend's app lets it go.
  if (!pass) return empty(410);
  // And per browser pushed to, whoever asks and from wherever: by a hash, so that its address is nobody's key.
  const to = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(pass.endpoint)))].slice(0, 16).map((b) => b.toString(16).padStart(2, '0')).join('');
  if (!(await allowed(env, `push-to ${to}`))) return empty(429);
  const res = await fetch(pass.endpoint, {
    method: 'POST',
    headers: {
      authorization: await vapidHeader(keys, pass.endpoint, new URL(request.url).origin.replace(/^http:/, 'https:'), now),
      'content-encoding': 'aes128gcm',
      'content-type': 'application/octet-stream',
      // A phone off that long finds nothing on the server any more either (core/kept.ts).
      ttl: String(HISTORY_KEEP_MS / 1000),
      urgency: 'high',
      topic: pass.topic,
    },
    body: await encryptPush(pass, new TextEncoder().encode(body.hint)) as BodyInit,
    redirect: 'manual', // to the push service it is, and nowhere it may send us on to
    signal: AbortSignal.timeout(PUSH_WAIT_MS),
  });
  await res.body?.cancel();
  if (res.ok) return empty(204);
  console.log('push not taken', JSON.stringify({ status: res.status }));
  if (res.status === 404 || res.status === 410) return empty(410);
  return empty(res.status === 429 ? 429 : 502);
}

async function sync(request: Request, env: Env, keepAlive: (call: Promise<unknown>) => void): Promise<Response> {
  const ask = parsePushSync(await upTo(request.body, MAX_SYNC_BYTES));
  if (!ask) return empty(400);
  const now = Date.now();
  // Before any Room is asked. The browser's clock may be off: told ours, it asks again by it.
  if (Math.abs(now - ask.at) > PUSH_SYNC_SKEW_MS) return new Response(JSON.stringify({ now }), { status: 401, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
  if (!(await allowed(env, `push-sync ${ipOf(request)}`))) return empty(429);
  if (await usedUpToday(env, now, keepAlive)) return empty(503);
  const answer = await env.ROOM.get(env.ROOM.idFromName(ask.room)).pushSync(ask);
  return answer.status === 200 ? json(answer.synced) : empty(answer.status);
}
