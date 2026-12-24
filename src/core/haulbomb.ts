// Hot potato: now and then a cast brings up a bomb with its fuse lit. Whoever has it throws it to a friend, and that one to
// the next. Nobody knows how long the fuse is, and all the while the fish it will blow out of the sea get more. When it
// goes off whoever has it is black with soot, and everybody else has the fish. With nobody to throw it to it goes
// overboard, and then the art is to wait as long as one dares.
import { isWho } from './rounds';

// In seconds: how long it is in the air, how long nothing happens at all once the fuse is out (a throw at the very last
// moment has reached everybody by then), for how long the bang is to be seen, and how long the soot stays.
export const AIR = .6, HUSH = .55, BANG = 3.2, SOOT = 180;
const LEAST = 8, MORE = 7;

// `lit`: when, in the room's ms. `n`: how often it was thrown, `at`: when that last was, `by` whom and to whom (`on`).
// To themselves is overboard.
export type Bomb = { lit: number; n: number; at: number; by: string; on: string };
export const light = (who: string, now: number): Bomb => ({ lit: Math.round(now), n: 0, at: Math.round(now), by: who, on: who });

const overboard = ({ n, by, on }: Bomb) => n > 0 && by === on;
// How long the fuse is, in seconds. The same for everybody, and nobody is told.
export function fuse(lit: number) {
  const roll = Math.sin(lit % 9973 * 12.9898 + 4.1) * 43758.5453;
  return LEAST + MORE * (roll - Math.floor(roll));
}
// When it is out.
export const ends = (bomb: Bomb) => overboard(bomb) ? bomb.at + 1000 * AIR : bomb.lit + 1000 * fuse(bomb.lit);
export const burns = (bomb: Bomb, now: number) => now < ends(bomb);
// How long ago it went off, in seconds, and below 0 until then.
export const since = (bomb: Bomb, now: number) => (now - ends(bomb)) / 1000 - HUSH;
export const over = (bomb: Bomb, now: number) => since(bomb, now) >= BANG;
// Who gets it: nobody, in the sea.
export const victim = (bomb: Bomb) => overboard(bomb) ? null : bomb.on;
// How many common fish are in it by now for each of the others.
export const stake = (bomb: Bomb, now: number) => 3 + .8 * Math.max(0, Math.min(now, ends(bomb)) - bomb.lit) / 1000;
// It ticks ever faster, by how long it has burnt and not by how long it still will.
export const ticks = (bomb: Bomb, now: number) => { const s = Math.max(0, Math.min(now, ends(bomb)) - bomb.lit) / 1000; return Math.floor(s * (1.5 + .2 * s)); };

// Whoever has it throws it to one of `others`, by `roll` from 0 to 1, and only straight back if nobody else is there. Not
// before they have it.
export function toss(bomb: Bomb, who: string, others: readonly string[], roll: number, now: number): Bomb | null {
  if (!burns(bomb, now) || bomb.on !== who || now < bomb.at + 1000 * AIR) return null;
  const rest = others.filter(other => other !== bomb.by), to = rest.length ? rest : others;
  return { lit: bomb.lit, n: bomb.n + 1, at: Math.round(now), by: who, on: to[Math.floor(roll * to.length)] ?? who };
}

// Everybody passes on the bomb they know of, and nothing else that came with it. Of two the one lit first is the one, and of
// that the last throw counts. Once it has gone off nothing changes any more.
export function follow(mine: Bomb | undefined, heard: Bomb | undefined, now: number): Bomb | undefined {
  const there = (bomb: Bomb | undefined) => bomb && bomb.at < now + 1000 * AIR && !over(bomb, now) ? bomb : undefined;
  const a = there(mine), b = there(heard);
  if (!b || a && since(a, now) >= 0) return a;
  const { lit, n, at, by, on } = b;
  return !a || lit < a.lit || lit === a.lit && (n > a.n || n === a.n && (at < a.at || at === a.at && on < a.on)) ? { lit, n, at, by, on } : a;
}

// How black somebody is who was hit at `at`: from 1 down to 0.
export const sooty = (at: number | undefined, now: number) => at === undefined || now < at ? 0 : Math.max(0, Math.min(1, (at + 1000 * SOOT - now) / 30000));

export function isBomb(b: unknown): b is Bomb {
  const { lit, n, at, by, on } = (b ?? {}) as Partial<Bomb>;
  return [lit, n, at].every(Number.isSafeInteger) && lit! >= 0 && at! >= lit! && at! <= lit! + 1000 * (LEAST + MORE) && n! >= 0 && n! <= 99 && isWho(by) && isWho(on);
}
