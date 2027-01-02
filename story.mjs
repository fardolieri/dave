// A film of the real game, told as a story: STORY=<file.mjs> exports default async ({ go, until, pad, put, page }). Each step draws FPS pictures a second of the game's own time.
import { mkdirSync, writeFileSync } from 'fs'; import { resolve } from 'path'; import { pathToFileURL } from 'url';
export default async ({ page }) => {
  const born = Date.now(), fps = Number(process.env.FPS ?? 24), out = process.env.OUT, story = await import(pathToFileURL(resolve(process.env.STORY)).href);
  mkdirSync(out, { recursive: true });
  // The clock stands still until the island is there, then starts at the same time of the same day with the same dice: every run of a story is the same.
  const [part, of] = (process.env.PART ?? '1/1').split('/').map(Number), BLOCK = of > 1 ? 12 : 1e9;
  await page.evaluate(([q, hart]) => { localStorage.setItem('dave.gloamGraphics', q); if (hart) localStorage.setItem('dave.gloamHart', hart); window.SINCE = 1000; window.hold(1000); window.play(['ann']); }, [process.env.Q ?? 'low', story.hart ?? '']);
  for (const from = Date.now(); !(await page.evaluate(() => { window.loads(); return window.g_ann?.bond().harts.length > 0 && !document.querySelector('.gloam.loading, .loading'); }));) { if (Date.now() - from > 120000) throw new Error('no island'); await new Promise((r) => setTimeout(r, 20)); }
  await page.evaluate(([hour, sky]) => { window.seed(7); window.hold(60000); window.blind = true; window.g_ann.pin({ hour, sky }); }, [story.hour ?? 0.69, story.sky ?? 'clear']);
  console.log('island after', ((Date.now() - born) / 1000).toFixed(0), 's');
  let n = 0, t = 0; const keep = Number(process.env.KEEP ?? 1), mine = (k) => Math.floor(k / BLOCK) % of === part - 1;
  const state = () => page.evaluate(() => { const b = window.g_ann.bond(), m = window.g_ann.me(); return { can: b.can, rides: b.rides, pods: b.pods, mate: b.mate, me: m, near: Math.min(99, ...b.harts.filter((h) => !h.rider).map((h) => Math.hypot(h.x - m.x, h.z - m.z))) }; });
  let saw = false;
  const step = async (takes = true) => {
    // Two pictures ahead of its own it opens its eyes, and has the far shadows thrown anew.
    const own = takes && mine(n) && n % keep === 0, sees = own || (takes && (mine(n + 1) || mine(n + 2)) && n % keep === 0);
    const jpg = await page.evaluate(([ms, own, blind, again]) => { window.blind = blind; if (again) window.farAgain?.(); window.tick(ms); return own ? window.snap() : ''; }, [1000 / fps, own, !sees, sees && !saw]);
    saw = sees;
    if (jpg) writeFileSync(`${out}/${String(Math.round(n / keep)).padStart(4, '0')}.jpg`, Buffer.from(jpg, 'base64'));
    if (takes) n++; t += 1 / fps;
  };
  const say = async (what) => { const s = await state(); console.log(((Date.now() - born) / 1000).toFixed(0) + ' s', 'picture', n, what, s.can, s.rides, 'pods', s.pods, 'at', s.me.x.toFixed(0), s.me.z.toFixed(0), 'nearest', s.near.toFixed(1)); };
  const pad = (p) => page.evaluate((p) => window.pad(p), p);
  const go = async (seconds, p = {}, takes = true) => { await pad(p); for (let i = 0; i < Math.round(seconds * fps); i++) await step(takes); await say(JSON.stringify(p)); };
  const until = async (ready, most, takes = true) => { for (let i = 0; i < most * fps; i++) { if (ready(await state())) break; await step(takes); } await say('until'); };
  const press = async (b) => { await pad({ down: [b] }); await step(); await step(); await pad({ down: [] }); };
  const put = (x, z, yaw, pitch) => page.evaluate((a) => window.g_ann.put(...a), [x, z, yaw, pitch]);
  await story.default({ go, until, pad, put, press, state, page, step });
  console.log(n, 'pictures in', ((Date.now() - born) / 1000).toFixed(0), 's');
};
