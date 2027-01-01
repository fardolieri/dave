// The heads of GLOAM's wayfarers: a face cut in few planes, as from wood, with a brow that shades its eyes; hair, and a
// beard for those who wear one; and what they wear over it: each of them has an outline of their own, by which friends
// know one another from afar. There are a handful of them, and each friend's is always the same.
//
// Everything is in metres around the neck's joint, the face toward -z, and in rows from the hat down to the throat.

import { hash, mix, smooth } from '../core/gloam';
import { BRASS, CLOTH, COPPER, FINE, HAT, IRON, MADDER, METAL, STRAP, WHITE, ball, between, box, place, clamp, dim, field, high, ink, lathe, less, metal, model, plus, put, skin, times, tube, type Look, type Maker, type Part, type Trait, type V2, type V3 } from './gloammodels';
import { blend, dot as spot, grain, grains, ink as pot, steps, type Ink } from './gloamskins';
import { SKIN, type Model, type Painter } from './gloamtypes';

const { PI, abs, atan2, cos, floor, max, min, round, sin } = Math;

// The skin the head wears: a face unrolled in its lower rows, `AROUND` texels for the whole way around, of `TEXEL`
// metres each; and above `HAIR` strands of hair, pale, that a tint colours.
const AROUND = 96, TEXEL = .0062, LOW = -.085, HAIR = 64;
const onFace = (p: V3): V2 => [(AROUND / 2 + atan2(p[0], .004 - p[2]) / PI * AROUND / 2) / SKIN, (p[1] - LOW) / TEXEL / SKIN];

