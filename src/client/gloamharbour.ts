// GLOAM's harbour: the jetty on the west beach with what lies on it and beside it, and the boat that is moored there.
// `JETTY` (core/gloam.ts) says where the boards are and how wide, so what one stands on is what one sees. The jetty
// has its origin at its land end, on the sea's level, and runs out along -x: north is -z, where the boat lies. The boat
// has its origin in its middle, on the water, its bow toward -z: a hull like a seed pod, the stern curling over like a
// young fern, a mast that leans forward, and hanging from it a sail like a leaf, which is folded along its spine when
// the boat lies still.
import * as T from 'three';
import { JETTY, hash, mix, smooth } from '../core/gloam';
import { barrel, bundle, merge, quad, rolled, sawnWood, sheet, slab, timber } from './gloamhall';
import { BARK, CLOTH, CREAM, END, FINE, HUSK, IRON, MADDER, POD, WHITE, ball, between, block, clamp, dice, dim, lathe, metal, model, place, plus, put, rocky, sawn, skin, times, tube, type Look, type Maker, type Part, type Trait, type V2, type V3 } from './gloammodels';
import { blend, dot as spot, grain, grains, ink as pot, steps, type Ink } from './gloamskins';
import { SKIN, type Boat, type Harbour, type Model, type Painter, type Skin } from './gloamtypes';

const { cos, sin, PI, min, max, round, abs, floor, hypot, exp } = Math;
const N = SKIN, UP: V3 = [0, 1, 0], ALONG: V3 = [0, 0, 1];

// Cloth for a sail: four widths sewn side by side, each of two lengths and no two of quite one dye, with a patch here
// and there. A texel is 2 cm.
function cloths(px: Float32Array) {
  const dyes = [pot(0xc79f4e), pot(0xbf9347), pot(0xcfa957), pot(0xc08a44), pot(0xc9a050), pot(0xb0703c), pot(0xd6b56c)], thread = pot(0x5c3f2a);
  const patches = [[20, 30, 14, 11, 5], [84, 92, 12, 15, 6]] as const;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const strip = floor(x / 32), cuts = [floor(N * hash(strip, 0, 611)), floor(N * hash(strip, 1, 611))], piece = cuts.filter(c => c <= y).length === 1 ? 1 : 0;
    let c: Ink = dyes[(strip * 3 + piece * 2) % 5]!, light = (.93 + .07 * ((x + y) % 2)) * (.86 + .26 * grains(x, y, 4, 612, 3)), seam = x % 32 === 0 || cuts.includes(y);
    for (const [px0, py0, w, h, dye] of patches) if (x >= px0 && x < px0 + w && y >= py0 && y < py0 + h) { c = dyes[dye]!; seam = x === px0 || x === px0 + w - 1 || y === py0 || y === py0 + h - 1; }
    if (seam) { if ((x + y) % 3 === 0) c = thread; else light *= .78; } else if (x % 32 === 1) light *= 1.07;
    spot(px, x, y, c, light);
  }
}

// The skins only the harbour wears. Boards, rope, wicker and hides it has from the camp and the hall.
export const HARBOUR_SKINS: Partial<Record<Skin, Painter>> = {
  wetWood(px) {
    // A pile as the sea leaves it, from 0.95 m under the water at the foot of the skin to 2.25 m over it: weed and slime
    // below, shells where the waves reach, over them a pale line of salt, and dry grey wood from there up.
    const dry = [pot(0x231f1e), pot(0x3a3430), pot(0x524a43), pot(0x6a6157), pot(0x81776a), pot(0x978c7b)], weed = [pot(0x0e1712), pot(0x18271a), pot(0x263c20), pot(0x3d5628), pot(0x57702f)], salt = pot(0xcdc7b2), shell = pot(0xb9b5a4);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const line = 52 + 5 * grain(x, 0, 10, 631, 1) + 2 * hash(floor(x / 3), 0, 632), t = .16 + .44 * grain(x, y, 48, 633, 3) + .26 * grains(x, y, 4, 634, 2) + .05 * hash(x, y, 635) - (grain(x, y, 30, 636, 2) < .16 ? .3 : 0);
      let c: Ink;
      if (y > line + 3) c = steps(dry, t + .08 * smooth(line + 3, line + 34, y));
      else if (y >= line) c = hash(x, y, 637) < .6 ? blend(salt, steps(dry, t), .45) : steps(dry, t + .2);
      else {
        const green = smooth(line - 1, line - 14, y - 8 * (grain(x, y, 12, 638, 4) - .5));
        c = blend(steps(dry, t * .65), steps(weed, t * 1.2 + (y < 34 && grain(x, y, 36, 640, 3) > .66 ? .35 : 0)), green);
        if (y > line - 13 && hash(x >> 1, y >> 1, 639) > .9 && (x + y) % 2 === 0) c = shell;
      }
      spot(px, x, y, c);
    }
  },
  sail: cloths,
  sailSign(px) {
    // The same cloth with the wayfarers' sign painted on it: a lantern pod alight on its bough, in a round of night
    // over the sea. The paint has worn thin in places.
    cloths(px);
    const night = pot(0x23404a), ring = pot(0x7c3226), gold = pot(0xe2b85c), glow = pot(0xf7e6a8), foam = pot(0xd9d2b8), leaf = pot(0x6f8a4a);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const dx = x - 63.5, dy = y - 63.5, r = hypot(dx, dy), ax = abs(dx), t = (13 - dy) / 31, wide = t > 0 && t < 1 ? 11 * sin(PI * t ** .8) ** .7 : 0;
      if (r > 40 || hash(x, y, 622) < .07) continue;
      let c: Ink = r > 36 ? ring : r > 33.5 ? foam : night;
      if (r <= 33.5) {
        if (hash(x, y, 621) > .975) c = foam;
        if (dy < -21) c = abs(dy + 25 - 2 * sin(x * .7)) < 1 ? foam : blend(night, pot(0x1f5a5e), .6);
        if (hypot((ax - 13) * .6 + (dy - 21) * .4, (dy - 21) * .9 - (ax - 13) * .5) < 4.4 && ax > 2.5) c = leaf;
        if (ax < 1.5 && dy >= 13 && dy < 28 || dy >= 25.5 && dy < 28 && ax < 21) c = gold;
        if (dy >= 10 && dy < 15.5 && ax < 6.5 - (dy - 10) * .4) c = gold;
        if (ax < wide) c = ax > wide - 1.8 || ax < 1.2 ? gold : glow;
      }
      spot(px, x, y, c, .88 + .12 * ((x + y) % 2));
    }
  },
};

