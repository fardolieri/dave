// Puff Puff Pow on screen (core/brawl.ts): the fighters to pick from, my fighter moved by the keys or by a stick and
// buttons on a touch screen, everyone else's as their frames say, the foes and the world as the leader runs it (mine to
// run when I lead), drawn in a 2D canvas (client/brawlart.ts), the bars, the arrow, the sounds. Loaded only once a friend
// plays (client/Game.tsx).
import {
  ARENAS, ARENA_W, ARROW_WAIT_S, COUNT_MS, DEPTH, SHIFT_S, HURT_GRACE_S, arrived, fed, furious, lapFor, stageFor, EXIT_ZONE, FIGHTER, FIGHTERS, FOE, HIT_KEEP_MS, ITEM, LIVES, MAX_FIGHTERS, MP_MAX, STAGES, advance, applyHits, blowHits, fighterAt, fighterFrame,
  fighterOf, fighterOfFrame, firstRound, foeTarget, healed, hitOf, hitsOfFrame, hurt, isBossArena, leaderOf, parseFrame, quotaOf, roundFrame, roundOf, shotHit,
  shotTouches, shotsOfFrame, startOf, stepFighter, stepShot, stepWorld, strikeHit, strikeHits, taken, whoOf, worldFrame, worldOf, worldOfFrame,
  type Blow, type BrawlView, type FighterFrame, type Fighter, type FighterId, type Foe, type FoeKind, type Hit, type Input, type ItemKind, type Present,
  type Round, type Seen, type Sent, type Shot, type Strike, type World,
} from '../core/brawl';
import type { GameLinks } from './gamelinks';
import { exposeHooks } from './hooks';
import { cueAudio } from './sound';
import { isTyping, thump } from './gamebits';
import type { Face } from './gamekit';
import { drawFighter, drawFoe, drawItem, drawPow, drawShot, drawStage, portrait } from './brawlart';

/** How often my fighter goes to the others; the round and the world from the leader. */
const SEND_MS = 50;
const ROUND_SEND_MS = 250;
const WORLD_SEND_MS = 100;
/** A player not heard from for this long is out of the game, for the rounds and the arenas. */
const HEARD_MS = 2500;
/**
 * A hit or a pick-up this old when a world frame comes in, the leader had when it sent the frame: it is repeated for
 * HIT_KEEP_MS, and the frame takes a while on its way.
 */
const COVERED_MS = HIT_KEEP_MS + 300;
/** Hit held down: hits again after this long, then this often. */
const HOLD_FIRST_MS = 260;
const HOLD_EVERY_MS = 200;
/** How long a round's end shows the scene, the banner over it, before the picking screen comes over it. */
const OVER_SHOW_MS = 3500;
/** The longest step the simulation takes at once; a longer gap (a hidden tab) is taken in steps this long. */
const STEP_S = 1 / 30;
/** The scene, in its own units: as tall as this, 560 to 800 wide; the ground starts this far down. */
const VIEW_H = 450;
const VIEW_MIN = 560;
const VIEW_MAX = 800;
const GROUND = 252;
/** Touch buttons below the scene, when the screen has this much room under it (CSS px). */
const BELOW_PX = 150;
/** Bodies drawn a little bigger than their boxes in the world: a small screen still shows who is who. */
const SPRITE = 1.15;

const POW: Record<Blow['fx'], { words: string[]; colour: string }> = {
  punch: { words: ['POW!', 'BAM!', 'WHAP!', 'BIFF!'], colour: '#ff4f4f' },
  kick: { words: ['WHAM!', 'THWACK!'], colour: '#ff8f1f' },
  bat: { words: ['BONK!', 'CRACK!'], colour: '#ffb02e' },
  fire: { words: ['FWOOSH!', 'SIZZLE!'], colour: '#ff6a00' },
  boom: { words: ['KABOOM!', 'BOOM!'], colour: '#ff3b3b' },
  spin: { words: ['GRIND!', 'SHRED!'], colour: '#43a047' },
  smoke: { words: ['DAZED!', 'WHOA…'], colour: '#9e9e9e' },
  whip: { words: ['WHIP!', 'SNAP!'], colour: '#8e24aa' },
  stab: { words: ['POKE!', 'SURPRISE!'], colour: '#e85d75' },
  zap: { words: ['ZAP!'], colour: '#29b6f6' },
  wind: { words: ['WHOOSH!'], colour: '#4fc3f7' },
  shot: { words: ['PING!', 'ZING!'], colour: '#ffd23f' },
};
const BOSS_LINES: Partial<Record<FoeKind, string>> = { janitor: 'Who made this mess?!', officer: 'Smoking area is CLOSED.', lung: 'Take a DEEP breath!' };

type Other = { frame: FighterFrame; at: number; key: string; shown: { x: number; y: number } | null };
type Effect = { kind: 'pow' | 'puff' | 'burst' | 'heal' | 'portal'; x: number; y: number; z: number; at: number; text?: string; colour?: string; r?: number };

