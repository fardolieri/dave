import type { Page } from '@playwright/test';
import { expect, needHooks, newSecret, test, openMenu } from './fixtures';

// Audio settings, volumes, the problem report, and the phone layout.

/** Full, Light or Off in the open Audio panel (ticket 104). */
const noiseRemoval = (page: Page, mode: 'Full' | 'Light' | 'Off') => page.locator('.panel').getByRole('radiogroup', { name: 'Noise removal' }).getByLabel(mode);

test('turning audio processing off warns, and the change reaches the microphone track live', async ({ crowd, browserName }) => {
  const alice = await crowd.open('Alice');
  await alice.join();
  await alice.selectedRoom.getByTitle('Audio settings', { exact: true }).click();
  const panel = alice.page.locator('.panel');
  await expect(panel.locator('.hint', { hasText: 'usually makes you sound worse' })).toBeVisible();
  // Noise removal (ticket 26) stands in for the browser's noise suppression, whose box is off limits while it runs.
  await expect(panel.getByLabel('Noise suppression')).toBeDisabled();
  await noiseRemoval(alice.page, 'Off').check();
  await expect(panel.locator('.warn')).toHaveCount(0);
  await panel.getByLabel('Noise suppression').uncheck();
  await expect(panel.locator('.warn')).toContainText('Audio processing is off');
  await needHooks(alice);
  await expect.poll(async () => (await alice.hook<{ settings: { noiseSuppression: boolean } }>('audio')).settings.noiseSuppression).toBe(false);
  await panel.getByLabel('Noise suppression').check();
  await expect(panel.locator('.warn')).toHaveCount(0);
  // Firefox's fake microphone runs no processing whatever it is asked for, so only Chromium's can show the change arriving.
  test.skip(browserName !== 'chromium', 'the fake microphone reports no processing here');
  // What the microphone reports, not the stored setting: Chromium keeps a track's processing whatever applyConstraints says,
  // so a change mid-call opens the microphone again.
  type Track = { track: { echoCancellation?: boolean; noiseSuppression?: boolean } | null };
  const track = async () => (await alice.hook<Track>('audio')).track;
  await expect.poll(async () => (await track())?.noiseSuppression).toBe(true);
  await panel.getByLabel('Noise suppression').uncheck();
  await expect.poll(async () => (await track())?.noiseSuppression).toBe(false);
  await panel.getByLabel('Noise suppression').check();
  await expect.poll(async () => (await track())?.noiseSuppression).toBe(true);
  await panel.getByLabel('Echo cancellation').uncheck();
  await expect.poll(async () => (await track())?.echoCancellation).toBe(false);
  await panel.getByLabel('Echo cancellation').check();
  await expect.poll(async () => (await track())?.echoCancellation).toBe(true);
});

test('noise removal runs on the outgoing voice, Light by default, Full when picked, the gate follows its slider, and Off sends the microphone again', async ({ crowd }) => {
  const alice = await crowd.open('Alice');
  const bob = await crowd.open('Bob');
  await alice.join();
  await bob.join();
  await alice.connectedTo('Bob');
  await needHooks(alice);
  type Audio = { noiseRemoval: string; mode: string; kind: string | null; sending: string | null; settings: { voiceThreshold: number }; track: { noiseSuppression?: boolean } | null; level: { voice: number; open: boolean } };
  const audio = () => alice.hook<Audio>('audio');
  // Headless Firefox on a runner without a sound device never gets a running AudioContext (see the cue test): noise removal
  // then waits, and what must hold is that the microphone goes out as it is.
  const context = await alice.hook<{ context: string | null }>('playback').then((p) => p.context);
  if (context !== 'running') {
    await expect.poll(async () => (await audio()).sending).toBe('microphone');
    await bob.hearing('Alice');
    test.skip(true, `no running AudioContext here (${context}), so noise removal waits; the microphone goes out as it is`);
  }
  // Light: RNNoise's 8-bit build (ticket 106), everyone's default since 2026-12-09.
  await expect.poll(async () => (await audio()).noiseRemoval, { message: 'Light runs' }).toBe('on');
  expect(await audio()).toMatchObject({ mode: 'light', kind: 'light', sending: 'processed' });
  expect((await audio()).track?.noiseSuppression).not.toBe(true); // the browser's own suppression stepped aside
  await bob.hearing('Alice');

  await alice.selectedRoom.getByTitle('Audio settings', { exact: true }).click();
  await expect(noiseRemoval(alice.page, 'Light')).toBeChecked();
  await expect(alice.page.locator('.panel .hint', { hasText: 'Light is new' })).toBeVisible();
  const gate = alice.page.locator('.panel').getByLabel('Voice gate');
  await gate.fill('0'); // all the way left: everything goes through
  await expect.poll(async () => (await audio()).settings.voiceThreshold).toBe(0);
  await expect.poll(async () => (await audio()).level.open, { message: 'the gate stands open' }).toBe(true);
  // RNNoise knows a beep for no voice.
  await gate.fill('100'); // the fake microphone beeps; no beep is a voice
  await expect.poll(async () => (await audio()).settings.voiceThreshold).toBe(0.95);
  await expect.poll(async () => (await audio()).level.open, { message: 'the gate shuts on a beep' }).toBe(false);
  await gate.fill('0');
  await expect.poll(async () => (await audio()).level.open).toBe(true);

  // Full: RNNoise on its float weights takes over the same voice, from a module of its own.
  await noiseRemoval(alice.page, 'Full').check();
  await expect.poll(async () => (await audio()).kind, { message: 'Full runs' }).toBe('full');
  await expect.poll(async () => (await audio()).noiseRemoval).toBe('on');
  expect(await audio()).toMatchObject({ mode: 'full', sending: 'processed' });
  await expect(alice.page.locator('.panel .hint', { hasText: 'Light is new' })).toHaveCount(0);
  await expect.poll(async () => (await audio()).level.open, { message: 'its gate stands open, at 0' }).toBe(true);
  await gate.fill('100');
  await expect.poll(async () => (await audio()).level.open, { message: 'its gate shuts on a beep, as Light\'s does' }).toBe(false);
  await gate.fill('0');
  await bob.hearing('Alice');

  await noiseRemoval(alice.page, 'Off').check();
  await expect.poll(async () => (await audio()).sending).toBe('microphone');
  expect(await audio()).toMatchObject({ noiseRemoval: 'off', mode: 'off', kind: null });
  await expect(alice.page.locator('.panel').getByLabel('Voice gate')).toHaveCount(0);
  await bob.hearing('Alice');
});

