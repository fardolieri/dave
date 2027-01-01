import { expect, it } from 'vitest';
import { gainOf, parseSound } from '../src/core/gloamloud';

it('the slider reads as it was left, and as the owner had it until somebody moves it', () => {
  expect([parseSound(null), parseSound('0.65'), parseSound('2'), parseSound('loud'), parseSound('0')]).toEqual([0.55, 0.65, 0.55, 0.55, 0]);
  expect([gainOf(0), gainOf(0.5), gainOf(1)]).toEqual([0, 0.25, 1]);
});
