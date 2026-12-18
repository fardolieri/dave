# 95 · Flake: a friend back from a gap is not reconnected in time, three games drawing in software

Status: fixed as far as known: the first cause (the test waited less than the backoff may take) 2026-12-16, the second (a frame up a socket the server was closing) 2026-12-18; done once the ledger's rows stop growing
Type: flake

Seen 2026-11-26, the gate of #202 at bc6b207 (run 45902757852, Chromium shard 6, against the preview), first try only:
`game.spec.ts:190` "a friend back from a gap, moved over to the game of a kind started since…" failed at line 226,
`carol.connected()` after `carol.wire.restore()`: the "Connecting / Reconnecting / Server unavailable" banner was still
up after 20 s. The ledger also has the same test on 2026-11-22 (run 45042668616), later on: "Carol links up with both".

#202 (Bonk ties, wind, the first round counted again when who is here changes) touches neither the room's socket nor
its reconnect; the step that failed comes before any game step of Carol's.

Cause to find: three pages draw Bonk in software on a runner while Carol's socket is cut and restored. Whether the
reconnect waits out a backoff longer than 20 s once her page is busy (`src/client/room.ts`), or the page is too busy to
take the welcome, is not known. Her socket's frames in the test's wire log (`Carol-wire.json`, in the run's artifacts)
would tell when it came back.

## Comments

2026-12-03: seen again 2026-11-30, the gate of the latency rig's Firefox branch (`latency-rig/firefox` at d377f24, run
46515279330, Chromium shard 8, against the preview), first try only, at the same step as on 2026-11-26: line 226,
`carol.connected()` after `carol.wire.restore()`, `expect(locator).toHaveCount(expected) failed`. The ledger's rows had no
ticket, as `causes.json` on `flake-ledger` matched no row of this test: it now matches this error, so that row counts here. 2026-11-22's
"Carol links up with both" is a later step, Carol's socket back by then, and stays without a ticket. The pattern also
matches the test's other `toHaveCount` steps, which `carol.connected()` (a fixture) shares its error with. Cause still not looked for.

2026-12-05: seen again, both tries this time, in the gate of #223 at 1dda4f4 (run 47541963456, attempt 1, against the
preview, Chromium shard 8). The first try failed at the same step, now line 231: `carol.connected()` after
`carol.wire.restore()`, the banner still up after 20 s. The retry got past it and failed at the end, on the console
check alone: `Carol: error: WebSocket is already in CLOSING or CLOSED state.`, a send on a socket already closing, from
the same cut. The ledger counts neither: a test failing both tries on a preview is taken for the branch's own bug. #223
makes a click on a friend's count of unread private texts open the conversation, and touches neither the socket nor the
games. The re-run of the failed jobs (attempt 2) passed the test on its first try, in 55 s. Looked into on 2026-12-06, below.

2026-12-06: looked into alongside ticket 102 (phones giving up sockets with 4008). Not the same cause. The two failures of
#223's gate (run 47541963456, Chromium shard 8, attempt 1) have two causes of their own, and neither is fixed yet:

- **First try, the banner still up 20 s after `carol.wire.restore()`: the backoff.** In that try's `Carol-wire.json` both
  of Carol's rooms of two came back after the restore (a challenge, an auth, a welcome each), and the call's room asked for
  no socket at all: none reached the wire, which lets every socket through once restored. Its next try was still waiting
  out its backoff (`lost` in `src/client/room.ts`: 1 s doubling per refused try, up to `BACKOFF_MAX_MS`, 30 s, times 0.5 to
  1). The cut lasts some 45 s or more (Alice leaves, her tile goes, a new Bonk starts), long enough for the wait to reach
  15 to 30 s, and `carol.connected()` waits 20 s. The test asks for less than the app may take; the sightings of 11-26 and
  11-30 fail at the same step. A fix: that step waits as long as the backoff can (30 s and a handshake), the cause being
  known (`docs/agents/flakes.md`).
- **Retry, the console error: a slow Room on the preview, and a race in the wire.** Carol's room of two (`-XFfUK…` in
  that try's wire log) got its challenge and sent its auth within about a second of opening, and was never let in: the
  preview's log (Workers observability, `dave-pr-223`) has `socket end: close 4001, stage closing, let_in false,
  age_ms 10028` at 16:30:45, the Room's own challenge timeout, the same second Carol's page gave the socket up. The Room's
  handlers took 4 to 10 s of wall time (no CPU: waiting) in that minute; why is not known. Then the error itself:
  Playwright's mock socket throws "WebSocket is already in CLOSING or CLOSED state." when the wire passes a server frame to
  a page socket the page has closed but whose close the test has not heard of yet (`_apiSendToPage` in playwright-core
  1.64.1). The wire guards frames going up for this (ticket 41), not those coming down. Chromium itself drops such a
  frame without a word: the line is the harness's, not the app's.

2026-12-09: seen again, the gate of #238 at 0d766b0 (run 48418353033, attempt 1, Chromium shard 8), first try only: the
retry passed, and so did the re-run. It failed at the same step, `game.spec.ts:231`, `carol.connected()` after
`carol.wire.restore()` with the banner still up after 20 s: the backoff of the first try above, whose fix is named there.
#238 adds a theme and touches no game or socket code.

2026-12-14: seen again, the gate of #262 at 1ec5f16 (run 49357058295, attempt 1, Chromium shard 3, against the preview),
first try only: the retry passed, and so did the re-run. The same step and error, `game.spec.ts:231`, the banner still up
after 20 s. #262 changes a workflow and `AGENTS.md`, nothing of the app.

2026-12-16: the first cause is fixed: `carol.connected()` there waits 45 s. Checked on GitHub's runners with the server made
to come back right after a late failed try, when the next wait is 15 to 30 s (run 49840424736, 8 times in each engine): the
room was back after 15.6 to 31.8 s, 14 of the 16 past the 20 s the test used to give. The retry's console error of #223's
gate is not touched by this.

2026-12-16 UTC, #272 at 62190a5, [Chromium shard 3](https://github.com/fardolieri/dave/actions/runs/49923986694/job/153870847916).
The console check for `game.spec.ts:195` caught `Carol: error: WebSocket is already in CLOSING or CLOSED state.`
The automatic retry and the re-run both passed. The error matches the second failure on #223.
The test plays Bonk and cuts Carol's socket.
The HAUL changes leave Bonk and the socket code alone.

2026-12-18: the second cause is fixed, and it went the other way from what 12-06 says above. The console line is
Chromium's own, logged when `send()` is called on a browser socket that is closing: the wire's socket to the server
inside Playwright's mock. The page sends (its auth, a ping) and the wire passes it up just as the Room closes that
socket, before the close reaches the page. A frame coming down to a closed page socket throws in the mock, but Playwright
swallows that. Shown with a local server that closes each socket 30 ms after its first frame, 40 sockets sending every
2 ms: the line came in 5 of 6 runs in Chromium (135 times), never in Firefox. `e2e/fixtures.ts` now has the browser's
socket drop such a frame silently, as the spec says browsers do, and then 0 in 6 runs. What made the Room slow on that
preview is still not known.