// Looks. Wood that stands out in the weather is grey, and dark and green where the sea reaches it.
const weathered = (p: V3): V3 => between([.4, .5, .38], [.74, .74, .77], smooth(.05, .6, p[1]));
const hewn = (tint: Look['tint'] = weathered): Look => ({ skin: 'beam', size: FINE, crease: .9, tint });
const cord = (tint: V3 = [.6, .56, .5], size = .3): Look => ({ skin: 'rope', size: FINE * size, tint: () => tint });
const stick = (tint: V3 = [.8, .78, .76]): Look => ({ skin: 'beam', size: FINE, tint: () => tint });
// As `quad`, its far edge (c, d) in another colour than its near one.
function shaded(s: Part, a: V3, b: V3, c: V3, d: V3, from: V3, uv: readonly [V2, V2, V2, V2], near: V3, far: V3, feel: Trait = BARK) {
  quad(s, a, b, c, d, from, uv, near, feel);
  s.c[s.c.length - 2] = s.c[s.c.length - 1] = far;
}
// What stands in the sea wears `wetWood` by how high over the water each place of it is.
function soaked(part: Part, sides: number, r: number, row: number): Part {
  const turn = hash(row, 1, 701);
  part.uv = part.p.map((p, i): V2 => [turn + (i % (sides + 1)) / sides * 2 * PI * r / FINE, (p[1] + .95) / FINE]);
  return part;
}
const wet: Look = { skin: 'wetWood', wrap: 'raw' };
// A lantern pod on its string, as the hall has them.
function pod(m: Maker, top: V3, string: number, size = 1) {
  m.add(tube([top, plus(top, [0, -string, 0])], [.008, .008], 3, HUSK, [0, 0, 0, .2]));
  m.add(lathe([[0, 0], [.1 * size, -.1 * size], [.12 * size, -.27 * size], [0, -.44 * size]], 6, POD, u => [0, .5, u < .2 ? .12 : 1, .2], p => plus(p, plus(top, [0, -string, 0]))), { skin: 'pod', fit: [0, 1, 2, 0] });
}
// Rope laid up in a flat coil, turn beside turn.
const coil = (m: Maker, at: V3, size = 1) => m.add(lathe([[.1, 0], [.1, .035], [.12, .05], [.143, .033], [.165, .05], [.188, .033], [.21, .05], [.233, .033], [.255, .05], [.278, .033], [.3, .05], [.325, .03], [.325, 0]], 7, u => round(u * 12) % 2 ? dim(WHITE, .55) : WHITE, CLOTH, p => plus(times(p, size), at)), cord());
// Rope wound around a post, and its end hanging.
function wound(m: Maker, at: V3, r: number, turns: number) {
  m.add(lathe(Array.from({ length: 2 * turns + 1 }, (_, i) => [r + (i % 2 ? .05 : .012), i * .03] as const), 7, u => round(u * 2 * turns) % 2 ? WHITE : dim(WHITE, .5), CLOTH, p => plus(p, at)), cord());
  m.add(tube([plus(at, [r + .03, .02, 0]), plus(at, [r + .06, -.2, .05]), plus(at, [r + .04, -.42, .02])], [.016, .016, .02], 3, WHITE, CLOTH), cord());
}

// The jetty. How high its boards are (core `jettyAt`), and how high the ground is about it, near enough for a pile to
// find it: sand that falls gently for twelve metres and steeply from there, deeper to the north.
const surface = (out: number) => JETTY.top * min(1, .35 + .65 * out / JETTY.ramp);
const SEABED = [[-12, -.26], [-16, -.57], [-20, -1.55], [-24, -2.65], [-27.5, -3.66]] as const;
function bed(x: number, z: number): number {
  if (x > -12) return .49 + .0615 * x;
  let i = 1;
  while (i < SEABED.length - 1 && x < SEABED[i]![0]) i++;
  const [x0, y0] = SEABED[i - 1]!, [x1, y1] = SEABED[i]!;
  return mix(y0, y1, (x - x0) / (x1 - x0)) + .075 * z * smooth(-14, -20, x);
}
// A board hewn from a split trunk, no corner of it quite where it should be: `mid` the middle of its top, lying along
// `on`. Its top is never over `high`, and never more than 2 cm under it.
function board(s: Part, mid: V3, on: V3, long: number, wide: number, thick: number, row: number, tint: V3, high: (x: number) => number) {
  const roll = dice(row), side: V3 = [-on[2], 0, on[0]], u0 = roll() * 4, v0 = roll() * 4;
  const top = ([[-1, -1], [1, -1], [-1, 1], [1, 1]] as const).map(([a, b]): V3 => { const p = plus(mid, plus(times(on, a * long / 2 + (roll() - .5) * .05), times(side, b * wide / 2 + (roll() - .5) * .014))); return [p[0], high(p[0]) - .004 - .012 * roll(), p[2]]; });
  const low = top.map((p): V3 => [p[0], p[1] - thick * (.85 + .3 * roll()), p[2]]), heart = between(between(top[0]!, top[3]!, .5), between(low[0]!, low[3]!, .5), .5), u1 = u0 + wide, v1 = v0 + long;
  quad(s, top[0]!, top[1]!, top[2]!, top[3]!, heart, [[u0, v0], [u0, v1], [u1, v0], [u1, v1]], tint);
  for (const [i, j] of [[0, 1], [2, 3]] as const) quad(s, low[i]!, low[j]!, top[i]!, top[j]!, heart, [[u1, v0], [u1, v1], [u1 + thick, v0], [u1 + thick, v1]], dim(tint, .8));
  for (const [i, j] of [[0, 2], [1, 3]] as const) quad(s, low[i]!, low[j]!, top[i]!, top[j]!, heart, [[u0, v0], [u1, v0], [u0, v0 + thick], [u1, v0 + thick]], dim(tint, .7));
}
// A round pile through the place (x, z) of the boards, a little out of true, from the ground up to `top`.
function pile(m: Maker, x: number, z: number, top: number, r: number, row: number) {
  const lean = (k: number) => (hash(row, k, 702) - .5) * .06, at = (y: number): V3 => [x + lean(2) * (y - 1), y, z + lean(3) * (y - 1)], deep = bed(x, z) - .7, low = max(deep, -.92), sides = 8;
  const up = soaked(tube([at(low), at(mix(low, top, .5)), at(top)], [r * 1.1, r * 1.02, r * .95], sides, WHITE, BARK), sides, r, row);
  m.add(up, wet);
  m.add(sawn(up.p.slice(-sides - 1, -1), plus(at(top), [0, .012, 0])), END(at(low), [.62, .6, .58]));
  if (deep < low) m.add(tube([at(deep), at(low)], [r * 1.2, r * 1.1], sides, WHITE, BARK), { skin: 'log', size: FINE, tint: () => [.2, .3, .22] });
}
const pole = (m: Maker, a: V3, b: V3, r: number, row: number) => m.add(soaked(tube([a, b], [r, r * .9], 5, WHITE, BARK), 5, r, row), wet);

type Stand = [x: number, z: number, r: number];
const BENTS = [2.7, 5.6, 8.5, 11.4, 14.3, 17.2, 20.1], RUN = JETTY.long - JETTY.head, EDGE = JETTY.half + .17, HEAD_EDGE = JETTY.broad + .17;
// The piles of the head: those to the north are the mooring posts, and none stands where the ladder is.
const HEAD_PILES = [[-22.2, -1, .95], [-24.6, -1, .5], [-26.9, -1, 1], [-22.2, 1, .55], [-25.6, 1, .4], [-26.9, 1, .7]] as const;
/** Where the two lamps hang, from the jetty's origin: the middle of each pod. */
export const HARBOUR_LAMPS: readonly V3[] = [[-.75, 3.0, -.85], [-26.4, 3.3, 1.75]];

