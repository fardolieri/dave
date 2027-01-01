// How a wayfarer of GLOAM carries themself. A foot that is down stays where it is while the body goes over it, and the
// other one is on its way to where the body will be: nothing here slides. Hips, shoulders and arms follow from where the
// feet are, so they start, stop and turn with them. In numbers only; client/gloamfolk.ts hangs the parts on them.
import { mix, smooth } from './gloam';

const { PI, sin, cos, min, max, hypot, sqrt, exp, atan2, abs } = Math;
const clamp = (v: number, a: number, b: number) => min(b, max(a, v));
const spin = (a: number) => a - Math.round(a / (2 * PI)) * 2 * PI;

/** Metres of a wayfarer: how high the legs hang, how far apart, thigh and shin, the ankle over the sole and the ball of the foot before it. */
export const LEG = { high: 0.88, apart: 0.095, thigh: 0.42, shin: 0.38, ankle: 0.08, ball: 0.12 } as const;
const REACH = LEG.thigh + LEG.shin - 0.004;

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
  /** On its way: from where, since when in its round, and how much of the way is behind it. */
  up: boolean; from: Ankle; since: number; last: number; gone: number;
  /** While it is down: where, flat. */
  at: { x: number; y: number; z: number }; slope: number;
  /** By how much its leg is too short for it there. */
  short: number;
};
/** How long two steps are at a speed, and how much of that a foot is down. */
const strideOf = (v: number) => 0.7 + 0.52 * v - 0.008 * v * v;
const downOf = (v: number) => mix(0.6, 0.33, smooth(1.2, 3, v)) - 0.08 * smooth(3.6, 7, v);
/** From 0 up to 1, soon, and back to 0. */
const hump = (q: number) => 2.35 * q ** 0.85 * (1 - q) ** 1.25;