// One half of a face from the middle outward, seven columns: the middle, beside the nose, under the eye, the cheek, before
// the ear, behind it, and the middle of the back. The other half is its mirror image.
const FACE: readonly (readonly V3[])[] = [
  /* hat  */ [[0, .212, -.084], [.018, .212, -.083], [.042, .21, -.074], [.062, .208, -.05], [.073, .205, -.01], [.064, .205, .06], [0, .205, .098]],
  /* brow */ [[0, .176, -.097], [.018, .176, -.097], [.042, .176, -.088], [.063, .174, -.062], [.076, .17, -.01], [.067, .17, .062], [0, .17, .102]],
  /* ridge*/ [[0, .151, -.105], [.017, .15, -.109], [.04, .155, -.106], [.064, .149, -.08], [.077, .148, -.015], [.068, .14, .058], [0, .14, .098]],
  /* eye  */ [[0, .137, -.098], [.013, .138, -.089], [.036, .141, -.083], [.06, .138, -.067], [.076, .135, -.015], [.067, .12, .052], [0, .115, .088]],
  /* lid  */ [[0, .122, -.109], [.012, .121, -.092], [.036, .121, -.087], [.062, .122, -.07], [.076, .118, -.015], [.065, .1, .045], [0, .09, .075]],
  /* cheek*/ [[0, .107, -.12], [.013, .106, -.099], [.038, .105, -.096], [.065, .109, -.068], [.075, .1, -.014], [.06, .08, .038], [0, .065, .064]],
  /* nose */ [[0, .093, -.132], [.019, .089, -.104], [.04, .086, -.093], [.061, .088, -.061], [.071, .08, -.012], [.056, .06, .034], [0, .045, .06]],
  /* lip  */ [[0, .076, -.107], [.014, .074, -.106], [.036, .07, -.091], [.057, .068, -.056], [.067, .06, -.01], [.054, .04, .032], [0, .03, .058]],
  /* mouth*/ [[0, .061, -.1], [.014, .061, -.098], [.032, .058, -.09], [.053, .052, -.054], [.063, .042, -.008], [.053, .02, .032], [0, .015, .058]],
  /* under*/ [[0, .054, -.106], [.014, .053, -.104], [.031, .05, -.089], [.051, .044, -.056], [.061, .034, -.007], [.0525, .013, .032], [0, .01, .058]],
  /* fold */ [[0, .042, -.099], [.014, .041, -.098], [.03, .037, -.088], [.048, .034, -.057], [.058, .024, -.006], [.052, .006, .032], [0, .005, .058]],
  /* chin */ [[0, .02, -.107], [.016, .019, -.104], [.028, .018, -.087], [.042, .015, -.057], [.055, .01, -.003], [.052, -.008, .033], [0, -.008, .058]],
  /* under*/ [[0, 0, -.09], [.013, .001, -.087], [.024, .003, -.071], [.038, .005, -.047], [.051, -.001, .002], [.05, -.014, .034], [0, -.014, .058]],
  /* neck */ [[0, -.012, -.046], [.016, -.013, -.044], [.031, -.014, -.035], [.044, -.015, -.018], [.053, -.018, .006], [.047, -.022, .038], [0, -.022, .057]],
  /* hem  */ [[0, -.08, -.052], [.017, -.08, -.05], [.033, -.08, -.04], [.046, -.08, -.02], [.055, -.08, .006], [.049, -.08, .04], [0, -.08, .06]],
];
/** A hard face has more brow, nose and jaw, a soft one a narrow chin, full lips and large eyes: 1 is as written, 0 soft. */
const shaped = (row: number, col: number, hard: number): V3 => {
  let [x, y, z] = FACE[row]![col]!;
  const soft = 1 - hard;
  if (row === 2 && col < 4) { z += .007 * soft; y += .003 * soft; }
  if (row === 3 && col > 0 && col < 4) { y += .002 * soft; z -= .002 * soft; }
  if (row === 4 && col > 0 && col < 4) y -= .003 * soft;
  if (row === 5 && col < 2) { z += (col ? .002 : .011) * soft; y += .004 * soft; x *= 1 - .2 * soft; }
  if (row === 6 && col < 2) { z += (col ? .004 : .013) * soft; y += (col ? .005 : .01) * soft; x *= 1 - .3 * soft; }
  if (row === 7 && col < 2) { z += .001 * soft; y += .007 * soft; }
  if (row === 8 && col < 3) { z -= .004 * soft; y += (col === 2 ? .007 : .004) * soft; }
  if (row === 9 && col < 2) { z -= .001 * soft; y += .003 * soft; }
  if (row > 5 && row < 14 && col > 1 && col < 6) x *= 1 - soft * (.04 + .24 * smooth(5, 12, row));
  if (row === 11 && col < 2) { z += .004 * soft; x *= 1 - .25 * soft; }
  return [x, y, z];
};
function face(hard: number): Part {
  const part: Part = { p: [], c: [], t: [], f: [], uv: [] }, cols = 7, wide = 2 * cols - 1;
  for (let row = 0; row < FACE.length; row++) for (let k = 0; k < wide; k++) {
    const side = k < cols ? -1 : 1, col = abs(k - cols + 1), p = shaped(row, col, hard), q = FACE[row]![col]!, at: V3 = [p[0] * side, p[1], p[2]], uv = onFace([q[0] * side, q[1], q[2]]);
    part.p.push(at); part.c.push(WHITE); part.t.push([0, .12, 0, .2]);
    part.uv!.push(k === 0 ? [0, uv[1]] : k === wide - 1 ? [AROUND / SKIN, uv[1]] : uv);
  }
  for (let row = 0; row < FACE.length - 1; row++) for (let k = 0; k < wide - 1; k++) {
    // Each square is cut along the line from the nose out and down, the same on either side.
    const a = row * wide + k, b = a + 1, c = a + wide, d = c + 1;
    if (k < cols - 1) part.f.push([a, b, c], [b, d, c]); else part.f.push([a, b, d], [a, d, c]);
  }
  return part;
}

