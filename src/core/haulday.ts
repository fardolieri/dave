// A HAUL voyage lasts a day. Boat, gear and coins start over with the next one, under another weather, and the skipper
// picks charms on the way. What stays: the logbook, rank, outfits, the Atlas, and the shells the day's notices bring.
// Everything here follows from the day's number, so friends sail the same day without a word sent.
import { bossFish, creature, depthOf, SPECIES, VENTURE_PAY } from './haul';
import type { Sailor } from './haulsave';

// The day turns at four in the morning UTC, when the harbour sleeps.
export const dayOf = (ms: number) => Math.floor((ms - 4 * 3600000) / 86400000);

// What a weather or a charm changes. The first line is added up, everything else multiplied.
const ADDED = { hearts: 0, luck: 0, gold: 0, heat: 0 };
const TIMES = {
  // The needle's speed (never a guardian's: its storm runs on every screen), the bright middle of the zone, and the
  // time until a fish bites.
  pace: 1, sweet: 1, wait: 1,
  // Coins: every catch, common and unusual fish, chests and wrecks and bottles, guardians, golden fish, a perfect last
  // pull, a landing in the last three seconds, uncharted waters, sharks and rays, squids and puffers, dives, nets.
  pay: 1, small: 1, treasure: 1, boss: 1, gilt: 1, finish: 1, close: 1, far: 1, fins: 1, ink: 1, dive: 1, nets: 1,
  // What boats and gear cost.
  cost: 1,
};
export type Powers = typeof ADDED & typeof TIMES;
type Effect = Partial<Powers>;

// `about` is all the game says of it, so no more than a few words. `hue`: the colour it lays over the day's sky and sea.
export const WEATHERS: { name: string; about: string; effect: Effect; hue: readonly [number, number, number] }[] = [
  { name: 'Fair winds', about: 'Boats and gear −33%', effect: { cost: .67 }, hue: [.98, 1.03, 1] },
  { name: 'Gold rush', about: 'Golden fish ×4', effect: { gold: .08 }, hue: [1.14, 1.02, .76] },
  { name: 'Choppy sea', about: 'Fast needle, pay ×1.6', effect: { pace: 1.22, pay: 1.6 }, hue: [.84, .93, .97] },
  { name: 'Glass sea', about: '−1 ♥, pay ×2', effect: { hearts: -1, pay: 2 }, hue: [.92, 1.07, 1.12] },
  { name: 'Feeding frenzy', about: 'Fast bites', effect: { wait: .5 }, hue: [1.12, .9, .86] },
  { name: 'Small fry', about: 'Small fish pay ×5', effect: { small: 5 }, hue: [.9, 1.1, .88] },
  { name: 'Pearl tide', about: 'Dives pay ×5', effect: { dive: 5 }, hue: [1.05, .95, 1.1] },
  { name: 'Day of giants', about: 'Guardians pay ×4', effect: { boss: 4 }, hue: [.95, .84, 1.05] },
  { name: 'Treasure tide', about: 'Treasure pays ×5', effect: { treasure: 5 }, hue: [1.1, .98, .84] },
  { name: 'Far horizon', about: 'Far waters pay ×4', effect: { far: 4 }, hue: [1.08, .92, .98] },
  { name: 'Hot streak', about: 'Run bonus ×2', effect: { heat: .05 }, hue: [1.16, .94, .8] },
  { name: 'Lucky moon', about: 'Rarer fish', effect: { luck: 5 }, hue: [.88, .92, 1.14] },
  { name: 'Shark day', about: 'Sharks and rays pay ×4', effect: { fins: 4 }, hue: [.86, .98, 1.06] },
  { name: 'Ink night', about: 'Squids and puffers pay ×4', effect: { ink: 4 }, hue: [1, .84, 1.08] },
];

