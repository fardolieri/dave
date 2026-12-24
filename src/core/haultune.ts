// Every water has a tune, an old one that everybody knows. Each good pull plays the next note of it, and a perfect one
// two. Whoever has played enough of it brings up the choir: fish that stand in the water and sing the whole tune, on
// every friend's screen at once, by the room's clock.

// `notes`: how many half tones over C and for how many units, `r` for a rest. `bass`: a root every `bar` units.
type Song = { name: string; unit: number; bar: number; notes: string; bass: string };
const SONGS: Song[] = [
  { name: 'Row, Row, Row Your Boat', unit: .19, bar: 6,
    notes: '0/3 0/3 0/2 2/1 4/3 4/2 2/1 4/2 5/1 7/6 12/1 12/1 12/1 7/1 7/1 7/1 4/1 4/1 4/1 0/1 0/1 0/1 7/2 5/1 4/2 2/1 0/6',
    bass: '0 0 0 0 0 0 7 0' },
  { name: 'When the Saints Go Marching In', unit: .23, bar: 4,
    notes: 'r/1 0/1 4/1 5/1 7/4 r/1 0/1 4/1 5/1 7/4 r/1 0/1 4/1 5/1 7/2 4/2 0/2 4/2 2/4 r/1 4/1 4/1 2/1 0/3 0/1 4/2 7/1 7/1 5/4 r/2 4/1 5/1 7/2 4/2 0/2 2/2 0/4',
    bass: '0 0 0 0 0 0 0 7 0 0 0 5 5 0 7 0' },
  { name: 'Twinkle, Twinkle, Little Star', unit: .28, bar: 2,
    notes: '0/1 0/1 7/1 7/1 9/1 9/1 7/2 5/1 5/1 4/1 4/1 2/1 2/1 0/2 7/1 7/1 5/1 5/1 4/1 4/1 2/2 7/1 7/1 5/1 5/1 4/1 4/1 2/2 0/1 0/1 7/1 7/1 9/1 9/1 7/2 5/1 5/1 4/1 4/1 2/1 2/1 0/2',
    bass: '0 0 5 0 5 0 7 0 0 5 0 7 0 5 0 7 0 0 5 0 5 0 7 0' },
  { name: 'Drunken Sailor', unit: .16, bar: 8,
    notes: '9/2 9/1 9/1 9/2 9/1 9/1 9/2 2/2 5/2 9/2 7/2 7/1 7/1 7/2 7/1 7/1 7/2 0/2 4/2 7/2 9/2 9/1 9/1 9/2 9/1 9/1 9/2 11/2 12/2 14/2 12/2 9/2 7/2 4/2 2/4 2/4',
    bass: '2 2 0 0 2 2 0 2' },
  { name: 'In the Hall of the Mountain King', unit: .17, bar: 4,
    notes: '9/1 11/1 12/1 14/1 16/1 12/1 16/2 15/1 11/1 15/2 14/1 10/1 14/2 9/1 11/1 12/1 14/1 16/1 12/1 16/1 21/1 19/1 16/1 12/1 16/1 19/4 9/1 11/1 12/1 14/1 16/1 12/1 16/2 15/1 11/1 15/2 14/1 10/1 14/2 9/1 11/1 12/1 14/1 16/1 12/1 16/1 21/1 19/1 16/1 12/1 16/1 21/4',
    bass: '-3 4 -3 4 -3 4 0 0 -3 4 -3 4 -3 4 0 -3' },
  { name: 'My Bonnie', unit: .24, bar: 3,
    notes: 'r/2 7/1 16/1 14/1 12/1 14/1 12/1 9/1 7/1 4/4 7/1 16/1 14/1 12/1 12/1 11/1 12/1 14/5 7/1 16/1 14/1 12/1 14/1 12/1 9/1 7/1 4/4 7/1 9/1 14/1 12/1 11/1 9/1 11/1 12/6',
    bass: '0 0 5 0 0 0 0 7 7 0 5 0 0 5 7 0 0' },
  { name: 'Ode to Joy', unit: .15, bar: 8,
    notes: '4/2 4/2 5/2 7/2 7/2 5/2 4/2 2/2 0/2 0/2 2/2 4/2 4/3 2/1 2/4 4/2 4/2 5/2 7/2 7/2 5/2 4/2 2/2 0/2 0/2 2/2 4/2 2/3 0/1 0/4',
    bass: '0 7 0 7 0 7 0 0' },
  { name: 'Frère Jacques', unit: .16, bar: 4,
    notes: '0/2 2/2 4/2 0/2 0/2 2/2 4/2 0/2 4/2 5/2 7/4 4/2 5/2 7/4 7/1 9/1 7/1 5/1 4/2 0/2 7/1 9/1 7/1 5/1 4/2 0/2 0/2 -5/2 0/4 0/2 -5/2 0/4',
    bass: '0 0 0 0 0 0 0 0 0 0 0 0 7 0 7 0' },
  { name: 'Jingle Bells', unit: .15, bar: 8,
    notes: '4/2 4/2 4/4 4/2 4/2 4/4 4/2 7/2 0/3 2/1 4/8 5/2 5/2 5/3 5/1 5/2 4/2 4/2 4/1 4/1 7/2 7/2 5/2 2/2 0/8',
    bass: '0 0 0 0 5 0 7 0' },
];
const JINGLE = SONGS.length - 1;

