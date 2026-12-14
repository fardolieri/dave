// Draws the pictures of the look "Pixel grove" (src/client/themes/fd-pixel-grove.css): a clearing in a dark forest, 320
// by 180 pixels. The water and the life in the clearing loop all the time. The stag and the lanterns share a clock.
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
const WOOD = ['#130e1f', '#251728', '#402231', '#65363f', '#8f484e', '#b36d56', '#cd8c71', '#efc3a0'].map(hex);
const OAK = ['#0c1114', '#1a1b18', '#2c2d22', '#47472e', '#666439', '#8e874c', '#b0a765', '#ded68f'].map(hex);
const SUNLIT_OAK = ['#0b1417', '#1c231d', '#343c25', '#565f31', '#808941', '#aab556', '#c8d378', '#eeedac'].map(hex);
const ROCK = ['#0d1628', '#142239', '#1e344d', '#2b4961', '#3f6177', '#578691', '#76a7a4'].map(hex);
const PINK = ['#b9477a', '#ee79a6', '#ffb5d0'].map(hex), GOLD = ['#e3bd47', '#fff0a3'].map(hex), WHITE = hex('#fff9ea');
const BLUE = ['#2c59c2', '#5794ee', '#a9d1ff'].map(hex), FLAME = ['#f08a2e', '#ffcf74', '#fff4c8'].map(hex), CYAN = ['#2fd9cb', '#aefcef'].map(hex);
const BLOOM = ['#351b43', '#67234e', '#a42e60', '#d84b78', '#fc7392', '#ffabb2', '#ffe4d0'].map(hex);
const HAZE = ['#526565', '#677d76', '#85a092', '#adbda2', '#cad5bb', '#e8dfbf', '#fceacb'].map(hex);
const PALETTE = [hex('#040a10'), hex('#081f22'), ...BLOOM, ...FOL, ...TEAL, ...MIST, ...WOOD, ...ROCK, ...PINK, ...GOLD, WHITE, ...BLUE, ...FLAME, ...CYAN, ...HAZE];

