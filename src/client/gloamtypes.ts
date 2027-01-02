// What GLOAM's parts say to each other: its models (client/gloammodels.ts) are plain geometry, lit by one material of the
// view's (client/gloamview.ts), and its sound (client/gloamsound.ts) hears the world once a picture.
import type * as THREE from 'three';
import type { Weather } from '../core/gloam';

/**
 * The skins: small square pictures, painted in code (client/gloamskins.ts), whose texels are meant to be seen. A corner of
 * a model says which one it wears by its place in this list. `plain` is white all over.
 */
export const SKINS = [
  'plain',
  // What grows (client/gloamflora.ts).
  'needles', 'spireBark', 'leaves', 'leavesLight', 'broadBark', 'copper', 'paleBark', 'twigs', 'fern', 'shrub', 'reed', 'blade', 'bladeDry', 'bloomBell', 'bloomPale', 'bloomWine', 'pod', 'pineBark', 'pineNeedles', 'deadwood', 'underwood', 'brush',
  'clump', 'clumpLight', 'clumpCopper',
  // What lies and stands (client/gloammodels.ts).
  'rock', 'moss', 'stone', 'log', 'logEnd', 'plank', 'beam', 'thatch', 'hide', 'fur', 'felt', 'cloth', 'leather', 'straw', 'metal', 'face', 'rope', 'ash', 'floor', 'footing', 'carving', 'weave', 'clay', 'herbs', 'wicker', 'net',
  // The ground (client/gloamskins.ts).
  'turf', 'meadow', 'soil', 'sand', 'cliff', 'litter', 'paving', 'snow',
  // The animals (client/gloambeasts.ts).
  'coat', 'shag', 'hartFace', 'hare', 'gull', 'finch', 'mere', 'wool', 'trim',
  // The harbour (client/gloamharbour.ts).
  'wetWood', 'sail', 'sailSign',
  // The shore (client/gloamshore.ts).
  'weed', 'barnacle', 'reeds', 'lily',
  // The old places (client/gloamplaces.ts).
  'ashlar', 'ivy',
] as const;
export type Skin = (typeof SKINS)[number];
/** Texels along a skin's side. */
export const SKIN = 128;
/**
 * Paints a skin into `px`: SKIN by SKIN texels, row by row, v = 0 first, each r, g, b, a from 0 to 1, colours as a screen
 * shows them (sRGB). Where a < 0.5 there is nothing: that cuts leaves and straw out of a card. Skins repeat, so their edges meet.
 */
export type Painter = (px: Float32Array) => void;

/**
 * A model: one indexed or plain BufferGeometry, metres, feet at y = 0, front toward -z. Attributes, all of them needed:
 * `position`, `normal` (3); `color` (3, linear, laid over the skin, white leaves it as painted, nothing of a light in it);
 * `tile` (3): u, v on the skin and the skin's place in `SKINS`; u and v may run past 1, where the skin repeats;
 * `trait` (4): x, how far it sways in the wind, 0 the trunk to 1 a leaf's tip; y, how much light comes through it from
 * behind, 0 to 1; z, how much it glows at night, 0 to 1, in its own colour; w, how much rain makes it shine, 0 to 1, and 2
 * for what is wet in any weather.
 */
export type Model = THREE.BufferGeometry;
/** A tree or a bush: as it is close by, and with a tenth of the triangles for afar. */
export type Tree = { near: Model; far: Model };

/** A wayfarer's body in parts, each a model around its own joint, so the view can move them. */
export type Folk = {
  /** Belt and pouch, from where the legs hang. */
  hips: Model;
  /** Tunic, mantle and what they carry on the back, from the waist. */
  chest: Model;
  /** What lies over the shoulders, in their own colour. */
  mantle: Model;
  /** What hangs from the hips and from the shoulders, each in the metres of the part it hangs on. */
  skirt: Sheet;
  cloak: Sheet;
  /** One for each of the people there are; a friend wears the same one in every app. */
  heads: Model[];
  /** And their lids when they are shut, in the same place. */
  lids: Model[];
  /** One arm, one leg, hanging down from the joint, that bend where `bends` says: elbow and wrist, knee and ankle; the other is its mirror image. */
  arm: Model;
  /** The same arm, its hand not closed around anything. */
  loose: Model;
  leg: Model;
  /** What they carry in the left hand, hanging from its handle; its `trait.z` glows. */
  lamp: Model;
  /** What they carry at the belt and take in the right hand, around where that holds it: the haft runs along -z, the edge looks down. */
  axe: Model;
  /** Where the joints are, in the body's own metres, the feet at y = 0; `arm` and `leg` are the right ones (x > 0). */
  joints: { waist: number; neck: [number, number, number]; arm: [number, number, number] };
  bends: { arm: readonly [number, number]; leg: readonly [number, number] };
};
/** Cloth: a model whose corners are the points of a sheet (core/gloamcloth.ts), row after row from where it hangs. */
export type Sheet = { model: Model; rest: Float32Array; rows: number; cols: number; closed: boolean; /** The point each corner of the model is, and the side of the cloth it is on: 1 outside, -1 its lining. */ of: Uint16Array; side: Int8Array };

