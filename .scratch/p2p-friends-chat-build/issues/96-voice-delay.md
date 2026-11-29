# 96 · How long a friend's voice takes to reach the ear

Status: measuring
Type: research

Daniel, 2026-11-26: a game's own voice chat was roughly 300 ms faster than dave's in the same session. How high is
dave's delay, and where does it go?

## What the field said before this ticket (live, `voice_quality`, 30 days to 2026-11-26, about 57,000 windows)

| Leg | Median | p90 |
|---|---|---|
| Network, one way (half of `rtt_ms`) | ~18 ms | ~27 ms |
| Jitter buffer held (`buffer_ms`) | 45 ms | ~100 ms |

Relayed links: 47 ms round trip at the median, direct 29 ms. iPhones (80 windows): 135 ms of buffer at the median. The
buffer that follows the line (ticket 34) sat at 200 or 400 ms in 3 % of windows; 90 % of its raises came from
concealment, not jitter. So the network and the jitter buffer explain about 65 ms, not 300 ms more than a game's chat.

## The path, and what each leg reports since this ticket

Speaking friend:
1. Microphone to page: `voice_send.mic_ms` (Chromium's `MediaStreamTrack.stats.averageLatency` on the microphone, over
   the event's window). New.
2. Noise removal: `voice_send.path`. On `frames` (Chromium) a frame waits under 10 ms for RNNoise's 10 ms frame. On
   `context` an AudioContext of its own sits in between: its input and output buffers, and one frame of silence first
   (`voice.worklet.ts`). Not measured.
3. Opus: 20 ms packets plus the encoder's look-ahead. Fixed, not measured.

Listening friend:
4. Network: `voice_quality.rtt_ms` / 2.
5. Jitter buffer: `voice_quality.buffer_ms`.
6. The browser's output for call audio: `voice_quality.playout_ms` (`media-playout`: the output device's own delay as
   the browser reports it). New. dave keeps that output muted (the `keepAlive` element, needed before Chrome feeds remote
   audio to WebAudio) and plays the voice another way. It is the default output device: for a friend who picked a
   speaker in the Audio panel (`voice_quality.speaker` = `chosen`, say a Bluetooth headset) it says nothing about the
   one they hear, so leave those out of the sum:
7. The call's AudioContext (`wireRemoteAudio`): the voice goes in through a MediaStreamAudioSourceNode, per-friend gain,
   out through a MediaStreamAudioDestinationNode. `voice_quality.context_base_ms` (its processing buffer) and
   `context_output_ms` (its own output on the default device, which nothing plays through); left out while the context
   is not running. New.
8. An `<audio>` element plays that destination (for `setSinkId`): in Chromium a second output stream of its own, with
   its own buffer. **No API reports it.** This is the leg the game's chat does not have, and the prime suspect.

A lab run of two local Chromium pages (fake devices, so the values mean nothing for real devices) showed every new
field filled: `playout_ms` 30, `context_base_ms` 10, `context_output_ms` 32, `mic_ms` 7 to 9.

## Reading it

```sql
select properties.$os, count(),
  quantile(0.5)(toFloat(properties.buffer_ms)), quantile(0.5)(toFloat(properties.rtt_ms)) / 2,
  quantile(0.5)(toFloat(properties.playout_ms)), quantile(0.9)(toFloat(properties.playout_ms)),
  quantile(0.5)(toFloat(properties.context_base_ms)), quantile(0.5)(toFloat(properties.context_output_ms))
from events where event = 'voice_quality' and properties.playout_ms is not null and properties.speaker = 'default'
  and coalesce(properties.build_target, 'live') = 'live' group by 1
```

and `voice_send` for `mic_ms` by `path`. Their sum, with about 30 ms for Opus and noise removal, is the delay up to leg
8. Leg 8 stays unknown in the field: the ear is the only measure of it (two devices side by side in one call, a clap
recorded by a third: the distance between the clap and its echo out of the other device).

## Measured: mouth to ear, browser to browser (2026-11-28)

