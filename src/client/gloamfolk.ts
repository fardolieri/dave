// The wayfarers of GLOAM as they are drawn. How they carry themselves is core/gloamgait.ts, their cloaks are
// core/gloamcloth.ts; here the parts are hung on that: legs and arms bent so that they reach, the cloth laid over it, the
// lamp swinging from its hand, and where they sit in the boat.
import * as THREE from 'three';
import { CAMP, HALL, JETTY, floorAt, groundAt, hash, housed, mix, ownOf, plainAt, slipAt, smooth, woodAt, type Does, type Land } from '../core/gloam';
import { HAFT, act, swing } from '../core/gloamacts';
import { beatOf } from '../core/gloamfell';
import { SADDLE } from '../core/gloamfriend';
import type { Coming } from './gloamfell';
import { SEAT_TURNS } from '../core/gloamboat';
import { createTrails } from './gloamtrail';
import { createCloth, type Cloth, type Rod } from '../core/gloamcloth';
import { LEG, createGait, kneeOf, type Arm, type Gait, type Pose } from '../core/gloamgait';
import { modelLook, type Lit, type Look, gustAt } from './gloamlight';
import { PEOPLE } from './gloamheads';
import { HAND } from './gloammodels';
import type { Folk, Model, Sheet } from './gloamtypes';

/** A wayfarer as drawn. */
export type Walker = {
  key: string; x: number; y: number; z: number; yaw: number; speed: number; lamp: boolean; air: boolean; swims: boolean; colour: THREE.Color;
  /** Their place on the boat, the first at its helm; where they are then follows from it. */
  seat?: number;
  /** They sit on a hart; where they are then follows from its back. */
  rides?: boolean;
  /** Which of the heads is theirs; without one it follows from their key. */
  look?: number;
  /** Where their eyes go, which way in the world and how far up. */
  looks?: { yaw: number; pitch: number };
  /** What they do, and whether they sat down where they are. */
  does?: Does; rests?: boolean; /** Ducked and softly. */ sneaks?: boolean; /** Pods in their hand. */ pods?: number;
  /** A swing of the axe: how long ago it began, which of a row it is, and where it meets a trunk, if it does: how far before them and how high over their feet. */
  swing?: { since: number; kind: number; off: { far: number; high: number } | null };
};
/** A foot that came down, or, if it `falls`, somebody who came down into the water. */
export type Step = { key: string; x: number; y: number; z: number; yaw: number; right: boolean; hard: number; runs?: boolean; sneaks?: boolean; lands?: boolean; wet?: number; falls?: boolean };
export type Movement = Step | { key: string; x: number; z: number; gear: 'cape' | 'lamp' };
export type FolkOptions = {
  scene: THREE.Scene; lit: Lit; folk: Folk; land: Land; soft: boolean;
  /** Told of every mesh that throws a shadow, and of a wayfarer who is gone. */
  casts: (mesh: THREE.Mesh, look: Look) => void; forget: (root: THREE.Object3D) => void;
  ship: THREE.Object3D; seats: readonly (readonly [number, number, number])[]; afloat: (x: number, z: number, time: number) => number;
  /** The back of the hart somebody rides (`userData.round`: where in its stride it is), or null while it is not drawn. */
  backOf: (key: string) => THREE.Object3D | null;
  /** A lantern tree's pod, hung from its stalk's top. */
  pod: Model;
  /** A spot on the tiller, from its end (0) back to its post (1), in the world. */
  tiller: (along: number, out: THREE.Vector3) => THREE.Vector3;
  /** Where one can sit down: how high over the floor, and which way one looks there. Null where there is nothing to sit by. */
  /** A drop falls there. */
  drips: (x: number, y: number, z: number, time: number) => void;
  /** And what a leg throws up that goes through the sea. */
  sprays: (x: number, y: number, z: number, hard: number, time: number) => void;
  rest: (x: number, y: number, z: number, taken: (x: number, z: number) => boolean, /** They want to sit, not only stand about. */ asked: boolean) => Rest | null;
};
/** `own`: where they stood, because they wanted to sit. */
export type Rest = { x: number; y: number; z: number; yaw: number; high: number; own?: true };

const { PI, acos, atan2, min, max, sin, cos, hypot, abs } = Math;
const clamp = (v: number, a: number, b: number) => min(b, max(a, v));
const V = () => new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), UP2 = new THREE.Vector3(0, 0.03, 0);
/**
 * What wool is dyed in here, round the circle of hues: [hue, how strong, how light], from madder over rust, weld and
 * lichen to woad and mulberry. A friend's own colour is as bright as a screen makes it: their name keeps it so, their
 * clothes take the dye nearest to it.
 */
const DYES = [[0, 0.46, 0.39], [0.07, 0.52, 0.42], [0.13, 0.5, 0.46], [0.22, 0.29, 0.38], [0.36, 0.25, 0.37], [0.5, 0.28, 0.39], [0.6, 0.37, 0.43], [0.7, 0.25, 0.42], [0.82, 0.2, 0.39], [0.92, 0.27, 0.4], [1, 0.46, 0.39]] as const;
export const dyed = (own: THREE.Color): THREE.Color => {
  const { h } = own.getHSL({ h: 0, s: 0, l: 0 }, THREE.SRGBColorSpace), i = max(1, DYES.findIndex(([at]) => at >= h)), [a, s0, l0] = DYES[i - 1]!, [b, s1, l1] = DYES[i]!, t = (h - a) / (b - a);
  return new THREE.Color().setHSL(h, s0 + (s1 - s0) * t, l0 + (l1 - l0) * t, THREE.SRGBColorSpace);
};
/** Whether somebody blinks just now: every few seconds, sometimes twice. */
const blinks = (time: number, own: number): boolean => {
  const n = Math.floor(time / 2.3), into = time - 2.3 * n - 1.6 * hash(n, 997 * own, 907), odds = hash(n, 997 * own, 908);
  return odds < 0.75 && into > 0 && into < 0.13 || odds < 0.15 && into > 0.26 && into < 0.37;
};
/** Who sits still for so many seconds nods off now and then, for some seconds at a time. */
const DROWSY = 25;
const dozes = (time: number, own: number): boolean => hash(Math.floor(time / 7 + own), 997 * own, 909) < 0.5;
/** Something one turns the head to. */
type Sight = { x: number; z: number };
type Drape = { cloth: Cloth; mesh: THREE.Mesh; sheet: Sheet; at: THREE.BufferAttribute; facing: THREE.BufferAttribute; on: THREE.Object3D };
type Puppet = {
  root: THREE.Group; hips: THREE.Group; chest: THREE.Group; head: THREE.Group; arms: [THREE.Group, THREE.Group]; /** Each arm as drawn, its hand closed or loose. */ hands: THREE.Mesh[]; /** What their tunic is of. */ wool: THREE.Color; /** How the arms move what lies over the shoulders. */ lifts: [THREE.Matrix4, THREE.Matrix4]; face: THREE.Mesh; /** Over the eyes, when they are shut. */ lids: THREE.Mesh; /** How far they have nodded off. */ nods: number; /** Where they last looked, and when they turned there. */ gazed: THREE.Vector2; stirred: number; legs: [THREE.Group, THREE.Group]; bends: { arms: [THREE.Vector4, THREE.Vector4]; legs: [THREE.Vector4, THREE.Vector4] };
  lamp: THREE.Group; axe: THREE.Group; /** How much the axe is in the hand, not on the back, how much of a swing is seen, when the last one was, and which of a row. */ draws: number; wields: number; /** Where the elbow of the arm that swings it was. */ elbow: THREE.Vector3; hewed: number; blow: number; /** How much their left foot is ahead for it. */ steps: number; glow: { value: number }; looks: Look[]; gait: Gait; drapes: Drape[]; rods: Rod[]; at: number; seat: number; /** How far the swell carries them: 0 on their feet, 1 afloat. */ rides: number; /** How much of the rain and of a storm they feel. */ soaks: number; braves: number; /** Up to what height over their feet the sea has wet them, since when they are out of it, and what of a drop is due. */ drenched: number; out: number; drop: number; /** The same of the spray their legs throw up. */ spray: number; /** How much they look at the trunk they strike, and how high the cut is. */ aims: number; strikes: number; drench: { value: THREE.Vector2 }; /** How fast they go up, and how much the air of a fall lifts their cloak. */ dropping: number; plunges: number; /** How much they stare at a falling tree, and hold on to their hat in a fall. */ awe: number; /** Which tree that is. */ sees: Coming | null; /** How far they stepped back from it. */ backs: number; /** How free the arm is to lean on the knee: not with the lamp lit in it. */ leans: number; /** How near they hold their hands to a fire. */ warm: number; /** The last gust they felt, and the animal they look at: which, and until when; how far head and shoulders are turned to it, and how long ago the last one was. */ gust: number; reels: number; reeling: number; flails: number; eyes: { at: number; till: number } | null; glance: number; follows: number; side: number; noticed: number; clutch: number;
  /** Where they were in the last picture. */
  stood: { x: number; y: number; z: number; yaw: number };
  /** The lamp's own weight: where it hangs now and hung before; where what it hangs from was, and how fast that goes. */
  /** The free ends of hair and beard: where they hang in the world, how fast they go, where they hung from, and what the head's look is told of them. */
  mane: THREE.Vector3; maned: THREE.Vector3; combed: THREE.Vector3; hangs: THREE.Matrix4;
  bob: THREE.Vector3; bobbed: THREE.Vector3; hooked: THREE.Vector3; drawn: THREE.Vector3;
  /** How much they are up over the neck of the hart they ride, and how much each hand is in its collar. */ posts: number; reins: [number, number];
  /** The pods in their hand, how far that is held out, and how they swing from it. */ pods: THREE.Group; offers: number; swings: THREE.Vector2;
  /** Since when they stand still, where they sat down, and where they stood then. */
  still: number; rest: Rest | null; sank: { x: number; z: number }; idle: Pose; own: number;
  /** Where on the tiller the hand is, how nearly the lamp is over the knee, how far the arm has raised it, and how nearly it stands on the ground beside them. */
  grip: number; lap: number; /** How much either hand lies on its knee. */ knees: [number, number]; /** How much they climb the ladder, and how far off its rails they are kept. */ rungs: number; clings: number; /** How much the left hand holds the lamp on its way from the belt to the ground. */ fetches: number; lit: number; puts: number; /** Whether it was a log they sat on last. */ logs: boolean;
  /** What they do, since when, how much of it is seen, and the last beat a dancer's foot came down on. */
  does: Does | null; began: number; much: number; beat: number; swung: number;
  /** How long they have stood about, which of the `HABITS` they have taken up (-1: none), since when, and the last chance they had at one. */
  stands: number; habit: number; took: number; had: number; /** When something cut it short, else Infinity. */ cut: number; /** Whether it was taken up by lamplight. */ by: boolean;
  /** How they are drawn now. Out of one way of being into another (standing, sitting, on the boat) they go from how they were `was`, in `long` seconds since `since`; `aboard`, that is told from what they get `on`, the boat or a hart, which goes on meanwhile. */
  shown: Pose; was: { root: THREE.Vector3; turn: THREE.Quaternion; pose: Pose; feet: [THREE.Vector3, THREE.Vector3]; since: number; long: number; hop: number; aboard: boolean; on: THREE.Object3D | null; /** Onto a hart: from which side of it, and how long the steps up to it take. */ up?: { side: number; walks: number }; /** How much higher their hips come to be, as it was when they began. */ climbs?: number } | null;
};
const CHEST = ['pitch', 'yaw', 'roll'] as const, FOOT = ['x', 'y', 'z', 'pitch', 'yaw'] as const, HIPS = ['x', 'high', 'z', 'pitch', 'yaw', 'roll'] as const, ARM = ['swing', 'out', 'turn', 'bend'] as const;
const copied = (p: Pose): Pose => ({ y: p.y, hips: { ...p.hips }, chest: { ...p.chest }, head: { ...p.head }, feet: [{ ...p.feet[0] }, { ...p.feet[1] }], arms: [{ ...p.arms[0] }, { ...p.arms[1] }] });

