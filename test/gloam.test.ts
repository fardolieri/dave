import { postsOf } from '../src/core/gloamstone';
import { perchesOf } from '../src/core/gloamseats';
import { expect, it } from 'vitest';
import { DOES, CAMP, CLIMB, DAY_MS, FINS, FLOATS, HALL, TARN, TOR, bodyAt, frameText, groundAt, growLand, growWood, hallOff, hallPosts, hourAt, housed, lightsAt, parseFrame, parseTurn, pathAt, plainAt, slipAt, turnText, walk, walled, type Post } from '../src/core/gloam';
import { SEATS, atBerth, holds, sail, windOver } from '../src/core/gloamboat';
import { calm, curious, heeds, HERD_SIZES, herdsAt, minding, minds, parseWord, shies, unkept, wordText } from '../src/core/gloamherd';
import { createHoofs, type Frame } from '../src/core/gloamhoof';
import { createFlocks } from '../src/core/gloamflock';
import { createPace } from '../src/core/gloampace';
import { LEG, createGait, kneeOf } from '../src/core/gloamgait';

const land = growLand();

it('GLOAM: a jump ends on one foot, and the other comes down softly after it', () => {
  const gait = createGait(() => 0), walker = { x: 0, y: 0, z: 0, yaw: 0, air: false, swims: false }, heard: { at: number; lands: boolean; hard: number }[] = [];
  for (let n = 0; n < 60; n++) {
    const up = n > 0 && n < 20;
    gait.go({ ...walker, air: up, y: up ? 2 - 0.02 * (n - 10) ** 2 : 0 }, 1 / 60, n / 60);
    for (const f of gait.falls) heard.push({ at: n / 60, lands: !!f.lands, hard: f.hard });
  }
  expect(heard.map((f) => f.lands)).toEqual([true, false]);
  expect(heard[0]!.hard).toBeGreaterThan(heard[1]!.hard);
  expect(heard[1]!.at - heard[0]!.at).toBeLessThan(0.25);
});

it('GLOAM: a jump out of a run ends on one foot, and the other takes the next step', () => {
  for (const speed of [1, 2.5, 3.4, 7.2]) for (let n0 = 0; n0 < 12; n0++) {
    const gait = createGait(() => 0), heard: { at: number; right: boolean }[] = [];
    for (let n = 0; n < 150; n++) {
      const up = n >= 60 + n0 && n < 100 + n0, at = n - 80 - n0;
      gait.go({ x: 0, y: up ? 0.9 - 0.9 * (at / 20) ** 2 : 0, z: -speed * n / 60, yaw: 0, air: up, swims: false }, 1 / 60, n / 60);
      for (const f of gait.falls) heard.push({ at: n / 60, right: f.right });
    }
    // Before and after the jump it may be the same one; on the ground never.
    for (const [i, f] of heard.entries()) if (i && f.at - heard[i - 1]!.at < 0.6) expect(f.right, `${speed} m/s, a step ${(f.at - heard[i - 1]!.at).toFixed(2)} s after the last`).not.toBe(heard[i - 1]!.right);
  }
});

it('GLOAM: whoever stops is heard coming to a stand, softly, and then shifts their feet without a sound', () => {
  const gait = createGait(() => 0), heard: { at: number; hard: number }[] = [];
  let shifts = 0;
  for (let n = 0; n < 60 * 60; n++) {
    const at = n / 60, up = gait.feet.some((f) => f.up);
    gait.go({ x: 0, y: 0, z: -3.4 * Math.min(at, 2), yaw: at < 40 ? 0 : 0.5 * (at - 40), air: false, swims: false }, 1 / 60, at);
    for (const f of gait.falls) heard.push({ at, hard: f.hard });
    if (at > 4 && !up && gait.feet.some((f) => f.up)) shifts++;
  }
  const walks = heard.filter((f) => f.at < 2), stops = heard.filter((f) => f.at >= 2);
  expect(shifts).toBeGreaterThan(3);
  expect(stops.length).toBeGreaterThan(0);
  for (const f of stops) { expect(f.at).toBeLessThan(3.2); expect(f.hard).toBeLessThan(0.5 * walks[0]!.hard); }
});