// --- the canvas: full colour while painting, and for each pixel which water or foreground detail last wrote it
const img = new Float32Array(W * H * 3), tag = new Uint8Array(W * H);
const UPPER = 1, POND = 2, LOWER = 3, FOREGROUND = 4, BRIDGE = 8;
// How much air lies in front of the last brush stroke. Keep the mist in the pictures,
// so the browser has no extra layer to draw. The banks come closer toward the bottom.
const depth = new Float32Array(W * H);
let distance = () => 1;
let TAG = 0;
const inside = (x, y) => x >= 0 && y >= 0 && x < W && y < H;
function set(x, y, c, a = 1) {
  x = Math.round(x); y = Math.round(y);
  if (!inside(x, y)) return;
  const i = (y * W + x) * 3;
  img[i] += (c[0] - img[i]) * a; img[i + 1] += (c[1] - img[i + 1]) * a; img[i + 2] += (c[2] - img[i + 2]) * a;
  tag[y * W + x] = TAG;
  depth[y * W + x] = distance(y);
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
const backdrop = (x, y) => { const g = gapLight(x, y), base = mix([10, 35, 44], [5, 14, 19], y / H), light = mix([48, 132, 174], [247, 204, 149], g); return [base[0] + light[0] * g, base[1] + light[1] * g, base[2] + light[2] * g]; };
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
  return Math.min(d + 0.13 * (noise2(x / 8, y / 4) - 0.5), spill);
};
const BX0 = 84, BX1 = 272, DECK = 11;
/** The far edge of the bridge's deck: rising a little to the right, sagging in its middle. */
const deckY = (x) => Math.round(80 - ((x - BX0) * 9) / (BX1 - BX0) + 5.2 * Math.sin(Math.PI * clamp((x - BX0) / (BX1 - BX0))));
/** The light that falls through the gap, in shafts, from the right. As the sun drops the beams reach farther across the bridge. */
const SUN = [CX + 58, -96];
const SHAFTS = [[-0.5, 0.03, 0.4], [-0.41, 0.05, 0.75], [-0.31, 0.02, 0.45], [-0.21, 0.055, 1], [-0.1, 0.03, 0.6], [-0.01, 0.04, 0.5], [0.07, 0.02, 0.3]];
const shaftAt = (x, y) => {
  const a = Math.atan2(x + 0.15 * y - SUN[0], y - SUN[1]);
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
    return clamp(0.32 + 0.6 * ((dx * lx + dy * ly) / r)) + (noise2(x / 4, y / 3 + n) - 0.5) * 0.18;
  };
  const within = (x, y) => { const dx = (x - cx) / 1.3, dy = y - cy; return Math.hypot(dx, dy) <= r * (0.8 + 0.2 * Math.sin(Math.atan2(dy, dx) * 6 + n) + 0.14 * (hash(x >> 1, (y >> 1) + n) - 0.5)); };
  for (let y = Math.floor(cy - r - 2); y <= cy + r + 2; y++) for (let x = Math.floor(cx - r * 1.3 - 2); x <= cx + r * 1.3 + 2; x++) {
    if (within(x, y)) set(x, y, FOL[Math.round(lerp(lo, hi, clamp(shade(x, y))))]);
  }
  // leaves: short slanted strokes a step lighter than what they lie on
  for (let k = 0; k < r * r * 0.06; k++) {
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
distance = () => 0.79;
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
// A broken shelf of slate. Each slab has a sloping top, a dark face and a wet edge toward the gap.
function slab(cx, cy, width, height, moss) {
  const facing = cx < CX ? 1 : -1;
  for (let dx = -width; dx <= width; dx++) {
    const x = cx + dx, u = dx * facing / width;
    const top = cy + Math.round(height * (0.11 * Math.abs(u) + 0.13 * Math.max(0, -u)) + noise1(x / 3) * 1.6);
    const rim = top + Math.max(1, Math.round(height * 0.24 * (1 - u * u)));
    const seam = noise1(x / 3 + cy) > 0.66;
    const face = u > 0.65 ? 4 : u < -0.5 || seam ? 1 : 2;
    // Keep the slate visible through the moss. It grows in patches and trails farther down cracks.
    const cover = moss ? 0.24 + 0.56 * noise1(x / 5 + cy) : 0;
    for (let y = top; y <= cy + height; y++) {
      if (Math.abs(u) > 0.76 && y > cy + height * (1.55 - Math.abs(u))) continue;
      const shelf = smooth(rim + 2, top - 1, y);
      const stone = mix(ROCK[face], ROCK[seam ? 3 : 5], shelf);
      const growth = smooth(rim + (seam ? 6 : 3), top, y);
      set(x, y, mix(stone, ramp(FOL, 0.28 + 0.34 * shelf), cover * growth));
    }
    // A few strands hang over the water and interrupt the reflections.
    if (moss && cy >= 100 && hash(x, cy) < 0.3) {
      for (let k = 1; k < hash(x, cy + 1) * 7; k++) set(x, rim + k, FOL[k < 3 ? 5 : 4]);
    }
  }
}
for (const [x, y, w, h] of [[152, 34, 12, 21], [201, 28, 12, 20], [211, 43, 9, 17], [146, 54, 13, 26], [200, 56, 13, 22]]) slab(x, y, w, h, true);

// Water splits over a ledge, then fans out behind the bridge. Only the exposed water gets moving streaks.
function cascade(cx, lip, foot, radius, drift) {
  TAG = UPPER;
  for (let y = lip; y < foot; y++) {
    const t = (y - lip) / (foot - lip), mid = cx + drift * Math.sqrt(t);
    const width = radius * (1 - 0.2 * Math.sin(t * Math.PI) + 0.28 * t * t);
    for (let x = Math.floor(mid - width); x <= mid + width; x++) {
      const u = (x - mid) / width;
      if (Math.abs(u) > 1 || (Math.abs(u) > 0.87 && noise2(x, y / 5) < 0.32)) continue;
      const strand = noise2(x * 0.8, y / 13 + hash(x, 3) * 5);
      const foam = Math.max(smooth(3, 0, y - lip), smooth(foot - 5, foot, y + hash(x, 75) * 2));
      set(x, y, ramp(TEAL, 0.41 + 0.29 * strand + 0.4 * foam + 0.17 * u * u - 0.2 * t));
    }
  }
  TAG = 0;
  stroke([[cx - radius - 1, lip], [cx + radius + 1, lip]], TEAL[10]);
  glow(cx + drift, foot, radius + 3, 4, [95, 220, 200], 0.42);
}
cascade(181, 31, 51, 8, -1);
slab(166, 46, 8, 11, true);
slab(194, 43, 8, 15, true);
cascade(193, 47, 74, 2, 1);
cascade(181, 50, 90, 8, -2);
cascade(207, 48, 62, 1, 1);
slab(185, 49, 3, 6, false);
slab(154, 68, 11, 12, true);
slab(197, 64, 10, 12, true);
// its spray, rising behind the bridge
glow(CX + 1, 95, 22, 9, [150, 225, 200], 0.5);
// bushes on the ledges and at the rock's foot
distance = () => 0.66;
[[CX - 42, 37, 7], [CX - 62, 53, 7], [CX + 52, 37, 8], [CX + 73, 53, 7], [CX - 21, 23, 5], [CX + 27, 22, 6], [98, 84, 9], [264, 79, 9], [CX - 33, 39, 5], [CX + 62, 40, 5]].forEach(([x, y, r], i) => clump(x, y, r, 2, 9, 300 + i));

// the trees that stand around the clearing, and the canopy that closes over it but for the gap
distance = () => 0.54;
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
distance = (y) => 0.13 + 0.44 * smooth(146, 88, y);
for (let x = 0; x < W; x++) {
  const top = Math.round(groundTop(x)), edge = Math.round(edgeY(x));
  for (let y = top; y < edge; y++) {
    const lit = Math.exp(-(((x - CX + 12) / 100) ** 2) - ((y - 118) / 34) ** 2);
    set(x, y, ramp(FOL.slice(2, 11), 0.2 + 0.44 * lit + (noise2(x / 15, y / 8) - 0.5) * 0.16 + (y === top ? 0.14 : 0)));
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
for (let k = 0; k < 130; k++) {
  const x = Math.floor(hash(k, 500) * W), y = Math.floor(lerp(groundTop(x) + 2, edgeY(x) - 1, hash(k, 501)));
  if (pondAt(x, y) < 1.08) continue;
  const lit = Math.exp(-(((x - CX + 12) / 100) ** 2) - ((y - 118) / 34) ** 2), c = ramp(FOL.slice(3, 12), 0.25 + 0.43 * lit + hash(k, 502) * 0.1);
  set(x, y, c); set(x - 1, y - 1, c); if (hash(k, 503) < 0.6) set(x + 1, y - 1, c); if (hash(k, 504) < 0.3) set(x, y - 2, c);
}

// the pond: deep at its shores, bright in its middle, lines of light lying on it
TAG = POND;
for (let y = 90; y < 156; y++) for (let x = 100; x < 256; x++) {
  const d = pondAt(x, y);
  if (d >= 1) continue;
  let t = 0.16 + 0.46 * (1 - d) ** 0.8 + (noise2(x / 14, y / 4) - 0.5) * 0.08;
  if (y % 3 === 0 && hash(x >> 3, y * 13) < 0.12) t += 0.09;
  if (pondAt(x, y - 1) >= 1) t = 0.02; // the far shore's shadow on the water
  set(x, y, ramp(TEAL.slice(0, 10), t));
}
// A broken reflection, broad under the falls, tapering between the lilies.
for (let y = 100; y < 128; y++) {
  const centre = CX + Math.round(5 * noise1(y / 3) - 2);
  const width = Math.round((128 - y) * (0.18 + hash(y, 30) * 0.35));
  const strength = (0.08 + 0.22 * hash(y, 32)) * (128 - y) / 28;
  for (let x = centre - width; x <= centre + width; x++) if (pondAt(x, y) < 1) add(x, y, [90, 150, 130], strength);
}
TAG = 0;
// Shallow water and mossy stepping stones along the shore.
for (const [x, y, w, h] of [[116, 117, 6, 5], [124, 120, 4, 3], [141, 130, 6, 4], [228, 107, 7, 5], [220, 124, 6, 5], [212, 129, 4, 3]]) {
  slab(x, y, w, h, true);
  stroke([[x - w + 1, y + h], [x + w - 1, y + h]], TEAL[3]);
}
// Notched pads with a dark underside and a narrow crescent of reflected sky.
for (const [cx, cy, r, bloom] of [[133, 111, 6, 0], [142, 116, 4, 0], [149, 124, 7, 1], [136, 125, 3, 0],
  [204, 108, 6, 2], [217, 115, 5, 0], [209, 120, 3, 0], [199, 128, 5, 0], [155, 106, 3, 0]]) {
  const dir = cx < CX ? 1 : -1;
  for (let dy = -4; dy <= 4; dy++) for (let dx = -r; dx <= r; dx++) {
    if (dx * dx + dy * dy * 3 > r * r || (dx > 0 && Math.abs(dy) < dx * 0.35)) continue;
    const x = cx + dx * dir, y = cy + dy;
    set(x, y + 2, TEAL[1]);
    set(x, y + 1, FOL[3]);
    const rim = dx * dx + (dy - 1) ** 2 * 3 > r * r;
    set(x, y, FOL[rim ? 9 : dy < 0 ? (dx - dy > 1 ? 8 : 7) : dy === 0 && dx < 0 ? 5 : 6]);
  }
  const bottom = cy + Math.floor(r / Math.sqrt(3)) + 2;
  stroke([[cx - 2, bottom], [cx + 2, bottom]], TEAL[6]);
  if (bloom) {
    const petals = bloom === 1 ? PINK : [TEAL[6], TEAL[9], WHITE];
    for (const dir of [-1, 1]) {
      stroke([[cx, cy - 1], [cx + 4 * dir, cy - 4]], petals[1]);
      stroke([[cx, cy - 2], [cx + dir, cy - 5]], petals[2]);
    }
    set(cx, cy - 3, WHITE); set(cx, cy - 2, GOLD[1]); set(cx, cy - 1, petals[0]);
  }
}
for (const [x, y] of [[118, 112], [131, 127], [224, 122], [232, 115], [156, 137]]) {
  for (let i = 0; i < 10; i++) {
    const base = x + i, tall = 2 + Math.floor(hash(base, 71) * 7);
    const tip = base + Math.round(4 * hash(base, 72) - 2);
    stroke([[base, y], [tip, y - tall]], FOL[i % 3 + 5]);
    if (tall > 6) stroke([[tip, y - tall], [tip, y - tall - 2]], WOOD[5]);
  }
}

// the bridge: old planks laid slantwise, no two ending alike, a rail of posts and rope on either side, its legs in the pond
distance = () => 0.32;
// Run the deck behind the foreground trunks. In the shade stay on the wood ramp: dimming the
// planks to near black turned the last few into one solid rectangle in the reduced palette.
TAG = BRIDGE;
for (let x = 20; x < W - 20; x++) {
  const far = deckY(x);
  const shade = 1 - smooth(30, 104, x) * smooth(296, 246, x);
  for (let y = far + DECK; y < far + DECK + 3; y++) set(x, y, WOOD[y === far + DECK ? 2 : 1]);
  for (let y = far; y < far + DECK; y++) {
    const along = x - BX0 + Math.round((y - far) * 0.4), plank = Math.floor(along / 6);
    if (y - far < (hash(plank, 15) < 0.25 ? 1 : 0)) continue;
    const grain = (hash(plank, 12) - 0.5) * 0.2;
    const seam = along - plank * 6;
    const bevel = y - far < 2 ? 0.06 : y - far > 8 ? -0.06 : 0;
    const value = 0.49 - 0.16 * shade + grain + bevel;
    set(x, y, ramp(WOOD, seam === 0 ? value - 0.2 : value));
    if (y === far + DECK - 1 && seam > 0) {
      const end = y + 1 + Math.round(hash(plank, 17) * 2);
      for (let py = y + 1; py <= end; py++) set(x, py, ramp(WOOD, value - 0.1));
      set(x, end + 1, WOOD[1]);
    }
  }
  // The deck shades the banks and the far shore. Spray catches light in the middle.
  const shadow = 16 + 5 * noise1(x / 12) - 8 * smooth(34, 8, Math.abs(x - CX));
  for (let dy = 3; dy < shadow; dy++) dim(x, far + DECK + dy, 0.29 + 0.71 * smooth(4, shadow, dy));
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
    for (let dx = -1; dx <= 2; dx++) {
      set(x + dx, top + 2, WOOD[wood - 2]);
      set(x + dx, top + 1, WOOD[dx === 0 ? rope : wood]);
    }
    set(x, top + 3, WOOD[rope]);
    const next = posts[i + 1];
    if (next) for (let s = 2; s < next[0] - x; s++) set(x + s, lerp(top + 1, next[1] + 1, s / (next[0] - x)) + 3.6 * Math.sin((Math.PI * s) / (next[0] - x)), WOOD[rope]);
  });
}
const FAR = [];
for (let x = BX0 + 6 - 52; x <= BX1; x += 26) FAR.push([x, deckY(x) - 8, deckY(x)]);
rail(FAR, 3, 4);
// In daylight, the panes of the hanging lanterns catch a little of the waterfall.
const lamps = [FAR[3], FAR[7]].map(([x, y]) => [x + 7, y - 8]);
for (const [cx, cy] of lamps) {
  const side = cx < CX ? 1 : -1;
  for (let y = -6; y < 8; y++) { set(cx - 7, cy + y, WOOD[4]); set(cx - 6, cy + y, WOOD[2]); }
  for (let dx = -7; dx <= 2; dx++) set(cx + dx, cy - 6, WOOD[3]);
  for (let dx = -3; dx <= 3; dx++) {
    set(cx + dx, cy - 4, WOOD[1]);
    set(cx + dx, cy + 4, WOOD[1]);
    if (Math.abs(dx) === 3) continue;
    for (let dy = -3; dy <= 3; dy++) {
      const rim = Math.abs(dx) === 2 || Math.abs(dy) === 3;
      set(cx + dx, cy + dy, rim ? ROCK[0] : MIST[dx === side ? 5 : 3]);
    }
  }
  for (let dx = -2; dx <= 2; dx++) {
    set(cx + dx, cy - 5, WOOD[2]);
    set(cx + dx, cy + 5, WOOD[2]);
  }
  set(cx + side, cy - 2, MIST[8]); set(cx, cy - 1, MIST[5]);
  set(cx, cy + 6, WOOD[3]); set(cx, cy + 7, WOOD[2]); set(cx, cy + 8, WOOD[4]);
}

// The lower cascade pours around a moss-covered spur. The streams narrow as they fall.
distance = () => 0.09;
TAG = LOWER;
for (let x = LX0 - 2; x <= LX1; x++) {
  const lip = Math.round(edgeY(x)) - 1;
  for (let y = lip; y < H; y++) {
    const t = (y - lip) / 40;
    const inset = Math.min(x - LX0 + 2, LX1 - x);
    if (inset < t * 4 + noise2(x, y / 6) - 0.9) continue;
    const flow = noise2(x * 0.9, y / 12 + hash(x, 4) * 5);
    set(x, y, ramp(TEAL, y - lip < 2 ? 0.95 : 0.4 + 0.39 * flow + (inset < 3 ? 0.1 : 0) - 0.18 * t));
  }
}
TAG = 0;
for (let y = 140; y < H; y++) {
  const w = Math.round(2 + 3 * smooth(141, 171, y) + noise1(y / 6));
  for (let dx = -w; dx <= w; dx++) set(CX + 3 + dx, y, ROCK[Math.abs(dx) === w ? 4 : hash(dx, y >> 3) < 0.4 ? 1 : 0]);
}
slab(CX + 4, 134, 6, 9, true);
slab(LX0 - 4, 137, 5, 6, true);
ivy(CX + 6, 140, 16, 7);
ivy(LX0 - 2, 140, 11, 6);

// what grows in the clearing: flowers on the banks, mushrooms that give their own light
distance = (y) => 0.10 + 0.23 * smooth(145, 90, y);
function flowers(cx, cy, wide, high, count, n, kinds) {
  for (let k = 0; k < count; k++) {
    const x = cx + Math.round((hash(k, n) - 0.5) * wide), y = cy + Math.round((hash(k, n + 1) - 0.5) * high), [petal, heart] = kinds[k % kinds.length];
    if (pondAt(x, y) > 1.12 && y < edgeY(x) - 3 && y > groundTop(x) + 3) flower(x, y, petal, heart, hash(k, n + 2) < 0.55);
  }
}
const ROSE = [PINK[1], PINK[2]], LILAC = [PINK[2], WHITE], PALE = [WHITE, MIST[7]], SKY = [BLUE[1], BLUE[2]];
flowers(98, 125, 30, 13, 15, 600, [ROSE, ROSE, LILAC]);
flowers(228, 132, 26, 9, 10, 610, [PALE]);
flowers(52, 143, 38, 9, 13, 620, [SKY]);
flowers(264, 110, 16, 8, 6, 630, [ROSE]);
flowers(138, 138, 22, 7, 7, 640, [LILAC, PALE]);
flowers(282, 140, 24, 10, 9, 650, [SKY, PALE]);
flowers(74, 108, 20, 8, 6, 660, [PALE, LILAC]);
// Bell caps in small colonies, with a bright rim and a single spot on top.
function mushroom(x, y, size, cap) {
  stroke([[x - 1, y + size], [x, y + 1]], MIST[8]);
  for (let dx = -size; dx <= size; dx++) {
    const h = Math.round(size * 0.75 * (1 - (dx / size) ** 2));
    for (let dy = -h; dy <= 0; dy++) set(x + dx, y + dy, cap[dy === -h ? 1 : 0]);
    set(x + dx, y + 1, cap[0], 0.45);
  }
  set(x - 1, y - 1, WHITE);
}
const SHROOMS = [[249, 133, 3], [255, 131, 2], [259, 136, 2], [95, 140, 2], [100, 138, 3], [121, 160, 2], [235, 166, 2]];
for (const [x, y, r] of SHROOMS) mushroom(x, y, r, CYAN);
for (const [x, y, r] of [[178, 136, 2], [183, 133, 3], [187, 136, 1], [71, 126, 2], [75, 128, 1]]) mushroom(x, y, r, PINK);
for (const [x, y] of [[79, 132], [94, 146], [154, 143], [240, 145], [269, 126], [108, 116]]) fern(x, y, 850 + x);

// the light: the shafts through the gap, the spray of the lower fall and the mist under it, the mushrooms
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) add(x, y, [203, 202, 166], 0.32 * shaftAt(x, y) * (1 - 0.7 * smooth(70, 100, y)));
glow(178, Math.round(edgeY(178)) + 2, 22, 6, [150, 225, 200], 0.3);
glow(178, H, 44, 16, [150, 225, 200], 0.5);
for (let y = 150; y < H; y++) for (let x = 0; x < W; x++) add(x, y, [70, 150, 130], 0.34 * smooth(154, 184, y) * (0.45 + 0.55 * noise1(x / 27 + 6)));
SHROOMS.forEach(([x, y]) => glow(x, y, 5, 4, [40, 220, 200], 0.3));

