// How a wayfarer of GLOAM carries themself. A foot that is down stays where it is while the body goes over it, and the
// other one is on its way to where the body will be: nothing here slides. Hips, shoulders and arms follow from where the
// feet are, so they start, stop and turn with them. In numbers only; client/gloamfolk.ts hangs the parts on them.
import { mix, smooth } from './gloam';
import { JOGS, WALKS, type Take } from './gloamwalk';

const { PI, sin, cos, min, max, hypot, sqrt, exp, atan2, abs } = Math;
const clamp = (v: number, a: number, b: number) => min(b, max(a, v));
const spin = (a: number) => a - Math.round(a / (2 * PI)) * 2 * PI;

/** Metres of a wayfarer: how high the legs hang, how far apart, thigh and shin, the ankle over the sole and the ball of the foot before it. */
export const LEG = { high: 0.88, apart: 0.095, thigh: 0.42, shin: 0.38, ankle: 0.08, ball: 0.12 } as const;
const REACH = LEG.thigh + LEG.shin - 0.004;

/** A leg from hip to ankle, `to` from the one to the other: where its knee is from the hip, the axis it bends about, and by how much. */
export type Knee = { x: number; y: number; z: number; hinge: { x: number; y: number; z: number }; folds: number };
/**
 * The knee is a hinge that lies across the way the leg faces (`yaw`): it goes ahead where the foot is below, down where the
 * heel is up behind, and up where the foot is ahead. (Pointed ahead instead, it had nowhere to go with the heel up behind,
 * where ahead is along the leg itself, and sprang out to a side from one picture to the next.)
 */
export function kneeOf(tx: number, ty: number, tz: number, yaw: number): Knee {
  const a = LEG.thigh, b = LEG.shin, full = a + b - 0.028, far = max(1e-4, hypot(tx, ty, tz)), ux = tx / far, uy = ty / far, uz = tz / far;
  // Nearly straight it gives, or the knee would snap.
  const l = max(0.24, far < full ? far : full + 0.026 * (1 - exp((full - far) / 0.026)));
  let hx = cos(yaw), hy = 0, hz = -sin(yaw);
  const on = hx * ux + hz * uz; hx -= on * ux; hy -= on * uy; hz -= on * uz;
  const n = max(1e-4, hypot(hx, hy, hz)); hx /= n; hy /= n; hz /= n;
  const lean = (a * a + l * l - b * b) / (2 * a * l), out = a * sqrt(max(0, 1 - lean * lean)), along = a * lean;
  return { x: ux * along + (hy * uz - hz * uy) * out, y: uy * along + (hz * ux - hx * uz) * out, z: uz * along + (hx * uy - hy * ux) * out, hinge: { x: hx, y: hy, z: hz }, folds: PI - Math.acos(clamp((a * a + b * b - l * l) / (2 * a * b), -1, 1)) };
}

/**
 * A stroke, by where in it they are: the arm's `swing`, `out`, `turn` and `bend`; the foot, how far back along the body from
 * the hips, how far out, how far to the front, and how far the toes point; how much the chest heaves out of the water, and
 * how far all of them falls behind (or shoots ahead). The arms go out wide and come in under the chin as the chest rises,
 * the heels are drawn up, and the legs kick out and together while the hands are thrown ahead. Then they glide.
 */
const STROKE: readonly (readonly number[])[] = [
  [0, 3.02, -0.16, 0, 0.08, 0.8, 0.06, 0, 1.15, 0, -0.06],
  [0.2, 3.02, -0.16, 0, 0.08, 0.8, 0.05, 0, 1.15, 0, -0.03],
  [0.34, 2.86, 0.42, -0.2, 0.12, 0.8, 0.05, 0, 1.15, 0.03, 0],
  [0.48, 2.4, 1.1, 0, 0.25, 0.79, 0.06, 0, 1.1, 0.3, 0.02],
  [0.58, 1.6, 0.95, 0.7, 1.1, 0.7, 0.08, 0, 0.9, 0.85, 0.03],
  [0.67, 0.95, 0.3, 0.75, 1.95, 0.5, 0.12, 0.02, 0.35, 1, 0.05],
  [0.76, 1.6, 0, 0.4, 1.4, 0.36, 0.22, 0.05, -0.1, 0.6, 0.07],
  [0.83, 2.45, -0.12, 0.15, 0.62, 0.52, 0.42, 0.04, -0.1, 0.25, 0.03],
  [0.91, 2.95, -0.16, 0, 0.15, 0.77, 0.2, 0.01, 0.8, 0.03, -0.05],
];
/** One of them at a moment of it, in one even curve from each row to the next. */
const strokes = (t: number, i: number): number => {
  const n = STROKE.length, k = STROKE.findLastIndex((r) => r[0]! <= t), row = (j: number) => STROKE[(j + n) % n]!, when = (j: number) => row(j)[0]! + Math.floor(j / n);
  const a = row(k)[i]!, b = row(k + 1)[i]!, long = when(k + 1) - when(k), x = (t - when(k)) / long;
  const ma = ((b - row(k - 1)[i]!) / (when(k + 1) - when(k - 1))) * long, mb = ((row(k + 2)[i]! - a) / (when(k + 2) - when(k))) * long;
  return a + x * (ma + x * (3 * (b - a) - 2 * ma - mb + x * (2 * (a - b) + ma + mb)));
};

/** `slips`: 0 to 1, how little the ground holds them where they are. `braces`: they stand with the feet wide apart, the left one ahead. `sneaks`: they go ducked and softly. `wet`: metres of water over their feet. */
export type Goer = { x: number; y: number; z: number; yaw: number; air: boolean; swims: boolean; slips?: number; braces?: boolean; sneaks?: boolean; wet?: number };
/** An ankle: where it is, how far the toes are up, and which way they point. */
export type Ankle = { x: number; y: number; z: number; pitch: number; yaw: number };
/** `swing`: forward from hanging down, `out` from the body, `turn`: the elbow's hollow inward, `bend`: the elbow. */
export type Arm = { swing: number; out: number; turn: number; bend: number };
export type Turned = { pitch: number; yaw: number; roll: number };
/** All of it from the spot between the feet, `y` high in the world: right is x, ahead is -z. The first foot and arm are the right ones. */
export type Pose = {
  y: number;
  /** `high`: of the legs' joints. */
  hips: { x: number; high: number; z: number } & Turned;
  /** From the hips, and from the shoulders. */
  chest: Turned; head: Turned;
  feet: [Ankle, Ankle]; arms: [Arm, Arm];
};
/** A foot that came down: where, and how hard, 0 to 1. */
export type Fall = { x: number; y: number; z: number; right: boolean; hard: number; lands?: boolean };

