// The animals of GLOAM's island as they are drawn: every part of every one of a kind in one call, set anew each picture.
// Where they are is told (core/gloamherd.ts for the harts); how they carry themselves there, hoof by hoof, is counted in
// core/gloamhoof.ts, one count kept for each animal; here their parts are hung on that.
import * as THREE from 'three';
import { groundAt, hash, smooth, TARN, type Land } from '../core/gloam';
import type { Finch } from '../core/gloamflock';
import { SADDLE } from '../core/gloamfriend';
import { createHoofs, createHops, type Frame, type Hoofs, type Hopper, type Hops } from '../core/gloamhoof';
import type { Leaper, Swimmer } from '../core/gloammere';
import { COMMON, SHADOW, SKINNED, SURFACE, apart, type Lit, type Look } from './gloamlight';
import type { Beasts, Model } from './gloamtypes';

/**
 * A hart as it is told: where it is, which way it stands and from there looks, how far its nose is down, whether it sniffs at someone. How it steps follows from that.
 * `up`: how far it is off the ground, in a leap. `rider`: whoever rides it. `wears`: it has a friend, and wears a blanket and a collar whose wool is of this colour; its crown is in bloom.
 */
export type Hart = { x: number; y: number; z: number; yaw: number; speed: number; way: number; graze: number; size: number; crown: boolean; looks?: number; sniffs?: boolean; up?: number; rider?: string; wears?: THREE.Color };
export type Hare = { x: number; y: number; z: number; yaw: number; speed: number; way: number; size: number };

const { sin, cos, PI, min, max, hypot, atan2, floor } = Math;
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
const NONE: Joint = [0, 0, 0];
/** One joint's turn after another, from the ground up. */
const root = new THREE.Matrix4(), into = new THREE.Matrix4(), step = new THREE.Matrix4(), turn = new THREE.Quaternion(), how = new THREE.Euler(), at = new THREE.Vector3(), size = new THREE.Vector3();
const hang = (from: THREE.Matrix4, p: Joint, x: number, y: number, z: number, out: THREE.Matrix4, side = 1): THREE.Matrix4 =>
  out.multiplyMatrices(from, step.compose(at.set(p[0] * side, p[1], p[2]), turn.setFromEuler(how.set(x, y * side, z * side, 'YXZ')), size.set(side, 1, 1)));
const put = (mesh: THREE.InstancedMesh, m: THREE.Matrix4) => { m.toArray(mesh.instanceMatrix.array, 16 * mesh.count++); };

export const MOST_HARTS = 28, MOST_HARES = 12, GULLS = 9, MOST_FINCHES = 36, MOST_MERES = 4, MOST_CHICKS = 6;

