# 102 · Sockets given up while they wait their turn to open: phones with many rooms close them with 4008

Status: fixed 2026-12-06 (#225); what it leaves is under "Not fixed here"
Type: bug

## What the field shows

Phones keep giving up room sockets with code 4008 (`HANDSHAKE_GIVEN_UP` in `src/client/room.ts`: not let in 10 s after
`new WebSocket`). PostHog `server_socket_closed`, code 4008, live site, per day: 11-23 117, 11-24 33, 11-25 129, 11-26 6,
12-01 9, 12-02 153, 12-03 46, 12-04 326 (4 phones), 12-05 154 (1 phone). Each phone holds 12 to 18 rooms (`rooms` on the
event), and the 4008s come in bursts of one per room, which is why the counts are high. Two kinds of burst, told apart by
the live Worker's logs (Workers observability, `dave`), read for 12-02 and 12-05:

1. **A hidden phone without a network (most of the count).** `visible: false`, `online: true`. On 12-05 from 11:07:47 to
   11:08:38 UTC one phone gave up some 70 sockets; the Worker got not one `/ws/` request from 11:07:51 until 11:20:11, when
   the page came back and all 18 rooms were let in within 4 s. Android had taken the background tab's network: the sockets
   never left the phone. Nothing to fix there; the retries cost nothing but events.
2. **A phone in hand, its sockets let in and given up at once.** 12-02, 20:04 to 20:07 UTC: a freshly loaded page
   (`visible: true`, `ever_connected: false`), 17 rooms, 78 sockets given up in 4 minutes, the page reloaded four times
   and a rage click, until 16 rooms came in at 20:07. The Room's own log of each socket's end matches the phone's 4008s to
   the second: `close 1005, stage attached, let_in true, age_ms 589` against the phone's `since_frame_ms 584`; 353 against
   347; 135 against 140; 649 against 651; 1660 against 1667; 1164 against 1168 (the phone's clock some 6 s ahead). The Room
   had let the socket in a few hundred ms before the phone gave it up: the challenge had come to the phone only just
   before its 10 s were up. Other 4008s of that minute had heard nothing at all (`since_frame_ms` null), and the Room's log
   has sockets in their challenge closed 0.5 to 1.2 s after they came: they reached the server only at the end of the
   phone's 10 s.

## Why

A browser opens a page's sockets to one host one at a time: the next upgrade starts only once the one before got through
(Chromium; RFC 6455 §4.1 asks it). Measured here with Playwright's Chromium against a local server answering each upgrade
in 0.8 s, 17 sockets made at once: the server saw the upgrades 0.8 s apart (0, 0.84, 1.89 … 13.5 s), and the last five
opened after 10 s (14.3 s for the last). With 17 rooms and an upgrade of some 0.6 s on a phone's link (TLS, then the Worker
asking the Room), the last rooms open about 10 s after the app made their sockets. The app counted its 10 s from
`new WebSocket`, the wait in that queue included: it gave up the last sockets while they waited, or just as the Room let
them in, and each try again went to the back of the queue behind the others' tries.

## Fix

The 10 s no longer count a socket's wait for its turn. A socket still opening is given up once none of the tab's sockets
got through opening (or failed) for 10 s, and 30 s after it was made at the latest: a stuck upgrade holds the queue up, and
is given up as before (ticket 48). Once open, the Room has 9 s to let it in: less than the Room gives its challenge (10 s
from before the socket opened here), so the app is the one to give up, as before. Should the Room's close come first all
the same (a slow phone, a 101 slow to arrive), its reason says the challenge timed out (`CHALLENGE_TIMED_OUT`), and the app
now tries again; until now it took any `CLOSE_AUTH_FAILED` for a wrong invite link and stopped the room for good.

Regression test: `resilience.spec.ts`, six rooms whose sockets open 2.5 s apart (the wire's `oneAtATime`).

## Not fixed here

- A Room that answers an auth after 9 s still loses the socket. Seen on a preview in #223's gate (ticket 95's retry): the
  Room's challenge timed out at 10.03 s with 4001 while Carol's page gave the socket up the same second, the Room's message
  handlers taking 4 to 10 s of wall time then. Why the Room was that slow is not known.
- The hidden phones' tries cost one PostHog event per room every 10 to 40 s, for as long as Android lets the page run.
- No test gives up a socket that never opens (the wire's `unanswered` opens it and stays silent).

## Not verified

Whether a phone's Chrome opens the live site's sockets one at a time over HTTP/2 as it does over HTTP/1.1 here: the 12-02
timings say it waited for something, and this is the only queue found. No phone was used.
