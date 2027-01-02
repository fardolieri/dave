// Whatever moves on GLOAM's island moves in parts: a leg, a neck, a lid, a hand. Each of them drawn by itself was most of
// what a phone's card was asked for in a picture, and there it is the asking that costs, not the drawing. So all parts of a
// kind are one model here, whose corners know which part they are of, and one table, sent once a picture, says where each
// part of each of them is: a herd is one call to the card, and so is everyone who walks there.
import * as THREE from 'three';
import { RIG, modelLook, type Lit, type Look } from './gloamlight';
import { SKINS, type Model } from './gloamtypes';

export type Part = {
  model: Model;
  /** It takes the colour it is told with: all of it, or only what is of wool. */
  dyed?: 'all' | 'wool';
  /** Its free ends (`trait.x` not 0) go by a place of their own: which, on the right and on the left. Without one they stay. */
  swings?: readonly [right: number | null, left: number | null];
  /** Those are hair, which swings away from the neck and never into it. */
  hair?: boolean;
  /** A limb that bends in two places: which of the `bends` says how. */
  bends?: number;
  /** A sheet: which of its points each corner is, the first of them, and which side of it. */
  sheet?: { of: ArrayLike<number>; side: ArrayLike<number>; first: number };
  /** No snow stays on it. */
  bare?: boolean;
  /** It never got wet, whoever holds it. */
  dry?: boolean;
};
/** What is told of each beside its parts: how many places for free ends, bends of limbs, and points of its sheets. */
export type More = { swings?: number; bends?: number; points?: number };

/** So many numbers are in a row of the table, four to a texel. */
const WIDE = RIG.wide * 4;
/** How thick a sheet is: its lining lies so far inside. */
const THICK = 0.014;

const SIZES = { position: 3, normal: 3, color: 3, tile: 3, trait: 4 } as const;
/** Models in one, each where `at` puts it: what stands together and never moves is one call to the card. */
export const together = (all: readonly { model: Model; at?: THREE.Matrix4 }[]): Model => {
  const whole = new THREE.BufferGeometry(), corners = (m: Model) => m.getAttribute('position').count, many = all.reduce((n, p) => n + corners(p.model), 0), index: number[] = [];
  for (const [name, size] of Object.entries(SIZES)) whole.setAttribute(name, new THREE.BufferAttribute(new Float32Array(many * size), size));
  let from = 0;
  for (const { model, at } of all) {
    const placed = at ? model.clone().applyMatrix4(at) : model, order = model.getIndex(), count = corners(model);
    for (const [name, size] of Object.entries(SIZES)) { const a = placed.getAttribute(name), into = whole.getAttribute(name); for (let i = 0; i < count; i++) for (let c = 0; c < size; c++) into.setComponent(from + i, c, a.getComponent(i, c)); }
    for (let i = 0, n = order?.count ?? count; i < n; i++) index.push(from + (order ? order.getX(i) : i));
    from += count;
  }
  whole.setIndex(index);
  return whole;
};
/** All parts in one model. What a corner is of is told in `part`: where in the table its place is, its free end's or its sheet's point, what else it is (`RIG`), and its bend. */
const joined = (parts: readonly Part[], at: { swing(i: number): number; bend(i: number): number; point(i: number): number }) => {
  const whole = together(parts), model = new THREE.InstancedBufferGeometry(), place = whole.getAttribute('position'), part = new Float32Array(place.count * 4), wool = SKINS.indexOf('wool');
  let from = 0;
  parts.forEach((p, k) => {
    const count = p.model.getAttribute('position').count, trait = p.model.getAttribute('trait'), tile = p.model.getAttribute('tile');
    for (let i = 0; i < count; i++) {
      const sways = trait.getX(i), free = sways === 0 ? null : p.swings?.[sways < 0 ? 1 : 0] ?? null, dyed = p.dyed === 'all' || (p.dyed === 'wool' && Math.round(tile.getZ(i)) === wool);
      const what = (dyed ? RIG.dyed : 0) + (p.hair ? RIG.hair : 0) + (p.bare ? 0 : RIG.snowy) + (p.dry ? RIG.dry : 0);
      part.set([1 + RIG.part * k, p.sheet ? -2 - at.point(p.sheet.first + p.sheet.of[i]!) : free === null ? -1 : at.swing(free), what, p.bends === undefined ? -1 : at.bend(p.bends)], (from + i) * 4);
      // A corner of a sheet has no place of its own: only which side it is on, and how far inside.
      if (p.sheet) place.setXYZ(from + i, p.sheet.side[i]!, p.sheet.side[i]! < 0 ? THICK : 0, 0);
    }
    from += count;
  });
  for (const name of Object.keys(SIZES)) model.setAttribute(name, whole.getAttribute(name));
  model.setAttribute('part', new THREE.BufferAttribute(part, 4));
  model.setIndex(whole.getIndex());
  return model;
};

