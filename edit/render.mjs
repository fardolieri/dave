// Draws the film picture by picture: film.html set to each moment, a screenshot, and all of them to ffmpeg.
// node render.mjs <plan.mjs> <part> <parts> [from to]   (seconds; parts are drawn side by side and joined after)
import { chromium } from 'playwright-core';
import { mkdirSync, readdirSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
const [, , planFile, part = '0', parts = '1', only] = process.argv;
const FPS = 30, HERE = process.cwd();
const { clips, RAW, bobFrames } = await import(pathToFileURL(planFile).href);
let at = 0; for (const [i, c] of clips.entries()) { c.start = at; at += c.dur; const was = clips[i - 1]; c.capFrom = was?.cap && c.cap && was.cap.join('|') === c.cap.join('|') ? was.capFrom : c.start; } const TOTAL = at;
const url = (f) => pathToFileURL(f).href;
const frameAt = (dir, t) => { const n = Math.max(1, Math.min(dir.n, Math.floor(t * FPS) + 1)); return `${dir.path}/${String(n).padStart(5, '0')}.jpg`; };
// The phone's recordings as 30 pictures a second, once.
const scenes = {};
for (const name of new Set(clips.flatMap((c) => (c.phone ? [c.phone.scene] : [])))) {
  const path = `${HERE}/${RAW}-frames/${name}`;
  if (!existsSync(path)) { mkdirSync(path, { recursive: true }); execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-i', `${RAW}/${name}.mp4`, '-vf', `fps=${FPS}`, '-q:v', '2', `${path}/%05d.jpg`]); }
  scenes[name] = { path, n: readdirSync(path).length };
}
const bobs = bobFrames ? readdirSync(`${RAW}/bob`).map((f) => +f.split('.')[0]).sort((a, b) => a - b) : [];
const bobAt = (ms) => { let lo = 0; for (let i = 0; i < bobs.length && bobs[i] <= ms; i++) lo = i; return `${HERE}/${RAW}/bob/${bobs[lo]}.jpg`; };
/** A clip's own time to its footage's: `keys` of [film s, footage s], straight lines between. */
const along = (keys, t) => { for (let i = keys.length - 1; i >= 0; i--) if (t >= keys[i][0]) { const a = keys[i], b = keys[i + 1]; return b ? a[1] + ((t - a[0]) / (b[0] - a[0])) * (b[1] - a[1]) : a[1] + (t - a[0]); } return keys[0][1]; };
const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage({ viewport: { width: 1080, height: 1920 } });
await page.goto(url(`${HERE}/film.html`)); await page.evaluate(() => document.fonts.ready);
const out = `out-${part}.mp4`;
const { spawn } = await import('node:child_process');
const range = process.env.RANGE?.split('-').map((x) => Math.round(+x * FPS));
const n0 = range ? range[0] : only ? 0 : Math.floor((TOTAL * FPS * +part) / +parts), n1 = range ? range[1] : only ? 0 : Math.floor((TOTAL * FPS * (+part + 1)) / +parts);
const times = only ? only.split(',').map(Number) : Array.from({ length: n1 - n0 }, (_, i) => (n0 + i) / FPS);
const ff = only ? null : spawn('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-preset', 'medium', '-crf', '17', '-pix_fmt', 'yuv420p', out], { stdio: ['pipe', 'inherit', 'inherit'] });
if (part === '0') console.log(`film ${TOTAL.toFixed(1)} s`, clips.map((c) => `${c.start.toFixed(1)} ${c.name}`).join(' | '));
for (const T of times) {
  const i = clips.findLastIndex((c) => T >= c.start), c = clips[i], t = T - c.start;
  const s = { t, T, dur: c.dur, since: T - c.capFrom, cap: c.cap ?? null, card: c.card ?? null, variants: c.variants ?? null, first: i === 0, last: i === clips.length - 1 };
  if (c.phone) {
    const src = along(c.phone.keys, t), sc = scenes[c.phone.scene];
    s.phone = { src: url(frameAt(sc, src)), zoom: c.phone.zoom ?? null, dots: (c.phone.taps ?? []).map((k) => ({ ...k, age: t - k.at })) };
  }
  if (c.bob) s.bob = { ...c.bob, src: url(bobAt(along(c.bob.keys, t))) };
  if (c.variants) s.variants = c.variants.map((v) => ({ ...v, pick: url(`${HERE}/${v.pick}`), src: url(`${HERE}/${v.file}`) }));
  await page.evaluate(async (s) => {
    const $ = (q) => document.querySelector(q);
    const ease = (x) => { x = Math.max(0, Math.min(1, x)); return 1 - (1 - x) ** 3; };
    const inout = (x) => { x = Math.max(0, Math.min(1, x)); return x < .5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2; };
    const load = async (img, src) => { if (img.dataset.src !== src) { img.dataset.src = src; img.src = src; await img.decode().catch(() => {}); } };
    // Captions come up as their clip starts; one that says the same as the clip before stays.
    const cap = $('#cap'), text = s.cap ? s.cap.join('|') : '';
    if (cap.dataset.text !== text) { cap.dataset.text = text; cap.querySelector('h1').textContent = s.cap?.[0] ?? ''; cap.querySelector('p').textContent = s.cap?.[1] ?? ''; }
    const since = s.since; cap.style.opacity = s.cap ? ease(since / .35) : 0; cap.style.transform = `translateY(${(1 - ease(since / .45)) * 26}px)`;
    const phone = $('#phone'); phone.style.display = s.phone ? '' : 'none';
    if (s.phone) {
      await load($('#shot'), s.phone.src);
      const z = s.phone.zoom; let k = 0; if (z) k = inout((s.t - z.at) / .7) * (1 - inout((s.t - (z.until ?? 1e9)) / .7));
      const w = z ? 1 + (z.by - 1) * k : 1; phone.style.transformOrigin = z ? `${z.x}% ${z.y}%` : ''; phone.style.transform = `scale(${w}) translateY(${z?.dy ? z.dy * k : 0}px)`;
      const scr = $('#screen'); scr.querySelectorAll('.dot').forEach((d, i) => { if (i) d.remove(); });
      const d0 = scr.querySelector('.dot'); d0.style.opacity = 0;
      s.phone.dots.forEach((d, i) => {
        const el = i ? scr.appendChild(d0.cloneNode()) : d0;
        const f = scr.clientWidth / 720; const hold = d.hold ?? .18, a = d.age;
        const o = a < -.28 ? 0 : a < 0 ? (a + .28) / .28 : a < hold ? 1 : 1 - (a - hold) / .3;
        const y = d.to != null ? d.y + (d.to - d.y) * inout(a / hold) : d.y;
        el.style.opacity = Math.max(0, Math.min(1, o)); el.style.left = `${d.x * f}px`; el.style.top = `${y * f}px`; el.style.transform = `scale(${a < 0 ? 1.35 - .35 * (a + .28) / .28 : a < .12 ? .8 : 1})`;
      });
    }
    const bob = $('#bob'); bob.style.display = s.bob ? '' : 'none';
    if (s.bob) { await load($('#bobshot'), s.bob.src); const e = ease((s.t - (s.bob.in ?? 0)) / .5) * (1 - inout((s.t - (s.bob.out ?? 1e9)) / .45)); bob.style.top = `${s.bob.top ?? 1330}px`; bob.style.transform = `translateY(${(1 - e) * 800}px)`; }
    const card = $('#card'); card.style.display = s.card ? '' : 'none';
    if (s.card) { if (card.dataset.html !== s.card) { card.dataset.html = s.card; card.innerHTML = s.card; await Promise.all([...card.querySelectorAll('img')].map((i) => i.decode().catch(() => {}))); }
      [...card.querySelectorAll('[data-at]')].forEach((e) => { const x = ease((s.t - +e.dataset.at) / .5); e.style.opacity = x; e.style.transform = `translateY(${(1 - x) * 30}px)`; });
      card.style.opacity = (s.first ? 1 : ease(s.t / .35)) * (s.last ? 1 : 1 - inout((s.t - s.dur + .35) / .35)); }
    const vs = $('#variants'); vs.style.display = s.variants ? '' : 'none';
    if (s.variants) { if (!vs.children.length) vs.innerHTML = s.variants.map((v) => `<figure><img class="pick" src="${v.pick}"><i>→</i><img class="real" src="${v.src}"></figure>`).join(''); await Promise.all([...vs.querySelectorAll('img')].map((i) => i.decode().catch(() => {}))); [...vs.children].forEach((e, i) => { const v = s.variants[i]; [...e.children].forEach((c, k) => { const x = ease((s.t - v.at - k * .28) / .45); c.style.opacity = x; c.style.transform = k === 2 ? `translateY(${(1 - x) * -46}px) scale(${.94 + .06 * x})` : `translateX(${(1 - x) * -30}px)`; }); }); }
  }, s);
  const shot = await page.screenshot(only ? { path: `still-${T}.png` } : { type: 'jpeg', quality: 95 });
  if (ff && !ff.stdin.write(shot)) await new Promise((r) => ff.stdin.once('drain', r));
}
if (ff) { ff.stdin.end(); await new Promise((r) => ff.on('exit', r)); }
await browser.close();
