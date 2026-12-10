// Puff Puff Pow played by bots, with the game's own rules (core/brawl.ts), over a perfect network: every app's fighter
// and the leader's world in one loop, as client/brawl.ts runs them. For test/brawl.test.ts: how long a round takes, and
// how often a crowd of bots clears it.
import {
  ARENA_W, DEPTH, EXIT_ZONE, FIGHTER, FIGHTERS, NO_INPUT, applyHits, arrived, fed, blowHits, fighterAt, foeTarget, healed, hitOf, hurt, isBossArena, shotHit, shotTouches,
  startOf, stepFighter, stepShot, stepWorld, strikeHit, strikeHits, taken, worldOf, type Fighter, type FighterId, type Hit, type Input, type Shot, type World,
} from '../src/core/brawl';

/** The same dice every run of a seed. */
export function dice(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Bot = { who: string; f: Fighter; shots: Shot[]; arena: number; think: number; plan: Input };

/**
 * A bot's buttons: to the nearest foe, lined up with it, and hit it; the special when a few are near; over what lies on
 * the ground on the way; to the right once the arrow is up. `slack` is how long it takes to think again (s), a human's
 * reaction.
 */
function think(b: Bot, w: World, rand: () => number): Input {
  const f = b.f;
  const foes = w.foes.map(foeTarget).filter((e) => e.alive);
  if (w.go && !foes.length) return { ...NO_INPUT, x: 1, y: 0 };
  let best = foes[0];
  for (const e of foes) if (Math.hypot(e.x - f.x, e.y - f.y) < Math.hypot(best!.x - f.x, best!.y - f.y)) best = e;
  const item = w.items.find((i) => i.z <= 0 && Math.abs(i.x - f.x) < 160 && (i.kind === 'munchies' ? f.hp < FIGHTER[f.c].hp * 0.6 : !f.w));
  if (item && (!best || Math.abs(best.x - f.x) > 120)) {
    const dx = item.x - f.x, dy = item.y - f.y;
    if (Math.abs(dx) < 20 && Math.abs(dy) < 14) return { ...NO_INPUT, hit: true };
    return { ...NO_INPUT, x: Math.sign(dx) * Math.min(1, Math.abs(dx) / 30), y: Math.sign(dy) * Math.min(1, Math.abs(dy) / 20) };
  }
  // A shot coming along its lane: out of the way, up or down, as a friend would step.
  const coming = w.shots.find((s) => Math.abs(s.y - f.y) < 30 && (f.x - s.x) * Math.sign(s.vx) > 0 && Math.abs(f.x - s.x) < 220);
  if (coming) return { ...NO_INPUT, y: f.y > DEPTH / 2 ? -1 : 1 };
  if (!best) return { ...NO_INPUT, x: f.x < ARENA_W / 2 ? 0.5 : 0 };
  const near = foes.filter((e) => Math.hypot(e.x - f.x, e.y - f.y) < 160).length;
  if (f.mp >= FIGHTER[f.c].special.mp && near >= 2 && rand() < 0.5) return { ...NO_INPUT, special: true, x: Math.sign(best.x - f.x) };
  const ranged = f.w && f.w !== 'bat' && f.w !== 'blower';
  const want = ranged ? 220 : FIGHTER[f.c].reach * 0.7 + best.w / 2;
  const side = best.x >= f.x ? -1 : 1;
  const dx = best.x + side * want - f.x, dy = best.y - f.y;
  const lined = Math.abs(dy) < 12;
  if (lined && Math.abs(dx) < (ranged ? 200 : 14)) {
    // Facing it, then hitting.
    if ((best.x - f.x) * f.f < 0) return { ...NO_INPUT, x: Math.sign(best.x - f.x) * 0.3 };
    return { ...NO_INPUT, hit: true };
  }
  return { ...NO_INPUT, x: Math.abs(dx) > 8 ? Math.sign(dx) * Math.min(1, Math.abs(dx) / 40) : 0, y: Math.abs(dy) > 4 ? Math.sign(dy) * Math.min(1, Math.abs(dy) / 20) : 0, jump: rand() < 0.002 };
}

export type Played = { /** When each arena after the first came, and the end (s). */ splits: number[]; seconds: number; outcome: 0 | 1 | 2; arena: number; kos: number; specials: number; picked: number; deaths: number };

/** One round of `crowd` bots (fighters in turn from `first`), up to `most` seconds. */
export function playRound(opts: { crowd: number; seed: number; first?: number; slack?: number; most?: number }): Played {
  const rand = dice(opts.seed);
  const step = 1 / 30;
  const slack = opts.slack ?? 0.25;
  const bots: Bot[] = [];
  for (let i = 0; i < opts.crowd; i++) {
    const c: FighterId = FIGHTERS[((opts.first ?? 0) + i * 4) % FIGHTERS.length]!;
    const at = startOf(i, opts.crowd);
    bots.push({ who: `bot${String(i).padStart(8, '0')}`, f: fighterAt(c, at.x, at.y), shots: [], arena: 0, think: rand() * slack, plan: NO_INPUT });
  }
  // The round's number picks its stage: every stage and boss in turn, by the seed.
  let w = worldOf(1 + (opts.seed % 3), opts.crowd);
  const seenStrikes = new Set<number>();
  const seenShots = new Map<string, Set<number>>();
  let specials = 0, picked = 0, deaths = 0;
  const splits: number[] = [];
  for (let t = 0; t < (opts.most ?? 900); t += step) {
    const hits: { who: string; hit: Hit }[] = [];
    for (const b of bots) {
      if (w.arena !== b.arena) { const at = startOf(bots.indexOf(b), bots.length); b.f = arrived(b.f, at.x, at.y); b.arena = w.arena; b.shots = []; }
      b.think -= step;
      let input: Input = { ...b.plan, hit: false, jump: false, special: false };
      if (b.think <= 0) { b.plan = think(b, w, rand); input = b.plan; b.think = slack * (0.6 + rand() * 0.8); }
      const targets = w.foes.map(foeTarget);
      const was = b.f.act;
      const r = stepFighter(b.f, input, step, targets, w.items);
      b.f = r.f;
      if (r.f.act === 'special' && was !== 'special') specials++;
      for (const o of r.out) {
        if (o.k === 'blow') { const ids = blowHits(o.blow, targets); for (const id of ids) hits.push({ who: b.who, hit: hitOf(o.blow, targets.find((e) => e.id === id)!) }); b.f = fed(b.f, ids.length); }
        if (o.k === 'shot') b.shots.push({ ...o.shot, id: Math.floor(rand() * 1e9) });
        if (o.k === 'pick') { w = taken(w, o.id); picked++; }
        if (o.k === 'heal') for (const m of bots) if (Math.hypot(m.f.x - o.x, m.f.y - o.y) <= o.r) m.f = healed(m.f, o.hp);
      }
      b.shots = b.shots.flatMap((s) => { const s2 = stepShot(s, step, targets); for (const h of s2.hits) hits.push({ who: b.who, hit: h }); b.f = fed(b.f, s2.hits.length); return s2.shot ? [s2.shot] : []; });
    }
    w = applyHits(w, hits);
    const arenaWas = w.arena;
    w = stepWorld(w, bots.map((b) => ({ who: b.who, x: b.f.x, y: b.f.y, z: b.f.z, alive: b.f.act !== 'ko' && b.f.act !== 'out', active: b.arena === w.arena, out: b.f.act === 'out' })), step, rand);
    if (w.arena !== arenaWas) splits.push(Math.round(t));
    // The foes' blows and shots, each judged by the bot's own app.
    for (const b of bots) {
      const was = b.f.act;
      for (const s of w.strikes) {
        const key = s.id * 16 + bots.indexOf(b);
        if (seenStrikes.has(key)) continue;
        seenStrikes.add(key);
        if (strikeHits(s, b.f)) b.f = hurt(b.f, strikeHit(s, b.f));
      }
      const mine = seenShots.get(b.who) ?? new Set<number>();
      seenShots.set(b.who, mine);
      for (const s of w.shots) if (!mine.has(s.id) && shotTouches(s, b.f)) { mine.add(s.id); b.f = hurt(b.f, shotHit(s, w.harm)); }
      if (was !== 'ko' && b.f.act === 'ko') deaths++;
    }
    if (w.outcome !== 0) return { splits: [...splits, Math.round(t)], seconds: Math.round(t), outcome: w.outcome, arena: w.arena, kos: Object.values(w.kos).reduce((a, n) => a + n, 0), specials, picked, deaths };
    // The arrow up and nobody near the exit: a bot that dawdles is walked over (a human would be told to).
    if (w.go && !isBossArena(w)) for (const b of bots) if (b.f.x < ARENA_W - EXIT_ZONE && w.foes.every((e) => e.act === 'dead')) b.plan = { ...NO_INPUT, x: 1 };
  }
  return { splits, seconds: opts.most ?? 900, outcome: 0, arena: w.arena, kos: Object.values(w.kos).reduce((a, n) => a + n, 0), specials, picked, deaths };
}
