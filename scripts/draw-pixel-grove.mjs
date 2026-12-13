// Draws the pictures of the look "Pixel grove" (src/client/themes/fd-pixel-grove.css): a clearing in a dark forest, 320
// by 180 pixels. The water and the life in the clearing loop all the time. A third sheet is the stag's visit.
// Two more layers hold the cooler palette and the flowers. Run by hand after a change here:
//   node scripts/draw-pixel-grove.mjs            writes them to src/client/themes/pixel-grove/, where the look reads them
//   node scripts/draw-pixel-grove.mjs --out dir  writes them somewhere else, to look at
// Nothing here is random from run to run (every choice hangs on a hash of where it is), so the same script gives the
// same pictures. The scene is painted in full colour, layer by layer from the back, with its light and mist added on
// top, and only then brought down to a small palette with an ordered dither: that keeps the glow soft and the pixels
// square. Needs nothing but Node.
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { crc32, deflateSync } from 'node:zlib';

const W = 320, H = 180;
/** The middle of the clearing, where the falls come down, and the middle of the gap in the canopy, right of it: the light falls in aslant. */
const CX = 177, GX = CX + 34;

// --- small tools
const hash = (x, y = 0) => { let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
/** 0 at `a`, 1 at `b`, eased; `a` may be the larger. */
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const noise1 = (x) => { const i = Math.floor(x), f = x - i; return lerp(hash(i, 7), hash(i + 1, 7), f * f * (3 - 2 * f)); };
const noise2 = (x, y) => {
  const xi = Math.floor(x), yi = Math.floor(y), u = smooth(0, 1, x - xi), v = smooth(0, 1, y - yi);
  return lerp(lerp(hash(xi, yi), hash(xi + 1, yi), u), lerp(hash(xi, yi + 1), hash(xi + 1, yi + 1), u), v);
};
const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const mix = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
/** A colour along a list of them, `t` from 0 to 1. */
const ramp = (cols, t) => { const p = clamp(t) * (cols.length - 1), i = Math.min(cols.length - 2, Math.floor(p)); return mix(cols[i], cols[i + 1], p - i); };

// --- the palette: ramps that turn towards blue in the dark and towards yellow in the light
const FOL = ['#060e16', '#091820', '#0a242a', '#0d3336', '#114644', '#125a4d', '#197355', '#298b5c', '#46a562', '#75c46d', '#aadc7c', '#d2ee92', '#fffab7'].map(hex);
const TEAL = ['#091931', '#0a2b4a', '#09405e', '#085974', '#047b89', '#059c9e', '#18b7b0', '#39dac7', '#73efd2', '#a3fbe0', '#d4fff2', '#f2fff9'].map(hex);
const MIST = ['#0a1f1c', '#0f2d29', '#163e38', '#1f5148', '#2b6759', '#3b7f6c', '#52987f', '#6fb294', '#92cba9', '#b8e2c0', '#d6f2cf', '#f0fbe0'].map(hex);
const WOOD = ['#130e1f', '#251728', '#402231', '#65363f', '#8f484e', '#b36d56', '#e29d67', '#ffd58c'].map(hex);
const ROCK = ['#0d1628', '#142239', '#1e344d', '#2b4961', '#3f6177', '#578691', '#76a7a4'].map(hex);
const PINK = ['#b9477a', '#ee79a6', '#ffb5d0'].map(hex), GOLD = ['#e3bd47', '#fff0a3'].map(hex), WHITE = hex('#fff9ea');
const BLUE = ['#2c59c2', '#5794ee', '#a9d1ff'].map(hex), FLAME = ['#f08a2e', '#ffcf74', '#fff4c8'].map(hex), CYAN = ['#2fd9cb', '#aefcef'].map(hex);
const BLOOM = ['#351b43', '#67234e', '#a42e60', '#d84b78', '#fc7392', '#ffabb2', '#ffe4d0'].map(hex);
const PALETTE = [...BLOOM, ...FOL, ...TEAL, ...MIST, ...WOOD, ...ROCK, ...PINK, ...GOLD, WHITE, ...BLUE, ...FLAME, ...CYAN];

// --- the canvas: full colour while painting, and for each pixel which water last wrote it (for the moving frames)
const img = new Float32Array(W * H * 3), tag = new Uint8Array(W * H);
const UPPER = 1, POND = 2, LOWER = 3, RAIL = 4;
let TAG = 0;
const inside = (x, y) => x >= 0 && y >= 0 && x < W && y < H;
function set(x, y, c, a = 1) {
  x = Math.round(x); y = Math.round(y);
  if (!inside(x, y)) return;
  const i = (y * W + x) * 3;
  img[i] += (c[0] - img[i]) * a; img[i + 1] += (c[1] - img[i + 1]) * a; img[i + 2] += (c[2] - img[i + 2]) * a;
  tag[y * W + x] = TAG;
}
function add(x, y, c, k) { if (!inside(x, y)) return; const i = (y * W + x) * 3; img[i] += c[0] * k; img[i + 1] += c[1] * k; img[i + 2] += c[2] * k; }
function dim(x, y, k) { if (!inside(x, y)) return; const i = (y * W + x) * 3; img[i] *= k; img[i + 1] *= k; img[i + 2] *= k; }
/** A soft light added around a point. */
function glow(cx, cy, rx, ry, c, k) {
  for (let y = Math.floor(cy - ry * 2.6); y <= cy + ry * 2.6; y++) for (let x = Math.floor(cx - rx * 2.6); x <= cx + rx * 2.6; x++) add(x, y, c, k * Math.exp(-(((x - cx) / rx) ** 2) - ((y - cy) / ry) ** 2));
}

// --- the lie of the land
/** How much of the light from the gap in the canopy reaches a place in the air behind everything. */
const gapLight = (x, y) => Math.exp(-(((x - GX) / 62) ** 2) - ((y + 10) / 78) ** 2);
const backdrop = (x, y) => { const g = gapLight(x, y), base = mix([10, 35, 44], [5, 14, 19], y / H), light = mix([52, 140, 190], [254, 211, 165], g); return [base[0] + light[0] * g, base[1] + light[1] * g, base[2] + light[2] * g]; };
/** The top of the rock the upper fall comes over: a notch for the water, then down in two ledges on either side, the right ones wider. */
const cliffTop = (x) => {
  const a = Math.abs(x - CX - 1), l = x < CX + 1;
  return 25 + 5 * (1 - smooth(9, 13, a)) + 15 * smooth(l ? 27 : 35, l ? 34 : 43, a) + 16 * smooth(l ? 47 : 57, l ? 56 : 66, a) + 34 * smooth(l ? 66 : 78, l ? 88 : 98, a) + 3.4 * noise1(x / 7 + 3) + (hash(x >> 2, 55) < 0.3 ? 1 : 0);
};
/** Where the ground behind the pond begins, higher on the right. */
const groundTop = (x) => lerp(93, 86, smooth(110, 250, x)) + 2.5 * noise1(x / 13);
/** The front edge of the clearing, where it drops away. */
const edgeY = (x) => 140 + 12 * smooth(120, 24, x) + 9 * smooth(232, 300, x) + 2 * noise1(x / 11 + 9);
/** The lower fall, from its left edge to its right. */
const LX0 = CX - 14, LX1 = CX + 16;
/** How far out in the pond a place is: 0 in its middle, 1 at its shore, more outside. In front its water narrows to the edge it spills over. */
const pondAt = (x, y) => {
  const ex = (x - 178) / 64, ey = (y - 114) / 19, ang = Math.atan2(ey, ex);
  const d = Math.hypot(ex, ey) / (1 + 0.1 * Math.sin(ang * 3 + 1) + 0.06 * Math.sin(ang * 7));
  const half = 15.5 + 13 * smooth(137, 119, y);
  const spill = y > 114 && y <= edgeY(x) && Math.abs(x - 178) <= half ? Math.abs(x - 178) / (half + 0.5) : 9;
  return Math.min(d, spill);
};
const BX0 = 84, BX1 = 272, DECK = 11;
/** The far edge of the bridge's deck: rising a little to the right, sagging in its middle. */
const deckY = (x) => Math.round(80 - ((x - BX0) * 9) / (BX1 - BX0) + 2.6 * Math.sin((Math.PI * (x - BX0)) / (BX1 - BX0)));
/** The light that falls through the gap, in shafts, from high on the right. */
const SUN = [CX + 58, -96];
const SHAFTS = [[-0.5, 0.03, 0.4], [-0.41, 0.05, 0.75], [-0.31, 0.02, 0.45], [-0.21, 0.055, 1], [-0.1, 0.03, 0.6], [-0.01, 0.04, 0.5], [0.07, 0.02, 0.3]];
const shaftAt = (x, y) => {
  const a = Math.atan2(x - SUN[0], y - SUN[1]);
  let v = 0;
  for (const [c, half, k] of SHAFTS) { const d = Math.abs(a - c) / half; if (d < 1) v += k * (1 - d * d); }
  return v * (1 - smooth(112, 176, y)) * lerp(1.25, 0.85, clamp(y / 120));
};

// --- things that are drawn more than once
/** A clump of leaves: lit on the side that faces the gap, scalloped at its edge, with single leaves picked out. */
function clump(cx, cy, r, lo, hi, n) {
  let lx = GX - cx, ly = -30 - cy;
  const ll = Math.hypot(lx, ly); lx /= ll; ly /= ll;
  const shade = (x, y) => {
    const dx = (x - cx) / 1.3, dy = y - cy;
    return clamp(0.32 + 0.6 * ((dx * lx + dy * ly) / r)) + (hash(x >> 1, (y >> 1) + n * 31) - 0.5) * 0.24 + (hash(x, y + n) - 0.5) * 0.08;
  };
  const within = (x, y) => { const dx = (x - cx) / 1.3, dy = y - cy; return Math.hypot(dx, dy) <= r * (0.8 + 0.2 * Math.sin(Math.atan2(dy, dx) * 6 + n) + 0.14 * (hash(x >> 1, (y >> 1) + n) - 0.5)); };
  for (let y = Math.floor(cy - r - 2); y <= cy + r + 2; y++) for (let x = Math.floor(cx - r * 1.3 - 2); x <= cx + r * 1.3 + 2; x++) {
    if (within(x, y)) set(x, y, FOL[Math.round(lerp(lo, hi, clamp(shade(x, y) - (hash(x, y * 3 + n) < 0.07 ? 0.3 : 0))))]);
  }
  // leaves: short slanted strokes a step lighter than what they lie on
  for (let k = 0; k < r * r * 0.22; k++) {
    const x = Math.round(cx + (hash(k, n + 1) - 0.5) * r * 2.4), y = Math.round(cy + (hash(k, n + 2) - 0.5) * r * 1.8), dir = hash(k, n + 3) < 0.5 ? -1 : 1;
    if (!within(x, y) || !within(x + dir * 2, y - 2)) continue;
    const c = FOL[Math.min(FOL.length - 1, Math.round(lerp(lo, hi, clamp(shade(x, y)))) + 1)];
    set(x, y, c); set(x + dir, y - 1, c); if (hash(k, n + 4) < 0.5) set(x + dir * 2, y - 2, c);
  }
}
/** A trunk seen against the clearing: dark bark, a thin edge of light on the side that faces the middle. */
function trunk(x0, w, base) {
  const facing = x0 < CX ? 1 : -1;
  for (let y = 0; y <= base; y++) {
    const sway = Math.round(1.4 * noise1(y / 19 + x0)), flare = y > base - 9 ? Math.round((y - (base - 9)) * 0.4) : 0;
    for (let k = -flare; k < w + flare; k++) {
      const fromLight = facing > 0 ? w + flare - 1 - k : k + flare;
      let c = FOL[hash(x0 + k, 5) < 0.4 ? 1 : 2];
      if (noise2((x0 + k) / 1.7, y / 9) > 0.66) c = FOL[3];
      if (fromLight === 0) c = FOL[y > 24 && y < 104 && hash(x0, y >> 1) < 0.7 ? 6 : 5];
      else if (fromLight === 1 && hash(x0 + k, y >> 2) < 0.45) c = FOL[4];
      set(x0 + k + sway, y, c);
    }
  }
}
function flower(x, y, petal, heart, big) {
  set(x, y + 2, FOL[7]); set(x, y + 1, FOL[7]);
  if (big) { set(x - 1, y, petal); set(x + 1, y, petal); set(x, y - 1, petal); set(x, y + 1, petal); set(x, y, heart); } else { set(x, y, petal); set(x, y - 1, heart); }
}
function fern(bx, by, n) {
  for (let f = 0; f < 6; f++) {
    const a = lerp(-2.7, -0.45, f / 5) + (hash(f, n) - 0.5) * 0.2, len = 12 + hash(f, n + 1) * 9;
    for (let t = 0; t < len; t++) {
      const x = bx + Math.cos(a) * t, y = by + Math.sin(a) * t + (t * t) / 55, c = FOL[t > len * 0.6 ? 6 : 4];
      set(x, y, c);
      if (t % 2 === 0 && t > 2) { set(x - Math.sin(a) * 1.2, y + Math.cos(a) * 1.2, FOL[3]); set(x + Math.sin(a) * 1.2, y - Math.cos(a) * 1.2, FOL[5]); }
    }
  }
}

// --- the scene, from the back
// the air: dark, and bright where the gap in the canopy lets the light in
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) set(x, y, backdrop(x, y));
// the far trees, shapes against the light; a bank of mist; nearer trees, darker
function farTrees(count, shade, wMin, wMax, n) {
  const paint = (x, y) => { if (inside(x, y)) { const b = backdrop(x, y); set(x, y, [b[0] * shade + 2, b[1] * shade + 5, b[2] * shade + 5]); } };
  for (let i = 0; i < count; i++) {
    const x0 = Math.floor(hash(i, n) * W), w = Math.floor(lerp(wMin, wMax + 1, hash(i, n + 1))), lean = (hash(i, n + 2) - 0.5) * 0.08;
    for (let y = 0; y < 112; y++) for (let k = 0; k < w; k++) paint(Math.round(x0 + k + lean * y), y);
    for (let j = 0; j < 1 + Math.floor(hash(i, n + 3) * 3); j++) {
      const by = 18 + hash(i * 7 + j, n + 4) * 52, dir = hash(i * 7 + j, n + 5) < 0.5 ? -1 : 1, len = 6 + hash(i * 7 + j, n + 6) * 13;
      for (let t = 0; t < len; t++) paint(Math.round(x0 + (dir > 0 ? w : -1) + dir * t + lean * by), Math.round(by - t * 0.6));
    }
  }
}
farTrees(22, 0.7, 2, 3, 100);
for (let y = 40; y < 130; y++) for (let x = 0; x < W; x++) add(x, y, [46, 112, 96], 0.24 * Math.exp(-(((y - 80) / 20) ** 2)) * (0.55 + 0.45 * noise1(x / 37)));
farTrees(12, 0.5, 3, 6, 200);
for (let y = 60; y < 130; y++) for (let x = 0; x < W; x++) add(x, y, [40, 104, 92], 0.16 * Math.exp(-(((y - 98) / 14) ** 2)) * (0.5 + 0.5 * noise1(x / 29 + 4)));

