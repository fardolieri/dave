// How the animals of GLOAM carry themselves. A hoof that is down stays where it is while the body goes over it, and
// one that is up is on its way to where the body will be: nothing here slides. How far a stride has come is counted
// up from the way gone, so nothing jumps when the speed changes, and no two animals keep step. Shoulders, croup, back
// and neck follow from where the hoofs are and how much they bear. In numbers only; client/gloamfauna.ts hangs the
// parts on them.
import { hash, mix, smooth } from './gloam';

const { PI, sin, cos, min, max, hypot, sqrt, exp, atan2, asin, acos, abs, floor, ceil } = Math;
const clamp = (v: number, a: number, b: number) => min(b, max(a, v));
const spin = (a: number) => a - Math.round(a / (2 * PI)) * 2 * PI;
const frac = (v: number) => v - floor(v);
/** From 0 up to 1, soon, and back to 0. */
const hump = (q: number) => 2.35 * q ** 0.85 * (1 - q) ** 1.25;

/**
 * A leg in metres, for an animal of size 1 that stands: where it hangs on the body (x < 0 is left, ahead is -z, y over
 * the ground), from there to its middle joint and from that to the hoof's joint, each as [y, z], how high the hoof's
 * joint is over the sole and how far the toe is before it. `folds`: -1 where the middle joint gives so that the lower
 * part goes back under the body (a knee), 1 where it goes forward (a hock).
 */
export type Limb = { at: readonly [number, number, number]; upper: readonly [number, number]; lower: readonly [number, number]; high: number; toe: number; folds: number };
export type Frame = { fore: Limb; hind: Limb };
/** Where a ground is at a spot. */
export type Floor = (x: number, z: number) => number;

/**
 * A leg's two parts, bent so that its end is `far` from where it hangs: the turn of the second from the first, where
 * the end then is ([y, z], unturned), and by how much `far` was too far. `least`: how much of a bend its middle joint
 * keeps when it is stretched, so that a hock stays a hock.
 */
type Bent = { bend: number; ey: number; ez: number; over: number };
const bent: Bent = { bend: 0, ey: 0, ez: 0, over: 0 };
const long = (u: readonly [number, number], w: readonly [number, number], least: number) => sqrt(u[0] * u[0] + u[1] * u[1] + w[0] * w[0] + w[1] * w[1] + 2 * hypot(u[0], u[1]) * hypot(w[0], w[1]) * cos(least));
function reach(u: readonly [number, number], w: readonly [number, number], folds: number, far: number, least = 0.1, out: Bent = bent): Bent {
  const a = hypot(u[0], u[1]), b = hypot(w[0], w[1]), rest = spin(atan2(w[1], w[0]) - atan2(u[1], u[0])), most = long(u, w, least), d = clamp(far, abs(a - b) + 0.01, most);
  out.over = max(0, far - most);
  out.bend = folds * acos(clamp((d * d - a * a - b * b) / (2 * a * b), -1, 1)) - rest;
  out.ey = u[0] + w[0] * cos(out.bend) - w[1] * sin(out.bend); out.ez = u[1] + w[0] * sin(out.bend) + w[1] * cos(out.bend);
  return out;
}

// ---- The harts.

/** A hart as it is told: where, which way it stands (its nose toward -sin, -cos of `yaw`), how far its nose is down, how big, which way from there it looks, if there is something to look at, and whether it stretches its nose out to it. */
export type Hoofed = { x: number; z: number; yaw: number; graze: number; size: number; looks?: number; sniffs?: boolean; /** How far it is off the ground, in a leap. */ up?: number };
/** A leg as it is drawn: where it hangs (the left one's place; the right is its mirror), and its turns. */
export type Leg = { x: number; y: number; z: number; swing: number; splay: number; bend: number; hoof: number };
/**
 * A hart as it is drawn: its middle on the ground (x, y, z) and its turns, for a body whose parts are given from the
 * ground between its feet; then the legs, fore left, fore right, hind left, hind right. `turn` of an ear: forward.
 */
export type Stance = {
  x: number; y: number; z: number; pitch: number; yaw: number; roll: number;
  legs: [Leg, Leg, Leg, Leg];
  neck: { pitch: number; yaw: number; roll: number };
  tail: { pitch: number; yaw: number };
  ears: [{ turn: number; droop: number }, { turn: number; droop: number }];
  /** By how much the legs were asked for more than they are long, at most, in metres: 0 when all is well. */
  over: number;
};
type Hoof = {
  /** Where its sole is, the lean of the ground it lies on, and how far its heel is up (its toe hangs, in the air). */
  x: number; y: number; z: number; yaw: number; slope: number; heel: number;
  /** On its way: from where, since when in its round, and how much of the way is behind it. */
  up: boolean; fx: number; fy: number; fz: number; fyaw: number; fslope: number; fheel: number; since: number; gone: number;
  /** Where it stands, how much of the weight it bears, and where it is in its round. */
  ax: number; ay: number; az: number; bears: number; q: number; was: number;
  /** Where it will come down, how high the ground is there, and the same spot from where the body is now. */
  lx: number; ly: number; lz: number;
  /** The hoof's joint, as the leg has to reach it. */
  jx: number; jy: number; jz: number;
};
/** When each hoof comes down in a round: at a walk one after another, at a trot the two that lie across, in flight the hind ones and then the fore ones. */
const WALK = [0.25, 0.75, 0, 0.5], TROT = [0.5, 1, 0, 0.5], FLIGHT = [0.45, 0.55, 0, 0.1], SIDE = [-1, 1, -1, 1];
/** How fast an animal of size 1 is at the middle between two gaits. */
export const TROTS = 2.35, FLEES = 4.95;
/** How far a hoof that stands is left behind before it is lifted, at most, in the animal's own metres. */
const STANDS = 0.76;
/** How far its hoofs are from its middle: one that turns where it stands steps round with them that fast. */
const ROUNDS = 0.55;
/** And so long are its steps then at most, for both hoofs of a pair go the same way, to the side: with longer ones one would come down on the other. */
const TURNS = 0.5;