/** What grows. Three of each: `Thing.kind` says which. At `size` 1. */
export type Flora = {
  /** Tall narrow needle trees, 9 to 14 m. */
  spires: Tree[];
  /** The deep wood's: 15 to 21 m, bare up to 6 to 9 m, a broken roof of needles on top. */
  pines: Tree[];
  /** Two of them that died: one lying along x, its foot and torn roots at -x, and one still standing, hollow. */
  giants: Model[];
  /** What covers the ground under them: berry bushes, toadstools that glow a little at night, dead sticks. */
  under: Model[];
  /** Broad leafy trees of the meadows and the wood's edge, 7 to 12 m. */
  broads: Tree[];
  /** Pale and gnarled, copper leaves, with pods that glow at night. */
  lanterns: Tree[];
  /** Bushes and saplings, 1 to 2.5 m, and as the fourth the old wood's young pine, 1.5 to 4 m. */
  shrubs: Tree[];
  ferns: Model[];
  /** Low plants in flower, knee high: they stand in drifts. */
  blooms: Model[];
  /** Tufts of grass, thousands of them: a few crossed cards each, at most 12 triangles, 0.5 to 0.9 m high. */
  grass: Model[];
};
/** What lies and stands. */
export type Models = {
  rocks: Model[];
  /** Rock that breaks out of a steep slope, some 7 m wide and 5 m high: its back is in the hill, its face toward -z. */
  crags: Model[];
  /** What fell in the wood: a trunk lying along x, a stump, a broken one still standing. */
  logs: Model[];
  /** A stone of the ring on the tor, some 5 m high; three. */
  stones: Model[];
  /** The camp: the fire's stones and wood (no flame), a seat, a shelter some 4 m wide. */
  hearth: Model;
  /** A fire somebody lit in the open, without its flame, and the same burnt out. */
  fire: Model;
  ashes: Model;
  seat: Model;
  shelter: Model;
  folk: Folk;
};

type Joint = [number, number, number];
/**
 * A beast of the herds, some 1.6 m high at the shoulder, in parts that turn around their joints; its nose toward -z, its
 * feet at y = 0 when it stands. Each part is given in metres from its own joint; legs hang down from theirs, straight.
 */
