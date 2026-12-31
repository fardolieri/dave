import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { StoredText } from '../src/core/chatlog';
import { GIVE_AGAIN_MS, PUSH_OPEN_MS, type PushPlace, type PushSetup } from '../src/core/push';

// The page's part in notifications (ADR 0017) where its storage fails it, on a disk that can refuse: what is not written is
// not said to be, neither as a setting nor as how far this browser has a conversation.

const disk = vi.hoisted(() => ({ kv: new Map<string, unknown>(), local: new Map<string, unknown>(), refuses: (_key: string): boolean => false, written: [] as string[], unreadable: false, noPasses: false, told: [] as unknown[][] }));
vi.mock('../src/client/posthog', () => ({ default: { capture: (...event: unknown[]) => { disk.told.push(event); } } }));
vi.mock('../src/client/storage', () => {
  const put = async (k: string, v: unknown): Promise<void> => {
    if (disk.refuses(k)) throw new Error('QuotaExceededError');
    disk.written.push(k);
    if (v === undefined) disk.kv.delete(k); else disk.kv.set(k, structuredClone(v));
  };
  const plain: Record<string, unknown> = { pushAsked: false, pushSub: null, historySynced: {}, changesSynced: {}, historyFrom: {} };
  return {
    idbGet: async (k: string) => { if (disk.unreadable) throw new Error('InvalidStateError'); return disk.kv.get(k); },
    idbRead: async (k: string) => disk.kv.get(k) ?? [],
    idbSet: put,
    idbDelete: (k: string) => put(k, undefined),
    idbUpdate: async (k: string, change: (was: unknown) => unknown) => put(k, change(disk.kv.get(k))),
    idbRenew: async (k: string, change: (was: unknown) => unknown) => { const was = disk.kv.get(k), next = change(was); if (next !== was) await put(k, next); },
    idbSome: async () => false,
    local: {
      read: (k: string) => { const v = disk.local.get(k); return v === undefined ? plain[k] ?? null : JSON.parse(v as string); },
      set: (k: string, v: string) => { disk.local.set(k, v); },
      remove: (k: string) => { disk.local.delete(k); },
    },
  };
});
beforeEach(() => { disk.kv.clear(); disk.local.clear(); disk.refuses = () => false; disk.written = []; disk.unreadable = false; disk.noPasses = false; disk.told = []; vi.spyOn(console, 'warn').mockImplementation(() => {}); });
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.resetModules(); });

