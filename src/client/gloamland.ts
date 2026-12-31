// GLOAM's ground and what covers it: the land, the sea around it, the grass, which grows wherever one walks, the rain and
// what drifts in the air. Grass, rain and motes are thrown around the eye by the graphics card itself: each has a fixed
// place in a square that repeats, so nothing is moved from here as one walks.
import * as THREE from 'three';
import { CAMP, LAND, hash, type Land } from '../core/gloam';
import { COMMON, SHADOW, SKY, SURFACE, SWAY, type Lit } from './gloamlight';
import type { Model } from './gloamtypes';

/** What the ground looks like where: shared by the land and the grass on it, so the two never part. */
const GROUND = /* glsl */`
uniform vec3 uGrass, uDry, uMoss, uSand, uWetSand, uRock, uSoil;
/* How much grass grows at a spot, 0 to 1. */
float grassy(vec2 xz, float y, float up) {
  float n = texture2D(uNoise, xz * 0.013).g;
  float path = smoothstep(2.0, 5.5, length(xz - vec2(${CAMP.x.toFixed(1)}, ${CAMP.z.toFixed(1)})) + 3.0 * (n - 0.5));
  return smoothstep(1.5, 2.9, y + (n - 0.5) * 1.6) * smoothstep(0.76, 0.88, up) * path * smoothstep(0.24, 0.42, n + 0.12);
}
vec3 turf(vec2 xz, float y) {
  float a = texture2D(uNoise, xz * 0.0052).r, b = texture2D(uNoise, xz * 0.021 + 0.4).g;
  vec3 c = mix(uGrass, uDry, smoothstep(0.38, 0.66, a * 0.7 + b * 0.3 + y * 0.004));
  return mix(c, uMoss, smoothstep(0.5, 0.72, b) * 0.6);
}
`;

export type Palette = Record<'grass' | 'dry' | 'moss' | 'sand' | 'wetSand' | 'rock' | 'soil', THREE.Color>;
const groundUniforms = (p: Palette) => ({
  uGrass: { value: p.grass }, uDry: { value: p.dry }, uMoss: { value: p.moss }, uSand: { value: p.sand }, uWetSand: { value: p.wetSand }, uRock: { value: p.rock }, uSoil: { value: p.soil },
});

