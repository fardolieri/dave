// Drives Chrome for Android in the emulator over the DevTools protocol (adb forward to chrome_devtools_remote), with Bob
// in a headless Chromium on the runner, in the same room. Each scenario turns the phone's screen off for some minutes,
// with DevTools let go meanwhile (so nothing of the probe keeps the page awake), then wakes it, waits a minute and a bit
// for the app's `page_back` (window.__davePageBack, the e2e build's hook), and writes what the page recorded to out/.
// Runs from the app's checkout (copied there by run.sh), so @playwright/test resolves.
import { execFileSync } from 'node:child_process';
import { appendFileSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { chromium } from '@playwright/test';

const OUT = '../out';
const ORIGIN = 'http://localhost:4179';
const DEVTOOLS = 'http://127.0.0.1:9222';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const note = (...a) => { const line = `${new Date().toISOString().slice(11, 19)} ${a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join(' ')}`; console.log(line); appendFileSync(`${OUT}/notes.txt`, `${line}\n`); };
const adb = (...args) => { try { return String(execFileSync('adb', args, { maxBuffer: 64 << 20 })).trim(); } catch (e) { return `adb ${args.join(' ')} failed: ${e.message}`; } };
let shots = 0;
const screen = (name) => { try { writeFileSync(`${OUT}/${String(++shots).padStart(2, '0')}-${name}.png`, execFileSync('adb', ['exec-out', 'screencap', '-p'], { maxBuffer: 64 << 20 })); } catch (e) { note('screencap failed', String(e)); } };

// ---- the DevTools protocol, by hand: one socket to the page's target, let go while the screen is off.
let cdp = null;
async function attach() {
  for (let i = 0; i < 30; i++) {
    try {
      const list = await (await fetch(`${DEVTOOLS}/json/list`)).json();
      const page = list.find((t) => t.type === 'page' && t.url.startsWith(ORIGIN));
      if (page) return connect(page.webSocketDebuggerUrl);
      note('no page of the app among', list.map((t) => `${t.type} ${t.url}`));
      return null;
    } catch (e) { note('devtools not there yet', String(e)); await sleep(2000); }
  }
  return null;
}
function connect(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    let id = 0;
    const waiting = new Map();
    ws.onmessage = (m) => { const msg = JSON.parse(m.data); if (msg.id && waiting.has(msg.id)) { waiting.get(msg.id)(msg); waiting.delete(msg.id); } };
    ws.onerror = (e) => reject(new Error(`devtools socket: ${e.message ?? e.type}`));
    ws.onopen = () => {
      const send = (method, params = {}) => new Promise((res, rej) => {
        const n = ++id;
        waiting.set(n, (msg) => (msg.error ? rej(new Error(`${method}: ${msg.error.message}`)) : res(msg.result)));
        ws.send(JSON.stringify({ id: n, method, params }));
      });
      resolve({ send, close: () => ws.close() });
    };
  });
}
const evaluate = async (expression, userGesture = false) => {
  const r = await cdp.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture });
  if (r.exceptionDetails) throw new Error(`evaluate: ${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}`);
  return r.result.value;
};
const detach = () => { cdp?.close(); cdp = null; };

