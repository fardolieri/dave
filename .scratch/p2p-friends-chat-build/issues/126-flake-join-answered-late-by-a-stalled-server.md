# 126 · Flake: the local server answered nothing for 9 s, and a join gave up at 8

Status: open; the cause of the stall not found, as the server's side is not kept (see Next)
Type: flake

Seen 2027-01-01 in the gate of #368 at a local build (run 53105311631, attempt 1, Firefox shard 1, artifact
`e2e-firefox-1-53105311631-1`), passed on its retry: `call.spec.ts:359` "regression: the call's sound that stopped
playing while voices arrive plays again, …", Bob's join (line 365): no Leave in 20 s (`Friend.join`, fixtures.ts:575).
Bob's page said "The server did not answer the join request." #368 changes only GLOAM's files, loaded only once GLOAM is
opened, which this test never does. No earlier row in the ledger.

## What the failed try shows

Times UTC, from the trace (both pages, in one Firefox) and the wire logs:
- 07:15:37.96 Alice's join goes up, answered at 07:15:40.18 (2.2 s).
- 07:15:38.07 both pages open a socket to a second room (ehqG7RR3).
- 07:15:40.61 Bob's join goes up.
- From 07:15:40.19 to 07:15:49.19 nothing comes down to either page: not even the presence a join broadcasts at once,
  before its TURN mint (core/room.ts, `join`).
- 07:15:48.05 and 48.07 both pages give up the socket to ehqG7RR3 after 10 s with no answer to its upgrade ("Firefox
  can't establish a connection", "was interrupted while the page was loading"). Let in again at 07:15:52.9, in 0.27 s.
- 07:15:48.61 Bob's page gives up the join, 8.000 s after it (`declareJoin`), sends Leave, and says the server did not
  answer.
- 07:15:49.19 the server's frames come, in order: the presence with Bob in the call, the answer to his join (`issuedAt`
  07:15:49.165, id 1), and `left` for his Leave.
- The other worker's test over those seconds, `call.spec.ts:166` (three friends and a join, then skipped for want of an
  AudioContext), took 31.8 s, and 4.3 s on the re-run. Every test of the shard ran slower in this attempt than in the
  re-run, some 3 times.

## Cause, as far as it is known

The local server (`vite preview`'s workerd, one for both workers) answered nothing for 9 s: not the Room Bob was joining,
and not the upgrade of a socket to another Room. Bob's page did as the app means to (ticket 47): a join unanswered for 8 s
ends without a call, with a Leave in case the server took it. Not the test's doing either.

Why the server stalled is not known. Two Rooms and the upgrade stalled together, so the process or the machine, not a
Room: a runner starved (this attempt ran slow throughout), or workerd blocked (its disk, a collection). What the server
said meanwhile is lost: playwright.config.ts throws its stdout away (`stdout: 'ignore'`), and that is where workerd writes
every request with how long it took (`GET / 200 OK (25ms)`), and the Rooms their console lines. A preview and the live
site run on Cloudflare, not in such a process: this says nothing of them.

## Next: what to keep

- The server's stdout, a time on each line, in a file uploaded with the e2e artifacts: a `GET /ws/…` that took 10 s, or
  no line at all from 07:15:40 to 07:15:49, tells a slow Room from a stalled process. Some 180 lines a test here, too many
  for the job log itself.
- The runner's load through the run, once a second (`/proc/loadavg`, `/proc/pressure/cpu` and `io`): a starved machine
  or a blocked workerd.
- A time on each entry of the wire logs (`Wire.log`), which would have given the times above without the trace.

With those, a second sighting says whether the 8 s is too short for a machine that slow (the test's server, then, not the
app), or what blocks workerd.
