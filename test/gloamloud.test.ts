import { expect, it } from 'vitest';
import { gainOf, parseSound, parseSteps } from '../src/core/gloamloud';

it('the sliders read as they were left: the sound all the way up and the steps in the middle until somebody moves them', () => {
  expect([parseSound(null), parseSound('0.65'), parseSound('2'), parseSound('loud'), parseSound('0')]).toEqual([1, 0.65, 1, 1, 0]);
  expect([parseSteps(null), parseSteps('0.1'), parseSteps('-1'), parseSteps('')]).toEqual([0.5, 0.1, 0.5, 0.5]);
  expect([gainOf(0), gainOf(0.5), gainOf(1)]).toEqual([0, 0.25, 1]);
});
