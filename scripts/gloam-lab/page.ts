// Draws the game's own figures on a chequered ground under a plain sun, a frame at a time: for lab.mjs, which makes
// films and strips of it. None of the game's light: this is about how they move.
import * as THREE from 'three';
import { bodyAt, floorAt, walk } from '@gloam/core/gloam';
import { litUniforms, noiseTexture } from '@gloam/client/gloamlight';
import { growModels, THING_SKINS } from '@gloam/client/gloammodels';
import { PEOPLE, growHead, growLids, paintFace } from '@gloam/client/gloamheads';
import { skinTexture } from '@gloam/client/gloamskins';
import { createFolk, type Walker } from '@gloam/client/gloamfolk';
import { BEAST_SKINS, growBeasts } from '@gloam/client/gloambeasts';
import { SKINS } from '@gloam/client/gloamtypes';
import { faunaMesh } from '@gloam/client/gloamfauna';
import { FLORA_SKINS } from '@gloam/client/gloamflora';
import { BEASTS, type Now } from './beasts';
import { CASES, wishOf } from './cases';
import { playerOf } from './chance';
import { landOf } from './measure';

const canvas = document.querySelector('canvas')!;
export const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
const r = renderer; r.setSize(canvas.clientWidth, canvas.clientHeight, false); r.outputColorSpace = THREE.LinearSRGBColorSpace;
const SUN = new THREE.Vector3(0.5, 0.75, 0.55).normalize(), skins = { value: null as THREE.Texture | null }, eye = { value: new THREE.Vector3() };
/** The wool a friend's hart wears takes their colour: the skin it is, and a dye by its hue, as wool takes it (madder, if none is said). */
const WOOL = `${SKINS.indexOf('wool' as never)}.`, dyeOf = (hue?: string) => new THREE.Color().setHSL(Number(hue ?? 0), 0.46, 0.39, THREE.SRGBColorSpace);
export const seen = { skins, eye };
/** The game's figures bend and swing in their own vertex shader; this is the same with a simple light. */
export const dress = (m: THREE.Mesh, look: { seen: THREE.ShaderMaterial }) => {
  const u = look.seen.uniforms;
  m.material = new THREE.ShaderMaterial({
    side: THREE.DoubleSide, glslVersion: THREE.GLSL3, uniforms: { uSkins: skins, uSun: { value: SUN }, uEye: eye, uBend: u.uBend!, uFree: u.uFree!, uLeft: u.uLeft!, uOwn: u.uOwn!, uDye: (u as { uDye?: THREE.IUniform }).uDye ?? { value: new THREE.Color(1, 1, 1) } },
    vertexShader: `in vec3 color, tile; in vec4 trait; uniform vec4 uBend; uniform mat4 uFree, uLeft; uniform vec3 uDye; out vec3 vC, vN, vT, vP;
      vec3 folded(vec3 p, float by) { float s = sin(by), c = cos(by); return vec3(p.x, c * p.y - s * p.z, s * p.y + c * p.z); }
      void main() {
        vec3 at = position, up = normal; mat4 hangs = trait.x < 0. ? uLeft : uFree; vec3 swings = hangs[3].xyz;
        if (hangs[3].w > .5) swings.z = mix(min(swings.z, .01), max(swings.z, -.01), smoothstep(-.06, .06, at.z));
        at = mix(at, mat3(hangs) * at + swings, abs(trait.x)); up = mix(up, mat3(hangs) * up, abs(trait.x));
        float near = uBend.y * (1. - smoothstep(uBend.x - .06, uBend.x + .06, at.y)), end = uBend.w * (1. - smoothstep(uBend.z - .03, uBend.z + .03, at.y));
        at.y -= uBend.z; at = folded(at, end); at.y += uBend.z - uBend.x; at = folded(at, near); at.y += uBend.x; up = folded(up, near + end);
        vec4 p = modelMatrix * vec4(at, 1.); vP = p.xyz; vN = mat3(modelMatrix) * up; vC = color * (floor(tile.z + .5) == ${WOOL} ? uDye : vec3(1.)); vT = tile; gl_Position = projectionMatrix * viewMatrix * p;
      }`,
    fragmentShader: `precision highp float; precision highp sampler2DArray; uniform sampler2DArray uSkins; uniform vec3 uSun, uEye, uOwn; in vec3 vC, vN, vT, vP; out vec4 o;
      void main() {
        vec4 t = texture(uSkins, vec3(vT.xy, floor(vT.z + .5))); if (t.a < .5) discard;
        vec3 n = normalize(vN); if (dot(n, normalize(uEye - vP)) < 0.) n = -n;
        vec3 a = t.rgb * vC * uOwn, c = a * vec3(3.2, 2.8, 2.2) * max(dot(n, uSun), 0.) + a * mix(vec3(.45, .46, .44), vec3(.75, .85, 1.), n.y * .5 + .5);
        o = vec4(pow(c / (1. + c * .35), vec3(1. / 2.2)), 1.);
      }`,
  });
};
/** Squares of half a metre: what slides on them is seen at once. */
export const ground = new THREE.ShaderMaterial({
  vertexShader: 'varying vec3 vP; void main() { vP = (modelMatrix * vec4(position, 1.)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.); }',
  fragmentShader: 'varying vec3 vP; uniform vec2 uAt, uFades; void main() { vec2 q = floor(vP.xz * 2.); float k = mod(q.x + q.y, 2.), far = smoothstep(uFades.x, uFades.y, distance(vP.xz, cameraPosition.xz)), d = distance(vP.xz, uAt); gl_FragColor = vec4(mix(vec3(.44, .5, .36) + .07 * mix(k, .5, far), vec3(.16, .2, .14), .55 * smoothstep(.42, .1, d)), 1.); }',
  uniforms: { uAt: { value: new THREE.Vector2() }, /** Between which distances the squares blur into one. */ uFades: { value: new THREE.Vector2(5, 16) } },
});
export const models = growModels(); models.folk.heads.push(...PEOPLE.map((_, k) => growHead(k))); models.folk.lids.push(...PEOPLE.map((_, k) => growLids(k)));
type Job = { name: string; from: string; from2?: number; to2?: number; fps: number; label: string; person: number; bare: boolean };

