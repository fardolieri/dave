// How GLOAM is lit: one set of numbers every shader shares (`Lit`), the pieces of GLSL they are made of (the sky, clouds'
// shadows, the sun's shadow maps, the shading of a surface), and the material of everything that is a model
// (client/gloamtypes.ts), in two versions: seen, and as the sun sees it, for the shadow maps.
import * as THREE from 'three';
import { LAND, hash } from '../core/gloam';
import type { Land } from '../core/gloam';

/** Fires and lamps the shaders know at once: the nearest ones. */
export const FIRES = 4;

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

export type Lit = ReturnType<typeof litUniforms>;
export function litUniforms(noise: THREE.Texture, land: THREE.Texture) {
  const u = <T>(value: T): { value: T } => ({ value });
  return {
    uNoise: u(noise), uLand: u(land),
    uTime: u(0), uEye: u(new THREE.Vector3()),
    /** Which way the wind goes, and how hard. */
    uWind: u(new THREE.Vector3(0.8, 0.6, 0.3)),
    uDir: u(new THREE.Vector3(0, 1, 0)), uSun: u(new THREE.Vector3(0, 1, 0)), uMoon: u(new THREE.Vector3(0, 1, 0)),
    uKey: u(new THREE.Color()), uUp: u(new THREE.Color()), uRim: u(new THREE.Color()), uGlow: u(new THREE.Color()), uShade: u(new THREE.Color()),
    uNight: u(0), uCloud: u(0), uWet: u(0), uFlash: u(0),
    uHaze: u(new THREE.Vector4()),
    uNear: u<THREE.Texture | null>(null), uFar: u<THREE.Texture | null>(null),
    uNearAt: u(new THREE.Matrix4()), uFarAt: u(new THREE.Matrix4()),
    uShadows: u(1),
    uFire: u(Array.from({ length: FIRES }, () => new THREE.Vector4(0, -999, 0, 1))),
    uFireCol: u(Array.from({ length: FIRES }, () => new THREE.Color(0, 0, 0))),
  };
}

/** What every shader below may use. */
export const COMMON = /* glsl */`
precision highp float;
precision highp sampler2DShadow;
uniform sampler2D uNoise, uLand;
uniform float uTime, uNight, uCloud, uWet, uFlash, uShadows;
uniform vec3 uEye, uWind, uDir, uSun, uMoon, uKey, uUp, uRim, uGlow, uShade;
uniform vec4 uHaze; // haze per metre, mist per metre, the mist's top, how wide its edge
uniform sampler2DShadow uNear, uFar;
uniform mat4 uNearAt, uFarAt;
uniform vec4 uFire[${FIRES}];
uniform vec3 uFireCol[${FIRES}];
float sq(float v) { return v * v; }
float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
float landAt(vec2 xz) {
  vec2 g = clamp((xz + ${(LAND / 2).toFixed(1)}) / 2.0, vec2(0.0), vec2(${(LAND / 2).toFixed(1)} - 0.001));
  ivec2 i = ivec2(g); vec2 f = g - vec2(i);
  float a = texelFetch(uLand, i, 0).r, b = texelFetch(uLand, i + ivec2(1, 0), 0).r;
  float c = texelFetch(uLand, i + ivec2(0, 1), 0).r, d = texelFetch(uLand, i + ivec2(1, 1), 0).r;
  return f.x + f.y <= 1.0 ? a + (b - a) * f.x + (c - a) * f.y : d + (c - d) * (1.0 - f.x) + (b - d) * (1.0 - f.y);
}
/* How much of the sun gets through the clouds over a spot: their shadows drift over the land. */
float cloudShade(vec3 p) {
  vec2 q = (p.xz + uDir.xz * (90.0 - p.y) / max(uDir.y, 0.16)) * 0.0021 + uTime * uWind.xy * 0.0016;
  float n = texture2D(uNoise, q).r * 0.65 + texture2D(uNoise, q * 2.7 + 0.31).g * 0.35;
  return mix(1.0, smoothstep(0.62, 0.36, n), 0.72 * smoothstep(0.08, 0.5, uCloud) * (1.0 - 0.6 * smoothstep(0.75, 1.0, uCloud)));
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
vec3 skyIn(vec3 d, float fine) {
  vec3 c = airIn(d);
  float up = max(d.y, 0.0);
  float s = dot(d, uSun), m = dot(d, uMoon);
  // Clouds lie on a flat ceiling, two layers of them, thinner toward the sun, whose light edges them.
  float far = 1.0 / (up + 0.09);
  vec2 q = d.xz * far * 0.055 + uTime * uWind.xy * 0.00055 + uEye.xz * 0.00004;
  float a = texture2D(uNoise, q).r * 0.6 + texture2D(uNoise, q * 2.9 + 0.17).g * 0.28 + texture2D(uNoise, q * 9.0 - uTime * 0.0004).b * 0.12 * fine;
  vec2 to = normalize(uDir.xz + 1e-4) * 0.012;
  float b = texture2D(uNoise, q + to).r * 0.6 + texture2D(uNoise, (q + to) * 2.9 + 0.17).g * 0.28;
  float edge = mix(0.63, 0.24, uCloud);
  float thick = smoothstep(edge, edge + mix(0.2, 0.34, uCloud), a) * smoothstep(0.0, 0.13, up);
  float lit = clamp((a * 0.88 - b) * 5.0 + 0.45, 0.0, 1.0);
  float near = pow(max(dot(d, uDir), 0.0), 6.0);
  vec3 body = mix(uShade * 1.25 + uRim * 0.32, uShade * 1.1, uCloud);
  vec3 light = uKey * (0.13 + 0.3 * near) + uGlow * (0.1 + 0.4 * near);
  vec3 cloud = body + light * lit * mix(1.0, 0.35, thick * uCloud);
  // Stars, and behind the clouds the two that wander.
  if (uNight > 0.01 && fine > 0.5) {
    vec3 g = d * 190.0, id = floor(g);
    float r = fract(sin(dot(id, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
    float star = step(0.9965, r) * smoothstep(0.5, 0.12, length(fract(g) - 0.5)) * (0.6 + 0.4 * sin(uTime * (1.0 + 3.0 * fract(r * 91.0)) + r * 900.0));
    c += vec3(0.75, 0.88, 1.0) * star * 0.55 * uNight * smoothstep(0.02, 0.3, up);
  }
  c += (uGlow * 5.0 + uKey * 3.0) * smoothstep(0.99955, 0.99975, s) * (1.0 - uNight) * fine;
  float disc = smoothstep(0.99925, 0.9994, m);
  c += vec3(0.8, 0.92, 1.0) * disc * (0.55 + 0.45 * texture2D(uNoise, d.xy * 7.0).g) * 1.5 * uNight * fine;
  c = mix(c, cloud, thick * mix(0.85, 0.97, uCloud));
  return c + uFlash * vec3(0.5, 0.6, 0.85) * (0.3 + 0.7 * thick);
}
`;

