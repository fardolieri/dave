import { expect, it } from 'vitest';
import { BUTTONS, DEAD, LOOK, aim, createPad, stick, type PadState } from '../src/core/gloampad';

const pad = (axes: number[] = [0, 0, 0, 0], ...down: number[]): PadState => ({ axes, buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: down.includes(i), value: down.includes(i) ? 1 : 0 })) });

it('a stick rests in its dead zone, is as long askew as straight, and runs a little before its rim', () => {
  expect(stick(DEAD * 0.7, DEAD * 0.7)).toEqual({ x: 0, y: 0 });
  expect(Math.hypot(stick(0.96, 0).x, stick(0.96, 0).y)).toBe(1);
  const askew = stick(0.75, 0.75);
  expect(Math.hypot(askew.x, askew.y)).toBeCloseTo(1);
  expect(stick(0.5, 0).x).toBeGreaterThan(0.3);
  expect(stick(0.5, 0).x).toBeLessThan(0.5);
});

it('looking is fine near the middle and fast at the rim', () => {
  expect(aim(1, 0).x).toBeCloseTo(LOOK.yaw);
  expect(aim(0, -1).y).toBeCloseTo(-LOOK.pitch);
  // A third of the way: less than a sixth of the speed.
  expect(aim(0.45, 0).x).toBeLessThan(LOOK.yaw / 6);
  expect(aim(0.45, 0).x).toBeGreaterThan(0);
});

it('a button counts once for as long as it is held, the axe and the zoom for all of it', () => {
  const p = createPad();
  expect(p.read([pad()], 0.016).used).toBe(false);
  const first = p.read([pad([0, 0, 0, 0], BUTTONS.south, BUTTONS.west, BUTTONS.leftBumper)], 0.016);
  expect([first.jump, first.axe, first.zoom, first.used]).toEqual([true, true, 1, true]);
  const held = p.read([pad([0, 0, 0, 0], BUTTONS.south, BUTTONS.west, BUTTONS.leftBumper)], 0.016);
  expect([held.jump, held.axe, held.zoom]).toEqual([false, true, 1]);
  p.read([pad()], 0.016);
  expect(p.read([pad([0, 0, 0, 0], BUTTONS.south)], 0.016).jump).toBe(true);
  expect(p.read([pad([0, 0, 0, 0], BUTTONS.down)], 0.016).act).toBe(3);
  expect(p.read([pad([0, 0, 0, 0], BUTTONS.start)], 0.016).menu).toBe(true);
});

it('the controller that is used is the one, and none is nothing held', () => {
  const p = createPad();
  expect(p.read([null, pad([0, -1, 0, 0])], 0.016).walk.y).toBe(-1);
  // The first lies still: the other one's stick takes over, and its button counts at once.
  expect(p.read([pad([1, 0, 0, 0], BUTTONS.east), pad()], 0.016)).toMatchObject({ walk: { x: 1, y: 0 }, sneak: true });
  // Busy itself, it keeps it whatever the other does.
  expect(p.read([pad([1, 0, 0, 0]), pad([0, 1, 0, 0])], 0.016).walk).toEqual({ x: 1, y: 0 });
  expect(p.read([], 0.016)).toMatchObject({ used: false, walk: { x: 0, y: 0 }, axe: false });
});

it('in the menu a held direction steps once, and then again and again', () => {
  const p = createPad();
  let steps = 0;
  for (let t = 0; t < 1; t += 0.02) steps += p.read([pad([0, 0, 0, 0], BUTTONS.down)], 0.02).go.y;
  expect(steps).toBeGreaterThan(4);
  expect(steps).toBeLessThan(9);
  expect(p.read([pad()], 0.02).go).toEqual({ x: 0, y: 0 });
  // The stick does it too, along the axis it leans to most.
  expect(p.read([pad([0.3, -0.9, 0, 0])], 0.02).go).toEqual({ x: 0, y: -1 });
});

it('a stick held by whoever walks into the menu moves nothing there until it was let go', () => {
  const p = createPad(), walks = [0.2, 0.9, 0, 0];
  for (let t = 0; t < 2; t += 0.02) p.read([pad(walks)], 0.02);
  expect(p.read([pad(walks, BUTTONS.start)], 0.02).menu).toBe(true);
  for (let t = 0; t < 1; t += 0.02) expect(p.read([pad(walks)], 0.02).go).toEqual({ x: 0, y: 0 });
  p.read([pad()], 0.02);
  expect(p.read([pad(walks)], 0.02).go).toEqual({ x: 0, y: 1 });
});

it('the right stick pressed in lights a fire, and the left one, which a run may click, does nothing', () => {
  const pad = createPad(), press = (i: number): PadState => ({ axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, (_, k) => ({ pressed: k === i, value: k === i ? 1 : 0 })) });
  expect(pad.read([press(BUTTONS.leftStick)], 0.016)).toMatchObject({ fire: false, lamp: false });
  expect(pad.read([press(BUTTONS.rightStick)], 0.016)).toMatchObject({ fire: true, lamp: false });
});
