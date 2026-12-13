import { env, exports } from 'cloudflare:workers';
import { runDurableObjectAlarm } from 'cloudflare:test';
import { describe, expect, it, vi } from 'vitest';
import { answerChallenge, exportPublicKey, fromBase64Url, generateIdentityKeyPair, toBase64Url } from '../src/core/identity';
import { CLOSE_AUTH_FAILED, OUT_OF_DATE, type ServerMessage } from '../src/core/protocol';
import { CHALLENGE_TIMEOUT_MS } from '../src/core/room';
import { authKeyOf, roomIdOf } from '../src/core/rooms';
import worker from '../src/worker/index';
import { upstream } from '../src/worker/posthog';
import { logRejected } from '../src/worker/telemetry';
import { VIDEO_SEARCH_PATH } from '../src/worker/ytsearch';
import { GIF_SEARCH_PATH } from '../src/worker/gifsearch';
import { authFrame, nameOf, openRoomSocket, wsPath, type Challenge } from './harness';

/** A room some test has already entered, so its verifier is set. Tests that need a fresh room make their own secret. */
const SECRET = 'gate-test-room';
const freshSecret = () => `fresh-${Math.random().toString(36).slice(2)}`;

function nextMessage(ws: WebSocket): Promise<ServerMessage> {
  return new Promise((resolve) => ws.addEventListener('message', (e) => resolve(JSON.parse(e.data as string)), { once: true }));
}
/** Every frame a socket receives, in order, and a way to wait for the first one of a type. */
function inbox(ws: WebSocket) {
  const frames: ServerMessage[] = [];
  let arrived = () => {};
  ws.addEventListener('message', (e) => { frames.push(JSON.parse(e.data as string)); arrived(); });
  async function until(t: ServerMessage['t']): Promise<ServerMessage> {
    for (;;) {
      const found = frames.find((m) => m.t === t);
      if (found) return found;
      await new Promise<void>((resolve) => { arrived = resolve; });
    }
  }
  return { frames, until };
}
function closed(ws: WebSocket): Promise<CloseEvent> {
  return new Promise((resolve) => ws.addEventListener('close', (e) => resolve(e as CloseEvent), { once: true }));
}

async function identity() {
  const keys = await generateIdentityKeyPair();
  const publicKeyRaw = await exportPublicKey(keys.publicKey);
  return { keys, publicKeyRaw, publicKey: toBase64Url(publicKeyRaw) };
}

/** Reads the challenge and answers it the way the client would, with the auth key for `secret`. */
async function authMessage(ws: WebSocket, id: Awaited<ReturnType<typeof identity>>, secret = SECRET, name = 'Dave') {
  const challenge = (await nextMessage(ws)) as Challenge;
  expect(challenge.t).toBe('challenge');
  return authFrame(challenge, id.keys, secret, name);
}

/** Enters the shared room once so later tests see a room with its verifier set. */
async function enterOnce(secret: string): Promise<void> {
  const ws = await openRoomSocket(secret);
  const auth = await authMessage(ws, await identity(), secret);
  const reply = nextMessage(ws);
  ws.send(JSON.stringify(auth));
  expect((await reply).t).toBe('welcome');
  ws.close();
}

