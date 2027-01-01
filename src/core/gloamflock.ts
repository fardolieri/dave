// The small birds of GLOAM: flocks that hop and peck in the meadows, burst up when somebody comes near, and come down
// again where it is quiet. Where a flock feeds follows from the Room's clock, so friends find the same birds in the same
// meadow; what startles it and how it flies is each app's own, and comes to nearly the same, as all know where all are.
import { CAMP, HALL, groundAt, hallOff, hash, mix, pathAt, smooth, steepAt, type Land } from './gloam';
import type { Comer } from './gloamherd';

const { PI, atan2, cos, exp, floor, hypot, max, min, sin } = Math;
/** The ways a flock may bend off, as shares of the bend it would like: the first that is clear of hall and trunks is taken. */
const BENDS = [1, -1, 1.5, -1.5, 0.5, -0.5, 2.1, -2.1, 0];
const spin = (a: number) => a - Math.round(a / (2 * PI)) * 2 * PI;
const clamp = (v: number, a: number, b: number) => min(b, max(a, v));

/** A bird now. `wing`: 1 with the wings up, -1 with them down; `shut`: how far they are folded in flight. `sits`: on its legs, wings laid by. `nod`: the bill down, and which way it looks. */
export type Finch = { x: number; y: number; z: number; yaw: number; pitch: number; roll: number; sits: boolean; wing: number; shut: number; nod: number; looks: number; size: number };
/** Told once: a flock that bursts up, or one bird's call. */
export type Called = { what: 'flush' | 'chirp'; x: number; z: number; many: number; kind: number };

type P = { x: number; y: number; z: number };
type Flight = { from: P; to: P; side: number; sweep: number; high: number; since: number; long: number };
type Bird = {
  own: number; at: Finch; flight: Flight | null; gone: boolean;
  /** On the ground: until when it does what, and what. */
  does: 'looks' | 'pecks' | 'hops'; till: number; since: number; from: P; to: P; hops: number; looking: number;
  beat: number; yawed: number;
};
type Flock = { home: P[]; at: P; birds: Bird[]; visit: number; away: boolean; /** For which visit it was put where the clock has it, out of sight. */ put: number };

/** A flock feeds this long at a place, in seconds. */
const STAY = 95, FLOCKS = 6, SEEN = 95;
/** Where the flocks live: the first by the camp, where whoever comes to the island sees it soon, the others along the ways, and one out in the meadows. */
const HOMES: readonly (readonly [number, number])[] = [[CAMP.x - 22, CAMP.z + 7], [-70, 6], [-8, 24], [-157, -12], [-6, 76], [60, 40]];

