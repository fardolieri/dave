// The harts of GLOAM: small herds that graze their way around the island. Where each one is follows from the Room's clock
// alone, so every friend sees the same herd in the same place and nobody has to tell another. Once they take fright that no
// longer does: then the friend nearest to them keeps them and tells the others, until they are back at peace. The hares are
// kept the same way, each by itself.
import { hash, LAND, mix, noise, smooth } from './gloam';

/** An animal now: `speed` in metres a second, `way` metres walked, which moves the legs, `graze` 0 looking up to 1 with its nose in the grass. */
export type Grazer = { x: number; z: number; yaw: number; speed: number; way: number; graze: number; size: number; crown: boolean };

/** Where a herd goes, one place after another and round again: open meadows, with nothing but grass between them. */
const HERDS: readonly { count: number; stops: readonly (readonly [number, number])[] }[] = [
  // Below the camp, where the sun goes down behind them.
  { count: 7, stops: [[-131, -14], [-119, 6], [-141, 14], [-146, 40], [-127, 47], [-150, 20], [-146, -20]] },
  { count: 6, stops: [[-78, -138], [-42, -134], [-6, -138], [24, -142], [-10, -122], [-48, -142]] },
  { count: 6, stops: [[170, -52], [184, -20], [180, 12], [174, 32], [188, 0], [176, -36]] },
];
/** A herd stays at a place this long, the way there included. */
const STAY = 100;
/** How many each herd has; `herdsAt` gives them one herd after the other. */
export const HERD_SIZES: readonly number[] = HERDS.map((h) => h.count);
const spin = (a: number) => a - Math.round(a / (Math.PI * 2)) * Math.PI * 2;

/** The spots one animal has at its herd's `visit`th place, one after the other. */
function spot(herd: number, one: number, visit: number, n: number): [number, number] {
  const { stops } = HERDS[herd]!, [x, z] = stops[((visit % stops.length) + stops.length) % stops.length]!, row = 700 + herd * 40 + one;
  // Each has its own side of the herd, so they do not stand in each other.
  const a = one * 2.4 + hash(visit, row, 5) * 0.7, far = 2.2 + 2.3 * Math.sqrt(one) + n * 1.3 * hash(visit * 3 + n, row, 6);
  return [x + Math.cos(a + n * 0.35) * far, z + Math.sin(a + n * 0.35) * far];
}

/** All of them at a moment, `now` by the Room's clock, in ms. */
export function herdsAt(now: number): Grazer[] {
  const out: Grazer[] = [];
  const t = now / 1000;
  HERDS.forEach((herd, h) => {
    const visit = Math.floor(t / STAY) + h * 3, u = ((t % STAY) + STAY) % STAY;
    for (let i = 0; i < herd.count; i++) {
      const row = 500 + h * 40 + i, d = (n: number) => hash(visit, row, n);
      // Over to the new place, and there from spot to spot; one after the other sets off.
      const legs = [
        { from: spot(h, i, visit - 1, 2), to: spot(h, i, visit, 0), at: 9 * d(1), pace: 1.5 + 0.35 * hash(i, row, 2) },
        { from: spot(h, i, visit, 0), to: spot(h, i, visit, 1), at: 50 + 12 * d(3), pace: 0.8 },
        { from: spot(h, i, visit, 1), to: spot(h, i, visit, 2), at: 74 + 12 * d(4), pace: 0.8 },
      ];
      const yawOf = (l: (typeof legs)[number]) => Math.atan2(-(l.to[0] - l.from[0]), -(l.to[1] - l.from[1]));
      let k = legs.length - 1;
      while (k > 0 && legs[k]!.at > u) k--;
      const leg = legs[k]!, past = Math.max(0, u - leg.at), far = Math.hypot(leg.to[0] - leg.from[0], leg.to[1] - leg.from[1]);
      // It takes a second to get going and one to stop.
      const all = far / leg.pace + 1, on = u >= leg.at && past < all;
      const gone = past >= all ? far : past < 1 ? (leg.pace * past * past) / 2 : past > all - 1 ? far - (leg.pace * (all - past) ** 2) / 2 : leg.pace * (past - 0.5);
      const q = far > 0 ? gone / far : 1;
      const before = k ? yawOf(legs[k - 1]!) : yawOf({ from: spot(h, i, visit - 1, 1), to: spot(h, i, visit - 1, 2), at: 0, pace: 1 }), yaw = before + spin(yawOf(leg) - before) * smooth(0, 1.6, past);
      const stood = on ? 0 : u < leg.at ? 5 : past - all, up = smooth(0.5, 0.58, noise(t / 7 + i * 13.7, h * 5.1 + 0.5, 4211));
      out.push({
        x: leg.from[0] + (leg.to[0] - leg.from[0]) * q, z: leg.from[1] + (leg.to[1] - leg.from[1]) * q, yaw, way: gone,
        speed: on ? leg.pace * Math.min(1, past, all - past) : 0,
        graze: smooth(0.4, 2.2, stood) * (1 - up) * (u < leg.at ? smooth(0, 1.5, leg.at - u) : k < 2 ? smooth(0, 1.5, legs[k + 1]!.at - u) : 1),
        size: i === 0 ? 1.08 : i % 3 === 2 ? 0.62 + 0.16 * hash(i, row, 7) : 0.88 + 0.12 * hash(i, row, 7), crown: i % 3 === 0,
      });
    }
  });
  return out;
}

