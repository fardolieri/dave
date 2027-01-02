// Trees as they are felled (core/gloamfell.ts says how far each has gone): a tree is sawn in two in numbers, a stump and
// what stood on it, each with its rings; the upper part tips over the stump, comes down, lies there and is gone.
import * as THREE from 'three';
import { groundAt, hash, mix, smooth, type Land } from '../core/gloam';
import { CUT, fallsFor, grown, lasts, lying, shudders, tips, trails, type Fell, type Trunk } from '../core/gloamfell';
import type { Look } from './gloamlight';
import type { Puff } from './gloamland';
import { SKINS, type Model } from './gloamtypes';

const { PI, cos, hypot, max, min, sin, round } = Math;
const NAMES = ['position', 'normal', 'color', 'tile', 'trait'] as const, WIDE = [3, 3, 3, 3, 4] as const, ALL = 16;
const BARKS = new Set(SKINS.flatMap((s, i) => (/Bark|deadwood/.test(s) ? [i] : []))), RINGS2 = SKINS.indexOf('logEnd');

/** A tree cut through `high` metres over its foot: what stays and what falls, each closed where it was sawn. They share their corners. */
export function sawnThrough(model: Model, high: number): { stump: Model; top: Model } {
  const of = NAMES.map((n) => model.getAttribute(n)), index = model.getIndex(), v: number[] = [], low: number[] = [], up: number[] = [];
  const count = of[0]!.count, corners = index ? index.count : count;
  for (let i = 0; i < count; i++) of.forEach((a, k) => { for (let c = 0; c < WIDE[k]!; c++) v.push(a.getComponent(i, c)); });
  const y = (i: number) => v[i * ALL + 1]!, cuts = new Map<string, number>(), ends: [number, number][] = [];
  /** The corner where an edge goes through the cut. */
  const at = (a: number, b: number): number => {
    const k = a < b ? `${a}:${b}` : `${b}:${a}`;
    let i = cuts.get(k);
    if (i === undefined) { const u = (high - y(a)) / (y(b) - y(a)); i = v.length / ALL; for (let c = 0; c < ALL; c++) v.push(mix(v[a * ALL + c]!, v[b * ALL + c]!, u)); cuts.set(k, i); }
    return i;
  };
  for (let t = 0; t < corners; t += 3) {
    const f = [0, 1, 2].map((k) => (index ? index.getX(t + k) : t + k)) as [number, number, number], over = f.filter((i) => y(i) >= high).length;
    if (over === 3) { up.push(...f); continue; }
    if (over === 0) { low.push(...f); continue; }
    // The corner that is alone on its side first.
    while ((y(f[0]) >= high) !== (over === 1) || (y(f[1]) >= high) === (over === 1)) f.push(f.shift()!);
    const [a, b, c] = f, p = at(a, b), q = at(a, c), [one, two] = over === 1 ? [up, low] : [low, up];
    one.push(a, p, q); two.push(p, b, c, p, c, q);
    if (BARKS.has(round(v[a * ALL + 11]!))) ends.push([p, q]);
  }
  // The edges of the cut, joined into rings; each is closed with a lid that shows the wood's own rings.
  const key = (i: number) => `${round(v[i * ALL]! * 500)},${round(v[i * ALL + 2]! * 500)}`, next = new Map<string, { i: number; to: string }[]>();
  for (const [p, q] of ends) for (const [a, b] of [[p, q], [q, p]] as const) { const l = next.get(key(a)) ?? []; l.push({ i: a, to: key(b) }); next.set(key(a), l); }
  const seen = new Set<string>();
  for (const from of next.keys()) {
    const ring: number[] = [];
    for (let k: string | undefined = from; k !== undefined && !seen.has(k);) { seen.add(k); const l: { i: number; to: string }[] = next.get(k)!; ring.push(l[0]!.i); k = l.find((e) => !seen.has(e.to))?.to; }
    if (ring.length < 5) continue;
    let mx = 0, mz = 0, r = 0;
    for (const i of ring) { mx += v[i * ALL]! / ring.length; mz += v[i * ALL + 2]! / ring.length; }
    for (const i of ring) r = max(r, hypot(v[i * ALL]! - mx, v[i * ALL + 2]! - mz));
    for (const [list, side] of [[low, 1], [up, -1]] as const) {
      const lid = (x: number, z: number) => { v.push(x, high, z, 0, side, 0, 0.92, 0.84, 0.72, 0.5 + 0.43 * (x - mx) / r, 0.5 + 0.43 * (z - mz) / r, RINGS2, 0, 0, 0, 0.4); return v.length / ALL - 1; };
      const mid = lid(mx, mz), rim = ring.map((i) => lid(v[i * ALL]!, v[i * ALL + 2]!));
      rim.forEach((i, k) => { list.push(mid, i, rim[(k + 1) % rim.length]!); });
    }
  }
  const all = new THREE.InterleavedBuffer(new Float32Array(v), ALL), made = (list: number[]): Model => {
    const g = new THREE.BufferGeometry();
    let off = 0;
    NAMES.forEach((n, k) => { g.setAttribute(n, new THREE.InterleavedBufferAttribute(all, WIDE[k]!, off)); off += WIDE[k]!; });
    g.setIndex(list);
    return g;
  };
  return { stump: made(low), top: made(up) };
}