/** The lids of one of them when they are shut, drawn over the eyes: skin from under the brow, and the lashes along its foot. */
export function growLids(kind: number): Model {
  const who = PEOPLE[kind % PEOPLE.length]!, lids = model(), look = { how: 'smooth', skin: 'face', wrap: 'raw', tint: () => who.skin } satisfies Look;
  // A strip across the eye, from `top` to `foot` of the way from the brow's ridge to the lower lid, and how high on the skin it reads.
  const strip = (side: number, top: number, foot: number, high: (k: number) => number): Part => {
    const part: Part = { p: [], c: [], t: [], f: [], uv: [] }, rows = 3, cols = 3;
    for (let row = 0; row <= rows; row++) for (let col = 1; col <= cols; col++) {
      const k = mix(top, foot, row / rows), [x, y, z] = between(shaped(3, col, who.hard), shaped(4, col, who.hard), k);
      part.p.push([x * side, y, z - .003 - .002 * sin(PI * clamp(k, 0, 1))]); part.c.push(WHITE); part.t.push([0, .12, 0, .2]);
      part.uv!.push([(AROUND / 2 + 1.5 + 2 * col) / SKIN, (high(row / rows) - LOW) / TEXEL / SKIN]);
    }
    for (let row = 0; row < rows; row++) for (let col = 0; col < cols - 1; col++) {
      const a = row * cols + col, b = a + 1, c = a + cols, d = c + 1;
      if (side > 0) part.f.push([a, b, c], [b, d, c]); else part.f.push([a, c, b], [b, c, d]);
    }
    return part;
  };
  const lashes = LOW + (floor((.126 - LOW) / TEXEL) + 2.5) * TEXEL;
  for (const side of [1, -1]) {
    lids.add(strip(side, -.25, .8, k => mix(.168, .152, k)), look);
    lids.add(strip(side, .74, .98, () => lashes), look);
  }
  return grown(lids);
}

/** Paints the skin both wear, face and hair. */
export const paintFace: Painter = (px) => {
  const skins = [pot(0x7d4f43), pot(0x9c6852), pot(0xb78063), pot(0xcb9672), pot(0xdcae88)], blood = pot(0xb9604c);
  const strands = field((x, y) => .3 + .4 * grain(x, y, 42, 861, 3) + .3 * grain(x, y, 64, 862, 7) + (y % 32 < 2 ? -.1 : 0));
  const hair = [pot(0x5c5650), pot(0x86807a), pot(0xaaa49c), pot(0xcbc6be), pot(0xe8e4dc)];
  for (let y = 0; y < SKIN; y++) for (let x = 0; x < SKIN; x++) {
    if (y >= HAIR) { spot(px, x, y, steps(hair, high(strands, x, y) + .35 * (high(strands, x, y) - high(strands, x - 1, y)))); continue; }
    // Where on the head this is: how far around from the middle of the face, in texels, and how high, in metres.
    const side = abs(x + .5 - AROUND / 2), up = LOW + (y + .5) * TEXEL, near = (at: number, far: number) => smooth(far, 0, abs(up - at));
    let t = .6 + .12 * (grains(x, y, 7, 451, 2) - .5);
    // Light on the brow, the bridge of the nose and the cheekbones; shade in the eyes, beside the nose, under lip and jaw.
    t += .16 * near(.158, .016) * smooth(13, 8, side) + .15 * near(.104, .012) * smooth(4, 7, side) * smooth(13, 10, side);
    if (up > .085 && up < .15 && side < 1) t += .16;
    if (up > .08 && up < .13 && side > 1 && side < 3) t -= .14;
    t -= .3 * near(.137, .013) * smooth(1, 3, side) * smooth(11, 8, side);
    // The fold from the nose past the corner of the mouth, and what lies under lip and chin.
    if (up > .045 && up < .088) { const at = 3.2 + (.088 - up) * 70; if (abs(side - at) < .7) t -= .14; }
    t -= .16 * near(.045, .006) * smooth(5, 2, side) + .3 * smooth(.012, -.01, up) + .12 * smooth(10, 20, side);
    let c: Ink = steps(skins, t);
    c = blend(c, blood, .3 * near(.1, .018) * smooth(4, 6, side) * smooth(12, 9, side) + .3 * near(.092, .012) * smooth(3, 1, side));
    if (side < 4 && abs(up - .0612) < TEXEL / 2) c = pot(0x6b352e);
    else if (side < 3 && abs(up - .0612) < 1.5 * TEXEL) c = blend(c, blood, .5);
    spot(px, x, y, c, .98 + .04 * hash(x, y, 455));
  }
  // The eyes: a dark lid over them, the white, the iris, and one pale texel where the sky is in it.
  const low = floor((.126 - LOW) / TEXEL);
  for (const left of [false, true]) {
    const put = (n: number, y: number, c: Ink) => spot(px, left ? AROUND / 2 - 1 - n : AROUND / 2 + n, low + y, c);
    for (let n = 3; n <= 8; n++) { put(n, 2, pot(0x2b1a17)); if (n < 8) put(n, -1, blend(skins[1]!, blood, .3)); }
    for (let y = 0; y < 2; y++) { for (let n = 3; n <= 7; n++) put(n, y, pot(y ? 0xa39b92 : 0xcfc7bb)); put(5, y, pot(0x1c2326)); put(left ? 4 : 6, y, pot(y ? 0x1c2326 : 0x3d5a66)); put(8, y, skins[0]!); }
    put(left ? 5 : 5, 1, pot(0xf4f1e8));
  }
};

