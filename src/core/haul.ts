// HAUL. The sea keeps the Room's time. Each skipper keeps their own boat and the fish they have seen.
import type { Skipper } from './haulsave';
import { atlasFish, FIRST, SEAS, TITANS } from './haulatlas';
import { validDive, type Diver } from './hauldive';
import type { Entry } from './haulderby';
import { isPile, type Pile } from './hauldrift';
import { isChick, type Chick } from './haulchick';
import { isCoat, isFling, type Coat, type Fling } from './haulpaint';
import { isGig, type Gig } from './haultune';
import { isBow, type Bow } from './haulemperor';
import { isTeeth, type Teeth } from './haulshark';
import { isCape, isGrab, isWhacks, type Grab, type Whacks } from './haulhero';
import { isBall, type Ball } from './haulball';
import { isGnome, type Gnome } from './haulgnome';
import { isBomb, type Bomb } from './haulbomb';
import { isClaim, type Claim } from './haulstone';
import { isTree, type Tree } from './haultree';
import { areSpotted, isShove, type Shove, type Spotted } from './haulshove';
import { isLeap, type Leap } from './haulwave';
import { isHaunt, type Haunt } from './haulghost';
import { BOAT, WHOLE_ATLAS, type Show } from './haulshow';
import { isWho } from './rounds';

export const WATERS = ['Sunlit Shoals', 'Kelp Forest', 'Glacier Bay', 'Ember Rift', 'Midnight Trench', 'Crew salvage', 'Guardians', ...SEAS.map(s => s[0]), 'Titans', 'Titans'];
export const BOATS = ['Dinghy', 'Cutter', 'Trawler', 'Icebreaker', 'Leviathan'];
// Priced for one day (core/haulday.ts): a boat costs well more than the guardian before it pays, so the climb from the
// dinghy to the Leviathan takes a good angler about half an hour.
export const GEAR = {
  hull: { name: 'Boat', cost: [600, 13000, 190000, 2000000] },
  net: { name: 'Nets', cost: [50, 250, 1500, 9000, 50000, 250000, 1000000, 4000000] },
  reel: { name: 'Reel', cost: [100, 900, 8000, 70000, 600000, 5000000] },
  luck: { name: 'Lure', cost: [150, 1400, 12000, 100000, 900000, 8000000] },
};
export type Gear = keyof typeof GEAR;
export const income = (s: Skipper) => [0, 10, 40, 200, 1200, 6000, 25000, 80000, 250000][s.net]!;
export const zoneWidth = (s: Skipper, boosted = false) => 0.31 + 0.024 * s.reel + (boosted ? 0.14 : 0);

// Gold, gifts, coin income and an old logbook cannot buy the right to sail: the next hull asks for this voyage's catches.
export function chart(s: Skipper) {
  const found = new Set(s.today.filter(id => depthOf(id) === s.hull)).size;
  const need = [2, 3, 3, 4, 0][s.hull]!;
  const guardian = s.today.includes(30 + s.hull);
  return { found, need, guardian, ready: found >= need && guardian };
}

// Pay whole ten-second ticks. The hold fills after two hours away. Save the cursor with the payout so leaving
// between ticks loses nothing, and settle at the old rate before fitting a new net. `times`: what the day and a charm
// make of the nets (core/haulday.ts).
export function collect(s: Skipper, now: number, times = 1): number {
  if (!s.paid || now < s.paid) s.paid = now;
  const ticks = Math.floor((now - s.paid) / 10000);
  s.paid += ticks * 10000;
  const pay = Math.floor(Math.min(720, ticks) * income(s) * times / 6);
  s.coins += pay;
  return pay;
}

// What the next one costs, undefined past the last.
export function price(s: Skipper, part: Gear, times = 1): number | undefined {
  const cost = GEAR[part].cost[s[part]];
  return cost === undefined ? undefined : Math.ceil(cost * times);
}
export function buy(s: Skipper, part: Gear, now: number, { cost: times = 1, nets = 1 } = {}): boolean {
  collect(s, now, nets);
  if (part === 'hull' && !chart(s).ready) return false;
  const cost = price(s, part, times);
  if (cost === undefined || cost > s.coins) return false;
  s.coins -= cost;
  s[part]++;
  return true;
}

