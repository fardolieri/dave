// Small pictures of the catches for the page to use, taken of the models the scene has, by the scene's own renderer.
import * as T from 'three';
import { matte } from './haulkit';
import { specimen } from './haulmodels';

const SIZE = 96;
// The renderer leaves light as it is counted, and the page wants it as it is seen.
const seen = Uint8ClampedArray.from({ length: 256 }, (_, i) => 255 * (i / 255 <= .0031308 ? 12.92 * i / 255 : 1.055 * (i / 255) ** (1 / 2.4) - .055));

export function portraits(renderer: T.WebGLRenderer) {
  const target = new T.WebGLRenderTarget(SIZE, SIZE, { samples: 4 }), scene = new T.Scene();
  const camera = new T.OrthographicCamera(-1, 1, 1, -1, .1, 20), sun = new T.DirectionalLight(0xffe6bc, 2.1);
  camera.position.z = 10;
  sun.position.set(-3, 6, 7);
  scene.add(new T.HemisphereLight(0xfff8ef, 0x86bfd6, 1.9), sun);
  const made = new Map<string, Promise<ImageData | null>>(), before = new T.Color();
  function aim(draw: () => void) {
    const alpha = renderer.getClearAlpha();
    renderer.getClearColor(before);
    renderer.setRenderTarget(target);
    renderer.setClearColor(0, 0);
    draw();
    renderer.setRenderTarget(null);
    renderer.setClearColor(before, alpha);
  }
  // Its shader is ready before the first catch, which is no moment to wait for one.
  const first = new T.Mesh(new T.PlaneGeometry(), matte(true));
  first.geometry.setAttribute('color', first.geometry.getAttribute('normal').clone());
  scene.add(first);
  aim(() => renderer.compile(scene, camera));
  first.visible = false;
  async function take(id: number, gold: boolean) {
    const mesh = specimen(id, gold), box = new T.Box3();
    mesh.rotation.set(.12, -.42, 0);
    mesh.updateMatrixWorld();
    const size = box.setFromObject(mesh, true).getSize(new T.Vector3()), half = .54 * Math.max(size.x, size.y);
    mesh.position.copy(box.getCenter(new T.Vector3()).negate());
    camera.left = camera.bottom = -half;
    camera.right = camera.top = half;
    camera.updateProjectionMatrix();
    scene.add(mesh);
    aim(() => renderer.render(scene, camera));
    mesh.removeFromParent();
    mesh.material.dispose();
    const raw = new Uint8Array(4 * SIZE * SIZE), picture = new ImageData(SIZE, SIZE);
    await renderer.readRenderTargetPixelsAsync(target, 0, 0, SIZE, SIZE, raw);
    // Upside down, and thinned out where the edge lets the page through.
    for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
      const from = 4 * ((SIZE - 1 - y) * SIZE + x), to = 4 * (y * SIZE + x), alpha = raw[from + 3]!;
      for (let c = 0; c < 3; c++) picture.data[to + c] = alpha ? seen[Math.min(255, Math.round(255 * raw[from + c]! / alpha))]! : 0;
      picture.data[to + 3] = alpha;
    }
    return picture;
  }
  return {
    // Null: none can be had, as when the browser took the scene away.
    portrait(id: number, gold: boolean) {
      const name = `${id} ${gold}`, known = made.get(name);
      if (known) return known;
      const picture = take(id, gold).catch(() => null);
      made.set(name, picture);
      return picture;
    },
    close() { target.dispose(); first.geometry.dispose(); first.material.dispose(); },
  };
}
