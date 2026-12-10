import { describe, expect, it } from 'vitest';
import {
  ARENAS, ARENA_W, ARROW_WAIT_S, COUNT_MS, DEPTH, EXIT_ZONE, FIGHTER, FIGHTERS, FOE, FOES, LIVES, MAX_FIGHTERS, NO_INPUT, OVER_MS, STAGES, advance, applyHits, blowHits, fighterAt, fighterFrame, fighterOf,
  arrived, backIn, canBeHit, fed, furious, lapFor, fighterOfFrame, firstRound, foeHit, foeTarget, stageFor, hitsOfFrame, hurt, parseFrame, targetOf, quotaOf, stepFighter, stepShot, stepWorld, strikeHits, taken, worldFrame, worldOf,
  worldOfFrame, type Fighter, type Foe, type Input, type Out, type Seen, type Shot, type Target, type World,
} from '../src/core/brawl';
import { dice, playRound } from './brawlsim';

// Puff Puff Pow's rules (core/brawl.ts): a fighter's moves, the hits, the foes, the arenas and the rounds, its frames on
// the wire; and whole rounds played by bots (test/brawlsim.ts), which must take three to four minutes and be won by a crowd.

const press = (k: Partial<Input>): Input => ({ ...NO_INPUT, ...k });
/** A fighter run for `s` seconds on one input (the presses only at the first step), with everything it brought about. */
function run(f: Fighter, s: number, input: Input, foes: Target[] = [], ground: { id: number; kind: 'pistol' | 'rocket' | 'munchies'; x: number; y: number; z: number }[] = []): { f: Fighter; out: Out[] } {
  const out: Out[] = [];
  for (let t = 0, first = true; t < s; t += 1 / 30, first = false) {
    const r = stepFighter(f, first ? input : { ...input, hit: false, jump: false, special: false }, 1 / 30, foes, ground);
    f = r.f;
    out.push(...r.out);
  }
  return { f, out };
}
const foe = (id: number, x: number, y: number, extra: Partial<Foe> = {}): Foe => ({ id, kind: 'jogger', x, y, z: 0, vx: 0, vy: 0, vz: 0, f: -1, hp: 44, max: 44, act: 'walk', t: 0, stun: 0, rest: 5, big: 0, drop: 0, ...extra });
const seen = (x: number, extra: Partial<Seen> = {}): Seen => ({ who: 'aaaaaaaaaaa', x, y: 90, z: 0, alive: true, active: true, out: false, ...extra });