/**
 * One's fright: how far it is from where its herd would have it (`x`, `z`; `gx`, `gz`: where that was a picture ago), and
 * how fast it goes there; which way it looks and what its legs do, eased here too. `alarm`: 0 at peace to 1 with its head
 * up, `flees`: seconds it still runs, `waits`: seconds until it starts (below 0: it does not), `since`: seconds since it
 * ran, `looks`: where whoever it minds is, from the way it stands, and `far` how far off.
 * `seeks`: where it turns to while it runs, from the way it stands: its head is there first.
 * `still`: seconds that one has kept still and low, below 0 until it cares again; `met`: seconds it has stood before them.
 * `lured`: they hold out a pod; `tame`: from 0 to 1, how much of its fear of everybody it lost over the pods it had.
 */
export type Shy = { x: number; z: number; gx: number; gz: number; vx: number; vz: number; yaw: number; way: number; speed: number; alarm: number; flees: number; waits: number; since: number; looks: number; seeks: number; far: number; still: number; met: number; own: number; hare: boolean; lured: boolean; tame: number };
/** `own`: from 0 to 1, the same in every app, so that no two start alike. */
export const calm = (g: Grazer, own = 0.5, hare = false): Shy => ({ x: 0, z: 0, gx: g.x, gz: g.z, vx: 0, vz: 0, yaw: g.yaw, way: 0, speed: 0, alarm: 0, flees: 0, waits: -1, since: 99, looks: 0, seeks: 0, far: 1e9, still: 0, met: 0, own, hare, lured: false, tame: 0 });
/** Whether it is out of its herd's ways, and somebody has to keep it. */
const astir = (s: Shy) => s.flees > 0 || s.waits >= 0 || s.alarm > 0 || curious(s) || Math.hypot(s.x, s.z) > 1;
/** Someone it may be shy of, and how fast they go. */
export type Comer = { x: number; z: number; speed: number; /** Ducked and softly: they let one much nearer. */ sneaks?: boolean; /** Sitting on the ground. */ rests?: boolean; /** Pods in their hand. */ pods?: number; /** On a hart of their own: nearly one of them. */ rides?: boolean };

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
/** Ways round what stands before one that runs, nearest first. */
const ROUND = [0, 0.45, -0.45, 0.9, -0.9, 1.5, -1.5];
const NOBODY: readonly { x: number; z: number }[] = [];
/** How much of its herd's walk it goes along with: all of it among them, none once it is away from them. */
const along = (s: Shy) => smooth(4, 1, Math.hypot(s.x, s.z));
/** How fast it goes over the ground. */
const going = (g: Grazer, s: Shy): [number, number] => { const k = g.speed * along(s); return [-Math.sin(g.yaw) * k + s.vx, -Math.cos(g.yaw) * k + s.vz]; };