/** The sun's shadow on a spot: two maps, a fine one around the wayfarer and a coarse one beyond. */
export const SHADOW = /* glsl */`
float inMap(sampler2DShadow map, vec3 c) { return texture(map, c); }
bool inside(vec3 c, float e) { return all(greaterThan(c, vec3(e, e, 0.0))) && all(lessThan(c, vec3(1.0 - e, 1.0 - e, 1.0))); }
/* One look, for the haze. */
float sunThrough(vec3 p) {
  if (uShadows < 0.5) return 1.0;
  vec3 c = (uNearAt * vec4(p, 1.0)).xyz;
  if (inside(c, 0.01)) return inMap(uNear, c);
  c = (uFarAt * vec4(p, 1.0)).xyz;
  return inside(c, 0.01) ? inMap(uFar, c) : 1.0;
}
/* Many, turned from pixel to pixel, for a surface. */
float sunOn(vec3 p, vec3 n, float turn) {
  if (uShadows < 0.5) return 1.0;
  float slope = 1.0 - max(dot(n, uDir), 0.0);
  vec3 c = (uNearAt * vec4(p + n * (0.03 + 0.09 * slope), 1.0)).xyz;
  bool fine = inside(c, 0.02);
  if (!fine) { c = (uFarAt * vec4(p + n * (0.25 + 0.5 * slope), 1.0)).xyz; if (!inside(c, 0.01)) return 1.0; }
  float sum = 0.0, a = turn * 6.2832;
  for (int i = 0; i < 6; i++) {
    float r = sqrt((float(i) + 0.5) / 6.0) * (fine ? 0.0016 : 0.0014);
    vec3 q = vec3(c.xy + vec2(cos(a), sin(a)) * r, c.z);
    sum += fine ? inMap(uNear, q) : inMap(uFar, q);
    a += 2.39996;
  }
  return sum / 6.0;
}
`;

