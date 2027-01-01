import { describe, expect, it } from 'vitest';
import { DEFAULT_SHARE, contentHint, parseSettings, shareEncoding, trackConstraints, withChange, DEFAULT_AUDIO, parseShareSettings, parseAudioSettings, mbpsToBps, captureProcessing, processingIsDefault, noiseRemovalFrom, parseNoiseRemovalPick, shareSetupFrom } from '../src/core/settings';
import { LOCAL } from '../src/core/storedstate';

describe('share settings', () => {
  it('starts at native resolution and 60 fps, and a change touches only the named knob', () => {
    expect(DEFAULT_SHARE).toMatchObject({ frameRate: 60, maxHeight: 0, degradation: 'maintain-resolution', budgetBps: 50_000_000 });
    expect(withChange(DEFAULT_SHARE, { frameRate: 30 })).toEqual({ ...DEFAULT_SHARE, frameRate: 30 });
  });
  it('derives track constraints, content hint, and per-viewer encodings', () => {
    const motion = withChange(DEFAULT_SHARE, { maxHeight: 720, degradation: 'maintain-framerate' });
    expect(trackConstraints(DEFAULT_SHARE)).toEqual({ frameRate: { ideal: 60, max: 60 } });
    expect(trackConstraints(motion)).toEqual({ frameRate: { ideal: 60, max: 60 }, height: { max: 720 } });
    expect(contentHint(DEFAULT_SHARE)).toBe('detail');
    expect(contentHint(motion)).toBe('motion');
    expect(shareEncoding(DEFAULT_SHARE, 4, 1)).toEqual({ maxBitrate: 12_500_000, maxFramerate: 60, scaleResolutionDownBy: 1, degradationPreference: 'maintain-resolution' });
    expect(shareEncoding(withChange(DEFAULT_SHARE, { budgetBps: 4_000_000 }), 2, 2)).toEqual({ maxBitrate: 2_000_000, maxFramerate: 60, scaleResolutionDownBy: 2, degradationPreference: 'maintain-resolution' });
  });
  it('parses stored settings defensively', () => {
    expect(parseSettings(DEFAULT_SHARE, null)).toEqual(DEFAULT_SHARE);
    expect(parseSettings(DEFAULT_SHARE, '{"frameRate":30,"junk":1,"maxHeight":"720"}')).toEqual({ ...DEFAULT_SHARE, frameRate: 30 });
    expect(parseSettings(DEFAULT_AUDIO, 'not json')).toEqual(DEFAULT_AUDIO);
    // literal unions are validated, not just typed
    expect(parseShareSettings('{"frameRate":99,"degradation":"garbage","maxHeight":720,"budgetBps":-5}')).toEqual({ ...DEFAULT_SHARE, maxHeight: 720 });
    // blobs from before the profiles were removed still carry a preset field; it is dropped like any unknown field
    expect(parseShareSettings('{"preset":"detail","frameRate":30}')).toEqual({ ...DEFAULT_SHARE, frameRate: 30 });
  });
  it('everyone starts over at the default budget, with the rest of their share settings as they were', () => {
    const { fixtures } = LOCAL.shareSettings;
    for (const raw of Object.values(fixtures)) expect(shareSetupFrom(parseShareSettings(raw))).toEqual({ frameRate: 30, maxHeight: 0, degradation: 'maintain-resolution', budgetBps: 50_000_000 });
    expect(shareSetupFrom(parseShareSettings('{"frameRate":15,"maxHeight":720,"degradation":"balanced","budgetBps":200000000,"ceilingBps":100000000}'))).toEqual({ frameRate: 15, maxHeight: 720, degradation: 'balanced', budgetBps: 50_000_000 });
    expect(shareSetupFrom(parseShareSettings(null))).toEqual(DEFAULT_SHARE);
  });
  it('clamps typed megabit values and ignores nonsense', () => {
    expect(mbpsToBps('4', 8_000_000, 1, 50)).toBe(4_000_000);
    expect(mbpsToBps('', 8_000_000, 1, 50)).toBe(8_000_000);
    expect(mbpsToBps('abc', 8_000_000, 1, 50)).toBe(8_000_000);
    expect(mbpsToBps('999', 8_000_000, 1, 50)).toBe(50_000_000);
    expect(mbpsToBps('0.1', 8_000_000, 1, 50)).toBe(1_000_000);
  });
});

describe('local volume', () => {
  it('clamps and parses stored volumes', async () => {
    const { clampVolume, parseVolumes } = await import('../src/core/settings');
    expect(clampVolume(0.5)).toBe(0.5);
    expect(clampVolume(7)).toBe(1); // 100 percent is the ceiling
    expect(clampVolume(1.5)).toBe(1); // saved when the ceiling was 200 percent
    expect(clampVolume(-1)).toBe(0);
    expect(clampVolume('x')).toBe(1);
    expect(parseVolumes('{"k1":0.3,"k2":"loud","k3":5}')).toEqual({ k1: 0.3, k3: 1 });
    expect(parseVolumes('nope')).toEqual({});
  });
  it('the master volume is part of the audio settings and must lie within the slider range', () => {
    expect(parseAudioSettings(null).masterVolume).toBe(1);
    expect(parseAudioSettings('{"masterVolume":0.5}').masterVolume).toBe(0.5);
    expect(parseAudioSettings('{"masterVolume":2}').masterVolume).toBe(1); // saved when the ceiling was 200 percent
    expect(parseAudioSettings('{"masterVolume":7}').masterVolume).toBe(1); // out of range falls back rather than blasting
    expect(parseAudioSettings('{"masterVolume":"loud"}').masterVolume).toBe(1);
    expect(parseAudioSettings('{"speakerId":"abc"}')).toEqual({ ...DEFAULT_AUDIO, noiseRemoval: true, speakerId: 'abc' }); // older blobs without the field
  });
  it('the watch party\'s volume is YouTube\'s 0 to 100, full until set', async () => {
    const { parsePartyVolume } = await import('../src/core/settings');
    expect(parsePartyVolume(null)).toBe(100);
    expect(parsePartyVolume('')).toBe(100); // Number('') is 0: not a muted party
    expect(parsePartyVolume('60')).toBe(60);
    expect(parsePartyVolume('0')).toBe(0);
    expect(parsePartyVolume('140')).toBe(100);
    expect(parsePartyVolume('-5')).toBe(0);
    expect(parsePartyVolume('42.6')).toBe(43);
    expect(parsePartyVolume('loud')).toBe(100);
  });
});

