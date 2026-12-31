// GLOAM on screen: a quiet island friends walk together (core/gloam.ts). This is me in it: keys, mouse and fingers, the eye
// behind my back, where the others are as their apps say, the hour and the weather, which are everyone's, and the few
// words on the glass. What it looks like is client/gloamview.ts, what it sounds like client/gloamsound.ts. Loaded only
// once a friend plays (client/Game.tsx).
import './gloam.css';
import { untrack } from 'solid-js';
import {
  CAMP, HALL, housed, DAY_MS, SKIES, bodyAt, frameText, groundAt, growLand, growWood, hourAt, mix, noise, parseFrame, parseTurn, smooth, steepAt, floorAt, hallPosts, walled, sunAt, turnText, walk, weatherAt,
  type Frame, type Post, type Sky, type Turn, type Weather,
} from '../core/gloam';
import { GRAPHICS, type Graphics } from '../core/haulgraphics';
import type { GameHandle } from './game';
import { colourOf, isSoftware, isTyping, threeColourOf, type Face } from './gamekit';
import type { GameLinks } from './gamelinks';
import { createSound } from './gloamsound';
import type { Heard } from './gloamtypes';
import { campPlaces, createView, growIsle, ringStones, type Isle, type Quality, type View, type Walker } from './gloamview';
import { pacer } from './haulpace';
import { exposeHooks } from './hooks';
import { local } from './storage';

const SEND_MS = 66;
/** Others are shown this long ago, so there is a frame on either side to go between. */
const BEHIND_MS = 140;
const HEARD_MS = 6000;
/** The hours the sky button goes round: a moment before the sun is up, late morning, the sun going down, night. */
const STOPS = [0.255, 0.42, 0.722, 0.93] as const;
const SKY_ICONS: Record<Sky, string> = { clear: '☀️', hazy: '🌤️', fog: '🌫️', grey: '☁️', rain: '🌧️', storm: '⛈️' };

type Other = { frames: { at: number; f: Frame }[]; heard: number; ahead: number; way: number; x: number; z: number };