// In each stretch of water, from the everyday to the once in a blue moon. Weight in tenths of a kilo.
export const SPECIES = [
  ['Tangerine tang', 'stripe', 0xff7438, 8], ['Mint mackerel', 'fish', 0x49d5b9, 21],
  ['Balloon puffer', 'puff', 0xffcc45, 37], ['Royal ray', 'ray', 0x8364ed, 175], ['Bottle of starlight', 'bottle', 0x53fff9, 12],
  ['Ribbon wrasse', 'stripe', 0x59d989, 26], ['Sugar squid', 'squid', 0xff8397, 45],
  ['Lantern turtle', 'turtle', 0x8bcf45, 260], ['Kelp crown', 'chest', 0xffaa34, 97], ['Emerald shark', 'shark', 0x15dfae, 1130],
  ['Frostfin', 'fish', 0x4bddff, 71], ['Snowball', 'puff', 0xf6faff, 88],
  ['Aurora skate', 'ray', 0xf08eff, 690], ['Narwhal', 'whale', 0xb8deff, 9200], ['Frozen time', 'bottle', 0x93bdff, 41],
  ['Magma grouper', 'stripe', 0xe84528, 196], ['Hot potato', 'puff', 0xff9023, 104],
  ['Furnace shark', 'shark', 0xb04556, 2540], ['Caldera turtle', 'turtle', 0xff5523, 6210], ['Molten vault', 'chest', 0xffdb51, 4700],
  ['Blue ember', 'fish', 0x4276ff, 374], ['Ghost ray', 'ray', 0x96fff2, 1840],
  ['Violet veil', 'squid', 0x9655ff, 1260], ['Void shark', 'shark', 0x544897, 12370], ['Moon eater', 'whale', 0x8179fd, 449030],
  ['The gilded wreck', 'ship', 0xffb03e, 241900], ['Old Eight Arms', 'squid', 0xff5578, 93300],
  ['The wandering island', 'turtle', 0x58bd8e, 853000], ['The lost liner', 'ship', 0xff503e, 8051000], ['The last sky whale', 'whale', 0x5ea2ff, 1184300],
  ['Dawn phoenix', 'phoenix', 0xff753d, 1530], ['Garden drake', 'dragon', 0x17c687, 9320],
  ['Polar crown', 'crown', 0x97eaff, 33540], ['Solar wyrm', 'dragon', 0xfe4834, 104500],
  ['Eclipse phoenix', 'phoenix', 0xa579ff, 1832000],
  ...atlasFish,
] as const;
export const bossFish = (id: number) => (id >= 30 && id < FIRST) || id >= TITANS;
export type Prize = { id: number; weight: number; gold: boolean };
// The catches worth a fuss: counted up on the banner, and danced to on every screen that sees them land.
export const jackpot = (p: { id: number; gold: boolean }) => p.gold || bossFish(p.id) || p.id % 5 >= 2;

// What a skipper can wear, in the order it is earned: two from the start, one more with every boat ever sailed (`top`),
// and the last for the whole Atlas. Before anyone chooses, their key picks one of the first two.
export const OUTFITS = ['Sou’wester', 'Party hat', 'Captain', 'Disco', 'Diva', 'Royal', 'Legend'];
export const wardrobe = (top: number, atlasDone: boolean) => 2 + top + (atlasDone && top === 4 ? 1 : 0);
export function outfitOf(key: string, choice: number | null | undefined, open = OUTFITS.length) {
  if (choice !== null && choice !== undefined && choice < open) return choice;
  let sum = 0;
  for (let i = 0; i < key.length; i++) sum += key.charCodeAt(i);
  return sum % 2;
}
export function creature(id: number) {
  const species = SPECIES[id];
  return !!species && !['ship', 'bottle', 'chest'].includes(species[1]);
}

export function companion(s: Skipper, choice: number | null) {
  const available = (id: number) => creature(id) && (!!s.best[id] || s.shared.includes(id));
  if (choice !== null) return available(choice) ? choice : -1;
  return SPECIES.findIndex((_, id) => available(id));
}
export const RARITY = ['Common', 'Unusual', 'Rare', 'Epic', 'Mythic'];
export const depthOf = (id: number) => Math.floor(id / 5);

export function hook(depth: number, luck: number, random: () => number, gold = 0): Prize {
  const roll = random() ** (1 + luck * 0.12);
  const id = depth * 5 + (roll < 0.018 ? 4 : roll < 0.085 ? 3 : roll < 0.25 ? 2 : roll < 0.54 ? 1 : 0);
  return { id, weight: Math.ceil(SPECIES[id]![3] * (0.55 + random() ** 2 * 1.65)), gold: random() < 0.025 + luck * 0.008 + gold };
}

// Now and then a fish is swallowed at the last pull by a bigger one of its water, and the fight starts over with that:
// no boss, no treasure, and nothing where there is nothing bigger alive. That one can be swallowed in its turn. What is
// inside comes aboard with it, and the gold is the bigger one's now.
export const GULP = 1 / 12;
export function swallower({ id, gold }: Prize, random: () => number): Prize | null {
  if (bossFish(id) || depthOf(id) === 5 || !creature(id) || random() >= GULP) return null;
  const bigger = [1, 2, 3, 4].map(n => id + n).filter(n => depthOf(n) === depthOf(id) && n % 5 >= 2 && creature(n));
  if (!bigger.length) return null;
  const roll = random(), next = bigger[Math.min(bigger.length - 1, roll < .8 ? 0 : roll < .97 ? 1 : 2)]!;
  return { id: next, weight: Math.ceil(SPECIES[next]![3] * (.8 + random() ** 2 * 1.4)), gold };
}

// Whether that fight is on, at so many seconds of the room's clock. A boat whose page sleeps keeps its line out for
// longer, and its friends are told no more than a fight's worth of it.
export const gulping = ({ gulped }: { gulped?: number }, now: number) =>
  gulped !== undefined && now >= gulped / 1000 - 3 && now < gulped / 1000 + FIGHT;

