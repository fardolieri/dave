# 55 · Flake: the preview Worker answered a socket upgrade with 500, five times in a row

Status: open, cause is Cloudflare's: single Rooms that cannot be reached for up to 14 minutes, on the live site too, not
tied to a deploy (2026-12-24, at the end). The Room is asked twice since 54ad1a5 (shipped 2026-10-16 to prod), which saved
6 of the 7 failed asks seen until then; it does nothing for these
A 500 the app gets over no longer fails a test on its console line alone (ticket 60, 2026-10-26).
Seen 2026-10-15: the preview run of PR #64 (38777674741, head 986231c, against `dave-pr-64`), Chromium, shard 3, passed on
the retry: `resilience.spec.ts:237` "a socket the server never answers is given up and tried again, and the room
connects". Alice stayed on the banner; her console had five "Error during WebSocket handshake: Unexpected response code:
500" for one room id.

Seen before, 2026-10-14: the nightly e2e run for 54ecfd1 (38627817647), job 116071368862, Chromium shard 5, passed on the
retry: `settings.spec.ts:275` "a friend's volume and the master volume multiply, and survive a reload" failed only on the
console line "WebSocket connection to 'wss://dave-nightly…/ws/…' failed: Error during WebSocket handshake: Unexpected
response code: 500", once, on Alice's socket after her reload. So not only previews: nightly too, and on a Room that had
answered before.

## What is known
- The 500 came before the handshake, on the upgrade. `src/worker/index.ts` answers 426, 429 and 404 itself and never
  500: it is an exception in the Worker or in the Room's `fetch`, or Cloudflare's own.
- The branch changed no Worker code before the handshake (only the handling of `sealed` frames, which runs after the
  welcome). The preview run of the commit before (3609bda, same server code) passed, and so did the retry.
- The test holds Alice's first socket unanswered (`wire.unanswered = 1`); each retry then got 500 from the same Room.

## Diagnostic (2026-10-15)
`src/worker/index.ts` now catches what throws between the upgrade's arrival and the Room's answer (the rate limiter, the
Room's stub, the Room's `fetch`), answers 500 as before, and reports it: a `console.error('upgrade failed', …)` line and a
`server_upgrade_failed` PostHog event (distinct id `dave-worker-<target>`, no person profile) with the error's `name`,
`message` and Cloudflare's `retryable` and `overloaded` flags. Previews and nightly send it (they have POSTHOG_KEY), so the
next sighting can be read with the HogQL recipe: `select timestamp, properties from events where event =
'server_upgrade_failed' order by timestamp desc`. A Durable Object reset by a deploy ("code was updated") is `retryable`; if
that is it, the Worker should try the Room once more on a retryable error rather than answer 500.

## Next
- Tail the Worker's logs (`wrangler tail dave-pr-<n>`) while the test runs against a preview, or look in the Cloudflare
  dashboard's logs for dave-pr-64 around 2026-10-15 17:32 UTC, for the exception behind the 500.
- Check whether a Room whose first socket never finished its handshake is left in a state that throws on the next upgrade.

## Since the second ask (2026-10-16)
Read from PostHog `server_upgrade_failed` the same evening. Every event so far came from nightly or a preview, none from
live. Before 54ad1a5: one on nightly (14:19 UTC) and one on a preview (15:00). After it, on a preview (`attempt` set):
- 15:25:39.856 attempt 1, then 15:25:39.958 attempt 2: both asks failed, the friend got the 500.
- 15:31:37 to 15:31:40 four times attempt 1, 15:40:35 and 15:40:36 twice attempt 1: no attempt 2 followed, so the second
  ask went through. (A good upgrade is not counted, so how often the Room is asked at all is not known.)
