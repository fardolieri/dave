// Films the phone scene by scene (adb screenrecord, one file each) and Bob's window all along (CDP screencast, a picture
// for each change, named by its time). Every tap is a finger's (`adb shell input`), and written down with its time.
import { execFileSync, spawn } from 'node:child_process';
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { chromium } from 'playwright-core';

const OUT = '../out', ORIGIN = 'https://dave-pr-343.danielmittereder.workers.dev', DEVTOOLS = 'http://127.0.0.1:9222';
const W = 720, H = 1600;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const note = (...a) => { const line = `${new Date().toISOString().slice(11, 23)} ${a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join(' ')}`; console.log(line); appendFileSync(`${OUT}/notes.txt`, `${line}\n`); };
const adb = (...args) => { try { return String(execFileSync('adb', args, { maxBuffer: 64 << 20, stdio: ['ignore', 'pipe', 'pipe'], timeout: 30_000 })).trim(); } catch (e) { return `adb ${args.join(' ')} failed: ${e.message.slice(0, 200)}`; } };
let shots = 0;
const screen = (name) => { try { writeFileSync(`${OUT}/${String(++shots).padStart(2, '0')}-${name}.png`, execFileSync('adb', ['exec-out', 'screencap', '-p'], { maxBuffer: 64 << 20 })); } catch (e) { note('screencap failed', String(e)); } };
const marks = {}; let scene = null;
const mark = (what, extra = {}) => { note('mark', scene ?? '-', what, extra); if (scene) marks[scene].events.push({ t: Date.now(), what, ...extra }); };

// ---- the page on the phone, over the DevTools protocol.
let cdp = null;
const targets = async () => (await (await fetch(`${DEVTOOLS}/json/list`)).json());
async function attach(tries = 30) {
  for (let i = 0; i < tries; i++) {
    try { const page = (await targets()).find((t) => t.type === 'page' && t.url.startsWith(ORIGIN)); if (page) return await connect(page.webSocketDebuggerUrl); } catch { adb('forward', 'tcp:9222', 'localabstract:chrome_devtools_remote'); }
    await sleep(1000);
  }
  return null;
}
const connect = (url) => new Promise((resolve, reject) => {
  const ws = new WebSocket(url); let id = 0; const waiting = new Map();
  ws.onmessage = (m) => { const msg = JSON.parse(m.data); if (waiting.has(msg.id)) { waiting.get(msg.id)(msg); waiting.delete(msg.id); } };
  ws.onerror = (e) => reject(new Error(`devtools: ${e.message ?? e.type}`));
  ws.onopen = () => resolve({ close: () => ws.close(), send: (method, params = {}) => new Promise((res, rej) => { const n = ++id; const late = setTimeout(rej, 15_000, new Error(`${method}: no answer`)); waiting.set(n, (msg) => { clearTimeout(late); msg.error ? rej(new Error(msg.error.message)) : res(msg.result); }); ws.send(JSON.stringify({ id: n, method, params })); }) });
});
const evaluate = async (expression) => {
  const r = await cdp.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error(`evaluate: ${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}`);
  return r.result.value;
};
const detach = () => { cdp?.close(); cdp = null; };
async function until(what, check, ms = 40_000) {
  const end = Date.now() + ms;
  while (Date.now() < end) { try { const v = await check(); if (v) return v; } catch {} await sleep(250); }
  note(`waited ${ms / 1000} s for ${what}: no`); screen(`no-${what.replace(/\W+/g, '-')}`); return false;
}

// ---- fingers.
const tapAt = (x, y, what) => { mark(`tap ${what}`, { x: Math.round(x), y: Math.round(y) }); const at = [String(Math.round(x)), String(Math.round(y))]; adb('shell', 'input', 'swipe', ...at, ...at, '90'); };
let top = null; // where the page starts on the screen, under Chrome's bar
async function calibrate() {
  await evaluate(`addEventListener('pointerdown', (e) => { window.__at = [e.clientX, e.clientY, innerWidth, innerHeight]; }, true)`);
  adb('shell', 'input', 'tap', String(W / 2), String(H / 2));
  const at = await until('a tap told', () => evaluate('window.__at'), 8_000);
  if (!at) return;
  const scale = W / at[2]; top = H / 2 - at[1] * scale; note('page from', top, 'scale', scale, at);
}
const boxOf = (sel, text) => evaluate(`(() => { const e = [...document.querySelectorAll(${JSON.stringify(sel)})].find((e) => e.getClientRects().length && ${text ? `e.textContent.includes(${JSON.stringify(text)})` : 'true'}); if (!e) return null; const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2, innerWidth]; })()`);
async function tap(sel, text, what = text ?? sel) {
  const b = await until(what, () => boxOf(sel, text), 15_000);
  if (!b) throw new Error(`nothing to tap: ${what}`);
  await sleep(250);
  const [x, y, w] = await boxOf(sel, text) ?? b;
  tapAt(x * W / w, y * W / w + top, what);
}
/** What Android itself shows: a node by its text, with its place. */
function onScreen(re) {
  adb('shell', 'uiautomator', 'dump', '/sdcard/ui.xml');
  const xml = adb('exec-out', 'cat', '/sdcard/ui.xml');
  writeFileSync(`${OUT}/ui-last.xml`, xml);
  for (const m of xml.matchAll(/<node [^>]*>/g)) {
    const text = `${m[0].match(/ text="([^"]*)"/)?.[1] ?? ''}|${m[0].match(/ content-desc="([^"]*)"/)?.[1] ?? ''}`;
    const b = m[0].match(/bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/);
    if (b && re.test(text)) return { x: (+b[1] + +b[3]) / 2, y: (+b[2] + +b[4]) / 2, text };
  }
  return null;
}

