// One skipper per browser, across calls. Species numbers are permanent, including any we no longer fish for.
export type Skipper = {
  coins: number; hull: number; net: number; reel: number; luck: number;
  paid: number; landed: number; best: number[]; gold: number[]; shared: number[];
  wrecks: string[];
};

export function parseSkipper(raw: string | null): Skipper {
  let s: Partial<Skipper> | null = null;
  try { s = JSON.parse(raw ?? 'null'); } catch { /* a new boat */ }
  const count = (n: unknown, max = Number.MAX_SAFE_INTEGER) =>
    typeof n === 'number' && Number.isSafeInteger(n) && n >= 0 && n <= max ? n : 0;
  const list = (v: unknown) => Array.isArray(v) ? Array.from(v.slice(0, 256), n => count(n)) : [];
  return {
    coins: count(s?.coins), hull: count(s?.hull, 4), net: count(s?.net, 8), reel: count(s?.reel, 6), luck: count(s?.luck, 6),
    paid: count(s?.paid), landed: count(s?.landed), best: list(s?.best), gold: list(s?.gold), shared: list(s?.shared),
    wrecks: Array.isArray(s?.wrecks) ? s.wrecks.slice(-64).filter(k => typeof k === 'string' && k.length <= 32) : [],
  };
}
