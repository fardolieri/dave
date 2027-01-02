// My axe in GLOAM, and what everyone's did to the wood (core/gloamfell.ts): the swing I make, the trunk it meets, what the
// others are told of it and what they tell, and what lies about then and stops one.
import { STEEPEST, floorAt, groundAt, type Body, type Land, type Post, type Wood } from '../core/gloam';
import { CUT, LIES, SINKS, ASIDE, beatOf, inRow, before, blowText, fallsFor, freest, gone, grown, lying, newer, parseBlow, trunksOf, type Fell } from '../core/gloamfell';

const { PI, atan2, cos, exp, floor, hypot, max, min, sin } = Math;
const spin = (a: number) => a - Math.round(a / (2 * PI)) * 2 * PI;
/** How far from the bark one stands to strike it. */
const STANDS = 0.95;
/** A swing as it is drawn: how long ago it began, which of a row it is, and where it meets a trunk, if it does. */
export type Swing = { since: number; kind: number; off: { far: number; high: number } | null };

/** `stems`: what stops one at each trunk, in `trunksOf`'s order. `others`: what else stands near a spot. `behind`: how many ms after I hear of it a friend is drawn doing something. */
export function createAxe({ land, wood, stems, roomNow, say, others, behind, felled }: { land: Land; wood: Wood; stems: readonly Post[]; roomNow: () => number; say: (text: string) => void; others: (x: number, z: number) => readonly Post[]; behind: number; /** I have just felled one. */ felled: () => void }) {
  const trunks = trunksOf(wood), fells = new Map<number, Fell>(), logs = new Map<number, Post[]>(), grove = new Map<string, number[]>();
  const cell = (x: number, z: number) => `${floor(x / 8)}:${floor(z / 8)}`;
  trunks.forEach((t, i) => { const k = cell(t.at.x, t.at.z), l = grove.get(k); if (l) l.push(i); else grove.set(k, [i]); });
  const near = function* (x: number, z: number) { for (const a of [-8, 0, 8]) for (const b of [-8, 0, 8]) for (const i of grove.get(cell(x + a, z + b)) ?? []) if (upright(i)) yield i; };
  const ages = (f: Fell) => (roomNow() - f.at) / 1000, falls = (f: Fell) => f.hits >= trunks[f.tree]!.takes;
  const upright = (tree: number) => { const f = fells.get(tree); return !f || !falls(f) || gone(f, trunks[tree]!.takes, roomNow()); };
  const learn = (f: Fell) => { const was = fells.get(f.tree), now = newer(was, f, trunks[f.tree]!.takes); if (now !== was) { fells.set(f.tree, now); logs.delete(f.tree); } };
  const meets = (b: { x: number; z: number; yaw: number }) => before(trunks, near(b.x, b.z), b);
  const at = (tree: number, b: Body) => { const t = trunks[tree]!; return { far: hypot(t.at.x - b.x, t.at.z - b.z) - t.r, high: t.at.y + CUT * t.at.size - b.y }; };
  const strike = (tree: number, b: Body) => {
    const t = trunks[tree]!, was = fells.get(tree), now = Math.round(roomNow()), old = was && !falls(was) && !gone(was, t.takes, now) ? was.hits : 0, way = atan2(b.x - t.at.x, b.z - t.at.z), hits = min(t.takes, old + 1);
    const f: Fell = { tree, hits, kind, at: now, way: hits < t.takes ? way : freest(t, way, (x, z, r) => others(x, z).reduce((n, p) => n + (p !== stems[tree] && hypot(p.x - x, p.z - z) < p.r + r ? 1 : 0), 0)) };
    fells.set(tree, f); logs.delete(tree);
    say(blowText({ fells: [f] }));
    if (hits >= t.takes) felled();
  };
  /** Friends' blows that their axes, as they are drawn here, have yet to strike. */
  const coming: { f: Fell; due: number }[] = [];
  let began = -1e9, kind = 0, struck = true, target: { tree: number; off: number } | null = null;

  return {
    fells: fells as ReadonlyMap<number, Fell>,
    /** What lies within so many metres of a spot and stops one. */
    lies(x: number, z: number, out: Post[]): void { for (const l of logs.values()) for (const p of l) if (Math.abs(p.x - x) < 12 && Math.abs(p.z - z) < 12) out.push(p); },
    /** Whether something a friend's app sent was of axes: then what it told is known, or when they began a swing, by their clock. */
    hears(text: unknown, lastKind = 0): { swing?: number; kind?: number } | null {
      const b = parseBlow(text, trunks.length);
      if (!b) return null;
      if ('swing' in b) return b;
      for (const f of b.fells) if (!gone(f, trunks[f.tree]!.takes, roomNow()) && f.at < roomNow() + 60_000) { if (ages(f) < 2) coming.push({ f: { ...f, kind: lastKind }, due: performance.now() + behind }); else learn(f); }
      return {};
    },
    /** Tells all there is, or only what happened in the last `within` seconds. */
    tells(within = Infinity): void { const all = [...fells.values()].filter((f) => ages(f) < within); for (let i = 0; i < all.length; i += 50) say(blowText({ fells: all.slice(i, i + 50) })); },
    /** Where a friend's swing meets a trunk: from where it puts them for it. */
    meets(b: Body): Swing['off'] { const t = meets(b); return t && { ...at(t.tree, b), far: STANDS }; },
    /** Whether a trunk is within my reach. */
    reaches: (b: Body): boolean => meets(b) !== null,
    /** On with my swing, or the next one while I hold on. It turns me to the trunk and puts me where the edge meets it. `yaw`: where I look. */
    go(b: Body, yaw: number, wants: boolean, now: number, dt: number): Swing | null {
      let since = (now - began) / 1000;
      if (since >= beatOf(kind).over) {
        if (!wants) return null;
        kind = inRow({ at: began, kind }, now); began = now; since = 0; struck = false;
        target = meets({ x: b.x, z: b.z, yaw }) ?? meets(b);
        say(blowText({ swing: now, kind }));
      }
      const t = target && trunks[target.tree]!;
      if (since < beatOf(kind).hits) {
        const dx = t ? t.at.x - b.x : 0, dz = t ? t.at.z - b.z : 0, far = hypot(dx, dz);
        b.yaw += spin((t ? atan2(-dx, -dz) + ASIDE : yaw) - b.yaw) * (1 - exp(-13 * dt));
        if (t && far > 1e-3) {
          const by = min(2.4 * dt, max(-2.4 * dt, far - t.r - STANDS)) / far, x = b.x + dx * by, z = b.z + dz * by;
          // Not up what one could not walk up.
          if (floorAt(land, x, z) - floorAt(land, b.x, b.z) <= STEEPEST * hypot(x - b.x, z - b.z)) { b.x = x; b.z = z; }
        }
      } else if (!struck) { struck = true; if (target && upright(target.tree)) strike(target.tree, b); }
      return { since, kind, off: target && at(target.tree, b) };
    },
    /** What fell lies there, or is gone again. */
    settles(): void {
      while (coming.length && coming[0]!.due <= performance.now()) learn(coming.shift()!.f);
      const now = roomNow();
      for (const [tree, f] of fells) {
        const t = trunks[tree]!, stem = stems[tree]!;
        if (gone(f, t.takes, now)) { fells.delete(tree); logs.delete(tree); stem.over = false; continue; }
        if (!falls(f)) continue;
        // One sees and steps over what is left of it.
        stem.over = grown(ages(f)) < 0.5;
        const l = logs.get(tree), to = lying(t, f.way, (x, z) => groundAt(land, x, z)), lands = fallsFor(t.tall, to.to), down = ages(f) > lands && ages(f) < lands + LIES + 0.5 * SINKS;
        if (down && !l) logs.set(tree, Array.from({ length: Math.ceil((0.62 * t.tall) / 0.9) }, (_, i) => ({ x: to.x - sin(f.way) * i * 0.9 * sin(to.to), z: to.z - cos(f.way) * i * 0.9 * sin(to.to), r: t.r * (1 - 0.05 * i), over: true })));
        else if (!down && l) logs.delete(tree);
      }
    },
  };
}
