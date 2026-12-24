// The beach ball: it floats in everybody's harbour, and whoever taps it sends it up. On its way down anybody may hit it up
// again, and the longer all of them keep it out of the water, the faster it comes back and the sillier it gets.
import { isWho } from './rounds';

// Of the volley that is on, or was the last one. `of`: when it was served, in the room's ms. `n`: how often it was hit
// since, `at`: when that was last, and `by` whom. `x`, `y`: where it was then, from -1 to 1 across the picture and from the
// water (0) to as high as it goes (1).
export type Ball = { of: number; n: number; at: number; by: string; x: number; y: number };
// Where across it floats while nobody plays. How far down it has to come to be hit. In seconds: for how long after it is
// in the water a hit still saves it, and until it can be served again.
export const REST = .5, RIPE = .72, GRACE = .16, WET = .9;
// A volley of so many hits pays, and counts as a record.
export const COUNTS = 5;
// What it turns into, and from which hit on.
export const LOOKS = [['Beach ball', '🏐', 0], ['Melon', '🍉', 8], ['Puffer', '🐡', 16], ['Disco ball', '🪩', 26], ['Sun', '😎', 40]] as const;
export const lookOf = (n: number) => LOOKS.findLastIndex(([, , from]) => n >= from);

const LEFT = -.55, RIGHT = .8, APART = .35;
// How long it takes from its highest place to the water, in seconds.
const fall = (n: number) => .72 + .48 * .95 ** (n - 1);
// Where it comes down: anywhere but right where it was hit, and the same for everybody.
export function lands({ of, n, x }: Ball) {
  const roll = Math.sin(of % 9973 * 12.9898 + n * 78.233) * 43758.5453, left = Math.max(0, x - APART - LEFT), right = Math.max(0, RIGHT - APART - x);
  const far = (roll - Math.floor(roll)) * (left + right);
  return far < left ? LEFT + far : RIGHT - (left + right - far);
}

// Where it is at `now`. `wet`: how many seconds ago it fell into the water, and null while it is in the air. `ripe`: whether
// it can be hit. `near`: from 0 at its highest place to 1 at the water, for whoever waits for it.
export function where(ball: Ball | undefined, now: number) {
  if (!ball) return { x: REST, y: 0, wet: Infinity, ripe: false, near: 0 };
  const since = Math.max(0, now - ball.at) / 1000, down = fall(ball.n), up = down * Math.sqrt(1 - ball.y), to = lands(ball), wet = since - up - down;
  if (wet >= 0) return { x: REST + (to - REST) / (1 + wet * wet / 4), y: 0, wet, ripe: wet < GRACE, near: 1 };
  const f = (since - up) / down, y = 1 - f * f;
  return { x: ball.x + (to - ball.x) * since / (up + down), y, wet: null, ripe: f > 0 && y <= RIPE, near: Math.max(0, f) };
}
export const inPlay = (ball: Ball | undefined, now: number): ball is Ball => (where(ball, now).wet ?? 0) < WET;

// Somebody taps it: a serve once it lies still, a hit if it is low enough, and otherwise nothing.
export function hit(ball: Ball | undefined, now: number, by: string): Ball | null {
  const at = Math.round(now), { x, y, ripe } = where(ball, now), on = inPlay(ball, now);
  if (on && !ripe) return null;
  return { of: on ? ball.of : at, n: on ? Math.min(9999, ball.n + 1) : 1, at, by, x: Math.round(x * 1000) / 1000, y: Math.round(y * 1000) / 1000 };
}

// Everybody passes on the ball they know of. The longest volley that is still on is the one they all follow, whichever of
// two hits at once came first, and after that the last one there was.
export function follow(mine: Ball | undefined, heard: Ball | undefined, now: number): Ball | undefined {
  if (!heard || heard.at > now + 1500) return mine;
  if (!mine) return heard;
  const [a, b] = [mine, heard].map(ball => inPlay(ball, now));
  if (a !== b) return b ? heard : mine;
  const first = a ? heard.n - mine.n || mine.at - heard.at : heard.at - mine.at;
  return first > 0 || first === 0 && heard.by < mine.by ? heard : mine;
}

export function isBall(b: unknown): b is Ball {
  const { of, n, at, by, x, y } = (b ?? {}) as Partial<Ball>;
  const within = (v: unknown, from: number, to: number) => typeof v === 'number' && v >= from && v <= to;
  return [of, n, at].every(Number.isSafeInteger) && of! >= 0 && at! >= of! && within(n, 1, 9999) && isWho(by) && within(x, -1, 1) && within(y, 0, 1);
}
