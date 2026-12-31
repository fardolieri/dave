// GLOAM: a quiet island at the end of the day, walked by whoever of the call is in it (ADR 0014). This is what is the
// same for everyone: the land, grown from a number; the hour and the weather, read off the Room's clock, so no app has to
// tell another; how a wayfarer moves; and what goes from player to player. Runtime-neutral: plain data only. Metres and
// seconds throughout, y up, the sea at 0, -z north.

/** The land is a square this many metres across, its middle at 0, 0; past its edge there is only sea. */
export const LAND = 512;
/** The land's height is known at the corners of cells this wide, and runs straight between them. */
export const CELL = 2;
const N = LAND / CELL;
export const SEED = 4117;

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

/** A number from 0 to 1 for two whole ones, whole-number arithmetic alone: the same in every browser. */
export function hash(x: number, y: number, seed = SEED): number {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(seed | 0, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  h = Math.imul(h ^ (h >>> 16), 2246822519);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}

/** Soft noise, 0 to 1. */
export function noise(x: number, y: number, seed = SEED): number {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  return mix(mix(hash(ix, iy, seed), hash(ix + 1, iy, seed), u), mix(hash(ix, iy + 1, seed), hash(ix + 1, iy + 1, seed), u), v);
}
function fbm(x: number, y: number, octaves: number, seed: number): number {
  let sum = 0, amp = 0.5, all = 0;
  for (let i = 0; i < octaves; i++) { sum += amp * noise(x, y, seed + i * 17); all += amp; amp *= 0.5; x = x * 2.03 + 11.3; y = y * 2.03 - 7.1; }
  return sum / all;
}

/** Where everyone comes in: a flat place at the wood's edge, open to the west, where the sun goes into the sea. */
export const CAMP = { x: -96, z: 26 } as const;
/** The bare hill with the standing stones. */
export const TOR = { x: 74, z: -78 } as const;
/** The tarn in the middle of the wood. */
export const TARN = { x: 34, z: 62, r: 30 } as const;

/** The land as it grew, before the places on it were made: metres over the sea. */
function wild(x: number, z: number): number {
  // An island whose coast wanders: how far in from it, 1 in the middle, below 0 out at sea.
  const angle = noise(x / 90 + 40, z / 90 + 40, SEED + 5) * 74 + noise(x / 31, z / 31, SEED + 6) * 20;
  const inland = 1 - (Math.sqrt(x * x * 0.82 + z * z * 1.12) + angle - 40) / 205;
  const hills = fbm(x / 118, z / 118, 5, SEED);
  // Long backs of rock, sharp on top.
  const ridge = 1 - Math.abs(2 * fbm(x / 150 + 9, z / 150 - 4, 4, SEED + 90) - 1);
  const up = smooth(0.02, 0.62, inland);
  let h = mix(-14, 2.2, smooth(-0.32, 0.12, inland));
  h += up * (hills * 21 - 5 + ridge * ridge * ridge * 30 * smooth(0.25, 0.8, inland));
  return h;
}

/** Height over the sea at a corner of a cell. */
function grown(x: number, z: number): number {
  let h = wild(x, z);
  const d = (p: { x: number; z: number }) => Math.sqrt((x - p.x) ** 2 + (z - p.z) ** 2);
  const camp = d(CAMP);
  h = mix(5.2 + 0.03 * camp, h, smooth(13, 44, camp));
  // From the fire the land falls to the west, a wide shallow vale, so the sun is seen going into the sea.
  const west = CAMP.x - x, aside = Math.abs(z - CAMP.z + 0.12 * west);
  const vale = smooth(2, 16, west) * (1 - smooth(14 + 0.3 * west, 34 + 0.62 * west, aside));
  h = mix(h, Math.min(h, 5.2 - 0.062 * Math.max(0, west - 6)), vale);
  const tor = d(TOR);
  h = mix(39 - 0.0065 * tor * tor, h, smooth(26, 74, tor));
  const tarn = d(TARN);
  h = mix(-3.4 + 5.4 * smooth(6, TARN.r, tarn), h, smooth(TARN.r - 2, TARN.r + 30, tarn));
  return h;
}

/** Every corner's height, row by row from the north-west: (N + 1) squared of them. */
export type Land = { readonly n: number; readonly heights: Float32Array };
export function growLand(): Land {
  const heights = new Float32Array((N + 1) * (N + 1));
  for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) heights[j * (N + 1) + i] = grown(i * CELL - LAND / 2, j * CELL - LAND / 2);
  return { n: N, heights };
}

