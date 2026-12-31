// What GLOAM's parts say to each other: its models (client/gloammodels.ts) are plain geometry, lit by one material of the
// view's (client/gloamview.ts), and its sound (client/gloamsound.ts) hears the world once a picture.
import type * as THREE from 'three';
import type { Weather } from '../core/gloam';

/**
 * A model: one indexed or plain BufferGeometry, metres, feet at y = 0, front toward -z. Attributes, all of them needed:
 * `position`, `normal` (3); `color` (3, linear, the surface's own colour in full daylight, nothing of a light painted in);
 * `trait` (4): x, how far it sways in the wind, 0 the trunk to 1 a leaf's tip; y, how much light comes through it from
 * behind, 0 to 1; z, how much it glows at night, 0 to 1, in its own colour; w, how much rain makes it shine, 0 to 1.
 */
export type Model = THREE.BufferGeometry;

/** A wayfarer's body in parts, each a model around its own joint, so the view can move them. */
export type Folk = {
  /** Cloak and all, from the hips up; its joint is at the hips. */
  body: Model;
  head: Model;
  /** One arm, one leg, hanging down from the joint; the other is its mirror image. */
  arm: Model;
  leg: Model;
  /** What they carry in the left hand, hanging from its handle; its `trait.z` glows. */
  lamp: Model;
  /** Where the joints are, in the body's own metres, the feet at y = 0; `arm` and `leg` are the right ones (x > 0). */
  joints: { hip: number; neck: [number, number, number]; arm: [number, number, number]; leg: [number, number, number] };
};

export type Models = {
  /** Three of each: `Thing.kind` says which. At `size` 1. */
  spires: Model[];
  lanterns: Model[];
  rocks: Model[];
  ferns: Model[];
  /** One tuft of grass, at most 0.8 m high, at most 24 triangles: there are tens of thousands. */
  grass: Model;
  /** A stone of the ring on the tor, some 5 m high; three. */
  stones: Model[];
  /** The camp: the fire's stones and wood (no flame), a seat, a shelter some 4 m wide. */
  hearth: Model;
  seat: Model;
  shelter: Model;
  folk: Folk;
};

/** What the sound hears of the world. */
export type Heard = {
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
  floor: 'grass' | 'sand' | 'rock' | 'water';
  wood: number;
  shore: number;
  fire: number;
  /** Which way the fire is from where I look: -1 left, 1 right. */
  firePan: number;
};
export type Sound = {
  hear(h: Heard): void;
  /** One of my feet came down, 0 to 1 how hard. */
  step(hard: number): void;
  /** Lightning, this many metres away: the thunder comes when it comes. */
  thunder(metres: number): void;
  /** 0 to 1. */
  volume(v: number): void;
  stop(): void;
};
