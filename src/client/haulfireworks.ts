import * as T from 'three';
import { aloft, HANG, RISE, type Shape } from '../core/haulshow';

export type Aloft = ReturnType<typeof aloft>;

// The pictures, as the corners of an outline that faces the harbour, in a square of two by two.
const around = (n: number, at: (a: number) => [number, number]) => Array.from({ length: n }, (_, i) => at(2 * Math.PI * i / n));
const OUTLINES: Partial<Record<Shape, [number, number][]>> = {
  heart: around(48, a => [Math.sin(a) ** 3, .1 + (13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a)) / 16]),
  star: around(10, a => { const r = Math.round(a * 5 / Math.PI) % 2 ? .45 : 1.05; return [r * Math.sin(a), r * Math.cos(a)]; }),
  // Nose to the right, all round the body to where the tail begins, and the tail.
  fish: [...Array.from({ length: 25 }, (_, i): [number, number] => {
    const a = (i - 12) / 12 * 2.68;
    return [.36 + .74 * Math.cos(a), .56 * Math.sin(a)];
  }), [-1, .56], [-.76, 0], [-1, -.56]],
};

// Where the sparks of each shape fly to, in a sphere of one: all round for a ball and a willow.
function aims(shape: Shape, count: number): number[] {
  const corners = OUTLINES[shape], list: number[] = [];
  if (!corners) {
    for (let i = 0; i < count; i++) {
      if (shape === 'ring') {
        // A hoop, tilted, round a small ball.
        const a = 2 * Math.PI * i / count, y = 1 - 2 * (i + .5) / count, r = Math.sqrt(1 - y * y);
        if (i % 3 === 0) list.push(.42 * r * Math.cos(i * 2.4), .42 * y, .42 * r * Math.sin(i * 2.4));
        else list.push(Math.cos(a), .34 * Math.sin(a) + .24 * Math.cos(a), .9 * Math.sin(a));
        continue;
      }
      const y = 1 - 2 * (i + .5) / count, r = Math.sqrt(1 - y * y);
      // A few fall short, so the ball has an inside.
      const reach = i % 4 ? .93 + .07 * Math.sin(i * 42) : .5;
      list.push(r * Math.cos(i * 2.4) * reach, y * reach, r * Math.sin(i * 2.4) * reach);
    }
    return list;
  }
  // Evenly along the outline.
  const legs = corners.map(([x, y], i) => { const [u, v] = corners[(i + 1) % corners.length]!; return Math.hypot(u - x, v - y); });
  const all = legs.reduce((a, b) => a + b, 0);
  for (let i = 0; i < count; i++) {
    // A fish has an eye.
    if (shape === 'fish' && i < 3) { list.push(.68 + .03 * Math.cos(i * 2.1), .16 + .03 * Math.sin(i * 2.1), 0); continue; }
    let way = all * i / count, k = 0;
    while (way > legs[k]!) way -= legs[k++]!;
    const f = way / legs[k]!, [x, y] = corners[k]!, [u, v] = corners[(k + 1) % corners.length]!;
    list.push(x + (u - x) * f, y + (v - y) * f, 0);
  }
  return list;
}

// Every spark is a ribbon from where it is back to where it was a moment ago. One more ribbon is the rocket on its way
// up, and one the light of the moment it opens.
function sparks(shape: Shape, lite: boolean) {
  const count = Math.round({ ball: 170, ring: 132, willow: 104, heart: 92, star: 100, fish: 104 }[shape] * (!lite ? 1 : OUTLINES[shape] ? .75 : .5));
  const rows = shape === 'willow' ? lite ? 4 : 9 : 3;
  const mesh = new T.InstancedBufferGeometry();
  const strip: number[] = [], index: number[] = [];
  for (let r = 0; r <= rows; r++) for (const side of [-1, 1]) {
    const n = strip.length / 3;
    strip.push(r / rows, side, 0);
    if (r && side > 0) index.push(n - 3, n - 2, n - 1, n - 2, n, n - 1);
  }
  mesh.setIndex(index);
  mesh.setAttribute('position', new T.Float32BufferAttribute(strip, 3));
  const dir = aims(shape, count), own: number[] = [];
  for (let i = 0; i < count; i++) own.push(Math.abs(Math.sin(i * 78.233) * 43758.5453) % 1, 0);
  dir.push(0, 0, 0, 0, 0, 0);
  own.push(0, 1, 0, 2);
  mesh.setAttribute('dir', new T.InstancedBufferAttribute(new Float32Array(dir), 3));
  mesh.setAttribute('own', new T.InstancedBufferAttribute(new Float32Array(own), 2));
  mesh.instanceCount = count + 2;
  return mesh;
}