export type Beast = {
  body: Model;
  /** From the shoulders: the neck and the head, held as in a walk; it turns down to graze, by up to 1.5 rad. */
  neck: Model;
  /** What only some of them wear on the head, in the neck's own metres. */
  crown: Model;
  /** The left ear, from its root; the right one is its mirror. */
  ear: Model;
  /** The left legs (x < 0): the upper part, the cannon under it and the hoof; the right ones are these mirrored. */
  fore: [upper: Model, cannon: Model, hoof: Model];
  hind: [upper: Model, cannon: Model, hoof: Model];
  tail: Model;
  /**
   * What one wears that has a friend among the wayfarers, each hung as the part it lies on. `back`: as `body`, a thick
   * blanket from the withers back, folded double in front, a fringe at its hems and a girth of rope under the belly;
   * one sits on it at z = 0.08. `neck`: as `neck`, a loose collar of moss rope around the neck's foot, a grip on it over
   * the withers, and a pod at either shoulder, which glows. `crown`: as `crown`, for those that have one: the same
   * boughs in bloom, more pods on them. Whatever wears the skin `wool` takes the friend's colour (client/gloamlight.ts, `dye`).
   */
  worn: { back: Model; neck: Model; crown: Model };
  /**
   * Where they hang on the body, from the ground's middle between the feet; `knee` and `hock`: from the upper part's
   * joint to the cannon's; `foreHoof` and `hindHoof`: from the cannon's to the hoof's; `ear`: from the neck's to the
   * left ear's root.
   */
  joints: { body: Joint; neck: Joint; tail: Joint; fore: Joint; hind: Joint; knee: Joint; hock: Joint; foreHoof: Joint; hindHoof: Joint; ear: Joint };
};
/** A bird on the wing: its body along -z, and its left wing (x < 0) from the shoulder, in two parts, stretched out flat. */
export type Bird = { body: Model; wing: [inner: Model, outer: Model]; joints: { wing: Joint; bend: Joint } };
export type Beasts = {
  hart: Beast;
  /** A lantern tree's pod as one carries it in the hand, 0.16 m: it hangs from the top of its stalk, which is the origin, and glows. */
  pod: Model;
  /**
   * Sits in the grass and bounds away: its body, its head and the left ear (the right is its mirror), and its legs in
   * pairs, the forelegs, the thighs and the long feet under them. The joints from the ground under its middle, but
   * `ear` from the head's, `paw` from the shoulder's and `heel` from the hip's; `toes`: from the heel to where the feet
   * push off.
   */
  hare: { body: Model; head: Model; ear: Model; fore: Model; thigh: Model; foot: Model; joints: { head: Joint; ear: Joint; shoulder: Joint; paw: Joint; hip: Joint; heel: Joint; toes: Joint } };
  gull: Bird;
  /**
   * A small bird of the meadows, 0.24 m from bill to tail and 0.42 m across its wings, that pecks there in flocks and
   * bursts up. `body`: without head and legs, the tail on it, its middle at the origin. `head`: from `neck`, where it
   * turns and pecks. `folded`: both wings laid against the body, drawn in place of `wing` while it sits, and `legs`: both,
   * then as well, straight down from the belly. `high`: how far the body's origin is over the ground when it stands, so
   * the soles are at y = -high.
   */
  finch: Bird & { folded: Model; head: Model; legs: Model; joints: { wing: Joint; bend: Joint; neck: Joint; high: number } };
  /**
   * The bird of the tarn, 0.56 m from bill to tail and 0.74 m across its wings: low and dark on the water, pale along
   * the waterline, a copper crest swept back from its head. `body`: its middle at the origin, and y = 0 is the water
   * it floats in, a third of it under that. `head`: the neck, the head and the crest in one, from `neck`, deep in the
   * breast, where it turns to look round, to dabble and to preen. `tail`: from `tail`, where it wags and cocks.
   * `folded`: both wings laid against the body, drawn in place of `wing`, the left one from the shoulder in two parts,
   * stretched out flat, for when it rises and beats them. `foot`: the left leg and its webbed foot, from `foot`, the
   * hip, where it paddles. The joints from the body's origin, but `bend` from `wing`; the right wing and foot are
   * the left ones mirrored.
   */
  mere: { body: Model; head: Model; tail: Model; folded: Model; wing: readonly [Model, Model]; foot: Model; joints: { neck: Joint; tail: Joint; wing: Joint; bend: Joint; foot: Joint } };
  /** Its young, 0.2 m, round and downy: afloat as it is, the head from `neck`. */
  chick: { body: Model; head: Model; joints: { neck: Joint } };
  /**
   * A fish of the tarn, 0.45 m, as it leaps: its middle at the origin, the nose toward -z. `body`: from the nose to
   * behind the back fin; `tail`: the rest and the fin at its end, from `tail`, where it bends to either side.
   */
  fish: { body: Model; tail: Model; joints: { tail: Joint } };
  /**
   * A dragonfly, 0.09 m long and 0.12 m across, painted in greys for a tint to colour it. `wing`: the two wings of its
   * left side as one card that lets the light through, flat at y = 0 and hinged along the body at x = 0, where it
   * beats; on it `trait.x` runs from 0 at the hinge to 1 at the tips. The right ones are its mirror.
   */
  dart: { body: Model; wing: Model };
};

/** The hall (core `HALL`), its floor at y = 0, its door toward -x. */
export type Hall = {
  /** Floor, walls and roof: what the eye never sees through. */
  shell: Model;
  /** What stands and hangs in it, and gives way to the eye. */
  things: Model;
  /** What always glows: `trait.z`. */
  lamps: Model;
};

