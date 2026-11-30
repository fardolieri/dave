import { createSignal, untrack } from 'solid-js';
import posthog from './posthog';

/**
 * New versions (ticket 33). A deploy changes /sw.js (client/sw.ts); the browser installs the new service worker beside
 * the running one, where it waits. `updateReady` is then true and the update bar asks for a reload until it gets one:
 * nothing reloads on its own. The click lets the new one take over and reloads that tab only. Only the tab that runs the
 * app shows the bar (ticket 25); a tab waiting behind it keeps its old version and gets the bar if it takes over.
 * Reloading every tab at once would race them for the tab lock, and a waiting tab could end up with the app, or even
 * Rejoin the call, instead of the tab that was in it.
 * A version found as the app opens is no reason to ask (ticket 36): see `opening`.
 * The browser suite stages a deploy at the preview server (vite.config.ts, `e2eServer`) and asks for the check itself
 * through `navigator.serviceWorker`; nothing here is for tests.
 */
const CHECK_MS = 5 * 60 * 1000;
/** Tells the waiting service worker to take over; the same string is in sw.ts. */
const SKIP_WAITING = 'skip-waiting';
/** What the installing service worker sends about its download; the same string is in sw.ts. */
const PROGRESS = 'install-progress';
/** How long the bar's Reload waits for the new worker to take over before reloading anyway (ticket 33). */
const TAKE_OVER_FALLBACK_MS = 5000;
/**
 * The same wait for the opening update (ticket 36). Chromium holds the activation back while the version before still
 * counts as busy from serving the page load, and checks again only at a navigation: right after a load controllerchange
 * came half the time, and otherwise only with the reload, which 5 s made a page held for 5 s. A reload from 500 ms after
 * the load on was always served by the new version (2026-10-01, measured on the preview server). One too early is
 * served by the old one, whose opening check takes the waiting version once more (`OPEN_TAKES`).
 */
const OPEN_TAKE_OVER_FALLBACK_MS = 1000;
/** At most this many opening updates taken in a row within `OPEN_FREEZE_MS` of each other; past that the bar asks. */
const OPEN_TAKES = 2;
const TAKEN_KEY = 'dave.update-taken';
/** The ms from the load to the last take, for `update_taken_on_open`: the page that takes it loads no PostHog, the next one tells. */
const TAKEN_MS_KEY = 'dave.update-taken-ms';
/**
 * How long, from the page load, the opening check may take before the app goes on without its answer: the rooms wait for
 * it (Daniel, 2026-10-01, then 1.5 s; 5 s since 2026-10-16). "Nothing new" comes within 0.1 to 0.8 s of the app's start, the same bytes being found as soon
 * as they are fetched. A new version is said only once the browser has started its worker, and on a phone, or in Brave
 * restoring its tabs, that was 2 to 4 s after the load: the 1.5 s this was at ended those openings first, and the bar
 * asked (report of 2026-10-16, read from the session recordings). It is this long only with a new version, or a slow
 * answer or none.
 */
const OPEN_CHECK_MS = 5000;
/** How long, from the page load, the app may stay frozen for a new version (Daniel, 2026-10-01). */
export const OPEN_FREEZE_MS = 10_000;

/**
 * The update the app looks for as it opens (ticket 36). A page a service worker already serves asks for a newer
 * version at once (`checking`). One found then, or one installed and waiting from before, is downloaded while the app
 * is held (`downloading`: the rooms do not connect yet, so no friends show and nothing can be joined or sent), and once
 * installed it takes over and the page reloads by itself: nothing is lost in a page just opened. Anything else ends it
 * (`over`): no new version, no answer in time, a download past `OPEN_FREEZE_MS` (it goes on, under the line) or failed,
 * or this tab waiting behind another (ticket 25), which is not the one to reload.
 */
export type Opening = 'checking' | 'downloading' | 'over';
const [opening, setOpening] = createSignal<Opening>('over');
/** The app waits for the opening update: the rooms do not connect, nothing is joined, rejoined or sent. */
export const holding = (): boolean => opening() !== 'over';
/**
 * A new version downloading, however it was found: at the opening or by a later check. Bytes so far of the bytes it
 * downloads, both 0 until its first report. Shown as the line at the top (Notices.tsx); kept full once installed for the
 * opening update, whose reload follows, and gone once installed otherwise, when the bar asks.
 */
