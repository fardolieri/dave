// Felling in GLOAM: which trees an axe can take, how many blows each needs, and how one goes down. Nobody keeps the trees:
// whoever strikes tells the others how often that tree was struck, when last and which way, and from that each app knows by
// the Room's clock how far it has tipped, whether it lies, and when it has grown again.
import { smooth, type Thing, type Wood } from './gloam';

const { PI, abs, acosh, atan2, cos, cosh, exp, hypot, max, min, sin, sinh } = Math;
/** A tree somebody took an axe to. `hits`: the blows so far; `at`: the last one, by the Room's clock; `way`: where it drove the tree, as a body's `yaw`. */
export type Fell = { /** Heard locally from the swing, never sent with the tree. */ kind?: number; tree: number; hits: number; at: number; way: number };
/** A tree as an axe meets it: how thick at the cut, how tall, and how many blows it takes. */
export type Trunk = { at: Thing; r: number; tall: number; takes: number };

/** Metres over the ground at size 1 where a tree is cut through. */
export const CUT = 0.72;
/** How long a tree that was struck but not felled remembers it, how long a felled one lies, and when its stump has grown to a tree again: seconds. */
export const FORGETS = 120, LIES = 50, SINKS = 4, REGROWS = 420, GROWS = 50;
/** One blow of the axe: when it has been drawn back, when it strikes, how long it sticks in the wood, and when the next may begin. */
type Beat = { back: number; hits: number; sticks: number; over: number };
/** Each of a row has its own: the one back from the left comes soon, and for the heavy one from above they take their time. */
const BEATS: readonly Beat[] = [{ back: 0.32, hits: 0.47, sticks: 0.1, over: 0.98 }, { back: 0.235, hits: 0.38, sticks: 0.1, over: 0.88 }, { back: 0.435, hits: 0.59, sticks: 0.18, over: 1.22 }];
export const beatOf = (kind: number): Beat => BEATS[kind % 3]!;
/** How far they turn aside from a trunk they strike, in radians: it stands off their right shoulder. */
export const ASIDE = 0.36;
/** Which blow of a row this one is: from the right, back from the left, down from above, and again. It is one that begins soon after the last, both in ms. */
export const inRow = (last: { at: number; kind: number } | undefined, at: number): number => (last && at - last.at < 1000 * beatOf(last.kind).over + 450 ? (last.kind + 1) % 3 : 0);

/** All that can be felled, in an order every app has alike. */
export function trunksOf(wood: Wood): Trunk[] {
  const of = (all: readonly Thing[], r: readonly number[], tall: readonly number[], takes: number) => all.map((at): Trunk => { const k = at.kind % 3; return { at, r: r[k]! * at.size, tall: tall[k]! * at.size, takes: takes + (r[k]! * at.size > 0.55 ? 2 : 0) }; });
  // As client/gloamflora.ts has them.
  return [...of(wood.spires, [0.3, 0.27, 0.16], [13.8, 12.5, 9.9], 4), ...of(wood.pines, [0.43, 0.37, 0.51], [21.9, 18.5, 19.5], 6), ...of(wood.broads, [0.27, 0.55, 0.46], [16.6, 16.7, 11], 4), ...of(wood.lanterns, [0.38, 0.4, 0.4], [7.5, 6.4, 8.1], 5)];
}

/** What two apps know of one tree, made one, whoever tells whom: the one that fell first lies as it fell, until it has grown again; else the one struck more often, or later. */
export function newer(a: Fell | undefined, b: Fell, takes: number): Fell {
  if (!a) return b;
  const [old, young] = a.at < b.at || (a.at === b.at && a.way <= b.way) ? [a, b] : [b, a], after = (young.at - old.at) / 1000;
  if (old.hits >= takes) return after >= REGROWS + GROWS ? young : old;
  return after >= FORGETS || young.hits >= old.hits ? young : old;
}
/** Whether there is nothing left of it to know: it stands as it did, and an axe may take it again. */
export const gone = (f: Fell, takes: number, now: number): boolean => now - f.at >= (f.hits >= takes ? REGROWS + GROWS : FORGETS) * 1000;