function jetty(stands: Stand[]): Model {
  const m = model(), roll = dice(1000), planks = sheet(), under = sheet();
  const grey = (): V3 => roll() < .12 ? [1, .9, .76] : dim([.8, .79, .8], .78 + .34 * roll());
  // The boards of the ramp and the run lie across, some of them too long; those of the head along it.
  for (let out = -.15, n = 0; out < RUN - .01; n++) {
    const want = .22 + .12 * roll(), wide = RUN - out < want + .14 ? RUN - out : want, tight = out < .6 || out > RUN - .5 || BENTS.some(b => abs(out + wide / 2 - b) < .34);
    const over = () => tight ? 0 : roll() < .14 ? .26 + .2 * roll() : .02 + .1 * roll(), south = over(), north = over();
    board(planks, [-(out + wide / 2), 0, (south - north) / 2], ALONG, 2 * JETTY.half + south + north, wide - .012, .065, 1010 + n, grey(), x => surface(-x));
    out += wide;
  }
  for (let z = -JETTY.broad - .04, n = 0; z < JETTY.broad + .03; n++) {
    const want = .24 + .12 * roll(), wide = JETTY.broad + .04 - z < want + .14 ? JETTY.broad + .04 - z : want, far = .04 + (roll() < .2 ? .3 * roll() : .08 * roll());
    board(planks, [-(RUN + (JETTY.head + far) / 2), 0, z + wide / 2], [1, 0, 0], JETTY.head + far, wide - .012, .065, 1200 + n, grey(), () => JETTY.top);
    z += wide;
  }
  m.add(planks, { how: 'flat', wound: true, skin: 'beam', size: FINE });
  // Under them it is dark.
  for (const [x0, x1, half] of [[.1, -JETTY.ramp, 1.05], [-JETTY.ramp, -RUN, 1.05], [-RUN, -JETTY.long, JETTY.broad - .05]] as const)
    quad(under, [x0, surface(-x0) - .072, -half], [x1, surface(-x1) - .072, -half], [x0, surface(-x0) - .072, half], [x1, surface(-x1) - .072, half], [x0, 9, 0], [[0, 0], [1, 0], [0, 1], [1, 1]], [.2, .19, .19]);
  m.add(under, { how: 'flat', wound: true, skin: 'beam', size: FINE });

  // Two timbers carry the boards from the sand to the head, on a beam across every pair of piles; where the water is
  // deep the piles are braced against each other, crosswise and along.
  for (const z of [-.8, .8]) timber(m, [-.2, JETTY.ramp, ...BENTS.slice(1), RUN + .15].map((out): V3 => [-out, surface(out) - .17, z]), .16, .2, hewn(), UP, 0, z > 0 ? 1 : 2);
  for (const [i, out] of [.25, ...BENTS].entries()) {
    const top = surface(out);
    for (const s of [-1, 1]) {
      pile(m, -out, s * EDGE, top + (i ? .2 + .6 * roll() : .45 + .2 * roll()), i ? .13 + .03 * roll() : .11, 1100 + i * 2 + s);
      stands.push([-out, round(s * EDGE * 100) / 100, .2]);
    }
    if (!i) continue;
    timber(m, [[-out + .21, top - .37, -EDGE - .28], [-out + .21, top - .37, EDGE + .28]], .17, .2, hewn(), UP, 3, 20 + i);
    if (bed(-out, 0) > -.15) continue;
    const low = max(bed(-out, 0) + .3, -.9);
    for (const s of [-1, 1]) pole(m, [-out - .2, top - .5, s * EDGE], [-out - .2, low, -s * EDGE], .055, 1150 + i * 2 + s);
    if (i > 4) for (const s of [-1, 1]) pole(m, [-out + .1, top - .55, s * (EDGE + .16)], [-(BENTS[i] ?? RUN + .2) - .1, -.9, s * (EDGE + .16)], .05, 1170 + i * 2 + s);
  }
  // The head: boards on joists on two long beams, piles around it, and the ladder on its south side.
  for (const [i, x] of [-22.1, -23.3, -24.5, -25.7, -26.88].entries()) timber(m, [[x, JETTY.top - .17, -JETTY.broad - .12], [x, JETTY.top - .17, JETTY.broad + .12]], .16, .2, hewn(), UP, 3, 40 + i);
  for (const z of [-1.9, 1.9]) timber(m, [[-RUN + .2, JETTY.top - .37, z], [-JETTY.long - .2, JETTY.top - .37, z]], .18, .2, hewn(), UP, 3, z > 0 ? 50 : 51);
  for (const [i, [x, s, over]] of HEAD_PILES.entries()) {
    pile(m, x, s * HEAD_EDGE, JETTY.top + over, .15 + .025 * roll(), 1300 + i);
    stands.push([x, round(s * HEAD_EDGE * 100) / 100, .22]);
  }
  for (const x of [-24.6, -26.9]) pile(m, x, 0, JETTY.top - .28, .14, 1320 + round(x));
  for (const s of [-1, 1]) pole(m, [-JETTY.long - .12, JETTY.top - .5, s * HEAD_EDGE], [-JETTY.long - .12, -.9, -s * HEAD_EDGE], .06, 1330 + s);
  pole(m, [-22.3, JETTY.top - .5, HEAD_EDGE + .17], [-25.5, -.9, HEAD_EDGE + .17], .055, 1340);
  for (const s of [-1, 1]) m.add(soaked(tube([[-JETTY.ladder + s * .27, -.9, JETTY.broad + .2], [-JETTY.ladder + s * .27, 1.2, JETTY.broad + .2], [-JETTY.ladder + s * .27, 1.72, JETTY.broad + .08]], [.05, .045, .04], 5, WHITE, BARK), 5, .045, 1350 + s), wet);
  for (let y = -.72, n = 0; y < 1; y += .29, n++) pole(m, [-JETTY.ladder - .36, y + .02 * (n % 2), JETTY.broad + .2], [-JETTY.ladder + .36, y, JETTY.broad + .2], .032, 1360 + n);

  // Two bent poles for the lamps: one where the ramp leaves the sand, one at the far corner of the head.
  const bent: Look = { skin: 'beam', size: FINE, tint: weathered };
  for (const [foot, tip] of [[[-.2, .1, -EDGE - .2], plus(HARBOUR_LAMPS[0]!, [0, .36, 0])], [[-27.07, .2, HEAD_EDGE + .2], plus(HARBOUR_LAMPS[1]!, [0, .36, 0])]] as const)
    m.add(tube(Array.from({ length: 9 }, (_, i): V3 => { const k = i / 8, over = k ** 3.2; return [mix(foot[0], tip[0], over), mix(foot[1], tip[1] + .12, sin(k * PI / 2) ** .9) - .12 * over, mix(foot[2], tip[2], over)]; }), u => mix(.06, .018, u), 5, WHITE, BARK), bent);
  for (const [x, y, z] of [[-.21, .78, -EDGE - .09], [-.21, .58, -EDGE - .09], [-27.0, 1.5, HEAD_EDGE + .09], [-27.0, 1.28, HEAD_EDGE + .09]] as const) m.add(lathe([[.2, -.03], [.215, 0], [.2, .03]], 6, WHITE, CLOTH, p => [p[0] * .72 + x, p[1] + y, p[2] * 1.05 + z]), cord());
  stands.push([-.2, round(-(EDGE + .2) * 100) / 100, .12], [-27.07, round((HEAD_EDGE + .2) * 100) / 100, .12]);
  return m.finish();
}

