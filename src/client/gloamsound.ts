import { noise, smooth } from '../core/gloam';
import { passage, type StringNote } from '../core/gloamscore';
import type { Heard, Pace, Sound } from './gloamtypes';
import stepsUrl from './gloamsteps.mp3?url';
import { cueAudio } from './sound';

const between = (lo: number, hi: number) => lo + Math.random() * (hi - lo);
type Foot = Parameters<Sound['foot']>[0];

type Steps = { buffer: AudioBuffer; first: number };

// Some decoders leave the encoder's padding in place. Find the short note before
// the first heel rather than guessing how much silence they left us.
function cuts(buffer: AudioBuffer): Steps | undefined {
  const data = buffer.getChannelData(0), rate = buffer.sampleRate;
  let mark = 0;
  for (let i = 0; i < .11 * rate; i++) if (Math.abs(data[i]!) > Math.abs(data[mark]!)) mark = i;
  const first = mark / rate + .075;
  if (Math.abs(data[mark]!) > .2 && buffer.duration >= first + 60 * .28 - .01) return { buffer, first };
}

// For the feet of others, make each floor once. A low thud and the sound of what it
// hits. Playing it down for a hoof gives it more weight and takes the edge off the scuff.
function tread(c: BaseAudioContext, floor: Heard['floor']) {
  const b = c.createBuffer(1, floor === 'water' ? 7680 : 4800, 24000), data = b.getChannelData(0);
  const [pitch, grain, decay] = ({
    grass: [142, .29, 22], needles: [103, .14, 28], sand: [125, .17, 15], rock: [246, .52, 48],
    boards: [182, .23, 35], water: [112, .36, 14], snow: [116, .33, 18], stone: [381, .69, 57],
  } as const)[floor];
  let low = 0, high = 0;
  for (let i = 0; i < data.length; i++) {
    const t = i / b.sampleRate, sample = between(-1, 1);
    low += .061 * (sample - low);
    high += grain * (sample - high);
    const knock = Math.sin(2 * Math.PI * pitch * t) * (floor === 'boards' ? .35 : floor === 'stone' ? .24 : .14);
    const scuff = (high - low) * (floor === 'water' ? smooth(0, .04, t) : .6);
    const press = floor === 'snow' ? smooth(.021, .084, t) : 0;
    const squeak = press ? press * .082 * Math.sin(2 * Math.PI * t * (636 + 735 * t)) : 0;
    data[i] = smooth(0, .012, t) * (1 - smooth(.15, .2, t))
      * ((low + knock) * Math.exp(-25 * t) + (scuff * (1 + press) + squeak) * Math.exp(-decay * t));
    if (floor === 'water') data[i]! += .17 * (high - low) * smooth(.14, .18, t) * (1 - smooth(.18, .32, t));
  }
  return b;
}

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
// What would come after .85 s is 35 dB down, and would cost the audio thread as much again.
function reflections(c: BaseAudioContext) {
  const b = c.createBuffer(2, Math.ceil(.85 * c.sampleRate), c.sampleRate);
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

function island(c: BaseAudioContext, hiss: AudioBuffer, impulse: AudioBuffer, recordings: () => Steps | undefined) {
  const playing = new Set<AudioScheduledSourceNode>();
  const nearbySounds = new Map<AudioScheduledSourceNode, { metres: number; level: GainNode }>();
  const floors = new Map<Heard['floor'], AudioBuffer>();
  const nodes: AudioNode[] = [];
  function keep<T extends AudioNode>(node: T): T { nodes.push(node); return node; }
  function filter(type: BiquadFilterType, hz: number, q: number) {
    const f = c.createBiquadFilter();
    f.type = type;
    f.frequency.value = hz;
    f.Q.value = q;
    // A new setting for each block of 3 ms is enough. One for each sample costs a phone more than the filter itself.
    f.frequency.automationRate = f.Q.automationRate = f.detune.automationRate = f.gain.automationRate = 'k-rate';
    return f;
  }
  function start(source: AudioScheduledSourceNode, at: number, seconds?: number, offset = 0) {
    playing.add(source);
    source.onended = () => { playing.delete(source); nearbySounds.delete(source); source.disconnect(); };
    if (source instanceof AudioBufferSourceNode && source.buffer === hiss) source.start(at, between(0, hiss.duration));
    else if (source instanceof AudioBufferSourceNode) source.start(at, offset);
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
  const ceiling = keep(c.createGain()), calm = .44;
  speech.gain.value = -10;
  echo.buffer = impulse;
  wet.gain.value = out.gain.value = 0;
  // Leave the middle to friends' voices. Only round off the tops of the loudest sounds. A clap of
  // thunder can reach -5 dB without turning down the wind that follows it.
  ceiling.gain.value = calm;
  mix.gain.value = 5.3 / calm;
  limit.curve = Float32Array.from({ length: 2049 }, (_, i) => {
    const x = i / 1024 - 1, over = Math.abs(x) - .31;
    return over <= 0 ? x : Math.sign(x) * (.31 + .25 * Math.tanh(over / .25));
  });
  mix.connect(echo).connect(wet).connect(low);
  mix.connect(low).connect(speech).connect(top).connect(limit).connect(ceiling).connect(out).connect(c.destination);

  // The boot has its own low pass, opening at a run. Keep it under the same ceiling.
  // Catch the sharpest stones here, before they can push the sea into the limiter.
  const boots = keep(c.createGain()), sole = keep(c.createWaveShaper());
  sole.curve = Float32Array.from({ length: 2049 }, (_, i) => .32 * Math.tanh((i / 1024 - 1) / .32));
  boots.gain.value = 5.3 / calm;
  const muffled = keep(filter('lowpass', 1800, -3));
  boots.connect(sole).connect(muffled).connect(limit);
  muffled.connect(echo);

  // Shut out the weather at the door, even a roll of thunder already on its way.
  const outside = keep(c.createGain()), walls = keep(filter('lowpass', c.sampleRate / 2, -3));
  const roof = keep(c.createGain());
  roof.gain.value = 0;
  roof.connect(mix);
  outside.connect(walls).connect(mix);
  // Two short returns, darker off the timber than off the stone in the ruin.
  const room = keep(c.createGain()), timber = keep(filter('lowpass', 1180, -3));
  room.gain.value = 0;
  muffled.connect(room);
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
    source.connect(colour).connect(level);
    start(source, c.currentTime);
    // Rain that doesn't fall and a fire out of earshot are unplugged, or they are worked out all the same.
    let on = false, last = 0;
    return (at: number, hz: number, gain: number, focus?: number, fade = .19) => {
      if (gain > 1e-5) {
        last = at;
        if (!on) level.connect(to);
        on = true;
      } else if (on && at > last + 2) { level.disconnect(); on = false; }
      if (!on) return;
      // Drift through the noise so even the steady parts of the wind don't repeat.
      source.playbackRate.setTargetAtTime(rate * (.9 + .2 * noise(at * .43, rate * 10)), at, .3);
      colour.frequency.setTargetAtTime(hz, at, .24);
      if (focus !== undefined) colour.Q.setTargetAtTime(focus, at, .24);
      level.gain.setTargetAtTime(gain, at, fade);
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

  function roomFor(metres: number) {
    const at = c.currentTime;
    if (nearbySounds.size >= 12) {
      let far = metres, drop: AudioScheduledSourceNode | undefined;
      for (const [source, step] of nearbySounds) if (step.metres > far) { far = step.metres; drop = source; }
      if (!drop) return false;
      nearbySounds.get(drop)!.level.gain.setTargetAtTime(0, at, .002);
      drop.stop(at + .012);
      nearbySounds.delete(drop);
    }
    return true;
  }

  // One place in the pool for a whole flock, however many wings and voices.
  function nearby(metres: number, pan: number, gain: number, to: AudioNode, make: () => AudioBuffer, rate = 1) {
    if (!roomFor(metres)) return;
    const at = c.currentTime;
    const source = c.createBufferSource(), level = c.createGain(), side = c.createStereoPanner();
    source.buffer = make();
    source.playbackRate.value = rate;
    level.gain.value = gain;
    side.pan.value = pan;
    source.connect(level).connect(side).connect(to);
    nearbySounds.set(source, { metres, level });
    start(source, at);
  }

  function other({ floor, hoof, metres, pan, hard, wet = 0, pace = 'walk' }: Foot) {
    if (metres >= 32) return;
    let gain = (hoof ? .080 : .064) * (.4 + .6 * hard) * (1 - smooth(15, 32, metres)) / (1 + metres / 5);
    if (wet > .05) {
      floor = 'water';
      gain *= .8 + 1.4 * smooth(.05, .95, wet);
    }
    const steps = recordings();
    if (!hoof && steps) return recorded(steps, floor, hard, wet, pace, pan, metres);
    if (!hoof) gain *= weight(hard, pace, true);
    if (floor === 'needles' || floor === 'snow') gain *= .68;
    let to: AudioNode = floor === 'boards' && indoors ? mix : outside;
    if (hoof && metres < 3) {
      // Below the rider the thud carries through the body. Less of the same
      // sharp scuff on every beat, and some feet bear more weight than others.
      const close = smooth(3, 1.6, metres);
      const open = c.sampleRate / 2;
      const earth = filter('lowpass', open * (550 / open) ** close, -3);
      earth.connect(to);
      to = earth;
      gain *= 1 + close * between(-.33, .18);
    }
    nearby(metres, pan, gain, to, () => {
      if (!floors.has(floor)) floors.set(floor, tread(c, floor));
      return floors.get(floor)!;
    }, between(.91, 1.12) * (hoof ? .74 : 1));
  }

  // Make both when the island wakes. The first warning comes in the same picture as the herd's turn.
  const breath = c.createBuffer(1, 9120, 24000), turf = c.createBuffer(1, 4800, 24000);
  {
    const puff = breath.getChannelData(0), knock = turf.getChannelData(0);
    let low = 0, middle = 0, high = 0;
    for (let i = 0; i < puff.length; i++) {
      const t = i / breath.sampleRate, sample = between(-1, 1);
      low += .027 * (sample - low);
      middle += .15 * (sample - middle);
      high += .57 * (sample - high);
      // The nostrils flutter as the pressure falls. Only the first burst has a sharp edge.
      const flutter = 1 + .42 * Math.sin(2 * Math.PI * t * (34 - 27 * t) + .5 * Math.sin(81 * t));
      puff[i] = smooth(0, .006, t) * (1 - smooth(.055, .38, t))
        * ((middle - low) * flutter * .084 + (high - middle) * (.023 + .068 * Math.exp(-34 * t)));
      if (i < knock.length) {
        const heel = Math.sin(2 * Math.PI * t * (158 - 270 * t));
        knock[i] = smooth(0, .005, t) * (1 - smooth(.12, .2, t))
          * ((.018 * heel + .11 * low) * Math.exp(-33 * t) + .024 * (high - low) * smooth(.008, .034, t) * Math.exp(-19 * t));
      }
    }
  }

  // One place in the pool for the whole breath, including the little catches between snuffs.
  function nose(count: number) {
    const long = count === 1, parts = [];
    let end = 0;
    for (let n = 0; n < count; n++) {
      const start = end + (n ? between(.055, .14) : 0);
      end = start + (long ? between(1.12, 1.55) : between(.13, .215));
      parts.push({ start, end, strength: between(.75, 1), grain: between(.085, .135) });
    }
    const b = c.createBuffer(1, Math.ceil(end * 24000), 24000), data = b.getChannelData(0);
    for (const part of parts) {
      let low = 0, middle = 0, high = 0;
      for (let i = Math.ceil(part.start * b.sampleRate); i < part.end * b.sampleRate; i++) {
        const t = i / b.sampleRate - part.start, u = t / (part.end - part.start), sample = between(-1, 1);
        // Draw the air in faster and brighter, then pinch it off. Let it out much more slowly.
        low += .024 * (sample - low);
        middle += part.grain * (long ? .82 - .36 * u : .7 + .68 * u) * (sample - middle);
        high += .42 * (sample - high);
        const flow = long ? smooth(0, .18, u) * smooth(1, .34, u) : smooth(0, .62, u) * smooth(1, .7, u);
        const flutter = long ? .23 * smooth(.53, .76, u) * Math.sin(2 * Math.PI * t * (26 - 5 * t)) : 0;
        const edge = long ? .045 : .095 + .17 * smooth(.59, .8, u);
        data[i] = part.strength * flow * ((middle - low) * (1 + flutter) + (high - middle) * edge);
      }
    }
    return b;
  }

  const snuffs = { counts: [2, 3, 2, 4, 3], next: 0, buffers: [] as AudioBuffer[] };
  const sighs = { counts: [1, 1, 1], next: 0, buffers: [] as AudioBuffer[] };
  function sniff({ metres, pan, kind, long }: Parameters<Sound['sniff']>[0]) {
    if (metres >= 10 || c.state !== 'running') return;
    const set = long ? sighs : snuffs;
    const gain = (long ? .16 : .1) * (1 - smooth(5, 10, metres)) / (1 + metres / 3);
    nearby(metres, pan, gain, outside, () => {
      const i = set.next;
      set.next = (i + 1 + Math.floor(Math.random() * (set.counts.length - 1))) % set.counts.length;
      return set.buffers[i] ??= nose(set.counts[i]!);
    }, (.84 + .32 * kind) * between(.95, 1.05));
  }

  function snort({ metres, pan, kind }: Parameters<Sound['snort']>[0]) {
    if (metres >= 45 || c.state !== 'running') return;
    const colour = filter('lowpass', 6200 / (1 + metres / 7), -3);
    colour.connect(outside);
    nearby(metres, pan, (1 - smooth(23, 45, metres)) / (1 + metres / 10), colour, () => breath, .84 + .32 * kind);
  }

  // Keep a few takes of a sound. Make each only the first time it is heard.
  function takesOf(make: () => AudioBuffer) {
    const buffers: AudioBuffer[] = [];
    let next = 0;
    return () => {
      next = (next + (Math.random() < .5 ? 1 : 2)) % 3;
      return buffers[next] ??= make();
    };
  }

  // A short run of fibres breaking, in the stalk or between the teeth. The last few
  // break farther apart. The flesh gives with a much rounder, rising sound.
  function crunch(b: AudioBuffer, at: number, span: number, count: number, hz: number, gain: number, soft = false) {
    const data = b.getChannelData(0);
    for (let n = 0; n < count; n++) {
      const along = ((n + Math.random()) / count) ** 1.6;
      const first = Math.floor((at + span * along) * b.sampleRate), pitch = hz * between(.56, 1.68);
      const loud = gain * between(.4, 1) * (1 - .52 * along), decay = between(110, 230) * (soft ? .72 : 1);
      for (let i = 0; i < 5 * b.sampleRate / decay; i++) {
        const t = i / b.sampleRate, tail = Math.exp(-decay * t);
        data[first + i]! += loud * smooth(0, .0007, t) * tail
          * (Math.sin(2 * Math.PI * pitch * t * (soft ? 1 + 4 * t : 1)) + between(-1, 1) * tail * (soft ? .85 : 2));
      }
    }
  }

  const stem = takesOf(() => {
    const b = c.createBuffer(1, 4080, 24000);
    crunch(b, 0, .043, 8, 1510, .019);
    crunch(b, .089, .009, 3, 516, .017, true);
    return b;
  });
  function pluck() {
    if (c.state !== 'running') return;
    const at = c.currentTime;
    nearby(0, 0, 1, mix, stem, between(.91, 1.07));
    rush(at + .021, between(1550, 2410), .37, .031, .048, -.14);
    rush(at + .16, between(940, 1520), .34, .018, .031, .16);
  }

  const pod = takesOf(() => {
    const b = c.createBuffer(1, 39600, 24000), data = b.getChannelData(0);
    crunch(b, .012, .126, 32, 1460, .023);
    crunch(b, .042, .093, 12, 530, .017, true);
    for (let n = 0; n < 3; n++) {
      const at = .22 + n * .31 + between(0, .096), strength = 1 - n * .16;
      const first = Math.floor(at * b.sampleRate), length = Math.floor(between(4800, 6800));
      crunch(b, at, .11, 16, 940, .016 * strength);
      crunch(b, at + between(.053, .105), .079, 11, 445, .011 * strength, true);
      let low = 0, high = 0;
      for (let i = 0; i < length; i++) {
        const u = i / length, sample = between(-1, 1);
        low += .044 * (sample - low);
        high += (.31 - .23 * u) * (sample - high);
        const grind = .65 + .35 * Math.sin(37 * u + 2 * Math.sin(15 * u));
        data[first + i]! += .047 * strength * smooth(0, .28, u) * smooth(1, .44, u) * grind * (high - low);
      }
    }
    // A little of the same flutter as a snort, without its sharp attack.
    const puff = breath.getChannelData(0);
    for (let i = 0; i < puff.length; i++) data[29800 + i]! += .64 * smooth(0, 2400, i) * puff[i]!;
    return b;
  });
  function munch({ metres, pan, kind }: Parameters<Sound['munch']>[0]) {
    if (metres >= 14 || c.state !== 'running') return;
    const colour = filter('lowpass', 7200 / (1 + metres / 3), -3);
    colour.connect(outside);
    nearby(metres, pan, smooth(14, 6, metres) / (1 + metres / 4), colour, pod, (.95 + .1 * kind) * between(.97, 1.03));
  }

  // Air escapes before the lips find the note. On the second breath they tighten
  // all the way up to it, then slacken a little as the air runs out.
  const lips = takesOf(() => {
    const b = c.createBuffer(1, 17000, 24000), data = b.getChannelData(0);
    const root = between(788, 879), rise = between(.24, .33);
    for (const second of [false, true]) {
      const first = second ? Math.floor(between(6110, 7230)) : 0;
      const length = Math.floor(second ? between(8400, 9760) : between(4570, 5170));
      let phase = 0, low = 0, high = 0;
      for (let i = 0; i < length; i++) {
        const u = i / length, sample = between(-1, 1);
        low += .13 * (sample - low);
        high += .6 * (sample - high);
        const lift = second ? rise * smooth(.05, .61, u) : -.043 * smooth(.46, .94, u);
        const hz = root * (.89 + .11 * smooth(.06, .29, u) + lift - .052 * smooth(.79, 1, u));
        phase += 2 * Math.PI * hz * (1 + .014 * low + .004 * Math.sin(i / 600)) / b.sampleRate;
        const air = (high - low) * (.009 + .029 * smooth(.4, .08, u));
        const tone = .012 * smooth(.07, .29, u) * (Math.sin(phase) + .048 * Math.sin(phase * 2));
        data[first + i] = smooth(0, .085, u) * smooth(1, .63, u) * (air + tone);
      }
    }
    return b;
  });
  function beckon({ metres, pan }: Parameters<Sound['whistle']>[0]) {
    if (metres >= 84 || c.state !== 'running') return;
    const colour = filter('lowpass', 6600 / (1 + metres / 9), -3);
    colour.connect(outside);
    nearby(metres, pan, smooth(84, 48, metres) / (1 + metres / 20), colour, lips, between(.956, 1.044));
  }

  // The weight goes under at once. The spray hangs in the air a little longer.
  const falls = Array.from({ length: 3 }, () => {
    const b = c.createBuffer(1, 21600, 24000), data = b.getChannelData(0);
    let low = 0, middle = 0, high = 0;
    for (let i = 0; i < data.length; i++) {
      const t = i / b.sampleRate, sample = between(-1, 1);
      low += .032 * (sample - low);
      middle += .21 * (sample - middle);
      high += .73 * (sample - high);
      const weight = .031 * Math.sin(2 * Math.PI * (67 * t + 3 * (1 - Math.exp(-31 * t)))) + .24 * low;
      data[i] = smooth(0, .005, t) * (1 - smooth(.4, .9, t)) * (weight * Math.exp(-18 * t)
        + .14 * (middle - low) * Math.exp(-8 * t) + .062 * (high - middle) * Math.exp(-5 * t));
    }
    // Deep bubbles first, then little ones where the drops fall back. Each rises in pitch as it closes.
    for (let j = 0; j < 108; j++) {
      const deep = j < 9, at = deep ? between(.06, .36) : between(.13, .82);
      const hz = deep ? between(135, 340) : between(620, 3400);
      const gain = between(.4, 1) * (deep ? .013 : .009) * (1 - smooth(.35, .84, at));
      const first = Math.floor(at * b.sampleRate), length = deep ? .12 : .041;
      for (let i = 0; i < length * b.sampleRate; i++) {
        const t = i / b.sampleRate, u = t / length;
        data[first + i]! += gain * smooth(0, .002, t) * (1 - u) ** 4
          * (Math.sin(2 * Math.PI * hz * t * (1 + .26 * u)) + between(-1, 1) * (deep ? .24 : 1.6));
      }
    }
    return b;
  });
  let fall = 0;
  function splash({ metres, pan, hard }: Parameters<Sound['splash']>[0]) {
    if (metres >= 60 || c.state !== 'running') return;
    const colour = filter('lowpass', 6800 / (1 + metres / 7), -3);
    colour.connect(outside);
    const gain = (.13 + .87 * hard) * (1 - smooth(30, 60, metres)) / (1 + metres / 10);
    fall = (fall + (Math.random() < .5 ? 1 : 2)) % falls.length;
    nearby(metres, pan, gain, colour, () => falls[fall]!, between(.96, 1.04) * (1.55 - .55 * hard));
  }

  // The sole catches and lets go in little runs. On bare rock stones go bouncing on ahead of it.
  const drag = air(), grit = keep(filter('bandpass', 420, .78)), scrape = keep(c.createGain());
  const stones = c.createBufferSource(), taps = keep(c.createGain());
  stones.buffer = c.createBuffer(1, 117600, 24000);
  stones.loop = true;
  const chips = stones.buffer.getChannelData(0);
  for (let at = .04; at < 4.5; at += between(.18, .64)) {
    const hz = between(490, 1330), hop = between(.064, .14);
    for (const [delay, gain] of [[0, 1], [hop, .62], [1.65 * hop, .34]] as const) {
      const first = Math.floor((at + delay) * stones.buffer.sampleRate);
      for (let i = 0; i < 1200; i++) {
        const t = i / stones.buffer.sampleRate;
        chips[first + i]! += gain * smooth(0, .001, t) * (1 - i / 1200) ** 5
          * (.012 * Math.sin(2 * Math.PI * hz * t) + .035 * between(-1, 1));
      }
    }
  }
  taps.gain.value = scrape.gain.value = 0;
  drag.connect(grit).connect(scrape).connect(mix);
  stones.connect(taps).connect(mix);
  start(drag, c.currentTime);
  start(stones, c.currentTime);
  let sliding = false;
  function slide({ slides, floor }: Heard) {
    if (!slides && !sliding) return;
    sliding = slides > 0;
    const at = c.currentTime, rock = floor === 'rock' || floor === 'stone';
    const grain = noise(at * 32, 13);
    drag.playbackRate.setTargetAtTime(.48 + .42 * slides, at, .033);
    grit.frequency.setTargetAtTime(240 + slides * (rock ? 940 : 390) * (.6 + grain), at, .033);
    scrape.gain.setTargetAtTime(slides * (rock ? .031 : .019) * (.44 + grain), at, .033);
    taps.gain.setTargetAtTime(rock ? slides * slides : 0, at, .033);
    stones.playbackRate.setTargetAtTime(.7 + .46 * slides, at, .033);
  }

  function thump({ metres, pan }: Parameters<Sound['thump']>[0]) {
    if (metres >= 14 || c.state !== 'running') return;
    nearby(metres, pan, (1 - smooth(6, 14, metres)) / (1 + metres / 4), outside, () => turf, between(.91, 1.09));
  }

  // A scoop up to the note, then a little turn back down. In flight the turn comes early.
  function whistle(b: AudioBuffer, at: number, kind: number, alarm: boolean, gain: number) {
    const data = b.getChannelData(0), offset = Math.round(at * b.sampleRate);
    const length = alarm ? between(.075, .11) : .19 - .07 * kind;
    const pitch = (alarm ? 2640 : 2200) * (1 + .2 * kind) * between(.98, 1.02);
    const turn = alarm ? .21 : .38 + .22 * kind;
    let phase = 0;
    for (let i = 0; i < length * b.sampleRate; i++) {
      const t = i / (length * b.sampleRate);
      const hz = pitch * (.81 + .19 * smooth(0, turn, t) - (alarm ? .28 : .18 - .14 * kind) * smooth(turn, 1, t));
      phase += 2 * Math.PI * hz / b.sampleRate;
      data[offset + i] = data[offset + i]! + gain * smooth(0, turn * .76, t) * (1 - smooth(turn, 1, t))
        * (Math.sin(phase) + .08 * Math.sin(2 * phase));
    }
  }

  function twitter({ metres, pan, kind }: Parameters<Sound['chirp']>[0]) {
    if (metres >= 25) return;
    // A flock that calls may soon rise: its wings are made ready, not in the picture where somebody startles it.
    if (wings.length < 3) wings.push(rise());
    nearby(metres, pan, (1 - smooth(13, 25, metres)) / (1 + metres / 9), outside, () => {
      const b = c.createBuffer(1, 4560, 24000);
      whistle(b, 0, kind, false, between(.009, .013));
      return b;
    });
  }

  /** A few flocks' wings, kept and taken in turn. */
  const wings: AudioBuffer[] = [];
  function flush({ metres, pan, many }: Parameters<Sound['flush']>[0]) {
    if (metres >= 45 || many <= 0) return;
    nearby(metres, pan, (1 - smooth(23, 45, metres)) / (1 + metres / 11), outside, () => {
      const next = wings.shift() ?? rise();
      wings.push(next);
      return next;
    }, between(.93, 1.09));
  }
  function rise() {
    const b = c.createBuffer(1, 28800, 24000), data = b.getChannelData(0);
    // A soft push of air and the lighter brush of feathers on the way back.
    for (let n = 0; n < 8; n++) {
      const beat = between(.064, .096), end = n ? between(.49, 1.16) : 1.2;
      for (let at = n ? between(0, .13) : 0; at < end; at += beat * between(.91, 1.09)) {
        const offset = Math.round(at * b.sampleRate), gain = between(.032, .059) * (1 - at / end);
        let low = 0, high = 0;
        for (let i = 0; i < beat * b.sampleRate && offset + i < data.length; i++) {
          const t = i / (beat * b.sampleRate), sample = between(-1, 1);
          low += .061 * (sample - low);
          high += .32 * (sample - high);
          const push = smooth(0, .13, t) * (1 - smooth(.13, .47, t));
          const brush = smooth(.48, .64, t) * (1 - smooth(.64, .89, t));
          data[offset + i] = data[offset + i]! + gain * (high - low) * (push + .37 * brush);
        }
      }
    }
    const calls = Math.random() < .6 ? 3 : 2;
    for (let i = 0; i < calls; i++) whistle(b, .19 * i + between(.04, .16), Math.random(), true, .023 - .005 * i);
    return b;
  }

  function gear(what: Parameters<Sound['gear']>[0], metres: number, pan: number) {
    // The straps used to mark every beat of a run, even over soft ground.
    if (what === 'run' || !(metres < 5)) return;
    const at = c.currentTime, near = (1 - smooth(2, 5, metres)) / (1 + metres / 2);
    const pitch = between(.84, 1.16), pull = near * between(.78, 1.14);
    if (what === 'cape') {
      rush(at, 470 * pitch, .24, .12 * pull, .033, pan);
      if (Math.random() < .55) rush(at + between(.115, .18), 730 * pitch, .19, .073 * pull, .021, pan);
    } else {
      ring(at, 1820 * pitch, 1812 * pitch, .22, .016 * near, pan, .002);
      ring(at + .009, 4210 * pitch, 4190 * pitch, .105, .009 * near, pan, .002);
    }
  }

  // Each pair in the recording is a heel and the scuff that followed it. Let
  // either foot borrow the scuff of another step, even on a short stretch of path.
  const takes = {
    sand: [0, .46], stone: [6, .28], snow: [12, .29], grass: [20, .39],
    needles: [28, .47], boards: [36, .27], rock: [44, .36], water: [52, .33],
  } as const;
  const last = new Int16Array(120).fill(-1);
  function pick(first: number, toe: boolean, friend: boolean) {
    const key = first + (toe ? 1 : 0) + (friend ? 60 : 0), count = first < 12 ? 6 : 8;
    const previous = last[key]!;
    let n = Math.floor(Math.random() * (previous < 0 ? count : count - 1));
    if (previous >= 0 && n >= previous) n++;
    last[key] = n;
    return (first + n) * .28 + (toe ? .135 : 0);
  }

  // A last step as they stop bears little weight. The boot is almost quiet by then.
  function weight(hard: number, pace: Pace, friend = false) {
    const force = .02 + .82 * Math.min(.3, hard) + .34 * Math.max(0, hard - .3);
    const load = force * (pace === 'sneak' ? .6 : pace === 'land' ? 1.12 : 1);
    return load * (indoors ? .32 : .42) * between(.46, 1.12) * (friend ? 1 : familiar);
  }

  function recorded(steps: Steps, floor: Heard['floor'], hard: number, depth: number, pace: Pace, pan: number, metres = -1) {
    const friend = metres >= 0, [first, volume] = takes[floor];
    const at = c.currentTime + between(0, .018);
    if (friend && !roomFor(metres)) return;
    const runs = pace === 'run', soft = pace === 'sneak', lands = pace === 'land';
    const scuff = floor === 'boards' || floor === 'rock' || floor === 'stone' || floor === 'water';
    const rate = between(.91, 1.08) * (lands ? .91 : 1) * (floor === 'boards' && indoors ? 1.22 : scuff ? 1 : floor === 'needles' ? .75 : .86);
    // (Water is no footstep: whoever wades is heard at it.)
    const gain = weight(hard, pace, friend) * (floor === 'water' ? 2 : 1);
    const cutoff = between(.8, 1.15) * (indoors ? 480 : runs || lands ? 1400 : 910);
    const side = c.createStereoPanner(), level = c.createGain();
    side.pan.value = pan;
    level.connect(side);
    if (friend) {
      level.gain.value = gain * volume * .38 * (1 - smooth(15, 32, metres)) / (1 + metres / 4);
      side.connect(filter('lowpass', cutoff / (1 + metres / 5), -3)).connect(floor === 'boards' && indoors ? mix : outside);
    } else {
      level.gain.value = gain * volume;
      const brush = filter('lowpass', cutoff, -3);
      if (soft) side.connect(filter('highpass', 420, -3)).connect(brush);
      else side.connect(brush);
      brush.connect(boots);
    }
    const gap = runs ? between(.055, .074) : lands ? .038 : between(.062, .09);
    function part(toe: boolean, delay: number, loud: number) {
      const source = c.createBufferSource(), envelope = c.createGain();
      const when = at + delay, length = (runs && scuff ? .089 : .124) / rate;
      source.buffer = steps.buffer;
      source.playbackRate.value = rate;
      envelope.gain.setValueAtTime(0, when);
      envelope.gain.linearRampToValueAtTime(loud, when + (runs || lands ? .016 : .02));
      envelope.gain.setValueAtTime(loud, when + length * .63);
      envelope.gain.linearRampToValueAtTime(0, when + length);
      source.connect(envelope).connect(level);
      start(source, when, length, steps.first + pick(first, toe, friend));
      if (friend && (delay || !scuff)) nearbySounds.set(source, { metres, level });
    }
    part(soft, 0, 1);
    if (scuff) part(!soft, gap, soft ? .15 : .24);
    if (friend || soft) return;
    // On soft ground the toe leaves in the same brush as the heel.
    if (floor !== 'water') rush(at, (scuff ? 128 : 195) * rate, scuff ? .14 : .21, .22 * gain, .029, pan, boots);
    if (lands) ring(at, 89, 64, .085, .046 * gain, pan, .019, boots);
    if (floor === 'boards') {
      ring(at, indoors ? 183 : 128, indoors ? 163 : 106, .16, .014 * gain, pan, .015, boots);
      if (indoors && !runs && Math.random() < .32) bend(at + gap, between(360, 580), .24, .083 * gain, pan, boots);
    }
    if (floor === 'stone') ring(at, 375 * rate, 320, .12, .029 * gain, pan, .014, boots);
    if (floor === 'snow') bend(at + gap, between(640, 1050), .115, .048 * gain, pan, boots);
    if (floor === 'water') {
      rush(at, 226, .24, (.13 + .24 * smooth(.05, .95, depth)) * gain, .031, pan, boots);
      rush(at + gap, 1530 * rate, .18, .03 * gain, .034, -pan, boots);
    }
  }

  let plain = 0, foot = .12, lastStep = -1, indoors = false, afloat = false;
  let path: Heard['floor'] | undefined, beganWalking = 0, familiar = 1;
  function step(floor: Heard['floor'], hard: number, wet = 0, pace: Pace = 'walk') {
    // A change of pace can move the stride counter several times in a tenth of a second.
    const at = c.currentTime;
    if (at - lastStep < .09) return;
    // The gait sends one footfall as the arms pull back.
    if (afloat) {
      lastStep = at;
      pull(at, 1);
      return;
    }
    foot = -foot;
    if (wet > .05) floor = 'water';
    // After a few strides we stop noticing our own feet. A new surface calls them back.
    if (at - lastStep > .7 || path !== floor || pace === 'land') beganWalking = at;
    familiar = 1 - .34 * smooth(0, 4, at - beganWalking);
    lastStep = at;
    path = floor;
    const steps = recordings();
    if (steps) return recorded(steps, floor, hard, wet, pace, foot);
    // The made steps on snow and needles have no heel underneath them.
    const loud = floor === 'snow' || floor === 'needles' ? 1.95 : indoors || floor === 'water' ? 1 : 1.34;
    const strength = loud * weight(hard, pace), pitch = between(.83, 1.19);
    const toe = at + between(.055, .105) * (1.25 - .45 * hard);
    // The heel takes the weight first. What gives way under the toes comes a little later.
    if (floor !== 'water' && floor !== 'needles' && floor !== 'snow') rush(at, (184 - 58 * hard) * pitch, .29, .22 * strength, .022, foot);
    switch (floor) {
      case 'snow':
        // The soft fall, then the grains packing together and squeaking under the weight.
        rush(at, 128 * pitch, .36, .116 * strength, .037, foot);
        rush(at + .023, 1390 * pitch, .38, .049 * strength, .072, foot);
        bend(toe, between(540, 840), between(.23, .36), .093 * strength, foot, mix);
        break;
      case 'needles':
        rush(at, 119 * pitch, .37, .149 * strength, .046, foot);
        rush(toe, between(720, 1280), .32, .04 * strength, .061, foot);
        if (Math.random() < .14) {
          rush(toe, 2410 * pitch, .087, .055 * strength, .006, foot);
          ring(toe + .012, 495 * pitch, 324 * pitch, .102, .013 * strength, foot);
        }
        break;
      case 'grass':
        rush(at + .014, 720 * pitch, .35, .074 * strength, .046, foot);
        rush(toe, between(2200, 3600) + 1450 * plain, .27 + .16 * plain, (.036 + .016 * plain) * strength, between(.024, .065), foot);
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
      case 'stone':
        // A short, hollow knock under the heel. The toe catches on the edge of the next slab.
        rush(at, 2040 * pitch, .105, .096 * strength, .009, foot);
        ring(at + .004, 382 * pitch, 345 * pitch, .21, .023 * strength, foot, .009);
        rush(toe, 1010 * pitch, .112, .067 * strength, .011, foot);
        break;
      case 'boards':
        if (!indoors) {
          ring(at, 128 * pitch, 113 * pitch, .39, .027 * strength, foot, .014);
          rush(toe, 615 * pitch, .22, .079 * strength, .018, foot);
          bend(toe, 265 * pitch, .45, .13 * strength, foot, mix);
          break;
        }
        // The plank rings in two places, then sometimes complains as the foot rolls forward.
        ring(at, 178 * pitch, 164 * pitch, .28, .024 * strength, foot, .01);
        ring(at + .003, 464 * pitch, 450 * pitch, .126, .015 * strength, foot, .008);
        if (Math.random() < .38) bend(toe, between(360, 680), between(.17, .39), .102 * strength, foot, mix);
        break;
      case 'water':
        // A deeper step pushes more water. A thin stream runs off the other boot as it lifts.
        const depth = smooth(.05, .95, wet), push = (.55 + depth) * strength;
        rush(at, (278 - 118 * depth) * pitch, .27, .23 * push, .041, foot);
        rush(at + .023, 810 * pitch, .22, .074 * push, .044, foot);
        rush(toe + .065, 1750 * pitch, .17, .044 * strength, .027, -foot);
        ring(toe + .11, 510 * pitch, 970 * pitch, .074, .008 * strength, -foot, .006);
    }
  }

  // The cut, the hinge giving way and the crown hitting the ground each travel from one
  // place. At a distance the little sharp sounds are the first to go.
  type Tree = Parameters<Sound['crash']>[0];
  function tree({ metres, pan }: Tree, reach: number) {
    const far = filter('lowpass', 7200 / (1 + metres / 7), -3);
    const level = c.createGain(), side = c.createStereoPanner();
    level.gain.value = (1 - smooth(6 * reach, 10 * reach, metres)) / (1 + metres / reach);
    side.pan.value = pan;
    far.connect(level).connect(side).connect(outside);
    return { at: c.currentTime + metres / 340, to: far };
  }

  // A whole scattering of chips or a long tear in the grain in one voice. Each
  // fibre has a little note of its own under the snap.
  function splinters(at: number, seconds: number, count: number, pitch: number, gain: number, to: AudioNode, kind: 'snap' | 'tear' | 'chips' = 'snap') {
    const tearing = kind === 'tear', chips = kind === 'chips';
    const source = c.createBufferSource(), rate = 24000;
    source.buffer = c.createBuffer(1, Math.ceil((seconds + .09) * rate), rate);
    const data = source.buffer.getChannelData(0);
    for (let i = 0; i < count; i++) {
      const along = i / count, part = chips ? (i + Math.random()) / count : tearing ? 1 - (1 - along) ** 2 : along ** 2;
      const first = Math.floor(rate * (seconds * part + between(0, .009)));
      const large = chips && i === 1 && Math.random() < .25;
      const hz = pitch * between(.56, 1.8) * (large ? .52 : 1), decay = between(83, 190);
      const loud = gain * (large ? 1.65 : between(.35, 1)) * (tearing ? .42 + part : 1 - .78 * part);
      for (let j = 0; j < .08 * rate; j++) {
        const t = j / rate, tail = Math.exp(-decay * t);
        data[first + j]! += loud * smooth(0, chips ? .002 : .0003, t) * tail * (.46 * Math.sin(2 * Math.PI * hz * t) + (chips ? .25 : 1) * tail * between(-1, 1));
      }
    }
    source.connect(to);
    start(source, at);
  }

  function chop(f: Parameters<Sound['chop']>[0]) {
    if (f.metres >= 90) return;
    const { at, to } = tree(f, 9), heavy = f.kind === 2;
    const hz = between(315, 368) * (heavy ? .74 : f.kind === 1 ? 1.09 : 1) / (.74 + f.big);
    const blow = between(.91, 1.09) * (heavy ? 1.23 : 1), length = (heavy ? .19 : .126) + .104 * f.big;
    ring(at, hz, hz * .92, length, .044 * blow, 0, .002, to);
    ring(at, hz * 2.63, hz * 2.51, .082, .021 * blow, 0, .001, to);
    rush(at, hz * 7, .069, .104 * blow, .001, 0, to);
    splinters(at + .009, .13, heavy ? 14 : 8, f.kind === 1 ? 1820 : 1560, heavy ? .046 : .034, to);
    if (f.metres < 12) splinters(at + .25, .34, 5, f.needles ? 960 : 1320, .075 * blow, to, 'chips');
    const back = at + between(.116, .183);
    rush(back, hz * 2, .21, .044 * blow, .008, 0, to);
    ring(back, hz, hz * .92, .134, .007 * blow, 0, .008, to);
  }

  // The last scrape catches. The tinder hisses before the flame draws air.
  function kindles({ metres, pan, fed }: Parameters<Sound['kindles']>[0]) {
    if (c.state !== 'running' || metres >= 45) return;
    const { at, to } = tree({ metres, pan, big: 0 }, 5);
    let takes = at;
    if (fed) {
      // The log settles against a second piece of wood.
      const hz = between(158, 214), settles = at + between(.074, .146);
      ring(at, hz, hz * .91, .104, .019, 0, .002, to);
      rush(at, 560, .145, .072, .003, 0, to);
      rush(settles, 830, .104, .051, .002, 0, to);
      takes = settles + .018;
      rush(takes, 1850, .56, .023, .063, 0, to);
      rush(takes, 390, .86, .077, .103, 0, to);
    } else {
      const strikes = Math.random() < .4 ? 3 : 2;
      for (let i = 0; i < strikes; i++) {
        if (i) takes += between(.215, .312);
        const hz = between(3200, 4700), force = i === strikes - 1 ? 1 : between(.58, .86);
        rush(takes, hz * .45, .053, .049 * force, .001, 0, to);
        rush(takes + .006, hz, between(.113, .175), .055 * force, .012, 0, to);
        splinters(takes, .047, 5, hz, .011 * force, to);
      }
      takes += between(.093, .155);
      rush(takes, 2650, .91, .017, .19, 0, to);
      rush(takes + .14, 640, 1.32, .049, .32, 0, to);
      rush(takes + .47, 285, 1.89, .089, .54, 0, to);
    }
    // A few close pairs of sparks, then leave the crackle to the fire itself.
    for (let i = 0; i < 5; i++) {
      const spark = takes + (fed ? .91 : 2.12) * ((i + Math.random()) / 5) ** 1.5;
      rush(spark, between(1350, 3690), between(.036, .083), between(.018, .041), .002, 0, to);
      if (Math.random() < .46) rush(spark + between(.012, .048), 890, .089, .033, .003, 0, to);
    }
  }

  function strain(f: Parameters<Sound['creak']>[0]) {
    if (f.metres >= 110) return;
    const { at, to } = tree(f, 11), load = .45 + .55 * f.big;
    // A friend's blow may already be a little old. Keep the tear and the wind with the crown.
    const left = f.lands - f.since, hz = between(112, 149) / load;
    if (!(left > .1)) return;
    if (f.since < .3) splinters(at + .3 - f.since, .065, 7, hz * 7, .042 * load, to);
    const goes = Math.max(0, .62 * f.lands - f.since), length = goes + .15 * left;
    for (let tick = .54 - f.since; tick < goes; tick += between(.23, .49)) {
      if (tick >= 0) splinters(at + tick, 0, 1, hz * 6, .031 * load, to);
    }
    splinters(at + goes, (left - goes) * .38, 21, hz * 5, .033 * load, to, 'tear');
    for (const ratio of [1, 2.37]) {
      const voice = filter('bandpass', hz * ratio, 14);
      voice.frequency.setValueAtTime(hz * ratio, at);
      voice.frequency.exponentialRampToValueAtTime(hz * ratio * 2.25, at + length);
      play(air(), at, length, .32 * load / ratio, length * .72, 0, voice, to);
    }
    rush(at + goes, 1140, left - goes, .115 * load, (left - goes) * .87, 0, to);
  }

  function crash(f: Tree) {
    if (f.metres >= 260) return;
    const { at, to } = tree(f, 26), weight = .28 + .72 * f.big;
    const hit = at + .042, hz = between(83, 99) / Math.sqrt(weight);
    splinters(at, .32, 19, 460, .063 * weight, to);
    rush(hit, hz * 1.65, 1.32, .29 * weight, .023, 0, to);
    ring(hit, hz, hz * .53, .68, .067 * weight, 0, .016, to);
    rush(at + .085, 1840, 1.46, .14 * weight, .112, 0, to);
    splinters(at + .18, 1.04, 36, 1240, .041 * weight, to);
    if (f.big > .55) {
      const back = at + between(.54, .76);
      rush(back, 172, 2.32, .27 * (f.big - .55), .12, 0, to);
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

  function creak(at: number, strength: number, to: AudioNode, deep = 0) {
    const pan = between(-.8, .8), load = deep * strength;
    const pitch = between(155, 330) / (1 + load), length = between(.68, 1.65) + load * 2.8;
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
  function call(at: number, hour: number, rain: number, wood: number, deep: number) {
    const pan = between(-.87, .87), gain = between(.004, .009) * (1 - smooth(0, .55, rain)) * (1 - deep);
    if (!gain || (hour >= .69 && hour < .84)) return between(4, 9);
    if (hour < .19 || hour >= .84) {
      if (wood > .5) {
        const low = between(260, 340);
        ring(at, low, low * 1.24, .45, gain, pan, .11, outside);
        ring(at + .57, low * 1.38, low, 1.8, gain * 1.4, pan, .39, outside);
        bend(at + .52, low * 1.14, 1.6, .08 * (1 - deep), pan, outside);
        return between(52, 107);
      }
      const hz = between(330, 530), turn = hz * between(1.05, 1.29);
      ring(at, hz, turn, .52, gain, pan, .14, outside);
      ring(at + between(.4, .75), turn, hz * between(.76, .97), 1.5, gain * .83, pan, .31, outside);
      return between(36, 82);
    }
    const hz = between(820, 1690) * (1 - .32 * deep), notes = between(1, 4);
    for (let i = 0; i < notes; i++) {
      const f = hz * between(.83, 1.28);
      ring(at, f, f * between(.64, 1.54), between(.13, .35), gain * 1.6, pan, .043, outside);
      at += between(.15, .41);
    }
    return hour < .33 ? between(3, 11) : between(10, 28);
  }

  // One short buffer for the whole roll. The blows on the hollow trunk get closer together,
  // then lose speed and weight at the end.
  function drum(at: number, strength: number) {
    const count = Math.floor(between(7, 17)), pitch = between(490, 870), gap = between(.044, .073);
    const roll = c.createBuffer(1, Math.ceil((count * gap * 1.4 + .05) * 24000), 24000);
    const data = roll.getChannelData(0);
    let offset = 0;
    for (let i = 0; i < count; i++) {
      const end = smooth(count * .56, count, i), hz = pitch * between(.96, 1.04);
      const gain = .021 * strength * between(.64, 1) * (1 - .68 * end);
      for (let j = 0; j < 1080; j++) {
        const t = j / 24000, turn = 2 * Math.PI * hz * t;
        data[offset + j] = gain * smooth(0, .002, t) * Math.exp(-139 * t) * (Math.sin(turn) + .4 * Math.sin(turn * 2.36));
      }
      offset += Math.round(24000 * gap * (1.14 - .23 * smooth(0, 4, i) + .4 * end) * between(.94, 1.05));
    }
    const source = c.createBufferSource(), side = c.createStereoPanner();
    source.buffer = roll;
    side.pan.value = between(-.85, .85);
    source.connect(side).connect(outside);
    start(source, at);
  }

  let peck = 0, cone = 0, owl = 0, song = 0;
  let edge = false, returnAt = 0;
  function pines(at: number, deep: number, hour: number, rain: number) {
    if (deep < .2) edge = true;
    if (deep < .55) return;
    if (edge || !cone) {
      peck = Math.max(peck, at + between(27, 86));
      cone = Math.max(cone, at + between(9, 36));
      owl = Math.max(owl, at + between(21, 64));
      song = Math.max(song, at + between(8, 24));
    }
    if (edge && at >= returnAt && !notes.length && music - at > 12) {
      note(at, { at: 0, hz: 110, seconds: 8.4, gain: .32, bow: true });
      returnAt = at + between(270, 450);
    }
    edge = false;
    const day = hour > .23 && hour < .71;
    if (at >= cone) {
      const side = between(-.83, .83), near = deep * between(.38, 1);
      rush(at, 1640, .19, .036 * near, .022, side, outside);
      rush(at + between(.14, .29), 950, .15, .043 * near, .012, side, outside);
      rush(at + between(.52, .78), 254, .32, .116 * near, .018, side, outside);
      cone = at + between(16, 55);
    }
    if (at >= peck) {
      if (day && rain < .25) drum(at, deep * between(.44, .86));
      peck = at + between(62, 153);
    }
    if (day && at >= song && rain < .45) {
      const side = between(-.84, .84), hz = between(1680, 2370), gain = deep * between(.006, .013);
      ring(at, hz, hz * 1.21, .29, gain, side, .065, outside);
      ring(at + .33, hz * 1.16, hz * .92, .21, gain * .8, side, .038, outside);
      ring(at + between(.66, .88), hz * .78, hz * .87, .43, gain * .63, side, .092, outside);
      song = at + between(21, 57);
    }
    if (!day && at >= owl && rain < .55) {
      const side = between(.28, .81) * (Math.random() < .5 ? 1 : -1), hz = between(225, 325);
      const gain = deep * between(.007, .012), reply = at + between(3.2, 6);
      ring(at, hz, hz * 1.15, .61, gain, side, .15, outside);
      ring(at + .56, hz * 1.32, hz * .93, 1.73, gain, side, .33, outside);
      ring(reply, hz * .96, hz * .78, 1.94, gain * .42, -side, .42, outside);
      owl = at + between(97, 185);
    }
  }

  // The hart's call starts in the chest, catches higher for a moment, then falls away on
  // the same breath.
  let throat: PeriodicWave | undefined;
  function hartVoice() {
    throat ??= c.createPeriodicWave([0, 0, 0, 0, 0, 0, 0, 0], [0, .74, 1, .49, .19, .32, .12, .06]);
    const voice = c.createOscillator();
    voice.setPeriodicWave(throat);
    return voice;
  }
  function bellow(at: number, pan: number, strength: number) {
    const voice = hartVoice(), root = between(96, 123), length = between(3.2, 4.7);
    const f = voice.frequency;
    f.setValueAtTime(root * .86, at);
    f.exponentialRampToValueAtTime(root * 1.22, at + length * .18);
    f.exponentialRampToValueAtTime(root * 1.19, at + length * .32);
    f.exponentialRampToValueAtTime(root * 1.68, at + length * .4);
    f.exponentialRampToValueAtTime(root * 1.61, at + length * .54);
    f.exponentialRampToValueAtTime(root * .84, at + length * .94);
    play(voice, at, length, strength * .031, length * .36, pan, undefined, outside);
    rush(at, 310, length * .86, .115 * strength, length * .12, pan, outside);
  }

  function bonds({ metres, pan, kind }: Parameters<Sound['bonds']>[0]) {
    if (metres >= 30 || c.state !== 'running') return;
    const at = c.currentTime, voice = hartVoice(), hz = 92 + 26 * kind;
    const colour = filter('lowpass', 3100 / (1 + metres / 4), -3), side = c.createStereoPanner();
    const gain = smooth(30, 14, metres) / (1 + metres / 7);
    side.pan.value = pan;
    colour.connect(side).connect(outside);
    voice.frequency.setValueAtTime(hz * .93, at);
    voice.frequency.exponentialRampToValueAtTime(hz * 1.06, at + .25);
    voice.frequency.exponentialRampToValueAtTime(hz * 1.04, at + .39);
    voice.frequency.exponentialRampToValueAtTime(hz * 1.09, at + .55);
    voice.frequency.exponentialRampToValueAtTime(hz * .82, at + 1.07);
    for (let t = 0; t < 1.25; t += .043) voice.detune.linearRampToValueAtTime(between(-36, 36), at + t);
    play(voice, at, 1.63, .017 * gain, .44, 0, filter('lowpass', 310, -3), colour);
    rush(at, 345, 1.36, .064 * gain, .19, 0, colour);
    const puff = c.createBufferSource();
    puff.buffer = breath;
    puff.playbackRate.value = .61 + .14 * kind;
    play(puff, at + .42, .58, .30 * gain, .13, 0, undefined, colour);
    // Let the bow under the call take the pitch of the passage already playing.
    const root = bowAt(at);
    note(at + .09, { at: 0, hz: root, seconds: 2.45, gain: .42 * gain, bow: true }, colour);
    note(at + .94, { at: 0, hz: root * 1.5, seconds: 1.84, gain: .27 * gain, bow: false }, colour);
  }

  // The strands slip past each other in little catches, faster as the rope draws tight.
  const reins = takesOf(() => {
    const b = c.createBuffer(1, 9600, 24000), data = b.getChannelData(0), pitch = between(290, 420);
    for (let first = 0; first < 8400;) {
      const u = first / 8400, hz = pitch * (.8 + .44 * u) * between(.96, 1.04);
      const gain = between(.4, 1) * smooth(0, .2, u) * smooth(1, .52, u);
      for (let i = 0; i < 1200; i++) {
        const t = i / b.sampleRate, phase = 2 * Math.PI * hz * t;
        data[first + i]! += gain * smooth(0, .001, t) * Math.exp(-113 * t)
          * (Math.sin(phase) + .36 * Math.sin(2.31 * phase) + .63 * between(-1, 1));
      }
      first += Math.floor(between(260, 570) * (1 - .63 * u));
    }
    return b;
  });
  // The rope takes the weight a little after the wool begins to slide.
  function blanket(at: number, strength: number, length: number) {
    const side = between(-.31, .31), source = c.createBufferSource();
    source.buffer = reins();
    source.playbackRate.value = between(.84, 1.19);
    rush(at, between(410, 680), length, .037 * strength, length * .24, side);
    play(source, at + length * .21, .46, .023 * strength, .14, -side);
  }
  function mounts({ up }: Parameters<Sound['mounts']>[0]) {
    if (c.state !== 'running') return;
    const at = c.currentTime, shift = at + (up ? .39 : .08);
    blanket(at, 1, up ? .76 : .48);
    rush(shift, 136, .46, .078, .052);
    rush(shift + .09, 630, .37, .034, .068, -.2);
    if (up) ring(shift, 111, 69, .23, .008, 0, .023);
  }

  let stride = 0;
  function ride(at: number, { rides, gallops = 0, speed, ground }: Heard) {
    if (!rides || !ground || speed < .4) { stride = 0; return; }
    if (at + .1 < stride) return;
    stride = Math.max(at, stride);
    // The stride of a full grown hart in gloamhoof, about half a second at a gallop.
    const pace = smooth(.4, 7, speed), length = Math.min(1.25, .42 + .58 / speed);
    blanket(stride, between(.16, .37) * (.8 + .2 * pace), length * .57);
    if (gallops > .1) {
      const source = c.createBufferSource();
      source.buffer = breath;
      source.playbackRate.value = between(1.05, 1.23);
      play(source, stride + .11, .34, gallops * between(.42, .62), .063, 0, filter('lowpass', 1740, -3));
    }
    stride += length;
  }

  let herd = c.currentTime + between(60, 180), graze = 0;
  function deer(at: number, h: Heard) {
    const { hart, hartPan, hartRuns, hour } = h;
    if (hart >= 150) return;
    if (at >= herd && hartRuns < .3) {
      const twilight = Math.abs(hour - .25) < .06 || Math.abs(hour - .75) < .06;
      bellow(at, hartPan, (1 - smooth(95, 150, hart)) / (1 + hart / 82));
      herd = at + between(60, 180) * (twilight ? .68 : 1);
      graze = at + 6;
    }
    if (hart >= 25 || hartRuns > .2 || at < graze) return;
    const near = 1 - smooth(2, 25, hart);
    if (Math.random() < .58) {
      rush(at, 375, 1.24, .09 * near, .34, hartPan, outside);
      if (Math.random() < .45) rush(at + .62, 740, .48, .102 * near, .053, hartPan, outside);
    } else {
      rush(at, 1870, .46, .051 * near, .1, hartPan, outside);
      for (let i = 1; i <= 3; i++) rush(at + i * between(.37, .44), between(480, 840), .28, .043 * near, .063, hartPan, outside);
    }
    graze = at + between(3.4, 8.6);
  }

  function plop({ metres, pan, big }: Parameters<Sound['plop']>[0]) {
    if (metres >= 40) return;
    nearby(metres, pan, (.48 + .52 * big) * smooth(40, 20, metres) / (1 + metres / 8), outside, () => {
      const b = c.createBuffer(1, 9600, 24000), data = b.getChannelData(0);
      // The pocket of air pinches shut, then a few smaller bubbles come up.
      for (let n = 0; n < 6; n++) {
        const first = n ? Math.floor(between(650, 5400)) : 0, hz = n ? between(440, 1300) : 315 - 155 * big;
        let low = 0;
        for (let i = 0; i < 4200; i++) {
          const t = i / 24000;
          low += .32 * (between(-1, 1) - low);
          data[first + i]! += (n ? .008 : .044) * smooth(0, .003, t) * (1 - i / 4200) ** (n ? 7 : 4)
            * (Math.sin(2 * Math.PI * hz * t * (1 + 3 * t)) + .85 * low);
        }
      }
      return b;
    }, between(.94, 1.06));
  }

  function quack({ metres, pan, kind }: Parameters<Sound['quack']>[0]) {
    if (metres >= 48) return;
    nearby(metres, pan, smooth(48, 24, metres) / (1 + metres / 10), outside, () => {
      const count = Math.floor(between(1, 3.6)), b = c.createBuffer(1, count * 7200, 24000), data = b.getChannelData(0);
      for (let n = 0; n < count; n++) {
        const at = n * .28, gain = .021 / (1 + .4 * n);
        if (kind > .8) { whistle(b, at, kind, false, gain); continue; }
        const hz = (185 + 130 * kind) * between(.95, 1.05), length = between(4000, 6200);
        let phase = 0;
        for (let i = 0; i < length; i++) {
          const t = i / length;
          phase += 2 * Math.PI * hz / 24000 * (.83 + .23 * smooth(0, .19, t) - .38 * t + between(-.045, .045));
          data[n * 6720 + i] = gain * smooth(0, .09, t) * smooth(1, .2, t)
            * (.5 * Math.sin(phase) + Math.sin(3 * phase) + .55 * Math.sin(4 * phase) + .23 * Math.sin(7 * phase));
        }
      }
      return b;
    });
  }

  function flap({ metres, pan }: Parameters<Sound['flap']>[0]) {
    if (metres >= 40) return;
    nearby(metres, pan, smooth(40, 20, metres) / (1 + metres / 9), outside, () => {
      const beat = Math.floor(between(3200, 3900)), b = c.createBuffer(1, beat * 5, 24000), data = b.getChannelData(0);
      let low = 0, high = 0;
      for (let i = 0; i < data.length; i++) {
        const t = i % beat / beat, sample = between(-1, 1);
        low += .08 * (sample - low);
        high += .38 * (sample - high);
        const wing = smooth(0, .23, t) * smooth(.65, .23, t), spray = smooth(.32, .36, t) * smooth(.94, .36, t);
        data[i] = (1 - .68 * i / data.length) * (.22 * low * wing + .078 * (high - low) * spray);
      }
      return b;
    });
  }

  let lap = 0, reeds = 0, fly = 0, heron = 0, croak = 0, calls = 0, lastFrog = 0;
  const frogs = [164, 232, 198, 296];
  function mere(at: number, { mere = 0, merePan = 0, hour, floor, speed, weather }: Heard, gust: number) {
    const day = hour > .23 && hour < .69, pan = .72 * merePan;
    if (!mere || day) calls = 0;
    if (!mere) return;
    const gain = mere * (1 - .72 * weather.rain);
    if (Math.abs(hour - .25) < .06 || Math.abs(hour - .75) < .06) {
      if (!heron) heron = at + between(6, 32);
      if (at >= heron) {
        heron = at + between(60, 120);
        const hz = between(570, 670);
        for (const delay of [0, .52]) {
          const strength = gain * (delay ? .0013 : .005);
          ring(at + delay, hz, hz * 1.14, .39, strength, delay ? -pan : pan, .12, outside);
          ring(at + delay + .37, hz * 1.12, hz * .76, .94, strength, delay ? -pan : pan, .16, outside);
        }
      }
    }
    if (day) {
      if (at >= lap) {
        lap = at + between(2, 7);
        rush(at, 760, .72, gain * (.018 + .02 * gust), .18, pan, outside);
        ring(at + .22, 380, 620, .09, gain * .0026, pan, .007, outside);
      }
      if (at >= reeds && gust > .08) {
        reeds = at + between(1.6, 4);
        rush(at, 4100, 1.65, gain * gust * .024, .48, pan, outside);
      }
      if (!fly) fly = at + between(12, 45);
      if (at >= fly && weather.rain < .1) {
        fly = at + between(35, 95);
        const side = c.createStereoPanner(), buzz = c.createOscillator();
        side.pan.setValueAtTime(-.85, at).linearRampToValueAtTime(.85, at + 1.2);
        side.connect(outside);
        buzz.type = 'sawtooth';
        buzz.frequency.setValueAtTime(247, at).linearRampToValueAtTime(182, at + 1.2);
        for (let i = 0; i < 16; i++) buzz.detune.linearRampToValueAtTime(between(-85, 85), at + i / 10);
        play(buzz, at, 1.6, .004 * gain * mere, .56, 0, filter('lowpass', 1450, -3), side);
      }
      return;
    }

    if (mere > .85 && (speed > 4 || (floor === 'water' && speed > .18))) {
      if (calls || at >= croak) croak = at + between(5, 11);
      calls = 0;
      croak = Math.max(croak, at + 5);
      return;
    }
    if (at < croak) return;
    // One tries the silence. With each reply another voice can join in.
    const voices = Math.min(calls + 1, frogs.length);
    lastFrog = (lastFrog + 1 + Math.floor(Math.random() * (voices - 1))) % voices;
    const hz = frogs[lastFrog]!, side = pan + (lastFrog - 1.5) * .17;
    nearby(0, side, gain * between(.65, 1), outside, () => {
      const b = c.createBuffer(1, 9600, 24000), data = b.getChannelData(0);
      let phase = 0;
      for (let i = 0; i < data.length; i++) {
        const t = i / data.length, pulse = .56 + .44 * Math.sin(2 * Math.PI * (6 + lastFrog) * t);
        phase += 2 * Math.PI * hz / 24000 * (1 + .15 * pulse - .24 * t);
        data[i] = .009 * pulse * smooth(0, .1, t) * smooth(1, .36, t)
          * (Math.sin(phase) + .58 * Math.sin(2 * phase) + .37 * Math.sin(5 * phase));
      }
      return b;
    }, between(.94, 1.06));
    calls++;
    if (calls >= 8 && (calls >= 18 || Math.random() < .18)) {
      calls = 0;
      croak = at + between(6, 16);
    } else croak = at + (calls === 1 ? between(1.3, 2.6) : between(.28, 1.12));
  }

  let gull = c.currentTime + between(3, 12), breaker = 0, slap = 0, rope = 0;
  let ripple = 0, scull = 0, hand = .45, runoff = 0;

  // Scatter the drops in one buffer. The last few fall farther apart.
  function trickle(at: number, seconds: number, gain: number, pan: number) {
    const source = c.createBufferSource(), b = c.createBuffer(1, Math.ceil(seconds * 24000), 24000);
    const data = b.getChannelData(0);
    for (let t = 0; t < seconds - .05; t += between(.014, .078) * (1 + 3 * t / seconds)) {
      const first = Math.floor(t * b.sampleRate), hz = between(920, 3180), size = between(.36, 1) * (1 - t / seconds);
      for (let i = 0; i < 960; i++) {
        const u = i / 960;
        data[first + i]! += size * smooth(0, .05, u) * (1 - u) ** 4
          * (Math.sin(2 * Math.PI * hz * i / b.sampleRate) + between(-1, 1));
      }
    }
    source.buffer = b;
    play(source, at, seconds, gain, seconds * .34, pan);
  }

  function pull(at: number, strength: number) {
    hand = -hand;
    const gain = strength * between(.68, 1), lift = between(.19, .32);
    rush(at, between(285, 480), .96, .047 * gain, lift, hand);
    trickle(at + lift, between(.34, .58), .006 * gain, hand);
  }

  function water(at: number, h: Heard, wave: number, gust: number) {
    const { stacks = 0, stacksPan = 0 } = h;
    if (h.swims) {
      const pace = smooth(0, 2.4, h.speed);
      if (at >= ripple) {
        const side = between(-.85, .85), force = (.54 + .46 * wave + .25 * pace) * between(.6, 1);
        rush(at, between(390, 750), between(.48, .89), .031 * force, between(.07, .19), side);
        rush(at + between(.04, .16), between(1100, 2100), .32, .008 * force, .046, side);
        if (Math.random() < .46) trickle(at + .09, .26, .004 * force, side);
        ripple = at + between(.32, .97) / (1 + .45 * wave + .28 * pace);
      }
      if (!afloat || (h.speed > .18 && at >= scull)) scull = at + between(2.4, 5);
      else if (at >= scull) {
        pull(at, .54);
        scull = at + between(2.4, 5);
      }
    } else if (afloat && at >= runoff) {
      rush(at, 1240, 1.6, .009, .18);
      trickle(at, 1.65, .005, hand);
      runoff = at + 1.65;
    }
    afloat = h.swims;
    // At a stack the blow comes first, then spray, then the water pouring back down the rock.
    if (stacks > .06 && at >= breaker) {
      const force = stacks * between(.63, 1) * (.71 + .58 * gust), pan = stacksPan * .87;
      rush(at, between(117, 204), 1.13, .22 * force, .076, pan, outside);
      rush(at + .12, between(1430, 2480), 1.81, .066 * force, .24, pan, outside);
      rush(at + between(.56, 1.02), between(486, 876), 2.45, .076 * force, .48, .68 * pan, outside);
      breaker = at + between(1.95, 6.7) / (.86 + .47 * gust);
    }
    if ((stacks > .16 || h.shore < 60) && h.high < .8 && at >= gull && h.hour >= .25 && h.hour < 19 / 24 && h.weather.rain < .1) {
      const pan = stacks > .16 ? .78 * stacksPan + between(-.21, .21) : between(-.85, .85), hz = between(950, 1510);
      const gain = .018 * Math.max(stacks, 1 - smooth(5, 60, h.shore)) * (1 - .92 * h.deep) * (1 - smooth(0, .8, h.high));
      ring(at, hz * 1.27, hz * .76, .93, gain, pan, .165, outside);
      ring(at, hz * 2.53, hz * 1.52, .75, .32 * gain, pan, .13, outside);
      if (Math.random() < .38) ring(at + between(.86, 1.53), hz, hz * .68, .69, .66 * gain, pan * .74, .11, outside);
      gull = at + between(14, 41) / (1 + stacks);
    }
    if (h.aboard || h.jetty >= 20) return;
    const pan = h.jettyPan, force = (1 - smooth(1, 20, h.jetty)) * (.5 + .55 * wave + .35 * gust);
    if (at >= slap) {
      rush(at, between(310, 580), .61, .098 * force, .065, pan, outside);
      if (wave > .26) ring(at + .12, 144, 130, .34, .018 * force, pan, .017, outside);
      slap = at + between(.72, 1.85) / (1 + .6 * gust);
    }
    if (at >= rope && wave > .29) {
      bend(at, between(274, 417), between(.74, 1.53), .146 * force, pan, outside);
      rope = at + between(5, 14) / (1 + gust);
    }
  }

  let taut = false, sailFlap = 0, row = 0, drip = 0, blade = .56, bubble = 0;
  function boat(at: number, h: Heard, wave: number, wash: number, gust: number, way: number) {
    const { aboard, sail, full, oars } = h;
    if (!aboard) { taut = false; drip = 0; return; }
    // The bow comes down behind the crest. The ropes take the weight as she rises again.
    const force = aboard * (.62 + .48 * gust + .32 * way);
    if (wash > .24 && at >= slap) {
      rush(at, between(210, 306), .76, .115 * force, .068);
      ring(at + .06, 135, 105, .31, .013 * force, between(-.33, .33), .019);
      slap = at + between(2.6, 5.7) / (1 + gust);
    }
    if (wave > .27 && at >= rope) {
      const side = between(-.75, .75);
      bend(at, between(260, 414), between(.74, 1.53), .145 * force, side, mix);
      bend(at + .23, between(131, 203), 1.36, .18 * force, -side, mix);
      rope = at + between(3.1, 8.5) / (1 + gust);
    }
    if (way > .05 && at >= bubble) {
      const hz = between(143, 412);
      ring(at, hz, hz * 1.89, between(.12, .29), .015 * way * aboard, between(-.94, .94), .019);
      bubble = at + between(.14, .53) / (.45 + way);
    }

    // Don't sound the sail over and over as the helm wavers at the edge of the wind.
    if (sail < .14 || full < .28) taut = false;
    if (!taut && sail > .34 && full > .68) {
      taut = true;
      rush(at, 138, .85, .21 * force, .068);
      rush(at + .045, 542, .39, .061 * force, .049, .19);
    }
    if (sail > .12 && full < .52 && at >= sailFlap) {
      const side = between(-.45, .45), loose = sail * (1 - full) * force;
      rush(at, between(240, 418), .34, .128 * loose, .039, side);
      rush(at + between(.064, .14), between(870, 1590), .26, .046 * loose, .023, -side);
      sailFlap = at + between(.25, .92) / (1 + .68 * gust);
    }

    if (oars && at >= row) {
      blade = -blade;
      bend(at, between(352, 490), .51, .16 * aboard, blade, mix);
      rush(at + .14, 890, .37, .077 * aboard, .036, blade);
      rush(at + .2, 255, 1.04, .157 * aboard, .29, -blade * .55);
      drip = at + 1.03;
      row = at + between(1.51, 1.69);
    }
    if (drip && at >= drip) {
      ring(at, between(340, 465), 710, .13, .013 * aboard, blade, .009);
      ring(at + between(.08, .21), 550, 940, .11, .008 * aboard, -blade, .008);
      drip = 0;
    }
  }

  const string = c.createPeriodicWave([0, 0, 0, 0, 0, 0], [0, 1, .41, .18, .08, .045]);
  // Answer the bow once in a passage, never in the long rests between them. Start an octave
  // below it and climb two open fifths, the last hanging on after the bow lets go.
  let drawing = Infinity, answered = false;
  let answer: { voice: OscillatorNode; fade: GainNode } | undefined;
  function fifths(at: number, bass: StringNote) {
    const voice = c.createOscillator(), swell = c.createGain(), fade = c.createGain();
    voice.setPeriodicWave(string);
    voice.connect(swell).connect(fade).connect(mix);
    swell.gain.value = 0;
    for (const [offset, ratio, strength] of [[.42, .5, 1], [3.1, .75, .85], [5.78, 1.125, .62]] as const) {
      const when = at + offset;
      voice.frequency.setValueAtTime(bass.hz * ratio, when);
      swell.gain.setValueAtTime(0, when);
      swell.gain.linearRampToValueAtTime(.016 * bass.gain * strength, when + .94);
      swell.gain.linearRampToValueAtTime(0, when + 2.64);
    }
    start(voice, at, 8.44);
    answer = { voice, fade };
    answered = true;
  }

  function note(at: number, { hz, seconds, gain, bow }: StringNote, to: AudioNode = mix) {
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
      osc.connect(level).connect(to);
      start(vibrato, at, seconds);
      start(osc, at, seconds);
    } else {
      const pan = to === mix ? between(-.36, .36) : 0;
      play(osc, at, seconds, .022 * gain, .014, pan, undefined, to);
      ring(at, hz * 2.013, hz * 2.002, .84, .006 * gain, pan, .005, to);
    }
  }

  let iron = 0, flare = 0;
  function basket(at: number, t: number, hour: number, near: number, gust: number) {
    // At the foot of the stair only the low flutter carries. The flames lift in the same gusts as the grass.
    const lit = .49 + .51 * (smooth(.66, .76, hour) + smooth(.32, .22, hour));
    const lift = (.68 + .56 * noise(t * 3.8, 12)) * (.67 + .59 * gust);
    const strength = near * lit * lift, close = near * strength;
    flame(at, 104 + near * (93 + 63 * lift), .05 * strength);
    if (near < .24) return;
    if (at >= flare) {
      rush(at, between(380, 660), .83, .048 * close, .094, 0, fire);
      rush(at + between(.07, .19), between(1070, 1870), .43, .026 * close, .05, 0, fire);
      flare = at + between(.49, 1.86) / (.63 + gust);
    }
    if (!iron) iron = at + between(3, 8);
    if (at >= iron) {
      const hz = between(956, 1110), gain = .018 * near * near;
      ring(at, hz, hz * .99, .42, gain, 0, .006, fire);
      ring(at, hz * 2.73, hz * 2.71, .19, gain * .58, 0, .004, fire);
      iron = at + between(5, 16);
    }
  }

  let beyond = false, visit = 0, dripAt = 0, whisper = 0;
  function ruins(at: number, ruin: number, hour: number) {
    if (ruin < .2) beyond = true;
    if (ruin < .64) return;
    if (beyond && at >= visit) {
      // Start on the wood's A and leave the last step back to it unplayed.
      note(at, { at: 0, hz: 110, seconds: 6.7, gain: .31, bow: true });
      note(at + 1.73, { at: 0, hz: 329.63, seconds: 4.3, gain: .25, bow: false });
      note(at + 3.6, { at: 0, hz: 246.94, seconds: 4.6, gain: .19, bow: false });
      if (!notes.length) music = Math.max(music, at + 16);
      returnAt = Math.max(returnAt, at + 12);
      visit = at + between(290, 460);
    }
    if (beyond || !dripAt) {
      dripAt = Math.max(dripAt, at + between(3, 9));
      whisper = Math.max(whisper, at + between(12, 28));
    }
    beyond = false;
    if (at >= dripAt) {
      const pan = between(-.74, .74), hz = between(580, 930), gain = .011 * ruin;
      ring(at, hz, hz * 1.54, .118, gain, pan, .007);
      ring(at + .067, hz, hz * 1.54, .15, gain * .28, -.61 * pan, .012);
      dripAt = at + between(6, 21);
    }
    if (at >= whisper && (hour < .2 || hour > .81) && !notes.length && music - at > 7) {
      ring(at, 466, 459, 6.8, .0019 * ruin, between(-.36, .36), 2.66);
      whisper = at + between(63, 139);
    }
  }

  function bowAt(at: number) {
    let root = 146.83;
    for (const n of notes) if (n.bow && n.seconds >= 6 && music + n.at <= at) root = n.hz;
    return root;
  }

  let below = false, arrival = 0, raven = 0;
  function summit(at: number, high: number) {
    if (high < .65) below = true;
    if (high < .5) return;
    if (below && high > .9) {
      below = false;
      if (at >= arrival) {
        // Take the pitch of the bow if a passage is under way. The last note hangs above it alone.
        const root = bowAt(at);
        note(at, { at: 0, hz: root, seconds: 7.6, gain: .45, bow: true });
        note(at + 1.68, { at: 0, hz: root * 1.5, seconds: 7.2, gain: .34, bow: true });
        note(at + 4.7, { at: 0, hz: root * 3, seconds: 5.9, gain: .22, bow: false });
        if (!notes.length) music = Math.max(music, at + 16);
        returnAt = Math.max(returnAt, at + 12);
        arrival = at + between(310, 490);
      }
    }
    if (!raven) raven = at + between(12, 41);
    if (at >= raven) {
      const side = between(-.85, .85), hz = between(354, 517);
      const calls = Math.random() < .43 ? 2 : 1;
      for (let i = 0; i < calls; i++) {
        const when = at + i * between(.83, 1.46), pitch = hz * between(.9, 1.04);
        bend(when, pitch, .66, .113 * high, side, outside);
        ring(when, pitch * .96, pitch * .68, .51, .007 * high, side, .094, outside);
      }
      raven = at + between(58, 144);
    }
  }

  // Two glass rims beat slowly against one another. Leave a long silence between swells
  // even when the light stays bright.
  let glow = 0, glass: GainNode | undefined, gone = 0;
  function shimmer(at: number, lights: number) {
    if (glass && at >= gone) { glass.disconnect(); glass = undefined; }
    if (!glass && lights > .12 && at >= glow) {
      glass = c.createGain();
      glass.gain.value = 0;
      glass.connect(mix);
      const hz = between(865, 1290), length = between(19, 28);
      ring(at, hz, hz * 1.004, length, .0027, -.52, length * .41, glass);
      ring(at, hz + 1.7, hz * 1.004 + .45, length, .0022, .54, length * .48, glass);
      ring(at + 2, hz * 2.014, hz * 2.009, length - 3, .0014, .14, length * .35, glass);
      gone = at + length;
      glow = at + length + between(19, 53);
    }
    glass?.gain.setTargetAtTime(lights, at, .84);
  }

  let bird = c.currentTime + between(3, 10), ember = 0, drop = 0;
  let music = c.currentTime + between(42, 105), notes: StringNote[] = [], next = 0;
  const phase = between(0, 300);
  let insect = c.currentTime + between(2, 6), trunk = c.currentTime + between(2, 5);
  let draught = 0, beam = c.currentTime + between(5, 11);
  let soaked = 0, lastRain = c.currentTime;
  function hear(h: Heard) {
    const at = c.currentTime, t = at + phase, { weather, home, aboard, high } = h;
    const { beacon = 0, beaconPan = 0, aloft = 0, ruin = 0, stacks = 0 } = h;
    const deep = h.deep * (1 - home) * (1 - aboard) * (1 - high), wood = Math.max(h.wood * (1 - high), deep);
    if (h.speed < .15 || indoors !== (home > 0)) path = undefined;
    indoors = home > 0;
    const hill = smooth(10, 37, h.y), shore = (1 - smooth(0, 68, h.shore)) * (1 - .89 * deep) * (1 - high);
    const heat = (1 - smooth(6, 24, h.fire)) / (1 + (h.fire / 5) ** 2);
    const gust = weather.wind * (.21 + .74 * noise(t * .22, 1) + .31 * noise(t * .73, 2));
    const swell = .94 * t + 2.4 * noise(t * .12, 3), size = .49 + .65 * noise(t * .23, 4);
    const wave = (.5 + .5 * Math.sin(swell)) ** 2 * size;
    const wash = (.5 + .5 * Math.sin(swell - .93)) ** 2 * size;
    const breath = .58 + noise(t * 1.18, 5) * .72;
    // At the horn each gust takes several seconds to build. The low moan rises with it.
    const sweep = high ? (.19 + .81 * weather.wind) * (.22 + .96 * noise(t * .105, 10) + .23 * noise(t * .32, 11)) : 0;
    const shelter = 1 - .48 * beacon - .24 * stacks;
    const breeze = (.047 + gust * .057) * (1 + .12 * hill - .68 * wood) * (1 - .68 * deep) * shelter;
    wind(at, (136 + gust * 136) * (1 - high) + high * (88 + 61 * sweep),
      breeze * (1 - high) + high * (.02 + .064 * sweep), 1.25 + 2.85 * high);
    const rustle = (.016 + .036 * gust) * (.68 + .62 * noise(t * 2.6, 6)) * (1 - .5 * weather.rain) * shelter;
    // At ground level the air is nearly still. The wind moves through the crowns in long swells.
    const crown = deep ? weather.wind * (.21 + .89 * noise(t * .089, 8) + .23 * noise(t * .24, 9)) : 0;
    // Where the grass stands tall it takes over from the leaves. Let each crest pass before the next one.
    plain = h.plain;
    const stalks = plain * (.006 + .009 * weather.wind + h.crest * (.015 + .021 * weather.wind) * breath);
    const treble = (980 + 2310 * wood + plain * (1180 + 840 * h.crest)) * (.84 + gust * .37) * (1 - deep) + deep * (1850 + 1050 * crown);
    const rustling = (rustle * (1 - .58 * plain) + stalks) * (1 - .42 * wood) * (1 - .76 * shore) * (1 - deep) + deep * (.0055 + .017 * crown);
    // At sea the same filters carry the strain of the sail and the wake along the planks.
    const way = Math.min(1, h.goes / 9), draw = aboard * h.sail * h.full;
    leaves(at, aboard ? 159 + 51 * gust + 32 * way : treble * (1 - high) + high * (2060 + 1360 * sweep),
      aboard ? draw * (.031 + .018 * gust) : rustling * (1 - high) + high * (.004 + .018 * sweep), 1.12 + .85 * high - .32 * plain, .19 - .13 * plain);
    // The low roll reaches shore first. The water runs back down the sand as it subsides.
    // The hiss of the shallows falls away faster than the roll as the stair climbs.
    const swellGain = (.014 + shore * (.015 + .046 * wave)) * (1 + .24 * gust) * (1 - .31 * aboard - .68 * deep);
    sea(at, 145 + shore * (136 + wave * 280) * (1 - .67 * aloft), swellGain * (1 - .78 * high) * (1 - .61 * aloft));
    const wake = aboard ? aboard * (.009 + .037 * way) * (.87 + .37 * wash) : shore * (.006 + .021 * wash) * (1 - .74 * aloft);
    foam(at, aboard ? 365 + way * 785 + 280 * wash : (910 + 1640 * wash) * (1 - .6 * aloft), wake * (1 - .45 * stacks));
    rain(at, 4200 - wood * 2700 - 480 * deep, weather.rain * (.025 - .011 * deep));
    thatch(at, 520 + 260 * gust, weather.rain * (.046 + .024 * noise(t * 3, 7)));
    if (beacon > heat) basket(at, t, h.hour, beacon, gust);
    else flame(at, 168 + breath * 96 - 83 * home, heat * breath * (.056 + .009 * home));
    fire.pan.setTargetAtTime(beacon > heat ? beaconPan : h.firePan, at, .07);
    const open = c.sampleRate / 2;
    walls.frequency.setTargetAtTime(open * (550 / open) ** home, at, .105);
    outside.gain.setTargetAtTime((1 - .74 * home) * (1 - .47 * ruin), at, .14);
    roof.gain.setTargetAtTime(home, at, .14);
    room.gain.setTargetAtTime(.17 * home + .12 * deep + .074 * ruin, at, .16);
    timber.frequency.setTargetAtTime(1180 + 1810 * ruin, at, .16);
    wet.gain.setTargetAtTime((.17 + .22 * weather.mist + .17 * hill) * (1 - .62 * wood) * (1 - home), at, .28);
    // Keep footsteps under -12 dB. Give thunder its headroom back without changing the quiet sounds.
    const headroom = calm + (1 - calm) * smooth(.6, 1, weather.rain);
    ceiling.gain.setTargetAtTime(headroom, at, .19);
    mix.gain.setTargetAtTime((5.3 - .58 * home) / headroom, at, .19);
    muffled.frequency.setTargetAtTime(1800 - 1420 * home, at, .095);
    boots.gain.setTargetAtTime(h.swims ? 0 : (5.3 - 2.6 * home) / headroom, at, .19);
    top.frequency.setTargetAtTime(5100 - 1650 * home, at, .095);

    // The needles take a few seconds to wet through, and drip long after the rain has stopped.
    soaked += (weather.rain - soaked) * (1 - Math.exp((lastRain - at) / (weather.rain > soaked ? 4 : 11)));
    lastRain = at;
    const drops = weather.rain * (1 - deep) + deep * smooth(.06, .91, soaked) * .48;
    if (at + .1 >= drop && drops > .025) {
      drop = Math.max(at, drop);
      const hz = between(450, 1280) * (1 - .46 * wood), pan = between(-.9, .9);
      const gain = between(.35, 1) * Math.sqrt(drops) * (.34 + 1.28 * wood);
      if (home < 1) {
        rush(drop, hz * 2.3, .09 + .072 * wood, .058 * gain, .007, pan, outside);
        ring(drop, hz, hz * 1.57, .086, .011 * gain, pan, .005, outside);
      }
      if (home) {
        const drum = between(320, 810), weight = between(.4, 1) * Math.sqrt(drops);
        rush(drop, drum, .19, .096 * weight, .009, pan, roof);
        if (Math.random() < .32) ring(drop + .04, drum, drum * 1.64, .13, .012 * weight, pan, .008, roof);
      }
      drop += between(.052, .29) / (Math.max(drops, .12 * deep) * (.5 + .75 * wood + home));
    }
    if (at + .1 >= ember && heat > .012) {
      ember = Math.max(at, ember);
      const pop = Math.random() < .24 + .11 * home;
      rush(ember, between(650, 2390), pop ? .18 : .076, heat * (pop ? .089 : .041), .004, 0, fire);
      if (pop) rush(ember + between(.023, .074), 490, .21, heat * .097, .006, 0, fire);
      ember += between(.05, .46) / (breath * (1 + .48 * home));
    }
    deer(at, h);
    ride(at, h);
    water(at, h, wave, gust);
    boat(at, h, wave, wash, gust, way);
    mere(at, h, gust);
    ruins(at, ruin, h.hour);
    pines(at, deep, h.hour, weather.rain);
    summit(at, high);
    shimmer(at, h.lights);
    if (at >= bird) bird = at + call(at, h.hour, weather.rain, wood, deep + high);
    if (at >= insect) {
      const dusk = h.hour >= .69 && h.hour < .84, night = h.hour < .19 || h.hour >= .84;
      const strength = (1 - smooth(0, .45, weather.rain)) * (1 - .85 * shore) * (1 - .6 * wood) * (1 - deep - high);
      if (strength > .1) chirp(at, strength);
      insect = at + (dusk ? between(2, 8) : night ? between(6, 18) : between(10, 26));
    }
    if (at >= trunk && wood * gust > .28) {
      creak(at, wood * gust * (1 - deep * between(.1, .48)), outside, deep);
      trunk = at + between(6, 19) * (1 + deep);
    }
    if (home && gust > .36 && at >= draught) {
      bend(at, between(112, 184), between(2.1, 4.3), .26 * gust, between(-.3, .3), roof);
      draught = at + between(4, 11);
    }
    if (home && gust > .48 && at >= beam) {
      creak(at, gust, roof);
      beam = at + between(13, 37);
    }

    if (aboard && h.goes > 4 && h.sail > .9 && h.full > .75) drawing = Math.min(drawing, at);
    else drawing = Infinity;
    if (answer && !playing.has(answer.voice)) answer = undefined;
    if (answer && (!aboard || h.goes < 1 || h.sail < .3)) {
      answer.fade.gain.setTargetAtTime(0, at, .18);
      answer.voice.stop(at + 1);
      answer = undefined;
    }

    // Book only the next few tenths of a second. After a hidden tab comes back, skip what went by.
    if (!notes.length && at >= music) {
      music = at;
      notes = passage(h.hour);
      answered = false;
      next = 0;
    }
    while (next < notes.length && music + notes[next]!.at < at + .32) {
      const n = notes[next++]!, when = music + n.at;
      if (when < at - .1) continue;
      note(Math.max(at, when), n);
      if (!answered && n.bow && n.seconds >= 6 && when - drawing >= 20) fifths(Math.max(at, when), n);
    }
    if (notes.length && next === notes.length) {
      notes = [];
      // The last notes are booked but still sounding. Leave them room before the wood answers.
      returnAt = Math.max(returnAt, at + 12);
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
      nearbySounds.clear();
      for (const node of nodes) node.disconnect();
      glass?.disconnect();
      glass = undefined;
    }, 420);
  }
  return { c, hear, gear, slide, splash, plop, quack, flap, step, other, twitter, flush, sniff, snort, thump,
    pluck, munch, beckon, bonds, mounts, kindles, chop, strain, crash, thunder, volume, stop };
}

export function createSound(): Sound {
  let world: ReturnType<typeof island> | undefined, floor: Heard['floor'] = 'grass';
  let hiss: AudioBuffer | undefined, impulse: AudioBuffer | undefined;
  const loading = new AbortController();
  let steps: Steps | undefined, asked = false;
  async function fetchSteps(c: BaseAudioContext) {
    asked = true;
    try {
      const response = await fetch(stepsUrl, { signal: loading.signal });
      if (!response.ok) return;
      const bytes = await response.arrayBuffer();
      if (stopped) return;
      const buffer = await c.decodeAudioData(bytes);
      if (!stopped) steps = cuts(buffer);
    } catch { /* The made steps still work offline or if the game closed during the fetch. */ }
  }
  let volume = 1, wait = 0, stopped = false;
  function quiet() { world?.stop(); world = undefined; }
  return {
    hear(h) {
      floor = h.floor;
      if (stopped || !volume) return;
      wait -= h.dt;
      if (wait > 0) { world?.slide(h); return; }
      wait = .095;
      // A mic test takes the context away. Ask again, even if it wasn't there last time.
      const c = cueAudio(.25);
      if (world && world.c !== c) quiet();
      if (!c) return;
      if (!world) {
        if (!asked) void fetchSteps(c);
        hiss ??= white(c);
        if (impulse?.sampleRate !== c.sampleRate) impulse = reflections(c);
        world = island(c, hiss, impulse, () => steps);
        world.volume(volume);
      }
      world.slide(h);
      world.hear(h);
    },
    gear(what, metres, pan) { world?.gear(what, metres, pan); },
    step(hard, wet, pace) { world?.step(floor, hard, wet, pace); },
    foot(f) { world?.other(f); },
    chirp(f) { world?.twitter(f); },
    sniff(s) { world?.sniff(s); },
    snort(s) { world?.snort(s); },
    thump(s) { world?.thump(s); },
    pluck() { world?.pluck(); },
    munch(s) { world?.munch(s); },
    whistle(s) { world?.beckon(s); },
    bonds(s) { world?.bonds(s); },
    mounts(s) { world?.mounts(s); },
    kindles(s) { world?.kindles(s); },
    plop(s) { world?.plop(s); },
    quack(s) { world?.quack(s); },
    flap(s) { world?.flap(s); },
    splash(s) { world?.splash(s); },
    chop(f) { world?.chop(f); },
    creak(f) { world?.strain(f); },
    crash(f) { world?.crash(f); },
    flush(f) { world?.flush(f); },
    thunder(metres) { world?.thunder(metres); },
    volume(v) {
      if (volume === v) return;
      volume = v;
      if (v) world?.volume(v);
      else quiet();
    },
    stop() { stopped = true; loading.abort(); steps = undefined; quiet(); hiss = impulse = undefined; },
  };
}