describe('fighters', () => {
  it('nine of them, each with a special of its own, and everyone starts with one picked from their key', () => {
    expect(FIGHTERS).toHaveLength(9);
    expect(new Set(FIGHTERS.map((c) => FIGHTER[c].special.name)).size).toBe(9);
    expect(FIGHTERS).toContain(fighterOf('Zr9q-abcdef'));
    expect(fighterOf('Zr9q-abcdef')).toBe(fighterOf('Zr9q-abcdef'));
  });

  it('a punch lands once, in front; the third of a combo knocks down', () => {
    const f = fighterAt('pack', 200, 90);
    const ahead = [foeTarget(foe(1, 250, 90))];
    const one = run(f, 0.35, press({ hit: true }), ahead);
    const blows = one.out.filter((o) => o.k === 'blow');
    expect(blows).toHaveLength(1);
    expect(blowHits(blows[0]!.k === 'blow' ? blows[0]!.blow : (null as never), ahead)).toEqual([1]);
    // Behind is not hit.
    expect(blowHits(blows[0]!.k === 'blow' ? blows[0]!.blow : (null as never), [foeTarget(foe(2, 150, 90))])).toEqual([]);
    // Three presses: three blows, the last down.
    let g = f; const all: Out[] = [];
    for (let i = 0; i < 30; i++) { const r = stepFighter(g, press({ hit: i % 5 === 0 }), 1 / 30, ahead, []); g = r.f; all.push(...r.out); }
    const combo = all.flatMap((o) => (o.k === 'blow' ? [o.blow] : []));
    expect(combo.map((b) => b.down)).toEqual([false, false, true]);
    expect(combo[2]!.dmg).toBeGreaterThan(combo[0]!.dmg);
  });

  it('jumps and lands; walks no further than the arena', () => {
    const up = run(fighterAt('joint', 100, 90), 0.2, press({ jump: true }));
    expect(up.f.z).toBeGreaterThan(50);
    expect(run(up.f, 1, NO_INPUT).f.z).toBe(0);
    expect(run(fighterAt('joint', 100, 90), 20, press({ x: 1, y: 1 })).f).toMatchObject({ x: ARENA_W - 20, y: DEPTH });
  });

  it('picks up a weapon by hitting over it, uses it up, and munchies heal', () => {
    const f = fighterAt('pipe', 300, 90);
    const picked = run(f, 0.1, press({ hit: true }), [], [{ id: 7, kind: 'pistol', x: 310, y: 92, z: 0 }]);
    expect(picked.out).toContainEqual({ k: 'pick', id: 7 });
    expect(picked.f).toMatchObject({ w: 'pistol', am: 12 });
    let g = picked.f; let shots = 0;
    for (let i = 0; i < 12; i++) { const r = run(g, 0.3, press({ hit: true })); g = r.f; shots += r.out.filter((o) => o.k === 'shot').length; }
    expect(shots).toBe(12);
    expect(g.w).toBeNull();
    // The last round goes, and a blow lands before the throw is done: the empty weapon is gone all the same.
    const last = run({ ...picked.f, am: 1 }, 0.15, press({ hit: true })).f;
    expect(last).toMatchObject({ act: 'use' });
    expect(hurt(last, { dmg: 5, kx: 0, kz: 0, st: 0.3, down: false })).toMatchObject({ w: null, am: 0 });
    const ate = run({ ...f, hp: 20 }, 0.1, press({ hit: true }), [], [{ id: 8, kind: 'munchies', x: 300, y: 90, z: 0 }]);
    expect(ate.f.hp).toBe(65);
    // Another weapon over the one in hand: fired while that one is more than half full, then swapped; the same one: filled up.
    const fired = run({ ...picked.f, am: 7 }, 0.1, press({ hit: true }), [], [{ id: 9, kind: 'rocket', x: 300, y: 90, z: 0 }]);
    expect(fired.f).toMatchObject({ w: 'pistol', act: 'use' });
    const swapped = run({ ...picked.f, am: 6 }, 0.1, press({ hit: true }), [], [{ id: 9, kind: 'rocket', x: 300, y: 90, z: 0 }]);
    expect(swapped.f).toMatchObject({ w: 'rocket' });
    expect(run({ ...picked.f, am: 3 }, 0.1, press({ hit: true }), [], [{ id: 10, kind: 'pistol', x: 300, y: 90, z: 0 }]).f).toMatchObject({ w: 'pistol', am: 12 });
  });

  it('every special costs puff and hurts a foe beside them', () => {
    for (const c of FIGHTERS) {
      const f = { ...fighterAt(c, 400, 90), mp: 100 };
      const near = [foeTarget(foe(1, 460, 90)), foeTarget(foe(2, 470, 96))];
      const r = run(f, 2.5, press({ special: true }), near);
      expect(r.f.mp, c).toBeLessThan(100 - FIGHTER[c].special.mp + 20);
      // Blows that hit, or shots that do.
      let hit = r.out.some((o) => o.k === 'blow' && blowHits(o.blow, near).length > 0);
      for (const o of r.out) if (o.k === 'shot') { let s: Parameters<typeof stepShot>[0] | null = { ...o.shot, id: 1 }; for (let i = 0; i < 60 && s; i++) { const n = stepShot(s, 1 / 30, near); if (n.hits.length) hit = true; s = n.shot; } }
      expect(hit, c).toBe(true);
    }
    // Not without the puff for it.
    expect(run({ ...fighterAt('bong', 400, 90), mp: 10 }, 0.1, press({ special: true })).f.act).not.toBe('special');
  });

  it('hurt, knocked down, then out of a life and back, three lives and out', () => {
    let f = fighterAt('vape', 300, 90);
    f = hurt(f, { dmg: 10, kx: 100, kz: 0, st: 0.3, down: false });
    expect(f).toMatchObject({ act: 'hurt', hp: FIGHTER.vape.hp - 10 });
    // Down: nothing more lands until up again.
    f = hurt(run(f, 1, NO_INPUT).f, { dmg: 10, kx: 100, kz: 300, st: 0.3, down: true });
    expect(hurt(f, { dmg: 50, kx: 0, kz: 0, st: 0, down: false })).toBe(f);
    for (let life = LIVES - 1; life >= 0; life--) {
      f = run(f, 3, NO_INPUT).f;
      f = hurt({ ...f, inv: 0, act: 'idle' }, { dmg: 999, kx: 0, kz: 0, st: 0, down: false });
      expect(f).toMatchObject({ act: 'ko', lives: life });
    }
    expect(run(f, 4, NO_INPUT).f.act).toBe('out');
  });

  it('hurt in the air comes down before it can jump again', () => {
    let f = run(fighterAt('pack', 300, 90), 0.05, press({ jump: true })).f;
    f = hurt(f, { dmg: 5, kx: 0, kz: 0, st: 0.35, down: false });
    f = run(f, 0.4, NO_INPUT).f;
    expect(f.z).toBeGreaterThan(0);
    expect(f.act).toBe('air');
    expect(run(f, 0.05, press({ jump: true })).f.vz).toBeLessThan(0);
  });
});

