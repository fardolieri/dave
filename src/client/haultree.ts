// The Christmas tree (core/haultree.ts): the tree on its floe, the fish that hang on it, the lights and the star, the
// presents under it, and the snow over the whole harbour. The parts are made once and shared.
import * as T from 'three';
import { glory } from './haulemperor';
import { glide, matte, model, type Point } from './haulkit';
import { glowing } from './haullamps';
import { SPECIES } from '../core/haul';
import { DROPPED, FLY, FULL, HOPS, LIT, litAt, shining, type Tree } from '../core/haultree';

const { cos, sin, PI, min, max } = Math;
const snow = 0xfbfdff, ice = 0xbfe6f7, deep = 0x6fb7d8, green = 0x1f8a4c, light = 0x35ad5c, dark = 0x12603a, bark = 0x8a5a34, gold = 0xffc93c, red = 0xf0384f;

// The four skirts of it, from the lowest: how wide, how high its brim and how tall it is.
const SKIRTS = [[1.5, .86, 1.5], [1.2, 1.72, 1.35], [.9, 2.52, 1.2], [.58, 3.22, 1.12]] as const;
// Where the star is, and how high the floe is out of the water.
const TOP = 4.42, FLOE = .2;
const lobes = 9;
// On a skirt: `u` from its tip to the brim, and `a` the angle from whoever watches. `out`: that much clear of it.
function on(skirt: number, u: number, a: number, out = 0): Point {
  const [wide, brim, tall] = SKIRTS[skirt]!, lobe = .5 + .5 * cos(lobes * a + skirt * 2), r = wide * (.08 + .92 * u ** .82) * (1 - .1 * u * u * (1 - lobe)) + out;
  return [r * sin(a), brim + tall * (1 - u) - .16 * wide * u ** 4 * lobe + .3 * out, r * cos(a)];
}