describe('how far this browser has a conversation, as told to the service worker', () => {
  const now = Date.now();
  const line = (n: number): StoredText => ({ from: { publicKey: 'pkBob', fingerprint: 'X', name: 'Bob' }, text: `text ${n}`, at: now + n, id: `id${n}` });
  const history = async () => (await import('../src/client/history' as string)) as {
    appendHistory: (room: string, ...m: StoredText[]) => Promise<void>; keepHistorySynced: (room: string, at: number) => void;
    keepPushPlace: (room: string, read: number) => Promise<void>; saved: (room: string) => Promise<boolean>; clearHistory: (room: string, at?: number) => Promise<void>;
    historySyncedTo: (room: string) => number | null; UNSAVED_MAX: number;
    keepReactions: (room: string, list: unknown[]) => Promise<void>;
  };
  const place = () => disk.kv.get('pushPlace:r') as PushPlace;
  const texts = () => (disk.kv.get('history:r') as StoredText[] | undefined ?? []).map((l) => l.text);

  it('does not go past a line that could not be written, and does once it is, with the next one or when asked', async () => {
    const h = await history();
    await h.appendHistory('r', line(1));
    h.keepHistorySynced('r', now + 1);
    await h.keepPushPlace('r', 0);
    expect(place().synced).toBe(now + 1);

    disk.refuses = (k) => k === 'history:r';
    await h.appendHistory('r', line(2));
    h.keepHistorySynced('r', now + 2);
    await h.keepPushPlace('r', now + 1);
    expect(place()).toMatchObject({ synced: now + 1, read: now + 1 });
    expect(await h.saved('r'), 'still refused').toBe(false);
    expect(await h.saved('other'), 'another room is none of its business').toBe(true);

    disk.refuses = () => false;
    expect(await h.saved('r')).toBe(true);
    expect(texts()).toEqual(['text 1', 'text 2']);
    await h.keepPushPlace('r', now + 1);
    expect(place().synced).toBe(now + 2);

    disk.refuses = (k) => k === 'history:r';
    await h.appendHistory('r', line(3));
    disk.refuses = () => false;
    await h.appendHistory('r', line(4));
    expect(texts()).toEqual(['text 1', 'text 2', 'text 3', 'text 4']);
  });

  it('is not written again where nothing of it changed, as at most starts', async () => {
    const h = await history();
    h.keepHistorySynced('r', now + 1);
    for (const read of [0, 0, 1, 1]) await h.keepPushPlace('r', read);
    expect(disk.written.filter((k) => k === 'pushPlace:r')).toHaveLength(2);
    expect(place()).toEqual({ synced: now + 1, from: 0, read: 1 });
  });

  it('says how far that was as it was asked, not where a later text has moved it before that text is written', async () => {
    const h = await history();
    h.keepHistorySynced('r', now + 1);
    const kept = h.keepPushPlace('r', 0);
    h.keepHistorySynced('r', now + 2);
    disk.refuses = (k) => k === 'history:r';
    void h.appendHistory('r', line(2));
    await kept;
    expect(place().synced).toBe(now + 1);
  });

  it('lets go of lines the disk keeps refusing, and stays synced to before them until the next page or a clear', async () => {
    const h = await history();
    await h.appendHistory('r', line(1));
    h.keepHistorySynced('r', now + 1);
    disk.refuses = (k) => k === 'history:r';
    for (let n = 2; n <= h.UNSAVED_MAX + 1; n++) { void h.appendHistory('r', line(n)); h.keepHistorySynced('r', now + n); }
    expect(await h.saved('r')).toBe(false);
    expect(h.historySyncedTo('r'), 'as many as may wait').toBe(now + h.UNSAVED_MAX + 1);
    await h.appendHistory('r', line(h.UNSAVED_MAX + 2));
    expect(h.historySyncedTo('r'), 'before the first let go').toBe(now + 1);

    disk.refuses = () => false;
    await h.appendHistory('r', line(900));
    h.keepHistorySynced('r', now + 900);
    await h.keepPushPlace('r', 0);
    expect(texts()).toEqual(['text 1', 'text 900']);
    expect([await h.saved('r'), h.historySyncedTo('r')], 'there is a gap still').toEqual([false, now + 1]);
    expect(place()?.synced ?? 0).toBeLessThanOrEqual(now + 1);

    vi.resetModules(); // the next page
    const next = await history();
    expect(next.historySyncedTo('r')).toBe(now + 1);
    next.keepHistorySynced('r', now + 900);
    expect([await next.saved('r'), next.historySyncedTo('r')]).toEqual([true, now + 900]);
    await h.clearHistory('r', now + 901);
    h.keepHistorySynced('r', now + 902);
    expect([await h.saved('r'), h.historySyncedTo('r')], 'cleared').toEqual([true, now + 902]);
  });

  it('reactions that could not be written hold it back too', async () => {
    const h = await history();
    disk.refuses = (k) => k === 'reactions:r';
    await h.keepReactions('r', []);
    expect(await h.saved('r')).toBe(false);
    disk.refuses = () => false;
    expect(await h.saved('r')).toBe(true);
  });
});