describe('noise removal (ticket 26)', () => {
  it('is on by default with the gate at 0.5, and older blobs without the fields get both', () => {
    expect(DEFAULT_AUDIO).toMatchObject({ noiseRemoval: 'light', voiceThreshold: 0.5 });
    expect(parseAudioSettings('{"echoCancellation":false}')).toEqual({ ...DEFAULT_AUDIO, noiseRemoval: true, echoCancellation: false });
  });
  it('keeps the threshold within the slider range', () => {
    expect(parseAudioSettings('{"voiceThreshold":0}').voiceThreshold).toBe(0);
    expect(parseAudioSettings('{"voiceThreshold":0.8}').voiceThreshold).toBe(0.8);
    expect(parseAudioSettings('{"voiceThreshold":1.5}').voiceThreshold).toBe(0.5);
    expect(parseAudioSettings('{"voiceThreshold":-1}').voiceThreshold).toBe(0.5);
  });
  it('switches the browser noise suppression off only while noise removal runs', () => {
    expect(captureProcessing(DEFAULT_AUDIO, true)).toEqual({ echoCancellation: true, noiseSuppression: false, autoGainControl: true });
    expect(captureProcessing(DEFAULT_AUDIO, false)).toEqual({ echoCancellation: true, noiseSuppression: true, autoGainControl: true });
    expect(captureProcessing({ ...DEFAULT_AUDIO, noiseSuppression: false }, false).noiseSuppression).toBe(false);
  });
  it('counts noise removal as the noise suppression when judging whether processing is at its default', () => {
    expect(processingIsDefault({ ...DEFAULT_AUDIO, noiseSuppression: false })).toBe(true);
    expect(processingIsDefault({ ...DEFAULT_AUDIO, noiseRemoval: 'off' })).toBe(true);
    expect(processingIsDefault({ ...DEFAULT_AUDIO, noiseRemoval: 'full', noiseSuppression: false })).toBe(true);
    expect(processingIsDefault({ ...DEFAULT_AUDIO, noiseRemoval: 'off', noiseSuppression: false })).toBe(false);
    expect(processingIsDefault({ ...DEFAULT_AUDIO, echoCancellation: false })).toBe(false);
  });
});

describe('noise removal: Full, Light or Off (ticket 104)', () => {
  /** What a browser holds, read the way the app reads it on load: the mode, and the pick then stored. */
  const load = (audioSettings: string | null, pick: string | null) => noiseRemovalFrom(parseAudioSettings(audioSettings).noiseRemoval, parseNoiseRemovalPick(pick));
  const blobs = LOCAL.audioSettings.fixtures;

  it('switches every friend onto Light once, those who had picked Full or Off too, and stores that at once', () => {
    expect(load(null, null)).toEqual({ mode: 'light', store: { mode: 'light', oldOn: true } }); // a new friend
    expect(load(blobs['2026-09-06, devices'], null)).toEqual({ mode: 'light', store: { mode: 'light', oldOn: true } }); // before the field
    expect(blobs['2026-09-28, voice repair']).toContain('"noiseRemoval":false');
    // Had it off, or picked Full, under an older key: what `noiseRemoval` or `noiseRemovalPick` say is not read.
    expect(load(blobs['2026-09-28, voice repair'], null)).toEqual({ mode: 'light', store: { mode: 'light', oldOn: false } });
  });

  it('keeps every pick made after the switch', () => {
    // Off picked after the switch: the app stores the pick and `audioSettings` says off with it.
    expect(load(blobs['2026-09-28, voice repair'], '{"mode":"off","oldOn":false}')).toEqual({ mode: 'off', store: null });
    // The switch stored, nothing picked since: Light, also for the one whose `audioSettings` still says off.
    expect(load(blobs['2026-09-28, voice repair'], '{"mode":"light","oldOn":false}')).toEqual({ mode: 'light', store: null });
    expect(load(null, LOCAL.noiseRemovalChoice.fixtures['2026-12-09, onto the 8-bit Light'])).toEqual({ mode: 'full', store: null });
  });

  it('follows an older app where that changed noise removal since (a rollback), and leaves `audioSettings` to it', () => {
    // On, then switched off in the older app: off.
    expect(load(blobs['2026-09-28, voice repair'], '{"mode":"full","oldOn":true}')).toEqual({ mode: 'off', store: { mode: 'off', oldOn: false } });
    // Off, then switched on in the older app: Light.
    expect(load(blobs['2026-09-06, devices'], '{"mode":"off","oldOn":false}')).toEqual({ mode: 'light', store: { mode: 'light', oldOn: true } });
  });

  it('reads anything else under the key as nothing picked yet', () => {
    for (const junk of ['full', '{"mode":"loud","oldOn":true}', '{"mode":"full"}', '{', 'null']) expect(parseNoiseRemovalPick(junk)).toBeNull();
  });
});
