/**
 * Shared harness for the end-to-end suite. A test gets `crowd`, which opens friends: each friend is its own browser context
 * (own storage, so own identity key), seeded with rooms and a name the way the app stores them, and routed through a
 * WebSocket proxy we control. The proxy is the "server as an adversary" lever: it can cut the socket, refuse reconnects, or
 * rewrite and drop frames in either direction, which is how the suite checks claims such as "the server cannot sit in a call".
 *
 * Every friend's console warnings, errors and uncaught exceptions are collected and fail the test at the end unless the test
 * declared them expected with `friend.expectWarning(/.../)`. That includes the invariant watchdog's `[invariant] …` warnings
 * (quality ticket 04): a test in which the UI contradicted the call fails, unless it declared `friend.expectInvariant(kind)`.
 * The browser's own error for a room socket it could not open is excused when the app logged the room's recovery after it
 * (e2e/console.ts): if the app got over it, so does the test.
 */
import { randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { test as base, expect, type Browser, type BrowserContext, type Locator, type Page, type TestInfo, type WebSocketRoute } from '@playwright/test';
import type { BridgePayload } from '@solidjs/diagnostics/browser';
import { environmentNoise, launchOptions, originFor, type Autoplay, type Engine, type PulseDevices } from './browsers';
import { unexplained, type Recovery } from './console';

export { expect };

/** A fresh shared secret, so every test runs in rooms nobody else is in. Same shape as `newRoomSecret` in the app. */
export const newSecret = (): string => randomBytes(16).toString('base64url');

export type RoomSeed = { secret: string; name: string };

/**
 * A frame rewriter: return the frame (changed or not) to pass it on, or null to drop it. Frames are the JSON strings on the wire.
 * `pass` sends a frame on later, along the socket this one came on (nothing once that socket is closed): a frame held back
 * and let go, as a slow server would send it.
 */
export type Tamper = (frame: string, pass: (frame: string) => void) => string | null;

/** The WebSocket proxy between one friend and the server. */
export class Wire {
  private routes = new Set<{ page: WebSocketRoute; server: WebSocketRoute; closing: boolean; severed: boolean }>();
  private refusing = false;
  /** What a socket opened while the server is away (`cut`) is closed with: the server down, unless a test says otherwise. */
  refusal: { code: number; reason: string } = { code: 1011, reason: 'e2e: server down' };
  /** How many sockets were refused so. */
  refused = 0;
  /**
   * This many of the next sockets open and are never answered, as when the upgrade or the handshake hangs somewhere on the
   * way to the Room (nightly, ticket 48): no challenge comes, and nothing closes them.
   */
  unanswered = 0;
  /**
   * When more than 0: the page's sockets open one at a time, each this many ms after the one before it got through, as
   * Chromium opens a page's sockets to one host (RFC 6455 §4.1): a phone with many rooms, each upgrade slow on its link,
   * lets the last of them in many seconds after it asked (ticket 102). One the page gave up before its turn is skipped.
   */
  oneAtATime = 0;
  private queue: Promise<void> = Promise.resolve();
  /** Every socket the page opened, by its URL: refused, unanswered or let through. */
  readonly asked: string[] = [];
  /** Client to server. */
  up: Tamper | null = null;
  /** Server to client. */
  down: Tamper | null = null;
  /** Every frame seen, both directions, for assertions about what the server gets to see, with its socket's URL. */
  readonly log: Array<{ dir: 'up' | 'down'; frame: string; url: string }> = [];
  /**
   * Every socket's end: the side that closed it first, when, and how long the log was then (where it falls among the frames).
   * A server side closed with 1006 on a socket that was let in is the network dropping it (seen against nightly and the
   * previews, ticket 51), not the Room, which closes with a code of its own.
   */
  readonly closes: Array<{ side: 'page' | 'server'; code?: number; reason?: string; at: number; frames: number; url: string }> = [];
  /** Sockets open to the server right now. */
  get open(): number { return this.routes.size; }
  /** Whether the network dropped a socket (see `closes`) at or after this time (`Date.now()`). */
  droppedSince(at: number): boolean { return this.closes.some((c) => c.side === 'server' && c.code === 1006 && c.at >= at); }

  async attach(route: WebSocketRoute): Promise<void> {
    this.asked.push(route.url());
    if (this.refusing) { this.refused++; void route.close(this.refusal); return; }
    // Not connected to the server, the page's socket opens all the same (Playwright's mock) and hears nothing.
    if (this.unanswered > 0) { this.unanswered--; return; }
    if (this.oneAtATime > 0) {
      // The page's socket stays connecting until this handler returns or connects it (Playwright's mock).
      let closed = false;
      route.onClose(() => { closed = true; });
      const ms = this.oneAtATime;
      const turn = this.queue.then(() => (closed ? undefined : new Promise<void>((r) => setTimeout(r, ms))));
      this.queue = turn;
      await turn;
      if (closed) return;
    }
    const server = route.connectToServer();
    const pair = { page: route, server, closing: false, severed: false };
    this.routes.add(pair);
    // The socket to the server lives in the page (Playwright's routeWebSocket). Once one side closes, a frame still on its
    // way is lost with the connection, as on a real drop: written to the closing socket, it made Chromium log "WebSocket is
    // already in CLOSING or CLOSED state." in the friend's console, a line the app itself never causes (ticket 41).
    route.onMessage((m) => {
      const frame = typeof m === 'string' ? m : m.toString();
      this.log.push({ dir: 'up', frame, url: route.url() });
      if (pair.severed) return;
      const out = this.up ? this.up(frame, (f) => { if (!pair.closing) server.send(f); }) : frame;
      if (out !== null && !pair.closing) server.send(out);
    });
    server.onMessage((m) => {
      const frame = typeof m === 'string' ? m : m.toString();
      this.log.push({ dir: 'down', frame, url: route.url() });
      if (pair.severed) return;
      const out = this.down ? this.down(frame, (f) => { if (!pair.closing) route.send(f); }) : frame;
      if (out !== null) route.send(out);
      else this.heldOn.set(frame, route.url());
    });
    const ended = (side: 'page' | 'server', code?: number, reason?: string) => {
      // Each end of a severed socket closes on its own, unheard by the other: both are recorded.
      if (!pair.closing || pair.severed) this.closes.push({ side, code, reason, at: Date.now(), frames: this.log.length, url: route.url() });
    };
    // A severed socket's close reaches neither end either: each side finds out on its own.
    route.onClose((code, reason) => { ended('page', code, reason); pair.closing = true; this.routes.delete(pair); if (!pair.severed) void server.close({ code, reason }); });
    server.onClose((code, reason) => { ended('server', code, reason); pair.closing = true; this.routes.delete(pair); if (!pair.severed) void route.close({ code, reason }); });
  }

  /** The server goes away: open sockets close as if the connection dropped, and reconnects are refused until `restore`. */
  async cut(): Promise<void> {
    this.refusing = true;
    for (const pair of [...this.routes]) {
      // Before the first await: the server side is closing from here on, with the page's side still open a moment longer.
      pair.closing = true;
      await pair.server.close().catch(() => {});
      await pair.page.close({ code: 1011, reason: 'e2e: cut' }).catch(() => {});
    }
    this.routes.clear();
  }

  /**
   * The network cuts the open sockets without a word to either end, as in the field (ticket 54): from here on no frame and
   * no close crosses them. The Room keeps its side and writes into it until it closes it itself (a supersede, its silence
   * sweep), and the page's side stays open until the app gives it up. Unlike `cut`, new sockets get through.
   */
  sever(): void { for (const pair of this.routes) pair.severed = true; }

  restore(): void { this.refusing = false; }

  /**
   * The tab goes away and says so on its open sockets, as a closed tab does, and waits a moment for the Room to answer.
   * Closing the context alone left that to the browser: the socket to the server lives in the page, the route reports it
   * closed as the page goes, and the close sent on to the server then has no page left to go out from. Firefox at times
   * kept the socket open after its context closed, and the Room listed the friend until its sweep (ticket 59). A severed
   * socket stays severed: its tab dies unheard. Page JS can close with 1000, not with a tab's 1001. The page is not told,
   * as a tab on its way out is not, so the app does not reconnect in the moment left; nor would a reconnect get through.
   */
  async goAway(): Promise<void> {
    this.refusing = true;
    const open = [...this.routes].filter((p) => !p.severed && !p.closing);
    for (const pair of open) { pair.severed = true; await pair.server.close({ code: 1000, reason: 'e2e: tab closed' }).catch(() => {}); }
    for (let waited = 0; open.some((p) => this.routes.has(p)) && waited < 2_000; waited += 50) await new Promise((r) => setTimeout(r, 50));
  }

  /** The room each frame a `down` tamper held back came for, by its socket's URL: a browser has one per room and one per room of two (ADR 0011). */
  private readonly heldOn = new Map<string, string>();
  /**
   * Sends a frame to the page as if the server had: one a `down` tamper held back earlier on the open sockets to the room
   * it came for, the socket it came on or the one that replaced it; any other frame on every socket.
   */
  deliver(frame: string): void {
    const url = this.heldOn.get(frame);
    for (const { page } of this.routes) if (url === undefined || page.url() === url) page.send(frame);
  }

  /** Parsed frames of one type in one direction, as seen by the proxy (before tampering); `room`: on that room's sockets only. */
  frames<T = Record<string, unknown>>(dir: 'up' | 'down', t?: string, room?: string): T[] {
    return this.log.filter((l) => l.dir === dir && (room === undefined || new URL(l.url).pathname === `/ws/${room}`)).map((l) => { try { return JSON.parse(l.frame) as T & { t?: string }; } catch { return null; } })
      .filter((m): m is T & { t?: string } => m !== null && (t === undefined || m.t === t));
  }
}

/**
 * Messages that come with ordinary churn once there is real latency (seen against nightly), not with a fault:
 * - the server turns down signaling to a friend who has just left presence (leave, reload, dropped socket, rejoin)
 * - the browser reports a socket that a reload or take-over closed while it was still connecting
 * Anything else a test provokes on purpose it declares itself with `expectWarning`.
 */
const KNOWN_HARMLESS: RegExp[] = [
  /dropped signal that participant is not in the call/,
  /WebSocket is closed before the connection is established/, // Chromium
  /can’t establish a connection to the server at wss?:|was interrupted while the page was loading/, // Firefox (ws: on a local build)
];

export type FriendOptions = {
  rooms: RoomSeed[];
  /** Display name, pre-seeded so the page skips the name form. Omit to land on the first-visit form. */
  name?: string | null;
  /** Join calls muted. */
  muted?: boolean;
  viewport?: { width: number; height: number };
  /** A phone's pixel density for screenshots; default 1. */
  deviceScaleFactor?: number;
  /** A touch screen, as a phone's: CSS takes the pointer as coarse. */
  hasTouch?: boolean;
  /** Run this friend in another engine than the test's project, e.g. a Chromium sharer for a Firefox viewer. */
  engine?: Engine;
  /** Autoplay policy of this friend's browser; `blocked` is Brave's and Firefox's "Block" setting. Default: allowed. */
  autoplay?: Autoplay;
  /** A browser of its own on these PulseAudio devices instead of the fake ones (scripts/latency/). */
  pulse?: PulseDevices;
  /** Profile picture, one emoji, pre-seeded like the name. */
  picture?: string;
  /** Look like a normal browser, not "HeadlessChrome" or webdriver: posthog-js drops every event from what it takes for a bot. */
  plainUserAgent?: boolean;
  /** This browser's answer to the PostHog question (ticket 32); null leaves it unasked, so the notice shows. Default: on. */
  telemetry?: 'on' | 'off' | null;
  /** Not asked about notifications yet (ADR 0017): opening a conversation asks, on a server that sends them. Default: "Not now". */
  unaskedNotes?: boolean;
  /** Records this friend's pages as video into this folder, at the viewport's size (CSS pixels: the screencast ignores the density). For showing a change, not for asserting. */
  video?: string;
  /**
   * Holds this friend's share video to a trickle for its first `ms` after a viewer asks for it (1 frame a second, a
   * quarter of the size, 30 kbps), then lets it go as the app set it. What Chromium's own bandwidth estimate can do to a
   * share that starts right after its connection came up: 30 to 75 kbps for about 2.3 s, seen with a Firefox viewer
   * against nightly (ticket 46).
   */
  slowShareStart?: number;
};

export class Friend {
  readonly wire = new Wire();
  private expected: RegExp[] = [...KNOWN_HARMLESS];
  readonly problems: string[] = [];
  /** Solid's own diagnostics in this friend's console (`[CODE] …`), kept apart from the problems in a Solid development build. */
  readonly solid: string[] = [];
  /** The app's `[recovered]` lines: a room let in again, and how many problems were logged before it. */
  private readonly recoveries: Recovery[] = [];
  /** Console arguments still being read out (see `watch`); settled before the problems are judged. */
  private reading: Promise<void>[] = [];
  /** URLs of the PostHog requests this friend's pages made (answered locally, never sent). */
  readonly posthog: string[] = [];
  page!: Page;
  context!: BrowserContext;

  constructor(readonly name: string, private readonly options: FriendOptions) {}

  async launch(browser: Browser, engine: Engine): Promise<void> {
    const baseURL = originFor(engine);
    this.expected.push(...environmentNoise(engine), ...(SOLID_DEV ? SOLID_ALLOWED : []));
    const probe = this.options.plainUserAgent ? await browser.newPage() : null;
    const userAgent = probe ? (await probe.evaluate(() => navigator.userAgent)).replace('HeadlessChrome', 'Chrome') : undefined;
    await probe?.close();
    // Contexts made by hand do not inherit the config's `use`, so the target URL is passed on explicitly.
    this.context = await browser.newContext({ baseURL, viewport: this.options.viewport ?? { width: 1200, height: 800 }, ...(this.options.deviceScaleFactor ? { deviceScaleFactor: this.options.deviceScaleFactor } : {}), ...(this.options.hasTouch ? { hasTouch: true } : {}), ...(userAgent ? { userAgent } : {}), ...(this.options.video ? { recordVideo: { dir: this.options.video, size: this.options.viewport ?? { width: 1200, height: 800 } } } : {}) });
    // Nothing goes to PostHog from a test: answer its requests locally so the SDK stays quiet and nothing is recorded.
    // What would have gone is kept, so a test can check that an event was sent. The app sends through its own Worker
    // (`/diag/`, worker/posthog.ts); a request straight to posthog.com is caught too, so a test can tell it happened.
    await this.context.route(/posthog\.com|\/diag\//, (r) => { this.posthog.push(r.request().url()); return r.fulfill({ status: 200, contentType: 'application/json', body: '{}' }); });
    // The wire's socket to the server is the browser's own, inside Playwright's mock. A frame the page sends just as the
    // server closes that socket reaches it while it is closing, the close not yet passed on to the page: Chromium then
    // logs "WebSocket is already in CLOSING or CLOSED state." in the friend's console, which fails the test (ticket 95: a
    // slow Room on a preview closed a handshake it had given up). The app's own socket never sends so: it sends only while
    // open, and the close comes to it at once. So the browser's socket drops such a frame without a word, as the spec has
    // it; only the line is Chromium's. Before the route: Playwright puts its mock in the page with the first one, and this
    // has to find the browser's own WebSocket there.
    await this.context.addInitScript(() => {
      const send = WebSocket.prototype.send;
      WebSocket.prototype.send = function (this: WebSocket, data) { if (this.readyState === WebSocket.OPEN || this.readyState === WebSocket.CONNECTING) send.call(this, data); };
    });
    await this.context.routeWebSocket(/\/ws\//, (ws) => this.wire.attach(ws));
    // posthog-js also takes navigator.webdriver (set by Playwright) and a "HeadlessChrome" brand in userAgentData for a bot.
    if (this.options.plainUserAgent) {
      await this.context.addInitScript(() => {
        Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false });
        Object.defineProperty(Navigator.prototype, 'userAgentData', { get: () => undefined });
      });
    }
    // Seed storage once per context, before the app reads it. Later reloads keep whatever the app changed.
    await this.context.addInitScript((seed) => {
      if (localStorage.getItem('dave.e2e-seeded')) return;
      localStorage.setItem('dave.e2e-seeded', '1');
      localStorage.setItem('dave.test', 'true');
      localStorage.setItem('dave.rooms', JSON.stringify(seed.rooms.map((r, i) => ({ ...r, addedAt: Date.now() + i }))));
      if (seed.rooms[0]) localStorage.setItem('dave.room', seed.rooms[0].secret);
      if (seed.name) localStorage.setItem('dave.name', seed.name);
      if (seed.muted) localStorage.setItem('dave.muted', 'true');
      if (seed.picture) localStorage.setItem('dave.picture', seed.picture);
      if (seed.telemetry) localStorage.setItem('dave.telemetry', seed.telemetry);
      if (seed.pushAsked) localStorage.setItem('dave.pushAsked', 'true');
    }, { pushAsked: !this.options.unaskedNotes, telemetry: this.options.telemetry === undefined ? 'on' : this.options.telemetry, rooms: this.options.rooms, name: this.options.name === undefined ? this.name : this.options.name, muted: !!this.options.muted, picture: this.options.picture ?? null });
    // Solid's diagnostics say what went wrong but not where: each gets the stack it was warned from, read against the build's
    // source maps afterwards.
    if (SOLID_DEV) {
      await this.context.addInitScript(() => {
        const warn = console.warn;
        console.warn = (...a: unknown[]) => warn(...(typeof a[0] === 'string' && /^\[[A-Z_]+\] /.test(a[0]) ? [`${a[0]}\n${new Error().stack?.split('\n').filter((l) => l !== 'Error').slice(1, 15).join('\n')}`, ...a.slice(1)] : a));
      });
    }
    // Bonk's tests play on the floe it always was, with no hole in it, unless a test of its maps says otherwise
    // (client/bonk.ts, `__daveArena`): a pillar, a slope or a hole opening now and then would move the balls they move.
    await this.context.addInitScript(() => { (window as unknown as { __daveArena: unknown }).__daveArena = { map: 'floe', hole: false }; });
    // Every oscillator a page starts is recorded as "type Hz", so a test can tell which cue played (ticket 23).
    await this.context.addInitScript(() => {
      const played: string[] = [];
      (window as unknown as { __cuesPlayed: string[] }).__cuesPlayed = played;
      const start = OscillatorNode.prototype.start;
      OscillatorNode.prototype.start = function (this: OscillatorNode, ...a: [number?]) { played.push(`${this.type} ${Math.round(this.frequency.value)}`); return start.apply(this, a); };
    });
    if (this.options.slowShareStart) {
      await this.context.addInitScript((ms) => {
        const set = RTCRtpSender.prototype.setParameters;
        /** What the app asked of each held sender, applied once the hold ends. */
        const asked = new Map<RTCRtpSender, RTCRtpEncodingParameters>();
        let until = 0;
        const release = (s: RTCRtpSender, a: RTCRtpEncodingParameters) => {
          const p = s.getParameters();
          if (!p.encodings?.[0]) return; // the share or the connection is gone
          Object.assign(p.encodings[0], a);
          // The app's own call may be under way; any other error means the sender is closed.
          set.call(s, p).catch((e: DOMException) => { if (e.name === 'InvalidModificationError') setTimeout(() => release(s, a), 100); });
        };
        RTCRtpSender.prototype.setParameters = function (this: RTCRtpSender, p: RTCRtpSendParameters, ...rest: unknown[]) {
          const e = p.encodings?.[0];
          if (this.track?.kind === 'video' && e?.active) {
            if (!until) {
              until = Date.now() + ms;
              setTimeout(() => { for (const [s, a] of asked) release(s, a); asked.clear(); }, ms);
            }
            if (Date.now() < until) {
              asked.set(this, { maxBitrate: e.maxBitrate, maxFramerate: e.maxFramerate, scaleResolutionDownBy: e.scaleResolutionDownBy });
              Object.assign(e, { maxBitrate: 30_000, maxFramerate: 1, scaleResolutionDownBy: 4 });
            } else asked.delete(this); // a late release must not undo what the app asked since
          }
          return (set as (...a: unknown[]) => Promise<void>).call(this, p, ...rest);
        };
      }, this.options.slowShareStart);
    }
    this.page = await this.context.newPage();
    this.watch(this.page);
  }

  /** Collects console warnings, errors and exceptions of a page of this friend. */
  watch(page: Page): void {
    page.on('console', (m) => {
      const recovered = m.type() === 'info' && /^\[recovered\] room (\S+):/.exec(m.text());
      if (recovered) { this.recoveries.push({ room: recovered[1]!, after: this.problems.length }); return; }
      if (m.type() !== 'warning' && m.type() !== 'error') return;
      if (SOLID_DEV && m.type() === 'warning' && /^\[[A-Z_]+\] /.test(m.text())) {
        this.solid.push(m.text());
        if (SOLID_COLLECTED_ONLY!.test(m.text())) return;
      }
      // Chromium leaves out which file did not load: its URL is the message's location, added so a test can excuse one.
      const failed = /^Failed to load resource: /.test(m.text()) && m.location().url;
      const i = this.problems.push(`${m.type()}: ${m.text()}${failed ? ` (${failed})` : ''}`) - 1;
      // Firefox gives an error object as "JSHandle@object", which says nothing about the failure: read it out, so a
      // flake's report names the error (ticket 35). Patterns still match: the message's own text comes first.
      if (m.text().includes('JSHandle@')) {
        this.reading.push(Promise.all(m.args().map((a) => a.evaluate((v) => (v && typeof v === 'object' && 'message' in v ? `${(v as Error).name}: ${(v as Error).message}` : typeof v === 'object' ? JSON.stringify(v) : String(v)))))
          .then((parts) => { this.problems[i] = `${m.type()}: ${parts.join(' ')}`; }, () => {}));
      }
    });
    page.on('pageerror', (e) => this.problems.push(`exception: ${e.message}`));
  }

  /** Declares console output this test provokes on purpose, so it does not fail the test. */
  expectWarning(pattern: RegExp): void { this.expected.push(pattern); }
  /** Declares an invariant this test breaks on purpose (client/invariants.ts), so its report does not fail the test. */
  expectInvariant(kind: string): void { this.expected.push(new RegExp(`^warning: \\[invariant\\] ${kind} `)); }
  async unexpectedProblems(): Promise<string[]> {
    await Promise.all(this.reading);
    return unexplained(this.problems, this.expected, this.recoveries);
  }

  /** Opens the app and waits until the selected room is connected (the composer is enabled). */
  async open(path = '/'): Promise<this> {
    await this.page.goto(path);
    await this.connected();
    return this;
  }

  /**
   * Waits until the selected room is connected: the composer is enabled and no banner says the server is away. The composer
   * alone no longer says it: it stays enabled while the app reconnects, and a text written then waits (ticket 10).
   */
  async connected(timeout?: number): Promise<void> {
    await expect(this.composer).toBeEnabled({ timeout });
    await expect(this.away).toHaveCount(0, { timeout });
  }

  /** Whether the selected room is connected right now (see `connected`). */
  async isConnected(): Promise<boolean> { return await this.composer.isEnabled() && await this.away.count() === 0; }

  // --- the page, as a friend sees it ---
  get composer(): Locator { return this.page.locator('.chat-field > textarea'); }
  get sendButton(): Locator { return this.page.locator('form.chat-input').getByRole('button', { name: 'Send', exact: true }); }
  /** Files staged above the composer, waiting for Send. */
  get staged(): Locator { return this.page.locator('.staged > li'); }
  get banner(): Locator { return this.page.locator('.banner'); }
  /** The banner while the room's socket is away or not let in yet. */
  get away(): Locator { return this.banner.filter({ hasText: /Connecting|Reconnecting|Server unavailable/ }); }
  get selectedRoom(): Locator { return this.page.locator('section.room.selected'); }
  get desktopCall(): Locator { return this.page.locator('aside.side .actions'); }
  /**
   * Everyone the sidebar shows: a row under Online for who is in no call (myself first, then newest arrivals; on a phone
   * a face in the bar), then who is in each room's call: a row by name in the room open at the top, a face on the line of
   * any other.
   */
  get people(): Locator { return this.page.locator('.topbar .online li.face, aside.side :is(.online li, .callers li.face, li.prow)'); }
  /** Myself among them: under Online, or in the call I am in. */
  get me(): Locator { return this.page.locator('.topbar li.face[data-me], aside.side :is(.online li, li.face, li.prow)[data-me]'); }
  /** A friend among them. */
  face(of: string): Locator { return this.page.locator(`:is(aside.side, .topbar) li.face:has(> button.avatar:is([aria-label="${of}"], [aria-label="${of} (you)"]))`).or(this.page.locator('aside.side').locator(this.row(of))).or(this.onlineRow(of)); }
  /** Their row under the desktop's Online, by name. */
  onlineRow(of: string): Locator { return this.page.locator('aside.side .online li').filter({ has: this.page.locator('.nm', { hasText: new RegExp(`^${escape(of)}( \\(you\\))?$`) }) }); }
  /** Their names, "(you)" stripped. A line with more people than fit has the rest behind its +3: they are not in here. */
  async online(): Promise<string[]> { return namesOf(this.people); } // Not deduplicated: a friend shown twice is a bug these lines must show.
  /**
   * Waits until the sidebar shows these friends and Online has stopped moving: a click that Playwright found stable can
   * still land where a face coming in pushed another from. Endless animations (a speaking glow, a spinner) never stop, and
   * move nothing: they do not count.
   */
  async settledOnline(...names: string[]): Promise<void> {
    await expect.poll(async () => { const online = await this.online(); return names.filter((n) => !online.includes(n)); }, { message: `${this.name} lists ${names.join(', ')}` }).toEqual([]);
    await expect.poll(() => this.page.locator('.app').evaluate((app) => [...app.querySelectorAll('.online')].flatMap((line) => line.getAnimations({ subtree: true })).filter((a) => a.effect?.getTiming().iterations !== Infinity).length), { message: `${this.name}'s Online line stops moving` }).toBe(0);
  }

  /** Who is in the selected room's call, "(you)" stripped: by name in the room at the top, else by the faces on its line (all of them up to four, as `online`). */
  async inCall(): Promise<string[]> { return namesOf(this.selectedRoom.locator(':is(.callers li.face, li.prow)')); }
  /** A participant's row, by name with badges, connection and volume: in the room open at the top of the sidebar, or the box under a phone's call row. */
  row(of: string): Locator { return this.page.locator('li.prow').filter({ has: this.page.locator('.nm', { hasText: new RegExp(`^${escape(of)}( \\(you\\))?$`) }) }); }
  /** The rows there of who the server lost, whose voice may go on. */
  get lostRows(): Locator { return this.page.locator('.plist li.lost'); }
  /**
   * Chat lines of the room on screen: sender and text, system lines left out, and my own texts the Room has not brought back
   * yet (`pendingTexts`). A follow-on line has no name of its own and takes the one above.
   */
  async chat(): Promise<Array<{ from: string; text: string }>> {
    return this.page.locator('.chat:not(.private) .chat-log .msg:not(.msg-sys)').evaluateAll((els) => {
      let from = '';
      return els.flatMap((e) => {
        const own = e.querySelector('.msg-from');
        if (own) from = (own.firstChild?.textContent ?? '').trim();
        return e.classList.contains('msg-pending') ? [] : [{ from, text: (e.querySelector('.msg-text') as HTMLElement | null)?.innerText.trim() ?? '' }];
      });
    });
  }
  async chatTexts(): Promise<string[]> { return (await this.chat()).map((l) => l.text); }
  /** My own texts in the chat that the Room has not brought back yet, shown as waiting. */
  async pendingTexts(): Promise<string[]> { return (await this.page.locator('.chat:not(.private) .chat-log .msg-pending .msg-text').allInnerTexts()).map((t) => t.trim()); }
  /**
   * The texts this browser has written to its chat history (IndexedDB, client/history.ts), every room's in turn. A line
   * shows before its write ends, and a reload in between loses it, a gap ticket 35 accepts: before a reload that a test
   * expects to keep the lines, wait for them here (ticket 43).
   */
  async storedTexts(): Promise<string[]> {
    return this.page.evaluate(async () => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => { const r = indexedDB.open('dave'); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
      try {
        const store = db.transaction('kv', 'readonly').objectStore('kv');
        const all = await new Promise<{ keys: IDBValidKey[]; values: unknown[] }>((resolve, reject) => {
          const keys = store.getAllKeys(), values = store.getAll();
          values.onsuccess = () => resolve({ keys: keys.result, values: values.result });
          values.onerror = () => reject(values.error);
        });
        return all.keys.flatMap((k, i) => (String(k).startsWith('history:') ? (all.values[i] as Array<{ text: string }>).map((m) => m.text) : []));
      } finally { db.close(); }
    });
  }

  /**
   * Every text this browser keeps (`storedTexts`) becomes this many hours old, as if it had come in then, and with them
   * when the oldest unread one was written (`unreadSince`): a reload reads it back so. A test cannot wait a night.
   */
  async ageStoredTexts(hours: number): Promise<void> {
    await this.page.evaluate(async (ms) => {
      const since = JSON.parse(localStorage.getItem('dave.unreadSince') ?? '{}') as Record<string, number>;
      if (Object.keys(since).length) localStorage.setItem('dave.unreadSince', JSON.stringify(Object.fromEntries(Object.keys(since).map((k) => [k, Date.now() - ms]))));
      const db = await new Promise<IDBDatabase>((resolve, reject) => { const r = indexedDB.open('dave'); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
      try {
        const tx = db.transaction('kv', 'readwrite');
        const store = tx.objectStore('kv');
        const keys = await new Promise<IDBValidKey[]>((resolve, reject) => { const r = store.getAllKeys(); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
        for (const key of keys.filter((k) => String(k).startsWith('history:'))) {
          const list = await new Promise<Array<{ at: number }>>((resolve, reject) => { const r = store.get(key); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
          store.put(list.map((m, i) => ({ ...m, at: Date.now() - ms + i })), key);
        }
        await new Promise<void>((resolve, reject) => { tx.oncomplete = () => resolve(); tx.onerror = tx.onabort = () => reject(tx.error); });
      } finally { db.close(); }
    }, hours * 3600_000);
  }
  /**
   * From now on, what the server's history brings this friend comes this many hours older: the Room's clock of a friend
   * who wrote last night and is read the next afternoon. Not a text or file they heard live before this call, by id (the
   * Room's clock and this machine's are not one clock). Returns the ids of those made older, as they come. It takes the
   * wire's `down` for itself, for the rest of the test.
   */
  ageKeptTexts(hours: number): Set<string> {
    const heard = new Set(this.wire.log.flatMap((l) => {
      if (l.dir !== 'down' || !/"t":"(?:sealed|file)"/.test(l.frame)) return [];
      const m = JSON.parse(l.frame) as { t: string; id?: string };
      return (m.t === 'sealed' || m.t === 'file') && m.id ? [m.id] : [];
    }));
    const aged = new Set<string>();
    this.wire.down = (frame) => {
      if (!frame.includes('"t":"history"')) return frame;
      const h = JSON.parse(frame) as { entries: Array<{ at: number; id: string }> };
      return JSON.stringify({ ...h, entries: h.entries.map((e) => (heard.has(e.id) ? e : (aged.add(e.id), { ...e, at: e.at - hours * 3600_000 }))) });
    };
    return aged;
  }

  /**
   * Sends a text and waits for it to come back from the server, which shows every line, your own too, in the order the Room
   * took them: whatever anyone sends afterwards comes after it. An empty composer alone does not say that (ticket 35, flake 4).
   */
  async say(text: string): Promise<void> {
    const copies = async () => (await this.chatTexts()).filter((t) => t === text).length;
    const before = await copies();
    // The wire hears of a drop a moment before the page does: one just before this call can still disable the composer.
    const since = Date.now() - 2000;
    await this.composer.fill(text);
    await this.composer.press('Enter');
    // A socket the network drops (ticket 51) between the fill and the Enter disables the composer, which keeps the text and
    // sends nothing, as it does while disconnected. A friend presses Enter again once it is back, and so does this, only
    // after a drop: a text still in the enabled composer then is one that was never sent (ticket 53).
    await expect.poll(async () => {
      let value = await this.composer.inputValue();
      if (value === text && this.wire.droppedSince(since) && await this.composer.isEnabled()) {
        await this.composer.press('Enter');
        value = await this.composer.inputValue();
      }
      return value;
    }, { message: `${this.name}'s composer empties` }).toBe('');
    await expect.poll(copies, { message: `${this.name}'s "${text}" comes back from the server` }).toBeGreaterThan(before);
  }

  /** Picks files with the attach button and sends them, as a person does: they wait above the composer for Send. */
  async attach(files: Parameters<Locator['setInputFiles']>[0]): Promise<void> {
    await this.page.getByTestId('attach').setInputFiles(files);
    await this.sendButton.click();
    await expect(this.staged).toHaveCount(0);
  }

  /** Brings the chat on screen, including from a private conversation. */
  async selectRoom(name: string): Promise<void> {
    const open = this.page.locator('section.room.selected:not(.behind) .room-title');
    if (!(await open.allTextContents()).some((t) => t.trim() === name)) await this.page.locator('button.room-name', { hasText: name }).click();
    await expect(open).toHaveText(name);
  }

  /** The phone layout is on screen (a window as narrow as a phone's): the call is a row under the bar, the sidebar a menu. */
  private async phone(): Promise<boolean> { return (await this.page.locator('.app.topmenu').count()) > 0; }
  /** The call's row of the phone layout, with Join, or Mute and Leave; and the box under it, there while it is open. */
  private get strip(): Locator { return this.page.locator('.callstrip'); }
  private get stripBox(): Locator { return this.page.locator('.strip-box'); }

  /**
   * Share screen and games are in the call's room at the top of the sidebar, or in the phone's call controls. Open those first.
   */
  async callControls(): Promise<Locator> {
    if (!(await this.phone())) return this.desktopCall;
    if (await this.stripBox.count() === 0) await this.strip.locator('.strip-who').click();
    await expect(this.stripBox).toBeVisible();
    return this.stripBox;
  }

  /** The card with a cover of each game, behind Games in the call's controls: opened, or as it is if open already. */
  async gamesCard(): Promise<Locator> {
    const controls = await this.callControls();
    const card = controls.locator('.games-card');
    if (!(await card.isVisible())) await controls.getByRole('button', { name: 'Games', exact: true }).click();
    await expect(card).toBeVisible();
    return card;
  }
  /** Into a game from that card: started, or joined where it goes on already. */
  async startGame(title: 'Bonk' | 'Clink' | 'Puff Puff Pow' | 'HAUL' | 'GLOAM'): Promise<void> {
    await (await this.gamesCard()).getByRole('button', { name: new RegExp(`^(Play|Join) ${title}$`) }).click();
  }

  async join(): Promise<void> {
    const phone = await this.phone();
    await this.press((phone ? this.strip : this.selectedRoom).locator('button.join'));
    await expect((phone ? this.strip : this.desktopCall).locator('button.leave, button.room-leave')).toBeVisible();
    await this.noiseFilterLoaded();
  }

  /**
   * The noise filter's file (client/voice.ts), fetched by a join with a microphone: a reload right after the
   * join cut its download off, and Firefox logs that as an error of the service worker that served it, which failed the
   * test (ticket 62). Where the page can remove noise and has it on (the default), the join waits for the file: RNNoise's
   * build for the kind picked, Light's (the default) or Full's. A join without a microphone fetches none, and goes on
   * after a few seconds.
   */
  private async noiseFilterLoaded(): Promise<void> {
    const files = await this.page.evaluate(() => {
      if (typeof AudioWorkletNode === 'undefined') return [];
      const mode = (JSON.parse(localStorage.getItem('dave.noiseRemovalChoice') ?? 'null') as { mode?: string } | null)?.mode ?? 'light';
      return mode === 'off' ? [] : mode === 'full' ? ['/rnnoise-little'] : ['/rnnoise-int8'];
    });
    if (files.length === 0) return;
    const loaded = () => this.page.evaluate((names) => performance.getEntriesByType('resource').some((e) => names.some((n) => e.name.includes(n)) && (e as PerformanceResourceTiming).responseEnd > 0), files);
    await expect.poll(loaded, { timeout: 5_000 }).toBe(true).catch(() => {});
  }

  /** Noise removal picked before the app reads it (`noiseRemovalChoice`, and the on or off the app before it read). Reloads. */
  async pickNoiseRemoval(mode: 'full' | 'light' | 'off'): Promise<void> {
    await this.page.evaluate((m) => {
      localStorage.setItem('dave.audioSettings', JSON.stringify({ noiseRemoval: m !== 'off' }));
      localStorage.setItem('dave.noiseRemovalChoice', JSON.stringify({ mode: m, oldOn: m !== 'off' }));
    }, mode);
    await this.page.reload();
  }

  async leave(): Promise<void> {
    const phone = await this.phone();
    await this.press((phone ? this.strip : this.desktopCall).locator('button.leave, button.room-leave'));
    await expect((phone ? this.strip : this.selectedRoom).locator('button.join')).toBeVisible();
  }

  /**
   * Clicks Join or Leave, whose place moves whenever a friend's row comes or goes in the lists above it: Bob's Leave hit
   * the call list as Alice's row left it (PR #68's preview, 2026-10-16, ticket 57). Only a click the button itself never
   * got is made again; one it got and the app then did nothing with still fails the test, at the caller's wait.
   */
  private async press(button: Locator): Promise<void> {
    for (let tries = 0; tries < 3; tries++) {
      const target = await button.elementHandle();
      await target?.evaluate((el) => { (el as HTMLElement & { e2eClicked?: boolean }).e2eClicked = false; el.addEventListener('click', () => { (el as HTMLElement & { e2eClicked?: boolean }).e2eClicked = true; }, { once: true }); });
      await button.click();
      const hit = await target?.evaluate((el) => (el as HTMLElement & { e2eClicked?: boolean }).e2eClicked).catch(() => true);
      if (hit !== false) return;
    }
  }

  /** The connection badge this friend shows for another participant in the call list. */
  badge(of: string): Locator { return this.row(of).locator('.conn'); }

  /** Waits until every other named participant shows a direct (or relayed) connection. */
  /** The share tile for one sharer, as this friend sees it. */
  tile(of: string): Locator { return this.page.locator('.share', { has: this.page.locator('.share-head', { hasText: of }) }); }
  button(name: string | RegExp): Locator { return (name === 'Join' ? this.selectedRoom : this.desktopCall).getByRole('button', { name, exact: typeof name === 'string' }); }
  /**
   * What this friend's next shares carry for sound, whatever the browser's fake capture gives: the fake microphone's beep
   * (as a shared tab with sound), or nothing (as a shared window).
   */
  async shareSound(on: boolean): Promise<void> {
    await this.page.evaluate((on) => {
      const media = navigator.mediaDevices;
      const capture = media.getDisplayMedia.bind(media);
      media.getDisplayMedia = async (options) => {
        const stream = await capture(options);
        for (const t of stream.getAudioTracks()) { stream.removeTrack(t); t.stop(); }
        if (on) stream.addTrack((await media.getUserMedia({ audio: true })).getAudioTracks()[0]!);
        return stream;
      };
    }, on);
  }
  async startShare(): Promise<void> { await this.button('Share screen').click(); await expect(this.button('Stop sharing')).toBeVisible(); }
  async stopShare(): Promise<void> { await this.button('Stop sharing').click(); await expect(this.button('Share screen')).toBeVisible(); }
  /** Clicks a share tile to watch it and waits for the picture. */
  async watchShare(of: string): Promise<void> {
    await this.tile(of).click();
    await expect(this.tile(of)).toHaveClass(/share-live/);
    await expect.poll(() => this.tile(of).locator('video').evaluate((v: HTMLVideoElement) => v.videoWidth), { message: `${this.name} sees ${of}'s picture` }).toBeGreaterThan(0);
  }

  async connectedTo(...names: string[]): Promise<void> {
    for (const n of names) await expect(this.badge(n)).toHaveText(/^(direct|via relay)$/);
  }

  /**
   * Makes this page's IndexedDB slow until the page goes: every database it opens from now on answers `ms` later, as
   * Firefox's sometimes does on a busy CI runner. A history write (client/history.ts) then ends well after its line shows
   * (ticket 43). The app opens the database for each read and write (client/storage.ts), so every one of them waits.
   */
  async slowStorage(ms: number): Promise<void> {
    await this.page.evaluate((delay) => {
      const open = IDBFactory.prototype.open;
      IDBFactory.prototype.open = function (this: IDBFactory, ...a: [string, number?]) {
        const req = open.apply(this, a);
        // Registered before the app sets `onsuccess`, so it runs first: hold the event back and hand it on later.
        req.addEventListener('success', (e) => {
          e.stopImmediatePropagation();
          setTimeout(() => req.dispatchEvent(new Event('success')), delay);
        }, { once: true });
        return req;
      };
    }, ms);
  }

  // --- inspection hooks (dev server and e2e build only) ---
  async hasHooks(): Promise<boolean> { return this.page.evaluate(() => '__dave' in window); }
  /** `window.__dave.peers()`: per-peer state of the call joined last. */
  async peers(): Promise<Array<{ name: string; conn: string; audioBytesIn: number; videoBytesIn: number; shareLive: boolean; watching: boolean; relayOnly: boolean; subscribedToMe: boolean }>> {
    return this.page.evaluate(() => (window as unknown as { __dave?: { peers: () => never[] } }).__dave?.peers() ?? []);
  }
  /** Calls any other inspection hook by name, e.g. `hook('share')`, `hook('volumes')`, `hook('dropSocket')`. */
  async hook<T = any>(name: string, ...args: unknown[]): Promise<T> { // eslint-disable-line @typescript-eslint/no-explicit-any
    return this.page.evaluate(([n, a]) => (window as unknown as { __dave: Record<string, (...x: unknown[]) => unknown> }).__dave[n as string]!(...(a as unknown[])), [name, args] as const) as Promise<T>;
  }
  /** The invariants the watchdog reported in this friend's page, in order (quality ticket 04). */
  async invariants(): Promise<Array<{ kind: string; heldMs: number; snapshot: Record<string, unknown> }>> { return this.hook('invariants'); }
  /** Share video bytes received from one sharer so far. */
  async videoBytesFrom(name: string): Promise<number> { return (await this.peers()).find((p) => p.name === name)?.videoBytesIn ?? 0; }
  /** Whether share video from `name` is still arriving: bytes grow over `ms`. */
  async receivingShareFrom(name: string, ms = 3000): Promise<boolean> {
    const before = await this.videoBytesFrom(name);
    await this.page.waitForTimeout(ms);
    return (await this.videoBytesFrom(name)) - before > 20_000;
  }
  /** The oscillators started since the last call, as "type Hz": the cue that just played. */
  async cuesPlayed(): Promise<string[]> { return this.page.evaluate(() => (window as unknown as { __cuesPlayed: string[] }).__cuesPlayed.splice(0)); }
  async cues(): Promise<number> { return this.page.evaluate(() => (window as unknown as { __daveCues?: () => number }).__daveCues?.() ?? -1); }

  /** Waits until audio from every named peer has been flowing for a moment (bytes received keep growing). */
  async hearing(...names: string[]): Promise<void> {
    const bytes = async () => Object.fromEntries((await this.peers()).map((p) => [p.name, p.audioBytesIn]));
    await expect.poll(async () => { const b = await bytes(); return names.every((n) => (b[n] ?? 0) > 0); }, { message: `${this.name} hears ${names.join(', ')}` }).toBe(true);
    const before = await bytes();
    await expect.poll(async () => { const b = await bytes(); return names.every((n) => (b[n] ?? 0) > (before[n] ?? 0)); }, { message: `audio keeps flowing to ${this.name}` }).toBe(true);
  }

  // The context is missing when the launch itself failed; teardown must not hide that error.
  async close(): Promise<void> {
    await this.wire.goAway();
    await this.context?.close().catch(() => {});
  }
}

/** The names of these faces (client/Faces.tsx), as their labels say them. */
const namesOf = async (people: Locator) => (await people.evaluateAll((els) => els.map((el) => el.querySelector('.nm')?.textContent ?? el.querySelector('button.avatar')?.getAttribute('aria-label') ?? ''))).map(clean);
const clean = (s: string) => s.replace(/\s*\(you\)\s*$/, '').trim();
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export type Crowd = {
  /** Opens a friend in the given rooms (default: one room shared by the test) and waits until connected. */
  open(name: string, options?: Partial<FriendOptions> & { connect?: boolean }): Promise<Friend>;
  /** The room every friend lands in unless told otherwise. */
  room: RoomSeed;
};

export const test = base.extend<{ crowd: Crowd }>({
  crowd: async ({ browser, browserName, playwright }, use, testInfo) => {
    const friends: Friend[] = [];
    const room: RoomSeed = { secret: newSecret(), name: 'Room' };
    // Extra browsers (another engine, another autoplay policy), launched on first use and closed with the test.
    const extra = new Map<string, Promise<Browser>>();
    const browserFor = (o: Partial<FriendOptions>): Promise<Browser> => {
      const engine = o.engine ?? (browserName as Engine);
      const autoplay = o.autoplay ?? 'allowed';
      if (engine === browserName && autoplay === 'allowed' && !o.pulse) return Promise.resolve(browser);
      const key = `${engine}-${autoplay}-${o.pulse ? `${o.pulse.source}-${o.pulse.sink}` : ''}`;
      if (!extra.has(key)) extra.set(key, playwright[engine].launch(launchOptions(engine, { autoplay, pulse: o.pulse })));
      return extra.get(key)!;
    };
    /** Friends let in so far, with the secrets of their rooms. */
    const opened: Array<{ friend: Friend; secrets: string[] }> = [];
    await use({
      room,
      async open(name, options = {}) {
        const friend = new Friend(name, { ...options, rooms: options.rooms ?? [room] });
        friends.push(friend);
        await friend.launch(await browserFor(options), options.engine ?? (browserName as Engine));
        if (options.connect !== false) {
          await friend.open();
          // Everyone connected in a room of the newcomer's lists them, and they list everyone, before the test goes on: a
          // row arriving in the Online list moves what is below it, the Join button too, and a click in that moment lands
          // beside it. Alice's Join hit "nobody in the call" as Bob's row came in (nightly, 2026-10-16, Firefox, ticket 57).
          const secrets = (options.rooms ?? [room]).map((r) => r.secret);
          const peers: Friend[] = [];
          for (const o of opened) {
            if (!o.secrets.some((x) => secrets.includes(x))) continue;
            // A friend without a composer (a form, a step-back screen) is not in the room: isConnected would wait for one.
            if ((await o.friend.composer.count().catch(() => 0)) > 0 && (await o.friend.isConnected().catch(() => false))) peers.push(o.friend);
          }
          for (const f of peers) await f.settledOnline(name);
          await friend.settledOnline(...peers.map((f) => f.name));
          opened.push({ friend, secrets });
        }
        return friend;
      },
    });
    const problems = (await Promise.all(friends.map(async (f) => (await f.unexpectedProblems()).map((p) => `${f.name}: ${p}`)))).flat();
    // A failed test keeps each friend's socket frames and peer state next to its trace: what the server saw and relayed.
    // So does one about to fail on its console alone: a refused frame is told only by its error (nightly, 2026-10-10).
    if (testInfo.status !== testInfo.expectedStatus || problems.length) {
      for (const f of friends) {
        const peers = await f.peers().catch(() => null);
        writeFileSync(testInfo.outputPath(`${f.name}-wire.json`), JSON.stringify({ peers, problems: f.problems, closes: f.wire.closes, frames: f.wire.log }, null, 1));
      }
    }
    if (problems.length) await testInfo.attach('console problems', { body: problems.join('\n'), contentType: 'text/plain' });
    if (SOLID_DEV) await writeSolidDiagnostics(friends, testInfo);
    await Promise.all(friends.map((f) => f.close()));
    await Promise.all([...extra.values()].map(async (b) => (await b).close()));
    expect(problems, 'console warnings, errors or exceptions nobody expected').toEqual([]);
  },
});

/**
 * Whether the app under test is Solid's development build (VITE_SOLID_DEV=1, vite.config.ts). Its diagnostics are then
 * collected: what each friend's console said and what each open page recorded since it loaded (re-runs, their costs, the
 * ones that changed nothing) go to `e2e-solid/`, one file per test and try. Those about correctness (a read that will not
 * update, a write where none belongs, an owner missing) also fail the test, as any console warning does; so do those about
 * how the code is put together (SOLID_STRUCTURAL), unless SOLID_ALLOWED says why one stays.
 */
const SOLID_DEV = process.env['VITE_SOLID_DEV'] === '1';
/**
 * Solid's speed diagnostics that still fail a test: those its check finds in how the code is put together, with no clock
 * or rate in it, so they come back on any runner. A frame that shows a value new and one it depends on old (a write from
 * an effect where a memo belongs), a memo whose equality never holds, a list made anew with the same items.
 */
const SOLID_STRUCTURAL = ['EFFECT_RELAY_TEAR', 'EFFECT_WRITES_OWN_SOURCE', 'IMMUTABLE_UPDATE_IN_STORE', 'UNSTABLE_LIST_IDENTITY', 'UNSTABLE_MEMO_OUTPUT'];
/**
 * Solid's diagnostics that are collected only: the other ones about speed, which depend on the runner as much as on the
 * app (time spent, re-runs in a second), and the pointer to its guides it prints on its own after a code's first report.
 * The speed codes are read from the list Solid ships, by the kinds its own console footer counts as speed, so a Solid
 * release that adds one needs no edit here. Read only on Solid's development build, so no other run depends on that file.
 */
const SOLID_COLLECTED_ONLY = SOLID_DEV ? (() => {
  const list: { code: string; kind: string[] }[] = JSON.parse(readFileSync(join(dirname(createRequire(import.meta.url).resolve('solid-js/package.json')), 'diagnostics.json'), 'utf8'));
  const speed = list.filter((d) => d.kind.some((k) => ['perf', 'graph', 'responsiveness'].includes(k))).map((d) => d.code);
  if (!speed.includes('HOT_SCOPE_RERUNS') || SOLID_STRUCTURAL.some((c) => !speed.includes(c))) throw new Error('solid-js/diagnostics.json no longer lists the speed codes as e2e/fixtures.ts reads them; update SOLID_COLLECTED_ONLY and SOLID_STRUCTURAL');
  return new RegExp(`^\\[(${speed.filter((c) => !SOLID_STRUCTURAL.includes(c)).join('|')})\\] |^\\[[A-Z_]+\\] what it means and how to fix it: `);
})() : null;
/**
 * The structural diagnostics we keep, each with why: matched by what Solid names in its message (the write and the value
 * it relayed to), not by the line, which moves with every edit. Any other fails the test, with the line it was warned at.
 */
const SOLID_ALLOWED: RegExp[] = [
  // The call opens and closes a friend's connection as they come and go (client/call.ts) and publishes the connections'
  // state as it changes: views are what the connections say, not something to compute from the room's presence. Until
  // the call says who is lost from presence and views together, a row is a frame behind when a friend comes or goes.
  /^warning: \[EFFECT_RELAY_TEAR\] .* one write of "createRoom\.wirePeople": .* by writing "createCall\.views"/,
  // The room's people are told anew with every presence the server sends, even when nobody in it changed: the call
  // reconciles its connections on each (client/room.ts, client/call.ts), as it did when they were a signal.
  /^warning: \[UNSTABLE_MEMO_OUTPUT\] memo "createRoom\.people" /,
  // The page wears the look of my call's room, else of the one on screen (client/theme.ts): set on the document and told
  // to PostHog as it changes.
  /^warning: \[EFFECT_RELAY_TEAR\] .* one write of "(rooms|selected|isSmall|createCall\.\w+)": .* by writing "theme"/,
  // A room is read as it comes on screen (client/App.tsx): the count is kept over a reload, and what was unread at that
  // moment holds the log open until the next time (`readFrom`), a snapshot of then, not something to compute from the
  // lines. What comes while it is on screen is read as it comes, in the same flush (client/room.ts, `shown`).
  /^warning: \[EFFECT_RELAY_TEAR\] .* one write of "selected": .* by writing "createRoom\.readFrom"/,
  // The conversation list is kept, and written by opening, deleting and reading it back as well as by a room of two's
  // newest line (client/privates.ts): it follows that line a flush later.
  /^warning: \[EFFECT_RELAY_TEAR\] .* one write of "createRoom\.(lines|pending)": .* by writing "createPrivates\.threads"/,
  // A YouTube link in the draft stages its card (client/Composer.tsx relays the draft, client/App.tsx stages), which is fetched, can be taken off and stays off: the
  // staged files are state of their own, not computed from the draft.
  /^warning: \[EFFECT_RELAY_TEAR\] .* one write of "(roomDraft|privateDraft)": .* by writing "(roomStaged|privateStaged)"/,
  // Taking a friend's newer change to the watch party declares it as mine (client/party.ts), sealed and sent to the
  // room: what I declared is mine to change, not a copy of theirs.
  /^warning: \[EFFECT_RELAY_TEAR\] .* one write of "createParty\.parties": .* by writing "createParty\.mine"/,
];

async function writeSolidDiagnostics(friends: Friend[], testInfo: TestInfo): Promise<void> {
  const report = [];
  for (const f of friends) {
    const pages = [];
    for (const page of f.context?.pages() ?? []) {
      const payload = await page.evaluate(() => {
        const bridge = (window as unknown as { __SOLID_DIAGNOSTICS__?: { active(): boolean; end(): BridgePayload } }).__SOLID_DIAGNOSTICS__;
        return bridge?.active() ? bridge.end() : null;
      }).catch(() => null);
      if (!payload) continue;
      const reruns = payload.attribution?.reruns ?? [];
      const count = (list: typeof reruns) => Object.entries(list.reduce<Record<string, number>>((a, r) => ({ ...a, [r.nodeName]: (a[r.nodeName] ?? 0) + 1 }), {})).sort((a, b) => b[1] - a[1]).slice(0, 20);
      pages.push({
        url: page.url(), durationMs: payload.durationMs, diagnostics: payload.diagnostics, reruns: reruns.length,
        busiest: count(reruns), wasted: count(reruns.filter((r) => !r.changed && r.phase === 'plain' && !r.held)),
        scopes: payload.attribution?.costs.scopes.slice(0, 20), writes: payload.attribution?.costs.writes.slice(0, 10),
      });
    }
    report.push({ friend: f.name, console: f.solid, pages });
  }
  mkdirSync('e2e-solid', { recursive: true });
  writeFileSync(`e2e-solid/${testInfo.testId}-${testInfo.retry}.json`, JSON.stringify({ test: testInfo.titlePath.slice(1), project: testInfo.project.name, status: testInfo.status, friends: report }, null, 1));
}

/** Opens the ⚙ menu (new room, join by link, theme, report a problem…), if it is not open already. */
export async function openMenu(page: Page): Promise<void> {
  if (await page.locator('#side-menu:popover-open').count()) return;
  await page.locator('button.gear[popovertarget="side-menu"]:visible').click(); // at the head of the sidebar on a desktop, in the bar on a phone
  await expect(page.locator('#side-menu')).toBeVisible();
}

/**
 * Opens the ⚙ menu for what it offers of the room on screen (invite, overlay, themes, clear chat history, forget it), if it is
 * not open already. A private conversation on screen has none of it: back to the room first. Nor has a room read while in
 * another's call.
 */
export async function openRoomMenu(page: Page): Promise<void> {
  const behind = page.locator('aside.side section.room.selected.behind button.room-name');
  if (await behind.count()) await behind.click();
  await openMenu(page);
  await expect(page.locator('#side-menu .menu-head')).toBeVisible();
}

/**
 * Picks the look of the room on screen from the ⚙ menu's themes card, then puts the card away, so nothing of it is over
 * what the test looks at next.
 */
export async function pickTheme(page: Page, value: string): Promise<void> {
  await openRoomMenu(page);
  await page.locator('#side-menu').getByRole('button', { name: 'Themes', exact: true }).click();
  const card = page.locator('.themes:popover-open');
  await card.locator(`.theme-choice[data-theme-name="${value}"]`).click();
  await expect(card.locator(`.theme-choice[data-theme-name="${value}"]`)).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Escape');
  await expect(page.locator('.themes')).toBeHidden();
}

/** The looks the themes card offers, '' (the default look) first, whether the card is open or not. */
export async function themeNames(page: Page): Promise<string[]> {
  return page.locator('.themes .theme-choice').evaluateAll((els) => els.map((e) => e.getAttribute('data-theme-name') ?? ''));
}

/** The look the themes card has checked: the room on screen's, the card shut. */
export async function pickedTheme(page: Page): Promise<string | null> {
  return page.locator('.themes .theme-choice[aria-pressed="true"]').getAttribute('data-theme-name');
}

/** Skips the current test when the app under test was built without the inspection hooks (a deployed copy). */
export async function needHooks(friend: Friend): Promise<void> {
  test.skip(!(await friend.hasHooks()), 'needs the inspection hooks: run against the e2e build, not a deployed copy');
}
