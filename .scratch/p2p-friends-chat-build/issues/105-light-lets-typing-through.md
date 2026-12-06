# 105 · Light lets typing through

Status: fixed 2026-12-07 on `voice/light-voiced-gate`
Type: problem report (Daniel, 2026-12-07)

## Report
"The light version unfortunately doesn't block the sound that my key strokes make." Light (ticket 104) is everyone's
default since 2026-12-06.

## Cause
Light's voice probability was only how far the speech band stood above its noise. A keystroke stands as high above the
room as a voice does, so every key opened the voice gate and its 300 ms hold kept it open between keys.

Daniel recorded clips (2026-12-07, a temporary recorder page, raw microphone: no echo cancellation, noise suppression or
automatic gain, 48 kHz): typing only (5 s), typing while talking (5.5 s), talking only (3.6 s), the room (12.8 s). His
clicks peak as high as his voice (-44 dBFS a frame, the room -78). They are not in the repository: what a keyboard
sounds like can tell what was typed, and the repository is public. Through the app's pipeline offline (filter, then
the gate at 0.5 with its ramp):

| clip | Light before | Light now | Full |
|---|---|---|---|
| typing only | gate open 95 %, typing 1.4 dB lower | gate never opens: silence | gate open 8 %, 16 dB lower |
| the room | gate open 22 % | silence | silence |
| talking only | 0.1 dB lower | 0.1 dB lower | 2.1 dB lower |
| clicks among the talking | 1.0 dB lower | 1.7 dB lower | (3.3 dB the whole clip) |

## Fix
The voice probability also asks whether the sound is voiced: the last 30 ms summed down to 4 kHz, the pitch sought
between 70 and 500 Hz, and how alike the 8 kHz signal is to itself one pitch on, averaged over three frames. Measured on
the clips (that average): his voice 0.93 at the median, his typing at most 0.63, the room up to 0.7; the gate now needs
0.725 with a clear excess over the noise. Unit test: a keyboard modelled on the recording (noise bursts rung through a
thock and two higher resonances), which kept the gate open 99 to 100 percent of the time before, over 8 seeds and
levels from 0.003 to 0.2, and 0 percent now.

Also checked: speech.ogg with white, pink and fan noise added (5 to 30 dB SNR) still opens the gate on 99 to 100 percent
of its speech; low-passed noise (a rumble) no longer opens it at all (0 to 23 percent before). Cost: the voicing is
worked out only while something stands above the noise; with the JIT off 2.5 ms a frame went to 2.9 to 3.1 on the
typing-and-talking clip, with the JIT 0.06 to 0.07 to 0.09 ms.

## Left as it is
- Clicks while speaking: within a word and the gate's hold after it they go through, softened only by Light's noise
  floor. A click suppressor tried here (frames with a high crest factor and no voicing pushed down 24 dB for 40 ms) took
  4 dB off the clicks among the talking but cut a 40 ms piece of speech, likely a consonant, by 25 dB. Not built.
- A voice without pitch (whispering) no longer opens the gate under Light.
- Tuned on one keyboard and one microphone, 5 s of typing: the margin is 0.63 against 0.725. A ringing keyboard case may
  open the gate now and then.
- Measured by the review (Opus 5.5), not changed:
  - A phrase after a pause opens the gate a frame or two later: on speech.ogg's words after 500 ms pauses, their first
    30 ms pass 1 to 4 dB lower (0.2 to 0.5 before), the first 60 ms 0.3 to 0.9 dB. The 30 ms the voicing looks at.
  - Voices below 70 Hz are not taken for voices (65 Hz: a third of the frames, 55 Hz: none). A floor of 50 Hz would
    take them, but mains hum 20 dB under the keys then lets typing through 13 percent of the time.
  - Keys 66 dB or more above the room (a laptop's microphone next to its keyboard), or a 100 or 120 Hz hum 20 to 26 dB
    under them, let 4 to 13 percent of a keyboard through, against about all of it before.