test('every friend moves onto Light once, those who had picked Full or Off too, and an Off picked after stays', async ({ crowd }) => {
  const alice = await crowd.open('Alice');
  await needHooks(alice);
  const stored = () => alice.page.evaluate(() => ({ old: localStorage.getItem('dave.audioSettings'), day: localStorage.getItem('dave.noiseRemoval'), back: localStorage.getItem('dave.noiseRemovalPick'), pick: localStorage.getItem('dave.noiseRemovalChoice') }));
  type Audio = { mode: string };
  // A friend who switched noise removal off before ticket 104, was moved to Light on the day of it and back to Full on
  // 2026-12-07, as those apps stored it.
  const day = '{"mode":"light","oldOn":false}';
  const back = '{"mode":"full","oldOn":false}';
  await alice.page.evaluate(([day, back]) => {
    localStorage.setItem('dave.audioSettings', '{"echoCancellation":true,"noiseSuppression":true,"autoGainControl":true,"microphoneId":"","speakerId":"","masterVolume":0.8,"noiseRemoval":false,"voiceThreshold":0.3,"lowBandwidthVoice":false,"voiceRepair":"fec"}');
    localStorage.setItem('dave.noiseRemoval', day!);
    localStorage.setItem('dave.noiseRemovalPick', back!);
    localStorage.removeItem('dave.noiseRemovalChoice');
  }, [day, back]);
  await alice.page.reload();
  // Nothing until the page has its hooks: just after a reload the new page may not have made them yet (ticket 107)
  const mode = async () => ((await alice.hasHooks()) ? (await alice.hook<Audio>('audio')).mode : null);
  await expect.poll(mode).toBe('light');
  await alice.join();
  await alice.selectedRoom.getByTitle('Audio settings', { exact: true }).click();
  await expect(noiseRemoval(alice.page, 'Light')).toBeChecked();
  // The switch is stored at once; `audioSettings` keeps its off for the apps before, and the older keys stay as they were.
  expect(JSON.parse((await stored()).pick!)).toEqual({ mode: 'light', oldOn: false });
  expect(await stored()).toMatchObject({ day, back });
  // Another setting changed: `audioSettings` is written whole, its noise removal still the off it had.
  await alice.page.locator('.panel').getByRole('radiogroup', { name: 'Voice repair' }).getByLabel('RED').check();
  await expect.poll(async () => JSON.parse((await stored()).old!)).toMatchObject({ noiseRemoval: false, voiceRepair: 'red', masterVolume: 0.8, voiceThreshold: 0.3 });
  // Light's module fetched in full before the reload, which would cut its download (ticket 62).
  await expect.poll(() => alice.page.evaluate(() => performance.getEntriesByType('resource').some((e) => e.name.includes('/rnnoise-int8') && (e as PerformanceResourceTiming).responseEnd > 0))).toBe(true);
  await alice.page.reload();
  await expect.poll(mode, { message: 'a reload keeps Light: the switch happens once' }).toBe('light');

  // Off picked after the switch stays off, over a reload. A reload in a call joins it again by itself (ticket 25).
  const rejoined = () => expect(alice.selectedRoom.locator('button.leave')).toBeVisible();
  await rejoined();
  await alice.selectedRoom.getByTitle('Audio settings', { exact: true }).click();
  await noiseRemoval(alice.page, 'Off').check();
  await expect.poll(mode).toBe('off');
  expect(JSON.parse((await stored()).pick!)).toEqual({ mode: 'off', oldOn: false });
  await alice.page.reload();
  await expect.poll(mode).toBe('off');

  // Full picked: stored as on for the apps before, which run their own for it.
  await rejoined();
  await alice.selectedRoom.getByTitle('Audio settings', { exact: true }).click();
  await expect(noiseRemoval(alice.page, 'Off')).toBeChecked();
  await noiseRemoval(alice.page, 'Full').check();
  await expect.poll(async () => JSON.parse((await stored()).pick!)).toEqual({ mode: 'full', oldOn: true });
  expect(JSON.parse((await stored()).old!)).toMatchObject({ noiseRemoval: true });
  // Full's module fetched in full before the reload, which would cut its download (ticket 62).
  await expect.poll(() => alice.page.evaluate(() => performance.getEntriesByType('resource').some((e) => e.name.includes('/rnnoise-little') && (e as PerformanceResourceTiming).responseEnd > 0))).toBe(true);
  await alice.page.reload();
  await expect.poll(mode).toBe('full');
});

test('noise removal keeps time with the microphone, and stops itself only when friends would hear it go wrong', async ({ crowd }) => {
  const alice = await crowd.open('Alice');
  const bob = await crowd.open('Bob');
  await alice.pickNoiseRemoval('light');
  await alice.join();
  await bob.join();
  await alice.connectedTo('Bob');
  await needHooks(alice);
  type Load = { pct: number; droppedMs: number };
  type Audio = { noiseRemoval: string; kind: string | null; sending: string | null; path: string | null; stop: string | null; deliveredMs: number | null; load: Load | null };
  type Hooks = { skewVoiceClock(f: number): void; strainVoice(l: Partial<Load>): void };
  const audio = () => alice.hook<Audio>('audio');
  const dave = (f: (d: Hooks) => void) => alice.page.evaluate(`(${f.toString()})(window.__dave)`);
  const context = await alice.hook<{ context: string | null }>('playback').then((p) => p.context);
  const frames = await alice.page.evaluate(() => typeof (window as unknown as { MediaStreamTrackProcessor?: unknown }).MediaStreamTrackProcessor === 'function');
  test.skip(!frames && context !== 'running', `no microphone frames and no running AudioContext here (${context}): noise removal waits`);
  await expect.poll(async () => (await audio()).noiseRemoval, { message: 'Light runs' }).toBe('on');
  // Chromium hands out the microphone's own frames; Firefox keeps the worklet in its own AudioContext.
  expect((await audio()).path).toBe(frames ? 'frames' : 'context');
  expect((await audio()).kind, 'Light, picked, is what the guard watches here').toBe('light');
  expect((await audio()).sending).toBe('processed');
  await bob.hearing('Alice');

  const first = await audio();
  test.skip(first.deliveredMs === null, 'this browser does not count the audio a track delivers, so nothing watches the clock');
  const t0 = Date.now();
  await alice.page.waitForTimeout(5000);
  const second = await audio();
  const rate = (second.deliveredMs! - first.deliveredMs!) / (Date.now() - t0);
  expect(rate, 'the processed voice goes out in real time').toBeGreaterThan(0.95);
  expect(rate).toBeLessThan(1.05);
  expect(second.load, 'the worker keeps up with the microphone').toMatchObject({ droppedMs: 0 });

  // The worker path cannot drift: a clock reading 5 percent fast is no reason to stop (it stopped a friend's on 2 Oct).
  await dave((d) => d.skewVoiceClock(1.05));
  await alice.page.waitForTimeout(18_000);
  expect((await audio()).noiseRemoval, 'a skewed clock leaves the worker path alone').toBe('on');
  await dave((d) => d.skewVoiceClock(1));

  // A few seconds of frames lost while the worker has time to spare: the device stalled, and noise removal stays on.
  await dave((d) => d.strainVoice({ droppedMs: 300, pct: 10 }));
  await alice.page.waitForTimeout(6000);
  expect((await audio()).noiseRemoval, 'a stall the worker did not cause leaves noise removal on').toBe('on');

  // A busy worker that keeps losing the microphone's frames: noise removal gives up and the microphone goes out as it is.
  // Light falls back as Full does.
  await dave((d) => d.strainVoice({ droppedMs: 300, pct: 120 }));
  await expect.poll(async () => (await audio()).noiseRemoval, { timeout: 15_000, message: 'noise removal stops' }).toBe('unavailable');
  expect(await audio()).toMatchObject({ sending: 'microphone', stop: 'overload', kind: null });
  await alice.selectedRoom.getByTitle('Audio settings', { exact: true }).click();
  await expect(alice.page.locator('.panel')).toContainText('Noise removal stopped: this device could not keep up with it');
  await bob.hearing('Alice');

  // Picking noise removal again tries again: Full here, which the same strain stops too; Light, picked after, runs.
  await dave((d) => d.strainVoice({}));
  await noiseRemoval(alice.page, 'Full').check();
  await expect.poll(async () => (await audio()).noiseRemoval).toBe('on');
  expect(await audio()).toMatchObject({ stop: null, kind: 'full' });
  await dave((d) => d.strainVoice({ droppedMs: 300, pct: 120 }));
  await expect.poll(async () => (await audio()).noiseRemoval, { timeout: 15_000, message: 'Full stops' }).toBe('unavailable');
  await expect(alice.page.locator('.panel')).toContainText('could not keep up with it, which friends hear as a choppy voice. The browser\'s own noise suppression is used instead.');
  await dave((d) => d.strainVoice({}));
  await noiseRemoval(alice.page, 'Off').check();
  await noiseRemoval(alice.page, 'Light').check();
  await expect.poll(async () => (await audio()).noiseRemoval).toBe('on');
  expect(await audio()).toMatchObject({ stop: null, kind: 'light' });
});