All were "internal error; reference = …", neither retryable nor overloaded. The second ask helps; it does not make the
error go away. Seven came in 25 minutes on previews while the attachments PRs (#67 to #72) were being pushed and
deployed one after another; whether those minutes match a deploy was not checked.

## Next (2026-10-16)
- Watch whether any `server_upgrade_failed` with attempt 2 shows up on live. If it does, or if previews keep seeing it,
  ask Cloudflare support with the reference ids above.

## Seen 2026-10-18, not at a deploy
The preview run of PR #78 (39080940242, head 25dadeb, against `dave-pr-78`) had two tests fail only on Alice's console
line "Error during WebSocket handshake: Unexpected response code: 500", both passed on the retry: Chromium shard 3,
`privacy.spec.ts:10` (at 00:00:14), and Chromium shard 2, `attachment.spec.ts:424` (at 00:00:21).
PostHog has three `server_upgrade_failed` from `dave-worker-preview`, all "internal error; reference = …":
- 00:00:06.351 attempt 1, `overloaded` true (the first sighting with it set);
- 00:00:08.540 attempt 1, and 00:00:12.237 attempt 2: both asks failed, the friend got the 500.
The preview's deploy had finished at 23:57:23, almost three minutes before, so this one was not a Room reset by a deploy.
It came while the run's 16 shards were all opening rooms on the same preview Worker at once. Two friends got a 500, yet
only one attempt 2 was reported: an event was lost on the way, or a 500 came from somewhere the catch does not reach.

## Seen 2026-11-17, a burst again
The preview run of #157 at 6616e80 (run 44168521032, Chromium shard 6), passed on its retry: `attachment.spec.ts:715` "a
pull shown under way with none running is reported (file_pulling_stuck)" failed on its console check, Alice's socket
refused again and again ("Error during WebSocket handshake: Unexpected response code: 500" against `dave-pr-157`). #157
makes a YouTube card's title a link: nothing on the Worker or the Room. PostHog has 45 `server_upgrade_failed` from
previews between 20:24:06 and 20:37:57 UTC, 42 of them in the 26 seconds from 20:24:06: all "internal error; reference =
…" but three "Network connection lost.", all attempt 1, 36 of them `overloaded`, which the Worker does not ask again, so
each of those was a friend's 500. No other preview's suite was running at 20:24 (preview.yml: #157's run alone, its 16
shards starting together at 20:22; #158's started at 20:34). Not the account's limit: "Exceeded allowed volume of
requests in Durable Objects free tier." starts only at 20:44:21 (ticket 89), and no upgrade failed that way before it.
So the same as 2026-10-18, more of it: one run's shards opening rooms at once, Cloudflare answering `overloaded`.
The live site had its first ones the same day: four at 18:55 UTC, three `overloaded`, all attempt 1.

## Seen 2026-12-23, a burst that also left upgrades hanging
The gate of #294 (run 51340317069, first attempt, against `dave-pr-294`): nine tests failed once in 8 of its 16 shards,
both engines, and passed on the retry. #294 changes when the app asks for attachments: nothing on the Worker or the Room.
Seven waited for a friend to be connected and sat on "Connecting…", one missed one room of six, and one (`private.spec.ts`,
"found in no other room") waited for a conversation whose two sockets were given up after 10 s, twice.
The Worker's logs from 13:13:57 to 13:15:37 UTC, and none after:
- 25 upgrades failed with "internal error; reference = …", all `overloaded`, so none asked again: a friend's 500 each.
- 12 more ended as `canceled` after 10 to 12 s: the Room did not answer in that time, and the app gave them up.
No other gate was running. The gates of #280 and #293 the same day, the same suite, had not one refused. The live site had
one that day, at 12:34:43, `overloaded` too.

## 2026-12-24: what the live bursts were
The morning brief counted 89 refusals on live on 12-23, in four bursts that each began about 5 minutes after a deploy, and
asked whether deploys cause them. Read from the Worker's logs (each upgrade with its room), Cloudflare's analytics (each
room's data centre, `durableObjectsInvocationsAdaptiveGroups` by `objectId`, `coloCode`, `status`) and all 345 refusals on
live since 11-17 against every deploy:
- **Single rooms were dead, not the site.** From 18:24:16 to 18:39:47 UTC two rooms could not be reached, one of each of
  two people's; their other rooms, 23 each, opened in 0.1 s or so meanwhile. Both came back within 4 s of each other.
  The 31 refusals of that burst are the app asking again for the one room. The other bursts: the same, 2 to 5 rooms.
- **A dead room answers after 12.05 s**, nearly to the millisecond, with "internal error; reference = …" and `overloaded`,
  or within 0.1 s soon after such an answer. The Room's code never runs. No load of ours: these rooms hold a few sockets.
- **It can go in the middle of use.** One of the two had handled its last socket's close 2 s before, on the new version;
  at 17:27 two rooms with open sockets went, more than two minutes after they were opened.
- **All ten rooms that could be named live in Amsterdam**, as do 79 of the 120 rooms seen on live since 12-20 (none
  moved). On the previews, the gate of 12-24 01:49 (run 51485822176) had 76 `internalError`, all in Dallas, and none in
  the five other data centres its rooms were in: "Durable Object storage operation exceeded timeout which caused object to
  be reset."
- **Not the deploy.** 11-25 had 244 refusals in 14 bursts, 4 to 11 hours after that day's one deploy. 12-22 and 12-23
  12:33 had a burst each, with no deploy for 3 and 4 days. 11-22 had ten deploys and no refusal. Of 46 deploys since
  11-17 after which somebody entered a room within 10 minutes, 42 had none. The five minutes are the app's own: it looks
  for a new version every 5 minutes (`CHECK_MS`, client/update.ts), the reload opens every room again, and only an
  opening finds a dead one.
  Not ruled out: that a deploy raises the odds. Ten-minute spans with somebody entering had a refusal in 4 of 71 near a
  deploy and 2 of 373 otherwise, three of the four on 12-23.

What fits, not shown: a room's storage needs a majority of a group of machines, and Cloudflare wrote on 2026-11-19 that a
machine's restart could leave a room without one "for up to a few minutes" (since improved, they say).

## Next (2026-12-24)
- Cloudflare can look up the reference ids, but the Free plan has no technical support cases, only their community and
  Discord: a post there, by the owner.
- Nothing to change in how often we deploy because of this.
- In the app, only a second Room to fall back to would help, with friends split over two as the first comes back. Not for
  two bad days (11-25, 12-23) in five weeks. A call goes on without the Room; its texts wait.
