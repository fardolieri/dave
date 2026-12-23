// Paint: every catch leaves a blob of it, in one of six colours. Flung at a boat that has not got that colour yet, my
// own or a friend's, it splats there in its own place, for everyone to see. All six together make a rainbow over the
// harbour, and then the sea washes them off. It is there for its own sake: it earns nothing.
export const HUES = [
  ['red', 0xff3048], ['orange', 0xff8412], ['yellow', 0xffdc22], ['green', 0x2fd35f], ['blue', 0x2a93ff], ['violet', 0xa04bff],
] as const;
// How many seconds a blob is in the air, and how many a rainbow stands.
export const FLIGHT = .7, RAINBOW = 40;

// The colours a boat has, and when each of them landed, in the room's ms.
export type Coat = [hue: number, at: number][];
// The last one somebody flung: at whose boat, which colour, and when it left.
export type Fling = { to: string; hue: number; at: number };

// A boat of an older app has no coat, and nothing would stick to it.
export const lacks = (coat: Coat | undefined, hue: number) => !!coat && !coat.some(([has]) => has === hue);
export const splat = (coat: Coat, hue: number, at: number): Coat => lacks(coat, hue) ? [...coat, [hue, at]] : coat;

// How many seconds ago the last of all six landed at `now`, in the room's ms: before 0 while that is in the air, and
// null as long as one is missing.
const whole = (coat: Coat, now: number) => coat.length < HUES.length ? null : (now - Math.max(...coat.map(([, at]) => at))) / 1000;
// How long the rainbow of a boat has stood: null without one.
export function rainbow(coat: Coat | undefined, now: number) {
  const since = coat ? whole(coat, now) : null;
  return since !== null && since >= 0 && since < RAINBOW ? since : null;
}
export const washed = (coat: Coat, now: number) => (whole(coat, now) ?? 0) >= RAINBOW;

const count = (n: unknown, max = Number.MAX_SAFE_INTEGER) => Number.isSafeInteger(n) && (n as number) >= 0 && (n as number) <= max;
const isHue = (n: unknown) => count(n, HUES.length - 1);
export function isCoat(c: unknown): c is Coat {
  return Array.isArray(c) && c.length <= HUES.length && c.every(one => Array.isArray(one) && one.length === 2 && isHue(one[0]) && count(one[1]))
    && new Set(c.map(([hue]) => hue)).size === c.length;
}
// Whose boat it is for is checked where the rest of the frame is (core/haul.ts).
export function isFling(f: unknown): f is Fling {
  const { to, hue, at } = (f ?? {}) as Partial<Fling>;
  return typeof to === 'string' && isHue(hue) && count(at);
}
