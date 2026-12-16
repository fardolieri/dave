// The course is a function of its start on the room clock. Peers need only send their lane and a bit per pearl.
export const GATES = 18;
export const gateAt = (i: number) => 4500 + 1450 * i - 23 * i * i;
export const FINISH = gateAt(GATES - 1) + 1800;
export type Diver = { start: number; lane: number; hits: number; seq: number };

export function course(start: number) {
  let seed = start, lane = 0;
  return Array.from({ length: GATES }, (_, i) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    lane = (lane + (seed >>> 31) + 2) % 3 - 1;
    return { lane, at: gateAt(i) };
  });
}
export function pearls(mask: number) {
  let n = 0;
  for (let m = mask; m; m &= m - 1) n++;
  return n;
}

export function dive(start: number, now: number) {
  const me: Diver = { start, lane: 0, hits: 0, seq: 0 };
  const gates = course(start);
  let next = 0, chain = 0, sync = 0, steered = false;
  while (next < GATES && gates[next]!.at <= now - start) next++;
  function advance(time: number, lane?: number) {
    // A turn never catches a gate that already passed, even between animation frames.
    while (next < GATES && gates[next]!.at <= time - start) {
      if (steered && me.lane === gates[next]!.lane) {
        me.hits |= 1 << next;
        chain++;
      } else chain = 0;
      steered = false;
      next++;
      me.seq++;
    }
    if (lane !== undefined) { steered = true; me.lane = lane; me.seq++; }
  }
  function meet(friend: Diver) {
    if (friend.start === start) sync |= friend.hits;
  }
  function score() {
    const count = pearls(me.hits), together = pearls(me.hits & sync);
    return { count, together, points: count + together };
  }
  return { me, gates, advance, meet, score, get next() { return next; }, get chain() { return chain; } };
}
export type Dive = ReturnType<typeof dive>;