const FEET = ['x', 'y', 'z', 'pitch', 'yaw'] as const;
type Foot = Ankle & {
  /** On its way: from where, to where, since when in its round, and how much of the way is behind it. */
  up: boolean; from: Ankle; goal: { x: number; z: number }; since: number; last: number; gone: number;
  /** It only comes down beside the one they landed on. */
  drops: boolean;
  /** While it is down: where, flat. */
  at: { x: number; y: number; z: number }; slope: number;
  /** By how much its leg is too short for it there. */
  short: number;
  /** How far the toes are off from where a step has them, `fresh`: to be found out. How high it was over the ground as it left it, and how much of a step was before it. */
  tilt: number; fresh: boolean; rose: number; full: number;
};
/** From 0 up to 1, soon, and back to 0. */
const hump = (q: number) => 2.35 * q ** 0.85 * (1 - q) ** 1.25;
/** Between the rows of one of their rounds (core/gloamwalk.ts), in one even curve: `t` from 0 to 1. */
const read = (rows: Take['swings'], t: number, i: number, wraps = false): number => {
  const n = rows.length, f = wraps ? (t - Math.floor(t)) * n : clamp(t, 0, 1) * (n - 1), k = min(Math.floor(f), wraps ? n - 1 : n - 2), x = f - k, on = (j: number) => rows[wraps ? (j + n) % n : clamp(j, 0, n - 1)]![i]!;
  const a = on(k), b = on(k + 1), ma = (b - on(k - 1)) / 2, mb = (on(k + 2) - a) / 2;
  return (a + x * (ma + x * (3 * (b - a) - 2 * ma - mb + x * (2 * (a - b) + ma + mb)))) / 1000;
};
/** How high the hips are over a round of walking, and of jogging. */
const [WALK_HIGH, JOG_HIGH] = [WALKS, JOGS].map((t) => t.body.reduce((sum, r) => sum + r[1]!, 0) / t.body.length / 1000) as [number, number];
/** As a foot leaves the ground. */
const steps0 = (a: Take, b: Take, i: number, by: number) => mix(a.swings[0]![i]!, b.swings[0]![i]!, by) / 1000;
/** What a round does to them, in the order of its rows, and then the left arm. */
const BODY = 17;

