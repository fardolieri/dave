// Puff Puff Pow: a beat 'em up the call plays together (core/game.ts, ADR 0014). Everyone picks a fighter, all nine of
// them smoking goods with fists (a pack of cigarettes, a bong, a lighter …), each with a special of their own, and the
// friends fight their way from left to right through a stage's arenas: so many foes down in one, and an arrow shows on
// its right, and once everyone still standing walks over there the next arena comes. The last holds the stage's boss;
// down with it, the stage is cleared. Weapons fall in from the sky now and then. A round is one stage, three to four
// minutes (test/brawl.test.ts plays it with bots).
//
// Who does what (client/brawl.ts): every app moves its own fighter and its shots, and works out what they hit, as it
// sees the foes; its hits go to the leader in its frames (`FighterFrame`, `hs`). The leader (core/rounds.ts) runs the
// round and the world: the foes, what lies on the ground, the foes' shots, the arenas (`World`, `stepWorld`), and sends it
// ten times a second; a foe's blow (`Strike`) goes out in it, and every app judges whether it hit its own fighter. Each
// app trusts itself: friends only, and nothing is at stake. Runtime-neutral: plain data only.
import { MAX_PLAYERS, frameFields, isWho, num, parseRoundFrame, type Round, type RoundFrame } from './rounds';

export { firstRound, leaderOf, roundFrame, roundOf, whoOf, type Round } from './rounds';

// The world. x runs left to right along an arena, y from its back (0) to its front (DEPTH), z up from the ground.

/** How wide an arena is, and how deep its ground. A screen shows some 560 to 800 of its width. */
export const ARENA_W = 1100;
export const DEPTH = 190;
export const GRAVITY = 1900;
/** The arenas of a stage, the last its boss's. */
export const ARENAS = 4;
/** How near the right edge everyone still standing must be, with the arrow up, for the next arena. */
export const EXIT_ZONE = 90;
/** How long the screen takes to go over to the next arena (s). */
export const SHIFT_S = 1.2;
/** How long those at the arrow wait for the rest (one gone from the keyboard, say) before all go on to the next arena (s). */
export const ARROW_WAIT_S = 25;
export const COUNT_MS = 3000;
export const OVER_MS = 9000;
/** Lives a fighter has in a round; back after RESPAWN_S, blinking (can't be hit) for BLINK_S. */
export const LIVES = 3;
export const RESPAWN_S = 2.5;
export const BLINK_S = 2;
/** Out of reach after a hurt (s): shorter than any blink, so it does not show. */
export const HURT_GRACE_S = 0.3;
export const MP_MAX = 100;
export const MP_REGEN = 6;
/** Puff for every hit landed: a fighter who keeps at it has the special sooner. */
export const HIT_MP = 3;
/** The most foes on the ground at once, whatever the crowd; the most shots and blows a frame carries. */
export const MAX_FOES = 9;
const MAX_SHOTS = 14;
const MAX_ITEMS = 6;
/** Hits a fighter's frame carries, the newest: a Flame Jet through a full crowd deals some 45 within HIT_KEEP_MS. */
const MAX_HITS = 56;
/** How long a foe's blow is kept in the world, so every app hears of it though a frame or two is lost (s). */
const STRIKE_KEEP_S = 0.6;
/** How long a player's hits and pickups are kept in their frames, for the same reason (ms). */
export const HIT_KEEP_MS = 600;

// The fighters.

export const FIGHTERS = ['pack', 'bong', 'zippo', 'joint', 'grinder', 'ashtray', 'pipe', 'shisha', 'vape'] as const;
export type FighterId = (typeof FIGHTERS)[number];
export const isFighter = (v: unknown): v is FighterId => typeof v === 'string' && (FIGHTERS as readonly string[]).includes(v);

export type FighterDef = {
  name: string;
  /** What they are, in a few words. */
  what: string;
  hp: number;
  /** Walking speed, along x (y goes at two thirds of it). */
  speed: number;
  /** A punch's damage, and how far it reaches. */
  punch: number;
  reach: number;
  special: { name: string; blurb: string; mp: number; s: number };
};

export const FIGHTER: Record<FighterId, FighterDef> = {
  pack: { name: 'Packo', what: 'A pack of cigarettes with a short fuse', hp: 155, speed: 190, punch: 12, reach: 58, special: { name: 'Chain Smoke', blurb: 'Flicks three lit cigarettes in a fan', mp: 30, s: 0.45 } },
  bong: { name: 'Bongzilla', what: 'A glass bong, slow and enormous', hp: 165, speed: 150, punch: 14, reach: 62, special: { name: 'Bubble Quake', blurb: 'A bubbling shockwave knocks down everyone around', mp: 45, s: 0.6 } },
  zippo: { name: 'Flint', what: 'A lighter, quick to flare up', hp: 135, speed: 215, punch: 10, reach: 54, special: { name: 'Flame Jet', blurb: 'Breathes fire ahead, again and again', mp: 35, s: 0.9 } },
  joint: { name: 'Jay Doobie', what: 'A joint, laid back and fast', hp: 130, speed: 230, punch: 11, reach: 52, special: { name: 'Hotbox', blurb: 'A cloud that leaves every foe in it dazed', mp: 40, s: 0.5 } },
  grinder: { name: 'Grindy', what: 'A herb grinder, all teeth', hp: 140, speed: 185, punch: 12, reach: 54, special: { name: 'Grind Spin', blurb: 'Spins forward, shredding through a crowd', mp: 35, s: 0.65 } },
  ashtray: { name: 'Ashley', what: 'An ashtray with nothing left to lose', hp: 150, speed: 160, punch: 13, reach: 60, special: { name: 'Butt Stomp', blurb: 'Leaps up and lands on them in a cloud of ash', mp: 45, s: 1.5 } },
  pipe: { name: 'Professor Pipe', what: 'A tobacco pipe with a monocle', hp: 150, speed: 175, punch: 14, reach: 70, special: { name: 'Smoke Ring', blurb: 'A great ring that sails through every foe', mp: 30, s: 0.45 } },
  shisha: { name: 'Sultan Shisha', what: 'A hookah with hoses to spare', hp: 135, speed: 170, punch: 11, reach: 66, special: { name: 'Hose Whirl', blurb: 'Whips all round, and heals friends nearby', mp: 50, s: 0.6 } },
  vape: { name: 'Cloud Chad', what: 'A vape pen, always first in line', hp: 115, speed: 220, punch: 10, reach: 54, special: { name: 'Cloud Hop', blurb: 'Vanishes into vapour, and hits the nearest foe from behind', mp: 30, s: 0.5 } },
};

/** A fighter of its own for every player to start with, from their key. */
export function fighterOf(who: string): FighterId {
  let h = 7;
  for (let i = 0; i < who.length; i++) h = (h * 31 + who.charCodeAt(i)) >>> 0;
  return FIGHTERS[h % FIGHTERS.length]!;
}

// The weapons that fall in, and the munchies that heal.

export const ITEMS = ['pistol', 'rocket', 'stars', 'portal', 'bat', 'lamp', 'blower', 'munchies'] as const;
export type ItemKind = (typeof ITEMS)[number];
export type ItemDef = { name: string; ammo: number; /** How long using it takes (s). */ use: number; weight: number };
export const ITEM: Record<ItemKind, ItemDef> = {
  pistol: { name: 'Pistol', ammo: 12, use: 0.22, weight: 3 },
  rocket: { name: 'Rocket Launcher', ammo: 3, use: 0.5, weight: 2 },
  stars: { name: 'Throwing Stars', ammo: 10, use: 0.2, weight: 3 },
  portal: { name: 'Portal Gun', ammo: 4, use: 0.4, weight: 2 },
  bat: { name: 'Baseball Bat', ammo: 14, use: 0.34, weight: 3 },
  lamp: { name: 'Lava Lamp', ammo: 2, use: 0.4, weight: 2 },
  blower: { name: 'Leaf Blower', ammo: 8, use: 0.45, weight: 2 },
  munchies: { name: 'Munchies', ammo: 0, use: 0, weight: 3 },
};
export type Weapon = Exclude<ItemKind, 'munchies'>;
const HEAL_MUNCHIES = 45;

// The foes.

export const FOES = ['jogger', 'patch', 'detector', 'foamer', 'janitor', 'officer', 'lung', 'monitor', 'watch', 'purifier'] as const;
export type FoeKind = (typeof FOES)[number];
export type FoeDef = {
  name: string;
  hp: number;
  speed: number;
  /** A blow: how far it reaches, how much it takes, how long the foe winds up for it (s), and rests between (s). */
  reach: number;
  dmg: number;
  wind: number;
  rest: number;
  /** How wide and tall it is, to be hit. */
  w: number;
  h: number;
  /** How high it hovers (a smoke detector flies). */
  fly?: number;
  /** A foe that keeps its distance and shoots instead: how far off it stands, and what it shoots. */
  shoots?: { range: number; shot: ShotKind; speed: number };
  boss?: true;
  /** A boss's own move, every so often (s): a wide sweep, a spray, a gust. */
  big?: { every: number };
};
export const FOE: Record<FoeKind, FoeDef> = {
  jogger: { name: 'Fitness Freak', hp: 44, speed: 150, reach: 46, dmg: 9, wind: 0.45, rest: 1.3, w: 40, h: 92 },
  patch: { name: 'Nicotine Patch', hp: 70, speed: 95, reach: 50, dmg: 13, wind: 0.6, rest: 1.6, w: 52, h: 70 },
  detector: { name: 'Smoke Detector', hp: 34, speed: 125, reach: 0, dmg: 9, wind: 0.7, rest: 3.0, w: 46, h: 34, fly: 70, shoots: { range: 260, shot: 'beep', speed: 380 } },
  foamer: { name: 'Fire Extinguisher', hp: 60, speed: 105, reach: 0, dmg: 11, wind: 0.7, rest: 3.2, w: 40, h: 80, shoots: { range: 200, shot: 'foam', speed: 330 } },
  janitor: { name: 'Janitor Moppins', hp: 900, speed: 115, reach: 92, dmg: 11, wind: 0.65, rest: 1.7, w: 76, h: 150, boss: true, big: { every: 7 } },
  officer: { name: 'Officer Buzzkill', hp: 850, speed: 125, reach: 70, dmg: 12, wind: 0.55, rest: 1.6, w: 70, h: 150, boss: true, big: { every: 6 }, shoots: { range: 300, shot: 'foam', speed: 380 } },
  lung: { name: 'Dr. Lung', hp: 850, speed: 105, reach: 84, dmg: 9, wind: 0.75, rest: 2.1, w: 110, h: 130, boss: true, big: { every: 10 } },
  // One of each stage's own: quick little ones in the schoolyard, long arms downtown, a heavy one at the clinic.
  monitor: { name: 'Hall Monitor', hp: 30, speed: 180, reach: 40, dmg: 7, wind: 0.35, rest: 1.1, w: 34, h: 74 },
  watch: { name: 'Neighbourhood Watch', hp: 58, speed: 115, reach: 66, dmg: 11, wind: 0.55, rest: 1.5, w: 44, h: 100 },
  purifier: { name: 'Air Purifier', hp: 110, speed: 72, reach: 54, dmg: 14, wind: 0.8, rest: 2.0, w: 58, h: 84 },
};

