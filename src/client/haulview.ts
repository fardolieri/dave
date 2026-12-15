import * as T from 'three';
import { isSoftware, nameTag, threeColourOf } from './gamekit';
import { boat, model, specimen } from './haulmodels';
import { seascape } from './haulsea';
import type { BoatFrame } from '../core/haul';

type Vessel = BoatFrame & { key: string; name: string };
export type Picture = {
  age: number; storm: boolean; depth: number; boats: Vessel[];
  prize: number; gold: boolean; salvage: boolean; raised: number; tank: boolean; rotation: number;
};

function dispose(root: T.Object3D) {
  root.removeFromParent();
  root.traverse(o => {
    if (o instanceof T.Sprite) {
      o.material.map?.dispose();
      o.material.dispose();
    } else if (o instanceof T.Line || o instanceof T.Mesh) {
      o.geometry.dispose();
      o.material.dispose();
    }
  });
}

function launch(v: Vessel, mine: boolean) {
  const group = new T.Group();
  const color = threeColourOf(v.key).getHex();
  const hull = boat(color, v.hull, v.net);
  const tag = nameTag(v.name, mine);
  tag.scale.multiplyScalar(0.61);
  const { ball, tube, finish } = model();
  ball(0xffffff, 0, 0, 0, 0.145, 0.18, 0.145);
  tube(0xf53c2b, 0, 0.16, 0, 0.119, 0.16, 0.119);
  const bobber = finish();
  const line = new T.Line(new T.BufferGeometry(), new T.LineBasicMaterial({ color: 0xfffada }));
  const points = Array.from({ length: 19 }, () => new T.Vector3());
  line.geometry.setFromPoints(points);
  line.frustumCulled = false;
  group.add(hull, tag, bobber, line);
  return { group, hull, tag, bobber, line, points, v, cast: 0 };
}

