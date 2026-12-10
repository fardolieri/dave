// How Puff Puff Pow looks (client/brawl.ts, core/brawl.ts): every fighter, foe, boss, weapon, shot and stage drawn in
// a 2D canvas, cartoon style: thick outlines, googly eyes, little arms and legs. All drawn from code, nothing to load.
// Each draws at the origin, the feet of who it is, facing right; the caller places, flips and orders them.
import type { Act, FighterId, FoeAct, FoeKind, ItemKind, ShotKind } from '../core/brawl';

type G = CanvasRenderingContext2D;
const INK = '#23161c';

/** How a body stands: its act and how long it has been at it (s), a hurt flash, and the clock for idle wobbles. */
export type Pose = { act: Act | FoeAct; t: number; clock: number; flash: boolean };

function shape(g: G, fill: string, draw: () => void, line = 3): void {
  g.beginPath();
  draw();
  g.fillStyle = fill;
  g.fill();
  g.lineWidth = line;
  g.strokeStyle = INK;
  g.stroke();
}
const rr = (g: G, x: number, y: number, w: number, h: number, r: number) => g.roundRect(x, y, w, h, r);
function line(g: G, x1: number, y1: number, x2: number, y2: number, w: number, colour = INK): void {
  g.beginPath();
  g.moveTo(x1, y1);
  g.lineTo(x2, y2);
  g.lineCap = 'round';
  g.lineWidth = w;
  g.strokeStyle = colour;
  g.stroke();
}
function circle(g: G, x: number, y: number, r: number, fill: string, lw = 3): void { shape(g, fill, () => g.arc(x, y, r, 0, Math.PI * 2), lw); }

/** Two googly eyes, looking ahead; crossed out when knocked out, squeezed when hurt, half shut when laid back. */
export function eyes(g: G, x: number, y: number, gap: number, mood: 'look' | 'hurt' | 'ko' | 'angry' | 'chill' | 'happy', r = 6.5): void {
  for (const ex of [x - gap / 2, x + gap / 2]) {
    if (mood === 'ko') {
      line(g, ex - 4, y - 4, ex + 4, y + 4, 2.5);
      line(g, ex - 4, y + 4, ex + 4, y - 4, 2.5);
      continue;
    }
    if (mood === 'hurt') { line(g, ex - 5, y - 3, ex + 4, y, 2.5); line(g, ex - 5, y + 3, ex + 4, y, 2.5); continue; }
    if (mood === 'happy') { g.beginPath(); g.arc(ex, y + 2, 4.5, Math.PI * 1.1, Math.PI * 1.9); g.lineWidth = 2.5; g.strokeStyle = INK; g.stroke(); continue; }
    circle(g, ex, y, r, '#fff', 2);
    g.beginPath();
    g.arc(ex + r * 0.35, y + (mood === 'chill' ? 1.5 : 0), r * 0.45, 0, Math.PI * 2);
    g.fillStyle = INK;
    g.fill();
    if (mood === 'chill') { shape(g, '#d9c27a', () => { g.moveTo(ex - r, y); g.arc(ex, y, r, Math.PI, 0); g.closePath(); }, 2); }
    if (mood === 'angry') line(g, ex - r, y - r - 3 + (ex < x ? -1 : 3), ex + r, y - r - 3 + (ex < x ? 3 : -1), 3);
  }
}

function mouth(g: G, x: number, y: number, w: number, kind: 'grin' | 'o' | 'flat' | 'teeth' | 'frown'): void {
  if (kind === 'o') { circle(g, x, y, w / 4, '#7a1f2b', 2); return; }
  if (kind === 'flat') { line(g, x - w / 2, y, x + w / 2, y, 2.5); return; }
  if (kind === 'frown') { g.beginPath(); g.arc(x, y + w / 2, w / 2, Math.PI * 1.2, Math.PI * 1.8); g.lineWidth = 2.5; g.strokeStyle = INK; g.stroke(); return; }
  shape(g, kind === 'teeth' ? '#fff' : '#7a1f2b', () => { g.moveTo(x - w / 2, y); g.quadraticCurveTo(x, y + w * 0.7, x + w / 2, y); g.closePath(); }, 2);
  if (kind === 'teeth') for (let i = 1; i < 4; i++) line(g, x - w / 2 + (i * w) / 4, y, x - w / 2 + (i * w) / 4, y + w * 0.25, 1.5);
}

/** Arms and legs: where they swing, by the pose. Front hand position comes back, to hold a weapon in. */
type Limbs = { shoulder: number; hip: number; skin: string; shoe: string; reach?: number };
function legs(g: G, p: Pose, l: Limbs): void {
  const walk = p.act === 'walk' ? Math.sin(p.clock * 13) * 10 : 0;
  const air = p.act === 'air' || p.act === 'kick';
  const kick = p.act === 'kick' && p.t > 0.04 && p.t < 0.3;
  const back = { x: -7 - walk, y: air ? -10 : 0 };
  const front = kick ? { x: 34, y: -l.hip + 6 } : { x: 7 + walk, y: air ? -14 : 0 };
  for (const [i, foot] of [back, front].entries()) {
    line(g, i ? 5 : -5, -l.hip, foot.x, foot.y - 4, 6.5);
    line(g, i ? 5 : -5, -l.hip, foot.x, foot.y - 4, 3.2, l.skin);
    shape(g, l.shoe, () => g.ellipse(foot.x + 4, foot.y - 4, 8.5, 5, 0, 0, Math.PI * 2), 2.5);
  }
}
function arm(g: G, p: Pose, l: Limbs, front: boolean): { x: number; y: number } {
  const sx = front ? 10 : -8, sy = -l.shoulder;
  let hx = front ? 20 : -16, hy = sy + 22;
  const bob = Math.sin(p.clock * 4 + (front ? 0 : 2)) * 2;
  if (p.act === 'walk') { const s = Math.sin(p.clock * 13) * (front ? 9 : -9); hx += s; }
  if (p.act === 'punch' && front) { const k = p.t < 0.1 ? p.t / 0.1 : Math.max(0, 1 - (p.t - 0.1) / 0.2); hx = 20 + k * (l.reach ?? 28); hy = sy + 4 - k * 4; }
  if (p.act === 'use' && front) { hx = 30; hy = sy + 6; }
  if (p.act === 'special' || p.act === 'big') { hx = front ? 22 : -20; hy = sy - 18; }
  if (p.act === 'hurt' || p.act === 'wind') { hx = front ? 4 : -26; hy = sy - 8; }
  if (p.act === 'air') hy = sy - 6;
  hy += bob;
  line(g, sx, sy, hx, hy, 6.5);
  line(g, sx, sy, hx, hy, 3.2, l.skin);
  circle(g, hx, hy, 6, '#fff', 2.5);
  return { x: hx, y: hy };
}

/** The mood of the eyes, by the pose. */
const moodOf = (p: Pose, base: 'look' | 'angry' | 'chill' = 'look'): 'look' | 'hurt' | 'ko' | 'angry' | 'chill' | 'happy' =>
  p.act === 'ko' || p.act === 'out' || p.act === 'dead' ? 'ko' : p.act === 'hurt' || p.act === 'down' ? 'hurt' : p.act === 'special' ? 'angry' : base;

