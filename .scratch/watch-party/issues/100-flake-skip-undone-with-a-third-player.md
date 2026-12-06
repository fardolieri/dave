# 100 · Flake: a Skip to the same video did not restart the players with a third friend in the party

Status: fixed in the test 2026-12-06 (likely, not proven: the test gave the players one window of a few seconds to be
back at the start together, see Cause); fixed once it is not seen again
Type: flake

Seen 2026-12-04 on the dev box (Chromium, one worker, a local build, another agent session running), while writing the
wider party slider (branch `t3/party-slider-wider`): the volume test of `e2e/party.spec.ts`, with Carol (390x844, a
touch screen) in the party as well as Alice and Bob. Alice queued Rick Astley's video again and pressed Skip at 8 s or
later. The queue was gone for everyone, but neither Alice's nor Bob's player went back to its start within 30 s:
`expect.poll(... every((w) => w.t < 5))` read false, and the failure screenshots showed Alice at 0:34 and Carol at 0:33,
playing on. Not seen with two friends in the party (the same test, many runs, and its gate on #221).

The queued video is the one playing, as in every party test: YouTube plays test browsers Rick Astley's video alone. A
guess, not checked: a player that had not taken the Skip yet (Carol's, on a phone profile, slower to answer) told its
time, and its app took that for a friend's seek in the same video, which put the party back where it was. With a
different video queued, a report from before the load would be of another video, which `partysync.ts` tells apart.

The test now has Carol leave the party before the Skip (she is there for the slider's layout only), so it does not
repeat in CI. To look into: the same three-friend sequence in `test/partysync.test.ts` terms (a report of the old time
arriving after the change to the queue's next of the same video).

## Cause (2026-12-06)
Likely the test's, and not what the title says: most likely the Skip was not undone. Not proven, as the failed run kept nothing but
its screenshots (the dev box's `e2e-results` were overwritten by the next run); Alice's and Carol's survive in the
session that saw it (its transcript, 2026-12-04, worktree `t3-a07eca2a…`). Bob's was never looked at.

- **The times fit a restart better than an undo.** Alice pressed Skip once her player was past 8 s, and the poll then
  ran for 30 s. Undone to where the players were, her player would have stood at 38 s or more when the screenshots were
  taken after the poll gave up. It stood at 0:34, and Carol's at 0:33, in step: both went back to the start within a
  few seconds of the Skip, and played on, or the party was put back a little later to a time a few seconds in (a late
  report of an earlier time taken for a friend's seek, after the seek's hold). The screenshots cannot tell the two
  apart; the logged runs below never showed the second. No queue shows in Alice's tile.
- **The test gave them one window.** `every((w) => w.t < 5)` wanted Alice's and Bob's players under 5 s at the same read.
  That holds only from the moment the slower of them is back at the start until the faster one passes 5 s: one window
  of a few seconds after the Skip. Alice's was back, so Bob's player was the one still further on, for that whole
  window. Why it was slow is not known.
- **The machine was very busy.** The screenshots show the call's round trips between pages on one machine at 153 to
  272 ms (Alice's row of Bob: 171 ms; Carol's of Alice: 272 ms), against 1 to 6 ms in quiet runs, with another agent
  session running. A third
  player is a third YouTube video playing in headless Chromium in software, which is why it was seen with Carol in the
  party and not without her.
- **Not reproduced.** Ten runs of the test as it was then (Carol in the party through the Skip) on this dev box, with
  every player report, every step and every change each app made logged (a temporary log in `syncPlayer`), all passed.
  In every one each player was back at the start within 0.04 to 0.72 s of taking the Skip, and no app declared a change
  after it: the guess above (a late report of the old time taken for a friend's seek) did not happen once. `partysync.ts`
  holds such a report to be the app's own while its seek is under way (`fromSeeking`, from where the player was when
  the seek was asked), so it would take a report later than the seek's answer and its hold, which no run showed.

Fix: the step asks of each player what the app promises, with no window: playing, no further on than the time since
the Skip plus what the app allows a player (`fromStart` in e2e/party.spec.ts, 2 × `DRIFT_S`). A player that never goes
back keeps failing it (it is 12 s further on, and more: the Skip now waits for 12 s, not 8, to keep the two well apart),
as does a party put back later to a time more than 3 s further on than the time since the Skip; one that goes back
late passes once it has. Carol still leaves before the Skip. If it is ever seen again, the new failure
says the times of both players.
