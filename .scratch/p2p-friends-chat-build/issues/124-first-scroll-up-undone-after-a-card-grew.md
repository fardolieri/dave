# 124 · The first scroll up in the chat is undone after a card in it grew

Status: fixed 2026-12-28 (#345): the log watches the height of every line in it, and keeps a reader further up by the lines in view
Type: bug (seen as a flake)

On 2026-12-28 UTC in the preview gate of #343 at 24e40c0d, run 52200769237 attempt 1, Chromium shard 5
([job 161422285850](https://github.com/fardolieri/dave/actions/runs/52200769237/job/161422285850)), the first try of
"a watch party's queue: …" failed at e2e/party.spec.ts:504, after Bob's "Play now": both players played on at 127 s. Its
automatic retry passed. The ledger files it under ticket 119, by test and matcher: another cause.

## Cause

`src/client/ChatLog.tsx` keeps the reader's distance to the bottom edge (`gap`) and the log's size at the last
measurement. A scroll event under another size is taken for the browser's clamping, and undone (`onScroll`: `restore`).
What grows inside the log without a new line, a chip or a resize of the log itself measures nothing, so the next scroll
is the reader's own and is undone.

1. Bob joined the party. His cards' "Watch together" became "Play now" and "Add to queue", which broke Rick Astley's
   title onto a second line: that card grew from 268 to 286 px, the log's content from 609 to 627. No measurement: `gap`
   stayed 0 and the size 312x609, and the newest line was 18 px below the edge.
2. Playwright scrolled the log up to 113 to have "Play now" in view.
3. The scroll event came under 312x627, not 312x609: `restore` put the log at 315, its bottom.
4. The press at the button's place, 565, 584, landed on the other video's card. No party was declared.

In the trace the log is at 113 at 140.465 s and at 315 at 140.490 s, the click between. Seen again on the dev box with the
log's sizes written down on Bob's page: the same numbers, 113 and 50 ms later 315. That run passed, the click coming before
the jump. So it happens in every run, and the test fails when the click comes second.

## Who meets it

Whoever joins a watch party with a card in the chat whose title then takes another line: the newest line slips out of
view by that much, and the first scroll up jumps back down. Once; the next one holds. Anything else that changes a
line's height by itself should do the same (not tried).

## Ruled out

- **The change under test (#343, notifications).** It touches none of `ChatLog.tsx`, `ShareTile.tsx`, `party.ts`,
  `partysync.ts` and the test, and master has the same code.
- **Ticket 119.** There a player paused by itself at a video's end; here nothing was asked of the players.

## To do

Have the log told when its content changes height, not only its own box: a reader at the newest line stays there, one up
in the older lines keeps them in place. Start with a test: join a party with a long title in the chat, then the newest
line is in view, and one scroll up stays.
