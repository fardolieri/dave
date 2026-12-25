# 123 · The test of the open room's box reads a look before its font is there

Status: fixed in #341 (the test waits for the font)
Type: flake

On 2026-12-25 UTC in the gate of #341 at a57c54df (a local build), run 51842502681 attempt 1, Firefox shard 5
([job 160276402122](https://github.com/fardolieri/dave/actions/runs/51842502681/job/160276402122)), the first try of "in
every look the room open at the top has a box only while another chat is on screen, …" failed at e2e/themes.spec.ts:787 in
`ds-rams`: "name 14,104, Leave 14,344" before the other chat was opened, "name 14,103, Leave 14,347" after. Its automatic
retry passed. No earlier row in the ledger: the test is from the same day (9a3a5333).

## Cause

The look's font comes after the look (`font-display: swap`), and the test measured without waiting for it, as the other
tests of the looks do. Measured in Firefox on the dev box: in the look's own font the name is at 103 and Leave at 347, in
the fallback at 103.5 and 343.57, which the test rounds to 104 and 344. So the font came between the two readings. Not the
change of #341, which touches neither the sidebar nor the looks.

A friend sees a look's words move a pixel or three as its font arrives, the first time the look is picked.