// `at` and `long` in seconds from the start. `tone`: half tones over C.
export type Note = { tone: number; at: number; long: number };
export type Tune = { name: string; notes: Note[]; bass: Note[]; beat: number; lasts: number };
export const TUNES: Tune[] = SONGS.map(({ name, unit, bar, notes, bass }) => {
  let at = 0;
  const list: Note[] = [];
  for (const [tone, units] of notes.split(' ').map(note => note.split('/'))) {
    const long = Number(units) * unit;
    if (tone !== 'r') list.push({ tone: Number(tone), at, long });
    at += long;
  }
  // The root, and the fifth of it halfway through the bar.
  const roots = bass.split(' ').flatMap((root, i) => [0, 7].map((up, j) => ({ tone: Number(root) + up, at: (i + j / 2) * bar * unit, long: bar * unit / 2 })));
  return { name, notes: list, bass: roots, beat: bar * unit / 2, lasts: at };
});

// The tune of a water, and at Christmas the same one everywhere. `day`: the voyage's (core/haulday.ts).
export function tuneOf(water: number, day: number) {
  const date = new Date(day * 86400000);
  return date.getUTCMonth() === 11 && date.getUTCDate() >= 20 && date.getUTCDate() <= 26 ? JINGLE : water % JINGLE;
}

// How many notes it takes to bring up the choir: a dozen fish or so. Until then ever more of it comes to listen.
export const ENOUGH = 50;
export const audience = (played: number, singers: number) => Math.min(singers, Math.floor(played / ENOUGH * singers));
// So many seconds before it is on the choir is called. It comes up in the first of so many seconds and goes down in the last.
export const AHEAD = 2.5, LEAD = 1.2, TAIL = 1.5;
// It is not called when a fishnado would blow into it (`nado` of core/haul.ts, below 0 while that is still to come).
export const calm = (nado: number | null) => nado === null || nado < -20;
// Which tune is sung, and from when on, in the room's ms.
export type Gig = { of: number; at: number };
export const isGig = (g: unknown): g is Gig => {
  const { of, at } = (g ?? {}) as Partial<Gig>;
  return Number.isInteger(of) && of! >= 0 && of! < TUNES.length && Number.isSafeInteger(at) && at! >= 0;
};
export const ends = ({ of, at }: Gig) => at + 1000 * (LEAD + TUNES[of]!.lasts + TAIL);
// The one that is on at `now`, or about to be. Of two that would sing at once the first does, and the other never.
export function onStage<G extends Gig>(gigs: G[], now: number): G | null {
  let free = 0;
  for (const gig of [...gigs].sort((a, b) => a.at - b.at || a.of - b.of)) {
    if (gig.at < free) continue;
    free = ends(gig);
    if (now < free) return gig;
  }
  return null;
}
// How far into the tune it is, in seconds: below 0 while the choir comes up.
export const into = (gig: Gig, now: number) => (now - gig.at) / 1000 - LEAD;

// The tones of a tune from low to high, one singer for each.
export const voices = (tune: Tune) => [...new Set(tune.notes.map(({ tone }) => tone))].sort((a, b) => a - b);
// The note that is sung at `second`, or was last: the first before that.
export const sung = (tune: Tune, second: number) => tune.notes.findLast(({ at }) => at <= second) ?? tune.notes[0]!;
// How much faster a sample of a C plays as this tone.
export const pitch = (tone: number) => 2 ** (tone / 12);
