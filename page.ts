// The pictures of a film of GLOAM: `frame(scene, i)` draws the i-th of a scene and returns it as a JPEG.
import * as THREE from 'three';
import { SKIES, bodyAt, floorAt, growLand, growWood, groundAt, hash, sunAt, walk } from 'app/core/gloam';
import { calm, herdsAt, minding, shies } from 'app/core/gloamherd';
import { createFlocks } from 'app/core/gloamflock';
import { createMere } from 'app/core/gloammere';
import { swellAt } from 'app/core/gloamboat';
import { createView, growIsle } from 'app/client/gloamview';
import { ASIDE, CUT, beatOf, freest, trunksOf } from 'app/core/gloamfell';

const land = growLand(), wood = growWood(land), wave = swellAt as any;
type P = number[];
/** Along a line of points at an even pace: where one is after `far` metres. */
const along = (p: P[], far: number) => {
  let i = 0;
  for (; i < p.length - 2; i++) { const l = Math.hypot(p[i + 1]![0]! - p[i]![0]!, p[i + 1]![1]! - p[i]![1]!); if (far <= l) break; far -= l; }
  const a = p[i]!, b = p[Math.min(i + 1, p.length - 1)]!, l = Math.hypot(b[0]! - a[0]!, b[1]! - a[1]!) || 1, t = p.length < 2 ? 0 : far / l;
  return { x: a[0]! + (b[0]! - a[0]!) * t, z: a[1]! + (b[1]! - a[1]!) * t, yaw: Math.atan2(a[0]! - b[0]!, a[1]! - b[1]!) };
};
/** Through points of [x, z, height over the ground], softly: `q` from 0 to 1. */
const through = (p: P[], q: number): P => {
  if (p.length === 1) return p[0]!;
  const s = Math.min(q, 0.9999) * (p.length - 1), i = Math.floor(s), t = s - i, g = (k: number) => p[Math.max(0, Math.min(p.length - 1, k))]!;
  return (p[0]!.length > 3 ? [0, 1, 2, 3] : [0, 1, 2]).map((n) => { const [a, b, c, d] = [g(i - 1)[n]!, g(i)[n]!, g(i + 1)[n]!, g(i + 2)[n]!]; return 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t); });
};
const over = (p: P): THREE.Vector3 => new THREE.Vector3(p[0], (p[3] ?? Math.max(groundAt(land, p[0]!, p[1]!), 0)) + p[2]!, p[1]);

/** The harts and hares, shy of who comes, as in the game (client/gloam.ts, `roam`). */
const posts = [...wood.spires.map((t) => [t.x, t.z, 0.7]), ...wood.lanterns.map((t) => [t.x, t.z, 0.7]), ...wood.rocks.map((t) => [t.x, t.z, t.size])];
const burrows = () => wood.blooms.filter((_, i) => i % 41 === 0).map((b, i) => { const at = { x: b.x + 1, z: b.z + 1, yaw: b.turn, speed: 0, way: 0, graze: 1, size: 0.85 + 0.3 * b.size / 1.25, crown: false }; return { at, shy: calm(at, hash(i, 3, 151), true) }; });
let drove: any[] = [], holes = burrows(), frights: any[] = [];
const free = (x: number, z: number) => groundAt(land, x, z) > 0.7 && !posts.some((p) => Math.hypot(p[0]! - x, p[1]! - z) < p[2]! + 0.5);
/** Two that come to stand in each other step apart, as in the game. */
const apart = (harts: { x: number; z: number }[], dt: number) => {
  for (let a = 0; a < harts.length; a++) for (let b = a + 1; b < harts.length; b++) {
    const dx = harts[a]!.x - harts[b]!.x, dz = harts[a]!.z - harts[b]!.z, d = Math.hypot(dx, dz), p = drove[a]!, q = drove[b]!, runs = Math.min(1, (p.speed + q.speed) / 8), far = 1.5 + 0.8 * runs;
    if (d > far || d < 1e-3) continue;
    const by = ((far - d) * (1 + 1.5 * runs) * dt) / d;
    p.x += dx * by; p.z += dz * by; q.x -= dx * by; q.z -= dz * by;
  }
};
const roam = (s: any, t: number, dt: number, walkers: any[], me: any) => {
  if (!t) { drove = []; holes = burrows(); frights = []; }
  // `sat`: seconds they had been there before, as they are at the start.
  if (!t && s.sat) for (let u = -s.sat; u < 0; u += 1 / 30) { const ran = frights; frights = []; herdsAt((s.herd ?? 130000) + u * 1000).forEach((g, i) => { const q = drove[i] ??= calm(g, hash(i, 1, 151)); if (Math.hypot(g.x - walkers[0].x, g.z - walkers[0].z) > 210) return; shies(g, q, walkers.map((w) => ({ x: w.x, z: w.z, speed: 0, sneaks: true })), free, 1 / 30, ran); if (q.flees > 0.3) frights.push({ x: g.x + q.x, z: g.z + q.z }); }); const now = herdsAt((s.herd ?? 130000) + u * 1000); apart(now.map((g, i) => ({ x: g.x + drove[i].x, z: g.z + drove[i].z })), 1 / 30); }
  const starts: any[] = [];
  const comers = walkers.map((w) => ({ x: w.x, z: w.z, speed: w.speed, sneaks: w.sneaks, rests: w.rests })), at = me ?? { x: s.to[0][0], z: s.to[0][1] };
  const harts = herdsAt((s.herd ?? 130000) + t * 1000).map((g, i) => { const q = drove[i] ??= calm(g, hash(i, 1, 151)); if (Math.hypot(g.x - at.x, g.z - at.z) < 210) shies(g, q, comers, free, dt, frights); const x = g.x + q.x, z = g.z + q.z; if (q.flees > 0.3) starts.push({ x, z }); return { ...g, x, z, y: groundAt(land, x, z), yaw: q.yaw, speed: q.speed, way: q.way, ...minding(g, q) }; });
  frights = starts;
  apart(harts, dt);
  const hares: any[] = [];
  for (const b of holes) { if (hares.length > 5) break; if (Math.hypot(b.at.x + b.shy.x - at.x, b.at.z + b.shy.z - at.z) > 58) continue; shies(b.at, b.shy, comers, free, dt); const x = b.at.x + b.shy.x, z = b.at.z + b.shy.z; hares.push({ x, z, y: groundAt(land, x, z), yaw: b.shy.yaw, speed: b.shy.speed, way: b.shy.way, size: b.at.size }); }
  return { harts, hares };
};

