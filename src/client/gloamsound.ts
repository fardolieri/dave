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
  // Leave the middle to friends' voices. Only round off the tops of the loudest sounds. A clap of
  // thunder can reach -5 dB without turning down the wind that follows it.
  mix.gain.value = 5.3;
  limit.curve = Float32Array.from({ length: 2049 }, (_, i) => {
    const x = i / 1024 - 1, over = Math.abs(x) - .31;
    return over <= 0 ? x : Math.sign(x) * (.31 + .25 * Math.tanh(over / .25));
  });
  mix.connect(echo).connect(wet).connect(low);
  mix.connect(low).connect(speech).connect(top).connect(limit).connect(out).connect(c.destination);

  // Shut out the weather at the door, even a roll of thunder already on its way.
  const outside = keep(c.createGain()), walls = keep(filter('lowpass', c.sampleRate / 2, -3));
  const roof = keep(c.createGain());
  roof.gain.value = 0;
  roof.connect(mix);
  outside.connect(walls).connect(mix);
  // Two short, dark returns from the timber in place of the long echo outdoors.
  const room = keep(c.createGain()), timber = keep(filter('lowpass', 1180, -3));
  room.gain.value = 0;
  mix.connect(room).connect(timber);
  for (const seconds of [.017, .031]) {
    const bounce = keep(c.createDelay(.04));
    bounce.delayTime.value = seconds;
    timber.connect(bounce).connect(low);
  }

  function bed(type: BiquadFilterType, rate: number, q: number, to: AudioNode = outside) {
    const source = air(), colour = keep(filter(type, 300, q)), level = keep(c.createGain());
    source.playbackRate.value = rate;
    level.gain.value = 0;
    source.connect(colour).connect(level).connect(to);
    start(source, c.currentTime);
    return (at: number, hz: number, gain: number) => {
      // Drift through the noise so even the steady parts of the wind don't repeat.
      source.playbackRate.setTargetAtTime(rate * (.9 + .2 * noise(at * .43, rate * 10)), at, .3);
      colour.frequency.setTargetAtTime(hz, at, .24);
      level.gain.setTargetAtTime(gain, at, .19);
    };
  }
  const fire = keep(c.createStereoPanner());
  fire.connect(mix);
  const wind = bed('bandpass', .64, 1.25), leaves = bed('bandpass', .93, 1.12);
  const sea = bed('lowpass', .77, -2), foam = bed('bandpass', .87, .92);
  const rain = bed('lowpass', 1.07, -3), flame = bed('bandpass', .56, .8, fire);
  const thatch = bed('bandpass', .71, 1.2, roof);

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
  function ring(at: number, from: number, end: number, seconds: number, gain: number, pan: number, attack = .005, to: AudioNode = mix) {
    const osc = c.createOscillator();
    osc.frequency.setValueAtTime(from, at);
    osc.frequency.exponentialRampToValueAtTime(end, at + seconds * .67);
    play(osc, at, seconds, gain, attack, pan, undefined, to);
  }
  function bend(at: number, hz: number, length: number, gain: number, pan: number, to: AudioNode) {
    const colour = filter('bandpass', hz, 13);
    colour.frequency.setValueAtTime(hz, at);
    colour.frequency.linearRampToValueAtTime(hz * 1.16, at + length * .31);
    colour.frequency.linearRampToValueAtTime(hz * .88, at + length);
    play(air(), at, length, gain, length * .27, pan, colour, to);
  }

  let foot = .12, lastStep = -1;
  function step(floor: Heard['floor'], hard: number) {
    // A change of pace can move the stride counter several times in a tenth of a second.
    const at = c.currentTime;
    if (at - lastStep < .16) return;
    lastStep = at;
    const strength = (.32 + .8 * hard) * between(.85, 1.09), pitch = between(.83, 1.19);
    const toe = at + between(.055, .105) * (1.25 - .45 * hard);
    foot = -foot;
    // The heel takes the weight first. What gives way under the toes comes a little later.
    rush(at, (184 - 58 * hard) * pitch, .29, .22 * strength, .022, foot);
    switch (floor) {
      case 'grass':
        rush(at + .014, 720 * pitch, .35, .074 * strength, .046, foot);
        rush(toe, between(2200, 3600), .27, .036 * strength, between(.024, .065), foot);
        break;
      case 'sand':
        rush(at, 390 * pitch, .43, .105 * strength, .061, foot);
        rush(toe, 1650 * pitch, between(.35, .52), .052 * strength, .094, foot);
        break;
      case 'rock':
        rush(at, 740 * pitch, .16, .134 * strength, .012, foot);
        ring(at, 295 * pitch, 254 * pitch, .15, .017 * strength, foot, .013);
        rush(toe, 480 * pitch, .19, .069 * strength, .015, foot);
        break;
      case 'boards':
        // The plank rings in two places, then sometimes complains as the foot rolls forward.
        ring(at, 178 * pitch, 164 * pitch, .28, .024 * strength, foot, .01);
        ring(at + .003, 464 * pitch, 450 * pitch, .126, .015 * strength, foot, .008);
        if (Math.random() < .38) bend(toe, between(360, 680), between(.17, .39), .102 * strength, foot, mix);
        break;
      case 'water':
        rush(at + .012, 520 * pitch, .42, .11 * strength, .041, foot);
        rush(toe, 1850 * pitch, .51, .066 * strength, .058, foot);
        for (let i = 0; i < 3; i++) {
          const hz = between(220, 520) + i * 95;
          ring(toe + .065 * i + between(0, .04), hz, hz * 1.73, .13, .009 * strength, foot + between(-.2, .2), .01);
        }
    }
  }

  function thunder(metres: number) {
    const at = c.currentTime + metres / 343, near = 1 - smooth(30, 440, metres);
    const strength = 1.32 / (1 + metres / 750), side = between(-.55, .55);
    if (near) {
      rush(at, 940, .46, .21 * near, .008, side, outside);
      rush(at + .042, 320, 1.3, .34 * near, .018, side, outside);
    }
    for (let i = 0; i < 5; i++) {
      const delay = i * between(.45, .8);
      rush(at + delay, between(78, 140) + 60 * near, 6 - 2 * near, strength * (.24 - .032 * i),
        between(.08, .45) * (1.2 - near), side * (1 - .35 * i), outside);
    }
  }

  function creak(at: number, strength: number, to: AudioNode) {
    const pan = between(-.8, .8), pitch = between(155, 330), length = between(.68, 1.65);
    // Two narrow bands of the same groan, bending as the tree gives.
    for (const ratio of [1, 2.37]) {
      bend(at, pitch * ratio, length, .21 * strength / ratio, pan, to);
    }
  }
  function chirp(at: number, strength: number) {
    const pan = between(-.87, .87), hz = between(2800, 3980), count = between(3, 7);
    const gap = between(.055, .106), gain = between(.004, .008) * strength;
    for (let i = 0; i < count; i++) {
      ring(at + i * gap, hz, hz * between(.94, .99), .055, gain * between(.5, 1), pan, .014, outside);
    }
  }
  function call(at: number, hour: number, rain: number) {
    const pan = between(-.87, .87), gain = between(.004, .009) * (1 - smooth(0, .55, rain));
    if (!gain || (hour >= .69 && hour < .84)) return between(4, 9);
    if (hour < .19 || hour >= .84) {
      const hz = between(330, 530), turn = hz * between(1.05, 1.29);
      ring(at, hz, turn, .52, gain, pan, .14, outside);
      ring(at + between(.4, .75), turn, hz * between(.76, .97), 1.5, gain * .83, pan, .31, outside);
      return between(36, 82);
    }
    const hz = between(820, 1690), notes = between(1, 4);
    for (let i = 0; i < notes; i++) {
      const f = hz * between(.83, 1.28);
      ring(at, f, f * between(.64, 1.54), between(.13, .35), gain * 1.6, pan, .043, outside);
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
  let insect = c.currentTime + between(2, 6), trunk = c.currentTime + between(2, 5);
  let draught = 0, beam = c.currentTime + between(5, 11);
  function hear(h: Heard) {
    const at = c.currentTime, t = at + phase, { wood, weather, home } = h;
    const hill = smooth(10, 37, h.y), shore = 1 - smooth(0, 68, h.shore);
    const heat = (1 - smooth(6, 24, h.fire)) / (1 + (h.fire / 5) ** 2);
    const gust = weather.wind * (.21 + .74 * noise(t * .22, 1) + .31 * noise(t * .73, 2));
    const swell = .94 * t + 2.4 * noise(t * .12, 3), size = .49 + .65 * noise(t * .23, 4);
    const wave = (.5 + .5 * Math.sin(swell)) ** 2 * size;
    const wash = (.5 + .5 * Math.sin(swell - .93)) ** 2 * size;
    const breath = .58 + noise(t * 1.18, 5) * .72;
    wind(at, 136 + gust * 136, (.047 + gust * .057) * (1 + .12 * hill - .68 * wood));
    const rustle = (.016 + .036 * gust) * (.68 + .62 * noise(t * 2.6, 6)) * (1 - .5 * weather.rain);
    leaves(at, (980 + 2310 * wood) * (.84 + gust * .37), rustle * (1 - .42 * wood) * (1 - .76 * shore));
    // The low roll reaches shore first. The water runs back down the sand as it subsides.
    sea(at, 145 + shore * (136 + wave * 280), (.014 + shore * (.015 + .046 * wave)) * (1 + .24 * gust));
    foam(at, 910 + 1640 * wash, shore * (.006 + .021 * wash));
    rain(at, 4200 - wood * 2700, weather.rain * .025);
    thatch(at, 520 + 260 * gust, weather.rain * (.046 + .024 * noise(t * 3, 7)));
    flame(at, 168 + breath * 96 - 83 * home, heat * breath * (.056 + .009 * home));
    fire.pan.setTargetAtTime(h.firePan, at, .07);
    const open = c.sampleRate / 2;
    walls.frequency.setTargetAtTime(open * (550 / open) ** home, at, .105);
    outside.gain.setTargetAtTime(1 - .74 * home, at, .14);
    roof.gain.setTargetAtTime(home, at, .14);
    room.gain.setTargetAtTime(.17 * home, at, .16);
    wet.gain.setTargetAtTime((.17 + .22 * weather.mist + .17 * hill) * (1 - .62 * wood) * (1 - home), at, .28);
    mix.gain.setTargetAtTime(5.3 - .58 * home, at, .19);
    top.frequency.setTargetAtTime(h.swims ? 425 : 5100 - 1650 * home, at, .095);

    // Let drops and sparks fall between ticks, too.
    if (at + .1 >= drop && weather.rain > .025) {
      drop = Math.max(at, drop);
      const hz = between(450, 1280) * (1 - .46 * wood), pan = between(-.9, .9);
      const gain = between(.35, 1) * Math.sqrt(weather.rain) * (.34 + 1.28 * wood);
      if (home < 1) {
        rush(drop, hz * 2.3, .09 + .072 * wood, .058 * gain, .007, pan, outside);
        ring(drop, hz, hz * 1.57, .086, .011 * gain, pan, .005, outside);
      }
      if (home) {
        const drum = between(320, 810), weight = between(.4, 1) * Math.sqrt(weather.rain);
        rush(drop, drum, .19, .096 * weight, .009, pan, roof);
        if (Math.random() < .32) ring(drop + .04, drum, drum * 1.64, .13, .012 * weight, pan, .008, roof);
      }
      drop += between(.052, .29) / (weather.rain * (.5 + .75 * wood + home));
    }
    if (at + .1 >= ember && heat > .012) {
      ember = Math.max(at, ember);
      const pop = Math.random() < .24 + .11 * home;
      rush(ember, between(650, 2390), pop ? .18 : .076, heat * (pop ? .089 : .041), .004, 0, fire);
      if (pop) rush(ember + between(.023, .074), 490, .21, heat * .097, .006, 0, fire);
      ember += between(.05, .46) / (breath * (1 + .48 * home));
    }
    if (at >= bird) bird = at + call(at, h.hour, weather.rain);
    if (at >= insect) {
      const dusk = h.hour >= .69 && h.hour < .84, night = h.hour < .19 || h.hour >= .84;
      const strength = (1 - smooth(0, .45, weather.rain)) * (1 - .85 * shore) * (1 - .6 * wood);
      if (strength > .1) chirp(at, strength);
      insect = at + (dusk ? between(2, 8) : night ? between(6, 18) : between(10, 26));
    }
    if (at >= trunk && wood * gust > .28) {
      creak(at, wood * gust, outside);
      trunk = at + between(6, 19);
    }
    if (home && gust > .36 && at >= draught) {
      bend(at, between(112, 184), between(2.1, 4.3), .26 * gust, between(-.3, .3), roof);
      draught = at + between(4, 11);
    }
    if (home && gust > .48 && at >= beam) {
      creak(at, gust, roof);
      beam = at + between(13, 37);
    }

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

  function volume(v: number) { out.gain.setTargetAtTime(v, c.currentTime, v ? .19 : .036); }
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