// A skipper can venture one water beyond what the boat is built for (-1: there is none, the Atlas lies beyond the
// last). Out there the line has no second chance, and a fish pays half of what it does for a boat that belongs there:
// half again as much as the same fish at home, so the boat is still worth buying.
export const beyond = (hull: number) => hull < 4 ? hull + 1 : -1;
export const VENTURE_PAY = .5;

// What the plainest fish of a water is worth: three times as much with every boat, and from 4,500 in the Atlas.
export const common = (depth: number) => depth >= 7 ? 4500 * 2.2 ** (depth - 7) : 12 * 3 ** depth;
export function land(s: Skipper, prize: Prize, perfect: boolean, multiplier = 1): number {
  const { id, weight, gold } = prize;
  const depth = depthOf(id);
  const base = id >= TITANS ? 150000 * 2.2 ** (id - TITANS) :
    depth === 6 ? 850 * 4 ** (id % 5) : depth === 5 ? 80 * 3 ** s.hull :
    common(depth) * [1, 1.5, 6, 25, 150][id % 5]!;
  const pay = Math.round(base * multiplier * (perfect ? 1.5 : 1) * (gold ? 4 : 1) * (0.7 + 0.3 * weight / SPECIES[id]![3]));
  s.coins += pay;
  s.landed++;
  s.best[id] = Math.max(s.best[id] ?? 0, weight);
  if (!s.today.includes(id)) s.today.push(id);
  if (gold && !s.gold.includes(id)) s.gold.push(id);
  return pay;
}

// A run: catches with no fish lost between them. Every catch already in it adds a twentieth to the next one's pay,
// up to half as much again from the tenth. A run that reaches four, nine, fourteen… has earned a golden cast, its
// fifth, tenth, fifteenth. A lost fish ends the run. A wreck raised with the crew is no catch of one's own: it
// neither counts nor ends a run, and is paid as ever.
export const HOT = 10;
export const heat = (run: number, step = .05) => 1 + step * Math.min(HOT, Math.max(0, run));
export const gilds = (run: number) => run % 5 === 4;

// A fish gets away 15 s after the bite. The last five of them, and a line that has strained once, are the fight's
// danger: `level` says how near the fish is to getting away, from 0 to 1, and `beats` how many heartbeats the fight
// has had by now, a second apart at first and then ever closer. A fish landed in its last three seconds is a close call.
export const FIGHT = 15, DREAD = 5;
const BEATS = [5, 4, 3, 2.3, 1.7, 1.2, .8, .45, .15];
export function dread(since: number, strained: boolean): { level: number; beats: number } {
  if (since < 0) return { level: 0, beats: 0 };
  const left = FIGHT - since;
  const level = Math.max(strained ? .35 : 0, Math.min(1, (DREAD - left) / DREAD));
  return { level: Math.round(level * 100) / 100, beats: BEATS.filter(at => left <= at).length };
}
export const closeCall = (since: number) => since >= FIGHT - 3;

// A skipper's rank with the harbour, by fish landed. Every rank comes with a chest worth so many of the plainest
// fish of the waters it is reached in (`depth`: 0 to 4 by boat, 7 and up in the Atlas), so it is a prize in any
// sea. Past the last rank every 200 fish add a star, with a chest as large as the last. Nothing of it is saved:
// the fish landed say it all, so a rank held before ranks were is held without its chest.
export const RANKS = ['Deckhand', 'Angler', 'Bosun', 'Mate', 'Skipper', 'Captain', 'Commodore', 'Admiral', 'Sea legend'];
const RANK_AT = [0, 10, 25, 50, 100, 175, 275, 400, 600], CHEST = [0, 15, 20, 25, 30, 40, 50, 60, 80];
export const STAR = 200;
export const rankName = (rank: number) => rank < RANKS.length ? RANKS[Math.max(0, rank)]! : `${RANKS.at(-1)} ★${rank - RANKS.length + 1}`;
export function standing(landed: number): { rank: number; name: string; next: number } {
  const top = RANKS.length - 1;
  let rank = 0;
  while (rank < top && landed >= RANK_AT[rank + 1]!) rank++;
  if (rank < top) return { rank, name: RANKS[rank]!, next: RANK_AT[rank + 1]! };
  const stars = Math.floor((landed - RANK_AT[top]!) / STAR);
  return { rank: top + stars, name: rankName(top + stars), next: RANK_AT[top]! + (stars + 1) * STAR };
}
export const chest = (rank: number, depth: number) => Math.round(common(depth) * CHEST[Math.min(rank, CHEST.length - 1)]!);

// The needle runs back and forth. A clean pull is worth two ordinary ones.
export const needle = (seconds: number) => 1 - Math.abs(1 - seconds % 2);
export const effort = (id: number) => id >= TITANS ? 13 + Math.floor((id - TITANS) / 3) : id >= FIRST ? 7 + id % 5 : id >= 30 ? 8 + id % 5 : 3 + Math.floor(depthOf(id) / 2) + (id % 5);

