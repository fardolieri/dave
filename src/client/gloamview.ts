// GLOAM as it is seen: the land with everything on it, the wayfarers, the fire, drawn from the sun first, for the
// shadows, then from the eye, then through the air (client/gloamair.ts). It knows nothing of keys or friends: it is told
// where everyone is and what hour it is (client/gloam.ts).
import * as THREE from 'three';
import { BEACON, CAMP, HALL, JETTY, ROOF, RUIN, SNOW, STACKS, TARN, TOR, WRECK, groundAt, hallOff, hash, housed, jettyAt, mix, pathAt, plainAt, slipAt, smooth, snowyAt, type Land, type Thing, type Weather, type Wood } from '../core/gloam';
import { perchesOf, type Perch } from '../core/gloamseats';
import { WIND, swellAt, windOver, type Ship } from '../core/gloamboat';
import { createAir, type AirOptions } from './gloamair';
import type { Setting } from '../core/gloamcosts';
import { createGauge, createMeasure, type Gauge, type Measure, type Part } from './gloamcost';
import { fallMesh, flameMesh, grassMesh, haloMesh, landMesh, moteMesh, printMesh, puffMesh, rainMesh, seaMesh, skyMesh, smokeMesh, snowMesh, streakMesh } from './gloamland';
import { FEET, FIRES, LAID, RING_S, RINGS, bare, fireMap, landTexture, litUniforms, modelLook, noiseTexture, shadowMap, shared, shelterMap, type Look } from './gloamlight';
import { BEAST_SKINS, growBeasts } from './gloambeasts';
import { PLACE_SKINS, growPlaces } from './gloamplaces';
import type { Finch } from '../core/gloamflock';
import type { Leaper, Stir, Swimmer } from '../core/gloammere';
import { dartMesh, faunaMesh, flutterMesh, type Hare, type Hart, type Sees } from './gloamfauna';
import { NOTCHED, bite, createFelling, type Felled } from './gloamfell';
import { trunksOf, type Fell } from '../core/gloamfell';
import { burns, glows, lies, stacked, type Blaze } from '../core/gloamfire';
import { HARBOUR_LAMPS, HARBOUR_SKINS, growBoat, growHarbour } from './gloamharbour';
import { SHORE_SKINS, growShore } from './gloamshore';
import { FLORA_SKINS, growFlora } from './gloamflora';
import { HALL_SKINS, HUNG_AT, growHall } from './gloamhall';
import { EYE, FAR, FIRE, NEAR, createHerds, type Kind } from './gloamherd';
import { createRigs, together } from './gloamrig';
import { createFolk, type Movement, type Rest, type Step, type Walker } from './gloamfolk';
import { PEOPLE, growHead, growLids, paintFace } from './gloamheads';
import { SUNK, THING_SKINS, growModels } from './gloammodels';
import { PALETTE, skinTexture } from './gloamskins';
import { daylight, lightAt } from './gloamsky';
import { SKINS, type Model, type Tree } from './gloamtypes';

export type Quality = 'high' | 'medium' | 'low' | 'bare';
/** What each quality spends. `pixels`: the most drawn; `near`, `far`: the shadow maps' sizes; `grass`: tufts, within how many metres of the eye all of them stand, and how far the last. */
const SPEND: Record<Quality, AirOptions & { pixels: number; ratio: number; near: number; far: number; grass: readonly [number, number, number]; /** Trees are drawn in full this far, and what is low at all. */ trees: number; low: number; /** The fire's shadow map, a way; 0: it throws none. */ hearth: number; rain: number; motes: number; farEvery: number }> = {
  high: { pixels: 2_300_000, ratio: 1.5, samples: 4, steps: 14, share: 0.5, bloom: 6, folds: 14, lens: true, near: 2048, far: 2048, grass: [46_000, 19.5, 76], trees: 80, low: 130, hearth: 512, rain: 2600, motes: 900, farEvery: 6 },
  medium: { pixels: 1_250_000, ratio: 1.25, samples: 4, steps: 14, share: 0.4, bloom: 5, folds: 10, lens: true, near: 1536, far: 1024, grass: [25_000, 15.5, 56], trees: 56, low: 90, hearth: 384, rain: 1500, motes: 560, farEvery: 10 },
  low: { pixels: 560_000, ratio: 1.6, samples: 0, steps: 13, share: 0.34, bloom: 4, folds: 0, lens: false, near: 1024, far: 1024, grass: [6_900, 11.5, 26], trees: 34, low: 55, hearth: 0, rain: 700, motes: 300, farEvery: 16 },
  // Without a GPU, a test's machine mostly: everything is there, as little of it as will do.
  bare: { pixels: 110_000, ratio: 1, samples: 0, steps: 7, share: 0.25, bloom: 3, folds: 0, lens: false, near: 512, far: 512, grass: [600, 9, 18], trees: 12, low: 24, hearth: 0, rain: 150, motes: 40, farEvery: 40 },
};
/** How much the lamps glow that somebody lit, by day and by night. */
const SHINE = 0.55;
const NEAR_REACH = 32, FAR_REACH = 150;
/** What throws shadows far off, in four parts, and the layer each is on: every other square of the ground, the others with the houses, and twice half the kinds of what stands there many times over. */
const AFAR = [2, 3, 4, 4] as const;
/** The fire whose shadows are thrown lights no farther than this. */
const HEARTH_REACH = 27;

export type Scene = {
  /** Seconds, for all that moves by itself. */
  time: number;
  hour: number;
  weather: Weather;
  /** Lightning now, 0 to 1. */
  flash: number;
  /** The northern lights, 0 to 1 (`lightsAt`): seen on a clear night. */
  lights: number;
  walkers: readonly Walker[];
  harts: readonly Hart[];
  hares: readonly Hare[];
  finches?: readonly Finch[];
  /** What lives on the tarn, and the rings it leaves there. */
  mere?: { birds: readonly Swimmer[]; fish: Leaper | null; stirs: readonly Stir[] };
  ship: Pick<Ship, 'x' | 'z' | 'yaw' | 'v' | 'set' | 'rudder'>;
  /** The trees somebody took an axe to (core/gloamfell.ts), and the Room's clock. */
  fells?: ReadonlyMap<number, Fell>; now?: number;
  /** The campfires somebody lit (core/gloamfire.ts). */
  blazes?: Iterable<Blaze>;
  /** Whom the eye follows: the key of one of them. */
  follows?: string;
};

/** What is worked out once for the island, and outlives a view: when the graphics card drops the picture, none of it is made again. */
export type Isle = { land: Land; wood: Wood } & Awaited<ReturnType<typeof grow>>;
async function grow(land: Land, wood: Wood) {
  // In slices, so that the page goes on meanwhile.
  const rest = () => new Promise((done) => setTimeout(done));
  const skins = await skinTexture(rest, FLORA_SKINS, THING_SKINS, HALL_SKINS, BEAST_SKINS, HARBOUR_SKINS, PLACE_SKINS, SHORE_SKINS, { face: paintFace });
  await rest();
  const shelter = shelterMap(land, wood);
  await rest();
  const models = growModels();
  await rest();
  for (let kind = 0; kind < PEOPLE.length; kind++) { models.folk.heads.push(growHead(kind)); models.folk.lids.push(growLids(kind)); await rest(); }
  const flora = growFlora();
  await rest();
  const beasts = growBeasts();
  await rest();
  const harbour = growHarbour(), boat = growBoat();
  await rest();
  const shore = growShore();
  await rest();
  const hall = growHall();
  await rest();
  const places = growPlaces();
  await rest();
  const noise = noiseTexture();
  await rest();
  return { skins, shelter, models, flora, beasts, harbour, boat, shore, hall, places, noise, heights: landTexture(land) };
}
export const growIsle = async (land: Land, wood: Wood): Promise<Isle> => ({ land, wood, ...await grow(land, wood) });