function floe() {
  const m = model(1, true);
  const edge = (v: number) => 1.95 + .1 * sin(6 * PI * v + 1) + .07 * sin(10 * PI * v);
  const wide = glide([0, .8], [.3, .97], [.5, 1.02], [.66, .97], [1, 0]), high = glide([0, -.55], [.3, -.12], [.5, .04], [.66, FLOE - .02], [1, FLOE + .08]);
  m.skin((u, v) => { const a = 2 * PI * v, r = edge(v) * wide(u); return [r * cos(a), high(u), .78 * r * sin(a)]; }, u => u < .32 ? deep : u < .56 ? ice : snow, 7, 30);
  // The snow has drifted up against the trunk.
  m.ball(snow, .1, FLOE + .05, .1, .95, .22, .7);
  m.ball(snow, -1.25, FLOE + .02, .3, .4, .13, .34);
  return m.finish();
}
function tree() {
  const m = model(1, true);
  m.limb(bark, [[0, FLOE - .1, 0], [0, .6, 0], [0, 1.1, 0]], [.24, .2, .18], { cols: 10 });
  SKIRTS.forEach((_, i) => {
    // The snow lies on the brim, thicker here and there.
    const lies = (u: number, v: number) => u > .86 - .1 * sin(14 * PI * v + 3 * i) - .06 * sin(22 * PI * v);
    m.skin((u, v) => on(i, u, 2 * PI * v), (u, v) => lies(u, v) ? snow : u < .45 ? green : (v * 36 + u * 3) % 2 < 1 ? light : green, 7, 36);
    // And under it is dark.
    m.skin((u, v) => { const [x, y, z] = on(i, 1, 2 * PI * v), k = 1 - .75 * u; return [x * k, y + .2 * u * SKIRTS[i]![0], z * k]; }, dark, 1, 27);
    // Gold tinsel, hanging in bows.
    const [wide] = SKIRTS[i]!, bows = 3, n = 36;
    if (i < 3) m.limb((_, v) => v > .5 ? gold : 0xffe28a, Array.from({ length: n + 1 }, (_, j) => { const a = (j / n - .5) * 3.6 + i * .5; return on(i, .52 + .13 * Math.abs(cos(bows * 1.8 * (j / n - .5) * PI)), a, .04); }), [.034 + .008 * wide], { cols: 4, rows: 36 });
  });
  m.ball(snow, 0, TOP - .1, 0, .1, .07, .1);
  return m.finish();
}
function star() {
  const m = model(1, true), rim = Array.from({ length: 10 }, (_, i) => { const a = i * PI / 5, r = i % 2 ? .2 : .46; return [r * sin(a), r * cos(a)] as const; });
  // Two of them, back to back, each with its edges sharp.
  for (const side of [-1, 1]) m.skin((u, v) => {
    const f = (v % 1 + 1) % 1 * 10, i = Math.floor(f), a = rim[i % 10]!, b = rim[(i + 1) % 10]!, k = f - i;
    return [(a[0] + (b[0] - a[0]) * k) * u, (a[1] + (b[1] - a[1]) * k) * u, side * .15 * (1 - u)];
  }, (_, v) => Math.floor(v * 10) % 2 ? 0xffb627 : 0xffe066, 2, 20);
  return m.finish();
}
// A fat little fish, looking to one side. White, as it takes on the colour of the one that was landed.
function bauble() {
  const m = model(1, true);
  m.skin((u, v) => { const a = PI * u, b = 2 * PI * v; return [.25 * cos(a), .2 * sin(a) * cos(b), .16 * sin(a) * sin(b)]; }, 0xffffff, 6, 10);
  m.plate(0xc9c9c9, [[-.18, 0], [-.42, .17], [-.36, 0], [-.42, -.17]], .05, undefined, undefined, 1);
  m.plate(0xb5b5b5, [[-.1, .16], [.02, .3], [.13, .15]], .035, undefined, undefined, 1);
  m.dome(0xffffff, [.12, .05, .135], [.3, .1, 1], .07, .075, .03);
  m.dome(0x101010, [.135, .05, .16], [.3, .1, 1], .036, .042, .02);
  m.dome(0xffffff, [-.02, .1, .13], [-.2, .6, 1], .05, .03, .012, .4);
  return m.finish();
}
// What flies out of a present: a ball of paper scraps, stars and all.
function confetti() {
  const m = model(1, true);
  for (let i = 0; i < 60; i++) {
    const y = 1 - 2 * (i + .5) / 60, r = Math.sqrt(1 - y * y), a = i * 2.39996, far = .55 + .45 * Math.abs(sin(i * 7.3));
    m.box([red, gold, 0x3ddc84, 0x35b8ff, 0xff7fb4, snow][i % 6]!, far * r * cos(a), far * y, far * r * sin(a), .075, .045, .014, i, 2 * i, 3 * i);
  }
  return m.finish();
}
// In the colour of whose it is, with a ribbon around it and a bow on top.
export function parcel(paint: number) {
  const m = model(1, true), pale = new T.Color(paint).lerp(new T.Color(snow), .35).getHex(), ribbon = paint === red ? gold : red;
  m.box(paint, 0, .24, 0, .56, .48, .5);
  m.box(pale, 0, .5, 0, .62, .13, .56);
  m.box(ribbon, 0, .285, 0, .13, .575, .575);
  m.box(ribbon, 0, .285, 0, .635, .575, .13);
  for (const side of [-1, 1]) m.limb(ribbon, [[0, .57, 0], [side * .1, .72, .02], [side * .22, .68, .02], [side * .02, .58, .02]], [.045, .055, .045], { cols: 6, flat: .5 });
  m.ball(ribbon, 0, .59, 0, .055, .045, .055);
  return m.finish();
}

const PARTS = { floe, tree, star, bauble, confetti }, kept = new Map<string, T.BufferGeometry>();
type Part = keyof typeof PARTS;
export function grown(name: Part) {
  let geometry = kept.get(name);
  if (!geometry) {
    const mesh = PARTS[name]();
    mesh.material.dispose();
    kept.set(name, geometry = mesh.geometry);
  }
  return new T.Mesh(geometry, matte(true));
}
// Made once and shared, one to a picture ahead of time (haulchick.ts). Answers whether there was something to make.
export function grow() {
  const next = (Object.keys(PARTS) as Part[]).find(name => !kept.has(name));
  if (next) grown(next).material.dispose();
  return !!next;
}
export const ripe = () => Object.keys(PARTS).every(name => kept.has(name));

