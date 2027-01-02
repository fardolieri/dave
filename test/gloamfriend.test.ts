// A hart as a friend, by numbers: it comes for a pod, it goes along, it carries one, and what the apps tell each other of it.
import { expect, it } from 'vitest';
import { bodyAt, frameText, groundAt, growLand, hallOff, hash, HALL, parseFrame } from '../src/core/gloam';
import { GALLOPS, PODS, TROTS, fedText, follows, mateAt, mateText, parseFed, parseMate, parseOwnHart, ride, treadable } from '../src/core/gloamfriend';
import { HERD_SIZES, calm, herdsAt, minds, unkept } from '../src/core/gloamherd';

const land = growLand(), many = HERD_SIZES.reduce((a, b) => a + b, 0);
const open = (x: number, z: number) => treadable(land, x, z) && groundAt(land, x, z) > 0.7;

it('GLOAM: a hart comes to who sits still with a pod, and sooner than to who has none', () => {
  /** Seconds until one of the camp's herd has had its nose at them for a moment. */
  const comes = (pods: number) => {
    const now = 1.77e12, count = HERD_SIZES[0]!, at = (s: number) => herdsAt(now + s * 1000).slice(0, count), first = at(0), keep = unkept();
    const x = first.reduce((a, g) => a + g.x, 0) / count + 13, z = first.reduce((a, g) => a + g.z, 0) / count, shies = first.map((g, i) => calm(g, hash(i, 1, 151)));
    for (let s = 0; s < 120; s += 1 / 20) {
      const gs = at(s);
      minds(keep, gs.map((g, i) => ({ g, s: shies[i]! })), { me: 'a', at: { x, z }, friends: new Map(), comers: [{ x, z, speed: 0, rests: true, pods }], free: open, runs: [] }, now + s * 1000, 1 / 20, () => {});
      if (shies.some((q) => q.met > 1.3)) return s;
    }
    return 120;
  };
  const lured = comes(PODS);
  expect(lured).toBeLessThan(45);
  expect(comes(0)).toBeGreaterThan(lured);
});

it('GLOAM: a friend’s hart keeps up with them, stands by them when they stop, and never in them', () => {
  for (const speed of [3.4, 7.2]) {
    const to = { x: -60, z: 30, yaw: 0, speed: 0 }, m = mateAt(3, -66, 34, 1);
    let behind = 0, least = 9, kept = true;
    for (let s = 0; s < 30; s += 1 / 60) {
      // Round and round, and then they stand.
      to.speed = s < 18 ? speed : 0; to.yaw = s * speed / 20;
      to.x -= Math.sin(to.yaw) * to.speed / 60; to.z -= Math.cos(to.yaw) * to.speed / 60;
      kept = follows(m, to, () => true, 1 / 60) && kept;
      const far = Math.hypot(m.x - to.x, m.z - to.z);
      if (s > 6) { behind = Math.max(behind, far); least = Math.min(least, far); }
    }
    expect(kept).toBe(true);
    expect(behind).toBeLessThan(9);
    expect(least).toBeGreaterThan(0.9);
    expect(m.speed).toBe(0);
  }
});

it('GLOAM: one rides at a trot and at a gallop, over a log, and neither into the sea nor into the hall', () => {
  const at = { x: 0, z: 0 };
  // A wide level place to run on.
  found: for (let x = -120; x < 120; x += 10) for (let z = -120; z < 120; z += 10) {
    let ok = true;
    for (let d = 0; d < 40 && ok; d += 2) ok = treadable(land, x, z - d) && Math.abs(groundAt(land, x, z - d - 1) - groundAt(land, x, z - d)) < 0.25 && groundAt(land, x, z - d) > 1;
    if (ok) { at.x = x; at.z = z; break found; }
  }
  const b = bodyAt(land, at.x, at.z, 0), go = (s: number, run: boolean, jump = false, posts: { x: number; z: number; r: number; over?: boolean }[] = []) => { for (let t = 0; t < s; t += 1 / 60) ride(land, b, { x: 0, z: -1, run, jump: jump && t === 0 }, posts, 1 / 60); return Math.hypot(b.vx, b.vz); };
  expect(go(1.6, false)).toBeCloseTo(TROTS, 0);
  expect(go(1.6, true)).toBeGreaterThan(0.75 * GALLOPS);
  const log = [{ x: b.x, z: b.z - 4, r: 0.4, over: true }], before = b.z;
  go(0.75, true, true, log);
  expect(before - b.z).toBeGreaterThan(5);
  for (const [x, z, yaw] of [[HALL.x + 14, HALL.z, Math.PI / 2], [-200, 20, Math.PI / 2], [0, -200, 0], [200, 0, -Math.PI / 2]] as const) {
    const r = bodyAt(land, x, z, yaw);
    if (!treadable(land, x, z)) continue;
    for (let t = 0; t < 12; t += 1 / 60) ride(land, r, { x: -Math.sin(yaw), z: -Math.cos(yaw), run: true, jump: false }, [], 1 / 60);
    expect(hallOff(r.x, r.z)).toBeGreaterThan(6);
    expect(groundAt(land, r.x, r.z)).toBeGreaterThan(-1.3);
  }
});

it('GLOAM: what the apps tell of somebody’s hart comes through, and nothing that is off does', () => {
  const w = { t: 1234, who: 4, x: -91.25, z: 20.5, yaw: 1.25, speed: 4.5, graze: 0, rides: true };
  expect(parseMate(mateText(w), many)).toEqual(w);
  expect(parseMate(mateText({ ...w, rides: false, graze: 1 }), many)).toEqual({ ...w, rides: false, graze: 1 });
  expect(parseFed(fedText(4, 2), many)).toEqual({ who: 4, had: 2 });
  for (const bad of ['["m",1,2]', '["m",1,99,0,0,0,0,0]', '["m",1,4,1e9,0,0,0,0]', '["m",1,4,0,0,0,0,"x"]', '["m",1,1.5,0,0,0,0,0]', '["m"', null, 7]) expect(parseMate(bad, many)).toBeNull();
  for (const bad of ['["n",4,0]', '["n",4,9]', '["n",-1,1]', '["n",4]', '["n"', null]) expect(parseFed(bad, many)).toBeNull();
  const frame = { t: 5, x: 1, y: 2, z: 3, yaw: 1, speed: 0, lamp: true, air: false, swims: false, looks: { yaw: 5.9, pitch: -0.3 }, sneaks: true }, seen = parseFrame(frameText({ ...frame, pods: 3 }))!;
  expect(seen).toMatchObject({ pods: 3, lamp: true, air: false, swims: false, sneaks: true });
  expect(seen.looks).toEqual(parseFrame(frameText(frame))!.looks);
  expect(parseFrame(frameText(frame))!.pods).toBeUndefined();
  // An app from before the pods reads the same as without them, down to where one looks.
  for (const rests of [false, true]) { const [plain, more] = [0, 3].map((pods) => JSON.parse(frameText({ ...frame, rests, pods }))[7] as number) as [number, number]; expect([Math.floor(more), Math.round((more % 1) * 16)]).toEqual([Math.floor(plain), (plain % 1) * 16]); }
  expect([parseOwnHart('4'), parseOwnHart(null), parseOwnHart('x'), parseOwnHart('400')]).toEqual([4, null, null, null]);
});
