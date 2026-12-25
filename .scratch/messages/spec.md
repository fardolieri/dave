# Spec: reacting to, editing and deleting messages

Asked by the owner on 2026-12-10: "I want to be able to edit and delete messages. And also we should be able to react to
messages with emojis." Reactions first. Glossary `CONTEXT.md` (**Reaction**, **Change**); decisions
[ADR 0015](../../docs/adr/0015-reactions-as-sealed-sets-that-name-their-line.md) and
[ADR 0016](../../docs/adr/0016-edits-and-deletes-as-sealed-changes-of-a-line.md).

## Decisions

1. **Several reactions per friend on a line** (owner, 2026-12-10), each emoji its own toggle.
2. **The bar**: six fixed emoji, 👍 ❤️ 😂 😮 😢 🔥, then my own two most recent others, then the picker for any emoji.
3. **On a phone** a single tap anywhere on a line shows what a pointer over it shows on a computer. No double tap.
4. **Never news**: a reaction counts nothing unread and plays no chime.
5. **Chips** under the line, with a count, mine marked; a tap on one adds mine or takes it back; who put it there on a
   hover, or on a phone a chip held.
6. Texts, files, GIFs, YouTube cards and private conversations all take reactions; they go with their line's window,
   four weeks, and with Clear's "Also delete my messages from the server" (proposed, not objected to).

7. **My own messages only** (owner, 2026-12-25), edited or deleted for everyone: friends online at once, friends away as
   they come back, the server's copy too.
8. Proposed with ticket 122, for the owner to object to: an edited text says "edited"; a deleted one leaves no trace; no
   time limit; the bin asks once, in the bar; edits happen in the message box; a text not sent yet cannot be changed; a
   YouTube card or a GIF is deleted apart from the text that brought it.

## Tickets

- 110 Reactions.
- 122 Edit and delete.
