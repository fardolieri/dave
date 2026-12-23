// Fireworks over the harbour, for the few things in HAUL that deserve them: a new boat or a won derby gets a short salute, and the end
// of a voyage, a cleared crossing and the whole Atlas a show. A show is no more than when it starts on the room's clock
// and what it is for. The rest follows from the two, so everyone at the harbour sees the same rockets at the same time,
// and whoever comes in halfway sees the second half.
export type Show = { at: number; of: number };
export const BOAT = 0, VOYAGE = 1, CROSSING = 2, WHOLE_ATLAS = 3;
export const SHAPES = ['ball', 'ring', 'willow', 'heart', 'star', 'fish'] as const;
export type Shape = typeof SHAPES[number];

// How long a rocket climbs before it opens, and how long its sparks hang in the air, in seconds.
export const RISE = 1.2;
export const HANG = 3.6;
// Rockets open on a beat of the room's clock, this many seconds apart, and never two on the same one, however many
// shows are on at once: each lights up a part of the sky, and more than three flashes in a second are a danger to some
// who watch them (`skylight` in core/haul.ts).
export const BEAT = .35;

export const COLOURS = [0xff4238, 0xffb52e, 0x49ff6b, 0x35ccff, 0x9263ff, 0xff55b5];
const RED = 0, GOLD = 1, PINK = 5;
// `x` runs from -1 to 1 across the sky and `y` from 0 to 1 up it. `core`: the colour its sparks burn out in.
export type Burst = { beat: number; opens: number; x: number; y: number; size: number; shape: Shape; colour: number; core: number };

// A die for each show and rocket of it, the same on every screen.
function die(seed: number) {
  let n = seed >>> 0;
  return () => {
    n = (n + 0x6d2b79f5) >>> 0;
    let v = Math.imul(n ^ n >>> 15, 1 | n);
    v = v + Math.imul(v ^ v >>> 7, 61 | v) ^ v;
    return ((v ^ v >>> 14) >>> 0) / 4294967296;
  };
}

const programs = new Map<string, Burst[]>();
// Every rocket of a show in the order they open, `opens` in seconds of the room's clock.
export function program({ at, of }: Show): Burst[] {
  const known = programs.get(`${at} ${of}`);
  if (known) return known;
  const roll = die(Math.imul(at % 0x7fffffff, 0x9e3779b1) + of);
  const list: Burst[] = [];
  let second = Math.floor(roll() * COLOURS.length), side = roll() < .5 ? -1 : 1;
  function fire(when: number, shape: Shape, { x = 0, y = .5, size = 1, colour = -1 } = {}) {
    // Next in the row of colours each time, so no two in a row are alike.
    second = (second + 1 + Math.floor(roll() * 2)) % COLOURS.length;
    const lit = colour < 0 ? second : colour;
    // Rockets of one show are more than a beat apart, so each has one of its own.
    const beat = Math.ceil((at / 1000 + when) / BEAT);
    list.push({ beat, opens: beat * BEAT, x, y, size, shape, colour: COLOURS[lit]!,
      core: COLOURS[(lit + 2 + Math.floor(roll() * 3)) % COLOURS.length]! });
  }
  // To one side and then the other, never twice at the same height.
  const aside = (size = 1) => {
    side = -side;
    return { x: side * (.25 + .5 * roll()), y: .3 + .5 * roll(), size: size * (.85 + .3 * roll()) };
  };
  if (of === BOAT) {
    fire(1.4, 'ball', { ...aside(), size: .9 });
    fire(2.1, 'ring', { ...aside(), size: .9 });
    fire(2.9, 'ball', { ...aside(), size: .95 });
    fire(3.8, 'willow', { y: .62, size: 1.15, colour: GOLD });
  } else {
    fire(1.5, 'willow', { y: .68, size: 1.25, colour: GOLD });
    for (let i = 0; i < 6; i++) fire(2.8 + i * .7, i % 3 === 2 ? 'ring' : 'ball', aside());
    // A picture has the sky to itself for a moment.
    fire(8.4, of === VOYAGE ? 'fish' : 'star', { y: .55, size: 1.3, colour: GOLD });
    for (let i = 0; i < 8; i++) fire(9.9 + i * .5, i % 4 === 1 ? 'ring' : i % 4 === 3 ? 'willow' : 'ball', aside(1.05));
    fire(15.2, 'heart', { y: .55, size: 1.3, colour: RED });
    for (let i = 0; i < 11; i++) fire(16.6 + i * .36, i % 3 === 1 ? 'ring' : 'ball', aside(1.15));
    for (const [i, x] of [-.55, .55, 0].entries()) fire(20.6 + i * .36, 'willow', { x, y: i === 2 ? .72 : .6, size: i === 2 ? 1.5 : 1.2, colour: i === 2 ? GOLD : PINK });
  }
  // A handful at once is all a harbour ever has. An old one is only worked out again if somebody still sends it.
  if (programs.size > 12) programs.clear();
  programs.set(`${at} ${of}`, list);
  return list;
}

// When its last sparks have gone out, in seconds after its start.
export const lasts = (show: Show) => program(show).at(-1)!.opens - show.at / 1000 + HANG;
export const over = (show: Show, now: number) => now >= show.at / 1000 + lasts(show);

// What is in the air at `now`, in seconds of the room's clock: `age` is negative while a rocket still climbs. Several
// shows at once share the sky: where two want the same beat, the one that began first has it. So whether a rocket flies
// hangs on that one beat and on nothing before it, and a show that ends or is forgotten changes nothing in the air.
// `from`: when this screen first heard of a show. What was on its way up by then stays unseen here, so a show heard late
// takes nothing out of the sky either, and brings nothing into it all at once.
export function aloft(shows: readonly (Show & { from?: number })[], now: number): (Burst & { age: number })[] {
  const beats = new Map<number, Burst & { age: number }>();
  for (const show of [...shows].sort((a, b) => a.at - b.at || a.of - b.of)) for (const burst of program(show)) {
    const age = now - burst.opens;
    if (age > -RISE && age < HANG && !beats.has(burst.beat) && burst.opens - RISE >= (show.from ?? 0)) beats.set(burst.beat, { ...burst, age });
  }
  return [...beats.values()].sort((a, b) => a.beat - b.beat);
}

// What a screen draws of it, frame by frame. The room's clock may jump, as when a connection comes back, and a page may
// draw nothing for a while, as in a hidden tab. All that belongs in the gap would open at once: more flashes than is
// safe. So the sky starts over, as for a friend who has only just come: what was in the air is let go, and only what
// goes up from then on is seen. `real`: this screen's own clock, in seconds. Without one no gap is looked for.
export function skywatch() {
  let last: { now: number; real: number } | null = null;
  return (shows: (Show & { from: number })[], now: number, real?: number) => {
    // Drawing by software can take most of a second for a frame, and is not a gap.
    if (last && real !== undefined && (real - last.real > 1 || Math.abs(now - last.now - (real - last.real)) > .05)) {
      for (const show of shows) show.from = now;
    }
    last = real === undefined ? null : { now, real };
    return aloft(shows, now);
  };
}

// How far the evening has come down over the harbour for a show, from 0 to 1: fireworks need a dark sky.
export function nightfall(shows: readonly Show[], now: number) {
  let dark = 0;
  for (const show of shows) {
    const since = now - show.at / 1000;
    const f = Math.min(1, Math.max(0, Math.min(since / 1.6, (lasts(show) - since) / 2.2)));
    dark = Math.max(dark, f * f * (3 - 2 * f));
  }
  return dark;
}