/** Unlocked, dave in view, Bob's conversation open, whatever came before. */
async function atConversation() {
  adb('shell', 'wm', 'dismiss-keyguard'); await sleep(4000); detach();
  cdp = await attach(3);
  const seen = cdp && await evaluate('document.visibilityState').catch(() => null) === 'visible';
  if (!seen) { note('dave opened anew'); detach(); adb('shell', 'am', 'start', '-a', 'android.intent.action.VIEW', '-d', ORIGIN, 'com.android.chrome'); await sleep(10_000); cdp = await attach(30); }
  await until('dave connected', () => evaluate(`!!document.querySelector('.chat-field > textarea:enabled')`));
  if (!(await evaluate(`!!document.querySelector('.private-head')`))) { await evaluate(`document.querySelector('button.avatar[aria-label="Bob"]').click()`); }
  await drawn(); await calibrate(); await drawn();
}

// ---- filming.
async function film(name, act) {
  scene = name; marks[name] = { t0: Date.now(), events: [] };
  const p = spawn('adb', ['shell', 'screenrecord', '--size', `${W}x${H}`, '--bit-rate', '12000000', `/sdcard/${name}.mp4`], { stdio: 'ignore' });
  const ended = new Promise((r) => p.on('exit', r));
  await sleep(1500);
  try { await act(); } catch (e) { note('SCENE FAILED', name, String(e.message)); screen(`failed-${name}`); }
  await sleep(1200);
  adb('shell', 'pkill', '-2', 'screenrecord');
  await Promise.race([ended, sleep(8000)]);
  await sleep(500);
  note(adb('pull', `/sdcard/${name}.mp4`, `${OUT}/${name}.mp4`)); marks[name].t1 = Date.now(); scene = null;
  screen(`after-${name}`);
  writeFileSync(`${OUT}/marks.json`, JSON.stringify(marks, null, 1));
}
const notes = () => [...adb('shell', 'dumpsys', 'notification', '--noredact').matchAll(/android\.(title|text)=String \(([\s\S]*?)\)\n/g)].map((m) => `${m[1]}: ${m[2]}`).slice(0, 8);
const power = () => adb('shell', 'input', 'keyevent', 'KEYCODE_POWER');
const locked = () => /isKeyguardShowing=true|mKeyguardShowing=true|showing=true/.test(adb('shell', 'dumpsys', 'window', 'policy') + adb('shell', 'dumpsys', 'window'));
/** The lock screen, lit: the power button, a moment, and the screen on again. */
async function lockScreen() { power(); await sleep(3000); adb('shell', 'input', 'keyevent', 'KEYCODE_WAKEUP'); await sleep(2500); note('lock screen shown', locked()); }
/** Until the page has drawn what it shows, which this phone without a GPU takes seconds for. */
const drawn = async () => { await evaluate('new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(() => requestAnimationFrame(() => r(1)), 300))))').catch(() => {}); await sleep(1500); };

