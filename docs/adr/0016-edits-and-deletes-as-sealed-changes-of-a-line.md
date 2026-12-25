---
status: accepted
date: 2026-12-25
---

# Edits and deletes as sealed changes of a line

Friends want to edit and delete what they wrote (owner, 2026-12-10 and 2026-12-25). Reactions (ADR 0015) went first, as
sealed records that name their line. Edits and deletes go the same way, with one more thing to do: the server has to
give up the words too, or a friend who was away would get what its writer took back.

A **change** is a record the writer's app makes, sealed with the room's text key and signed by their identity under the
domain `dave change v1` and an id of its own (`src/core/sealed.ts`, `sealChange`). It holds the text id of its line, what
the line says now, or nothing once deleted, and when its writer changed it, by their own clock (`src/core/change.ts`). It
does not say whose line it is: that is whoever signed it, so nobody, the server included, can make a change of a line of
someone else's. Of the changes of one line the newest is all there is, and a delete is the last: an edit that comes after
it, or late, changes nothing.

The app sends `{ t: 'change', id, on, sealed }`, the line's id (`on`) in the clear, for the server to act on: an edit
brings the text once more, sealed as the text itself is under its own id (`text`), a delete of a file the tag its pieces
are kept under (`tag`). The Room broadcasts the change at once, then has the Store make it, after the room's keeps under
way, and tells the writer's app whether it was made (`changed`). The Store:

- for an **edit** puts the new sealed text in the place of the old one, whose row, place in the window and four weeks
  stay as they were, and keeps the change as a row at the end of the window, in the stead of an earlier edit's;
- for a **delete** drops the line, its edit and its file's pieces, and keeps the change alone, under the line's id, so the
  line sent again (ticket 51) is not kept again.

So a friend new to the room gets the texts as they are now, and one who has them already gets the change with the next
sync. Both kinds of row go from the window after four weeks, as texts do; the line they are of is older, and gone by then.

Each browser keeps the newest change of each line (IndexedDB `changes:<roomId>`) and lays them over every line it shows or
keeps, whichever came first (`src/client/changes.ts`). The history it keeps (`history:<roomId>`) is rewritten to what the
lines say now, in the shape it always had: the old words are gone from the disk, and an app rolled back reads it as ever.
A file deleted goes from the browser's store with the last line that has it.

My own change shows at once, and waits (localStorage `unsentChanges`) until the server says it made it, over a reload and
from socket to socket: a delete said to have happened must not be forgotten. The server may not make one, its daily share
of writes used up, though friends online had it: it is asked again after 5 s, a minute, ten minutes, then once an hour.

What it looks like: on a line of mine the bar has a pencil, for a text, and a bin, in the places of my two recent emoji.
The bin asks in the bar, and a second tap deletes. A text is edited in the composer, where the arrow up in an empty field
fetches my last one, and what I was writing waits. An edited text says "edited", with when on a hover; a deleted line leaves
nothing behind. Neither is news, and a line deleted before a friend read it is not unread any more. A line can be changed
for as long as it is there; one of mine still on its way cannot.

Asked of two other models before it was built (owner, 2026-12-25): both came to the same shape on their own, one signed
record a line whose newest wins and whose delete is final. The text sent a second time for the server to put in place is
from one of them, the row without a profile (below) from the other.

## Considered options

- The change alone kept beside the old text, applied by every browser: no new work for the server, but it would keep, and
  hand out, words their writer took back, for four weeks, to be hidden by the app that gets them.
- The server dropping the old text of an edit and keeping the change alone: a friend new to the room would get a change of
  a line that is not there, with neither its time nor its place.
- "This message was deleted" in the line's place, as other apps have it: it draws the eye to what was to go.
- A time limit: friends, not a record.
- Changing the row of a deleted line in place: the Store's rows are in the order of their time, which the daily prune
  stops by; a young row among old ones would keep everything after it.
- Asking for the pieces of a deleted file to go only by the server's own count of who refers to them: it cannot read
  announcements. The writer's app knows its own lines, and names the file only when no other of them has it. A line it no
  longer has (its history cleared here, say) it cannot count: that one's file then comes from friends who have it alone.

## Consequences

- The server learns that a line was edited or deleted, and which record was. It could tell the record already, not that.
- A change needs the line's own identity: what I wrote from another device, or before this browser's data was lost, is not
  this browser's to change (as "Also delete my messages from the server", ADR 0009).
- Deleting asks friends' browsers to forget. One that never comes back keeps what it has, and so does an app from before
  this, still open after the deploy: live, it lets the frame pass unread, and a sync leaves changes out for an app that
  does not say it takes them (`changes: true`). It shows the old line until it reloads.
- Such an app moves its mark of what it has (`historySynced`) past the changes it was not given. The app after it keeps a
  mark of its own beside it (`changesSynced`), moved together with the first, and asks from the earlier of the two; without
  one, from the day this shipped (`CHANGES_FROM`), once a room.
- A site rolled back to before this: the Room refuses the frame as one it does not know, and changes wait in the browser.
  The Store from before would hand its rows out as they are, to apps that would open one as a text, fail, and report a
  server that tampers. So a change is kept and broadcast without its writer's profile (`KeptChange`), by which those apps
  have always told what is not theirs to show, and drop it without a word. Edited texts read as edited there, deleted ones
  stay deleted.
- "Also delete my messages from the server" drops my edits with my texts, and leaves what says that a line is deleted: it
  has no words in it, and a friend who was away would keep the line without it.
- An edit writes some eight rows in the Store, a delete about as many and two for each piece of its file: within the
  history's daily share. Each is one request to the Room, as a text is.
- Forgetting a room forgets a change that still waits, as it does an unfinished "Also delete my messages from the
  server": there is no socket left to send it on.
- A YouTube card or a GIF is a line of its own: deleting the text that brought it leaves it, and the other way round. An
  edited text brings no card and rolls for nothing: a `/gif` edited while its search still runs gives its place to the
  next one, whose dice stop early.
