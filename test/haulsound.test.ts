import { expect, it } from 'vitest';
import { makeHaulSound, type HaulSound, SAMPLE_RATE } from '../src/core/haulsound';

it('HAUL sounds start and finish quietly and leave room for the reel and the catch to play together', () => {
  const cues: HaulSound[] = ['jackpot', 'dive', 'pearl', 'strain', 'cast', 'bite', 'reel', 'perfect', 'hook', 'lost', 'catch', 'discovery', 'treasure', 'crew', 'upgrade', 'gift', 'rescue', 'starfall', 'surge', 'counter', 'thunder', 'warhorn', 'drum', 'lanterns', 'quack', 'chorus'];
  for (const cue of cues) {
    const { left, right } = makeHaulSound(cue);
    expect(left.length).toBe(right.length);
    for (const samples of [left, right]) {
      expect(Math.abs(samples[0]!)).toBe(0);
      expect(Math.abs(samples.at(-1)!)).toBe(0);
      let energy = 0, peak = 0;
      for (const value of samples) {
        energy += value * value;
        peak = Math.max(peak, Math.abs(value));
      }
      expect(peak, cue).toBeLessThan(0.45);
      expect(Math.sqrt(energy / samples.length), cue).toBeGreaterThan(0.01);
    }
  }
});

it('even in mono the splash stands out when the bobber lands', () => {
  const { left, right } = makeHaulSound('cast');
  function energy(start: number) {
    const from = Math.round(start * SAMPLE_RATE);
    let sum = 0;
    for (let i = from; i < from + SAMPLE_RATE / 10; i++) sum += ((left[i]! + right[i]!) / 2) ** 2;
    return sum;
  }
  // The cast in haulview takes 430 ms. Compare the 100 ms on either side of impact.
  expect(energy(0.43)).toBeGreaterThan(energy(0.33) * 10);
});