const vertexShader = `
  attribute vec3 dir;
  attribute vec2 own;
  uniform float age,size,fall,trail,wide,hold,dots,still;
  uniform vec3 centre;
  uniform vec2 view; // the picture's shape, and its height in pixels
  varying vec2 along;
  varying float kind,fade,seed;
  // The air stops a spark soon after it is thrown, and from then on it sinks.
  vec3 at(float a){
    a=max(a,0.);
    float gone=1.-exp(-2.7*a);
    return centre+dir*size*gone-vec3(0.,fall*(a-gone/2.7),0.);
  }
  vec3 climb(float a){
    float f=clamp(a/${RISE.toFixed(1)},0.,1.);
    return vec3(centre.x+.16*sin(f*19.)*(1.-f),centre.y*(1.-(1.-f)*(1.-f)),centre.z);
  }
  void main(){
    along=vec2(position.x,position.y);
    kind=own.y; seed=own.x;
    float life=age/${HANG.toFixed(1)};
    if(kind>1.5){
      // The light of the burst itself: gone almost at once, but for a glow in its smoke.
      fade=age<0.?0.:mix(.42*exp(-age*4.),.0,still)*smoothstep(0.,.08,age)+.2*smoothstep(0.,.3,age)*exp(-age*.8)*(1.-smoothstep(.6,1.,life));
      vec4 p=projectionMatrix*viewMatrix*vec4(centre,1.);
      gl_Position=p+vec4((position.x*2.-1.)*size*1.15*projectionMatrix[0][0],position.y*size*1.15*projectionMatrix[1][1],0.,0.);
      return;
    }
    float a,b;
    vec4 p,q;
    if(kind>.5){
      // Up from the water, with a tail that is longest where it is fastest.
      a=age+${RISE.toFixed(1)}; b=a-position.x*.3;
      fade=(1.-smoothstep(-.12,.0,age))*smoothstep(0.,.15,a)*(1.-still);
      p=projectionMatrix*viewMatrix*vec4(climb(b),1.);
      q=projectionMatrix*viewMatrix*vec4(climb(b-.04),1.);
    }else{
      a=mix(age,1.15,still); b=a-position.x*trail*min(1.,.25+a);
      fade=age<0.?0.:mix(1.-smoothstep(hold+.3*seed,min(1.,hold+.34+.28*seed),life),smoothstep(0.,.16,life)*(1.-smoothstep(.55,1.,life)),still);
      p=projectionMatrix*viewMatrix*vec4(at(b),1.);
      q=projectionMatrix*viewMatrix*vec4(at(b-.04),1.);
    }
    if(fade<=0.){ gl_Position=vec4(2.,2.,2.,1.); return; }
    vec2 way=(p.xy/p.w-q.xy/q.w)*vec2(view.x,1.)+vec2(1e-5,0.);
    vec2 side=normalize(vec2(-way.y,way.x));
    float dotted=dots*step(kind,.5), w=max(wide*projectionMatrix[1][1],3.2*p.w/view.y)*(1.-.6*position.x*(1.-dotted));
    p.xy+=side*vec2(1./view.x,1.)*w*position.y;
    // A picture is made of round lights.
    p.xy+=vec2(side.y,-side.x)*vec2(1./view.x,1.)*w*(1.-2.*position.x)*dotted;
    gl_Position=p;
  }`;
const fragmentShader = `
  uniform float age,glitter,dots,still;
  uniform vec3 tint,core;
  varying vec2 along;
  varying float kind,fade,seed;
  void main(){
    if(kind>1.5){
      float r=length(vec2(along.x*2.-1.,along.y));
      gl_FragColor=vec4(mix(tint,vec3(1.),.35),fade*pow(max(0.,1.-r),2.));
      return;
    }
    // A thin bright thread in a wider glow, brightest at the head.
    float dotted=dots*step(kind,.5), end=2.*along.x-1.;
    float r=min(1.,along.y*along.y+end*end*dotted), tail=mix(pow(max(0.,1.-along.x),1.3),1.,dotted);
    float thread=exp(-r*26.), glow=.42*exp(-r*4.5)*(1.-r);
    // White hot at first, then the rocket's colour, and in the end what it burns out in.
    vec3 col=mix(tint,core,smoothstep(1.2,2.4,age+seed*.5));
    if(kind>.5) col=vec3(1.,.72,.36);
    // The last of it glitters, each spark by itself.
    float blink=mix(1.,.3+.7*step(.5,fract(seed*17.+age*(5.+4.*seed))),glitter*smoothstep(1.1,1.9,age)*(1.-still));
    col=col*glow*1.3+mix(col,vec3(1.),.12+.6*exp(-age*4.))*thread;
    gl_FragColor=vec4(col*1.3,fade*tail*blink);
  }`;