/** `floor`: how high the ground is at a spot. `own`: any number, so that no two stand about alike. */
export function createGait(floor: (x: number, z: number) => number, own = 0) {
  const ankle = (): Ankle => ({ x: 0, y: 0, z: 0, pitch: 0, yaw: 0 });
  const foot = (): Foot => ({ ...ankle(), up: false, from: ankle(), goal: { x: NaN, z: 0 }, since: 0, last: 0, gone: 1, drops: false, at: { x: 0, y: 0, z: 0 }, slope: 0, short: 0, tilt: 0, fresh: false, rose: LEG.ankle, full: 1 });
  const feet: [Foot, Foot] = [foot(), foot()];
  const pose: Pose = {
    y: 0, hips: { x: 0, high: LEG.high, z: 0, pitch: 0, yaw: 0, roll: 0 }, chest: { pitch: 0, yaw: 0, roll: 0 }, head: { pitch: 0, yaw: 0, roll: 0 },
    feet: [ankle(), ankle()], arms: [{ swing: 0, out: 0, turn: 0, bend: 0 }, { swing: 0, out: 0, turn: 0, bend: 0 }],
  };
  const falls: Fall[] = [];
  let known = false, px = 0, py = 0, pz = 0, pyaw = 0, vx = 0, vz = 0, vy = 0, push = 0, spun = 0, ax = 0, az = 0, digs = 0, slows = 0, hastes = 0, shoves = 0, pushes = 0.1, hangs = 0, hauls3 = 0, rose = 0, base = 0, hops = 0, lands = 0, leads = 0, grips = 0, grip = 1, slants = 0, surges = 0, winded = 0, hauls2 = 0, deep = 0;
  let round = 0, goes = false, flew = false, fell = 0, sinks = 0, sinking = 0, split = 0, high: number = LEG.high, stroke = 0, slides = 0, slid = false, scrapes = 0, heads = 1, low = 0, pace = 0, checks = 0, checking = 0;
  /** Who stands about has their weight on one leg, the other put out: for how long they stood, on which (1 the right, 0 both), how nearly, and until when. */
  let stood = 0, leans = 0, eases = 0, until = 0;
  /** Seconds since their last stride: who stopped just now still comes to a stand in a last step or two. */
  let halted = 9;
  /** Where the feet are from the body while they slide. */
  const skates = [{ x: 0, z: 0 }, { x: 0, z: 0 }];
  /** How far the feet are still behind when they come out of the water. */
  const trails = [ankle(), ankle()];
  /** Where the feet were a picture ago, from the hips. */
  const shown = [{ x: NaN, y: 0, z: 0 }, { x: NaN, y: 0, z: 0 }];
  let swam = false, trail = 0;
  /** How nearly they go in the steps of core/gloamwalk.ts, and what those did to the pose a picture ago. */
  let plays = 0, jogs = 0, anew = false;
  const does = new Float64Array(BODY), did = new Float64Array(BODY);
  /** The same as their round has it, and what is left of where it was when that began anew out of its turn. */
  const plain = new Float64Array(BODY), rest0 = new Float64Array(BODY);

  /** The ground under a foot; where it breaks off or stands up steeper than one can walk, the more nearly as high as the body is. */
  const under = (x: number, z: number, w: Goer) => { const d = floor(x, z) - w.y, most = 0.4 + 1.25 * hypot(x - w.x, z - w.z); return w.y + d * clamp((1.6 * most - abs(d)) / (0.6 * most), 0, 1); };
  const rest = (k: number, w: Goer, out: { x: number; z: number }) => {
    const bears = leans * (k ? -1 : 1), side = (k ? -1 : 1) * (w.braces ? 0.19 : bears ? (bears > 0 ? 0.075 : 0.205) : 0.115), ahead = w.braces ? (k ? 0.24 : -0.19) : w.sneaks ? (k ? 0.17 : -0.15) : bears ? (bears > 0 ? -0.03 : 0.1) : k ? 0.05 : -0.04;
    out.x = w.x + cos(w.yaw) * side - sin(w.yaw) * ahead; out.z = w.z - sin(w.yaw) * side - cos(w.yaw) * ahead;
  };
  const plant = (f: Foot, k: number, w: Goer, hard: number, lands = false) => {
    const y = under(f.x, f.z, w);
    f.at.x = f.x; f.at.z = f.z; f.at.y = y; f.up = false; f.gone = 1;
    const a = under(f.x - sin(f.yaw) * 0.12, f.z - cos(f.yaw) * 0.12, w), b = under(f.x + sin(f.yaw) * 0.08, f.z + cos(f.yaw) * 0.08, w);
    f.slope = clamp(atan2(a - b, 0.2), -0.6, 0.6); f.fresh = true;
    if (hard > 0) falls.push({ x: f.x, y, z: f.z, right: k === 0, lands, hard: hard * (1 - 0.7 * low) });
  };
  const lift = (f: Foot, since: number, w: Goer) => { f.rose = f.y - (f.up ? under(f.x, f.z, w) : f.at.y); f.up = true; f.gone = f.short = 0; f.goal.x = NaN; f.drops = false; f.since = since; Object.assign(f.from, { x: f.x, y: f.y, z: f.z, pitch: f.pitch, yaw: f.yaw }); };
  const stand = (w: Goer) => { feet.forEach((f, k) => { rest(k, w, f); f.yaw = w.yaw; f.pitch = 0; plant(f, k, w, 0); f.y = f.at.y + LEG.ankle; }); goes = false; };
  const near = { x: 0, z: 0 };
  /** Facing a wall they slide down, how far a hand that caught is over them by now: it stays where it is and they go down, until it tears loose. The foot of the other side does the same. */
  const holds = (k: number) => { const drags = grips % 1; return Math.floor(grips) % 2 === k ? (drags < 0.84 ? smooth(0, 0.2, drags) * (0.35 + 0.65 * (drags / 0.84)) : 1 - (drags - 0.84) / 0.16) : 0; };
  /** The body went off so that this foot cannot stay. */
  const left = (f: Foot, w: Goer, dx: number, dz: number) => { const off = hypot(f.at.x - w.x, f.at.z - w.z), on = (f.at.x - w.x) * dx + (f.at.z - w.z) * dz; return off > 0.74 ? on < 0.3 : off > 0.5 && on > -0.6 * off && on < 0.3; };

  return {
    pose,
    /** The feet as they are in the world. */
    feet: feet as readonly [Readonly<Foot>, Readonly<Foot>],
    /** Those that came down since the last time. */
    falls,
    /** They are somewhere else next: nothing is carried over. */
    drop(): void { known = false; },
    /** All of them was put this much farther at once, feet and all: a friend whose news came late. */
    shift(x: number, y: number, z: number): void { px += x; py += y; pz += z; pose.y += y; for (const f of feet) { for (const p of [f, f.at, f.from]) { p.x += x; p.y += y; p.z += z; } f.goal.x += x; f.goal.z += z; } },
    /** On to where they are now. `looks`: which way they look, from the way they stand, and how far up. */
    go(w: Goer, dt: number, time: number, looks: { yaw: number; pitch: number } | null = null): Pose {
      falls.length = 0;
      if (!known || hypot(w.x - px, w.z - pz) > 2.5 || abs(w.y - py) > 4) {
        known = true; px = w.x; py = pose.y = w.y; pz = w.z; pyaw = w.yaw; vx = vz = vy = push = spun = ax = az = digs = slows = hastes = shoves = hangs = hauls3 = lands = winded = hauls2 = deep = slants = surges = sinks = sinking = split = fell = slides = stood = leans = eases = pace = checks = checking = 0; flew = slid = swam = false; trail = 0;
        stand(w); plays = jogs = 0; anew = false; for (const a of [does, plain, rest0]) a.fill(0); for (const f of shown) f.x = NaN;
      }
      dt = max(dt, 1e-4);
      const soon = (rate: number) => 1 - exp(-rate * dt);
      const was = hypot(vx, vz), ox = vx, oz = vz;
      vx += ((w.x - px) / dt - vx) * soon(22); vz += ((w.z - pz) / dt - vz) * soon(22); vy = (w.y - py) / dt;
      const v = hypot(vx, vz), turned = spin(w.yaw - pyaw), aside2 = (w.x - px) * cos(w.yaw) - (w.z - pz) * sin(w.yaw);
      push += (clamp((v - was) / dt, -14, 14) - push) * soon(9 + 16 * hastes);
      // What drives them, whichever way they look: they lean into it. To their right and ahead of them below.
      ax += (clamp((vx - ox) / dt, -20, 20) - ax) * soon(11 + 14 * hastes); az += (clamp((vz - oz) / dt, -20, 20) - az) * soon(11 + 14 * hastes);
      spun += (clamp(turned / dt, -7, 7) - spun) * soon(9);
      px = w.x; py = w.y; pz = w.z; pyaw = w.yaw;
      // Whoever brakes does it in the long steps they were at, not in ever smaller ones, and as quick ones: what is up
      // comes down in time, farther ahead of them than before.
      pace += (v - pace) * soon(v > pace ? 22 : 5);
      const rolls = max(v, 0.8 * pace);
      // How fast they lose what they have, and how quickly they turn: a foot on its way is set down sooner then, where the body will be.
      slows += (clamp(-((vx - ox) * vx + (vz - oz) * vz) / dt / max(v * v, 0.1), 0, 30) - slows) * soon(25);
      const facing = v > 0.5 ? abs(spin(atan2(-vx, -vz) - w.yaw)) : 0;
      const spins = max(smooth(2, 5, abs(spun)), smooth(0.5, 1.1, facing) * smooth(0.5, 1.5, v));
      hastes += (spins - hastes) * soon(spins > hastes ? 24 : 9); if (hastes < 0.01) hastes = 0;
      const free = w.air || w.swims;
      // Out of the water they haul themselves onto the first foot that finds the ground, bent over, and find their stride again in short steps.
      if (swam && !w.swims) pose.feet.forEach((f, k) => Object.assign(trails[k]!, f));
      const comes = swam && !w.swims;
      swam = w.swims;
      trail = comes ? 1 : free ? 0 : trail * (1 - soon(9));
      hauls2 = w.swims ? 1 : max(0, hauls2 - dt / 1.1);
      const wades = w.swims ? 0 : smooth(0, 0.85, hauls2);
      // Through water they go in short steps, each foot lifted out of it, the elbows kept up.
      deep += ((free ? 0 : smooth(0.06, 0.55, w.wet ?? 0)) - deep) * soon(8);
      low += ((w.sneaks && !free ? 1 : 0) - low) * soon(8);
      // A step or a kerb is taken by the legs, not by the whole body at once. (By how much that would trail behind on a slope
      // it aims ahead: at a run they would be half a metre over the ground on the way down, and as far in it on the way up.)
      // By no more than they do go up or down: before an edge they run off, or a wall that stops them, there is nothing to aim at.
      const way = free || v < 0.1 ? 0 : ((floor(w.x + (vx / v) * 0.35, w.z + (vz / v) * 0.35) - floor(w.x - (vx / v) * 0.35, w.z - (vz / v) * 0.35)) / 0.7) * v, goes2 = way * vy > 0 ? min(abs(way), 1.2 * abs(vy), 1.6 * v) * Math.sign(way) : 0;
      slants = free ? 0 : slants + (goes2 - slants) * soon(20);
      const comes2 = soon(15);
      pose.y = free || abs(w.y - pose.y) > 1 ? w.y : pose.y + (w.y + (slants * dt * (1 - comes2)) / comes2 - pose.y) * comes2;
      const jog = smooth(1.3, 2.8, v), run = smooth(3.6, 7, v), go = smooth(0.2, 1, v);
      // Between walking and jogging they do a bit of both. Faster than it was recorded, steps are longer, and quicker by as much.
      // (They come from the one into the other in a few pictures, however quickly the speed changes.)
      jogs += (smooth(1.8, 2.9, rolls) * (1 - low) - jogs) * soon(9);
      const cuts = (1 - 0.1 * low) * (1 - 0.34 * max(wades, 0.7 * deep)), far2 = (max(pace, 0.25) / WALKS.speed) ** 0.4, far3 = sqrt(max(pace, 0.25) / JOGS.speed);
      // (A foot is down for no longer than the leg reaches back to it, and that is not as far uphill, where it is below them.)
      const long = mix(WALKS.long * far2, JOGS.long * far3, jogs) * cuts, down = min(mix(WALKS.down, JOGS.down, jogs), (mix(0.87, 0.74, jogs) * (1 - 0.8 * clamp(slants / max(v, 1), 0, 0.6))) / long), ahead = min(0.295, mix(WALKS.ahead * far2, JOGS.ahead * far3, jogs)) * cuts * (1 - 0.3 * clamp(-slants / max(v, 1), 0, 0.5));
      const c = cos(w.yaw), n = sin(w.yaw), dx = v > 0.1 ? vx / v : -n, dz = v > 0.1 ? vz / v : -c;

      // Into a jump goes the leg that was on its way, or the other one next time.
      if (free) { if (!flew) leads = feet[0].up === feet[1].up ? 1 - leads : feet[0].up ? 0 : 1; fell = max(0, -vy); goes = false;
        // They push off with the other one, from a stand with both: the toes stay for a moment while the hips go down and come up after the body.
        if (!flew) { hops = 1 - smooth(1.2, 4, v); pushes = shoves = w.air && vy > 2 && !feet[1 - leads]!.up ? mix(0.055, 0.1, hops) : 0; rose = 0; base = high; }
      } else if (flew) {
        // Down again on the one that is lower, and the knees take it; the other one follows a moment later.
        sinking -= min(11, fell) * mix(1.25, 0.62, smooth(2, 6, v));
        const k = feet[0].y - under(feet[0].x, feet[0].z, w) < feet[1].y - under(feet[1].x, feet[1].z, w) ? 0 : 1, o = feet[1 - k]!;
        plant(feet[k]!, k, w, clamp(0.35 + fell / 9, 0, 1), true); lift(o, 0, w); o.drops = true;
        lands = 1; shoves = 0;
      }
      lands = max(0, lands - dt / 0.2);
      if (shoves > 0) {
        // What the body rose meanwhile is made up for afterwards, no quicker at first than it goes.
        rose += max(0, vy) * dt;
        const s = min(1, (pushes - shoves + dt) / pushes), dips = mix(0.03, 0.12, hops), past = hangs;
        hangs = clamp(high - (base + (s < 0.4 ? -dips * smooth(0, 0.4, s) : mix(-dips, 0.14, ((s - 0.4) / 0.6) ** 1.3)) - rose), 0, 0.78); hauls3 = min(0, (hangs - past) / dt);
      } else if (free) {
        // (Worked out from where it will be, not from where it is: at ten pictures a second the other way throws it ever farther.)
        hauls3 = (hauls3 - 90 * hangs * dt) / (1 + 19 * dt + 90 * dt * dt); hangs = max(0, hangs + hauls3 * dt);
      }
      else { hangs *= 1 - soon(13); hauls3 = 0; }
      shoves = shoves < 1.5 * dt ? 0 : shoves - dt;
      flew = free;
      heads += (-(n * dx + c * dz) - heads) * soon(7);
      slides += ((free ? 0 : (w.slips ?? 0) * smooth(0.4, 1.2, v)) - slides) * soon(8);
      const skids = !free && slides > (slid ? 0.2 : 0.4);
      if (skids) {
        // The feet go down with them, one below the other and turned across the way.
        goes = false;
        const over = heads < -0.2 ? -1 : 1, rise = over < 0 ? max(0.8, (floor(w.x - n * 0.25, w.z - c * 0.25) - w.y) / 0.25) : 1;
        feet.forEach((f, k) => {
          // Facing it they scrabble: a boot that caught comes up under them as they go down, slips and kicks for the next hold.
          const on = skates[k]!, side = (k ? -1 : 1) * (over < 0 ? 0.19 : 0.14), lead = over < 0 ? (0.47 * holds(1 - k) - 0.04) / rise : k ? -0.19 : 0.2, by = slid ? soon(over < 0 ? 16 : 10) : 0;
          if (!slid) { on.x = f.x - w.x; on.z = f.z - w.z; }
          on.x += (c * side - n * lead - on.x) * by; on.z += (-n * side - c * lead - on.z) * by;
          f.x = w.x + on.x; f.z = w.z + on.z; f.yaw += spin(w.yaw - (over < 0 ? (k ? -0.45 : 0.45) : 0.7) - f.yaw) * soon(9);
          plant(f, k, w, 0);
        });
        scrapes += (0.5 + v) * dt;
        if (scrapes > 0.8) scrapes = 0;
        for (const k of [0, 1] as const) if (scrapes >= k * 0.4 && scrapes - (0.5 + v) * dt < k * 0.4) { const f = feet[k].at; falls.push({ x: f.x, y: f.y, z: f.z, right: k === 0, hard: 0.25 + 0.3 * slides }); }
      }
      slid = skids;
      // Now and then they change legs: the free one comes in, takes the weight, and the other goes out.
      stood = free || skids || goes || w.braces || low > 0.1 || v > 0.04 || abs(spun) > 0.25 || w.swims ? 0 : stood + dt;
      if (stood === 0) leans = 0;
      else if (stood > 1.3 && (!leans || time > until || until > time + 20)) { leans = leans ? -leans : sin(own * 40) < 0 ? -1 : 1; until = time + 11 + 4 * sin(time * 1.3 + own * 30); }
      const bearer = feet[leans > 0 ? 0 : 1];
      if (leans) rest(leans > 0 ? 0 : 1, w, near);
      // Who creeps or turns away from under their weight stands on both again, and steps.
      if (eases * leans > 0.3 && !bearer.up && (hypot(bearer.x - near.x, bearer.z - near.z) > 0.13 || abs(spin(w.yaw - bearer.yaw)) > 0.6)) stood = leans = 0;
      eases += ((!leans ? 0 : eases * leans > 0 || (!bearer.up && hypot(bearer.x - near.x, bearer.z - near.z) < 0.07) ? leans : abs(eases) > 0.05 ? -leans : 0) - eases) * soon(leans ? 3.2 : 9);
      halted = goes ? 0 : halted + dt;
      if (!free && !skids) {
        if (!goes && v > 0.35) {
          // The foot that is up, or else the one farther behind, goes first.
          goes = anew = true; pace = v; for (const f of feet) f.fresh = true;
          const behind = (f: Foot) => (f.x - w.x) * dx + (f.z - w.z) * dz, k = feet[0].up ? 0 : feet[1].up ? 1 : behind(feet[0]) < behind(feet[1]) ? 0 : 1, f = feet[k]!;
          // (Half a round of it is still to come at least, or the other one, just landed on, would be lifted at once.)
          round = (f.up ? max(0.5, mix(down, 1, 0.4 * f.gone)) : 0.5) - k * 0.5 + 1;
          // One already on its way sets out again from there.
          feet.forEach((o, i) => { if (o.up) { const q = (round + i * 0.5) % 1; lift(o, q, w); o.last = q; } });
        } else if (goes && v < 0.2 && hastes < 0.1) { goes = false; for (const f of feet) if (f.up) lift(f, 0, w); else f.fresh = true; }
        if (goes) round = (round + (rolls * dt) / long) % 1;
        // In a sharp turn the one that is up comes down at once, next to the other, and that one goes first the new way.
        if (goes && hastes > 0.2 && feet[0].up && feet[1].up) {
          // With both in the air the one ahead of them is put down first, to brake on.
          const on = (f: Foot) => (f.x - w.x) * dx + (f.z - w.z) * dz, k = on(feet[0]) > on(feet[1]) ? 0 : 1, f = feet[k]!;
          f.gone = min(1, f.gone + (hastes * dt) / 0.2); if (f.gone === 1) {
            // (The other one goes on from where it is, half a round behind.)
            const o = feet[1 - k]!; round = 1 - k * 0.5; anew = true; f.last = 1; lift(o, 0.5, w); o.last = 0.5;
          }
        } else if (goes && hastes > 0.2) feet.forEach((f, k) => { if (f.up && feet[1 - k]!.up === false) { f.gone = min(1, f.gone + (hastes * dt) / 0.2); if (f.gone === 1) { round = 1 - k * 0.5; anew = true; f.last = 1; } } });
        round %= 1;
        feet.forEach((f, k) => {
          const q = (round + k * 0.5) % 1;
          if (goes) {
            // A new round begins with it down. It may have been lifted before its time, where it was left behind in a sharp turn.
            if (f.up && q < f.last - 0.5) { f.gone = 1; plant(f, k, w, 0.3 + 0.7 * run); }
            else if (!f.up && (q >= down || (f.short > 0.03 && (f.at.x - w.x) * dx + (f.at.z - w.z) * dz < 0.15) || f.at.y - pose.y > 0.42 || left(f, w, dx, dz))) lift(f, q, w);
          } else if (!f.up && !feet[1 - k]!.up) {
            // Standing, one foot after the other comes under the body.
            rest(k, w, near);
            const off = hypot(f.x - near.x, f.z - near.z), other = feet[1 - k]!;
            rest(1 - k, w, near);
            // The leg that has the weight stays; the one that is to have it comes first.
            const bears = eases * (k ? -1 : 1), due = leans * (k ? -1 : 1);
            if (leans ? off > 0.05 && bears < 0.3 && (due > 0 || eases * leans > 0.5) : (off > 0.13 || abs(spin(w.yaw - f.yaw)) > 0.55) && off >= hypot(other.x - near.x, other.z - near.z) - 1e-6) lift(f, 0, w);
          }
          f.last = q;
          // One that is down turns on its ball when they have turned too far over it.
          const over = spin(w.yaw - f.yaw);
          if (!f.up && abs(over) > 0.8) f.yaw += over - clamp(over, -0.8, 0.8);
          if (f.up) {
            if (f.gone === 0) f.full = goes ? clamp((1 - q) / (1 - down), 0, 1) : 1;
            // It goes round with them as they turn, or it would come down on the other side of them.
            // So does the spot it is meant for, and at a run both stay beside the way the body goes, not where it went before:
            // a leg swings below its own hip then, along a bent way as along a straight one.
            const tc = cos(turned), tn = sin(turned), along = aside2 * jog;
            for (const p of [f.from, f.goal]) { const fx = p.x - w.x, fz = p.z - w.z; p.x = w.x + tc * fx + tn * fz + c * along; p.z = w.z - tn * fx + tc * fz - n * along; }
            f.from.yaw += turned;
            // (Who sneaks has it over its spot early and sets it down after a moment.)
            f.gone = goes ? max(f.gone, clamp((q - f.since) / (1 - f.since), 0, 1)) : min(1, f.gone + dt / (f.drops ? 0.13 : 0.27));
            // (A step that is cut short, or a slow one, lifts the foot less.)
            const g = f.gone, steps = (i: number) => mix(read(WALKS.swings, g, i), read(JOGS.swings, g, i), jogs), e = goes ? mix(steps(0), smooth(0, 0.78, g), low) : g * g * (3 - 2 * g), much = clamp(sqrt(v / WALKS.speed), 0.4, 1) * mix(0.45, 1, smooth(0.2, 0.9, f.full));
            const till = goes ? mix(((1 - q) * long) / max(rolls, 0.3), 0.2 * (1 - g), hastes) : 0, side = (k ? -1 : 1) * (mix(mix(WALKS.beside, JOGS.beside, jogs), 0.21, hastes) + 0.035 * low);
            if (goes) {
              // Where the body will be and a little ahead (more so when they brake), along their own nose. What the body still drifts sideways is halved between before and after.
              const goesOn = slows > 0.5 ? (1 - exp(-slows * till)) / slows : till, far4 = ahead + 0.16 * smooth(0.05, 0.4, checks), mx = clamp(vx * goesOn, -2.5, 2.5) + dx * far4, mz = clamp(vz * goesOn, -2.5, 2.5) + dz * far4;
              const fore = -mx * n - mz * c, s = k ? -1 : 1, by = s * clamp(abs(side) + s * (vx * c - vz * n) * 0.5 * down * long / max(rolls, 0.3), min(0.03, abs(side)), 0.17 + 0.07 * hastes);
              near.x = w.x + c * by - n * fore; near.z = w.z - n * by - c * fore;
            } else rest(k, w, near);
            // Whoever thinks better of it does not pull back a foot that is half way: it is led over to the new spot.
            if (Number.isNaN(f.goal.x)) { f.goal.x = near.x; f.goal.z = near.z; }
            near.x = f.goal.x += (near.x - f.goal.x) * soon(15); near.z = f.goal.z += (near.z - f.goal.z) * soon(15);
            // (At a run the feet come down nearly in one line, so the one that passes the other goes round it.)
            // Sideways it is where it should be sooner than ahead: a leg that was left out at a side as they turned swings in under them, or it would go round them in a bow.
            const gx = near.x - f.from.x, gz = near.z - f.from.z, aside3 = (c * gx - n * gz) * (goes ? max(0, smooth(0, 0.6, g) - e) : 0) + (k ? -1 : 1) * (goes ? steps(1) : 0);
            f.x = f.from.x + gx * e + c * aside3; f.z = f.from.z + gz * e - n * aside3;
            // How high it is and where the toes point, over the ground from there to here; what it had of its own as it left is gone soon.
            const from = f.from.y - f.rose, to = under(near.x, near.z, w), keeps = 1 - smooth(0, 0.45, g), rises = goes ? LEG.ankle + (steps(2) - LEG.ankle) * much + (0.07 * low + 0.2 * deep) * hump(g) + (f.rose - LEG.ankle - (steps0(WALKS, JOGS, 2, jogs) - LEG.ankle) * much) * keeps : mix(f.rose, LEG.ankle, e) + (f.drops ? 0 : 0.07 * hump(g));
            const y = max(mix(from, to, e) + rises, under(f.x, f.z, w) + LEG.ankle * 0.9);
            f.y += clamp(y - f.y, -11 * dt, 11 * dt);
            f.pitch = goes ? steps(3) * much + (f.from.pitch - steps0(WALKS, JOGS, 3, jogs) * much) * keeps : g < 0.35 ? mix(f.from.pitch, -0.25, smooth(0, 0.35, g)) : mix(-0.25, 0, smooth(0.35, 0.95, g));
            f.yaw = f.from.yaw + spin(w.yaw - (k ? -1 : 1) * (!goes && leans * (k ? -1 : 1) < 0 ? 0.42 : goes ? 0.05 : 0.12) - f.from.yaw) * e;
            // (Who only shifts their feet does it without a sound.)
            if (g >= 1 && !goes) plant(f, k, w, f.drops ? 0.2 : halted < 0.8 ? 0.1 : 0);
          }
          // Turning on the spot they are faster than any foot could follow. What would be left behind, or cross the other
          // leg, is dragged along close under them: a boot that is down turns and skids, one that is up goes round with the knee bent.
          const s = k ? -1 : 1, hy = w.yaw + pose.hips.yaw, hc = cos(hy), hn = sin(hy), lx = f.x - w.x, lz = f.z - w.z, beside = s * (hc * lx - hn * lz), fore = -hn * lx - hc * lz;
          const in2 = (clamp(beside, mix(-0.01, 0.04, hastes), mix(0.19, 0.24, hastes)) - beside) * s * max(hastes, jog), on2 = (clamp(fore, -0.34, 0.3) - fore) * hastes, mx = hc * in2 - hn * on2, mz = -hn * in2 - hc * on2;
          // (Up and down with the ground there, if it is down.)
          const rose = !f.up && hypot(mx, mz) > 1e-4 ? under(f.at.x + mx, f.at.z + mz, w) - under(f.at.x, f.at.z, w) : 0;
          f.x += mx; f.z += mz; if (!f.up) { f.at.x += mx; f.at.z += mz; f.at.y += rose; f.y += rose; }
        });
      }

      // The hips. They sink when a foot takes the weight and rise between two steps of a run; at a walk it is the other way round.
      sinking = (sinking - 130 * sinks * dt) / (1 + 2 * 0.8 * 11.4 * dt + 130 * dt * dt); sinks = clamp(sinks + sinking * dt, -0.34, 0.12);
      // Who ran for a while stands there out of breath, and gets it back.
      winded = free ? winded : clamp(winded + (run > 0.5 ? dt / 7 : -dt / (v < 0.5 ? 4.5 : 9)), 0, 1);
      // What the steps do to hips, chest and arms comes on top of everything else, and at once: that lags behind a little, they must not.
      const h = pose.hips, { chest, head } = pose, arms = pose.arms, play = (by: 1 | -1) => {
        const d = by > 0 ? does : did;
        h.pitch += by * d[3]!; h.yaw += by * d[4]!; h.roll += by * d[5]!; chest.pitch += by * d[6]!; chest.yaw += by * d[7]!; chest.roll += by * d[8]!;
        head.pitch -= by * 0.85 * (d[3]! + d[6]!); head.yaw -= by * 0.8 * (d[4]! + d[7]!); head.roll -= by * 0.8 * (d[5]! + d[8]!);
        arms.forEach((a, k) => { const i = 9 + 4 * k; a.swing += by * d[i]!; a.out += by * d[i + 1]!; a.turn += by * d[i + 2]!; a.bend += by * d[i + 3]!; });
      };
      did.set(does); play(-1);
      plays += clamp(((free || skids ? 0 : go) - plays) * soon(18), -6 * dt, 6 * dt);
      const fades = 1 - soon(11);
      for (let i = 0; i < BODY; i++) {
        const at = i < 13 ? round : round + 0.5, row = i < 13 ? i : i - 4, now = mix(read(WALKS.body, at, row, true), read(JOGS.body, at, row, true), jogs);
        rest0[i] = (anew ? rest0[i]! + plain[i]! - now : rest0[i]!) * fades; plain[i] = now; does[i] = plays * (now + rest0[i]!);
      }
      anew = false;
      const highs = mix(WALK_HIGH, JOG_HIGH, jogs), bobs = does[1]! - plays * highs, breath = sin(time * 1.7 + own * 9) * (1 - winded), gasps = winded * sin(time * 6.9), about = sin(time * 0.37 + own * 5) + 0.5 * sin(time * 0.23 + own * 11);
      // Coming to a stop they sit back against it.
      const stands = 1 - go, faces2 = clamp(-(n * dx + c * dz), 0, 1), halts = free ? 0 : clamp(-push / 9, 0, 1), brakes = halts * faces2, drives = -(n * ax + c * az), aside = c * ax - n * az;
      // Turned round already and still carried on, they dig in with the leg that is out there and drive off it.
      const dug = halts * max(1 - faces2, hastes);
      digs += (dug - digs) * soon(digs < dug ? 24 : 5.5);
      // What they had of a run goes on into the hips and the arms, swings back, and is caught.
      checking += ((brakes * mix(0.3, 0.85, smooth(2, 5, pace)) - checks) * 110 - 2 * 0.42 * 10.5 * checking) * dt; checks += checking * dt;
      let up = mix(0.862, highs, plays) + (0.004 * breath + 0.009 * gasps) * stands + (free ? 0.02 : 0) + sinks - 0.06 * max(0, checks) - 0.17 * digs - 0.1 * wades - 0.13 * slides - 0.012 * abs(eases) - 0.25 * low;
      // Downhill the next foot comes down below them: they go lower before it does, or the leg would be too short for the ground there.
      // (Where it is steep it is the one behind, up on the slope, that has no room.)
      up -= 0.36 * clamp(min(-slants / max(v, 1), 0.75 + slants / max(v, 1)), 0, 0.5) * plays * (1 - low);
      // Which leg has them: from 1, the right one, over to -1.
      const bears2 = !goes ? 0 : cos(2 * PI * (round - down / 2)) * go;
      const sway = free ? 0 : 0.032 * clamp(about, -1, 1) * stands * (1 - 0.7 * abs(eases)) + 0.066 * eases * stands + bears2 * 0.03 * low;
      // Round a bend all of them leans into it, from the feet up: the hips go to the inner side of the way the feet take.
      const into = free ? 0 : clamp(aside * 0.011, -0.15, 0.15) * jog * (1 - hastes);
      h.x -= did[0]!;
      h.x += (sway + into - (skids && heads < -0.2 ? 0.07 * slides * (holds(0) - holds(1)) : 0) - h.x) * soon(8 + 6 * jog) + does[0]!;
      // Who creeps holds their weight over one foot, and then moves it to the next at once.
      if (!w.swims) surges = abs(surges) < 0.001 ? 0 : surges * (1 - soon(12));
      h.z = (0.07 + 0.05 * go * sin(4 * PI * (round - down / 2))) * low + 0.13 * checks + surges + does[2]!;
      // As low as the lower foot needs them.
      if (!free) for (const f of feet) if (!f.up) { const ox = f.at.x - w.x - c * h.x - n * h.z, oz = f.at.z - w.z + n * h.x - c * h.z, flat = hypot(ox, oz) - (ox * dx + oz * dz > 0 ? 0.02 : mix(0.24, 0.32, jog)); up = min(up, max(up - 0.2, f.at.y + LEG.ankle - pose.y - bobs + sqrt(max(0.2, REACH * REACH - max(0, flat) ** 2)))); }
      // (Out of the water they come down onto their legs, they do not drop onto them.)
      high += (up - high) * soon(free ? 14 : mix(up < high ? 45 : 24, 7, w.swims ? 0 : smooth(0.55, 0.95, hauls2)));
      h.high = high + bobs - hangs;

      const hurry = free ? 0 : clamp(drives * 0.021, -0.3 * hastes, 0.3), bank = free ? 0 : clamp(-aside * 0.018, -0.34 - 0.1 * hastes, 0.34 + 0.1 * hastes);
      const to = (now: number, want: number, rate = 14) => now + (want - now) * soon(rate);
      if (w.swims) {
        // Ahead with the breast to the water (`STROKE`); where they do not go, upright and treading.
        const far = smooth(0.3, 1.6, v);
        // (From there they set out with the hands on their way in, where they nearly are.)
        if (far < 0.02) stroke = 0.56;
        const past = stroke;
        stroke += dt * mix(0.55, 0.78, far);
        if (far > 0.3 && Math.floor(stroke + 0.35) !== Math.floor(past + 0.35)) falls.push({ x: w.x + dx * 0.5, y: w.y, z: w.z + dz * 0.5, right: true, hard: 0.6 });
        const at = (i: number) => strokes(stroke % 1, i), heaves = at(9), tread = sin(time * 3.6 + own * 9), by = mix(8, 22, far);
        h.pitch = to(h.pitch, mix(-0.16, -1.5 + 0.2 * heaves, far), mix(5, 9, far)); h.yaw = to(h.yaw, 0); h.roll = to(h.roll, bank); high = to(high, mix(0.71 + 0.02 * sin(time * 3.6 + own * 9 - 1), 1.07 - 0.04 * heaves, far)); h.high = high + bobs;
        chest.pitch = to(chest.pitch, (0.07 + 0.5 * heaves) * far, 12); chest.yaw = to(chest.yaw, 0); chest.roll = to(chest.roll, 0);
        // They look where they go all the while.
        head.pitch = to(head.pitch, mix(0.12, -0.86 * (h.pitch + chest.pitch), far)); head.yaw = to(head.yaw, clamp(looks?.yaw ?? 0, -0.9, 0.9), 6); head.roll = 0;
        surges = to(surges, at(10) * far, 12);
        for (const [k, a] of arms.entries()) {
          // (Treading it the forearms go out and in under the surface, flat, and hold them up.)
          // (No quicker than an arm goes: who runs into the water has them anywhere.)
          const sw = a.swing, bd = a.bend;
          a.swing = sw + clamp(to(sw, mix(0.24 - 0.05 * tread, at(1), far), by) - sw, -13 * dt, 13 * dt); a.out = to(a.out, mix(0.5 + 0.14 * tread, at(2), far), by); a.turn = to(a.turn, mix(0.1 - 0.75 * tread, at(3), far), by); a.bend = bd + clamp(to(bd, mix(1.18 - 0.1 * tread, at(4), far) - does[12 + 4 * k]!, by) - bd, -13 * dt, 13 * dt);
          // From the hips back along the body when they swim, down when they tread water.
          const f = pose.feet[k]!, side = k ? -1 : 1, circle = time * 4.4 + k * PI, p = h.pitch, deep = mix(0.6 + 0.1 * sin(circle), at(5), far), out = mix(0.2 + 0.11 * cos(circle), at(6), far), fore = mix(0.14, at(7), far);
          f.x = to(f.x, side * out, by); f.y = to(f.y, high - cos(p) * deep + sin(p) * -fore, by); f.z = to(f.z, -sin(p) * deep - cos(p) * fore, by); f.pitch = to(f.pitch, p - mix(0.5, at(8), far), by); f.yaw = to(f.yaw, -side * mix(0.55, 0.15 + 2.2 * max(0, at(6) - 0.1), far), 12);
        }
      } else {
        // Down a wall they go side on, leaning back to it with their arms out; or facing it, their hands on it.
        const faces = slides * smooth(0.1, -0.6, heads), down2 = slides - faces, shakes = slides * sin(time * 11 + own * 7) * smooth(0.5, 2, v);
        // Facing it, one palm drags along it until the arm is out straight over them, tears loose, and the other one
        // catches: by how far they went, and no two of them last alike.
        const hauls = faces * smooth(0.5, 1.6, v), was2 = Math.floor(grips);
        grips = slides > 0.01 ? (grips + ((0.5 + 0.6 * hypot(v, vy)) * dt) / grip) % 1000 : 0;
        if (Math.floor(grips) !== was2) grip = 0.7 + 0.75 * (0.5 + 0.5 * sin(Math.floor(grips) * 2.4 + own * 9));
        const drags = grips % 1, tears = hauls * smooth(0.8, 0.95, drags) * (1 - 0.6 * smooth(0.97, 1, drags)), climbs = hauls * (holds(0) - holds(1));
        // They drop a little until it does.
        h.high -= 0.09 * tears;
        // Up a slope they lean into it, down one they hold themselves back.
        const into2 = clamp(slants / max(v, 1), -0.35, 0.6) * (1 - slides) * (1 - low);
        h.pitch = to(h.pitch, -0.24 * into2 - 0.16 * wades + 0.24 * down2 - 0.1 * faces - 0.34 * low - 0.5 * hurry + 0.09 * checks + 0.9 * min(0, sinks) + (w.air ? 0.04 : 0), mix(14, 5, wades));
        // (Out of the water they come round to it, where they swam straight.)
        const comes3 = wades > 0.01 ? soon(mix(90, 9, wades)) : 1;
        h.yaw += (-0.5 * down2 - clamp(spun * 0.08, -0.5, 0.5) + 0.32 * climbs - h.yaw) * comes3; h.roll = to(h.roll, 0.55 * bank - 0.16 * climbs + (0.02 * clamp(about, -1, 1) + 0.085 * eases) * stands);
        chest.pitch = to(chest.pitch, -0.24 * into2 - 0.4 * wades - 0.1 * down2 - 0.12 * faces - (1 - slides) * (0.02 * (1 - plays) + 0.1 * deep * go) - 0.27 * low - 0.6 * hurry - 0.06 * checks + 1.5 * min(0, sinks) - (shoves > 0 ? 0.55 * hops : 0) + (0.014 * breath + 0.05 * gasps - 0.09 * winded) * stands - (w.air ? 0.05 + 0.17 * smooth(0.5, -4, vy) : 0), mix(14, 7, wades));
        chest.yaw += (clamp(spun * 0.105, -0.66, 0.66) + 0.03 * clamp(about, -1, 1) * stands + 0.1 * down2 - 0.14 * climbs - chest.yaw) * comes3; chest.roll = to(chest.roll, 0.45 * bank - (0.6 + 0.65 * abs(eases) * stands) * h.roll * (1 - jog) + 0.34 * climbs, 22);
        // The head keeps level, and looks where they look; left alone, about.
        const seeks = looks ? clamp(abs(spin(looks.yaw)) > 2.4 ? 0 : spin(looks.yaw), -1.15, 1.15) + clamp(spun * 0.16, -0.95, 0.95) : clamp(spun * 0.2, -1.1, 1.1) + 0.35 * clamp(sin(time * 0.31 + own * 7) * 2.2 + sin(time * 0.17 + own * 3), -1, 1) * stands;
        head.yaw = to(head.yaw, clamp(seeks, -1.3, 1.3) * 0.75 - (chest.yaw + h.yaw) * 0.8, mix(7, 16, clamp(abs(spun) / 4, 0, 1))); head.pitch = to(head.pitch, -(h.pitch + chest.pitch) * 0.85 + clamp(looks?.pitch ?? 0, -0.5, 0.5) * 0.6, 9); head.roll = to(head.roll, -(h.roll + chest.roll) * mix(0.6, 0.85, jog), mix(14, 20, jog));
        const on2 = slides > 0.01 ? faces / slides : 0, falls2 = w.air ? smooth(0.5, -5.5, vy) : 0, rises = w.air ? 1 - falls2 : 0;
        // Whoever falls for longer than out of a jump rows with the arms and treads the air, leaning about and looking where to.
        const rows = w.air ? smooth(-7.2, -11, vy) : 0, beats = time * 11.5 + own * 7;
        if (rows > 0) { chest.roll = to(chest.roll, 0.17 * rows * sin(beats * 0.5), 12); h.roll = to(h.roll, -0.13 * rows * sin(beats * 0.5), 12); head.pitch = to(head.pitch, -0.42 * rows, 9); }
        // (Out of a run the arms are bent already: thrown about as much as out of a stand, one would hit them in the face.)
        const calms = 1 - 0.65 * plays;
        for (const [k, a] of arms.entries()) {
          const flies = w.air && shoves <= 0, sw = a.swing, be = a.bend;
          a.swing = flies ? to(a.swing, mix(mix(k === leads ? 0.55 : 1.25, k ? 0.95 : 1.5, hops), mix(k === leads ? -0.4 : 0.55, k ? 0.2 : 0.05, hops), k ? falls2 : mix(falls2, smooth(2.2, -4, vy), hops)) + 1.05 * rows * sin(beats + k * PI), 11) : to(a.swing, mix(0.03 * (1 - plays) + (0.02 * breath - 0.03 * gasps + 0.1 * winded) * stands - 1.2 * min(0, sinks) * (1 - lands) - 0.5 * lands - (shoves > 0 ? 0.9 * hops : 0) + (k ? 0.5 : -0.75) * checks * calms + (k ? 0.34 : 0.16) * low - 0.55 * wades, (k ? -0.35 : 0.55) + (1.1 + 1.45 * hauls * holds(k) - (k ? -0.35 : 0.55)) * on2 + 0.12 * shakes * (k ? -1 : 1), slides), mix(mix(mix(30, 9, lands), 7, smooth(0.6, 0.9, hauls2)), 16, slides));
          a.out = to(a.out, mix(k ? 0.95 : 0.7, 0.35, on2) * slides + 0.1 * shakes + (1 - slides) * (0.13 * (1 - plays) + 0.45 * max(wades, 0.85 * deep) + 0.07 * gasps * stands + 0.42 * rises + (k === leads ? 0.34 : 0.72) * falls2 + rows * (0.45 + 0.5 * cos(beats + k * PI)) - 1.1 * min(0, sinks) + (k ? 0.3 : 0.45) * max(0, checks) + (k ? 0.16 : 0.34) * low), mix(12, 6, lands));
          a.turn = to(a.turn, 0.08 * (1 - plays), 20);
          a.bend = to(a.bend, flies ? mix(1.15, 0.55, falls2) : max(0.08 - does[12 + 4 * k]!, 0.2 * (1 - plays) - 0.95 * hauls * holds(k) - 0.8 * min(0, sinks) + (k ? 0.45 : -0.7) * max(0, checks) * calms + (k ? 0.75 : 0.65) * low + 0.5 * deep * (1 - jog) + 0.55 * hastes * (1 - jog)), mix(24, 7, lands));
          a.swing = sw + clamp(a.swing - sw, -11 * dt, 11 * dt); a.bend = be + clamp(a.bend - be, -10 * dt, 10 * dt);
        }
        if (w.air) {
          // The legs go apart in a jump, the one that was last up before, and reach down for the ground.
          const falling = smooth(2.5, -5, vy), top = exp(-((vy / 3) ** 2)), near2 = vy < -1 ? smooth(0.17, 0.03, max(0, w.y - floor(w.x, w.z)) / -vy) * (1 - rows) : 0;
          for (const [k, f] of pose.feet.entries()) {
            const lead = k === leads, side = k ? -0.11 : 0.11;
            const treads = beats + (k ? 0 : PI);
            f.x = to(f.x, side, 12); 
            // Out of a stand both knees come up, and both feet go down for the ground; out of a run one is thrown ahead and the other heel folds up behind.
            const under3 = mix(mix(lead ? 0.5 : 0.7 - 0.2 * top, lead ? 0.76 : 0.52, falling), mix(0.62, 0.74, falling) - 0.12 * top + (lead ? -0.02 : 0.07), hops), fore3 = mix(mix(lead ? -0.3 : 0.34, lead ? -0.16 : 0.2, falling), mix(-0.13, -0.05, falling) + (lead ? -0.1 : 0.07), hops);
            f.y = to(f.y, mix(high - hangs - mix(under3, 0.62 + 0.16 * cos(treads), rows * falling), lead ? 0.07 : 0.17, near2), mix(12, 26, near2)); f.z = to(f.z, mix(fore3, 0.36 * sin(treads) - 0.06, rows), 12); f.pitch = to(f.pitch, mix(mix(lead ? -0.15 : -0.9, lead ? -0.2 : -0.65, falling), mix(-0.75, -0.25, falling), hops), 12); f.yaw = to(f.yaw, 0, 12);
          }
        }
      }

      play(1);
      feet.forEach((f, k) => {
        const p = pose.feet[k]!;
        if (free) {
          if (shoves > 0 && !f.up && (k !== leads || hops > 0.5)) {
            // The toes that push stay where they are, for as long as the leg reaches.
            const fx = -sin(f.yaw), fz = -cos(f.yaw), hx = w.x + c * (h.x + (k ? -1 : 1) * LEG.apart) + n * h.z, hz = w.z - n * (h.x + (k ? -1 : 1) * LEG.apart) + c * h.z, hy = pose.y + h.high;
            let heel = 0;
            for (; heel < 1.25; heel += 0.05) {
              const back = LEG.ball * (1 - cos(heel)) + LEG.ankle * sin(heel);
              f.x = f.at.x + fx * back; f.z = f.at.z + fz * back; f.y = f.at.y + LEG.ankle * cos(heel) + LEG.ball * sin(heel); f.pitch = -heel;
              if (hypot(f.x - hx, f.y - hy, f.z - hz) <= REACH) break;
            }
            const ox = f.x - w.x, oz = f.z - w.z;
            if (heel < 1.25) { p.x = c * ox - n * oz; p.z = n * ox + c * oz; p.y = f.y - pose.y; p.pitch = f.pitch; p.yaw = spin(f.yaw - w.yaw); return; }
          }
          // What the body does with them is where they are.
          f.x = w.x + c * p.x + n * p.z; f.z = w.z - n * p.x + c * p.z; f.y = pose.y + p.y; f.pitch = p.pitch; f.yaw = w.yaw + p.yaw; f.up = true; f.gone = 0.5;
          return;
        }
        if (!f.up) {
          // It comes down on the heel, and that comes up again when the body is past it, and as far as the leg needs it to.
          // (Whatever else the foot was at before that is gone soon.)
          const steps = goes ? mix(read(WALKS.stands, ((round + k * 0.5) % 1) / down, 0), read(JOGS.stands, ((round + k * 0.5) % 1) / down, 0), jogs) * clamp(sqrt(v / WALKS.speed), 0.4, 1) : 0;
          f.tilt = (f.fresh ? f.pitch - f.slope - steps : f.tilt) * (1 - soon(22)); f.fresh = false;
          const fx = -sin(f.yaw), fz = -cos(f.yaw), hx = w.x + c * (h.x + (k ? -1 : 1) * LEG.apart) + n * h.z, hz = w.z - n * (h.x + (k ? -1 : 1) * LEG.apart) + c * h.z, hy = pose.y + h.high;
          let heel = max(0, -steps - f.tilt);
          const far = () => {
            const back = LEG.ball * (1 - cos(heel)) + LEG.ankle * sin(heel);
            f.x = f.at.x + fx * back; f.z = f.at.z + fz * back; f.y = f.at.y + LEG.ankle * cos(heel) + LEG.ball * sin(heel);
            // One ahead of the body stays flat, and the hips come down to it.
            return (f.x - hx) * fx + (f.z - hz) * fz <= 0 && hypot(f.x - hx, f.y - hy, f.z - hz) > REACH;
          };
          if (far()) {
            do heel += 0.05; while (heel < 1.25 && far());
            // (No higher than it needs to, or it would come up in jerks.)
            for (let by = 0.025; by > 0.002; by /= 2) heel += far() ? by : -by;
            far();
          }
          f.short = hypot(f.x - hx, f.y - hy, f.z - hz) - REACH;
          f.pitch = f.slope + (heel > 0 ? -heel : steps + f.tilt);
        }
        else {
          // On its way it is never farther off than its leg is long, nor is that quite straight: a knee would snap as it bends.
          const hx = w.x + c * (h.x + (k ? -1 : 1) * LEG.apart) + n * h.z, hz = w.z - n * (h.x + (k ? -1 : 1) * LEG.apart) + c * h.z, hy = pose.y + h.high;
          // And it stays well under the hip: down a steep slope the one behind is soon as high as that, and on its way past would fling the knee about.
          const over = f.y - (hy - 0.38); if (over > 0) f.y = hy - 0.38 + 0.1 * (1 - exp(-over / 0.1));
          const off = hypot(f.x - hx, f.y - hy, f.z - hz);
          if (off > REACH - 0.05) { const by = (REACH - 0.05 * exp(-(off - REACH + 0.05) / 0.05)) / off; f.x = hx + (f.x - hx) * by; f.y = hy + (f.y - hy) * by; f.z = hz + (f.z - hz) * by; }
        }
        const ox = f.x - w.x, oz = f.z - w.z;
        p.x = c * ox - n * oz; p.z = n * ox + c * oz; p.y = f.y - pose.y; p.pitch = f.pitch; p.yaw = spin(f.yaw - w.yaw);
        // The legs that trailed behind them in the water come in under them, not there at once, and low: a foot that came by the hip would fling its knee about.
        const t = trails[k]!;
        if (comes) for (const i of FEET) t[i] -= p[i];
        if (trail > 0.01) { const floor2 = min(p.y, p.y + t.y); for (const i of FEET) p[i] += t[i] * trail; p.y = max(floor2, p.y - 1.5 * trail * (1 - trail)); }
      });
      // Whatever became of the ground under them, a leg goes no quicker than a leg does: over the edge of a rock a boot
      // that is at once half a metre lower gets there in a few pictures, not in one.
      pose.feet.forEach((p, k) => {
        const was = shown[k]!, x = p.x - was.x, y = p.y - pose.hips.high - was.y, z = p.z - was.z, far = hypot(x, y, z), most = 13 * dt;
        if (far > most) { p.x = was.x + (x * most) / far; p.y = was.y + pose.hips.high + (y * most) / far; p.z = was.z + (z * most) / far; }
        was.x = p.x; was.y = p.y - pose.hips.high; was.z = p.z;
      });
      return pose;
    },
  };
}
export type Gait = ReturnType<typeof createGait>;
