// Harts that are somebody's in GLOAM (core/gloamfriend.ts): the pods I carry and what a hart eats out of my hand, my own
// one, which goes with me and carries me, and those of the others as their apps tell. Where all the rest are is the
// herds' to say (core/gloamherd.ts); the one that is somebody's stands in its herd's list in its own place.
import { bodyAt, groundAt, steepAt, type Body, type Land, type Post, type Wish } from '../core/gloam';
import { GALLOPS, GROWN, MOUNTS, PICKS, PODS, fedText, follows, mateAt, mateText, parseFed, parseMate, ride, treadable, type Mate, type MateWord } from '../core/gloamfriend';
import { HERD_SIZES, calm, type Grazer, type Shy } from '../core/gloamherd';
import { threeColourOf } from './gamekit';
import type { Hart } from './gloamfauna';
import { dyed, type Walker } from './gloamfolk';
import type { Sound } from './gloamtypes';

const { PI, abs, atan2, cos, hypot, max, min, sin } = Math;
const spin = (a: number) => a - Math.round(a / (2 * PI)) * 2 * PI;
const MANY = HERD_SIZES.reduce((a, b) => a + b, 0);
/** How often I tell of mine while it goes and while it stands, ms. */
const TELLS = 66, STANDS = 900;
/** How long it has its nose at my hand before it eats, and how long from one pod to the next, seconds. */
const SNIFFS = 1.3, CHEWS = 2.2;
/** What E does where I stand. */
export type Use = 'pick' | 'ride' | 'off' | 'call';
/** Shown over a hart for a moment: how many pods it has had of so many, and since when. */
export type Heart = { who: number; had: number; at: number; x: number; y: number; z: number };

