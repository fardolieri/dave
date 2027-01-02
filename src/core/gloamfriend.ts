// A hart that is somebody's friend. It is one of the herds' (core/gloamherd.ts), won over with the pods of the lantern
// trees that it loves; from then on it goes with them instead, comes when they whistle, and carries them. Whoever it is
// the friend of moves it in their own app and tells the others; nobody else has to know it. Once they have left the
// island it is back with its herd.
import { LAND, beaconAt, floorAt, groundAt, hallOff, jettyAt, mix, smooth, type Body, type Land, type Post, type Wish } from './gloam';

/** How many pods one can carry, and how many it takes until a hart is a friend. */
export const PODS = 3;
/** How near a lantern tree's trunk one stands to pick one, and how near a hart to get onto it. */
export const PICKS = 2.6, MOUNTS = 2.9;
/** How fast it goes under a rider: a walk, with the stick a little way; a trot; a gallop. */
export const AMBLES = 1.9, TROTS = 4.7, GALLOPS = 10.4;
/** Its back over the ground, for one of size 1: where who rides it sits. */
export const SADDLE = { high: 1.5, back: 0.06 } as const;
/** Only a grown one carries somebody, and only a grown one is won over. */
export const GROWN = 0.8;

const { sin, cos, atan2, hypot, min, max, abs, exp, PI } = Math;
const clamp = (v: number, a: number, b: number) => min(b, max(a, v));
const around = (a: number) => a - Math.round(a / (2 * PI)) * 2 * PI;

/** Whether a hart goes there at all: not in over its chest, not onto boards or stairs, and not into the hall. */
export function treadable(land: Land, x: number, z: number): boolean {
  return groundAt(land, x, z) > -0.8 && hallOff(x, z) > 6.7 && jettyAt(x, z) === null && beaconAt(x, z) === null && hypot(x, z) < LAND / 2 && abs(floorAt(land, x, z) - groundAt(land, x, z)) < 0.3;
}
const GRAVITY = 17, LEAPS = 6.3;
/** No slope steeper than this, in metres up for one along, is ridden up, and none steeper than that down. */
const UP = 0.95, DOWN = 1.35;
/** How far its chest is before its middle. */
const CHEST = 0.75;

/**
 * A step of `dt` seconds with somebody on its back: `b` is where its hoofs are, and `wish` which way they want to go, as
 * for one who walks. It goes where its nose points and comes round like something of its weight: on the spot it turns
 * quickly, at a gallop in a wide bow. A leap needs a run.
 */
export function ride(land: Land, b: Body, wish: Wish, posts: Iterable<Post>, dt: number): void {
  const asks = min(1, hypot(wish.x, wish.z)), turns = asks > 0.05 ? around(atan2(-wish.x, -wish.z) - b.yaw) : 0;
  const fx = -sin(b.yaw), fz = -cos(b.yaw);
  let v = b.vx * fx + b.vz * fz;
  const here = groundAt(land, b.x, b.z), rises = (groundAt(land, b.x + fx, b.z + fz) - groundAt(land, b.x - fx, b.z - fz)) / 2;
  if (b.ground) {
    // Uphill and through water it is slower, and it has to come round before it is off.
    const pace = asks < 0.05 ? 0 : wish.run ? GALLOPS : mix(AMBLES, TROTS, smooth(0.45, 0.95, asks)) * min(1, asks / 0.35);
    const goal = pace * mix(wish.run ? 0.3 : 0.18, 1, smooth(-0.1, 0.85, cos(turns))) / ((1 + 0.8 * max(0, rises)) * (1 + 1.4 * smooth(0.1, 0.8, -here)));
    v += clamp((goal - v) * 4, -7.5, mix(7, 3.4, smooth(2, 8, v))) * dt;
    // (It brakes sooner than it turns round.)
    const most = mix(2.9, 1.75, smooth(1, 9, v));
    b.yaw = around(b.yaw + clamp(turns * 5, -most, most) * dt);
  }
  const ux = -sin(b.yaw), uz = -cos(b.yaw);
  let x = b.x + ux * v * dt, z = b.z + uz * v * dt;
  /** Whether it can set its hoofs there, coming from where it is. */
  const goes = (nx: number, nz: number) => {
    const far = hypot(nx - b.x, nz - b.z);
    if (far < 1e-7) return true;
    if (!treadable(land, nx, nz)) return treadable(land, b.x, b.z) ? false : groundAt(land, nx, nz) > here;
    const s = (groundAt(land, nx + (nx - b.x) / far * 0.3, nz + (nz - b.z) / far * 0.3) - here) / (far + 0.3);
    return s < UP && (s > -DOWN || !b.ground);
  };
  if (!goes(x, z)) { if (goes(x, b.z)) z = b.z; else if (goes(b.x, z)) x = b.x; else { x = b.x; z = b.z; } }
  // Round trunks and rocks with its chest and its middle; over what lies low it leaps.
  for (const p of posts) {
    if (p.over && b.y - floorAt(land, x, z) > 0.45) continue;
    for (const ahead of [CHEST, 0]) {
      const dx = x + ux * ahead - p.x, dz = z + uz * ahead - p.z, d = hypot(dx, dz), r = p.r + 0.42;
      if (d < r && d > 1e-6) { x += dx / d * (r - d); z += dz / d * (r - d); }
    }
  }
  const went = ((x - b.x) * ux + (z - b.z) * uz) / max(dt, 1e-4);
  // What holds it takes its speed.
  if (went < v - 0.2) v = max(went, v - 30 * dt, 0);
  b.x = x; b.z = z;
  b.vx = ux * v; b.vz = uz * v;
  const floor = groundAt(land, x, z);
  if (b.ground && wish.jump && v > 2.6) { b.vy = LEAPS; b.ground = false; }
  if (!b.ground) { b.vy -= GRAVITY * dt; b.y += b.vy * dt; if (b.y <= floor) { b.y = floor; b.vy = 0; b.ground = true; } } else { b.y = floor; b.vy = 0; }
  b.swims = false;
}

