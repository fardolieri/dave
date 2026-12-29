# 122 · Edit and delete my own messages

Status: live since 2026-12-26 (#341)
Type: feature (owner, 2026-12-10 and 2026-12-25)

**What was built** (ADR 0016):
- `core/change.ts`: a change is what a line of mine says now, or nothing once deleted, and when I changed it; the newest
  of a line wins, a delete is final.
- Sealed and signed like a text under `dave change v1` (`sealChange`, `openChange`), sent as `{ t: 'change' }` with the
  line's id in the clear. The Room broadcasts it, the Store makes it in what it keeps (`Store.change`: an edited text in
  the old one's place, a deleted line and its file's pieces gone), and the writer's app hears whether it was (`changed`).
- `client/changes.ts`: the changes of a room (IndexedDB `changes:<roomId>`), laid over every line shown or kept; mine wait
  in localStorage `unsentChanges` until the server made them. `client/room.ts` takes lines, unread counts and files along.
- `client/ChatLog.tsx`: a pencil and a bin in the bar of a line of mine; the bin asks in the bar. `client/Composer.tsx`:
  a text edited in the message box, the up arrow for the last one, the draft and its files kept aside.
- `changesSynced`: a browser that ran the app from before this asks once more for what it was not given.

**Tests:** `test/change.test.ts`, `test/sealed.test.ts`, `test/core.test.ts`, `test/kept.test.ts` (the Store, the Room,
through the Worker), `e2e/change.spec.ts`.

**Left out:** what a text said before, undo, editing a file, changing what another device of mine wrote.