// the rock the upper fall comes over: banded stone in ledges, moss along their tops, creepers hanging from them
for (let x = CX - 94; x <= CX + 104; x++) {
  const top = Math.round(cliffTop(x)), a = Math.abs(x - CX - 1), turned = clamp((cliffTop(x + 2) - cliffTop(x - 2)) * 0.03, -0.16, 0.2);
  if (top >= 100) continue;
  for (let y = top; y < 100; y++) {
    const band = noise2(x / 15, y / 3 + noise1(x / 21) * 4);
    let t = 0.38 + 0.34 * (band - 0.5) + turned - 0.2 * smooth(36, 96, a) - Math.min(0.14, (y - top) * 0.006) + (y - top < 2 ? 0.16 : 0) - (a < 13 ? 0.1 : 0);
    if (hash(x >> 1, 77) < 0.12 && hash(x >> 1, y >> 3) < 0.65) t -= 0.16;
    set(x, y, ramp(ROCK, t));
  }
  const moss = 2 + Math.floor(hash(x >> 1, 60) * 3);
  for (let y = top; y < top + moss; y++) set(x, y, ramp(FOL, 0.5 + 0.34 * (1 - a / 100) + (hash(x, y) - 0.5) * 0.14 - (y - top) * 0.07));
  if (hash(x, 99) < 0.2) for (let k = 0, len = 3 + Math.floor(hash(x, 98) * 9); k < len; k++) if (k % 3 !== 2) set(x, top + moss + k, FOL[6 - (k > len / 2 ? 1 : 0)]);
}
// the upper fall, over the rock's lip and down behind the bridge, and a trickle that has found its own way down
TAG = UPPER;
for (let x = CX - 8; x <= CX + 10; x++) {
  const lip = Math.round(cliffTop(x)) - 1;
  for (let y = lip; y < 100; y++) {
    const u = (x - CX - 1) / (8.6 + (y - lip) * 0.03);
    if (Math.abs(u) <= 1) set(x, y, ramp(TEAL, y - lip < 2 ? 0.92 : 0.46 + 0.36 * noise2(x * 0.9, y / 11 + hash(x, 3) * 5) - 0.22 * u * u));
  }
}
for (let y = Math.round(cliffTop(CX + 48)); y < 100; y++) { set(CX + 48, y, TEAL[y % 5 === 0 ? 8 : 6], 0.75); if (hash(y, 66) < 0.5) set(CX + 49, y, TEAL[5], 0.6); }
TAG = 0;
// its spray, rising behind the bridge
glow(CX + 1, 95, 22, 9, [150, 225, 200], 0.5);
// bushes on the ledges and at the rock's foot
[[CX - 42, 37, 7], [CX - 62, 53, 7], [CX + 52, 37, 8], [CX + 73, 53, 7], [CX - 21, 23, 5], [CX + 27, 22, 6], [98, 84, 9], [264, 79, 9], [CX - 33, 39, 5], [CX + 62, 40, 5]].forEach(([x, y, r], i) => clump(x, y, r, 2, 9, 300 + i));