/** The notch an axe cuts, on a trunk 1 thick, its middle toward +z: raw wood, lit on its lower side, dark where the two sides meet, torn along its edges; its ends run out under the bark. */
export function bite(): Model {
  const pos: number[] = [], nor: number[] = [], rgb: number[] = [], tile: number[] = [], trait: number[] = [], index: number[] = [], n = 12;
  // From its upper edge to its lower: how high, how bright.
  const rows = [[0.5, 0.74], [0.16, 0.6], [0.015, 0.2], [-0.05, 0.34], [-0.2, 1], [-0.5, 1.12]] as const;
  for (let i = 0; i <= n; i++) {
    const on = (i / n) * 2 - 1, a = on * 0.8, r = 1.045 - 0.16 * on ** 4, tall = (1 - on ** 2) ** 0.55;
    rows.forEach(([h, tone], k) => {
      const torn = k === 0 || k === rows.length - 1 ? 1 + 0.34 * (hash(i, k, 71) - 0.5) : 1, fibre = tone * (0.86 + 0.28 * hash(i, k, 72));
      pos.push(r * sin(a), h * tall * torn, r * cos(a)); nor.push(sin(a) * 0.9, k < 3 ? -0.3 : 0.45, cos(a) * 0.9);
      rgb.push(0.42 * fibre, 0.265 * fibre, 0.12 * fibre); tile.push(0.5, 0.5, 0); trait.push(0, 0, 0, 0.3);
      if (i < n && k < rows.length - 1) { const q = i * rows.length + k; index.push(q, q + 1, q + rows.length, q + 1, q + rows.length + 1, q + rows.length); }
    });
  }
  const g = new THREE.BufferGeometry();
  for (const [name, list, wide] of [['position', pos, 3], ['normal', nor, 3], ['color', rgb, 3], ['tile', tile, 3], ['trait', trait, 4]] as const) g.setAttribute(name, new THREE.Float32BufferAttribute(list, wide));
  g.setIndex(index);
  return g;
}

/** How far the bark is from the middle of a tree where it is cut, toward (x, z). */
function barkAt(model: Model, x: number, z: number): number {
  const at = model.getAttribute('position'), tile = model.getAttribute('tile'), index = model.getIndex(), n = index ? index.count : at.count, l = hypot(x, z);
  let far = 0;
  for (let t = 0; t < n; t += 3) {
    const f = [0, 1, 2].map((k) => (index ? index.getX(t + k) : t + k)), over = f.map((i) => at.getY(i) >= CUT);
    if ((over[0] === over[1] && over[1] === over[2]) || !BARKS.has(round(tile.getZ(f[0]!)))) continue;
    const ends = [0, 1, 2].filter((k) => over[k] !== over[(k + 1) % 3]).map((k) => { const a = f[k]!, b = f[(k + 1) % 3]!, u = (CUT - at.getY(a)) / (at.getY(b) - at.getY(a)); return [mix(at.getX(a), at.getX(b), u), mix(at.getZ(a), at.getZ(b), u)] as const; });
    // Where the line outward from the middle goes through this edge of the cut.
    const [[ax, az], [bx, bz]] = ends as [readonly [number, number], readonly [number, number]], a = ax * z - az * x, b = bx * z - bz * x;
    if (a * b > 0 || a === b) continue;
    const u = a / (a - b); far = max(far, (mix(ax, bx, u) * x + mix(az, bz, u) * z) / l);
  }
  return far;
}

