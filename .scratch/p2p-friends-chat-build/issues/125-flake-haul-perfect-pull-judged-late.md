# 125 · Flake: a perfect pull in HAUL judged as a plain one on a slow machine

Status: fixed 2026-12-31, to be watched in the ledger
Type: flake

Seen 2026-12-31, the gate of #358 at 7bed0720 (run 53039416661, Chromium shard 3, first try only): `haul.spec.ts` "cast
under shooting stars and reel with Space", `expect((await saved(a)).gold).toContain(id)` got `[]`. #358 changes only
GLOAM's files, which HAUL does not use.

Cause, seen in the failed try's film: the picture before the pull has the marker in the middle of the yellow, the test
pulls on exactly that picture (`.haul-gauge.sweet`), and the game answers "Nice!", not "Perfect!". Two perfect pulls in a
row make the fish golden, so it came aboard plain. HAUL judges the marker the player saw only while its picture is less
than 100 ms old, and works out a new place for it otherwise. That picture took some 200 ms on the runner, which draws in
software: by the time the click was judged, the marker would have moved on out of the yellow.

It is the app's fault, not the test's: whoever plays at under 10 pictures a second is judged by a marker they never saw.

Fix: a picture counts for 500 ms. The limit is there for a page that was asleep, and that is much longer.
