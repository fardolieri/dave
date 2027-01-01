// What lives on GLOAM's tarn: two pairs of water birds, one of them with its young in a row behind it, and fish that leap.
// Where the birds are headed and when a fish leaps follows from the Room's clock, so friends find the same birds on the
// same side; how each swims, dabbles and takes fright there is each app's own, and comes to nearly the same.
import { TARN, hash, mix, smooth } from './gloam';
import type { Comer } from './gloamherd';

const { PI, atan2, cos, exp, floor, hypot, max, min, sin } = Math;
const spin = (a: number) => a - Math.round(a / (2 * PI)) * 2 * PI;
const clamp = (v: number, a: number, b: number) => min(b, max(a, v));
const ease = (from: number, to: number, by: number) => to + (from - to) * exp(-by);

/**
 * A bird of the tarn now, its middle over the water's level by `y`. `neck`: how its head and neck are turned from how it
 * carries them: down, to the side, over. `tail`: wagged to a side. `wing`: null while they are laid by, else 1 up to -1
 * down. `strokes`: how far its feet have paddled, in turns; `young`: a chick.
 */
export type Swimmer = { x: number; y: number; z: number; yaw: number; pitch: number; roll: number; neck: { pitch: number; yaw: number; roll: number }; tail: number; wing: number | null; strokes: number; young: boolean; size: number };
/** A fish in the air: where, which way, how steep, how far its tail is bent. */
export type Leaper = { x: number; y: number; z: number; yaw: number; pitch: number; roll: number; bend: number; size: number };
/** A ring on the water. */
export type Stir = { x: number; z: number; strong: number; /** Drops fly as well. */ drops: boolean };
export type Heard = { what: 'quack' | 'flap' | 'plop'; x: number; z: number; kind: number };

/** As far from the tarn's middle the birds swim, so they keep off its boulders and reeds: metres. */
const WATER = 14.5;
type Does = 'swims' | 'looks' | 'dabbles' | 'preens' | 'rises' | 'hurries';
type Bird = {
  own: number; at: Swimmer; v: number; /** Whom it follows, and how far behind. */ after: number; apart: number;
  does: Does; since: number; till: number; way: number; beat: number; ringed: number; sunk: boolean;
};
type Family = { birds: Bird[]; /** Where it wants to be (`haven`), since which `TICK`. */ to: Spot; tick: number; /** Until when it is on its guard. */ wary: number };

/** Where a family is headed at a time of the Room's clock: around the tarn at a stroll, near its shore and out again, lingering here and there. */
function course(n: number, s: number): { x: number; z: number } {
  const own = hash(n, 1, 171) * 50, t = s * 0.017 * (n % 2 ? -1 : 1) + own, a = t + 0.55 * sin(t * 2.3 + own) + 0.3 * sin(t * 5.1), r = WATER * (0.68 + 0.24 * sin(t * 1.7 + own * 2));
  return { x: TARN.x + cos(a) * r, z: TARN.z + sin(a) * r };
}

/** They look anew where to be every so many seconds of the Room's clock, and keep so far from everybody, metres. Farther out than `OPEN` somebody leaves no room between them and the shore. */
const TICK = 3, SAFE = 8.5, OPEN = 8.5;
type Spot = { x: number; z: number };
const nearest = (p: Spot, from: readonly Spot[]) => from.reduce((d, c) => min(d, hypot(p.x - c.x, p.z - c.z)), 99);
/**
 * Where family `n` wants to be at a time of the Room's clock: on its way round the tarn, or if somebody is too near to
 * that, at the next spot by the shore that is far enough from all of `from`. It never asks where its birds are just now:
 * that is a little different in every app, and friends would see them flee to different sides.
 */
function haven(n: number, s: number, from: readonly Spot[]): Spot {
  const home = course(n, s);
  if (nearest(home, from) > SAFE) return home;
  let best = home, most = -1e9;
  for (let k = 0; k < 12; k++) {
    const to = { x: TARN.x + cos(k * PI / 6) * WATER * 0.85, z: TARN.z + sin(k * PI / 6) * WATER * 0.85 }, good = 10 * min(SAFE, nearest(to, from)) - hypot(to.x - home.x, to.z - home.z);
    if (good > most) { most = good; best = to; }
  }
  return best;
}
/**
 * The next stretch of the way from `b` to `to`: straight, or if that leads past someone, across the middle where they are
 * nearer the shore, and along the shore where they are in the middle or the birds are behind them already. Which side is
 * as good as never a matter of a metre more or less in where the birds are, or the same family would go round them one way
 * here and the other way at a friend's.
 */
