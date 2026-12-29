# 104 · Light noise removal, the default for everyone

Status: live since 2026-12-06 (#229); its filter gave way to ticket 106's on 2026-12-07 (#233)
Type: feature

Amended 2026-12-07 (Daniel's call): Full is everyone's default again, and every friend moved back to it once
(`noiseRemovalPick`, PR #232). Light stays a pick.

Amended again 2026-12-07 (ticket 106, Daniel's call): the spectral filter below is gone. Light is RNNoise on its 8-bit
weights since.

## Why
Ticket 37's guard stops noise removal on `overload`. On some Android phones RNNoise-little's worker reads 111 to 316
percent load, so it stops after a few seconds and the panel says it could not keep up. A friend reported it as blocking
(Android 10, 30 Nov: "keeps disabling after a few seconds"); another report on 5 Dec (a call of four), 5 overload stops in
24 h that day, at least 2 phones in all.

## Built
- `core/lightdenoise.ts`: Light, a classic spectral filter on the same 10 ms frames RNNoise takes. Square-root Hann over
  960 samples, zero-padded 1024-point real FFT (a 512-point complex one, two radix-2 stages a pass), noise per bin as MCRA
  follows it (smoothed power against its minimum over some 1.5 s), Wiener gain on the decision-directed a-priori SNR with
  a floor of -18 dB, overlap-add: one frame of delay, as RNNoise. Its voice probability for the gate: how far the 200 Hz
  to 4 kHz band stands above its noise, smoothed over some 30 ms, -3 dB for 0 to 7 dB for 1. Digital silence (a muted
  microphone's zeros) leaves the noise estimate alone. Plain script, no WebAssembly. Unit-tested
  (`test/lightdenoise.test.ts`): steady noise down by more than 12 dB and never taken for a voice; a rumble (low-passed
  noise) holds the gate open less than 15 percent of the time; a speech-like voice over noise 10 dB under it keeps its
  level within 1.5 dB, comes out more than 12 dB above its error, and the gate opens on more than 95 percent of its
  syllables' frames; after a second of a muted microphone's zeros the noise is lowered at once, not taken for a voice;
  silence stays silence.
- The review (Opus 5.5) found the last two: unsmoothed, a rumble held the gate open 72 to 84 percent of the time (now 0
  to 23 percent across three rumbles, three seeds each), and after an unmute the noise passed whole, gate open, for 2.3 s
  while the bins' minimum forgot the zeros.
- Tuned offline on `e2e/latency/speech.ogg` with white, pink and fan noise added at 5 and 15 dB SNR (scratch scripts),
  against RNNoise-little on the same audio. Light takes 13 to 16 dB out of the pauses (RNNoise 19 to 30) and costs the
  voice 0.1 to 1.4 dB of level (RNNoise 0.2 to 0.6). It does not take out clicks or voices in the room.
- `client/denoise.ts` `loadDenoiser(kind, wasm)`; the worker and the worklet take `kind`; `client/voice.ts`
  `createVoiceProcessor(stream, kind, …)` fetches RNNoise's file only for Full, and `canRemoveNoise(kind)` asks for wasm
  SIMD only for Full. `VoiceProcessor.kind`.
- `core/settings.ts`: `AudioSettings.noiseRemoval` is `'full' | 'light' | 'off'`, Light by default. The Audio panel's
  checkbox is a radio group Full / Light / Off, each with a tooltip; a one-line note while Light runs ("Light is new: it
  needs far less of the device than Full. If you sound off with it, say so in Report a problem."); the overload note on
  Full adds "Light needs far less of the device."
- Stored state: `audioSettings` keeps `noiseRemoval: boolean` for the app before, written only by a pick in the panel.
  New key `noiseRemoval`: `{ mode, oldOn }`, the pick and what `audioSettings` said when it was written
  (`noiseRemovalFrom`). Nothing stored: Light, whatever `audioSettings` says, stored at once (the one-time switch; Daniel
  asked on 2026-12-06 that friends who had it off get Light too). `oldOn` unlike `audioSettings`: the app before changed
  it since (a rollback), and its on or off is followed (on as Light). The audio settings are one store per browser now,
  shared by every room's call, as the volumes are: a call's own copy written back whole would put back an on or off
  picked in another room, which reads as a rollback's change. Every call reads the settings it mirrors (master volume,
  low bandwidth voice, voice repair) again on its join, and the store is read from storage again once no call holds it
  (a tab that stepped back and took over again).
- Data: `voice_send` and `noise_removal_unavailable` carry `mode`; problem reports' `audioProcessing` too; the `audio`
  hook `mode` and `kind`. The worker's load is reported to a tenth of a percent (Light reads about 1 percent on a
  desktop), and `voice_send`'s `load_pct` average too.
- `client/voice.ts`: the worker path takes the microphone's frames before it waits for anything. A pick after a stop
  opens the microphone again (the browser's own noise suppression steps aside) while Full's first download runs, which
  stopped the track the processor was then made on: Full failed as "cannot run in this browser". Found by the e2e test
  below; there before, but Full's file was always cached by then.

## Measured: the worker's own load (`load_pct`), Full against Light
Chromium 1248 (Playwright's), this VM (4 cores), two friends in a call, the fake microphone, ten readings each, medians:
| condition | Full | Light |
|---|---|---|
| as is | 13.9 % (8.5 in a second run) | 2.0 % (1.3) |
| the whole browser held to one core (`systemd-run -p CPUQuota=100%`) | 23.6 % | 1.1 % |
| held to half a core (`CPUQuota=50%`) | 54.7 % | 8.9 % |
CDP's `Emulation.setCPUThrottlingRate` does not reach the worker: on the page it left both loads as they were, and on the
worker's own target Chromium answers "Operation is only supported for pages, not workers". So a CPU quota on the browser
stands in. At a quarter core the whole browser starved (Light lost 0.3 to 1.6 s of audio a second at 10 to 39 percent
load), not a fair stand-in for a phone.

With the JIT off (Vanadium's setting): Light in Chromium with `--js-flags=--jitless` read 22 to 37 percent of a core
here unthrottled (1.7 to 2.3 ms per 10 ms frame in Node's and Brave's interpreters; about 0.07 ms with the JIT, where
RNNoise takes 0.32 to 0.38), and stopped at half a core. Full
could not be measured with the JIT off: this Chromium, Node and Brave's Linux build (its "V8 Jitless mode" too) all
drop WebAssembly when the JIT is off; none has DrumBrake in that mode. So whether Light is cheaper than RNNoise under
DrumBrake on those phones is not known. RNNoise is SIMD wasm, four samples per interpreted instruction, where Light is
scalar script; it may not be. The field data will say: `voice_send` `mode` and `load_pct` per device.

## Proposed, not built
Stepping Full down to Light on `overload`, rather than off: the guard's fault would start Light in place of RNNoise
(same path, same microphone) and the panel would say so. Cheap: `removalFailed` already drops the processor, and
`startNoiseRemoval` takes a kind. Worth it once the field shows Light keeps up where Full stopped.

## Not verified
- A real weak phone, Vanadium with JIT off in particular (see above).
- How Light sounds to friends: the before/after recording on the PR is offline (the same filter code, on the speech clip
  with fan noise added), not a recording of a call.
