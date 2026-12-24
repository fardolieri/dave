import { expect, it } from 'vitest';
import { ambient, makeHaulSound, type HaulSound, SAMPLE_RATE } from '../src/core/haulsound';
import { mistAt, sunAt } from '../src/core/haul';

it('HAUL sounds start and finish quietly and leave room for the reel and the catch to play together', () => {
  const cues: HaulSound[] = ['whisper', 'boo', 'roller', 'overture', 'puff', 'chime', 'sneak', 'jingle', 'noel', 'grind', 'legend', 'lurk', 'creak', 'tooth', 'chomp', 'fanfare', 'blessing', 'boing', 'plop', 'giggle', 'tick', 'toss', 'kaboom', 'jackpot', 'dive', 'pearl', 'strain', 'cast', 'bite', 'reel', 'perfect', 'hook', 'lost', 'gulp', 'catch', 'discovery', 'treasure', 'crew', 'upgrade', 'gift', 'rescue', 'starfall', 'surge', 'counter', 'deep', 'thunder', 'warhorn', 'drum', 'wash', 'gull', 'bell', 'gust', 'foghorn', 'heart', 'cocoa', 'lanterns', 'quack', 'chorus', 'rocket', 'firework', 'willow', 'derby', 'cup', 'meow', 'baa', 'toot', 'ribbit', 'clatter', 'twister', 'snatch', 'moo', 'peep', 'hatch', 'splat', 'rainbow', 'note', 'doo', 'tuba', 'shaker', 'bonk', 'hero'];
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

it('the harbour is heard between casts: the sea, gulls by day, a bell at night, a foghorn in the mist, the wind in a storm, all of it quiet', () => {
  const lasts = new Map<HaulSound, number>();
  const length = (sound: HaulSound) => lasts.get(sound)
    ?? lasts.set(sound, 1000 * makeHaulSound(sound).left.length / SAMPLE_RATE).get(sound)!;
  const heard = (storm: boolean, light: Parameters<typeof ambient>[1]) => {
    const sounds = new Set<HaulSound>();
    for (let roll = 0; roll < 1; roll += .01) for (const wait of [0, .5, .999]) {
      const a = ambient(storm, light, roll, wait);
      sounds.add(a.sound);
      // Far quieter than a cue, never twice the same pitch, and over before the next one starts.
      expect(a.gain).toBeLessThan(.6);
      expect(a.rate).toBeGreaterThanOrEqual(.9);
      expect(a.rate).toBeLessThan(1.1);
      expect(a.next).toBeGreaterThan(length(a.sound) / a.rate);
      expect(a.next).toBeLessThanOrEqual(storm ? 8500 : 14000);
    }
    return [...sounds].sort();
  };
  expect(heard(false, 'day')).toEqual(['gull', 'wash']);
  expect(heard(false, 'night')).toEqual(['bell', 'wash']);
  expect(heard(false, 'mist')).toEqual(['foghorn', 'wash']);
  for (const light of ['day', 'night', 'mist'] as const) expect(heard(true, light)).toEqual(['gust', 'wash']);
  // Mostly the sea.
  expect(ambient(false, 'day', .5, 0).sound).toBe('wash');
  // Noon when the room opens, midnight 130 s on, noon again at 260 s.
  expect([0, 65, 130, 260].map(s => Math.round(sunAt(s) * 1000) / 1000)).toEqual([1, 0, -1, 1]);
  // The mist comes up after midnight, is at its thickest as the sun rises at 195 s, and is gone well before noon.
  expect([0, 65, 130, 150, 182, 195, 204, 230, 260, 455].map(mistAt)).toEqual([0, 0, 0, 0, 1, 1, 1, 0, 0, 1]);
  for (let s = 0; s < 260; s += .5) expect(Math.abs(mistAt(s + .5) - mistAt(s))).toBeLessThan(.04);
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