// A limb follows a crooked line of centres. Give each cross section a dark belly, a ridge of
// bark and a broken rim of moss on the side that catches the light.
function limb(points, shade) {
  for (let j = 1; j < points.length; j++) {
    const [x0, y0, r0] = points[j - 1], [x1, y1, r1] = points[j];
    const length = Math.hypot(x1 - x0, y1 - y0);
    const dx = (y1 - y0) / length, dy = (x0 - x1) / length;
    for (let t = 0; t <= length; t += 0.4) {
      const x = lerp(x0, x1, t / length), y = lerp(y0, y1, t / length);
      const radius = lerp(r0, r1, t / length);
      for (let k = -radius; k <= radius; k += 0.5) {
        const px = Math.round(x + dx * k), py = Math.round(y + dy * k);
        const edge = radius - Math.abs(k);
        const lit = k * (dx * (x < CX ? 1 : -1) - dy) >= 0;
        const moss = noise2(px / 5, py / 6) > 0.48;
        let c = hash(Math.floor(edge), j) < 0.4 ? WOOD[1] : FOL[0];
        if (lit && edge < 3) c = moss ? FOL[4] : WOOD[2];
        if (lit && edge < 1) c = moss ? FOL[7] : WOOD[4];
        set(px, py, c.map((v) => v * shade));
      }
    }
  }
}
// Trails of ivy drape from the boughs and the bridge.
function ivy(x, y, length, tone) {
  for (let i = 0; i < length; i++) {
    const vx = x + Math.round(1.3 * Math.sin(i / 4 + x));
    set(vx, y + i, FOL[tone - 2]);
    if (i % 3) continue;
    const dir = i % 2 ? 1 : -1;
    set(vx + dir, y + i, FOL[tone]);
    set(vx + dir, y + i + 1, FOL[tone - 1]);
    set(vx + 2 * dir, y + i + 1, FOL[tone + 1]);
  }
}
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