// What lies about. Each thing is made around its own foot and then set in its place.
// A creel: a pot woven of withies with a funnel for a mouth, and a rope to haul it by.
function creel(): Model {
  const m = model();
  m.add(lathe([[.17, 0], [.25, .08], [.26, .3], [.2, .42], [.11, .47]], 9, WHITE, BARK), { skin: 'wicker', fit: [0, .3, 3, 1], tint: () => [.78, .76, .72] });
  m.add(lathe([[0, .3], [.05, .34], [.11, .47]], 9, [.2, .17, .14], BARK), { from: [0, -1, 0] });
  m.add(tube([-1, -.5, 0, .5, 1].map((k): V3 => [.2 * k, .42 + .16 * cos(k * PI / 2), .02 * k]), [.013, .013, .013, .013, .013], 3, WHITE, CLOTH), cord());
  return m.finish();
}
// A crate of sawn boards with a batten down each corner of its front and back.
function crate(tint: V3): Model {
  const m = model();
  m.add(slab(0, .02, 0, .62, .34, .44), sawnWood(tint));
  for (const x of [-.28, .28]) for (const z of [-.225, .225]) m.add(slab(x, 0, z, .07, .38, .025), sawnWood(dim(tint, .85)));
  for (const z of [-.14, .14]) m.add(slab(0, .36, z, .66, .025, .2), sawnWood(dim(tint, 1.1)));
  return m.finish();
}
// A pail with a rope for a handle.
function pail(): Model {
  const m = model();
  m.add(lathe([[.11, 0], [.14, .26]], 7, WHITE, BARK), { skin: 'plank', size: FINE, tint: () => [.8, .78, .74] });
  m.add(lathe([[0, .04], [.115, .04]], 7, [.3, .27, .24], BARK), { from: [0, -1, 0] });
  m.add(lathe([[.133, .17], [.14, .2]], 7, WHITE, [0, 0, 0, .8]), metal(IRON));
  m.add(tube([-1, -.5, 0, .5, 1].map((k): V3 => [.13 * k, .25 + .1 * cos(k * PI / 2) - .1 * (1 - abs(k)) * 0, .05 * (1 - abs(k))]), [.01, .01, .01, .01, .01], 3, WHITE, CLOTH), cord());
  return m.finish();
}
// A stone with a hole through it and a rope in the hole: what holds a small boat.
function killick(): Model {
  const m = model();
  m.add(place(block(1401, [.2, .13, .17], 2, .04, .3), put(0, .12, 0)), rocky(2, -1, 'stone', FINE * 1.3));
  m.add(tube([[0, .25, 0], [.05, .34, .03], [.16, .27, .06], [.3, .02, .1], [.52, .02, .02]], [.018, .018, .018, .018, .018], 3, WHITE, CLOTH), cord());
  return m.finish();
}
// A fender: old rope plaited into a bolster, hung over the side.
function fender(): Model {
  const m = model();
  m.add(ball([0, -.42, 0], [.11, .26, .11], 4, 6, WHITE, CLOTH), { skin: 'rope', size: FINE * .5, tint: () => [.7, .64, .55] });
  m.add(tube([[0, 0, .1], [0, -.18, 0]], [.014, .014], 3, WHITE, CLOTH), cord());
  return m.finish();
}
// An oar, lying along z with its blade at the far end.
function oar(long: number): Part[] {
  return [tube([[0, 0, 0], [0, 0, long * .7], [0, 0, long]], [.022, .024, .018], 4, WHITE, BARK), ball([0, 0, long * .85], [.075, .013, long * .17], 3, 5, WHITE, BARK)];
}
const oarOn = (m: Maker, to: T.Matrix4, long = 2.7) => { const [shaft, blade] = oar(long); m.add(place(shaft!, to), stick([.85, .8, .72])); m.add(place(blade!, to), stick([.9, .84, .74])); };
// A rail on two pairs of crossed poles, along x: `net` hangs a net over it to dry, with its floats along one hem.
function rack(long: number, high: number, net: boolean): Model {
  const m = model(), grey = stick();
  for (const s of [-1, 1]) for (const k of [-1, 1]) m.add(tube([[s * long / 2 + k * .08, -.15, k * .55], [s * long / 2 - k * .03, high + .22, -k * .09]], [.045, .035], 5, WHITE, BARK), grey);
  m.add(tube([[-long / 2 - .3, high, 0], [0, high - .03, 0], [long / 2 + .3, high, 0]], [.04, .04, .035], 5, WHITE, BARK), grey);
  for (const s of [-1, 1]) m.add(lathe([[.075, -.03], [.09, 0], [.075, .03]], 5, WHITE, CLOTH, p => [p[0] + s * long / 2, p[1] + high + .02, p[2]]), cord());
  if (!net) return m.finish();
  const wide = long - .5, hang = (u: number) => abs(2 * u - 1);
  m.add(skin((u, v) => { const down = hang(u), side = u < .5 ? -1 : 1; return [(v - .5) * wide * (1 + .12 * down), high + .045 - (high - .3 - .2 * hash(round(v * 6), side, 1411)) * down ** 1.2, side * (.03 + .34 * down + .05 * sin(v * 9) * down)]; }, 6, 6, WHITE, u => [.3 * hang(u) ** 2, .3, 0, .1], false),
    { how: 'round', out: p => [0, .3, p[2] > 0 ? 1 : -1], keep: .3, skin: 'net', size: SKIN * .012 });
  for (let i = 0; i <= 6; i++) m.add(ball([(i / 6 - .5) * wide * 1.12, .34 + .2 * hash(i, -1, 1411), -.4 - .05 * sin(i * 9 / 6)], .055, 2, 5, [.85, .62, .36], CLOTH));
  return m.finish();
}
// The round boat for one: hides sewn over a frame of withies. It lies upturned.
function skinBoat(): Model {
  const m = model();
  m.add(lathe([[.66, 0], [.7, .12], [.6, .3], [.36, .43], [0, .48]], 10, WHITE, [0, .05, 0, .5], p => [p[0] * 1.12, p[1], p[2]]), { skin: 'hide', size: FINE * .68, tint: () => [.78, .7, .62] });
  m.add(tube(Array.from({ length: 11 }, (_, i): V3 => [.74 * cos(i * PI / 5), .01, .66 * sin(i * PI / 5)]), () => .032, 4, WHITE, BARK), stick([.9, .85, .75]));
  m.add(lathe([[0, .03], [.7, .03]], 10, [.16, .13, .11], BARK, p => [p[0] * 1.05, p[1], p[2] * .94]), { from: [0, 1, 0] });
  return m.finish();
}
// A trunk to lay something on.
function trestle(long: number): Model {
  const m = model(), log = tube([[0, .13, -long / 2], [0, .14, long / 2]], [.13, .12], 6, WHITE, BARK);
  m.add(log, { skin: 'log', size: FINE });
  m.add(sawn(log.p.slice(0, 6), [0, .13, -long / 2]), END([0, .13, 0]));
  m.add(sawn(log.p.slice(-7, -1), [0, .14, long / 2]), END([0, .13, 0]));
  return m.finish();
}

