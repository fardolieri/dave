# 110 · Reactions: emoji under a text or a file

Status: live since 2026-12-11 (#246)
Type: feature (owner, 2026-12-10)

**What was built** (ADR 0015):
- `core/reaction.ts`: a reaction is a friend's whole set of emoji on a line, `<writer's key>:<text id>`, with when they
  set it; the later set of a friend on a line wins, whatever order they come in. The chips under a line, their order,
  the bar's emoji, and the parsers of what a browser keeps.
- Sealed and signed like a text under `dave reaction v1` (`sealReaction`, `openReaction`), sent as `{ t: 'react' }`. The
  Room passes it on and keeps it in the Store like a text; a sync gives reactions only to an app that asks
  (`reactions: true`), so an app from before them does not report them as tampering.
- `client/room.ts`: reactions live and from the server's history, kept in IndexedDB `reactions:<roomId>`; mine shown at
  once and sent again on every socket until they come back. Rooms of two show who reacted by their own keys
  (`client/privates.ts`).
- `client/ChatLog.tsx`: chips under a line, the bar over its corner on hover or on a tap on a phone, the picker for any
  other emoji, a chip held on a phone says who. My recent reactions in localStorage `reactionRecent`.

**Tests:** `test/reaction.test.ts` (sets in any order, chip order, the bar, the parsers), `test/sealed.test.ts`,
`test/core.test.ts`, `test/kept.test.ts` (the sync filter), `e2e/reaction.spec.ts` (bar and chips between three friends,
the picker and recent emoji, a file's line, a reload with no server, a friend away, a phone's tap and hold, a private
conversation).
