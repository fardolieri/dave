// GLOAM's ground and what covers it: the land, the sea around it, the grass, which grows wherever one walks, the rain and
// what drifts in the air. Grass, rain and motes are thrown around the eye by the graphics card itself: each has a fixed
// place in a square that repeats, so nothing is moved from here as one walks.
import * as THREE from 'three';
import { CAMP, LAND, SNOW, hash, type Land } from '../core/gloam';
import { OUT, POND, SHOAL, WAVES } from '../core/gloamboat';
import { COMMON, FIRES, FEET, LAID, LOWEST, RISE, RING_S, RINGS, SHADOW, SKINNED, SKY, SURFACE, SWAY, apart, type Lit } from './gloamlight';
import { HULL_GLSL } from './gloamharbour';
import { SKIN, type Model } from './gloamtypes';

/** What the ground looks like where: shared by the land and the grass on it, so the two never part. */
const GROUND = /* glsl */`
uniform vec3 uGrass, uDry, uMoss, uSand, uWetSand, uRock, uSoil, uGold, uOchre;
/* How far a campfire has burnt the ground bare, 0 to 1. */
float burnt(vec2 xz, float ragged) {
  float much = 0.0;
  if (uAshed > 0.5) for (int i = 0; i < ${LAID}; i++) much = max(much, uAshes[i].w * (1.0 - smoothstep(0.7, 1.45, length(xz - uAshes[i].xy) + 0.6 * (ragged - 0.5))));
  return much;
}
/* How much anything green can grow at a spot, 0 to 1: not on sand, rock, snow, by a campfire or where feet go. */
float fertile(vec2 xz, float y, float up) {
  float n = texture2D(uNoise, xz * 0.013).g, m = texture2D(uNoise, xz * 0.09).b;
  float path = smoothstep(2.0, 5.5, length(xz - vec2(${CAMP.x.toFixed(1)}, ${CAMP.z.toFixed(1)})) + 3.0 * (n - 0.5)) * smoothstep(0.86, 0.62, trodAt(xz) + 0.5 * (m - 0.5));
  return (1.0 - burnt(xz, m)) * smoothstep(1.5, 2.9, y + 2.25 * tarnBy(xz) + (n - 0.5) * 1.6) * smoothstep(0.79, 0.88, up) * path * smoothstep(${(SNOW - 5).toFixed(1)}, ${(SNOW - 16).toFixed(1)}, y + (m - 0.5) * 9.0);
}
/* How much grass grows at a spot, 0 to 1: less in the shade of crowns, and none in patches. */
float grassy(vec2 xz, float y, float up) {
  float n = texture2D(uNoise, xz * 0.013).g, m = texture2D(uNoise, xz * 0.09).b;
  float shade = 1.0 - 0.75 * smoothstep(0.35, 0.8, texture2D(uShelter, xz / ${LAND.toFixed(1)} + 0.5).r + 0.5 * (m - 0.5));
  return fertile(xz, y, up) * shade * smoothstep(0.16, 0.3, n + 0.12);
}
/* The old wood's floor is moss: dark green, with big soft patches of a yellow one. */
vec3 mossOf(vec2 xz) {
  float p = texture2D(uNoise, xz * 0.017 + 0.3).a * 0.6 + texture2D(uNoise, xz * 0.06 + 0.7).r * 0.4;
  return mix(uMoss * vec3(0.78, 1.0, 0.86), uMoss * vec3(2.0, 1.75, 0.7), smoothstep(0.38, 0.56, p));
}
/* The green of a place: lush, with drier and mossier patches in it. */
vec3 turf(vec2 xz, float y) {
  float a = texture2D(uNoise, xz * 0.0052).r, b = texture2D(uNoise, xz * 0.021 + 0.4).g;
  vec3 c = mix(uGrass, uDry, smoothstep(0.5, 0.74, a * 0.7 + b * 0.3 + y * 0.003));
  c = mix(c, uMoss, smoothstep(0.46, 0.7, b) * 0.7);
  // And in every few steps a warmer or a cooler one, so that no meadow is one green.
  float d = texture2D(uNoise, xz * 0.047 + 0.13).b * 0.65 + texture2D(uNoise, xz * 0.013 + 0.7).a * 0.35;
  return c * mix(vec3(0.82, 0.93, 1.0), vec3(1.2, 1.08, 0.78), smoothstep(0.36, 0.66, d));
}
/* The plains' grass has turned: gold, ochre in wide patches, and green yet where the land lies in a hollow (plain.y). */
vec3 straw(vec2 xz, float y, float hollow) {
  float a = texture2D(uNoise, xz * 0.0068 + 0.21).g, b = texture2D(uNoise, xz * 0.031 + 0.6).r;
  vec3 c = mix(uGold, uOchre, smoothstep(0.4, 0.68, a * 0.62 + b * 0.38));
  return mix(c, turf(xz, y) * vec3(2.0, 1.25, 0.55), hollow * (0.5 + 0.6 * b));
}
/* How much a spot is the plains', by their map (x): patch by patch at their rim. */
float golden(vec2 xz, float plain) { return smoothstep(0.28, 0.72, plain + 0.5 * (texture2D(uNoise, xz * 0.037 + 0.5).g - 0.5) * sin(plain * 3.14159)); }
`;

export type Palette = Record<'grass' | 'dry' | 'moss' | 'sand' | 'wetSand' | 'rock' | 'soil' | 'gold' | 'ochre', THREE.Color>;
const groundUniforms = (p: Palette) => ({
  uGrass: { value: p.grass }, uDry: { value: p.dry }, uMoss: { value: p.moss }, uSand: { value: p.sand }, uWetSand: { value: p.wetSand }, uRock: { value: p.rock }, uSoil: { value: p.soil }, uGold: { value: p.gold }, uOchre: { value: p.ochre },
});

