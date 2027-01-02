// GLOAM: a quiet island at the end of the day, walked by whoever of the call is in it (ADR 0014). This is what is the
// same for everyone: the land, grown from a number; the hour and the weather, read off the Room's clock, so no app has to
// tell another; how a wayfarer moves; and what goes from player to player. Runtime-neutral: plain data only. Metres and
// seconds throughout, y up, the sea at 0, -z north.

/** The land is a square this many metres across, its middle at 0, 0; past its edge there is only sea. */
export const LAND = 512;
/** Nobody gets farther from the middle than this, by boat or swimming. */
export const SEA = 640;
/** The land's height is known at the corners of cells this wide, and runs straight between them. */
export const CELL = 2;
const N = LAND / CELL;
export const SEED = 4117;

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

/** A number from 0 to 1 for two whole ones, whole-number arithmetic alone: the same in every browser. */
export function hash(x: number, y: number, seed = SEED): number {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(seed | 0, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  h = Math.imul(h ^ (h >>> 16), 2246822519);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}

/** Soft noise, 0 to 1. */
export function noise(x: number, y: number, seed = SEED): number {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  return mix(mix(hash(ix, iy, seed), hash(ix + 1, iy, seed), u), mix(hash(ix, iy + 1, seed), hash(ix + 1, iy + 1, seed), u), v);
}
function fbm(x: number, y: number, octaves: number, seed: number): number {
  let sum = 0, amp = 0.5, all = 0;
  for (let i = 0; i < octaves; i++) { sum += amp * noise(x, y, seed + i * 17); all += amp; amp *= 0.5; x = x * 2.03 + 11.3; y = y * 2.03 - 7.1; }
  return sum / all;
}

/** Where everyone comes in: a flat place at the wood's edge, open to the west, where the sun goes into the sea. */
export const CAMP = { x: -96, z: 26 } as const;
/**
 * The hall over the camp: eight walls around a hearth under one tall roof, its door to the west, so the last sun falls in.
 * `ground`: the terrace it stands on, `floor`: how high its boards lie over that. `half`: from its middle to a wall's
 * inside, `thick`: the wall, `door`: half the doorway's width, `lintel`: its height over the floor.
 */
export const HALL = { x: -79, z: 30, ground: 7.4, floor: 0.34, half: 5.2, thick: 0.36, door: 0.85, lintel: 2.15 } as const;
/** Its roof from the eaves to the smoke hole: how far from the middle, how high over the floor. Flat below, steep above, like a wayfarer's hat. */
export const ROOF: readonly (readonly [number, number])[] = [[6.6, 2.3], [5.2, 2.85], [3.6, 4.2], [2.0, 6.3], [0.6, 8.7]];
/** How far a spot is from the hall's middle, measured toward the nearest wall. */
export function hallOff(x: number, z: number): number {
  const a = Math.abs(x - HALL.x), b = Math.abs(z - HALL.z);
  return Math.max(a, b, (a + b) * Math.SQRT1_2);
}
/** The roof's height over the floor, so far from the middle. */
export function roofAt(off: number): number {
  let i = 1;
  while (i < ROOF.length - 1 && off < ROOF[i]![0]) i++;
  const [a, h] = ROOF[i - 1]!, [b, k] = ROOF[i]!;
  return mix(k, h, (off - b) / (a - b));
}
/** Whether a spot is under the hall's roof and between its walls. */
export const housed = (x: number, y: number, z: number): boolean => { const off = hallOff(x, z); return off < HALL.half + HALL.thick && y < HALL.ground + HALL.floor + roofAt(off) && y > HALL.ground - 1; };
/** Whether a spot is in a wall or the roof, or within `near` of them: nothing sees through there. The doorway is free. */
export function walled(x: number, y: number, z: number, near: number): boolean {
  const off = hallOff(x, z), up = y - HALL.ground - HALL.floor;
  if (off > ROOF[0]![0] + near || up < -0.3) return false;
  if (Math.abs(up - roofAt(off)) < near + 0.25) return true;
  return off > HALL.half - near && off < HALL.half + HALL.thick + near && up < roofAt(off) && !(x < HALL.x && Math.abs(z - HALL.z) < HALL.door - near && up < HALL.lintel - near);
}
/** The mountain. Near its top, in a bowl open to the west with a horn of rock behind it, stand the stones. `bowl`: how high that lies, `foot`: how far from its middle the mountain ends. */
export const TOR = { x: 74, z: -78, bowl: 78, foot: 86 } as const;
/** Over this it is snow that lies, not grass. */
export const SNOW = 47;
/** How high the mountain is `r` metres from its middle, were it smooth: steeper toward the top. */
const slope = (r: number): number => { const t = clamp((TOR.foot - r) / (TOR.foot - 13), 0, 1); return 6 + (TOR.bowl - 6) * (0.35 * t + 0.65 * t * t); };
/** The way up it, from the bowl down: around it once and a bit, nowhere steeper than one goes easily. */
export const CLIMB: readonly (readonly [x: number, z: number, y: number])[] = (() => {
  const out: [number, number, number][] = [], step = 4;
  let r = 9, a = 3.6;
  while (r < TOR.foot - 8) {
    const y = slope(r);
    out.push([TOR.x + Math.cos(a) * r, TOR.z + Math.sin(a) * r, y]);
    let to = r + 0.02;
    while (y - slope(to) < 0.285 * step && to < r + step * 0.96) to += 0.02;
    a -= Math.sqrt(step * step - (to - r) ** 2) / to;
    r = to;
  }
  return out;
})();
/** Rocks the sea left standing before the coast. */
export const STACKS = [
  { x: -214, z: 80, size: 1.05, turn: 0.4, kind: 0 }, { x: -223, z: 90, size: 0.65, turn: 2.1, kind: 1 }, { x: -228, z: -14, size: 0.9, turn: 1.2, kind: 2 },
  { x: -141, z: -156, size: 1, turn: 3, kind: 1 }, { x: 22, z: -181, size: 1.15, turn: 0.9, kind: 0 }, { x: 33, z: -188, size: 0.7, turn: 0.3, kind: 2 },
  { x: 163, z: 120, size: 1.75, turn: 0.86, kind: 2 }, { x: 12, z: 202, size: 0.85, turn: 2.6, kind: 0 }, { x: 226, z: -66, size: 1.1, turn: 0.2, kind: 1 },
] as const;
/** Where each of them stands in the water, and how thick it is there: one is a tower, one a needle, and one a gate, wide enough to sail through. A boat goes round them (core/gloamboat.ts). */
export const STACK_FEET: readonly { x: number; z: number; r: number }[] = STACKS.flatMap((s) =>
  ([[[0, 0, 2.5], [2.9, 1.2, 1.7]], [[0, 0, 1.7], [3.5, 0.5, 1.4], [-2.6, 1.9, 1.3]], [[-3.5, 0, 2], [3.9, 0.3, 1.4]]] as const)[s.kind].map(([a, b, r]) =>
    ({ x: s.x + (Math.cos(s.turn) * a + Math.sin(s.turn) * b) * s.size, z: s.z + (Math.cos(s.turn) * b - Math.sin(s.turn) * a) * s.size, r: r * s.size })));
/** An old boat, half in the sand. */
export const WRECK = { x: -199, z: -46, turn: 0.55 } as const;
/** The tarn in the middle of the wood. */
export const TARN = { x: 34, z: 62, r: 30 } as const;

/**
 * The old beacon on the cape in the north-west: a round tower of `wide` metres from its middle to its wall, standing at
 * `ground`, its top `high` over that, where a fire burns. Around it goes a stair of `stair` metres, once, from the ground
 * at `from` (an angle, x toward z) to its top.
 */
export const BEACON = { x: -194, z: -86, ground: 8.6, wide: 2.7, stair: 1.35, high: 9, from: 0.95 } as const;
/** What is left of an old house of stone, deep in the wood south of the tarn: `r` metres around it nothing big grows. */
export const RUIN = { x: -4, z: 112, r: 9, ground: 6.4, turn: 0.35 } as const;

/** The land as it grew, before the places on it were made: metres over the sea. */
function wild(x: number, z: number): number {
  // An island whose coast wanders: how far in from it, 1 in the middle, below 0 out at sea.
  const angle = noise(x / 90 + 40, z / 90 + 40, SEED + 5) * 74 + noise(x / 31, z / 31, SEED + 6) * 20;
  const inland = 1 - (Math.sqrt(x * x * 0.82 + z * z * 1.12) + angle - 40) / 205;
  const hills = fbm(x / 118, z / 118, 5, SEED);
  // Long backs of rock, sharp on top.
  const ridge = 1 - Math.abs(2 * fbm(x / 150 + 9, z / 150 - 4, 4, SEED + 90) - 1);
  const up = smooth(0.02, 0.62, inland);
  let h = mix(-14, 2.2, smooth(-0.32, 0.12, inland));
  h += up * (hills * 21 - 5 + ridge * ridge * ridge * 30 * smooth(0.25, 0.8, inland));
  return h;
}

/** Height over the sea at a corner of a cell. */
function grown(x: number, z: number): number {
  let h = wild(x, z);
  const d = (p: { x: number; z: number }) => Math.sqrt((x - p.x) ** 2 + (z - p.z) ** 2);
  const camp = d(CAMP);
  h = mix(5.2 + 0.03 * camp, h, smooth(13, 44, camp));
  // From the fire the land falls to the west, a wide shallow vale, so the sun is seen going into the sea.
  const west = CAMP.x - x, aside = Math.abs(z - CAMP.z + 0.12 * west);
  const vale = smooth(2, 16, west) * (1 - smooth(14 + 0.3 * west, 34 + 0.62 * west, aside));
  h = mix(h, Math.min(h, 5.2 - 0.062 * Math.max(0, west - 6)), vale);
  // And a valley leads toward the mountain, so that it is seen from there, over the path to it.
  const far = Math.sqrt((TOR.x - CAMP.x) ** 2 + (TOR.z - CAMP.z) ** 2), ux = (TOR.x - CAMP.x) / far, uz = (TOR.z - CAMP.z) / far, along = (x - CAMP.x) * ux + (z - CAMP.z) * uz, off = Math.abs((x - CAMP.x) * uz - (z - CAMP.z) * ux);
  const cut = smooth(8, 26, along) * (1 - smooth(120, 165, along)) * (1 - smooth(10 + 0.1 * along, 32 + 0.2 * along, off + 14 * (noise(x / 24, z / 24, SEED + 93) - 0.5)));
  h = mix(h, Math.min(h, 7.6 + 0.085 * along), cut);
  h = mix(HALL.ground, h, smooth(8, 16, d(HALL)));
  const tor = d(TOR);
  if (tor < TOR.foot + 14) {
    const u = x - TOR.x, v = z - TOR.z, bare = smooth(12, 30, tor) * smooth(TOR.foot, 50, tor);
    // Backs of rock run down it, gullies between them; over the bowl's east and north side stands the horn.
    const back = 1 - Math.abs(2 * fbm(x / 34 + 3, z / 34 + 70, 4, SEED + 91) - 1);
    let m = slope(tor) + bare * ((back - 0.62) * 34 + (fbm(x / 11, z / 11, 3, SEED + 92) - 0.5) * 7);
    m += 27 * Math.exp(-((u - 17) ** 2 + (v + 13) ** 2) / 120) + 13 * Math.exp(-((u - 3) ** 2 + (v + 24) ** 2) / 60) + 9 * Math.exp(-((u - 24) ** 2 + (v - 8) ** 2) / 50);
    m = mix(TOR.bowl + 0.05 * u, m, smooth(11.5, 17, tor));
    // The way up is cut into it.
    let near = 1e9, high = 0;
    for (let i = 1; i < CLIMB.length; i++) {
      const [ax, az, ay] = CLIMB[i - 1]!, [bx, bz, by] = CLIMB[i]!, dx = bx - ax, dz = bz - az, t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1), off = (x - ax - dx * t) ** 2 + (z - az - dz * t) ** 2;
      if (off < near) { near = off; high = mix(ay, by, t); }
    }
    m = mix(high, m, smooth(2.2, 7.5, Math.sqrt(near)));
    h = mix(m, h, smooth(TOR.foot - 22, TOR.foot + 12, tor));
  }
  // What fell from the rocks before the coast lies around their feet, up to the water: the sea breaks on it.
  for (const s of STACK_FEET) { const off = d(s); if (off < 2.9 * s.r) h = Math.max(h, mix(0.7, h, smooth(0.5 * s.r, 2.9 * s.r, off))); }
  // The cape under the beacon is a knoll, steeper toward the sea.
  const cape = d(BEACON);
  if (cape < 26) h = mix(BEACON.ground, h, smooth(5.5, 15 + 8 * smooth(-0.6, 0.8, (x - BEACON.x) / Math.max(cape, 1)), cape + 5 * (noise(x / 7, z / 7, SEED + 95) - 0.5) * smooth(6, 10, cape)));
  h = mix(RUIN.ground, h, smooth(6, 15, d(RUIN)));
  const tarn = d(TARN);
  h = mix(-3.4 + 5.4 * smooth(6, TARN.r, tarn), h, smooth(TARN.r - 2, TARN.r + 30, tarn));
  return h;
}

