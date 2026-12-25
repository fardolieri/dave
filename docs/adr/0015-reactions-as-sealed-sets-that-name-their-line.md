---
status: accepted
date: 2026-12-11
---

# Reactions as sealed sets that name their line

Friends want to react to a text or a file with emoji (owner, 2026-12-10), and to edit and delete what they wrote after
that. The decentralized-rooms spec left room for all three as more signed records beside the texts. Reactions come
first, built so that edits and deletes can travel the same way.

A **reaction** is a record the reactor's app makes, sealed with the room's text key and signed by their identity as a
text is (`src/core/sealed.ts`, `sealReaction`, under the domain `dave reaction v1` and an id of its own), and sent as
`{ t: 'react', sealed, id }`. The Room passes it on and keeps it as it does a text (ADR 0009): one more entry of the
Store, synced with the rest, forgotten with the rest by Clear's "Also delete my messages from the server". The line,
`<writer's key>:<text id>`, and the emoji are inside, so the server learns that someone reacted, when, and that the
record is a reaction, not to what or with what. It is as long as a short text on the wire.

Each record holds the reactor's **whole set** of emoji on the line, oldest first, and when they set it by their own clock
(`src/core/reaction.ts`). Of one friend's sets on one line the later wins: a reaction taken back is a set without it, and
a set taken back to none is kept, so an older one that comes later (a sync after a live one) does not bring it back. A
set lost on the way changes nothing once a later one came, and the order sets arrive in does not matter. The time is
signed with the rest, so the server cannot pass an older set off as newer; it is the reactor's clock against itself
only (one browser is one identity), and an app takes one past its own last, should its clock go back.

Each browser keeps each friend's newest set on each line (IndexedDB `reactions:<roomId>`), with when each emoji was put
there, by the Room's clock (when it took the set), so a chip keeps its place while friends add theirs: the chips under a
line go in the order their emoji were first put there, the same for every friend whatever their own clocks say (but
for a browser that got a friend's later set before an earlier one, which it drops: there the chips that set held count
from the later). A
reaction whose line is not here waits for it; one on a line this browser will never hold (from before it joined the
room, or cleared) waits until the window drops it, four weeks after it was made, as the texts go.

An emoji this browser does not know (`\p{RGI_Emoji}` of its engine), such as one newer than it from a friend's newer
phone, is left out of the set it came in, and the rest of the set shows. Anything else a set the app would not send
holds refuses the record.

My own set shows at once, before the Room brings it back, and goes again on the next socket until it does, as a text
does; unlike a text, a reload forgets it.

What the owner decided (2026-12-10): several emoji per friend on a line, each its own toggle; a bar of six fixed emoji
(👍 ❤️ 😂 😮 😢 🔥) and my own two most recent others, then the picker for any other; on a phone a tap anywhere on a line
shows what a pointer over it shows on a computer, and no double tap; a reaction is never news (no unread count, no
chime); chips under the line with a count, mine marked, a tap on one adds mine or takes it back, and who put it there on
a hover, or on a phone a chip held.

## Considered options

- One record per emoji put or taken back: smaller records, but the state is a fold over every record in order, a lost
  one leaves a reaction stuck, and the server could hold one back to keep a reaction on show. The whole set costs a few
  bytes more and is right on its own.
- One reaction per friend on a line, a new one replacing it: the owner chose several.
- Reactions inside the sealed `sealed` frame, so the server cannot tell a reaction from a text: an app from before would
  open it as a text, fail, and report it as a server that tampers (`text_rejected`), and the domain has to be known to
  open it anyway. A frame of its own costs that one bit of what the server learns.
- Keeping reactions in each line of the history (`history:<roomId>`): an app rolled back would read a changed shape, and
  a reaction would need its line to be kept. A key of its own is one an older app does not read.

## Consequences

- An app from before reactions, still open after the deploy, would take a reaction in a sync for a text it cannot open
  and report a server that tampers. A sync says whether the app takes reactions (`reactions: true`); the Room leaves them
  out for one that does not say so, and goes on from the last entry it read all the same. Live, such an app lets the
  frame pass unread. It shows no reactions until it reloads, and then misses those its syncs passed over, but for the
  last five minutes (`SYNC_OVERLAP_MS`): it moved its mark (`historySynced`) past them, and the app after it asks from
  there. A friend's later set on the same line brings theirs. Only an app from before reactions that ran after they came
  misses any: a tab open across their deploy, a page opened from the cache that did not take the update as it opened
  (client/update.ts, `opening`: no answer in time, offline, too slow a download), or one waiting behind another tab for
  it. So the mark is not migrated.
- A site rolled back to before reactions: the Room refuses the frame as one it does not know, without naming it, so my
  sets wait as unsent, shown in this tab only, until it reloads. The Store keeps reaction rows marked as such (`piece =
  2`), and the Store from before asks for `piece = 0` only, so an app from before reactions is given none to fail to
  open and report as tampering; brought forward again, the site syncs them again.
- Every set is one row written in the Store, as a text is, within the history's daily share.
- Reactions are not counted in the browser's budget for texts and files (client/budget.ts): one per friend and line, a
  few hundred bytes each. Should texts be dropped for room, their reactions stay until the window drops them.
- Edits and deletes go the same way, as sealed records that name their line, taken only from the line's own writer, in a
  frame the Room understands, for the server gives up the words too (ADR 0016). A line's reactions stay with it as it is
  edited, and show no more once it is deleted.
