// The room clock seeds a course. Track 0 is the first reef, 1–9 are deeper waters and
// double-down dives. Each of the hundred Atlas crossings has three tracks of its own.
export const GATES = 18;
export const RESCUE = 3;
export const ATLAS = 10;
export const ROUTES = 100;
export const LEGS = 3;
export const TRACKS = ATLAS + ROUTES * LEGS;
export const gateAt = (i: number) => 4500 + 1450 * i - 23 * i * i;
export const FINISH = gateAt(GATES - 1) + 1800;
export type Diver = { start: number; lane: number; hits: number; forks: number; track?: number; extra?: number[] };

export const region = (track: number) => Math.floor((track - ATLAS) / (10 * LEGS));
export const lengthOf = (track: number) => track < ATLAS ? GATES + 10 * track :
  76 + 6 * region(track) + 6 * ((track - ATLAS) % LEGS);
// A longer course forgives a few more slips, but a smaller share of its rings.
export const spare = (track: number) => track < ATLAS ? 3 + Math.floor(track / 2) : 9 - Math.floor(region(track) / 3);
export const needed = (track: number) => lengthOf(track) - spare(track);
// What a pearl is worth on a course. A skipper who rides along on an easier one earns its rate, not their own.
export const pearlRate = (track: number) => track < ATLAS ? 2 ** Math.min(4, track) : 200 * 2 ** region(track);
// A friend's course moves my own voyage along if it asks at least as many pearls as mine. Track numbers do not
// say that: a crossing's last leg is longer than the first leg of the next.
export const credits = (course: number, own: number) => course === own || needed(course) >= needed(own);

// An invitation leaves a full second to line up before the first pearl the rider needs.
export function joinable(elapsed: number, track: number) {
  return elapsed >= -1000 && elapsed < (track ? 3500 : gateAt(GATES - needed(0)) - 1000);
}

type Rule = 'ring' | 'drift' | 'pulse' | 'switch';
export function course(start: number, track = 0) {
  let seed = start + track * 17401, lane = 0, at = 4500;
  let lanes: number[] = [];
  const ocean = region(track);
  const pace = track < ATLAS ? 1120 - 43 * track : 942 - ocean * 24;
  const pattern = (track - ATLAS) % LEGS;
  return Array.from({ length: lengthOf(track) }, (_, i) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    if (!lanes.length) lanes = [-1, 0, 1];
    const options = lanes.filter(l => l !== lane);
    lane = options[(seed >>> 16) % options.length]!;
    lanes.splice(lanes.indexOf(lane), 1);
    const fork = i % 4 === 3 ? (lane + 2 + (seed >>> 31)) % 3 - 1 : null;
    // The first bars teach the rhythm. Later bars break it with rests, late hits and two-step turns.
    let rule: Rule = 'ring';
    if (i >= 4 && fork === null && track && i % 4 === (seed >>> 8) % 3) {
      const kind = ocean < 0 ? (seed >>> 23) % Math.min(track, 3) :
        (seed % 5 < 3 ? pattern : (seed >>> 20) % 3);
      rule = (['drift', 'pulse', 'switch'] as const)[kind]!;
    }
    const first = (lane + 2 + (seed >>> 31)) % 3 - 1;
    if (!track) at = gateAt(i);
    else if (i) {
      const rush = i % 16 >= 12;
      at += pace + (rush ? -110 : 40) + (seed >>> 19) % 91 + (rule === 'switch' ? 350 : rule === 'pulse' ? 180 : 0);
    }
    return { lane, fork, at, rule, first, window: Math.round(pace * .52) };
  });
}

