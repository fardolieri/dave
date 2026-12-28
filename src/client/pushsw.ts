import { mergeChange, type StoredChange } from '../core/change';
import { lineKey, type StoredText } from '../core/chatlog';
import { syncSince } from '../core/kept';
import { addToInbox, ANY_NOTE, noteOf, openHint, parsePushInbox, parsePushPlace, parsePushSetup, PUSH_SYNC_EVERY_MS, pushSyncBody, unreadLines, type PushOpen, type PushPair, type PushPlace, type PushPreview, type PushSynced } from '../core/push';
import { toBase64Url } from '../core/identity';
import type { Identity, KeptChange, KeptEntry } from '../core/protocol';
import { openChange, openFile, openText } from '../core/sealed';
import { IDB } from '../core/storedstate';
import type { PushWord } from './push';
import { idbGet, idbSet, idbUpdate } from './storage';

/**
 * The service worker's part of notifications (ADR 0017): a push says in which conversation there is news, this asks the
 * Room for what is missing of that one, leaves it for the app (`pushInbox:<roomId>`), and shows one notification of
 * everything unread there. It never marks anything read or synced: that is the app's (`pushPlace:<roomId>`).
 */

/** What this needs of the worker's scope; the WebWorker lib cannot sit beside DOM (client/sw.ts). */
type Page = { postMessage(message: unknown, transfer?: MessagePort[]): void; focus(): Promise<unknown>; readonly visibilityState: string };
export type PushScope = {
  readonly registration: ServiceWorkerRegistration;
  readonly clients: { matchAll(options: { type: 'window'; includeUncontrolled: boolean }): Promise<Page[]>; openWindow(url: string): Promise<unknown> };
};
/** What a notification of ours carries: whose it is, and up to when it tells. */
type NoteData = { friend?: Identity; at: number };

/** A browser gives a push some 30 s; the notification is shown with what there is after this long. */
const SYNC_MS = 10_000;
/** Answers taken for one push: the Room's largest three hold more than any notification says. */
const PAGES = 3;

/** How long a page has to answer: one on screen does at once, one the browser froze not at all. */
const ANSWER_MS = 1_000;
/** Tells a page, and hears whether dave runs in it (client/push.ts, `PushWord`); null for no answer. */
const tell = (page: Page, type: PushWord['type']): Promise<boolean | null> => new Promise((resolve) => {
  const { port1, port2 } = new MessageChannel();
  const done = (answer: boolean | null): void => { clearTimeout(timer); port1.close(); resolve(answer); };
  const timer = setTimeout(done, ANSWER_MS, null);
  port1.onmessage = (e) => done(e.data === true);
  page.postMessage({ type } satisfies PushWord, [port2]);
});
const pagesOf = (sw: PushScope): Promise<Page[]> => sw.clients.matchAll({ type: 'window', includeUncontrolled: true });
const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** One at a time: two pushes of one conversation are one notification, made anew. */
let turn: Promise<unknown> = Promise.resolve();
export function onPush(sw: PushScope, hint: string): Promise<void> {
  // From when it came, the ones before it included: a browser gives a push some 30 s, and each is to say something in them.
  const deadline = Date.now() + SYNC_MS;
  const mine = turn.then(() => pushed(sw, hint, deadline)).catch(async (e: unknown) => {
    console.warn('push not shown in full', e instanceof Error ? e.name : e);
    if (!(await looking(sw))) await show(sw, 'private', null, { at: Date.now() });
  });
  turn = mine.catch(() => {}); // one that could not even say so is no matter of the next
  return mine;
}

const setupNow = async () => parsePushSetup(await idbGet<unknown>('pushSetup'));

/** Whether I am looking at the app, which has the message then, or is told here to get it. */
async function looking(sw: PushScope): Promise<boolean> {
  // A second tab, on screen before the one dave runs in, has nothing to show me.
  const pages = (await pagesOf(sw)).filter((p) => p.visibilityState === 'visible');
  if (!(await Promise.all(pages.map((p) => tell(p, 'pushed')))).includes(true)) return false;
  // Apple's push service takes the subscription away from an app whose pushes show nothing, on screen or not.
  const to = (await sw.registration.pushManager.getSubscription())?.endpoint;
  if (to && new URL(to).hostname.endsWith('.push.apple.com')) await quiet(sw);
  return true;
}

/**
 * A page I look at is told only once the news is here: its own socket may be down, and it takes what is fetched
 * (client/roompush.ts, `news`).
 */
