// GLOAM as it is seen: the land with everything on it, the wayfarers, the fire, drawn from the sun first, for the
// shadows, then from the eye, then through the air (client/gloamair.ts). It knows nothing of keys or friends: it is told
// where everyone is and what hour it is (client/gloam.ts).
import * as THREE from 'three';
import { CAMP, HALL, JETTY, ROOF, STACKS, TOR, WRECK, groundAt, hallOff, hash, housed, jettyAt, mix, pathAt, snowyAt, type Land, type Thing, type Weather, type Wood } from '../core/gloam';
import { WIND, swellAt, windOver, type Ship } from '../core/gloamboat';
import { createAir, type AirOptions } from './gloamair';
import { fallMesh, flameMesh, grassMesh, landMesh, moteMesh, printMesh, puffMesh, rainMesh, seaMesh, skyMesh, smokeMesh, streakMesh } from './gloamland';
import { FEET, FIRES, bare, fireMap, landTexture, litUniforms, modelLook, noiseTexture, shadowMap, shelterMap, type Look } from './gloamlight';
import { BEAST_SKINS, growBeasts } from './gloambeasts';
import { faunaMesh, flutterMesh, type Hare, type Hart } from './gloamfauna';
import { HARBOUR_LAMPS, HARBOUR_SKINS, growBoat, growHarbour } from './gloamharbour';
import { SHORE_SKINS, growShore } from './gloamshore';
import { FLORA_SKINS, growFlora } from './gloamflora';
import { HALL_SKINS, HUNG_AT, growHall } from './gloamhall';
import { HAND, THING_SKINS, growModels } from './gloammodels';
import { PALETTE, skinTexture } from './gloamskins';
import { daylight, lightAt } from './gloamsky';
import type { Model, Tree } from './gloamtypes';

export type Quality = 'high' | 'medium' | 'low' | 'bare';
/** What each quality spends. `pixels`: the most drawn; `near`, `far`: the shadow maps' sizes; `grass`: tufts, and how wide. */
const SPEND: Record<Quality, AirOptions & { pixels: number; ratio: number; near: number; far: number; grass: readonly [number, number]; /** Trees are drawn in full this far, and what is low at all. */ trees: number; low: number; /** The fire's shadow map, a way; 0: it throws none. */ hearth: number; rain: number; motes: number; farEvery: number }> = {
  high: { pixels: 2_300_000, ratio: 1.5, samples: 4, steps: 28, share: 0.5, bloom: 6, folds: 14, lens: true, near: 2048, far: 2048, grass: [52_000, 76], trees: 80, low: 130, hearth: 512, rain: 2600, motes: 900, farEvery: 6 },
  medium: { pixels: 1_250_000, ratio: 1.25, samples: 4, steps: 20, share: 0.4, bloom: 5, folds: 10, lens: true, near: 1536, far: 1024, grass: [28_000, 60], trees: 56, low: 90, hearth: 384, rain: 1500, motes: 560, farEvery: 10 },
  low: { pixels: 560_000, ratio: 1, samples: 0, steps: 13, share: 0.34, bloom: 4, folds: 0, lens: false, near: 1024, far: 1024, grass: [9_000, 40], trees: 34, low: 55, hearth: 0, rain: 700, motes: 300, farEvery: 16 },
  // Without a GPU, a test's machine mostly: everything is there, as little of it as will do.
  bare: { pixels: 110_000, ratio: 1, samples: 0, steps: 7, share: 0.25, bloom: 3, folds: 0, lens: false, near: 512, far: 512, grass: [700, 30], trees: 12, low: 24, hearth: 0, rain: 150, motes: 40, farEvery: 40 },
};
const NEAR_REACH = 32, FAR_REACH = 150;

/** A wayfarer as drawn. `way`: metres walked so far, which moves the legs. */
export type Walker = { key: string; x: number; y: number; z: number; yaw: number; speed: number; way: number; lamp: boolean; air: boolean; swims: boolean; colour: THREE.Color; /** Which seat of the boat: its first stands at the helm. */ seat?: number };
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
  ship: Pick<Ship, 'x' | 'z' | 'yaw' | 'v' | 'set' | 'rudder'>;
  /** Whom the eye follows: the key of one of them. */
  follows?: string;
};

