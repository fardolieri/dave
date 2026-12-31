import { noise, smooth } from '../core/gloam';
import { passage, type StringNote } from '../core/gloamscore';
import type { Heard, Sound } from './gloamtypes';
import { cueAudio } from './sound';

const between = (lo: number, hi: number) => lo + Math.random() * (hi - lo);

// One length of white noise. Its join is just another pair of independent samples. The filters that colour
// it keep running across the join, each at a different speed and from a different place in the noise.
function white(c: BaseAudioContext) {
  const b = c.createBuffer(2, 114731, 24000);
  for (let side = 0; side < 2; side++) {
    const data = b.getChannelData(side);
    for (let i = 0; i < data.length; i++) data[i] = between(-1, 1);
  }
  return b;
}

// The first reflections come back after 30 ms. The two ears hear different ones, losing their top end as they go.
function reflections(c: BaseAudioContext) {
  const b = c.createBuffer(2, Math.ceil(1.7 * c.sampleRate), c.sampleRate);
  for (let side = 0; side < 2; side++) {
    const data = b.getChannelData(side);
    let low = 0;
    for (let i = 0; i < data.length; i++) {
      const t = i / c.sampleRate;
      low += (between(-1, 1) - low) * (.54 / (1 + t * 5));
      data[i] = low * smooth(.03, .08, t) * (1 - t / 1.7) ** 6;
    }
  }
  return b;
}

