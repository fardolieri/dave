// node film.mjs <app checkout> <out dir> <part of parts, as 3/16> [WxH] [quality] [scene names…]
// Draws that part of the pictures of scenes.json (all scenes laid end to end) as <out>/<scene>-<number>.jpg.
import { createRequire } from 'node:module';
import { writeFileSync, readFileSync, mkdirSync, readdirSync } from 'node:fs';
const HERE = new URL('.', import.meta.url).pathname, [app, out, part, size = '1280x720', quality = 'medium', ...only] = process.argv.slice(2), [w, h] = size.split('x').map(Number), [nth, of] = part.split('/').map(Number);
const need = createRequire(app + '/package.json'), pnpm = app + '/node_modules/.pnpm/', es = readdirSync(pnpm).find((d) => /^esbuild@/.test(d)), esbuild = createRequire(`${pnpm}${es}/node_modules/esbuild/package.json`)('esbuild'), { chromium } = need('@playwright/test');
const every = Number(process.env.EVERY ?? 1);
const scenes = JSON.parse(readFileSync(process.env.SCENES ?? HERE + 'scenes.json')).filter((s) => !only.length || only.includes(s.name)).map((s) => ({ fps: 24, ...s, quality: s.quality ?? quality, quick: every > 1 }));
let all = scenes.flatMap((s) => Array.from({ length: Math.ceil(Math.round(s.long * s.fps) / every) }, (_, i) => [s, i * every])), from = Math.floor(((nth - 1) * all.length) / of), to = Math.floor((nth * all.length) / of);
if (process.env.ONLY) { const w = process.env.ONLY.split(",").map(Number); all.splice(0, all.length, ...w.map((i) => [scenes[0], i])); }
const r = await esbuild.build({ entryPoints: [HERE + 'page.ts'], bundle: true, write: false, format: 'iife', nodePaths: [app + '/node_modules'], define: { 'import.meta.env': '{}', __BUILD__: '{}', __SOLID_DEV__: 'false' }, plugins: [{ name: 'app', setup(b) { b.onResolve({ filter: /^three$/ }, () => ({ path: app + '/node_modules/three/build/three.module.js' })); b.onResolve({ filter: /^app\// }, (a) => ({ path: app + '/src/' + a.path.slice(4) + '.ts' })); } }] });
const browser = await chromium.launch({ ...(process.env.CHROME ? { executablePath: process.env.CHROME } : {}), args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
mkdirSync(out, { recursive: true });
try {
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  page.on('pageerror', (e) => console.log('ERR', e.stack));
  await page.setContent('<style>*{margin:0}canvas{width:100vw;height:100vh;display:block}</style><canvas></canvas>');
  await page.addScriptTag({ content: r.outputFiles[0].text });
  const a = Date.now();
  for (let k = from; k < (process.env.ONLY ? all.length : to); k++) {
    const [s, i] = all[k], o = await page.evaluate(([s, i]) => window.frame(s, i), [s, i]);
    writeFileSync(`${out}/${s.name}-${String(i).padStart(4, '0')}.jpg`, Buffer.from(o.split(',')[1], 'base64'));
    if (k === from || k % 10 === 0) console.log(k - from + 1, 'of', to - from, s.name, i, Math.round((Date.now() - a) / 1000) + ' s');
  }
} finally { await browser.close(); }
