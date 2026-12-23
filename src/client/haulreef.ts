import * as T from 'three';
import { glide, hoop, model, pole, put, stack, type Point } from './haulkit';
import { skywhale, updateBuddy, type Buddy } from './haulmodels';
import { nameTag, threeColourOf } from './gamekit';
import type { Picture } from './haulview';
import { SEAS } from '../core/haulatlas';
import { marked, region, RESCUE, type Dive } from '../core/hauldive';

const aqua = 0x52fff1, honey = 0xffce52, violet = 0xb783ff;

// The skipper in diving gear, looking along +x like the rest of the crew: a round brass helmet with the face at its
// window, and two tanks on the back, which is the side the chase camera sees.
function diver(tint: number) {
  const m = model(1, true), coat = 0x1f3556, ink = 0x0e1a2c, white = 0xfffaf0, orange = 0xff9422;
  const brass = 0xffc64a, dark = 0xd98a1c;
  const girth = glide([0, .2], [.08, .32], [.22, .385], [.4, .35], [.6, .24]);
  m.body((u, angle) => [girth(.6 * u) * Math.cos(angle), .6 * u, girth(.6 * u) * Math.sin(angle)], 9, [
    { paint: white, cols: 3, until: u => .95 - .3 * u }, { paint: coat, cols: 6 },
  ]);
  m.ball(coat, -.42, .07, 0, .15, .05, .11, -.3);
  // The helmet is a ball with a round window cut out of its front.
  const size = .37, open = .86, y = .84;
  m.skin((u, v) => {
    const a = open + (Math.PI - open) * u, r = size * Math.sin(a), b = 2 * Math.PI * v;
    return [size * Math.cos(a), y + r * Math.cos(b), r * Math.sin(b)];
  }, brass, 9, 18);
  const front = put(size * Math.cos(open), y, 0, 0, Math.PI / 2);
  hoop(m, dark, front, size * Math.sin(open), .036, 18, 5);
  stack(m, put(size * Math.cos(open) - .01, y, 0, 0, 0, -Math.PI / 2),
    [[.29, 0, coat], [.24, .03, white], [.15, .08, white], [0, .105]], undefined, 18);
  m.dome(coat, [.285, y + .19, 0], [1, .75, 0], .1, .1, .03);
  m.ball(orange, .345, y - .08, 0, .07, .032, .064);
  // Collar and its bolts, the valve on top and a small window in either side.
  stack(m, put(0, .5, 0), [[.24, 0, dark], [.33, .02, dark], [.33, .07, dark], [.25, .1]]);
  stack(m, put(0, y + size - .02, 0), [[.09, 0, dark], [.07, .05, dark], [.1, .06, dark], [.1, .09, dark], [0, .1]], undefined, 10);
  for (let i = 0; i < 8; i++) {
    const a = (i + .5) * Math.PI / 4;
    m.ball(brass, .3 * Math.cos(a), .59, .3 * Math.sin(a), .03, .03, .03);
  }
  for (const z of [-1, 1]) {
    m.eye([.312, y + .025, z * .108], [1, .1, z * .35], .056, false);
    m.dome(0xffa3b1, [.292, y - .07, z * .17], [1, -.2, z * .5], .036, .024, .012);
    stack(m, put(-.03, y + .03, z * (size - .025), z * Math.PI / 2),
      [[.13, 0, dark], [.12, .035, dark], [.08, .04, 0x7fe9f2], [0, .045]], undefined, 12);
    // The tanks, with a band in the skipper's colour, and a hose from each.
    stack(m, put(-.42, .13, z * .108, 0, 0, -.08), [[0, 0, ink], [.095, .01, ink], [.1, .06, white], [.1, .16, tint], [.1, .28, white],
      [.095, .36, white], [.04, .42, dark], [.04, .49, dark], [0, .5]], undefined, 11);
    m.limb(ink, [[-.38, .59, z * .11], [-.46, .66, z * .2], [-.41, .77, z * .31], [-.2, .81, z * .29]], [.026],
      { cols: 6, rows: 9 });
    // Flippers held out to the reins, and swim fins trailing on either side.
    m.limb(coat, [[0, .47, z * .27], [.1, .36, z * .48], [.3, .33, z * .52], [.46, .36, z * .4]], [.09, .115, .1, .045],
      { cols: 7, rows: 9, flat: .6 });
    m.limb(coat, [[.02, .1, z * .26], [.1, .05, z * .44], [0, -.03, z * .5]], [.12, .11, .08], { cols: 7, rows: 6 });
    m.plate(orange, [[.06, -.06], [.06, .06], [-.12, .12], [-.44, .19], [-.52, 0], [-.44, -.19], [-.12, -.12]], .05,
      put(0, -.03, z * .51, Math.PI / 2, 0, z * .35), [-.1, 0], 2);
  }
  // One strap around both tanks.
  m.limb(ink, [[-.2, .36, .31], [-.36, .36, .23], [-.5, .36, .12], [-.49, .36, 0], [-.5, .36, -.12], [-.36, .36, -.23], [-.2, .36, -.31]],
    [.022], { cols: 4, rows: 14 });
  return m.finish();
}