/** The ground, in squares, so that only those in sight are drawn, by the eye and by every light. */
export function landMesh(land: Land, lit: Lit, palette: Palette, /** Within so many metres of the eye every tuft of grass stands (grassMesh). */ near: number): { squares: THREE.Mesh[]; seen: THREE.ShaderMaterial; cast: THREE.ShaderMaterial } {
  const w = land.n + 1, cell = LAND / land.n;
  const place = new Float32Array(w * w * 3), normal = new Float32Array(w * w * 3), dent = new Float32Array(w * w);
  const h = (i: number, j: number) => land.heights[Math.min(land.n, Math.max(0, j)) * w + Math.min(land.n, Math.max(0, i))]!;
  for (let j = 0; j < w; j++) for (let i = 0; i < w; i++) {
    const o = (j * w + i) * 3, nx = h(i - 1, j) - h(i + 1, j), nz = h(i, j - 1) - h(i, j + 1), ny = 2 * cell, l = Math.hypot(nx, ny, nz);
    place[o] = i * cell - LAND / 2; place[o + 1] = h(i, j); place[o + 2] = j * cell - LAND / 2;
    normal[o] = nx / l; normal[o + 1] = ny / l; normal[o + 2] = nz / l;
    // How far a corner lies under the ground around it, a step away and three: over 0 in a hollow, under it on a ridge.
    const near = (h(i - 1, j) + h(i + 1, j) + h(i, j - 1) + h(i, j + 1)) / 4 - h(i, j), wide = (h(i - 3, j) + h(i + 3, j) + h(i, j - 3) + h(i, j + 3) + h(i - 2, j - 2) + h(i + 2, j - 2) + h(i - 2, j + 2) + h(i + 2, j + 2)) / 8 - h(i, j);
    dent[j * w + i] = Math.max(-1, Math.min(1, near / (0.7 * cell))) * 0.5 + Math.max(-1, Math.min(1, wide / (2.4 * cell))) * 0.5;
  }
  const places = new THREE.BufferAttribute(place, 3), normals = new THREE.BufferAttribute(normal, 3), dents = new THREE.BufferAttribute(dent, 1);
  // (Few and large: a phone's card is done with the corners out of sight sooner than it is asked for one more square.)
  const side = 64, strip = 16;
  const vertexShader = 'attribute float dent; varying vec3 vAt, vUp; varying float vDent; void main() { vAt = position; vUp = normal; vDent = dent; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }';
  const seen = new THREE.ShaderMaterial({
    uniforms: { ...apart(lit), ...groundUniforms(palette) }, vertexShader,
    fragmentShader: /* glsl */`
      ${COMMON} ${SHADOW} ${SURFACE} ${SKINNED} ${GROUND}
      varying vec3 vAt, vUp; varying float vDent;
      /* A ground skin, 4 m wide, its texels 3 cm, from one of two places, so its repeats are not seen. */
      vec2 turned(vec2 xz, float pick) { return pick > 0.5 ? xz.yx * vec2(0.25, -0.25) : xz * 0.25; }
      vec2 spread(vec2 xz, float pick) { return turned(xz, pick) + 0.37 * pick; }
      void main() {
        vec3 n = normalize(vUp);
        // Where the tufts of grass thin out (grassMesh) the ground comes to look like the meadow that stands on it.
        float far = length(uEye - vAt), afar = smoothstep(${near.toFixed(1)}, ${(near * 2.2).toFixed(1)}, far);
        // What lies where is decided texel by texel, as if painted by hand; afar, where they melt, evenly.
        float melt = smoothstep(-0.5, 1.5, melts(vAt.xz * 0.25));
        vec2 q = mix((floor(vAt.xz * 32.0) + 0.5) / 32.0, vAt.xz, melt);
        // On a wall what is decided texel by texel is decided in texels of its height too: one of the ground's is a
        // stripe from a wall's foot to its top, and where rock met snow or grass there stood a staircase. (Not on a
        // mere slope: there the steps of the height would cut the ground's square texels into slivers.)
        // How far the spot goes from one pixel to the next: for what jumps from texel to texel, and for its facet.
        vec3 px = dFdx(vAt), py = dFdy(vAt), face = abs(normalize(cross(px, py) + 1e-12));
        float level = (floor(vAt.y * 25.6) + 0.5) / 25.6;
        vec2 qs = q + step(face.y, 0.75) * mix(level, vAt.y, melt) * vec2(0.37, 0.61);
        vec4 a = texture2D(uNoise, q * 0.045), b = texture2D(uNoise, qs * 0.21), f = texture2D(uNoise, qs * 0.55);
        float pick = step(0.5, a.b * 0.7 + f.g * 0.3);
        vec2 uv = spread(vAt.xz, pick);
        vec2 ua = turned(px.xz, pick), ub = turned(py.xz, pick);

        float grass = grassy(q, vAt.y, vUp.y), trod = trodAt(q), cover = texture2D(uShelter, q / ${LAND.toFixed(1)} + 0.5).r;
        float shore = smoothstep(2.7, 1.5, vAt.y + 2.25 * tarnBy(q) + 1.4 * (a.r - 0.5)), leafy = smoothstep(0.3, 0.6, cover + 0.6 * (f.b - 0.5));
        // From what lies lowest to what grows on it.
        float skin = shore > 0.5 ? SKIN_sand : leafy > 0.5 && trod < 0.75 ? SKIN_litter : SKIN_soil;
        vec3 paint = skinAt(skin, uv).rgb, c = paint;
        if (skin == SKIN_sand) c *= mix(vec3(0.42, 0.4, 0.36), vec3(0.98, 0.95, 0.9), smoothstep(0.25, 1.15, vAt.y + 0.4 * (a.g - 0.5) + 0.07 * sin(uTime * 0.5)));
        // On the mountain it is grey grit, no brown earth.
        if (skin == SKIN_soil) c = mix(c, vec3(paleness(c)) * vec3(0.34, 0.36, 0.4), 0.8 * smoothstep(${(SNOW - 14).toFixed(1)}, ${SNOW.toFixed(1)}, vAt.y));
        // From the jetty to the hall somebody laid stones once; toward the path's sides some are gone.
        float laid = smoothstep(-66.0, -80.0, vAt.x) * smoothstep(17.0, 23.0, vAt.z) * smoothstep(1.4, 2.2, vAt.y);
        vec2 flag = vAt.xz * 0.27;
        if (trod * laid > 0.46 + 0.4 * (texture2D(uNoise, floor(flag * ${7}.0) * 0.137).r - 0.5) + 0.12 * (f.a - 0.5)) {
          skin = SKIN_paving; uv = flag; ua = px.xz * 0.27; ub = py.xz * 0.27; paint = skinAt(skin, uv).rgb; c = paint * vec3(0.46, 0.52, 0.62);
        }
        // On the plains the earth is ochre and dry, and the way's stones have bleached.
        vec2 plain = plainAt(q);
        float gold = golden(q, plain.x);
        // (At their rim the gold stands hip-high among the green and hides it: from afar the rim is gold sooner.)
        gold = mix(gold, smoothstep(0.12, 0.62, gold), afar);
        if (skin == SKIN_soil) c = mix(c, vec3(paleness(c)) * mix(vec3(0.8, 0.6, 0.34), vec3(1.0, 0.9, 0.7), smoothstep(0.3, 0.8, trod)), 0.85 * gold);
        float green = step(0.42 + 0.35 * (f.a - 0.5), grass);
        green = mix(green, smoothstep(0.25, 0.6, grass), melt);
        float blade = b.g > 0.52 ? SKIN_meadow : SKIN_turf;
        vec3 lawn = skinAt(blade, uv).rgb;
        c = mix(c, mix(lawn * turf(q, vAt.y) * vec3(2.0, 1.6, 1.15), paleness(lawn) * straw(q, vAt.y, plain.y) * vec3(0.6, 0.64, 0.82), gold), green);
        // Under the tall pines moss lies on everything but the way and the sand.
        float old = oldAt(q), grown = fertile(q, vAt.y, vUp.y) * (1.0 - shore);
        float moss = mix(step(0.5 + 0.3 * (f.b - 0.5), old) * step(0.4 + 0.3 * (f.a - 0.5), grown), smoothstep(0.35, 0.65, old) * smoothstep(0.2, 0.6, grown), melt);
        c = mix(c, lawn * mossOf(q) * 1.45, moss);
        green = max(green, moss);
        if (green > 0.5) { skin = blade; paint = lawn; }

        // Where it is steep the rock shows, with moss where a ledge holds any soil.
        float ledge = 0.0;
        float steep = 0.83 - vUp.y + 0.16 * (b.r - 0.5) + 0.1 * (f.g - 0.5);
        float bare = mix(step(0.0, steep), smoothstep(-0.04, 0.04, steep), melt);
        if (bare > 0.0) {
          // Its skin lies along the wall, on the side it faces more. And what lies where on it, moss or a lighter
          // stone, is decided in the wall's own texels.
          float turn = b.r - 0.5;
          // (The side is the facet's own, not what its corners agree on: at a wall's foot they call a steep facet flat,
          // and the skin laid on it from above was drawn out into the treads of a staircase.)
          float side = step(face.z, face.x + 0.2 * turn);
          // A slope that one could still climb wears it from above: laid along a wall it would be drawn out down the slope.
          float lies = step(0.7 + 0.1 * turn, face.y);
          // (Its streaks run down the slope there too: along its foot they were the treads of a staircase.)
          vec2 wall = (lies > 0.5 ? side > 0.5 ? vAt.zx : vAt.xz : side > 0.5 ? vAt.zy : vAt.xy) * 0.2, wa = (lies > 0.5 ? side > 0.5 ? px.zx : px.xz : side > 0.5 ? px.zy : px.xy) * 0.2, wb = (lies > 0.5 ? side > 0.5 ? py.zx : py.xz : side > 0.5 ? py.zy : py.xy) * 0.2;
          vec2 wq = mix((floor(wall * ${SKIN.toFixed(1)}) + 0.5) / ${(SKIN / 5).toFixed(1)}, wall * 5.0, melt) + side * 17.0 + lies * 31.0;
          // (The finer of the two is drawn out down a wall: what it decides there runs down it as water and snow do.)
          vec4 wide = texture2D(uNoise, wq * 0.045), fine = texture2D(uNoise, wq * (lies > 0.5 ? vec2(0.21) : vec2(0.3, 0.08)));
          vec3 rock = textureGrad(uSkins, vec3(wall, SKIN_cliff), wa, wb).rgb, stone = rock * uRock * vec3(4.0, 4.3, 4.75) * (0.86 + 0.28 * a.g);
          // It lies in beds, each a step or less thick, which dip and roll as they go through the hill. They are counted
          // by the height alone, so a bed goes on around a corner and from a wall onto the slope under it. (On a slope
          // the height is that of the texel's middle, as the facet has it there.)
          vec2 own = wq - side * 17.0 - lies * 31.0, flat2 = lies > 0.5 ? side > 0.5 ? own.yx : own : vAt.xz;
          vec3 lie = cross(px, py);
          float high = lies > 0.5 ? vAt.y - dot(lie.xz, flat2 - vAt.xz) / (abs(lie.y) > 1e-9 ? lie.y : 1e-9) : own.y;
          high += 0.9 * sin(flat2.x * 0.29 + 1.9 * sin(flat2.y * 0.17)) + 0.6 * sin(flat2.y * 0.37 + 1.3 * sin(flat2.x * 0.21)) + 0.13 * dot(flat2, vec2(1.0, 0.6)) + 0.3 * (f.g - 0.5) + 1.1 * (a.b - 0.5) + 1.6 * (a.g - 0.5);
          float bedAt = high / 0.62, bed = floor(bedAt), up2 = bedAt - bed, lot = fract(sin(bed * 12.9898) * 43758.5453), band = fract(sin(floor(bedAt * 0.23 + 0.5 * sin(flat2.x * 0.11)) * 78.233) * 43758.5453);
          // (How many beds one pixel spans: they melt into their bands before they shimmer, and those into the wall.)
          float spans = length(vec2(px.y, py.y)) / 0.62, texels = meltsBy(wa, wb), beds = 1.0 - smoothstep(0.12, 0.5, spans), bands = 1.0 - smoothstep(1.0, 3.5, spans);
          // Where one bed lies on the next there is a joint, dark, in most: the bed's edge under it is broken and looks
          // up, the one over it hangs and looks down.
          // (The wall is broken in places and whole in others, and from afar only one joint in a few is seen: with each
          // as dark as the next the hill stood under a net, in the sun.)
          float broken = smoothstep(0.4, 0.62, wide.g + 0.2 * (wide.r - 0.5)), close = 1.0 - smoothstep(5.0, 24.0, length(uEye - vAt)), deepest = step(0.78, lot);
          broken = mix(broken * mix(0.25, 1.0, deepest), mix(0.75, 1.0, broken), close);
          float jointed = step(0.3, lot) * beds * broken * smoothstep(0.38, 0.5, fine.b + 0.3 * (lot - 0.5)), joint = (1.0 - smoothstep(0.02, 0.07 + spans, up2)) * jointed;
          ledge = (smoothstep(0.8, 0.95, up2) * step(0.3, fract(lot * 7.3 + 0.6)) * beds * broken - (1.0 - smoothstep(0.05, 0.22, up2)) * jointed);
          // Cracks run through it where the noise says so, down a wall, every way on a slope: fine ones that are gone
          // at a few steps, and the broken rock along them, which is seen from afar.
          float off = abs(fine.r - 0.5 + 0.4 * (wide.b - 0.5)), crack = (1.0 - smoothstep(0.004, 0.016, off)) * (1.0 - smoothstep(0.5, 2.5, texels)), vein = 1.0 - smoothstep(0.01, 0.045, off);
          crack = max(crack, 0.5 * (1.0 - smoothstep(0.004, 0.02, abs(fine.g - 0.5 + 0.3 * (fine.b - 0.5)))) * (1.0 - smoothstep(0.0, 1.5, texels)));
          // Its grain, texel by texel, while texels are seen.
          float crumb = (fract(sin(dot(floor(own * ${(SKIN / 5).toFixed(1)}), vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * (1.0 - smoothstep(-0.5, 1.0, texels));
          stone *= 1.0 + 0.14 * crumb;
          // A warm grey and a cool one, bed by bed and band by band; dark in the joints, the cracks and the hollows of
          // the land, light on its ridges.
          stone *= mix(vec3(1.08, 1.0, 0.9), vec3(0.93, 1.0, 1.1), smoothstep(0.25, 0.75, mix(band, lot, 0.4 * beds) * 0.6 + a.g * 0.4));
          stone *= (1.0 + 0.26 * beds * (lot - 0.5) + 0.2 * bands * (band - 0.5)) * (1.0 - 0.5 * joint) * (1.0 - 0.6 * crack) * (1.0 - 0.24 * vein);
          // (Not on a wall: every wall's foot is a hollow and its head a ridge, and the wall was black below and white above.)
          stone *= 1.0 + (0.14 * smoothstep(0.0, 0.8, -vDent) - 0.26 * smoothstep(0.0, 0.9, vDent)) * smoothstep(0.45, 0.75, vUp.y);
          // Moss grows out of the cracks and on the ledges, where soil holds, and on what looks up; none up on the
          // mountain: green crumbs on a bare wall are no moss. Its border is ragged, texel by texel, the rock beside it
          // damp and dark, and it is thin and dark at its rim and stands up pale in its middle.
          float holds = 0.3 * a.g + 0.2 * a.r + 0.3 * (1.0 - smoothstep(0.02, 0.15, off)) + 0.2 * beds * broken * smoothstep(0.5, 1.0, up2) * step(0.3, fract(lot * 7.3 + 0.6)) + 0.5 * (vUp.y - 0.45);
          float deep = holds + 0.22 * (fine.a - 0.5) + 0.1 * crumb + 0.3 * (0.48 - paleness(rock)) - 0.71, grows = smoothstep(${(SNOW - 12).toFixed(1)}, ${(SNOW - 26).toFixed(1)}, vAt.y);
          float moss = mix(step(0.0, deep), smoothstep(-0.03, 0.03, deep), melt) * grows;
          stone *= mix(vec3(1.0), vec3(0.66, 0.76, 0.64), smoothstep(-0.12, 0.0, deep) * grows);
          float stands = smoothstep(0.0, 0.14, deep);
          stone = mix(stone, lawn * uMoss * mix(vec3(1.3, 0.8, 0.6), mix(vec3(1.9, 1.05, 0.5), vec3(3.3, 1.35, 0.4), smoothstep(0.45, 0.7, fine.b)), stands), moss);
          ledge = mix(ledge, 0.5 * (stands - 0.5), moss);
          c = mix(c, stone, bare);
          if (bare > 0.5) { skin = SKIN_cliff; uv = wall; ua = wa; ub = wb; paint = rock; a = wide; if (lies < 0.5) f = fine; }
        }
        // High on the mountain snow lies on all of it but the walls, thinner where feet have been.
        float lain = 0.0, stroke = 0.0, glint = 0.0;
        if (vAt.y > ${(SNOW - 15).toFixed(1)}) {
          // It keeps to the slope as a whole, not to the ground's own corners, and to every ledge of the rock.
          vec2 falls = vec2(landAt(q + vec2(3.4, 0.0)) - landAt(q - vec2(3.4, 0.0)), landAt(q + vec2(0.0, 3.4)) - landAt(q - vec2(0.0, 3.4)));
          float slack = 2.0 * 3.4 / length(vec3(falls.x, 2.0 * 3.4, falls.y));
          float lies = snowOn(vec3(q.x, vAt.y, q.y), mix(vUp.y, slack, 0.8) + 0.3 * (f.g - 0.5) + 0.2 * (b.r - 0.5) + bare * 0.5 * (paleness(paint) - 0.42)) - 0.55 * trod * (0.55 + 0.9 * f.r), snow = mix(step(0.42 + 0.3 * (f.a - 0.5), lies), smoothstep(0.2, 0.7, lies), melt);
          vec3 white = skinAt(SKIN_snow, uv).rgb;
          if (snow > 0.5) { skin = SKIN_snow; paint = white; green = 0.0; }
          // A soft white, and in it what the wind drew: long small strokes a little darker, all the one way it blew.
          // (Turned with the slope they were sheared into woven patterns wherever the ground is flat.)
          float drawn = smoothstep(0.55, 0.63, texture2D(uNoise, vec2(dot(q, vec2(-0.5, 0.866)) * 2.3, dot(q, vec2(0.866, 0.5)) * 0.15)).g);
          c = mix(c, white * vec3(0.64, 0.68, 0.75) * (0.92 + 0.16 * a.g), snow);
          lain = snow; stroke = drawn * snow;
          // Small dark stones lie about on it, where it is not too steep for them.
          // (Two numbers for each spot out of whole ones: the usual sine leaves too few steps near nothing, where these look.)
          uvec2 spot = uvec2(ivec2(floor(q * 16.0)));
          uint lot = spot.x * 374761393u + spot.y * 668265263u;
          lot = (lot ^ (lot >> 13)) * 1274126177u;
          lot ^= lot >> 16;
          float own = float(lot & 65535u) / 65536.0, phase = float(lot >> 16) / 65536.0, grit = step(0.998, own) * step(0.9, vUp.y);
          c = mix(c, vec3(0.13, 0.125, 0.12), grit * snow);
          // And a few of its grains throw the sun at the eye, each for a step or two of the way.
          glint = step(own, 0.0025) * step(fract(phase + dot(uEye, vec3(0.31, 0.47, 0.23))), 0.3) * step(0.85, vUp.y) * snow;
        }
        n = reliefBy(n, vAt, skin, uv, ua, ub, paleness(paint), skin == SKIN_cliff ? 0.7 : skin == SKIN_sand ? 0.8 : skin == SKIN_snow ? 1.6 : 1.4);
        n = normalize(n + vec3(a.r - 0.5, 0.0, a.g - 0.5) * 0.35);
        // A bed's broken edge looks up and the one that hangs over it down: the light does the rest. Less so far off,
        // and on wet rock, which shines: there every edge was a white glint and every joint a black dash.
        n = normalize(n + vec3(0.0, 0.5 * ledge * bare * (1.0 - 0.8 * uWet) * (1.0 - smoothstep(0.04, 0.16, length(vec2(px.y, py.y)))), 0.0));

        c *= 0.86 + 0.28 * a.b;
        c = mix(c, vec3(0.04, 0.036, 0.034) * (0.6 + 0.8 * f.r), 0.85 * burnt(q, f.g));
        // Between the blades it is dark; where they are too far to be drawn it is they that are seen, and the sun in them.
        float blades = green * (1.0 - bare) * afar;
        c *= 1.0 - mix(0.6, 0.45, uNight) * (green * (1.0 - bare) - blades);
        // Afar the ground is the meadow that stands on it, as the eye would see that: along level land its tips, pale
        // and lit, and on a slope before the eye, or from above, what is between them, dark and blue. Measured against
        // tufts standing on the same spot, in the same light.
        float slant = dot(normalize(vUp), normalize(uEye - vAt)), into = smoothstep(0.1, 0.4, slant);
        // (Under a low sun its tips are warm, and less blue.)
        vec3 tips = mix(vec3(1.0, 1.1, 2.1) * vec3(1.0, 1.0, mix(0.75, 1.0, smoothstep(0.15, 0.6, uDir.y))), vec3(1.59, 1.49, 1.34), uNight);
        vec3 stands = mix(tips * mix(vec3(1.0), mix(vec3(0.66, 0.66, 0.76), vec3(0.75, 0.75, 0.95), uNight), into), vec3(1.34, 1.22, 1.12) * mix(vec3(1.18, 1.18, 1.3), vec3(1.0), smoothstep(0.1, 0.2, slant)), gold);
        // (The old wood's moss is its own colour already.)
        c = mix(c, c * mix(stands, mix(vec3(0.98, 1.12, 1.04), vec3(1.3, 1.22, 1.1), uNight), moss), blades);
        // The wind's waves are seen in them as far as the land goes: bright where a gust lays them over.
        c *= 1.0 + blades * gustAt(vAt.xz) * mix(0.22 * uWind.z, 0.4 + 0.5 * uWind.z, gold);
        float wet = max(uWet, smoothstep(0.7, 0.1, vAt.y));
        c *= 1.0 - 0.28 * uWet;
        // Grass is lit as what stands, as its tufts are (grassMesh), also where it is only this ground's colour.
        n = normalize(n + blades * mix(0.5 * smoothstep(0.75, 0.35, uDir.y) * (1.0 - uNight), 0.5, gold) * vec3(uDir.x, 0.0, uDir.z) / max(length(uDir.xz), 0.2));
        // (The plains' tall grass lets more of a sun behind it through than a meadow does.)
        // And the sun is looked for where its tips are: a low one passes over the ground and still lights what stands.
        vec3 o = shadeAll(vAt + vec3(0.0, mix(0.4, 1.1, gold) * blades, 0.0), n, c, mix(0.42, 0.85, gold) * blades, (1.0 - green * 0.75) * wet, ign(gl_FragCoord.xy));
        // Snow in the sun was blown out to one flat cream. It takes strong light back, and leaves the shade, the dusk
        // and the night as bright as they were.
        o /= 1.0 + 0.28 * lain * dot(o, vec3(0.3, 0.55, 0.15));
        // (Drawn after the light: strong light flattens what is in it, so in the sun a stroke is drawn darker than in the shade.)
        float bright = smoothstep(0.5, 2.2, dot(o, vec3(0.3, 0.55, 0.15)));
        o *= 1.0 - stroke * (0.05 + 0.1 * bright);
        // And the sun's yellow does not take on it, or with those strokes it is a dune.
        o *= mix(vec3(1.0), vec3(0.95, 1.0, 1.12), bright * lain);
        o += uKey * glint * bright * 1.6;
        gl_FragColor = vec4(o, 1.0);
      }`,
  });
  const cast = new THREE.ShaderMaterial({ vertexShader, fragmentShader: 'void main() { gl_FragColor = vec4(1.0); }', colorWrite: false, side: THREE.DoubleSide });
  const squares: THREE.Mesh[] = [];
  for (let q = 0; q < land.n; q += side) for (let p = 0; p < land.n; p += side) {
    const index = new Uint32Array(side * side * 6);
    let k = 0, low = Infinity, high = -Infinity;
    // In strips, so that the card still knows the corners of one row when the next one asks for them.
    for (let s = p; s < p + side; s += strip) for (let j = q; j < q + side; j++) for (let i = s; i < s + strip; i++) {
      const a = j * w + i, b = a + 1, c = a + w, d = c + 1;
      index[k++] = a; index[k++] = c; index[k++] = b; index[k++] = b; index[k++] = c; index[k++] = d;
    }
    for (let j = q; j <= q + side; j++) for (let i = p; i <= p + side; i++) { low = Math.min(low, h(i, j)); high = Math.max(high, h(i, j)); }
    const g = new THREE.BufferGeometry(), wide = (side * cell) / 2;
    g.setAttribute('position', places);
    g.setAttribute('normal', normals);
    g.setAttribute('dent', dents);
    g.setIndex(new THREE.BufferAttribute(index, 1));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(p * cell - LAND / 2 + wide, (low + high) / 2, q * cell - LAND / 2 + wide), Math.hypot(wide, wide, (high - low) / 2));
    const mesh = new THREE.Mesh(g, seen);
    mesh.renderOrder = 0.5;
    squares.push(mesh);
  }
  return { squares, seen, cast };
}

