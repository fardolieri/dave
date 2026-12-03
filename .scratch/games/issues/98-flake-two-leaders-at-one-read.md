# 98 · Flake: Alice and Bob each name another leader, at one read, as the first round starts

Status: fixed in the test 2026-12-03 (the test read one moment of a handover, see Cause); fixed once its ledger row
stops growing
Type: flake

Seen 2026-11-27, the gate of #200 at 0d18272 (run 45966429580, attempt 1, Firefox shard 5):
`game.spec.ts:23` "a game: started from the call in one click, joined from its tile, rounds counted down and played, a
bonk felt on both sides", line 52, "the same leader for both":

```
Expected: "BPV2d_gpfD-…"   (Bob's view)
Received: "BIvVrh63nGb…"   (Alice's view)
```

Both views had passed the poll before it: game link open, round ≥ 1, counting down or playing, and playing it. #200
changes theme CSS only (looks the game test does not use); the cues' sleep (#205, on master) changes nothing in headless
Firefox on a runner, which never gets a running AudioContext. The same test failed at a later step in #205's gate the
same day (ticket 97), another cause.

Seen again the same day, the gate of #206 at 217bdd4 (`t3/bonk-roaming-hole-and-new-maps`, run 46057508475, attempt 1,
Firefox shard 5): same line 52.

Seen again 2026-12-01, the gate of #219 at acc4386 (run 46737932213, attempt 1, Firefox shard 5): same line 52, same
step. #219 changes the PostHog proxy, its recorder's bundling and the About test's date: nothing the game runs through.

## Readings, not told apart
- The test: the two views are read one after the other, each read of a page drawing its game in software taking a third
  of a second to over one (ticket 93), so they are not of one moment; a leader that changes hands as the second player
  comes in would show so. Then the claim wants a poll until both agree.
- The app: two apps that each lead a while, as 8811fc0 found once for the first round's countdown. Then it is a bug.

## Next
The failed try's trace (artifact `e2e-firefox-5-45966429580-1`): both views' `leader` over the seconds before line 52.

## Cause (2026-12-03)
The test's, as the first reading has it: it read the two views once, during a moment the app allows, when both name
themselves. The traces of the three failed tries (`e2e-firefox-5-45966429580-1`, `e2e-firefox-5-46057508475-1` and
`e2e-firefox-5-46737932213-1`) hold every `view()` the test made, `leader` and `round` in each. Run 46057508475's has
each page name itself at round 1, counting down, four reads from 46.67 s to 46.72 s, as the 2026-12-01 one below.

- 2026-12-01 (run 46737932213): Bob's key is the smaller (`BIZaQ7…` against Alice's `BLdPG8…`). From 47.35 s to 47.42
  s into the test, Bob's three reads say round 1, counting down, leader Bob; Alice's two reads at 47.37 s and 47.40 s
  say the same round, leader Alice. `leaderOf` takes the newest round, then the smallest key. Which app counted round
  1 the reads do not tell: either Alice did, and Bob, at round 1 and hearing her there, took over by his key while she
  still had his ball frame from round 0; or Bob did, and Alice, having taken it from his round frame, knew a newer
  round than she had heard him know (the next case's way). Either way each leads on its own page until the other's
  next ball frame.
- 2026-11-27 (run 45966429580): Alice's key is the smaller (`BIvVrh…` against `BPV2d_…`). Bob's read at 41.82 s says
  round 1, leader Alice; his next, at 41.85 s, round 1, leader Bob. Alice says Alice throughout. `view()` gives
  `round` as of the frame taken and `leader` as of the last `step`: Bob took round 1 from Alice's round frame before
  her ball frame saying she knows round 1 came (both go over an unordered channel, round frames every 250 ms, ball
  frames every 50 ms), and his next step had him knowing a newer round than he had heard her know, so leading.

Either way it lasts until the other's next ball frame, some 50 ms and a frame's way, longer on a page drawing in
software, and the test read it at one moment. Fix: the test polls until both name the same leader. Not reproduced on
this dev box: 7 local runs in Chromium logged every change of either page's `leader` at 2 ms, and never caught either
case (in all 7 Alice had the smaller key, so none had the first).

Left as it is in the app: a follower may lead for a step or a few. Counting the same players, its `advance` keeps
the countdown as it is (it counts again only when who is heard changes), or starts the play by its own clock a moment
before the leader's, and its round frames go to nobody who takes them; the leader's next round frame puts it back.
Nothing seen comes of it. Taking a round frame could also count its sender as knowing that round, if it ever matters.
