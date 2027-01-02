// How GLOAM is lit: one set of numbers every shader shares (`Lit`), the pieces of GLSL they are made of (the sky, clouds'
// shadows, the sun's shadow maps, the shading of a surface), and the material of everything that is a model
// (client/gloamtypes.ts), in two versions: seen, and as the sun sees it, for the shadow maps.
import * as THREE from 'three';
import { HALL, LAND, ROOF, SNOW, TARN, groundAt, hallOff, hash, pathAt, pathBy, plainAt, smooth } from '../core/gloam';
import type { Land, Wood } from '../core/gloam';
import { WIND } from '../core/gloamboat';
import { MOST } from '../core/gloamfire';
import { SKIN, SKINS } from './gloamtypes';

/** Fires and lamps the shaders know at once: the nearest ones. */
export const FIRES = 4;
/** How many campfires somebody lit are drawn: all there are. */
export const LAID = MOST;
/** Wayfarers the grass bends for at once. */
export const FEET = 4;
/** Rings on the water at once. */
export const RINGS = 20;
/** How long one is seen, in seconds. */
export const RING_S = 2.6;

/** Soft noise that repeats, in four sizes of grain, one per channel: 256 texels across. */
export function noiseTexture(): THREE.DataTexture {
  const n = 256, data = new Uint8Array(n * n * 4);
  const at = (x: number, y: number, cells: number, seed: number) => {
    const u = (x / n) * cells, v = (y / n) * cells, i = Math.floor(u), j = Math.floor(v), s = u - i, t = v - j;
    const a = s * s * (3 - 2 * s), b = t * t * (3 - 2 * t), h = (p: number, q: number) => hash(p % cells, q % cells, seed);
    return (h(i, j) * (1 - a) + h(i + 1, j) * a) * (1 - b) + (h(i, j + 1) * (1 - a) + h(i + 1, j + 1) * a) * b;
  };
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) for (let c = 0; c < 4; c++) {
    let cells = [4, 8, 16, 64][c]!, sum = 0, amp = 0.55, all = 0;
    for (let o = 0; o < (c === 3 ? 2 : 4); o++) { sum += amp * at(x, y, cells, 900 + c * 31 + o); all += amp; amp *= 0.5; cells *= 2; }
    data[(y * n + x) * 4 + c] = Math.round((sum / all) * 255);
  }
  const t = new THREE.DataTexture(data, n, n, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}
/** The land's heights, for the shaders that stand things on it. */
export function landTexture(land: Land): THREE.DataTexture {
  const t = new THREE.DataTexture(land.heights as Float32Array<ArrayBuffer>, land.n + 1, land.n + 1, THREE.RedFormat, THREE.FloatType);
  t.minFilter = t.magFilter = THREE.NearestFilter;
  t.needsUpdate = true;
  return t;
}

/** The lowest ground the map below knows, and how much higher its highest is. */
export const LOWEST = -16, RISE = 128;
/** Paths are known this far to each side, in metres. */
const TROD = 4;
/**
 * What a spot of the land is like, metre by metre: red, how thick the crowns stand over it; green, how much of the sky the
 * hills leave it; blue, how high its ground is; alpha, how near the middle of a path. Worked out once, so a wood is dim
 * inside and a hollow dimmer than a hill.
 */
export function shelterMap(land: Land, wood: Wood) {
  const n = 512, cell = LAND / n, data = new Uint8Array(n * n * 4), open = new Float32Array(n * n).fill(1), w = land.n + 1, by = land.n / n;
  for (const [things, wide, much] of [[wood.spires, 4.4, 0.62], [wood.pines, 7.8, 0.6], [wood.broads, 7.6, 0.78], [wood.lanterns, 4.6, 0.5]] as const) for (const t of things) {
    const u = (t.x + LAND / 2) / cell - 0.5, v = (t.z + LAND / 2) / cell - 0.5, r = (wide * t.size) / cell, far = Math.ceil(r * 1.6);
    for (let j = Math.max(0, Math.floor(v) - far); j <= Math.min(n - 1, Math.floor(v) + far); j++) for (let i = Math.max(0, Math.floor(u) - far); i <= Math.min(n - 1, Math.floor(u) + far); i++) {
      open[j * n + i]! *= 1 - much * Math.exp(-((i - u) ** 2 + (j - v) ** 2) / (r * r));
    }
  }
  const h = (i: number, j: number) => land.heights[Math.min(land.n, Math.max(0, Math.round((j + 0.5) * by))) * w + Math.min(land.n, Math.max(0, Math.round((i + 0.5) * by)))]!;
  const ways = Array.from({ length: 8 }, (_, k) => [Math.cos((k * Math.PI) / 4), Math.sin((k * Math.PI) / 4)] as const);
  for (let j = 0; j < n; j += 2) for (let i = 0; i < n; i += 2) {
    const y = h(i, j);
    let sky = 0;
    for (const [a, b] of ways) {
      let rise = 0;
      for (const d of [4, 10, 22, 40]) rise = Math.max(rise, (h(Math.round(i + a * d), Math.round(j + b * d)) - y) / (d * cell));
      sky += 1 - rise / Math.sqrt(1 + rise * rise);
    }
    for (const [p, q] of [[i, j], [i + 1, j], [i, j + 1], [i + 1, j + 1]] as const) data[(q * n + p) * 4 + 1] = Math.round((sky / ways.length) * 255);
  }
  // Most of the land has no path near: asked once for each square of 16 m.
  const near = Array.from({ length: 32 * 32 }, (_, k) => pathBy(((k % 32) + 0.5) * 16 - LAND / 2, (Math.floor(k / 32) + 0.5) * 16 - LAND / 2, TROD + 8));
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const o = (j * n + i) * 4, y = h(i, j);
    data[o] = Math.round((1 - open[j * n + i]!) * 255);
    data[o + 2] = Math.round(Math.min(1, Math.max(0, (y - LOWEST) / RISE)) * 255);
    const x = (i + 0.5) * cell - LAND / 2, z = (j + 0.5) * cell - LAND / 2;
    // Around the hall nothing grows close to the walls either.
    data[o + 3] = y < -1 ? 0 : Math.round(Math.max(0, near[(j >> 4) * 32 + (i >> 4)] ? 1 - pathAt(x, z) / TROD : 0, smooth(7.9, 6.7, hallOff(x, z))) * 255);
  }
  // Nor does it hide the piles of stones that mark the way.
  for (const t of wood.cairns) {
    const u = (t.x + LAND / 2) / cell - 0.5, v = (t.z + LAND / 2) / cell - 0.5;
    for (let j = Math.floor(v) - 1; j <= Math.floor(v) + 2; j++) for (let i = Math.floor(u) - 1; i <= Math.floor(u) + 2; i++) { const o = (j * n + i) * 4 + 3; data[o] = Math.max(data[o]!, Math.round(255 * smooth(2.1, 0.7, Math.hypot(i - u, j - v) * cell))); }
  }
  const texture = new THREE.DataTexture(data, n, n, THREE.RGBAFormat);
  texture.minFilter = texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  // The old wood is where the tall pines stand, and a little way around them: its floor is its own (client/gloamland.ts).
  const m = 256, wide = LAND / m, reach = 7 / wide, aged = new Float32Array(m * m).fill(1), old = new Uint8Array(m * m * 4);
  for (const t of wood.pines) {
    const u = (t.x + LAND / 2) / wide - 0.5, v = (t.z + LAND / 2) / wide - 0.5, far = Math.ceil(reach * 2.2);
    for (let j = Math.max(0, Math.floor(v) - far); j <= Math.min(m - 1, Math.floor(v) + far); j++) for (let i = Math.max(0, Math.floor(u) - far); i <= Math.min(m - 1, Math.floor(u) + far); i++) aged[j * m + i]! *= 1 - 0.9 * Math.exp(-((i - u) ** 2 + (j - v) ** 2) / (reach * reach));
  }
  // Beside it, the golden plains (core's `plainAt`), and the hollows of the land, where it lies lower than the ground a
  // dozen steps around: there the grass keeps its green.
  for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) {
    const x = (i + 0.5) * wide - LAND / 2, z = (j + 0.5) * wide - LAND / 2, o = (j * m + i) * 4, plain = plainAt(x, z);
    old[o] = Math.round((1 - aged[j * m + i]!) * 255);
    old[o + 1] = Math.round(plain * 255);
    if (plain === 0) continue;
    let around = 0;
    for (let k = 0; k < 8; k++) around += groundAt(land, x + Math.cos(k * Math.PI / 4) * 11, z + Math.sin(k * Math.PI / 4) * 11) / 8;
    old[o + 2] = Math.round(255 * smooth(0.3, 1, around - groundAt(land, x, z)));
  }
  const oldWood = new THREE.DataTexture(old, m, m, THREE.RGBAFormat);
  oldWood.minFilter = oldWood.magFilter = THREE.LinearFilter;
  oldWood.needsUpdate = true;
  return {
    texture,
    /** How much a spot is in the old wood (red), in the golden plains (green) and in a hollow of theirs (blue), 0 to 1. */
    old: oldWood,
    /** How thick the crowns stand over a spot, 0 to 1. */
    crowns(x: number, z: number): number {
      const i = Math.floor((x + LAND / 2) / cell), j = Math.floor((z + LAND / 2) / cell);
      return i < 0 || j < 0 || i >= n || j >= n ? 0 : 1 - open[j * n + i]!;
    },
  };
}

