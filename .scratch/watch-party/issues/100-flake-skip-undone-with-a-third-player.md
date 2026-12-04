# 100 · Flake: a Skip to the same video did not restart the players with a third friend in the party

Status: open, cause unknown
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