export function faunaMesh(kinds: Beasts, land: Land, look: Look, add: (mesh: THREE.Mesh, look: Look) => void, /** How high the water stands at a spot. */ afloat: (x: number, z: number, time: number) => number) {
  const ground = (x: number, z: number) => groundAt(land, x, z);
  const H = kinds.hart, J = H.joints, harts = drove(look, MOST_HARTS, add);
  const body = harts.part(H.body), neck = harts.part(H.neck), crown = harts.part(H.crown), tail = harts.part(H.tail), ear = harts.part(H.ear, 2);
  const fore = [harts.part(H.fore[0], 2), harts.part(H.fore[1], 2), harts.part(H.fore[2], 2)] as const, hind = [harts.part(H.hind[0], 2), harts.part(H.hind[1], 2), harts.part(H.hind[2], 2)] as const;
  // What those wear that have a friend. Each of them says beside where it is what colour its wool is (`dye`, client/gloamlight.ts).
  const blanket = harts.part(H.worn.back), collar = harts.part(H.worn.neck), bloom = harts.part(H.worn.crown);
  const dyes = [blanket, collar].map((mesh) => { const dye = new THREE.InstancedBufferAttribute(new Float32Array(3 * MOST_HARTS), 3).setUsage(THREE.DynamicDrawUsage); mesh.geometry.setAttribute('dye', dye); return dye; });
  // The legs in numbers, as they stand: the hoof's joint over its sole, and the toe before it.
  const limb = (at: Joint, bend: Joint, pastern: Joint, folds: number): Frame['fore'] => ({ at, upper: [bend[1], bend[2]], lower: [pastern[1], pastern[2]], high: at[1] + bend[1] + pastern[1], toe: 0.085, folds });
  const frame: Frame = { fore: limb(J.fore, J.knee, J.foreHoof, -1), hind: limb(J.hind, J.hock, J.hindHoof, 1) };
  // One count of steps for each of them, kept from picture to picture.
  const gaits: Hoofs[] = [], backs = new Map<string, THREE.Object3D>();
  const upper = new THREE.Matrix4(), lower = new THREE.Matrix4(), head = new THREE.Matrix4(), where: [number, number, number] = [0, 0, 0];
  const hart = (b: Hart, i: number, time: number) => {
    const p = (gaits[i] ??= createHoofs(frame, ground, i)).go(b, time);
    root.compose(at.set(p.x, p.y, p.z), turn.setFromEuler(how.set(p.pitch, p.yaw, p.roll, 'YXZ')), size.setScalar(b.size));
    if (b.rider !== undefined) {
      // Who rides it sits on its back, and that goes with every step.
      let o = backs.get(b.rider);
      if (!o) { o = new THREE.Object3D(); o.matrixAutoUpdate = false; backs.set(b.rider, o); }
      o.matrix.multiplyMatrices(root, step.makeTranslation(0, SADDLE.high, SADDLE.back)).decompose(o.position, o.quaternion, o.scale);
      o.userData.round = gaits[i]!.round();
      o.scale.setScalar(1); o.matrix.compose(o.position, o.quaternion, o.scale); o.matrixWorld.copy(o.matrix);
    }
    put(body, hang(root, J.body, 0, 0, 0, into));
    hang(root, J.neck, p.neck.pitch, p.neck.yaw, p.neck.roll, head);
    put(neck, head);
    if (b.crown) put(crown, head);
    if (b.wears) {
      for (const dye of dyes) b.wears.toArray(dye.array, 3 * blanket.count);
      put(blanket, into); put(collar, head);
      if (b.crown) put(bloom, head);
    }
    // An ear turns forward around what stands up, and lies down around what looks ahead.
    put(ear, hang(head, J.ear, 0, -p.ears[0].turn, p.ears[0].droop, into));
    put(ear, hang(head, J.ear, 0, -p.ears[1].turn, p.ears[1].droop, into, -1));
    put(tail, hang(root, J.tail, p.tail.pitch, p.tail.yaw, 0, into));
    for (let k = 0; k < 4; k++) {
      const l = p.legs[k]!, parts = k < 2 ? fore : hind;
      where[0] = l.x; where[1] = l.y; where[2] = l.z;
      put(parts[0], hang(root, where, l.swing, 0, l.splay, upper, k % 2 ? -1 : 1));
      put(parts[1], hang(upper, k < 2 ? J.knee : J.hock, l.bend, 0, 0, lower));
      put(parts[2], hang(lower, k < 2 ? J.foreHoof : J.hindHoof, l.hoof, 0, 0, into));
    }
  };

  const R = kinds.hare, K = R.joints, hares = drove(look, MOST_HARES, add);
  const hareBody = hares.part(R.body), hareHead = hares.part(R.head), hareEar = hares.part(R.ear, 2), hareFore = hares.part(R.fore), hareThigh = hares.part(R.thigh), hareFoot = hares.part(R.foot);
  const hopper: Hopper = { hip: [K.hip[1], K.hip[2]], thigh: [K.heel[1], K.heel[2]], foot: [K.toes[1], K.toes[2]], shoulder: [K.shoulder[1], K.shoulder[2]], fore: [K.paw[1], K.paw[2]], middle: [0.11, 0] };
  // The hares come and go with who is near, so none has a number of its own: each is known again by where it was.
  const bounds: { hops: Hops; x: number; z: number; seen: number }[] = [];
  let picture = 0;
  const hare = (b: Hare, time: number) => {
    let own = -1, near = 9;
    for (let j = 0; j < bounds.length; j++) { const o = bounds[j]!, d = (o.x - b.x) ** 2 + (o.z - b.z) ** 2; if (o.seen !== picture && d < near) { near = d; own = j; } }
    if (own < 0 && bounds.length < MOST_HARES) own = bounds.push({ hops: createHops(hopper, ground, bounds.length), x: 0, z: 0, seen: -1 }) - 1;
    // None free that was near: the one unseen for longest.
    if (own < 0) for (let j = 0; j < bounds.length; j++) if (bounds[j]!.seen !== picture && (own < 0 || bounds[j]!.seen < bounds[own]!.seen)) own = j;
    if (own < 0) return;
    const o = bounds[own]!, p = o.hops.go(b, time);
    o.x = b.x; o.z = b.z; o.seen = picture;
    root.compose(at.set(p.x, p.y, p.z), turn.setFromEuler(how.set(p.pitch, p.yaw, 0, 'YXZ')), size.setScalar(b.size));
    put(hareBody, root);
    put(hareHead, hang(root, K.head, p.head.pitch, p.head.yaw, 0, head));
    // An ear lies back around what looks to the side, and turns around what stands up.
    put(hareEar, hang(head, K.ear, p.ears[0].droop, -p.ears[0].turn, 0, into));
    put(hareEar, hang(head, K.ear, p.ears[1].droop, -p.ears[1].turn, 0, into, -1));
    put(hareFore, hang(root, K.shoulder, p.fore, 0, 0, into));
    put(hareThigh, hang(root, K.hip, p.thigh, 0, 0, upper));
    put(hareFoot, hang(upper, K.heel, p.foot, 0, 0, into));
  };

  const G = kinds.gull, gulls = drove(look, GULLS, add), gullBody = gulls.part(G.body), inner = gulls.part(G.wing[0], 2), outer = gulls.part(G.wing[1], 2);
  /** Where a gull is at a time: around a middle that wanders over the western shore, now wide and now narrow, rising and sinking. */
  const flown = { x: 0, y: 0, z: 0 };
  const flies = (i: number, time: number) => {
    const own = (n: number) => hash(i, n, 91), r = 14 + 22 * own(1), way = (time * (6.5 + 2 * own(2))) / r + own(3) * 6.3, wide = r * (1 + 0.32 * sin(way * 0.43 + i * 1.7));
    flown.x = -186 + 26 * own(4) + 30 * sin(time * 0.013 + i) + cos(way) * wide; flown.z = -10 + 95 * own(5) + 30 * sin(time * 0.017 + i * 2) + sin(way) * wide;
    flown.y = 11 + 13 * own(6) + 3.5 * sin(way * 0.7 + i);
  };
  /**
   * By the clock. It glides most of the time, its wings held up a little, and beats them where it climbs: down slowly
   * and up quickly, the hand folding on the way up. It lies into its turn, the more the faster and tighter that is.
   */
  const gull = (i: number, time: number, wind: number) => {
    flies(i, time - 0.3);
    const x0 = flown.x, y0 = flown.y, z0 = flown.z;
    flies(i, time + 0.3);
    const x1 = flown.x, y1 = flown.y, z1 = flown.z;
    flies(i, time);
    const ax = flown.x - x0, az = flown.z - z0, bx = x1 - flown.x, bz = z1 - flown.z, fast = hypot(x1 - x0, z1 - z0) / 0.6, climbs = (y1 - y0) / 0.6;
    // How fast it turns, from the way before and the way after.
    const turns = atan2(ax * bz - az * bx, ax * bx + az * bz) / 0.3, bank = max(-0.6, min(0.6, atan2(fast * turns, 9.81)));
    const beats = smooth(0.05, 0.5, climbs + 0.12 * wind), q = time * (2.3 + 0.5 * hash(i, 7, 91)) + i * 0.37, phase = q - floor(q);
    // 1 with the wings up, -1 with them down.
    const stroke = phase < 0.62 ? cos((phase / 0.62) * PI) : -cos(((phase - 0.62) / 0.38) * PI), folds = phase < 0.62 ? 0 : sin(((phase - 0.62) / 0.38) * PI);
    const soars = sin(time * 0.7 + i * 2.1) * 0.035 * (1 - beats);
    root.compose(at.set(flown.x, flown.y - stroke * 0.035 * beats, flown.z), turn.setFromEuler(how.set(max(-0.3, min(0.35, atan2(climbs, fast) * 1.6)) + 0.03 * stroke * beats, atan2(-(x1 - x0), -(z1 - z0)), bank, 'YXZ')), size.setScalar(1));
    put(gullBody, root);
    for (let k = 0; k < 2; k++) {
      // The wing on the inside of a turn is held lower.
      const side = k ? -1 : 1, held = 0.15 + soars - side * bank * 0.12;
      hang(root, G.joints.wing, 0, -0.1 * folds * beats, -held * (1 - 0.6 * beats) - (0.08 + 0.44 * stroke) * beats, upper, side);
      put(inner, upper);
      put(outer, hang(upper, G.joints.bend, 0, -0.25 * folds * beats, 0.24 * (1 - beats) + (0.12 + 0.55 * folds - 0.2 * sin((min(phase, 0.62) / 0.62) * PI)) * beats, lower));
    }
  };

  const F = kinds.finch, finches = drove(look, MOST_FINCHES, add);
  const finchBody = finches.part(F.body), finchHead = finches.part(F.head), legs = finches.part(F.legs), folded = finches.part(F.folded), inside = finches.part(F.wing[0], 2), outside = finches.part(F.wing[1], 2);
  const finch = (b: Finch) => {
    root.compose(at.set(b.x, b.y + F.joints.high * b.size, b.z), turn.setFromEuler(how.set(b.pitch, b.yaw, b.roll, 'YXZ')), size.setScalar(b.size));
    put(finchBody, root);
    put(finchHead, hang(root, F.joints.neck, -0.75 * b.nod - 0.6 * (b.sits ? 0 : b.pitch), b.looks, 0, head));
    if (b.sits) {
      put(folded, root);
      // It bows over its legs, which stay as they stand.
      put(legs, hang(root, NONE, -b.pitch, 0, 0, into));
      return;
    }
    for (let k = 0; k < 2; k++) {
      // Shut, the wings lie back against the body; on the way up the hands trail.
      const side = k ? -1 : 1, open = 1 - b.shut;
      hang(root, F.joints.wing, 0, 1.15 * b.shut, -(0.1 + 0.95 * b.wing) * open - 0.25 * b.shut, upper, side);
      put(inside, upper);
      put(outside, hang(upper, F.joints.bend, 0, 0.5 * b.shut, 0.5 * b.wing * open, lower));
    }
  };

  const M = kinds.mere, meres = drove(look, MOST_MERES, add), chicks = drove(look, MOST_CHICKS, add), leapers = drove(look, 1, add);
  const mereBody = meres.part(M.body), mereHead = meres.part(M.head), mereTail = meres.part(M.tail), mereFolded = meres.part(M.folded), mereArm = meres.part(M.wing[0], 2), mereHand = meres.part(M.wing[1], 2), mereFoot = meres.part(M.foot, 2);
  const chickBody = chicks.part(kinds.chick.body), chickHead = chicks.part(kinds.chick.head), fishBody = leapers.part(kinds.fish.body), fishTail = leapers.part(kinds.fish.tail);
  const mere = (b: Swimmer, time: number) => {
    root.compose(at.set(b.x, afloat(b.x, b.z, time) + b.y * b.size, b.z), turn.setFromEuler(how.set(b.pitch, b.yaw, b.roll, 'YXZ')), size.setScalar(b.size));
    if (b.young) {
      if (chickBody.count < MOST_CHICKS) { put(chickBody, root); put(chickHead, hang(root, kinds.chick.joints.neck, -b.neck.pitch, b.neck.yaw, b.neck.roll, into)); }
      return;
    }
    if (mereBody.count >= MOST_MERES) return;
    put(mereBody, root);
    put(mereHead, hang(root, M.joints.neck, -b.neck.pitch, b.neck.yaw, b.neck.roll, into));
    put(mereTail, hang(root, M.joints.tail, 0, b.tail, 0, into));
    if (b.wing === null) put(mereFolded, root);
    for (let k = 0; k < 2; k++) {
      // Its feet push back in turn and come forward folded.
      const side = k ? -1 : 1, kick = sin(b.strokes * 2 * PI + k * PI);
      put(mereFoot, hang(root, M.joints.foot, 0.15 + 0.85 * kick, 0, 0, into, side));
      if (b.wing === null) continue;
      hang(root, M.joints.wing, 0, 0.1, -(0.15 + 0.85 * b.wing), upper, side);
      put(mereArm, upper);
      put(mereHand, hang(upper, M.joints.bend, 0, 0, 0.45 * b.wing, lower));
    }
  };
  const leaper = (b: Leaper) => {
    root.compose(at.set(b.x, b.y, b.z), turn.setFromEuler(how.set(b.pitch, b.yaw - 0.35 * b.bend, b.roll, 'YXZ')), size.setScalar(b.size));
    put(fishBody, root);
    put(fishTail, hang(root, kinds.fish.joints.tail, 0, b.bend, 0, into));
  };

  return {
    /** All of them for this picture. Those far from the eye are left out, unless somebody sits on one: people are drawn however far they are. */
    set(all: { harts: readonly Hart[]; hares: readonly Hare[]; finches?: readonly Finch[]; mere?: { birds: readonly Swimmer[]; fish: Leaper | null } }, eye: THREE.Vector3, time: number, wind: number, night: number): void {
      harts.clear(); hares.clear(); gulls.clear(); finches.clear(); meres.clear(); chicks.clear(); leapers.clear();
      picture++;
      for (const key of backs.keys()) if (!all.harts.some((b) => b.rider === key)) backs.delete(key);
      for (let i = 0; i < all.harts.length; i++) { const b = all.harts[i]!; if (body.count < MOST_HARTS && (b.rider !== undefined || hypot(b.x - eye.x, b.z - eye.z) < 190)) hart(b, i, time); }
      for (let i = 0; i < all.hares.length; i++) { const b = all.hares[i]!; if (hareBody.count < MOST_HARES && hypot(b.x - eye.x, b.z - eye.z) < 60) hare(b, time); }
      if (night < 0.5 && eye.x < 20) for (let i = 0; i < GULLS; i++) gull(i, time, wind);
      for (const b of all.finches ?? []) if (finchBody.count < MOST_FINCHES) finch(b);
      for (const b of all.mere?.birds ?? []) mere(b, time);
      if (all.mere?.fish) leaper(all.mere.fish);
      harts.done(); hares.done(); gulls.done(); finches.done(); meres.done(); chicks.done(); leapers.done();
      if (blanket.count) for (const dye of dyes) dye.needsUpdate = true;
    },
    /** Where the back of the hart is that somebody rides, as it was drawn last. */
    back: (key: string): THREE.Object3D | null => backs.get(key) ?? null,
    dispose(): void { for (const d of [harts, hares, gulls, finches, meres, chicks, leapers]) d.dispose(); },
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
    uniforms: apart(lit), side: THREE.DoubleSide,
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

/** Dragonflies over the water before the reeds, by day and in dry air: each stands in the air by its spot, darts to the next and stands again. `homes`: where reeds grow. */
export function dartMesh(kind: Beasts['dart'], homes: readonly { x: number; z: number }[], count: number, lit: Lit): THREE.Mesh {
  const g = new THREE.InstancedBufferGeometry(), all: Record<'position' | 'normal' | 'color' | 'tile' | 'trait' | 'beats', number[]> = { position: [], normal: [], color: [], tile: [], trait: [], beats: [] };
  // The body and both pairs of wings in one; `beats` says which wing a corner is on.
  for (const [model, side] of [[kind.body, 0], [kind.wing, 1], [kind.wing, -1]] as const) {
    const flat = model.index ? model.toNonIndexed() : model;
    for (const k of ['position', 'normal', 'color', 'tile', 'trait'] as const) { const a = flat.getAttribute(k); for (let i = 0; i < a.count; i++) for (let c = 0; c < a.itemSize; c++) all[k].push(a.getComponent(i, c) * (side < 0 && c === 0 && (k === 'position' || k === 'normal') ? -1 : 1)); }
    for (let i = 0; i < flat.getAttribute('position').count; i++) all.beats.push(side);
  }
  for (const [k, n] of [['position', 3], ['normal', 3], ['color', 3], ['tile', 3], ['trait', 4], ['beats', 1]] as const) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(all[k]), n));
  const home = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) { const h = homes[floor(hash(i, 1, 93) * homes.length)]; if (!h) continue; const far = hypot(TARN.x - h.x, TARN.z - h.z) || 1; home.set([h.x + (TARN.x - h.x) / far * 1.7, h.z + (TARN.z - h.z) / far * 1.7, hash(i, 2, 93)], i * 3); }
  g.setAttribute('home', new THREE.InstancedBufferAttribute(home, 3));
  g.instanceCount = homes.length ? count : 0;
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms: apart(lit), side: THREE.DoubleSide,
    vertexShader: /* glsl */`
      ${COMMON}
      attribute vec3 home, color, tile; attribute vec4 trait; attribute float beats;
      varying vec3 vAt, vN, vC, vTile; varying vec2 vFeel;
      vec3 stand(float k) { vec3 r = fract(sin(vec3(k, k + 7.3, k + 3.9) * 12.9898 + home.z * vec3(311.7, 183.3, 246.1)) * 43758.5453); return vec3(home.x + (r.x - 0.5) * 3.4, 0.25 + 0.8 * r.y, home.y + (r.z - 0.5) * 3.4); }
      void main() {
        float t = uTime * (0.5 + 0.3 * home.z) + home.z * 50.0, k = floor(t), f = t - k;
        vec3 from = stand(k - 1.0), to = stand(k), goes = to - from, at = mix(from, to, smoothstep(0.0, 0.17, f));
        at += 0.03 * vec3(sin(uTime * 5.0 + k), sin(uTime * 7.0 + home.z * 9.0), cos(uTime * 4.0 + k));
        float far = length(at - uEye), a = atan(-goes.x, -goes.z) + 0.35 * sin(t * 6.3) * smoothstep(0.3, 1.0, f), s = sin(a), c = cos(a);
        float size = 2.3 * step(uNight, 0.3) * step(uWet, 0.1) * step(far, 32.0), beat = beats * (0.25 + 0.7 * sin(uTime * 83.0 + home.z * 40.0));
        vec3 p = position, n = normal;
        if (beats != 0.0) { float w = sin(beat), v = cos(beat); p = vec3(v * p.x - w * p.y, w * p.x + v * p.y, p.z); n = vec3(v * n.x - w * n.y, w * n.x + v * n.y, n.z); }
        p = vec3(c * p.x + s * p.z, p.y, c * p.z - s * p.x); n = vec3(c * n.x + s * n.z, n.y, c * n.z - s * n.x);
        vAt = at + p * size; vN = n; vTile = tile; vFeel = trait.yw;
        vC = color * mix(vec3(1.0), fract(home.z * 7.0) < 0.6 ? vec3(0.25, 0.75, 1.3) : vec3(1.5, 0.45, 0.2), beats == 0.0 ? 1.0 : 0.15);
        gl_Position = size <= 0.0 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(vAt, 1.0);
      }`,
    fragmentShader: `${COMMON} ${SHADOW} ${SURFACE} ${SKINNED} varying vec3 vAt, vN, vC, vTile; varying vec2 vFeel; void main() { vec4 paint = skinAt(floor(vTile.z + 0.5), vTile.xy); if (paint.a < 0.5) discard; gl_FragColor = vec4(shadeAll(vAt, normalize(vN), vC * paint.rgb, vFeel.x, vFeel.y, ign(gl_FragCoord.xy)), 1.0); }`,
  }));
  mesh.frustumCulled = false;
  return mesh;
}
