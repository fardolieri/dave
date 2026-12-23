import { expect, it } from 'vitest';
import { buy, fight, GEAR, hook, land, packBoat, parseBoat, price, SPECIES, VENTURE_PAY, type BoatFrame } from '../src/core/haul';
import { CHARMS, dayOf, dealAgain, due, hear, hearts, HOME, KEEPSAKES, keeps, notices, offer, powers, PURSE, setOut, shellsToday, take, tally, weatherOf, WEATHERS, weekday, worth } from '../src/core/haulday';
import { parseSailor, parseVoyage, sailor } from '../src/core/haulsave';

const DAY = 20810;
const calm = powers(Array.from({ length: 14 }, (_, i) => DAY + i).find(day => weatherOf(day).name === 'Fair winds')!, []);
const wake = (day = DAY) => { const s = sailor(null); setOut(s, day); return s; };

it('the day turns at four in the morning, and every weather comes once in fourteen days and never twice running', () => {
  expect(dayOf(Date.parse('2026-12-23T03:59:59Z'))).toBe(DAY - 1);
  expect(dayOf(Date.parse('2026-12-23T04:00:00Z'))).toBe(DAY);
  expect(weekday(DAY)).toBe('Wednesday');
  for (let day = DAY - 700; day < DAY + 7000; day++) expect(weatherOf(day)).not.toBe(weatherOf(day - 1));
  const round = Math.floor(DAY / 14) * 14;
  expect(new Set(Array.from({ length: 14 }, (_, i) => weatherOf(round + i).name)).size).toBe(WEATHERS.length);
});

it('a new day takes the boat, the gear and the coins, logs the last one and keeps everything else', () => {
  const s = wake();
  land(s, { id: 3, weight: 200, gold: true }, true);
  Object.assign(s, { hull: 3, top: 3, net: 2, reel: 4, luck: 1, coins: 5000, paid: 77, haul: 4321, charms: [2, 5], cards: [7, 8, 9], shells: 4, dealt: true, heard: [{ who: 'a', name: 'Bob', haul: 1, hull: 0 }] });
  s.done = notices(DAY).map(n => n.goal);
  setOut(s, DAY + 2);
  expect(s).toMatchObject({ day: DAY + 2, coins: 0, hull: 0, net: 0, reel: 0, luck: 0, paid: 0, haul: 0, today: [], charms: [], cards: [], done: [], dealt: false, heard: [],
    landed: 1, gold: [3], top: 3, shells: 4, log: [{ day: DAY, haul: 4321, hull: 3, shells: 5 }] });
  expect(s.best[3]).toBe(200);
  // It survives being saved, and a save that is none of these starts nothing.
  expect(parseSailor(JSON.stringify(s))).toEqual({ ...s, best: [0, 0, 0, 200] });
  for (const raw of [null, '{}', '{"day":"1"}', '[]', '{']) expect(parseSailor(raw)).toBeNull();
  for (let i = 1; i < 90; i++) setOut(s, DAY + 2 + i);
  expect(s.log).toHaveLength(60);
});

it('whoever sailed before the daily voyages keeps the logbook and rank and brings a shell for every boat', () => {
  const old = parseVoyage('{"beta":true,"coins":500000,"hull":4,"net":8,"reel":6,"luck":6,"paid":1797600000000,"landed":431,"best":[12,30,0,0,14],"gold":[4],"shared":[1],"wrecks":["abcd1234/3"]}');
  const s = sailor(old);
  setOut(s, DAY);
  expect(s).toMatchObject({ beta: true, coins: 0, hull: 0, net: 0, reel: 0, luck: 0, landed: 431, best: [12, 30, 0, 0, 14], gold: [4], shared: [1],
    wrecks: ['abcd1234/3'], shells: 4, top: 4, day: DAY, log: [] });
  expect(old).toMatchObject({ coins: 500000, hull: 4 });
  expect(sailor(null, true)).toMatchObject({ beta: true, shells: 0, top: 0 });
});