export function mountBrawl(host: HTMLElement, opts: { me: string; links: GameLinks; faceOf: (key: string) => Face }): () => void {
  const { me, links } = opts;
  const myWho = whoOf(me);
  const mountedAt = performance.now();
  const others = new Map<string, Other>();
  const heard = (now: number) => [...others.values()].filter((o) => now - o.at < HEARD_MS);
  const nameOf = (who: string): string => {
    if (who === myWho) return 'You';
    for (const o of others.values()) if (whoOf(o.key) === who) return opts.faceOf(o.key).name;
    return 'Someone';
  };

  let round: Round = firstRound(performance.now());
  const roundSeq = new Map<string, number>();
  const worldSeq = new Map<string, number>();
  let leader: string | null = me;
  /** Whether I run the round and the world: the leader, unless what I have may be behind (`trustAt`). */
  let leading = true;
  let sentSeq = 0;
  let world: World = worldOf(0, 1);
  /**
   * The round my world is known for: made at its countdown, taken from the leader's frames, or run by me. A friend who
   * comes in during a round has none until the leader's first world frame, and says it knows only the round before
   * (`known`): never the leader until then, so the round is not started over from its first arena.
   */
  let worldN = 0;
  /**
   * Until when what I have of the round is not to lead from, though it is the newest: a world just taken from the leader
   * (my links to the others may still be opening), or one I come back to after a gap (a page put to sleep, a link down),
   * which a leader went on with meanwhile. Meanwhile I follow whoever leads, and lead nobody (`known`).
   */
  let trustAt = 0;
  const known = () => (round.phase === 'wait' || (worldN === round.n && performance.now() >= trustAt) ? round.n : Math.max(0, round.n - 1));
  /** When the world was last taken from the leader (or stepped, when I lead), by my clock. */
  let worldAt = performance.now();
  let pick: FighterId = fighterOf(myWho);
  let go = -1;
  /** My fighter while I play a round; the round I play (0 for none); the arena my fighter is in. */
  let fighter: Fighter | null = null;
  let playing = 0;
  let myArena = 0;
  let myShots: Shot[] = [];
  let shotSeq = 1;
  const sent: Sent = { hits: [], took: [], heal: null };
  // Rising over a player's mounts too (the leader's world keeps the newest of each player's it applied, `marks`): never
  // 50 hits a millisecond.
  let hitSeq = Date.now() * 50;
  let healSeq = Math.floor(Math.random() * 1e6);
  /** Hits and heals from each friend's frames, taken once; the foes' blows and shots taken by my fighter, once. */
  const seenHits = new Map<string, Set<number>>();
  const seenHeals = new Set<string>();
  const seenStrikes = new Set<string>();
  /** Blows from world frames replaced before a step judged them (`seenStrikes` still takes each once). */
  const heldStrikes = new Map<number, Strike>();
  const seenShots = new Set<string>();
  /** What I picked up, gone from my screen at once, before the leader says. */
  const tookIds = new Set<number>();
  /** The leader's: hits on the foes not yet applied. */
  let pending: { who: string; hit: Hit; id: number }[] = [];
  /**
   * Every hit and pick-up, mine and the others', while I follow, until a world frame of the leader's has them: should I
   * come to lead, the old leader may not have applied them, so they are applied then (a foe already down takes nothing
   * more). A leader that has gone is only noticed HEARD_MS after its last frame, so they are kept that long.
   */
  let recent: { who: string; hit: Hit; id: number; at: number }[] = [];
  let recentTook: { id: number; at: number }[] = [];
  let led = false;
  /** For the suite: no foe and no item comes unless asked (`__daveBrawl.calm`). */
  let calm = false;

  const effects: Effect[] = [];
  const flashes = new Map<number, number>();
  /** Where each foe and other fighter is drawn: eased toward where the frames say, so a follower's screen glides. */
  const shownFoes = new Map<number, { x: number; y: number }>();
  let shake = 0;
  const calmMotion = matchMedia('(prefers-reduced-motion: reduce)');

  const pew = () => tone(880, 0.08, 'square', 0.05);
  const boom = () => { thump(15); tone(60, 0.35, 'sawtooth', 0.12); };
  /** A foe down for good: a falling whistle and a bump. */
  const kayo = () => { tone(1200, 0.28, 'triangle', 0.06, 0.25); thump(8); };
  /** The boss comes in: a low horn, twice. */
  /** A second tone a moment after the first: none once the game is closed. */
  let closed = false;
  const later = (ms: number, play: () => void) => setTimeout(() => { if (!closed) play(); }, ms);
  const horn = () => { tone(110, 0.45, 'sawtooth', 0.09, 0.9); later(380, () => tone(82, 0.6, 'sawtooth', 0.09, 0.9)); };
  /** A weapon picked up: a click and a ring; munchies: a crunch. */
  const cocked = () => { tone(330, 0.05, 'square', 0.06); later(60, () => tone(1320, 0.14, 'triangle', 0.07)); };
  const crunch = () => { tone(140, 0.07, 'square', 0.07, 0.5); later(90, () => tone(120, 0.07, 'square', 0.07, 0.5)); };
  /** Foes seen down for good, so each one's KO sounds once. */
  const deadSeen = new Set<number>();

  // The canvas, the HUD over it, the picking screen, the touch controls.
  host.tabIndex = 0;
  host.classList.add('brawl');
  const canvas = document.createElement('canvas');
  canvas.className = 'brawl-canvas';
  const g = canvas.getContext('2d');
  const hud = document.createElement('div');
  hud.className = 'brawl-hud';
  const banner = document.createElement('div');
  banner.className = 'brawl-banner';
  banner.setAttribute('aria-live', 'polite');
  const toast = document.createElement('div');
  toast.className = 'brawl-toast';
  hud.append(banner, toast);

  // Picking a fighter.
  const select = document.createElement('div');
  select.className = 'brawl-select';
  const title = document.createElement('div');
  title.className = 'brawl-title';
  title.textContent = 'Puff Puff Pow';
  const grid = document.createElement('div');
  grid.className = 'brawl-grid';
  grid.setAttribute('role', 'radiogroup');
  grid.setAttribute('aria-label', 'Fighters');
  const cards = new Map<FighterId, HTMLButtonElement>();
  for (const c of FIGHTERS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'brawl-card';
    b.setAttribute('role', 'radio');
    b.dataset['fighter'] = c;
    b.setAttribute('aria-label', `${FIGHTER[c].name}: ${FIGHTER[c].special.name}`);
    const name = document.createElement('span');
    name.textContent = FIGHTER[c].name;
    b.append(portrait(c, 64), name);
    // A click puts the focus back on the game: the picking screen hides when the round starts, and keys on a hidden card
    // go nowhere. From the keyboard (no pointer, detail 0) it stays on the card, which keeps its place among them.
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      pick = c;
      if (fighter && round.phase === 'count') fighter = { ...fighter, c, hp: FIGHTER[c].hp };
      refreshSelect();
      if (e.detail > 0) host.focus({ preventScroll: true });
    });
    cards.set(c, b);
    grid.append(b);
  }
  const info = document.createElement('div');
  info.className = 'brawl-info';
  const crew = document.createElement('div');
  crew.className = 'brawl-crew';
  const startButton = document.createElement('button');
  startButton.type = 'button';
  startButton.className = 'brawl-start';
  startButton.addEventListener('click', (e) => { e.stopPropagation(); askToStart(); });
  const keysHelp = document.createElement('div');
  keysHelp.className = 'brawl-keys';
  select.append(title, grid, info, crew, startButton, keysHelp);
  /** Start the round (waiting), or jump into the one going on. */
  const askToStart = () => { if (round.phase === 'wait' || (round.phase === 'play' && playing !== round.n)) { go = round.n; refreshSelect(); host.focus({ preventScroll: true }); } };

  // The touch controls: a stick where the left thumb goes down, three buttons on the right.
  const pad = document.createElement('div');
  pad.className = 'brawl-pad';
  const pressed = { hit: false, jump: false, special: false };
  /** The touch buttons held down: Hit held keeps hitting, as a key held does. */
  const padHeld = new Set<keyof typeof pressed>();
  const padButton = (cls: string, label: string, text: string, what: keyof typeof pressed) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `brawl-btn ${cls}`;
    b.setAttribute('aria-label', label);
    b.textContent = text;
    b.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); pressed[what] = true; padHeld.add(what); b.classList.add('on'); });
    const up = () => { b.classList.remove('on'); padHeld.delete(what); };
    b.addEventListener('pointerup', up);
    b.addEventListener('pointercancel', up);
    b.addEventListener('pointerleave', up);
    // A click with no pointer before it (the keyboard, a screen reader) presses it too.
    b.addEventListener('click', (e) => { e.stopPropagation(); if (e.detail === 0) pressed[what] = true; });
    return b;
  };
  const hitButton = padButton('brawl-hit', 'Hit', '👊', 'hit');
  const jumpButton = padButton('brawl-jump', 'Jump', '⤴', 'jump');
  const specialButton = padButton('brawl-special', 'Special', '✨', 'special');
  const stickBase = document.createElement('div');
  stickBase.className = 'brawl-stick';
  const stickKnob = document.createElement('div');
  stickBase.append(stickKnob);
  pad.append(stickBase, hitButton, jumpButton, specialButton);
  host.append(canvas, hud, pad, select);

  // Keys while the game has the focus.
  const keys = new Set<string>();
  const onKeyDown = (e: KeyboardEvent) => {
    if (isTyping(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
    // Space and Enter on a card or a button are theirs: a pick, a Start.
    if (e.target instanceof HTMLButtonElement && (e.code === 'Space' || e.code === 'Enter' || e.code === 'NumpadEnter')) return;
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].includes(e.code)) e.preventDefault();
    if (e.repeat) return;
    keys.add(e.code);
    if (e.code === 'KeyJ' || e.code === 'KeyZ') pressed.hit = true;
    if (e.code === 'KeyK' || e.code === 'KeyX' || e.code === 'Space') pressed.jump = true;
    if (e.code === 'KeyL' || e.code === 'KeyC') pressed.special = true;
    if (e.code === 'Enter' && !select.hidden && e.target === host) askToStart();
  };
  const onKeyUp = (e: KeyboardEvent) => { keys.delete(e.code); };
  // The focus gone from the game (from a card or a button in it too): no key is held any more.
  const onBlur = (e: FocusEvent) => { if (!(e.relatedTarget instanceof Node && host.contains(e.relatedTarget))) keys.clear(); };
  host.addEventListener('keydown', onKeyDown);
  host.addEventListener('keyup', onKeyUp);
  host.addEventListener('focusout', onBlur);

  let touchMode = matchMedia('(pointer: coarse)').matches;
  let stick: { id: number; x: number; y: number; dx: number; dy: number } | null = null;
  const onPointerDown = (e: PointerEvent) => {
    if (e.pointerType === 'mouse') { host.focus({ preventScroll: true }); return; }
    if (!touchMode) { touchMode = true; layout(); }
    if (!select.hidden || e.target instanceof HTMLButtonElement) return;
    const r = host.getBoundingClientRect();
    if (e.clientX - r.left > r.width * 0.55 || stick) return;
    e.preventDefault();
    stick = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, dy: 0 };
    // Placed in the pad, which sits under the scene on an upright phone.
    const pr = pad.getBoundingClientRect();
    stickBase.style.left = `${e.clientX - pr.left}px`;
    stickBase.style.top = `${e.clientY - pr.top}px`;
    stickBase.classList.add('on');
    try { host.setPointerCapture(e.pointerId); } catch { /* gone already */ }
  };
  const onPointerMove = (e: PointerEvent) => {
    if (stick?.id !== e.pointerId) return;
    const dx = e.clientX - stick.x, dy = e.clientY - stick.y, len = Math.hypot(dx, dy), max = 42;
    const k = len > max ? max / len : 1;
    stick = { ...stick, dx: (dx * k) / max, dy: (dy * k) / max };
    stickKnob.style.transform = `translate(${dx * k}px, ${dy * k}px)`;
  };
  const onPointerUp = (e: PointerEvent) => {
    if (stick?.id !== e.pointerId) return;
    stick = null;
    stickBase.classList.remove('on');
    stickBase.style.left = stickBase.style.top = '';
    stickKnob.style.transform = '';
  };
  host.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('pointercancel', onPointerUp);

  let holdNext = 0;
  /** What the keys, the stick and the buttons ask for, this step; the presses are taken once. */
  const inputNow = (): Input => {
    let x = (keys.has('ArrowRight') || keys.has('KeyD') ? 1 : 0) - (keys.has('ArrowLeft') || keys.has('KeyA') ? 1 : 0);
    let y = (keys.has('ArrowDown') || keys.has('KeyS') ? 1 : 0) - (keys.has('ArrowUp') || keys.has('KeyW') ? 1 : 0);
    if (stick && Math.hypot(stick.dx, stick.dy) > 0.2) { x = stick.dx; y = stick.dy; }
    // Hit held down hits again and again: a combo, a weapon fired till it is empty.
    const t = performance.now();
    let again = false;
    if (!(keys.has('KeyJ') || keys.has('KeyZ') || padHeld.has('hit'))) holdNext = 0;
    else if (!holdNext) holdNext = t + HOLD_FIRST_MS;
    else if (t >= holdNext) { again = true; holdNext = t + HOLD_EVERY_MS; }
    const input = { x, y, hit: pressed.hit || again, jump: pressed.jump, special: pressed.special };
    pressed.hit = pressed.jump = pressed.special = false;
    return input;
  };

  // The scene's size: as tall as the room allows (VIEW_H units), 560 to 800 units wide, the touch buttons under it when
  // there is room there (a phone held upright), else over its corners.
  let scale = 1, viewW = VIEW_MAX, offX = 0, offY = 0, dpr = 1;
  const layout = () => {
    const r = host.getBoundingClientRect();
    const W = Math.max(1, r.width), H = Math.max(1, r.height);
    dpr = Math.min(2, devicePixelRatio || 1);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    scale = Math.min(H / VIEW_H, W / VIEW_MIN);
    viewW = Math.min(VIEW_MAX, W / scale);
    const below = touchMode && H - VIEW_H * scale >= BELOW_PX;
    offX = (W - viewW * scale) / 2;
    offY = below ? 0 : (H - VIEW_H * scale) / 2;
    host.classList.toggle('brawl-touch', touchMode);
    host.classList.toggle('brawl-below', below);
    host.style.setProperty('--scene', `${VIEW_H * scale + offY}px`);
  };
  const sizer = new ResizeObserver(layout);
  sizer.observe(host);
  layout();

  // Frames from the others.
  const offFrames = links.listen((from, data) => {
    const f = parseFrame(data);
    if (!f) return;
    const now = performance.now();
    if (f.k === 'f') {
      const was = others.get(from);
      others.set(from, { frame: f, at: now, key: from, shown: was?.shown ?? null });
      const who = whoOf(from);
      let seen = seenHits.get(who);
      if (!seen) { seen = new Set(); seenHits.set(who, seen); }
      for (const { id, hit } of hitsOfFrame(f)) {
        if (seen.has(id)) continue;
        seen.add(id);
        if (f.r === round.n && round.phase === 'play') { if (leading) pending.push({ who, hit, id }); else recent.push({ who, hit, id, at: now }); }
        flashes.set(hit.e, now);
      }
      if (seen.size > 400) for (const id of [...seen].slice(0, 200)) seen.delete(id);
      if (f.r === round.n) for (const id of f.tk) { if (leading) world = taken(world, id); else recentTook.push({ id, at: now }); }
      // A friend's heal, of this round and this arena: their x and y are of the arena they are in.
      if (f.hl && f.r === round.n && f.ar === myArena && round.phase === 'play') {
        const id = `${who}:${f.hl[0]}`;
        if (!seenHeals.has(id)) {
          seenHeals.add(id);
          const [, x, y, r, hp] = f.hl;
          if (fighter && playing === round.n && Math.hypot(fighter.x - x, fighter.y - y) <= r) { fighter = healed(fighter, hp); effects.push({ kind: 'heal', x: fighter.x, y: fighter.y, z: 100, at: now }); }
        }
      }
      return;
    }
    if (f.k === 'w') {
      if (from !== leader || leader === me || f.q <= (worldSeq.get(from) ?? -1) || f.n !== round.n) return;
      worldSeq.set(from, f.q);
      if (worldN !== f.n) trustAt = Math.max(trustAt, now + HEARD_MS);
      // The foes' blows of the frame this one replaces, still to be judged: a leader in a background tab sends several at
      // once, and a blow may be in only one of them.
      for (const s of world.strikes) if (world.n === f.n) heldStrikes.set(s.id, s);
      world = worldOfFrame(f);
      worldAt = now;
      // My hits' ids go on from the newest the leader has of mine, whatever this device's clock did since.
      hitSeq = Math.max(hitSeq, (world.marks[myWho] ?? -1) + 1);
      worldN = f.n;
      // What came in well before this frame, the leader had (COVERED_MS: there and back, and a frame lost on the way).
      while (recent.length && now - recent[0]!.at > COVERED_MS) recent.shift();
      while (recentTook.length && now - recentTook[0]!.at > COVERED_MS) recentTook.shift();
      return;
    }
    // A round frame: the leader's only, and no older than the last of theirs.
    if (from !== leader || f.q <= (roundSeq.get(from) ?? -1)) return;
    roundSeq.set(from, f.q);
    const next = roundOf(f, now);
    took(next.n === round.n && next.phase === round.phase && Math.abs(next.since - round.since) < 150 ? { ...next, since: round.since } : next, now);
  });

  let banners: { text: string; until: number; big: boolean } | null = null;
  const say = (text: string, now: number, ms = 1800, big = false) => { banners = { text, until: now + ms, big }; };
  let toastText = '';
  let toastUntil = 0;
  const tell = (text: string, now: number) => { toastText = text; toastUntil = now + 2200; };

  /** The round as it now stands: a new one starts a new world; I play it if I am in it. */
  function took(next: Round, now: number, own = false): void {
    const was = round;
    round = next;
    if (next.n !== was.n && (next.phase === 'count' || next.phase === 'play' || next.phase === 'over')) {
      world = worldOf(next.n, next.players.length, stageFor(next.players, next.wins), lapFor(next.players, next.wins));
      worldAt = now;
      if (next.phase === 'count') {
        worldN = next.n;
        // A count this app did not see come out of the wait before it, or came in on just now: its links to the others
        // may still be opening, so it leads nobody for a while (`trustAt`). Not one it made itself, leading.
        if (!own && (!(was.phase === 'wait' && was.n === next.n - 1) || now - mountedAt < 2 * HEARD_MS)) trustAt = Math.max(trustAt, now + HEARD_MS);
      }
      seenStrikes.clear(); seenShots.clear(); tookIds.clear(); shownFoes.clear(); deadSeen.clear(); pending = [];
      myArena = 0;
      // Not for a round first seen over: its wins have counted already, and would name the stage after it.
      if (next.phase !== 'over') say(`Stage ${world.stage + 1}${world.lap ? ` (lap ${world.lap + 1})` : ''}: ${STAGES[world.stage]!.name}`, now, 2600);
    }
    const mine = next.players.indexOf(myWho);
    if ((next.phase === 'count' || next.phase === 'play') && mine >= 0) {
      if (playing !== next.n || !fighter) {
        playing = next.n;
        // On a phone the whole game in sight, the buttons under the scene too, not under the message box.
        if (touchMode) (host.closest('.game') ?? host).scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        const at = startOf(mine, next.players.length);
        fighter = fighterAt(pick, at.x, at.y);
        myArena = world.n === next.n ? world.arena : 0;
        if (next.phase === 'play' && world.n === next.n && world.arena > 0) fighter = { ...fighter, x: 90 + mine * 20 };
        myShots = [];
        if (next.phase === 'play') say('Jump in! 👊', now);
      }
    } else if (next.phase === 'wait' || ((next.phase === 'count' || next.phase === 'play') && mine < 0)) {
      if (playing && next.phase === 'wait') fighter = null;
      if (mine < 0 && next.phase !== 'wait') { fighter = null; playing = 0; }
      if (next.phase === 'wait') playing = 0;
    }
    if (next.phase === 'play' && was.phase === 'count' && next.n === was.n) {
      say('FIGHT!', now, 1100, true);
      // The first arena's quota, stage and lap for who is in when the fight starts: the world was made when the count began.
      if (world.n === next.n && world.arena === 0 && world.spawned === 0) {
        const stage = stageFor(next.players, next.wins), lap = lapFor(next.players, next.wins);
        if (stage !== world.stage || lap !== world.lap) tell(`Stage ${stage + 1}${lap ? ` (lap ${lap + 1})` : ''}: ${STAGES[stage]!.name}`, now);
        world = { ...world, quota: quotaOf(0, next.players.length), stage, lap };
      }
    }
    // A Start, or a jump into the round, is for the round it was asked in: none for the next, even when this app slept
    // through the end of it. One asked just after the game opened, before its links did, was asked of a round of this
    // app's alone: it carries over to the friends'.
    if (go >= 0 && next.n > go && next.n !== was.n && (next.phase === 'wait' || next.phase === 'play') && now - mountedAt < 2 * HEARD_MS) go = next.n;
    else if ((next.phase === 'over' && was.phase !== 'over') || (next.phase === 'wait' && was.phase !== 'wait')) go = -1;
    refreshSelect();
  }

  /** A hit my fighter dealt, on a foe: shown at once, sent to the leader in my frames (and applied, when I lead). */
  const dealt = (hit: Hit, fx: Blow['fx'], at: { x: number; y: number; z: number }, now: number) => {
    const id = hitSeq++;
    sent.hits.push({ id, at: now, hit });
    if (fighter) fighter = fed(fighter, 1);
    if (leading) pending.push({ who: myWho, hit, id }); else recent.push({ who: myWho, hit, id, at: now });
    flashes.set(hit.e, now);
    const pow = POW[fx];
    effects.push({ kind: hit.portal ? 'portal' : 'pow', x: at.x, y: at.y, z: at.z, at: now, text: hit.portal ? 'BLOOP!' : pow.words[id % pow.words.length]!, colour: pow.colour });
    if (fx === 'boom') boom(); else thump(hit.dmg);
    if (!calmMotion.matches) shake = Math.min(8, shake + (hit.down ? 5 : 2));
  };

  /** Each foe where it is drawn, and as my fighter aims at it: from the world, moved on since its frame came. */
  const foesNow = (now: number): Foe[] => {
    const ahead = Math.min(0.15, Math.max(0, (now - worldAt) / 1000));
    return world.foes.map((e) => {
      const moving = e.act === 'walk' || e.act === 'enter' || e.act === 'hurt' || e.act === 'down' || e.act === 'dead';
      const x = e.x + (moving ? e.vx * ahead : 0), y = Math.max(0, Math.min(DEPTH, e.y + (moving ? e.vy * ahead : 0)));
      const s = shownFoes.get(e.id);
      const shown = s && Math.hypot(s.x - x, s.y - y) < 120 ? s : { x, y };
      return { ...e, x: shown.x, y: shown.y, t: e.t + ahead };
    });
  };
  const easeFoes = (now: number, dt: number) => {
    const k = 1 - Math.exp(-dt * 18);
    const ahead = Math.min(0.15, Math.max(0, (now - worldAt) / 1000));
    const ids = new Set<number>();
    for (const e of world.foes) {
      ids.add(e.id);
      const moving = e.act === 'walk' || e.act === 'enter' || e.act === 'hurt' || e.act === 'down' || e.act === 'dead';
      const x = e.x + (moving ? e.vx * ahead : 0), y = e.y + (moving ? e.vy * ahead : 0);
      const s = shownFoes.get(e.id);
      if (!s || leading || Math.hypot(s.x - x, s.y - y) > 120) shownFoes.set(e.id, { x, y });
      else shownFoes.set(e.id, { x: s.x + (x - s.x) * k, y: s.y + (y - s.y) * k });
    }
    for (const id of shownFoes.keys()) if (!ids.has(id)) shownFoes.delete(id);
  };
  const enemyShotsNow = (now: number): Shot[] => {
    const ahead = leading ? 0 : Math.min(0.2, Math.max(0, (now - worldAt) / 1000));
    return world.shots.map((s) => ({ ...s, x: s.x + s.vx * ahead, y: s.y + s.vy * ahead }));
  };

  let last = performance.now();
  let lastSent = 0, lastRoundSent = 0, lastWorldSent = 0;
  let wasGo = false;
  let bossSaid = 0;
  let furySaid = 0;
  let overSaid = 0;

  function step(now: number): void {
    const elapsed = Math.min(1, (now - last) / 1000);
    // Back from a gap (a page put to sleep): the round may have gone on without me, under another leader.
    if (now - last > HEARD_MS && round.phase !== 'wait') trustAt = now + HEARD_MS;
    last = now;
    const around = heard(now);
    leader = leaderOf([{ key: me, n: known() }, ...around.map((o) => ({ key: o.key, n: o.frame.n }))]);
    // The leader alone, until it may lead from what it has (`trustAt`): meanwhile the round and the world wait.
    leading = leader === me && now >= trustAt;
    while (recent.length && now - recent[0]!.at > HEARD_MS + 1000) recent.shift();
    while (recentTook.length && now - recentTook[0]!.at > HEARD_MS + 1000) recentTook.shift();
    if (leading && !led && round.phase === 'play' && world.n === round.n) {
      // Taking over a round: the hits and pick-ups the old leader may not have applied (its last world frame says up to
      // which of each player's it had), and ids clear of any it gave out since that frame (its blows and shots go by id,
      // and an app takes each id once).
      pending.push(...recent.filter((r) => r.id > (world.marks[r.who] ?? -1)).map(({ who, hit, id }) => ({ who, hit, id })));
      for (const { id } of recentTook) world = taken(world, id);
      world = { ...world, nextId: world.nextId + 1000 };
    }
    if (leading) { recent = []; recentTook = []; }
    // No longer leading: the hits I had not applied are the new leader's, from the frames that brought them.
    else if (led) pending = [];
    led = leading;
    let left = elapsed;
    const input = inputNow();
    let first = true;
    let ran = 0;
    while (left > 1e-6) {
      const dt = Math.min(STEP_S, left);
      left -= dt;
      tick(now, dt, first ? input : { ...input, hit: false, jump: false, special: false }, around);
      first = false;
      // A long step (a tab in the background steps about once a second): the world goes out on the way too, or a foe's
      // blow made early in it would be gone before it was sent (core/brawl.ts keeps one 0.6 s).
      if (leading && left > 1e-6 && (ran += dt) >= 0.25) { ran = 0; sendWorld(now, true); }
    }
    heldStrikes.clear();
    easeFoes(now, elapsed);
    // Mine to send, and the round and the world when I lead.
    if (now - lastSent >= SEND_MS) {
      lastSent = now;
      for (const l of [sent.hits, sent.took]) while (l.length && now - l[0]!.at > HIT_KEEP_MS) l.shift();
      const f = fighter ?? fighterAt(pick, 0, 0);
      links.broadcast(JSON.stringify(fighterFrame({ ...f, c: fighter ? f.c : pick }, { r: fighter ? playing : 0, n: known(), go, ar: myArena, shots: myShots, sent, now })));
    }
    if (leading) {
      if (now - lastRoundSent >= ROUND_SEND_MS) { lastRoundSent = now; sentSeq = Math.max(Date.now(), sentSeq + 1); links.broadcast(JSON.stringify(roundFrame(round, now, sentSeq))); }
      if (now - lastWorldSent >= WORLD_SEND_MS) sendWorld(now);
    }
  }

  /** The world to everyone; one sent in the middle of a long step leaves the one at its end to go out too. */
  function sendWorld(now: number, midway = false): void {
    if (round.phase === 'wait' || world.n !== round.n) return;
    if (!midway) lastWorldSent = now;
    sentSeq = Math.max(Date.now(), sentSeq + 1);
    links.broadcast(JSON.stringify(worldFrame(world, sentSeq)));
  }

  function tick(now: number, dt: number, input: Input, around: Other[]): void {
    // The leader runs the round and the world.
    if (leading) {
      const present: Present[] = [{ who: myWho, go }, ...around.map((o) => ({ who: whoOf(o.key), go: o.frame.go }))];
      const next = advance(round, now, present, world.n === round.n ? world.outcome : 0);
      // Over with nobody left in it: lost.
      if (next.phase === 'over' && round.phase === 'play' && world.n === round.n && world.outcome === 0) world = { ...world, outcome: 2 };
      if (next !== round) { took(next, now, true); lastRoundSent = 0; }
      if ((round.phase === 'play' || round.phase === 'over') && world.n === round.n) {
        if (pending.length) world = applyHits(world, pending.splice(0));
        const seen: Seen[] = [];
        if (fighter && playing === round.n) seen.push(seenOf(myWho, fighter, myArena));
        for (const o of around) if (o.frame.r === round.n && round.players.includes(whoOf(o.key))) seen.push(seenOf(whoOf(o.key), fighterOfFrame(o.frame), o.frame.ar));
        if (calm) world = { ...world, spawnIn: Math.max(world.spawnIn, 5), dropIn: Math.max(world.dropIn, 5) };
        world = stepWorld(world, seen, dt, Math.random);
        worldAt = now;
        worldN = round.n;
      }
    }
    // The round's end, said once its world says how it went: the round frame may come before the world frame.
    if (round.phase === 'over' && world.n === round.n && world.outcome !== 0 && overSaid !== round.n) {
      overSaid = round.n;
      const all = world.outcome === 1 && world.stage === STAGES.length - 1;
      say(all ? 'ALL THREE STAGES! 🏆🏆🏆' : world.outcome === 1 ? 'STAGE CLEARED! 🏆' : 'GAME OVER 💀', now, OVER_SHOW_MS, true);
      refreshSelect();
      if (world.outcome === 1) boom();
    }
    if (world.n === round.n && round.phase !== 'wait') {
      // Over to the next arena: my fighter to its start, my shots gone.
      if (world.arena !== myArena) {
        myArena = world.arena;
        myShots = [];
        tookIds.clear();
        if (fighter && playing === round.n) {
          const i = Math.max(0, round.players.indexOf(myWho));
          const at = startOf(i, round.players.length);
          if (fighter.act === 'out' || (fighter.act === 'ko' && fighter.lives <= 0)) tell('Back in for this arena! ❤️', now);
          fighter = arrived(fighter, at.x, at.y);
        }
        say(isBossArena(world) ? '⚠️ BOSS ⚠️' : `Arena ${world.arena + 1}/${ARENAS}`, now, 1600, isBossArena(world));
      }
      if (world.go && !wasGo) { say('GO ➜', now, 2500, true); tone(660, 0.12, 'triangle', 0.08); }
      wasGo = world.go;
      const boss = world.foes.find((e) => FOE[e.kind].boss);
      for (const e of world.foes) if (e.act === 'dead' && !deadSeen.has(e.id)) { deadSeen.add(e.id); kayo(); }
      if (boss && bossSaid !== world.n) { bossSaid = world.n; horn(); tell(`${FOE[boss.kind].name}: “${BOSS_LINES[boss.kind] ?? ''}”`, now); }
      if (boss && furious(boss) && furySaid !== world.n) { furySaid = world.n; horn(); say(`${FOE[boss.kind].name} is FURIOUS! 💢`, now, 1800); }
    }
    if (!fighter || playing !== round.n || round.phase !== 'play') {
      if (fighter && round.phase === 'count') fighter = { ...fighter, c: pick };
      return;
    }
    // Going over to the next arena, everyone stands still.
    if (world.shift > 0) input = { x: 0, y: 0, hit: false, jump: false, special: false };
    const foes = foesNow(now);
    const targets = foes.map(foeTarget);
    const ground = world.items.filter((i) => !tookIds.has(i.id));
    const wasAct = fighter.act;
    const r = stepFighter(fighter, input, dt, targets, ground);
    fighter = r.f;
    for (const o of r.out) {
      if (o.k === 'blow') {
        for (const id of blowHits(o.blow, targets)) { const t = targets.find((e) => e.id === id)!; dealt(hitOf(o.blow, t), o.blow.fx, { x: t.x, y: t.y, z: t.z + t.h * 0.6 }, now); }
        if (o.blow.fx === 'boom' || o.blow.fx === 'smoke') effects.push({ kind: o.blow.fx === 'boom' ? 'burst' : 'puff', x: o.blow.x, y: o.blow.y, z: 0, at: now, r: o.blow.r ?? 90 });
        if (o.blow.fx === 'wind' || o.blow.fx === 'whip') effects.push({ kind: 'puff', x: o.blow.x + (o.blow.r ? 0 : o.blow.f * 80), y: o.blow.y, z: 30, at: now, r: 60 });
      }
      if (o.k === 'shot') { myShots.push({ ...o.shot, id: shotSeq++ }); pew(); }
      if (o.k === 'pick') {
        tookIds.add(o.id);
        sent.took.push({ id: o.id, at: now });
        if (leading) world = taken(world, o.id); else recentTook.push({ id: o.id, at: now });
        const item = ground.find((i) => i.id === o.id);
        if (item) tell(item.kind === 'munchies' ? 'Munchies! ❤️ +45' : `${ITEM[item.kind].name}! Hit to use (${ITEM[item.kind].ammo})`, now);
        if (item?.kind === 'munchies') crunch(); else cocked();
      }
      if (o.k === 'heal') {
        sent.heal = { id: healSeq++, at: now, x: o.x, y: o.y, r: o.r, hp: o.hp };
        fighter = healed(fighter, o.hp);
        effects.push({ kind: 'heal', x: o.x, y: o.y, z: 100, at: now });
      }
    }
    if (fighter.act === 'special' && wasAct !== 'special') { tell(`${FIGHTER[fighter.c].special.name}!`, now); if (fighter.c === 'vape') effects.push({ kind: 'puff', x: fighter.x, y: fighter.y, z: 40, at: now, r: 50 }); }
    // My shots, and what they hit.
    myShots = myShots.flatMap((s) => {
      const n = stepShot(s, dt, targets);
      for (const h of n.hits) { const t = targets.find((e) => e.id === h.e); if (t) dealt(h, n.burst ? 'boom' : s.kind === 'portal' ? 'zap' : 'shot', { x: t.x, y: t.y, z: t.z + t.h * 0.6 }, now); }
      if (n.burst) { effects.push({ kind: 'burst', x: n.burst.x, y: n.burst.y, z: 0, at: now, r: n.burst.r }); if (!n.hits.length) boom(); }
      return n.shot ? [n.shot] : [];
    });
    // The foes' blows and shots, as my fighter meets them.
    const wasHp = fighter.hp, wasLives = fighter.lives;
    for (const s of [...heldStrikes.values(), ...world.strikes]) {
      const key = `${world.n}:${s.id}`;
      if (seenStrikes.has(key)) continue;
      seenStrikes.add(key);
      if (strikeHits(s, fighter)) fighter = hurt(fighter, strikeHit(s, fighter));
    }
    for (const s of enemyShotsNow(now)) {
      const key = `${world.n}:${s.id}`;
      if (seenShots.has(key) || !shotTouches(s, fighter)) continue;
      seenShots.add(key);
      fighter = hurt(fighter, shotHit(s, world.harm));
    }
    if (fighter.hp < wasHp) {
      effects.push({ kind: 'pow', x: fighter.x, y: fighter.y, z: 70, at: now, text: 'OUCH!', colour: '#ffffff' });
      thump(8);
      if (!calmMotion.matches) shake = Math.min(10, shake + 6);
      if (fighter.lives < wasLives) tell(fighter.lives > 0 ? `Knocked out! ${'❤️'.repeat(fighter.lives)} left` : 'Out of lives. Cheer them on!', now);
    }
    // Trimmed to the blows and shots still about: one still there is not judged again.
    const trim = (set: Set<string>, ids: Iterable<{ id: number }>) => {
      if (set.size <= 3000) return;
      const keep = new Set([...ids].map((s) => `${world.n}:${s.id}`));
      for (const key of set) if (!keep.has(key)) set.delete(key);
    };
    trim(seenStrikes, [...heldStrikes.values(), ...world.strikes]);
    trim(seenShots, world.shots);
    if (seenHeals.size > 3000) seenHeals.clear();
    // Kept short while nothing draws them (a hidden page).
    for (const [id, at] of flashes) if (now - at > 1000) flashes.delete(id);
    if (effects.length > 200) effects.splice(0, effects.length - 200);
  }

  const seenOf = (who: string, f: Fighter, ar: number): Seen => ({ who, x: f.x, y: f.y, z: f.z, alive: f.act !== 'ko' && f.act !== 'out', active: ar === world.arena, out: f.act === 'out' });

  // Drawing.
  let cam = 0;
  let lastDraw = performance.now();
  const project = (x: number, y: number, z: number) => ({ sx: x - cam, sy: GROUND + y - z });
  function draw(now: number): void {
    if (!g) return;
    const dt = Math.min(0.1, (now - lastDraw) / 1000);
    lastDraw = now;
    const clock = now / 1000;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = '#1d1420';
    g.fillRect(0, 0, canvas.width, canvas.height);
    shake = Math.max(0, shake - dt * 30);
    const sx = shake ? (Math.random() - 0.5) * shake : 0, sy = shake ? (Math.random() - 0.5) * shake : 0;
    g.setTransform(scale * dpr, 0, 0, scale * dpr, (offX + sx) * dpr, (offY + sy) * dpr);
    g.save();
    g.beginPath(); g.rect(0, 0, viewW, VIEW_H); g.clip();

    const inRound = round.phase !== 'wait' && world.n === round.n;
    const stage = inRound ? world.stage : 0;
    // The camera: on my fighter, or on the players when I watch.
    const mates = heard(now).filter((o) => o.frame.r === round.n && round.phase !== 'wait');
    // Down for good, I watch the others who still fight.
    const fighting = mates.filter((o) => o.frame.ar === world.arena && o.frame.a !== 'out');
    const watched = fighting.length ? fighting : mates;
    const focus = fighter && playing === round.n && fighter.act !== 'out' ? fighter.x : watched.length ? watched.reduce((s, o) => s + o.frame.x, 0) / watched.length : ARENA_W / 2 - 100;
    const want = Math.max(0, Math.min(ARENA_W - viewW, focus - viewW / 2));
    cam = Math.abs(want - cam) > 400 ? want : cam + (want - cam) * (1 - Math.exp(-dt * 6));
    drawStage(g, stage, inRound ? world.arena : 0, cam, viewW, GROUND, DEPTH, clock);

    type Sprite = { y: number; draw: () => void; shadow?: { x: number; y: number; w: number } };
    const sprites: Sprite[] = [];
    const shown = inRound ? foesNow(now) : [];
    let mine: Fighter | null = null;
    for (const e of shown) if (e.act === 'big') danger(e, clock);
    if (inRound) {
      for (const i of world.items) {
        if (tookIds.has(i.id)) continue;
        const p = project(i.x, i.y, i.z);
        sprites.push({ y: i.y, shadow: { x: i.x, y: i.y, w: 18 }, draw: () => { g.save(); g.translate(p.sx, p.sy - 4 + (i.z === 0 ? Math.sin(clock * 4 + i.id) * 2 : 0)); g.scale(SPRITE, SPRITE); drawItem(g, i.kind, clock); g.restore(); if (i.z === 0) glint(p.sx, p.sy - 30, clock + i.id); } });
      }
      for (const e of shown) {
        const p = project(e.x, e.y, e.z);
        // Out of a portal: the way out, orange, up where it falls from.
        if (e.act === 'down' && e.z > 220) { const o = project(e.x, e.y, 440); sprites.push({ y: -1, draw: () => portalOut(o.sx, o.sy, clock) }); }
        const flash = now - (flashes.get(e.id) ?? -1e9) < 120;
        sprites.push({ y: e.y, shadow: { x: e.x, y: e.y, w: FOE[e.kind].w * 0.6 }, draw: () => {
          g.save(); g.translate(p.sx, p.sy); g.scale(e.f * SPRITE * (FOE[e.kind].boss ? 1.2 : 1), SPRITE * (FOE[e.kind].boss ? 1.2 : 1));
          drawFoe(g, e.kind, { act: e.act, t: e.t, clock: clock + e.id, flash });
          g.restore();
          if (furious(e)) steam(p.sx, p.sy - FOE[e.kind].h * SPRITE * 1.2 - 6, clock);
          if (!FOE[e.kind].boss && e.act !== 'dead' && e.hp < e.max) bar(p.sx - 20, p.sy - FOE[e.kind].h * SPRITE - 14 - (FOE[e.kind].fly ? 10 : 0), 40, 5, e.hp / e.max, '#ff5252');
        } });
      }
      for (const s of enemyShotsNow(now)) { const p = project(s.x, s.y, s.z); sprites.push({ y: s.y, draw: () => { g.save(); g.translate(p.sx, p.sy); drawShot(g, s.kind, s.vx, clock); g.restore(); } }); }
      // The other fighters, where their frames say, moved on since; and their shots.
      for (const o of mates) {
        if (o.frame.ar !== world.arena) continue;
        const f = fighterOfFrame(o.frame);
        const ahead = Math.min(0.1, (now - o.at) / 1000);
        const moving = f.act === 'walk' || f.act === 'air' || f.act === 'kick' || f.act === 'hurt' || f.act === 'down' || f.act === 'ko' || (f.act === 'special' && f.c === 'grinder');
        const tx = f.x + (moving ? f.vx * ahead : 0), ty = f.y + (moving ? f.vy * ahead : 0);
        o.shown = o.shown && Math.hypot(o.shown.x - tx, o.shown.y - ty) < 120 ? { x: o.shown.x + (tx - o.shown.x) * (1 - Math.exp(-dt * 18)), y: o.shown.y + (ty - o.shown.y) * (1 - Math.exp(-dt * 18)) } : { x: tx, y: ty };
        const shown = { ...f, x: o.shown.x, y: o.shown.y, t: f.t + ahead };
        sprites.push(fighterSprite(shown, opts.faceOf(o.key).name, false, clock));
        for (const s of shotsOfFrame(o.frame)) { const k = (now - o.at) / 1000; const p = project(s.x + s.vx * k, s.y + s.vy * k, s.z); sprites.push({ y: s.y, draw: () => { g.save(); g.translate(p.sx, p.sy); drawShot(g, s.kind, s.vx, clock); g.restore(); } }); }
      }
      if (fighter && playing === round.n) {
        sprites.push(fighterSprite(fighter, 'You', true, clock));
        mine = fighter;
        for (const s of myShots) { const p = project(s.x, s.y, s.z); sprites.push({ y: s.y, draw: () => { g.save(); g.translate(p.sx, p.sy); drawShot(g, s.kind, s.vx, clock); g.restore(); } }); }
      }
    }
    // Shadows first, then everyone from the back to the front.
    for (const s of sprites) if (s.shadow) { const p = project(s.shadow.x, s.shadow.y, 0); g.fillStyle = 'rgba(0,0,0,0.22)'; g.beginPath(); g.ellipse(p.sx, p.sy, s.shadow.w, s.shadow.w * 0.3, 0, 0, Math.PI * 2); g.fill(); }
    sprites.sort((a, b) => a.y - b.y);
    for (const s of sprites) s.draw();
    // My name over everything, so I find myself in a crowd.
    if (mine) { const p = project(mine.x, mine.y, mine.z); tag('You', p.sx, p.sy - tagHeight(mine), true); }
    drawEffects(now);
    // The arrow: on to the right.
    if (inRound && world.go && !isBossArena(world) && round.phase === 'play') arrow(viewW - 70, GROUND - 120, clock);
    if (inRound && round.phase === 'play' && world.go && fighter && fighter.x >= ARENA_W - EXIT_ZONE && fighter.act !== 'out') {
      const late = fighting.filter((o) => o.frame.a !== 'ko' && o.frame.x < ARENA_W - EXIT_ZONE).map((o) => opts.faceOf(o.key).name);
      const left = Math.ceil(ARROW_WAIT_S - world.waited);
      const on = left <= 15 ? ` On in ${Math.max(1, left)} s` : '';
      label(late.length ? `Waiting for ${late.join(', ')} at the arrow…${on}` : `Waiting for everyone at the arrow…${on}`, viewW / 2, GROUND - 160);
    }
    // Friends off the screen: a mark at its edge, on their side, with their name.
    if (inRound && round.phase === 'play') for (const o of fighting) {
      const x = (o.shown?.x ?? o.frame.x) - cam;
      if (x >= -10 && x <= viewW + 10) continue;
      edgeMark(opts.faceOf(o.key).name, x < 0, GROUND + (o.shown?.y ?? o.frame.y) - 70);
    }
    g.restore();
    if (inRound) drawBars(now);
    if (inRound && world.shift > 0) { g.fillStyle = `rgba(0,0,0,${Math.min(1, Math.sin((1 - world.shift / SHIFT_S) * Math.PI))})`; g.fillRect(0, 0, viewW, VIEW_H); }
  }

  const tagHeight = (f: Fighter) => SPRITE * (f.act === 'down' || f.act === 'ko' || f.act === 'out' ? 60 : f.c === 'pipe' ? 165 : 135);
  const fighterSprite = (f: Fighter, name: string, mine: boolean, clock: number) => {
    const p = project(f.x, f.y, f.z);
    return { y: f.y, shadow: { x: f.x, y: f.y, w: 22 }, draw: () => {
      if (!g) return;
      g.save();
      if (f.act === 'out') g.globalAlpha = 0.45;
      else if (f.inv > HURT_GRACE_S && Math.floor(clock * 12) % 2 === 0) g.globalAlpha = 0.4;
      g.translate(p.sx, p.sy);
      if (f.act === 'special') specialAura(f, clock);
      g.scale(f.f * SPRITE, SPRITE);
      drawFighter(g, f.c, { act: f.act, t: f.t, clock, flash: f.act === 'hurt' && f.t < 0.1 }, f.w);
      g.restore();
      if (!mine) tag(name, p.sx, p.sy - tagHeight(f), false);
    } };
  };

  /** What a special looks like while it goes on, around the fighter (at the origin, not yet turned). */
  function specialAura(f: Fighter, clock: number): void {
    if (!g) return;
    const k = f.t;
    g.save();
    if (f.c === 'zippo') {
      for (let i = 0; i < 8; i++) {
        const d = ((clock * 3 + i / 8) % 1) * 150;
        g.globalAlpha = 0.85 * (1 - d / 160);
        g.fillStyle = i % 2 ? '#ff6a00' : '#ffd23f';
        g.beginPath(); g.arc(f.f * (30 + d), -60 + Math.sin(i * 3 + clock * 20) * 10, 8 + d / 10, 0, Math.PI * 2); g.fill();
      }
    } else if (f.c === 'bong' && k > 0.25) {
      g.globalAlpha = Math.max(0, 1 - (k - 0.25) / 0.35);
      g.strokeStyle = '#7fd3ff'; g.lineWidth = 8;
      g.beginPath(); g.ellipse(0, 0, 120 * Math.min(1, (k - 0.25) * 4), 40 * Math.min(1, (k - 0.25) * 4), 0, 0, Math.PI * 2); g.stroke();
    } else if (f.c === 'shisha') {
      g.strokeStyle = '#2f9e44'; g.lineWidth = 5;
      for (let i = 0; i < 3; i++) { const a = k * 18 + (i * Math.PI * 2) / 3; g.beginPath(); g.moveTo(0, -50); g.quadraticCurveTo(Math.cos(a) * 60, -60, Math.cos(a) * 100, -40 + Math.sin(a) * 12); g.stroke(); }
    } else if (f.c === 'grinder') {
      g.strokeStyle = 'rgba(76,175,80,0.6)'; g.lineWidth = 4;
      for (let i = 0; i < 3; i++) { g.beginPath(); g.arc(0, -50, 34 + i * 8, clock * 20 + i, clock * 20 + i + 2); g.stroke(); }
    } else if (f.c === 'joint' || f.c === 'vape') {
      g.fillStyle = 'rgba(210,210,220,0.6)';
      for (let i = 0; i < 6; i++) { g.beginPath(); g.arc(Math.cos(i) * 40 * (1 + k), -40 + Math.sin(i * 2) * 20, 20 + k * 30, 0, Math.PI * 2); g.fill(); }
    }
    g.restore();
  }

  function drawEffects(now: number): void {
    if (!g) return;
    for (let i = effects.length - 1; i >= 0; i--) {
      const e = effects[i]!;
      const age = (now - e.at) / 1000;
      const life = e.kind === 'pow' ? 0.6 : e.kind === 'puff' ? 1.6 : e.kind === 'heal' ? 0.9 : 0.7;
      if (age > life) { effects.splice(i, 1); continue; }
      const k = age / life;
      const p = project(e.x, e.y, e.z);
      g.save();
      g.translate(p.sx, p.sy);
      if (e.kind === 'pow' || e.kind === 'portal') { g.translate(0, -k * 20); drawPow(g, e.text ?? 'POW!', e.colour ?? '#ff4f4f', k); }
      if (e.kind === 'portal') { g.strokeStyle = '#29b6f6'; g.lineWidth = 4; g.beginPath(); g.ellipse(0, 0, 30 * (1 - k), 12 * (1 - k), 0, 0, Math.PI * 2); g.stroke(); }
      if (e.kind === 'burst') {
        const r = (e.r ?? 80) * (0.4 + k * 0.8);
        g.globalAlpha = 1 - k;
        g.fillStyle = '#ff9800'; g.beginPath(); g.ellipse(0, -10, r, r * 0.55, 0, 0, Math.PI * 2); g.fill();
        g.fillStyle = '#ffd23f'; g.beginPath(); g.ellipse(0, -14, r * 0.6, r * 0.33, 0, 0, Math.PI * 2); g.fill();
        if (k < 0.5) drawPow(g, 'KABOOM!', '#ff3b3b', k * 1.6);
      }
      if (e.kind === 'puff') {
        g.globalAlpha = 0.6 * (1 - k);
        g.fillStyle = '#d6d3da';
        const r = e.r ?? 80;
        for (let j = 0; j < 7; j++) { g.beginPath(); g.ellipse(Math.cos(j) * r * (0.4 + k * 0.6), -e.z - 20 + Math.sin(j * 1.7) * 18 - k * 20, 26 + k * 22, 18 + k * 14, 0, 0, Math.PI * 2); g.fill(); }
      }
      if (e.kind === 'heal') {
        g.globalAlpha = 1 - k;
        g.font = '900 22px system-ui, sans-serif'; g.textAlign = 'center'; g.fillStyle = '#2ecc71'; g.strokeStyle = '#0b3d1f'; g.lineWidth = 4;
        for (const dx of [-20, 0, 20]) { g.strokeText('+', dx, -e.z - k * 40); g.fillText('+', dx, -e.z - k * 40); }
      }
      g.restore();
    }
  }

  function bar(x: number, y: number, w: number, h: number, k: number, colour: string): void {
    if (!g) return;
    g.fillStyle = '#23161c'; g.fillRect(x - 1.5, y - 1.5, w + 3, h + 3);
    g.fillStyle = '#4a3a40'; g.fillRect(x, y, w, h);
    g.fillStyle = colour; g.fillRect(x, y, w * Math.max(0, Math.min(1, k)), h);
  }
  function tag(text: string, x: number, y: number, mine: boolean): void {
    if (!g) return;
    g.font = '800 12px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    const w = Math.min(120, g.measureText(text).width + 14);
    g.fillStyle = mine ? 'rgba(255,196,0,0.95)' : 'rgba(20,14,22,0.7)';
    g.beginPath(); g.roundRect(x - w / 2, y - 9, w, 18, 9); g.fill();
    g.fillStyle = mine ? '#1a1300' : '#fff';
    g.fillText(text, x, y + 0.5, 110);
  }
  /** Where a boss's own move will land, on the ground, while it winds it up: out of there, or over it. */
  function danger(e: Foe, clock: number): void {
    if (!g) return;
    const k = Math.min(1, e.t / 0.9);
    g.save();
    g.globalAlpha = 0.25 + 0.35 * k + 0.15 * Math.sin(clock * 30);
    g.fillStyle = '#ff3b3b';
    g.strokeStyle = '#ffd23f';
    g.lineWidth = 3;
    g.setLineDash([10, 8]);
    const at = (x: number, y: number) => project(x, Math.max(0, Math.min(DEPTH, y)), 0);
    g.beginPath();
    if (e.kind === 'janitor') {
      // The mop's sweep: ahead of it, low.
      const pts = [at(e.x, e.y - 60), at(e.x + e.f * 190, e.y - 60), at(e.x + e.f * 190, e.y + 60), at(e.x, e.y + 60)];
      pts.forEach((p, i) => (i ? g!.lineTo(p.sx, p.sy) : g!.moveTo(p.sx, p.sy)));
      g.closePath();
    } else if (e.kind === 'lung') {
      // The gust: all round.
      for (let i = 0; i <= 32; i++) { const a = (i / 32) * Math.PI * 2; const p = at(e.x + Math.cos(a) * 190, e.y + (Math.sin(a) * 190) / 1.6); if (i) g.lineTo(p.sx, p.sy); else g.moveTo(p.sx, p.sy); }
    } else {
      // The foam: four lanes, fanning out ahead.
      // From its nozzle (40 ahead) as far as the foam goes (`range` 330 of flight, at 360 ahead and `vy` across).
      const o = at(e.x + e.f * 40, e.y);
      for (const vy of [-110, -40, 40, 110]) { const k = 330 / Math.hypot(360, vy); const p = at(e.x + e.f * (40 + 360 * k), e.y + vy * k); g.moveTo(o.sx, o.sy); g.lineTo(p.sx, p.sy); }
      g.stroke();
      g.restore();
      return;
    }
    g.fill();
    g.stroke();
    g.restore();
  }
  /** A furious boss: steam out of its ears. */
  function steam(x: number, y: number, clock: number): void {
    if (!g) return;
    g.save();
    g.fillStyle = 'rgba(255,255,255,0.8)';
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) {
      const k = (clock * 1.6 + i / 3) % 1;
      g.globalAlpha = 0.85 * (1 - k);
      g.beginPath(); g.arc(x + s * (22 + k * 18), y - k * 26, 5 + k * 8, 0, Math.PI * 2); g.fill();
    }
    g.restore();
  }
  /** Where a portal lets a foe out: an orange ring in the sky. */
  function portalOut(x: number, y: number, clock: number): void {
    if (!g) return;
    g.save();
    g.lineWidth = 6;
    g.strokeStyle = '#ff9800';
    g.shadowColor = '#ffb74d'; g.shadowBlur = 12;
    g.beginPath(); g.ellipse(x, y, 34 + Math.sin(clock * 12) * 2, 12, 0, 0, Math.PI * 2); g.stroke();
    g.restore();
  }
  /** A friend off the screen: a mark at its edge pointing their way, with their name. */
  function edgeMark(name: string, left: boolean, y: number): void {
    if (!g) return;
    const x = left ? 16 : viewW - 16, cy = Math.max(30, Math.min(VIEW_H - 20, y));
    g.save();
    g.fillStyle = 'rgba(255,210,63,0.9)';
    g.beginPath(); g.moveTo(x + (left ? -10 : 10), cy); g.lineTo(x + (left ? 6 : -6), cy - 10); g.lineTo(x + (left ? 6 : -6), cy + 10); g.closePath(); g.fill();
    g.font = '800 11px system-ui, sans-serif'; g.textBaseline = 'middle'; g.textAlign = left ? 'left' : 'right';
    g.fillStyle = 'rgba(20,14,22,0.75)';
    const w = Math.min(90, g.measureText(name).width) + 10;
    g.beginPath(); g.roundRect(left ? x + 8 : x - 8 - w, cy - 9, w, 18, 9); g.fill();
    g.fillStyle = '#fff'; g.fillText(name, left ? x + 13 : x - 13, cy + 0.5, 80);
    g.restore();
  }
  function label(text: string, x: number, y: number): void {
    if (!g) return;
    g.font = '800 14px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    const w = g.measureText(text).width + 20;
    g.fillStyle = 'rgba(20,14,22,0.75)'; g.beginPath(); g.roundRect(x - w / 2, y - 12, w, 24, 12); g.fill();
    g.fillStyle = '#fff'; g.fillText(text, x, y + 1);
  }
  function glint(x: number, y: number, t: number): void {
    if (!g) return;
    const k = (t * 1.5) % 1;
    if (k > 0.4) return;
    g.save(); g.globalAlpha = 1 - k / 0.4; g.fillStyle = '#fff';
    g.beginPath(); for (let i = 0; i < 8; i++) { const r = i % 2 ? 2 : 8; g.lineTo(x + Math.cos((i * Math.PI) / 4) * r, y + Math.sin((i * Math.PI) / 4) * r); } g.fill(); g.restore();
  }
  function arrow(x: number, y: number, clock: number): void {
    if (!g || Math.floor(clock * 3) % 2 === 1) return;
    g.save(); g.translate(x + Math.sin(clock * 8) * 6, y);
    g.beginPath(); g.moveTo(-40, -16); g.lineTo(6, -16); g.lineTo(6, -34); g.lineTo(44, 0); g.lineTo(6, 34); g.lineTo(6, 16); g.lineTo(-40, 16); g.closePath();
    g.fillStyle = '#ffd23f'; g.fill(); g.lineWidth = 5; g.strokeStyle = '#23161c'; g.stroke();
    g.font = '900 18px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#23161c'; g.fillText('GO', -12, 1);
    g.restore();
  }

  /** Everyone's bars along the top: me first; the boss's along the bottom; the stage and how many foes are down. */
  function drawBars(now: number): void {
    if (!g) return;
    const list: { name: string; f: Fighter; mine: boolean }[] = [];
    if (fighter && playing === round.n) list.push({ name: 'You', f: fighter, mine: true });
    for (const o of heard(now)) if (o.frame.r === round.n) list.push({ name: opts.faceOf(o.key).name, f: fighterOfFrame(o.frame), mine: false });
    const per = viewW < 640 ? 2 : 4;
    const w = Math.min(190, (viewW - 16) / per - 8);
    list.slice(0, 8).forEach((p, i) => {
      const x = 8 + (i % per) * (w + 8), y = 8 + Math.floor(i / per) * 46;
      g.fillStyle = p.mine ? 'rgba(255,196,0,0.88)' : 'rgba(20,14,22,0.68)';
      g.beginPath(); g.roundRect(x, y, w, 40, 8); g.fill();
      g.fillStyle = p.mine ? '#1a1300' : '#fff';
      g.font = '800 11px system-ui, sans-serif'; g.textAlign = 'left'; g.textBaseline = 'middle';
      g.fillText(`${p.name} · ${FIGHTER[p.f.c].name}`, x + 6, y + 9, w - 50);
      g.textAlign = 'right';
      g.fillText(p.f.act === 'out' ? '💀' : '❤️'.repeat(Math.max(0, Math.min(LIVES, p.f.lives))), x + w - 5, y + 9);
      bar(x + 6, y + 18, w - 12, 7, p.f.hp / FIGHTER[p.f.c].hp, p.f.hp / FIGHTER[p.f.c].hp > 0.35 ? '#4caf50' : '#ff5252');
      bar(x + 6, y + 30, (w - 12) * (p.f.w ? 0.55 : 1), 4, p.f.mp / MP_MAX, p.f.mp >= FIGHTER[p.f.c].special.mp ? '#40c4ff' : '#1e6fa8');
      if (p.f.w) { g.fillStyle = p.mine ? '#1a1300' : '#fff'; g.textAlign = 'right'; g.font = '800 10px system-ui, sans-serif'; g.fillText(`${ITEM[p.f.w].name} ×${p.f.am}`, x + w - 5, y + 33, (w - 12) * 0.45); }
    });
    const boss = world.foes.find((e) => FOE[e.kind].boss);
    if (boss) {
      const bw = Math.min(420, viewW - 40), x = (viewW - bw) / 2, y = VIEW_H - 30;
      g.fillStyle = 'rgba(20,14,22,0.75)'; g.beginPath(); g.roundRect(x - 8, y - 18, bw + 16, 34, 8); g.fill();
      g.fillStyle = '#fff'; g.font = '900 12px system-ui, sans-serif'; g.textAlign = 'left'; g.textBaseline = 'middle';
      g.fillText(`👑 ${FOE[boss.kind].name}`, x, y - 8);
      bar(x, y + 2, bw, 8, boss.hp / boss.max, '#e040fb');
    }
    // The stage, the arena, the foes down.
    const where = `${STAGES[world.stage]!.name} · ${world.arena + 1}/${ARENAS}${isBossArena(world) ? '' : ` · 👊 ${Math.min(world.kills, world.quota)}/${world.quota}`}`;
    g.font = '800 11px system-ui, sans-serif'; g.textAlign = 'right'; g.textBaseline = 'middle';
    const ww = g.measureText(where).width + 16;
    const y = 8 + Math.ceil(Math.min(8, list.length) / per) * 46 + 4;
    g.fillStyle = 'rgba(255,255,255,0.85)'; g.beginPath(); g.roundRect(viewW - 8 - ww, y, ww, 20, 10); g.fill();
    g.fillStyle = '#23161c'; g.fillText(where, viewW - 16, y + 10.5);
  }

  /** The picking screen, the round's word and what the buttons say, in the DOM. */
  let selectKey = '';
  function refreshSelect(): void {
    const now = performance.now();
    const inIt = fighter !== null && playing === round.n;
    // A round's end shows the scene a while first, the banner over it (OVER_SHOW_MS).
    const show = round.phase === 'wait' || (round.phase === 'count' && inIt) || (!inIt && round.phase === 'play') || (round.phase === 'over' && now - round.since >= OVER_SHOW_MS);
    const mates = heard(now);
    const picks = [{ name: 'You', c: pick, ready: go === round.n }, ...mates.map((o) => ({ name: opts.faceOf(o.key).name, c: o.frame.c, ready: o.frame.go === round.n }))];
    const wins = Object.entries(round.wins).filter(([, n]) => n > 0).map(([who, n]) => `${nameOf(who)} ${'🏆'.repeat(Math.min(n, 5))}${n > 5 ? ` ${n}` : ''}`).join(' · ');
    const counting = round.phase === 'count' ? Math.max(1, Math.ceil((COUNT_MS - (now - round.since)) / 1000)) : 0;
    const kos = Object.entries(world.n === round.n ? world.kos : {}).sort((a, b) => b[1] - a[1]).map(([who, n]) => `${nameOf(who)}: ${n} KO`).join(' · ');
    const key = JSON.stringify([show, round.phase, round.n, round.players.length, pick, go, picks, wins, counting, kos, touchMode, world.outcome]);
    if (key === selectKey) return;
    selectKey = key;
    // A card picked from the keyboard keeps the focus: hidden with it, the keys go back to the game.
    if (!show && select.contains(document.activeElement)) host.focus({ preventScroll: true });
    select.hidden = !show;
    select.dataset['phase'] = round.phase;
    for (const [c, b] of cards) { b.setAttribute('aria-checked', String(c === pick)); b.classList.toggle('on', c === pick); }
    const d = FIGHTER[pick];
    info.replaceChildren();
    const h = document.createElement('b');
    h.textContent = `${d.name}, ${d.what.charAt(0).toLowerCase()}${d.what.slice(1)}`;
    const sp = document.createElement('span');
    sp.textContent = `✨ ${d.special.name}: ${d.special.blurb}.`;
    const st = document.createElement('span');
    st.className = 'brawl-stats';
    st.textContent = `❤️ ${d.hp} · 👟 ${Math.round(d.speed / 10)} · 👊 ${d.punch}`;
    info.append(h, sp, st);
    crew.textContent = [picks.map((p) => `${p.name}: ${FIGHTER[p.c].name}${p.ready ? ' ✔' : ''}`).join(' · '), wins && `Stages cleared: ${wins}`].filter(Boolean).join('\n');
    if (round.phase === 'over') {
      // The round frame may come before the world frame that says how it went.
      const outcome = world.n === round.n ? world.outcome : 0;
      title.textContent = outcome === 1 ? 'Stage cleared! 🏆' : outcome === 2 ? 'Game over 💀' : 'The stage is over';
      crew.textContent = [kos || 'No foes down.', wins && `Stages cleared: ${wins}`].filter(Boolean).join('\n');
      startButton.hidden = true;
    } else if (round.phase === 'count') {
      title.textContent = `Get ready… ${counting}`;
      startButton.hidden = true;
    } else if (round.phase === 'play') {
      const full = round.players.length >= MAX_FIGHTERS;
      title.textContent = full ? `A fight goes on, ${MAX_FIGHTERS} in it: the most there can be` : 'A fight goes on';
      startButton.hidden = full;
      startButton.textContent = go === round.n ? 'Jumping in…' : 'Jump in!';
      startButton.disabled = go === round.n;
    } else {
      title.textContent = 'Puff Puff Pow';
      startButton.hidden = false;
      startButton.textContent = go === round.n ? 'Starting…' : 'Start!';
      startButton.disabled = go === round.n;
    }
    grid.hidden = round.phase === 'over';
    info.hidden = round.phase === 'over';
    keysHelp.textContent = touchMode ? 'Left thumb: move · 👊 hit / pick up · ⤴ jump · ✨ special' : 'Move: arrows or WASD · Hit / pick up: J · Jump: K · Special: L';
  }

  function updateHud(now: number): void {
    if (round.phase === 'count' || round.phase === 'wait' || round.phase === 'over') refreshSelect();
    const text = banners && now < banners.until ? banners.text : '';
    if (banner.textContent !== text) banner.textContent = text;
    banner.classList.toggle('big', !!banners?.big && now < banners.until);
    const t = now < toastUntil ? toastText : '';
    if (toast.textContent !== t) toast.textContent = t;
    const live = fighter !== null && playing === round.n && round.phase === 'play';
    // Hidden under a finger, a button gets no pointerup: nothing held once the pad goes.
    if (!live && !pad.hidden) { padHeld.clear(); for (const b of [hitButton, jumpButton, specialButton]) b.classList.remove('on'); }
    pad.hidden = !live;
    if (live && fighter) {
      specialButton.classList.toggle('ready', fighter.mp >= FIGHTER[fighter.c].special.mp);
      hitButton.textContent = fighter.w ? '🔫' : '👊';
    }
  }

  let frame = 0;
  let lastJoinCheck = 0;
  const loop = () => {
    frame = requestAnimationFrame(loop);
    // The same clock as the ticker's (a frame's own time can be before the ticker's last step).
    const now = performance.now();
    step(now);
    draw(now);
    updateHud(now);
    if (now - lastJoinCheck > 300) { lastJoinCheck = now; refreshSelect(); }
  };
  frame = requestAnimationFrame(loop);
  // A hidden tab draws nothing, but its fighter and its world still go on and are still sent.
  const ticker = setInterval(() => { const now = performance.now(); if (now - last > 200) { step(now); updateHud(now); } }, 200);
  host.focus({ preventScroll: true });
  refreshSelect();

  if (exposeHooks) {
    const w = window as unknown as Record<string, unknown>;
    w['__daveGame'] = (): BrawlView => {
      const now = performance.now();
      return {
        game: 'brawl', phase: round.phase, round: round.n, leader, leading, playing: fighter !== null && playing === round.n, connected: links.connected().length, pick, go,
        me: { arena: myArena, c: fighter?.c ?? pick, x: fighter?.x ?? 0, y: fighter?.y ?? 0, z: fighter?.z ?? 0, act: fighter?.act ?? 'idle', hp: fighter?.hp ?? 0, mp: fighter?.mp ?? 0, lives: fighter?.lives ?? 0, w: fighter?.w ?? null, am: fighter?.am ?? 0, shots: myShots.length },
        others: heard(now).map((o) => ({ key: o.key, c: o.frame.c, x: o.frame.x, y: o.frame.y, act: o.frame.a, hp: o.frame.hp, w: o.frame.w, shots: o.frame.s.length })),
        world: {
          stage: world.stage, arena: world.arena, kills: world.kills, quota: world.quota, go: world.go, outcome: world.outcome,
          foes: world.foes.map((e) => ({ id: e.id, kind: e.kind, x: e.x, y: e.y, hp: e.hp, act: e.act })), items: world.items.map((i) => ({ id: i.id, kind: i.kind, x: i.x, y: i.y })), kos: { ...world.kos },
        },
        wins: { ...round.wins },
      };
    };
    // For the suite, on the leader's app: no foe or item comes by itself; a foe or an item here; the arrow after so many;
    // straight to the boss, with so much left in it. Anywhere: my fighter here, facing right; my special ready.
    w['__daveBrawl'] = {
      calm: (on = true) => { calm = on; if (on) world = { ...world, foes: [], spawnIn: 5, dropIn: 5 }; },
      spawn: (kind: FoeKind, x: number, y: number, hp?: number) => {
        const def = FOE[kind], max = hp ?? def.hp;
        world = { ...world, spawned: world.spawned + 1, foes: [...world.foes, { id: world.nextId, kind, x, y, z: def.fly ?? 0, vx: 0, vy: 0, vz: 0, f: -1, hp: max, max, act: 'rest', t: 0, stun: 0, rest: 3, big: 30, drop: 0 }], nextId: world.nextId + 1 };
        return world.nextId - 1;
      },
      item: (kind: ItemKind, x: number, y: number) => { world = { ...world, items: [...world.items, { id: world.nextId, kind, x, y, z: 0 }], nextId: world.nextId + 1 }; return world.nextId - 1; },
      quota: (n: number) => { world = { ...world, quota: n }; },
      boss: (hp: number, x = 400) => {
        const kind = STAGES[world.stage]!.boss;
        world = { ...world, arena: ARENAS - 1, go: false, kills: 0, spawned: 1, shift: 0, items: [], shots: [], strikes: [], foes: [{ id: world.nextId, kind, x, y: DEPTH / 2, z: 0, vx: 0, vy: 0, vz: 0, f: -1, hp, max: FOE[kind].hp, act: 'rest', t: 0, stun: 0, rest: 3, big: 30, drop: 0 }], nextId: world.nextId + 1 };
      },
      place: (x: number, y: number) => { if (fighter) fighter = { ...fighter, x, y, z: 0, vx: 0, vy: 0, vz: 0, f: 1 }; },
      mp: (v: number) => { if (fighter) fighter = { ...fighter, mp: v }; },
    };
  }

  return () => {
    closed = true;
    cancelAnimationFrame(frame);
    clearInterval(ticker);
    offFrames();
    sizer.disconnect();
    host.removeEventListener('keydown', onKeyDown);
    host.removeEventListener('keyup', onKeyUp);
    host.removeEventListener('focusout', onBlur);
    host.removeEventListener('pointerdown', onPointerDown);
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('pointerup', onPointerUp);
    window.removeEventListener('pointercancel', onPointerUp);
    canvas.remove(); hud.remove(); pad.remove(); select.remove();
    host.classList.remove('brawl', 'brawl-touch', 'brawl-below');
    if (exposeHooks) for (const hook of ['__daveGame', '__daveBrawl']) delete (window as unknown as Record<string, unknown>)[hook];
  };
}

/** A short tone through the cues' audio (client/sound.ts): a shot, a pickup, the arrow. It falls to `fall` of its pitch. */
function tone(freq: number, seconds: number, type: OscillatorType, loud: number, fall = 0.6): void {
  const c = cueAudio(seconds + 0.05);
  if (!c) return;
  const t = c.currentTime;
  const osc = c.createOscillator();
  const gain = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  osc.frequency.exponentialRampToValueAtTime(freq * fall, t + seconds);
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(loud, t + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + seconds);
  osc.connect(gain).connect(c.destination);
  osc.start(t);
  osc.stop(t + seconds + 0.02);
}

