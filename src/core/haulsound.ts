// HAUL's little percussion section: the reel's teeth, water drops, wood and a buoy bell. Mix each sound once,
// then play it as a single short stereo sample. No audio device needed to make one.
import { HEARD } from './haulwave';

export const SAMPLE_RATE = 24000;
const lengths = {
  jackpot: 1.9, surge: 1.4, counter: .72, lanterns: 4.8, quack: .54, chorus: 1.05, thunder: 2.5, warhorn: 1.9, drum: .36, heart: .46, deep: 3.8, cocoa: 2.3,
  rocket: 1.15, firework: 1.5, willow: 2.4, derby: 1.5, cup: 1.9,
  meow: .85, baa: .9, toot: .8, ribbit: .5, clatter: 1.3,
  twister: 3.4, snatch: .26, moo: 1.3,
  peep: .42, hatch: 2,
  splat: .5, rainbow: 2.6,
  bonk: .34, tick: .16, toss: .5, kaboom: 3, hero: 2.3, fanfare: 4.4, blessing: 2.4,
  grind: 1.9, legend: 4.2,
  jingle: .8, noel: 4.7,
  lurk: 2.4, creak: .62, tooth: .5, chomp: 1.1,
  boing: .42, plop: .7, giggle: .8, sneak: 1.9, puff: 1.6, chime: 2.4, overture: 5, roller: 6, whisper: 2.2, boo: 1.4,
  note: .9, doo: .62, tuba: .5, shaker: .12,
  wash: 3, gull: 1.6, bell: 2.6, gust: 3.2, foghorn: 3.4,
  starfall: 1.65, strain: 0.42, dive: 1.55, pearl: 0.42, cast: 0.96, bite: 0.72, reel: 0.29, perfect: 0.4, hook: 0.45, lost: 0.62, gulp: 1.1,
  catch: 0.81, discovery: 1.09, treasure: 1.38, crew: 1.55, upgrade: 0.72, gift: 0.59, rescue: 1.84,
};
export type HaulSound = keyof typeof lengths;

// What the harbour sounds like between casts, and how long until the next of it. Mostly the sea against the hull,
// with gulls by day, a bell buoy at night, a foghorn in the mist and the wind when the weather turns. Each is a sound of its own that ends:
// nothing loops and nothing runs on a hidden page, and all of it is far quieter than a cue. The cues' context stays
// awake 5 s past every sound, so with HAUL open it sleeps a quarter of calm weather and hardly at all in a storm.
export function ambient(storm: boolean, light: 'day' | 'night' | 'mist', roll: number, wait: number): { sound: HaulSound; gain: number; rate: number; next: number } {
  const [sound, gain] = storm ? roll < .6 ? ['gust', .5] as const : ['wash', .55] as const
    : roll >= .22 ? ['wash', .42] as const : ({ day: ['gull', .28], night: ['bell', .3], mist: ['foghorn', .3] } as const)[light];
  return { sound, gain, rate: .9 + .2 * wait, next: storm ? 4000 + 4500 * wait : 6000 + 8000 * wait };
}

