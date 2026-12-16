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
