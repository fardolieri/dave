// GLOAM's menu (client/gloam.ts): what one sets and looks up, laid over the world, which goes on behind it. Opened by
// Esc, by the button in the corner and by a controller's Start; worked with a mouse, a thumb, the arrow keys or a
// controller. It also keeps Esc for the game where a browser lets a page have it, and the pointer where it was caught.
import { GRAPHICS, type Graphics } from '../core/haulgraphics';
import { SETTINGS, type Costs, type Setting } from '../core/gloamcosts';
import type { Played } from '../core/gloampad';
import { canFullscreen, exitFullscreenSafely, fullscreenElement, requestFullscreenSafely } from './fullscreen';
import { isTyping } from './gamekit';

/** What somebody plays with. */
export type Device = 'keys' | 'pad' | 'touch';

// The pictures of keys and buttons: drawn, since no font has them, and a controller's by where they lie, not by the
// letter on them, which is another on every make.
const svg = (w: number, h: number, inner: string) => `<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" aria-hidden="true">${inner}</svg>`;
const key = (...names: string[]) => names.map((n) => `<kbd>${n}</kbd>`).join('');
const mouse = (what: 'left' | 'wheel' | 'move') => svg(what === 'move' ? 30 : 16, 22,
  `<g${what === 'move' ? ' transform="translate(7)"' : ''}><rect x="1.5" y="1.5" width="13" height="19" rx="6.5"/>${
    what === 'left' ? '<path class="f" d="M8 1.5A6.5 6.5 0 0 0 1.5 8v1.5H8z"/><path d="M8 1.5v8M1.5 9.5h13"/>' : what === 'wheel' ? '<rect class="f" x="6.5" y="4.5" width="3" height="6" rx="1.5"/>' : '<path d="M8 1.5v6"/>'
  }</g>${what === 'move' ? '<path d="M4 8l-3 3 3 3M26 8l3 3-3 3"/>' : ''}`);
/** A stick: leaned, pushed all the way, moved up and down; and the right one pressed in. */
const stick = (how: 'L' | 'R' | 'far' | 'sail' | 'press') => svg(22, 22, `<circle cx="11" cy="11" r="9.5"${how === 'press' ? ' class="q"' : ''}/>${
  how === 'far' ? '<circle class="f" cx="11" cy="4.6" r="3.6"/>' : how === 'sail' ? '<path d="M8 8.5l3-3 3 3M8 13.5l3 3 3-3"/>' : how === 'press' ? '<circle cx="11" cy="11" r="6.8" stroke-width="2.4"/><text x="11" y="14" style="font-size:8.5px">R</text>' : `<text x="11" y="14.7">${how}</text>`}`);
/** The four buttons under the right thumb, the one to press filled: 0 the lowest, 1 the right, 2 the left, 3 the top one, as the Gamepad API counts them. */
const face = (which: number) => svg(22, 22, ([[11, 17.4], [17.4, 11], [4.6, 11], [11, 4.6]] as const).map(([x, y], i) => `<circle class="${i === which ? 'f' : 'q'}" cx="${x}" cy="${y}" r="${i === which ? 3.7 : 2.8}"/>`).join(''));
const cross = (arm: 'up' | 'right' | 'down' | 'left') => svg(22, 22, `<path class="q" d="M8 2h6v6h6v6h-6v6H8v-6H2V8h6z"/><rect class="f" x="${arm === 'left' ? 2 : arm === 'right' ? 14 : 8}" y="${arm === 'up' ? 2 : arm === 'down' ? 14 : 8}" width="6" height="6" rx="1"/>`);
/** The buttons under the forefingers, seen from the front: the two bumpers, and the triggers over them. */
const shoulder = (which: 'lb' | 'rb' | 'rt') => svg(30, 20, ([['lb', '<rect x="2" y="12" width="11" height="5.5" rx="2.5"'], ['rb', '<rect x="17" y="12" width="11" height="5.5" rx="2.5"'], ['lt', '<path d="M3.5 9V6a4 4 0 0 1 8 0v3z"'], ['rt', '<path d="M18.5 9V6a4 4 0 0 1 8 0v3z"']] as const).map(([name, d]) => `${d} class="${name === which ? 'f' : 'q'}"/>`).join(''));
/** The two small ones in the middle: Back and Start, View and Menu, Create and Options. */
const middle = (which: 'back' | 'start') => svg(26, 14, `<rect class="${which === 'back' ? 'f' : 'q'}" x="2" y="4" width="9" height="6" rx="3"/><rect class="${which === 'start' ? 'f' : 'q'}" x="15" y="4" width="9" height="6" rx="3"/>`);
/** A phone's screen, and the thumb on its left or right half. */
const thumb = (side: 'left' | 'right') => svg(32, 20, `<rect class="q" x="1.5" y="2" width="29" height="16" rx="3.5"/>${
  side === 'left' ? '<circle cx="9" cy="10" r="4.5"/><circle class="f" cx="9" cy="10" r="1.8"/>' : '<circle class="f" cx="23" cy="10" r="2"/><path d="M18.5 8l-2 2 2 2M27.5 8l2 2-2 2"/>'}`);
