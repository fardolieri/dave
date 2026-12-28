import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import type { ServerResponse } from 'node:http';
import { join, relative, resolve } from 'node:path';
import { build as viteBuild, defineConfig, type Plugin, type Rollup } from 'vite';
import solid from '@solidjs/vite-plugin';
import { cloudflare } from '@cloudflare/vite-plugin';
import type { BuildInfo } from './src/client/version';
import { cacheVersion, laterVersion, precacheUrls, SW_FILE } from './src/core/precache';

/** The commit this build is made of, and when it was built: a deploy builds right before it uploads. */
function buildInfo(): BuildInfo {
  const git = (...args: string[]): string => { try { return execFileSync('git', args, { encoding: 'utf8' }).trim(); } catch { return ''; } };
  const env = process.env.CLOUDFLARE_ENV ?? '';
  return {
    commit: git('rev-parse', 'HEAD'),
    subject: git('log', '-1', '--format=%s'),
    // Trailers such as Co-Authored-By say nothing about what changed; hard-wrapped lines are rejoined so the dialog wraps them.
    body: git('log', '-1', '--format=%b').replace(/^[\w-]+-by:.*$/gim, '').trim().split(/\n\s*\n/).map((p) => p.replace(/\s*\n\s*/g, ' ')).join('\n\n'),
    committedAt: git('log', '-1', '--format=%cI'),
    builtAt: new Date().toISOString(),
    // Deploys run in GitHub Actions (deploy.yml); anything else is a build on someone's machine.
    target: !process.env.GITHUB_ACTIONS ? 'local' : env === '' ? 'live' : env,
    dirty: git('status', '--porcelain', '--untracked-files=no') !== '',
  };
}

/** The built worker's first line, which the e2e preview server (`e2eServer`) rewrites: `var __PRECACHE__=<json>;`. */
const precacheLine = (precache: { version: string; urls: string[]; sizes: number[] }): string => `var __PRECACHE__=${JSON.stringify(precache)};`;

/** src/client/sw.ts and what it imports as one plain script: a service worker that is no module loads no chunks. */
async function buildWorker(root: string): Promise<{ code: string; map: string }> {
  const out = await viteBuild({
    root, configFile: false, publicDir: false, logLevel: 'warn',
    build: {
      target: 'esnext', write: false, sourcemap: 'hidden', // named below, once the line in front is there
      rollupOptions: { input: 'src/client/sw.ts', output: { format: 'iife', entryFileNames: SW_FILE } },
    },
  });
  const files = (Array.isArray(out) ? out : [out as Rollup.RolldownOutput]).flatMap((o) => o.output);
  const chunks = files.filter((f) => f.type === 'chunk');
  if (chunks.length !== 1 || !chunks[0]!.map) throw new Error(`the service worker is one file with a map, not ${files.map((f) => f.fileName).join(', ')}`);
  return { code: chunks[0]!.code, map: chunks[0]!.map.toString() };
}

/**
 * The service worker (ticket 33): built from src/client/sw.ts on its own (`buildWorker`), emitted unhashed at the root
 * beside the client build, with the list of that build's files and the build's version (`cacheVersion`: the build time
 * and a hash of the files' contents) written in. The line goes in front of the code, where `__PRECACHE__` is read as a
 * global, so the source map stays right: mappings move down one line, which the map is told, and no column shifts.
 * The dev server never registers it (client/update.ts).
 */
