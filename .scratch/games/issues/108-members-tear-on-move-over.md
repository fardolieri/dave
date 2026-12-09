# 108 · Solid's dev build: who plays my game is worked out twice when I move over to another of its kind

Status: fixed 2026-12-09 (game/solid-tear)
Type: bug (dev build's warning only; nothing friends saw)

Seen in the weekly run on Solid's development build (e2e.yml's Monday schedule, `VITE_SOLID_DEV=1`), three Mondays
running, both engines, both tries each time: `game.spec.ts` "a friend back from a gap, moved over to the game of a kind
started since, comes into it anew, without the rounds of the one that ended", failed on its console check:

```
Carol: warning: [EFFECT_RELAY_TEAR] memo "createGame.members" ran twice for one write of "createGame.games": once in
the flush where "createGame.games" changed, and again after effect "effect" relayed it by writing "createGame.mine"
  at src/client/game.ts:61:19
```

- 2026-11-23, run 45208691354 at 2261fd1: Chromium and Firefox shard 6. The same failure as the later two.
- 2026-11-30, run 46464477133 at 9643f8f: Chromium and Firefox shard 8.
- 2026-12-07, run 47870039570 at 4b2f7fc: Chromium and Firefox shard 8. That run's Firefox shard 7 failed as well, on
  another test (below).

The `e2e-solid-*` artifacts of the 12-07 run name the same move-over twice for Carol: `members` at warn (its two runs
gave different lists) and `all` (game.ts:43) at info (its two runs gave the same games, so the dev build only notes it).

## Cause
Carol comes back to the call still declaring her old Bonk; the others play a newer one. Their declarations reach her
`games`, and `all` makes theirs the call's Bonk. In that pass `members` read the new `games` with Carol's old `mine`:
of the call's Bonk it listed Alice and Bob but not Carol, whose `mine` was not that game yet. The effect on `ofMine`
then moved her over (`declare` writes `mine`), and `members` ran again, now with Carol in it. The links effect, which
read `mine` and `members`, ran in both passes too: first `gameLinks.play(<old game's id>, [Alice, Bob])`, then the new
game's id with the same players.

## What friends saw
Nothing. Solid runs the second pass in the same flush, before it returns (the scheduler loops while a write is
pending), so no frame was painted between the two: no face went missing from the game's tile. The first `play()` set
the old game as wanted until the second, in the same flush; an offer it started checks again after waiting for the ICE
servers (gamelinks.ts:116), by then the new game is wanted, so no offer went out for the old one. The review ran both
on master and on the fix against the production build of Solid with a stand-in room: master calls `play()` with the
old id then the new one, the fix once with the new one, and both end the same. What it cost was wasted work: the memo
and the links effect ran twice. No test can show this in the normal build, which prints no warning.

## Fix
`members` reads a `kind` memo (the kind of game I play) instead of `mine`: moving over to another game of the same kind
changes `mine` but not `kind`, so the relay's write no longer reaches `members`. `membersOf` counts me in the call's
game of the kind I play, as I am one pass later anyway. The links effect reads `ofMine` (the call's game of my kind)
instead of `mine`, so it calls `play()` once, with the new game's id. `all` still runs twice (info level, its output the
same): it has to read `mine` to show my game before the Room brings it back. SOLID_ALLOWED is unchanged: the cause was
ours, not Solid's.

Proven on the dev build with that test: red on master locally in Chromium, green with the fix in Chromium and Firefox
locally; on GitHub's runners, the whole suite on the dev build in run 48303679743 and this test after a rebase in run
48425040551, both engines.

## Not this ticket
Run 47870039570's Firefox shard 7 failed a settings test as well, a hook read too early after a reload: ticket 107 (in
`p2p-friends-chat-build`).
