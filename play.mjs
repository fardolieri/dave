// node play.mjs <checkout> <script.mjs> [WxH]: bundles the real game of a checkout, opens it in Chromium (no graphics card) and hands the page to
// the script's default export ({ page, shot(name), at(ms) }). Pictures go beside the script in ./out.
import { createRequire } from 'module'; import { readdirSync, readFileSync, mkdirSync } from 'fs'; import { resolve, dirname } from 'path'; import { pathToFileURL } from 'url'; import http from 'http';
const [app, script, dims = '640x400'] = process.argv.slice(2), [w, h] = dims.split('x').map(Number), here = dirname(new URL(import.meta.url).pathname);
const need = createRequire(app + '/package.json'), pnpm = app + '/node_modules/.pnpm/', es = readdirSync(pnpm).filter((d) => /^esbuild@/.test(d)).at(-1), esbuild = createRequire(`${pnpm}${es}/node_modules/esbuild/package.json`)('esbuild'), { chromium } = need('@playwright/test');
const built = await esbuild.build({ entryPoints: [here + '/page.ts'], bundle: true, write: false, outfile: '/x.js', format: 'iife', nodePaths: [app + '/node_modules'], define: { 'import.meta.env': '{"DEV":true,"MODE":"test","VITE_TEST_HOOKS":"1"}', __BUILD__: '{}', __SOLID_DEV__: 'false' }, alias: { app: app + '/src' }, loader: { '.woff2': 'dataurl', '.png': 'dataurl', '.webp': 'dataurl', '.mp3': 'dataurl', '.ogg': 'dataurl' }, plugins: [{ name: 'three', setup(b) { if (process.env.FILM) { b.onLoad({ filter: /haulpace\.ts$/ }, () => ({ contents: 'export const pacer = () => ({ ready: () => true, drawn() {} });', loader: 'ts' })); b.onLoad({ filter: /gloamview\.ts$/ }, (a) => { const s = readFileSync(a.path, 'utf8'), at = 'farSpot = new THREE.Vector3(1e6, 0, 0)'; if (!s.includes(at)) throw new Error('no farSpot'); return { contents: s.replace(at, at + ', farAgain = ((globalThis as any).farAgain = () => farSpot.set(1e6, 0, 0))'), loader: 'ts' }; }); } b.onResolve({ filter: /^three$/ }, () => ({ path: app + '/node_modules/three/build/three.module.js' })); } }] });
const js = built.outputFiles.find((f) => f.path.endsWith('.js')).contents, css = built.outputFiles.find((f) => f.path.endsWith('.css'))?.text ?? '';
const server = http.createServer((q, r) => { if (q.url === '/x.js') { r.setHeader('content-type', 'text/javascript'); r.end(js); } else { r.setHeader('content-type', 'text/html'); r.end(`<!doctype html><meta charset=utf-8><style>*{box-sizing:border-box}body{margin:0;overflow:hidden;font-family:sans-serif}${css}</style><body><script src=/x.js></script>`); } }).listen(0);
const port = await new Promise((r) => server.on('listening', () => r(server.address().port)));
const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--mute-audio', '--autoplay-policy=no-user-gesture-required'] });
const end = setTimeout(() => { console.log('too long: stopped'); void browser.close().finally(() => process.exit(1)); }, Number(process.env.MOST ?? 100) * 1000);
try {
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  page.on('pageerror', (e) => console.log('PAGE ERROR', String(e.stack ?? e).slice(0, 600))); page.on('console', (m) => { if (m.type() === 'error') console.log('console:', m.text().slice(0, 300)); });
  await page.goto(`http://127.0.0.1:${port}/`);
  const out = process.env.OUT ?? here + '/out'; mkdirSync(out, { recursive: true });
  const shot = (name) => page.screenshot({ path: `${out}/${name}.png` });
  await (await import(pathToFileURL(resolve(script)).href)).default({ page, shot, browser });
} finally { clearTimeout(end); await browser.close(); server.close(); }
