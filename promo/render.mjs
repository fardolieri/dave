// node render.mjs <out.mp4> <from> <to>: draws the clip picture by picture; ONLY=1.2,3.4 node render.mjs <dir>: those moments as pictures.
import { chromium } from '@playwright/test';
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import * as plan from './plan.mjs';
const [, , out, from = '0', to = String(plan.DUR)] = process.argv, FPS = 30;
for (const scene of ['3-push', '4-open', '1-ask']) { const d = `${plan.RAW}-frames/${scene}`; if (!existsSync(d)) { mkdirSync(d, { recursive: true }); execFileSync('ffmpeg', ['-loglevel', 'error', '-i', `${plan.RAW}/${scene}.mp4`, '-vf', 'fps=30', '-q:v', '1', `${d}/%05d.jpg`]); } }
if (!existsSync('card.png')) execFileSync('ffmpeg', ['-loglevel', 'error', '-i', `${plan.RAW}/13-told.png`, '-vf', `crop=${plan.card.w}:${plan.card.h}:${plan.card.x}:${plan.card.y}`, 'card.png']);
if (process.env.PREPARE) process.exit(0);
const url = (f) => f && pathToFileURL(resolve(f)).href;
const browser = await chromium.launch(); const page = await browser.newPage({ viewport: { width: 1080, height: 1920 } });
page.on('pageerror', (e) => console.log('page', e.message));
await page.goto(url('clip.html')); await page.evaluate(() => window.ready());
const o = { T: plan.T, Z: plan.Z, card: { ...plan.card, src: url('card.png') }, tap: plan.tap, dots: plan.dots };
const draw = async (t) => { const p = plan.pictures(t); await page.evaluate(([t, s, o]) => window.draw(t, s, o), [t, { src: url(p.src), next: url(p.next), board: url(p.board) }, o]); };
if (process.env.ONLY) { mkdirSync(out, { recursive: true }); for (const t of process.env.ONLY.split(',')) { await draw(+t); await page.screenshot({ path: `${out}/${t.padStart(5, '0')}.jpg`, type: 'jpeg', quality: 90 }); } }
else {
  const ff = spawn('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-preset', 'medium', '-crf', '17', '-pix_fmt', 'yuv420p', '-threads', '2', out], { stdio: ['pipe', 'inherit', 'inherit'] });
  for (let i = Math.round(+from * FPS); i < Math.round(+to * FPS); i++) { await draw(i / FPS); const b = await page.screenshot({ type: 'jpeg', quality: 95 }); if (!ff.stdin.write(b)) await new Promise((r) => ff.stdin.once('drain', r)); }
  ff.stdin.end(); await new Promise((r) => ff.on('close', r));
}
await browser.close();
