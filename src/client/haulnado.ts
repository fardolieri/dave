// The fishnado (core/haulnado.ts): a cartoon of a twister, the fish that go round in it, and a cow.
import * as T from 'three';
import { COW, eye, flyers, GOLD, SCHOOL } from '../core/haulnado';
import { BLOWS } from '../core/haul';
import { matte, model, type Brush, type Point } from './haulkit';
import { specimen } from './haulmodels';

// Built looking along +x, as big as the fish.
export function cow() {
  const m = model(1, true);
  spotted(m);
  return m.finish();
}
function spotted({ ball, cone, dome, eye, limb }: Brush) {
  const white = 0xfffaf0, black = 0x2b2a38, pink = 0xffa9b4, horn = 0xf3dba6;
  ball(white, 0, 0, 0, .78, .5, .46);
  for (const [x, y, z, w, h, side] of [[.24, .16, .42, .24, .2, 1], [-.38, -.02, .4, .19, .23, 1], [-.1, .4, .2, .22, .15, 1], [.02, .05, -.45, .27, .23, -1], [-.5, .2, -.32, .17, .16, -1]] as const) {
    dome(black, [x, y, z], [x * .5, y * 1.5, side], w, h, .05, x * 3);
  }
  // Four legs that have lost the ground.
  for (const [x, z, kick] of [[.46, .24, .3], [.42, -.24, .1], [-.44, .24, -.12], [-.48, -.24, -.34]] as const) {
    limb(white, [[x, -.28, z], [x + kick * .45, -.58, z * 1.2], [x + kick, -.8, z * 1.3]], [.13, .1, .095], { cols: 8 });
    ball(black, x + kick, -.84, z * 1.3, .115, .09, .115);
  }
  dome(pink, [-.22, -.46, 0], [0, -1, 0], .2, .17, .13);
  // The head is turned to whoever watches, with nothing in it but surprise. `on`: a place on it, by how far to the side,
  // up and to the front of its middle.
  const on = (aside: number, up: number, front: number): Point => [.86 + .82 * aside + .57 * front, .34 + up, .16 - .57 * aside + .82 * front];
  const ahead: Point = [.57, .1, .82];
  ball(white, ...on(0, 0, 0), .3, .33, .3);
  dome(black, on(-.17, .15, .19), [.57 - .5, .5, 1], .13, .16, .05);
  ball(pink, ...on(0, -.13, .2), .21, .16, .19);
  for (const side of [-1, 1]) {
    eye(on(.135 * side, .1, .25), [.57 + .3 * side, .15, .82 - .2 * side], .075);
    dome(0xc7596b, on(.075 * side, -.1, .385), ahead, .028, .036, .02);
    cone(horn, ...on(.15 * side, .37, -.06), .055, .2, .055, -.35 * side);
    ball(white, ...on(.33 * side, .16, -.05), .13, .06, .09, -.35 * side, .6);
  }
  dome(0x7a2c3c, on(0, -.225, .345), [.57, -.3, .82], .07, .055, .02);
  limb(white, [[-.74, .12, 0], [-.98, .3, .05], [-1.1, .1, .1]], [.04, .035, .03], { cols: 6 });
  ball(black, -1.11, .05, .1, .08, .11, .08);
  // The bell is all one hears of it in there.
  ball(0xffc22e, .74, -.06, .34, .1, .11, .1);
}

export type Spot = { key: number; kind: number; x: number; y: number; r: number };
type Sight = {
  camera: T.PerspectiveCamera; w: number; h: number; size: number; still: boolean; got: ReadonlySet<number>;
  // Building one takes a moment: not while there is a fish on the line.
  idle: boolean;
};