// A manta with the skipper on its back. It swims towards -z, and its wings are a mesh of their own.
function manta(tint: number) {
  const group = new T.Group();
  const shade = (f: number, to = 0x142453) => new T.Color(tint).lerp(new T.Color(to), f).getHex();
  const seat = put(0, .18, .12, 0, Math.PI / 2, -.16, .76);
  const deep = shade(.55), pale = shade(.6, 0xffffff);
  const m = model(1, true);
  const wide = glide([0, .2], [.08, .33], [.35, .47], [.7, .28], [.9, .1], [1, .05]);
  const tall = glide([0, .05], [.1, .13], [.4, .22], [.75, .12], [1, .045]);
  m.body((u, angle) => {
    const up = Math.cos(angle);
    return [wide(u) * Math.sin(angle), .02 + tall(u) * up * (up < 0 ? .7 : 1), 1.75 * u - .8];
  }, 14, [{ paint: tint, cols: 4, until: () => 1.2 }, { paint: deep, cols: 1, until: () => 1.75 }, { paint: 0xf2fbff, cols: 3 }]);
  m.limb(deep, [[0, .02, .85], [0, .03, 1.3], [0, .1, 1.75], [0, .06, 2.2]], [.055, .04, .025, .01], { cols: 6, rows: 10 });
  for (const s of [-1, 1]) {
    // The two paddles it steers its food in with, and an eye beside each.
    m.limb(deep, [[s * .22, .02, -.6], [s * .3, .03, -.84], [s * .29, .04, -1.04], [s * .22, .05, -1.16]], [.1, .1, .085, .05], { rows: 9 });
    m.ball(tint, s * .35, .1, -.56, .11, .1, .13);
    m.eye([s * .415, .12, -.645], [s * .8, .25, -.7], .062);
    const hand = new T.Vector3(.45, .36, s * .41).applyMatrix4(seat);
    pole(m, 0xff4d5e, [hand.x, hand.y, hand.z], [s * .3, .08, -.84], .013, .013, 5);
  }
  m.limb(0x1b2a4a, [[-.15, -.03, -.77], [0, -.055, -.82], [.15, -.03, -.77]], [.014], { cols: 5, rows: 8 });
  group.add(m.finish());
  const rider = diver(tint);
  rider.applyMatrix4(seat);
  group.add(rider);
  // The wings sweep back towards their tips. The travelling wave lags further behind at each tip.
  const wing = new T.PlaneGeometry(2, 1, 40, 8);
  const pos = wing.getAttribute('position');
  const colors: number[] = [];
  const lead = glide([0, -.66], [.25, -.6], [.6, -.16], [.85, .3], [1, .86]);
  const trail = glide([0, .62], [.3, .46], [.6, .44], [.85, .66], [1, .9]);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), r = Math.abs(x), v = .5 - pos.getY(i);
    const patch = Math.max(0, 1 - Math.hypot((r - .42) / .2, (v - .35) / .3));
    const c = new T.Color(v < .1 || r > .93 ? pale : v > .85 ? deep : tint).lerp(new T.Color(pale), Math.min(1, 1.6 * patch));
    colors.push(c.r, c.g, c.b);
    pos.setXYZ(i, x * 1.72, 0, lead(r) + (trail(r) - lead(r)) * v);
  }
  wing.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  group.add(new T.Mesh(wing, new T.MeshLambertMaterial({ side: T.DoubleSide, vertexColors: true })));
  function flap(t: number) {
    for (let i = 0; i < pos.count; i++) {
      const x = Math.abs(pos.getX(i));
      pos.setY(i, x * x * .26 * Math.sin(t * 4.8 - x * 1.2 - pos.getZ(i) * .44));
    }
    pos.needsUpdate = true;
    wing.computeVertexNormals();
  }
  return { group, flap };
}

