// Drifters: every couple of minutes somebody who has no business out at sea floats through the harbour, the same one at the
// same moment for everyone, by the room's clock. Poke them and they toss something onto your penguin's head. It stays
// there, whatever comes next goes on top of it, and a pile that gets too high comes down.
export const VISIT = 28;
// The quiet stretches of every five minutes: before a wreck comes up, and clear of the derby. Whoever has just opened
// the game learns to fish first, so the very first of them stays empty.
const ROUND = 300, STARTS = [1, 101];

// Who comes by, in turn. `icon` is all there is of them without a 3D view, and `gift` what they throw.
export const DRIFTERS = [
  { name: 'Cat in a bathtub', icon: '🛁', gift: 'Foam' },
  { name: 'Sheep on balloons', icon: '🐑', gift: 'Balloon dog' },
  { name: 'Teapot snail', icon: '🫖', gift: 'Teacup' },
  { name: 'Frog in a paper boat', icon: '🐸', gift: 'Paper hat' },
] as const;

const TURNS = ['shark', 'drifter', 'stone', 'emperor', 'shark', 'drifter', 'drifter', 'emperor'] as const;
// Whether somebody is passing at `age` (the room's seconds): which visit it is and how far across they are, from 0 to 1.
// Five in eight are no drifters: the shark (haulshark.ts) and the Emperor (haulemperor.ts) every ten minutes, and the golden rod in
// the stone (haulstone.ts) every twenty.
export function visitAt(age: number) {
  if (age < 0) return null;
  const into = age % ROUND, i = STARTS.findIndex(at => into >= at && into < at + VISIT);
  const n = Math.floor(age / ROUND) * STARTS.length + i;
  return i < 0 || n === 0 ? null : { n, across: (into - STARTS[i]!) / VISIT, who: TURNS[n % 8]! };
}
// And who, if it is a drifter.
export function drifterAt(age: number) {
  const visit = visitAt(age);
  if (visit?.who !== 'drifter') return null;
  const { n, across } = visit;
  const before = TURNS.slice(0, n % 8).filter(who => who === 'drifter').length;
  return { n, kind: (3 * Math.floor(n / 8) + before) % DRIFTERS.length, across };
}

// Who comes by next, or is here already.
export function comingUp(age: number) {
  let at = Math.max(0, age);
  while (!drifterAt(at)) at += VISIT / 2;
  return drifterAt(at)!.kind;
}

// What a penguin has on its head, from the bottom up, and when the last of it was thrown, in the room's ms.
export type Pile = { on: number[]; at: number };
// The seconds one is in the air, how many a head can hold, and how long a pile takes to come down.
export const FLIGHT = .85, FULL = 4, FALL = 1.3;

// How many seconds ago the last one on each head was thrown. It only ever grows: a room clock that is set back does not
// throw it again, nor bring back a pile that came down. One from well ahead of the clock landed long ago.
export function pilewatch() {
  const heads = new Map<string, { at: number; since: number }>();
  return (key: string, pile: Pile | null | undefined, age: number) => {
    if (!pile) { heads.delete(key); return Infinity; }
    const before = heads.get(key), ago = age - pile.at / 1000;
    const since = Math.max(before?.at === pile.at ? before.since : 0, ago < -2 ? Infinity : ago);
    heads.set(key, { at: pile.at, since });
    return since;
  };
}
// Down in the sea, all of it.
export const toppled = (on: number[], since: number) => on.length > FULL && since >= FLIGHT + FALL;

// The next one goes on top, once the one before has landed `since` seconds ago. Null: not yet.
export function toss(pile: Pile | null, since: number, kind: number, age: number): Pile | null {
  if (pile && since < FLIGHT + (pile.on.length > FULL ? FALL : 0)) return null;
  return { on: [...(pile && !toppled(pile.on, since) ? pile.on : []), kind], at: Math.floor(age * 1000) };
}

export function isPile(p: unknown): p is Pile {
  const { on, at } = (p ?? {}) as Partial<Pile>;
  return Number.isSafeInteger(at) && at! >= 0 && Array.isArray(on) && on.length > 0 && on.length <= FULL + 1
    && on.every(kind => Number.isInteger(kind) && kind >= 0 && kind < DRIFTERS.length);
}
