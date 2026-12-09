# 103 · Flake: Botanical Garden's background counted at 40 changes a second, in Firefox

Status: open
Type: flake

Seen 2026-12-06, the gate of #225 at ddf4489 (run 47641269959, attempt 1, Firefox shard 3), first try only:
`themes.spec.ts:452` "in every look the moving background changes at most 30 times a second" found
`tf-botanical-garden: 40 times a second, from 17 animations`. The retry passed it. The ledger had no row of this test before.

#225 changes when the app gives up a room's socket (ticket 102), and touches neither themes nor animations.

Cause to find: the test steps every running animation 1/60 s at a time for 3 s and counts the steps at which any computed
value changes. Seventeen animations each on twenty steps a second or fewer change on one beat only if they share one
(fcb88b5: "every animation of a theme on one beat"); 40 suggests two beats half a step apart, in Firefox, here once. Whether
the test reads them before Firefox has set them all to their start (its comment on a paused animation held a frame on), or
the look starts some of its animations at another time (a late-loading element, a `:hover`), is not known.

Seen again 2026-12-09, the gate of #238 at 0d766b0 (run 48418353033, attempt 1, Firefox shard 6), first try only, the
retry and the re-run passing: `tf-tech-innovation: 39.666666666666664 times a second, from 18 animations`. Another look,
the same twice-the-beat count, again in Firefox only. #238 adds a look (Pastel fog, two steps a second) and touches no
other. A lead from #236's review: Tech hides some of its nodes with `display: none` at 700px or narrower, and a node
shown again starts its animations on a clock of its own; whether anything in this test changes the width is not known.