/** Whom of the `comers` one at a spot minds most, how far off they are, and how near they may come. */
function minded(s: Shy, x: number, z: number, comers: readonly Comer[]): { who: Comer | null; far: number; wary: number } {
  let who: Comer | null = null, far = 1e9, wary = 0;
  for (const c of comers) {
    // A hare sits tight, and trusts in not being seen.
    const d = Math.hypot(x - c.x, z - c.z), w = (c.sneaks || c.rests ? (c.speed > 0.4 ? 3.2 : 1.6) : c.speed > 4.5 ? 16 : c.speed > 0.4 ? 8.5 : 5) * (s.hare ? 0.42 : (1 - 0.68 * s.tame) * (c.rides ? 0.45 : 1));
    if (d - w < far - wary) { who = c; far = d; wary = w; }
  }
  s.far = far;
  s.looks = who && far < 60 ? spin(Math.atan2(x - who.x, z - who.z) - s.yaw) : 0;
  return { who, far, wary };
}

/** From how far off they wonder who sits there, and how near they come to find out. */
const WONDERS = 20, NOSE = 2.05;
/**
 * Whether one is on its way to whoever keeps still and low near it, or stands before them: the boldest of a herd first,
 * after a dozen seconds, and the shyer half of it never. For a pod of the lantern trees every one of them comes.
 */
export const curious = (s: Shy): boolean => !s.hare && (s.own < 0.45 || s.lured) && s.still > 8 + 60 * s.own;
/** Counts how long whoever it minds has kept still. Once it has had a good look it goes back, and does not care for a while. */
function wonders(s: Shy, who: Comer | null, dt: number): void {
  if (s.hare) return;
  const low = who !== null && s.far < (who.pods ? 1.4 : 1) * WONDERS && (who.sneaks || who.rests) && who.speed < 0.4;
  s.lured = !!low && (who?.pods ?? 0) > 0;
  // What it had of somebody's hand it forgets over a few minutes.
  s.tame = Math.max(0, s.tame - dt / 400);
  if (s.flees > 0 || s.waits >= 0) { s.still = Math.min(s.still, 0); s.met = 0; }
  else if (s.still < 0) s.still = Math.min(0, s.still + (low && who!.pods ? 12 : 1) * dt);
  else s.still = low ? s.still + (s.lured && !curious(s) ? 6 : 1) * dt : Math.max(0, s.still - 4 * dt);
  s.met = curious(s) && s.far < NOSE + 0.5 ? s.met + dt : 0;
  if (s.met > 7 + 9 * s.own || s.still > 110) { s.still = -50 - 60 * s.own; s.met = 0; }
}

/** The way one runs from `who`, standing at a spot. */
const bolts = (s: Shy, who: Comer, x: number, z: number): number => Math.atan2(who.x - x, who.z - z) + (s.own - 0.5) * mix(2, 0.8, smooth(3, 7, s.speed));

/**
 * Moves one on by `dt` seconds. Whoever comes near it looks at with its head up; closer, and sooner if they run, it is
 * off for a few seconds, slows down and looks back, and it walks back to its herd when they are gone.
 * Whoever sits still it comes to have a look at, a few steps at a time. `free` says where it can stand, `others`
 * where those of its herd are who run just now: one that starts takes the rest along.
 */
