import { expect, it } from 'vitest';
import { CAMP, DAY_MS, FLOATS, HALL, bodyAt, frameText, groundAt, growLand, growWood, hallOff, hallPosts, hourAt, housed, parseFrame, parseTurn, turnText, walk, walled, type Post } from '../src/core/gloam';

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
  const t = { at: 5, shift: 1000, sky: 'fog' as const };
  expect(parseTurn(turnText(t))).toEqual(t);
  expect(parseFrame(turnText(t))).toBeNull();
  expect(parseTurn(frameText(f))).toBeNull();
  for (const bad of ['', '[]', '["w",1]', '["w",1,1e9,0,0,0,0,0]', '["w",1,0,0,0,1e308,0,1]', '["s",1,9000000000000000,null]', '["s",1,2,"hail"]', '["s",-1,2,null]', null, 5]) { expect(parseFrame(bad)).toBeNull(); expect(parseTurn(bad)).toBeNull(); }
});