describe('foes and the world', () => {
  it('a boss shrugs off what does not knock it down, and a foe goes down for good at none left', () => {
    const boss = foe(1, 300, 90, { kind: 'janitor', hp: 500, max: 500 });
    expect(foeHit(boss, { e: 1, dmg: 10, kx: 50, kz: 0, st: 0.3, down: false })).toMatchObject({ act: 'walk', hp: 490 });
    expect(foeHit(boss, { e: 1, dmg: 10, kx: 50, kz: 300, st: 0.3, down: true })).toMatchObject({ act: 'hurt' });
    expect(foeHit(foe(2, 0, 0), { e: 2, dmg: 99, kx: 50, kz: 0, st: 0.3, down: false }).act).toBe('dead');
  });

  it('kills count to who dealt them, a strike hits who stands in it, and an item taken is gone', () => {
    let w: World = { ...worldOf(1, 1), foes: [foe(1, 300, 90)], items: [{ id: 9, kind: 'bat', x: 100, y: 90, z: 0 }] };
    w = applyHits(w, [{ who: 'bbbbbbbbbbb', hit: { e: 1, dmg: 50, kx: 1, kz: 0, st: 0, down: false } }]);
    expect(w).toMatchObject({ kills: 1, kos: { bbbbbbbbbbb: 1 } });
    expect(taken(w, 9).items).toEqual([]);
    const f = fighterAt('pack', 340, 90);
    expect(strikeHits({ id: 1, x: 300, y: 90, z: 0, f: 1, reach: 50, depth: 24, r: 0, dmg: 9, kx: 1, kz: 0, down: false, at: 0, top: 120 }, f)).toBe(true);
    expect(strikeHits({ id: 1, x: 300, y: 90, z: 0, f: -1, reach: 50, depth: 24, r: 0, dmg: 9, kx: 1, kz: 0, down: false, at: 0, top: 120 }, f)).toBe(false);
    expect(strikeHits({ id: 1, x: 300, y: 90, z: 0, f: 1, reach: 50, depth: 24, r: 0, dmg: 9, kx: 1, kz: 0, down: false, at: 0, top: 120 }, { ...f, y: 150 })).toBe(false);
  });

  it('foes come in up to the quota; the arrow shows once enough are down; the next arena only once everyone standing is at the edge', () => {
    const rand = dice(3);
    let w = worldOf(1, 2);
    expect(w.quota).toBe(quotaOf(0, 2));
    for (let i = 0; i < 30 * 20; i++) w = stepWorld(w, [seen(100), seen(120)], 1 / 30, rand);
    expect(w.foes.length).toBeGreaterThan(0);
    expect(w.spawned).toBeLessThanOrEqual(w.quota);
    w = { ...w, kills: w.quota, foes: [] };
    w = stepWorld(w, [seen(100), seen(120)], 1 / 30, rand);
    expect(w.go).toBe(true);
    // One at the edge, one not: no further. One down for now does not hold them up, one not heard from neither.
    w = stepWorld(w, [seen(ARENA_W - 10), seen(200)], 1 / 30, rand);
    expect(w.arena).toBe(0);
    // One who does not come (gone from the keyboard) holds the others up ARROW_WAIT_S, then everyone goes on.
    let held = w;
    for (let i = 0; i < ARROW_WAIT_S * 30 - 3; i++) held = stepWorld(held, [seen(ARENA_W - 10), seen(200)], 1 / 30, rand);
    expect(held.arena).toBe(0);
    expect(worldOfFrame(parseFrame(JSON.stringify(worldFrame(held, 1))) as Parameters<typeof worldOfFrame>[0]).waited).toBeCloseTo(ARROW_WAIT_S - 2 / 30, 1);
    for (let i = 0; i < 5; i++) held = stepWorld(held, [seen(ARENA_W - 10), seen(200)], 1 / 30, rand);
    expect(held).toMatchObject({ arena: 1, waited: 0 });
    w = stepWorld(w, [seen(ARENA_W - 10), seen(200, { alive: false }), seen(50, { active: false })], 1 / 30, rand);
    expect(w).toMatchObject({ arena: 1, go: false, kills: 0, foes: [] });
    expect(w.shift).toBeGreaterThan(0);
  });

  it('the walk into the boss\'s arena goes out in frames that come back, with no quota to show', () => {
    let w: World = { ...worldOf(1, 2), arena: ARENAS - 2, go: true, kills: 99 };
    w = stepWorld(w, [seen(ARENA_W - 10)], 1 / 30, dice(2));
    expect(w).toMatchObject({ arena: ARENAS - 1, quota: 0 });
    expect(parseFrame(JSON.stringify(worldFrame(w, 1)))).not.toBeNull();
  });

  it('a foe\'s shot flies on past who it hits: each app judges its own fighter', () => {
    let w: World = { ...worldOf(1, 1), shots: [{ id: 5, kind: 'foam', x: 200, y: 90, z: 60, vx: 330, vy: 0, vz: 0, gone: 0, through: [] }], spawnIn: 99, dropIn: 99 };
    for (let i = 0; i < 6; i++) w = stepWorld(w, [seen(240)], 1 / 30, dice(1));
    expect(w.shots).toHaveLength(1);
  });

  it('the world says up to which of each player\'s hits it has, so a new leader applies only those after', () => {
    let w: World = { ...worldOf(1, 2), foes: [foe(1, 300, 90, { hp: 200, max: 200 })] };
    const hit = { e: 1, dmg: 5, kx: 0, kz: 0, st: 0.2, down: false };
    w = applyHits(w, [{ who: 'aaaaaaaaaaa', hit, id: 41 }, { who: 'aaaaaaaaaaa', hit, id: 40 }, { who: 'bbbbbbbbbbb', hit, id: 7 }, { who: 'ccccccccccc', hit }]);
    expect(w.marks).toEqual({ aaaaaaaaaaa: 41, bbbbbbbbbbb: 7 });
    const back = worldOfFrame(parseFrame(JSON.stringify(worldFrame(w, 1))) as Parameters<typeof worldOfFrame>[0]);
    expect(back.marks).toEqual({ aaaaaaaaaaa: 41, bbbbbbbbbbb: 7 });
    // A frame without them (an older version's): none, and every kept hit is applied.
    const { hw: _, ...older } = worldFrame(w, 1);
    expect(worldOfFrame(parseFrame(JSON.stringify(older)) as Parameters<typeof worldOfFrame>[0]).marks).toEqual({});
  });

  it('a portal takes a juggled foe too, and two on a falling boss land both', () => {
    const portal = { e: 1, dmg: 34, kx: 1, kz: 0, st: 0, down: true, portal: true as const };
    const up = { ...foe(1, 300, 90, { hp: 200, max: 200 }), act: 'down' as const, z: 60, vz: 200, jug: 0 };
    expect(foeHit(up, portal)).toMatchObject({ x: 520, z: 420, drop: 34 });
    const boss = foeHit(foe(1, 300, 90, { kind: 'officer', hp: 850, max: 850 }), portal);
    expect(foeHit({ ...boss, z: 200 }, portal)).toMatchObject({ drop: 68 });
  });

  it('a foe put down on its way out of a portal counts once, to who put it down', () => {
    let w: World = { ...worldOf(1, 1), foes: [foe(1, 300, 90, { kind: 'janitor', hp: 50, max: 900 })] };
    w = applyHits(w, [{ who: 'portalshoot', hit: { e: 1, dmg: 34, kx: 1, kz: 0, st: 0, down: true, portal: true } }]);
    w = applyHits(w, [{ who: 'puncherpunc', hit: { e: 1, dmg: 60, kx: 1, kz: 0, st: 0, down: false } }]);
    for (let i = 0; i < 30 * 2; i++) w = stepWorld({ ...w, spawnIn: 99, dropIn: 99 }, [seen(100)], 1 / 30, dice(1));
    expect(w.kills).toBe(1);
    expect(w.kos).toEqual({ puncherpunc: 1 });
  });

  it('a portal drops a foe further on the way it was shot, and the KO is the shooter\'s', () => {
    for (const side of [1, -1]) {
      let s: Parameters<typeof stepShot>[0] | null = { id: 1, kind: 'portal', x: 500, y: 90, z: 50, vx: side * 680, vy: 0, vz: 0, gone: 0, through: [] };
      const target = [foeTarget(foe(1, 500 + side * 60, 90))];
      let hit = null;
      for (let i = 0; i < 10 && s && !hit; i++) { const n = stepShot(s, 1 / 30, target); hit = n.hits[0] ?? null; s = n.shot; }
      const landed = foeHit(foe(1, 500 + side * 60, 90), hit!);
      expect(Math.sign(landed.x - (500 + side * 60))).toBe(side);
    }
    let w: World = { ...worldOf(1, 1), foes: [foe(1, 500, 90, { hp: 10 })], spawnIn: 99, dropIn: 99 };
    w = applyHits(w, [{ who: 'ccccccccccc', hit: { e: 1, dmg: 34, kx: 1, kz: 340, st: 0.35, down: true, portal: true } }]);
    for (let i = 0; i < 60; i++) w = stepWorld(w, [seen(100)], 1 / 30, dice(1));
    expect(w).toMatchObject({ kills: 1, kos: { ccccccccccc: 1 } });
  });

  it('the last arena is the boss\'s: cleared when it goes down; everyone down for good loses the round', () => {
    const rand = dice(5);
    let w: World = { ...worldOf(1, 1), arena: ARENAS - 1, quota: 0 };
    for (let i = 0; i < 30 * 3; i++) w = stepWorld(w, [seen(100)], 1 / 30, rand);
    const boss = w.foes.find((e) => FOE[e.kind].boss);
    expect(boss?.kind).toBe(STAGES[w.stage]!.boss);
    w = applyHits(w, [{ who: 'aaaaaaaaaaa', hit: { e: boss!.id, dmg: 99999, kx: 0, kz: 0, st: 0, down: false } }]);
    expect(stepWorld(w, [seen(100)], 1 / 30, rand).outcome).toBe(1);
    expect(stepWorld(worldOf(1, 1), [seen(100, { alive: false, out: true })], 1 / 30, rand).outcome).toBe(2);
    // Down for now, with a life left, is not lost.
    expect(stepWorld(worldOf(1, 1), [seen(100, { alive: false })], 1 / 30, rand).outcome).toBe(0);
  });

  it('a kick lands its blow, pressed early in a jump or late in the fall', () => {
    const f = fighterAt('pack', 300, 90);
    const kicks = (late: number) => {
      let g = stepFighter(f, press({ jump: true }), 1 / 30, [], []).f; let blows = 0;
      for (let t = 0; t < 1.2; t += 1 / 30) {
        const r = stepFighter(g, press({ hit: g.act === 'air' && g.vz < 0 && g.z < late }), 1 / 30, [], []);
        blows += r.out.filter((o) => o.k === 'blow').length; g = r.f;
      }
      return { blows, landed: g.act };
    };
    expect(kicks(200)).toEqual({ blows: 1, landed: 'idle' });
    expect(kicks(40)).toEqual({ blows: 1, landed: 'idle' });
  });

  it('a jump clears the mop\'s sweep along the floor, not the punch of a foe', () => {
    const f = fighterAt('pack', 340, 90);
    const sweep = { id: 1, x: 300, y: 90, z: 0, f: 1 as const, reach: 190, depth: 60, r: 0, dmg: 13, kx: 1, kz: 0, down: true, at: 0, top: 45 };
    expect(strikeHits(sweep, f)).toBe(true);
    expect(strikeHits(sweep, { ...f, act: 'air', z: 80 })).toBe(false);
    expect(strikeHits({ ...sweep, top: 120 }, { ...f, act: 'air', z: 80 })).toBe(true);
  });

  it('a foe out of reach to the leader is out of reach on every screen: a juggle used up, a fall out of a portal', () => {
    const across = (e: Foe) => worldOfFrame(parseFrame(JSON.stringify(worldFrame({ ...worldOf(1, 1), foes: [e] }, 1))) as Parameters<typeof worldOfFrame>[0]).foes[0]!;
    const used = foe(1, 300, 90, { act: 'down', z: 40, vz: 100, jug: 2 });
    expect(foeTarget(used).alive).toBe(false);
    expect(foeTarget(across(used)).alive).toBe(false);
    const fresh = { ...used, jug: 0 };
    expect(foeTarget(across(fresh)).alive).toBe(true);
    const falling = foeHit(foe(2, 300, 90, { hp: 200, max: 200 }), { e: 2, dmg: 30, kx: 1, kz: 0, st: 0, down: true, portal: true });
    expect(foeTarget(falling).alive).toBe(false);
    expect(foeTarget(across(falling)).alive).toBe(false);
    // Caught by the last frame just over the ground, its height rounded onto it: it lands all the same, and gets up.
    const caught = across({ ...falling, z: 0.3, vz: -1250 });
    expect(caught).toMatchObject({ z: 0, drop: 1 });
    let w: World = { ...worldOf(1, 1), foes: [caught], spawnIn: 99, dropIn: 99 };
    for (let i = 0; i < 30 * 3; i++) w = stepWorld(w, [seen(100)], 1 / 30, dice(1));
    expect(w.foes[0]).toMatchObject({ drop: 0 });
    expect(w.foes[0]!.act).not.toBe('down');
  });

  it('a fighter\'s shots hit a smoke detector hovering over them; a foe\'s shot is jumped over', () => {
    const detector = [foeTarget(foe(1, 600, 90, { kind: 'detector', z: FOE.detector.fly!, hp: 34, max: 34 }))];
    const fly = (s: Parameters<typeof stepShot>[0], targets: Target[]) => {
      let n: Parameters<typeof stepShot>[0] | null = s; let hits = 0;
      for (let i = 0; i < 60 && n; i++) { const r = stepShot(n, 1 / 30, targets); hits += r.hits.length; n = r.shot; }
      return hits;
    };
    const f = fighterAt('pipe', 300, 90);
    const fired = run({ ...f, w: 'pistol', am: 12 }, 0.15, press({ hit: true })).out.filter((o) => o.k === 'shot');
    expect(fired).toHaveLength(1);
    for (const o of fired) if (o.k === 'shot') expect(fly({ ...o.shot, id: 1 }, detector)).toBe(1);
    const ring = run({ ...f, mp: 100 }, 1, press({ special: true })).out.find((o) => o.k === 'shot' && o.shot.kind === 'ring');
    expect(ring?.k === 'shot' && fly({ ...ring.shot, id: 2 }, detector)).toBe(1);
    const foam = { id: 3, kind: 'foam' as const, x: 200, y: 90, z: 60, vx: 360, vy: 0, vz: 0, gone: 0, through: [] };
    expect(fly(foam, [targetOf(f)])).toBe(1);
    expect(fly(foam, [targetOf({ ...f, act: 'air', z: 70 })])).toBe(0);
  });

  it('a foe knocked into the air takes a couple more hits on its way down, then none till it is up', () => {
    let e = foeHit(foe(1, 300, 90, { hp: 200, max: 200 }), { e: 1, dmg: 10, kx: 300, kz: 380, st: 0.3, down: true });
    expect(e).toMatchObject({ act: 'down', hp: 190 });
    e = { ...e, z: 40 };
    expect(foeTarget(e).alive).toBe(true);
    e = foeHit(e, { e: 1, dmg: 10, kx: 90, kz: 0, st: 0.3, down: false });
    e = foeHit(e, { e: 1, dmg: 10, kx: 90, kz: 0, st: 0.3, down: false });
    expect(e).toMatchObject({ act: 'down', hp: 170 });
    expect(foeTarget(e).alive).toBe(false);
    expect(foeHit(e, { e: 1, dmg: 10, kx: 90, kz: 0, st: 0.3, down: false }).hp).toBe(170);
    expect(foeTarget({ ...e, jug: 0, z: 0 }).alive).toBe(false);
  });

  it('foes closing in on one player each take a place of their own, both sides, and stand still there', () => {
    const rand = dice(8);
    let w: World = { ...worldOf(1, 1), foes: [1, 2, 3, 4, 5].map((id) => foe(id, 700 + id * 3, 90, { rest: 99 })) };
    const step = () => { w = stepWorld({ ...w, spawnIn: 99, dropIn: 99 }, [seen(400)], 1 / 30, rand); };
    for (let i = 0; i < 30 * 7; i++) step();
    const spots = w.foes.map((e) => `${Math.round(e.x / 20)}:${Math.round(e.y / 10)}`);
    expect(new Set(spots).size).toBe(w.foes.length);
    expect(w.foes.some((e) => e.x < 400) && w.foes.some((e) => e.x > 400)).toBe(true);
    // Settled: no trembling between where they are pushed and where they head for.
    const at = w.foes.map((e) => [e.x, e.y]);
    for (let i = 0; i < 30; i++) step();
    w.foes.forEach((e, i) => expect(Math.hypot(e.x - at[i]![0]!, e.y - at[i]![1]!), `foe ${e.id}`).toBeLessThan(1));
  });

  it('two foes at most wind up on one player at once, and a hurt ends with a moment out of reach', () => {
    const rand = dice(9);
    let w: World = { ...worldOf(1, 1), foes: [1, 2, 3, 4, 5, 6].map((id) => foe(id, 380 + (id % 2 ? -1 : 1) * (40 + id), 90 + (id % 3) * 8, { rest: 0 })) };
    let most = 0;
    for (let i = 0; i < 30 * 6; i++) {
      w = stepWorld({ ...w, spawnIn: 99, dropIn: 99 }, [seen(400)], 1 / 30, rand);
      most = Math.max(most, w.foes.filter((e) => e.act === 'wind').length);
    }
    expect(most).toBeGreaterThan(0);
    expect(most).toBeLessThanOrEqual(2);
    let f = hurt(fighterAt('pack', 400, 90), { dmg: 5, kx: 0, kz: 0, st: 0.3, down: false });
    for (let i = 0; i < 12; i++) f = stepFighter(f, NO_INPUT, 1 / 30, [], []).f;
    expect(f.act).toBe('idle');
    expect(canBeHit(f)).toBe(false);
  });

  it('a boss at half its health is furious, a foe never is', () => {
    const boss = foe(1, 300, 90, { kind: 'janitor', hp: 500, max: 900 });
    expect(furious(boss)).toBe(false);
    expect(furious({ ...boss, hp: 449 })).toBe(true);
    expect(furious({ ...boss, hp: 0, act: 'dead' })).toBe(false);
    expect(furious(foe(2, 300, 90, { hp: 1 }))).toBe(false);
  });

  it('a stage lost is played again; one cleared moves the crowd on, and a friend new to it does not set it back', () => {
    expect(lapFor(['a'], { a: 2 })).toBe(0);
    expect(lapFor(['a', 'b'], { a: 3 })).toBe(1);
    expect(stageFor(['a', 'b'], {})).toBe(0);
    expect(stageFor(['a', 'b'], { a: 1, b: 1 })).toBe(1);
    expect(stageFor(['a', 'b', 'c'], { a: 2, b: 2 })).toBe(2);
    expect(stageFor(['a'], { a: 3 })).toBe(0);
  });

  it('down for good comes back for the next arena with a life; hits landed fill the puff', () => {
    const out = { ...fighterAt('bong', 100, 90), act: 'out' as const, lives: 0, hp: 0 };
    expect(backIn(out)).toMatchObject({ act: 'idle', lives: 1, hp: Math.ceil(FIGHTER.bong.hp / 2) });
    // Knocked out of the last life just before: back in too.
    expect(backIn({ ...out, act: 'ko' })).toMatchObject({ act: 'idle', lives: 1 });
    // Caught in a jump, a kick or a stomp as the arena changes: lands at the start, and can move and hit.
    for (const act of ['air', 'kick', 'special'] as const) {
      let f = arrived({ ...fighterAt(act === 'special' ? 'ashtray' : 'bong', 900, 90), act, z: 64, vz: 200 }, 90, 60);
      expect(f).toMatchObject({ act: 'idle', x: 90, y: 60, z: 0 });
      f = stepFighter(f, { ...NO_INPUT, y: 1 }, 0.3, [], []).f;
      expect(f.y).toBeGreaterThan(60);
    }
    const up = fighterAt('bong', 100, 90);
    expect(backIn(up)).toBe(up);
    expect(fed({ ...up, mp: 10 }, 2).mp).toBe(16);
    expect(fed({ ...up, mp: 99 }, 2).mp).toBe(100);
  });
});