// The water opens up above the reef. Beams move in pairs as the surface refracts the light.
function blue() {
  return new T.Mesh(new T.SphereGeometry(88, 24, 16), new T.ShaderMaterial({
    side: T.BackSide, depthWrite: false, uniforms: { t: { value: 0 }, violet: { value: 0 } },
    vertexShader: 'varying vec3 dir; void main(){dir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec3 dir;uniform float t,violet;
    void main(){
      vec3 r=normalize(dir);
      float y=smoothstep(-.64,.29,r.y);
      float x=(r.x+.28)/(1.31-r.y);
      float a=sin(43.*x+t*.31)+.44*sin(119.*x-t*.24)+.36*cos(217.*x+t*.43);
      vec3 top=mix(vec3(.09,.85,.92),vec3(.58,.33,1.),violet);
      vec3 col=mix(vec3(.012,.026,.13),top,y*y*.84);
      col+=vec3(.48,.97,1.)*pow(max(0.,1.-length(r.xy-vec2(-.28,.38))),6.);
      col+=vec3(.24,.92,1.)*max(0.,a+.3)*.125*y*y;
      gl_FragColor=vec4(col,1.);
    }`,
  }));
}

// The canyon recycles behind the camera. One batch per stretch for all the basalt, fans and crystals.
function canyon(i: number, lite: boolean) {
  const m = model(lite ? 0 : 1);
  for (const side of [-1, 1]) for (let j = 0; j < 8; j += lite ? 2 : 1) {
    const k = i * 18 + j + side * 67;
    const z = -j * 2.45, x = side * (6.6 + Math.sin(k * 13) * .8);
    const h = Math.sin(k * 47) * 2.7;
    m.tube(0x15285b, x + 3 * side, h - 2, z, 2.7, 9.5, 2.7, -side * .15);
    m.ball(0x233d78, x, h - 2.6, z, 2.1, 2.55, 2.3);
    m.ball(0x185287, x, h - 1.34, z, 1.65, 1.3, 1.9);
    const accent = j % 3 ? (i % 2 ? 0xf46d9e : violet) : aqua;
    for (let n = -2; n <= 2; n++) {
      const len = 1.45 + .62 * Math.sin(k + n);
      m.cone(accent, x + n * .26, h + len * .31, z, .24, len, .26, -n * .36);
      m.ball(0xffefa4, x + n * .45, h + len * .67, z, .093, .108, .093);
    }
    if (j % 4 === (lite ? 0 : 1)) {
      m.tube(0x2d4372, x, 2, z, .86, 13, .86);
      for (let n = 0; n < 3; n++) m.tube(n === 1 ? aqua : 0x495788, x, 4 + .25 * n, z, 1, .2, 1);
      m.box(0x243065, x - side * .84, 7, z, 1.53, 5, 1.55, side * .55);
    }
  }
  return m.finish();
}

// Three luminous snares unwind as the crew lights the beacons. The calf then swims across the reef.
function rescue() {
  const calf = skywhale();
  const group = new T.Group();
  const snares = Array.from({ length: RESCUE }, (_, i) => {
    const ring = new T.Mesh(new T.TorusGeometry(2.42, .105, 5, 40),
      new T.MeshBasicMaterial({ color: 0xffcb69, transparent: true, depthWrite: false }));
    ring.position.x = (i - 1) * 2.4;
    ring.rotation.y = Math.PI / 2;
    return ring;
  });
  group.add(calf.mesh, ...snares);
  let current: Dive | undefined;
  const released = snares.map(() => Infinity);
  function swim(run: Dive, t: number, size: number, reduced: boolean) {
    if (run !== current) {
      current = run;
      released.fill(Infinity);
    }
    const { beacons } = run.score();
    snares.forEach((ring, i) => {
      if (i < beacons) released[i] = Math.min(t, released[i]!);
      const fade = T.MathUtils.smoothstep(t - released[i]!, 0, .56);
      ring.visible = fade < 1;
      ring.material.opacity = 1 - fade;
      ring.scale.setScalar(reduced ? 1 : 1 + fade * 1.7);
      ring.rotation.x = i + t * .8;
      ring.rotation.y = 1.34 + .22 * Math.sin(t * 2 + i);
    });
    const free = T.MathUtils.smoothstep(t - released[RESCUE - 1]!, 0, 3.2);
    const cross = reduced ? 0 : free;
    group.scale.setScalar(size * (.29 + free * .11));
    group.position.set(size * (4.4 - 8.6 * cross), 2.6 + .25 * Math.sin(t * 2) + 1.5 * Math.sin(cross * Math.PI), -5);
    group.rotation.set(0, -2.74 - cross * .65, .05 * Math.sin(t * 2) - .22 * Math.sin(cross * 2 * Math.PI));
    calf.swim(1.6 * t);
  }
  return { group, swim };
}

function portal() {
  const group = new T.Group();
  const ring = new T.Mesh(new T.TorusGeometry(1.43, .092, 6, 48), new T.MeshBasicMaterial({ color: honey }));
  const core = new T.Mesh(new T.OctahedronGeometry(.46), new T.MeshBasicMaterial({ color: 0xfff9c4 }));
  const rim = new T.Mesh(new T.TorusGeometry(1.28, .024, 4, 48), new T.MeshBasicMaterial({ color: 0xffffea }));
  const studs = model();
  for (let i = 0; i < 12; i++) {
    const a = i * Math.PI / 6;
    studs.box(i % 3 ? 0xffe569 : 0xffffff, Math.sin(a) * 1.61, Math.cos(a) * 1.61, 0, .13, i % 3 ? .13 : .32, .12, -a);
  }
  const rays = studs.finish();
  const glow = new T.Mesh(new T.PlaneGeometry(5, 5), new T.ShaderMaterial({
    transparent: true, depthWrite: false, blending: T.AdditiveBlending,
    vertexShader: 'varying vec2 v;void main(){v=uv-.5;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec2 v;void main(){
      float r=length(v);
      gl_FragColor=vec4(1.,.61,.12,.76*exp(-abs(r-.28)*32.)+.7*exp(-r*13.));
    }`,
  }));
  const cross = model();
  for (const sign of [-1, 1]) cross.box(0xff3048, 0, 0, 0, .28, 2.2, .16, sign * .785);
  const stop = cross.finish();
  stop.visible = false;
  group.add(ring, rim, rays, core, glow, stop);
  return { group, core, rays, ring, glow, stop };
}