async function pushed(sw: PushScope, hint: string, deadline: number): Promise<void> {
  const nothing = async (): Promise<void> => { if (!(await looking(sw))) await quiet(sw); };
  const setup = await setupNow();
  if (setup && !setup.on) return nothing(); // sent before the subscription ended
  const found = await Promise.all((setup?.pairs ?? []).map(async (pair) => ({ pair, at: await openHint(pair.textKey, pair.roomId, hint) })));
  const news = found.find((f): f is { pair: PushPair; at: number } => f.at !== null);
  // Nothing here opens it: storage the browser threw away, say. Something came, and that is all there is to say.
  if (!setup || !news) { if (!(await looking(sw))) await show(sw, 'private', null, { at: Date.now() }); return; }
  const { pair, at } = news;
  if (setup.muted.includes(pair.friend.publicKey)) return nothing(); // sent before their app heard of it

  let missing = false;
  try { missing = !(await fetchNews(pair, at, deadline)); } catch (e) { missing = true; console.warn('conversation not fetched', e instanceof Error ? e.name : e); }
  const lines = await unread(pair);
  // Read or deleted meanwhile, in the app or by its writer: what was shown of it goes too.
  if (!lines.length && !missing) {
    for (const n of await sw.registration.getNotifications({ tag: pair.roomId })) n.close();
    return nothing();
  }
  // All of that took a while: whether I look at the app, and what it may show, as they are now.
  if (await looking(sw)) return;
  const now = await setupNow();
  const still = now?.pairs.find((p) => p.roomId === pair.roomId);
  if (!now?.on || !still || now.muted.includes(still.friend.publicKey)) return quiet(sw);
  await show(sw, now.preview, still.friend, { at: Math.max(at, lines.at(-1)?.at ?? 0) }, { lines, missing, tag: pair.roomId });
}

/** Gets everything up to `at` that neither the app nor an earlier push has. Whether it is all here then. */
async function fetchNews(pair: PushPair, at: number, deadline: number): Promise<boolean> {
  const inbox: `pushInbox:${string}` = `pushInbox:${pair.roomId}`;
  const place = parsePushPlace(await idbGet<unknown>(`pushPlace:${pair.roomId}`));
  if (!place) return false; // the app has not said from where
  const box = parsePushInbox(await idbGet<unknown>(inbox));
  const covered = Math.max(place.synced, box && box.since <= place.synced ? box.upTo : 0);
  // Another text may share the time everything is here up to; read up to then, it counts as read.
  if (at < covered || (at === covered && at <= place.read)) return true;
  const keys = await idbGet<CryptoKeyPair>(`pairIdentity:${pair.friend.publicKey}`);
  if (!keys) return false;
  const publicKeyRaw = new Uint8Array(await crypto.subtle.exportKey('raw', keys.publicKey));
  let since = syncSince(covered || null, place.from);
  let clock = 0;
  for (let page = 0; page < PAGES; page++) {
    if (page) await wait(PUSH_SYNC_EVERY_MS + 100);
    const ask = async (): Promise<Response> => {
      const left = deadline - Date.now();
      if (left <= 0) throw new Error('out of time');
      return fetch('/push/sync', { method: 'POST', signal: AbortSignal.timeout(left), body: JSON.stringify(await pushSyncBody({ roomId: pair.roomId, authKey: pair.authKey, publicKeyRaw, privateKey: keys.privateKey, at: Date.now() + clock, since })) });
    };
    let res = await ask();
    if (res.status === 401) { clock = ((await res.json()) as { now: number }).now - Date.now(); res = await ask(); }
    if (!res.ok) throw new Error(`sync ${res.status}`);
    const got = (await res.json()) as PushSynced;
    const from = since;
    // The app may have cleared the conversation meanwhile, and what is from before that stays gone.
    await idbUpdate(inbox, (was, now) => {
      const start = parsePushPlace(now)?.from;
      if (start === undefined) return was;
      const next = addToInbox(parsePushInbox(was), from, got, Date.now());
      return { ...next, entries: next.entries.filter((e) => e.at > start) };
    }, `pushPlace:${pair.roomId}`);
    if (!got.more || got.upTo > at) return true;
    since = got.upTo - 1;
  }
  return false;
}

