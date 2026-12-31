// What lies between the eye and GLOAM's land: the haze and the mist, walked through step by step with the sun's shadow
// maps at hand, so light falls in shafts between the trees and a fire has a halo; then the bloom, and the picture's last
// colours. The scene is drawn into a target of its own first, brighter than a screen can show, with its depths.
import * as THREE from 'three';
import { COMMON, SHADOW, SKY, type Lit } from './gloamlight';

const FULL = 'varying vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }';

export type AirOptions = { samples: number; steps: number; /** The haze's share of the picture's width. */ share: number; bloom: number };

export function createAir(renderer: THREE.WebGLRenderer, lit: Lit, opts: AirOptions) {
  const hdr = { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, generateMipmaps: false } as const;
  const scene = new THREE.WebGLRenderTarget(4, 4, { ...hdr, depthBuffer: true, samples: opts.samples });
  const depth = scene.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType);
  depth.minFilter = depth.magFilter = THREE.NearestFilter;
  const haze = new THREE.WebGLRenderTarget(4, 4, { ...hdr, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  const air = new THREE.WebGLRenderTarget(4, 4, hdr);
  const blooms = Array.from({ length: opts.bloom }, () => ({ down: new THREE.WebGLRenderTarget(4, 4, hdr), up: new THREE.WebGLRenderTarget(4, 4, hdr) }));

  const stage = new THREE.Scene(), eye = new THREE.Camera();
  const sheet = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)));
  sheet.frustumCulled = false;
  stage.add(sheet);
  const made: THREE.ShaderMaterial[] = [];
  const pass = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>) => {
    const m = new THREE.ShaderMaterial({ vertexShader: FULL, fragmentShader, uniforms, depthTest: false, depthWrite: false });
    made.push(m);
    return m;
  };
  const run = (m: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget | null) => { sheet.material = m; renderer.setRenderTarget(to); renderer.render(stage, eye); };

  const seen = { uDepth: { value: depth }, uInvProj: { value: new THREE.Matrix4() }, uCamera: { value: new THREE.Matrix4() } };
  const PLACE = /* glsl */`
    uniform highp sampler2D uDepth;
    uniform mat4 uInvProj, uCamera;
    vec3 viewAt(vec2 uv, float z) { vec4 v = uInvProj * vec4(vec3(uv, z) * 2.0 - 1.0, 1.0); return v.xyz / v.w; }
  `;
  const march = pass(/* glsl */`
    ${COMMON} ${SKY} ${SHADOW} ${PLACE}
    varying vec2 vUv;
    float thick(vec3 p) {
      float high = uHaze.x * exp(-max(p.y, 0.0) / 85.0);
      vec2 q = p.xz * 0.009 + uTime * uWind.xy * 0.006;
      float n = texture2D(uNoise, q).r * 0.62 + texture2D(uNoise, q * 3.1 - p.y * 0.02).g * 0.38;
      float low = 1.0 - smoothstep(uHaze.z - uHaze.w, uHaze.z + uHaze.w, p.y + (n - 0.5) * uHaze.w * 1.6);
      return high + uHaze.y * low * smoothstep(0.24, 0.74, n);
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
      vec3 sun = uKey * (0.05 + 0.105 * ahead);
      vec3 flat2 = normalize(vec3(d.x, max(d.y, 0.0) * 0.7, d.z));
      vec3 around = mix(rimIn(flat2), uUp, 1.0 - exp(-flat2.y * 4.2)) * 0.66 + uShade * 0.3;
      vec3 sum = vec3(0.0);
      float left = 1.0, was = 0.0, turn = ign(gl_FragCoord.xy);
      for (int i = 0; i < ${opts.steps}; i++) {
        // Short steps near the eye, where a shaft is seen best, long ones far off.
        float k = (float(i) + turn) / ${opts.steps.toFixed(1)}, next = end * ((float(i) + 1.0) / ${opts.steps.toFixed(1)});
        float at = end * mix(k, k * k, 0.62);
        next = end * mix((float(i) + 1.0) / ${opts.steps.toFixed(1)}, sq((float(i) + 1.0) / ${opts.steps.toFixed(1)}), 0.62);
        float step1 = next - was; was = next;
        vec3 p = uEye + d * at;
        float t = thick(p), gone = 1.0 - exp(-t * step1);
        vec3 light = around + sun * sunThrough(p) * cloudShade(p) + uFlash * vec3(0.5, 0.6, 0.9);
        sum += left * gone * light;
        for (int f = 0; f < ${2}; f++) {
          vec3 to = uFire[f].xyz - p;
          float far2 = dot(to, to), r = uFire[f].w;
          sum += left * uFireCol[f] * (0.0016 + 0.35 * t) * step1 * sq(max(1.0 - far2 / (r * r), 0.0)) / (1.2 + far2);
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
    }`, { ...lit, ...seen });

  const texel = { value: new THREE.Vector2() }, small = { value: new THREE.Vector2() };
  const mixing = pass(/* glsl */`
    precision highp float;
    ${PLACE}
    uniform sampler2D uScene, uHazed;
    uniform vec2 uSmall;
    varying vec2 vUv;
    void main() {
      float z = -viewAt(vUv, texture2D(uDepth, vUv).r).z;
      // Of the haze's coarse pixels around this one, those as far away as it: no halo around a trunk.
      vec2 base = (floor(vUv * uSmall - 0.5) + 0.5) / uSmall;
      vec4 sum = vec4(0.0); float all = 0.0;
      for (int y = -1; y <= 2; y++) for (int x = -1; x <= 2; x++) {
        vec2 uv = base + vec2(float(x), float(y)) / uSmall;
        float there = -viewAt(uv, texture2D(uDepth, uv).r).z;
        vec2 off = (uv - vUv) * uSmall;
        float w = exp(-dot(off, off) * 0.45) / (0.002 + abs(there - z) / (0.4 + 0.06 * min(z, there)));
        sum += texture2D(uHazed, uv) * w; all += w;
      }
      sum /= all;
      gl_FragColor = vec4(min(texture2D(uScene, vUv).rgb, vec3(60.0)) * sum.a + sum.rgb, 1.0);
    }`, { ...seen, uScene: { value: scene.texture }, uHazed: { value: haze.texture }, uSmall: small });

  const from = { value: null as THREE.Texture | null }, over = { value: null as THREE.Texture | null }, first = { value: 0 };
  const shrink = pass(/* glsl */`
    precision highp float;
    uniform sampler2D uFrom; uniform vec2 uTexel; uniform float uFirst;
    varying vec2 vUv;
    vec3 at(vec2 o) { vec3 c = texture2D(uFrom, vUv + o * uTexel).rgb; return uFirst > 0.5 ? c / (1.0 + max(c.r, max(c.g, c.b)) * 0.25) : c; }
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

  const last = {
    uAir: { value: air.texture }, uBloom: { value: null as THREE.Texture | null }, uOpen: { value: 1 }, uRich: { value: 1 },
    uNight: lit.uNight, uTime: lit.uTime, uSize: { value: new THREE.Vector2() }, uDip: { value: 0 },
  };
  const finish = pass(/* glsl */`
    precision highp float;
    uniform sampler2D uAir, uBloom; uniform float uOpen, uRich, uNight, uTime, uDip; uniform vec2 uSize;
    varying vec2 vUv;
    vec3 film(vec3 x) { x *= 0.62; return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
    void main() {
      vec3 c = texture2D(uAir, vUv).rgb;
      ${opts.bloom ? 'c = mix(c, texture2D(uBloom, vUv).rgb, 0.17);' : ''}
      c *= uOpen;
      // Under water it is dim and green.
      c = mix(c, c * vec3(0.24, 0.62, 0.6) + vec3(0.0, 0.012, 0.016), uDip);
      float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
      // Part by brightness, part by channel: strong light turns pale without losing its colour.
      vec3 a = film(c), b = c * (film(vec3(lum)).r / max(lum, 1e-4));
      c = mix(a, min(b, vec3(1.0)), 0.28);
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = mix(vec3(l), c, uRich * (1.0 + 0.1 * l));
      // Shadows lean to teal, light to amber.
      c += (vec3(-0.006, 0.004, 0.011) * (1.0 - l) + vec3(0.012, 0.003, -0.012) * l) * (1.0 - 0.6 * uNight);
      c = mix(c, c * c * (3.0 - 2.0 * c), 0.2);
      vec2 e = (vUv - 0.5) * vec2(1.0, 0.86);
      c *= 1.0 - 0.55 * smoothstep(0.32, 0.86, length(e) * 1.18);
      c = pow(max(c, 0.0), vec3(1.0 / 2.2));
      float grain = fract(sin(dot(floor(vUv * uSize) + fract(uTime) * 61.0, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
      gl_FragColor = vec4(c + grain * (0.012 + 0.016 * uNight), 1.0);
    }`, last);

  let width = 0, height = 0;
  return {
    scene,
    size(w: number, h: number): void {
      if (w === width && h === height) return;
      width = w; height = h;
      scene.setSize(w, h);
      air.setSize(w, h);
      const hw = Math.max(1, Math.round(w * opts.share)), hh = Math.max(1, Math.round(h * opts.share));
      haze.setSize(hw, hh);
      small.value.set(hw, hh);
      last.uSize.value.set(w, h);
      blooms.forEach((b, i) => { const s = 2 ** (i + 1), bw = Math.max(1, Math.round(w / s)), bh = Math.max(1, Math.round(h / s)); b.down.setSize(bw, bh); b.up.setSize(bw, bh); });
    },
    async warm(): Promise<void> { await Promise.all(made.map((m) => { sheet.material = m; return renderer.compileAsync(stage, eye); })); },
    /** From the scene as drawn to the screen. */
    finish(camera: THREE.PerspectiveCamera, look: { open: number; rich: number; dip: number }): void {
      seen.uInvProj.value.copy(camera.projectionMatrixInverse);
      seen.uCamera.value.copy(camera.matrixWorld);
      run(march, haze);
      run(mixing, air);
      if (blooms.length) {
        let source = air;
        blooms.forEach((b, i) => { from.value = source.texture; first.value = i === 0 ? 1 : 0; texel.value.set(1 / source.width, 1 / source.height); run(shrink, b.down); source = b.down; });
        for (let i = blooms.length - 2; i >= 0; i--) {
          from.value = source.texture; over.value = blooms[i]!.down.texture; texel.value.set(1 / source.width, 1 / source.height);
          run(spread, blooms[i]!.up);
          source = blooms[i]!.up;
        }
        last.uBloom.value = source.texture;
      }
      last.uOpen.value = look.open; last.uRich.value = look.rich; last.uDip.value = look.dip;
      run(finish, null);
    },
    dispose(): void {
      for (const t of [scene, haze, air, ...blooms.flatMap((b) => [b.down, b.up])]) t.dispose();
      depth.dispose();
      for (const m of made) m.dispose();
      sheet.geometry.dispose();
    },
  };
}
