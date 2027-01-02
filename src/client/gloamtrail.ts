// What the eye keeps of an axe that goes by fast: a faint sheet of air behind its edge, gone again in a tenth of a second.
// A swing takes six or seven pictures; the sheet is a smooth line through where the axe was in them.
import * as THREE from 'three';
import { smooth } from '../core/gloam';
import { COMMON, SHADOW, apart, type Lit } from './gloamlight';

/** How many are drawn at once, in how many rows each, and for how long one is seen, in seconds. */
const MOST = 6, ROWS = 16, LASTS = 0.11;
type Mark = { at: number; tip: THREE.Vector3; root: THREE.Vector3; /** How fast the edge went, in m/s. */ fast: number };

export function createTrails(lit: Lit) {
  const g = new THREE.BufferGeometry(), at = new THREE.BufferAttribute(new Float32Array(MOST * ROWS * 6), 3), much = new THREE.BufferAttribute(new Float32Array(MOST * ROWS * 6), 3), index: number[] = [];
  for (let k = 0; k < MOST; k++) for (let r = 0; r < ROWS - 1; r++) { const i = (k * ROWS + r) * 2; index.push(i, i + 1, i + 2, i + 2, i + 1, i + 3); }
  at.setUsage(THREE.DynamicDrawUsage); much.setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('position', at); g.setAttribute('much', much); g.setIndex(index);
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms: apart(lit), transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: /* glsl */`
      ${COMMON} ${SHADOW}
      attribute vec3 much; varying vec3 vMuch, vC;
      void main() {
        vMuch = much; vC = vec3(0.8, 0.88, 0.9) * (uShade * 1.2 + uUp * 0.2 + uKey * 0.28 * sunThrough(position));
        gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
      }`,
    // Thickest at the edge, and torn into streaks along its way.
    fragmentShader: /* glsl */`
      precision highp float; uniform sampler2D uNoise; varying vec3 vMuch, vC;
      void main() {
        float streaks = texture2D(uNoise, vec2(vMuch.y * 0.11 + vMuch.z, vMuch.x * 0.012)).b;
        gl_FragColor = vec4(vC, 0.6 * vMuch.x * vMuch.y * vMuch.y * smoothstep(0.3, 0.62, streaks + 0.25 * vMuch.y));
      }`,
  }));
  mesh.frustumCulled = false; mesh.renderOrder = 4; mesh.visible = false;
  const marks = new Map<string, Mark[]>(), p = new THREE.Vector3(), zero = new THREE.Vector3();
  /** Smoothly through four places in time, from the second to the third. */
  const through = (l: readonly Mark[], i: number, of: 'tip' | 'root', q: number) => {
    const a = l[Math.max(0, i - 1)]![of], b = l[i]![of], c = l[i + 1]![of], d = l[Math.min(l.length - 1, i + 2)]![of], q2 = q * q, q3 = q2 * q;
    return p.copy(zero).addScaledVector(a, -0.5 * q3 + q2 - 0.5 * q).addScaledVector(b, 1.5 * q3 - 2.5 * q2 + 1).addScaledVector(c, -1.5 * q3 + 2 * q2 + 0.5 * q).addScaledVector(d, 0.5 * q3 - 0.5 * q2);
  };
  return {
    mesh,
    /** Somebody's axe is here now: its edge, and how far down the haft the air still follows it. */
    mark(key: string, time: number, tip: THREE.Vector3, root: THREE.Vector3): void {
      const l = marks.get(key) ?? [], last = l.at(-1), gone = last ? time - last.at : 9;
      if (gone <= 0) return;
      if (gone > 0.15) l.length = 0;
      l.push({ at: time, tip: tip.clone(), root: root.clone(), fast: l.length ? tip.distanceTo(last!.tip) / gone : 0 });
      marks.set(key, l);
    },
    draw(time: number): void {
      let k = 0;
      for (const [key, l] of marks) {
        while (l.length > 1 && l[1]!.at < time - LASTS) l.shift();
        if (time - l.at(-1)!.at > LASTS || time < l[0]!.at) { marks.delete(key); continue; }
        if (l.length < 2 || k === MOST) continue;
        const from = Math.max(l[0]!.at, time - LASTS), till = l.at(-1)!.at;
        for (let r = 0, i = 0; r < ROWS; r++) {
          const t = from + ((till - from) * r) / (ROWS - 1);
          while (i < l.length - 2 && l[i + 1]!.at < t) i++;
          const a = l[i]!, b = l[i + 1]!, q = Math.min(1, Math.max(0, (t - a.at) / (b.at - a.at))), v = (k * ROWS + r) * 2;
          const seen = smooth(5, 14, a.fast + (b.fast - a.fast) * q) * (1 - (time - t) / LASTS);
          through(l, i, 'root', q).toArray(at.array, v * 3); through(l, i, 'tip', q).toArray(at.array, v * 3 + 3);
          much.array.set([seen, 0, l[0]!.at % 7, seen, 1, l[0]!.at % 7], v * 3);
        }
        k++;
      }
      mesh.visible = k > 0;
      if (!k) return;
      g.setDrawRange(0, k * (ROWS - 1) * 6); at.needsUpdate = much.needsUpdate = true;
    },
    dispose(): void { g.dispose(); (mesh.material as THREE.Material).dispose(); },
  };
}
