# 119 · A party pauses for everyone when the same video goes on again as it ends

Status: fixed 2026-12-28
Type: bug (seen as a flake)

On 2026-12-23 UTC in the preview gate of #302 at e962c574, run 51397658225 attempt 1, Chromium shard 4
([job 158808618082](https://github.com/fardolieri/dave/actions/runs/51397658225/job/158808618082)), the first try of
"a watch party's queue: …" failed at e2e/party.spec.ts:488: "Alice at 0.04 s paused, the party at 0.03 s paused for their
app; Bob at 0.03 s paused, the party at 0.03 s paused for their app". Its automatic retry passed. No earlier row in the
30-day ledger.

## Cause

The queue's next was the video that was playing (queued a second time). YouTube's own reports in the trace
(`/api/stats/watchtime` and `qoe`, times as the player's `cmt`):

1. Alice's player ended first, at 213.061 s. Her app put the next on, playing from 0: `advance`.
2. Bob's player was still playing, at 212.986 s, just before its own end. The video being the one already loaded, his app
   sent a seek to 0 rather than a load (`apply` in `src/core/partysync.ts`), and no play: the player said it was playing.
3. Bob's player went to 0.033 s and paused there by itself, 8 ms after the seek. Probably the browser's own pause at the
   end of a video, on its way as the seek came; not proven.
4. With no play asked for, `report` took that pause for Bob's own and declared the party paused at 0.033 s. Alice's
   player, which had just started again, was paused with it. Nobody presses play, so it stays there.

Shown on the app's own logic too: a player of `test/partysync.test.ts` in step at 212.96 s, given the party playing from
0 and then telling `PAUSED` at 0.033 s 8 ms later, declares `{ playing: false, pos: 0.033, rate: 1 }`.

## Who meets it

Only a party whose next video is the same one (queued twice, or Play now on the card playing, near its end), with
players that end within a moment of each other. Another video is loaded, with a play asked for, so its pauses are the
app's.

## Ruled out

- **The change under test (#302, HAUL's derby).** It touches HAUL's files, docs and the list of stored keys; the test
  opens no game.
- **Ticket 101** (same test file, same matcher): there the players were too far apart, playing.

## Fix

Where the app seeks a playing player back from the last seconds of its video, it asks it to play as well (`seek` in
`src/core/partysync.ts`). The pause that comes with that seek is then the app's: not declared, and answered with a play a
second later. Once the player has said it plays, a pause is the friend's own again. The sequence above is a unit test in
`test/partysync.test.ts`; it has not been seen in a browser since, being one run in many.

## Comments

The failed job alone ran again under the flake rule. Attempt 2 passed and #302 landed. The ledger's row is linked to this ticket in `causes.json`.

The row's sighting of 2026-12-28 (run 52200769237) is another cause, with the same test and matcher: ticket 124.
