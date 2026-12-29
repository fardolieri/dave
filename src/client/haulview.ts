import * as T from 'three';
import { isSoftware, nameTag, threeColourOf } from './gamekit';
import { matte, model } from './haulkit';
import { boat, bowOf, rod as rodOf, roofOf } from './haulboats';
import { glowing, lampOf } from './haullamps';
import { pacer } from './haulpace';
import { duckBoat, specimen, updateBuddy, type Buddy } from './haulmodels';
import { cocoa } from './haulcocoa';
import { change, deckhand, penguin, pose, prizeCrown, SANTA, tailor, type Penguin, type Suit } from './haulpenguin';
import { FLAME } from './haulicons';
import { reef } from './haulreef';
import type { Dive } from '../core/hauldive';
import { seascape } from './haulsea';
import { fireworks, type Aloft } from './haulfireworks';
import { drifter, gift, prepare, prepared, TALL } from './hauldrift';
import { splash } from './haultug';
import { fishnado, type Spot } from './haulnado';
import { chick } from './haulchick';
import { arch, blob, coat, place } from './haulpaint';
import { band, type Choir } from './haulband';
import { bent, FAR, procession, robe } from './haulemperor';
import { dentist, piece, risen, sharpen } from './haulshark';
import { cape, flight, octopus, rehearse, toss as thrown } from './haulhero';
import { beachball, inflate } from './haulball';
import { pack, packed, stowaway } from './haulgnome';
import { arc, blacken, charge, powder, stock, stocked } from './haulbomb';
import { portraits } from './haulportrait';
import { BLOWS, bossFish, duckTime, gulping, jackpot, mistAt, outfitOf, PASSAGE, showdown, SHOW_MS, skylight, sunAt, sweep, type BoatFrame, type Lift } from '../core/haul';
import { TITANS } from '../core/haulatlas';
import { heave, reach } from '../core/haulfeel';
import { eye } from '../core/haulnado';
import { BOW, bowedTo, emperorAt, near } from '../core/haulemperor';
import { enough, plastered, RISES, sharkAt, TUG, type Treated } from '../core/haulshark';
import { caped, CATCH, ENOUGH as WHACKS, HOME, past, scene as plot } from '../core/haulhero';
import { inPlay, lands, lookOf, where, type Ball } from '../core/haulball';
import { HOP } from '../core/haulgnome';
import { hew, LEAP, quarried, quarry, STANDS, TOP } from './haulstone';
import { eve, flurry, forest, grow, ripe } from './haultree';
import { share, shining, suited, type Tree } from '../core/haultree';
import { pocket, prop } from './haulshove';
import { cosy, LEAN, plump } from './haulnap';
import type { Shot } from '../core/haulfilm';
import { crestAt, leaping, rise } from '../core/haulwave';
import { BOO, FLEES, looking, sheeted, spooking } from '../core/haulghost';
import { conjure, LIGHTS, phantom, spook, wreck } from './haulghost';
import { berth, BORED, hopping, LIES, WAKES } from '../core/haulnap';
import { acting, BACK, SNEAKS, soaking, SOAKS, starred, STARTLED } from '../core/haulshove';
import { freed, GOLDEN, POSE, SINKS, stoneAt, TUG as HEAVES, wields, type Claim } from '../core/haulstone';
import { AIR, BANG, burns, ends, since as bangAt, sooty, ticks, victim, type Bomb } from '../core/haulbomb';
import { every, sharpness, type Graphics } from '../core/haulgraphics';
import { whoOf } from '../core/rounds';
import { FLIGHT as TOSS, lacks, rainbow } from '../core/haulpaint';
import { comingUp, FALL, FLIGHT, FULL, toppled, type drifterAt } from '../core/hauldrift';

// `cocoa`: how long its skipper has been on a break, in seconds, or -1.
// `tossed`: how many seconds ago the last of what is on their head was thrown (core/hauldrift.ts).
// `aim`: the key of the boat its last paint was flung at.
// `hits`: how often the octopus that has its chick was whacked (core/haulhero.ts).
type Vessel = BoatFrame & { key: string; name: string; lift: Lift | undefined; cocoa: number; crowned: boolean; tossed: number; aim?: string; hits: number };
export type Picture = {
  age: number; run: Dive | null; storm: boolean; starfall: number | null; below: number | null; lanterns: number | null; depth: number; boats: Vessel[];
  prize: number; jackpot: boolean; gold: boolean; fresh: boolean; salvage: boolean; standings: boolean; raised: number; tank: boolean; rotation: number;
  // The outfit being tried on in the wardrobe, which borrows the aquarium's tank.
  fitting: number | null;
  // The colour of the day's weather (core/haulday.ts).
  hue: readonly [number, number, number];
  // The fireworks in the air (core/haulshow.ts), and how dark it is for them.
  show: { flying: Aloft; dark: number };
  // Who is floating through (core/hauldrift.ts).
  drifter: ReturnType<typeof drifterAt>;
  // The Emperor, if he is here (core/haulemperor.ts), and since when he bows back, in the room's ms.
  emperor: ReturnType<typeof emperorAt>; answers: number | null;
  // The shark with the toothache, if it is here (core/haulshark.ts), and what has come of its teeth.
  shark: ({ since: number } & Treated) | null;
  // My own line (core/haulfeel.ts): the number of the last pull on it, how many seconds ago that was and what it was
  // worth, whether something has bitten, how much of the fish is in, from 0 to 1, and the tones it played.
  tug: { n: number; since: number; power: number; on: boolean; done: number; tones: number[] };
  choir: Choir;
  // How long the fishnado has blown, or by how much it is still to come, and what of it I have grabbed.
  nado: number | null; got: ReadonlySet<number>;
  // The colour I can fling right now (core/haulpaint.ts).
  pot: number | null;
  // The beach ball (core/haulball.ts).
  ball: Ball | undefined;
  // The gnome (core/haulgnome.ts): whose boat he is at and whose he comes from, how many seconds ago he left that, what he
  // is up to, and what will be next.
  gnome: { host: string; from: string; since: number; antic: number; next: number };
  // The stone with the golden rod, if it is there, and whose the rod is by now, if it is anybody's (core/haulstone.ts).
  stone: ReturnType<typeof stoneAt>; rod: Claim | undefined;
  // The bomb that is about, or has just gone off (core/haulbomb.ts).
  bomb: Bomb | undefined;
  // The Christmas tree, while it is the time for one (core/haultree.ts).
  tree: Tree | null;
  // Who is out to push whom into the sea (core/haulshove.ts), when they set off, and when they were noticed, if they were. By
  // nobody (null) is a stranger.
  raids: { by: string | null; on: string; at: number; seen: number | undefined }[];
  // The shot that is on (core/haulfilm.ts).
  film: Shot | null;
  // For how long the big wave has been on its way, if there is one (core/haulwave.ts).
  wave: number | null;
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
      if (o instanceof T.InstancedMesh) o.dispose();
    }
  });
}

// A skipper somewhere else than in the boat: `on` is how far, from 0 to 1. Into the boat's own space, and turned to where they look.
function lodge({ hull, skipper: { group } }: { hull: T.Object3D; skipper: Penguin }, at: T.Vector3, yaw: number, lean: number, roll: number, on: number) {
  const way = new T.Quaternion().setFromEuler(new T.Euler(roll, yaw, lean, 'YXZ'));
  group.position.lerp(hull.worldToLocal(at.clone()), on);
  group.quaternion.slerp(hull.getWorldQuaternion(new T.Quaternion()).invert().multiply(way), on);
}
// Their flamingo and all that goes with it, and where it floats.
type Nap = { parts: Record<'float' | 'drink' | 'a' | 'b' | 'c' | 'fish', T.Mesh>; at: T.Vector3 };

// How long whoever the shark has bitten is in the air, in seconds.
const FLUNG = 1.7;

// What everybody is to see however thick the mist is: a name, and a catch held up.
function clear<O extends T.Object3D>(root: O) {
  root.traverse(o => { if (o instanceof T.Mesh || o instanceof T.Sprite) o.material.fog = false; });
  return root;
}

// One burst of spray and a few glints per landing, all in the same space as the rod and float.
function landing(lift: Lift) {
  const group = new T.Group();
  const fish = clear(specimen(lift.id, lift.gold));
  const drops = model(), glints = model();
  for (let i = 0; i < 17; i++) {
    const a = i * 2.4, r = 0.53 + 0.43 * Math.sin(i * 42);
    drops.ball(i % 2 ? 0xb9ffff : 0xffffff, Math.sin(a) * r, 0.24 * Math.cos(i * 13), Math.cos(a) * r,
      0.05, 0.09 + r * 0.06, 0.05, -Math.sin(a) * 0.78);
  }
  for (let i = 0; i < 6; i++) {
    const a = 1.047 * i + 0.39;
    const x = 1.55 * Math.cos(a), y = 1.05 * Math.sin(a);
    for (const sign of [-1, 1]) {
      glints.cone(i % 2 ? 0xffd340 : 0xfffce0, x, y + sign * 0.1, 0, 0.065, 0.2, 0.065, sign > 0 ? 0 : Math.PI);
      glints.cone(0xfffce0, x + sign * 0.065, y, 0, 0.05, 0.13, 0.05, -sign * Math.PI / 2);
    }
  }
  const spray = drops.finish(), stars = glints.finish();
  group.add(fish, spray, stars);
  return { group, fish, spray, stars, lift };
}

function breaching(id: number) {
  const group = new T.Group();
  const fish = specimen(id);
  const spray = model(0);
  for (let i = 0; i < 38; i++) {
    const a = i * 2.4, r = .61 + .55 * Math.cos(i * 19);
    spray.ball(i % 3 ? 0xbafffc : 0xffffff, Math.sin(a) * r, .8 + .73 * Math.sin(i * 8), Math.cos(a) * r,
      .064, .14, .064, -.8 * Math.sin(a));
  }
  const foam = spray.finish();
  const wave = new T.Mesh(new T.RingGeometry(.87, 1, 45).rotateX(-Math.PI / 2),
    new T.MeshBasicMaterial({ color: 0xaaffff, transparent: true, depthWrite: false }));
  group.add(fish, foam, wave);
  return { group, fish, foam, wave, id };
}

function buddyWake() {
  const foam = model(0);
  for (let i = 0; i < 10; i++) {
    const r = .052 - .003 * i;
    for (const side of [-1, 1]) foam.ball(i % 3 ? 0x8efffa : 0xffffff,
      -.12 - .085 * i, .025 * Math.sin(i * 4), side * (.14 + .029 * i), r * 1.65, r, r);
  }
  return foam.finish();
}

// A ribbon from the clouds to the sea, bent anew for every strike.
function lightning() {
  const rows = 14;
  // A white core down the middle of a wider blue glow.
  const mesh = new T.Mesh(new T.PlaneGeometry(1, 1, 1, rows), new T.ShaderMaterial({
    transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide, uniforms: { fade: { value: 0 } },
    vertexShader: 'varying vec2 p; void main(){p=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec2 p; uniform float fade;
      void main(){
        float d=abs(p.x-.5)*2.;
        float core=1.-smoothstep(.05,.15,d);
        gl_FragColor=vec4(mix(vec3(.5,.68,1.),vec3(1.),core),fade*(core+.55*exp(-d*5.))*(1.-smoothstep(.8,1.,d)));
      }`,
  }));
  mesh.frustumCulled = false;
  let struck = NaN;
  function strike(seed: number) {
    if (seed === struck) return;
    struck = seed;
    const p = mesh.geometry.getAttribute('position');
    let x = 0;
    for (let r = 0; r <= rows; r++) {
      const f = r / rows, wide = 1.3 - .6 * f;
      const jolt = Math.sin(seed * 12.9898 + r * 78.233) * 43758.5453;
      // It wanders, and is drawn back, so it comes down where it was put.
      if (r) x += (jolt - Math.floor(jolt) - .5) * 2.6 - x * .25;
      p.setXYZ(2 * r, x - wide, 15 * (1 - f), 0);
      p.setXYZ(2 * r + 1, x + wide, 15 * (1 - f), 0);
    }
    p.needsUpdate = true;
  }
  return { mesh, strike };
}

// Light from above for whoever lands a guardian or a Titan.
function pillar() {
  return new T.Mesh(new T.CylinderGeometry(1.5, .95, 17, 24, 1, true).translate(0, 8.5, 0), new T.ShaderMaterial({
    transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide,
    uniforms: { t: { value: 0 }, fade: { value: 0 } },
    vertexShader: 'varying vec2 p; void main(){p=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec2 p; uniform float t, fade;
      void main(){
        float motes=.62+.38*sin(p.y*46.-t*8.+sin(p.x*37.7)*4.);
        float shaft=.5+.5*sin(p.x*75.4+t*.6);
        gl_FragColor=vec4(mix(vec3(1.,.83,.36),vec3(1.,.98,.86),shaft),fade*(1.-p.y)*(1.-p.y)*(.3+.34*motes*shaft));
      }`,
  }));
}

// A friend's run of catches, written after the name on the tag: the same pill as gamekit's, drawn again.
function flagRun(tag: T.Sprite, name: string, run: number) {
  const map = tag.material.map!, g = (map.image as HTMLCanvasElement).getContext('2d')!;
  g.clearRect(0, 0, 512, 96);
  g.font = 'bold 52px system-ui, sans-serif';
  g.textAlign = 'left';
  g.textBaseline = 'middle';
  const count = String(run), wide = Math.min(g.measureText(name).width, run ? 330 : 460);
  const w = wide + 40 + (run ? 62 + g.measureText(count).width : 0);
  g.fillStyle = 'rgba(10, 30, 50, 0.65)';
  g.beginPath();
  g.roundRect(256 - w / 2, 10, w, 76, 38);
  g.fill();
  g.fillStyle = '#fff';
  g.fillText(name, 276 - w / 2, 50, wide);
  if (run) {
    const x = 276 - w / 2 + wide + 8;
    g.save();
    g.translate(x, 21);
    g.scale(2.2, 2.2);
    g.fillStyle = '#ff7a1a';
    g.fill(new Path2D(FLAME[0]));
    g.fillStyle = '#ffd34d';
    g.fill(new Path2D(FLAME[1]));
    g.restore();
    g.fillStyle = '#ffd9a0';
    g.fillText(count, x + 54, 50);
  }
  map.needsUpdate = true;
}

// What a skipper has on at `ms`: their own outfit, or what was in their present.
const wearing = (v: Vessel, ms: number) => suited(v.santa, ms) ? SANTA : outfitOf(v.key, v.look);
const scrap = (suit: Suit | undefined) => suit?.parts.forEach(dispose);

