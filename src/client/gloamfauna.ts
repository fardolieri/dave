// The animals of GLOAM's island as they are drawn: every part of every one of a kind in one call, set anew each picture.
// Where they are is told (core/gloamherd.ts for the harts); here is how they carry themselves.
import * as THREE from 'three';
import { groundAt, hash, mix, smooth, type Land } from '../core/gloam';
import { COMMON, SHADOW, SURFACE, type Lit, type Look } from './gloamlight';
import type { Beasts, Model } from './gloamtypes';

/** A hart as drawn. `way`: metres gone, which moves the legs. */
export type Hart = { x: number; y: number; z: number; yaw: number; speed: number; way: number; graze: number; size: number; crown: boolean };
/** A hare; `sits`: 1 with its ears up. */
export type Hare = { x: number; y: number; z: number; yaw: number; speed: number; way: number; size: number };

const { sin, cos, PI, min, max, abs, hypot } = Math;
type Joint = readonly [number, number, number];

/** Puts a kind's parts into one mesh each, `most` of them; `add` hangs a mesh into the view. */
function drove(look: Look, most: number, add: (mesh: THREE.Mesh, look: Look) => void) {
  const parts: THREE.InstancedMesh[] = [];
  return {
    part(model: Model, each = 1) {
      const mesh = new THREE.InstancedMesh(model, look.seen, most * each);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.count = 0;
      parts.push(mesh);
      add(mesh, look);
      return mesh;
    },
    clear() { for (const p of parts) p.count = 0; },
    done() { for (const p of parts) { p.visible = p.count > 0; if (p.visible) { p.instanceMatrix.clearUpdateRanges(); p.instanceMatrix.addUpdateRange(0, p.count * 16); p.instanceMatrix.needsUpdate = true; } } },
    dispose() { for (const p of parts) p.dispose(); },
  };
}
/** One joint's turn after another, from the ground up. */
const root = new THREE.Matrix4(), into = new THREE.Matrix4(), step = new THREE.Matrix4(), turn = new THREE.Quaternion(), how = new THREE.Euler(), at = new THREE.Vector3(), size = new THREE.Vector3();
const hang = (from: THREE.Matrix4, p: Joint, x: number, y: number, z: number, out: THREE.Matrix4, side = 1): THREE.Matrix4 =>
  out.multiplyMatrices(from, step.compose(at.set(p[0] * side, p[1], p[2]), turn.setFromEuler(how.set(x, y * side, z * side, 'YXZ')), size.set(side, 1, 1)));
const put = (mesh: THREE.InstancedMesh, m: THREE.Matrix4) => { m.toArray(mesh.instanceMatrix.array, 16 * mesh.count++); };

export const MOST_HARTS = 20, MOST_HARES = 12, GULLS = 9;