/** A wisp of smoke rising, for whoever smoulders. */
function wisp(g: G, x: number, y: number, clock: number, scale = 1): void {
  g.save();
  g.globalAlpha = 0.55;
  for (let i = 0; i < 3; i++) {
    const k = (clock * 0.8 + i / 3) % 1;
    g.beginPath();
    g.arc(x + Math.sin(k * 6 + i) * 6 * scale, y - k * 34 * scale, (3 + k * 7) * scale, 0, Math.PI * 2);
    g.fillStyle = '#d9d6dc';
    g.fill();
  }
  g.restore();
}

// The fighters' bodies, from the hips up (y negative), facing right.

const BODY: Record<FighterId, (g: G, p: Pose) => void> = {
  pack(g, p) {
    shape(g, '#fff', () => rr(g, -21, -94, 42, 74, 5));
    shape(g, '#e23a3a', () => { g.moveTo(-21, -94); g.lineTo(21, -94); g.lineTo(21, -70); g.lineTo(0, -60); g.lineTo(-21, -70); g.closePath(); });
    // The lid flipped open, and three of them sticking out.
    for (const [i, x] of [-11, 0, 11].entries()) {
      shape(g, '#f4f1e8', () => rr(g, x - 4, -110 + i * 3 - (i === 1 ? 4 : 0), 8, 18, 2), 2);
      shape(g, '#e0913a', () => rr(g, x - 4, -110 + i * 3 - (i === 1 ? 4 : 0), 8, 6, 2), 2);
    }
    shape(g, '#c42b2b', () => { g.moveTo(-21, -94); g.lineTo(-26, -112); g.lineTo(16, -112); g.lineTo(21, -94); g.closePath(); });
    g.fillStyle = '#fff'; g.font = '900 9px system-ui, sans-serif'; g.textAlign = 'center'; g.fillText('PUFF', 0, -98);
    eyes(g, 2, -50, 16, moodOf(p));
    mouth(g, 2, -35, 14, p.act === 'hurt' ? 'o' : 'grin');
  },
  bong(g, p) {
    // The tube, the water in the base, the bowl on its side.
    shape(g, 'rgba(190, 235, 255, 0.85)', () => rr(g, -14, -122, 28, 86, 6));
    shape(g, '#5b8f3c', () => { g.moveTo(14, -60); g.lineTo(30, -76); g.lineTo(36, -70); g.lineTo(20, -54); g.closePath(); }, 2.5);
    shape(g, '#8c6239', () => rr(g, 26, -86, 16, 11, 4), 2.5);
    wisp(g, 34, -90, p.clock);
    shape(g, 'rgba(190, 235, 255, 0.9)', () => g.ellipse(0, -36, 30, 18, 0, 0, Math.PI * 2));
    shape(g, '#58b368', () => { g.ellipse(0, -32, 26, 12, 0, 0, Math.PI); }, 0.01);
    g.fillStyle = 'rgba(255,255,255,0.8)';
    for (let i = 0; i < 4; i++) { const k = (p.clock * 1.5 + i / 4) % 1; g.beginPath(); g.arc(-12 + i * 8, -30 - k * 14, 2.4, 0, Math.PI * 2); g.fill(); }
    line(g, -8, -118, -8, -60, 2.5, 'rgba(255,255,255,0.7)');
    eyes(g, 1, -92, 15, moodOf(p, 'angry'), 6);
    mouth(g, 1, -74, 14, p.act === 'hurt' ? 'o' : 'teeth');
  },
  zippo(g, p) {
    const open = p.act === 'special' || p.act === 'punch' ? 1 : 0.35;
    shape(g, '#c9ced6', () => rr(g, -18, -82, 36, 62, 5));
    line(g, -18, -60, 18, -60, 2);
    // The chimney and the flame.
    shape(g, '#aab0b9', () => rr(g, -11, -98, 22, 16, 2), 2.5);
    for (const hx of [-5, 0, 5]) circle(g, hx, -90, 1.6, INK, 0.5);
    const flick = Math.sin(p.clock * 22) * 3;
    shape(g, '#ffb02e', () => { g.moveTo(-8, -98); g.quadraticCurveTo(-10 + flick, -118, 0, -128 - flick); g.quadraticCurveTo(10, -116, 8, -98); g.closePath(); }, 2);
    shape(g, '#fff3a0', () => { g.moveTo(-3, -99); g.quadraticCurveTo(-3, -110, 0, -116); g.quadraticCurveTo(4, -108, 3, -99); g.closePath(); }, 0.01);
    // The lid, hinged at the back.
    g.save(); g.translate(-18, -82); g.rotate(-1.2 * open); shape(g, '#b5bbc4', () => rr(g, 0, -18, 36, 18, 4), 2.5); g.restore();
    eyes(g, 2, -48, 15, moodOf(p), 6);
    mouth(g, 3, -33, 12, p.act === 'hurt' ? 'o' : 'grin');
  },
  joint(g, p) {
    // Thin at the filter, wide at the glowing end.
    shape(g, '#f6f1e4', () => { g.moveTo(-9, -22); g.lineTo(9, -22); g.lineTo(15, -100); g.lineTo(-15, -100); g.closePath(); });
    shape(g, '#e7c99a', () => { g.moveTo(-9, -22); g.lineTo(9, -22); g.lineTo(10, -36); g.lineTo(-10, -36); g.closePath(); }, 2);
    shape(g, '#ff6a2a', () => g.ellipse(0, -101, 15, 5, 0, 0, Math.PI * 2), 2.5);
    circle(g, 0, -103, 4 + Math.sin(p.clock * 6), '#ffd23f', 1);
    wisp(g, 0, -108, p.clock, 1.2);
    // A band in three colours, and half-shut eyes.
    for (const [i, c] of ['#d6352f', '#f3c623', '#2f9e44'].entries()) shape(g, c, () => { g.moveTo(-13 + i * 0.2, -84 + i * 5); g.lineTo(13 - i * 0.2, -84 + i * 5); g.lineTo(13 - i * 0.2, -79 + i * 5); g.lineTo(-13 + i * 0.2, -79 + i * 5); g.closePath(); }, 1.5);
    eyes(g, 1, -58, 13, moodOf(p, 'chill'), 5.5);
    mouth(g, 2, -44, 10, p.act === 'hurt' ? 'o' : 'grin');
  },
  grinder(g, p) {
    shape(g, '#4caf50', () => rr(g, -25, -80, 50, 58, 10));
    shape(g, '#2e7d32', () => rr(g, -27, -96, 54, 18, 6));
    for (let i = -22; i <= 22; i += 6) line(g, i, -94, i, -80, 1.5, '#1b5e20');
    // A leaf on its front.
    g.save(); g.translate(14, -40); g.scale(0.5, 0.5);
    for (let i = -3; i <= 3; i++) { g.save(); g.rotate(i * 0.42); shape(g, '#9be15d', () => g.ellipse(0, -14, 4, 14, 0, 0, Math.PI * 2), 2); g.restore(); }
    g.restore();
    eyes(g, -4, -62, 16, moodOf(p, 'angry'), 6);
    mouth(g, -4, -46, 18, 'teeth');
  },
  ashtray(g, p) {
    shape(g, '#7f8c99', () => g.ellipse(0, -36, 34, 16, 0, 0, Math.PI * 2));
    shape(g, '#a8b5c2', () => g.ellipse(0, -44, 34, 13, 0, 0, Math.PI * 2));
    shape(g, '#5d6670', () => g.ellipse(0, -46, 24, 8, 0, 0, Math.PI * 2), 2);
    // Ash heaped up, butts sticking out of it.
    shape(g, '#c9c5c0', () => g.ellipse(0, -50, 18, 7, 0, Math.PI, 0), 2);
    for (const [x, a] of [[-12, -0.6], [6, 0.4], [14, 0.9]] as const) { g.save(); g.translate(x, -50); g.rotate(a); shape(g, '#f4f1e8', () => rr(g, -3, -16, 6, 16, 2), 2); shape(g, '#e0913a', () => rr(g, -3, -6, 6, 6, 1), 1.5); g.restore(); }
    wisp(g, 6, -64, p.clock, 0.8);
    // Lashes and lipstick.
    const mood = moodOf(p);
    eyes(g, 0, -33, 18, mood, 5.5);
    if (mood === 'look') for (const ex of [-9, 9]) for (const a of [-0.5, 0, 0.5]) line(g, ex + Math.sin(a) * 6, -39, ex + Math.sin(a) * 10, -44, 1.8);
    shape(g, '#e2334f', () => g.ellipse(0, -24, 6, 3.5, 0, 0, Math.PI * 2), 2);
  },
  pipe(g, p) {
    // The stem curving back, the bowl, the top hat.
    g.beginPath(); g.moveTo(-14, -48); g.quadraticCurveTo(-34, -46, -40, -66); g.lineWidth = 12; g.strokeStyle = INK; g.lineCap = 'round'; g.stroke();
    g.lineWidth = 7; g.strokeStyle = '#6b3f1f'; g.stroke();
    shape(g, '#a0612f', () => { g.moveTo(-18, -96); g.lineTo(18, -96); g.quadraticCurveTo(22, -40, 0, -24); g.quadraticCurveTo(-22, -40, -18, -96); g.closePath(); });
    shape(g, '#3b2416', () => g.ellipse(0, -96, 18, 5, 0, 0, Math.PI * 2), 2);
    wisp(g, 2, -102, p.clock);
    shape(g, '#222', () => rr(g, -16, -128, 32, 6, 2), 2.5);
    shape(g, '#222', () => rr(g, -11, -150, 22, 24, 3), 2.5);
    shape(g, '#b22222', () => rr(g, -11, -134, 22, 5, 1), 1.5);
    eyes(g, 3, -70, 15, moodOf(p), 6);
    if (moodOf(p) === 'look') { g.beginPath(); g.arc(10.5, -70, 8.5, 0, Math.PI * 2); g.lineWidth = 2; g.strokeStyle = '#d4af37'; g.stroke(); line(g, 18, -68, 20, -52, 1.5, '#d4af37'); }
    // A moustache.
    shape(g, '#3b2416', () => { g.moveTo(3, -56); g.quadraticCurveTo(-10, -62, -14, -50); g.quadraticCurveTo(-4, -54, 3, -52); g.quadraticCurveTo(10, -54, 20, -50); g.quadraticCurveTo(16, -62, 3, -56); g.closePath(); }, 1.5);
  },
  shisha(g, p) {
    // A glass base, a stem, a tray and the bowl with its coal, and a fez.
    shape(g, '#7b3fbf', () => { g.moveTo(-10, -66); g.quadraticCurveTo(-32, -50, -24, -24); g.lineTo(24, -24); g.quadraticCurveTo(32, -50, 10, -66); g.closePath(); });
    shape(g, '#d4af37', () => rr(g, -5, -104, 10, 40, 2), 2.5);
    shape(g, '#d4af37', () => g.ellipse(0, -96, 20, 4, 0, 0, Math.PI * 2), 2.5);
    shape(g, '#9c5a2c', () => { g.moveTo(-9, -108); g.lineTo(9, -108); g.lineTo(5, -98); g.lineTo(-5, -98); g.closePath(); }, 2);
    circle(g, 0, -111, 4, p.clock % 1 < 0.5 ? '#ff6a2a' : '#ff8f4a', 1.5);
    wisp(g, 0, -116, p.clock);
    shape(g, '#c62828', () => { g.moveTo(-12, -112); g.lineTo(12, -112); g.lineTo(9, -128); g.lineTo(-9, -128); g.closePath(); }, 2.5);
    line(g, 0, -128, 8, -120, 2, '#111');
    // A hose looping round to a hand.
    g.beginPath(); g.moveTo(-22, -40); g.bezierCurveTo(-46, -30, -40, -70, -18, -62); g.lineWidth = 4; g.strokeStyle = '#2f9e44'; g.stroke();
    eyes(g, 1, -46, 16, moodOf(p), 6);
    shape(g, '#3b2416', () => { g.moveTo(1, -36); g.quadraticCurveTo(-14, -42, -16, -30); g.quadraticCurveTo(-6, -34, 1, -33); g.quadraticCurveTo(8, -34, 18, -30); g.quadraticCurveTo(16, -42, 1, -36); g.closePath(); }, 1.5);
  },
  vape(g, p) {
    shape(g, '#2b2b33', () => rr(g, -12, -104, 24, 82, 8));
    shape(g, '#55555f', () => rr(g, -7, -116, 14, 14, 4), 2.5);
    // A strip of light that cycles colour.
    g.fillStyle = `hsl(${(p.clock * 120) % 360} 90% 60%)`;
    g.fillRect(-2, -64, 4, 30);
    // A beanie and shades.
    shape(g, '#e85d75', () => { g.moveTo(-14, -98); g.quadraticCurveTo(0, -128, 14, -98); g.closePath(); }, 2.5);
    circle(g, 0, -122, 4, '#fff', 2);
    if (moodOf(p) === 'look') {
      shape(g, '#111', () => { rr(g, -12, -90, 12, 8, 3); rr(g, 1, -90, 12, 8, 3); }, 2);
      line(g, -1, -87, 1, -87, 2);
    } else eyes(g, 1, -86, 12, moodOf(p), 5);
    mouth(g, 2, -74, 10, p.act === 'hurt' ? 'o' : 'flat');
    if (p.act === 'idle') wisp(g, 8, -76, p.clock, 0.8);
  },
};

