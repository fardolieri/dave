// A HAUL voyage lasts a day. Boat, gear and coins start over with the next one, under another weather, and the skipper
// picks charms on the way. What stays: the logbook, rank, outfits, the Atlas, and the shells the day's notices bring.
// Everything here follows from the day's number, so friends sail the same day without a word sent.
import { bossFish, creature, depthOf, SPECIES, VENTURE_PAY } from './haul';
import type { Sailor } from './haulsave';

// The day turns at four in the morning UTC, when the harbour sleeps.
export const dayOf = (ms: number) => Math.floor((ms - 4 * 3600000) / 86400000);
export const weekday = (day: number) => new Date(day * 86400000).toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' });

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

// `hue`: the colour it lays over the day's sky and sea.
export const WEATHERS: { name: string; about: string; effect: Effect; hue: readonly [number, number, number] }[] = [
  { name: 'Fair winds', about: 'Boats and gear cost a third less.', effect: { cost: .67 }, hue: [.98, 1.03, 1] },
  { name: 'Gold rush', about: 'Golden fish bite four times as often.', effect: { gold: .08 }, hue: [1.14, 1.02, .76] },
  { name: 'Choppy sea', about: 'The needle runs faster. Every catch pays 60% more.', effect: { pace: 1.22, pay: 1.6 }, hue: [.84, .93, .97] },
  { name: 'Glass sea', about: 'One heart less on every line. Every catch pays double.', effect: { hearts: -1, pay: 2 }, hue: [.92, 1.07, 1.12] },
  { name: 'Feeding frenzy', about: 'Fish bite in half the time.', effect: { wait: .5 }, hue: [1.12, .9, .86] },
  { name: 'Small fry', about: 'Common and unusual fish pay five times as much.', effect: { small: 5 }, hue: [.9, 1.1, .88] },
  { name: 'Pearl tide', about: 'Dives pay five times as much.', effect: { dive: 5 }, hue: [1.05, .95, 1.1] },
  { name: 'Day of giants', about: 'Guardians pay four times as much.', effect: { boss: 4 }, hue: [.95, .84, 1.05] },
  { name: 'Treasure tide', about: 'Chests, bottles and wrecks pay five times as much.', effect: { treasure: 5 }, hue: [1.1, .98, .84] },
  { name: 'Far horizon', about: 'Uncharted waters pay four times as much.', effect: { far: 4 }, hue: [1.08, .92, .98] },
  { name: 'Hot streak', about: 'Each catch in a run adds 10%, not 5%.', effect: { heat: .05 }, hue: [1.16, .94, .8] },
  { name: 'Lucky moon', about: 'Rare fish bite far more often.', effect: { luck: 5 }, hue: [.88, .92, 1.14] },
  { name: 'Shark day', about: 'Sharks and rays pay four times as much.', effect: { fins: 4 }, hue: [.86, .98, 1.06] },
  { name: 'Ink night', about: 'Squids and puffers pay four times as much.', effect: { ink: 4 }, hue: [1, .84, 1.08] },
];

// The first twelve are there from the start, the others come with shells. Their places are permanent.
export const CHARMS: { name: string; about: string; effect: Effect }[] = [
  { name: 'Steady hand', about: 'The bright middle of the zone is almost twice as wide', effect: { sweet: 1.8 } },
  { name: 'Spare heart', about: 'One more heart on every line', effect: { hearts: 1 } },
  { name: 'Snowball', about: 'Each catch in a run adds 5% more', effect: { heat: .05 } },
  { name: 'Midas hook', about: 'Golden fish bite three times as often', effect: { gold: .055 } },
  { name: 'Breadcrumbs', about: 'Common and unusual fish pay four times as much', effect: { small: 4 } },
  { name: 'Daredevil', about: 'A fish landed in the last 3 seconds pays triple', effect: { close: 3 } },
  { name: 'Show-off', about: 'A perfect last pull pays double', effect: { finish: 2 } },
  { name: 'Pearl diver', about: 'Dives pay four times as much', effect: { dive: 4 } },
  { name: 'Big game', about: 'Guardians pay three times as much', effect: { boss: 3 } },
  { name: 'Chum', about: 'Fish bite almost twice as fast', effect: { wait: .6 } },
  { name: 'Haggler', about: 'Boats and gear cost a third less', effect: { cost: .67 } },
  { name: 'Wide nets', about: 'Nets earn five times as much', effect: { nets: 5 } },
  { name: 'Goldsmith', about: 'Golden fish pay three times as much', effect: { gilt: 3 } },
  { name: 'Compass', about: 'Uncharted waters pay four times as much', effect: { far: 4 } },
  { name: 'Magpie', about: 'Chests, bottles and wrecks pay six times as much', effect: { treasure: 6 } },
  { name: 'Loaded dice', about: 'Every catch pays double, on one heart less', effect: { hearts: -1, pay: 2 } },
  { name: 'Slow water', about: 'The needle runs a fifth slower', effect: { pace: .8 } },
  { name: 'Lucky feather', about: 'Rare fish bite far more often', effect: { luck: 5 } },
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
  ['land', 80, 'Land 80 fish'], ['gold', 8, 'Land 8 golden fish'], ['perfect', 40, 'Finish 40 lines with a perfect pull'],
  ['run', 20, 'Land 20 fish in a row'], ['dive', 7, 'Finish 7 dives'], ['boss', 5, 'Land 5 guardians'],
  ['far', 8, 'Land 8 fish in uncharted waters or the Atlas'], ['close', 3, 'Land 3 fish in the last 3 seconds'],
  ['rare', 35, 'Land 35 rare fish or better'], ['epic', 12, 'Land 12 epic fish or better'],
  ['haul', 2000000, 'Haul 2,000,000 coins'], ['gear', 18, 'Buy 18 upgrades'],
] as const;
const ALWAYS = [['home', 1, `Land the ${SPECIES[HOME][0]}`], ['crew', 1, 'Raise a wreck or dive with a friend']] as const;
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
export const KEEPSAKES: { at: number; name: string; about: string; charm?: number; perk?: 'again' | 'purse' | 'fourth' | 'second' }[] = [
  { at: 2, name: CHARMS[12]!.name, about: 'A new charm', charm: 12 },
  { at: 5, name: 'Second look', about: 'Deal new charms once for each pick', perk: 'again' },
  { at: 9, name: CHARMS[13]!.name, about: 'A new charm', charm: 13 },
  { at: 14, name: 'Morning purse', about: `Every voyage starts with 250 coins`, perk: 'purse' },
  { at: 20, name: CHARMS[14]!.name, about: 'A new charm', charm: 14 },
  { at: 27, name: CHARMS[15]!.name, about: 'A new charm', charm: 15 },
  { at: 35, name: 'Fourth card', about: 'Choose from four charms', perk: 'fourth' },
  { at: 44, name: CHARMS[16]!.name, about: 'A new charm', charm: 16 },
  { at: 54, name: 'Early bird', about: 'One more charm every morning', perk: 'second' },
  { at: 65, name: CHARMS[17]!.name, about: 'A new charm', charm: 17 },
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
