// The choir (core/haultune.ts): fish that put their heads out of the water to listen, one more for every few notes, and
// stand up in it to sing. And the notes in the air, theirs and those of my pulls.
import * as T from 'three';
import { model } from './haulkit';
import { specimen } from './haulmodels';
import { HUES } from '../core/haulpaint';
import { TAIL, type Tune, voices } from '../core/haultune';

// Who sings, from the deepest voice to the highest, and how tall they stand.
const SINGERS = [[13, 2.5], [9, 2.4], [16, 1.9], [10, 2], [1, 1.9], [2, 1.7], [0, 1.65], [11, 1.45], [6, 1.5]] as const;
// How many seconds a note is in the air, and how many there can be.
const FLOATS = 1.5, NOTES = 40;

function quaver() {
  const m = model(1, true);
  m.ball(0xffffff, 0, 0, 0, .17, .125, .1, .35);
  m.tube(0xffffff, .14, .3, 0, .034, .58, .034);
  m.limb(0xffffff, [[.14, .57, 0], [.22, .46, 0], [.34, .37, 0], [.34, .2, 0]], [.05, .055, .04, .015]);
  const { geometry, material } = m.finish();
  material.dispose();
  geometry.deleteAttribute('color');
  return geometry;
}

// `heads`: how many of the choir are there. `second`: how far into the tune it is, null while it only listens.
export type Choir = { tune: Tune; heads: number; second: number | null };
export function band(scene: T.Scene) {
  const group = new T.Group(), it = new T.Object3D(), color = new T.Color();
  const notes = new T.InstancedMesh(quaver(), new T.MeshBasicMaterial(), NOTES);
  const foam = new T.InstancedMesh(new T.CircleGeometry(1, 24).rotateX(-Math.PI / 2),
    new T.MeshBasicMaterial({ color: 0xd8ffff, transparent: true, opacity: .55, depthWrite: false }), SINGERS.length);
  notes.frustumCulled = foam.frustumCulled = false;
  notes.setColorAt(0, color);
  group.add(notes, foam);
  scene.add(group);
  // `unit`: the scale that makes it as tall as it should be. `nose`: from its middle to the tip then. `up`: how far out
  // of the water it is.
  const choir: { fish: ReturnType<typeof specimen>; tall: number; unit: number; nose: number; up: number }[] = [];
  // The notes of my pulls: where and when they came up.
  let mine: { from: T.Vector3; tone: number; at: number; size: number }[] = [];
  // How many they make room for, and when the last of them was built.
  let places = 0, built = 0;

  // `age`: how many seconds it has been in the air.
  function float(tone: number, age: number, from: T.Vector3, size: number, still: boolean) {
    if (age < 0 || age >= FLOATS || notes.count >= NOTES) return;
    const f = age / FLOATS, sway = still ? 0 : Math.sin(age * 5 + tone);
    it.position.set(from.x + .24 * sway * size, from.y + (still ? .5 : 2.2 * f) * size, from.z);
    it.rotation.set(0, 0, .26 * sway);
    it.scale.setScalar(size * Math.min(1, age * 9 + .1, (FLOATS - age) * 3));
    it.updateMatrix();
    notes.setMatrixAt(notes.count, it.matrix);
    // The same tone always has the same colour.
    notes.setColorAt(notes.count++, color.setHex(HUES[Math.floor((tone + 12) % 12 / 2)]![1]));
  }
  // Answers whether it has just built one of them. `z`: how far back it stands. `wide`: from the middle to the edge of the picture there. `now` and `dt` in ms.
  function draw({ tune, heads, second }: Choir, { now, dt, z, wide, idle, still }: { now: number; dt: number; z: number; wide: number; idle: boolean; still: boolean }) {
    const tones = voices(tune), on = second !== null && second >= 0 && second < tune.lasts;
    // They are built ahead, one at a time and never with a fish on the line. Whoever is not ready yet is missing until then.
    const builds = idle && choir.length < SINGERS.length && now - built > 400;
    if (builds) {
      built = now;
      const [id, tall] = SINGERS[choir.length]!, fish = specimen(id);
      fish.geometry.computeBoundingBox();
      const { min, max } = fish.geometry.boundingBox!, unit = tall / (max.x - min.x);
      choir.push({ fish, tall, unit, nose: max.x * unit, up: 0 });
      fish.visible = false;
      group.add(fish);
    }
    notes.count = foam.count = 0;
    // Another tune has more voices, or fewer: they move over.
    const moves = still || !choir.some(({ fish }) => fish.visible) ? 1 : Math.min(1, dt / 400);
    places += (tones.length - places) * moves;
    const gap = Math.min(2.5, 1.86 * wide / places), full = Math.min(1.6, gap / .92);
    choir.forEach((singer, i) => {
      const { fish, tall, unit, nose } = singer, goal = i >= heads ? 0 : second === null ? .32 : 1;
      singer.up = still ? goal : singer.up + (goal - singer.up) * Math.min(1, dt / 260);
      fish.visible = singer.up > .02;
      if (!fish.visible) return;
      const place = i - (places - 1) / 2, side = T.MathUtils.clamp(1 - 4 * place, -1, 1);
      const last = on ? tune.notes.findLast(note => note.at <= second && note.tone === tones[i]) : undefined;
      const since = last ? second! - last.at : Infinity, hop = still || since > .36 ? 0 : Math.sin(Math.PI * since / .36);
      // They bow to the applause.
      const bow = still || second === null || second < tune.lasts ? 0 : Math.sin(Math.PI * Math.min(1, (second - tune.lasts) / (TAIL - .3)));
      const beat = still ? 0 : Math.sin(on ? Math.PI * second / tune.beat : now / 900 + i);
      const size = full * (.7 + .3 * singer.up), x = place * gap, high = tall * size * (.9 * singer.up + .3 * hop), back = z + .09 * place * place;
      fish.position.set(x, high - nose * size, back);
      // Nose up and seen from the side, turned a little to whoever watches.
      fish.rotation.set(0, side * 1.05 - Math.PI / 2, Math.PI / 2 - .2 + (on ? .13 : .05) * beat - .7 * bow, 'YXZ');
      fish.scale.set(1 + .16 * hop, 1 - .1 * hop, 1 - .1 * hop).multiplyScalar(unit * size);
      fish.material.emissive.setHex(last && since < Math.max(.3, last.long) ? 0x33261a : 0);
      it.position.set(x, .1, back);
      it.rotation.set(0, 0, 0);
      it.scale.set(.3, 1, .2).multiplyScalar(tall * size * (1 + .5 * hop));
      it.updateMatrix();
      foam.setMatrixAt(foam.count++, it.matrix);
      if (on) for (const note of tune.notes) if (note.tone === tones[i]) float(note.tone, second - note.at, new T.Vector3(x + .3 * side * size, high + .1, back + .3), 1.25 * size, still);
    });
    mine = mine.filter(note => now - note.at < 1000 * FLOATS);
    for (const { tone, at, from, size } of mine) float(tone, (now - at) / 1000, from, size, still);
    notes.instanceMatrix.needsUpdate = foam.instanceMatrix.needsUpdate = notes.instanceColor!.needsUpdate = true;
    return builds;
  }
  return {
    group, draw,
    // What a pull played: a perfect one two of them, the second a moment later.
    pull(from: T.Vector3, tones: number[], now: number, size: number) {
      tones.forEach((tone, i) => mine.push({ from: from.clone().add(new T.Vector3(.4 * i * size, .3 * size, 0)), tone, at: now + 110 * i, size: 1.3 * size }));
    },
    // How many are out of the water, and how many notes are in the air.
    heads: () => choir.filter(({ fish }) => group.visible && fish.visible).length,
    air: () => group.visible ? notes.count : 0,
  };
}
