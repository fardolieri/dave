import { createSignal, untrack } from 'solid-js';
import posthog from './posthog';
import { idbGet, idbRenew, idbUpdate, local } from './storage';
import { randomHex, toBase64Url } from '../core/identity';
import { ANY_NOTE, GIVE_AGAIN_MS, NO_CHOICE, PUSH_OPEN_MS, parsePushOpen, parsePushSetup, pushSetupOf, samePushSetup, type PushChoice, type PushPreview } from '../core/push';
import type { Identity } from '../core/protocol';
import type { RoomPush } from './roompush';

/**
 * Notifications of private messages in this browser (ADR 0017): asked for, switched on and off, this browser's push
 * subscription and the passes made of it, and what the service worker (client/pushsw.ts) needs to know. What one
 * conversation does with them, giving its friend a pass and pushing to theirs, is client/roompush.ts.
 */

/** Where the browser can take a push at all. On an iPhone only the app on the home screen can: a tab has no PushManager. */
export const pushSupported = (): boolean => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

/** `blocked`: the browser was told no, and only its own settings say yes again. `failed`: it could not subscribe. */
export type PushState = 'off' | 'starting' | 'on' | 'blocked' | 'failed';
/**
 * Posted by the service worker to pages: `pushed`, news came for a page on screen; `opened`, a notification was tapped. Each
 * with a port, on which the page says whether dave runs in it: a second tab says only that it is open in another, and has
 * no conversation to show (client/tablock.ts).
 */
export type PushWord = { type: 'pushed' | 'opened' };
/** What takes the worker's words here, while a workspace runs in this page. */
let workspace: ((word: PushWord['type']) => void) | null = null;
if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', (e) => {
  const word = (e.data as Partial<PushWord> | null)?.type;
  if (word !== 'pushed' && word !== 'opened') return;
  e.ports[0]?.postMessage(workspace !== null);
  workspace?.(word);
});

const post = (path: string, body: unknown, init: RequestInit = {}): Promise<Response> =>
  fetch(path, { ...init, method: 'POST', body: JSON.stringify(body) });
export const sendPush = (pass: string, hint: string): Promise<Response> => post('/push/send', { pass, hint }, { keepalive: true });

/** How long the server has to answer with passes. */
const PASSES_MS = 10_000;
/** How long the server has to say whether it sends notifications at all: a connection that went without a word would hold every later try. */
const KEY_MS = 10_000;
/** How long after passes could not be had they are asked for again, each time it fails; then as the page is shown, or RENEW_LOOK_MS on. */
const TAKE_AGAIN_MS = [30_000, 2 * 60_000, 10 * 60_000];
/** How long a service worker still being installed is waited for. */
const WORKER_MS = 10_000;
/** How long after a tapped notification's conversation opened the tap is let go of. */
const LET_GO_MS = 1_000;
/** When dave began to run in this page: a tap from before is what started it. */
const RUNS_SINCE = Date.now();
/** How often a page that stays open looks whether a friend's pass is old enough to be given anew (`GIVE_AGAIN_MS`). */
const RENEW_LOOK_MS = 12 * 3600_000;

