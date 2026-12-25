// Drives Chromium for Android over the DevTools protocol and the keyboard with adb taps. Results in out/notes.txt.
import { execFileSync } from 'node:child_process';
import { appendFileSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
const OUT = 'out', ORIGIN = 'http://localhost:4179';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const note = (...a) => { const line = `${new Date().toISOString().slice(11, 19)} ${a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join(' ')}`; console.log(line); appendFileSync(`${OUT}/notes.txt`, `${line}\n`); };
const adb = (...args) => { try { return String(execFileSync('adb', args, { maxBuffer: 64 << 20, timeout: 30_000 })).trim(); } catch (e) { return `adb ${args.join(' ')} failed: ${e.message}`; } };
let shots = 0;
const screen = (name) => { try { writeFileSync(`${OUT}/${String(++shots).padStart(2, '0')}-${name}.png`, execFileSync('adb', ['exec-out', 'screencap', '-p'], { maxBuffer: 64 << 20 })); } catch (e) { note('screencap failed', String(e)); } };
const tap = (x, y) => adb('shell', 'input', 'tap', String(Math.round(x)), String(Math.round(y)));
let ws, id = 0; const waiting = new Map();
async function attach() {
  for (let i = 0; i < 20; i++) {
    try {
      const page = (await (await fetch('http://127.0.0.1:9222/json/list')).json()).find((t) => t.type === 'page' && t.url.startsWith(ORIGIN));
      if (page) {
        ws = new WebSocket(page.webSocketDebuggerUrl);
        ws.onmessage = (m) => { const msg = JSON.parse(m.data); waiting.get(msg.id)?.(msg); waiting.delete(msg.id); };
        await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
        return true;
      }
    } catch (e) { note('devtools not there yet', String(e)); }
    await sleep(2000);
  }
  return false;
}
const send = (method, params = {}) => new Promise((res, rej) => { const n = ++id; waiting.set(n, (m) => (m.error ? rej(new Error(m.error.message)) : res(m.result))); ws.send(JSON.stringify({ id: n, method, params })); });
const evaluate = async (expression) => {
  const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
  return r.result.value;
};
/** Every node on screen, the keyboard's too, with its middle. */
const nodes = () => {
  adb('shell', 'uiautomator', 'dump', '--windows', '/sdcard/ui.xml');
  const xml = adb('shell', 'cat', '/sdcard/ui.xml');
  return [...xml.matchAll(/<node [^>]*>/g)].map(([n]) => {
    const at = (k) => new RegExp(` ${k}="([^"]*)"`).exec(n)?.[1] ?? '';
    const b = /\[(-?\d+),(-?\d+)\]\[(-?\d+),(-?\d+)\]/.exec(at('bounds'));
    return { text: at('text'), desc: at('content-desc'), pkg: at('package'), x: b ? (+b[1] + +b[3]) / 2 : 0, y: b ? (+b[2] + +b[4]) / 2 : 0, box: at('bounds') };
  });
};
const clear = async () => { for (let i = 0; i < 4; i++) { const ui = nodes(), n = ui.some((x) => /isn.t responding/.test(x.text)) && ui.find((x) => x.text === 'Close app'); if (!n) return; note('a dialog closed'); tap(n.x, n.y); await sleep(1500); } };
const LOG = `(() => { const f = window.__log ??= []; if (window.__on) return; window.__on = 1;
  for (const t of ['paste','beforeinput','pointerdown']) document.addEventListener(t, (e) => f.push({ t, trusted: e.isTrusted, ...(t === 'pointerdown' ? { x: e.clientX, y: e.clientY } : t === 'paste' ? { files: [...(e.clipboardData?.files ?? [])].map((x) => [x.name, x.type, x.size]), types: [...(e.clipboardData?.types ?? [])] } : { kind: e.inputType, data: e.data }) }), true); })()`;
const taken = async () => { const r = await evaluate(`({ log: window.__log.splice(0).filter((x) => x.t !== 'pointerdown'), staged: [...document.querySelectorAll('.staged li .name')].map((n) => n.textContent), value: document.querySelector('.chat-field > textarea').value })`); await evaluate(`document.querySelectorAll('.staged .unstage').forEach((b) => b.click())`); return r; };

note('Chromium', adb('shell', 'dumpsys', 'package', 'org.chromium.chrome').match(/versionName=\S+/)?.[0] ?? '?', 'media insertion', process.env.MEDIA);
if (!(await attach())) { note('no page'); screen('no-page'); note(nodes().map((n) => n.text || n.desc).filter(Boolean)); process.exit(0); }
const room = randomBytes(16).toString('base64url');
await evaluate(`localStorage.clear(); localStorage.setItem('dave.test','true'); localStorage.setItem('dave.rooms', JSON.stringify([{ secret: ${JSON.stringify(room)}, name: 'Probe', addedAt: Date.now() }])); localStorage.setItem('dave.room', ${JSON.stringify(room)}); localStorage.setItem('dave.name','Alice'); localStorage.setItem('dave.telemetry','off')`);
await send('Page.reload');
for (let i = 0; i < 30; i++) { await sleep(1000); if (await evaluate(`!!document.querySelector('.chat-field > textarea:enabled')`).catch(() => false)) break; }
await evaluate(LOG);
await clear();
const dpr = await evaluate('devicePixelRatio');
const field = () => evaluate(`(() => { const r = document.querySelector('.chat-field > textarea').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
// Where the page starts on the screen, from one tap the page saw.
const [w, h] = (adb('shell', 'wm', 'size').match(/(\d+)x(\d+)/) ?? [0, 1080, 2400]).slice(1).map(Number);
tap(w / 2, h * 0.4); await sleep(800);
const seen = await evaluate(`window.__log.splice(0).find((x) => x.t === 'pointerdown')`);
const off = seen ? { x: w / 2 - seen.x * dpr, y: h * 0.4 - seen.y * dpr } : { x: 0, y: 0 };
note('page at', off, 'dpr', dpr, 'ua', await evaluate('navigator.userAgent'));
const tapField = async () => { await clear(); const f = await field(); tap(f.x * dpr + off.x, f.y * dpr + off.y); await sleep(2500); };
const offered = () => adb('shell', 'dumpsys', 'input_method').match(/contentMimeTypes=\S+[^\n]*/g)?.slice(-1)[0] ?? 'none listed';

for (const how of ['as it was', 'as it is now']) {
  const id = how === 'as it was' ? 'was' : 'now';
  await evaluate(`(() => { const t = document.querySelector('.chat-field > textarea'); t.blur(); t.style.webkitUserModify = ${JSON.stringify(id === 'was' ? '' : 'read-write')}; return getComputedStyle(t).webkitUserModify; })()`).then((m) => note(`==== the field ${how}: user-modify`, m));
  await sleep(1000);
  await tapField();
  // The picture on the clipboard while the keyboard is up, so its clipboard sees it come.
  note('copied', await evaluate(`(async () => { const c = new OffscreenCanvas(320, 200), g = c.getContext('2d'); g.fillStyle = '${id === 'was' ? '#c33' : '#3c6'}'; g.fillRect(0, 0, 320, 200); const b = await c.convertToBlob({ type: 'image/png' }); await navigator.clipboard.write([new ClipboardItem({ 'image/png': b })]); return b.size; })()`).catch((e) => String(e)));
  await sleep(2500);
  // The keyboard makes its suggestions as the field takes the focus: left and tapped again, with the picture copied, once
  // Android's own preview of the clipboard has gone.
  await evaluate(`document.querySelector('.chat-field > textarea').blur()`); await sleep(6000);
  await tapField(); await sleep(1500);
  note('the keyboard is told', offered());
  screen(`${id}-keyboard`);
  const ui = nodes(), keys = ui.filter((n) => /floris/.test(n.pkg));
  note('keyboard up', keys.length > 0);
  // The clipboard's chip: in the strip above the letters, right of its toggle.
  const q = keys.find((n) => /^q$/i.test(n.text)), top = q ? q.y - 150 : h * 0.63;
  await evaluate('window.__log.length = 0');
  tap(w * 0.21, top); await sleep(3000);
  screen(`${id}-after-chip`);
  let got = await taken();
  note('after the chip', got);
  if (!got.staged.length) {
    // The strip showing the keyboard's own buttons instead: its arrow brings the suggestions.
    tap(w * 0.052, top); await sleep(1500); screen(`${id}-chip-2`);
    tap(w * 0.21, top); await sleep(3000); screen(`${id}-after-chip-2`);
    got = await taken();
    note('after the arrow and the chip', got);
  }
  if (!got.staged.length) {
    // The keyboard's clipboard panel: its button in the strip, then the newest entry, top left.
    tap(w * 0.052, top); await sleep(1500); tap(w * 0.6, top); await sleep(2000); screen(`${id}-panel`);
    note('panel', nodes().filter((n) => /floris/.test(n.pkg) && (n.text || n.desc)).slice(0, 12).map((n) => [n.text || n.desc, n.box]));
    tap(w * 0.25, top + 260); await sleep(3000); screen(`${id}-after-panel`);
    note('after the panel', await taken());
    await evaluate(`document.querySelector('.chat-field > textarea').blur()`); await sleep(1500); await tapField();
  }
  // Long press → Paste, Chrome's own.
  const f = await field(), fx = Math.round(f.x * dpr + off.x), fy = Math.round(f.y * dpr + off.y);
  adb('shell', 'input', 'swipe', String(fx), String(fy), String(fx), String(fy), '900'); await sleep(2000);
  screen(`${id}-long-press`);
  const paste = nodes().find((n) => /^paste$/i.test(n.text || n.desc));
  note('Paste in the menu', paste ?? 'no');
  if (paste) { tap(paste.x, paste.y); await sleep(2500); screen(`${id}-after-paste`); }
  note('after long press, Paste', await taken());
  // Typed on the keyboard itself: letters, a backspace.
  await tapField();
  const kb = nodes().filter((n) => /floris/.test(n.pkg));
  for (const k of ['h', 'e', 'l', 'l', 'o']) { const n = kb.find((x) => (x.text || x.desc).toLowerCase() === k); if (n) { tap(n.x, n.y); await sleep(250); } }
  await sleep(800);
  note('typed hello', await taken());
  screen(`${id}-typed`);
  await evaluate(`(() => { const t = document.querySelector('.chat-field > textarea'); t.value = ''; t.dispatchEvent(new Event('input', { bubbles: true })); })()`);
}
process.exit(0);