/** Where the eye is, from the body: right, up, back, and how far over the ground it looks. By `game` it is the player's. */
const EYES: Record<string, { at: [number, number, number]; to: number; fov: number; turns: number }> = {
  back: { at: [0, 1.1, 5.2], to: 0.85, fov: 26, turns: 1 }, side: { at: [5.2, 1, 0], to: 0.85, fov: 26, turns: 1 }, front: { at: [0.9, 1.1, -5.2], to: 0.85, fov: 26, turns: 1 },
  low: { at: [0, 0.45, 3.6], to: 0.45, fov: 22, turns: 1 }, game: { at: [0, 2.3, 4.6], to: 1.3, fov: 55, turns: 0 }, top: { at: [0, 6, 0.01], to: 0.5, fov: 26, turns: 1 },
};
const began = async (job: Job) => {
  skins.value ??= await skinTexture(async () => undefined, THING_SKINS, FLORA_SKINS, BEAST_SKINS, { face: paintFace });
  // `hunt:7` is the seventh of the players at random, on the real island.
  const wild = /^hunt:(\d+)$/.exec(job.name), p = wild ? playerOf(Number(wild[1])) : null, c = p ? { lasts: 40, keys: [] } : CASES[job.name]; if (!c) throw new Error(`no case "${job.name}": ${Object.keys(CASES).join(' ')} hunt:1…`);
  const FLAT = c.sea ? -c.sea : 60, slope = c.slope ?? 0, land = p?.land ?? landOf(slope, FLAT), scene = new THREE.Scene(), none = new THREE.Texture(), lit = litUniforms(noiseTexture(), none, none, none, none);
  scene.background = new THREE.Color(0.62, 0.72, 0.8);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(400, 400).rotateX(-Math.PI / 2), ground); floor.position.y = FLAT; floor.rotation.x = -Math.atan(slope); scene.add(floor);
  if (c.sea) { const sea = new THREE.Mesh(new THREE.PlaneGeometry(400, 400).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.1, 0.24, 0.3), transparent: true, opacity: 0.62 })); sea.renderOrder = 9; scene.add(sea); }
  /** The island under them, as far as the eye needs it. */
  const grow = (x: number, z: number) => { const g = new THREE.PlaneGeometry(70, 70, 140, 140).rotateX(-Math.PI / 2).translate(Math.round(x), 0, Math.round(z)), at = g.getAttribute('position'); for (let i = 0; i < at.count; i++) at.setY(i, floorAt(land, at.getX(i), at.getZ(i))); floor.geometry.dispose(); floor.geometry = g; floor.position.y = 0; floor.userData.at = [x, z]; };
  const ship = new THREE.Object3D(); ship.position.set(40, 0, 0); ship.updateMatrixWorld(true);
  const folk = createFolk({ scene, lit, folk: models.folk, land, soft: false, casts: dress as never, forget: () => undefined, ship, seats: [[0, 0.6, 2]], pod: growBeasts().pod, afloat: () => 0, tiller: (_a, o) => o.set(0, 1, 2), drips: () => undefined, sprays: () => undefined, rest: () => null } as never);
  const b = p?.b ?? bodyAt(land, 0, 0, 0), cam = new THREE.PerspectiveCamera(26, canvas.width / canvas.height, 0.1, 400), v = new THREE.Vector3(), dt = 1 / 60, colour = new THREE.Color().setHSL(0.02, 0.5, 0.45);
  let t = p ? 0 : -1, turned = b.yaw, high = 0;
  const to = (till: number) => {
    for (let by = dt; t < till - 1e-6; t += by) {
      const wish = t < 0 ? { x: 0, z: 0, run: false, jump: false } : wishOf(c, t, dt);
      if (p) by = p.step(); else walk(land, b, wish, [], dt);
      const w: Walker = { key: 'one', look: job.person, x: b.x, y: b.y, z: b.z, yaw: b.yaw, speed: Math.hypot(b.vx, b.vz), lamp: false, air: !b.ground && !b.swims, swims: b.swims, ...(c.sneaks ? { sneaks: true } : {}), ...(c.pods ? { pods: c.pods } : {}), colour };
      folk.draw([w], 20 + t, 'nobody', v.set(b.x, b.y + 50, b.z), [], []);
      turned += (b.yaw - turned) * (1 - Math.exp(-3 * by)); high += (b.y - FLAT - slope * b.z - high) * 0.1;
    }
  };
  const draw = () => {
    // (The eye comes round after them, or nothing would be seen to turn.)
    const e = EYES[job.from] ?? EYES.back!, yaw = e.turns ? turned : p?.yaw ?? -(c.looks?.(t) ?? 0), [x, y, z] = e.at, low = p ? b.y : c.sea ? b.y + 0.35 : FLAT + slope * b.z;
    if (p && Math.hypot(b.x - (floor.userData.at?.[0] ?? 1e9), b.z - (floor.userData.at?.[1] ?? 1e9)) > 12) grow(b.x, b.z);
    cam.fov = e.fov; cam.updateProjectionMatrix();
    cam.position.set(b.x + Math.cos(yaw) * x + Math.sin(yaw) * z, 0, b.z - Math.sin(yaw) * x + Math.cos(yaw) * z); cam.position.y = Math.max(low, p ? floorAt(land, cam.position.x, cam.position.z) : c.sea ? low : FLAT + slope * cam.position.z) + y; cam.lookAt(b.x, low + e.to, b.z);
    cam.updateMatrixWorld(); eye.value.copy(cam.position); (ground.uniforms.uAt!.value as THREE.Vector2).set(b.x, b.z); ground.uniformsNeedUpdate = true;
    scene.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && models.folk.lids.includes(m.geometry as never)) m.material = (o.parent!.children[0] as THREE.Mesh).material; if (job.bare && m.isMesh && m.geometry.getAttribute('tile') === models.folk.cloak.model.getAttribute('tile')) m.visible = false; });
    r.render(scene, cam);
  };
  return { lasts: c.lasts, to, draw, done: () => folk.dispose() };
};
/** A hart of `beasts.ts`, by `hart:walk`. Its parts are instances: each is set where the game's own code has it. */
const beganBeast = async (job: Job) => {
  skins.value ??= await skinTexture(async () => undefined, THING_SKINS, FLORA_SKINS, BEAST_SKINS, { face: paintFace });
  // Who is ridden wears what a friend's hart does.
  const [kind, move = '', worn, hue] = job.name.split(':'), rides = kind === 'rider', wears = worn || rides ? dyeOf(hue) : undefined, c = BEASTS[move]; if (!c) throw new Error(`no hart "${job.name}": ${Object.keys(BEASTS).map((k) => `hart:${k}`).join(' ')}`);
  const slope = c.slope ?? 0, land = landOf(slope, 60), scene = new THREE.Scene(), none = new THREE.Texture(), lit = litUniforms(noiseTexture(), none, none, none, none);
  scene.background = new THREE.Color(0.62, 0.72, 0.8);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(400, 400).rotateX(-Math.PI / 2), ground); floor.position.y = 60; floor.rotation.x = -Math.atan(slope); scene.add(floor);
  const instanced = new THREE.ShaderMaterial({
    side: THREE.DoubleSide, glslVersion: THREE.GLSL3, uniforms: { uSkins: skins, uSun: { value: SUN }, uEye: eye },
    vertexShader: `in vec3 color, tile, dye; out vec3 vC, vN, vT, vP; void main() { mat4 m = modelMatrix * instanceMatrix; vec4 p = m * vec4(position, 1.); vP = p.xyz; vN = mat3(m) * normal; vC = color * (floor(tile.z + .5) == ${WOOL} && dye.r + dye.g + dye.b > 0. ? dye : vec3(1.)); vT = tile; gl_Position = projectionMatrix * viewMatrix * p; }`,
    fragmentShader: `precision highp float; precision highp sampler2DArray; uniform sampler2DArray uSkins; uniform vec3 uSun, uEye; in vec3 vC, vN, vT, vP; out vec4 o;
      void main() { vec4 t = texture(uSkins, vec3(vT.xy, floor(vT.z + .5))); if (t.a < .5) discard; vec3 n = normalize(vN); if (dot(n, normalize(uEye - vP)) < 0.) n = -n;
        vec3 a = t.rgb * vC, c = a * vec3(3.2, 2.8, 2.2) * max(dot(n, uSun), 0.) + a * mix(vec3(.45, .46, .44), vec3(.75, .85, 1.), n.y * .5 + .5); o = vec4(pow(c / (1. + c * .35), vec3(1. / 2.2)), 1.); }`,
  });
  const look = { seen: instanced, shade: instanced, lit } as never, fauna = faunaMesh(growBeasts(), land, look, (mesh) => { mesh.material = instanced; scene.add(mesh); }, () => 0);
  const b: Now = { x: 0, z: 0, yaw: 0, speed: 0, way: 0, graze: 0 }, cam = new THREE.PerspectiveCamera(26, canvas.width / canvas.height, 0.1, 400), v = new THREE.Vector3(), dt = 1 / 60, size = c.size ?? 1;
  const none2 = new THREE.Object3D(), folk = rides ? createFolk({ scene, lit, folk: models.folk, land, soft: false, casts: dress as never, forget: () => undefined, ship: none2, seats: [[0, 0.6, 2]], backOf: (key: string) => fauna.back(key), pod: growBeasts().pod, afloat: () => 0, tiller: (_a: number, o: THREE.Vector3) => o.set(0, 1, 2), drips: () => undefined, sprays: () => undefined, rest: () => null } as never) : null;
  let t = -1, turned = 0, cx = 0, cz = 0;
  const to = (till: number) => {
    for (; t < till - 1e-6; t += dt) {
      c.step(b, t, dt);
      const y = 60 + slope * b.z; fauna.set({ harts: [{ ...b, y, size, crown: c.crown ?? true, ...(rides ? { rider: 'one' } : {}), ...(wears ? { wears } : {}) }], hares: [] }, v.set(b.x, y + 2, b.z), 20 + t, 0, 1);
      // (Before they get on and once they are off they stand on its left, or where the case has them.)
      const on = c.on?.(t) ?? true, [side, back, faces] = on ? [0, 0, 0] : c.stands ?? [-1.05, 0, 0];
      folk?.draw([{ key: 'one', look: job.person, x: b.x + Math.cos(b.yaw) * side + Math.sin(b.yaw) * back, y: y + (b.up ?? 0), z: b.z - Math.sin(b.yaw) * side + Math.cos(b.yaw) * back, yaw: b.yaw + faces, speed: b.speed, lamp: false, air: false, swims: false, ...(on ? { rides: true } : {}), colour: wears! }], 20 + t, 'nobody', v, [], []);
      const k = 1 - Math.exp(-3 * dt); turned += (b.yaw - turned) * k; cx = b.x; cz = b.z;
    }
  };
  const draw = () => {
    // A hart is longer than a man: farther off.
    const e = EYES[job.from] ?? EYES.back!, [x, y, z] = e.at.map((n) => n * (rides ? 1.45 : 1.15)) as [number, number, number], low = 60 + slope * cz;
    cam.fov = e.fov; cam.updateProjectionMatrix();
    cam.position.set(cx + Math.cos(turned) * x + Math.sin(turned) * z, low + y, cz - Math.sin(turned) * x + Math.cos(turned) * z); cam.lookAt(cx, low + (rides ? 1.25 : 0.95) * size, cz);
    cam.updateMatrixWorld(); eye.value.copy(cam.position); (ground.uniforms.uAt!.value as THREE.Vector2).set(cx, cz); ground.uniformsNeedUpdate = true;
    r.render(scene, cam);
  };
  return { lasts: c.lasts, to, draw, done: () => { fauna.dispose(); folk?.dispose(); } };
};
const start = (job: Job) => (/^(hart|rider):/.test(job.name) ? beganBeast(job) : began(job));
/** What stands on the turntable: by name from the game's models, or the hart put together as it stands. */
const shown = (name: string): THREE.Object3D => {
  const [what, which = '0', hue] = name.split(':') as [string, string?, string?], all = new THREE.Group(), own = { value: new THREE.Color(1, 1, 1) }, still = () => ({ seen: { uniforms: { uBend: { value: new THREE.Vector4(-9, 0, -9, 0) }, uFree: { value: new THREE.Matrix4() }, uLeft: { value: new THREE.Matrix4() }, uOwn: own, uDye: { value: dyeOf(hue) } } } }) as never;
  const put = (model: THREE.BufferGeometry, into: THREE.Object3D, at: readonly number[] = [0, 0, 0], mirror = 1) => { const g = new THREE.Group(), m = new THREE.Mesh(model); g.position.set(at[0]! * mirror, at[1]!, at[2]!); dress(m, still()); g.add(m); into.add(g); return g; };
  if (what === 'hart') {
    // `hart:worn` wears what a friend's hart does, `hart:doe` the same without a crown; a number after it is the wool's hue.
    const h = growBeasts().hart, j = h.joints, doe = which === 'doe'; put(h.body, all, j.body); put(h.tail, all, j.tail); const neck = put(h.neck, all, j.neck); if (!doe) put(h.crown, neck);
    if (which === 'worn' || doe) { put(h.worn.back, all, j.body); put(h.worn.neck, neck); if (!doe) put(h.worn.crown, neck); }
    for (const s of [1, -1]) { const side = new THREE.Group(); side.scale.x = s; all.add(side); put(h.fore[2], put(h.fore[1], put(h.fore[0], side, j.fore), j.knee), j.foreHoof); put(h.hind[2], put(h.hind[1], put(h.hind[0], side, j.hind), j.hock), j.hindHoof); const ear = new THREE.Group(); ear.scale.x = s; neck.add(ear); put(h.ear, ear, j.ear); }
    return all;
  }
  const of = what === 'pod' ? growBeasts().pod : (models as unknown as Record<string, unknown>)[what], model = Array.isArray(of) ? of[Number(which)] : of;
  if (!(model instanceof THREE.BufferGeometry)) throw new Error(`no model "${name}": hart hart:worn hart:doe pod ${Object.entries(models).filter(([, m]) => Array.isArray(m) || m instanceof THREE.BufferGeometry).map(([k, m]) => (Array.isArray(m) ? `${k}:0…${m.length - 1}` : k)).join(' ')}`);
  put(model as THREE.BufferGeometry, all, what === 'pod' ? [0, 0.3, 0] : undefined); return all;
};
const paper = document.createElement('canvas'), g = paper.getContext('2d')!;
const write = (text: string, x: number, y: number) => { g.font = '13px sans-serif'; g.fillStyle = '#123'; g.fillText(text, x + 6, y + 15); };
let film: { of: Awaited<ReturnType<typeof began>>; job: Job; i: number } | null = null;
Object.assign(window, { lab: {
  begin: async (job: Job) => { film?.of.done(); film = { of: await start(job), job, i: Math.round((job.from2 ?? 0) * job.fps) }; paper.width = canvas.width; paper.height = canvas.height; return Math.round((job.to2 ?? film.of.lasts) * job.fps) - film.i; },
  next: (n: number) => Array.from({ length: n }, () => { const { of, job } = film!; of.to(film!.i++ / job.fps); of.draw(); g.drawImage(canvas, 0, 0); write(`${job.label}  ${((film!.i - 1) / job.fps).toFixed(2)}`, 0, 0); return paper.toDataURL('image/jpeg', 0.92); }),
  /** A model from all round, `n` times. */
  turn: async (job: { name: string; n: number; cols: number; up?: number }) => {
    skins.value ??= await skinTexture(async () => undefined, THING_SKINS, FLORA_SKINS, BEAST_SKINS, { face: paintFace });
    const scene = new THREE.Scene(), it = shown(job.name), w = canvas.width, h = canvas.height; scene.background = new THREE.Color(0.62, 0.72, 0.8); scene.add(it, new THREE.Mesh(new THREE.PlaneGeometry(200, 200).rotateX(-Math.PI / 2), ground));
    const box = new THREE.Box3().setFromObject(it), mid = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3()), cam = new THREE.PerspectiveCamera(26, w / h, 0.05, 400), far = (size.length() * 0.48) / Math.tan((13 * Math.PI) / 180) / Math.min(1, w / h);
    let corners = 0; it.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) corners += (m.geometry.index?.count ?? m.geometry.getAttribute('position').count) / 3; });
    paper.width = job.cols * w; paper.height = Math.ceil(job.n / job.cols) * h; (ground.uniforms.uAt!.value as THREE.Vector2).set(mid.x, mid.z); ground.uniformsNeedUpdate = true;
    for (let i = 0; i < job.n; i++) { const a = (i / job.n) * 2 * Math.PI, x = (i % job.cols) * w, y = Math.floor(i / job.cols) * h; cam.position.set(mid.x + Math.sin(a) * far, mid.y + far * (job.up ?? 0.25), mid.z - Math.cos(a) * far); cam.lookAt(mid); cam.updateMatrixWorld(); eye.value.copy(cam.position); r.render(scene, cam); g.drawImage(canvas, x, y); write(`${job.name}  ${Math.round((a * 180) / Math.PI)}°`, x, y); }
    return { picture: paper.toDataURL(), note: `${corners} triangles, ${size.toArray().map((v) => v.toFixed(2)).join(' × ')} m` };
  },
  strip: async (job: Job & { n: number; cols: number }) => {
    const of = await start(job), a = job.from2 ?? 0, b = job.to2 ?? of.lasts, w = canvas.width, h = canvas.height;
    paper.width = job.cols * w; paper.height = Math.ceil(job.n / job.cols) * h;
    for (let i = 0; i < job.n; i++) { const t = a + ((b - a) * i) / job.n, x = (i % job.cols) * w, y = Math.floor(i / job.cols) * h; of.to(t); of.draw(); g.drawImage(canvas, x, y); write(`${job.label}  ${t.toFixed(2)}`, x, y); }
    of.done(); return paper.toDataURL();
  },
} });