export function shies(g: Grazer, s: Shy, comers: readonly Comer[], free: (x: number, z: number) => boolean, dt: number, others = NOBODY): void {
  // Its herd walks on without it once it is away from them, and does not pull it into a tree.
  const k = 1 - along(s), dx = g.x - s.gx, dz = g.z - s.gz, stays = k < 1 && (s.x || s.z) && !free(g.x + s.x - dx * k, g.z + s.z - dz * k) ? 1 : k;
  s.x -= dx * stays; s.z -= dz * stays; s.gx = g.x; s.gz = g.z;
  const x = g.x + s.x, z = g.z + s.z, off = Math.hypot(s.x, s.z), { who, far, wary } = minded(s, x, z, comers);
  const minds = who !== null && far < wary + (s.hare ? 5 : 11);
  if (s.flees <= 0 && s.waits < 0) {
    if (who && far < wary) s.waits = s.since < 2 ? 0 : (s.hare ? 0 : 0.16) + 0.25 * s.own;
    else if (s.since > 3 && others.some((o) => Math.hypot(o.x - x, o.z - z) < 11)) s.waits = 0.12 + 0.65 * s.own;
  }
  if (comers.length) wonders(s, who, dt);
  const nosy = curious(s) && who !== null;
  if (s.waits >= 0 && (s.waits -= dt) < 0) { s.waits = -1; s.flees = (s.hare ? 1.3 : 2) + 1.5 * s.own; }
  s.since = s.flees > 0 ? 0 : s.since + dt;
  // Who only stands there is nothing to fear after a while.
  const alarmed = s.flees > 0 || s.waits >= 0 || s.since < 3 || (minds && (who!.speed > 0.4 || s.since < 9));
  s.alarm = clamp(s.alarm + (alarmed ? 4 : -0.5) * dt, 0, 1);

  /** The way nearest to `a` that is open for the next steps. */
  const open = (a: number) => { const side = s.own < 0.5 ? -1 : 1; for (const r of ROUND) { const c = Math.sin(a + r * side), d = Math.cos(a + r * side); if (free(x - c * 1.2, z - d * 1.2) && free(x - c * 2.6, z - d * 2.6)) return a + r * side; } return s.yaw; };
  let wx = 0, wz = 0, most = 4.5, turn = 2.2, to = s.yaw;
  if (s.flees > 0) {
    s.flees -= dt;
    // Away from them, each a little to its own side, and a hare this way and that; not so far that it could not find its herd again.
    // And at first well to that side, so that they burst apart and do not leave as one.
    let a = who && far < 60 ? bolts(s, who, x, z) : s.yaw;
    if (s.hare) a += (Math.floor(s.way / 2.8) % 2 ? 0.75 : -0.75);
    if (off > 45) a += spin(Math.atan2(s.x, s.z) - a) * smooth(45, 65, off);
    to = open(a);
    // It gets going as it comes round, and runs where it looks.
    const pace = (s.hare ? 7.6 : 8.6 - 1.1 * s.own) * clamp(1.25 * Math.cos(to - s.yaw), 0.12, 1);
    wx = -Math.sin(s.yaw) * pace; wz = -Math.cos(s.yaw) * pace; most = 13;
    // Its head comes round before its shoulders do.
    turn = s.hare ? 6 : mix(1.6, 6, smooth(0.1, 1.1, s.speed)); s.seeks = spin(to - s.yaw);
  } else if (s.waits >= 0 && !s.hare && who && far < wary + 1) {
    // Startled, it springs back a little before it turns.
    const a = Math.atan2(who.x - x, who.z - z);
    wx = -Math.sin(a) * 0.9; wz = -Math.cos(a) * 0.9; most = 8;
  } else if (nosy) {
    // A few steps, and a look; slower and with longer looks the nearer it is. And never quite straight to them.
    const a = Math.atan2(x - who.x, z - who.z), close = smooth(9, 3, far), beat = s.still / (4.6 + 2 * s.own), steps = beat - Math.floor(beat) < 0.62 - 0.22 * close;
    to = far > NOSE + 1.5 ? open(a + (s.own < 0.15 ? 0.3 : -0.3)) : a;
    const pace = steps && far > NOSE ? (s.lured ? 1.5 : 1) * (0.95 - 0.5 * close) * clamp(1.6 * Math.cos(to - s.yaw) - 0.5, 0, 1) : 0;
    // Its herd may walk on without it.
    const [hx, hz] = going(g, s);
    wx = -Math.sin(s.yaw) * pace - (hx - s.vx); wz = -Math.cos(s.yaw) * pace - (hz - s.vz); most = 2.2; turn = 1.3;
  } else if ((!minds || s.still < 0) && s.since > 4 && off > 0.05) {
    // Back to its herd, turning that way first; the last steps any way.
    // And faster than they walk on, or it would never be there.
    const back = Math.max(Math.min(off > 12 ? 2.8 : 1.5, off * 0.5), off > 1 ? g.speed * (1 - along(s)) + 0.7 * smooth(1, 2, off) : 0);
    if (off > 2) { to = open(Math.atan2(s.x, s.z)); const pace = back * clamp(1.4 * Math.cos(to - s.yaw) - 0.3, 0.05, 1); wx = -Math.sin(s.yaw) * pace; wz = -Math.cos(s.yaw) * pace; } else { wx = (-s.x / off) * back; wz = (-s.z / off) * back; }
  }
  const ax = wx - s.vx, az = wz - s.vz, a = Math.hypot(ax, az), by = a > 1e-6 ? Math.min(1, (most * dt) / a, 1 - Math.exp(-7 * dt)) : 0;
  s.vx += ax * by; s.vz += az * by;
  // Past what is in its way, along it, or it stands before it.
  let past = false;
  for (const r of ROUND) {
    const c = Math.cos(r) * Math.cos(r * 0.6), n = Math.sin(r) * Math.cos(r * 0.6), vx = s.vx * c - s.vz * n, vz = s.vx * n + s.vz * c;
    if (free(x + vx * dt, z + vz * dt)) { s.vx = vx; s.vz = vz; s.x += vx * dt; s.z += vz * dt; past = true; break; }
  }
  if (!past) s.vx = s.vz = 0;
  // Should it ever be where it cannot stand: nearer to them.
  if (off > 0.5 && !free(x, z)) { const by = Math.min(1, (2.5 * dt) / off); s.x -= s.x * by; s.z -= s.z * by; }
  const [vx, vz] = going(g, s), speed = Math.hypot(vx, vz);
  s.speed += (speed - s.speed) * (1 - Math.exp(-6 * dt));
  s.way += s.speed * dt;
  if (s.flees <= 0) {
    if (nosy) { /* It looks where it goes, or at them. */ }
    else if (wx || wz ? off <= 2 : Math.hypot(s.vx, s.vz) > 0.35) to = speed > 0.3 ? Math.atan2(-vx, -vz) : s.yaw;
    else if (wx || wz) { /* It comes round to its herd. */ }
    // It stands, and turns half round to whoever that was.
    else if (s.alarm > 0.5 && g.speed < 0.1) to = Math.abs(s.looks) > 1 && s.since > 0.8 ? s.yaw + s.looks - 0.7 * Math.sign(s.looks) : s.yaw;
    else to = g.yaw;
  }
  s.yaw += clamp(spin(to - s.yaw) * (1 - Math.exp(-(s.flees > 0 ? 9 : 3) * dt)), -turn * dt, turn * dt);
}

