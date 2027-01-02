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

// Dawn is rose and thin; by day the sky is a deep clear blue and its light in the shade is cyan, with little red in it,
// so every shadow is blue; dusk is amber and thick, with violet away from the sun; the night is blue-green and light
// enough to walk in.
const HOURS: readonly Hour[] = [
  { at: 0.0, key: [0.13, 0.3, 0.52], up: [0.003, 0.013, 0.04], rim: [0.01, 0.036, 0.072], glow: [0.025, 0.06, 0.1], shade: [0.009, 0.026, 0.054], open: 2.0, rich: 1.05 },
  { at: 0.195, key: [0.16, 0.24, 0.36], up: [0.01, 0.026, 0.07], rim: [0.07, 0.085, 0.14], glow: [0.22, 0.13, 0.14], shade: [0.028, 0.048, 0.086], open: 1.85, rich: 0.95 },
  { at: 0.24, key: [0.5, 0.2, 0.12], up: [0.035, 0.07, 0.19], rim: [0.44, 0.27, 0.3], glow: [1.4, 0.52, 0.34], shade: [0.075, 0.1, 0.17], open: 1.45, rich: 1.08 },
  { at: 0.28, key: [4.0, 1.9, 1.0], up: [0.06, 0.16, 0.42], rim: [0.74, 0.55, 0.5], glow: [2.1, 1.0, 0.56], shade: [0.09, 0.19, 0.31], open: 1.08, rich: 1.08 },
  { at: 0.37, key: [5.2, 4.1, 2.8], up: [0.004, 0.23, 0.56], rim: [0.22, 0.7, 0.92], glow: [1.0, 0.9, 0.64], shade: [0.075, 0.245, 0.36], open: 0.9, rich: 1.06 },
  { at: 0.5, key: [5.5, 4.8, 3.7], up: [0.002, 0.24, 0.62], rim: [0.17, 0.74, 1.0], glow: [0.75, 0.74, 0.62], shade: [0.08, 0.27, 0.39], open: 0.86, rich: 1.05 },
  { at: 0.63, key: [5.3, 3.9, 2.35], up: [0.005, 0.21, 0.52], rim: [0.29, 0.66, 0.84], glow: [1.35, 0.95, 0.54], shade: [0.088, 0.265, 0.39], open: 0.9, rich: 1.08 },
  { at: 0.71, key: [4.9, 2.15, 0.78], up: [0.018, 0.14, 0.34], rim: [0.94, 0.58, 0.34], glow: [2.8, 1.2, 0.38], shade: [0.088, 0.21, 0.36], open: 1.02, rich: 1.14 },
  { at: 0.75, key: [2.3, 0.66, 0.18], up: [0.035, 0.075, 0.22], rim: [0.82, 0.34, 0.2], glow: [2.7, 0.76, 0.2], shade: [0.055, 0.095, 0.19], open: 1.28, rich: 1.15 },
  { at: 0.785, key: [0.18, 0.12, 0.16], up: [0.016, 0.042, 0.12], rim: [0.24, 0.14, 0.19], glow: [0.74, 0.2, 0.14], shade: [0.038, 0.056, 0.115], open: 1.62, rich: 1.05 },
  { at: 0.84, key: [0.12, 0.25, 0.42], up: [0.005, 0.018, 0.056], rim: [0.032, 0.054, 0.1], glow: [0.09, 0.07, 0.1], shade: [0.016, 0.034, 0.07], open: 1.88, rich: 1.05 },
  { at: 1.0, key: [0.13, 0.3, 0.52], up: [0.003, 0.013, 0.04], rim: [0.01, 0.036, 0.072], glow: [0.025, 0.06, 0.1], shade: [0.009, 0.026, 0.054], open: 2.0, rich: 1.05 },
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

/** Takes a colour toward white as bright as it is, `by` 0 to 1, and its light to `left`. */
function pale(c: THREE.Color, by: number, left: number): void {
  const v = c.r * 0.3 + c.g * 0.5 + c.b * 0.2;
  c.lerp(grey.setRGB(v * 0.97, v * 1.02, v * 1.05), by * 0.85).multiplyScalar(mix(1, left, by));
}

/** Takes a colour toward a lilac grey as bright as it is, `by` 0 to 1. */
function dusky(c: THREE.Color, by: number): void {
  const v = c.r * 0.3 + c.g * 0.5 + c.b * 0.2;
  c.lerp(grey.setRGB(v * 1.03, v * 0.98, v * 1.09), by);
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
  // In fog the sky comes down to the sea: one pale light from everywhere, and the sun a brighter place in it.
  const fog = smooth(0.62, 1, weather.mist) * (1 - c);
  if (fog > 0) {
    pale(out.rim, fog, mix(1.3, 1, out.night)); out.up.lerp(out.rim, 0.86 * fog); pale(out.glow, 0.7 * fog, 0.8); pale(out.shade, 0.6 * fog, 1.5); pale(out.key, 0.35 * fog, 0.42);
    out.rich *= mix(1, 0.86, fog);
  }
  const low = 1 - smooth(0.05, 0.5, Math.abs(s.y));
  // A low sun stands in thick air, morning and evening: what is a hundred steps off is half gone in it, warm toward
  // the sun and blue away from it.
  const slant = (1 - smooth(0.1, 0.55, s.y)) * smooth(-0.1, 0.02, s.y);
  out.haze = 0.0043 + 0.0024 * weather.mist * weather.mist + 0.0032 * weather.rain + 0.0009 * low + 0.004 * slant * (1 - c) + 0.0135 * fog;
  // A high sun on a fair day stands over warm land: there is air between the eye and the hills, pale, the shade is
  // less of the sky's own blue, and no colour is quite pure. (Client/gloamair.ts tints that air.)
  const noon = smooth(0.5, 0.78, s.y) * (1 - c) * (1 - fog) * (1 - weather.rain);
  out.haze += 0.0021 * noon;
  out.rich *= mix(1, 0.92, noon);
  pale(out.shade, 0.16 * noon, 1.1);
  // A low sun on a fair day shines through a great deal of air, and that air is not the sky's blue: the sky away from
  // the sun is pale, and the shade a cool grey with some lilac in it, not blue-green. (Client/gloamair.ts tints the
  // air.) Gone by the time noon's air comes, and with the sun.
  const edge = (1 - smooth(0.3, 0.62, s.y)) * smooth(-0.1, 0.02, s.y) * (1 - c) * (1 - fog) * (1 - weather.rain);
  dusky(out.shade, 0.5 * edge);
  dusky(out.up, 0.32 * edge);
  dusky(out.rim, 0.3 * edge);
  // It gathers at night and burns off through the morning.
  const damp = 0.35 + 0.65 * Math.max(out.night, smooth(0.4, 0.25, hour) * smooth(0.15, 0.25, hour), 0.75 * smooth(0.69, 0.78, hour));
  out.mist = 0.004 + 0.034 * weather.mist * damp;
  out.mistTop = 6.5 + 9 * weather.mist;
  return out;
}