export function mountGloam(host: HTMLElement, opts: { game: GameHandle; me: string; links: GameLinks; faceOf: (key: string) => Face }): () => void {
  const { me, links, faceOf } = opts;
  const roomNow = () => opts.game.roomNow() ?? Date.now();
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, into: HTMLElement): HTMLElementTagNameMap[K] => { const e = document.createElement(tag); e.className = cls; into.append(e); return e; };
  const root = el('div', 'gloam', host);
  host.tabIndex = -1;
  const names = el('div', 'gloam-names', root), stick = el('div', 'gloam-stick', root), top = el('div', 'gloam-top', root), hint = el('div', 'gloam-hint', root), thumbs = el('div', 'gloam-thumbs', root);
  el('i', '', stick);
  const button = (text: string, label: string, into: HTMLElement, f: () => void) => {
    const b = el('button', '', into);
    b.type = 'button'; b.textContent = text; b.title = label; b.setAttribute('aria-label', label);
    b.addEventListener('click', () => { f(); host.focus({ preventScroll: true }); });
    return b;
  };

  const land = growLand(), wood = growWood(land);
  // Trunks, rocks and stones stop one: kept by the 8 m square they stand in.
  const posts = new Map<string, Post[]>();
  const post = (x: number, z: number, r: number, over = false) => { const k = `${Math.floor(x / 8)}:${Math.floor(z / 8)}`, l = posts.get(k); if (l) l.push({ x, z, r, over }); else posts.set(k, [{ x, z, r, over }]); };
  // As thick as each kind's trunk is at the ground (client/gloamflora.ts).
  for (const t of wood.spires) post(t.x, t.z, [0.38, 0.34, 0.2][t.kind % 3]! * t.size);
  for (const t of wood.broads) post(t.x, t.z, [0.25, 0.62, 0.35][t.kind % 3]! * t.size);
  for (const t of wood.lanterns) post(t.x, t.z, [0.45, 0.41, 0.5][t.kind % 3]! * t.size);
  for (const t of wood.crags) post(t.x, t.z, 2.6 * t.size);
  for (const t of wood.rocks) if (t.size > 0.45) post(t.x, t.z, 1.2 * t.size);
  // A fallen trunk is stopped at along its length, a stump all around.
  for (const t of wood.logs) if (t.kind === 0) for (const by of [-1.5, 0, 1.5]) post(t.x + Math.cos(t.turn) * by * t.size, t.z - Math.sin(t.turn) * by * t.size, 0.4 * t.size, true); else post(t.x, t.z, (t.kind === 1 ? 0.55 : 0.4) * t.size, true);
  for (const s of ringStones()) post(s.x, s.z, 0.85 * s.size);
  for (const p of campPlaces()) if (p.r > 0) post(p.x, p.z, p.r);
  for (const p of hallPosts()) post(p.x, p.z, p.r, p.over);
  const near: Post[] = [];
  const postsBy = (x: number, z: number): Post[] => {
    near.length = 0;
    const i = Math.floor(x / 8), j = Math.floor(z / 8);
    for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) { const l = posts.get(`${a}:${b}`); if (l) near.push(...l); }
    return near;
  };

  // Come in by the fire, each at a place of one's own around it, looking west over it to the sea.
  const seat = [...me].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % 7;
  const angle = -0.75 + seat * 0.25;
  const body = bodyAt(land, CAMP.x + Math.cos(angle) * 4.2, CAMP.z + Math.sin(angle) * 4.2, Math.PI / 2);
  let way = 0, lamp = false, lampTouched = false;
  /** Where the eye looks: `yaw` like a body's, `pitch` up. How far back it stands. */
  let yaw = Math.PI / 2, pitch = -0.06, back = 4.8, backNow = 4.8;

  // How finely it is drawn: chosen by whoever plays, never changed by itself in the middle of a walk.
  const saved = local.read('gloamGraphics');
  const coarse = matchMedia('(pointer: coarse)').matches;
  let quality: Quality = saved ?? (coarse ? 'low' : 'medium'), picked = false;
  /** None in a browser that has no WebGL 2, and for a moment after the graphics card dropped the picture. */
  let view: View | null = null, ready = false, soft = false, pace: ReturnType<typeof pacer> | null = null, lost = 0, again: ReturnType<typeof setTimeout> | undefined;
  const tear = () => {
    clearTimeout(again);
    const v = view;
    view = null; ready = false; pace = null;
    v?.dispose();
    v?.renderer.domElement.remove();
  };
  let isle: Isle | null = null;
  const build = () => {
    tear();
    if (!isle) return; // still growing: it builds when it is done
    const canvas = document.createElement('canvas');
    canvas.className = 'gloam-world';
    root.prepend(canvas);
    const made = createView(canvas, isle, quality);
    if (!made) {
      hint.textContent = 'No WebGL 2 in this browser';
      root.classList.remove('loading');
      hint.classList.remove('gone');
      return;
    }
    view = made;
    const gl = made.renderer.getContext() as WebGL2RenderingContext;
    soft = isSoftware(gl);
    // Asked before anything is drawn, so the first view costs little.
    if (soft && quality !== 'bare' && !saved && !picked) { quality = 'bare'; names4gear(); build(); return; }
    pace = soft ? pacer(gl) : null;
    if (root.clientWidth && root.clientHeight) made.size(root.clientWidth, root.clientHeight);
    // A card that is reset, or out of memory, takes the picture away: made anew, and at the second time one step lighter.
    canvas.addEventListener('webglcontextlost', () => {
      if (view !== made) return;
      if (++lost >= 2 && quality !== 'bare') { quality = quality === 'high' ? 'medium' : 'low'; names4gear(); }
      tear();
      if (lost < 6) again = setTimeout(build, 400 * lost);
    });
    root.classList.add('loading');
    void made.warm().then(() => { if (view === made) { ready = true; root.classList.remove('loading'); } });
  };
  const resize = new ResizeObserver(() => { if (root.clientWidth && root.clientHeight) view?.size(root.clientWidth, root.clientHeight); });

  // The hour and the weather follow the Room's clock, until someone turns the sky: then it is turned for everyone.
  let turned: Turn = { at: 0, shift: 0, sky: null };
  let shift = 0, weather: Weather = weatherAt(roomNow());
  // One from an hour that has not come yet would hold for good: nobody could turn the sky after it.
  const turnTo = (t: Turn) => { if (t.at > turned.at && t.at < roomNow() + 60_000) turned = t; };
  const say = (t: Partial<Turn>) => { turnTo({ ...turned, ...t, at: Math.max(turned.at + 1, Math.round(roomNow())) }); links.broadcast(turnText(turned)); };
  const nextStop = () => {
    const now = roomNow() + turned.shift, hour = hourAt(now);
    const stop = STOPS.find((s) => s > hour + 0.02) ?? STOPS[0];
    // The hour does not run evenly: look for when it comes.
    let ms = 0;
    for (; ms < DAY_MS; ms += 500) { const h = hourAt(now + ms); if (h >= stop && h < stop + 0.01) break; }
    say({ shift: turned.shift + ms });
  };
  const nextSky = () => {
    const all = Object.keys(SKIES) as Sky[];
    say({ sky: turned.sky === null ? 'fog' : all[(all.indexOf(turned.sky) + 1) % all.length]! });
  };
  // Just come in, I may not have heard yet how the sky was turned: a press waits for that, or it would turn it all back.
  const born = performance.now();
  let waiting: ReturnType<typeof setTimeout> | undefined;
  const heardFirst = (f: () => void) => () => {
    clearTimeout(waiting);
    const wait = born + 3500 - performance.now();
    if (!turned.at && wait > 0 && untrack(() => opts.game.membersOf('gloam').length) > 1) waiting = setTimeout(f, wait); else f();
  };
  const stopLinks = links.onChange(() => { if (turned.at) links.broadcast(turnText(turned)); });
  button('🌗', 'Later', top, heardFirst(nextStop));
  const skyButton = button('🌤️', 'Weather', top, heardFirst(nextSky));
  const setLamp = (on: boolean) => { lamp = on; lampTouched = true; };
  button('🏮', 'Lamp', top, () => setLamp(!lamp));
  const gear = button('', 'Graphics', top, () => {
    const next = GRAPHICS[(GRAPHICS.indexOf(quality as Graphics) + 1) % GRAPHICS.length]!;
    quality = next;
    picked = true;
    lost = 0;
    local.set('gloamGraphics', next);
    build();
    names4gear();
  });
  const names4gear = () => { gear.textContent = quality === 'bare' ? 'Low' : quality[0]!.toUpperCase() + quality.slice(1); };
  hint.textContent = coarse ? '' : 'WASD · Shift · Space · F';
  root.classList.add('loading');
  void growIsle(land, wood).then((made) => { if (gone) return; isle = made; build(); });
  names4gear();
  resize.observe(root);

  // Keys, only while the game has them; the mouse looks around while a button is held, or freely once it is caught.
  const held = new Set<string>();
  let jump = false;
  const KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'ShiftLeft', 'ShiftRight', 'KeyF']);
  const onKey = (e: KeyboardEvent) => {
    if (e.type === 'keyup') { held.delete(e.code); return; }
    if (isTyping(e.target) || e.ctrlKey || e.metaKey || e.altKey || !KEYS.has(e.code)) return;
    if (e.target instanceof HTMLButtonElement && e.code === 'Space') return;
    e.preventDefault();
    if (e.code === 'KeyF' && !e.repeat) setLamp(!lamp);
    if (e.code === 'Space') jump = true;
    held.add(e.code);
    hint.classList.add('gone');
  };
  const letGo = () => { held.clear(); jump = false; };
  // Only what is typed at the game: the chat beside it keeps its own keys, and takes none of mine along.
  host.addEventListener('keydown', onKey);
  host.addEventListener('keyup', onKey);
  host.addEventListener('focusout', letGo);
  addEventListener('blur', letGo);

  const look = (dx: number, dy: number, by: number) => { yaw -= dx * by; pitch = Math.min(1.15, Math.max(-1.25, pitch - dy * by)); };
  const fingers = new Map<number, { x: number; y: number; from: { x: number; y: number }; walks: boolean }>();
  let push = { x: 0, y: 0 };
  const caught = () => document.pointerLockElement === root;
  const onDown = (e: PointerEvent) => {
    if ((e.target as HTMLElement).closest('button')) return;
    host.focus({ preventScroll: true });
    if (e.pointerType === 'mouse') {
      if (!caught()) void (root.requestPointerLock?.() as unknown as Promise<void> | undefined)?.catch?.(() => undefined);
    } else {
      const r = root.getBoundingClientRect(), walks = e.clientX - r.left < r.width * 0.45 && ![...fingers.values()].some((f) => f.walks);
      if (walks) { stick.style.left = `${e.clientX - r.left}px`; stick.style.top = `${e.clientY - r.top}px`; stick.classList.add('on'); }
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY, from: { x: e.clientX, y: e.clientY }, walks });
      hint.classList.add('gone');
    }
    try { root.setPointerCapture(e.pointerId); } catch { /* gone already */ }
    if (e.pointerType === 'mouse') fingers.set(e.pointerId, { x: e.clientX, y: e.clientY, from: { x: e.clientX, y: e.clientY }, walks: false });
  };
  const onMove = (e: PointerEvent) => {
    if (caught()) { look(e.movementX, e.movementY, 0.0024); return; }
    const f = fingers.get(e.pointerId);
    if (!f) return;
    if (f.walks) {
      const dx = (e.clientX - f.from.x) / 52, dy = (e.clientY - f.from.y) / 52, l = Math.max(1, Math.hypot(dx, dy));
      push = { x: dx / l, y: dy / l };
      (stick.firstElementChild as HTMLElement).style.translate = `${push.x * 34}px ${push.y * 34}px`;
    } else look(e.clientX - f.x, e.clientY - f.y, 0.0062);
    f.x = e.clientX; f.y = e.clientY;
  };
  const onUp = (e: PointerEvent) => {
    if (fingers.get(e.pointerId)?.walks) { push = { x: 0, y: 0 }; stick.classList.remove('on'); (stick.firstElementChild as HTMLElement).style.translate = ''; }
    fingers.delete(e.pointerId);
  };
  const onWheel = (e: WheelEvent) => { e.preventDefault(); back = Math.min(9, Math.max(2.2, back * (1 + Math.sign(e.deltaY) * 0.1))); };
  root.addEventListener('pointerdown', onDown);
  root.addEventListener('pointermove', onMove);
  root.addEventListener('pointerup', onUp);
  root.addEventListener('pointercancel', onUp);
  root.addEventListener('wheel', onWheel, { passive: false });
  button('⤴', 'Jump', thumbs, () => undefined).addEventListener('pointerdown', () => { jump = true; });

  const others = new Map<string, Other>();
  const stopListening = links.listen((from, data) => {
    const turn = parseTurn(data);
    if (turn) { turnTo(turn); return; }
    const f = parseFrame(data);
    if (!f) return;
    const now = performance.now(), o = others.get(from) ?? { frames: [], heard: now, ahead: Infinity, way: 0, x: f.x, z: f.z };
    others.set(from, o);
    if (o.frames.length && f.t <= o.frames[o.frames.length - 1]!.f.t) return;
    // How far their clock is behind mine at the best: a frame that took longer was only late.
    o.ahead = Math.min(o.ahead + 0.05, now - f.t);
    o.frames.push({ at: f.t, f });
    if (o.frames.length > 12) o.frames.shift();
    o.heard = now;
  });

  const tags = new Map<string, HTMLElement>();
  const walkerOf = (key: string, o: Other, now: number): Walker | null => {
    const at = now - o.ahead - BEHIND_MS;
    let i = o.frames.length - 1;
    while (i > 0 && o.frames[i]!.at > at) i--;
    const a = o.frames[i], b = o.frames[i + 1] ?? a;
    if (!a || !b) return null;
    const t = b === a ? 0 : Math.min(1, Math.max(0, (at - a.at) / (b.at - a.at)));
    const x = mix(a.f.x, b.f.x, t), z = mix(a.f.z, b.f.z, t);
    let d = b.f.yaw - a.f.yaw;
    d -= Math.round(d / (Math.PI * 2)) * Math.PI * 2;
    o.way += Math.min(1, Math.hypot(x - o.x, z - o.z));
    o.x = x; o.z = z;
    return { key, x, y: mix(a.f.y, b.f.y, t), z, yaw: a.f.yaw + d * t, speed: mix(a.f.speed, b.f.speed, t), way: o.way, lamp: b.f.lamp, air: b.f.air, swims: b.f.swims, colour: threeColourOf(key) };
  };

  const sound = createSound();
  let flash = 0, nextFlash = 0, lastStep = 0, lastSent = 0, lastTurn = 0;
  const eyeAt = { x: body.x, y: body.y, z: body.z };
  const aim = () => {
    const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
    const fx = -sy * cp, fy = sp, fz = -cy * cp, head = 1.55;
    // Over the right shoulder, nearer where the land or a trunk would come between: up to the head itself, back to a wall.
    const beside = (d: number) => 0.45 * Math.min(1, d / 1.3);
    let room = back;
    for (let d = 0.12; d <= back; d += 0.16) {
      const x = eyeAt.x + cy * beside(d) - fx * d, z = eyeAt.z - sy * beside(d) - fz * d, y = eyeAt.y + head - fy * d;
      if (y < floorAt(land, x, z) + 0.3 || walled(x, y, z, 0.16) || (y < eyeAt.y + 3 && postsBy(x, z).some((p) => !p.over && Math.hypot(p.x - x, p.z - z) < p.r + 0.28))) { room = Math.max(0.05, d - 0.3); break; }
    }
    backNow = room < backNow ? room : mix(backNow, room, 0.08);
    const c = view!.camera;
    c.position.set(eyeAt.x + cy * beside(backNow) - fx * backNow, eyeAt.y + head - fy * backNow, eyeAt.z - sy * beside(backNow) - fz * backNow);
    c.position.y = Math.max(c.position.y, floorAt(land, c.position.x, c.position.z) + 0.28);
    c.rotation.set(pitch, yaw, 0, 'YXZ');
  };

  const heard: Heard = { dt: 0, hour: 0, weather, x: 0, y: 0, z: 0, speed: 0, ground: true, swims: false, floor: 'grass', home: 0, wood: 0, shore: 0, fire: 0, firePan: 0 };
  /** How far the sea is, looked for outward in eight directions, now and then. */
  let shore = 60, looked = 0;
  const listen = (dt: number, hour: number) => {
    if (performance.now() - looked > 400) {
      looked = performance.now();
      shore = 160;
      for (let a = 0; a < 8; a++) for (let d = 0; d < shore; d += 5) if (groundAt(land, body.x + Math.cos(a * 0.785) * d, body.z + Math.sin(a * 0.785) * d) < 0) { shore = d; break; }
    }
    // The nearer of the two fires; from the other side of the hall's wall only the open one is heard.
    const home = housed(body.x, body.y + 1, body.z), hearth = home || Math.hypot(HALL.x - body.x, HALL.z - body.z) < 6 ? HALL : CAMP;
    const dx = hearth.x - body.x, dz = hearth.z - body.z, far = Math.hypot(dx, dz), y = groundAt(land, body.x, body.z);
    heard.dt = dt; heard.hour = hour; heard.weather = weather;
    heard.x = body.x; heard.y = body.y; heard.z = body.z;
    heard.speed = Math.hypot(body.vx, body.vz); heard.ground = body.ground; heard.swims = body.swims;
    // Through the doorway it changes over two steps.
    heard.home = home ? smooth(-HALL.half - 0.2, -HALL.half + 1.4, body.x - HALL.x) : 0;
    heard.floor = home ? 'boards' : y < 0.05 ? 'water' : steepAt(land, body.x, body.z) > 0.7 ? 'rock' : y < 2 ? 'sand' : 'grass';
    // The same patches the wood grows in (core `growWood`).
    heard.wood = smooth(0.42, 0.62, noise(body.x / 46 + 3, body.z / 46 + 8, 4147)) * smooth(2, 4, y);
    heard.shore = shore; heard.fire = far;
    heard.firePan = far < 0.5 ? 0 : (dx * Math.cos(yaw) - dz * Math.sin(yaw)) / far;
    sound.hear(heard);
  };

  let last = performance.now(), raf = 0, gone = false;
  /** For pictures and tests: an hour and a sky held still. */
  let pinned: { hour?: number; sky?: Sky } = {};
  const tick = () => {
    if (gone) return;
    raf = requestAnimationFrame(tick);
    const now = performance.now(), dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    const on = (...codes: string[]) => (codes.some((c) => held.has(c)) ? 1 : 0);
    let sx = on('KeyD', 'ArrowRight') - on('KeyA', 'ArrowLeft') + push.x, sy = on('KeyS', 'ArrowDown') - on('KeyW', 'ArrowUp') + push.y;
    const l = Math.max(1, Math.hypot(sx, sy));
    sx /= l; sy /= l;
    const wish = { x: sx * Math.cos(yaw) + sy * Math.sin(yaw), z: sy * Math.cos(yaw) - sx * Math.sin(yaw), run: on('ShiftLeft', 'ShiftRight') === 1 || Math.hypot(push.x, push.y) > 0.92, jump };
    jump = false;
    // In short steps, whatever the pictures do, so nobody steps through a trunk.
    for (let rest = dt; rest > 1e-5; rest -= 1 / 60) { walk(land, body, wish, postsBy(body.x, body.z), Math.min(rest, 1 / 60)); wish.jump = false; }
    const speed = Math.hypot(body.vx, body.vz);
    way += speed * dt;
    const stepped = Math.floor((way * (2.5 - 0.75 * Math.min(1, Math.max(0, (speed - 3.6) / 3.4)))) / Math.PI);
    if (stepped !== lastStep) { if (body.ground && speed > 0.6) sound.step(Math.min(1, 0.35 + speed / 12)); lastStep = stepped; }
    // The eye follows a little behind, more so up and down.
    const f = 1 - Math.exp(-16 * dt), fy = 1 - Math.exp(-9 * dt);
    eyeAt.x = mix(eyeAt.x, body.x, f); eyeAt.z = mix(eyeAt.z, body.z, f); eyeAt.y = mix(eyeAt.y, body.y, fy);

    // A turned sky comes round quickly, but is seen coming.
    // Whole days are skipped unseen and the rest takes its time, so day and night never flicker by.
    shift += Math.round((turned.shift - shift) / DAY_MS) * DAY_MS;
    const goes = (turned.shift - shift) * (1 - Math.exp(-1.1 * dt)), most = (DAY_MS / 5) * dt;
    shift = Math.abs(turned.shift - shift) < 300 ? turned.shift : shift + Math.min(most, Math.max(-most, goes));
    const clock = roomNow() + shift, hour = pinned.hour ?? hourAt(clock);
    const goal = SKIES[pinned.sky ?? turned.sky ?? 'clear'], own = pinned.sky || turned.sky ? goal : weatherAt(clock), ease = pinned.sky ? 1 : 1 - Math.exp(-0.45 * dt);
    weather = { mist: mix(weather.mist, own.mist, ease), cloud: mix(weather.cloud, own.cloud, ease), rain: mix(weather.rain, own.rain, ease), wind: mix(weather.wind, own.wind, ease) };
    if (!lampTouched) lamp = sunAt(hour).y < 0.01;
    flash = Math.max(0, flash - dt * (flash > 0.6 ? 7 : 3.2));
    if (weather.rain > 0.8 && now > nextFlash) {
      if (nextFlash) { flash = 1; sound.thunder(250 + Math.random() * 2600); }
      nextFlash = now + 6000 + Math.random() * 17000;
    } else if (weather.rain < 0.6) nextFlash = 0;
    listen(dt, hour);

    if (now - lastSent > SEND_MS) {
      lastSent = now;
      links.broadcast(frameText({ t: now, x: body.x, y: body.y, z: body.z, yaw: body.yaw, speed, lamp, air: !body.ground && !body.swims, swims: body.swims }));
    }
    if (turned.at && now - lastTurn > 3000) { lastTurn = now; links.broadcast(turnText(turned)); }
    if (!view || !ready || (pace && !pace.ready(now))) return;
    aim();
    const walkers: Walker[] = [{ key: me, x: body.x, y: body.y, z: body.z, yaw: body.yaw, speed, way, lamp, air: !body.ground && !body.swims, swims: body.swims, colour: threeColourOf(me) }];
    for (const [key, o] of others) {
      if (now - o.heard > HEARD_MS) { others.delete(key); continue; }
      const w = walkerOf(key, o, now);
      if (w) walkers.push(w);
    }
    view.draw({ time: now / 1000, hour, weather, flash: flash > 0.6 ? 1 : flash * 0.8, walkers, follows: me });
    pace?.drawn(now);
    skyButton.textContent = turned.sky ? SKY_ICONS[turned.sky] : '🌦️';
    label(walkers);
  };
  const label = (walkers: readonly Walker[]) => {
    const seen = new Set<string>();
    for (const w of walkers) {
      if (w.key === me) continue;
      const p = view!.project(w.x, w.y + 2.0, w.z);
      if (!p || p.far > 90) continue;
      seen.add(w.key);
      let t = tags.get(w.key);
      if (!t) { t = el('span', '', names); t.style.color = colourOf(w.key); tags.set(w.key, t); }
      const face = faceOf(w.key), text = `${face.picture ? `${face.picture} ` : ''}${face.name}`;
      if (t.textContent !== text) t.textContent = text;
      t.style.left = `${(p.x * 100).toFixed(2)}%`;
      t.style.top = `${(p.y * 100).toFixed(2)}%`;
      t.style.opacity = String(1 - smooth(35, 90, p.far));
    }
    for (const [key, t] of tags) if (!seen.has(key)) { t.remove(); tags.delete(key); }
  };
  raf = requestAnimationFrame(tick);
  host.focus({ preventScroll: true });

  if (exposeHooks) {
    (window as unknown as { __gloam?: unknown }).__gloam = {
      me: () => ({ x: body.x, y: body.y, z: body.z, yaw: body.yaw }),
      others: () => [...others.keys()],
      put: (x: number, z: number, toYaw: number, toPitch: number) => { Object.assign(body, bodyAt(land, x, z, toYaw)); Object.assign(eyeAt, { x, y: body.y, z }); yaw = toYaw; pitch = toPitch; },
      pin: (p: { hour?: number; sky?: Sky }) => { pinned = p; },
      turned: () => turned,
    };
  }

  return () => {
    gone = true;
    cancelAnimationFrame(raf);
    stopListening();
    resize.disconnect();
    host.removeEventListener('keydown', onKey);
    host.removeEventListener('keyup', onKey);
    host.removeEventListener('focusout', letGo);
    clearTimeout(waiting);
    stopLinks();
    removeEventListener('blur', letGo);
    if (caught()) document.exitPointerLock();
    sound.stop();
    tear();
    root.remove();
    if (exposeHooks) delete (window as unknown as { __gloam?: unknown }).__gloam;
  };
}
