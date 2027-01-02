// A clock of our own for the page, so that a film of the real game can be drawn picture by picture however long each takes:
// until `hold()` everything runs as usual, and then only `tick(ms)` goes on. Also a controller that a script holds.
const now = performance.now.bind(performance), raf = window.requestAnimationFrame.bind(window), later = window.setTimeout.bind(window);
let held = false, at = 0, id = 1, asked = false;
let waits: { id: number; f: FrameRequestCallback }[] = [], timers: { id: number; at: number; f: () => void }[] = [];
performance.now = () => (held ? at : now());
window.requestAnimationFrame = (f) => { const n = id++; waits.push({ id: n, f }); if (!held && !asked) { asked = true; raf(() => { asked = false; if (!held) run(); }); } return n; };
window.cancelAnimationFrame = (n) => { waits = waits.filter((w) => w.id !== n); };
(window as any).setTimeout = (f: () => void, ms = 0, ...a: unknown[]) => { if (!held) return later(f as never, ms, ...(a as [])); const n = 1e9 + id++; timers.push({ id: n, at: at + ms, f }); return n; };
const clear = window.clearTimeout.bind(window);
(window as any).clearTimeout = (n: number) => { if (n > 1e9) timers = timers.filter((t) => t.id !== n); else clear(n); };
const run = () => { const all = waits; waits = []; for (const w of all) w.f(performance.now()); };
(window as any).hold = (to?: number) => { at = to ?? now(); held = true; };
(window as any).tick = (ms: number) => { at += ms; const due = timers.filter((t) => t.at <= at); timers = timers.filter((t) => t.at > at); for (const t of due) t.f(); run(); };
// A card like a player's: no pacing, no lighter picture by itself.
if ((window as any).CARD) {
  const ask = WebGL2RenderingContext.prototype.getParameter;
  WebGL2RenderingContext.prototype.getParameter = function (p: number) { return p === 0x9246 || p === 0x1F01 ? 'ANGLE (NVIDIA GeForce RTX 3060)' : p === 0x9245 ? 'NVIDIA' : ask.call(this, p); };
}
document.hasFocus = () => true;
const pad = { id: 'film', index: 0, connected: true, mapping: 'standard', timestamp: 0, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })) };
(navigator as any).getGamepads = () => [pad];
(window as any).pad = (p: { walk?: [number, number]; look?: [number, number]; down?: number[] }) => { if (p.walk) [pad.axes[0], pad.axes[1]] = p.walk; if (p.look) [pad.axes[2], pad.axes[3]] = p.look; if (p.down) pad.buttons.forEach((b, i) => { b.pressed = p.down!.includes(i); b.value = b.pressed ? 1 : 0; }); };
/** The picture that was just drawn, with the names and hearts over it, as a JPEG: taken in the same breath as `tick`, before the browser shows it. */
const over = document.createElement('canvas');
(window as any).snap = (which = 0): string => {
  const world = document.querySelectorAll<HTMLCanvasElement>('.gloam-world')[which]!, root = world.parentElement!;
  over.width = world.width; over.height = world.height;
  const c = over.getContext('2d')!, by = world.width / root.clientWidth; c.drawImage(world, 0, 0);
  for (const t of root.querySelectorAll<HTMLElement>('.gloam-names span')) {
    const s = getComputedStyle(t); c.globalAlpha = Number(t.style.opacity || 1); c.font = `600 ${parseFloat(s.fontSize) * by}px system-ui, sans-serif`; c.fillStyle = s.color; c.textAlign = 'center'; c.textBaseline = 'bottom'; c.shadowColor = '#000c'; c.shadowBlur = 3;
    c.fillText(t.textContent ?? '', parseFloat(t.style.left) / 100 * world.width, parseFloat(t.style.top) / 100 * world.height);
  }
  c.globalAlpha = 1; c.shadowBlur = 0;
  return over.toDataURL('image/jpeg', 0.93).slice(23);
};

/** While things load: every timer goes off, and no time passes. */
(window as any).loads = () => { const due = timers; timers = []; for (const t of due) t.f(); run(); };
/** While `window.blind`, nothing is drawn: a story can be gone through quickly to where one wants to see it. */
const gl = WebGL2RenderingContext.prototype as any;
for (const what of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) { const does = gl[what]; gl[what] = function (...a: unknown[]) { if (!(window as any).blind) does.apply(this, a); }; }
/** Chance, the same every time from here on. */
(window as any).seed = (n: number) => { Math.random = () => { n = (n + 0x6D2B79F5) | 0; let t = Math.imul(n ^ (n >>> 15), 1 | n); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
(window as any).realNow = now;
