// The sky and the waves share a sun. Work in display colours here, as on a painted backdrop.
import * as T from 'three';
import { model } from './haulkit';
import { skywhale } from './haulmodels';
import { SEAS } from '../core/haulatlas';
import { mistAt, STARFALL, sunAt } from '../core/haul';
import { glowing } from './haullamps';
import { lanterns } from './haullanterns';

// One combined mesh per visited sea. The silhouettes remain readable behind a small phone fleet.
function skyline(index: number) {
  const { ball, box, cone, tube, finish } = model(0);
  const c = SEAS[index]![1], ink = 0x182444, light = 0xffe6a3;
  for (let i = -5; i <= 5; i++) {
    const x = i * 8, h = 3.8 + 2.6 * Math.sin(i * 3.7 + index), z = -36 + 3 * Math.cos(i * 7);
    if (index === 0) {
      ball(0x134e5c, x, 0, z, 6, 2, 4);
      tube(ink, x, h / 2, z, .45, h, .45);
      for (let j = -1; j <= 1; j++) ball(j ? c : 0xffa19e, x + j * 2, h + 1 - Math.abs(j), z, 3, 2, 2);
    } else if (index === 1) {
      for (let j = 0; j < 5; j++) box(j === 4 ? c : ink, x, j * .85, z, 8 - j, 1, 7 - j);
      for (const sign of [-1, 1]) box(c, x + sign * 1.6, 5, z, .54, h, .6);
      box(ink, x, 5 + h / 2, z, 4.5, .76, 1);
    } else if (index === 2 || index === 5) {
      for (let j = -2; j <= 2; j++) {
        const height = 2 * h - Math.abs(j);
        if (index === 2) tube(j % 2 ? c : 0x9b491e, x + j * 1.8, 0, z, 1, height, 1);
        else cone(j % 2 ? c : 0x7388bf, x + j * 2, 0, z, 2, height * 2, 2, j * .23);
      }
    } else if (index === 3 || index === 9) {
      for (let j = 0; j < 13; j++) {
        const a = j * Math.PI / 12;
        box(j === 6 ? light : c, x + 3.65 * Math.cos(a), h * Math.sin(a), z, .93, 1.7, 1, a);
      }
      if (index === 9) ball(ink, x, h + 2, z, 1.6, 1.6, 1.6);
    } else if (index === 4 || index === 6) {
      ball(ink, x, 0, z, 3.95, 1.46, 1.4);
      tube(c, x, 3, z, .14, 6, .14);
      if (index === 6) for (const sign of [-1, 1]) cone(0xabfcee, x + sign * 1.14, 3.64, z, 1.32, 4, .44);
      else for (let j = 0; j < 4; j++) {
        const a = j * Math.PI / 2 + i;
        box(c, x + Math.cos(a) * 1.58, 5 + Math.sin(a) * 1.58, z, 3, .56, .26, a);
      }
    } else {
      cone(ink, x, 0, z, 4.7, h * 2, 3);
      if (index === 7) for (let j = 0; j < 4; j++) ball(0x474376, x + j, h + 3, z, 3, 1 + j % 2, 2);
      else for (let j = 0; j < 6; j++) {
        const a = j * Math.PI / 3;
        ball(c, x + 1.5 * Math.cos(a), h + 1 + 1.5 * Math.sin(a), z, 1.6, .64, .5, a);
        ball(light, x, h + 1, z, .68, .68, .68);
      }
    }
  }
  return finish();
}

