import { bossFish, depthOf, type Prize } from './haul';

// The derby: just under a minute in which everyone at the harbour fishes against each other. It comes round by the
// room's clock, in the quiet water between two wrecks, its countdown too. A catch counts for how rare it is and never for the water it came from, so a
// dinghy can beat a Leviathan. Every app reads the same standings off the boats, so nobody has to run it.
export const EVERY = 300, OPENS = 176, LASTS = 55;
// The seconds counted down before it, and those after it in which a last catch still travels to the others.
export const CALL = 5, GRACE = 2;

// `n` numbers the derbies of a game from 1, `points` is what a boat has in it, and `at` when the last of them came
// aboard, in the room's ms: with as many, whoever had them first is ahead.
export type Entry = { n: number; points: number; at: number };

// The derby that is on or was the last one (0 before the first), and where it stands, in seconds.
export function derbyAt(age: number) {
  const since = age - OPENS, n = Math.max(0, Math.floor(since / EVERY) + 1), into = n ? since - (n - 1) * EVERY : -1;
  const wait = n * EVERY - since;
  return {
    n,
    left: into >= 0 && into < LASTS ? LASTS - into : null,
    call: wait > 0 && wait <= CALL ? wait : null,
    // Its result stands from here until the next one begins.
    settled: into >= LASTS + GRACE,
  };
}

const POINTS = [1, 2, 4, 7, 12];
export function points({ id, gold }: Pick<Prize, 'id' | 'gold'>, perfect = false) {
  // What a crew raises together is nobody's catch.
  if (depthOf(id) === 5) return 0;
  return (bossFish(id) ? 12 : POINTS[id % 5]!) * (gold ? 2 : 1) + Number(perfect);
}

export function score(mine: Entry | null, n: number, points: number, at: number): Entry {
  return mine?.n === n ? { n, points: mine.points + points, at } : { n, points, at };
}

// Everyone with a catch in derby `n`, the winner first. By key where all else is alike, so every screen agrees.
export function standings(boats: Iterable<readonly [key: string, entry: Entry | null | undefined]>, n: number) {
  return [...boats].flatMap(([key, entry]) => entry?.n === n ? [{ key, ...entry }] : [])
    .sort((a, b) => b.points - a.points || a.at - b.at || (a.key < b.key ? -1 : 1));
}

// What one screen makes of it, asked again and again with the room's clock and the boats that race, mine among them. Who
// leaves before the end is out. From then on nobody is, or the crown would go to a loser as soon as the winner goes
// home. So the winner is settled once, and stays it until the next derby. `result`: the final standings, handed out a
// single time and only to a screen that saw the last three seconds and a rival in them: alone, cut off from everyone or
// asleep in a closed laptop, there is nothing to win.
export function scoreboard() {
  let n = 0, rival = false, settled = 0;
  const entries = new Map<string, Entry>();
  return (age: number, boats: ReadonlyMap<string, Entry | undefined>) => {
    const derby = derbyAt(age);
    if (derby.n !== n) {
      n = derby.n;
      rival = false;
      entries.clear();
    }
    if (derby.left !== null) {
      rival = boats.size > 1 && derby.left <= 3;
      for (const key of entries.keys()) if (!boats.has(key)) entries.delete(key);
    }
    // Whoever comes in later still learns from the boats who is wearing the crown.
    const closed = rival && settled === n;
    if (!closed) for (const [key, entry] of boats) if (entry?.n === n) entries.set(key, entry);
    const list = standings(entries, n), last = derby.settled && rival && n > settled;
    if (last) settled = n;
    return { ...derby, list, first: list[0]?.key, result: last && list.length ? list : null };
  };
}