const NONE = new THREE.Color(1, 1, 1);

/** `add` hangs a mesh into the view. */
export function createRigs(lit: Lit, opts: { soft: boolean }, add: (mesh: THREE.Mesh, look: Look) => void) {
  let data = new Float32Array(WIDE), room = 0;
  const table = new THREE.DataTexture(data, RIG.wide, 1, THREE.RGBAFormat, THREE.FloatType);
  const rigs: { sends(from: number): number; near(only: boolean): void; dispose(): void }[] = [];
  return {
    /** A kind: its parts, and how many of it there are at most. `way`: it gives way to the eye, so many metres around. */
    rig(parts: readonly Part[], most: number, way = 0, more: More = {}) {
      const swings = 1 + RIG.part * parts.length, bends = swings + 3 * (more.swings ?? 0), points = bends + (more.bends ?? 0), long = points + 2 * (more.points ?? 0);
      // The table has room for all of them there can be.
      room += most * long;
      const high = Math.ceil(room / RIG.wide);
      data = new Float32Array(WIDE * high); table.image = { data, width: RIG.wide, height: high };
      const geometry = joined(parts, { swing: (i) => swings + 3 * i, bend: (i) => bends + i, point: (i) => points + 2 * i });
      const from = { value: 0 }, look = modelLook(lit, { soft: opts.soft, way, rig: { table: { value: table }, from, long: { value: long } } }), mesh = new THREE.Mesh(geometry, look.seen);
      // What is known of each, in the order they came, and which of them may throw a shadow close by.
      const told = new Float32Array(long * 4 * most), close: boolean[] = [];
      let many = 0, o = 0, nears = 0;
      mesh.frustumCulled = false; mesh.visible = false; mesh.matrixAutoUpdate = false;
      add(mesh, look);
      const place = (i: number, m: THREE.Matrix4) => { const e = m.elements; for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) told[o + (i + r) * 4 + c] = e[c * 4 + r]!; };
      const self = {
        mesh,
        /** One more of them, with none of its parts yet; false when there is no room for it. `near`: its shadow may fall close by. `wet`: up to which height in the world, and how much. */
        adds(near: boolean, wet?: THREE.Vector2): boolean {
          if (many >= most) return false;
          o = many * long * 4; close[many++] = near;
          told.fill(0, o, o + long * 4);
          if (wet) { told[o] = wet.x; told[o + 1] = wet.y; }
          return true;
        },
        /** Where a part of it is. One that is not put is not seen. `glow`: how much what glows of it does, by the night if nothing is said. */
        put(part: number, m: THREE.Matrix4, colour: THREE.Color = NONE, glow = -1): void {
          const i = 1 + part * RIG.part, c = o + (i + 3) * 4;
          place(i, m);
          told[c] = colour.r; told[c + 1] = colour.g; told[c + 2] = colour.b; told[c + 3] = glow;
        },
        /** How free ends are turned against the rest of their part, and where they swing. */
        swing(i: number, m: THREE.Matrix4): void { place(swings + 3 * i, m); },
        /** How a limb bends, as `LookOptions.bends` has it. */
        bend(i: number, v: THREE.Vector4): void { v.toArray(told, o + (bends + i) * 4); },
        /** Where the points of its sheets are, from `first` on: eight numbers each, where it is from where its part is, and which way the sheet faces there, one left out after each three. */
        points(at: Float32Array, first: number): void { told.set(at, o + (points + 2 * first) * 4); },
        clear(): void { many = 0; },
      };
      rigs.push({
        sends(start) {
          from.value = start;
          let to = start * 4;
          nears = 0;
          // Those near first: for their shadows' map the others are left off the end.
          for (const near of [true, false]) for (let i = 0; i < many; i++) if (close[i] === near) { data.set(told.subarray(i * long * 4, (i + 1) * long * 4), to); to += long * 4; if (near) nears++; }
          geometry.instanceCount = many; mesh.visible = many > 0;
          return to / 4;
        },
        near(only) { const n = only ? nears : many; geometry.instanceCount = n; mesh.visible = n > 0; },
        dispose() { geometry.dispose(); look.seen.dispose(); look.cast.dispose(); },
      });
      return self;
    },
    /** Sends the card all that was told since the last time. */
    sends(): void {
      let to = 0;
      for (const r of rigs) to = r.sends(to);
      table.clearUpdateRanges();
      for (let row = 0; row * RIG.wide < to; row++) table.addUpdateRange(row * WIDE, WIDE);
      if (to) table.needsUpdate = true;
    },
    /** Only those whose shadows may fall close by, or all of them again. */
    near(only: boolean): void { for (const r of rigs) r.near(only); },
    dispose(): void { for (const r of rigs) r.dispose(); table.dispose(); },
  };
}
export type Rigs = ReturnType<typeof createRigs>;
export type Rig = ReturnType<Rigs['rig']>;