function gear(stands: Stand[]): Model {
  const all: Model[] = [], m = model(), top = JETTY.top;
  const set = (g: Model, to: T.Matrix4, bump = 0, ...more: (readonly [number, number])[]) => {
    all.push(g.clone().applyMatrix4(to));
    for (const [x, z] of bump ? [[0, 0] as const, ...more] : []) { const p = new T.Vector3(x, 0, z).applyMatrix4(to); stands.push([round(p.x * 100) / 100, round(p.z * 100) / 100, round(bump * 100) / 100]); }
  };
  // On the boards, all of it to the south, so the way along them and the berth stay free: creels, the crates and a
  // barrel where the head begins, rope, a pail and a killick at its end.
  const pot1 = creel();
  set(pot1, put(-8.15, top, .8, 0, .4, 0), .28);
  set(pot1, put(-8.78, top, .78, 0, 2, 0), .28);
  set(pot1, put(-8.5, top + .5, .8, PI / 2 - .12, 1.2, 0));
  set(pot1, put(-16.6, top, .82, 0, 1, 0), .28);
  set(barrel(false), put(-22.5, top, 1.92), .36);
  set(crate([.82, .76, .68]), put(-23.28, top, 1.88, 0, .06, 0), .34, [-.16, 0], [.16, 0]);
  set(crate([.7, .68, .66]), put(-23.24, top + .385, 1.86, 0, -.22, 0));
  set(crate([.86, .78, .66]), put(-22.75, top, 1.22, 0, 1.45, 0), .34);
  coil(m, [-26.3, top, 1.5], 1.15);
  set(pail(), put(-25.95, top, 2.02, 0, .7, 0), .16);
  set(killick(), put(-26.55, top, .8, 0, -2.2, 0));
  // The mooring posts with their ropes, and a fender on every pile the boat lies against.
  wound(m, [-22.2, top + .42, -HEAD_EDGE], .16, 4);
  wound(m, [-26.9, top + .5, -HEAD_EDGE], .16, 5);
  const bolster = fender();
  for (const [i, [x]] of HEAD_PILES.slice(0, 3).entries()) set(bolster, put(x + .02, top - .1 + .05 * i, -HEAD_EDGE - .2, 0, i, 0));
  all.push(m.finish());

  // On the sand: to the north of the ramp the net on its rack, with a pair of oars leaned against it; to the south the
  // fish on theirs, and the round boat upturned on two trunks.
  const slope = .06, sand = (x: number) => bed(x, 0) - .02;
  set(rack(3.2, 1.75, true), put(2.6, sand(2.6), -3.5, 0, 0, slope), .14, [-1.6, -.5], [-1.6, .5], [1.6, -.5], [1.6, .5]);
  const oars = model();
  oarOn(oars, put(2.15, sand(2.15) + .02, -2.55, -1.02, .1, 0));
  oarOn(oars, put(2.5, sand(2.5) + .02, -2.6, -1.06, -.06, 0));
  all.push(oars.finish());
  set(rack(2.5, 1.9, false), put(1.9, sand(1.9), 3.4, 0, .25, slope), .14, [-1.25, -.5], [-1.25, .5], [1.25, -.5], [1.25, .5]);
  const fish = bundle(4), rail = (k: number): [number, number] => { const p = new T.Vector3(k, 1.86, 0).applyMatrix4(put(1.9, sand(1.9), 3.4, 0, .25, slope)); return [p.x, p.z]; };
  for (const [i, k] of [-.95, -.55, -.12, .3, .72, 1.02].entries()) { const [x, z] = rail(k); set(fish, put(x, sand(1.9) + 1.83 + slope * (x - 1.9), z, 0, .25 + (i % 2 ? .3 : -.2), 0, 1.6)); }
  set(trestle(1.5), put(5.1, sand(5.1) - .02, 2.5, 0, .2, 0));
  set(trestle(1.4), put(6.1, sand(6.1) - .05, 2.9, 0, .1, 0));
  set(skinBoat(), put(5.6, sand(5.6) + .2, 2.72, .05, .5, -.1), .8);
  const paddle = model();
  oarOn(paddle, put(5, sand(5) + .02, 1.9, -.5, .64, 0), 1.5);
  all.push(paddle.finish());
  set(creel(), put(.9, sand(.9) - .02, 2.2, 0, 2.6, 0), .28);
  return merge(all);
}

function lamps(): Model {
  const m = model();
  for (const at of HARBOUR_LAMPS) pod(m, plus(at, [0, .36, 0]), .1, 1.25);
  return m.finish();
}

export function growHarbour(): Harbour {
  const stands: Stand[] = [];
  return { jetty: jetty(stands), gear: gear(stands), lamps: lamps(), stands };
}

// The boat. Its hull is a pod: pointed at both ends, round in the bilge, widest a hand under the gunwale and drawn in
// above that. `reach` is how far toward its bow or stern a place is, 0 to 1.
const FORE = 3.4, AFT = 3.7, TURN = 1.97, FLOOR = -.15, SKIN_IN = -.035;
const reach = (z: number) => min(1, abs(z) / (z < 0 ? FORE : AFT));
const beam = (z: number) => 1.25 * (1 - reach(z) ** (z < 0 ? 2 : 2.3)), sheer = (z: number) => .64 + (z < 0 ? .6 : .46) * reach(z) ** 2.6, keel = (z: number) => -.55 + .7 * reach(z) ** 3.5;
// A place on its planks: at rib `z`, `s` from the keel (0) around the bilge to the gunwale (1), `off` metres out of
// them. The bow leans out over the water as it rises.
function hullAt(z: number, s: number, off = 0, left = false): V3 {
  const at = (s: number): [number, number] => { const a = s * TURN; return [beam(z) * sin(a) ** .8, keel(z) + (sheer(z) - keel(z)) * (1 - cos(a)) / (1 - cos(TURN))]; };
  const [x, y] = at(s), [x0, y0] = at(max(0, s - .01)), [x1, y1] = at(s + .01), l = hypot(x1 - x0, y1 - y0) || 1;
  const px = max(0, x + off * (y1 - y0) / l), py = y - off * (x1 - x0) / l;
  return [left ? -px : px, py, z - (z < 0 ? .3 * reach(z) ** 4 * clamp((py - .1) / 1.1, -.4, 1.4) : 0)];
}
// How far around the bilge the boat's inside is as high as `y`, and how wide it is there.
const girthAt = (z: number, y: number, off = SKIN_IN) => { let lo = 0, hi = 1; for (let i = 0; i < 24; i++) { const mid = (lo + hi) / 2; if (hullAt(z, mid, off)[1] < y) lo = mid; else hi = mid; } return lo; };
const insideAt = (z: number, y: number) => hullAt(z, girthAt(z, y), SKIN_IN)[0];
/**
 * The same lines for the sea's shader: half the boat's width on the outside at a spot in its own frame, at whatever
 * height the water stands there as it heels and pitches; 0 under its keel.
 */
export const HULL_GLSL = /* glsl */`
  float hullAt(vec3 p) {
    bool fore = p.z < 0.0;
    float r = min(abs(p.z) / (fore ? ${FORE.toFixed(2)} : ${AFT.toFixed(2)}), 1.0), keel = -0.55 + 0.7 * pow(r, 3.5), sheer = 0.64 + (fore ? 0.6 : 0.46) * pow(r, 2.6);
    float up = 1.0 - ${(1 - cos(TURN)).toFixed(4)} * clamp((p.y - keel) / (sheer - keel), 0.0, 1.0);
    return 1.25 * (1.0 - pow(r, fore ? 2.0 : 2.3)) * pow(max(1.0 - up * up, 0.0), 0.4);
  }`;

