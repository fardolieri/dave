// The shark with the toothache: every ten minutes a huge one comes up in everyone's harbour, opens wide, and everybody may
// pull its teeth. Each is worth more than the one before. But one of them is sore: whoever pulls that is bitten, loses
// whatever they pulled, and the shark is gone. Whoever stopped in time keeps theirs. With only the sore one left it is cured,
// and everything pulled is worth double.
import { VISIT, visitAt } from './hauldrift';
import { common } from './haul';
import { isWho } from './rounds';

export const TEETH = 8;
// In seconds of its visit: when it breaks the water, when its mouth is open, and when it shuts it for good. How long a tooth is tugged at before it is
// out, or the shark snaps. How long after the end the last word from a friend can take. And how long a bite is worn.
export const RISES = 1.8, OPENS = 3.2, SHUTS = 24, TUG = .6, GRACE = 1, PLASTER = 240;
const GROWS = 1.7;

// Every tooth that was pulled, by whom, and when, in the room's ms.
export type Mouth = Map<number, { by: string; at: number }>;
// What a boat knows of the mouth on visit `n`, whoever's pulls those were: so whoever comes later sees the teeth of a friend who
// has left as pulled, too.
export type Teeth = { n: number; pulls: [tooth: number, at: number, by: string][] };

export function sharkAt(age: number) {
  const visit = visitAt(age);
  return visit?.who === 'shark' ? { n: visit.n, since: visit.across * VISIT } : null;
}
// Which tooth is sore on visit `n` to the room that opened at `start`: the same for everybody, and not to be guessed.
export function soreTooth(start: number, n: number) {
  let x = Math.imul(start ^ Math.imul(n, 0x9e3779b1), 0x85ebca6b);
  x = Math.imul(x ^ x >>> 13, 0xc2b2ae35);
  return ((x ^ x >>> 16) >>> 0) % TEETH;
}

// Of two who pulled the same tooth, the first has it.
export function hear(mouth: Mouth, teeth: Teeth | undefined, n: number) {
  if (teeth?.n === n) for (const [tooth, at, by] of teeth.pulls) {
    const had = mouth.get(tooth);
    if (!had || at < had.at || at === had.at && by < had.by) mouth.set(tooth, { by, at });
  }
}
export const tell = (mouth: Mouth, n: number): Teeth => ({ n, pulls: [...mouth].map(([tooth, { by, at }]) => [tooth, at, by]) });

// What came of it: the pulls in their order, each with its share of a common catch of its owner's water, and how it ended, if it has:
// with a snap at `by`, or cured by them. Until the end the sore tooth is pulled like any other, and so is one that is still held as it
// ends: those stay in, and are worth nothing.
export function treated(mouth: Mouth, sore: number) {
  const out: { tooth: number; by: string; at: number; worth: number }[] = [];
  let end: { snap: boolean; by: string; at: number } | null = null, safe = 0;
  for (const pull of [...mouth].map(([tooth, pull]) => ({ tooth, ...pull })).sort((a, b) => a.at - b.at || a.tooth - b.tooth)) {
    if (end && pull.at >= end.at) break;
    const loose: boolean = !end && pull.tooth !== sore;
    out.push({ ...pull, worth: loose ? .5 * GROWS ** safe++ : 0 });
    if (!end && (!loose || safe === TEETH - 1)) end = { snap: !loose, by: pull.by, at: pull.at + 1000 * TUG };
  }
  return { out, end };
}
export type Treated = ReturnType<typeof treated>;

// For how many seconds it has had enough, less than 0 before that: from its end, or once nobody has pulled for too long. A few
// seconds later it is under water again.
export const enough = ({ since, end }: { since: number } & Treated, now: number) => end ? (now - end.at) / 1000 : since - SHUTS;
export const LEAVES = 3.3;

// The coins `by` holds at `now`, all of them on the line until it ends.
export function holding({ out, end }: Treated, by: string, depth: number, now: number) {
  const over = end && now >= end.at;
  if (over && end.snap && end.by === by) return 0;
  const sum = out.reduce((n, pull) => pull.by === by && now >= pull.at + 1000 * TUG ? n + pull.worth : n, 0);
  return Math.ceil(common(depth) * sum * (over && !end.snap ? 2 : 1));
}
// Whether everybody can be paid: it has ended, or it shut its mouth, and a friend's last pull has had the time to get here.
export const settled = ({ end }: Treated, since: number, now: number) => since >= SHUTS + GRACE || !!end && now >= end.at + 1000 * GRACE;

// When my next pull is, in the room's ms. Null: not that one, or not now.
export function pull(mouth: Mouth, by: string, tooth: number, age: number, sore: number) {
  const it = sharkAt(age), now = Math.round(1000 * age), { end } = treated(mouth, sore);
  if (!it || it.since < OPENS || it.since >= SHUTS - TUG || mouth.has(tooth) || end && now >= end.at) return null;
  return [...mouth.values()].some(pull => pull.by === by && Math.abs(now - pull.at) < 1000 * TUG) ? null : now;
}

const count = (n: unknown): n is number => Number.isSafeInteger(n) && (n as number) >= 0;
export function isTeeth(t: unknown): t is Teeth {
  const { n, pulls } = (t ?? {}) as Partial<Teeth>;
  return count(n) && Array.isArray(pulls) && pulls.length <= TEETH && pulls.every(p => Array.isArray(p) && count(p[0]) && p[0] < TEETH && count(p[1]) && isWho(p[2]));
}
export const plastered = (bitten: number | undefined, now: number) => bitten !== undefined && now >= bitten && now < bitten + 1000 * PLASTER;
