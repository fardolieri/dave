// GLOAM on screen: a quiet island friends walk together (core/gloam.ts). This is me in it: keys, mouse, fingers and a
// controller, the eye behind my back, where the others are as their apps say, the hour and the weather, which are
// everyone's, and the few things on the glass. What it looks like is client/gloamview.ts, what it sounds like
// client/gloamsound.ts, and what one sets and looks up is in its menu, client/gloammenu.ts. Loaded only once a friend
// plays (client/Game.tsx).
import './gloam.css';
import { untrack } from 'solid-js';
import {
  BEACON, CAMP, FLOATS, HALL, JETTY, RUIN, TARN, beaconAt, beaconPosts, housed, jettyAt, DAY_MS, SKIES, bodyAt, deepAt, frameText, groundAt, growLand, growWood, hallOff, hash, hourAt, mix, noise, ownOf, parseFrame, parsePersonText, parseTurn, personText, plainAt, smooth, slipAt, steepAt, floorAt, hallPosts, walled, sunAt, turnText, walk, weatherAt, lightsAt, snowyAt, SNOW, STACKS, STACK_FEET, TOR, WRECK,
  DOES, DOES_S, type Does, type Frame, type Post, type Sky, type Turn, type Weather,
} from '../core/gloam';
import { SEATS, SEAT_TURNS, atBerth, fromShip, holds, sail, swellAt, toShip, windOver, type Ship } from '../core/gloamboat';
import { createFlocks } from '../core/gloamflock';
import { createMere } from '../core/gloammere';
import { CARRIES, FEEDS, GIVES, LAYS, beside, blazeText, burns, fedAt, hungry, layable, learnt, parseBlaze, spent, spotOf, type Blaze } from '../core/gloamfire';
import { createPace } from '../core/gloampace';
import { postsOf } from '../core/gloamstone';
import { calm, type Comer, type Grazer, heeds, HERD_SIZES, herdsAt, type Keep, minding, minds, parseWord, type Shy, unkept, wordText } from '../core/gloamherd';
import { PODS } from '../core/gloamfriend';
import { gainOf } from '../core/gloamloud';
import type { Graphics } from '../core/haulgraphics';
import { createPad } from '../core/gloampad';
import type { GameHandle } from './game';
import { PEOPLE } from './gloamheads';
import { cardOf, colourOf, isSoftware, isTyping, threeColourOf, type Face } from './gamekit';
import type { GameLinks } from './gamelinks';
import { createAxe, type Swing } from './gloamaxe';
import { createBonds, type Use } from './gloambond';
import { SUNK, fin } from './gloammodels';
import { beatOf } from '../core/gloamfell';
import { gustAt } from './gloamlight';
import { cueContext } from './sound';
import { createMenu, type Device } from './gloammenu';
import { createSound } from './gloamsound';
import { MOST_HARES, type Hare, type Hart } from './gloamfauna';
import type { Heard } from './gloamtypes';
import type { Movement, Walker } from './gloamfolk';
import type { Gauge, Measure } from './gloamcost';
import { campPlaces, createView, growIsle, ringStones, type Isle, type Quality, type View } from './gloamview';
import { glides, type Glide } from './glide';
import { pacer } from './haulpace';
import { exposeHooks } from './hooks';
import posthog from './posthog';
import { local } from './storage';

const SEND_MS = 66;
/** Others are shown this long ago, so there is a frame on either side to go between. */
const BEHIND_MS = 140;
const HEARD_MS = 6000;
/** The hours the sky button goes round: a moment before the sun is up, late morning, the sun going down, night. */
const STOPS = [0.255, 0.42, 0.722, 0.93] as const;
const SKY_ICONS: Record<Sky, string> = { clear: '☀️', hazy: '🌤️', fog: '🌫️', grey: '☁️', rain: '🌧️', storm: '⛈️' };

type Other = { frames: { at: number; f: Frame }[]; heard: number; ahead: number; x: number; z: number; /** When, by their clock, they began their last swings, which of a row each is, and where it meets a trunk, known once it is drawn. */ swings: { at: number; kind: number; off?: Swing['off'] }[] };