// Hair is laid in locks: a flat tube along a path, its strands along it, that comes to a point.
// Its end is free (`trait.x`): it stays with the chest as the head turns, and swings.
const hairy = (from: number, to: number, most = 1) => (_u: number, _v: number, p: V3): Trait => [most * smooth(from, to, p[1]), .1, 0, .25];
const HAIR_FREE = hairy(.06, -.1), BEARD_FREE = hairy(.02, -.2), PLAIT_FREE = hairy(.1, -.06);
const combed = (part: Part, from = 0): Part => {
  const long = max(...part.uv!.map(([, v]) => v)), most = (SKIN - HAIR - 2) * TEXEL, k = min(1, most / long);
  part.uv = part.uv!.map(([u, v]) => [(from + u / TEXEL * .8) / SKIN, (HAIR + 1 + v * k / TEXEL) / SKIN]);
  return part;
};
const lock = (path: V3[], wide: number[], flat = .45, from = 0, sides = 5, free = HAIR_FREE) => combed(tube(path, wide, sides, WHITE, free, flat), from);
const both = (path: readonly V3[]): V3[][] => [path.slice(), path.map(([x, y, z]): V3 => [-x, y, z])];

type Person = {
  /** From the shape of a soft face to that of a hard one, and what the skin and the hair are tinted. */
  hard: number; skin: V3; hair: V3;
  /** What sheep their tunic is from: nobody dyed it. */
  wool: V3;
  /** A wide hat, a hood, a cap of wool or one edged with fur, a helmet; or bare, with a band around it or the hair in a knot. */
  wears: 'hat' | 'hood' | 'cap' | 'furs' | 'helm' | 'band' | 'knot';
  /** How far down the hair hangs behind, in metres under the hat. */
  hangs: number;
  /** A beard: how long under the chin, how wide, and a braid at its end so many beads long. */
  beard?: { long: number; wide?: number; braid?: number };
  lip?: number;
  /** Two braids from behind the ears. */
  plaits?: number;
};
export const PEOPLE: readonly Person[] = [
  { wears: 'knot', wool: ink(0xb8a488), hard: 1, skin: [1, .95, .92], hair: ink(0xa5522c), hangs: .27, beard: { long: .1, braid: 5 }, lip: 1 },
  { wears: 'band', wool: ink(0xd6cbb2), hard: .1, skin: [1.08, 1, .96], hair: ink(0xd9ab62), hangs: .31, plaits: 9 },
  { wears: 'cap', wool: ink(0x8d7a64), hard: .9, skin: [.62, .5, .44], hair: ink(0x3a2c28), hangs: .12, beard: { long: .05 }, lip: .8 },
  { wears: 'hat', wool: ink(0x7d8288), hard: .8, skin: [1, .93, .9], hair: ink(0xb9b4ac), hangs: .32, beard: { long: .2, wide: 1.1 }, lip: 1.2 },
  { wears: 'hood', wool: ink(0x9a7a58), hard: .2, skin: [.8, .7, .62], hair: ink(0x3d2a24), hangs: .35 },
  { wears: 'helm', wool: ink(0xa9a294), hard: .8, skin: [1.04, .97, .93], hair: ink(0xc79350), hangs: .22, beard: { long: .07, wide: 1.05 }, lip: 1 },
  { wears: 'furs', wool: ink(0xc4ad86), hard: 0, skin: [1.05, .95, .9], hair: ink(0x8f3f22), hangs: .26, plaits: 7 },
  { wears: 'hat', wool: ink(0x6f6259), hard: 1, skin: [.9, .8, .74], hair: ink(0x5a3f2e), hangs: .15, lip: 1.5 },
];