`e2e/latency/` with `latency.yml` (README, "Voice delay"): two real Chromium browsers on PulseAudio virtual devices on a
GitHub runner, a spoken text matched between Alice's microphone and Bob's speaker in one recording. Checked once by
hand, outside the suite: a PulseAudio loopback of a known 50 ms measured 50. Run 46146315508, the median of 3 runs each, network excluded (a local connection):

| | no load | 3 busy loops |
|---|---|---|
| plain WebRTC, `<audio>` element | 116 | 127 |
| plain WebRTC, AudioContext to `ctx.destination` | 149 | 149 |
| plain WebRTC, AudioContext into an `<audio>` element (dave's structure) | 248 | 239 |
| dave | 248 | 249 |
| dave, noise removal off | 241 | 242 |

Jitter buffer 29 to 57 ms, playout 37, at most one underrun per run on the runner. Leg 8 is the cost: dave matches the plain page built
the way dave plays, and both start near 200 ms and climb to 250 over the first 20 s. Noise removal costs about 7 ms.
`ctx.destination` would save about 100 ms; a plain element per friend 130, but #201 went from elements to one mixed
output for Android's limit on output streams, and an element plays no louder than 100 %.

On the dev VM Chromium's speakers underran 100 to 400 times a minute, and the WebAudio paths
suffered most (dave's structure up to 406 ms): a PC busy with a game may add more on top.

## The fix, measured (2026-11-29)

The call's context plays the call itself where the browser can choose its speaker (Chromium), with no element after it.
Run 46209639723 (the fix's first version; later changes touch the speaker and the click, not the sound's path), the
median of 3 runs, ms:

| | no load | 3 busy loops |
|---|---|---|
| plain WebRTC, `<audio>` element | 127 | 134 |
| plain WebRTC, AudioContext to `ctx.destination` | 158 | 155 |
| dave | **176** (was 248) | **168** (was 249) |
| dave, noise removal off | 161 | 161 |

About 75 ms off, dave now within 20 ms of the plain context page. One run of the plain "context into an element"
page read 1453 ms with only 34 of 52 windows matched under load: a baseline, not dave, left as it came.

## Still behind a game's chat (report of 2026-11-29)

Daniel, 18:44, on the fix above: still well behind Counter-Strike's voice chat. His telemetry in that call (Linux, Chrome
158, two friends, direct): jitter buffer 55 ms (the line jittered 2 ms), the call's context 11 ms plus 56 ms of its output,
network 10 ms one way, his own microphone 18 ms; with the rig's ~30 ms from WebRTC into the context, some 205 ms. One
minute at 18:11 his PC stalled (noise removal stopped for overload) and the buffer reached 643 ms.

Two changes, measured on the rig (median of 3 runs, ms):

| | no load | 3 busy loops |
|---|---|---|
| plain WebRTC, `<audio>` element | 127 | 128 |
| dave before (above) | 175 | 177 |
| each friend's voice from its own element (run 46299137484) | 146 | 152 |
| and 10 ms Opus packets (run 46299650676) | **132** | **133** |
| the same, noise removal off | 121 | 120 |

- On desktop Chromium the element that plays each arriving track anyway now plays the voice, at the friend's volume.
  Volumes stop at 100 %, an element's most. Until the report of 2026-11-30 only while the call had at most three
  friends, for a mixer limit that left WebRTC in Chrome 117: the rig's `many-voices` plays five friends humming at
  once from their elements, and all five notes came out of the listener's speaker at full level (run 46321510478,
  Chrome 156). So calls of four friends or more get the same delay.
- Descriptions ask for 10 ms packets (`a=ptime:10`), except low bandwidth voice's 60. About 16 kbps more headers each way.

dave now sits at the plain page's delay plus noise removal (~11 ms). What is left is the browser's own: Opus, the jitter
buffer (Chrome's choice; dave can only raise it), and the speaker output of the PC's sound system.

## Next

If the measured legs leave most of 300 ms unexplained, leg 8 is it: play friends' voices from the call's context
straight to `ctx.destination` (choosing the speaker with `AudioContext.setSinkId`, Chrome 110+), which drops the second
output stream and makes the rest measurable (`outputLatency`). That path is the one #201 rewrites for Android's
silent voices: build on it, not beside it.
