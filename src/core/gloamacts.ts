// What a wayfarer of GLOAM does with arms and legs where they stand: wave, cheer, dance. Laid over how they carry
// themself anyway (core/gloamgait.ts), as far as `much` says, so that it comes and goes softly. Sitting down is a place
// one takes, in client/gloamfolk.ts.
import { mix, smooth, type Does } from './gloam';
import { SWING } from './gloamfell';
import { LEG, type Arm, type Pose } from './gloamgait';

const { PI, sin, cos, max, abs } = Math;
/** Beats of a dance in a second. It goes by the clock, not by who began when: all who dance do it in step. */
export const BEAT = 2.1;
const arm = (a: Arm, much: number, swing: number, out: number, turn: number, bend: number): void => { a.swing = mix(a.swing, swing, much); a.out = mix(a.out, out, much); a.turn = mix(a.turn, turn, much); a.bend = mix(a.bend, bend, much); };

/** `since`: seconds since they began. `time`: everyone's. `rests`: only what the upper body does, the legs are folded or on a boat. Tells how far they are off the ground, how far round they turned (whoever draws it lets that go softly too), how high a lamp is held up, and which beat this is, a foot coming down with each. */
export function act(what: Does, p: Pose, much: number, since: number, time: number, rests: boolean, out: { lift: number; yaw: number; lamp: number; beat: number }): void {
  out.lift = out.yaw = out.lamp = out.beat = 0;
  if (what === 'wave') {
    // The elbow out at the shoulder's height, the forearm up, and from there to and fro; the body leans away from it.
    const to = sin(since * 11.5), swell = smooth(0.1, 0.4, since);
    arm(p.arms[0], much, 0.34, 1.92 + 0.06 * to, -1.42, 1.05 + 0.46 * to * swell);
    p.chest.roll += much * (0.09 + 0.02 * to); p.chest.pitch += much * 0.05; p.head.roll -= much * 0.06; p.hips.x -= rests ? 0 : much * 0.03;
  } else if (what === 'cheer') {
    // Down into the knees and up off the ground, three times, the fists going up with it.
    const q = (since * 1.25) % 1, down = smooth(0, 0.22, q) * (1 - smooth(0.22, 0.4, q)), air = max(0, sin(PI * (q - 0.36) / 0.5)) * (q > 0.36 && q < 0.86 ? 1 : 0), up = smooth(0.24, 0.44, q) * (1 - smooth(0.8, 1, q));
    for (const a of p.arms) arm(a, much, mix(0.5, 0.15, up), mix(1.5, 2.34, up), -1.2, mix(1.75, 0.3, up));
    p.chest.pitch += much * mix(-0.12 * down, 0.14, up); p.head.pitch += much * 0.2 * up; out.lamp = much * (0.5 + 0.5 * up);
    if (!rests) {
      out.beat = Math.floor(since * 1.25 + 0.14);
      out.lift = much * 0.17 * air;
      p.hips.high -= much * (0.02 + 0.15 * down);
      for (const f of p.feet) { f.pitch = mix(f.pitch, -0.55 * air, much); f.y += much * 0.05 * smooth(0, 1, air); }
    }
  } else if (what === 'dance') {
    // A round of sixteen beats: a hop on every one, the free foot kicked out before, hands on the hips; in its last four
    // once around with the arms up.
    const b = time * BEAT, n = Math.floor(b), q = b - n, k = n & 1, of16 = n & 15, whirl = smooth(0, 1, (of16 + q - 11.6) / 0.6) * (1 - smooth(0, 1, (of16 + q - 15.5) / 0.5)), hop = sin(PI * q), s = k ? -1 : 1;
    const high = mix(0.03 * sin(b * PI), 0.1 * s * hop, 0.6);
    for (const i of [0, 1] as const) {
      const a = p.arms[i], side = i ? -1 : 1;
      arm(a, much, mix(-0.28, 0.2, whirl), mix(0.86, 2.25, whirl) + 0.05 * hop - 0.04 * side * s, mix(1.62, -1.15, whirl), mix(1.72, 0.75, whirl) + 0.05 * hop);
    }
    p.chest.roll += much * (rests ? 0.1 : 0.055) * s * hop; p.chest.yaw += much * 0.16 * s * hop * (1 - whirl); p.head.roll -= much * 0.07 * s * hop; p.head.pitch += much * 0.05; out.lamp = much * 0.5 * whirl;
    if (rests) return;
    out.beat = n;
    out.lift = much * 0.055 * hop;
    p.hips.high += much * (-0.035 - 0.035 * cos(2 * PI * q)); p.hips.x = mix(p.hips.x, -0.05 * s * hop, much); p.hips.roll += much * high;
    // Round in hops of a quarter, each while they are off the ground.
    // Who came in late for that waits for the next.
    const turns = of16 - 12 + smooth(0.12, 0.88, q); out.yaw = of16 < 12 || since * BEAT < of16 - 12 + q ? 0 : (turns / 4) * 2 * PI;
    p.feet.forEach((f, i) => {
      const side = i ? -1 : 1, free = i === k, kick = free ? hop : 0, small = 1 - 0.55 * whirl;
      f.x = mix(f.x, side * (0.115 - 0.05 * kick), much);
      f.z = mix(f.z, -0.02 - 0.44 * kick * small, much);
      f.y += much * 0.24 * kick * small;
      f.pitch = mix(f.pitch, free ? 0.1 * kick - 0.25 * abs(sin(2 * PI * q)) * (1 - kick) : -0.3 * hop, much);
      f.yaw = mix(f.yaw, -side * 0.2, much);
    });
  }
}