// the trees that stand around the clearing, and the canopy that closes over it but for the gap
[[38, 9], [64, 6], [96, 5], [250, 6], [272, 8], [298, 6]].forEach(([x, w]) => trunk(x, w, Math.round(groundTop(x)) + 5));
for (let x = -10, i = 0; x <= 330; x += 9, i++) {
  const d = Math.abs(x - GX);
  if (d < 42) continue;
  const near = 1 - smooth(42, 130, d);
  for (let j = 0; j < 2; j++) clump(x + (hash(i, j + 20) - 0.5) * 8, 2 + 0.0019 * (d - 30) * (d - 30) + (hash(i, j + 30) - 0.5) * 14 - j * 8, 10 + hash(i, j + 40) * 8, 1 + Math.round(2 * near), 5 + Math.round(7 * near), 400 + i * 2 + j);
}
// boughs reaching into the gap, their leaves lit through
[[GX - 46, 9, 1, 30], [GX + 48, 6, -1, 26], [GX - 40, 1, 1, 18]].forEach(([x0, y0, dir, len], i) => {
  for (let t = 0; t < len; t++) { const x = x0 + dir * t, y = y0 + t * 0.34 + 2 * Math.sin(t / 6 + i); set(x, y, FOL[2]); if (t % 7 === 5) clump(x, y + 1, 3.4 + hash(t, i) * 1.6, 5, 12, 480 + i * 9 + t); }
});

// wisps of mist between the trees, and bushes at their feet
for (let y = 40; y < 90; y++) for (let x = 0; x < W; x++) add(x, y, [60, 140, 118], 0.2 * Math.exp(-(((y - 66) / 10) ** 2)) * smooth(0.42, 0.8, noise2(x / 38, y / 6)));
[[46, 89, 8], [70, 91, 7], [86, 90, 6], [284, 82, 8], [304, 85, 7], [30, 92, 7]].forEach(([x, y, r], i) => clump(x, y, r, 2, 7, 360 + i));

// the ground of the clearing: grass, brightest where the light pools, and the rock it drops away to in front
for (let x = 0; x < W; x++) {
  const top = Math.round(groundTop(x)), edge = Math.round(edgeY(x));
  for (let y = top; y < edge; y++) {
    const lit = Math.exp(-(((x - CX + 12) / 100) ** 2) - ((y - 118) / 34) ** 2);
    set(x, y, ramp(FOL.slice(2, 11), 0.2 + 0.44 * lit + (hash(x, y) - 0.5) * 0.07 + (noise2(x / 9, y / 4) - 0.5) * 0.22 + (y === top ? 0.14 : 0)));
  }
  for (let y = edge; y < H; y++) {
    let t = 0.3 + 0.36 * (noise2(x / 14, y / 2.6 + noise1(x / 19) * 3) - 0.5) - (y - edge) * 0.005 + (y - edge < 4 ? 0.1 : 0);
    if (hash(x >> 1, 78) < 0.12 && hash(x >> 1, y >> 3) < 0.6) t -= 0.14;
    set(x, y, ramp(ROCK, t));
  }
  for (let k = 0, hang = 2 + (hash(x, 41) < 0.4 ? 1 + Math.floor(hash(x, 42) * 3) : 0); k < hang; k++) set(x, edge + k, FOL[k === 0 ? 7 : 5]);
}
// roots and creepers hanging over that edge, a mushroom or two in its cracks
for (let k = 0; k < 22; k++) {
  const x = Math.floor(30 + hash(k, 43) * 262), from = Math.round(edgeY(x)) + 2, len = 5 + Math.floor(hash(k, 44) * 17);
  if (x >= LX0 - 2 && x <= LX1 + 2) continue;
  for (let t = 0; t < len; t++) { const vx = x + Math.round(Math.sin(t / 4 + k) * 1.2); set(vx, from + t, FOL[t > len - 4 ? 6 : 4]); if (t % 4 === 2) set(vx + (t % 8 === 2 ? 1 : -1), from + t, FOL[6]); }
}
// mist where the trees stand, so their feet are lost in it
for (let x = 0; x < W; x++) { const g = groundTop(x); for (let y = Math.floor(g - 9); y < g + 5; y++) add(x, y, [70, 150, 125], 0.32 * Math.exp(-(((y - g + 1) / 3.6) ** 2)) * (0.35 + 0.65 * noise1(x / 23 + 2))); }
// tufts of grass
for (let k = 0; k < 460; k++) {
  const x = Math.floor(hash(k, 500) * W), y = Math.floor(lerp(groundTop(x) + 2, edgeY(x) - 1, hash(k, 501)));
  if (pondAt(x, y) < 1.08) continue;
  const lit = Math.exp(-(((x - CX + 12) / 100) ** 2) - ((y - 118) / 34) ** 2), c = ramp(FOL.slice(3, 12), 0.25 + 0.55 * lit + hash(k, 502) * 0.15);
  set(x, y, c); set(x - 1, y - 1, c); if (hash(k, 503) < 0.6) set(x + 1, y - 1, c); if (hash(k, 504) < 0.3) set(x, y - 2, c);
}

