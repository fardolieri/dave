import { ATLAS, LEGS, ROUTES } from './hauldive';

export const SEAS = [
  ['Rose Lagoon', 0xec627e], ['Jade Ruins', 0x10c99b], ['Honeycomb', 0xffae22],
  ['Siren Sound', 0x804ae9], ['Copper Coast', 0xe3492c], ['Glass Desert', 0x57e6ff],
  ['Ghost Fleet', 0x5384ac], ['Storm Eye', 0x4148ca], ['Star Garden', 0xc535bc], ['Eventide', 0x502476],
] as const;
export const FIRST = 35, TITANS = FIRST + SEAS.length * 5;
export const atlasFish = [
  ['Blush barb', 'stripe', 0xf57884, 414], ['Peony puffer', 'puff', 0xff5372, 720], ['Petal dancer', 'squid', 0xffb5c5, 930],
  ['Flamingo ray', 'ray', 0xea2377, 9870], ['Heart of the reef', 'crab', 0xde084a, 10800],
  ['Mossy claw', 'crab', 0x85e740, 670], ['Temple carp', 'stripe', 0x10c88b, 2390], ['Stoneback', 'turtle', 0x659877, 13970],
  ['Malachite fang', 'shark', 0x1acd8e, 52030], ['Serpent of jade', 'dragon', 0x21ffbb, 73080],
  ['Worker bee', 'stripe', 0xf09a09, 720], ['Nectar drop', 'puff', 0xffc715, 350], ['Ginger snap', 'crab', 0xde640e, 3150],
  ['Queen bee', 'ray', 0xed7819, 10800], ['Amber giant', 'whale', 0xf6a621, 710000],
  ['Bass clef', 'fish', 0x876bdf, 260], ['Harp squid', 'squid', 0xa57cee, 480], ['Lyre tail', 'ray', 0xd043a8, 11840],
  ['Crooning orca', 'whale', 0x7046df, 90200], ['Siren of the deep', 'phoenix', 0xff63eb, 210000],
  ['Rivet jaw', 'shark', 0xad4829, 4130], ['Boiler', 'puff', 0xd57635, 3270], ['Rusty scissors', 'crab', 0xe3492c, 8610],
  ['Steam engine', 'turtle', 0xc65630, 51900], ['Blast furnace', 'squid', 0xff3509, 64100],
  ['Mirror fin', 'stripe', 0x91f5ff, 955], ['Salt crystal', 'puff', 0xdfeeff, 498], ['Diamondback', 'turtle', 0xabccff, 19800],
  ['Prism shark', 'shark', 0x3decff, 120300], ['Mirage', 'crown', 0x42c7fd, 391000],
  ['Lost soul', 'angler', 0x789db6, 327], ['Pale rider', 'ray', 0x79ace3, 3460], ['Widow', 'crab', 0x62437b, 4870],
  ['Spectre', 'squid', 0xc6f3f5, 31520], ['Dreadnought', 'whale', 0x395083, 1835900],
  ['Sparks', 'puff', 0x767aff, 810], ['Fork lightning', 'angler', 0x362a83, 2420], ['Rolling thunder', 'shark', 0x454ae8, 43100],
  ['Squall', 'ray', 0x6854cf, 48360], ['Tempest', 'dragon', 0x345af1, 299200],
  ['Firefly', 'angler', 0xf569d4, 540], ['Anemone', 'squid', 0xf74093, 3250], ['Orchid', 'stripe', 0xc366ff, 4920],
  ['Nebula', 'turtle', 0xa331d1, 46100], ['Comet tail', 'phoenix', 0xff3faa, 501100],
  ['Dark matter', 'puff', 0x3d3278, 11200], ['Last light', 'angler', 0x6445ca, 12470], ['Nightfall', 'ray', 0x4e33bb, 70600],
  ['Gravity well', 'shark', 0x392471, 651000], ['Singularity', 'whale', 0x16123b, 8430500],
  ['Scarlet empress', 'crab', 0xff2e55, 192000], ['Keeper of the gate', 'crown', 0x03e899, 352000],
  ['Sun king', 'phoenix', 0xffbb09, 480000], ['Choir of one', 'squid', 0xb44fff, 675000],
  ['Ironclad', 'turtle', 0xec591e, 2013000], ['The looking glass', 'ray', 0xb6ffff, 1310000],
  ['The ferryman', 'angler', 0x83a6ce, 2400000], ['Stormbreaker', 'dragon', 0x386eff, 4200000],
  ['The gardener', 'crown', 0xe140fc, 7100000], ['End of days', 'whale', 0x462159, 17000000],
] as const;

export function parseAtlas(raw: string | null) {
  let data;
  try { data = JSON.parse(raw ?? 'null'); } catch { /* start on the first crossing */ }
  const read = (v: unknown, max: number) => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= max ? v : 0;
  return { route: read(data?.route, ROUTES), leg: read(data?.leg, LEGS), fish: read(data?.fish, 20),
    special: read(data?.special, 31), forge: read(data?.forge, 20), sea: read(data?.sea, SEAS.length) };
}
export type Atlas = ReturnType<typeof parseAtlas>;
export const frontier = (a: Atlas) => Math.min(SEAS.length - 1, Math.floor(a.route / 10));
export const onRoute = (a: Atlas) => a.route < ROUTES && a.sea === frontier(a) + 1;
export const atlasTrack = (a: Atlas) => ATLAS + Math.min(a.route, ROUTES - 1) * LEGS + Math.min(a.leg, LEGS - 1);
export const forgeCost = (a: Atlas) => Math.round(60000 * 1.8 ** a.forge);
export const bounty = (a: Atlas) => 1 + .25 * a.forge;

const sites = ['Landfall', 'The Narrows', 'Lighthouse', 'Needle Point', 'The Crown', 'Sundial', 'Shipwreck', 'The Drop', 'Flash Flood', 'Citadel'];
const tasks = ['Land fish', 'Clean lines', 'Different species', 'Perfect finishes', 'Rare or better',
  'Heavy fish', 'Perfect pulls', 'Golden fish', 'Clean lines', 'Perfect finishes'];
const quotas = [8, 6, 4, 5, 4, 4, 30, 1, 7, 7];
export function contract(a: Atlas) {
  const site = a.route % 10, goal = quotas[site]!;
  const progress = site === 0 ? a.fish : site === 2 ? a.special.toString(2).split('1').length - 1 : a.special;
  const fish = 6 + (site % 3);
  const ready = a.fish >= fish && progress >= goal;
  return { name: sites[site]!, task: tasks[site]!, goal, progress: Math.min(goal, progress), fish,
    ready, boss: ready && a.leg === LEGS, id: TITANS + frontier(a) };
}

// Gifts, wrecks, passive income and catches in a previous sea never fill a contract.
export function logCatch(a: Atlas, id: number, heavy: boolean, gold: boolean, clean: boolean, perfect: boolean, stars: number) {
  if (!onRoute(a)) return false;
  const c = contract(a);
  if (id === c.id && c.boss) {
    a.route++;
    a.leg = a.fish = a.special = 0;
    a.sea = frontier(a) + 1;
    return true;
  }
  if (Math.floor((id - FIRST) / 5) !== frontier(a)) return false;
  const site = a.route % 10;
  a.fish = Math.min(20, a.fish + 1);
  if (site === 2) a.special |= 1 << (id % 5);
  else a.special = Math.min(31, a.special + [0, +clean, 0, +perfect, +(id % 5 >= 2), +heavy, stars, +gold, +clean, +perfect][site]!);
  return false;
}
