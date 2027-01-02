// What stands on GLOAM's island by the hundred and never moves: trees, plants, rocks. Where each of them stands is told to
// the card once, in a table, and a picture only says which of them it shows, in a list. All kinds that wear the same look
// are one mesh, with all their models in it, so the card is got ready for them once; then it is a short call for each kind.
import * as THREE from 'three';
import { HERD, type Look } from './gloamlight';
import { together } from './gloamrig';
import type { Model } from './gloamtypes';

/** Who looks: the eye, the sun's shadows close by, those far off, and a fire's. Each has a list of its own. */
export const EYE = 0, NEAR = 1, FAR = 2, FIRE = 3;
export type Pass = typeof EYE | typeof NEAR | typeof FAR | typeof FIRE;
/** One model in one look: where it is in the look's mesh, and for each pass where its list begins and how long it is. */
export type Kind = { model: Model; start: number; count: number; from: [number, number, number, number]; many: [number, number, number, number] };
type Flock = { look: Look; kinds: Kind[]; mesh: THREE.Mesh };

const WIDE = HERD.wide * 4;
/** A table of so many numbers, in whole rows. */
const tableOf = (numbers: number) => { const high = Math.max(1, Math.ceil(numbers / WIDE)), t = new THREE.DataTexture(new Float32Array(WIDE * high), HERD.wide, high, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true; return t; };
/** Has the numbers from `from` to `to` sent, and the rest of their rows. */
const resend = (t: THREE.DataTexture, from: number, to: number) => { for (let row = Math.floor(from / WIDE); row * WIDE < to; row++) t.addUpdateRange(row * WIDE, WIDE); t.needsUpdate = true; };

export type Herds = ReturnType<typeof createHerds>;
/** `uniforms`: what the looks of all herds read. */
export function createHerds(renderer: THREE.WebGLRenderer, uniforms: { uStands: { value: THREE.Texture | null }; uListed: { value: THREE.Texture | null } }) {
  const gl = renderer.getContext() as WebGL2RenderingContext, places: number[] = [], flocks = new Map<Look, Flock>(), firsts = new WeakMap<WebGLProgram, WebGLUniformLocation | null>();
  let stands: THREE.DataTexture | null = null, listed: THREE.DataTexture | null = null, pass: Pass = EYE, end = 0, sent = 0, known = false;
  const rows = (m: THREE.Matrix4, out: { [i: number]: number }, o: number) => { const e = m.elements; for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) out[o + r * 4 + c] = e[c * 4 + r]!; };
  /** Called with the mesh's program, corners and numbers in place, all but for which of them to draw. */
  const draws = (f: Flock) => {
    const program = gl.getParameter(gl.CURRENT_PROGRAM) as WebGLProgram | null;
    if (!program) return; // a card just lost, before the page is told
    const index = f.mesh.geometry.getIndex()!.array, type = index instanceof Uint32Array ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT;
    let first = firsts.get(program);
    if (first === undefined) firsts.set(program, first = gl.getUniformLocation(program, 'uFirst'));
    for (const k of f.kinds) {
      const many = k.many[pass];
      if (!many) continue;
      gl.uniform1i(first, k.from[pass]);
      gl.drawElementsInstanced(gl.TRIANGLES, k.count, type, k.start * index.BYTES_PER_ELEMENT, many);
      renderer.info.update(k.count, gl.TRIANGLES, many);
    }
  };
  return {
    /** One more that stands there; its number. */
    place(m: THREE.Matrix4): number { const i = places.length / HERD.long; rows(m, places, places.length); return i; },
    /** It stands another way now. */
    put(i: number, m: THREE.Matrix4): void { const o = i * HERD.long; rows(m, stands!.image.data as Float32Array, o); if (known) resend(stands!, o, o + HERD.long); },
    kind(model: Model, look: Look): Kind {
      let f = flocks.get(look);
      if (!f) flocks.set(look, f = { look, kinds: [], mesh: new THREE.Mesh(new THREE.InstancedBufferGeometry(), look.seen) });
      const kind: Kind = { model, start: 0, count: 0, from: [0, 0, 0, 0], many: [0, 0, 0, 0] };
      f.kinds.push(kind);
      return kind;
    },
    /** Once all are placed: their meshes. Each is drawn in every pass that has any of its kinds. */
    done(): Flock[] {
      stands = tableOf(places.length); (stands.image.data as Float32Array).set(places);
      // At worst all of them are in every list, and in two looks while one melts into the other.
      listed = tableOf((places.length / HERD.long) * 8);
      // Until the card knows all of them, one that changes goes with the rest.
      stands.onUpdate = () => { known = true; };
      uniforms.uStands.value = stands; uniforms.uListed.value = listed;
      for (const f of flocks.values()) {
        const whole = together(f.kinds), into = f.mesh.geometry as THREE.InstancedBufferGeometry;
        for (const [name, a] of Object.entries(whole.attributes)) into.setAttribute(name, a);
        into.setIndex(whole.getIndex());
        // Of itself it draws none: that is what `draws` is for.
        into.instanceCount = 0;
        let start = 0;
        for (const k of f.kinds) { k.start = start; k.count = k.model.getIndex()?.count ?? k.model.getAttribute('position').count; start += k.count; }
        f.mesh.frustumCulled = false; f.mesh.matrixAutoUpdate = false; f.mesh.visible = false;
        f.mesh.onAfterRender = () => draws(f);
      }
      return [...flocks.values()];
    },
    /** From here on lists are made anew, from the first on. */
    begins(): void { end = sent = 0; listed?.clearUpdateRanges(); },
    /** `which` are what a pass shows of a kind, or the first `many` of them. */
    shows(k: Kind, pass: Pass, which: readonly number[], many = which.length): void {
      const to = listed!.image.data as Float32Array;
      k.from[pass] = end; k.many[pass] = many;
      for (const i of which) to[end++] = i;
    },
    /** A pass shows of a kind what another does, or so many from where the other's begin. */
    alike(k: Kind, pass: Pass, as: Pass, many = k.many[as]): void { k.from[pass] = k.from[as]; k.many[pass] = many; },
    /** Sends the card the lists made since the last time. */
    sends(): void { if (end > sent) resend(listed!, sent, end); sent = end; },
    /** From here on the meshes draw what this pass shows. */
    turn(to: Pass): void { pass = to; for (const f of flocks.values()) f.mesh.visible = f.kinds.some((k) => k.many[to] > 0); },
    dispose(): void { stands?.dispose(); listed?.dispose(); for (const f of flocks.values()) { f.mesh.geometry.dispose(); f.look.seen.dispose(); f.look.cast.dispose(); } },
  };
}