/** How high the ground is at a spot. */
export function groundAt(land: Land, x: number, z: number): number {
  const u = clamp((x + LAND / 2) / CELL, 0, land.n - 1e-3), v = clamp((z + LAND / 2) / CELL, 0, land.n - 1e-3);
  const i = Math.floor(u), j = Math.floor(v), s = u - i, t = v - j, w = land.n + 1, h = land.heights;
  const a = h[j * w + i]!, b = h[j * w + i + 1]!, c = h[(j + 1) * w + i]!, d = h[(j + 1) * w + i + 1]!;
  // The two triangles the cell is drawn as (client/gloamland.ts), so nobody's feet sink in.
  return s + t <= 1 ? a + (b - a) * s + (c - a) * t : d + (c - d) * (1 - s) + (b - d) * (1 - t);
}
/** How steep it is there: 0 flat, 1 for 45 degrees. */
export function steepAt(land: Land, x: number, z: number): number {
  const e = CELL;
  return Math.hypot(groundAt(land, x + e, z) - groundAt(land, x - e, z), groundAt(land, x, z + e) - groundAt(land, x, z - e)) / (2 * e);
}

/** What stands on the land, and where: the same on every screen. `turn` in radians; `kind`, which of its look. */
export type Thing = { x: number; y: number; z: number; size: number; turn: number; kind: number };
export type Wood = { spires: Thing[]; lanterns: Thing[]; rocks: Thing[]; ferns: Thing[] };
export function growWood(land: Land): Wood {
  const wood: Wood = { spires: [], lanterns: [], rocks: [], ferns: [] };
  const step = 5;
  for (let gx = -LAND / 2; gx < LAND / 2; gx += step) for (let gz = -LAND / 2; gz < LAND / 2; gz += step) {
    const i = gx / step, j = gz / step;
    const x = gx + hash(i, j, 1) * step, z = gz + hash(i, j, 2) * step, y = groundAt(land, x, z), steep = steepAt(land, x, z);
    const roll = hash(i, j, 3), turn = hash(i, j, 4) * Math.PI * 2, kind = Math.floor(hash(i, j, 5) * 3), s = hash(i, j, 6);
    const camp = Math.hypot(x - CAMP.x, z - CAMP.z), tor = Math.hypot(x - TOR.x, z - TOR.z);
    // Woods come in patches, with glades between; none on the tor, on the sand, or between the fire and the sunset.
    const thick = smooth(0.42, 0.62, noise(x / 46 + 3, z / 46 + 8, SEED + 30));
    const west = x < CAMP.x && Math.abs(z - CAMP.z) < 16 + 0.5 * (CAMP.x - x), big = 0.5 + s * s * 2.6;
    const grows = y > 3 && steep < 0.75 && camp > 15 && tor > 40 && !west;
    if (grows && roll < 0.62 * thick) wood.spires.push({ x, y, z, turn, kind, size: 0.75 + s * 0.65 });
    else if (grows && roll > 0.62 && roll < 0.62 + 0.05 * (1.3 - thick)) wood.lanterns.push({ x, y, z, turn, kind, size: 0.8 + s * 0.5 });
    else if (y > -1 && camp > 11 && roll > 0.955) wood.rocks.push({ x, y, z, turn, kind, size: west ? Math.min(big, 0.6) : big });
    else if (y > 2.4 && steep < 0.8 && camp > 7 && roll > 0.7 && roll < 0.7 + 0.12 * (0.35 + thick)) wood.ferns.push({ x, y, z, turn, kind, size: 0.7 + s * 0.7 });
  }
  return wood;
}

/** A day and a night, by the Room's clock. */
export const DAY_MS = 14 * 60_000;
/**
 * The hour, 0 to 1: 0 midnight, 0.25 sunrise, 0.5 noon, 0.75 sunset. It does not run evenly: slowly while the sun is low,
 * which is what one comes for, and quickly through noon and the small hours.
 */
export function hourAt(now: number): number {
  const even = (((now / DAY_MS) % 1) + 1) % 1;
  return even + Math.sin(even * Math.PI * 4) * 0.045;
}
/** Which day it is, by the Room's clock: a new one starts at midnight. */
export const dayAt = (now: number): number => Math.floor(now / DAY_MS);

