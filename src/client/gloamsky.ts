// The light of GLOAM's day: what the sun, the moon, the sky and the haze are like at an hour and in a weather. The view
// (client/gloamview.ts) asks once a picture and hands it to every shader (client/gloamlight.ts).
import * as THREE from 'three';
import { mix, smooth, sunAt, type Weather } from '../core/gloam';

type Rgb = readonly [number, number, number];
/**
 * An hour's light, linear and as bright as it is. `key`: the sun, or the moon at night. `up`: the sky overhead, `rim`:
 * along the horizon, `glow`: around the sun. `shade`: what lights the side turned from the sun. `open`: how far the eye
 * has opened. `rich`: how strong the colours come out.
 */
type Hour = { at: number; key: Rgb; up: Rgb; rim: Rgb; glow: Rgb; shade: Rgb; open: number; rich: number };

// Dawn is rose and thin, dusk amber and thick with a green edge to the sky; noon stays soft, and the night is blue-green
// and light enough to walk in.
const HOURS: readonly Hour[] = [
  { at: 0.0, key: [0.15, 0.31, 0.5], up: [0.004, 0.013, 0.036], rim: [0.013, 0.038, 0.068], glow: [0.025, 0.06, 0.1], shade: [0.0125, 0.029, 0.058], open: 2.0, rich: 1.0 },
  { at: 0.195, key: [0.16, 0.24, 0.36], up: [0.012, 0.026, 0.06], rim: [0.07, 0.085, 0.13], glow: [0.22, 0.13, 0.14], shade: [0.034, 0.05, 0.085], open: 1.85, rich: 0.9 },
  { at: 0.24, key: [0.5, 0.2, 0.12], up: [0.045, 0.075, 0.16], rim: [0.42, 0.27, 0.29], glow: [1.3, 0.5, 0.32], shade: [0.09, 0.105, 0.165], open: 1.45, rich: 1.05 },
  { at: 0.28, key: [3.6, 1.75, 0.95], up: [0.1, 0.19, 0.36], rim: [0.72, 0.55, 0.5], glow: [1.9, 0.95, 0.55], shade: [0.17, 0.2, 0.28], open: 1.1, rich: 1.06 },
  { at: 0.37, key: [4.4, 3.35, 2.3], up: [0.13, 0.28, 0.52], rim: [0.6, 0.68, 0.72], glow: [0.9, 0.74, 0.52], shade: [0.23, 0.29, 0.37], open: 0.92, rich: 1 },
  { at: 0.5, key: [4.7, 3.95, 2.95], up: [0.13, 0.31, 0.56], rim: [0.56, 0.7, 0.77], glow: [0.6, 0.6, 0.5], shade: [0.26, 0.33, 0.41], open: 0.88, rich: 0.98 },
  { at: 0.63, key: [4.6, 3.2, 1.95], up: [0.13, 0.27, 0.48], rim: [0.68, 0.68, 0.62], glow: [1.1, 0.8, 0.46], shade: [0.23, 0.28, 0.35], open: 0.92, rich: 1.02 },
  { at: 0.71, key: [4.4, 1.95, 0.72], up: [0.1, 0.19, 0.33], rim: [0.92, 0.56, 0.3], glow: [2.5, 1.1, 0.34], shade: [0.17, 0.19, 0.27], open: 1.04, rich: 1.12 },
  { at: 0.75, key: [2.1, 0.62, 0.17], up: [0.06, 0.11, 0.21], rim: [0.78, 0.33, 0.17], glow: [2.5, 0.72, 0.17], shade: [0.105, 0.115, 0.19], open: 1.3, rich: 1.14 },
  { at: 0.785, key: [0.18, 0.12, 0.16], up: [0.022, 0.05, 0.11], rim: [0.24, 0.15, 0.17], glow: [0.7, 0.2, 0.12], shade: [0.052, 0.068, 0.12], open: 1.65, rich: 1 },
  { at: 0.84, key: [0.13, 0.26, 0.42], up: [0.007, 0.019, 0.052], rim: [0.036, 0.056, 0.098], glow: [0.09, 0.07, 0.1], shade: [0.021, 0.038, 0.074], open: 1.9, rich: 1.0 },
  { at: 1.0, key: [0.15, 0.31, 0.5], up: [0.004, 0.013, 0.036], rim: [0.013, 0.038, 0.068], glow: [0.025, 0.06, 0.1], shade: [0.0125, 0.029, 0.058], open: 2.0, rich: 1.0 },
];