// The foreground trunks lean away from the crossing, then fork into buttress roots.
distance = () => 0.014;
TAG = FOREGROUND;
for (const left of [true, false]) {
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < 20 + 6 * noise1(y / 14); x++) set(left ? x : W - 1 - x, y, FOL[0]);
  }
  const branch = (points) => limb(points.map(([x, y, r]) => [left ? x : W - x, left ? y : y - 10, r]), 0.93);
  branch([[11, 0, 27], [28, 38, 20], [21, 78, 14], [27, 105, 17], [20, 142, 25]]);
  branch([[24, 87, 10], [38, 59, 8], [45, 28, 6], [60, 9, 2]]);
  if (left) branch([[21, 98, 13], [39, 119, 8], [57, 123, 4], [69, 133, 1]]);
  else branch([[24, 90, 11], [35, 112, 7], [47, 126, 4], [61, 127, 1]]);
  branch([[13, 114, 18], [32, 137, 11], [58, 152, 5], [left ? 88 : 67, 155, 1]]);
  branch([[30, 129, 8], [53, 134, 5], [64, 142, 1]]);
  branch([[16, 136, 18], [41, 154, 11], [49, 181, 2]]);
  for (const [x, y] of [[19, 124], [30, 143], [37, 154], [12, 165]]) {
    clump(left ? x : W - x, left ? y : y - 8, 14, 0, 4, 810 + x);
  }
}
// Small shelves of luminous fungus mark the bark.
for (const [x, y, dir] of [[33, 74, 1], [38, 109, 1], [288, 57, -1], [285, 103, -1]]) {
  for (const [dx, dy, size] of [[0, 0, 5], [-2, 4, 3], [-3, -3, 2]]) {
    for (let k = 0; k < size; k++) {
      const px = x + dir * (dx + k);
      set(px, y + dy, k === size - 1 ? CYAN[1] : CYAN[0]);
      set(px, y + dy + 1, TEAL[4]);
    }
  }
  glow(x + dir * 2, y, 7, 6, [40, 220, 200], 0.36);
}

