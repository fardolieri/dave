# 90 · Flake: a host of YouTube's videos refused one connection, a console line the party tests did not expect

Status: fixed 2026-12-09 in the test (#239, party.spec.ts `open`): not seen again in some 120 full Chromium runs since
Type: flake

Seen 2026-11-18, the gate of #158 at ddf8f62 (run 44274021733, `e2e-local`, Chromium shard 4), both tries:
`party.spec.ts:226` "a friend who joins a paused party finds it paused, where it is, and it plays on from there for
everyone, a newcomer to the room too", on its console check:

```
Alice: error: Failed to load resource: net::ERR_CONNECTION_REFUSED (https://rr1---sn-uphho-hqae.googlevideo.com/videoplayback?…)
```

the same for Bob and Carol. #158 adds the `/yt` rolling line to the chat log: nothing on watch parties or the player.
The same test passed in the gate of ci/explicit-suite the same morning (run 44272211754). Seen again the same evening on
the gate of #160 (run 44374327445, `e2e-local`, Chromium shard 4, both tries, the same host), a PR of tickets only.

The party tests play YouTube's real player. In both runs everything the test checks passed (the tries took 18 to 20 s):
each friend's player had one connection refused by that host, and played after it (from another host, most likely:
the logs do not say). Only the console check
failed, on a line nobody expected. Not a runner YouTube refuses (the 403s `youtubePlays` skips on, 2026-11-15): this
one YouTube served.

## Done (2026-11-18)
`open` expects `net::ERR_CONNECTION_REFUSED` for a `*.googlevideo.com` resource; nothing else changes, so a player that
does not play still fails the test. Checked locally with a route refusing each browser's first request to
googlevideo.com and passing the rest: the test failed on the console check alone before, as in CI, and passes after.
A runner where every such connection is refused would fail on the player not playing; not seen, not handled.

## Comments

### 2026-11-22: another error from the same host, a QUIC timeout
The gate of #183 at 41ec9a6 (run 45039110999, attempt 1, Chromium shard 2), both tries: `party.spec.ts:228` "a friend
who joins a paused party finds it paused, …", on its console check alone:

```
Alice: error: Failed to load resource: net::ERR_QUIC_PROTOCOL_ERROR.QUIC_NETWORK_IDLE_TIMEOUT (https://rr1---sn-uphho-hqae.googlevideo.com/videoplayback?…)
```

The same host as the refusals above (`rr1---sn-uphho-hqae`), another way of failing: a QUIC connection that went quiet.
`open` expects only `ERR_CONNECTION_REFUSED` from googlevideo.com. #183 changes `attachment.spec.ts` and tickets only.
Next: decide whether `open` expects any `net::ERR_*` for a `*.googlevideo.com` resource (the player plays on from
another host; a player that does not play still fails the test), and look at the trace for whether it played.

### 2026-12-06: a channel picture of YouTube's, on the dev box
A local run (Chromium, one worker, `party.spec.ts` 5 times over while checking tickets 100 and 101), its 20th test:
"a friend who joins a paused party finds it paused, …", every step passed, on its console check alone:

```
Alice: error: Failed to load resource: net::ERR_SOCKET_NOT_CONNECTED (https://yt3.ggpht.com/…=s68-c-k-c0x00ffffff-no-rj)
```

Another host and kind: the 68 px channel picture YouTube's player shows over the video, not the video. Seen once, not in
CI. The same question as above, wider: whether `open` expects any `net::ERR_*` for a resource of YouTube's own hosts
inside its frame, since the test's own checks say whether the player played.

### 2026-12-09: the QUIC timeout again; `open` now expects any failed load from that host
The gate of #239 at 952c93b (run 48422358934, attempt 1, Chromium shard 8): `party.spec.ts:256` "a friend who joins a
paused party finds it paused, …", its first try, on its console check alone:

```
Alice: error: Failed to load resource: net::ERR_QUIC_PROTOCOL_ERROR.QUIC_NETWORK_IDLE_TIMEOUT (https://rr1---sn-uphho-hqae.googlevideo.com/videoplayback?…)
```

The host and the error of 2026-11-22. The try after it passed in the same job, and so did the gate's second attempt.
#239 changes a settings test and tickets only.

Decided, as the comment of 2026-11-22 asked: `open` expects any `net::ERR_…` for a resource of `*.googlevideo.com`, not
the refused connection alone. On every sighting the test's own steps had passed before its console check, so the player
played each time; a player that does not play still fails the test on those steps. The channel picture of 2026-12-06
(`yt3.ggpht.com`) stays unexpected: seen once, and not in CI.