/** The tarn's birds and fish: from `s.mere` seconds into the Room's clock, played through from the scene's start. */
let pond: any = null, pondAt = 0;
const lake = (s: any, t: number, eye: any, walkers: any[]) => {
  if (!pond || t < pondAt) { pond = createMere(); pondAt = -4; }
  let out: any; const stirs: any[] = [];
  for (;;) { pondAt = Math.min(t, pondAt + 1 / 30); out = pond.go(CLOCK + (s.mere + pondAt) * 1000, 100 + pondAt, { x: eye.x, z: eye.z }, walkers, sunAt(s.hour).y); stirs.push(...out.stirs); if (pondAt >= t) break; }
  return { ...out, stirs: stirs.slice(-6) };
};

let was = '', isle: any, view: any, done = -1, yawNow = 0, yNow = 0;
/** A walker who is played: `at` where they start, `keys` what is held from when on ([second, x, z, run, jump]). By the game's own rules. */
const bodies = new Map<string, { body: any; step: number }>();
/** `does` of a walker: [from, to, what], "sit" beside any other. */
const doing = (w: any, t: number) => { const d = (w.does ?? []).filter(([a, b]: any) => t >= a && t < b).map((q: any) => q[2]), act = d.find((q: string) => q !== 'sit'); return { ...(act ? { does: act } : {}), ...(d.includes('sit') ? { rests: true } : {}), ...((w.sneaks ?? []).some(([a, b]: any) => t >= a && t < b) ? { sneaks: true } : {}) }; };
const played = (w: any, k: number, i: number, fps: number, scene: string) => {
  const key = scene + k, steps = Math.round((i / fps) * 60); let b = bodies.get(key);
  if (!b || steps < b.step) { b = { body: bodyAt(land, w.at[0], w.at[1], w.yaw ?? 0), step: 0 }; bodies.set(key, b); }
  for (; b.step < steps; b.step++) { const t = b.step / 60, now = w.keys.filter((q: number[]) => q[0]! <= t).at(-1) ?? [0, 0, 0, 0, 0], fresh = w.keys.some((q: number[]) => q[4] && Math.abs(q[0]! - t) < 1 / 121), l = Math.hypot(now[1], now[2]) || 1; walk(land, b.body, { x: now[1] / Math.max(1, l), z: now[2] / Math.max(1, l), run: !!now[3], jump: fresh }, [], 1 / 60); }
  const o = b.body;
  return { key, look: w.look, x: o.x, z: o.z, y: o.y, yaw: o.yaw, speed: Math.hypot(o.vx, o.vz), lamp: w.lamp ?? false, air: !o.ground && !o.swims, swims: o.swims, ...doing(w, i / fps), colour: new THREE.Color().setHSL(w.hue ?? [0.08, 0.55, 0.95, 0.33][k % 4]!, 0.7, 0.62, THREE.SRGBColorSpace) };
};
/** Someone fells a tree: `axe` of a walker is { near: [x, z], from: the way they come from, starts, had: blows it had before, blows }. */
const trunks = trunksOf(wood), stand = (x: number, z: number, r: number) => trunks.reduce((n, t) => n + (Math.hypot(t.at.x - x, t.at.z - z) < t.r + r ? 1 : 0), 0);
const CLOCK = 1.9e12, fells = new Map<number, any>();
const hews = (w: any, t: number) => {
  const a = w.axe, k = a.tree ??= trunks.reduce((best, q, i) => (Math.hypot(q.at.x - a.near[0], q.at.z - a.near[1]) < Math.hypot(trunks[best]!.at.x - a.near[0], trunks[best]!.at.z - a.near[1]) ? i : best), 0), q = trunks[k]!, far = q.r + 0.95;
  const x = q.at.x + Math.sin(a.from) * far, z = q.at.z + Math.cos(a.from) * far, y = groundAt(land, x, z), since = t - (a.starts ?? 0.5), left = Math.min(q.takes - (a.had ?? 0), a.blows ?? 99);
  // Each blow of a row has its own beat: `on` is the one under way, `began` when.
  let on = 0, began = 0, hits = a.had ?? 0, last = 0;
  for (let n = 0, u = 0; n < left && since >= u; n++) { const beat = beatOf((a.kind ?? 0) + n); on = n; began = u; if (since >= u + beat.hits) { hits++; last = u + beat.hits; } u += beat.over; }
  const kind = (a.kind ?? 0) + on, now = since - began;
  if (hits > 0) fells.set(k, { tree: k, hits, kind: kind % 3, at: CLOCK + 1000 * ((a.starts ?? 0.5) + last), way: hits < q.takes ? a.from : a.way ??= freest(q, a.from, (x, z, r) => stand(x, z, r)) });
  return { x, z, y, yaw: a.from + ASIDE, speed: 0, way: 0, ...(since >= 0 && now < beatOf(kind).over ? { swing: { since: now, kind: kind % 3, off: { far: 0.95, high: q.at.y + CUT * q.at.size - y } } } : {}) };
};
let flocks: ReturnType<typeof createFlocks> | null = null;
const pace = (s: any, i: number) => {
  const dt = 1 / s.fps, t = i * dt;
  const walkers = (s.walkers ?? []).map((w: any, k: number) => {
    if (w.keys) return played(w, k, i, s.fps, s.name);
    if (w.axe) return { look: w.look, key: s.name + k, lamp: w.lamp ?? false, air: false, swims: false, ...hews(w, t), colour: new THREE.Color().setHSL(w.hue ?? [0.08, 0.55, 0.95, 0.33][k % 4]!, 0.7, 0.62, THREE.SRGBColorSpace) };
    const at = along(w.path, (w.speed ?? 0) * t), y = floorAt(land, at.x, at.z);
    return { look: w.look, key: s.name + k, x: at.x, z: at.z, y, yaw: w.yaw ?? at.yaw, speed: w.speed ?? 0, way: (w.speed ?? 0) * t, lamp: w.lamp ?? false, air: false, swims: false, ...(w.seat === undefined || t < (w.boards ?? 0) ? {} : { seat: w.seat }), ...doing(w, t), colour: new THREE.Color().setHSL(w.hue ?? [0.08, 0.55, 0.95, 0.33][k % 4]!, 0.7, 0.62, THREE.SRGBColorSpace) };
  });
  const me = walkers[0];
  if (me && !s.eye) {
    if (!i) { yawNow = s.look ?? me.yaw; yNow = me.y; }
    if (s.look === undefined) yawNow += Math.atan2(Math.sin(me.yaw - yawNow), Math.cos(me.yaw - yawNow)) * (1 - Math.exp(-2.2 * dt)); yNow += (me.y - yNow) * (1 - Math.exp(-9 * dt));
  }
  if (s.flocks && !flocks) { flocks = createFlocks(land, free); flocks.go(1.9e12 + 95000 * (s.visit ?? 0), 99, { x: 0, z: 0 }, [], true); }
  return { t, walkers, me, finches: s.flocks ? flocks!.go(1.9e12 + 95000 * (s.visit ?? 0), 100 + t, me ?? { x: s.to[0][0], z: s.to[0][1] }, walkers, true).birds : [], ...(s.shy ? roam(s, t, dt, walkers, me) : { harts: herdsAt((s.herd ?? 130000) + t * 1000).map((h) => ({ ...h, y: groundAt(land, h.x, h.z) })), hares: [] }) };
};
(window as any).frame = async (s: any, i: number) => {
  i += Math.round((s.skip ?? 0) * s.fps); if (s.name !== was) { was = s.name; done = -1; bodies.clear(); fells.clear(); flocks = null; pond = null; }
  const canvas = document.querySelector('canvas')!;
  isle ??= await growIsle(land, wood);
  view ??= createView(canvas, isle, s.quality);
  const c = view.camera;
  const one = (n: number) => {
    const { t, walkers, me, harts, hares, finches } = pace(s, n), q = n / (s.long * s.fps);
    const boat = s.ship ? { ...along(s.ship.path, s.ship.speed * t), v: s.ship.speed, set: s.ship.set ?? 1, rudder: s.ship.rudder ? s.ship.rudder * Math.sin(t * 1.5) : 0, turn: 0, gear: 3 } : { x: -200.5, z: 25.9, yaw: 1.571, v: 0, set: 0, rudder: 0, turn: 0, gear: 0 };
    for (const w of walkers) if (w.seat !== undefined) { w.x = boat.x; w.z = boat.z; w.yaw = boat.yaw; w.speed = 0; }
    if (s.beside) {
      const h = s.high ?? 0; c.position.set(me.x + s.beside[0], me.y * (s.level ? 0 : 1) + (s.level ?? 0) + s.beside[2], me.z + s.beside[1]); c.lookAt(me.x, (s.level ?? me.y) + 0.95 + h, me.z);
    } else if (s.eye) {
      const eye = over(through(s.eye, q)), to = over(through(s.to, q));
      if (s.rides) { eye.x += boat.x; eye.z += boat.z; to.x += boat.x; to.z += boat.z; }
      if (s.floats) eye.y += 0.6 * wave(eye.x, eye.z, 31 + t, (SKIES as any)[s.sky ?? 'clear'].wind, groundAt(land, eye.x, eye.z));
      c.position.copy(eye); c.lookAt(to);
    } else {
      const look = yawNow + (s.side ?? 0) + (s.turn ?? 0) * t, pitch = s.pitch ?? -0.05, back = s.back ?? 4.8, fx = -Math.sin(look) * Math.cos(pitch), fz = -Math.cos(look) * Math.cos(pitch), x = me.x + Math.cos(look) * 0.45 - fx * back, z = me.z - Math.sin(look) * 0.45 - fz * back;
      c.position.set(x, Math.max(yNow + 1.55 - Math.sin(pitch) * back, floorAt(land, x, z) + 1.0), z); c.rotation.set(pitch, look, 0, 'YXZ');
    }
    const flash = s.flash === undefined ? 0 : Math.max(0, 1 - Math.max(0, t - s.flash) * 3) * (t >= s.flash ? 1 : 0);
    view.draw({ time: (s.clock ?? 31) + t, hour: s.hour + (s.goes ?? 0) * q, weather: (SKIES as any)[s.sky ?? 'clear'], flash, lights: s.lights ?? 0, walkers, fells, now: CLOCK + t * 1000, follows: s.back ? me?.key : undefined, ship: boat, harts, hares, finches, ...(s.mere ? { mere: lake(s, t, c.position, walkers) } : {}) });
  };
  if (done < 0 || i !== done + 1) {
    // What came before it: the eye's own way, and the last second as small pictures, for the prints and what drifts.
    view.size(96, 54);
    for (let n = s.full ? Math.max(0, done + 1) : 0; n < i; n++) if (s.full ? n % 2 : s.quick || n < i - s.fps || n % 3) pace(s, n); else one(n);
  }
  view.size(canvas.clientWidth, canvas.clientHeight);
  one(i); done = i;
  return canvas.toDataURL('image/jpeg', 0.94);
};
(window as any).costs = () => { const g = (view as any).gauge(), t = performance.now(); let n = 0, c: any; do { c = g.next(); n++; } while (!c && performance.now() - t < 12000); return { c, n, ms: performance.now() - t, seen: document.querySelector('canvas')!.toDataURL('image/png').length }; };
