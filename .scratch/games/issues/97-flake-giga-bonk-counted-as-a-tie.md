# 97 · Flake: Alice's giga bonk counted as a shared round, not her win

Status: fixed in the test 2026-12-03 (the cause suspected, now proven; see Cause); seen again 2027-01-01 as Bob's win,
the case left open below, fixed in the test and the app on branch flake/bonk-and-sound; fixed once its ledger row stops
growing
Type: flake

Seen 2026-11-27, the gate of #205 at 0443253 (run 45964640230, attempt 1, Chromium shard 5), passed on the re-run:
`game.spec.ts:23` "a game: started from the call in one click, joined from its tile, rounds counted down and played, a
bonk felt on both sides", the step "Alice sees Alice win" (line 77):

```
  Object {
+   "BI8o_ge89Rv": 1,
    "BIn-xxLKXiu": 1,
  }
```

Both players were counted a win: the round was shared, as two who fall within TIE_MS (500 ms, core/bonk.ts) share it
since ba623b2 (2026-11-26). #205 changes how a bonk's thump reaches the speakers (the cues' context sleeps between
sounds), nothing of the game's state or rounds; the evidence cleared it and the gate's one re-run passed.

Seen again 2026-11-30, the gate of #218 at 78d943e (`app/split-last`, run 46510147029, attempt 1, Chromium shard 5):
the same step, the same shared round.

## Suspected cause (not proven)
The test holds Alice's arrow key down until a read of Bob's page sees him pushed, then lifts it. On a page drawing its
game in software a read takes a third of a second to over one (ticket 93), so Alice keeps rolling the while, and may
follow Bob off the floe within TIE_MS of him. Before ba623b2 the last one standing won whatever came after; now that
counts as a tie.

## Next
The failed try's trace (artifact `e2e-chromium-5-45964640230-1`): whether Alice's ball left the floe, and when, against
Bob's fall. If so, the fix is in the test (lift the key as the bonk lands, or keep Alice from the edge), not the app.

## Cause (2026-12-03)
As suspected. The traces of both failed tries (`e2e-chromium-5-45964640230-1`, and `e2e-chromium-5-46510147029-1` from
2026-11-30) hold every `view()`: Alice, rolling from z 5.4 toward Bob at -5.4, is out of the round at z -11.9 and
-12.4, past the floe's edge on Bob's side, and the round is tied. On 2026-11-30 the read at 60.15 s has Bob down and
Alice still on at z -3.7; the next, at 61.12 s, the round over, both down. The test's reads of the pages came 0.3 to
1.3 s apart, and Alice's key stayed down throughout.

Reproduced on this dev box, Chromium: the test as it was, with Alice's key let go 2 s after the read that sees Bob
pushed (in place of a slow read), failed at "Alice sees Alice win" with a shared round in 2 runs of 5. Fix: the test sets
the tie's window to 0 on both pages (`__daveTie`, as the tie test sets it to 3 s), so Alice wins as Bob falls, whatever
she does after; ties are the tie test's. Letting go sooner would not do: her app steers by the key for the whole of a
frame (`step`, its `input`), and a frame on a runner can be most of a second. With the 2 s late let-go on top, 8 runs
of 8 passed; the test as committed, 2 of 2 in Chromium, and before its last changes (the next round as below, a
message on each poll, the leader poll showing both leaders) 6 of 6 in Chromium and 2 of 2 in Firefox, all on this dev
box. Before the round's change, 3 of 4:
the one below.

The one that failed, on the way: the test waited for round 2 as the round after Alice's, and Alice's was round 2. Most
likely the first countdown, at a busy moment (load 7 to 8), lost a player for longer than HEARD_MS and went back to
waiting (the only way back from a countdown, core `advance`), and the next counted round 2: the trace's views have
Alice waiting at round 0 at 32.3 s and Bob counting round 2 down at 35.7 s, and none of round 1. The
app does as it should there; the test now waits for any round after the one Alice won.

Not covered: Alice may still roll off after Bob. A leader that counts both falls in one step (frames of most of a
second) shares the round, where before ties it gave it to nobody (ba623b2 changed `standing[0] ?? null` to the tie);
and a leader that counts hers before his (Bob's page slow to send that he fell) gives it to Bob. Before ties both were
as now but for the first's nobody, and this step was not seen to fail that way; in both traces above Bob was down a
second before Alice. Its row ("Alice sees Alice win") says if it does. Keeping her on the floe would need steering
that stops her, which a key or a held spot (`toward`, which slows near it, so a weaker bonk) do only frame by frame.

## Seen again 2027-01-01: Bob's win

The gate of #368 (run 53105311631, attempt 1, Chromium shard 1, artifact `e2e-chromium-1-53105311631-1`), passed on its
retry: "Alice sees Alice win", the wins `{ Bob: 1 }`. #368 changes only GLOAM's files. The ledger had no ticket on the row:
the regex below still had the test's old title ("started from the call in one click"), now both.

The case left open above: Alice's app led, and counted her fall before it heard of Bob's. From the trace's views (trace
seconds): the key went down at 83.75, the call itself taking 0.58 s. Bob's page read at 84.55 and 85.23 has him still at z
5.40, Alice coming at -3.60, then 1.87. The next read took a whole second (85.98 to 86.99) and has the round over, Bob won:
Bob out, at z 37.0, and Alice out too, at z 8.6 on his side of the floe. The key came up at 87.04. With the tie's window at
0, only Bob counted standing at the step that counted Alice down gives him the round (core `advance`).

The numbers in core/bonk.ts, rolled with `roll` and `bonk` as the app does: Alice meets Bob 1.5 s after the key goes down,
at z 3.75, a hit of 7.4; the bonk leaves her at -1.3 u/s, and the key rolls her on off the floe 0.93 s later. The floe was
7.9 by then, 11 s into the play, not 9. The key stayed down 3.3 s, so she would have gone off in every run; she lost the
race to Bob's page, which had to take the bonk, roll him out and say so, a frame or two of a page drawing in software
(ticket 93) and a link, to her app's next step.

Fix, in the test: Alice dashes at Bob by the mouse's right button on his spot (`__daveScreen`) and steers nothing, so no
read, however slow, keeps her rolling. Dashed from her seat she meets him at 6.8 u/s and the bonk leaves her at -1.2, 1.3
back from where she met him.

### Found on the way: a bonk taken twice
The test with the dash failed its first run on this dev box, on the app as it was: Alice went back across the floe and off
her own side, at z 6.0 (the floe some 6 there, 22 s into the play on this slower machine). Taken once, the bonk sends her
1.3 back; taken twice, 10.2, which is what she went. Both apps worked the bonk out, each from where it saw the other, and
each sent its knock; Bob's copy came to Alice's app more than BONK_AGAIN_MS (250 ms) after her own, so it was taken as a
second bonk. A page that draws a frame in most of a second meets it every time; a phone on a slow link or a busy moment
now and then: a friend knocked twice as far.

Fix, in the app: the first bonk another app sends within TWIN_MS (2 s) of one my app worked out with that ball is that
one, and is not taken (core `hitTaken`). The price: a bonk only the other app saw within those 2 s is lost, which a ball
in the other's sight and not in mine hardly ever is.

Verified on this dev box: `test/game.test.ts` (`hitTaken`); the test with the fix 2 of 2 in Chromium and 1 of 1 in
Firefox; before the app's fix, 1 of 1 failed as above. Not on runners, and not on a phone.