it('GLOAM: whoever goes at any pace comes down on a leg that is nearly straight, hips up, and a runner folds the other one up behind', () => {
  for (const v of [1.7, 3.4, 5, 7.2]) {
    const g = createGait(() => 0, 0.3), lands: number[] = [], was = [true, true]; let z = 0, heel = 0, low = 9;
    for (let t = 0; t < 5; t += 1 / 120) {
      z -= v / 120;
      const p = g.go({ x: 0, y: 0, z, yaw: 0, air: false, swims: false }, 1 / 120, t), h = p.hips;
      if (t < 2) continue;
      low = Math.min(low, h.high);
      p.feet.forEach((f, k) => {
        const up = g.feet[k]!.up, side = (k ? -1 : 1) * LEG.apart;
        if (!up && was[k]) lands.push(kneeOf(f.x - h.x - side * Math.cos(h.yaw), f.y - h.high, f.z - h.z + side * Math.sin(h.yaw), h.yaw).folds);
        was[k] = up; heel = Math.max(heel, f.y);
      });
    }
    expect(lands.length, `${v} m/s`).toBeGreaterThan(4);
    expect(Math.max(...lands), `${v} m/s`).toBeLessThan(0.52);
    expect(low, `${v} m/s`).toBeGreaterThan(0.8);
    if (v > 3) expect(heel, `${v} m/s`).toBeGreaterThan(0.42);
  }
});

it('GLOAM: whoever turns round, aside or stops in the middle of any stride has no foot that jumps', () => {
  const flat = { n: 2, heights: new Float32Array(9).fill(5) } as never;
  for (const run of [true, false]) for (const [x, z] of [[0, 1], [1, 0], [0, 0]] as const) for (let at = 0; at < 0.72; at += 0.06) {
    const b = { ...bodyAt(land, 0, 0, 0), x: 0, z: 0, y: 5 }, g = createGait(() => 5, 0.3);
    let was: { x: number; y: number; z: number }[] | null = null, most = 0;
    for (let t = -2; t < at + 1; t += 1 / 60) {
      const turned = t >= at;
      walk(flat, b, { x: turned ? x : 0, z: turned ? z : -1, run, jump: false }, [], 1 / 60);
      g.go({ x: b.x, y: b.y, z: b.z, yaw: b.yaw, air: !b.ground, swims: false }, 1 / 60, t + 2);
      const now = g.feet.map((f) => ({ x: f.x - b.x, y: f.y - b.y, z: f.z - b.z }));
      if (turned && was) most = Math.max(most, ...now.map((f, i) => Math.hypot(f.x - was![i]!.x, f.y - was![i]!.y, f.z - was![i]!.z)));
      was = now;
    }
    expect(most, `${run ? 'run' : 'walk'} to ${x} ${z} at ${at.toFixed(2)}`).toBeLessThan(0.27);
  }
});

it('GLOAM: whoever weaves as they run keeps their legs under them', () => {
  const flat = { n: 2, heights: new Float32Array(9).fill(5) } as never;
  for (const run of [true, false]) for (const fps of [30, 60, 144]) {
    const b = { ...bodyAt(land, 0, 0, 0), x: 0, z: 0, y: 5 }, g = createGait(() => 5, 0.3), dt = 1 / fps;
    let out = 0, over = 0;
    // Ahead all the time, and a little to the right and to the left in turn, as with A and D tapped.
    for (let t = -1.2; t < 5; t += dt) {
      const aside = t < 0 ? 0 : [1, 0, -1, 0][Math.floor(t / 0.45) % 4]!, far = Math.hypot(aside, 1);
      walk(flat, b, { x: aside / far, z: -1 / far, run, jump: false }, [], dt);
      const pose = g.go({ x: b.x, y: b.y, z: b.z, yaw: b.yaw, air: !b.ground, swims: false }, dt, t + 2);
      if (t > 0) pose.feet.forEach((f, k) => { const side = f.x * (k ? -1 : 1); out = Math.max(out, side); over = Math.max(over, -side); });
    }
    // (Running straight ahead they are 11 cm beside the middle.)
    expect(out, `${run ? 'run' : 'walk'} at ${fps}: out to the side`).toBeLessThan(0.24);
    expect(over, `${run ? 'run' : 'walk'} at ${fps}: across the other leg`).toBeLessThan(0.05);
  }
});

it.each([20, 60, 144])('GLOAM: who runs off a ledge, or into a wall, does not duck or rise before it, at %s pictures a second', (fps) => {
  for (const beyond of [0, 6]) {
    const g = createGait((_x, z) => (z > -12 ? 3 : beyond), 0.3);
    let off = 0;
    for (let t = 0, z = 0, y = 3, vy = 0; t < 2.6; t += 1 / fps) {
      const air = z <= -12;
      if (air) { vy -= 20 / fps; y = Math.max(0, y + vy / fps); } else if (!beyond || z > -11.7) z -= 7 / fps;
      const pose = g.go({ x: 0, y, z, yaw: 0, air: air && y > 0, swims: false }, 1 / fps, t + 2);
      if (!air) off = Math.max(off, Math.abs(pose.y - y));
    }
    expect(off).toBeLessThan(0.02);
  }
});