export function harbour(canvas: HTMLCanvasElement) {
  const context = canvas.getContext('webgl2', { antialias: true });
  if (!context) return null;
  let renderer: T.WebGLRenderer;
  try { renderer = new T.WebGLRenderer({ canvas, context, antialias: true }); } catch { return null; }
  const software = isSoftware(context);
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(42, 1, 0.1, 160);
  const sea = seascape(scene, software);
  const fleet = new Map<string, ReturnType<typeof launch>>();
  const { ball, finish } = model();
  for (let i = 0; i < 13; i++) {
    const x = Math.sin(i * 42) * 1.65, z = Math.cos(i * 8) * 0.72;
    ball(0x136478, x, 0, z, 0.27, 0.016, 0.072);
    ball(0x136478, x - 0.27, 0, z, 0.06, 0.01, 0.1);
  }
  const school = finish();
  school.material.transparent = true;
  school.material.opacity = 0.45;
  scene.add(school);
  const gulls = model();
  for (let i = 0; i < 5; i++) for (const sign of [-1, 1]) {
    gulls.box(0xfffaf3, i * 1.53 + sign * 0.21, 5 + Math.sin(i * 31) * 0.43, -8 + Math.cos(i), 0.5, 0.065, 0.17, sign * 0.42);
  }
  const birds = gulls.finish();
  scene.add(birds);
  const spiral = new T.Group();
  for (let i = 0; i < 5; i++) {
    const arc = new T.Mesh(new T.TorusGeometry(1 + i * 0.23, 0.035, 4, 36, Math.PI * 1.32), new T.MeshBasicMaterial({ color: i % 2 ? 0x4fe9e6 : 0xe7fff7 }));
    arc.rotation.set(Math.PI / 2, 0, i * 2.4);
    spiral.add(arc);
  }
  scene.add(spiral);
  const surface = scene.children.filter(o => !(o instanceof T.Light));
  const tank = new T.Mesh(new T.SphereGeometry(28, 24, 16), new T.ShaderMaterial({
    side: T.BackSide, uniforms: { t: { value: 0 } },
    vertexShader: 'varying vec3 p; void main(){p=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec3 p;uniform float t;
      void main(){
        float ray=pow(max(0.,sin(p.x*.62-p.y*.27+t*.4)),8.);
        float h=smoothstep(-18.,6.,p.y);
        gl_FragColor=vec4(mix(vec3(.015,.05,.14),vec3(.02,.52,.62),h)+ray*.09*h,1.);
      }`,
  }));
  scene.add(tank);
  const bubbles = model();
  for (let i = 0; i < 38; i++) {
    const r = 0.018 + i % 4 * 0.014;
    bubbles.ball(0x93f2ff, Math.sin(i * 22.51) * 7, Math.sin(i * 1.37) * 9, -1.5, r, r, r);
  }
  const spray = bubbles.finish();
  scene.add(spray);

  let trophy: ReturnType<typeof specimen> | undefined, shown = -1, gilded = false;
  let width = 0, height = 0, last = 0, slow = 0, lite = software;
  function draw(view: Picture, now: number) {
    const dt = now - last;
    // With no GPU the readback alone can stall input on both players' screens. Keep the meter in the DOM,
    // ticking independently of how often the scene can draw.
    if (dt < (software ? 480 : lite ? 31 : 15)) return;
    if (!lite && dt > 32 && dt < 500 && ++slow > 35) { lite = true; width = 0; }
    last = now;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    if (width !== w || height !== h) {
      width = w; height = h;
      const ratio = Math.min(devicePixelRatio, lite ? 1 : 1.65, Math.sqrt((software ? 150000 : lite ? 360000 : 2200000) / (w * h)));
      renderer.setSize(Math.round(w * ratio), Math.round(h * ratio), false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    }
    const t = view.age;
    const narrow = Math.min(1, w / h);
    const space = Math.min(1.7, w / h);
    const scale = Math.min(1.21, narrow * 1.37);
    camera.position.set(0, 4.65, 11);
    camera.lookAt(0, 2.12, 0);
    for (const o of surface) o.visible = true;
    sea.draw(t, view.storm, view.depth, w / h);
    school.position.set((t * 0.93 % 23) - 11.5, 0.062, 2 + Math.sin(t * 0.52));
    birds.position.x = 16 - t * 1.3 % 39;
    birds.position.y = Math.sin(t * 1.82) * 0.24;
    if (view.tank) for (const o of surface) o.visible = false;
    tank.visible = spray.visible = view.tank;
    tank.material.uniforms.t!.value = t;
    spray.position.y = (t % 8) - 2;
    const whirl = new T.Vector3(0.95 * space, 0.14, -1.15);
    spiral.visible = view.salvage && !view.tank;
    spiral.position.copy(whirl);
    spiral.rotation.y = -2.6 * t;
    spiral.scale.setScalar(scale * (0.8 + 0.055 * Math.sin(t * 5)));
    for (const [key, obj] of fleet) if (!view.boats.some(v => v.key === key)) {
      dispose(obj.group); fleet.delete(key);
    }
    for (const wake of sea.wakes) wake.z = 0;
    view.boats.forEach((v, i) => {
      const mine = i === 0;
      let obj = fleet.get(v.key);
      if (!obj || obj.v.hull !== v.hull || obj.v.net !== v.net || obj.v.name !== v.name) {
        if (obj) dispose(obj.group);
        obj = launch(v, mine);
        fleet.set(v.key, obj);
        scene.add(obj.group);
      }
      const { group, hull, tag, bobber, line, points } = obj;
      group.visible = !view.tank;
      const row = Math.floor((i - 1) / 3);
      const side = i % 3 === 1 ? 1 : i % 3 === 2 ? -1 : 0;
      const size = scale * (mine ? 1.07 : 0.94) * (1 + v.hull * (narrow < 0.9 ? 0.01 : 0.045));
      const strain = v.pulling ? 0.14 + Math.cos(t * 3) * 0.11 : 0;
      const x = (mine ? -1.55 : side * (2.5 + row * 0.56)) * space * (1 - strain) + Math.sin(t * 0.67 + i) * 0.13;
      const z = mine ? -0.5 : -5.3 - row * 5.2 - (side === 0 ? 1.64 : 0);
      hull.position.set(x, Math.sin(2 * t + i) * (view.storm ? 0.17 : 0.074), z);
      hull.rotation.set(Math.sin(t * 1.8 + i) * 0.049, (x > 0 ? Math.PI : 0) - 0.19 + Math.sin(t * 0.62) * 0.078, Math.cos(t * 2 + i) * 0.068);
      hull.scale.setScalar(size);
      tag.visible = !mine && view.prize < 0;
      tag.position.set(x, size * (v.hull ? 3.65 : 2.65), z);
      tag.scale.setScalar(1).multiply(new T.Vector3(3.8, 0.71, 1)).multiplyScalar(Math.min(1, narrow * 1.18));
      const wake = sea.wakes[i];
      if (wake) wake.set(x, z, size);
      const target = v.cast || v.pulling ? 1 : 0;
      obj.cast += Math.sign(target - obj.cast) * Math.min(Math.abs(target - obj.cast), dt / 430);
      line.visible = bobber.visible = obj.cast > 0;
      if (line.visible) {
        const tip = hull.localToWorld(new T.Vector3(2.04, 2.14, 0.22));
        const end = v.pulling ? whirl : new T.Vector3(x + (x > 0 ? -1 : 1) * size * 3.04, 0.08 + Math.sin(t * 3) * 0.076, z + 0.93);
        bobber.position.lerpVectors(tip, end, obj.cast);
        bobber.position.y += Math.sin(obj.cast * Math.PI) * 1.28;
        for (let j = 0; j < points.length; j++) {
          const f = j / (points.length - 1);
          points[j]!.lerpVectors(tip, bobber.position, f).y -= Math.sin(f * Math.PI) * (v.pulling ? 0.08 : 0.37);
        }
        line.geometry.setFromPoints(points);
      }
    });
    if (view.prize !== shown || gilded !== view.gold) {
      if (trophy) dispose(trophy);
      shown = view.prize; gilded = view.gold;
      trophy = shown < 0 ? undefined : specimen(shown, gilded);
      if (trophy) scene.add(trophy);
    }
    if (trophy) {
      const f = Math.min(1, view.raised / 0.67);
      const big = shown >= 25;
      trophy.position.set(view.tank ? 0 : big ? 0.14 * space : 1.12 * space,
        view.tank ? 2.65 : -0.5 + 2.84 * f + 0.82 * Math.sin(f * Math.PI), view.tank ? 1 : 1.5);
      trophy.position.y += Math.sin(t * 3) * 0.12;
      trophy.rotation.set(0.08, view.tank ? view.rotation + t * 0.42 : -0.39 + f * 2 * Math.PI, 0.12 * Math.sin(t * 4));
      trophy.scale.setScalar((view.tank ? 1.48 : big ? 1.54 : 0.83) * Math.min(1, narrow * 1.4));
    }
    renderer.render(scene, camera);
  }
  return { draw, close() { dispose(scene); renderer.dispose(); } };
}