// The stages: one a round, in turn.

export type StageDef = { name: string; boss: FoeKind; foes: FoeKind[] };
export const STAGES: StageDef[] = [
  { name: 'The Smoking Corner', boss: 'janitor', foes: ['jogger', 'monitor', 'monitor', 'patch', 'detector'] },
  { name: 'Downtown After Dark', boss: 'officer', foes: ['jogger', 'watch', 'watch', 'patch', 'foamer', 'detector'] },
  { name: 'The Fresh Air Clinic', boss: 'lung', foes: ['patch', 'foamer', 'detector', 'jogger', 'purifier'] },
];
export const stageOf = (n: number): number => (Math.max(1, n) - 1) % STAGES.length;
/**
 * The stage a round plays, by the stages its players have cleared (the most of any of them): one lost is played again,
 * and after the third the first comes round again.
 */
export const stageFor = (players: readonly string[], wins: Readonly<Record<string, number>>): number => Math.max(0, ...players.map((p) => wins[p] ?? 0)) % STAGES.length;
/** The lap a round plays: once all three are cleared, round they come again, tougher (`lapHarder`). */
export const lapFor = (players: readonly string[], wins: Readonly<Record<string, number>>): number => Math.min(9, Math.floor(Math.max(0, ...players.map((p) => wins[p] ?? 0)) / STAGES.length));
/** How much more foes take and deal on a later lap. */
export const lapHarder = (lap: number, deals: boolean): number => 1 + (deals ? 0.15 : 0.3) * lap;

/** Foes to put down in an arena before its arrow shows, by how many play. */
export const quotaOf = (arena: number, players: number): number => (arena >= ARENAS - 1 ? 0 : [8, 9, 11][arena]! + 3 * Math.max(0, Math.min(players, 6) - 1));
/** How much more a foe can take, by how many play: a crowd hits harder. */
export const toughness = (players: number, boss: boolean): number => 1 + (boss ? 0.5 : 0.3) * Math.max(0, Math.min(players, 6) - 1);
/** How hard the foes' blows land, by how many play: one alone has nobody to cover them. */
export const harmOf = (players: number): number => (players <= 1 ? 0.65 : 0.75 + 0.1 * (Math.min(players, 4) - 1));
/** The most foes on the ground at once in an arena, by how many play. */
export const crowdOf = (players: number): number => Math.min(MAX_FOES - 2, 2 + Math.max(1, players));

// What moves: shots, fighters, foes.

export const SHOTS = ['bullet', 'rocket', 'star', 'portal', 'lamp', 'cig', 'ring', 'beep', 'foam'] as const;
export type ShotKind = (typeof SHOTS)[number];
/** What a shot does to who it hits. */
type ShotDef = { dmg: number; kx: number; down: boolean; pierce: number; range: number; /** An area it bursts into, when it hits or lands. */ burst?: number; gravity?: true; /** A foe's: a fighter jumps over it. */ foe?: true };
const SHOT: Record<ShotKind, ShotDef> = {
  bullet: { dmg: 12, kx: 140, down: false, pierce: 1, range: 720 },
  rocket: { dmg: 40, kx: 420, down: true, pierce: 1, range: 900, burst: 95 },
  star: { dmg: 11, kx: 90, down: false, pierce: 3, range: 760 },
  portal: { dmg: 34, kx: 1, down: true, pierce: 1, range: 800 },
  lamp: { dmg: 32, kx: 300, down: true, pierce: 1, range: 900, burst: 85, gravity: true },
  cig: { dmg: 14, kx: 160, down: false, pierce: 1, range: 520 },
  ring: { dmg: 26, kx: 260, down: false, pierce: 99, range: 700 },
  beep: { dmg: 5, kx: 120, down: false, pierce: 1, range: 420, foe: true },
  foam: { dmg: 6, kx: 160, down: false, pierce: 1, range: 330, foe: true },
};

export type Shot = { id: number; kind: ShotKind; x: number; y: number; z: number; vx: number; vy: number; vz: number; /** How far it has gone. */ gone: number; /** Who it went through, of a shot that goes on. */ through: number[] };

export const ACTS = ['idle', 'walk', 'air', 'punch', 'kick', 'use', 'special', 'hurt', 'down', 'rise', 'ko', 'out'] as const;
export type Act = (typeof ACTS)[number];

export type Fighter = {
  c: FighterId;
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  /** Which way they face: 1 right, -1 left. */
  f: 1 | -1;
  act: Act;
  /** How long they have been at it (s). */
  t: number;
  hp: number;
  mp: number;
  lives: number;
  /** What they hold, and how many uses it has left. */
  w: Weapon | null;
  am: number;
  /** The punch of a combo, 0 to 2: the third knocks down. */
  combo: number;
  /** How long until a punch asked for in the middle of one goes (or 0 for none). */
  queued: boolean;
  /** Can't be hit for this long (s). */
  inv: number;
  /** How long a hurt lasts (s). */
  stun: number;
  /** What this act has done already: the blows its special dealt, so each goes out once. */
  done: number;
};

export function fighterAt(c: FighterId, x: number, y: number): Fighter {
  return { c, x, y, z: 0, vx: 0, vy: 0, vz: 0, f: 1, act: 'idle', t: 0, hp: FIGHTER[c].hp, mp: 50, lives: LIVES, w: null, am: 0, combo: 0, queued: false, inv: 0, stun: 0, done: 0 };
}
/** Where the players start in an arena, `i` of `of`. */
export const startOf = (i: number, of: number): { x: number; y: number } => ({ x: 90 + (i % 2) * 50, y: Math.round(((i + 1) / (Math.max(1, of) + 1)) * DEPTH) });

/** What a player asks for, this step: a way to go (each -1 to 1), and the buttons pressed since the last step. */
export type Input = { x: number; y: number; hit: boolean; jump: boolean; special: boolean };
export const NO_INPUT: Input = { x: 0, y: 0, hit: false, jump: false, special: false };

/**
 * A blow a fighter deals: in a box ahead of them (`reach` along x from `x`, `depth` either side in y, from the ground up
 * to `top` over `z`), or all round in a ring (`r`). What it does to a foe it hits: `dmg`, a knock along x away from who
 * dealt it (`kx`) and up (`kz`), a stun (`st`, s), down to the ground (`down`), or through a portal (`portal`).
 */
export type Blow = {
  x: number; y: number; z: number; f: 1 | -1;
  reach?: number; depth?: number; top?: number; r?: number;
  dmg: number; kx: number; kz: number; st: number; down: boolean; portal?: true;
  /** The sound and word it makes on a hit. */
  fx: 'punch' | 'kick' | 'bat' | 'fire' | 'boom' | 'spin' | 'smoke' | 'whip' | 'stab' | 'zap' | 'wind' | 'shot';
};

/** What a fighter's step brings about, besides themselves: blows, shots, an item picked up, friends healed, a hop. */
export type Out =
  | { k: 'blow'; blow: Blow }
  | { k: 'shot'; shot: Omit<Shot, 'id'> }
  | { k: 'pick'; id: number }
  | { k: 'heal'; x: number; y: number; r: number; hp: number };

/** A foe as a fighter's app sees it, to aim at. */
export type Target = { id: number; x: number; y: number; z: number; w: number; h: number; alive: boolean };
/** Something on the ground, to pick up. */
export type Ground = { id: number; kind: ItemKind; x: number; y: number; z: number };

const PUNCH_S = 0.3;
const PUNCH_HIT_S = 0.1;
const KICK_HIT_S = 0.1;
const JUMP_VZ = 640;
const HURT_S = 0.35;
const DOWN_S = 0.9;
const RISE_S = 0.45;
const KO_OUT_S = 1.5;
const PICK_REACH = 40;

/**
 * A fighter's step of `dt` seconds, steered by `input`: walking, jumping, punching, picking up, using what they hold, their
 * special, and getting up again. `foes` (as this app sees them) are for a special that seeks one out; `ground` for what
 * lies there to pick up. Returns the fighter and what the step brought about, for the caller to work out against the foes
 * (`blowHits`, `stepShot`).
 */
/** A flying kick's blow. */
const kickBlow = (f: Fighter): Out => {
  const def = FIGHTER[f.c];
  return { k: 'blow', blow: { x: f.x, y: f.y, z: f.z, f: f.f, reach: def.reach + 8, depth: 28, top: 110, dmg: Math.round(def.punch * 1.4), kx: 320, kz: 300, st: 0.3, down: true, fx: 'kick' } };
};