// A braid along a path: one bead of hair after another, each leaning the other way, thinner toward the ring that ends it.
function braid(m: Maker, look: Look, path: readonly V3[], beads: number, thick: number, free: typeof HAIR_FREE) {
  const along = (k: number): V3 => { const q = clamp(k) * (path.length - 1), i = min(path.length - 2, floor(q)); return between(path[i]!, path[i + 1]!, q - i); };
  for (let n = 0; n < beads; n++) {
    const r = thick * (1 - .4 * n / beads), lean = n % 2 ? 1 : -1, c = along((n + .5) / (beads + 2)), step = less(along((n + 1.5) / (beads + 2)), c), far = 1.35 * max(r, .5 * Math.hypot(...step));
    m.add(combed(ball([c[0] + lean * r * .25, c[1], c[2]], [r, far, r * .9], 4, 6, WHITE, free, q => [q[0] + lean * .5 * q[1], q[1], q[2] + q[1] * step[2] / step[1] * far / r]), 9 * n), look);
  }
  const at = along((beads + .2) / (beads + 2)), end = along(1), r = thick * .6;
  m.add(tube([plus(at, [0, .007, 0]), plus(at, [0, -.007, 0])], [r, r], 6, WHITE, free), metal(BRASS));
  m.add(lock([at, between(at, end, .5), plus(end, [0, -.012, 0])], [r * .8, r * 1.15, .001], .2, 0, 5, free), look);
}