/** The jetty (core `JETTY`): the origin at its land end, on the sea's level (y = 0), running out along -x. */
export type Harbour = {
  /** Piles, boards, ramp, ladder. */
  jetty: Model;
  /** What stands and hangs on it and on the sand beside it. */
  gear: Model;
  /** What always glows: `trait.z`. */
  lamps: Model;
  /** What stops one there: [x, z, r] from the origin. */
  stands: readonly (readonly [number, number, number])[];
};
/** What the sea left on the shore, what grows and stands in it, and what marks the way up the mountain. At `size` 1. */
export type Shore = {
  /** Driftwood, bleached: a whole trunk with its roots lying along x, some 6 m; a forked limb, 2.5 m; a heap of sticks. */
  drift: Model[];
  /** Weed: flat heaps in a line along x as the tide leaves them, 2 m long; a bunch with stalks and bladders. */
  weed: Model[];
  /** Small things in the sand, a handful to a patch 1 m wide: shells, pebbles and a starfish, a crab's empty shell with claws. */
  bits: Model[];
  /** Reeds that stand in shallow water, 1.6 to 2.4 m over y = 0 and 0.6 m under it, some with brown heads; they sway. */
  reeds: Model[];
  /** Lilies: a dozen pads that lie on the water, y = 0, over some 2.5 m; among some of them a flower is open. */
  pads: Model[];
  /** Rock that the sea left standing, 7 to 14 m over y = 0 and 5 m under it, some 4 to 6 m wide: worn thin over the water, weed and barnacles up to 1 m, grass on top. */
  stacks: Model[];
  /** The ribs of a boat of the same kind as ours (client/gloamharbour.ts), lying along x, half in the sand, 9 m. */
  wreck: Model;
  /** Stones piled by hand by the way up the mountain, 1.3 m; one with a pole and strips of cloth that sway. */
  cairns: Model[];
};
/** The boat, big enough for four: the origin in its middle, on the water's level, its bow toward -z. Each part in metres from its own joint. */
export type Boat = {
  hull: Model;
  /** The mast with its stays, which stands on the hull. */
  mast: Model;
  /** The sail with its spars, set; it swings around the mast (y) and bellies toward -z: `trait.x`, 0 where it is tied to a spar to 1 in its middle. */
  sail: Model;
  /** The same one taken in, for a boat that lies still. */
  furled: Model;
  /** Rudder and tiller, turning around y. */
  rudder: Model;
  /** A lantern that swings from its joint. */
  lamp: Model;
  joints: { mast: Joint; sail: Joint; rudder: Joint; lamp: Joint };
  /** Where up to four sit or stand: the first at the tiller. */
  seats: readonly [Joint, Joint, Joint, Joint];
};

/** Old places of stone, each with its foot at y = 0. */
export type Places = {
  /**
   * The beacon on the cape (core `BEACON`, `beaconAt`): a round tower, `wide` to its wall, `high` to its top, going on
   * down 1.5 m into the ground. Its stair of solid stone starts at angle 0 (+x) and climbs toward +z, once around, as
   * `beaconAt` has it: flat for 0.06 of the turn, at the top from 0.92 on. Around the top a low broken wall, open where
   * the stair comes in (0.9 to 1), and in its middle an iron basket with wood in it (no flame), its rim 1 m up.
   */
  beacon: Model;
  /** What is left of a house of stone deep in the wood (core `RUIN`), within 7 m of its middle: its walls, broken, an arch still up. */
  ruin: Model;
  /** What glows in them at night: `trait.z`. */
  glows: Model;
  /** What stops one at the ruin: [x, z, r] from its middle, and whether the eye passes over it. */
  stands: readonly (readonly [number, number, number, boolean])[];
};