function launch(v: Vessel, mine: boolean, look: number) {
  const group = new T.Group();
  const color = threeColourOf(v.key).getHex();
  const hull = boat(color, v.hull), rod = rodOf();
  const lamp = lampOf(hull, v.hull);
  hull.add(rod.mesh);
  const tag = clear(nameTag(v.name, mine));
  // The crew ride on the hull and turn, roll and hide with it.
  const skipper = penguin(look, color);
  hull.add(skipper.group);
  const hands = [v.net > 0 && [0xed493b, -.65, roofOf(v.hull), .25, .62] as const, v.net > 2 && [color, 1.48, bowOf(v.hull), -.02, .5] as const]
    .flatMap(spot => {
      if (!spot) return [];
      const [cap, x, y, z, size] = spot;
      const mesh = deckhand(cap);
      mesh.position.set(x, y, z);
      mesh.scale.setScalar(size);
      hull.add(mesh);
      return [{ mesh, y, size }];
    });

  const { ball, tube, finish } = model();
  ball(0xffffff, 0, 0, 0, 0.145, 0.18, 0.145);
  tube(0xf53c2b, 0, 0.16, 0, 0.119, 0.16, 0.119);
  const bobber = finish();
  const line = new T.Line(new T.BufferGeometry(), new T.LineBasicMaterial({ color: 0xfffada }));
  const points = Array.from({ length: 19 }, () => new T.Vector3());
  line.geometry.setFromPoints(points);
  line.frustumCulled = false;
  group.add(hull, tag, bobber, line);
  // When it is dark enough for this skipper, from 0 to 1, the same on every screen.
  const dusk = [...v.key].reduce((n, c) => (31 * n + c.charCodeAt(0)) % 97, 0) / 96;
  return { group, hull, rod, lamp, dusk, tag, bobber, line, points, v, skipper, hands, cast: 0, run: 0, rest: 0, party: false,
    // How hard its line drags, and how far out the float is (core/haulfeel.ts).
    drag: 0, out: 1,
    // How far the fishnado has turned it round.
    spin: 0,
    crown: undefined as { mesh: T.Mesh; since: number } | undefined,
    // The paint on its hull, and what its skipper has in the air (haulpaint.ts).
    paint: coat(hull), blob: undefined as ReturnType<typeof blob> & { hue: number } | undefined,
    // What is piled up over the hat, from the bottom, and how high it reaches.
    pile: [] as { kind: number; mesh: T.Mesh }[], high: 0,
    cocoa: undefined as ReturnType<typeof cocoa> | undefined, buddy: undefined as Buddy | undefined,
    duck: undefined as ReturnType<typeof duckBoat> | undefined,
    breach: undefined as ReturnType<typeof breaching> | undefined,
    pillar: undefined as ReturnType<typeof pillar> | undefined,
    foam: undefined as ReturnType<typeof buddyWake> | undefined,
    // The chick in tow (haulchick.ts), what it had been fed when it was last drawn, and when that grew.
    chick: undefined as { model: ReturnType<typeof chick>; rope: T.Line; fed: number; ate: number } | undefined,
    // The octopus that has it (haulhero.ts), how many whacks that has had and when the last was, and a helper's cape.
    octopus: undefined as { model: ReturnType<typeof octopus>; hits: number; hit: number } | undefined, cape: undefined as { mesh: T.Mesh; since: number } | undefined, size: 1,
    // The eyes in the soot after a bomb (haulbomb.ts).
    soot: undefined as ReturnType<typeof charge> | undefined,
    // How far it has leapt over to the golden rod's stone (haulstone.ts), from 0 to 1, and where it stands there, and the shine of
    // that rod while it is theirs.
    leapt: 0, stand: -1, gilt: undefined as ReturnType<typeof glowing> | undefined,
    // Where the gnome would be, and how big.
    berth: new T.Vector4(),
    // The snorkel of whoever is out for mischief, and the starfish of whoever has been in the sea (haulshove.ts).
    snorkel: undefined as T.Mesh | undefined, starfish: undefined as T.Mesh | undefined,
    // The ghost behind its skipper, and its sheet over them (haulghost.ts).
    ghost: undefined as ReturnType<typeof phantom> | undefined, sheet: undefined as T.Mesh | undefined,
    // How far its skipper is on the way to a flamingo (haulnap.ts), from 0 to 1, and what there is to that.
    doze: 0, nap: undefined as Nap | undefined,
    // What its skipper puts on next, or had on before.
    suit: undefined as Suit | undefined,
    // The plaster after the shark's bite (haulshark.ts).
    plaster: undefined as T.Mesh | undefined,
    catch: undefined as ReturnType<typeof landing> | undefined };
}

// The context for the scene. Without a GPU smooth edges cost as much as all the rest of the picture, and whether there is one
// has to be known before a context is made: so another canvas is asked first.
function contextOf(canvas: HTMLCanvasElement) {
  const probe = document.createElement('canvas').getContext('webgl2');
  if (!probe) return null;
  const antialias = !isSoftware(probe);
  probe.getExtension('WEBGL_lose_context')?.loseContext();
  return canvas.getContext('webgl2', { antialias });
}