export function growHead(kind: number): Model {
  const who = PEOPLE[kind % PEOPLE.length]!, head = model(), worn = { how: 'smooth', crease: .75, skin: 'face', wrap: 'raw', tint: () => who.hair } satisfies Look;
  head.add(face(who.hard), { how: 'smooth', crease: .62, from: [0, .1, 0], skin: 'face', wrap: 'raw', tint: () => who.skin });
  for (const side of [1, -1]) {
    const ear = ball([.08 * side, .122, .004], [.011, .03, .02], 4, 6, WHITE, [0, .25, 0, .2], p => [p[0] + side * .35 * p[2], p[1], p[2] * (1 - .35 * smooth(.2, -1, p[1]))]);
    ear.uv = ear.p.map(() => [(AROUND / 2 + 16 * side) / SKIN, (.1 - LOW) / TEXEL / SKIN]);
    head.add(ear, { how: 'smooth', skin: 'face', wrap: 'raw', tint: () => who.skin });
  }
  // Brows, as thick as the face is hard.
  const bushy = mix(.55, 1, who.hard), calm = .009 * (1 - who.hard);
  for (const path of both([[.009, .15 + calm, -.109 + .8 * calm], [.022, .157 + calm, -.112 + .8 * calm], [.044, .161 + .6 * calm, -.105 + .8 * calm], [.066, .149, -.078]])) head.add(lock(path, [.005, .0085, .008, .002].map(w => w * bushy), .2, 20, 4), worn);

  // The hair, from under the hat around the back of the head: locks side by side, each its own length.
  const locks = who.wears === 'hood' ? 0 : 11;
  for (let n = 0; n < locks; n++) {
    const a = mix(-1.95, 1.95, n / (locks - 1)), edge = abs(a) / 1.95, long = who.hangs * (1 - .3 * edge ** 2) * mix(.84, 1.08, hash(n, kind, 871)), strays = .12 * (hash(n, kind, 872) - .5);
    const path = [0, .25, .5, .75, .92, 1].map((k): V3 => {
      // It lies on the skull, comes in a little at the neck, and goes out over the collar and the shawl.
      const y = .188 - long * k, r = (k ? .004 : -.014) - .012 * smooth(.14, .07, y) * (1 - edge) + .06 * smooth(.02, -.1, y), at = a + strays * k;
      return [(.079 + r) * sin(at), y, .006 + (.1 + r) * cos(at) - .01 * edge * k];
    });
    head.add(lock(path, [.02, .032, .032, .03, .021, .004], .5, 11 * n), worn);
  }

  // Out of a hood it falls over the shoulders before one.
  if (who.wears === 'hood') for (const path of both([[.07, .18, -.05], [.078, .1, -.066], [.083, .02, -.092], [.088, -.05, -.135], [.086, -.12, -.163], [.08, .17 - who.hangs, -.178]])) head.add(lock(path, [.016, .026, .027, .026, .018, .003], .45, 7, 5, PLAIT_FREE), worn);

  if (who.beard) {
    const { long, wide = 1, braid: beads } = who.beard, end = beads ? .03 : .012;
    // Rings from the cheeks down past the chin: how high, half as wide, how far forward and back.
    const rings = [[.098, .07, -.05, .03], [.075, .0765, -.088, .03], [.048, .0735, -.112, .02], [.018, .066 * wide, -.124, .012], [-.3 * long, .058 * wide, -.128, -.02], [-.62 * long, mix(.05, end, .35) * wide, -.136, -.06], [-.88 * long, mix(.05, end, .75), -.146, -.1], [-long, end * .8, -.148, -.122]] as const;
    const part = lathe(rings.map(([y]) => [1, y] as const), 14, WHITE, BEARD_FREE, (p, u, v) => {
      const row = round(u * (rings.length - 1)), [y, w, fore, aft] = rings[row]!, c = cos(2 * PI * v), s = -sin(2 * PI * v), free = smooth(1, 5, row), ridge = 1 + (.07 * free + .02) * (floor(v * 14 + .5) % 2 ? 1 : -1);
      // Higher at the sides, where it meets the hair before the ears, and ragged at its foot.
      return [w * c * ridge, y + .035 * c * c * (1 - free) - .016 * free * hash(round(v * 14) % 14, row, 873 + kind), mix((fore + aft) / 2, s > 0 ? fore : aft, abs(s)) * (s > 0 ? mix(1, ridge, .6) : 1)];
    });
    head.add(combed(part), { ...worn, from: [0, .02, -.06] });
    if (beads) braid(head, worn, [[0, -long + .01, -.15], [0, -.14, -.183], [0, -.23, -.212]], beads, .022, BEARD_FREE);
  }
  if (who.lip) for (const path of both([[.002, .077, -.113], [.018, .071, -.116], [.036, .054, -.108], [.045, .03, -.1], [.046, .004, -.098]]))
    head.add(lock(path.map(([x, y, z]): V3 => [x, mix(.077, y, mix(.7, 1, who.lip! - .2)), z - .004]), [.008, .0125, .0125, .009, .001].map(w => w * mix(.8, 1, who.lip!)), .15, 30), worn);
  if (who.plaits) for (const side of [1, -1]) braid(head, worn, [[.084 * side, .09, .014], [.094 * side, .025, -.012], [.1 * side, -.03, -.092], [.104 * side, -.075, -.136], [.1 * side, -.135, -.165], [.096 * side, -.2, -.184]], who.plaits, .021, PLAIT_FREE);

  wear(head, who, worn);
  return grown(head);
}

/** A little larger than life, as heads in a game are that is played from behind. */
function grown(head: Maker): Model {
  const whole = head.finish();
  whole.applyMatrix4(put(0, .012, 0, 0, 0, 0, 1.12));
  whole.computeBoundingBox(); whole.computeBoundingSphere();
  return whole;
}

// Hair on a bare crown: from the brow to the back of the head, or from a parting down to both sides.
function crown(head: Maker, worn: Look, parted: boolean) {
  const cols = parted ? 11 : 14, ridge = (v: number) => 1 + .03 * (round(v * cols) % 2 ? 1 : -.4);
  head.add(combed(skin((u, v): V3 => {
    if (!parted) {
      const around = mix(-1.25, 1.25, v), back = mix(-1.1, 1.95, u), c = cos(around), r = ridge(v) + .12 * smooth(0, .2, u) * smooth(.75, .2, u) * c;
      return [.088 * sin(around) * mix(1, r, .5), .16 + .106 * c * cos(back) * r, .004 + .112 * c * sin(back) * r];
    }
    const along = mix(-1.2, 1.3, v), far = mix(1.1, 1.85, smooth(0, .35, v)), side = mix(-far, far, u), c = cos(along), r = ridge(v) * (1 - .045 * smooth(.25, 0, abs(side)));
    return [.091 * c * sin(side) * r, .16 + .109 * c * cos(side) * r, .005 + .113 * sin(along)];
  }, parted ? 12 : 8, cols, WHITE, [0, .1, 0, .25], false)), { ...worn, from: [0, .15, 0] });
}

