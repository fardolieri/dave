// HAUL's paint (core/haulpaint.ts): the splats on a hull, a blob on its way to one, and the rainbow in the sky.
import * as T from 'three';
import { model } from './haulkit';
import { HUES, RAINBOW, type Coat } from '../core/haulpaint';

const pots = HUES.map(([, hex]) => new T.Color(hex));
// Every colour has its place on a hull, red at the bow and violet at the stern, so that all six make a rainbow and a gap
// shows what is missing. `side`: 1 for the side along +z.
export const place = (hue: number, side = 1) => new T.Vector3(1.2 - .5 * hue, .42, .78 * side);

// Paints over the vertex colours of a boat, on the outside of its hull alone: what lies flat, the deck above all, and
// what faces inwards stay as they are. A coat of its own per boat, one program for all of them.
export function coat(mesh: T.Mesh<T.BufferGeometry, T.MeshLambertMaterial>) {
  const u = { wet: { value: new Float32Array(HUES.length) }, pots: { value: pots }, flow: { value: 0 }, run: { value: 0 } };
  mesh.material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, u);
    shader.vertexShader = 'varying vec3 vAt, vOut;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = position; vOut = normal;');
    shader.fragmentShader = `varying vec3 vAt, vOut;
      uniform float wet[6], flow, run;
      uniform vec3 pots[6];
      ` + shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      if (wet[0]+wet[1]+wet[2]+wet[3]+wet[4]+wet[5] > 0. && vOut.z*vAt.z > -.02) {
        float skin = 1.-smoothstep(.55,.8,abs(normalize(vOut).y));
        for (int i=0; i<6; i++) {
          float n = float(i);
          vec2 d = vec2(vAt.x-1.2+.5*n, (vAt.y-.42)*.82);
          float a = atan(d.y,d.x);
          // A ragged edge, and a few runs down the planks.
          float edge = .3+.045*sin(a*5.+n*2.4)+.03*sin(a*11.+n*4.);
          edge += max(0.,-sin(a))*.34*pow(abs(sin(vAt.x*9.+n*1.7)),7.);
          edge = edge*wet[i]-length(d);
          // Thick and wet, with a darker rim that shows on a boat of the same colour.
          vec3 wash = pots[i]*mix(.5,1.5,smoothstep(0.,.05,edge));
          diffuseColor.rgb = mix(diffuseColor.rgb, wash, skin*step(.001,wet[i])*smoothstep(-.012,.012,edge));
        }
        // With all six on it they run into one another and along the boat.
        float at = 6.*fract(run-vAt.x*.33);
        int here = int(at);
        diffuseColor.rgb = mix(diffuseColor.rgb, 1.5*mix(pots[here%6],pots[(here+1)%6],smoothstep(.55,1.,fract(at))), skin*flow*(1.-smoothstep(1.1,1.5,vAt.y)));
      }`);
  };
  // `bow`: how long its rainbow has stood.
  return (on: Coat, bow: number | null, t: number, still: boolean) => {
    u.wet.value.fill(0);
    on.forEach(([hue, at]) => {
      const since = t - at / 1000, f = still ? Number(since >= 0) : Math.max(0, Math.min(1, since / .22));
      // It hits, spreads too far and draws back.
      u.wet.value[hue] = f * (1 + .55 * f * (1 - f));
    });
    u.flow.value = bow === null ? 0 : Math.min(1, bow / .8, (RAINBOW - bow) / 1.5);
    u.run.value = still ? 0 : t * .16;
  };
}

// A blob in flight, and what flies off it as it lands.
export function blob(hue: number) {
  const group = new T.Group(), color = HUES[hue]![1];
  const ball = model(1, true), bits = model(1, true);
  ball.ball(color, 0, 0, 0, .26, .24, .24);
  ball.ball(color, -.2, .03, .04, .15, .14, .14);
  ball.ball(color, -.38, -.02, -.02, .08, .07, .07);
  for (let i = 0; i < 11; i++) {
    const a = i * 2.4, r = .5 + .4 * Math.abs(Math.sin(i * 5.3)), size = .035 + .03 * Math.abs(Math.sin(i * 3.1));
    bits.ball(color, Math.cos(a) * r, Math.sin(a) * r, .4, size, size, size);
  }
  const drop = ball.finish(), spray = bits.finish();
  group.add(drop, spray);
  return { group, drop, spray };
}

// Behind the islands, from one edge of the water to the other.
export function arch(scene: T.Scene) {
  const u = { grown: { value: 0 }, fade: { value: 0 }, pots: { value: HUES.map(([, hex]) => new T.Color().setHex(hex, T.LinearSRGBColorSpace)) } };
  const mesh = new T.Mesh(new T.PlaneGeometry(2.1, 1.05).translate(0, .525, 0), new T.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: u,
    vertexShader: 'varying vec2 p; void main(){ p=position.xy; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `varying vec2 p; uniform float grown, fade; uniform vec3 pots[6];
      void main(){
        float r = length(p), band = clamp((1.-r)/.26,0.,1.)*5., from = atan(p.y,-p.x)/3.14159;
        vec3 col = pots[0];
        for (int i=1; i<6; i++) col = mix(col, pots[i], smoothstep(.2,.8,band-float(i)+1.));
        float a = smoothstep(1.,.965,r)*smoothstep(.72,.78,r)*(1.-smoothstep(grown-.03,grown,from));
        gl_FragColor = vec4(mix(col,vec3(1.),.12), a*fade*.8);
      }`,
  }));
  mesh.position.set(0, -1.2, -58);
  mesh.visible = false;
  scene.add(mesh);
  // `since`: how long the oldest of them has stood, null for none. `last`: the latest.
  return (since: number | null, last: number, aspect: number, still: boolean) => {
    mesh.visible = since !== null;
    if (since === null) return;
    mesh.scale.set(Math.min(33, 22 * aspect), 14.5, 1);
    u.grown.value = still ? 1.1 : Math.min(1.1, since / 1.3);
    u.fade.value = Math.min(1, (RAINBOW - last) / 4);
  };
}