export function stepFighter(f0: Fighter, input: Input, dt: number, foes: readonly Target[], ground: readonly Ground[]): { f: Fighter; out: Out[] } {
  const def = FIGHTER[f0.c];
  const out: Out[] = [];
  let f: Fighter = { ...f0, t: f0.t + dt, inv: Math.max(0, f0.inv - dt) };
  if (f.act !== 'ko' && f.act !== 'out') f.mp = Math.min(MP_MAX, f.mp + MP_REGEN * dt);
  const to = (act: Act, extra: Partial<Fighter> = {}): Fighter => ({ ...f, act, t: 0, done: 0, ...extra });
  const onGround = f.z <= 0 && f.vz <= 0;

  switch (f.act) {
    case 'out':
      return { f: { ...f, vx: 0, vy: 0 }, out };
    case 'ko':
      // Down for good, or back in a moment, dropped in from the sky where they lay.
      if (f.lives <= 0) { if (f.t >= KO_OUT_S) f = to('out'); }
      else if (f.t >= RESPAWN_S) f = to('air', { hp: def.hp, z: 260, vz: 0, vx: 0, vy: 0, inv: BLINK_S + 1, w: null, am: 0 });
      break;
    case 'hurt':
      // A moment out of reach once it is over, so a crowd's blows cannot keep a fighter from ever acting.
      if (f.t >= f.stun) f = to(f.z > 0 ? 'air' : 'idle', { inv: Math.max(f.inv, HURT_GRACE_S) });
      break;
    case 'down':
      if (onGround && f.t >= DOWN_S) f = to('rise', { inv: Math.max(f.inv, RISE_S + 0.5) });
      break;
    case 'rise':
      if (f.t >= RISE_S) f = to('idle');
      break;
    case 'punch': {
      if (input.hit) f.queued = true;
      if (f0.t < PUNCH_HIT_S && f.t >= PUNCH_HIT_S) {
        const third = f.combo === 2;
        out.push({ k: 'blow', blow: { x: f.x, y: f.y, z: f.z, f: f.f, reach: def.reach, depth: 26, top: 100, dmg: Math.round(def.punch * (third ? 1.6 : 1)), kx: third ? 380 : 90, kz: third ? 380 : 0, st: 0.32, down: third, fx: 'punch' } });
      }
      if (f.t >= PUNCH_S) f = f.queued && f.combo < 2 ? to('punch', { combo: f.combo + 1, queued: false }) : to('idle', { combo: 0, queued: false });
      break;
    }
    case 'kick':
      if (f0.t < KICK_HIT_S && f.t >= KICK_HIT_S) out.push(kickBlow(f));
      break;
    case 'use': {
      const w = f.w;
      if (w && f0.t < 0.08 && f.t >= 0.08) { out.push(...useWeapon(f, w)); f.am -= 1; if (f.am <= 0) { f.w = null; f.am = 0; } }
      if (f.t >= (w ? ITEM[w].use : 0.2)) f = to('idle', f.am <= 0 ? { w: null, am: 0 } : {});
      break;
    }
    case 'special': {
      const r = special(f, f0.t, foes);
      f = r.f;
      out.push(...r.out);
      if (f.act === 'special' && f.t >= def.special.s) f = to(f.z > 0 ? 'air' : 'idle', { vx: 0 });
      break;
    }
    default:
      break;
  }

  // Free to act: walk, jump, hit (pick up what lies here, use what is held, or punch), the special.
  if (f.act === 'idle' || f.act === 'walk') {
    const len = Math.hypot(input.x, input.y);
    const ix = len > 1 ? input.x / len : input.x, iy = len > 1 ? input.y / len : input.y;
    f.vx = ix * def.speed;
    f.vy = iy * def.speed * 0.66;
    if (Math.abs(ix) > 0.15) f.f = ix > 0 ? 1 : -1;
    const moving = len > 0.15;
    if (moving && f.act === 'idle') f = { ...f, act: 'walk', t: 0 };
    if (!moving && f.act === 'walk') f = { ...f, act: 'idle', t: 0 };
    if (input.special && f.mp >= def.special.mp) {
      f = to('special', { mp: f.mp - def.special.mp, vx: 0, vy: 0 });
      const r = special(f, -1, foes);
      f = r.f; out.push(...r.out);
    } else if (input.jump) {
      f = to('air', { vz: JUMP_VZ });
    } else if (input.hit) {
      const here = ground.find((g) => Math.abs(g.x - f.x) < PICK_REACH && Math.abs(g.y - f.y) < 26 && g.z <= 5);
      // Over an item, Hit takes it: munchies eat, the same weapon fills up, and another is swapped for the one in hand
      // once that one is half used up (before, Hit fires it: no weapon lost by a press meant to shoot).
      if (here && (here.kind === 'munchies' || !f.w || here.kind === f.w || f.am * 2 <= ITEM[f.w].ammo)) {
        out.push({ k: 'pick', id: here.id });
        if (here.kind === 'munchies') f = { ...f, hp: Math.min(def.hp, f.hp + HEAL_MUNCHIES), mp: Math.min(MP_MAX, f.mp + 25) };
        else f = { ...f, w: here.kind, am: ITEM[here.kind].ammo };
      } else if (f.w) f = to('use', { vx: 0, vy: 0 });
      else f = to('punch', { vx: 0, vy: 0, combo: 0, queued: false });
    }
  } else if (f.act === 'air') {
    // In the air: steer a little, and kick once.
    const ix = Math.max(-1, Math.min(1, input.x));
    f.vx += (ix * def.speed - f.vx) * Math.min(1, dt * 3);
    if (Math.abs(ix) > 0.15) f.f = ix > 0 ? 1 : -1;
    if (input.hit && f.z > 10) f = { ...f, act: 'kick', t: 0 };
  }

  // Moving: on the ground knocks slow down; up in the air it falls.
  const knocked = f.act === 'hurt' || f.act === 'down' || f.act === 'ko' || f.act === 'rise';
  if (knocked && f.z <= 0) { const k = Math.exp(-7 * dt); f.vx *= k; f.vy *= k; }
  if (f.act === 'punch' || f.act === 'use' || (f.act === 'special' && f.c !== 'grinder' && f.c !== 'ashtray')) { f.vx = 0; f.vy = 0; }
  f.x += f.vx * dt;
  f.y += f.vy * dt;
  if (f.z > 0 || f.vz > 0) {
    f.vz -= GRAVITY * dt;
    f.z += f.vz * dt;
    if (f.z <= 0) {
      f.z = 0; f.vz = 0;
      // A kick pressed late in the fall lands with its blow all the same.
      if (f.act === 'kick' && f.t < KICK_HIT_S) out.push(kickBlow(f));
      if (f.act === 'air' || f.act === 'kick') f = { ...f, act: 'idle', t: 0, vx: 0, vy: 0 };
      if (f.act === 'special' && f.c === 'ashtray') {
        // The stomp lands.
        out.push({ k: 'blow', blow: { x: f.x, y: f.y, z: 0, f: f.f, r: 95, dmg: 36, kx: 380, kz: 420, st: 0.5, down: true, fx: 'boom' } });
        f = { ...f, act: 'idle', t: 0, vx: 0, vy: 0 };
      }
    }
  }
  f.x = Math.max(20, Math.min(ARENA_W - 20, f.x));
  f.y = Math.max(0, Math.min(DEPTH, f.y));
  return { f, out };
}

/** A weapon used: what comes out of it. */
function useWeapon(f: Fighter, w: Weapon): Out[] {
  const at = { x: f.x + f.f * 34, y: f.y, z: f.z + 52, vy: 0, gone: 0, through: [] as number[] };
  switch (w) {
    case 'pistol': return [{ k: 'shot', shot: { ...at, kind: 'bullet', vx: f.f * 950, vz: 0 } }];
    case 'rocket': return [{ k: 'shot', shot: { ...at, kind: 'rocket', vx: f.f * 560, vz: 0 } }];
    case 'stars': return [{ k: 'shot', shot: { ...at, kind: 'star', vx: f.f * 820, vz: 0 } }];
    case 'portal': return [{ k: 'shot', shot: { ...at, kind: 'portal', vx: f.f * 680, vz: 0 } }];
    case 'lamp': return [{ k: 'shot', shot: { ...at, kind: 'lamp', vx: f.f * 430, vz: 420 } }];
    case 'bat': return [{ k: 'blow', blow: { x: f.x, y: f.y, z: f.z, f: f.f, reach: 96, depth: 32, top: 120, dmg: 20, kx: 460, kz: 360, st: 0.4, down: true, fx: 'bat' } }];
    case 'blower': return [{ k: 'blow', blow: { x: f.x, y: f.y, z: f.z, f: f.f, reach: 230, depth: 46, top: 140, dmg: 5, kx: 760, kz: 260, st: 0.5, down: true, fx: 'wind' } }];
  }
}

/**
 * A special, from `t0` (the time before this step; -1 as it starts) to the fighter's `t`: what it sends out when. Each
 * blow goes once (`done` counts them).
 */
function special(f0: Fighter, t0: number, foes: readonly Target[]): { f: Fighter; out: Out[] } {
  const f = { ...f0 };
  const out: Out[] = [];
  const at = (s: number) => t0 < s && f.t >= s;
  const blow = (b: Omit<Blow, 'x' | 'y' | 'z' | 'f'>) => out.push({ k: 'blow', blow: { x: f.x, y: f.y, z: f.z, f: f.f, ...b } });
  switch (f.c) {
    case 'pack':
      if (at(0.15)) for (const vy of [-150, 0, 150]) out.push({ k: 'shot', shot: { kind: 'cig', x: f.x + f.f * 30, y: f.y, z: f.z + 55, vx: f.f * 700, vy, vz: 0, gone: 0, through: [] } });
      break;
    case 'bong':
      if (at(0.3)) blow({ r: 120, dmg: 26, kx: 360, kz: 380, st: 0.5, down: true, fx: 'boom' });
      break;
    case 'zippo':
      for (let i = 0; i < 6; i++) if (at(0.1 + i * 0.13)) blow({ reach: 150, depth: 34, top: 120, dmg: 7, kx: 90, kz: 0, st: 0.3, down: i === 5, fx: 'fire' });
      break;
    case 'joint':
      if (at(0.2)) blow({ r: 130, dmg: 10, kx: 0, kz: 0, st: 3, down: false, fx: 'smoke' });
      break;
    case 'grinder':
      // Spins forward, a blow every so often to whoever it passes.
      f.vx = f.f * 360; f.vy = 0;
      for (let i = 0; i < 5; i++) if (at(0.05 + i * 0.13)) blow({ reach: 46, depth: 30, top: 100, dmg: 9, kx: 200, kz: i === 4 ? 360 : 120, st: 0.3, down: i === 4, fx: 'spin' });
      break;
    case 'ashtray':
      // Up, then forward and down: the landing (stepFighter) is the blow.
      if (t0 < 0) { f.vz = 720; f.vx = f.f * 170; f.vy = 0; }
      break;
    case 'pipe':
      if (at(0.18)) out.push({ k: 'shot', shot: { kind: 'ring', x: f.x + f.f * 30, y: f.y, z: f.z + 40, vx: f.f * 430, vy: 0, vz: 0, gone: 0, through: [] } });
      break;
    case 'shisha':
      if (at(0.25)) { blow({ r: 105, dmg: 18, kx: 300, kz: 260, st: 0.4, down: true, fx: 'whip' }); out.push({ k: 'heal', x: f.x, y: f.y, r: 180, hp: 22 }); }
      break;
    case 'vape':
      if (t0 < 0) {
        // Gone into vapour, and out behind the nearest foe, facing it.
        let best: Target | null = null;
        for (const e of foes) if (e.alive && Math.abs(e.x - f.x) < 450 && (!best || Math.hypot(e.x - f.x, e.y - f.y) < Math.hypot(best.x - f.x, best.y - f.y))) best = e;
        if (best) {
          const side = best.x >= f.x ? 1 : -1;
          f.x = Math.max(20, Math.min(ARENA_W - 20, best.x + side * (best.w / 2 + 26)));
          f.y = best.y;
          f.f = side > 0 ? -1 : 1;
        }
        f.inv = Math.max(f.inv, 0.5);
      }
      if (at(0.22)) blow({ reach: 70, depth: 30, top: 120, dmg: 32, kx: 420, kz: 380, st: 0.4, down: true, fx: 'stab' });
      break;
  }
  return { f, out };
}