/** Every corner's height, row by row from the north-west: (N + 1) squared of them. */
export type Land = { readonly n: number; readonly heights: Float32Array };
export function growLand(): Land {
  const heights = new Float32Array((N + 1) * (N + 1));
  for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) heights[j * (N + 1) + i] = grown(i * CELL - LAND / 2, j * CELL - LAND / 2);
  return { n: N, heights };
}

/** How high the ground is at a spot. */
export function groundAt(land: Land, x: number, z: number): number {
  const u = clamp((x + LAND / 2) / CELL, 0, land.n - 1e-3), v = clamp((z + LAND / 2) / CELL, 0, land.n - 1e-3);
  const i = Math.floor(u), j = Math.floor(v), s = u - i, t = v - j, w = land.n + 1, h = land.heights;
  const a = h[j * w + i]!, b = h[j * w + i + 1]!, c = h[(j + 1) * w + i]!, d = h[(j + 1) * w + i + 1]!;
  // The two triangles the cell is drawn as (client/gloamland.ts), so nobody's feet sink in.
  return s + t <= 1 ? a + (b - a) * s + (c - a) * t : d + (c - d) * (1 - s) + (b - d) * (1 - t);
}
/**
 * The jetty on the west beach: it runs out along -x from `x`, `long` metres, its boards `top` over the sea, `half` wide to
 * either side of `z`; its last `head` metres are wider. A ramp of `ramp` metres leads up from the sand. The ladder out of
 * the water is on its north side (-z), `ladder` metres out. The boat lies at its south side, `berth`, bow to the open sea.
 */