/** One of the buttons on the glass. */
const round = (picture: string) => `<b>${picture}</b>`;
const BARS = svg(24, 24, '<path d="M5 7.5h14M5 12h14M5 16.5h14"/>'), CLOSE = svg(24, 24, '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>');
const SPEAKER = svg(24, 24, '<path d="M4 9.5h3.5L12 6v12l-4.5-3.5H4zM15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/>');
const FULL = svg(24, 24, '<path d="M4.5 9V4.5H9M15 4.5h4.5V9M19.5 15v4.5H15M9 19.5H4.5V15"/>'), SMALL = svg(24, 24, '<path d="M9 4.5V9H4.5M19.5 9H15V4.5M15 19.5V15h4.5M4.5 15H9v4.5"/>');

/** Every action and how it is done, for each thing to play with. One without a word is a row of pictures. */
const LISTS: Record<Device, { picture: string; name: string; rows: readonly (readonly [what: string, how: string])[] }> = {
  keys: { picture: svg(24, 24, '<rect x="2.5" y="6.5" width="19" height="11" rx="2.5"/><path d="M6.5 10.5h.01M10.2 10.5h.01M13.8 10.5h.01M17.5 10.5h.01M8 14h8"/>'), name: 'Keyboard and mouse', rows: [
    ['Walk', key('W', 'A', 'S', 'D')], ['Run', key('Shift')], ['Look', mouse('move')], ['Jump', key('Space')], ['Sneak', key('C')], ['Axe', mouse('left') + key('X')],
    ['Boat', key('E')], ['Sail', key('W', 'S')], ['Pod, hart', key('E')], ['Campfire', key('G')], ['Lamp', key('F')], ['Zoom', mouse('wheel')], ['Menu', key('Esc')],
    ['', '🍐🍐🍐 + 🐾 → 🦌'],
    ['', `${key('1')}👋 ${key('2')}🙌 ${key('3')}💃 ${key('4')}🪑 ${key('5')}🧔`],
  ] },
  pad: { picture: svg(24, 24, '<path d="M7.75 6.5h8.5a4.75 4.75 0 0 1 4.65 3.8l.95 4.75a2.6 2.6 0 0 1-4.5 2.25L15.5 15.25h-7L6.65 17.3a2.6 2.6 0 0 1-4.5-2.25l.95-4.75A4.75 4.75 0 0 1 7.75 6.5ZM8.5 9.4v3M7 10.9h3M14.25 11.9h.01M16.75 9.9h.01"/>'), name: 'Controller', rows: [
    ['Walk', stick('L')], ['Run', stick('far')], ['Look', stick('R')], ['Jump', face(0)], ['Sneak', face(1)], ['Axe', face(2) + shoulder('rt')],
    ['Boat', face(3)], ['Sail', stick('sail')], ['Pod, hart', face(3)], ['Campfire', stick('press')], ['Lamp', middle('back')], ['Zoom', shoulder('lb') + shoulder('rb')], ['Menu', middle('start')],
    ['', '🍐🍐🍐 + 🐾 → 🦌'],
    ['', `${cross('up')}👋 ${cross('right')}🙌 ${cross('left')}💃 ${cross('down')}🪑`],
  ] },
  touch: { picture: svg(24, 24, '<rect x="7" y="2.5" width="10" height="19" rx="2.5"/><path d="M11 18h2"/>'), name: 'Touch', rows: [
    ['Walk', thumb('left')], ['Run', stick('far')], ['Look', thumb('right')], ['Jump', round('⤴')], ['Sneak', round('🐾')], ['Axe', round('🪓')],
    ['Boat', round('⛵')], ['Sail', stick('sail')], ['Pod, hart', round('🍐') + round('🦌')], ['Campfire', round('🔥')], ['Lamp', round('🏮')], ['Wave', round('👋')], ['Menu', round(BARS)],
    ['', '🍐🍐🍐 + 🐾 → 🦌'],
  ] },
};

