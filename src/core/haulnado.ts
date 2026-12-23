// The fishnado: a twister full of fish crosses the harbour, on every screen the same, by the room's clock (`tideAt` in
// haul.ts). Whatever flies past can be grabbed, one by one, by whoever is quick. Everybody grabs their own.
import { BLOWS, common } from './haul';

// How many fly at once, and what: three kinds of fish, a golden one, and one cow.
export const SCHOOL = 16, GOLD = 3, COW = 4;
const ENTERS = 6, STAYS = 9;

export type Flyer = { key: number; kind: number; flown: number; turn: number; out: number; up: number };
// What is in the air `since` seconds after it came: how much of its flight each has behind it (0 to 1), and where it is
// around the foot of the twister. `still`: each hangs in one place for as long as it flies.
export function flyers(since: number, still = false): Flyer[] {
  const all: Flyer[] = [];
  for (let i = 0; i < SCHOOL; i++) {
    const lasts = 2.9 + .23 * (i * 7 % 8), late = lasts * (i * .618 % 1), lap = Math.floor((since - late) / lasts);
    if (lap < 0 || late + (lap + 1) * lasts > BLOWS) continue;
    const flown = (since - late) / lasts - lap, f = still ? .45 : flown, seed = 5 * i + 3 * lap;
    all.push({
      key: lap * SCHOOL + i, kind: seed % 8 === 7 ? GOLD : seed % 3, flown,
      // Up along the funnel, round and round, and off in an arc into the sea.
      turn: seed * 2.4 + 7.5 * f, out: .5 + 1.2 * f + 3.6 * f ** 3, up: (2.9 + .7 * Math.sin(seed)) * Math.sin(Math.PI * f ** .8),
    });
  }
  const flown = (since - ENTERS) / STAYS, f = still ? .5 : flown;
  if (flown >= 0 && flown < 1) all.push({ key: -1, kind: COW, flown, turn: 2 + 11 * f, out: 1.5 + 1.1 * f, up: 3.1 * Math.sin(Math.PI * f) ** .5 });
  return all;
}

// What one is worth in the water it is grabbed from.
export const loot = (kind: number, depth: number) => Math.ceil(common(depth) * (kind === COW ? 5 : kind === GOLD ? 1 : .2));

// Where the twister stands: from one side (-1) to the other (1), most of the time somewhere in the middle, and how near
// (1) or far (-1). `strength` swells as it comes and dies down as it goes.
export function eye(since: number) {
  const f = 2 * since / BLOWS - 1;
  return {
    across: .5 * f + .75 * f ** 5 + .22 * Math.sin(since * 1.3) * (1 - f ** 4), near: Math.sin(since * .9),
    strength: Math.max(0, Math.min(1, since / 1.5, (BLOWS - since) / 1.5)),
  };
}