export function faunaMesh(kinds: Beasts, land: Land, look: Look, add: (mesh: THREE.Mesh, look: Look) => void) {
  const H = kinds.hart, J = H.joints, harts = drove(look, MOST_HARTS, add);
  const body = harts.part(H.body), neck = harts.part(H.neck), crown = harts.part(H.crown), tail = harts.part(H.tail);
  const legs = [[harts.part(H.fore[0], 2), harts.part(H.fore[1], 2), J.fore, J.knee], [harts.part(H.hind[0], 2), harts.part(H.hind[1], 2), J.hind, J.hock]] as const;
  const upper = new THREE.Matrix4(), lower = new THREE.Matrix4();
  const hart = (b: Hart, i: number, time: number) => {
    const go = min(1, b.speed / 1.4), run = smooth(2.6, 6, b.speed), sy = sin(b.yaw), cy = cos(b.yaw), long = 0.75 * b.size;
    // On a slope it stands along it.
    const rise = groundAt(land, b.x - sy * long, b.z - cy * long) - groundAt(land, b.x + sy * long, b.z + cy * long), lean = Math.atan2(rise, long * 2);
    const p = b.way * mix(3.3, 1.75, run) / b.size, idle = time * 0.5 + i * 2.1;
    root.compose(at.set(b.x, b.y - 0.02, b.z), turn.setFromEuler(how.set(lean + sin(p + 0.6) * 0.07 * run, b.yaw, 0, 'YXZ')), size.setScalar(b.size));
    root.multiply(step.makeTranslation(0, (abs(sin(p)) * 0.035 - 0.015) * go + abs(sin(p)) * 0.09 * run + sin(idle * 1.7) * 0.006, 0));
    put(body, hang(root, J.body, 0, sin(p) * 0.03 * go, sin(p) * 0.025 * go, into));
    // Up it looks about; down it moves from tuft to tuft.
    const about = (sin(idle * 0.7) + sin(idle * 0.31 + 1)) * 0.28 * (1 - b.graze) * (1 - go);
    hang(root, J.neck, -1.32 * b.graze + 0.16 * (1 - go) * (1 - b.graze) - 0.22 * run + sin(p * 2) * 0.05 * go + sin(time * 2.3 + i) * 0.035 * b.graze, about + sin(idle * 0.9) * 0.16 * b.graze, 0, into);
    put(neck, into);
    if (b.crown) put(crown, into);
    put(tail, hang(root, J.tail, 0.05 - 0.95 * run, max(0, sin(time * 0.9 + i * 1.9) - 0.8) * 5 * sin(time * 13), 0, into));
    legs.forEach(([top, foot, joint, bend], pair) => {
      for (const side of [1, -1] as const) {
        // At a walk one after another, at a run the fore ones and the hind ones nearly together.
        const f = p + mix(pair * 1.5 + (side < 0 ? PI : 0), pair * 2.6 + (side < 0 ? 0.55 : 0), run), swing = sin(f) * mix(0.36, 0.72, run) * go, fold = max(0, cos(f)) * mix(0.55, 1.15, run) * go;
        hang(root, joint, swing - lean * 0.9 + (pair ? 0 : fold * 0.25), 0, 0, upper, side);
        put(top, upper);
        put(foot, hang(upper, bend, pair ? fold * 0.85 - max(0, swing) * 0.3 : -fold, 0, 0, lower));
      }
    });
  };

  const R = kinds.hare, hares = drove(look, MOST_HARES, add), hareBody = hares.part(R.body), hareLegs = hares.part(R.legs);
  const hare = (b: Hare, i: number, time: number) => {
    const go = min(1, b.speed / 2), leap = (b.way * 0.62) % 1, up = sin(leap * PI) * go, twitch = max(0, sin(time * 1.3 + i * 2.7) - 0.93) * 3;
    root.compose(at.set(b.x, b.y + up * 0.3, b.z), turn.setFromEuler(how.set(cos(leap * PI) * 0.5 * go + twitch, b.yaw, 0, 'YXZ')), size.setScalar(b.size));
    put(hareBody, root);
    put(hareLegs, hang(root, R.joint, -sin(leap * PI * 2) * 0.9 * go, 0, 0, into));
  };

  const G = kinds.gull, gulls = drove(look, GULLS, add), gullBody = gulls.part(G.body), inner = gulls.part(G.wing[0], 2), outer = gulls.part(G.wing[1], 2);
  /** They circle over the western shore, by the clock, glide most of the time, and beat their wings where they climb. */
  const gull = (i: number, time: number, wind: number) => {
    const own = (n: number) => hash(i, n, 91), r = 14 + 22 * own(1), way = (time * (6.5 + 2 * own(2))) / r + own(3) * 6.3, cx = -186 + 26 * own(4) + 30 * sin(time * 0.013 + i), cz = -10 + 95 * own(5) + 30 * sin(time * 0.017 + i * 2);
    const x = cx + cos(way) * r, z = cz + sin(way) * r, high = 11 + 13 * own(6) + 3.5 * sin(way * 0.7 + i), beats = smooth(0.1, 0.6, cos(way * 0.7 + i) + 0.35 * wind), flap = sin(time * 9 + i * 2) * 0.55 * beats;
    root.compose(at.set(x, high + sin(time * 9 + i * 2 + 1.5) * 0.05 * beats, z), turn.setFromEuler(how.set(0.06 * cos(way * 0.7 + i), -way - PI, 0.42 - 0.2 * beats, 'YXZ')), size.setScalar(1));
    put(gullBody, root);
    for (const side of [1, -1] as const) {
      hang(root, G.joints.wing, 0, 0, -0.1 - flap, upper, side);
      put(inner, upper);
      put(outer, hang(upper, G.joints.bend, 0, 0, 0.22 + 0.55 * sin(time * 9 + i * 2 - 1.1) * beats * -1, lower));
    }
  };

  return {
    /** All of them for this picture. Those far from the eye are left out. */
    set(all: { harts: readonly Hart[]; hares: readonly Hare[] }, eye: THREE.Vector3, time: number, wind: number, night: number): void {
      harts.clear(); hares.clear(); gulls.clear();
      all.harts.forEach((b, i) => { if (body.count < MOST_HARTS && hypot(b.x - eye.x, b.z - eye.z) < 190) hart(b, i, time); });
      all.hares.forEach((b, i) => { if (hareBody.count < MOST_HARES && hypot(b.x - eye.x, b.z - eye.z) < 60) hare(b, i, time); });
      if (night < 0.5 && eye.x < 20) for (let i = 0; i < GULLS; i++) gull(i, time, wind);
      harts.done(); hares.done(); gulls.done();
    },
    dispose(): void { harts.dispose(); hares.dispose(); gulls.dispose(); },
  };
}

