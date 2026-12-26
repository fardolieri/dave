// Drives Safari on the simulated iPhone with taps (Appium), once with the fields' text as it was and once at 16px.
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

setTimeout(() => giveUp('out of time'), 1_080_000).unref();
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
/** The text field where it is on the screen, as iOS has it: Safari zooms the page as the field takes the focus. */
const field = async () => {
  const [el] = await find(`type == 'XCUIElementTypeTextView'`);
  if (!el) { note('no text field on the screen'); screen('no-field'); return { x: 0, y: 0, cx: 1, cy: 1 }; }
  const b = await wd('GET', `/element/${el}/rect`);
  return { ...b, cx: b.x + b.width / 2, cy: b.y + b.height / 2 };
};
const SEL = '.chat-field > textarea';
/** A fresh page in this look, in the app as built (`now`) or with the rule for iOS taken out (`was`). */
async function fresh(id, theme, noRoom) {
  await context(web);
  await page(`localStorage.clear(); if (!arguments[2]) { localStorage.setItem('dave.rooms', JSON.stringify([{ secret: arguments[0], name: 'Probe', addedAt: Date.now() }])); localStorage.setItem('dave.room', arguments[0]); } localStorage.setItem('dave.test','true'); localStorage.setItem('dave.name','Alice'); localStorage.setItem('dave.telemetry','off'); if (arguments[1]) localStorage.setItem('dave.theme', arguments[1]);`, room, theme ?? null, !!noRoom);
  await wd('POST', '/url', { url: `${ORIGIN}/?${id}${++fresh.n}` });
  for (let i = 0; i < 30; i++) { await sleep(700); if (await page(`return !!document.querySelector(arguments[0])`, noRoom ? 'input' : `${SEL}:enabled`).catch(() => false)) break; }
  if (id === 'was') await page(`for (const sheet of document.styleSheets) for (let i = sheet.cssRules.length - 1; i >= 0; i--) if (/touch-callout/.test(sheet.cssRules[i].conditionText ?? '')) sheet.deleteRule(i);`);
  await sleep(500);
}
fresh.n = 0;
const look = (sel) => page(`const v = visualViewport, e = document.querySelector(arguments[0]), r = e?.getBoundingClientRect(), b = document.querySelector('.chat-input > button')?.getBoundingClientRect(); return { zoom: +v.scale.toFixed(3), left: Math.round(v.offsetLeft), seen: Math.round(v.width), page: innerWidth, wider: document.documentElement.scrollWidth - document.documentElement.clientWidth, font: e && getComputedStyle(e).fontSize, focus: document.activeElement === e, box: r && [r.x, r.y, r.width, r.height].map(Math.round), sendRight: b && Math.round(b.right), theme: document.documentElement.dataset.theme ?? '' };`, sel);
/** Where the page's top left corner is on the screen: the composer's box as iOS has it against its place in the page. */
let corner = null;
async function calibrate() {
  await fresh('now'); const f = await field(); const l = await look(SEL);
  corner = { x: f.x - l.box[0], y: f.y - l.box[1] }; note('corner', corner, f, l);
}
/** A tap on the field: what the page looks like with the keyboard out, and after it is put away. */
async function tapped(id, name, sel, open) {
  try {
    if (open) { await page(open); await sleep(1500); }
    await page(`document.activeElement?.blur?.(); document.querySelector(arguments[0]).scrollIntoView({ block: 'nearest' });`, sel); await sleep(900);
    const before = await look(sel);
    const [x, y, w, h] = before.box;
    await tapAt(corner.x + x + Math.min(w / 2, 60), corner.y + y + h / 2); await sleep(2200);
    const during = await look(sel); screen(`${id}-${name}`);
    await page(`document.activeElement?.blur?.()`); await sleep(1500);
    const after = await look(sel);
    note(id.padEnd(4), name.padEnd(22), during.zoom === 1 ? 'no zoom   ' : `ZOOM ${during.zoom}`, { font: during.font, focus: during.focus, sendCut: Math.max(0, during.sendRight - during.left - during.seen), wider: during.wider, zoomBefore: before.zoom, zoomAfter: after.zoom, theme: during.theme });
  } catch (e) { note(id, name, 'failed', String(e).slice(0, 250)); screen(`${id}-${name}-failed`); }
}
await fresh('now');
note('the rule is there and known', await page(`return [CSS.supports('-webkit-touch-callout', 'none'), [...document.styleSheets].flatMap((s) => [...s.cssRules]).filter((r) => /touch-callout/.test(r.conditionText ?? '')).map((r) => r.cssText.slice(0, 200))]`));
await calibrate();
const press = (...names) => `{ const names = ${JSON.stringify(names)}; [...document.querySelectorAll('button')].find((b) => names.some((n) => b.textContent.trim().startsWith(n) || b.title === n || b.getAttribute('aria-label') === n))?.click(); }`;
for (const id of ['was', 'now']) {
  await fresh(id); await tapped(id, 'composer', SEL);
  await fresh(id); await tapped(id, 'emoji-search', '.emoji-search', `document.querySelector('.chat-field > .emoji-open').click()`);
  await fresh(id); await tapped(id, 'report-text', 'dialog.report textarea', press('Report a problem or a wish'));
  await fresh(id); await tapped(id, 'report-select', 'dialog.report select', press('Report a problem or a wish'));
  await fresh(id); await tapped(id, 'room-name', '.newroom input', `document.querySelector('.menu-button').click(); setTimeout(() => ${press('New room')}, 500);`);
  await fresh(id); await tapped(id, 'invite-readonly', '.panel.invite input', press('Invite'));
  await fresh(id, null, true); await tapped(id, 'invite-link', 'input[aria-label="Invite link"]');
  for (const theme of ['fd-lounge', 'fd-pixel-grove', 'ds-brutalist']) { await fresh(id, theme); await tapped(id, `composer-${theme}`, SEL); }
}
// Lying on its side
try {
  await context('NATIVE_APP'); await wd('POST', '/orientation', { orientation: 'LANDSCAPE' }); await sleep(2500); await calibrate();
  for (const id of ['was', 'now']) { await fresh(id); await tapped(id, 'composer-landscape', SEL); }
} catch (e) { note('landscape failed', String(e).slice(0, 300)); }
note('done');
await wd('DELETE', '', undefined).catch(() => {});
process.exit(0);
