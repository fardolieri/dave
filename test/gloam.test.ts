import { expect, it } from 'vitest';
import { CAMP, DAY_MS, FLOATS, bodyAt, frameText, groundAt, growLand, growWood, hourAt, parseFrame, parseTurn, turnText, walk, type Post } from '../src/core/gloam';

const land = growLand();

it('GLOAM: from the fire the land falls to the sea in the west, where the sun sets', () => {
  let before = groundAt(land, CAMP.x - 10, CAMP.z);
  for (let x = CAMP.x - 20; x > CAMP.x - 90; x -= 10) { const y = groundAt(land, x, CAMP.z); expect(y).toBeLessThanOrEqual(before + 0.05); before = y; }
  expect(groundAt(land, CAMP.x - 110, CAMP.z)).toBeLessThan(0);
  const wood = growWood(land);
  expect(wood.spires.length).toBeGreaterThan(400);
  expect(growWood(land)).toEqual(wood);
});

it('GLOAM: a day never runs backwards', () => {
  let was = hourAt(0);
  for (let t = 1000; t < DAY_MS; t += 1000) { const h = hourAt(t); expect(h).toBeGreaterThan(was); was = h; }
});

it('GLOAM: a wayfarer stops at a trunk, stays on the ground, and swims in the sea', () => {
  const post: Post = { x: CAMP.x - 8, z: CAMP.z + 6, r: 0.4 }, b = bodyAt(land, CAMP.x - 4, CAMP.z + 6);
  for (let i = 0; i < 300; i++) walk(land, b, { x: -1, z: 0, run: true, jump: false }, [post], 1 / 60);
  expect(Math.hypot(b.x - post.x, b.z - post.z)).toBeGreaterThanOrEqual(0.74);
  for (let i = 0; i < 60 * 40; i++) walk(land, b, { x: -1, z: 0, run: true, jump: false }, [], 1 / 60);
  expect(b.swims).toBe(true);
  expect(b.y).toBeCloseTo(-FLOATS, 1);
});

it('GLOAM: what players send is read back, and anything off is not', () => {
  const f = { t: 12, x: 1.5, y: 2, z: -3.25, yaw: 0.5, speed: 3.4, lamp: true, air: false, swims: true };
  expect(parseFrame(frameText(f))).toEqual(f);
  const t = { at: 5, shift: 1000, sky: 'fog' as const };
  expect(parseTurn(turnText(t))).toEqual(t);
  expect(parseFrame(turnText(t))).toBeNull();
  expect(parseTurn(frameText(f))).toBeNull();
  for (const bad of ['', '[]', '["w",1]', '["w",1,1e9,0,0,0,0,0]', '["w",1,0,0,0,1e308,0,1]', '["s",1,9000000000000000,null]', '["s",1,2,"hail"]', '["s",-1,2,null]', null, 5]) { expect(parseFrame(bad)).toBeNull(); expect(parseTurn(bad)).toBeNull(); }
});