// the pond: deep at its shores, bright in its middle, lines of light lying on it
TAG = POND;
for (let y = 90; y < 156; y++) for (let x = 100; x < 256; x++) {
  const d = pondAt(x, y);
  if (d >= 1) continue;
  let t = 0.16 + 0.46 * (1 - d) ** 0.8 + (noise2(x / 9, y / 2.2) - 0.5) * 0.12;
  if (y % 2 === 0 && hash(x >> 2, y * 13) < 0.1 + 0.12 * (1 - d)) t += 0.16;
  if (pondAt(x, y - 1) >= 1) t = 0.02; // the far shore's shadow on the water
  set(x, y, ramp(TEAL.slice(0, 10), t));
}
// the fall mirrored in it, broken by the ripples
for (let y = 100; y < 128; y++) for (let x = CX - 7; x <= CX + 7; x++) if (pondAt(x, y) < 1 && (y + (x >> 1)) % 3 !== 0) add(x + Math.round(Math.sin(y / 2.5)), y, [90, 150, 130], 0.3 * (1 - (y - 100) / 30));
TAG = 0;
// lily pads, two of them in flower
[[140, 112, 0], [151, 121, 1], [127, 117, 0], [206, 109, 2], [217, 119, 0], [199, 124, 0], [158, 106, 0], [224, 111, 0], [134, 124, 0], [209, 128, 0]].forEach(([x, y, bloom]) => {
  for (let dy = -2; dy <= 1; dy++) for (let dx = -4; dx <= 4; dx++) if ((dx / 4.4) ** 2 + ((dy + 0.5) / 2.2) ** 2 < 1 && !(dx === 1 && dy < 0)) set(x + dx, y + dy, FOL[dy < 0 && dx < 1 ? 8 : 6]);
  set(x - 2, y - 2, FOL[9]);
  if (bloom) { set(x - 1, y - 2, bloom === 1 ? PINK[2] : WHITE); set(x, y - 2, bloom === 1 ? PINK[1] : GOLD[1]); set(x - 1, y - 3, bloom === 1 ? PINK[1] : WHITE); }
});
// stones at its shore, moss on their tops
[[118, 122, 5, 3], [239, 116, 6, 3], [146, 134, 4, 2], [211, 135, 4, 2], [246, 124, 3, 2]].forEach(([cx, cy, rx, ry]) => {
  for (let y = cy - ry; y <= cy + ry; y++) for (let x = cx - rx; x <= cx + rx; x++) if (((x - cx) / (rx + 0.4)) ** 2 + ((y - cy) / (ry + 0.4)) ** 2 < 1) set(x, y, y < cy - ry + 2 && x < cx + 1 ? (hash(x, y) < 0.5 ? FOL[7] : ROCK[5]) : ROCK[y > cy ? 2 : 3]);
});
// reeds at its left shore
for (let k = 0; k < 9; k++) { const x = 119 + k * 2 + Math.floor(hash(k, 70) * 2), y = 110 - Math.floor(hash(k, 71) * 4), tall = 5 + Math.floor(hash(k, 72) * 5); for (let t = 0; t < tall; t++) set(x, y - t, t > tall - 3 && k % 2 ? WOOD[4] : FOL[7]); }

// the bridge: old planks laid slantwise, no two ending alike, a rail of posts and rope on either side, its legs in the pond
// Run the deck behind the foreground trunks. In the shade stay on the wood ramp: dimming the
// planks to near black turned the last few into one solid rectangle in the reduced palette.
for (let x = 20; x < W - 20; x++) {
  const far = deckY(x);
  const shade = 1 - smooth(30, 104, x) * smooth(296, 246, x);
  for (let y = far + DECK; y < far + DECK + 3; y++) set(x, y, WOOD[y === far + DECK ? 2 : 1]);
  for (let y = far; y <= far + DECK; y++) {
    const along = x - BX0 + Math.round((y - far) * 0.4), plank = Math.floor(along / 6);
    if (y - far < (hash(plank, 15) < 0.25 ? 1 : 0) || y - far >= DECK + (hash(plank, 14) < 0.3 ? 1 : 0)) continue;
    const grain = (hash(plank, 12) - 0.5) * 0.3 + (hash(x, y) - 0.5) * 0.07 - (hash(plank, 13) < 0.2 ? 0.12 : 0);
    set(x, y, ramp(WOOD, along % 6 === 0 ? 0.1 : 0.5 - 0.16 * shade + grain + (y - far < 2 ? 0.1 : 0)));
  }
  // its shadow on what lies under it
  for (let y = far + DECK + 3; y < far + DECK + 9; y++) dim(x, y, 0.62 + (y - far - DECK - 3) * 0.06);
}
for (let x = BX0 + 10 - 42; x < BX1; x += 42) {
  const from = deckY(x) + DECK + 3, to = Math.max(from + 6, Math.round(pondAt(x, from + 14) < 1 ? from + 15 + hash(x, 80) * 3 : groundTop(x) + 6));
  // Braces catch the edge of the deck. A little shadow seats each pile in grass or water.
  for (const dir of [-1, 1]) for (let k = 0; k < 6; k++) {
    set(x + 1 + dir * (k + 1), from + 5 - k, WOOD[2]);
    set(x + 1 + dir * (k + 1), from + 6 - k, WOOD[1]);
  }
  for (let dx = -5; dx <= 5; dx++) for (let dy = 0; dy <= 1; dy++) dim(x + 1 + dx, to + dy, 0.4 + 0.09 * Math.abs(dx));
  for (let y = from; y <= to; y++) { set(x, y, WOOD[3]); set(x + 1, y, WOOD[2]); set(x + 2, y, WOOD[1]); }
  for (let y = to + 2; y < to + 12; y++) if (pondAt(x, y) < 1 && y % 2 === 0) { dim(x + Math.round(Math.sin(y)), y, 0.55); dim(x + 1 + Math.round(Math.sin(y)), y, 0.55); }
}
/** A rail: posts with a rope slung from one to the next. */
function rail(posts, wood, rope) {
  posts.forEach(([x, top, foot], i) => {
    for (let y = top; y < foot; y++) { set(x, y, WOOD[wood]); set(x + 1, y, WOOD[wood - 2]); }
    set(x, top, WOOD[wood + 2]);
    const next = posts[i + 1];
    if (next) for (let s = 2; s < next[0] - x; s++) set(x + s, lerp(top + 1, next[1] + 1, s / (next[0] - x)) + 2.6 * Math.sin((Math.PI * s) / (next[0] - x)), WOOD[rope]);
  });
}
const FAR = [];
for (let x = BX0 + 6 - 52; x <= BX1; x += 26) FAR.push([x, deckY(x) - 8, deckY(x)]);
rail(FAR, 3, 4);
// Two lanterns cast amber pools across the planks and broken trails of light on the water.
const lamps = [FAR[3], FAR[7]].map(([x, y]) => [x + 7, y - 8]);
for (const [cx, cy] of lamps) {
  for (let y = -6; y < 8; y++) { set(cx - 7, cy + y, WOOD[4]); set(cx - 6, cy + y, WOOD[2]); }
  for (let dx = -7; dx <= 2; dx++) set(cx + dx, cy - 6, WOOD[3]);
  for (let dx = -3; dx <= 3; dx++) {
    set(cx + dx, cy - 4, WOOD[1]);
    set(cx + dx, cy + 4, WOOD[1]);
    if (Math.abs(dx) === 3) continue;
    for (let dy = -3; dy <= 3; dy++) set(cx + dx, cy + dy, FLAME[Math.abs(dx) === 2 || Math.abs(dy) === 3 ? 0 : dx ? 1 : 2]);
  }
  for (let dx = -2; dx <= 2; dx++) {
    set(cx + dx, cy - 5, WOOD[2]);
    set(cx + dx, cy + 5, WOOD[2]);
    set(cx + dx, cy + 2, WOOD[4], 0.45);
  }
  set(cx, cy + 6, WOOD[3]); set(cx, cy + 7, FLAME[0]); set(cx, cy + 8, GOLD[0]);
  for (let y = 100; y < 132; y += 2) {
    const center = cx + Math.round(2 * Math.sin(y * 1.3));
    for (let x = center - 3; x <= center + 3; x++) {
      if (tag[y * W + x] === POND) add(x, y, FLAME[0], (1 - (y - 100) / 32) * (1 - Math.abs(x - center) / 4));
    }
  }
}