describe('a list that could not be written', () => {
  it('is not tried again over a newer one queued meanwhile', async () => {
    const h = (await import('../src/client/history' as string)) as { keepReactions: (room: string, list: unknown[]) => Promise<void>; saved: (room: string) => Promise<boolean> };
    disk.refuses = (k) => k === 'reactions:r';
    await h.keepReactions('r', ['old']);
    disk.refuses = () => false;
    const saved = h.saved('r'); // waits for what is queued, then tries the old one
    void h.keepReactions('r', ['new']);
    expect(await saved).toBe(true);
    expect(await h.saved('r')).toBe(true);
    expect(disk.kv.get('reactions:r')).toEqual(['new']);
  });
  it('nor when the newer one comes just as it is tried', async () => {
    const h = (await import('../src/client/history' as string)) as { keepReactions: (room: string, list: unknown[]) => Promise<void>; saved: (room: string) => Promise<boolean> };
    for (let steps = 0; steps < 12; steps++) {
      disk.refuses = (k) => k === 'reactions:r';
      await h.keepReactions('r', ['old']);
      disk.refuses = () => false;
      const saved = h.saved('r');
      for (let i = 0; i < steps; i++) await Promise.resolve();
      await h.keepReactions('r', ['new', steps]);
      await saved;
      await h.saved('r');
      expect(disk.kv.get('reactions:r'), `after ${steps}`).toEqual(['new', steps]);
    }
  });
});