export const JETTY = { x: -178, z: 30, long: 27, half: 1.1, top: 1.05, ramp: 2.4, head: 5, broad: 2.3, ladder: 24.5, berth: { x: -200.5, z: 34.1 } } as const;
/** How high its boards are there, or null beside it. */
export function jettyAt(x: number, z: number): number | null {
  const out = JETTY.x - x, side = Math.abs(z - JETTY.z);
  if (out < 0 || out > JETTY.long || side > (out > JETTY.long - JETTY.head ? JETTY.broad : JETTY.half)) return null;
  return JETTY.top * Math.min(1, 0.35 + (0.65 * out) / JETTY.ramp);
}
/** How high the beacon's stones are there, over its foot: its stair, once around it, and its top; or null beside it. */
export function beaconAt(x: number, z: number): number | null {
  const u = x - BEACON.x, v = z - BEACON.z, off = Math.sqrt(u * u + v * v);
  if (off > BEACON.wide + BEACON.stair) return null;
  if (off < BEACON.wide) return BEACON.high;
  const turn = (Math.atan2(v, u) - BEACON.from) / (Math.PI * 2);
  // It starts with a flat stone, and ends in a landing where one steps onto the top.
  return BEACON.high * clamp((turn - Math.floor(turn) - 0.06) / 0.86, 0, 1);
}
/** What stops one up there: the low wall around its top, but for where the stair comes in, and the fire's basket. */
export function beaconPosts(): Post[] {
  const out: Post[] = [{ x: BEACON.x, z: BEACON.z, r: 0.55, over: true }];
  for (let i = 0; i < 28; i++) { const t = (i + 0.5) / 28, a = BEACON.from + t * Math.PI * 2; if (t < 0.9) out.push({ x: BEACON.x + Math.cos(a) * (BEACON.wide - 0.15), z: BEACON.z + Math.sin(a) * (BEACON.wide - 0.15), r: 0.15, over: true }); }
  return out;
}
/** How high one stands there: on the ground, on the jetty, on the beacon, on the hall's boards, or on the step at its door. */
export function floorAt(land: Land, x: number, z: number): number {
  const y = groundAt(land, x, z), planks = jettyAt(x, z), stones = beaconAt(x, z);
  if (stones !== null) return Math.max(y, BEACON.ground + stones);
  if (planks !== null) return Math.max(y, planks);
  const off = hallOff(x, z), up = HALL.ground + HALL.floor;
  if (off < HALL.half + HALL.thick) return Math.max(y, up);
  if (x > HALL.x) return y;
  // Down to the grass on its three sides, nowhere too steep to walk up.
  return Math.max(y, up - 0.5 * (off - HALL.half - HALL.thick) - 0.9 * Math.max(0, Math.abs(z - HALL.z) - HALL.door - 0.2));
}
/** What stands about in the hall (client/gloamhall.ts), [x, z, r] from its middle: the table with its bench and stools, firewood, a chest, barrels, sacks, crocks and baskets, and the door's leaf that stands open outside. */
const FURNITURE: readonly (readonly [number, number, number])[] = [
  [3.85, 0, 0.5], [3.85, 0.8, 0.5], [3.85, -0.8, 0.5], [4.7, 0, 0.3], [4.7, 0.9, 0.3], [4.7, -0.9, 0.3], [3.05, -0.75, 0.2], [3, 0.1, 0.2], [3.1, 0.85, 0.2], [0.94, -2.26, 0.2],
  [-4.88, 1.25, 0.35], [-4.88, 1.75, 0.35], [-4.2, 1.74, 0.28], [-4.53, 1.99, 0.26], [-1.86, -4.49, 0.34], [-1.6, -4.6, 0.34], [-2.12, -4.38, 0.34],
  [4.62, 1.91, 0.34], [4.62, -1.91, 0.34], [4.01, 2.2, 0.25], [4.42, 1.34, 0.25], [-1.34, 4.44, 0.25],
  [1.91, 4.62, 0.28], [1.38, 4.43, 0.22], [2.19, 4.18, 0.24], [4.1, -2.13, 0.2], [-1.89, 4.57, 0.26], [-2.19, 4.07, 0.26], [2.18, -4.08, 0.26],
  [-5.85, -0.99, 0.08], [-6.1, -1.03, 0.08], [-6.36, -1.07, 0.08],
];
/** What stops one at the hall: its walls but for the door, its hearth, its four pillars, and what stands about in it. */
export function hallPosts(): Post[] {
  const out: Post[] = [{ x: HALL.x, z: HALL.z, r: 0.95, over: true }], r = 0.24, off = HALL.half + HALL.thick / 2, long = off * Math.tan(Math.PI / 8);
  for (let side = 0; side < 8; side++) {
    const a = (side * Math.PI) / 4, c = Math.cos(a), s = Math.sin(a);
    for (let k = -8; k <= 8; k++) { const by = (k / 8) * long; if (side === 4 && Math.abs(by) < HALL.door + r) continue; out.push({ x: HALL.x + c * off - s * by, z: HALL.z + s * off + c * by, r, over: true }); }
    if (side % 2) out.push({ x: HALL.x + c * 3, z: HALL.z + s * 3, r: 0.2, over: false });
    // A bench along every wall but the door's and the table's.
    if (side % 4) for (const by of [-0.95, -0.32, 0.32, 0.95]) out.push({ x: HALL.x + c * 4.9 - s * by, z: HALL.z + s * 4.9 + c * by, r: 0.34, over: true });
  }
  for (const [x, z, r] of FURNITURE) out.push({ x: HALL.x + x, z: HALL.z + z, r, over: true });
  return out;
}
/** How steep it is there: 0 flat, 1 for 45 degrees. */
export function steepAt(land: Land, x: number, z: number): number {
  const e = CELL;
  return Math.hypot(groundAt(land, x + e, z) - groundAt(land, x - e, z), groundAt(land, x, z + e) - groundAt(land, x, z - e)) / (2 * e);
}

/** What stands on the land, and where: the same on every screen. `turn` in radians; `kind`, which of its look; `lean`, how far its x end is tipped up. */
export type Thing = { x: number; y: number; z: number; size: number; turn: number; kind: number; lean?: number };
export type Wood = {
  /** Needle trees, leafy ones, the pale ones with the glowing pods. */
  spires: Thing[]; broads: Thing[]; lanterns: Thing[];
  /** The tall ones of the deep wood, bare to over one's head, and those of them that died: one fallen (its trunk along x), one still up. */
  pines: Thing[]; giants: Thing[];
  /** Bushes (kinds 0 to 2) and the young pines of the old wood (kind 3): nothing of them stops a walker. */
  shrubs: Thing[]; ferns: Thing[]; blooms: Thing[];
  /** What covers the deep wood's ground: berry bushes, toadstools, dead sticks. */
  under: Thing[];
  /** Loose stones, rock that breaks out of a slope (`turn`: its face looks down it), and what fell in the wood. */
  rocks: Thing[]; crags: Thing[]; logs: Thing[];
  /** What the sea left on the sand, the reeds and the lily pads of the tarn, and the piles of stones by the way up the mountain. */
  drift: Thing[]; weed: Thing[]; bits: Thing[]; reeds: Thing[]; pads: Thing[]; cairns: Thing[];
};
/**
 * The tall stones of the plains, to find one's way by: each stands alone and can be seen from the next, and all of them
 * lean the same way, so that they tell the quarters of the sky too. The way from the tarn ends at the first.
 */
