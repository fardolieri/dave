/**
 * Where the suite points its browsers and how they are launched, shared by playwright.config.ts (the project's own browser)
 * and the fixtures (a second engine inside one test, or a browser with autoplay blocked).
 */
import { existsSync } from 'node:fs';
import { networkInterfaces } from 'node:os';
import type { LaunchOptions } from '@playwright/test';

// Its own port, not vite preview's 4173: a local run reuses a server already listening there, which must be an e2e build.
export const LOCAL_PORT = Number(process.env['E2E_PORT']) || 4179;
/** A deployed copy to drive, or undefined for the local build. Empty counts as unset: CI passes an empty E2E_URL for a local run. */
export const target: string | undefined = process.env['E2E_URL'] || undefined;
/** Whether a deployed copy is a pull request's preview (preview.yml names its Worker dave-pr-<number>). */
export const isPreview = (url: string): boolean => /^https:\/\/dave-pr-\d+\./.test(url);


/**
 * The origin a browser opens. A deployed copy is the same for everyone. The local build is reached on localhost by Chromium,
 * but on this machine's network address by Firefox: in CI, Firefox gathered no ICE candidates at all on any page from
 * http://localhost (2026-09-26; data: pages, https sites and the network address gathered fine). Firefox is told to treat
 * that plain-http address as secure (`dom.securecontext.allowlist`), which getUserMedia and WebCrypto need. Both reach the
 * same server, so friends in different engines still meet in one room.
 */
export function originFor(engine: Engine): string {
  if (target) return target;
  return engine === 'firefox' ? `http://${lanAddress()}:${LOCAL_PORT}` : `http://localhost:${LOCAL_PORT}`;
}
function lanAddress(): string {
  if (process.env['E2E_HOST']) return process.env['E2E_HOST'];
  for (const list of Object.values(networkInterfaces())) for (const a of list ?? []) if (a.family === 'IPv4' && !a.internal) return a.address;
  return 'localhost';
}

/** Console output the browsers add that is not the app misbehaving. */
export function environmentNoise(engine: Engine): RegExp[] {
  if (engine === 'chromium') {
    return noSound ? [
      // Without a sound device Chromium runs with --disable-audio-output (below), whose fake audio manager holds 16 output
      // streams for the whole browser, and friends sharing a browser share them. The 17th that starts fails with this
      // line: 16 contexts ran and the 17th to 20th failed with it on a runner (probe run 38593477719, Oct 14), as in soak
      // issues #39, #49, #50, #51, where two Chromium friends shared a browser (each has their own now). A friend's
      // browser holds 50 (10 on Android). The app starts a failed context again (client/audiofailure.ts) and warns when
      // it gives up, which still fails a test.
      /^error: The AudioContext encountered an error from the audio device or the WebAudio renderer\.$/,
    ] : [];
  }
  return [
    // posthog-js probes which domain takes a cookie; Firefox reports the refusals (an IP address, workers.dev as a public suffix).
    /Cookie “dmn_chk_[^”]*” has been rejected for invalid domain/,
    // A deployed copy hands out STUN plus Cloudflare's TURN URLs, six in all. A real hint, kept as a follow-up, not a test failure.
    /Using five or more STUN\/TURN servers slows down discovery/,
    // A page that reloads or navigates away while the voice worklet renders (ticket 26): Firefox interrupts the worklet in
    // the teardown and says so. Only ever on leaving the page: 60 s of steady processing logged none, 5 of 8 navigations did.
    // Closing the context or stopping process() on pagehide does not win that race. The stack's top frame may be any function of the worklet.
    /Script terminated by timeout at:\s*\S*@\S*voice\.worklet/,
    // Playwright's own injected script ("debugger eval code") measuring an element while a reloaded page is still loading;
    // seen once in three runs after the update bar's Reload (ticket 33). A forced layout in the app's code names its file.
    /Layout was forced before the page was fully loaded.*file: "debugger eval code"/,
    // Icons on the plain-http network address Firefox was told to treat as secure (local runs only).
    ...(target ? [] : [/Mixed Content: Upgrading insecure display request/]),
  ];
}

