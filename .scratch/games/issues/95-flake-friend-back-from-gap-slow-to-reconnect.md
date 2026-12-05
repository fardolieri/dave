# 95 · Flake: a friend back from a gap is not reconnected in time, three games drawing in software

Status: open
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
games. The re-run of the failed jobs (attempt 2) passed the test on its first try, in 55 s. Cause still not looked for.
