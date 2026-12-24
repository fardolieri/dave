# 115 · Bob sometimes never sees Alice speaking after her microphone reopens on a page shown while still asking

Status: open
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

## Next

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
asked under Next: the sound's packets do arrive. In Bob's 146 polls of `peers`, Alice's `speaking` was true once, just before her
microphone ended. After it reopened `audioBytesIn` grew by some 6,100 bytes every 2 s for all of the 16 s, about as much as came
the other way, with 500 packets in 5 s and none lost, and `speaking` stayed false. The trace does not say whether those packets
carry sound or silence. So look next at Bob's meter (the analyser that `speakingTimer` in `src/client/call.ts` reads) and at the
level of what Alice sends (`audioLevel` in the stats of both), rather than at whether the track reached the connection.