/** Where the sun stands at an hour, as a unit vector toward it: up in the east, over the south, down in the west. */
export function sunAt(hour: number): { x: number; y: number; z: number } {
  const a = (hour - 0.25) * Math.PI * 2;
  // Its arc leans to the south, so it never stands overhead and every shadow has a length.
  const lean = 0.62;
  return { x: Math.cos(a), y: Math.sin(a) * Math.cos(lean), z: Math.sin(a) * Math.sin(lean) };
}

/** The weather: each from 0 to 1. `mist` lies in the hollows, `cloud` covers the sky. */
export type Weather = { mist: number; cloud: number; rain: number; wind: number };
export const SKIES = {
  clear: { mist: 0.16, cloud: 0.18, rain: 0, wind: 0.25 },
  hazy: { mist: 0.45, cloud: 0.35, rain: 0, wind: 0.15 },
  fog: { mist: 1, cloud: 0.32, rain: 0, wind: 0.06 },
  grey: { mist: 0.4, cloud: 0.85, rain: 0.05, wind: 0.5 },
  rain: { mist: 0.55, cloud: 0.95, rain: 0.65, wind: 0.6 },
  storm: { mist: 0.6, cloud: 1, rain: 1, wind: 1 },
} as const satisfies Record<string, Weather>;
export type Sky = keyof typeof SKIES;
const TURNS: readonly Sky[] = ['clear', 'clear', 'clear', 'hazy', 'hazy', 'fog', 'grey', 'rain', 'storm'];
const SKY_MS = 200_000;
/** Which sky it is in the `n`th stretch of time; never a storm out of the blue. */
export function skyOf(n: number): Sky {
  const s = TURNS[Math.floor(hash(n, 7, SEED + 400) * TURNS.length)]!;
  const before = TURNS[Math.floor(hash(n - 1, 7, SEED + 400) * TURNS.length)]!;
  return s === 'storm' && (before === 'clear' || before === 'hazy') ? 'grey' : s;
}
export function weatherAt(now: number): Weather {
  const n = Math.floor(now / SKY_MS), t = smooth(0.7, 1, now / SKY_MS - n);
  const a = SKIES[skyOf(n)], b = SKIES[skyOf(n + 1)];
  return { mist: mix(a.mist, b.mist, t), cloud: mix(a.cloud, b.cloud, t), rain: mix(a.rain, b.rain, t), wind: mix(a.wind, b.wind, t) };
}

/** A wayfarer: where they stand, which way they look (`yaw`, 0 north, turning left), how fast they go. */
export type Body = { x: number; y: number; z: number; vx: number; vy: number; vz: number; yaw: number; ground: boolean; swims: boolean };
export type Wish = { x: number; z: number; run: boolean; jump: boolean };
export const WALK = 3.4, RUN = 7.2, SWIM = 2.4;
const GRAVITY = 19, JUMP = 7.2, STEEPEST = 1.25;
/** How deep a wayfarer stands in water before they swim. */
export const FLOATS = 1.15;
/** What stops a wayfarer: a trunk or a rock, a circle seen from above. */
export type Post = { x: number; z: number; r: number };

export function bodyAt(land: Land, x: number, z: number, yaw = 0): Body {
  return { x, y: groundAt(land, x, z), z, vx: 0, vy: 0, vz: 0, yaw, ground: true, swims: false };
}