// Paint each spray in two seasons, with the same outline. The lower tufts hang from the
// branch, split into lobes and leave gaps between their leaves. Save the pink on a clear strip.
const bloom = new Uint8Array(W * 60 * 4);
function blossom(cx, cy, r, seed) {
  const green = 1 - smooth(95, 155, cx) + smooth(235, 280, cx);
  for (let i = 0; i < r * 2; i++) {
    const a = i * 2.4, d = r * Math.sqrt(i / (2 * r));
    const bx = Math.round(cx + Math.cos(a) * d * 1.4), by = Math.round(cy + Math.sin(a) * d * 0.7);
    const size = 1.6 + hash(i, seed) * 3.6;
    const light = 0.44 + (cy - by) / (r * 2) + 0.21 * (hash(i, seed + 1) - 0.5);
    const bud = green > 0.55 || hash(i, seed + 2) < 0.6;
    function petal(x, y, t) {
      const px = bx + x, py = by + y;
      if (!inside(px, py) || py >= 60) return;
      set(px, py, bud ? ramp(FOL, (0.32 + t * 0.48) * (1 - 0.48 * green)) : ramp(BLOOM, t * 0.82));
      const colour = ramp(BLOOM, Math.round(32 * clamp(t)) / 32);
      const shade = Math.round(16 * shadeAt(px, py)) / 16;
      bloom.set([...colour.map((c) => Math.round(c * shade)), 255], (py * W + px) * 4);
    }
    for (let y = -5; y <= 6; y++) for (let x = -7; x <= 7; x++) {
      const fleck = hash(bx + x, by + y);
      const lobes = 0.8 * Math.cos(5 * Math.atan2(y, x) + i);
      if (Math.hypot(x * 0.8, y * 1.15) > size + lobes + fleck - 0.5) continue;
      // Shade a few petals together so the spray reads as a single shape.
      const shade = noise2((bx + x) / 2.5, (by + y) / 2);
      petal(x, y, light - 0.25 * y / size + 0.2 * (shade - 0.5));
    }
    if (size > 3 && i % 2 === 0) {
      for (const [x, y] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) petal(x, y, light + 0.2 - y * 0.13);
      petal(0, 0, light - 0.14);
    }
  }
}
// Forks of the flowering trees. Leave windows of sky under the low branches.
distance = () => 0.115;
limb([[23, 85, 8], [48, 55, 5], [72, 43, 4], [91, 24, 3], [135, 14, 2], [155, 3, 0.5]], 0.93);
limb([[42, 63, 5], [60, 54, 4], [79, 58, 2], [107, 47, 2], [122, 33, 0.5]], 0.91);
limb([[104, 20, 3], [124, 26, 2], [144, 30, 0.5]], 0.85);
limb([[72, 43, 4], [64, 32, 3], [72, 5, 1]], 0.85);
limb([[304, 70, 9], [280, 46, 5], [256, 39, 3], [229, 12, 2], [217, 8, 1]], 0.91);
limb([[284, 49, 4], [270, 24, 3], [254, 8, 1]], 0.92);
for (const [x, y, len] of [[62, 54, 16], [69, 55, 7], [92, 48, 14], [96, 48, 8], [105, 45, 17], [242, 25, 16], [254, 37, 22], [261, 38, 14], [273, 42, 18]]) ivy(x, y, len, 6);
[
  [43, 38, 13], [54, 24, 14], [70, 32, 10], [70, 11, 16], [89, 20, 10],
  [75, 53, 4], [88, 48, 6], [99, 49, 3], [110, 40, 5], [101, 9, 15], [122, 8, 10], [130, 22, 6], [143, 28, 4], [124, 31, 4], [134, 16, 5], [148, 4, 8],
  [282, 20, 16], [264, 10, 12], [277, 36, 7], [263, 37, 4], [251, 31, 7], [237, 17, 7], [226, 4, 10],
].forEach(([x, y, r], i) => blossom(x, y, r, i + 850));

/** A stroke one pixel across, through the points in order. */
function stroke(points, colour, paint = set) {
  for (let i = 1; i < points.length; i++) {
    const [x, y] = points[i - 1], [xx, yy] = points[i], steps = Math.max(1, Math.abs(xx - x), Math.abs(yy - y));
    for (let j = 0; j <= steps; j++) paint(lerp(x, xx, j / steps), lerp(y, yy, j / steps), colour);
  }
}
TAG = FOREGROUND | BRIDGE;
rail([51, BX0 + 3, 126, BX0 + 82, BX0 + 127, BX1 - 4].map((x) => [x, deckY(x) + DECK - 9, deckY(x) + DECK + 2]), 5, 6);
TAG = FOREGROUND;
// A few vines wrap the near rope and spill over the planks.
distance = () => 0.24;
for (const [x, len] of [[82, 11], [87, 16], [90, 7], [208, 7], [211, 13], [215, 8], [248, 10]]) {
  ivy(x, deckY(x) + 4, len, 6);
}

// The banks overlap the last boards. Leave a path under the boughs for the stag.
distance = () => 0.04;
for (const [x, y, r] of [[41, 118, 7], [47, 124, 5], [277, 114, 7], [269, 119, 5], [34, 96, 11], [46, 99, 9], [58, 99, 6], [287, 88, 10], [274, 90, 6]]) {
  clump(x, y, r, 1, 6, 900 + x);
}
fern(46, 100, 920);
fern(54, 133, 922);
fern(269, 136, 923);
fern(287, 92, 921);
TAG = 0;

// the edges fall away into the dark, the foot of the picture most, where the words of the chat lie over it
function shadeAt(x, y) {
  return (1 - 0.46 * smooth(0.43, 1.13, Math.hypot((x - CX - 8) / 190, (y - 80) / (y < 80 ? 150 : 120)))) * (1 - 0.21 * smooth(128, H, y));
}
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  // Break the shade into pools, with a bright strip down the falls and across the pond.
  // Soften the brightest patches of afternoon light without losing detail in the shade.
  const i = (y * W + x) * 3;
  const peak = Math.max(img[i], img[i + 1], img[i + 2]);
  const canopy = noise2((x + y * 0.45) / 22, y / 12);
  const side = smooth(16, 107, Math.abs(x - CX + (y - 85) * 0.3));
  const shade = (0.27 + 0.24 * side + 0.38 * (canopy - 0.5)) * (1 - smooth(22, 149, peak));
  dim(x, y, shadeAt(x, y) * (1 - shade - 0.08 * smooth(24, 125, peak)));
}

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
    // Keep the grain and seams, but give the bridge its own olive wood. The same
    // shafts that light the falls pick out yellow-green patches on the boards.
    let colour = PALETTE[best];
    if (tag[y * W + x] & BRIDGE) {
      const tone = WOOD.indexOf(colour);
      if (tone >= 0) colour = mix(OAK[tone], SUNLIT_OAK[tone], Math.round(4 * smooth(0.08, 0.95, shaftAt(x, y))) / 4).map(Math.round);
    }
    out.set([...colour, 255], (y * W + x) * 4);
  }
  return out;
}

