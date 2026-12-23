// What a pull on the line throws up around the float: a ring on the water, and drops that fly off it.
import * as T from 'three';

const DROPS = 14, LASTS = .75;
export function splash() {
  const group = new T.Group();
  const ring = new T.Mesh(new T.RingGeometry(.82, 1, 36).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ transparent: true, depthWrite: false }));
  const drops = new T.InstancedMesh(new T.IcosahedronGeometry(.062, 1), new T.MeshBasicMaterial(), DROPS), drop = new T.Object3D();
  drops.frustumCulled = false;
  group.add(ring, drops);
  // `since`: seconds after a pull worth `power`. The better it was the more there is, and gold from a perfect one on.
  function show(since: number, power: number) {
    const f = since / LASTS;
    group.visible = power > 0 && f >= 0 && f < 1;
    if (!group.visible) return;
    ring.scale.setScalar(.2 + (.45 + .3 * power) * Math.sqrt(f));
    ring.material.opacity = .9 * (1 - f);
    ring.material.color.setHex(power > 1 ? 0xffe27a : 0xd8ffff);
    drops.material.color.setHex(power > 1 ? 0xffd23f : 0xe9ffff);
    drops.count = Math.min(DROPS, 5 + 3 * power);
    for (let j = 0; j < drops.count; j++) {
      const a = j * 2.4, far = (.35 + .22 * power) * (.75 + .25 * Math.sin(j * 17)) * f;
      drop.position.set(Math.cos(a) * far, (1 + .7 * power) * (.75 + .25 * Math.cos(j * 5)) * f * (1 - f) * 1.6, Math.sin(a) * far);
      drop.scale.set(1, 1.5 - f, 1).multiplyScalar((.8 + .25 * power) * (1 - .7 * f));
      drop.updateMatrix();
      drops.setMatrixAt(j, drop.matrix);
    }
    drops.instanceMatrix.needsUpdate = true;
  }
  return { group, show, close: () => { drops.dispose(); } };
}