export const FINS: readonly { x: number; z: number; size: number; turn: number; kind: number }[] = [
  { x: 174, z: 23, size: 1.15, turn: 0.4, kind: 3 }, { x: 108, z: 78, size: 0.9, turn: 0.75, kind: 4 }, { x: 176, z: -24, size: 1, turn: 0.2, kind: 4 },
  { x: 158, z: 64, size: 0.85, turn: 0.6, kind: 3 }, { x: 122, z: 1, size: 0.8, turn: 0.45, kind: 4 },
];
/** Where feet have worn the grass away: from the fire to the shore, up to the stones on the tor, down to the tarn, and around it out into the plains. */
const PATHS: readonly (readonly (readonly [number, number])[])[] = [
  [[-93, 27], [-89, 29.5], [-84, 30]],
  [[-99, 27], [-118, 33], [-141, 29], [-166, 31], [-178, 30]],
  [[-93, 23], [-78, 9], [-58, 2], [-40, -10], [-22, -29], ...[...CLIMB].reverse().map(([x, z]): readonly [number, number] => [x, z])],
  [[-40, -10], [-24, 8], [-9, 21], [2, 37], [9, 47]],
  [[-141, 29], [-151, 4], [-162, -28], [-174, -57], [-184, -73], [-189.5, -79]],
  [[2, 37], [-5, 50], [-9, 68], [-6, 88], [-3, 101]],
  [[2, 37], [13, 34], [26, 31], [42, 30], [56, 32], [70, 35], [84, 38], [100, 36], [122, 29], [146, 25], [FINS[0]!.x - 5, FINS[0]!.z + 2]],
];
/** Whether a path may come within `near` metres of a spot: quickly told, for whoever asks for a whole land of spots. */
export const pathBy = (x: number, z: number, near: number): boolean => {
  for (const p of PATHS) for (let i = 1; i < p.length; i++) {
    const [ax, az] = p[i - 1]!, [bx, bz] = p[i]!, r = near + 3.6;
    if (x > Math.min(ax, bx) - r && x < Math.max(ax, bx) + r && z > Math.min(az, bz) - r && z < Math.max(az, bz) + r) return true;
  }
  return false;
};
/** How far a spot is from the nearest path, in metres; it wanders a little. */
export function pathAt(x: number, z: number): number {
  // They wander by 3.6 m at most, so far from all of them it need not be known how.
  const far = straight(x, z);
  // On the mountain it keeps to where it was cut.
  const by = 5 * smooth(TOR.foot - 16, TOR.foot + 4, Math.hypot(x - TOR.x, z - TOR.z));
  if (far > 9 || by === 0) return far;
  return straight(x + (noise(x / 9, z / 9, SEED + 60) - 0.5) * by, z + (noise(x / 9 + 50, z / 9, SEED + 61) - 0.5) * by);
}
function straight(u: number, v: number): number {
  let best = 1e9, by = 1e9;
  for (const p of PATHS) for (let i = 1; i < p.length; i++) {
    const [ax, az] = p[i - 1]!, [bx, bz] = p[i]!;
    // Asked for every spot of the land: a piece whose box is farther than the nearest so far is passed over.
    if (u < Math.min(ax, bx) - by || u > Math.max(ax, bx) + by || v < Math.min(az, bz) - by || v > Math.max(az, bz) + by) continue;
    const dx = bx - ax, dz = bz - az, t = clamp(((u - ax) * dx + (v - az) * dz) / (dx * dx + dz * dz), 0, 1);
    const d = (u - ax - dx * t) ** 2 + (v - az - dz * t) ** 2;
    if (d < best) { best = d; by = Math.sqrt(d); }
  }
  return by;
}
/** Whether snow lies underfoot at a spot, its ground `y` metres up: on the way up the mountain only where nobody treads. */
export const snowyAt = (x: number, z: number, y: number): boolean => y > SNOW - 1 && (y > SNOW + 22 || pathAt(x, z) > 1.1);
/** How thick the wood is at a spot, 0 open meadow to 1. */
export const woodAt = (x: number, z: number): number => smooth(0.42, 0.62, noise(x / 46 + 3, z / 46 + 8, SEED + 30));
/**
 * How much a spot lies in the golden plains, 0 to 1: the open land east of the tarn, from the rise above its shore down
 * to the sand, between the tor's foot and the old wood in the south. Its rim wanders.
 */
export function plainAt(x: number, z: number): number {
  if (x < 56 || z < -74 || z > 124) return 0;
  const by = (noise(x / 21 + 11, z / 21, SEED + 70) - 0.5) * 20, tor = Math.hypot(x - TOR.x, z - TOR.z);
  return smooth(68, 90, x + by) * smooth(TOR.foot - 18, TOR.foot + 2, tor + by) * smooth(-62, -42, z + by) * (1 - smooth(90, 112, z - by));
}
/** How far it is to where the beacon or the ruin stands; below 0 at it. */
const placeBy = (x: number, z: number): number => Math.min(Math.hypot(x - BEACON.x, z - BEACON.z) - BEACON.wide - BEACON.stair, Math.hypot(x - RUIN.x, z - RUIN.z) - RUIN.r);
/** How deep in it one is: 0 at its edge to 1 where it is old, the trees tall and far apart. */
export const deepAt = (x: number, z: number): number => smooth(0.54, 0.62, noise(x / 46 + 3, z / 46 + 8, SEED + 30));

/** The shore: driftwood and weed lie along the water's edge as it left them; in the tarn stand reeds, and lilies lie on it farther out. */
function strew(land: Land, wood: Wood): void {
  /** Which way a thing that is long in x lies along the shore. */
  const along = (x: number, z: number) => Math.atan2(groundAt(land, x - 3, z) - groundAt(land, x + 3, z), groundAt(land, x, z - 3) - groundAt(land, x, z + 3));
  const free = (x: number, z: number) => Math.hypot(x - WRECK.x, z - WRECK.z) > 7 && !(Math.abs(z - JETTY.z) < 9 && x < JETTY.x + 14) && STACK_FEET.every((s) => Math.hypot(x - s.x, z - s.z) > 2 * s.r + 1.2);
  const step = 2.4;
  for (let gx = -LAND / 2 + 8; gx < LAND / 2 - 8; gx += step) for (let gz = -LAND / 2 + 8; gz < LAND / 2 - 8; gz += step) {
    const i = Math.round(gx / step), j = Math.round(gz / step), x = gx + hash(i, j, 31) * step, z = gz + hash(i, j, 32) * step, y = groundAt(land, x, z);
    const tarn = Math.hypot(x - TARN.x, z - TARN.z), roll = hash(i, j, 33), turn = hash(i, j, 34) * Math.PI * 2, s = hash(i, j, 35), pick = hash(i, j, 36);
    if (tarn < TARN.r && y < -0.35 && y > -2.9 && noise(x / 11 + 7, z / 11, SEED + 52) > 0.5 + 0.1 * roll) wood.pads.push({ x, y: 0, z, turn, kind: Math.floor(pick * 3), size: 0.8 + 0.5 * s });
    // Boulders stand in its shallows, the deeper the taller, so that all of them look out of the water.
    if (tarn < TARN.r && y > -1.3 && y < 0.5 && hash(i, j, 38) > 0.955) wood.rocks.push({ x, y, z, turn, kind: y < -0.3 ? 0 : Math.floor(pick * 3), size: Math.max(0.5 + 0.7 * s, 0.7 - 0.6 * y) });
    if (y < -0.6 || y > 2.5) continue;
    if (tarn < TARN.r + 8) {
      if (y < 0.1 && noise(x / 9, z / 9 + 60, SEED + 50) > 0.42) for (let k = 0; k < 5; k++) {
        const a = x + (hash(i, j, 137 + k) - 0.5) * step, b = z + (hash(i, j, 147 + k) - 0.5) * step, deep = groundAt(land, a, b);
        if (deep < 0.12 && deep > -0.6) wood.reeds.push({ x: a, y: 0, z: b, turn: hash(i, j, 157 + k) * Math.PI * 2, kind: Math.floor(hash(i, j, 167 + k) * 3), size: 0.75 + 0.45 * hash(i, j, 177 + k) });
      }
      continue;
    }
    if (steepAt(land, x, z) > 0.4 || y < 0.25 || !free(x, z)) continue;
    // In the lee of a bay more of it is left.
    const left = smooth(0.35, 0.7, noise(x / 38, z / 38, SEED + 51));
    if (y < 0.75 && roll < 0.2 + 0.6 * left) wood.weed.push({ x, y, z, turn: along(x, z) + (s - 0.5) * 0.7, kind: pick < 0.8 ? 0 : 1, size: 0.7 + s * 0.6 });
    else if (y > 0.5 && y < 2.2 && roll > 0.975 - 0.02 * left) wood.drift.push({ x, y, z, turn: along(x, z) + (s - 0.5) * 1.2, kind: pick < 0.22 ? 0 : pick < 0.6 ? 1 : 2, size: 0.8 + s * 0.45 });
    else if (y < 1.8 && roll > 0.8 && roll < 0.86) wood.bits.push({ x, y, z, turn, kind: Math.floor(pick * 3), size: 0.8 + s * 0.5 });
  }
  // On the path's outer side, where one sees the next from each.
  for (let k = CLIMB.length - 3, n = 0; k > 8; k -= 7, n++) {
    const [px, pz] = CLIMB[k]!, out = Math.hypot(px - TOR.x, pz - TOR.z), x = px + ((px - TOR.x) / out) * 2.5, z = pz + ((pz - TOR.z) / out) * 2.5;
    wood.cairns.push({ x, y: groundAt(land, x, z), z, turn: hash(k, 1, 56) * Math.PI * 2, kind: n % 3, size: 0.9 + 0.25 * hash(k, 2, 56) });
  }
}