it('a charm for the morning and one with every boat, the same cards after a reload, and never one twice', () => {
  const s = wake();
  expect(due(s)).toBe(1);
  const cards = offer(s);
  expect(new Set(cards).size).toBe(3);
  expect(offer(parseSailor(JSON.stringify(s))!)).toEqual(cards);
  expect(take(s, CHARMS.findIndex((_, i) => !cards.includes(i)))).toBe(false);
  expect(take(s, cards[1]!)).toBe(true);
  expect(offer(s)).toEqual([]);
  expect(take(s, cards[0]!)).toBe(false);
  for (let hull = 1; hull < 5; hull++) {
    s.hull = hull;
    const next = offer(s);
    expect(next.some(i => s.charms.includes(i))).toBe(false);
    take(s, next[0]!);
  }
  expect(new Set(s.charms).size).toBe(5);
  // Uncharted waters are behind the last boat, and so is the charm that pays for them.
  const seller = CHARMS.findIndex(c => c.name === 'Compass');
  for (let day = DAY; day < DAY + 200; day++) {
    expect(offer({ ...wake(day), shells: 99, hull: 4 })).not.toContain(seller);
    // On the table when that boat is bought, it is swapped, and the cards beside it stay.
    const s = { ...wake(day), shells: 9, hull: 3 }, before = [...offer(s)];
    s.hull = 4;
    expect(offer(s)).toHaveLength(3);
    expect(offer(s)).not.toContain(seller);
    expect(offer(s)).toEqual(expect.arrayContaining(before.filter(i => i !== seller)));
  }
  // The cards change from day to day, and only shells bring the later charms to the table.
  const seen = new Set<number>(), late = new Set<number>();
  for (let day = DAY; day < DAY + 200; day++) {
    for (const i of offer(wake(day))) seen.add(i);
    for (const i of offer({ ...wake(day), shells: 99 })) late.add(i);
  }
  expect(seen.size).toBe(12);
  expect(late.size).toBe(CHARMS.length);
});

it('shells bring their things once and for good', () => {
  const s = wake();
  expect(dealAgain(s)).toBe(false);
  s.shells = 99;
  const before = offer(s);
  expect(before).toHaveLength(4);
  expect(dealAgain(s)).toBe(true);
  expect(offer(s)).toHaveLength(4);
  expect(dealAgain(s)).toBe(false);
  for (let day = DAY; day < DAY + 200; day++) {
    // Not one card of the first deal comes back in the second, also with the smallest pool that can be dealt again.
    const s = { ...wake(day), shells: 5, hull: 4, charms: [0, 1, 2, 3] }, first = offer(s);
    dealAgain(s);
    expect(offer(s)).toHaveLength(3);
    expect(offer(s).filter(i => first.includes(i))).toEqual([]);
    // Cards on the table stay there, whatever a shell brings.
    const t = { ...wake(day), shells: 1 }, cards = [...offer(t)];
    for (t.shells = 2; t.shells < 70; t.shells++) expect(offer(t)).toEqual(cards);
  }
  // The next pick can be dealt again too.
  expect(due(s)).toBe(2);
  take(s, offer(s)[0]!);
  expect(dealAgain(s)).toBe(true);
  setOut(s, DAY + 1);
  expect(s.coins).toBe(PURSE);
  expect(KEEPSAKES.map(k => k.at)).toEqual([...KEEPSAKES.map(k => k.at)].sort((a, b) => a - b));
  expect(KEEPSAKES.flatMap(k => k.charm ?? [])).toEqual([12, 13, 14, 15, 16, 17]);
  expect(keeps(13, 'purse')).toBe(false);
  expect(keeps(14, 'purse')).toBe(true);
});

it('the day’s notices pay one shell each, counts add up and a run or the haul is the best of the day', () => {
  for (let day = DAY; day < DAY + 100; day++) {
    const all = notices(day), s = wake(day);
    expect(new Set(all.map(n => n.deed)).size).toBe(5);
    expect(all.slice(3).map(n => n.deed)).toEqual(['home', 'crew']);
    for (const { deed, goal, text } of all) {
      if (deed === 'run' || deed === 'haul') {
        expect(tally(s, deed, goal - 1)).toEqual([]);
        expect(tally(s, deed, 1)).toEqual([]);
        expect(tally(s, deed, goal)).toEqual([text]);
      } else for (let i = 1; i <= goal; i++) expect(tally(s, deed)).toEqual(i < goal ? [] : [text]);
      expect(tally(s, deed, goal)).toEqual([]);
    }
    expect(s.shells).toBe(5);
    expect(shellsToday(s)).toBe(5);
  }
  expect(SPECIES[HOME][0]).toBe('Eclipse phoenix');
});