export function landMesh(land: Land, lit: Lit, palette: Palette): { mesh: THREE.Mesh; cast: THREE.ShaderMaterial } {
  const w = land.n + 1, cell = LAND / land.n;
  const place = new Float32Array(w * w * 3), normal = new Float32Array(w * w * 3), index = new Uint32Array(land.n * land.n * 6);
  const h = (i: number, j: number) => land.heights[Math.min(land.n, Math.max(0, j)) * w + Math.min(land.n, Math.max(0, i))]!;
  for (let j = 0; j < w; j++) for (let i = 0; i < w; i++) {
    const o = (j * w + i) * 3, nx = h(i - 1, j) - h(i + 1, j), nz = h(i, j - 1) - h(i, j + 1), ny = 2 * cell, l = Math.hypot(nx, ny, nz);
    place[o] = i * cell - LAND / 2; place[o + 1] = h(i, j); place[o + 2] = j * cell - LAND / 2;
    normal[o] = nx / l; normal[o + 1] = ny / l; normal[o + 2] = nz / l;
  }
  let k = 0;
  for (let j = 0; j < land.n; j++) for (let i = 0; i < land.n; i++) {
    const a = j * w + i, b = a + 1, c = a + w, d = c + 1;
    index[k++] = a; index[k++] = c; index[k++] = b; index[k++] = b; index[k++] = c; index[k++] = d;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(place, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  g.setIndex(new THREE.BufferAttribute(index, 1));
  const vertexShader = 'varying vec3 vAt, vUp; void main() { vAt = position; vUp = normal; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }';
  const seen = new THREE.ShaderMaterial({
    uniforms: { ...lit, ...groundUniforms(palette) }, vertexShader,
    fragmentShader: /* glsl */`
      ${COMMON} ${SHADOW} ${SURFACE} ${GROUND}
      varying vec3 vAt, vUp;
      void main() {
        vec3 n = normalize(vUp);
        vec4 a = texture2D(uNoise, vAt.xz * 0.045), b = texture2D(uNoise, vAt.xz * 0.21 + vAt.y * 0.05), f = texture2D(uNoise, vAt.xz * 0.9);
        float far = length(uEye - vAt), fine = 1.0 - smoothstep(18.0, 60.0, far);
        // Uneven underfoot: the slope of the noise bends the way it faces.
        vec2 bump = (vec2(b.r, b.g) - 0.5) * 0.34 + (vec2(f.g, f.b) - 0.5) * 0.4 * fine;
        n = normalize(n + vec3(bump.x, 0.0, bump.y) * (0.6 + 0.9 * (1.0 - n.y)));
        float grass = grassy(vAt.xz, vAt.y, vUp.y);
        vec3 sand = mix(uWetSand, uSand, smoothstep(0.25, 1.15, vAt.y + 0.4 * (a.g - 0.5) + 0.07 * sin(uTime * 0.5)));
        vec3 bare = mix(uSoil, sand, smoothstep(2.7, 1.5, vAt.y + 1.4 * (a.r - 0.5)));
        // Rock lies in bands where it is steep.
        float band = texture2D(uNoise, vec2(vAt.y * 0.09 + a.r * 0.35, (vAt.x + vAt.z) * 0.007)).g;
        vec3 rock = uRock * (0.62 + 0.8 * band) * (0.82 + 0.36 * b.a);
        float steep = smoothstep(0.86, 0.72, vUp.y + 0.12 * (b.r - 0.5));
        vec3 c = mix(bare * (0.8 + 0.4 * b.g), turf(vAt.xz, vAt.y) * (0.72 + 0.42 * f.a), grass);
        c = mix(c, rock, steep);
        c *= 0.88 + 0.24 * a.b;
        float wet = max(uWet, smoothstep(0.7, 0.1, vAt.y));
        c *= 1.0 - 0.28 * uWet;
        vec3 o = shadeAll(vAt, n, c, 0.0, (1.0 - grass * 0.75) * wet, ign(gl_FragCoord.xy));
        gl_FragColor = vec4(o, 1.0);
      }`,
  });
  const cast = new THREE.ShaderMaterial({ vertexShader, fragmentShader: 'void main() { gl_FragColor = vec4(1.0); }', colorWrite: false, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(g, seen);
  mesh.frustumCulled = false;
  return { mesh, cast };
}

export function seaMesh(lit: Lit): THREE.Mesh {
  // Fine where one stands on the shore, wide enough to reach the horizon.
  const g = new THREE.RingGeometry(0.1, 1900, 72, 40);
  const p = g.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), r = Math.hypot(x, y) / 1900, s = r * r; p.setXYZ(i, x * s, 0, -y * s); }
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms: lit, transparent: true, side: THREE.DoubleSide,
    vertexShader: /* glsl */`
      ${COMMON}
      varying vec3 vAt;
      void main() {
        vec3 p = position + vec3(uEye.x, 0.0, uEye.z);
        float far = length(position.xz);
        p.y = (sin(p.x * 0.16 + uTime * 0.9) + sin(p.z * 0.21 - uTime * 0.75 + p.x * 0.05)) * 0.055 * (0.6 + uWind.z) * smoothstep(260.0, 20.0, far);
        vAt = p;
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: /* glsl */`
      ${COMMON} ${SKY} ${SHADOW}
      varying vec3 vAt;
      void main() {
        vec3 to = vAt - uEye; float far = length(to); vec3 d = to / far;
        float calm = 1.0 / (1.0 + far * 0.012);
        vec2 w1 = vAt.xz * 0.034 + uTime * vec2(0.011, 0.007), w2 = vAt.xz * 0.083 - uTime * vec2(0.013, -0.009), w3 = vAt.xz * 0.31 + uTime * vec2(0.03, 0.022);
        float e = 0.006;
        vec2 s1 = vec2(texture2D(uNoise, w1 + vec2(e, 0.0)).g - texture2D(uNoise, w1 - vec2(e, 0.0)).g, texture2D(uNoise, w1 + vec2(0.0, e)).g - texture2D(uNoise, w1 - vec2(0.0, e)).g);
        vec2 s2 = vec2(texture2D(uNoise, w2 + vec2(e, 0.0)).b - texture2D(uNoise, w2 - vec2(e, 0.0)).b, texture2D(uNoise, w2 + vec2(0.0, e)).b - texture2D(uNoise, w2 - vec2(0.0, e)).b);
        vec2 s3 = (texture2D(uNoise, w3).ba - 0.5) * 0.1;
        vec2 slope = (s1 * 2.4 + s2 * 1.1 + s3 * calm) * (0.55 + 0.9 * uWind.z);
        vec3 n = normalize(vec3(-slope.x, 1.0, -slope.y));
        vec3 r = reflect(d, n); r.y = abs(r.y) + 0.015; r = normalize(r);
        float facing = clamp(dot(-d, n), 0.0, 1.0), mirror = 0.025 + 0.975 * pow(1.0 - facing, 5.0);
        bool inLand = max(abs(vAt.x), abs(vAt.z)) < ${(LAND / 2 - 1).toFixed(1)};
        float deep = inLand ? vAt.y - landAt(vAt.xz) : 14.0;
        float sun = sunOn(vAt, vec3(0.0, 1.0, 0.0), ign(gl_FragCoord.xy)) * cloudShade(vAt);
        vec3 lit = uKey * max(uDir.y, 0.0) * sun * 0.5 + uShade * 0.9 + uUp * 0.3;
        vec3 water = mix(vec3(0.05, 0.2, 0.19), vec3(0.008, 0.05, 0.075), smoothstep(0.5, 9.0, deep)) * lit;
        // Low sun shines through the swell.
        water += vec3(0.02, 0.14, 0.1) * uKey * sun * pow(max(dot(d, uDir), 0.0), 4.0) * 0.12;
        vec3 c = mix(water, skyIn(r, 0.0), mirror);
        vec3 h = normalize(uDir - d);
        c += uKey * sun * (pow(max(dot(n, h), 0.0), 420.0) * 16.0 + pow(max(dot(n, h), 0.0), 60.0) * 0.55) * (0.3 + 0.7 * mirror + 0.2);
        // The surf runs up the sand and back.
        float beat = uTime * 0.42 + texture2D(uNoise, vAt.xz * 0.012).r * 7.0, run2 = 0.5 + 0.5 * sin(beat);
        float lace = texture2D(uNoise, vAt.xz * 0.16 + uTime * 0.012).a * 0.6 + texture2D(uNoise, vAt.xz * 0.05 - uTime * 0.01).b * 0.4;
        float foam = smoothstep(0.5 + 0.35 * run2, 0.04, deep) * smoothstep(0.3, 0.62, lace + 0.2);
        foam += smoothstep(0.09, 0.0, abs(deep - 0.75 - 0.75 * fract(-beat / 6.2832 + 0.2))) * smoothstep(0.42, 0.66, lace) * 0.55 * smoothstep(1.9, 0.9, deep);
        c = mix(c, vec3(0.86, 0.92, 0.92) * (uKey * max(uDir.y, 0.12) * sun * 0.75 + uShade * 1.5), clamp(foam, 0.0, 1.0) * 0.82);
        for (int i = 0; i < ${2}; i++) {
          vec3 q = uFire[i].xyz - vAt; float l = length(q);
          c += uFireCol[i] * pow(max(dot(r, q / l), 0.0), 40.0) * 2.0 * sq(max(1.0 - l / (uFire[i].w * 2.4), 0.0)) / (1.0 + l);
        }
        gl_FragColor = vec4(c, clamp(smoothstep(-0.02, 0.5, deep) * 0.75 + mirror + foam + smoothstep(0.6, 3.0, deep) * 0.25, 0.0, 1.0));
      }`,
  }));
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  return mesh;
}

/** `count` tufts in a square `reach` metres wide around the eye. */
export function grassMesh(tuft: Model, count: number, reach: number, lit: Lit, palette: Palette): THREE.Mesh {
  const g = new THREE.InstancedBufferGeometry();
  g.index = tuft.index;
  for (const k of ['position', 'normal', 'color', 'trait']) g.setAttribute(k, tuft.getAttribute(k));
  const seat = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) for (let c = 0; c < 4; c++) seat[i * 4 + c] = hash(i, c, 60);
  g.setAttribute('seat', new THREE.InstancedBufferAttribute(seat, 4));
  g.instanceCount = count;
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms: { ...lit, ...groundUniforms(palette) }, side: THREE.DoubleSide,
    vertexShader: /* glsl */`
      ${COMMON} ${SWAY} ${GROUND}
      attribute vec4 seat, trait; attribute vec3 color;
      varying vec3 vAt, vUp, vTint; varying float vTip;
      void main() {
        vec2 xz = uEye.xz + mod(seat.xy * ${reach.toFixed(1)} - uEye.xz + ${(reach / 2).toFixed(1)}, ${reach.toFixed(1)}) - ${(reach / 2).toFixed(1)};
        float y = landAt(xz), e = 1.5;
        vec3 up = normalize(vec3(landAt(xz - vec2(e, 0.0)) - landAt(xz + vec2(e, 0.0)), 2.0 * e, landAt(xz - vec2(0.0, e)) - landAt(xz + vec2(0.0, e))));
        float grows = grassy(xz, y, up.y);
        float far = length(xz - uEye.xz), size = step(seat.z * 0.85, grows) * (0.55 + 0.75 * seat.w) * (0.45 + 0.55 * grows);
        size *= 1.0 - smoothstep(${(reach * 0.36).toFixed(1)}, ${(reach * 0.5).toFixed(1)}, far);
        float a = seat.z * 40.0, s = sin(a), c = cos(a);
        vec3 q = position * vec3(1.15, 1.0, 1.15) * size;
        vec3 p = vec3(xz.x + q.x * c - q.z * s, y + q.y - 0.03, xz.y + q.x * s + q.z * c);
        p = sway(p, vec3(xz.x, y, xz.y), trait.x * 1.7 * size, 0.0);
        // A gust runs through it in waves.
        float gust = texture2D(uNoise, xz * 0.012 - uTime * uWind.xy * 0.06).g;
        p.xz += uWind.xy * uWind.z * trait.x * size * 0.55 * smoothstep(0.35, 0.8, gust);
        vAt = p; vUp = up; vTip = trait.x;
        vTint = turf(xz, y) * (0.86 + 0.3 * seat.w) * mix(0.55, 1.28, trait.x) * (1.0 + 0.22 * smoothstep(0.45, 0.8, gust) * uWind.z);
        gl_Position = size <= 0.02 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: /* glsl */`
      ${COMMON} ${SHADOW} ${SURFACE}
      varying vec3 vAt, vUp, vTint; varying float vTip;
      void main() { gl_FragColor = vec4(shadeAll(vAt, normalize(vUp), vTint * (1.0 - 0.2 * uWet), 0.25 + 0.6 * vTip, 0.5, ign(gl_FragCoord.xy)), 1.0); }`,
  }));
  mesh.frustumCulled = false;
  return mesh;
}