describe('worker routing', () => {
  it.skipIf(!('UPGRADE_LIMIT' in env))('rate-limits upgrade attempts per IP', async () => {
    const ip = '203.0.113.9';
    const path = await wsPath(freshSecret());
    // This address's attempts are used up on the binding itself, which the Worker asks with the same key. Through the Worker
    // each one also opens a socket in a Room: the retired nightly Worker's limit of 120 (the tests ran in its environment
    // too) took up to 5 s that way on a busy runner, past the test's timeout, and the loop went on opening and closing
    // sockets under the tests after it (ticket 45).
    // The limiter's windows are aligned to the wall clock: one that rolls over between using up and the attempt starts
    // counting from zero, so the attempt gets in. That can only happen once a minute; the next round finds the new window.
    // The attempts go 40 at a time: in Miniflare each one is a round trip to the limiter's own Durable Object and a write
    // there, and that limit's 121 one after the other are the likely reason this took past 5 s again on a busy runner (ci.yml
    // run 38298003264, ticket 45's comments).
    let status = 0;
    for (let round = 0; round < 3 && status !== 429; round++) {
      for (let n = 0; n < 25 && (await Promise.all(Array.from({ length: 40 }, () => env.UPGRADE_LIMIT.limit({ key: ip })))).every((r) => r.success); n++);
      const res = await exports.default.fetch(new Request(`https://dave.test${path}`, { headers: { Upgrade: 'websocket', 'cf-connecting-ip': ip } }));
      status = res.status;
      res.webSocket?.accept();
      res.webSocket?.close();
    }
    expect(status).toBe(429);
  });
  it('serves 404 for unknown paths (assets are handled by the platform)', async () => {
    expect((await exports.default.fetch('https://dave.test/nope')).status).toBe(404);
  });
  it('serves 404 for /ws without a room id, and for a malformed one', async () => {
    const headers = { Upgrade: 'websocket' };
    expect((await exports.default.fetch(new Request('https://dave.test/ws', { headers }))).status).toBe(404);
    expect((await exports.default.fetch(new Request('https://dave.test/ws/', { headers }))).status).toBe(404);
    expect((await exports.default.fetch(new Request('https://dave.test/ws/not-a-room-id', { headers }))).status).toBe(404);
  });
  it('refuses a room path without an upgrade', async () => {
    expect((await exports.default.fetch(`https://dave.test${await wsPath(SECRET)}`)).status).toBe(426);
  });
  it('an upgrade that throws is tried once more, then answered 500, each failure reported with the error and whether Cloudflare calls it retryable (ticket 55)', async () => {
    const thrown = Object.assign(new Error('Durable Object reset because its code was updated.'), { retryable: true });
    let asked = 0;
    const room = { idFromName: env.ROOM.idFromName.bind(env.ROOM), get: () => ({ fetch: () => { asked++; return Promise.reject(thrown); } }) };
    const sent: Array<Promise<unknown>> = [];
    const posted = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}'));
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const testEnv = { ...env, ROOM: room, UPGRADE_LIMIT: undefined, POSTHOG_KEY: 'phc_test', POSTHOG_HOST: 'https://eu.i.posthog.com', BUILD_TARGET: 'preview' } as unknown as Env;
      const ctx = { waitUntil: (p: Promise<unknown>) => sent.push(p), passThroughOnException: () => {} } as unknown as ExecutionContext;
      const res = await worker.fetch!(new Request(`https://dave.test${await wsPath(SECRET)}`, { headers: { Upgrade: 'websocket' } }) as Parameters<NonNullable<typeof worker.fetch>>[0], testEnv, ctx);
      expect(res.status).toBe(500);
      expect(asked, 'the Room was asked once more').toBe(2);
      await Promise.all(sent);
      expect(posted).toHaveBeenCalledTimes(2);
      for (const [i, call] of posted.mock.calls.entries()) {
        const [url, init] = call as [string, RequestInit];
        expect(url).toBe('https://eu.i.posthog.com/i/v0/e/');
        const body = JSON.parse(init.body as string);
        expect(body.event).toBe('server_upgrade_failed');
        expect(body.properties).toMatchObject({ name: 'Error', message: thrown.message, retryable: true, overloaded: false, build_target: 'preview', attempt: i + 1 });
      }
      expect(errors).toHaveBeenCalledWith('upgrade failed', expect.stringContaining('retryable":true'));
    } finally {
      posted.mockRestore();
      errors.mockRestore();
    }
  });
  it('an upgrade whose first ask of the Room throws and whose second succeeds is answered by the Room (ticket 55)', async () => {
    let asked = 0;
    const room = {
      idFromName: env.ROOM.idFromName.bind(env.ROOM),
      get: () => ({ fetch: () => (++asked === 1 ? Promise.reject(new Error('internal error; reference = test')) : Promise.resolve(new Response('from the Room', { status: 200 }))) }),
    };
    const posted = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}'));
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const testEnv = { ...env, ROOM: room, UPGRADE_LIMIT: undefined, POSTHOG_KEY: 'phc_test', POSTHOG_HOST: 'https://eu.i.posthog.com', BUILD_TARGET: 'preview' } as unknown as Env;
      const sent: Array<Promise<unknown>> = [];
      const ctx = { waitUntil: (p: Promise<unknown>) => sent.push(p), passThroughOnException: () => {} } as unknown as ExecutionContext;
      const res = await worker.fetch!(new Request(`https://dave.test${await wsPath(SECRET)}`, { headers: { Upgrade: 'websocket' } }) as Parameters<NonNullable<typeof worker.fetch>>[0], testEnv, ctx);
      expect(await res.text()).toBe('from the Room');
      expect(asked).toBe(2);
      await Promise.all(sent);
      expect(posted).toHaveBeenCalledTimes(1); // the first failure, reported as attempt 1
    } finally {
      posted.mockRestore();
      errors.mockRestore();
    }
  });
  it('a refused frame is logged always, and sent to PostHog only when its sender opted in (ticket 32)', async () => {
    const posted = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}'));
    const warned = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const testEnv = { ...env, POSTHOG_KEY: 'phc_test', POSTHOG_HOST: 'https://eu.i.posthog.com', BUILD_TARGET: 'preview' } as unknown as Env;
      const sent: Array<Promise<unknown>> = [];
      const ctx = { waitUntil: (p: Promise<unknown>) => sent.push(p) } as unknown as DurableObjectState;
      logRejected(testEnv, ctx, { from: 'k', reason: OUT_OF_DATE, ref: 'text', length: 62, telemetry: false });
      expect(warned).toHaveBeenCalledWith('frame rejected', expect.stringContaining(OUT_OF_DATE));
      expect(posted, 'nothing sent for a sender who did not opt in').not.toHaveBeenCalled();
      logRejected(testEnv, ctx, { from: 'k', reason: OUT_OF_DATE, ref: 'text', length: 62, telemetry: true });
      await Promise.all(sent);
      expect(posted).toHaveBeenCalledTimes(1);
      const body = JSON.parse((posted.mock.calls[0] as [string, RequestInit])[1].body as string);
      expect(body).toMatchObject({ event: 'server_frame_rejected', distinct_id: 'k', properties: { ref: 'text', reason: OUT_OF_DATE, length: 62, build_target: 'preview' } });
    } finally {
      posted.mockRestore();
      warned.mockRestore();
    }
  });
  it('passes /diag/ on to PostHog: events to its ingest host, scripts and remote config to its assets host', () => {
    const host = 'https://eu.i.posthog.com';
    const to = (path: string) => upstream(new URL(`https://dave.test${path}`), host);
    expect(to('/diag/i/v0/e/')).toBe('https://eu.i.posthog.com/i/v0/e/');
    expect(to('/diag/s/?compression=gzip-js&ver=1.435.6')).toBe('https://eu.i.posthog.com/s/?compression=gzip-js&ver=1.435.6');
    expect(to('/diag/static/1.435.6/recorder.js')).toBe('https://eu-assets.i.posthog.com/static/1.435.6/recorder.js');
    expect(to('/diag/array/phc_key/config.js')).toBe('https://eu-assets.i.posthog.com/array/phc_key/config.js');
    expect(to('/diagnose')).toBeNull();
    expect(to('/nope')).toBeNull();
  });
  it('regression: the remote config it passes on keeps the SDK\'s events off `/i/v0/e/`, which EasyPrivacy blocks on every site', async () => {
    // A friend on GrapheneOS's Vanadium (EasyPrivacy built in) sent his first events and none after (November 2026):
    // the project's remote config moves the SDK's events to `/i/v0/e/` once it has loaded. Both forms the SDK asks for,
    // the script and the JSON, as PostHog serves them.
    const config = { analytics: { endpoint: '/i/v0/e/' }, sessionRecording: { endpoint: '/s/' } };
    const script = `(function() {\n  window._POSTHOG_REMOTE_CONFIG = window._POSTHOG_REMOTE_CONFIG || {};\n  window._POSTHOG_REMOTE_CONFIG['phc_key'] = {\n    config: ${JSON.stringify(config)},\n    siteApps: []\n  }\n})();`;
    const asked = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input instanceof Request ? input.url : input);
      return url.endsWith('.js')
        ? new Response(script, { headers: { 'content-type': 'application/javascript', 'cache-control': 'public, max-age=300' } })
        : new Response(JSON.stringify(config), { headers: { 'content-type': 'application/json' } });
    });
    try {
      const testEnv = { ...env, POSTHOG_HOST: 'https://eu.i.posthog.com' } as unknown as Env;
      const ctx = { waitUntil: () => {}, passThroughOnException: () => {} } as unknown as ExecutionContext;
      const get = (path: string) => worker.fetch!(new Request(`https://dave.test${path}`) as Parameters<NonNullable<typeof worker.fetch>>[0], testEnv, ctx);
      const js = await get('/diag/array/phc_key/config.js');
      expect(js.status).toBe(200);
      expect(js.headers.get('cache-control'), 'PostHog\'s caching kept').toBe('public, max-age=300');
      const text = await js.text();
      expect(text).not.toContain('/i/v0/e/');
      expect(text).toContain('"analytics":{"endpoint":"/e/"}');
      expect(text, 'the rest as it was').toContain('"sessionRecording":{"endpoint":"/s/"}');
      const json = await (await get('/diag/array/phc_key/config')).json();
      expect(json).toEqual({ analytics: { endpoint: '/e/' }, sessionRecording: { endpoint: '/s/' } });
    } finally {
      asked.mockRestore();
    }
  });
});