/** What one's head does: in the grass, or up and turned to whoever it minds, or stretched out to sniff at them. */
export const minding = (g: Grazer, s: Shy): { graze: number; looks?: number; sniffs?: boolean } => {
  const nosy = curious(s);
  if (s.flees > 0) return { graze: 0, looks: s.seeks };
  return { graze: nosy ? 0 : g.graze * (1 - s.alarm), ...(nosy || s.alarm > 0.3 ? { looks: s.looks } : {}), ...(nosy && s.far < NOSE + 0.9 ? { sniffs: true } : {}) };
};

/** One of them as its keeper tells it: where it is on the island and how fast it goes there; `mood`: seconds it still runs, or below 0 those since it ran. */
export type Told = { x: number; z: number; vx: number; vz: number; yaw: number; alarm: number; mood: number };
/** What the keeper of a band tells: when they took it and when this was, both by the Room's clock. Nobody in `ones`: it is at peace again. */
export type Word = { band: number; at: number; t: number; ones: Told[] };
const r2 = (v: number) => Math.round(v * 100) / 100 || 0;
const tell = (g: Grazer, s: Shy): Told => { const [vx, vz] = going(g, s); return { x: g.x + s.x, z: g.z + s.z, vx, vz, yaw: s.yaw, alarm: s.alarm, mood: s.flees > 0 ? s.flees : -Math.min(99, s.since) }; };
export const wordText = (w: Word): string => JSON.stringify(['h', w.band, Math.round(w.at), Math.round(w.t), w.ones.flatMap((o) => [r2(o.x), r2(o.z), r2(o.vx), r2(o.vz), r2(spin(o.yaw)), r2(o.alarm), r2(o.mood)])]);
/** A keeper's word as a friend's app sent it, or null for anything off. */
export function parseWord(text: unknown): Word | null {
  if (typeof text !== 'string' || text.length > 800 || !text.startsWith('["h"')) return null;
  let v: unknown;
  try { v = JSON.parse(text); } catch { return null; }
  if (!Array.isArray(v) || ![v[1], v[2], v[3]].every((n) => Number.isSafeInteger(n) && n >= 0)) return null;
  const [band, at, t, list] = v.slice(1) as [number, number, number, unknown];
  if (!Array.isArray(list) || list.length % 7 || !list.every((n) => typeof n === 'number' && Number.isFinite(n))) return null;
  const ones: Told[] = [];
  for (let i = 0; i < list.length; i += 7) {
    const [x, z, vx, vz, yaw, alarm, mood] = list.slice(i, i + 7) as [number, number, number, number, number, number, number];
    if (Math.abs(x) > 2 * LAND || Math.abs(z) > 2 * LAND || Math.abs(yaw) > 100) return null;
    ones.push({ x, z, vx: clamp(vx, -12, 12), vz: clamp(vz, -12, 12), yaw, alarm: clamp(alarm, 0, 1), mood: clamp(mood, -99, 5) });
  }
  return { band, at, t, ones };
}