it('GLOAM: a knee goes evenly along with its foot, from far ahead to the heel up behind, and a little to a side', () => {
  for (const aside of [-0.12, -0.01, 0.01, 0.12]) for (const long of [0.4, 0.55, 0.7]) {
    let was: ReturnType<typeof kneeOf> | null = null;
    // Round the hip: 0 is straight down, below zero behind it and then as high as the hip.
    for (let a = 1; a > -1.75; a -= 0.02) {
      const n = kneeOf(aside, -long * Math.cos(a), -long * Math.sin(a), 0.1);
      expect(Math.hypot(n.x, n.y, n.z)).toBeCloseTo(LEG.thigh, 6);
      if (was) expect(Math.hypot(n.x - was.x, n.y - was.y, n.z - was.z), `${aside} ${long} at ${a.toFixed(2)}`).toBeLessThan(0.02);
      was = n;
    }
  }
});

it('GLOAM: at ten pictures a second whoever jumps comes down, and does not bounce on for ever', () => {
  const flat = { n: 2, heights: new Float32Array(9).fill(5) } as never;
  for (const dt of [1 / 60, 0.085, 0.1]) for (const from of [5, 40]) {
    const b = { ...bodyAt(land, 0, 0, 0), x: 0, z: 0, y: from }, g = createGait(() => 5, 0.3), hips: number[] = [];
    for (let t = 0; t < 8; t += dt) {
      for (let left = dt; left > 1e-6; left -= 1 / 60) walk(flat, b, { x: 0, z: 0, run: false, jump: t > 1 && t < 1 + dt }, [], Math.min(left, 1 / 60));
      hips.push(g.go({ x: b.x, y: b.y, z: b.z, yaw: b.yaw, air: !b.ground, swims: false }, dt, t).hips.high);
    }
    expect(Math.min(...hips), `${dt} from ${from}`).toBeGreaterThan(0.3); expect(Math.max(...hips)).toBeLessThan(1);
    const last = hips.slice(-10); expect(Math.max(...last) - Math.min(...last), `${dt} from ${from}`).toBeLessThan(0.02);
  }
});

it('GLOAM: from the fire the land falls to the sea in the west, where the sun sets', () => {
  let before = groundAt(land, CAMP.x - 10, CAMP.z);
  for (let x = CAMP.x - 20; x > CAMP.x - 90; x -= 10) { const y = groundAt(land, x, CAMP.z); expect(y).toBeLessThanOrEqual(before + 0.05); before = y; }
  expect(groundAt(land, CAMP.x - 110, CAMP.z)).toBeLessThan(0);
  const wood = growWood(land);
  expect(wood.spires.length + wood.pines.length).toBeGreaterThan(280);
  expect(wood.giants.length).toBeGreaterThan(5);
  expect(growWood(land)).toEqual(wood);
});

it('GLOAM: east of the tarn lie the plains: open, a few pale trees and tall stones, and a way leads there', () => {
  const wood = growWood(land), inside = (t: { x: number; z: number }) => plainAt(t.x, t.z) > 0.7;
  // None at the tarn, the fire or on the tor, and next to none at the tarn's east shore, where they begin.
  for (const [x, z] of [[TARN.x, TARN.z], [CAMP.x, CAMP.z], [TOR.x, TOR.z]] as const) expect(plainAt(x, z)).toBe(0);
  expect(plainAt(TARN.x + TARN.r + 4, TARN.z)).toBeLessThan(0.1);
  expect(plainAt(150, 30)).toBe(1);
  for (const list of [wood.pines, wood.spires, wood.lanterns, wood.ferns, wood.under, wood.logs]) expect(list.filter(inside)).toEqual([]);
  const trees = wood.broads.filter(inside);
  expect(trees.length).toBeGreaterThan(12);
  expect(trees.length).toBeLessThan(40);
  for (const t of trees) expect(t.kind).toBe(0);
  // Each stone stands on dry land in them, and is a crag to whoever walks into it.
  for (const f of FINS) {
    expect(groundAt(land, f.x, f.z)).toBeGreaterThan(1);
    expect(plainAt(f.x, f.z)).toBeGreaterThan(0.3);
    expect(wood.crags.some((c) => c.x === f.x && c.z === f.z && c.kind === f.kind)).toBe(true);
  }
  // The way runs from the tarn's north shore to the first of them, and nothing grows on it.
  expect(pathAt(42, 30)).toBeLessThan(3.7);
  expect(pathAt(FINS[0]!.x - 6, FINS[0]!.z + 2)).toBeLessThan(3.7);
  for (const t of [...wood.broads, ...wood.shrubs, ...wood.rocks].filter(inside)) expect(pathAt(t.x, t.z)).toBeGreaterThan(1.8);
});

it('GLOAM: a day never runs backwards', () => {
  let was = hourAt(0);
  for (let t = 1000; t < DAY_MS; t += 1000) { const h = hourAt(t); expect(h).toBeGreaterThan(was); was = h; }
});

