// What each of GLOAM's settings costs on the machine that draws it: the picture is drawn with and without it, one right
// after the other, again and again (client/gloamcost.ts), and this makes one number of many.

/** What can be left out of a picture, named as the parts of one are. */
export const SETTINGS = {
  pixels: 'Half the pixels', grass: 'Grass', trees: 'Tree detail', fire: 'Fire’s shadow', sun: 'Sun’s shadows',
  haze: 'Light shafts', smooth: 'Smooth edges', bloom: 'Glow', folds: 'Dark corners', soft: 'Far blur',
} as const;
export type Setting = keyof typeof SETTINGS;
/** And what is timed beside them: the same picture twice, which tells how far off a number may be, and one with the shadows far off thrown anew. */
export type Timed = Setting | 'nothing' | 'far';

/** How long the picture took another way, and as it is, in milliseconds. */
export type Pair = readonly [other: number, whole: number];
export type Costs = {
  /** The whole picture. */
  picture: number;
  /** How many of its milliseconds go to each: what it takes less without it. None for one that was not timed often enough. */
  each: Partial<Record<Setting, number>>;
  /** What came out for no change at all. */
  nothing: number;
};

/** Fewer readings than this say nothing: one picture that took too long would be all of it. */
export const LEAST = 3;
/** The mean of the middle half, of a few the middle one: a browser's clock counts in tenths, which a median would too, and now and then a picture takes much too long. */
export function middle(all: readonly number[]): number {
  const sorted = [...all].sort((a, b) => a - b), off = Math.max(0, Math.min((sorted.length - 1) >> 1, Math.ceil(sorted.length / 4))), half = sorted.slice(off, sorted.length - off);
  return half.reduce((s, v) => s + v, 0) / Math.max(1, half.length);
}

/** `every`: the shadows far off are thrown anew once in so many pictures, so each has as small a share of them. */
export function costsOf(pairs: ReadonlyMap<Timed, readonly Pair[]>, every: number): Costs {
  const less = (what: Timed) => middle((pairs.get(what) ?? []).map(([other, whole]) => whole - other)), far = pairs.get('far')?.length ? -less('far') / every : 0, each: Costs['each'] = {};
  for (const what of Object.keys(SETTINGS) as Setting[]) if ((pairs.get(what)?.length ?? 0) >= LEAST) each[what] = less(what) + (what === 'sun' ? far : 0);
  return { picture: middle([...pairs.values()].flat().map(([, whole]) => whole)) + far, each, nothing: less('nothing') };
}