export function createBonds(o: {
  me: string; land: Land; trees: readonly { x: number; z: number }[]; postsBy: (x: number, z: number) => readonly Post[];
  say: (text: string) => void; sound: Sound; from: (x: number, z: number) => { metres: number; pan: number };
  /** Mine from another day, and what to do with a new one. */
  own: number | null; keeps: (who: number) => void;
}) {
  const { me, land, say, sound, from } = o;
  let pods = 0, mate: Mate | null = null, rides = false, leaves = false, came = false, fed = -1e9, told = 0, /** How long until I sit, seconds: it waits for that. */ climbs = 0, hears: ReturnType<typeof setTimeout> | undefined;
  /** Where it goes with me: where I was last that it can be, too. */
  const goal = { x: 0, z: 0, yaw: 0, speed: 0 };
  /** The others' harts: what their apps told last, oldest first, and how one is at the moment they are drawn in. */
  const theirs = new Map<string, { words: MateWord[]; now: MateWord | null; way: number }>();
  /** Where each of them was in the last picture, by its number: from there it goes home once it is nobody's. */
  const lasts = new Map<number, { x: number; z: number; yaw: number }>();
  const hearts: Heart[] = [], /** Where all the other harts are. */ crowd: { x: number; z: number }[] = [];
  const wools = new Map<string, ReturnType<typeof dyed>>();
  /** What the blanket of somebody's hart is dyed with: as their own cloak. */
  const woolOf = (key: string) => { let c = wools.get(key); if (!c) { c = dyed(threeColourOf(key)); wools.set(key, c); } return c; };
  const open = (x: number, z: number) => treadable(land, x, z) && groundAt(land, x, z) > -0.35 && steepAt(land, x, z) < 1.1 && !o.postsBy(x, z).some((p) => hypot(p.x - x, p.z - z) < p.r + 0.5);
  /** A spot for it around one, `far` off, looked for from the way `yaw` on. */
  const near = (x: number, z: number, far: number, yaw: number): [number, number] | null => {
    for (const d of [far, far * 1.4, far * 0.7, far * 2]) for (let k = 0; k < 12; k++) {
      const a = yaw + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.5, px = x - sin(a) * d, pz = z - cos(a) * d;
      if (open(px, pz)) return [px, pz];
    }
    return null;
  };
  const comes = (who: number, x: number, z: number, yaw: number, far: number) => {
    const at = near(x, z, far, yaw);
    if (at) { const was = mate; mate = mateAt(who, at[0], at[1], atan2(at[0] - x, at[1] - z)); if (was) { mate.way = was.way; mate.called = was.called; } }
  };
  const ate = (who: number, had: number, s: Shy, at: { x: number; y: number; z: number }) => {
    s.met = 0; s.tame = had / PODS; s.still = 9 + 60 * s.own;
    const old = hearts.findIndex((h) => h.who === who);
    if (old >= 0) hearts.splice(old, 1);
    hearts.push({ who, had, at: performance.now(), x: at.x, y: at.y, z: at.z });
    sound.munch({ ...from(at.x, at.z), kind: s.own });
    if (had === PODS) setTimeout(() => sound.bonds({ ...from(at.x, at.z), kind: s.own }), 1100);
  };
  /** What was told of pods eaten, until the herds are gone through again. */
  const eaten: { who: number; had: number }[] = [];
  const tell = (now: number, body: Body) => {
    if (!mate) return;
    told = now;
    const at = rides ? body : mate;
    say(mateText({ t: now, who: mate.who, x: at.x, z: at.z, yaw: at.yaw, speed: rides ? hypot(body.vx, body.vz) : mate.speed, graze: rides ? 0 : mate.graze, rides }));
  };
  const getOff = (body: Body) => {
    rides = leaves = false;
    const { x, z, yaw } = body;
    if (mate) Object.assign(mate, { x, z, yaw, speed: 0, goes: false, stood: 0, graze: 0 });
    // Down on its left as one does, or wherever there is room.
    for (const [side, back] of [[-1.05, 0.15], [1.05, 0.15], [-1.1, 1.1], [1.1, 1.1], [0, 1.9], [0, -2]] as const) {
      const px = x + cos(yaw) * side + sin(yaw) * back, pz = z - sin(yaw) * side + cos(yaw) * back;
      if (groundAt(land, px, pz) < -0.6 || o.postsBy(px, pz).some((p) => hypot(p.x - px, p.z - pz) < p.r + 0.35)) continue;
      Object.assign(body, bodyAt(land, px, pz, yaw));
      break;
    }
    body.vx = body.vz = 0;
    // The others hear of it with the next step, not when its turn to tell comes, standing.
    told = -1e9;
    clearTimeout(hears);
    sound.mounts({ up: false });
  };

  return {
    /** Pods in my hand. */
    get pods(): number { return pods; },
    /** Whether I sit on mine. */
    get rides(): boolean { return rides; },
    get mate(): Mate | null { return mate; },
    /** Which of the others ride theirs just now. */
    riders: (): string[] => [...theirs].filter(([, t]) => t.now?.rides).map(([key]) => key),
    hearts: hearts as readonly Heart[],
    /** What E does here: the tree or the hart, whichever I look at, or else I call mine. Null: nothing. */
    can(body: Body, yaw: number): Use | null {
      if (rides) return 'off';
      const off = (x: number, z: number) => abs(spin(atan2(body.x - x, body.z - z) - yaw));
      let best: Use | null = null, least = 9;
      if (pods < PODS) for (const t of o.trees) if (hypot(t.x - body.x, t.z - body.z) < PICKS) { least = off(t.x, t.z); best = 'pick'; break; }
      if (mate && hypot(mate.x - body.x, mate.z - body.z) < MOUNTS && off(mate.x, mate.z) < least) best = 'ride';
      return best ?? (mate && mate.called <= 0 ? 'call' : null);
    },
    /** `low`: I sit or go ducked. */
    use(what: Use, body: Body, now: number, low: boolean): void {
      if (what === 'pick') { pods++; sound.pluck(); return; }
      if (what === 'off') { leaves = true; return; }
      if (!mate) return;
      if (what === 'call') { mate.called = 14; sound.whistle({ metres: 0, pan: 0 }); return; }
      // The steps up to it first, as client/gloamfolk.ts has them.
      const walks = min(0.5, max(low ? 0.42 : 0, (hypot(mate.x - body.x, mate.z - body.z) - 0.8) / 5));
      rides = true; leaves = false; climbs = walks + 0.45;
      Object.assign(body, { x: mate.x, z: mate.z, y: groundAt(land, mate.x, mate.z), yaw: mate.yaw, vx: 0, vy: 0, vz: 0, ground: true, swims: false });
      clearTimeout(hears);
      hears = setTimeout(() => sound.mounts({ up: true }), 1000 * walks);
      tell(now, body);
    },
    /** What harts that are somebody's stand in my way with. */
    blocks(out: Post[]): void {
      const stands = (m: { x: number; z: number; yaw: number; speed: number }) => { if (m.speed < 0.6) for (const k of [-0.5, 0, 0.5]) out.push({ x: m.x + sin(m.yaw) * k, z: m.z + cos(m.yaw) * k, r: 0.3, over: false }); };
      if (mate && !rides) stands(mate);
      for (const t of theirs.values()) if (t.now && !t.now.rides) stands(t.now);
    },
    /** A step of `dt` seconds on its back. */
    steps(body: Body, wish: Wish, dt: number): void {
      // It stands until I am up, and comes to a stand before I get off.
      if (leaves || climbs > 0) { wish.x = wish.z = 0; wish.run = wish.jump = false; }
      climbs = max(0, climbs - dt);
      ride(land, body, wish, o.postsBy(body.x, body.z), dt);
      const v = hypot(body.vx, body.vz);
      if (mate) { mate.x = body.x; mate.z = body.z; mate.yaw = body.yaw; mate.speed = v; if (body.ground) mate.way += v * dt; }
      if (leaves && body.ground && v < 1.1) getOff(body);
    },
    /** On with mine while I walk. `bound`: I am where it cannot come, in the boat or afloat. */
    goes(body: Body, bound: boolean, yaw: number, now: number, dt: number): void {
      if (!came) { came = true; if (o.own !== null && o.own < MANY) comes(o.own, body.x, body.z, yaw + 0.7, 7); }
      if (!mate) return;
      if (!rides) {
        if (!bound && treadable(land, body.x, body.z)) { goal.x = body.x; goal.z = body.z; goal.yaw = body.yaw; goal.speed = hypot(body.vx, body.vz); } else goal.speed = 0;
        // Where it cannot get through it comes after all, from behind me.
        if (!follows(mate, goal, open, dt, crowd)) comes(mate.who, goal.x, goal.z, yaw + PI, 17);
      }
      if (now - told > (rides || mate.speed > 0.05 || mate.called > 0 ? TELLS : STANDS)) tell(now, body);
    },
    /** What a friend's app sent: whether it was of this. */
    hears(key: string, data: unknown): boolean {
      const w = parseMate(data, MANY);
      if (w) {
        const t = theirs.get(key) ?? { words: [], now: null, way: 0 };
        theirs.set(key, t);
        if (w.t > (t.words.at(-1)?.t ?? -Infinity)) { t.words.push(w); if (t.words.length > 12) t.words.shift(); }
        return true;
      }
      const f = parseFed(data, MANY);
      if (f) eaten.push(f);
      return f !== null;
    },
    /** How a friend's hart is at `at` by their clock, for the picture that is drawn next: whether they ride it. */
    shows(key: string, at: number): boolean {
      const t = theirs.get(key);
      if (!t) return false;
      let i = t.words.length - 1;
      while (i > 0 && t.words[i]!.t > at) i--;
      const a = t.words[i]!, b = t.words[i + 1] ?? a, k = b === a ? 0 : min(1, max(0, (at - a.t) / (b.t - a.t)));
      // From one hart to another there is no way in between.
      const to = (p: number, q: number) => (a.who === b.who && hypot(b.x - a.x, b.z - a.z) < 12 ? p + (q - p) * k : p);
      t.now = a.who < 0 ? null : { ...a, x: to(a.x, b.x), z: to(a.z, b.z), yaw: to(a.yaw, a.yaw + spin(b.yaw - a.yaw)), speed: to(a.speed, b.speed), graze: to(a.graze, b.graze) };
      return a.who >= 0 && a.rides;
    },
    forgets(key: string): void { theirs.delete(key); },
    /** Whose a hart is, '' for nobody's: then its herd's ways are none of its own. */
    whose(who: number): string {
      if (mate?.who === who) return me;
      for (const [key, t] of theirs) if (t.now?.who === who) return key;
      return '';
    },
    /**
     * Puts each of them where it is into `harts`, the herds as `all` and `shies` have them; and one that has its nose at
     * my hand eats. `low`: I sit or duck.
     */
    sets(harts: Hart[], all: readonly Grazer[], shies: readonly Shy[], walkers: readonly Walker[], body: Body, low: boolean, now: number, dt: number): void {
      for (const e of eaten) { const h = harts[e.who], s = shies[e.who]; if (h && s) ate(e.who, e.had, s, h); }
      eaten.length = 0;
      if (pods && low && now - fed > CHEWS * 1000) for (let i = 0; i < all.length; i++) {
        const s = shies[i]!, h = harts[i]!;
        // The young ones come and look as well, and leave it to their mothers.
        if (all[i]!.size < GROWN || s.met < SNIFFS || hypot(h.x - body.x, h.z - body.z) > 2.9 || this.whose(i)) continue;
        const had = min(PODS, Math.ceil(s.tame * PODS - 1e-3) + 1);
        pods--; fed = now;
        say(fedText(i, had));
        ate(i, had, s, h);
        if (had === PODS) { rides = false; mate = mateAt(i, h.x, h.z, h.yaw); mate.way = h.way; o.keeps(i); tell(now, body); }
        break;
      }
      const claims: { key: string; who: number; h: Partial<Hart> & { x: number; z: number; yaw: number } }[] = [];
      const claim = (key: string, m: { who: number; x: number; z: number; yaw: number; speed: number; way: number; graze: number; looks?: number }, on: boolean) => {
        // Under its rider, but for the moment in which one who got off already stands beside it.
        const w = on ? walkers.find((p) => p.key === key) : undefined, by = w && (w.speed > 1.5 || hypot(w.x - m.x, w.z - m.z) < 0.4) ? w : m, { x, z } = by, y = groundAt(land, x, z);
        claims.push({ key, who: m.who, h: { x, z, y, yaw: by.yaw, speed: w?.speed ?? m.speed, way: m.way, graze: m.graze, ...(w ? { rider: key, up: max(0, w.y - y) } : {}), ...(m.looks === undefined || w || m.graze > 0.5 ? {} : { looks: m.looks }) } });
      };
      if (mate) claim(me, mate, rides);
      for (const [key, t] of theirs) if (t.now) { const w = t.now, by = walkers.find((p) => p.key === key); t.way += min(GALLOPS + 2, w.speed) * dt; claim(key, { ...w, way: t.way, ...(by && w.speed < 0.3 ? { looks: spin(atan2(w.x - by.x, w.z - by.z) - w.yaw) } : {}) }, w.rides); }
      claims.sort((a, b) => (a.key < b.key ? -1 : 1));
      const taken = new Set<number>();
      for (const { key, who, h } of claims) {
        const g = all[who];
        if (!g) continue;
        const hart: Hart = { y: 0, speed: 0, way: 0, graze: 0, ...h, size: g.size, crown: g.crown, wears: woolOf(key) };
        // Two who won the same one over on different days both have it.
        if (taken.has(who)) harts.push(hart); else { harts[who] = hart; taken.add(who); lasts.set(who, { x: h.x, z: h.z, yaw: h.yaw }); }
      }
      crowd.length = 0;
      const mine = harts.findIndex((h) => mate && h.x === mate.x && h.z === mate.z);
      harts.forEach((h, i) => { if (i !== mine) crowd.push(h); });
      // One that is nobody's any more walks home from where it is, as trusting as after its first pod.
      for (const [who, l] of lasts) if (!taken.has(who)) {
        lasts.delete(who);
        const g = all[who]!, s = shies[who]!, far = hypot(l.x - g.x, l.z - g.z);
        Object.assign(s, calm(g, s.own), far > 110 ? {} : { x: l.x - g.x, z: l.z - g.z, yaw: l.yaw, tame: 1 / PODS });
      }
      for (let i = hearts.length - 1; i >= 0; i--) {
        const e = hearts[i]!, h = harts[e.who];
        if (now - e.at > 4200 || !h) { hearts.splice(i, 1); continue; }
        // Over its head, which is well before its shoulders.
        e.x = h.x - sin(h.yaw) * 0.95 * h.size; e.z = h.z - cos(h.yaw) * 0.95 * h.size; e.y = h.y + (h.crown ? 2.75 : 2.35) * h.size;
      }
    },
  };
}