const [download, setDownload] = createSignal<{ done: number; total: number } | null>(null);
export const downloadProgress = download;
/** The worker whose progress the line shows, from `updatefound` to `installed` or `redundant`. */
let incoming: ServiceWorker | null = null;
/** Whether this tab runs the app, once the tab lock has said (App.tsx). */
let runsApp: boolean | undefined;
/** The opening update is installed and only waits for this tab to be the one that runs the app. */
let installed = false;

const [ready, setReady] = createSignal(false);
export const updateReady = ready;
let registration: ServiceWorkerRegistration | undefined;
/** This tab's Reload was clicked: the new service worker taking over is the moment to reload. */
let applying = false;
let offered = false;

/** The bar is on screen (Notices.tsx): counted once per page, and not for a tab that only learned of the version. */
export function noteOffered(): void {
  if (offered) return;
  offered = true;
  posthog.capture('update_offered');
}

/** Told by App.tsx once the tab lock has settled: only the tab that runs the app reloads for the opening update. */
export function tabSettled(held: boolean): void {
  runsApp = held;
  if (!held) endOpening();
  else if (installed) takeOpeningUpdate();
}

/**
 * Plain mirror of `holding()`, for `whenOpened`, which index.tsx calls right after `watchForUpdates`: a signal read
 * right after its write still gives the value before it (Solid applies writes in a batch).
 */
let holdingNow = false;
/** Waiting for `whenOpened`. */
const openedWaiters: Array<() => void> = [];
/** Resolves once the opening update is over and this page stays; never for a page that takes it, which reloads. */
export const whenOpened = (): Promise<void> => (!holdingNow ? Promise.resolve() : new Promise<void>((r) => { openedWaiters.push(() => r()); }));

function endOpening(): void {
  if (!holdingNow) return;
  holdingNow = false;
  setOpening('over');
  try {
    const ms = sessionStorage.getItem(TAKEN_MS_KEY);
    sessionStorage.removeItem(TAKEN_MS_KEY);
    if (ms !== null) posthog.capture('update_taken_on_open', { ms: Number(ms) });
  } catch { /* storage blocked */ }
  for (const w of openedWaiters.splice(0)) w();
  // Installed meanwhile but not taken (this tab waits behind another, or took it too often): its full line goes, and
  // the bar asks, once this tab runs the app.
  if (installed) { installed = false; setDownload(null); }
  if (registration?.waiting) setReady(true);
}

function takeOpeningUpdate(): void {
  if (untrack(opening) === 'over' || applying) return;
  // Each take is a reload; should they keep landing on the old version, stop and let the bar ask instead of looping.
  const now = Date.now();
  let recent: number[] = [];
  try { recent = (JSON.parse(sessionStorage.getItem(TAKEN_KEY) ?? '[]') as number[]).filter((t) => now - t < OPEN_FREEZE_MS); } catch { /* storage blocked */ }
  if (recent.length >= OPEN_TAKES) { posthog.capture('update_on_open_gave_up'); endOpening(); return; }
  try { sessionStorage.setItem(TAKEN_KEY, JSON.stringify([...recent, now])); } catch { /* storage blocked */ }
  try { sessionStorage.setItem(TAKEN_MS_KEY, String(Math.round(performance.now()))); } catch { /* storage blocked */ }
  takeOver(OPEN_TAKE_OVER_FALLBACK_MS);
}