function wear(head: Maker, who: Person, worn: Look) {
  const bowlOf = (outline: (readonly [number, number])[], cols: number, warp: (p: V3, u: number, v: number) => V3 = p => p) => lathe(outline, cols, WHITE, [0, 0, 0, .2], (p, u, v) => { const q = warp(p, u, v); return [q[0], q[1], q[2] * 1.12 + .003]; });
  const felt = (tint: V3): Look => ({ skin: 'felt', size: FINE * .8, tint: () => tint }), { wears } = who;
  if (wears === 'hat') return wearHat(head);
  if (wears === 'knot' || wears === 'band') crown(head, worn, wears === 'band');
  if (wears === 'knot') {
    head.add(combed(ball([0, .252, .098], [.034, .03, .036], 5, 8, WHITE, [0, .1, 0, .25], (p, _u, v) => times(p, 1 + .05 * (round(v * 8) % 2)))), worn);
    head.add(tube([[0, .228, .07], [0, .238, .084]], [.027, .027], 8, WHITE, CLOTH), { skin: 'leather', fit: [0, 0, 1, .125], tint: () => STRAP });
  }
  if (wears === 'band') {
    const ring = [[.0935, .176], [.0965, .18], [.0965, .194], [.0925, .198]] as const;
    head.add(bowlOf([...ring], 14, ([x, y, z]) => { const back = smooth(-.02, .09, z); return [x * (1 + .1 * back), y - .05 * (z + .09), z * (1 + .13 * back)]; }), { skin: 'cloth', size: SKIN * .012, shift: [0, .1], tint: () => MADDER });
  }
  if (wears === 'cap') {
    const wool = ink(0x8a4f38);
    head.add(bowlOf([[.104, .2], [.101, .226], [.088, .256], [.062, .28], [.03, .291], [0, .293]], 12, ([x, y, z], u) => [x, y - .012 * (1 - u), z + .012 * u]), felt(wool));
    head.add(bowlOf([[.097, .163], [.109, .165], [.113, .185], [.109, .206], [.099, .207]], 24, ([x, y, z], _u, v) => { const k = round(v * 24) % 2 ? 1.02 : .985; return [x * k, y, z * k]; }), felt(dim(wool, .82)));
  }
  if (wears === 'furs') {
    head.add(bowlOf([[.104, .2], [.104, .235], [.088, .27], [.05, .297], [0, .312]], 8), felt(ink(0x6b4a58)));
    const fur = bowlOf([[.094, .158], [.116, .154], [.127, .176], [.124, .2], [.108, .212], [.096, .205]], 18, ([x, y, z], u, v) => { const k = 1 + .09 * smooth(0, .3, u) * smooth(1, .7, u) * (hash(round(v * 18) % 18, round(u * 5), 881) - .3); return [x * k, y + .012 * (hash(round(v * 18) % 18, round(u * 5), 882) - .5), z * k]; });
    head.add(combed(fur), { ...worn, crease: .5, tint: () => ink(0xa08a70) });
  }
  if (wears === 'helm') {
    const iron: Look = { ...metal(dim(IRON, 2.1)), crease: .35 }, brass = metal(BRASS), bowl = [[.104, .176], [.108, .2], [.103, .234], [.084, .268], [.05, .294], [.014, .312], [0, .318]] as const;
    head.add(bowlOf([...bowl], 8), iron);
    head.add(bowlOf([[.1, .166], [.112, .167], [.1135, .193], [.106, .196]], 16), brass);
    // Four ribs from the band to the top, and the guard before the nose.
    for (let n = 0; n < 4; n++) { const a = n * PI / 2; head.add(tube(bowl.slice(1).map(([r, y]): V3 => [(r + .002) * cos(a), y, (r + .002) * sin(a) * 1.12 + .003]), [.013, .013, .012, .01, .008, .005], 4, WHITE, METAL, .5), brass); }
    head.add(place(box(.024, .088, .007, WHITE, METAL), put(0, .139, -.1312, .1)), { how: 'flat', ...brass });
  }
  if (wears === 'hood') {
    // Arches over the head, one behind the other, each [how far back, its middle's height, how wide, how high], and a lining.
    const arches = [[-.126, .116, .088, .118], [-.098, .115, .101, .137], [-.045, .11, .11, .146], [.025, .106, .113, .15], [.085, .1, .103, .135], [.13, .085, .075, .094], [.152, .052, .004, .006]] as const, wool = dim(who.wool, .62);
    const bag = (off: number) => skin((u, v): V3 => { const [z, y, w, h] = arches[round(u * 6)]!, a = mix(-1, 1, v) * mix(2.45, 2.8, u), fold = 1 + .02 * sin(a * 5 + u * 9); return [(w - off) * sin(a) * fold, y + (h - off) * cos(a) * fold + .012 * smooth(.35, 0, abs(a)) * (1 - u), z + (1 - cos(a)) * mix(.02, -.03, u) + off * (u > .9 ? -1 : 0)]; }, 6, 14, WHITE, hairy(.05, -.03), false);
    const outer = bag(0), inner = bag(.006);
    head.add(outer, { ...felt(wool), from: [0, .1, .02] });
    head.add(inner, { ...felt(dim(wool, .4)), from: [0, .1, 3] });
    head.add(tube(outer.p.slice(0, 15), Array.from({ length: 15 }, () => .0085), 5, WHITE, hairy(.05, -.03)), felt(dim(wool, 1.2)));
  }
}

