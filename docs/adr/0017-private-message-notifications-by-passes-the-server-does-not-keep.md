---
status: accepted
date: 2026-12-27
---

# Notifications of private messages, by passes the server does not keep

A private message reached a friend whose dave was closed only once they opened it. The owner wants a notification then
(2026-12-27), on phones above all, without a paid service, and without the server learning what ADR 0011 keeps from it:
whose a private conversation is.

A browser takes notifications from a site by Web Push: it gives the site an address at its maker's push service (a
**subscription**), and whatever is posted there wakes the site's service worker, dave closed or not. The plain way is for
the server to keep each friend's subscription and push as a message comes. Then it would have, beside the rooms of two, a
list of the devices behind their keys: the same address in ten rooms of two says that those ten are one person's.

So the server keeps none. The friend's app pushes:

- My app hands its subscription to the Worker (`POST /push/passes`) and gets **passes** back: the subscription sealed with
  a key only the Worker has, each time anew and always as long, 32 of them whatever I need (`src/core/webpush.ts`). The
  Worker forgets it.
- It gives each friend one of their own, sealed and signed like a text under its own domain, in our room of two (`pass`,
  `sealGiven`). The server keeps the last one of each friend there for whoever is away (`passes` in the Store), and cannot
  read it, nor tell a pass from the word that there is none: notifications off, or this friend muted.
- When I write, the Room says once the Store has kept the text (`saved`, asked for with `ack`). A page of the friend's on
  screen says that it came (`got`), once it is shown there. If none does within 3 s, or at once with nobody there, or as my own page leaves the
  screen, my app posts the friend's pass and a **hint** (`POST /push/send`), at most every 15 s to a friend. The Worker
  opens the pass, encrypts the hint to the browser (RFC 8291), signs (VAPID, RFC 8292), posts it to the push service and
  forgets both. That ask names no room, no key and nobody.
- The hint is a time, sealed with the conversation's text key, always as long. The friend's service worker finds the
  conversation whose key opens it, asks its Room for what is missing since (`POST /push/sync`), and shows one notification
  of everything unread there (`src/client/pushsw.ts`).

`/push/sync` is a socket's `sync` without the socket: the same entries from the same Store, so edits, deletes, where my
history starts and an answer in pages work as they do there, and nobody is shown online. It costs two requests to Durable
Objects, the Room's and the Store's. Whoever asks proves the room's secret and their key as a socket does, over the room,
the time and where from; the Room answers an ask once while it is awake, one a second for a key, none more than two minutes
old.

When is a link too: a browser gives all its friends their passes in one moment, and asks for several conversations in one as
its phone comes back online. So the Store dates each pass back by up to two weeks, at random, and the Room keeps the times of
those asks in memory alone (`keepPass`, `pushSyncs`).

The service worker never decides what is read or synced. The app writes where it stands (`pushPlace:<roomId>`) after its
lines are on disk, and no further than before while one could not be written; the worker leaves what it fetched, still sealed, in `pushInbox:<roomId>`, with from when to when it is
all there is, in one transaction. The app takes that as a sync's answer, each line once, moves its own mark, and lets go
of what it took once that is on disk: with the room's socket, and as the page is shown or a notification tapped, whether
or not a socket comes. Its clock is the Room's, so what ran out meanwhile stays out;
but the device's may have been set since, so the app's mark does not move over what it left out, and the next sync asks. Right before a notification shows, the settings, what is read, and whether I am looking are read again.
If the messages cannot be had within 10 s of the push, it says that there is a new one.

A page that opens, by a tap most of all, reads what the worker left for it together with the history, before it writes
anything for the worker: IndexedDB has a read wait for every write asked for before it. What is on disk already is not
written again (`idbRenew`), which is all of it at most starts. A tapped notification's conversation opens once its lines are
read, so it never stands empty first, or after two seconds without them; until they are read, nothing in it says that it is
empty or cannot be written to.

