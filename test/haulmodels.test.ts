import { expect, it } from 'vitest';
import * as T from 'three';
import { SPECIES } from '../src/core/haul';
import { boat, rod } from '../src/client/haulboats';
import { duckBoat, skywhale, specimen } from '../src/client/haulmodels';
import { drifter, gift } from '../src/client/hauldrift';
import { DRIFTERS } from '../src/core/hauldrift';
import { cow } from '../src/client/haulnado';
import { deckhand, penguin } from '../src/client/haulpenguin';

// A model is code, and a slip in it shows as a black face, a corner gone missing or a fish the size of the harbour. No
// picture is drawn here: this catches those, and a model too heavy for a phone.
function check(name: string, model: T.Object3D, most: number, reach: number, least = .9) {
  let count = 0, dark = 0;
  model.updateMatrixWorld(true);
  model.traverse(o => {
    if (!(o instanceof T.Mesh)) return;
    const { position, normal, color } = o.geometry.attributes as Record<string, T.BufferAttribute>;
    count += position!.count;
    expect(color!.count, name).toBe(position!.count);
    expect(position!.array.every(Number.isFinite), name).toBe(true);
    const at = (i: number) => o.geometry.index!.getX(i);
    const n = new T.Vector3(), [a, b, c] = [new T.Vector3(), new T.Vector3(), new T.Vector3()];
    for (let i = 0; i < o.geometry.index!.count; i += 3) {
      a.fromBufferAttribute(position!, at(i)); b.fromBufferAttribute(position!, at(i + 1)); c.fromBufferAttribute(position!, at(i + 2));
      // A face of no size is not seen, so its light does not matter.
      if (b.sub(a).cross(c.sub(a)).length() < 1e-7) continue;
      for (let j = i; j < i + 3; j++) if (!(Math.abs(n.fromBufferAttribute(normal!, at(j)).length() - 1) < .01)) dark++;
    }
  });
  expect(dark, `${name}: corners without light`).toBe(0);
  expect(count, `${name}: vertices`).toBeLessThanOrEqual(most);
  const size = new T.Box3().setFromObject(model).getSize(new T.Vector3());
  expect(Math.max(size.x, size.y, size.z), `${name}: size`).toBeLessThan(reach);
  expect(Math.max(size.x, size.y, size.z), `${name}: size`).toBeGreaterThan(least);
}

it('every catch in HAUL can be drawn, golden or not: lit all over, light enough for a phone and as big as the rest', () => {
  SPECIES.forEach(([name], id) => check(name, specimen(id, id % 2 > 0), 4200, 3.4));
}, 60000);

it('every boat, skipper and deckhand can be drawn, and so can the duck and the sky whale', () => {
  for (let hull = 0; hull < 5; hull++) check(`boat ${hull}`, boat(0x35b8ff, hull), 4200, 5);
  for (let look = 0; look < 7; look++) check(`outfit ${look}`, penguin(look, 0x35b8ff).group, 4500, 2);
  check('deckhand', deckhand(0xed493b), 2500, 1.4);
  check('duck', duckBoat(0x35b8ff).group, 4500, 4);
  check('sky whale', skywhale().mesh, 5000, 12);
}, 60000);

it('a rod bends down to whatever pulls on it and springs back, with the end of the line on its tip all the while', () => {
  const { mesh, tip, bend } = rod(), at = mesh.geometry.getAttribute('position');
  check('rod', mesh, 700, 2.4);
  const spots = () => Array.from({ length: at.count }, (_, i) => new T.Vector3().fromBufferAttribute(at, i));
  const straight = spots(), start = tip.clone();
  let low = Infinity;
  for (const drag of [-.4, 0, .4, .8, 1.5]) {
    bend(drag);
    const now = spots();
    expect(Math.min(...now.map(p => p.distanceTo(tip)))).toBeLessThan(.03);
    // The reel and what holds the rod stay where they are.
    now.forEach((p, i) => { if (straight[i]!.y < 1) expect(p.distanceTo(straight[i]!)).toBeLessThan(.02); });
    expect(tip.y).toBeLessThan(low);
    low = tip.y;
  }
  expect(low).toBeGreaterThan(1);
  bend(0);
  expect(tip.distanceTo(start)).toBeCloseTo(0);
  spots().forEach((p, i) => expect(p.distanceTo(straight[i]!)).toBeCloseTo(0));
});

it('everybody who drifts by can be drawn, and whatever they toss', () => {
  DRIFTERS.forEach(({ name, gift: tossed }, kind) => {
    check(name, drifter(kind), 5000, 3.4);
    check(tossed, gift(kind), 1500, .8, .3);
  });
  check('cow', cow(), 4000, 3);
}, 60000);

it('a catch that comes up again is not built again, and each has a body of its own to paint and bend', () => {
  const first = specimen(1), again = specimen(1);
  expect(again.geometry).toBe(first.geometry);
  expect(again.material).not.toBe(first.material);
  expect(specimen(1, true).geometry).not.toBe(first.geometry);
  for (let id = 10; id < 30; id++) specimen(id);
  expect(specimen(1).geometry).not.toBe(first.geometry);
}, 60000);