/** `own`: any number, so that no two carry themselves alike. */
export function createHoofs(frame: Frame, ground: Floor, own = 0) {
  /** How far off the ground it is, in a leap; its hoofs know of no other floor than the one it would stand on there. */
  let up = 0;
  const under: Floor = (x, z) => ground(x, z) + up;
  const limbs = [frame.fore, frame.fore, frame.hind, frame.hind], me = (n: number) => hash(own, n, 6151);
  const stands = limbs.map((l) => l.at[2] + l.upper[1] + l.lower[1]), leasts = limbs.map((l) => max(0.14, 0.75 * abs(spin(atan2(l.lower[1], l.lower[0]) - atan2(l.upper[1], l.upper[0]))))), longs = limbs.map((l, k) => long(l.upper, l.lower, leasts[k]!));
  // The middle of the body, which it turns around, and how far apart its shoulders and its croup are.
  const cy = (frame.fore.at[1] + frame.hind.at[1]) / 2, cz = (frame.fore.at[2] + frame.hind.at[2]) / 2, dy = frame.fore.at[1] - frame.hind.at[1], dz = frame.fore.at[2] - frame.hind.at[2], span = hypot(dy, dz), tilt = atan2(-dy, -dz);
  const hoof = (): Hoof => ({ x: 0, y: 0, z: 0, yaw: 0, slope: 0, heel: 0, up: false, fx: 0, fy: 0, fz: 0, fyaw: 0, fslope: 0, fheel: 0, since: 0, gone: 1, ax: 0, ay: 0, az: 0, bears: 1, q: 0, was: 0, lx: 0, ly: 0, lz: 0, jx: 0, jy: 0, jz: 0 });
  const leg = (): Leg => ({ x: 0, y: 0, z: 0, swing: 0, splay: 0, bend: 0, hoof: 0 });
  const feet = [hoof(), hoof(), hoof(), hoof()];
  const pose: Stance = { x: 0, y: 0, z: 0, pitch: 0, yaw: 0, roll: 0, legs: [leg(), leg(), leg(), leg()], neck: { pitch: 0, yaw: 0, roll: 0 }, tail: { pitch: 0, yaw: 0 }, ears: [{ turn: 0, droop: 0 }, { turn: 0, droop: 0 }], over: 0 };
  // Each has its own pace and its own patience.
  const pace = 0.94 + 0.12 * me(1), tempo = 0.8 + 0.45 * me(2);
  let known = false, last = 0, px = 0, pz = 0, pyaw = 0, vx = 0, vz = 0, v = 0, hoofs = 0, spun = 0, push = 0, trots = 0, flees = 0, round = me(3), goes = false, stood = 9, ran = 0;
  // Shoulders and croup: how high over their ground, and how fast they rise.
  const high = [0, 0], rises = [0, 0], air = [0, 0], lies = [0, 0], gives = [0, 0, 0, 0];
  let roll = 0, sway = 0, lead = 0, nods = 0, nodding = 0, leaps = 0, falls = 0, looks = 0, grazes = 0, grazed = 0, wary = 0, rests = 0, resting = 2, lifts = 0, wags = 0, noses = 0, gathers = 0;
  const ears = [0, 0];
  const spot = { x: 0, z: 0 }, pass = { x: 0, z: 0 };

  /** Where a hoof stands when the animal does: under its joint, a little narrower; `far`: for a body that is there by then. */
  const rest = (k: number, x: number, z: number, yaw: number, size: number, time: number) => {
    // Now and then it sets a hoof anew, a little ahead or behind.
    const fidget = floor(time / (5 + 4 * me(10 + k)) + me(14 + k) * 9), lx = SIDE[k]! * abs(limbs[k]!.at[0]) * 0.92 * size, lz = (stands[k]! + (hash(fidget, k, 6152 + own) - 0.5) * 0.17) * size;
    spot.x = x + cos(yaw) * lx + sin(yaw) * lz; spot.z = z - sin(yaw) * lx + cos(yaw) * lz;
  };
  /** How the ground leans at a spot, for a hoof that points along `yaw`: up ahead is more. */
  const leans = (x: number, z: number, yaw: number, size: number) => clamp(atan2(under(x - sin(yaw) * 0.1 * size, z - cos(yaw) * 0.1 * size) - under(x + sin(yaw) * 0.08 * size, z + cos(yaw) * 0.08 * size), 0.18 * size), -0.6, 0.6);
  const plant = (f: Hoof, size: number) => { f.up = false; f.gone = 1; f.ax = f.x; f.az = f.z; f.ay = f.y = under(f.x, f.z); f.slope = leans(f.x, f.z, f.yaw, size); };
  const lift = (f: Hoof, since: number) => { f.up = true; f.gone = 0; f.since = since; f.fx = f.x; f.fy = f.y; f.fz = f.z; f.fyaw = f.yaw; f.fslope = f.slope; f.fheel = f.heel; };
  const stand = (w: Hoofed, time: number) => {
    feet.forEach((f, k) => { rest(k, w.x, w.z, w.yaw, w.size, time); f.x = spot.x; f.z = spot.z; f.yaw = w.yaw; f.heel = f.was = 0; plant(f, w.size); f.bears = 1; });
    high[0] = frame.fore.at[1] * w.size * 0.99; high[1] = frame.hind.at[1] * w.size * 0.99; rises[0] = rises[1] = 0;
    px = w.x; pz = w.z; pyaw = w.yaw; vx = vz = v = hoofs = spun = push = trots = flees = roll = sway = lead = nods = nodding = looks = wary = rests = lifts = wags = noses = gathers = leaps = falls = 0; ears[0] = ears[1] = 0;
    goes = false; stood = 9; ran = 0; grazes = grazed = w.graze; gives.fill(0);
  };

  const step = (x: number, z: number, yaw: number, w: Hoofed, dt: number, time: number, rising: boolean) => {
    const s = w.size, soon = (rate: number) => 1 - exp(-rate * dt), was = v;
    vx += ((x - px) / dt - vx) * soon(16); vz += ((z - pz) / dt - vz) * soon(16);
    spun += (clamp(spin(yaw - pyaw) / dt, -4, 4) - spun) * soon(8);
    px = x; pz = z; pyaw = yaw;
    v = hypot(vx, vz);
    push += (clamp((v - was) / dt, -12, 12) - push) * soon(6);
    // Off from a stand they sink on their hocks and throw the forehand up.
    const drives = clamp(((v - was) / dt - 3) / 5, 0, 1) * (1 - smooth(4, 8, v)); gathers += (drives - gathers) * soon(drives > gathers ? 20 : 5);
    // What its hoofs have to do is to go along, and round with it where it turns. Bigger animals take longer strides
    // for the same gait.
    hoofs = hypot(v, spun * ROUNDS * s);
    const u = hoofs / sqrt(s), rounds = hoofs > 0.01 ? abs(spun) * ROUNDS * s / hoofs : 0;
    trots += (smooth(TROTS - 0.45, TROTS + 0.45, u) - trots) * soon(4); flees += (smooth(FLEES - 0.65, FLEES + 0.65, u) - flees) * soon(4);
    // A stride is as long as the speed asks, and a hoof stands only as long as its leg reaches: the faster, the
    // shorter its share of the round.
    const go = smooth(0.12, 0.6, u), full = s * (0.58 + 0.42 * u) * pace, stride = mix(full, min(full, TURNS * s), smooth(0.4, 0.9, rounds)), down = min(mix(mix(mix(0.69, 0.62, smooth(0.5, 2, u)), 0.4, trots), 0.25, flees), (STANDS * s) / stride);
    const c = cos(yaw), n = sin(yaw);
    /** How fast the place a hoof has under the body goes over the ground, into `pass`. */
    const passes = (k: number, a: number) => { const lx = SIDE[k]! * abs(limbs[k]!.at[0]) * s, lz = stands[k]! * s; pass.x = vx + spun * (cos(a) * lz - sin(a) * lx); pass.z = vz - spun * (sin(a) * lz + cos(a) * lx); };
    /** How far a hoof that stands is behind the place it has, and to the side of it. */
    const behind = (k: number, f: Hoof) => { rest(k, x, z, yaw, s, time); return hypot(spot.x - f.ax, spot.z - f.az); };
    const lands = (k: number) => mix(mix(WALK[k]!, TROT[k]!, trots), FLIGHT[k]!, flees);

    if (!goes && u > 0.28) {
      // The hoof that is farthest behind goes first.
      goes = true;
      let first = 0, most = -1e9;
      feet.forEach((f, k) => { passes(k, yaw); rest(k, x, z, yaw, s, time); const late = ((spot.x - f.x) * pass.x + (spot.z - f.z) * pass.z) / max(0.1, hypot(pass.x, pass.z)) + (f.up ? 9 : 0); if (late > most) { most = late; first = k; } });
      round = frac(lands(first) + down + 1e-3);
      feet.forEach((f) => { if (f.up) lift(f, 0); });
    } else if (goes && u < 0.1) { goes = false; feet.forEach((f) => { if (f.up) lift(f, 0); }); }
    // In a leap its steps wait: it comes down on its forelegs, and they go on from there.
    if (up > 0.06) { goes = true; round = 0.44; } else if (falls) round = 0.47;
    falls = up > 0.06 ? 1 : 0; leaps += ((falls ? (rising ? 0.3 : -0.2) : 0) - leaps) * soon(falls ? 9 : 12);
    if (goes) { round = frac(round + (falls ? 0 : (hoofs * dt) / stride)); stood = 0; ran = max(ran - dt, trots > 0.4 ? 3 : 0); } else stood += dt;

    // One hind hoof is set on its toe when it has stood a while, and the weight goes over to the other.
    const lazy = !goes && stood > 4 && wary < 0.2 && sin(time * 0.11 * tempo + own * 2.3) > -0.2;
    if (!lazy && rests < 0.02) resting = hash(floor(time / 17 + own), own, 6153) < 0.5 ? 2 : 3;
    rests += ((lazy ? 1 : 0) - rests) * soon(lazy ? 1.6 : 7);

    let aloft = -1, worst = -1, off = 0;
    feet.forEach((f, k) => {
      const q = frac(round - lands(k) + 2);
      f.q = q;
      if (falls) { if (!f.up) lift(f, 0); }
      else if (goes) {
        // (Its turn to stand may have come while it was high up: then it comes down first.)
        if (f.up) { if (f.gone >= 1 || (q < down && f.gone > 0.35 && f.y - under(f.x, f.z) < 0.02 * s)) plant(f, s); }
        else if (q >= down && q < down + 0.5 * (1 - down)) lift(f, q);
        else {
          // One that missed its turn and is dragged along comes after, out of turn.
          if (behind(k, f) > 0.56 * s) lift(f, q);
        }
      } else if (f.up) { if (f.gone >= 1) plant(f, s); else aloft = k; } else {
        const far = behind(k, f) / s + abs(spin(yaw - f.yaw)) * 0.3;
        if (far > off) { off = far; worst = k; }
      }
    });
    // Standing, one hoof after the other comes under the body.
    if (!goes && aloft < 0 && worst >= 0 && off > 0.16) lift(feet[worst]!, 0);

    feet.forEach((f, k) => {
      const fore = k < 2, l = limbs[k]!;
      if (f.up) {
        const q = f.q, by = goes && q >= f.since ? clamp((q - f.since) / max(0.05, 1 - f.since), 0, 1) : goes ? 1 : 0;
        // Never quicker than a leg can be, and never left hanging.
        // (In a leap the forelegs fold up under the chest and reach for the ground again, the hind ones trail and are drawn in after them.)
        const g = f.gone = falls ? f.gone + clamp((rising ? fore ? 0.5 : 0.16 : fore ? 0.9 : 0.55) - f.gone, -3 * dt, 3 * dt) : min(1, max(min(max(f.gone, by), f.gone + dt / 0.13), f.gone + dt / (goes ? 0.75 : 0.34))), e = g * g * (3 - 2 * g);
        if (goes) {
          const left = q >= f.since ? min(0.6, ((1 - q) * stride) / max(hoofs, 0.3)) : 0, there = yaw + spun * left * 0.6, ahead = ((down * stride) / max(hoofs, 0.3)) * (fore ? 0.45 + 0.03 * flees : 0.43 + 0.07 * flees);
          const lx = SIDE[k]! * abs(l.at[0]) * mix(0.9, 0.55, trots) * s, lz = (stands[k]! - (fore ? 0.04 : 0.14) * flees) * s;
          passes(k, there);
          let ox = cos(there) * lx + sin(there) * lz + pass.x * ahead, oz = -sin(there) * lx + cos(there) * lz + pass.z * ahead;
          const back = yaw - there, o = feet[k ^ 1]!;
          // Never down on the other one of its pair, or beyond it.
          const less = o.up || rounds < 0.7 ? 0 : 0.2 * s - SIDE[k]! * ((x + vx * left + ox - o.ax) * cos(there) - (z + vz * left + oz - o.az) * sin(there));
          if (less > 0) { ox += SIDE[k]! * less * cos(there); oz -= SIDE[k]! * less * sin(there); }
          spot.x = x + vx * left + ox; spot.z = z + vz * left + oz;
          f.lx = x + cos(back) * ox + sin(back) * oz; f.lz = z - sin(back) * ox + cos(back) * oz;
        } else { rest(k, x, z, yaw, s, time); f.lx = spot.x; f.lz = spot.z; }
        f.ly = under(spot.x, spot.z);
        f.x = mix(f.fx, spot.x, e); f.z = mix(f.fz, spot.z, e);
        const top = (goes ? (fore ? mix(0.15, 0.24, trots) + 0.2 * flees : mix(0.13, 0.2, trots) + 0.12 * flees) * mix(0.6, 1, go) : 0.09) * s;
        f.y = max(mix(f.fy, f.ly, e) + top * hump(g), under(f.x, f.z));
        f.yaw = f.fyaw + spin(yaw - f.fyaw) * e; f.slope = mix(f.fslope, leans(spot.x, spot.z, f.yaw, s), e);
        // The toe hangs when the hoof leaves the ground, and comes up before it meets it again.
        const hangs = goes ? (fore ? mix(0.8, 1.25, max(trots, flees)) : mix(0.55, 0.95, max(trots, flees))) : 0.45;
        f.heel = g < 0.3 ? mix(f.fheel, hangs, smooth(0, 0.3, g)) : g < 0.82 ? mix(hangs, -0.1, smooth(0.3, 0.82, g)) : mix(-0.1, 0, smooth(0.82, 1, g));
        f.bears = 0;
      } else {
        const q = goes ? min(1, f.q / down) : 0, idle = !goes && k === resting ? rests : 0;
        f.bears = goes ? sin(PI * q) ** 0.8 : 1 - idle;
        f.heel = clamp(goes ? (fore ? 0.3 : 0.45) * smooth(0.62, 1, q) : idle * 0.95, f.heel - 9 * dt, f.heel + (goes ? 14 : 3) * dt);
        f.x = f.ax; f.y = f.ay; f.z = f.az;
      }
      heel(f, l, s);
    });

    // Shoulders and croup, each over its own ground: as high as the legs under them reach, so a leg that stands is
    // straight and the body goes over it in a bow. At a trot and in flight they sink into the leg that takes them
    // and rise between two steps. A hoof that stands far behind rolls up on its toe before the body sinks for it.
    let lean = 0;
    for (let i = 0; i < 2; i++) {
      const l = i ? frame.hind : frame.fore, a = feet[i * 2]!, b = feet[i * 2 + 1]!, gx = x + n * l.at[2] * s, gz = z + c * l.at[2] * s, gy = under(gx, gz), press = a.bears + b.bears;
      // In flight the back rocks: the croup is down while the hind legs gather and push, the shoulders while the forelegs take it.
      const rocks = flees * (i ? 0.035 + 0.05 * cos(2 * PI * (round - 0.14)) : 0.04 + 0.03 * cos(2 * PI * (round - 0.6)));
      const sinks = (0.012 * (1 - trots) * (0.75 - press) + trots * (1 - flees) * (0.015 + (i ? 0.05 : 0.035) * (min(press, 1.15) - 0.55)) + rocks) * go + gathers * (i ? 0.24 : -0.03) + (i ? 0.014 * rests : 0.012 * grazes) + 0.003 * (1 - go) * (1 + sin(time * 1.6 + own));
      // With no hoof of theirs on the ground they fly, in flight.
      const top = l.at[1] * s * (1.004 + 0.12 * flees * (1 - min(1, press * 3))), low = l.at[1] * s * 0.972;
      let most = 9, soft = 9;
      for (let j = 0; j < 2; j++) {
        const f = feet[i * 2 + j]!, hx = gx + c * SIDE[j]! * abs(l.at[0]) * s, hz = gz - n * SIDE[j]! * abs(l.at[0]) * s, far = longs[i * 2]! * s;
        const room = (more: number) => f.jy - gy + sqrt(max(0.05 * s * s, (far + more * s) ** 2 - (f.jx - hx) ** 2 - (f.jz - hz) ** 2));
        let m = room(0);
        const had = f.heel;
        if (!f.up && m < low && (f.jx - hx) * n + (f.jz - hz) * c > 0) {
          let was = m, tries = 0;
          for (; m < low && f.heel < 1.1 && tries < 14; tries++) { was = m; f.heel += 0.08; heel(f, l, s); m = room(0); }
          if (tries && m > low && m > was) f.heel -= (0.08 * (m - low)) / (m - was);
          // No quicker than a hoof can.
          f.heel = min(f.heel, max(had, f.was + (12 + 8 * flees) * dt)); heel(f, l, s); m = room(0);
        }
        f.was = f.heel;
        // One that is in the air asks for nothing but room where it will come down, the more the nearer that is.
        if (f.up) soft = min(soft, under(f.lx, f.lz) - gy + l.high * s + sqrt(max(0.05 * s * s, far * far - (f.lx - hx) ** 2 - (f.lz - hz) ** 2)) + (1 - smooth(0.3, 0.9, f.gone)) * 0.3 * s);
        // And one that stands where the body would have to go down to it lets go instead.
        else if (room(0.04) < 0.84 * l.at[1] * s) lift(f, f.q);
        else { soft = min(soft, m); most = min(most, room(0.04)); }
        lean += SIDE[j]! * f.bears;
      }
      rises[i] = rises[i]! + (256 * (min(top - sinks * s, soft) - high[i]!) - 24 * rises[i]!) * dt; high[i] = high[i]! + rises[i]! * dt;
      if (high[i]! > most) { high[i] = most; rises[i] = min(rises[i]!, 0); }
      air[i] = gy + high[i]!; lies[i] = gy;
    }

    // The body between them: it tips as they stand, leans into a turn and over the legs that bear it, its chest ahead.
    const pitch = asin(clamp((air[0]! - air[1]!) / (s * span), -0.6, 0.6)) + tilt - 0.008 * clamp(push, -6, 6) * go + leaps, tip = pitch - asin(clamp((lies[0]! - lies[1]!) / (s * span), -0.6, 0.6));
    roll += (clamp(spun * v * 0.03, -0.2, 0.2) - 0.014 * lean * (1 - trots) + (resting === 2 ? -1 : 1) * 0.045 * rests + 0.012 * sin(time * 0.23 * tempo + own * 3) * (1 - go) - roll) * soon(7);
    sway += ((0.012 * lean * (1 - 0.6 * trots) - (resting === 2 ? -1 : 1) * 0.03 * rests) - sway) * soon(7);
    lead += (clamp(spun * 0.07, -0.12, 0.12) * go - lead) * soon(6);
    const turn = yaw + lead, ct = cos(turn), nt = sin(turn), cp = cos(pitch), sp = sin(pitch), cr = cos(roll), sr = sin(roll);
    // Around its middle, which stays over where it is told to be.
    const my = (air[0]! + air[1]!) / 2, mx = x + (c * sway + n * cz) * s, mz = z + (-n * sway + c * cz) * s;
    const ox = -cy * sr, oy = cy * cr, oyy = oy * cp - cz * sp, ozz = oy * sp + cz * cp;
    pose.x = mx - (ox * ct + ozz * nt) * s; pose.y = my - oyy * s; pose.z = mz - (-ox * nt + ozz * ct) * s;
    pose.pitch = pitch; pose.yaw = turn; pose.roll = roll;

    // The legs reach for their hoofs.
    pose.over = 0;
    feet.forEach((f, k) => {
      const l = limbs[k]!, out = pose.legs[k]!, side = SIDE[k]!;
      const wx = (f.jx - pose.x) / s, wy = (f.jy - pose.y) / s, wz = (f.jz - pose.z) / s, x1 = wx * ct - wz * nt, z1 = wx * nt + wz * ct, y2 = wy * cp + z1 * sp, z2 = -wy * sp + z1 * cp;
      let tx = (x1 * cr + y2 * sr) - side * abs(l.at[0]), ty = (-x1 * sr + y2 * cr) - l.at[1], tz = z2 - l.at[2];
      let far = hypot(tx, ty, tz);
      // A hoof in the air that is too far is late, on its line.
      if (f.up && far > longs[k]! + 0.04) { const less = (longs[k]! + 0.04) / far; tx *= less; ty *= less; tz *= less; far *= less; }
      // The joint gives in the body, as a shoulder does: toward a hoof that is far, and up over a foreleg that bears,
      // which stays straight so. Slowly where it is pressed, so that nothing jumps when the hoof lets go.
      const wants = clamp(far - longs[k]!, f.up ? 0 : k < 2 ? -0.065 : -0.012, 0.06), give = gives[k] = wants >= 0 && gives[k]! >= 0 ? wants : gives[k]! + clamp(wants - gives[k]!, -4 * dt, 4 * dt);
      const gx = (tx / far) * give, gy = (ty / far) * give, gz = (tz / far) * give;
      tx -= gx; ty -= gy; tz -= gz;
      // In the left leg's own metres: the right one is its mirror.
      const r = reach(l.upper, l.lower, l.folds, hypot(tx, ty, tz), leasts[k]!);
      if (!f.up) pose.over = max(pose.over, r.over * s);
      // A hoof the leg cannot hold any more lets go, whatever its turn.
      if (!f.up && r.over > 0.02) lift(f, f.q);
      // In the air a leg folds and stretches no quicker than a leg can: the hoof is a little late then, on its line.
      if (f.up) { const most = (13 + 7 * flees) * dt; if (abs(r.bend - out.bend) > most) { r.bend = out.bend + clamp(r.bend - out.bend, -most, most); r.ey = l.upper[0] + l.lower[0] * cos(r.bend) - l.lower[1] * sin(r.bend); r.ez = l.upper[1] + l.lower[0] * sin(r.bend) + l.lower[1] * cos(r.bend); } }
      // Out to the side first, around z, and then forward, around x: so the end comes to lie where the hoof is.
      out.splay = asin(clamp((side * tx) / min(-0.05, r.ey), -0.7, 0.7));
      out.bend = r.bend; out.swing = spin(atan2(tz, ty) - atan2(r.ez, r.ey * cos(out.splay)));
      out.hoof = f.slope - f.heel - pitch - out.swing - out.bend;
      out.x = -abs(l.at[0]) - side * gx; out.y = l.at[1] + gy; out.z = l.at[2] + gz;
    });

    // The neck. Its head comes up quickly and goes down slowly; it nods against the shoulders, and stays where it
    // looks while the body turns under it.
    const fell = (grazed - w.graze) / dt;
    grazed = w.graze;
    if ((fell > 0.35 && !goes) || (!goes && ran > 0 && stood < 0.3)) wary = 1;
    wary = max(0, wary - dt / (4 + 3 * me(5)));
    if (goes) wary = min(wary, 0.3);
    grazes += (w.graze - grazes) * soon(w.graze < grazes ? 8 : 2.4);
    // To someone it sniffs at: the neck comes out long and low, draws back, and comes out again; the nose is never still.
    const reaches = smooth(-0.35, 0.5, sin(time * 0.9 * tempo + own * 2.1));
    noses += ((w.sniffs ? 0.35 + 0.65 * reaches : 0) - noses) * soon(w.sniffs ? 2.6 : 7);
    const sniff = noses * 0.035 * sin(time * 17) * smooth(0, 0.6, sin(time * 2.9 + own));
    const alert = max(smooth(0.25, 0.6, wary), w.sniffs ? 0.8 : 0), press = feet[0]!.bears + feet[1]!.bears, tug = frac(time * 1.15 * tempo + own * 0.37), tugs = 0.08 * (smooth(0, 0.1, tug) - smooth(0.1, 0.55, tug));
    const carry = 0.13 * (1 - go) + 0.2 * alert - 0.1 * trots - 0.2 * flees;
    const want = carry * (1 - grazes) * (1 - noses) - 0.88 * noses + sniff - 1.32 * grazes + tugs * grazes - 0.85 * tip - 0.07 * (press - 0.75) * (1 - trots) * go + 0.1 * flees * sin(2 * PI * (round - 0.2)) + 0.012 * sin(time * 1.6 + own) * (1 - go);
    nodding += (130 * (want - nods) - 13 * nodding) * dt; nods += nodding * dt;
    // It looks at one thing and then at another, and not at all while it listens.
    const glance = floor(time / (2.4 * tempo + 1.5 * grazes) + own * 7), seeks = (hash(glance, own, 6154) - 0.5) * mix(1.15, 0.55, grazes) * (hash(glance, own, 6155) < 0.3 ? 0.2 : 1);
    if (w.looks !== undefined && flees < 0.5) looks += (clamp(w.looks, -1.25, 1.25) * mix(1, 0.5, go) - lead - looks) * soon(5 + 8 * alert);
    else looks += ((clamp(spun * 0.32, -0.5, 0.5) * go + seeks * (1 - go) * (1 - alert) - lead) - looks) * soon(alert > 0.5 ? 0.8 : mix(4.5, 2, grazes));
    pose.neck.pitch = nods; pose.neck.yaw = looks; pose.neck.roll = -0.4 * roll;

    // The tail goes up in flight and flicks now and then; the ears turn each for itself, lie back in flight, and
    // stand forward and still when it listens.
    lifts += ((0.05 - 0.95 * flees - 0.25 * alert + 0.6 * tip) - lifts) * soon(9);
    const flick = frac(time / (6.5 * tempo) + me(6)), burst = flick < 0.09 ? sin((flick / 0.09) * PI) * sin(time * 26) * 0.5 : 0;
    wags += (burst - wags) * soon(30);
    pose.tail.pitch = lifts; pose.tail.yaw = wags;
    for (let e = 0; e < 2; e++) {
      const turnOf = floor(time / (1.3 + 1.6 * me(7 + e)) * tempo + me(9 + e) * 5), idle = mix(-0.85, 0.55, hash(turnOf, e, 6156 + own)), twitch = frac(time / (3.3 + 2 * me(11 + e)) + me(12 + e));
      const to = mix(mix(idle, 0.6, alert), -1.05, flees) + (twitch < 0.05 && alert < 0.5 ? sin((twitch / 0.05) * PI * 4) * 0.35 : 0);
      ears[e] = ears[e]! + (to - ears[e]!) * soon(18);
      pose.ears[e]!.turn = ears[e]!; pose.ears[e]!.droop = 0.14 * max(0, -ears[e]!) + 0.2 * flees - 0.1 * alert;
    }
  };
  /** Where a hoof's joint is over its toe, the heel as far up as it is. */
  const heel = (f: Hoof, l: Limb, s: number) => {
    const on = (l.toe * (1 - cos(f.heel)) + l.high * sin(f.heel)) * s;
    f.jx = f.x - sin(f.yaw) * on; f.jz = f.z - cos(f.yaw) * on; f.jy = f.y + (l.high * cos(f.heel) + l.toe * sin(f.heel)) * s;
  };

  return {
    pose,
    /** The hoofs as they are in the world: `up` on its way, else standing at `ax`, `ay`, `az`. */
    feet: feet as readonly Readonly<Hoof>[],
    /** How far it is in its round, and whether it goes. */
    round: () => round, goes: () => goes,
    /** On to where it is now, at `time` in seconds. An animal that was elsewhere, or a clock that stood, starts it anew, standing. */
    go(w: Hoofed, time: number): Stance {
      const dt = time - last, rises = (w.up ?? 0) > up;
      up = w.up ?? 0;
      if (!known || dt < 0 || dt > 0.4 || hypot(w.x - px, w.z - pz) > 1.5 + 14 * dt) { known = true; stand(w, time); last = time - 0.016; }
      const all = time - last, x0 = px, z0 = pz, y0 = pyaw, turned = spin(w.yaw - y0);
      if (all < 1e-5) return pose;
      // In small steps, so that it carries itself the same at any rate of pictures.
      const steps = min(8, ceil(all / 0.034));
      for (let i = 1; i <= steps; i++) step(mix(x0, w.x, i / steps), mix(z0, w.z, i / steps), y0 + turned * (i / steps), w, all / steps, last + (all * i) / steps, rises);
      last = time;
      return pose;
    },
  };
}
export type Hoofs = ReturnType<typeof createHoofs>;

