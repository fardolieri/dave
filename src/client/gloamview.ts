// GLOAM as it is seen: the land with everything on it, the wayfarers, the fire, drawn from the sun first, for the
// shadows, then from the eye, then through the air (client/gloamair.ts). It knows nothing of keys or friends: it is told
// where everyone is and what hour it is (client/gloam.ts).
import * as THREE from 'three';
import { CAMP, TOR, groundAt, hash, type Land, type Thing, type Weather, type Wood } from '../core/gloam';
import { createAir, type AirOptions } from './gloamair';
import { flameMesh, grassMesh, landMesh, moteMesh, rainMesh, seaMesh, skyMesh } from './gloamland';
import { FIRES, landTexture, litUniforms, modelLook, noiseTexture, shadowMap, type Look } from './gloamlight';
import { PALETTE, growModels } from './gloammodels';
import { daylight, lightAt } from './gloamsky';
import type { Model } from './gloamtypes';

export type Quality = 'high' | 'medium' | 'low' | 'bare';
/** What each quality spends. `pixels`: the most drawn; `near`, `far`: the shadow maps' sizes; `grass`: tufts, and how wide. */
const SPEND: Record<Quality, AirOptions & { pixels: number; ratio: number; near: number; far: number; grass: readonly [number, number]; rain: number; motes: number; farEvery: number }> = {
  high: { pixels: 2_300_000, ratio: 1.5, samples: 4, steps: 28, share: 0.5, bloom: 6, near: 2048, far: 2048, grass: [58_000, 70], rain: 2600, motes: 420, farEvery: 6 },
  medium: { pixels: 1_250_000, ratio: 1.25, samples: 4, steps: 20, share: 0.4, bloom: 5, near: 1536, far: 1024, grass: [27_000, 54], rain: 1500, motes: 260, farEvery: 10 },
  low: { pixels: 560_000, ratio: 1, samples: 0, steps: 13, share: 0.34, bloom: 4, near: 1024, far: 1024, grass: [9_500, 38], rain: 700, motes: 120, farEvery: 16 },
  // Without a GPU, a test's machine mostly: everything is there, as little of it as will do.
  bare: { pixels: 110_000, ratio: 1, samples: 0, steps: 7, share: 0.25, bloom: 3, near: 512, far: 512, grass: [900, 30], rain: 150, motes: 40, farEvery: 40 },
};
const NEAR_REACH = 32, FAR_REACH = 150;

/** A wayfarer as drawn. `way`: metres walked so far, which moves the legs. */
export type Walker = { key: string; x: number; y: number; z: number; yaw: number; speed: number; way: number; lamp: boolean; air: boolean; swims: boolean; colour: THREE.Color };
export type Scene = {
  /** Seconds, for all that moves by itself. */
  time: number;
  hour: number;
  weather: Weather;
  /** Lightning now, 0 to 1. */
  flash: number;
  walkers: readonly Walker[];
};