// ---- Bob, on the runner.
const secret = randomBytes(16).toString('base64url');
const SEED = (name, picture, asked) => ({ test: 'true', rooms: JSON.stringify([{ secret, name: 'Friday crew', addedAt: Date.now() }]), room: secret, name, picture, telemetry: 'off', ...(asked ? { pushAsked: 'true' } : {}) });
const browser = await chromium.launch({ channel: 'chrome', args: ['--force-device-scale-factor=2', '--hide-scrollbars'] });
const context = await browser.newContext({ viewport: { width: 520, height: 400 } });
await context.addInitScript((seed) => { if (!localStorage.getItem('dave.test')) for (const [k, v] of Object.entries(seed)) localStorage.setItem(`dave.${k}`, v); }, SEED('Bob', '🦊', true));
const bob = await context.newPage(); bob.setDefaultTimeout(20_000);
bob.on('response', (r) => { if (r.url().includes('/push/')) mark(`Bob ${r.url().split('/push/')[1]} ${r.status()}`); });
await bob.goto(ORIGIN);
await bob.locator('.chat-field > textarea:enabled').waitFor();
mkdirSync(`${OUT}/bob`, { recursive: true });
const cast = await context.newCDPSession(bob);
cast.on('Page.screencastFrame', (f) => { writeFileSync(`${OUT}/bob/${Math.round(f.metadata.timestamp * 1000)}.jpg`, Buffer.from(f.data, 'base64')); void cast.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {}); });
await cast.send('Page.startScreencast', { format: 'jpeg', quality: 92 });
const say = async (text) => {
  const field = bob.locator('.chat-field > textarea:visible').last();
  await field.click(); await bob.keyboard.type(text, { delay: 65 }); await sleep(250);
  mark(`Bob sends ${text}`); await bob.keyboard.press('Enter');
};
/** Until the phone's notification says `text`. */
const told = (text) => until(`a notification: ${text}`, () => notes().some((l) => l.includes(text)), 40_000).then((ok) => { mark(`notified ${text} ${ok}`); note(notes()); return ok; });

// ---- the phone.
for (let i = 0; i < 5 && locked(); i++) { adb('shell', 'wm', 'dismiss-keyguard'); await sleep(3000); }
note('locked at the start', locked());
adb('shell', 'am', 'start', '-a', 'android.intent.action.VIEW', '-d', ORIGIN, 'com.android.chrome');
await sleep(12_000);
for (let i = 0; i < 3 && locked(); i++) { adb('shell', 'wm', 'dismiss-keyguard'); await sleep(3000); }
screen('start');
cdp = await attach(60);
if (!cdp) { screen('no-page'); note('no page to drive'); await browser.close(); process.exit(0); }
await cdp.send('Runtime.enable');
const seed = SEED('Alice', '🐙', false);
await evaluate(`(() => { localStorage.clear(); for (const [k, v] of Object.entries(${JSON.stringify(seed)})) localStorage.setItem('dave.' + k, v); location.reload(); return true; })()`).catch(() => {});
await sleep(4000); detach(); cdp = await attach();
await until('Alice connected', () => evaluate(`!!document.querySelector('.chat-field > textarea:enabled')`));
await until('a service worker', () => evaluate('navigator.serviceWorker.ready.then(() => true)'));
await evaluate('location.reload()').catch(() => {}); await sleep(4000); detach(); cdp = await attach();
await until('Alice connected again', () => evaluate(`!!document.querySelector('.chat-field > textarea:enabled')`));
note('served by the worker', await evaluate('navigator.serviceWorker.controller !== null').catch(String));
await until('Bob on the line', () => evaluate(`!!document.querySelector('button.avatar[aria-label="Bob"]')`));
await sleep(3000);
await calibrate(); await sleep(1500);
// The first look at a person's page takes this phone seconds to draw: her own, which asks nothing, before the film.
await tap('button.avatar[aria-label="Alice (you)"]', null, 'herself').catch((e) => note(String(e))); await drawn(); await sleep(4000); screen('warm');
adb('shell', 'input', 'keyevent', 'KEYCODE_BACK'); await sleep(3000); await drawn();
screen('room');
note('UA', await evaluate('navigator.userAgent'), await evaluate('Notification.permission'));

/** The page's own movements five times slower, sped back up in the cut: this phone draws few pictures a second. */
const slowly = async () => { await cdp.send('Animation.enable'); await cdp.send('Animation.setPlaybackRate', { playbackRate: 0.2 }); };
const FULL = 'Pizza tonight?', SENDER = 'BobNew message', HIDDEN = 'DaveNew message';
/** A tap on one of the three pictures, until it is the one chosen and has arrived. */
const pick = async (text, name) => {
  await tap('dialog.notes[open] .note-looks label', text, name);
  await until(`${name} chosen`, () => evaluate(`[...document.querySelectorAll('dialog.notes[open] .note-looks label')].find((e) => e.textContent.includes(${JSON.stringify(text)})).querySelector('input').checked`), 8_000);
  await sleep(2600); screen(name);
};
const openBell = async () => { await tap('.private-head .notes-bell', null, 'bell'); await until('the settings', () => evaluate(`!!document.querySelector('dialog.notes[open]')`), 15_000); await drawn(); };
const closeBell = () => tap('dialog.notes[open] button', 'Close');