/** Rain: streaks that fall around the eye. */
export function rainMesh(count: number, lit: Lit): THREE.Mesh {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, 0, 1, 0]), 3));
  const seat = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) for (let c = 0; c < 4; c++) seat[i * 4 + c] = hash(i, c, 61);
  g.setAttribute('seat', new THREE.InstancedBufferAttribute(seat, 4));
  g.instanceCount = count;
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms: { ...lit, uRain: { value: 0 } }, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: /* glsl */`
      ${COMMON}
      uniform float uRain; attribute vec4 seat; varying float vA;
      void main() {
        vec3 box = vec3(26.0, 18.0, 26.0);
        vec3 fall = vec3(uWind.x * uWind.z * 5.0, -17.0 - 5.0 * seat.w, uWind.y * uWind.z * 5.0);
        vec3 p = uEye + mod(seat.xyz * box + fall * uTime - uEye + box * 0.5, box) - box * 0.5;
        vec3 along = normalize(fall), side = normalize(cross(along, p - uEye));
        float far = length(p - uEye);
        vA = step(seat.w, uRain) * smoothstep(0.6, 2.2, far) * smoothstep(13.0, 7.0, far) * step(landAt(p.xz), p.y);
        p += side * position.x * 0.0055 * (0.6 + far * 0.13) - along * position.y * 0.62;
        gl_Position = vA <= 0.0 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: `${COMMON} varying float vA; void main() { gl_FragColor = vec4(uShade * 1.9 + uRim * 0.55 + uKey * 0.04, 0.34 * vA); }`,
  }));
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;
  return mesh;
}

/** What drifts in the air: dust and seeds that catch the sun by day, small lights over the grass by night. */
export function moteMesh(count: number, lit: Lit): THREE.Points {
  const g = new THREE.BufferGeometry(), seat = new Float32Array(count * 3), more = new Float32Array(count);
  for (let i = 0; i < count; i++) { for (let c = 0; c < 3; c++) seat[i * 3 + c] = hash(i, c, 62); more[i] = hash(i, 9, 62); }
  g.setAttribute('position', new THREE.BufferAttribute(seat, 3));
  g.setAttribute('more', new THREE.BufferAttribute(more, 1));
  const points = new THREE.Points(g, new THREE.ShaderMaterial({
    uniforms: { ...lit, uTall: { value: 600 }, uRain: { value: 0 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */`
      ${COMMON}
      uniform float uTall, uRain; attribute float more; varying vec4 vC;
      void main() {
        vec3 box = vec3(38.0, 9.0, 38.0), drift = vec3(sin(uTime * 0.31 + more * 40.0), 0.5 * sin(uTime * 0.43 + more * 90.0), cos(uTime * 0.27 + more * 70.0)) * 0.8;
        vec2 xz = uEye.xz + mod(position.xz * box.xz + drift.xz + uTime * uWind.xy * uWind.z * 0.8 * (1.0 - uNight) - uEye.xz + box.xz * 0.5, box.xz) - box.xz * 0.5;
        float ground = max(landAt(xz), 0.0), fly = step(0.8, more) * uNight;
        vec3 p = vec3(xz.x, ground + 0.25 + position.y * mix(box.y, 1.7, uNight) + drift.y * 0.4, xz.y);
        float far = length(p - uEye), s = max(dot(normalize(p - uEye), uDir), 0.0);
        float blink = smoothstep(0.1, 0.9, sin(uTime * (0.7 + more) + more * 400.0));
        vec3 dust = uKey * (0.012 + 0.4 * pow(s, 9.0)) * sunThrough(p) * (1.0 - uNight);
        vec3 fire = vec3(1.6, 2.3, 0.55) * 2.6 * blink * fly * step(1.2, ground);
        vC = vec4(dust + fire, smoothstep(0.5, 2.0, far) * smoothstep(19.0, 11.0, far) * (1.0 - uRain) * (1.0 - smoothstep(0.3, 0.8, uWind.z) * uNight));
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        gl_PointSize = clamp(uTall * mix(0.011, 0.05, fly) / far, 1.0, 26.0);
      }`.replace('uniform float uTall', `${SHADOW} uniform float uTall`),
    fragmentShader: 'precision highp float; varying vec4 vC; void main() { float r = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(vC.rgb * pow(max(1.0 - r, 0.0), 2.2), vC.a); }',
  }));
  points.frustumCulled = false;
  points.renderOrder = 3;
  return points;
}

/** The sky, behind everything. */
export function skyMesh(lit: Lit): THREE.Mesh {
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms: lit, depthWrite: false, depthFunc: THREE.LessEqualDepth,
    vertexShader: /* glsl */`
      varying vec3 vTo;
      void main() {
        vec4 v = inverse(projectionMatrix) * vec4(position.xy, 1.0, 1.0);
        vTo = inverse(mat3(viewMatrix)) * (v.xyz / v.w);
        gl_Position = vec4(position.xy, 1.0, 1.0);
      }`,
    fragmentShader: `${COMMON} ${SKY} varying vec3 vTo; void main() { gl_FragColor = vec4(skyIn(normalize(vTo), 1.0), 1.0); }`,
  }));
  mesh.frustumCulled = false;
  mesh.renderOrder = 1;
  return mesh;
}

/** A fire's flames: a few crossed sheets that always face the eye, and the sparks that rise from it. */
export function flameMesh(lit: Lit): { mesh: THREE.Group; burn: { value: number } } {
  const burn = { value: 1 }, group = new THREE.Group();
  const sheet = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 2.1).translate(0, 0.98, 0), new THREE.ShaderMaterial({
    uniforms: { ...lit, uBurn: burn }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: /* glsl */`
      ${COMMON}
      varying vec2 vUv2;
      void main() {
        vUv2 = uv; vec3 foot = modelMatrix[3].xyz, to = uEye - foot;
        vec3 side = normalize(vec3(to.z, 0.0, -to.x));
        vec3 p = foot + side * position.x + vec3(0.0, position.y, 0.0) + normalize(vec3(to.x, 0.0, to.z)) * 0.15;
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: /* glsl */`
      ${COMMON}
      uniform float uBurn; varying vec2 vUv2;
      void main() {
        vec2 p = vec2(vUv2.x * 2.0 - 1.0, vUv2.y);
        float n = texture2D(uNoise, vec2(p.x * 0.13, p.y * 0.16 - uTime * 0.36)).b * 0.6 + texture2D(uNoise, vec2(p.x * 0.3 + 0.5, p.y * 0.3 - uTime * 0.62)).a * 0.4;
        float lean = (texture2D(uNoise, vec2(uTime * 0.11, 0.3)).g - 0.5) * 0.7 * p.y + uWind.z * 0.3 * p.y;
        float body = 1.0 - abs(p.x - lean) * (1.35 + 2.4 * p.y) - p.y * 0.86;
        float f = smoothstep(0.0, 0.42, body + (n - 0.5) * 1.15 * (0.35 + p.y)) * smoothstep(0.0, 0.07, vUv2.y);
        float hot = smoothstep(0.22, 0.95, body + (n - 0.5) * 0.7);
        vec3 c = mix(vec3(2.6, 0.42, 0.05), vec3(5.2, 2.5, 0.6), hot);
        gl_FragColor = vec4(c * f * uBurn * 1.35, 1.0);
      }`,
  }));
  sheet.frustumCulled = false;
  sheet.renderOrder = 5;
  const n = 46, g = new THREE.BufferGeometry(), seat = new Float32Array(n * 3);
  for (let i = 0; i < n * 3; i++) seat[i] = hash(i, 5, 63);
  g.setAttribute('position', new THREE.BufferAttribute(seat, 3));
  const sparks = new THREE.Points(g, new THREE.ShaderMaterial({
    uniforms: { ...lit, uBurn: burn }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */`
      ${COMMON}
      uniform float uBurn; varying float vA;
      void main() {
        float t = fract(uTime * (0.16 + 0.2 * position.y) + position.x * 7.0), a = position.z * 6.28 + uTime * 0.6;
        vec3 p = modelMatrix[3].xyz + vec3(cos(a) * (0.16 + 0.5 * t), 0.35 + t * (2.2 + 3.2 * position.y), sin(a) * (0.16 + 0.5 * t));
        p.xz += uWind.xy * uWind.z * t * t * 2.6 + vec2(sin(t * 9.0 + position.x * 60.0), cos(t * 8.0 + position.y * 50.0)) * 0.13 * t;
        vA = (1.0 - t) * smoothstep(0.0, 0.08, t) * uBurn;
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        gl_PointSize = clamp(26.0 / gl_Position.w, 1.0, 5.0);
      }`,
    fragmentShader: 'precision highp float; varying float vA; void main() { gl_FragColor = vec4(vec3(7.0, 2.3, 0.45) * vA * smoothstep(0.5, 0.1, length(gl_PointCoord - 0.5)), 1.0); }',
  }));
  sparks.frustumCulled = false;
  sparks.renderOrder = 5;
  group.add(sheet, sparks);
  return { mesh: group, burn };
}