// `picked`: the graphics chosen (core/haulgraphics.ts), if any were.
export function harbour(canvas: HTMLCanvasElement, picked: Graphics | null) {
  const context = contextOf(canvas);
  if (!context) return null;
  let renderer: T.WebGLRenderer;
  try { renderer = new T.WebGLRenderer({ canvas, context }); } catch { return null; }
  const software = isSoftware(context), pace = software ? pacer(context) : null;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(42, 1, 0.1, 160);
  const sea = seascape(scene, software, reduced);
  const rockets = fireworks(scene, software);
  // The lamps of the first boats light whatever is near them.
  const glows = Array.from({ length: software ? 1 : 3 }, () => new T.PointLight(0xffa64d, 0, 6, 1.6));
  scene.add(...glows);
  const bow = arch(scene);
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

  // The rays sit just behind the specimen, so its silhouette cuts through the whole burst.
  const burst = new T.Mesh(new T.PlaneGeometry(1, 1), new T.ShaderMaterial({
    transparent: true, depthWrite: false,
    vertexShader: 'varying vec2 p; void main(){p=uv-.5; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec2 p;
      void main(){
        float r=2.*length(p);
        float a=atan(p.y,p.x);
        float rays=smoothstep(.35,.44,sin(15.*a+.4*sin(7.*a)));
        float fade=1.-smoothstep(.15,1.,r);
        gl_FragColor=vec4(mix(vec3(1.,.98,.65),vec3(1.,.65,.03),r),fade*(.35+.6*rays));
      }`,
  }));
  const coins = new T.InstancedMesh(new T.CylinderGeometry(.104, .104, .033, 10),
    new T.MeshStandardMaterial({ color: 0xffc326, emissive: 0x9c4505, roughness: .36 }), software ? 18 : 46);
  coins.frustumCulled = false;
  const coin = new T.Object3D();
  const bolt = lightning();
  const spat = splash(), choir = band(scene);
  scene.add(burst, coins, bolt.mesh);
  // Whatever comes into the scene from here on floats, and rides the big wave.
  const land = new Set(scene.children);
  scene.add(spat.group);
  // Ready before the first pull, which is no moment to wait for a shader.
  renderer.compile(spat.group, camera, scene);
  renderer.compile(choir.group, camera, scene);
  // A catch has a shader of its own, being clear of the mist. This one is never let go, so it is not built again for each.
  renderer.compile(clear(new T.Mesh(new T.PlaneGeometry(), matte(true))), camera, scene);
  const twister = fishnado(scene, renderer), beach = beachball(scene), imp = stowaway(), bombs = powder(scene), court = procession(scene, software), chair = dentist(scene), rock = quarry(scene, pillar), wood = forest(scene, software), flakes = flurry(scene, software);
  scene.add(imp.group);
  for (const mesh of court.shaders) renderer.compile(mesh, camera, scene);
  const album = portraits(renderer);
  let airborne: Spot[] = [];
  let weather = { dark: 0, bolts: 0 }, lurking = 0, tugs = 0;
  // What the wave has lifted in the last picture, and by how much.
  let lifted: [T.Object3D, number][] = [];
  // The wave as this picture has it, where something is that floats at `p`, or is on what floats at `on`, and how much higher the water is there.
  let crest: ReturnType<typeof crestAt> | null = null;
  // Whose skippers are in the air off it, or flat on their bellies.
  let leapers: string[] = [];
  // The ghost ship, once there has been mist.
  let wraith: { mesh: T.Mesh<T.BufferGeometry, T.MeshLambertMaterial>; glows: ReturnType<typeof glowing>[] } | undefined;
  const borne = (p: T.Vector3, on = p) => { if (crest) p.y += rise(on.x, on.z, crest); return p; };
  const above = (p: T.Vector3, on: T.Vector3) => crest ? rise(p.x, p.z, crest) - rise(on.x, on.z, crest) : 0;
  const light = skylight();
  let trophy: T.Object3D | undefined, shown = -1, gilded = false;
  let fitted: Penguin | undefined;
  let underwater: ReturnType<typeof reef> | undefined;
  let guest: { n: number; group: T.Group; body: T.Mesh; foam?: T.Mesh } | undefined;
  // Where on the canvas whoever drifts by is, in its CSS pixels, for a finger to find, and which of them that is (`n`).
  let spot: { n: number; x: number; y: number; r: number } | null = null;
  // And where the beach ball is.
  let toy: { x: number; y: number; r: number } | null = null;
  // And where the shark's teeth are, or were.
  let teeth: { tooth: number; x: number; y: number; r: number }[] = [];
  // And where the handle of the golden rod is while it is in the stone.
  let grip = null as { x: number; y: number; r: number } | null;
  // And where the bomb is while somebody has it.
  let hotspot = null as { x: number; y: number; r: number } | null;
  // And where my present is while it is under the Christmas tree.
  let present = null as { x: number; y: number; r: number } | null;
  // The water about whoever is out for mischief and whoever went in for it, the stranger, where the one is who comes for
  // me, and where there is room over my skipper for a thought.
  const waters = new Map<string, { ring: T.Mesh; splashes: T.Mesh[] }>();
  let stranger: { hull: T.Group; skipper: Penguin } | undefined, peeper = null as { x: number; y: number; r: number } | null, thought = null as { x: number; y: number; r: number; duck: boolean } | null;
  // And where the gnome is, unless he is in the air.
  let perch = null as { x: number; y: number; r: number } | null;
  // And where my chick is.
  let nest = null as { x: number; y: number; r: number } | null;
  // And where the chicks are that an octopus has, by the key of their boat.
  const lairs = new Map<string, { x: number; y: number }>();
  // How far up that stone was in the last picture, from 0 to 1.
  let loom = 0;
  let rehearsed = 0, shine = 0;
  // Where on the canvas the paint I have could go, and on whose boat.
  let docks: { key: string; x: number; y: number }[] = [];
  let width = 0, height = 0, last = 0, graphics = picked ?? (software ? 'low' : 'high');
  // They bob along behind my boat and in front of the others, and leap with a twirl when somebody pokes them.
  function drift(view: Picture, w: number, h: number, scale: number) {
    const d = view.drifter, t = view.age;
    if (guest && guest.n !== d?.n) { dispose(guest.group); guest = undefined; }
    spot = null;
    // Built ahead, but never with a line in the water nor while a catch is shown. Whoever is not ready yet waits for that.
    const { cast, pulling } = view.boats[0]!, next = d?.kind ?? comingUp(t);
    if (!prepared(next) && !cast && !pulling && view.prize < 0) prepare(next);
    if (!d || !prepared(d.kind)) return;
    if (!guest) {
      guest = { n: d.n, group: new T.Group(), body: drifter(d.kind) };
      guest.group.add(guest.body);
      // The sheep comes by air.
      if (d.kind !== 1) guest.group.add((guest.foam = buddyWake()));
      scene.add(guest.group);
    }
    const { group, body, foam } = guest, dir = d.n % 2 ? 1 : -1, size = scale * 1.15, z = -2.7;
    const slope = Math.tan(camera.fov * Math.PI / 360), far = 14, edge = slope * far * w / h + 1.3 * size;
    group.visible = !view.tank;
    group.position.set(reduced ? 0 : dir * (2 * d.across - 1) * edge, 0, z);
    group.scale.set(dir * size, size, size);
    const poked = reduced ? 1 : Math.min(1, ...view.boats.map(v => v.tossed / .75));
    const leap = 4 * poked * (1 - poked), squash = .13 * Math.sin(poked * Math.PI * 3) * (1 - poked), sway = reduced ? 0 : 1;
    body.position.y = (foam ? -.05 : .42) + sway * (foam ? .05 : .13) * Math.sin(t * (foam ? 2.3 : 1.4)) + .75 * leap;
    body.rotation.set(sway * .05 * Math.sin(t * 1.7), -.5 + sway * .1 * Math.sin(t * .8) + 2 * Math.PI * poked * poked * (3 - 2 * poked), sway * .06 * Math.sin(t * 2.1));
    body.scale.set(1 + squash, 1 - squash, 1 + squash);
    if (foam) { foam.position.set(-.85, .06, .1); foam.scale.setScalar(1.5 * (1 - leap)); }
    if (!group.visible) return;
    const at = new T.Vector3(group.position.x, size * (foam ? .85 : 1.25), z).project(camera);
    spot = { n: d.n, x: (at.x + 1) * w / 2, y: (1 - at.y) * h / 2, r: size * 1.12 * h / (2 * slope * far) };
  }
  // What a skipper has been given stands on their hat, swaying the more the higher it is. The latest is still in the air
  // for a moment, and one too many brings the lot down.
  function heap(obj: ReturnType<typeof launch>, v: Vessel, t: number, dt: number) {
    const since = v.tossed, on = v.pile && !toppled(v.pile.on, since) ? v.pile.on : [];
    let same = 0;
    while (same < on.length && obj.pile[same]?.kind === on[same]) same++;
    for (const { mesh } of obj.pile.splice(same)) { mesh.removeFromParent(); dispose(mesh); }
    for (const kind of on.slice(same)) {
      const mesh = gift(kind);
      obj.skipper.group.add(mesh);
      obj.pile.push({ kind, mesh });
    }
    const fall = on.length > FULL ? since - FLIGHT : -1;
    let y = obj.skipper.top - .03;
    const from = guest && since < FLIGHT ? obj.skipper.group.worldToLocal(guest.group.localToWorld(new T.Vector3(0, 1, 0))) : null;
    obj.pile.forEach(({ kind, mesh }, j) => {
      const lean = reduced ? 0 : .012 * (j + 1) ** 1.6 * Math.sin(t * 2.6 - j * .5);
      mesh.visible = true;
      mesh.scale.setScalar(1);
      mesh.position.set(lean, y, .6 * lean);
      mesh.rotation.set(0, j * 1.9, -1.5 * lean);
      if (fall >= 0) {
        // Each its own way, turning over, into the sea.
        const a = j * 2.4 + 1;
        mesh.visible = !reduced && mesh.position.y > -1;
        mesh.position.add(new T.Vector3(Math.cos(a) * 1.5 * fall, 1.5 * fall - 4.6 * fall * fall, Math.sin(a) * 1.5 * fall));
        mesh.rotation.x += 7 * fall;
        mesh.rotation.z += 5 * fall * (j % 2 ? 1 : -1);
        mesh.scale.setScalar(Math.max(.01, Math.min(1, (FALL - fall) * 4)));
        return;
      }
      if (j === on.length - 1 && since < FLIGHT && !reduced) {
        const f = since / FLIGHT;
        if (from) mesh.position.lerpVectors(from, mesh.position.clone(), f);
        mesh.position.y += (from ? 5.4 : 3) * f * (1 - f) + (from ? 0 : 2 * (1 - f));
        mesh.rotation.y += 11 * (1 - f);
        mesh.rotation.z += 6.28 * (1 - f);
        mesh.scale.setScalar(.4 + .6 * f);
      }
      y += TALL[kind]!;
    });
    const high = fall >= 0 ? 0 : y - obj.skipper.top + .03;
    obj.high = reduced ? high : obj.high + (high - obj.high) * Math.min(1, dt / 160);
  }
  // How far off something is, straight ahead.
  const away = (at: T.Vector3) => -at.clone().applyMatrix4(camera.matrixWorldInverse).z;
  // The chick bobs along on a short rope, on the near side of its boat, where it can be seen on any screen.
  function tow(obj: ReturnType<typeof launch>, v: Vessel, t: number, now: number, at: { x: number; z: number; size: number; dir: number; wide: number }) {
    if (!v.chick) { if (obj.chick) { dispose(obj.chick.model.group); dispose(obj.chick.rope); obj.chick = undefined; } return; }
    const { fed } = v.chick;
    if (!obj.chick) {
      const rope = new T.Line(new T.BufferGeometry().setFromPoints(Array.from({ length: 9 }, () => new T.Vector3())), new T.LineBasicMaterial({ color: 0xfff1d6 }));
      rope.frustumCulled = false;
      obj.chick = { model: chick(threeColourOf(v.key).getHex()), rope, fed, ate: -Infinity };
      obj.group.add(obj.chick.model.group, rope);
      // The hearts have a shader of their own, and the first of them may come with a fish on the line.
      renderer.compile(obj.chick.model.group, camera, scene);
    }
    const c = obj.chick, { group } = c.model;
    if (fed !== c.fed) { c.ate = fed > c.fed ? now : -Infinity; c.fed = fed; }
    const { x, z, size, dir, wide } = at, sway = reduced ? 0 : 1;
    group.position.set(x + dir * size * (-1.28 + sway * .09 * Math.sin(t * .8)), sway * .05 * Math.sin(t * 2.3 + 1), z + size * (1.42 + sway * .06 * Math.sin(t * 1.1)));
    // A big boat on a narrow picture reaches past its edge. The chick stays in it, closer to the side of the hull.
    const edge = Math.tan(camera.fov * Math.PI / 360) * wide * away(group.position) - .66 * size;
    group.position.x = T.MathUtils.clamp(group.position.x, -edge, edge);
    group.scale.setScalar(size);
    group.rotation.set(sway * .05 * Math.sin(t * 1.9), 0, sway * .06 * Math.sin(t * 2.3));
    // It faces whoever watches, with a glance at its boat.
    c.model.show(v.chick, t, { ate: (now - c.ate) / 1000, sun: sunAt(t), still: reduced, turn: -Math.PI / 2 + dir * .3 + obj.spin, scared: !!v.grab && plot(v.grab, t * 1000).away });
    moor(obj, size);
  }
  function moor(obj: ReturnType<typeof launch>, size: number) {
    const c = obj.chick!, from = obj.hull.localToWorld(new T.Vector3(-1.15, .42, .1)), to = c.model.group.position, line = c.rope.geometry.getAttribute('position');
    for (let i = 0; i < line.count; i++) {
      const f = i / (line.count - 1);
      line.setXYZ(i, from.x + (to.x - from.x) * f, from.y + (to.y + .12 * size - from.y) * f - .3 * size * f * (1 - f), from.z + (to.z - .3 * size - from.z) * f);
    }
    line.needsUpdate = true;
  }
  // Once every boat is in its place: whose chick an octopus has, who flies it home, and who wears a cape.
  function rescue(view: Picture, t: number, now: number, w: number, h: number) {
    const ms = t * 1000;
    lairs.clear();
    for (const v of view.boats) {
      const obj = fleet.get(v.key)!, { skipper } = obj, worn = caped(v.hero, ms);
      if (worn !== !!obj.cape) {
        if (obj.cape) { obj.cape.mesh.removeFromParent(); dispose(obj.cape.mesh); obj.cape = undefined; }
        else skipper.group.add((obj.cape = { mesh: cape(), since: now }).mesh);
      }
      if (!obj.cape) continue;
      obj.cape.mesh.scale.setScalar(reduced ? 1 : Math.min(1, (now - obj.cape.since) / 250 + .05));
      obj.cape.mesh.rotation.z = reduced ? 0 : -.1 + .07 * Math.sin(t * 5.3) + .04 * Math.sin(t * 12.1);
    }
    for (const v of view.boats) {
      const obj = fleet.get(v.key)!, { grab } = v, { size } = obj;
      if (!grab || !obj.chick || view.tank || past(grab, ms)) {
        if (obj.octopus) { dispose(obj.octopus.model.group); obj.octopus = undefined; }
        continue;
      }
      if (!obj.octopus) {
        obj.octopus = { model: octopus(), hits: v.hits, hit: -Infinity };
        obj.group.add(obj.octopus.model.group);
      }
      const it = obj.octopus, { up, flight: f, away: off } = plot(grab, ms), side = obj.chick.model.group.position.x < 0 ? 1 : -1;
      if (v.hits > it.hits) it.hit = now;
      it.hits = v.hits;
      const at = obj.chick.model.group.position, home = at.clone(), { group } = it.model;
      group.visible = up > 0;
      group.position.set(home.x + side * .95 * size, 0, home.z + .1 * size);
      group.scale.setScalar(size);
      it.model.show(up, Math.min(1, v.hits / WHACKS), (now - it.hit) / 1000, grab.freed !== undefined && ms >= grab.freed, t, side, reduced);
      group.updateMatrixWorld();
      // Where it is held once the arm is all the way up.
      const held = it.model.held(new T.Vector3()), high = held.clone().setY(1.55 * size);
      // The arm comes for it from below, and leaves it on the water as it goes.
      if (f === null) { if (off) at.copy(held).setY(Math.max(home.y, held.y)); }
      else if (!reduced) {
        const hero = view.boats.find(({ key }) => whoOf(key) === grab.by), who = hero && fleet.get(hero.key), from = who ? who.hull.localToWorld(who.skipper.group.position.clone()) : home;
        const way = flight(from, high, home, size)(f);
        if (f < CATCH) at.copy(high).setY(high.y + 1.3 * size * thrown(f));
        else if (f < HOME) at.copy(way.at).setY(way.at.y - .75 * size);
        if (who) {
          // From the water of their boat to that of the chick's, and back.
          way.at.y += Math.min(1, f / CATCH, (1 - f) / (1 - HOME)) * above(obj.hull.position, who.hull.position);
          // Head first and belly down, one flipper ahead, turned a little to whoever watches.
          const y = way.way, x = new T.Vector3(0, -1, .7).addScaledVector(y, y.y - .7 * y.z).normalize(), { group: body } = who.skipper;
          const turn = who.hull.getWorldQuaternion(new T.Quaternion()).invert().multiply(new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(x, y, x.clone().cross(y))));
          const on = Math.min(1, f / .07, (1 - f) / .07);
          body.position.lerp(who.hull.worldToLocal(way.at.addScaledVector(y, -.5 * who.size)), on);
          body.quaternion.slerp(turn, on);
          who.skipper.flippers[0]!.rotation.set(.3, 0, 0);
          who.skipper.flippers[1]!.rotation.set(-2.95 * on, 0, 0);
          if (who.cape) who.cape.mesh.rotation.z = -.25 + .16 * Math.sin(t * 23);
        }
      }
      moor(obj, size);
      const spot = borne(off ? at.clone() : home, obj.hull.position).project(camera);
      lairs.set(v.key, { x: (spot.x + 1) * w / 2, y: (1 - spot.y) * h / 2 });
    }
  }
  // A bow to whoever is at `at`, `low` of the way down from 0 to 1.
  function stoop({ group, flippers }: ReturnType<typeof penguin>, hull: T.Object3D, at: T.Vector3, low: number) {
    if (!low) return;
    const to = hull.worldToLocal(at.clone()).sub(group.position), { x, y, z } = group.rotation;
    group.rotation.set(x * (1 - low), T.MathUtils.lerp(y, .5 * Math.atan2(-to.z, to.x), low), z * (1 - low) - .95 * low);
    // One flipper across the belly, the other out behind.
    flippers[1]!.rotation.set(-.28 * (1 - low), .42 * low, 1.4 * low);
    flippers[0]!.rotation.set(.28 + 1.1 * low, 0, -.8 * low);
  }
  // The Emperor, once every boat is in its place. Whoever bows to him turns half towards him, so that the bow can be seen.
  function audience(view: Picture, t: number, dt: number, w: number, h: number, scale: number, night: number) {
    const he = view.emperor;
    if (!he || view.tank || !court.ready()) { court.leave(); return; }
    const size = Math.min(1.5, 2 * scale), wide = Math.tan(camera.fov * Math.PI / 360) * (11 - FAR) * w / h, ms = t * 1000;
    const bowers = view.boats.flatMap(v => {
      const { skipper, hull } = fleet.get(v.key)!;
      if (!v.bow || !hull.visible || bowedTo(v.bow) !== he.n) return [];
      return [{ v, skipper, hull, at: hull.localToWorld(skipper.group.position.clone()), first: (ms - v.bow.at) / 1000, last: (ms - v.bow.last) / 1000 }];
    });
    const at = court.draw(he, { t, dt, wide, size, night, bowers, answer: view.answers === null ? -1 : (ms - view.answers) / 1000, still: reduced });
    for (const { skipper, hull, last } of bowers) stoop(skipper, hull, at, bent(last, BOW, reduced));
    if (view.boats.length < sea.lamps.length) {
      sea.wakes[7]!.set(at.x, at.z, 1.9 * size);
      if (night > .2) sea.lamps[7]!.set(at.x, at.z + size, 1.5 * size, night);
    }
    // By night a lamp of the harbour's is lent to him, that of a boat far off. With only one it stays where it is.
    const glow = glows[2];
    if (glow && night > 0) {
      glow.position.set(at.x, 2.6 * size, at.z + 2.6 * size);
      glow.distance = 16;
      glow.intensity = 17 * night * size;
    }
    if (!near(he.across)) return;
    const middle = new T.Vector3(at.x, 2 * size, at.z).project(camera);
    spot = { n: he.n, x: (middle.x + 1) * w / 2, y: (1 - middle.y) * h / 2, r: 1.3 * size * h / (2 * Math.tan(camera.fov * Math.PI / 360) * away(at)) };
  }
  // The shark with the toothache, once every boat is in its place: between mine and the others. Whoever pulls a tooth holds
  // on to it by their line, and whoever is bitten goes up in the air.
  function surgery(view: Picture, t: number, w: number, h: number, night: number) {
    const it = view.shark, ms = t * 1000;
    teeth = [];
    for (const v of view.boats) {
      const obj = fleet.get(v.key)!, worn = plastered(v.bitten, ms);
      if (worn === !!obj.plaster) continue;
      if (obj.plaster) { dispose(obj.plaster); obj.plaster = undefined; }
      else obj.skipper.group.add(obj.plaster = piece('plaster'));
    }
    if (!it || view.tank || !chair.ready()) { chair.leave(); return; }
    const slope = Math.tan(camera.fov * Math.PI / 360), z = -2.7, wide = slope * 13.7 * w / h, size = Math.min(2.1, .72 * wide), gone = enough(it, ms);
    // To the right of my skipper, as far as the picture is wide enough.
    const x = Math.max(0, Math.min(1.3, wide - 2 * size));
    const owner = (by: string) => { const v = view.boats.find(({ key }) => whoOf(key) === by); return v && fleet.get(v.key)!; };
    // Once it has ended, whatever did not come out is back in its place.
    const pulls = it.out.filter(({ worth }) => worth || gone < 0);
    const out = pulls.map(({ tooth, by, at }) => {
      const obj = owner(by);
      return { tooth, ago: Math.max(0, t - at / 1000), to: obj && obj.hull.visible ? obj.hull.localToWorld(obj.skipper.group.position.clone().add(new T.Vector3(0, .9, 0))) : null };
    });
    const spots = chair.draw({ since: it.since, out, gone, snap: !!it.end?.snap, t, still: reduced }, new T.Vector3(x, .85 * size, z), size);
    const up = risen(it.since, it.end?.snap ? gone : gone - 1.3), light = night * up;
    // No name across its mouth.
    if (up) for (const { tag } of fleet.values()) if (Math.abs(tag.position.x - x) < 1.7 * size) tag.visible = false;
    const px = h / (2 * slope * 13.7);
    for (const { tooth, at } of spots) {
      const spot = at.clone().project(camera);
      teeth.push({ tooth, x: (spot.x + 1) * w / 2, y: (1 - spot.y) * h / 2, r: .3 * size * px });
    }
    // First there is a shadow, which comes closer. It is gone as the shark breaks the water.
    const near = it.since / RISES;
    if (near < 1 && !reduced && !sea.beast.z) sea.beast.set(x + 9 * (1 - near) ** 2, z + 1.5 * size * Math.sin(3 * near), 2 * size * Math.min(1, 3 * near), Math.PI + .5 * Math.cos(3 * near));
    if (view.boats.length < sea.lamps.length) {
      sea.wakes[7]!.set(x, z, 1.7 * size * up);
      if (light > .2) sea.lamps[7]!.set(x, z + size, 1.5 * size, light);
    }
    const glow = glows[2];
    if (glow && light > 0) {
      glow.position.set(x, 1.5 * size, z + 3.6 * size);
      glow.distance = 20;
      glow.intensity = 17 * light * size;
    }
    if (reduced) return;
    for (const pull of pulls) {
      const obj = owner(pull.by), f = (t - pull.at / 1000) / TUG;
      if (!obj || f < 0 || f > 1.6) continue;
      const { group, flippers } = obj.skipper, hold = Math.min(1, f * 5, (1.6 - f) * 2.5);
      group.rotation.z += .42 * hold * Math.min(1, f) + (f < 1 ? .05 * Math.sin(t * 50) : 0);
      group.position.y += f > 1 ? .5 * Math.sin(Math.PI * (f - 1) / .6) : 0;
      flippers.forEach((flipper, i) => { flipper.rotation.set((i ? -2.7 : 2.7) * hold, 0, 0); });
    }
    const bitten = it.end?.snap && gone >= 0 && gone < FLUNG ? owner(it.end.by) : undefined;
    if (!bitten) return;
    // Head over heels, over the shark's head if they are behind it.
    const f = gone / FLUNG, { group, flippers } = bitten.skipper;
    group.position.y += 4 * f * (1 - f) * (bitten === fleet.get(view.boats[0]!.key) ? 5 : 6.5) / bitten.size;
    group.rotation.z += 6 * Math.PI * f;
    flippers.forEach((flipper, i) => { flipper.rotation.set((i ? -1 : 1) * (1.6 + Math.sin(t * 30 + i)), 0, 0); });
  }
  // The stone with the golden rod, once every boat is in its place: where the shark comes up at other times. Whoever tugs at it leaps over to
  // it, and whoever gets it out holds it up there while all the others bow. After that it is on their boat.
  function legend(view: Picture, t: number, dt: number, w: number, h: number, night: number) {
    const { stone: it, rod } = view, ms = t * 1000, free = rod ? freed(rod, ms) : -1;
    grip = null;
    loom = 0;
    for (const v of view.boats) {
      const obj = fleet.get(v.key)!, left = wields(rod, whoOf(v.key), ms) && free > POSE ? GOLDEN - free : 0, { emissive } = obj.rod.mesh.material;
      if (!left) { if (obj.gilt) { dispose(obj.gilt); obj.gilt = undefined; emissive.set(0); } continue; }
      if (!obj.gilt) obj.hull.add(obj.gilt = glowing(1.5));
      // It comes and goes as its time runs out.
      const on = reduced || left > 6 ? 1 : .6 + .4 * Math.cos(t * 7);
      emissive.setRGB(on, .55 * on, .05 * on);
      obj.gilt.position.copy(obj.rod.tip);
      obj.gilt.material.uniforms.light!.value = on * (reduced ? .9 : .9 + .12 * Math.sin(t * 5.3));
    }
    if (!it || view.tank || !quarried()) {
      rock.leave();
      for (const obj of fleet.values()) { obj.leapt = 0; obj.stand = -1; }
      return;
    }
    const slope = Math.tan(camera.fov * Math.PI / 360), z = -2.7, wide = slope * 13.7 * w / h, size = Math.min(1.35, .44 * wide), x = Math.max(0, Math.min(1.3, wide - 1.7 * size));
    const up = loom = rock.rise(new T.Vector3(x, 0, z), size, { since: it.since, gone: free >= 0 ? free - POSE - LEAP : it.since - SINKS, t, still: reduced });
    const middle = new T.Vector3(x, (TOP - .03 - 2.3 * (1 - up)) * size, z);
    let pull = 0, hand: T.Vector3 | null = null;
    // No name across it.
    if (up) for (const { tag } of fleet.values()) if (Math.abs(tag.position.x - x) < 1.6 * size) tag.visible = false;
    for (const v of view.boats) {
      const obj = fleet.get(v.key)!, { skipper, hull } = obj, { group, flippers } = skipper, ago = v.heave === undefined ? Infinity : t - v.heave / 1000, chosen = free >= 0 && rod!.by === whoOf(v.key);
      const there = hull.visible && (chosen ? free < POSE : free < 0 && ago > -.5 && ago < HEAVES + .9);
      obj.leapt = reduced ? Number(there) : T.MathUtils.clamp(obj.leapt + (there ? dt : -dt) / (1000 * LEAP), 0, 1);
      if (!obj.leapt) {
        obj.stand = -1;
        if (free >= 0 && !chosen) stoop(skipper, hull, middle, bent(free - .7, 2.4, reduced));
        continue;
      }
      if (obj.stand < 0) obj.stand = Math.max(0, STANDS.findIndex((_, i) => ![...fleet.values()].some(({ stand }) => stand === i)));
      const [sx, sz] = STANDS[obj.stand]!, k = obj.leapt, tug = chosen || ago < 0 || ago > HEAVES ? 0 : Math.sin(Math.PI * ago / HEAVES), centre = chosen ? Math.min(1, reduced ? 1 : free / .3) : 0;
      pull = Math.max(pull, tug);
      const to = middle.clone().add(new T.Vector3(sx * size, 0, sz * size).multiplyScalar(1 - centre));
      // Half towards the rod and half towards whoever watches. Whoever tugs leans back with all they have.
      const way = new T.Quaternion().setFromEuler(new T.Euler(0, chosen ? -1.35 : Math.atan2(-.55, -Math.sign(sx)), .5 * tug + (reduced ? 0 : .05 * tug * Math.sin(t * 47)), 'YXZ'));
      group.position.lerp(hull.worldToLocal(to), k);
      group.position.y += 5.2 * k * (1 - k);
      group.quaternion.slerp(hull.getWorldQuaternion(new T.Quaternion()).invert().multiply(way), k);
      if (chosen) {
        flippers[0]!.rotation.set(.9 * k, 0, 0);
        flippers[1]!.rotation.set(-2.9 * k, 0, 0);
        hand = group.localToWorld(new T.Vector3(.12, .98, .42));
        // And everybody can read whose it is.
        if (v !== view.boats[0]) { obj.tag.visible = true; obj.tag.position.set(x, middle.y + 3.4 * size, z); obj.berth.set(x, obj.tag.position.y + .42 * obj.tag.scale.y, z, obj.size); }
      } else if (there) flippers.forEach((flipper, i) => { flipper.rotation.set(i ? .22 : -.22, 0, 1.5 * k); });
    }
    const handle = rock.show(size, { pull, free, lasts: POSE + .7 * LEAP, hand, up, t, still: reduced, night });
    if (view.boats.length < sea.lamps.length) {
      sea.wakes[7]!.set(x, z, 1.5 * size * up);
      if (night > .2) sea.lamps[7]!.set(x, z + size, 1.4 * size, night * up);
    }
    const glow = glows[2];
    if (glow && night > 0) {
      glow.position.set(x, 3 * size, z + 2.4 * size);
      glow.distance = 16;
      glow.intensity = 16 * night * up * size;
    }
    if (up < .97 || free >= 0) return;
    const spot = handle.clone().project(camera);
    grip = { x: (spot.x + 1) * w / 2, y: (1 - spot.y) * h / 2, r: .66 * size * h / (2 * slope * away(handle)) };
  }
  // One suit for each of them, made anew when it is not the one that is wanted.
  function suitOf(obj: ReturnType<typeof launch>, look: number) {
    if (obj.suit?.look !== look) { scrap(obj.suit); obj.suit = tailor(look, threeColourOf(obj.v.key).getHex()); }
    return obj.suit!;
  }
  // Santa's, for whoever finds a present under the tree, one at a time and before the presents are opened, all at once maybe.
  // Whether it has just made one.
  function sew(tree: Tree, t: number) {
    if (shining(tree, t * 1000) === null) return false;
    const next = [...fleet.values()].find(({ v, skipper, suit }) => skipper.look !== SANTA && suit?.look !== SANTA && share(tree, whoOf(v.key)));
    if (next) suitOf(next, SANTA);
    return !!next;
  }
  // The Christmas tree, behind everybody and the choir, on the side where the first friend's boat is not.
  function yule(view: Picture, t: number, w: number, h: number, back: number, night: number) {
    const { tree } = view, ms = t * 1000;
    present = null;
    const slope = Math.tan(camera.fov * Math.PI / 360);
    flakes.fall(!tree || view.tank || view.storm || reduced ? 0 : shining(tree, ms) === null ? .55 : 1, t, renderer.domElement.height / (2 * slope), night);
    if (!tree || view.tank || !ripe()) { wood.leave(); return; }
    // As big in the picture however far back it has to be. On a narrow one it stays below the buttons.
    const z = back - 1.7, far = 11 - z, size = far / 21.8 * (w < h ? .86 : 1), wide = slope * far * w / h, x = -Math.max(0, Math.min(3.5 * size, wide - 1.75 * size)), px = h / (2 * slope * far) * size;
    const helpers = [...new Set(tree.hung.map(([by]) => by))].flatMap(who => {
      const v = view.boats.find(({ key }) => whoOf(key) === who), obj = v && fleet.get(v.key)!;
      return v && obj ? [{ who, paint: threeColourOf(v.key).getHex(), opened: v.santa, at: obj.hull.visible ? obj.hull.localToWorld(obj.skipper.group.position.clone().add(new T.Vector3(0, .7, 0))) : null, mine: v === view.boats[0] }] : [];
    }).sort((a, b) => Number(b.mine) - Number(a.mine));
    const from = (who: string) => { const obj = fleet.get(view.boats.find(({ key }) => whoOf(key) === who)?.key ?? ''); return obj ? obj.hull.localToWorld(new T.Vector3(.6, 2.6, 0)) : null; };
    const spot = wood.draw(tree, ms, { at: new T.Vector3(x, 0, z), size, px: px * renderer.domElement.height / h, helpers, from, still: reduced, night });
    if (view.boats.length < sea.lamps.length - 1) {
      sea.wakes[6]!.set(x, z, 1.7 * size);
      const lit = eve(shining(tree, ms));
      if (lit > .02) sea.lamps[6]!.set(x, z + 1.4 * size, 2.2 * size, lit);
    }
    if (!spot || !helpers[0]!.mine) return;
    borne(spot).project(camera);
    present = { x: (spot.x + 1) * w / 2, y: (1 - spot.y) * h / 2, r: .6 * px };
  }
  // Whoever swims over to a friend to push them into the sea, with only the goggles over the water, and whoever goes in. Mine
  // comes up behind me, where I can see it coming, and I in front of my friends.
  function mischief(view: Picture, t: number, w: number, h: number) {
    const ms = t * 1000, slope = Math.tan(camera.fov * Math.PI / 360);
    peeper = thought = null;
    const raids = view.tank ? [] : view.raids.flatMap(raid => {
      const target = fleet.get(raid.on), act = acting(raid.at, raid.seen, ms), wet = soaking(raid.at, raid.seen, ms);
      return target && (act || wet !== null) ? [{ ...raid, target, act, wet }] : [];
    });
    if (stranger && !raids.some(({ by }) => by === null)) { dispose(stranger.hull); stranger = undefined; }
    for (const [key, { ring, splashes }] of waters) if (!raids.some(({ by, at }) => `${by} ${at}` === key)) { for (const mesh of [ring, ...splashes]) dispose(mesh); waters.delete(key); }
    for (const v of view.boats) {
      const obj = fleet.get(v.key)!, out = raids.some(({ by, act }) => by === v.key && act), wet = starred(v.dunked, ms);
      if (out && !obj.snorkel) obj.skipper.group.add(obj.snorkel = prop('snorkel'));
      if (!out && obj.snorkel) { dispose(obj.snorkel); obj.snorkel = undefined; }
      if (wet && !obj.starfish) obj.skipper.group.add(obj.starfish = prop('starfish'));
      if (!wet && obj.starfish) { dispose(obj.starfish); obj.starfish = undefined; }
    }
    for (const { by, at, on, target, act, wet } of raids) {
      const key = `${by} ${at}`, mine = on === view.boats[0]!.key, size = target.size, seat = target.hull.position, front = mine ? -1 : 1;
      if (by === null && !stranger) {
        stranger = { hull: new T.Group(), skipper: penguin(0, 0x7b4fd0) };
        stranger.skipper.group.add(prop('snorkel'));
        stranger.hull.add(stranger.skipper.group);
        scene.add(stranger.hull);
      }
      const obj = by === null ? { ...stranger!, size } : fleet.get(by);
      if (!obj) continue;
      if (!waters.has(key)) {
        const it = { ring: prop('ring'), splashes: [prop('splash'), prop('splash')] };
        scene.add(it.ring, ...it.splashes);
        waters.set(key, it);
      }
      const { ring, splashes } = waters.get(key)!;
      ring.visible = splashes[0]!.visible = splashes[1]!.visible = false;
      // Water that has been flying for `since` seconds.
      const throwUp = (mesh: T.Mesh, x: number, z: number, since: number, high: number) => {
        const f = since / .75;
        mesh.visible = f >= 0 && f < 1 && !reduced;
        mesh.position.set(x, 4.4 * high * size * f * (1 - f) - .5 * size * f, z);
        mesh.scale.setScalar(size * high * (.35 + 1.3 * f));
      };
      // Where the water is that they come up from.
      const sits = target.hull.localToWorld(new T.Vector3(.54, .5, 0)), spot = new T.Vector3(sits.x + (mine ? .95 : .7) * size, 0, seat.z + front * 1.2 * size);
      if (act) {
        if (by === null) { obj.hull.position.set(slope * away(new T.Vector3(0, 0, spot.z)) * w / h + size, 0, spot.z - .8); obj.hull.scale.setScalar(size); }
        const from = obj.hull.position, start = new T.Vector3(from.x + (by === null ? 0 : .35 * size), 0, from.z + (by === null ? 0 : 1.15 * size));
        const at = start.clone().lerp(spot, act.way), along = spot.clone().sub(start), there = Math.atan2(-along.z, along.x), towards = Math.atan2(-(seat.z - spot.z), sits.x - spot.x);
        at.x += .35 * size * Math.sin(act.way * 9) * (1 - act.way);
        // From 0 in the boat to 1 in the water.
        const off = by === null || reduced ? 1 : act.doing === 'sneaking' ? Math.min(1, act.since / .5) : act.doing === 'leaving' ? Math.min(1, (BACK - act.since) / .45) : 1;
        const paddle = reduced ? 0 : Math.sin(t * 9);
        // The nearer they come the more they look over my gunwale.
        let deep = -.62 + (mine ? .36 * act.way ** 3 : 0) + (reduced ? 0 : .035 * Math.sin(t * 3.1)), yaw = there, lean = -.12, roll = 0, arms = .35 + .15 * paddle;
        if (act.doing === 'sneaking') {
          // They look about whenever they stop.
          if (!reduced) yaw += .75 * Math.sin(act.since * 4.3) * (1 - Math.min(1, Math.abs((3 * act.since / SNEAKS) % 1 - .86) / .14));
          // And in the end they look at me over it, and at whoever watches.
          if (mine) yaw = T.MathUtils.lerp(Math.atan2(Math.sin(yaw), Math.cos(yaw)), yaw < 0 ? -1.3 : 2 * Math.PI - 1.3, T.MathUtils.smoothstep(act.way, .55, .85));
          throwUp(splashes[0]!, start.x, start.z, act.since - .45, by === null ? 0 : .5);
        } else if (act.doing === 'shoving') {
          const f = act.since / .5, up = Math.sin(Math.PI * Math.min(1, f));
          deep += (reduced ? .4 : 1.05) * up;
          at.addScaledVector(new T.Vector3(sits.x - spot.x, 0, seat.z - spot.z), .5 * up);
          yaw = towards; lean = -.5 * up; arms = 1.5;
        } else if (act.doing === 'startled') {
          const f = act.since / STARTLED, up = f < .45 ? Math.sin(Math.PI * f / .45) : 0;
          deep += (reduced ? .2 : 1.05) * up;
          yaw = towards + (reduced ? 0 : .25 * Math.sin(act.since * 40) * (1 - f)); arms = 2.6;
          throwUp(splashes[0]!, at.x, at.z, act.since - .42, .7);
        } else {
          yaw = there + Math.PI;
          throwUp(splashes[0]!, start.x, start.z, act.since - (BACK - .45), .4);
        }
        at.y = deep * size;
        if (off < 1) at.y += 3.6 * size * off * (1 - off);
        // Their boat is lifted by the water where it is, and they are in that beside mine.
        lodge(obj, at.clone().setY(at.y + above(at, obj.hull.position)), yaw, lean, roll, off * off * (3 - 2 * off));
        obj.skipper.flippers.forEach((flipper, i) => { flipper.rotation.set((i ? -1 : 1) * arms * off, 0, act.doing === 'shoving' ? 1.45 : 0); });
        ring.visible = off === 1 && deep < 0;
        ring.position.set(at.x, .03, at.z);
        ring.scale.setScalar(size * (1 + (reduced ? 0 : .12 * Math.sin(t * 5))));
        if (mine && act.doing === 'sneaking') {
          const p = borne(new T.Vector3(at.x, at.y + .85 * size, at.z)).project(camera);
          if (Math.abs(p.x) < 1) peeper = { x: (p.x + 1) * w / 2, y: (1 - p.y) * h / 2, r: .62 * size * h / (2 * slope * away(at)) };
        }
      }
      if (wet !== null) {
        // Head over heels to the side where they can be seen, under, and with one leap back aboard.
        const falls = .5, rises = SOAKS - .65, sea = new T.Vector3(sits.x - .3 * size, 0, seat.z - front * 1.35 * size);
        const f = Math.min(1, wet / falls), g = Math.max(0, (wet - rises) / (SOAKS - rises)), k = wet < rises ? f : 1 - g;
        const at = sea.clone();
        at.y = wet < falls ? -.9 * f * size : wet < rises ? -1.7 * size : -.9 * (1 - g) * size;
        if (!reduced) at.y += (wet < falls ? 3.4 * f * (1 - f) : wet < rises ? 0 : 5.2 * g * (1 - g)) * size;
        at.y += above(at, seat);
        lodge(target, at, mine ? -1.2 : -1.9, 0, reduced ? 0 : wet < falls ? -front * 2.4 * f : 2 * Math.PI * g, reduced ? 1 : k);
        target.skipper.flippers.forEach((flipper, i) => { flipper.rotation.set((i ? -1 : 1) * (2.5 + (reduced ? 0 : .5 * Math.sin(t * 31 + i))) * (wet < rises ? 1 : 1 - g), 0, 0); });
        throwUp(splashes[0]!, sea.x, sea.z, wet - falls + .06, 1.25);
        throwUp(splashes[1]!, sea.x, sea.z, wet - rises, .7);
      }
    }
    const me = fleet.get(view.boats[0]!.key)!;
    if (view.tank) return;
    const p = me.skipper.group.localToWorld(new T.Vector3(.1, me.skipper.top + me.high + (me.crown ? .55 : 0) + .5, 0)), px = h / (2 * slope * away(p));
    borne(p, me.hull.position).project(camera);
    thought = { x: (p.x + 1) * w / 2, y: (1 - p.y) * h / 2, r: .42 * me.size * px, duck: !me.hull.visible };
  }
  // A lamp burns low, and nearly goes out now and then, with a ghost behind whoever sits by it.
  function chill({ haunt }: Vessel, t: number) {
    const it = haunt && spooking(haunt, t * 1000);
    return !it || it.doing === 'fleeing' ? 1 : it.doing === 'boo' ? .15 : 1 - it.way * (reduced ? .7 : .5 + .42 * Math.sin(t * 7.3) * Math.sin(t * 2.9));
  }
  // The ghosts (haulghost.ts), for everybody but the one they are behind: that one only sees what comes of it. And their ship, far out in the
  // mist, from one side of the harbour to the other.
  function haunting(view: Picture, t: number, w: number, h: number) {
    const ms = t * 1000, first = view.boats[0]!, mist = view.tank ? 0 : T.MathUtils.smoothstep(mistAt(t), .1, .8) * (1 - view.show.dark);
    if (mist && !wraith) {
      const mesh = wreck();
      const glows = LIGHTS.map(([x, y]) => { const glow = glowing(1.5, .8, 'vec3(.55,1.,.6)'); glow.position.set(x, y, .5); return glow; });
      mesh.add(...glows);
      scene.add(mesh);
      wraith = { mesh, glows };
    }
    if (wraith) {
      const { mesh, glows } = wraith, z = -24, wide = Math.tan(camera.fov * Math.PI / 360) * (11 - z) * w / h + 5, f = ((t % 260 + 260) % 260 - 150) / 80, bob = reduced ? 0 : 1;
      mesh.visible = mist > 0;
      mesh.position.set(wide * (1 - 2 * f), -.35 + bob * .22 * Math.sin(t * .6), z);
      mesh.rotation.set(0, Math.PI, bob * .035 * Math.sin(t * .47));
      mesh.scale.setScalar(1.25);
      mesh.material.opacity = .5 * mist;
      glows.forEach((glow, i) => { glow.material.uniforms.light!.value = mist * (.8 + bob * .2 * Math.sin(t * 2.7 + i * 2)); });
    }
    for (const v of view.boats) {
      const obj = fleet.get(v.key)!, { haunt } = v, mine = v === first, { hull, size, skipper: { group, flippers } } = obj, it = haunt && !view.tank ? spooking(haunt, ms) : null;
      const over = !!haunt && !view.tank && sheeted(haunt, ms);
      if (over && !obj.sheet) group.add(obj.sheet = spook('sheet'));
      if (!over && obj.sheet) { dispose(obj.sheet); obj.sheet = undefined; }
      const round = looking(v.peek, ms);
      if (round) group.rotation.y += 2.5 * round;
      if (it?.doing === 'creeping' && !reduced) group.position.x += .02 * it.way * Math.sin(t * 71);
      if (!it || mine && it.doing === 'creeping') { if (obj.ghost) { dispose(obj.ghost.group); obj.ghost = undefined; } continue; }
      if (!obj.ghost) obj.group.add((obj.ghost = phantom()).group);
      const ghost = obj.ghost, seat = hull.localToWorld(group.position.clone()), side = seat.x < hull.position.x ? -1 : 1, still = reduced ? 0 : 1;
      // Behind them and a little to the side whoever watches can see.
      const near = new T.Vector3(seat.x - .8 * side * size, seat.y + .75 * size, seat.z - .35 * size), out = new T.Vector3(near.x - 3.6 * side * size, near.y + 1.2 * size, near.z - 3.4 * size);
      const at = out.lerp(near, it.way);
      at.y += still * .1 * size * Math.sin(t * 2.6);
      let clear = Math.min(1, it.since / 1.2), big = 1.15 * size, yaw = Math.atan2(at.z - seat.z, seat.x - at.x), grabs = .25 + .5 * it.way, tilt = 0;
      const eye = Math.atan2(at.z - camera.position.z, camera.position.x - at.x);
      if (it.doing === 'creeping') {
        // Whenever it waits it looks at whoever is watching. They would not tell, would they?
        if (!it.glides) yaw = eye;
        tilt = it.glides ? -.18 * still : 0;
      } else if (it.doing === 'fleeing') {
        const f = it.since / FLEES;
        // It nearly jumps out of its sheet, and is off into the sky.
        at.y += size * (f < .3 ? .7 * Math.sin(Math.PI * f / .3) : 5 * (f - .3) ** 2);
        at.x -= side * size * 2.2 * Math.max(0, f - .3);
        yaw += still * (f < .3 ? 0 : 14 * (f - .3));
        grabs = 1.5; clear = 1 - Math.max(0, f - .55) / .45;
      } else {
        const f = it.since / BOO, jump = Math.sin(Math.PI * Math.min(1, f / .55));
        group.position.y += still * 1.1 * Math.sin(Math.PI * Math.min(1, f / .5));
        flippers.forEach((flipper, i) => { flipper.rotation.set((i ? -1 : 1) * (2.7 + still * .3 * Math.sin(t * 33 + i)), 0, 0); });
        // Right into the face of whoever it was behind, and then over them.
        if (mine && still) {
          const lens = camera.position.clone().addScaledVector(camera.getWorldDirection(new T.Vector3()), 2.6);
          // The big wave lifts all of the boat's own, and the picture already.
          lens.y -= .62 * 1.5 * jump + borne(new T.Vector3(), hull.position).y;
          at.lerp(lens, jump);
          big = T.MathUtils.lerp(big, 1.5 * Math.min(1, w / h * 1.3), jump);
        } else at.y += .5 * size * jump;
        if (f > .5) at.lerp(seat, T.MathUtils.smoothstep(f, .5, .62));
        yaw = eye; grabs = 1; clear = f > .62 ? 0 : 1.1;
        if (!mine) big *= 1 + .45 * jump;
      }
      ghost.show(clear, grabs, t, reduced);
      ghost.group.position.copy(at);
      ghost.group.rotation.set(0, yaw, tilt);
      ghost.group.scale.setScalar(big);
    }
  }
  // Whoever dozes on a flamingo (haulnap.ts): friends side by side, right in front of me if I am one of them, and out between the
  // boats if not. The flamingo is blown up first, and then they leap into it.
  function siesta(view: Picture, t: number, dt: number, w: number, h: number) {
    const asleep = view.tank ? [] : view.boats.filter(v => v.nap !== undefined && !v.dive), mine = asleep[0] === view.boats[0], abreast = w > h ? 4 : 2;
    for (const v of view.boats) {
      const obj = fleet.get(v.key)!, i = asleep.indexOf(v), { size } = obj;
      obj.doze = reduced || view.tank ? Number(i >= 0) : T.MathUtils.clamp(obj.doze + (i >= 0 ? dt / 1000 / LIES : -dt / 1000 / WAKES), 0, 1);
      if (!obj.doze) { if (obj.nap) { for (const mesh of Object.values(obj.nap.parts)) dispose(mesh); obj.nap = undefined; } continue; }
      if (i >= 0) {
        const { across, back } = berth(i, asleep.length, abreast), at = new T.Vector3((mine ? .2 : w > h ? .5 : .95) + (mine ? 1.75 : 1.5) * across * size, 0, (mine ? 1.7 : -3.1) - 1.25 * back * size);
        if (!obj.nap) {
          const parts = { float: cosy('flamingo'), drink: cosy('drink'), a: cosy('zed'), b: cosy('zed'), c: cosy('zed'), fish: cosy('sprat') };
          obj.nap = { parts, at };
          obj.group.add(parts.float, parts.a, parts.b, parts.c, parts.fish);
          obj.skipper.group.add(parts.drink);
        }
        // They make room for each other.
        obj.nap.at.lerp(at, reduced ? 1 : Math.min(1, dt / 700));
      }
      const { parts: { float, drink, a, b, c, fish }, at } = obj.nap!, on = T.MathUtils.smoothstep(obj.doze, .35, 1), full = Math.min(1, obj.doze / .3);
      const rock = reduced ? 0 : 1, yaw = -.42 + rock * .14 * Math.sin(t * .37 + 2 * i), y = rock * .035 * Math.sin(t * 1.3 + i), roll = rock * .05 * Math.sin(t * 1.1 + 1 + i);
      float.position.set(at.x, y * size + above(at, obj.hull.position), at.z);
      float.rotation.set(roll, yaw, .6 * roll, 'YXZ');
      // It swells in puffs.
      float.scale.setScalar(size * Math.max(.01, full + (full < 1 ? .1 * Math.sin(full * 19) : 0)));
      const seat = new T.Vector3(-.12, .02, 0).applyEuler(float.rotation).multiplyScalar(size).add(float.position);
      seat.y += rock * 3.4 * size * on * (1 - on);
      lodge(obj, seat, yaw - .62, LEAN + .02 * rock * Math.sin(t * 1.9), roll, on);
      drink.visible = on > .6;
      // One flipper on the flamingo, and the other wherever there is a friend.
      obj.skipper.flippers.forEach((flipper, j) => { flipper.rotation.set((j ? -1 : 1) * (.3 + on * (1.15 + .06 * rock * Math.sin(t * 1.9 + j))), 0, .5 * on); });
      const head = obj.skipper.group.localToWorld(new T.Vector3(.1, obj.skipper.top + obj.high, 0));
      [a, b, c].forEach((z, j) => {
        const f = reduced ? (j + .5) / 3 : (t * .24 + j / 3) % 1;
        z.visible = on === 1;
        z.position.set(head.x + size * (.1 + .42 * f + rock * .07 * Math.sin(t * 2 + j * 2)), head.y + size * (.12 + .95 * f), head.z);
        z.quaternion.copy(camera.quaternion);
        z.rotateZ(.2 * Math.sin(t * 1.4 + j * 2) * rock - .12);
        z.scale.setScalar(size * (.5 + .9 * f) * Math.min(1, 6 * f, 5 * (1 - f)));
      });
      // Out of the water beside the boat, and over the gunwale.
      const hop = v.nap === undefined ? null : hopping(v.nap, t * 1000), f = hop ? hop.since / BORED : 1, { x, z } = obj.hull.position;
      fish.visible = f < 1 && !reduced && obj.hull.visible;
      if (fish.visible) {
        fish.position.set(x + size * (1.5 - 1.55 * f), size * (-.2 + .75 * f + 6.2 * f * (1 - f)), z + size * (1.25 - 1.2 * f));
        fish.rotation.set(0, Math.PI + .5, 1.15 - 2.3 * f + .25 * Math.sin(t * 30), 'YXZ');
        fish.scale.setScalar(1.5 * size);
      }
    }
  }
  // The beach ball, behind my boat and in front of the others. However wide the picture is, all of its way is in it, and at
  // its highest it is right below the controls. Whoever hits it jumps up to it.
  function juggle(view: Picture, t: number, w: number, h: number, scale: number) {
    const ball = view.ball, ms = t * 1000, { x, y, wet } = where(ball, ms), on = inPlay(ball, ms), z = -2.1, size = .56 * scale;
    toy = null;
    if (view.tank || (view.shark || view.stone) && !on) { beach.hide(); return; }
    const wide = Math.tan(camera.fov * Math.PI / 360) * away(new T.Vector3(0, 0, z)) * Math.min(1.5, w / h);
    const up = new T.Vector3(0, .46, .5).unproject(camera).sub(camera.position), top = camera.position.y + up.y * (z - camera.position.z) / up.z, low = .55 * size;
    const at = new T.Vector3(.88 * x * wide, low + (top - low) * y, z), since = ball ? t - ball.at / 1000 : Infinity;
    beach.draw(at, size, on ? lookOf(ball.n) : 0, { high: y, since, wet, fell: ball ? .88 * lands(ball) * wide : 0, t, still: reduced });
    const spot = borne(at.clone()).project(camera);
    toy = { x: (spot.x + 1) * w / 2, y: (1 - spot.y) * h / 2, r: size * h / (2 * Math.tan(camera.fov * Math.PI / 360) * away(at)) };
    const hitter = !ball || reduced || since < 0 || since > .45 ? undefined : view.boats.find(({ key }) => whoOf(key) === ball.by);
    if (!hitter) return;
    const { group, flippers } = fleet.get(hitter.key)!.skipper, jump = Math.sin(Math.PI * since / .45);
    group.position.y += .42 * jump;
    flippers.forEach((flipper, i) => { flipper.rotation.set((i ? -2.7 : 2.7) * jump, 0, 0); });
  }
  // The bomb, once every boat is in its place: over the head of whoever has it, or on its way there. Where it goes off the
  // skipper goes up with it, and they are black for a while.
  function hotPotato(view: Picture, t: number, w: number, h: number) {
    const { bomb } = view, ms = t * 1000;
    hotspot = null;
    for (const v of view.boats) {
      const obj = fleet.get(v.key)!, black = sooty(v.soot, ms);
      if (!black && !obj.soot) continue;
      if (!obj.soot) obj.skipper.group.add(obj.soot = charge('soot'));
      obj.soot.visible = black > .5;
      blacken(obj.skipper.group, black, obj.soot);
      if (!black) { obj.soot.removeFromParent(); obj.soot.material.dispose(); obj.soot = undefined; }
    }
    if (!bomb || view.tank || !stocked()) { bombs.leave(); return; }
    const boatOf = (who: string) => { const v = view.boats.find(({ key }) => whoOf(key) === who), obj = v && fleet.get(v.key); return obj?.hull.visible ? obj : undefined; };
    const over = (obj: ReturnType<typeof launch>) => obj.skipper.group.localToWorld(new T.Vector3(0, obj.skipper.top + obj.high + .5, 0));
    const has = victim(bomb), first = fleet.get(view.boats[0]!.key)!, thrower = boatOf(bomb.by), taker = has ? boatOf(has) : undefined, size = (taker ?? thrower ?? first).size;
    // Beside a boat, for one that comes out of the water or goes back into it, and in the middle for whoever has left.
    const beside = (obj: ReturnType<typeof launch> | undefined) => obj ? new T.Vector3(obj.hull.position.x + 1.9 * obj.size, -.1, obj.hull.position.z + 1.7 * obj.size) : new T.Vector3(0, .3, -1.6);
    const from = bomb.n && thrower ? over(thrower) : beside(thrower), to = taker ? over(taker) : beside(has ? undefined : thrower);
    const s = bangAt(bomb, ms), f = reduced ? 1 : T.MathUtils.clamp((ms - bomb.at) / 1000 / AIR, 0, 1), at = arc(from, to, f, 1.5 * size);
    if (s >= 0) {
      bombs.blow(at, size, s, { wet: !has, lasts: BANG, still: reduced, facing: camera.quaternion });
      if (!taker || reduced || s > 1.7) return;
      // Up and head over heels, and the boat hops.
      const up = s / 1.7, { group, flippers } = taker.skipper;
      taker.hull.position.y += .9 * taker.size * Math.max(0, Math.sin(Math.PI * Math.min(1, s / .8)));
      taker.hull.rotation.z += .35 * Math.sin(s * 9) * Math.exp(-3 * s);
      group.position.y += 4 * up * (1 - up) * 2.9;
      group.rotation.z += 6 * Math.PI * up;
      flippers.forEach((flipper, i) => { flipper.rotation.set((i ? -1 : 1) * (1.6 + Math.sin(t * 30 + i)), 0, 0); });
      return;
    }
    const count = (ms - bomb.lit) / 1000, rate = 1.5 + .2 * count, beat = count * rate - ticks(bomb, ms);
    bombs.hold(at, .92 * size, { beat: T.MathUtils.clamp(beat, 0, 1), red: Math.min(1, count / 9), out: !burns(bomb, ms), spin: f < 1 ? (to.x < from.x ? 1 : -1) * 2 * Math.PI * f : 0, t, still: reduced });
    if (f < 1 || !taker) return;
    // Both flippers up, and it is held as far away as they go.
    taker.skipper.flippers.forEach((flipper, i) => { flipper.rotation.set((i ? -1 : 1) * (2.75 + (reduced ? 0 : .12 * Math.sin(t * 27 + i))), 0, 0); });
    const spot = borne(at.clone()).project(camera);
    hotspot = { x: (spot.x + 1) * w / 2, y: (1 - spot.y) * h / 2, r: .62 * size * h / (2 * Math.tan(camera.fov * Math.PI / 360) * away(at)) };
  }
  // The gnome on his raft, once every boat is in its place: in the water in front of mine, and on top of a friend's name, as my
  // boat hides much of what is in the water by theirs. He goes from one to another head over heels.
  function stow(view: Picture, t: number, w: number, h: number) {
    const { host, from, since, antic } = view.gnome, to = fleet.get(host), start = fleet.get(from) ?? to, afloat = host === view.boats[0]!.key, { group } = imp;
    perch = null;
    group.visible = !view.tank && !!to && packed(antic) && (since < HOP || afloat || to.tag.visible);
    if (!group.visible) return;
    const f = T.MathUtils.clamp(since / HOP, 0, 1), way = to!.berth.x < start!.berth.x ? 1 : -1;
    const { x, y, z, w: size } = new T.Vector4().lerpVectors(start!.berth, to!.berth, f);
    imp.show(antic, f < 1);
    group.scale.setScalar(size);
    group.position.set(x, y, z);
    group.rotation.set(0, 0, 0);
    if (f < 1) {
      // Round his middle, not his boots.
      const a = way * 4 * Math.PI * f, middle = .6 * size;
      group.rotation.z = a;
      group.position.add(new T.Vector3(middle * Math.sin(a), middle * (1 - Math.cos(a)) + 9 * size * f * (1 - f), 0));
      return;
    }
    // Nothing but the sea moves him.
    if (afloat && !reduced) { group.position.y += .035 * Math.sin(t * 1.9 + 2); group.rotation.set(.03 * Math.sin(t * 1.5), 0, .04 * Math.sin(t * 1.7 + 1)); }
    const at = group.position.clone();
    at.y += .62 * size;
    const far = away(at);
    borne(at).project(camera);
    perch = { x: (at.x + 1) * w / 2, y: (1 - at.y) * h / 2, r: .72 * size * h / (2 * Math.tan(camera.fov * Math.PI / 360) * far) };
  }
  // The place for a colour on whichever side of a boat can be seen.
  function patch(obj: ReturnType<typeof launch>, hue: number) {
    const [a, b] = [1, -1].map(side => obj.hull.localToWorld(place(hue, side)));
    return a!.z > b!.z ? a! : b!;
  }
  // Once every boat is in its place: what is on them, what is in the air, where mine could go, and the rainbows.
  function paint(view: Picture, t: number, w: number, h: number) {
    docks = [];
    const bows: number[] = [];
    for (const v of view.boats) {
      const obj = fleet.get(v.key)!, since = rainbow(v.coat, t * 1000), f = v.fling ? (t - v.fling.at / 1000) / TOSS : -1;
      if (since !== null) bows.push(since);
      obj.paint(v.coat ?? [], since, t, reduced);
      const target = v.aim === undefined || view.tank || reduced || f < 0 || f >= 1.7 ? undefined : fleet.get(v.aim);
      if (obj.blob && (!target || obj.blob.hue !== v.fling!.hue)) { dispose(obj.blob.group); obj.blob = undefined; }
      if (target) {
        const { hue } = v.fling!;
        if (!obj.blob) obj.group.add((obj.blob = { hue, ...blob(hue) }).group);
        const { group, drop, spray } = obj.blob, from = obj.hull.localToWorld(new T.Vector3(.54, 1.3, 0)), to = patch(target, hue);
        // It goes from the water of one boat to that of the other.
        to.y += above(target.hull.position, obj.hull.position);
        const size = obj.hull.scale.x, high = size * (target === obj ? 2 : 1.4), on = Math.min(1, f), off = Math.max(0, f - 1) / .7;
        drop.visible = f < 1;
        spray.visible = f >= 1;
        group.position.lerpVectors(from, to, on);
        group.position.y += 4 * high * on * (1 - on) - 1.7 * size * off * off;
        group.scale.setScalar(size * (f < 1 ? 1 : .45 + .8 * off));
        group.rotation.z = f < 1 ? Math.atan2(to.y - from.y + 4 * high * (1 - 2 * on), to.x - from.x) : 0;
      }
      if (view.pot === null || view.tank || !obj.hull.visible || !lacks(v.coat, view.pot)) continue;
      // Over the stern, clear of the skipper, the chick and the crate. Mine hangs lower, below that of the boat behind it.
      const at = obj.hull.localToWorld(v === view.boats[0] ? new T.Vector3(-.4, 1.2, 0) : new T.Vector3(-1, 1.62, 0));
      borne(at, obj.hull.position).project(camera);
      if (Math.abs(at.x) >= 1 || Math.abs(at.y) >= 1) continue;
      const dock = { key: v.key, x: (at.x + 1) * w / 2, y: (1 - at.y) * h / 2 };
      // One that is in the way of a nearer boat's goes over it.
      for (const { x, y } of docks) if (Math.hypot(dock.x - x, dock.y - y) < 46) dock.y = y - Math.sqrt(46 ** 2 - (dock.x - x) ** 2);
      docks.push(dock);
    }
    bow(view.tank || !bows.length ? null : Math.max(...bows), Math.min(...bows), w / h, reduced);
  }
  function draw(view: Picture, now: number) {
    const dt = now - last;
    // With no GPU the readback alone can stall input on both players' screens. Keep the meter in the DOM,
    // ticking independently of how often the scene can draw.
    if (pace ? !pace.ready(performance.now()) : dt < every(graphics)) return;
    const began = performance.now();
    last = now;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    if (width !== w || height !== h) {
      width = w; height = h;
      const ratio = sharpness(graphics, w, h, devicePixelRatio, software);
      renderer.setSize(Math.round(w * ratio), Math.round(h * ratio), false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    }
    if (view.run) {
      underwater ??= reef(graphics === 'low');
      underwater.show(view, w / h, renderer);
      pace?.drawn(began);
      return;
    }
    if (underwater) { dispose(underwater.scene); underwater = undefined; }
    const t = view.age;
    for (const [o, by] of lifted) o.position.y -= by;
    lifted = [];
    leapers = [];
    crest = view.wave === null || view.tank ? null : crestAt(view.wave);
    // Whoever wants less motion has it no higher than a swell.
    if (crest && reduced) crest.high *= .25;
    sea.wave.set(crest?.z ?? 0, crest?.high ?? 0);
    const narrow = Math.min(1, w / h);
    const space = Math.min(1.7, w / h);
    const scale = Math.min(1.21, narrow * 1.37);
    // A boss on any line here is everyone's weather. A friend's is felt a little less.
    const fights = view.boats.map(v => v.challenge ? showdown(v.challenge.id, t - v.challenge.bite / 1000) : null);
    const dark = Math.max(0, ...fights.map(f => f?.dark ?? 0));
    // Fireworks have the sky to themselves: with a storm's bolts among them it could flash more than is safe.
    const { flying, dark: evening } = view.show;
    // The lights go out all over the harbour as the Christmas tree is lit, and all of them dance around it.
    const merry = view.tree && !view.tank ? eve(shining(view.tree, t * 1000)) : 0;
    const { strike, flash } = light(fights, view.boats.map(v => v.challenge?.bite ?? 0), now / 1000, reduced || view.tank || evening > 0);
    const blow = view.nado !== null && view.nado >= 0 && view.nado < BLOWS && !view.tank ? eye(view.nado).strength : 0;
    // The shark, if it is here, for how long it has had enough, and whether by then it had bitten.
    const { shark } = view, sated = shark ? enough(shark, t * 1000) : -1, bite = !!shark?.end?.snap, boom = view.bomb ? bangAt(view.bomb, t * 1000) : -1, quake = reduced || view.tank ? 0
      : Math.max(boom >= 0 && boom < .7 ? .95 * (1 - boom / .7) : 0, bite && sated >= 0 && sated < .6 ? .9 * (1 - sated / .6) : 0, .2 * blow, .35 * flash * (strike ? .45 : 1), ...fights.map((f, i) => f ? f.thud * (i ? .45 : 1) : 0));
    const rough = view.storm || dark > 0 || blow > 0;
    weather = { dark, bolts: fights.reduce((n, f) => n + (f?.bolts ?? 0), 0) };
    // The deck is never quite still under whoever watches: the horizon rides the swell, more in rough weather.
    const swell = reduced || view.tank ? 0 : rough ? 1.8 : 1;
    // A pull on my line goes through the rod, the boat and whoever stands on it. A good one draws the eye in too.
    const { tug } = view, jolt = reduced || view.tank ? 0 : heave(tug.since, tug.power);
    const shaken = new T.Vector3(quake * .17 * Math.sin(t * 61) + swell * .05 * Math.sin(t * .53), quake * .13 * Math.sin(t * 47) + swell * .045 * Math.sin(t * .9), 0);
    camera.position.set(0, 4.65, 11 - (tug.power > 1 ? .4 * Math.max(0, jolt) : 0));
    // For fireworks it looks up a little and takes in more, so that there is a sky to see them in. And for the shark, which is big, and the
    // light on the golden rod.
    const up = reduced || view.tank ? 0 : Math.max(evening, .6 * loom, shark ? .7 * risen(shark.since, bite ? sated : sated - 1.3) : 0);
    if (camera.fov !== 42 + 8 * up) { camera.fov = 42 + 8 * up; camera.updateProjectionMatrix(); }
    // Whoever dozes sinks down to the water, and is rocked.
    const down = T.MathUtils.smootherstep(fleet.get(view.boats[0]!.key)?.doze ?? 0, 0, 1);
    if (down && !view.tank) camera.position.add(new T.Vector3(reduced ? 0 : .55 * Math.sin(t * .13), -1.05, w > h ? -1.2 : -.9).multiplyScalar(down));
    const look = new T.Vector3(0, 2.12 + .98 * up - (view.tank ? 0 : .5 * down), 0);
    if (view.film && !view.tank && !reduced) {
      camera.position.lerp(new T.Vector3(...view.film.at), view.film.on);
      look.lerp(new T.Vector3(...view.film.look), view.film.on);
    }
    // The wave lifts whoever watches as well, wherever they are, and before that they look up at it.
    if (crest && !reduced) {
      const high = Math.max(0, rise(camera.position.x, camera.position.z, crest));
      camera.position.y += .95 * high;
      look.y += .3 * Math.max(0, rise(0, -.5, crest)) + .5 * high;
    }
    camera.position.add(shaken);
    camera.lookAt(look);
    camera.rotateZ(swell * .0045 * Math.sin(t * .71 + 1));
    camera.updateMatrixWorld();
    for (const o of surface) o.visible = true;
    const night = sea.draw(t, rough, view.depth, w / h, view.starfall, view.lanterns, view.hue, flash, Math.max(evening, merry), shine = view.tank ? 1 : view.prize >= 0 ? Math.min(1, view.raised / .25) : Math.max(0, shine - dt / 400), view.tank);
    // The slopes at which the settled picture ends, from the camera's angles above.
    rockets.draw(view.tank ? [] : flying, camera, { rise: reduced ? .14 : .306, reach: (reduced ? .384 : .466) * Math.min(1.9, w / h),
      pixels: renderer.domElement.height, lite: graphics === 'low', still: reduced }, sea.lights);
    sea.beast.z = 0;
    bolt.mesh.visible = strike >= 0;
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
      dispose(obj.group); scrap(obj.suit); fleet.delete(key);
    }
    for (const wake of sea.wakes) wake.z = 0;
    for (const glow of glows) { glow.intensity = 0; glow.distance = 6; }
    for (const lamp of sea.lamps) lamp.w = 0;
    nest = null;
    drift(view, w, h, scale);
    // No moment to build something in, with a fish on the line or a catch on show.
    const idle = !tug.on && !view.boats[0]!.pulling && view.prize < 0;
    airborne = twister.draw(view.tank ? null : view.nado, { camera, w, h, size: scale, still: reduced, got: view.got,
      idle });
    spat.show(reduced || view.tank ? -1 : tug.since, tug.power);
    // Behind the last row of friends' boats, across the picture.
    const back = -9.6 - 5.2 * Math.max(0, Math.ceil((view.boats.length - 1) / 3) - 1);
    const { tune, second } = view.choir, singing = second !== null && second >= 0 && second < tune.lasts;
    choir.group.visible = !view.tank;
    const built = !view.tank && choir.draw(view.choir, { now, dt, z: back, wide: Math.tan(camera.fov * Math.PI / 360) * (11 - back) * w / h, idle, still: reduced });
    // Everything of a rescue is made ahead as well.
    if (idle && !built && now - rehearsed > 400) { rehearsed = now; !!(emperorAt(t) ?? emperorAt(t + 25)) && robe() || !!(sharkAt(t) ?? sharkAt(t + 25)) && sharpen() || !!(stoneAt(t) ?? stoneAt(t + 25)) && hew() || !!view.raids.length && pocket() || mistAt(t + 20) > 0 && conjure() || view.boats.some(({ cocoa, nap }) => cocoa >= 0 || nap !== undefined) && plump() || pack(view.gnome.antic) || pack(view.gnome.next) || !!view.tree && (grow() || sew(view.tree, t)) || stock() || rehearse() || inflate() || robe() || sharpen() || hew() || pocket(); }
    // And they dance for a shark that has no toothache any more.
    const healed = !!shark?.end && !bite && sated >= 0 && sated < 3;
    view.boats.forEach((v, i) => {
      const mine = i === 0;
      let obj = fleet.get(v.key);
      const look = wearing(v, t * 1000);
      if (!obj || obj.v.hull !== v.hull || obj.v.net !== v.net || obj.v.name !== v.name) {
        if (obj) { dispose(obj.group); scrap(obj.suit); }
        obj = launch(v, mine, look);
        fleet.set(v.key, obj);
        scene.add(obj.group);
      }
      if (obj.skipper.look !== look) change(obj.skipper, suitOf(obj, look));
      const { group, hull, rod, tag, bobber, line, points } = obj, pull = mine ? jolt : 0;
      group.visible = !view.tank;
      const row = Math.floor((i - 1) / 3);
      const side = i % 3 === 1 ? 1 : i % 3 === 2 ? -1 : 0;
      const size = scale * (mine ? 1.07 : 0.94) * (1 + v.hull * (narrow < 0.9 ? 0.01 : 0.045));
      const strain = v.pulling ? 0.14 + Math.cos(t * 3) * 0.11 : 0;
      const x = (mine ? -1.55 : side * (2.78 + row * 0.56)) * space * (1 - strain) + Math.sin(t * 0.67 + i) * 0.13;
      const z = mine ? -0.5 : -5.3 - row * 5.2 - (side === 0 ? 1.64 : 0);
      // A boat on the right points the other way. The one in the middle sways to both sides and keeps to its own.
      const right = side === 1;
      hull.position.set(x + size * .1 * pull, Math.sin(2 * t + i) * (rough ? 0.17 : 0.074) - size * .05 * pull, z);
      hull.rotation.set(Math.sin(t * 1.8 + i) * 0.049, (right ? Math.PI : 0) - 0.19 + Math.sin(t * 0.62) * 0.078, Math.cos(t * 2 + i) * 0.068 - .1 * pull);
      // Up its face, over it and down its back.
      const heave = crest ? rise(x, z, crest) : 0;
      if (crest) hull.rotation.x += .85 * Math.atan((rise(x, z - .5, crest) - rise(x, z + .5, crest)));
      // They all rock to the choir.
      if (singing && !reduced) hull.rotation.z += .07 * Math.sin(Math.PI * second / tune.beat);
      hull.scale.setScalar(size);
      // Whoever has no line out is taken for a spin by the twister, and comes to rest the way they were.
      const loose = blow > 0 && !reduced && !v.cast && !v.pulling && !v.dive;
      obj.spin = loose ? obj.spin + dt * .0045 * blow : Math.min(obj.spin + dt * .0045, Math.ceil(obj.spin / (2 * Math.PI)) * 2 * Math.PI) % (2 * Math.PI);
      hull.rotation.y += obj.spin;
      if (loose) {
        hull.position.y += size * .32 * blow * Math.abs(Math.sin(t * 3.3 + i));
        hull.rotation.z += .2 * blow * Math.sin(t * 5.1 + i);
      }
      // Not whoever is flying a chick home, nor with a bomb about: they would not be seen.
      const call = !view.bomb && v.nap === undefined && !view.raids.some(({ by, on }) => by === v.key || on === v.key) && !v.cast && !v.pulling && !v.dive && !view.boats.some(({ grab }) => grab?.by === whoOf(v.key) && !past(grab, t * 1000)) && duckTime(t * 1000, v, view.boats);
      hull.visible = !call;
      if (obj.duck) obj.duck.group.visible = !!call;
      if (call) {
        if (!obj.duck) {
          obj.duck = duckBoat(threeColourOf(v.key).getHex());
          group.add(obj.duck.group);
        }
        const { group: duck, glasses, ducklings } = obj.duck;
        const dir = right ? -1 : 1;
        const beat = reduced ? 0 : Math.sin(t * 8);
        const pop = reduced ? 0 : Math.sin(Math.PI * Math.min(1, call.seconds / .45));
        duck.visible = true;
        duck.position.set(x, size * (.43 * pop + .04 * beat), z);
        duck.scale.set(dir * size * (1 - .12 * pop), size * (1 + .21 * pop), size);
        duck.rotation.set(0, -.32 * dir, dir * (call.together ? .12 * beat : .24 * pop));
        glasses.visible = ducklings.visible = call.together;
        glasses.position.y = reduced ? 0 : .08 * Math.max(0, beat);
        ducklings.position.set(.13 * beat, .12 + .13 * Math.max(0, -beat), 1.24);
      }
      const lift = v.lift;
      obj.buddy = updateBuddy(group, obj.buddy, v.buddy, v.buddyGold);
      if (obj.foam) obj.foam.visible = !!obj.buddy;
      if (obj.buddy) {
        const { mesh, beat } = obj.buddy;
        const phase = t + i * 2.4;
        beat.value = phase;
        // Swim on the near side of the hull and breach alongside the catch.
        const age = mine ? (view.prize >= 0 ? view.raised : Infinity) : lift ? (now - lift.at) / 1000 : Infinity;
        const jump = reduced ? 1 : T.MathUtils.clamp(age / 1.16, 0, 1);
        const height = 4 * jump * (1 - jump);
        const dir = right ? -1 : 1;
        mesh.scale.setScalar(size * .45);
        mesh.position.set(x + dir * size * (1.79 + .34 * Math.sin(phase * 1.45) + .29 * height),
          size * (.23 + .08 * Math.sin(phase * 4) + 1.14 * height), z + size * (1.38 + .15 * Math.cos(phase * 1.45)));
        mesh.rotation.set(.1 * Math.sin(phase * 3), (dir > 0 ? 0 : Math.PI) - .32 + .26 * Math.sin(phase * 2.1),
          .1 * Math.sin(phase * 3.3) + .81 * Math.sin(jump * 2 * Math.PI), 'YXZ');
        if (!obj.foam) group.add(obj.foam = buddyWake());
        obj.foam.position.set(mesh.position.x, .1, mesh.position.z);
        obj.foam.rotation.y = mesh.rotation.y;
        obj.foam.scale.setScalar(size * (1 - height) * (1 + .1 * Math.sin(phase * 6)));
      }
      obj.size = size;
      tow(obj, v, t, now, { x, z, size, dir: right ? -1 : 1, wide: w / h });
      if (mine && obj.chick && group.visible) {
        const at = obj.chick.model.group.position.clone();
        at.y += .5 * size;
        const far = away(at);
        borne(at, hull.position).project(camera);
        nest = { x: (at.x + 1) * w / 2, y: (1 - at.y) * h / 2, r: size * .7 * h / (2 * Math.tan(camera.fov * Math.PI / 360) * far) };
      }
      if (obj.catch?.lift !== lift) {
        if (obj.catch) dispose(obj.catch.group);
        obj.catch = lift ? landing(lift) : undefined;
        if (obj.catch) group.add(obj.catch.group);
      }
      const won = mine ? (view.prize >= 0 && view.fitting === null && bossFish(view.prize) ? view.raised : -1)
        : lift && bossFish(lift.id) ? (now - lift.at) / 1000 : -1;
      const glory = won < 0 || won * 1000 >= SHOW_MS ? 0 : reduced ? .7 : Math.min(1, won / .25, (SHOW_MS / 1000 - won) / .9);
      if (glory && !obj.pillar) group.add(obj.pillar = pillar());
      if (obj.pillar) {
        obj.pillar.visible = glory > 0;
        obj.pillar.position.set(x, 0, z);
        obj.pillar.scale.set(size * (1.2 - .2 * glory), 1, size * (1.2 - .2 * glory));
        obj.pillar.material.uniforms.t!.value = reduced ? 0 : t;
        obj.pillar.material.uniforms.fade!.value = glory;
      }
      // It drops out of the sky onto whoever takes the lead, and hangs over their hat.
      if (v.crowned !== !!obj.crown) {
        if (obj.crown) { obj.crown.mesh.removeFromParent(); dispose(obj.crown.mesh); obj.crown = undefined; }
        else obj.skipper.group.add((obj.crown = { mesh: prizeCrown(), since: now }).mesh);
      }
      if (obj.crown) {
        const f = reduced ? 1 : Math.min(1, (now - obj.crown.since) / 620), fall = (1 - f) ** 2;
        obj.crown.mesh.position.y = obj.skipper.top + obj.high + .17 + 2.6 * fall + (reduced ? 0 : .035 * Math.sin(t * 2.2));
        obj.crown.mesh.rotation.y = reduced ? .4 : t * .9 + 9 * fall;
        obj.crown.mesh.scale.setScalar(1.35);
      }
      const tagY = (call ? size * 3.22 : Math.min(3.35, size * (v.hull ? 3.22 : 2.55))) + (call ? 0 : size * ((obj.crown ? .5 : 0) + obj.high + (view.bomb?.on === whoOf(v.key) && boom < 0 ? .95 : 0)));
      tag.visible = !mine && (view.prize < 0 || !!lift) && !view.film?.bare;
      // A run is worth showing off from its third catch.
      const run = !mine && (v.run ?? 0) >= 3 ? v.run! : 0;
      if (run !== obj.run) flagRun(tag, v.name, obj.run = run);
      tag.position.set(x, tagY, z);
      tag.scale.set(5.2, 0.975, 1).multiplyScalar(Math.min(1.2, narrow * 1.38));
      // On a wide picture the controls are right below my boat.
      // While I doze on my flamingo it is the boat itself that is free.
      if (mine) obj.berth.set(x + size * .3, .02, z + size * (w > h ? 1.55 : 2.1), .8 * size).lerp(new T.Vector4(x + size * .5, size * .42, z, .7 * size), obj.doze);
      else obj.berth.set(x, tagY + .42 * tag.scale.y, z, size);
      const wake = sea.wakes[i];
      if (wake) wake.set(x, z, size);
      // Nobody lights theirs at the same moment, and none of them burns quite steadily.
      const light = T.MathUtils.smoothstep(night, .22 + .28 * obj.dusk, .4 + .28 * obj.dusk) * chill(v, t)
        * (reduced ? 1 : .93 + .05 * Math.sin(t * 6.1 + i * 2) + .04 * Math.sin(t * 13.7 + i));
      obj.lamp.show(light);
      if (light > .01 && group.visible && hull.visible) {
        const foot = obj.lamp.at.getWorldPosition(new T.Vector3());
        sea.lamps[i]?.set(foot.x, foot.z, size, light);
        if (i < glows.length) {
          glows[i]!.position.copy(foot).add(new T.Vector3(.1, .1, .55).multiplyScalar(size));
          glows[i]!.intensity = 3.4 * light * size;
        }
      }
      const challenge = v.challenge, elapsed = challenge ? t - challenge.bite / 1000 : -1;
      const leap = challenge && elapsed >= 0 && elapsed < 15 ? sweep(challenge.id, elapsed).leap : null;
      // Only I know how my fight goes: a friend's float stays where it is.
      const want = mine && v.cast ? reach(tug.done, leap !== null) : obj.cast ? obj.out : 1;
      obj.out = reduced ? want : obj.out + (want - obj.out) * Math.min(1, dt / 90);
      const floatX = x + (right ? -1 : 1) * size * 3.04 * obj.out;
      if (obj.catch) {
        const { fish, spray, stars, lift } = obj.catch;
        const age = Math.max(0, now - lift.at) / 1000;
        const jump = Math.min(1, age / 0.69);
        const fly = 1 - (1 - jump) ** 2;
        const k = Math.min(1, narrow * 1.16) * T.MathUtils.clamp((SHOW_MS / 1000 - age) / 0.29, 0, 1);
        const start = lift.id >= 25 && lift.id < 30 ? whirl : new T.Vector3(floatX, 0, z + 0.93);
        const high = Math.min(4.4, tagY + 1.54 * Math.min(1, narrow * 1.4));
        // The chart and salvage control are fixed in screen pixels. Check the landing spot in that
        // space before animating the jump, especially for the middle boat and a phone on its side.
        const spot = fish.position.set(x + side * 0.39 * space, high, z + 0.48).project(camera);
        // My own boss is named in a taller bar where the salvage control would be, on all but the low tiles (haul.css).
        const top = h <= 235 ? 41 : view.boats[0]!.challenge ? h <= 290 ? 94 : h <= 400 ? 114 : 134
          : view.salvage || view.standings ? h <= 400 ? 94 : 114 : h <= 400 ? 50 : 59;
        if (Math.abs(spot.x) * w / 2 < 105 + h * 0.11) {
          spot.y = Math.min(spot.y, 1 - 2 * Math.min(0.43, top / h + 0.09));
        }
        spot.unproject(camera);
        tag.position.y = Math.min(tagY, spot.y - 1.36 * k);
        fish.position.y += 0.105 * Math.sin(age * 5);
        fish.position.lerp(start, 1 - fly);
        fish.position.y += 0.72 * Math.sin(Math.PI * jump);
        fish.rotation.set(0.12, -0.29 + Math.PI * 2 * fly + Math.sin(age * 3) * 0.22, 0.14 * Math.sin(age * 6));
        fish.scale.setScalar(k);
        const splash = Math.min(1, age / 0.77);
        spray.visible = splash < 1;
        spray.position.copy(start);
        spray.position.y += 5 * size * splash * (1 - splash);
        spray.scale.setScalar(size * (0.25 + 1.14 * splash));
        stars.visible = age > 0.37;
        stars.position.copy(fish.position);
        stars.scale.setScalar(k * (0.96 + 0.06 * Math.sin(age * 7)));
        stars.rotation.z = 0.15 * Math.sin(age * 4);
      }
      const target = v.cast || v.pulling ? 1 : 0;
      if (obj.breach?.id !== challenge?.id) {
        if (obj.breach) dispose(obj.breach.group);
        obj.breach = challenge ? breaching(challenge.id) : undefined;
        if (obj.breach) group.add(obj.breach.group);
      }
      if (obj.breach) obj.breach.group.visible = leap !== null;
      // A Titan dwarfs the boat that hooked it.
      const colossal = challenge && challenge.id >= TITANS ? 1.75 : 1.35;
      if (strike === i) {
        // To one side of the sky and then the other, clear of what is written in the middle, and nearer on a tile
        // that is taller than wide, where its wandering would take it off the edge.
        const n = fights[i]!.bolts + challenge!.bite;
        bolt.strike(challenge!.bite % 1000 + 7 * fights[i]!.bolts);
        bolt.mesh.position.set((n % 2 ? 1 : -1) * 10.2 * Math.min(1.9, w / h) * (.5 + .14 * (n % 3)) * (w < h ? .85 : 1), 0, -15);
        bolt.mesh.scale.x = Math.min(1, w / h);
        bolt.mesh.material.uniforms.fade!.value = flash;
      }
      obj.cast += Math.sign(target - obj.cast) * Math.min(Math.abs(target - obj.cast), dt / 430);
      const landed = mine ? (view.prize >= 0 ? view.raised : Infinity) : lift ? (now - lift.at) / 1000 : Infinity;
      // Whoever has both flippers free leaps and dances for as long as there are fireworks, or the choir sings.
      // They start with a leap and finish the last one.
      const beat = (t + i * .8) % 3.4, free = landed === Infinity && !v.cast && !v.pulling && !v.dive && v.cocoa < 0;
      const party = obj.party = free && (evening === 1 || singing || healed || merry > .8 ? obj.party || beat < Math.max(.1, dt / 1000) : obj.party && beat < .9);
      const cheer = party ? beat : landed;
      const rest = v.cocoa >= 0 && v.nap === undefined ? 1 : 0;
      obj.rest = reduced ? rest : T.MathUtils.clamp(obj.rest + (rest ? dt / 900 : -dt / 300), 0, 1);
      // However the boat points, its crew turn towards whoever watches.
      const turn = right ? .76 : -.76;
      pose(obj.skipper, { x: .54, y: .5, z: 0, size: 1, turn }, t + i, obj.cast, cheer,
        party || (mine ? view.jackpot : !!lift && jackpot(lift)), reduced, obj.rest);
      obj.skipper.group.rotation.z += .26 * pull;
      if (heave > .5) obj.skipper.flippers.forEach((flipper, j) => { flipper.rotation.x += (j ? -1 : 1) * Math.min(1, heave - .5) * (2.3 + .25 * Math.sin(t * 21 + 2 * j)); });
      const flight = v.leap && !view.tank ? leaping(v.leap, t * 1000) : null;
      if (flight) { soar(obj.skipper, flight); leapers.push(v.key); }
      if (loose && v.cocoa < 0) obj.skipper.flippers.forEach((flipper, j) => { flipper.rotation.set((j ? -1 : 1) * (2.4 + .5 * Math.sin(t * 24 + 2 * j)), 0, 0); });
      heap(obj, v, t, dt);
      if (obj.rest && !obj.cocoa) obj.skipper.group.add((obj.cocoa = cocoa()).group);
      obj.cocoa?.show(t + i, obj.rest, Math.max(0, -sunAt(t)), reduced);
      obj.hands.forEach(({ mesh, y, size }, j) => {
        const hop = reduced ? 1 : T.MathUtils.clamp((cheer - .25 - .15 * j) / .6, 0, 1);
        mesh.position.y = y + size * .32 * Math.sin(Math.PI * hop);
        mesh.rotation.y = turn;
        mesh.rotation.z = reduced ? 0 : .06 * Math.sin(t * 2 + j * 2);
      });
      const hard = leap !== null ? .8 : v.pulling ? .45 : (mine ? tug.on : elapsed >= 0) ? .35 : v.cast ? .1 : 0;
      obj.drag = reduced ? hard : obj.drag + (hard - obj.drag) * Math.min(1, dt / 140);
      const drag = Math.min(1.5, obj.drag + pull);
      rod.bend(drag);
      if (mine && tugs !== tug.n) {
        // Where the float was when it was pulled, and it goes on from there.
        tugs = tug.n;
        spat.group.position.set(v.pulling ? whirl.x : floatX, .14, v.pulling ? whirl.z : z + .93);
        spat.group.scale.setScalar(size);
        choir.pull(spat.group.position, tug.tones, now - 1000 * tug.since, size);
      }
      line.visible = bobber.visible = obj.cast > 0;
      if (line.visible) {
        const end = v.pulling ? whirl : new T.Vector3(floatX, 0.08 + Math.sin(t * 3) * 0.076 - .1 * pull, z + 0.93);
        if (obj.breach && leap !== null) {
          const { fish, foam, wave } = obj.breach;
          const k = narrow * (mine ? 1.16 : .86) * colossal;
          const dir = right ? 1 : -1;
          const f = reduced ? .5 : leap, arc = 4 * f * (1 - f);
          const impact = f < .5 ? 2 * f : 2 * (1 - f);
          const base = floatX + dir * (f - .5) * 1.4 * k;
          fish.position.set(base, -.72 * k + (2.54 + .72 * k) * arc, end.z);
          fish.rotation.set(.16, (dir < 0 ? Math.PI : 0) - .32, 1.1 - 2.2 * f, 'YXZ');
          fish.scale.setScalar(k);
          foam.position.set(floatX + dir * (f < .5 ? -.7 : .7) * k, -.06, end.z);
          foam.scale.set(k * (.6 + impact), k * (1 - impact) * 1.6, k * (.6 + impact));
          wave.position.copy(foam.position);
          wave.position.y = .14;
          wave.scale.setScalar(k * (.84 + 1.6 * impact));
          wave.material.opacity = .9 * (1 - impact);
          end.copy(fish.position);
          end.y = Math.max(.08, end.y);
          if (!reduced) hull.rotation.z -= arc * .17;
        }
        if (fights[i] && leap === null && !sea.beast.z) {
          // It circles the float until it comes up, wider before the bite than after.
          const turn = reduced ? 1 : t * 1.5 + i, reach = narrow * colossal * (elapsed < 0 ? 1.9 : 1.25);
          sea.beast.set(end.x + reach * Math.cos(turn), end.z + .6 * reach * Math.sin(turn), narrow * colossal * 1.45,
            Math.atan2(.6 * Math.cos(turn), -Math.sin(turn)));
        }
        // So does whatever has just swallowed a skipper's fish, smaller and closer in, while no boss has the water.
        if (gulping(v, t) && !fights.some(Boolean) && !sea.beast.z) {
          const turn = reduced ? 1 : t * 2.1 + i, reach = narrow * .95;
          sea.beast.set(end.x + reach * Math.cos(turn), end.z + .6 * reach * Math.sin(turn), narrow * 1.35,
            Math.atan2(.6 * Math.cos(turn), -Math.sin(turn)));
        }
        line.material.color.setHex(leap === null ? 0xfffada : 0xff6935);
        const tip = hull.localToWorld(rod.tip.clone());
        bobber.position.lerpVectors(tip, end, obj.cast);
        bobber.position.y += Math.sin(obj.cast * Math.PI) * 1.28;
        for (let j = 0; j < points.length; j++) {
          const f = j / (points.length - 1);
          // The harder it drags the straighter the line, and it hums for a moment after a pull.
          points[j]!.lerpVectors(tip, bobber.position, f).y -= Math.sin(f * Math.PI) * .4 * (1 - .8 * T.MathUtils.clamp(2 * drag, -.5, 1))
            + .06 * pull * Math.sin(f * Math.PI * 4 + t * 70);
        }
        line.geometry.setFromPoints(points);
      }
    });
    // Now and then something far bigger than any boss passes beneath every boat, from one side of the harbour to the
    // other, weaving a little. With reduced motion it is simply there, under the boats, and then it is not. A boss
    // has the water to itself: its own shadow goes with every leap, and this one must not take its place then.
    lurking = 0;
    juggle(view, t, w, h, scale);
    rescue(view, t, now, w, h);
    audience(view, t, dt, w, h, scale, night);
    surgery(view, t, w, h, night);
    legend(view, t, dt, w, h, night);
    yule(view, t, w, h, back, night);
    mischief(view, t, w, h);
    siesta(view, t, dt, w, h);
    haunting(view, t, w, h);
    stow(view, t, w, h);
    hotPotato(view, t, w, h);
    paint(view, t, w, h);
    if (view.below !== null && !fights.some(Boolean)) {
      const f = view.below / PASSAGE, size = 4.2 * Math.max(.7, narrow);
      if (reduced) sea.beast.set(0, 1.2, size * Math.sin(Math.PI * f), 0);
      else sea.beast.set((f - .5) * 52, 1.2 + 1.5 * Math.sin(f * 5), size, Math.atan2(7.5 * Math.cos(f * 5), 52));
      lurking = sea.beast.z;
    }
    // An outfit on show is filed below the catches: -2 for the first.
    const wanted = view.fitting === null ? view.prize : -2 - view.fitting;
    if (wanted !== shown || gilded !== view.gold) {
      if (trophy) dispose(trophy);
      shown = wanted; gilded = view.gold;
      fitted = shown < -1 ? penguin(-2 - shown, threeColourOf(view.boats[0]!.key).getHex()) : undefined;
      trophy = fitted?.group ?? (shown < 0 ? undefined : clear(specimen(shown, gilded)));
      if (trophy) scene.add(trophy);
    }
    const bigPay = !view.tank && view.jackpot;
    burst.visible = !!trophy && !view.tank && (view.fresh || bigPay);
    coins.visible = !!trophy && bigPay && !reduced && view.raised < 1.94;
    if (fitted) {
      // Facing the room and dancing, so every side of the outfit comes round.
      pose(fitted, { x: 0, y: 1.55, z: 1, size: 2.25 * Math.min(1, narrow * 1.4), turn: view.rotation - Math.PI / 2 }, t, 0, 1, true, reduced);
    } else if (trophy) {
      const f = Math.min(1, view.raised / 0.67);
      const big = (shown >= 25 && shown < 35) || shown >= 85 || bigPay;
      trophy.position.set(view.tank ? 0 : big ? 0.14 * space : 1.12 * space,
        view.tank ? 2.65 : -0.5 + (bigPay && narrow < .9 ? 2.34 : 2.84) * f + 0.82 * Math.sin(f * Math.PI), view.tank ? 1 : 1.5);
      trophy.position.y += Math.sin(t * 3) * 0.12;
      trophy.rotation.set(0.08, view.tank ? view.rotation + t * 0.42 : -0.39 + f * 2 * Math.PI, 0.12 * Math.sin(t * 4));
      trophy.scale.setScalar((view.tank ? 1.48 : big ? 1.54 : view.fresh ? 1.04 : 0.83) * Math.min(1, narrow * 1.4));
      if (coins.visible) {
        const wallet = new T.Vector3(-.84, .83, 0);
        wallet.z = trophy.position.clone().project(camera).z;
        wallet.unproject(camera);
        for (let j = 0; j < coins.count; j++) {
          const a = j * 2.4, r = (.88 + .39 * Math.sin(31 * j)) * narrow;
          const p = T.MathUtils.clamp((view.raised - .21 - .5 * j / coins.count) / 1.17, 0, 1);
          const arc = 4 * p * (1 - p);
          coin.position.lerpVectors(trophy.position, wallet, p ** 3);
          coin.position.x += 3.1 * Math.cos(a) * arc * r;
          coin.position.y += (1.3 + Math.sin(a) * 2.55) * arc * r;
          coin.position.z += Math.sin(j * 7) * arc;
          coin.scale.setScalar(narrow * Math.min(1, arc * 4));
          coin.rotation.set(p * 12 + j, a, p * 8);
          coin.updateMatrix();
          coins.setMatrixAt(j, coin.matrix);
        }
        coins.instanceMatrix.needsUpdate = true;
      }
      if (burst.visible) {
        burst.position.copy(trophy.position);
        burst.position.z -= 0.48;
        burst.quaternion.copy(camera.quaternion);
        burst.rotateZ(view.raised * 0.41);
        burst.scale.setScalar(trophy.scale.x * (4.4 + Math.sin(f * Math.PI) * 1.6) * f);
      }
    }
    if (crest) float(view, back);
    renderer.render(scene, camera);
    pace?.drawn(began);
  }
  // Everything that floats, by as much as the water is higher where it is.
  function float(view: Picture, back: number) {
    const boats = new Map(view.boats.map(v => { const { group, hull } = fleet.get(v.key)!; return [group as T.Object3D, hull.position] as const; }));
    for (const o of scene.children) {
      if (o !== choir.group && land.has(o) || o === trophy || !o.visible) continue;
      const { x, z } = boats.get(o) ?? (o === choir.group ? { x: 0, z: back } : o.position.z || o.position.x ? o.position : o.children.find(c => c.visible)?.position ?? o.position);
      if (!x && !z) continue;
      const by = rise(x, z, crest!);
      o.position.y += by;
      lifted.push([o, by]);
    }
  }
  // Off the crest and over in the air, about the middle of the body, or flat on the belly.
  function soar({ group, flippers }: Penguin, { good, air, down }: NonNullable<ReturnType<typeof leaping>>) {
    const up = 4 * air * (1 - air), high = [.5, 1.5, 2.3][good]!;
    if (reduced) { group.position.y += .3 * up; return; }
    const flat = Math.min(1, 1.6 * air) * (1 - T.MathUtils.smoothstep(down, .55, 1));
    const turn = good ? -2 * Math.PI * good * T.MathUtils.smootherstep(air, 0, 1) : -1.45 * flat;
    const middle = new T.Vector3(0, .62, 0), swung = middle.clone().sub(middle.clone().applyAxisAngle(new T.Vector3(0, 0, 1), turn));
    group.position.add(swung.multiply(group.scale).applyEuler(new T.Euler(group.rotation.x, group.rotation.y, 0)));
    group.position.y += high * up - (good ? 0 : .3 * flat);
    group.rotation.z += turn;
    // Tucked in for a turn, and all four of them away from it in a fall.
    flippers.forEach((flipper, i) => { flipper.rotation.set((i ? -1 : 1) * (good ? 2.9 - 2.2 * Math.sin(Math.PI * air) : 1.7 * flat), 0, 0); });
  }
  function catches() {
    return [...fleet.values()].flatMap(o => o.group.visible && o.catch ? [o.catch.lift.id] : []);
  }
  function buddies() {
    return [...fleet.values()].flatMap(o => o.group.visible && o.buddy ? [o.buddy.id] : []);
  }
  // What each boat has in tow, mine first: how much it was fed, whether it is still an egg, has hearts, or naps.
  function chicks() {
    return [...fleet.values()].flatMap(o => o.group.visible && o.chick ? [{ fed: o.chick.fed, egg: o.chick.model.egg, loved: o.chick.model.loved, napping: o.chick.model.napping }] : []);
  }
  function storm() {
    return weather;
  }
  function runs() {
    return [...fleet.values()].map(o => o.run);
  }
  // Whose heads have the derby's crown over them.
  function crowns() {
    return [...fleet].flatMap(([key, o]) => o.group.visible && o.hull.visible && o.crown ? [key] : []);
  }
  // What everybody has on their heads, mine first.
  function piles() {
    return [...fleet.values()].flatMap(o => o.group.visible && o.hull.visible ? [o.pile.map(({ kind }) => kind)] : []);
  }
  // How big the shadow of what passes below is in the water right now: 0 with none.
  function shadow() {
    return lurking;
  }
  // How many skippers are drawn with a mug in their flippers.
  function mugs() {
    return [...fleet.values()].filter(o => o.group.visible && o.hull.visible && o.rest > 0).length;
  }
  // How far out my own float is, from 1 as it was cast.
  function out() {
    return [...fleet.values()][0]?.out ?? 1;
  }
  // How many bursts the scene has open.
  function show() {
    return rockets.shown;
  }
  // How many of the choir are out of the water, and how many notes are in the air.
  function sings() {
    return { heads: choir.heads(), air: choir.air() };
  }
  // Whose chicks an octopus holds, how many whacks it has had here, and who wears a cape.
  function heroes() {
    const all = [...fleet].filter(([, o]) => o.group.visible);
    return { held: all.filter(([, o]) => o.octopus?.model.group.visible).map(([key]) => key), capes: all.filter(([, o]) => o.cape).map(([key]) => key) };
  }
  // What the beach ball is drawn as, a place in LOOKS (core/haulball.ts), or null.
  function toys() {
    return beach.shown;
  }
  // Whether the scene has the stone's parts, whether the rod is out of it (null without the stone), who is on it, and whose rod is golden.
  function lore() {
    const whose = (is: (o: ReturnType<typeof launch>) => boolean) => [...fleet].flatMap(([key, o]) => o.group.visible && is(o) ? [key] : []);
    return { ready: quarried(), out: rock.here ? rock.out : null, on: whose(o => o.leapt === 1), gilt: whose(o => !!o.gilt) };
  }
  // Whether the scene has a bomb or its bang, and whose skippers are black.
  function soot() {
    return { ready: stocked(), bomb: bombs.here, black: [...fleet].flatMap(([key, o]) => o.group.visible && o.soot ? [key] : []) };
  }
  // What the scene has of the Christmas tree (haultree.ts), or null.
  function jolly() {
    return wood.shown;
  }
  // What the gnome is up to, a place in ANTICS (core/haulgnome.ts), or null.
  function antics() {
    return imp.antic;
  }
  // How many boats have their lamp lit.
  function lamps() {
    return [...fleet.values()].filter(o => o.lamp.at.visible).length;
  }
  function outfits() {
    return [...fleet.values()].map(o => o.skipper.look);
  }
  // Who has a snorkel on and who a starfish, and whether the stranger is there.
  function shoved() {
    const names = (part: 'snorkel' | 'starfish') => [...fleet].flatMap(([key, o]) => o[part] && o.hull.visible ? [key] : []);
    return { out: names('snorkel'), wet: names('starfish'), stranger: !!stranger };
  }
  const dozers = () => [...fleet].flatMap(([key, o]) => o.nap && o.doze === 1 && o.group.visible ? [key] : []);
  function ducks() {
    return [...fleet.values()].flatMap(o => o.group.visible && o.duck?.group.visible ? [o.duck.glasses.visible] : []);
  }
  // Without a GPU there are too few pictures in a second for a camera that moves.
  return { draw, smooth: !software, graphics: () => graphics, setGraphics(to: Graphics) { graphics = to; width = 0; }, lens: () => camera.position.toArray(), portrait: album.portrait, airborne: () => airborne, catches, buddies, chicks, ducks, lamps, outfits, runs, crowns, piles, spot: () => spot, nest: () => nest, docks: () => docks, storm, shadow, mugs, out, show, sings, heroes, courtly: () => court.here, teeth: () => teeth, toy: () => toy, toys, perch: () => perch, antics, hotspot: () => hotspot, soot, grip: () => grip, lore, present: () => present, jolly, peeper: () => peeper, thought: () => thought, shoved, dozers, surf: () => ({ high: crest?.high ?? 0, up: leapers }),
    spooks: () => ({ ghosts: [...fleet].flatMap(([key, o]) => o.ghost ? [key] : []), sheets: [...fleet].flatMap(([key, o]) => o.sheet ? [key] : []), ship: !!wraith?.mesh.visible }), lair: (key: string) => lairs.get(key), close() { if (underwater) dispose(underwater.scene); coins.dispose(); spat.close(); album.close(); twister.close(); rockets.close(); dispose(scene); for (const { suit } of fleet.values()) scrap(suit); renderer.dispose(); } };
}