export type Lit = ReturnType<typeof litUniforms>;
export function litUniforms(noise: THREE.Texture, land: THREE.Texture, shelter: THREE.Texture, skins: THREE.Texture, old: THREE.Texture) {
  const u = <T>(value: T): { value: T } => ({ value });
  return {
    uNoise: u(noise), uLand: u(land), uShelter: u(shelter), uOld: u(old), uSkins: u(skins),
    uTime: u(0), uEye: u(new THREE.Vector3()),
    /** Whom the eye follows: what grows between the two gives way. The eye's own place when it follows nobody. */
    uWho: u(new THREE.Vector3()),
    /** Whose feet the grass gives way to: x, height, z, and how much. */
    /** The boat: where, and the cosine and the sine of its yaw; how fast it goes, and 1 where there is one. */
    uShip: u(new THREE.Vector4(0, 0, 1, 0)), /** From the world into the boat's own frame, as it heels and pitches. */ uHull: u(new THREE.Matrix4()), /** How fast the boat goes, whether there is one, and how sharply its way bends to the left, as 1 / metres. */ uShipGoes: u(new THREE.Vector3(0, 0, 0)),
    /** Who stands or sits where: `w` 1 on the ground, up to 2 as they sit. */ uFeet: u(Array.from({ length: FEET }, () => new THREE.Vector4(0, -999, 0, 0))),
    /** And where the grass behind them still stands up again. */ uTrack: u(Array.from({ length: FEET }, () => new THREE.Vector2())),
    /** Rings on the water that whoever moves in it leaves: where (x, z), since when, how strong; and around where they all are, how far out, 0 for none. */
    uRings: u(Array.from({ length: RINGS }, () => new THREE.Vector4(0, 0, -99, 0))), uRinged: u(new THREE.Vector3()),
    /** Which way the wind goes, and how hard. */
    uWind: u(new THREE.Vector3(0.8, 0.6, 0.3)),
    /** How far the wind has carried what drifts in it, east and south, in metres at a strength of 1; and the same by day only. Summed up as it blows: a strength that changes, times all the time there was, throws everything about. */
    uBlown: u(new THREE.Vector4()),
    uDir: u(new THREE.Vector3(0, 1, 0)), uSun: u(new THREE.Vector3(0, 1, 0)), uMoon: u(new THREE.Vector3(0, 1, 0)),
    uKey: u(new THREE.Color()), uUp: u(new THREE.Color()), uRim: u(new THREE.Color()), uGlow: u(new THREE.Color()), uShade: u(new THREE.Color()),
    uNight: u(0), uCloud: u(0), uWet: u(0), uFlash: u(0), uLights: u(0),
    uHaze: u(new THREE.Vector4()),
    /** How deep the eye is in the old wood, 0 to 1: the air is thick there, pale over the ground and golden under the crowns. */
    uWood: u(0),
    uNear: u<THREE.Texture | null>(null), uFar: u<THREE.Texture | null>(null),
    uNearAt: u(new THREE.Matrix4()), uFarAt: u(new THREE.Matrix4()),
    uShadows: u(1),
    uFire: u(Array.from({ length: FIRES }, () => new THREE.Vector4(0, -999, 0, 1))),
    uFireCol: u(Array.from({ length: FIRES }, () => new THREE.Color(0, 0, 0))),
    /** Which of them burn in the hall (1): through its walls their light does not go. */
    uFireIn: u(new Array<number>(FIRES).fill(0)),
    /** How much of the light of the one that throws shadows goes through the hall's door: eased, as another takes over. */
    uSpill: u(0),
    /** Where those campfires are, and how much of each stands there; and whether there is any. */
    uAshes: u(Array.from({ length: LAID }, () => new THREE.Vector4())),
    uAshed: u(0),
    /** The lamps that hang in the hall. */
    uHung: u(Array.from({ length: 8 }, () => new THREE.Vector3(0, -999, 0))),
    /** 1 if the light of any of them, or of the hall's lamps, falls on anything in the picture. By day it mostly does not,
     *  and a card that need not even ask is done with a pixel a good deal sooner. */
    uAblaze: u(0),
    /** Which of them throws shadows, or -1; what it sees, six ways, and how a spot is found there. */
    uThrows: u(-1), uFireSees: u<THREE.Texture | null>(null), uFireAt: u(Array.from({ length: 6 }, () => new THREE.Matrix4())),
  };
}

/** For a machine without a graphics card: the shaders leave out what costs most, to make and to run. */
export const bare = (m: THREE.Material | THREE.Material[]): void => { for (const one of Array.isArray(m) ? m : [m]) if (one instanceof THREE.ShaderMaterial) one.defines = { BARE: 1 }; };
const wave = { along: 0.0115, drift: 0.075, across: 0.0042, spacing: 0.369849, speed: 2.412045 };

/** The shader's gustAt underfoot. Read the same four texels as the grass, wrapping at the edges. */
export function gustAt(texture: THREE.DataTexture, x: number, z: number, time: number, wind: number): number {
  const { data, width: n } = texture.image, along = x * WIND.x + z * WIND.z, across = z * WIND.x - x * WIND.z;
  const u = (along * wave.along - time * wave.drift) * n - 0.5, v = across * wave.across * n - 0.5;
  const i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j;
  const at = (p: number, q: number, c: number) => data![((q & (n - 1)) * n + (p & (n - 1))) * 4 + c]!;
  const row = (y: number, c: number) => at(i, y, c) * (1 - a) + at(i + 1, y, c) * a;
  const wide = (c: number) => (row(j, c) * (1 - b) + row(j + 1, c) * b) / 255;
  const crest = Math.sin(along * wave.spacing - time * wave.speed + wide(1) * 10 + across * 0.05);
  return smooth(0.2, 0.95, crest) * smooth(0.4 - 0.2 * wind, 0.56 - 0.2 * wind, wide(0));
}

/** What all shaders are told that is no texture: its type and how many of it. A `vec3` with a number behind it takes as much room as one alone. */
const SHARED = [
  ['uNearAt', 'mat4', 1], ['uFarAt', 'mat4', 1], ['uFireAt', 'mat4', 6],
  ['uFire', 'vec4', FIRES], ['uFireCol', 'vec3', FIRES], ['uFireIn', 'float', FIRES], ['uAshes', 'vec4', LAID], ['uFeet', 'vec4', FEET], ['uTrack', 'vec2', FEET], ['uHung', 'vec3', 8],
  ['uHaze', 'vec4', 1], // haze per metre, mist per metre, the mist's top, how wide its edge
  ['uBlown', 'vec4', 1],
  ['uEye', 'vec3', 1], ['uTime', 'float', 1], ['uWho', 'vec3', 1], ['uNight', 'float', 1], ['uWind', 'vec3', 1], ['uCloud', 'float', 1], ['uDir', 'vec3', 1], ['uWet', 'float', 1],
  ['uSun', 'vec3', 1], ['uFlash', 'float', 1], ['uMoon', 'vec3', 1], ['uLights', 'float', 1], ['uKey', 'vec3', 1], ['uShadows', 'float', 1], ['uUp', 'vec3', 1], ['uSpill', 'float', 1],
  ['uRim', 'vec3', 1], ['uAshed', 'float', 1], ['uGlow', 'vec3', 1], ['uThrows', 'float', 1], ['uShade', 'vec3', 1], ['uAblaze', 'float', 1],
] as const satisfies readonly (readonly [keyof Lit, string, number])[];
/**
 * All of that in one piece, as the block `Lit` of `COMMON` has it: to be put into a buffer that every program reads, once
 * it has been set. Told one by one to each of some thirty programs, as three.js does it, it was a fourth of all calls.
 */
export function shared(lit: Lit): () => Float32Array {
  // (Where each lies, in numbers, by the rules of std140: one of an array has room for four.)
  const size = { float: 1, vec2: 2, vec3: 3, vec4: 4, mat4: 16 }, whole = (n: number, by: number) => Math.ceil(n / by) * by;
  let end = 0;
  const lies = SHARED.map(([name, type, many]) => {
    const at = whole(end, many > 1 || size[type] > 2 ? 4 : size[type]), step = many > 1 ? whole(size[type], 4) : size[type];
    end = at + many * step;
    return { of: lit[name], at, step };
  });
  const all = new Float32Array(whole(end, 4)), put = (v: unknown, at: number) => { if (typeof v === 'number') all[at] = v; else (v as THREE.Vector3).toArray(all, at); };
  return () => {
    for (const { of, at, step } of lies) { const v: unknown = of.value; if (Array.isArray(v)) v.forEach((one, i) => { put(one, at + i * step); }); else put(v, at); }
    return all;
  };
}
/** The rest of it, which three.js tells each program: the textures, and what only one or two of them ask for. */
export const apart = (lit: Lit): Record<string, THREE.IUniform> => Object.fromEntries(Object.entries(lit).filter(([name]) => !SHARED.some(([shares]) => shares === name)));

/** What every shader below may use. */
export const COMMON = /* glsl */`
precision highp float;
precision highp sampler2DShadow;
precision highp sampler2DArray;
${SKINS.map((name, i) => `#define SKIN_${name} ${i}.0`).join('\n')}
uniform sampler2DArray uSkins;
uniform sampler2D uNoise, uLand, uShelter, uOld;
layout(std140) uniform Lit {
${SHARED.map(([name, type, many]) => `  ${type} ${name}${many > 1 ? `[${many}]` : ''};`).join('\n')}
};
uniform sampler2DShadow uNear, uFar, uFireSees;
float sq(float v) { return v * v; }
float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
float landAt(vec2 xz) {
  vec2 g = clamp((xz + ${(LAND / 2).toFixed(1)}) / 2.0, vec2(0.0), vec2(${(LAND / 2).toFixed(1)} - 0.001));
  ivec2 i = ivec2(g); vec2 f = g - vec2(i);
  float a = texelFetch(uLand, i, 0).r, b = texelFetch(uLand, i + ivec2(1, 0), 0).r;
  float c = texelFetch(uLand, i + ivec2(0, 1), 0).r, d = texelFetch(uLand, i + ivec2(1, 1), 0).r;
  return f.x + f.y <= 1.0 ? a + (b - a) * f.x + (c - a) * f.y : d + (c - d) * (1.0 - f.x) + (b - d) * (1.0 - f.y);
}
/* Whether a spot is on the tarn or its banks, 0 to 1. */
float tarnBy(vec2 xz) { return smoothstep(${(TARN.r + 14).toFixed(1)}, ${(TARN.r + 2).toFixed(1)}, distance(xz, vec2(${TARN.x.toFixed(1)}, ${TARN.z.toFixed(1)}))); }
/* How much snow lies on what faces up so much at a spot: none low on the land; high on the mountain only walls are bare. */
float snowOn(vec3 p, float up) {
  float n = texture2D(uNoise, p.xz * 0.031).r * 0.7 + texture2D(uNoise, p.xz * 0.17).g * 0.3, high = smoothstep(-7.0, 9.0, p.y - ${SNOW.toFixed(1)} + 16.0 * (n - 0.5));
  return high * smoothstep(0.72 - 0.34 * high, 0.86 - 0.34 * high, up + 0.22 * (n - 0.5));
}
/* How near the middle of a path a spot is, 0 to 1. */
float trodAt(vec2 xz) { return texture2D(uShelter, xz / ${LAND.toFixed(1)} + 0.5).a; }
/* How much a spot is in the old wood, under the tall pines. */
float oldAt(vec2 xz) { return texture2D(uOld, xz / ${LAND.toFixed(1)} + 0.5).r; }
/* x: how much a spot is in the golden plains. y: how much of a hollow it lies in, where the grass keeps its green. */
vec2 plainAt(vec2 xz) { return texture2D(uOld, xz / ${LAND.toFixed(1)} + 0.5).gb; }
/* The wind in the grass, 0 to 1: gusts run over the land as waves, crest after crest across the wind, 17 m apart and
   bent each in its own way. All of it goes with the wind as one, 6.5 m a second, so a crest keeps its shape and the
   eye can follow it over a whole field. Where the air is calmer for a while there are none; the harder it blows, the
   less of that. (An hour of uTime is a whole number of turns of all of it: it starts over unseen.) */