/** Where the grass thins out to none: over the last of its reach, from this share of it on. */
const THINS = 0.7;

/**
 * Between which two ways the eye sees anything, as angles around it: what it sees lies between the corners of its
 * picture. Null if that takes in what is right under it, or right over it: then it may be anywhere.
 */
export function seesBetween(eye: THREE.Camera): [from: number, to: number] | null {
  const m = eye.matrixWorld.elements, p = eye.projectionMatrix.elements, wide = 1 / p[0]!, tall = 1 / p[5]!;
  if (Math.abs(m[1]!) <= Math.abs(m[9]!) * wide && Math.abs(m[5]!) <= Math.abs(m[9]!) * tall) return null;
  const ahead = Math.atan2(-m[10]!, -m[8]!);
  let least = 0, most = 0;
  for (const i of [-wide, wide]) for (const j of [-tall, tall]) {
    const off = Math.atan2(m[2]! * i + m[6]! * j - m[10]!, m[0]! * i + m[4]! * j - m[8]!) - ahead, turned = off - Math.round(off / (Math.PI * 2)) * Math.PI * 2;
    least = Math.min(least, turned); most = Math.max(most, turned);
  }
  return [ahead + least, ahead + most];
}

export function seaMesh(lit: Lit, /** For a machine without a graphics card. */ coarse: boolean): THREE.Mesh {
  // Rings around the eye, close where one stands on the shore, wide enough to reach the horizon.
  const grows = coarse ? 0.16 : 0.05, around = coarse ? 40 : 104, rings = [0];
  while (rings.at(-1)! < 1900) rings.push(rings.at(-1)! + Math.max(coarse ? 2 : 0.8, rings.at(-1)! * grows));
  const place = new Float32Array(rings.length * (around + 1) * 3), index: number[] = [];
  rings.forEach((r, j) => { for (let i = 0; i <= around; i++) { const a = (i / around) * Math.PI * 2, k = j * (around + 1) + i; place[k * 3] = Math.cos(a) * r; place[k * 3 + 2] = Math.sin(a) * r; } });
  // Slice by slice around the eye, and once more around: so the slices the eye sees lie in a row wherever it looks, and
  // the others, three in four, are not sent to the card at all.
  for (let i = 1; i <= around * 2; i++) for (let j = 1; j < rings.length; j++) { const k = j * (around + 1) + (i - 1) % around + 1; index.push(k, k - 1, k - around - 2, k, k - around - 2, k - around - 1); }
  const slice = (rings.length - 1) * 6, g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(place, 3));
  g.setIndex(index);
  // The same sum as core `swellAt`, spelled out, with its slope and how near a crest it is. A train of waves is only as
  // long drawn as the rings are close enough for it; how it is lit goes on beyond.
  const n = (v: number) => v.toFixed(5), swell = (part: (w: typeof WAVES[number]) => string) => WAVES.map((w) => `{ float a = ${n(w.calm)} + ${n(w.storm)} * rough, p = xz.x * ${n(w.x)} + xz.y * ${n(w.z)} - uTime * ${n(w.runs)}, e = exp(sin(p) - 1.0); ${part(w)} }`).join('\n        ');
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms: apart(lit), transparent: true, side: THREE.DoubleSide,
    vertexShader: /* glsl */`
      ${COMMON}
      varying vec3 vAt; varying float vOut;
      void main() {
        vec3 p = position + vec3(uEye.x, 0.0, uEye.z);
        vec2 xz = p.xz; float far = length(position.xz), rough = pow(uWind.z, 1.6), y = 0.0;
        // Low by the shore, long and high farther out.
        vOut = ${n(SHOAL)} + ${n(1 - SHOAL)} * mix(smoothstep(0.6, 9.0, -landAt(xz)), 1.0, smoothstep(${n(OUT[0])}, ${n(OUT[1])}, max(abs(xz.x), abs(xz.y))));
        vOut *= mix(${n(POND)}, 1.0, 1.0 - tarnBy(xz));
        ${swell((w) => `y += a * 1.9 * (e - 0.4658) * (1.0 - smoothstep(${n(w.long * (coarse ? 1.2 : 3))}, ${n(w.long * (coarse ? 2.5 : 7))}, far));`)}
        p.y = y * vOut;
        vAt = p;
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: /* glsl */`
      ${COMMON} ${SKY} ${SHADOW} ${HULL_GLSL}
      varying vec3 vAt; varying float vOut;
      uniform vec4 uShip; uniform mat4 uHull; uniform vec3 uShipGoes; uniform vec4 uRings[${RINGS}]; uniform vec3 uRinged;
      #ifndef BARE
      /* Small ripples all over the water, as high as they stand above the rest of them: 0 on average, seldom beyond
         2 either way. Three sizes of them lie over one another, each drifting its own way, so that a high spot comes
         and goes where two meet and none keeps its place or its shape. cell: how wide the smallest are, in metres,
         which the size the noise comes in follows step by step, a new one fading in as the smallest fades out.
         long2: how many times longer than wide they are, along y. Each drifts by whole turns of the noise in an
         hour, when uTime starts over. */
      float glints(vec2 q, float cell, float long2) {
        float l = log2(cell), n = floor(l), f = l - n, sum = 0.0, all = 0.0;
        for (int k = 0; k < 3; k++) {
          float w = k == 0 ? 0.5 * sq(1.0 - f) : k == 1 ? 0.5 + f * (1.0 - f) : 0.5 * f * f, m = mod(n + 60.0, 3.0);
          vec2 drifts = m < 0.5 ? vec2(0.025, 0.02) : m < 1.5 ? vec2(-0.03, 0.005) : vec2(0.005, -0.025);
          sum += w * (textureLod(uNoise, q * vec2(1.0, 1.0 / long2) / (64.0 * exp2(n)) + 0.37 * m + uTime * drifts, 1.0).a - 0.5); all += w * w; n += 1.0;
        }
        return sum / (0.13 * sqrt(all));
      }
      /* Two such fields, one fading into the other, and as rough in between as either alone. */
      float both(float a, float b, float t) { return mix(a, b, t) / sqrt(1.0 - 2.0 * t * (1.0 - t)); }
      #endif
      void main() {
        // In the boat's own metres: right, and back from its middle.
        vec2 by = vAt.xz - uShip.xy; by = vec2(by.x * uShip.z - by.y * uShip.w, by.x * uShip.w + by.y * uShip.z);
        float hull = 99.0, aft = by.y - 2.6;
        if (uShipGoes.y > 0.5 && dot(by, by) < 30.0) {
          // No sea inside it, however it heels: up to the middle of its planks, which are 3.5 cm thick.
          vec3 p = (uHull * vec4(vAt, 1.0)).xyz;
          hull = abs(p.x) - hullAt(p);
          if (hull < -0.02) discard;
        }
        vec3 to = vAt - uEye; float far = length(to); vec3 d = to / far;
        float calm = 1.0 / (1.0 + far * 0.012);
        vec2 w1 = vAt.xz * 0.034 + uTime * vec2(0.011, 0.007), w2 = vAt.xz * 0.083 - uTime * vec2(0.013, -0.009), w3 = vAt.xz * 0.31 + uTime * vec2(0.03, 0.022);
        float e = 0.006;
        vec2 s1 = vec2(texture2D(uNoise, w1 + vec2(e, 0.0)).g - texture2D(uNoise, w1 - vec2(e, 0.0)).g, texture2D(uNoise, w1 + vec2(0.0, e)).g - texture2D(uNoise, w1 - vec2(0.0, e)).g);
        vec2 s2 = vec2(texture2D(uNoise, w2 + vec2(e, 0.0)).b - texture2D(uNoise, w2 - vec2(e, 0.0)).b, texture2D(uNoise, w2 + vec2(0.0, e)).b - texture2D(uNoise, w2 - vec2(0.0, e)).b);
        vec2 s3 = (texture2D(uNoise, w3).ba - 0.5) * 0.1;
        vec2 slope = (s1 * 2.4 + s2 * 1.1 + s3 * calm) * (0.55 + 0.9 * uWind.z), xz = vAt.xz, rides = vec2(0.0);
        float rough = pow(uWind.z, 1.6), crest = 0.0, tall = 0.0;
        ${swell((w) => `rides += vec2(${n(w.x)}, ${n(w.z)}) * a * 1.9 * cos(p) * e * (1.0 - smoothstep(${n(w.long * 12)}, ${n(w.long * 40)}, far)); crest += a * e; tall += a;`)}
        slope += rides * vOut; crest /= tall;
        // The tarn lies still: what the wind does to it comes and goes in patches.
        float pond = tarnBy(xz), cat = smoothstep(0.42, 0.66, texture2D(uNoise, xz * 0.011 + uTime * 0.006 * uWind.xy).g);
        slope *= mix(1.0, 0.16 + 0.34 * cat + 0.5 * uWind.z, pond);
        // Rings run out from every step and stroke of whoever wades or swims, wider and fainter, and from every drop of rain.
        float stirred = 0.0, frays = 0.0;
        #ifndef BARE
        if (uRinged.z > 0.0 && distance(xz, uRinged.xy) < uRinged.z) for (int i = 0; i < ${RINGS}; i++) {
          float age = uTime - uRings[i].z;
          if (age < 0.0 || age > ${RING_S.toFixed(1)}) continue;
          vec2 off = xz - uRings[i].xy; float l = length(off), out2 = 0.18 + 1.9 * (1.0 - exp(-0.62 * age)), wide = 0.1 + 0.09 * age, q = (l - out2 + (s3.x + s3.y) * 1.6) / wide;
          float left = uRings[i].w * sq(1.0 - age / ${RING_S.toFixed(1)}), ring = exp(-q * q) * left;
          slope -= off / max(l, 0.05) * q * ring * 0.85;
          frays += smoothstep(0.16, 0.6, ring) * 0.55 + exp(-age * 1.1) * smoothstep(out2 + 0.25, out2 - 0.6, l + (s3.x - s3.y) * 5.0) * sq(uRings[i].w) * 0.5;
        }
        #endif
        for (int i = 0; i < ${FEET}; i++) {
          vec2 off = vAt.xz - uFeet[i].xz; float l = length(off), wades = min(uFeet[i].w, 1.0) * step(uFeet[i].y, 0.3) * step(-3.0, uFeet[i].y);
          if (wades <= 0.0 || l > 6.0) continue;
          #ifdef BARE
          float ring = sin(l * 6.0 - uTime * 6.5 + (s3.x + s3.y) * 20.0) * exp(-l * 0.75) * smoothstep(0.1, 0.5, l) * wades;
          slope += off / max(l, 0.05) * ring * 0.42;
          stirred += smoothstep(0.3, 0.75, ring) + 0.5 * smoothstep(0.75, 0.3, l) * wades;
          #else
          stirred += 0.45 * smoothstep(0.7, 0.3, l) * wades;
          #endif
        }
        // The boat parts it: foam along its sides, a wake that opens behind it.
        float goes = clamp(abs(uShipGoes.x) / 5.0, 0.0, 1.0) * uShipGoes.y, churn = 0.0;
        if (uShipGoes.y > 0.5 && abs(by.x) < 26.0 && by.y > -6.0 && by.y < 60.0) {
          if (by.y < 4.5) churn += smoothstep(0.5, 0.0, hull + 4.0 * max(-3.1 - by.y, 0.0)) * (0.12 + goes * (0.6 + 0.5 * smoothstep(-1.0, -3.4, by.y)));
          // Its bow throws a wave to either side that runs out along the hull and far behind; between them, white water.
          // What is behind lies where the boat was: on the bend it came round.
          float fore = by.y + 3.1, past = clamp(by.y, 0.0, 30.0); by.x += 0.5 * uShipGoes.z * past * past;
          if (fore > 0.0) {
            float arm = abs(by.x) - 0.2 - 0.4 * pow(fore, 0.88) + (s3.x + s3.y) * 3.0, dies = exp(-fore / (3.0 + 16.0 * goes)) * goes * smoothstep(0.0, 0.5, fore);
            // Not one line but short crests one behind the other, here thick and there torn.
            float patchy = smoothstep(0.34, 0.62, texture2D(uNoise, xz * 0.045).b * 0.6 + texture2D(uNoise, xz * 0.11).g * 0.4), steps = smoothstep(-0.5, 0.9, sin(fore * 1.7 - abs(by.x) * 1.5 + patchy * 2.0));
            churn += smoothstep(0.3 + fore * 0.07, 0.0, abs(arm)) * mix(1.0, steps * (0.25 + 0.75 * patchy), smoothstep(1.5, 5.0, fore)) * 0.95 * dies;
            churn += smoothstep(1.15 + aft * 0.07, 0.0, abs(by.x) + (s3.x - s3.y) * 5.0) * (0.35 + 0.65 * patchy) * smoothstep(0.0, 1.0, aft) * exp(-aft / (2.0 + 9.0 * goes)) * goes * 1.1;
            slope += vec2(uShip.z, -uShip.w) * sign(by.x) * sin(arm * 2.6) * exp(-abs(arm) * 0.5) * dies * 0.6;
          }
          frays += churn * 1.15;
        }
        #ifndef BARE
        if (uWet > 0.03 && far < 45.0) for (int i = 0; i < 2; i++) {
          vec2 q = vAt.xz * (1.5 + float(i) * 0.9) + float(i) * 3.7, id = floor(q);
          float own = fract(sin(dot(id, vec2(12.9898, 78.233))) * 43758.5453), t = fract(uTime * 1.3 + own * 9.0);
          vec2 f = fract(q) - 0.5 - (vec2(own, fract(own * 57.0)) - 0.5) * 0.4; float l = length(f);
          slope += f / max(l, 0.02) * smoothstep(0.07, 0.0, abs(l - t * 0.36)) * (1.0 - t) * uWet * 0.55 * (1.0 - far / 45.0);
        }
        #endif
        vec3 n = normalize(vec3(-slope.x, 1.0, -slope.y));
        vec3 r = reflect(d, n); r.y = abs(r.y) + 0.015; r = normalize(r);
        float facing = clamp(dot(-d, n), 0.0, 1.0), mirror = 0.025 + 0.975 * pow(1.0 - facing, 5.0);
        // Beyond the land's square there is no ground to see through the water.
        float deep = mix(vAt.y - landAt(vAt.xz), 14.0, smoothstep(${n(OUT[0])}, ${n(LAND / 2 - 1)}, max(abs(vAt.x), abs(vAt.z))));
        float sun = sunOn(vAt, vec3(0.0, 1.0, 0.0), vec3(0.0, 1.0, 0.0), ign(gl_FragCoord.xy)) * cloudShade(vAt);
        vec3 lit = uKey * max(uDir.y, 0.0) * sun * 0.5 + uShade * 0.9 + uUp * 0.3;
        // In the sea it is blue over the deep; the tarn is brown with what fell into it.
        vec3 water = mix(mix(vec3(0.05, 0.2, 0.19), vec3(0.008, 0.05, 0.075), smoothstep(0.5, 9.0, deep)), mix(vec3(0.1, 0.13, 0.045), vec3(0.03, 0.062, 0.026), smoothstep(0.2, 2.8, deep)), pond) * lit;
        // Low sun shines through the swell.
        water += vec3(0.02, 0.14, 0.1) * uKey * sun * pow(max(dot(d, uDir), 0.0), 4.0) * 0.12;
        // A crest is thin: light comes through it, green, from the sky and from the sun behind it.
        water += vec3(0.05, 0.3, 0.26) * smoothstep(0.5, 0.95, crest) * smoothstep(0.02, 0.5, rough * vOut) * (uShade * 0.8 + uUp * 0.5 + uKey * sun * (0.1 + 0.4 * pow(max(dot(d, uDir), 0.0), 3.0)));
        vec3 sky = skyIn(r, 0.0);
        mirror *= 1.0 - 0.25 * pond;
        #ifndef BARE
        // And the wood and the slopes around the tarn stand in it, upside down: along the way the light came, what reaches over it.
        if (pond > 0.01 && mirror > 0.04) {
          float open2 = 1.0, went = 5.0; vec3 stands = vec3(0.0);
          for (int i = 0; i < 6 && open2 > 0.02; i++) {
            vec3 q = vAt + r * went, there = texture2D(uShelter, q.xz / ${LAND.toFixed(1)} + 0.5).rgb;
            float ground = there.b * ${RISE.toFixed(1)} + ${LOWEST.toFixed(1)}, top = ground + 11.0 * smoothstep(0.1, 0.7, there.r), hit = open2 * smoothstep(-0.8, 1.6, top - q.y);
            stands += hit * mix(mix(vec3(0.05, 0.11, 0.03), vec3(0.13, 0.13, 0.12), smoothstep(5.0, 12.0, ground)), vec3(0.02, 0.055, 0.02), smoothstep(0.0, 2.0, q.y - ground)) * (uShade * 1.5 + uUp * 0.6 + uKey * max(uDir.y, 0.1) * 0.7) * exp(-went * 0.012);
            stands += hit * skyIn(normalize(vec3(r.x, 0.03, r.z)), 0.0) * (1.0 - exp(-went * 0.012)); open2 -= hit; went *= 1.55;
          }
          sky = mix(sky, sky * open2 + stands, pond);
        }
        #endif
        vec3 c = mix(water, sky, mirror);
        vec3 h = normalize(uDir - d);
        c += uKey * sun * (pow(max(dot(n, h), 0.0), 420.0) * 16.0 + pow(max(dot(n, h), 0.0), 60.0) * 0.55 + pow(max(dot(n, h), 0.0), 18.0) * 0.16 * (1.0 - smoothstep(0.1, 0.6, uSun.y))) * (0.3 + 0.7 * mirror + 0.2);
        #ifndef BARE
        // A path of glitter toward a low sun, and toward the moon: the water is all small facets, and wherever one would
        // have to be tilted only a little to throw the light at the eye, some are. Many of them along the way to the
        // light, where they melt into one another; few to its sides and toward the eye, single sparks.
        // Behind haze, mist or cloud the light comes from a wide patch of sky, not from one spot: the path is wider
        // then, dimmer and milky, and the air before it veils it like everything else out there.
        float veil = clamp(smoothstep(0.2, 0.9, uCloud) + smoothstep(0.2, 0.9, (uHaze.w - 5.0) / 5.0), 0.0, 1.0);
        vec2 tilt = -h.xz / max(h.y, 0.05) - slope; float ruffled = 0.13 + 0.1 * uWind.z + 0.16 * veil;
        float path = exp(-dot(tilt, tilt) / (2.0 * ruffled * ruffled)) * (1.0 - smoothstep(0.3, 0.75, uDir.y)) * (1.0 - pond);
        // How many metres of water a pixel is wide out there, and how many times longer than wide, so flatly is it seen.
        float pixel = max(far * length(dFdx(d)), 1e-4), lies = clamp(far / max(uEye.y - vAt.y, 0.4), 1.0, 400.0);
        if (path > 0.008) {
          // Toward the horizon they are too flat to tell apart, and behind a veil too dim: an even shine.
          float z = 0.0, even = max(smoothstep(40.0, 90.0, lies), min(1.25 * veil, 1.0));
          // Which facets are alight is read from the water, not drawn by lot: where the ripples of glints() stand
          // high. A fleck is some pixels wide and two or three high wherever it lies, so near the eye it is round and
          // a hand wide, and far out, seen flatly, metres long toward the eye: that one from a field drawn out the
          // way one looks, which is the nearest of sixteen ways, so that no step of the eye turns it.
          if (even < 1.0) {
            float longer = smoothstep(6.5, 9.0, lies);
            if (longer < 1.0) z = glints(vAt.xz, max(2.0, 1.1 * lies) * pixel, 1.0);
            if (longer > 0.0) {
              float turn = atan(d.z, d.x) * 2.546479 + 0.5, nth = floor(turn), next = smoothstep(0.8, 1.0, turn - nth), cell = max(2.0, 0.28 * lies) * pixel;
              vec2 way = vec2(cos(nth * 0.3926991), sin(nth * 0.3926991));
              float drawn = glints(vec2(way.x * vAt.z - way.y * vAt.x, dot(way, vAt.xz)), cell, 4.0);
              if (next > 0.0) {
                way = vec2(way.x * 0.9238795 - way.y * 0.3826834, way.y * 0.9238795 + way.x * 0.3826834);
                drawn = both(drawn, glints(vec2(way.x * vAt.z - way.y * vAt.x, dot(way, vAt.xz)), cell, 4.0), next);
              }
              z = both(z, drawn, longer);
            }
          }
          // The more of them are alight the nearer the middle of the path; each swells and fades, none goes on or off.
          float from = mix(2.3, -1.3, sqrt(path) * mix(1.0, 0.75, uNight)), alight = mix(smoothstep(from - 0.6, from + 0.6, z), smoothstep(2.4, -2.4, from), even);
          c += uKey * sun * alight * smoothstep(0.008, 0.06, path) * (0.4 + 0.6 * path) * mix(6.0, 1.2, uNight) / (1.0 + 3.0 * veil);
        }
        #endif
        // The surf runs up the sand in thin torn lines, one after the other, and leaves lace behind; out on the swell a few
        // crests break.
        float lace = texture2D(uNoise, vAt.xz * 0.16 + uTime * 0.012).a * 0.6 + texture2D(uNoise, vAt.xz * 0.05 - uTime * 0.01).b * 0.4;
        float slow = texture2D(uNoise, vAt.xz * 0.012).r, foam = 0.55 * stirred * smoothstep(0.35, 0.6, lace);
        // What a wave leaves is a net of thin lines, torn wider the older it is.
        float net = min(abs(texture2D(uNoise, vAt.xz * 0.19 + vec2(uTime * 0.006, slow)).a - 0.5), abs(texture2D(uNoise, vAt.xz * 0.27 - vec2(slow, uTime * 0.005)).b - 0.5));
        // So is what somebody in the water leaves: white at first, then a net that frays.
        foam += smoothstep(0.014 + 0.2 * sq(min(frays, 1.0)), 0.0, net) * smoothstep(0.03, 0.4, frays) * 0.85 + smoothstep(0.75, 1.5, frays) * 0.5;
        // None of it on the tarn.
        float open = 1.0 - pond;
        // And it ends in tongues, some farther up the sand than others, not where its level cuts the slope: on an even beach that is a straight line.
        float ends = deep - mix(0.15, 0.03, pond) * smoothstep(0.34, 0.66, texture2D(uNoise, vAt.xz * 0.031 + vec2(uTime * 0.0035, -uTime * 0.0025)).b * 0.75 + lace * 0.25);
        for (int i = 0; i < 2; i++) {
          float t = fract(uTime * 0.075 + slow * 1.6 + float(i) * 0.5), at2 = 1.5 * (1.0 - t) * (1.0 - t) - 0.02, off = ends - at2 - (lace - 0.5) * 0.35;
          foam += (smoothstep(0.1, 0.0, abs(off)) + 0.6 * step(0.0, off) * smoothstep(0.5, 0.0, off) * smoothstep(0.008 + 0.075 * sq(max(1.0 - off * 2.2, 0.0)), 0.0, net) * smoothstep(0.36, 0.56, lace)) * smoothstep(0.0, 0.15, t) * smoothstep(1.0, 0.75, t) * open;
        }
        foam += smoothstep(0.1, 0.02, ends + (lace - 0.5) * 0.12) * 0.7 * smoothstep(0.35, 0.55, lace) * (0.06 + 0.94 * open);
        foam += smoothstep(0.62, 0.74, texture2D(uNoise, vAt.xz * vec2(0.021, 0.034) + uTime * uWind.xy * 0.004).g * 0.6 + lace * 0.4) * 0.5 * smoothstep(2.5, 7.0, deep) * smoothstep(0.1, 0.8, uWind.z) * calm;
        // In a strong wind the crests break, and what they leave is drawn out along it in streaks.
        float blows = smoothstep(0.4, 0.95, uWind.z) * vOut;
        if (blows > 0.01) {
          vec2 along = vec2(dot(xz, uWind.xy), dot(xz, vec2(-uWind.y, uWind.x)));
          float torn = texture2D(uNoise, along * vec2(0.035, 0.16) - vec2(uTime * 0.05, 0.0)).a, streak = texture2D(uNoise, along * vec2(0.006, 0.07) + slow * 0.2).b;
          foam += blows * (smoothstep(0.66, 0.92, crest + 0.5 * (torn - 0.5) + 0.35 * (lace - 0.5)) * 1.1 + 0.55 * smoothstep(0.6, 0.78, streak * 0.75 + torn * 0.35) * smoothstep(120.0, 20.0, far));
        }
        c = mix(c, vec3(0.86, 0.92, 0.92) * (uKey * max(uDir.y, 0.12) * sun * 0.55 + uShade * 1.4), clamp(foam, 0.0, 1.0) * 0.85);
        for (int i = 0; i < ${2}; i++) {
          vec3 q = uFire[i].xyz - vAt; float l = length(q);
          c += uFireCol[i] * pow(max(dot(r, q / l), 0.0), 40.0) * 2.0 * sq(max(1.0 - l / (uFire[i].w * 2.4), 0.0)) / (1.0 + l);
        }
        gl_FragColor = vec4(c, clamp(smoothstep(-0.02, 1.6, deep) * 0.7 + mirror + foam * 0.9 + smoothstep(1.2, 4.5, deep) * 0.3, 0.0, 1.0) * smoothstep(0.0, 0.022, ends));
      }`,
  }));
  mesh.frustumCulled = false;
  mesh.onBeforeRender = (_, __, eye) => {
    const sees = seesBetween(eye), from = sees ? Math.floor(sees[0] / (Math.PI * 2) * around - 0.5) : 0, many = Math.min(around, sees ? Math.ceil(sees[1] / (Math.PI * 2) * around + 0.5) - from : around);
    g.setDrawRange((from % around + around) % around * slice, many * slice);
  };
  mesh.renderOrder = 2;
  return mesh;
}

/**
 * Grass: tufts around the eye, as many as `count`. Within `near` metres of the eye all of them stand, and beyond it fewer
 * and fewer, out to `far`: each has a distance of its own at which it is gone, so the meadow thins out over a long way
 * and has no edge that travels with whoever walks through it. `dry`: it grows where the land is dry. In the old wood a
 * tuft is another plant, by `wood`: which skin it wears there, whether a card shows the `whole` of it or any stretch of
 * one that repeats, how much wider and higher it is than in the meadow, and how much of the floor its `patch`es leave
 * free, 0 to 1.
 */
export type Grass = THREE.Mesh & {
  /**
   * Before a picture: sends the card only those tufts that may be in it. It finds out by itself, but for every corner of
   * every tuft, and most are behind the eye or beside what it sees: a phone's card has better things to do.
   * `slack`: takes a few more along, in metres, and lets them be until the eye has moved as far or turned by a few
   * degrees. Gone through for every picture, many thousand tufts cost the page more than they would a strong card.
   */
  picks(eye: THREE.Camera, slack?: number): void;
};
export function grassMesh(tuft: Model, count: number, near: number, far: number, seed: number, dry: boolean, wood: { skin: number; whole: boolean; wide: number; high: number; patch: number }, /** On the plains: how much wider and higher it is, and how many of them stand, 0 to 1. */ plain: readonly [number, number, number], soft: boolean, lit: Lit, palette: Palette): Grass {
  const g = new THREE.InstancedBufferGeometry();
  g.index = tuft.index;
  for (const k of ['position', 'normal', 'color', 'trait', 'tile']) g.setAttribute(k, tuft.getAttribute(k));
  const seat = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) for (let c = 0; c < 4; c++) seat[i * 4 + c] = hash(i, c, seed);
  g.setAttribute('seat', new THREE.InstancedBufferAttribute(seat, 4));
  // How far each is seen. A tuft seen twice as far has a square four times as large to itself (see the shader), so with
  // as many of them at every distance, in even steps of its logarithm, a quarter as many stand twice as far out. The
  // last stretch has a few more, spread evenly: there they thin out to none.
  const goes = new Float32Array(count), thins = THINS * far, even = 2 * Math.log(thins / near), most = even / (even + far / thins);
  for (let i = 0; i < count; i++) { const u = hash(i, 4, seed); goes[i] = u < most ? near * (thins / near) ** (u / most) : thins + (far - thins) * (u - most) / (1 - most); }
  g.setAttribute('goes', new THREE.InstancedBufferAttribute(goes, 1));
  g.instanceCount = count;
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms: { ...apart(lit), ...groundUniforms(palette), uSeeds: { value: dry ? 1 : 0 }, uWood: { value: new THREE.Vector4(wood.skin, wood.whole ? 1 : 0, wood.wide, wood.high) }, uPatch: { value: wood.patch }, uPlain: { value: new THREE.Vector3(...plain) } }, side: THREE.DoubleSide, alphaToCoverage: soft,
    vertexShader: /* glsl */`
      ${COMMON} ${SWAY} ${GROUND}
      uniform float uSeeds, uPatch;
      uniform vec4 uWood; // in the old wood: its skin, whether a card shows all of it, how much wider and higher it is
      uniform vec3 uPlain; // on the plains: how much wider and higher, and how many of them stand
      attribute vec4 seat, trait; attribute vec3 color, tile; attribute float goes;
      varying vec3 vAt, vUp, vTint, vTile; varying float vTip, vSide, vWood;
      void main() {
        // Each tuft has its place in a square of its own that repeats, twice as wide as the tuft is seen far (goes).
        // So no two go together, and one that is seen far stands in few places.
        vec2 xz = uEye.xz + mod(seat.xy * 2.0 * goes - uEye.xz + goes, 2.0 * goes) - goes, from = xz - uEye.xz;
        // How far out it is, measured so that a square is nearly filled to its corners: a tuft changes its place at its
        // square's edge, which it must not be seen doing.
        float out4 = sqrt(length(from * from));
        if (out4 >= goes) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
        // Farther out, where fewer stand, each is wider by as much, and the meadow stays closed.
        float y = landAt(xz), e = 1.5, widen = clamp(out4 / ${near.toFixed(1)}, 1.0, ${(THINS * far / near).toFixed(2)});
        // Most of them are behind the eye or beside what it sees: those are done with here.
        vec4 seen = projectionMatrix * viewMatrix * vec4(xz.x, y, xz.y, 1.0);
        float room = 1.0 + 1.6 * widen;
        if (seen.w < -room || any(greaterThan(abs(seen.xy), seen.w + room * (1.0 + vec2(projectionMatrix[0][0], projectionMatrix[1][1]))))) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
        vec3 up = normalize(vec3(landAt(xz - vec2(e, 0.0)) - landAt(xz + vec2(e, 0.0)), 2.0 * e, landAt(xz - vec2(0.0, e)) - landAt(xz + vec2(0.0, e))));
        float grows = grassy(xz, y, up.y), tall = texture2D(uNoise, xz * 0.03 + 0.2).g;
        if (uSeeds > 0.5 && plainAt(xz).x < 0.5) grows *= smoothstep(0.42, 0.66, texture2D(uNoise, xz * 0.0052).r * 0.7 + texture2D(uNoise, xz * 0.021 + 0.4).g * 0.3 + 0.08);
        // Each has its own mind about where it is too dry, sandy or trodden, and is small where it only just grows.
        float thrives = grows - 0.1 - seat.z * 0.6;
        float size = step(0.0, thrives) * mix(0.42, 1.0, smoothstep(0.0, 0.28, thrives)) * (0.7 + 0.5 * seat.w) * (0.62 + 0.95 * smoothstep(0.38, 0.72, tall)) * (0.4 + 0.6 * grows);
        // Under the tall pines it is the wood's own plant, one or the other, never half of each: it does not mind the
        // shade, and stands in patches of its own.
        // Toward the meadow fewer and fewer of them are, over some steps.
        float inWood = step(0.3 + 0.55 * fract(seat.z * 7.31), oldAt(xz));
        if (inWood > 0.5) {
          // In islands, with moss between, and rather at the foot of a trunk, where the crowns are thickest.
          float isle = texture2D(uNoise, xz * 0.043 + 0.6).b * 0.7 + texture2D(uNoise, xz * 0.19).a * 0.3 + 0.5 * (texture2D(uShelter, xz / ${LAND.toFixed(1)} + 0.5).r - 0.72);
          float lives = fertile(xz, y, up.y) * smoothstep(uPatch, uPatch + 0.1, isle) - 0.12 - seat.z * 0.3;
          size = step(0.0, lives) * mix(0.55, 1.0, smoothstep(0.0, 0.3, lives)) * (0.72 + 0.5 * seat.w);
        }
        // On the plains it stands to the hip, every tuft of it, and as thick as it can.
        vec2 plain = plainAt(xz);
        float inPlain = (1.0 - inWood) * step(0.25 + 0.5 * fract(seat.z * 5.77), golden(xz, plain.x));
        if (inPlain > 0.5) {
          float lives = grassy(xz, y, up.y) - 0.1 - seat.z * 0.3;
          size = step(0.0, lives) * mix(0.5, 1.0, smoothstep(0.0, 0.25, lives)) * (0.8 + 0.3 * seat.w) * (0.8 + 0.4 * tall);
          // Every tuft there is two and a half times a meadow's: only so many of them stand that the field costs the
          // graphics card no more pixels than a meadow does.
          size *= step(fract(seat.x * 91.7 + seat.y * 47.3), uPlain.z);
        }
        // Over the last fifth of its way out it sinks, among others that stay.
        size *= 1.0 - smoothstep(0.8 * goes, goes, out4);
        // A blade right before the eye would hide the island behind it.
        size *= smoothstep(0.6, 1.9, length(vec3(xz.x, y + 0.3, xz.y) - uEye));
        float a = seat.z * 40.0, s = sin(a), c = cos(a);
        vec3 q = position * mix(mix(vec3(1.25, 1.0, 1.25), uPlain.xyx, inPlain), uWood.zwz, inWood) * size * vec3(widen, 1.0, widen);
        vec3 p = vec3(xz.x + q.x * c - q.z * s, y + q.y - 0.04, xz.y + q.x * s + q.z * c);
        // On a slope its foot follows the ground.
        p.y -= dot(up.xz, p.xz - xz) / max(up.y, 0.4);
        vec2 stood = p.xz;
        p = sway(p, vec3(xz.x, y, xz.y), trait.x * mix(mix(1.7, 2.2, inPlain), 0.8, inWood) * size, 0.0);
        // A gust runs through it in waves: it lays the tall grass of the plains over, and that shows its pale side. A card
        // has one bend, at half its height: laid over by the tip alone, every blade on it would be broken there.
        float gust = gustAt(xz), lays = sqrt(sqrt(trait.x)) * q.y * inPlain * (0.08 + (0.3 + 0.45 * uWind.z) * gust);
        p.xz += uWind.xy * (uWind.z * trait.x * size * 0.55 * gust * (1.0 - inPlain) + lays);
        p.y -= 0.4 * lays;
        // It parts for whoever wades through it, stands up again behind them, and lies down around who sits in it (w above 1).
        // Away from them goes a blade by where it grows, not by where the wind has its tip: that may be past them already.
        for (int i = 0; i < ${FEET}; i++) {
          vec2 track = uTrack[i] - uFeet[i].xz; float ago = clamp(dot(stood - uFeet[i].xz, track) / max(dot(track, track), 0.01), 0.0, 1.0);
          vec2 off = stood - uFeet[i].xz - track * ago; float near2 = length(off), lies = max(uFeet[i].w - 1.0, 0.0), press = min(uFeet[i].w, 1.0) * (1.0 - ago * ago) * smoothstep(0.95 + 1.15 * lies, 0.15 + 0.5 * lies, near2) * smoothstep(1.2, 0.2, abs(y - uFeet[i].y)) * trait.x;
          p.xz += off / max(near2, 0.05) * press * (0.42 + 0.2 * lies); p.y -= press * q.y * (0.55 + 0.27 * lies);
        }
        vAt = p; vUp = up; vTip = trait.x; vTile = tile; vSide = trait.z; vWood = inWood - inPlain;
        // A wider card shows more blades, not broader ones, and those in its middle stay where they are.
        vTile.x += 0.5 * trait.z * (widen - 1.0);
        // Grass stands: a low sun falls on its side, and lights it long after the ground it stands on has gone dim. The
        // plains' tall grass at any hour, a meadow's and the wood's plants the more the lower the sun is.
        vUp += mix(0.5 * smoothstep(0.75, 0.35, uDir.y) * (1.0 - uNight), 0.5, inPlain) * vec3(uDir.x, 0.0, uDir.z) / max(length(uDir.xz), 0.2);
        vTint = color * turf(xz, y) * (0.82 + 0.36 * seat.w) * (1.0 + 0.22 * gust * uWind.z);
        // Thinner blades, and more of them to a tuft.
        if (inPlain > 0.5) { vTile.x *= 1.6; vTint = color * straw(xz, y, plain.y) * (0.74 + 0.46 * seat.w) * (1.0 + (0.4 + 0.5 * uWind.z) * gust); }
        // How far out on its card a spot is, is its glow (client/gloamflora.ts).
        if (inWood > 0.5) { vTile = vec3(uWood.y > 0.5 ? 0.5 * trait.z * widen + 0.5 : vTile.x, tile.y, uWood.x); vTint = color * (0.8 + 0.4 * seat.w) * (uWood.y > 0.5 ? vec3(0.4, 1.0, 0.8) : vec3(0.8, 1.0, 1.12)); }
        gl_Position = size <= 0.03 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: /* glsl */`
      ${COMMON} ${SHADOW} ${SURFACE} ${SKINNED}
      varying vec3 vAt, vUp, vTint, vTile; varying float vTip, vSide, vWood; // vWood: 1 in the old wood, -1 on the plains
      void main() {
        // The outer blades are shorter, whole up to their tips, or a tuft would be a box.
        vec2 uv = vec2(vTile.x, vTile.y / (1.0 - 0.5 * vSide * vSide));
        if (uv.y > 0.985) discard;
        vec4 paint = skinAt(floor(vTile.z + 0.5), uv);
        float there = cutAt(uv, paint.a);
        if (there < ${soft ? '0.02' : '0.5'}) discard;
        // Dark and cool at the root and far up from it, where no light comes: only the tip, which it shines through, is
        // light, so a meadow has depth between its blades. (By night less so: a meadow then is one dim sheet.)
        float lit = smoothstep(0.05, 1.0, vTip);
        vec3 c = vTint * mix(vec3(dot(paint.rgb, vec3(0.3, 0.6, 0.1))), paint.rgb, 0.75) * mix(mix(vec3(0.2, 0.31, 0.47), vec3(0.42, 0.56, 0.74), uNight), vec3(1.7, 1.24, 1.75), mix(lit * lit, lit, uNight)) * (1.0 - 0.2 * uWet);
        // The wood's plants wear their own colours, darker toward the ground.
        if (vWood > 0.5) c = vTint * paint.rgb * mix(vec3(0.16, 0.23, 0.28), vec3(0.3, 0.4, 0.42), smoothstep(0.0, 1.0, vTip)) * (1.0 - 0.2 * uWet);
        // The plains' grass is its paint's light and dark in the field's own colour: olive at the foot, pale at the tip.
        if (vWood < -0.5) c = vTint * (0.45 + 0.8 * dot(paint.rgb, vec3(0.3, 0.6, 0.1))) * mix(vec3(0.19, 0.21, 0.13), vec3(0.72, 0.74, 0.95), vTip * sqrt(max(vTip, 0.0))) * (1.0 - 0.2 * uWet);
        gl_FragColor = vec4(shadeAll(vAt, normalize(vUp), c, (0.1 + 0.5 * vTip) * (1.0 - 0.9 * max(vWood, 0.0)) + 0.2 * max(-vWood, 0.0), 0.5, ign(gl_FragCoord.xy)), there);
      }`,
  }));
  mesh.frustumCulled = false;
  mesh.renderOrder = 0.25;
  const from = seat.slice(), reach = goes.slice(), seats = g.getAttribute('seat') as THREE.InstancedBufferAttribute, reaches = g.getAttribute('goes') as THREE.InstancedBufferAttribute;
  seats.setUsage(THREE.DynamicDrawUsage); reaches.setUsage(THREE.DynamicDrawUsage);
  const atX = new Float64Array(count), atZ = new Float64Array(count);
  for (let i = 0; i < count; i++) { atX[i] = (from[i * 4]! * 2 + 1) * reach[i]!; atZ[i] = (from[i * 4 + 1]! * 2 + 1) * reach[i]!; }
  const RINGS = 32, picked = new Uint16Array(count), rings = new Uint8Array(count), first = new Uint32Array(RINGS + 2), reaches2 = far * Math.SQRT2;
  // (How far a tuft stands out from its foot at most, in metres, laid over by a gust.)
  const WIDE = 5;
  /** Where the eye was when they were picked, and between which two ways it may look with the same ones; null for any way. */
  let held: { x: number; z: number; ways: readonly [number, number] | null } | null = null;
  /** How far one way is to the left of another: negative to its right. */
  const past = (a: number, b: number) => { const by = a - b; return by - Math.round(by / (Math.PI * 2)) * Math.PI * 2; };
  return Object.assign(mesh, {
    picks(eye: THREE.Camera, slack = 0): void {
      const now = seesBetween(eye), x = eye.position.x, z = eye.position.z;
      if (slack && held && Math.hypot(x - held.x, z - held.z) < slack && (held.ways ? now && past(now[0], held.ways[0]) >= 0 && past(held.ways[1], now[1]) >= 0 : !now)) return;
      // (Two ways half a turn apart or more have no between, as it is told apart here.)
      const turn = slack ? 0.12 : 0, sees = now && now[1] - now[0] + 2 * turn < 3.1 ? [now[0] - turn, now[1] + turn] as const : null;
      held = slack ? { x, z, ways: now && sees } : null;
      const lx = sees ? Math.cos(sees[0]) : 0, lz = sees ? Math.sin(sees[0]) : 0, rx = sees ? Math.cos(sees[1]) : 0, rz = sees ? Math.sin(sees[1]) : 0, room = WIDE + slack;
      const may = (dx: number, dz: number, far: number) => {
        if (lx * dz - lz * dx < -room || dx * rz - dz * rx < -room) return false;
        const xx = dx * dx, zz = dz * dz, ff = (far + slack) * (far + slack);
        return xx * xx + zz * zz <= ff * ff * 1.01;
      };
      let n = 0;
      for (let i = 0; i < count; i++) {
        // Where it stands, as the shader has it.
        const far = reach[i]!, wide = far * 2, a = atX[i]! - x, b = atZ[i]! - z, dx = a - Math.floor(a / wide) * wide - far, dz = b - Math.floor(b / wide) * wide - far;
        // At its square's edge it may change to the other side before they are picked again.
        if (!may(dx, dz, far) && !(slack && ((Math.abs(dx) > far - slack && may(dx - Math.sign(dx) * wide, dz, far)) || (Math.abs(dz) > far - slack && may(dx, dz - Math.sign(dz) * wide, far))))) continue;
        // Near ones first: they hide what is behind them, and the card need not paint that.
        const ring = Math.min(RINGS - 1, Math.floor(Math.sqrt(Math.hypot(dx, dz) / reaches2) * RINGS));
        first[ring + 1]!++; picked[n] = i; rings[n++] = ring;
      }
      for (let r = 1; r <= RINGS; r++) first[r]! += first[r - 1]!;
      for (let p = 0; p < n; p++) {
        const i = picked[p]!, at = first[rings[p]!]!++, k = at * 4, j = i * 4;
        seat[k] = from[j]!; seat[k + 1] = from[j + 1]!; seat[k + 2] = from[j + 2]!; seat[k + 3] = from[j + 3]!;
        goes[at] = reach[i]!;
      }
      first.fill(0);
      g.instanceCount = n;
      for (const all of [seats, reaches]) { all.clearUpdateRanges(); all.addUpdateRange(0, n * all.itemSize); all.needsUpdate = n > 0; }
    },
  });
}

