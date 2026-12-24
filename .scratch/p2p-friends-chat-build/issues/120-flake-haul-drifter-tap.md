# 120 · A tap on whoever drifts by in HAUL hits the water where the one before was

Status: fixed (2026-12-24), in the PR of the lamps and the mist
Type: flake

On 2026-12-24 UTC in the preview gate of #314 at bfcf486d, run 51490136525 attempt 1, Chromium shard 5
([job 159124185132](https://github.com/fardolieri/dave/actions/runs/51490136525/job/159124185132)), the first try of
"HAUL: a cat in a bathtub floats by for both friends, …" failed at e2e/haul.spec.ts:1625: Bob's tap on the sheep on
balloons put nothing on his head. Its automatic retry passed. The first row of this test in the 30-day ledger.

## Cause

The button to poke whoever drifts by lies where the last picture had them. As the test moved the room's clock from the cat to
the sheep, the button took the sheep's name at once and stayed where the cat had been (208, 228) until the next picture, half
a second later on a runner without a GPU, and then went to the sheep (120, 208). The tap was aimed before that and landed
after it, on the water: Bob cast a line ("Got away" is on the failure's screenshot).

Not the ball of #314: the button is of #305, and the tap was not on the ball's. A friend can only meet it when the tab comes
back from the background as one drifter has followed another.

## Fix

The scene says which drifter it drew, and the button waits for a picture of the one it is for. The test now asks that the
button is in one place from the first moment on.
