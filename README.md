# Light noise removal: before and after (ticket 104)

The same clip three times: `e2e/latency/speech.ogg` with fan noise added 10 dB under the voice (`noisy.ogg`), then
through Full (RNNoise-little and the voice gate, `full.ogg`) and through Light (the spectral filter and the voice gate,
`light.ogg`). Offline, with the app's own filter code in Node; not a recording of a call.
`light-noise-removal-before-after.mp4` plays the three in turn over their spectrograms; `spectrograms.png` stacks them.