// The first twelve are there from the start, the others come with shells. Their places are permanent.
export const CHARMS: { name: string; about: string; effect: Effect }[] = [
  { name: 'Steady hand', about: 'Wider gold zone', effect: { sweet: 1.8 } },
  { name: 'Spare heart', about: '+1 ♥', effect: { hearts: 1 } },
  { name: 'Snowball', about: 'Run bonus ×2', effect: { heat: .05 } },
  { name: 'Midas hook', about: 'Golden fish ×3', effect: { gold: .055 } },
  { name: 'Breadcrumbs', about: 'Small fish pay ×4', effect: { small: 4 } },
  { name: 'Daredevil', about: 'Last 3 s pay ×3', effect: { close: 3 } },
  { name: 'Show-off', about: 'Perfect finish ×2', effect: { finish: 2 } },
  { name: 'Pearl diver', about: 'Dives pay ×4', effect: { dive: 4 } },
  { name: 'Big game', about: 'Guardians pay ×3', effect: { boss: 3 } },
  { name: 'Chum', about: 'Fast bites', effect: { wait: .6 } },
  { name: 'Haggler', about: 'Boats and gear −33%', effect: { cost: .67 } },
  { name: 'Wide nets', about: 'Nets ×5', effect: { nets: 5 } },
  { name: 'Goldsmith', about: 'Golden fish pay ×3', effect: { gilt: 3 } },
  { name: 'Compass', about: 'Far waters pay ×4', effect: { far: 4 } },
  { name: 'Magpie', about: 'Treasure pays ×6', effect: { treasure: 6 } },
  { name: 'Loaded dice', about: 'Pay ×2, −1 ♥', effect: { hearts: -1, pay: 2 } },
  { name: 'Slow water', about: 'Slow needle', effect: { pace: .8 } },
  { name: 'Lucky feather', about: 'Rarer fish', effect: { luck: 5 } },
];
const OPEN = 12;

export function powers(day: number, charms: readonly number[]): Powers {
  const p: Powers = { ...ADDED, ...TIMES };
  for (const { effect } of [weatherOf(day), ...charms.flatMap(i => CHARMS[i] ?? [])]) {
    for (const [name, by] of Object.entries(effect) as [keyof Powers, number][]) p[name] = name in ADDED ? p[name] + by : p[name] * by;
  }
  return p;
}
// The slips a line takes, the one that snaps it included. Out of its depth it has one heart less from the start.
export const hearts = (p: Powers, brittle: boolean) => Math.max(1, (brittle ? 1 : 2) + p.hearts);

// What the day makes of a catch, on top of what the fish is worth.
export function worth(p: Powers, { id, gold }: { id: number; gold: boolean }, { perfect = false, close = false, far = false } = {}) {
  const kind = SPECIES[id]![1], boss = bossFish(id), wreck = depthOf(id) === 5;
  return p.pay * (gold ? p.gilt : 1) * (perfect ? p.finish : 1) * (close ? p.close : 1) * (far ? VENTURE_PAY * p.far : 1)
    * (boss ? p.boss : 1) * (!creature(id) ? p.treasure : 1) * (!boss && !wreck && id % 5 < 2 ? p.small : 1)
    * (kind === 'shark' || kind === 'ray' ? p.fins : 1) * (kind === 'squid' || kind === 'puff' ? p.ink : 1);
}

