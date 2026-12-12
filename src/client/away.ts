/**
 * Tells PostHog what a time hidden did to the page (core/away.ts): `page_back` once the page has been shown again for
 * SETTLE_MS, or as it goes again, and `page_discarded` from a page the browser threw away while hidden and loaded again.
 * One workspace at a time gives what the page holds (`watchAway`); the room and the call tell their losses (`awayLost`).
 */
import { AWAY_MIN_MS, SETTLE_MS, backProps, cameBack, froze, goneAway, offline, online, ran, resumed, settle, type Away, type Back, type Snapshot } from '../core/away';
import { exposeHooks } from './hooks';
import posthog from './posthog';

/** sessionStorage: `Kept`, below. */
const AWAY_KEY = 'dave.away';
/** How often a hidden page notes that it runs: the stretches it did not are told in `longest_stall_ms`. */
const RAN_EVERY_MS = 5_000;
/** How often the minute after the page is shown looks at what came back. */
const SETTLE_EVERY_MS = 1_000;

const nobody: Snapshot = { rooms: 0, roomsIn: 0, inCall: false, peers: 0, peersUp: 0, network: null };
let holds: () => Omit<Snapshot, 'network'> = () => nobody;
const network = (): string | null => (navigator as Navigator & { connection?: { type?: string } }).connection?.type ?? null;
const snapshot = (): Snapshot => ({ ...holds(), network: network() });

/** The time hidden under way, and the one shown again whose minute after is still watched. */
let away: Away | null = null;
let back: Back | null = null;
let ranTimer: ReturnType<typeof setInterval> | undefined;
let settleTimer: ReturnType<typeof setInterval> | undefined;

/** The page's hooks for a test: how short a time hidden counts, and how long the minute after lasts. */
const hook = (name: '__daveAwayMinMs' | '__daveSettleMs', fallback: number): number =>
  (exposeHooks && (window as unknown as Record<string, number | undefined>)[name]) || fallback;

/** One of the page's sockets to a Room lost, or one of my call's connections to a friend. */
export function awayLost(what: 'socket' | 'peer'): void {
  const counts = (n: { socketsLost: number; peersLost: number }) => { if (what === 'socket') n.socketsLost++; else n.peersLost++; };
  if (away) counts(away);
  else if (back) { if (what === 'socket') back.socketsLostAfter++; else back.peersLostAfter++; }
}

/** What the page holds, given by the workspace on screen, for as long as it is: returns the way to stop. */
export function watchAway(given: () => Omit<Snapshot, 'network'>): () => void {
  holds = given;
  return () => { if (holds === given) holds = () => nobody; };
}

function tell(): void {
  clearInterval(settleTimer);
  if (back) {
    const props = { ...backProps(back, Date.now()), ...where() };
    posthog.capture('page_back', props);
    // For a probe on a phone, which sends nothing to PostHog: what was told, in the page.
    if (exposeHooks) ((window as unknown as { __davePageBack?: unknown[] }).__davePageBack ??= []).push(props);
  }
  back = null;
}

const where = () => ({ standalone: matchMedia('(display-mode: standalone)').matches, touch: matchMedia('(pointer: coarse)').matches });

/** What `page_discarded` will tell, until the page has opened (`whenOpened`): one that takes an update first reloads. */
type Discarded = { hidden_ms: number | null; in_call: boolean };
let discarded: Discarded | null = null;
/** `dave.away`: when the time hidden under way began, and a `page_discarded` not told yet. Kept by the tab across a reload. */
type Kept = { at?: number; inCall?: boolean; discarded?: Discarded };
function keep(): void {
  const kept: Kept = { ...(away ? { at: away.hiddenWall, inCall: away.at.inCall } : {}), ...(discarded ? { discarded } : {}) };
  try {
    if (Object.keys(kept).length) sessionStorage.setItem(AWAY_KEY, JSON.stringify(kept));
    else sessionStorage.removeItem(AWAY_KEY);
  } catch { /* storage blocked */ }
}

function hidden(): void {
  tell(); // shown again for less than the minute: what it saw is told now
  const a = goneAway(Date.now(), performance.now(), snapshot(), navigator.onLine);
  away = a;
  ranTimer = setInterval(() => ran(a, Date.now()), RAN_EVERY_MS);
  const battery = (navigator as Navigator & { getBattery?: () => Promise<{ charging: boolean }> }).getBattery;
  battery?.call(navigator).then((b) => { a.charging = b.charging; }, () => {});
  keep();
}

function shown(): void {
  clearInterval(ranTimer);
  const a = away;
  away = null;
  keep();
  if (!a) return;
  const b = cameBack(a, Date.now(), performance.now(), snapshot(), hook('__daveAwayMinMs', AWAY_MIN_MS));
  if (!b) return;
  back = b;
  const until = b.shownWall + hook('__daveSettleMs', SETTLE_MS);
  settleTimer = setInterval(() => {
    const wall = Date.now();
    settle(b, wall, snapshot());
    if (wall >= until) tell();
  }, SETTLE_EVERY_MS);
}

/**
 * Tells `page_discarded`, if this page is one the browser discarded, or the one after it took an update. Called once the
 * page has opened (index.tsx, `whenOpened`, after `watchForUpdates`): before, a reload for an update would lose it.
 */
export function tellDiscarded(): void {
  if (!discarded) return;
  posthog.capture('page_discarded', { ...discarded, ...where() });
  discarded = null;
  keep();
}

if (typeof document !== 'undefined') {
  // A page the browser discarded while hidden, to save memory, and loaded again as it was shown. Its sessionStorage is
  // kept, and with it when the time hidden began; read before this page's own time hidden, if it opens hidden, is noted.
  // Told once the page has opened (`tellDiscarded`): one that takes an update as it opens reloads first, and its next page tells it.
  let was: Kept | null = null;
  try { was = JSON.parse(sessionStorage.getItem(AWAY_KEY) ?? 'null') as Kept | null; } catch { /* storage blocked, or not ours */ }
  if (was?.discarded) discarded = was.discarded;
  else if ((document as Document & { wasDiscarded?: boolean }).wasDiscarded) {
    discarded = { hidden_ms: typeof was?.at === 'number' ? Date.now() - was.at : null, in_call: was?.inCall === true };
  }
  keep();

  // On the window, capturing: before posthog.ts's own listeners, which hand what is held to the SDK as the page is hidden
  // or goes, so a `page_back` told then goes with it.
  addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') hidden(); else shown(); }, { capture: true });
  addEventListener('pagehide', tell, { capture: true }); // the page goes (closed, reloaded) in the minute after it was shown
  // Chrome's page lifecycle: a hidden page frozen (no timer, no task) and let go on.
  document.addEventListener('freeze', () => { if (away) froze(away, Date.now()); });
  document.addEventListener('resume', () => { if (away) resumed(away, Date.now()); });
  addEventListener('offline', () => { if (away) offline(away, Date.now()); });
  addEventListener('online', () => { if (away) online(away, Date.now()); });
  if (document.visibilityState === 'hidden') hidden(); // opened in the background
}