/** A hart on its own with its friend: where, which way, how fast, how far it went, how far its nose is down, whether it is on its way to them, how long it has stood, and for how long still it comes right up because they called. */
export type Mate = { who: number; x: number; z: number; yaw: number; speed: number; way: number; graze: number; goes: boolean; stood: number; called: number; /** Where its friend is, from the way it stands. */ looks: number; /** Seconds it could not get on. */ stuck: number; /** On which side it goes round what stands in its way, and for how long it still does so. */ side: number; rounds: number };
export const mateAt = (who: number, x: number, z: number, yaw: number): Mate => ({ who, x, z, yaw, speed: 0, way: 0, graze: 0, goes: false, stood: 0, called: 0, looks: 0, stuck: 0, side: who % 2 ? 1 : -1, rounds: 0 });

/** Ways round what stands before it, nearest first: all of them on the side it has chosen, and then the other. */
const ROUND = [0, 0.35, 0.7, 1.1, 1.6, 2.2, -0.35, -0.7, -1.1, -1.6, -2.2];
/**
 * Moves it on by `dt` seconds. It stands about and grazes near its friend, comes along when they go, walking, trotting or
 * at a gallop as it has to, and beside them rather than behind. `others`: where more harts are, which it keeps clear of. False once it cannot get to them: then it is brought.
 */