export type Menu = {
  readonly open: boolean;
  /** Keys typed at the game while it is open. */
  key(e: KeyboardEvent): void;
  /** What a controller did in this picture: true while the menu has it, so that the world takes none of it. */
  pad(g: Played): boolean;
  /** What is played with just now: its actions are the ones listed. */
  plays(device: Device): void;
  /** What the world is like, as the menu shows it. */
  shows(now: { sky: string; graphics: Graphics }): void;
  /** How far the measuring is, 0 to 1; null when there is none. */
  measures(share: number | null): void;
  /** What came out of it, shown where the controls are listed. */
  costs(found: Costs & { graphics: Graphics; width: number; height: number }): void;
  dispose(): void;
};

export function createMenu(o: {
  /** The game's glass, which catches the pointer; what has the keys; and where the corner's button goes. */
  root: HTMLElement; host: HTMLElement; corner: HTMLElement;
  plays: Device; sound: number; graphics: Graphics;
  setSound(level: number): void; setGraphics(to: Graphics): void;
  /** Finds out what each setting costs here, or stops that. */
  measure(): void;
  another(): void; later(): void; sky(): void; leave(): void;
  /** It opened: whatever was held is let go. */
  opened(): void;
}): Menu {
  const { root, host } = o;
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, into: HTMLElement): HTMLElementTagNameMap[K] => { const e = document.createElement(tag); e.className = cls; into.append(e); return e; };
  const button = (inner: string, label: string, into: HTMLElement, f: () => void) => {
    const b = el('button', '', into);
    b.type = 'button'; b.innerHTML = inner; b.title = label; b.setAttribute('aria-label', label);
    b.addEventListener('click', f);
    return b;
  };
  const veil = el('div', 'gloam-menu', root), box = el('div', 'gloam-menu-in', veil);
  veil.setAttribute('role', 'dialog'); veil.setAttribute('aria-label', 'Menu');
  const set = el('div', 'gloam-set', box), act = el('div', 'gloam-do', box), keys = el('div', 'gloam-keys', box);
  /** What the arrows and a controller go through: down the rows, and along each. */
  const rows: HTMLElement[][] = [];

  const resume = button('Continue', 'Continue', set, () => hide(mouse));
  resume.className = 'gloam-resume';
  rows.push([resume]);
  const slider = (picture: string, label: string, level: number, f: (level: number) => void) => {
    const row = el('label', 'gloam-level', set);
    el('span', '', row).innerHTML = picture;
    const input = el('input', '', row);
    input.type = 'range'; input.min = '0'; input.max = '1'; input.step = '0.05'; input.value = String(level);
    input.title = label; input.setAttribute('aria-label', label);
    const paint = () => input.style.setProperty('--at', `${Number(input.value) * 100}%`);
    input.addEventListener('input', () => { paint(); f(Number(input.value)); });
    paint();
    rows.push([input]);
  };
  slider(SPEAKER, 'Sound', o.sound, o.setSound);
  const grades = el('div', 'gloam-grades', set);
  grades.setAttribute('role', 'group'); grades.setAttribute('aria-label', 'Graphics');
  let graphics = o.graphics;
  const grade = [...GRAPHICS].reverse().map((g) => { const b = button(g[0]!.toUpperCase() + g.slice(1), g[0]!.toUpperCase() + g.slice(1), grades, () => { if (g !== graphics) o.setGraphics(g); }); b.setAttribute('aria-pressed', String(g === graphics)); return [g, b] as const; });
  rows.push(grade.map(([, b]) => b));
  const measure = button('Measure', 'Measure', set, o.measure);
  measure.className = 'gloam-measure';
  rows.push([measure]);

  const world = el('div', 'gloam-sky', act);
  button('🧔', 'Somebody else', world, o.another);
  button('🌗', 'Later', world, o.later);
  const sky = button('🌦️', 'Weather', world, o.sky);
  rows.push([...world.children] as HTMLElement[]);
  // Fullscreen is the tile's, as the button in its head makes it (client/Game.tsx), and only where a browser has it.
  const out = el('div', 'gloam-out', act), tile = host.closest<HTMLElement>('.share');
  const full = () => tile !== null && fullscreenElement() === tile;
  const fs = tile && canFullscreen() ? button('', 'Fullscreen', out, () => { if (full()) exitFullscreenSafely(); else { requestFullscreenSafely(tile); entering = mouse || caught; asks = true; } }) : null;
  button('Leave game', 'Leave game', out, o.leave);
  rows.push([...out.children] as HTMLElement[]);

  const tabs = el('div', 'gloam-tabs', keys), list = el('div', 'gloam-list', keys);
  tabs.setAttribute('role', 'group'); tabs.setAttribute('aria-label', 'Controls');
  let plays = o.plays, listed: Device | null = null, chose = false;
  const tab = (Object.keys(LISTS) as Device[]).map((d) => [d, button(LISTS[d].picture, LISTS[d].name, tabs, () => { chose = true; lists(d); })] as const);
  rows.push(tab.map(([, b]) => b));
  const lists = (d: Device) => {
    if (d === listed) return;
    listed = d;
    for (const [name, b] of tab) b.setAttribute('aria-pressed', String(name === d));
    list.innerHTML = LISTS[d].rows.map(([what, how]) => (what ? `<div><i>${what}</i>${how}</div>` : `<div class="wide">${how}</div>`)).join('');
  };

  // Esc. In fullscreen a browser takes it for itself, and leaves; Chromium hands it to a page that asks, and still leaves
  // when it is held. Asked as long as the tile has the screen.
  const board = (navigator as Navigator & { keyboard?: { lock?: (codes: string[]) => Promise<void>; unlock?: () => void } }).keyboard;
  let kept = false, holds = false;
  /** Fullscreen was asked for, and with a mouse: the menu shuts once the screen is the game's, and its pointer is caught then, as a browser grants one of the two at a time. */
  let asks = false, entering = false;
  const onFull = () => {
    const on = full();
    if (on && asks) { const catches = entering; caught = false; hide(false); if (catches) catchIt(); }
    asks = entering = false;
    if (on !== kept) { kept = on; holds = false; try { if (on) void board?.lock?.(['Escape']).then(() => { holds = kept; }, () => undefined); else board?.unlock?.(); } catch { /* not in this browser */ } }
    if (fs) { fs.innerHTML = `${on ? SMALL : FULL}Fullscreen`; fs.title = on ? 'Leave fullscreen' : 'Fullscreen'; fs.setAttribute('aria-label', fs.title); }
  };

  let open = false;
  /** The pointer was caught when it opened, so it is caught again when it closes. `lost`: when a browser took it back, which is what opened it. */
  let caught = false, had = document.pointerLockElement === root, asked = false, lost = -Infinity, mouse = false;
  const corner = button(BARS, 'Menu', o.corner, () => { if (open) hide(mouse); else show(false); });
  corner.className = 'gloam-burger';
  const show = (keyed: boolean) => {
    if (open) return;
    open = true; chose = false;
    caught = document.pointerLockElement === root;
    if (caught) { asked = true; document.exitPointerLock(); }
    root.classList.add('menu');
    veil.classList.toggle('keyed', keyed);
    veil.scrollTop = 0;
    corner.innerHTML = CLOSE; corner.title = 'Continue'; corner.setAttribute('aria-label', 'Continue');
    lists(plays);
    o.opened();
    resume.focus({ preventScroll: true });
  };
  /**
   * `catches`: the pointer too, as a mouse shut it; where it was caught before, it is caught again anyway. A browser may
   * refuse that for a moment after Esc: the next click into the world takes it then.
   */
  const hide = (catches: boolean) => {
    if (!open) return;
    open = asks = entering = false;
    root.classList.remove('menu');
    corner.innerHTML = BARS; corner.title = 'Menu'; corner.setAttribute('aria-label', 'Menu');
    host.focus({ preventScroll: true });
    if (catches || caught) catchIt();
  };
  const catchIt = () => { try { void (root.requestPointerLock?.() as unknown as Promise<void> | undefined)?.catch?.(() => undefined); } catch { /* not now */ } };
  // A pointer that was caught and is free again without my doing: that was Esc, which a browser keeps for itself then.
  // Not so when the window or the tab was left, which frees it too.
  const onLock = () => {
    const now = document.pointerLockElement === root;
    if (now) { had = true; return; }
    if (!had) return;
    had = false;
    if (asked) { asked = false; return; }
    if (open || !document.hasFocus() || document.visibilityState !== 'visible') return;
    show(false);
    caught = true; lost = performance.now();
  };
  // The window went first and the pointer with it, but told of it later.
  const onBlur = () => { if (open && performance.now() - lost < 400) { caught = false; hide(false); } };
  /** When Esc was pressed last, by the key's own clock: a slow picture between two presses does not pull them apart. */
  let pressed = -Infinity;
  const onEsc = (e: KeyboardEvent) => {
    if (e.code !== 'Escape' || e.repeat) return;
    // Mine when it is typed at the game, or at anything while the game has the whole screen; never one typed into the chat.
    const here = e.target instanceof Node && host.contains(e.target);
    if (!here && (!full() || isTyping(e.target))) return;
    e.preventDefault();
    // Where a browser frees the pointer and tells the page of the key as well, that is one press, not two.
    if (open && performance.now() - lost < 400) return;
    const twice = e.timeStamp - pressed < 500;
    pressed = e.timeStamp;
    // Twice in a row is out of fullscreen, whatever the first one did to the menu.
    if (twice && full()) { pressed = -Infinity; caught = false; hide(false); exitFullscreenSafely(); return; }
    if (!open) { show(true); return; }
    // Shut by Esc, the pointer is caught again only where the key is the page's own. Anywhere else Chromium takes back, at
    // the key's release, whatever was caught at its press, and refuses for a second after: the next click takes it there.
    if (!holds) caught = false;
    hide(false);
  };
  // A click beside everything is a click back into the world.
  let beside = false;
  const onPointer = (e: PointerEvent) => { mouse = e.pointerType === 'mouse'; };
  root.addEventListener('pointerdown', onPointer, true);
  veil.addEventListener('pointerdown', (e) => { beside = e.target === veil || e.target === box; veil.classList.remove('keyed'); });
  veil.addEventListener('click', (e) => { if (beside && (e.target === veil || e.target === box)) hide(mouse); });
  veil.addEventListener('keydown', (e) => { if (e.code === 'Tab') veil.classList.add('keyed'); });
  document.addEventListener('pointerlockchange', onLock);
  document.addEventListener('fullscreenchange', onFull);
  document.addEventListener('webkitfullscreenchange', onFull);
  document.addEventListener('keydown', onEsc);
  addEventListener('blur', onBlur);
  onFull();

  /** A browser makes a page fullscreen only for a key or a click, never for a controller's button: no step leads there then. Out of it anything does. */
  const can = (e: HTMLElement) => e !== fs || full() || navigator.userActivation?.isActive !== false;
  /** A step through what can be set: up and down from row to row, left and right along one, or a slider's own way. */
  const go = (x: number, y: number) => {
    veil.classList.add('keyed');
    const lit = document.activeElement, i = rows.findIndex((r) => r.includes(lit as HTMLElement));
    if (i < 0) { resume.focus(); return; }
    const row = rows[i]!.filter(can), j = row.indexOf(lit as HTMLElement);
    if (y) { const to = rows[Math.min(rows.length - 1, Math.max(0, i + y))]!.filter(can); (to[Math.min(j, to.length - 1)] ?? to[0])!.focus(); return; }
    if (lit instanceof HTMLInputElement) { const to = Math.min(1, Math.max(0, Math.round((Number(lit.value) + x * 0.05) * 100) / 100)); if (to !== Number(lit.value)) { lit.value = String(to); lit.dispatchEvent(new Event('input', { bubbles: true })); } return; }
    row[Math.min(row.length - 1, Math.max(0, j + x))]!.focus();
  };

  return {
    get open() { return open; },
    key(e) {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const way = ({ ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] } as Record<string, [number, number]>)[e.code];
      if (!way) return;
      e.preventDefault();
      go(way[0], way[1]);
    },
    pad(g) {
      if (g.menu) { if (open) hide(false); else show(true); return true; }
      if (!open) return false;
      if (g.back) { hide(false); return true; }
      if (g.go.x || g.go.y) go(g.go.x, g.go.y);
      const lit = document.activeElement;
      if (g.ok && lit instanceof HTMLButtonElement && veil.contains(lit)) lit.click();
      return true;
    },
    plays(device) { plays = device; if (open && !chose) lists(device); },
    shows(now) {
      if (sky.textContent !== now.sky) sky.textContent = now.sky;
      if (now.graphics !== graphics) { graphics = now.graphics; for (const [g, b] of grade) b.setAttribute('aria-pressed', String(g === graphics)); }
    },
    measures(share) {
      const text = share === null ? 'Measure' : 'Measuring';
      if (measure.textContent !== text) { measure.textContent = text; measure.title = text; measure.setAttribute('aria-label', text); }
      measure.style.setProperty('--at', `${Math.round((share ?? 0) * 100)}%`);
    },
    costs(found) {
      // The dearest first. What is less than such a clock can tell is none.
      const all = (Object.entries(found.each) as [Setting, number][]).sort((a, b) => b[1] - a[1]), most = Math.max(0.1, all[0]?.[1] ?? 0), ms = (v: number) => (v < 0.05 ? '0' : `−${v.toFixed(v < 100 ? 1 : 0)}`);
      list.innerHTML = `<div class="wide">${found.graphics[0]!.toUpperCase() + found.graphics.slice(1)} · ${found.width} × ${found.height} · ${found.picture.toFixed(1)} ms</div>${all.map(([what, v]) => `<div class="cost"><i>${SETTINGS[what]}</i><s style="--at:${Math.round(Math.max(0, v / most) * 100)}%"></s><b>${ms(v)}</b></div>`).join('')}`;
      listed = null; chose = true;
      for (const [, b] of tab) b.setAttribute('aria-pressed', 'false');
      list.scrollIntoView({ block: 'nearest' });
    },
    dispose() {
      document.removeEventListener('pointerlockchange', onLock);
      document.removeEventListener('fullscreenchange', onFull);
      document.removeEventListener('webkitfullscreenchange', onFull);
      document.removeEventListener('keydown', onEsc);
      removeEventListener('blur', onBlur);
      if (kept) try { board?.unlock?.(); } catch { /* not in this browser */ }
    },
  };
}