function serviceWorker(build: BuildInfo): Plugin {
  let publicDir = '';
  let root = '';
  return {
    name: 'dave:service-worker',
    enforce: 'post',
    config: () => ({
      environments: {
        client: {
          build: {
            rollupOptions: {
              input: { index: 'index.html' },
              output: {
                // PostHog's session recorder (client/posthog.ts) under a name of its own: tracker lists block
                // `/posthog-recorder.js` by name, and one file blocked fails the whole install below, for every browser.
                chunkFileNames: (chunk) => (chunk.name === 'posthog-recorder' ? 'assets/replay-[hash].js' : 'assets/[name]-[hash].js'),
              },
            },
          },
        },
      },
    }),
    configResolved: (config) => { publicDir = config.publicDir; root = config.root; },
    applyToEnvironment: (environment) => environment.name === 'client',
    async generateBundle(_options, bundle) {
      // The public folder is copied next to the bundle as it is, so its files are read from disk.
      const walk = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]));
      const contents = new Map<string, string | Uint8Array>();
      for (const [file, out] of Object.entries(bundle)) contents.set(file, out.type === 'chunk' ? out.code : out.source);
      if (publicDir) for (const path of walk(publicDir)) contents.set(relative(publicDir, path).split('\\').join('/'), readFileSync(path));
      const urls = precacheUrls([...contents.keys()]);
      const hash = createHash('sha256');
      for (const file of [...contents.keys()].sort()) if (urls.includes(file === 'index.html' ? '/' : `/${file}`)) hash.update(file).update(contents.get(file)!);
      // Each file's size, for the install's progress (ticket 36).
      const sizes = urls.map((url) => { const c = contents.get(url === '/' ? 'index.html' : url.slice(1))!; return typeof c === 'string' ? Buffer.byteLength(c) : c.byteLength; });
      const { code, map } = await buildWorker(root);
      this.emitFile({ type: 'asset', fileName: SW_FILE, source: `${precacheLine({ version: cacheVersion(build.builtAt, hash.digest('hex').slice(0, 16)), urls, sizes })}\n${code}\n//# sourceMappingURL=${SW_FILE}.map\n` });
      // An empty first line in the mappings: every generated line is one further down than the map was made for.
      const parsed = JSON.parse(map) as { mappings: string };
      this.emitFile({ type: 'asset', fileName: `${SW_FILE}.map`, source: JSON.stringify({ ...parsed, mappings: `;${parsed.mappings}` }) });
    },
  };
}

/**
 * What the browser suite needs of the server it runs against (playwright.config.ts: `vite preview`), told by cookies a
 * test sets on its own browser context, so tests running side by side never see each other's:
 * - `e2e-deploy=<tag>`: /sw.js is served as a later build would be, its version one second newer and tagged
 *   (`laterVersion`), the code the same. The browser installs it as a new version, and from there every step is the
 *   real one: a cache of its own, the copy of hashed files, the old cache deleted on activation. Playwright cannot
 *   route the browser's fetch of a worker script, and the same bytes under the same URL are no update.
 * - `e2e-outage=1`: every request's connection is cut before an answer, the server as good as gone. A page that still
 *   loads came from the service worker; a file it missed fails the page, which Playwright's routes cannot promise, as
 *   a fetch from inside the worker passes them by.
 * - `e2e-throttle=<bytes per second>`: every answer trickles out at that rate, a slow line, so the download of a new
 *   version takes long enough to watch (ticket 36). Playwright's own throttling does not reach the service worker.
 * - `e2e-sw-delay=<ms>`: /sw.js is answered only after that long, as a phone's check for a new version is (report of
 *   2026-10-16): the browser fetches it, then starts the new worker, before the page hears of a new version.
 * Preview only: a deploy never runs this.
 */
function e2eServer(): Plugin {
  return {
    name: 'dave:e2e-server',
    enforce: 'pre', // ahead of the Cloudflare plugin's handler, which answers everything
    configurePreviewServer(server) {
      // The client build sits in `client/` under the outDir (the Cloudflare plugin's layout); preview's resolved config does not say so.
      const swPath = resolve(server.config.root, server.config.build.outDir, 'client', SW_FILE);
      server.middlewares.use((req, res, next) => {
        const cookies = new Map((req.headers.cookie ?? '').split(';').map((c) => c.trim().split('=') as [string, string]));
        if (cookies.get('e2e-outage')) { req.socket.destroy(); return; }
        const rate = Number(cookies.get('e2e-throttle'));
        if (rate > 0) throttle(res, rate);
        if (req.url?.split('?')[0] !== `/${SW_FILE}`) { next(); return; }
        const answer = () => {
          const tag = cookies.get('e2e-deploy');
          if (!tag) { next(); return; }
          const code = readFileSync(swPath, 'utf8');
          const rest = code.slice(code.indexOf('\n'));
          const precache = JSON.parse(code.slice('var __PRECACHE__='.length, code.indexOf('\n') - 1)) as { version: string; urls: string[]; sizes: number[] };
          res.setHeader('Content-Type', 'text/javascript');
          res.setHeader('Cache-Control', 'no-store');
          res.end(precacheLine({ ...precache, version: laterVersion(precache.version, tag) }) + rest);
        };
        const delay = Number(cookies.get('e2e-sw-delay'));
        if (delay > 0) setTimeout(answer, delay);
        else answer();
      });
    },
  };
}