/** The foes a blow hits, as this app sees them. */
export function blowHits(b: Blow, foes: readonly Target[]): number[] {
  const hit: number[] = [];
  for (const e of foes) {
    if (!e.alive) continue;
    if (b.r !== undefined) {
      if (Math.hypot(e.x - b.x, (e.y - b.y) * 1.6) <= b.r + e.w / 2) hit.push(e.id);
      continue;
    }
    const ahead = (e.x - b.x) * b.f;
    if (ahead < -12 || ahead > (b.reach ?? 0) + e.w / 2) continue;
    if (Math.abs(e.y - b.y) > (b.depth ?? 26)) continue;
    if (e.z > b.z + (b.top ?? 100) || e.z + e.h < b.z) continue;
    hit.push(e.id);
  }
  return hit;
}

/** A hit on a foe, as its app sends it to the leader: which foe, and what the blow does (`Blow`), its knock along x signed. */
export type Hit = { e: number; dmg: number; kx: number; kz: number; st: number; down: boolean; portal?: true };
export const hitOf = (b: Blow, e: Target): Hit => {
  const side = b.r !== undefined ? (e.x >= b.x ? 1 : -1) : b.f;
  return { e: e.id, dmg: b.dmg, kx: side * b.kx, kz: b.kz, st: b.st, down: b.down, ...(b.portal ? { portal: true as const } : {}) };
};

/**
 * A shot's step: on, or over (null). What it hits of `targets` (foes for a fighter's shots, fighters for a foe's) comes
 * back with it; one that bursts hits everyone in its burst.
 */
export function stepShot(s: Shot, dt: number, targets: readonly Target[]): { shot: Shot | null; hits: Hit[]; burst: { x: number; y: number; r: number } | null } {
  const def = SHOT[s.kind];
  const n: Shot = { ...s, x: s.x + s.vx * dt, y: Math.max(0, Math.min(DEPTH, s.y + s.vy * dt)), gone: s.gone + Math.hypot(s.vx, s.vy) * dt, through: s.through };
  if (def.gravity) { n.vz = s.vz - GRAVITY * 0.6 * dt; n.z = s.z + n.vz * dt; }
  const hits: Hit[] = [];
  const side: 1 | -1 = n.vx >= 0 ? 1 : -1;
  const burstAt = (x: number, y: number) => {
    const r = def.burst!;
    const blow: Blow = { x, y, z: 0, f: side, r, dmg: def.dmg, kx: def.kx, kz: 380, st: 0.5, down: true, fx: 'boom' };
    for (const id of blowHits(blow, targets)) hits.push(hitOf(blow, targets.find((t) => t.id === id)!));
    return { shot: null, hits, burst: { x, y, r } };
  };
  for (const e of targets) {
    if (!e.alive || n.through.includes(e.id)) continue;
    // A fighter's shot, fired from the chest, still hits a foe hovering over it (a smoke detector), as a punch does.
    if (Math.abs(e.x - n.x) > e.w / 2 + 10 || Math.abs(e.y - n.y) > 24 || n.z < e.z - (def.foe ? 6 : 40) || n.z > e.z + e.h + 6) continue;
    if (def.burst) return burstAt(n.x, n.y);
    hits.push({ e: e.id, dmg: def.dmg, kx: side * def.kx, kz: def.down ? 340 : 0, st: 0.35, down: def.down, ...(s.kind === 'portal' ? { portal: true as const } : {}) });
    n.through = [...n.through, e.id];
    if (n.through.length >= def.pierce) return { shot: null, hits, burst: null };
  }
  if (def.gravity && n.z <= 0) return burstAt(n.x, n.y);
  if (n.gone > def.range || n.x < -60 || n.x > ARENA_W + 60) return def.burst && !def.gravity ? burstAt(n.x, n.y) : { shot: null, hits, burst: null };
  return { shot: n, hits, burst: null };
}

/** A fighter as something to be hit: by a foe's blow or shot. */
export const targetOf = (f: Fighter, id = 0): Target => ({ id, x: f.x, y: f.y, z: f.z, w: 44, h: 96, alive: canBeHit(f) });
export const canBeHit = (f: Fighter): boolean => f.inv <= 0 && f.act !== 'down' && f.act !== 'rise' && f.act !== 'ko' && f.act !== 'out';

/** A fighter hit: hurt, knocked down, or out of this life. Unchanged if they can't be hit now. */
export function hurt(f: Fighter, h: Pick<Hit, 'dmg' | 'kx' | 'kz' | 'st' | 'down'>): Fighter {
  if (!canBeHit(f)) return f;
  const hp = f.hp - h.dmg;
  if (hp <= 0) return { ...f, hp: 0, act: 'ko', t: 0, done: 0, lives: f.lives - 1, vx: h.kx, vy: 0, vz: Math.max(h.kz, 320), z: Math.max(f.z, 1), w: null, am: 0, combo: 0, queued: false };
  if (h.down) return { ...f, hp, act: 'down', t: 0, done: 0, vx: h.kx, vy: 0, vz: Math.max(h.kz, 260), z: Math.max(f.z, 1), combo: 0, queued: false };
  return { ...f, hp, act: 'hurt', t: 0, done: 0, stun: Math.max(HURT_S, h.st), vx: h.kx * 0.6, vy: 0, combo: 0, queued: false };
}
/** A fighter healed (Hose Whirl), unless down for good. */
export const healed = (f: Fighter, hp: number): Fighter => (f.act === 'ko' || f.act === 'out' ? f : { ...f, hp: Math.min(FIGHTER[f.c].hp, f.hp + hp) });
/** A fighter down for good, back for the next arena with a life and half their health: nobody watches a whole stage. */
export const backIn = (f: Fighter): Fighter => (f.act === 'out' || (f.act === 'ko' && f.lives <= 0) ? { ...f, act: 'idle', t: 0, lives: 1, hp: Math.ceil(FIGHTER[f.c].hp / 2), inv: BLINK_S, z: 0, vx: 0, vy: 0, vz: 0, w: null, am: 0 } : f);
/**
 * A fighter at the start of a new arena: back in if down for good, on the ground, standing (one caught in a jump or a
 * kick lands there, or would hang on in it, never coming down).
 */
export function arrived(f0: Fighter, x: number, y: number): Fighter {
  const f = backIn(f0);
  // Caught in the air (a jump, a kick, a stomp on its way down): on its feet.
  const landed = f.act === 'air' || f.act === 'kick' || (f.act === 'special' && f.z > 0) ? { act: 'idle' as const, t: 0 } : {};
  return { ...f, ...landed, x, y, z: 0, vx: 0, vy: 0, vz: 0 };
}
/** A fighter's puff, for hits they landed. */
export const fed = (f: Fighter, hits: number): Fighter => (hits > 0 ? { ...f, mp: Math.min(MP_MAX, f.mp + HIT_MP * hits) } : f);

// The foes, run by the leader.

export const FOE_ACTS = ['enter', 'walk', 'wind', 'rest', 'hurt', 'down', 'rise', 'dead', 'big'] as const;
export type FoeAct = (typeof FOE_ACTS)[number];
export type Foe = {
  id: number; kind: FoeKind;
  x: number; y: number; z: number; vx: number; vy: number; vz: number;
  f: 1 | -1; hp: number; max: number; act: FoeAct; t: number;
  /** How long a hurt lasts (s); when it may strike again (s from now); when its boss move comes (s from now). */
  stun: number; rest: number; big: number;
  /** Through a portal: damage it takes when it lands, and who sent it there, for the KO (the leader's own: not sent). */
  drop: number;
  by?: string;
  /** Hits taken in the air since it was knocked down: a few more land (a juggle), then it is out of reach till it is up. */
  jug?: number;
};

/**
 * A foe's blow, as the world keeps it for a while (`STRIKE_KEEP_S`) so every app hears of it: where, which way, how far
 * it reaches (or all round in `r`), and what it does. `at` is the world's clock as it struck.
 */
export type Strike = { id: number; x: number; y: number; z: number; f: 1 | -1; reach: number; depth: number; r: number; dmg: number; kx: number; kz: number; down: boolean; at: number; top: number };

/** Whether a foe's blow hits a fighter, as this app has them. */
export function strikeHits(s: Strike, f: Fighter): boolean {
  if (!canBeHit(f)) return false;
  if (s.r > 0) return Math.hypot(f.x - s.x, (f.y - s.y) * 1.6) <= s.r + 22 && f.z < s.top;
  const ahead = (f.x - s.x) * s.f;
  return ahead >= -16 && ahead <= s.reach + 22 && Math.abs(f.y - s.y) <= s.depth && f.z < s.top;
}
/** Whether a foe's shot touches a fighter, as this app has them, and what it does to them. */
export const shotTouches = (s: Shot, f: Fighter): boolean => canBeHit(f) && Math.abs(f.x - s.x) <= 32 && Math.abs(f.y - s.y) <= 24 && s.z >= f.z - 6 && s.z <= f.z + 102;
/** What a foe's shot does to a fighter it touches: as hard as the crowd and the lap make the foes' blows (`harm`). */
export const shotHit = (s: Shot, harm = 1) => { const d = SHOT[s.kind]; return { dmg: Math.round(d.dmg * harm), kx: (s.vx >= 0 ? 1 : -1) * d.kx, kz: d.down ? 340 : 0, st: 0.35, down: d.down }; };
export const strikeHit = (s: Strike, f: Fighter) => ({ dmg: s.dmg, kx: s.r > 0 ? (f.x >= s.x ? 1 : -1) * s.kx : s.f * s.kx, kz: s.kz, st: 0.4, down: s.down });