// A guardian breaks the surface on every fourth sweep. The fish and the needle share this clock.
function tempo(id: number) {
  const boss = bossFish(id);
  const speed = 1.03 + (id >= FIRST ? 4 : boss ? id % 5 : depthOf(id)) * 0.07 + (boss ? 0.28 : 0);
  return { boss, speed, normal: 3 / speed, cycle: 3 / speed + 1.4 };
}
export function sweep(id: number, seconds: number) {
  const { boss, speed, normal, cycle } = tempo(id);
  const time = Math.max(0, seconds);
  if (!boss) return { phase: time * speed, leap: null };
  const elapsed = time % cycle;
  const leap = elapsed < normal ? null : (elapsed - normal) / 1.4;
  return { phase: Math.floor(time / cycle) * 4 + (leap === null ? elapsed * speed : 3 + leap), leap };
}

// A boss on a line is weather for the whole room. The sky closes in while the line runs out, a bolt falls as
// the boss bites and another each time it breaks the surface, and the sea shakes when it falls back. Every
// screen works this out from the boss and the moment of its bite, so the thunder is the same for everyone.
// `seconds` counts from the bite. A bolt flickers twice, and no two bolts are closer than a second and a half.
export const OMEN = 1.5;
const glow = (since: number) => Math.max(Math.exp(-8 * since), since > .14 ? .8 * Math.exp(-10 * (since - .14)) : 0);
export function showdown(id: number, seconds: number) {
  const { boss, normal, cycle } = tempo(id);
  if (!boss || !(seconds >= -OMEN && seconds < 15)) return null;
  const dark = Math.min(1, (seconds + OMEN) / OMEN);
  if (seconds < 0) return { dark, bolts: 0, since: Infinity, flash: 0, thud: 0 };
  // The same remainder as the sweep takes, so a bolt and its leap can never fall on different frames.
  const into = seconds % cycle, lap = Math.round((seconds - into) / cycle);
  const leapt = into >= normal;
  const since = leapt ? into - normal : lap ? into + 1.4 : seconds;
  return { dark, bolts: 1 + lap + Number(leapt), since, flash: glow(since), thud: lap && !leapt ? Math.exp(-5 * into) : 0 };
}

// Which bolt lights a screen's sky, and how brightly. A bolt that was let through glows once, by the screen's own
// clock (`now`, seconds that only go forward), and no other starts within 1.2 s of its start, however many bosses are
// on lines there and whatever the room's clock does: a reconnect sets that one anew, and would play a bolt again.
// With two flickers a bolt that is never three flashes in a second, and a sky that flickers faster is a danger to
// some who watch it. A fight's own bolts are further apart than that, so one fight alone loses none. Nothing else in
// the game may flash the whole picture. `bites` tells the fights apart; `quiet` is a screen that shows no sky now.
export function skylight() {
  let lit = -1, at = -Infinity, from = 0;
  return (fights: readonly ({ bolts: number; since: number } | null)[], bites: readonly number[], now: number, quiet = false) => {
    let held = -1, fresh = -1;
    fights.forEach((f, i) => {
      if (!f || !f.bolts) return;
      if (bites[i]! * 64 + f.bolts === lit) held = i;
      else if (glow(f.since) > .06 && (fresh < 0 || f.since < fights[fresh]!.since)) fresh = i;
    });
    const flash = glow(from + now - at);
    if (flash > .06 && held >= 0 && !quiet) return { strike: held, flash };
    // Hidden, or its fight over or set back: out for good, so that it cannot come on again as a flash of its own.
    if (flash > .06) from = Infinity;
    if (quiet || fresh < 0 || now - at < 1.2) return { strike: -1, flash: 0 };
    lit = bites[fresh]! * 64 + fights[fresh]!.bolts;
    at = now;
    from = fights[fresh]!.since;
    return { strike: fresh, flash: glow(from) };
  };
}

// Each sweep has one sweet spot. Keep moving the target, with narrower, faster runs in deeper water.
// `pace` and `sweet` are the day's (core/haulday.ts): the needle's speed, but never a boss's, and how much of the zone is
// its bright middle.
export function fight(id: number, seed: number, starfall = false, { pace = 1, sweet = 1 } = {}) {
  const boss = bossFish(id), depth = id >= FIRST ? 4 : boss ? id % 5 : depthOf(id);
  let last = -1, misses = 0, stars = 0;
  const starlit = starfall && (id < 25 || (id >= FIRST && !boss));
  const max = effort(id);
  function meter(seconds: number, s: Skipper, boosted: boolean) {
    const { phase, leap } = sweep(id, boss ? seconds : seconds * pace);
    const lap = Math.floor(phase);
    const pattern = id >= FIRST ? id % 3 : 0;
    const center = 0.5 + (pattern === 1 ? .24 * Math.sin(seed + lap * 4.7 + phase * .8) :
      pattern === 2 ? .22 * Math.cos(seed + .75 * lap) : .18 * Math.sin(seed + lap * 2.4));
    const surge = leap !== null;
    const width = surge ? zoneWidth(s, boosted) * 0.24 : zoneWidth(s, boosted) - depth * 0.023 - (boss ? 0.07 : 0);
    const position = needle(phase);
    return { lap, position, center, width, surge, ready: lap !== last, perfect: Math.abs(position - center) <= width * 0.2 * sweet };
  }
  function pull(m: ReturnType<typeof meter>) {
    if (!m.ready || last === m.lap) { misses++; return 0; }
    last = m.lap;
    const distance = Math.abs(m.position - m.center) / m.width;
    if (distance > 0.5) { misses++; return 0; }
    return m.surge ? 3 : m.perfect ? 2 : 1;
  }
  function strike(m: ReturnType<typeof meter>) {
    const n = pull(m);
    // Two perfect pulls in a row lock in gold. The fish still has to make it aboard.
    if (starlit && stars < 2) stars = n === 2 ? stars + 1 : 0;
    return n;
  }
  return { max, meter, strike, starlit, get stars() { return stars; }, get misses() { return misses; } };
}

