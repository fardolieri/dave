// How loud GLOAM is (client/gloam.ts, its menu client/gloammenu.ts): its slider, as it is kept and as it is heard.

/** Where the slider stands, 0 to 1, in hundredths. Anything else stored reads as where it stands until somebody moves it: where the owner had it. */
export const parseSound = (raw: string | null): number => {
  const n = raw === null || raw.trim() === '' ? NaN : Number(raw);
  return n >= 0 && n <= 1 ? Math.round(n * 100) / 100 : 0.55;
};
/** What the slider is to the ear: half way along is about half as loud, which is a quarter of the swing. */
export const gainOf = (level: number): number => level * level;