float gustAt(vec2 xz) {
  vec2 q = vec2(dot(xz, uWind.xy), dot(xz, vec2(-uWind.y, uWind.x)));
  vec4 wide = texture2D(uNoise, vec2(q.x * ${wave.along} - uTime * ${wave.drift}, q.y * ${wave.across}));
  float crest = sin(q.x * ${wave.spacing} - uTime * ${wave.speed} + wide.g * 10.0 + q.y * 0.05);
  return smoothstep(0.2, 0.95, crest) * smoothstep(0.4 - 0.2 * uWind.z, 0.56 - 0.2 * uWind.z, wide.r);
}
/* The clock starts again every hour. What goes round by it goes a whole number of rounds in that time, or it would jump then: a pace in radians, and one in metres through a box so high. */
float turns(float pace) { return floor(pace * 572.958 + 0.5) / 572.958; }
float laps(float pace, float high) { return floor(pace * 3600.0 / high + 0.5) * high / 3600.0; }
/* Whether it snows at a height, 0 to 1. */
float coldAt(float y) { return smoothstep(${(SNOW - 12).toFixed(1)}, ${(SNOW + 4).toFixed(1)}, y); }
/* How much a spot is in the hall, 0 or 1 but for the walls' own thickness. */
float housed(vec3 p) {
  vec2 a = abs(p.xz - vec2(${HALL.x.toFixed(1)}, ${HALL.z.toFixed(1)}));
  float off = max(max(a.x, a.y), (a.x + a.y) * 0.70711), up = p.y - ${(HALL.ground + HALL.floor).toFixed(2)};
  if (off > ${(HALL.half + 0.4).toFixed(2)} || up > ${ROOF.at(-1)![1].toFixed(1)} || up < -2.0) return 0.0;
  float roof = ${ROOF.slice(1).reduceRight((rest, [a, h], i) => { const [b, k] = ROOF[i]!; return `off > ${a.toFixed(2)} ? mix(${h.toFixed(2)}, ${k.toFixed(2)}, (off - ${a.toFixed(2)}) / ${(b - a).toFixed(2)}) : (${rest})`; }, ROOF.at(-1)![1].toFixed(2))};
  return smoothstep(${(HALL.half + HALL.thick * 0.7).toFixed(2)}, ${(HALL.half + HALL.thick * 0.3).toFixed(2)}, off) * smoothstep(0.02, -0.12, up - roof);
}
/* What the hall leaves a spot in it of the light outside: a beam through the smoke hole, more the nearer the door. n is which way it faces, 0 for the air. */
float byDoor(vec3 p, vec3 n) {
  vec3 to = vec3(${(HALL.x - HALL.half - HALL.thick).toFixed(2)}, ${(HALL.ground + HALL.floor + HALL.lintel * 0.5).toFixed(2)}, ${HALL.z.toFixed(1)}) - p;
  float far = dot(to, to);
  to /= sqrt(max(far, 1e-3));
  vec2 mid = p.xz - vec2(${HALL.x.toFixed(1)}, ${HALL.z.toFixed(1)});
  float deep = max(${(HALL.ground + HALL.floor + ROOF.at(-1)![1]).toFixed(1)} - p.y, 0.0), beam = exp(-dot(mid, mid) / (0.22 + 0.05 * deep)) / (1.0 + 0.09 * deep);
  return 0.014 + beam * (dot(n, n) > 0.0 ? 0.3 * max(n.y, 0.0) : 0.9) + max(-to.x, 0.0) * 1.25 / (1.0 + far) * (dot(n, n) > 0.0 ? 0.25 + 0.75 * max(dot(n, to), 0.0) : 1.0);
}
/* How far over the ground a spot is, to half a metre. */
float overAt(vec3 p) { return p.y - (texture2D(uShelter, p.xz / ${LAND.toFixed(1)} + 0.5).b * ${RISE.toFixed(1)} + ${LOWEST.toFixed(1)}); }
/* What stands over a spot: x, the crowns, thinner the higher one is among them; y, how much of the sky it sees;
   z, how high over the ground it is. */
vec3 coverAt(vec3 p) {
  vec3 t = texture2D(uShelter, p.xz / ${LAND.toFixed(1)} + 0.5).rgb;
  float over = p.y - (t.b * ${RISE.toFixed(1)} + ${LOWEST.toFixed(1)}), crowns = t.r * (1.0 - smoothstep(3.0, 14.0, over));
  return vec3(crowns, mix(t.g, 1.0, clamp(over / 24.0, 0.0, 1.0)) * (1.0 - 0.4 * crowns), over);
}
vec2 shelterAt(vec3 p) { return coverAt(p).xy; }
/* How much of a thing that stands in the eye's way is still there: gone right before the eye and around the line to whom it follows. */
float stays(vec3 p, float wide) {
  vec3 to = uWho - uEye, from = p - uEye;
  float along = clamp(dot(from, to) / max(dot(to, to), 1e-4), 0.0, 0.86);
  return smoothstep(wide * 0.45, wide, length(from - to * along) + 0.5 * wide * smoothstep(0.8, 1.0, along / 0.86));
}
/* Where in their drawing a spot is, seen from the sun; and what gets through there. */
vec2 cloudOver(vec3 p) { return (p.xz + uDir.xz * (90.0 - p.y) / max(uDir.y, 0.16)) * 0.0021 + uTime * uWind.xy * 0.0016; }
float cloudIn(vec2 q) {
  float n = texture2D(uNoise, q).r * 0.65 + texture2D(uNoise, q * 2.7 + 0.31).g * 0.35;
  return mix(1.0, smoothstep(0.62, 0.36, n), 0.72 * smoothstep(0.08, 0.5, uCloud) * (1.0 - 0.6 * smoothstep(0.75, 1.0, uCloud)));
}
/* How much of the sun gets through the clouds over a spot: their shadows drift over the land. */
float cloudShade(vec3 p) {
#ifdef BARE
  return 1.0;
#endif
  return cloudIn(cloudOver(p));
}
`;

/** The sky in a direction, seen or mirrored in the sea. */
export const SKY = /* glsl */`
/* The horizon's light one way: while the sun is low, warm toward it and blue with the night to come away from it. */
vec3 rimIn(vec3 d) {
  float low = (1.0 - smoothstep(0.05, 0.55, uSun.y)) * smoothstep(-0.22, -0.02, uSun.y) * (1.0 - 0.8 * uCloud * uCloud);
  float to = 0.5 + 0.5 * dot(normalize(d.xz + 1e-4), normalize(uSun.xz + 1e-4));
  vec3 cool = uUp * 1.75 + uShade * vec3(0.5, 0.72, 0.95);
  return mix(uRim, mix(cool, uRim * 1.06, smoothstep(0.12, 0.86, to)), low);
}
vec3 airIn(vec3 d) {
  float h = max(d.y, 0.0);
  vec3 c = mix(rimIn(d), uUp, 1.0 - exp(-h * 4.2));
  float s = max(dot(d, uSun), 0.0), low = 1.0 - smoothstep(0.0, 0.5, uSun.y);
  float band = exp(-h * mix(3.0, 7.5, low));
  c += uGlow * (0.34 * pow(s, 5.0) * band + 0.5 * pow(s, 42.0) + 0.1 * low * band * sq(0.5 + 0.5 * dot(normalize(d.xz + 1e-4), normalize(uSun.xz + 1e-4))));
  c += uKey * uNight * 0.25 * pow(max(dot(d, uMoon), 0.0), 60.0);
  return c;
}
/* How thick the clouds lie over a spot of their ceiling: round swells, and creases that part each into lumps. Each
   grain drifts by whole turns of the noise in an hour, when uTime starts over, and the creases a little faster than
   the swells, so a heap changes as it goes. */