// Forest veil. Use the existing grain and shafts of light to choose shades of sage on the
// bridge and jade in the pond. Keep the strongest light in the pool below the dark falls.
const PINES = ['#121919', '#0f1b1b', '#0b1f1c', '#08251f', '#0a2e20', '#0f3926', '#144730', '#216143', '#428356', '#58aa71', '#80c381'].map(hex);
const SKY_LIGHT = ['#0a1f1d', '#07251f', '#0a2e20', '#0f3926', '#164d37', '#24724e', '#3d915f', '#58b780', '#6dc186', '#9eda9a'].map(hex);
const SLATE = ['#111a19', '#0b1f1c', '#092620', '#0e3530', '#143e34', '#1b4d3b', '#266044', '#39795d', '#489772'].map(hex);
const JADE = ['#0d211d', '#0a302b', '#093b39', '#0b5148', '#146757', '#218164', '#2d9a70', '#45b182', '#5bbf95', '#71c7a2', '#afdfc3'].map(hex);
const SAGE = ['#131b19', '#212c22', '#2c493a', '#3c6e53', '#588562', '#729d64', '#80a066', '#9da978', '#c9ce91'].map(hex);
const BARK = ['#111919', '#141d1b', '#222721', '#333827', '#4d4e2f', '#727048', '#afaa76'].map(hex);
const MOSS = ['#121919', '#091e1c', '#07251f', '#082921', '#0b2f24', '#0c3c25', '#144730', '#2d6147', '#62895d'].map(hex);
const bell = (v) => Math.exp(-v * v);
const luma = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const accent = ([r, g, b]) => (r > g * 1.13 && r > 80) || (r > 86 && g > 89 && b < r * 0.8) || (b > g * 1.32 && b > 115);

function forest(x, y, colour) {
  const pos = y * W + x, layer = tag[pos], far = depth[pos], leaf = bloom[pos * 4 + 3] > 0;
  const [r, g, b] = colour, light = luma(colour), shaft = shaftAt(x, y);
  const clearing = smooth(7, 110, x) * smooth(318, 235, x);
  const opening = bell((x - CX - 4 + y * 0.035) / 24);
  let shade;
  if (layer === UPPER) {
    shade = ramp(JADE, 0.9 * ((light - 30) / 338 + 0.07 + 0.065 * opening));
  } else if (layer === POND) {
    const pool = bell((x - CX - 6 + 0.33 * (y - 120)) / 31) * bell((y - 129) / 20);
    shade = ramp(JADE, 0.86 * ((light - 14) / 275 + 0.25 * pool + 0.115 * smooth(103, 139, y) + 0.025 * shaft));
  } else if (layer === LOWER) {
    shade = ramp(JADE, 0.86 * clamp((light - 39) / 253 + 0.129 + 0.205 * bell((y - 159) / 10)));
  } else if (layer & BRIDGE) {
    const board = y - deckY(x);
    if (board >= 0 && board < DECK - 1 && !(layer & FOREGROUND)) {
      const centre = bell((x - CX + 6 + 0.16 * (y - 82)) / 62);
      shade = ramp(SAGE, (light / 365 + 0.03 + centre * 0.234 + 0.065 * shaft) * (0.46 + 0.46 * clearing));
    } else if (board < -7 && g > r * 1.25) {
      shade = ramp(SLATE, light / 216); // the lantern glass
    } else {
      shade = ramp(BARK, (light / 240 + 0.055) * (0.71 + 0.35 * clearing));
    }
  } else if (leaf || (y < 62 && far < 0.2)) {
    shade = ramp(PINES, (0.33 * smooth(8, 40, light) + light / 362) * (0.76 + 0.32 * opening));
  } else if (y < 91 && far > 0.45) {
    if (far > 0.88 || y < 28) {
      const slit = bell((x - CX - 2 + 0.4 * y) / (17 + y * 0.44));
      shade = ramp(SKY_LIGHT, light / 281 * (0.31 + 0.63 * slit + 0.051 * shaft) + 0.07 * smooth(12, 75, light));
    } else {
      shade = ramp(SLATE, (light / 270 + 0.058 + 0.027 * shaft) * (0.62 + 0.24 * clearing));
    }
  } else if (y > 88 && y < 145 && far > 0.08 && (light > 168 || accent(colour))) {
    // Leave small patches of pink, primrose and blue along the banks.
    const yellow = x > 60 && x < 110 && y < 140 && x % 23 < 9 && r > g;
    shade = mix(ramp(MOSS, 0.45), yellow ? mix(colour, [247, 216, 119], 0.8) : mix(colour, [198, 196, 139], 0.14), 0.39 + 0.47 * clearing);
  } else if ((far < 0.05 || y > 143) && g > b * 0.78 && b > g * 0.82 && light > 98) {
    shade = mix(ramp(JADE, light / 283), colour, 0.31);
  } else if (r > g * 1.05) {
    shade = ramp(BARK, (light - 8) / 154);
  } else {
    shade = ramp(MOSS, ((light - 9) / 166 + 0.069 + 0.025 * shaft) * (0.69 + 0.31 * clearing));
    if (y < 140 && light > 14 && g > r * 1.35) shade = mix(shade, colour, 0.19 * smooth(10, 55, light));
    if (far < 0.05 && light > 13) shade = mix(shade, ramp(PINES, (light - 10) / 115), 0.24);
  }
  if ((layer === 0 || layer === FOREGROUND) && y > 65 && y < 145 && light < 168 && far > 0.08) {
    shade = mix(shade, [77, 146, 91], 0.145 * bell((y - 124) / 12) * bell((x - CX - 3) / 55));
  }

  // A low ribbon across the water and a second one in the spray, behind the bridge.
  const falls = bell((x - CX - 4) / 53);
  const ground = bell((y - 103 + 4 * noise2(x / 43, y / 9)) / 9) * clearing;
  const drift = bell((y - 75 + 6 * noise2(x / 39, y / 7)) / 20) * falls;
  const air = (far * 0.58 * clearing + 0.26 * ground + 0.38 * drift + 0.31 * shaft * falls) * smooth(0.03, 0.38, far);
  return { shade, mist: 0.3 * air * (0.51 + 0.64 * noise2(x / 25, y / 6)) };
}

// Nearby shades of mist share a swatch so the clearing still fits in an indexed PNG.
function swatch(swatches, colour) {
  const [r, g, b] = colour.map(Math.round);
  let best, least = 9 ** 2 + 1;
  for (const c of swatches) {
    const error = (r - c[0]) ** 2 + (g - c[1]) ** 2 + (b - c[2]) ** 2;
    if (error < least) { best = c; least = error; }
  }
  if (best) return best;
  const next = [r, g, b];
  swatches.push(next);
  return next;
}

