import type { Page, Request } from '@playwright/test';
import { gunzipSync } from 'node:zlib';
import { target } from './browsers';
import { expect, needHooks, test, openMenu, pickTheme, themeNames, type Crowd } from './fixtures';
import { roomIdOf } from '../src/core/rooms';

// PostHog is opt-in (ticket 32): a browser that has not said yes sends nothing there and keeps nothing of it.

const posthogStorage = (page: Page) => page.evaluate(() => [...Object.keys(localStorage), ...Object.keys(sessionStorage), ...document.cookie.split(';').map((c) => c.split('=')[0]!.trim())]
  .filter((k) => k.startsWith('ph_') || k.startsWith('__ph_')));

/**
 * Answers the notice once its bubble has popped in. It scales up from its corner after a delay, and Playwright found a
 * button stable while the bubble still waited at its first frame; the click then missed it, the
 * notice stayed open and the yes was never given (ticket 50: Firefox, 2026-10-12 and twice on 2026-10-15).
 */
async function answer(page: Page, button: 'Sure!' | 'Maybe later'): Promise<void> {
  const notice = page.getByRole('region', { name: 'Help find bugs' });
  await notice.evaluate((el) => Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished.catch(() => {}))).then(() => {}));
  await notice.getByRole('button', { name: button }).click();
}

test('a fresh browser is asked once, again only from the sidebar, and sends nothing to PostHog before a yes or after a no', async ({ crowd }) => {
  const alice = await crowd.open('Alice', { telemetry: null, plainUserAgent: true });
  const notice = alice.page.getByRole('region', { name: 'Help find bugs' });
  await expect(notice).toContainText('Want to help me find bugs?');
  await alice.say('hello'); // the room works with the question open
  await alice.join();
  expect(alice.posthog, 'no request to PostHog before an answer').toEqual([]);
  expect(await posthogStorage(alice.page)).toEqual([]);

  await answer(alice.page, 'Maybe later');
  await expect(notice).not.toBeVisible();
  await alice.page.reload();
  await alice.connected();
  await expect(notice).not.toBeVisible(); // asked once on its own
  await openMenu(alice.page);
  await alice.page.getByRole('button', { name: 'Help find bugs', exact: true }).click(); // and again from the sidebar
  await expect(notice).toContainText('Nothing is sent unless you say yes');
  await openMenu(alice.page);
  await alice.page.getByRole('button', { name: 'Help find bugs', exact: true }).click(); // a second click puts it away
  await expect(notice).not.toBeVisible();
  await alice.say('after the no');
  expect(alice.posthog, 'no request to PostHog after a no').toEqual([]);
  expect(alice.wire.frames('up', 'auth').every((a) => !('telemetry' in a)), 'the server was never told to report on her').toBe(true);
});