/** A step of `dt` seconds. `wish` is which way to go, at most 1 long. Changes `b`. */
export function walk(land: Land, b: Body, wish: Wish, posts: Iterable<Post>, dt: number): void {
  const pace = b.swims ? SWIM : wish.run ? RUN : WALK;
  const grip = 1 - Math.exp(-(b.ground || b.swims ? 11 : 2.2) * dt);
  b.vx += (wish.x * pace - b.vx) * grip;
  b.vz += (wish.z * pace - b.vz) * grip;
  let x = b.x + b.vx * dt, z = b.z + b.vz * dt;
  // Too steep to climb: along the slope instead, as far as that goes.
  const climbs = (nx: number, nz: number) => {
    const far = Math.hypot(nx - b.x, nz - b.z);
    return far > 1e-6 && b.y - groundAt(land, b.x, b.z) < 0.4 && (groundAt(land, nx, nz) - groundAt(land, b.x, b.z)) / far > STEEPEST;
  };
  if (climbs(x, z)) { if (!climbs(x, b.z)) z = b.z; else if (!climbs(b.x, z)) x = b.x; else { x = b.x; z = b.z; } }
  for (const p of posts) {
    const dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz), r = p.r + 0.35;
    if (d < r && d > 1e-6) { x = p.x + (dx / d) * r; z = p.z + (dz / d) * r; }
  }
  const edge = LAND / 2 - 6;
  b.x = clamp(x, -edge, edge); b.z = clamp(z, -edge, edge);
  const floor = groundAt(land, b.x, b.z);
  b.swims = floor < -FLOATS && b.y < -FLOATS + 0.35;
  if (b.swims) { b.vy = 0; b.y += (-FLOATS - b.y) * (1 - Math.exp(-6 * dt)); b.ground = false; }
  else {
    if (b.ground && wish.jump) { b.vy = JUMP; b.ground = false; }
    b.vy -= GRAVITY * dt;
    b.y += b.vy * dt;
    // Down a slope the feet stay on it, unless in a jump.
    if (b.y <= floor || (b.ground && b.y - floor < 0.5)) { b.y = floor; b.vy = 0; b.ground = true; } else b.ground = false;
  }
  if (wish.x || wish.z) {
    const want = Math.atan2(-wish.x, -wish.z);
    let turn = want - b.yaw;
    turn -= Math.round(turn / (Math.PI * 2)) * Math.PI * 2;
    b.yaw += turn * (1 - Math.exp(-12 * dt));
  }
}

/** What a player tells the others of themself, many times a second. `t`: their clock, ms, which orders the frames. */
export type Frame = { t: number; x: number; y: number; z: number; yaw: number; speed: number; lamp: boolean; air: boolean; swims: boolean };
const r2 = (v: number) => Math.round(v * 100) / 100;
export const frameText = (f: Frame): string =>
  JSON.stringify(['w', Math.round(f.t), r2(f.x), r2(f.y), r2(f.z), r2(f.yaw % (Math.PI * 2)), r2(f.speed), (f.lamp ? 1 : 0) | (f.air ? 2 : 0) | (f.swims ? 4 : 0)]);
/** A frame as a friend's app sent it, or null for anything off. */
export function parseFrame(text: unknown): Frame | null {
  if (typeof text !== 'string' || text.length > 200) return null;
  let v: unknown;
  try { v = JSON.parse(text); } catch { return null; }
  if (!Array.isArray(v) || v.length < 8 || v[0] !== 'w' || !v.slice(1, 8).every((n) => typeof n === 'number' && Number.isFinite(n))) return null;
  const [t, x, y, z, yaw, speed, bits] = v.slice(1, 8) as [number, number, number, number, number, number, number];
  if (Math.abs(x) > LAND || Math.abs(z) > LAND || Math.abs(y) > 500 || Math.abs(yaw) > 100) return null;
  return { t, x, y, z, yaw, speed: clamp(speed, 0, 20), lamp: (bits & 1) !== 0, air: (bits & 2) !== 0, swims: (bits & 4) !== 0 };
}

/**
 * The sky turned by a player, for everyone: how far the clock was put on (ms), and which weather, null for the clock's own.
 * `at`: when, by the Room's clock; the last turn holds, and everyone says it again now and then for who came later.
 */
export type Turn = { at: number; shift: number; sky: Sky | null };
export const turnText = (t: Turn): string => JSON.stringify(['s', t.at, t.shift, t.sky]);
export function parseTurn(text: unknown): Turn | null {
  if (typeof text !== 'string' || text.length > 100 || !text.startsWith('["s"')) return null;
  let v: unknown;
  try { v = JSON.parse(text); } catch { return null; }
  if (!Array.isArray(v) || !Number.isSafeInteger(v[1]) || !Number.isSafeInteger(v[2]) || v[1] < 0 || v[2] < 0 || v[2] > 1e12) return null;
  const sky = v[3] as unknown;
  if (sky !== null && !(typeof sky === 'string' && Object.hasOwn(SKIES, sky))) return null;
  return { at: v[1] as number, shift: v[2] as number, sky: sky as Sky | null };
}