/** Where it starts from, how fast it tips at first, and how long it takes until it lies `to` rad over. */
const LEANS = 0.04;
const quick = (tall: number) => 1.45 * Math.sqrt(14.7 / tall);
export const fallsFor = (tall: number, to: number): number => acosh(max(1, to / LEANS)) / quick(tall);
/** What holds it breaks: it lurches, springs back a little, and hangs there before it goes. */
const cracks = (since: number): number => 0.05 * (1 - exp(-5.5 * since) * cos(10 * since));
/** How far over it is so many seconds after the last blow: a lurch, slowly then, then ever faster, and a bounce or two where it comes down. */
export function tips(since: number, tall: number, to: number): number {
  if (since <= 0) return 0;
  const lands = fallsFor(tall, to), after = since - lands;
  if (after < 0) return cracks(since) + LEANS * (cosh(quick(tall) * since) - 1) * max(0, (to - cracks(lands)) / (to - LEANS));
  return to - 0.075 * abs(sin((PI * after) / 0.46)) * exp(-3.4 * after);
}
/** How far its branches stay behind on the way down, in rad: the faster it goes the more, and when it lands they go on without it and whip back. */
export function trails(since: number, tall: number, to: number): number {
  if (since <= 0) return 0;
  const lands = fallsFor(tall, to), after = since - lands;
  return after < 0 ? 0.085 * (sinh(quick(tall) * since) / sinh(quick(tall) * lands)) : 0.085 * cos(after * 19) * exp(-2.9 * after);
}
/** How a tree that was struck shakes, along the blow, in rad. */
export const shudders = (since: number, tall: number): number => (since < 0 || since > 1.6 ? 0 : 0.011 * sin(since * 26) * exp(-4.2 * since) * min(1, 12 / tall));
/** How much of it there is: 1 as it stood or lies, less while it sinks into the ground or its stump grows up again. */
export const lasts = (since: number, lands: number): number => 1 - smooth(lands + LIES, lands + LIES + SINKS, since);
export const grown = (since: number): number => (since < REGROWS ? 0 : 0.08 + 0.92 * smooth(REGROWS, REGROWS + GROWS, since));

/** How a trunk lies once it is down: how far over, and where the middle of its foot is, off its stump on the way `way`. */
export function lying(t: Trunk, way: number, ground: (x: number, z: number) => number): { to: number; x: number; y: number; z: number } {
  const dx = -sin(way), dz = -cos(way), off = t.r + 0.35, x = t.at.x + dx * off, z = t.at.z + dz * off, foot = ground(x, z) + 0.9 * t.r;
  // It rests on its foot and its crown, or on whatever rises highest between them.
  let up = -PI / 2;
  for (let k = 3; k <= 8; k++) { const far = (k / 10) * t.tall; up = max(up, atan2(ground(t.at.x + dx * (off + far), t.at.z + dz * (off + far)) + t.r * (1 - 0.06 * k) + (k > 5 ? 0.035 * t.tall : 0) - foot, far)); }
  return { to: min(2.5, max(0.5, PI / 2 - up)), x, y: foot, z };
}
/** The way, near the one the blow drives it, where the fewest others stand between it and the ground. */
export function freest(t: Trunk, way: number, stands: (x: number, z: number, r: number) => number): number {
  let best = way, least = Infinity;
  for (const by of [0, 0.22, -0.22, 0.44, -0.44, 0.7, -0.7, 1, -1]) {
    let cost = abs(by) * 1.1;
    for (let far = 1.6; far < 0.85 * t.tall; far += 1.2) cost += stands(t.at.x - sin(way + by) * far, t.at.z - cos(way + by) * far, 0.35 + 0.05 * far);
    if (cost < least - 1e-9) { least = cost; best = way + by; }
  }
  return best;
}

/** The trunk in front of an axe, and how far its bark is off: within reach of `yaw`, or null. */
export function before(trunks: readonly Trunk[], near: Iterable<number>, b: { x: number; z: number; yaw: number }, reach = 2): { tree: number; off: number } | null {
  let best: { tree: number; off: number } | null = null, least = Infinity;
  for (const tree of near) {
    const t = trunks[tree]!, dx = t.at.x - b.x, dz = t.at.z - b.z, far = hypot(dx, dz), off = far - t.r, to = atan2(-dx, -dz) - b.yaw, aside = abs(to - Math.round(to / (2 * PI)) * 2 * PI);
    if (off > reach || aside > 1.15) continue;
    if (off + aside < least) { least = off + aside; best = { tree, off }; }
  }
  return best;
}

/** What goes from app to app: a swing that began (my own clock, as in a frame) and which of a row it is, and trees with their blows. */
export type Blow = { swing: number; kind: number } | { fells: Fell[] };
export const blowText = (b: Blow): string => JSON.stringify('swing' in b ? ['x', Math.round(b.swing), b.kind] : ['x', 0, ...b.fells.map((f) => [f.tree, f.hits, Math.round(f.at), Math.round(f.way * 100) / 100])]);
export function parseBlow(text: unknown, trees: number): Blow | null {
  if (typeof text !== 'string' || text.length > 4000 || !text.startsWith('["x"')) return null;
  let v: unknown;
  try { v = JSON.parse(text); } catch { return null; }
  if (!Array.isArray(v) || typeof v[1] !== 'number' || !Number.isFinite(v[1])) return null;
  if (v[1] !== 0) return v[1] > 0 && v.length < 4 && [undefined, 0, 1, 2].includes(v[2]) ? { swing: v[1], kind: v[2] ?? 0 } : null;
  const fells: Fell[] = [];
  for (const f of v.slice(2) as unknown[]) {
    if (!Array.isArray(f) || f.length !== 4 || !f.every((n) => typeof n === 'number' && Number.isFinite(n))) return null;
    const [tree, hits, at, way] = f as [number, number, number, number];
    if (!Number.isInteger(tree) || tree < 0 || tree >= trees || !Number.isInteger(hits) || hits < 1 || hits > 20 || at < 0 || abs(way) > 100) return null;
    fells.push({ tree, hits, at, way });
  }
  return fells.length ? { fells } : null;
}