// ---- The hares.

/**
 * A hare in metres, at size 1, as it sits: its hip, from there to the heel and from the heel to the toes, its
 * shoulder and from there to the paw (each [y, z]; ahead is -z), and the middle it turns around when it bounds.
 */
export type Hopper = { hip: readonly [number, number]; thigh: readonly [number, number]; foot: readonly [number, number]; shoulder: readonly [number, number]; fore: readonly [number, number]; middle: readonly [number, number] };
export type Hopped = { x: number; z: number; yaw: number; size: number };
/** A hare as it is drawn: its body from the ground under its middle, the turns of its legs around x, and its head's and ears' from the body. */
export type Bound = {
  x: number; y: number; z: number; pitch: number; yaw: number;
  fore: number; thigh: number; foot: number;
  head: { pitch: number; yaw: number };
  ears: [{ turn: number; droop: number }, { turn: number; droop: number }];
  /** By how much the hind legs were asked for more than they are long. */
  over: number;
};

export function createHops(frame: Hopper, ground: Floor, own = 0) {
  const me = (n: number) => hash(own, n, 6161), tempo = 0.8 + 0.5 * me(1);
  const pose: Bound = { x: 0, y: 0, z: 0, pitch: 0, yaw: 0, fore: 0, thigh: 0, foot: 0, head: { pitch: 0, yaw: 0 }, ears: [{ turn: 0, droop: 0 }, { turn: 0, droop: 0 }], over: 0 };
  // Where the paws and the toes are as it sits, from its middle.
  const paw = [frame.shoulder[0] + frame.fore[0], frame.shoulder[1] + frame.fore[1]] as const, toe = [frame.hip[0] + frame.thigh[0] + frame.foot[0], frame.hip[1] + frame.thigh[1] + frame.foot[1]] as const;
  const leg = hypot(frame.fore[0], frame.fore[1]), reach0 = frame.hip[1] - toe[1], d = { y: 0, z: 0 };
  let known = false, last = 0, px = 0, pz = 0, pyaw = 0, vx = 0, vz = 0, round = 0, goes = false, stood = 9, ran = 0;
  // The paws and the toes: whether they stand, and where along the way and how high.
  const fore = { down: true, x: 0, y: 0, z: 0 }, hind = { down: true, x: 0, y: 0, z: 0 };
  let high = frame.middle[0], pitch = 0, arm = 0, up = 0, nose = 0, looks = 0, left = 0;
  const ears = [0, 0];
  const set = (f: typeof fore, w: Hopped, x: number, z: number, ahead: number) => { f.down = true; f.x = x - sin(w.yaw) * ahead * w.size; f.z = z - cos(w.yaw) * ahead * w.size; f.y = ground(f.x, f.z); };
  const sit = (w: Hopped) => { set(fore, w, w.x, w.z, -paw[1]); set(hind, w, w.x, w.z, -toe[1]); px = w.x; pz = w.z; pyaw = w.yaw; vx = vz = 0; goes = false; stood = 9; ran = 0; high = frame.middle[0]; pitch = arm = up = nose = looks = 0; };

  const step = (x: number, z: number, yaw: number, w: Hopped, dt: number, time: number) => {
    const s = w.size, soon = (rate: number) => 1 - exp(-rate * dt);
    vx += ((x - px) / dt - vx) * soon(18); vz += ((z - pz) / dt - vz) * soon(18);
    px = x; pz = z; pyaw = yaw;
    const v = hypot(vx, vz), u = v / sqrt(s), fast = smooth(2, 6, u), stride = s * (0.45 + 0.27 * u), was = round;
    const gy = ground(x, z), c = cos(yaw), n = sin(yaw), along = (ax: number, az: number) => -((ax - x) * n + (az - z) * c);
    // A paw is down only as long as its short leg reaches, however long the bound is.
    const a1 = min(0.11 * s, 0.16 * stride) / stride, a2 = a1 * 0.8, a3 = a2 + min(0.26 * s, 0.34 * stride) / stride;
    if (!goes && u > 0.3) { goes = true; round = a2 + 1e-3; fore.down = false; } else if (goes && u < 0.12 && (round < a1 || round > 0.9)) { goes = false; set(fore, w, x, z, -paw[1]); set(hind, w, x, z, -toe[1]); }
    if (goes) {
      round = frac(round + (v * dt) / stride); stood = 0; ran = 2.5;
      // Down on the paws; the toes come down past them, and push; then it flies, stretched.
      if (round < was) set(fore, w, x, z, -frame.shoulder[1] + 0.05);
      if (round >= a1) fore.down = false;
      if (round >= a2 && round < a3 && !hind.down && was < a3) set(hind, w, x, z, -frame.hip[1] + reach0 + 0.07 * fast);
      if (hind.down && (round >= a3 || round < a2)) { hind.down = false; left = (along(hind.x, hind.z) - along(pose.x, pose.z)) / s + frame.hip[0] * sin(pitch) + frame.hip[1] * cos(pitch); }
    } else { stood += dt; ran = max(0, ran - dt); }

    let wantHigh = frame.middle[0], wantPitch = 0, wantArm = 0, flies = 0;
    if (goes) {
      const hop = smooth(0.3, 1.2, u), flight = clamp((round - a3) / (1 - a3), 0, 1), time2 = ((1 - a3) * stride) / max(v, 0.3), top = min(1.2 * time2 * time2, 0.16) * s;
      if (round < a1) { const q = round / a1; wantPitch = mix(-0.32, -0.46, q) * hop; wantHigh = frame.middle[0] - 0.012; }
      else if (round < a3) { const q = (round - a2) / (a3 - a2); wantPitch = mix(-0.4, 0.3, smooth(0, 0.8, q)) * hop; wantHigh = frame.middle[0] - 0.014 + 0.03 * q; }
      else { wantPitch = (flight < 0.45 ? mix(0.3, 0, flight / 0.45) : mix(0, -0.32, (flight - 0.45) / 0.55)) * hop; wantHigh = frame.middle[0] + 0.016 - 0.02 * flight + (top / s) * 4 * flight * (1 - flight); flies = 1; }
      // The paws reach ahead before it comes down, and trail under it after.
      wantArm = round < a3 ? mix(-0.3, -1.0, clamp((round - a1) / (a3 - a1), 0, 1)) : mix(-1.0, 0.75, smooth(0.1, 0.7, flight)) - 0.3 * smooth(0.8, 1, flight);
    } else {
      // Sitting: it nibbles, or it sits up on its haunches and listens; always after a flight.
      const mood = frac(time / (11 * tempo) + me(2)), tall = ran > 0 && stood < 2.2 ? 1 : mood > 0.72 ? 1 : 0;
      up += (tall - up) * soon(tall ? 6 : 2.5);
      wantPitch = 0.92 * up; wantHigh = frame.middle[0];
    }
    pitch += (wantPitch - pitch) * soon(goes ? 34 : 9); high += (wantHigh - high) * soon(goes ? 40 : 9);

    // The body around its middle; sitting up, around its hips, which stay where they are.
    const cp = cos(pitch), sp = sin(pitch), hy = frame.hip[0] - frame.middle[0], hz = frame.hip[1] - frame.middle[1];
    let my = gy + high * s, back = frame.middle[1] * s;
    if (!goes) { my = gy + (frame.hip[0] - (hy * cp - hz * sp)) * s; back = (frame.hip[1] - (hy * sp + hz * cp)) * s; }
    // The paws bear it while they stand: the shoulders are as high as the legs are long.
    const sy = frame.shoulder[0] - frame.middle[0], sz = frame.shoulder[1] - frame.middle[1];
    if (goes && fore.down) { const flat = -along(fore.x, fore.z) - back - (sy * sp + sz * cp) * s; my = fore.y + sqrt(max(0, (leg * s) ** 2 - flat * flat)) - (sy * cp - sz * sp) * s; high = (my - gy) / s; }
    const cy = frame.middle[0], czz = frame.middle[1];
    pose.yaw = yaw; pose.pitch = pitch;
    pose.x = x + n * (back - (cy * sp + czz * cp) * s); pose.z = z + c * (back - (cy * sp + czz * cp) * s); pose.y = my - (cy * cp - czz * sp) * s;
    /** A place that is `ahead` of where the hare is told to be and `y` high, from the body's joint at `jy`, `jz`, as the body lies: up and back. */
    const from = (ahead: number, y: number, jy: number, jz: number) => {
      const wy = (y - pose.y) / s, wz = (along(pose.x, pose.z) - ahead) / s;
      d.y = wy * cp + wz * sp - jy; d.z = -wy * sp + wz * cp - jz;
    };
    pose.over = 0;
    if (hind.down) from(along(hind.x, hind.z), hind.y, frame.hip[0], frame.hip[1]);
    else {
      // In the air the toes trail where they pushed off, are drawn up under the belly and reach ahead of the hips for the ground.
      const g = clamp(frac(round - a3 + 1) / (1 - a3 + a2), 0, 1), hip = along(pose.x, pose.z) - (frame.hip[0] * sp + frame.hip[1] * cp) * s;
      from(hip + (mix(left - 0.13 * fast * sin(PI * g), reach0 + 0.07 * fast, smooth(0.2, 1, g))) * s, gy + 0.55 * max(0, my - gy - frame.middle[0] * s) + 0.045 * sin(PI * g) * s, frame.hip[0], frame.hip[1]);
    }
    const r = reach(frame.thigh, frame.foot, 1, hypot(d.y, d.z), 0.25);
    pose.thigh = spin(atan2(d.z, d.y) - atan2(r.ez, r.ey)); pose.foot = r.bend;
    if (hind.down) pose.over = r.over * s;
    if (fore.down && goes) { from(along(fore.x, fore.z), fore.y, frame.shoulder[0], frame.shoulder[1]); arm = spin(atan2(d.z, d.y) - atan2(frame.fore[1], frame.fore[0])); }
    else arm += ((goes ? wantArm : 0.3 * up - pitch) - arm) * soon(goes ? 30 : 12);
    pose.fore = arm;

    // The head stays level over a body that tips; it nibbles, or it looks about. The ears stand and turn when it
    // sits up, and lie along its back when it flies.
    const nibble = !goes && up < 0.3 ? 1 : 0, chew = frac(time * 3.6 * tempo + own);
    nose += ((nibble * (0.42 + 0.07 * (chew < 0.5 ? chew * 2 : 2 - chew * 2)) * (frac(time / (5.5 * tempo) + me(3)) < 0.7 ? 1 : 0.3)) - nose) * soon(8);
    const glance = floor(time / (1.6 * tempo) + own * 3);
    looks += ((hash(glance, own, 6162) - 0.5) * 1.5 * up * (goes ? 0 : 1) - looks) * soon(7);
    pose.head.pitch = -pitch * (goes ? 0.75 : 0.9) - nose - 0.1 * flies; pose.head.yaw = looks;
    for (let e = 0; e < 2; e++) {
      const turnOf = floor((time / (0.9 + 0.9 * me(4 + e))) * tempo + me(6 + e) * 4), idle = mix(-0.7, 0.5, hash(turnOf, e, 6163 + own));
      const to = goes ? -0.2 : mix(-0.25, idle, max(up, 0.4)), lies = goes ? mix(0.5, 1.15, fast) : mix(0.55, 0, max(up, 0.25 * (1 - nibble) + 0.15));
      ears[e] = ears[e]! + (to - ears[e]!) * soon(16);
      pose.ears[e]!.turn = ears[e]!; pose.ears[e]!.droop += (lies - pose.ears[e]!.droop) * soon(12);
    }
  };

  return {
    pose,
    /** The paws and the toes as they are in the world, while they stand. */
    fore: fore as Readonly<typeof fore>, hind: hind as Readonly<typeof hind>,
    go(w: Hopped, time: number): Bound {
      const dt = time - last;
      if (!known || dt < 0 || dt > 0.4 || hypot(w.x - px, w.z - pz) > 1.5 + 14 * dt) { known = true; sit(w); last = time - 0.016; }
      const all = time - last, x0 = px, z0 = pz, y0 = pyaw, turned = spin(w.yaw - y0);
      if (all < 1e-5) return pose;
      const steps = min(10, ceil(all / 0.02));
      for (let i = 1; i <= steps; i++) step(mix(x0, w.x, i / steps), mix(z0, w.z, i / steps), y0 + turned * (i / steps), w, all / steps, last + (all * i) / steps);
      last = time;
      return pose;
    },
  };
}
export type Hops = ReturnType<typeof createHops>;