/** Where each fighter's arms and legs go. */
const LIMBS: Record<FighterId, Limbs> = {
  pack: { shoulder: 54, hip: 22, skin: '#f1d2b6', shoe: '#e23a3a' },
  bong: { shoulder: 70, hip: 22, skin: '#bfe8ff', shoe: '#2f6b3a', reach: 32 },
  zippo: { shoulder: 54, hip: 22, skin: '#c9ced6', shoe: '#444' },
  joint: { shoulder: 62, hip: 22, skin: '#f6f1e4', shoe: '#2f9e44' },
  grinder: { shoulder: 54, hip: 22, skin: '#4caf50', shoe: '#1b5e20' },
  ashtray: { shoulder: 40, hip: 22, skin: '#a8b5c2', shoe: '#e2334f' },
  pipe: { shoulder: 64, hip: 24, skin: '#a0612f', shoe: '#222', reach: 36 },
  shisha: { shoulder: 50, hip: 22, skin: '#d4af37', shoe: '#7b3fbf', reach: 34 },
  vape: { shoulder: 66, hip: 22, skin: '#55555f', shoe: '#fff' },
};

/** A fighter, standing on (0, 0), facing right; lying down when down or out. What they hold, in their front hand. */
export function drawFighter(g: G, c: FighterId, p: Pose, held: ItemKind | null): void {
  if (p.flash) { lit(g, (o) => drawFighter(o, c, { ...p, flash: false }, held), 0.55); return; }
  g.save();
  const lying = p.act === 'down' || p.act === 'ko' || p.act === 'out';
  if (lying) { g.translate(0, -12); g.rotate(-Math.PI / 2 + 0.1); g.translate(40, 0); }
  if (p.act === 'hurt') g.rotate(-0.15);
  if (p.act === 'special' && c === 'grinder') g.rotate(Math.sin(p.t * 40) * 0.25);
  const l = LIMBS[c];
  legs(g, p, l);
  arm(g, p, l, false);
  BODY[c](g, p);
  const hand = arm(g, p, l, true);
  if (held) { g.save(); g.translate(hand.x, hand.y); if (held === 'bat') g.rotate(p.act === 'use' ? -0.2 + Math.min(1, p.t / 0.15) * 1.6 : -1.1); drawItem(g, held, p.clock, true); g.restore(); }
  g.restore();
}