export function makeHaulSound(sound: HaulSound) {
  const size = Math.round(lengths[sound] * SAMPLE_RATE);
  const left = new Float32Array(size), right = new Float32Array(size);
  const turn = 2 * Math.PI / SAMPLE_RATE;
  let seed = 8723;
  const noise = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2147483648 - 1;
  };

  // A short attack, followed by a ringing decay. A water bubble rises in pitch as it shrinks.
  function ring(at: number, hz: number, seconds: number, gain: number, pan = 0, end = hz) {
    const start = Math.round(at * SAMPLE_RATE), n = seconds * SAMPLE_RATE;
    const decay = Math.exp(-6 / n);
    let phase = 0;
    for (let i = 0; i < n && start + i < size; i++) {
      phase += turn * (hz + (end - hz) * i / n);
      const v = gain * Math.sin(phase) * Math.min(1, i / 42);
      left[start + i]! += v * (1 - pan);
      right[start + i]! += v * (1 + pan);
      gain *= decay;
    }
  }

  // The difference between two low passes. A moving band for the line cutting air, a wider one for spray.
  function rush(at: number, seconds: number, from: number, to: number, gain: number, attack: number, pan = 0) {
    const start = Math.round(at * SAMPLE_RATE), n = seconds * SAMPLE_RATE;
    let low = 0, high = 0;
    for (let i = 0; i < n && start + i < size; i++) {
      const t = i / n, f = from + (to - from) * t;
      const x = noise();
      high += (x - high) * f;
      low += (x - low) * f * 0.22;
      const v = (high - low) * Math.min(1, t / attack) * (1 - t) ** 2 * gain;
      left[start + i]! += v * (1 - pan);
      right[start + i]! += v * (1 + pan);
    }
  }

  function drop(at: number, hz: number, gain: number, pan: number) {
    ring(at, hz, 0.103, gain, pan, hz * 2.45);
    ring(at, hz * 2.04, 0.05, gain * 0.22, pan, hz * 4);
  }
  function water(at: number, gain: number) {
    rush(at, 0.26, 0.37, 0.081, gain * 0.26, 0.06, -0.15);
    rush(at + 0.039, 0.45, 0.62, 0.048, gain * 0.15, 0.13, 0.22);
    drop(at, 197, gain * 0.21, 0);
    drop(at + 0.058, 323, gain * 0.14, 0.16);
    drop(at + 0.17, 460, gain * 0.082, -0.28);
    drop(at + 0.318, 670, gain * 0.061, 0.25);
    for (let i = 0; i < 40; i++) {
      const t = (i / 40) ** 1.35;
      drop(at + 0.025 + t * 0.45, 760 + 540 * noise() + i * 12, gain * (1 - t) * 0.052, noise() * 0.65);
    }
  }
  function ratchet(at: number, pitch: number, gain: number) {
    rush(at, 0.018, 0.94, 0.5, gain * 0.19, 0.08);
    ring(at, 1350 * pitch, 0.032, gain * 0.14);
    ring(at + 0.004, 470 * pitch, 0.056, gain * 0.12);
  }
  function mallet(at: number, hz: number, gain: number, pan = 0) {
    ring(at, hz, 0.52, gain, pan);
    ring(at, hz * 2.003, 0.24, gain * 0.36, pan);
    ring(at, hz * 4.12, 0.084, gain * 0.22, -pan);
    ring(at + 0.009, hz * 0.998, 0.43, gain * 0.27, -pan);
  }
  // A small bugle: its overtones die away before the note does.
  function bugle(at: number, hz: number, seconds: number, gain: number, pan = 0) {
    [1, .8, .62, .4, .22].forEach((part, i) => ring(at, hz * (i + 1), seconds * (1.7 - .22 * i), gain * part, pan * (i % 2 ? -1 : 1)));
  }
  function bell(at: number, hz: number, gain: number) {
    ring(at, hz, 0.75, gain, -0.13);
    ring(at, hz * 1.006, 0.62, gain * 0.46, 0.23);
    ring(at, hz * 2.72, 0.27, gain * 0.21);
    ring(at, hz * 4.09, 0.14, gain * 0.1);
  }

  // Squeeze a rubber bulb. A raspy reed bends upwards and runs out of air.
  function quack(at: number, hz: number, seconds: number, pan: number) {
    let phase = 0;
    for (let i = 0; i < seconds * SAMPLE_RATE; i++) {
      const t = i / (seconds * SAMPLE_RATE), j = Math.round(at * SAMPLE_RATE) + i;
      phase += turn * hz * (.8 + .48 * Math.min(1, t * 7) - .68 * t + .025 * noise());
      const reed = Math.tanh(3 * Math.sin(phase) + .13 * noise()) + .63 * Math.sin(phase * 2) + .38 * Math.sin(phase * 5);
      const v = .078 * reed * Math.min(1, t * 14) * (1 - t ** 2);
      left[j]! += v * (1 - pan);
      right[j]! += v * (1 + pan);
    }
  }
  // An animal's voice: a buzz of overtones through a mouth that opens and shuts. `hz` and `mouth` say how high it is and
  // where the mouth rings, by how far into the call it is (0 to 1), and `beat` shakes it so many times a second.
  function call(at: number, seconds: number, gain: number, hz: (f: number) => number, mouth: (f: number) => number, beat = 0) {
    let phase = 0, pitch = 0, tones: number[] = [];
    for (let i = 0; i < seconds * SAMPLE_RATE; i++) {
      const f = i / (seconds * SAMPLE_RATE), j = Math.round(at * SAMPLE_RATE) + i;
      // The mouth moves slowly next to the voice.
      if (i % 48 === 0) {
        pitch = hz(f);
        tones = Array.from({ length: Math.min(13, Math.floor(6000 / pitch)) }, (_, k) => Math.exp(-((((k + 1) * pitch - mouth(f)) / 420) ** 2)) + .28 / (k + 1));
      }
      phase += turn * pitch;
      let v = 0;
      for (let k = 0; k < tones.length; k++) v += Math.sin((k + 1) * phase) * tones[k]!;
      v *= gain * Math.min(1, f * 12, (1 - f) * 4) * (beat ? .62 + .38 * Math.sin(turn * beat * i) : 1);
      left[j]! += v;
      right[j]! += v;
    }
  }
  switch (sound) {
    case 'meow':
      call(0, .62, .085, f => 520 + 330 * Math.sin(Math.PI * Math.min(1, f * 1.25)) - 90 * f, f => 700 + 1300 * Math.sin(Math.PI * f) ** 1.5);
      break;
    case 'giggle':
      // Hihihi, by somebody very small, with a last one that slips out.
      [[0, 820], [.11, 900], [.21, 860], [.31, 790], [.5, 980]].forEach(([at, hz], i) => {
        call(at!, .085, .09 - .008 * i, f => hz! * (1 + .22 * Math.sin(Math.PI * f)), f => 2300 - 300 * f);
        rush(at!, .05, .9, .7, .05, .3);
      });
      break;
    case 'baa':
      call(0, .7, .1, f => 345 - 45 * f + 14 * Math.sin(f * 40), f => 620 + 520 * Math.min(1, f * 7) - 180 * f, 8.5);
      break;
    case 'toot':
      // The kettle's on: a whistle that finds its note, and the lid.
      ring(0, 1180, .16, .05, 0, 1560);
      ring(.12, 1560, .5, .085, 0, 1590);
      ring(.12, 1571, .5, .06, .2, 1604);
      rush(.02, .5, .9, .7, .1, .3);
      mallet(.5, 1319, .05, .2);
      mallet(.58, 1480, .035, -.2);
      break;
    case 'ribbit':
      call(0, .13, .13, f => 270 + 120 * f, () => 900, 42);
      call(.17, .2, .15, f => 330 + 190 * f, f => 1000 + 500 * f, 42);
      break;
    case 'clatter':
      // Crockery, coming down one by one, and into the sea with it.
      [1760, 1319, 1568, 1109, 1397].forEach((hz, i) => {
        bell(.02 + .085 * i + .02 * Math.sin(i * 7), hz, .07);
        mallet(.02 + .085 * i, hz / 4, .05, i % 2 ? .25 : -.25);
      });
      water(.5, .85);
      break;
    case 'twister':
      // A roar that comes round and round.
      for (let i = 0; i < 5; i++) rush(i * .56, 1.1, i % 2 ? .05 : .11, i % 2 ? .13 : .04, .6, .45, i % 2 ? .45 : -.45);
      ring(0, 290, 3.3, .022, .3, 620);
      ring(.4, 410, 2.8, .014, -.3, 330);
      break;
    case 'snatch':
      // Something wet, caught.
      drop(0, 340, .2, 0);
      rush(0, .09, .7, .3, .24, .1);
      ring(.03, 880, .16, .07, 0, 1180);
      break;
    case 'moo':
      call(0, 1.25, .085, f => 132 + 44 * Math.sin(Math.PI * Math.min(1, f * 1.3)) - 26 * f, f => 330 + 420 * Math.sin(Math.PI * Math.min(1, f * 1.5)));
      break;
    case 'bonk':
      // A flipper on something big and soft, and how it rings.
      rush(0, .06, .75, .2, .4, .06);
      ring(0, 330, .16, .2, 0, 105);
      ring(.012, 190, .3, .11, .1, 235);
      ring(.02, 1240, .07, .05, -.1);
      break;
    case 'tick':
      // A clock that has had too much coffee, and the hiss of the fuse behind it.
      ring(0, 1560, .05, .17, 0, 1180);
      ring(.004, 3100, .025, .07, .1);
      rush(0, .15, .95, .8, .1, .1, .2);
      break;
    case 'toss':
      // Off with it, through the air, and into somebody's flippers.
      rush(0, .3, .2, .75, .4, .5);
      ring(.02, 300, .3, .09, 0, 760);
      ring(.36, 170, .12, .14, .1, 90);
      break;
    case 'kaboom':
      // The bang, what it does to the harbour, and all that comes down again.
      rush(0, .09, .95, .5, .24, .03);
      ring(0, 96, .9, .18, 0, 26);
      ring(.005, 210, .2, .06, 0, 60);
      rush(.03, .8, .55, .05, .32, .06, -.1);
      rush(.12, 2.4, .11, .012, .85, .08, .15);
      for (let i = 0; i < 9; i++) drop(1.1 + .13 * i + .04 * noise(), 420 + 90 * (i * 5 % 7), .05, .6 * noise());
      break;
    case 'grind':
      // A rock comes up from the bottom of the sea, and the water runs off it.
      for (let i = 0; i < 26; i++) { const f = i / 26, loud = Math.sin(Math.PI * Math.min(1, f + .2)); rush(1.5 * f, .13, .2 + .06 * noise(), .05, .42 * loud, .12, .4 * noise()); ring(1.5 * f, 74 + 9 * noise(), .16, .06 * loud, 0, 58); }
      rush(.9, .95, .6, .08, .13, .3, .2);
      for (let i = 0; i < 7; i++) drop(1.1 + .1 * i, 520 + 110 * (i * 3 % 5), .03, .5 * noise());
      break;
    case 'legend':
      // Metal out of stone, a run up to where it can go no higher, and there the light: a chord that will not end, with bells all over it.
      rush(0, .5, .98, .7, .2, .5);
      [2637, 3520, 4186].forEach((hz, i) => ring(.12 + .03 * i, hz, .8, .03, i - 1));
      [392, 440, 493.88, 523.25, 587.33, 659.25].forEach((hz, i) => bugle(.42 + .085 * i, hz, .09, .034, i % 2 ? .15 : -.15));
      ([[.98, .12, [523.25, 659.25, 783.99]], [1.14, .12, [587.33, 739.99, 880]], [1.3, 2.1, [659.25, 783.99, 1046.5, 1318.51]]] as const).forEach(([at, long, chord]) =>
        chord.forEach((hz, i) => bugle(at, hz, long, .084 / chord.length, .5 * (i / (chord.length - 1)) - .25)));
      [1, .6, .4].forEach((part, i) => ring(1.3, 65.41 * (i + 1), 2.2, .08 * part));
      rush(1.3, 2.2, .9, .5, .07, .01);
      for (let i = 0; i < 16; i++) bell(1.42 + .11 * i, 1046.5 * 2 ** ([0, 7, 12, 16, 19, 24, 16, 12][i % 8]! / 12), .02 * (1 - i / 20));
      break;
    case 'jingle':
      // One glass bauble, and a few bells of a harness with it.
      bell(0, 1567.98, .1);
      ring(0, 3135.96, .35, .05, .2);
      for (let i = 0; i < 4; i++) rush(.035 * i, .06, .98, .8, .12, .1, .4 * noise());
      break;
    case 'noel': {
      // Jingle bells, on bells, with a sleigh trotting along under it and a chord that stays.
      const q = .205;
      let at = .12;
      ([[4, 1], [4, 1], [4, 2], [4, 1], [4, 1], [4, 2], [4, 1], [7, 1], [0, 1.5], [2, .5], [4, 4]] as const).forEach(([tone, long], i) => {
        const hz = 523.25 * 2 ** (tone / 12);
        mallet(at, hz, .085, i % 2 ? .18 : -.18);
        bell(at, 2 * hz, .042);
        at += long * q;
      });
      for (let i = 0; i < 16; i++) { const on = .12 + i * q; rush(on, .1, .99, .78, i % 2 ? .09 : .17, .06, .25); ring(on, 4186 + 160 * noise(), .09, .012, -.2); if (i % 4 === 0) ring(on, i % 8 ? 98 : 130.81, .4, .1); }
      [523.25, 659.25, 783.99, 1046.5].forEach((hz, i) => bugle(.12 + 12 * q, hz, .85, .017, .16 * i - .24));
      for (let i = 0; i < 12; i++) bell(2.75 + .1 * i, 1046.5 * 2 ** ([0, 4, 7, 12, 16, 19][i % 6]! / 12), .016 * (1 - i / 16));
      break;
    }
    case 'lurk':
      // Something is under the boat: two low strings, turn about, ever faster and louder. Then the water breaks.
      [0, .42, .8, 1.12, 1.38, 1.58, 1.74, 1.88].forEach((at, i) => {
        const hz = i % 2 ? 87.31 : 82.41;
        [1, .7, .5, .34, .2].forEach((part, k) => ring(at, hz * (k + 1), .3, (.06 + .011 * i) * part, k % 2 ? .15 : -.15));
      });
      rush(1.95, .42, .5, .06, .3, .12);
      break;
    case 'creak': {
      // A tooth that will not come: it sticks and slips, a little higher every time.
      let phase = 0, stick = 0;
      for (let i = 0; i < .6 * SAMPLE_RATE; i++) {
        const f = i / (.6 * SAMPLE_RATE);
        stick += (26 + 34 * f) / SAMPLE_RATE;
        phase += turn * (430 + 420 * f + 60 * Math.sin(f * 31));
        const v = .19 * Math.exp(-5 * (stick % 1)) * (Math.sin(phase) + .5 * Math.sin(2.7 * phase)) * Math.min(1, f * 14, (1 - f) * 14);
        left[i]! += v * .9;
        right[i]! += v * 1.1;
      }
      break;
    }
    case 'tooth':
      // Out it comes, like a cork.
      ring(0, 240, .09, .24, 0, 900);
      rush(0, .05, .8, .3, .2, .1);
      mallet(.07, 1046.5, .1, .15);
      mallet(.14, 1568, .08, -.15);
      break;
    case 'chomp':
      // Two rows of teeth, and all the water that was between them.
      rush(0, .05, .95, .4, .34, .05);
      ring(0, 150, .4, .17, 0, 38);
      ring(0, 900, .05, .08, .2, 300);
      ring(.02, 1450, .06, .05, -.2, 700);
      water(.07, .75);
      break;
    case 'hero':
      // Up through the chord to a high note that is held, over a drum.
      ([[0, 392, .1], [.13, 523.25, .1], [.26, 659.25, .1], [.39, 783.99, .26], [.7, 659.25, .1], [.83, 1046.5, .8]] as const).forEach(([at, hz, long], i) =>
        bugle(at, hz, long, .05, i % 2 ? .2 : -.2));
      bugle(.83, 659.25, .75, .032, -.25);
      bugle(.83, 783.99, .75, .032, .25);
      for (const at of [0, .39, .83]) { ring(at, 98, .4, .2, 0, 70); rush(at, .09, .3, .1, .16, .06); }
      for (let i = 0; i < 6; i++) bell(.95 + .11 * i, 2093 * 2 ** ([0, 4, 7, 12, 7, 12][i]! / 12), .018);
      break;
    case 'boing': {
      // A flipper on a ball full of air: a slap, a C, and the skin of it that goes on wobbling.
      rush(0, .035, .6, .25, .34, .08);
      ring(0, 130.81, .12, .15, 0, 95);
      let phase = 0;
      for (let i = 0; i < .4 * SAMPLE_RATE; i++) {
        const t = i / SAMPLE_RATE;
        phase += turn * 261.63 * (1 + .5 * Math.exp(-t * 38) + .05 * Math.sin(t * 115) * Math.exp(-t * 6));
        const v = .2 * (Math.sin(phase) + .35 * Math.sin(2 * phase)) * Math.min(1, t * 220) * Math.min(1, (.4 - t) * 20) * Math.exp(-t * 9);
        left[i]! += v;
        right[i]! += v;
      }
      break;
    }
    case 'sneak':
      // On tiptoe: plucked strings, two steps up and a look around, three times.
      ([[0, 146.83], [.17, 174.61], [.6, 164.81], [.77, 196], [1.2, 174.61], [1.37, 207.65]] as const).forEach(([at, hz], i) => {
        ring(at, hz, .26, .2, i % 2 ? .3 : -.3);
        ring(at, 2 * hz, .13, .09, i % 2 ? .3 : -.3);
        rush(at, .012, .7, .4, .12, .2);
      });
      break;
    case 'plop':
      water(0, 1.1);
      drop(.13, 300, .09, -.2);
      drop(.24, 440, .06, .25);
      break;
    case 'puff':
      // Somebody blows up something of rubber in three breaths, and it squeaks.
      [0, .42, .84].forEach((at, i) => {
        rush(at, .34, .16 + .05 * i, .5 + .1 * i, .3, .16, i % 2 ? .1 : -.1);
        ring(at + .2, 610 + 130 * i, .13, .035, .1, 820 + 170 * i);
      });
      water(1.12, .5);
      break;
    case 'overture': {
      // The lights go down: a deep note that grows, a chord that opens over it bit by bit, and a cymbal as all of it is there.
      const rise = (at: number, hz: number, seconds: number, gain: number, pan = 0) => {
        const start = Math.round(at * SAMPLE_RATE), n = seconds * SAMPLE_RATE;
        for (let i = 0; i < n && start + i < size; i++) {
          const f = i / n, v = gain * Math.min(1, f * 1.6) ** 2 * Math.min(1, (1 - f) * 5) * (Math.sin(turn * hz * i) + .4 * Math.sin(turn * hz * 1.004 * i) + .2 * Math.sin(turn * hz * 2 * i));
          left[start + i]! += v * (1 - pan);
          right[start + i]! += v * (1 + pan);
        }
      };
      [1, 2, 3].forEach(part => rise(0, 65.41 * part, 4.9, .1 / part));
      ([[.5, 196], [1.1, 261.63], [1.7, 329.63], [2.3, 392], [2.9, 523.25]] as const).forEach(([at, hz], i) => rise(at, hz, 4.8 - at, .05, .3 * (i % 2 ? 1 : -1)));
      rush(2.2, 2.7, .9, .97, .09, 1.1);
      [1046.5, 1318.51, 1567.98].forEach((hz, i) => bell(3.3 + .12 * i, hz, .03));
      break;
    }
    case 'chime':
      // A music box, on a C like the rest of the band: a tooth of steel, plucked, that nobody damps.
      ring(0, 1046.5, 2.3, .11);
      ring(0, 2093, 1.3, .035, .2);
      ring(0, 5620, .22, .02, -.2);
      ring(0, 523.25, 1.6, .03);
      break;
    // The band (core/haultune.ts), each on a C: every other note is the same sample, faster or slower.
    case 'note':
      // A steel pan: its octave and a fifth ring along, and die away first.
      ring(0, 523.25, .85, .19);
      ring(0, 1046.5, .5, .085, -.2);
      ring(0, 1569.75, .3, .04, .2);
      ring(0, 2616, .06, .05);
      break;
    case 'doo': {
      // A fish that sings: round lips, a bubble before it, and a little shake once it holds the note.
      drop(0, 300, .05, 0);
      let phase = 0;
      for (let i = 0; i < .6 * SAMPLE_RATE; i++) {
        const t = i / SAMPLE_RATE;
        phase += turn * 523.25 * (1 - .06 * Math.exp(-t * 45) + .007 * Math.sin(t * 36) * Math.min(1, t * 4));
        const v = .14 * (Math.sin(phase) + .42 * Math.sin(2 * phase) + .16 * Math.sin(3 * phase)) * Math.min(1, t * 32) * Math.min(1, (.6 - t) * 7) * (.6 + .4 * Math.exp(-t * 5));
        left[i]! += v;
        right[i]! += v;
      }
      break;
    }
    case 'tuba':
      // Enough over it to be heard on a phone's speaker.
      [1, .75, .5, .3, .16].forEach((part, i) => ring(0, 130.81 * (i + 1), .44 - .05 * i, .12 * part));
      break;
    case 'shaker':
      rush(0, .11, .95, .6, .3, .12);
      break;
    case 'splat':
      // A wet slap, and what runs off it.
      rush(0, .13, .6, .12, .55, .04);
      ring(0, 210, .12, .19, 0, 90);
      drop(.09, 420, .09, -.2);
      drop(.17, 610, .06, .25);
      drop(.28, 880, .04, -.1);
      break;
    case 'fanfare':
      // Four trumpets over kettledrums: a call, its answer higher up, and a chord that stands.
      ([[0, .3, [392, 523.25]], [.36, .1, [392, 523.25]], [.48, .1, [392, 523.25]], [.6, .62, [523.25, 659.25, 783.99]], [1.3, .1, [493.88, 587.33, 783.99]], [1.42, .1, [523.25, 659.25, 783.99]],
        [1.54, .5, [587.33, 698.46, 880]], [2.1, .12, [587.33, 783.99, 987.77]], [2.26, 1.1, [523.25, 659.25, 783.99, 1046.5]]] as const).forEach(([at, long, chord]) =>
        chord.forEach((hz, i) => bugle(at, hz, long, .078 / chord.length, .45 * (i / (chord.length - 1)) - .22)));
      for (const [at, hz] of [[.6, 130.81], [1.54, 87.31], [2.1, 98], [2.26, 65.41]] as const) [1, .6, .5, .3].forEach((part, i) => ring(at, hz * (i + 1), 1.5, .07 * part));
      for (const [at, gain] of [[0, .14], [.6, .16], [1.54, .13], [2.1, .1], [2.26, .2]] as const) { ring(at, 98, .5, gain, 0, 66); rush(at, .09, .3, .08, .12, .05); }
      for (let i = 0; i < 9; i++) ring(1.76 + .055 * i, 98, .16, .02 + .009 * i, 0, 74);
      rush(2.26, 2, .9, .5, .1, .012);
      break;
    case 'blessing':
      // Bells from high up come down on you, and a warm chord to stand in.
      for (let i = 0; i < 14; i++) bell(.07 * i, 3135.96 * 2 ** (-[0, 3, 5, 8, 12, 15, 17, 20, 24, 27, 29, 32, 36, 36][i]! / 12), .05 - .0012 * i);
      [261.63, 392, 523.25, 659.25, 783.99].forEach((hz, i) => ring(.55 + .03 * i, hz, 1.7, .085, -.4 + .2 * i));
      ring(.55, 130.81, 1.6, .1);
      break;
    case 'rainbow':
      // A harp up through six strings, one for every colour, and the chord of them.
      [523.25, 587.33, 659.25, 783.99, 880, 1046.5].forEach((hz, i) => { mallet(.1 * i, hz, .15, -.5 + .2 * i); bell(.1 * i, hz * 2, .025); });
      [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((hz, i) => ring(.68 + .02 * i, hz, 1.8, .075, -.4 + .2 * i));
      for (let i = 0; i < 12; i++) ring(.7 + .1 * i, 2093 * 2 ** ((i * 7 % 12) / 12), .3, .016, Math.sin(i * 2.4) * .6);
      break;
    case 'peep':
      ring(0, 2150, .11, .15, -.1, 3300);
      ring(0, 4300, .07, .03, -.1, 6600);
      ring(.13, 3250, .22, .16, .1, 2250);
      ring(.13, 6500, .1, .03, .1, 4500);
      break;
    case 'hatch':
      // It taps from inside, cracks (core/haulchick.ts, `OUT`), and says hello.
      [.12, .3, .62, .74, .94].forEach((at, i) => { mallet(at, 1050 + 130 * i, .05 + .012 * i, i % 2 ? .2 : -.2); rush(at, .03, .9, .5, .2, .1); });
      rush(1.1, .16, .85, .3, .4, .05);
      mallet(1.1, 720, .1);
      ring(1.3, 2050, .12, .13, -.1, 3200);
      ring(1.44, 3150, .2, .14, .1, 2300);
      ring(1.7, 2300, .11, .1, .1, 3400);
      break;
    case 'jackpot':
      // Ratchet up through the count, then resolve into a low impact and a wide bell chord.
      water(0, .74);
      for (let i = 0; i < 18; i++) {
        const t = i / 18;
        ratchet(.04 + .71 * t ** 1.35, .9 + t, .31);
        ring(.04 + .71 * t ** 1.35, 620 * 2 ** (t * 1.82), .095, .059, .28 * Math.sin(2.4 * i));
      }
      rush(.24, .69, .08, .7, .14, .8);
      ring(.73, 142, .6, .129, 0, 42);
      for (const hz of [220, 330, 554, 660]) mallet(.75, hz, .055);
      bell(.79, 880, .091);
      bell(.92, 1318, .075);
      break;
    case 'heart':
      // Two thumps, low enough to be felt, with enough above them for a phone's speaker to say them at all.
      ring(0, 150, .13, .2, 0, 52);
      ring(0, 310, .045, .05, 0, 150);
      ring(.17, 120, .17, .16, 0, 44);
      ring(.17, 250, .045, .04, 0, 120);
      break;
    case 'deep': {
      // A call from far below: it swells out of nothing, bends upward and sinks away, with a breath of water over it.
      // The tones above the lowest are for a phone's speaker, which has no bass to say it with.
      const n = SAMPLE_RATE * 3.6;
      let phase = 0;
      for (let i = 0; i < n; i++) {
        const t = i / n, pan = .3 * Math.sin(t * 3);
        phase += turn * (58 + 34 * Math.sin(Math.PI * t) ** 2 - 14 * t);
        const v = Math.sin(Math.PI * t) ** 1.5 * (1 + .2 * Math.sin(t * 40))
          * (.13 * Math.sin(phase) + .06 * Math.sin(2 * phase) + .03 * Math.sin(3 * phase + 1));
        left[i]! += v * (1 - pan);
        right[i]! += v * (1 + pan);
      }
      rush(.2, 3.2, .02, .006, .5, .4);
      break;
    }
    case 'cocoa':
      // Poured into a mug, which sounds higher the fuller it gets, then set down with two warm notes.
      rush(0, 1.15, .1, .34, .3, .2, -.1);
      for (let i = 0; i < 13; i++) drop(.09 + i * .072, 330 + i * 38 + 40 * noise(), .05, .2 * noise());
      mallet(1.16, 277, .1, -.12);
      mallet(1.42, 415, .085, .14);
      ring(1.16, 139, 1, .06);
      break;
    case 'rocket':
      // A hiss that thins out as it climbs, with a whistle in it.
      rush(0, 1.05, .5, .9, .26, .12, -.1);
      ring(.05, 620, 1, .06, .12, 1750);
      ring(.05, 1244, .8, .018, -.12, 3400);
      break;
    case 'firework':
    case 'willow':
      // The bang, its echo off the islands, and the sparks. A willow's crackle all the way down.
      ring(0, 132, .5, .2, 0, 38);
      ring(0, 260, .12, .1, 0, 90);
      rush(0, .5, .62, .06, .42, .03, -.12);
      rush(.2, 1.1, .13, .02, .55, .16, .3);
      for (let i = 0; i < (sound === 'willow' ? 90 : 22); i++) {
        const t = i / (sound === 'willow' ? 90 : 22);
        const when = .22 + (sound === 'willow' ? 1.95 : .95) * t + .02 * noise();
        rush(when, .016, .98, .7, (sound === 'willow' ? .34 : .2) * (1 - t) ** .6 * (.6 + .4 * noise()), .05, .7 * noise());
      }
      break;
    // The harbour between casts. Each is played far quieter than a cue (haul.ts).
    case 'derby':
      // To your rods.
      ([[0, 392], [.12, 523], [.24, 659], [.36, 784], [.62, 659], [.74, 784]] as const).forEach(([at, hz], i) =>
        bugle(at, hz, i === 5 ? .44 : i === 3 ? .16 : .08, .062, i % 2 ? .2 : -.2));
      break;
    case 'cup':
      ([[0, 523], [.14, 523], [.28, 523], [.42, 698], [.7, 523], [.84, 698]] as const).forEach(([at, hz], i) =>
        bugle(at, hz, i === 5 ? .62 : .1, .058, i % 2 ? .2 : -.2));
      bugle(.84, 880, .6, .035, .25);
      bell(.86, 1397, .07);
      bell(1.02, 2093, .045);
      break;
    case 'wash':
      // A swell lifts the hull, breaks along it and runs out as foam.
      rush(0, 2.7, .03, .16, 2.2, .45, -.15);
      rush(.95, 1.9, .34, .08, .5, .3, .2);
      break;
    case 'whisper':
      // Whoooo, with more breath than voice, from right behind one ear.
      call(.05, 2, .034, f => 262 + 96 * Math.sin(Math.PI * Math.min(1, f * 1.15)) + 5 * Math.sin(f * 62), f => 420 + 260 * Math.sin(Math.PI * f));
      rush(0, 2.1, .1, .2, .5, .5, .45);
      ring(.3, 740, 1.5, .012, .5, 560);
      break;
    case 'boo':
      // BOO! And whoever it was meant for hears their own heart.
      rush(0, .1, .6, .3, .3, .1);
      call(0, .62, .085, f => 300 + 170 * Math.exp(-f * 9) - 90 * f, f => 380 + 260 * Math.exp(-f * 5), 0);
      call(.01, .6, .048, f => 451 + 255 * Math.exp(-f * 9) - 135 * f, f => 620 - 180 * f);
      ring(0, 92, .5, .1, 0, 46);
      ring(.78, 62, .16, .16); ring(.95, 54, .2, .12);
      break;
    case 'roller': {
      // The big wave (haulwave.ts): a rumble that comes nearer, bursts as it is under the boat, and runs off behind. It is long and deep, so
      // only every other sample is made, and the one between is halfway.
      let low = 0, deep = 0, hiss = 0;
      for (let i = 2; i < size; i += 2) {
        const t = i / SAMPLE_RATE - HEARD, near = t < 0 ? Math.exp(t * .45) * Math.min(1, i / SAMPLE_RATE) : Math.exp(-t * 1.5) * Math.min(1, (size - i) / SAMPLE_RATE);
        const x = noise();
        low += (x - low) * (.024 + .1 * near);
        deep += (low - deep) * .04;
        hiss += (x - hiss) * .7;
        const v = near * (.75 * (low - deep) + .05 * near * (x - hiss)), pan = .35 * Math.sin(t * 1.3);
        left[i] = v * (1 - pan);
        right[i] = v * (1 + pan);
        left[i - 1] = (left[i - 2]! + left[i]!) / 2;
        right[i - 1] = (right[i - 2]! + right[i]!) / 2;
      }
      rush(HEARD - .12, 2.4, .5, .06, .34, .06, .15);
      break;
    }
    case 'gull':
      // Two birds, one nearer than the other: each cry climbs and then falls away.
      for (const [at, gain, pan] of [[0, .12, -.3], [.52, .1, -.3], [.98, .07, .3]] as const) {
        ring(at, 1650, .15, gain * .8, pan, 2150);
        ring(at + .13, 2150, .3, gain, pan, 1280);
      }
      break;
    case 'bell':
      // A buoy's bell, struck once by the swell and once more, softer, as it rolls back.
      for (const [at, gain] of [[0, 1], [1.15, .55]] as const) {
        ring(at, 587, 1.35, .1 * gain, .25);
        ring(at, 1197, 1, .06 * gain, .25);
        ring(at, 1873, .6, .035 * gain, .25);
      }
      break;
    case 'foghorn': {
      // Two notes from somewhere out there, the second one lower. What is left of them comes back off the islands.
      let phase = 0;
      const n = 2.6 * SAMPLE_RATE, back = Math.round(.42 * SAMPLE_RATE);
      for (let i = 0; i < n; i++) {
        const t = i / n, low = 1 / (1 + Math.exp(-(t - .52) * 90)), swell = Math.min(1, t / .12) ** 2 * Math.min(1, (1 - t) / .3) ** 2;
        phase += turn * (156 - 39 * low);
        const v = .2 * swell * (1 - .4 * Math.exp(-(((t - .52) / .03) ** 2)))
          * (Math.sin(phase) + .55 * Math.sin(2 * phase) + .3 * Math.sin(3 * phase) + .12 * Math.sin(5 * phase));
        left[i]! += v; right[i]! += .8 * v;
        left[i + back]! += .1 * v; right[i + back]! += .22 * v;
      }
      break;
    }
    case 'gust':
      // Wind over open water: it leans in, whistles in the rigging and drops.
      rush(0, 3, .015, .09, 2.6, .5, -.2);
      rush(.5, 2.3, .14, .04, .6, .4, .25);
      ring(.9, 730, 1.5, .012, .3, 810);
      break;
    case 'thunder':
      // The crack is close and comes first. The rumble rolls away under it, from one side to the other.
      rush(0, .11, .95, .45, .27, .04);
      rush(.03, .55, .5, .07, .25, .05, -.25);
      rush(.12, 2.3, .1, .012, 1.1, .07, .2);
      ring(.01, 82, 1.5, .065, 0, 30);
      ring(.36, 58, 1.7, .05, -.3, 27);
      ring(.85, 49, 1.5, .035, .3, 29);
      break;
    case 'warhorn':
      // Two horns a fifth apart swell out of a drum, as from a ship beyond the horizon.
      ring(0, 98, .55, .14, 0, 43);
      rush(0, .09, .6, .12, .24, .05);
      for (const [at, hz, pan] of [[.06, 73.4, -.28], [.11, 110, .28]] as const) {
        const n = SAMPLE_RATE * 1.7;
        let phase = 0;
        for (let i = 0; i < n; i++) {
          const t = i / n, j = Math.round(at * SAMPLE_RATE) + i;
          phase += turn * hz * (1 + .005 * Math.sin(t * 34));
          // The horn brightens as it is blown harder.
          const brass = Math.sin(phase) + .5 * Math.sin(2 * phase) + (.36 * Math.sin(3 * phase) + .22 * Math.sin(4 * phase)) * Math.sin(Math.PI * t);
          const v = .044 * brass * Math.min(1, t * 6) * Math.sin(Math.PI * Math.min(1, t * 1.02)) ** .5;
          left[j]! += v * (1 - pan);
          right[j]! += v * (1 + pan);
        }
      }
      break;
    case 'drum':
      ring(0, 108, .33, .15, 0, 45);
      rush(0, .05, .62, .2, .17, .1);
      break;
    case 'quack':
      quack(0, 348, .29, -.09);
      drop(.28, 395, .095, .23);
      break;
    case 'chorus':
      quack(0, 294, .23, -.21);
      quack(.24, 440, .15, .26);
      quack(.44, 587, .12, .15);
      quack(.64, 174, .31, -.12);
      break;
    case 'lanterns':
      // Alternating voices rise from below the water, with a bright octave hanging above each one.
      [185, 277, 370, 466, 554, 740, 932].forEach((hz, i) => {
        const pan = i % 2 ? .38 : -.38;
        const at = i * .39;
        ring(at, hz, 2.3, .082, pan, hz * 1.018);
        ring(at + .023, hz * 1.004, 2.2, .058, -pan);
        bell(at + .21, hz * 2, .036);
      });
      break;
    case 'surge':
      // The ratchet runs out, then a second thump as the fish falls back into the water.
      water(0, .65);
      for (let i = 0; i < 10; i++) ratchet(.029 * i + .003 * i * i, 1.4 - i * .086, .32);
      for (const at of [.02, .27, 1.07]) ring(at, 138, .42, .14, 0, 47);
      rush(.72, .66, .05, .5, .47, .37);
      break;
    case 'counter':
      ratchet(0, .71, .76);
      ring(0, 244, .43, .14, 0, 54);
      mallet(.028, 554, .12, -.23);
      mallet(.091, 831, .14, .23);
      bell(.132, 1109, .084);
      break;
    case 'starfall':
      rush(0, 1.55, .045, .63, .18, .32);
      [1480, 1109, 988, 740, 554].forEach((hz, i) => {
        ring(.105 * i, hz, .65, .072, .6 - i * .3, hz * .92);
        drop(.54 + .088 * i, hz / 2, .082, i * .3 - .6);
      });
      bell(.84, 1480, .058);
      break;
    case 'rescue':
      // The calf calls up through the water. A lower voice answers from the other side.
      for (const [at, hz, pan] of [[0, 370, -.32], [.62, 185, .32]] as const) {
        let phase = 0;
        for (let i = 0; i < SAMPLE_RATE * 1.12; i++) {
          const t = i / (SAMPLE_RATE * 1.12);
          phase += turn * hz * (.84 + .46 * Math.sin(t * 3.8) + .018 * Math.sin(39 * t));
          const v = (.118 * Math.sin(phase) + .036 * Math.sin(2 * phase)) * Math.sin(Math.PI * t) ** 2;
          const j = Math.round(at * SAMPLE_RATE) + i;
          left[j]! += v * (1 - pan);
          right[j]! += v * (1 + pan);
        }
      }
      bell(.02, 1109, .069);
      bell(.18, 1480, .057);
      break;
    case 'strain':
      ring(0, 320, 0.39, 0.16, 0, 90);
      rush(0, 0.27, 0.65, 0.15, 0.38, 0.06);
      break;
    case 'dive':
      water(0, 0.93);
      rush(0, 1.45, 0.28, 0.02, 0.54, 0.17);
      for (let i = 0; i < 6; i++) ring(i * .115, 370 - i * 49, .81, .105, Math.sin(i * 2) * .32, 90);
      break;
    case 'pearl':
      drop(0, 611, .145, -.2);
      mallet(.025, 740, .113, .2);
      break;
    case 'cast':
      ratchet(0, 0.7, 0.93);
      rush(0.01, 0.35, 0.08, 0.49, 0.42, 0.28, -0.21);
      ring(0.03, 610, 0.42, 0.034, -0.14, 1540);
      for (let i = 0; i < 13; i++) ratchet(0.055 + i * 0.012 + i * i * 0.0012, 1.36 - i * 0.05, 0.41 - i * 0.019);
      water(0.43, 0.91); // the bobber lands
      break;
    case 'bite':
      drop(0, 365, 0.19, 0.12);
      bell(0.025, 740, 0.093);
      bell(0.146, 988, 0.105);
      break;
    case 'reel':
    case 'perfect':
      for (let i = 0; i < 5; i++) ratchet(i * 0.046 - i * i * 0.003, 0.78 + i * 0.09, 0.85 - i * 0.09);
      ring(0.005, 167, 0.18, 0.123, 0, 110);
      if (sound === 'perfect') {
        mallet(0.016, 494, 0.13, -0.13);
        mallet(0.08, 740, 0.116, 0.13);
      }
      break;
    case 'hook':
      ratchet(0, 0.55, 1);
      ratchet(0.073, 0.85, 0.9);
      mallet(0.075, 185, 0.18);
      break;
    case 'gulp':
      // The water is drawn in, jaws shut on it, and a big body goes down with it.
      rush(0, .34, .06, .5, .4, .8);
      ring(.3, 210, .5, .24, 0, 46);
      ring(.3, 420, .12, .1, 0, 120);
      water(.33, .9);
      for (let i = 0; i < 5; i++) drop(.52 + i * .09, 240 + 70 * i, .08 - i * .012, i % 2 ? .3 : -.3);
      break;
    case 'lost':
      rush(0, 0.36, 0.45, 0.03, 0.31, 0.14);
      for (let i = 0; i < 4; i++) drop(i * 0.11, 560 - 120 * i, 0.11 - i * 0.017, 0.15 - i * 0.1);
      break;
    case 'upgrade':
      ratchet(0, 0.62, 1);
      ratchet(0.071, 1.22, 0.76);
      mallet(0.086, 370, 0.15);
      bell(0.177, 1109, 0.092);
      break;
    case 'gift':
      drop(0, 554, 0.16, -0.17);
      mallet(0.07, 740, 0.14);
      mallet(0.16, 1109, 0.11, 0.17);
      break;
    default: {
      // The same little tune opens out as the catch gets bigger. Leave the first instant to the last reel click.
      const crew = sound === 'crew';
      const notes = crew ? [185, 277, 370, 494, 622, 740, 1109] : sound === 'treasure' ? [277, 370, 494, 622, 740, 988]
        : sound === 'discovery' ? [370, 494, 622, 740] : [370, 494, 740];
      water(0.05, crew ? 1.05 : 0.81);
      mallet(0.107, crew ? 92.5 : 185, 0.165);
      notes.forEach((f, i) => mallet(0.12 + i * (crew ? 0.105 : 0.085), f, 0.131, i % 2 ? 0.21 : -0.21));
      if (sound !== 'catch') bell(0.17 + notes.length * 0.098, crew ? 1480 : 1109, 0.079);
    }
  }

  // A pair of quiet, uneven reflections, and a short fade so even the longest bell ends at zero.
  for (let i = 0; i < size; i++) {
    const fade = Math.min(1, (size - i - 1) / 720);
    left[i] = (left[i]! + (right[i - 1559] ?? 0) * 0.14) * fade;
    right[i] = (right[i]! + (left[i - 2207] ?? 0) * 0.12) * fade;
  }
  return { left, right };
}