// Every tide has a wreck. No leader: the largest pull heard for each skipper survives late and repeated frames,
// a link going away, or the friend who found the wreck leaving. One boat alone can never bring it up.
export const TARGET = 10;
export const LIMIT = 6;
export type Pulls = Map<string, number>;
export function addPull(pulls: Pulls, who: string, value: number): void {
  if (value > (pulls.get(who) ?? 0)) pulls.set(who, Math.min(LIMIT, value));
}
export const total = (pulls: Pulls) => [...pulls.values()].reduce((a, b) => a + b, 0);

// Keep the first sighting of the wreck surfacing on the room clock. A later arrival sees the
// procession already under way. The timestamp alone never wins a wreck or pays a boat.
export const LANTERNS = 18;
export function lanternTime(now: number, raised: number | undefined) {
  if (raised === undefined) return null;
  const seconds = (now - raised) / 1000;
  return seconds >= 0 && seconds < LANTERNS ? seconds : null;
}

// A skipper can play in a second call and come back before the tide turns in the first.
export function claim(s: Skipper, key: string): boolean {
  if (s.wrecks.includes(key)) return false;
  s.wrecks.push(key);
  if (s.wrecks.length > 64) s.wrecks.shift();
  return true;
}

export const STARFALL = 12;
// The sun over the harbour by the room's clock, from 1 at noon to -1 at midnight: a day lasts 260 s.
export const sunAt = (seconds: number) => Math.cos(seconds * Math.PI / 130);
// How thick the mist lies on the water, from 0 to 1: it comes up late in the night, and the morning sun burns it off.
export const mistAt = (seconds: number) => {
  const at = (seconds % 260 + 260) % 260, ease = (f: number) => { const x = Math.max(0, Math.min(1, f)); return x * x * (3 - 2 * x); };
  return ease((at - 150) / 32) * (1 - ease((at - 204) / 26));
};
// About one tide in four, something vast passes beneath the boats for this many seconds. Nobody knows what it is.
export const PASSAGE = 14;
// And now and then a twister full of fish tears through all of it for this many seconds (core/haulnado.ts).
export const BLOWS = 20;
export function tideAt(elapsedMs: number, start: number) {
  const age = Math.max(0, elapsedMs / 1000);
  const tide = Math.floor(age / 100);
  const since = age % 100 - 32;
  const id = 25 + (start % 5 + tide) % 5;
  // Everyone sees the shower together, in one of the two quiet stretches around the wreck.
  const seed = Math.imul(start + tide, 0x9e3779b1) >>> 0;
  const shower = age % 100 - (seed < 0x80000000 ? 11 + seed % 8 : 72 + seed % 15);
  // And what passes below in the other of the two, so neither takes the eye from the other, and late enough for a
  // wreck's lanterns to have gone by. Which tides have one is scrambled once more: the low bits of a plain product
  // would make it every fourth tide on the dot, and nobody should be able to wait for it.
  const mix = Math.imul(seed ^ seed >>> 15, 0x85ebca6b) >>> 0;
  const passes = (mix >>> 13) % 4 === 0;
  const below = age % 100 - (seed < 0x80000000 ? 86 : 10);
  // The fishnado comes in the water after a wreck, when there is no shower in it, nothing passes below and no derby is
  // about to begin. The first three minutes and more are for fishing.
  const blows = tide > 1 && tide % 3 !== 1 && seed < 0x80000000 && !passes, nado = age % 100 - 78;
  return {
    tide, since, active: since >= 0 && since < 38,
    starfall: shower >= 0 && shower < STARFALL ? shower : null,
    below: passes && below >= 0 && below < PASSAGE ? below : null,
    storm: since >= 0 && since < 38 && (tide % 3 === 0),
    // How long it has blown, or by how much it is still to come.
    nado: blows && nado < BLOWS ? nado : null,
    prize: { id, weight: SPECIES[id]![3], gold: false },
  };
}