test('ticket 106: Full and Light each run on the same voice and report their load, which the run logs to compare them', async ({ crowd }, info) => {
  const alice = await crowd.open('Alice');
  const bob = await crowd.open('Bob');
  await needHooks(alice);
  const frames = await alice.page.evaluate(() => typeof (window as unknown as { MediaStreamTrackProcessor?: unknown }).MediaStreamTrackProcessor === 'function');
  test.skip(!frames, 'only the worker on the microphone\'s own frames (Chromium) reports its load');
  type Audio = { noiseRemoval: string; kind: string | null; load: { pct: number } | null };
  const median = (v: number[]) => [...v].sort((a, b) => a - b)[v.length >> 1]!;
  const loads: Record<string, number[]> = {};
  for (const kind of ['full', 'light'] as const) {
    await alice.pickNoiseRemoval(kind);
    await alice.join();
    if (kind === 'full') await bob.join();
    await alice.connectedTo('Bob');
    await expect.poll(async () => (await alice.hook<Audio>('audio')).kind).toBe(kind);
    await expect.poll(async () => (await alice.hook<Audio>('audio')).noiseRemoval).toBe('on');
    await alice.page.waitForTimeout(2000); // past the start, whose first readings take the worker's warm-up
    // A reading comes once a second of audio: ten of them.
    const seen: number[] = [];
    let last: unknown = null;
    for (let i = 0; seen.length < 10 && i < 60; i++) {
      await alice.page.waitForTimeout(500);
      const load = (await alice.hook<Audio>('audio')).load;
      if (load && JSON.stringify(load) !== JSON.stringify(last)) seen.push(load.pct);
      last = load;
    }
    loads[kind] = seen;
    await alice.leave();
  }
  const [full, light] = [median(loads['full']!), median(loads['light']!)];
  // In the run's log: the numbers the PR quotes for a runner. The two do the same work a frame (ticket 106), within what
  // a shared runner's readings wander, so no order between them is asserted.
  console.log(`noise removal load, percent of real time (${info.project.name}): Full ${JSON.stringify(loads['full'])}, median ${full}; Light ${JSON.stringify(loads['light'])}, median ${light}`);
  expect(full, 'Full reports a load').toBeGreaterThan(0);
  expect(light, 'Light reports a load').toBeGreaterThan(0);
});

test('ticket 40: the mic test plays my voice as friends get it, while friends get silence, see me muted, and go unheard', async ({ crowd, browserName }) => {
  const alice = await crowd.open('Alice');
  const bob = await crowd.open('Bob');
  const carol = await crowd.open('Carol');
  await alice.join();
  await bob.join();
  await alice.connectedTo('Bob');
  await needHooks(alice);
  type MicTest = { phase: string | null; clip: boolean; playing: boolean; follows: string | null; level: number | null; wire: string | null };
  const test40 = () => alice.hook<MicTest>('micTest');
  const bobGain = async () => (await alice.hook<{ peers: Array<{ name: string; voiceGain: number | null }> }>('volumes')).peers.find((p) => p.name === 'Bob')?.voiceGain;
  const aliceRow = bob.selectedRoom.locator('li.prow', { hasText: 'Alice' });
  const context = await alice.hook<{ context: string | null }>('playback').then((p) => p.context);
  test.skip(context !== 'running', `no running AudioContext here (${context}): nothing to play the test through`);
  await expect.poll(async () => (await alice.hook<{ noiseRemoval: string }>('audio')).noiseRemoval, { message: 'noise removal runs' }).toBe('on');

  await alice.selectedRoom.getByTitle('Audio settings', { exact: true }).click();
  const panel = alice.page.locator('.panel');
  await panel.getByLabel('Voice gate').fill('0'); // the fake microphone beeps, which the gate would shut on
  const live = panel.getByRole('button', { name: 'Hear yourself' });
  await live.click();
  await expect.poll(async () => (await test40()).phase).toBe('live');
  await expect(panel.locator('.warn', { hasText: "Friends can't hear you" })).toBeVisible();
  expect((await test40()).wire).toBe('silence');
  await expect(aliceRow).toContainText('muted');
  await expect.poll(bobGain, { message: 'Bob goes unheard' }).toBe(0);
  await expect.poll(async () => (await test40()).playing).toBe(true);
  const echo = async () => (await alice.hook<{ track: { echoCancellation?: boolean } | null }>('audio')).track?.echoCancellation;
  // Firefox's fake microphone runs no processing whatever it is asked for: there echo cancellation always reads off.
  if (browserName === 'chromium') await expect.poll(echo, { message: 'echo cancellation steps aside while I hear myself' }).toBe(false);
  expect((await test40()).follows).toBe('processed');
  // RNNoise (Light, the default here since 2026-12-09; measured on Full) takes Chromium's beeps for no voice: it lets the first
  // ones through, then within a second leaves about 3e-5 of them, against 1e-14 or less with nothing playing. Flaky, 4
  // in 40 (run 37887013263), while this asked for 0.001, which only the first beeps reached. The level of the voice as it
  // is follows below, with noise removal off.
  if (browserName === 'chromium') await expect.poll(async () => (await test40()).level ?? 0, { message: 'my processed voice plays' }).toBeGreaterThan(1e-6);
  // A setting changed mid-test: the test follows the voice that would go out, here the microphone as it is.
  await alice.cuesPlayed();
  await carol.join(); // no join cue: I hear nothing but myself
  await expect.poll(() => alice.inCall().then((n) => n.length)).toBe(3);
  await alice.page.waitForTimeout(500);
  expect(await alice.cuesPlayed()).toEqual([]);
  // Nor a game's sound, which asks for the cues' context itself as this hook does: it gets none until the test is over.
  const sounded = () => alice.page.evaluate(() => {
    const w = window as unknown as { __cuesPlayed: string[]; __davePlayCues: (n: number) => void };
    w.__cuesPlayed.splice(0);
    w.__davePlayCues(1);
    return w.__cuesPlayed.splice(0).length;
  });
  expect(await sounded()).toBe(0);
  await noiseRemoval(alice.page, 'Off').check();
  await expect.poll(async () => (await alice.hook<{ sending: string }>('audio')).sending).toBe('microphone');
  expect((await test40()).follows).toBe('microphone');
  await expect.poll(async () => (await test40()).level ?? 0, { message: 'the microphone as it is plays' }).toBeGreaterThan(0.001);
  expect((await test40()).wire).toBe('silence');
  await live.click(); // the lit button ends it
  await expect.poll(async () => (await test40()).phase).toBe(null);
  // Where this test runs in Firefox at all, nothing here says its cues' context runs as well.
  if (browserName === 'chromium') await expect.poll(sounded, { message: 'sounds are back after the test' }).toBeGreaterThan(0);
  if (browserName === 'chromium') await expect.poll(echo, { message: 'echo cancellation is back' }).toBe(true);
  expect((await test40()).wire).toBe('voice');
  await expect(aliceRow).not.toContainText('muted');
  await expect.poll(bobGain).toBe(1);
  await bob.hearing('Alice');

  // Record 5 s: the recording plays back by itself, and the call comes back once it has played.
  await panel.getByRole('button', { name: 'Record 5 s' }).click();
  await expect.poll(async () => (await test40()).phase).toBe('recording');
  await expect(aliceRow).toContainText('muted');
  await expect.poll(async () => (await test40()).phase, { timeout: 10_000 }).toBe('playing');
  expect((await test40()).clip).toBe(true);
  const recorded = await alice.hook<{ seconds: number; peak: number }>('micTestClip');
  expect(recorded.seconds, 'about 5 s recorded').toBeGreaterThan(4);
  expect(recorded.peak, 'the recording holds my voice').toBeGreaterThan(0.001);
  await expect.poll(async () => (await test40()).phase, { timeout: 15_000, message: 'the recording played to its end' }).toBe(null);
  await expect(aliceRow).not.toContainText('muted');
  await expect.poll(bobGain).toBe(1);

  // Play it again, then close the panel: closing ends the test.
  await panel.getByRole('button', { name: 'Play' }).click();
  await expect.poll(async () => (await test40()).phase).toBe('playing');
  await alice.selectedRoom.getByTitle('Audio settings', { exact: true }).click();
  await expect.poll(async () => (await test40()).phase).toBe(null);
  await expect(aliceRow).not.toContainText('muted');

  // Muted before the test: the test still hears me, Mute ends it, and I stay muted.
  await alice.selectedRoom.getByRole('button', { name: 'Mute' }).click();
  await expect(aliceRow).toContainText('muted');
  await alice.selectedRoom.getByTitle('Audio settings', { exact: true }).click();
  await live.click();
  await expect.poll(async () => (await test40()).level ?? 0, { message: 'a muted microphone still plays in the test' }).toBeGreaterThan(0.001);
  await alice.selectedRoom.getByRole('button', { name: 'Unmute' }).click();
  await expect.poll(async () => (await test40()).phase).toBe(null);
  await expect(aliceRow).not.toContainText('muted');
  expect((await test40()).wire).toBe('voice');
});