const onto = (out: Pose, p: Pose): void => { out.y = p.y; Object.assign(out.hips, p.hips); Object.assign(out.chest, p.chest); Object.assign(out.head, p.head); for (const k of [0, 1] as const) { Object.assign(out.feet[k], p.feet[k]); Object.assign(out.arms[k], p.arms[k]); } };
const NOTHING = createGait(() => 0).pose;
/** The jetty's ladder (client/gloamharbour.ts): where its rails stand, its lowest rung, and how far apart they are. */
const LADDER = { x: JETTY.x - JETTY.ladder, z: JETTY.z - JETTY.broad - 0.2, low: -0.72, rung: 0.29 } as const;
/** Where the lamp hangs from the belt while it is out, from the hips. */
const HOOK = [-0.235, 0.07, 0.12] as const;
/** Small habits of whoever stands about: the hand to the hat's brim, or over the eyes to look far; with a lamp they look round by that. How long each takes, and where on the head the hand goes. */
const HABITS = [{ long: 2.3, at: [0.235, 0.2, -0.2] }, { long: 4.6, at: [0.13, 0.115, -0.19] }] as const;
/** Where the first of them goes on a head without a brim. */
const BRIMLESS = [0.125, 0.2, -0.095] as const;
/** How much of the cape below its collar hangs by the way they go, not by the shoulders, and the air it streams in at a run, m/s. Of a back bent lower than `STOOPS` it lies on the back down to one row, and falls from there. */
const FOLLOWS = 0.6, STREAMS = 6, STOOPS = -0.24, BACK = 3;
/** A sheet of a wayfarer: how firmly each of its rows keeps its cut, and how light it is. */
const CLOAK = { firm: [0, 80, 38, 16, 6, 3, 1.8, 1.2], light: 0.26 }, SKIRT = { firm: [0, 30, 14, 9], light: 0.05 };