/** Rain: streaks that fall around the eye. */
export function rainMesh(count: number, lit: Lit): THREE.Mesh {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, 0, 1, 0]), 3));
  const seat = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) for (let c = 0; c < 4; c++) seat[i * 4 + c] = hash(i, c, 61);
  g.setAttribute('seat', new THREE.InstancedBufferAttribute(seat, 4));
  g.instanceCount = count;
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms: { ...apart(lit), uRain: { value: 0 } }, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: /* glsl */`
      ${COMMON}
      uniform float uRain; attribute vec4 seat; varying float vA;
      void main() {
        vec3 box = vec3(26.0, 18.0, 26.0);
        vec3 fall = vec3(uWind.x * uWind.z * 5.0, -17.0 - 5.0 * seat.w, uWind.y * uWind.z * 5.0);
        vec3 p = uEye + mod(seat.xyz * box + vec3(uBlown.x * 5.0, -uTime * laps(-fall.y, box.y), uBlown.y * 5.0) - uEye + box * 0.5, box) - box * 0.5;
        vec3 along = normalize(fall), side = normalize(cross(along, p - uEye));
        float far = length(p - uEye);
        vA = step(seat.w, uRain) * smoothstep(0.6, 2.2, far) * smoothstep(13.0, 7.0, far) * step(landAt(p.xz), p.y) * step(housed(p), 0.5) * (1.0 - coldAt(p.y));
        p += side * position.x * 0.007 * (0.6 + far * 0.13) - along * position.y * (0.5 + 0.4 * seat.w);
        gl_Position = vA <= 0.0 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: `${COMMON} varying float vA; void main() { gl_FragColor = vec4(uShade * 1.9 + uRim * 0.55 + uKey * 0.04, 0.46 * vA); }`,
  }));
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;
  return mesh;
}

/** Snow, where it lies: flakes that hang in the world and come down each at its own pace, swaying, and aslant in a wind. In foul weather there are more of them. */
export function snowMesh(count: number, lit: Lit): THREE.Points {
  const g = new THREE.BufferGeometry(), seat = new Float32Array(count * 3), more = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) { for (let c = 0; c < 3; c++) seat[i * 3 + c] = hash(i, c, 64); for (let c = 0; c < 2; c++) more[i * 2 + c] = hash(i, 5 + c, 64); }
  g.setAttribute('position', new THREE.BufferAttribute(seat, 3));
  g.setAttribute('more', new THREE.BufferAttribute(more, 2));
  const points = new THREE.Points(g, new THREE.ShaderMaterial({
    uniforms: { ...apart(lit), uTall: { value: 600 }, uSnow: { value: 0.4 } }, transparent: true, depthWrite: false,
    vertexShader: /* glsl */`
      ${COMMON} ${SHADOW}
      uniform float uTall, uSnow; attribute vec2 more; varying vec4 vC; varying float vSoft;
      void main() {
        vec3 box = vec3(20.0, 11.0, 20.0);
        vec2 sway = 0.3 * vec2(sin(uTime * turns(0.6 + more.y) + more.x * 40.0), cos(uTime * turns(0.5 + 0.9 * more.x) + more.y * 50.0));
        vec3 way = vec3(uBlown.x * 3.4 + sway.x, -uTime * laps(0.8 + 0.7 * more.x, box.y), uBlown.y * 3.4 + sway.y);
        vec3 p = uEye + mod(position * box + way - uEye + box * 0.5, box) - box * 0.5;
        float far = length(p - uEye), lies = p.y - landAt(p.xz);
        float a = coldAt(p.y) * smoothstep(uSnow, uSnow - 0.06, more.y) * smoothstep(0.5, 1.3, far) * smoothstep(10.0, 7.0, far) * smoothstep(0.02, 0.3, lies) * step(housed(p), 0.5);
        // Close before the eye a flake is softer and paler, not a ball.
        vSoft = smoothstep(3.5, 1.0, far);
        float sharp = uTall * (0.03 + 0.034 * more.x * more.x) / max(far, 0.3);
        gl_PointSize = clamp(sharp * (1.0 + 0.4 * vSoft), 2.0, uTall * 0.034);
        // Pale against the sky and against the rock, and gold where a lamp or a fire is near.
        vec3 lights = uShade * 2.6 + uRim * 0.9 + uKey * 0.3 * sunThrough(p);
        for (int i = 0; i < ${FIRES}; i++) { float off = length(uFire[i].xyz - p); if (off < uFire[i].w) lights += uFireCol[i] * 0.3 * (1.0 - off / uFire[i].w) / (0.6 + off * off); }
        vC = vec4(lights, a * mix(0.92, 0.45, vSoft) * clamp(sharp / 2.0, 0.4, 1.0));
        gl_Position = a <= 0.0 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: `precision highp float; varying vec4 vC; varying float vSoft;
      void main() { float r = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(vC.rgb, vC.a * smoothstep(1.0, mix(0.45, 0.0, vSoft), r)); }`,
  }));
  points.frustumCulled = false;
  points.renderOrder = 4;
  return points;
}