export function growWood(land: Land): Wood {
  const wood: Wood = { spires: [], broads: [], lanterns: [], pines: [], giants: [], shrubs: [], ferns: [], blooms: [], under: [], rocks: [], crags: [], logs: [], drift: [], weed: [], bits: [], reeds: [], pads: [], cairns: [] };
  const step = 5;
  for (let gx = -LAND / 2; gx < LAND / 2; gx += step) for (let gz = -LAND / 2; gz < LAND / 2; gz += step) {
    const i = gx / step, j = gz / step;
    const x = gx + hash(i, j, 1) * step, z = gz + hash(i, j, 2) * step, y = groundAt(land, x, z), steep = steepAt(land, x, z);
    if (hallOff(x, z) < 11.5 || placeBy(x, z) < 2) continue;
    const roll = hash(i, j, 3), turn = hash(i, j, 4) * Math.PI * 2, kind = Math.floor(hash(i, j, 5) * 3), s = hash(i, j, 6), pick = hash(i, j, 7);
    const camp = Math.hypot(x - CAMP.x, z - CAMP.z), tor = Math.hypot(x - TOR.x, z - TOR.z), path = pathAt(x, z);
    // Woods come in patches, with glades between; none on the tor, on the sand, or between the fire and the sunset.
    const thick = woodAt(x, z), deep = deepAt(x, z), edge = 4 * thick * (1 - thick);
    const west = x < CAMP.x && Math.abs(z - CAMP.z) < 16 + 0.5 * (CAMP.x - x), big = 0.3 + s * s * 1.3;
    // The tower stands free on its cape, and the ruin in a glade.
    const open = Math.hypot(x - BEACON.x, z - BEACON.z) < 30 || Math.hypot(x - RUIN.x, z - RUIN.z) < 14.5;
    const grows = y > 3 && steep < 0.75 && camp > 15 && tor > TOR.foot - 26 && !west && !open && path > 2.2;
    // On the plains little stands: pale trees far apart, an open grove of them where the wood is old elsewhere, low
    // scrub, a stone. Their rim is ragged.
    if (steep <= 0.72 && plainAt(x, z) > 0.3 + 0.4 * hash(i, j, 8)) {
      if (FINS.some((f) => Math.hypot(f.x - x, f.z - z) < 7)) continue;
      if (y > 2.3 && path > 2.6 && roll < (deep > 0.5 ? 0.4 : 0.034) && !wood.broads.some((t) => Math.abs(t.x - x) < 11 && Math.hypot(t.x - x, t.z - z) < 11)) wood.broads.push({ x, y, z, turn, kind: 0, size: deep > 0.5 ? 0.85 + s * 0.45 : 1.1 + s * 0.4 });
      else if (y > 2.6 && path > 1.8 && roll > 0.72 && roll < 0.755) wood.shrubs.push({ x, y, z, turn, kind, size: 0.8 + s * 0.5 });
      else if (y > -1 && path > 1.8 && roll > 0.974) wood.rocks.push({ x, y, z, turn, kind, size: big });
      continue;
    }
    if (steep > 0.72 && y > 0.5 && tor > 20 && path > 5.5 && roll < (tor < TOR.foot ? 0.2 : 0.34)) {
      const e = CELL, dx = groundAt(land, x - e, z) - groundAt(land, x + e, z), dz = groundAt(land, x, z - e) - groundAt(land, x, z + e);
      wood.crags.push({ x, y, z, turn: Math.atan2(-dx, -dz) + (s - 0.5) * 0.7, kind, size: 0.7 + pick * pick * 1.3 });
    } else if (grows && y < 34 && deep > 0.5) {
      // Two that come up side by side are one tree less: one walks between them.
      if (roll < 0.48 && !wood.pines.some((t) => Math.abs(t.x - x) < 5.4 && Math.hypot(t.x - x, t.z - z) < 5.4)) wood.pines.push({ x, y, z, turn, kind, size: 0.8 + s * 0.36 });
      else if (roll > 0.5 && roll < 0.53) wood.spires.push({ x, y, z, turn, kind, size: 0.4 + s * 0.3 });
      else if (roll > 0.68 && roll < 0.7) wood.logs.push({ x, y, z, turn, kind, size: 0.8 + s * 0.4 });
      else if (roll > 0.72 && roll < 0.755) wood.shrubs.push({ x, y, z, turn, kind, size: 0.6 + s * 0.7 });
      else if (roll > 0.972) wood.rocks.push({ x, y, z, turn, kind, size: big });
    } else if (grows && roll < 0.56 * thick && pick > 0.55 * edge) wood.spires.push({ x, y, z, turn, kind, size: 0.75 + s * 0.65 });
    // The leafy ones like the light: they line the wood and stand about in the meadows.
    else if (grows && y < 26 && roll < 0.46 * edge + 0.05) wood.broads.push({ x, y, z, turn, kind, size: 0.75 + s * 0.5 });
    else if (grows && roll > 0.62 && roll < 0.62 + 0.035 * (1.3 - thick)) wood.lanterns.push({ x, y, z, turn, kind, size: 0.8 + s * 0.5 });
    // Up the mountain the last firs stand small and alone, some of them in the snow.
    else if (tor < TOR.foot - 26 && tor > 22 && y < SNOW + 14 && steep < 1.05 && path > 2.4 && roll < 0.2) wood.spires.push({ x, y, z, turn, kind, size: mix(0.62, 0.26, smooth(24, SNOW + 12, y)) * (0.8 + s * 0.5) });
    else if (grows && thick > 0.45 && roll > 0.68 && roll < 0.705) wood.logs.push({ x, y, z, turn, kind, size: 0.8 + s * 0.4 });
    else if (y > 2.6 && steep < 0.85 && camp > 9 && path > 1.6 && !west && roll > 0.72 && roll < 0.74 + 0.14 * edge) wood.shrubs.push({ x, y, z, turn, kind, size: 0.6 + s * 0.7 });
    else if (y > -1 && camp > 11 && path > 1.8 && roll > 0.955) wood.rocks.push({ x, y, z, turn, kind, size: west ? Math.min(big, 0.4) : big });
  }
  for (const f of FINS) wood.crags.push({ ...f, y: groundAt(land, f.x, f.z) });
  // Here and there one that died: every other of them still stands. Nothing else grows where it lies.
  const dead: ((t: { x: number; z: number }) => number)[] = [];
  for (let i = -7; i <= 7; i++) for (let j = -7; j <= 7; j++) {
    const x = (i + 0.2 + 0.6 * hash(i, j, 21)) * 34, z = (j + 0.2 + 0.6 * hash(i, j, 22)) * 34, y = groundAt(land, x, z), turn = hash(i, j, 23) * Math.PI * 2;
    // On the plains none lies: what fell there, the grass has taken.
    const kind = hash(i, j, 24) < 0.6 && plainAt(x, z) < 0.5 ? 0 : 1;
    if (deepAt(x, z) < 0.7 || y < 3 || steepAt(land, x, z) > 0.45 || pathAt(x, z) < 8 || Math.hypot(x - CAMP.x, z - CAMP.z) < 18 || hallOff(x, z) < 14 || placeBy(x, z) < 7) continue;
    const by = (t: { x: number; z: number }) => { const a = (t.x - x) * Math.cos(turn) - (t.z - z) * Math.sin(turn), b = (t.x - x) * Math.sin(turn) + (t.z - z) * Math.cos(turn); return Math.hypot(Math.max(0, Math.abs(a) - (kind ? 0 : 5.5)), b); };
    for (const l of [wood.pines, wood.spires, wood.rocks, wood.logs, wood.shrubs]) for (let k = l.length - 1; k >= 0; k--) if (by(l[k]!) < 2.6) l.splice(k, 1);
    // The one that lies does so along the ground: it leans as that rises from its foot to its end.
    const head = groundAt(land, x + Math.cos(turn) * 5, z - Math.sin(turn) * 5), foot = groundAt(land, x - Math.cos(turn) * 5, z + Math.sin(turn) * 5);
    dead.push(by);
    wood.giants.push({ x, y: kind ? y : Math.max(y - 0.3, (head + foot) / 2), z, turn, kind, size: 0.9 + 0.25 * hash(i, j, 25), ...(kind ? {} : { lean: Math.atan2(head - foot, 10) }) });
  }
  // Young pines come up where an old one left them light: in twos to fives, in the gaps of the old wood and at its rim,
  // the tallest of a group in its middle.
  const young = 9;
  for (let gx = -LAND / 2; gx < LAND / 2; gx += young) for (let gz = -LAND / 2; gz < LAND / 2; gz += young) {
    const i = Math.round(gx / young), j = Math.round(gz / young);
    if (hash(i, j, 31) > 0.36) continue;
    const x = gx + hash(i, j, 32) * young, z = gz + hash(i, j, 33) * young, off = (u: number, v: number) => wood.pines.reduce((least, t) => Math.min(least, Math.hypot(t.x - u, t.z - v)), 1e9), by = off(x, z);
    if (by < 4 || by > 10.5 || plainAt(x, z) > 0.4 || pathAt(x, z) < 3.4 || Math.hypot(x - CAMP.x, z - CAMP.z) < 16 || hallOff(x, z) < 12 || placeBy(x, z) < 3) continue;
    for (let k = 0, n = 2 + Math.floor(hash(i, j, 34) * 3.999); k < n; k++) {
      const a = hash(i, j, 35 + k) * Math.PI * 2 + k * 2.4, far = k ? 1 + 1.7 * hash(i, j, 40 + k) : 0, u = x + Math.cos(a) * far, v = z + Math.sin(a) * far, y = groundAt(land, u, v);
      if (y < 3 || y > SNOW - 12 || steepAt(land, u, v) > 0.6 || pathAt(u, v) < 2.2 || off(u, v) < 2.4 || dead.some((lies) => lies({ x: u, z: v }) < 1.6) || wood.rocks.some((t) => Math.hypot(t.x - u, t.z - v) < 1.6)) continue;
      wood.shrubs.push({ x: u, y, z: v, turn: hash(i, j, 45 + k) * Math.PI * 2, kind: 3, size: (k ? 0.5 + 0.55 * hash(i, j, 50 + k) : 0.95 + 0.35 * hash(i, j, 50)) });
    }
  }
  // The low ones stand close: ferns in the shade, flowers in drifts out in the light.
  const near = 2.2, shaded = (x: number, z: number) => [wood.spires, wood.broads, wood.lanterns, wood.pines].some((kind) => kind.some((t) => Math.hypot(t.x - x, t.z - z) < 6));
  for (let gx = -LAND / 2; gx < LAND / 2; gx += near) for (let gz = -LAND / 2; gz < LAND / 2; gz += near) {
    const i = Math.round(gx / near), j = Math.round(gz / near), roll = hash(i, j, 11);
    if (roll > 0.42) continue;
    const x = gx + hash(i, j, 12) * near, z = gz + hash(i, j, 13) * near, thick = woodAt(x, z), deep = deepAt(x, z);
    // The plains' grass stands over all of them.
    if (plainAt(x, z) > 0.5) continue;
    const drift = smooth(0.58, 0.72, noise(x / 17 + 90, z / 17, SEED + 40)), fern = 0.3 * smooth(0.25, 0.7, thick) * smooth(0.35, 0.6, noise(x / 13, z / 13 + 40, SEED + 41));
    // In the deep wood every spot between the ferns has something on it, one kind to a patch.
    const low = deep > 0.3 && wood.pines.some((t) => Math.abs(t.x - x) < 9 && Math.hypot(t.x - x, t.z - z) < 9) ? 0.4 * smooth(0.3, 0.8, deep) : 0;
    if (roll > Math.max(0.42 * drift * (1 - thick), fern, low) || pathAt(x, z) < 1.3 || Math.hypot(x - CAMP.x, z - CAMP.z) < 7 || hallOff(x, z) < 7.4 || placeBy(x, z) < (deep > 0.3 ? -4 : 0.4)) continue;
    const y = groundAt(land, x, z);
    if (y < 2.6 || y > SNOW - 12 || steepAt(land, x, z) > 0.8 || dead.some((by) => by({ x, z }) < 1.1)) continue;
    const turn = hash(i, j, 14) * Math.PI * 2, s = hash(i, j, 15);
    // (A wood has its clearings, and a fern out in the sun is a yellow basket.)
    if (roll < fern) { if (shaded(x, z)) wood.ferns.push({ x, y, z, turn, kind: Math.floor(hash(i, j, 16) * 3), size: 0.7 + s * 0.7 }); }
    else if (roll < low) { const patch = noise(x / 11 + 20, z / 11, SEED + 43); wood.under.push({ x, y, z, turn, kind: patch > 0.52 ? 0 : hash(i, j, 17) < 0.16 ? 1 : 2, size: 0.75 + s * 0.6 }); }
    // One drift is of one kind.
    else wood.blooms.push({ x, y, z, turn, kind: Math.floor(noise(x / 60, z / 60 + 7, SEED + 42) * 5.999) % 3, size: 0.75 + s * 0.5 });
  }
  strew(land, wood);
  return wood;
}