export function createFolk({ scene, lit, folk, land, soft, casts, forget, ship, seats, backOf, pod, afloat, tiller, rest, drips, sprays }: FolkOptions) {
  const J = folk.joints, puppets = new Map<string, Puppet>(), steps: Movement[] = [], trails = createTrails(lit), podded = modelLook(lit, { soft });
  scene.add(trails.mesh);

  const drape = (sheet: Sheet, how: typeof CLOAK, look: Look, on: THREE.Object3D): Drape => {
    // Its corners are its own; what its skin is and how it takes the light it shares with all others.
    const own = new THREE.BufferGeometry(), at = new THREE.BufferAttribute(new Float32Array(sheet.of.length * 3), 3), facing = new THREE.BufferAttribute(new Float32Array(sheet.of.length * 3), 3);
    for (const name of ['color', 'tile', 'trait']) own.setAttribute(name, sheet.model.getAttribute(name));
    at.setUsage(THREE.DynamicDrawUsage); facing.setUsage(THREE.DynamicDrawUsage);
    own.setAttribute('position', at); own.setAttribute('normal', facing); own.setIndex(sheet.model.getIndex());
    const mesh = new THREE.Mesh(own, look.seen);
    mesh.frustumCulled = false;
    casts(mesh, look);
    return { cloth: createCloth({ rest: sheet.rest, rows: sheet.rows, cols: sheet.cols, closed: sheet.closed, ...how }), mesh, sheet, at, facing, on };
  };
  const make = (w: Walker): Puppet => {
    const own = ownOf(w.key), dye = dyed(w.colour), wool = new THREE.Color(...PEOPLE[(w.look ?? own) % PEOPLE.length]!.wool);
    const limb = (joints: readonly [number, number]) => new THREE.Vector4(joints[0], 0, joints[1], 0), glow = { value: 0 }, dark = { value: 0 }, drench = { value: new THREE.Vector2(-99, 0) };
    const bends: Puppet['bends'] = { arms: [limb(folk.bends.arm), limb(folk.bends.arm)], legs: [limb(folk.bends.leg), limb(folk.bends.leg)] };
    const cloth = modelLook(lit, { own: dye, soft, glow: dark, drench }), lifts: Puppet['lifts'] = [new THREE.Matrix4(), new THREE.Matrix4()], mantle = modelLook(lit, { own: dye, soft, glow: dark, drench, hangs: { value: lifts[0] }, left: { value: lifts[1] } }), woollen = modelLook(lit, { own: wool, soft, glow: dark, drench }), plain = modelLook(lit, { soft, glow: dark, drench }), lit2 = modelLook(lit, { soft, glow, drench }), hangs = new THREE.Matrix4(), hair = modelLook(lit, { soft, glow: dark, drench, hangs: { value: hangs } });
    const sleeves = bends.arms.map((value) => modelLook(lit, { own: wool, soft, glow: dark, drench, bends: { value } })), trousers = bends.legs.map((value) => modelLook(lit, { soft, glow: dark, drench, bends: { value } }));
    const root = new THREE.Group(), lamp = new THREE.Group(), axe = new THREE.Group(), pods = new THREE.Group();
    const part = (model: Model, look: Look, into: THREE.Object3D) => { const m = new THREE.Mesh(model, look.seen); into.add(m); casts(m, look); return m; };
    const joint = (into: THREE.Object3D, x = 0, y = 0, z = 0, side = 1) => { const g = new THREE.Group(); g.position.set(x * side, y, z); g.scale.x = side; into.add(g); return g; };
    const hips = joint(root, 0, LEG.high), chest = joint(hips, 0, J.waist - LEG.high), head = joint(chest, J.neck[0], J.neck[1] - J.waist, J.neck[2]);
    part(folk.hips, plain, hips); part(folk.chest, woollen, chest); part(folk.mantle, mantle, chest); const face = part(folk.heads[(w.look ?? own) % folk.heads.length]!, hair, head);
    const arms: Puppet['arms'] = [joint(chest, J.arm[0], J.arm[1] - J.waist, J.arm[2]), joint(chest, J.arm[0], J.arm[1] - J.waist, J.arm[2], -1)], legs: Puppet['legs'] = [joint(root), joint(root, 0, 0, 0, -1)];
    const hands = arms.map((a, k) => part(folk.loose, sleeves[k]!, a));
    legs.forEach((l, k) => part(folk.leg, trousers[k]!, l));
    part(folk.lamp, lit2, lamp); part(folk.axe, plain, axe);
    // Three of them in a bunch, each on its own stalk, alight at night like those on the trees.
    for (const [x, z, lean] of [[0, 0, 0], [0.045, 0.02, 0.34], [-0.03, 0.045, -0.3]] as const) { const m = part(pod, podded, pods); m.position.set(x, 0, z); m.rotation.set(0.5 * lean, 9 * x, lean); }
    pods.visible = false;
    scene.add(root, lamp, axe, pods);
    const drapes = [drape(folk.cloak, CLOAK, cloth, chest), drape(folk.skirt, SKIRT, woollen, hips)];
    for (const d of drapes) scene.add(d.mesh);
    // (They throw no shadow of their own, and are there only while the eyes are shut.)
    const lids = new THREE.Mesh(folk.lids[0]!, hair.seen); lids.visible = false; head.add(lids);
    return { root, hips, chest, head, arms, hands, face, lids, nods: 0, gazed: new THREE.Vector2(), stirred: -99, legs, bends, lamp, axe, posts: 0, reins: [0, 0], pods, offers: 0, swings: new THREE.Vector2(), draws: 0, wields: 0, elbow: V(), hewed: -99, blow: 0, steps: 0, glow, mane: V(), maned: V(), combed: V(), hangs, wool, lifts, looks: [cloth, mantle, woollen, plain, lit2, hair, ...sleeves, ...trousers], gait: createGait((x, z) => floorAt(land, x, z), own / 997), drapes, rods: Array.from({ length: 11 }, () => ({ ax: 0, ay: 0, az: 0, bx: 0, by: 0, bz: 0, r: 0, ox: 0, oz: 0 })), at: -1, seat: -1, rides: w.swims ? 1 : 0, soaks: 0, braves: 0, drenched: 0, out: -99, drop: 0, spray: 0, drench, aims: 0, strikes: 1.2, dropping: 0, plunges: 0, awe: 0, sees: null, backs: 0, leans: 1, warm: 0, gust: -1, reels: 0, reeling: 0, flails: 0, eyes: null, glance: 0, follows: 0, side: 0, noticed: -99, clutch: 0, stood: { x: w.x, y: w.y, z: w.z, yaw: w.yaw }, bob: V(), bobbed: V(), hooked: V(), drawn: V(), still: 0, rest: null, sank: { x: 0, z: 0 }, idle: copied(NOTHING), own: own / 997, grip: 0.2, lap: 0, fetches: 0, knees: [0, 0], rungs: 0, clings: 0, lit: w.lamp ? 1 : 0, puts: 0, logs: false, does: null, began: 0, much: 0, beat: 0, swung: 0, stands: 0, habit: -1, took: 0, had: 0, cut: Infinity, by: false, shown: copied(NOTHING), was: null };
  };
  const drop = (key: string, p: Puppet) => {
    for (const o of [p.root, p.lamp, p.axe, p.pods, ...p.drapes.map((d) => d.mesh)]) { scene.remove(o); forget(o); }
    for (const d of p.drapes) d.mesh.geometry.dispose();
    for (const l of p.looks) { l.seen.dispose(); l.cast.dispose(); }
    puppets.delete(key);
  };

  const hip = V(), to = V(), ahead = V(), pole = V(), hinge = V(), back = V(), knee = V(), foot = V(), basis = new THREE.Matrix4();
  /** A leg from its joint to where its ankle is. */
  const leg = (p: Puppet, pose: Pose, k: 0 | 1) => {
    const side = k ? -1 : 1, f = pose.feet[k], g = p.legs[k], bend = p.bends.legs[k];
    hip.set(side * LEG.apart, 0, 0).applyQuaternion(p.hips.quaternion).add(p.hips.position);
    to.set(f.x, f.y, f.z).sub(hip);
    const { x, y, z, hinge: h, folds } = kneeOf(to.x, to.y, to.z, 0.6 * f.yaw + 0.4 * pose.hips.yaw);
    hinge.set(h.x, h.y, h.z); ahead.set(-x, -y, -z).normalize(); back.crossVectors(hinge, ahead);
    g.position.copy(hip); g.quaternion.setFromRotationMatrix(basis.makeBasis(hinge, ahead, back));
    foot.set(-sin(f.yaw) * cos(f.pitch), sin(f.pitch), -cos(f.yaw) * cos(f.pitch));
    bend.y = -folds; bend.w = clamp(atan2(foot.dot(ahead), -foot.dot(back)) + folds, -1.2, 0.8);
  };
  const how = new THREE.Euler();
  const arm = (p: Puppet, a: Arm, k: 0 | 1) => { const side = k ? -1 : 1; p.arms[k].quaternion.setFromEuler(how.set(a.swing, a.turn * side, a.out * side, 'XZY')); p.bends.arms[k].y = a.bend; };
  /** The right arm from its shoulder to a spot in the world, the elbow down and out, or where `elbow` says; `much` of the way from how it was held. */
  const reach = (p: Puppet, spot: THREE.Vector3, much: number, elbow: readonly [number, number, number] = [0.45, -0.75, 0.5], k: 0 | 1 = 0, /** Where the elbow was, and how soon it follows: an arm that is all but straight does not spin round itself. */ was?: THREE.Vector3, soon = 1) => {
    const g = p.arms[k], bend = p.bends.arms[k], over = -bend.x, under = hypot(HAND[1] - bend.x, HAND[2]), ahead2 = atan2(-HAND[2], bend.x - HAND[1]);
    p.chest.worldToLocal(to.copy(spot)).sub(g.position);
    const l = clamp(to.length(), 0.2, over + under - 0.012);
    to.normalize(); pole.set(...elbow); if (k) pole.x *= -1; pole.addScaledVector(to, -pole.dot(to));
    if (was) { was.addScaledVector(to, -was.dot(to)); const sure = soon * smooth(0.05, 0.6, pole.length()); if (was.lengthSq() > 1e-4) pole.normalize().lerp(was.normalize(), 1 - sure); }
    pole.normalize(); was?.copy(pole);
    const lean = (over * over + l * l - under * under) / (2 * over * l);
    ahead.copy(to).multiplyScalar(lean).addScaledVector(pole, Math.sqrt(max(0, 1 - lean * lean))).negate();
    hinge.crossVectors(pole, to).normalize(); back.crossVectors(hinge, ahead);
    g.quaternion.slerp(turn.setFromRotationMatrix(basis.makeBasis(hinge, ahead, back)), much);
    bend.y += (PI - acos(clamp((over * over + under * under - l * l) / (2 * over * under), -1, 1)) - ahead2 - bend.y) * much;
    g.updateMatrixWorld(true);
  };
  /** Where a spot on a limb, given as if it hung straight, is in the world. */
  const on = (g: THREE.Object3D, bend: THREE.Vector4, x: number, y: number, z: number, out: THREE.Vector3) => {
    if (y < bend.x) { const s = sin(bend.y), c = cos(bend.y), h = y - bend.x; y = bend.x + c * h - s * z; z = s * h + c * z; }
    return out.set(x, y, z).applyMatrix4(g.matrixWorld);
  };

  const across = V(), edge = V(), lies2 = new THREE.Matrix4(), hung = new THREE.Quaternion(), grip = V();
  /** Where on the back the axe has its grip, and the elbow of who takes hold of it there. */
  const HUNG = V().set(0.13, 0, 0.305), DRAWS = [0.9, -0.3, 0.6] as const, bent: [number, number, number] = [0, 0, 0];
  /** How an axe is turned whose haft goes one way from the hand and whose edge looks another. */
  const axed = (haft: THREE.Vector3, looks: THREE.Vector3, out: THREE.Quaternion) => {
    haft.normalize(); looks.addScaledVector(haft, -looks.dot(haft)).normalize();
    across.crossVectors(looks, haft); // y up is away from the edge, z back along the haft
    return out.setFromRotationMatrix(lies2.makeBasis(across, looks.negate(), haft.negate()));
  };
  /** Where the axe is: across the back, in the hand that hangs, or as a swing has it. */
  const carries = (p: Puppet, hold: ReturnType<typeof swing> | null, much: number) => {
    // On the back, its head over the left shoulder.
    p.chest.localToWorld(grip.copy(HUNG)); axed(ahead.set(-0.3, 0.5, -0.02).transformDirection(p.chest.matrixWorld), edge.set(-0.85, -0.5, 0).transformDirection(p.chest.matrixWorld), hung);
    p.axe.position.copy(grip); p.axe.quaternion.copy(hung);
    const q = smooth(0.4, 0.55, p.draws);
    if (q === 0) { p.axe.updateMatrixWorld(true); return; }
    const arm = p.arms[0], bend = p.bends.arms[0];
    on(arm, bend, HAND[0], HAND[1], HAND[2], spot); on(arm, bend, 0.012, bend.x, 0, knee);
    // Hanging, it goes on ahead of the hand, its edge down.
    back.copy(spot).sub(knee).normalize(); ahead.set(0, 0, -1).transformDirection(p.root.matrixWorld).addScaledVector(back, 0.25);
    axed(ahead, edge.copy(back).addScaledVector(UP, -0.3), turn);
    if (hold && much > 0) turn.slerp(axed(ahead.set(...hold.haft).transformDirection(p.root.matrixWorld), edge.set(...hold.edge).transformDirection(p.root.matrixWorld), inv), much);
    p.axe.position.lerp(spot, q); p.axe.quaternion.slerp(turn, smooth(0.45, 1, p.draws));
    p.axe.updateMatrixWorld(true);
  };

  /** The tree that falls just now. */
  let coming: readonly Coming[] = [], sights: readonly Sight[] = [];
  const a = V(), b = V(), n = V(), dressed = V(), neck = V(), evens = new THREE.Quaternion(), falls = new THREE.Quaternion(), leans = new THREE.Euler();
  const dress = (p: Puppet, d: Drape, rods: readonly Rod[], dt: number, time: number, wind: { x: number; y: number; z: number }, floor: number | ((x: number, z: number) => number), top: number) => {
    const { sheet, cloth } = d, { rows, cols, rest, of, side } = sheet, m = d.on.matrixWorld, held = cloth.held, now = cloth.now, at = d.at.array as Float32Array, facing = d.facing.array as Float32Array;
    // Only its collar turns with the shoulders. Below that it hangs by the way they go, or every stride would fling the hem from side to side.
    const cape = d.on === p.chest, hung = cols * 3;
    if (cape) {
      d.on.matrixWorld.decompose(neck, evens, n); evens.premultiply(inv.copy(p.root.quaternion).invert());
      leans.setFromQuaternion(evens, 'YXZ'); leans.y = 0; leans.z *= 0.4; evens.setFromEuler(leans).premultiply(p.root.quaternion);
      leans.x = max(leans.x, STOOPS); falls.setFromEuler(leans).premultiply(p.root.quaternion);
    }
    for (let i = 0; i < rest.length; i += 3) {
      const below = Math.floor(i / hung) - BACK, over = i - below * hung;
      if (cape && below > 0) a.fromArray(rest, i).sub(n.fromArray(rest, over)).applyQuaternion(falls).add(n.fromArray(held, over));
      else {
        a.fromArray(rest, i).applyMatrix4(m);
        if (cape && i >= hung) a.lerp(n.fromArray(rest, i).applyQuaternion(evens).add(neck), min(FOLLOWS, 0.4 * Math.floor(i / hung)));
      }
      held[i] = a.x; held[i + 1] = a.y; held[i + 2] = a.z;
    }
    cloth.go(dt, time, wind, rods, floor, top);
    // Kept near the wayfarer in numbers too, so that none are lost far out on the island.
    const o = p.root.position;
    d.mesh.position.copy(o);
    for (let v = 0; v < of.length; v++) {
      const i = of[v]!, r = (i / cols) | 0, c = i % cols, l = c ? i - 1 : sheet.closed ? i + cols - 2 : i, e = c + 1 < cols ? i + 1 : sheet.closed ? i - cols + 2 : i, u = r ? i - cols : i, w = r + 1 < rows ? i + cols : i;
      a.set(now[e * 3]! - now[l * 3]!, now[e * 3 + 1]! - now[l * 3 + 1]!, now[e * 3 + 2]! - now[l * 3 + 2]!); b.set(now[w * 3]! - now[u * 3]!, now[w * 3 + 1]! - now[u * 3 + 1]!, now[w * 3 + 2]! - now[u * 3 + 2]!);
      n.crossVectors(a, b).normalize().multiplyScalar(sheet.closed ? 1 : -1);
      const in2 = side[v]! < 0 ? 0.014 : 0;
      at[v * 3] = now[i * 3]! - n.x * in2 - o.x; at[v * 3 + 1] = now[i * 3 + 1]! - n.y * in2 - o.y; at[v * 3 + 2] = now[i * 3 + 2]! - n.z * in2 - o.z;
      n.multiplyScalar(side[v]!).toArray(facing, v * 3);
    }
    d.at.needsUpdate = d.facing.needsUpdate = true;
  };
  const rod = (r: Rod, from: THREE.Vector3, till: THREE.Vector3, thick: number) => { r.ax = from.x; r.ay = from.y; r.az = from.z; r.bx = till.x; r.by = till.y; r.bz = till.z; r.r = thick; };


  /** On the boat one goes with it: the first stands with a hand on the tiller, the others sit on its benches, their feet on its floor. */
  const seated = (p: Puppet, w: Walker, seat: number, time: number): Pose => {
    const { pose } = p.gait, helm = seat === 0, at = seats[seat]!, floor = seats[0]![1], own = time * 1.1 + seat * 2.3, breath = sin(time * 1.7 + seat);
    p.root.quaternion.copy(ship.quaternion).multiply(turn.setFromAxisAngle(UP, SEAT_TURNS[seat] ?? 0));
    p.root.position.set(at[0] - (helm ? 0.3 : 0), at[1] - (helm ? 0 : LEG.high - 0.1), at[2]).applyMatrix4(ship.matrixWorld);
    // Against the roll of the sea they hold themselves upright, half of the way.
    keel.set(0, 1, 0).applyQuaternion(inv.copy(p.root.quaternion).invert());
    const roll = -clamp(keel.x, -0.5, 0.5), pitch = clamp(keel.z, -0.5, 0.5);
    // The helm goes with the tiller, as far as the feet let it.
    const aside = helm ? clamp(p.root.worldToLocal(tiller(0.25, hand)).x - 0.3, -0.7, 0.7) : 0;
    Object.assign(pose.hips, { x: helm ? 0.02 * sin(own * 0.6) + 0.36 * aside : 0, high: helm ? 0.84 : LEG.high, z: 0, pitch: (helm ? -0.03 : 0.06) + 0.4 * pitch, yaw: helm ? 0.12 : 0, roll: 0.5 * roll - 0.12 * aside });
    Object.assign(pose.chest, { pitch: (helm ? -0.04 : -0.1) + 0.35 * pitch + 0.014 * breath, yaw: helm ? -0.1 - 0.3 * aside : 0.06 * sin(own * 0.4), roll: 0.35 * roll - 0.1 * aside });
    const seeks = w.looks ? clamp(((w.looks.yaw - w.yaw + 3 * PI) % (2 * PI)) - PI - (SEAT_TURNS[seat] ?? 0), -1.1, 1.1) : 0.4 * clamp(sin(own * 0.31) * 2, -1, 1);
    Object.assign(pose.head, { pitch: 0.06, yaw: seeks * 0.8, roll: 0 });
    pose.feet.forEach((f, k) => { const s = k ? -1 : 1; Object.assign(f, helm ? { x: s * 0.16, y: LEG.ankle, z: k ? 0.12 : -0.12 } : { x: s * 0.14, y: floor - at[1] + LEG.high - 0.1 + LEG.ankle, z: -0.44 + 0.05 * k }, { pitch: 0, yaw: -s * 0.18 }); });
    Object.assign(pose.arms[0], helm ? { swing: -0.5, out: 0.25, turn: -0.2, bend: 0.5 } : { swing: 0.5, out: 0.12, turn: 0.5, bend: 0.75 });
    Object.assign(pose.arms[1], { swing: 0.45, out: 0.12, turn: 0.45, bend: 0.8 });
    p.gait.drop();
    return pose;
  };
  /** A hart that is not drawn yet: about where its back would be. */
  const nowhere = (w: Walker): THREE.Object3D => { const o = new THREE.Object3D(); o.position.set(w.x, w.y + SADDLE.high, w.z); o.quaternion.setFromAxisAngle(UP, w.yaw); o.updateMatrixWorld(true); return o; };
  /**
   * On a hart's back they sit with their knees round it and a hand in its collar, and go along with it: still at a walk,
   * up and down with every other step at a trot, and out of the seat and over its neck at a gallop.
   */
  const astride = (p: Puppet, w: Walker, on: THREE.Object3D, time: number, dt: number): Pose => {
    const { pose } = p.gait, round = (on.userData.round as number | undefined) ?? 0, trots = smooth(2.2, 3.4, w.speed) * (1 - smooth(5, 6.4, w.speed)), fast = smooth(5.4, 8, w.speed), breath = sin(time * 1.7 + p.own * 7);
    p.posts += (fast - p.posts) * (1 - Math.exp(-4 * dt));
    const runs = p.posts, beat = sin(2 * PI * round), rises = trots * 0.075 * max(0, beat) + runs * (0.1 + 0.03 * sin(2 * PI * (round - 0.1)));
    p.root.quaternion.copy(on.quaternion);
    p.root.position.set(0, 0.145 - LEG.high, 0).applyQuaternion(on.quaternion).add(on.position);
    // They keep themselves upright over it, most of the way.
    keel.set(0, 1, 0).applyQuaternion(inv.copy(p.root.quaternion).invert());
    const roll = -clamp(keel.x, -0.6, 0.6), pitch = clamp(keel.z, -0.6, 0.6);
    Object.assign(pose.hips, { x: 0, high: LEG.high + rises, z: 0.02 - 0.05 * runs, pitch: 0.02 + 0.55 * pitch - 0.3 * runs - 0.1 * trots * max(0, beat), yaw: 0, roll: 0.6 * roll });
    Object.assign(pose.chest, { pitch: -0.05 + 0.35 * pitch - 0.34 * runs - 0.07 * trots + 0.05 * runs * beat + 0.014 * breath, yaw: 0.03 * sin(time * 0.5), roll: 0.35 * roll });
    const seeks = w.looks ? clamp(turned(w.looks.yaw - w.yaw), -1.2, 1.2) : 0.3 * clamp(sin(time * 0.3 + p.own * 9) * 2, -1, 1);
    Object.assign(pose.head, { pitch: 0.05 - 0.8 * (pose.hips.pitch + pose.chest.pitch - pitch), yaw: 0.8 * seeks, roll: 0 });
    // The boots hang a little behind the knee, and are pressed to its sides at a run.
    pose.feet.forEach((f, k) => { const s = k ? -1 : 1; Object.assign(f, { x: s * (0.49 - 0.02 * runs), y: 0.36 - 0.06 * trots * max(0, beat), z: 0.06 + 0.14 * runs, pitch: 0.12 - 0.25 * runs, yaw: -s * (0.5 - 0.1 * runs) }); });
    pose.arms.forEach((a, k) => { Object.assign(a, { swing: 0.62 + 0.35 * runs, out: 0.1, turn: k ? -0.25 : 0.25, bend: 0.85 - 0.3 * runs }); });
    p.gait.drop();
    return pose;
  };
  /** Sat down by a fire: on a log with the feet before it, or on the ground with the knees drawn up. Now and then they hold their hands out to it. */
  /** Up the ladder a hand and the other side's foot go at a time, each to the next rung but one, and stay there as the body rises. */
  const climbing = (p: Puppet, w: Walker, now: Pose, dt: number): Pose => {
    const aside = LADDER.x - w.x, by = !p.rest && abs(aside) < 0.7 && abs(w.z - LADDER.z + 0.1) < 0.36 && w.y < JETTY.top - 0.1, climbs = by && w.air && p.dropping > 0.2;
    p.rungs += ((climbs ? 1 : 0) - p.rungs) * (1 - Math.exp(-(climbs ? 14 : 9) * dt));
    p.clings += ((by && (w.air || w.swims) ? min(0, LADDER.z - 0.4 - w.z) : 0) - p.clings) * (1 - Math.exp(-10 * dt));
    if (Math.abs(p.clings) > 0.001) p.root.position.z += p.clings;
    if (p.rungs < 0.01) return now;
    const pose = p.idle, r = p.rungs, up = (w.y - LADDER.low) / LADDER.rung, sways = sin(PI * up);
    onto(pose, now);
    p.root.position.x += aside * r;
    p.root.quaternion.slerp(turn.setFromAxisAngle(UP, PI), r);
    const h = pose.hips, c = pose.chest, to2 = (a: number, b: number) => mix(a, b, r);
    h.x = to2(h.x, 0.03 * sways); h.high = to2(h.high, 0.84); h.z = to2(h.z, 0); h.pitch = to2(h.pitch, -0.1); h.yaw = to2(h.yaw, -0.08 * sways); h.roll = to2(h.roll, 0.07 * sways);
    c.pitch = to2(c.pitch, -0.06); c.yaw = to2(c.yaw, 0.17 * sways); c.roll = to2(c.roll, -0.05 * sways);
    pose.head.pitch = to2(pose.head.pitch, 0.32); pose.head.yaw = to2(pose.head.yaw, 0); pose.head.roll = to2(pose.head.roll, 0);
    pose.feet.forEach((f, k) => {
      const q = (up - k) / 2, i = Math.floor(q), moves = smooth(0.55, 1, q - i);
      f.x = to2(f.x, k ? -0.11 : 0.11); f.y = to2(f.y, LADDER.low + LADDER.rung * clamp(2 * i + k + 1 + 2 * moves, 0, 6) + 0.03 + LEG.ankle - w.y); f.z = to2(f.z, -0.28 + 0.12 * sin(PI * moves)); f.pitch = to2(f.pitch, 0.1 - 0.4 * sin(PI * moves)); f.yaw = to2(f.yaw, 0);
    });
    return pose;
  };
  const resting = (p: Puppet, w: Walker, r: Rest, time: number, own: number): Pose => {
    const pose = p.idle, low = r.high < 0.2, breath = sin(time * 1.6 + own * 9), warm = r.own ? 0 : max(0, min(1, (sin(time * 0.23 + own * 17) - 0.35) * 4)), about = clamp(sin(time * 0.29 + own * 7) * 2.2 + sin(time * 0.13 + own * 3), -1, 1);
    p.root.position.set(r.x, r.y, r.z); p.root.quaternion.setFromAxisAngle(UP, r.yaw);
    pose.y = r.y;
    // Nobody sits like a stone: for a while a leg is stretched out, or they lean on one thigh with the forearm.
    p.warm = warm;
    const turn2 = time / 11 + own * 31, now = Math.floor(turn2), q = (turn2 - now) * 11, kind = hash(now, Math.round(own * 997), 143), eases = smooth(0.4, 1.6, q) * (1 - smooth(8.2, 9.6, q)), right = hash(now, Math.round(own * 997), 144) < 0.5 ? 0 : 1, stretch = kind < 0.45 ? eases : 0, rests = kind > 0.6 ? eases * (1 - warm) * p.leans : 0;
    Object.assign(pose.hips, { x: 0, high: r.high + 0.1, z: low ? 0.12 : 0.02, pitch: low ? 0.2 : 0.05, yaw: 0, roll: 0.03 * (right ? -1 : 1) * stretch });
    Object.assign(pose.chest, { pitch: (low ? -0.42 : -0.22) - 0.1 * warm + 0.016 * breath, yaw: 0.05 * about + (right ? 0.1 : -0.1) * rests, roll: 0.02 * about + (right ? 0.07 : -0.07) * rests });
    pose.chest.pitch -= 0.14 * rests - 0.05 * stretch;
    const seeks = w.looks ? clamp(((w.looks.yaw - r.yaw + 3 * PI) % (2 * PI)) - PI, -1.1, 1.1) : 0.4 * about;
    Object.assign(pose.head, { pitch: (low ? 0.12 : 0.02) + (w.looks ? 0.4 * clamp(w.looks.pitch, -0.6, 0.6) : -0.1 * (1 - Math.abs(about))), yaw: seeks * 0.8, roll: 0 });
    pose.feet.forEach((f, k) => {
      const s = k ? -1 : 1, x = s * (low ? 0.15 : 0.13), out = k === right ? stretch : 0, z = (low ? -0.42 : -0.4) - (k ? 0.07 : 0) - (low ? 0.24 : 0.2) * out, c = cos(r.yaw), n = sin(r.yaw);
      // Where one sat down anywhere the ground may go up or down before one, or end.
      Object.assign(f, { x, y: LEG.ankle + (r.own ? clamp(floorAt(land, r.x + x * c + z * n, r.z + z * c - x * n) - r.y, -0.45, 0.2) : 0) + 0.05 * sin(PI * out), z, pitch: 0.3 * out, yaw: -s * (0.15 + 0.15 * out) });
    });
    pose.arms.forEach((a, k) => { Object.assign(a, { swing: mix(low ? 0.72 : 0.42, low ? 1.05 : 0.95, warm), out: 0.12, turn: mix(0.45, 0.15, warm), bend: mix(low ? 0.7 : 1, 0.5, warm) + 0.03 * (k ? breath : -breath) }); if (k === right && rests > 0) { a.swing += 0.12 * rests; a.turn += 0.35 * rests; a.bend += 0.3 * rests; } });
    // Held out to the fire for a while they are rubbed against each other, and held out again.
    const rubs = warm * smooth(0.1, 0.5, sin(time * 0.83 + own * 23)), by = 0.075 * sin(time * 15) * smooth(-0.3, 0.3, sin(time * 2.1 + own * 7));
    if (rubs > 0) pose.arms.forEach((a, k) => { a.swing = mix(a.swing, 0.72 + (k ? by : -by), rubs); a.out = mix(a.out, 0.02, rubs); a.turn = mix(a.turn, 0.66, rubs); a.bend = mix(a.bend, 1.02 + (k ? by : -by), rubs); });
    return pose;
  };
  const euler = new THREE.Euler(), heading = (q: THREE.Quaternion) => euler.setFromQuaternion(q, 'YXZ').y, spot = V(), left = V();
  /**
   * Onto a hart's back: a step or three to its flank, and there up over it with the chest, a push off the ground, and the
   * far leg round behind them over its back.
   */
  const beside = V(), feet = [V(), V()] as const;
  const mounting = (p: Puppet, pose: Pose, time: number): Pose => {
    const was = p.was!, { side, walks } = was.up!, on = was.on!, t = time - was.since, a = walks > 0 ? clamp(t / walks, 0, 1) : 1, b = clamp((t - walks) / (was.long - walks), 0, 1), out = p.shown;
    p.root.updateMatrixWorld(true);
    pose.feet.forEach((f, k) => p.root.localToWorld(feet[k as 0 | 1].set(f.x, f.y, f.z)));
    const from = heading(was.turn), till = heading(p.root.quaternion), ahead = from + turned(till - from) * smooth(0.2, 1, a), c = cos(till), n = sin(till);
    on.localToWorld(beside.set(side * 0.66, 0, 0.04)); beside.y = floorAt(land, beside.x, beside.z);
    left.copy(was.root).applyMatrix4(on.matrixWorld);
    // The body first goes up beside it, and only then over it.
    const e = mix(a, smooth(0, 1, a), 0.5), up = smooth(0, 0.72, b), over = smooth(0.28, 0.9, b), dips = sin(PI * smooth(0, 0.32, b)), leans = sin(PI * smooth(0.05, 0.95, b)), { x, y, z } = p.root.position;
    p.root.position.set(mix(mix(left.x, beside.x, e), x, over), mix(mix(left.y, beside.y, e), y + 0.1 * leans, up), mix(mix(left.z, beside.z, e), z, over));
    turn.copy(p.root.quaternion); p.root.quaternion.setFromAxisAngle(UP, ahead).slerp(turn, smooth(0, 1, b));
    p.root.updateMatrixWorld(true);
    const now = heading(p.root.quaternion), sits = smooth(0.1, 0.9, b), strides = (1 - b) * sin(PI * a) * min(1, 3 * walks);
    // Whoever sat or went ducked gets up on the way there.
    const stands = smooth(0, 0.85, a) * min(1, 3 * walks);
    for (const k of HIPS) out.hips[k] = mix(mix(was.pose.hips[k], k === 'high' ? LEG.high : 0, stands), pose.hips[k], sits);
    for (const part of ['chest', 'head'] as const) for (const k of CHEST) out[part][k] = mix(was.pose[part][k] * (1 - stands), pose[part][k], sits);
    for (const i of [0, 1] as const) for (const k of ARM) out.arms[i][k] = mix(was.pose.arms[i][k], pose.arms[i][k], smooth(0, 0.5, b));
    out.hips.high -= 0.13 * dips + 0.03 * strides; out.chest.pitch -= 0.42 * leans + 0.16 * strides; out.head.pitch += 0.26 * leans + 0.1 * strides;
    for (const i of [0, 1] as const) {
      // One foot takes two of the steps and the other the one in the middle.
      const q = i ? 0.55 * smooth(0, 0.38, a) + 0.45 * smooth(0.62, 1, a) : smooth(0.24, 0.76, a), lifts = i ? sin(PI * smooth(0, 0.38, a)) + sin(PI * smooth(0.62, 1, a)) : sin(PI * smooth(0.24, 0.76, a)), s = i ? -1 : 1, f = out.feet[i], a2 = was.pose.feet[i], b2 = pose.feet[i];
      left.copy(was.feet[i]).applyMatrix4(on.matrixWorld);
      spot.set(beside.x + s * 0.1 * c, 0, beside.z - s * 0.1 * n); spot.y = floorAt(land, spot.x, spot.z) + LEG.ankle;
      left.lerp(spot, q).y += 0.13 * lifts * min(1, 3 * walks);
      // The near one pushes off and comes up to its flank; the far one goes round behind, over the back.
      const near = s === side, r = near ? smooth(0.3, 0.8, b) : smooth(0.12, 0.92, b);
      if (near) left.lerp(feet[i], r); else { on.localToWorld(spot.set(side * 0.1, 1.15, 1.15)); left.multiplyScalar((1 - r) ** 2).addScaledVector(spot, 2 * r * (1 - r)).addScaledVector(feet[i], r * r); }
      p.root.worldToLocal(left); f.x = left.x; f.y = left.y; f.z = left.z;
      f.pitch = mix(a2.pitch, b2.pitch, r) - 0.35 * lifts * min(1, 3 * walks); const y0 = ahead + 0.1 * -s, y1 = b2.yaw + till; f.yaw = turned(y0 + turned(y1 - y0) * r - now);
    }
    return out;
  };
  /** On the way from how they were to `pose` and where the root is by now, one foot after the other. */
  const between = (p: Puppet, pose: Pose, time: number): Pose => {
    const was = p.was!, u = clamp((time - was.since) / was.long, 0, 1), e = smooth(0, 1, u), out = p.shown;
    if (u >= 1) { p.was = null; return pose; }
    if (was.up) return mounting(p, pose, time);
    p.root.updateMatrixWorld(true);
    const at = pose.feet.map((f) => p.root.localToWorld(V().set(f.x, f.y, f.z))), from = heading(was.turn), till = heading(p.root.quaternion);
    left.copy(was.root); if (was.on) left.applyMatrix4(was.on.matrixWorld);
    p.root.position.lerpVectors(left, p.root.position, e).y += was.hop * 4 * u * (1 - u);
    turn.copy(p.root.quaternion); p.root.quaternion.copy(was.turn).slerp(turn, e);
    p.root.updateMatrixWorld(true);
    const now = heading(p.root.quaternion);
    // Up from a seat the boots come in under them first, the trunk folds over them, and only then the hips rise, the
    // palms on the thighs; the back is straight last. Sitting down goes the same way back.
    const climbs = was.aboard ? 0 : was.climbs ??= pose.hips.high - was.pose.hips.high, rises = smooth(0.12, 0.3, climbs), sinks = smooth(-0.12, -0.3, climbs), folds = (rises * 0.5 + sinks * 0.3) * smooth(0, 0.34, u) * (1 - smooth(0.45, 1, u)), off = smooth(0.4, 0.6, climbs), up = rises > 0 ? mix(e, smooth(mix(0.26, 0.1, off), 0.95, u), rises) : e;
    for (const k of HIPS) out.hips[k] = mix(was.pose.hips[k], pose.hips[k], up);
    for (const part of ['chest', 'head'] as const) for (const k of CHEST) out[part][k] = mix(was.pose[part][k], pose[part][k], e);
    out.chest.pitch -= folds; out.head.pitch += 0.55 * folds; out.hips.z -= 0.16 * folds;
    // Off the ground they come up over the one foot, and the other follows.
    out.hips.x += 0.07 * off * sin(PI * smooth(0.05, 0.9, u));
    for (const i of [0, 1] as const) {
      for (const k of ARM) out.arms[i][k] = mix(was.pose.arms[i][k], pose.arms[i][k], e);
      for (const [k, till2] of [['swing', 0.72], ['bend', 0.62], ['turn', 0.3]] as const) out.arms[i][k] += (till2 - out.arms[i][k]) * min(1, 2 * folds);
      const q = smooth(0, 1, clamp(mix(u * 1.6 - i * 0.6, u * mix(2.6, i ? 1.9 : 2.8, off) - i * 0.5, rises), 0, 1)), f = out.feet[i], a2 = was.pose.feet[i], b2 = pose.feet[i];
      for (const k of FOOT) f[k] = mix(a2[k], b2[k], q);
      left.copy(was.feet[i]); if (was.on) left.applyMatrix4(was.on.matrixWorld);
      spot.lerpVectors(left, at[i]!, q).y += 0.09 * 4 * q * (1 - q) + was.hop * 4 * u * (1 - u);
      p.root.worldToLocal(spot); f.x = spot.x; f.y = spot.y; f.z = spot.z;
      const y0 = a2.yaw + from, y1 = b2.yaw + till; f.yaw = y0 + turned(y1 - y0) * q - now; f.yaw = turned(f.yaw);
    }
    return out;
  };
  const turned = (by: number) => by - Math.round(by / (2 * PI)) * 2 * PI, sitting = (x: number, z: number) => { for (const q of puppets.values()) if (q.rest && q !== asks && hypot(q.rest.x - x, q.rest.z - z) < 0.6) return true; return false; };
  let asks: Puppet | null = null;
  const turn = new THREE.Quaternion(), shoulder = new THREE.Matrix4(), inv = new THREE.Quaternion(), keel = V(), hand = V(), hang = V(), wind = { x: 0, y: 0, z: 0 }, more = { lift: 0, yaw: 0, lamp: 0, beat: 0 }, looking = { yaw: 0, pitch: 0 };

  const move = (p: Puppet, w: Walker, time: number, unseen: boolean) => {
    const dt = p.at < 0 ? 0 : clamp(time - p.at, 0, 0.1), riding = w.rides === true, sat = riding || w.seat !== undefined, place = riding ? 9 : w.seat ?? -1, on2 = riding ? backOf(w.key) ?? nowhere(w) : ship;
    let pose: Pose;
    const hews = sat || w.swims ? undefined : w.swing;
    if (hews) p.hewed = time;
    // Who stands still by a fire for a while sits down there; the first step gets them up.
    const busy = w.does && !w.rests && !p.rest;
    p.still = sat || hews || w.speed > 0.12 || w.air || w.swims || p.at < 0 ? 0 : busy ? 0.01 : p.still + dt;
    const before = p.rest, asked = w.rests === true && p.still > 0;
    // Or they were moved off without a step: back at the camp, say, after they closed the game and came back.
    if (p.still === 0 || (p.rest && hypot(w.x - p.sank.x, w.z - p.sank.z) > 1)) { p.rest = null; p.still = 0; }
    else if (!p.rest && (asked || p.still > 2.6) && w.does !== 'dance') {
      asks = p; p.rest = rest(w.x, w.y, w.z, sitting, asked); if (!p.rest) p.still = min(p.still, 1); p.sank.x = w.x; p.sank.z = w.z;
      if (asked && !p.rest) {
        // On a slope one sits down facing down it.
        const gx = (floorAt(land, w.x + 0.5, w.z) - floorAt(land, w.x - 0.5, w.z)), gz = (floorAt(land, w.x, w.z + 0.5) - floorAt(land, w.x, w.z - 0.5)), steep = hypot(gx, gz);
        p.rest = { x: w.x, y: w.y, z: w.z, yaw: steep > 0.35 && steep < 1.6 ? atan2(gx, gz) : w.yaw, high: 0.03, own: true };
      }
    } else if (p.rest && (w.does === 'dance' || (p.rest.own && !w.rests))) { p.rest = null; p.still = min(p.still, 0.01); }
    if (p.at >= 0 && (p.seat !== place || before !== p.rest)) {
      p.root.updateMatrixWorld(true);
      const to2 = riding ? spot.copy(on2.position) : sat ? spot.set(...seats[w.seat!]!).applyMatrix4(ship.matrixWorld) : spot.set(w.x, w.y, w.z), far = to2.distanceTo(p.root.position), boards = p.seat !== place;
      const told = (v: THREE.Vector3) => sat ? on2.worldToLocal(v) : v;
      p.was = far > 7 ? null : {
        root: told(p.root.position.clone()), turn: p.root.quaternion.clone(), pose: copied(p.shown), since: time - dt, long: boards ? 0.45 + 0.06 * far : p.rest ? 1.1 : before ? 0.86 : 0.45, hop: boards ? min(0.5, 0.15 + 0.08 * far) : 0, aboard: sat, on: sat ? on2 : null,
        feet: [told(p.root.localToWorld(V().set(p.shown.feet[0].x, p.shown.feet[0].y, p.shown.feet[0].z))), told(p.root.localToWorld(V().set(p.shown.feet[1].x, p.shown.feet[1].y, p.shown.feet[1].z)))],
      };
      if (p.was && riding && boards) {
        const at = p.was.root, side = at.x < 0 ? -1 : 1, walks = max(0.42 * smooth(0.06, 0.25, LEG.high - p.shown.hips.high), clamp((hypot(at.x - side * 0.66, at.z) - 0.15) / 5, 0, 0.5));
        Object.assign(p.was, { up: { side, walks }, long: walks + 0.62, hop: 0 });
      }
      if (boards && !p.was) for (const d of p.drapes) d.cloth.drop();
    }
    p.seat = place;
    if (sat) { pose = riding ? astride(p, w, on2, time, dt) : seated(p, w, w.seat!, time); p.rungs = p.clings = 0; }
    else {
      if (w.looks) { looking.yaw = w.looks.yaw - w.yaw; looking.pitch = w.looks.pitch; }
      // Where pictures are few, by the steps they took between two of them, or a foot would come down far behind.
      const gap = p.at < 0 ? 0 : clamp(time - p.at, 0, 0.5), times = max(1, Math.ceil(gap / 0.1 - 1e-6));
      // Farther than anybody runs, a friend was put there: nothing of them trails behind.
      const off = hypot(w.x - p.stood.x, w.z - p.stood.z), leap = off > 0.3 + 9 * gap ? 1 - min(1, w.speed * gap / off) : 0;
      if (leap > 0) {
        const dx = (w.x - p.stood.x) * leap, dy = (w.y - p.stood.y) * leap, dz = (w.z - p.stood.z) * leap;
        p.gait.shift(dx, dy, dz); p.stood.x += dx; p.stood.y += dy; p.stood.z += dz;
        // Who gets off the boat is brought over by `between`, and their cloak with them.
        if (!p.was) { for (const d of p.drapes) d.cloth.shift(dx, dy, dz); for (const b of [p.bob, p.bobbed, p.hooked, p.mane, p.combed]) b.add(hang.set(dx, dy, dz)); }
      }
      const { x, y, z, yaw } = p.stood, slips = w.air || w.swims ? 0 : slipAt(land, w.x, w.z), surface = sat || w.air || w.swims || w.y > 0.6 || groundAt(land, w.x, w.z) > 0.3 ? -99 : afloat(w.x, w.z, time), shallow = max(0, surface - w.y);
      pose = p.gait.pose;
      for (let i = 1; i <= times; i++) {
        const q = i / times, then = q === 1 ? w : { ...w, x: x + (w.x - x) * q, y: y + (w.y - y) * q, z: z + (w.z - z) * q, yaw: yaw + atan2(sin(w.yaw - yaw), cos(w.yaw - yaw)) * q };
        pose = p.gait.go({ ...then, slips, braces: hews !== undefined, sneaks: w.sneaks === true && !sat, wet: shallow }, gap / times, time - gap * (1 - q), w.looks ? looking : null);
        for (const f of p.gait.falls) steps.push({ key: w.key, sneaks: !!w.sneaks, runs: w.speed > 4 && shallow < 0.06 && !w.swims, wet: shallow, ...f, yaw: then.yaw });
      }
      // The leg that goes forward through the sea throws it up before its shin, and the boot drips once it is out.
      const ploughs = shallow > 0.05 ? p.gait.feet.find((f) => f.up) : undefined;
      if (ploughs && w.speed > 0.7) for (p.spray += 34 * dt * min(1, w.speed / 3); p.spray > 1; p.spray--) {
        const a = 2 * PI * Math.random(), ahead = 0.12 * Math.random(), x = ploughs.x - sin(w.yaw) * ahead + 0.07 * sin(a), z = ploughs.z - cos(w.yaw) * ahead + 0.07 * cos(a);
        if (ploughs.y - 0.08 < surface) sprays(x, surface + 0.01, z, 0.05 + 0.05 * w.speed, time); else if (p.spray % 2 < 1) drips(x, ploughs.y - 0.05, z, time);
      }
      p.rides += ((w.swims ? 1 : 0) - p.rides) * (1 - Math.exp(-7 * dt));
      p.root.position.set(w.x, pose.y + (p.rides > 0.01 ? p.rides * afloat(w.x, w.z, time) : 0), w.z);
      p.root.quaternion.setFromAxisAngle(UP, w.yaw);
      p.leans += ((w.lamp ? 0 : 1) - p.leans) * (1 - Math.exp(-5 * dt));
      if (p.rest) pose = resting(p, w, p.rest, time, p.own);
      pose = climbing(p, w, pose, dt);
    }
    if (dt > 0) p.dropping = (w.y - p.stood.y) / dt;
    p.stood.x = w.x; p.stood.y = w.y; p.stood.z = w.z; p.stood.yaw = w.yaw;
    if (p.was) pose = between(p, pose, time);
    if (pose !== p.shown) onto(p.shown, pose);
    // What they do is laid over that; one thing is over before the next begins.
    const does = w.does && w.seat !== 0 && !w.swims && !w.air ? w.does : null, still = sat || p.rest !== null;
    if (p.much === 0) { p.does = does; p.began = time; p.beat = NaN; p.swung = 0; }
    // Who danced on a bench turns with the next turn, not in the middle of this one.
    else if (still && p.does === 'dance') p.began = time;
    p.much = clamp(p.much + (does !== null && does === p.does ? dt : -dt) / (p.does === 'dance' ? 0.4 : 0.28), 0, 1);
    more.lamp = 0;
    if (p.does && p.much > 0) {
      act(p.does, pose = p.shown, smooth(0, 1, p.much), time - p.began, time, still, more);
      // Whoever stops in the middle of a turn goes the shorter way back.
      if (does === p.does) p.swung = turned(more.yaw);
      p.root.position.y += more.lift; p.root.quaternion.multiply(turn.setFromAxisAngle(UP, does === p.does ? p.swung : p.swung * smooth(0, 1, p.much)));
      if (!still && more.beat !== p.beat) { if (!Number.isNaN(p.beat) && p.much > 0.5) steps.push({ key: w.key, x: w.x, y: w.y, z: w.z, yaw: w.yaw, right: (more.beat & 1) === 1, hard: 0.35 }); p.beat = more.beat; }
    }
    // Who stands about has small habits, now and then.
    p.stands = p.still === 0 || p.rest || does ? 0 : p.stands + dt;
    const now = Math.floor(time / 8 + p.own * 8);
    if (p.habit < 0 && now !== p.had) { p.had = now; if (p.stands > 3 && hash(now, Math.round(p.own * 997), 141) < 0.45) { p.habit = hash(now, Math.round(p.own * 997), 142) < 0.5 ? 0 : 1; p.took = time; p.cut = Infinity; p.by = w.lamp; } }
    // Any step or gesture ends it, and the lamp when it goes on or out.
    if (p.habit >= 0 && (p.stands === 0 || p.by !== w.lamp)) p.cut = min(p.cut, time);
    if (p.habit >= 0 && (time - p.took > HABITS[p.habit]!.long || time - p.cut > 0.3)) p.habit = -1;
    const habit = p.habit < 0 ? null : HABITS[p.habit]!, q = time - p.took, holds = habit ? smooth(0, 0.7, q) * (1 - smooth(habit.long - 0.65, habit.long, q)) * (1 - smooth(0, 0.3, time - p.cut)) : 0;
    if (habit) {
      pose = p.shown;
      if (p.habit === 0) pose.head.pitch -= 0.2 * holds * sin(PI * clamp((q - 0.65) / 0.9, 0, 1));
      else { const round = 0.34 * sin((q - 0.5) * 1.6) * holds; pose.chest.yaw += round; pose.head.yaw += 0.6 * round; pose.chest.pitch -= 0.07 * holds; pose.head.pitch += 0.06 * holds; if (p.by) more.lamp = 0.7 * holds; }
    }
    // An animal that comes into sight draws a glance: the head goes there, the shoulders a little after it.
    const spots = p.eyes ? sights[p.eyes.at] : undefined, toward = (q: Sight) => { const to2 = atan2(w.x - q.x, w.z - q.z) - w.yaw; return atan2(sin(to2), cos(to2)); };
    if (p.eyes && (!spots || time > p.eyes.till || hypot(spots.x - w.x, spots.z - w.z) > 24 || Math.abs(toward(spots)) > 2)) { p.eyes = null; p.noticed = time; }
    if (!p.eyes && time - p.noticed > 9 + 14 * p.own && !sat && !p.rest && !hews && !w.air && !w.swims) for (let i = 0; i < sights.length; i++) { const q = sights[i]!, off2 = hypot(q.x - w.x, q.z - w.z); if (off2 > 3 && off2 < 17 && Math.abs(toward(q)) < 1.9) { p.eyes = { at: i, till: time + 0.9 + 1.1 * p.own }; break; } }
    p.glance += ((p.eyes && spots && !hews && !w.air ? 1 : 0) - p.glance) * (1 - Math.exp(-(p.eyes ? 9 : 4) * dt)); p.follows += (p.glance - p.follows) * (1 - Math.exp(-6 * dt));
    if (p.eyes && spots) p.side = clamp(toward(spots), -1.25, 1.25);
    // A round hat hides how a head turns: it tips to that side too, and the shoulders come along.
    if (p.glance > 0.01 && p.awe < 0.3) { pose = p.shown; const aside = clamp(1.6 * p.side, -1, 1); pose.chest.yaw += 0.3 * p.side * p.follows; pose.chest.roll += 0.05 * aside * p.follows; pose.head.yaw += (0.85 * p.side - pose.chest.yaw - pose.head.yaw) * p.glance; pose.head.pitch -= 0.1 * p.glance; pose.head.roll += 0.16 * aside * p.glance; }
    // What was in the sea is dark and drips, and dries from the top down, by a fire four times as fast.
    const deep = sat ? -1 : w.swims ? 2.2 : groundAt(land, w.x, w.z) < 0.4 ? afloat(w.x, w.z, time) - w.y + 0.06 : -1;
    if (deep > 0.06 && deep > p.drenched - 0.25) p.out = time;
    p.drenched = max(min(deep, 2.2), p.drenched - dt * (lit.uWet.value > 0.3 ? 0 : hypot(w.x - CAMP.x, w.z - CAMP.z) < 5 || hypot(w.x - HALL.x, w.z - HALL.z) < 5 ? 0.15 : 0.038), 0);
    p.drench.value.set(w.y + p.drenched, smooth(0, 0.12, p.drenched));
    if (p.drenched > 0.3 && !w.swims) for (p.drop += 22 * dt * min(p.drenched, 1.2) * Math.exp((p.out - time) / 4); p.drop > 1; p.drop--) {
      const a = 2 * PI * Math.random(), off = 0.16 + 0.2 * Math.random();
      drips(p.root.position.x + off * sin(a), p.root.position.y + max(deep, 0) + (0.9 * min(p.drenched, 1.4) - max(deep, 0)) * Math.random(), p.root.position.z + off * cos(a), time);
    }
    // In the rain they keep their heads down, and they lean against a storm.
    const outside = w.swims || housed(w.x, w.y + 1, w.z) ? 0 : 1, gale = lit.uWind.value;
    p.soaks += (outside * lit.uWet.value - p.soaks) * (1 - Math.exp(-1.6 * dt)); p.braves += (outside * smooth(0.45, 1, gale.z) - p.braves) * (1 - Math.exp(-1.6 * dt));
    // A gust that one sees come through the grass takes them by the shoulders, and they catch themselves: most on the plains, half as much on other open land.
    const crest = outside ? gustAt(lit.uNoise.value as THREE.DataTexture, w.x, w.z, lit.uTime.value, gale.z) * smooth(0.12, 0.8, gale.z) * mix(0.5 * (1 - woodAt(w.x, w.z)), 1, plainAt(w.x, w.z)) : 0, struck = p.gust < 0 ? 0 : clamp(crest - p.gust, 0, 1) * (sat || p.rest ? 0.5 : 1);
    const reeled = p.reels;
    for (let left = dt; left > 1e-4; left -= 1 / 60) { const h = min(left, 1 / 60); p.reeling += ((struck - p.reels) * 64 - 7.5 * p.reeling) * h; p.reels += p.reeling * h; }
    if (reeled < 0.12 && p.reels >= 0.12) steps.push({ key: w.key, x: w.x, z: w.z, gear: 'cape' });
    // (The arms come after it, and go down again last.)
    const hit = p.reels; p.flails += (max(0, hit) - p.flails) * (1 - Math.exp(-(hit > p.flails ? 11 : 4.5) * dt));
    // One that blew already when they came out into it does not take them by surprise.
    p.gust = !outside ? -1 : p.gust < 0 ? crest : p.gust + (crest - p.gust) * (1 - Math.exp(-2.6 * dt));
    if (p.soaks > 0.01 || p.braves > 0.01 || Math.abs(hit) + p.flails > 0.005) {
      const yaw = atan2(2 * (p.root.quaternion.w * p.root.quaternion.y), 1 - 2 * p.root.quaternion.y ** 2), into = gale.x * sin(yaw) + gale.y * cos(yaw), aside = -gale.x * cos(yaw) + gale.y * sin(yaw), gusts = p.braves * (0.75 + 0.25 * sin(time * 1.9 + 9 * p.own)), much = sat ? 0.5 : 1;
      pose = p.shown;
      pose.chest.pitch -= much * (0.07 * p.soaks + gusts * (0.06 + 0.13 * into)); pose.hips.pitch -= much * 0.05 * gusts * into; pose.chest.roll -= much * 0.1 * gusts * aside;
      pose.head.pitch -= 0.13 * p.soaks + 0.07 * gusts * max(0, into) - 0.5 * much * gusts * 0.13 * into; pose.head.roll += 0.05 * gusts * aside;
      pose.chest.pitch += 0.5 * hit * into; pose.chest.roll += 0.5 * hit * aside; pose.hips.roll += 0.14 * hit * aside; pose.head.pitch -= 0.45 * hit * max(0, into); if (!sat && !p.rest) { pose.hips.x += 0.1 * hit * aside; pose.hips.z += 0.06 * hit * into; pose.hips.high -= 0.06 * max(0, hit); }
      pose.arms.forEach((a, k) => { const e = p.flails * (0.65 - 0.35 * (k ? -1 : 1) * clamp(3 * aside, -1, 1)); a.out += 0.62 * e; a.bend += 0.75 * e; a.swing += 0.3 * e; a.turn -= 0.4 * e; });
    }
    // By the fire the chin sinks slowly, and comes up at once when something wakes them.
    // (Friends' looks come in steps of some degrees.)
    if (w.looks && Math.abs(w.looks.yaw - p.gazed.x) + Math.abs(w.looks.pitch - p.gazed.y) > 0.04) { p.gazed.set(w.looks.yaw, w.looks.pitch); p.stirred = time; }
    const nods = p.rest && p.still > DROWSY && time - p.stirred > DROWSY && !(hit > 0.05) && dozes(time, p.own) ? 1 : 0;
    p.nods += (nods - p.nods) * (1 - Math.exp(-(nods ? 0.9 : 7) * dt));
    if (p.nods > 0.01) { pose = p.shown; const sunk = p.nods * (1 + 0.06 * sin(time * 1.5)); pose.head.pitch -= 0.34 * sunk; pose.head.roll += 0.1 * sunk * (p.own < 0.5 ? 1 : -1); pose.chest.pitch -= 0.06 * sunk; }
    // Whoever stands near a tree that falls looks up at it, follows it down, and ducks as it lands.
    // With more than one they stay with theirs until they are done with it.
    const off = (t: Coming) => hypot(t.x - w.x, t.z - w.z), worth = (t: Coming) => t.left > -1.1 && off(t) < 2.2 * t.tall;
    let falls = coming.find((t) => t.tree === p.sees?.tree);
    if (falls) Object.assign(p.sees!, falls);
    else if (p.sees) p.sees.left -= dt;
    if (p.awe < 0.05 && !(falls && worth(falls))) { falls = undefined; for (const t of coming) if (worth(t) && (!falls || off(t) < off(falls))) falls = t; p.sees = falls ? { ...falls } : null; }
    const sees = p.sees, near = sees ? off(sees) : 1e9, stares = falls && worth(falls) && w.speed < 2.5 && !w.swims && !w.air && !hews ? 1 : 0;
    p.awe += (stares - p.awe) * (1 - Math.exp(-(stares ? 5 : 2.5) * dt));
    if (p.awe > 0.01 && sees) {
      pose = p.shown;
      const yaw = heading(p.root.quaternion), to2 = atan2(w.x - sees.x, w.z - sees.z) - yaw, side = atan2(sin(to2), cos(to2)), up = atan2(sees.y - w.y - 1.5, near), turns = clamp(side, -1.5, 1.5), e = p.awe * (1 - 0.6 * smooth(1.9, 2.6, Math.abs(side)));
      // Their weight goes back from it, the near shoulder comes up, and an arm is half raised before they duck.
      const waits = e * smooth(1, 0.35, sees.left) * smooth(-0.9, -0.2, sees.left) * smooth(1.9, 0.9, near / sees.tall), ducks = e * smooth(0.25, -0.03, sees.left) * smooth(-0.9, -0.2, sees.left) * smooth(1.9, 0.9, near / sees.tall);
      pose.chest.yaw += 0.3 * turns * e; pose.chest.pitch += (0.16 * max(0, up) - 0.5 * pose.chest.pitch) * e - 0.22 * ducks; pose.hips.high -= 0.09 * ducks; pose.hips.pitch -= 0.1 * ducks;
      pose.head.yaw += (0.62 * turns - pose.head.yaw) * e; pose.head.pitch += (clamp(0.62 * up, -0.25, 0.7) - pose.head.pitch) * e - 0.35 * ducks;
      pose.hips.z += 0.07 * e * max(0, up); pose.chest.roll += 0.12 * e * (turns < 0 ? -1 : 1) * smooth(0.2, 0.9, Math.abs(turns) + up);
      // An arm comes up before the face.
      const a = pose.arms[turns < 0 ? 0 : 1]; a.swing += (0.95 - a.swing) * 0.8 * waits; a.bend += (1.2 - a.bend) * 0.8 * waits; a.swing += (1.75 - a.swing) * ducks; a.bend += (1.35 - a.bend) * ducks; a.turn += (0.75 - a.turn) * ducks; a.out += (0.3 - a.out) * ducks;
    }
    // One that starts over them drives them a step back.
    p.backs = clamp(p.backs + (stares && w.speed < 0.3 && !sat && !p.rest && (p.backs > 0 || near < 0.75 * sees!.tall) ? dt / 0.36 : -dt / 0.3), 0, 1);
    if (p.backs > 0) {
      const f = (pose = p.shown).feet[0], e = smooth(0, 1, p.backs), ground = (z: number) => floorAt(land, w.x + cos(w.yaw) * f.x + sin(w.yaw) * z, w.z - sin(w.yaw) * f.x + cos(w.yaw) * z), till = f.z + 0.34 * e;
      f.y += clamp(ground(till) - ground(f.z), -0.25, 0.25) + 0.09 * sin(PI * p.backs); f.z = till; f.yaw -= 0.25 * e;
      pose.hips.z += 0.17 * e; pose.hips.high -= 0.03 * e;
    }
    // The axe comes off the back for a swing, stays in the hand for a while, and goes back.
    const puts = !hews && (time - p.hewed > 5 || sat || w.swims || !!p.rest);
    p.draws = clamp(p.draws + (puts ? -dt / 0.7 : dt / 0.25) * (p.hewed > 0 ? 1 : 0), 0, 1); p.wields = clamp(p.wields + (hews ? dt / 0.1 : -dt / 0.3), 0, 1);
    p.aims += ((hews?.off ? 1 : 0) - p.aims) * (1 - Math.exp(-9 * dt)); if (hews?.off) p.strikes = mix(hews.off.high, p.strikes, Math.exp(-9 * dt));
    const wields = smooth(0, 1, p.wields), hold = p.wields > 0 ? swing(pose = p.shown, hews ? hews.since : 9, hews?.off ?? null, p.blow = hews?.kind ?? p.blow, wields, !p.rest, p.aims, p.strikes) : null;
    // For it the left foot goes a step ahead, and stays there for the next one.
    p.steps = clamp(p.steps + (hews && !p.rest ? (hews.since > 0.08 || p.steps > 0 ? dt / 0.2 : 0) : -dt / 0.28), 0, 1);
    if (p.steps > 0) {
      const f = (pose = p.shown).feet[1], e = smooth(0, 1, p.steps), c = cos(w.yaw), s = sin(w.yaw), ground = (z: number) => floorAt(land, w.x + c * f.x + s * z, w.z - s * f.x + c * z), till = f.z - 0.26 * e;
      f.y += clamp(ground(till) - ground(f.z), -0.25, 0.25) + 0.08 * sin(PI * p.steps); f.z = till; f.yaw += 0.15 * e;
      pose.hips.z -= 0.1 * e; pose.hips.high -= 0.035 * e;
    }
    p.hips.position.set(pose.hips.x, pose.hips.high, pose.hips.z);
    for (const [g, t] of [[p.hips, pose.hips], [p.chest, pose.chest], [p.head, pose.head]] as const) g.quaternion.setFromEuler(how.set(t.pitch, t.yaw, t.roll, 'YXZ'));
    p.lit = clamp(p.lit + (w.lamp && !w.swims ? dt : -dt) / 0.5, 0, 1);
    if (p.lit > 0) {
      // The left hand holds the lamp out, and steadier than the other goes.
      // Sat down they hold it over the knee.
      const l = pose.arms[1], calm = l.swing * 0.22;
      p.lap += ((p.rest ? 1 : 0) - p.lap) * (1 - Math.exp(-4 * dt));
      // Higher where the ground before them rises.
      const rises = p.rest?.own ? clamp(floorAt(land, p.rest.x - 0.45 * sin(p.rest.yaw) - 0.25 * cos(p.rest.yaw), p.rest.z - 0.45 * cos(p.rest.yaw) + 0.25 * sin(p.rest.yaw)) - p.rest.y, 0, 0.25) : 0;
      const up = smooth(0, 1, p.lit);
      arm(p, { swing: mix(l.swing, mix(0.5 + calm, 0.95 + 2.2 * rises, p.lap) + 1.5 * more.lamp, up), out: mix(l.out, mix(0.16 + 0.3 * l.out, 0.3, p.lap), up), turn: mix(l.turn, 0.12, up), bend: mix(l.bend, mix(0.8 + 0.1 * (l.bend - 0.9), 0.75, p.lap), up) }, 1);
    } else arm(p, pose.arms[1], 1);
    const who = (w.look ?? ownOf(w.key)) % folk.heads.length, brimless = PEOPLE[who]!.wears !== 'hat';
    arm(p, pose.arms[0], 0);
    leg(p, pose, 0); leg(p, pose, 1);
    p.root.updateMatrixWorld(true);
    if (habit && holds > 0 && !(p.by && p.habit === 1)) {
      // The hand comes up before them, not round the side.
      on(p.arms[0], p.bends.arms[0], HAND[0], HAND[1], HAND[2], spot).lerp(p.head.localToWorld(hand.fromArray(p.habit === 0 && brimless ? BRIMLESS : habit.at)), holds);
      const before = 0.2 * sin(PI * holds);
      spot.x -= before * sin(w.yaw); spot.z -= before * cos(w.yaw);
      reach(p, spot, smooth(0, 0.3, holds));
    }
    // Who sits has a hand on the knee, and lets go of it to warm it or to lean.
    for (const k of [0, 1] as const) {
      const rests = !p.rest ? 0 : (p.was ? smooth(0.62, 1, (time - p.was.since) / p.was.long) : 1) * (1 - smooth(0.05, 0.35, p.warm)) * (k ? 1 - smooth(0, 0.5, p.lit) : 1) * (holds > 0 && k === 0 ? 0 : 1), on2 = p.knees[k] += (rests - p.knees[k]) * (1 - Math.exp(-14 * dt));
      if (on2 > 0.01) reach(p, on(p.legs[k], p.bends.legs[k], 0, -LEG.thigh * 0.9, -0.115, spot), on2, [0.7, -0.5, 0.35], k);
    }
    if (p.rungs > 0.01) for (const k of [0, 1] as const) {
      const q = ((w.y - LADDER.low) / LADDER.rung - 1 + k) / 2, i = Math.floor(q), moves = smooth(0.55, 1, q - i), high = min(1.62, LADDER.low + LADDER.rung * (2 * i + 7 - k + 2 * moves));
      reach(p, spot.set(LADDER.x + (k ? 0.27 : -0.27), high, LADDER.z + 0.12 * smooth(1.2, 1.72, high) - 0.07 * sin(PI * moves)), smooth(0, 1, p.rungs), [0.6, -0.75, 0.25], k);
    }
    p.clutch += ((w.air && !sat && p.dropping < -7 ? 1 : 0) - p.clutch) * (1 - Math.exp(-(w.air ? 9 : 5) * dt));
    if (p.clutch > 0.01 && !hold) reach(p, p.head.localToWorld(spot.set(brimless ? 0.15 : 0.2, 0.235, -0.03)), smooth(0, 1, p.clutch));
    if (hold) {
      // For the first blow the hand goes to the axe on the back, and only from there with it to where the blow begins.
      const has = smooth(0.5, 1, p.draws);
      for (let n = 0; n < 3; n++) bent[n] = mix(DRAWS[n]!, hold.elbow[n]!, has);
      p.chest.localToWorld(spot.copy(HUNG)).lerp(p.root.localToWorld(hand.set(...hold.hand)), has);
      // Out round the shoulder, not through it.
      spot.addScaledVector(hand.set(1, 0, 0).transformDirection(p.root.matrixWorld), 0.16 * sin(PI * has));
      reach(p, spot, wields, bent, 0, p.elbow, 1 - Math.exp(-24 * dt));
    } else {
      p.elbow.set(0, 0, 0);
      if (puts && p.draws > 0) reach(p, p.chest.localToWorld(spot.copy(HUNG)), sin(PI * p.draws), DRAWS);
    }
    carries(p, hold, wields);
    if (p.axe.visible && hews && hews.since > beatOf(hews.kind).back - 0.05 && hews.since < beatOf(hews.kind).hits + 0.14) trails.mark(w.key, time, p.axe.localToWorld(spot.set(0, -0.09, -HAFT - 0.03)), p.axe.localToWorld(knee.set(0, 0.02, -0.18)));
    // The helm's right hand holds the tiller, where on it the arm reaches best.
    if (w.seat === 0) {
      let best = 0, off = 9;
      p.arms[0].getWorldPosition(spot);
      for (let i = 0; i < 9; i++) { const d = Math.abs(tiller(i * 0.12, hand).distanceTo(spot) - 0.5); if (d < off) { off = d; best = i * 0.12; } }
      p.grip += (best - p.grip) * (1 - Math.exp(-5 * dt));
      reach(p, tiller(p.grip, hand).add(UP2), p.was ? smooth(0.4, 1, (time - p.was.since) / p.was.long) : 1);
    }

    // Who rides has their hands in its collar, one of them only while the other holds a lamp or pods, or waves.
    if (riding) for (const k of [0, 1] as const) {
      const free = k ? w.does === 'cheer' : w.pods || w.does;
      p.reins[k] += ((free ? 0 : 1) - p.reins[k]) * (1 - Math.exp(-9 * dt));
      const holds2 = p.reins[k] * (k ? 1 - smooth(0, 0.3, p.lit) : 1) * (p.was ? smooth(0.55, 1, (time - p.was.since) / p.was.long) : 1);
      if (holds2 > 0) reach(p, on2.localToWorld(spot.set(k ? -0.09 : 0.09, 0.13, mix(-0.4, -0.54, p.posts))), holds2, [0.75, -0.6, 0.2], k);
    }

    // Pods are held out to whoever comes to sniff at them, and hang from the hand of who goes.
    const has2 = (w.pods ?? 0) > 0 && !hews && !w.swims;
    p.offers += ((has2 && (w.sneaks || p.rest !== null) && !riding && w.speed < 0.4 ? 1 : 0) - p.offers) * (1 - Math.exp(-4 * dt));
    if (p.offers > 0.01) { const low = w.sneaks ? 0.86 : 0.78; reach(p, p.root.localToWorld(spot.set(0.17, low + 0.015 * sin(1.7 * time + 9 * p.own), -0.56)), smooth(0, 1, p.offers), [0.5, -0.8, 0.3]); }
    p.pods.visible = has2;
    if (has2) {
      on(p.arms[0], p.bends.arms[0], HAND[0], HAND[1] - 0.03, HAND[2], hand);
      // They come after the hand, and swing on a little.
      const gone2 = hand.distanceTo(p.pods.position) > 1.5, k = 1 - Math.exp(-7 * dt), dx = gone2 || dt <= 0 ? 0 : clamp((hand.x - p.pods.position.x) / dt, -7, 7), dz = gone2 || dt <= 0 ? 0 : clamp((hand.z - p.pods.position.z) / dt, -7, 7);
      p.swings.x += (-0.11 * dx + 0.05 * sin(2.3 * time + 5 * p.own) - p.swings.x) * k; p.swings.y += (-0.11 * dz - p.swings.y) * k;
      p.pods.position.copy(hand); p.pods.rotation.set(-p.swings.y, 0, p.swings.x, 'XZY');
      p.pods.children.forEach((o, n) => { o.visible = n < w.pods!; });
    }

    // The lamp hangs by its own weight, from the hand while it burns, or else from the belt.
    on(p.arms[1], p.bends.arms[1], HAND[0], HAND[1], HAND[2], hand);
    // (On their way up from a seat they bend down for it first.)
    const moves = p.was ? (time - p.was.since) / p.was.long : 1;
    const put = p.puts;
    p.puts += ((p.rest || w.seat ? smooth(0.4, 1, moves) : p.was && !p.was.aboard && p.puts > 0.05 ? 1 - smooth(0.3, 0.75, moves) : 0) - p.puts) * (1 - Math.exp(-(p.rest || w.seat ? 9 : 14) * dt));
    if (p.lit < 1) {
      p.hips.localToWorld(spot.set(...HOOK));
      // Who sits down has set it on the ground beside them, or before a log they sit on, and keeps it in the hand aboard.
      if (p.puts <= 0.01 || sat) p.fetches = 0;
      if (p.puts > 0.01 && sat) spot.lerp(hand, smooth(0, 1, p.puts));
      else if (p.puts > 0.01) { if (p.rest) p.logs = p.rest.high > 0.2; p.root.localToWorld(p.logs ? hang.set(-0.38, 0, -0.44) : hang.set(-0.4, 0, 0.02)); hang.y += clamp(floorAt(land, hang.x, hang.z) - hang.y, -0.5, 0.3) + 0.335; spot.lerp(hang, smooth(0, 1, p.puts));
        if (p.logs && p.lit < 0.3 && (put >= 0.9) !== (p.puts >= 0.9)) steps.push({ key: w.key, x: w.x, z: w.z, gear: 'lamp' });
        // The left hand carries it there and back.
        const fetches = (p.was ? (p.rest ? smooth(0.05, 0.3, p.puts) * smooth(0.95, 0.75, p.puts) : smooth(0.15, 0.4, p.puts)) : 0) * max(0, 1 - p.lit / 0.3);
        p.fetches += (fetches - p.fetches) * (1 - Math.exp(-13 * dt));
        if (p.fetches > 0.01) reach(p, hang.copy(spot).add(UP2), p.fetches, [0.7, -0.3, 0.6], 1);
      }
      hand.lerpVectors(spot, hang.copy(hand), smooth(0.1, 0.75, p.lit));
    }
    p.face.geometry = folk.heads[who]!; p.lids.geometry = folk.lids[who]!; p.wool.setRGB(...PEOPLE[who]!.wool);
    p.lids.visible = p.nods > 0.25 || blinks(time, p.own);
    // A hand closes around what it holds, and at a run.
    // (One that runs through water goes at about that speed: it takes a little more to close than to stay so.)
    const shut = p.rungs > 0.3 || w.speed > (p.hands[0]!.geometry === folk.arm ? 3.6 : 4.3) && !w.swims;
    p.hands[0]!.geometry = shut || p.draws > 0.4 || wields > 0.3 || w.seat === 0 ? folk.arm : folk.loose;
    p.hands[1]!.geometry = shut || p.lit > 0.3 || p.fetches > 0.3 || sat && p.puts > 0.3 ? folk.arm : folk.loose;
    if (dt === 0 || p.bob.distanceToSquared(hand) > 2) { p.bob.copy(hand).y -= 0.25; p.bobbed.copy(p.bob); p.drawn.set(0, 0, 0); }
    else p.drawn.lerp(hang.copy(hand).sub(p.hooked).divideScalar(dt), 1 - Math.exp(-5 * dt));
    p.hooked.copy(hand);
    if (dt > 0) for (let left = dt; left > 1e-4; left -= 1 / 60) {
      const h = min(left, 1 / 60);
      // The air holds it back a little; it goes along with them for the most part.
      spot.copy(p.drawn).multiplyScalar(0.85 * h);
      hang.copy(p.bob).sub(p.bobbed).sub(spot).multiplyScalar(Math.exp(-3.6 * h)).add(spot);
      p.bobbed.copy(p.bob);
      p.bob.add(hang); p.bob.y -= 9.8 * h * h;
      hang.copy(p.bob).sub(hand).normalize();
      // It does not swing over the hand.
      const most = p.lit < 0.5 ? -0.8 : -0.45;
      if (hang.y > most) { const by = Math.sqrt((1 - most * most) / max(1e-6, hang.x * hang.x + hang.z * hang.z)); hang.set(hang.x * by, most, hang.z * by); }
      p.bob.copy(hand).addScaledVector(hang, 0.25);
      if (p.lit < 0.5 && p.puts < 0.5) {
        // At the belt it lies against the hip, not in it.
        p.hips.worldToLocal(p.bob); p.bob.x = min(p.bob.x, -0.25); p.hips.localToWorld(p.bob);
      }
    }
    p.lamp.position.copy(hand);
    p.lamp.quaternion.setFromUnitVectors(UP, hang.copy(hand).sub(p.bob).normalize()).multiply(turn.setFromAxisAngle(UP, w.yaw));
    p.lamp.updateMatrixWorld(true);

    // What lies over the shoulders goes with the arms: each side of it turns about its own shoulder as the upper arm does.
    for (const k of [0, 1] as const) {
      hang.set(0, -1, 0).applyQuaternion(p.arms[k].quaternion);
      // (Of an arm straight up nothing says which way it went there: outward then.)
      const up = acos(clamp(-hang.y, -1, 1)), out = hang.x + (k ? -0.5 : 0.5) * smooth(1.2, 2.6, up), far = hypot(out, hang.z) || 1;
      turn.setFromAxisAngle(spot.set(-hang.z / far, 0, out / far), far < 1e-4 ? 0 : up * smooth(0.1, 0.5, up));
      shoulder.compose(p.arms[k].position, turn, hang.setScalar(1 - 0.1 * smooth(1.7, 2.9, up)));
      const m = p.lifts[k].makeTranslation(-p.arms[k].position.x, -p.arms[k].position.y, -p.arms[k].position.z).premultiply(shoulder);
      m.elements[15] = 0; // a part that does not hang, for the program
    }
    // What the cloth lies on: the trunk, the thighs, the shins, the arms.
    const inside = !sat && housed(w.x, w.y + 1, w.z), blows = inside ? 0 : (0.4 + 6.5 * lit.uWind.value.z) * (0.75 + 0.9 * crest);
    wind.x = lit.uWind.value.x * blows; wind.z = lit.uWind.value.y * blows;
    // Who falls has the air rush up round them: it takes the cloak out from the back and lifts it.
    p.plunges += ((w.air && !sat ? clamp(-p.dropping / 2.5, 0, 1.4) : 0) - p.plunges) * (1 - Math.exp(-20 * dt));
    if (p.plunges > 0.01) { wind.x += 7 * p.plunges * sin(w.yaw); wind.z += 7 * p.plunges * cos(w.yaw); }
    // At a run it streams out behind them: they go through still air, and their own back does not keep it off.
    const streams = (sat && !riding) || (w.air && !riding) || w.swims ? 0 : STREAMS * smooth(3, 7, w.speed);
    wind.x += streams * sin(w.yaw); wind.z += streams * cos(w.yaw);
    wind.y = 9 * p.plunges + 0.35 * streams;
    // Hair and beard: their free ends go with the chest, not with the head that turns over it, and swing after it.
    a.set(0, J.neck[1] - J.waist - 0.1, 0).applyMatrix4(p.chest.matrixWorld);
    if (dt === 0 || p.combed.distanceToSquared(a) > 1) { p.mane.copy(a); p.combed.copy(a); p.maned.set(0, 0, 0); }
    if (dt > 0) {
      b.copy(a).sub(p.combed).divideScalar(dt);
      for (let left = dt; left > 1e-4; left -= 1 / 60) {
        const h = min(left, 1 / 60);
        // Drawn back to where they hang, and out by the wind, at about twice a second.
        spot.copy(p.combed); spot.x += 0.006 * wind.x; spot.z += 0.006 * wind.z; spot.y += 0.004 * wind.y;
        p.maned.addScaledVector(hang.copy(spot).sub(p.mane), 170 * h); p.maned.sub(b).multiplyScalar(Math.exp(-7 * h)).add(b);
        // (What they hang from moves with them, not before them: else they would hang ahead of it at a run.)
        p.mane.addScaledVector(p.maned, h); p.combed.addScaledVector(b, h);
      }
      p.combed.copy(a);
      if (p.mane.distanceTo(a) > 0.08) p.mane.sub(a).setLength(0.08).add(a);
    }
    p.hangs.makeRotationFromQuaternion(turn.copy(p.head.quaternion).invert());
    p.hangs.setPosition(hang.copy(p.mane).sub(a).applyQuaternion(p.head.getWorldQuaternion(inv).invert()));
    // The trunk is broader than it is deep: two side by side, with belt and strap on them.
    for (const k of [0, 9] as const) { const x = k ? -0.045 : 0.045; rod(p.rods[k]!, a.set(x, 0, 0.01).applyMatrix4(p.hips.matrixWorld), b.set(x, 0.22, 0.01).applyMatrix4(p.chest.matrixWorld), 0.185); }
    for (const k of [0, 1] as const) {
      const l = p.legs[k], q = p.bends.legs[k], r = p.arms[k], s = p.bends.arms[k];
      on(l, q, 0, -0.04, 0, a); on(l, q, 0, -LEG.thigh, 0, knee); rod(p.rods[1 + k * 4]!, a, knee, 0.15);
      on(l, q, 0, -LEG.thigh - LEG.shin, 0, b); rod(p.rods[2 + k * 4]!, knee, b, 0.11);
      on(r, s, 0.012, -0.17, 0, a); on(r, s, 0.013, s.x, 0, dressed); rod(p.rods[3 + k * 4]!, a, dressed, 0.09);
      on(r, s, 0.012, -0.66, -0.035, b); rod(p.rods[4 + k * 4]!, dressed, b, 0.095);
    }
    // On the way to another place the ground is where they are, not where they will be.
    const over = riding ? LEG.high - 0.16 : sat && w.seat ? 0.72 : 0.04, floor = w.swims ? -99 : p.was ? p.root.position.y + over * smooth(0.5, 1, (time - p.was.since) / p.was.long) : sat ? p.root.position.y + over : w.y + 0.03;
    const lies = !sat && !w.swims && !w.air && !p.was?.hop ? (x: number, z: number) => {
      const y = floorAt(land, x, z), up = y - w.y;
      if (up < 0.45) return y + 0.03;
      // A wall beside them is no floor, only the hill they sit on is.
      const g = groundAt(land, x, z);
      return max(g, y - g < 0.01 ? y : w.y + max(0, 0.45 - 1.5 * (up - 0.45))) + 0.03;
    } : riding && !p.was ? (x: number, z: number) => {
      // Its back and its croup; beside them there is nothing for a cloak to lie on.
      const at = on2.worldToLocal(spot.set(x, on2.position.y, z));
      return abs(at.x) < 0.34 && at.z > -0.5 && at.z < 0.8 ? on2.position.y - 0.03 - 0.9 * at.x * at.x : -99;
    } : floor;
    rod(p.rods[10]!, a.copy(hand).lerp(p.bob, 0.5), b.copy(hand).lerp(p.bob, 1.1), p.lit < 0.5 ? 0.1 : 0);
    // The cloak falls behind the arms and the lamp at the belt, and the skirt knows nothing of them.
    hang.set(0, 0, 1).transformDirection(p.chest.matrixWorld);
    for (const k of [3, 4, 7, 8, 10]) { p.rods[k]!.ox = hang.x; p.rods[k]!.oz = hang.z; }
    // Over the thighs the cloak lies on the skirt, not in it.
    // Of whom nobody sees now only goes along as it hangs: it is the dearest thing about them.
    if (unseen) for (const d of p.drapes) { d.cloth.drop(); d.mesh.position.copy(p.root.position); }
    else p.drapes.forEach((d, i) => { p.rods[1]!.r = p.rods[5]!.r = i ? 0.15 : 0.19; dress(p, d, i ? p.rods.filter((r) => r.ox === 0 && r.oz === 0) : p.rods, dt, time, wind, lies, riding ? on2.position.y : w.y + 1); });
    p.glow.value = w.lamp ? 1 + 0.08 * sin(time * 9 + w.x) : 0.02;
    p.at = time;
  };

  return {
    /** All of them as they are now. Tells which feet came down since the last picture. */
    draw(walkers: readonly Walker[], time: number, follows: string, eye: THREE.Vector3, comes: readonly Coming[] = [], about: readonly Sight[] = [], /** Which way the eye looks. */ ahead2?: THREE.Vector3): readonly Movement[] {
      coming = comes; sights = about;
      steps.length = 0;
      const here = new Set(walkers.map((w) => w.key));
      for (const [key, p] of puppets) if (!here.has(key)) drop(key, p);
      for (const w of walkers) {
        let p = puppets.get(w.key);
        if (!p) { p = make(w); puppets.set(w.key, p); }
        const x = w.x - eye.x, z = w.z - eye.z;
        move(p, w, time, !!ahead2 && w.key !== follows && x * x + z * z > 64 && x * ahead2.x + z * ahead2.z < 0);
        // With the eye pushed right up to one's own head one looks out of it.
        const seen = w.key !== follows || hypot(w.x - eye.x, w.y + 1.5 - eye.y, w.z - eye.z) > 0.75;
        p.root.visible = p.lamp.visible = p.axe.visible = seen;
        for (const d of p.drapes) d.mesh.visible = seen;
        if (!seen) p.pods.visible = false;
      }
      trails.draw(time);
      return steps;
    },
    /** Where somebody's head is, its middle. */
    headOf(key: string, out: THREE.Vector3): boolean { const p = puppets.get(key); if (p) out.set(0, 0.12, 0).applyMatrix4(p.head.matrixWorld); return !!p; },
    /** Whether somebody sits. */
    rests: (key: string): boolean => !!puppets.get(key)?.rest,
    /** Where somebody's lamp glows. */
    lampOf(key: string, out: THREE.Vector3): boolean { const p = puppets.get(key); if (p) out.copy(p.bob); return !!p; },
    dispose(): void { for (const [key, p] of [...puppets]) drop(key, p); for (const m of [...folk.heads, ...folk.lids, folk.arm, folk.loose]) m.dispose(); scene.remove(trails.mesh); trails.dispose(); podded.seen.dispose(); podded.cast.dispose(); },
  };
}