export function fireworks(scene: T.Scene, software: boolean) {
  const shapes = new Map<string, ReturnType<typeof sparks>>();
  const slots: T.Mesh<T.BufferGeometry, T.ShaderMaterial>[] = [];
  const group = new T.Group();
  scene.add(group);
  let shown = 0;
  function slot(i: number) {
    if (slots[i]) return slots[i];
    const mesh = new T.Mesh<T.BufferGeometry, T.ShaderMaterial>(new T.BufferGeometry(), new T.ShaderMaterial({
      transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide, vertexShader, fragmentShader,
      uniforms: { age: { value: 0 }, size: { value: 1 }, fall: { value: 0 }, trail: { value: 0 }, wide: { value: 0 }, hold: { value: 0 }, dots: { value: 0 }, glitter: { value: 0 },
        still: { value: 0 }, centre: { value: new T.Vector3() }, view: { value: new T.Vector2() },
        tint: { value: new T.Color() }, core: { value: new T.Color() } },
    }));
    mesh.frustumCulled = false;
    group.add(mesh);
    return slots[i] = mesh;
  }
  return {
    group,
    // How many of them the last picture had open.
    get shown() { return shown; },
    // `rise` and `reach`: how far above the horizon and to the side the picture ends once the camera has settled, as
    // slopes. Fills `lights`, for the water: which way each of the youngest bursts is, how bright, and its colour.
    draw(flying: Aloft, camera: T.PerspectiveCamera, { rise, reach, pixels, lite, still }: { rise: number; reach: number; pixels: number; lite: boolean; still: boolean },
      lights: { way: T.Vector3[]; colour: T.Color[] }) {
      for (const way of lights.way) way.z = 0;
      shown = 0;
      let lit = 0;
      flying.forEach((burst, i) => {
        const mesh = slot(i), u = mesh.material.uniforms;
        mesh.visible = true;
        const willow = burst.shape === 'willow', drawn = burst.shape === 'heart' || burst.shape === 'star' || burst.shape === 'fish';
        const key = burst.shape + (software || lite);
        let shape = shapes.get(key);
        if (!shape) shapes.set(key, shape = sparks(burst.shape, software || lite));
        mesh.geometry = shape;
        const z = -15 - 3 * Math.abs(burst.x), far = 11 - z, half = far * reach;
        const size = burst.size * (drawn ? Math.min(4.2, far * rise * .36, half * .62) : Math.min(5.4, far * rise * .62, half * .8));
        u.centre!.value.set(burst.x * Math.max(0, half - size * .7), 4.65 + far * rise * (.2 + .52 * burst.y), z);
        u.age!.value = burst.age;
        u.size!.value = size;
        u.fall!.value = willow ? 1.5 : drawn ? .25 : .75;
        u.trail!.value = willow ? 1.15 : drawn ? 0 : .55;
        u.wide!.value = drawn ? .3 : willow ? .17 : .2;
        // A picture holds together for longer before it goes out.
        u.hold!.value = drawn ? .5 : .38;
        u.dots!.value = Number(drawn);
        u.glitter!.value = drawn ? 0 : willow || burst.shape === 'ring' ? 1 : .5;
        u.still!.value = Number(still);
        u.view!.value.set(camera.aspect, pixels);
        u.tint!.value.setHex(burst.colour, T.LinearSRGBColorSpace);
        u.core!.value.setHex(willow ? burst.colour : burst.core, T.LinearSRGBColorSpace);
        if (burst.age >= 0) shown++;
      });
      // The youngest last in the list, the brightest on the water.
      for (let i = flying.length - 1; i >= 0 && lit < lights.way.length; i--) {
        const { age, colour } = flying[i]!;
        if (age < 0) continue;
        const c = slots[i]!.material.uniforms.centre!.value as T.Vector3;
        const dx = c.x - camera.position.x, dz = c.z - camera.position.z;
        const glow = still ? .2 * Math.min(1, age, Math.max(0, HANG - age)) : Math.min(1, age / .12) * Math.exp(-age * 1.3);
        lights.way[lit]!.set(dx / Math.hypot(dx, dz), 0, glow);
        lights.colour[lit]!.setHex(colour, T.LinearSRGBColorSpace);
        lit++;
      }
      for (let i = flying.length; i < slots.length; i++) slots[i]!.visible = false;
    },
    close() { for (const shape of shapes.values()) shape.dispose(); },
  };
}