/** A surface's colour in all the light there is. */
export const SURFACE = /* glsl */`
vec3 shadeAll(vec3 p, vec3 n, vec3 albedo, float through, float shine, float turn) {
  vec3 v = normalize(uEye - p);
  float sun = sunOn(p, n, turn) * cloudShade(p);
  float d = dot(n, uDir);
  // Light wraps a little around what lets some through.
  float front = max((d + through * 0.35) / (1.0 + through * 0.35), 0.0);
  float back = through * pow(max(dot(-v, uDir), 0.0), 3.0) * (0.55 + 0.45 * max(-d, 0.0));
  vec3 c = albedo * uKey * sun * (front + back * vec3(1.35, 1.15, 0.6));
  // The sky from above, the ground's own light from below, and the horizon's from the side.
  float up = n.y * 0.5 + 0.5;
  vec3 sky = mix(uShade * vec3(0.52, 0.5, 0.42), uShade * 1.18 + uUp * 0.24, up) + uRim * 0.1 * (1.0 - abs(n.y));
  c += albedo * sky * (1.0 + uFlash * 9.0);
  // Rain leaves a gloss, and so does low sun on anything seen edge on.
  vec3 h = normalize(v + uDir);
  float edge = pow(clamp(1.0 - dot(n, v), 0.0, 1.0), 4.0);
  float gloss = shine * uWet;
  c += uKey * sun * pow(max(dot(n, h), 0.0), mix(12.0, 70.0, gloss)) * (0.02 + 0.5 * gloss) * step(0.0, d);
  c += (uRim + uUp) * edge * (0.05 + 0.3 * gloss) * (0.35 + 0.65 * up);
  for (int i = 0; i < ${FIRES}; i++) {
    vec3 to = uFire[i].xyz - p;
    float far = length(to);
    if (far > uFire[i].w) continue;
    vec3 l = to / max(far, 0.01);
    float fall = sq(1.0 - sq(sq(far / uFire[i].w))) / (0.6 + far * far);
    c += albedo * uFireCol[i] * fall * (max((dot(n, l) + 0.3) / 1.3, 0.0) + through * 0.35);
  }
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
/** The material of models (client/gloamtypes.ts). `sways`: rooted, so the wind moves it. `own`: a colour laid over it. */
export function modelLook(lit: Lit, opts: { sways?: boolean; own?: THREE.Color; glow?: { value: number } } = {}): Look {
  const uniforms = { ...lit, uOwn: { value: opts.own ?? new THREE.Color(1, 1, 1) }, uGlows: opts.glow ?? { value: -1 } };
  const vertex = /* glsl */`
    ${COMMON}
    ${SWAY}
    attribute vec4 trait;
    attribute vec3 color;
    varying vec3 vAt, vNormal2, vColor2;
    varying vec4 vTrait;
    void main() {
      mat4 m = modelMatrix;
      #ifdef USE_INSTANCING
        m = m * instanceMatrix;
      #endif
      vec4 p = m * vec4(position, 1.0);
      ${opts.sways ? 'p.xyz = sway(p.xyz, m[3].xyz, trait.x, 1.0);' : ''}
      vAt = p.xyz;
      vNormal2 = normalize(mat3(m) * normal);
      float vary = fract(sin(dot(floor(m[3].xz * 4.0), vec2(12.9898, 78.233))) * 43758.5453);
      vColor2 = color ${opts.sways ? '* (0.84 + 0.32 * vary) * mix(vec3(1.06, 1.0, 0.9), vec3(0.94, 1.0, 1.06), fract(vary * 7.0))' : ''};
      vTrait = trait;
      gl_Position = projectionMatrix * viewMatrix * p;
    }`;
  const seen = new THREE.ShaderMaterial({
    uniforms, vertexShader: vertex, side: THREE.DoubleSide,
    fragmentShader: /* glsl */`
      ${COMMON}
      ${SHADOW}
      ${SURFACE}
      uniform vec3 uOwn;
      uniform float uGlows;
      varying vec3 vAt, vNormal2, vColor2;
      varying vec4 vTrait;
      void main() {
        vec3 n = normalize(vNormal2);
        // Leaves keep the crown's normal on both sides; a solid thing is only seen from outside.
        vec3 albedo = vColor2 * uOwn;
        float grain = texture2D(uNoise, vAt.xz * 0.35 + vAt.y * 0.21).a;
        albedo *= 0.86 + 0.28 * grain;
        albedo *= 1.0 - 0.3 * uWet * vTrait.w;
        vec3 c = shadeAll(vAt, n, albedo, vTrait.y, vTrait.w, ign(gl_FragCoord.xy));
        float on = uGlows < 0.0 ? uNight * (0.8 + 0.2 * sin(uTime * 0.8 + vAt.x + vAt.z)) : uGlows;
        c += vColor2 * vTrait.z * on * 6.0;
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  const cast = new THREE.ShaderMaterial({ uniforms, vertexShader: vertex, side: THREE.DoubleSide, colorWrite: false, fragmentShader: 'void main() { gl_FragColor = vec4(1.0); }' });
  return { seen, cast };
}

/** One of the sun's two shadow maps: a square `reach` metres to each side of a spot, looked at from the sun. */
export function shadowMap(size: number, reach: number) {
  const target = new THREE.WebGLRenderTarget(size, size, { depthBuffer: true, generateMipmaps: false });
  const depth = new THREE.DepthTexture(size, size, THREE.UnsignedIntType);
  depth.compareFunction = THREE.LessEqualCompare;
  depth.minFilter = depth.magFilter = THREE.LinearFilter;
  target.depthTexture = depth;
  const deep = 220;
  const camera = new THREE.OrthographicCamera(-reach, reach, reach, -reach, 1, deep * 2);
  camera.layers.set(1); // only what throws a shadow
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
