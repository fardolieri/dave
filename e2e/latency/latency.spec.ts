/**
 * Mouth to ear, browser to browser (ticket 96): Alice's microphone is the left channel of PulseAudio's `mix` sink, Bob's
 * speaker writes into its right channel, and one recording of `mix` holds both on one clock (scripts/latency/rig.sh).
 * Every scenario plays the same speech into Alice's microphone and finds how much later it comes out of Bob's speaker.
 *
 * - webrtc: two plain pages, Opus over a local connection, the voice played by an <audio> element (the browser's best)
 * - webrtc-webaudio: the same, played the way dave plays it: through an AudioContext and a MediaStreamDestination into an element
 * - webrtc-destination: the same, played through an AudioContext straight to its destination
 * - dave, dave-no-noise-removal: dave itself, two friends in a call
 * - firefox-…: each of those with both friends in Firefox, which plays the call the webrtc-webaudio way (no context can
 *   choose its speaker there): what a per-friend element would save it. They double a run's time, so they run only with
 *   LATENCY_FIREFOX=1 or when LATENCY_ONLY names them
 * - many-voices: not a delay; five friends humming at once, every note listened for in the listener's speaker
 *
 * No scenario measures capture and output alone: one browser playing its own microphone straight to its speaker came out
 * right (about 120 ms) for some 10 s and then some 600 ms later for good, a Chromium quirk with nothing to learn from.
 */
import { spawn } from 'node:child_process';
import { appendFileSync, mkdirSync, readFileSync } from 'node:fs';
import { chromium, firefox, type Browser, type Page } from '@playwright/test';
import { launchOptions, type Engine, type PulseDevices } from '../browsers';
import { test } from '../fixtures';
import { delays, lostSpeechPct, readWav, summary } from './analyse';

const OUT = process.env['LATENCY_OUT'] ?? 'latency-results';
const SIGNAL = process.env['LATENCY_SIGNAL'] ?? 'e2e/latency/speech.ogg';
const REPEAT = Number(process.env['LATENCY_REPEAT']) || 1;
const LOAD = Number(process.env['LATENCY_LOAD']) || 0;
const ONLY = process.env['LATENCY_ONLY'] ? process.env['LATENCY_ONLY'].split(',') : undefined;
const FIREFOX = process.env['LATENCY_FIREFOX'] === '1';
/**
 * PulseAudio's log at debug level (rig.sh): each underrun of a browser's speaker is a gap that may add delay for good. Every
 * browser's speaker counts, in dave's scenarios Alice's too, which nobody hears: every stream but the signal's, which
 * paplay names after its file (Chromium's are 'Playback', Firefox's the page's title).
 */
const PA_LOG = process.env['LATENCY_PA_LOG'];
const underruns = (): number => {
  if (!PA_LOG) return NaN;
  try { return [...readFileSync(PA_LOG, 'utf8').matchAll(/Implicit underrun of '([^']*)'/g)].filter((m) => m[1] !== SIGNAL).length; } catch { return NaN; }
};
const ALICE: PulseDevices = { source: 'micA', sink: 'sinkA' };
const BOB: PulseDevices = { source: 'quiet.monitor', sink: 'bobout' };
mkdirSync(OUT, { recursive: true });

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const run = (cmd: string, args: string[]) => new Promise<void>((resolve, reject) => {
  const p = spawn(cmd, args, { stdio: 'inherit' });
  p.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`${cmd} exited ${code}`))));
});

/** Every RTCPeerConnection and AudioContext a page makes, for the stats read around a measurement. */
const TAP = () => {
  const w = window as unknown as { __lat: { pcs: RTCPeerConnection[]; ctxs: AudioContext[] } };
  w.__lat = { pcs: [], ctxs: [] };
  const Pc = RTCPeerConnection, Ctx = AudioContext;
  window.RTCPeerConnection = function (this: unknown, ...a: ConstructorParameters<typeof RTCPeerConnection>) { const pc = new Pc(...a); w.__lat.pcs.push(pc); return pc; } as unknown as typeof RTCPeerConnection;
  window.RTCPeerConnection.prototype = Pc.prototype;
  window.AudioContext = function (this: unknown, ...a: ConstructorParameters<typeof AudioContext>) { const c = new Ctx(...a); w.__lat.ctxs.push(c); return c; } as unknown as typeof AudioContext;
  window.AudioContext.prototype = Ctx.prototype;
};

