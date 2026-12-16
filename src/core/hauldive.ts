// The course is a function of its start on the room clock. A bit per pearl travels with each rider.
export const GATES = 18;
export const gateAt = (i: number) => 4500 + 1450 * i - 23 * i * i;
export const FINISH = gateAt(GATES - 1) + 1800;
export type Diver = { start: number; lane: number; hits: number; forks: number };

// Each stretch visits all three lanes. A single held direction cannot clear the course even with every fork.
export function course(start: number) {
  let seed = start, lane = 0;
  let lanes: number[] = [];
  return Array.from({ length: GATES }, (_, i) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    if (!lanes.length) lanes = [-1, 0, 1];
    const options = lanes.filter(l => l !== lane);
    lane = options[(seed >>> 16) % options.length]!;
    lanes.splice(lanes.indexOf(lane), 1);
    const fork = i % 4 === 3 ? (lane + 2 + (seed >>> 31)) % 3 - 1 : null;
    return { lane, fork, at: gateAt(i) };
  });
}
function pearls(mask: number) {
  let n = 0;
  for (let m = mask; m; m &= m - 1) n++;
  return n;
}

export const needed = (round: number) => Math.min(GATES, 12 + round);

// Leave at least a second to react before the first ring needed to win.
export function joinable(elapsed: number, round: number) {
  return elapsed >= -1000 && elapsed < Math.min(10500, gateAt(GATES - needed(round)) - 1000);
}

export function dive(start: number, now: number) {
  const me: Diver = { start, lane: 0, hits: 0, forks: 0 };
  const gates = course(start);
  let next = 0, chain = 0, gold = 0, blue = 0, steered = false;
  while (next < GATES && gates[next]!.at <= now - start) next++;
  function advance(time: number, lane?: number) {
    // A turn never catches a gate that already passed, even between animation frames.
    while (next < GATES && gates[next]!.at <= time - start) {
      const gate = gates[next]!;
      if (steered && (me.lane === gate.lane || me.lane === gate.fork)) {
        me.hits |= 1 << next;
        if (me.lane === gate.fork) me.forks |= 1 << next;
        chain++;
      } else chain = 0;
      steered = false;
      next++;
    }
    if (lane !== undefined) { steered = true; me.lane = lane; }
  }
  function meet(friend: Diver) {
    if (friend.start !== start) return;
    gold |= friend.hits & ~friend.forks;
    blue |= friend.hits & friend.forks;
  }
  function score() {
    const count = pearls(me.hits), together = pearls(me.hits & (blue | gold));
    const split = pearls((me.forks & gold) | (me.hits & ~me.forks & blue));
    return { count, together, split, points: count + together + 3 * split };
  }
  return { me, gates, advance, meet, score, get steered() { return steered; }, get next() { return next; }, get chain() { return chain; } };
}
export type Dive = ReturnType<typeof dive>;