test('a yes starts PostHog and tells the server; stopping forgets it again', async ({ crowd }) => {
  const alice = await crowd.open('Alice', { telemetry: null, plainUserAgent: true });
  await answer(alice.page, 'Sure!');
  await expect.poll(() => alice.posthog.length, { message: 'PostHog started after the yes' }).toBeGreaterThan(0);
  await expect.poll(() => alice.posthog.some((u) => /\/e\/(\?|$)/.test(u)), { message: 'and sends events: opted in, not only loaded' }).toBe(true);
  // All of it through our own origin: tracker blockers drop requests to posthog.com, even from a friend who said yes.
  expect(alice.posthog.filter((u) => new URL(u).origin !== new URL(alice.page.url()).origin), 'nothing straight to PostHog').toEqual([]);
  // The build goes on every event as a super property, which the SDK keeps with its own state (its event bodies are compressed).
  const superProperties = () => alice.page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('ph_'))
    .map((k) => { try { return JSON.parse(localStorage.getItem(k)!) as Record<string, unknown>; } catch { return null; } })
    .find((v) => v && 'build_target' in v) ?? null);
  await expect.poll(superProperties, { message: 'the build is registered with the SDK' })
    .toMatchObject({ build_commit: expect.stringMatching(/^[0-9a-f]{40}$/), build_target: expect.stringMatching(/^(live|preview|e2e|local)$/) });
  await expect.poll(() => alice.wire.frames('up', 'telemetry')).toEqual([{ t: 'telemetry', on: true }]);
  await alice.page.reload();
  await alice.connected();
  await expect.poll(() => alice.wire.frames('up', 'auth').at(-1)?.['telemetry']).toBe(true);

  // The sidebar asks again, with what is sent in view, rather than switching it off unread
  await openMenu(alice.page);
  await alice.page.getByRole('button', { name: 'Stop helping find bugs' }).click();
  const notice = alice.page.getByRole('region', { name: 'Help find bugs' });
  await expect(notice).toContainText('You are helping right now');
  await answer(alice.page, 'Maybe later');
  await expect(notice).not.toBeVisible();
  await openMenu(alice.page);
  await expect(alice.page.getByRole('button', { name: 'Help find bugs', exact: true })).toBeVisible();
  await expect.poll(() => alice.wire.frames('up', 'telemetry').at(-1)).toEqual({ t: 'telemetry', on: false });
  await expect.poll(() => posthogStorage(alice.page)).toEqual([]);
  // A yes again on the same page: the SDK is still loaded, and its reset on the no dropped the build, which comes back
  await openMenu(alice.page);
  await alice.page.getByRole('button', { name: 'Help find bugs', exact: true }).click();
  await answer(alice.page, 'Sure!');
  await expect.poll(superProperties, { message: 'the build is registered again after a no and a yes' })
    .toMatchObject({ build_commit: expect.stringMatching(/^[0-9a-f]{40}$/), build_target: expect.stringMatching(/^(live|preview|e2e|local)$/) });
  await openMenu(alice.page);
  await alice.page.getByRole('button', { name: 'Stop helping find bugs' }).click();
  await answer(alice.page, 'Maybe later');
  await expect.poll(() => posthogStorage(alice.page)).toEqual([]);
  await alice.page.reload();
  await alice.connected();
  const before = alice.posthog.length;
  await alice.say('after stopping');
  await alice.page.waitForTimeout(1000);
  expect(alice.posthog.length, 'nothing more after stopping').toBe(before);
});

test('with the yes, every event says which theme is on screen, from the load and after each pick', async ({ crowd }) => {
  const alice = await crowd.open('Alice', { plainUserAgent: true });
  // A super property, kept by the SDK with its state like the build (the event bodies are compressed).
  const theme = () => alice.page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('ph_'))
    .map((k) => { try { return JSON.parse(localStorage.getItem(k)!) as Record<string, unknown>; } catch { return null; } })
    .find((v) => v && 'build_target' in v)?.['theme'] ?? null);
  await expect.poll(theme, { message: 'the default look, before any pick' }).toBe('default');
  const looks = (await themeNames(alice.page)).filter(Boolean);
  const picked = looks[0]!;
  await pickTheme(alice.page, picked);
  await expect.poll(theme, { message: 'the picked theme from the pick on' }).toBe(picked);
  // Another theme in this browser's store before a reload (the SDK's own state still says the first): the page registers
  // the stored one as it loads.
  const other = looks[1]!;
  await alice.page.evaluate(async (t) => {
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); // the theme's fonts requested, then in:
    await document.fonts.ready; // a reload must not cut off a font download (themes.spec.ts)
    // The room's own look, which the pick above stored: every room's, as the one on screen is the only one here
    const rooms = JSON.parse(localStorage.getItem('dave.roomThemes') ?? '{}') as Record<string, string>;
    localStorage.setItem('dave.roomThemes', JSON.stringify(Object.fromEntries(Object.keys(rooms).map((k) => [k, t]))));
  }, other);
  await alice.page.reload();
  await alice.connected();
  await expect.poll(theme, { message: 'after a reload, the stored pick' }).toBe(other);
});

type Sent = { event: string; timestamp?: string; properties?: Record<string, unknown> };
/**
 * The events a request to PostHog's capture endpoint (`/e/`, `/i/v0/e/`) carries; none for any other request. With
 * `endpoint`, those of another: the recordings' (`/s/`).
 */