// Interleave hit and blue masks in 24-bit blocks so the whole ride fits on the game link.
// Keep the original fields for the short course. Never shift a bit past the end of its word.
const BITS = 24;
export function marked(d: Diver, i: number, blue = false) {
  const block = Math.floor(i / BITS);
  const word = block ? d.extra?.[2 * (block - 1) + Number(blue)] ?? 0 : blue ? d.forks : d.hits;
  return !!(word & (1 << (i % BITS)));
}
export function validDive(d: Diver) {
  const track = d.track ?? 0;
  if (!Number.isInteger(track) || track < 0 || track >= TRACKS || d.track === null) return false;
  const n = lengthOf(track), extra = d.extra ?? [];
  if (d.extra === null || !Array.isArray(extra) || extra.length > 2 * (Math.ceil(n / BITS) - 1) || extra.length % 2) return false;
  for (let i = 0; i <= extra.length; i += 2) {
    const h = i ? extra[i - 2]! : d.hits, f = i ? extra[i - 1]! : d.forks;
    if (!Number.isInteger(h) || h < 0 || h >= 2 ** Math.min(BITS, n - i / 2 * BITS)
      || !Number.isInteger(f) || f < 0 || f > h || (f & ~h)) return false;
  }
  return true;
}

export function dive(start: number, now: number, track = 0) {
  const me: Diver = { start, lane: 0, hits: 0, forks: 0, track };
  const gates = course(start, track);
  const finish = gates.at(-1)!.at + 1800;
  const target = needed(track);
  const peers = new Uint8Array(gates.length);
  let next = 0, chain = 0, count = 0, taps = 0, wrong = false;
  while (next < gates.length && gates[next]!.at <= now - start) next++;
  function hit(blue: boolean) {
    const bit = 1 << (next % BITS);
    if (next < BITS) {
      me.hits |= bit;
      if (blue) me.forks |= bit;
    } else {
      const a = me.extra ??= [], k = 2 * (Math.floor(next / BITS) - 1);
      while (a.length <= k) a.push(0, 0);
      a[k]! |= bit;
      if (blue) a[k + 1]! |= bit;
    }
    count++;
    chain++;
  }
  function advance(time: number, lane?: number) {
    if (time < now) return;
    const elapsed = time - start;
    while (next < gates.length && gates[next]!.at <= elapsed) {
      const gate = gates[next]!;
      const pass = gate.rule === 'drift' ? !taps :
        taps === (gate.rule === 'switch' ? 2 : 1) && (me.lane === gate.lane || me.lane === gate.fork);
      if (pass && !wrong) hit(me.lane === gate.fork);
      else chain = 0;
      taps = 0; wrong = false; next++;
    }
    const g = gates[next];
    if (lane !== undefined && g) {
      if (g.rule === 'switch' && !taps && lane !== g.first) wrong = true;
      if (g.rule === 'pulse' && g.at - elapsed > g.window) wrong = true;
      taps++;
      me.lane = lane;
    }
  }
  function meet(friend: Diver) {
    if (friend.start !== start || (friend.track ?? 0) !== track) return;
    let streak = 0;
    for (let i = 0; i < gates.length; i++) {
      if (!marked(friend, i)) { streak = 0; continue; }
      streak++;
      peers[i]! |= marked(friend, i, true) ? (streak >= 4 ? 6 : 2) : 1;
    }
  }
  function score() {
    let together = 0, split = 0, lit = 0, streak = 0, helped = false;
    for (let i = 0; i < next; i++) {
      const own = marked(me, i), blue = marked(me, i, true), other = peers[i]!;
      streak = own ? streak + 1 : 0;
      if (own && other) together++;
      if (gates[i]!.fork === null) continue;
      const pair = (other | (own ? blue ? 2 : 1 : 0)) & 3;
      if (pair === 3 && own) split++;
      if (blue && streak >= 4) helped = true;
      if (pair === 3 || (other & 4) || (blue && streak >= 4)) lit++;
    }
    const beacons = Math.min(RESCUE, lit);
    const bonus = beacons === RESCUE && (split || helped) ? 12 : 0;
    return { count, together, split, beacons, bonus, points: count + together + 3 * split + bonus };
  }
  return { me, gates, track, target, finish, advance, meet, score, get steered() { return taps > 0; },
    get failed() { return next - count > gates.length - target; },
    get next() { return next; }, get chain() { return chain; } };
}
export type Dive = ReturnType<typeof dive>;