/** What is worked out once for the island, and outlives a view: when the graphics card drops the picture, none of it is made again. */
export type Isle = { land: Land; wood: Wood } & Awaited<ReturnType<typeof grow>>;
async function grow(land: Land, wood: Wood) {
  // In slices, so that the page goes on meanwhile.
  const rest = () => new Promise((done) => setTimeout(done));
  const skins = await skinTexture(rest, FLORA_SKINS, THING_SKINS, HALL_SKINS, BEAST_SKINS, HARBOUR_SKINS, SHORE_SKINS);
  await rest();
  const shelter = shelterMap(land, wood);
  await rest();
  const models = growModels();
  await rest();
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
  const noise = noiseTexture();
  await rest();
  return { skins, shelter, models, flora, beasts, harbour, boat, shore, hall, noise, heights: landTexture(land) };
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

  const { land, wood, noise, heights, shelter, skins, models, flora, beasts, harbour, boat, shore, hall } = isle, lit = litUniforms(noise, heights, shelter.texture, skins);
  const soft = spend.samples > 0, plain = quality === 'bare';
  const near = shadowMap(spend.near, NEAR_REACH, 1), far = shadowMap(spend.far, FAR_REACH, 2);
  lit.uNear.value = near.target.depthTexture;
  lit.uFar.value = far.target.depthTexture;
  const hearth = spend.hearth ? fireMap(spend.hearth, 26) : null;
  if (hearth) { lit.uFireSees.value = hearth.target.depthTexture; lit.uFireAt.value = hearth.at; }
  // Made at once, not when first drawn into: a shader that is handed a map which is not there yet draws nothing at all.
  for (const map of [near, far, hearth]) if (map) renderer.initRenderTarget(map.target);
  const air = createAir(renderer, lit, spend, plain);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(58, 1, 0.12, 2400);
  scene.matrixWorldAutoUpdate = true;

  const light = daylight();
  /** What throws a shadow, with what it wears for the eye and for the sun. */
  const casters: { mesh: THREE.Mesh; look: Look }[] = [];
  /** Layer 1 is what throws shadows close by, 2 what throws them afar, where nothing that moves is worth it. */
  const casts = (mesh: THREE.Mesh, look: Look, still = false) => { if (plain) { bare(look.seen); bare(look.cast); } mesh.layers.enable(1); if (still) mesh.layers.enable(2); casters.push({ mesh, look }); };
  const spare: { dispose(): void }[] = [noise, heights, shelter.texture, skins, near, far, air, ...(hearth ? [hearth] : [])];

  const ground = landMesh(land, lit, PALETTE, spend.grass[1]);
  for (const s of ground.squares) casts(s, ground, true);
  const sea = seaMesh(lit, plain), rain = rainMesh(spend.rain, lit), motes = moteMesh(spend.motes, lit), sky = skyMesh(lit);
  scene.add(...ground.squares, sea, rain, motes, sky, streakMesh(quality === 'high' ? 9 : 6, lit), fallMesh(spend.motes >> 1, lit));
  // Three kinds of tuft; the last is the dry one, with its seeds.
  flora.grass.forEach((tuft, i) => { scene.add(grassMesh(tuft, Math.round(spend.grass[0] * [0.5, 0.36, 0.14][i]!), spend.grass[1], 60 + i * 7, i === 2, soft, lit, PALETTE)); });

  const solid = modelLook(lit, { way: 0.9, soft }), leaf = { sways: true, soft } as const;
  const crown = modelLook(lit, { ...leaf, way: 2.4, upTo: spend.trees }), crownFar = modelLook(lit, { ...leaf, from: spend.trees }), low = modelLook(lit, { ...leaf, way: 1.2, upTo: spend.low });
  // What marks a way is seen from afar.
  const marks = modelLook(lit, { ...leaf, way: 0.9 });
  const one = new THREE.Matrix4(), turn = new THREE.Quaternion(), tilt = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), along = new THREE.Vector3(0, 0, 1), at = new THREE.Vector3(), size = new THREE.Vector3();
  /** All of one kind: every picture takes those it shows, so many hundred trees are a few calls to the graphics card. */
  type Herd = { things: { x: number; y: number; z: number; r: number; m: THREE.Matrix4 }[]; near: THREE.InstancedMesh; far: THREE.InstancedMesh | null; to: number; throws: number };
  const herds: Herd[] = [];
  /** `sink`: how deep it stands, `to`: how far it is drawn, `throws`: how far off its shadow may still fall into the picture. */
  const scatter = (all: readonly Thing[], kinds: readonly (Model | Tree)[], looks: { near: Look; far?: Look }, g: { sink: number; to?: number; throws?: number }) => {
    kinds.forEach((what, kind) => {
      const list = all.filter((t) => t.kind % kinds.length === kind);
      if (!list.length) return;
      const tree = 'near' in what ? what : null, model = tree ? tree.near : what as Model, throws = g.throws ?? 0;
      model.computeBoundingSphere();
      const ball = model.boundingSphere!, tall = ball.center.y + ball.radius;
      const things = list.map((t) => ({ x: t.x, y: t.y + ball.center.y * t.size, z: t.z, r: Math.max(ball.radius + Math.hypot(ball.center.x, ball.center.z), tall * 0.5) * t.size, m: new THREE.Matrix4().compose(at.set(t.x, t.y - g.sink * t.size, t.z), turn.setFromAxisAngle(up, t.turn).multiply(tilt.setFromAxisAngle(along, t.lean ?? 0)), size.setScalar(t.size)) }));
      const make = (shape: Model, look: Look, still: boolean) => {
        const mesh = new THREE.InstancedMesh(shape, look.seen, things.length);
        mesh.frustumCulled = false;
        if (still) { things.forEach((t, i) => { mesh.setMatrixAt(i, t.m); }); mesh.layers.set(2); casters.push({ mesh, look }); } else { mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.count = 0; if (throws) casts(mesh, look); }
        scene.add(mesh);
        spare.push(mesh);
        return mesh;
      };
      if (throws) make(tree ? tree.far : model, looks.far ?? looks.near, true);
      herds.push({ things, near: make(model, looks.near, false), far: tree && looks.far ? make(tree.far, looks.far, false) : null, to: g.to ?? Infinity, throws });
    });
  };
  const trees = { near: crown, far: crownFar };
  scatter(wood.spires, flora.spires, trees, { sink: 0.15, throws: 26 });
  scatter(wood.pines, flora.pines, trees, { sink: 0.15, throws: 34 });
  scatter(wood.giants, flora.giants, { near: solid }, { sink: 0.12, throws: 12 });
  scatter(wood.under, flora.under, { near: low }, { sink: 0.03, to: spend.low });
  scatter(wood.broads, flora.broads, trees, { sink: 0.15, throws: 22 });
  scatter(wood.lanterns, flora.lanterns, trees, { sink: 0.12, throws: 16 });
  scatter(wood.shrubs, flora.shrubs, trees, { sink: 0.05, throws: 6 });
  scatter(wood.ferns, flora.ferns, { near: low }, { sink: 0.03, to: spend.low });
  scatter(wood.blooms, flora.blooms, { near: low }, { sink: 0.03, to: spend.low });
  scatter(wood.drift, shore.drift, { near: solid }, { sink: 0.1, throws: 6 });
  scatter(wood.weed, shore.weed, { near: low }, { sink: 0.02, to: spend.low });
  scatter(wood.bits, shore.bits, { near: low }, { sink: 0.01, to: spend.low * 0.6 });
  scatter(wood.reeds, shore.reeds, { near: low }, { sink: 0, to: spend.low * 1.6, throws: 3 });
  scatter(wood.cairns, shore.cairns, { near: marks }, { sink: 0.14, throws: 6 });
  scatter(STACKS.map((s) => ({ ...s, y: 0 })), shore.stacks, { near: solid }, { sink: 0, throws: 30 });
  scatter([{ ...WRECK, y: groundAt(land, WRECK.x, WRECK.z), kind: 0, size: 1, lean: Math.atan2(groundAt(land, WRECK.x + Math.cos(WRECK.turn) * 4, WRECK.z - Math.sin(WRECK.turn) * 4) - groundAt(land, WRECK.x - Math.cos(WRECK.turn) * 4, WRECK.z + Math.sin(WRECK.turn) * 4), 8) }], [shore.wreck], { near: solid }, { sink: 0.1, throws: 8 });
  scatter(wood.rocks, models.rocks, { near: solid }, { sink: 0.06, throws: 6 });
  scatter(wood.crags, models.crags, { near: solid }, { sink: 0.35, throws: 16 });
  scatter(wood.logs, models.logs, { near: solid }, { sink: 0.05, throws: 6 });
  const frustum = new THREE.Frustum(), ball = new THREE.Sphere();
  /** Takes from every herd what the eye sees, and what is close enough to throw a shadow into it. */
  const gather = () => {
    frustum.setFromProjectionMatrix(one.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const ex = camera.position.x, ez = camera.position.z;
    for (const h of herds) {
      let n = 0, f = 0;
      for (const t of h.things) {
        const off = Math.hypot(t.x - ex, t.z - ez);
        if (off > h.to) continue;
        ball.center.set(t.x, t.y, t.z);
        ball.radius = t.r + (off < NEAR_REACH ? Math.min(4, h.throws) : 0);
        let seen = frustum.intersectsSphere(ball);
        // Out of sight, but its shadow may not be: looked for along it, as far as it falls.
        if (!seen && h.throws && off < 130) for (let far = t.r * 1.6, long = Math.min(110, (t.r * 2) / light.dir.y); !seen && far < long; far += t.r * 1.6) {
          ball.center.set(t.x - light.dir.x * far, t.y - light.dir.y * far, t.z - light.dir.z * far);
          seen = frustum.intersectsSphere(ball);
        }
        if (!seen) continue;
        if (!h.far || off < spend.trees) t.m.toArray(h.near.instanceMatrix.array, 16 * n++);
        if (h.far && off > spend.trees - 7) t.m.toArray(h.far.instanceMatrix.array, 16 * f++);
      }
      for (const [mesh, count] of [[h.near, n], [h.far, f]] as const) if (mesh) { mesh.count = count; mesh.visible = count > 0; mesh.instanceMatrix.clearUpdateRanges(); mesh.instanceMatrix.addUpdateRange(0, count * 16); mesh.instanceMatrix.needsUpdate = count > 0; }
    }
  };
  const stand = (model: Model, x: number, z: number, yaw: number, sink = 0.05, scale = 1) => {
    const mesh = new THREE.Mesh(model, solid.seen);
    mesh.position.set(x, groundAt(land, x, z) - sink, z);
    mesh.rotation.y = yaw;
    mesh.scale.setScalar(scale);
    scene.add(mesh);
    casts(mesh, solid, true);
    return mesh;
  };
  for (const s of ringStones()) stand(models.stones[s.kind % models.stones.length]!, s.x, s.z, s.turn, 0.1, s.size);
  for (const p of campPlaces()) stand(models[p.what], p.x, p.z, p.turn);
  const flames = flameMesh(lit);
  flames.mesh.position.set(CAMP.x, groundAt(land, CAMP.x, CAMP.z) + 0.12, CAMP.z);
  // The hall, a fire of its own in it, whose smoke leaves by the hole in the roof.
  const indoors = flameMesh(lit, 0.12), boards = HALL.ground + HALL.floor;
  const shell = modelLook(lit, { soft }), shine = modelLook(lit, { soft, glow: { value: 0.55 } });
  for (const [model, look] of [[hall.shell, shell], [hall.things, solid], [hall.lamps, shine]] as const) {
    const mesh = new THREE.Mesh(model, look.seen);
    mesh.position.set(HALL.x, boards, HALL.z);
    scene.add(mesh);
    casts(mesh, look, look === shell);
  }
  indoors.burn.value = 0.9;
  HUNG_AT.forEach(([x, y, z], i) => lit.uHung.value[i]!.set(HALL.x + x, boards + y, HALL.z + z));
  indoors.mesh.position.set(HALL.x, boards + 0.2, HALL.z);
  scene.add(flames.mesh, smokeMesh(26, flames.mesh.position, 7, lit), indoors.mesh, smokeMesh(18, new THREE.Vector3(HALL.x, boards + ROOF.at(-1)![1] - 0.3, HALL.z), 6, lit));

  for (const [model, look] of [[harbour.jetty, shell], [harbour.gear, solid], [harbour.lamps, shine]] as const) {
    const mesh = new THREE.Mesh(model, look.seen);
    // Modelled with the boat on its other side.
    mesh.position.set(JETTY.x, 0, JETTY.z); mesh.scale.z = -1;
    scene.add(mesh);
    casts(mesh, look, look === shell);
  }
  // The boat: hull, mast and what hangs on them, around their joints.
  const ship = new THREE.Group(), B = boat.joints, belly = new THREE.Vector2(), cloth = modelLook(lit, { soft, bellies: { value: belly } });
  const hang = (model: Model, look: Look, at: readonly [number, number, number]) => { const m = new THREE.Mesh(model, look.seen); m.position.set(...at); ship.add(m); casts(m, look); return m; };
  hang(boat.hull, solid, [0, 0, 0]); hang(boat.mast, solid, B.mast);
  const set = hang(boat.sail, cloth, B.sail), furled = hang(boat.furled, solid, B.sail), rudder = hang(boat.rudder, solid, B.rudder), helmLamp = hang(boat.lamp, shine, B.lamp);
  ship.rotation.order = 'YXZ';
  scene.add(ship);
  let sprayed = 0;
  /** Puts it on the swell, turned, leaning, its sail to the wind. */
  const float = (s: Scene) => {
    const b = s.ship, wind = s.weather.wind, t = s.time % 3600, c = Math.cos(b.yaw), n = Math.sin(b.yaw);
    const swell = (x: number, z: number) => { const wx = b.x + x * c + z * n, wz = b.z - x * n + z * c; return swellAt(wx, wz, t, wind, groundAt(land, wx, wz)); };
    const bow = swell(0, -3), stern = swell(0, 3), left = swell(-1.2, 0), right = swell(1.2, 0), over = windOver(b.yaw);
    ship.position.set(b.x, (bow + stern + left + right) / 4 + 0.03 * Math.sin(t * 1.3), b.z);
    ship.rotation.set((bow - stern) / 6 * 0.9 + 0.012 * Math.sin(t * 0.9) + 0.012 * Math.max(0, b.v), b.yaw, (right - left) / 2.4 * 0.7 + 0.02 * Math.sin(t * 1.1 + 1) + b.set * (0.05 + 0.22 * wind) * Math.sin(over));
    // Halfway between the bow and the wind; it bellies as far as the wind fills it.
    set.visible = b.set > 0.02; furled.visible = !set.visible;
    set.scale.y = 0.12 + 0.88 * b.set;
    set.rotation.y = Math.max(-1.1, Math.min(1.1, over / 2));
    const full = Math.max(0, Math.cos(over - set.rotation.y));
    belly.set(b.set * full * (0.25 + 0.55 * wind), 0.03 + (1 - full) * 0.12 + 0.05 * wind);
    rudder.rotation.y = b.rudder * 0.6;
    helmLamp.rotation.set(-ship.rotation.x + 0.06 * Math.sin(t * 1.7), 0, -ship.rotation.z + 0.08 * Math.sin(t * 1.4));
    ship.updateMatrixWorld();
    lit.uShip.value.set(b.x, b.z, c, n); lit.uShipGoes.value.set(b.v, 1);
    if (b.v > 1.8 && s.time - sprayed > 0.11) {
      sprayed = s.time;
      const side = Math.random() < 0.5 ? -0.55 : 0.55, x = b.x + side * c - 3.1 * n, z = b.z - side * n - 3.1 * c;
      feet.puff('water', x, ship.position.y + 0.12, z, Math.min(1, b.v / 7), s.time);
    }
  };
  const feet = puffMesh(lit);
  const prints = printMesh(lit);
  scene.add(feet.mesh, prints.mesh);
  const fauna = faunaMesh(beasts, land, solid, (mesh, look) => { scene.add(mesh); casts(mesh, look); });
  scene.add(flutterMesh(wood.blooms, quality === 'bare' ? 0 : spend.motes >> 1, lit));
  spare.push(fauna);
  if (plain) { scene.traverse((o) => { if (o instanceof THREE.Mesh || o instanceof THREE.Points) bare(o.material); }); for (const c of casters) bare(c.look.cast); }

  // The wayfarers: a body, a head, two arms, two legs and a lamp each, around their joints.
  const F = models.folk, J = F.joints;
  type Puppet = { root: THREE.Group; hips: THREE.Group; head: THREE.Mesh; arms: [THREE.Group, THREE.Group]; legs: [THREE.Group, THREE.Group]; lamp: THREE.Group; glow: { value: number }; looks: Look[]; trail: THREE.Vector3; steps: number; yaw: number; y: number; at: number };
  const puppets = new Map<string, Puppet>();
  const puppet = (w: Walker): Puppet => {
    const glow = { value: 0 };
    const trail = new THREE.Vector3(), cloak = modelLook(lit, { own: w.colour, soft, glow: { value: 0 }, trails: { value: trail } }), cloth = modelLook(lit, { own: w.colour, soft, glow: { value: 0 } }), plain = modelLook(lit, { soft, glow: { value: 0 } }), lampLit = modelLook(lit, { soft, glow });
    const root = new THREE.Group(), hips = new THREE.Group();
    root.add(hips);
    hips.position.y = J.hip;
    const part = (model: Model, look: Look, into: THREE.Object3D) => { const m = new THREE.Mesh(model, look.seen); into.add(m); casts(m, look); return m; };
    const joint = (into: THREE.Object3D, p: readonly [number, number, number], side: number, from: number) => { const g = new THREE.Group(); g.position.set(p[0] * side, p[1] - from, p[2]); g.scale.x = side; into.add(g); return g; };
    part(F.body, cloak, hips);
    const neck = joint(hips, J.neck, 1, J.hip), head = part(F.head, plain, neck);
    const arms: [THREE.Group, THREE.Group] = [joint(hips, J.arm, 1, J.hip), joint(hips, J.arm, -1, J.hip)], legs: [THREE.Group, THREE.Group] = [joint(root, J.leg, 1, 0), joint(root, J.leg, -1, 0)];
    for (const a of arms) part(F.arm, cloth, a);
    for (const l of legs) part(F.leg, plain, l);
    const lamp = new THREE.Group();
    lamp.position.set(...HAND);
    arms[1].add(lamp);
    part(F.lamp, lampLit, lamp);
    scene.add(root);
    return { root, hips, head, arms, legs, lamp, glow, looks: [cloak, cloth, plain, lampLit], trail, steps: 0, yaw: w.yaw, y: w.y, at: -1 };
  };
  const drop = (key: string, p: Puppet) => {
    scene.remove(p.root);
    const mine = new Set<THREE.Object3D>();
    p.root.traverse((o) => { mine.add(o); });
    for (let i = casters.length - 1; i >= 0; i--) if (mine.has(casters[i]!.mesh)) casters.splice(i, 1);
    for (const l of p.looks) { l.seen.dispose(); l.cast.dispose(); }
    puppets.delete(key);
  };
  /** How high the sea carries what swims or drifts in it at a spot. */
  const afloat = (x: number, z: number, time: number) => swellAt(x, z, time % 3600, lit.uWind.value.z, groundAt(land, x, z));
  const pose = (p: Puppet, w: Walker, time: number) => {
    const go = Math.min(1, w.speed / 3), run = Math.min(1, Math.max(0, (w.speed - 3.6) / 3.4)), step = w.way * (2.5 - 0.75 * run);
    const beat = Math.sin(step), idle = Math.sin(time * 1.6 + w.x);
    p.root.position.set(w.x, w.y + (w.swims ? afloat(w.x, w.z, time) : 0), w.z);
    const stride = go * (0.55 + 0.42 * run);
    p.legs[0].rotation.x = w.air ? 0.5 : beat * stride;
    p.legs[1].rotation.x = w.air ? -0.35 : -beat * stride;
    p.arms[0].rotation.x = w.swims ? -2.2 + beat * 0.6 : -beat * stride * 0.8 + idle * 0.03;
    // The left one holds the lamp out, and keeps it steadier.
    p.arms[1].rotation.x = w.swims ? -2.2 - beat * 0.6 : (w.lamp ? 0.85 : 0) + beat * stride * (w.lamp ? 0.2 : 0.8) - idle * 0.02;
    p.lamp.rotation.x = -p.arms[1].rotation.x + Math.sin(step * 1.0 + 0.8) * 0.16 * go;
    p.hips.position.y = J.hip + Math.abs(Math.cos(step)) * 0.05 * go + idle * 0.008;
    p.hips.rotation.x = w.swims ? -1.0 : -(0.05 * go + 0.2 * run);
    p.hips.rotation.z = beat * 0.035 * go;
    p.head.rotation.x = -p.hips.rotation.x * 0.7;
    if (w.seat !== undefined) {
      // On the boat one goes with it: the first stands with a hand on the tiller, the others sit.
      const helm = w.seat === 0, at = boat.seats[w.seat]!;
      p.root.position.set(at[0], at[1] - (helm ? 0 : J.hip - 0.1), at[2]).applyMatrix4(ship.matrixWorld);
      p.root.quaternion.copy(ship.quaternion).multiply(turnBy.setFromAxisAngle(UP, helm ? 0 : w.seat === 1 ? Math.PI : w.seat === 2 ? -0.7 : 0.7));
      for (const [i, l] of p.legs.entries()) l.rotation.x = helm ? (i ? -0.12 : 0.16) : 1.32 + 0.06 * i;
      p.arms[0].rotation.x = helm ? -0.55 : 0.5; p.arms[1].rotation.x = w.lamp ? 0.85 : 0.45;
      p.lamp.rotation.x = -p.arms[1].rotation.x;
    } else p.root.rotation.set(0, w.yaw, 0);
    // The cloak hangs behind what the body does: out to the side in a turn, up in a fall, back in a run.
    const dt = p.at < 0 ? 0 : Math.min(0.1, Math.max(0, time - p.at)), turned = w.yaw - p.yaw, soon = 1 - Math.exp(-7 * dt);
    const side = dt > 0 ? Math.sin(turned) / dt : 0, fell = dt > 0 ? (p.y - w.y) / dt : 0;
    p.trail.x += (Math.max(-0.3, Math.min(0.3, side * 0.09)) - p.trail.x) * soon;
    p.trail.y += (Math.max(-0.05, Math.min(0.62, go * 0.13 + run * 0.3 + (w.air ? fell * 0.05 : 0))) - p.trail.y) * (p.at < 0 ? 1 : soon);
    p.trail.z = 0.012 + 0.03 * go + 0.045 * run + (w.air ? 0.04 : 0);
    // Each time a foot comes down it throws up what it lands on.
    const steps = Math.floor(step / Math.PI);
    if (steps !== p.steps && go > 0.25 && !w.air && w.seat === undefined && jettyAt(w.x, w.z) === null) {
      const side = steps % 2 ? 0.12 : -0.12, x = w.x + Math.cos(w.yaw) * side, z = w.z - Math.sin(w.yaw) * side, y = groundAt(land, x, z);
      if (w.swims || y < 0) feet.puff('water', x, Math.max(y, afloat(x, z, time)) + 0.02, z, 0.3 + 0.7 * run, time);
      else if (!housed(x, w.y + 0.5, z)) { const worn = pathAt(x, z) < 1.4 || hallOff(x, z) < 7 || Math.hypot(x - CAMP.x, z - CAMP.z) < 4.5; if (snowyAt(x, z, y)) { feet.puff('snow', x, y, z, 0.3 + 0.7 * run, time); prints.print(x, z, w.yaw, side < 0, true, time); } else if (y < 1.8) { feet.puff('sand', x, y, z, 0.35 + 0.65 * run, time); prints.print(x, z, w.yaw, side < 0, false, time); } else if (worn) feet.puff('dust', x, y, z, 0.3 + 0.7 * run, time); else if (run > 0.3) feet.puff('grass', x, y + 0.1, z, run, time); }
    }
    p.steps = steps;
    p.yaw = w.yaw; p.y = w.y; p.at = time;
    p.glow.value = w.lamp ? 1 + 0.08 * Math.sin(time * 9 + w.x) : 0.02;
  };

  const turnBy = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0);
  const lampAt = new THREE.Vector3(), spot = new THREE.Vector3();
  const LAMP = new THREE.Color(5.2, 2.9, 1.15), FLAME = new THREE.Color(25, 11.4, 4), POD = new THREE.Color(2.6, 1.5, 0.42);
  type Fire = { throws?: boolean; x: number; y: number; z: number; reach: number; colour: THREE.Color; much: number; /** In the hall. */ home: number };
  const fires = (s: Scene): Fire[] => {
    const y = groundAt(land, CAMP.x, CAMP.z), wet = 1 - 0.35 * s.weather.rain;
    const flick = 0.82 + 0.1 * Math.sin(s.time * 11.3) + 0.08 * Math.sin(s.time * 17.9 + 1.3) + 0.07 * Math.sin(s.time * 5.1);
    const at = (x: number, y: number, z: number) => (housed(x, y, z) ? 1 : 0);
    const all: Fire[] = [{ home: 1, x: HALL.x + Math.sin(s.time * 6.1) * 0.05, y: boards + 1.0, z: HALL.z + Math.cos(s.time * 7.3) * 0.05, reach: 24, colour: FLAME, much: 0.72 * flick, throws: true }, { home: 0, x: CAMP.x + Math.sin(s.time * 7) * 0.05, y: y + 0.95, z: CAMP.z + Math.cos(s.time * 8.3) * 0.05, reach: 27, colour: FLAME, much: flick * wet, throws: true }];
    for (const w of s.walkers) {
      if (!w.lamp) continue;
      const p = puppets.get(w.key);
      if (p) p.lamp.getWorldPosition(lampAt).add(spot.set(0, -0.2, 0)); else lampAt.set(w.x, w.y + 0.8, w.z);
      all.push({ x: lampAt.x, y: lampAt.y, z: lampAt.z, reach: 13, colour: LAMP, much: 0.25 + 0.75 * light.night, home: at(lampAt.x, lampAt.y, lampAt.z) });
    }
    if (light.night > 0.02) for (const t of wood.lanterns) if (Math.abs(t.x - camera.position.x) < 40 && Math.abs(t.z - camera.position.z) < 40) all.push({ x: t.x, y: t.y + 3.6 * t.size, z: t.z, reach: 12, colour: POD, much: light.night, home: 0 });
    if (light.night > 0.02) { helmLamp.getWorldPosition(lampAt); all.push({ x: lampAt.x, y: lampAt.y - 0.2, z: lampAt.z, reach: 13, colour: LAMP, much: light.night, home: 0 }); for (const [x, y, z] of HARBOUR_LAMPS) all.push({ x: JETTY.x + x, y: y - 0.3, z: JETTY.z - z, reach: 13, colour: LAMP, much: light.night, home: 0 }); }
    // The pods in a hart's crown.
    if (light.night > 0.02) for (const h of s.harts) if (h.crown && Math.abs(h.x - camera.position.x) < 45 && Math.abs(h.z - camera.position.z) < 45) all.push({ x: h.x - Math.sin(h.yaw) * 1.1 * h.size, y: h.y + (2.6 - 1.4 * h.graze) * h.size, z: h.z - Math.cos(h.yaw) * 1.1 * h.size, reach: 9, colour: POD, much: 0.8 * light.night, home: 0 });
    const off = (f: Fire) => Math.hypot(f.x - camera.position.x, f.y - camera.position.y, f.z - camera.position.z) / f.reach;
    return all.sort((a, b) => off(a) - off(b));
  };

  let drawn = 0, wide = 1, tall = 1, eased = 0, was = 0, spilled = -1, within = 0;
  const farSpot = new THREE.Vector3(1e6, 0, 0), farDir = new THREE.Vector3(), ahead = new THREE.Vector3(), tag = new THREE.Vector3();
  const throwShadows = (map: ReturnType<typeof shadowMap>, spotAt: THREE.Vector3) => {
    map.aim(spotAt, light.dir);
    renderer.setRenderTarget(map.target);
    renderer.clear(false, true, false);
    renderer.render(scene, map.camera);
  };

  return {
    renderer, camera, light, lit,
    /** For a canvas so wide and tall, with a share of the pixels it could have (core/gloampace.ts). */
    size(w: number, h: number, share = 1): void {
      const ratio = Math.min(devicePixelRatio || 1, spend.ratio, Math.sqrt(spend.pixels / Math.max(1, w * h))) * Math.sqrt(share);
      wide = Math.max(2, Math.round(w * ratio)); tall = Math.max(2, Math.round(h * ratio));
      renderer.setPixelRatio(1);
      renderer.setSize(wide, tall, false);
      air.size(wide, tall);
      camera.aspect = wide / tall;
      camera.updateProjectionMatrix();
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
    draw(s: Scene): void {
      renderer.info.reset();
      lightAt(s.hour, s.weather, light);
      float(s);
      const here = new Set(s.walkers.map((w) => w.key));
      for (const [key, p] of puppets) if (!here.has(key)) drop(key, p);
      for (const w of s.walkers) {
        let p = puppets.get(w.key);
        if (!p) { p = puppet(w); puppets.set(w.key, p); }
        pose(p, w, s.time);
        // With the eye pushed right up to one's own head one looks out of it.
        p.root.visible = w.key !== s.follows || Math.hypot(w.x - camera.position.x, w.y + 1.5 - camera.position.y, w.z - camera.position.z) > 0.75;
      }
      fauna.set(s, camera.position, s.time, s.weather.wind, light.night);
      camera.updateMatrixWorld();
      scene.updateMatrixWorld();
      lit.uTime.value = s.time % 3600;
      lit.uEye.value.copy(camera.position);
      const who = s.walkers.find((w) => w.key === s.follows);
      if (who) lit.uWho.value.set(who.x, who.y + 1, who.z); else lit.uWho.value.copy(camera.position);
      lit.uWind.value.set(WIND.x, WIND.z, s.weather.wind);
      lit.uDir.value.copy(light.dir); lit.uSun.value.copy(light.sun); lit.uMoon.value.copy(light.moon);
      lit.uKey.value.copy(light.key); lit.uUp.value.copy(light.up); lit.uRim.value.copy(light.rim); lit.uGlow.value.copy(light.glow); lit.uShade.value.copy(light.shade);
      lit.uNight.value = light.night; lit.uCloud.value = s.weather.cloud; lit.uWet.value = Math.min(1, s.weather.rain * 1.6); lit.uFlash.value = s.flash; lit.uLights.value = s.lights;
      lit.uHaze.value.set(light.haze, light.mist, light.mistTop, 5 + 5 * s.weather.mist);
      flames.burn.value = 1 - 0.35 * s.weather.rain;
      const burning = fires(s);
      for (let i = 0; i < FIRES; i++) {
        const f = burning[i];
        if (f) { lit.uFire.value[i]!.set(f.x, f.y, f.z, f.reach); lit.uFireCol.value[i]!.copy(f.colour).multiplyScalar(f.much); lit.uFireIn.value[i] = f.home; } else { lit.uFire.value[i]!.set(0, -999, 0, 1); lit.uFireCol.value[i]!.setRGB(0, 0, 0); }
      }
      // Its shadows are cast anew every picture, as it flickers, as long as one is near enough to see them.
      const burns = burning.findIndex((f) => f.throws), fire = burning[burns], thrown = !!hearth && !!fire && burns < FIRES && Math.hypot(fire.x - camera.position.x, fire.z - camera.position.z) < 60;
      lit.uThrows.value = thrown ? burns : -1;
      const gone = drawn ? Math.min(1, Math.max(0, s.time - was)) : 60, home = housed(camera.position.x, camera.position.y, camera.position.z) ? 1 : 0;
      if (fire && fire.home !== spilled) { spilled = fire.home; lit.uSpill.value = 0; }
      lit.uSpill.value = mix(1, lit.uSpill.value, Math.exp(-gone * 1.4));
      const wading = [...s.walkers].sort((a, b) => Math.hypot(a.x - camera.position.x, a.z - camera.position.z) - Math.hypot(b.x - camera.position.x, b.z - camera.position.z));
      for (let i = 0; i < FEET; i++) { const w = wading[i]; if (w) lit.uFeet.value[i]!.set(w.x, w.y, w.z, w.air ? 0.2 : 1); else lit.uFeet.value[i]!.set(0, -999, 0, 0); }
      rain.visible = s.weather.rain > 0.02;
      ((rain.material as THREE.ShaderMaterial).uniforms['uRain']!).value = s.weather.rain;
      const m = (motes.material as THREE.ShaderMaterial).uniforms;
      m['uRain']!.value = s.weather.rain; m['uTall']!.value = tall;

      camera.getWorldDirection(ahead);
      ahead.y = 0;
      ahead.normalize();
      gather();
      const throws = light.key.r + light.key.g > 0.004;
      lit.uShadows.value = throws ? 1 : 0;
      if (throws || thrown) for (const c of casters) c.mesh.material = c.look.cast;
      if (thrown && hearth && fire) hearth.see(renderer, scene, spot.set(fire.x, fire.y, fire.z));
      if (throws) {
        spot.copy(camera.position).addScaledVector(ahead, NEAR_REACH * 0.62);
        spot.y = Math.max(0, groundAt(land, spot.x, spot.z));
        if (!plain) { throwShadows(near, spot); lit.uNearAt.value.copy(near.at); }
        spot.copy(camera.position).addScaledVector(ahead, FAR_REACH * 0.55);
        spot.y = 8;
        if (drawn % spend.farEvery === 0 || spot.distanceTo(farSpot) > 25 || farDir.dot(light.dir) < 0.9998) {
          throwShadows(far, spot);
          farSpot.copy(spot); farDir.copy(light.dir);
          lit.uFarAt.value.copy(far.at);
        }
      }
      if (throws || thrown) for (const c of casters) c.mesh.material = c.look.seen;
      renderer.setRenderTarget(air.scene);
      renderer.clear(true, true, false);
      renderer.render(scene, camera);
      // The eye opens under the crowns, a little at a time, and the light beyond them is blinding for a moment.
      const dim = shelter.crowns(camera.position.x, camera.position.z);
      eased = mix(dim, eased, Math.exp(-gone * 1.1));
      within = mix(home, within, Math.exp(-gone * 1.3));
      was = s.time;
      // In the hall it is as dark by day as by night, but for the fire.
      air.finish(camera, { open: mix(light.open * (1 + 0.45 * eased), 1.25, within), rich: light.rich, dip: camera.position.y < -0.05 ? 1 : 0 });
      drawn++;
    },
    /** Where a spot is on the picture, 0 to 1 from its upper left, and how far away; null behind the eye. */
    project(x: number, y: number, z: number): { x: number; y: number; far: number } | null {
      const d = tag.set(x, y, z).distanceTo(camera.position);
      tag.project(camera);
      return tag.z > 1 || tag.z < -1 ? null : { x: tag.x * 0.5 + 0.5, y: 0.5 - tag.y * 0.5, far: d };
    },
    triangles: () => renderer.info.render.triangles,
    calls: () => renderer.info.render.calls,
    dispose(): void {
      // The wayfarers go last: their models are the island's, and one not let go of keeps this whole view with it.
      scene.traverse((o) => { if (o instanceof THREE.Mesh || o instanceof THREE.Points) { o.geometry.dispose(); for (const mat of Array.isArray(o.material) ? o.material : [o.material]) mat.dispose(); } });
      for (const [key, p] of [...puppets]) drop(key, p);
      for (const l of [crown, crownFar, low, marks, solid, shell, shine]) { l.seen.dispose(); l.cast.dispose(); }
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
/** What stands at the camp: the shelter's open side and the seats face the fire, and the west beyond it is left free. */
export const campPlaces = () => [
  { what: 'hearth', x: CAMP.x, z: CAMP.z, turn: 0, r: 0.75 },
  { what: 'seat', x: CAMP.x + 2.3, z: CAMP.z + 1.5, turn: 2.15, r: 0.45 },
  { what: 'seat', x: CAMP.x + 0.4, z: CAMP.z - 2.8, turn: 0.15, r: 0.45 },
  { what: 'shelter', x: CAMP.x + 6.6, z: CAMP.z - 2.4, turn: 1.25, r: 0 },
] as const;