test('low bandwidth voice caps the voice both ways from one side, and the delay to each friend shows beside the name', async ({ crowd }) => {
  const alice = await crowd.open('Alice');
  const bob = await crowd.open('Bob');
  await alice.join();
  await bob.join();
  await alice.connectedTo('Bob');
  await needHooks(alice);
  await expect(alice.selectedRoom.locator('li.prow', { hasText: 'Bob' }).locator('.lag')).toHaveText(/^\d+ ms$/);

  type Voice = { packetsSent?: number; bytesSent?: number };
  type Inbound = { jitterBufferTargetDelay?: number; jitterBufferEmittedCount?: number };
  type Diag = { lowBandwidthVoice: boolean; peers: Array<{ asksLowVoice: boolean; outboundVoice: Voice | null; inboundVoice: Inbound | null }> };
  /** The voice buffer (ticket 28): what the receiver was asked for, and the target the browser says it held over two seconds, in ms. */
  const voiceBuffer = async (f: typeof alice) => {
    const inbound = async () => (await f.hook<Diag>('diagnostics')).peers[0]?.inboundVoice ?? {};
    const a = await inbound();
    await f.page.waitForTimeout(2000);
    const b = await inbound();
    const n = (b.jitterBufferEmittedCount ?? 0) - (a.jitterBufferEmittedCount ?? 0);
    const asked = (await f.hook<Array<{ voiceBufferMs: number | null }>>('peers'))[0]?.voiceBufferMs ?? null;
    return { asked, targetMs: n > 0 ? (((b.jitterBufferTargetDelay ?? 0) - (a.jitterBufferTargetDelay ?? 0)) / n) * 1000 : 0 };
  };
  const sent = async (f: typeof alice) => (await f.hook<Diag>('diagnostics')).peers[0]?.outboundVoice ?? {};
  /** What one friend's voice encoder puts out over two seconds: packets per second, payload kbps. Engine-neutral: Firefox's codec stats show its own fmtp, not the one it obeys. */
  const rate = async (f: typeof alice) => {
    const a = await sent(f);
    await f.page.waitForTimeout(2000);
    const b = await sent(f);
    return { pps: ((b.packetsSent ?? 0) - (a.packetsSent ?? 0)) / 2, kbps: (((b.bytesSent ?? 0) - (a.bytesSent ?? 0)) * 8) / 2000 };
  };
  const low = (r: { pps: number; kbps: number }) => r.pps < 20 && r.kbps <= 14; // 60 ms packets at 12 kbps, fewer still in silence
  // 10 ms packets: ten milliseconds sooner from mouth to ear than the browsers' own 20 (report of 2026-11-29, ticket 96).
  const full = (r: { pps: number; kbps: number }) => r.pps > 80;
  await expect.poll(() => rate(alice).then(full), { message: 'full voice at first' }).toBe(true);

  await alice.selectedRoom.getByTitle('Audio settings', { exact: true }).click();
  await alice.page.locator('.panel').getByLabel('Low bandwidth voice').check();
  // Alice's own encoder follows the rewritten answer, Bob's the rewritten offer: Alice alone switched it on.
  for (const f of [alice, bob]) await expect.poll(() => rate(f).then(low), { message: `${f.name} sends low bandwidth voice` }).toBe(true);
  // Both play the other's voice from a longer buffer. Firefox holds about half of it (100 ms of the 200 asked, 2026-09-27).
  for (const f of [alice, bob]) await expect.poll(() => voiceBuffer(f), { message: `${f.name} buffers the voice longer` }).toMatchObject({ asked: 200, targetMs: expect.any(Number) });
  for (const f of [alice, bob]) expect((await voiceBuffer(f)).targetMs).toBeGreaterThanOrEqual(150);
  expect((await bob.hook<Diag>('diagnostics')).peers[0]?.asksLowVoice).toBe(true);
  await bob.hearing('Alice');
  await alice.hearing('Bob');

  await alice.page.reload(); // the setting is remembered, and a fresh connection starts with it
  await alice.connectedTo('Bob');
  await expect.poll(() => rate(bob).then(low), { message: 'Bob sends low bandwidth voice to the reloaded Alice' }).toBe(true);

  await alice.selectedRoom.getByTitle('Audio settings', { exact: true }).click();
  await alice.page.locator('.panel').getByLabel('Low bandwidth voice').uncheck();
  // Flaked once in Firefox against nightly (2026-10-08, run 37784001226): the Room dropped both sockets right after this
  // offer went out, it was lost, and Alice's voice stayed low. The app wrongly never sent it again; now it does (see
  // resendOffer in client/call.ts, and its test in resilience.spec.ts).
  for (const f of [alice, bob]) await expect.poll(() => rate(f).then(full), { message: `${f.name} is back to full voice` }).toBe(true);
  expect((await alice.hook<Diag>('diagnostics')).lowBandwidthVoice).toBe(false);
  expect((await bob.hook<Diag>('diagnostics')).peers[0]?.asksLowVoice).toBe(false);
  // The low voice floor is gone. What is still asked is the buffer that follows the line (ticket 34), whose first step is
  // 200 ms too: a rough window as the voice switches back can raise it, for a minute (ticket 69).
  for (const f of [alice, bob]) {
    const [p] = await f.hook<Array<{ voiceBufferMs: number | null; adaptiveMs: number | null }>>('peers');
    expect(p?.voiceBufferMs ?? null).toBe(p?.adaptiveMs ?? null);
  }
  await bob.hearing('Alice');
});