export function createFlocks(land: Land, free: (x: number, z: number) => boolean) {
  const grass = (x: number, z: number) => { const y = groundAt(land, x, z); return y > 1.9 && y < 24 && steepAt(land, x, z) < 0.4 && hallOff(x, z) > 11 && hypot(x - CAMP.x, z - CAMP.z) > 10 && free(x, z); };
  const spot = (x: number, z: number): P => ({ x, y: groundAt(land, x, z), z });
  const flocks: Flock[] = [];
  HOMES.slice(0, FLOCKS).forEach(([hx, hz], f) => {
    const home: P[] = [];
    // First a few on the trodden ways, where the grass does not hide them, then any in the meadow.
    for (const way of [true, false]) for (let i = 0; i < (way ? 400 : 90) && home.length < (way ? 5 : 9); i++) {
      const a = i * 2.4, r = (way ? 1.9 : 4.6) * Math.sqrt(i) + (way ? 0 : 4), x = hx + cos(a) * r, z = hz + sin(a) * r;
      if (grass(x, z) && home.every((h) => hypot(h.x - x, h.z - z) > 13) && (!way || pathAt(x, z) < 0.8)) home.push(spot(x, z));
    }
    if (home.length < 2) return;
    const birds = Array.from({ length: 6 + floor(4 * hash(f, 1, 131)) }, (_, i): Bird => {
      const own = hash(f * 20 + i, 2, 131);
      return { own, at: { x: 0, y: 0, z: 0, yaw: own * 6.3, pitch: 0, roll: 0, sits: true, wing: 0, shut: 0, nod: 0, looks: 0, size: 1.12 + 0.26 * hash(f * 20 + i, 3, 131) }, flight: null, gone: false, does: 'looks', till: 0, since: 0, from: spot(0, 0), to: spot(0, 0), hops: 0, looking: 0, beat: own, yawed: 0 };
    });
    flocks.push({ home, at: home[0]!, birds, visit: NaN, away: false, put: NaN });
  });

  /** A bird's own place around its flock's, on the way if they are by one. */
  const beside = (p: P, i: number, row: number): P => {
    const way = pathAt(p.x, p.z) < 1;
    for (let k = 0; k < 9; k++) { const a = i * 2.4 + 6.3 * hash(row, i + k * 30, 132), r = 0.7 + 0.95 * Math.sqrt(i) * (0.7 + 0.6 * hash(row, i + k * 30, 133)), x = p.x + cos(a) * r, z = p.z + sin(a) * r; if (free(x, z) && (!way || k > 5 || pathAt(x, z) < 1.3)) return spot(x, z); }
    return spot(p.x + 0.3 * i, p.z);
  };
  /** The flock's place for a visit, or the next where nobody is. All apps know where all are, so friends whose flocks fled apart soon see one again. */
  const planned = (f: Flock, n: number, visit: number, near: (p: P) => number): P => {
    const first = floor(hash(visit, n, 136) * f.home.length);
    for (let i = 0; i < f.home.length; i++) { const h = f.home[(first + i) % f.home.length]!; if (near(h) > 16) return h; }
    return f.home[first]!;
  };
  /** Up in the trees around there, far enough from everyone that none is seen to come out of the air. */
  const trees = (p: P, n: number, visit: number, near: (p: P) => number): P => {
    let best = p, off = -1;
    for (let k = 0; k < 6 && off < 60; k++) { const a = hash(visit, n, 137) * 6.3 + k, x = p.x + cos(a) * 80, z = p.z + sin(a) * 80, q = { x, y: max(0, groundAt(land, x, z)) + 14, z }, d = near(q); if (d > off) { off = d; best = q; } }
    return best;
  };
  const sit = (b: Bird, p: P) => { b.flight = null; b.at.sits = true; b.at.x = p.x; b.at.y = p.y; b.at.z = p.z; b.from = b.to = p; b.till = 0; };
  /** Where a flight is over the ground at `u` of its way, `aside` of the straight line. */
  const over = (l: Flight, u: number, aside: number) => { const dx = l.to.x - l.from.x, dz = l.to.z - l.from.z, far = hypot(dx, dz) || 1; over.x = l.from.x + dx * u - (dz / far) * aside; over.z = l.from.z + dz * u + (dx / far) * aside; };
  over.x = over.z = 0;
  const bent = (l: Flight, u: number) => (l.side * (1.5 + 0.06 * hypot(l.to.x - l.from.x, l.to.z - l.from.z)) + l.sweep) * sin(PI * u), arched = (u: number) => sin(PI * min(1, u ** 0.8));
  /** How much is in a flight's way, told up to `most`: the hall above all, and low down the trunks and rocks. */
  const bars = (l: Flight, most: number): number => {
    let n = 0; const steps = floor(hypot(l.to.x - l.from.x, l.to.z - l.from.z) + 0.7 * Math.abs(l.sweep)) + 2;
    for (let i = 1; i < steps && n < most; i++) {
      const u = i / steps, y = mix(l.from.y, l.to.y, u) + l.high * arched(u); over(l, u, bent(l, u));
      if (hallOff(over.x, over.z) < 8.2 && y < HALL.ground + 11) n += 20; else if (y - min(l.from.y, l.to.y) < 6.5 && !free(over.x, over.z)) n++;
    }
    return n;
  };
  const fly = (b: Bird, to: P, since: number, hurry: number, sweep = 0) => {
    const far = hypot(to.x - b.at.x, to.z - b.at.z);
    b.flight = { from: { x: b.at.x, y: b.at.y, z: b.at.z }, to, side: (b.own - 0.5) * 2, sweep: sweep * (0.8 + 0.4 * b.own), high: min(9, 2.5 + far * 0.13) * (0.75 + 0.5 * b.own), since, long: 0.9 + (far + 0.7 * Math.abs(sweep)) / (hurry * (0.92 + 0.16 * b.own)) };
  };

  /** All of them off to where `to` says, in one bend round what stands in the way; a bird that would still meet a trunk keeps to another side of the flock. */
  const leaves = (f: Flock, to: (i: number) => P, since: (b: Bird) => number, hurry: number, sweep = 0) => {
    const goes = f.birds.map((_, i) => to(i)), all = (by: number, most: number) => f.birds.reduce((n, b, i) => { fly(b, goes[i]!, since(b), hurry, by); return n < most ? n + bars(b.flight!, most - n) : n; }, 0), wide = sweep || 9;
    let best = sweep, least = all(sweep, 1e9);
    for (const k of BENDS) { if (!least) break; const n = all(k * wide, least); if (n < least) { least = n; best = k * wide; } }
    for (const b of f.birds) b.gone = false;
    all(best, 0);
    if (least) for (const b of f.birds) { const l = b.flight!; let n = bars(l, 1e9), side = l.side; for (let k = -2; k <= 2 && n; k++) { l.side = k * 0.8; const m = bars(l, n); if (m < n) { n = m; side = l.side; } } l.side = side; }
  };

  /** One on its legs: short hops, quick looks, a few pecks, never still for long and never softly. */
  const feeds = (b: Bird, f: Flock, time: number, dt: number) => {
    const o = b.at;
    if (time >= b.till) {
      const r = hash(floor(time * 7), floor(b.own * 1e4), 134), q = hash(floor(time * 7), floor(b.own * 1e4), 135);
      b.since = time; b.from = { x: o.x, y: o.y, z: o.z };
      const off = hypot(o.x - f.at.x, o.z - f.at.z);
      if (r < 0.34 || off > 4.5) {
        // Back toward the others when it got away from them.
        const a = off > 3.2 ? atan2(-(f.at.x - o.x), -(f.at.z - o.z)) + (q - 0.5) : o.yaw + (q - 0.5) * 2.6, n = 1 + floor(q * 4), x = o.x - sin(a) * 0.15 * n, z = o.z - cos(a) * 0.15 * n;
        if (free(x, z)) { b.does = 'hops'; b.hops = n; b.to = spot(x, z); b.till = time + n * 0.17; b.yawed = a; } else { b.does = 'looks'; b.till = time + 0.4; }
      } else if (r < 0.76) { b.does = 'pecks'; b.hops = 1 + floor(q * 4); b.till = time + b.hops * 0.3; b.looking = 0; }
      else { b.does = 'looks'; b.looking = (q - 0.5) * 2.4; b.till = time + 0.25 + 1.1 * q; }
    }
    const t = time - b.since, quick = 1 - exp(-26 * dt);
    if (b.does === 'hops') {
      const u = clamp(t / (b.hops * 0.17), 0, 1), n = u * b.hops, k = floor(min(n, b.hops - 1e-4)), v = (k + smooth(0.1, 0.9, n - k)) / b.hops;
      o.x = mix(b.from.x, b.to.x, v); o.z = mix(b.from.z, b.to.z, v); o.y = groundAt(land, o.x, o.z) + 0.05 * sin(PI * clamp(n - k, 0, 1));
      o.yaw += spin(b.yawed - o.yaw) * quick; b.looking = 0;
    } else { o.x = b.from.x; o.z = b.from.z; o.y = groundAt(land, o.x, o.z); }
    const peck = b.does === 'pecks' ? max(0, sin(clamp((t / 0.3) % 1, 0, 1) * PI * 1.35 - 0.3)) : 0;
    o.nod += (peck * 1.25 - o.nod) * (1 - exp(-40 * dt)); o.pitch += (-0.5 * o.nod - o.pitch) * quick; o.looks += (b.looking - o.looks) * quick; o.roll -= o.roll * quick; o.wing = 0; o.shut = 1;
  };
  const flies = (b: Bird, time: number, dt: number) => {
    const o = b.at, l = b.flight!;
    // It hopped on until its turn came.
    if (o.sits) l.from = { x: o.x, y: o.y, z: o.z };
    const q = (time - l.since) / l.long;
    if (q >= 1) return true;
    const u = mix(q, smooth(0, 1, q), 0.6), arch = arched(u);
    over(l, u, bent(l, u) + 0.5 * sin(time * 2.3 + b.own * 40) * arch);
    const x = over.x, z = over.z;
    // In the middle of its way it beats its wings for a while and shoots on with them shut, sinking a little, and again.
    const round = (time * 1.25 + b.own * 7) % 1, glides = smooth(0.58, 0.66, round) * (1 - smooth(0.9, 0.99, round)) * smooth(0.2, 0.35, u) * (1 - smooth(0.7, 0.85, u));
    let y = mix(l.from.y, l.to.y, u) + l.high * arch + 0.16 * sin(round * 2 * PI) * arch;
    y = max(y, groundAt(land, x, z) + min(1.4, 6 * u, 8 * (1 - u)) * 0.9);
    const vx = (x - o.x) / max(dt, 1e-3), vz = (z - o.z) / max(dt, 1e-3), vy = (y - o.y) / max(dt, 1e-3), v = hypot(vx, vz);
    if (dt > 0) {
      const yaw = v > 0.5 ? atan2(-vx, -vz) : o.yaw, turns = spin(yaw - o.yaw), ease = 1 - exp(-14 * dt);
      o.yaw += turns * ease; o.roll += (clamp(turns * 5, -0.9, 0.9) - o.roll) * (1 - exp(-7 * dt));
      // At the end it stands on its tail and brakes.
      const lands = smooth(0.86, 0.97, u); o.pitch += (mix(clamp(atan2(vy, max(v, 3)), -0.7, 0.9), 0.75, lands) - o.pitch) * ease;
    }
    o.x = x; o.y = y; o.z = z; o.sits = false; o.nod = 0; o.looks = 0;
    b.beat += dt * mix(9.5, 12, max(1 - smooth(0, 0.25, u), smooth(0.8, 0.95, u)));
    o.shut += (glides - o.shut) * (1 - exp(-22 * dt)); o.wing = cos(b.beat * 2 * PI) * (1 - o.shut);
    return false;
  };

  const seen: Finch[] = [], told: Called[] = [];
  let was = NaN;
  return {
    /** All that can be seen from `eye`, and what is to be heard. `now`: the Room's clock in ms, `time`: any clock in seconds, `out`: by day and in dry air; else they are in the trees. */
    go(now: number, time: number, eye: { x: number; z: number }, comers: readonly Comer[], out: boolean): { birds: readonly Finch[]; told: readonly Called[] } {
      const dt = Number.isNaN(was) ? 0 : clamp(time - was, 0, 0.1);
      was = time;
      seen.length = told.length = 0;
      flocks.forEach((f, n) => {
        const visit = floor(now / 1000 / STAY + hash(n, 4, 131)), near = (p: P) => comers.reduce((d, c) => min(d, hypot(c.x - p.x, c.z - p.z)), 1e9), plan = planned(f, n, visit, near);
        // Nobody near, or the first look at it: it is simply where the clock has it, put there once.
        if (Number.isNaN(f.visit) || (hypot(f.at.x - eye.x, f.at.z - eye.z) > SEEN && hypot(plan.x - eye.x, plan.z - eye.z) > SEEN)) {
          const put = 2 * visit + (out ? 1 : 0);
          if (f.put === put) return;
          f.put = put; f.visit = visit; f.away = !out; f.at = out ? plan : trees(plan, n, visit, near);
          f.birds.forEach((b, i) => { sit(b, out ? beside(plan, i, visit) : f.at); b.gone = !out; });
          return;
        }
        f.put = NaN;
        const far = hypot(f.at.x - eye.x, f.at.z - eye.z), all = (to: P, since: (b: Bird) => number, hurry: number, sweep = 0) => { f.at = to; leaves(f, (i) => beside(to, i, visit + n * 50), (b) => time + since(b), hurry, sweep); };
        const busy = f.birds.some((b) => b.flight);
        if (out === f.away && !busy) {
          // To the trees at dusk or when it begins to rain, and back from there.
          f.away = !out;
          if (out) { f.visit = visit; all(plan, (b) => 1.5 * b.own, 9); } else { const to = trees(f.at, n, visit, near); f.at = to; leaves(f, () => to, (b) => time + 1.5 * b.own, 9); }
        } else if (!f.away && !busy) {
          const scare = comers.find((c) => f.birds.some((b) => hypot(c.x - b.at.x, c.z - b.at.z) < (c.sneaks ? 1.7 : c.speed > 4.5 ? 8.5 : c.speed > 0.4 ? 5 : 2.6)));
          if (scare) {
            // Away from whoever it is, to the nearest quiet place.
            let to = f.home[0]!, best = -1e9;
            for (const h of f.home) { const d = hypot(h.x - f.at.x, h.z - f.at.z), off = near(h), v = (off > 24 ? 40 : off) + 0.4 * (off - d) - (d < 12 ? 60 : 0); if (v > best) { best = v; to = h; } }
            told.push({ what: 'flush', x: f.at.x, z: f.at.z, many: f.birds.length, kind: 0 });
            f.visit = visit;
            // All of them in one wide bend, so that one sees the flock turn in the sky.
            all(to, (b) => 0.05 + 0.05 * hypot(b.at.x - scare.x, b.at.z - scare.z) + 0.3 * b.own ** 2, 10.5, (hash(visit, n, 140) < 0.5 ? -1 : 1) * min(15, 0.42 * hypot(to.x - f.at.x, to.z - f.at.z)));
          } else if (f.visit !== visit) {
            f.visit = visit;
            if (plan !== f.at) all(plan, (b) => 1.8 * b.own, 9);
          } else if (far < 28 && hash(floor(time * 4), n, 138) < 0.3 && floor(time * 4) !== floor((time - dt) * 4)) { const b = f.birds[floor(hash(floor(time * 4), n, 139) * f.birds.length)]!; told.push({ what: 'chirp', x: b.at.x, z: b.at.z, many: 1, kind: b.own }); }
        }
        for (const b of f.birds) {
          if (b.flight && time >= b.flight.since) { if (flies(b, time, dt)) { if (f.away) { b.flight = null; b.gone = true; } else sit(b, b.flight!.to); } }
          if (b.gone) continue;
          if (b.at.sits) feeds(b, f, time, dt);
          if (hypot(b.at.x - eye.x, b.at.z - eye.z) < SEEN) seen.push(b.at);
        }
      });
      return { birds: seen, told };
    },
    /** For pictures and tests. */
    places: () => flocks.map((f) => ({ x: f.at.x, z: f.at.z, many: f.birds.length })),
  };
}