/** What drifts in the air: dust and seeds that catch the sun by day, small lights over the grass by night. */
export function moteMesh(count: number, lit: Lit): THREE.Points {
  const g = new THREE.BufferGeometry(), seat = new Float32Array(count * 3), more = new Float32Array(count);
  for (let i = 0; i < count; i++) { for (let c = 0; c < 3; c++) seat[i * 3 + c] = hash(i, c, 62); more[i] = hash(i, 9, 62); }
  g.setAttribute('position', new THREE.BufferAttribute(seat, 3));
  g.setAttribute('more', new THREE.BufferAttribute(more, 1));
  const points = new THREE.Points(g, new THREE.ShaderMaterial({
    uniforms: { ...apart(lit), uTall: { value: 600 }, uRain: { value: 0 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */`
      ${COMMON} ${SHADOW}
      uniform float uTall, uRain; attribute float more; varying vec4 vC; varying float vSoft;
      void main() {
        // Half of them keep close, where the lens makes discs of them.
        vec3 box = more < 0.5 ? vec3(12.0, 5.0, 12.0) : vec3(30.0, 8.0, 30.0), drift = vec3(sin(uTime * 0.31 + more * 40.0), 0.5 * sin(uTime * 0.43 + more * 90.0), cos(uTime * 0.27 + more * 70.0)) * 0.8;
        vec2 xz = uEye.xz + mod(position.xz * box.xz + drift.xz + uBlown.zw * 0.8 - uEye.xz + box.xz * 0.5, box.xz) - box.xz * 0.5;
        // Up on the mountain there are none: there it snows.
        float ground = max(landAt(xz), 0.0), cold = coldAt(ground), fly = step(0.8, more) * uNight * step(cold, 0.01);
        vec3 p = vec3(xz.x, ground + 0.25 + position.y * box.y * mix(1.0, 1.7 / box.y, uNight) + drift.y * 0.4, xz.y);
        float far = length(p - uEye), s = max(dot(normalize(p - uEye), uDir), 0.0);
        float blink = smoothstep(0.1, 0.9, sin(uTime * (0.7 + more) + more * 400.0)), glint = pow(0.5 + 0.5 * sin(uTime * (1.3 + 2.0 * more) + more * 300.0), 6.0);
        vec3 dust = (uKey * (0.07 + 0.5 * pow(s, 9.0)) * (0.5 + 1.6 * glint) * sunThrough(p) + uRim * 0.24 * shelterAt(p).y) * (1.0 - uNight);
        vec3 fire = vec3(1.6, 2.3, 0.55) * 2.6 * blink * fly * step(1.2, ground) * step(housed(p), 0.5);
        dust *= 1.0 - cold;
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        // Close before the eye a speck is a wide pale disc, as in any lens.
        vSoft = smoothstep(6.0, 1.6, far) * (1.0 - fly);
        float sharp = uTall * mix(0.013, 0.05, fly) / far, wide = sharp + uTall * 0.085 * (0.45 + more) * vSoft / max(far, 0.5);
        gl_PointSize = clamp(wide, 1.5, uTall * 0.06);
        vC = vec4((dust + fire) * mix(1.6, 0.36, vSoft), smoothstep(0.35, 0.9, far) * smoothstep(15.0, 9.0, far) * (1.0 - uRain) * (1.0 - smoothstep(0.3, 0.8, uWind.z) * uNight));
      }`,
    fragmentShader: `precision highp float; varying vec4 vC; varying float vSoft;
      void main() { float r = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(vC.rgb * mix(pow(max(1.0 - r, 0.0), 1.6) * 1.8, smoothstep(1.0, 0.55, r) * (0.7 + 0.5 * r * r), vSoft), vC.a); }`,
  }));
  points.frustumCulled = false;
  points.renderOrder = 6;
  return points;
}

/** The wind to be seen: now and then a pale line runs through the air, bends, and is gone. */
export function streakMesh(count: number, lit: Lit): THREE.Mesh {
  const parts = 26, g = new THREE.InstancedBufferGeometry(), place = new Float32Array((parts + 1) * 6), index: number[] = [];
  for (let i = 0; i <= parts; i++) { place.set([i / parts, -1, 0, i / parts, 1, 0], i * 6); if (i < parts) { const o = i * 2; index.push(o, o + 1, o + 2, o + 2, o + 1, o + 3); } }
  g.setAttribute('position', new THREE.BufferAttribute(place, 3));
  g.setIndex(index);
  g.setAttribute('seat', new THREE.InstancedBufferAttribute(Float32Array.from({ length: count }, (_, i) => i), 1));
  g.instanceCount = count;
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms: apart(lit), transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: /* glsl */`
      ${COMMON}
      attribute float seat; varying float vA;
      float dice(float n) { return fract(sin(n * 12.9898 + seat * 78.233) * 43758.5453); }
      void main() {
        float every = 7.0 + 5.0 * dice(1.0), turn = uTime / every + dice(2.0) * 9.0, lap = floor(turn), t = fract(turn);
        vec2 from = floor(uEye.xz / 24.0 + 0.5) * 24.0 + (vec2(dice(lap + 3.0), dice(lap + 5.0)) - 0.5) * 60.0, side = vec2(-uWind.y, uWind.x);
        float at2 = t * 46.0 - 23.0 + position.x * 9.0, wave = lap * 3.0 + dice(7.0) * 6.0;
        vec2 xz = from + uWind.xy * at2 + side * (sin(at2 * 0.17 + wave) * 2.4 + sin(at2 * 0.43 + wave) * 0.5);
        vec3 p = vec3(xz.x, 0.0, xz.y);
        p.y = max(landAt(xz), 0.0) + 1.4 + 6.0 * dice(lap + 9.0) + sin(at2 * 0.23 + wave * 1.7) * 0.9;
        float far = length(p - uEye);
        vec3 along = normalize(vec3(uWind.x, 0.12 * cos(at2 * 0.23), uWind.y)), wide = normalize(cross(along, p - uEye));
        p += wide * position.y * (0.004 + far * 0.0007);
        vA = sin(position.x * 3.1416) * smoothstep(0.0, 0.2, t) * smoothstep(1.0, 0.8, t) * smoothstep(3.0, 7.0, far) * smoothstep(60.0, 30.0, far) * smoothstep(0.1, 0.5, uWind.z) * step(housed(p), 0.5);
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: `${COMMON} varying float vA; void main() { gl_FragColor = vec4(uRim * 1.1 + uKey * 0.12 + uShade * 0.4, 0.42 * vA); }`,
  }));
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;
  return mesh;
}

/** Leaves that come down where crowns stand overhead, and are blown along in the open when the wind is up. */
export function fallMesh(count: number, lit: Lit): THREE.Mesh {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, 0, 0, 0, 0.55, 0, 1, 0, 0, 0, -0.55, 0]), 3));
  g.setIndex([0, 2, 1, 0, 3, 2]);
  const seat = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) for (let c = 0; c < 4; c++) seat[i * 4 + c] = hash(i, c, 64);
  g.setAttribute('seat', new THREE.InstancedBufferAttribute(seat, 4));
  g.instanceCount = count;
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms: apart(lit), side: THREE.DoubleSide,
    vertexShader: /* glsl */`
      ${COMMON}
      attribute vec4 seat; varying vec3 vAt, vN, vC;
      void main() {
        vec3 box = vec3(34.0, 9.0, 34.0);
        float own = seat.w * 40.0;
        vec2 blow = uBlown.xy * 1.6 + vec2(sin(uTime * turns(0.9) + own), cos(uTime * turns(0.7) + own * 1.3)) * 0.7;
        vec2 xz = uEye.xz + mod(seat.xz * box.xz + blow - uEye.xz + box.xz * 0.5, box.xz) - box.xz * 0.5;
        float ground = landAt(xz), high = mod(seat.y * box.y - uTime * laps(0.45 + 0.3 * seat.w, box.y), box.y);
        vec3 at = vec3(xz.x, ground + high, xz.y);
        float over = texture2D(uShelter, xz / ${LAND.toFixed(1)} + 0.5).r;
        float size = (0.035 + 0.03 * seat.w) * step(seat.w * 0.8, over * 1.4 + 0.5 * smoothstep(0.4, 0.9, uWind.z)) * smoothstep(0.0, 0.3, high) * step(1.0, ground) * smoothstep(1.0, 2.0, length(at - uEye)) * step(housed(at), 0.5);
        float a = uTime * (1.3 + seat.w) + own, b = uTime * 1.7 + own * 2.0;
        vec3 u = vec3(cos(a), sin(b) * 0.6, sin(a)), v = normalize(cross(u, vec3(sin(b), 0.7, cos(b))));
        vec3 p = at + (u * position.x + v * position.y) * size;
        vAt = p; vN = normalize(cross(u, v)); vN *= sign(vN.y);
        vC = mix(vec3(0.32, 0.36, 0.06), vec3(0.62, 0.24, 0.05), step(0.55, fract(seat.w * 17.0)));
        gl_Position = size <= 0.0 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: `${COMMON} ${SHADOW} ${SURFACE} varying vec3 vAt, vN, vC; void main() { gl_FragColor = vec4(shadeAll(vAt, normalize(vN), vC, 0.7, 0.2, ign(gl_FragCoord.xy)), 1.0); }`,
  }));
  mesh.frustumCulled = false;
  return mesh;
}

