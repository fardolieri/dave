import * as T from 'three';
import { model } from './haulkit';
import { sip } from './haulpenguin';

// A mug of cocoa with marshmallows, the steam off it and the warm light around whoever holds it.
export function cocoa() {
  const cup = model(1, true);
  cup.tube(0xff3b4e, 0, 0, 0, .105, .2, .105);
  cup.tube(0xffffff, 0, .02, 0, .108, .05, .108);
  cup.tube(0x5a2d16, 0, .101, 0, .088, .01, .088);
  for (const [x, z] of [[.03, .035], [-.03, -.03]] as const) cup.box(0xfff1ca, x, .115, z, .055, .05, .055, 0, x * 20);
  const mug = cup.finish();
  const steam = [0, 1].map(() => {
    const puff = model(1, true);
    for (let i = 0; i < 3; i++) puff.ball(0xffffff, .035 * Math.sin(i * 2.6), .085 * i, .03 * Math.cos(i * 2.6), .05 - .008 * i, .06, .05 - .008 * i);
    const mesh = puff.finish();
    mesh.material.transparent = true;
    mesh.material.depthWrite = false;
    return mesh;
  });
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const g = canvas.getContext('2d')!, warm = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  warm.addColorStop(0, '#ffa23cff');
  warm.addColorStop(.45, '#ff7a1c78');
  warm.addColorStop(1, '#ff6a1000');
  g.fillStyle = warm;
  g.fillRect(0, 0, 64, 64);
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  const glow = new T.Sprite(new T.SpriteMaterial({ map, blending: T.AdditiveBlending, transparent: true, depthWrite: false }));
  const group = new T.Group();
  group.add(mug, ...steam, glow);
  // `night`, from 0 to 1: the light is there by day too, and carries further in the dark.
  function show(t: number, rest: number, night: number, still: boolean) {
    const up = sip(t, still);
    group.visible = rest > 0;
    mug.position.set(.46 - .03 * up, .5 + .13 * up, 0);
    mug.rotation.z = .55 * up;
    mug.scale.setScalar(rest);
    steam.forEach((puff, i) => {
      const f = still ? .35 + .3 * i : (t * .42 + i / 2) % 1;
      puff.position.set(.47 + (still ? 0 : .03 * Math.sin(t * 1.7 + i * 3) * f), .66 + .42 * f, 0);
      puff.scale.setScalar(rest * (.6 + .9 * f));
      puff.material.opacity = .55 * rest * (1 - up) * Math.sin(Math.PI * f);
    });
    glow.position.set(.2, .55, 0);
    glow.scale.setScalar(2.2 + .7 * night);
    glow.material.opacity = rest * (.45 + .4 * night) * (still ? 1 : 1 + .07 * Math.sin(t * 5.3) * Math.sin(t * 2.1));
  }
  return { group, show };
}
