import * as T from 'three';
import { glass, LAMPS } from './haulboats';

// A boat after dark: whatever is glass on it, its windows and the lamp it has out, is lit from within, and the lamp has
// a glow about it. Two draws more for each boat, and none by day.
const WARM = 0xffc05a;

// The panes of the boat's own mesh once more, a little in front of themselves.
function panes(hull: T.Mesh) {
  const pos = hull.geometry.getAttribute('position'), rgb = hull.geometry.getAttribute('color'), index = hull.geometry.getIndex();
  const { r, g, b } = new T.Color(glass), points: number[] = [], n = index?.count ?? pos.count;
  const is = (i: number) => Math.abs(rgb.getX(i) - r) + Math.abs(rgb.getY(i) - g) + Math.abs(rgb.getZ(i) - b) < .02;
  for (let i = 0; i < n; i += 3) {
    const corners = [i, i + 1, i + 2].map(j => index ? index.getX(j) : j);
    if (corners.every(is)) for (const j of corners) points.push(pos.getX(j), pos.getY(j), pos.getZ(j));
  }
  return new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(points, 3));
}

// The glow about a lamp, `wide` from its middle to its edge. It always faces whoever looks, and is drawn from a little
// nearer than it is, so that no mast cuts it in two.
export function glowing(wide: number, nearer = .5, colour = 'vec3(1.,.64,.25)') {
  return new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({
    transparent: true, depthWrite: false, blending: T.AdditiveBlending, uniforms: { light: { value: 0 }, wide: { value: wide } },
    vertexShader: `varying vec2 p; uniform float wide;
      void main(){
        p=position.xy;
        vec4 at=modelViewMatrix*vec4(0.,0.,0.,1.);
        at.xy+=p*wide*length(modelMatrix[0].xyz);
        at.z+=${nearer.toFixed(1)};
        gl_Position=projectionMatrix*at;
      }`,
    fragmentShader: `varying vec2 p; uniform float light;
      void main(){
        float r=length(p);
        gl_FragColor=vec4(${colour},light*(.62*exp(-r*3.2)+.9*exp(-r*r*70.))*(1.-smoothstep(.6,1.,r)));
      }`,
  }));
}

export function lampOf(hull: T.Mesh, kind: number) {
  const lit = new T.Mesh(panes(hull), new T.MeshBasicMaterial({ color: WARM, transparent: true, depthWrite: false, fog: false,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
  const glow = glowing(1.7);
  glow.position.set(...LAMPS[kind]!);
  hull.add(lit, glow);
  return {
    at: glow,
    show(light: number) {
      lit.visible = glow.visible = light > .01;
      lit.material.opacity = Math.min(1, light);
      glow.material.uniforms.light!.value = light;
    },
  };
}