it.each([[0.7, 5], [0.9, 6], [1.1, 6.5], [-0.6, 5]])('GLOAM: who runs over a slope of %s at %s m/s stays on it, both boots under their hips', (falls, v) => {
  const g = createGait((_x, z) => falls * z, 0.3);
  let most = -9, off = 0;
  for (let t = 0, z = 0; t < 4; t += 1 / 60) {
    z -= Math.min(1, t) * v / 60;
    const pose = g.go({ x: 0, y: falls * z, z, yaw: 0, air: false, swims: false }, 1 / 60, t + 2);
    for (const f of pose.feet) most = Math.max(most, f.y - pose.hips.high);
    off = Math.max(off, Math.abs(pose.y - falls * z));
  }
  expect(off, 'over the ground, or in it').toBeLessThan(0.1);
  expect(most, 'a boot over the hips').toBeLessThan(-0.22);
});

it('GLOAM: a wayfarer stops at a trunk, stays on the ground, and swims in the sea', () => {
  const post: Post = { x: CAMP.x - 8, z: CAMP.z + 6, r: 0.4 }, b = bodyAt(land, CAMP.x - 4, CAMP.z + 6);
  for (let i = 0; i < 300; i++) walk(land, b, { x: -1, z: 0, run: true, jump: false }, [post], 1 / 60);
  expect(Math.hypot(b.x - post.x, b.z - post.z)).toBeGreaterThanOrEqual(0.74);
  for (let i = 0; i < 60 * 40; i++) walk(land, b, { x: -1, z: 0, run: true, jump: false }, [], 1 / 60);
  expect(b.swims).toBe(true);
  expect(b.y).toBeCloseTo(-FLOATS, 1);
});

it('GLOAM: whoever leaps into the sea goes under and comes up, and whoever stands on a wall slides to its foot', () => {
  const still = { x: 0, z: 0, run: false, jump: false }, b = bodyAt(land, CAMP.x - 125, CAMP.z);
  b.y = 2; b.ground = b.swims = false;
  let deepest = 0;
  for (let i = 0; i < 60 * 4; i++) { walk(land, b, still, [], 1 / 60); deepest = Math.min(deepest, b.y); }
  expect(deepest).toBeLessThan(-FLOATS - 0.3);
  expect(b.y).toBeCloseTo(-FLOATS, 1);
  const c = bodyAt(land, 50, -107), from = c.y;
  expect(slipAt(land, c.x, c.z)).toBeGreaterThan(0.5);
  for (let i = 0; i < 60 * 8; i++) walk(land, c, still, [], 1 / 60);
  expect(c.y).toBeLessThan(from - 10);
  expect(slipAt(land, c.x, c.z)).toBeLessThan(0.3);
});

it('GLOAM: one can walk the path up the mountain to its top, past every tree and rock', () => {
  const wood = growWood(land), up = [...CLIMB].reverse(), [x, z] = up[0]!, b = bodyAt(land, x, z);
  const posts: Post[] = [...wood.crags.map((t) => ({ x: t.x, z: t.z, r: 2.6 * t.size })), ...wood.rocks.map((t) => ({ x: t.x, z: t.z, r: 1.2 * t.size })), ...[...wood.spires, ...wood.pines, ...wood.broads].map((t) => ({ x: t.x, z: t.z, r: 0.62 * t.size }))].filter((p) => Math.hypot(p.x - CLIMB[0]![0], p.z - CLIMB[0]![1]) < 100);
  for (const [px, pz] of up) for (let k = 0; k < 200 && Math.hypot(px - b.x, pz - b.z) > 0.9; k++) { const d = Math.hypot(px - b.x, pz - b.z); walk(land, b, { x: (px - b.x) / d, z: (pz - b.z) / d, run: false, jump: false }, posts, 1 / 20); }
  expect(b.y).toBeGreaterThan(75);
  // The northern lights: some nights, not every night.
  const nights = Array.from({ length: 40 }, (_, n) => lightsAt(n * DAY_MS) > 0);
  expect(nights).toContain(true);
  expect(nights).toContain(false);
});

