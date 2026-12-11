// Drives Firefox for Android in the emulator: geckodriver reads the page and runs script in it; every tap is a real
// one on the screen, by adb, so it goes the way a finger's does (Android's input, the browser's own tap detection).
import { execFileSync, spawn } from 'node:child_process';
import { appendFileSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';

const WD = 'http://127.0.0.1:4444';
const ORIGIN = 'http://localhost:4179';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const note = (...a) => { const line = a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join(' '); console.log(line); appendFileSync('out/notes.txt', `${line}\n`); };
const adb = (...args) => execFileSync('adb', args, { maxBuffer: 64 << 20 });
let shots = 0;
const screen = (name) => { try { writeFileSync(`out/${String(++shots).padStart(2, '0')}-${name}.png`, adb('exec-out', 'screencap', '-p')); } catch (e) { note('screencap failed', String(e)); } };

const wd = async (method, path, body) => {
  const r = await fetch(WD + path, { method, headers: { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
  const j = await r.json();
  if (!r.ok) throw new Error(`${method} ${path}: ${JSON.stringify(j.value).slice(0, 800)}`);
  return j.value;
};

const session = await wd('POST', '/session', { capabilities: { alwaysMatch: { 'moz:firefoxOptions': {
  androidPackage: 'org.mozilla.firefox',
  // As Mozilla's own page tests start it: no first-run screens over the page.
  androidIntentArguments: ['-a', 'android.intent.action.VIEW', '-d', 'about:blank', '--ez', 'performancetest', 'true'],
  prefs: {
    // The call's microphone with no prompt, Android's or Firefox's, and no real one.
    'media.navigator.permission.disabled': true,
    'media.navigator.streams.fake': true,
    // What the page's console says, in logcat.
    'consoleservice.logcat': true,
  },
} } } });
const S = `/session/${session.sessionId}`;
note('session', session.capabilities.browserName, session.capabilities.browserVersion, session.capabilities.platformName);
const exec = (script, args = []) => wd('POST', `${S}/execute/sync`, { script, args });
const go = (url) => wd('POST', `${S}/url`, { url });
const waitFor = async (sel, ms = 20_000) => {
  const until = Date.now() + ms;
  while (Date.now() < until) { if (await exec('return !!document.querySelector(arguments[0])', [sel])) return true; await sleep(300); }
  note(`waited ${ms} ms for ${sel}: not there`);
  return false;
};

const STATE = `
  const r = (sel) => { const el = document.querySelector(sel); if (!el) return null; const b = el.getBoundingClientRect(); return [Math.round(b.x), Math.round(b.y), Math.round(b.width), Math.round(b.height)]; };
  const cls = (el) => (el ? el.tagName.toLowerCase() + '.' + (el.getAttribute('class') ?? '') : null);
  const hit = (sel) => { const el = document.querySelector(sel); if (!el) return null; const b = el.getBoundingClientRect(); return cls(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2)); };
  return {
    win: [innerWidth, innerHeight], dpr: devicePixelRatio, inner: [mozInnerScreenX, mozInnerScreenY], vv: [visualViewport.offsetLeft, visualViewport.offsetTop, visualViewport.width, visualViewport.height, visualViewport.scale], screen: [screen.width, screen.height],
    app: document.querySelector('.app')?.className ?? null, html: document.documentElement.className,
    box: r('.strip-box'), tile: r('.shares .game'), head: r('.shares .game .share-head'), fs: r('.shares .game .share-head .fs'), leave: r('.shares .game .share-head .stop:not(.fs)'), game: r('.shares .game .bonk'),
    hitFs: hit('.shares .game .share-head .fs'), hitLeave: hit('.shares .game .share-head .stop:not(.fs)'),
    fsEnabled: document.fullscreenEnabled, fsEl: cls(document.fullscreenElement), tileClass: document.querySelector('.shares .game')?.className ?? null,
    active: cls(document.activeElement), visible: document.visibilityState, focus: document.hasFocus(),
    activation: navigator.userActivation ? [navigator.userActivation.isActive, navigator.userActivation.hasBeenActive] : null,
  };
`;
const state = async (what) => { const s = await exec(STATE); note(`state (${what})`, s); return s; };
const events = async (what) => { const e = await exec('const e = window.__probe ?? []; window.__probe = []; return e;'); if (what) note(`events (${what})`, ...e.map((x) => `\n    ${JSON.stringify(x)}`)); return e; };

/** Where the page's top left corner is on the screen, in CSS pixels, found from a tap: what the page says of one. */
let off = { x: 0, y: 0, dpr: 1 };
const size = /(\d+)x(\d+)/.exec(String(adb('shell', 'wm', 'size')));
const W = Number(size[1]), H = Number(size[2]);
const calibrate = async (what) => {
  await events();
  const X = Math.round(W / 2), Y = Math.round(H * 0.62);
  adb('shell', 'input', 'tap', String(X), String(Y));
  await sleep(1200);
  const ev = (await events()).find((e) => e.type === 'pointerdown');
  const s = await exec('return { dpr: devicePixelRatio, inner: [mozInnerScreenX, mozInnerScreenY] }');
  off = ev ? { x: X / s.dpr - ev.x, y: Y / s.dpr - ev.y, dpr: s.dpr } : { x: s.inner[0], y: s.inner[1], dpr: s.dpr };
  note(`calibration (${what})`, { X, Y, ev, s, off });
};
const tap = async (sel, what = sel) => {
  const r = await exec('const el = document.querySelector(arguments[0]); if (!el) return null; const b = el.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 };', [sel]);
  if (!r) { note(`tap ${what}: not there`); return false; }
  const X = Math.round((r.x + off.x) * off.dpr), Y = Math.round((r.y + off.y) * off.dpr);
  note(`tap ${what}: page ${r.x.toFixed(1)},${r.y.toFixed(1)} = screen ${X},${Y}`);
  adb('shell', 'input', 'tap', String(X), String(Y));
  return true;
};

/** What Android and Firefox put over the page (a first-run screen, a dialog), tapped away until the page has the screen. */
const ui = () => { try { adb('shell', 'uiautomator', 'dump', '/sdcard/ui.xml'); return String(adb('shell', 'cat', '/sdcard/ui.xml')); } catch (e) { return ''; } };
const BUTTONS = /^(Wait|Continue|Not now|Skip|Start browsing|Save and continue|Save and start browsing|Got it|No thanks|Dismiss|OK)$/i;
/** One look at the screen: whether Android or Firefox has something over the page, and a tap on the button that puts it away. */
const lookAndTap = () => {
  const xml = ui();
  const texts = [...xml.matchAll(/text="([^"]+)"/g)].map((m) => m[1]);
  const dialog = texts.some((t) => /isn't responding|keeps stopping|has stopped/.test(t));
  let tapped = null;
  for (const m of xml.matchAll(/<node[^>]*>/g)) {
    const text = /text="([^"]*)"/.exec(m[0])?.[1] || /content-desc="([^"]*)"/.exec(m[0])?.[1] || '';
    const b = /bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/.exec(m[0]);
    if (b && BUTTONS.test(text)) {
      adb('shell', 'input', 'tap', String(Math.round((Number(b[1]) + Number(b[3])) / 2)), String(Math.round((Number(b[2]) + Number(b[4])) / 2)));
      tapped = text;
      break;
    }
  }
  return { texts, dialog, tapped };
};
const clearTheWay = async () => {
  for (let i = 0; i < 14; i++) {
    const { texts, dialog, tapped } = lookAndTap();
    if (!dialog && !tapped && await exec('return innerWidth') > 0) return true;
    note('in the way:', texts.slice(0, 24), 'tapped', tapped);
    screen(`way-${i}`);
    await sleep(2500);
  }
  return false;
};

const FS = '.shares .game .share-head .fs', LEAVE = '.shares .game .share-head .stop:not(.fs)';
try {
  await go(`${ORIGIN}/`);
  await exec(`
    const secret = arguments[0];
    localStorage.setItem('dave.test', 'true');
    localStorage.setItem('dave.rooms', JSON.stringify([{ secret, name: 'Room', addedAt: Date.now() }]));
    localStorage.setItem('dave.room', secret);
    localStorage.setItem('dave.name', 'Prober');
    localStorage.setItem('dave.telemetry', 'off');
  `, [randomBytes(16).toString('base64url')]);
  await go(`${ORIGIN}/`);
  note('user agent', await exec('return navigator.userAgent'));
  const ready = await waitFor('.callstrip button.join:not([disabled])', 60_000);
  await sleep(1500);
  if (!await clearTheWay()) note('the page never got the screen');
  screen('loaded');
  await state('loaded');
  if (!ready) { await state('not ready'); throw new Error('the room did not connect'); }

  // What every tap does on its way through the page: heard first, on the window, changing nothing.
  await exec(`
    window.__probe = [];
    const t0 = performance.now();
    const cls = (el) => (el instanceof Element ? el.tagName.toLowerCase() + '.' + (el.getAttribute('class') ?? '') : String(el));
    for (const type of ['pointerdown', 'pointerup', 'pointercancel', 'mousedown', 'mouseup', 'click', 'contextmenu', 'fullscreenchange', 'fullscreenerror']) {
      window.addEventListener(type, (e) => {
        const entry = { t: Math.round(performance.now() - t0), type, target: cls(e.target), x: e.clientX === undefined ? undefined : Math.round(e.clientX * 10) / 10, y: e.clientY === undefined ? undefined : Math.round(e.clientY * 10) / 10, pid: e.pointerId, ptype: e.pointerType, trusted: e.isTrusted };
        window.__probe.push(entry);
        setTimeout(() => { entry.prevented = e.defaultPrevented; });
      }, { capture: true, passive: true });
    }
  `);
  await calibrate('page');
  if (off.y === 0) note('the calibration tap did not reach the page');

  await tap('.callstrip button.join', 'Join');
  await waitFor('.callstrip button.room-leave');
  await sleep(1500);
  screen('in-call');
  await tap('.callstrip .strip-who', 'the call row');
  await waitFor('.strip-box', 5000);
  await sleep(800);
  screen('box');
  await state('box open');

  for (const game of ['Puff Puff Pow', 'Bonk', 'Clink']) {
    note(`\n==== ${game} ====`);
    const slug = game.toLowerCase().replace(/ /g, '-');
    await clearTheWay();
    await calibrate('page');
    // A film of it, as the screen shows it.
    const film = spawn('adb', ['shell', 'screenrecord', '--time-limit', '120', '--bit-rate', '2000000', `/sdcard/${slug}.mp4`], { stdio: 'ignore' });
    await sleep(1000);
    if (!await exec('return !!document.querySelector(".strip-box")')) { await tap('.callstrip .strip-who', 'the call row'); await waitFor('.strip-box', 5000); await sleep(800); }
    await tap(`.strip-box button[aria-label="Play ${game}"]`, `Play ${game}`);
    await waitFor('.shares .game .bonk');
    await sleep(3000);
    if (await exec('return !!document.querySelector(".strip-box")')) { note('the box is still open: a tap on the chat'); await tap('.chat-log', 'the chat'); await sleep(1500); }
    screen(`${slug}-playing`);
    await state('playing');
    await events('up to here');

    // Fullscreen by its button, and out of it by the same.
    await tap(FS, 'Fullscreen');
    await sleep(2500);
    await clearTheWay(); // Android's word on how to leave fullscreen, the first time
    await events('after the tap on Fullscreen');
    let s = await state('after the tap on Fullscreen');
    screen(`${slug}-fullscreen`);
    if (s.fsEl) {
      await calibrate('fullscreen');
      await tap(FS, 'Leave fullscreen');
      await sleep(2500);
      await events('after the tap on Leave fullscreen');
      s = await state('after the tap on Leave fullscreen');
      screen(`${slug}-after-leave-fullscreen-tap`);
      note(`RESULT ${game}: Leave fullscreen ${s.fsEl ? 'DID NOTHING' : 'left fullscreen'}`);
      if (s.fsEl) { await exec('document.exitFullscreen()'); await sleep(1500); }
      await calibrate('page again');
      // Fullscreen once more, and out of the game from there.
      await tap(FS, 'Fullscreen');
      await sleep(2500);
      await clearTheWay();
      s = await state('fullscreen again');
      if (s.fsEl) await calibrate('fullscreen again');
    } else note(`RESULT ${game}: Fullscreen DID NOTHING`);
    await events();
    await tap(LEAVE, 'Leave game');
    await sleep(2500);
    await events('after the tap on Leave game');
    s = await state('after the tap on Leave game');
    screen(`${slug}-after-leave-tap`);
    note(`RESULT ${game}: Leave game ${s.game ? 'DID NOTHING' : 'left the game'}${s.fsEl ? ', still in fullscreen' : ''}`);
    if (s.game) {
      // Out of it by script, for the next game.
      await exec('document.querySelector(arguments[0]).click()', [LEAVE]);
      await sleep(1500);
      if (await exec('return !!document.fullscreenElement')) { await exec('document.exitFullscreen()'); await sleep(1500); }
      await state('after a click by script on Leave game');
    }
    try { adb('shell', 'pkill', '-INT', 'screenrecord'); } catch { /* ended by itself */ }
    await sleep(2500);
    film.kill();
    try { adb('pull', `/sdcard/${slug}.mp4`, `out/${slug}.mp4`); } catch (e) { note('no film', String(e).slice(0, 200)); }
  }
} catch (e) {
  note('failed:', String(e?.stack ?? e));
  screen('failed');
  try { await state('failed'); } catch { /* no page to ask */ }
} finally {
  try { await wd('DELETE', S); } catch { /* gone */ }
}