describe('/yt-search', () => {
  const ask = (q: string | null) => {
    const ctx = { waitUntil: () => {}, passThroughOnException: () => {} } as unknown as ExecutionContext;
    const init = { method: 'POST', headers: { 'accept-language': 'de-DE' }, ...(q === null ? {} : { body: q }) };
    return worker.fetch!(new Request(`https://dave.test${VIDEO_SEARCH_PATH}`, init) as Parameters<NonNullable<typeof worker.fetch>>[0], { ...env, UPGRADE_LIMIT: undefined } as unknown as Env, ctx);
  };
  const page = '<script>var ytInitialData = {"contents":[{"videoRenderer":{"videoId":"dQw4w9WgXcQ"}}]};</script>';
  it('answers the first video of YouTube\'s results for the search, asked for videos alone in the asker\'s language', async () => {
    const asked = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(page));
    try {
      const res = await ask(' rick \n roll ');
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ id: 'dQw4w9WgXcQ' });
      const [url, init] = asked.mock.calls[0] as [URL, RequestInit];
      expect(String(url)).toBe('https://www.youtube.com/results?search_query=rick+roll&sp=EgIQAQ%3D%3D');
      expect(new Headers(init.headers).get('accept-language')).toBe('de-DE');
    } finally {
      asked.mockRestore();
    }
  });
  it('answers 200 with an error for no search, no result, and YouTube out of reach, and asks YouTube nothing for no search', async () => {
    const logs = vi.spyOn(console, 'log').mockImplementation(() => {});
    const asked = vi.spyOn(globalThis, 'fetch');
    try {
      for (const q of [null, '', '   ']) expect(await (await ask(q)).json(), String(q)).toEqual({ error: 'no search' });
      const long = 'x'.repeat(401);
      expect(await (await ask(long)).json(), 'a body longer than any search').toEqual({ error: 'no search' });
      expect(asked).not.toHaveBeenCalled();
      for (const [answer, error] of [
        [() => Promise.resolve(new Response('<script>var ytInitialData = {"icon":{"iconType":"EMPTY_SEARCH"}};</script>')), 'none'],
        [() => Promise.resolve(new Response('<html>Sign in to confirm you’re not a bot</html>')), 'unavailable'],
        [() => Promise.resolve(new Response('busy', { status: 429 })), 'unavailable'],
        [() => Promise.reject(new Error('timed out')), 'unavailable'],
      ] as const) {
        asked.mockImplementationOnce(answer);
        const res = await ask('rick roll');
        expect(res.status).toBe(200);
        expect(await res.json()).toEqual({ error });
      }
    } finally {
      asked.mockRestore();
      logs.mockRestore();
    }
  });
});