it('GLOAM: one walks into the hall by its door, up onto its boards, and through no wall', () => {
  const posts = hallPosts();
  /** Six seconds one way; where one first stood within the walls. */
  const go = (x: number, z: number, dx: number, dz: number, run: boolean) => {
    const b = bodyAt(land, x, z);
    let into: { x: number; z: number } | null = null;
    for (let i = 0; i < 60 * 6; i++) { walk(land, b, { x: dx, z: dz, run, jump: run && i % 50 === 0 }, posts, 1 / 60); if (!into && hallOff(b.x, b.z) < HALL.half + HALL.thick) into = { x: b.x, z: b.z }; }
    return { b, into };
  };
  // From the fire's side straight in, as far as the hearth in its middle.
  const { b } = go(HALL.x - 12, HALL.z, 1, 0, false);
  expect(housed(b.x, b.y + 1, b.z)).toBe(true);
  expect(b.x).toBeLessThan(HALL.x - 1);
  expect(b.y).toBeCloseTo(HALL.ground + HALL.floor, 1);
  // Against every wall, running and jumping: one slides along it, and if in at all, then through the doorway.
  for (let side = 0; side < 8; side++) {
    const a = (side * Math.PI) / 4, c = Math.cos(a), s = Math.sin(a), { into } = go(HALL.x + c * 8, HALL.z + s * 8, -c, -s, true);
    if (into) { expect(into.x).toBeLessThan(HALL.x); expect(Math.abs(into.z - HALL.z)).toBeLessThan(HALL.door); }
    if (side !== 4) expect(walled(HALL.x + c * (HALL.half + 0.1), HALL.ground + 1.5, HALL.z + s * (HALL.half + 0.1), 0)).toBe(true);
  }
  // The eye sees in at the door and not through the roof.
  expect(walled(HALL.x - HALL.half - 0.1, HALL.ground + 1.7, HALL.z, 0.16)).toBe(false);
  expect(walled(HALL.x + 3.6, HALL.ground + HALL.floor + 4.2, HALL.z, 0.16)).toBe(true);
});

it('GLOAM: what players send is read back, and anything off is not', () => {
  const f = { t: 12, x: 1.5, y: 2, z: -3.25, yaw: 0.5, speed: 3.4, lamp: true, air: false, swims: true };
  expect(parseFrame(frameText(f))).toEqual(f);
  // Where they look and what they do share a number: every one of them comes back, and without its own pair of eyes too.
  const looks = { yaw: (40 / 64) * Math.PI * 2, pitch: -0.3 };
  for (const g of [{ ...f, sneaks: true }, { ...f, looks, sneaks: true }]) expect(parseFrame(frameText(g))).toEqual(g);
  for (const does of DOES) for (const g of [{ ...f, does }, { ...f, does, looks }, { ...f, looks }, { ...f, does, looks, rests: true }, { ...f, rests: true }]) expect(parseFrame(frameText(g))).toEqual(g);
  const t = { at: 5, shift: 1000, sky: 'fog' as const };
  expect(parseTurn(turnText(t))).toEqual(t);
  expect(parseFrame(turnText(t))).toBeNull();
  expect(parseTurn(frameText(f))).toBeNull();
  for (const bad of ['', '[]', '["w",1]', '["w",1,1e9,0,0,0,0,0]', '["w",1,0,0,0,1e308,0,1]', '["s",1,9000000000000000,null]', '["s",1,2,"hail"]', '["s",-1,2,null]', null, 5]) { expect(parseFrame(bad)).toBeNull(); expect(parseTurn(bad)).toBeNull(); }
});

it('GLOAM: a hart that takes fright steps round on its hoofs, its chest up', () => {
  const frame: Frame = { fore: { at: [-0.235, 1.02, -0.42], upper: [-0.5, 0], lower: [-0.43, 0], high: 0.09, toe: 0.085, folds: -1 }, hind: { at: [-0.215, 1.08, 0.5], upper: [-0.5, 0.15], lower: [-0.49, -0.05], high: 0.09, toe: 0.085, folds: 1 } };
  for (let i = 0; i < 12; i++) {
    const a = i * 0.52, s = calm({ x: 0, z: 0, yaw: 0, speed: 0, way: 0, graze: 1, size: 1, crown: true }, (i * 0.37) % 1), me = { x: 0, z: 0, yaw: 0, speed: 0, way: 0, graze: 1, size: 1, crown: true }, hoofs = createHoofs(frame, () => 0, i);
    let low = 9;
    for (let t = 0; t < 6; t += 1 / 60) {
      // Somebody runs up to it out of any side.
      const far = Math.max(5, 22 - 6 * t); shies(me, s, [{ x: Math.sin(a) * far, z: Math.cos(a) * far, speed: far > 5 ? 6 : 0 }], () => true, 1 / 60);
      const p = hoofs.go({ x: s.x, z: s.z, yaw: s.yaw, size: 1, ...minding(me, s) }, 20 + t);
      low = Math.min(low, p.y + 1.02 * Math.cos(p.pitch) * Math.cos(p.roll) + 0.42 * Math.sin(p.pitch));
    }
    expect(s.x ** 2 + s.z ** 2).toBeGreaterThan(25);
    expect(low, `from ${a}`).toBeGreaterThan(0.78);
  }
});