export type Engine = 'chromium' | 'firefox';

// Without a sound device getUserMedia hangs in headless Chromium (seen on the 1 GB dev VM); CI runners have none either.
const noSound = process.platform === 'linux' && !existsSync('/dev/snd');

/** `allowed`: plays without a gesture (the suite's default). `default`: the browser's own policy. `blocked`: nothing plays without a fresh gesture. */
export type Autoplay = 'allowed' | 'default' | 'blocked';

/**
 * A browser on real audio devices instead of the fake ones: PulseAudio's, named for this browser alone (the server from
 * PULSE_SERVER). For measuring what a friend hears and when (scripts/latency/), not for the suite.
 */
export type PulseDevices = { source: string; sink: string };

export function launchOptions(engine: Engine, opts: { autoplay?: Autoplay; pulse?: PulseDevices } = {}): LaunchOptions {
  const autoplay = opts.autoplay ?? 'allowed';
  if (opts.pulse && engine === 'chromium') {
    return {
      env: { ...process.env, PULSE_SOURCE: opts.pulse.source, PULSE_SINK: opts.pulse.sink },
      ignoreDefaultArgs: ['--mute-audio'], // Playwright's headless default: the speaker must be heard
      args: [
        '--use-fake-ui-for-media-stream',
        ...({ allowed: ['--autoplay-policy=no-user-gesture-required'], default: [], blocked: ['--autoplay-policy=user-gesture-required'] }[autoplay]),
        '--disable-features=WebRtcHideLocalIpsWithMdns',
      ],
    };
  }
  if (engine === 'firefox') {
    return {
      // On real devices (scripts/latency/): libpulse takes these as the browser's default source and sink.
      ...(opts.pulse ? { env: { ...process.env, PULSE_SOURCE: opts.pulse.source, PULSE_SINK: opts.pulse.sink } } : {}),
      firefoxUserPrefs: {
        'media.navigator.streams.fake': !opts.pulse,
        'media.navigator.permission.disabled': true,
        // 0 allows everything; 1 is Firefox's own default (blocks audible media); 5 with policy 2 is "Block": nothing without a fresh gesture.
        'media.autoplay.default': { allowed: 0, default: 1, blocked: 5 }[autoplay],
        ...(autoplay === 'blocked' ? { 'media.autoplay.blocking_policy': 2 } : {}),
        // Every browser runs on one machine: plain host candidates connect them, where mDNS names might not resolve.
        // Playwright's Firefox build ships its own network defaults, so every host-candidate switch is set explicitly.
        'media.peerconnection.ice.obfuscate_host_addresses': false,
        'media.peerconnection.ice.no_host': false,
        'media.peerconnection.ice.default_address_only': false,
        'media.peerconnection.ice.proxy_only': false,
        'media.peerconnection.ice.relay_only': false,
        'media.peerconnection.ice.loopback': true,
        'media.peerconnection.ice.link_local': true,
        // The local server is plain http on the network address: a secure context by allowlist, so the service worker
        // registers, and the Cache API open to the page as well (the allowlist alone leaves it "insecure"), so a test
        // can list the versions the worker keeps (update.spec.ts). Taken for secure, the page would have its pictures asked
        // for over https, which nothing here answers: the games' covers stayed blank (2026-12-29). As they are, then.
        ...(target ? {} : { 'dom.securecontext.allowlist': new URL(originFor('firefox')).hostname, 'dom.caches.testing.enabled': true, 'security.mixed_content.upgrade_display_content': false }),
      },
    };
  }
  return {
    args: [
      '--use-fake-ui-for-media-stream', // grants microphone and screen capture without a prompt
      '--use-fake-device-for-media-stream', // a beeping microphone and a synthetic screen
      ...({ allowed: ['--autoplay-policy=no-user-gesture-required'], default: [], blocked: ['--autoplay-policy=user-gesture-required'] }[autoplay]),
      '--disable-features=WebRtcHideLocalIpsWithMdns', // same reason as the Firefox pref above
      ...(noSound ? ['--disable-audio-output'] : []),
    ],
  };
}