// Keep a little of Old Grove's colour in the mist, including under the stag's moving shade.
const OLD_GROVE_SHARE = 0.30, HAZE_GREEN = [85, 138, 111];
const dayColours = [], duskColours = [];
const scene = quantized(1), dusk = new Uint8Array(scene.length);
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  const i = (y * W + x) * 4;
  const original = scene.subarray(i, i + 3);
  const { shade, mist } = forest(x, y, original);
  const day = mix(mix(shade, HAZE_GREEN, mist), original, OLD_GROVE_SHARE);

  // The same mask that cools the clearing lets the mist part around the stag.
  // Bring out the wet stone and water in the light, leaving the deep shade alone.
  const lit = smooth(32, 130, luma(original)) * smooth(0, 0.4, depth[y * W + x]);
  const clear = mix(shade, HAZE_GREEN, mist * 0.35);
  const [r, g, b] = swatch(duskColours, mix(clear, original, OLD_GROVE_SHARE + 0.18 * lit));
  scene.set(swatch(dayColours, day), i);
  dusk.set([Math.round(r * 0.85), Math.round(g * 0.92), Math.min(255, Math.round(b * 1.18 + 13)), 255], i);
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
const FOAM = hex('#83cda5'), SPRAY = hex('#55b491');
// the water, eight frames: streaks running down the falls, foam where they land, rings widening on the pond, glints
const water = sheet(8, 1, WET, (f, dot) => {
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const where = tag[y * W + x];
    if (where === UPPER || where === LOWER) {
      // each column has its own streaks, 16 pixels from one to the next, running 2 or 4 pixels a frame: back where it began after 8
      const speed = hash(x, 21) < 0.6 ? 2 : 4, at = (((y - f * speed + Math.floor(hash(x, 22) * 16)) % 16) + 16) % 16, long = 2 + Math.floor(hash(x, 23) * 5);
      if (at < long && hash(x, 24) < 0.75) dot(x, y, at === long - 1 ? FOAM : SPRAY, where === LOWER ? 90 : 50);
    }
  }
  // Drops thrown off the shelf arc back down into the spray.
  for (let k = 0; k < 4; k++) {
    const t = ((f + k * 3) % 8) / 8;
    const x = 181 + (k % 2 ? -1 : 1) * (3 + hash(k, 79) * 5 + t * 5);
    const y = 50 - Math.sin(Math.PI * t) * (2 + 3 * hash(k, 80)) + t * 2;
    dot(x, y, FOAM, Math.round(220 * Math.sin(Math.PI * t)));
  }
  // foam at the foot of the lower fall's lip and where the upper one meets the pond
  for (let k = 0; k < 12; k++) { const x = LX0 + Math.floor(hash(k + f * 31, 26) * (LX1 - LX0 + 1)), y = Math.round(edgeY(x)) + Math.floor(hash(k + f * 31, 27) * 3); if (tag[y * W + x] === LOWER) dot(x, y, FOAM, 190); }
  for (let k = 0; k < 5; k++) { const x = CX - 12 + Math.floor(hash(k + f * 17, 28) * 25), y = 101 + Math.floor(hash(k + f * 17, 29) * 3); if (inside(x, y) && tag[y * W + x] === POND) dot(x, y, FOAM, 150); }
  // rings going out from where the fall lands, each frame the next ring's place of the frame before
  for (let ring = 0; ring < 4; ring++) {
    const r = (f + ring * 8) * 1.9 + 6, fade = 1 - r / 68;
    if (fade <= 0) continue;
    for (let a = 0.12; a < Math.PI - 0.12; a += 0.9 / r) { const x = Math.round(CX + Math.cos(a) * r), y = Math.round(98 + Math.sin(a) * r * 0.36); if (inside(x, y) && tag[y * W + x] === POND && hash(x >> 1, ring + 40) < 0.7) dot(x, y, SPRAY, Math.round(70 * fade)); }
  }
  // glints on the pond, each lit for two frames of the eight
  for (let k = 0; k < 14; k++) {
    const x = 112 + Math.floor(hash(k, 31) * 132), y = 100 + Math.floor(hash(k, 32) * 40), on = (f + Math.floor(hash(k, 33) * 8)) % 8;
    if (on < 2 && tag[y * W + x] === POND) { dot(x, y, FOAM, on === 0 ? 145 : 80); if (on === 0 && tag[y * W + x + 1] === POND) dot(x + 1, y, SPRAY, 130); }
  }
});
// the life of the place, thirty-two frames over eight seconds
const FLY = hex('#e8ff9a'), FLYGLOW = hex('#b9e86a'), MOTE = hex('#d2ec97');
const FLIES = [[120, 100], [141, 129], [212, 103], [233, 125], [95, 113], [257, 103], [70, 97], [62, 129], [279, 117], [191, 141], [150, 68], [214, 60], [104, 60], [246, 52], [130, 148], [228, 150]];
const CORAL = hex('#ff826d');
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
      const colour = (offset === 0) === patch ? CORAL : WHITE;
      for (let side = -width; side <= width; side++) swim(t, side, colour, side ? 158 : 220);
    }
    const flick = Math.sin(turn * 4 + offset);
    for (const side of [-1, 1]) swim(8, side + flick, BLOOM[5], 170);
  }
  // Petals turn edge on, then open out. Each fades at both ends of its path so the loop has no jump.
  // Keep eight paths, one starting each second, mostly above the fireflies.
  for (let i = 2; i < 32; i += 4) {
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
  for (let k = 0; k < 10; k++) {
    const x0 = 104 + hash(k, 95) * 150, y0 = 14 + hash(k, 96) * 100, phase = (f + Math.floor(hash(k, 97) * 32)) % 32, x = Math.round(x0 - phase * 0.1), y = Math.round(y0 + phase * 0.25);
    if (shaftAt(x, y) > 0.3) dot(x, y, MOTE, Math.round(120 * Math.sin((Math.PI * phase) / 32)));
  }
});

// Two fireflies rise from the banks, one a few beats behind the other. When each reaches
// the glass, the flame catches, then the light spreads over the wood and the water below.
const AMBER = hex('#ff8245');
const LANTERNS = [88, 40, 176, 96];
const lanterns = sheet(16, 10, LANTERNS, (f, dot) => {
  for (const [i, [cx, cy]] of lamps.entries()) {
    const arrive = 23 + 20 * i, leave = 126 + 16 * i;
    const age = f - arrive, dir = i ? 1 : -1;
    const flame = smooth(-1, 2, age) * smooth(leave + 6, leave, f);
    const pool = smooth(0, 7, age) * smooth(leave + 10, leave, f);
    if (flame || pool) {
      const flicker = (f + 3 * i) % 8;
      const deck = deckY(cx) + 4;
      for (let dy = -20; dy <= 32; dy++) for (let dx = -32; dx <= 32; dx++) {
        const x = cx + dx, y = cy + dy;
        if (Math.abs(dx) <= 2 && Math.abs(dy) <= 3) {
          const wick = (!dx || age < 5) && Math.abs(dy) <= (flicker === 2 || flicker === 5 ? 1 : 2);
          const edge = Math.abs(dx) === 2 || Math.abs(dy) === 3;
          dot(x, y, edge ? AMBER : wick ? WHITE : FLAME[1], Math.round(255 * flame));
          continue;
        }
        const halo = Math.exp(-(dx * dx + dy * dy) / 85);
        const boards = Math.exp(-((dx / 16) ** 2) - ((y - deck) / 5) ** 2);
        const light = 0.76 * halo + 0.48 * boards;
        const alpha = Math.round(16 * pool * light);
        if (alpha) dot(x, y, boards > halo ? FLAME[1] : AMBER, alpha * 15);
      }
      for (let y = 100; y < 132; y += 2) {
        const middle = cx + Math.round(2 * Math.sin(y * 1.3 + flicker * Math.PI / 4));
        for (let x = middle - 3; x <= middle + 3; x++) {
          const ripple = (1 - (y - 100) / 32) * (1 - Math.abs(x - middle) / 4);
          if (tag[y * W + x] === POND) dot(x, y, FLAME[1], Math.round(12 * pool * ripple) * 15);
        }
      }
    }
    const away = age < 0 ? -age / 19 : (f - leave) / 16;
    if (away <= 0 || away >= 1) continue;
    const x = cx + dir * (24 * away + 4 * Math.sin(away * 10));
    const y = cy + 36 * away - 7 * Math.sin(away * 6);
    const pulse = Math.round(8 * smooth(1, 0.7, away) * (0.8 + 0.2 * Math.cos(away * 15)));
    dot(x, y, WHITE, pulse * 31);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) dot(x + dx, y + dy, FLY, pulse * 22);
  }
});