// The foes.

const FOE_BODY: Record<FoeKind, (g: G, p: Pose) => void> = {
  jogger(g, p) {
    const l: Limbs = { shoulder: 70, hip: 34, skin: '#f0c8a0', shoe: '#fff' };
    legs(g, p, l);
    arm(g, p, l, false);
    shape(g, '#1e88e5', () => rr(g, -16, -78, 32, 44, 10));
    shape(g, '#e53935', () => rr(g, -17, -42, 34, 12, 4), 2.5);
    circle(g, 2, -92, 17, '#f0c8a0');
    shape(g, '#e53935', () => rr(g, -16, -104, 36, 7, 3), 2);
    eyes(g, 6, -94, 12, moodOf(p, 'angry'), 4.5);
    mouth(g, 7, -82, 8, p.act === 'wind' ? 'o' : 'frown');
    arm(g, p, l, true);
  },
  patch(g, p) {
    const l: Limbs = { shoulder: 46, hip: 18, skin: '#e8c9a0', shoe: '#6d4c41' };
    legs(g, p, l);
    arm(g, p, l, false);
    shape(g, '#e8c9a0', () => rr(g, -26, -72, 52, 54, 12));
    shape(g, '#f5e3c8', () => rr(g, -16, -62, 32, 34, 6), 2);
    g.fillStyle = '#b07d4a'; g.font = '900 8px system-ui, sans-serif'; g.textAlign = 'center'; g.fillText('21 mg', 0, -24);
    eyes(g, 0, -50, 15, moodOf(p, 'angry'), 5.5);
    mouth(g, 0, -36, 12, 'frown');
    arm(g, p, l, true);
  },
  detector(g, p) {
    // Hovering, with a little propeller.
    const spin = Math.sin(p.clock * 40) * 18;
    line(g, 0, -34, 0, -44, 3);
    shape(g, '#bbb', () => g.ellipse(0, -46, Math.abs(spin) + 3, 3, 0, 0, Math.PI * 2), 2);
    shape(g, '#f4f4f4', () => g.ellipse(0, -18, 25, 15, 0, 0, Math.PI * 2));
    shape(g, '#ddd', () => g.ellipse(0, -14, 18, 7, 0, 0, Math.PI * 2), 2);
    circle(g, 14, -24, 3.5, p.act === 'wind' || p.clock % 1 < 0.3 ? '#ff2a2a' : '#7a1f1f', 1.5);
    eyes(g, -2, -20, 13, moodOf(p, 'angry'), 4.5);
  },
  foamer(g, p) {
    const l: Limbs = { shoulder: 56, hip: 18, skin: '#c62828', shoe: '#333' };
    legs(g, p, l);
    arm(g, p, l, false);
    shape(g, '#e53935', () => rr(g, -17, -80, 34, 62, 14));
    shape(g, '#333', () => rr(g, -8, -92, 16, 14, 3), 2.5);
    circle(g, 0, -64, 7, '#fff', 2);
    line(g, 0, -64, 4, -68, 2);
    g.beginPath(); g.moveTo(6, -88); g.quadraticCurveTo(28, -90, 26, -60); g.lineWidth = 5; g.strokeStyle = INK; g.stroke();
    eyes(g, 0, -42, 13, moodOf(p, 'angry'), 5);
    mouth(g, 0, -30, 10, 'frown');
    arm(g, p, l, true);
  },
  monitor(g, p) {
    // A pupil with a sash and a whistle, small and quick.
    const l: Limbs = { shoulder: 54, hip: 26, skin: '#f3d2b3', shoe: '#5d4037' };
    legs(g, p, l);
    arm(g, p, l, false);
    shape(g, '#7cb342', () => rr(g, -14, -60, 28, 36, 9));
    g.save(); g.beginPath(); rr(g, -14, -60, 28, 36, 9); g.clip();
    g.strokeStyle = '#ffd23f'; g.lineWidth = 7; g.beginPath(); g.moveTo(-14, -62); g.lineTo(14, -26); g.stroke();
    g.restore();
    circle(g, 0, -74, 15, '#f3d2b3');
    shape(g, '#6d4c41', () => { g.moveTo(-15, -76); g.quadraticCurveTo(-12, -94, 4, -91); g.quadraticCurveTo(16, -90, 15, -76); g.quadraticCurveTo(4, -84, -15, -76); g.closePath(); }, 2);
    eyes(g, 4, -76, 11, moodOf(p, 'angry'), 4);
    // The whistle, blown as it winds up.
    shape(g, '#cfd8dc', () => rr(g, 10, -68, p.act === 'wind' ? 14 : 9, 6, 2), 2);
    if (p.act === 'wind') { g.strokeStyle = INK; g.lineWidth = 2; for (const a of [-0.4, 0, 0.4]) { g.beginPath(); g.moveTo(28 + Math.cos(a) * 4, -66 + Math.sin(a) * 4); g.lineTo(28 + Math.cos(a) * 12, -66 + Math.sin(a) * 12); g.stroke(); } }
    arm(g, p, l, true);
  },
  watch(g, p) {
    // A neighbour in a high-vis vest, a torch in the long arm.
    const l: Limbs = { shoulder: 78, hip: 36, skin: '#d7a77a', shoe: '#263238', reach: 30 };
    legs(g, p, l);
    arm(g, p, l, false);
    shape(g, '#546e7a', () => rr(g, -18, -86, 36, 52, 10));
    shape(g, '#ffeb3b', () => rr(g, -16, -84, 32, 40, 8), 2);
    line(g, -16, -64, 16, -64, 3, '#bdbdbd');
    circle(g, 0, -100, 16, '#d7a77a');
    shape(g, '#37474f', () => { g.moveTo(-17, -104); g.quadraticCurveTo(0, -122, 17, -104); g.closePath(); }, 2);
    eyes(g, 5, -101, 12, moodOf(p, 'angry'), 4.5);
    mouth(g, 6, -90, 9, p.act === 'wind' ? 'o' : 'frown');
    const hand = arm(g, p, l, true);
    g.save(); g.translate(hand.x, hand.y);
    shape(g, '#212121', () => rr(g, -4, -6, 24, 10, 3), 2);
    if (p.act === 'wind' || p.clock % 2 < 0.2) { g.fillStyle = 'rgba(255,245,157,0.5)'; g.beginPath(); g.moveTo(20, -4); g.lineTo(70, -22); g.lineTo(70, 18); g.closePath(); g.fill(); }
    g.restore();
  },
  purifier(g, p) {
    // A boxy air purifier on wheels, grumbling: its fan spins faster as it winds up.
    const roll = p.act === 'walk' ? p.clock * 12 : 0;
    for (const x of [-18, 18]) { circle(g, x, -6, 7, '#424242', 2); line(g, x, -6, x + Math.cos(roll) * 6, -6 + Math.sin(roll) * 6, 2, '#bdbdbd'); }
    shape(g, '#eceff1', () => rr(g, -28, -84, 56, 74, 10));
    shape(g, '#b0bec5', () => rr(g, -20, -40, 40, 24, 4), 2);
    for (let i = 0; i < 4; i++) line(g, -16, -35 + i * 5, 16, -35 + i * 5, 1.5, '#78909c');
    circle(g, 0, -62, 13, '#cfd8dc', 2);
    const spin = p.clock * (p.act === 'wind' ? 40 : 10);
    for (let i = 0; i < 3; i++) { const a = spin + (i * Math.PI * 2) / 3; line(g, 0, -62, Math.cos(a) * 11, -62 + Math.sin(a) * 11, 3, '#607d8b'); }
    circle(g, 18, -78, 3, p.act === 'wind' ? '#ff2a2a' : '#66bb6a', 1.5);
    eyes(g, 0, -62, 30, moodOf(p, 'angry'), 5);
    mouth(g, 0, -50, 16, 'teeth');
  },
  janitor(g, p) {
    const l: Limbs = { shoulder: 112, hip: 50, skin: '#f0c8a0', shoe: '#3e2723', reach: 30 };
    g.save(); g.scale(1.25, 1.25);
    legs(g, p, { ...l, hip: 40 });
    g.restore();
    shape(g, '#1565c0', () => rr(g, -30, -120, 60, 72, 14));
    shape(g, '#0d47a1', () => rr(g, -18, -112, 36, 28, 6), 2.5);
    circle(g, 0, -138, 22, '#f0c8a0');
    shape(g, '#1565c0', () => { g.moveTo(-22, -146); g.quadraticCurveTo(0, -172, 22, -146); g.lineTo(38, -146); g.lineTo(38, -142); g.lineTo(-22, -142); g.closePath(); }, 2.5);
    eyes(g, 4, -140, 15, moodOf(p, 'angry'), 6);
    shape(g, '#5d4037', () => { g.moveTo(4, -128); g.quadraticCurveTo(-14, -136, -18, -122); g.quadraticCurveTo(-6, -128, 4, -125); g.quadraticCurveTo(14, -128, 26, -122); g.quadraticCurveTo(22, -136, 4, -128); g.closePath(); }, 2);
    // The mop: swung low on its big move.
    const swing = p.act === 'big' ? Math.min(1, p.t / 0.9) : p.act === 'wind' ? 0.5 : 0;
    g.save(); g.translate(26, -100); g.rotate(-0.9 + swing * 2.2);
    line(g, 0, 0, 0, 110, 8); line(g, 0, 0, 0, 110, 4, '#c8a165');
    shape(g, '#cfd8dc', () => { g.moveTo(-18, 110); g.lineTo(18, 110); g.lineTo(24, 136); g.lineTo(-24, 136); g.closePath(); }, 2.5);
    g.restore();
    arm(g, p, { ...l, shoulder: 104 }, true);
  },
  officer(g, p) {
    const l: Limbs = { shoulder: 112, hip: 40, skin: '#f0c8a0', shoe: '#111', reach: 30 };
    g.save(); g.scale(1.2, 1.2); legs(g, p, l); g.restore();
    arm(g, p, l, false);
    shape(g, '#1a237e', () => rr(g, -28, -122, 56, 76, 12));
    shape(g, '#ffd54f', () => { g.moveTo(-14, -104); g.lineTo(-8, -110); g.lineTo(-2, -104); g.lineTo(-8, -96); g.closePath(); }, 2);
    circle(g, 0, -140, 21, '#f0c8a0');
    shape(g, '#1a237e', () => rr(g, -24, -168, 48, 16, 4), 2.5);
    shape(g, '#111', () => rr(g, -20, -156, 52, 6, 2), 2);
    shape(g, '#111', () => { rr(g, -12, -146, 13, 9, 3); rr(g, 4, -146, 13, 9, 3); }, 2);
    mouth(g, 4, -128, 12, p.act === 'big' ? 'o' : 'flat');
    // A foam blaster.
    const hand = arm(g, p, l, true);
    shape(g, '#e53935', () => rr(g, hand.x - 8, hand.y - 12, 42, 16, 6), 2.5);
    shape(g, '#333', () => rr(g, hand.x + 30, hand.y - 9, 12, 10, 2), 2);
  },
  lung(g, p) {
    const l: Limbs = { shoulder: 92, hip: 36, skin: '#f48fb1', shoe: '#fff', reach: 34 };
    g.save(); g.scale(1.3, 1.3); legs(g, p, l); g.restore();
    arm(g, p, l, false);
    const breathe = 1 + Math.sin(p.clock * 3) * 0.04 + (p.act === 'big' ? Math.min(0.25, p.t * 0.3) : 0);
    g.save(); g.translate(0, -90); g.scale(breathe, breathe);
    shape(g, '#f06292', () => rr(g, -6, -64, 12, 30, 5));
    shape(g, '#f48fb1', () => { g.ellipse(-26, -4, 26, 40, -0.15, 0, Math.PI * 2); });
    shape(g, '#f48fb1', () => { g.ellipse(26, -4, 26, 40, 0.15, 0, Math.PI * 2); });
    for (const s of [-1, 1]) { g.beginPath(); g.moveTo(s * 6, -30); g.quadraticCurveTo(s * 20, -10, s * 30, 10); g.lineWidth = 2; g.strokeStyle = '#c2185b'; g.stroke(); }
    shape(g, '#fff', () => rr(g, -50, -36, 100, 9, 4), 2);
    eyes(g, 0, -14, 24, moodOf(p, 'angry'), 7.5);
    mouth(g, 0, 10, 18, p.act === 'big' ? 'o' : 'teeth');
    g.restore();
    arm(g, p, l, true);
  },
};