/**
 * A player as the leader sees them, for the foes and the arenas: `active` if heard from, in the round and in its arena;
 * `alive` while standing (a foe goes for them); `out` once down for good.
 */
export type Seen = { who: string; x: number; y: number; z: number; alive: boolean; active: boolean; out: boolean };

export type World = {
  /** The round it belongs to, and its stage and arena; the lap, the times all three stages were cleared before it. */
  n: number; stage: number; arena: number; lap: number;
  /** How hard the foes' blows and shots are, for the players there and the lap (`harmOf`, `lapHarder`). */
  harm: number;
  /** Foes put down in this arena, foes come into it, and how many it takes. */
  kills: number; spawned: number; quota: number;
  /** The arrow is up: on to the next arena. */
  go: boolean;
  /** How long someone has stood at the arrow while not everyone does (s). */
  waited: number;
  /** Going over to the next arena (s left). */
  shift: number;
  /** 0 while it plays; 1 cleared, the boss down; 2 lost, everyone down for good. */
  outcome: 0 | 1 | 2;
  foes: Foe[];
  items: Ground[];
  shots: Shot[];
  strikes: Strike[];
  /** Foes each player put down this round. */
  kos: Record<string, number>;
  /** The newest of each player's hits the leader has applied (its id): who leads next applies only those after it. */
  marks: Record<string, number>;
  nextId: number;
  /** When the next foe comes, and the next item falls (s from now). */
  spawnIn: number; dropIn: number;
  /** The world's clock (s into the round's play). */
  clock: number;
};

export function worldOf(n: number, players: number, stage = stageOf(n), lap = 0): World {
  return { n, stage, lap, harm: harmOf(players) * lapHarder(lap, true), arena: 0, kills: 0, spawned: 0, quota: quotaOf(0, players), go: false, waited: 0, shift: 0, outcome: 0, foes: [], items: [], shots: [], strikes: [], kos: {}, marks: {}, nextId: 1, spawnIn: 1.5, dropIn: 10, clock: 0 };
}

export const isBossArena = (w: Pick<World, 'arena'>): boolean => w.arena === ARENAS - 1;
/** Whether a foe can be hit: not dead, not down, and in the arena. */
export const foeUp = (e: Foe): boolean => e.act !== 'dead' && e.act !== 'down' && e.act !== 'rise' && e.x > 0 && e.x < ARENA_W;
/** The most hits a foe takes in the air once knocked down. */
const JUGGLE = 2;
/** Knocked down and still in the air, with room for another hit: friends can keep it up there. */
const juggled = (e: Foe): boolean => e.act === 'down' && e.drop === 0 && e.z > (FOE[e.kind].fly ?? 0) + 6 && (e.jug ?? 0) < JUGGLE && e.x > 0 && e.x < ARENA_W;
export const foeTarget = (e: Foe): Target => ({ id: e.id, x: e.x, y: e.y, z: e.z, w: FOE[e.kind].w, h: FOE[e.kind].h, alive: foeUp(e) || juggled(e) });

/** A hit taken by a foe, by the leader: down to the ground, hurt, through a portal, or put down for good. */
export function foeHit(e: Foe, h: Hit): Foe {
  const def = FOE[e.kind];
  if (juggled(e) && !h.portal) {
    // Hit again on its way down: up it goes once more.
    const hp = e.hp - h.dmg;
    if (hp <= 0) return { ...e, hp: 0, act: 'dead', t: 0, vx: h.kx * 1.2, vz: Math.max(h.kz, 420), z: Math.max(e.z, 1), drop: 0 };
    return { ...e, hp, vx: h.kx * 0.6, vz: Math.max(e.vz, 300), jug: (e.jug ?? 0) + 1 };
  }
  // Down, a portal still takes one up in the air (juggled); nothing else does.
  if (e.act === 'dead' || ((e.act === 'down' || e.act === 'rise') && !(h.portal && juggled(e)))) return e;
  const hp = e.hp - (h.portal ? 0 : h.dmg);
  if (h.portal) {
    // Through the portal: out of the sky further on the way it was shot, hard on landing (harder through two).
    const x = Math.max(60, Math.min(ARENA_W - 60, e.x + Math.sign(h.kx || 1) * 220));
    return { ...e, x, z: 420, vz: 0, vx: 0, vy: 0, act: def.boss ? 'hurt' : 'down', t: 0, stun: 0.6, drop: e.drop + h.dmg };
  }
  if (hp <= 0) return { ...e, hp: 0, act: 'dead', t: 0, vx: h.kx * 1.2, vz: Math.max(h.kz, 420), z: Math.max(e.z, 1), drop: 0 };
  // A boss shrugs off what does not knock down, and is only rocked by what does.
  if (def.boss) return h.down ? { ...e, hp, act: 'hurt', t: 0, stun: 0.35, vx: h.kx * 0.25 } : { ...e, hp };
  if (h.down || def.fly) return { ...e, hp, act: 'down', t: 0, vx: h.kx, vz: Math.max(h.kz, 280), z: Math.max(e.z, 1), jug: 0 };
  return { ...e, hp, act: 'hurt', t: 0, stun: h.st, vx: h.kx * 0.5 };
}

/** The leader's hits from players, on the world: foes hurt, foes down, kills counted to who dealt them. */
export function applyHits(w: World, hits: readonly { who: string; hit: Hit; id?: number }[]): World {
  if (!hits.length) return w;
  let { foes, kills, kos, items, nextId, marks } = w;
  foes = foes.slice();
  for (const { who, hit, id } of hits) {
    if (id !== undefined && id > (marks[who] ?? -1)) marks = { ...marks, [who]: id };
    const i = foes.findIndex((e) => e.id === hit.e);
    if (i < 0) continue;
    const was = foes[i]!;
    const now = foeHit(was, hit);
    foes[i] = hit.portal && now.drop > 0 ? { ...now, by: who } : now;
    if (was.act !== 'dead' && now.act === 'dead') {
      kills++;
      kos = { ...kos, [who]: (kos[who] ?? 0) + 1 };
      // Now and then a foe leaves munchies behind.
      if (!FOE[was.kind].boss && (was.id * 7919) % 100 < 14 && items.length < MAX_ITEMS) items = [...items, { id: nextId++, kind: 'munchies', x: Math.max(40, Math.min(ARENA_W - 40, now.x)), y: now.y, z: 0 }];
    }
  }
  return { ...w, foes, kills, kos, items, nextId, marks };
}

/** An item picked up: off the ground, for everyone. */
export const taken = (w: World, id: number): World => (w.items.some((i) => i.id === id) ? { ...w, items: w.items.filter((i) => i.id !== id) } : w);

/**
 * The leader's step of the world, `dt` seconds, with the players as it sees them (`Seen`): foes come in, close in and
 * strike, or keep off and shoot; they get up, fall and go; items fall in; shots fly; the arrow shows once enough are
 * down, and the next arena comes once every active player still standing is at the right edge. The boss's arena is
 * cleared with the boss down; the round is lost once no active player stands. `rand` is the leader's dice.
 */
export function stepWorld(w0: World, seen: readonly Seen[], dt: number, rand: () => number): World {
  const w: World = { ...w0, clock: w0.clock + dt, foes: w0.foes.slice(), shots: w0.shots.slice(), items: w0.items.slice(), strikes: w0.strikes.filter((s) => w0.clock + dt - s.at < STRIKE_KEEP_S) };
  const active = seen.filter((p) => p.active);
  const standing = active.filter((p) => p.alive && !p.out);
  const players = Math.max(1, active.length);
  // Over: the foes only fall where they are (the boss, down).
  if (w.outcome !== 0) { w.foes = w.foes.map((e) => stepFoe(e, [], dt, rand, w)); w.strikes = []; w.shots = []; return w; }
  if (w.shift > 0) { w.shift = Math.max(0, w.shift - dt); return w; }
  // Lost: everyone in it down for good.
  if (active.length > 0 && active.every((p) => p.out)) { w.outcome = 2; return w; }

  const boss = isBossArena(w);
  const stage = STAGES[w.stage]!;
  const living = w.foes.filter((e) => e.act !== 'dead');
  // Foes come in, from just off the side of where the players are.
  w.spawnIn -= dt;
  const wanted = boss ? (w.spawned === 0 ? 1 : living.length < 1 + Math.min(players, 3) ? 1 : 0) : w.spawned < w.quota && living.length < crowdOf(players) ? 1 : 0;
  if (wanted && w.spawnIn <= 0 && w.foes.length < MAX_FOES) {
    const kind: FoeKind = boss && w.spawned === 0 ? stage.boss : stage.foes[Math.floor(rand() * stage.foes.length)]!;
    const mid = standing.length ? standing.reduce((s, p) => s + p.x, 0) / standing.length : ARENA_W / 2;
    const right = boss && w.spawned === 0 ? true : rand() < (mid < 300 ? 0.8 : mid > ARENA_W - 300 ? 0.2 : 0.5);
    // Off the side of the arena, walking in; where the arena goes on past what the players see, dropped in from the sky.
    const x = right ? Math.min(ARENA_W + 40, mid + 470) : Math.max(-40, mid - 470);
    const inside = x > 0 && x < ARENA_W;
    const def = FOE[kind];
    const max = Math.round(def.hp * toughness(players, !!def.boss) * lapHarder(w.lap, false));
    w.foes.push({ id: w.nextId++, kind, x, y: Math.round(20 + rand() * (DEPTH - 40)), z: inside ? 460 : def.fly ?? 0, vx: 0, vy: 0, vz: 0, f: right ? -1 : 1, hp: max, max, act: 'enter', t: 0, stun: 0, rest: 1 + rand(), big: def.big ? def.big.every * 0.6 : 0, drop: 0 });
    w.spawned++;
    w.spawnIn = boss ? 8 + rand() * 4 : 1.4 + rand() * 1.6;
  }

  // Items fall in now and then: weapons mostly, munchies too.
  w.dropIn -= dt;
  if (w.dropIn <= 0) {
    // More friends, more to pick up: every one of them wants a weapon now and then.
    w.dropIn = (13 + rand() * 9) / (0.5 + 0.5 * Math.min(players, 4));
    if (w.items.length < MAX_ITEMS) {
      const total = ITEMS.reduce((s, k) => s + ITEM[k].weight, 0);
      let roll = rand() * total, kind: ItemKind = 'pistol';
      for (const k of ITEMS) { roll -= ITEM[k].weight; if (roll < 0) { kind = k; break; } }
      const mid = standing.length ? standing.reduce((s, p) => s + p.x, 0) / standing.length : ARENA_W / 2;
      w.items.push({ id: w.nextId++, kind, x: Math.round(Math.max(60, Math.min(ARENA_W - 60, mid + (rand() - 0.3) * 360))), y: Math.round(20 + rand() * (DEPTH - 40)), z: 520 });
    }
  }
  w.items = w.items.map((i) => (i.z > 0 ? { ...i, z: Math.max(0, i.z - 600 * dt) } : i));

  // The foes.
  // One after another, each seeing where those before it went this step (who winds up, who stands where).
  const harm = harmOf(players) * lapHarder(w.lap, true);
  w.harm = harm;
  for (let i = 0; i < w.foes.length; i++) w.foes[i] = stepFoe(w.foes[i]!, standing, dt, rand, w, harm);
  w.foes = w.foes.filter((e) => !(e.act === 'dead' && e.t > 1.2));

  // The foes' shots fly on until they have gone their way: each app judges whether one hit its own fighter, once.
  w.shots = w.shots.flatMap((s) => { const r = stepShot(s, dt, []); return r.shot ? [r.shot] : []; });

  // Enough down: the arrow. The boss down: cleared.
  if (boss) {
    if (w.spawned > 0 && !w.foes.some((e) => FOE[e.kind].boss && e.act !== 'dead')) w.outcome = 1;
  } else if (!w.go && w.kills >= w.quota) w.go = true;
  // Everyone active and standing at the right edge: the next arena. One down for now (a life left) is taken along; so is
  // everyone, once someone has waited at the arrow for ARROW_WAIT_S (a friend who left the game open and went away).
  const there = w.go && !boss ? standing.filter((p) => p.x >= ARENA_W - EXIT_ZONE).length : 0;
  w.waited = there > 0 ? w.waited + dt : 0;
  if (there > 0 && (there === standing.length || w.waited >= ARROW_WAIT_S)) {
    const arena = w.arena + 1;
    return { ...w, arena, kills: 0, spawned: 0, quota: quotaOf(arena, players), go: false, waited: 0, shift: SHIFT_S, foes: [], items: [], shots: [], strikes: [], spawnIn: 1.5, dropIn: Math.min(w.dropIn, 8) };
  }
  return w;
}