export function reef(lite: boolean) {
  const scene = new T.Scene();
  scene.fog = new T.FogExp2(0x08698e, .041);
  const sky = blue();
  const camera = new T.PerspectiveCamera(54, 1, .1, 115);
  const sun = new T.DirectionalLight(0xfff6d6, 2.28);
  sun.position.set(-6, 10, 3);
  scene.add(sky, sun, new T.HemisphereLight(0x85ecff, 0x6265ed, 2.1));
  const banks = Array.from({ length: 4 }, (_, i) => canyon(i, lite));
  const gates = Array.from({ length: 6 }, portal);
  const forks = [portal(), portal()];
  scene.add(...forks.map(g => g.group));
  scene.add(...banks, ...gates.map(g => g.group));
  const floor = new T.Mesh(new T.PlaneGeometry(90, 110).rotateX(-Math.PI / 2), new T.ShaderMaterial({
    uniforms: { t: { value: 0 } },
    vertexShader: 'varying vec3 v;void main(){v=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec3 v;uniform float t;void main(){
      vec2 p=v.xz*.78+vec2(.1*t,-8.*t);
      float f=sin(p.x+sin(1.3*p.y+t))+cos(p.y*.82+sin(p.x*1.1-t*.58));
      float ripples=pow(max(0.,1.-abs(f)),9.);
      vec3 col=vec3(.012,.09,.22)+vec3(.01,.26,.28)*ripples;
      col+=vec3(.04,.26,.38)*smoothstep(0.,32.,-v.z);
      gl_FragColor=vec4(col,1.);
    }`,
  }));
  floor.position.set(0, -3.4, -26);
  scene.add(floor);
  const drift = model(0);
  for (let i = 0; i < 210; i += lite ? 3 : 1) {
    const r = .012 + .016 * (i % 3);
    drift.ball(i % 5 ? 0x83fffb : honey, 8 * Math.sin(i * 438), 3 + 6 * Math.cos(i * 9.2), -i * .126, r, r, r * 2);
  }
  const motes = drift.finish();
  scene.add(motes);
  const whale = skywhale();
  const calf = rescue();
  scene.add(whale.mesh, calf.group);
  const riders = new Map<string, { ray: ReturnType<typeof manta>; x: number; trail: number; buddy: Buddy | undefined }>();
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let last = 0;
  function show(view: Picture, aspect: number, renderer: T.WebGLRenderer) {
    const run = view.run!;
    const t = view.age - run.me.start / 1000;
    const dt = T.MathUtils.clamp(view.age - last, .001, .5);
    last = view.age;
    const surge = 1 - T.MathUtils.smoothstep(t, 0, 2.4);
    const shift = .5 - .5 * Math.cos(2 * Math.PI * t * 1000 / run.finish);
    const distance = t * (reduced ? 4 : 10);
    const size = Math.min(1, aspect * .92);
    const spacing = 2.89 * size;
    camera.aspect = aspect;
    camera.position.set(0, 3.65 + (reduced ? 0 : surge * 5), 8);
    camera.lookAt(0, aspect > 2 ? .4 : 1, -4);
    camera.updateProjectionMatrix();
    sky.material.uniforms.t!.value = floor.material.uniforms.t!.value = t;
    const sea = SEAS[region(run.track)];
    sky.material.uniforms.violet!.value = shift;
    sun.color.setHex(sea?.[1] ?? 0xfff6d6).lerp(new T.Color(0xffffff), .45);
    scene.fog!.color.setHex(sea?.[1] ?? 0x08698e).lerp(new T.Color(0x392279), shift);
    whale.mesh.position.set((t - 10) * 2.7, 4.65 + Math.sin(t * .74), -15 + 4 * Math.sin(t * .36));
    whale.mesh.rotation.set(.12, -.46, .14 * Math.cos(t * .74));
    whale.mesh.scale.setScalar(1.67);
    whale.mesh.visible = t > 2 && t < 19;
    if (whale.mesh.visible) whale.swim(t);
    calf.swim(run, t, size, reduced);
    motes.position.z = (t * 12 % 26) + 1;
    motes.visible = !reduced;
    banks.forEach((b, i) => { b.position.z = ((distance + 80 + i * 20) % 80) - 48; });
    for (const f of forks) f.group.visible = false;
    let branch = 0;
    gates.forEach(({ group, core, rays, ring, glow, stop }, j) => {
      const index = run.next + j - 1;
      const gate = run.gates[index];
      group.visible = !!gate;
      if (!gate) return;
      const until = gate.at / 1000 - t;
      const won = marked(run.me, index) && !marked(run.me, index, true);
      if (gate.fork !== null && until > -.42) {
        const f = forks[branch++]!;
        const hit = marked(run.me, index, true);
        f.group.visible = true;
        f.group.position.set(gate.fork * spacing, .26, -until * 10);
        f.group.scale.setScalar(size * (1 + (hit ? -until * 3 : 0)));
        f.core.visible = !hit;
        f.core.material.color.setHex(aqua);
        f.ring.material.color.setHex(aqua);
        f.glow.visible = false;
        f.rays.rotation.z = -t;
      }
      group.visible = until > -.42;
      group.position.set(gate.lane * spacing, .26, -until * 10);
      group.scale.setScalar(size * (1 + (won ? -until * 3 : 0)));
      rays.rotation.z = t * (won ? 5 : .53);
      core.rotation.y = t * 3;
      stop.visible = !won && gate.rule === 'drift';
      core.visible = !won && !stop.visible;
      const tint = stop.visible ? 0xff3048 : gate.rule === 'pulse' ? until * 1000 > gate.window ? 0xff3654 : 0x55ff82 :
        gate.rule === 'switch' ? 0xf995ff : j === 1 ? honey : 0x61eaff;
      ring.material.color.setHex(won ? aqua : tint);
      glow.visible = j === 1 || won;
    });
    let peers = 0;
    for (const { ray } of riders.values()) ray.group.visible = false;
    view.boats.forEach((boat, i) => {
      const d = boat.dive;
      if (!d || d.start !== run.me.start || (d.track ?? 0) !== run.track) return;
      let rider = riders.get(boat.key);
      if (!rider) {
        const ray = manta(i ? threeColourOf(boat.key).getHex() : 0x19bddd);
        const tag = nameTag(boat.name, false);
        tag.visible = !!i;
        tag.position.y = 1.62;
        ray.group.add(tag);
        rider = { ray, x: d.lane * spacing, trail: d.lane * spacing, buddy: undefined };
        riders.set(boat.key, rider);
        scene.add(ray.group);
      }
      const { group, flap } = rider.ray;
      const delta = d.lane * spacing - rider.x;
      rider.x += delta * (1 - Math.exp(-dt * 16));
      group.visible = true;
      group.scale.setScalar(size * (i ? .68 : 1));
      group.position.set(rider.x, i ? 1 + .83 * (peers % 3) : .08 * Math.sin(4 * t), i ? -3.4 - 1.7 * peers++ : 0);
      group.rotation.z = reduced ? 0 : T.MathUtils.clamp(-delta * .33, -.54, .54);
      flap(t + i);
      rider.buddy = updateBuddy(group, rider.buddy, boat.buddy, boat.buddyGold);
      if (rider.buddy) {
        const { mesh, beat } = rider.buddy;
        beat.value = t + i;
        rider.trail += (rider.x - rider.trail) * (1 - Math.exp(-dt * 6));
        const lag = reduced ? 0 : (rider.trail - rider.x) / group.scale.x;
        mesh.scale.setScalar(.43);
        mesh.position.set(.9 - 1.15 * rider.x / spacing + lag, .14 + .14 * Math.sin(t * 3), 1.6);
        mesh.rotation.y = Math.PI / 2 + Math.atan(lag);
      }
    });
    renderer.render(scene, camera);
  }
  return { show, scene };
}