function eventsOf(r: Request, endpoint = /\/e\/$/): Sent[] {
  const url = new URL(r.url());
  const body = r.postDataBuffer();
  if (!endpoint.test(url.pathname) || !body) return [];
  // Gzipped or not, as the SDK pleases: told apart by gzip's magic bytes.
  // A beacon is a form: `data=` and the batch in base64.
  const text = (body[0] === 0x1f && body[1] === 0x8b ? gunzipSync(body) : body).toString();
  const json = JSON.parse(text.startsWith('data=') ? Buffer.from(decodeURIComponent(text.slice(5)), 'base64').toString() : text) as unknown;
  return (Array.isArray(json) ? json : (json as { batch?: unknown[] }).batch ?? [json]) as Sent[];
}

test('the app\'s own events wait to go to PostHog together, with the time each happened, and go when the page is left', async ({ crowd }) => {
  const alice = await crowd.open('Alice', { plainUserAgent: true });
  const requests: Sent[][] = [];
  // On the context's route, as the fixtures' stand-in for PostHog: a request event may miss one the service worker sends.
  await alice.page.context().route(/\/diag\//, (route) => { const events = eventsOf(route.request()); if (events.length) requests.push(events); return route.fallback(); });
  const said = Date.now();
  await alice.say('one');
  await alice.say('two');
  // Past the 3 s in which the SDK would have sent them by itself: held, as they are for up to 30 s (core/outbox.ts).
  await alice.page.waitForTimeout(5000);
  const named = (name: string) => requests.filter((r) => r.some((e) => e.event === name));
  expect(named('message_sent'), 'held').toEqual([]);
  // The page going away. A real one (a reload) sends by beacon, which Playwright does not see from a page that is leaving.
  const left = Date.now();
  await alice.page.evaluate(() => { dispatchEvent(new PageTransitionEvent('pagehide', { persisted: false })); });
  await expect.poll(() => named('message_sent').length, { message: 'sent as the page went' }).toBeGreaterThan(0);
  const [request, ...more] = named('message_sent');
  expect(more, 'in one request').toEqual([]);
  const texts = request!.filter((e) => e.event === 'message_sent');
  expect(texts, 'both texts').toHaveLength(2);
  for (const e of texts) {
    const at = Date.parse(e.timestamp ?? '');
    expect(at, 'the time it happened, not the time it went').toBeGreaterThanOrEqual(said - 1000);
    expect(at, 'the time it happened, not the time it went').toBeLessThan(left - 4000);
    expect(e.properties, 'the time carried to the SDK is taken off again').not.toHaveProperty('held_at');
  }
});

test('a lost socket tells whether it had opened, and how long a try that never got in took', async ({ crowd }) => {
  const alice = await crowd.open('Alice', { plainUserAgent: true });
  const sent: Sent[] = [];
  await alice.page.context().route(/\/diag\//, (route) => { sent.push(...eventsOf(route.request())); return route.fallback(); });
  const closed = () => sent.filter((e) => e.event === 'server_socket_closed').map((e) => e.properties!);
  // The socket she had is cut, and the next tries are refused as they are made.
  await alice.wire.cut();
  await expect.poll(() => alice.wire.refused).toBeGreaterThan(1);
  await alice.page.evaluate(() => { dispatchEvent(new PageTransitionEvent('pagehide', { persisted: false })); });
  await expect.poll(() => closed().length, { message: 'told as the page went' }).toBeGreaterThan(1);
  const [had, ...tries] = closed();
  expect(had, 'the one let in').toMatchObject({ opened: true, tried_ms: null });
  expect(had!['age_ms']).toEqual(expect.any(Number));
  for (const t of tries) {
    expect(t, 'a try that never got in').toMatchObject({ opened: false, age_ms: null, tried_ms: expect.any(Number) });
    expect(t['tried_ms'], 'refused at once').toBeLessThan(5000);
  }
});

test('a page shown again after a time hidden tells what it lost and how soon it came back', async ({ crowd, browserName }) => {
  // What a phone does to a page whose screen went dark cannot be told from here: an emulator has no radio to lose. The
  // friends' phones tell it (client/away.ts). Playwright's pages are never really hidden, and Chromium freezes only a
  // hidden one, so the page is made to look hidden as in the soak run, told it is frozen as Chrome tells it, and stopped
  // by the debugger meanwhile (Chromium): nothing in it runs, and the server's goodbye waits, as in a freeze.
  const alice = await crowd.open('Alice', { plainUserAgent: true });
  const bob = await crowd.open('Bob');
  await needHooks(alice);
  await alice.join();
  await bob.join();
  await alice.connectedTo('Bob');
  // Our room of two, made once Bob's key is seen: let in too before the page goes.
  const letIn = () => new Set(alice.wire.log.filter((l) => l.dir === 'down' && l.frame.startsWith('{"t":"welcome"')).map((l) => l.url)).size;
  await expect.poll(letIn, { message: 'the room and our room of two let in' }).toBe(2);
  const sent: Sent[] = [];
  await alice.context.route(/\/diag\//, (route) => { sent.push(...eventsOf(route.request())); return route.fallback(); });
  await alice.page.evaluate(() => Object.assign(window, { __daveAwayMinMs: 2_000, __daveSettleMs: 8_000 }));
  const hide = (hidden: boolean, freeze = false) => alice.page.evaluate(([hidden, freeze]) => {
    Object.defineProperty(document, 'visibilityState', { value: hidden ? 'hidden' : 'visible', configurable: true });
    Object.defineProperty(document, 'hidden', { value: hidden, configurable: true });
    document.dispatchEvent(new Event('visibilitychange', { bubbles: true }));
    if (freeze) document.dispatchEvent(new Event('freeze'));
  }, [hidden, freeze] as const);

  await hide(true, true);
  const cdp = browserName === 'chromium' ? await alice.context.newCDPSession(alice.page) : null;
  await cdp?.send('Debugger.enable');
  await cdp?.send('Debugger.pause');
  // The page's end of a socket is closed in the page: the cut ends once the page runs again.
  const cut = alice.wire.cut();
  await new Promise((r) => setTimeout(r, 3_000));
  alice.wire.restore();
  await cdp?.send('Debugger.resume');
  await cdp?.send('Debugger.disable');
  await alice.page.evaluate(() => { document.dispatchEvent(new Event('resume')); });
  await cut;
  await hide(false);
  await alice.connected();
  await alice.page.waitForTimeout(3_000);
  expect(sent.filter((e) => e.event === 'page_back'), 'not told while the minute after (here 8 s) goes on').toEqual([]);

  // Hidden again within it: told at once, and sent with what the page hands PostHog as it is hidden, not 30 s later.
  await hide(true);
  await expect.poll(() => sent.filter((e) => e.event === 'page_back').length, { timeout: 10_000, message: 'one page_back, sent as the page was hidden' }).toBe(1);
  const p = sent.find((e) => e.event === 'page_back')!.properties!;
  expect(p['hidden_ms'], 'the time hidden').toBeGreaterThanOrEqual(3_000);
  expect(p, 'what the page held as it went, and as it was shown').toMatchObject({
    rooms: 2, rooms_in: 2, in_call: true, peers: 1, peers_up: 1, in_call_at_show: true, freezes: 1, standalone: false,
  });
  expect(p['frozen_ms'], 'the time frozen').toBeGreaterThanOrEqual(3_000);
  expect(Number(p['sockets_lost']) + Number(p['sockets_lost_after']), 'the sockets the server took, of the room and of our room of two: let in, and lost').toBe(2);
  expect(p['rooms_down_most'], 'both rooms seen down').toBe(2);
  expect(p['rooms_back_ms'], 'and back').toEqual(expect.any(Number));
  expect(p['peers_back_ms'], 'the call up all along').toBe(0);
  expect(p['watched_ms'], 'told as the page went again').toBeLessThan(8_000);
});

test('a page the browser discarded while hidden is told by the page after it, when it reloaded at once for an update', { tag: '@local' }, async ({ crowd }) => {
  // A page loaded again after the browser discarded it, that found a new version as it opened and reloaded onto it before
  // it told anything (ticket 36): its next page tells it. Chromium cannot be made to discard a page here (`wasDiscarded`):
  // the load is given what a discarded one keeps in the tab's sessionStorage. The deploy is staged at the preview server
  // (vite.config.ts, `e2eServer`) as in update.spec.ts, so this runs against a local build only.
  const alice = await crowd.open('Alice', { plainUserAgent: true });
  await expect.poll(() => alice.page.evaluate(() => navigator.serviceWorker.controller !== null), { message: 'a service worker serves the page' }).toBe(true);
  const sent: Sent[] = [];
  await alice.context.route(/\/diag\//, (route) => { sent.push(...eventsOf(route.request())); return route.fallback(); });
  // Before the app reads it, on the next load only: the page going away writes the key itself as it is hidden.
  await alice.context.addInitScript(() => {
    if (sessionStorage.getItem('e2e-discarded')) return;
    sessionStorage.setItem('e2e-discarded', '1');
    sessionStorage.setItem('dave.away', JSON.stringify({ at: Date.now() - 600_000, inCall: true }));
    Object.defineProperty(Document.prototype, 'wasDiscarded', { get: () => true, configurable: true });
  });
  await alice.context.addCookies([{ name: 'e2e-deploy', value: 'next', url: new URL(alice.page.url()).origin }]);
  let loads = 0;
  alice.page.on('load', () => loads++);
  await alice.page.reload();
  await expect.poll(() => loads, { message: 'the discarded page, then the one it reloaded onto for the update', timeout: 30_000 }).toBe(2);
  await alice.connected();
  await alice.page.evaluate(() => { dispatchEvent(new PageTransitionEvent('pagehide', { persisted: false })); });
  await expect.poll(() => sent.filter((e) => e.event === 'page_discarded').map((e) => e.properties), { message: 'told once' })
    .toEqual([expect.objectContaining({ in_call: true, standalone: false })]);
  const told = sent.find((e) => e.event === 'page_discarded')!.properties!;
  expect(told['hidden_ms'], 'the time hidden, from when the time hidden began').toBeGreaterThanOrEqual(600_000);
  expect(await alice.page.evaluate(() => JSON.parse(sessionStorage.getItem('dave.away') ?? 'null')), 'and not kept to be told again').toBeNull();
});

/** A friend, with what a tap on Bob's notification does to them. Only a person can tap: what the service worker leaves for the page then (test/push.test.ts) is left by hand. */
async function withTaps(crowd: Crowd, telemetry: 'on' | 'off') {
  const alice = await crowd.open('Alice', { plainUserAgent: true, telemetry });
  await crowd.open('Bob');
  await alice.settledOnline('Bob');
  const room = await roomIdOf(crowd.room.secret);
  const mine = alice.wire.frames<{ publicKey: string }>('up', 'auth', room)[0]!.publicKey;
  const { publicKey, fingerprint } = alice.wire.frames<{ people: Array<{ publicKey: string; fingerprint: string }> }>('down', 'presence', room).at(-1)!.people.find((p) => p.publicKey !== mine)!;
  const tap = () => alice.page.evaluate((friend) => new Promise<void>((resolve, reject) => {
    const open = indexedDB.open('dave', 1);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => { const tx = open.result.transaction('kv', 'readwrite'); tx.objectStore('kv').put({ friend, at: Date.now() }, 'pushOpen'); tx.oncomplete = () => { open.result.close(); resolve(); }; };
  }), { publicKey, fingerprint, name: 'Bob' });
  /** The conversation is open, and the page is done with the tap. */
  const followed = async () => {
    await expect(alice.page.locator('.private-head')).toContainText('Bob');
    await expect.poll(() => alice.page.evaluate(() => new Promise<unknown>((resolve) => {
      const open = indexedDB.open('dave', 1);
      open.onsuccess = () => { const get = open.result.transaction('kv').objectStore('kv').get('pushOpen'); get.onsuccess = () => { open.result.close(); resolve(get.result ?? null); }; };
    })), { message: 'the tap is let go of' }).toBeNull();
  };
  /** The page looks for a tap, as it does each time it is shown. */
  const shown = () => alice.page.evaluate(() => { for (let i = 0; i < 3; i++) document.dispatchEvent(new Event('visibilitychange', { bubbles: true })); });
  /** The page hands PostHog what it holds, as it does when it goes. */
  const leave = () => alice.page.evaluate(() => { dispatchEvent(new PageTransitionEvent('pagehide', { persisted: false })); });
  return { alice, mine, bob: { publicKey, fingerprint }, tap, followed, shown, leave };
}

test('a tapped notification is told once, whether dave was open or started by it, and never whose it was', async ({ crowd }) => {
  const { alice, mine, bob, tap, followed, shown, leave } = await withTaps(crowd, 'on');
  const sent: Sent[] = [];
  await alice.context.route(/\/diag\//, (route) => { sent.push(...eventsOf(route.request())); return route.fallback(); });
  const told = () => sent.filter((e) => e.event === 'push_opened').map((e) => e.properties!['started']);

  // Dave is open.
  await tap();
  await shown();
  await followed();
  await shown();
  await leave();
  await expect.poll(told, { message: 'sent as the page went' }).toEqual([false]);

  // The tap starts dave, and PostHog is there only long after the conversation. Without the service worker, whose cache
  // would have it at once; the recorder is what the SDK waits for (vite.config.ts names its file).
  await alice.page.evaluate(async () => { await (await navigator.serviceWorker.getRegistration())?.unregister(); });
  let release!: () => void;
  const released = new Promise<void>((r) => { release = r; });
  let held = 0;
  await alice.context.route(/\/assets\/replay-[^/]+\.js$/, async (route) => { held++; await released; return route.fallback(); });
  await tap();
  await alice.page.reload({ waitUntil: 'commit' }); // to Firefox a page has not loaded while a file it imports is on its way
  await followed();
  expect(held, 'PostHog is still on its way').toBeGreaterThan(0);
  expect(told()).toEqual([false]);
  release();
  await expect.poll(told, { message: 'kept until PostHog was there' }).toEqual([false, true]);

  // Not again by the next page. What it holds goes together: with its room_entered, a tap it told would be here.
  const entered = () => sent.filter((e) => e.event === 'room_entered').length;
  const before = entered();
  await alice.page.reload();
  await alice.connected();
  await alice.page.waitForTimeout(1_500); // past the second after which a tap is told
  await expect(alice.page.locator('.private-head')).toHaveCount(0);
  await leave();
  await expect.poll(entered).toBeGreaterThan(before);
  expect(told()).toEqual([false, true]);

  // Nothing of all that was sent, the SDK's own events included, says whose it was. Alice is who sent it.
  const all = JSON.stringify(sent).replaceAll(mine, '');
  const rooms = new Set(alice.wire.log.map((l) => new URL(l.url).pathname.split('/').at(-1)!));
  expect(rooms.size, 'the room, and our room of two').toBe(2);
  for (const secret of [bob.publicKey, bob.fingerprint, 'Bob', ...rooms]) expect(all).not.toContain(secret);
  const own = Object.keys(sent.find((e) => e.event === 'push_opened')!.properties!).filter((k) => !k.startsWith('$'));
  expect(own.sort(), 'and of our own only this').toEqual(['build_commit', 'build_target', 'distinct_id', 'is_test_account', 'started', 'theme', 'token']);
});

test('a tapped notification tells PostHog nothing after a no', async ({ crowd }) => {
  const { alice, tap, followed, shown, leave } = await withTaps(crowd, 'off');
  await tap();
  await shown();
  await followed();
  await tap();
  await alice.page.reload();
  await followed();
  await leave();
  await alice.page.waitForTimeout(1_000);
  expect(alice.posthog).toEqual([]);
});

test('regression: a friend who said yes is recorded past a tracker blocker that blocks PostHog\'s recorder script by name', async ({ crowd }) => {
  // EasyPrivacy (uBlock Origin, Brave, Vanadium) and AdGuard Tracking block `/posthog-recorder.js` on every site, our own
  // origin too, so no browser running them sent a recording (November 2026). The stand-in for the project's remote
  // config turns the recording on and names that script, as the live site's does.
  const alice = await crowd.open('Alice', { plainUserAgent: true, connect: false });
  await alice.context.route(/\/diag\/array\/[^/]+\/config\.js$/, (r) => {
    const key = new URL(r.request().url()).pathname.split('/').at(-2)!;
    const config = { sessionRecording: { endpoint: '/s/', recorderVersion: 'v2', scriptConfig: { script: 'posthog-recorder' }, masking: { maskAllInputs: true } } };
    return r.fulfill({ status: 200, contentType: 'application/javascript', body: `window._POSTHOG_REMOTE_CONFIG = window._POSTHOG_REMOTE_CONFIG || {}; window._POSTHOG_REMOTE_CONFIG[${JSON.stringify(key)}] = { config: ${JSON.stringify(config)}, siteApps: [] };` });
  });
  await alice.context.route(/\/posthog-recorder\.js/, (r) => r.abort('blockedbyclient'));
  const snapshots: Sent[] = [];
  await alice.context.route(/\/diag\/s\//, (r) => { snapshots.push(...eventsOf(r.request(), /\/s\/$/)); return r.fallback(); });
  await alice.open();
  await alice.say('one');
  await expect.poll(() => snapshots.filter((e) => e.event === '$snapshot').length, { message: 'a recording reached the stand-in for PostHog', timeout: 20_000 }).toBeGreaterThan(0);
});

test('a yes during the handshake neither refuses the room nor gets lost', async ({ crowd }) => {
  const alice = await crowd.open('Alice', { telemetry: null, plainUserAgent: true, connect: false });
  // Hold the challenge back: the socket is open but not yet let in, which is when the answer is given here.
  let challenge: string | null = null;
  alice.wire.down = (frame) => (challenge === null && frame.includes('"t":"challenge"') ? ((challenge = frame), null) : frame);
  await alice.page.goto('/');
  await expect.poll(() => challenge).not.toBeNull();
  await answer(alice.page, 'Sure!');
  await alice.page.waitForTimeout(300);
  alice.wire.deliver(challenge!);
  await alice.connected(); // not refused: nothing went up before the welcome
  expect(alice.wire.frames('up', 'auth').at(-1)?.['telemetry'], 'the auth carried the yes').toBe(true);
});

test('a problem report still goes without the opt-in, alone and saying where it goes', async ({ crowd }) => {
  const alice = await crowd.open('Alice', { telemetry: 'off', plainUserAgent: true });
  await openMenu(alice.page);
  await alice.page.getByRole('button', { name: 'Report a problem' }).click();
  const dialog = alice.page.locator('dialog.report');
  await expect(dialog.locator('.hint')).toContainText('sent to PostHog');
  await expect(dialog.locator('.hint')).toContainText('Only this report goes');
  await dialog.locator('textarea').fill('automated test report, please ignore');
  const sent = alice.page.waitForRequest(/\/diag\/e\/$/);
  await dialog.getByRole('button', { name: 'Send' }).click();
  await expect(dialog.locator('.ok')).toContainText('Sent, thank you');
  await expect.poll(() => alice.posthog).toEqual([expect.stringMatching(/\/diag\/e\/$/)]);
  expect(new URL(alice.posthog[0]!).origin, 'through our own origin, past tracker blockers').toBe(new URL(alice.page.url()).origin);
  // It says which copy of the app sent it, so a report from a preview or a test build is not taken for one from prod.
  expect((await sent).postDataJSON()).toMatchObject({
    event: 'bug_report',
    properties: { build_commit: expect.stringMatching(/^[0-9a-f]{40}$/), build_target: expect.stringMatching(/^(live|preview|e2e|local)$/) },
  });
  expect(await posthogStorage(alice.page)).toEqual([]);
});

test('the Worker really passes /diag on to PostHog: scripts and remote config to its assets host, the rest to its ingest host', async ({ crowd }) => {
  test.skip(!target, 'the local e2e build has no PostHog host: run against a preview');
  const alice = await crowd.open('Alice', { telemetry: 'off' });
  // The context's own request client is not routed, so this reaches the deployed Worker, which the friends' pages never do here.
  const api = alice.context.request;
  const headers = { 'sec-fetch-mode': 'cors' }; // as the SDK's requests have: not a page load, which gets the app
  const key = 'phc_qN9fsscYFP3YPfBdoNu4gyK2VsqGaXzALoASMUfJqm7q'; // the public project token (.env)
  const config = await api.get(`/diag/array/${key}/config.js`, { headers });
  expect(config.status(), 'remote config').toBe(200);
  const text = await config.text();
  expect(text, 'from PostHog, not the app').not.toMatch(/<!doctype html/i);
  expect(text, 'the SDK\'s events kept off `/i/v0/e/`, which EasyPrivacy blocks').not.toContain('/i/v0/e/');
  expect((await api.get('/diag/static/recorder.js', { headers })).status(), 'the session recorder').toBe(200);
  expect((await api.post('/diag/flags/?v=2', { headers, data: { token: key, distinct_id: 'e2e-proxy-check' } })).status(), 'a POST, body and all').toBe(200);
});
