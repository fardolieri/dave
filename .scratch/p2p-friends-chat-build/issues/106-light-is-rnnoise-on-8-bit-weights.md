# 106 · Light is RNNoise on its 8-bit weights

Status: live since 2026-12-07 (#233), everyone's default since 2026-12-09 (#235)
Type: feature (Daniel, 2026-12-07)

## Why
Light (ticket 104) was a spectral filter: it kept up on any device, but it did not block real-world noise (typing, ticket
105), and Full is everyone's default again since 2026-12-07. Daniel asked whether Full itself could be made cheaper: its
code and build rather than a new network. Some Android phones read 111 to 316 percent load with it (ticket 104), and the
build was chosen on x86 alone (ticket 26), while phones are ARM.

## Measured
`scripts/rnnoise-bench/` builds RNNoise-little in variants and `.github/workflows/rnnoise-bench.yml` times them on GitHub's
x86 and ARM runners (run 47925359444, Node 24.22, 60 s of made-up audio, median of five passes, ms a 10 ms frame):

| build | ARM | x86 | download | memory | output against Full's |
|---|---|---|---|---|---|
| shipped: AVX code, float weights (Full) | 0.241 | 0.170 | 5.74 MB | 23.5 MB | the same |
| AVX code, 8-bit weights (Light now) | 0.244 | 0.148 | 1.61 MB | 19.4 MB | -44 dB, gate agrees on 99.5 % of frames |
| NEON code, 8-bit weights | 0.209 | 0.189 | 1.61 MB | 19.4 MB | -28 dB, gate agrees on 93 % |
| plain C, with or without wasm SIMD | 0.48 to 0.65 | 0.38 to 0.51 | | | |

- No ARM penalty: the AVX code translated to wasm SIMD runs as well on ARM as on x86.
- Our build ran the network on the float copies of its weights, which upstream's own build leaves out
  (`DISABLE_DEBUG_FLOAT`, set by its configure). On the 8-bit ones the module is 3.6 times smaller and asks for 4 MB less
  memory, at the same work a frame on ARM and 15 percent less on x86.
- About 60 percent of the time goes to the network's dense layers (V8's profiler, x86), so no build flag makes RNNoise
  several times cheaper. A smaller network would, which means training one.
- Held to V8's baseline wasm compiler (Liftoff): `--liftoff --no-wasm-tier-up` still let V8 tier up in Node 24
  (the review measured 0.277 ms against 0.272), `--liftoff-only` does not (0.494 on this VM). The workflow uses that.
- On speech (`e2e/latency/speech.ogg`) with noise added, against the clean speech, the two builds are alike to the
  tenth of a dB: noise left in the pauses -24.0 (white, 10 dB SNR), -21.2 (pink, 5 dB), -18.8 (fan, 5 dB), -27.5 dB
  (typing, 10 dB); speech kept -0.3 to -0.6 dB; the gate open as often within a percent.

Field (PostHog `voice_send`, 14 days to 2026-12-07): one Android phone read Full at about 69 percent and the spectral Light
at 43; another Full at about 20 and that Light at 4. The first runs script slowly next to wasm.

## Built
- `scripts/build-rnnoise.sh` builds both modules: `rnnoise-little.wasm` (Full, byte for byte as before) and
  `rnnoise-int8.wasm` (Light), with emcc on the PATH or in emscripten's image.
- Light is RNNoise from `rnnoise-int8.wasm`, on both paths, with the same gate; each kind fetches its own module
  (`client/voice.ts` `wasmFor`). The spectral filter (`core/lightdenoise.ts`) and its tests are gone (Daniel's call).
- The service worker precaches every file of the build, so each friend downloads the new module once, 1.6 MB, beside
  Full's; picking Light saves no download, only memory (found in review).
- Both need wasm SIMD: where it is missing, neither runs and the browser's own noise suppression stays on, as for Full
  before. That takes noise removal from a browser with its JIT off and no wasm interpreter (Vanadium's default), where
  only the spectral Light ran.
- The Audio panel: Light's title says what it is; the overload note no longer suggests Light, which needs as much of the
  device. The pick and its stored key are as they were: a friend on Light gets the new Light.
- `rnnoise-bench.yml` runs on pushes to `rnnoise/*` and by hand; it gates nothing. It checks both committed modules are
  what the variants rebuild, and times each with V8 as it runs wasm and held to its baseline compiler (`--liftoff-only`).
- 2026-12-09 (Daniel's call, rage deploy): Light is everyone's default. Every friend moves to it once, on the first
  load after the deploy, those who had picked Full or Off too; a pick made after is kept. The pick moved to a new key,
  `noiseRemovalChoice` (`core/settings.ts` `noiseRemovalFrom`); `noiseRemovalPick` and `noiseRemoval` stay as they were.

## Not verified
- On a phone: whether the smaller weights help a phone whose caches are small, as the runners' are not. The field data
  will say: `voice_send` `mode` and `load_pct`, Full against Light, per device.
- By ear: the numbers above say the two sound alike; Daniel compares them in a call.