export type BoatFrame = {
  hull: number; net: number; cast: boolean; pin: number; best: number; caught: number; pulling: boolean;
  // Older boats send just the species. The count distinguishes two landings of the same fish.
  landing?: number; gold?: boolean;
  buddy?: number; buddyGold?: boolean;
  challenge?: { id: number; bite: number };
  raised?: number;
  honk?: number;
  look?: number;
  // The run this boat is on, from its second catch.
  run?: number;
  // Its skipper's rank, from the first one earned.
  rank?: number;
  // The friend's landing this boat cheers: who (`whoOf`), and which by that friend's own count. Sent for a few
  // seconds after the press.
  cheer?: { to: string; landing: number };
  // Something bigger has swallowed the fish on this boat's line: when it bites, in the room's ms.
  gulped?: number;
  // The fireworks its skipper is being given, while they last: when they start, in the room's ms, and what for
  // (core/haulshow.ts).
  show?: Show;
  // Its place in the derby that is on or was the last one, and the cups its skipper has won (core/haulderby.ts). An app
  // from before the derbies sends none, and does not race.
  derby?: Entry; cups?: number;
  // What its skipper has on their head, over the hat (core/hauldrift.ts).
  pile?: Pile;
  // The chick it tows along (core/haulchick.ts).
  chick?: Chick;
  // The paint on it, and what its skipper flung last (core/haulpaint.ts).
  coat?: Coat; fling?: Fling;
  // The choir it called up (core/haultune.ts).
  gig?: Gig;
  // The octopus that has its chick, its skipper's whacks for a chick, and since when the skipper wears a cape, in the room's
  // ms (core/haulhero.ts).
  grab?: Grab; whacks?: Whacks; hero?: number;
  // The beach ball as its app knows it (core/haulball.ts), and the gnome (core/haulgnome.ts).
  ball?: Ball; gnome?: Gnome;
  // The bomb that is about, as its app knows it, and when one last went off in its skipper's face, in the room's ms (core/haulbomb.ts).
  bomb?: Bomb; soot?: number;
  // Its skipper's last tug at the golden rod while the stone is there, in the room's ms, and whose that rod is, as far as its app
  // knows (core/haulstone.ts).
  heave?: number; rod?: Claim;
  // The Christmas tree as its app knows it, and when its skipper's last present from under it was with them, or will be, in the room's ms (core/haultree.ts).
  tree?: Tree; santa?: number;
  // Whom its skipper last went to push into the sea, whom they noticed coming for them of late, and when they last went in
  // themselves, in the room's ms (core/haulshove.ts).
  shove?: Shove; spotted?: Spotted[]; dunked?: number;
  // Since when they have been asleep on their flamingo, in the room's ms (core/haulnap.ts).
  nap?: number;
  // Its skipper's last leap off the big wave, while it is told (core/haulwave.ts).
  leap?: Leap;
  // The ghost that is behind its skipper, or was a moment ago, and when they last looked round, in the room's ms (core/haulghost.ts).
  haunt?: Haunt; peek?: number;
  // Its skipper's bow to the Emperor, while he is there (core/haulemperor.ts).
  bow?: Bow;
  // The teeth that were pulled, as far as its skipper knows, while the shark is there, and when it last bit them, in the room's ms (core/haulshark.ts).
  teeth?: Teeth; bitten?: number;
  // The day this boat sails, what the home waters paid on it so far and the charms picked (core/haulday.ts).
  sail?: { day: number; haul: number; charms: number[] };
  beta?: boolean; dive?: Diver; sequence?: number; guardian?: number; display?: number;
  tide: number; pulls: [string, number][];
};
const between = (v: unknown, min: number, max: number) => typeof v === 'number' && Number.isSafeInteger(v) && v >= min && v <= max;
// Leave fields that an older crew checks empty when it cannot draw a catch or follow
// a longer dive. They can still see the boat and join salvage during a rolling update.
export function packBoat(f: BoatFrame, sequence: number) {
  const newer = f.pin >= FIRST || f.caught >= FIRST || (f.buddy ?? -1) >= FIRST ||
    (f.challenge?.id ?? -1) >= FIRST || f.dive?.track;
  return JSON.stringify({
    ...f, sequence,
    pin: f.pin >= 30 ? -1 : f.pin, display: f.pin >= 30 && f.pin < FIRST ? f.pin : undefined,
    caught: f.caught >= 30 ? -1 : f.caught, guardian: f.caught >= 30 && f.caught < FIRST ? f.caught : undefined,
    buddy: (f.buddy ?? -1) >= FIRST ? undefined : f.buddy,
    challenge: (f.challenge?.id ?? -1) >= FIRST ? undefined : f.challenge,
    dive: f.dive?.track ? undefined : f.dive,
    atlas: newer ? { pin: f.pin, caught: f.caught, buddy: f.buddy, challenge: f.challenge, dive: f.dive } : undefined,
  });
}
export function parseBoat(raw: unknown, previous?: BoatFrame): BoatFrame | null {
  if (typeof raw !== 'string' || raw.length > 4096) return null;
  let f: BoatFrame;
  try {
    f = JSON.parse(raw);
    const ext = (f as { atlas?: BoatFrame }).atlas;
    if (ext) {
      f.pin = ext.pin; f.caught = ext.caught; f.buddy = ext.buddy;
      f.challenge = ext.challenge; f.dive = ext.dive;
    }
  } catch { return null; }
  if (!f || !between(f.hull, 0, 4) || !between(f.net, 0, 8) || typeof f.cast !== 'boolean' || typeof f.pulling !== 'boolean'
    || !between(f.pin, -1, SPECIES.length - 1) || !between(f.best, 0, Number.MAX_SAFE_INTEGER)
    || (f.landing !== undefined && !between(f.landing, 0, Number.MAX_SAFE_INTEGER))
    || (f.gold !== undefined && typeof f.gold !== 'boolean')
    || !between(f.caught, -1, SPECIES.length - 1) || !between(f.tide, 0, Number.MAX_SAFE_INTEGER)
    || !Array.isArray(f.pulls) || f.pulls.length > 64 || !f.pulls.every(p => Array.isArray(p) && isWho(p[0]) && between(p[1], 1, LIMIT))) return null;
  if (f.beta !== undefined && typeof f.beta !== 'boolean') return null;
  // A look this app cannot draw is no reason to lose the boat. Dress it as if nothing had been chosen.
  if (!between(f.look, 0, OUTFITS.length - 1)) delete f.look;
  // Nor is a run it cannot read: the boat sails on without its flame.
  if (!between(f.run, 2, 9999)) delete f.run;
  if (!between(f.rank, 1, 9999)) delete f.rank;
  if (!f.cast || !between(f.gulped, 0, Number.MAX_SAFE_INTEGER)) delete f.gulped;
  if (f.show !== undefined && !(f.show && between(f.show.at, 0, Number.MAX_SAFE_INTEGER) && between(f.show.of, BOAT, WHOLE_ATLAS))) delete f.show;
  if (f.derby !== undefined && !(f.derby && between(f.derby.n, 1, 999999) && between(f.derby.points, 1, 9999) && between(f.derby.at, 0, Number.MAX_SAFE_INTEGER))) delete f.derby;
  if (!between(f.cups, 0, 9999)) delete f.cups;
  if (!isPile(f.pile)) delete f.pile;
  if (!isChick(f.chick)) delete f.chick;
  if (!isCoat(f.coat)) delete f.coat;
  if (!isFling(f.fling) || !isWho(f.fling.to)) delete f.fling;
  if (!isGig(f.gig)) delete f.gig;
  if (!isGrab(f.grab)) delete f.grab;
  if (!isWhacks(f.whacks)) delete f.whacks;
  if (!isCape(f.hero)) delete f.hero;
  if (!isBall(f.ball)) delete f.ball;
  if (!isGnome(f.gnome)) delete f.gnome;
  if (!isBomb(f.bomb)) delete f.bomb;
  if (!between(f.soot, 0, Number.MAX_SAFE_INTEGER)) delete f.soot;
  if (!between(f.heave, 0, Number.MAX_SAFE_INTEGER)) delete f.heave;
  if (!isClaim(f.rod)) delete f.rod;
  if (!isTree(f.tree)) delete f.tree;
  if (!between(f.santa, 0, Number.MAX_SAFE_INTEGER)) delete f.santa;
  if (!isShove(f.shove)) delete f.shove;
  if (!areSpotted(f.spotted)) delete f.spotted;
  if (!between(f.dunked, 0, Number.MAX_SAFE_INTEGER)) delete f.dunked;
  if (!between(f.nap, 0, Number.MAX_SAFE_INTEGER)) delete f.nap;
  if (!isLeap(f.leap)) delete f.leap;
  if (!isHaunt(f.haunt)) delete f.haunt;
  if (!between(f.peek, 0, Number.MAX_SAFE_INTEGER)) delete f.peek;
  if (!isBow(f.bow)) delete f.bow;
  if (!isTeeth(f.teeth)) delete f.teeth;
  if (!between(f.bitten, 0, Number.MAX_SAFE_INTEGER)) delete f.bitten;
  if (f.sail !== undefined && !(f.sail && between(f.sail.day, 1, 9999999) && between(f.sail.haul, 0, Number.MAX_SAFE_INTEGER)
    && Array.isArray(f.sail.charms) && f.sail.charms.length <= 9 && f.sail.charms.every(c => between(c, 0, 99)))) delete f.sail;
  // Nor a cheer: the boat stays, and nobody is applauded.
  if (f.cheer !== undefined && !(f.cheer && isWho(f.cheer.to) && between(f.cheer.landing, 1, Number.MAX_SAFE_INTEGER))) delete f.cheer;
  if (f.honk !== undefined && !between(f.honk, 0, Number.MAX_SAFE_INTEGER)) return null;
  if (f.raised !== undefined && (!between(f.raised, 0, Number.MAX_SAFE_INTEGER) || Math.floor(f.raised / 100000) !== f.tide)) return null;
  if (f.buddy !== undefined && (!between(f.buddy, 0, SPECIES.length - 1) || !creature(f.buddy))) return null;
  if (f.buddyGold !== undefined && typeof f.buddyGold !== 'boolean') return null;
  const c = f.challenge;
  if (c !== undefined && (!f.cast || !c || !between(c.id, 30, SPECIES.length - 1) || !bossFish(c.id) || !between(c.bite, 0, Number.MAX_SAFE_INTEGER))) return null;
  // Order the transitions too. A delayed invitation cannot bring a surfaced friend back underwater.
  if (f.sequence !== undefined && !between(f.sequence, 0, Number.MAX_SAFE_INTEGER)) return null;
  if (previous?.sequence !== undefined && (f.sequence ?? -1) <= previous.sequence) return null;
  const d = f.dive;
  if (d !== undefined && (!d || !between(d.start, 0, Number.MAX_SAFE_INTEGER) || !between(d.lane, -1, 1)
    || !validDive(d))) return null;
  for (const id of [f.guardian, f.display]) if (id !== undefined && !between(id, 30, FIRST - 1)) return null;
  if (f.guardian !== undefined) f.caught = f.guardian;
  if (f.display !== undefined) f.pin = f.display;
  return f;
}

