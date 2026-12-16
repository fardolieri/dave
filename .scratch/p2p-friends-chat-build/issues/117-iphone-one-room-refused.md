# 117 · An iPhone had one room refused 14 times in a row while its six others stayed open

Status: open, waiting for the next sighting; the event that would explain it carries more since 2026-12-16
Type: research

Found by the morning brief of 2026-12-16 in the field data of 2026-12-15; nobody reported it.

## What happened

An iPhone new to dave (Safari 27.2, Telekom's mobile network) was in a call from 12:38 to 13:01 UTC. At 12:57:31 another
iPhone joined the call under a new name, so every friend in it got a room of two with that friend. This phone's was its
seventh room, and it never opened: 14 `server_socket_closed` with code 1006 and `ever_connected: false` until the phone
left the call at 13:01:15.

- **None of the 14 tries reached the Worker** (Workers logs, by the phone's address). It is not the rate limit, the day's
  share or the Room: each of those answers, and is logged.
- **Each failed at once.** The times between the closes are the backoff's alone; the first tries took 0.3 s at most.
- **The phone was online.** Its requests over HTTP/3 (recordings, events) came through every few seconds all along, and
  its six other sockets, open since 12:43:51, ended together at 13:01:16 (the Rooms' `socket end` lines).
- **What it cost:** the room of two with the friend who had just come. The phone never had it on screen, and the call's
  room was fine. Its rough patch from 12:40 to 12:50 is another matter: every socket silent for 22 to 90 s at once, and
  links to friends lost, as on a bad mobile link.

## Ruled out

- **A limit of Safari's on sockets to one host** (six open, the seventh refused; no iPhone of ours had ever held more). A
  page that opens 14 and keeps them got all 14 over `ws` and `wss`, in Safari 26.2 on a simulated iPhone and in Safari
  27.2 on a Mac (GitHub's macOS runner, run 49837021466). Not tried: Safari 27.2 on a real iPhone.
- **A content blocker whose rule matches the room's id by chance.** The ids are random, and the shortest rule in EasyList,
  EasyPrivacy and EasyList Germany that could sit in one is 8 characters long.

## Not known

Whether Safari refused the socket itself, or the mobile network refused each new connection while those open went on.
`server_socket_closed` now says `opened`, and `tried_ms` for a socket never let in: a few milliseconds is the browser
itself, the time of a way to the server and back (50 ms and more on this phone) is the network.

## Next

On the next run of 1006 with `ever_connected: false` on a visible, online page whose other sockets stay: read `tried_ms`.
Only then decide whether the app can do something about it.