// Where the fish hang, one after the other all over the tree, and all of them in sight.
const HOOKS = ([[0, -.42], [1, .5], [2, -.3], [0, .55], [1, -.62], [3, .15], [0, -1.12], [2, .62], [1, -.05], [0, 1.18], [1, 1.1], [0, .06]] as const)
  .map(([skirt, a]) => new T.Vector3(...on(skirt, .98, a, .1)).add(new T.Vector3(0, -.2, 0)));
const BULBS = [0xff5a4d, 0xffd24a, 0x5dff9b, 0x59c7ff, 0xff8ae0].map(hex => new T.Color(hex));

// The lights: points of light all over it. They go on from the star down, and then twinkle.
function bulbs() {
  const at: number[] = [], rgb: number[] = [], beat: number[] = [];
  SKIRTS.forEach((_, i) => {
    const n = [13, 11, 9, 5][i]!;
    for (let row = 0; row < (i < 3 ? 2 : 1); row++) for (let j = 0; j < n - 2 * row; j++) {
      const a = ((j + .5) / (n - 2 * row) - .5) * 3, k = at.length / 3, { r, g, b } = BULBS[k % BULBS.length]!;
      at.push(...on(i, row ? .5 : .84, a, .06)); rgb.push(r, g, b); beat.push(k * 2.4);
    }
  });
  const geometry = new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(at, 3))
    .setAttribute('hue', new T.Float32BufferAttribute(rgb, 3)).setAttribute('beat', new T.Float32BufferAttribute(beat, 1));
  return new T.Points(geometry, new T.ShaderMaterial({
    transparent: true, depthWrite: false, blending: T.AdditiveBlending, uniforms: { t: { value: 0 }, on: { value: 0 }, wide: { value: 0 } },
    vertexShader: `attribute vec3 hue; attribute float beat; uniform float t,on,wide; varying vec3 tint;
      void main(){
        // How far down the lights are on by now.
        float lit=smoothstep(0.,.25,on*1.25-(${TOP.toFixed(2)}-position.y)/${TOP.toFixed(2)});
        tint=sqrt(hue)*lit*(.62+.38*sin(t*3.1+beat));
        vec4 at=modelViewMatrix*vec4(position,1.);
        at.z+=.25*length(modelMatrix[0].xyz);
        gl_Position=projectionMatrix*at;
        gl_PointSize=wide*lit;
      }`,
    fragmentShader: `varying vec3 tint;
      void main(){
        float r=2.*length(gl_PointCoord-.5);
        gl_FragColor=vec4(tint*.75*exp(-r*3.)*(1.-smoothstep(.7,1.,r))+vec3(1.)*max(tint.r,max(tint.g,tint.b))*exp(-r*r*60.),1.);
      }`,
  }));
}

