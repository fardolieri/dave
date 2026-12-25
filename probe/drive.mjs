// Drives Safari on the simulated iPhone with taps (Appium), once with the text field as it was and once as it is now.
import { execFileSync } from 'node:child_process';
import { appendFileSync, readdirSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { crc32, deflateSync } from 'node:zlib';
const OUT = 'out', ORIGIN = 'http://localhost:4179', DEV = process.env.DEV;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const note = (...a) => { const line = `${new Date().toISOString().slice(11, 19)} ${a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join(' ')}`; console.log(line); appendFileSync(`${OUT}/notes.txt`, `${line}\n`); };
const run = (cmd, ...args) => { try { return String(execFileSync(cmd, args, { timeout: 30_000 })).trim(); } catch (e) { return `${cmd} failed: ${e.stderr ?? e.message}`; } };
let shots = 0;
const screen = (name) => run('xcrun', 'simctl', 'io', DEV, 'screenshot', `${OUT}/${String(++shots).padStart(2, '0')}-${name}.png`);

let sid = '';
async function wd(method, path, body) {
  const r = await fetch(`http://127.0.0.1:4723${path.startsWith('/session') && !sid ? path : `/session/${sid}${path}`}`, { method, headers: { 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const { value } = await r.json();
  if (value?.error) throw new Error(`${path}: ${value.error}: ${String(value.message).slice(0, 300)}`);
  return value;
}
const mobile = (cmd, args) => wd('POST', '/execute/sync', { script: `mobile: ${cmd}`, args: [args] });
const context = (name) => wd('POST', '/context', { name });
let web = '';
const page = async (body, ...args) => { await context(web); return wd('POST', '/execute/sync', { script: body, args }); };
/** Native elements matching a predicate. */
const find = async (predicate) => { await context('NATIVE_APP'); return (await wd('POST', '/elements', { using: '-ios predicate string', value: predicate })).map((e) => Object.values(e)[0]); };
const click = (el) => wd('POST', `/element/${el}/click`, {});
const tapAt = async (x, y) => { await context('NATIVE_APP'); await mobile('tap', { x: Math.round(x), y: Math.round(y) }); };

const wda = (() => { try { return readdirSync('wda').filter((f) => f.endsWith('.app')).map((f) => `${process.cwd()}/wda/${f}`)[0]; } catch { return undefined; } })();
const caps = (prebuilt) => ({ capabilities: { alwaysMatch: { platformName: 'iOS', browserName: 'Safari', 'appium:automationName': 'XCUITest', 'appium:udid': DEV, 'appium:safariInitialUrl': `${ORIGIN}/`, 'appium:connectHardwareKeyboard': false, 'appium:newCommandTimeout': 300, 'appium:wdaLaunchTimeout': 300_000, 'appium:webviewConnectTimeout': 30_000, ...(prebuilt ? { 'appium:usePreinstalledWDA': true, 'appium:prebuiltWDAPath': prebuilt } : {}) } } });
// Whatever breaks is seen in the artifact, and the run ends within its time.
const giveUp = (why) => { note('stopped', String(why?.stack ?? why).slice(0, 600)); screen('stopped'); process.exit(0); };
process.on('uncaughtException', giveUp); process.on('unhandledRejection', giveUp);
let s;
try { s = await wd('POST', '/session', caps(wda)); } catch (e) { note('the prebuilt driver did not start', String(e)); s = await wd('POST', '/session', caps(undefined)); }
sid = s.sessionId;
note('session', s.capabilities?.platformVersion ?? '', s.capabilities?.deviceName ?? '', 'prebuilt', !!wda);
for (let i = 0; i < 15 && !web; i++) { web = (await wd('GET', '/contexts')).find((c) => c.startsWith('WEBVIEW')) ?? ''; if (!web) await sleep(2000); }

setTimeout(() => giveUp('out of time'), 600_000).unref();
/** Dave open in Safari, and its text field ready to write in. */
async function ready() {
  for (let i = 0; i < 40; i++) {
    if (await page(`return location.origin === arguments[0] && document.readyState === 'complete' && !!document.querySelector('.app, form, main, body > *')`, ORIGIN).catch(() => false)) return true;
    if (i % 10 === 0) await context(web).then(() => wd('POST', '/url', { url: `${ORIGIN}/` })).catch((e) => note('not opened yet', String(e).slice(0, 200)));
    await sleep(1500);
  }
  note('dave did not open', await page('return location.href').catch(String)); return false;
}
await ready(); screen('opened');
const room = randomBytes(16).toString('base64url');
await page(`localStorage.clear(); localStorage.setItem('dave.test','true'); localStorage.setItem('dave.rooms', JSON.stringify([{ secret: arguments[0], name: 'Probe', addedAt: Date.now() }])); localStorage.setItem('dave.room', arguments[0]); localStorage.setItem('dave.name','Alice'); localStorage.setItem('dave.telemetry','off'); location.reload();`, room);
for (let i = 0; i < 40; i++) { await sleep(1000); if (await page(`return !!document.querySelector('.chat-field > textarea:enabled')`).catch(() => false)) break; }
note('page', await page(`return [location.href.slice(0, 30), isSecureContext, navigator.userAgent, !!document.querySelector('.chat-field > textarea:enabled')]`));
const listen = () => page(`window.__log = []; for (const t of ['paste', 'beforeinput', 'pointerdown']) document.addEventListener(t, (e) => window.__log.push({ t, trusted: e.isTrusted, ...(t === 'pointerdown' ? { x: e.clientX, y: e.clientY } : t === 'paste' ? { files: [...(e.clipboardData?.files ?? [])].map((f) => [f.name, f.type, f.size]), types: [...(e.clipboardData?.types ?? [])] } : { kind: e.inputType, data: e.data }) }), true);`);
/** The text field where it is on the screen, as iOS has it: Safari zooms the page as the field takes the focus. */
const field = async () => {
  const [el] = await find(`type == 'XCUIElementTypeTextView'`);
  if (!el) { note('no text field on the screen'); screen('no-field'); return { x: 0, y: 0, cx: 1, cy: 1 }; }
  const b = await wd('GET', `/element/${el}/rect`);
  return { ...b, cx: b.x + b.width / 2, cy: b.y + b.height / 2 };
};
const focused = () => page(`return document.activeElement === document.querySelector('.chat-field > textarea')`);
const state = () => page(`const t = document.querySelector('.chat-field > textarea'); return { value: t.value, sel: [t.selectionStart, t.selectionEnd], mirror: document.querySelector('.chat-mirror').textContent.replace(/\\u200b/g, ''), staged: [...document.querySelectorAll('.staged li .name')].map((n) => n.textContent), inside: t.childElementCount, focus: document.activeElement === t };`);
const pastes = () => page(`return window.__log.splice(0).filter((x) => x.t === 'paste')`);
const clear = async () => { await page(`document.querySelectorAll('.staged .unstage').forEach((b) => b.click()); const t = document.querySelector('.chat-field > textarea'); t.value = ''; t.dispatchEvent(new Event('input', { bubbles: true })); window.__log.length = 0;`); };
const key = async (name) => {
  const [el] = await find(`(type == 'XCUIElementTypeKey' OR type == 'XCUIElementTypeButton') AND name ==[c] '${name}'`);
  if (!el) {
    note('no key', name);
    if (!key.told) { key.told = true; const all = await find(`type == 'XCUIElementTypeKey' OR type == 'XCUIElementTypeButton'`); const names = []; for (const e of all.slice(0, 70)) names.push(await wd('GET', `/element/${e}/attribute/name`).catch(() => '?')); note('keys and buttons there', names); screen('no-key'); }
    return;
  }
  await click(el);
};
const type = async (keys) => { for (const k of keys) await key(k === ' ' ? 'space' : k); await sleep(500); };
/** Long press, then Paste in the menu that comes; every entry of the menu is noted. */
async function menuPaste(id) {
  const f = await field();
  await context('NATIVE_APP');
  await mobile('touchAndHold', { x: Math.round(f.x + 100), y: Math.round(f.cy), duration: 1.0 });
  await sleep(1200);
  let items = await find(`type == 'XCUIElementTypeMenuItem'`);
  const names = [];
  for (const el of items.slice(0, 8)) names.push(await wd('GET', `/element/${el}/attribute/name`).catch(() => '?'));
  screen(`${id}-menu`);
  const [paste] = await find(`name == 'Paste' OR label == 'Paste'`);
  if (!paste && !menuPaste.told) { menuPaste.told = true; const all = await find(`type == 'XCUIElementTypeButton' OR type == 'XCUIElementTypeMenuItem' OR type == 'XCUIElementTypeStaticText'`); const seen = []; for (const e of all.slice(0, 40)) seen.push(await wd('GET', `/element/${e}/attribute/label`).catch(() => '?')); note('no Paste among', seen); }
  if (paste) { await click(paste).catch((e) => note('Paste not tapped', String(e))); await sleep(1500); }
  const [allow] = await find(`name == 'Allow Paste'`);
  if (allow) { await click(allow); await sleep(1500); }
  return { menu: names, paste: !!paste };
}

/** A PNG in one colour. */
function png(w, h, rgb) {
  const chunk = (type, data) => { const b = Buffer.concat([Buffer.from(type), data]), o = Buffer.alloc(b.length + 8); o.writeUInt32BE(data.length, 0); b.copy(o, 4); o.writeUInt32BE(crc32(b), b.length + 4); return o; };
  const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head.set([8, 2, 0, 0, 0], 8);
  const rows = Buffer.alloc(h * (1 + w * 3)); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) rows.set(rgb, y * (1 + w * 3) + 1 + x * 3);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]);
}
writeFileSync(`${OUT}/pic.png`, png(320, 200, [60, 200, 100]));
const html = Buffer.from('<b>bold</b> and <i>slanted</i>').toString('hex');
const copy = (what) => {
  const set = what === 'picture' ? `set the clipboard to (read (POSIX file "${process.cwd()}/${OUT}/pic.png") as «class PNGf»)` : `set the clipboard to {«class HTML»:«data HTML${html}», string:"bold and slanted"}`;
  return [run('osascript', '-e', set), run('xcrun', 'simctl', 'pbsync', 'host', DEV)].filter(Boolean).join(' | ') || 'ok';
};

const results = {};
for (const id of ['was', 'now']) {
  const got = (results[id] = {});
  const step = async (name, fn) => { try { got[name] = await fn(); } catch (e) { got[name] = `failed: ${String(e).slice(0, 200)}`; } note(id, name, got[name]); };
  await context(web); await wd('POST', '/url', { url: `${ORIGIN}/?${id}` }); await sleep(1500);
  for (let i = 0; i < 40 && !(await page(`return !!document.querySelector('.chat-field > textarea:enabled')`).catch(() => false)); i++) await sleep(1000);
  await listen();
  await page(`document.querySelector('.chat-field > textarea').style.webkitUserModify = arguments[0];`, id === 'was' ? 'read-only' : '');
  await clear();
  await sleep(800);
  note(`==== the field ${id === 'was' ? 'as it was' : 'as it is now'}: user-modify`, await page(`return getComputedStyle(document.querySelector('.chat-field > textarea')).webkitUserModify`));
  let f = await field(); await tapAt(f.cx, f.cy); await sleep(2500);
  note('the field', f); screen(`${id}-focused`);
  await step('focused by a tap', focused);
  await step('typed, autocorrected', async () => { await type('teh cat '); return state(); });
  screen(`${id}-typed`);
  await step('Return and a second line', async () => { await key('return'); await type('dogs'); return state(); });
  await step('two deleted', async () => { await key('delete'); await key('delete'); await sleep(300); return state(); });
  screen(`${id}-two-lines`);
  await step('undo', async () => { await page(`document.execCommand('undo')`); await sleep(300); return state(); });
  await step('a word picked by a double tap, typed over', async () => {
    await clear(); await type('one two');
    f = await field(); await context('NATIVE_APP'); await mobile('doubleTap', { x: Math.round(f.x + 60), y: Math.round(f.cy) }); await sleep(800);
    const picked = (await state()).sel; screen(`${id}-picked`); await key('x'); await sleep(400);
    return { picked, ...(await state()) };
  });
  await step('formatted text copied', async () => copy('text'));
  await step('formatted text pasted', async () => { await clear(); const m = await menuPaste(`${id}-text`); return { ...m, pastes: await pastes(), ...(await state()) }; });
  await step('a picture copied', async () => copy('picture'));
  await step('the picture pasted', async () => { await clear(); const m = await menuPaste(`${id}-picture`); const p = await pastes(); screen(`${id}-picture-in`); return { ...m, pastes: p, ...(await state()) }; });
  await step('sent', async () => { await clear(); if (!(await focused())) { f = await field(); await tapAt(f.cx, f.cy); await sleep(1500); } await type('hi'); await page(`document.querySelector('.chat-input > button').click()`); await sleep(1000); return { last: await page(`return [...document.querySelectorAll('.chat-log .msg-text')].at(-1)?.textContent ?? null`), ...(await state()) }; });
}
// What differs, step by step ("sent" by its own letter).
for (const k of Object.keys(results.was)) note(JSON.stringify(results.was[k]) === JSON.stringify(results.now[k]) ? 'SAME  ' : 'DIFFER', k);
await wd('DELETE', '', undefined).catch(() => {});
process.exit(0);