/** Sends whatever `res` is given at `bytesPerSecond`, in slices of a tenth of a second's worth. For the e2e server only. */
function throttle(res: ServerResponse, bytesPerSecond: number): void {
  const write = res.write.bind(res) as (chunk: Buffer) => boolean;
  const end = res.end.bind(res) as () => ServerResponse;
  const step = Math.max(1, Math.round(bytesPerSecond / 10));
  let queue = Promise.resolve();
  let started = 0;
  let sent = 0;
  const send = (chunk: unknown, encoding: unknown) => {
    if (chunk == null || typeof chunk === 'function') return;
    const bytes = typeof chunk === 'string' ? Buffer.from(chunk, typeof encoding === 'string' ? (encoding as BufferEncoding) : 'utf8') : Buffer.from(chunk as Uint8Array);
    queue = queue.then(async () => {
      started ||= Date.now();
      for (let i = 0; i < bytes.length; i += step) {
        const slice = bytes.subarray(i, i + step);
        write(slice);
        sent += slice.length;
        // Each slice waits for its turn by the clock, so the rate holds whatever size the chunks come in.
        await new Promise((r) => setTimeout(r, Math.max(0, started + (sent / bytesPerSecond) * 1000 - Date.now())));
      }
    });
  };
  const callback = (...args: unknown[]) => args.find((a): a is () => void => typeof a === 'function');
  res.write = ((chunk: unknown, ...rest: unknown[]) => { send(chunk, rest[0]); callback(...rest)?.(); return true; }) as typeof res.write;
  res.end = ((chunk?: unknown, ...rest: unknown[]) => {
    send(chunk, rest[0]);
    const done = callback(chunk, ...rest);
    queue = queue.then(() => { end(); done?.(); });
    return res;
  }) as typeof res.end;
}

// One dev server for both halves: Vite serves the Solid SPA with HMR and runs the
// Worker (and its Room Durable Object) in workerd. `vite build` emits dist/client
// and dist/dave, plus the deploy redirect that `wrangler deploy` follows.
const build = buildInfo();

/**
 * `VITE_SOLID_DEV=1` builds with Solid's development build, whose diagnostics (`[CODE] …` console warnings, and with
 * attribution on, re-run costs) the browser suite collects instead of failing on (e2e/fixtures.ts). An experiment: the
 * dev server always has them, a deploy never.
 */
const solidDev = process.env['VITE_SOLID_DEV'] === '1';

export default defineConfig({
  plugins: [e2eServer(), solid(solidDev ? { dev: true } : {}), cloudflare(), serviceWorker(build)],
  // __SOLID_DEV__ a constant, not an env variable: an unset one reads as undefined only at run time, and the bridge's chunk stayed in every build.
  define: { __BUILD__: JSON.stringify(build), __SOLID_DEV__: JSON.stringify(solidDev) },
  // Source maps ship to production on purpose: this is a friends app and a readable stack in a friend's console is worth more than hiding code.
  // Solid's development build keeps its names, so the stack of each of its diagnostics reads (e2e/fixtures.ts).
  // The game's chunk (client/bonk.ts) is three.js, most of 600 kB, loaded only once a friend plays: not worth a warning.
  build: { target: 'esnext', sourcemap: true, chunkSizeWarningLimit: 600, ...(solidDev ? { minify: false } : {}) },
  // The voice worklet (client/voice.worklet.ts) is bundled like a worker; a worklet loads ES modules only.
  worker: { format: 'es' },
});
