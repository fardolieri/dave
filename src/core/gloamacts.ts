// What a wayfarer of GLOAM does with arms and legs where they stand: wave, cheer, dance. Laid over how they carry
// themself anyway (core/gloamgait.ts), as far as `much` says, so that it comes and goes softly. Sitting down is a place
// one takes, in client/gloamfolk.ts.
import { mix, smooth, type Does } from './gloam';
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