/** Moves one that another keeps to where it was told to be, `ago` seconds ago. */
function follows(g: Grazer, s: Shy, o: Told, ago: number, comers: readonly Comer[], dt: number): void {
  // On the way it had, and nearer to where it should be; nothing newer came for a while: it stands.
  const on = Math.min(0.35, Math.max(0, ago)), goes = ago < 0.35 ? 1 : 0, f = 1 - Math.exp(-7 * dt);
  let x = s.gx + s.x + o.vx * goes * dt, z = s.gz + s.z + o.vz * goes * dt;
  const dx = o.x + o.vx * on - x, dz = o.z + o.vz * on - z, by = Math.hypot(dx, dz) > 25 ? 1 : f;
  x += dx * by; z += dz * by;
  s.x = x - g.x; s.z = z - g.z; s.gx = g.x; s.gz = g.z;
  const k = g.speed * along(s);
  s.vx = o.vx * goes + Math.sin(g.yaw) * k; s.vz = o.vz * goes + Math.cos(g.yaw) * k;
  s.speed += (Math.hypot(o.vx, o.vz) * goes - s.speed) * (1 - Math.exp(-6 * dt));
  s.way += s.speed * dt;
  s.yaw += spin(o.yaw - s.yaw) * (1 - Math.exp(-10 * dt));
  s.alarm += clamp(o.alarm - s.alarm, -4 * dt, 4 * dt);
  s.waits = -1; s.flees = Math.max(0, o.mood - Math.max(0, ago)); s.since = o.mood > 0 ? Math.max(0, ago - o.mood) : ago - o.mood;
  const { who } = minded(s, x, z, comers);
  // Nobody tells where it is about to run. Its head turns there first, so until it is under way that is worked out here.
  s.seeks = s.flees > 0 && who ? spin(bolts(s, who, x, z) - s.yaw) * (1 - smooth(1, 4, s.speed)) : 0;
  wonders(s, who, dt);
}

/**
 * Who keeps a band that is astir, '' for nobody; since when and when they last told of it, by the Room's clock; and what.
 * `calls`: since when it would need a keeper and has none, 0 while it does not.
 */
