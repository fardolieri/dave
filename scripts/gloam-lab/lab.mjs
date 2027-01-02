// GLOAM's people in motion, without the game around them: see README.md beside this.
//   node scripts/gloam-lab/lab.mjs numbers [case …] [--against origin/master] [--fps 60]
//   node scripts/gloam-lab/lab.mjs film <case …> [--against origin/master] [--from back|side|front|low|top|game] [--slow 1] [--cloak off] [--out dir]
//   node scripts/gloam-lab/lab.mjs strip <case …> [--at 1.2,2.4] [--n 12] …
//   node scripts/gloam-lab/lab.mjs hunt [players] [--first 1] [--n 12]   (then: strip hunt:36 --at 17.7,18.2)
//   node scripts/gloam-lab/lab.mjs turn <model …>   (hart, rocks:0, logs:1, shelter …)
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const here = import.meta.dirname, root = resolve(here, '../..'), require = createRequire(join(root, 'package.json'));
const esbuild = createRequire(require.resolve('vite'))('esbuild');
const args = process.argv.slice(2), what = args.shift(), names = [], opts = {};
for (let i = 0; i < args.length; i++) if (args[i].startsWith('--')) opts[args[i].slice(2)] = args[++i]; else names.push(args[i]);
const temp = mkdtempSync(join(tmpdir(), 'gloam-lab-'));
/** The game's code as it is here, or as it was at a commit. */
const sourceOf = (ref) => {
  if (!ref) return join(root, 'src');
  const to = join(temp, 'then'); mkdirSync(to);
  execFileSync('tar', ['-x', '-C', to], { input: execFileSync('git', ['archive', ref, 'src'], { cwd: root, maxBuffer: 1 << 30 }) });
  return join(to, 'src');
};
const bundle = async (entry, src, platform) => (await esbuild.build({
  entryPoints: [join(here, entry)], bundle: true, write: false, format: platform === 'node' ? 'esm' : 'iife', platform, nodePaths: [join(root, 'node_modules')], logLevel: 'error',
  define: { 'import.meta.env': '{}' }, plugins: [{ name: 'gloam', setup: (b) => {
    b.onResolve({ filter: /^@gloam\// }, ({ path }) => ({ path: join(src, path.slice(7)) + '.ts' }));
    // With `--take` the figures get the gait that plays a recording.
    if (opts.take) b.onResolve({ filter: /core\/gloamgait$/ }, ({ path, importer }) => (path[0] === '@' || importer.endsWith('taken.ts') ? undefined : { path: join(here, 'taken.ts') }));
  } }],
})).outputFiles[0].text;
const sides = [['now', sourceOf()], ...(opts.against ? [[opts.against, sourceOf(opts.against)]] : [])];

try {
  if (what === 'numbers') {
    const { CASES } = await import('data:text/javascript;base64,' + Buffer.from(await bundle('cases.ts', sides[0][1], 'node')).toString('base64'));
    const of = {};
    for (const [side, src] of sides) {
      const file = join(temp, side.replace(/\W/g, '-') + '.mjs'); writeFileSync(file, await bundle('measure.ts', src, 'node'));
      of[side] = (await import(pathToFileURL(file))).all(names.length ? names : Object.keys(CASES).filter((c) => !CASES[c].sea), Number(opts.fps ?? 60));
    }
    console.table(Object.fromEntries(Object.keys(of.now).flatMap((c) => sides.map(([side]) => [sides.length > 1 ? `${c} · ${side}` : c, of[side][c]]))));
  } else if (what === 'hunt') {
    for (const [side, src] of sides) {
      const file = join(temp, side.replace(/\W/g, '-') + '.mjs'); writeFileSync(file, await bundle('hunt.ts', src, 'node'));
      const { worst, spread, ...rest } = (await import(pathToFileURL(file))).hunt(Number(names[0] ?? 40), Number(opts.first ?? 1));
      console.log(side, rest); console.table(spread); console.table(worst.slice(0, Number(opts.n ?? 12)).map(({ n, ...w }) => ({ n: +n.toFixed(2), ...w })));
    }
  } else if (what === 'film' || what === 'strip' || what === 'turn') {
    const { chromium } = require('@playwright/test'), out = resolve(opts.out ?? '.'), [w, h] = (opts.size ?? (what === 'film' ? '480x480' : '240x300')).split('x').map(Number), fps = Number(opts.fps ?? 30);
    mkdirSync(out, { recursive: true });
    const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
    try {
      const pages = await Promise.all(sides.map(async ([side, src]) => {
        const page = await browser.newPage({ viewport: { width: w, height: h } });
        page.on('pageerror', (e) => console.error(side, e.stack?.slice(0, 900)));
        await page.setContent('<style>*{margin:0}canvas{width:100vw;height:100vh;display:block}</style><canvas></canvas>');
        await page.addScriptTag({ content: await bundle('page.ts', src, 'browser') });
        if (opts.take) { const [file, take] = opts.take.split(':'); await page.evaluate(([takes, take]) => Object.assign(window, { takes, take }), [JSON.parse(readFileSync(file, 'utf8')), take]); }
        return [side, page];
      }));
      const from = opts.from ?? 'back', at = opts.at?.split(',').map(Number), slow = Number(opts.slow ?? 1);
      for (const name of names) {
        const ext = what === 'film' ? 'mp4' : 'png', file = join(out, `${name.replaceAll(':', '')}-${what === 'turn' ? 'turn' : from}.${ext}`);
        const parts = await Promise.all(pages.map(async ([side, page], i) => {
          const part = join(temp, `${i}.${ext}`), job = { name, from, fps, label: pages.length > 1 ? `${name} · ${side}` : name, from2: at?.[0], to2: at?.[1], person: Number(opts.person ?? 0), bare: opts.cloak === 'off' };
          if (what === 'turn') {
            const { picture, note } = await page.evaluate((j) => window.lab.turn(j), { name, n: Number(opts.n ?? 8), cols: Number(opts.cols ?? 4) });
            writeFileSync(part, Buffer.from(picture.split(',')[1], 'base64')); console.log(name, side, note); return part;
          }
          if (what === 'strip') {
            const picture = await page.evaluate((j) => window.lab.strip(j), { ...job, n: Number(opts.n ?? 12), cols: Number(opts.cols ?? 6) });
            writeFileSync(part, Buffer.from(picture.split(',')[1], 'base64')); return part;
          }
          // Frame by frame into ffmpeg, so that the film is even however slowly this machine draws.
          const ff = spawn('ffmpeg', ['-y', '-v', 'error', '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', String(fps / slow), '-i', '-', '-r', String(fps), '-c:v', 'libx264', '-crf', '18', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', part], { stdio: ['pipe', 'inherit', 'inherit'] });
          const all = await page.evaluate((j) => window.lab.begin(j), job);
          for (let i = 0; i < all; i += 10) for (const p of await page.evaluate((n) => window.lab.next(n), Math.min(10, all - i))) ff.stdin.write(Buffer.from(p.split(',')[1], 'base64'));
          ff.stdin.end(); await new Promise((done) => ff.on('close', done)); return part;
        }));
        // Then beside now: on the left how it was, on the right how it is. (Strips one under the other.)
        execFileSync('ffmpeg', ['-y', '-v', 'error', ...parts.toReversed().flatMap((p) => ['-i', p]), ...(parts.length > 1 ? ['-filter_complex', what === 'film' ? 'hstack' : 'vstack'] : []), ...(what === 'film' ? ['-crf', '20', '-pix_fmt', 'yuv420p'] : []), file]);
        console.log(file);
      }
    } finally { await browser.close(); }
  } else if (what === 'pick') {
    // One file to open anywhere: `names[0]` holds the recorded rounds and which of them are to choose from at which pace.
    opts.take = 'all';
    const safe = (text) => text.replace(/<\/(script)/gi, '<\\/$1'), file = resolve(opts.out ?? 'pick.html'), code = safe(await bundle('pick.ts', sides[0][1], 'browser'));
    writeFileSync(file, readFileSync(join(here, 'pick.html'), 'utf8').replace('/*DATA*/', () => `Object.assign(window, ${safe(readFileSync(names[0], 'utf8'))})`).replace('/*CODE*/', () => code));
    console.log(file);
  } else console.log('numbers | hunt | film | strip | turn | pick: see README.md beside this');
} finally { rmSync(temp, { recursive: true, force: true }); }