describe('/gif-search', () => {
  const ask = (q: string | null) => {
    const ctx = { waitUntil: () => {}, passThroughOnException: () => {} } as unknown as ExecutionContext;
    const init = { method: 'POST', headers: { 'accept-language': 'de-DE' }, ...(q === null ? {} : { body: q }) };
    return worker.fetch!(new Request(`https://dave.test${GIF_SEARCH_PATH}`, init) as Parameters<NonNullable<typeof worker.fetch>>[0], { ...env, UPGRADE_LIMIT: undefined } as unknown as Env, ctx);
  };
  const GIF = 'https://media.tenor.com/x8v1oNUOmg4AAAAx/rickroll-roll.webp';
  const page = (results: unknown[]) => `<script id="store-cache" type="text/x-cache">${JSON.stringify({ universal: { search: { 'rick roll-low-all': { results } } } })}</script>`;
  it('answers the first GIF of Tenor\'s results for the search, asked in the asker\'s language', async () => {
    const asked = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(page([{ flags: [], media_formats: { webp: { url: GIF, size: 346_970 } } }])));
    try {
      const res = await ask(' rick \n roll ');
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ url: GIF });
      const [url, init] = asked.mock.calls[0] as [string, RequestInit];
      expect(url).toBe('https://tenor.com/search/rick-roll-gifs');
      expect(new Headers(init.headers).get('accept-language')).toBe('de-DE');
    } finally {
      asked.mockRestore();
    }
  });
  it('answers 200 with an error for no search, no result, and Tenor out of reach, and asks Tenor nothing for no search', async () => {
    const logs = vi.spyOn(console, 'log').mockImplementation(() => {});
    const asked = vi.spyOn(globalThis, 'fetch');
    try {
      for (const q of [null, '', '   ', 'x'.repeat(401)]) expect(await (await ask(q)).json(), String(q)).toEqual({ error: 'no search' });
      expect(await (await ask('/ ??')).json(), 'nothing but marks Tenor reads as its own').toEqual({ error: 'none' });
      expect(asked).not.toHaveBeenCalled();
      for (const [answer, error] of [
        [() => Promise.resolve(new Response(page([]))), 'none'],
        [() => Promise.resolve(new Response(page([]), { status: 404 })), 'none'],
        [() => Promise.resolve(new Response('Not Found', { status: 404 })), 'unavailable'],
        [() => Promise.resolve(new Response('<html>unusual traffic</html>')), 'unavailable'],
        [() => Promise.resolve(new Response('busy', { status: 429 })), 'unavailable'],
        [() => Promise.reject(new Error('timed out')), 'unavailable'],
      ] as const) {
        asked.mockImplementationOnce(answer);
        const res = await ask('rick roll');
        expect(res.status).toBe(200);
        expect(await res.json()).toEqual({ error });
      }
    } finally {
      asked.mockRestore();
      logs.mockRestore();
    }
  });
});

