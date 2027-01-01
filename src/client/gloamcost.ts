// What each part of GLOAM's picture costs the card that draws it. Nobody here has a friend's phone, and how long a whole
// picture takes does not say why. So a part is drawn once more where nobody sees it, and waited for.
import * as THREE from 'three';

/** One part of the picture, drawn again into what the next picture draws over anyway. */
export type Part = readonly [name: string, go: () => void];
const ROUNDS = 5;

export function createGauge(renderer: THREE.WebGLRenderer, parts: readonly Part[]) {
  const gl = renderer.getContext(), dot = new THREE.WebGLRenderTarget(1, 1), told = new Uint8Array(4), took = parts.map(() => [] as number[]);
  // A card draws in the order it is asked: once it has told the colour of this dot, all before it is done.
  const done = () => {
    gl.flush();
    renderer.setRenderTarget(dot);
    renderer.clear();
    renderer.readRenderTargetPixels(dot, 0, 0, 1, 1, told);
  };
  let turn = 0;
  return {
    /** Times the next part, right after a picture. With the last of them: the milliseconds of each, and of nothing at all. */
    next(): Record<string, number> | null {
      const at = turn % parts.length;
      done();
      const began = performance.now();
      parts[at]![1]();
      done();
      took[at]!.push(performance.now() - began);
      if (++turn < parts.length * ROUNDS) return null;
      dot.dispose();
      return Object.fromEntries(parts.map(([name], i) => [name, Math.round(took[i]!.sort((a, b) => a - b)[ROUNDS >> 1]! * 100) / 100]));
    },
  };
}
export type Gauge = ReturnType<typeof createGauge>;