// ---- what the page records, from before the app's first line: every page state change, socket and call connection.
const RECORDER = `(() => {
  if (window.__probeLog) return;
  const log = []; window.__probeLog = log;
  let saved = 0;
  const save = () => { try { localStorage.setItem('probe.log', JSON.stringify(log.slice(-3000))); } catch {} };
  const add = (type, extra) => { log.push({ t: Date.now(), m: Math.round(performance.now()), type, ...extra }); if (log.length > 6000) log.splice(0, 1000); };
  add('load', { discarded: document.wasDiscarded === true, visible: document.visibilityState });
  document.addEventListener('visibilitychange', () => { add('visibility', { state: document.visibilityState }); save(); }, true);
  document.addEventListener('freeze', () => { add('freeze'); save(); }, true);
  document.addEventListener('resume', () => add('resume'), true);
  addEventListener('online', () => add('online'));
  addEventListener('offline', () => add('offline'));
  addEventListener('pagehide', (e) => { add('pagehide', { persisted: e.persisted }); save(); });
  addEventListener('pageshow', (e) => add('pageshow', { persisted: e.persisted }));
  navigator.connection?.addEventListener?.('change', () => add('network', { type: navigator.connection.type, effective: navigator.connection.effectiveType }));
  // The page runs: a tick every second, and a gap noted when one comes late (throttled, frozen, asleep).
  let last = Date.now(), lastM = performance.now();
  setInterval(() => {
    const now = Date.now(), m = performance.now();
    if (now - last > 2500) add('gap', { wall: now - last, mono: Math.round(m - lastM), visible: document.visibilityState });
    last = now; lastM = m;
    if (now - saved > 10000) { saved = now; save(); }
  }, 1000);
  const WS = window.WebSocket;
  let n = 0;
  window.WebSocket = class extends WS {
    constructor(url, protocols) {
      super(url, protocols);
      const id = ++n, room = String(url).split('/').pop().slice(0, 8);
      add('ws-new', { id, room });
      this.addEventListener('open', () => add('ws-open', { id, room }));
      this.addEventListener('close', (e) => { add('ws-close', { id, room, code: e.code, clean: e.wasClean, visible: document.visibilityState }); save(); });
    }
  };
  // The microphone's tracks, the AudioContexts, and the app's own warnings: what stops the voice going out.
  const md = navigator.mediaDevices;
  const gum = md.getUserMedia.bind(md);
  let tn = 0;
  md.getUserMedia = async (c) => {
    const stream = await gum(c);
    for (const t of stream.getTracks()) {
      const id = ++tn;
      (window.__probeTracks ??= []).push(t);
      add('track', { id, kind: t.kind, label: t.label.slice(0, 40) });
      for (const ev of ['mute', 'unmute', 'ended']) t.addEventListener(ev, () => add('track-' + ev, { id, visible: document.visibilityState }));
    }
    return stream;
  };
  const AC = window.AudioContext;
  let cn = 0;
  window.AudioContext = class extends AC {
    constructor(...a) {
      super(...a);
      const id = ++cn;
      (window.__probeCtx ??= []).push(this);
      add('ctx-new', { id, state: this.state });
      this.addEventListener('statechange', () => add('ctx', { id, state: this.state, visible: document.visibilityState }));
      this.addEventListener('error', () => add('ctx-error', { id }));
    }
  };
  for (const level of ['warn', 'error']) {
    const orig = console[level].bind(console);
    console[level] = (...a) => { add('console-' + level, { text: a.map((x) => (typeof x === 'string' ? x : x instanceof Error ? x.message : (() => { try { return JSON.stringify(x); } catch { return String(x); } })())).join(' ').slice(0, 200) }); orig(...a); };
  }
  const PC = window.RTCPeerConnection;
  let p = 0;
  window.RTCPeerConnection = class extends PC {
    constructor(...a) {
      super(...a);
      const id = ++p;
      (window.__probePcs ??= []).push(this);
      add('pc-new', { id });
      this.addEventListener('connectionstatechange', () => add('pc', { id, state: this.connectionState, visible: document.visibilityState }));
      this.addEventListener('iceconnectionstatechange', () => add('ice', { id, state: this.iceConnectionState }));
    }
  };
})();`;