it('GLOAM: every friend finds the herds in the same place, on dry ground, and they never jump', () => {
  const start = 1_800_000_000_000, STEP = 250;
  let last = herdsAt(start);
  expect(herdsAt(start)).toEqual(last);
  for (let t = STEP; t < 12 * 60_000; t += STEP) {
    const now = herdsAt(start + t);
    now.forEach((h, i) => { const l = last[i]!, d = Math.hypot(h.x - l.x, h.z - l.z); if (d > 0.6 || groundAt(land, h.x, h.z) < 0.5) throw new Error(`hart ${i} at ${t} ms: ${d} m in ${STEP} ms, ground ${groundAt(land, h.x, h.z)}`); });
    last = now;
  }
});

it('GLOAM: two friends see a frightened herd in the same places, also once the nearer one is gone, and it goes home', () => {
  const start = 1_800_000_000_000, n = HERD_SIZES[0]!, first = herdsAt(start).slice(0, n), x = first.reduce((s, g) => s + g.x / n, 0), z = first.reduce((s, g) => s + g.z / n, 0);
  const apps = ['a', 'b'].map((me) => ({ me, keep: unkept(), shy: first.map((g, i) => calm(g, i / n)), runs: [] as { x: number; z: number }[] }));
  let due: { at: number; from: string; text: string }[] = [], worst = 0, off = 0, told = 0;
  for (let t = 0; t < 70_000; t += 1000 / 30) {
    // One runs through them and is gone after seven seconds, the other looks on, a picture behind and with a slower app.
    const where = [{ x: x - 40 + Math.max(0, t / 1000 - 1) * 7, z, speed: 7 }, { x, z: z - 70, speed: 0 }];
    apps.forEach((app, i) => {
      if ((i === 0 && t > 8000) || (i === 1 && Math.round(t * 0.03) % 2)) return;
      for (const m of due.filter((m) => m.at <= t && m.from !== app.me)) heeds(app.keep, m.from, parseWord(m.text)!);
      due = due.filter((m) => m.at > t || m.from === app.me);
      const ones = herdsAt(start + t).slice(0, n).map((g, j) => ({ g, s: app.shy[j]! })), friends = new Map(i === 0 || t <= 8000 ? [[apps[1 - i]!.me, where[1 - i]!]] : []);
      minds(app.keep, ones, { me: app.me, at: where[i]!, friends, comers: [where[i]!, ...friends.values()], free: () => true, runs: app.runs }, Math.round(start + t), i ? 1 / 15 : 1 / 30, (w) => { told++; due.push({ at: t + 60, from: app.me, text: wordText({ band: 0, ...w }) }); });
      app.runs = ones.filter(({ s }) => s.flees > 0.3).map(({ g, s }) => ({ x: g.x + s.x, z: g.z + s.z }));
      off = Math.max(off, ...app.shy.map((s) => Math.hypot(s.x, s.z)));
    });
    if (t < 8000) for (let j = 0; j < n; j++) worst = Math.max(worst, Math.hypot(apps[0]!.shy[j]!.x - apps[1]!.shy[j]!.x, apps[0]!.shy[j]!.z - apps[1]!.shy[j]!.z));
  }
  expect(off).toBeGreaterThan(15);
  expect(worst).toBeLessThan(3);
  expect(told).toBeGreaterThan(50);
  expect(apps[1]!.keep.key).toBe('');
  expect(Math.max(...apps[1]!.shy.map((s) => Math.hypot(s.x, s.z)))).toBeLessThan(1.1);
  const word = { band: 2, at: 5, t: 9, ones: [{ x: 1.25, z: -3, vx: 0.5, vz: 2, yaw: -1.5, alarm: 0.5, mood: -4 }] };
  expect(parseWord(wordText(word))).toEqual(word);
  for (const bad of ['["h",0,1,2,[1,2,3]]', '["h",-1,1,2,[]]', '["h",0,1,2,[9999,0,0,0,0,0,0]]', '["h",0,1,2,["1",0,0,0,0,0,0]]', '["h"', 7]) expect(parseWord(bad)).toBe(null);
});