// the lower fall, where the pond goes over the edge, a rock parting it
TAG = LOWER;
for (let x = LX0; x <= LX1; x++) {
  const lip = Math.round(edgeY(x)) - 1;
  for (let y = lip; y < H; y++) set(x, y, ramp(TEAL, y - lip < 2 ? 0.95 : 0.5 + 0.38 * noise2(x * 0.9, y / 12 + hash(x, 4) * 5) - (x === LX0 || x === LX1 ? 0.2 : 0)));
}
TAG = 0;
for (let x = CX - 1; x <= CX + 3; x++) for (let y = Math.round(edgeY(x)) - 4 + Math.abs(x - CX - 1); y < H; y++) set(x, y, ROCK[x === CX - 1 ? 4 : y < edgeY(x) - 1 ? 3 : hash(x, y >> 2) < 0.5 ? 1 : 2]);

// what grows in the clearing: flowers on the banks, mushrooms that give their own light
function flowers(cx, cy, wide, high, count, n, kinds) {
  for (let k = 0; k < count; k++) {
    const x = cx + Math.round((hash(k, n) - 0.5) * wide), y = cy + Math.round((hash(k, n + 1) - 0.5) * high), [petal, heart] = kinds[k % kinds.length];
    if (pondAt(x, y) > 1.12 && y < edgeY(x) - 3 && y > groundTop(x) + 3) flower(x, y, petal, heart, hash(k, n + 2) < 0.55);
  }
}
const ROSE = [PINK[1], PINK[2]], SUNNY = [GOLD[0], GOLD[1]], PALE = [WHITE, GOLD[0]], SKY = [BLUE[1], BLUE[2]];
flowers(98, 125, 30, 13, 15, 600, [ROSE, ROSE, SUNNY]);
flowers(228, 132, 26, 9, 10, 610, [PALE]);
flowers(52, 143, 38, 9, 13, 620, [SKY]);
flowers(264, 110, 16, 8, 6, 630, [ROSE]);
flowers(138, 138, 22, 7, 7, 640, [SUNNY, PALE]);
flowers(282, 140, 24, 10, 9, 650, [SKY, PALE]);
flowers(74, 108, 20, 8, 6, 660, [PALE, SUNNY]);
const SHROOMS = [[252, 137], [258, 134], [264, 138], [247, 133], [121, 160], [125, 163], [234, 166]];
SHROOMS.forEach(([x, y]) => { set(x, y, CYAN[1]); set(x, y + 1, TEAL[9]); set(x - 1, y - 1, CYAN[0]); set(x, y - 1, CYAN[1]); set(x + 1, y - 1, CYAN[0]); set(x, y - 2, CYAN[0]); });

// the light: the shafts through the gap, the spray of the lower fall and the mist under it, the lanterns, the mushrooms
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) add(x, y, [171, 224, 193], 0.35 * shaftAt(x, y) * (1 - 0.7 * smooth(70, 100, y)));
glow(178, Math.round(edgeY(178)) + 2, 22, 6, [150, 225, 200], 0.3);
glow(178, H, 44, 16, [150, 225, 200], 0.5);
for (let y = 150; y < H; y++) for (let x = 0; x < W; x++) add(x, y, [70, 150, 130], 0.34 * smooth(154, 184, y) * (0.45 + 0.55 * noise1(x / 27 + 6)));
for (const [x, y] of lamps) {
  glow(x, y, 10, 10, [255, 91, 24], 0.48);
  glow(x, y, 5, 5, FLAME[0], 0.43);
  glow(x, deckY(x) + 4, 17, 5, [255, 128, 45], 0.5);
}

SHROOMS.forEach(([x, y]) => glow(x, y, 5, 4, [40, 220, 200], 0.3));

// in front of it all: two great trunks at the sides, the dark of the canopy overhead, creepers, ferns and broad leaves
for (const left of [true, false]) {
  for (let y = 0; y < H; y++) {
    const girth = (left ? 26 : 28) + 3 * noise1(y / 14 + (left ? 0 : 5)) + (y > 124 ? (y - 124) * 0.55 : 0) + (y < 28 ? (28 - y) * 0.3 : 0);
    for (let k = 0; k < girth; k++) {
      const x = left ? k : W - 1 - k, fromLight = Math.floor(girth) - k;
      let c = FOL[hash(k >> 1, 3) < 0.4 ? 0 : 1];
      if (noise2(k / 2.2, y / 9) > 0.64) c = FOL[2];
      if (fromLight > 2 && fromLight < 12 && noise2(k / 3 + (left ? 0 : 9), y / 5 + 40) > 0.68) c = FOL[fromLight < 6 ? 4 : 3]; // moss on the side that sees the light
      if (fromLight <= 1) c = FOL[y > 36 && y < 132 && hash(y >> 1, 9) < 0.65 ? (left ? 5 : 6) : 4];
      else if (fromLight === 2 && hash(k, y >> 2) < 0.4) c = FOL[3];
      set(x, y, c);
    }
  }
  // a root reaching out over the ground
  for (let t = 0; t < 34; t++) for (let k = 0; k < 4 - t / 10; k++) set(left ? 30 + t : W - 32 - t, (left ? 150 : 146) + t * 0.32 + k + Math.sin(t / 5), FOL[k === 0 ? 3 : 1]);
}
// brackets of fungus on them, alight like the mushrooms
const BRACKETS = [[24, 72, 1], [26, 103, 1], [292, 58, -1], [290, 112, -1]];
BRACKETS.forEach(([x, y, dir]) => { for (let s = 0; s < 4; s++) { set(x + dir * s, y, CYAN[s < 2 ? 0 : 1]); if (s < 3) set(x + dir * s, y + 1, TEAL[5]); } glow(x + dir * 2, y, 5, 4, [40, 220, 200], 0.26); });
for (let x = -12, i = 0; x <= 332; x += 9, i++) {
  const out = x < GX ? GX - 78 - x : x - GX - 66;
  if (out < 0) continue;
  clump(x + (hash(i, 50) - 0.5) * 6, -4 + 0.0012 * out * out + (hash(i, 51) - 0.5) * 8, 12 + hash(i, 52) * 7, 0, 3 + (out < 40 ? 3 : 1), 700 + i);
}
[[112, 26], [121, 15], [270, 19], [281, 33], [262, 11], [84, 22], [133, 9]].forEach(([x, len], i) => {
  for (let k = 0; k < len; k++) { const vx = x + Math.round(Math.sin(k / 5 + i) * 1.3); set(vx, 12 + k, FOL[2]); if (k % 3 === 1) set(vx + (k % 2 ? 1 : -1), 12 + k, FOL[k > len - 6 ? 6 : 4]); }
});
/** A broad leaf from the foot of the picture: dark, its rib and its upper edge catching some light. */
function leaf(bx, by, ang, len, wide) {
  for (let t = 0; t <= len; t += 0.5) {
    const cx = bx + Math.cos(ang) * t, cy = by + Math.sin(ang) * t + (t * t) / (len * 2.4), half = wide * Math.sin(Math.PI * (t / len) ** 0.7);
    for (let s = -half; s <= half; s += 0.5) set(cx - Math.sin(ang) * s, cy + Math.cos(ang) * s, FOL[Math.abs(s) < 0.5 ? 5 : half - Math.abs(s) < 1 && Math.cos(ang) * s <= 0 ? 6 : Math.round(t) % 4 === 0 ? 2 : 3]);
  }
}
leaf(54, 184, -2.3, 26, 5); leaf(56, 184, -1.75, 30, 6); leaf(60, 185, -1.2, 24, 5); leaf(64, 186, -0.7, 20, 4);
leaf(262, 185, -2.45, 22, 4); leaf(266, 185, -1.95, 27, 5); leaf(270, 184, -1.4, 31, 6); leaf(273, 185, -0.85, 25, 5);
fern(36, 176, 800); fern(20, 179, 810); fern(288, 177, 820); fern(304, 173, 830);