/** Where foes going for one player stand, on one side of them, by rank: [further off than its reach, lane]. */
const SLOTS: readonly (readonly [number, number])[] = [[0, -6], [6, 16], [6, -24], [48, 4], [56, -16], [70, 22]];
/** The player nearest a foe, of those standing. */
const nearest = (e: Foe, players: readonly Seen[]): Seen | null => {
  let best: Seen | null = null;
  for (const p of players) if (!best || Math.hypot(p.x - e.x, p.y - e.y) < Math.hypot(best.x - e.x, best.y - e.y)) best = p;
  return best;
};

/** A boss down to half its health, or less. */
export const furious = (e: Foe): boolean => !!FOE[e.kind].boss && e.act !== 'dead' && e.hp * 2 < e.max;

function stepFoe(e0: Foe, players: readonly Seen[], dt: number, rand: () => number, w: World, harm = 1): Foe {
  const def = FOE[e0.kind];
  let e: Foe = { ...e0, t: e0.t + dt, rest: Math.max(0, e0.rest - dt), big: Math.max(0, e0.big - dt) };
  const to = (act: FoeAct, extra: Partial<Foe> = {}): Foe => ({ ...e, act, t: 0, ...extra });
  const hover = def.fly ?? 0;
  // A boss at half its health is furious: quicker on its feet, quicker to strike, its own move more often.
  const fury = furious(e) ? 1 : 0;
  const speed = def.speed * (1 + 0.3 * fury);
  // Who it goes for: the nearest player standing.
  let target: Seen | null = null;
  for (const p of players) if (!target || Math.hypot(p.x - e.x, p.y - e.y) < Math.hypot(target.x - e.x, target.y - e.y)) target = p;
  const strike = (s: Omit<Strike, 'id' | 'at' | 'x' | 'y' | 'z' | 'f' | 'top'> & { top?: number }) => w.strikes.push({ id: w.nextId++, at: w.clock, x: e.x, y: e.y, z: e.z, f: e.f, top: 120, ...s, dmg: Math.round(s.dmg * harm) });

  switch (e.act) {
    case 'enter': {
      // Walking in from the side, or falling in from the sky.
      const inside = e.x > 40 && e.x < ARENA_W - 40;
      e.f = e.x < ARENA_W / 2 ? 1 : -1;
      e.vx = inside ? 0 : e.f * def.speed; e.vy = 0;
      if (inside && e.z <= hover && e.vz <= 0) e = to('walk');
      break;
    }
    case 'walk': {
      if (!target) { e.vx = 0; e.vy = 0; break; }
      // Each to a place of its own beside the target (`SLOTS`), not all onto one spot: by id among those going for the
      // same player on the same side, two up close, the rest waiting their turn behind; round to the far side when this
      // one is crowded (by two more), where the arena has room. Foes that shoot keep their distance, on a lane by id.
      const keep = def.shoots ? def.shoots.range * 0.75 : def.reach * 0.7 + 10;
      const t = target;
      const melee = !def.shoots && !def.boss;
      const mates = melee ? w.foes.filter((o) => o.id !== e.id && foeUp(o) && o.act !== 'enter' && !FOE[o.kind].shoots && !FOE[o.kind].boss && nearest(o, players) === t) : [];
      const crowd = (sd: number) => mates.filter((o) => Math.sign(o.x - t.x) === sd).length;
      let side = t.x >= e.x ? -1 : 1;
      if (melee && crowd(side) >= crowd(-side) + 2 && t.x - side * keep > 40 && t.x - side * keep < ARENA_W - 40) side = -side;
      const rank = mates.filter((o) => Math.sign(o.x - t.x) === side && o.id < e.id).length;
      const slot = melee ? SLOTS[Math.min(rank, SLOTS.length - 1)]! : [0, def.boss ? 0 : ((e.id % 3) - 1) * 12] as const;
      const back = melee ? slot[0] + Math.max(0, rank - SLOTS.length + 1) * 30 : 0;
      const gx = t.x + side * (keep + back), gy = Math.max(0, Math.min(DEPTH, t.y + slot[1]));
      const dx = gx - e.x, dy = gy - e.y, d = Math.hypot(dx, dy * 1.5);
      e.f = target.x >= e.x ? 1 : -1;
      if (d > 8) { e.vx = (dx / Math.max(d, 1)) * speed; e.vy = ((dy * 1.5) / Math.max(d, 1)) * speed * 0.6; } else { e.vx = 0; e.vy = 0; }
      const lined = Math.abs(target.y - e.y) < (def.shoots ? 18 : 20);
      const near = def.shoots ? Math.abs(target.x - e.x) < def.shoots.range : Math.abs(target.x - e.x) < def.reach + 24;
      if (def.big && e.big <= 0 && Math.abs(target.x - e.x) < 320) e = to('big', { vx: 0, vy: 0 });
      // Two at most wind up on one player at once.
      else if (lined && near && e.rest <= 0 && w.foes.filter((o) => o.id !== e.id && o.act === 'wind' && !FOE[o.kind].shoots && Math.abs(o.x - t.x) < 120 && Math.abs(o.y - t.y) < 40).length < 2) e = to('wind', { vx: 0, vy: 0 });
      break;
    }
    case 'wind':
      e.vx = 0; e.vy = 0;
      if (e.t >= def.wind) {
        // A boss that shoots strikes instead now and then, when the target is in its reach.
        const inReach = !!target && Math.abs(target.x - e.x) <= def.reach + 22;
        if (def.shoots && (!def.boss || !inReach || rand() < 0.5)) {
          const s = def.shoots;
          w.shots.push({ id: w.nextId++, kind: s.shot, x: e.x + e.f * (def.w / 2), y: e.y, z: e.z + Math.min(def.h * 0.55, 60), vx: e.f * s.speed, vy: 0, vz: 0, gone: 0, through: [] });
        } else strike({ reach: def.reach, depth: 24, r: 0, dmg: def.dmg, kx: 260, kz: def.boss ? 320 : 0, down: !!def.boss && rand() < 0.4 });
        e = to('rest', { rest: def.rest * (0.75 + rand() * 0.5) * (1 - 0.35 * fury) });
      }
      break;
    case 'big': {
      // A boss's own move: wound up longer, and hard to stand in.
      e.vx = 0; e.vy = 0;
      if (e.t >= 0.9) {
        // The mop sweeps along the floor: a jump clears it.
        if (e.kind === 'janitor') strike({ reach: 190, depth: 60, r: 0, dmg: 13, kx: 420, kz: 380, down: true, top: 45 });
        else if (e.kind === 'officer') for (const vy of [-110, -40, 40, 110]) w.shots.push({ id: w.nextId++, kind: 'foam', x: e.x + e.f * 40, y: e.y, z: 60, vx: e.f * 360, vy, vz: 0, gone: 0, through: [] });
        else strike({ reach: 0, depth: 0, r: 190, dmg: 9, kx: 560, kz: 300, down: true, top: 140 });
        e = to('rest', { rest: def.rest * (1 - 0.35 * fury), big: def.big!.every * (0.8 + rand() * 0.4) * (1 - 0.4 * fury) });
      }
      break;
    }
    case 'rest':
      e.vx *= Math.exp(-8 * dt); e.vy = 0;
      if (e.t >= 0.4) e = to('walk');
      break;
    case 'hurt':
      if (e.t >= e.stun) e = to('walk', { rest: Math.max(e.rest, 0.4) });
      break;
    case 'down':
      if (e.z <= hover && e.vz <= 0 && e.t >= 0.5 && e.drop === 0) e = to('rise');
      break;
    case 'rise':
      if (e.t >= (def.boss ? 0.3 : 0.7)) e = to('walk', { rest: Math.max(e.rest, 0.6) });
      break;
    case 'dead':
      break;
  }
  // Moving: knocks slow down on the ground, a foe up in the air (or out of a portal) falls.
  if ((e.act === 'hurt' || e.act === 'down' || e.act === 'dead') && e.z <= hover) { const k = Math.exp(-6 * dt); e.vx *= k; e.vy *= k; }
  e.x += e.vx * dt;
  e.y = Math.max(0, Math.min(DEPTH, e.y + e.vy * dt));
  // One still to land out of a portal lands, even caught at its hover height (a frame rounds its height down onto it).
  if (e.z > hover || e.vz > 0 || e.drop > 0) {
    e.vz -= GRAVITY * dt;
    e.z += e.vz * dt;
    if (e.z <= hover) {
      e.z = hover; e.vz = 0;
      if (e.drop > 0 && e.act !== 'dead') {
        // Out of the portal, onto the ground: hard.
        e.hp -= e.drop;
        e.drop = 0;
        if (e.hp <= 0) { e = { ...e, hp: 0, act: 'dead', t: 0 }; w.kills++; if (e.by) w.kos = { ...w.kos, [e.by]: (w.kos[e.by] ?? 0) + 1 }; }
      }
    }
  }
  if (e.act !== 'enter' && e.act !== 'dead') e.x = Math.max(20, Math.min(ARENA_W - 20, e.x));
  return e;
}