float heap(vec2 q) {
  float hour = uTime / 3600.0;
  return texture2D(uNoise, q * 6.0 + hour * vec2(5.0, 3.0)).g - 0.2 * abs(texture2D(uNoise, q * 9.0 + 0.17 + hour * vec2(8.0, 5.0)).b * 2.0 - 1.0);
}
/* The northern lights: curtains that hang from far up, folded by the noise, green at their hem and rose where they end. */
vec3 lightsIn(vec3 d, float steps, float grain) {
  float side = smoothstep(-0.55, 0.6, dot(normalize(d.xz + 1e-4), vec2(0.62, -0.78)));
  if (d.y < 0.015 || side <= 0.0) return vec3(0.0);
  vec2 flat2 = d.xz / (d.y + 0.16), slow = vec2(uTime * 0.0011, uTime * -0.0007);
  vec3 sum = vec3(0.0);
  for (float i = 0.0; i < steps; i += 1.0) {
    float h = (i + grain) / steps;
    vec2 q = flat2 * (0.052 + 0.03 * h);
    vec2 fold = texture2D(uNoise, q * 0.9 + slow).rg - 0.5;
    vec4 n = texture2D(uNoise, q * vec2(0.8, 1.25) + fold * 0.42 - slow * 1.7);
    float hem = 1.0 - abs(n.r * 2.0 - 1.0) * 1.0;
    hem = smoothstep(0.8, 0.985, hem);
    // Rays stand in it, side by side, and wander along it.
    float rays = 0.45 + 1.1 * texture2D(uNoise, vec2(dot(q, vec2(2.6, 1.9)) + fold.x * 1.7 + uTime * 0.0045, 0.3)).g;
    float reach2 = smoothstep(0.35, 0.65, texture2D(uNoise, q * 0.31 + 0.7 + slow).b);
    vec3 hue = mix(vec3(0.1, 1.0, 0.52), vec3(0.62, 0.22, 0.86), smoothstep(0.12, 0.85, h));
    sum += hue * hem * rays * reach2 * exp(-h * 2.1) * smoothstep(0.0, 0.08, h);
  }
  return sum / steps * side * smoothstep(0.015, 0.16, d.y);
}
/* The band of far stars across the night, with dark lanes in it. */
float bandIn(vec3 d) {
  float off = dot(d, vec3(0.66, 0.36, -0.66));
  vec2 q = vec2(dot(d, vec3(-0.71, 0.0, -0.71)), dot(d, vec3(-0.25, 0.93, 0.25)));
  float n = texture2D(uNoise, q * 0.55 + 0.1).g, lane = texture2D(uNoise, q * 0.9 + off * 0.6 + 0.4).g;
  return exp(-sq(off + 0.18 * (n - 0.5)) * 26.0) * (0.35 + 1.0 * n) * smoothstep(0.32, 0.62, lane + abs(off) * 1.4);
}
vec3 skyIn(vec3 d, float fine) {
  vec3 c = airIn(d);
  float up = max(d.y, 0.0), s = dot(d, uSun), m = dot(d, uMoon);
  // Clouds: heaps on a flat ceiling, in flocks with open sky between, drifting with the wind. Each is looked for at
  // three heights, narrower the higher. What the eye meets first of one is its flat underside, which is in the shade
  // and blue; over the near rim of that stand its flank and its top, which the sun is on. Straight overhead only
  // undersides show. A higher slice lies farther out along the look, by no more than a part of a heap: farther, and
  // the three would be three clouds. Under a grey sky they are one ceiling.
  float far = 1.0 / (up + 0.4), hour = uTime / 3600.0;
  vec2 q = d.xz * far * 0.075, to = normalize(uDir.xz + 1e-4), lift = q * min(0.3, 0.011 / max(length(q), 1e-4));
  q += uEye.xz * 0.00004;
  // Their rims are puffed, not drawn with a ruler.
  q += (texture2D(uNoise, q * 11.0 + hour * vec2(8.0, 5.0)).ba - 0.5) * 0.006;
  float flock = (texture2D(uNoise, q * 1.6 + 0.63 + hour).r - 0.5) * 0.5 * (1.0 - uCloud);
  // By night nothing lights a heap and nothing draws its rim: the three are one mass again, and its edge dissolves.
  float edge = mix(0.63, 0.12, uCloud) - flock - 0.09 * uNight, soft = max(mix(0.03, 0.3, uCloud), 0.24 * uNight), rise = 0.05 * (1.0 - uCloud) * (1.0 - uNight);
  float low = heap(q), mid = heap(q + lift), high = heap(q + 2.0 * lift);
  float under = smoothstep(edge, edge + soft, low), flank = smoothstep(edge + rise, edge + rise + soft, mid), top = smoothstep(edge + 2.0 * rise, edge + 2.0 * rise + soft, high);
  // The side of a heap that looks to the sun is the lighter one.
  float lit = fine > 0.5 ? clamp((mid - heap(q + lift + to * 0.008)) * 5.0 + 0.6, 0.0, 1.0) : 0.7;
  // Far off a bank of them towers from the horizon: its foot in the haze, its heads in the sun.
  vec2 round2 = d.xz / max(length(d.xz), 1e-4);
  float bank = smoothstep(0.0, 0.09 + 0.2 * uNight, heap(round2 * (0.17 + up * 0.28)) - 0.41 - 1.35 * abs(up - 0.05) + 0.2 * uCloud) * (1.0 - uCloud * 0.6) * smoothstep(-0.01, 0.035, d.y);
  float near = pow(max(dot(d, uDir), 0.0), 6.0);
  vec3 body = mix(uShade * 1.15 + uUp * 0.55 + uRim * 0.2, uShade * 1.15 + uUp * 0.1, uCloud);
  vec3 light = uKey * (0.15 + 0.32 * near) + uGlow * (0.1 + 0.4 * near);
  // An underside is darker the more cloud is heaped on it, and light comes through its thin rim.
  vec3 shaded = body * mix(1.08, mix(0.66, 0.92, uCloud), smoothstep(edge, edge + 0.2, low)) + light * (mix(0.5, 0.12, smoothstep(edge, edge + 0.1, low)) * (1.0 - uCloud) + 0.35 * lit * uCloud);
  vec3 sunlit = body + light * (0.55 + 0.75 * lit) * mix(1.0, 0.3, uCloud);
  float over = 1.0 - (1.0 - flank) * (1.0 - top);
  vec3 cloud = mix(mix(sunlit, sunlit + light * 0.3, top), shaded, max(under, smoothstep(0.4, 0.8, uCloud)));
  float thick = (1.0 - (1.0 - under) * (1.0 - over)) * smoothstep(0.02, 0.13, up);
  cloud = mix(cloud, body * 0.9 + light * (0.25 + 0.75 * smoothstep(0.03, 0.2, up)) * lit, bank * (1.0 - thick));
  thick = max(thick, bank * 0.92);
  // Then a cloud is the night's own air, a little darker where it is thick, and the stars go out before it is seen.
  // Only near the moon it has a thin glow.
  cloud = mix(cloud, c * (0.8 - 0.14 * under) + uKey * pow(near, 4.0) * 0.3 * (1.0 - 0.6 * under), uNight);
  // The farther off, the more of the air's own colour.
  cloud = mix(cloud, c, 0.5 * exp(-up * 9.0));
  // Stars, and behind the clouds the two that wander.
  if (uNight > 0.01 && fine > 0.5) {
    vec3 g = d * 190.0, id = floor(g);
    float r = fract(sin(dot(id, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
    float star = step(0.9965, r) * smoothstep(0.5, 0.12, length(fract(g) - 0.5)) * (0.6 + 0.4 * sin(uTime * (1.0 + 3.0 * fract(r * 91.0)) + r * 900.0));
    float milk = bandIn(d);
    vec3 g2 = d * 320.0, id2 = floor(g2);
    float r2 = fract(sin(dot(id2, vec3(39.346, 11.135, 83.155))) * 24634.6345), dust = step(0.997 - 0.02 * milk, r2) * smoothstep(0.6, 0.1, length(fract(g2) - 0.5));
    // A few are warm, most are cold.
    vec3 tint = mix(vec3(0.72, 0.86, 1.0), vec3(1.0, 0.8, 0.6), step(0.8, fract(r * 37.0)));
    c += (tint * star * 0.75 + vec3(0.8, 0.88, 1.0) * dust * 0.28 + (mix(vec3(0.3, 0.42, 0.8), vec3(0.86, 0.6, 0.62), milk * 0.6)) * milk * 0.12) * uNight * smoothstep(0.02, 0.3, up);
  }
  float show = uLights * uNight * (1.0 - smoothstep(0.3, 0.75, uCloud));
#ifdef BARE
  float steps = 5.0;
#else
  float steps = fine > 0.5 ? 16.0 : 5.0;
#endif
  if (show > 0.01) c += lightsIn(d, steps, ign(gl_FragCoord.xy)) * show * 1.5;
  c += (uGlow * 9.0 + uKey * 9.0) * (smoothstep(0.9988, 0.9998, s) + 0.12 * pow(max(s, 0.0), 1400.0) + 0.025 * pow(max(s, 0.0), 160.0)) * (1.0 - uNight) * fine;
  float disc = smoothstep(0.99925, 0.9994, m);
  c += vec3(0.8, 0.92, 1.0) * disc * (0.55 + 0.45 * texture2D(uNoise, d.xy * 7.0).g) * 1.5 * uNight * fine;
  c = mix(c, cloud, thick * mix(0.94, 0.98, uCloud));
  return c + uFlash * vec3(0.5, 0.6, 0.85) * (0.3 + 0.7 * thick);
}
`;

/** The sun's shadow on a spot: two maps, a fine one around the wayfarer and a coarse one beyond. */
export const SHADOW = /* glsl */`
float inMap(sampler2DShadow map, vec3 c) { return texture(map, c); }
bool inside(vec3 c, float e) { return all(greaterThan(c, vec3(e, e, 0.0))) && all(lessThan(c, vec3(1.0 - e, 1.0 - e, 1.0))); }
/* One look, for the haze: where the spot is in the near map, and in the far one. */
float sunIn(vec3 a, vec3 b) {
  if (uShadows < 0.5) return 1.0;
#ifndef BARE
  if (inside(a, 0.01)) return inMap(uNear, a);
#endif
  return inside(b, 0.01) ? inMap(uFar, b) : 1.0;
}
float sunThrough(vec3 p) { return sunIn((uNearAt * vec4(p, 1.0)).xyz, (uFarAt * vec4(p, 1.0)).xyz); }
/* How deep a plane goes in a map for each step across it, so that a flat thing askew to the sun throws no shadow on itself. */
vec2 tilted(mat4 at, vec3 face) {
  vec3 x = vec3(at[0].x, at[1].x, at[2].x), y = vec3(at[0].y, at[1].y, at[2].y), z = vec3(at[0].z, at[1].z, at[2].z);
  float down = dot(z, face) / dot(z, z), wide = length(x), deep = length(z);
  vec2 t = -vec2(dot(x, face), dot(y, face)) / (wide * wide) / (abs(down) < 1e-6 ? 1e-6 : down);
  return t * min(1.0, 4.0 * deep / wide / max(length(t), 1e-9));
}
/* From one look to the next: 2.39996 further around, so that no two lie in a line. */
const mat2 ONWARD = mat2(-0.73736670, 0.67549268, -0.67549268, -0.73736670);
/* Many, turned from pixel to pixel, for a surface. n is which way it is lit from, face which way it lies. */
float sunOn(vec3 p, vec3 n, vec3 face, float turn) {
#ifdef BARE
  return sunThrough(p + n * 0.5);
#else
  if (uShadows < 0.5) return 1.0;
  float slope = 1.0 - max(dot(n, uDir), 0.0);
  vec3 c = (uNearAt * vec4(p + n * (0.02 + 0.05 * slope), 1.0)).xyz;
  bool fine = inside(c, 0.02);
  if (!fine) { c = (uFarAt * vec4(p + n * (0.25 + 0.5 * slope), 1.0)).xyz; if (!inside(c, 0.01)) return 1.0; }
  vec2 lean = fine ? tilted(uNearAt, face) : tilted(uFarAt, face);
  float sum = 0.0, a = turn * 6.2832, step2 = 0.6 * (abs(lean.x) + abs(lean.y)) / float(fine ? textureSize(uNear, 0).x : textureSize(uFar, 0).x);
  vec2 way = vec2(cos(a), sin(a)) * (fine ? 0.0016 : 0.0014);
  for (int i = 0; i < 6; i++) {
    vec2 off = way * sqrt((float(i) + 0.5) / 6.0);
    vec3 q = vec3(c.xy + off, c.z + dot(lean, off) - step2);
    sum += fine ? inMap(uNear, q) : inMap(uFar, q);
    way = ONWARD * way;
  }
  return sum / 6.0;
#endif
}
`;

/** The skins on a surface: their paint, their cut-outs, and the relief their light and dark stand for. Only for pixels. */
export const SKINNED = /* glsl */`
vec4 skinAt(float skin, vec2 uv) { return texture(uSkins, vec3(uv, skin)); }
/* How many texels one pixel spans, as a power of two. */
float meltsBy(vec2 a, vec2 b) { return 0.5 * log2(max(max(dot(a, a), dot(b, b)) * ${(SKIN * SKIN).toFixed(1)}, 1e-6)); }
float melts(vec2 uv) { return meltsBy(dFdx(uv), dFdy(uv)); }
/* How much of a cut-out is there. Afar its holes melt into it, so it is taken for fuller there and keeps its size. */
float cutAt(vec2 uv, float a) { a *= 1.0 + 0.3 * max(melts(uv), 0.0); return clamp((a - 0.5) / max(fwidth(a), 1e-3) + 0.5, 0.0, 1.0); }
float paleness(vec3 c) { return dot(sqrt(c), vec3(0.3, 0.55, 0.15)); }
/* The way a surface faces, texel by texel: pale paint stands out, dark paint lies deep. a and b are how uv goes from one
   pixel to the next, across and down: told, not measured, where uv jumps, as a seam would show there. */
vec3 reliefBy(vec3 n, vec3 p, float skin, vec2 uv, vec2 a, vec2 b, float here, float much) {
#ifdef BARE
  return n;
#endif
  vec2 e = vec2(${(1 / SKIN).toFixed(8)}, 0.0);
  much *= 1.0 - smoothstep(-0.6, 1.2, meltsBy(a, b));
  if (much <= 0.01) return n;
  uv = (floor(uv * ${SKIN.toFixed(1)}) + 0.5) * e.x;
  vec3 px = dFdx(p), py = dFdy(p);
  float turn = sign(a.x * b.y - b.x * a.y);
  vec3 u = px * b.y - py * a.y, v = py * a.x - px * b.x;
  float du = paleness(textureLod(uSkins, vec3(uv + e.xy, skin), 0.0).rgb) - here, dv = paleness(textureLod(uSkins, vec3(uv + e.yx, skin), 0.0).rgb) - here;
  return normalize(n - turn * much * (du * u / max(length(u), 1e-9) + dv * v / max(length(v), 1e-9)));
}
vec3 relief(vec3 n, vec3 p, float skin, vec2 uv, float here, float much) { return reliefBy(n, p, skin, uv, dFdx(uv), dFdy(uv), here, much); }
`;

/** A surface's colour in all the light there is. */
export const SURFACE = /* glsl */`
/* How much of the fire's light reaches a spot. */
float fireOn(vec3 p, vec3 n, vec3 from, float turn) {
  vec3 d = p - from, a = abs(d);
  int way = a.x > a.y && a.x > a.z ? (d.x > 0.0 ? 0 : 1) : a.y > a.z ? (d.y > 0.0 ? 2 : 3) : (d.z > 0.0 ? 4 : 5);
  vec4 c = uFireAt[way] * vec4(p + n * 0.06 - d * 0.02, 1.0);
  c.xyz /= c.w;
  float x = float(way % 3) / 3.0, y = float(way / 3) / 2.0, sum = 0.0, g = turn * 6.2832;
  for (int i = 0; i < 4; i++) {
    vec2 q = c.xy + vec2(cos(g), sin(g)) * vec2(0.0022, 0.0033) * sqrt((float(i) + 0.5) / 2.0);
    sum += texture(uFireSees, vec3(clamp(q, vec2(x, y) + 0.002, vec2(x + 0.3333, y + 0.5) - 0.002), c.z));
    g += 2.39996;
  }
  return sum * 0.25;
}
/* A tree's crown sets this: how much of the sun still comes through leaves that stand in each other's shade. */
float seeps = 0.0;
vec3 shadeAll(vec3 p, vec3 n, vec3 albedo, float through, float shine, float turn) {
  vec3 v = normalize(uEye - p);
  float clouds = cloudShade(p), sun = sunOn(p, n, normalize(cross(dFdx(p), dFdy(p)) + 1e-12), turn) * clouds;
  float d = dot(n, uDir);
  // Light wraps a little around what lets some through.
  float front = max((d + through * 0.35) / (1.0 + through * 0.35), 0.0);
  float back = through * pow(max(dot(-v, uDir), 0.0), 3.0) * (0.55 + 0.45 * max(-d, 0.0));
  // Under a crown one stands in green light: its shaded leaves glow toward the sun, and most where one looks at it
  // through them.
  float seep = seeps * through * clouds * (1.0 - sun), toSun = max(dot(-v, uDir), 0.0);
  // (A high sun through a leaf is green; it is the low one that comes through it golden.)
  vec3 c = albedo * uKey * (sun * front + (sun + seep * 0.7) * back * mix(vec3(1.35, 1.15, 0.6), vec3(1.08, 1.1, 0.6), smoothstep(0.45, 0.8, uDir.y)) + seep * 0.4 * (0.35 + 0.65 * max(-d, 0.0)) * (0.4 + 0.6 * toSun) * vec3(0.95, 1.12, 0.5));
  // The sky from above, the ground's own light from below, and the horizon's from the side.
  float up = n.y * 0.5 + 0.5;
  vec3 sky = mix(uShade * vec3(0.52, 0.5, 0.42), uShade * 1.18 + uUp * 0.24, up) + uRim * 0.1 * (1.0 - abs(n.y));
  // Under the crowns and between the hills there is less of it, and what comes through needles is green.
  vec3 cover = coverAt(p);
  float home = housed(p + n * 0.16);
  if (home > 0.0) cover.y = mix(cover.y, byDoor(p, n), home);
  sky *= cover.y * mix(vec3(1.0), vec3(0.86, 1.04, 0.84), cover.x);
  // What lies in the shade takes the sky's blue more than it keeps its own colour: gold there is not olive, nor brown
  // black. In the sun a thing is its own colour, and so is a leaf anywhere, as light comes through it; out on the plains
  // the grass all round keeps the shade golden.
#ifdef BARE
  float gold = 0.0;
#else
  vec3 lies = texture2D(uOld, p.xz / ${LAND.toFixed(1)} + 0.5).rgb;
  float gold = lies.g;
  // By day the old wood's floor is dim, not black: what the needles and the ferns all round throw about comes down to
  // it, and that light is green. At night nothing does.
  c += albedo * vec3(0.72, 1.0, 0.45) * dot(uShade * 1.18 + uUp * 0.24, vec3(0.3, 0.55, 0.15)) * 4.0 * smoothstep(0.25, 0.5, lies.r) * cover.x * up * (1.0 - uNight);
#endif
  float leaf = min(through * 2.5, 1.0);
  c += mix(albedo, vec3(dot(albedo, vec3(0.3, 0.55, 0.15))), 0.5 * (1.0 - leaf) * (1.0 - gold) * (1.0 - sun * front)) * sky * (1.0 + uFlash * 9.0);
  // What lies and grows all round stands in the sun and throws some of it into every shade: grass a pale green, which
  // keeps the grass in a tree's shadow green and lets whoever stands there be seen, sand less and warm, the plains gold.
  // What light comes through takes more of it. The sea throws none, and high over the ground little of it arrives.
  float ground = p.y - cover.z, grows = smoothstep(1.2, 3.4, ground + 2.25 * tarnBy(p.xz));
  vec3 thrown = mix(vec3(0.12, 0.105, 0.075) * smoothstep(-0.5, 0.7, ground), vec3(0.15, 0.19, 0.1) * (1.0 + 0.8 * leaf), grows);
  thrown *= (1.0 - uNight) * (1.0 - smoothstep(${(SNOW - 20).toFixed(1)}, ${(SNOW - 9).toFixed(1)}, p.y)) * (1.0 - 0.8 * smoothstep(8.0, 40.0, cover.z)) * cover.y;
  // Up the mountain it is bare rock that throws it, grey, and the snow, more of it and blue. It comes from the slopes
  // all round, also to the foot of a wall that hides the sky: its shade there is lit, and no night at mid-morning.
  // A low sun reaches few of those slopes: at dusk the shade is the sky's blue alone, not the sun's red.
  // A wall gets the most of it: it looks out on all of them, and not at the sky.
  vec3 high = mix(vec3(0.1, 0.125, 0.175), vec3(0.2, 0.25, 0.34), smoothstep(${(SNOW - 6).toFixed(1)}, ${(SNOW + 6).toFixed(1)}, ground)) * smoothstep(${(SNOW - 32).toFixed(1)}, ${(SNOW - 12).toFixed(1)}, ground) * (1.0 - uNight) * (0.6 + 0.4 * cover.y) * smoothstep(0.08, 0.45, uDir.y) * (3.6 - 2.4 * up);
  c += albedo * uKey * (mix(thrown, vec3(0.135, 0.095, 0.045) * cover.y, gold) + high) * (1.25 - mix(0.95, 0.55, max(grows, gold)) * up) * clouds;
  // Rain leaves a gloss, and so does low sun on anything seen edge on. What shines above 1 is wet in any weather.
  vec3 h = normalize(v + uDir);
  float edge = pow(clamp(1.0 - dot(n, v), 0.0, 1.0), 4.0);
  float gloss = min(shine, 1.0) * max(uWet, step(1.5, shine));
  c += uKey * sun * pow(max(dot(n, h), 0.0), mix(12.0, 70.0, gloss)) * (0.02 + 0.5 * gloss) * step(0.0, d);
  c += (uRim + uUp) * edge * (0.05 + 0.3 * gloss) * (0.35 + 0.65 * up) * cover.y;
  if (uAblaze < 0.5) return c;
  // By a fire's light green is olive and gold.
  vec3 warm = mix(albedo, dot(albedo, vec3(0.3, 0.6, 0.1)) * vec3(1.25, 0.95, 0.6), 0.5 * smoothstep(0.0, 0.5, (albedo.g - albedo.r) / max(albedo.g, 0.001)));
#ifdef BARE
  for (int i = 0; i < 1; i++) {
#else
  for (int i = 0; i < ${FIRES}; i++) {
#endif
    vec3 to = uFire[i].xyz - p;
    float far = length(to);
    if (far > uFire[i].w) continue;
    vec3 l = to / max(far, 0.01);
    float fall = sq(1.0 - sq(sq(far / uFire[i].w))) / (0.6 + far * far);
    float apart = abs(home - uFireIn[i]);
#ifndef BARE
    if (i == int(uThrows)) {
      // The walls throw some of it back, so that in the hall no shadow of it is black.
      c += albedo * uFireCol[i] * home * uFireIn[i] * (0.005 - 0.002 * n.y);
      fall *= mix(0.06 * home, 1.0, fireOn(p, n, uFire[i].xyz, turn)) * mix(1.0, uSpill, apart); apart = 0.0;
    }
#endif
    fall *= 1.0 - apart;
    c += warm * uFireCol[i] * fall * (max((dot(n, l) + 0.2) / 1.2, 0.0) + through * 0.35);
  }
#ifndef BARE
  if (home > 0.0) for (int i = 0; i < 8; i++) {
    vec3 to = uHung[i] - p;
    float far2 = dot(to, to);
    c += albedo * vec3(1.5, 0.82, 0.3) * home * sq(max(1.0 - far2 / 7.0, 0.0)) / (0.25 + far2) * max((dot(n, to / sqrt(far2 + 1e-3)) + 0.3) / 1.3, 0.0);
  }
#endif
  return c;
}
`;

/** Swaying in the wind: the whole of a tree slowly, its ends quickly. */
export const SWAY = /* glsl */`
vec3 sway(vec3 p, vec3 foot, float much, float tall) {
  float gust = texture2D(uNoise, foot.xz * 0.006 - uTime * uWind.xy * 0.045).r;
  float w = uWind.z * (0.35 + 1.5 * gust * gust);
  float slow = sin(uTime * 0.9 + foot.x * 0.11 + foot.z * 0.07), quick = sin(uTime * 3.7 + p.x * 1.3 + p.z * 1.7 + p.y * 0.9);
  float h = max(p.y - foot.y, 0.0);
  vec2 by = uWind.xy * w * (h * h * 0.0016 * tall * (0.7 + 0.5 * slow) + much * (0.05 + 0.09 * quick) * (0.5 + 0.5 * tall));
  return vec3(p.x + by.x, p.y - much * w * 0.05 * (1.0 + quick), p.z + by.y);
}
`;

export type Look = {
  seen: THREE.ShaderMaterial;
  /** The same shape for the shadow maps. */
  cast: THREE.ShaderMaterial;
};
type LookOptions = {
  /** Rooted, so the wind moves it. */
  sways?: boolean;
  /** Each that falls says by `lags` which way its branches stay behind, and how far, in rad. */
  lags?: boolean;
  glow?: { value: number };
  /** Cloth tied at its edges (`trait.x` 1 in its middle): how far it bellies toward -z, and how much it flutters. */
  bellies?: { value: THREE.Vector2 };
  /** It gives way to the eye, so many metres around. */
  way?: number;
  /** The picture has several samples a pixel, so a cut-out's edge can be soft. */
  soft?: boolean;
  /** Its skin does not grow with its size: a large rock has more of it, not a coarser one. */
  even?: boolean;
  /** Drawn only up to so many metres from the eye, or only from there on: it melts into what takes its place. */
  upTo?: number;
  from?: number;
  /** A tree's crown: its leaves' cards melt away seen from their edge, and light seeps through them. */
  crown?: boolean;
  /** Its crown lets a low sun through in flecks: a lookup for every texel of its shadow, so not where pictures are dear. */
  flecks?: boolean;
  /** In the old wood moss of this colour grows on it, on what faces up; at its `foot` too, on all sides, as on a trunk. */
  moss?: THREE.Color;
  foot?: boolean;
  /** Its leaves' colour is times this in the old wood: what grows in that shade is dark, and no leaf there has turned. */
  aged?: THREE.Color;
  /** And times this on the golden plains, where every leaf has turned. */
  gilt?: THREE.Color;
  /** Many parts in one model, and where each of them is in a table (client/gloamrig.ts). Their colours, glows and bends are in there too. */
  rig?: { table: { value: THREE.Texture }; /** Where in it the first of them is told, and how many texels tell of one. */ from: { value: number }; long: { value: number } };
  /** Many that never move: a table of where each of them stands, and lists of which are drawn (client/gloamherd.ts). */
  herd?: { uStands: { value: THREE.Texture | null }; uListed: { value: THREE.Texture | null } };
};
/** How those two are laid out: so many texels wide, and so many numbers for one that stands there. */
export const HERD = { wide: 512, long: 12 } as const;
/** Where one of them stands. `uFirst`: where its kind's list begins. */
const STOOD = /* glsl */`
uniform highp sampler2D uStands, uListed; uniform highp int uFirst;
vec4 rowOf(int i) { return texelFetch(uStands, ivec2(i & ${HERD.wide - 1}, i >> ${Math.log2(HERD.wide)}), 0); }
mat4 stood() {
  int n = uFirst + gl_InstanceID, i = ${HERD.long / 4} * int(texelFetch(uListed, ivec2((n >> 2) & ${HERD.wide - 1}, n >> ${Math.log2(HERD.wide) + 2}), 0)[n & 3] + 0.5);
  vec4 a = rowOf(i), b = rowOf(i + 1), c = rowOf(i + 2);
  return mat4(a.x, b.x, c.x, 0.0, a.y, b.y, c.y, 0.0, a.z, b.z, c.z, 0.0, a.w, b.w, c.w, 1.0);
}`;
/** How that table is laid out: so many texels wide; of each thing first how wet it is, then so many texels for every part. And what is said of a corner, in one number. */
export const RIG = { wide: 512, part: 4, dyed: 1, hair: 2, snowy: 4, dry: 8 } as const;
/**
 * A corner of such a model, in place: it makes `m`, where its part is, and with that `at` and `up`, its place and normal on
 * the part; `dye`, its colour; and `vHas`, what its pixels are told: how it glows, up to where it is wet and how much, and
 * whether snow stays on it.
 */
export const RIGGED = /* glsl */`
uniform highp sampler2D uTable; uniform int uFrom, uLong; attribute vec4 part;
vec4 told(int i) { i += uFrom + gl_InstanceID * uLong; return texelFetch(uTable, ivec2(i & ${RIG.wide - 1}, i >> ${Math.log2(RIG.wide)}), 0); }
mat4 placed(int i) { vec4 a = told(i), b = told(i + 1), c = told(i + 2); return mat4(a.x, b.x, c.x, 0.0, a.y, b.y, c.y, 0.0, a.z, b.z, c.z, 0.0, a.w, b.w, c.w, 1.0); }
vec3 folded(vec3 p, float by) { float s = sin(by), c = cos(by); return vec3(p.x, c * p.y - s * p.z, s * p.y + c * p.z); }
void rigged(float free, out mat4 m, out vec3 at, out vec3 up, out vec3 dye, out vec4 has) {
  int i = int(part.x + 0.5), what = int(part.z + 0.5);
  vec4 wet = told(0), own = told(i + 3);
  m = placed(i); at = position; up = normal;
  dye = (what & ${RIG.dyed}) != 0 ? own.rgb : vec3(1.0);
  has = vec4(own.a, (what & ${RIG.dry}) != 0 ? vec2(0.0) : wet.xy, (what & ${RIG.snowy}) != 0 ? 1.0 : 0.0);
  if (part.y < -1.5) {
    // A sheet's: its point, and how the sheet faces there.
    int k = int(-part.y - 1.5); vec3 faces = told(k + 1).xyz;
    at = told(k).xyz - faces * position.y; up = faces * position.x;
  } else if (part.y > -0.5) {
    // Free ends swing away from the neck, never into it: a beard not backward, the hair behind not forward.
    mat4 hangs = placed(int(part.y + 0.5));
    vec3 swings = hangs[3].xyz; if ((what & ${RIG.hair}) != 0) swings.z = mix(min(swings.z, 0.01), max(swings.z, -0.01), smoothstep(-0.06, 0.06, at.z));
    at = mix(at, mat3(hangs) * at + swings, abs(free)); up = mix(up, mat3(hangs) * up, abs(free));
  }
  if (part.w > -0.5) {
    vec4 bend = told(int(part.w + 0.5));
    float near = bend.y * (1.0 - smoothstep(bend.x - 0.06, bend.x + 0.06, at.y)), end = bend.w * (1.0 - smoothstep(bend.z - 0.03, bend.z + 0.03, at.y));
    at.y -= bend.z; at = folded(at, end); at.y += bend.z - bend.x; at = folded(at, near); at.y += bend.x;
    up = folded(up, near + end);
  }
}`;
/** The material of models (client/gloamtypes.ts). What tells one from another are numbers, not code, but for the wind: a program costs a card half a second to make. */
export function modelLook(lit: Lit, opts: LookOptions = {}): Look {
  const uniforms = { ...apart(lit), uGlows: opts.glow ?? { value: -1 }, uEven: { value: opts.even ? 1 : 0 }, uBelly: opts.bellies ?? { value: new THREE.Vector2() }, ...(opts.rig ? { uTable: opts.rig.table, uFrom: opts.rig.from, uLong: opts.rig.long } : {}), ...opts.herd, uWay: { value: opts.way ?? 0 }, uCrown: { value: opts.crown ? 1 : 0 }, uMoss: { value: opts.moss ?? new THREE.Color(0, 0, 0) }, uMossy: { value: opts.moss ? (opts.foot ? 2 : 1) : 0 }, uAged: { value: opts.aged ?? new THREE.Color(1, 1, 1) }, uGilt: { value: opts.gilt ?? new THREE.Color(1, 1, 1) }, uSpan: { value: new THREE.Vector2(opts.from ?? -1e6, opts.upTo ?? 1e6) } };
  const vertex = /* glsl */`
    ${COMMON}
    ${SWAY}
    uniform vec3 uAged, uGilt;
    uniform float uEven;
    uniform vec2 uBelly;
    ${opts.rig ? `${RIGGED} flat varying vec4 vHas;` : ''}${opts.herd ? STOOD : ''}
    attribute vec4 trait;
    attribute vec3 color, tile${opts.lags ? ', lags' : ''};
    varying vec3 vAt, vNormal2, vColor2, vTile;
    varying vec4 vTrait, vOwn; varying float vOff;
    void main() {
      ${opts.rig ? 'mat4 m; vec3 at, up, dye; rigged(trait.x, m, at, up, dye, vHas);' : `mat4 m = ${opts.herd ? 'stood()' : 'modelMatrix'};
      #ifdef USE_INSTANCING
        m = m * instanceMatrix;
      #endif
      vec3 at = position, up = normal;
      ${opts.sways ? '' : 'at.z -= trait.x * (uBelly.x + uBelly.y * sin(uTime * 8.0 + at.x * 2.3 - at.y * 1.7));'}`}
      vec4 p = m * vec4(at, 1.0);
      ${opts.sways ? 'p.xyz = sway(p.xyz, m[3].xyz, trait.x, 1.0);' : ''}
      ${opts.lags ? `// The farther out on a branch, the more; one that points the way it falls cannot bend that way. The top bends too.
      vec3 limb = mat3(m) * vec3(at.x, 0.0, at.z), out2 = limb / max(length(limb), 1e-3);
      float tall = length(m[1].xyz) * at.y;
      p.xyz += (lags - 0.7 * out2 * dot(out2, lags)) * length(limb) + lags * tall * tall * 0.014;` : ''}
      vAt = p.xyz; vOff = length(m[3].xz - uEye.xz);
      vNormal2 = normalize(mat3(m) * up);
      float vary = fract(sin(dot(floor(m[3].xz * 4.0), vec2(12.9898, 78.233))) * 43758.5453);
      // What only some trees of a kind carry (a glow under -8 says which such part it is) is not drawn on the others.
      // A tree says which it carries by how much wider it is than deep, a five-hundredth for each of their bits
      // (client/gloamview.ts): that is all of its matrix that is the same when the axe has tipped it over, laid it
      // down or let it grow again from small, and no eye sees it.
      bool gone = false;
      ${opts.sways ? `if (trait.z < -8.0) {
        float some = floor((length(m[0].xyz) / max(length(m[2].xyz), 1e-6) - 1.0) * 500.0 + 0.5);
        gone = mod(floor(some * exp2(10.0 - floor(-trait.z))), 2.0) < 0.5;
      }` : ''}
      vColor2 = color ${opts.sways ? '* (0.84 + 0.32 * vary) * mix(vec3(1.06, 1.0, 0.9), vec3(0.94, 1.0, 1.06), fract(vary * 7.0)) * mix(vec3(1.0), uAged, smoothstep(0.25, 0.5, oldAt(m[3].xz))) * mix(vec3(1.0), uGilt, step(0.01, trait.y) * smoothstep(0.55, 0.85, plainAt(m[3].xz).x))' : ''};
      ${opts.rig ? 'vColor2 *= dye;' : ''}
      vTile = tile;
      ${opts.herd ? 'vTile.xy *= mix(1.0, max(0.7, length(m[0].xyz)), uEven);' : ''}
      vTrait = trait;
      // Where on the thing itself this is, in metres from where it grows, and how much it looked up as it stood: what
      // grows on a trunk stays where it is when the axe lays it down. Each size has its own pattern.
      float size = length(m[1].xyz);
      vOwn = vec4(position * size + vec3(57.0, 0.0, 91.0) * fract(size * 13.7), normal.y);
      gl_Position = gone ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * p;
    }`;
  const seen = new THREE.ShaderMaterial({
    uniforms, vertexShader: vertex, side: THREE.DoubleSide, alphaToCoverage: !!opts.soft,
    fragmentShader: /* glsl */`
      ${COMMON}
      ${SHADOW}
      ${SURFACE}
      ${SKINNED}
      uniform float uGlows, uWay, uCrown, uMossy;
      uniform vec3 uMoss;
      uniform vec2 uSpan; // drawn from so many metres off, and up to so many
      ${opts.rig ? 'flat varying vec4 vHas;' : ''}
      varying vec3 vAt, vNormal2, vColor2, vTile;
      varying vec4 vTrait, vOwn; varying float vOff;
      void main() {
        float grain = ign(gl_FragCoord.xy);
        if (1.0 - smoothstep(uSpan.y - 7.0, uSpan.y, vOff) <= grain || 1.0 - smoothstep(uSpan.x - 7.0, uSpan.x, vOff) > grain) discard;
        if (uWay > 0.0 && stays(vAt, uWay) <= ign(gl_FragCoord.xy + 3.7)) discard;
        // A card of leaves seen from its edge is a straight line through the crown: it is gone before it is one.
        float melt = uCrown > 0.0 && vTrait.y > 0.0 ? smoothstep(0.07, 0.3, abs(dot(normalize(cross(dFdx(vAt), dFdy(vAt)) + 1e-12), normalize(uEye - vAt)))) : 1.0;
        ${opts.soft ? '' : 'if (melt <= ign(gl_FragCoord.xy + 7.3)) discard;'}
        float skin = floor(vTile.z + 0.5);
        vec4 paint = skinAt(skin, vTile.xy);
        // A face that is closed says so by a quarter more than its skin's number.
        float there = max(cutAt(vTile.xy, paint.a), step(0.125, vTile.z - skin))${opts.soft ? ' * melt' : ''};
        if (there < ${opts.soft ? '0.02' : '0.5'}) discard;
        vec3 n = normalize(vNormal2);
        // Leaves keep the crown's normal on both sides; a solid thing is only seen from outside.
        ${opts.sways ? '' : 'n = relief(n, vAt, skin, vTile.xy, paleness(paint.rgb), 1.5);'}
        vec3 albedo = vColor2 * paint.rgb;
        // A boulder out in the weather: a warm grey and a cool one, and its edges worn pale (near an edge its rounded
        // normal has left the facet's own). Joints go through it, two sets of planes a step or two apart, so a crack
        // runs on around its corners and ends where the noise says: lines drawn along the noise itself closed into
        // rings, and were runes. Moss lies on what looks up
        // and comes out of the cracks and the dark of its skin, ragged texel by texel, the rock beside it damp, thin
        // and dark at its rim.
        bool mossed = skin == SKIN_moss;
        if (uMossy > 0.5 && uMossy < 1.5 && skin == SKIN_rock) {
          vec2 du = dFdx(vTile.xy), dv = dFdy(vTile.xy);
#ifdef BARE
          vec4 g = vec4(0.5);
#else
          vec4 g = texture2D(uNoise, vAt.xz * 0.09 + vAt.y * vec2(0.061, 0.043));
#endif
          float near = 1.0 - smoothstep(0.0, 1.5, meltsBy(du, dv)), worn = smoothstep(0.03, 0.25, 1.0 - abs(dot(normalize(cross(dFdx(vAt), dFdy(vAt)) + 1e-12), normalize(vNormal2))));
          vec2 cut = abs(fract(vec2(dot(vAt, vec3(0.5, 0.18, 0.3)), dot(vAt, vec3(-0.17, 0.12, 0.4))) + vec2(g.g, g.r) * 0.9) - 0.5) / vec2(0.61, 0.46);
          float off = min(cut.x + 0.3 * smoothstep(0.52, 0.42, g.b), cut.y + 0.3 * smoothstep(0.45, 0.55, g.g)), crack = (1.0 - smoothstep(0.012, 0.035, off)) * near, vein = 1.0 - smoothstep(0.03, 0.22, off);
          // (Its grain, texel by texel, while texels are seen.)
          float crumb = (fract(sin(dot(floor(vTile.xy * ${SKIN.toFixed(1)}), vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * near;
          albedo *= mix(vec3(1.07, 1.0, 0.9), vec3(0.9, 0.97, 1.08), smoothstep(0.35, 0.65, g.r)) * 0.78 * (1.0 + 0.14 * crumb) * (1.0 - 0.6 * crack) * (1.0 - 0.3 * vein) * (1.0 + 0.3 * worn);
          float deep = 0.9 * (normalize(vNormal2).y - 0.84) + 0.55 * (g.g - 0.5) + 0.4 * (g.b - 0.5) + 0.3 * vein + 0.2 * (g.a - 0.5) + 0.4 * (0.45 - paleness(paint.rgb)) + 0.1 * crumb - 0.3 * worn;
          deep = mix(-1.0, deep, smoothstep(${(SNOW - 12).toFixed(1)}, ${(SNOW - 26).toFixed(1)}, vAt.y));
          albedo *= mix(vec3(1.0), vec3(0.66, 0.76, 0.64), smoothstep(-0.14, 0.0, deep));
          if (deep > 0.0) { albedo = vColor2 * textureGrad(uSkins, vec3(vTile.xy, SKIN_moss), du, dv).rgb * vec3(0.9, 0.76, 0.6) * mix(0.5, 1.0, smoothstep(0.0, 0.16, deep)); mossed = true; }
        }
        // On the plains the moss on a stone has dried to ochre.
        if (mossed) albedo = mix(albedo, vec3(dot(albedo, vec3(0.3, 0.6, 0.1))) * vec3(2.3, 1.7, 0.7), plainAt(vAt.xz).x);
        // In the old wood moss has grown over what lies and stands there, but not over leaves.
        bool grows = uMossy > 1.5; // on a trunk that stands, or stood until just now: a fresh cut through it has none
        float old = uMossy > 0.0 && vTrait.y == 0.0 && !(grows && skin == ${SKINS.indexOf('logEnd').toFixed(1)}) ? oldAt(vAt.xz) : 0.0;
        if (old > 0.25) {
          vec3 on = grows ? vOwn.xyz : vAt;
          float fleck = texture2D(uNoise, on.xz * 0.61 + on.y * 0.37).g, patch2 = texture2D(uNoise, on.xz * 0.13 + on.y * 0.09).a;
          // Small cushions of it, in the grain of all skins here, some in the light and some in between.
          vec2 spot = floor(vec2(on.x + on.z, on.y + 0.3 * (on.x - on.z)) * 30.0) / 30.0;
          float pads = smoothstep(0.3, 0.7, texture2D(uNoise, spot * 1.9).r * 0.55 + texture2D(uNoise, spot * 5.3 + 0.3).g * 0.45);
          // It starts in the cracks of the bark and leaves its ridges bare for longest.
          fleck += 0.6 * (pads - 0.5) - 1.8 * (paleness(paint.rgb) - 0.37);
          float mossy = smoothstep(0.25, 0.55, old) * max(smoothstep(0.5, 0.78, (grows ? vOwn.w : vNormal2.y) + 0.4 * (fleck - 0.5) + 0.4 * (patch2 - 0.5)), grows ? 1.0 - smoothstep(0.15, 1.5, vOwn.y - 0.15 + 1.6 * (patch2 - 0.5) + 0.5 * (fleck - 0.5)) : 0.0);
          albedo = mix(albedo, uMoss * mix(vec3(0.8, 1.0, 0.8), vec3(1.9, 1.6, 0.6), smoothstep(0.3, 0.7, fleck * 0.5 + patch2 * 0.5)) * (0.2 + 0.68 * pads), step(0.5, mossy));
        }
        // The green at a standing stone's foot ends where the snow begins.
        if (skin == SKIN_stone) albedo.g = mix(albedo.g, min(albedo.g, 0.5 * (albedo.r + albedo.b) + 0.04 * albedo.g), smoothstep(${(SNOW - 14).toFixed(1)}, ${(SNOW - 4).toFixed(1)}, vAt.y));
        if (${opts.rig ? 'vHas.w > 0.5 && ' : ''}vAt.y > ${(SNOW - 15).toFixed(1)}) albedo = mix(albedo, vec3(0.6, 0.67, 0.76) * (0.9 + 0.2 * paleness(paint.rgb)), snowOn(vAt, n.y) * ${opts.sways ? '0.85' : '1.0'});
        albedo *= 1.0 - 0.3 * uWet * min(vTrait.w, 1.0);
        ${opts.rig ? `// What came out of the sea is dark with it, in tongues where it dries.
        if (vHas.z > 0.0) albedo *= 1.0 - 0.5 * vHas.z * smoothstep(0.1, -0.1, vAt.y - vHas.y + 0.7 * (texture2D(uNoise, vTile.xy * 0.19).g - 0.5));` : ''}
        // The cards of one clump of leaves ask for the sun's shadow outside their clump (a glow below 0 says how far
        // out that is, after its point where it is under -8), so they throw none on each other, and two that cross are
        // lit alike.
        seeps = uCrown;
        float lift = max(-vTrait.z, 0.0);
        vec3 c = shadeAll(vAt + n * (lift > 8.0 ? fract(lift) : lift), n, albedo, vTrait.y, vTrait.w, grain);
        float glows = ${opts.rig ? 'vHas.x' : 'uGlows'}, on = glows < 0.0 ? uNight * (0.8 + 0.2 * sin(uTime * 0.8 + vAt.x + vAt.z)) : glows;
        c += vColor2 * paint.rgb * max(vTrait.z, 0.0) * on * 6.0;
        gl_FragColor = vec4(c, there);
      }`,
  });
  const cast = new THREE.ShaderMaterial({
    uniforms, vertexShader: vertex, side: THREE.DoubleSide, colorWrite: false,
    fragmentShader: /* glsl */`
      ${COMMON}
      varying vec3 vTile;${opts.flecks ? ' varying vec3 vAt; varying vec4 vTrait;' : ''}
      void main() {
        float skin = floor(vTile.z + 0.5);
        if (texture(uSkins, vec3(vTile.xy, skin)).a < 0.5 && vTile.z - skin < 0.125) discard;
        ${opts.flecks ? `// A low sun comes through a crown in flecks, and through the one behind it too: the gaps are looked up across
        // the light, so they are gaps all along it. With the sun high a crown is as closed as it is drawn.
        // (Counted from the middle of the 64 metres around: from the far middle of the land they would slide along the
        // ground as the sun turns.)
        float low = step(0.001, vTrait.y) * (1.0 - smoothstep(0.35, 0.6, uDir.y));
        if (low > 0.0) {
          vec3 across = 0.2 * normalize(cross(uDir, vec3(0.0, 1.0, 0.0))), over = cross(uDir, across), from = (fract(vAt / 64.0) - 0.5) * 64.0;
          // (How fine to read is told: where one such square meets the next it would be measured wrong, along a straight line.)
          vec2 at = vec2(dot(vAt, across), dot(vAt, over));
          if (textureGrad(uNoise, vec2(dot(from, across), dot(from, over)), dFdx(at), dFdy(at)).g < mix(0.2, 0.53, low)) discard;
        }` : ''}
        gl_FragColor = vec4(1.0);
      }`,
  });
  return { seen, cast };
}

/** One of the sun's two shadow maps: a square `reach` metres to each side of a spot, looked at from the sun. */
export function shadowMap(size: number, reach: number, /** What throws shadows onto it. */ layers: readonly number[]) {
  // (Only its depths are wanted. But it has to have a picture too: as small a one as can be.)
  const target = new THREE.WebGLRenderTarget(size, size, { depthBuffer: true, generateMipmaps: false, format: THREE.RedFormat });
  const depth = new THREE.DepthTexture(size, size, THREE.UnsignedIntType);
  depth.compareFunction = THREE.LessEqualCompare;
  depth.minFilter = depth.magFilter = THREE.LinearFilter;
  target.depthTexture = depth;
  const deep = 220;
  const camera = new THREE.OrthographicCamera(-reach, reach, reach, -reach, 1, deep * 2);
  camera.layers.disableAll();
  for (const l of layers) camera.layers.enable(l);
  const at = new THREE.Matrix4(), half = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
  const flat = new THREE.Vector3(), eye = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  return {
    target, camera, at,
    /** Turned to `dir`, over `spot`: moved by whole texels only, so its edges do not crawl as one walks. */
    aim(spot: THREE.Vector3, dir: THREE.Vector3): void {
      camera.position.set(0, 0, 0);
      camera.up.copy(up);
      camera.lookAt(eye.copy(dir).negate());
      camera.updateMatrixWorld();
      flat.copy(spot).applyMatrix4(camera.matrixWorldInverse);
      const texel = (reach * 2) / size;
      flat.x = Math.round(flat.x / texel) * texel;
      flat.y = Math.round(flat.y / texel) * texel;
      flat.applyMatrix4(camera.matrixWorld);
      camera.position.copy(flat).addScaledVector(dir, deep);
      camera.updateMatrixWorld();
      at.copy(half).multiply(camera.projectionMatrix).multiply(camera.matrixWorldInverse);
    },
    dispose(): void { depth.dispose(); target.dispose(); },
  };
}

/** What a fire sees around it, six ways in one map, three beside each other in two rows. */
export function fireMap(size: number, reach: number) {
  const target = new THREE.WebGLRenderTarget(size * 3, size * 2, { depthBuffer: true, generateMipmaps: false, format: THREE.RedFormat });
  const depth = new THREE.DepthTexture(size * 3, size * 2, THREE.UnsignedIntType);
  depth.compareFunction = THREE.LessEqualCompare;
  depth.minFilter = depth.magFilter = THREE.LinearFilter;
  target.depthTexture = depth;
  target.scissorTest = true;
  const ways: readonly (readonly [number, number, number])[] = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
  const cameras = ways.map(([x, y]) => { const c = new THREE.PerspectiveCamera(92, 1, 0.25, reach); c.up.set(0, y ? 0 : 1, y ? 1 : 0); c.layers.set(1); void x; return c; });
  const at = ways.map(() => new THREE.Matrix4()), into = new THREE.Matrix4(), look = new THREE.Vector3();
  return {
    target, at,
    /** Draws all six from a spot. */
    see(renderer: THREE.WebGLRenderer, scene: THREE.Scene, spot: THREE.Vector3): void {
      target.viewport.set(0, 0, size * 3, size * 2);
      target.scissor.copy(target.viewport);
      renderer.setRenderTarget(target);
      renderer.clear(true, true, false);
      cameras.forEach((c, i) => {
        const x = i % 3, y = Math.floor(i / 3), way = ways[i]!;
        c.position.copy(spot);
        c.lookAt(look.set(spot.x + way[0], spot.y + way[1], spot.z + way[2]));
        c.updateMatrixWorld();
        target.viewport.set(x * size, y * size, size, size);
        target.scissor.copy(target.viewport);
        renderer.setRenderTarget(target);
        renderer.render(scene, c);
        into.set(1 / 6, 0, 0, (x + 0.5) / 3, 0, 1 / 4, 0, (y + 0.5) / 2, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
        at[i]!.copy(into).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse);
      });
    },
    dispose(): void { depth.dispose(); target.dispose(); },
  };
}