/** One way of holding an axe: the trunk and the left arm, and, from between the feet (right x, up y, back z), the right hand, which way the haft goes on from it, which way the edge looks, and where the elbow is. */
type Hold = { chest: [number, number, number]; hips: [number, number, number, number]; left: [number, number, number, number]; hand: [number, number, number]; haft: [number, number, number]; edge: [number, number, number]; elbow: [number, number, number] };
/** How far the edge is from the hand, along the haft. */
export const HAFT = 0.46;
const READY: Hold = { chest: [-0.05, -0.12, 0], hips: [-0.05, 0, 0, -0.02], left: [0.35, 0.3, 0.4, 0.75], hand: [0.3, 0.98, -0.3], haft: [-0.25, 0.5, -0.83], edge: [-0.3, -0.82, -0.45], elbow: [0.5, -0.8, 0.5] };
// Drawn back over the right shoulder, the weight on the right foot and the left arm out to where the blow will go.
const LIFTS: Hold = { chest: [0.02, -0.5, -0.03], hips: [0, -0.2, 0.03, -0.03], left: [0.9, 0.35, 0.1, 0.55], hand: [0.46, 1.28, -0.08], haft: [0.2, 0.9, -0.3], edge: [0.1, -0.3, -0.95], elbow: [0.8, -0.5, 0.4] };
const BACK: Hold = { chest: [0.1, -0.86, -0.08], hips: [0.02, -0.38, 0.06, -0.05], left: [1.3, 0.3, 0.1, 0.3], hand: [0.5, 1.56, 0.2], haft: [0.32, 0.72, 0.6], edge: [0.75, -0.1, -0.65], elbow: [0.9, 0.05, 0.3] };
const SWEEPS: Hold = { chest: [-0.1, -0.1, 0.02], hips: [-0.06, -0.05, 0, -0.08], left: [0.5, 0.5, 0.2, 0.6], hand: [0.5, 1.2, -0.36], haft: [0.78, 0.1, -0.6], edge: [-0.55, -0.3, -0.78], elbow: [0.8, -0.5, 0.3] };
const STRIKES: Hold = { chest: [-0.3, 0.42, 0.06], hips: [-0.16, 0.22, -0.05, -0.11], left: [-0.45, 0.5, 0.3, 0.8], hand: [0.16, 0.9, -0.55], haft: [-0.38, -0.2, -0.9], edge: [-0.9, -0.22, 0.36], elbow: [0.6, -0.8, 0.3] };
// Nothing stopped it: on round to the left.
const PAST: Hold = { chest: [-0.24, 0.95, 0.1], hips: [-0.1, 0.42, -0.06, -0.09], left: [-0.6, 0.45, 0.4, 0.9], hand: [-0.3, 0.92, -0.42], haft: [-0.82, -0.25, 0.1], edge: [-0.15, -0.25, 0.95], elbow: [0.3, -0.8, -0.3] };
// Wrenched out of the wood.
const PULLS: Hold = { chest: [-0.02, 0.05, -0.02], hips: [0.03, 0.02, 0, -0.06], left: [0.1, 0.4, 0.4, 0.9], hand: [0.3, 1.0, -0.3], haft: [-0.2, 0.15, -0.95], edge: [-0.85, -0.4, 0.1], elbow: [0.7, -0.7, 0.5] };
type Key = readonly [at: number, hold: Hold, /** How it gets there: 1 as it pleases, 2 ever faster. */ how: number];
const { back, hits, sticks, over } = SWING;
const BLOW: readonly Key[] = [[0, READY, 1], [0.17, LIFTS, 0], [back, BACK, 1], [hits - 0.045, SWEEPS, 2], [hits, STRIKES, 0], [hits + sticks, STRIKES, 0], [hits + sticks + 0.16, PULLS, 1], [over, READY, 1]];
const MISS: readonly Key[] = [[0, READY, 1], [0.17, LIFTS, 0], [back, BACK, 1], [hits - 0.045, SWEEPS, 2], [hits, STRIKES, 0], [hits + 0.11, PAST, 3], [hits + 0.2, PAST, 1], [over, READY, 1]];
const held: Hold = structuredClone(READY), PARTS = Object.keys(READY) as (keyof Hold)[];
/**
 * A swing of the axe, `since` seconds old, laid over how they carry themself. `off`: how far before them, and how high over
 * their feet, it meets a trunk; null where it meets nothing. Tells where the right hand is to be and how the axe lies in it.
 */