describe('gate', () => {
  it('a room nobody has entered says so, takes its verifier from the first correct answer, and is a normal room after that', async () => {
    const secret = freshSecret();
    const a = await openRoomSocket(secret);
    const first = (await nextMessage(a)) as Challenge;
    expect(first).toMatchObject({ t: 'challenge', fresh: true });
    const id = await identity();
    const reply = nextMessage(a);
    a.send(JSON.stringify(await authFrame(first, id.keys, secret, 'Dave')));
    expect((await reply).t).toBe('welcome');
    // From now on the challenge is not fresh and an answer without the key works.
    const b = await openRoomSocket(secret);
    const second = (await nextMessage(b)) as Challenge;
    expect(second.fresh).toBeUndefined();
    const replyB = nextMessage(b);
    b.send(JSON.stringify(await authFrame(second, (await identity()).keys, secret, 'Eve')));
    expect((await replyB).t).toBe('welcome');
    a.close(); b.close();
  });

  it('a fresh room refuses an answer that brings no auth key', async () => {
    const ws = await openRoomSocket(freshSecret());
    const challenge = (await nextMessage(ws)) as Challenge;
    const id = await identity();
    const { authKey: _dropped, ...withoutKey } = await authFrame(challenge, id.keys, SECRET, 'Dave');
    const reply = nextMessage(ws);
    ws.send(JSON.stringify(withoutKey));
    expect(await reply).toEqual({ t: 'error', reason: 'unknown room' });
    ws.close();
  });

  it('once set, the verifier cannot be replaced by a later answer carrying another key', async () => {
    const secret = freshSecret();
    await enterOnce(secret);
    const ws = await openRoomSocket(secret);
    const challenge = (await nextMessage(ws)) as Challenge;
    const id = await identity();
    // An impostor who knows the room id but not the secret: a self-made key, offered as if the room were fresh.
    const fake = await authKeyOf('not the secret');
    const auth = await authFrame({ ...challenge, fresh: true }, id.keys, 'not the secret', 'Mallory');
    expect(auth.authKey).toBe(fake);
    const reply = nextMessage(ws);
    ws.send(JSON.stringify(auth));
    expect(await reply).toEqual({ t: 'error', reason: 'authentication failed' });
    ws.close();
  });

  it('challenges on connect and welcomes a correct answer with the identity', async () => {
    await enterOnce(SECRET);
    const ws = await openRoomSocket(SECRET);
    const id = await identity();
    const auth = await authMessage(ws, id);
    const reply = nextMessage(ws);
    ws.send(JSON.stringify(auth));
    const welcome = await reply;
    expect(welcome.t).toBe('welcome');
    const you = (welcome as { you: { publicKey: string; fingerprint: string; profile: string } }).you;
    expect(you.publicKey).toBe(id.publicKey);
    expect(nameOf(you.profile)).toBe('Dave');
    expect(you.fingerprint).toMatch(/^[a-z2-9]{6}$/);
    ws.close();
  });

  it('gives a call event one timestamp and sends it only between participants, including its writer', async () => {
    const secret = freshSecret();
    async function enter(join: boolean) {
      const id = await identity();
      const ws = await openRoomSocket(secret);
      const auth = await authMessage(ws, id, secret);
      const box = inbox(ws);
      ws.send(JSON.stringify(auth));
      await box.until('welcome');
      if (join) {
        ws.send(JSON.stringify({ t: 'join', muted: true }));
        await box.until('call');
      }
      return { ws, box, id };
    }
    const a = await enter(true), b = await enter(true), visitor = await enter(false);
    try {
      const event = { t: 'event', sealed: 'c2VhbGVk' };
      a.ws.send(JSON.stringify(event));
      const first = await a.box.until('event');
      expect(first).toEqual({ ...event, from: a.id.publicKey, at: expect.any(Number) });
      expect(await b.box.until('event')).toEqual(first);
      visitor.ws.send(JSON.stringify(event));
      expect(await visitor.box.until('error')).toMatchObject({ ref: 'event', reason: 'not in the call' });
      expect(visitor.box.frames.some((m) => m.t === 'event')).toBe(false);
    } finally {
      for (const { ws } of [a, b, visitor]) ws.close();
    }
  });

  it('counts every bad frame before authentication as a strike and closes on the third', async () => {
    const ws = await openRoomSocket(SECRET);
    await nextMessage(ws); // challenge
    let reply = nextMessage(ws);
    ws.send(JSON.stringify({ t: 'sealed', sealed: 'c2VhbGVk', id: 'hi' }));
    expect(await reply).toEqual({ t: 'error', reason: 'unauthenticated' });
    reply = nextMessage(ws);
    ws.send('garbage');
    expect(await reply).toEqual({ t: 'error', reason: 'unrecognised message' });
    const done = closed(ws);
    // base64url of length 1 mod 4 used to throw inside decoding and bypass the counter
    ws.send(JSON.stringify({ t: 'auth', publicKey: 'aaaaa', profile: 'cHJvZmlsZQ', hmac: 'aa', signature: 'aa' }));
    expect((await done).code).toBe(CLOSE_AUTH_FAILED);
  });

  it('closes sockets that never answer the challenge when the sweep alarm fires', async () => {
    const ws = await openRoomSocket(SECRET);
    await nextMessage(ws); // challenge
    const done = closed(ws);
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(Date.now() + CHALLENGE_TIMEOUT_MS + 1);
      const stub = env.ROOM.get(env.ROOM.idFromName(await roomIdOf(SECRET)));
      expect(await runDurableObjectAlarm(stub)).toBe(true);
    } finally {
      vi.useRealTimers();
    }
    expect((await done).code).toBe(CLOSE_AUTH_FAILED);
  });

  it('rejects an answer for the wrong secret and closes after three failures', async () => {
    await enterOnce(SECRET);
    const ws = await openRoomSocket(SECRET);
    const id = await identity();
    const auth = await authMessage(ws, id, 'wrong-secret');
    for (let i = 0; i < 2; i++) {
      const reply = nextMessage(ws);
      ws.send(JSON.stringify(auth));
      expect(await reply).toEqual({ t: 'error', reason: 'authentication failed' });
    }
    const done = closed(ws);
    ws.send(JSON.stringify(auth));
    const ev = await done;
    expect(ev.code).toBe(CLOSE_AUTH_FAILED);
  });

  it('rejects a replayed transcript on a new socket', async () => {
    await enterOnce(SECRET);
    const a = await openRoomSocket(SECRET);
    const id = await identity();
    const auth = await authMessage(a, id);
    a.close();
    const b = await openRoomSocket(SECRET);
    await nextMessage(b); // fresh challenge, different nonce
    const reply = nextMessage(b);
    b.send(JSON.stringify(auth));
    expect(await reply).toEqual({ t: 'error', reason: 'authentication failed' });
    b.close();
  });

  it('rejects a signature from a different key', async () => {
    await enterOnce(SECRET);
    const ws = await openRoomSocket(SECRET);
    const id = await identity();
    const impostor = await identity();
    const challenge = await nextMessage(ws);
    const nonce = fromBase64Url((challenge as { nonce: string }).nonce)!;
    const authKey = await authKeyOf(SECRET);
    const { hmac } = await answerChallenge({ authKey, nonce, publicKeyRaw: id.publicKeyRaw, privateKey: id.keys.privateKey });
    const { signature } = await answerChallenge({ authKey, nonce, publicKeyRaw: id.publicKeyRaw, privateKey: impostor.keys.privateKey });
    const reply = nextMessage(ws);
    ws.send(JSON.stringify({ t: 'auth', publicKey: id.publicKey, profile: 'cHJvZmlsZQ', hmac: toBase64Url(hmac), signature: toBase64Url(signature) }));
    expect(await reply).toEqual({ t: 'error', reason: 'authentication failed' });
    ws.close();
  });

  it('after authentication a second auth is refused', async () => {
    const ws = await openRoomSocket(SECRET);
    const id = await identity();
    const auth = await authMessage(ws, id);
    const box = inbox(ws);
    ws.send(JSON.stringify(auth));
    await box.until('welcome');
    // Presence snapshots come and go meanwhile (this one's join, and leaves of earlier tests' friends in the shared room).
    ws.send(JSON.stringify(auth));
    expect(await box.until('error')).toEqual({ t: 'error', reason: 'already authenticated', ref: 'auth' });
    expect(box.frames.filter((m) => m.t !== 'presence').map((m) => m.t)).toEqual(['welcome', 'error']);
    ws.close();
  });

  it('a socket that leaves without ever authenticating sends no presence to the people in the room', async () => {
    const secret = freshSecret();
    const a = await openRoomSocket(secret);
    const box = inbox(a);
    const auth = await authFrame((await box.until('challenge')) as Challenge, (await identity()).keys, secret, 'Dave');
    a.send(JSON.stringify(auth));
    await box.until('presence');
    // Strangers at the gate: each gets its challenge and goes. Presence did not change, so Dave hears nothing of it.
    // Several, so a close the Room handles late still shows before the sentinel below.
    for (let i = 0; i < 5; i++) {
      const s = await openRoomSocket(secret);
      await nextMessage(s); // challenge
      const done = closed(s);
      s.close();
      await done;
    }
    // A reply Dave is sure to get, after anything the closes made the Room send him.
    a.send(JSON.stringify(auth));
    await box.until('error');
    expect(box.frames.map((m) => m.t)).toEqual(['challenge', 'welcome', 'presence', 'error']);
    a.close();
  });
});