// Two boughs in bloom. The big sprays of blossom are made of smaller tufts, each lit at the top.
const bloom = new Uint8Array(W * 60 * 4);
function blossom(cx, cy, r, seed) {
  const green = 1 - smooth(95, 155, cx) + smooth(235, 280, cx);
  for (let i = 0; i < r * 2; i++) {
    const a = i * 2.4, d = r * Math.sqrt(i / (2 * r));
    const bx = Math.round(cx + Math.cos(a) * d * 1.4), by = Math.round(cy + Math.sin(a) * d * 0.7);
    const size = 2 + hash(i, seed) * 4;
    const light = 0.44 + (cy - by) / (r * 2) + 0.22 * (hash(i, seed + 1) - 0.5);
    for (let y = -5; y <= 5; y++) for (let x = -7; x <= 7; x++) {
      const fleck = hash(bx + x, by + y);
      if (Math.hypot(x * 0.8, y * 1.2) > size + fleck * 2 - 1) continue;
      const t = light - 0.25 * y / size + 0.3 * (fleck - 0.5);
      const px = bx + x, py = by + y;
      if (!inside(px, py)) continue;
      // A few tufts are already pink. Save the rest at full bloom in the same place on a clear strip.
      const bud = green > 0.55 || hash(i, seed + 2) < 0.6;
      set(px, py, bud ? ramp(FOL, (0.32 + t * 0.48) * (1 - 0.48 * green)) : ramp(BLOOM, t * 0.82));
      const colour = ramp(BLOOM, Math.round(32 * clamp(t)) / 32);
      bloom.set([...colour.map((c) => Math.round(c * Math.round(16 * shadeAt(px, py)) / 16)), 255], (py * W + px) * 4);
    }
  }
}
for (const branch of [
  [[25, 82], [56, 49], [77, 41], [99, 22], [135, 14], [155, 3]],
  [[51, 54], [72, 52], [88, 55], [108, 48], [121, 34]],
  [[104, 20], [120, 25], [130, 23], [144, 30]],
  [[74, 43], [69, 26], [72, 5]],
  [[301, 60], [280, 40], [253, 34], [229, 12], [217, 8]],
  [[277, 39], [271, 24], [254, 8]],
]) {
  for (let dy = 0; dy < 6; dy++) {
    const line = branch.map(([x, y], i) => [x, y + Math.round(dy * (1 - i / branch.length))]);
    stroke(line, dy === 0 ? WOOD[4] : FOL[0]);
  }
}
[
  [43, 38, 13], [54, 24, 14], [70, 32, 10], [70, 11, 16], [89, 20, 10],
  [89, 48, 7], [113, 38, 6], [101, 9, 15], [122, 8, 10], [130, 22, 6], [143, 28, 4], [124, 31, 4], [134, 16, 5], [148, 4, 8],
  [282, 20, 16], [264, 10, 12], [277, 36, 7], [252, 29, 9], [237, 17, 7], [226, 4, 10],
].forEach(([x, y, r], i) => blossom(x, y, r, i + 850));

/** A stroke one pixel across, through the points in order. */
function stroke(points, colour, paint = set) {
  for (let i = 1; i < points.length; i++) {
    const [x, y] = points[i - 1], [xx, yy] = points[i], steps = Math.max(1, Math.abs(xx - x), Math.abs(yy - y));
    for (let j = 0; j <= steps; j++) paint(lerp(x, xx, j / steps), lerp(y, yy, j / steps), colour);
  }
}
TAG = RAIL;
rail([51, BX0 + 3, 126, BX0 + 82, BX0 + 127, BX1 - 4].map((x) => [x, deckY(x) + DECK - 9, deckY(x) + DECK + 2]), 5, 6);
TAG = 0;

// The banks overlap the last boards. Leave a path under the boughs for the stag.
for (const [x, y, r] of [[34, 96, 11], [46, 99, 9], [58, 99, 6], [287, 88, 10], [274, 90, 6]]) {
  clump(x, y, r, 1, 6, 900 + x);
}
fern(46, 100, 920);
fern(287, 92, 921);

// the edges fall away into the dark, the foot of the picture most, where the words of the chat lie over it
function shadeAt(x, y) {
  return (1 - 0.46 * smooth(0.43, 1.13, Math.hypot((x - CX - 8) / 190, (y - 80) / (y < 80 ? 150 : 120)))) * (1 - 0.21 * smooth(128, H, y));
}
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) dim(x, y, shadeAt(x, y));

// --- down to the palette, with an ordered dither between neighbouring colours
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
function quantized(amount) {
  const out = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 3, d = (BAYER[(y & 3) * 4 + (x & 3)] / 16 - 0.47) * amount;
    let best = 0, least = Infinity;
    for (let p = 0; p < PALETTE.length; p++) {
      const c = PALETTE[p], e = 2 * (img[i] + d - c[0]) ** 2 + 4 * (img[i + 1] + d - c[1]) ** 2 + 3 * (img[i + 2] + d - c[2]) ** 2;
      if (e < least) { least = e; best = p; }
    }
    out.set([...PALETTE[best], 255], (y * W + x) * 4);
  }
  return out;
}
const scene = quantized(4);

// As the stag passes, greens turn to peacock and the water to blue. Trade green for blue at
// equal luma (Rec. 709), leaving the lanterns and the wood warm. The moving water goes on top.
const dusk = new Uint8Array(scene.length);
for (let i = 0; i < scene.length; i += 4) {
  const r = scene[i], g = scene[i + 1], b = scene[i + 2];
  if (g <= r) continue;
  const blue = Math.min(255 - b, (g - r) * 0.43 + Math.max(0, g - b) * 0.8);
  dusk.set([r, Math.round(g - blue * 0.0722 / 0.7152), Math.round(b + blue), 255], i);
}