export function mountGloam(host: HTMLElement, opts: { game: GameHandle; me: string; links: GameLinks; faceOf: (key: string) => Face }): () => void {
  const { me, links, faceOf } = opts;
  const roomNow = () => opts.game.roomNow() ?? Date.now();
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, into: HTMLElement): HTMLElementTagNameMap[K] => { const e = document.createElement(tag); e.className = cls; into.append(e); return e; };
  const root = el('div', 'gloam', host);
  host.tabIndex = -1;
  const names = el('div', 'gloam-names', root), stick = el('div', 'gloam-stick', root), top = el('div', 'gloam-top', root), hint = el('div', 'gloam-hint', root), thumbs = el('div', 'gloam-thumbs', root);
  const knob = glides(el('i', '', stick)), glass = { w: 1, h: 1 };
  const button = (text: string, label: string, into: HTMLElement, f: () => void) => {
    const b = el('button', '', into);
    b.type = 'button'; b.textContent = text; b.title = label; b.setAttribute('aria-label', label);
    b.addEventListener('click', () => { f(); host.focus({ preventScroll: true }); });
    return b;
  };

  const land = growLand(), wood = growWood(land);
  // Trunks, rocks and stones stop one: kept by the 8 m square they stand in.
  const posts = new Map<number, Post[]>(), plot = (i: number, j: number) => (i + 512) * 1024 + j + 512;
  const post = (x: number, z: number, r: number, over = false): Post => { const k = plot(Math.floor(x / 8), Math.floor(z / 8)), l = posts.get(k), p = { x, z, r, over }; if (l) l.push(p); else posts.set(k, [p]); return p; };
  /** The trunks an axe can take, as core/gloamfell.ts counts them. */
  const stems: Post[] = [];
  // As thick as each kind's trunk is at the ground (client/gloamflora.ts).
  for (const t of wood.spires) stems.push(post(t.x, t.z, [0.38, 0.34, 0.2][t.kind % 3]! * t.size));
  for (const t of wood.pines) stems.push(post(t.x, t.z, [0.6, 0.51, 0.71][t.kind % 3]! * t.size));
  // The dead ones: along the whole of the fallen trunk, around the one that stands and along the top it lost.
  for (const t of wood.giants) {
    const part = (x: number, z: number, r: number) => post(t.x + (x * Math.cos(t.turn) + z * Math.sin(t.turn)) * t.size, t.z + (z * Math.cos(t.turn) - x * Math.sin(t.turn)) * t.size, r * t.size, true);
    if (t.kind) { post(t.x, t.z, 0.6 * t.size); part(1.4, 1.04, 0.28); part(2.3, 0.72, 0.28); part(3.2, 0.27, 0.25); } else for (let k = 0; k <= 10; k++) part(k * 0.98 - 4.9, 0, k ? 0.55 : 1.1);
  }
  for (const t of wood.broads) stems.push(post(t.x, t.z, [0.34, 0.69, 0.42][t.kind % 3]! * t.size));
  for (const t of wood.lanterns) stems.push(post(t.x, t.z, [0.45, 0.41, 0.5][t.kind % 3]! * t.size));
  const fins = [0, 1].map((k) => fin(k).toNonIndexed().getAttribute('position').array);
  for (const t of wood.crags) if (t.kind < 3) post(t.x, t.z, 2.6 * t.size); else for (const p of postsOf(fins[t.kind - 3]!, t, SUNK, (x, z) => groundAt(land, x, z))) post(p.x, p.z, p.r);
  // The slab is longer than it is deep, with a smaller stone at its corner.
  for (const t of wood.rocks) if (t.size > 0.45) for (const [x, z, r] of t.kind % 3 === 2 ? [[-0.5, 0, 1.1], [0.5, 0, 1.1], [-1.1, -0.75, 0.5]] as const : [[0, 0, 1.05]] as const) post(t.x + (x * Math.cos(t.turn) + z * Math.sin(t.turn)) * t.size, t.z + (z * Math.cos(t.turn) - x * Math.sin(t.turn)) * t.size, r * t.size);
  // A fallen trunk is stopped at along its length, a stump all around.
  for (const t of wood.logs) if (t.kind === 0) for (const by of [-1.5, 0, 1.5]) post(t.x + Math.cos(t.turn) * by * t.size, t.z - Math.sin(t.turn) * by * t.size, 0.4 * t.size, true); else post(t.x, t.z, (t.kind === 1 ? 0.55 : 0.4) * t.size, true);
  // What lies on the shore: a trunk along its length, the ribs of the wreck, the rocks before the coast.
  const line = (t: { x: number; z: number; turn: number; size?: number }, half: number, r: number) => { for (let k = -half; k <= half; k += 0.9) post(t.x + Math.cos(t.turn) * k * (t.size ?? 1), t.z - Math.sin(t.turn) * k * (t.size ?? 1), r * (t.size ?? 1), true); };
  for (const t of wood.drift) if (t.kind === 0) line(t, 2.7, 0.35);
  line(WRECK, 4, 1.1);
  for (const t of wood.cairns) post(t.x, t.z, 0.55 * t.size, true);
  for (const s of STACK_FEET) post(s.x, s.z, s.r);
  for (const s of ringStones()) post(s.x, s.z, 0.85 * s.size);
  for (const p of campPlaces()) if (p.r > 0) post(p.x, p.z, p.r);
  for (const p of [...hallPosts(), ...beaconPosts()]) post(p.x, p.z, p.r, p.over);
  const near: Post[] = [];
  const postsBy = (x: number, z: number): Post[] => {
    near.length = 0;
    const i = Math.floor(x / 8), j = Math.floor(z / 8);
    for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) { const l = posts.get(plot(a, b)); if (l) for (const p of l) near.push(p); }
    axe.lies(x, z, near);
    for (const b of blazes.values()) if (Math.abs(b.x - x) < 12 && Math.abs(b.z - z) < 12) near.push({ x: b.x, z: b.z, r: 0.42, over: true });
    return near;
  };
  const axe = createAxe({ land, wood, stems, roomNow, say: (text) => { links.broadcast(text); }, others: postsBy, behind: BEHIND_MS, felled: () => { if (!fuel) hints(coarse ? '🪵 → 🔥' : '🪵 · G → 🔥'); fuel = Math.min(CARRIES, fuel + GIVES); } });
  /** The fires that burn about the island, whoever lit them, and the wood I have for more, in fires. */
  const blazes = new Map<string, Blaze>();
  let fuel = 0, stoops = -Infinity, toFire = 0;

  // Come in by the fire, each at a place of one's own around it, looking west over it to the sea.
  const seat = [...me].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % 7;
  const angle = -0.75 + seat * 0.25;
  const body = bodyAt(land, CAMP.x + Math.cos(angle) * 4.2, CAMP.z + Math.sin(angle) * 4.2, Math.PI / 2);
  let lamp = false, lampTouched = false;
  /** Where the eye looks: `yaw` like a body's, `pitch` up. How far back it stands. */
  let yaw = Math.PI / 2, pitch = -0.06, back = 4.8, backNow = 4.8;

  // How finely it is drawn: chosen by whoever plays. By itself only its pixels grow fewer on a slow machine, and if that is
  // not enough and nobody chose, it goes one step lighter.
  const saved = local.read('gloamGraphics');
  const coarse = matchMedia('(pointer: coarse)').matches;
  let quality: Quality = saved ?? (coarse ? 'low' : 'medium'), picked = false;
  /** None in a browser that has no WebGL 2, and for a moment after the graphics card dropped the picture. */
  let view: View | null = null, ready = false, soft = false, pace: ReturnType<typeof pacer> | null = null, lost = 0, again: ReturnType<typeof setTimeout> | undefined;
  const tear = () => {
    clearTimeout(again);
    if (measuring) stopMeasuring();
    const v = view;
    view = null; ready = false; pace = null;
    v?.dispose();
    v?.renderer.domElement.remove();
  };
  let isle: Isle | null = null, share = createPace();
  // How smoothly it runs on a friend's own machine, which nobody else can see: told for each picture built after half a minute of it, and after five, when a phone is warm.
  const TELLS = [30_000, 300_000];
  let gaps: number[] = [], told = 0, played = 0, card = '';
  /** How long the page itself worked at each of the last pictures, and how much of that to hand it to the card, in which it waits for one that is behind: where that is most of it, fewer pixels are no help. */
  const LATELY = 240, worked = new Float32Array(LATELY), handed = new Float32Array(LATELY);
  let works = 0;
  const workedAt = (now: number) => { const i = works++ % LATELY; worked[i] = performance.now() - now; handed[i] = view!.painted(); };
  /** In the middle of them, and where that was: by a fire it is another picture than out at sea. */
  const page = () => {
    const mid = (all: Float32Array) => (works ? Math.round(all.slice(0, works).sort()[Math.min(works, LATELY) >> 1]! * 10) / 10 : undefined);
    return { page: mid(worked), page_hands: mid(handed), at_x: Math.round(body.x), at_z: Math.round(body.z), at_hour: Math.round(hourAt(roomNow() + shift) * 100) / 100, friends: others.size };
  };
  /** And how often the sound came too late for the ear, where the browser tells (Chrome does): in how many seconds of it, how many gaps, how long together. */
  const stutters = () => {
    const c = cueContext() as (AudioContext & { playbackStats?: { underrunEvents: number; underrunDuration: number; totalDuration: number } }) | null, s = c?.playbackStats;
    return c ? { sound_buffer: Math.round(c.baseLatency * 1000), sound_s: s && Math.round(s.totalDuration), sound_gaps: s?.underrunEvents, sound_lost: s && Math.round(s.underrunDuration * 1000) } : {};
  };
  const measure = (gap: number) => {
    if (gap > 1000) return;
    played += gap;
    const then = TELLS[told];
    if (then === undefined || played <= then - 30_000) return;
    gaps.push(gap);
    if (played < then) return;
    told++;
    const sorted = gaps.sort((a, b) => a - b), at = (q: number) => Math.round(sorted[Math.floor(q * (sorted.length - 1))]! * 10) / 10, world = view?.renderer.domElement;
    posthog.capture('gloam_ran', { quality, chosen: picked || !!saved, touch: coarse, card, width: world?.width, height: world?.height, share: Math.round(share.share * 100) / 100, minutes: then / 60_000, ms: at(0.5), ms_95: at(0.95), ...page(), hitches: gaps.filter((g) => g > 100).length, ...stutters(), sound_level: loud, plays: device });
    gaps = [];
  };
  /** Somebody asked what each setting costs here: that is found out as long as the menu is open. */
  let measuring: Measure | null = null;
  /** The last picture was drawn many times for it: how long it took says nothing of how it runs here. */
  let often = false;
  const stopMeasuring = () => { measuring?.dispose(); measuring = null; menu.measures(null); };
  const startMeasuring = () => { measuring?.dispose(); measuring = view && ready ? view.measure() : null; menu.measures(measuring && 0); };
  // And what each part of a picture costs there: timed once for each picture built, a part at a time, while its player stands about and looks nowhere else.
  let gauge: Gauge | null = null, gauged = false, stood = 0, weighing = false, turns = 0, faced = 0;
  const weigh = (now: number, still: boolean) => {
    if (gauged) return;
    if (played < TELLS[0]!) return;
    if (!still || faced !== yaw + 10 * pitch) { faced = yaw + 10 * pitch; stood = now; }
    weighing = now - stood > 3000;
    if (!weighing || ++turns % 4) return;
    const costs = (gauge ??= view!.gauge()).next(), world = view!.renderer.domElement;
    if (!costs) return;
    gauged = true; weighing = false; gauge = null;
    posthog.capture('gloam_costs', { quality, touch: coarse, card, width: world.width, height: world.height, ...page(), calls: view!.calls(), triangles: view!.triangles(), ...costs });
  };
  const fit = () => { const w = root.clientWidth, h = root.clientHeight; if (!w || !h) return; glass.w = w; glass.h = h; view?.size(w, h, share.share); };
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
    gaps = []; told = played = works = 0; card = cardOf(gl);
    gauge = null; gauged = weighing = false;
    // Asked before anything is drawn, so the first view costs little.
    if (soft && quality !== 'bare' && !saved && !picked) { quality = 'bare'; build(); return; }
    pace = soft ? pacer(gl) : null;
    share = createPace(made.begins(root.clientWidth, root.clientHeight));
    fit();
    // A card that is reset, or out of memory, takes the picture away: made anew, and at the second time one step lighter.
    canvas.addEventListener('webglcontextlost', () => {
      if (view !== made) return;
      posthog.capture('gloam_picture_lost', { quality, card, seconds: Math.round(played / 1000), times: lost + 1 });
      if (++lost >= 2 && quality !== 'bare') quality = quality === 'high' ? 'medium' : 'low';
      tear();
      if (lost < 6) again = setTimeout(build, 400 * lost);
    });
    root.classList.add('loading');
    void made.warm().then(() => { if (view === made) { ready = true; root.classList.remove('loading'); } });
  };
  // (What was measured so far is for another size.)
  const resize = new ResizeObserver(() => { fit(); if (measuring) startMeasuring(); });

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
  // Who I am: one of the people there are, by my key until I choose. To see them I am looked at from before for a moment.
  let person = local.read('gloamPerson'), shown = -Infinity, shows = 0;
  const persons = new Map<string, number>();
  const tellPerson = () => { if (person !== null) links.broadcast(personText(person)); };
  const stopLinks = links.onChange(() => { tellPerson(); if (turned.at) links.broadcast(turnText(turned)); axe.tells(); if (blazes.size) links.broadcast(blazeText([...blazes.values()])); });
  // In the corner only what a thumb needs while it plays, and the way into the menu (client/gloammenu.ts), which has the rest.
  button('🏮', 'Lamp', top, () => setLamp(!lamp)).className = 'touchy';
  button('👋', 'Wave, dance', top, () => acts.classList.toggle('open')).className = 'touchy';
  const setLamp = (on: boolean) => { lamp = on; lampTouched = true; };
  hint.textContent = coarse ? '' : 'WASD · Shift · Space · C · 🪓 click · E · F · G · 1–5';
  root.classList.add('loading');
  void growIsle(land, wood).then((made) => { if (gone) return; isle = made; for (const [x, z, r] of made.harbour.stands) post(JETTY.x + x, JETTY.z - z, r, true); const c = Math.cos(RUIN.turn), n = Math.sin(RUIN.turn); for (const [x, z, r, low] of made.places.stands) post(RUIN.x + x * c - z * n, RUIN.z + x * n + z * c, r, low); build(); });
  resize.observe(root);

  // What I do where I stand, until it is over or I walk off. Sat down I can wave too, and sit on.
  const acts = el('div', 'gloam-acts', top);
  let does: Does | null = null, did = 0, sits = false, sneaks = false;
  const doing = (): { does?: Does; rests?: boolean; sneaks?: boolean } => ({ ...(does ? { does } : {}), ...(sits ? { rests: true } : {}), ...(sneaks || performance.now() - stoops < 800 ? { sneaks: true } : {}) });
  let sneakButton: HTMLButtonElement | null = null;
  const sneak = (on: boolean) => { sneaks = on && seated < 0 && !body.swims && !bonds.rides; if (sneaks) { sits = false; does = null; } sneakButton?.classList.toggle('on', sneaks); };
  const perform = (what: Does | 'sit') => {
    if (seated === 0 || body.swims || ((seated > 0 || bonds.rides) && what === 'sit') || (bonds.rides && what === 'dance')) return;
    sneak(false);
    if (what === 'sit') { sits = !sits; does = null; return; }
    if (what === 'dance') sits = false;
    if (does === what) { if (DOES_S[what] === Infinity) does = null; return; }
    does = what; did = performance.now();
  };
  const ACTS = [...DOES, 'sit'] as const;
  ACTS.forEach((what, i) => button(['👋', '🙌', '💃', '🪑'][i]!, ['Wave', 'Cheer', 'Dance', 'Sit'][i]!, acts, () => { acts.classList.remove('open'); perform(what); }));

  const another = () => {
    person = ((person ?? ownOf(me)) + 1) % PEOPLE.length;
    local.set('gloamPerson', String(person));
    shown = performance.now();
    tellPerson();
  };

  // How loud it is: as whoever plays left the slider.
  const sound = createSound();
  let loud = local.read('gloamSound');
  sound.volume(gainOf(loud));
  /** What is played with: the menu lists its keys, and a finger gets its buttons. */
  let device: Device = coarse ? 'touch' : 'keys';
  /** How finely it is drawn, as the menu names it: what a machine without a graphics card gets by itself is Low to it. */
  const grade = (): Graphics => (quality === 'bare' ? 'low' : quality);
  const plays = (d: Device) => { if (d === device) return; device = d; if (d === 'touch') root.classList.add('touch'); menu.plays(d); };
  root.classList.toggle('touch', coarse);
  const menu = createMenu({
    root, host, corner: top, plays: device, sound: loud, graphics: grade(),
    setSound: (v) => { loud = v; local.set('gloamSound', String(v)); sound.volume(gainOf(v)); },
    setGraphics: (to) => { quality = to; picked = true; lost = 0; local.set('gloamGraphics', to); build(); },
    measure: () => { if (measuring) stopMeasuring(); else startMeasuring(); },
    another, later: heardFirst(nextStop), sky: heardFirst(nextSky), leave: () => opts.game.leave(),
    opened: () => { letGo(); acts.classList.remove('open'); fingers.clear(); push = { x: 0, y: 0 }; stick.classList.remove('on'); },
  });

  // Keys, only while the game has them; the mouse looks around while a button is held, or freely once it is caught.
  const held = new Set<string>();
  let jump = false, hews = false;
  const KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'ShiftLeft', 'ShiftRight', 'KeyF', 'KeyG', 'KeyE', 'KeyC', 'KeyX', ...ACTS.map((_, i) => `Digit${i + 1}`), 'Digit5']);
  const onKey = (e: KeyboardEvent) => {
    if (e.type === 'keyup') { held.delete(e.code); return; }
    if (menu.open) { menu.key(e); return; }
    if (isTyping(e.target) || e.ctrlKey || e.metaKey || e.altKey || !KEYS.has(e.code)) return;
    if (e.target instanceof HTMLButtonElement && e.code === 'Space') return;
    e.preventDefault();
    plays('keys');
    if (e.code === 'KeyF' && !e.repeat) setLamp(!lamp);
    if (e.code === 'KeyE' && !e.repeat) use();
    if (e.code === 'KeyG' && !e.repeat) kindle();
    if (e.code === 'KeyC' && !e.repeat) sneak(!sneaks);
    if (e.code === 'Digit5' && !e.repeat) another();
    else if (e.code.startsWith('Digit') && !e.repeat) perform(ACTS[Number(e.code.slice(5)) - 1]!);
    if (seated >= 0 && !e.repeat) { if (e.code === 'KeyW' || e.code === 'ArrowUp') trim(1); if (e.code === 'KeyS' || e.code === 'ArrowDown') trim(-1); }
    if (e.code === 'Space') jump = true;
    held.add(e.code);
    hint.classList.add('gone');
  };
  const letGo = () => { held.clear(); jump = hews = false; };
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
    if ((e.target as HTMLElement).closest('button, .gloam-menu')) return;
    plays(e.pointerType === 'mouse' ? 'keys' : 'touch');
    host.focus({ preventScroll: true });
    acts.classList.remove('open');
    if (e.pointerType === 'mouse') {
      // Caught, it swings the axe.
      if (caught()) { if (e.button === 0) hews = true; return; }
      void (root.requestPointerLock?.() as unknown as Promise<void> | undefined)?.catch?.(() => undefined);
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
      knob(push.x * 34, push.y * 34);
    } else look(e.clientX - f.x, e.clientY - f.y, 0.0062);
    f.x = e.clientX; f.y = e.clientY;
  };
  const onUp = (e: PointerEvent) => {
    if (e.pointerType === 'mouse') hews = false;
    if (fingers.get(e.pointerId)?.walks) { push = { x: 0, y: 0 }; stick.classList.remove('on'); knob(0, 0); }
    fingers.delete(e.pointerId);
  };
  const onWheel = (e: WheelEvent) => { if (menu.open) return; e.preventDefault(); back = Math.min(9, Math.max(2.2, back * (1 + Math.sign(e.deltaY) * 0.1))); };
  root.addEventListener('pointerdown', onDown);
  root.addEventListener('pointermove', onMove);
  root.addEventListener('pointerup', onUp);
  root.addEventListener('pointercancel', onUp);
  root.addEventListener('wheel', onWheel, { passive: false });
  const axeButton = button('🪓', 'Axe', thumbs, () => undefined);
  axeButton.addEventListener('pointerdown', () => { hews = true; });
  for (const what of ['pointerup', 'pointercancel', 'pointerleave'] as const) axeButton.addEventListener(what, () => { hews = false; });
  sneakButton = button('🐾', 'Sneak', thumbs, () => sneak(!sneaks));
  button('⤴', 'Jump', thumbs, () => undefined).addEventListener('pointerdown', () => { jump = true; });

  const others = new Map<string, Other>();

  // The boat is everybody's: whoever took its helm last keeps it, and moves it in their own app.
  let ship: Ship = atBerth(), taken = 0, keeper = '', seated = -1, orphaned = 0, nearIt = 0;
  const seatOf = (o: Other) => o.frames[o.frames.length - 1]?.f.seat ?? -1;
  const seatFree = (n: number) => ![...others.values()].some((o) => seatOf(o) === n);
  const byBoat = () => { const [x, z] = toShip(ship, body.x, body.z); return Math.abs(x) < 3.8 && Math.abs(z) < 5.5; };
  /** A few pictures of what goes now, for a moment. */
  let hinted: ReturnType<typeof setTimeout> | undefined;
  const hints = (text: string) => { clearTimeout(hinted); hint.textContent = text; hint.classList.remove('gone'); hinted = setTimeout(() => hint.classList.add('gone'), 7000); };
  const sit = (n: number) => {
    seated = n;
    if (n === 0) { keeper = me; taken = Math.max(taken + 1, Math.round(roomNow())); }
    if (!coarse) hints('W S ⛵ · A D · E');
  };
  const board = () => {
    if (seated < 0) {
      if (!isle || !byBoat()) return;
      for (let n = 0; n < SEATS; n++) if (seatFree(n)) { sit(n); return; }
      return;
    }
    if (seated === 0) ship.gear = 0;
    getOff();
  };
  const getOff = () => {
    seated = -1;
    // Off it onto the best ground beside it, the jetty above all, or into the water.
    let best: [number, number] = fromShip(ship, 2.1, 0), high = -Infinity;
    for (const side of [1.75, -1.75, 2.6, -2.6]) for (const z of [0, -1.5, 1.5, -3, 3]) {
      const [x, y] = fromShip(ship, side, z), h = floorAt(land, x, y);
      if (h > high && !postsBy(x, y).some((p) => Math.hypot(p.x - x, p.z - y) < p.r + 0.35)) { high = h; best = [x, y]; }
    }
    Object.assign(body, bodyAt(land, best[0], best[1], body.yaw));
    if (body.y < -FLOATS) { body.y = -FLOATS; body.swims = true; }
  };
  /** One step more or less: back, still, oars, half the sail, all of it. Whoever is aboard may take a helm nobody holds. */
  const trim = (by: number) => {
    if (seated > 0 && seatFree(0)) sit(0);
    if (seated === 0) ship.gear = Math.min(3, Math.max(-1, ship.gear + by));
  };
  // My hart, and what I do with it (client/gloambond.ts).
  const bonds = createBonds({ me, land, trees: wood.lanterns, postsBy, sound, say: (text) => { links.broadcast(text); }, from: (x, z) => from(x, z), own: local.read('gloamHart'), keeps: (who) => local.set('gloamHart', String(who)) });
  /** What E, or the button for it, does where I am: off the boat or onto it, out of the water too, or what there is to do with harts. */
  const does2 = (): 'board' | Use | null => (!isle ? null : seated >= 0 || (!bonds.rides && byBoat()) ? 'board' : body.swims ? null : bonds.can(body, yaw));
  const use = () => {
    const what = does2();
    if (what === 'board') { board(); return; }
    if (!what) return;
    const low = sits || sneaks || !!view?.rests(me);
    if (what === 'ride') { sneak(false); sits = false; does = null; if (!coarse) hints('🦌 Shift · Space · E'); }
    if (what === 'pick' && !bonds.pods) hints(coarse ? '🍐 + 🐾 → 🦌' : '🍐 + C → 🦌');
    bonds.use(what, body, performance.now(), low);
  };
  const USES: Record<'board' | Use, readonly [picture: string, label: string]> = { board: ['⛵', 'Boat'], pick: ['🍐', 'Pick'], ride: ['🦌', 'Ride'], off: ['🦌', 'Get off'], call: ['🦌', 'Call'] };
  const boardButton = button('⛵', 'Boat', root, use);
  boardButton.className = 'gloam-board';
  // Wood for a fire: onto one that burns near by, or for a new one before my feet.
  const offAt = (x: number, z: number) => from(x, z);
  const byFire = (): Blaze | { x: number; z: number } | null => {
    if (!fuel || seated >= 0 || body.swims || bonds.rides || !body.ground || housed(body.x, body.y + 1, body.z)) return null;
    for (const b of blazes.values()) if (Math.hypot(b.x - body.x, b.z - body.z) < FEEDS && beside(land, b, body.y)) return hungry(b, roomNow()) ? b : null;
    const stops = [...postsBy(body.x, body.z)];
    for (const aside of [0, 0.5, -0.5, 1, -1]) { const at = body.yaw + aside, x = Math.round((body.x - Math.sin(at) * LAYS) * 10) / 10, z = Math.round((body.z - Math.cos(at) * LAYS) * 10) / 10; if (beside(land, { x, z }, body.y) && layable(land, x, z, stops, blazes.values())) return { x, z }; }
    return null;
  };
  const kindle = () => {
    const at = byFire(), now = Math.round(roomNow());
    if (!at || performance.now() - stoops < 900) return;
    const b = 'lit' in at ? fedAt(at, now) : { x: at.x, z: at.z, laid: now, lit: now, fed: now };
    learnt(blazes, b); links.broadcast(blazeText([b])); sound.kindles({ ...from(b.x, b.z), fed: 'lit' in at });
    fuel--; stoops = performance.now(); sits = false; does = null;
    toFire = Math.atan2(body.x - b.x, body.z - b.z);
  };
  const fireButton = button('🔥', 'Campfire', root, kindle), fuels = el('i', '', fireButton);
  fireButton.className = 'gloam-fire';
  let flicked = false;
  const stopListening = links.listen((from, data) => {
    const who = parsePersonText(data);
    if (who !== null) { persons.set(from, who); return; }
    const turn = parseTurn(data);
    if (turn) { turnTo(turn); return; }
    const word = parseWord(data);
    if (word) { const k = keeps[word.band]; if (k && (!word.ones.length || word.ones.length === (HERD_SIZES[word.band] ?? 1))) heeds(k, from, word); return; }
    const told = parseBlaze(data, roomNow());
    if (told) { for (const b of told) { const was = blazes.get(spotOf(b)); if (roomNow() - b.fed < 3000 && !(was && was.fed >= b.fed)) { const at = offAt(b.x, b.z); if (at.metres < 45) sound.kindles({ ...at, fed: !!was }); } learnt(blazes, b); } return; }
    if (bonds.hears(from, data)) return;
    const hewn = axe.hears(data, others.get(from)?.swings.at(-1)?.kind);
    if (hewn) { const o = others.get(from); if (o && hewn.swing !== undefined) { o.swings.push({ at: hewn.swing, kind: hewn.kind ?? 0 }); if (o.swings.length > 4) o.swings.shift(); } return; }
    const f = parseFrame(data);
    if (!f) return;
    const now = performance.now(), o = others.get(from) ?? { frames: [], heard: now, ahead: Infinity, x: f.x, z: f.z, swings: [] };
    others.set(from, o);
    if (o.frames.length && f.t <= o.frames[o.frames.length - 1]!.f.t) return;
    // How far their clock is behind mine at the best: a frame that took longer was only late.
    o.ahead = Math.min(o.ahead + 0.05, now - f.t);
    o.frames.push({ at: f.t, f });
    if (o.frames.length > 12) o.frames.shift();
    o.heard = now;
    if (f.ship) {
      const k = others.get(keeper), steers = keeper === me ? seated === 0 && now - last < 1000 : k !== undefined && seatOf(k) === 0;
      if (holds({ key: from, at: f.ship.at, steers: f.seat === 0 }, { key: keeper, at: taken, steers })) { keeper = from; taken = f.ship.at; if (seated === 0) seated = -2; }
      // They took over while I steer: mine is the newer one again, so that they hear it.
      else if (keeper === me && f.ship.at > taken) taken = f.ship.at + 1;
    }
  });

  const tags = new Map<string, { text: HTMLElement; to: Glide; gone: () => void }>();
  const spin = (a: number) => a - Math.round(a / (Math.PI * 2)) * Math.PI * 2;
  const walkerOf = (key: string, o: Other, now: number): Walker | null => {
    const at = now - o.ahead - BEHIND_MS;
    let i = o.frames.length - 1;
    while (i > 0 && o.frames[i]!.at > at) i--;
    const a = o.frames[i], b = o.frames[i + 1] ?? a;
    if (!a || !b) return null;
    const t = b === a ? 0 : Math.min(1, Math.max(0, (at - a.at) / (b.at - a.at)));
    const x = mix(a.f.x, b.f.x, t), z = mix(a.f.z, b.f.z, t);
    const d = spin(b.f.yaw - a.f.yaw);
    o.x = x; o.z = z;
    if (key === keeper && a.f.ship && b.f.ship) {
      const p = a.f.ship, q = b.f.ship;
      ship = { ...ship, x: mix(p.x, q.x, t), z: mix(p.z, q.z, t), yaw: p.yaw + spin(q.yaw - p.yaw) * t, v: mix(p.v, q.v, t), rudder: mix(p.rudder, q.rudder, t), gear: q.gear };
    }
    const hewing = o.swings.findLast((s) => s.at <= at && at - s.at < beatOf(s.kind).over * 1000);
    if (hewing && hewing.off === undefined) hewing.off = axe.meets({ x, y: mix(a.f.y, b.f.y, t), z, yaw: b.f.yaw, vx: 0, vy: 0, vz: 0, ground: true, swims: false });
    const rides = bonds.shows(key, at);
    return { key, ...(rides ? { rides } : {}), ...(b.f.pods ? { pods: b.f.pods } : {}), ...(persons.has(key) ? { look: persons.get(key)! } : {}), ...(hewing ? { swing: { since: (at - hewing.at) / 1000, kind: hewing.kind, off: hewing.off ?? null } } : {}), ...(b.f.seat === undefined ? {} : { seat: b.f.seat }), x, y: mix(a.f.y, b.f.y, t), z, yaw: a.f.yaw + d * t, speed: mix(a.f.speed, b.f.speed, t), lamp: b.f.lamp, air: b.f.air, swims: b.f.swims, ...(b.f.looks ? { looks: b.f.looks } : {}), ...(b.f.does ? { does: b.f.does } : {}), ...(b.f.rests ? { rests: true } : {}), ...(b.f.sneaks ? { sneaks: true } : {}), colour: threeColourOf(key) };
  };

  let flash = 0, nextFlash = 0, lastSent = 0, lastTurn = 0;
  const eyeAt = { x: body.x, y: body.y, z: body.z };
  /** How far the eye is down after a landing, and how fast it goes. */
  let dips = 0, dipping = 0;
  /** How far down it is because I duck, and from 0 to 1 how much I sit up on a hart. */
  let ducks = 0, astride = 0;
  /** How much the eye shakes, from a tree that came down near by or a blow of my own. */
  let shakes = 0;
  /** How high the sea stands at a spot just now, as the view draws it. */
  const sea = (x: number, z: number) => swellAt(x, z, (performance.now() / 1000) % 3600, weather.wind, groundAt(land, x, z));
  /** Which way I sit or stand, and where my eyes go: on, while I am looked at, or else with the picture. */
  const faces = () => body.yaw + (seated > 0 ? SEAT_TURNS[seated] ?? 0 : 0);
  const gaze = () => shows > 0.05 ? { yaw: faces(), pitch: 0 } : { yaw, pitch };
  const aim = (dt: number) => {
    // Round to the front while I choose who I am, and behind me again once I walk.
    const since = performance.now() - shown;
    shows += ((since < 4000 && Math.hypot(body.vx, body.vz) < 0.3 ? 1 : 0) - shows) * (1 - Math.exp(-5 * dt));
    if (shows < 0.002) shows = 0;
    const turns = smooth(0, 1, shows), at = yaw + spin(faces() + 2.85 - yaw) * turns, up = mix(pitch, 0, turns);
    const cy = Math.cos(at), sy = Math.sin(at), cp = Math.cos(up), sp = Math.sin(up);
    ducks += ((sneaks ? 0.34 : 0) - ducks) * (1 - Math.exp(-7 * dt));
    astride += ((bonds.rides ? 1 : 0) - astride) * (1 - Math.exp(-4.5 * dt));
    const fx = -sy * cp, fy = sp, fz = -cy * cp, head = 1.55 + dips - ducks + 0.95 * astride;
    // Over the right shoulder, nearer where the land or a trunk would come between: up to the head itself, back to a wall.
    const beside = (d: number) => (1 - turns) * 0.45 * Math.min(1, d / 1.3);
    // The boat is seen from farther off, and so is a hart.
    const wants = mix(seated >= 0 ? back + 4.5 : back + 1.5 * astride, mix(2.1, 3.4, astride), turns);
    let room = wants, slim = wants;
    for (let d = 0.12; d <= wants; d += 0.16) {
      const x = eyeAt.x + cy * beside(d) - fx * d, z = eyeAt.z - sy * beside(d) - fz * d, y = eyeAt.y + head - fy * d;
      if (y < floorAt(land, x, z) + 0.3 || walled(x, y, z, 0.16)) { room = Math.max(0.05, d - 0.3); break; }
      if (slim === wants && y < eyeAt.y + 3 + astride && postsBy(x, z).some((p) => !p.over && Math.hypot(p.x - x, p.z - z) < p.r + 0.28)) slim = Math.max(0.05, d - 0.3);
    }
    // Past a trunk it glides, as that is soon gone by; land and walls it keeps out of at once.
    slim = Math.min(slim, room);
    backNow = Math.min(room, mix(backNow, slim, 1 - Math.exp(-(slim < backNow ? 13 : 5) * dt)));
    const c = view!.camera;
    c.position.set(eyeAt.x + cy * beside(backNow) - fx * backNow, eyeAt.y + head - fy * backNow, eyeAt.z - sy * beside(backNow) - fz * backNow);
    c.position.y = Math.max(c.position.y, 0.45 + Math.max(0, sea(c.position.x, c.position.z)), floorAt(land, c.position.x, c.position.z) + 0.28);
    shakes *= Math.exp(-5 * dt);
    const s = performance.now() / 1000, by = shakes * 0.016;
    c.rotation.set(up + by * Math.sin(s * 47), at + 0.7 * by * Math.sin(s * 39 + 1), by * Math.sin(s * 31 + 2), 'YXZ');
  };

  // The harts are where the clock has them, but for what drove them off; the hares sit in the grass until someone comes.
  const drove: { shy: Shy; x: number; z: number; led: boolean; /** Seconds until it is heard to breathe again, while it sniffs at someone. */ breath: number }[] = [], harts: Hart[] = [], hares: Hare[] = [];
  const burrows = wood.blooms.filter((_, i) => i % 41 === 0).map((b, i): { at: Grazer; shy: Shy } => { const at: Grazer = { x: b.x + 1, z: b.z + 1, yaw: b.turn, speed: 0, way: 0, graze: 1, size: 0.85 + 0.3 * b.size / 1.25, crown: false }; return { at, shy: calm(at, hash(i, 3, 151), true) }; });
  const free = (x: number, z: number) => groundAt(land, x, z) > 0.7 && steepAt(land, x, z) < 0.95 && hallOff(x, z) > 7.5 && !postsBy(x, z).some((p) => Math.hypot(p.x - x, p.z - z) < p.r + 0.5);
  const flocks = createFlocks(land, free), mere = createMere();
  /** Where harts run just now, and where they did in the last picture: who sees that runs too. */
  let starts: { x: number; z: number }[] = [], frights: { x: number; z: number }[] = [];
  /** How far off a spot is, and on which side of where I look. */
  const from = (x: number, z: number) => { const metres = Math.hypot(x - body.x, z - body.z); return { metres, pan: metres < 0.5 ? 0 : ((x - body.x) * Math.cos(yaw) - (z - body.z) * Math.sin(yaw)) / metres }; };
  /** Every herd, and then every hare by itself: while it is astir the friend nearest to it keeps it and tells the others. */
  const keeps: Keep[] = [...HERD_SIZES, ...burrows].map(unkept);
  const minded = (band: number, ones: readonly { g: Grazer; s: Shy }[], comers: readonly Comer[], dt: number) =>
    minds(keeps[band]!, ones, { me, at: body, friends: others, comers, free, runs: frights }, Math.round(roomNow()), dt, (w) => { if (others.size) links.broadcast(wordText({ band, ...w })); });
  const roam = (at: number, walkers: readonly Walker[], dt: number) => {
    const comers: readonly Comer[] = walkers;
    harts.length = 0; hares.length = 0;
    const all = herdsAt(at);
    all.forEach((g, i) => {
      // Round the rocks and trunks in their way, which the clock knows nothing of.
      let bx = g.x, bz = g.z;
      for (const p of postsBy(g.x, g.z)) {
        const dx = bx - p.x, dz = bz - p.z, d = Math.max(1e-3, Math.hypot(dx, dz)), r = p.r + 0.6;
        if (d < 2 * r) { bx = p.x + (dx / d) * (r + d / 2); bz = p.z + (dz / d) * (r + d / 2); }
      }
      const own = drove[i] ??= { shy: calm(g, hash(i, 1, 151)), x: bx - g.x, z: bz - g.z, led: false, breath: 0.4 }, f = 1 - Math.exp(-2.5 * dt);
      own.x += (bx - g.x - own.x) * f; own.z += (bz - g.z - own.z) * f;
      g.x += own.x; g.z += own.z;
    });
    let first = 0;
    HERD_SIZES.forEach((count, band) => {
      const ones = all.slice(first, first + count).map((g, i) => ({ g, s: drove[first + i]!.shy })), was = ones.map(({ s }) => s.since);
      // Those nobody is near are only where the clock has them.
      const near = ones.some(({ g, s }) => Math.hypot(g.x + s.x - body.x, g.z + s.z - body.z) < 210), led = near && !minded(band, ones, comers, dt);
      if (!near) keeps[band]!.key = '';
      ones.forEach(({ g, s }, i) => {
        const own = drove[first + i]!;
        own.led = led;
        if (!near) { own.shy = s = calm(g, s.own); }
        const x = g.x + s.x, z = g.z + s.z;
        // One that is somebody's stands here only in the clock's mind.
        if (bonds.whose(first + i)) { s.flees = 0; harts.push({ x, z, y: groundAt(land, x, z), yaw: s.yaw, speed: 0, way: s.way, graze: 0, size: g.size, crown: g.crown }); return; }
        // The first that starts warns the others.
        if (s.flees > 0 && was[i]! > 6 && ![...frights, ...starts].some((o) => Math.hypot(o.x - x, o.z - z) < 30)) sound.snort({ ...from(x, z), kind: s.own });
        if (s.flees > 0.3) starts.push({ x, z });
        const does = minding(g, s);
        if (does.sniffs && (own.breath -= dt) < 0) { const long = Math.random() < 0.28; own.breath = (long ? 2.2 : 1.1) + 1.7 * Math.random(); sound.sniff({ ...from(x, z), kind: s.own, long }); }
        harts.push({ x, z, y: groundAt(land, x, z), yaw: s.yaw, speed: s.speed, way: s.way, ...does, size: g.size, crown: g.crown });
      });
      first += count;
    });
    [frights, starts] = [starts, frights]; starts.length = 0;
    // Two that come to stand in each other step apart.
    for (let a = 0; a < harts.length; a++) for (let b = a + 1; b < harts.length; b++) {
      const dx = harts[a]!.x - harts[b]!.x, dz = harts[a]!.z - harts[b]!.z, d = Math.hypot(dx, dz);
      // At a run they keep farther apart, and sooner.
      const p = drove[a]!.shy, q = drove[b]!.shy, runs = Math.min(1, (p.speed + q.speed) / 8), apart = 1.5 + 0.8 * runs;
      if (d > apart || d < 1e-3 || drove[a]!.led || drove[b]!.led || bonds.whose(a) || bonds.whose(b)) continue;
      const by = ((apart - d) * (1 + 1.5 * runs) * dt) / d;
      p.x += dx * by; p.z += dz * by; q.x -= dx * by; q.z -= dz * by;
    }
    bonds.sets(harts, all, drove.map((d) => d.shy), walkers, body, sneaks || sits, last, dt);
    for (const [i, b] of burrows.entries()) {
      if (hares.length >= MOST_HARES) break;
      if (Math.hypot(b.at.x + b.shy.x - body.x, b.at.z + b.shy.z - body.z) > 58) continue;
      const calmed = b.shy.since;
      minded(HERD_SIZES.length + i, [{ g: b.at, s: b.shy }], comers, dt);
      const x = b.at.x + b.shy.x, z = b.at.z + b.shy.z;
      if (b.shy.flees > 0 && calmed > 3) sound.thump(from(x, z));
      hares.push({ x, z, y: groundAt(land, x, z), yaw: b.shy.yaw, speed: b.shy.speed, way: b.shy.way, size: b.at.size });
    }
  };

  const heardAt = { x: body.x, z: body.z };
  const heard: Heard = { plain: 0, crest: 0, dt: 0, hour: 0, weather, x: 0, y: 0, z: 0, speed: 0, ground: true, swims: false, slides: 0, floor: 'grass', home: 0, wood: 0, deep: 0, high: 0, lights: 0, shore: 0, fire: 0, firePan: 0, hart: 200, hartPan: 0, hartRuns: 0, jetty: 200, jettyPan: 0, aboard: 0, goes: 0, sail: 0, full: 0, oars: 0 };
  /** How far the sea is, looked for outward in eight directions, now and then. */
  let shore = 60, looked = 0;
  const old = (x: number, z: number) => { const y = groundAt(land, x, z); return deepAt(x, z) * smooth(2.5, 4, y) * smooth(36, 32, y); };
  /** What is underfoot at a spot in the open, its ground `y` metres up. */
  const floorOf = (x: number, z: number, y: number): Heard['floor'] => y < 0.05 ? 'water' : y < (Math.hypot(x - TARN.x, z - TARN.z) < TARN.r + 8 ? 0.6 : 2) ? 'sand' : snowyAt(x, z, y) ? 'snow' : old(x, z) > 0.5 ? 'needles' : 'grass';
  /** On the beacon or its stairs, or on what is left of the ruin's floor. */
  const stonesAt = (x: number, y: number, z: number) => (beaconAt(x, z) !== null && y > BEACON.ground + 0.2) || Math.hypot(x - RUIN.x, z - RUIN.z) < 5;
  const listen = (dt: number, hour: number, lit: number, time: number) => {
    if (performance.now() - looked > 400) {
      looked = performance.now();
      shore = 160;
      for (let a = 0; a < 8; a++) for (let d = 0; d < shore; d += 5) if (groundAt(land, body.x + Math.cos(a * 0.785) * d, body.z + Math.sin(a * 0.785) * d) < 0) { shore = d; break; }
    }
    // The nearer of the two fires; from the other side of the hall's wall only the open one is heard.
    const home = housed(body.x, body.y + 1, body.z), hearth = home || Math.hypot(HALL.x - body.x, HALL.z - body.z) < 6 ? HALL : CAMP;
    // (One that somebody lit, if that is nearer: the lower it burns, the nearer one has to be to hear it.)
    let dx = hearth.x - body.x, dz = hearth.z - body.z, far = Math.hypot(dx, dz);
    if (!home) for (const b of blazes.values()) { const off = Math.hypot(b.x - body.x, b.z - body.z) + 24 * (1 - burns(b, roomNow())); if (off < far) { far = off; dx = b.x - body.x; dz = b.z - body.z; } }
    const y = groundAt(land, body.x, body.z);
    heard.dt = dt; heard.hour = hour; heard.weather = weather;
    heard.x = body.x; heard.y = body.y; heard.z = body.z;
    heard.speed = Math.hypot(body.vx, body.vz); heard.ground = body.ground; heard.swims = body.swims;
    // By how far they really came: a rock holds them, whatever their speed says.
    heard.slides = seated < 0 && body.ground && !body.swims ? slipAt(land, body.x, body.z) * smooth(0.6, 2.6, Math.hypot(body.x - heardAt.x, body.z - heardAt.z) / Math.max(dt, 1e-3)) : 0;
    heardAt.x = body.x; heardAt.z = body.z;
    // Through the doorway it changes over two steps.
    heard.home = home ? smooth(-HALL.half - 0.2, -HALL.half + 1.4, body.x - HALL.x) : 0;
    const planks = jettyAt(body.x, body.z) !== null || seated >= 0;
    heard.floor = home || planks ? 'boards' : stonesAt(body.x, body.y, body.z) ? 'stone' : y > 0.05 && steepAt(land, body.x, body.z) > 0.7 ? 'rock' : floorOf(body.x, body.z, y);
    // The same patches the wood grows in (core `growWood`).
    heard.plain = plainAt(body.x, body.z) * smooth(0.5, 2, y);
    heard.crest = heard.plain && isle ? gustAt(isle.noise, body.x, body.z, time % 3600, weather.wind) : 0;
    heard.deep = old(body.x, body.z);
    heard.high = smooth(SNOW - 12, TOR.bowl - 4, y);
    heard.lights = lit;
    heard.wood = smooth(0.42, 0.62, noise(body.x / 46 + 3, body.z / 46 + 8, 4147)) * smooth(2, 4, y);
    heard.shore = shore; heard.fire = far;
    heard.firePan = far < 0.5 ? 0 : (dx * Math.cos(yaw) - dz * Math.sin(yaw)) / far;
    const pan = (x: number, z: number) => { const far2 = Math.hypot(x - body.x, z - body.z); return far2 < 0.5 ? 0 : ((x - body.x) * Math.cos(yaw) - (z - body.z) * Math.sin(yaw)) / far2; };
    // The big fire on its tower, how high up one is in the wind there, the ruin, the rocks the sea breaks on.
    const toBeacon = Math.hypot(BEACON.x - body.x, BEACON.ground + BEACON.high - body.y, BEACON.z - body.z);
    const bank = Math.hypot(TARN.x - body.x, TARN.z - body.z) - (TARN.r - 10);
    heard.mere = smooth(45, 0, bank); heard.merePan = pan(TARN.x, TARN.z);
    heard.beacon = smooth(46, 5, toBeacon); heard.beaconPan = pan(BEACON.x, BEACON.z);
    heard.aloft = beaconAt(body.x, body.z) === null ? 0 : smooth(BEACON.ground + 1.5, BEACON.ground + BEACON.high, body.y);
    heard.ruin = smooth(26, 6, Math.hypot(RUIN.x - body.x, RUIN.z - body.z));
    let near = 1e9;
    for (const s of STACKS) { const d = Math.hypot(s.x - body.x, s.z - body.z) / s.size; if (d < near) { near = d; heard.stacksPan = pan(s.x, s.z); } }
    heard.stacks = smooth(60, 12, near);
    heard.hart = 200;
    harts.forEach((h, i) => {
      const far2 = Math.hypot(h.x - body.x, h.z - body.z);
      if (far2 < heard.hart) { heard.hart = far2; heard.hartPan = pan(h.x, h.z); heard.hartRuns = Math.min(1, h.speed / 7); }
      // (One that goes along with somebody is heard all the time, so it treads softly.)
      const n = Math.floor(h.way * 1.1);
      if (n !== hooves[i] && far2 < 45 && h.speed > 0.4) sound.foot({ floor: floorOf(h.x, h.z, groundAt(land, h.x, h.z)), hoof: true, metres: h.rider === me ? 1.6 : h.wears ? far2 + 4 : far2, pan: pan(h.x, h.z), hard: Math.min(1, 0.25 + h.speed / 9) });
      hooves[i] = n;
    });
    // The jetty and the boat: the nearer of the two.
    const jx = Math.min(JETTY.x, Math.max(JETTY.x - JETTY.long, body.x)), jetty = Math.max(0, Math.hypot(jx - body.x, JETTY.z - body.z) - JETTY.half), sails = Math.max(0, Math.hypot(ship.x - body.x, ship.z - body.z) - 1.5);
    heard.jetty = Math.min(jetty, sails); heard.jettyPan = jetty < sails ? pan(jx, JETTY.z) : pan(ship.x, ship.z);
    const on = seated >= 0 ? 1 : 0;
    heard.rides = bonds.rides ? 1 : 0; heard.gallops = bonds.rides ? smooth(5.5, 9, heard.speed) : 0;
    heard.aboard = on; heard.goes = on * Math.abs(ship.v); heard.sail = on * ship.set; heard.full = on * smooth(-0.86, -0.3, Math.cos(windOver(ship.yaw))); heard.oars = on && Math.abs(ship.gear) === 1 ? 1 : 0;
    sound.hear(heard);
  };
  const hooves: number[] = [];
  /** A foot came down: mine, or a friend's near by. */
  const treads = (f: Movement) => {
    if ('gear' in f) { const at = from(f.x, f.z); sound.gear(f.gear, at.metres, at.pan, f.key === me); return; }
    if (f.runs) { const at = from(f.x, f.z); sound.gear('run', at.metres, at.pan, f.key === me); }
    if (f.falls) { const at = from(f.x, f.z); if (at.metres < 60) sound.splash({ ...at, hard: f.hard }); return; }
    const pace = f.lands ? 'land' : f.sneaks ? 'sneak' : f.runs ? 'run' : 'walk';
    if (f.key === me) { sound.step(f.hard, f.wet ?? 0, pace); return; }
    const far = Math.hypot(f.x - body.x, f.z - body.z);
    if (far > 40) return;
    const floor = housed(f.x, f.y + 1, f.z) || jettyAt(f.x, f.z) !== null ? 'boards' : stonesAt(f.x, f.y, f.z) ? 'stone' : floorOf(f.x, f.z, groundAt(land, f.x, f.z));
    sound.foot({ floor, pace, wet: f.wet ?? 0, hoof: false, metres: far, pan: far < 0.5 ? 0 : ((f.x - body.x) * Math.cos(yaw) - (f.z - body.z) * Math.sin(yaw)) / far, hard: f.hard });
  };

  // Controllers of the layout browsers know; of several, the one that is used (core/gloampad.ts).
  const pad = createPad();
  const pads = () => { try { return [...(navigator.getGamepads?.() ?? [])].map((p) => (p && p.connected && p.mapping === 'standard' ? p : null)); } catch { return []; } };
  /** Where the thumb's stick and a controller's lean together. */
  let lean = { x: 0, y: 0 };
  let last = performance.now(), raf = 0, gone = false, roamed = last;
  /** For pictures and tests: an hour and a sky held still. */
  let pinned: { hour?: number; sky?: Sky } = {};
  const tick = () => {
    if (gone) return;
    raf = requestAnimationFrame(tick);
    const now = performance.now(), gap = now - last, dt = Math.min(0.1, gap / 1000);
    // After a pause nobody is given up before they had time to be heard again.
    if (now - last > 1500) for (const o of others.values()) o.heard = now;
    last = now;
    const on = (...codes: string[]) => (codes.some((c) => held.has(c)) ? 1 : 0);
    // A controller, while this page is the one before somebody's eyes. The menu has it while it is open, and its Start always.
    const g = pad.read(document.visibilityState === 'visible' && document.hasFocus() ? pads() : [], dt);
    if (g.used) { plays('pad'); if (!hint.classList.contains('gone')) hint.classList.add('gone'); }
    if (menu.pad(g)) lean = { x: 0, y: 0 };
    else {
      // Its left stick is the thumb's on the glass, its right one the mouse.
      lean = { x: push.x + g.walk.x, y: push.y + g.walk.y };
      yaw -= g.look.x * dt; pitch = Math.min(1.15, Math.max(-1.25, pitch - g.look.y * dt));
      back = Math.min(9, Math.max(2.2, back * Math.exp(1.3 * g.zoom * dt)));
      if (g.jump) jump = true;
      if (g.sneak) sneak(!sneaks);
      if (g.board) use();
      if (g.lamp) setLamp(!lamp);
      if (g.fire) kindle();
      if (g.act >= 0) perform(ACTS[g.act]!);
    }
    let sx = on('KeyD', 'ArrowRight') - on('KeyA', 'ArrowLeft') + lean.x, sy = on('KeyS', 'ArrowDown') - on('KeyW', 'ArrowUp') + lean.y;
    const l = Math.max(1, Math.hypot(sx, sy));
    sx /= l; sy /= l;
    const wish = { x: sx * Math.cos(yaw) + sy * Math.sin(yaw), z: sy * Math.cos(yaw) - sx * Math.sin(yaw), run: on('ShiftLeft', 'ShiftRight') === 1 || (!sneaks && Math.hypot(lean.x, lean.y) > 0.92), jump };
    if (wish.jump || sx || sy || body.swims || seated === 0) { sits = false; if (seated <= 0) does = null; }
    if (seated >= 0) sits = false;
    if (does && now - did > DOES_S[does] * 1000) does = null;
    jump = false;
    // Whoever swings an axe stands still for it, and up.
    const swing = seated < 0 && !body.swims && body.ground && !bonds.rides ? axe.go(body, yaw, hews || on('KeyX') === 1 || (g.axe && !menu.open), now, dt) : null;
    // Who runs, jumps, swims or swings is up again; ducked one goes slowly.
    if (sneaks && (wish.run || wish.jump || swing || seated >= 0 || body.swims || sits)) sneak(false);
    if (sneaks) { wish.x *= 0.62; wish.z *= 0.62; }
    if (bonds.rides) sits = false;
    if (swing) { sits = false; does = null; wish.x *= 0.12; wish.z *= 0.12; wish.run = false; }
    axe.settles();
    for (const [k, b] of blazes) if (spent(b, roomNow())) blazes.delete(k);
    // Whoever lays one or feeds it is down by it for a moment.
    if (now - stoops < 800) { wish.x = wish.z = 0; wish.jump = wish.run = false; body.yaw += Math.atan2(Math.sin(toFire - body.yaw), Math.cos(toFire - body.yaw)) * (1 - Math.exp(-9 * dt)); }
    // In short steps, whatever the pictures do, so nobody steps through a trunk.
    if (seated >= 0) dips = dipping = 0;
    for (let rest = seated < 0 ? dt : 0; rest > 1e-5; rest -= 1 / 60) {
      const h = Math.min(rest, 1 / 60), fell = body.ground || body.swims ? 0 : -body.vy;
      if (bonds.rides) bonds.steps(body, wish, h); else { const stops = postsBy(body.x, body.z); bonds.blocks(stops); walk(land, body, wish, stops, h); }
      wish.jump = false;
      if (body.ground && fell > 3) dipping -= Math.min(12, fell) * 0.45;
      dipping += (-150 * dips - 19 * dipping) * h; dips += dipping * h;
    }
    bonds.goes(body, seated >= 0 || body.swims, yaw, now, dt);
    // The others first, and with them the boat one of them keeps: whoever sits in it sits where it is now, not where it was.
    const friends: Walker[] = [];
    for (const [key, o] of others) {
      if (now - o.heard > HEARD_MS) { others.delete(key); bonds.forgets(key); continue; }
      const w = walkerOf(key, o, now);
      if (w) friends.push(w);
    }
    // On the boat the same keys steer it: left and right the rudder, up and down more sail or less.
    // Whoever lost the helm, or sat down where another did at the same moment, moves to a free seat, or gets off.
    if (seated === -2 || (seated > 0 && [...others].some(([k, o]) => k < me && seatOf(o) === seated))) { const n = [1, 2, 3].find(seatFree); if (n) seated = n; else getOff(); }
    // Whoever kept it is gone, or was not heard of for a while: the next in turn keeps it, if they know of it.
    if (keeper && keeper !== me && !others.has(keeper)) { orphaned ||= now; if (now - orphaned > 1000 + 1500 * [...others.keys()].filter((k) => k < me).length) { keeper = me; taken++; nearIt = now; } } else orphaned = 0;
    if (keeper === me) {
      if (seated !== 0) ship.gear = 0;
      // Left out at sea it is back at its berth a while after the last one near it is gone, or nobody would ever sail it again.
      const left = seated < 0 && [body, ...friends].every((b) => Math.hypot(b.x - ship.x, b.z - ship.z) > 45);
      if (!left) nearIt = now; else if (now - nearIt > 60_000 && Math.hypot(ship.x - JETTY.berth.x, ship.z - JETTY.berth.z) > 12) ship = atBerth();
      for (let rest = dt; rest > 1e-5; rest -= 1 / 60) sail(land, ship, seated === 0 ? sx : 0, weather.wind, Math.min(rest, 1 / 60));
    } else ship.set += (Math.min(1, Math.max(0, (ship.gear - 1) / 2)) - ship.set) * (1 - Math.exp(-0.9 * dt));
    if (seated >= 0) {
      if (Math.abs(lean.y) < 0.3) flicked = false; else if (!flicked && Math.abs(lean.y) > 0.7) { flicked = true; trim(lean.y < 0 ? 1 : -1); }
      const at = isle!.boat.seats[seated]!, [x, z] = fromShip(ship, at[0], at[2]);
      Object.assign(body, { x, z, y: at[1] - (seated ? 0.6 : 0), vx: 0, vy: 0, vz: 0, yaw: ship.yaw, ground: true, swims: false });
    }
    // It has seats once the island is grown.
    const offers = does2();
    boardButton.classList.toggle('near', offers !== null);
    // What is no news, that I ride or could call mine, only a thumb needs a button for.
    boardButton.classList.toggle('far', offers === 'call' || offers === 'off');
    if (offers) { const [picture, label] = USES[offers]; if (boardButton.title !== label) { boardButton.textContent = picture; boardButton.title = label; boardButton.setAttribute('aria-label', label); } }
    fireButton.classList.toggle('near', fuel > 0 && seated < 0);
    if (fuel) { fireButton.classList.toggle('dim', !byFire()); if (fuels.textContent !== String(fuel)) fuels.textContent = String(fuel); }
    const speed = Math.hypot(body.vx, body.vz);
    // The eye follows a little behind, more so up and down.
    const f = 1 - Math.exp(-16 * dt), fy = 1 - Math.exp(-9 * dt);
    // Afloat, the sea lifts and drops it too.
    const lifts = seated >= 0 ? sea(ship.x, ship.z) : body.swims ? sea(body.x, body.z) : 0;
    eyeAt.x = mix(eyeAt.x, body.x, f); eyeAt.z = mix(eyeAt.z, body.z, f); eyeAt.y = mix(eyeAt.y, body.y + lifts - (sits ? 0.5 : 0), fy);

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
    const lights = lightsAt(clock);
    listen(dt, hour, lights * smooth(0.12, -0.12, sunAt(hour).y) * (1 - smooth(0.3, 0.75, weather.cloud)), now / 1000);

    if (now - lastSent > SEND_MS) {
      lastSent = now;
      links.broadcast(frameText({ t: now, x: body.x, y: body.y, z: body.z, yaw: body.yaw, speed, lamp, air: !body.ground && !body.swims, swims: body.swims, looks: gaze(), ...doing(), ...(bonds.pods ? { pods: bonds.pods } : {}),
        ...(seated >= 0 ? { seat: seated } : {}), ...(keeper === me ? { ship: { at: taken, x: ship.x, z: ship.z, yaw: ship.yaw, v: ship.v, gear: ship.gear, rudder: ship.rudder } } : {}) }));
    }
    menu.shows({ sky: turned.sky ? SKY_ICONS[turned.sky] : '🌦️', graphics: grade() });
    if (now - lastTurn > 3000) { lastTurn = now; tellPerson(); if (turned.at) links.broadcast(turnText(turned)); axe.tells(12); const fresh = [...blazes.values()].filter((b) => roomNow() - b.fed < 12_000); if (fresh.length) links.broadcast(blazeText(fresh)); }
    if (!view || !ready || (pace && !pace.ready(now))) return;
    if (measuring && !menu.open) stopMeasuring();
    if (!pace && !measuring && !often) measure(gap);
    const wants = pace || weighing || measuring || often ? null : share.took(gap);
    if (wants) fit();
    if (wants === 'lighter' && !saved && !picked && quality !== 'low') { quality = 'low'; build(); return; }
    often = false;
    aim(dt);
    const walkers: Walker[] = [{ key: me, ...(person === null ? {} : { look: person }), x: body.x, y: body.y, z: body.z, yaw: body.yaw, speed, lamp, air: !body.ground && !body.swims, swims: body.swims, looks: gaze(), ...doing(), ...(bonds.rides ? { rides: true } : {}), ...(bonds.pods ? { pods: bonds.pods } : {}), ...(swing ? { swing } : {}), colour: threeColourOf(me), ...(seated >= 0 ? { seat: seated } : {}) }, ...friends];
    roam(roomNow(), walkers, Math.min(1, (now - roamed) / 1000));
    roamed = now;
    const { birds, told } = flocks.go(roomNow(), now / 1000, body, walkers, sunAt(hour).y > 0.04 && weather.rain < 0.35);
    for (const e of told) {
      if (e.what === 'flush') sound.flush({ ...from(e.x, e.z), many: e.many }); else sound.chirp({ ...from(e.x, e.z), kind: e.kind });
    }
    const lake = mere.go(roomNow(), now / 1000, body, walkers, sunAt(hour).y);
    for (const e of lake.told) { const at = from(e.x, e.z); if (at.metres < 60) { if (e.what === 'plop') sound.plop({ ...at, big: e.kind }); else if (e.what === 'flap') sound.flap(at); else sound.quack({ ...at, kind: e.kind }); } }
    const steps = view.draw({ time: now / 1000, hour, weather, flash: flash > 0.6 ? 1 : flash * 0.8, lights, walkers, harts, hares, finches: birds, mere: lake, ship, follows: me, fells: axe.fells, blazes: blazes.values(), now: roomNow() });
    pace?.drawn(now);
    for (const f of steps) treads(f);
    for (const f of view.felled()) {
      const at = from(f.x, f.z);
      if (f.what === 'chop') { sound.chop({ ...at, needles: old(f.x, f.z) > 0.5, big: f.big, kind: f.kind ?? 0 }); if (at.metres < 2.5) shakes = Math.max(shakes, 0.35); } else if (f.what === 'creak') sound.creak({ ...at, lands: f.lands, since: f.since, big: f.big }); else { sound.crash({ ...at, big: f.big }); shakes = Math.max(shakes, 1.6 * f.big * smooth(45, 4, at.metres)); starts.push({ x: f.x, z: f.z }); }
    }
    label(walkers);
    // (Not of a picture after which parts of it are timed: the card is behind then, and that is its own doing.)
    if (!pace && !measuring && !weighing) workedAt(now);
    if (measuring) tells(measuring);
    else if (!pace) weigh(now, speed < 0.01 && seated < 0 && !does);
  };
  const tells = (by: Measure) => {
    const costs = by.next();
    often = true;
    if (!costs) { menu.measures(by.share); return; }
    const world = view!.renderer.domElement, short = (v: number) => Math.round(v * 100) / 100;
    measuring = null;
    menu.measures(null);
    menu.costs({ ...costs, graphics: grade(), width: world.width, height: world.height });
    posthog.capture('gloam_measured', { quality, touch: coarse, card, width: world.width, height: world.height, ...page(), picture: short(costs.picture), nothing: short(costs.nothing), ...Object.fromEntries(Object.entries(costs.each).map(([what, ms]) => [what, short(ms)])) });
  };
  const label = (walkers: readonly Walker[]) => {
    const seen = new Set<string>();
    /** Over a spot of the picture, on a whole pixel of the screen: between two its letters would blur. */
    const puts = (key: string, text: string, p: { x: number; y: number }, shown: number, kind = '') => {
      seen.add(key);
      let t = tags.get(key);
      if (!t) { const spot = el('div', '', names); tags.set(key, t = { text: el('span', kind, spot), to: glides(spot), gone: () => spot.remove() }); }
      const fine = devicePixelRatio || 1;
      if (t.text.textContent !== text) t.text.textContent = text;
      t.to(Math.round(p.x * glass.w * fine) / fine, Math.round(p.y * glass.h * fine) / fine, shown);
      return t.text;
    };
    for (const w of walkers) {
      if (w.key === me) continue;
      const p = view!.above(w);
      if (!p || p.far > 90) continue;
      const face = faceOf(w.key), fresh = !tags.has(w.key), t = puts(w.key, `${face.picture ? `${face.picture} ` : ''}${face.name}`, p, 1 - smooth(35, 90, p.far));
      if (fresh) t.style.color = colourOf(w.key);
    }
    // Hearts over a hart that had a pod, as many as it had of them.
    for (const h of bonds.hearts) {
      const p = view!.project(h.x, h.y, h.z), age = performance.now() - h.at;
      if (!p || p.far > 40) continue;
      puts(`♥${h.who}`, '♥'.repeat(h.had) + '♡'.repeat(PODS - h.had), { x: p.x, y: p.y - 0.02 * smooth(0, 4200, age) }, smooth(0, 350, age) * smooth(4200, 3000, age), 'hearts');
    }
    for (const [key, t] of tags) if (!seen.has(key)) { t.gone(); tags.delete(key); }
  };
  raf = requestAnimationFrame(tick);
  host.focus({ preventScroll: true });

  if (exposeHooks) {
    (window as unknown as { __gloam?: unknown }).__gloam = {
      me: () => ({ x: body.x, y: body.y, z: body.z, yaw: body.yaw }),
      others: () => [...others.keys()],
      put: (x: number, z: number, toYaw: number, toPitch: number) => { Object.assign(body, bodyAt(land, x, z, toYaw)); Object.assign(eyeAt, { x, y: body.y, z }); yaw = toYaw; pitch = toPitch; },
      pin: (p: { hour?: number; sky?: Sky }) => { pinned = p; },
      persons: () => [...persons.values()], turned: () => turned,
      fells: () => [...axe.fells.values()],
      fires: (wood?: number) => { if (wood !== undefined) fuel = wood; return { wood: fuel, laid: [...blazes.values()], can: byFire() }; },
      trees: () => wood.lanterns.map((t) => ({ x: t.x, z: t.z })),
      bond: () => ({ pods: bonds.pods, rides: bonds.rides, mate: bonds.mate, can: does2(), riders: bonds.riders(), harts: harts.map((h) => ({ x: h.x, z: h.z, size: h.size, rider: h.rider })), use }),
      ship: () => ({ x: ship.x, z: ship.z, mine: keeper === me, seat: seated, taken: [...others.values()].map(seatOf).filter((n) => n >= 0) }),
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
    menu.dispose();
    if (caught()) document.exitPointerLock();
    sound.stop();
    tear();
    root.remove();
    if (exposeHooks) delete (window as unknown as { __gloam?: unknown }).__gloam;
  };
}