/** The view on `canvas`; null in a browser that gives it no WebGL 2, asked here first, as three.js would call that an error. */
export function createView(canvas: HTMLCanvasElement, isle: Isle, quality: Quality) {
  const context = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' });
  if (!context) return null;
  const spend = SPEND[quality];
  const renderer = new THREE.WebGLRenderer({ canvas, context });
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace; // the last pass turns the colours itself (client/gloamair.ts)
  renderer.autoClear = false;
  renderer.info.autoReset = false;
  renderer.setClearColor(0, 1);

  const { land, wood, noise, heights, shelter, skins, models, flora, beasts, harbour, boat, shore, hall, places } = isle, lit = litUniforms(noise, heights, shelter.texture, skins, shelter.old);
  const soft = spend.samples > 0, plain = quality === 'bare';
  const near = shadowMap(spend.near, NEAR_REACH, [1]);
  // The shadows far off are thrown onto one map while the other is looked at, a part of them in each picture: all at once they made that one picture twice as dear.
  const fars = [shadowMap(spend.far, FAR_REACH, AFAR), shadowMap(spend.far, FAR_REACH, AFAR)] as const;
  lit.uNear.value = near.target.depthTexture;
  lit.uFar.value = fars[0].target.depthTexture;
  const hearth = spend.hearth ? fireMap(spend.hearth, HEARTH_REACH) : null;
  if (hearth) { lit.uFireSees.value = hearth.target.depthTexture; lit.uFireAt.value = hearth.at; }
  // Made at once, not when first drawn into: a shader that is handed a map which is not there yet draws nothing at all.
  for (const map of [near, ...fars, hearth]) if (map) renderer.initRenderTarget(map.target);
  // What all shaders share, in a buffer of its own: at the place where a program looks for it unasked.
  const pack = shared(lit), told = context.createBuffer();
  const tell = () => { context.bindBufferBase(context.UNIFORM_BUFFER, 0, told); context.bufferData(context.UNIFORM_BUFFER, pack(), context.STREAM_DRAW); };
  tell();
  const air = createAir(renderer, lit, spend, plain);
  const scene = new THREE.Scene();
  const FOV = 58, camera = new THREE.PerspectiveCamera(FOV, 1, 0.12, 2400);
  // Where everything stands is worked out once for each picture (`draw`), not again for each time it is drawn: for the near shadows, the far ones, the fire's and the eye.
  scene.matrixWorldAutoUpdate = false;
  /** One that stays where it was put. */
  const stays = <T extends THREE.Object3D>(o: T): T => { o.updateMatrix(); o.matrixAutoUpdate = false; return o; };

  const light = daylight();
  /** What throws a shadow, with what it wears for the eye and for the sun. */
  const casters: { mesh: THREE.Mesh; look: Look }[] = [];
  /** On layer 1 is what throws shadows close by, and on one of `AFAR` what throws them far off too, where nothing that moves is worth it. */
  const casts = (mesh: THREE.Mesh, look: Look, still?: (typeof AFAR)[number]) => {
    mesh.material = look.seen;
    if (plain) { bare(look.seen); bare(look.cast); }
    mesh.layers.enable(1); if (still) mesh.layers.enable(still);
    casters.push({ mesh, look });
  };
  const spare: { dispose(): void }[] = [noise, heights, shelter.texture, shelter.old, skins, near, ...fars, air, ...(hearth ? [hearth] : [])];

  const ground = landMesh(land, lit, PALETTE, spend.grass[1]);
  ground.squares.forEach((s, i) => { casts(stays(s), ground, AFAR[i % 2]); });
  const sea = seaMesh(lit, plain), rain = rainMesh(spend.rain, lit), snow = snowMesh(Math.round(spend.motes * 5), lit), motes = moteMesh(spend.motes, lit), sky = skyMesh(lit), streaks = streakMesh(quality === 'high' ? 9 : 6, lit);
  scene.add(...ground.squares, sea, rain, snow, motes, sky, streaks, fallMesh(spend.motes >> 1, lit));
  // Three kinds of tuft; the last is the dry one, with its seeds.
  // In the old wood each is another plant: the first and the last its low brush, which covers the ground, the second
  // ferns, in patches.
  const brush = { skin: SKINS.indexOf('brush'), whole: false, wide: 1.55, high: 0.85, patch: 0.5 }, ferns = { skin: SKINS.indexOf('fern'), whole: true, wide: 1.5, high: 0.95, patch: 0.7 };
  const grass = flora.grass.map((tuft, i) => grassMesh(tuft, Math.round(spend.grass[0] * [0.5, 0.36, 0.14][i]!), spend.grass[1], spend.grass[2], 60 + i * 7, i === 2, i === 1 ? ferns : brush, ([[1.45, 1.7, 0.45], [1.4, 1.3, 0.45], [1.3, 1.35, 0.7]] as const)[i]!, soft, lit, PALETTE));
  scene.add(...grass.map(stays));

  // What lies in the old wood long enough has moss on it: rocks, fallen trees, the ruin, the feet of the trunks.
  const moss = PALETTE.moss, solid = modelLook(lit, { way: 0.9, soft }), mossed = modelLook(lit, { way: 0.9, soft, moss }), leaf = { sways: true, soft } as const, gilt = new THREE.Color(2.1, 0.82, 1.1);
  // And what of it stands there many times over. All of those are drawn together (client/gloamherd.ts).
  const herd = { uStands: { value: null }, uListed: { value: null } }, throngs = createHerds(renderer, herd);
  const solids = modelLook(lit, { way: 0.9, soft, herd }), mosses = modelLook(lit, { way: 0.9, soft, moss, herd }), stone = modelLook(lit, { way: 0.9, soft, even: true, moss, herd });
  const flecks = quality === 'high' || quality === 'medium';
  const crown = modelLook(lit, { ...leaf, herd, crown: true, flecks, moss, foot: true, way: 2.4, upTo: spend.trees, gilt }), crownFar = modelLook(lit, { ...leaf, herd, crown: true, flecks, from: spend.trees, gilt }), low = modelLook(lit, { ...leaf, herd, way: 1.2, upTo: spend.low, gilt }), aged = modelLook(lit, { ...leaf, herd, way: 1.2, upTo: spend.low, aged: new THREE.Color(0.42, 0.74, 0.7) });
  // What marks a way is seen from afar.
  const marks = modelLook(lit, { ...leaf, herd, way: 0.9 });
  const one = new THREE.Matrix4(), turn = new THREE.Quaternion(), tilt = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), along = new THREE.Vector3(0, 0, 1), at = new THREE.Vector3(), size = new THREE.Vector3();
  /** All of one kind: every picture takes those it shows, so many hundred trees are a few calls to the graphics card. */
  type Herd = {
    /** From near to far, as seen from `from`, where the eye was a while ago. `i`: its number among all that stand there. `off`: how far off it was when they were put in order, squared. `gone`: felled, it does not stand there now. */
    things: { i: number; x: number; y: number; z: number; r: number; off: number; gone?: boolean }[];
    from: { x: number; z: number };
    /** A tree far off is another model. */
    near: Kind; far: Kind | null;
    /** They throw shadows, and what those far off are thrown by. */
    throws: Kind | null;
    to: number;
  };
  const herds: Herd[] = [];
  /** Where each tree of the wood is kept, for whoever takes an axe to it. */
  const placed = new Map<Thing, { model: Model; m: THREE.Matrix4; on: Herd['things'][number] }>();
  /**
   * `sink`: how deep it stands, `to`: how far it is drawn, `throws`: how far off its shadow may still fall into the picture,
   * `some`: which of the parts a thing carries that only some of its kind do, as bits. The look reads them from how much
   * wider than deep the thing is drawn, a five-hundredth a bit (client/gloamlight.ts).
   */
  const scatter = (all: readonly Thing[], kinds: readonly (Model | Tree)[], looks: { near: Look; far?: Look }, g: { sink: number; to?: number; throws?: number; some?: (t: Thing) => number }) => {
    kinds.forEach((what, kind) => {
      const list = all.filter((t) => t.kind % kinds.length === kind);
      if (!list.length) return;
      const tree = 'near' in what ? what : null, model = tree ? tree.near : what as Model, throws = g.throws ?? 0;
      model.computeBoundingSphere();
      const ball = model.boundingSphere!, tall = ball.center.y + ball.radius;
      const near = throngs.kind(model, looks.near), far = tree && looks.far ? throngs.kind(tree.far, looks.far) : null;
      const things = list.map((t) => {
        const m = new THREE.Matrix4().compose(at.set(t.x, t.y - g.sink * t.size, t.z), turn.setFromAxisAngle(up, t.turn).multiply(tilt.setFromAxisAngle(along, t.lean ?? 0)), size.set(t.size * (1 + (g.some?.(t) ?? 0) / 500), t.size, t.size));
        const on = { i: throngs.place(m), x: t.x, y: t.y + ball.center.y * t.size, z: t.z, off: 0, r: Math.max(ball.radius + Math.hypot(ball.center.x, ball.center.z), tall * 0.5) * t.size };
        if (tree) placed.set(t, { model, m, on });
        return on;
      });
      herds.push({ things, near, far, throws: throws ? far ?? near : null, to: g.to ?? Infinity, from: { x: Infinity, z: 0 } });
    });
  };
  const trees = { near: crown, far: crownFar };
  scatter(wood.spires, flora.spires, trees, { sink: 0.15, throws: 26 });
  // A pine's three low boughs (client/gloamflora.ts): each on one tree in ten, and on three in four by a way, where one
  // walks under them.
  const lowBoughs = (t: Thing) => { const chance = mix(0.76, 0.1, smooth(6, 12, pathAt(t.x, t.z))); return [0, 1, 2].reduce((bits, i) => bits | (hash(Math.round(t.x * 8), Math.round(t.z * 8), 40 + i) < chance ? 1 << i : 0), 0); };
  scatter(wood.pines, flora.pines, trees, { sink: 0.15, throws: 34, some: lowBoughs });
  scatter(wood.giants, flora.giants, { near: mosses }, { sink: 0.12, throws: 12 });
  scatter(wood.under, flora.under, { near: aged }, { sink: 0.03, to: spend.low });
  scatter(wood.broads, flora.broads, trees, { sink: 0.15, throws: 36 });
  scatter(wood.lanterns, flora.lanterns, trees, { sink: 0.12, throws: 16 });
  scatter(wood.shrubs, flora.shrubs, trees, { sink: 0.05, throws: 6 });
  scatter(wood.ferns, flora.ferns, { near: aged }, { sink: 0.03, to: spend.low });
  scatter(wood.blooms, flora.blooms, { near: low }, { sink: 0.03, to: spend.low });
  scatter(wood.drift, shore.drift, { near: solids }, { sink: 0.1, throws: 6 });
  scatter(wood.weed, shore.weed, { near: low }, { sink: 0.02, to: spend.low });
  scatter(wood.bits, shore.bits, { near: low }, { sink: 0.01, to: spend.low * 0.6 });
  scatter(wood.reeds, shore.reeds, { near: low }, { sink: 0, to: spend.low * 1.6, throws: 3 });
  // Lilies lie too low to be in anyone's way.
  scatter(wood.pads, shore.pads, { near: modelLook(lit, { ...leaf, herd, upTo: spend.low * 1.6 }) }, { sink: 0, to: spend.low * 1.6 });
  scatter(wood.cairns, shore.cairns, { near: marks }, { sink: 0.14, throws: 6 });
  scatter(STACKS.map((s) => ({ ...s, y: 0 })), shore.stacks, { near: stone }, { sink: 0, throws: 30 });
  scatter([{ ...WRECK, y: groundAt(land, WRECK.x, WRECK.z), kind: 0, size: 1, lean: Math.atan2(groundAt(land, WRECK.x + Math.cos(WRECK.turn) * 4, WRECK.z - Math.sin(WRECK.turn) * 4) - groundAt(land, WRECK.x - Math.cos(WRECK.turn) * 4, WRECK.z + Math.sin(WRECK.turn) * 4), 8) }], [shore.wreck], { near: solids }, { sink: 0.1, throws: 8 });
  scatter(wood.rocks, models.rocks, { near: stone }, { sink: 0.06, throws: 6 });
  scatter(wood.crags, models.crags, { near: stone }, { sink: SUNK, throws: 16 });
  scatter(wood.logs, models.logs, { near: mosses }, { sink: 0.05, throws: 6 });
  /** Trees are drawn in full this far. */
  let inFull = spend.trees;
  const frustum = new THREE.Frustum(), shade = new THREE.Frustum(), afar = new THREE.Frustum(), ball = new THREE.Sphere(), eyes = new Float64Array(24), suns = new Float64Array(24);
  /** The numbers of those of a herd that a picture shows, in full and from afar, and of those that throw a shadow into it. */
  const full: number[] = [], slight: number[] = [], under: number[] = [], under2: number[] = [], others: Herd['things'] = [];
  /** Whether any of a ball is on this side of all sides of what an eye sees. */
  const holds = (sides: Float64Array, x: number, y: number, z: number, r: number): boolean => {
    for (let i = 0; i < 24; i += 4) if (sides[i]! * x + sides[i + 1]! * y + sides[i + 2]! * z + sides[i + 3]! < -r) return false;
    return true;
  };
  const sidesOf = (of: THREE.Frustum, out: Float64Array) => { of.planes.forEach((p, i) => { out[i * 4] = p.normal.x; out[i * 4 + 1] = p.normal.y; out[i * 4 + 2] = p.normal.z; out[i * 4 + 3] = p.constant; }); };
  /** Whether the shadow of something out of sight may still be seen: looked for along the light, so far as it falls. */
  const shades = (x: number, y: number, z: number, r: number): boolean => {
    const d = light.dir, far = Math.min(110, (r * 2) / d.y), e = eyes;
    // It is not if it is behind the same side of what is seen at both ends.
    for (let i = 0; i < 24; i += 4) { const off = e[i]! * x + e[i + 1]! * y + e[i + 2]! * z + e[i + 3]!; if (off < -r && off - far * (e[i]! * d.x + e[i + 1]! * d.y + e[i + 2]! * d.z) < -r) return false; }
    for (let at = r * 1.6; at < far; at += r * 1.6) if (holds(e, x - d.x * at, y - d.y * at, z - d.z * at, r)) return true;
    return false;
  };
  /** Takes from every herd what the eye sees, and beside it what throws a shadow into that from close by. `fire`: the one that throws shadows; `sunny`: whether the sun does. */
  let turns = 0;
  const gather = (sunny: boolean, fire?: Fire) => {
    const ex = camera.position.x, ez = camera.position.z;
    sidesOf(frustum, eyes); sidesOf(shade, suns);
    // What is drawn from near to far hides what is behind it before that is painted. One kind a picture is put in order
    // again, in turn: a few steps late it is nearly as good.
    const next = herds[turns++ % herds.length]!;
    if (Math.hypot(ex - next.from.x, ez - next.from.z) > 3) {
      next.from = { x: ex, z: ez };
      for (const t of next.things) t.off = (t.x - ex) ** 2 + (t.z - ez) ** 2;
      next.things.sort((a, b) => a.off - b.off);
    }
    throngs.begins();
    throngs.shows(notch, EYE, notches, notched);
    if (!plain) { throngs.alike(notch, NEAR, EYE); throngs.alike(notch, FIRE, EYE); }
    for (const h of herds) {
      const beyond = (h.to + Math.hypot(ex - h.from.x, ez - h.from.z)) ** 2, to = h.to * h.to; // from here on all are too far off
      const casts = !!h.throws && !plain, tree = !!h.far;
      let warm = false;
      full.length = slight.length = under.length = under2.length = others.length = 0;
      for (const t of h.things) {
        if (t.off > beyond) break;
        const dx = t.x - ex, dz = t.z - ez, square = dx * dx + dz * dz;
        if (square > to || t.gone) continue;
        const off = Math.sqrt(square);
        // (With as much room around it as the wind bends it.)
        const room = casts ? t.r + 2 : t.r, seen = holds(eyes, t.x, t.y, t.z, room);
        if (seen) {
          if (!tree || off < inFull) full.push(t.i);
          if (tree && off > inFull - 7) slight.push(t.i);
        }
        if (!casts) continue;
        const lit = !!fire && Math.hypot(t.x - fire.x, t.z - fire.z) < HEARTH_REACH + t.r;
        if (lit) warm = true;
        if (sunny && holds(suns, t.x, t.y, t.z, room) && (seen || shades(t.x, t.y, t.z, room))) {
          if (!tree || off < inFull) under.push(t.i);
          if (tree && off > inFull - 7) under2.push(t.i);
        } else if (lit) others.push(t);
      }
      throngs.shows(h.near, EYE, full);
      if (h.far) throngs.shows(h.far, EYE, slight);
      if (!casts) continue;
      // Onto the sun's near map go only those whose shadow is seen, and onto the fire's those and the others in its reach, if there is any at all.
      const sun = under.length, sun2 = under2.length;
      for (const t of others) { const off = Math.hypot(t.x - ex, t.z - ez); if (!tree || off < inFull) under.push(t.i); if (tree && off > inFull - 7) under2.push(t.i); }
      throngs.shows(h.near, NEAR, under, sun); throngs.alike(h.near, FIRE, NEAR, warm ? under.length : 0);
      if (h.far) { throngs.shows(h.far, NEAR, under2, sun2); throngs.alike(h.far, FIRE, NEAR, warm ? under2.length : 0); }
    }
    throngs.sends(); throngs.turn(EYE);
  };
  /** Takes from the herds of these parts what the map of the shadows far off has in it: all those, drawn as from afar. */
  const gatherAfar = (from: THREE.Camera, part: number, to: number) => {
    sidesOf(afar.setFromProjectionMatrix(one.multiplyMatrices(from.projectionMatrix, from.matrixWorldInverse)), suns);
    herds.forEach((h, i) => {
      if (!h.throws) return;
      const now = 2 + (i % 2);
      full.length = 0;
      if (now >= part && now < to) for (const t of h.things) if (!t.gone && holds(suns, t.x, t.y, t.z, t.r + 2)) full.push(t.i);
      throngs.shows(h.throws, FAR, full);
    });
    throngs.sends();
  };
  /** What stands together there, in one. */
  const stand = (all: readonly { model: Model; x: number; z: number; yaw: number; sink?: number; scale?: number }[]) => {
    const mesh = new THREE.Mesh(together(all.map(({ model, x, z, yaw, sink = 0.05, scale = 1 }) => ({ model, at: new THREE.Matrix4().compose(at.set(x, groundAt(land, x, z) - sink, z), turn.setFromAxisAngle(up, yaw), size.setScalar(scale)) }))), solid.seen);
    scene.add(stays(mesh));
    casts(mesh, solid, AFAR[1]);
  };
  stand(ringStones().map((s) => ({ model: models.stones[s.kind % models.stones.length]!, x: s.x, z: s.z, yaw: s.turn, sink: 0.1, scale: s.size })));
  stand(campPlaces().map((p) => ({ model: models[p.what], x: p.x, z: p.z, yaw: p.turn })));
  const flames = flameMesh(lit);
  flames.mesh.position.set(CAMP.x, groundAt(land, CAMP.x, CAMP.z) + 0.12, CAMP.z);
  // And the fires somebody lights, as many as are drawn at once, out of sight until then.
  const laid = Array.from({ length: LAID }, () => {
    const fire = new THREE.Mesh(models.fire, solid.seen), ashes = new THREE.Mesh(models.ashes, solid.seen), flame = flameMesh(lit), foot = new THREE.Vector3(), much = { value: 0 }, smoke = smokeMesh(20, foot, 5.5, lit, much);
    for (const mesh of [fire, ashes]) { scene.add(mesh); casts(mesh, solid); }
    scene.add(flame.mesh, smoke);
    return { fire, ashes, flame, foot, much, smoke };
  });
  /** All of them, as they stand in this picture. */
  let ablaze: { x: number; y: number; z: number; burns: number; glows: number }[] = [];
  const lays = (s: Scene) => {
    const now = s.now ?? 0, far = (b: Blaze) => Math.hypot(b.x - camera.position.x, b.z - camera.position.z);
    const all = [...s.blazes ?? []].map((b) => ({ b, stands: lies(b, now), burns: burns(b, now), glows: glows(b, now) })).filter((b) => b.stands > 0 && far(b.b) < 220).sort((p, q) => far(p.b) - far(q.b)).slice(0, LAID);
    ablaze = [];
    laid.forEach((l, i) => {
      const a = all[i];
      l.fire.visible = !!a && stacked(a.b, now); l.ashes.visible = !!a && !l.fire.visible;
      l.flame.mesh.visible = !!a && a.burns > 0; l.smoke.visible = !!a && a.glows > 0.01;
      if (!a) { lit.uAshes.value[i]!.set(0, 0, 0, 0); return; }
      const { x, z } = a.b, y = groundAt(land, x, z), wet = 1 - 0.35 * s.weather.rain;
      for (const mesh of [l.fire, l.ashes]) { mesh.position.set(x, y - 0.03 - 0.5 * (1 - a.stands), z); mesh.rotation.y = x * 7 + z * 3; }
      l.flame.mesh.position.set(x, y + 0.1, z); l.flame.mesh.scale.setScalar(0.45 + 0.45 * a.burns); l.flame.burn.value = a.burns * wet;
      l.foot.set(x, y, z); l.much.value = a.glows * (0.5 + 0.5 * a.burns);
      lit.uAshes.value[i]!.set(x, z, 0, a.stands);
      ablaze.push({ x, y, z, burns: a.burns * wet, glows: a.glows });
    });
    lit.uAshed.value = all.length ? 1 : 0;
  };
  // The hall, a fire of its own in it, whose smoke leaves by the hole in the roof.
  const indoors = flameMesh(lit, 0.12), boards = HALL.ground + HALL.floor;
  const shell = modelLook(lit, { soft }), glowing = modelLook(lit, { soft }), shine = modelLook(lit, { soft, glow: { value: SHINE } });
  for (const [model, look] of [[hall.shell, shell], [hall.things, solid], [hall.lamps, shine]] as const) {
    const mesh = new THREE.Mesh(model, look.seen);
    mesh.position.set(HALL.x, boards, HALL.z);
    scene.add(stays(mesh));
    casts(mesh, look, look === shell ? AFAR[1] : undefined);
  }
  indoors.burn.value = 0.9;
  HUNG_AT.forEach(([x, y, z], i) => lit.uHung.value[i]!.set(HALL.x + x, boards + y, HALL.z + z));
  indoors.mesh.position.set(HALL.x, boards + 0.2, HALL.z);
  scene.add(flames.mesh, smokeMesh(26, flames.mesh.position, 7, lit), indoors.mesh, smokeMesh(18, new THREE.Vector3(HALL.x, boards + ROOF.at(-1)![1] - 0.3, HALL.z), 6, lit));

  // The beacon, whose fire is seen from the sea and half the island, and the ruin.
  const beacon = flameMesh(lit), over = new THREE.Vector3(BEACON.x, BEACON.ground + BEACON.high + 0.85, BEACON.z);
  for (const [model, look, at] of [[places.beacon, shell, BEACON], [places.ruin, mossed, RUIN], [places.glows, glowing, RUIN]] as const) {
    const mesh = new THREE.Mesh(model, look.seen);
    mesh.position.set(at.x, at.ground, at.z); mesh.rotation.y = at === BEACON ? -BEACON.from : -RUIN.turn;
    scene.add(stays(mesh));
    casts(mesh, look, AFAR[1]);
  }
  beacon.mesh.position.copy(over); beacon.mesh.scale.setScalar(1.9);
  scene.add(beacon.mesh, smokeMesh(26, over, 12, lit), haloMesh(lit, over.clone().setY(over.y + 0.9)));
  for (const [model, look] of [[harbour.jetty, shell], [harbour.gear, solid], [harbour.lamps, shine]] as const) {
    const mesh = new THREE.Mesh(model, look.seen);
    // Modelled with the boat on its other side.
    mesh.position.set(JETTY.x, 0, JETTY.z); mesh.scale.z = -1;
    scene.add(stays(mesh));
    casts(mesh, look, look === shell ? AFAR[1] : undefined);
  }
  // The boat: hull, mast and what hangs on them, around their joints. All in one but for the sail and the lamp, which gives way to no eye.
  const ship = new THREE.Group(), B = boat.joints, belly = new THREE.Vector2(), cloth = modelLook(lit, { soft, bellies: { value: belly } });
  const hang = <T extends THREE.Object3D>(o: T, at: readonly [number, number, number]): T => { o.position.set(...at); ship.add(o); return o; };
  const set = hang(new THREE.Mesh(boat.sail, cloth.seen), B.sail), mast = hang(new THREE.Object3D(), B.mast), furled = hang(new THREE.Object3D(), B.sail), rudder = hang(new THREE.Object3D(), B.rudder), helmLamp = hang(new THREE.Mesh(boat.lamp, shine.seen), B.lamp);
  casts(set, cloth); casts(helmLamp, shine);
  const rigs = createRigs(lit, { soft }, (mesh, look) => { scene.add(mesh); casts(mesh, look); });
  spare.push(rigs);
  const vessel = rigs.rig([boat.hull, boat.mast, boat.furled, boat.rudder].map((model) => ({ model })), 1, 0.9);
  ship.rotation.order = 'YXZ';
  scene.add(ship);
  let sprayed = 0, bends = 0;
  const sailed = { x: 0, z: 0, yaw: 0 };
  /** Puts it on the swell, turned, leaning, its sail to the wind. */
  const float = (s: Scene) => {
    const b = s.ship, wind = s.weather.wind, t = s.time % 3600, c = Math.cos(b.yaw), n = Math.sin(b.yaw);
    const swell = (x: number, z: number) => { const wx = b.x + x * c + z * n, wz = b.z - x * n + z * c; return swellAt(wx, wz, t, wind, groundAt(land, wx, wz)); };
    const bow = swell(0, -3), stern = swell(0, 3), left = swell(-1.2, 0), right = swell(1.2, 0), over = windOver(b.yaw);
    ship.position.set(b.x, (bow + stern + left + right) / 4 + 0.03 * Math.sin(t * 1.3), b.z);
    ship.rotation.set((bow - stern) / 6 * 0.9 + 0.012 * Math.sin(t * 0.9) + 0.012 * Math.max(0, b.v), b.yaw, (right - left) / 2.4 * 0.7 + 0.02 * Math.sin(t * 1.1 + 1) + b.set * (0.05 + 0.22 * wind) * Math.sin(over));
    // Halfway between the bow and the wind; it bellies as far as the wind fills it.
    set.visible = b.set > 0.02;
    set.scale.y = 0.12 + 0.88 * b.set;
    set.rotation.y = Math.max(-1.1, Math.min(1.1, over / 2));
    const full = Math.max(0, Math.cos(over - set.rotation.y));
    belly.set(b.set * full * (0.25 + 0.55 * wind), 0.03 + (1 - full) * 0.12 + 0.05 * wind);
    rudder.rotation.y = b.rudder * 0.6;
    helmLamp.rotation.set(-ship.rotation.x + 0.06 * Math.sin(t * 1.7), 0, -ship.rotation.z + 0.08 * Math.sin(t * 1.4));
    ship.updateMatrixWorld();
    const seen = sees(b.x, ship.position.y + 2, b.z, 8);
    vessel.clear();
    if (seen) { vessel.adds(seen > 1); [ship, mast, furled, rudder].forEach((o, i) => { if (o !== furled || !set.visible) vessel.put(i, o.matrixWorld); }); }
    const way = Math.hypot(b.x - sailed.x, b.z - sailed.z), turned = b.yaw - sailed.yaw, round = turned - Math.round(turned / (2 * Math.PI)) * 2 * Math.PI;
    // By the way it came, not by the clock: the wake of a boat that stops stays as it is.
    if (way > 3) bends = 0; else if (way > 1e-4) bends += (Math.max(-0.12, Math.min(0.12, round / way)) - bends) * (1 - Math.exp(-way / 4));
    Object.assign(sailed, { x: b.x, z: b.z, yaw: b.yaw });
    lit.uHull.value.copy(ship.matrixWorld).invert(); lit.uShip.value.set(b.x, b.z, c, n); lit.uShipGoes.value.set(b.v, 1, bends);
    if (b.v > 1.8 && s.time - sprayed > 0.11) {
      sprayed = s.time;
      const side = Math.random() < 0.5 ? -0.55 : 0.55, x = b.x + side * c - 3.1 * n, z = b.z - side * n - 3.1 * c;
      feet.puff('water', x, ship.position.y + 0.12, z, Math.min(1, b.v / 7), s.time);
      // The harder the more the bow goes down into a wave.
      if (b.v > 2.6) feet.puff('splash', x, ship.position.y + 0.02, z, Math.min(0.9, b.v / 10 + Math.max(0, stern - bow) * 0.5), s.time);
    }
  };
  const feet = puffMesh(lit);
  const prints = printMesh(lit);
  // The notches an axe has cut so far.
  const notch = throngs.kind(bite(), solids), notches = Array.from({ length: NOTCHED }, () => throngs.place(one.identity()));
  let notched = 0;
  const trunks = trunksOf(wood), felled = modelLook(lit, { ...leaf, lags: true, moss, foot: true, way: 2.4, gilt });
  const felling = createFelling({
    land, trunks, look: felled, puff: (...a) => { feet.puff(...a); },
    add: (mesh, look) => { scene.add(mesh); casts(mesh, look); },
    stands: (tree) => {
      const p = placed.get(trunks[tree]!.at)!;
      return { model: p.model, m: p.m, put: (now, anew) => {
        p.on.gone = now === null;
        if (now) throngs.put(p.on.i, now);
        // The far shadows hold all trees as they stand, drawn now and then: now, that is.
        if (anew) stale = true;
      } };
    },
    bites: { put: (i, m) => { throngs.put(notches[i]!, m); }, shows: (n) => { notched = n; } },
  });
  const flocks = throngs.done();
  for (const { mesh, look } of flocks) { if (look === crownFar) mesh.renderOrder = 0.4; scene.add(mesh); casts(mesh, look, AFAR[2]); }
  spare.push(felling, throngs);
  scene.add(feet.mesh, prints.mesh);
  const fauna = faunaMesh(beasts, land, rigs, (x, z, time) => afloat(x, z, time));
  const reeds = wood.reeds.filter((r) => Math.hypot(r.x - TARN.x, r.z - TARN.z) < TARN.r);
  const flutters = flutterMesh(wood.blooms, quality === 'bare' ? 0 : spend.motes >> 1, lit), darts = dartMesh(beasts.dart, reeds, quality === 'bare' ? 0 : 26, lit);
  scene.add(flutters, darts);
  const nears = (all: readonly { x: number; z: number }[], far: number) => all.some((t) => Math.abs(t.x - camera.position.x) < far && Math.abs(t.z - camera.position.z) < far);
  if (plain) { scene.traverse((o) => { if (o instanceof THREE.Mesh || o instanceof THREE.Points) bare(o.material); }); for (const c of casters) bare(c.look.cast); }

  /** How high the sea carries what swims or drifts in it at a spot. */
  const afloat = (x: number, z: number, time: number) => swellAt(x, z, time % 3600, lit.uWind.value.z, groundAt(land, x, z));
  const perches = perchesOf(land, wood);
  const wayfarers = createFolk({
    scene, lit, folk: models.folk, land, rigs, ship, seats: boat.seats, backOf: (key) => fauna.back(key), pod: beasts.pod, afloat,
    tiller: (along, out) => rudder.localToWorld(out.set(0, 0.1 + 0.08 * along, -1.36 + 0.66 * along)),
    drips: (x, y, z, time) => feet.puff('water', x, y, z, -0.4, time, 1),
    sprays: (x, y, z, hard, time) => feet.puff('splash', x, y, z, hard, time, 1),
    rest: (x, y, z, taken, asked) => restBy(land, x, y, z, taken, ablaze) ?? (asked ? perchBy(perches, x, y, z, taken) : null),
  });
  /** What a foot throws up where it comes down, and the print it leaves. */
  const lands = ({ x, y, z, yaw, right, hard }: Step, time: number) => {
    if (jettyAt(x, z) !== null) return;
    const deep = groundAt(land, x, z);
    if (deep < 0) feet.puff('water', x, Math.max(deep, afloat(x, z, time)) + 0.02, z, hard, time);
    else if (!housed(x, y + 0.5, z)) {
      const worn = pathAt(x, z) < 1.4 || hallOff(x, z) < 7 || Math.hypot(x - CAMP.x, z - CAMP.z) < 4.5;
      if (snowyAt(x, z, y)) { feet.puff('snow', x, y, z, hard, time); prints.print(x, z, yaw, !right, true, time); }
      else if (y < 1.8) { feet.puff('sand', x, y, z, hard, time); prints.print(x, z, yaw, !right, false, time); }
      else if (slipAt(land, x, z) > 0.3) feet.puff('dust', x, y, z, 0.5 + hard, time); // a wall they slide down
      else if (worn) feet.puff('dust', x, y, z, hard, time); else if (hard > 0.4) feet.puff('grass', x, y + 0.1, z, hard, time);
    }
  };

  /** Whoever was in the picture last time: where, in the water or not, where they left their last ring and when. */
  const wet = new Map<string, { x: number; y: number; z: number; at: number; falls: number; in2: boolean; under: boolean; rx: number; rz: number; since: number }>();
  let ringed = 0, wades = 0;
  const ring = (x: number, z: number, strong: number, at: number) => { ringed = (ringed + 1) % RINGS; lit.uRings.value[ringed]!.set(x, z, at % 3600, strong); };
  /** What whoever moves in the sea leaves on it: a ring every half a metre or so, and a splash where they fall in. Returns how hard each fell in, for who listens. */
  const stirs = (walkers: readonly Walker[], others: readonly Stir[], time: number): Step[] => {
    const splashes: Step[] = [];
    for (const o of others) { ring(o.x, o.z, o.strong, time); if (o.drops) feet.puff('water', o.x, afloat(o.x, o.z, time) + 0.03, o.z, 0.3 + 0.5 * o.strong, time); }
    // The rings there are have to do for everyone who swims near by.
    const apart = Math.max(1, 0.6 * wades); wades = 0;
    for (const key of [...wet.keys()]) if (!walkers.some((w) => w.key === key)) wet.delete(key);
    for (const w of walkers) {
      let p = wet.get(w.key);
      if (!p) { p = { x: w.x, y: w.y, z: w.z, at: time, falls: 0, in2: true, under: false, rx: w.x, rz: w.z, since: time }; wet.set(w.key, p); }
      const dt = Math.max(1e-3, time - p.at), off = Math.hypot(w.x - camera.position.x, w.z - camera.position.z), near2 = off < 60, sea = w.seat === undefined && near2 && groundAt(land, w.x, w.z) < 0.3 ? afloat(w.x, w.z, time) : -99, in2 = w.swims || (w.y < sea - 0.05 && jettyAt(w.x, w.z) === null);
      const under = w.swims && w.y < -1.5, falls = w.air ? Math.max(p.falls * 0.8, (p.y - w.y) / dt) : p.falls;
      // Where it is shallow a hop is a hop: its feet splash, no more.
      const deep = sea - groundAt(land, w.x, w.z), hard = Math.min(1, falls / 9) * smooth(0.5, 2, deep);
      if (in2 && near2 && !p.in2 && falls > 2.5 && hard > 0.05 && dt < 0.3) {
        // Feet first, then all of them, then the sea closes over them and throws up a jet.
        const vx = (w.x - p.x) / dt, vz = (w.z - p.z) / dt;
        for (let i = 0, most = Math.round(4 + 8 * hard); i < most; i++) {
          const jet = deep > 1.5 && i >= most - 2, late = jet ? 0.24 + 0.05 * (most - i) : i * 0.016, by = jet ? 0.15 : 0.5;
          feet.puff(jet ? 'jet' : 'splash', w.x + vx * late * 0.7 + (hash(i, 1, 71) - 0.5) * by, sea + 0.02, w.z + vz * late * 0.7 + (hash(i, 2, 71) - 0.5) * by, 0.45 + hard, time + late);
        }
        for (const [late, strong] of [[0, 1.5], [0.2, 1.1], [0.45, 0.7]] as const) ring(w.x, w.z, strong * (0.4 + 0.6 * hard), time + late);
        splashes.push({ key: w.key, x: w.x, y: 0, z: w.z, yaw: w.yaw, right: true, hard, falls: true });
        p.rx = w.x; p.rz = w.z; p.since = time;
      } else if (in2 && off < 40) {
        wades++;
        // Up again: the water runs off them.
        if (p.under && !under) { ring(w.x, w.z, 0.9, time); feet.puff('water', w.x, sea + 0.15, w.z, 0.5, time); feet.puff('water', w.x, sea + 0.1, w.z, 0.3, time + 0.05); }
        const gone = Math.hypot(w.x - p.rx, w.z - p.rz);
        if (gone > apart * Math.max(0.5, 0.24 * w.speed) || time - p.since > 1.2 * apart) { ring(w.x, w.z, Math.min(0.9, 0.28 + 0.2 * w.speed), time); p.rx = w.x; p.rz = w.z; p.since = time; }
      }
      Object.assign(p, { x: w.x, y: w.y, z: w.z, at: time, falls: w.air ? falls : 0, in2, under });
    }
    // Where all of them are, so that the rest of the sea need not look for any.
    const now = time % 3600, alive = lit.uRings.value.filter((r) => now - r.z < RING_S && now - r.z > -1), at = lit.uRinged.value.set(0, 0, 0);
    for (const r of alive) { at.x += r.x / alive.length; at.y += r.y / alive.length; }
    for (const r of alive) at.z = Math.max(at.z, Math.hypot(r.x - at.x, r.y - at.y) + 2.6);
    return splashes;
  };

  const lampAt = new THREE.Vector3(), spot = new THREE.Vector3();
  const LAMP = new THREE.Color(5.2, 2.9, 1.15), FLAME = new THREE.Color(25, 11.4, 4), EMBERS = new THREE.Color(25, 6.5, 1.6), POD = new THREE.Color(2.6, 1.5, 0.42), MOSS = new THREE.Color(0.55, 2.5, 2.0);
  /** Which fire threw shadows in the last picture: another takes them over once it is nearer by some way, not with every flicker. */
  let threw = '';
  type Fire = { /** The name of one that throws shadows. */ throws?: string; x: number; y: number; z: number; reach: number; colour: THREE.Color; much: number; /** In the hall. */ home: number };
  const fires = (s: Scene): Fire[] => {
    const y = groundAt(land, CAMP.x, CAMP.z), wet = 1 - 0.35 * s.weather.rain;
    const flick = 0.82 + 0.1 * Math.sin(s.time * 11.3) + 0.08 * Math.sin(s.time * 17.9 + 1.3) + 0.07 * Math.sin(s.time * 5.1);
    const at = (x: number, y: number, z: number) => (housed(x, y, z) ? 1 : 0);
    const all: Fire[] = [{ home: 1, x: HALL.x + Math.sin(s.time * 6.1) * 0.05, y: boards + 1.0, z: HALL.z + Math.cos(s.time * 7.3) * 0.05, reach: 24, colour: FLAME, much: 0.72 * flick, throws: 'hall' }, { home: 0, x: CAMP.x + Math.sin(s.time * 7) * 0.05, y: y + 0.95, z: CAMP.z + Math.cos(s.time * 8.3) * 0.05, reach: 27, colour: FLAME, much: flick * wet, throws: 'camp' }];
    // One that somebody lit, each with a flicker of its own, and a red glow when it has burnt down.
    for (const b of ablaze) if (b.burns > 0.02 || b.glows > 0.02) all.push({ home: 0, x: b.x + Math.sin(s.time * 7 + b.x) * 0.05, y: b.y + 0.35 + 0.5 * b.burns, z: b.z + Math.cos(s.time * 8.3 + b.z) * 0.05, reach: mix(5, 24, Math.min(1, 2 * b.burns)), colour: b.burns > 0.05 ? FLAME : EMBERS, much: 0.85 * b.burns * (0.82 + 0.1 * Math.sin(s.time * 10.7 + b.x) + 0.08 * Math.sin(s.time * 18.3 + b.z) + 0.07 * Math.sin(s.time * 4.7 + b.x)) + 0.06 * b.glows, throws: b.burns > 0.2 ? `${b.x}:${b.z}` : '' });
    if (Math.hypot(camera.position.x - over.x, camera.position.z - over.z) < 70) all.push({ home: 0, x: over.x, y: over.y + 0.8, z: over.z, reach: 30, colour: FLAME, much: flick * wet });
    for (const w of s.walkers) {
      if (!w.lamp) continue;
      if (!wayfarers.lampOf(w.key, lampAt)) lampAt.set(w.x, w.y + 0.8, w.z);
      all.push({ x: lampAt.x, y: lampAt.y, z: lampAt.z, reach: 13, colour: LAMP, much: 0.25 + 0.75 * light.night, home: at(lampAt.x, lampAt.y, lampAt.z) });
    }
    if (light.night > 0.02) for (const t of wood.lanterns) if (Math.abs(t.x - camera.position.x) < 40 && Math.abs(t.z - camera.position.z) < 40) all.push({ x: t.x, y: t.y + 3.6 * t.size, z: t.z, reach: 12, colour: POD, much: light.night, home: 0 });
    if (light.night > 0.02) { helmLamp.getWorldPosition(lampAt); all.push({ x: lampAt.x, y: lampAt.y - 0.2, z: lampAt.z, reach: 13, colour: LAMP, much: light.night, home: 0 }); for (const [x, y, z] of HARBOUR_LAMPS) all.push({ x: JETTY.x + x, y: y - 0.3, z: JETTY.z - z, reach: 13, colour: LAMP, much: light.night, home: 0 }); }
    // What grows in the ruin, at the basin and under the arch, slowly brighter and dimmer.
    if (light.night > 0.02 && Math.hypot(RUIN.x - camera.position.x, RUIN.z - camera.position.z) < 60) for (const [out, up, reach, n] of [[0, 1.3, 13, 0], [5.6, 1.8, 9, 2.4]] as const) all.push({ x: RUIN.x - Math.sin(RUIN.turn) * -out, y: RUIN.ground + up, z: RUIN.z - Math.cos(RUIN.turn) * out, reach, colour: MOSS, much: light.night * (0.85 + 0.15 * Math.sin(s.time * 0.7 + n)), home: 0 });
    // The pods in a hart's crown.
    if (light.night > 0.02) for (const h of s.harts) if ((h.crown || h.wears) && Math.abs(h.x - camera.position.x) < 45 && Math.abs(h.z - camera.position.z) < 45) all.push({ x: h.x - Math.sin(h.yaw) * 1.1 * h.size, y: h.y + (h.crown ? 2.6 - 1.4 * h.graze : 1.3) * h.size, z: h.z - Math.cos(h.yaw) * 1.1 * h.size, reach: h.crown ? 9 : 6, colour: POD, much: (h.crown ? 0.8 : 0.55) * light.night, home: 0 });
    const off = (f: Fire) => (Math.hypot(f.x - camera.position.x, f.y - camera.position.y, f.z - camera.position.z) / f.reach) * (f.throws && f.throws === threw ? 0.85 : 1);
    return all.sort((a, b) => off(a) - off(b));
  };

  let blown = Infinity;
  let fallen: readonly Felled[] = [];
  /** How far the grass has lain down around each who sits: some of it around who ducks and waits. */
  const beds = new Map<string, number>();
  const lain = (w: Walker, dt: number) => {
    const old = beds.get(w.key) ?? 0, bed = mix(w.rests ? 1 : w.sneaks && w.speed < 0.4 ? 0.5 : 0, old, Math.exp(-dt * 2.2));
    beds.set(w.key, bed);
    return bed;
  };
  /** Where the grass behind each of them still stands up again: a few metres back at a run, and nowhere a while after they stopped. */
  const tracks = new Map<string, THREE.Vector2>();
  const trackOf = (w: Walker, dt: number) => {
    let t = tracks.get(w.key);
    if (!t) tracks.set(w.key, t = new THREE.Vector2(w.x, w.z));
    const back = Math.exp(-dt * 1.3), x = (t.x - w.x) * back, z = (t.y - w.z) * back, far = Math.hypot(x, z), held = far > 12 ? 0 : Math.min(1, 4.5 / Math.max(far, 1e-3));
    return t.set(w.x + x * held, w.z + z * held);
  };
  /** Of whoever left nothing is kept. */
  const forgets = (walkers: readonly Walker[]) => { if (tracks.size > walkers.length) for (const key of tracks.keys()) if (!walkers.some((w) => w.key === key)) { tracks.delete(key); beds.delete(key); } };
  let drawn = 0, wide = 1, tall = 1, eased = 0, was = 0, spilled = -1, within = 0, deep = 0;
  const nearSpot = new THREE.Vector3(), farSpot = new THREE.Vector3(1e6, 0, 0), farDir = new THREE.Vector3(), nextSpot = new THREE.Vector3(), nextDir = new THREE.Vector3(), ahead = new THREE.Vector3(), tag = new THREE.Vector3();
  /** Whether the last picture had a fire that throws shadows, and where. */
  let burnt = false;
  const hearthAt = new THREE.Vector3();
  /** After a shadow map is drawn: the picture beside its depths is nothing anyone looks at, and a phone's card need not write it out of its own small memory. */
  const onlyDepths = () => { context.invalidateFramebuffer(context.FRAMEBUFFER, [context.COLOR_ATTACHMENT0]); };
  const throwHearth = () => {
    throngs.turn(FIRE);
    hearth?.see(renderer, scene, hearthAt);
    onlyDepths();
    throngs.turn(EYE);
  };
  /** (`looks` has turned the map to where it belongs.) */
  const throwNear = () => {
    renderer.setRenderTarget(near.target);
    renderer.clear(true, true, false);
    // Only those that stand where the map is: of each kind the first ones.
    rigs.near(true); throngs.turn(NEAR);
    renderer.render(scene, near.camera);
    onlyDepths();
    rigs.near(false); throngs.turn(EYE);
  };
  /** Which of the two maps is looked at, how much of the other is done, and whether something has changed since that was begun. */
  let shown = 0, done = 0, stale = false;
  /** Throws the shadows far off onto the map that nobody looks at, from where that was left, `to` so many of its parts. */
  const throwFar = (to: number) => {
    const map = fars[1 - shown]!;
    if (!done) map.aim(nextSpot, nextDir);
    gatherAfar(map.camera, done, to);
    renderer.setRenderTarget(map.target);
    if (!done) renderer.clear(true, true, false);
    throngs.turn(FAR);
    map.camera.layers.disableAll();
    for (; done < to; done++) map.camera.layers.enable(AFAR[done]!);
    renderer.render(scene, map.camera);
    onlyDepths();
    throngs.turn(EYE);
  };

  /** Pixels drawn for one of the page's, at most, along a side. */
  const most = (w: number, h: number) => Math.min(devicePixelRatio || 1, spend.ratio, Math.sqrt(spend.pixels / Math.max(1, w * h)));
  const sized = { w: 1, h: 1, share: 1 };
  const fits = (w: number, h: number, share: number) => {
    const ratio = most(w, h) * Math.sqrt(share);
    wide = Math.max(2, Math.round(w * ratio)); tall = Math.max(2, Math.round(h * ratio));
    renderer.setPixelRatio(1);
    renderer.setSize(wide, tall, false);
    air.size(wide, tall);
    camera.aspect = wide / tall;
    // Upright on a phone one would look through a slit: there it takes in more above and below, for some more at the sides.
    camera.fov = Math.min(74, Math.max(FOV, 2 * Math.atan(Math.tan(23 * Math.PI / 180) / camera.aspect) * 180 / Math.PI));
    camera.updateProjectionMatrix();
  };

  /** The setting the picture goes without just now, to see what it costs. */
  let without: Setting | null = null;
  const goWithout = (what: Setting | null) => {
    if (what === without) return;
    if (what === 'pixels' || without === 'pixels') fits(sized.w, sized.h, sized.share * (what === 'pixels' ? 0.5 : 1));
    if (what === 'smooth' || without === 'smooth') air.samples(what === 'smooth' ? 0 : spend.samples);
    if (what === 'trees' || without === 'trees') {
      inFull = what === 'trees' ? 0 : spend.trees;
      for (const m of [crown.seen, crown.cast]) (m.uniforms['uSpan']!.value as THREE.Vector2).y = inFull;
      for (const m of [crownFar.seen, crownFar.cast]) (m.uniforms['uSpan']!.value as THREE.Vector2).x = inFull;
    }
    without = what;
  };

  /** The fire that throws shadows in this picture, and which of the fires it is; how wide the eye is open. */
  let fire: Fire | undefined, which = -1, open = 1, painted = 0;
  /** Turns the near map to where the eye looks, if the sun throws any shadows now, and finds out what either of them sees. */
  const looks = (throws: boolean) => {
    camera.updateMatrixWorld();
    camera.getWorldDirection(ahead);
    ahead.y = 0;
    ahead.normalize();
    if (throws && !plain) {
      nearSpot.copy(camera.position).addScaledVector(ahead, NEAR_REACH * 0.62);
      nearSpot.y = Math.max(0, groundAt(land, nearSpot.x, nearSpot.z));
      near.aim(nearSpot, light.dir);
    }
    shade.setFromProjectionMatrix(one.multiplyMatrices(near.camera.projectionMatrix, near.camera.matrixWorldInverse));
    frustum.setFromProjectionMatrix(one.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  };
  const sunny = () => light.key.r + light.key.g > 0.004;
  /** Whether any of a ball is to be drawn: for the eye, for the near map, or for that of the fire that threw shadows in the last picture. */
  const sees: Sees = (x, y, z, r) => {
    ball.center.set(x, y, z); ball.radius = r;
    return sunny() && !plain && shade.intersectsSphere(ball) ? 2 : frustum.intersectsSphere(ball) || (fire && Math.hypot(x - fire.x, z - fire.z) < HEARTH_REACH + r) ? 1 : 0;
  };
  /** Draws what was set, all of it or `without` a setting; `afar`: whether the shadows far off are thrown anew, as they are now and then. */
  const paint = (afar: 'always' | 'due' | 'kept') => {
    const hot = without === 'fire' ? undefined : fire;
    lit.uThrows.value = hot ? which : -1;
    (motes.material as THREE.ShaderMaterial).uniforms['uTall']!.value = (snow.material as THREE.ShaderMaterial).uniforms['uTall']!.value = Math.min(wide, tall);
    const throws = sunny() && without !== 'sun';
    looks(throws);
    gather(throws && !plain, hot);
    // (The hall's lamps are not among the fires, but hang by one.)
    lit.uAblaze.value = lit.uFire.value.some((f) => f.y > -99 && frustum.intersectsSphere(ball.set(tag.set(f.x, f.y, f.z), f.w))) || frustum.intersectsSphere(ball.set(tag.set(HALL.x, HALL.ground + 3, HALL.z), HALL.half * 2)) ? 1 : 0;
    for (const g of grass) { g.visible = without !== 'grass'; if (g.visible) g.picks(camera, 1); }
    lit.uShadows.value = throws ? 1 : 0;
    if (throws || hot) { tell(); for (const c of casters) c.mesh.material = c.look.cast; }
    burnt = !!hot;
    if (hot) { hearthAt.set(hot.x, hot.y, hot.z); throwHearth(); }
    if (throws) {
      if (!plain) { throwNear(); lit.uNearAt.value.copy(near.at); }
      spot.copy(camera.position).addScaledVector(ahead, FAR_REACH * 0.55);
      spot.y = 8;
      // What shows too little of where the eye looks now, or another hour's shadows, is not looked at until the other is done.
      const off = spot.distanceTo(farSpot), turned = farDir.dot(light.dir), all = afar === 'always' || off > 40 || turned < 0.999;
      if (afar !== 'kept') {
        if (all) done = 0;
        if (!done && (all || stale || drawn % spend.farEvery === 0 || off > 12 || turned < 0.9998)) { nextSpot.copy(spot); nextDir.copy(light.dir); stale = false; throwFar(all ? AFAR.length : 1); } else if (done) throwFar(done + 1);
        if (done === AFAR.length) {
          done = 0; shown = 1 - shown;
          farSpot.copy(nextSpot); farDir.copy(nextDir);
          lit.uFar.value = fars[shown]!.target.depthTexture; lit.uFarAt.value.copy(fars[shown]!.at);
        }
      }
    } else done = 0;
    if (throws || hot) for (const c of casters) c.mesh.material = c.look.seen;
    tell();
    renderer.setRenderTarget(air.scene);
    renderer.clear(true, true, false);
    renderer.render(scene, camera);
    air.finish(camera, { open, rich: light.rich, dip: camera.position.y < -0.05 ? 1 : 0 }, without ?? '');
  };
  return {
    renderer, camera, light, lit,
    /** The share of its pixels to begin with: on Low no more than the page has, of which a phone's screen has several for one. */
    begins: (w: number, h: number): number => (quality === 'low' ? Math.min(1, 1 / most(w, h) ** 2) : 1),
    /** For a canvas so wide and tall, with a share of the pixels it could have (core/gloampace.ts). */
    size(w: number, h: number, share = 1): void {
      Object.assign(sized, { w, h, share });
      fits(w, h, share);
    },
    /** Has the graphics card make its programs while the page goes on; done once the first picture will not stall it. */
    async warm(): Promise<void> {
      const quick = renderer.extensions.has('KHR_parallel_shader_compile'), made: Promise<unknown>[] = [];
      const make = (what: THREE.Object3D, eye: THREE.Camera) => { if (quick) made.push(renderer.compileAsync(what, eye)); else renderer.compile(what, eye); };
      make(scene, camera);
      air.warm(make);
      for (const c of casters) c.mesh.material = c.look.cast;
      make(scene, camera);
      for (const c of casters) c.mesh.material = c.look.seen;
      // A card that never answers is not waited for: the first picture will tell.
      if (quick) { await Promise.race([Promise.allSettled(made), new Promise((done) => setTimeout(done, 6000))]); return; }
      // Without a graphics card mostly: it does not say when a program is done, and asking would hold up the page for
      // seconds. So it is asked for a mark behind them all instead.
      const mark = context.fenceSync(context.SYNC_GPU_COMMANDS_COMPLETE, 0);
      context.flush();
      for (let i = 0; mark && i < 400 && context.getSyncParameter(mark, context.SYNC_STATUS) !== context.SIGNALED && !context.isContextLost(); i++) await new Promise((done) => setTimeout(done, 60));
      context.deleteSync(mark);
    },
    /** One picture. The camera is where it was put before. */
    /** Draws it, and tells which feet came down since the last time. */
    draw(s: Scene): readonly Movement[] {
      renderer.info.reset();
      lightAt(s.hour, s.weather, light);
      looks(sunny());
      lays(s);
      float(s);
      // The harts before whoever rides them.
      fauna.set(s, camera.position, s.time, s.weather.wind, light.night, sees);
      const steps = wayfarers.draw(s.walkers, s.time, s.follows ?? '', camera.position, sees, s.fells ? felling.coming() : [], s.harts);
      rigs.sends();
      for (const f of steps) if (!('gear' in f)) lands(f, s.time);
      const splashes = stirs(s.walkers, s.mere?.stirs ?? [], s.time);
      fallen = s.fells ? felling.draw(s.fells, s.now ?? 0, s.time) : [];
      scene.updateMatrixWorld();
      lit.uTime.value = s.time % 3600;
      lit.uEye.value.copy(camera.position);
      const who = s.walkers.find((w) => w.key === s.follows);
      // (Up on a hart it is their head, or the hart under them would melt away.)
      if (who) lit.uWho.value.set(who.x, who.y + (who.rides ? 2.7 : 1), who.z); else lit.uWho.value.copy(camera.position);
      lit.uWind.value.set(WIND.x, WIND.z, s.weather.wind);
      const blows = s.weather.wind * Math.min(0.2, Math.max(0, s.time - blown)), b = lit.uBlown.value;
      b.set(b.x + WIND.x * blows, b.y + WIND.z * blows, b.z + WIND.x * blows * (1 - light.night), b.w + WIND.z * blows * (1 - light.night)); blown = s.time;
      lit.uDir.value.copy(light.dir); lit.uSun.value.copy(light.sun); lit.uMoon.value.copy(light.moon);
      lit.uKey.value.copy(light.key); lit.uUp.value.copy(light.up); lit.uRim.value.copy(light.rim); lit.uGlow.value.copy(light.glow); lit.uShade.value.copy(light.shade);
      lit.uNight.value = light.night; lit.uCloud.value = s.weather.cloud; lit.uWet.value = Math.min(1, s.weather.rain * 1.6); lit.uFlash.value = s.flash; lit.uLights.value = s.lights;
      // Over the plains the thick air of a low sun (gloamsky.ts) is thinner: it is dry there, and the grass stays gold.
      const dry = 0.0016 * plainAt(camera.position.x, camera.position.z) * smooth(0.5, 0.15, light.sun.y) * smooth(-0.1, 0.02, light.sun.y) * (1 - light.night) * (1 - s.weather.cloud);
      lit.uHaze.value.set(light.haze - dry, light.mist, light.mistTop, 5 + 5 * s.weather.mist);
      // So many of its tall pines around the eye, and it is in the old wood.
      let pines = 0;
      for (const t of wood.pines) { const dx = t.x - camera.position.x, dz = t.z - camera.position.z, square = dx * dx + dz * dz; if (square < 34 * 34) pines += 1 - Math.sqrt(square) / 34; }
      deep = mix(smooth(0.8, 3.6, pines), deep, drawn ? Math.exp(-Math.min(1, Math.max(0, s.time - was)) * 0.7) : 0);
      lit.uWood.value = deep;
      flames.burn.value = beacon.burn.value = 1 - 0.35 * s.weather.rain;
      const burning = fires(s);
      for (let i = 0; i < FIRES; i++) {
        const f = burning[i];
        if (f) { lit.uFire.value[i]!.set(f.x, f.y, f.z, f.reach); lit.uFireCol.value[i]!.copy(f.colour).multiplyScalar(f.much); lit.uFireIn.value[i] = f.home; } else { lit.uFire.value[i]!.set(0, -999, 0, 1); lit.uFireCol.value[i]!.setRGB(0, 0, 0); }
      }
      // Its shadows are cast anew every picture, as it flickers, as long as one is near enough to see them.
      which = burning.findIndex((f) => f.throws);
      const one = burning[which], thrown = !!hearth && !!one && which < FIRES && Math.hypot(one.x - camera.position.x, one.z - camera.position.z) < 60;
      fire = thrown ? one : undefined;
      threw = one?.throws ?? '';
      const gone = drawn ? Math.min(1, Math.max(0, s.time - was)) : 60, home = housed(camera.position.x, camera.position.y, camera.position.z) ? 1 : 0;
      if (one && one.home !== spilled) { spilled = one.home; lit.uSpill.value = 0; }
      lit.uSpill.value = mix(1, lit.uSpill.value, Math.exp(-gone * 1.4));
      const wading = [...s.walkers].sort((a, b) => Math.hypot(a.x - camera.position.x, a.z - camera.position.z) - Math.hypot(b.x - camera.position.x, b.z - camera.position.z));
      // All of them leave a track, also while others are nearer to the eye.
      wading.forEach((w, i) => { const bed = lain(w, gone), track = trackOf(w, gone); if (i < FEET) { lit.uFeet.value[i]!.set(w.x, w.y, w.z, w.air ? 0.2 : 1 + bed); lit.uTrack.value[i]!.copy(track); } });
      for (let i = wading.length; i < FEET; i++) lit.uFeet.value[i]!.set(0, -999, 0, 0);
      forgets(s.walkers);
      // What its shader would make nothing of is not drawn: each of these says there when it is seen, and how far.
      const wetness = lit.uWet.value;
      flutters.visible = light.night < 0.4 && wetness < 0.15 && nears(wood.blooms, 48); darts.visible = light.night < 0.3 && wetness < 0.1 && nears(reeds, 38);
      streaks.visible = s.weather.wind > 0.1; feet.mesh.visible = feet.flies(s.time); prints.mesh.visible = prints.lasts(s.time);
      rain.visible = s.weather.rain > 0.02;
      ((rain.material as THREE.ShaderMaterial).uniforms['uRain']!).value = s.weather.rain;
      snow.visible = camera.position.y > SNOW - 26;
      const m = (motes.material as THREE.ShaderMaterial).uniforms, f = (snow.material as THREE.ShaderMaterial).uniforms;
      f['uSnow']!.value = 0.5 + 0.56 * Math.min(1, s.weather.rain * 1.4);
      m['uRain']!.value = s.weather.rain;

      // The eye opens under the crowns, a little at a time, and the light beyond them is blinding for a moment.
      const dim = shelter.crowns(camera.position.x, camera.position.z);
      eased = mix(dim, eased, Math.exp(-gone * 1.1));
      within = mix(home, within, Math.exp(-gone * 1.3));
      was = s.time;
      // In the hall it is as dark by day as by night, but for the fire.
      open = mix(light.open * (1 + 0.45 * eased), 1.25, within);
      const from = performance.now();
      paint('due');
      painted = performance.now() - from;
      drawn++;
      return splashes.length ? [...steps, ...splashes] : steps;
    },
    /** Where a spot is on the picture, 0 to 1 from its upper left, and how far away; null behind the eye. */
    project(x: number, y: number, z: number): { x: number; y: number; far: number } | null {
      const d = tag.set(x, y, z).distanceTo(camera.position);
      tag.project(camera);
      return tag.z > 1 || tag.z < -1 ? null : { x: tag.x * 0.5 + 0.5, y: 0.5 - tag.y * 0.5, far: d };
    },
    /** The same for the spot over a wayfarer's head, where it is now: sat down it is lower, and beside where they stand. */
    above(w: Walker): { x: number; y: number; far: number } | null { return wayfarers.headOf(w.key, lampAt) ? this.project(lampAt.x, lampAt.y + 0.42, lampAt.z) : this.project(w.x, w.y + 2, w.z); },
    /** Whether somebody's figure sits, told to or by itself, as it does by a fire after a while. */
    rests: (key: string): boolean => wayfarers.rests(key),
    /** What was struck, began to tip or came down in the last picture. */
    felled: (): readonly Felled[] => fallen,
    /** Times the parts of a picture on this card, one at a time: what the last picture had, and each right after another one. (The far shadows are not thrown anew for every picture, as the rest is.) */
    gauge: (): Gauge => {
      const into = () => { renderer.setRenderTarget(air.scene); renderer.clear(true, true, false); renderer.render(scene, camera); };
      const cast = (go: () => void) => () => { for (const c of casters) c.mesh.material = c.look.cast; go(); for (const c of casters) c.mesh.material = c.look.seen; }, sunny = lit.uShadows.value > 0;
      const shadows: Part[] = [...(sunny && !plain ? [['near', cast(throwNear)] as const] : []), ...(sunny ? [['far', cast(() => { stale ||= done > 0; done = 0; nextSpot.copy(farSpot); nextDir.copy(farDir); throwFar(AFAR.length); done = 0; })] as const] : []), ...(burnt ? [['fire', cast(throwHearth)] as const] : [])];
      const kinds = { ground: ground.squares, grass, trees: flocks.map((f) => f.mesh), sea: [sea], sky: [sky] }, known = new Set<THREE.Object3D>(Object.values(kinds).flat());
      const only = (these: (o: THREE.Object3D) => boolean) => () => { const hid = scene.children.filter((o) => o.visible && !these(o)); for (const o of hid) o.visible = false; into(); for (const o of hid) o.visible = true; };
      const weighed = [...Object.entries(kinds).map(([name, meshes]): Part => { const these = new Set<THREE.Object3D>(meshes); return [name, only((o) => these.has(o))]; }), ['rest', only((o) => !known.has(o))] as const];
      // And once more with all but one pixel cut off: what is left is the price of its corners and its calls. (The sky has none to speak of.)
      const cut = (go: () => void) => () => { const t = air.scene; t.scissorTest = true; t.scissor.set(0, 0, 1, 1); go(); t.scissorTest = false; t.scissor.set(0, 0, wide, tall); };
      return createGauge(renderer, [['nothing', () => {}], ...shadows, ['scene', into], ...weighed, ...weighed.filter(([name]) => name !== 'sky').map(([name, go]): Part => [`${name}_shape`, cut(go)]), ...air.steps]);
    },
    /** Finds out what each of its settings costs, as far as it has them where the eye is now. */
    measure: (): Measure => createMeasure(renderer, [
      'pixels', 'grass', 'trees', ...(burnt ? ['fire'] as const : []), ...(lit.uShadows.value > 0 ? ['sun'] as const : []), 'haze', ...(spend.samples ? ['smooth'] as const : []),
      ...(spend.bloom ? ['bloom'] as const : []), ...(spend.folds ? ['folds'] as const : []), ...(spend.lens ? ['soft'] as const : []),
    ], (what, afar) => { goWithout(what); paint(afar ? 'always' : 'kept'); }, spend.farEvery),
    /** How long the page was at it to tell the card what to draw, in the last picture: where the card is behind, it waits for it in there. */
    painted: () => painted,
    triangles: () => renderer.info.render.triangles,
    calls: () => renderer.info.render.calls,
    dispose(): void {
      scene.traverse((o) => { if (o instanceof THREE.Mesh || o instanceof THREE.Points) { o.geometry.dispose(); for (const mat of Array.isArray(o.material) ? o.material : [o.material]) mat.dispose(); } });
      wayfarers.dispose();
      for (const l of [felled, solid, mossed, shell, shine]) { l.seen.dispose(); l.cast.dispose(); }
      ground.cast.dispose();
      for (const s of spare) s.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
export type View = NonNullable<ReturnType<typeof createView>>;

/** The stones on the tor, one gone from the ring toward the camp: the way in. */
export function ringStones(): Thing[] {
  const out: Thing[] = [];
  for (let i = 0; i < 11; i++) {
    if (i === 6) continue;
    const a = (i / 11) * Math.PI * 2 + 0.18, r = 12.5 + hash(i, 3, 70) * 1.2;
    out.push({ x: TOR.x + Math.cos(a) * r, y: 0, z: TOR.z + Math.sin(a) * r, size: 0.78 + hash(i, 4, 70) * 0.5, turn: -a + (hash(i, 5, 70) - 0.5) * 0.5, kind: i % 3 });
  }
  return out;
}
/** Where one sits down who stands at a spot: by a fire somebody lit, on the log by the camp's that is near, or on the ground around it, or on the hall's boards by its hearth. */
function restBy(land: Land, x: number, y: number, z: number, taken: (x: number, z: number) => boolean, fires: readonly { x: number; z: number }[]): Rest | null {
  const camp = Math.hypot(x - CAMP.x, z - CAMP.z), hall = Math.hypot(x - HALL.x, z - HALL.z), facing = (px: number, pz: number, o: { x: number; z: number }) => Math.atan2(px - o.x, pz - o.z);
  if (hall < 2.6 && Math.abs(y - HALL.ground - HALL.floor) < 0.4) { const r = Math.max(hall, 1.55), px = HALL.x + ((x - HALL.x) / hall) * r, pz = HALL.z + ((z - HALL.z) / hall) * r; return taken(px, pz) ? null : { x: px, y, z: pz, yaw: facing(px, pz, HALL), high: 0.03 }; }
  for (const f of fires) {
    const far = Math.hypot(x - f.x, z - f.z), r = Math.max(far, 1.5), px = f.x + ((x - f.x) / Math.max(far, 1e-3)) * r, pz = f.z + ((z - f.z) / Math.max(far, 1e-3)) * r;
    if (far < 3.4 && Math.abs(y - groundAt(land, x, z)) < 0.3 && !housed(x, y + 1, z) && !taken(px, pz)) return { x: px, y: groundAt(land, px, pz), z: pz, yaw: facing(px, pz, f), high: 0.03 };
  }
  if (camp > 4.6) return null;
  let best: Rest | null = null, near = 1.35;
  for (const s of campPlaces()) if (s.what === 'seat') for (const u of [-0.55, 0.12]) {
    // Along the log, whose front is to the fire.
    const px = s.x + Math.cos(s.turn) * u, pz = s.z - Math.sin(s.turn) * u, d = Math.hypot(px - x, pz - z);
    if (d < near && !taken(px, pz)) { near = d; best = { x: px, y: groundAt(land, px, pz), z: pz, yaw: s.turn, high: 0.45 }; }
  }
  if (best || camp > 3.4 || taken(x, z)) return best;
  const r = Math.max(camp, 1.7), px = CAMP.x + ((x - CAMP.x) / camp) * r, pz = CAMP.z + ((z - CAMP.z) / camp) * r;
  return { x: px, y: groundAt(land, px, pz), z: pz, yaw: facing(px, pz, CAMP), high: 0.03 };
}
/** The place on a trunk that lies there next to whoever stands before it, on their side of it. */
function perchBy(perches: readonly Perch[], x: number, y: number, z: number, taken: (x: number, z: number) => boolean): Rest | null {
  let best: Perch | null = null, near = 1.4;
  for (const p of perches) {
    const dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz);
    if (d < near && Math.abs(p.y - y) < 0.6 && -dx * Math.sin(p.yaw) - dz * Math.cos(p.yaw) > 0 && !taken(p.x, p.z)) { near = d; best = p; }
  }
  return best && { ...best, own: true };
}
/** What stands at the camp: the shelter's open side and the seats face the fire, and the west beyond it is left free. */
export const campPlaces = () => [
  { what: 'hearth', x: CAMP.x, z: CAMP.z, turn: 0, r: 0.75 },
  { what: 'seat', x: CAMP.x + 2.3, z: CAMP.z + 1.5, turn: 0.99, r: 0.45 },
  { what: 'seat', x: CAMP.x + 0.4, z: CAMP.z - 2.8, turn: 3, r: 0.45 },
  { what: 'shelter', x: CAMP.x + 6.6, z: CAMP.z - 2.4, turn: 1.25, r: 0 },
] as const;