const STATIONS = Array.from({ length: 21 }, (_, i) => { const u = i / 20; return mix(-FORE, AFT, mix(u, .5 - .5 * cos(PI * u), .45)); });
const STRAKES = [0, .17, .32, .46, .6, .74, .87, 1], WAVES = [32 / N, 52 / N] as const;
const TAR: V3 = [.46, .43, .42], OILED: V3 = [1, .88, .72], WARM: V3 = [1, .9, .76];
// Where things are in it. The mast stands on the floor and leans forward; the sail hangs before it from its tip, around
// an upright line through the post it is made fast to.
const MAST: V3 = [0, FLOOR, .1], TACK: V3 = [0, 1, -1.75], RUDDER: V3 = [0, .95, 3.81], LAMP: V3 = [0, 2.63, 2.96];
// The stern post, from the keel up, and the curl it ends in: [z, y] of its line.
const CURL = { z: 3.2, y: 2.85, r: .7, from: -.6, to: 2 * PI + .9 }, curlAt = (a: number): V3 => { const r = CURL.r * exp(-.2 * (a - CURL.from)); return [0, CURL.y + r * sin(a), CURL.z + r * cos(a)]; };

function hull(): Model {
  const m = model(), planks = sheet(), laps = sheet(), band = sheet(), within = sheet(), boards = sheet(), tops = sheet();
  for (const left of [false, true]) for (let i = 0; i + 1 < STATIONS.length; i++) {
    const z0 = STATIONS[i]!, z1 = STATIONS[i + 1]!, mid = (z0 + z1) / 2, lap = (z: number, j: number) => j ? .024 * min(1, beam(z) / .3) : 0;
    // Seven planks a side, each lapped over the one below: pitch under the water, oil over it, and the sea's waves
    // cut into the uppermost.
    for (let j = 0; j < 7; j++) {
      const s0 = STRAKES[j]!, s1 = STRAKES[j + 1]!, a = hullAt(z0, s0, lap(z0, j), left), b = hullAt(z1, s0, lap(z1, j), left), c = hullAt(z0, s1, 0, left), d = hullAt(z1, s1, 0, left), wood = j < 4 ? TAR : OILED;
      if (j === 6) quad(band, a, b, c, d, [0, .1, mid], [[z0 / 1.41, WAVES[0]], [z1 / 1.41, WAVES[0]], [z0 / 1.41, WAVES[1]], [z1 / 1.41, WAVES[1]]]);
      else shaded(planks, a, b, c, d, [0, .1, mid], [[j * .41, z0], [j * .41, z1], [j * .41 + .28, z0], [j * .41 + .28, z1]], wood, dim(wood, .7));
      if (j > 3) quad(laps, a, b, hullAt(z0, s0, 0, left), hullAt(z1, s0, 0, left), [a[0], a[1] + 1, a[2]], [[0, z0], [0, z1], [.03, z0], [.03, z1]], [.22, .2, .19]);
    }
    // Within: the same planks from the floor up, and the floor's boards between.
    const rows = (z: number) => { const f = girthAt(z, FLOOR); return [f, mix(f, 1, .3), mix(f, 1, .55), mix(f, 1, .8), 1]; }, r0 = rows(z0), r1 = rows(z1);
    for (let k = 0; k < 4; k++) shaded(within, hullAt(z0, r0[k]!, SKIN_IN, left), hullAt(z1, r1[k]!, SKIN_IN, left), hullAt(z0, r0[k + 1]!, SKIN_IN, left), hullAt(z1, r1[k + 1]!, SKIN_IN, left), [left ? -4 : 4, .3, mid], [[k * .3, z0], [k * .3, z1], [k * .3 + .3, z0], [k * .3 + .3, z1]], dim(WARM, .62 + .1 * k), dim(WARM, .72 + .1 * k));
    if (!left) { const edge = (z: number, l: boolean): V3 => { const p = hullAt(z, girthAt(z, FLOOR), SKIN_IN, l); return [p[0], FLOOR, p[2]]; }; quad(boards, edge(z0, true), edge(z0, false), edge(z1, true), edge(z1, false), [0, -3, mid], [[0, 0], [1, 0], [0, 1], [1, 1]], [.92, .84, .72]); }
  }
  m.add(planks, { wound: true, skin: 'beam', size: FINE });
  m.add(laps, { how: 'flat', wound: true, skin: 'beam', size: FINE });
  m.add(band, { how: 'flat', wound: true, skin: 'carving', wrap: 'raw', tint: () => [1.15, 1.05, .95] });
  m.add(within, { wound: true, skin: 'beam', size: FINE });
  m.add(boards, { how: 'flat', wound: true, skin: 'plank', size: FINE, wrap: 'box' });

  // A rail along each gunwale, and the ribs in their rhythm, their heads standing over it.
  const oak = hewn(() => WARM), dark = hewn(() => dim(WARM, .8));
  for (const left of [false, true]) {
    timber(m, STATIONS.map(z => plus(hullAt(z, 1, -.018, left), [0, .012, 0])), .09, .06, oak, UP, 0, left ? 60 : 61);
    for (let z = -2.7, n = 0; z < 2.8; z += .6, n++) {
      const f = girthAt(z, FLOOR);
      timber(m, [...[max(0, f - .05), mix(f, 1, .4), mix(f, 1, .75), 1].map(s => hullAt(z, s, -.07, left)), plus(hullAt(z, 1, -.07, left), [0, .1, 0])], .07, .075, dark, ALONG, 2, 70 + n * 2 + (left ? 1 : 0));
    }
  }
  // The stem rises to a point like a leaf's; the stern post goes on up and curls over the helm, and a vine is cut
  // into it where a hand takes hold.
  const stem = (y: number): V3 => [0, y, -FORE - .3 * (y - .1) / 1.1];
  m.add(tube([[0, keel(-2.6) - .03, -2.6], [0, keel(-3.1) - .04, -3.1], [0, .08, -3.38], stem(.6), stem(1.2), stem(1.55), [0, 1.84, -3.9], [0, 2.0, -4.03], [0, 2.07, -4.14]], [.06, .065, .07, .07, .065, .052, .038, .022, .006], 6, WHITE, BARK, .25), { skin: 'beam', size: FINE, tint: () => dim(WARM, .85) });
  m.add(tube([-2.6, -1.3, 0, 1.3, 2.6, 3.3].map((z): V3 => [0, keel(z) - .04, z]), () => .055, 4, WHITE, BARK), { skin: 'beam', size: FINE, tint: () => TAR });
  const turns = Array.from({ length: 17 }, (_, i) => curlAt(mix(CURL.from + .45, CURL.to, i / 16)));
  m.add(tube([[0, keel(3.3) - .04, 3.3], [0, .12, 3.69], [0, 1.1, 3.73], [0, 1.8, 3.9], curlAt(CURL.from), ...turns], u => mix(.078, .022, u ** 1.3), 6, WHITE, BARK), { skin: 'beam', size: FINE, tint: () => dim(WARM, .85) });
  m.add(ball(turns.at(-1)!, .042, 2, 5, WHITE, BARK), { skin: 'beam', size: FINE, tint: () => dim(WARM, .85) });
  m.add(tube([[0, 1.14, 3.735], [0, 1.76, 3.89]], [.082, .076], 6, WHITE, BARK), { skin: 'carving', fit: [52 / N, 0, 84 / N, 1.6], turned: true, tint: () => [1.15, 1.05, .95] });

  // Two thwarts and a beam for the sail's post, a bench in the stern for whoever steers, a deck over the bow.
  const thwart = (z: number, y: number, deep: number, row: number) => { const w = min(insideAt(z - deep / 2, y), insideAt(z + deep / 2, y)) + .03; timber(m, [[-w, y - .025, z], [w, y - .025, z]], deep, .05, oak, UP, 0, row); };
  thwart(0, .32, .3, 90);
  thwart(1.25, .32, .28, 91);
  thwart(TACK[2], .5, .13, 92);
  const deck = (zs: number[], high: (z: number) => number) => {
    const edge = (z: number, left: boolean, drop = 0): V3 => { const p = hullAt(z, girthAt(z, high(z), -.02), -.02, left); return [p[0], high(z) - drop, p[2]]; };
    for (let i = 0; i + 1 < zs.length; i++) quad(tops, edge(zs[i]!, true), edge(zs[i]!, false), edge(zs[i + 1]!, true), edge(zs[i + 1]!, false), [0, -3, 0], [[0, 0], [1, 0], [0, 1], [1, 1]], WARM);
    for (const z of [zs[0]!, zs.at(-1)!]) quad(tops, edge(z, true, .06), edge(z, false, .06), edge(z, true), edge(z, false), [0, high(z) - .03, (zs[0]! + zs.at(-1)!) / 2], [[0, 0], [1, 0], [0, 1], [1, 1]], dim(WARM, .8));
  };
  deck([2.6, 3.05, 3.45], () => .42);
  deck([-3.32, -2.95, -2.5], z => sheer(z) - .12);
  m.add(tops, { how: 'flat', wound: true, skin: 'plank', size: FINE, wrap: 'box' });
  // The post the sail is made fast to, with a cleat for its sheets; a block the mast stands in; a cleat by the helm.
  m.add(tube([[0, FLOOR - .05, TACK[2]], [0, .5, TACK[2]], [0, TACK[1] - .06, TACK[2]]], [.06, .055, .045], 6, WHITE, BARK), { skin: 'beam', size: FINE, tint: () => WARM });
  m.add(slab(0, TACK[1] - .46, TACK[2] + .06, .2, .035, .04), sawnWood(WARM));
  m.add(slab(MAST[0], FLOOR, MAST[2], .3, .09, .3), sawnWood(dim(WARM, .8)));
  for (const s of [-1, 1]) m.add(slab(s * (insideAt(2.1, .62) - .03), sheer(2.1) + .04, 2.1, .035, .04, .2), sawnWood(WARM));

  // What is in it: a coil of rope and a small chest forward, the oars along the thwarts, a blanket on the bench.
  coil(m, [.42, FLOOR, -.95]);
  m.add(slab(-.45, FLOOR, -.62, .5, .27, .32), sawnWood([.8, .74, .66]));
  m.add(slab(-.45, FLOOR + .27, -.62, .53, .06, .35), sawnWood([.86, .8, .7]));
  for (const x of [-.62, -.28]) m.add(slab(x, FLOOR, -.62, .045, .335, .36), metal(IRON));
  for (const [i, x] of [-.86, -.94].entries()) oarOn(m, put(x, .355 + .01 * i, 1.55 - .1 * i, -.045, PI - .095 + .02 * i, 0), 3.1);
  rolled(m, [.12, .51, 3.0], .46, MADDER, CREAM, true);
  return m.finish();
}