test('a friend\'s volume and the master volume multiply, and survive a reload', async ({ crowd }) => {
  const alice = await crowd.open('Alice');
  const bob = await crowd.open('Bob');
  await alice.join();
  await bob.join();
  await alice.connectedTo('Bob');
  await needHooks(alice);
  const gainOfBob = async () => (await alice.hook<{ peers: Array<{ name: string; voiceGain: number | null }> }>('volumes')).peers.find((p) => p.name === 'Bob')?.voiceGain;

  await alice.selectedRoom.locator('li.prow', { hasText: 'Bob' }).locator('button.vol').click();
  await alice.selectedRoom.locator('.volrow input[type=range]').fill('60');
  await expect.poll(gainOfBob).toBeCloseTo(0.6);
  await expect(alice.selectedRoom.locator('li.prow', { hasText: 'Bob' }).locator('button.vol')).toContainText('60%');

  await alice.selectedRoom.getByTitle('Audio settings', { exact: true }).click();
  await alice.page.locator('.panel label.mvol input[type=range]').fill('50');
  await expect.poll(gainOfBob).toBeCloseTo(0.3);

  await alice.page.reload();
  await alice.connected();
  await expect(alice.button('Leave')).toBeVisible(); // a reload rejoins the call by itself (ticket 24)
  await alice.connectedTo('Bob');
  await expect.poll(gainOfBob).toBeCloseTo(0.3);
});

test('regression: a volume set in one room survives one set in another', async ({ crowd }) => {
  // Oct 2026, Grumpy Friend review: each room's call kept its own copy of the saved volumes and wrote it back whole, so
  // a volume set in one room dropped the one set in the other.
  const other = { secret: newSecret(), name: 'Other' };
  const alice = await crowd.open('Alice');
  const carol = await crowd.open('Carol', { rooms: [other] });
  const bob = await crowd.open('Bob', { rooms: [crowd.room, other] });
  const setVolume = async (of: string, value: string) => {
    await bob.selectedRoom.locator('li.prow', { hasText: of }).locator('button.vol').click();
    await bob.selectedRoom.locator('.volrow input[type=range]').fill(value);
  };
  const saved = () => bob.page.evaluate(() => Object.values(JSON.parse(localStorage.getItem('dave.volumes') ?? '{}') as Record<string, number>).sort());

  await alice.join();
  await bob.join();
  await bob.connectedTo('Alice');
  await setVolume('Alice', '40');
  await expect.poll(saved).toEqual([0.4]);
  await bob.leave();

  await bob.selectRoom('Other');
  await carol.join();
  await bob.join();
  await bob.connectedTo('Carol');
  await setVolume('Carol', '50');
  await expect.poll(saved).toEqual([0.4, 0.5]);
});

test('a problem report is sent to the error log, with the friend told so', async ({ crowd }) => {
  const alice = await crowd.open('Alice', { plainUserAgent: true });
  await openMenu(alice.page);
  await alice.page.getByRole('button', { name: 'Report a problem' }).click();
  const dialog = alice.page.locator('dialog.report');
  await dialog.locator('select').selectOption('text');
  await dialog.getByLabel(/Blocking/).check();
  await dialog.locator('textarea').fill('automated test report, please ignore');
  const before = alice.posthog.length;
  await dialog.getByRole('button', { name: 'Send' }).click();
  await expect(dialog.locator('.ok')).toContainText('Sent, thank you');
  await expect.poll(() => alice.posthog.length, { message: 'the report went out (to the local stand-in for PostHog)' }).toBeGreaterThan(before);
  await dialog.getByRole('button', { name: 'Close' }).click();
  await expect(dialog).not.toBeVisible();
});

test('a wish goes out as its own event, its words alone, without being asked how bad it is', async ({ crowd }) => {
  const alice = await crowd.open('Alice', { telemetry: 'off', plainUserAgent: true });
  await openMenu(alice.page);
  await alice.page.getByRole('button', { name: 'Report a problem' }).click();
  const dialog = alice.page.locator('dialog.report');
  await expect(dialog.getByText('How bad is it?')).toBeVisible();
  await dialog.locator('select').selectOption('wish');
  await expect(dialog.getByText('How bad is it?'), 'a wish hurts nobody').toHaveCount(0);
  await expect(dialog.getByRole('heading')).toHaveText('Make a wish');
  await expect(dialog.locator('textarea')).toHaveAttribute('placeholder', /What would you like/);
  await dialog.locator('textarea').fill('automated test wish, please ignore');
  const sent = alice.page.waitForRequest(/\/diag\/e\/$/);
  await dialog.getByRole('button', { name: 'Send' }).click();
  await expect(dialog.locator('.ok')).toContainText('Sent, thank you');
  const event = (await sent).postDataJSON();
  expect(event).toMatchObject({ event: 'wish', properties: { text: 'automated test wish, please ignore' } });
  expect(event.properties, 'nothing about the tab goes with a wish').not.toHaveProperty('report');
});

/** Opens the report dialog, picks the wish and writes it; the caller sends it. */
async function writeWish(page: import('@playwright/test').Page) {
  await openMenu(page);
  await page.getByRole('button', { name: 'Report a problem' }).click();
  const dialog = page.locator('dialog.report');
  await dialog.locator('select').selectOption('wish');
  await dialog.locator('textarea').fill('automated test wish, please ignore');
  return dialog;
}

