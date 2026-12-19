# 118 · A click on a dive's lane sometimes never reaches HAUL in Firefox

Status: open, cause unknown
Type: flake

On 2026-12-19 UTC in the preview gate of #284 at b388bf7, run 50426391997 attempt 1, Firefox shard 2
([job 155589289181](https://github.com/fardolieri/dave/actions/runs/50426391997/job/155589289181)), the first try of
"HAUL: everyone starts over once with the Atlas, a beta skipper keeps the star and friends dive together" failed at
e2e/haul.spec.ts:414: after the third fork Alice's score read "3/18 ✦ 2 split" where "3 split" was expected. Its
automatic retry passed. No earlier row in the 30-day ledger; the test is from #281 (2026-12-17).

## What the trace shows

The test holds the room clock, so nothing here depends on time.

- At the forks at rings 3 and 7 Alice's mouse click on `.haul-lane.target:not(.fork)` made that lane `here` by the end
  of the click, and Bob's tap on the fork did the same on his phone. Both counted, twice.
- At the fork at ring 11 Bob's tap again made his lane `here`. Alice's click, on the Middle lane, 70 ms from start to
  end and with no error, did not: the lane was still `target` without `here` after the click and when the clock was
  moved on 30 ms later. So `steer()` never ran for it: one tap is all a ring asks, and a tap always sets `here`.
- With no steer the ring was missed: Alice kept 3 pearls and Bob got his fourth, so there was no third split.
- Between the click's target being taken and its end nothing in the game's tile changed (the snapshots differ only in
  the call's round-trip figure in the sidebar). Alice was in the Middle lane already, from the fork before; at ring 3
  she clicked the lane she was in as well, and that counted.

## Ruled out

- **The change under test (#284: harbour sounds, vibration, camera sway, games silent during a mic test).** None of it
  runs on a lane's click or during a dive: the harbour's sounds stop before they start while a dive is on, a dive
  vibrates nothing, Firefox on the runners has no 3D view to sway, and no mic test was on.
- **The friends' link.** Both wires were up, no socket closed, and a steer needs no friend.

## Not known

Why the click did not reach the lane's `onclick`. Not tried: the same click many times over in Firefox (e2e.yml with
`grep` and `repeat`), and whether Bob's tap landing at the same moment, which sends Alice a frame, has a part in it
(the test clicks and taps together, `Promise.all`).

## Comments

The failed jobs alone ran again under the flake rule. Attempt 2 passed and #284 landed. The ledger's row is linked
to this ticket in `causes.json`.