describe('the rounds', () => {
  const who = (c: string) => c.repeat(11);
  it('waits for a Start; counts down with everyone there; whoever asks during the play jumps in; back to picking after', () => {
    let r = firstRound(0);
    expect(advance(r, 10, [{ who: who('a'), go: -1 }, { who: who('b'), go: -1 }], 0)).toBe(r);
    r = advance(r, 10, [{ who: who('a'), go: -1 }, { who: who('b'), go: 0 }], 0);
    expect(r).toMatchObject({ phase: 'count', n: 1, players: [who('a'), who('b')] });
    r = advance(r, 10 + COUNT_MS, [{ who: who('a'), go: -1 }, { who: who('b'), go: 0 }], 0);
    expect(r.phase).toBe('play');
    // Carol comes in: she watches until she asks to jump in.
    expect(advance(r, 20 + COUNT_MS, [{ who: who('a'), go: -1 }, { who: who('c'), go: -1 }], 0).players).toHaveLength(2);
    r = advance(r, 20 + COUNT_MS, [{ who: who('a'), go: -1 }, { who: who('c'), go: 1 }], 0);
    expect(r.players).toEqual([who('a'), who('b'), who('c')]);
    r = advance(r, 30 + COUNT_MS, [{ who: who('a'), go: -1 }], 1);
    expect(r).toMatchObject({ phase: 'over', wins: { [who('a')]: 1, [who('b')]: 1, [who('c')]: 1 } });
    r = advance(r, 30 + COUNT_MS + OVER_MS, [{ who: who('a'), go: 0 }], 0);
    expect(r).toMatchObject({ phase: 'wait', n: 1, players: [] });
    // The Start from before the round does not start the next.
    expect(advance(r, 40 + COUNT_MS + OVER_MS, [{ who: who('a'), go: 0 }], 0).phase).toBe('wait');
  });
  it('counts down to the go with more friends than fight, and ends a round everyone in it has left', () => {
    const here = 'abcdefghi'.split('').map((c) => ({ who: who(c), go: c === 'a' ? 0 : -1 }));
    let r = advance(firstRound(0), 0, here, 0);
    expect(r.players).toHaveLength(MAX_FIGHTERS);
    r = advance(r, 10, here, 0);
    r = advance(r, 10 + COUNT_MS, here, 0);
    expect(r.phase).toBe('play');
    // The ninth watches; the eight leave.
    r = advance(r, 20 + COUNT_MS, [{ who: who('i'), go: -1 }], 0);
    expect(r).toMatchObject({ phase: 'over', wins: {} });
  });
});