/** The friend's lines not read yet: what the app has, and what waits for it in the inbox. */
async function unread(pair: PushPair): Promise<StoredText[]> {
  const [history, changed, box, keys] = await Promise.all([
    idbGet<unknown>(`history:${pair.roomId}`), idbGet<unknown>(`changes:${pair.roomId}`), idbGet<unknown>(`pushInbox:${pair.roomId}`), idbGet<CryptoKeyPair>(`pairIdentity:${pair.friend.publicKey}`),
  ]);
  if (!keys) return [];
  const mine = toBase64Url(new Uint8Array(await crypto.subtle.exportKey('raw', keys.publicKey)));
  const changes = new Map<string, StoredChange>();
  const lay = (c: StoredChange): void => { const next = mergeChange(changes.get(c.on), c); if (next) changes.set(c.on, next); };
  for (const c of IDB['changes:<roomId>'].parse(changed)) lay(c);
  const lines = [...IDB['history:<roomId>'].parse(history)];
  const held = new Set(lines.map(lineKey));
  await Promise.all((parsePushInbox(box)?.entries ?? []).map(async (e: KeptEntry | KeptChange) => {
    if (e.from.publicKey === mine) return;
    const where = { key: pair.textKey, roomId: pair.roomId, id: e.id, from: e.from.publicKey, sealed: e.sealed };
    if (e.t === 'change') {
      const o = await openChange(where);
      if (o.ok) lay({ on: `${e.from.publicKey}:${o.change.on}`, text: o.change.text, at: o.change.at, kept: e.at });
      return;
    }
    const o = e.t === 'sealed' ? await openText(where) : e.t === 'file' ? await openFile(where) : null;
    if (!o?.ok) return;
    // By the key they go by there, as the history has it.
    const line: StoredText = { from: { ...pair.friend, publicKey: e.from.publicKey }, text: 'text' in o ? o.text : '', at: e.at, id: e.id, ...('file' in o ? { file: o.file } : {}) };
    if (!held.has(lineKey(line))) lines.push(line);
  }));
  // Last, right before it is shown: read or cleared up to a moment ago.
  const place: PushPlace = parsePushPlace(await idbGet<unknown>(`pushPlace:${pair.roomId}`)) ?? { synced: 0, from: 0, read: 0 };
  // The Room's clock, as near as it is known here: my own may be off.
  const fetched = parsePushInbox(box);
  const now = Math.max(place.synced, fetched ? Date.now() - fetched.ahead : 0);
  return unreadLines({ lines, changes, mine, after: Math.max(place.read, place.from), now });
}

async function show(sw: PushScope, preview: PushPreview, friend: Identity | null, data: NoteData, of?: { lines: readonly StoredText[]; missing: boolean; tag: string }): Promise<void> {
  const tag = of?.tag ?? ANY_NOTE;
  const { title, body } = noteOf({ preview: friend ? preview : 'private', friend: friend?.name ?? '', unread: of?.lines ?? [], missing: of?.missing ?? true });
  const before = await sw.registration.getNotifications({ tag }).catch(() => []);
  // The one shown is of the same messages: made anew without a sound.
  const known = before.some((n) => ((n.data as NoteData | null)?.at ?? 0) >= data.at);
  // `renotify` is missing from TypeScript's options; Safari and Firefox pass over it.
  const options: NotificationOptions & { renotify: boolean } = { body, tag, icon: '/icon-192.png', data: friend ? { ...data, friend } : data, renotify: !known, silent: known ? true : null };
  await sw.registration.showNotification(title, options);
}

/** A push with nothing to say. A browser wants something shown for each all the same: a notification without a sound, gone at once. */
async function quiet(sw: PushScope): Promise<void> {
  const tag = 'nothing-new';
  await sw.registration.showNotification('Dave', { body: 'Nothing new', tag, silent: true, icon: '/icon-192.png' });
  for (const n of await sw.registration.getNotifications({ tag })) n.close();
}

/** A notification tapped: its conversation is left for a page to open (client/push.ts, `takeOpen`), the one there is or a new one. */
export async function onNoteClick(sw: PushScope, note: Notification): Promise<void> {
  note.close();
  const { friend } = (note.data ?? {}) as Partial<NoteData>;
  // Before the page is looked for: a new one may read it as its first thing. Should the write fail, dave opens all the same.
  if (friend) await idbSet('pushOpen', { friend, at: Date.now() } satisfies PushOpen).catch(() => {});
  const pages = await pagesOf(sw);
  const answers = await Promise.all(pages.map((p) => tell(p, 'opened')));
  // The page dave runs in; one that gives no answer may be it, frozen, and wakes as it is shown.
  const page = pages[answers.indexOf(true)] ?? pages[answers.indexOf(null)] ?? pages[0];
  if (!page) { await sw.clients.openWindow('/'); return; }
  await page.focus().catch(() => sw.clients.openWindow('/'));
}