export function follows(m: Mate, to: { x: number; z: number; yaw: number; speed: number }, free: (x: number, z: number) => boolean, dt: number, others: readonly { x: number; z: number }[] = []): boolean {
  const far = hypot(to.x - m.x, to.z - m.z), side = m.who % 2 ? 1 : -1;
  m.called = max(0, m.called - dt);
  const near = m.called > 0 ? 2.1 : 3.4;
  if (m.goes ? far < near && to.speed < 1.2 : far > (m.called > 0 ? 2.8 : to.speed > 1.2 ? 4.6 : 6.5)) { m.goes = !m.goes; m.stuck = 0; }
  if (m.called > 0 && !m.goes) m.called = 0;
  // Beside them, on its own side, while they are on their way; straight up to them when they stand or call.
  const aside = smooth(1, 3, to.speed) * smooth(14, 5, far) * 1.9 * side, tx = to.x + cos(to.yaw) * aside, tz = to.z - sin(to.yaw) * aside, d = hypot(tx - m.x, tz - m.z);
  /** Where it can set its hoofs, and not on their toes. */
  const clear = (x: number, z: number) => free(x, z) && hypot(x - to.x, z - to.z) > 1.2 && !others.some((o) => hypot(x - o.x, z - o.z) < 1.5);
  const crowds = m.goes ? undefined : others.find((o) => hypot(m.x - o.x, m.z - o.z) < 1.7);
  let pace = 0, turn = 0;
  if (m.goes) {
    const wants = atan2(m.x - tx, m.z - tz);
    let a = NaN;
    m.rounds = max(0, m.rounds - dt);
    const ahead = (way: number) => [0.5, 1.3, 2.4].every((l) => clear(m.x - sin(way) * l, m.z - cos(way) * l));
    let round = ROUND.find((r) => ahead(wants + r * m.side));
    if (round !== undefined) {
      // What it goes round it goes round on one side, and not this way and that before it.
      if (round < 0 && m.rounds <= 0) { m.side = -m.side; round = -round; }
      if (round) m.rounds = 1.6;
      a = wants + round * m.side;
    }
    if (Number.isNaN(a)) a = wants;
    turn = around(a - m.yaw);
    // As fast as they go, and a little faster the farther it is behind.
    pace = clamp(to.speed * 0.98 + 0.75 * (d - (to.speed > 1.2 ? 1.2 : near - 0.4)), 0.9, GALLOPS + 0.6);
    // Between its walk and its trot it does not go for long: one or the other.
    if (pace > 1.9 && pace < 3) pace = d > 6 ? 3 : 1.9;
    pace *= smooth(-0.2, 0.8, cos(turn));
    // Before a trunk it has not come round yet it slows down in time.
    if (abs(turn) > 0.15) for (const l of [0.35, 0.7]) if (!clear(m.x - sin(m.yaw) * max(0.7, m.speed * l), m.z - cos(m.yaw) * max(0.7, m.speed * l))) pace = min(pace, l < 0.5 ? 0.7 : 2.6);
  }
  // Where another stands it does not, and goes a few steps.
  if (crowds) { turn = around(atan2(crowds.x - m.x, crowds.z - m.z) + 0.4 * side - m.yaw); pace = 1.1 * smooth(-0.5, 0.8, cos(turn)); }
  m.speed += clamp((pace - m.speed) * 4, -8.5, 5.5) * dt;
  if (m.speed < 0.02 && !m.goes && !crowds) m.speed = 0;
  const most = mix(2.4, 3, smooth(0, 4, m.speed));
  m.yaw = around(m.yaw + clamp(turn * 4, -most, most) * dt);
  const x = m.x - sin(m.yaw) * m.speed * dt, z = m.z - cos(m.yaw) * m.speed * dt, was = m.stuck;
  if (clear(x, z) || !clear(m.x, m.z)) { m.way += m.speed * dt; m.x = x; m.z = z; } else { m.speed *= exp(-6 * dt); m.stuck += dt; }
  if (m.goes && pace > 0.5 && m.speed < 0.3) m.stuck += dt;
  if (m.stuck === was) m.stuck = max(0, m.stuck - 0.5 * dt);
  m.stood = m.speed < 0.15 ? m.stood + dt : 0;
  m.looks = around(atan2(m.x - to.x, m.z - to.z) - m.yaw);
  // It looks at them for a while, and then there is grass; now and then it looks up to see whether they are still there.
  const eats = m.stood > 2.6 && (m.stood + m.who * 3.7) % 13 > 2.4;
  m.graze += clamp((eats ? 1 : 0) - m.graze, -1.8 * dt, 0.7 * dt);
  return m.stuck < 3.5 && far < 75;
}

/** What a friend's app tells of their hart: which one (-1: it is none any more), where it is, and whether they ride it. `t`: their clock, as in their frames. */
export type MateWord = { t: number; who: number; x: number; z: number; yaw: number; speed: number; graze: number; rides: boolean };
const r2 = (v: number) => Math.round(v * 100) / 100 || 0;
export const mateText = (w: MateWord): string => JSON.stringify(['m', Math.round(w.t), w.who, r2(w.x), r2(w.z), r2(w.yaw), r2(w.speed), (w.rides ? 16 : 0) + Math.round(w.graze * 15)]);
/** One's pods are liked: which hart ate one, and how many it has had from them. */
export const fedText = (who: number, had: number): string => JSON.stringify(['n', who, had]);
const numbers = (text: unknown, kind: string, count: number): number[] | null => {
  if (typeof text !== 'string' || text.length > 120 || !text.startsWith(`["${kind}"`)) return null;
  let v: unknown;
  try { v = JSON.parse(text); } catch { return null; }
  return Array.isArray(v) && v.length === count + 1 && v.slice(1).every((n) => typeof n === 'number' && Number.isFinite(n)) ? v.slice(1) as number[] : null;
};
/** As a friend's app sent it, or null for anything off; `many`: how many harts there are. */
export function parseMate(text: unknown, many: number): MateWord | null {
  const v = numbers(text, 'm', 7);
  if (!v) return null;
  const [t, who, x, z, yaw, speed, bits] = v as [number, number, number, number, number, number, number];
  if (!Number.isInteger(who) || who < -1 || who >= many || abs(x) > LAND || abs(z) > LAND || abs(yaw) > 100 || !Number.isInteger(bits) || bits < 0 || bits > 31) return null;
  return { t, who, x, z, yaw, speed: clamp(speed, 0, 14), graze: (bits & 15) / 15, rides: bits > 15 };
}
export function parseFed(text: unknown, many: number): { who: number; had: number } | null {
  const v = numbers(text, 'n', 2);
  return v && Number.isInteger(v[0]) && v[0]! >= 0 && v[0]! < many && Number.isInteger(v[1]) && v[1]! > 0 && v[1]! <= PODS ? { who: v[0]!, had: v[1]! } : null;
}
/** The hart that is mine, as it is kept on this device: its number, or none. */
export const parseOwnHart = (raw: string | null): number | null => raw && /^\d{1,2}$/.test(raw) ? Number(raw) : null;
