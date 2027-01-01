// How loud GLOAM is (client/gloam.ts, its menu client/gloammenu.ts): the two sliders, as they are kept and as they are heard.

/** Where a slider stands, 0 to 1, in hundredths. Anything else stored reads as where it stands until somebody moves it. */
const parseLevel = (raw: string | null, unset: number): number => {
  const n = raw === null || raw.trim() === '' ? NaN : Number(raw);
  return n >= 0 && n <= 1 ? Math.round(n * 100) / 100 : unset;
};
/** All of it: all the way up until then. */
export const parseSound = (raw: string | null): number => parseLevel(raw, 1);
/** The footsteps beside the rest: in the middle until then, which is how loud they are made (client/gloamsound.ts, `steps`). */
export const parseSteps = (raw: string | null): number => parseLevel(raw, 0.5);
/** What the sound's slider is to the ear: half way along is about half as loud, which is a quarter of the swing. */
export const gainOf = (level: number): number => level * level;