describe('the page\'s settings and subscription', () => {
  type Pushes = {
    state: () => string; preview: () => string; muted: () => readonly string[]; setPreview: (p: string) => Promise<boolean>; setMuted: (f: string, mute: boolean) => Promise<boolean>; disable: () => Promise<boolean>; enable: () => Promise<void>; isOn: () => boolean; ask: () => void; offered: () => boolean;
    onOpen: (f: (friend: unknown) => void) => void; want: (f: string) => { on: boolean; gen: string } | null; take: () => Promise<{ pass: string } | null>; leave: () => void; stop: () => void;
    add: (f: string, room: unknown) => () => void;
  };
  let subscribed: boolean;
  let endpoint: string;
  /** What the browser waits for before a subscription is gone. */
  let ending: Promise<void>;
  let keyAnswer: () => Response;
  let visibility: string;
  let onWord: (e: unknown) => void;
  let onVisible: () => void;
  async function setUp() {
    subscribed = false;
    ending = Promise.resolve();
    keyAnswer = () => Response.json({ key: 'BAAA' });
    endpoint = 'https://fcm.googleapis.com/x';
    visibility = 'visible';
    let batch = 0;
    const subscription = { get endpoint() { return endpoint; }, options: {}, toJSON: () => ({ endpoint, keys: { p256dh: 'a', auth: 'b' } }), unsubscribe: async () => { await ending; subscribed = false; endpoint = `${endpoint}+`; return true; } };
    const registration = { active: {} as object | null, getNotifications: async () => [], pushManager: { getSubscription: async () => (subscribed ? subscription : null), subscribe: async () => { subscribed = true; return subscription; } } };
    vi.stubGlobal('navigator', { serviceWorker: { get ready() { return registration.active ? Promise.resolve(registration) : new Promise(() => {}); }, getRegistration: async () => registration, addEventListener: (_: string, f: (e: unknown) => void) => { onWord = f; }, removeEventListener: () => {} } });
    vi.stubGlobal('Notification', { permission: 'granted' });
    vi.stubGlobal('PushManager', class {});
    vi.stubGlobal('window', globalThis);
    vi.stubGlobal('document', { get visibilityState() { return visibility; }, addEventListener: (_: string, f: () => void) => { onVisible = f; }, removeEventListener: () => {} });
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => (url === '/push/key' ? keyAnswer() : disk.noPasses ? new Response(null, { status: 503 }) : Response.json({ passes: [`${++batch}b`, `${batch}a`] })));
    disk.kv.set('pushSetup', { on: true, preview: 'full', muted: [], pairs: [] });
    const { createPushes } = (await import('../src/client/push' as string)) as { createPushes: (o: unknown) => Pushes };
    /** What the page answers the worker's word. */
    const word = (type: string) => { const said: unknown[] = []; onWord({ data: { type }, ports: [{ postMessage: (m: unknown) => said.push(m) }] }); return said; };
    const start = (known = true) => {
      const push = { shown: vi.fn(), news: vi.fn(), check: vi.fn() };
      // As privates.ts has it: whom nothing here knows is called as the worker has them, else no more than a friend.
      const pushes = createPushes({ nameOf: (publicKey: string, was?: { name: string }) => ({ publicKey, fingerprint: 'X', name: known ? 'Bob' : was?.name ?? 'Friend' }) });
      pushes.add('pkBob', { roomId: 'r', authKey: 'k', textKey: {}, push });
      return { pushes, push };
    };
    return { start, word, registration };
  }
  const onDisk = () => disk.kv.get('pushSetup') as PushSetup | undefined;

  it('a setting that cannot be written is not said to hold; one that is holds after the next start, whatever localStorage does', async () => {
    const s = await setUp();
    const { pushes } = s.start();
    await vi.waitFor(() => expect(pushes.state()).toBe('on'));
    disk.refuses = (k) => k === 'pushSetup';
    expect(await pushes.setPreview('private')).toBe(false);
    await pushes.setMuted('pkBob', true);
    expect([pushes.preview(), pushes.muted(), pushes.want('pkBob')?.on]).toEqual(['full', [], true]);
    disk.refuses = () => false;
    expect(await pushes.setPreview('private')).toBe(true);
    await pushes.setMuted('pkBob', true);
    await vi.waitFor(() => expect([pushes.preview(), pushes.muted(), pushes.want('pkBob')?.on]).toEqual(['private', ['pkBob'], false]));
    expect(onDisk()).toMatchObject({ on: true, preview: 'private', muted: ['pkBob'] });
    pushes.stop();

    disk.local.clear(); // full, it kept nothing
    const next = s.start().pushes;
    expect(next.want('pkBob'), 'nothing is said to a friend before it is known').toBeNull();
    await vi.waitFor(() => expect(next.state()).toBe('on'));
    await vi.waitFor(() => expect([next.preview(), next.muted(), next.want('pkBob')?.on]).toEqual(['private', ['pkBob'], false]));
    expect(onDisk()).toMatchObject({ preview: 'private', muted: ['pkBob'], pairs: [{ roomId: 'r' }] });
    next.stop();
  });

  it('a start that has nothing new for the service worker writes nothing, and a friend nobody here knows yet keeps their name', async () => {
    const s = await setUp();
    const { pushes } = s.start();
    await vi.waitFor(() => expect(pushes.want('pkBob')).toMatchObject({ on: true }));
    expect(onDisk()!.pairs[0]!.friend.name).toBe('Bob');
    pushes.stop();
    disk.written = [];
    const next = s.start(false).pushes;
    await vi.waitFor(() => expect(next.want('pkBob')).toMatchObject({ on: true }));
    expect(disk.written).toEqual([]);
    next.add('pkCleo', { roomId: 'c', authKey: 'k', textKey: {}, push: { shown: vi.fn(), news: vi.fn(), check: vi.fn() } });
    await vi.waitFor(() => expect(onDisk()!.pairs.map((p) => p.friend.name)).toEqual(['Bob', 'Friend']));
    next.stop();
  });

  it('switched off stays off after the next start, though the browser allows them; one not written is said not to be', async () => {
    const s = await setUp();
    const { pushes } = s.start();
    await vi.waitFor(() => expect(pushes.state()).toBe('on'));
    disk.refuses = (k) => k === 'pushSetup';
    expect(await pushes.disable()).toBe(false);
    expect([pushes.isOn(), subscribed], 'off here all the same').toEqual([false, false]);
    disk.refuses = () => false;
    expect(await pushes.disable()).toBe(true);
    pushes.stop();
    disk.local.clear();
    const next = s.start().pushes;
    await vi.waitFor(() => expect(next.want('pkBob')).toMatchObject({ on: false }));
    await new Promise((r) => setTimeout(r, 50));
    expect([next.isOn(), subscribed, onDisk()!.pairs]).toEqual([false, false, []]);
    next.stop();
  });

  it('switched on again while the old subscription still ends, they wait for that and take a new one', async () => {
    const { pushes } = (await setUp()).start();
    await vi.waitFor(() => expect(pushes.want('pkBob')?.gen).toBeTruthy());
    const was = pushes.want('pkBob')!.gen;
    let ended = () => {};
    ending = new Promise((r) => { ended = r; });
    const off = pushes.disable();
    const on = pushes.enable();
    await new Promise((r) => setTimeout(r, 50));
    expect([pushes.state(), pushes.want('pkBob')], 'not on by the one that ends').toEqual(['starting', null]);
    ended();
    await Promise.all([off, on]);
    await vi.waitFor(() => expect(pushes.state()).toBe('on'));
    expect(subscribed).toBe(true);
    expect(pushes.want('pkBob')).toMatchObject({ on: true });
    expect(pushes.want('pkBob')!.gen).not.toBe(was);
    pushes.stop();
  });

  it('switched off and on while they start, only the last start counts', async () => {
    const { pushes } = (await setUp()).start();
    for (let i = 0; pushes.state() !== 'starting' && i < 1_000; i++) await Promise.resolve();
    expect(pushes.state()).toBe('starting');
    await Promise.all([pushes.disable(), pushes.enable()]);
    await vi.waitFor(() => expect(pushes.state()).toBe('on'));
    expect([subscribed, pushes.want('pkBob')?.on, onDisk()!.on]).toEqual([true, true, true]);
    await pushes.disable();
    expect([subscribed, pushes.state()]).toEqual([false, 'off']);
    pushes.stop();
  });

  it('a service worker that does not come to run is waited for a while, which switching off does not wait for, and tried again', async () => {
    const s = await setUp();
    s.registration.active = null;
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const { pushes } = s.start();
    await vi.advanceTimersByTimeAsync(9_000);
    expect(pushes.state()).toBe('starting');
    await vi.advanceTimersByTimeAsync(1_500);
    expect(pushes.state()).toBe('failed');
    const again = pushes.enable();
    await vi.advanceTimersByTimeAsync(100);
    expect(pushes.state()).toBe('starting');
    expect(await pushes.disable()).toBe(true);
    await vi.advanceTimersByTimeAsync(10_000);
    await again;
    expect([pushes.state(), subscribed]).toEqual(['off', false]);
    s.registration.active = {};
    await pushes.enable();
    expect([pushes.state(), subscribed]).toEqual(['on', true]);
    pushes.stop();
  });

  it('a page of the network\'s own in place of the server\'s key counts as no answer, and is asked again', async () => {
    const s = await setUp();
    for (const [n, bad] of [() => new Response('<html>Sign in</html>'), () => Response.json(null), () => Response.json({ key: 5 })].entries()) {
      keyAnswer = bad;
      const { pushes } = s.start();
      await vi.waitFor(() => expect(pushes.state(), `answer ${n}`).toBe('failed'));
      keyAnswer = () => Response.json({ key: 'BAAA' });
      await pushes.enable();
      expect(pushes.state(), `after answer ${n}`).toBe('on');
      pushes.stop();
    }
  });

  it('a start without the network is made up for as a conversation asks for its bell, but not one that failed for another reason', async () => {
    const s = await setUp();
    keyAnswer = () => { throw new TypeError('Failed to fetch'); };
    const { pushes } = s.start();
    await vi.waitFor(() => expect(pushes.state()).toBe('failed'));
    pushes.ask();
    await new Promise((r) => setTimeout(r, 20));
    expect([pushes.state(), pushes.offered()], 'still none').toEqual(['failed', false]);
    keyAnswer = () => Response.json({ key: 'BAAA' });
    pushes.ask();
    await vi.waitFor(() => expect(pushes.state()).toBe('on'));
    expect(pushes.offered()).toBe(true);
    pushes.stop();

    // Asked while an answer is still out on a connection that went: once that is given up, asked again.
    subscribed = false;
    let giveUp!: () => void;
    keyAnswer = () => new Promise((_, reject) => { giveUp = () => reject(new TypeError('timed out')); }) as never;
    const { pushes: slow } = s.start();
    await vi.waitFor(() => expect(giveUp).toBeDefined());
    keyAnswer = () => Response.json({ key: 'BAAA' });
    slow.ask();
    giveUp();
    await vi.waitFor(() => expect([slow.state(), slow.offered()]).toEqual(['on', true]));
    slow.stop();

    // A browser without a push service would only fail again, each time.
    subscribed = false;
    const tried = vi.fn(async () => { throw new Error('push service not available'); });
    s.registration.pushManager.subscribe = tried as never;
    const { pushes: brave } = s.start();
    await vi.waitFor(() => expect(brave.state()).toBe('failed'));
    brave.ask();
    await new Promise((r) => setTimeout(r, 20));
    expect(tried).toHaveBeenCalledTimes(1);
    brave.stop();
  });

  it('settings that cannot be read are left as they are, and nobody is told anything', async () => {
    const s = await setUp();
    disk.kv.set('pushSetup', { on: true, preview: 'private', muted: ['pkBob'], pairs: [] });
    disk.unreadable = true;
    const { pushes } = s.start();
    await new Promise((r) => setTimeout(r, 50));
    expect([pushes.want('pkBob'), await pushes.setPreview('full'), subscribed]).toEqual([null, false, false]);
    disk.unreadable = false;
    onVisible(); // tried again as the page is shown
    await vi.waitFor(() => expect(pushes.state()).toBe('on'));
    expect(onDisk()).toMatchObject({ preview: 'private', muted: ['pkBob'] });
    pushes.stop();
  });

  it('a subscription the browser ended or replaced while the page was away is made anew as it is shown, and goes by another name', async () => {
    const { pushes } = (await setUp()).start();
    await vi.waitFor(() => expect(pushes.want('pkBob')?.gen).toBeTruthy());
    const gens = [pushes.want('pkBob')!.gen];
    onVisible();
    await new Promise((r) => setTimeout(r, 50));
    expect(pushes.want('pkBob')!.gen, 'the same one: nothing to do').toBe(gens[0]);
    for (const meanwhile of [() => { endpoint = 'https://fcm.googleapis.com/replaced'; }, () => { subscribed = false; endpoint = 'https://fcm.googleapis.com/anew'; }]) {
      meanwhile();
      onVisible();
      await vi.waitFor(() => { const now = pushes.want('pkBob')?.gen; expect(now).toBeTruthy(); expect(gens).not.toContain(now); });
      gens.push(pushes.want('pkBob')!.gen);
      expect(subscribed).toBe(true);
    }
    pushes.stop();
  });

  it('no friend gets a pass before what a notification may show is on disk', async () => {
    const s = await setUp();
    disk.refuses = (k) => k === 'pushSetup';
    const { pushes } = s.start();
    await vi.waitFor(() => expect(pushes.state()).toBe('failed'));
    expect([pushes.want('pkBob'), await pushes.take()]).toEqual([null, null]);
    pushes.stop();
  });

  it('a friend met later gets no pass before our conversation is on disk for the worker, which is tried again', async () => {
    const { pushes, push } = (await setUp()).start();
    await vi.waitFor(() => expect(pushes.state()).toBe('on'));
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    disk.refuses = (k) => k === 'pushSetup';
    const theirs = { shown: vi.fn(), news: vi.fn(), check: vi.fn() };
    pushes.add('pkCleo', { roomId: 'c', authKey: 'k', textKey: {}, push: theirs });
    expect(pushes.want('pkCleo'), 'being written').toBeNull();
    await vi.advanceTimersByTimeAsync(29_000);
    expect([pushes.want('pkCleo'), pushes.want('pkBob')?.on, theirs.check.mock.calls.length], 'refused').toEqual([null, true, 0]);
    disk.refuses = () => false;
    push.check.mockClear();
    await vi.advanceTimersByTimeAsync(1_500);
    expect(onDisk()!.pairs.map((p) => p.roomId)).toEqual(['r', 'c']);
    expect(pushes.want('pkCleo')).toMatchObject({ on: true });
    expect(theirs.check).toHaveBeenCalled();
    const checks = theirs.check.mock.calls.length;
    await vi.advanceTimersByTimeAsync(3600_000);
    expect(theirs.check, 'no more by itself').toHaveBeenCalledTimes(checks);
    pushes.stop();
  });

  it('passes left over run out: a pass given late is a new one', async () => {
    const { pushes } = (await setUp()).start();
    await vi.waitFor(() => expect(pushes.state()).toBe('on'));
    expect((await pushes.take())!.pass).toBe('1a');
    vi.useFakeTimers({ now: Date.now() + GIVE_AGAIN_MS + 1, toFake: ['Date'] });
    expect((await pushes.take())!.pass).toBe('2a');
    expect((await pushes.take())!.pass).toBe('2b');
    await pushes.take(); // '3a', and one is left
    vi.setSystemTime(Date.now() - 2 * GIVE_AGAIN_MS); // my clock set back
    expect((await pushes.take())!.pass).toBe('4a');
    pushes.stop();
  });

  it('passes that could not be had are asked for again a few times, then as the page is shown', async () => {
    const { pushes, push } = (await setUp()).start();
    await vi.waitFor(() => expect(pushes.state()).toBe('on'));
    disk.noPasses = true;
    push.check.mockImplementation(() => { void pushes.take(); });
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    push.check.mockClear();
    const twice = await Promise.all([pushes.take(), pushes.take()]);
    expect(twice).toEqual([null, null]);
    await vi.advanceTimersByTimeAsync(29_000);
    expect(push.check).toHaveBeenCalledTimes(0);
    await vi.advanceTimersByTimeAsync(1_500);
    expect(push.check, 'once for both').toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(3 * 3600_000);
    expect(push.check, 'and no more by itself').toHaveBeenCalledTimes(3);
    onVisible();
    await vi.advanceTimersByTimeAsync(10);
    expect(push.check).toHaveBeenCalledTimes(4);
    // Had again: the next failure starts over.
    disk.noPasses = false;
    expect(await pushes.take()).not.toBeNull();
    pushes.stop();
  });

  it('the server has ten seconds to answer with passes', async () => {
    const { pushes } = (await setUp()).start();
    await vi.waitFor(() => expect(pushes.state()).toBe('on'));
    const limit = vi.spyOn(AbortSignal, 'timeout');
    await pushes.take();
    expect(limit).toHaveBeenCalledWith(10_000);
    expect(vi.mocked(fetch).mock.calls.find(([url]) => url === '/push/passes')![1]!.signal).toBe(limit.mock.results[0]!.value);
    pushes.stop();
  });

  it('a page that stays open looks after its friends\' passes twice a day, and as it is shown, until it closes', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const { pushes, push } = (await setUp()).start();
    await vi.waitFor(() => expect(pushes.state()).toBe('on'));
    push.check.mockClear();
    vi.advanceTimersByTime(24 * 3600_000);
    expect(push.check).toHaveBeenCalledTimes(2);
    onVisible();
    await new Promise((r) => setTimeout(r, 50));
    expect(push.check).toHaveBeenCalledTimes(3);
    pushes.stop();
    vi.advanceTimersByTime(24 * 3600_000);
    expect(push.check).toHaveBeenCalledTimes(3);
  });

  it('forgetting the last room before the settings arrive still ends the subscription', async () => {
    const s = await setUp();
    subscribed = true;
    const { pushes } = s.start();
    pushes.leave();
    pushes.stop();
    await vi.waitFor(() => expect([subscribed, onDisk()?.on]).toEqual([false, null]));
  });

  it('with the last room gone they end: no subscription, no conversation left for the worker, and no word that I refused', async () => {
    const { pushes } = (await setUp()).start();
    await vi.waitFor(() => expect(pushes.state()).toBe('on'));
    await vi.waitFor(() => expect(onDisk()!.pairs).toHaveLength(1));
    pushes.leave();
    pushes.stop(); // the workspace goes with its last room
    await vi.waitFor(() => expect([subscribed, onDisk()]).toEqual([false, { on: null, preview: 'full', muted: [], pairs: [] }]));
  });

  it('answers the worker whether dave runs in this page; shown again or tapped, it takes what the worker fetched', async () => {
    const s = await setUp();
    expect(s.word('pushed'), 'a second tab').toEqual([false]);
    const { pushes, push } = s.start();
    expect(s.word('pushed')).toEqual([true]);
    expect([push.news.mock.calls.length, push.shown.mock.calls.length]).toEqual([1, 0]);
    s.word('opened');
    expect(push.shown).toHaveBeenCalledTimes(1);
    visibility = 'hidden';
    onVisible();
    expect(push.shown).toHaveBeenCalledTimes(1);
    visibility = 'visible';
    onVisible();
    expect(push.shown).toHaveBeenCalledTimes(2);
    pushes.stop();
    expect(s.word('opened')).toEqual([false]);
  });

  describe('a tapped notification that opens its conversation is told to PostHog once, and not whose it was', () => {
    const tap = (ago = 0) => { disk.kv.set('pushOpen', { friend: { publicKey: 'pkBob', fingerprint: 'X', name: 'Bob' }, at: Date.now() - ago }); };
    const told = () => disk.told.filter(([event]) => event === 'push_opened');
    /** A page, as far as taps go, by a clock of the test's own. */
    async function page() {
      const s = await setUp();
      const { pushes } = s.start();
      const opens = vi.fn();
      pushes.onOpen(opens);
      await vi.advanceTimersByTimeAsync(10);
      return { word: s.word, pushes, opens };
    }
    beforeEach(() => { vi.useFakeTimers(); });

    it('with dave open, however often the page looks for it', async () => {
      const { word, pushes, opens } = await page();
      await vi.advanceTimersByTimeAsync(5_000);
      for (let n = 1; n <= 2; n++) {
        tap();
        word('opened');
        onVisible();
        await vi.advanceTimersByTimeAsync(500);
        onVisible();
        await vi.advanceTimersByTimeAsync(3_000);
        onVisible();
        await vi.advanceTimersByTimeAsync(3_000);
        expect([opens.mock.calls.length, told()], `tap ${n}`).toEqual([n, Array(n).fill(['push_opened', { started: false }])]);
      }
      pushes.stop();
    });

    it('two in the same second are two', async () => {
      const { word, pushes, opens } = await page();
      for (let n = 0; n < 2; n++) { tap(); word('opened'); await vi.advanceTimersByTimeAsync(500); }
      await vi.advanceTimersByTimeAsync(3_000);
      expect([opens.mock.calls.length, told().length, disk.kv.has('pushOpen')]).toEqual([2, 2, false]);
      pushes.stop();
    });

    it('that started dave, though the page is reloaded before the tap is let go of', async () => {
      tap(300);
      const first = await page();
      await vi.advanceTimersByTimeAsync(500);
      expect([first.opens.mock.calls.length, told()]).toEqual([1, []]);
      vi.clearAllTimers(); // the page is gone
      vi.resetModules();
      const second = await page();
      await vi.advanceTimersByTimeAsync(3_000);
      expect([second.opens.mock.calls.length, told()]).toEqual([1, [['push_opened', { started: true }]]]);
      vi.resetModules();
      const third = await page();
      await vi.advanceTimersByTimeAsync(3_000);
      expect([third.opens.mock.calls.length, told().length], 'let go of').toEqual([0, 1]);
      for (const p of [first, second, third]) p.pushes.stop();
    });

    it('nor again by a second page that followed it too', async () => {
      tap(300);
      const pages = [await page(), (vi.resetModules(), await page())];
      await vi.advanceTimersByTimeAsync(3_000);
      expect([pages.map((p) => p.opens.mock.calls.length), told().length]).toEqual([[1, 1], 1]);
      for (const p of pages) p.pushes.stop();
    });

    it('but not one too old to open anything', async () => {
      tap(PUSH_OPEN_MS);
      const { pushes, opens } = await page();
      await vi.advanceTimersByTimeAsync(3_000);
      expect([opens.mock.calls.length, told(), disk.kv.has('pushOpen')]).toEqual([0, [], false]);
      pushes.stop();
    });
  });
});