/** A day and a night, by the Room's clock. */
export const DAY_MS = 14 * 60_000;
/**
 * The hour, 0 to 1: 0 midnight, 0.25 sunrise, 0.5 noon, 0.75 sunset. It does not run evenly: slowly while the sun is low,
 * which is what one comes for, and quickly through noon and the small hours.
 */
export function hourAt(now: number): number {
  const even = (((now / DAY_MS) % 1) + 1) % 1;
  return even + Math.sin(even * Math.PI * 4) * 0.045;
}
/** Which day it is, by the Room's clock: a new one starts at midnight. */
export const dayAt = (now: number): number => Math.floor(now / DAY_MS);

/** Where the sun stands at an hour, as a unit vector toward it: up in the east, over the south, down in the west. */
export function sunAt(hour: number): { x: number; y: number; z: number } {
  const a = (hour - 0.25) * Math.PI * 2;
  // Its arc leans to the south, so it never stands overhead and every shadow has a length.
  const lean = 0.62;
  return { x: Math.cos(a), y: Math.sin(a) * Math.cos(lean), z: Math.sin(a) * Math.sin(lean) };
}

/** The weather: each from 0 to 1. `mist` lies in the hollows, `cloud` covers the sky. */
export type Weather = { mist: number; cloud: number; rain: number; wind: number };
export const SKIES = {
  clear: { mist: 0.16, cloud: 0.18, rain: 0, wind: 0.25 },
  hazy: { mist: 0.45, cloud: 0.35, rain: 0, wind: 0.15 },
  fog: { mist: 1, cloud: 0.32, rain: 0, wind: 0.06 },
  grey: { mist: 0.4, cloud: 0.85, rain: 0.05, wind: 0.5 },
  rain: { mist: 0.55, cloud: 0.95, rain: 0.65, wind: 0.6 },
  storm: { mist: 0.6, cloud: 1, rain: 1, wind: 1 },
} as const satisfies Record<string, Weather>;
export type Sky = keyof typeof SKIES;
const TURNS: readonly Sky[] = ['clear', 'clear', 'clear', 'hazy', 'hazy', 'fog', 'grey', 'rain', 'storm'];
const SKY_MS = 200_000;
/** Which sky it is in the `n`th stretch of time; never a storm out of the blue. */
export function skyOf(n: number): Sky {
  const s = TURNS[Math.floor(hash(n, 7, SEED + 400) * TURNS.length)]!;
  const before = TURNS[Math.floor(hash(n - 1, 7, SEED + 400) * TURNS.length)]!;
  return s === 'storm' && (before === 'clear' || before === 'hazy') ? 'grey' : s;
}
export function weatherAt(now: number): Weather {
  const n = Math.floor(now / SKY_MS), t = smooth(0.7, 1, now / SKY_MS - n);
  const a = SKIES[skyOf(n)], b = SKIES[skyOf(n + 1)];
  return { mist: mix(a.mist, b.mist, t), cloud: mix(a.cloud, b.cloud, t), rain: mix(a.rain, b.rain, t), wind: mix(a.wind, b.wind, t) };
}