// On the wire, between players (client/gamelinks.ts): JSON, small, many times a second, on a channel that may drop or
// reorder any of them. Every field is checked: a friend's app may be another version, or broken. Numbers go rounded.

/** A shot as frames carry it: [id, kind, x, y, z, vx, vy, vz]. */
type ShotTuple = [number, number, number, number, number, number, number, number];
/** A hit as a player's frames carry it: [their hit's id, foe, damage, kx, kz, stun ms, flags (1 down, 2 portal)]. */
type HitTuple = [number, number, number, number, number, number, number];

/**
 * A player's fighter, twenty times a second. `r`: the round they play (0 for none); `n`: the newest they know (core
 * `leaderOf`); `go`: the round after which they asked to start the next (-1 for not asked); `ar`: the arena they are in.
 * `s`: their shots in the air; `hs`: their hits of the last moments, each with an id of its own (the leader takes each
 * once); `tk`: what they picked up of late; `hl`: a heal they gave, [id, x, y, r, hp].
 */
export type FighterFrame = {
  k: 'f'; r: number; n: number; go: number; ar: number;
  c: FighterId; x: number; y: number; z: number; vx: number; vy: number; vz: number; fc: 1 | -1; a: Act; t: number;
  hp: number; mp: number; lv: number; w: Weapon | null; am: number;
  /** Out of reach for so long yet (ms): a friend blinks on every screen, as on their own. */
  iv: number;
  s: ShotTuple[]; hs: HitTuple[]; tk: number[]; hl?: [number, number, number, number, number];
};

/** The world, from the leader, ten times a second, ordered by its clock (`q`). */
export type WorldFrame = {
  k: 'w'; q: number; n: number; st: number; lp: number; hm: number; ar: number; kl: number; sp: number; qu: number; go: 0 | 1; sh: number; o: 0 | 1 | 2;
  /** How long someone has waited at the arrow (ms); none from an older version. */
  wt?: number;
  /** Foes: [id, kind, x, y, z, vx, vy, vz, facing, hp, max, act, t ms, hits taken in the air (-1: falling out of a portal)]. */
  es: [number, number, number, number, number, number, number, number, number, number, number, number, number, number][];
  /** Items: [id, kind, x, y, z]. */
  it: [number, number, number, number, number][];
  ss: ShotTuple[];
  /** Strikes: [id, x, y, z, facing, reach, depth, r, dmg, kx, kz, down, age ms, top]. */
  sk: [number, number, number, number, number, number, number, number, number, number, number, number, number, number][];
  ko: [string, number][];
  ni: number; si: number; di: number; cl: number;
  /** The newest hit applied of each player's: [who, id]; none from an older version. */
  hw?: [string, number][];
};

export type Frame = FighterFrame | WorldFrame | RoundFrame;

const r0 = Math.round;
const shotTuple = (s: Shot): ShotTuple => [s.id, SHOTS.indexOf(s.kind), r0(s.x), r0(s.y), r0(s.z), r0(s.vx), r0(s.vy), r0(s.vz)];
const shotOf = (t: ShotTuple): Shot => ({ id: t[0], kind: SHOTS[t[1]]!, x: t[2], y: t[3], z: t[4], vx: t[5], vy: t[6], vz: t[7], gone: 0, through: [] });

export type Sent = { hits: { id: number; at: number; hit: Hit }[]; took: { id: number; at: number }[]; heal: { id: number; at: number; x: number; y: number; r: number; hp: number } | null };

export function fighterFrame(f: Fighter, opts: { r: number; n: number; go: number; ar: number; shots: readonly Shot[]; sent: Sent; now: number }): FighterFrame {
  const fresh = <T extends { at: number }>(l: readonly T[]) => l.filter((x) => opts.now - x.at < HIT_KEEP_MS);
  const hl = opts.sent.heal && opts.now - opts.sent.heal.at < HIT_KEEP_MS ? opts.sent.heal : null;
  return {
    k: 'f', r: opts.r, n: opts.n, go: opts.go, ar: opts.ar,
    c: f.c, x: r0(f.x), y: r0(f.y), z: r0(f.z), vx: r0(f.vx), vy: r0(f.vy), vz: r0(f.vz), fc: f.f, a: f.act, t: r0(f.t * 1000),
    hp: Math.ceil(f.hp), mp: r0(f.mp), lv: f.lives, w: f.w, am: f.am, iv: r0(Math.max(0, f.inv) * 1000),
    s: opts.shots.slice(-MAX_SHOTS).map(shotTuple),
    hs: fresh(opts.sent.hits).slice(-MAX_HITS).map(({ id, hit }) => [id, hit.e, r0(hit.dmg), r0(hit.kx), r0(hit.kz), r0(hit.st * 1000), (hit.down ? 1 : 0) | (hit.portal ? 2 : 0)]),
    tk: fresh(opts.sent.took).slice(-8).map((t) => t.id),
    ...(hl ? { hl: [hl.id, r0(hl.x), r0(hl.y), hl.r, hl.hp] } : {}),
  };
}
export const hitsOfFrame = (f: FighterFrame): { id: number; hit: Hit }[] =>
  f.hs.map((h) => ({ id: h[0], hit: { e: h[1], dmg: h[2], kx: h[3], kz: h[4], st: h[5] / 1000, down: (h[6] & 1) !== 0, ...((h[6] & 2) !== 0 ? { portal: true as const } : {}) } }));
/** A fighter as a friend's frame says, to draw and to count. */
export const fighterOfFrame = (fr: FighterFrame): Fighter => ({
  c: fr.c, x: fr.x, y: fr.y, z: fr.z, vx: fr.vx, vy: fr.vy, vz: fr.vz, f: fr.fc, act: fr.a, t: fr.t / 1000, hp: fr.hp, mp: fr.mp, lives: fr.lv, w: fr.w, am: fr.am, combo: 0, queued: false, inv: fr.iv / 1000, stun: 0, done: 0,
});
export const shotsOfFrame = (fr: FighterFrame | WorldFrame): Shot[] => (fr.k === 'f' ? fr.s : fr.ss).map(shotOf);

export function worldFrame(w: World, q: number): WorldFrame {
  return {
    k: 'w', q, n: w.n, st: w.stage, lp: w.lap, hm: r0(w.harm * 100), ar: w.arena, kl: w.kills, sp: w.spawned, qu: w.quota, go: w.go ? 1 : 0, sh: r0(w.shift * 1000), o: w.outcome, ...(w.waited > 0 ? { wt: r0(w.waited * 1000) } : {}),
    es: w.foes.slice(0, MAX_FOES + 2).map((e) => [e.id, FOES.indexOf(e.kind), r0(e.x), r0(e.y), r0(e.z), r0(e.vx), r0(e.vy), r0(e.vz), e.f, Math.ceil(e.hp), e.max, FOE_ACTS.indexOf(e.act), r0(e.t * 1000), e.drop > 0 ? -1 : e.jug ?? 0]),
    it: w.items.slice(0, MAX_ITEMS).map((i) => [i.id, ITEMS.indexOf(i.kind), r0(i.x), r0(i.y), r0(i.z)]),
    ss: w.shots.slice(-MAX_SHOTS).map(shotTuple),
    sk: w.strikes.slice(-12).map((s) => [s.id, r0(s.x), r0(s.y), r0(s.z), s.f, s.reach, s.depth, s.r, s.dmg, s.kx, s.kz, s.down ? 1 : 0, r0((w.clock - s.at) * 1000), s.top]),
    ko: Object.entries(w.kos).slice(0, MAX_PLAYERS),
    ...(Object.keys(w.marks).length ? { hw: Object.entries(w.marks).slice(0, MAX_PLAYERS) } : {}),
    ni: w.nextId, si: r0(w.spawnIn * 1000), di: r0(w.dropIn * 1000), cl: r0(w.clock * 1000),
  };
}

/** The world as the leader's frame says: a follower's copy, which it goes on with if it comes to lead. */
export function worldOfFrame(f: WorldFrame): World {
  const clock = f.cl / 1000;
  return {
    n: f.n, stage: f.st, lap: f.lp, harm: f.hm / 100, arena: f.ar, kills: f.kl, spawned: f.sp, quota: f.qu, go: f.go === 1, waited: (f.wt ?? 0) / 1000, shift: f.sh / 1000, outcome: f.o,
    foes: f.es.map((e) => ({ id: e[0], kind: FOES[e[1]]!, x: e[2], y: e[3], z: e[4], vx: e[5], vy: e[6], vz: e[7], f: e[8] >= 0 ? 1 : -1, hp: e[9], max: e[10], act: FOE_ACTS[e[11]]!, t: e[12] / 1000, stun: 0.3, rest: 0.5, big: 2, drop: e[13] < 0 ? 1 : 0, jug: Math.max(0, e[13]) })),
    items: f.it.map((i) => ({ id: i[0], kind: ITEMS[i[1]]!, x: i[2], y: i[3], z: i[4] })),
    shots: f.ss.map(shotOf),
    strikes: f.sk.map((s) => ({ id: s[0], x: s[1], y: s[2], z: s[3], f: s[4] >= 0 ? 1 : -1, reach: s[5], depth: s[6], r: s[7], dmg: s[8], kx: s[9], kz: s[10], down: s[11] === 1, at: clock - s[12] / 1000, top: s[13] })),
    kos: Object.fromEntries(f.ko),
    marks: Object.fromEntries(f.hw ?? []),
    nextId: f.ni, spawnIn: f.si / 1000, dropIn: f.di / 1000, clock,
  };
}