export type Daylight = {
  /** Toward the sun or, at night, the moon: where shadows fall from. */
  dir: THREE.Vector3;
  /** Toward the sun, under the horizon at night, and toward the moon. */
  sun: THREE.Vector3;
  moon: THREE.Vector3;
  key: THREE.Color; up: THREE.Color; rim: THREE.Color; glow: THREE.Color; shade: THREE.Color;
  open: number; rich: number;
  /** 0 by day, 1 at night: lanterns, stars, fireflies. */
  night: number;
  /** How thick the haze is: per metre, at the sea. */
  haze: number;
  /** How thick the mist in the low places is: per metre, and up to what height. */
  mist: number;
  mistTop: number;
};
export const daylight = (): Daylight => ({
  dir: new THREE.Vector3(0, 1, 0), sun: new THREE.Vector3(), moon: new THREE.Vector3(),
  key: new THREE.Color(), up: new THREE.Color(), rim: new THREE.Color(), glow: new THREE.Color(), shade: new THREE.Color(),
  open: 1, rich: 1, night: 0, haze: 0, mist: 0, mistTop: 8,
});

const grey = new THREE.Color();
/** Takes a colour toward the grey of a covered sky, `by` 0 to 1, and dims it to `left`. */
function cover(c: THREE.Color, by: number, left: number): void {
  const v = c.r * 0.25 + c.g * 0.6 + c.b * 0.15;
  c.lerp(grey.setRGB(v * 0.93, v, v * 1.08), by * 0.72).multiplyScalar(mix(1, left, by));
}

/** The light at `hour` in `weather`, written into `out`. */
export function lightAt(hour: number, weather: Weather, out: Daylight): Daylight {
  let i = 0;
  while (i < HOURS.length - 2 && HOURS[i + 1]!.at <= hour) i++;
  const a = HOURS[i]!, b = HOURS[i + 1]!, t = smooth(a.at, b.at, hour);
  for (const k of ['key', 'up', 'rim', 'glow', 'shade'] as const) out[k].setRGB(mix(a[k][0], b[k][0], t), mix(a[k][1], b[k][1], t), mix(a[k][2], b[k][2], t));
  out.open = mix(a.open, b.open, t);
  out.rich = mix(a.rich, b.rich, t);
  const s = sunAt(hour);
  out.sun.set(s.x, s.y, s.z);
  // The moon crosses the other way round and a little higher, so it is up when the sun is not.
  out.moon.set(-s.x, -s.y * 0.8 + 0.18, -s.z * 0.55 + 0.1).normalize();
  const bySun = s.y > -0.035;
  out.dir.copy(bySun ? out.sun : out.moon);
  // Never quite level: shadows then would be endless, and swim.
  out.dir.y = Math.max(out.dir.y, 0.055);
  out.dir.normalize();
  // While the one takes over from the other neither throws a shadow, so none jumps.
  out.key.multiplyScalar(bySun ? smooth(-0.035, 0.03, s.y) : smooth(-0.035, -0.13, s.y));
  out.night = smooth(0.03, -0.16, s.y);
  const c = weather.cloud * weather.cloud;
  cover(out.key, c, 0.16);
  cover(out.up, c, 0.72);
  cover(out.rim, c, 0.66);
  cover(out.glow, c, 0.25);
  cover(out.shade, c, 0.95);
  out.open *= mix(1, 1.22, c);
  out.rich *= mix(1, 0.84, c);
  const low = 1 - smooth(0.05, 0.5, Math.abs(s.y));
  out.haze = 0.0011 + 0.0024 * weather.mist * weather.mist + 0.0032 * weather.rain + 0.0009 * low;
  // It gathers at night and burns off through the morning.
  const damp = 0.35 + 0.65 * Math.max(out.night, smooth(0.4, 0.25, hour) * smooth(0.15, 0.25, hour), 0.75 * smooth(0.69, 0.78, hour));
  out.mist = 0.004 + 0.034 * weather.mist * damp;
  out.mistTop = 6.5 + 9 * weather.mist;
  return out;
}