/** How strong the northern lights stand in a night, 0 to 1: in about every second one, and never the whole night the same. */
export function lightsAt(now: number): number {
  const n = now / DAY_MS + 0.5, night = Math.floor(n), much = hash(night, 3, SEED + 410);
  return much < 0.45 ? 0 : (0.55 + 0.45 * much) * (0.6 + 0.4 * Math.sin(n * 40 + much * 20));
}

/** A wayfarer: where they stand, which way they look (`yaw`, 0 north, turning left), how fast they go. */
export type Body = { x: number; y: number; z: number; vx: number; vy: number; vz: number; yaw: number; ground: boolean; swims: boolean };
export type Wish = { x: number; z: number; run: boolean; jump: boolean };
export const WALK = 3.4, RUN = 7.2, SWIM = 2.4;
const GRAVITY = 19, JUMP = 7.2;
/** How fast they get up onto a step, in metres a second. */
const STEPS = 3.2;
/** No slope steeper than this, in metres up for one along, is walked up. */
export const STEEPEST = 1.25;
/** How deep a wayfarer stands in water before they swim. */
export const FLOATS = 1.15;
/** What stops a wayfarer: a trunk or a rock, a circle seen from above. */
export type Post = { x: number; z: number; r: number; /** The eye passes over it, or is stopped otherwise (`walled`). */ over?: boolean };

export function bodyAt(land: Land, x: number, z: number, yaw = 0): Body {
  return { x, y: floorAt(land, x, z), z, vx: 0, vy: 0, vz: 0, yaw, ground: true, swims: false };
}

/** How far the ground at a spot gives way under whoever is on it: 0 where it holds, 1 on a wall. What is built holds. */
export function slipAt(land: Land, x: number, z: number): number {
  const steep = steepAt(land, x, z);
  return steep > 1.15 && Math.abs(floorAt(land, x, z) - groundAt(land, x, z)) < 0.02 ? smooth(1.15, 1.75, steep) : 0;
}
/** A step of `dt` seconds. `wish` is which way to go, at most 1 long. Changes `b`. */
export function walk(land: Land, b: Body, wish: Wish, posts: Iterable<Post>, dt: number): void {
  // Uphill it goes slower. They have a weight: it takes a few steps to be at a run, or out of one.
  const rises = b.ground && (wish.x || wish.z) ? Math.max(0, groundAt(land, b.x + wish.x * 0.6, b.z + wish.z * 0.6) - groundAt(land, b.x, b.z)) / 0.6 : 0;
  const pace = b.swims ? SWIM : (wish.run ? RUN : WALK) / ((1 + 0.45 * Math.min(1.3, rises)) * (1 + 0.75 * smooth(0.15, 1, b.ground ? -b.y : 0))), fast = Math.hypot(b.vx, b.vz);
  const slip = b.ground && !b.swims ? slipAt(land, b.x, b.z) : 0;
  const grip = 1 - Math.exp(-(1 - 0.8 * slip) * (b.ground || b.swims ? 9 - 4 * smooth(2.5, 6, Math.max(fast, wish.run && !b.swims ? 5 : 0)) : 2.2) * dt);
  // Whoever turns round has to come round first: sideways and backward one gets going slowly.
  let turns = wish.x || wish.z ? around(Math.atan2(-wish.x, -wish.z) - b.yaw) : 0;
  const full = b.ground && !b.swims ? mix(0.3, 1, smooth(-0.6, 0.75, Math.cos(turns))) : 1;
  // What they had going the other way is braked first, over a step or so: nobody turns a run round on the spot.
  const against = b.vx * wish.x + b.vz * wish.z < 0 ? 0.4 : full;
  b.vx += (wish.x * pace * against - b.vx) * grip;
  b.vz += (wish.z * pace * against - b.vz) * grip;
  // Where the ground does not hold they go down with it, whatever they want, and come round to look where.
  if (slip > 0) {
    const gx = groundAt(land, b.x + CELL, b.z) - groundAt(land, b.x - CELL, b.z), gz = groundAt(land, b.x, b.z + CELL) - groundAt(land, b.x, b.z - CELL), g = Math.hypot(gx, gz) || 1, ux = gx / g, uz = gz / g;
    const by = (-SLIDES / Math.hypot(1, g / (2 * CELL)) - b.vx * ux - b.vz * uz) * (1 - Math.exp(-4 * slip * dt));
    if (by < 0) { b.vx += ux * by; b.vz += uz * by; }
    if (wish.jump) { b.vx -= 3 * slip * ux; b.vz -= 3 * slip * uz; }
    if (!wish.x && !wish.z) turns = around(Math.atan2(ux, uz) - b.yaw) * smooth(0.2, 0.7, slip) * 0.5;
  }
  const wasX = b.x, wasZ = b.z;
  let x = b.x + b.vx * dt, z = b.z + b.vz * dt;
  // Too steep to climb: along the slope instead, as far as that goes.
  const climbs = (nx: number, nz: number) => {
    const far = Math.hypot(nx - b.x, nz - b.z);
    return far > 1e-6 && b.y - floorAt(land, b.x, b.z) < 0.4 && (floorAt(land, nx, nz) - floorAt(land, b.x, b.z)) / far > STEEPEST;
  };
  if (climbs(x, z)) { if (!climbs(x, b.z)) z = b.z; else if (!climbs(b.x, z)) x = b.x; else { x = b.x; z = b.z; } }
  // Up onto the jetty only by its ramp or its ladder, not out of the water at its side.
  if (floorAt(land, x, z) - Math.max(b.y, floorAt(land, b.x, b.z)) > 0.7) {
    if (Math.abs(JETTY.x - x - JETTY.ladder) < 0.6 && z < JETTY.z) { b.y += 1.5 * dt; b.vy = 0; b.ground = b.swims = false; if (b.y < JETTY.top - 0.65) return; }
    else if (floorAt(land, x, b.z) - Math.max(b.y, floorAt(land, b.x, b.z)) <= 0.7) z = b.z; else if (floorAt(land, b.x, z) - Math.max(b.y, floorAt(land, b.x, b.z)) <= 0.7) x = b.x; else { x = b.x; z = b.z; }
  }
  for (const p of posts) {
    const dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz), r = p.r + 0.35;
    if (d < r && d > 1e-6) { x = p.x + (dx / d) * r; z = p.z + (dz / d) * r; }
  }
  // What stops one pushes aside, never up: not through the tower's door onto its landing.
  if (floorAt(land, x, z) - Math.max(b.y, floorAt(land, b.x, b.z)) > 0.7) { x = b.x; z = b.z; }
  const held = Math.min(1, SEA / Math.max(1, Math.hypot(x, z)));
  b.x = x * held; b.z = z * held;
  const floor = floorAt(land, b.x, b.z);
  b.swims = floor < -FLOATS && b.y < -FLOATS + 0.35;
  if (b.swims) {
    // Whoever falls in goes under, and the sea lifts them up again.
    b.vy += ((-FLOATS - b.y) * 30 - 7.5 * b.vy) * Math.min(dt, 0.1);
    b.y = Math.max(floor, b.y + b.vy * dt); b.ground = false;
  }
  else {
    if (b.ground && wish.jump) { b.vy = JUMP; b.ground = false; }
    b.vy -= GRAVITY * dt;
    b.y += b.vy * dt;
    // Down a slope the feet stay on it, unless in a jump.
    // Over the edge of a wall at a run they fly.
    const flies = slip > 0.4 && (b.y - b.vy * dt - floor) / dt > SLIDES + 3.5;
    const moved = Math.hypot(b.x - wasX, b.z - wasZ), under = b.y <= floor;
    // Up onto the edge of the boards they step, which takes a moment, where a slope takes none; off it they drop.
    if (under) b.y = Math.min(floor, b.y + Math.max(STEEPEST * moved, STEPS * dt) + Math.max(0, -b.vy * dt));
    // (A jump in the middle of that step is a jump.)
    if (under && !(b.vy > 0 && b.vy * dt > floor - floorAt(land, wasX, wasZ))) { b.vy = 0; b.ground = true; }
    else if (!under && b.ground && !flies && b.y - floor < Math.min(0.5, 0.12 + 0.04 * moved / dt)) { b.y = floor; b.vy = 0; } else b.ground = false;
  }
  // Round they come at a pace of their own, or a body of some weight would spin like a top: at a run no sooner than the
  // way they go bends, or they would run sideways for a moment every time.
  if (turns) b.yaw += Math.max(-SPINS * dt, Math.min(SPINS * dt, turns * (1 - Math.exp(-(11 - 4.5 * smooth(2.5, 6, fast)) * dt))));
}
/** The same angle, the shorter way round. */
const around = (a: number): number => a - Math.round(a / (Math.PI * 2)) * Math.PI * 2;
/** How fast they come round at most, in radians a second. */
const SPINS = 8;
/** How fast they slide down a wall, in metres a second along it. */
const SLIDES = 7.5;