const BIG = 1_000_000_000;
const int = (v: unknown, lo = -BIG, hi = BIG): v is number => Number.isSafeInteger(v) && (v as number) >= lo && (v as number) <= hi;
const tuple = (v: unknown, len: number, check: (x: unknown, i: number) => boolean): boolean => Array.isArray(v) && v.length === len && v.every(check);
const list = <T>(v: unknown, most: number, each: (x: unknown) => boolean): v is T[] => Array.isArray(v) && v.length <= most && v.every(each);
/**
 * A kind, an act or a weapon this version does not know, from a newer one, costs only its own entry: a shot, a foe or an
 * item is left out, a fighter shown as Packo, standing, empty-handed.
 */
const ints = (v: unknown, len: number): boolean => Array.isArray(v) && v.length >= len && v.length <= len + 8 && v.every((x) => int(x));
/** A tuple cut to the fields this version knows: a newer one's may be longer. */
const cut = <T extends number[]>(v: T[], len: number): T[] => v.map((t) => t.slice(0, len) as T);
const within = (i: number, of: readonly unknown[]): boolean => i >= 0 && i < of.length;
const word = (v: unknown): v is string => typeof v === 'string' && v.length <= 32;
const shotsKnown = (v: ShotTuple[]): ShotTuple[] => v.filter((t) => within(t[1], SHOTS));
const isAct = (v: unknown): v is Act => typeof v === 'string' && (ACTS as readonly string[]).includes(v);
const isWeapon = (v: unknown): v is Weapon => typeof v === 'string' && v !== 'munchies' && (ITEMS as readonly string[]).includes(v);

/** A frame from another player, or null for anything off. */
export function parseFrame(text: unknown): Frame | null {
  const v = frameFields(text);
  if (!v) return null;
  if (v['k'] === 'r') return parseRoundFrame(v);
  if (v['k'] === 'f') {
    const { r, n, go, ar, c, x, y, z, vx, vy, vz, fc, a, t, hp, mp, lv, w, am, iv, s, hs, tk, hl } = v;
    if (!int(r, 0) || !int(n, 0) || !int(go, -1) || !int(ar, 0) || !word(c)) return null;
    if (![x, y, z, vx, vy, vz].every((q) => int(q))) return null;
    if ((fc !== 1 && fc !== -1) || !word(a) || !int(t, 0) || !int(hp, 0, 1000) || !num(mp, MP_MAX) || !int(lv, 0) || !(w === null || word(w)) || !int(am, 0, 99)) return null;
    if (!list<ShotTuple>(s, MAX_SHOTS, (q) => ints(q, 8)) || !list<HitTuple>(hs, MAX_HITS, (h) => Array.isArray(h) && int(h[0], 0, Number.MAX_SAFE_INTEGER) && ints(h.slice(1), 6)) || !list<number>(tk, 8, (q) => int(q, 0))) return null;
    // A heal as Hose Whirl gives one: a little, near (anything else is left out).
    const heal = ints(hl, 5) && int((hl as number[])[3], 0, 400) && int((hl as number[])[4], 0, 100) ? ((hl as number[]).slice(0, 5) as [number, number, number, number, number]) : undefined;
    const weapon = w !== null && isWeapon(w) ? w : null;
    return {
      k: 'f', r: r as number, n: n as number, go: go as number, ar: Math.min(ar as number, ARENAS - 1), c: isFighter(c) ? c : 'pack', x: x as number, y: y as number, z: z as number,
      vx: vx as number, vy: vy as number, vz: vz as number, fc, a: isAct(a) ? a : 'idle', t: t as number, hp: hp as number, mp: mp as number, lv: Math.min(lv as number, LIVES),
      w: weapon, am: weapon ? (am as number) : 0, iv: int(iv, 0, 10_000) ? iv : 0, s: shotsKnown(cut(s, 8)), hs: cut(hs, 7), tk, ...(heal ? { hl: heal } : {}),
    };
  }
  if (v['k'] === 'w') {
    const { q, n, st, lp, hm, ar, kl, sp, qu, go, sh, o, es, it, ss, sk, ko, ni, si, di, cl, wt, hw } = v;
    if (!int(q, 0, Number.MAX_SAFE_INTEGER) || !int(n, 0) || !int(st, 0) || !int(lp, 0) || !int(hm, 1, 1000) || !int(ar, 0) || !int(kl, 0) || !int(sp, 0) || !int(qu, 0) || (go !== 0 && go !== 1) || !int(sh, 0) || (o !== 0 && o !== 1 && o !== 2)) return null;
    if (!list<WorldFrame['es'][number]>(es, MAX_FOES + 2, (e) => ints(e, 14))) return null;
    if (!list<WorldFrame['it'][number]>(it, MAX_ITEMS, (i) => ints(i, 5))) return null;
    if (!list<ShotTuple>(ss, MAX_SHOTS, (q) => ints(q, 8)) || !list(sk, 12, (s) => ints(s, 14))) return null;
    const tallied = (v: unknown, hi = BIG): v is [string, number][] => list(v, MAX_PLAYERS, (e) => Array.isArray(e) && e.length === 2 && isWho(e[0]) && int(e[1], 0, hi));
    if (!tallied(ko)) return null;
    if (!int(ni, 0) || !int(si) || !int(di) || !int(cl, 0)) return null;
    // A stage, a lap or an arena past what this version knows (a newer one's) is taken as one it does; a foe it does not
    // know is left out, and not counted as come in, so the arena can still be cleared by who leads after.
    const foes = cut(es, 14).filter((e) => within(e[1], FOES) && within(e[11], FOE_ACTS));
    const unknown = (es as unknown[]).length - foes.length;
    return { k: 'w', q: q as number, n: n as number, st: (st as number) % STAGES.length, lp: Math.min(lp as number, 9), hm: hm as number, ar: Math.min(ar as number, ARENAS - 1), kl: kl as number, sp: Math.max(0, (sp as number) - unknown), qu: qu as number, go, sh: sh as number, o, es: foes, it: cut(it, 5).filter((i) => within(i[1], ITEMS)), ss: shotsKnown(cut(ss, 8)), sk: cut(sk as WorldFrame['sk'], 14), ko: ko as [string, number][], ni: ni as number, si: si as number, di: di as number, cl: cl as number, ...(int(wt, 0, ARROW_WAIT_S * 1000) ? { wt: wt as number } : {}), ...(tallied(hw, Number.MAX_SAFE_INTEGER) ? { hw } : {}) };
  }
  return null;
}

// The rounds, as Puff Puff Pow plays them (core/rounds.ts): picking fighters while it waits; anyone's Start counts the
// round down, with everyone there in it; a friend who comes in during the play joins it, as in an arcade; it is over when
// the boss is down or everyone is down for good, and back to picking a while after.

/**
 * A player as the leader counts them, heard from of late: the round after which they asked to start the next, or, during
 * one, the round they asked to jump into (-1 for neither).
 */
export type Present = { who: string; go: number };

/** The most who fight in one round, as many as a call holds (ADR 0001); more watch. */
export const MAX_FIGHTERS = 8;

export function advance(r: Round, now: number, here: readonly Present[], outcome: 0 | 1 | 2): Round {
  const ms = now - r.since;
  const who = here.map((p) => p.who).sort();
  const count = (n: number): Round => ({ n, phase: 'count', since: now, players: who.slice(0, MAX_FIGHTERS), winner: null, wins: r.wins });
  switch (r.phase) {
    case 'wait':
      return here.some((p) => p.go === r.n) && here.length > 0 ? count(r.n + 1) : r;
    case 'count':
      if (!here.length) return { ...r, phase: 'wait', since: now, players: [] };
      if (who.slice(0, MAX_FIGHTERS).join() !== r.players.join()) return { ...r, players: who.slice(0, MAX_FIGHTERS) };
      return ms >= COUNT_MS ? { ...r, phase: 'play', since: now } : r;
    case 'play': {
      // Who comes in now and asks to play too.
      const joined = here.filter((p) => p.go === r.n && !r.players.includes(p.who)).map((p) => p.who);
      const players = joined.length && r.players.length < MAX_FIGHTERS ? [...r.players, ...joined].slice(0, MAX_FIGHTERS) : r.players;
      // Everyone in it gone (left the game, or not heard from): over, lost, so whoever watches can start another.
      if (!here.some((p) => players.includes(p.who))) return { n: r.n, phase: 'over', since: now, players, winner: null, wins: r.wins };
      if (outcome !== 0) {
        const wins = { ...r.wins };
        if (outcome === 1) for (const p of players) wins[p] = (wins[p] ?? 0) + 1;
        return { n: r.n, phase: 'over', since: now, players, winner: null, wins };
      }
      return players === r.players ? r : { ...r, players };
    }
    case 'over':
      return ms >= OVER_MS ? { n: r.n, phase: 'wait', since: now, players: [], winner: null, wins: r.wins } : r;
  }
}

/** What the suite reads of the game (`window.__daveGame`). */
export type BrawlView = {
  game: 'brawl';
  phase: Round['phase']; round: number; leader: string | null; leading: boolean; playing: boolean; connected: number;
  /** The fighter I picked, and the round after which I asked to start (or which I asked to jump into), -1 for none. */
  pick: FighterId; go: number;
  me: { arena: number; c: FighterId; x: number; y: number; z: number; act: Act; hp: number; mp: number; lives: number; w: Weapon | null; am: number; shots: number };
  others: { key: string; c: FighterId; x: number; y: number; act: Act; hp: number; w: Weapon | null; shots: number }[];
  world: { stage: number; arena: number; kills: number; quota: number; go: boolean; outcome: 0 | 1 | 2; foes: { id: number; kind: FoeKind; x: number; y: number; hp: number; act: FoeAct }[]; items: { id: number; kind: ItemKind; x: number; y: number }[]; kos: Record<string, number> };
  wins: Record<string, number>;
};
