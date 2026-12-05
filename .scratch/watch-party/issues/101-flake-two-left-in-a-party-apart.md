# 101 · Flake: the two friends left in a watch party more than 1.5 s apart after the third stopped watching

Status: open, cause not proven
Type: flake

Seen 2026-12-05, the gate of #223 at f38ce07 (run 47540551675, attempt 1, against the preview, Chromium shard 7), the
first try only; the retry passed in 18 s. `party.spec.ts:137` "a watch party: started from a card, joined from its tile,
played, paused, sought and sped up by anyone in it, in step", at line 216: after Alice's Stop watching,
`inStep([bob, carol], true, 1.5)` read false for its 15 s. #223 makes a click on the count of unread private texts beside
a friend's name open the conversation; this test sends no private text, so no count is drawn, and clicks no friend's row.

The failure screenshots show Bob's player and Carol's both playing, on the same lyric, on different frames: apart by
more than 1.5 s, not by much more. The trace does not keep the times the polls read.

A cause that fits, not checked: the app puts a player back only when it is more than `DRIFT_S` (1.5 s,
`src/core/party.ts`) off the party's position (the drift check in `src/core/partysync.ts`), while the test wants any two
players within 1.5 s of each other. Two players each within the app's allowance can be up to 3 s apart and stay so: one
that fell 1.4 s behind while buffering on the runner, beside one 0.2 s ahead, is in step for the app and not for the
test. The same allowance passed many runs before, so the players are mostly much closer than that.

To look into: have `inStep` say the times it read and the party's position when it fails, then decide whether the test
allows two players what the app allows (2 × `DRIFT_S` between them) or the app keeps players closer than it does.