// The wide soft hat, its brim down at the back and up in front, its crown slumped.
function wearHat(head: Maker) {
  const droop = (v: number) => .5 + .5 * sin(2 * PI * v), slump = (y: number): V3 => { const k = smooth(.2, .42, y); return [.04 * k, 0, .07 * k * k]; };
  head.add(lathe([[.098, .19], [.106, .245], [.1, .3], [.076, .355], [.04, .392], [0, .4]], 10, WHITE, [0, 0, 0, .2],
    (p, u, v) => plus([p[0] * (1 + .06 * sin(2 * PI * v * 2 + 2) * u), p[1] - .014 * sin(2 * PI * v * 3) * smooth(.5, 1, u), p[2] * 1.12], slump(p[1]))), { skin: 'felt', size: FINE * .8, tint: () => HAT });
  head.add(lathe([[.1, .198], [.185, .192], [.285, .158], [.278, .145], [.178, .172], [.092, .176]], 14, WHITE, [0, 0, 0, .2],
    (p, u, v) => { const edge = sin(PI * u) ** .7, far = 1 + edge * (.16 * droop(v) - .1 * (1 - droop(v))); return [p[0] * far, p[1] + edge * (.022 * sin(2 * PI * v * 3 + .5) - .075 * droop(v) + .05 * (1 - droop(v)) ** 2), p[2] * far * 1.06]; }), { skin: 'felt', size: FINE * .8, tint: p => dim(HAT, p[1] < .17 - .06 * smooth(0, .3, p[2]) ? .55 : 1) });
  head.add(lathe([[.104, .2], [.108, .238]], 10, WHITE, CLOTH, p => [p[0], p[1], p[2] * 1.12]), { skin: 'leather', fit: [0, 0, 1.5, .125], tint: () => STRAP });
  // A leaf of a lantern tree in the band.
  head.add({ p: [[.11, .22, -.02], [.17, .3, -.05], [.15, .33, .02], [.2, .4, -.01]], c: [dim(COPPER, .6), COPPER, COPPER, COPPER], t: [CLOTH, [0, .7, 0, .4], [0, .7, 0, .4], [0, .7, 0, .4]], f: [[0, 1, 2], [1, 3, 2]] }, { how: 'round', out: () => [1, .4, -.2] });
}
