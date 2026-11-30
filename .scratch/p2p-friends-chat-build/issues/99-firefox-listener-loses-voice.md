# 99 · A friend listening in Firefox loses stretches of the voice

Status: open
Type: research

Found 2026-11-30 while measuring Firefox's voice delay (ticket 96, the latency rig's `firefox-` scenarios). Nobody has
reported it: no live `voice_quality` event came from Firefox in the 14 days before (only Chrome, Brave, Mobile Safari).

## What the rig heard

The rig records Alice's microphone and Bob's speaker on one clock. Speech lost: of the 100 ms blocks where Alice's
microphone has speech, those where Bob's speaker plays under 2 % of its level at the run's delay (`lostSpeechPct`, the
rig's "speech lost" column since this ticket; computed afterwards from the recordings of runs 46401878309, 46405457047,
46407429985 and 46409008029).

| Talker → listener | dave or plain page | speech lost, % (each run) |
|---|---|---|
| Chromium → Chromium | dave | 0.2–0.6 |
| Firefox → Firefox | plain page: element; element or context with the listener holding a microphone | 0 |
| Firefox → Firefox | dave | 23, 42, 18, 51 (noise removal on); 22, 18, 19, 17 (off); once 92, below |
| Firefox → Chromium | dave, noise removal off | 0 |
| Chromium → Firefox | dave, noise removal off | 21, 14, 10 |

So it is something dave does on a Firefox listener's side, playback or the listener's own microphone chain: not Firefox's sending, not the rig's devices, not a microphone held
next to the playback as such (that row was a plain page, without dave's microphone chain). Without the 10 ms packets
(#209) it is the same (run 46405457047). The silences run from 100 ms to over a second, and close to 3 s in a run that
lost 51 % (3 busy loops); between them, blocks that did play can still be missing part of their speech. Once the voice
stopped for good: run 46413862821 (noise removal off, no load, no recording kept) matched only in its first 5 s and lost
92 %, the speech after those 5 s.

With noise removal on it was worse in these runs (up to 58 % in run 46405457047, and twice nothing matched under 3 busy loops; yet once 92 % with it off, run 46413862821), but the scenario switches
it for both friends at once, so this does not say which side's noise removal matters. In Firefox the listener's own
noise removal is an AudioWorklet in a context of its own in the same tab as the call's playback: a suspect as much as
the talker's.

The `firefox-` rows' underruns read 0 in these runs: the rig counted only Chromium's speaker streams until this
ticket. The PulseAudio logs had 7 underruns of Firefox's streams in each pass with 3 busy loops, 0 or 1 in those without, and
passes with none still lost 11–42 %: underruns are not it.

## Not yet ruled out (dave's Firefox listener differs from the plain page by these)

- dave's own microphone chain on the listener (captureProcessing, noise removal's context and worklet when on)
- the share-sound and cue contexts, the analyser for the speaking ring, the gain per friend
- `jitterBufferTarget` raised on rough windows (voice buffer, ticket 34): Firefox may handle it differently
- the output element's speaker (`setSinkId`) applied again on device changes
- the voice repair rewrite (FEC without RED in Firefox)

## Next

Bisect with the rig on its "speech lost" column: dispatch `latency.yml` on a branch that switches one of these off in
Firefox, with `-f only=firefox-dave` (a plain run leaves the `firefox-` scenarios out). The branch `latency-rig/ff-sides` has the one-sided scenarios (`ff-listener`: a Chromium talker, a Firefox
listener, noise removal off) and uploads the recordings; it predates the column, so rebase it onto the rig first.