/** `nameOf`: a friend as I see them called; as the service worker has them (`was`) while nothing here knows them. */
export function createPushes(opts: { nameOf: (friend: string, was?: Identity) => Identity }) {
  const supported = pushSupported();
  const [state, setStateSignal] = createSignal<PushState>('off');
  const [preview, setPreviewSignal] = createSignal<PushPreview>(NO_CHOICE.preview);
  const [muted, setMutedSignal] = createSignal<readonly string[]>(NO_CHOICE.muted);
  /** The server sends notifications (it has PUSH_KEYS), as far as asked: the settings show nothing until it is known. */
  const [offered, setOffered] = createSignal(false);
  /** My choices (core/push.ts, `PushSetup`), as on disk but for `on`, which holds here at once; the signals mirror them for the screen. */
  let { on, preview: previewNow, muted: mutedNow } = NO_CHOICE;
  /** They are read: nothing is written, given or subscribed before. */
  let known = false;
  /** On or off was decided on this page, whatever the disk still says. */
  let decided = false;
  const decide = (to: boolean | null): void => { on = to; decided = true; };
  let loading: Promise<boolean> | null = null;
  /** Reads them, once; whether they are known. A read that failed is tried again by the next to ask. */
  function load(): Promise<boolean> {
    if (!supported) return Promise.resolve(false);
    loading ??= idbGet<unknown>('pushSetup').then((raw) => {
      const kept = parsePushSetup(raw) ?? { ...NO_CHOICE, pairs: [] };
      keptOn = kept.on;
      if (!decided) on = kept.on;
      for (const p of kept.pairs) stored.add(p.roomId);
      adopt(kept);
      known = true;
      return true;
    }).catch((e: unknown) => { loading = null; console.warn('notification settings not read', e); return false; });
    return loading;
  }
  function adopt(c: PushChoice): void {
    if (c.preview !== previewNow) { previewNow = c.preview; setPreviewSignal(previewNow); }
    if (c.muted !== mutedNow) { mutedNow = c.muted; setMutedSignal(mutedNow); }
  }
  /** This browser's subscription, once it has one: `gen` names it in the passes friends have. */
  let sub: { gen: string; body: { endpoint: string; p256dh: string; auth: string } } | null = null;
  let stateNow: PushState = 'off';
  const setState = (s: PushState): void => { stateNow = s; setStateSignal(s); };
  let stopped = false;

  const rooms = new Map<string, { roomId: string; authKey: string; textKey: CryptoKey; push: RoomPush }>();
  const checkAll = (): void => { for (const r of rooms.values()) r.push.check(); };
  /** The conversations on disk for the service worker, by room: it can open no hint of another, so no friend has a pass before. */
  const stored = new Set<string>();
  const unstored = (): boolean => !!on && [...rooms.values()].some((r) => !stored.has(r.roomId));
  /** Every friend who should have a pass of mine and has none, or an old one, gets one; first what the worker needs for it. */
  const lookAfter = (): void => { if (unstored()) keepSetup(); checkAll(); };

  /** The server's key for subscriptions; null when it sends none, undefined when it could not be asked. */
  let key: Promise<string | null | undefined> | null = null;
  function serverKey(): Promise<string | null | undefined> {
    key ??= fetch('/push/key', { signal: AbortSignal.timeout(KEY_MS) }).then(async (r) => {
      if (r.status !== 200) return r.status === 204 ? null : undefined;
      const k = ((await r.json()) as { key?: unknown } | null)?.key;
      return typeof k === 'string' ? k : undefined;
    }).catch(() => undefined) // no network, or a page of the network's own in its place (a hotel's sign-in)
      .then((k) => { if (k === undefined) key = null; else setOffered(k !== null); return k; });
    return key;
  }

  const registration = async (): Promise<ServiceWorkerRegistration | null> => (supported && (await navigator.serviceWorker.getRegistration())) || null;

  /** The service worker once it runs, which a subscription needs; null for none, or one that does not within WORKER_MS. */
  async function running(): Promise<ServiceWorkerRegistration | null> {
    const reg = await registration().catch(() => null);
    if (!reg || reg.active) return reg; // none: the dev server has none
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<null>((resolve) => { timer = setTimeout(resolve, WORKER_MS, null); });
    return Promise.race([navigator.serviceWorker.ready, late]).finally(() => clearTimeout(timer));
  }

  /** The browser's subscription is made and ended one after another: one made while another ends would be the one that ends. */
  let turn: Promise<void> = Promise.resolve();
  const inTurn = (work: () => Promise<void>): Promise<void> => (turn = turn.then(work));
  /** The last start failed because the server could not be asked: made up for once it can be (`ask`). */
  let unasked = false;
  /** How often they were switched off: what began before is not to go on after, though they are on again. */
  let offs = 0;

  /** Subscribes this browser, or finds the subscription it has; its friends hear of a new one. */
  async function subscribe(): Promise<void> {
    if (stateNow === 'starting') return;
    setState('starting');
    const era = offs;
    // Not in turn: switching off waits neither for the network nor for the worker.
    const k = await serverKey();
    const reg = k ? await running() : null;
    await inTurn(() => subscribeWith(k, reg, () => stopped || !on || offs !== era));
  }
  /** `over`: switched off since, whose own turn ends the subscription, or the page closes. */
  async function subscribeWith(k: string | null | undefined, reg: ServiceWorkerRegistration | null, over: () => boolean): Promise<void> {
    if (over()) return;
    unasked = k === undefined;
    try {
      if (k === undefined) throw new Error('the server could not be asked');
      if (k === null) { setState('off'); return; }
      if (!reg) throw new Error('no service worker');
      let s = await reg.pushManager.getSubscription();
      const was = local.read('pushSub');
      if (s?.options.applicationServerKey && toText(s.options.applicationServerKey) !== k) { await s.unsubscribe(); s = null; } // the server's keys were changed
      s ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: k });
      const { endpoint, keys } = s.toJSON();
      if (!endpoint || !keys?.p256dh || !keys.auth) throw new Error('no keys in the subscription');
      if (over()) return;
      // Before friends hear of it: what the service worker may show has to be on disk first.
      if (!(await keep())) throw new Error('settings not kept');
      if (over()) return;
      const gen = was?.endpoint === endpoint ? was.gen : randomHex(8);
      if (was?.gen !== gen) local.set('pushSub', JSON.stringify({ gen, endpoint }));
      sub = { gen, body: { endpoint, p256dh: keys.p256dh, auth: keys.auth } };
      pool = [];
      setState('on');
      checkAll();
    } catch (e) {
      // Brave without Google's push service, say, or no network: friends keep the passes they have.
      console.warn('notifications could not be switched on', e instanceof Error ? e.name : e);
      posthog.capture('push_failed', { reason: e instanceof Error ? e.name : 'unknown' });
      if (!over()) setState('failed');
    }
  }

  /** The browser allows them and I never said no: on, with nothing left to ask. A server that sends none changes nothing. */
  async function allowed(): Promise<void> {
    if (!(await registration()) || !(await serverKey()) || stopped || on !== null || Notification.permission !== 'granted') return;
    decide(true);
    local.set('pushAsked', 'true');
    await subscribe();
  }

  /** Off, by my word, or because the browser takes them back, which leaves mine open: allowed again, they are on again. Off here at once; friends' passes stop working with the subscription, and their apps are told as each is reached. False when it could not be written, and dave opened anew has them on again. */
  async function off(next: PushState = 'off', mine = false): Promise<boolean> {
    decide(mine ? false : null);
    offs++;
    sub = null;
    pool = [];
    local.remove('pushSub');
    setState(next);
    checkAll();
    const kept = keep(() => ({}));
    await inTurn(async () => {
      try {
        const reg = await registration();
        await (await reg?.pushManager.getSubscription())?.unsubscribe();
        for (const n of (await reg?.getNotifications()) ?? []) n.close();
      } catch (e) { console.warn('push subscription not ended', e instanceof Error ? e.name : e); }
    });
    return kept;
  }

  /**
   * The browser may end a subscription, or replace it, while dave is open: friends' passes are for nothing then, and they
   * get new ones. With the same one, a friend who has none, or an old one, gets one.
   */
  async function recheck(was: NonNullable<typeof sub>): Promise<void> {
    try {
      const reg = await registration();
      if (!reg) return;
      if ((await reg.pushManager.getSubscription())?.endpoint === was.body.endpoint) { lookAfter(); return; }
    } catch { return; } // asked again as the page is next shown
    if (stopped || !on || sub !== was) return;
    sub = null;
    await subscribe();
  }

  /** What the browser says now: the permission can be taken back in its settings while the app is open or closed. */
  function look(): void {
    if (!supported || stopped || !known) return;
    if (Notification.permission === 'granted') { if (on) void (sub ? recheck(sub) : subscribe()); else { setState('off'); void allowed(); } }
    else if (on) void off(Notification.permission === 'denied' ? 'blocked' : 'off');
    else setState(Notification.permission === 'denied' ? 'blocked' : 'off');
  }

  /** Switches them on: called from a click, whose moment the browser's own question needs. */
  async function enable(): Promise<void> {
    if (!supported) return;
    local.set('pushAsked', 'true');
    // Before anything that waits: a browser lets a page ask only straight from the click.
    const answer = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
    posthog.capture('push_asked', { answer });
    if (answer !== 'granted') { look(); return; }
    if (!(await load())) { setState('failed'); return; }
    decide(true);
    await subscribe();
  }

  /**
   * Passes not given out yet; asked for in batches of one size, so the server cannot count my friends by them. They run out
   * from when they were made: a batch as old as a pass is given anew at is left, so the new one lasts.
   */
  let pool: string[] = [];
  let pooledAt = 0;
  let minting: Promise<void> | null = null;
  let failed = 0;
  let takeAgain: ReturnType<typeof setTimeout> | undefined;
  /** Passes could not be had, or a conversation not written: whoever waits is looked after again a little later, all at once. */
  function again(): void {
    const wait = TAKE_AGAIN_MS[failed];
    if (stopped || takeAgain !== undefined || wait === undefined) return;
    failed++;
    takeAgain = setTimeout(() => { takeAgain = undefined; lookAfter(); }, wait);
  }
  async function take(): Promise<{ pass: string; gen: string } | null> {
    const mine = sub;
    if (!mine) return null;
    if (Math.abs(Date.now() - pooledAt) > GIVE_AGAIN_MS) pool = []; // below none: my clock was set back
    while (!pool.length) {
      minting ??= post('/push/passes', mine.body, { signal: AbortSignal.timeout(PASSES_MS) }).then(async (r) => {
        if (!r.ok) throw new Error(String(r.status));
        const { passes } = (await r.json()) as { passes: string[] };
        if (sub === mine) { pool = passes; pooledAt = Date.now(); failed = 0; }
      }).finally(() => { minting = null; });
      try { await minting; } catch { again(); return null; }
      if (sub !== mine) return null;
    }
    return { pass: pool.pop()!, gen: mine.gen };
  }

  let keeping: Promise<unknown> = Promise.resolve();
  /** `on` as it is on disk. */
  let keptOn: boolean | null = null;
  /**
   * Writes my choices and my conversations for the service worker, and takes a changed choice over only once that is on
   * disk: a setting that says "hidden" while the worker still shows everything would be a lie. False when it could not be
   * written.
   */
  function keep(change?: () => Partial<Omit<PushChoice, 'on'>>): Promise<boolean> {
    const done = keeping.then(async () => {
      if ((stopped && !change) || !(await load())) return false;
      if (!change && !on && keptOn === on) return true; // no conversation is on disk while off
      const next: PushChoice = { preview: previewNow, muted: mutedNow, ...change?.(), on };
      const made = [...rooms.entries()];
      await idbRenew('pushSetup', (raw) => {
        const was = parsePushSetup(raw);
        const setup = pushSetupOf(was, next, made.map(([friend, r]) => ({
          friend: untrack(() => opts.nameOf(friend, was?.pairs.find((p) => p.friend.publicKey === friend)?.friend)), roomId: r.roomId, authKey: r.authKey, textKey: r.textKey,
        })));
        return was && samePushSetup(was, setup) ? raw : setup;
      });
      keptOn = next.on;
      adopt(next);
      if (!next.on) stored.clear();
      else for (const [friend, r] of made) {
        if (stored.has(r.roomId)) continue;
        stored.add(r.roomId);
        failed = 0;
        rooms.get(friend)?.push.check();
      }
      return true;
    }).catch((e: unknown) => { console.warn('push setup not kept', e); return false; });
    keeping = done;
    return done;
  }
  const keepSetup = (): void => { if (supported) void keep().then((ok) => { if (!ok && unstored()) again(); }); };

  /** Closes a conversation's notification, once it is read here. */
  const closeNotes = (tag: string): void => {
    if (on) void registration().then((reg) => reg?.getNotifications({ tag })).then((list) => { for (const n of list ?? []) n.close(); }).catch(() => {});
  };

  const openers = new Set<(friend: Identity) => void>();
  /** The tap last followed, by when it was. */
  let opened = 0;
  /**
   * The conversation of the notification I tapped, once: the service worker leaves it for the page. That is deleted a
   * little later, unless it is another tap's by then: a page that just opened has the messages to read first.
   *
   * PostHog hears of a tap that opened something only then, from the page that still found it there: a reload in between
   * follows it again. Whose notification it was stays out of it (ADR 0011).
   */
  async function takeOpen(): Promise<void> {
    if (!openers.size) return;
    const open = parsePushOpen(await idbGet<unknown>('pushOpen').catch(() => null));
    if (!open || stopped || open.at === opened) return;
    opened = open.at;
    const followed = Date.now() - open.at < PUSH_OPEN_MS;
    if (followed) for (const f of openers) f(open.friend);
    setTimeout(() => {
      let there = false; // this tap, or a later one in its place
      void idbUpdate('pushOpen', (now) => { const at = parsePushOpen(now)?.at; there = at !== undefined; return at === open.at ? undefined : now; })
        .then(() => { if (followed && there) posthog.capture('push_opened', { started: open.at < RUNS_SINCE }); })
        .catch((e: unknown) => console.warn('a tapped notification not let go of', e));
    }, LET_GO_MS);
  }

  const shownAll = (): void => { for (const r of rooms.values()) r.push.shown(); };
  const words = (word: PushWord['type']): void => {
    if (word === 'opened') { shownAll(); void takeOpen(); }
    else for (const r of rooms.values()) r.push.news();
  };
  const seen = (): void => {
    if (document.visibilityState !== 'visible') return;
    void load().then(look);
    closeNotes(ANY_NOTE);
    shownAll();
    void takeOpen();
  };
  const renewing = supported ? setInterval(lookAfter, RENEW_LOOK_MS) : undefined;
  if (supported) {
    workspace = words;
    document.addEventListener('visibilitychange', seen);
    void load().then((ok) => { if (!ok) return; look(); checkAll(); });
  }

  return {
    supported, state, preview, muted, offered,
    /** Asks the server whether it sends notifications, for a conversation to have its bell. */
    ask: (): void => {
      if (!supported) return;
      const out = key; // still out, it may be from before there was a connection
      void serverKey().then((k) => (k === undefined && out ? serverKey() : k)).then((k) => { if (k && unasked && stateNow === 'failed') look(); });
    },
    /**
     * Whether to ask about notifications now, as I open a conversation: never answered, the browser can and was not told
     * yes or no, and the server sends them. Asked of it only then.
     */
    toAsk: async (): Promise<boolean> => (await load()) && !on && !local.read('pushAsked') && Notification.permission === 'default' && !!(await registration()) && !!(await serverKey()),
    /** Not now: not asked again. The bell has them still. */
    notNow: (): void => { local.set('pushAsked', 'true'); decide(false); void keep(() => ({})); posthog.capture('push_asked', { answer: 'not now' }); },
    enable,
    /** False when it could not be written. */
    disable: (): Promise<boolean> => { posthog.capture('push_off'); return off('off', true); },
    /** Off without my having said so: the last room goes. With a room again they are on, as the browser still allows them. */
    leave: (): void => {
      if (on) void off();
      // The workspace can go before its settings arrive. Keep an explicit no, even when the last room goes.
      else if (supported && !known) void load().then(() => { if (on) void off(); });
    },
    /** How much a notification says; false, and as it was, when that could not be written. */
    setPreview: (p: PushPreview): Promise<boolean> => keep(() => ({ preview: p })),
    /** No notifications of this friend's; false, and as it was, when that could not be written. */
    setMuted: async (friend: string, mute: boolean): Promise<boolean> => {
      if (!(await keep(() => ({ muted: [...mutedNow.filter((k) => k !== friend), ...(mute ? [friend] : [])] })))) return false;
      const room = rooms.get(friend);
      room?.push.check();
      if (mute && room) closeNotes(room.roomId);
      posthog.capture('push_muted', { muted: mute });
      return true;
    },
    /** A friend's name or picture changed, or a conversation came: the service worker's copy is written anew. */
    keepSetup,
    /** Calls back with the friend whose notification I tapped, one tapped before this page opened too. */
    onOpen: (f: (friend: Identity) => void): void => { openers.add(f); void takeOpen(); },
    /** A conversation's part (client/roompush.ts), as its room is made; returns the way to let it go. */
    add: (friend: string, room: { roomId: string; authKey: string; textKey: CryptoKey; push: RoomPush }): (() => void) => {
      rooms.set(friend, room);
      keepSetup();
      return () => { if (rooms.get(friend) === room) rooms.delete(friend); };
    },
    /** What a friend's app should have of mine: null while that is not known, my choices or the subscription still being looked up, or our conversation not on disk for the service worker. */
    want: (friend: string): { on: boolean; gen: string } | null => {
      if (supported && !known) return null;
      if (!on) return { on: false, gen: '' };
      return mutedNow.includes(friend) ? { on: false, gen: '' } : sub && stored.has(rooms.get(friend)?.roomId ?? '') ? { on: true, gen: sub.gen } : null;
    },
    isOn: (): boolean => on === true,
    /** My choices are read, or cannot be: `isOn` says how it is from then on. */
    ready: load().then(() => {}),
    take, closeNotes,
    stop: (): void => {
      stopped = true;
      clearTimeout(takeAgain);
      clearInterval(renewing);
      if (!supported) return;
      if (workspace === words) workspace = null;
      document.removeEventListener('visibilitychange', seen);
    },
  };
}
export type Pushes = ReturnType<typeof createPushes>;

const toText = (key: ArrayBuffer): string => toBase64Url(new Uint8Array(key));
