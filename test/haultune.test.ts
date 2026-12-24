import { expect, it } from 'vitest';
import { parseBoat } from '../src/core/haul';
import { AHEAD, audience, calm, ends, ENOUGH, into, isGig, LEAD, onStage, pitch, sung, TAIL, tuneOf, TUNES, voices } from '../src/core/haultune';

it('every tune fills its bars, is short, and stays where fish can sing', () => {
  for (const { name, notes, bass, lasts, beat } of TUNES) {
    expect(bass.length * beat, name).toBeCloseTo(lasts, 6);
    expect(lasts, name).toBeGreaterThan(8);
    expect(lasts, name).toBeLessThan(16);
    expect(notes.length, name).toBeLessThan(ENOUGH + 6);
    expect(Math.min(...notes.map(n => n.tone)), name).toBeGreaterThanOrEqual(-5);
    expect(Math.max(...notes.map(n => n.tone)), name).toBeLessThanOrEqual(21);
    // It ends at home, on the note its last bar stands on.
    expect((notes.at(-1)!.tone - bass.at(-2)!.tone) % 12, name).toBe(0);
    expect(voices({ name, notes, bass, lasts, beat }).length, name).toBeLessThanOrEqual(9);
    // No two notes at once.
    notes.slice(1).forEach((note, i) => expect(note.at).toBeGreaterThanOrEqual(notes[i]!.at + notes[i]!.long - 1e-9));
  }
  expect(pitch(12)).toBe(2);
});

it('each water has its tune, and at Christmas they all sing the same', () => {
  const day = (date: string) => Date.parse(date) / 86400000;
  expect([0, 1, 2, 3, 4].map(water => TUNES[tuneOf(water, day('2026-11-02'))]!.name)).toEqual(
    ['Row, Row, Row Your Boat', 'When the Saints Go Marching In', 'Twinkle, Twinkle, Little Star', 'Drunken Sailor', 'In the Hall of the Mountain King']);
  expect(new Set(Array.from({ length: 15 }, (_, water) => TUNES[tuneOf(water, day('2026-12-24'))]!.name))).toEqual(new Set(['Jingle Bells']));
  for (const date of ['2026-12-19', '2026-12-27']) expect(TUNES[tuneOf(0, day(date))]!.name).toBe('Row, Row, Row Your Boat');
  // The Atlas has ten more, and none of them is out of season.
  for (let water = 5; water < 15; water++) expect(TUNES[tuneOf(water, day('2026-06-01'))]!.name).not.toBe('Jingle Bells');
});

it('one choir at a time: the first that was called sings, for everyone', () => {
  const a = { of: 0, at: 5000 }, b = { of: 3, at: 5400 }, over = ends(a);
  expect(onStage([b, a], 5500)).toBe(a);
  expect(onStage([a], 4000)).toBe(a);
  expect(onStage([a], over)).toBeNull();
  expect(onStage([], 0)).toBeNull();
  // The other one does not sing the end of its tune once the stage is free, but one after both does.
  expect(onStage([b, a], over)).toBeNull();
  const c = { of: 1, at: over };
  expect(onStage([c, b, a], over)).toBe(c);
  expect(into(a, 5000)).toBe(-LEAD);
  const tune = TUNES[0]!;
  expect([-1, 0, tune.notes[3]!.at + .01, 99].map(s => sung(tune, s))).toEqual([tune.notes[0], tune.notes[0], tune.notes[3], tune.notes.at(-1)]);
});

it('a choir is over before the fishnado that follows, and does not wait for one that is far off', () => {
  const long = AHEAD + LEAD + Math.max(...TUNES.map(({ lasts }) => lasts)) + TAIL;
  expect([null, -78, -long - .1, -long + 1, -1, 0, 12].map(calm)).toEqual([true, true, true, false, false, false, false]);
});

it('the choir gathers while the tune is played, and all of it is there in the end', () => {
  expect([0, 6, 7, 25, ENOUGH - 1, ENOUGH, 99].map(played => audience(played, 8))).toEqual([0, 0, 1, 4, 7, 8, 8]);
});

it('a gig that cannot be read is left out, and the boat sails on', () => {
  expect(isGig({ of: 2, at: 5 })).toBe(true);
  expect([null, {}, { of: TUNES.length, at: 5 }, { of: -1, at: 5 }, { of: .5, at: 5 }, { of: 1, at: -5 }, { of: 1, at: 'now' }].some(isGig)).toBe(false);
  const boat = { hull: 0, net: 0, cast: false, pin: -1, best: 0, caught: -1, tide: 0, pulls: [], pulling: false };
  expect(parseBoat(JSON.stringify({ ...boat, gig: { of: 99, at: 1 } }))).toEqual(boat);
  expect(parseBoat(JSON.stringify({ ...boat, gig: { of: 1, at: 1 } }))).toEqual({ ...boat, gig: { of: 1, at: 1 } });
});