/** Butterflies over the flowers, by day and in dry air: two wings each, that the shader moves. `homes`: where flowers stand. */
export function flutterMesh(homes: readonly { x: number; y: number; z: number }[], count: number, lit: Lit): THREE.Mesh {
  const g = new THREE.InstancedBufferGeometry(), home = new Float32Array(count * 4);
  // Two wings, each a leaf of two triangles from the body out; z says how far out.
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, -0.5, 0, 0, 0.5, 0, 1, 0.85, 1, 0.8, -0.75, 1, 0, -0.5, 0, 0, 0.5, 0, -1, 0.85, 1, -0.8, -0.75, 1]), 3));
  g.setIndex([0, 1, 2, 0, 2, 3, 4, 6, 5, 4, 7, 6]);
  for (let i = 0; i < count; i++) { const h = homes[Math.floor(hash(i, 1, 92) * homes.length)]; if (h) home.set([h.x, h.y, h.z, hash(i, 2, 92)], i * 4); }
  g.setAttribute('home', new THREE.InstancedBufferAttribute(home, 4));
  g.instanceCount = homes.length ? count : 0;
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms: lit, side: THREE.DoubleSide,
    vertexShader: /* glsl */`
      ${COMMON}
      attribute vec4 home; varying vec3 vAt, vN, vC;
      void main() {
        float own = home.w * 50.0, t = uTime * (0.55 + 0.3 * home.w), rest = smoothstep(0.55, 0.75, sin(uTime * 0.23 + own * 3.0));
        vec3 at = home.xyz + mix(vec3(sin(t + own) * 1.7 + sin(t * 2.3) * 0.5, 0.85 + 0.35 * sin(t * 1.9 + own) + 0.1 * sin(uTime * 7.0 + own), cos(t * 0.8 + own * 2.0) * 1.7), vec3(0.0, 0.62, 0.0), rest);
        float a = t * 0.9 + own + sin(t * 1.7) * 1.4, beat = mix(sin(uTime * 17.0 + own) * 1.1 + 0.25, 1.15 + 0.2 * sin(uTime * 1.5 + own), rest), size = 0.055 + 0.03 * home.w;
        float far = length(at - uEye);
        size *= step(uNight, 0.4) * step(uWet, 0.15) * step(far, 45.0);
        vec3 ahead = vec3(sin(a), 0.0, cos(a)), right = vec3(ahead.z, 0.0, -ahead.x), up = vec3(0.0, 1.0, 0.0);
        vec3 wing = right * position.x * cos(beat) + up * position.z * sin(beat);
        vec3 p = at + (wing + ahead * position.y) * size;
        vAt = p; vN = normalize(up * cos(beat) - right * sign(position.x + 1e-4) * sin(beat));
        float kind = fract(home.w * 7.0);
        vC = mix(kind < 0.4 ? vec3(0.75, 0.72, 0.6) : kind < 0.75 ? vec3(0.8, 0.3, 0.05) : vec3(0.12, 0.3, 0.62), vec3(0.05, 0.04, 0.04), step(0.5, position.z) * step(0.0, position.y) * 0.75);
        gl_Position = size <= 0.0 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: `${COMMON} ${SHADOW} ${SURFACE} varying vec3 vAt, vN, vC; void main() { gl_FragColor = vec4(shadeAll(vAt, normalize(vN), vC, 0.6, 0.1, ign(gl_FragCoord.xy)), 1.0); }`,
  }));
  mesh.frustumCulled = false;
  return mesh;
}