it('GLOAM: the bolder harts come up to who sits still, both friends see them sniff, and they bolt when that one stands up', () => {
  const start = 1_800_000_000_000, n = HERD_SIZES[0]!, first = herdsAt(start).slice(0, n), x = first.reduce((s, g) => s + g.x / n, 0) + 8, z = first.reduce((s, g) => s + g.z / n, 0);
  const apps = ['a', 'b'].map((me) => ({ me, keep: unkept(), shy: first.map((g, i) => calm(g, i / n)) }));
  let due: { at: number; from: string; text: string }[] = [], near = 99, both = 0, bolts = 0;
  for (let t = 0; t < 75_000; t += 1000 / 30) {
    const where = [{ x, z, speed: 0, rests: t < 60_000 }, { x: x + 60, z, speed: 0 }];
    const sniffs = apps.map((app, i) => {
      for (const m of due.filter((m) => m.at <= t && m.from !== app.me)) heeds(app.keep, m.from, parseWord(m.text)!);
      due = due.filter((m) => m.at > t || m.from === app.me);
      const ones = herdsAt(start + t).slice(0, n).map((g, j) => ({ g, s: app.shy[j]! }));
      minds(app.keep, ones, { me: app.me, at: where[i]!, friends: new Map([[apps[1 - i]!.me, where[1 - i]!]]), comers: where, free: () => true, runs: [] }, Math.round(start + t), 1 / 30, (w) => due.push({ at: t + 60, from: app.me, text: wordText({ band: 0, ...w }) }));
      if (t < 60_000) near = Math.min(near, ...ones.filter(({ s }) => curious(s)).map(({ g, s }) => Math.hypot(g.x + s.x - x, g.z + s.z - z))); else bolts = Math.max(bolts, ...ones.map(({ s }) => s.flees));
      return ones.map(({ g, s }) => minding(g, s).sniffs === true);
    });
    if (sniffs[0]!.some((on, j) => on && sniffs[1]![j])) both++;
  }
  expect(near).toBeGreaterThan(1.6);
  expect(near).toBeLessThan(2.4);
  expect(both).toBeGreaterThan(60);
  expect(bolts).toBeGreaterThan(1);
});

it('GLOAM: the boat sails out from its berth, not against the wind, never onto the sand, and what is told of it is read back', () => {
  const s = atBerth();
  const go = (seconds: number, gear: number, to: number) => {
    for (let i = 0; i < seconds * 60; i++) { const d = to - s.yaw; s.gear = gear; sail(land, s, Math.max(-1, Math.min(1, -2 * (d - Math.round(d / (Math.PI * 2)) * Math.PI * 2))), 0.3, 1 / 60); }
  };
  go(12, 1, Math.PI / 2);
  go(40, 3, 2.3);
  expect(s.x).toBeLessThan(-260);
  expect(s.v).toBeGreaterThan(3.5);
  // Bow into the wind: no faster than by its oars.
  go(30, 3, s.yaw + windOver(s.yaw) + Math.PI);
  expect(s.v).toBeLessThan(2);
  // Straight at the island until it lies on the beach, and off it again.
  go(200, 3, -Math.PI / 2);
  expect(groundAt(land, s.x, s.z)).toBeLessThan(0);
  const { x } = s;
  go(20, -1, s.yaw);
  expect(Math.hypot(s.x - x)).toBeGreaterThan(5);

  // The newest helm holds, but nobody who steers loses it to one who only did not hear them.
  const k = { key: 'k', at: 5, steers: true }, a = { key: 'a', at: 6, steers: false };
  expect([holds(a, k), holds({ ...k, at: 7 }, a), holds(a, { ...k, steers: false }), holds({ ...a, steers: true }, k), holds(k, a)]).toEqual([false, true, true, true, false]);
  expect([holds({ ...a, at: 5 }, { ...k, steers: false }), holds(k, { ...a, at: 5 }), holds(k, k)]).toEqual([true, false, false]);

  // Whoever goes overboard far out stays beside it.
  const b = bodyAt(land, -420, 30, 0);
  walk(land, b, { x: 0, z: 1, run: false, jump: false }, [], 1 / 60);
  expect(Math.hypot(b.x + 420, b.z - 30)).toBeLessThan(0.2);

  const f = { t: 12, x: 1.5, y: 2, z: -3.25, yaw: 0.5, speed: 0, lamp: true, air: false, swims: false, seat: SEATS - 1, ship: { at: 1_800_000_000_000, x: -201.25, z: 25.5, yaw: 1.571, v: 4.2, gear: 3, rudder: -0.5 } };
  expect(frameText(f).length).toBeLessThan(200);
  expect(parseFrame(frameText(f))).toEqual(f);
  const { ship: _, ...passenger } = f;
  expect(parseFrame(frameText(passenger))).toEqual(passenger);
});