export function fishnado(scene: T.Scene, renderer: T.WebGLRenderer) {
  const group = new T.Group();
  group.visible = false;
  // Bands wind up the funnel and leave gaps to look through, so its far side is drawn first.
  const funnel = new T.Mesh(new T.CylinderGeometry(1, 1, 1, 36, 26, true), new T.ShaderMaterial({
    transparent: true, depthWrite: false, side: T.DoubleSide, forceSinglePass: false, uniforms: { t: { value: 0 } },
    vertexShader: `varying vec2 q; varying float side; uniform float t;
      void main(){
        q=uv; float h=uv.y, r=.2+1.75*pow(h,1.5)+.09*sin(h*17.-t*7.);
        vec3 p=vec3(position.x*r+.45*h*sin(t*2.3+h*3.4),h*4.9,position.z*r*.8+.3*h*cos(t*1.9+h*3.));
        side=position.z;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
    fragmentShader: `varying vec2 q; varying float side; uniform float t;
      void main(){
        float band=sin(q.x*12.566+q.y*19.-t*9.), thin=sin(q.x*31.416+q.y*31.-t*14.);
        vec3 c=mix(vec3(.45,.66,.78),vec3(.72,.87,.94),smoothstep(-.25,-.1,band));
        c=mix(c,vec3(.97,1.,1.),smoothstep(.55,.65,band));
        c*=.82+.18*smoothstep(-.6,.5,side);
        float a=mix(.34,.9,smoothstep(-.75,-.6,band))*(.9+.1*thin);
        gl_FragColor=vec4(c,a*smoothstep(0.,.03,q.y)*(1.-smoothstep(.9,1.,q.y)));
      }`,
  }));
  funnel.frustumCulled = false;
  const foam = new T.InstancedMesh(new T.IcosahedronGeometry(1, 1), new T.MeshLambertMaterial({ color: 0xf1fdff }), 18);
  foam.frustumCulled = false;
  group.add(funnel, foam);
  scene.add(group);
  // The kinds of `flyers`, in their order. Each is built when there is time for it, one at a time.
  const KINDS = [() => specimen(1), () => specimen(2), () => specimen(6), () => specimen(0, true), cow];
  const herd: T.InstancedMesh[] = [];
  function build() {
    const made = KINDS[herd.length]!(), kind = herd.length;
    made.material.dispose();
    const mesh = new T.InstancedMesh(made.geometry, matte(true), kind === COW ? 1 : SCHOOL);
    mesh.frustumCulled = false;
    mesh.count = 0;
    herd.push(mesh);
    group.add(mesh);
  }
  const it = new T.Object3D();
  // `since`: how long it has blown, less than 0 before that, or null with none in sight. Answers with what can be
  // grabbed, in the canvas's pixels, the nearest to the eye first.
  function draw(since: number | null, { camera, w, h, size, still, got, idle }: Sight): Spot[] {
    group.visible = since !== null && since >= 0 && since < BLOWS;
    if (since !== null && idle && herd.length < KINDS.length) {
      build();
      if (herd.length === KINDS.length) renderer.compile(group, camera, scene);
    }
    if (!group.visible) return [];
    const { across, near, strength } = eye(since!), slope = Math.tan(camera.fov * Math.PI / 360), t = still ? 0 : since!;
    const half = slope * 13 * w / h, wide = T.MathUtils.clamp(half / 5, .42, 1.3), z = still ? -2 : -2 + 1.1 * near;
    group.position.set(still ? .25 * half : across * half, 0, z);
    funnel.material.uniforms.t!.value = t;
    funnel.scale.set(size * strength * Math.min(1, .55 + .4 * wide), size * (.3 + .7 * strength), size * strength * Math.min(1, .55 + .4 * wide));
    for (let i = 0; i < foam.count; i++) {
      const a = i * 2.4 + t * 5, r = size * strength * (.5 + .3 * Math.sin(i * 7));
      it.position.set(Math.cos(a) * r, .12 + .16 * size * Math.abs(Math.sin(i * 3 + t * 4)), Math.sin(a) * r * .7);
      it.rotation.set(0, 0, 0);
      it.scale.setScalar(size * strength * (.12 + .06 * Math.sin(i * 5)));
      it.updateMatrix();
      foam.setMatrixAt(i, it.matrix);
    }
    foam.instanceMatrix.needsUpdate = true;
    const spots: (Spot & { far: number })[] = [];
    for (const mesh of herd) mesh.count = 0;
    for (const { key, kind, flown, turn, out, up } of flyers(since!, still)) {
      const mesh = herd[kind];
      if (!mesh || got.has(key)) continue;
      const big = kind === COW ? .72 : kind === GOLD ? .56 : .5, grown = Math.min(1, flown * 9, (1 - flown) * 9);
      it.position.set(Math.cos(turn) * out * wide * size, .15 + up * size, Math.sin(turn) * out * .62);
      // Head over tail, and all the while looking where it is going.
      it.rotation.set(still ? 0 : 3 * t + key, -turn - Math.PI / 2, still ? .3 : .8 * Math.sin(4 * t + key), 'YXZ');
      if (kind === COW) it.rotation.set(0, still ? -.5 : -.5 + .5 * Math.sin(t * 2), still ? .2 : t * 1.6, 'YXZ');
      it.scale.setScalar(size * big * grown);
      it.updateMatrix();
      mesh.setMatrixAt(mesh.count++, it.matrix);
      const at = it.position.clone().add(group.position), far = camera.position.distanceTo(at), px = h / (2 * slope * far);
      at.project(camera);
      spots.push({ key, kind, x: (at.x + 1) * w / 2, y: (1 - at.y) * h / 2, r: Math.max(24, 1.25 * size * big * px), far });
    }
    for (const mesh of herd) mesh.instanceMatrix.needsUpdate = true;
    return spots.sort((a, b) => a.far - b.far);
  }
  function close() { for (const mesh of [foam, ...herd]) mesh.dispose(); }
  return { draw, close };
}