// --- the frames that move over it. A sheet is its frames side by side (and row under row), each a box cut from the
// scene: the whole of it, or only the part where anything moves, so that no more of the screen is drawn again than has to be.
function sheet(cols, rows, [bx, by, bw, bh], paint) {
  const out = new Uint8Array(bw * cols * bh * rows * 4);
  for (let f = 0; f < cols * rows; f++) {
    const ox = (f % cols) * bw - bx, oy = Math.floor(f / cols) * bh - by;
    paint(f, (x, y, c, a) => {
      x = Math.round(x); y = Math.round(y);
      if (!inside(x, y)) return;
      if (x < bx || y < by || x >= bx + bw || y >= by + bh) throw new Error(`${x}, ${y} is outside the sheet's box`);
      out.set([c[0], c[1], c[2], a], ((oy + y) * bw * cols + ox + x) * 4);
    });
  }
  return out;
}
/** The part of the scene that has water in it (left, top, width, height): the look's CSS lays the water's sheet over just this. */
const WET = [96, 24, 160, 156];
const FOAM = hex('#f2fff9'), SPRAY = hex('#a1edd2');
// the water, eight frames: streaks running down the falls, foam where they land, rings widening on the pond, glints,
// and the lanterns' flames drawing in now and then
const water = sheet(8, 1, WET, (f, dot) => {
  for (const [i, [x, y]] of lamps.entries()) {
    const flicker = (f + 3 * i) % 8;
    if (flicker === 2 || flicker === 5) { dot(x, y - 1, FLAME[1], 255); dot(x, y + 1, FLAME[1], 255); }
    if (flicker === 5) dot(x, y, FLAME[1], 200);
  }

  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const where = tag[y * W + x];
    if (where === UPPER || where === LOWER) {
      // each column has its own streaks, 16 pixels from one to the next, running 2 or 4 pixels a frame: back where it began after 8
      const speed = hash(x, 21) < 0.6 ? 2 : 4, at = (((y - f * speed + Math.floor(hash(x, 22) * 16)) % 16) + 16) % 16, long = 2 + Math.floor(hash(x, 23) * 5);
      if (at < long && hash(x, 24) < 0.75) dot(x, y, at === long - 1 ? FOAM : SPRAY, where === LOWER ? 150 : 120);
      else if (at === 8 && hash(x, 25) < 0.35) dot(x, y, SPRAY, 70);
    }
  }
  // foam at the foot of the lower fall's lip and where the upper one meets the pond
  for (let k = 0; k < 26; k++) { const x = LX0 + Math.floor(hash(k + f * 31, 26) * (LX1 - LX0 + 1)), y = Math.round(edgeY(x)) + Math.floor(hash(k + f * 31, 27) * 3); if (tag[y * W + x] === LOWER) dot(x, y, FOAM, 190); }
  for (let k = 0; k < 10; k++) { const x = CX - 12 + Math.floor(hash(k + f * 17, 28) * 25), y = 101 + Math.floor(hash(k + f * 17, 29) * 3); if (inside(x, y) && tag[y * W + x] === POND) dot(x, y, FOAM, 150); }
  // rings going out from where the fall lands, each frame the next ring's place of the frame before
  for (let ring = 0; ring < 4; ring++) {
    const r = (f + ring * 8) * 1.9 + 6, fade = 1 - r / 68;
    if (fade <= 0) continue;
    for (let a = 0.12; a < Math.PI - 0.12; a += 0.9 / r) { const x = Math.round(CX + Math.cos(a) * r), y = Math.round(98 + Math.sin(a) * r * 0.36); if (inside(x, y) && tag[y * W + x] === POND && hash(x >> 1, ring + 40) < 0.7) dot(x, y, SPRAY, Math.round(120 * fade)); }
  }
  // glints on the pond, each lit for two frames of the eight
  for (let k = 0; k < 46; k++) {
    const x = 112 + Math.floor(hash(k, 31) * 132), y = 100 + Math.floor(hash(k, 32) * 40), on = (f + Math.floor(hash(k, 33) * 8)) % 8;
    if (on < 2 && tag[y * W + x] === POND) { dot(x, y, FOAM, on === 0 ? 210 : 120); if (on === 0 && tag[y * W + x + 1] === POND) dot(x + 1, y, SPRAY, 130); }
  }
});
// the life of the place, thirty-two frames over eight seconds
const FLY = hex('#e8ff9a'), FLYGLOW = hex('#b9e86a'), MOTE = hex('#d2ec97');
const FLIES = [[120, 100], [141, 129], [212, 103], [233, 125], [95, 113], [257, 103], [70, 97], [62, 129], [279, 117], [191, 141], [150, 68], [214, 60], [104, 60], [246, 52], [130, 148], [228, 150]];
const life = sheet(8, 4, [0, 0, W, H], (f, dot) => {
  const turn = (2 * Math.PI * f) / 32;
  // Two koi circle one another. Each point of the spine follows the one ahead along the same oval.
  // Only paint water, so the fish pass under the lily pads and behind the posts.
  for (const offset of [0, Math.PI]) {
    const swim = (t, side, colour, alpha) => {
      const a = turn + offset - t / 16;
      const x = Math.round(177 + (21 + side) * Math.cos(a));
      const y = Math.round(118 + (9 + side) * Math.sin(a));
      if (tag[y * W + x] === POND) dot(x, y, colour, alpha);
    };
    for (let t = 0; t < 8; t += 0.5) {
      const width = t < 1 || t >= 5 ? 0 : 1;
      const patch = t < 2 || (t > 3 && t < 5);
      const colour = (offset === 0) === patch ? FLAME[0] : WHITE;
      for (let side = -width; side <= width; side++) swim(t, side, colour, side ? 158 : 220);
    }
    const flick = Math.sin(turn * 4 + offset);
    for (const side of [-1, 1]) swim(8, side + flick, FLAME[1], 170);
  }
  // Petals turn edge on, then open out. Each fades at both ends of its path so the loop has no jump.
  for (let i = 0; i < 32; i++) {
    const phase = ((f + i * 13) % 32) / 32, angle = 4 * Math.PI * phase + i;
    const x = 56 + hash(i, 101) * 222 - phase * 19 + 5 * Math.sin(angle);
    const y = 10 + hash(i, 102) * 83 + phase * 45;
    const alpha = Math.round(7 * Math.sin(phase * Math.PI)) * 32;
    if (!alpha) continue;
    dot(x, y, PINK[2], alpha);
    if (Math.abs(Math.cos(angle)) > 0.35) dot(x + 1, y + Math.sin(angle), PINK[1], alpha);
  }
  FLIES.forEach(([cx, cy], k) => {
    const x = Math.round(cx + (4 + hash(k, 90) * 6) * Math.sin(turn * (1 + (k % 2)) + hash(k, 91) * 6.3)), y = Math.round(cy + (2 + hash(k, 92) * 4) * Math.sin(turn * (1 + ((k >> 1) % 2)) + hash(k, 93) * 6.3));
    const bright = Math.sin(turn * (1 + (k % 3)) + hash(k, 94) * 6.3);
    if (bright < 0.1) return;
    dot(x, y, FLY, bright > 0.55 ? 255 : 170);
    if (bright > 0.55) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) dot(x + dx, y + dy, FLYGLOW, bright > 0.85 ? 110 : 60);
  });
  // motes: each sinks eight pixels down its shaft over the loop, brightest halfway
  for (let k = 0; k < 22; k++) {
    const x0 = 104 + hash(k, 95) * 150, y0 = 14 + hash(k, 96) * 100, phase = (f + Math.floor(hash(k, 97) * 32)) % 32, x = Math.round(x0 - phase * 0.1), y = Math.round(y0 + phase * 0.25);
    if (shaftAt(x, y) > 0.3) dot(x, y, MOTE, Math.round(120 * Math.sin((Math.PI * phase) / 32)));
  }
});