/** A tree on its way down: which, where the middle of its crown is, how tall it is, and the seconds until it lands, below 0 once it has. */
export type Coming = { tree: number; x: number; y: number; z: number; tall: number; left: number };
/** What is heard and felt of it: a blow, a trunk that begins to tip, one that comes down. */
export type Felled = ({ what: 'creak'; lands: number; since: number; kind?: never } | { what: 'chop' | 'crash'; kind?: number }) & { x: number; y: number; z: number; /** How big, 0 to 1. */ big: number };
export type FellingOptions = {
  land: Land; trunks: readonly Trunk[];
  /** A tree as it stands: its model, where that is, and the way to change it: with a matrix of another, or none at all. */
  stands: (tree: number) => { model: Model; m: THREE.Matrix4; put(m: THREE.Matrix4 | null, /** And its shadow far off. */ anew: boolean): void };
  /** What trees wear when they are not drawn as part of the wood. */
  look: Look;
  /** Where the notches are (`bite`), and how many are there. */
  bites: { put(i: number, m: THREE.Matrix4): void; shows(many: number): void };
  add: (mesh: THREE.InstancedMesh, look: Look) => void;
  puff: (what: Puff, x: number, y: number, z: number, hard: number, time: number) => void;
};
/** As many trees may bear a notch at once. */
export const NOTCHED = 64;