/** The light of a fire that is seen from far off, by night most of all: a glow around it, the size of a thumb from anywhere. */
export function haloMesh(lit: Lit, at: THREE.Vector3): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms: { ...apart(lit), uSpot: { value: at } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */`
      ${COMMON}
      uniform vec3 uSpot; varying vec2 vUv2; varying float vMuch;
      void main() {
        vec3 to = uEye - uSpot; float far = length(to); to /= far;
        vec3 side = normalize(vec3(to.z, 0.0, -to.x)), top = cross(to, side);
        vUv2 = position.xy;
        vMuch = smoothstep(14.0, 60.0, far) * (0.12 + 0.88 * uNight) * exp(-far * (uHaze.x + 0.4 * uHaze.y));
        gl_Position = projectionMatrix * viewMatrix * vec4(uSpot + to * 1.6 + (side * position.x + top * position.y) * (0.9 + 0.045 * far), 1.0);
      }`,
    fragmentShader: /* glsl */`
      ${COMMON}
      varying vec2 vUv2; varying float vMuch;
      void main() {
        float r = length(vUv2), flick = 0.86 + 0.14 * texture2D(uNoise, vec2(uTime * 0.21, 0.7)).b * 1.6;
        gl_FragColor = vec4(vec3(3.2, 1.35, 0.42) * vMuch * flick * (exp(-r * r * 60.0) * 2.4 + 0.22 * sq(max(1.0 - r, 0.0))), 1.0);
      }`,
  }));
  mesh.geometry.boundingSphere = new THREE.Sphere(at, 26);
  mesh.renderOrder = 6;
  return mesh;
}

