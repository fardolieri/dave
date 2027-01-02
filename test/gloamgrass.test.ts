import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { grassMesh } from '../src/client/gloamland';
import { litUniforms } from '../src/client/gloamlight';
import { PALETTE } from '../src/client/gloamskins';
import type { Model } from '../src/client/gloamtypes';

describe('GLOAM\'s grass', () => {
  it('that the eye may see is all there, also while the same tufts are kept for a few more pictures', () => {
    const tuft = new THREE.BufferGeometry(), none = new THREE.Texture(), count = 4000;
    for (const k of ['position', 'normal', 'color', 'trait', 'tile']) tuft.setAttribute(k, new THREE.BufferAttribute(new Float32Array(9), 3));
    tuft.setIndex([0, 1, 2]);
    const grass = grassMesh(tuft as unknown as Model, count, 19.5, 76, 60, false, { skin: 0, whole: false, wide: 1, high: 1, patch: 0.5 }, [1, 1, 1], true, litUniforms(none, none, none, none as never, none), PALETTE);
    const g = grass.geometry as THREE.InstancedBufferGeometry, seat = g.getAttribute('seat') as THREE.BufferAttribute, seats = seat.array.slice(), goes = g.getAttribute('goes').array.slice();
    const eye = new THREE.PerspectiveCamera(58, 16 / 9, 0.12, 2400), seen = new THREE.Matrix4(), v = new THREE.Vector4(), mod = (a: number, b: number) => a - Math.floor(a / b) * b;
    eye.rotation.order = 'YXZ';
    const laid = [[0, 0], ...Array.from({ length: 24 }, (_, i) => [4.95 * Math.cos(i * Math.PI / 12), 4.95 * Math.sin(i * Math.PI / 12)])] as [number, number][];
    let x = 40, z = -25, yaw = 0, missed = 0, sent = 0, picked = 0;
    for (let step = 0; step < 300; step++) {
      // Runs on, turns slowly, turns with a jerk, looks from the ground to the sky, goes aside and back.
      const does = Math.floor(step / 60), way = does === 4 ? (step % 60 < 30 ? 1.57 : 3.14) : 0;
      yaw += does === 1 ? 0.03 : does === 2 ? 0.4 * Math.sin(step * 2.4) : 0; x -= Math.sin(yaw + way) * 0.12; z -= Math.cos(yaw + way) * 0.12;
      eye.position.set(x, 8, z); eye.rotation.set(does === 3 ? -1.4 + step % 60 / 25 : -0.1, yaw, 0); eye.updateMatrixWorld();
      seen.multiplyMatrices(eye.projectionMatrix, eye.matrixWorldInverse.copy(eye.matrixWorld).invert());
      const before = seat.version;
      grass.picks(eye, 1);
      if (seat.version !== before) picked++;
      sent += g.instanceCount;
      const there = new Set<number>();
      for (let i = 0; i < g.instanceCount; i++) there.add(seat.array[i * 4]! + 7 * seat.array[i * 4 + 1]!);
      for (let i = 0; i < count; i++) {
        // Where the shader puts it (client/gloamland.ts).
        const far = goes[i]!, dx = mod(seats[i * 4]! * 2 * far - x + far, 2 * far) - far, dz = mod(seats[i * 4 + 1]! * 2 * far - z + far, 2 * far) - far;
        if (Math.sqrt(Math.hypot(dx * dx, dz * dz)) >= far) continue;
        // And it may be laid over by as much as 5 m, any way.
        const sees = laid.some(([ox, oz]) => { v.set(x + dx + ox, 6, z + dz + oz, 1).applyMatrix4(seen); return v.w > 0 && Math.abs(v.x) <= v.w && Math.abs(v.y) <= v.w; });
        if (sees && !there.has(seats[i * 4]! + 7 * seats[i * 4 + 1]!)) missed++;
      }
    }
    expect(missed).toBe(0);
    expect(sent / 300).toBeLessThan(0.55 * count);
    expect(picked).toBeLessThan(150);
  });
});