it('GLOAM: a slow machine gets fewer pixels until it goes smoothly, and a lighter picture where that is no help', () => {
  /** What a machine that takes `each` ms a picture and `pixels` ms for all of its pixels ends with, after `n` pictures. */
  const plays = (each: number, pixels: number, n = 4000, from = 1) => {
    const pace = createPace(from), said: string[] = [];
    for (let i = 0; i < n; i++) { const s = pace.took(Math.max(16.7, each + pixels * pace.share)); if (s) said.push(s); }
    return { share: pace.share, said };
  };
  expect(plays(4, 8)).toEqual({ share: 1, said: [] });
  const slow = plays(5, 25);
  expect(5 + 25 * slow.share).toBeLessThan(22);
  expect(slow.share).toBeGreaterThan(0.5);
  expect(slow.said).not.toContain('lighter');
  // Held up by something else, or by a screen that shows 30 a second: all its pixels back, and left alone.
  expect(plays(33.3, 0)).toEqual({ share: 1, said: Array.from({ length: 6 }, () => 'share') });
  expect(plays(60, 0).said.filter((s) => s === 'lighter')).toHaveLength(1);
  expect(plays(60, 0).share).toBe(1);
  // A phone begins with few of them: a quick one has all soon, a slow one as few as ever.
  expect(plays(4, 8, 1200, 0.4).share).toBe(1);
  expect(plays(5, 100, 4000, 0.4).share).toBeCloseTo(0.42 * 0.4, 2);
  // One that fewer pixels are no help to gets more of them, as long as that costs it nothing.
  expect(plays(33.3, 0, 6000, 0.4).share).toBe(1);
  expect(plays(30, 10, 6000, 0.4).share).toBeCloseTo(0.5, 2);
  // Busy for some seconds, once: nothing of it is left after a while.
  const busy = createPace(), heard: string[] = [];
  for (let i = 0; i < 9000; i++) { const s = busy.took(i > 300 && i < 420 ? 50 : 16.7); if (s) heard.push(s); }
  expect(busy.share).toBe(1);
  expect(heard).not.toContain('lighter');
  expect(plays(20, 80).said.at(-1)).toBe('lighter');
});

it('GLOAM: a flock feeds on the ground, bursts up when somebody comes, and comes down elsewhere without a jump', () => {
  const flocks = createFlocks(land, (x, z) => groundAt(land, x, z) > 0.7), T = 1_900_000_000_000, last = new Map<object, { x: number; y: number; z: number; n: number }>();
  const p = flocks.go(T, 0, { x: 0, z: 0 }, [], true) && flocks.places()[0]!;
  let flushed = 0, most = 0, low = 0;
  for (let n = 1; n < 60 * 45; n++) {
    const t = n / 60, me = { x: p.x + Math.max(0, 40 - 4 * t), z: p.z, speed: t < 10 ? 4 : 0 }, { birds, told } = flocks.go(T, t, me, [me], true);
    flushed += told.filter((e) => e.what === 'flush').length;
    for (const b of birds) {
      const was = last.get(b);
      low = Math.min(low, b.y - groundAt(land, b.x, b.z));
      if (was?.n === n - 1) most = Math.max(most, Math.hypot(b.x - was.x, b.y - was.y, b.z - was.z) * 60);
      last.set(b, { x: b.x, y: b.y, z: b.z, n });
    }
  }
  expect(flushed).toBe(1);
  expect(low).toBeGreaterThan(-0.01);
  expect(most).toBeLessThan(20);
  const q = flocks.places()[0]!;
  expect(Math.hypot(q.x - p.x, q.z - p.z)).toBeGreaterThan(12);
});

it('GLOAM: a slab stops one where it stands out of the ground, and nowhere else', () => {
  // Two sides of a wall 4 m long and 3 m high, 0.6 m apart, on a slope that buries one end of it.
  const wall = [-0.3, 0.3].flatMap((z) => [-2, 0, z, 2, 0, z, 2, 3, z, -2, 0, z, 2, 3, z, -2, 3, z]);
  const posts = postsOf(wall, { x: 10, y: 0, z: 5, turn: 0, kind: 3, size: 1 }, 0, (x) => 2 * Math.max(0, x - 10)), stops = (x: number, z: number) => posts.some((p) => Math.hypot(p.x - x, p.z - z) < p.r + 0.35);
  expect([[8.2, 5], [9, 5], [10, 5.4], [9, 4.6]].every(([x, z]) => stops(x!, z!))).toBe(true);
  expect([[12, 5], [9, 6.1], [9, 3.9], [7.2, 5]].some(([x, z]) => stops(x!, z!))).toBe(false);
});

it('GLOAM: a trunk that lies there has places to sit, each as high as a seat, with the legs free of it', () => {
  const wood = growWood(land), perches = perchesOf(land, wood);
  expect(perches.length).toBeGreaterThan(20);
  for (const p of perches) {
    expect(p.high).toBeGreaterThan(0.3);
    expect(p.high).toBeLessThan(0.66);
    // Their knees are off the middle of the trunk they sit on, on the side they look to.
    const trunks = [...wood.logs, ...wood.drift].filter((t) => t.kind === 0 && Math.hypot(t.x - p.x, t.z - p.z) < 1.7);
    expect(trunks.some((t) => { const off = (by: number) => Math.abs((p.x - Math.sin(p.yaw) * by - t.x) * Math.sin(t.turn) + (p.z - Math.cos(p.yaw) * by - t.z) * Math.cos(t.turn)); return off(0) < 0.25 && off(0.6) > 0.4; })).toBe(true);
  }
});