/** Smoke over a fire: puffs that swell as they rise, bend with the wind, and glow from below. `foot` is where it burns. */
export function smokeMesh(count: number, foot: THREE.Vector3, high: number, lit: Lit, /** How thick it is, 0 to 1. */ much = { value: 1 }): THREE.Mesh {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0]), 3));
  g.setIndex([0, 1, 2, 2, 1, 3]);
  const seat = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) { seat[i * 2] = i / count; seat[i * 2 + 1] = hash(i, 1, 65); }
  g.setAttribute('seat', new THREE.InstancedBufferAttribute(seat, 2));
  g.instanceCount = count;
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms: { ...apart(lit), uFoot: { value: foot }, uHigh: { value: high }, uMuch: much }, transparent: true, depthWrite: false,
    vertexShader: /* glsl */`
      ${COMMON} ${SHADOW}
      uniform vec3 uFoot; uniform float uHigh, uMuch; attribute vec2 seat; varying vec2 vUv2, vOwn; varying vec4 vC;
      void main() {
        float t = fract(uTime * 0.085 + seat.x), own = seat.y * 6.2832 + floor(uTime * 0.085 + seat.x) * 2.4;
        vec3 p = uFoot + vec3(cos(own) * 0.15, 0.55 + uHigh * pow(t, 0.8), sin(own) * 0.15);
        p.xz += uWind.xy * (0.25 + uWind.z) * t * t * uHigh * 0.9 + vec2(sin(own + t * 5.0), cos(own * 1.7 + t * 4.0)) * 0.55 * t;
        vec3 to = normalize(uEye - p), side = normalize(cross(vec3(0.0, 1.0, 0.0), to)), top = cross(to, side);
        float size = 0.28 + 1.75 * t, a = own + t * (seat.y > 0.5 ? 1.2 : -1.2);
        vec2 q = vec2(position.x * cos(a) - position.y * sin(a), position.x * sin(a) + position.y * cos(a)) * size;
        vUv2 = position.xy; vOwn = vec2(own, t);
        vec3 warm = vec3(0.0);
        for (int i = 0; i < ${FIRES}; i++) warm += uFireCol[i] * step(length(uFire[i].xyz - uFoot), 3.0);
        vec3 light = uShade * mix(1.25, 0.5, uNight) + uUp * 0.2 + uKey * (0.07 + 0.55 * pow(max(dot(-to, uDir), 0.0), 4.0)) * sunThrough(p) + warm * 0.02 * exp(-t * 6.0);
        vC = vec4(light, uMuch * 0.6 * smoothstep(0.0, 0.07, t) * pow(1.0 - t, 1.1) * smoothstep(0.8, 2.5, length(uEye - p)));
        gl_Position = projectionMatrix * viewMatrix * vec4(p + side * q.x + top * q.y, 1.0);
      }`,
    fragmentShader: /* glsl */`
      ${COMMON}
      varying vec2 vUv2, vOwn; varying vec4 vC;
      void main() {
        float n = texture2D(uNoise, vUv2 * 0.11 + vOwn.x * 0.37 + vOwn.y * 0.05).g * 0.6 + texture2D(uNoise, vUv2 * 0.21 + vOwn.x).b * 0.4;
        float body = 1.0 - smoothstep(0.25, 0.95, length(vUv2) + (n - 0.5) * 1.2);
        gl_FragColor = vec4(vC.rgb * (0.75 + 0.5 * n), vC.a * body);
      }`,
  }));
  g.boundingSphere = new THREE.Sphere(foot, 1.6 * high + 3);
  mesh.renderOrder = 5;
  return mesh;
}

/** The sky, behind everything. */
export function skyMesh(lit: Lit): THREE.Mesh {
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms: apart(lit), depthWrite: false, depthFunc: THREE.LessEqualDepth,
    vertexShader: /* glsl */`
      varying vec3 vTo;
      void main() {
        vec4 v = inverse(projectionMatrix) * vec4(position.xy, 1.0, 1.0);
        vTo = inverse(mat3(viewMatrix)) * (v.xyz / v.w);
        gl_Position = vec4(position.xy, 1.0, 1.0);
      }`,
    fragmentShader: `${COMMON} ${SKY} varying vec3 vTo; void main() { gl_FragColor = vec4(skyIn(normalize(vTo), 1.0), 1.0); }`,
  }));
  mesh.frustumCulled = false;
  mesh.renderOrder = 1;
  return mesh;
}

