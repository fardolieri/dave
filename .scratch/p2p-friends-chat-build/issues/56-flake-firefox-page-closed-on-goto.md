# 56 · Flake: Firefox's page was closed under the first page.goto of a call test

Status: closed 2026-12-29, cause never found: seen 2026-10-15 and likely once more on 2026-11-10 (see Comments), not again in
some 280 full Firefox runs since. A new sighting reopens it
Seen 2026-10-15: the preview run of PR #64 (38778973142, head fad7c40, against `dave-pr-64`), Firefox, shard 1, passed
on the retry: `call.spec.ts:16` "a mesh of three: every pair connects, a visitor sees the call without being in it"
failed after 2.9 s with `page.goto: Target page, context or browser has been closed`.

## What is known
- It failed while opening a friend's page, before the app did anything: the browser or its context went away, not an
  assertion about the app.
- The same day, the preview runs of design/all-themes failed twice (12:09 and 12:18 UTC); not read yet whether for this.

Read 2026-10-15: the job's artifact has the trace and nothing else of use. The page was created (190 ms) and the
navigation to the preview's `/` ran 2.7 s before the page went away; no frame crossed the wire, the console was empty, and
the job log has no crash, signal or out-of-memory line from Firefox. The theme preview failures of the same day were
real failures of that branch (`themes.spec.ts`, sideways scrolling at phone width), not this.

## Next
- Firefox's own stderr is not kept: run with `DEBUG=pw:browser` in e2e.yml (or keep the browser log as an artifact) so a
  next sighting says why the page closed.
- Count how often `page.goto` fails like this across e2e and preview runs of the last week.

## Comments

2026-12-29: the ledger had a second row with this message, linked to no ticket: 2026-11-10, a branch run against a local build
(42872632962, Firefox shard 8), passed on its retry. `update.spec.ts:66` "ticket 33: Reload moves only its own tab; …" failed
after 9.7 s with `page.waitForEvent: Target page, context or browser has been closed`, waiting for the load after a click on
Reload: again the page went away under a navigation, in Firefox. That it is the same cause is likely, not proven.