// The stag's twenty-second visit. Each frame is just a strip around the stag, from the antlers down to
// the reflection. The centre travels 1½ pixels a beat, with sixteen beats at rest in the middle.
const coat = { '#': WHITE, '+': hex('#ebfff9'), o: hex('#b4f1ef'), x: hex('#70c6cb'), '@': ROCK[0] };
const body = [
  '   ##              o++####',
  '   +#+   #########+++#####',
  '    ++####+++++++++#######',
  '     ##++++#+++#+++++####',
  '     #++#++++#+++++++####',
  '     #+++++++++++++o+###',
  '     #+++ooo+++++ooo++++',
  '     +++ooooooooxxoo+++',
  '     ++oo         oo++',
];
const profile = [
  '                     ##',
  '                     #+#     #',
  '                      #o# ####',
  '                       #####+##',
  '                       +###+@###',
  '                      o++######+#@',
  '                      o++#####+++',
  '                     o++####ooo',
  '                     o+####',
  '                    o++####',
];
const facing = [
  '                   ##         ##',
  '                    #+#     #+#',
  '                     #o#####o#',
  '                      #+++++#',
  '                      #@###@#',
  '                      o+###+o',
  '                       +###+',
  '                       o+@+o',
  '                      o+###',
  '                     o++###',
];
const stag = sheet(16, 10, [0, 0, 64, 112], (f, dot) => {
  const step = clamp(f - 8, 0, 48) + clamp(f - 72, 0, 80);
  const cx = 72 + Math.round(1.5 * step);
  const hoof = deckY(cx) + DECK - 4;
  const bob = step % 8 === 1 || step % 8 === 5 ? 1 : 0;
  const turn = f >= 60 && f < 69;
  const lift = turn ? 2 : f >= 58 && f < 71 ? 1 : 0;
  const ear = hoof - 27 + bob;
  // The near rope and its posts go in front of the legs. Mirror the outline in broken rows on the pond.
  function paint(x, y, colour) {
    x = Math.round(x); y = Math.round(y);
    const world = cx + x - 14;
    if (tag[y * W + world] !== RAIL) dot(x + 18, y - 24, colour, 255);
    const ry = 99 + Math.round((hoof - y) * 0.75);
    const ripple = Math.round(2 * Math.sin(ry * 1.7 + f * 0.7));
    if ((ry + f) % 3 && tag[ry * W + world + ripple] === POND) dot(x + 18 + ripple, ry - 24, colour, 135);
  }

  // A handful of lights wake as it passes. Each stays over its own patch of ground.
  for (let k = 0; k < 40; k++) {
    const x = Math.round(68 + hash(k, 120) * 206 + 2 * Math.sin(f / 5 + k)) - cx;
    const y = Math.round(35 + hash(k, 121) * 68 + 2 * Math.cos(f / 8 + k));
    if (Math.abs(x) > 29) continue;
    const strength = Math.round(6 * smooth(30, 8, Math.abs(x)));
    if (!strength) continue;
    dot(32 + x, y - 24, FLY, strength * 40);
    for (const dir of [-1, 1]) {
      dot(32 + x + dir, y - 24, FLYGLOW, strength * 18);
      dot(32 + x, y - 24 + dir, FLYGLOW, strength * 18);
    }
  }

  // Each leg starts two frames after the last. A hoof stays on its plank for six frames
  // while the body goes past it, then swings forward in the remaining two.
  const rest = step === 48 || step === 0 || step === 128;
  for (const [hip, offset, far] of [[7, 4, true], [21, 6, true], [7, 0, false], [21, 2, false]]) {
    const phase = (step + offset) % 8;
    const foot = hip + (rest ? (far ? 2 : -2) : [4, 2, 1, -1, -2, -4, -2, 1][phase]);
    const y = hoof - (far ? 1 : 0) - (rest ? 0 : [0, 0, 0, 0, 0, 0, 2, 3][phase]);
    const knee = Math.round(lerp(hip, foot, 0.45)) + (hip === 7 ? -2 : 1);
    const colour = far ? coat.x : coat['+'];
    stroke([[hip, ear + 17], [knee, ear + 22], [foot, y - 1], [foot, y], [foot + 1, y]], colour, paint);
    stroke([[hip - 1, ear + 17], [knee - 1, ear + 21]], far ? coat.x : coat.o, paint);
  }
  function draw(rows, top) {
    rows.forEach((row, y) => [...row].forEach((p, x) => {
      if (p !== ' ') paint(x, top + y, p === '@' && y === 4 && f % 43 === 15 ? coat.o : coat[p]);
    }));
  }
  draw(body, ear + 10);
  for (let y = 0; y < lift; y++) stroke([[21, ear + 9 - y], [25, ear + 9 - y]], coat['+'], paint);
  draw(turn ? facing : profile, ear - lift);
  const antlers = [
    [[26, 2], [24, -2], [18, -4], [12, -9], [11, -13]],
    [[19, -4], [18, -8], [18, -12]],
    [[24, -2], [22, -6], [23, -9]],
    [[27, 2], [30, -3], [30, -10], [28, -14]],
    [[30, -3], [34, -6], [35, -10]],
    [[30, -6], [27, -8]],
  ];
  antlers.forEach((branch, i) => {
    const points = branch.map(([x, y]) => [x + (turn && i >= 3 ? 2 : 0), ear - lift + y]);
    stroke(points, GOLD[1], paint);
    const [x, y] = points.at(-1);
    if ((f + 4 * i) % 24 < 3) {
      stroke([[x - 1, y], [x + 1, y]], WHITE, paint);
      stroke([[x, y - 2], [x, y + 2]], WHITE, paint);
    }
  });
});

// --- out: PNGs with a palette
function png(width, height, rgba) {
  const colours = new Map(), index = new Uint8Array(width * height);
  for (let i = 0; i < width * height; i++) {
    const key = ((rgba[i * 4] << 24) | (rgba[i * 4 + 1] << 16) | (rgba[i * 4 + 2] << 8) | rgba[i * 4 + 3]) >>> 0;
    if (!colours.has(key)) colours.set(key, colours.size);
    index[i] = colours.get(key);
  }
  if (colours.size > 256) throw new Error(`${colours.size} colours, more than a palette holds`);
  const rows = Buffer.alloc((width + 1) * height);
  for (let y = 0; y < height; y++) rows.set(index.subarray(y * width, (y + 1) * width), y * (width + 1) + 1);
  const chunk = (type, data) => {
    const out = Buffer.alloc(12 + data.length);
    out.writeUInt32BE(data.length, 0); out.write(type, 4, 'latin1'); data.copy(out, 8);
    out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0); head.writeUInt32BE(height, 4); head[8] = 8; head[9] = 3;
  const keys = [...colours.keys()], clear = keys.some((k) => (k & 255) !== 255);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head),
    chunk('PLTE', Buffer.from(keys.flatMap((k) => [k >>> 24, (k >>> 16) & 255, (k >>> 8) & 255]))),
    ...(clear ? [chunk('tRNS', Buffer.from(keys.map((k) => k & 255)))] : []),
    chunk('IDAT', deflateSync(rows, { level: 9 })), chunk('IEND', Buffer.alloc(0)),
  ]);
}
const files = {
  scene: png(W, H, scene), dusk: png(W, H, dusk), bloom: png(W, 60, bloom), stag: png(16 * 64, 10 * 112, stag),
  water: png(WET[2] * 8, WET[3], water), life: png(W * 8, H * 4, life),
};
const out = process.argv.indexOf('--out');
const dir = out > 0 ? process.argv[out + 1] : fileURLToPath(new URL('../src/client/themes/pixel-grove', import.meta.url));
mkdirSync(dir, { recursive: true });
for (const [name, data] of Object.entries(files)) writeFileSync(`${dir}/${name}.png`, data);
console.log(Object.entries(files).map(([name, data]) => `${name} ${data.length} bytes`).join(', '));