/** A fire's flames: a few crossed sheets that always face the eye, and the sparks that rise from it. */
/** `still`: how much of the wind gets to it. */
export function flameMesh(lit: Lit, still = 1): { mesh: THREE.Group; burn: { value: number } } {
  const burn = { value: 1 }, group = new THREE.Group(), own = { ...apart(lit), uBurn: burn, uStill: { value: still } };
  // The heart of it, low over the logs; and tongues that lick up out of that, draw together, tear off and are gone.
  const quad = new Float32Array([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0]), tongues = 20, licks = new THREE.InstancedBufferGeometry(), lick = new Float32Array(tongues * 2);
  for (let i = 0; i < tongues; i++) { lick[i * 2] = i ? hash(i, 1, 67) : -1; lick[i * 2 + 1] = hash(i, 2, 67); }
  licks.setAttribute('position', new THREE.BufferAttribute(quad, 3));
  licks.setAttribute('lick', new THREE.InstancedBufferAttribute(lick, 2));
  licks.setIndex([0, 1, 2, 2, 1, 3]);
  licks.instanceCount = tongues;
  const sheet = new THREE.Mesh(licks, new THREE.ShaderMaterial({
    uniforms: own, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: /* glsl */`
      ${COMMON}
      uniform float uStill; attribute vec2 lick; varying vec2 vQ; varying vec4 vLick;
      void main() {
        bool heart = lick.x < 0.0;
        float life = 0.5 + 0.45 * lick.y, k = uTime / life + lick.x * 31.0, t = heart ? 0.3 : fract(k), nth = heart ? 0.0 : floor(k), scale = length(modelMatrix[0].xyz);
        vec3 r = fract(sin(vec3(nth * 1.13 + lick.x * 78.2, nth * 2.71 + lick.y * 37.7, nth * 3.37 + lick.x * 11.9)) * 4375.85);
        // From all over the logs; the ones in the middle go highest.
        float a = r.x * 6.2832, from = 0.3 * sqrt(r.y), high = (1.35 - 2.5 * from) * (0.55 + 0.75 * r.z);
        vec3 at2 = vec3(cos(a) * from, 0.0, sin(a) * from) * (1.0 - 0.8 * t) + vec3(0.0, 0.1 + 0.62 * high * t, 0.0);
        if (heart) at2 = vec3(0.0, 0.08, 0.0);
        at2.xz += uWind.xy * uWind.z * uStill * 0.55 * t * t + 0.05 * t * vec2(sin(uTime * 7.0 + lick.x * 40.0), cos(uTime * 6.1 + lick.y * 50.0));
        vec2 size = heart ? vec2(0.5, 0.95) : vec2(0.2 * (0.7 + 0.6 * r.y), (0.34 + 0.5 * high) * (0.8 + 0.4 * r.x)) * smoothstep(-0.25, 0.3, t) * (1.0 - 0.45 * t * t);
        vec3 foot = modelMatrix[3].xyz, to = uEye - foot, side = normalize(vec3(to.z, 0.0, -to.x));
        vec3 p = foot + (at2 + side * position.x * size.x + vec3(uWind.x, 0.0, uWind.y) * uWind.z * uStill * 0.25 * position.y * position.y + vec3(0.0, position.y * size.y, 0.0)) * scale + normalize(vec3(to.x, 0.0, to.z)) * 0.12 * scale;
        vQ = position.xy; vLick = vec4(heart ? 0.0 : t, r.z + lick.x, size.x, heart ? 1.0 : 0.0);
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: /* glsl */`
      ${COMMON}
      uniform float uBurn; varying vec2 vQ; varying vec4 vLick;
      void main() {
        float t = vLick.x, y = vQ.y;
        float n = texture2D(uNoise, vec2(vQ.x * vLick.z * 0.42 + vLick.y * 3.1, y * 0.13 + vLick.y * 1.7 - uTime * 0.34)).b * 0.55 + texture2D(uNoise, vec2(vQ.x * vLick.z * 0.9 + vLick.y * 5.3, y * 0.27 - uTime * 0.55)).a * 0.45;
        // Round below, a point above, bent this way and that.
        float bend = (n - 0.5) * 1.5 * y + 0.35 * y * y * sin(uTime * 5.0 + vLick.y * 20.0), wide = mix(0.8 * sqrt(clamp(y * 5.0, 0.0, 1.0)) * pow(1.0 - y, 0.75), 0.95 * (1.0 - y * y), vLick.w);
        float body = 1.0 - abs(vQ.x + bend) / max(wide, 0.02), torn = body + (n - 0.5) * (1.3 + 1.8 * y) - 1.15 * t * t - 0.55 * vLick.w * y;
        float f = smoothstep(0.0, 0.3, torn) * smoothstep(0.0, 0.08, y) * smoothstep(1.0, 0.85, y), hot = smoothstep(0.25, 1.05, torn) * (1.0 - 0.55 * t);
        vec3 c = mix(vec3(2.0, 0.24, 0.02), vec3(3.5, 1.45, 0.26), hot);
        gl_FragColor = vec4(c * f * uBurn * mix(0.66, 0.5, vLick.w) * (1.0 - 0.5 * t), 1.0);
      }`,
  }));
  sheet.renderOrder = 5;
  // (Where its shader takes it, with room for a storm: what is out of sight is not drawn.)
  licks.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.2, 0), 2.6);
  const n = 46, g = new THREE.BufferGeometry(), seat = new Float32Array(n * 3);
  for (let i = 0; i < n * 3; i++) seat[i] = hash(i, 5, 63);
  g.setAttribute('position', new THREE.BufferAttribute(seat, 3));
  const sparks = new THREE.Points(g, new THREE.ShaderMaterial({
    uniforms: { ...apart(lit), uBurn: burn, uStill: { value: still } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */`
      ${COMMON}
      uniform float uBurn, uStill; varying float vA;
      void main() {
        float t = fract(uTime * (0.16 + 0.2 * position.y) + position.x * 7.0), a = position.z * 6.28 + uTime * 0.6;
        vec3 p = modelMatrix[3].xyz + vec3(cos(a) * (0.16 + 0.5 * t), 0.35 + t * (2.2 + 3.2 * position.y), sin(a) * (0.16 + 0.5 * t));
        p.xz += uWind.xy * uWind.z * t * t * 2.6 * uStill + vec2(sin(t * 9.0 + position.x * 60.0), cos(t * 8.0 + position.y * 50.0)) * 0.13 * t;
        vA = (1.0 - t) * smoothstep(0.0, 0.08, t) * uBurn;
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        gl_PointSize = clamp(26.0 / gl_Position.w, 1.0, 5.0);
      }`,
    fragmentShader: 'precision highp float; varying float vA; void main() { gl_FragColor = vec4(vec3(7.0, 2.3, 0.45) * vA * smoothstep(0.5, 0.1, length(gl_PointCoord - 0.5)), 1.0); }',
  }));
  sparks.renderOrder = 5;
  // (Sparks rise as high from a small fire as from a large one.)
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 3, 0), 11);
  group.add(sheet, sparks);
  return { mesh: group, burn };
}

/**
 * What a foot throws up as it comes down: dust on a path, sand, bits of grass, drops of water. What a body does that falls
 * into the sea: a crown of white water, then a jet where the sea closes over it. And what an axe sends about: chips from
 * the cut, and out of the crown needles, leaves, or the copper ones.
 */
export type Puff = 'dust' | 'sand' | 'grass' | 'water' | 'snow' | 'splash' | 'jet' | 'chip' | 'needle' | 'leaf' | 'copper';
const PUFFS: Record<Puff, number> = { dust: 0, sand: 1, grass: 2, water: 3, snow: 4, splash: 5, jet: 5.5, chip: 6, needle: 7, leaf: 8, copper: 9 };
export function puffMesh(lit: Lit): { mesh: THREE.Mesh; /** Whether anything of it is in the air still. */ flies(time: number): boolean; puff(kind: Puff, x: number, y: number, z: number, hard: number, time: number, many?: number): void } {
  const each = 8, most = 90 * each, g = new THREE.InstancedBufferGeometry(), born = new Float32Array(most * 4).fill(-99), kind = new Float32Array(most * 2), seat = new Float32Array(most * 3);
  for (let i = 0; i < most * 3; i++) seat[i] = hash(i, 3, 66);
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0]), 3));
  g.setIndex([0, 1, 2, 2, 1, 3]);
  const borns = new THREE.InstancedBufferAttribute(born, 4), kinds = new THREE.InstancedBufferAttribute(kind, 2);
  borns.setUsage(THREE.DynamicDrawUsage); kinds.setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('born', borns); g.setAttribute('kind', kinds);
  g.setAttribute('seat', new THREE.InstancedBufferAttribute(seat, 3));
  g.instanceCount = most;
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms: apart(lit), transparent: true, depthWrite: false,
    vertexShader: /* glsl */`
      ${COMMON} ${SHADOW}
      attribute vec4 born; attribute vec2 kind; attribute vec3 seat; varying vec2 vUv2; varying vec4 vC; varying float vTorn;
      void main() {
        bool chip = kind.x > 5.8 && kind.x < 6.5, leaf = kind.x > 6.5, burst = kind.x > 4.5 && kind.x < 5.8, sheet = burst && fract(seat.x * 17.0) < 0.4, snow = kind.x > 3.5 && kind.x < 4.5, wet = burst || (kind.x > 2.5 && kind.x < 3.5), bits = kind.x > 1.5 && kind.x < 2.5;
        // Of what flies from a cut some is fine dust that is gone at once, and a few are long splinters.
        bool flour = chip && fract(seat.x * 17.0) < 0.3, splint = chip && !flour && fract(seat.x * 29.0) < 0.22;
        float jet = step(5.25, kind.x), rises = (1.3 + 2.1 * seat.y) * (0.3 + kind.y) * (1.0 + 0.35 * jet) * (sheet ? 0.6 : 1.0);
        // What goes up comes down: it lasts until it is back in the sea.
        float life = flour ? 0.25 + 0.25 * seat.y : chip ? 0.9 + 0.5 * seat.y : leaf ? 2.2 + 2.2 * seat.y : burst ? 0.06 + rises / 4.9 : (wet ? 0.55 : bits ? 0.7 : 1.1) * (0.7 + 0.6 * seat.y), t = (uTime - born.w) / life, s = t * life, a = seat.x * 6.2832;
        vec3 out2 = vec3(cos(a), 0.0, sin(a)) * (0.35 + 0.9 * seat.z) * (0.5 + kind.y), p = born.xyz;
        vec3 goes = vec3(out2.x, 0.0, out2.z) * mix(0.8, 0.18, jet) + vec3(0.0, rises, 0.0);
        if (burst) { p += out2 * mix(0.14, 0.05, jet) + goes * s; p.y -= 4.9 * s * s; goes.y -= 9.8 * s; }
        // Chips fly off and fall; leaves come down slowly, this way and that.
        else if (flour) p += out2 * 0.4 * (1.0 - exp(-10.0 * s)) + vec3(0.0, 0.25 * s, 0.0);
        else if (chip) { p += out2 * 0.95 * (1.0 - exp(-3.6 * s)) * (0.6 + seat.y) + vec3(0.0, (0.6 + 3.4 * seat.y) * s - 4.9 * s * s, 0.0); p.y = max(p.y, landAt(p.xz) + 0.03); }
        else if (leaf) p += out2 * (0.5 + 1.1 * kind.y * (1.0 - exp(-2.2 * s))) + vec3(0.22 * sin(s * 3.1 + seat.x * 40.0), 1.5 * kind.y * seat.y * (1.0 - exp(-3.0 * s)) - (0.75 + 0.5 * seat.z) * s, 0.22 * cos(s * 2.7 + seat.y * 40.0)) + vec3(uWind.x, 0.0, uWind.y) * uWind.z * s * 1.2;
        else if (wet) p += out2 * s * 1.3 + vec3(0.0, (1.7 + 1.6 * seat.y) * (0.4 + kind.y) * s - 4.9 * s * s, 0.0);
        else if (bits) p += out2 * s + vec3(0.0, (1.3 + seat.y) * (0.4 + kind.y) * s - 3.4 * s * s, 0.0);
        else p += out2 * 0.55 * (1.0 - exp(-3.0 * s)) + vec3(0.0, 0.05 + 0.3 * seat.y * s, 0.0) + vec3(uWind.x, 0.0, uWind.y) * uWind.z * s * 0.8;
        float size = flour ? 0.05 + 0.2 * sqrt(max(t, 0.0)) : chip ? 0.018 + 0.042 * seat.z * seat.z : leaf ? 0.03 + 0.03 * seat.z : sheet ? (0.07 + 0.1 * seat.z) * (0.7 + 0.9 * t) : burst ? 0.014 + 0.03 * seat.z * seat.z : wet ? 0.016 + 0.02 * seat.z : bits ? 0.014 + 0.012 * seat.z : (0.07 + 0.22 * sqrt(max(t, 0.0))) * (0.6 + 0.6 * kind.y);
        vec3 to = normalize(uEye - p), side = normalize(cross(vec3(0.0, 1.0, 0.0), to)), up = cross(to, side);
        // Thrown water is drawn out along its way.
        if (burst) { vec3 way = goes - to * dot(goes, to); float v = length(way); if (v > 0.2) { up = way / v; side = cross(up, to); } up *= 1.0 + v * (sheet ? 0.16 : 0.018 / size); }
        // They tumble: round and round, and now seen flat, now from the edge.
        if ((chip && !flour) || leaf) { float r = seat.x * 50.0 + s * (chip ? 9.0 : 2.3) * (seat.y > 0.5 ? 1.0 : -1.0), f = 0.25 + 0.75 * abs(cos(s * (chip ? 11.0 : 3.4) + seat.z * 20.0)); vec3 o = side; side = side * cos(r) + up * sin(r); up = (up * cos(r) - o * sin(r)) * f * (leaf ? 0.6 : 0.7); }
        if (splint) { side *= 0.45; up *= 3.2; }
        vTorn = sheet ? seat.x * 7.0 : (chip && !flour) || leaf ? -2.0 : -1.0;
        vec3 paint = snow ? vec3(0.86, 0.93, 1.0) : wet ? vec3(0.75, 0.85, 0.88) : bits ? vec3(0.2, 0.3, 0.07) : kind.x > 0.5 ? vec3(0.62, 0.52, 0.36) : vec3(0.36, 0.26, 0.17);
        if (burst) paint = vec3(0.86, 0.94, 0.95);
        if (chip) paint = mix(vec3(0.58, 0.38, 0.18), vec3(0.84, 0.62, 0.34), seat.z);
        // On the plains the grass and the leaves have turned.
        float gold = bits || leaf ? plainAt(born.xz).x : 0.0;
        if (bits) paint = mix(paint, vec3(0.5, 0.34, 0.1), gold);
        if (leaf) paint = (kind.x < 7.5 ? vec3(0.05, 0.13, 0.05) : kind.x < 8.5 ? mix(vec3(0.14, 0.27, 0.05), vec3(0.42, 0.28, 0.06), gold) : vec3(0.42, 0.17, 0.05)) * (0.7 + 0.8 * seat.z);
        vC = vec4(paint * (uShade * 1.2 + uUp * (chip ? 0.36 : 0.2) + uKey * 0.28 * sunThrough(p)), flour ? 0.45 * (1.0 - t) : chip || leaf ? smoothstep(1.0, 0.85, t) : burst ? (sheet ? 0.85 * (1.0 - t * t) : 0.9 * smoothstep(1.0, 0.8, t)) : (wet ? 0.75 : bits ? 1.0 : snow ? 0.5 : 0.3 * (1.0 - uWet)) * (1.0 - t) * smoothstep(0.0, 0.06, t));
        vUv2 = position.xy;
        gl_Position = t < 0.0 || t > 1.0 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(p + (side * position.x + up * position.y) * size, 1.0);
      }`,
    fragmentShader: /* glsl */`
      precision highp float; uniform sampler2D uNoise; varying vec2 vUv2; varying vec4 vC; varying float vTorn;
      void main() {
        float l = length(vUv2), torn = texture2D(uNoise, vUv2 * 0.05 + vTorn).a;
        gl_FragColor = vec4(vC.rgb, vC.a * (vTorn < -1.5 ? 1.0 : vTorn < 0.0 ? smoothstep(1.0, 0.35, l) : smoothstep(0.1, 0.3, torn - 0.2 - 0.45 * l * l)));
      }`,
  }));
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;
  let next = 0, last = -99;
  return {
    mesh, flies: (time) => time >= last && time - last < 5,
    puff(what, x, y, z, hard, time, many = each) {
      last = time;
      for (let i = 0; i < many; i++, next = (next + 1) % most) { born.set([x, y, z, time % 3600], next * 4); kind.set([PUFFS[what], hard], next * 2); }
      borns.needsUpdate = true; kinds.needsUpdate = true;
    },
  };
}

/** What feet leave behind in snow and sand, for a while. */
export function printMesh(lit: Lit): { mesh: THREE.Mesh; /** Whether any is left. */ lasts(time: number): boolean; print(x: number, z: number, yaw: number, left: boolean, snow: boolean, time: number): void } {
  const most = 320, g = new THREE.InstancedBufferGeometry(), born = new Float32Array(most * 4).fill(-9999), way = new Float32Array(most * 2);
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, 0, -1, 1, 0, -1, -1, 0, 1, 1, 0, 1]), 3));
  g.setIndex([0, 2, 1, 1, 2, 3]);
  const borns = new THREE.InstancedBufferAttribute(born, 4), ways = new THREE.InstancedBufferAttribute(way, 2);
  borns.setUsage(THREE.DynamicDrawUsage); ways.setUsage(THREE.DynamicDrawUsage);
  // x, z, which way, when; then which foot and in what.
  g.setAttribute('born', borns); g.setAttribute('kind', ways);
  g.instanceCount = most;
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms: apart(lit), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    // It darkens what is there: the light on it is already right.
    blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    vertexShader: /* glsl */`
      ${COMMON}
      attribute vec4 born; attribute vec2 kind; varying vec2 vOn; varying float vLeft, vSnow;
      void main() {
        float age = uTime - born.w, last = kind.y > 0.5 ? 150.0 : 60.0;
        vec2 on = position.xz * vec2(0.155, 0.24), xz = born.xy + vec2(on.x * cos(born.z) + on.y * sin(born.z), on.y * cos(born.z) - on.x * sin(born.z));
        vOn = vec2(position.x * kind.x, position.z); vSnow = kind.y; vLeft = smoothstep(last, last * 0.5, age);
        gl_Position = age < 0.0 || age > last || distance(born.xy, uEye.xz) > 45.0 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(xz.x, landAt(xz) + 0.012, xz.y, 1.0);
      }`,
    fragmentShader: /* glsl */`
      precision highp float; varying vec2 vOn; varying float vLeft, vSnow;
      float sole(vec2 p) { return min(length((p - vec2(-0.08, -0.36)) * vec2(1.7, 1.75)), length((p - vec2(0.0, 0.52)) * vec2(2.1, 2.5))); }
      void main() {
        // In the same texels as the ground here, 32 to a metre.
        vec2 p = (floor(vOn * vec2(5.0, 8.0)) + 0.5) / vec2(5.0, 8.0);
        float in2 = step(sole(p), 1.0), rim = step(sole(p + vec2(0.0, 0.2)), 1.0) * (1.0 - in2);
        vec3 dark = mix(vec3(0.66, 0.62, 0.58), vec3(0.42, 0.56, 0.78), vSnow);
        gl_FragColor = vec4(mix(vec3(1.0), in2 > 0.5 ? dark : vec3(1.0 + 0.14 * rim), vLeft), 1.0);
      }`,
  }));
  mesh.frustumCulled = false;
  mesh.renderOrder = 1.5;
  let next = 0, last = -999;
  return {
    mesh, lasts: (time) => time >= last && time - last < 150,
    print(x, z, yaw, left, snow, time) {
      last = time;
      born.set([x, z, yaw, time % 3600], next * 4); way.set([left ? -1 : 1, snow ? 1 : 0], next * 2);
      next = (next + 1) % most; borns.needsUpdate = true; ways.needsUpdate = true;
    },
  };
}