/** A foe, on (0, 0), facing right; lying when down, falling apart when dead. */
export function drawFoe(g: G, kind: FoeKind, p: Pose): void {
  if (p.flash) { lit(g, (o) => drawFoe(o, kind, { ...p, flash: false }), 0.6); return; }
  g.save();
  if (p.act === 'down' || p.act === 'dead') { g.translate(0, -10); g.rotate(-Math.PI / 2 + 0.15); g.translate(36, 0); }
  if (p.act === 'hurt') g.rotate(-0.14);
  if (p.act === 'dead' && p.t > 0.6) g.globalAlpha = Math.max(0, 1 - (p.t - 0.6) / 0.6);
  if (p.act === 'wind' || p.act === 'big') g.translate(Math.sin(p.clock * 50) * 1.5, 0);
  FOE_BODY[kind](g, p);
  g.restore();
}

let litCanvas: HTMLCanvasElement | null = null;
/**
 * A body lit up white, for a hit: drawn on a canvas of its own and whitened there, where nothing is under it. On the
 * scene's canvas, opaque everywhere, a fill over the body would whiten its whole box.
 */
function lit(g: G, draw: (o: G) => void, white: number): void {
  const c = g.canvas;
  const off = (litCanvas ??= document.createElement('canvas'));
  if (off.width !== c.width || off.height !== c.height) { off.width = c.width; off.height = c.height; }
  const o = off.getContext('2d');
  if (!o) { draw(g); return; }
  // Only the body's box, on the screen (a body lying down or lifted too): a whole fullscreen canvas a flash is too much.
  const m = g.getTransform();
  const corners = [[-260, -280], [260, -280], [-260, 90], [260, 90]].map(([x, y]) => m.transformPoint({ x, y }));
  const x0 = Math.max(0, Math.floor(Math.min(...corners.map((q) => q.x)))), x1 = Math.min(off.width, Math.ceil(Math.max(...corners.map((q) => q.x))));
  const y0 = Math.max(0, Math.floor(Math.min(...corners.map((q) => q.y)))), y1 = Math.min(off.height, Math.ceil(Math.max(...corners.map((q) => q.y))));
  if (x1 <= x0 || y1 <= y0) return;
  const w = x1 - x0, h = y1 - y0;
  o.save();
  o.setTransform(1, 0, 0, 1, 0, 0);
  o.clearRect(x0, y0, w, h);
  o.beginPath(); o.rect(x0, y0, w, h); o.clip();
  o.setTransform(m);
  o.globalAlpha = g.globalAlpha;
  draw(o);
  o.setTransform(1, 0, 0, 1, 0, 0);
  o.globalAlpha = 1;
  o.globalCompositeOperation = 'source-atop';
  o.fillStyle = `rgba(255,255,255,${white})`;
  o.fillRect(x0, y0, w, h);
  o.restore();
  g.save();
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalAlpha = 1;
  g.drawImage(off, x0, y0, w, h, x0, y0, w, h);
  g.restore();
}

