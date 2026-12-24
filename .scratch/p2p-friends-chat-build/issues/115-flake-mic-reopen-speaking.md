# 115 · Bob sometimes never sees Alice speaking after her microphone reopens on a page shown while still asking

Status: cause found and fixed in the app (2026-12-24): the ring's meter looked at a tenth of the sound; done once its ledger rows stop growing
Type: flake

Seen on CI on 2026-12-13 in the gate of #257 at 4f7896b (run 49152731187, chromium shard 7, against the PR's preview).
`e2e/resilience.spec.ts` › "a microphone that ends while the page is hidden and is refused there is opened again once
the page is shown, while still asking" failed its first try and passed its retry:

```
Error: Bob hears Alice again
Expected: true  Received: false
Timeout 15000ms exceeded while waiting on the predicate   (e2e/resilience.spec.ts:1159)
```

`bob.hearing('Alice')` passed just before, and Bob's playback context was running, so the failing step is the poll on
Bob's `peers` hook: Alice's `speaking` stayed false for 15 s after her page was shown again with the refused ask still
on its way. #257 changed only theme CSS for the reaction bar and its own test in `e2e/themes.spec.ts`; nothing on this
path. No earlier row for this test in the flake ledger.

## Cause

The meter behind the ring looked ten times a second at the last 512 samples, some 11 ms of every 100. Chromium's fake
microphone beeps for some 20 ms twice a second, which is every fifth look. So the two run in step: where the looks fall
beside the beeps they keep falling beside them, and the ring stays dark with all of the sound arriving.

Shown on 2026-12-24 with both meters on the same voice, in the app itself: Alice's microphone ended and was opened again, as in the
test, and Bob listened for a minute, 48 times in Chromium on GitHub's runners
([run 51595345321](https://github.com/fardolieri/dave/actions/runs/51595345321)). The longest time from one loud look to the next:

| Meter | In half of the calls | At worst | Over 15 s (the test's patience) |
|---|---|---|---|
| 512 samples | 2 s | 39.5 s | 8 of 48 calls |
| 4096 samples | 0.5 s | 0.5 s | none |

So it looks at 4096 samples now, 85 ms at 48 kHz (`SPEAK_WINDOW` in `src/client/call.ts`). The mean over more sound makes a beep
less loud, and at its quietest it was still seven times what lights the ring. A voice is far longer than either, so a
friend's ring was not wrong for it, only for a very short sound: a click lights it more often now. Firefox plays nothing there
(no running AudioContext), and the test skips the ring.

The test alone cannot show it: with 120 runs each of the three tests that wait for the ring, in Chromium, 1 of 361 tries failed on
master and none of 360 with the fix.

## Next (as it was before the cause was found)

Find whether the reopened microphone's track reaches Bob's mesh connection (replaceTrack after the late refusal) or
only Bob's speaking detection lags: read the trace of a failing try, and Alice's sender stats at the poll.

## Comments

2026-12-16 UTC, #267 at 7766050, [Chromium shard 3](https://github.com/fardolieri/dave/actions/runs/49793807080/job/153408937691).
The same poll at resilience.spec.ts:1159 timed out after the microphone reopened while the page was being shown.
Bob's playback context was running. The automatic retry passed in 10.8 seconds. This test opens neither HAUL
nor Pixel grove, the two places where #267 changes the app.

2026-12-19 UTC, #286 at 0ad3479, [Chromium shard 2](https://github.com/fardolieri/dave/actions/runs/50432152412/job/155608394833).
The same poll at resilience.spec.ts:1159 timed out, with Bob's playback context running, and the automatic retry
passed. #286 changes HAUL alone (ranks by fish landed), and this test opens no game. The failed jobs alone ran again
under the flake rule. Third sighting in a week, each on a change that touches nothing on this path.

2026-12-19 UTC, #288 at 8a10f92, [Chromium shard 1](https://github.com/fardolieri/dave/actions/runs/50443017132/job/155643791597).
A sibling test this time, and before any microphone ended: "regression: a microphone that ends in a call is opened
again, and friends hear me again" timed out at its first poll, resilience.spec.ts:1079 ("Bob hears Alice"). Two
friends had just joined, Bob's playback context was running (the poll runs only then), and Alice's `speaking` stayed
false for 15 s. `bob.hearing('Alice')` comes after that poll, so this try does not say whether her sound arrived. The
automatic retry passed. #288 changes HAUL alone, whose code this test never loads. The failed jobs alone ran again
under the flake rule. So the reopening is not needed for the ring to stay dark: look first at how Bob comes to see a
friend speak at all, right after a join.

2026-12-24 UTC, #322 at 14207dc, [Chromium shard 5](https://github.com/fardolieri/dave/actions/runs/51537934910/job/159279974804),
against a local build. The first test again, at the same poll, and the automatic retry passed. #322 changes HAUL alone, which
this test never opens. The failed jobs alone ran again under the flake rule, and passed. Its trace answers half of what is
asked under Next: the sound's packets do arrive. In Bob's 146 polls of `peers`, Alice's `speaking` was true once, 1.7 s
after the refusal, so the new microphone did light the ring, once (corrected: this said before her microphone ended).
After it reopened `audioBytesIn` grew by some 6,100 bytes every 2 s for all of the 16 s, with 500 packets in 5 s and
none lost, and `speaking` stayed false. The trace does not say whether those packets
carry sound or silence. So look next at Bob's meter (the analyser that `speakingTimer` in `src/client/call.ts` reads) and at the
level of what Alice sends (`audioLevel` in the stats of both), rather than at whether the track reached the connection.

2026-12-24 UTC, #329 at 2e02f1d, [Chromium shard 8](https://github.com/fardolieri/dave/actions/runs/51589411839/job/159450948704),
against a local build. The first test again, at the same poll, and the automatic retry passed. #329 changes HAUL alone. The
failed job alone ran again under the flake rule, and passed. As in #322's trace the ring was lit once, 1.5 s after the refusal, and
then stayed dark. This one led to the measurement under Cause.

Missed here before: 2026-12-24 01:58 UTC, #314 at c857941, [run 51485822176](https://github.com/fardolieri/dave/actions/runs/51485822176),
"regression: a microphone that ends in a call is opened again, and friends hear me again", the same poll after the reopening.