// Answer within seven seconds and both boats get seven seconds together.
// Compare boats, not timestamps. Two captains can honk in the very same millisecond.
export const HORN_MS = 14000;
type Horn = Pick<BoatFrame, 'honk'>;
export function duckTime(now: number, boat: Horn, boats: Horn[]) {
  const at = boat.honk;
  if (at === undefined || now < at || now - at >= HORN_MS) return null;
  let answer = -Infinity;
  for (const other of boats) {
    if (other !== boat && other.honk !== undefined && other.honk <= now && Math.abs(other.honk - at) < HORN_MS / 2) {
      answer = Math.max(answer, at, other.honk);
    }
  }
  const together = now - answer < HORN_MS / 2;
  if (now - at >= HORN_MS / 2 && !together) return null;
  return { seconds: (now - at) / 1000, together };
}

export const SHOW_MS = 3600;
export type Lift = { id: number; gold: boolean; at: number };

// A boat with no line out, no hand on the wreck and nobody diving for this long is on its break: the skipper sits down
// with a mug of cocoa until there is something to do again. Every screen works it out for itself from what the boats
// send anyway, so the mug of a friend on an older app is there too.
export const COCOA_MS = 20000;
export function breaks() {
  const boats = new Map<string, { busy: boolean; at: number }>();
  return {
    // What the boat at `key` is up to at `now`. Whoever is new here starts from now.
    note(key: string, boat: { cast: boolean; pulling: boolean; dive?: unknown }, now: number) {
      const busy = boat.cast || boat.pulling || !!boat.dive;
      boats.set(key, { busy, at: busy ? now : boats.get(key)?.at ?? now });
    },
    // How long its skipper has had the mug, in seconds, or -1 without one. A boat last heard with its line out has
    // none, however long ago that was.
    cocoa(key: string, now: number) {
      const boat = boats.get(key);
      const idle = !boat || boat.busy ? -1 : now - boat.at - COCOA_MS;
      return idle < 0 ? -1 : idle / 1000;
    },
    leave(key: string) { boats.delete(key); },
  };
}