// What falls in, and what flies.

export function drawItem(g: G, kind: ItemKind, clock: number, held = false): void {
  switch (kind) {
    case 'pistol':
      shape(g, '#5f6b77', () => { rr(g, -4, -8, 30, 9, 2); }, 2.5);
      shape(g, '#3a2a20', () => { g.moveTo(-2, -1); g.lineTo(8, -1); g.lineTo(4, 12); g.lineTo(-6, 12); g.closePath(); }, 2.5);
      break;
    case 'rocket':
      shape(g, '#5b8f3c', () => rr(g, -16, -12, 50, 13, 4), 2.5);
      shape(g, '#e53935', () => { g.moveTo(34, -14); g.lineTo(42, -6); g.lineTo(34, 2); g.closePath(); }, 2);
      shape(g, '#333', () => rr(g, 0, 0, 6, 10, 1), 2);
      break;
    case 'stars':
      for (const dx of held ? [0] : [-8, 8]) star(g, dx, -6, clock * 6, 8);
      break;
    case 'portal':
      shape(g, '#eceff1', () => rr(g, -6, -11, 32, 13, 6), 2.5);
      circle(g, 28, -5, 5, '#ff9800', 2);
      circle(g, 2, -5, 3.5, '#29b6f6', 1.5);
      shape(g, '#90a4ae', () => rr(g, -2, 0, 7, 11, 2), 2);
      break;
    case 'bat':
      shape(g, '#c8a165', () => { g.moveTo(-3, 8); g.lineTo(3, 8); g.lineTo(7, -46); g.quadraticCurveTo(0, -54, -7, -46); g.closePath(); }, 2.5);
      shape(g, '#333', () => rr(g, -4, 4, 8, 6, 2), 2);
      break;
    case 'lamp':
      shape(g, '#b0bec5', () => { g.moveTo(-8, 8); g.lineTo(8, 8); g.lineTo(5, 0); g.lineTo(-5, 0); g.closePath(); }, 2);
      shape(g, 'rgba(255,120,80,0.9)', () => { g.moveTo(-5, 0); g.lineTo(5, 0); g.lineTo(8, -26); g.lineTo(-8, -26); g.closePath(); }, 2);
      circle(g, Math.sin(clock * 3) * 2, -10 - (clock * 6) % 10, 2.6, '#ffd23f', 1);
      shape(g, '#b0bec5', () => { g.moveTo(-8, -26); g.lineTo(8, -26); g.lineTo(3, -32); g.lineTo(-3, -32); g.closePath(); }, 2);
      break;
    case 'blower':
      shape(g, '#ff8f00', () => rr(g, -12, -14, 26, 18, 6), 2.5);
      shape(g, '#555', () => { g.moveTo(12, -10); g.lineTo(44, -6); g.lineTo(44, 0); g.lineTo(12, 0); g.closePath(); }, 2.5);
      break;
    case 'munchies':
      shape(g, '#f2b84b', () => { g.moveTo(-16, -2); g.lineTo(16, -2); g.lineTo(0, -30); g.closePath(); }, 2.5);
      shape(g, '#c8791e', () => rr(g, -17, -4, 34, 6, 3), 2);
      for (const [x, y] of [[-4, -10], [5, -12], [0, -20]] as const) circle(g, x, y, 2.6, '#d84315', 1.2);
      break;
  }
}

function star(g: G, x: number, y: number, a: number, r: number): void {
  g.save(); g.translate(x, y); g.rotate(a);
  shape(g, '#cfd8dc', () => { for (let i = 0; i < 8; i++) { const rad = i % 2 ? r * 0.35 : r; g.lineTo(Math.cos((i * Math.PI) / 4) * rad, Math.sin((i * Math.PI) / 4) * rad); } g.closePath(); }, 2);
  g.restore();
}