// Snow over the whole harbour. All of it moves by itself, in the shader.
export function flurry(scene: T.Scene, few: boolean) {
  const n = few ? 160 : 800, at: number[] = [], own: number[] = [];
  for (let i = 0; i < n; i++) {
    const roll = (k: number) => { const x = sin(i * 12.9898 + k * 78.233) * 43758.5453; return x - Math.floor(x); };
    at.push(roll(1) * 34 - 17, roll(2) * 14, 8.6 - roll(3) * 26);
    own.push(roll(4), i / n);
  }
  const flakes = new T.Points(new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(at, 3)).setAttribute('own', new T.Float32BufferAttribute(own, 2)), new T.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { t: { value: 0 }, thick: { value: 0 }, px: { value: 1 }, dim: { value: 1 } },
    vertexShader: `attribute vec2 own; uniform float t,thick,px; varying float seen;
      void main(){
        vec3 p=position;
        p.y=mod(p.y-t*(.75+.6*own.x),14.);
        p.x+=.5*sin(t*(.5+.5*own.x)+own.x*40.);
        p.z+=.3*cos(t*.6+own.x*31.);
        vec4 at=viewMatrix*vec4(p,1.);
        gl_Position=projectionMatrix*at;
        // Those right before the eye would be as big as a fish.
        seen=step(own.y,thick)*smoothstep(3.,5.,-at.z)*smoothstep(0.,.6,p.y)*(1.-smoothstep(12.4,14.,p.y));
        gl_PointSize=seen>0.?max(1.6,px*(.055+.07*own.x)/-at.z):0.;
      }`,
    fragmentShader: `uniform float dim; varying float seen;
      void main(){ float r=2.*length(gl_PointCoord-.5); gl_FragColor=vec4(vec3(dim),.92*seen*(1.-smoothstep(.45,1.,r))); }`,
  }));
  flakes.frustumCulled = false;
  scene.add(flakes);
  return {
    // `thick`: from 0, none of it, to 1. `px`: how many pixels something as wide as it is far away has.
    fall(thick: number, t: number, px: number, night: number) {
      flakes.visible = thick > 0;
      const u = flakes.material.uniforms;
      u.t!.value = t; u.thick!.value = thick; u.px!.value = px; u.dim!.value = 1 - .22 * night;
    },
  };
}

const smooth = (f: number) => { const k = max(0, min(1, f)); return k * k * (3 - 2 * k); };
// Down from above, and it bounces twice.
const bounce = (f: number) => f >= 1 ? 0 : f < .55 ? 1 - (f / .55) ** 2 : .16 * sin(PI * (f - .55) / .27 % PI) * (f < .82 ? 1 : .35);
// How dark it gets for it, and for how long it is on their minds: in seconds from when the lights go on.
export const EVE = 13;
export const eve = (lit: number | null) => lit === null ? 0 : .85 * smooth(lit / .8) * (1 - smooth((lit - EVE) / 3));

// `opened`: when its present is with its skipper, in the room's ms, if they have opened it. `at`: where that skipper is, if they can be seen.
export type Helper = { who: string; paint: number; opened: number | undefined; at: T.Vector3 | null };