test('regression: a wish without the opt-in gets past a tracker blocker that blocks PostHog\'s own paths', async ({ crowd }) => {
  // Two friends' wishes never reached PostHog (November 2026). EasyPrivacy, on by default in uBlock Origin and Brave,
  // blocks `/i/v0/e/*` on every site, our own origin too: the blocker is stood in for by that one rule. Routes added
  // later are asked first, so this one comes before the fixture's stand-in for PostHog.
  const alice = await crowd.open('Alice', { telemetry: 'off', plainUserAgent: true });
  await alice.context.route(/\/i\/v0\/e\//, (r) => r.abort('blockedbyclient'));
  const dialog = await writeWish(alice.page);
  const answered = alice.page.waitForResponse((r) => r.request().method() === 'POST' && /"event":"wish"/.test(r.request().postData() ?? ''), { timeout: 10_000 });
  await dialog.getByRole('button', { name: 'Send' }).click();
  expect((await answered).ok(), 'the wish reached the stand-in for PostHog').toBe(true);
  await expect(dialog.locator('.ok')).toContainText('Sent, thank you');
});

test('regression: a wish from a friend who said yes also gets past that blocker', async ({ crowd }) => {
  // With the yes the SDK sends, and the project's remote config moves its events to `/i/v0/e/` (the live site's answers
  // `{"analytics":{"endpoint":"/i/v0/e/"}}`), which the blocker stops. The stand-in answers the same, before the page loads.
  const alice = await crowd.open('Alice', { plainUserAgent: true, connect: false });
  await alice.context.route(/\/diag\/array\/[^/]+\/config$/, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ analytics: { endpoint: '/i/v0/e/' } }) }));
  await alice.context.route(/\/i\/v0\/e\//, (r) => r.abort('blockedbyclient'));
  alice.expectWarning(/ERR_BLOCKED_BY_CLIENT/); // the SDK's own events, which the blocker stops as it is meant to
  const configured = alice.page.waitForResponse(/\/diag\/array\/[^/]+\/config$/);
  await alice.open();
  await configured;
  const dialog = await writeWish(alice.page);
  const answered = alice.page.waitForResponse((r) => r.request().method() === 'POST' && /"event":"wish"/.test(r.request().postData() ?? ''), { timeout: 10_000 });
  await dialog.getByRole('button', { name: 'Send' }).click();
  const response = await answered;
  expect(response.ok(), 'the wish reached the stand-in for PostHog').toBe(true);
  await expect(dialog.locator('.ok')).toContainText('Sent, thank you');
  // Beside the friend's replay and person, as the SDK's own events are.
  const sent = response.request().postDataJSON();
  expect(sent.distinct_id, 'the friend, not anonymous').not.toBe('anonymous');
  expect(sent.properties.$session_id, 'the session of the replay').toEqual(expect.any(String));
  expect(sent.properties, 'a person to keep it beside').not.toHaveProperty('$process_person_profile');
});

test('regression: a wish the browser does not let out is not called sent, and Copy is offered instead', async ({ crowd }) => {
  const alice = await crowd.open('Alice', { telemetry: 'off', plainUserAgent: true });
  await alice.context.route(/\/diag\//, (r) => r.abort('blockedbyclient'));
  alice.expectWarning(/wish not sent/);
  alice.expectWarning(/ERR_BLOCKED_BY_CLIENT/);
  const dialog = await writeWish(alice.page);
  await dialog.getByRole('button', { name: 'Send' }).click();
  await expect(dialog.locator('.warn')).toContainText('Not sent');
  await expect(dialog.locator('.warn')).toContainText('Copy');
  await expect(dialog.locator('.ok'), 'nothing says it went').toHaveCount(0);
});

test('About shows the relay this month and the free plan today, the figure nearest its limit first, and nothing where that is not known', async ({ crowd }) => {
  const alice = await crowd.open('Alice', { connect: false });
  // The path reaches the Worker, not the single-page app's index.html: no line (204, no token) or an answer in JSON. Asked
  // from the context's own request client, which the route below does not answer.
  const real = await alice.context.request.get('/relay-usage');
  expect(real.status() === 204 || (real.status() === 200 && real.headers()['content-type']?.startsWith('application/json')), `the Worker answers: ${real.status()} ${real.headers()['content-type']}`).toBe(true);
  // The Worker's answer is made up here: the live numbers are Cloudflare's, and a local build has no token to ask with.
  // On the context, as fixtures.ts does for /diag/ (the page's own routes may not see a request once the service worker
  // controls the page), and before the page loads, which asks at once.
  let answer: { status: number; body?: unknown } = { status: 200, body: { error: 'unavailable' } };
  await alice.context.route('**/relay-usage', (route) => route.fulfill({ status: answer.status, contentType: 'application/json', body: answer.body === undefined ? undefined : JSON.stringify(answer.body) }));
  // The server's history all but empty: its own figures (its test, below) stay out of the nearest named on the fold.
  await alice.context.route('**/history-usage', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ bytes: 1000, budget: 4e9, entries: 1, oldest: null, asOf: Date.now() }) }));
  await alice.open();
  const dialog = alice.page.locator('dialog.about');
  // The figures are folded away (details.usage-all); the fold stays as it was left between opens of the dialog.
  const fold = dialog.locator('details.usage-all');
  const about = async () => {
    await openMenu(alice.page);
    await alice.page.getByRole('button', { name: 'About' }).click();
    await expect(dialog).toBeVisible();
    await expect(fold).toBeVisible();
    if (!(await fold.evaluate((d) => (d as HTMLDetailsElement).open))) await fold.locator('summary').click();
  };
  const close = () => dialog.getByRole('button', { name: 'Close' }).click();
  const meter = (id: string) => dialog.locator(`.meter[data-meter="${id}"]`);
  await openMenu(alice.page);
  await alice.page.getByRole('button', { name: 'About' }).click();
  await expect(fold, 'folded at first').toBeVisible();
  expect(await fold.evaluate((d) => (d as HTMLDetailsElement).open)).toBe(false);
  await expect(fold.locator('summary'), 'no nearest named while a figure is not known').toHaveText('Usage and limits');
  await dialog.getByRole('button', { name: 'Close' }).click();
  await about();
  await expect(dialog.locator('.usage-unknown', { hasText: "Cloudflare's figures" }), 'nothing known yet').toContainText('not known right now');
  // Cloudflare's figures only: the server's history has a section of its own (ADR 0009), with its own test.
  const cloudflare = dialog.locator('.usage:not([aria-label="Kept on the server"]) .meter');
  await expect(cloudflare).toHaveCount(0);
  await close();

  // The page's day, as the app reads it, and its month's first: the relay's month is drawn with its pace only when it is
  // this one (client/Dialogs.tsx), so a fixed date fails the test from the next month on.
  const day = await alice.page.evaluate(() => new Date().toISOString().slice(0, 10));
  const since = `${day.slice(0, 8)}01`;
  const month = new Date(since).toLocaleString('en', { month: 'short', timeZone: 'UTC' });
  // The live site's part: 25 of every 90, the previews the other 65, so each side is as far into its share as the other
  // (core/relayusage.ts, sideOf, SIDE_SHARES): the dialog warns by its own side's share, the live site's here, a
  // preview's on a preview.
  const live = { objectRequests: 21_842.8, workerRequests: 3_953.3, rowsWritten: 7_263.1, rowsRead: 14_902.8, compute: 371.25 };
  const today = { day, objectRequests: 78_634, workerRequests: 14_232, rowsWritten: 26_147, rowsRead: 53_650, compute: 1336.5, stored: 83_210_240, live };
  answer = { status: 200, body: { bytes: 14_066_575_220, limit: 1e12, since, asOf: Date.now(), today } };
  await about();
  await expect(meter('relay')).toContainText('14 GB of 1 TB');
  await expect(meter('relay')).toContainText('1.4%');
  await expect(meter('relay').getByRole('meter')).toHaveAttribute('aria-valuenow', '14066575220');
  await expect(dialog.locator('.usage', { hasText: 'Relay this month' })).toContainText(new RegExp(`since (1 ${month}|${month} 1)`));
  // Today's free plan, the figure nearest its limit first, or nearest this side's share of it, said in words past half.
  await expect(dialog.locator('.usage', { hasText: 'Free plan today' }).locator('.meter-name')).toHaveText(['Room requests', 'Rows written', 'Worker requests', 'Room time', 'Stored', 'Rows read']);
  await expect(meter('objectRequests')).toContainText('⚠ 79%');
  // The nearest of all: this side's part of the room requests, against its share (core/relayusage.ts, SIDE_SHARES).
  await expect(fold.locator('summary'), 'the nearest named on the fold').toHaveText(/^Usage and limits⚠ nearest: Room requests \((live site|previews)\), 87%$/);
  await expect(meter('objectRequests')).toContainText('78,634 of 100,000');
  await expect(meter('stored')).toContainText('83 MB of 5 GB');
  // Each side's part, of its share: past half of it, said in words too.
  await expect(meter('objectRequests').locator('.meter-split')).toHaveText('⚠ Live site 21,843 (87% of its share) · ⚠ previews 56,791 (87%)');
  await expect(meter('objectRequests')).toHaveAttribute('data-fill', 'bad');
  await expect(meter('compute').locator('.meter-split')).toHaveText('Live site 371 GB-s (11% of its share) · previews 965 GB-s (11%)');
  await expect(meter('stored').locator('.meter-split'), 'a total, shared by none').toHaveCount(0);
  await expect(dialog.locator('.shares-note')).toContainText('The live site gets 25 % of every daily limit, the previews 65 %');
  await expect(meter('rowsRead')).toHaveAttribute('data-fill', 'ok');
  await expect(dialog.locator('.usage', { hasText: 'Free plan today' })).toContainText(/resets in \d+ (h|min)/);
  // A line where an even pace would have each bar by now: the day's on the daily figures, the month's on the relay's,
  // none on Stored, a total.
  const paceAt = async (id: string) => parseFloat((await meter(id).locator('.meter-pace').getAttribute('style'))!.replace(/^.*left:\s*/, ''));
  const elapsed = await alice.page.evaluate(() => { const n = new Date(); return { day: (n.getTime() - Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate())) / 864e5, month: (n.getTime() - Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), 1)) / (Date.UTC(n.getUTCFullYear(), n.getUTCMonth() + 1, 1) - Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), 1)) }; });
  expect(Math.abs((await paceAt('objectRequests')) - elapsed.day * 100), 'the day so far').toBeLessThan(1);
  expect(Math.abs((await paceAt('relay')) - elapsed.month * 100), 'the month so far').toBeLessThan(1);
  await expect(meter('stored').locator('.meter-pace')).toHaveCount(0);
  await expect(meter('stored')).not.toHaveAttribute('data-ahead');
  await expect(dialog.locator('.usage-note')).toContainText('even pace');
  await close();

  // Yesterday's figures are not today's: the relay stays, the free plan's day goes.
  answer = { status: 200, body: { bytes: 14_066_575_220, limit: 1e12, since, asOf: Date.now(), today: { ...today, day: '2020-01-01' } } };
  await needHooks(alice);
  await alice.hook('refreshRelayUsage');
  await about();
  await expect(meter('relay')).toBeVisible();
  await expect(meter('objectRequests')).toHaveCount(0);
  await close();

  // A failed ask keeps what was known: the figure stays, and so does what it decides (client/relay.ts).
  answer = { status: 200, body: { error: 'unavailable' } };
  await about();
  await alice.hook('refreshRelayUsage'); // its answer taken in, not only arrived: the figure is still there after it
  await expect(meter('relay')).toContainText('14 GB of 1 TB');
  await close();

  answer = { status: 204 };
  await about();
  await expect(dialog.locator('dt', { hasText: 'Version' })).toBeVisible();
  await expect(cloudflare, "a Worker without the token: none of Cloudflare's figures").toHaveCount(0);
});