/** What the sound hears of the world. */
export type Heard = {
  plain: number; crest: number;
  /** Seconds since the last. */
  dt: number;
  /** core `hourAt`. */
  hour: number;
  weather: Weather;
  /** Me: where, how fast, on what, whether in the wood (0 to 1), metres to the sea, metres to the fire. */
  x: number; y: number; z: number;
  speed: number;
  ground: boolean;
  swims: boolean;
  /** How much I slide down ground too steep to stand on: 0 to 1, going up and down with how fast. */
  slides: number;
  floor: 'grass' | 'sand' | 'rock' | 'stone' | 'water' | 'boards' | 'needles' | 'snow';
  /** 0 outside, 1 in the hall: wood all around, the weather shut out but for the door and the roof it drums on. */
  home: number;
  wood: number;
  /** The same for the old wood in the midst of it, high and dim. */
  deep: number;
  /** How far up the mountain, 0 below its snow to 1 on top of it, and the northern lights over a clear night, 0 to 1. */
  high: number;
  lights: number;
  shore: number;
  fire: number;
  /** Which way the fire is from where I look: -1 left, 1 right. */
  firePan: number;
  /** Nearness to the tarn, nearness to the beacon fire, height above the surf, how far inside the ruin, nearness to the sea stacks.
   * Each 0 to 1. The directions run from -1 on the left to 1 on the right, like firePan. */
  mere?: number; merePan?: number;
  beacon?: number; beaconPan?: number;
  aloft?: number;
  ruin?: number;
  stacks?: number; stacksPan?: number;
  /** The nearest hart: metres, which way, and how fast it goes, 0 grazing to 1 in flight. */
  hart: number; hartPan: number; hartRuns: number;
  /** On a hart (1, else 0), and how near to a full gallop, 0 to 1. */
  rides?: number; gallops?: number;
  /** The jetty and the boat that lies at it: metres, 0 on it, and which way. On it the `floor` is 'boards' with `home` 0. */
  jetty: number; jettyPan: number;
  /** On the boat (0 to 1, else all of these are 0): how fast it goes in metres a second, how much of its sail is up, how full the wind has it (0: it flaps), and whether it is rowed. */
  aboard: number; goes: number; sail: number; full: number; oars: number;
};
export type Pace = 'sneak' | 'walk' | 'run' | 'land';

export type Sound = {
  hear(h: Heard): void;
  gear(what: 'run' | 'cape' | 'lamp', metres: number, pan: number, own: boolean): void;
  /** One of my feet came down, 0 to 1 how hard. */
  step(hard: number, wet: number, pace: Pace): void;
  /** Another's foot came down, a friend's or a hoof (`hoof`), on what, how far away and which way. Called up to some 20 times a second. */
  foot(f: { floor: Heard['floor']; hoof: boolean; metres: number; pan: number; hard: number; wet?: number; pace?: Pace }): void;
  /** How many birds took wing, how far away and which way. */
  flush(f: { metres: number; pan: number; many: number }): void;
  /** The first hart of a herd that starts warns the rest, heard to some 45 m; `kind` 0 to 1 tells them apart. And a hare's hind foot on the turf as it darts off, to some 14 m. */
  sniff(s: { metres: number; pan: number; kind: number; long: boolean }): void;
  snort(s: { metres: number; pan: number; kind: number }): void;
  thump(s: { metres: number; pan: number }): void;
  /** Only I hear the pod leave the twig and the blanket give under me. */
  pluck(): void;
  munch(s: { metres: number; pan: number; kind: number }): void;
  whistle(s: { metres: number; pan: number }): void;
  bonds(s: { metres: number; pan: number; kind: number }): void;
  mounts(s: { up: boolean }): void;
  /** Somebody lights a fire, or lays wood on one (`fed`). */
  kindles(s: { metres: number; pan: number; fed: boolean }): void;
  /** Somebody falls into the water, me or a friend: `hard` from 0, where it is shallow, to 1, off the end of the jetty at a run or from higher up. */
  splash(s: { metres: number; pan: number; hard: number }): void;
  /** A fish falling back, a duck calling or beating its wings. Above .8 the voice is a duckling's. */
  plop(s: { metres: number; pan: number; big: number }): void;
  quack(s: { metres: number; pan: number; kind: number }): void;
  flap(s: { metres: number; pan: number }): void;
  /**
   * An axe strikes a trunk, mine or a friend's (`big`: how thick it is, 0 to 1); the last blow was struck and the tree
   * begins to tip, slowly for a second and then ever faster (`big`: how tall it is), for 2.5 to 4 s; it comes down.
   */
  chop(s: { kind: number; needles: boolean; metres: number; pan: number; big: number }): void;
  creak(s: { metres: number; pan: number; big: number; lands: number; since: number }): void;
  crash(s: { metres: number; pan: number; big: number }): void;
  /** One bird in the grass, kind 0 to 1. */
  chirp(f: { metres: number; pan: number; kind: number }): void;
  /** Lightning, this many metres away: the thunder comes when it comes. */
  thunder(metres: number): void;
  /** 0 to 1. */
  volume(v: number): void;
  stop(): void;
};