A page I look at gets what was fetched instead of a notification: its own socket may be down.
Whether I am looking is a page's to say: a second tab only says that dave is open in another, and neither keeps a
notification from showing nor gets the tap. Whether notifications are on, what they may say and which
conversations are muted is kept in one place, which the app and the worker both read (`pushSetup`), so they cannot
differ. A change is there before the app says so, and my conversation with a
friend before they have a pass, tried again if it could not be written; what cannot be written stays
as it was, and says so.

Asked once, as I open a conversation, never on startup, and with it what a notification may say, so that this is chosen before
the first one is on a lock screen. "Not now" is for good, and the bell in a conversation's head has it all from then on. A
browser that allows them already has them on, unless I said no. All conversations are on, each can be muted, and a
notification says who and what, who, or neither. Forgetting the last room ends them: there is no conversation or bell left
to have them for.

A phone's page out of sight no longer lets its rooms in again as their sockets go: that was a request to a Room each, and
battery, every few minutes, for a page nobody looks at (ticket 111). A socket that holds is kept. The room of my call, one
with something to send, a file still going up included, and every desktop's go on as before, and all rooms come back at once as the page is shown.

## Considered options

- Subscriptions kept by the server, for each room of two or for each identity: above.
- The Room pushing by a pass it holds: it would open passes, and so learn which of its rooms' keys share a browser.
- The message itself in the push: up to 4 KB, no picture, an edit or a delete would not reach it, and the push service
  would hold it. The sync brings the conversation as it is now.
- A subscription for each friend: a browser gives a site one.
- A push service such as Firebase's SDK: another party, for what a hundred lines of WebCrypto do.
- The service worker joining the room over a socket: it would show me online, and cost more.

## Consequences

- What the server can tell while a push is sent, though it keeps nothing of it: my IP address and the friend's
  subscription, together, at that moment; from `got`, that a page was on screen. What the push service can tell: that
  pushes came to a browser from dave's server, when, and by which pass (its `topic`, by which it keeps only the newest for
  a phone that is off). Neither learns the conversation from it. Addresses, passes and hints are never logged; Cloudflare's
  own logs have the address of each request, which is why the room of a sync is in its body.
- Chrome's push service keeps pushes of four passes at most for a phone that is off (Firebase's "collapsible messages"): with
  five friends writing meanwhile, one conversation's notification may not come, and its messages wait in dave as before.
- A pass works for 90 days, and is given anew within 14, with a sync, as the page is shown, or by a page that stays
  open, which looks twice a day. Muting tells the friend's app to stop; an app that would not, or
  has not heard, still pushes, and the service worker shows nothing. Switching notifications off ends the subscription, and
  every pass with it.
- My page leaving the screen, or closing, pushes what waits at once, within the 15 s too: the browser may stop the page
  before its turn, and the friend would hear nothing. That is meant, and one push each time the page leaves.
- Texts the server takes while my own page is out of sight go as one push at once and the rest 15 s later; should the
  browser stop the page before that, the rest are pushed only once it runs again.
- The Worker posts to the push services of Chrome, Edge, Firefox and Safari, over https, and nowhere else.
- My app does the pushing: closed in the moment between sending and the server's word that it is kept, it pushes nothing,
  and the message waits as before. So does one from an app of before this.
- An iPhone has push only for a site on its home screen: in a Safari tab nothing is offered.
- A browser wants something shown for every push. One with nothing to say (muted, read meanwhile, deleted) shows a silent
  notification that closes at once. Chrome may now and then put a line of its own there.
- A new subscription is made, and friends told, only while dave is open: one that the browser ended is
  noticed as the page is shown.
- A phone's page in the background without notifications no longer hears of messages once its socket has gone.
- Saved state: new keys alone (`push…` in `src/core/storedstate.ts`), nothing moved. A site rolled back has a service
  worker without pushes: friends' apps of before it send none. The app before moves a room's mark and not `pushPlace`, so
  once this one is back, a `pushPlace` that does not stand where the room does says nothing of what is unread.
- `PUSH_KEYS` lost or changed ends every subscription and pass; apps subscribe anew as they are opened.
- The free plan: a text to a friend costs one more request to the Worker and, if pushed, two to Durable Objects and a
  request more; a pass, one row or two every two weeks.