describe('frames', () => {
  it('a fighter and the world go over the wire and come back as they were, rounded', () => {
    const f = { ...fighterAt('shisha', 123.4, 56.7), w: 'rocket' as const, am: 2, inv: 1.25 };
    const sent = { hits: [{ id: 5, at: 1000, hit: { e: 3, dmg: 12, kx: -90, kz: 0, st: 0.32, down: true, portal: true as const } }, { id: 4, at: 0, hit: { e: 3, dmg: 1, kx: 0, kz: 0, st: 0, down: false } }], took: [{ id: 9, at: 1000 }], heal: null };
    const text = JSON.stringify(fighterFrame(f, { r: 2, n: 2, go: -1, ar: 1, shots: [{ id: 1, kind: 'rocket', x: 1, y: 2, z: 3, vx: 560, vy: 0, vz: 0, gone: 0, through: [] }], sent, now: 1200 }));
    const back = parseFrame(text);
    expect(back?.k).toBe('f');
    if (back?.k !== 'f') return;
    expect(fighterOfFrame(back)).toMatchObject({ c: 'shisha', x: 123, y: 57, w: 'rocket', am: 2 });
    expect(fighterOfFrame(back).inv).toBeCloseTo(f.inv, 2);
    // Only the hits of the last moments go out.
    expect(hitsOfFrame(back)).toEqual([{ id: 5, hit: { e: 3, dmg: 12, kx: -90, kz: 0, st: 0.32, down: true, portal: true } }]);
    expect(back.tk).toEqual([9]);

    const rand = dice(1);
    let w = worldOf(3, 2);
    for (let i = 0; i < 30 * 10; i++) w = stepWorld(w, [seen(100)], 1 / 30, rand);
    const wf = parseFrame(JSON.stringify(worldFrame(w, 77)));
    expect(wf?.k).toBe('w');
    if (wf?.k !== 'w') return;
    const copy = worldOfFrame(wf);
    expect(copy).toMatchObject({ n: 3, stage: w.stage, arena: w.arena, quota: w.quota, kills: w.kills, nextId: w.nextId });
    expect(copy.foes.map((e) => [e.id, e.kind, e.act])).toEqual(w.foes.map((e) => [e.id, e.kind, e.act]));
  });

  it('anything off is dropped', () => {
    const ok = JSON.parse(JSON.stringify(fighterFrame(fighterAt('pack', 1, 1), { r: 0, n: 0, go: -1, ar: 0, shots: [], sent: { hits: [], took: [], heal: null }, now: 0 }))) as Record<string, unknown>;
    expect(parseFrame(JSON.stringify(ok))).not.toBeNull();
    for (const bad of [{ c: 7 }, { a: null }, { x: 1.5 }, { hs: [[1, 2, 3]] }, { lv: -1 }, { ar: -1 }, { s: [[1, 99, 0, 0, 0, 0, 0]] }]) expect(parseFrame(JSON.stringify({ ...ok, ...bad })), JSON.stringify(bad)).toBeNull();
    // A heal out of all measure is left out, not taken.
    expect(parseFrame(JSON.stringify({ ...ok, hl: [1, 0, 0, 180, -500] }))).not.toHaveProperty('hl');
    expect(parseFrame('{"k":"w"}')).toBeNull();
  });

  it('the fullest frames, numbers at their longest, stay under what a frame may be (4096)', () => {
    const big = -123456;
    const shot = (i: number): Shot => ({ id: 100000 + i, kind: 'rocket', x: big, y: big, z: big, vx: big, vy: big, vz: big, gone: 0, through: [] });
    const hits = Array.from({ length: 80 }, (_, i) => ({ id: Date.now() * 50 + i, at: 1e12, hit: { e: 100000 + i, dmg: 123, kx: -420, kz: 380, st: 0.5, down: true, portal: true as const } }));
    const sent = { hits, took: Array.from({ length: 20 }, (_, i) => ({ id: 100000 + i, at: 1e12 })), heal: { id: 99999, at: 1e12, x: 1000, y: 100, r: 400, hp: 100 } };
    const f = { ...fighterAt('pack', 1099.7, 189.3), vx: -432.1, vy: -333.3, vz: -1234.5, t: 12.345, hp: 99.9, mp: 99.9, w: 'rocket' as const, am: 12, inv: 1.999 };
    const fr = JSON.stringify(fighterFrame(f, { r: 123456, n: 123456, go: 123456, ar: 3, shots: Array.from({ length: 40 }, (_, i) => shot(i)), sent, now: 1e12 }));
    expect(fr.length).toBeLessThan(4096);
    expect(hitsOfFrame(parseFrame(fr) as Parameters<typeof hitsOfFrame>[0]).length).toBeGreaterThanOrEqual(56);
    const w: World = {
      ...worldOf(123456, 6), clock: 1234.567, waited: 24.999, nextId: 1234567,
      foes: Array.from({ length: 40 }, (_, i) => foe(100000 + i, -1234.5, 189.5, { kind: FOES[i % FOES.length]!, z: -1234.5, vx: -1234.5, vy: -1234.5, vz: -1234.5, hp: 849.5, max: 850, act: 'down', t: 12.345, jug: 1 })),
      items: Array.from({ length: 10 }, (_, i) => ({ id: 100000 + i, kind: 'rocket' as const, x: 1099, y: 189, z: 123 })),
      shots: Array.from({ length: 30 }, (_, i) => shot(i)),
      strikes: Array.from({ length: 20 }, (_, i) => ({ id: 100000 + i, x: -1234.5, y: 189, z: 123, f: -1 as const, reach: 190, depth: 60, r: 140, dmg: 40, kx: -420, kz: 380, down: true, at: -12, top: 140 })),
      kos: Object.fromEntries(Array.from({ length: 16 }, (_, i) => [`aaaaaaaaaa${i.toString(16)}`, 999])),
      marks: Object.fromEntries(Array.from({ length: 16 }, (_, i) => [`aaaaaaaaaa${i.toString(16)}`, Date.now() * 50 + i])),
    };
    const wf = JSON.stringify(worldFrame(w, 123456));
    expect(wf.length).toBeLessThan(4096);
    expect(parseFrame(wf)).toMatchObject({ k: 'w', wt: 24999 });
  });

  it('what a newer version adds costs only its own entry, not the frame', () => {
    const ok = JSON.parse(JSON.stringify(fighterFrame({ ...fighterAt('pack', 1, 1), w: 'pistol', am: 3 }, { r: 0, n: 0, go: -1, ar: 0, shots: [], sent: { hits: [], took: [], heal: null }, now: 0 }))) as Record<string, unknown>;
    const newer = parseFrame(JSON.stringify({ ...ok, c: 'cigar', a: 'fly', w: 'flamethrower', s: [[1, 99, 0, 0, 0, 0, 0, 0]] }));
    expect(newer).toMatchObject({ k: 'f', c: 'pack', a: 'idle', w: null, am: 0, s: [] });
    // An arena, lives or a hit with more to it: taken as far as this version knows.
    expect(parseFrame(JSON.stringify({ ...ok, ar: ARENAS + 2, lv: 9, hs: [[1, 2, 3, 4, 5, 6, 0, 99]] }))).toMatchObject({ ar: ARENAS - 1, lv: 3, hs: [[1, 2, 3, 4, 5, 6, 0]] });
    let w = worldOf(1, 1);
    for (let i = 0; i < 30 * 6; i++) w = stepWorld(w, [seen(100)], 1 / 30, dice(4));
    const wf = JSON.parse(JSON.stringify(worldFrame(w, 1))) as { es: number[][]; it: number[][] };
    expect(wf.es.length).toBeGreaterThan(0);
    const foes = wf.es.length;
    wf.es.push([999, 99, 100, 100, 0, 0, 0, 0, 1, 50, 50, 0, 0, 0]);
    wf.it.push([998, 99, 100, 100, 0]);
    const back = parseFrame(JSON.stringify(wf));
    expect(back?.k).toBe('w');
    if (back?.k !== 'w') return;
    expect(back.es).toHaveLength(foes);
    // Not counted as come in either: who leads after this frame can still bring the arena's quota in.
    expect(back.sp).toBe(w.spawned - 1);
    const later = parseFrame(JSON.stringify({ ...wf, st: STAGES.length, lp: 40 }));
    expect(later).toMatchObject({ st: 0, lp: 9 });
    expect(back.it.some((i) => i[0] === 998)).toBe(false);
    expect(parseFrame('nope')).toBeNull();
  });
});