export function createFelling({ land, trunks, stands, look, bites, add, puff }: FellingOptions) {
  const ground = (x: number, z: number) => groundAt(land, x, z);
  type Parts = { stump: THREE.InstancedMesh; top: THREE.InstancedMesh };
  const cut = new Map<Model, Parts>();
  const many = (g: Model, l: Look, most: number) => { const m = new THREE.InstancedMesh(g, l.seen, most); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; m.count = 0; add(m, l); return m; };
  /** Which way the branches of each that falls are left behind, and how far. */
  const behind = (g: Model, most: number): Model => { g.setAttribute('lags', new THREE.InstancedBufferAttribute(new Float32Array(most * 3), 3).setUsage(THREE.DynamicDrawUsage)); return g; };
  const partsOf = (model: Model): Parts => { let p = cut.get(model); if (!p) { const { stump, top } = sawnThrough(model, CUT), most = trunks.filter((_, i) => stands(i).model === model).length; p = { stump: many(stump, look, most), top: many(behind(top, most), look, most) }; cut.set(model, p); } return p; };
  /** How each was in the last picture: when it was last struck, how long ago that was, whether it still shook, and whether it is drawn in its place in the wood. */
  const known = new Map<number, { at: number; since: number; shakes: boolean; whole: boolean; /** Whether it was falling or down. */ falls: boolean; lies: ReturnType<typeof lying> | null; /** How wide and how deep its trunk is, as its notch meets it from `way`. */ notch: { way: number; wide: number; deep: number } | null }>();
  const m = new THREE.Matrix4(), n = new THREE.Matrix4(), axis = new THREE.Vector3(), turn = new THREE.Quaternion(), pivot = new THREE.Vector3(), foot = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), up = new THREE.Vector3(0, 1, 0), size = new THREE.Vector3();
  const told: Felled[] = [];
  const coming: Coming[] = [];
  /** `base` turned `by` rad over the spot `over`, toward `way`, and moved by what `to` is from there. */
  const tipped = (base: THREE.Matrix4, way: number, by: number, over: THREE.Vector3, to: THREE.Vector3) => {
    turn.setFromAxisAngle(axis.set(-cos(way), 0, sin(way)), by);
    return m.makeTranslation(-over.x, -over.y, -over.z).premultiply(n.compose(to, turn, one)).multiply(base);
  };

  return {
    /** Those that fall just now, or have just landed. */
    coming: (): readonly Coming[] => coming,
    /** All that were struck as they are `now`, by the Room's clock. Tells what there is to hear. */
    draw(fells: ReadonlyMap<number, Fell>, now: number, time: number): readonly Felled[] {
      told.length = coming.length = 0;
      for (const p of cut.values()) p.stump.count = p.top.count = 0;
      let bitten = 0;
      for (const [tree, k] of known) if (!fells.has(tree)) { if (!k.whole) stands(tree).put(stands(tree).m, true); known.delete(tree); }
      for (const [tree, f] of fells) {
        const t = trunks[tree]!, s = stands(tree), since = (now - f.at) / 1000, was = known.get(tree), k = was ?? { at: 0, since: 99, shakes: false, whole: true, falls: false, lies: null, notch: null }, { x, z, size: big } = t.at, high = t.at.y + CUT * big, dx = -sin(f.way), dz = -cos(f.way), falls = f.hits >= t.takes;
        if (!was) known.set(tree, k);
        // A friend's last blow was a moment before mine: it falls as theirs drove it, and was heard already.
        if (f.at !== k.at) k.lies = null;
        if (f.at !== k.at && since < 1.5 && !(falls && k.falls)) {
          // Chips fly from the cut, and something comes down out of the crown.
          for (let i = 0; i < 4; i++) puff('chip', x - dx * t.r, high, z - dz * t.r, 0.35 + 0.35 * i, time);
          for (let i = 0; i < 2; i++) { const a = Math.random() * 2 * PI, r = (0.06 + 0.08 * Math.random()) * t.tall; puff(leafOf(s.model), x + cos(a) * r, t.at.y + t.tall * (0.45 + 0.3 * Math.random()), z + sin(a) * r, 0.5, time); }
          told.push({ what: 'chop', kind: f.kind ?? 0, x, y: high, z, big: min(1, t.r / 0.5) });
          if (falls) told.push({ what: 'creak', since: max(0, since), lands: fallsFor(t.tall, (k.lies ??= lying(t, f.way, ground)).to), x, y: high, z, big: min(1, t.tall / 20) });
        }
        k.at = f.at; k.falls = falls;
        if (!falls) {
          const by = shudders(since, t.tall);
          if (!k.whole) s.put(s.m, true);
          if (by !== 0 || k.shakes) s.put(tipped(s.m, f.way, by, foot.set(x, t.at.y, z), foot), false);
          k.shakes = by !== 0;
          k.whole = true;
          // The bite, on the side the blows come from, wider and deeper with each.
          if (k.notch?.way !== f.way) {
            const e = s.m.elements, bark = (by: number) => { const a = sin(f.way + by), b = cos(f.way + by); return (barkAt(s.model, a * e[0]! + b * e[2]!, a * e[8]! + b * e[10]!) || t.r / big) * big; };
            k.notch = { way: f.way, wide: (bark(-0.7) + bark(0.7)) / 2, deep: bark(0) };
          }
          if (bitten < NOTCHED) bites.put(bitten++, m.compose(pivot.set(x, high, z), turn.setFromAxisAngle(up, f.way), size.set(k.notch.wide, 0.13 + (0.2 * f.hits) / t.takes, k.notch.deep)));
          continue;
        }
        const g = grown(since);
        if (g >= 1 && k.whole) continue;
        if (g > 0) { s.put(m.copy(s.m).scale(size.setScalar(g)), false); k.whole = g >= 1; if (k.whole) s.put(s.m, true); } else if (k.whole || !was) { s.put(null, true); k.whole = false; }
        const parts = partsOf(s.model), lies = k.lies ??= lying(t, f.way, ground), lands = fallsFor(t.tall, lies.to);
        if (g < 0.5) parts.stump.setMatrixAt(parts.stump.count++, s.m);
        const there = lasts(since, lands);
        if (there > 0) {
          const by = tips(since, t.tall, lies.to), slips = smooth(0.62, 1, by / lies.to);
          // It turns on the far edge of its stump until it slides off that onto the ground.
          pivot.set(x + dx * t.r * 0.7, high, z + dz * t.r * 0.7); foot.set(x, high, z);
          const down = foot.set(mix(pivot.x, lies.x, slips), mix(pivot.y, lies.y - 0.7 * t.r, slips * slips) - (1 - there) * (2.2 * t.r + 0.06 * t.tall), mix(pivot.z, lies.z, slips));
          if (since < lands + 1.5) coming.push({ tree, x: pivot.x + dx * sin(by) * 0.6 * t.tall, y: pivot.y + cos(by) * 0.6 * t.tall, z: pivot.z + dz * sin(by) * 0.6 * t.tall, tall: t.tall, left: lands - since });
          const lag = trails(since, t.tall, lies.to);
          parts.top.geometry.getAttribute('lags').setXYZ(parts.top.count, -dx * cos(by) * lag, sin(by) * lag, -dz * cos(by) * lag);
          parts.top.setMatrixAt(parts.top.count++, tipped(s.m, f.way, by, pivot, down));
        }
        // Needles come down out of the crown all the way.
        if (there > 0 && since < lands && since - k.since < 0.5) for (let n = Math.floor(k.since * 14); n < Math.floor(since * 14); n++) {
          const by = tips(since, t.tall, lies.to), far = t.tall * (0.4 + 0.5 * Math.random()), off = (Math.random() - 0.5) * 0.25 * t.tall;
          puff(leafOf(s.model), x + dx * sin(by) * far + dz * off, high + cos(by) * far, z + dz * sin(by) * far - dx * off, 0.3, time);
        }
        if (k.since < lands && since >= lands && since - lands < 1) {
          const along = (far: number) => [lies.x + dx * far, lies.z + dz * far] as const, leaf = leafOf(s.model);
          for (let far = 0.5; far < 0.9 * t.tall; far += t.tall / 11) for (const side of [-1, 1]) { const [a, b] = along(far), off = side * (0.4 + 0.5 * Math.random()); puff('dust', a + dz * off, ground(a + dz * off, b - dx * off) + 0.1, b - dx * off, 1.6, time); }
          for (let i = 0; i < 16; i++) { const [a, b] = along(t.tall * (0.35 + 0.55 * Math.random())), off = (Math.random() - 0.5) * 0.3 * t.tall; puff(leaf, a + dz * off, ground(a, b) + 0.4 + 0.09 * t.tall * Math.random(), b - dx * off, 1, time); }
          told.push({ what: 'crash', x: along(0.5 * t.tall)[0], y: lies.y, z: along(0.5 * t.tall)[1], big: min(1, t.tall / 20) });
        }
        k.since = since;
      }
      for (const p of cut.values()) for (const mesh of [p.stump, p.top]) { mesh.visible = mesh.count > 0; if (mesh.visible) { mesh.instanceMatrix.needsUpdate = true; const lags = mesh.geometry.getAttribute('lags'); if (lags) lags.needsUpdate = true; } }
      bites.shows(bitten);
      return told;
    },
    dispose(): void { for (const p of cut.values()) { p.stump.dispose(); p.top.dispose(); } },
  };
}
const leaves = new WeakMap<Model, Puff>();
/** What falls out of a tree: needles, leaves, or the copper ones. */
function leafOf(model: Model): Puff {
  let l = leaves.get(model);
  if (!l) {
    const tile = model.getAttribute('tile'), worn = new Set<string>();
    for (let i = 0; i < tile.count; i += 7) worn.add(SKINS[round(tile.getZ(i))]!);
    leaves.set(model, l = worn.has('copper') ? 'copper' : worn.has('needles') || worn.has('pineNeedles') ? 'needle' : 'leaf');
  }
  return l;
}