/** Registers the service worker and watches for a newer one: at start, every few minutes, and when the page comes back into view. */
export function watchForUpdates(): void {
  // The dev server has no service worker: it would serve stale modules past Vite's own reloading.
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  const container = navigator.serviceWorker;
  // The first visit has nothing older to be frozen in; every later page load starts on the version it has, and asks.
  if (container.controller) {
    setOpening('checking');
    holdingNow = true;
    // Counted from the page load: registering can wait behind the browser's own check, which may be the slow one.
    setTimeout(() => { if (opening() === 'checking') endOpening(); }, Math.max(0, OPEN_CHECK_MS - performance.now()));
    setTimeout(() => {
      if (installed || opening() === 'over') return;
      if (opening() === 'downloading') posthog.capture('update_on_open_too_slow');
      endOpening();
    }, Math.max(0, OPEN_FREEZE_MS - performance.now()));
  }
  container.addEventListener('message', (e: MessageEvent) => {
    const m = e.data as { type?: string; done?: number; total?: number } | null;
    if (m?.type === PROGRESS && incoming) setDownload({ done: m.done ?? 0, total: m.total ?? 0 });
  });
  container.startMessages();
  // The first service worker takes over a page nobody controlled, and that is no update. A later change is one: this
  // tab's Reload (reload now), or another tab's (this one now runs behind the service worker, so it asks for a reload).
  let controlled = container.controller !== null;
  container.addEventListener('controllerchange', () => {
    if (applying) location.reload();
    else if (controlled) setReady(true);
    controlled = true;
  });
  const watch = (reg: ServiceWorkerRegistration | undefined) => {
    if (!reg || registration) return;
    registration = reg;
    const offerWaiting = () => {
      if (!reg.waiting || !container.controller) return;
      if (opening() === 'over') { setReady(true); return; }
      // Found as the app opened: taken, not offered. The line stays, full, until the reload.
      installed = true;
      setDownload({ done: 1, total: 1 });
      if (runsApp) takeOpeningUpdate();
    };
    const downloading = (worker: ServiceWorker | null) => {
      // The first install, into a page nobody controlled, caches the app; it is no new version and shows nothing.
      if (!worker || !container.controller) return;
      incoming = worker;
      setDownload({ done: 0, total: 0 });
      if (opening() === 'checking') setOpening('downloading');
      worker.addEventListener('statechange', () => {
        if (worker.state !== 'installed' && worker.state !== 'redundant') return;
        const current = incoming === worker;
        if (current) incoming = null;
        if (worker.state === 'installed') { offerWaiting(); if (!installed) setDownload(null); return; }
        if (!current) return; // replaced by a newer one, which the line now follows
        // The download failed: the line goes, and the next check retries.
        setDownload(null);
        if (!installed) endOpening();
      });
    };
    offerWaiting();
    downloading(reg.installing); // the browser's own check at the page load may have found it already
    reg.addEventListener('updatefound', () => downloading(reg.installing));
    if (opening() === 'checking') {
      void reg.update().catch(() => {}).then(() => {
        if (opening() === 'checking' && !reg.installing && !reg.waiting) endOpening(); // nothing new
      });
    }
    const check = () => { reg.update().catch(() => {}); }; // offline, or the server down: the next check tries again
    setInterval(check, CHECK_MS);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check(); });
    window.addEventListener('online', check);
  };
  // A page already served has its registration at once. `register()` waits behind any install under way, the browser's
  // own check at a navigation included (Firefox starts it before the page asks): a big download kept it from resolving
  // past the opening check's time (1.5 s then), and the opening ended with no line, then the bar asked (ticket 44).
  // A register() that fails may say so before that registration is found: only with none at all does the opening end.
  const had = container.controller ? container.getRegistration().then(watch, () => {}) : Promise.resolve();
  container.register('/sw.js').then(watch, (e: unknown) => {
    console.warn('service worker not registered', e);
    void had.then(() => { if (!registration) endOpening(); });
  });
}

/** The update bar's Reload. A reload in a call rejoins it (ticket 24). */
export function applyUpdate(): void {
  posthog.capture('update_applied');
  takeOver(TAKE_OVER_FALLBACK_MS);
}

/** Lets the waiting version take over and reloads this tab on it. */
function takeOver(fallbackMs: number): void {
  const waiting = registration?.waiting;
  // None waiting: another tab's Reload already made the new version the running one, and this tab only has to load it.
  if (!waiting) { location.reload(); return; }
  applying = true;
  waiting.postMessage(SKIP_WAITING);
  // controllerchange reloads; should it not come soon, the reload still happens, and the new worker takes over at it.
  setTimeout(() => location.reload(), fallbackMs);
}