// The mast: a grown trunk that leans forward over the sail and ends in a curl of its own, from which the sail hangs
// by its tip; two stays hold it back, each to a rib's head.
function mast(): Model {
  const m = model(), rel = (p: V3): V3 => [p[0] - MAST[0], p[1] - MAST[1], p[2] - MAST[2]], C: V3 = [0, 6.983, -1.621];
  const curl = Array.from({ length: 9 }, (_, i): V3 => { const a = mix(-.45, 4.4, i / 8), r = mix(.19, .1, i / 8); return [0, C[1] + r * sin(a), C[2] + r * cos(a)]; });
  const trunk: V3[] = [[0, FLOOR, .1], [0, 1.6, -.2], [0, 3.6, -.62], [0, 5.4, -1.07], ...curl];
  m.add(tube(trunk.map(rel), [.09, .085, .07, .055, ...curl.map((_, i) => mix(.045, .016, i / 8))], 6, WHITE, BARK), { skin: 'beam', size: FINE, tint: () => WARM });
  m.add(tube(([curl[6]!, [0, TACK[1] + TALL + .1, TACK[2]]] as V3[]).map(rel), [.012, .012], 3, WHITE, CLOTH), cord());
  for (const s of [-1, 1]) {
    const foot = plus(hullAt(1.5, 1, -.07, s < 0), [0, .08, 0]), head: V3 = [0, 6.2, -1.26];
    m.add(tube([head, plus(between(head, foot, .5), [0, -.07, .03]), foot].map(rel), [.012, .012, .012], 3, WHITE, CLOTH), cord(undefined, .1));
    m.add(ball(rel(foot), [.035, .05, .035], 2, 4, WHITE, CLOTH), cord([.8, .74, .62]));
  }
  m.add(lathe([[.075, -.04], [.09, 0], [.075, .04]], 6, WHITE, CLOTH, p => plus(p, rel([0, 6.2, -1.25]))), cord());
  // The rope that hauls the sail open comes down the mast to a cleat on it.
  m.add(tube(([curl[4]!, [0, 5.4, -.99], [0, 3.6, -.53], [0, 1.25, -.03]] as V3[]).map(rel), [.01, .01, .01, .01], 3, WHITE, CLOTH), cord());
  m.add(slab(0, 1.15 - MAST[1], .02 - MAST[2], .035, .2, .04), sawnWood(WARM));
  return m.finish();
}

// The sail is a leaf: a spine up its middle, and from the spine six pairs of curved battens like a leaf's veins, with
// cloth of its own dye between each two. `a` is how far up the spine a vein leaves it, `r` how far out along the vein.
const TALL = 5.6, WIDE = 2.2, VEINS = [0, .17, .34, .51, .68, .85, 1], DYES: readonly V3[] = [[1, 1, 1], [1.08, .84, .68], [.9, .95, .9], [1.12, .78, .6], [1, 1, .82]];
const leech = (a: number): V2 => [WIDE * sin(PI * (.28 + .72 * a)) ** .85, .75 + (TALL - .75) * a ** 1.15];
const wing = (a: number, r: number): V2 => { const [x, y] = leech(a); return [x * r, mix(.8 * TALL * a ** 1.3, y, r ** 1.6)]; };
// How far a place bellies: the wings bend forward from the spine, and the cloth fills between its battens, most at
// its free edge.
const bellies = (a: number, r: number) => { const k = max(0, VEINS.findIndex(v => v > a) - 1), part = a >= 1 ? 0 : (a - VEINS[k]!) / (VEINS[k + 1]! - VEINS[k]!); return .5 * r ** 1.4 + .5 * r ** .7 * sin(PI * part); };
const spar = stick([.95, .85, .7]);
const spine = (m: Maker) => m.add(tube([[0, -.1, 0], [0, 2.8, 0], [0, TALL + .08, 0]], [.05, .042, .026], 5, WHITE, BARK), spar);