// `few`: without a GPU, where whatever is wide costs the most.
export function forest(scene: T.Scene, few = false) {
  let guest: ReturnType<typeof plant> | undefined;
  const one = new T.Object3D(), tint = new T.Color(), gifts = new Map<string, { box: T.Mesh; burst: T.Mesh; off: boolean }>();
  function plant() {
    const root = new T.Group(), ground = grown('floe'), fir = grown('tree'), top = grown('star'), lamps = bulbs(), shine = glory(), glow = glowing(3.4);
    const fish = new T.InstancedMesh(kept.get('bauble')!, matte(true), FULL);
    fish.setColorAt(0, tint);
    fish.frustumCulled = lamps.frustumCulled = false;
    top.material.emissive.set(0x8a5a00);
    root.add(ground, fir, fish, top, lamps, shine, glow);
    scene.add(root);
    return { root, ground, fir, fish, top, lamps, shine, glow };
  }
  function unwrap(who: string) {
    const gift = gifts.get(who);
    if (!gift) return;
    gift.box.removeFromParent(); gift.box.geometry.dispose(); (gift.box.material as T.Material).dispose();
    // That one is everybody's.
    gift.burst.removeFromParent(); (gift.burst.material as T.Material).dispose();
    gifts.delete(who);
  }
  return {
    // How many fish hang on it, whether it is lit, how many presents are under it, and how many on their way to somebody. Null: it is not there.
    get shown() {
      const boxes = [...gifts.values()].filter(({ box }) => box.visible), away = boxes.filter(({ off }) => off).length;
      return guest ? { hung: guest.fish.userData.hung as number, lit: guest.lamps.visible, gifts: boxes.length - away, away } : null;
    },
    leave() {
      for (const who of [...gifts.keys()]) unwrap(who);
      if (!guest) return;
      // The parts are shared, the lights are not.
      guest.root.removeFromParent();
      for (const o of [guest.ground, guest.fir, guest.fish, guest.top, guest.lamps, guest.shine, guest.glow]) o.material.dispose();
      for (const o of [guest.lamps, guest.shine, guest.glow]) o.geometry.dispose();
      guest.fish.dispose();
      guest = undefined;
    },
    // `ms`: the room's. `px`: how many pixels wide something of size 1 is there. `helpers`: everybody who has a fish on it. `from`: where
    // somebody's fish come from. Answers where the present of the first of them is, if it still is under the tree.
    draw(tree: Tree, ms: number, { at, size, px, helpers, from, still, night }: { at: T.Vector3; size: number; px: number; helpers: Helper[]; from: (who: string) => T.Vector3 | null; still: boolean; night: number }) {
      guest ??= plant();
      const { root, fir, fish, top, lamps, shine, glow } = guest, t = ms / 1000, sway = still ? 0 : 1;
      const lit = shining(tree, ms), gone = lit === null ? -1 : lit - (LIT - 1.5), off = 1 - smooth(gone / .7);
      root.position.set(at.x, at.y + sway * .05 * size * sin(t * 1.1), at.z);
      root.rotation.set(0, 0, sway * .012 * sin(t * .9));
      root.scale.setScalar(size);
      root.updateMatrixWorld();
      // It shakes for every fish that lands on it, and as they all let go.
      let shake = 0, hung = 0;
      for (let i = 0; i < FULL; i++) {
        const it = tree.hung[i], hook = HOOKS[i]!;
        one.scale.setScalar(0);
        if (it) {
          const [by, when, id] = it, f = (ms - when) / (1000 * FLY), since = (f - 1) * FLY, out = gone - .05 * i, side = hook.x < 0 ? -1 : 1;
          if (f >= 1) hung++;
          if (since > 0 && since < .5) shake = max(shake, 1 - 2 * since);
          one.position.copy(hook);
          one.rotation.set(0, side > 0 ? 0 : PI, 0);
          if (out > 0) {
            // Back into the water, head first.
            one.position.add(new T.Vector3(1.5 * out * side, 2.2 * out - 5.5 * out * out, 1.6 * out));
            one.rotation.z = -min(1.9, 2.6 * out);
            one.scale.setScalar(one.position.y > -.2 && !still ? 1 : 0);
          } else if (f >= 1 || still && f > 0) {
            one.rotation.z = sway * (.06 * sin(t * 1.7 + i) + .7 * Math.exp(-2.6 * since) * sin(since * 11));
            one.scale.setScalar(1);
          } else if (f > 0) {
            // From its boat in a high bow, over and over, and smaller as it goes.
            const start = from(by), k = smooth(f);
            if (start) one.position.lerpVectors(root.worldToLocal(start), hook, k);
            one.position.y += (start ? 6.4 : 2) * k * (1 - k);
            one.rotation.z = -4 * PI * k;
            one.scale.setScalar(start ? 2.1 - 1.1 * k : k);
          }
          fish.setColorAt(i, tint.setHex(id < 0 ? 0xffc21a : SPECIES[id]![2]));
        }
        one.updateMatrix();
        fish.setMatrixAt(i, one.matrix);
      }
      fish.userData.hung = hung;
      fish.instanceMatrix.needsUpdate = true;
      fish.instanceColor!.needsUpdate = true;
      fir.scale.set(1 + .035 * shake * sin(t * 38), 1 - .03 * shake * Math.abs(sin(t * 38)), 1 + .035 * shake * sin(t * 38));
      // The star comes down out of the sky, and then the lights go on from there.
      const down = lit === null ? 0 : still ? 1 : lit / .55;
      top.visible = down > 0 && off > 0;
      if (top.visible) {
        const f = min(1, down), high = 1 - f * f, pop = still || down < 1 ? 0 : Math.exp(-4 * (lit! - .55));
        top.position.set(5 * high, TOP + .32 + 8 * high, .04);
        top.rotation.set(0, still ? 0 : .35 * sin(t * 1.2), 9 * high);
        top.scale.setScalar(off * (1 + .7 * pop * cos(12 * (lit! - .55))));
        // Behind the star, and over everything else.
        for (const o of [shine, glow]) o.position.copy(top.position);
        shine.scale.setScalar(1.5 + 1.1 * pop + .5 * smooth(down - 1));
        shine.material.uniforms.t!.value = still ? 0 : 6 * t;
        shine.material.uniforms.light!.value = off * (.55 + .3 * night + .5 * pop);
        glow.position.set(0, 2.1, .6);
        glow.material.uniforms.light!.value = off * smooth((lit! - .7) / 1.2) * (.18 + .3 * night);
      }
      shine.visible = top.visible;
      glow.visible = top.visible && !few;
      lamps.visible = lit !== null && lit > .5 && off > 0;
      lamps.material.uniforms.on!.value = lit === null ? 0 : (still ? 1 : min(1, (lit - .5) / 1.3)) * off;
      lamps.material.uniforms.t!.value = still ? 0 : t;
      lamps.material.uniforms.wide!.value = max(5, .62 * px);
      // A present for each of them, in a row before the tree. Whoever opens theirs has it come over.
      for (const who of [...gifts.keys()]) if (lit === null || !helpers.some(helper => helper.who === who)) unwrap(who);
      let mine: T.Vector3 | null = null;
      if (lit !== null) helpers.slice(0, 7).forEach(({ who, paint, opened, at: to }, i) => {
        const since = lit - DROPPED + 1 - .16 * i, n = min(7, helpers.length), begun = litAt(tree)!, open = opened !== undefined && opened >= begun ? (ms - opened) / 1000 : -Infinity;
        if (since < 0 || open > 1.6) { unwrap(who); return; }
        let gift = gifts.get(who);
        if (!gift) {
          gift = { box: parcel(paint), burst: grown('confetti'), off: false };
          gifts.set(who, gift);
          scene.add(gift.box, gift.burst);
        }
        const { box, burst } = gift, big = i ? .85 : 1.35, spot = new T.Vector3((i % 2 ? 1 : -1) * Math.ceil(i / 2) * (n > 5 ? .5 : .62), FLOE + .06 + (still ? 0 : 5 * bounce(since / 1)), 1.42 - .1 * Math.ceil(i / 2));
        if (gone > 0) spot.y -= 2.4 * gone * gone;
        root.localToWorld(spot);
        const f = 1 + open / HOPS;
        box.visible = open < 0 && gone < .8;
        burst.visible = open >= 0 && !still;
        gift.off = f > 0;
        box.position.copy(spot);
        box.scale.setScalar(size * big);
        // It cannot wait to be opened.
        const hop = still || i || since < 1.4 ? 0 : Math.abs(sin(t * 5.2)) * (t % 2.4 < 1.2 ? 1 : 0);
        box.position.y += .22 * size * hop;
        box.rotation.set(0, .3 * sin(i * 3 + 1), (still ? 0 : .07 * sin(t * 21) * hop));
        const end = to ?? spot;
        if (f > 0) {
          const k = smooth(f);
          box.position.lerpVectors(spot, end, k).y += 5 * k * (1 - k);
          box.rotation.x += 2 * PI * k;
          box.scale.multiplyScalar(1 + .3 * k);
        } else if (!i && since > .7 && gone < 0) mine = box.position.clone().setY(spot.y + .34 * size * big);
        if (burst.visible) {
          burst.position.copy(end); burst.position.y += .5 - 1.6 * open * open;
          burst.rotation.set(1.5 * open, 2 * open, 0);
          burst.scale.setScalar(max(.01, (.4 + 2.1 * (1 - Math.exp(-4 * open))) * (1 - smooth((open - .9) / .7))));
        }
      });
      return mine as T.Vector3 | null;
    },
  };
}