// Each streak falls in a plane at a different distance. The tip hits the water just as the ripple opens.
function meteors(scene: T.Scene) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const group = new T.Group();
  scene.add(group);
  const streaks = Array.from({ length: 9 }, (_, i) => {
    const color = i % 3 ? 0xffc15c : 0x7affff;
    const tail = new T.Mesh(new T.PlaneGeometry(1.7, 7).translate(0, 2.8, 0), new T.ShaderMaterial({
      transparent: true, depthWrite: false, blending: T.AdditiveBlending,
      uniforms: { tint: { value: new T.Color(color) }, fade: { value: 0 } },
      vertexShader: `varying vec2 p; void main(){p=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `varying vec2 p; uniform vec3 tint; uniform float fade;
        void main(){
          float r=length(p);
          float trail=exp(-abs(p.x)*21.)*step(0.,p.y)*(1.-smoothstep(0.,6.3,p.y));
          float star=exp(-r*7.)+.6*exp(-abs(p.x*p.y)*110.-r*4.);
          gl_FragColor=vec4(mix(tint,vec3(1.),exp(-r*8.)),fade*(trail+star));
        }`,
    }));
    tail.rotation.z = -.79;
    const ripple = new T.Mesh(new T.RingGeometry(.9, 1, 32).rotateX(-Math.PI / 2),
      new T.MeshBasicMaterial({ color, transparent: true, depthWrite: false }));
    group.add(tail, ripple);
    return { tail, ripple };
  });
  return (time: number | null, aspect: number) => {
    group.visible = time !== null;
    if (time === null) return;
    const strength = T.MathUtils.smoothstep(Math.min(time, STARFALL - time), 0, 1);
    streaks.forEach(({ tail, ripple }, i) => {
      const step = (reduced ? 0 : time * .48) + i * .618;
      const phase = step % 1;
      const x = Math.sin(i * 42 + Math.floor(step) * 23) * Math.min(aspect, 1.65) * 6;
      const z = -3 - i * 2.4;
      const height = 11 - 16 * phase;
      tail.visible = height > 0;
      tail.position.set(x + height, height, z);
      tail.material.uniforms.fade!.value = strength;
      ripple.visible = height <= 0;
      ripple.position.set(x, .12, z);
      ripple.scale.setScalar(Math.max(.01, -height * .44));
      ripple.material.opacity = strength * (1 + height / 5) ** 2;
    });
  };
}

const noise = `
  uniform float t, night, storm, dusk, glow, flash, mist;
  // How far the evening of a show of fireworks has come down: the aurora and the glitter stand back for them.
  uniform float show;
  // The colour of the day's weather, by daylight.
  uniform vec3 hue;
  float hash(vec2 p) {
    vec3 a = fract(p.xyx * vec3(0.1031,0.1030,0.0973));
    a += dot(a,a.yzx+33.33);
    return fract((a.x+a.y)*a.z);
  }
  float noise2(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f*f*(3.-2.*f);
    return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
  }
  // The colour of the mist: blue by night, and the sun comes up in it.
  vec3 haze() { return mix(mix(vec3(.87,.93,.93),vec3(1.,.77,.62),dusk),vec3(.31,.36,.62),night); }
`;

export function seascape(scene: T.Scene, software: boolean, still: boolean) {
  const streaks = meteors(scene);
  const procession = lanterns(scene, software);
  const u = { t: { value: 0 }, night: { value: 0 }, storm: { value: 0 }, dusk: { value: 0 }, glow: { value: 0 },
    flash: { value: 0 }, show: { value: 0 }, hue: { value: new T.Vector3(1, 1, 1) }, beast: { value: new T.Vector4() },
    tint: { value: new T.Color() }, sun: { value: new T.Vector3() },
    // Fireworks on the water (haulfireworks.ts): which way each is, and in z how bright.
    ways: { value: Array.from({ length: 4 }, () => new T.Vector3()) }, shines: { value: Array.from({ length: 4 }, () => new T.Color()) },
    wakes: { value: Array.from({ length: 8 }, () => new T.Vector3()) }, mist: { value: 0 },
    // The lamps of the boats (haullamps.ts): over where on the water, how big the boat is, and how bright.
    lamps: { value: Array.from({ length: 8 }, () => new T.Vector4()) },
    // Which way the lighthouse shines, and how brightly.
    beam: { value: new T.Vector3() },
    // The big wave (core/haulwave.ts): where its crest is and how high, 0 without one.
    wave: { value: new T.Vector2() } };
  const sky = new T.Mesh(new T.SphereGeometry(110, 32, 16), new T.ShaderMaterial({
    side: T.BackSide, depthWrite: false, uniforms: u,
    vertexShader: `varying vec3 dir;
      void main(){ dir=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: noise + `
    varying vec3 dir;
    uniform vec3 sun;
    void main() {
      vec3 ray = normalize(dir);
      float y = max(ray.y,0.);
      float l = length(ray-sun);
      vec3 horizon = mix(vec3(1.,.94,.76),vec3(1.,.47,.31),dusk);
      vec3 zenith = mix(vec3(.19,.62,.94),vec3(.39,.21,.56),dusk);
      vec3 col = mix(horizon,zenith,smoothstep(-.05,.26,y));
      col = mix(col,mix(vec3(.24,.43,.57),vec3(.038,.062,.21),smoothstep(-.05,.21,y)),night);
      vec2 p = ray.xy*vec2(160.,200.);
      float star = hash(floor(p));
      col += night*step(.977,star)*(1.-smoothstep(.0,.22,length(fract(p)-.5)))*(.7+.3*sin(t+star*171.));
      // Folds of aurora behind the cloud deck.
      float ribbon=.084+.04*sin(ray.x*12.+t*.18)+.017*cos(ray.x*26.-t*.21);
      float curtain=exp(-abs(y-ribbon)*19.)*smoothstep(ribbon-.013,ribbon+.01,y);
      col+=mix(vec3(.12,.95,.77),vec3(.72,.15,.98),.5+.5*sin(ray.x*11.+t*.25))
        *curtain*(.44+.56*noise2(vec2(ray.x*154.-t*.37,y*3.)))*(night-.75*show);
      vec3 light = mix(vec3(1.,.77,.34),vec3(.47,.92,1.),night);
      col += light*(.47*exp(-l*10.)+.65*exp(-l*27.));
      col = mix(col, mix(vec3(1.,1.,.91),vec3(.85,1.,1.),night),1.-smoothstep(.036,.038,l));
      vec2 q = ray.xy*vec2(8.,21.)+vec2(t*.026,3.);
      float cloud = noise2(q)+.45*noise2(q*2.7)+.16*noise2(q*6.);
      vec3 fluff = mix(vec3(1.,.99,.91),vec3(1.,.65,.53),dusk);
      col = mix(col,fluff,smoothstep(.83,.94,cloud)*.68*(1.-night)*smoothstep(.01,.055,y));
      col *= mix(hue,vec3(1.),night*.6);
      col = mix(col, mix(vec3(.34,.52,.62),vec3(.08,.12,.24),cloud*.68+y),storm*.92);
      // Lightning inside the cloud deck, brightest low over the water.
      col += flash*vec3(.5,.58,.78)*(.3+.7*cloud)*(1.-smoothstep(.0,.5,y));
      col=mix(col,col*vec3(.85,.55,1.)+vec3(.09,.01,.15),glow);
      if(mist>0.) col=mix(col,haze(),mist*.86*(1.-smoothstep(-.01,.13+.05*(noise2(ray.xy*vec2(9.,3.)+vec2(t*.05,0.))-.5),y)));
      gl_FragColor=vec4(col,1.);
    }`,
  }));
  sky.renderOrder = -2;
  scene.add(sky);
  const sea = new T.Mesh(new T.PlaneGeometry(160, 110, software ? 52 : 156, software ? 48 : 142).rotateX(-Math.PI / 2), new T.ShaderMaterial({
    uniforms: u,
    // WAVE: as `rise` has it. `up` is how much of the wave there is, from 0 to 1 at its crest, and `ahead` how far in front of that.
    vertexShader: `uniform float t,storm;
      uniform vec2 wave;
      varying vec3 v;
      varying float up,ahead;
      // Not with pow, which may be anything for a number below 0.
      float bell(float f){ return exp(-f*f); }
      void main(){
        v=(modelMatrix*vec4(position,1.)).xyz;
        v.y=(sin(v.x*1.6+t*1.9+v.z*.43)*.052+sin(v.z*2.4+t*1.6)*.055+sin(v.z*5.+v.x*3.-t)*.017)*(1.+storm*1.3);
        ahead=v.z-wave.x+.006*v.x*v.x;
        up=bell(ahead/(ahead>0.?1.7:3.4));
        v.y+=wave.y*(up-.14*bell((ahead-4.4)/1.6));
        gl_Position=projectionMatrix*viewMatrix*vec4(v,1.);
      }`,
    fragmentShader: noise + `
      varying vec3 v;
      varying float up,ahead;
      uniform vec2 wave;
      uniform vec3 tint,sun,beam,wakes[8],ways[4],shines[4];
      uniform vec4 beast,lamps[8];
      void main(){
        vec2 p=v.xz;
        float dist=length(cameraPosition-v);
        vec2 q=p*vec2(1.1,2.4);
        float a=noise2(q*.43+vec2(.13,-.29)*t);
        float b=noise2(q*1.24+vec2(-.35,.45)*t+a);
        float c=noise2(q*3.1+vec2(.43,.76)*t+b);
        float crest = a*.35+b*.4+c*.25;
        float depth = smoothstep(7.,30.,dist);
        vec3 col=mix(tint,vec3(.04,.31,.54),depth);
        float tall=wave.y*up;
        col+=vec3(.12,.28,.25)*(crest-.43+(v.y-tall)*1.4);
        col=mix(col,vec3(.064,.12,.25)+crest*.09,dusk*.35+night*.78+storm*.43);
        col+=vec3(.16,.76,.8)*smoothstep(.67,.85,crest)*(.5+night-.7*show);
        float shine = abs(normalize(v-cameraPosition).x-sun.x+(a-.5)*.24+(b-.5)*.12);
        vec3 glint=mix(vec3(1.,.95,.71),vec3(1.,.53,.21),dusk);
        glint=mix(glint,vec3(.35,.91,1.),night);
        col+=glint*(1.-storm)*(.27*exp(-shine*6.)+smoothstep(.43,.59,c)*exp(-shine*18.))*(.25+.75*depth);
        // The sun's road over the water again, once for each burst in the sky and in its colour.
        for(int i=0;i<4;i++) if(ways[i].z>0.) {
          float off=abs(normalize(v-cameraPosition).x-ways[i].x+(a-.5)*.2+(b-.5)*.12);
          col+=shines[i]*ways[i].z*(.34*exp(-off*6.)+1.1*smoothstep(.4,.6,c)*exp(-off*10.))*(.4+.6*depth);
        }
        col+=vec3(.85,1.,1.)*smoothstep(.78,.89,crest)*(1.-.5*show);
        // The light falls through the top of the wave, its face is dark at the foot, and foam runs along the crest and down behind it.
        if(wave.y>0.) {
          float full=clamp(wave.y*.5,0.,1.), face=smoothstep(-.4,.5,ahead)*up*full;
          col=mix(col,col*.62,face*(1.-smoothstep(.35,.8,up)));
          col=mix(col,mix(vec3(.13,.78,.74),vec3(.1,.34,.52),night),.62*face*smoothstep(.4,.95,up));
          float foam=smoothstep(.5,.62,up*(ahead>0.?1.:.93)+.5*(b-.5)+.28*(c-.5)-.12)*smoothstep(-3.4,-.6,ahead)*smoothstep(.75,.95,up+.3*(b-.5));
          foam=max(foam,.55*smoothstep(.6,.72,c)*smoothstep(-7.,-1.,ahead)*step(ahead,0.));
          col=mix(col,mix(vec3(.93,1.,1.),vec3(.55,.72,.86),max(night,storm)*.8),foam*full);
        }
        for(int i=0;i<8;i++){
          vec3 w=wakes[i];
          if(w.z>0.) {
            vec2 d=(p-w.xy)/w.z;
            float r=length(vec2(d.x*.56,d.y-d.x*.15))+.15*(a-.5)+.1*b;
            col*=1.-.56*(1.-smoothstep(.7,1.4,r));
            col+=vec3(.59,1.,1.)*(1.-smoothstep(.01,.1,abs(r-1.-.1*sin(t*2.+r*3.))))*smoothstep(.29,.64,b);
          }
        }
        // A lamp lights the water under it, and lays a broken road of light from there towards whoever looks.
        for(int i=0;i<8;i++) if(lamps[i].w>0.) {
          vec2 d=(p-lamps[i].xy)/lamps[i].z, to=normalize(cameraPosition.xz-lamps[i].xy);
          float along=dot(d,to), off=abs(dot(d,vec2(-to.y,to.x))+(a-.5)*.9+(b-.5)*.5);
          col+=lamps[i].w*vec3(1.,.55,.17)*(.5*exp(-dot(d,d)*.3)
            +(.2+smoothstep(.4,.62,c))*1.1*exp(-off*2.3)*smoothstep(-.3,.6,along)*exp(-max(along,0.)*.3));
        }
        if(beam.z>0.) {
          float off=dot(p-vec2(-12.66,-18.64),vec2(-beam.y,beam.x));
          col+=beam.z*vec3(1.,.86,.55)*(.07+.55*smoothstep(.42,.6,c))*exp(-off*off*.22);
        }
        // Something long and dark below the surface, with a tail that sways.
        if(beast.z>0.) {
          vec2 d=p-beast.xy;
          d=vec2(cos(beast.w)*d.x+sin(beast.w)*d.y,cos(beast.w)*d.y-sin(beast.w)*d.x)/beast.z;
          float tail=1.-smoothstep(-1.5,-.2,d.x);
          d.y+=.16*sin(d.x*2.6-t*5.)*tail;
          float r=length(vec2(d.x*.5,d.y*(1.15+.9*tail)))+.1*(a-.5);
          col*=1.-.76*(1.-smoothstep(.45,1.,r));
        }
        col+=flash*vec3(.14,.19,.28)*(.5+crest);
        float band=.07*sin(p.x*1.1+t*.18)+.16*b;
        col+=vec3(.07,.38,.28)*night*depth*smoothstep(.04,.21,band);
        col+=glow*vec3(.33,.09,.63)*smoothstep(.48,.72,crest);
        col*=mix(hue,vec3(1.),night*.6);
        col=mix(col,mix(vec3(.67,.86,.92),vec3(.14,.23,.38),max(night,storm)),smoothstep(27.,93.,dist));
        if(mist>0.) col=mix(col,haze(),mist*.86*smoothstep(8.,38.,dist+9.*(noise2(p*vec2(.16,.3)+vec2(t*.09,0.))-.5)));
        gl_FragColor=vec4(col,1.);
      }`,
  }));
  sea.position.z = -42;
  scene.add(sea);

  const { ball, tube, cone, box, finish } = model();
  // Beyond the first islands, each fishing ground has its own skyline.
  const islands = new T.Group();
  scene.add(islands);
  const ranges = [0x167967, 0x85d7fc, 0x553749, 0x413889].map((base, i) => {
    const depth = i + 1;
    const ridge = model();
    for (let i = 0; i < 13; i++) {
      const x = (i - 6) * 7.5, h = (4 + Math.sin(i * 83) * 2.6) * (depth === 1 ? 0.94 : 1.52);
      const z = -38 + Math.sin(17 * i) * 4;
      if (depth === 1) {
        ridge.ball(base, x, 0, z, 7, h, 5);
        ridge.ball(0x71a846, x, h * 0.45, z, 4.1, h * 0.76, 4);
      } else if (depth === 2) {
        ridge.cone(base, x, h / 2, z, 7, h, 6);
        ridge.cone(0xedffff, x, h * 0.83, z, 2.9, h * 0.4, 2.6);
      } else if (depth === 3) {
        ridge.cone(base, x, 0, z, 11, 2 * h, 8);
        ridge.cone(0xff6720, x, h * 0.85, z, 2.08, h * 0.37, 1.55);
        for (let j = 0; j < 4; j++) ridge.ball(0x7d5465, x + j * 0.76, h + 1 + j, z, 0.61 + j * 0.3, 0.91, 1);
      } else if (depth === 4) {
        ridge.box(base, x, 0, z, 3, 2 * h, 3, Math.sin(i) * 0.22);
        ridge.ball(0x43f5ee, x, h * 0.73, z + 1.5, 0.46, 0.49, 0.35);
      }
    }
    const land = ridge.finish();
    scene.add(land);
    return land;
  });
  for (const [cx, z, size] of [[-13, -19, 1], [20, -32, 1.36], [-34, -35, 1.54], [7, -46, 0.82]] as const) {
    ball(0x576a75, cx, -0.5, z, 7 * size, size * 2.4, 3 * size);
    ball(0xbacd66, cx, size, z, size * 5.3, size * 1.04, size * 2.63);
    for (let i = 0; i < 17; i++) {
      const x = Math.sin(i * 42.64) * 4.7, h = 1.1 + (i % 5) * 0.41;
      if (cx === -13 && Math.abs(x) < 1.24) continue;
      for (let j = 0; j < 2; j++) cone(j ? 0x339276 : 0x155a55, cx + x * size, (2.24 + j * 0.43 - Math.abs(x) * 0.11) * size,
        z + Math.sin(i) * size, (0.83 - j * 0.21) * size, h * size, size * 0.73);
    }
    for (let i = 0; i < 10; i++) ball(0x849399, cx + Math.cos(i * 2.3) * size * 6.4, 0, z + 2.2 * size, 1.16, 0.27 + i % 3 * 0.39, 1);
  }
  for (let i = 0; i < 5; i++) tube(i % 2 ? 0xe5472c : 0xfff1de, -13, 2.26 + i * 0.79, -19, 0.91 - i * 0.08, 0.82, 0.91 - i * 0.08);
  tube(0x233349, -13, 5.94, -19, 0.93, 0.16, 0.93);
  tube(0xffc355, -13, 6.41, -19, 0.56, 0.83, 0.56);
  cone(0xd93831, -13, 7.07, -19, 0.87, 0.67, 0.87);
  box(0x243749, -13, 7.51, -19, 0.09, 0.68, 0.09);
  const island = finish();
  scene.add(island);
  const lamp = new T.Mesh(new T.SphereGeometry(0.48), new T.MeshBasicMaterial({ color: 0xfffabc }));
  lamp.position.set(-12.66, 6.42, -18.64);
  scene.add(lamp);
  // The lighthouse shines two ways at once, and a beam of it comes by every seven seconds.
  const beams = new T.Mesh(new T.CylinderGeometry(2.1, .34, 27, 22, 1, true).rotateZ(-Math.PI / 2).translate(13.6, 0, 0), new T.ShaderMaterial({
    transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide, uniforms: { light: { value: 0 } },
    vertexShader: `varying float far, rim;
      void main(){
        far=uv.y;
        vec4 at=modelViewMatrix*vec4(position,1.);
        rim=dot(normalize(normalMatrix*normal),normalize(at.xyz));
        gl_Position=projectionMatrix*at;
      }`,
    fragmentShader: `varying float far, rim; uniform float light;
      void main(){ gl_FragColor=vec4(1.,.9,.62,light*.34*pow(max(0.,1.-far),1.5)*rim*rim); }`,
  }));
  const back = beams.clone(), flare = glowing(7, 1);
  back.rotation.y = Math.PI;
  const lighthouse = new T.Group().add(beams, back, flare);
  lighthouse.position.copy(lamp.position);
  scene.add(lighthouse);
  const hemi = new T.HemisphereLight(0xfff8ef, 0x86bfd6, 1.9);
  const key = new T.DirectionalLight(0xffe6bc, 2);
  key.position.set(6, 10, 4);
  scene.add(hemi, key);
  scene.fog = new T.FogExp2(0xa6e1f4, 0.017);
  const fog = scene.fog;
  const rain = new T.BufferGeometry();
  const drops: number[] = [];
  for (let i = 0; i < 480; i++) {
    const x = Math.random() * 32 - 16, z = 9 - Math.random() * 24, y = Math.random() * 19;
    drops.push(x, y, z, x - 0.07, y + 0.42, z);
  }
  rain.setAttribute('position', new T.Float32BufferAttribute(drops, 3));
  const shower = new T.LineSegments(rain, new T.LineBasicMaterial({ color: 0xb9edff, transparent: true, opacity: 0.48 }));
  scene.add(shower);
  const colors = [0x0cafbc, 0x09958c, 0x559ecc, 0x625692, 0x14408c, ...SEAS.map(s => s[1])];
  const whale = skywhale();
  const foam = model();
  for (let i = 0; i < 87; i++) {
    const a = i * 2.4, r = 1.7 + 1.02 * Math.sin(i * 35);
    const h = Math.sin(i * 46) * 1.84;
    foam.ball(i % 3 ? 0xd7fffc : 0x63ecef, Math.cos(a) * r, h, Math.sin(a) * r, .074, .2, .084, -.44 * Math.cos(a));
  }
  const splash = foam.finish();
  scene.add(whale.mesh, splash);
  const blue = new T.Color(0x22355a), haze = new T.Color(), murk = new T.Color().setRGB(.31, .36, .62, T.SRGBColorSpace);
  return {
    wakes: u.wakes.value,
    // Where the boss circles: x, z, its size and its heading. No size, no shadow.
    beast: u.beast.value,
    lights: { way: u.ways.value, colour: u.shines.value },
    lamps: u.lamps.value,
    wave: u.wave.value,
    draw(t: number, storm: boolean, depth: number, aspect: number, starfall: number | null, lights: number | null, hue: readonly [number, number, number], flash = 0, show = 0, shine = 0, indoors = false) {
      const glow = u.glow.value = procession(lights, aspect);
      streaks(starfall, aspect);
      const leap = t % 48;
      const f = T.MathUtils.clamp((leap - 1.2) / 8.6, 0, 1);
      const x = (f - .5) * 27;
      whale.mesh.visible = leap < 10;
      if (whale.mesh.visible) {
        whale.swim(t);
        whale.mesh.position.set(x, -6.8 + 11.6 * 4 * f * (1 - f), -16 - Math.sin(Math.PI * f) * 3);
        whale.mesh.rotation.set(.24 * Math.sin(t), -.22, Math.atan(1.72 * (1 - 2 * f)));
        whale.mesh.scale.setScalar(Math.min(1.31, .75 + aspect * .39));
      }
      const pulse = (leap - (f < .5 ? 2 : 7.3)) / 2.5;
      splash.visible = pulse > 0 && pulse < 1;
      splash.position.set(f < .5 ? -9 : 9, Math.sin(pulse * Math.PI) * 2 - .82, -17);
      splash.scale.setScalar(.54 + pulse * 1.4);
      island.visible = lamp.visible = depth <= 1;
      ranges.forEach((range, i) => { range.visible = i + 1 === depth; });
      islands.visible = depth > 4;
      if (islands.visible && islands.name !== String(depth)) {
        const old = islands.children[0] as ReturnType<typeof skyline> | undefined;
        if (old) { old.geometry.dispose(); old.material.dispose(); old.removeFromParent(); }
        islands.name = String(depth);
        islands.add(skyline(depth - 5));
      }
      const sun = sunAt(t);
      const eclipse = starfall === null ? 0 : T.MathUtils.smoothstep(Math.min(starfall, STARFALL - starfall), 0, 1.5);
      const night = Math.max(glow, eclipse, show, T.MathUtils.smoothstep(-sun, 0, 0.52)), dusk = 1 - T.MathUtils.smoothstep(Math.abs(sun), 0, 0.6);
      u.t.value = t; u.night.value = night; u.dusk.value = dusk; u.flash.value = flash; u.show.value = show; u.hue.value.set(...hue);
      u.storm.value += (Number(storm) - u.storm.value) * 0.075;
      if (glow || show) u.storm.value = Math.min(u.storm.value, 1 - Math.max(glow, show));
      u.sun.value.set(Math.min(0.34, aspect * 0.19), 0.045 + 0.082 * Math.abs(sun), -1).normalize();
      u.tint.value.setHex(colors[depth]!, T.LinearSRGBColorSpace);
      const dark = Math.max(night, u.storm.value * 0.83), mist = u.mist.value = mistAt(t) * (1 - show) * Number(!indoors);
      fog.color.setHex(0xb0deee).lerp(blue, dark);
      fog.density = .017;
      if (mist) {
        haze.setRGB(.87 + .13 * dusk, .93 - .16 * dusk, .93 - .31 * dusk, T.SRGBColorSpace);
        fog.color.lerp(haze.lerp(murk, night), mist);
        fog.density += .03 * mist;
      }
      // What I hold up gleams as by day (`shine`).
      hemi.intensity = 1.92 - Math.max(night * 1.12, u.storm.value * .67) * (1 - shine);
      key.intensity = 2.04 - Math.max(night * 1.1, u.storm.value * .58) * (1 - shine);
      key.color.setHex(night > 0.45 && shine < .5 ? 0xa2caff : 0xffe4bd);
      shower.visible = storm && show < .5;
      shower.position.y = -(t * 13 % 10);
      lamp.scale.setScalar(0.86 + 0.33 * Math.sin(t * 2));
      const turn = still ? -.9 : -t * Math.PI / 7, light = lamp.visible ? T.MathUtils.smoothstep(dark, .3, .75) * (1 - show) : 0;
      lighthouse.visible = light > 0;
      lighthouse.rotation.y = turn;
      beams.material.uniforms.light!.value = light;
      // It flares up as a beam comes past whoever looks.
      flare.material.uniforms.light!.value = light * (.3 + .7 * Math.abs(Math.cos(turn + Math.atan2(29.6, 12.66))) ** 24);
      u.beam.value.set(Math.cos(turn), -Math.sin(turn), light);
      return dark;
    },
  };
}
