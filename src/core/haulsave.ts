// One skipper per browser, across calls. Species numbers are permanent, including any we no longer fish for.
export type Skipper = {
  coins: number; hull: number; net: number; reel: number; luck: number;
  paid: number; landed: number; best: number[]; gold: number[]; shared: number[];
  wrecks: string[];
  // What was landed on this voyage: the next boat asks for that, not for what is in the logbook.
  today: number[];
};

// Missing means the first creature can join us. -1 means the skipper sent it home.
export function parseBuddy(raw: string | null) {
  return raw !== null && /^(?:-1|0|[1-9]\d{0,2})$/.test(raw) ? Number(raw) : null;
}

export function parseOutfit(raw: string | null) {
  return raw !== null && /^\d$/.test(raw) ? Number(raw) : null;
}

// The longest run of catches so far (core/haul.ts). None yet reads as 0.
export function parseRun(raw: string | null) {
  return raw !== null && /^\d{1,4}$/.test(raw) ? Number(raw) : 0;
}

// The derbies won so far (core/haulderby.ts).
export function parseCups(raw: string | null) {
  return raw !== null && /^\d{1,4}$/.test(raw) ? Number(raw) : 0;
}

// The catches the chick was there for (core/haulchick.ts).
export function parseChick(raw: string | null) {
  return raw !== null && /^\d{1,4}$/.test(raw) ? Number(raw) : 0;
}

// The longest volley of the beach ball so far (core/haulball.ts).
export function parseVolley(raw: string | null) {
  return raw !== null && /^\d{1,4}$/.test(raw) ? Number(raw) : 0;
}

const count = (n: unknown, max = Number.MAX_SAFE_INTEGER) =>
  typeof n === 'number' && Number.isSafeInteger(n) && n >= 0 && n <= max ? n : 0;
const list = (v: unknown) => Array.isArray(v) ? Array.from(v.slice(0, 256), n => count(n)) : [];

export function parseSkipper(raw: string | null): Skipper {
  let s: Partial<Skipper> | null = null;
  try { s = JSON.parse(raw ?? 'null'); } catch { /* a new boat */ }
  return {
    coins: count(s?.coins), hull: count(s?.hull, 4), net: count(s?.net, 8), reel: count(s?.reel, 6), luck: count(s?.luck, 6),
    paid: count(s?.paid), landed: count(s?.landed), best: list(s?.best), gold: list(s?.gold), shared: list(s?.shared),
    wrecks: Array.isArray(s?.wrecks) ? s.wrecks.slice(-64).filter(k => typeof k === 'string' && k.length <= 32) : [],
    today: list(s?.today),
  };
}

// Starting everyone over leaves the earlier saves untouched: a new boat goes under a new key.
// Whoever sailed in the beta wears its star on every boat since.
export function voyage(beta: boolean) {
  return { ...parseSkipper(null), beta };
}

export function parseVoyage(raw: string | null) {
  if (!raw) return null;
  try {
    const data = JSON.parse(raw);
    if (typeof data?.beta === 'boolean') return { ...parseSkipper(raw), beta: data.beta };
  } catch { /* use the old boat */ }
  return null;
}

// A skipper since every day is a voyage of its own (core/haulday.ts). `day` is the number of the one they are on, 0
// before the first; `haul` what the home waters paid on it, `charms` what they picked, `cards` what lies on the table for
// the next pick and `dealt` whether that is the second deal, `done` how far the notices are. `shells` and `top`, the biggest boat ever sailed, stay.
export type Sailor = Skipper & {
  beta: boolean; day: number; haul: number; charms: number[]; cards: number[]; done: number[]; dealt: boolean; shells: number; top: number;
  log: { day: number; haul: number; hull: number; shells: number }[];
  heard: { who: string; name: string; haul: number; hull: number }[];
};

export function parseSailor(raw: string | null): Sailor | null {
  let data;
  try { data = JSON.parse(raw ?? 'null'); } catch { return null; }
  if (!data || typeof data !== 'object' || !Number.isSafeInteger(data.day)) return null;
  const items = <T>(v: unknown, read: (item: Record<string, unknown>) => T) =>
    Array.isArray(v) ? v.slice(-60).filter(i => i && typeof i === 'object').map(read) : [];
  return {
    ...parseSkipper(raw), beta: data.beta === true, day: count(data.day), haul: count(data.haul), charms: list(data.charms), cards: list(data.cards),
    done: list(data.done), dealt: data.dealt === true, shells: count(data.shells), top: count(data.top, 4),
    log: items(data.log, i => ({ day: count(i.day), haul: count(i.haul), hull: count(i.hull, 4), shells: count(i.shells) })),
    heard: items(data.heard, i => ({ who: String(i.who), name: String(i.name), haul: count(i.haul), hull: count(i.hull, 4) })),
  };
}

// Whoever sailed before the daily voyages keeps the logbook, rank, records and gifts, and brings a shell for every boat
// they had got to. The boat and the coins stay behind in the old save, which nothing writes to any more.
export function sailor(old: ReturnType<typeof voyage> | null, beta = false): Sailor {
  const from = old ?? voyage(beta);
  return { ...from, coins: 0, hull: 0, net: 0, reel: 0, luck: 0, paid: 0, today: [], day: 0, haul: 0, charms: [], cards: [], done: [],
    dealt: false, shells: from.hull, top: from.hull, log: [], heard: [] };
}
