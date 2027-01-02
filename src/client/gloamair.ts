// What lies between the eye and GLOAM's land: the haze and the mist, walked through step by step with the sun's shadow
// maps at hand, so light falls in shafts between the trees and a fire has a halo; then the bloom, and the picture's last
// colours. The scene is drawn into a target of its own first, brighter than a screen can show, with its depths.
import * as THREE from 'three';
import { HALL } from '../core/gloam';
import type { Part } from './gloamcost';
import { COMMON, SHADOW, SKY, bare, apart, type Lit } from './gloamlight';

const FULL = 'varying vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }';

export type AirOptions = { samples: number; steps: number; /** The haze's share of the picture's width. */ share: number; bloom: number; /** Corners and folds are darker: looks a pixel. 0 without. */ folds: number; /** What is far off, or right before the eye, blurs. */ lens: boolean };

export function createAir(renderer: THREE.WebGLRenderer, lit: Lit, opts: AirOptions, plain = false) {
  const hdr = { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, generateMipmaps: false } as const;
  const scene = new THREE.WebGLRenderTarget(4, 4, { ...hdr, depthBuffer: true, samples: opts.samples });
  const depth = scene.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType);
  depth.minFilter = depth.magFilter = THREE.NearestFilter;
  const haze = new THREE.WebGLRenderTarget(4, 4, { ...hdr, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  const air = new THREE.WebGLRenderTarget(4, 4, hdr);
  // On a phone each of these costs more by being one more than by its pixels: there the glow is made in three instead of seven.
  const few = opts.bloom > 0 && opts.bloom < 5;
  const glow = few ? { half: new THREE.WebGLRenderTarget(4, 4, hdr), wide: new THREE.WebGLRenderTarget(4, 4, { ...hdr, count: 2 }), all: new THREE.WebGLRenderTarget(4, 4, hdr) } : null;
  const blooms = Array.from({ length: few ? 0 : opts.bloom }, () => ({ down: new THREE.WebGLRenderTarget(4, 4, hdr), up: new THREE.WebGLRenderTarget(4, 4, hdr) }));

  const stage = new THREE.Scene(), eye = new THREE.Camera();
  const sheet = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)));
  sheet.frustumCulled = false;
  stage.add(sheet);
  const made: THREE.ShaderMaterial[] = [];
  const pass = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>) => {
    const m = new THREE.ShaderMaterial({ vertexShader: FULL, fragmentShader, uniforms, depthTest: false, depthWrite: false });
    if (plain) bare(m);
    made.push(m);
    return m;
  };
  // (Wiped first, though every pixel is painted over: a phone's card would else fetch the last picture back to paint on.)
  const run = (m: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget | null) => { sheet.material = m; renderer.setRenderTarget(to); if (to) renderer.clear(true, false, false); renderer.render(stage, eye); };

  const seen = { uDepth: { value: depth }, uInvProj: { value: new THREE.Matrix4() }, uCamera: { value: new THREE.Matrix4() }, uDeep: { value: new THREE.Vector2() } };
  const PLACE = /* glsl */`
    uniform highp sampler2D uDepth;
    uniform mat4 uInvProj, uCamera;
    uniform vec2 uDeep;
    vec3 viewAt(vec2 uv, float z) { vec4 v = uInvProj * vec4(vec3(uv, z) * 2.0 - 1.0, 1.0); return v.xyz / v.w; }
    /* How far ahead of the eye that is, without where. */
    float aheadAt(float z) { return 1.0 / (z * uDeep.x + uDeep.y); }
  `;
  const march = pass(/* glsl */`
    ${COMMON} ${SKY} ${SHADOW} ${PLACE}
    varying vec2 vUv;
    uniform float uWood;
    /* How thick the air is at a spot; clear: how much of the haze there is so near the eye. */
    float thick(vec3 p, float clear) {
      float high = uHaze.x * exp(-max(p.y, 0.0) / 85.0) * clear;
      vec2 q = p.xz * 0.009 + uTime * uWind.xy * 0.006;
      float n = texture2D(uNoise, q).r * 0.62 + texture2D(uNoise, q * 3.1 - p.y * 0.02).g * 0.38;
      float low = 1.0 - smoothstep(uHaze.z - uHaze.w, uHaze.z + uHaze.w, p.y + (n - 0.5) * uHaze.w * 1.6);
      return high + uHaze.y * low * smoothstep(0.24, 0.74, n);
    }
    /* The smoke in the hall gathers under its roof and drifts there. */
    float smoke(vec3 p) {
      float high = smoothstep(1.7, 5.0, p.y - ${(HALL.ground + HALL.floor).toFixed(2)}), n = texture2D(uNoise, p.xz * 0.045 + vec2(uTime * 0.004, p.y * 0.05 - uTime * 0.006)).r;
      return 0.016 + 0.2 * high * smoothstep(0.3, 0.75, n);
    }
    /* The old wood's air: x, how thick, a pale mist that creeps over the ground and a haze up to the crowns; y, 0 down in the one to 1 up in the other. */
    vec2 oldAir(vec3 p, float at) {
      float up = overAt(p);
      float n = texture2D(uNoise, p.xz * 0.021 + uTime * uWind.xy * 0.005).r;
      float low = exp(-max(up, 0.0) / 1.9) * smoothstep(0.28, 0.7, n) * smoothstep(3.0, 16.0, at), high = smoothstep(30.0, 9.0, up) * smoothstep(12.0, 76.0, at);
      return vec2(0.034 * low + 0.016 * high, smoothstep(0.5, 6.5, up));
    }
    void main() {
      float z = texture2D(uDepth, vUv).r;
      vec3 v = viewAt(vUv, z);
      float far = length(v);
      vec3 d = normalize(mat3(uCamera) * v);
      bool open = z >= 0.999999;
      float most = 230.0, end = min(open ? most : far, most);
      float s = dot(d, uDir);
      // Haze throws most of the light on ahead: bright toward the sun, faint away from it.
      float g = 0.74, ahead = (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * s, 1.5);
      // With the sun high it is white only close around the sun; farther off the light it throws is the sky's cyan.
      // At noon on a fair day it is neither, but a pale veil with some warmth in it (client/gloamsky.ts).
      float noon = smoothstep(0.5, 0.78, uSun.y) * (1.0 - uCloud * uCloud) * (1.0 - smoothstep(0.007, 0.012, uHaze.x));
      // Morning and evening on a fair day it is the sun's own colour all round, and the air away from the sun a lilac grey.
      float edge = (1.0 - smoothstep(0.3, 0.62, uSun.y)) * smoothstep(-0.1, 0.02, uSun.y) * (1.0 - uCloud * uCloud) * (1.0 - smoothstep(0.012, 0.017, uHaze.x));
      vec3 sun = uKey * (0.016 + 0.105 * ahead) * mix(vec3(1.0), mix(mix(vec3(0.3, 0.86, 1.32), vec3(0.8, 0.95, 1.06), 0.7 * noon), vec3(0.94, 1.0, 1.0), max(smoothstep(0.35, 0.97, s), smoothstep(0.009, 0.017, uHaze.x))), smoothstep(0.1, 0.45, uSun.y) * (1.0 - edge));
      // The thick air of a low sun (client/gloamsky.ts) veils what is far; it does not glare the more for it.
      sun /= 1.0 + 0.8 * (1.0 - smoothstep(0.1, 0.55, uSun.y)) * smoothstep(-0.1, 0.02, uSun.y) * (1.0 - uCloud * uCloud);
      vec3 flat2 = normalize(vec3(d.x, max(d.y, 0.0) * 0.7, d.z));
      vec3 around = mix(rimIn(flat2), uUp, 1.0 - exp(-flat2.y * 4.2)) * 0.66 + uShade * 0.3;
      // By day the air away from the sun is blue to cyan: what is far stands in front of it as in water.
      around *= mix(vec3(1.0), mix(mix(mix(vec3(0.62, 1.12, 1.4), vec3(1.0, 1.1, 1.14), 0.7 * noon), vec3(1.08, 1.0, 1.12), 0.85 * edge), vec3(1.14, 1.04, 0.9), smoothstep(-0.4, 0.8, s)), 1.0 - uNight);
      vec3 sum = vec3(0.0);
      float oldLight = dot(uKey * (0.1 + 0.035 * ahead) + (uUp + uRim) * 0.13, vec3(0.3, 0.6, 0.1));
      float left = 1.0, was = 0.0, turn = ign(gl_FragCoord.xy), toSun = smoothstep(0.0, 0.8, s);
      // Straight on through the air is straight on through the sun's maps and the clouds' drawing too: where each begins, and how fast it goes.
      vec3 near0 = (uNearAt * vec4(uEye, 1.0)).xyz, near1 = mat3(uNearAt) * d, far0 = (uFarAt * vec4(uEye, 1.0)).xyz, far1 = mat3(uFarAt) * d;
      vec2 cloud0 = cloudOver(uEye), cloud1 = (d.xz - uDir.xz * d.y / max(uDir.y, 0.16)) * 0.0021;
      for (int i = 0; i < ${opts.steps}; i++) {
        // Short steps near the eye, where a shaft is seen best, long ones far off.
        float k = (float(i) + turn) / ${opts.steps.toFixed(1)}, next = end * ((float(i) + 1.0) / ${opts.steps.toFixed(1)});
        float at = end * mix(k, k * k, 0.62);
        next = end * mix((float(i) + 1.0) / ${opts.steps.toFixed(1)}, sq((float(i) + 1.0) / ${opts.steps.toFixed(1)}), 0.62);
        float step1 = next - was; was = next;
        vec3 p = uEye + d * at;
        // In the hall hangs its fire's smoke, and no sky lights it but what the door lets in.
        // A fair day's haze is the far's: what stands a stone's throw off keeps its darks, and the air is between the eye
        // and the hills. A fog is as thick before the eye as anywhere.
        float clear = mix(mix(0.12, 1.15, smoothstep(0.0, 120.0, at)), 1.0, smoothstep(0.006, 0.014, uHaze.x));
        float home = uAblaze > 0.5 ? housed(p) : 0.0, t = home > 0.0 ? mix(thick(p, clear), smoke(p), home) : thick(p, clear);
        vec2 old = uWood > 0.002 ? oldAir(p, at) * uWood * (1.0 - home) : vec2(0.0);
        t += old.x;
        float gone = 1.0 - exp(-t * step1);
        // Under the crowns the air is dim but for the sun that falls in: that is what makes a shaft one.
        vec3 light = around * mix(mix(1.0, shelterAt(p).y, 0.85), home > 0.0 ? byDoor(p, vec3(0.0)) : 0.0, home) + sun * sunIn(near0 + near1 * at, far0 + far1 * at) * ${plain ? '1.0' : 'cloudIn(cloud0 + cloud1 * at)'} + uFlash * vec3(0.2, 0.25, 0.38);
        // Golden toward the sun; away from it the wood's air is the sky's own cyan, and what stands far in it is blue.
        if (old.x > 0.0) light = mix(light, light * 0.3 + oldLight * mix(mix(mix(vec3(0.36, 0.98, 1.28), vec3(0.1, 0.84, 1.5), old.y / uWood), mix(vec3(1.06, 0.96, 0.88), vec3(1.62, 0.9, 0.06), old.y / uWood), toSun), vec3(0.8, 1.0, 1.2), uNight), old.x / t);
        sum += left * gone * light;
        if (uAblaze > 0.5) for (int f = 0; f < ${2}; f++) {
          vec3 to = uFire[f].xyz - p;
          float far2 = dot(to, to), r = uFire[f].w;
          sum += left * uFireCol[f] * (1.0 - abs(home - uFireIn[f])) * (0.0016 + mix(0.35, 0.055, home) * t) * step1 * sq(max(1.0 - far2 / (r * r), 0.0)) / (1.2 + far2);
        }
        left *= 1.0 - gone;
      }
      // Beyond the last step: haze alone, in one go.
      if (!open && far > most) {
        float t = uHaze.x * exp(-max(uEye.y + d.y * far * 0.6, 0.0) / 85.0), rest = exp(-t * (far - most));
        sum += left * (1.0 - rest) * (around * 1.15 + sun * 0.75);
        left *= rest;
      }
      gl_FragColor = vec4(sum, left);
    }`, { ...apart(lit), ...seen });

  // How much of the sky's light the folds of things keep out: what stands close before a spot, a hand to an arm away.
  const folds = opts.folds ? new THREE.WebGLRenderTarget(4, 4, { ...hdr, type: THREE.UnsignedByteType, format: THREE.RedFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }) : null;
  const fold = pass(/* glsl */`
    precision highp float;
    ${PLACE}
    uniform vec2 uHalf; uniform float uTallest;
    varying vec2 vUv;
    void main() {
      float z = texture2D(uDepth, vUv).r;
      if (z >= 0.999999) { gl_FragColor = vec4(1.0); return; }
      vec3 p = viewAt(vUv, z);
      vec2 e = 1.0 / uHalf;
      vec3 r = viewAt(vUv + vec2(e.x, 0.0), texture2D(uDepth, vUv + vec2(e.x, 0.0)).r) - p, l = p - viewAt(vUv - vec2(e.x, 0.0), texture2D(uDepth, vUv - vec2(e.x, 0.0)).r);
      vec3 u = viewAt(vUv + vec2(0.0, e.y), texture2D(uDepth, vUv + vec2(0.0, e.y)).r) - p, d = p - viewAt(vUv - vec2(0.0, e.y), texture2D(uDepth, vUv - vec2(0.0, e.y)).r);
      vec3 n = normalize(cross(abs(r.z) < abs(l.z) ? r : l, abs(u.z) < abs(d.z) ? u : d));
      float reach = 0.75, wide = clamp(reach * uTallest / max(-p.z, 0.1), 2.0, 0.16 * uHalf.y), sum = 0.0;
      float a = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2832;
      for (int i = 0; i < ${opts.folds}; i++) {
        float far = sqrt((float(i) + 0.6) / ${opts.folds.toFixed(1)}) * wide;
        vec2 uv = vUv + vec2(cos(a), sin(a)) * far * e;
        vec3 q = viewAt(uv, texture2D(uDepth, uv).r) - p;
        float q2 = dot(q, q);
        sum += max(dot(q, n) - 0.012 * -p.z - 0.02, 0.0) / (q2 + 0.05) * max(1.0 - q2 / (reach * reach * 2.2), 0.0);
        a += 2.39996;
      }
      gl_FragColor = vec4(clamp(1.0 - sum * ${(1.5 / Math.max(1, opts.folds)).toFixed(4)}, 0.0, 1.0), 0.0, 0.0, 1.0);
    }`, { ...seen, uHalf: { value: new THREE.Vector2() }, uTallest: { value: 500 } });

  const texel = { value: new THREE.Vector2() }, small = { value: new THREE.Vector2() };
  const mixing = pass(/* glsl */`
    precision highp float;
    ${PLACE}
    uniform sampler2D uScene, uHazed, uFolds;
    uniform vec2 uSmall;
    varying vec2 vUv;
    void main() {
      float z = aheadAt(texture2D(uDepth, vUv).r);
      // Of the haze's coarse pixels around this one, those as far away as it: no halo around a trunk.
      vec2 base = (floor(vUv * uSmall - 0.5) + 0.5) / uSmall;
      vec4 sum = vec4(0.0); float all = 0.0, open = 0.0;
      for (int y = -1; y <= 2; y++) for (int x = -1; x <= 2; x++) {
        vec2 uv = base + vec2(float(x), float(y)) / uSmall;
        float there = aheadAt(texture2D(uDepth, uv).r);
        vec2 off = (uv - vUv) * uSmall;
        float w = exp(-dot(off, off) * 0.45) / (0.002 + abs(there - z) / (0.4 + 0.06 * min(z, there)));
        sum += texture2D(uHazed, uv) * w; all += w;
        ${opts.folds ? 'open += texture2D(uFolds, uv).r * w;' : ''}
      }
      sum /= all;
      vec3 c = min(texture2D(uScene, vUv).rgb, vec3(60.0));
      // Folds are darker, less so in full light, and lean to blue.
      ${opts.folds ? 'float shut = 1.0 - open / all; c *= mix(vec3(1.0), pow(vec3(1.0 - shut), vec3(1.15, 1.0, 0.92)), 1.0 / (1.0 + 0.35 * dot(c, vec3(0.3, 0.5, 0.2))));' : ''}
      gl_FragColor = vec4(c * sum.a + sum.rgb, 1.0);
    }`, { ...seen, uFolds: { value: folds?.texture ?? null }, uScene: { value: scene.texture }, uHazed: { value: haze.texture }, uSmall: small });

  const from = { value: null as THREE.Texture | null }, over = { value: null as THREE.Texture | null }, first = { value: 0 };
  const shrink = pass(/* glsl */`
    precision highp float;
    uniform sampler2D uFrom; uniform vec2 uTexel; uniform float uFirst;
    varying vec2 vUv;
    vec3 at(vec2 o) { vec3 c = texture2D(uFrom, vUv + o * uTexel).rgb; return uFirst > 0.5 ? c / (1.0 + max(c.r, max(c.g, c.b)) * 0.07) : c; }
    void main() {
      vec3 c = at(vec2(0.0)) * 0.25 + (at(vec2(-1.0, -1.0)) + at(vec2(1.0, -1.0)) + at(vec2(-1.0, 1.0)) + at(vec2(1.0, 1.0))) * 0.1875;
      gl_FragColor = vec4(c, 1.0);
    }`, { uFrom: from, uTexel: texel, uFirst: first });
  const spread = pass(/* glsl */`
    precision highp float;
    uniform sampler2D uFrom, uOver; uniform vec2 uTexel;
    varying vec2 vUv;
    void main() {
      vec3 c = texture2D(uFrom, vUv).rgb * 0.25;
      for (int i = 0; i < 4; i++) {
        vec2 a = vec2(i < 2 ? 1.0 : 0.0, i < 2 ? 0.0 : 1.0) * (i % 2 == 0 ? 1.0 : -1.0), b = vec2(i < 2 ? 1.0 : -1.0, i % 2 == 0 ? 1.0 : -1.0);
        c += texture2D(uFrom, vUv + a * uTexel).rgb * 0.125 + texture2D(uFrom, vUv + b * uTexel).rgb * 0.0625;
      }
      gl_FragColor = vec4(mix(texture2D(uOver, vUv).rgb, c, 0.62), 1.0);
    }`, { uFrom: from, uOver: over, uTexel: texel });

  // The same glow as those make going down and up again, put as what it comes to: the first half as it is, and three
  // blurs of it, each wider. The first of them is gathered where it is needed, the two wide ones an eighth as fine, both
  // at once, and read smoothly from there. `share`: how much there is of each. `narrow` and `wide`: how wide those two
  // are, squared, in pixels of the half, less what the reading adds.
  const share = Array.from({ length: 4 }, (_, i) => (i < opts.bloom ? 0.62 ** i * (i === opts.bloom - 1 ? 1 : 0.38) : 0)), narrow = 13, wide = 71.7;
  const bell = (size: number) => { const all = Array.from({ length: 21 }, (_, i) => Math.exp(-((i * 2 - 20) ** 2) / (2 * size))), sum = all.reduce((n, w) => n + w, 0); return all.map((w) => (w / sum).toFixed(6)).join(', '); };
  const widen = pass(/* glsl */`
    precision highp float;
    uniform sampler2D uFrom; uniform vec2 uTexel;
    varying vec2 vUv;
    layout(location = 1) out highp vec4 wider;
    const float A[21] = float[21](${bell(narrow)}), B[21] = float[21](${bell(wide)});
    void main() {
      vec3 a = vec3(0.0), b = vec3(0.0);
      for (int y = 0; y < 21; y++) {
        vec3 a1 = vec3(0.0), b1 = vec3(0.0);
        // (Between four pixels each time, so that none is left out: a spark would flicker.)
        for (int x = 0; x < 21; x++) { vec3 c = textureLod(uFrom, vUv + (vec2(float(x), float(y)) * 2.0 - 20.0) * uTexel, 0.0).rgb; a1 += c * A[x]; b1 += c * B[x]; }
        a += a1 * A[y]; b += b1 * B[y];
      }
      gl_FragColor = vec4(a, 1.0); wider = vec4(b, 1.0);
    }`, { uFrom: from, uTexel: texel });
  const glows = pass(/* glsl */`
    precision highp float;
    uniform sampler2D uFrom, uWide, uWider; uniform vec2 uTexel, uGrid;
    varying vec2 vUv;
    void main() {
      // Nine pixels across in five looks: two at once, where between them their shares meet.
      const float AT[5] = float[5](-3.28, -1.4, 0.0, 1.4, 3.28), OF[5] = float[5](0.0861, 0.3079, 0.212, 0.3079, 0.0861);
      vec3 near = vec3(0.0);
      for (int y = 0; y < 5; y++) for (int x = 0; x < 5; x++) near += texture2D(uFrom, vUv + vec2(AT[x], AT[y]) * uTexel).rgb * OF[x] * OF[y];
      // Smoothly between sixteen of its pixels, in four looks.
      vec2 at = vUv * uGrid - 0.5, i = floor(at), f = at - i, f2 = f * f, f3 = f2 * f;
      vec2 w0 = 1.0 - 3.0 * f + 3.0 * f2 - f3, w1 = 4.0 - 6.0 * f2 + 3.0 * f3, w3 = f3, low = (w0 + w1) / 6.0, high = 1.0 - low;
      vec2 p = (i - 0.5 + w1 / (w0 + w1)) / uGrid, q = (i + 1.5 + w3 / (6.0 * high)) / uGrid;
      vec3 a = (texture2D(uWide, p).rgb * low.x + texture2D(uWide, vec2(q.x, p.y)).rgb * high.x) * low.y + (texture2D(uWide, vec2(p.x, q.y)).rgb * low.x + texture2D(uWide, q).rgb * high.x) * high.y;
      vec3 b = (texture2D(uWider, p).rgb * low.x + texture2D(uWider, vec2(q.x, p.y)).rgb * high.x) * low.y + (texture2D(uWider, vec2(p.x, q.y)).rgb * low.x + texture2D(uWider, q).rgb * high.x) * high.y;
      gl_FragColor = vec4(texture2D(uFrom, vUv).rgb * ${share[0]!.toFixed(4)} + near * ${share[1]!.toFixed(4)} + a * ${share[2]!.toFixed(4)} + b * ${share[3]!.toFixed(4)}, 1.0);
    }`, { uFrom: from, uTexel: texel, uWide: { value: glow?.wide.textures[0] ?? null }, uWider: { value: glow?.wide.textures[1] ?? null }, uGrid: { value: new THREE.Vector2() } });

  // What the lens lets go soft: half as fine, gathered over a disc, by how far out of focus each spot is.
  const soft = opts.lens ? new THREE.WebGLRenderTarget(4, 4, hdr) : null;
  const FOCUS = /* glsl */`
    /* How far out of focus: negative before the eye, positive afar, where it stays gentle: the air takes what is far, not the lens. */
    float focus(float z) { return smoothstep(40.0, 260.0, z) * 0.45 - smoothstep(1.9, 0.5, z); }
  `;
  const gather = pass(/* glsl */`
    precision highp float;
    ${PLACE} ${FOCUS}
    uniform sampler2D uSharp; uniform vec2 uStep;
    varying vec2 vUv;
    void main() {
      float mine = abs(focus(aheadAt(texture2D(uDepth, vUv).r))), all = 1.0;
      vec3 sum = texture2D(uSharp, vUv).rgb;
      float a = 0.0;
      for (int i = 1; i < 22; i++) {
        a += 2.39996;
        vec2 uv = vUv + vec2(cos(a), sin(a)) * sqrt(float(i) / 21.0) * uStep;
        float its = focus(aheadAt(texture2D(uDepth, uv).r));
        // What is sharp does not bleed into what is soft beside it; what is close does.
        float w = its < 0.0 ? 1.0 : min(1.0, 0.04 + abs(its) * 1.2);
        vec3 c = texture2D(uSharp, uv).rgb;
        sum += min(c, vec3(14.0)) * w; all += w;
      }
      gl_FragColor = vec4(sum / all, 1.0);
    }`, { ...seen, uSharp: { value: air.texture }, uStep: { value: new THREE.Vector2() } });

  const last = {
    ...seen, uSoft: { value: soft?.texture ?? null },
    uAir: { value: air.texture }, uBloom: { value: null as THREE.Texture | null }, uOpen: { value: 1 }, uRich: { value: 1 },
    uNight: lit.uNight, uTime: lit.uTime, uSize: { value: new THREE.Vector2() }, uDip: { value: 0 },
    /** How deep in the picture is what stands a little beyond whom the eye follows, as far as anything melts away: 7 m. */
    uClose: { value: 0 },
  };
  const finish = pass(/* glsl */`
    precision highp float;
    ${PLACE} ${opts.lens ? FOCUS : ''}
    uniform sampler2D uAir, uBloom, uSoft; uniform float uClose, uOpen, uRich, uNight, uTime, uDip; uniform vec2 uSize;
    varying vec2 vUv;
    vec3 film(vec3 x) { x *= 0.62; return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
    void main() {
      // The lens parts the colours a little toward its rim, and is sharp only at a walk's distance.
      vec2 out2 = (vUv - 0.5) * ${opts.lens ? '1.0' : '0.0'}; float rim = dot(out2, out2);
      vec2 part = out2 * rim * 0.011;
      ${opts.lens ? `// Not where something between the eye and whom it follows melts away in dots: red and blue of one dot with the green of
      // the next would shine lilac. A colour is read between four pixels, so all four are asked how deep they are.
      vec2 px = 0.5 / uSize;
      if (dot(part * uSize, part * uSize) < 0.02 || texture2D(uDepth, vUv).r < uClose) part = vec2(0.0);
      else for (int i = 0; i < 8; i++) { vec2 by = vec2((i & 1) == 0 ? -px.x : px.x, (i & 2) == 0 ? -px.y : px.y); if (texture2D(uDepth, vUv + by + (i < 4 ? -part : part)).r < uClose) { part = vec2(0.0); break; } }` : ''}
      vec3 c = ${opts.lens ? 'vec3(texture2D(uAir, vUv - part).r, texture2D(uAir, vUv).g, texture2D(uAir, vUv + part).b)' : 'texture2D(uAir, vUv).rgb'};
      ${opts.lens ? `float blur = clamp(abs(focus(aheadAt(texture2D(uDepth, vUv).r))) * 1.15 + smoothstep(0.24, 0.5, rim) * 0.25, 0.0, 1.0);
      c = mix(c, vec3(texture2D(uSoft, vUv - part).r, texture2D(uSoft, vUv).g, texture2D(uSoft, vUv + part).b), blur);` : ''}
      ${opts.bloom ? 'c = mix(c, texture2D(uBloom, vUv).rgb, 0.17);' : ''}
      c *= uOpen;
      // Under water it is dim and green.
      c = mix(c, c * vec3(0.24, 0.62, 0.6) + vec3(0.0, 0.012, 0.016), uDip);
      float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
      // Part by brightness, part by channel: strong light turns pale without losing its colour.
      vec3 a = film(c), b = c * (film(vec3(lum)).r / max(lum, 1e-4));
      c = mix(mix(a, min(b, vec3(1.0)), 0.4), vec3(1.0), smoothstep(5.0, 24.0, lum));
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = mix(vec3(l), c, uRich * (1.0 + 0.1 * l));
      // An eye sees no colours in the dark: by night all but what a flame warms turns to blue.
      c = mix(c, l * vec3(0.6, 0.98, 1.85), 0.62 * uNight * smoothstep(0.14, 0.02, l) * smoothstep(1.7, 1.0, c.r / max(c.b, 1e-4)));
      // Shadows lean to teal, light to amber.
      c += (vec3(-0.006, 0.004, 0.011) * (1.0 - l) + vec3(0.012, 0.003, -0.012) * l) * (1.0 - 0.6 * uNight);
      c = mix(c, c * c * (3.0 - 2.0 * c), 0.2);
      vec2 e = (vUv - 0.5) * vec2(1.0, 0.86);
      // By day the corners are a little darker, no more: a meadow is as bright at the picture's edge as in its middle.
      // By night they close in.
      c *= 1.0 - mix(0.2, 0.48, uNight) * smoothstep(0.32, 0.86, length(e) * 1.18);
      c = pow(max(c, 0.0), vec3(1.0 / 2.2));
      float grain = fract(sin(dot(floor(vUv * uSize) + fract(uTime) * 61.0, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
      gl_FragColor = vec4(c + grain * (0.012 + 0.016 * uNight), 1.0);
    }`, last);

  const halo = () => {
    if (glow) {
      const on = (t: THREE.WebGLRenderTarget) => { from.value = t.texture; texel.value.set(1 / t.width, 1 / t.height); };
      on(air); first.value = 1; run(shrink, glow.half);
      on(glow.half); run(widen, glow.wide); run(glows, glow.all);
      last.uBloom.value = glow.all.texture;
    }
    if (!blooms.length) return;
    let source = air;
    blooms.forEach((b, i) => { from.value = source.texture; first.value = i === 0 ? 1 : 0; texel.value.set(1 / source.width, 1 / source.height); run(shrink, b.down); source = b.down; });
    for (let i = blooms.length - 2; i >= 0; i--) {
      from.value = source.texture; over.value = blooms[i]!.down.texture; texel.value.set(1 / source.width, 1 / source.height);
      run(spread, blooms[i]!.up);
      source = blooms[i]!.up;
    }
    last.uBloom.value = source.texture;
  };
  /** From the scene to the screen, one after the other. */
  const steps: readonly Part[] = [...(folds ? [['folds', () => run(fold, folds)] as const] : []), ['haze', () => run(march, haze)], ['mix', () => run(mixing, air)], ['bloom', halo], ...(soft ? [['soft', () => run(gather, soft)] as const] : []), ['last', () => run(finish, null)]];

  const used = (m: THREE.ShaderMaterial) => (m === fold ? !!folds : m === gather ? !!soft : m === shrink ? opts.bloom > 0 : m === spread ? blooms.length > 1 : m === widen || m === glows ? !!glow : true);
  let width = 0, height = 0;
  return {
    scene, steps,
    size(w: number, h: number): void {
      if (w === width && h === height) return;
      width = w; height = h;
      scene.setSize(w, h);
      air.setSize(w, h);
      const hw = Math.max(1, Math.round(w * opts.share)), hh = Math.max(1, Math.round(h * opts.share));
      haze.setSize(hw, hh);
      folds?.setSize(hw, hh);
      (fold.uniforms['uHalf']!.value as THREE.Vector2).set(hw, hh);
      if (soft) { soft.setSize(Math.max(1, w >> 1), Math.max(1, h >> 1)); (gather.uniforms['uStep']!.value as THREE.Vector2).set((0.0062 * h) / w, 0.0062); }
      small.value.set(hw, hh);
      last.uSize.value.set(w, h);
      const part = (i: number, ...all: THREE.WebGLRenderTarget[]) => { for (const t of all) t.setSize(Math.max(1, Math.round(w / i)), Math.max(1, Math.round(h / i))); };
      blooms.forEach((b, i) => { part(2 ** (i + 1), b.down, b.up); });
      if (glow) { part(2, glow.half, glow.all); part(8, glow.wide); (glows.uniforms['uGrid']!.value as THREE.Vector2).set(glow.wide.width, glow.wide.height); }
    },
    /** Has the program of every pass there is made, by `make`. */
    warm(make: (what: THREE.Object3D, eye: THREE.Camera) => void): void { for (const m of made) if (used(m)) { sheet.material = m; make(stage, eye); } },
    /** How many samples a pixel of the scene has. */
    samples(n: number): void { if (n !== scene.samples) { scene.samples = n; scene.dispose(); } },
    /** From the scene as drawn to the screen; `without` one of the steps, whose last picture stays. */
    finish(camera: THREE.PerspectiveCamera, look: { open: number; rich: number; dip: number }, without = ''): void {
      seen.uInvProj.value.copy(camera.projectionMatrixInverse);
      seen.uCamera.value.copy(camera.matrixWorld);
      { const e = camera.projectionMatrix.elements; seen.uDeep.value.set(2 / e[14]!, (e[10]! - 1) / e[14]!); }
      fold.uniforms['uTallest']!.value = haze.height * 0.5 * camera.projectionMatrix.elements[5]!;
      { const e = camera.projectionMatrix.elements; last.uClose.value = 0.5 + 0.5 * (e[14]! / 7 - e[10]!); }
      last.uOpen.value = look.open; last.uRich.value = look.rich; last.uDip.value = look.dip;
      for (const [name, go] of steps) if (name !== without) go();
    },
    dispose(): void {
      for (const t of [scene, haze, air, ...(folds ? [folds] : []), ...(soft ? [soft] : []), ...blooms.flatMap((b) => [b.down, b.up]), ...(glow ? Object.values(glow) : [])]) t.dispose();
      depth.dispose();
      for (const m of made) m.dispose();
      sheet.geometry.dispose();
    },
  };
}