test('ADR 0009: About shows how full the server\'s history is and how far back it reaches, and says so when that is not known', async ({ crowd }) => {
  const alice = await crowd.open('Alice', { connect: false });
  // The path reaches the Worker and its Store, which answer in JSON. Asked from the context's own request client.
  const real = await alice.context.request.get('/history-usage');
  expect(real.status()).toBe(200);
  expect(real.headers()['content-type']).toBe('application/json');
  expect(await real.json()).toMatchObject({ budget: 4_000_000_000 });
  // Made up from here on, on the context as the relay's test does: the real window is the whole site's.
  let answer: unknown = { error: 'unavailable' };
  await alice.context.route('**/history-usage', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(answer) }));
  await alice.open();
  const dialog = alice.page.locator('dialog.about');
  // The figures are folded away (details.usage-all); the fold stays as it was left between opens of the dialog.
  const fold = dialog.locator('details.usage-all');
  const about = async () => {
    await openMenu(alice.page);
    await alice.page.getByRole('button', { name: 'About' }).click();
    await expect(dialog).toBeVisible();
    await expect(fold).toBeVisible();
    if (!(await fold.evaluate((d) => (d as HTMLDetailsElement).open))) await fold.locator('summary').click();
  };
  const close = () => dialog.getByRole('button', { name: 'Close' }).click();
  await about();
  const kept = dialog.locator('.usage', { hasText: 'Kept on the server' });
  await expect(kept, 'nothing known yet').toContainText('Not known right now');
  await expect(kept.locator('.meter')).toHaveCount(0);
  await close();

  answer = { bytes: 1_234_567, budget: 4e9, entries: 1100, oldest: Date.UTC(2026, 10, 4, 12), asOf: Date.now() };
  await about();
  await expect(kept.locator('.meter[data-meter="kept"]')).toContainText('1.2 MB of 4 GB');
  await expect(kept.locator('.meter-pct')).toHaveText('<0.1%');
  await expect(kept.locator('h4')).toContainText(/back to .*2026/);
  await expect(kept.getByRole('meter')).toHaveAttribute('aria-valuenow', '1234567');
  await close();

  // Today's use of the history's own daily shares, the nearest first, each with its pace line; a share used up is
  // ahead of any pace before midnight, one not touched behind it. Yesterday's are not shown.
  const day = await alice.page.evaluate(() => new Date().toISOString().slice(0, 10));
  const shares = { syncs: 40_000, written: 85_000, read: 4_000_000 };
  answer = { bytes: 1_234_567, budget: 4e9, entries: 1100, oldest: Date.UTC(2026, 10, 4, 12), asOf: Date.now(), today: { day, syncs: 40_000, written: 1_700, read: 0 }, shares };
  await about();
  await expect(kept.locator('.meter-name')).toHaveText(['Texts and files', 'Syncs today', 'Rows written today', 'Rows read today']);
  await expect(kept.locator('.meter[data-meter="kept"] .meter-pace'), 'the window is not a day\'s').toHaveCount(0);
  const syncs = kept.locator('.meter[data-meter="kept-syncs"]');
  await expect(syncs).toContainText('40,000 of 40,000');
  await expect(fold.locator('summary')).toContainText('nearest: Syncs today, 100%');
  await expect(syncs).toHaveAttribute('data-fill', 'bad');
  await expect(syncs).toHaveAttribute('data-ahead', 'true');
  await expect(syncs).toContainText('ahead of an even pace');
  await expect(syncs.getByRole('meter')).toHaveAttribute('aria-valuetext', /ahead of an even pace/);
  await expect(kept.locator('.meter[data-meter="kept-written"]')).toContainText('1,700 of 85,000');
  await expect(kept.locator('.meter[data-meter="kept-read"]')).toHaveAttribute('data-ahead', 'false');
  await expect(kept.locator('.meter[data-meter="kept-read"]')).not.toContainText('ahead');
  await expect(kept.locator('.meter-pace')).toHaveCount(3);
  await close();
  answer = { bytes: 1_234_567, budget: 4e9, entries: 1100, oldest: Date.UTC(2026, 10, 4, 12), asOf: Date.now(), today: { day: '2020-01-01', syncs: 40_000, written: 1_700, read: 0 }, shares };
  await about();
  await expect(kept.locator('.meter')).toHaveCount(1);
  await close();

  // A failed ask keeps what was known.
  answer = { error: 'unavailable' };
  await about();
  await expect(kept.locator('.meter')).toContainText('1.2 MB of 4 GB');
  await close();

  answer = { bytes: 0, budget: 4e9, entries: 0, oldest: null, asOf: Date.now() };
  await about();
  await expect(kept.locator('.meter')).toContainText('0 B of 4 GB');
  await expect(kept.locator('h4')).toContainText('nothing yet');
});