/** A shot, at (0, 0) (its height already taken up by the caller), going `dir`. */
export function drawShot(g: G, kind: ShotKind, dir: number, clock: number): void {
  g.save();
  g.scale(dir >= 0 ? 1 : -1, 1);
  switch (kind) {
    case 'bullet': shape(g, '#ffd23f', () => g.ellipse(0, 0, 7, 3, 0, 0, Math.PI * 2), 2); line(g, -20, 0, -8, 0, 2, 'rgba(255,210,63,0.6)'); break;
    case 'rocket':
      shape(g, '#cfd8dc', () => rr(g, -14, -5, 24, 10, 4), 2.5);
      shape(g, '#e53935', () => { g.moveTo(10, -6); g.lineTo(18, 0); g.lineTo(10, 6); g.closePath(); }, 2);
      shape(g, clock % 0.1 < 0.05 ? '#ff9800' : '#ffd23f', () => { g.moveTo(-14, -4); g.lineTo(-30, 0); g.lineTo(-14, 4); g.closePath(); }, 1.5);
      break;
    case 'star': star(g, 0, 0, clock * 25, 9); break;
    case 'portal':
      for (let i = 3; i > 0; i--) circle(g, 0, 0, i * 4 + Math.sin(clock * 20) * 1.5, i % 2 ? '#29b6f6' : '#ff9800', 1.5);
      break;
    case 'lamp': g.rotate(clock * 10); drawItem(g, 'lamp', clock); break;
    case 'cig':
      g.rotate(clock * 12);
      shape(g, '#f4f1e8', () => rr(g, -10, -3, 20, 6, 2), 2);
      shape(g, '#ff6a2a', () => rr(g, 6, -3, 4, 6, 1), 1);
      break;
    case 'ring':
      g.beginPath(); g.ellipse(0, 0, 16, 30, 0, 0, Math.PI * 2); g.lineWidth = 12; g.strokeStyle = 'rgba(220,220,230,0.85)'; g.stroke();
      g.lineWidth = 2; g.strokeStyle = 'rgba(120,120,140,0.7)'; g.stroke();
      break;
    case 'beep':
      for (let i = 1; i <= 3; i++) { g.beginPath(); g.arc(-10, 0, i * 6, -0.8, 0.8); g.lineWidth = 3; g.strokeStyle = '#ff2a2a'; g.stroke(); }
      break;
    case 'foam':
      for (const [x, y, r] of [[0, 0, 9], [-8, -4, 6], [-6, 5, 5]] as const) circle(g, x, y, r, '#fff', 2);
      break;
  }
  g.restore();
}

// The stages, behind everything: a sky, a far row, a near row, the ground.

/** Every decoration's place along an arena, the same on every screen: from the stage, the arena and its number. */
const spot = (stage: number, arena: number, i: number): number => (((stage * 977 + arena * 131 + i * 373) * 2654435761) >>> 0) / 4294967296;

export function drawStage(g: G, stage: number, arena: number, cam: number, viewW: number, top: number, depth: number, clock: number): void {
  const H = top + depth;
  if (stage === 0) {
    // The schoolyard's smoking corner: blue sky, a brick wall, a fence, a tree, a sign nobody reads.
    sky(g, viewW, top, '#8fd3ff', '#d7f0ff');
    clouds(g, cam * 0.2, viewW, clock, 'rgba(255,255,255,0.9)');
    const wallTop = top - 120;
    g.fillStyle = '#b5523b'; g.fillRect(0, wallTop, viewW, 120);
    g.strokeStyle = 'rgba(80,30,20,0.55)'; g.lineWidth = 2;
    for (let row = 0; row < 8; row++) {
      const y = wallTop + row * 15;
      g.beginPath(); g.moveTo(0, y); g.lineTo(viewW, y); g.stroke();
      for (let x = -((cam * 0.9) % 40) + (row % 2) * 20; x < viewW; x += 40) { g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + 15); g.stroke(); }
    }
    g.fillStyle = '#7d3626'; g.fillRect(0, wallTop - 8, viewW, 10);
    for (let i = 0; i < 4; i++) {
      const x = spot(stage, arena, i) * 1100 - cam * 0.9;
      if (x < -160 || x > viewW + 40) continue;
      if (i % 2 === 0) noSmoking(g, x, wallTop + 26);
      else graffiti(g, x, wallTop + 40, ['PUFF', 'NO FUN', 'COUGH', 'LOL'][(arena + i) % 4]!);
    }
    tree(g, spot(stage, arena, 7) * 1000 - cam * 0.9, top);
    ground(g, top, depth, viewW, '#8b9096', '#7c8187', cam, 'lines');
  } else if (stage === 1) {
    // Downtown after dark: a moon, the city's windows, street lamps.
    sky(g, viewW, top, '#0d1b3d', '#2b3f7a');
    g.fillStyle = 'rgba(255,255,255,0.8)';
    for (let i = 0; i < 40; i++) g.fillRect((spot(9, 0, i) * 1600 - cam * 0.1) % (viewW + 40), spot(8, 0, i) * (top - 60), 2, 2);
    circle(g, viewW - 90 - cam * 0.05, 60, 26, '#fff7d1', 2);
    for (let i = 0; i < 14; i++) {
      const x = i * 110 - cam * 0.5 - 60, w = 80 + spot(stage, arena, i) * 40, h = 120 + spot(stage, arena, i + 20) * 150;
      if (x > viewW || x + w < 0) continue;
      g.fillStyle = '#1b254a'; g.fillRect(x, top - h, w, h);
      g.strokeStyle = INK; g.lineWidth = 3; g.strokeRect(x, top - h, w, h);
      // Each window lit or not by its row and column in its building, not by where the camera has it.
      for (let row = 0, wy = top - h + 12; wy < top - 16; row++, wy += 22) for (let col = 0, wx = x + 10; wx < x + w - 12; col++, wx += 18) {
        g.fillStyle = spot(i + arena * 14, row, col) > 0.45 ? '#ffd56b' : '#2c3a68';
        g.fillRect(wx, wy, 9, 12);
      }
    }
    for (let i = 0; i < 6; i++) {
      const x = i * 260 - cam * 0.95 + 80;
      if (x < -40 || x > viewW + 40) continue;
      line(g, x, top + 10, x, top - 130, 7); line(g, x, top + 10, x, top - 130, 3, '#555');
      g.save(); g.globalAlpha = 0.25; g.fillStyle = '#ffe9a6'; g.beginPath(); g.moveTo(x - 8, top - 126); g.lineTo(x - 50, top + 60); g.lineTo(x + 50, top + 60); g.lineTo(x + 8, top - 126); g.fill(); g.restore();
      circle(g, x, top - 132, 10, '#ffe9a6', 2.5);
    }
    ground(g, top, depth, viewW, '#4a4f5c', '#424754', cam, 'tiles');
    g.fillStyle = '#888'; g.fillRect(0, top, viewW, 6);
  } else {
    // The fresh air clinic: mint walls, windows, posters, potted plants.
    sky(g, viewW, top, '#c8f2df', '#e9fbf2');
    for (let i = 0; i < 8; i++) {
      const x = i * 190 - cam * 0.9 + 40;
      if (x < -140 || x > viewW + 40) continue;
      if (i % 2 === 0) {
        shape(g, '#bfe9ff', () => rr(g, x, top - 170, 110, 90, 4), 4);
        line(g, x + 55, top - 170, x + 55, top - 80, 3); line(g, x, top - 125, x + 110, top - 125, 3);
      } else poster(g, x, top - 175, ['BREATHE!', 'QUIT NOW', 'JOG MORE', 'KALE ♥'][(i + arena) % 4]!);
    }
    for (let i = 0; i < 5; i++) {
      const x = i * 300 - cam * 0.95 + 150;
      if (x < -40 || x > viewW + 40) continue;
      shape(g, '#d84315', () => { g.moveTo(x - 16, top - 30); g.lineTo(x + 16, top - 30); g.lineTo(x + 12, top); g.lineTo(x - 12, top); g.closePath(); }, 2.5);
      for (const a of [-0.6, -0.2, 0.2, 0.6]) { g.save(); g.translate(x, top - 30); g.rotate(a); shape(g, '#43a047', () => g.ellipse(0, -18, 6, 18, 0, 0, Math.PI * 2), 2); g.restore(); }
    }
    g.fillStyle = '#a5d6a7'; g.fillRect(0, top - 14, viewW, 14);
    ground(g, top, depth, viewW, '#f1f8f4', '#cdeedd', cam, 'checks');
  }
  g.strokeStyle = INK; g.lineWidth = 3; g.beginPath(); g.moveTo(0, top); g.lineTo(viewW, top); g.stroke();
  void H;
}