type Snap = { jbDelay: number; jbEmitted: number; jbTarget: number; playDelay: number; playSamples: number; concealed: number; removed: number; samples: number; contexts: Array<{ baseMs: number; outputMs: number; rate: number; state: string }> };
/** The listener's counters: the voice's inbound-rtp (the busiest audio one), its media-playout, and every running context. */
async function snap(page: Page): Promise<Snap> {
  return page.evaluate(async () => {
    const lat = (window as unknown as { __lat: { pcs: RTCPeerConnection[]; ctxs: AudioContext[] } }).__lat;
    const s: Record<string, number> = {};
    let best = -1;
    for (const pc of lat.pcs) {
      if (pc.connectionState !== 'connected') continue;
      const st = await pc.getStats();
      st.forEach((r: Record<string, unknown> & { type: string }) => {
        if (r.type !== 'inbound-rtp' || r['kind'] !== 'audio' || (r['bytesReceived'] as number) <= best) return;
        best = r['bytesReceived'] as number;
        const p = st.get(r['playoutId'] as string) as Record<string, number> | undefined;
        Object.assign(s, { jbDelay: r['jitterBufferDelay'], jbEmitted: r['jitterBufferEmittedCount'], jbTarget: r['jitterBufferTargetDelay'], concealed: r['concealedSamples'], removed: r['removedSamplesForAcceleration'] ?? 0, samples: r['totalSamplesReceived'], playDelay: p?.['totalPlayoutDelay'] ?? 0, playSamples: p?.['totalSamplesCount'] ?? 0 });
      });
    }
    const contexts = lat.ctxs.filter((c) => c.state === 'running').map((c) => ({ baseMs: Math.round(c.baseLatency * 1000), outputMs: Math.round(c.outputLatency * 1000), rate: c.sampleRate, state: c.state }));
    return { ...s, contexts } as unknown as Snap;
  });
}

type Result = ReturnType<typeof summary> & { name: string; lostPct: number; underruns: number; jitterBufferMs: number | null; playoutMs: number | null; accelPct: number };
const results: Result[] = [];

async function measure(name: string, listener: Page): Promise<void> {
  const wav = `${OUT}/${name}-${test.info().repeatEachIndex}-${Date.now()}.wav`;
  const before = await snap(listener);
  const underrunsBefore = underruns();
  const rec = spawn('parecord', ['-d', 'mix.monitor', '--channels=2', '--rate=48000', '--format=s16le', '--file-format=wav', wav]);
  // Listened for at once: a recorder that fails to start has exited before it is stopped.
  const recorded = new Promise((resolve, reject) => { rec.on('exit', resolve); rec.on('error', reject); });
  await sleep(500);
  // A mono file to the left channel only: Alice's microphone.
  await run('paplay', ['-d', 'mix', '--channel-map=front-left', SIGNAL]);
  await sleep(2000); // the last words still on their way
  const after = await snap(listener);
  const underrunsDuring = underruns() - underrunsBefore;
  rec.kill('SIGINT');
  await recorded;
  const recording = readWav(wav);
  const windows = delays(recording);
  const s = summary(windows);
  const d = (a: number, b: number) => a - b;
  const result = {
    name, at: new Date().toISOString(), load: LOAD, ...s, lostPct: lostSpeechPct(recording, s.medianMs), underruns: underrunsDuring,
    jitterBufferMs: Math.round((d(after.jbDelay, before.jbDelay) / d(after.jbEmitted, before.jbEmitted)) * 1000) || null,
    jitterTargetMs: Math.round((d(after.jbTarget, before.jbTarget) / d(after.jbEmitted, before.jbEmitted)) * 1000) || null,
    playoutMs: Math.round((d(after.playDelay, before.playDelay) / d(after.playSamples, before.playSamples)) * 1000) || null,
    concealedPct: Math.round((d(after.concealed, before.concealed) / d(after.samples, before.samples)) * 1000) / 10 || 0,
    accelPct: Math.round((d(after.removed, before.removed) / d(after.samples, before.samples)) * 1000) / 10 || 0,
    contexts: after.contexts,
    lags: windows.map((w) => Math.round(w.lagMs)),
  };
  results.push(result);
  appendFileSync(`${OUT}/results.jsonl`, `${JSON.stringify(result)}\n`);
  console.log(JSON.stringify({ ...result, lags: undefined }));
}

