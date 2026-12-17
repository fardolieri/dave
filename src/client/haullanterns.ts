import * as T from 'three';
import { LANTERNS } from '../core/haul';

// A bell, seven trailing ribbons, a halo and its reflection share one mesh across the whole shoal.
// The vertex shader bends the grid for each part. Every crew member sees the same flight paths.
export function lanterns(scene: T.Scene, lite: boolean) {
  const mesh = new T.InstancedBufferGeometry();
  const vertices: number[] = [], indices: number[] = [];
  function grid(part: number, cols: number, rows: number) {
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) {
      const n = vertices.length / 3;
      vertices.push(i / cols, j / rows, part);
      if (i && j) indices.push(n - cols - 2, n - cols - 1, n, n - cols - 2, n, n - 1);
    }
  }
  grid(0, lite ? 24 : 48, 12);
  for (let i = 1; i <= 7; i++) grid(i, 1, lite ? 10 : 18);
  grid(8, 1, 1);
  grid(9, 1, 1);
  mesh.setIndex(indices);
  mesh.setAttribute('position', new T.Float32BufferAttribute(vertices, 3));
  const flights: number[] = [];
  mesh.instanceCount = lite ? 16 : 28;
  for (let i = 0; i < mesh.instanceCount; i++) {
    const near = i % 4 < 2;
    const side = i % 2 ? 1 : -1;
    const x = side * (near ? .69 + .13 * Math.sin(i * 42) : .15 + .72 * Math.abs(Math.sin(i * 7.3)));
    const z = near ? -3 - .5 * (i % 7) : -10 - i % 11;
    flights.push(x, z, 1.3 + i * .42, near ? .7 + .13 * Math.cos(i * 19) : .42 + .17 * Math.cos(i * 3.2));
  }
  mesh.setAttribute('flight', new T.InstancedBufferAttribute(new Float32Array(flights), 4));
  const uniforms = { time: { value: 0 }, aspect: { value: 1 }, glow: { value: 0 } };
  const material = new T.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending,
    vertexShader: `
      attribute vec4 flight;
      uniform float time,aspect,glow;
      varying vec3 tint,part;
      varying float light;
      void main(){
        float age=time-flight.z;
        float pulse=time*3.+flight.x*12.;
        float size=flight.w*min(1.25,aspect+.32);
        vec3 center=vec3(flight.x*min(aspect,1.9)*(11.-flight.y)*.37 + .46*sin(pulse*.28),
          age*.91-.48+.16*sin(pulse),flight.y+sin(pulse*.41));
        part=position;
        float u=position.x, v=position.y, kind=position.z;
        tint=mix(vec3(.08,.98,.92),vec3(.99,.23,.68),.5+.5*sin(flight.z*5.2));
        if(flight.w>.78) tint=vec3(1.,.61,.12);
        light=glow*smoothstep(-.8,.65,age)*(1.-smoothstep(8.,11.,age));
        vec3 p;
        if(kind<.5){
          float a=u*6.283185;
          float r=sin(v*1.94)*(.85+.12*sin(pulse-v*1.4));
          p=vec3(r*cos(a),.84*cos(v*1.94)+.08*cos(8.*a)*v*v,r*sin(a));
        }else if(kind<7.5){
          float a=kind*.897598;
          float lag=pulse-4.*v+a;
          p=vec3(.52*cos(a)+v*.24*sin(lag),-.15-v*(1.72+.48*sin(a*3.)),.52*sin(a)+v*.2*cos(lag));
          p.x+=(u-.5)*(.068-.048*v);
        }else if(kind<8.5){
          p=vec3((position.xy-.5)*4.,0.);
        }else{
          center.y=.11;
          p=vec3((u-.5)*3.,0.,(v-.5)*6.);
        }
        gl_Position=projectionMatrix*modelViewMatrix*vec4(center+size*p,1.);
      }`,
    fragmentShader: `
      varying vec3 tint,part;
      varying float light;
      void main(){
        float u=part.x,v=part.y,kind=part.z;
        float alpha;
        vec3 color=tint;
        if(kind<.5){
          float rim=smoothstep(.86,.99,v);
          float ribs=pow(max(0.,cos(u*50.265)),12.);
          float spots=smoothstep(.88,1.,sin(u*100.53))*exp(-abs(v-.76)*48.);
          alpha=.16+.64*rim+.26*ribs+spots+.38*(1.-v);
          color+=vec3(.46)*max(rim,spots);
        }else if(kind<7.5){
          alpha=(1.-v)*(.58+.34*sin(v*19.+kind));
        }else{
          float r=length(part.xy-.5);
          alpha=kind<8.5 ? .66*exp(-r*9.) : .49*exp(-r*7.)*(.6+.4*sin(122.*v+sin(u*32.)));
        }
        gl_FragColor=vec4(color,alpha*light);
      }`,
  });
  material.forceSinglePass = true;
  const shoal = new T.Mesh(mesh, material);
  shoal.frustumCulled = false;
  scene.add(shoal);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  return (time: number | null, aspect: number) => {
    shoal.visible = time !== null;
    if (time === null) return 0;
    uniforms.time.value = reduced ? 8 : time;
    uniforms.aspect.value = aspect;
    return uniforms.glow.value = T.MathUtils.smoothstep(Math.min(time, LANTERNS - time), 0, 2.5);
  };
}
