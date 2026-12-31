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

/** How far one has been driven from where its herd would have it, and how fast it goes there. Its look and its legs are eased here too. */
export type Shy = { x: number; z: number; vx: number; vz: number; yaw: number; way: number; speed: number };
export const calm = (g: Grazer): Shy => ({ x: 0, z: 0, vx: 0, vz: 0, yaw: g.yaw, way: 0, speed: 0 });
/** Someone it may be shy of, and how fast they go. */
export type Comer = { x: number; z: number; speed: number };

/** Moves one on by `dt` seconds: away from who comes close, sooner from who runs, and back in its own time. `free` says where it can stand. */
export function shies(g: Grazer, s: Shy, comers: readonly Comer[], free: (x: number, z: number) => boolean, dt: number): void {
  let wx = 0, wz = 0, near = false;
  const x = g.x + s.x, z = g.z + s.z;
  for (const c of comers) {
    const dx = x - c.x, dz = z - c.z, d = Math.hypot(dx, dz), wary = c.speed > 4.5 ? 16 : c.speed > 0.4 ? 8.5 : 5;
    if (d > wary + 9) continue;
    near = true;
    if (d < wary && d > 1e-3) { const hurry = 2.2 + 6.5 * (1 - d / wary); wx += (dx / d) * hurry; wz += (dz / d) * hurry; }
  }
  const off = Math.hypot(s.x, s.z), hurry = Math.hypot(wx, wz);
  if (hurry > 8.5) { wx *= 8.5 / hurry; wz *= 8.5 / hurry; }
  if (!near && off > 0.05) { const back = Math.min(1.5, off * 0.5); wx = (-s.x / off) * back; wz = (-s.z / off) * back; }
  // Never so far that it could not find its herd again.
  if (off > 60 && wx * s.x + wz * s.z > 0) { wx = 0; wz = 0; }
  const ease = 1 - Math.exp(-3.2 * dt);
  s.vx += (wx - s.vx) * ease; s.vz += (wz - s.vz) * ease;
  const nx = s.x + s.vx * dt, nz = s.z + s.vz * dt;
  if (free(g.x + nx, g.z + nz)) { s.x = nx; s.z = nz; }
  // Around what is in its way, on the side it leans to already.
  else if (free(x + s.vz * dt, z - s.vx * dt)) { s.x += s.vz * dt; s.z -= s.vx * dt; } else if (free(x - s.vz * dt, z + s.vx * dt)) { s.x -= s.vz * dt; s.z += s.vx * dt; } else { s.vx *= 0.5; s.vz *= 0.5; }
  const vx = -Math.sin(g.yaw) * g.speed + s.vx, vz = -Math.cos(g.yaw) * g.speed + s.vz, speed = Math.hypot(vx, vz), own = Math.hypot(s.vx, s.vz);
  s.speed += (speed - s.speed) * (1 - Math.exp(-6 * dt));
  s.way += s.speed * dt;
  const want = own > 0.35 ? Math.atan2(-vx, -vz) : own > 0.08 ? s.yaw : g.yaw;
  s.yaw += spin(want - s.yaw) * (1 - Math.exp(-(own > 0.35 ? 6 : 2.5) * dt));
}