/** Voice packets so far, of the page's connections still open: sent and received. */
const VOICE = `(async () => {
  let sent = 0, received = 0, senderFrames = 0, micFrames = 0;
  const frames = (t) => { try { return t?.stats?.deliveredFrames ?? 0; } catch { return 0; } };
  for (const t of window.__probeTracks ?? []) if (t.readyState === 'live') micFrames += frames(t);
  for (const pc of window.__probePcs ?? []) {
    if (pc.connectionState !== 'closed') for (const x of pc.getSenders()) if (x.track?.kind === 'audio') senderFrames += frames(x.track);
    if (pc.connectionState === 'closed') continue;
    for (const r of (await pc.getStats()).values()) {
      if (r.kind !== 'audio') continue;
      if (r.type === 'outbound-rtp') sent += r.packetsSent ?? 0;
      if (r.type === 'inbound-rtp') received += r.packetsReceived ?? 0;
    }
  }
  return { sent, received, senderFrames, micFrames };
})()`;
const PC_KEEPER = () => {
  const PC = window.RTCPeerConnection;
  window.RTCPeerConnection = class extends PC { constructor(...a) { super(...a); (window.__probePcs ??= []).push(this); } };
};
/** Voice packets each way over `ms`, Alice's own count and Bob's: does her voice reach him, and his her? */
async function voiceFlow(ms = 5000) {
  const a0 = await evaluate(VOICE).catch(() => null), b0 = await bob.evaluate(VOICE).catch(() => null);
  await sleep(ms);
  const a1 = await evaluate(VOICE).catch(() => null), b1 = await bob.evaluate(VOICE).catch(() => null);
  const d = (x, y, k) => (x && y ? y[k] - x[k] : null);
  return { aliceSent: d(a0, a1, 'sent'), bobReceived: d(b0, b1, 'received'), bobSent: d(b0, b1, 'sent'), aliceReceived: d(a0, a1, 'received'), aliceSenderFrames: d(a0, a1, 'senderFrames'), aliceMicFrames: d(a0, a1, 'micFrames'), ms };
}

const STATE = `(() => {
  const banner = document.querySelector('.banner')?.textContent?.trim() ?? null;
  const composer = document.querySelector('.chat-field > textarea');
  const senders = (window.__probePcs ?? []).filter((pc) => pc.connectionState !== 'closed').flatMap((pc) => pc.getSenders().map((x) => x.track ? x.track.kind + ':' + x.track.readyState + (x.track.muted ? ':muted' : '') + (x.track.enabled ? '' : ':disabled') : 'none'));
  const contexts = (window.__probeCtx ?? []).map((c) => c.state);
  const mics = (window.__probeTracks ?? []).map((t) => t.kind + ':' + t.readyState + (t.muted ? ':muted' : ''));
  const peers = window.__dave?.peers?.().map((p) => ({ name: p.name, conn: p.conn, ice: p.ice, generation: p.generation, iceRestarts: p.iceRestarts })) ?? null;
  return { visible: document.visibilityState, discarded: document.wasDiscarded === true, banner, connected: !!composer && !composer.disabled && !/Connecting|Reconnecting|unavailable/.test(banner ?? ''),
    inCall: !!document.querySelector('button.leave, button.room-leave'), peers, senders, contexts, mics, standalone: matchMedia('(display-mode: standalone)').matches, touch: matchMedia('(pointer: coarse)').matches,
    network: navigator.connection ? [navigator.connection.type, navigator.connection.effectiveType] : null, ua: navigator.userAgent };
})()`;
const state = () => evaluate(STATE);

const SEED = (room, name) => `(() => {
  localStorage.clear();
  localStorage.setItem('dave.test', 'true');
  localStorage.setItem('dave.rooms', JSON.stringify([{ secret: ${JSON.stringify(room)}, name: 'Probe', addedAt: Date.now() }]));
  localStorage.setItem('dave.room', ${JSON.stringify(room)});
  localStorage.setItem('dave.name', ${JSON.stringify(name)});
  localStorage.setItem('dave.telemetry', 'off');
  return true;
})()`;

const press = (sel) => evaluate(`(() => { const b = document.querySelector(${JSON.stringify(sel)}); if (!b) return false; b.click(); return true; })()`, true);
async function until(what, check, ms = 60_000) {
  const end = Date.now() + ms;
  while (Date.now() < end) { try { if (await check()) return true; } catch {} await sleep(1000); }
  note(`waited ${ms / 1000} s for ${what}: no`);
  return false;
}

