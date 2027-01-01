// The harts of GLOAM: small herds that graze their way around the island. Where each one is follows from the Room's clock
// alone, so every friend sees the same herd in the same place and nobody has to tell another. Only their shyness is each
// app's own: what comes close they step aside from, and it comes to nearly the same for everyone, as all know where all are.
import { hash, noise, smooth } from './gloam';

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
 * One's fright: how far it has run from where its herd would have it, and how fast it goes there; which way it looks and
 * what its legs do, eased here too. `alarm`: 0 at peace to 1 with its head up, `flees`: seconds it still runs, `waits`:
 * seconds until it starts (below 0: it does not), `since`: seconds since it ran, `looks`: where whoever it minds is, from the way it stands.
 */
export type Shy = { x: number; z: number; vx: number; vz: number; yaw: number; way: number; speed: number; alarm: number; flees: number; waits: number; since: number; looks: number; own: number; hare: boolean };
/** `own`: from 0 to 1, the same in every app, so that no two start alike. */
export const calm = (g: Grazer, own = 0.5, hare = false): Shy => ({ x: 0, z: 0, vx: 0, vz: 0, yaw: g.yaw, way: 0, speed: 0, alarm: 0, flees: 0, waits: -1, since: 99, looks: 0, own, hare });
/** Someone it may be shy of, and how fast they go. */
export type Comer = { x: number; z: number; speed: number };

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
/** Ways round what stands before one that runs, nearest first. */
const ROUND = [0, 0.45, -0.45, 0.9, -0.9, 1.5, -1.5];
const NOBODY: readonly { x: number; z: number }[] = [];

/**
 * Moves one on by `dt` seconds. Whoever comes near it looks at with its head up; closer, and sooner if they run, it is
 * off for a few seconds, slows down and looks back, and it walks back to its herd when they are gone. `free` says where it can stand, `others`
 * where those of its herd are who run just now: one that starts takes the rest along.
 */
export function shies(g: Grazer, s: Shy, comers: readonly Comer[], free: (x: number, z: number) => boolean, dt: number, others = NOBODY): void {
  const x = g.x + s.x, z = g.z + s.z, off = Math.hypot(s.x, s.z);
  let who: Comer | null = null, far = 1e9, wary = 0;
  for (const c of comers) {
    // A hare sits tight, and trusts in not being seen.
    const d = Math.hypot(x - c.x, z - c.z), w = (c.speed > 4.5 ? 16 : c.speed > 0.4 ? 8.5 : 5) * (s.hare ? 0.42 : 1);
    if (d - w < far - wary) { who = c; far = d; wary = w; }
  }
  const minds = who !== null && far < wary + (s.hare ? 5 : 11);
  if (s.flees <= 0 && s.waits < 0) {
    if (who && far < wary) s.waits = s.since < 2 ? 0 : 0.25 * s.own;
    else if (s.since > 3 && others.some((o) => Math.hypot(o.x - x, o.z - z) < 11)) s.waits = 0.1 + 0.4 * s.own;
  }
  if (s.waits >= 0 && (s.waits -= dt) < 0) { s.waits = -1; s.flees = (s.hare ? 1.3 : 2) + 1.5 * s.own; }
  s.since = s.flees > 0 ? 0 : s.since + dt;
  // Who only stands there is nothing to fear after a while.
  const alarmed = s.flees > 0 || s.waits >= 0 || s.since < 3 || (minds && (who!.speed > 0.4 || s.since < 9));
  s.alarm = clamp(s.alarm + (alarmed ? 4 : -0.5) * dt, 0, 1);
  s.looks = who && far < 60 ? spin(Math.atan2(x - who.x, z - who.z) - s.yaw) : 0;

  let wx = 0, wz = 0, most = 4.5, turn = 2.2, to = s.yaw;
  if (s.flees > 0) {
    s.flees -= dt;
    // Away from them, each a little to its own side, and a hare this way and that; not so far that it could not find its herd again.
    let a = who && far < 60 ? Math.atan2(who.x - x, who.z - z) + (s.own - 0.5) * 0.8 : s.yaw;
    if (s.hare) a += (Math.floor(s.way / 2.8) % 2 ? 0.75 : -0.75);
    if (off > 45) a += spin(Math.atan2(s.x, s.z) - a) * smooth(45, 65, off);
    const sides = s.own < 0.5 ? -1 : 1;
    for (const k of ROUND) if (free(x - Math.sin(a + k * sides) * 2.6, z - Math.cos(a + k * sides) * 2.6)) { to = a + k * sides; break; }
    // It gets going as it comes round, and runs where it looks.
    const pace = (s.hare ? 7.6 : 8.6 - 1.1 * s.own) * clamp(1.25 * Math.cos(to - s.yaw), 0.12, 1);
    wx = -Math.sin(s.yaw) * pace; wz = -Math.cos(s.yaw) * pace; most = 13; turn = 6;
  } else if (!minds && s.since > 4 && off > 0.05) {
    // Back to its herd, turning that way first; the last steps any way.
    const back = Math.min(off > 12 ? 2.8 : 1.5, off * 0.5), home = Math.atan2(s.x, s.z);
    if (off > 2) { to = home; const pace = back * clamp(1.4 * Math.cos(home - s.yaw) - 0.3, 0.05, 1); wx = -Math.sin(s.yaw) * pace; wz = -Math.cos(s.yaw) * pace; } else { wx = (-s.x / off) * back; wz = (-s.z / off) * back; }
  }
  const ax = wx - s.vx, az = wz - s.vz, a = Math.hypot(ax, az), by = a > 1e-6 ? Math.min(1, (most * dt) / a, 1 - Math.exp(-7 * dt)) : 0;
  s.vx += ax * by; s.vz += az * by;
  if (free(x + s.vx * dt, z + s.vz * dt)) { s.x += s.vx * dt; s.z += s.vz * dt; }
  // Around what is in its way, on the side it leans to already.
  else if (free(x + s.vz * dt, z - s.vx * dt)) { s.x += s.vz * dt; s.z -= s.vx * dt; } else if (free(x - s.vz * dt, z + s.vx * dt)) { s.x -= s.vz * dt; s.z += s.vx * dt; } else { s.vx *= 0.5; s.vz *= 0.5; }
  // Its herd went on and took it where it cannot stand: nearer to them.
  if (off > 0.5 && !free(x, z)) { const by = Math.min(1, (2.5 * dt) / off); s.x -= s.x * by; s.z -= s.z * by; }
  const vx = -Math.sin(g.yaw) * g.speed + s.vx, vz = -Math.cos(g.yaw) * g.speed + s.vz, speed = Math.hypot(vx, vz);
  s.speed += (speed - s.speed) * (1 - Math.exp(-6 * dt));
  s.way += s.speed * dt;
  if (s.flees <= 0) {
    if (wx || wz ? off <= 2 : Math.hypot(s.vx, s.vz) > 0.35) to = speed > 0.3 ? Math.atan2(-vx, -vz) : s.yaw;
    else if (wx || wz) { /* It comes round to its herd. */ }
    // It stands, and turns half round to whoever that was.
    else if (s.alarm > 0.5 && g.speed < 0.1) to = Math.abs(s.looks) > 1 && s.since > 0.8 ? s.yaw + s.looks - 0.7 * Math.sign(s.looks) : s.yaw;
    else to = g.yaw;
  }
  s.yaw += clamp(spin(to - s.yaw) * (1 - Math.exp(-(s.flees > 0 ? 9 : 3) * dt)), -turn * dt, turn * dt);
}