await film('1-ask', async () => {
  await tap('button.avatar[aria-label="Bob"]', null, 'Bob');
  await until('the question', () => evaluate(`!!document.querySelector('dialog.notes[open]')`));
  mark('question'); await drawn(); mark('question drawn'); await sleep(3000); screen('question');
  await slowly();
  for (const [text, name] of [[SENDER, 'pick-sender'], [HIDDEN, 'pick-hidden'], [FULL, 'pick-full']]) await pick(text, name);
  await tap('dialog.notes[open] button', 'Enable');
  await sleep(1200);
  const allow = await until('Allow', () => onScreen(/^(Allow|ALLOW)\|/), 20_000);
  screen('allow');
  if (allow) tapAt(allow.x, allow.y, 'Allow');
  await until('subscribed', () => evaluate(`!!localStorage.getItem('dave.pushSub')`), 45_000);
  mark('subscribed'); await drawn(); await sleep(2500);
});
note('permission', await evaluate('Notification.permission').catch(String), 'subscribed to', await evaluate(`new URL(JSON.parse(localStorage.getItem('dave.pushSub')).endpoint).host`).catch(String));
detach();
await bob.locator('button.avatar[aria-label="Alice"]:visible').first().click();
await bob.locator('.private-head').waitFor(); await sleep(1500);

const davesPages = async () => (await targets().catch(() => [])).filter((t) => t.type === 'page' && t.url.startsWith(ORIGIN)).length;
await film('2-close', async () => {
  // Chrome's button with the number of tabs, beside its ⋮; then the ✕ on dave's.
  tapAt(592, 135, 'the tabs'); await sleep(5000); screen('tabs');
  const x = await until('the ✕ of the tab', () => onScreen(/\|Close/i), 20_000);
  if (!x) throw new Error('no ✕');
  note('the ✕ says', x.text); tapAt(x.x, x.y, 'close'); await sleep(5000); screen('closed');
  mark('home'); adb('shell', 'input', 'keyevent', 'KEYCODE_HOME'); await sleep(4000);
  mark('lock'); power(); await sleep(1500);
});
await until('dave closed', async () => (await davesPages()) === 0, 25_000); note("dave's pages now", await davesPages());
note('pages after closing', await targets().then((l) => l.map((t) => `${t.type} ${t.url}`), String), 'Chrome runs:', adb('shell', 'pidof', 'com.android.chrome'));
await sleep(3000);

adb('shell', 'input', 'keyevent', 'KEYCODE_WAKEUP'); await sleep(3000); note('lock screen shown', locked()); screen('lock-screen');
await film('3-push', async () => {
  await sleep(800);
  await say('Pizza tonight?'); await told('Pizza tonight?'); await sleep(5000); screen('one');
  await say('8 at my place 🍕'); await told('8 at my place'); await sleep(6500); screen('two');
});

await film('4-open', async () => {
  await sleep(1000);
  {
    // By way of the unlocked phone's own list: the lock screen lets no tap of a machine's through.
    mark('unlock'); adb('shell', 'wm', 'dismiss-keyguard'); await sleep(4000); mark('shade'); adb('shell', 'cmd', 'statusbar', 'expand-notifications'); await sleep(5000);
    const m = await until('the notification in the list', () => onScreen(/8 at my place|Pizza tonight|^Bob\|/), 15_000); screen('shade');
    if (m) { tapAt(m.x, m.y, 'the notification in the list'); await sleep(3000); }
  }
  cdp = await attach(40);
  if (cdp) await until('the conversation', () => evaluate(`!!document.querySelector('.private-head') && [...document.querySelectorAll('.chat.private .msg-text')].some((e) => e.textContent.includes('my place'))`), 40_000);
  mark('conversation'); if (cdp) await drawn(); await sleep(4000); screen('opened');
});
note("dave's pages once tapped", await davesPages()); note('notifications once read', notes());
await atConversation();

await film('5-settings', async () => {
  await openBell(); await sleep(1500); screen('settings');
  await slowly();
  await pick(HIDDEN, 'bell-hidden'); await pick(SENDER, 'bell-sender');
  await closeBell(); await drawn(); await sleep(1000);
});

/** Locked with dave behind it, Bob writes, and the notification says what `kind` lets it. */
const variant = async (name, text, expected) => { await lockScreen(); await film(name, async () => {
  await say(text); await told(expected); await sleep(5000); screen(name);
}); };
await variant('6-sender', 'bring the good dice', 'New message');
await atConversation(); note('after reading', notes());
await openBell().then(() => pick(HIDDEN, 'hidden')).then(closeBell).catch((e) => note(String(e)));
await sleep(1500);
await variant('7-private', 'and the snacks', 'New message');
await atConversation();

await film('8-mute', async () => {
  await openBell(); await sleep(1500);
  await tap('dialog.notes[open] .note-looks ~ label.check input', null, 'From Bob'); await drawn(); await sleep(1500); screen('from-bob');
  await closeBell(); await drawn(); await sleep(3000); screen('muted');
});
await sleep(500);
await cast.send('Page.stopScreencast').catch(() => {});
detach(); await browser.close();
note('done'); process.exit(0);

// Shot for take seven: the pictures without the phone's own flash on a tap.