/** The view on `canvas`; null in a browser that gives it no WebGL 2, asked here first, as three.js would call that an error. */
export function createView(canvas: HTMLCanvasElement, land: Land, wood: Wood, quality: Quality) {
  const context = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' });
  if (!context) return null;
  const spend = SPEND[quality];
  const renderer = new THREE.WebGLRenderer({ canvas, context });
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace; // the last pass turns the colours itself (client/gloamair.ts)
  renderer.autoClear = false;
  renderer.info.autoReset = false;
  renderer.setClearColor(0, 1);

  const noise = noiseTexture(), heights = landTexture(land), lit = litUniforms(noise, heights);
  const near = shadowMap(spend.near, NEAR_REACH), far = shadowMap(spend.far, FAR_REACH);
  lit.uNear.value = near.target.depthTexture;
  lit.uFar.value = far.target.depthTexture;
  const air = createAir(renderer, lit, spend);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(58, 1, 0.12, 2400);
  scene.matrixWorldAutoUpdate = true;

  const models = growModels();
  const light = daylight();
  /** What throws a shadow, with what it wears for the eye and for the sun. */
  const casters: { mesh: THREE.Mesh; look: Look }[] = [];
  const casts = (mesh: THREE.Mesh, look: Look) => { mesh.layers.enable(1); casters.push({ mesh, look }); };
  const spare: { dispose(): void }[] = [noise, heights, near, far, air];

  const ground = landMesh(land, lit, PALETTE);
  casts(ground.mesh, { seen: ground.mesh.material as THREE.ShaderMaterial, cast: ground.cast });
  const sea = seaMesh(lit), grass = grassMesh(models.grass, spend.grass[0], spend.grass[1], lit, PALETTE), rain = rainMesh(spend.rain, lit), motes = moteMesh(spend.motes, lit), sky = skyMesh(lit);
  scene.add(ground.mesh, sea, grass, rain, motes, sky);

  const leafy = modelLook(lit, { sways: true }), solid = modelLook(lit);
  const one = new THREE.Matrix4(), turn = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), at = new THREE.Vector3(), size = new THREE.Vector3();
  /** Puts things on the land, a patch of it at a time, so those out of sight are not drawn. */
  const scatter = (things: readonly Thing[], kinds: readonly Model[], look: Look, sink: number, shadow: boolean) => {
    const patches = new Map<string, Thing[]>();
    for (const t of things) {
      const k = `${t.kind % kinds.length}:${Math.floor(t.x / 96)}:${Math.floor(t.z / 96)}`;
      const p = patches.get(k);
      if (p) p.push(t); else patches.set(k, [t]);
    }
    for (const [k, list] of patches) {
      const mesh = new THREE.InstancedMesh(kinds[Number(k.split(':')[0])]!, look.seen, list.length);
      list.forEach((t, i) => { mesh.setMatrixAt(i, one.compose(at.set(t.x, t.y - sink * t.size, t.z), turn.setFromAxisAngle(up, t.turn), size.setScalar(t.size))); });
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
      scene.add(mesh);
      spare.push(mesh);
      if (shadow) casts(mesh, look);
    }
  };
  scatter(wood.spires, models.spires, leafy, 0.15, true);
  scatter(wood.lanterns, models.lanterns, leafy, 0.12, true);
  scatter(wood.rocks, models.rocks, solid, 0.25, true);
  scatter(wood.ferns, models.ferns, leafy, 0.03, false);
  const stand = (model: Model, x: number, z: number, yaw: number, sink = 0.05, scale = 1) => {
    const mesh = new THREE.Mesh(model, solid.seen);
    mesh.position.set(x, groundAt(land, x, z) - sink, z);
    mesh.rotation.y = yaw;
    mesh.scale.setScalar(scale);
    scene.add(mesh);
    casts(mesh, solid);
    return mesh;
  };
  for (const s of ringStones()) stand(models.stones[s.kind % models.stones.length]!, s.x, s.z, s.turn, 0.35, s.size);
  for (const p of campPlaces()) stand(models[p.what], p.x, p.z, p.turn);
  const flames = flameMesh(lit);
  flames.mesh.position.set(CAMP.x, groundAt(land, CAMP.x, CAMP.z) + 0.12, CAMP.z);
  scene.add(flames.mesh);

  // The wayfarers: a body, a head, two arms, two legs and a lamp each, around their joints.
  const F = models.folk, J = F.joints;
  type Puppet = { root: THREE.Group; hips: THREE.Group; head: THREE.Mesh; arms: [THREE.Group, THREE.Group]; legs: [THREE.Group, THREE.Group]; lamp: THREE.Group; glow: { value: number }; looks: Look[]; swing: number; seen: boolean };
  const puppets = new Map<string, Puppet>();
  const puppet = (w: Walker): Puppet => {
    const glow = { value: 0 };
    const cloth = modelLook(lit, { own: w.colour, glow: { value: 0 } }), plain = modelLook(lit, { glow: { value: 0 } }), shine = modelLook(lit, { glow });
    const root = new THREE.Group(), hips = new THREE.Group();
    root.add(hips);
    hips.position.y = J.hip;
    const part = (model: Model, look: Look, into: THREE.Object3D) => { const m = new THREE.Mesh(model, look.seen); into.add(m); casts(m, look); return m; };
    const joint = (into: THREE.Object3D, p: readonly [number, number, number], side: number, from: number) => { const g = new THREE.Group(); g.position.set(p[0] * side, p[1] - from, p[2]); g.scale.x = side; into.add(g); return g; };
    part(F.body, cloth, hips);
    const neck = joint(hips, J.neck, 1, J.hip), head = part(F.head, plain, neck);
    const arms: [THREE.Group, THREE.Group] = [joint(hips, J.arm, 1, J.hip), joint(hips, J.arm, -1, J.hip)], legs: [THREE.Group, THREE.Group] = [joint(root, J.leg, 1, 0), joint(root, J.leg, -1, 0)];
    for (const a of arms) part(F.arm, cloth, a);
    for (const l of legs) part(F.leg, plain, l);
    const box = new THREE.Box3().setFromBufferAttribute(F.arm.getAttribute('position') as THREE.BufferAttribute);
    const lamp = new THREE.Group();
    lamp.position.set(0, box.min.y + 0.04, -0.03);
    arms[1].add(lamp);
    part(F.lamp, shine, lamp);
    scene.add(root);
    return { root, hips, head, arms, legs, lamp, glow, looks: [cloth, plain, shine], swing: 0, seen: true };
  };
  const drop = (key: string, p: Puppet) => {
    scene.remove(p.root);
    const mine = new Set<THREE.Object3D>();
    p.root.traverse((o) => { mine.add(o); });
    for (let i = casters.length - 1; i >= 0; i--) if (mine.has(casters[i]!.mesh)) casters.splice(i, 1);
    for (const l of p.looks) { l.seen.dispose(); l.cast.dispose(); }
    puppets.delete(key);
  };
  const pose = (p: Puppet, w: Walker, time: number) => {
    const go = Math.min(1, w.speed / 3), run = Math.min(1, Math.max(0, (w.speed - 3.6) / 3.4)), step = w.way * (2.5 - 0.75 * run);
    const beat = Math.sin(step), idle = Math.sin(time * 1.6 + w.x);
    p.root.position.set(w.x, w.y, w.z);
    p.root.rotation.y = w.yaw;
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
    p.glow.value = w.lamp ? 1 + 0.08 * Math.sin(time * 9 + w.x) : 0.02;
  };

  const lampAt = new THREE.Vector3(), spot = new THREE.Vector3();
  const LAMP = new THREE.Color(5.2, 2.9, 1.15), FLAME = new THREE.Color(26, 10.5, 2.9), POD = new THREE.Color(2.6, 1.5, 0.42);
  type Fire = { x: number; y: number; z: number; reach: number; colour: THREE.Color; much: number };
  const fires = (s: Scene): Fire[] => {
    const y = groundAt(land, CAMP.x, CAMP.z), wet = 1 - 0.35 * s.weather.rain;
    const flick = 0.82 + 0.1 * Math.sin(s.time * 11.3) + 0.08 * Math.sin(s.time * 17.9 + 1.3) + 0.07 * Math.sin(s.time * 5.1);
    const all: Fire[] = [{ x: CAMP.x + Math.sin(s.time * 7) * 0.05, y: y + 0.95, z: CAMP.z + Math.cos(s.time * 8.3) * 0.05, reach: 27, colour: FLAME, much: flick * wet }];
    for (const w of s.walkers) {
      if (!w.lamp) continue;
      const p = puppets.get(w.key);
      if (p) p.lamp.getWorldPosition(lampAt).add(spot.set(0, -0.2, 0)); else lampAt.set(w.x, w.y + 0.8, w.z);
      all.push({ x: lampAt.x, y: lampAt.y, z: lampAt.z, reach: 13, colour: LAMP, much: 0.25 + 0.75 * light.night });
    }
    if (light.night > 0.02) for (const t of wood.lanterns) if (Math.abs(t.x - camera.position.x) < 40 && Math.abs(t.z - camera.position.z) < 40) all.push({ x: t.x, y: t.y + 3.6 * t.size, z: t.z, reach: 12, colour: POD, much: light.night });
    const off = (f: Fire) => Math.hypot(f.x - camera.position.x, f.y - camera.position.y, f.z - camera.position.z) / f.reach;
    return all.sort((a, b) => off(a) - off(b));
  };

  let drawn = 0, wide = 1, tall = 1;
  const farSpot = new THREE.Vector3(1e6, 0, 0), farDir = new THREE.Vector3(), ahead = new THREE.Vector3(), tag = new THREE.Vector3();
  const throwShadows = (map: ReturnType<typeof shadowMap>, spotAt: THREE.Vector3) => {
    map.aim(spotAt, light.dir);
    renderer.setRenderTarget(map.target);
    renderer.clear(false, true, false);
    renderer.render(scene, map.camera);
  };

  return {
    renderer, camera, light, lit,
    size(w: number, h: number): void {
      const ratio = Math.min(devicePixelRatio || 1, spend.ratio, Math.sqrt(spend.pixels / Math.max(1, w * h)));
      wide = Math.max(2, Math.round(w * ratio)); tall = Math.max(2, Math.round(h * ratio));
      renderer.setPixelRatio(1);
      renderer.setSize(wide, tall, false);
      air.size(wide, tall);
      camera.aspect = wide / tall;
      camera.updateProjectionMatrix();
    },
    /** Has the graphics card make its programs while the page goes on; done once the first picture will not stall it. */
    async warm(): Promise<void> {
      // Without a GPU mostly: nothing to wait on, so the first picture makes them.
      if (!renderer.extensions.has('KHR_parallel_shader_compile')) return;
      const made = [renderer.compileAsync(scene, camera), air.warm()];
      for (const c of casters) c.mesh.material = c.look.cast;
      made.push(renderer.compileAsync(scene, camera));
      for (const c of casters) c.mesh.material = c.look.seen;
      // A card that never answers is not waited for: the first picture will tell.
      await Promise.race([Promise.allSettled(made), new Promise((done) => setTimeout(done, 6000))]);
    },
    /** One picture. The camera is where it was put before. */
    draw(s: Scene): void {
      renderer.info.reset();
      lightAt(s.hour, s.weather, light);
      const here = new Set(s.walkers.map((w) => w.key));
      for (const [key, p] of puppets) if (!here.has(key)) drop(key, p);
      for (const w of s.walkers) {
        let p = puppets.get(w.key);
        if (!p) { p = puppet(w); puppets.set(w.key, p); }
        pose(p, w, s.time);
      }
      camera.updateMatrixWorld();
      scene.updateMatrixWorld();
      lit.uTime.value = s.time % 3600;
      lit.uEye.value.copy(camera.position);
      lit.uWind.value.set(0.8, 0.6, s.weather.wind);
      lit.uDir.value.copy(light.dir); lit.uSun.value.copy(light.sun); lit.uMoon.value.copy(light.moon);
      lit.uKey.value.copy(light.key); lit.uUp.value.copy(light.up); lit.uRim.value.copy(light.rim); lit.uGlow.value.copy(light.glow); lit.uShade.value.copy(light.shade);
      lit.uNight.value = light.night; lit.uCloud.value = s.weather.cloud; lit.uWet.value = Math.min(1, s.weather.rain * 1.6); lit.uFlash.value = s.flash;
      lit.uHaze.value.set(light.haze, light.mist, light.mistTop, 5 + 5 * s.weather.mist);
      flames.burn.value = 1 - 0.35 * s.weather.rain;
      const burning = fires(s);
      for (let i = 0; i < FIRES; i++) {
        const f = burning[i];
        if (f) { lit.uFire.value[i]!.set(f.x, f.y, f.z, f.reach); lit.uFireCol.value[i]!.copy(f.colour).multiplyScalar(f.much); } else { lit.uFire.value[i]!.set(0, -999, 0, 1); lit.uFireCol.value[i]!.setRGB(0, 0, 0); }
      }
      rain.visible = s.weather.rain > 0.02;
      ((rain.material as THREE.ShaderMaterial).uniforms['uRain']!).value = s.weather.rain;
      const m = (motes.material as THREE.ShaderMaterial).uniforms;
      m['uRain']!.value = s.weather.rain; m['uTall']!.value = tall;

      camera.getWorldDirection(ahead);
      ahead.y = 0;
      ahead.normalize();
      const throws = light.key.r + light.key.g > 0.004;
      lit.uShadows.value = throws ? 1 : 0;
      if (throws) {
        for (const c of casters) c.mesh.material = c.look.cast;
        spot.copy(camera.position).addScaledVector(ahead, NEAR_REACH * 0.62);
        spot.y = Math.max(0, groundAt(land, spot.x, spot.z));
        throwShadows(near, spot);
        lit.uNearAt.value.copy(near.at);
        spot.copy(camera.position).addScaledVector(ahead, FAR_REACH * 0.55);
        spot.y = 8;
        if (drawn % spend.farEvery === 0 || spot.distanceTo(farSpot) > 25 || farDir.dot(light.dir) < 0.9998) {
          throwShadows(far, spot);
          farSpot.copy(spot); farDir.copy(light.dir);
          lit.uFarAt.value.copy(far.at);
        }
        for (const c of casters) c.mesh.material = c.look.seen;
      }
      renderer.setRenderTarget(air.scene);
      renderer.clear(true, true, false);
      renderer.render(scene, camera);
      air.finish(camera, { open: light.open, rich: light.rich, dip: camera.position.y < -0.05 ? 1 : 0 });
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
      for (const [key, p] of [...puppets]) drop(key, p);
      scene.traverse((o) => { if (o instanceof THREE.Mesh || o instanceof THREE.Points) { o.geometry.dispose(); for (const mat of Array.isArray(o.material) ? o.material : [o.material]) mat.dispose(); } });
      for (const l of [leafy, solid]) { l.seen.dispose(); l.cast.dispose(); }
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