/** What a player tells the others of themself, many times a second. `t`: their clock, ms, which orders the frames. */
export type Frame = { t: number; x: number; y: number; z: number; yaw: number; speed: number; lamp: boolean; air: boolean; swims: boolean;
  /** Which way they look, and how far up: some six degrees are one. */
  looks?: { yaw: number; pitch: number };
  /** What they do where they are (`DOES`), and whether they sat down there. */
  does?: Does; rests?: boolean;
  /** They go ducked and softly. */
  sneaks?: boolean;
  /** How many pods of the lantern trees they have in their hand, at most three. */
  pods?: number;
  /** Which seat of the boat they are on, the first at its helm. */
  seat?: number;
  /** The boat, told by whoever keeps it. `at`: when its helm was taken, by the Room's clock; the newest holds. */
  ship?: { at: number; x: number; z: number; yaw: number; v: number; gear: number; rudder: number };
};
/** What one does with arms and legs where one stands; told by its place in this list, so new ones go to its end, and there are at most six: the seventh place tells that they sneak. */
export const DOES = ['wave', 'cheer', 'dance'] as const;
export type Does = (typeof DOES)[number];
/** After how many seconds it is over by itself. */
export const DOES_S: Readonly<Record<Does, number>> = { wave: 2.4, cheer: 2.6, dance: Infinity };
const SNEAKS = 7;
const r2 = (v: number) => Math.round(v * 100) / 100;
export const frameText = (f: Frame): string =>
  JSON.stringify(['w', Math.round(f.t), r2(f.x), r2(f.y), r2(f.z), r2(f.yaw % (Math.PI * 2)), r2(f.speed), ((f.lamp ? 1 : 0) | (f.air ? 2 : 0) | (f.swims ? 4 : 0) | (f.looks ? (1 + 16 * (Math.round(((f.looks.yaw / (Math.PI * 2)) % 1) * 64 + 64) % 64) + clamp(Math.round(f.looks.pitch * 10 + 8), 0, 15)) << 3 : 0))
      // Behind the point, where an app from before this never looks; the pods so far behind it that one from before them
      // rounds them away.
      + ((f.sneaks ? SNEAKS : f.does ? DOES.indexOf(f.does) + 1 : 0) + (f.rests ? 8 : 0)) / 16 + (f.pods ?? 0) / 128,
    ...(f.ship ? [f.seat ?? -1, Math.round(f.ship.at), r2(f.ship.x), r2(f.ship.z), Math.round(f.ship.yaw * 1000) / 1000, r2(f.ship.v), f.ship.gear, r2(f.ship.rudder)] : f.seat === undefined ? [] : [f.seat])]);
/** A frame as a friend's app sent it, or null for anything off. */
export function parseFrame(text: unknown): Frame | null {
  if (typeof text !== 'string' || text.length > 200) return null;
  let v: unknown;
  try { v = JSON.parse(text); } catch { return null; }
  if (!Array.isArray(v) || v.length < 8 || v[0] !== 'w' || !v.slice(1, 8).every((n) => typeof n === 'number' && Number.isFinite(n))) return null;
  const [t, x, y, z, yaw, speed, bits] = v.slice(1, 8) as [number, number, number, number, number, number, number];
  if (Math.abs(x) > 2 * LAND || Math.abs(z) > 2 * LAND || Math.abs(y) > 500 || Math.abs(yaw) > 100) return null;
  const more = v.slice(8, 16) as number[], fine = more.every((n) => typeof n === 'number' && Number.isFinite(n)), [seat, at, sx, sz, turn, pace, gear, rudder] = more as [number, number, number, number, number, number, number, number];
  const sits = fine && Number.isInteger(seat) && seat >= 0 && seat < 4, told = fine && more.length === 8 && Math.abs(sx) < 2 * LAND && Math.abs(sz) < 2 * LAND;
  const eyes = (bits >> 3) - 1, fine16 = (bits - Math.floor(bits)) * 16, acts = Math.round(fine16), pods = clamp(Math.round((fine16 - acts) * 8), 0, 3), does = DOES[(acts & 7) - 1];
  return { t, x, y, z, yaw, speed: clamp(speed, 0, 20), lamp: (bits & 1) !== 0, air: (bits & 2) !== 0, swims: (bits & 4) !== 0,
    ...(eyes >= 0 && eyes < 1024 ? { looks: { yaw: ((eyes >> 4) / 64) * Math.PI * 2, pitch: ((eyes & 15) - 8) / 10 } } : {}),
    ...(does ? { does } : {}), ...(acts & 8 ? { rests: true } : {}), ...(pods ? { pods } : {}), ...((acts & 7) === SNEAKS ? { sneaks: true } : {}), ...(sits ? { seat } : {}), ...(told ? { ship: { at, x: sx, z: sz, yaw: turn % (Math.PI * 2), v: clamp(pace, -10, 20), gear: clamp(Math.round(gear), -1, 3), rudder: clamp(rudder, -1, 1) } } : {}) };
}

/** A number of their own for each friend, the same in every app: 0 to 996. */
export const ownOf = (key: string): number => { let own = 0; for (const c of key) own = (own * 31 + c.charCodeAt(0)) % 997; return own; };
/** Which of the people somebody is (client/gloamheads.ts), once they chose one: told when they do, and now and then for who came later. */
export const parsePerson = (raw: string | null): number | null => raw && /^\d{1,2}$/.test(raw) ? Number(raw) : null;
export const personText = (person: number): string => JSON.stringify(['p', person]);
export function parsePersonText(text: unknown): number | null {
  if (typeof text !== 'string' || text.length > 12 || !text.startsWith('["p"')) return null;
  const found = /^\["p",(\d{1,2})\]$/.exec(text);
  return found ? Number(found[1]) : null;
}

/**
 * The sky turned by a player, for everyone: how far the clock was put on (ms), and which weather, null for the clock's own.
 * `at`: when, by the Room's clock; the last turn holds, and everyone says it again now and then for who came later.
 */
export type Turn = { at: number; shift: number; sky: Sky | null };
export const turnText = (t: Turn): string => JSON.stringify(['s', t.at, t.shift, t.sky]);
export function parseTurn(text: unknown): Turn | null {
  if (typeof text !== 'string' || text.length > 100 || !text.startsWith('["s"')) return null;
  let v: unknown;
  try { v = JSON.parse(text); } catch { return null; }
  if (!Array.isArray(v) || !Number.isSafeInteger(v[1]) || !Number.isSafeInteger(v[2]) || v[1] < 0 || v[2] < 0 || v[2] > 1e12) return null;
  const sky = v[3] as unknown;
  if (sky !== null && !(typeof sky === 'string' && Object.hasOwn(SKIES, sky))) return null;
  return { at: v[1] as number, shift: v[2] as number, sky: sky as Sky | null };
}