function sail(): Model {
  const m = model(), cloth = sheet(), sign = sheet(), lies = (x: number, y: number): V2 => [x / 2.56 + .5, (y - 2.4) / 2.56 + .5];
  for (const side of [1, -1]) for (let k = 0; k < 6; k++) {
    const dye = dim(DYES[(k * 2 + (side > 0 ? 0 : 3)) % DYES.length]!, .9 + .2 * hash(k, side, 811));
    for (let i = 0; i < 3; i++) for (let j = 0; j < 6; j++) {
      const corners = ([[i, j], [i, j + 1], [i + 1, j], [i + 1, j + 1]] as const).map(([ii, jj]) => { const a = mix(VEINS[k]!, VEINS[k + 1]!, ii / 3), r = jj / 6, [x, y] = wing(a, r); return { p: [side * x, y, 0] as V3, t: [bellies(a, r), .7, 0, .15] as Trait, uv: lies(side * x, y) }; });
      const s = corners.every(c => abs(c.p[0]) < 1.27 && c.p[1] > 1.13 && c.p[1] < 3.67) ? sign : cloth, n = s.p.length;
      for (const c of corners) { s.p.push(c.p); s.c.push(dye); s.t.push(c.t); s.uv!.push(c.uv); }
      s.f.push(side > 0 ? [n, n + 1, n + 2] : [n, n + 2, n + 1], side > 0 ? [n + 1, n + 3, n + 2] : [n + 1, n + 2, n + 3]);
    }
  }
  m.add(cloth, { how: 'flat', wound: true, skin: 'sail', wrap: 'raw' });
  m.add(sign, { how: 'flat', wound: true, skin: 'sailSign', wrap: 'raw' });
  spine(m);
  for (const side of [1, -1]) {
    for (const a of VEINS.slice(0, 6)) m.add(tube([0, .25, .5, .75, 1].map((r): V3 => { const [x, y] = wing(a, r); return [side * x, y, 0]; }), [.03, .028, .025, .022, .018], 3, WHITE, u => [.5 * u ** 1.4, 0, 0, .3]), spar);
    // A sheet from the wing's corner down to the cleat on the post.
    const [x, y] = wing(0, 1);
    m.add(tube([[side * x, y, 0], [side * x * .5, y * .4 - .3, .01], [side * .02, -.44, .06]], [.012, .012, .012], 3, WHITE, u => [.5 * (1 - u) ** 2, 0, 0, .2]), cord());
  }
  return m.finish();
}
// Taken in, the leaf is folded along its spine and bound: a long slim roll hanging from the mast.
function furled(): Model {
  const m = model(), fat = (u: number) => [.06, .19, .23, .21, .17, .12, .05][round(u * 6)]!, high = (u: number) => mix(.25, TALL - .25, u);
  m.add(skin((u, v) => { const r = fat(u) * (1 + .22 * (hash(round(v * 7) % 7, round(u * 6), 821) - .5)), a = 2 * PI * v; return [r * cos(a), high(u), r * sin(a)]; }, 6, 7, (_, v) => dim(DYES[round(v * 7) % 2 ? 1 : 0]!, round(v * 7) % 3 ? 1 : .72), [0, .2, 0, .15]), { skin: 'sail', size: SKIN * .02 });
  spine(m);
  for (let k = 0; k < 6; k++) { const a = k * 1.05 + .4, u = .08 + .11 * k, r = (u: number) => fat(round(u * 6) / 6) + .02; m.add(tube([[r(u) * cos(a), high(u), r(u) * sin(a)], [r(u + .3) * cos(a + .2), high(u + .3), r(u + .3) * sin(a + .2)]], [.024, .018], 3, WHITE, BARK), spar); }
  for (const u of [.14, .33, .52, .7, .86]) { const r = fat(round(u * 6) / 6) * .92; m.add(lathe([[r, -.03], [r + .028, 0], [r, .03]], 7, WHITE, CLOTH, p => [p[0], p[1] + high(u), p[2]]), cord()); }
  m.add(tube([[.05, .3, .04], [.09, -.2, .05], [.02, -.44, .06]], [.012, .012, .012], 3, WHITE, CLOTH), cord());
  return m.finish();
}

// The rudder hangs behind the stern post; its tiller is a grown crook that comes around the post to the helm's hand.
function rudder(): Model {
  const m = model(), blade = sheet(), line: V2[] = [[.03, .27], [.15, .27], [.2, -.5], [.5, -1.35], [.42, -1.62], [.1, -1.6], [.03, -1.2]], mid: V2 = [.2, -.9];
  for (const s of [-1, 1]) for (let i = 0; i < line.length; i++) {
    const [z0, y0] = line[i]!, [z1, y1] = line[(i + 1) % line.length]!, n = blade.p.length;
    blade.p.push([s * .02, mid[1], mid[0]], [s * .02, y0, z0], [s * .02, y1, z1]); blade.uv!.push([mid[0], mid[1]], [z0, y0], [z1, y1]);
    for (let k = 0; k < 3; k++) { blade.c.push(y0 + y1 < -1.9 ? TAR : OILED); blade.t.push(BARK); }
    blade.f.push(s > 0 ? [n, n + 2, n + 1] : [n, n + 1, n + 2]);
    if (s > 0) quad(blade, [-.02, y0, z0], [.02, y0, z0], [-.02, y1, z1], [.02, y1, z1], [0, mid[1], mid[0]], [[0, y0], [.04, y0], [0, y1], [.04, y1]], dim(OILED, .7));
  }
  m.add(blade, { how: 'flat', wound: true, skin: 'plank', size: FINE });
  m.add(tube([[0, .22, .08], [.15, .25, -.07], [.12, .23, -.3], [.01, .18, -.62], [0, .1, -1.42]], [.04, .036, .034, .03, .024], 4, WHITE, BARK), { skin: 'beam', size: FINE, tint: () => WARM });
  for (const y of [.12, -.55]) m.add(slab(0, y, .06, .06, .05, .16), metal(IRON));
  return m.finish();
}

// The lantern over the helm: a pod under a hood of bark.
function lantern(): Model {
  const m = model();
  pod(m, [0, 0, 0], .08);
  m.add(lathe([[0, -.05], [.07, -.08], [.125, -.2]], 6, [.5, .4, .3], BARK), { skin: 'beam', size: FINE });
  return m.finish();
}

export function growBoat(): Boat {
  return {
    hull: hull(), mast: mast(), sail: sail(), furled: furled(), rudder: rudder(), lamp: lantern(),
    joints: { mast: [...MAST], sail: [...TACK], rudder: [...RUDDER], lamp: [...LAMP] },
    seats: [[0, FLOOR, 2.2], [.5, .32, 0], [-.45, .32, 1.25], [.45, .32, 1.25]],
  };
}