function sky(g: G, w: number, top: number, a: string, b: string): void {
  const grad = g.createLinearGradient(0, 0, 0, top);
  grad.addColorStop(0, a); grad.addColorStop(1, b);
  g.fillStyle = grad; g.fillRect(0, 0, w, top);
}
function clouds(g: G, off: number, w: number, clock: number, fill: string): void {
  g.fillStyle = fill;
  for (let i = 0; i < 5; i++) {
    const x = ((i * 260 - off + clock * 6) % (w + 300) + w + 300) % (w + 300) - 150, y = 30 + (i % 3) * 22;
    for (const [dx, dy, r] of [[0, 0, 18], [18, -8, 22], [40, 0, 18], [20, 6, 18]] as const) { g.beginPath(); g.arc(x + dx, y + dy, r, 0, Math.PI * 2); g.fill(); }
  }
}
function ground(g: G, top: number, depth: number, w: number, a: string, b: string, cam: number, kind: 'lines' | 'tiles' | 'checks'): void {
  g.fillStyle = a; g.fillRect(0, top, w, depth + 60);
  g.fillStyle = b;
  if (kind === 'checks') {
    for (let y = 0; y < depth + 40; y += 32) for (let x = -(cam % 64) - 64 + ((y / 32) % 2) * 32; x < w; x += 64) g.fillRect(x, top + y, 32, 32);
  } else if (kind === 'tiles') {
    g.strokeStyle = b; g.lineWidth = 2;
    for (let y = top + 30; y < top + depth + 40; y += 30) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
    for (let x = -(cam % 90); x < w; x += 90) { g.beginPath(); g.moveTo(x, top); g.lineTo(x - 40, top + depth + 40); g.stroke(); }
  } else {
    g.strokeStyle = 'rgba(255,255,255,0.55)'; g.lineWidth = 4;
    for (let x = -(cam % 400); x < w; x += 400) { g.strokeRect(x + 60, top + 60, 60, 50); g.strokeRect(x + 120, top + 60, 60, 50); g.strokeRect(x + 180, top + 60, 60, 50); }
    for (let i = 0; i < 30; i++) { g.fillStyle = 'rgba(0,0,0,0.08)'; g.fillRect(((i * 97 - cam) % w + w) % w, top + ((i * 53) % depth), 6, 3); }
  }
}
function noSmoking(g: G, x: number, y: number): void {
  shape(g, '#fff', () => rr(g, x, y, 70, 46, 6), 3);
  shape(g, '#f4f1e8', () => rr(g, x + 14, y + 20, 40, 7, 2), 2);
  g.beginPath(); g.arc(x + 35, y + 23, 18, 0, Math.PI * 2); g.lineWidth = 4; g.strokeStyle = '#e53935'; g.stroke();
  line(g, x + 22, y + 10, x + 48, y + 36, 4, '#e53935');
}
function graffiti(g: G, x: number, y: number, text: string): void {
  g.save(); g.translate(x, y); g.rotate(-0.12);
  g.font = '900 26px "Comic Sans MS", system-ui, sans-serif';
  g.lineWidth = 5; g.strokeStyle = '#2a1a40'; g.strokeText(text, 0, 0);
  g.fillStyle = '#7cffb2'; g.fillText(text, 0, 0);
  g.restore();
}
function tree(g: G, x: number, top: number): void {
  shape(g, '#7a4f2a', () => rr(g, x - 10, top - 120, 20, 125, 4));
  for (const [dx, dy, r] of [[0, -150, 44], [-34, -124, 32], [34, -124, 32]] as const) circle(g, x + dx, top + dy, r, '#4caf50');
}
function poster(g: G, x: number, y: number, text: string): void {
  shape(g, '#fffde7', () => rr(g, x, y, 100, 76, 4), 3);
  g.font = '900 16px system-ui, sans-serif'; g.textAlign = 'center'; g.fillStyle = '#2e7d32';
  g.fillText(text, x + 50, y + 30);
  circle(g, x + 50, y + 52, 12, '#ffeb3b', 2);
  eyes(g, x + 50, y + 50, 8, 'happy', 3);
}

/** A comic word where a blow landed, with a burst behind it. */
export function drawPow(g: G, text: string, colour: string, k: number): void {
  const s = 0.6 + Math.min(1, k * 6) * 0.5;
  g.save(); g.scale(s, s); g.globalAlpha = Math.max(0, 1 - k * k);
  shape(g, '#fff6a0', () => { for (let i = 0; i < 16; i++) { const r = i % 2 ? 18 : 34; g.lineTo(Math.cos((i * Math.PI) / 8) * r * 1.4, Math.sin((i * Math.PI) / 8) * r); } g.closePath(); }, 2.5);
  g.font = '900 20px "Comic Sans MS", system-ui, sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineWidth = 5; g.strokeStyle = INK; g.strokeText(text, 0, 1);
  g.fillStyle = colour; g.fillText(text, 0, 1);
  g.restore();
}

/** A fighter's face for the picking screen and the bars: their body, standing, in a canvas of its own. */
export function portrait(c: FighterId, size: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  const dpr = Math.min(2, globalThis.devicePixelRatio || 1);
  canvas.width = canvas.height = Math.round(size * dpr);
  canvas.style.width = canvas.style.height = `${size}px`;
  const g = canvas.getContext('2d');
  if (!g) return canvas;
  g.scale((size * dpr) / 170, (size * dpr) / 170);
  g.translate(85, 160);
  drawFighter(g, c, { act: 'idle', t: 0, clock: 0.3, flash: false }, null);
  return canvas;
}