it('a day’s weather and the charms work together on what a catch pays', () => {
  const day = (name: string) => Array.from({ length: 28 }, (_, i) => DAY + i).find(d => weatherOf(d).name === name)!;
  const charm = (name: string) => CHARMS.findIndex(c => c.name === name);
  const plain = { id: 0, gold: false };
  expect(worth(calm, plain)).toBe(1);
  // Out in the uncharted waters a fish still pays half without help.
  expect(worth(calm, plain, { far: true })).toBe(VENTURE_PAY);
  expect(worth(powers(day('Far horizon'), [charm('Compass')]), plain, { far: true })).toBe(8);
  const fry = powers(day('Small fry'), [charm('Breadcrumbs'), charm('Show-off')]);
  expect(worth(fry, plain, { perfect: true })).toBe(40);
  expect(worth(fry, { id: 2, gold: false })).toBe(1);
  const sharks = powers(day('Shark day'), []);
  expect([9, 8, 3, 30].map(id => worth(sharks, { id, gold: false }))).toEqual([4, 1, 4, 1]);
  const giants = powers(day('Day of giants'), [charm('Big game'), charm('Goldsmith')]);
  expect(worth(giants, { id: 31, gold: true })).toBe(36);
  // A wreck is treasure, not small fry.
  expect(worth(powers(day('Treasure tide'), [charm('Breadcrumbs')]), { id: 25, gold: false })).toBe(5);
  expect(price(wake(), 'hull', powers(day('Fair winds'), [charm('Haggler')]).cost)).toBe(Math.ceil(GEAR.hull.cost[0]! * .67 * .67));

  // However many hearts a day takes, one is left, and a spare one counts out of the boat's depth too.
  const glass = powers(day('Glass sea'), [charm('Loaded dice')]), spare = powers(day('Fair winds'), [charm('Spare heart')]);
  expect([hearts(calm, false), hearts(calm, true), hearts(glass, false), hearts(glass, true), hearts(spare, false), hearts(spare, true)]).toEqual([2, 1, 1, 1, 3, 2]);
  // A charm unknown to this app changes nothing.
  expect(powers(DAY, [99])).toEqual(powers(DAY, []));
});

it('the day’s needle is as fast as its weather says, but a guardian’s storm keeps its time on every screen', () => {
  const s = wake(), fast = { pace: 1.5, sweet: 2 };
  expect(fight(0, 1, false, fast).meter(2, s, false)).toMatchObject({ position: fight(0, 1).meter(3, s, false).position });
  expect(fight(HOME, 1, false, fast).meter(2, s, false).position).toBe(fight(HOME, 1).meter(2, s, false).position);
  const perfects = (sweet: number) => Array.from({ length: 1000 }, (_, i) => fight(0, 1, false, { sweet }).meter(i / 500, s, false)).filter(m => m.perfect).length;
  expect(perfects(1.8) / perfects(1)).toBeCloseTo(1.8, 1);
  expect(hook(0, 0, () => .06).gold).toBe(false);
  expect(hook(0, 0, () => .06, .08).gold).toBe(true);
});

it('friends are told the day’s haul and charms, and remember what a friend hauled who has left', () => {
  const f: BoatFrame = { hull: 1, net: 0, pin: -1, cast: false, best: 0, caught: -1, pulling: false, tide: 1, pulls: [] };
  const sail = { day: DAY, haul: 1200, charms: [1, 4] };
  expect(parseBoat(packBoat({ ...f, sail }, 1))?.sail).toEqual(sail);
  for (const bad of [null, 1, {}, { ...sail, day: 0 }, { ...sail, haul: -1 }, { ...sail, charms: ['1'] }, { ...sail, charms: Array(10).fill(1) }]) {
    const seen = parseBoat(JSON.stringify({ ...f, sail: bad }));
    expect(seen).toMatchObject({ hull: 1 });
    expect(seen).not.toHaveProperty('sail');
  }
  const s = wake();
  expect(hear(s, 'bob', 'Bob', sail, 1)).toBe(true);
  expect(hear(s, 'bob', 'Bob', sail, 1)).toBe(false);
  expect(hear(s, 'bob', 'Bob', { ...sail, haul: 1300 }, 2)).toBe(true);
  // A friend still on yesterday's voyage is in another race.
  expect(hear(s, 'eve', 'Eve', { ...sail, day: DAY - 1 }, 4)).toBe(false);
  expect(s.heard).toEqual([{ who: 'bob', name: 'Bob', haul: 1300, hull: 2 }]);
  for (let i = 0; i < 20; i++) hear(s, `k${i}`, 'x'.repeat(99), sail, 0);
  expect(s.heard).toHaveLength(12);
  expect(parseSailor(JSON.stringify(s))).toEqual(s);
});

it('no weather or charm lets coins alone buy a boat', () => {
  const s = wake();
  s.coins = 1e9;
  expect(buy(s, 'hull', 1, powers(DAY, [10]))).toBe(false);
});
