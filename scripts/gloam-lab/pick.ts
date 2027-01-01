// A page to choose a walk on: the game's figure beside itself, each with another recorded round, going at the game's own
// paces. Drag to go round them, tap a letter to come close. Made by `lab.mjs pick` as one file that needs nothing else.
import * as THREE from 'three';
import { litUniforms, noiseTexture } from '@gloam/client/gloamlight';
import { THING_SKINS } from '@gloam/client/gloammodels';
import { paintFace } from '@gloam/client/gloamheads';
import { skinTexture } from '@gloam/client/gloamskins';
import { createFolk, type Walker } from '@gloam/client/gloamfolk';
import { BEAST_SKINS } from '@gloam/client/gloambeasts';
import { dress, ground, models, renderer as r, seen } from './page';
import { landOf } from './measure';

type Choice = { name: string; take: string }; type Pace = { name: string; speed: number; of: Choice[] };
declare global { interface Window { paces: Pace[] } }
const LETTERS = ['Now', 'A', 'B', 'C', 'D', 'E', 'F'];
const $ = <T extends HTMLElement>(q: string) => document.querySelector<T>(q)!, canvas = $<HTMLCanvasElement>('canvas'), FLAT = 60;
/** How far apart they go: closer on a phone held upright, or they would be tiny. */
const GAP = innerWidth < innerHeight ? 1.05 : 1.6;
const land = landOf(0, FLAT), ship = new THREE.Object3D(); ship.position.set(400, 0, 0); ship.updateMatrixWorld(true);
const none = new THREE.Texture(), lit = litUniforms(noiseTexture(), none, none, none, none), cam = new THREE.PerspectiveCamera(28, 1, 0.1, 400), v = new THREE.Vector3();
let scene = new THREE.Scene(), crew: { folk: ReturnType<typeof createFolk>; w: Walker; label: HTMLElement; own: THREE.Group }[] = [], pace = 0, one = -1, slow = 1, time = 20, round = 0.55, high = 0.16, far = 9, aim = 0, near = 1;
const buttons = (into: string, names: string[], chosen: () => number, choose: (i: number) => void) => {
  const box = $(into); box.replaceChildren(...names.map((n, i) => { const b = document.createElement('button'); b.textContent = n; b.onclick = () => { choose(i); show(); }; return b; }));
  return () => [...box.children].forEach((b, i) => b.setAttribute('aria-pressed', String(i === chosen())));
};
const begin = () => {
  for (const c of crew) { c.folk.dispose(); c.label.remove(); } scene = new THREE.Scene(); scene.background = new THREE.Color(0.62, 0.72, 0.8);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(900, 900).rotateX(-Math.PI / 2), ground); floor.position.y = FLAT; scene.add(floor);
  const p = window.paces[pace]!;
  crew = p.of.map((c, i) => {
    window.take = c.take; const colour = new THREE.Color().setHSL([0.02, 0.57, 0.1, 0.33, 0.78][i % 5]!, 0.5, 0.42), x = (i - (p.of.length - 1) / 2) * GAP;
    const own = new THREE.Group(); scene.add(own);
    const folk = createFolk({ scene: own, lit, folk: models.folk, land, soft: false, casts: dress as never, forget: () => undefined, ship, seats: [[0, 0.6, 2]], afloat: () => 0, tiller: (_a: unknown, o: THREE.Vector3) => o.set(0, 1, 2), drips: () => undefined, sprays: () => undefined, rest: () => null } as never);
    const w: Walker = { key: `p${i}`, look: 0, x, y: FLAT, z: 200, yaw: 0, speed: 0, lamp: false, air: false, swims: false, colour };
    const label = document.createElement('button'); label.className = 'tag'; label.textContent = LETTERS[i]!; label.onclick = () => { one = one === i ? -1 : i; show(); }; document.body.append(label);
    folk.draw([w], time, 'nobody', v.set(x, FLAT + 50, 200), [], []); return { folk, w, label, own };
  });
};
let lit2 = () => {};
const show = () => {
  const p = window.paces[pace]!;
  const a = buttons('#pace', window.paces.map((q) => q.name), () => pace, (i) => { if (i !== pace) { pace = i; one = -1; begin(); } });
  const b = buttons('#who', ['All', ...p.of.map((_, i) => LETTERS[i]!)], () => one + 1, (i) => { one = i - 1; });
  const c = buttons('#view', ['Behind', 'Side', 'Front', 'Slow'], () => -1, (i) => { if (i < 3) { round = [0, Math.PI / 2, Math.PI - 0.35][i]!; high = [0.2, 0.06, 0.1][i]!; } else slow = slow === 1 ? 0.3 : 1; });
  lit2 = () => { a(); b(); c(); $('#view').lastElementChild!.setAttribute('aria-pressed', String(slow < 1)); $('#what').textContent = one < 1 ? '' : `${LETTERS[one]} · ${p.of[one]!.name}`; }; lit2();
};
const held = new Map<number, [number, number]>(); let apart = 0;
canvas.onpointerdown = (e) => { canvas.setPointerCapture(e.pointerId); held.set(e.pointerId, [e.clientX, e.clientY]); apart = 0; };
canvas.onpointerup = canvas.onpointercancel = (e) => { held.delete(e.pointerId); apart = 0; };
canvas.onpointermove = (e) => {
  const was = held.get(e.pointerId); if (!was) return; held.set(e.pointerId, [e.clientX, e.clientY]);
  if (held.size === 1) { round -= (e.clientX - was[0]) * 0.008; high = Math.min(1.2, Math.max(0.02, high + (e.clientY - was[1]) * 0.005)); }
  else { const [a, b] = [...held.values()] as [[number, number], [number, number]], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (apart) near = Math.min(2.5, Math.max(0.4, near * (apart / d))); apart = d; }
};
canvas.onwheel = (e) => { e.preventDefault(); near = Math.min(2.5, Math.max(0.4, near * Math.exp(e.deltaY * 0.001))); };
const step = (dt: number) => {
  const speed = window.paces[pace]!.speed; time += dt;
  for (const { folk, w } of crew) { w.z -= speed * dt; w.speed = speed; if (w.z < -230) w.z = 230; folk.draw([w], time, 'nobody', v.set(w.x, FLAT + 50, w.z), [], []); }
  scene.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && models.folk.lids.includes(m.geometry as never)) m.material = (o.parent!.children[0] as THREE.Mesh).material; });
};
const draw = (ease: number) => {
  const w = canvas.clientWidth, h = canvas.clientHeight, dpr = Math.min(devicePixelRatio, 2); if (r.domElement.width !== Math.round(w * dpr)) { r.setPixelRatio(dpr); r.setSize(w, h, false); } cam.aspect = w / h; cam.updateProjectionMatrix();
  const z = crew[0]!.w.z, tall = Math.tan((cam.fov * Math.PI) / 360), wide = one < 0 ? (crew.length * GAP * (0.35 + 0.65 * Math.abs(Math.cos(round)))) / 2 : 0.9, fit = Math.max(1.25 / tall, wide / (tall * cam.aspect)) + (one < 0 ? crew.length * GAP * 0.5 * Math.abs(Math.sin(round)) : 0);
  aim += ((one < 0 ? 0 : crew[one]!.w.x) - aim) * ease; far += (fit * near - far) * ease;
  crew.forEach((c, i) => { c.own.visible = one < 0 || i === one; });
  cam.position.set(aim + Math.sin(round) * Math.cos(high) * far, FLAT + 0.9 + Math.sin(high) * far, z + Math.cos(round) * Math.cos(high) * far); cam.lookAt(aim, FLAT + 0.9, z); cam.updateMatrixWorld();
  seen.eye.value.copy(cam.position); (ground.uniforms.uAt!.value as THREE.Vector2).set(one < 0 ? 999 : crew[one]!.w.x, z); (ground.uniforms.uFades!.value as THREE.Vector2).set(far, far * 3.5); ground.uniformsNeedUpdate = true;
  r.render(scene, cam);
  crew.forEach((c, i) => { v.set(c.w.x, FLAT + 2.05, c.w.z).project(cam); c.label.style.transform = `translate(${((v.x + 1) / 2) * w}px, ${((1 - v.y) / 2) * h}px) translate(-50%, -50%)`; c.label.hidden = one >= 0 && i !== one; });
};
const start = async () => {
  seen.skins.value ??= await skinTexture(async () => undefined, THING_SKINS, BEAST_SKINS, { face: paintFace });
  begin(); show(); $('#wait').remove(); let last = performance.now();
  for (let i = 0; i < 40; i++) step(1 / 60);
  draw(1);
  if (new URLSearchParams(location.search).has('still')) { Object.assign(window, { pickStep: (n: number, dt: number, set?: { pace?: number; one?: number; round?: number; high?: number }) => { if (set?.pace !== undefined) { pace = set.pace; begin(); for (let i = 0; i < 40; i++) step(1 / 60); } one = set?.one ?? one; round = set?.round ?? round; high = set?.high ?? high; show(); for (let i = 0; i < n; i++) step(dt); draw(1); } }); return; }
  const tick = (now: number) => { const gone = Math.min(0.1, (now - last) / 1000) * slow; last = now; if (gone > 0) { const n = Math.ceil(gone / 0.02); for (let i = 0; i < n; i++) step(gone / n); } draw(0.14); requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
};
void start();