// ---- the scenarios: what happens while the screen is off, by second.
const SCENARIOS = [
  // A call with the page in view all along: what the voice does when nothing happens.
  { name: 'call-baseline-60s', call: true, off: 60, how: 'none' },
  { name: 'call-home-6min', call: true, off: 360, how: 'home' },
  // Each joined afresh, so what one did to the voice does not carry into the next.
  { name: 'call-home-1min', call: true, fresh: true, off: 60, how: 'home' },
  { name: 'call-screen-1min', call: true, fresh: true, off: 60 },
  { name: 'call-screen-20s', call: true, fresh: true, off: 20 },
  { name: 'call-home-6min-fresh', call: true, fresh: true, off: 360, how: 'home' },
  { name: 'call-screen-6min-fresh', call: true, fresh: true, off: 360 },
  { name: 'idle-1min', call: false, off: 60 },
  { name: 'idle-6min', call: false, off: 360 },
  { name: 'call-6min', call: true, off: 360 },
  { name: 'call-doze-10min', call: true, off: 600, at: { 30: 'doze' } },
  { name: 'idle-doze-10min', call: false, off: 600, at: { 30: 'doze' } },
  { name: 'call-network-cut', call: true, off: 300, at: { 60: 'net-off', 150: 'net-on' } },
  // Is the call's loss with the screen off the emulated Wi-Fi's (its power saving as the screen goes) or Chrome's? The
  // same 6 minutes on the emulated mobile network, then on Wi-Fi again.
  { name: 'call-6min-cellular', call: true, off: 360, setup: ['wifi-off'], teardown: ['wifi-on'] },
  { name: 'call-6min-wifi-again', call: true, off: 360 },
  // A call whose page is shown but whose screen merely dims would keep its wake lock: the screen off by the power button
  // for only 20 s, the length of a glance away.
  { name: 'call-20s', call: true, off: 20 },
];
const ACTIONS = {
  doze: () => { note('battery unplugged, Doze forced', adb('shell', 'dumpsys', 'battery', 'unplug'), adb('shell', 'dumpsys', 'deviceidle', 'force-idle')); },
  'net-off': () => { note('Wi-Fi and mobile data off', adb('shell', 'svc', 'wifi', 'disable'), adb('shell', 'svc', 'data', 'disable')); },
  'wifi-off': () => { note('Wi-Fi off', adb('shell', 'svc', 'wifi', 'disable')); },
  'wifi-on': () => { note('Wi-Fi on', adb('shell', 'svc', 'wifi', 'enable')); },
  'net-on': () => { note('Wi-Fi and mobile data on', adb('shell', 'svc', 'wifi', 'enable'), adb('shell', 'svc', 'data', 'enable')); },
};
const undoAll = () => {
  adb('shell', 'dumpsys', 'deviceidle', 'unforce');
  adb('shell', 'dumpsys', 'battery', 'reset');
  adb('shell', 'svc', 'wifi', 'enable');
  adb('shell', 'svc', 'data', 'enable');
};
const wanted = (process.env.SCENARIOS ?? '').split(',').map((s) => s.trim()).filter(Boolean);

// ---- start: Bob on the runner, Alice on the phone, in one room.
const room = randomBytes(16).toString('base64url');
note('room', room.slice(0, 8), 'Chrome', adb('shell', 'dumpsys', 'package', 'com.android.chrome').match(/versionName=\S+/)?.[0] ?? '?');
const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
const bobContext = await browser.newContext({ viewport: { width: 1200, height: 800 } });
await bobContext.addInitScript(PC_KEEPER);
await bobContext.addInitScript((seed) => {
  if (localStorage.getItem('dave.probe-seeded')) return;
  localStorage.setItem('dave.probe-seeded', '1');
  localStorage.setItem('dave.test', 'true');
  localStorage.setItem('dave.rooms', JSON.stringify([{ secret: seed.room, name: 'Probe', addedAt: Date.now() }]));
  localStorage.setItem('dave.room', seed.room);
  localStorage.setItem('dave.name', 'Bob');
  localStorage.setItem('dave.telemetry', 'off');
}, { room });
const bob = await bobContext.newPage();
bob.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') appendFileSync(`${OUT}/bob-console.txt`, `${new Date().toISOString()} ${m.type()} ${m.text()}\n`); });
await bob.goto(ORIGIN);
await bob.locator('.chat-field > textarea').waitFor({ timeout: 60_000 }).catch((e) => note('Bob not connected', String(e)));
await bob.locator('section.room.selected button.join').click({ timeout: 30_000 }).catch((e) => note('Bob could not join', String(e)));
note('Bob in the call', await bob.locator('section.room.selected button.leave, section.room.selected button.room-leave').first().waitFor({ timeout: 30_000 }).then(() => true, () => false));