// The stag's twenty-second visit. Each frame is just a strip around the stag, from the antlers down to
// the reflection. The centre travels two pixels a beat, with sixteen beats at rest in the middle.
const coat = { '#': WHITE, '+': hex('#ebfff9'), o: hex('#b4f1ef'), x: hex('#70c6cb'), '@': ROCK[0] };
const body = [
  '                   o++####',
  '      ######     ++#######',
  '     ##+#########+########',
  '    ##++++#+++#++++++####',
  '    #+++#++++++++++++####',
  '    #+++++++++++++o++###',
  '    #+++ooo+++++ooo++++',
  '    ++++ooooooooxxoo+++',
  '     ++oo        xoo++',
  '      +o           o++',
];
const profile = [
  '                    ##',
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
  '                   ##          ##',
  '                    #+#      #+#',
  '                     #o######o#',
  '                      #++++++#',
  '                      o@####@o',
  '                      oo+##+o',
  '                      o++##+o',
  '                      o+o@@o',
  '                     o++#oo#',
  '                    o++####',
];
const stag = sheet(16, 10, [0, 0, 64, 112], (f, dot) => {
  const step = Math.min(f, 64) + Math.max(0, f - 80);
  const cx = 16 + 2 * step;
  const hoof = deckY(cx) + DECK - 4;
  const bob = step % 8 === 1 || step % 8 === 5 ? 1 : 0;
  const turn = f >= 68 && f < 77;
  // Dip the head under the boughs, lifting it clear in the middle of the bridge.
  const duck = Math.round(4 * (1 - smooth(52, 94, cx) + smooth(211, 255, cx)));
  const lift = turn ? 2 : f >= 66 && f < 79 ? 1 : -duck;
  const ear = hoof - 27 + bob;
  // The trunks, low boughs and near rope hide the stag as it walks behind them.
  // Mirror the outline in broken rows on the pond.
  function paint(x, y, colour) {
    x = Math.round(x); y = Math.round(y);
    const world = cx + x - 14;
    if (!inside(world, y)) return;
    if (!(tag[y * W + world] & FOREGROUND)) dot(x + 18, y - 24, colour, 255);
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

  // Six beats with the hoof on one board, two in the air. The hocks fold back,
  // the front knees forward. On the slope each foot takes its height from its own plank.
  const rest = step === 64;
  for (const [hip, offset, far] of [[7, 4, true], [21, 6, true], [7, 0, false], [21, 2, false]]) {
    const phase = (step + offset) % 8, hind = hip === 7;
    const foot = hip + (rest ? (far ? 2 : -2) : [5, 3, 1, -1, -3, -5, -2, 2][phase]);
    const ground = deckY(cx + foot - 14) + DECK - (far ? 5 : 4);
    const raised = rest || phase < 6 ? 0 : phase === 6 ? 2 : 3;
    const y = ground - raised;
    const knee = Math.round(lerp(hip, foot, 0.4)) + (hind ? -2 : raised);
    const colour = far ? coat.x : coat['+'];
    stroke([[hip, ear + 17], [knee, ear + 22 - raised], [foot - 1, y - 2], [foot, y]], colour, paint);
    stroke([[hip - 1, ear + 17], [knee - 1, ear + 21 - raised]], far ? coat.x : coat.o, paint);
    paint(foot + 1, y, GOLD[1]);
  }
  // A flick of the tail and a row of pale spots along the back.
  const tail = f % 29 < 4 ? 8 : 10;
  stroke([[6, ear + 13], [2, ear + tail]], WHITE, paint);
  stroke([[5, ear + 13], [2, ear + tail + 1]], coat.o, paint);
  function draw(rows, top) {
    rows.forEach((row, y) => [...row].forEach((p, x) => {
      if (p !== ' ') paint(x, top + y, p === '@' && y === 4 && f % 43 === 15 ? coat.o : coat[p]);
    }));
  }
  draw(body, ear + 10);
  for (let y = 0; y < lift; y++) stroke([[21, ear + 9 - y], [25, ear + 9 - y]], coat['+'], paint);
  draw(turn ? facing : profile, ear - lift);
  // The beams spread as the head turns. Keep the inner tines clear of the ears.
  for (const side of [-1, 1]) {
    const span = turn ? 0.92 : side < 0 ? 1.15 : 0.7;
    const branches = [
      [[1, 2], [3, -2], [8, -4], [11, -8], [11, -12], [10, -14]],
      [[4, -2], [5, -6], [4, -9]],
      [[8, -4], [8, -9], [7, -11]],
      [[11, -8], [14, -10], [15, -13]],
    ];
    branches.forEach((branch, i) => {
      const points = branch.map(([x, y]) => [26 + side * Math.round(x * span) - Math.round(y * duck / 16), ear - lift + y]);
      stroke(points, GOLD[1], paint);
      const [x, y] = points.at(-1);
      if ((f + 6 * i + 3 * side) % 24 < 2) {
        stroke([[x - 1, y], [x + 1, y]], WHITE, paint);
        stroke([[x, y - 2], [x, y + 2]], WHITE, paint);
      }
    });
  }
});

// --- out: PNGs with a palette. Let some of the mist show through the pink and the
// little lights by taking down their alpha here, once, before the browser sees them.
function png(width, height, rgba, opacity = 1) {
  const colours = new Map(), index = new Uint8Array(width * height);
  for (let i = 0; i < width * height; i++) {
    const alpha = Math.round(rgba[i * 4 + 3] * opacity);
    const key = ((rgba[i * 4] << 24) | (rgba[i * 4 + 1] << 16) | (rgba[i * 4 + 2] << 8) | alpha) >>> 0;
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
  scene: png(W, H, scene), dusk: png(W, H, dusk), bloom: png(W, 60, bloom, 0.83), stag: png(16 * 64, 10 * 112, stag),
  lanterns: png(16 * LANTERNS[2], 10 * LANTERNS[3], lanterns, 0.92),
  water: png(WET[2] * 8, WET[3], water), life: png(W * 8, H * 4, life, 0.88),
};
const out = process.argv.indexOf('--out');
const dir = out > 0 ? process.argv[out + 1] : fileURLToPath(new URL('../src/client/themes/pixel-grove', import.meta.url));
mkdirSync(dir, { recursive: true });
for (const [name, data] of Object.entries(files)) writeFileSync(`${dir}/${name}.png`, data);
console.log(Object.entries(files).map(([name, data]) => `${name} ${data.length} bytes`).join(', '));