function island(c: BaseAudioContext, hiss: AudioBuffer, impulse: AudioBuffer) {
  const playing = new Set<AudioScheduledSourceNode>();
  const nodes: AudioNode[] = [];
  function keep<T extends AudioNode>(node: T): T { nodes.push(node); return node; }
  function filter(type: BiquadFilterType, hz: number, q: number) {
    const f = c.createBiquadFilter();
    f.type = type;
    f.frequency.value = hz;
    f.Q.value = q;
    return f;
  }
  function start(source: AudioScheduledSourceNode, at: number, seconds?: number) {
    playing.add(source);
    source.onended = () => { playing.delete(source); source.disconnect(); };
    if (source instanceof AudioBufferSourceNode) source.start(at, between(0, hiss.duration));
    else source.start(at);
    if (seconds !== undefined) source.stop(at + seconds);
  }
  function air() {
    const source = c.createBufferSource();
    source.buffer = hiss;
    source.loop = true;
    return source;
  }
  const mix = keep(c.createGain()), echo = keep(c.createConvolver()), wet = keep(c.createGain());
  const low = keep(filter('highpass', 46, -2)), speech = keep(filter('peaking', 1760, .8));
  const top = keep(filter('lowpass', 5100, -3)), limit = keep(c.createWaveShaper()), out = keep(c.createGain());
  speech.gain.value = -10;
  echo.buffer = impulse;
  wet.gain.value = out.gain.value = 0;
  // Leave the middle to friends' voices. Round off even a close thunderclap before it can drown them out.
  limit.curve = Float32Array.from({ length: 2049 }, (_, i) => .14 * Math.tanh((i / 1024 - 1) / .14));
  mix.connect(echo).connect(wet).connect(low);
  mix.connect(low).connect(speech).connect(top).connect(limit).connect(out).connect(c.destination);

  function bed(type: BiquadFilterType, rate: number, q: number, to: AudioNode = mix) {
    const source = air(), colour = keep(filter(type, 300, q)), level = keep(c.createGain());
    source.playbackRate.value = rate;
    level.gain.value = 0;
    source.connect(colour).connect(level).connect(to);
    start(source, c.currentTime);
    return (at: number, hz: number, gain: number) => {
      colour.frequency.setTargetAtTime(hz, at, .24);
      level.gain.setTargetAtTime(gain, at, .19);
    };
  }
  const fire = keep(c.createStereoPanner());
  fire.connect(mix);
  const wind = bed('bandpass', .64, 1.25), leaves = bed('bandpass', .93, 1.12);
  const sea = bed('lowpass', .77, -2), rain = bed('lowpass', 1.07, -3), flame = bed('bandpass', .56, .8, fire);

  // The same envelope for a string, a whistle and a scuff. End the last little bit of the decay at zero.
  function play(source: AudioScheduledSourceNode, at: number, seconds: number, gain: number, attack: number,
                pan: number, colour?: BiquadFilterNode, to: AudioNode = mix) {
    const level = c.createGain(), end = at + seconds;
    level.gain.setValueAtTime(0, at);
    level.gain.linearRampToValueAtTime(gain, at + attack);
    level.gain.exponentialRampToValueAtTime(gain * .006, end - seconds * .06);
    level.gain.linearRampToValueAtTime(0, end);
    if (colour) source.connect(colour).connect(level);
    else source.connect(level);
    if (pan) {
      const side = c.createStereoPanner();
      side.pan.value = pan;
      level.connect(side).connect(to);
    } else level.connect(to);
    start(source, at, seconds);
  }
  function rush(at: number, hz: number, seconds: number, gain: number, attack: number, pan = 0, to: AudioNode = mix) {
    const source = air(), colour = filter('bandpass', hz, .85);
    source.playbackRate.value = between(.62, 1);
    colour.frequency.setValueAtTime(hz, at);
    colour.frequency.exponentialRampToValueAtTime(hz * .53, at + seconds);
    play(source, at, seconds, gain, attack, pan, colour, to);
  }
  function ring(at: number, from: number, end: number, seconds: number, gain: number, pan: number, attack = .005) {
    const osc = c.createOscillator();
    osc.frequency.setValueAtTime(from, at);
    osc.frequency.exponentialRampToValueAtTime(end, at + seconds * .67);
    play(osc, at, seconds, gain, attack, pan);
  }

  let foot = .09;
  function step(floor: Heard['floor'], hard: number) {
    const at = c.currentTime, strength = (.48 + .52 * hard) * between(.8, 1.1), pitch = between(.8, 1.24);
    foot = -foot;
    rush(at, 138 * pitch, .23, .19 * strength, .009, foot);
    switch (floor) {
      case 'grass':
        rush(at + .021, 840 * pitch, .32, .064 * strength, .038, foot);
        rush(at + .09, 3200 * pitch, .18, .026 * strength, .012, foot);
        break;
      case 'sand':
        rush(at, 420 * pitch, .38, .087 * strength, .05, foot);
        rush(at + .07, 2280 * pitch, .41, .042 * strength, .062, foot);
        break;
      case 'rock':
        rush(at, 780 * pitch, .095, .14 * strength, .004, foot);
        ring(at + .01, 330 * pitch, 275 * pitch, .11, .012 * strength, foot);
        break;
      case 'water':
        rush(at + .025, 1130 * pitch, .53, .12 * strength, .036, foot);
        for (let i = 0; i < 4; i++) {
          const hz = between(220, 520) + i * 95;
          ring(at + .06 * i + between(.01, .05), hz, hz * 2.2, .14, .011 * strength, between(-.33, .33));
        }
    }
  }

  function thunder(metres: number) {
    const at = c.currentTime + metres / 343, near = 1 - smooth(30, 440, metres);
    const strength = 1 / (1 + metres / 750), side = between(-.55, .55);
    if (near) {
      rush(at, 940, .46, .132 * near, .008, side);
      rush(at + .042, 320, 1.3, .22 * near, .018, side);
    }
    for (let i = 0; i < 5; i++) {
      const delay = i * between(.45, .8);
      rush(at + delay, between(78, 140) + 60 * near, 6 - 2 * near, strength * (.24 - .032 * i),
        between(.08, .45) * (1.2 - near), side * (1 - .35 * i));
    }
  }

  function call(at: number, hour: number, rain: number) {
    const pan = between(-.87, .87), gain = between(.003, .007) * (1 - smooth(0, .55, rain));
    if (!gain) return between(4, 9);
    if (hour >= .69 && hour < .84) {
      const hz = between(3100, 3860), count = between(3, 7), gap = between(.057, .09);
      for (let i = 0; i < count; i++) ring(at + i * gap, hz, hz * .96, .054, gain * .46, pan, .012);
      return between(2, 8);
    }
    if (hour < .19 || hour >= .84) {
      const hz = between(330, 530);
      ring(at, hz, hz * 1.13, .52, gain, pan, .14);
      ring(at + .42, hz * 1.07, hz * .88, 1.5, gain * .83, pan, .31);
      return between(36, 82);
    }
    const hz = between(820, 1690), notes = between(1, 4);
    for (let i = 0; i < notes; i++) {
      const f = hz * between(.83, 1.28);
      ring(at, f, f * between(.64, 1.54), between(.13, .35), gain * 1.6, pan, .043);
      at += between(.15, .41);
    }
    return hour < .33 ? between(3, 11) : between(10, 28);
  }

  const string = c.createPeriodicWave([0, 0, 0, 0, 0, 0], [0, 1, .41, .18, .08, .045]);
  function note(at: number, { hz, seconds, gain, bow }: StringNote) {
    const osc = c.createOscillator();
    osc.setPeriodicWave(string);
    osc.frequency.value = hz;
    if (bow) {
      // The bow takes a little while to settle on pitch. A slow swell, with just a little vibrato after it.
      const level = c.createGain(), vibrato = c.createOscillator(), depth = c.createGain();
      vibrato.frequency.value = between(4, 5);
      depth.gain.setValueAtTime(0, at);
      depth.gain.linearRampToValueAtTime(5, at + 2);
      vibrato.connect(depth).connect(osc.detune);
      osc.detune.setValueAtTime(-13, at);
      osc.detune.setTargetAtTime(0, at + .3, .46);
      level.gain.setValueAtTime(0, at);
      level.gain.linearRampToValueAtTime(.017 * gain, at + seconds * .34);
      level.gain.linearRampToValueAtTime(.013 * gain, at + seconds * .63);
      level.gain.linearRampToValueAtTime(0, at + seconds);
      osc.connect(level).connect(mix);
      start(vibrato, at, seconds);
      start(osc, at, seconds);
    } else {
      const pan = between(-.36, .36);
      play(osc, at, seconds, .022 * gain, .014, pan);
      ring(at, hz * 2.013, hz * 2.002, .84, .006 * gain, pan);
    }
  }

  let bird = c.currentTime + between(3, 10), ember = 0, drop = 0;
  let music = c.currentTime + between(42, 105), notes: StringNote[] = [], next = 0;
  const phase = between(0, 300);
  function hear(h: Heard) {
    const at = c.currentTime, t = at + phase, { wood, weather } = h;
    const hill = smooth(10, 37, h.y), shore = 1 - smooth(0, 68, h.shore);
    const heat = (1 - smooth(6, 24, h.fire)) / (1 + (h.fire / 5) ** 2);
    const gust = weather.wind * (.21 + .74 * noise(t * .22, 1) + .31 * noise(t * .73, 2));
    const wave = (.5 + .5 * Math.sin(.94 * t + 2.4 * noise(t * .12, 3))) ** 2 * (.49 + .65 * noise(t * .23, 4));
    const breath = .58 + noise(t * 1.18, 5) * .72;
    wind(at, 128 + gust * 136, (.036 + gust * .056) * (1 + .12 * hill - .36 * wood));
    leaves(at, (430 + 2860 * wood) * (.79 + gust * .35), (.012 + .023 * gust) * (1 - .21 * wood));
    sea(at, 154 + shore * (267 + wave * 1040), (.02 + .017 * shore + (.006 + .016 * shore) * wave) * (1 + .31 * gust));
    rain(at, 4200 - wood * 2700, weather.rain * .027);
    flame(at, 132 + breath * 83, heat * breath * .072);
    fire.pan.setTargetAtTime(h.firePan, at, .07);
    wet.gain.setTargetAtTime((.17 + .22 * weather.mist + .17 * hill) * (1 - .62 * wood), at, .43);
    top.frequency.setTargetAtTime(h.swims ? 425 : 5100, at, .095);

    // Let drops and sparks fall between ticks, too.
    if (at + .1 >= drop && weather.rain > .025) {
      drop = Math.max(at, drop);
      const hz = between(450, 1280) * (1 - .46 * wood), pan = between(-.9, .9);
      const gain = between(.35, 1) * Math.sqrt(weather.rain);
      rush(drop, hz * 2.3, .085, .046 * gain, .003, pan);
      ring(drop, hz, hz * 1.86, .086, .009 * gain, pan);
      drop += between(.052, .29) / weather.rain;
    }
    if (at + .1 >= ember && heat > .012) {
      ember = Math.max(at, ember);
      const pop = Math.random() < .24;
      rush(ember, between(650, 2390), pop ? .18 : .076, heat * (pop ? .078 : .044), .004, 0, fire);
      if (pop) rush(ember + between(.023, .074), 490, .21, heat * .083, .006, 0, fire);
      ember += between(.05, .46) / breath;
    }
    if (at >= bird) bird = at + call(at, h.hour, weather.rain);

    // Book only the next few tenths of a second. After a hidden tab comes back, skip what went by.
    if (!notes.length && at >= music) {
      music = at;
      notes = passage(h.hour);
      next = 0;
    }
    while (next < notes.length && music + notes[next]!.at < at + .32) {
      const n = notes[next++]!, when = music + n.at;
      if (when >= at - .1) note(Math.max(at, when), n);
    }
    if (notes.length && next === notes.length) {
      notes = [];
      music = at + between(155, 310);
    }
  }

  // Half as loud again as it is mixed: a calm wood is still far under a voice.
  function volume(v: number) { out.gain.setTargetAtTime(v * 1.6, c.currentTime, .036); }
  function stop() {
    volume(0);
    for (const source of playing) source.stop(c.currentTime + .32);
    // Also let go if the cues' clock stopped in the fade.
    setTimeout(() => {
      for (const source of playing) source.disconnect();
      playing.clear();
      for (const node of nodes) node.disconnect();
    }, 420);
  }
  return { c, hear, step, thunder, volume, stop };
}

export function createSound(): Sound {
  let world: ReturnType<typeof island> | undefined, floor: Heard['floor'] = 'grass';
  let hiss: AudioBuffer | undefined, impulse: AudioBuffer | undefined;
  let volume = 1, wait = 0, stopped = false;
  function quiet() { world?.stop(); world = undefined; }
  return {
    hear(h) {
      floor = h.floor;
      if (stopped || !volume) return;
      wait -= h.dt;
      if (wait > 0) return;
      wait = .095;
      // A mic test takes the context away. Ask again, even if it wasn't there last time.
      const c = cueAudio(.25);
      if (world && world.c !== c) quiet();
      if (!c) return;
      if (!world) {
        hiss ??= white(c);
        if (impulse?.sampleRate !== c.sampleRate) impulse = reflections(c);
        world = island(c, hiss, impulse);
        world.volume(volume);
      }
      world.hear(h);
    },
    step(hard) { world?.step(floor, hard); },
    thunder(metres) { world?.thunder(metres); },
    volume(v) {
      if (volume === v) return;
      volume = v;
      if (v) world?.volume(v);
      else quiet();
    },
    stop() { stopped = true; quiet(); hiss = impulse = undefined; },
  };
}
