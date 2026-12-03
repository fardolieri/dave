# 97 · Flake: Alice's giga bonk counted as a shared round, not her win

Status: fixed in the test 2026-12-03 (the cause suspected, now proven; see Cause); fixed once its ledger row stops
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
