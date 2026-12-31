import { expect, it } from 'vitest';
import { hash } from '../src/core/gloam';
import { passage } from '../src/core/gloamscore';

it('GLOAM plays both strings in order of entry, with room to breathe, and falls quiet within a minute', () => {
  for (const hour of [0, .25, .5, .75]) for (let seed = 0; seed < 16; seed++) {
    let i = 0, end = 0, rest = 0;
    const notes = passage(hour, () => hash(seed, i++));
    expect(notes.some(n => n.bow)).toBe(true);
    expect(notes.some(n => !n.bow)).toBe(true);
    for (const [j, n] of notes.entries()) {
      expect(n.at).toBeGreaterThanOrEqual(notes[j - 1]?.at ?? 0);
      rest = Math.max(rest, n.at - end);
      end = Math.max(end, n.at + n.seconds);
    }
    expect(rest).toBeGreaterThan(2);
    expect(end).toBeGreaterThan(50);
    expect(end).toBeLessThan(60);
  }
});
