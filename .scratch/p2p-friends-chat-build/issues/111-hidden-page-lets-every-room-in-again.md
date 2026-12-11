# 111 · A hidden phone lets every room in again each time the network comes back for a moment

Status: fixed 2026-12-11 on `sockets/hidden-rooms-wait`; fixed in the field once a hidden phone's bursts are one room wide
Type: bug

## What the field shows

Night shift digest of 2026-12-11: `server_socket_closed` on the live site rose from 105 to 1,514 in a day, nearly all from
one Android Chrome phone (`distinct_id` BKplz13V…) holding 21 rooms, private ones included, its page hidden
(`visible: false`, `online: true`). Its events of 2026-12-10, by minute, come in bursts: all 21 rooms let in (`age_ms`
set, median 15 s), cut together with 1006, then a minute or two of 4008s (the sockets never opened), then quiet until the
next burst some minutes later. 560 sockets were let in and cut that way in a day, each one a request to a Room, a
challenge and a sync (rows read). Not the hidden phone of ticket 102, whose sockets never left it: here Android gave the
page the network for seconds to a minute or two at a time, and every room took it.

## Fix

On a hidden page, a lost socket's room tries again at once only if it is on screen (`shown`) or its call is mine
(`eager`, `client/App.tsx`). The others wait (`heldBack`, `client/room.ts`) until the page is shown, or until one of the
tab's sockets has been let in and stayed 2 minutes (`STEADY_MS`): a desktop tab in the background on a network that
holds gets its rooms back, and their chimes, two minutes after a deploy or a drop. Of the bursts on 2026-12-10, only one
had a socket that stayed past 2 minutes. A burst now lets one room in instead of 21.

A room with texts of mine still to go out tries again at once too. With no room left to try by itself (the room on screen
refused, a private conversation on screen with no room of two), the others go at once, as before: nothing would start the
2 minutes. Found in review.

Regression test: `resilience.spec.ts`, four rooms on a hidden page (made to look hidden, as in the soak run) whose server
goes away and comes back.

## Not verified

On a real phone in the background: what the field shows after the deploy is the check (bursts of one room's 1006s, not
21). A hidden page's timers are throttled to once a minute on Android, so the 2 minutes may be 3 there.