// The game link is unordered. Remember the last landing even after its model goes away, until the boat leaves.
// A friend's catch worth a fuss can be cheered for this long.
export const CHEER_MS = 10000;
export function crewCatches() {
  const active = new Map<string, Lift>();
  const seen = new Map<string, number>();
  let wreck = -1;
  // The latest catch worth a fuss that I have not cheered yet: whose, and which of theirs.
  let fuss: { key: string; landing: number; at: number } | null = null;
  // A friend's catch widens the target for one pull. A busy crew can refill it but cannot stack it.
  let boosted = false;
  function report(key: string, f: Pick<BoatFrame, 'landing' | 'caught' | 'gold' | 'tide'>, now: number) {
    if (f.landing === undefined) {
      // An older boat marks the end of its catch with -1.
      if (seen.get(key) === f.caught) return;
      seen.set(key, f.caught);
      if (f.caught < 0) return;
    } else {
      if (f.caught < 0 || f.landing <= (seen.get(key) ?? -1)) return;
      seen.set(key, f.landing);
      // Their next landing, whatever it is, takes the offer for the one before along: its cheer would reach nobody.
      if (fuss?.key === key) fuss = null;
    }
    if (depthOf(f.caught) === 5) {
      if (f.tide <= wreck) return;
      wreck = f.tide;
    } else {
      boosted = true;
      // An older boat counts no landings, so there is nothing to tell it which one is meant.
      if (f.landing !== undefined && jackpot({ id: f.caught, gold: !!f.gold })) fuss = { key, landing: f.landing, at: now };
    }
    active.set(key, { id: f.caught, gold: !!f.gold, at: now });
  }
  // Whose catch can be cheered right now, and which landing of theirs. Once cheered, it is not offered again.
  function cheerable(now: number) {
    return fuss && now - fuss.at < CHEER_MS ? { key: fuss.key, landing: fuss.landing } : null;
  }
  function cheered() { fuss = null; }
  function won(tide: number) {
    // All contributors send the same prize. Our own celebration takes over, even if we cast again right away.
    wreck = tide;
    for (const [k, lift] of active) if (depthOf(lift.id) === 5) active.delete(k);
  }
  function leave(key: string) { seen.delete(key); active.delete(key); if (fuss?.key === key) fuss = null; }
  function expire(now: number) {
    for (const [k, lift] of active) if (now - lift.at >= SHOW_MS) active.delete(k);
  }
  function pull() { boosted = false; }
  return { active, report, won, leave, expire, pull, cheerable, cheered, get boosted() { return boosted; } };
}
