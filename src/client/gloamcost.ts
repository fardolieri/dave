// What each part of GLOAM's picture costs the card that draws it, and each of its settings. Nobody here has a friend's
// phone, and how long a whole picture takes does not say why. So it is drawn once more where nobody sees it, and waited for.
import * as THREE from 'three';
import { LEAST, costsOf, type Costs, type Pair, type Setting, type Timed } from '../core/gloamcosts';

/** One part of the picture, drawn again into what the next picture draws over anyway. */
export type Part = readonly [name: string, go: () => void];
const ROUNDS = 5;

/** Waits until all is drawn that was asked for. */
function createWait(renderer: THREE.WebGLRenderer) {
  const gl = renderer.getContext(), dot = new THREE.WebGLRenderTarget(1, 1), told = new Uint8Array(4);
  return {
    // A card draws in the order it is asked: once it has told the colour of this dot, all before it is done.
    done(): void {
      gl.flush();
      renderer.setRenderTarget(dot);
      renderer.clear();
      renderer.readRenderTargetPixels(dot, 0, 0, 1, 1, told);
    },
    dispose(): void { dot.dispose(); },
  };
}

export function createGauge(renderer: THREE.WebGLRenderer, parts: readonly Part[]) {
  const wait = createWait(renderer), took = parts.map(() => [] as number[]);
  let turn = 0;
  return {
    /** Times the next part, right after a picture. With the last of them: the milliseconds of each, and of nothing at all. */
    next(): Record<string, number> | null {
      const at = turn % parts.length;
      wait.done();
      const began = performance.now();
      parts[at]![1]();
      wait.done();
      took[at]!.push(performance.now() - began);
      if (++turn < parts.length * ROUNDS) return null;
      wait.dispose();
      return Object.fromEntries(parts.map(([name], i) => [name, Math.round(took[i]!.sort((a, b) => a - b)[ROUNDS >> 1]! * 100) / 100]));
    },
  };
}
export type Gauge = ReturnType<typeof createGauge>;

/** So long the settings are measured, in milliseconds, and so long at most where that is too short for a few readings of each. */
const LASTS = 20_000, MOST = 60_000;
/** These have the card make room anew: done for several pictures at a time, and not in every round, but on a slow machine. */
const ROOMY: ReadonlySet<Timed> = new Set(['pixels', 'smooth']), AT_A_TIME = 3;

/** `again` draws the picture once more, without a setting or with all, and `far` with the shadows far off thrown anew, as they are once in `every` pictures. */
export function createMeasure(renderer: THREE.WebGLRenderer, settings: readonly Setting[], again: (without: Setting | null, far?: boolean) => void, every: number) {
  const wait = createWait(renderer), pairs = new Map<Timed, Pair[]>((['nothing', ...(settings.includes('sun') ? ['far'] as const : []), ...settings] as const).map((what) => [what, []])), all = [...pairs.keys()];
  let turn = 0, lasted = 0, last = performance.now();
  const timed = (go: () => void) => { const began = performance.now(); go(); wait.done(); return performance.now() - began; };
  return {
    /** How far it is, 0 to 1. */
    get share() { return Math.min(1, Math.max(lasted / MOST, Math.min(lasted / LASTS, turn / (LEAST * all.length)))); },
    /** Times the next setting, right after a picture, and leaves the picture as it was. With the last of them: what came out. */
    next(): Costs | null {
      const what = all[turn % all.length]!, round = Math.floor(turn / all.length), took = pairs.get(what)!, many = (pairs.get('nothing')!.at(-1)?.[1] ?? 0) > 100 ? 1 : AT_A_TIME, without = what === 'nothing' || what === 'far' ? null : what;
      turn++;
      // (A page nobody looks at draws nothing meanwhile: that is no time spent on it.)
      const began = performance.now();
      lasted += Math.min(1000, began - last);
      wait.done();
      if (!ROOMY.has(what)) {
        const other = timed(() => again(without, what === 'far'));
        took.push([other, timed(() => again(null))]);
      } else if (round % many === 0) {
        // The first picture each way makes the room, and does not count. (A slow machine makes one at a time, or its page would stand still for too long.)
        const some = (way: Setting | null) => { again(way); wait.done(); return Array.from({ length: many }, () => timed(() => again(way))); };
        const others = some(without), wholes = some(null);
        others.forEach((other, i) => took.push([other, wholes[i]!]));
      }
      last = performance.now();
      lasted += last - began;
      if (turn % all.length || lasted < LASTS || (turn < LEAST * all.length && lasted < MOST)) return null;
      wait.dispose();
      return costsOf(pairs, every);
    },
    dispose(): void { wait.dispose(); },
  };
}
export type Measure = ReturnType<typeof createMeasure>;