// The phone: a tab on the app's origin, seeded, reloaded with the recorder in place.
await fetch(`${DEVTOOLS}/json/new?${ORIGIN}/`, { method: 'PUT' }).then((r) => r.text()).then((t) => note('tab', t.slice(0, 200)), (e) => note('no new tab', String(e)));
await sleep(8000);
cdp = await attach();
if (!cdp) { note('no page to drive'); await browser.close(); process.exit(0); }
await cdp.send('Runtime.enable');
await cdp.send('Page.enable');
note('the phone shows', await evaluate('[location.href, document.title, document.readyState]').catch((e) => String(e)));
screen('first-load');
if (!(await evaluate('location.origin').catch(() => '')).startsWith(ORIGIN)) {
  await cdp.send('Page.navigate', { url: `${ORIGIN}/` });
  await sleep(8000);
  note('after navigating', await evaluate('[location.href, document.title]').catch((e) => String(e)));
}
await evaluate(SEED(room, 'Alice'));
await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: RECORDER });
await cdp.send('Page.reload', {});
await sleep(5000);
await until('Alice connected', async () => (await state()).connected);
note('Alice', await state());
screen('start');

const results = [];
for (const sc of SCENARIOS) {
  if (wanted.length && !wanted.includes(sc.name)) continue;
  note(`==== ${sc.name}`);
  cdp ??= await attach();
  if (!cdp) { note('the page is gone'); break; }
  for (const act of sc.setup ?? []) ACTIONS[act]();
  if (sc.setup) await sleep(15_000);
  // In or out of the call as the scenario has it, settled.
  const s0 = await state();
  if (sc.call && sc.fresh && s0.inCall) {
    await press('.callstrip button.leave, button.room-leave, section.room.selected button.leave');
    await until('out of the call', async () => !(await state()).inCall, 15_000);
    await sleep(3000);
  }
  if (sc.call && !(await state()).inCall) { await press('.callstrip button.join, section.room.selected button.join'); }
  if (!sc.call && s0.inCall) { await press('.callstrip button.leave, button.room-leave, section.room.selected button.leave'); }
  if (sc.call) await until('the call up', async () => { const s = await state(); return s.inCall && s.peers?.length && s.peers.every((p) => p.conn === 'direct' || p.conn === 'relayed'); }, 90_000);
  await until('the room connected', async () => (await state()).connected);
  await sleep(10_000);
  const before = await state();
  const mark = Date.now();
  await evaluate(`window.__probeLog.push({ t: Date.now(), m: Math.round(performance.now()), type: 'mark', name: ${JSON.stringify(sc.name)} }); window.__davePageBack = []; true`);
  note('before', before);
  if (sc.call) note('voice before', await voiceFlow());
  screen(`${sc.name}-before`);
  detach();

  const how = sc.how ?? 'sleep';
  if (how === 'sleep') adb('shell', 'input', 'keyevent', 'KEYCODE_SLEEP');
  if (how === 'home') adb('shell', 'input', 'keyevent', 'KEYCODE_HOME');
  note(how === 'sleep' ? 'screen off' : how === 'home' ? 'home screen, Chrome in the background' : 'nothing done', adb('shell', 'dumpsys', 'power').match(/mWakefulness=\S+/)?.[0] ?? '');
  const bobVoice = () => bob.evaluate(VOICE).catch(() => null);
  for (let t = 0; t < sc.off; t += 10) {
    const act = sc.at?.[t];
    if (act) ACTIONS[act]();
    if (t % 60 === 0) {
      const bobPeers = await bob.evaluate(() => window.__dave?.peers?.().map((p) => `${p.name} ${p.conn} ${p.ice}`) ?? null).catch(() => null);
      const v0 = await bobVoice(); await sleep(2000); const v1 = await bobVoice();
      note(`off ${t} s`, adb('shell', 'dumpsys', 'deviceidle', 'get', 'deep'), 'Bob sees', bobPeers, 'Bob received in 2 s', v0 && v1 ? v1.received - v0.received : null);
    }
    await sleep(10_000);
  }
  if (!sc.teardown) undoAll();
  if (how === 'sleep') { adb('shell', 'input', 'keyevent', 'KEYCODE_WAKEUP'); adb('shell', 'wm', 'dismiss-keyguard'); }
  if (how === 'home') adb('shell', 'am', 'start', '-n', 'com.android.chrome/com.google.android.apps.chrome.Main');
  const woke = Date.now();
  note('screen on');
  await sleep(3000);
  screen(`${sc.name}-woken`);
  cdp = await attach();
  if (!cdp) { note('the page is gone after the screen came on'); results.push({ name: sc.name, gone: true }); break; }
  const atWake = await state().catch((e) => ({ error: String(e) }));
  note('at wake', atWake);
  const voiceAtWake = sc.call ? await voiceFlow() : null;
  if (voiceAtWake) note('voice at wake', voiceAtWake);
  // The minute after the page is shown, and the time the app takes to tell it.
  await sleep(65_000);
  const voiceAfter = sc.call ? await voiceFlow() : null;
  if (voiceAfter) note('voice a minute after', voiceAfter);
  const after = await state().catch((e) => ({ error: String(e) }));
  const pageBack = await evaluate('window.__davePageBack ?? null').catch((e) => String(e));
  const log = await evaluate(`(window.__probeLog ?? []).filter((e) => e.t >= ${mark - 30000})`).catch(() => null)
    ?? await evaluate(`JSON.parse(localStorage.getItem('probe.log') ?? '[]').filter((e) => e.t >= ${mark})`).catch((e) => String(e));
  const bobPeers = await bob.evaluate(() => window.__dave?.peers?.().map((p) => ({ name: p.name, conn: p.conn, generation: p.generation, iceRestarts: p.iceRestarts })) ?? null).catch(() => null);
  const result = { name: sc.name, scenario: sc, before, atWake, after, voiceAtWake, voiceAfter, pageBack, bobPeers, wokeAfterMs: woke - mark, log };
  results.push(result);
  writeFileSync(`${OUT}/${sc.name}.json`, JSON.stringify(result, null, 2));
  note('after', after);
  note('page_back', pageBack);
  const summary = Array.isArray(log) ? log.filter((e) => e.type !== 'ice').map((e) => `${Math.round((e.t - mark) / 1000)}s ${e.type}${e.state ? ` ${e.state}` : ''}${e.code ? ` ${e.code}` : ''}${e.room ? ` ${e.room}` : ''}${e.id && e.type.startsWith('track') ? ` #${e.id}` : ''}${e.text ? ` ${e.text}` : ''}${e.wall ? ` wall ${e.wall} mono ${e.mono}` : ''}`) : log;
  note('log', ...(Array.isArray(summary) ? summary.map((l) => `\n    ${l}`) : [summary]));
  screen(`${sc.name}-after`);
  for (const act of sc.teardown ?? []) ACTIONS[act]();
  if (sc.teardown) { undoAll(); await sleep(15_000); }
}

writeFileSync(`${OUT}/results.json`, JSON.stringify(results, null, 2));
detach();
await browser.close();
note('done');
process.exit(0);
