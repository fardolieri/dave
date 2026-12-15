# 116 · Pixel grove sometimes stays still after three touches in Firefox

Status: open
Type: flake

On 2026-12-15 UTC in the preview gate of #265 at 36743f4, run 49670274238 attempt 1, Firefox shard 7
(job 152993197200), the first try of "Pixel grove also answers three touches locally, except with reduced motion"
failed. Its automatic retry passed in 2.5 seconds.

The tablet tap registered. After the phone viewport and reduced motion were turned on, then motion restored and the
lantern tapped three times, the frame read at e2e/themes.spec.ts:699 was still 0. No earlier row in the 30-day
ledger. This test never enters a call. HAUL loads on joining the game, and the change to shared CSS applies only to
fullscreen game tiles. Neither the lantern listener nor the theme changed.

## Next

Check the trace for how many taps reached the lantern after the motion preference changed, whether the water
animation had restarted, and whether the visit started but its frame stayed at zero.

## Comments

The failed jobs alone ran again under the flake rule. Attempt 2 passed and #265 landed.