describe('whole rounds, played by bots', () => {
  // A bot reacts in a quarter of a second, lines up with the nearest foe and hits it, picks up what is near, specials
  // into a crowd. A friend is slower to line up and dodges more: a round bots finish in three minutes takes friends
  // three to four.
  // One alone has nobody to cover them: half the stages and more, every fighter in turn.
  const bands = { 1: { rounds: 18, cleared: 0.5, most: 240 }, 2: { rounds: 10, cleared: 0.8, most: 230 }, 3: { rounds: 10, cleared: 0.8, most: 230 }, 4: { rounds: 10, cleared: 0.8, most: 230 } } as const;
  for (const crowd of [1, 2, 3, 4] as const) {
    it(`${crowd} player${crowd > 1 ? 's' : ''}: a stage takes some three minutes, and is mostly cleared`, () => {
      const band = bands[crowd];
      const rounds = Array.from({ length: band.rounds }, (_, i) => playRound({ crowd, seed: 100 + i, first: i }));
      const cleared = rounds.filter((r) => r.outcome === 1);
      const secs = cleared.map((r) => r.seconds).sort((a, b) => a - b);
      const median = secs[secs.length >> 1]!;
      expect(cleared.length, `cleared ${cleared.length} of ${band.rounds}`).toBeGreaterThanOrEqual(band.rounds * band.cleared);
      expect(median, `median ${median} s`).toBeGreaterThanOrEqual(150);
      expect(median, `median ${median} s`).toBeLessThanOrEqual(band.most);
      // Every round ends, cleared or lost, and goes through every arena when cleared.
      expect(rounds.every((r) => r.outcome !== 0)).toBe(true);
      expect(cleared.every((r) => r.splits.length === ARENAS)).toBe(true);
    }, 120_000);
  }

  it('a crowd that does nothing loses: the foes are not for show', () => {
    const r = playRound({ crowd: 2, seed: 7, slack: 1e9, most: 600 });
    expect(r.outcome).toBe(2);
    expect(r.seconds).toBeLessThan(400);
  });

  it('the walk to the arrow is no longer than a few seconds', () => {
    expect(ARENA_W - EXIT_ZONE - 140).toBeLessThan(Math.min(...FIGHTERS.map((c) => FIGHTER[c].speed)) * 7);
  });
});
