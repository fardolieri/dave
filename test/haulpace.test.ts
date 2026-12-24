import { expect, it } from 'vitest';
import { pacer } from '../src/client/haulpace';

// A context whose pictures are done `takes` ms after they were begun, looked at every 10 ms, as HAUL's loop does. Answers when
// each was begun.
function begun(takes: number, until: number, seen = (_: number) => true) {
  let now = 0, done = 0;
  const pictures: number[] = [];
  const gl = { SYNC_STATUS: 1, SIGNALED: 2, SYNC_GPU_COMMANDS_COMPLETE: 3, fenceSync: () => (done = now + takes, {}), deleteSync() {}, flush() {},
    getSyncParameter: () => now >= done ? 2 : 0 };
  const pace = pacer(gl);
  for (; now < until; now += 10) {
    if (!seen(now) || !pace.ready(now)) continue;
    pictures.push(now);
    pace.drawn(now);
  }
  return pictures;
}

it('without a GPU the harbour rests after a slow picture, and a quick one costs no time', () => {
  // Quick enough for the usual two a second.
  expect(begun(50, 2000)).toEqual([0, 480, 960, 1440, 1920]);
  // Slower, and it draws for two fifths of the time, however long a picture takes. Up to a point.
  expect(begun(400, 4000)).toEqual([0, 1000, 2000, 3000]);
  expect(begun(3000, 9100)).toEqual([0, 4500, 9000]);
});

it('a page shown again draws at once, and so does one whose picture was lost', () => {
  expect(begun(600, 20100, now => now < 100 || now >= 20000)).toEqual([0, 20000]);
  expect(begun(Infinity, 5000)[1]).toBe(4010);
});
