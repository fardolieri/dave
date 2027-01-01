// Players at random on the real island (chance.ts). Says when a leg went somewhere a leg does not go; `strip hunt:<seed>
// --at <from>,<to>` shows that moment.
import * as THREE from 'three';
import { floorAt, groundAt, slipAt } from '@gloam/core/gloam';
import { LEG, createGait, kneeOf, type Pose } from '@gloam/core/gloamgait';
import { playerOf } from './chance';

const { sin, cos, max, min, abs, hypot } = Math;
const q = new THREE.Quaternion(), e = new THREE.Euler(), hip = new THREE.Vector3(), to = new THREE.Vector3();
/** Where the knee and the ankle are drawn (client/gloamfolk.ts, `leg`): a leg that does not reach its foot is no longer for it. */
const drawn = (pose: Pose, k: number): { knee: THREE.Vector3; foot: THREE.Vector3 } => {
  const f = pose.feet[k]!, h = pose.hips;
  hip.set((k ? -1 : 1) * LEG.apart, 0, 0).applyQuaternion(q.setFromEuler(e.set(h.pitch, h.yaw, h.roll, 'YXZ'))).add(to.set(h.x, h.high, h.z));
  const n = kneeOf(f.x - hip.x, f.y - hip.y, f.z - hip.z, 0.6 * f.yaw + 0.4 * h.yaw);
  to.set(f.x, f.y, f.z).sub(hip);
  return { knee: hip.clone().add({ x: n.x, y: n.y, z: n.z }), foot: hip.clone().add(to.setLength(Math.min(to.length(), LEG.thigh + LEG.shin))) };
};
type At = { t: number; slips: number; v: number; air: boolean; did: string; x: number; y: number; z: number; slope: number; legs: { knee: number; foot: number; up: boolean; at: THREE.Vector3; bent: THREE.Vector3 }[] };
export const plays = (seed: number, lasts = 40, jumps = true): At[] => {
  const p = playerOf(seed, jumps), { b, land } = p, out: At[] = [], g = createGait((x, z) => floorAt(land, x, z), p.own);
  while (p.t < lasts) {
    const dt = p.step(), { t, did } = p;
    const air = !b.ground && !b.swims, slips = b.ground && !b.swims ? slipAt(land, b.x, b.z) : 0;
    const pose = g.go({ x: b.x, y: b.y, z: b.z, yaw: b.yaw, air, swims: b.swims, slips, wet: b.ground ? max(0, -b.y) : 0 } as never, dt, t + 10);
    if (b.swims) { out.push({ t, slips, v: NaN, air, did, x: b.x, y: b.y, z: b.z, slope: 0, legs: [] }); continue; }
    const c = cos(b.yaw), n = sin(b.yaw);
    out.push({ t, slips, v: hypot(b.vx, b.vz), air, did, x: b.x, y: b.y, z: b.z, slope: (groundAt(land, b.x - n * 0.5, b.z - c * 0.5) - groundAt(land, b.x + n * 0.5, b.z + c * 0.5)), legs: [0, 1].map((k) => { const s = k ? -1 : 1, { knee, foot: f } = drawn(pose, k); return { knee: s * knee.x, foot: s * f.x, up: g.feet[k]!.up, at: new THREE.Vector3(f.x, f.y - pose.hips.high, f.z), bent: knee.sub(to.set(0, pose.hips.high, 0)) }; }) });
  }
  return out;
};
export const hunt = (seeds: number, first = 1) => {
  const worst: { seed: number; t: string; what: string; v: string; did: string; air: string; slope: string; at: string; n: number }[] = [], all: Record<string, number[]> = { 'knee out cm': [], 'foot out cm': [], 'knee m/s': [], 'foot m/s': [], 'knee any way m/s': [], 'foot any way m/s': [] };
  let flickers = 0, seconds = 0;
  for (let seed = first; seed < first + seeds; seed++) {
    const fs = plays(seed); seconds += 40;
    let since = -9;
    fs.forEach((f, i) => {
      const p = fs[i - 1]; if (!p || !f.legs.length || !p.legs.length) return;
      if (f.air && !p.air && !f.did.includes('jump')) flickers++;
      f.legs.forEach((l, k) => {
        const o = p.legs[k]!, dt = f.t - p.t, kv = (l.knee - o.knee) / dt, fv = (l.foot - o.foot) / dt;
        all['knee out cm']!.push(100 * (l.knee - LEG.apart)); all['foot out cm']!.push(100 * (l.foot - LEG.apart)); all['knee m/s']!.push(abs(kv)); all['foot m/s']!.push(abs(fv));
        // (Against the hips, in any direction: what stands on the ground goes by under them as fast as they run.)
        const ka = l.bent.distanceTo(o.bent) / dt, fa = l.at.distanceTo(o.at) / dt; all['knee any way m/s']!.push(ka); all['foot any way m/s']!.push(fa);
        const n = max(ka / 11, fa / 17, abs(kv) / 3, abs(fv) / 4, (l.knee - LEG.apart) / 0.22, (l.foot - LEG.apart) / 0.25);
        if (n > 1) { const w = { seed, t: f.t.toFixed(2), what: `${k ? 'left' : 'right'} knee ${(100 * (l.knee - LEG.apart)).toFixed(0)} cm ${kv.toFixed(1)} m/s, foot ${(100 * (l.foot - LEG.apart)).toFixed(0)} cm ${fv.toFixed(1)} m/s, any way ${ka.toFixed(0)} and ${fa.toFixed(0)}`, v: f.v.toFixed(1), did: f.did, air: f.air ? 'air' : f.slips > 0.15 ? 'slips' : '', slope: f.slope.toFixed(2), at: `${f.x.toFixed(0)},${f.z.toFixed(0)}`, n };
          if (f.t - since > 0.35) worst.push(w); else if (worst.at(-1)!.n < n) worst[worst.length - 1] = w; since = f.t; }
      });
    });
  }
  const q2 = (a: number[], x: number) => { const s = a.sort((m, n) => m - n); return +s[min(s.length - 1, Math.floor(x * s.length))]!.toFixed(1); };
  return { seconds, flickers, events: worst.length, spread: Object.fromEntries(Object.entries(all).map(([k, a]) => [k, { '50%': q2(a, 0.5), '95%': q2(a, 0.95), '99%': q2(a, 0.99), '99.9%': q2(a, 0.999), most: q2(a, 1) }])), worst: worst.sort((a, b) => b.n - a.n) };
};