/** `floor`: how high the ground is at a spot. `own`: any number, so that no two stand about alike. */
export function createGait(floor: (x: number, z: number) => number, own = 0) {
  const ankle = (): Ankle => ({ x: 0, y: 0, z: 0, pitch: 0, yaw: 0 });
  const foot = (): Foot => ({ ...ankle(), up: false, from: ankle(), since: 0, last: 0, gone: 1, at: { x: 0, y: 0, z: 0 }, slope: 0, short: 0 });
  const feet: [Foot, Foot] = [foot(), foot()];
  const pose: Pose = {
    y: 0, hips: { x: 0, high: LEG.high, z: 0, pitch: 0, yaw: 0, roll: 0 }, chest: { pitch: 0, yaw: 0, roll: 0 }, head: { pitch: 0, yaw: 0, roll: 0 },
    feet: [ankle(), ankle()], arms: [{ swing: 0, out: 0, turn: 0, bend: 0 }, { swing: 0, out: 0, turn: 0, bend: 0 }],
  };
  const falls: Fall[] = [];
  let known = false, px = 0, py = 0, pz = 0, pyaw = 0, vx = 0, vz = 0, vy = 0, push = 0, spun = 0, ax = 0, az = 0, digs = 0, leads = 0, grips = 0, grip = 1, winded = 0, hauls2 = 0, deep = 0;
  let round = 0, goes = false, flew = false, fell = 0, sinks = 0, sinking = 0, split = 0, high: number = LEG.high, stroke = 0, slides = 0, slid = false, scrapes = 0, heads = 1, low = 0, pace = 0, checks = 0, checking = 0;
  /** Who stands about has their weight on one leg, the other put out: for how long they stood, on which (1 the right, 0 both), how nearly, and until when. */
  let stood = 0, leans = 0, eases = 0, until = 0;
  /** Where the feet are from the body while they slide. */
  const skates = [{ x: 0, z: 0 }, { x: 0, z: 0 }];
  /** How far the feet are still behind when they come out of the water. */
  const trails = [ankle(), ankle()];
  let swam = false, trail = 0;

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
    f.slope = clamp(atan2(a - b, 0.2), -0.6, 0.6);
    if (hard > 0) falls.push({ x: f.x, y, z: f.z, right: k === 0, lands, hard: hard * (1 - 0.7 * low) });
  };
  const lift = (f: Foot, since: number) => { f.up = true; f.gone = f.short = 0; f.since = since; Object.assign(f.from, { x: f.x, y: f.y, z: f.z, pitch: f.pitch, yaw: f.yaw }); };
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
    shift(x: number, y: number, z: number): void { px += x; py += y; pz += z; pose.y += y; for (const f of feet) for (const p of [f, f.at, f.from]) { p.x += x; p.y += y; p.z += z; } },
    /** On to where they are now. `looks`: which way they look, from the way they stand, and how far up. */
    go(w: Goer, dt: number, time: number, looks: { yaw: number; pitch: number } | null = null): Pose {
      falls.length = 0;
      if (!known || hypot(w.x - px, w.z - pz) > 2.5 || abs(w.y - py) > 4) {
        known = true; px = w.x; py = pose.y = w.y; pz = w.z; pyaw = w.yaw; vx = vz = vy = push = spun = ax = az = digs = winded = hauls2 = deep = sinks = sinking = split = fell = slides = stood = leans = eases = pace = checks = checking = 0; flew = slid = swam = false; trail = 0;
        stand(w);
      }
      dt = max(dt, 1e-4);
      const soon = (rate: number) => 1 - exp(-rate * dt);
      const was = hypot(vx, vz), ox = vx, oz = vz;
      vx += ((w.x - px) / dt - vx) * soon(22); vz += ((w.z - pz) / dt - vz) * soon(22); vy = (w.y - py) / dt;
      const v = hypot(vx, vz), turned = spin(w.yaw - pyaw);
      push += (clamp((v - was) / dt, -14, 14) - push) * soon(9);
      // What drives them, whichever way they look: they lean into it. To their right and ahead of them below.
      ax += (clamp((vx - ox) / dt, -20, 20) - ax) * soon(11); az += (clamp((vz - oz) / dt, -20, 20) - az) * soon(11);
      spun += (clamp(turned / dt, -7, 7) - spun) * soon(9);
      px = w.x; py = w.y; pz = w.z; pyaw = w.yaw;
      // Whoever brakes does it in the long steps they were at, not in ever smaller ones, and as quick ones: what is up
      // comes down in time, farther ahead of them than before.
      pace += (v - pace) * soon(v > pace ? 22 : 5);
      const rolls = max(v, 0.8 * pace);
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
      // A step or a kerb is taken by the legs, not by the whole body at once.
      pose.y = free || abs(w.y - pose.y) > 1 ? w.y : pose.y + (w.y - pose.y) * soon(15);
      const jog = smooth(1.3, 2.8, v), run = smooth(3.6, 7, v), go = smooth(0.25, 1.3, v), long = strideOf(pace) * (1 - 0.1 * low) * (1 - 0.34 * max(wades, 0.7 * deep)), down = downOf(v), ahead = down * long * mix(0.4, 0.26, jog);
      const c = cos(w.yaw), n = sin(w.yaw), dx = v > 0.1 ? vx / v : -n, dz = v > 0.1 ? vz / v : -c;

      // Into a jump goes the leg that was on its way, or the other one next time.
      if (free) { if (!flew) leads = feet[0].up === feet[1].up ? 1 - leads : feet[0].up ? 0 : 1; fell = max(0, -vy); goes = false; }
      else if (flew) {
        // Down again: both feet stay where they touch, and the knees take it.
        sinking -= min(11, fell) * mix(0.95, 0.5, smooth(2, 6, v));
        feet.forEach((f, k) => plant(f, k, w, clamp(0.35 + fell / 9, 0, 1), true));
      }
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
      if (!free && !skids) {
        if (!goes && v > 0.35) {
          // The foot that is up, or else the one farther behind, goes first.
          goes = true; pace = v;
          const behind = (f: Foot) => (f.x - w.x) * dx + (f.z - w.z) * dz, k = feet[0].up ? 0 : feet[1].up ? 1 : behind(feet[0]) < behind(feet[1]) ? 0 : 1, f = feet[k]!;
          round = (f.up ? mix(down, 1, 0.4 * f.gone) : 0.5) - k * 0.5 + 1;
          // One already on its way sets out again from there.
          feet.forEach((o, i) => { if (o.up) { const q = (round + i * 0.5) % 1; lift(o, q); o.last = q; } });
        } else if (goes && v < 0.2) { goes = false; for (const f of feet) if (f.up) lift(f, 0); }
        if (goes) round = (round + (rolls * dt) / long) % 1;
        feet.forEach((f, k) => {
          const q = (round + k * 0.5) % 1;
          if (goes) {
            // A new round begins with it down. It may have been lifted before its time, where it was left behind in a sharp turn.
            if (f.up && q < f.last - 0.5) { f.gone = 1; plant(f, k, w, 0.3 + 0.7 * run); }
            else if (!f.up && (q >= down || (f.short > 0.06 && (f.at.x - w.x) * dx + (f.at.z - w.z) * dz < 0.15) || left(f, w, dx, dz))) lift(f, q);
          } else if (!f.up && !feet[1 - k]!.up) {
            // Standing, one foot after the other comes under the body.
            rest(k, w, near);
            const off = hypot(f.x - near.x, f.z - near.z), other = feet[1 - k]!;
            rest(1 - k, w, near);
            // The leg that has the weight stays; the one that is to have it comes first.
            const bears = eases * (k ? -1 : 1), due = leans * (k ? -1 : 1);
            if (leans ? off > 0.05 && bears < 0.3 && (due > 0 || eases * leans > 0.5) : (off > 0.13 || abs(spin(w.yaw - f.yaw)) > 0.55) && off >= hypot(other.x - near.x, other.z - near.z) - 1e-6) lift(f, 0);
          }
          f.last = q;
          if (f.up) {
            // (Who sneaks has it over its spot early and sets it down after a moment.)
            f.gone = goes ? max(f.gone, clamp((q - f.since) / (1 - f.since), 0, 1)) : min(1, f.gone + dt / 0.27);
            // At a run it leaves the ground slowly and comes down still going forward, or it would reach out far too much on either side.
            const g = f.gone, e = mix(g * g * (3 - 2 * g), smooth(0, 0.78, g), low) + (goes ? jog * (0.35 * g * (1 - g) ** 2 - 0.4 * g * g * (1 - g)) : 0), till = goes ? ((1 - q) * long) / max(rolls, 0.3) : 0, side = (k ? -1 : 1) * (mix(0.1, 0.06, jog) + 0.035 * low);
            if (goes) { near.x = w.x + clamp(vx * till, -2.5, 2.5) + dx * ahead - dz * side; near.z = w.z + clamp(vz * till, -2.5, 2.5) + dz * ahead + dx * side; } else rest(k, w, near);
            f.x = mix(f.from.x, near.x, e); f.z = mix(f.from.z, near.z, e);
            const to = under(near.x, near.z, w) + LEG.ankle, high = goes ? mix(0.09, 0.27, jog) + 0.15 * run + 0.07 * low + 0.2 * deep : 0.07;
            const y = max(mix(f.from.y, to, e) + high * hump(g), under(f.x, f.z, w) + LEG.ankle * 0.9);
            f.y += clamp(y - f.y, -11 * dt, 11 * dt);
            const drop = goes ? mix(0.45, 1.05, jog) + 0.25 * run : 0.25, lands = goes ? mix(0.32, 0.12, jog) : 0;
            f.pitch = g < 0.35 ? mix(f.from.pitch, -drop, smooth(0, 0.35, g)) : mix(-drop, lands, smooth(0.35, 0.95, g));
            f.yaw = f.from.yaw + spin(w.yaw - (k ? -1 : 1) * (!goes && leans * (k ? -1 : 1) < 0 ? 0.42 : 0.1) * (1 - jog) - f.from.yaw) * e;
            if (g >= 1 && !goes) plant(f, k, w, 0.15);
          }
        });
      }

      // The hips. They sink when a foot takes the weight and rise between two steps of a run; at a walk it is the other way round.
      sinking += (-sinks * 130 - 2 * 0.8 * 11.4 * sinking) * dt; sinks = clamp(sinks + sinking * dt, -0.34, 0.12);
      // Who ran for a while stands there out of breath, and gets it back.
      winded = free ? winded : clamp(winded + (run > 0.5 ? dt / 7 : -dt / (v < 0.5 ? 4.5 : 9)), 0, 1);
      // (They follow it a moment late, `high` below: so it goes ahead, or they would still be on their way up when a foot comes down, and meet the ground on a stiff leg.)
      const beat = cos(4 * PI * (round + 0.034 * rolls / long - down / 2)), breath = sin(time * 1.7 + own * 9) * (1 - winded), gasps = winded * sin(time * 6.9), about = sin(time * 0.37 + own * 5) + 0.5 * sin(time * 0.23 + own * 11);
      // Coming to a stop they sit back against it.
      const stands = 1 - go, faces2 = clamp(-(n * dx + c * dz), 0, 1), halts = free ? 0 : clamp(-push / 9, 0, 1), brakes = halts * faces2, drives = -(n * ax + c * az), aside = c * ax - n * az;
      // Turned round already and still carried on, they dig in with the leg that is out there and drive off it.
      digs += (halts * (1 - faces2) - digs) * soon(digs < halts * (1 - faces2) ? 20 : 5.5);
      // What they had of a run goes on into the hips and the arms, swings back, and is caught.
      checking += ((brakes * mix(0.3, 0.85, smooth(2, 5, pace)) - checks) * 110 - 2 * 0.42 * 10.5 * checking) * dt; checks += checking * dt;
      let up = 0.862 - 0.02 * jog - 0.01 * run - mix(-0.018, 0.042, jog) * beat * go + (0.004 * breath + 0.009 * gasps) * stands + (free ? 0.02 : 0) + sinks - 0.085 * max(0, checks) - 0.17 * digs - 0.1 * wades - 0.13 * slides - 0.012 * abs(eases) - 0.25 * low;
      const sway = free ? 0 : 0.032 * clamp(about, -1, 1) * stands * (1 - 0.7 * abs(eases)) + 0.066 * eases * stands + (feet[0].up === feet[1].up ? 0 : feet[0].up ? -1 : 1) * (mix(0.03, 0.034, jog) + 0.03 * low) * go;
      const h = pose.hips;
      h.x += (sway - (skids && heads < -0.2 ? 0.07 * slides * (holds(0) - holds(1)) : 0) - h.x) * soon(8 + 6 * jog);
      // Who creeps holds their weight over one foot, and then moves it to the next at once.
      h.z = (0.07 + 0.05 * go * sin(4 * PI * (round - down / 2))) * low + 0.13 * checks;
      // As low as the lower foot needs them.
      if (!free) for (const f of feet) if (!f.up) { const ox = f.at.x - w.x - c * h.x - n * h.z, oz = f.at.z - w.z + n * h.x - c * h.z, flat = hypot(ox, oz) - (ox * dx + oz * dz > 0 ? 0.02 : 0.15 + 0.17 * jog); up = min(up, max(up - 0.2, f.at.y + LEG.ankle - pose.y + sqrt(max(0.2, REACH * REACH - max(0, flat) ** 2)))); }
      high += (up - high) * soon(free ? 14 : up < high ? 45 : 24);
      h.high = high;

      const target = clamp(((feet[1].x - feet[0].x) * dx + (feet[1].z - feet[0].z) * dz) / (0.4 * long + 0.1), -1, 1) * go;
      split += ((free ? 0 : target) - split) * soon(24);
      const hurry = free ? 0 : clamp(drives * 0.021, 0, 0.3), bank = free ? 0 : clamp(-aside * 0.018, -0.34, 0.34);
      const to = (now: number, want: number, rate = 14) => now + (want - now) * soon(rate);
      const { chest, head } = pose, arms = pose.arms;
      if (w.swims) {
        // With the arms ahead, out and back under the chest, and the legs after them; where they do not go, upright and treading.
        const far = smooth(0.3, 1.6, v);
        const past = stroke;
        stroke += dt * mix(0.55, 0.82, far);
        if (far > 0.3 && Math.floor(stroke + 0.35) !== Math.floor(past + 0.35)) falls.push({ x: w.x + dx * 0.5, y: w.y, z: w.z + dz * 0.5, right: true, hard: 0.6 });
        const t = stroke % 1, pull = smooth(0.12, 0.5, t) * (1 - smooth(0.62, 0.95, t)), under2 = smooth(0.34, 0.58, t) * (1 - smooth(0.66, 0.92, t)), kick = smooth(0.42, 0.66, t) * (1 - smooth(0.66, 0.86, t));
        h.pitch = to(h.pitch, mix(-0.22, -1.22 + 0.2 * under2, far), 5); h.yaw = to(h.yaw, 0); h.roll = to(h.roll, bank); h.high = high = to(high, 0.86);
        chest.pitch = to(chest.pitch, 0.14 * far + 0.2 * under2 * far); chest.yaw = to(chest.yaw, 0); chest.roll = to(chest.roll, 0);
        head.pitch = to(head.pitch, mix(0.12, 0.86, far)); head.yaw = to(head.yaw, clamp(looks?.yaw ?? 0, -0.9, 0.9), 6); head.roll = 0;
        const tread = sin(time * 4.2 + own);
        for (const [k, a] of arms.entries()) {
          a.swing = to(a.swing, mix(0.75 + 0.12 * tread, 2.75 - 1.5 * under2, far)); a.out = to(a.out, mix(0.75 + 0.35 * tread, 0.1 + 1.15 * pull * (1 - 0.7 * under2), far)); a.turn = to(a.turn, mix(0.5, 0.2 + 0.6 * under2, far)); a.bend = to(a.bend, mix(0.7 - 0.2 * tread, 0.12 + 1.7 * under2, far));
          // From the hips back along the body when they swim, down when they tread water.
          const f = pose.feet[k]!, side = k ? -1 : 1, circle = time * 4.4 + k * PI, p = h.pitch, deep = mix(0.62 + 0.07 * sin(circle), 0.82 - 0.42 * kick, far), out = mix(0.17 + 0.08 * cos(circle), 0.1 + 0.2 * kick, far), fore = mix(0.14, 0.02 + 0.12 * kick, far);
          f.x = to(f.x, side * out, 11); f.y = to(f.y, high - cos(p) * deep + sin(p) * -fore, 11); f.z = to(f.z, -sin(p) * deep - cos(p) * fore, 11); f.pitch = to(f.pitch, p - mix(0.5, 1, far), 8); f.yaw = to(f.yaw, -side * 0.25, 8);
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
        h.pitch = to(h.pitch, -0.16 * wades + 0.24 * down2 - 0.1 * faces - (1 - slides) * (0.03 * go + 0.05 * jog + 0.09 * run) - 0.34 * low - 0.5 * hurry + 0.2 * checks + 0.9 * min(0, sinks) + (w.air ? 0.04 : 0), mix(14, 5, wades));
        h.yaw = -split * (mix(0.1, 0.2, jog) + 0.05 * run) - 0.5 * down2 - clamp(spun * 0.08, -0.5, 0.5) + 0.32 * climbs; h.roll = to(h.roll, 0.55 * bank - 0.16 * climbs + (feet[0].up === feet[1].up ? 0 : feet[0].up ? -1 : 1) * 0.045 * go + (0.02 * clamp(about, -1, 1) + 0.085 * eases) * stands);
        chest.pitch = to(chest.pitch, -0.4 * wades - 0.1 * down2 - 0.12 * faces - (1 - slides) * (0.02 + 0.07 * jog + 0.08 * run + 0.1 * deep * go) - 0.52 * low - 0.6 * hurry + 0.08 * checks + 0.7 * min(0, sinks) + (0.014 * breath + 0.05 * gasps - 0.09 * winded) * stands - (w.air ? 0.05 + 0.17 * smooth(0.5, -4, vy) : 0), mix(14, 7, wades));
        chest.yaw = split * (mix(0.24, 0.52, jog) + 0.12 * run) + clamp(spun * 0.105, -0.66, 0.66) + 0.03 * clamp(about, -1, 1) * stands + 0.1 * down2 - 0.14 * climbs; chest.roll = to(chest.roll, 0.45 * bank - (0.6 + 0.65 * abs(eases) * stands) * h.roll * (1 - jog) + 0.15 * split * jog + 0.34 * climbs, 22);
        // The head keeps level, and looks where they look; left alone, about.
        const seeks = looks ? clamp(abs(spin(looks.yaw)) > 2.4 ? 0 : spin(looks.yaw), -1.15, 1.15) + clamp(spun * 0.16, -0.95, 0.95) : clamp(spun * 0.2, -1.1, 1.1) + 0.35 * clamp(sin(time * 0.31 + own * 7) * 2.2 + sin(time * 0.17 + own * 3), -1, 1) * stands;
        head.yaw = to(head.yaw, clamp(seeks, -1.3, 1.3) * 0.75 - (chest.yaw + h.yaw) * 0.8, mix(7, 16, clamp(abs(spun) / 4, 0, 1))); head.pitch = to(head.pitch, -(h.pitch + chest.pitch) * 0.85 + clamp(looks?.pitch ?? 0, -0.5, 0.5) * 0.6, 9); head.roll = to(head.roll, -(h.roll + chest.roll) * 0.6);
        const on2 = slides > 0.01 ? faces / slides : 0, falls2 = w.air ? smooth(0.5, -5.5, vy) : 0, rises = w.air ? 1 - falls2 : 0;
        // Whoever falls for longer than out of a jump rows with the arms and treads the air, leaning about and looking where to.
        const rows = w.air ? smooth(-7.2, -11, vy) : 0, beats = time * 11.5 + own * 7;
        if (rows > 0) { chest.roll = to(chest.roll, 0.17 * rows * sin(beats * 0.5), 12); h.roll = to(h.roll, -0.13 * rows * sin(beats * 0.5), 12); head.pitch = to(head.pitch, -0.42 * rows, 9); }
        for (const [k, a] of arms.entries()) {
          const ahead2 = (k ? -1 : 1) * split, far = mix(0.42, 0.95, jog) + 0.12 * run;
          a.swing = w.air ? to(a.swing, mix(k === leads ? 0.55 : 1.25, k === leads ? -0.4 : 0.55, falls2) + 1.05 * rows * sin(beats + k * PI), 11) : to(a.swing, mix(ahead2 * far * (ahead2 < 0 ? 0.9 : 0.95) - 0.3 * jog - 0.1 * run + 0.03 + (0.02 * breath - 0.03 * gasps + 0.1 * winded) * stands - 1.2 * min(0, sinks) + (k ? 0.5 : -0.75) * checks + ((k ? 0.5 : 0.2) + 0.5 * ahead2) * low - 0.55 * wades, (k ? -0.35 : 0.55) + (1.1 + 1.45 * hauls * holds(k) - (k ? -0.35 : 0.55)) * on2 + 0.12 * shakes * (k ? -1 : 1), slides), mix(mix(30, 7, smooth(0.6, 0.9, hauls2)), 16, slides));
          a.out = to(a.out, mix(k ? 0.95 : 0.7, 0.35, on2) * slides + 0.1 * shakes + (1 - slides) * (0.13 + 0.45 * max(wades, 0.85 * deep) + 0.07 * gasps * stands + 0.28 * jog + 0.1 * run + 0.22 * jog * max(0, -ahead2) + 0.42 * rises + (k === leads ? 0.34 : 0.72) * falls2 + rows * (0.45 + 0.5 * cos(beats + k * PI)) - 1.1 * min(0, sinks) + (k ? 0.3 : 0.45) * max(0, checks) + (k ? 0.16 : 0.34) * low), 12);
          a.turn = to(a.turn, 0.08 + 0.14 * jog + 0.08 * run + 0.5 * jog * ahead2, 20);
          a.bend = to(a.bend, w.air ? mix(1.15, 0.55, falls2) : max(0.08, 0.2 + 1.3 * jog + 0.16 * run + (0.16 + 0.44 * jog) * ahead2 * go - 0.95 * hauls * holds(k) - 0.8 * min(0, sinks) + (k ? 0.45 : -0.7) * max(0, checks) + (k ? 0.75 : 0.65) * low + 0.5 * deep * (1 - jog)), 24);
        }
        if (w.air) {
          // The legs go apart in a jump, the one that was last up before, and reach down for the ground.
          const falling = smooth(2.5, -5, vy);
          for (const [k, f] of pose.feet.entries()) {
            const lead = k === leads, side = k ? -0.11 : 0.11;
            const treads = beats + (k ? 0 : PI);
            f.x = to(f.x, side, 12); f.y = to(f.y, high - mix(lead ? 0.5 : 0.7, mix(lead ? 0.74 : 0.58, 0.62 + 0.16 * cos(treads), rows), falling), 12); f.z = to(f.z, mix(mix(lead ? -0.3 : 0.34, lead ? -0.2 : 0.1, falling), 0.36 * sin(treads) - 0.06, rows), 12); f.pitch = to(f.pitch, mix(lead ? -0.15 : -0.9, lead ? -0.2 : -0.65, falling), 12); f.yaw = to(f.yaw, 0, 12);
          }
        }
      }

      feet.forEach((f, k) => {
        const p = pose.feet[k]!;
        if (free) {
          // What the body does with them is where they are.
          f.x = w.x + c * p.x + n * p.z; f.z = w.z - n * p.x + c * p.z; f.y = pose.y + p.y; f.pitch = p.pitch; f.yaw = w.yaw + p.yaw; f.up = true; f.gone = 0.5;
          return;
        }
        if (!f.up) {
          // The heel comes up when the body is past it, and as far as the leg needs it to.
          const q = goes ? ((round + k * 0.5) % 1) / down : 0, lean = f.pitch > f.slope ? f.pitch - (f.pitch - f.slope) * soon(22) : f.slope;
          const fx = -sin(f.yaw), fz = -cos(f.yaw), hx = w.x + c * (h.x + (k ? -1 : 1) * LEG.apart) + n * h.z, hz = w.z - n * (h.x + (k ? -1 : 1) * LEG.apart) + c * h.z, hy = pose.y + high;
          let heel = goes ? mix(0.35, 0.6, jog) * smooth(0.5, 1, q) : 0;
          for (let i = 0; i < 30; i++) {
            const back = LEG.ball * (1 - cos(heel)) + LEG.ankle * sin(heel);
            f.x = f.at.x + fx * back; f.z = f.at.z + fz * back; f.y = f.at.y + LEG.ankle * cos(heel) + LEG.ball * sin(heel);
            // One ahead of the body stays flat, and the hips come down to it.
            if (heel >= 1.25 || (f.x - hx) * fx + (f.z - hz) * fz > 0 || hypot(f.x - hx, f.y - hy, f.z - hz) <= REACH) break;
            heel += 0.05;
          }
          f.short = hypot(f.x - hx, f.y - hy, f.z - hz) - REACH;
          f.pitch = heel > 0 ? min(lean, f.slope) - heel : lean;
        }
        else {
          // On its way it is never farther off than its leg is long.
          const hx = w.x + c * (h.x + (k ? -1 : 1) * LEG.apart) + n * h.z, hz = w.z - n * (h.x + (k ? -1 : 1) * LEG.apart) + c * h.z, hy = pose.y + high, off = hypot(f.x - hx, f.y - hy, f.z - hz);
          if (off > REACH) { const by = REACH / off; f.x = hx + (f.x - hx) * by; f.y = hy + (f.y - hy) * by; f.z = hz + (f.z - hz) * by; }
        }
        const ox = f.x - w.x, oz = f.z - w.z;
        p.x = c * ox - n * oz; p.z = n * ox + c * oz; p.y = f.y - pose.y; p.pitch = f.pitch; p.yaw = spin(f.yaw - w.yaw);
        // The legs that trailed behind them in the water come in under them, not there at once, and low: a foot that came by the hip would fling its knee about.
        const t = trails[k]!;
        if (comes) for (const i of FEET) t[i] -= p[i];
        if (trail > 0.01) { const floor2 = min(p.y, p.y + t.y); for (const i of FEET) p[i] += t[i] * trail; p.y = max(floor2, p.y - 1.5 * trail * (1 - trail)); }
      });
      return pose;
    },
  };
}
export type Gait = ReturnType<typeof createGait>;