function around(b: Spot, to: Spot, from: readonly Spot[]): Spot {
  const dx = to.x - b.x, dz = to.z - b.z, all = dx * dx + dz * dz;
  for (const c of from) {
    const u = clamp(((c.x - b.x) * dx + (c.z - b.z) * dz) / max(all, 1e-6), 0, 1), out = hypot(c.x - TARN.x, c.z - TARN.z);
    if (u < 0.02 || hypot(b.x + dx * u - c.x, b.z + dz * u - c.z) > 5) continue;
    if (out > 3 && (out > OPEN || hypot(b.x - TARN.x, b.z - TARN.z) < out + 2)) return { x: c.x + ((TARN.x - c.x) / out) * 7, z: c.z + ((TARN.z - c.z) / out) * 7 };
    const a = atan2(b.z - TARN.z, b.x - TARN.x), on = a + (spin(atan2(to.z - TARN.z, to.x - TARN.x) - a) < 0 ? -0.5 : 0.5);
    return { x: TARN.x + cos(on) * WATER * 0.95, z: TARN.z + sin(on) * WATER * 0.95 };
  }
  return to;
}

/** A fish leaps in some of these spans, seconds, and only rises in most others. */
const SPAN = 6.5, LEAP = 0.78;

export function createMere() {
  const families: Family[] = [[2, 5], [2, 0]].map(([old, young], n) => ({
    to: TARN, tick: NaN, wary: 0,
    birds: Array.from({ length: old! + young! }, (_, i): Bird => {
      const own = hash(n * 20 + i, 2, 171), chick = i >= old!;
      return {
        own, v: 0, after: i === 0 ? -1 : chick ? (i === old! ? 0 : i - 1) : 0, apart: chick ? (i === old! ? 0.62 : 0.3) : 1.3, does: 'swims', since: 0, till: 0, way: 0, beat: own, ringed: 0, sunk: false,
        at: { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, neck: { pitch: 0, yaw: 0, roll: 0 }, tail: 0, wing: null, strokes: own, young: chick, size: chick ? 0.9 + 0.2 * own : n === 0 && i === 0 ? 1 : 0.96 + 0.1 * own },
      };
    }),
  }));
  const stirs: Stir[] = [], told: Heard[] = [], birds: Swimmer[] = [], fish: Leaper = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, bend: 0, size: 1 };
  let was = NaN, span = NaN, up = false;

  /** What it does next, now that it is done with the last: by its own dice, mostly swimming. */
  const turns = (b: Bird, time: number, night: boolean): void => {
    const r = hash(floor(time * 9), floor(b.own * 1e4), 172), q = hash(floor(time * 9), floor(b.own * 1e4), 173);
    b.since = time;
    if (night) { b.does = 'preens'; b.till = time + 20; b.way = b.own < 0.5 ? -1 : 1; return; }
    if (b.does !== 'swims') { b.does = 'swims'; b.till = time + (b.at.young ? 3 + 9 * q : 5 + 14 * q); return; }
    b.way = q < 0.5 ? -1 : 1;
    if (r < (b.at.young ? 0.5 : 0.42)) { b.does = 'dabbles'; b.till = time + (b.at.young ? 0.9 + 0.8 * q : 2 + 2.2 * q); }
    else if (r < 0.66) { b.does = 'preens'; b.till = time + 2.5 + 3 * q; }
    else if (r < 0.76 && !b.at.young) { b.does = 'rises'; b.till = time + 1.7; }
    else { b.does = 'looks'; b.till = time + 1.2 + 2.5 * q; }
  };

  const swims = (f: Family, b: Bird, i: number, to: Spot, comers: readonly Comer[], time: number, dt: number, night: boolean): void => {
    const o = b.at, off = smooth(4, 9, hypot(f.to.x - f.birds[0]!.at.x, f.to.z - f.birds[0]!.at.z)), flees = time < f.wary || off > 0.5, hurry = b.does === 'hurries';
    if (!flees && time >= b.till) turns(b, time, night);
    // Who follows swims into the wake of the one before; the other old one beside the first.
    let tx = to.x, tz = to.z;
    if (b.after >= 0) {
      // A chick never quite in line: it strays to one side and the other, and sees something there.
      const lead = f.birds[b.after]!.at, side = o.young ? 0.13 * sin(time * (0.8 + 0.5 * b.own) + b.own * 9) + 0.08 * sin(time * 2.3 + b.own * 31) : 0.7 * (b.own < 0.5 ? -1 : 1), apart = b.apart * (o.young ? 1.15 + 0.3 * sin(time * 0.7 + b.own * 23) : 1);
      tx = lead.x + sin(lead.yaw) * apart + cos(lead.yaw) * side; tz = lead.z + cos(lead.yaw) * apart - sin(lead.yaw) * side;
    }
    const dx = tx - o.x, dz = tz - o.z, far = hypot(dx, dz), busy = b.does === 'dabbles' || b.does === 'preens' || b.does === 'rises' || (b.does === 'looks' && !o.young);
    // As fast as it has to, to be there; left behind, a chick hurries after.
    // And whoever leads a row waits for its end.
    const last = f.birds.at(-1)!.at, waits = i || !last.young ? 1 : 1 - 0.8 * smooth(3.2, 6, hypot(last.x - o.x, last.z - o.z));
    const most = hurry ? (o.young ? 2.5 : 3.1 * waits) : (flees ? (o.young ? 1.7 + 0.8 * off : 1.15 + 0.85 * off) : o.young ? 1.3 : 0.5) * waits, wants = busy && !flees ? 0.03 : clamp((far - 0.12) * (o.young ? 1.9 : 0.8), 0, most);
    // And now and then it forgets to paddle, and has to make up for it.
    const span2 = 3.2 + 3 * b.own, dream = o.young && !flees && !hurry ? (time + b.own * 40) % span2 : 9, dreams = dream < 0.55, makesUp = !dreams && dream < 1.5;
    b.v = ease(b.v, dreams ? 0.03 : makesUp ? min(most, wants * 1.7 + 0.06) : wants, (hurry ? 3.2 : dreams ? 1.5 : wants < b.v ? 1.1 : 1.8) * dt);
    if (far > 0.15 && (wants > 0.04 || b.v > 0.1)) { const by = spin(atan2(-dx, -dz) - o.yaw); o.yaw += clamp(by, -1, 1) * (1 - exp(-(o.young ? 6 : hurry ? 9 : flees ? 4 : 1.7) * dt)); }
    // Each stroke of a foot drives it on a little and turns it a little; at rest it drifts.
    const pace = hurry ? 5.5 : dreams ? 0.1 : makesUp ? 4.6 : 0.35 + 2.1 * min(1, b.v / (o.young ? 0.5 : 0.7)) * (o.young ? 1.6 : 1);
    o.strokes += pace * dt;
    const kick = sin(o.strokes * 2 * PI), go = b.v * (1 + 0.3 * sin(o.strokes * 4 * PI));
    o.x -= sin(o.yaw) * go * dt; o.z -= cos(o.yaw) * go * dt;
    // They do not swim through one another.
    for (let k = 0; k < i; k++) { const p = f.birds[k]!.at, x = o.x - p.x, z = o.z - p.z, d = hypot(x, z), r = (o.young ? 0.16 : 0.32) + (p.young ? 0.1 : 0.3); if (d < r && d > 1e-4) { o.x += (x / d) * (r - d) * min(1, 6 * dt); o.z += (z / d) * (r - d) * min(1, 6 * dt); } }
    // Nor does anybody swim through them: they slip out of the way.
    for (const c of comers) { const x = o.x - c.x, z = o.z - c.z, d = hypot(x, z); if (d < 1.4 && d > 1e-4) { const by = min(1.4 - d, 2.6 * dt); o.x += (x / d) * by; o.z += (z / d) * by; } }

    const t = time - b.since, left = b.till - time, in2 = smooth(0, 0.45, t) * smooth(0, 0.4, left);
    let pitch = 0, roll = 0.035 * kick * min(1, b.v * 2), y = 0, neck = -0.1 - 0.1 * min(1, b.v), turn = 0.25 * sin(time * 0.31 + b.own * 20) * sin(time * 0.83 + b.own * 7), over = 0, wag = 0, wing: number | null = null, quick = 7;
    if (flees && !hurry) { neck = -0.42; turn = 0; }
    else if (b.does === 'dabbles') {
      // Head under, tail up, and the feet paddle to hold it there; up again it shakes the drops off its tail.
      const down = smooth(0, 0.35, t) * smooth(0, 0.3, left);
      pitch = -1.25 * down + 0.07 * sin(time * 9 + b.own * 5) * down; y = -0.05 * down; neck = 0.75 * down; roll += 0.12 * sin(time * 3.1 + b.own) * down; turn *= 1 - down; quick = 12;
      o.strokes += 2.4 * down * dt;
      if (down > 0.5 !== b.sunk) { b.sunk = down > 0.5; stirs.push({ x: o.x, z: o.z, strong: o.young ? 0.25 : 0.5, drops: !o.young }); }
    } else if (b.does === 'preens') {
      // The bill goes back along its wing and nibbles there; by night it stays there, asleep.
      const nibbles = night ? 0 : sin(time * 21 + b.own) * (sin(time * 2.1 + b.own * 3) > -0.2 ? 1 : 0);
      neck = (0.66 + 0.06 * nibbles) * in2; turn = mix(turn, b.way * (2.72 + 0.08 * nibbles), in2); over = -0.08 * b.way * in2; roll += 0.06 * b.way * in2; quick = 5;
    } else if (b.does === 'rises') {
      // It rears up on the water and beats its wings a few times.
      const high = smooth(0, 0.35, t) * smooth(0, 0.35, left);
      pitch = 0.75 * high; y = 0.07 * high; neck = -0.35 * high; quick = 12;
      if (high > 0.25) { b.beat += dt * 6.5; wing = cos(b.beat * 2 * PI) * high; }
    } else if (b.does === 'looks') { turn = b.way * 0.95 * in2 * (sin(t * 2.6) > 0.3 ? 1 : 0.55); neck -= 0.12 * in2; quick = 11; }
    else if (hurry) {
      // Running on the water, its wings beating: half out of it, neck stretched ahead.
      const fast = min(1, b.v / 2); b.beat += dt * 8.5;
      pitch = 0.3 * fast; y = (o.young ? 0.02 : 0.1) * fast + 0.03 * Math.abs(kick); neck = 0.3 * fast; turn = 0; roll = 0.1 * kick * fast; if (!o.young) wing = cos(b.beat * 2 * PI); quick = 14;
      if (time > b.till) { b.does = 'swims'; b.since = time; b.till = time + 4 + 6 * b.own; }
    }
    // The tail wags after a dive, after a fright, and now and then for no reason.
    if (b.does === 'swims') wag = sin(time * 30) * smooth(0.55, 0.1, t) + sin(time * 26) * (sin(time * 0.9 + b.own * 30) > 0.965 ? 1 : 0);
    const by = 1 - exp(-quick * dt);
    o.pitch += (pitch - o.pitch) * by; o.roll += (roll - o.roll) * by; o.y += (y - o.y) * by; o.tail += (0.4 * wag - o.tail) * (1 - exp(-30 * dt)); o.wing = wing;
    o.neck.pitch += (neck - o.neck.pitch) * by; o.neck.yaw += (turn - o.neck.yaw) * by; o.neck.roll += (over - o.neck.roll) * by;
    // Its wake: a ring every so often, closer the faster it goes.
    b.ringed += b.v * dt;
    if (b.ringed > (hurry ? 0.5 : o.young ? 0.9 : 0.7)) { b.ringed = 0; if (!o.young || i % 3 === 0) stirs.push({ x: o.x + sin(o.yaw) * 0.15, z: o.z + cos(o.yaw) * 0.15, strong: hurry ? 0.55 : o.young ? 0.14 : 0.2 + 0.12 * b.v, drops: hurry && !o.young }); }
  };

  const puts = (f: Family, n: number, s: number): void => {
    const a = course(n, s), b = course(n, s - 2), yaw = atan2(b.x - a.x, b.z - a.z);
    f.wary = 0; f.tick = NaN;
    let back = 0;
    f.birds.forEach((q, i) => { if (q.at.young) back += q.apart; const side = i === 1 ? 0.9 : 0; q.at.x = a.x + sin(yaw) * back + cos(yaw) * side; q.at.z = a.z + cos(yaw) * back - sin(yaw) * side; q.at.yaw = yaw; q.v = 0.2; q.does = 'swims'; q.since = 0; q.till = 0; });
  };

  return {
    /** All that is to be seen and heard there from `eye`. `now`: the Room's clock in ms; `time`: any clock in seconds; `sun`: how high it stands, as its `y`. */
    go(now: number, time: number, eye: { x: number; z: number }, comers: readonly Comer[], sun: number): { birds: readonly Swimmer[]; fish: Leaper | null; stirs: readonly Stir[]; told: readonly Heard[] } {
      stirs.length = told.length = birds.length = 0;
      const s = now / 1000, near = hypot(eye.x - TARN.x, eye.z - TARN.z);
      if (near > 90) { was = NaN; return { birds, fish: null, stirs, told }; }
      const fresh = Number.isNaN(was) || time - was > 3 || time < was, dt = fresh ? 0 : clamp(time - was, 0, 0.1), night = sun < -0.06;
      was = time;
      families.forEach((f, n) => {
        if (fresh) puts(f, n, s);
        const first = f.birds[0]!.at;
        // Whoever comes too near: they swim off in good time, and from someone who runs or swims at them they fly over the water.
        let scare: Comer | null = null, off = 1e9;
        for (const c of comers) for (const { at } of f.birds) { const d = hypot(c.x - at.x, c.z - at.z); if (d < off) { off = d; scare = c; } }
        if (scare && off < (scare.sneaks || scare.rests ? 3 : scare.speed > 4.5 ? 11 : scare.speed > 0.4 ? 7 : 4)) {
          // Again, if that one swims after them and all but has them.
          const guards = time < f.wary, wild = scare.speed > 0.4 && (guards ? off < 2.8 && f.birds.every((b) => b.does !== 'hurries') : off < 4.5 || scare.speed > 4.5);
          if (wild) { told.push({ what: 'flap', x: first.x, z: first.z, kind: 0 }); for (const b of f.birds) { b.does = 'hurries'; b.since = time + 0.12 * b.own; b.till = time + 2.6; } }
          if (wild || !guards) told.push({ what: 'quack', x: first.x, z: first.z, kind: 0.2 + 0.5 * f.birds[0]!.own });
          f.wary = time + 5;
        }
        // Anew at once if somebody comes up to where they want to be.
        const tick = floor(s / TICK), home = course(n, s);
        if (f.tick !== tick || nearest(f.to, comers) < SAFE - 2) { f.tick = tick; f.to = haven(n, s, comers); }
        const to = around(first, hypot(f.to.x - home.x, f.to.z - home.z) < 1 ? home : f.to, comers);
        f.birds.forEach((b, i) => { swims(f, b, i, to, comers, time, dt, night); birds.push(b.at); });
        // They talk a little: the old one now and then, a chick more often.
        const beat = floor(time * 2);
        if (!night && beat !== floor((time - dt) * 2) && near < 50) { const r = hash(beat, n, 175); if (r < 0.018) told.push({ what: 'quack', x: first.x, z: first.z, kind: 0.7 * f.birds[0]!.own }); else if (r > 0.95 && f.birds.length > 2) { const b = f.birds[2 + floor(hash(beat, n, 176) * (f.birds.length - 2))]!; told.push({ what: 'quack', x: b.at.x, z: b.at.z, kind: 0.82 + 0.18 * b.own }); } }
      });

      // A fish: it leaps in one span of three, and else only rises to take a fly.
      const k = floor(s / SPAN), roll = hash(k, 1, 177), starts = (0.3 + 0.5 * hash(k, 2, 177)) * (SPAN - LEAP), t = s - k * SPAN - starts, leaps = roll < 0.36;
      const a = hash(k, 3, 177) * 2 * PI, r = WATER * Math.sqrt(hash(k, 4, 177)), yaw = hash(k, 5, 177) * 2 * PI, size = 0.7 + 0.6 * hash(k, 6, 177) ** 2, x = TARN.x + cos(a) * r, z = TARN.z + sin(a) * r, along = 1.15 * size;
      const flies = leaps && t > 0 && t < LEAP;
      if (flies) {
        const u = t / LEAP, high = 0.62 * size;
        fish.x = x - sin(yaw) * along * (u - 0.5); fish.z = z - cos(yaw) * along * (u - 0.5); fish.y = 4 * high * u * (1 - u) - 0.14;
        fish.yaw = yaw; fish.pitch = atan2(4 * high * (1 - 2 * u), along); fish.roll = 0.9 * (roll / 0.36 - 0.5) * 2 * u; fish.bend = 0.55 * sin(t * 17) * (1 - 0.5 * u); fish.size = size;
      }
      if (flies && !up) { up = true; stirs.push({ x: x + sin(yaw) * along * 0.5, z: z + cos(yaw) * along * 0.5, strong: 0.5, drops: true }); }
      if (up && !flies) { up = false; const q = leaps ? { x: x - sin(yaw) * along * 0.5, z: z - cos(yaw) * along * 0.5 } : { x: fish.x, z: fish.z }; stirs.push({ ...q, strong: 0.9, drops: true }); told.push({ what: 'plop', ...q, kind: clamp((size - 0.6) / 0.7, 0, 1) }); }
      if (!leaps && t > 0 && span !== k) { span = k; if (t < 1) stirs.push({ x, z, strong: 0.3, drops: false }); }
      return { birds, fish: flies ? fish : null, stirs, told };
    },
  };
}