function shuffled<T>(list: readonly T[], seed: number): T[] {
  const out = [...list];
  for (let i = out.length - 1, h = seed; i > 0; i--) {
    h = Math.imul(h ^ h >>> 15, 0x2c1b3c6d) + 0x6d2b79f5 | 0;
    const j = ((h ^ h >>> 13) >>> 0) % (i + 1);
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

// Every weather comes round once in as many days, in another order each time and never twice running.
export function weatherOf(day: number) {
  const n = WEATHERS.length, round = Math.floor(day / n), order = shuffled(WEATHERS, round * 7919 + 17);
  // The last of the round before must not open this one. Trading places with the second leaves this round's last alone.
  if (order[0] === shuffled(WEATHERS, (round - 1) * 7919 + 17).at(-1)) order.splice(0, 2, order[1]!, order[0]!);
  return order[day - round * n]!;
}

// The day's five notices, a shell for each. Three change with the day, the last two are always up: the guardian of the
// deepest home water is the end of a voyage.
export const HOME = 34;
const NOTICES = [
  ['land', 80, '80 fish'], ['gold', 8, '8 golden fish'], ['perfect', 40, '40 perfect finishes'],
  ['run', 20, '20 in a row'], ['dive', 7, '7 dives'], ['boss', 5, '5 guardians'],
  ['far', 8, 'Far waters or Atlas'], ['close', 3, '3 close calls'],
  ['rare', 35, '35 rare fish'], ['epic', 12, '12 epic fish'],
  ['haul', 2000000, '2M coins'], ['gear', 18, '18 upgrades'],
] as const;
const ALWAYS = [['home', 1, SPECIES[HOME][0]], ['crew', 1, 'Team up']] as const;
export type Deed = (typeof NOTICES)[number][0] | (typeof ALWAYS)[number][0];
export const notices = (day: number) => [...shuffled(NOTICES, day * 104729 + 5).slice(0, 3), ...ALWAYS]
  .map(([deed, goal, text]) => ({ deed: deed as Deed, goal: goal as number, text: text as string }));

// Count a deed. Returns the notices it finished, each worth a shell. A run and the day's haul are told as they stand.
export function tally(s: Sailor, deed: Deed, n = 1): string[] {
  return notices(s.day).flatMap((notice, i) => {
    if (notice.deed !== deed) return [];
    const before = s.done[i] ?? 0;
    s.done[i] = Math.min(notice.goal, deed === 'run' || deed === 'haul' ? Math.max(before, n) : before + n);
    if (before >= notice.goal || s.done[i]! < notice.goal) return [];
    s.shells++;
    return [notice.text];
  });
}
export const shellsToday = (s: Sailor) => notices(s.day).filter((n, i) => (s.done[i] ?? 0) >= n.goal).length;

// What shells bring for good, by how many the skipper has. They are never spent.
export const KEEPSAKES: { at: number; name: string; charm?: number; perk?: 'again' | 'purse' | 'fourth' | 'second' }[] = [
  { at: 2, name: CHARMS[12]!.name, charm: 12 },
  { at: 5, name: 'Deal again', perk: 'again' },
  { at: 9, name: CHARMS[13]!.name, charm: 13 },
  { at: 14, name: '250 coins a day', perk: 'purse' },
  { at: 20, name: CHARMS[14]!.name, charm: 14 },
  { at: 27, name: CHARMS[15]!.name, charm: 15 },
  { at: 35, name: 'Fourth card', perk: 'fourth' },
  { at: 44, name: CHARMS[16]!.name, charm: 16 },
  { at: 54, name: 'Second charm', perk: 'second' },
  { at: 65, name: CHARMS[17]!.name, charm: 17 },
];
export const PURSE = 250;
export const keeps = (shells: number, perk: NonNullable<(typeof KEEPSAKES)[number]['perk']>) =>
  KEEPSAKES.some(k => k.perk === perk && shells >= k.at);

// A charm for the morning and one for every boat after it.
export const due = (s: Sailor) => Math.max(0, 1 + s.hull + Number(keeps(s.shells, 'second')) - s.charms.length);
// The last boat has no uncharted waters left to be paid for.
const useful = (s: Sailor, i: number) => !!CHARMS[i] && !s.charms.includes(i) && !(s.hull === 4 && CHARMS[i].effect.far);
// Friends who picked alike are dealt alike.
function deal(s: Sailor, without: number[]) {
  const pool = CHARMS.map((_, i) => i).filter(i => useful(s, i) && !without.includes(i)
    && (i < OPEN || KEEPSAKES.some(k => k.charm === i && s.shells >= k.at)));
  return shuffled(pool, s.day * 32 + 2 * s.charms.length + Number(s.dealt)).slice(0, keeps(s.shells, 'fourth') ? 4 : 3);
}
// The cards on the table for the next pick. Once dealt they lie there until one is taken, whatever a shell unlocks
// in the meantime. Only a card the last boat has no use for is swapped.
export function offer(s: Sailor): number[] {
  if (!due(s)) return [];
  const good = s.cards.filter(i => useful(s, i));
  s.cards = [...good, ...deal(s, good)].slice(0, s.cards.length || 4);
  return s.cards;
}
export function take(s: Sailor, charm: number): boolean {
  if (!offer(s).includes(charm)) return false;
  s.charms.push(charm);
  s.cards = [];
  s.dealt = false;
  return true;
}
export function dealAgain(s: Sailor): boolean {
  if (s.dealt || !due(s) || !keeps(s.shells, 'again')) return false;
  const first = offer(s);
  s.dealt = true;
  s.cards = deal(s, first);
  return true;
}

// The morning: yesterday goes into the log, and a new dinghy lies at the pier.
export function setOut(s: Sailor, day: number) {
  if (s.day) s.log = [...s.log, { day: s.day, haul: s.haul, hull: s.hull, shells: shellsToday(s) }].slice(-60);
  Object.assign(s, { day, coins: keeps(s.shells, 'purse') ? PURSE : 0, hull: 0, net: 0, reel: 0, luck: 0, paid: 0,
    haul: 0, today: [], charms: [], cards: [], dealt: false, done: [], heard: [] } satisfies Partial<Sailor>);
}

// What a friend hauled today, remembered after they have left.
export function hear(s: Sailor, who: string, name: string, f: { day: number; haul: number }, hull: number): boolean {
  if (f.day !== s.day) return false;
  const old = s.heard.find(h => h.who === who);
  if (old && old.haul === f.haul && old.hull === hull && old.name === name) return false;
  s.heard = [...s.heard.filter(h => h !== old), { who, name: name.slice(0, 40), haul: f.haul, hull }].slice(-12);
  return true;
}