export type Keep = { key: string; at: number; t: number; calls: number; ones: Told[] };
export const unkept = (): Keep => ({ key: '', at: 0, t: 0, calls: 0, ones: [] });
/** After so long without a word, ms, its keeper is gone; until then, and once a word is so late, each app guesses on. */
const SILENT = 900, LATE = 350;
/** How long one waits for whoever is nearer to take a band, ms: their app may be an older one that does not, or asleep. */
const WAITS = 300;
/** Whether what a friend tells holds from now on; the newer keeper does, and of two at once the one whose key comes first. */
export function heeds(k: Keep, from: string, w: Word): boolean {
  if (from === k.key ? w.at < k.at || w.t <= k.t : w.at < k.at || (w.at === k.at && !(k.key && from < k.key))) return false;
  k.key = w.ones.length ? from : ''; k.at = w.at; k.t = w.t; k.ones = w.ones;
  return true;
}
/**
 * Whether a band is mine to keep: I have it, or I am the nearest to it and nobody has it, or I am a good deal nearer than
 * who does. `fars`: how far from it everyone on the island is, me too.
 */
function mine(k: Keep, me: string, fars: ReadonlyMap<string, number>, now: number): boolean {
  if (k.key === me) return true;
  const own = fars.get(me)!;
  for (const [key, far] of fars) if (far < own || (far === own && key < me)) return false;
  return !(fars.has(k.key) && now - k.t < SILENT) || own < fars.get(k.key)! - 6;
}
/** How often the keeper of a band tells of it, ms. */
const TELLS = 100;
/** One's app, and what it knows: whoever else is on the island, where one may stand, who of all the harts runs just now. */
export type Ground = { me: string; at: { x: number; z: number }; friends: ReadonlyMap<string, { x: number; z: number }>; comers: readonly Comer[]; free: (x: number, z: number) => boolean; runs: readonly { x: number; z: number }[] };
const fars = new Map<string, number>();
/**
 * Moves a band on by `dt` seconds to `t` by the Room's clock: as its keeper, who `says` how they are to the others, or as
 * its keeper told it. Whether this app may move them itself.
 */
export function minds(k: Keep, ones: readonly { g: Grazer; s: Shy }[], on: Ground, t: number, dt: number, says: (w: Omit<Word, 'band'>) => void): boolean {
  let x = 0, z = 0;
  for (const { g, s } of ones) { x += (g.x + s.x) / ones.length; z += (g.z + s.z) / ones.length; }
  fars.clear(); fars.set(on.me, Math.hypot(on.at.x - x, on.at.z - z));
  for (const [key, o] of on.friends) fars.set(key, Math.hypot(o.x - x, o.z - z));
  // Told of places nowhere near: by an app that knows other herds.
  if (k.key !== on.me && k.ones.some((o, i) => Math.hypot(o.x - ones[i]!.g.x, o.z - ones[i]!.g.z) > 130)) { k.key = ''; k.ones = []; }
  const kept = k.key === on.me || (k.key !== '' && t - k.t < SILENT), needs = !kept && ones.some(({ g, s }) => { const q = minded(s, g.x + s.x, g.z + s.z, on.comers); return astir(s) || q.far < q.wary; });
  k.calls = needs ? k.calls || t : 0;
  const own = mine(k, on.me, fars, t) || (needs && t - k.calls > WAITS), told = !own && k.key !== '' && t - k.t < LATE, guesses = own || (k.key !== '' && !told);
  ones.forEach(({ g, s }, i) => {
    if (told) follows(g, s, k.ones[i]!, (t - k.t) / 1000, on.comers, dt); else shies(g, s, guesses ? on.comers : [], on.free, dt, guesses ? on.runs : NOBODY);
    // Who waits for its keeper's word wonders along, and knows then why it comes.
    if (!told && !guesses) wonders(s, minded(s, g.x + s.x, g.z + s.z, on.comers).who, dt);
  });
  if (!own) return !k.key;
  const wakes = ones.some(({ s }) => astir(s));
  if (wakes && k.key !== on.me) { k.key = on.me; k.at = Math.max(t, k.at + 1); k.t = 0; }
  if (k.key === on.me && (!wakes || t - k.t >= TELLS)) { k.t = t; says({ at: k.at, t, ones: wakes ? ones.map(({ g, s }) => tell(g, s)) : [] }); }
  if (!wakes) k.key = '';
  return true;
}