export function swing(p: Pose, since: number, off: { far: number; high: number } | null, much: number, legs: boolean): Readonly<Hold> {
  const keys = off ? BLOW : MISS;
  let i = 1;
  while (i < keys.length - 1 && keys[i]![0] < since) i++;
  const [from, a] = keys[i - 1]!, [till, b, how] = keys[i]!, q = Math.min(1, max(0, (since - from) / (till - from))), e = how === 1 ? q * q * (3 - 2 * q) : how === 2 ? q * q : how === 3 ? 1 - (1 - q) ** 2 : q;
  for (const k of PARTS) for (let n = 0; n < held[k].length; n++) held[k][n] = mix(a[k][n]!, b[k][n]!, e);
  if (off) {
    // The edge goes to where the trunk is: the nearer it is, the more from the side.
    const at = e * (b === STRIKES ? 1 : 0) + (1 - e) * (a === STRIKES ? 1 : 0), x = -0.06, z = -off.far - 0.03;
    held.hand[0] = mix(held.hand[0], x - held.haft[0] * HAFT, at); held.hand[1] = mix(held.hand[1], max(0.75, off.high + 0.08), at); held.hand[2] = mix(held.hand[2], z - held.haft[2] * HAFT, at);
    held.chest[0] -= 0.25 * at * max(0, 0.95 - off.high);
  }
  p.chest.pitch = mix(p.chest.pitch, held.chest[0], much); p.chest.yaw = mix(p.chest.yaw, held.chest[1], much); p.chest.roll = mix(p.chest.roll, held.chest[2], much);
  p.hips.yaw = mix(p.hips.yaw, held.hips[1], much);
  if (legs) { p.hips.pitch += much * 0.5 * held.hips[0]; p.hips.x += much * held.hips[2]; p.hips.z += much * (held.hips[0] < -0.1 ? -0.05 : 0.02); p.hips.high += much * held.hips[3]; }
  // They look at what they do.
  p.head.yaw = mix(p.head.yaw, -0.85 * (held.chest[1] + held.hips[1]), much); p.head.pitch = mix(p.head.pitch, -0.55 * held.chest[0] - (off ? 0.3 * max(0, 1.2 - off.high) : 0), much);
  arm(p.arms[1], much, held.left[0], held.left[1], held.left[2], held.left[3]);
  return held;
}
