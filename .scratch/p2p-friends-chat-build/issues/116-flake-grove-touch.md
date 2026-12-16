# 116 · Pixel grove sometimes stays still after three touches in Firefox

Status: fixed on #267 by keeping taps made after motion returns
Type: flake

On 2026-12-15 UTC in the preview gate of #265 at 36743f4, run 49670274238 attempt 1, Firefox shard 7
(job 152993197200), the first try of "Pixel grove also answers three touches locally, except with reduced motion"
failed. Its automatic retry passed in 2.5 seconds.

The tablet tap registered. After the phone viewport and reduced motion were turned on, then motion restored and the
lantern tapped three times, the frame read at e2e/themes.spec.ts:699 was still 0. No earlier row in the 30-day
ledger. This test never enters a call. HAUL loads on joining the game, and the change to shared CSS applies only to
fullscreen game tiles. Neither the lantern listener nor the theme changed.

## Comments

The failed jobs alone ran again under the flake rule. Attempt 2 passed and #265 landed.

2026-12-16 UTC, #267 at bdeafa6, run 49772263089 attempt 1, Firefox shard 8
([job 153334726988](https://github.com/fardolieri/dave/actions/runs/49772263089/job/153334726988)).
Again the frame at e2e/themes.spec.ts:699 was 0 after motion was restored and the lantern tapped three times.
The automatic retry passed in 2.6 seconds. The room never opens a game, so the new HAUL theme boundary
and sounds never run here. Both sightings now match ticket 116 in the ledger.

[Attempt 2](https://github.com/fardolieri/dave/actions/runs/49772263089/job/153339328142) failed the same
way. The trace shows the three taps setting the count to 1, 1, 2. A click can already see motion enabled
while the browser still has to deliver the media query change event. That event cleared the first tap.
Clear on entry to reduced motion only. The regression test sends the first click from an earlier media
query listener so it exercises this order on every run.