// ---- plain pages: an https origin of their own (getUserMedia wants a secure context), served by the route
const PAGE = 'https://latency.test/';
async function plainPage(browser: Browser): Promise<Page> {
  const context = await browser.newContext();
  await context.addInitScript(TAP);
  await context.route(PAGE, (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html><title>latency</title>' }));
  const page = await context.newPage();
  await page.goto(PAGE);
  return page;
}
const MIC = { echoCancellation: true, noiseSuppression: true, autoGainControl: true };

type Play = 'element' | 'webaudio' | 'destination';
/**
 * duplex: Bob sends his own microphone back to Alice, as every friend in a call does. Experiments (ticket 99), each one of
 * dave's habits on Bob's side: stats (getStats every 2 s, receiver and sender every 5 s), sink (setSinkId('') on the
 * element that plays), slots (dave's three transceivers, Bob's microphone put on the first with replaceTrack).
 */
type Habit = 'stats' | 'sink' | 'slots';
async function plainCall(name: string, play: Play, engine: Engine, duplex = false, habits: Habit[] = []): Promise<void> {
  const launcher = { chromium, firefox }[engine];
  const [a, b] = await Promise.all([launcher.launch(launchOptions(engine, { pulse: ALICE })), launcher.launch(launchOptions(engine, { pulse: BOB }))]);
  try {
    const [alice, bob] = await Promise.all([plainPage(a), plainPage(b)]);
    const offer = await alice.evaluate(async ([mic, slots]) => {
      const pc = new RTCPeerConnection();
      const s = await navigator.mediaDevices.getUserMedia({ audio: mic });
      if (slots) { pc.addTransceiver(s.getAudioTracks()[0]!, { direction: 'sendrecv', streams: [s] }); pc.addTransceiver('video', { direction: 'sendrecv' }); pc.addTransceiver('audio', { direction: 'sendrecv' }); }
      else for (const t of s.getTracks()) pc.addTrack(t, s);
      await pc.setLocalDescription(await pc.createOffer());
      await new Promise<void>((r) => { if (pc.iceGatheringState === 'complete') r(); else pc.onicegatheringstatechange = () => { if (pc.iceGatheringState === 'complete') r(); }; });
      (window as unknown as { pc: RTCPeerConnection }).pc = pc;
      return pc.localDescription!.toJSON();
    }, [MIC, habits.includes('slots')] as const);
    const answer = await bob.evaluate(async ([offer, play, duplex, mic, habits]) => {
      const pc = new RTCPeerConnection();
      const slots = habits.includes('slots');
      const sink = (el: HTMLAudioElement) => { if (habits.includes('sink')) void (el as HTMLAudioElement & { setSinkId(id: string): Promise<void> }).setSinkId('').catch(() => {}); };
      const s = duplex ? await navigator.mediaDevices.getUserMedia({ audio: mic }) : null;
      if (s && !slots) for (const t of s.getTracks()) pc.addTrack(t, s);
      if (habits.includes('stats')) {
        setInterval(() => { void pc.getStats(); }, 2000);
        setInterval(() => { const t = pc.getTransceivers()[0]; if (t) { void t.receiver.getStats(); void t.sender.getStats(); } }, 5000);
      }
      pc.ontrack = (e) => {
        if (slots && e.transceiver !== pc.getTransceivers()[0]) return;
        const stream = e.streams[0] ?? new MediaStream([e.track]);
        if (play === 'element') { const el = new Audio(); el.srcObject = stream; sink(el); void el.play(); return; }
        // As dave does: a muted element first, without which Chrome feeds no remote audio into WebAudio.
        const keep = new Audio(); keep.muted = true; keep.srcObject = stream; void keep.play();
        const ctx = new AudioContext();
        const gain = ctx.createGain();
        ctx.createMediaStreamSource(stream).connect(gain);
        if (play === 'destination') { gain.connect(ctx.destination); return; }
        const dest = ctx.createMediaStreamDestination();
        gain.connect(dest);
        const el = new Audio(); el.srcObject = dest.stream; sink(el); void el.play();
      };
      await pc.setRemoteDescription(offer);
      if (s && slots) { const t = pc.getTransceivers()[0]!; t.direction = 'sendrecv'; await t.sender.replaceTrack(s.getAudioTracks()[0]!); }
      await pc.setLocalDescription(await pc.createAnswer());
      await new Promise<void>((r) => { if (pc.iceGatheringState === 'complete') r(); else pc.onicegatheringstatechange = () => { if (pc.iceGatheringState === 'complete') r(); }; });
      return pc.localDescription!.toJSON();
    }, [offer, play, duplex, MIC, habits] as const);
    await alice.evaluate((ans) => (window as unknown as { pc: RTCPeerConnection }).pc.setRemoteDescription(ans), answer);
    await bob.waitForFunction(() => (window as unknown as { __lat: { pcs: RTCPeerConnection[] } }).__lat.pcs[0]?.connectionState === 'connected');
    await sleep(5000); // the jitter buffer settles
    await measure(name, bob);
  } finally {
    await Promise.all([a.close(), b.close()]);
  }
}

const want = (name: string) => (ONLY ? ONLY.includes(name) : !/-listener-muted$|-no-mic-meter$|-mic-not-sent$|-duplex/.test(name) && (FIREFOX || !name.startsWith('firefox-')));

// Every scenario REPEAT times, one after another; the table at the end has a row per scenario.
test.describe.configure({ mode: 'serial', retries: 0 });
test.afterAll(() => {
  const by = new Map<string, Result[]>();
  for (const r of results) by.set(r.name, [...(by.get(r.name) ?? []), r]);
  const med = (xs: number[]) => { const v = xs.filter((x) => Number.isFinite(x)).sort((a, b) => a - b); return v.length ? v[Math.floor(v.length / 2)]! : NaN; };
  const rows = [...by].map(([name, rs]) => `| ${name} | ${rs.map((r) => r.medianMs).join(', ')} | ${med(rs.map((r) => r.medianMs))} | ${rs.map((r) => `${r.p10Ms}–${r.p90Ms}`).join(', ')} | ${rs.map((r) => `${r.matched}/${r.windows}`).join(', ')} | ${rs.map((r) => r.lostPct).join(', ')} | ${rs.map((r) => r.underruns).join(', ')} | ${rs.map((r) => r.jitterBufferMs ?? '–').join(', ')} | ${rs.map((r) => r.playoutMs ?? '–').join(', ')} | ${rs.map((r) => r.accelPct).join(', ')} |`);
  const table = [`Mouth to ear, ms (${LOAD ? `${LOAD} busy loops beside the browsers` : 'no extra load'}; each run's median over its windows)`, '',
    '| scenario | runs | median of runs | p10–p90 per run | windows matched | speech lost, % | underruns | jitter buffer | playout | sped up, % |', '|---|---|---|---|---|---|---|---|---|---|', ...rows].join('\n');
  appendFileSync(`${OUT}/summary.md`, `${table}\n\n`);
  console.log(table);
});

for (let k = 1; k <= REPEAT; k++) {
  const nth = REPEAT > 1 ? ` #${k}` : '';

  for (const engine of ['chromium', 'firefox'] as const) {
    const prefix = engine === 'firefox' ? 'firefox-' : '';
    for (const [scenario, play, duplex, habits] of [['webrtc', 'element', false, []], ['webrtc-webaudio', 'webaudio', false, []], ['webrtc-destination', 'destination', false, []], ['webrtc-duplex', 'element', true, []], ['webrtc-webaudio-duplex', 'webaudio', true, []],
      ['webrtc-webaudio-duplex-stats', 'webaudio', true, ['stats']], ['webrtc-webaudio-duplex-sink', 'webaudio', true, ['sink']], ['webrtc-webaudio-duplex-slots', 'webaudio', true, ['slots']], ['webrtc-webaudio-duplex-habits', 'webaudio', true, ['stats', 'sink', 'slots']]] as const) {
      const name = `${prefix}${scenario}`;
      test(`${name}${nth}`, async () => {
        test.skip(!want(name));
        await plainCall(name, play, engine, duplex, [...habits]);
      });
    }

    // -listener-muted: Bob mutes once he hears Alice; Firefox closes a microphone whose track is disabled some 3 s later
    // (report of 2026-12-04: a Firefox listener on Android sped every voice up 3 % until muting). Only when named.
    // Experiments on the listener's live microphone, noise removal off (only when named): -no-mic-meter gives the call's
    // context silence where dave meters the microphone (the speaking ring); -mic-not-sent sends nothing in its place.
    for (const [scenario, noiseRemoval, listenerMuted, patch] of [['dave', true, false, null], ['dave-no-noise-removal', false, false, null], ['dave-listener-muted', true, true, null], ['dave-no-noise-removal-listener-muted', false, true, null], ['dave-no-noise-removal-no-mic-meter', false, false, 'meter'], ['dave-no-noise-removal-mic-not-sent', false, false, 'send']] as const) {
      const name = `${prefix}${scenario}`;
      test(`${name}${nth}`, async ({ crowd }) => {
        test.skip(!want(name));
        const alice = await crowd.open('Alice', { pulse: ALICE, connect: false, engine });
        const bob = await crowd.open('Bob', { pulse: BOB, connect: false, engine });
        for (const f of [alice, bob]) {
          await f.context.addInitScript(TAP);
          if (!noiseRemoval) await f.context.addInitScript(() => localStorage.setItem('dave.audioSettings', JSON.stringify({ noiseRemoval: false })));
        }
        if (patch) await bob.context.addInitScript((what) => {
          const capture = (t: MediaStreamTrack | null) => !!t && t.kind === 'audio' && !!t.getSettings().deviceId;
          if (what === 'meter') {
            const create = AudioContext.prototype.createMediaStreamSource;
            AudioContext.prototype.createMediaStreamSource = function (this: AudioContext, stream: MediaStream) {
              return create.call(this, stream.getAudioTracks().some(capture) ? this.createMediaStreamDestination().stream : stream);
            };
          } else {
            const replace = RTCRtpSender.prototype.replaceTrack;
            RTCRtpSender.prototype.replaceTrack = function (this: RTCRtpSender, track: MediaStreamTrack | null) { return replace.call(this, capture(track) ? null : track); };
          }
        }, patch);
        await alice.open();
        await bob.open();
        await alice.join();
        await bob.join();
        await bob.connectedTo('Alice');
        await bob.hearing('Alice');
        if (listenerMuted) { await bob.button('Mute').click(); await sleep(5000); }
        await sleep(5000); // the jitter buffer settles
        await measure(name, bob.page);
      });
    }
  }
}

/** How loud a frequency is in x[from, from+len), as a sine's amplitude (Goertzel). */
function toneLevel(x: Float32Array, rate: number, hz: number, from: number, len: number): number {
  const k = 2 * Math.cos((2 * Math.PI * hz) / rate);
  let s1 = 0, s2 = 0;
  for (let i = from; i < from + len; i++) { const s = x[i]! + k * s1 - s2; s2 = s1; s1 = s; }
  return (2 * Math.sqrt(Math.max(0, s1 * s1 + s2 * s2 - k * s1 * s2))) / len;
}

/**
 * many-voices: five friends hum at once, each a note of their own at one loudness, into one listener who plays each
 * arriving track from an element of its own, as dave does on desktop Chromium. Chrome plays every arriving track through
 * the one output WebRTC has; libwebrtc's AudioMixerImpl once mixed only the three loudest into it, chosen afresh every
 * 10 ms (until Chrome 117). Listened for in what comes out of the listener's speaker: every note at the loudness it was
 * sent with, in every window. Five equal notes through such a mixer would take turns, each quieter and missing at times.
 */
const NOTES = [310, 470, 690, 1030, 1270];
const NOTE_LEVEL = 0.15;
test('many-voices', async () => {
  test.skip(!want('many-voices'));
  const browser = await chromium.launch(launchOptions('chromium', { pulse: BOB }));
  try {
    const listener = await plainPage(browser);
    for (const hz of NOTES) {
      const talker = await plainPage(browser);
      const offer = await talker.evaluate(async ({ hz, level }) => {
        const ctx = new AudioContext();
        const osc = ctx.createOscillator(), gain = ctx.createGain(), dest = ctx.createMediaStreamDestination();
        osc.frequency.value = hz;
        gain.gain.value = level;
        osc.connect(gain).connect(dest);
        osc.start();
        const pc = new RTCPeerConnection();
        for (const t of dest.stream.getTracks()) pc.addTrack(t, dest.stream);
        await pc.setLocalDescription(await pc.createOffer());
        await new Promise<void>((r) => { if (pc.iceGatheringState === 'complete') r(); else pc.onicegatheringstatechange = () => { if (pc.iceGatheringState === 'complete') r(); }; });
        (window as unknown as { pc: RTCPeerConnection }).pc = pc;
        return pc.localDescription!.toJSON();
      }, { hz, level: NOTE_LEVEL });
      const answer = await listener.evaluate(async (offer) => {
        const pc = new RTCPeerConnection();
        pc.ontrack = (e) => { const el = new Audio(); el.srcObject = e.streams[0] ?? new MediaStream([e.track]); void el.play(); };
        await pc.setRemoteDescription(offer);
        await pc.setLocalDescription(await pc.createAnswer());
        await new Promise<void>((r) => { if (pc.iceGatheringState === 'complete') r(); else pc.onicegatheringstatechange = () => { if (pc.iceGatheringState === 'complete') r(); }; });
        return pc.localDescription!.toJSON();
      }, offer);
      await talker.evaluate((ans) => (window as unknown as { pc: RTCPeerConnection }).pc.setRemoteDescription(ans), answer);
    }
    await listener.waitForFunction((n) => {
      const pcs = (window as unknown as { __lat: { pcs: RTCPeerConnection[] } }).__lat.pcs;
      return pcs.length === n && pcs.every((pc) => pc.connectionState === 'connected');
    }, NOTES.length);
    await sleep(3000);
    const wav = `${OUT}/many-voices-${Date.now()}.wav`;
    const rec = spawn('parecord', ['-d', 'mix.monitor', '--channels=2', '--rate=48000', '--format=s16le', '--file-format=wav', wav]);
    const recorded = new Promise((resolve, reject) => { rec.on('exit', resolve); rec.on('error', reject); });
    await sleep(4000);
    rec.kill('SIGINT');
    await recorded;
    const { rate, right } = readWav(wav);
    // 200 ms windows over the middle 3 s: each note's median level, and in how many windows it is within 2 dB of the level sent.
    const len = Math.round(rate * 0.2), first = Math.round(rate * 0.5), count = 15;
    const db = (a: number) => Math.round(20 * Math.log10(Math.max(a, 1e-9)) * 10) / 10;
    const per = NOTES.map((hz) => Array.from({ length: count }, (_, w) => db(toneLevel(right, rate, hz, first + w * len, len))));
    const sent = db(NOTE_LEVEL);
    const heard = per.map((levels) => levels.filter((l) => Math.abs(l - sent) <= 2).length);
    const rows = NOTES.map((hz, i) => `| ${hz} Hz | ${[...per[i]!].sort((a, b) => a - b)[Math.floor(count / 2)]} dB | ${heard[i]}/${count} |`);
    const table = [`Five friends humming at once into one listener, each from an element of its own (${await browser.version()})`, '', `| note | median level (sent ${sent} dB) | windows within 2 dB of it |`, '|---|---|---|', ...rows].join('\n');
    appendFileSync(`${OUT}/summary.md`, `${table}\n\n`);
    console.log(table);
    for (let i = 0; i < NOTES.length; i++) if (heard[i]! < count) throw new Error(`${NOTES[i]} Hz not at its level in the listener's speaker: ${per[i]!.join(', ')} dB`);
  } finally {
    await browser.close();
  }
});