test('phone width: one column, the composer pinned to the bottom of the screen and usable', async ({ crowd }) => {
  const alice = await crowd.open('Alice');
  const bob = await crowd.open('Bob', { viewport: { width: 390, height: 780 } });
  for (let i = 0; i < 30; i++) await alice.say(`line ${i}`);
  await expect.poll(async () => (await bob.chatTexts()).length).toBe(30);
  const box = await bob.composer.boundingBox();
  expect(box).not.toBeNull();
  expect(box!.y + box!.height).toBeLessThanOrEqual(780);
  expect(box!.y).toBeGreaterThan(780 - 120);
  expect(await bob.page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390); // no sideways scrolling
  await bob.say('from the phone');
  await expect.poll(() => alice.chatTexts()).toContain('from the phone');
});

test('voice repair: RED chosen by one side doubles the voice packets both ways, off drops the FEC flag, and a browser without RED keeps plain Opus', async ({ crowd, browserName }) => {
  // In the Firefox project Alice runs Firefox, which has no RED (2026-09-28), against a Chromium Bob: her choice must change nothing.
  const alice = await crowd.open('Alice');
  const bob = await crowd.open('Bob', browserName === 'firefox' ? { engine: 'chromium' } : {});
  await alice.join();
  await bob.join();
  await alice.connectedTo('Bob');
  await needHooks(alice);

  type Voice = { packetsSent?: number; bytesSent?: number; fmtp?: string };
  type Diag = { voiceRepair: string; peers: Array<{ sendsRed: boolean; sendsFec: boolean; outboundVoice: Voice | null }> };
  const sent = async (f: typeof alice) => (await f.hook<Diag>('diagnostics')).peers[0]?.outboundVoice ?? {};
  /** Bytes per voice packet one friend sends over two seconds; RED makes them larger: a copy of the previous packet rides along. */
  const bytesPerPacket = async (f: typeof alice) => {
    const a = await sent(f);
    await f.page.waitForTimeout(2000);
    const b = await sent(f);
    const n = (b.packetsSent ?? 0) - (a.packetsSent ?? 0);
    return n > 0 ? ((b.bytesSent ?? 0) - (a.bytesSent ?? 0)) / n : 0;
  };
  // Sizes depend on the engine and on what the fake microphone gives the gate (in 20 ms packets about 43 bytes of near-silence
  // in Chromium, 35 in Firefox; plain Opus in 10 ms ones since ticket 96, about 11 to 25), so each friend is judged against
  // their own start: RED carries the previous packet along, and stays in 20 ms packets, so packets grow by half at least.
  const baseline = new Map<string, number>();
  for (const f of [alice, bob]) { const b = await bytesPerPacket(f); expect(b, `${f.name} sends voice at first`).toBeGreaterThan(5); baseline.set(f.name, b); }
  // Without RED again: no larger than at the start. With voice repair off, 10 ms packets lose FEC's share and shrink by more
  // than half (about 9 bytes against 24 on a runner, 2026-11-29), so only that they still carry voice is asked below that.
  const plain = (f: typeof alice) => async () => { const b = await bytesPerPacket(f); return b > 5 && b < baseline.get(f.name)! * 1.4; };
  const red = (f: typeof alice) => async () => (await bytesPerPacket(f)) >= baseline.get(f.name)! * 1.5;
  expect((await alice.hook<Diag>('diagnostics')).voiceRepair).toBe('fec');

  await alice.selectedRoom.getByTitle('Audio settings', { exact: true }).click();
  await alice.page.locator('.panel').getByLabel('RED').check();
  if (browserName === 'firefox') {
    await alice.page.waitForTimeout(3000); // the offer goes round; nothing about RED can change
    for (const f of [alice, bob]) expect(await red(f)(), `${f.name} still sends plain Opus`).toBe(false);
    for (const f of [alice, bob]) expect((await f.hook<Diag>('diagnostics')).peers[0]?.sendsRed).toBe(false);
  } else {
    for (const f of [alice, bob]) await expect.poll(red(f), { message: `${f.name} sends RED` }).toBe(true);
    for (const f of [alice, bob]) expect((await f.hook<Diag>('diagnostics')).peers[0]?.sendsRed).toBe(true);
  }
  await bob.hearing('Alice');
  await alice.hearing('Bob');

  await alice.page.locator('.panel').getByRole('radiogroup', { name: 'Voice repair' }).getByLabel('Off').check();
  // Each side's encoder reads the flag from its remote description, as applied; the stats' codec line is not a reliable mirror
  // of it (Chromium showed the answerer's own fmtp there, 2026-09-28), so the description itself is checked.
  for (const f of [alice, bob]) await expect.poll(plain(f), { message: `${f.name} is back to plain Opus` }).toBe(true);
  for (const f of [alice, bob]) await expect.poll(() => f.hook<Diag>('diagnostics').then((d) => d.peers[0]?.sendsFec), { message: `${f.name} sends without FEC` }).toBe(false);
  for (const f of [alice, bob]) expect((await f.hook<Diag>('diagnostics')).peers[0]?.sendsRed).toBe(false);
  await bob.hearing('Alice');

  await alice.page.locator('.panel').getByLabel('Opus FEC').check();
  for (const f of [alice, bob]) await expect.poll(() => f.hook<Diag>('diagnostics').then((d) => d.peers[0]?.sendsFec), { message: `${f.name} sends with FEC again` }).toBe(true);
  await bob.hearing('Alice');
});

test('the voice is measured every five seconds, and a clean line leaves the buffer to the browser', async ({ crowd }) => {
  const alice = await crowd.open('Alice');
  const bob = await crowd.open('Bob');
  await alice.join();
  await bob.join();
  await alice.connectedTo('Bob');
  await needHooks(alice);
  type PeerHook = { lastWindow: { seconds: number; packets: number; concealedPct: number; jitterMs: number; bufferMs: number } | null; adaptiveMs: number | null; voiceBufferMs: number | null };
  const measured = async () => (await alice.hook<PeerHook[]>('peers'))[0] ?? null;
  await expect.poll(async () => (await measured())?.lastWindow?.packets ?? 0, { message: 'a 5 s window of Bob\'s voice', timeout: 15_000 }).toBeGreaterThan(40);
  const p = (await measured())!;
  expect(p.lastWindow).toMatchObject({ seconds: expect.any(Number), jitterMs: expect.any(Number), bufferMs: expect.any(Number) });
  expect(p.lastWindow!.seconds).toBeGreaterThanOrEqual(4);
  expect(p.lastWindow!.concealedPct).toBeLessThan(3);
  expect(p.adaptiveMs).toBeNull();
  expect(p.voiceBufferMs).toBeNull();
});
