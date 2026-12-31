# 121 · The Puff Puff Pow test puts Alice in the boss's arena before her own app has moved her there

Status: fixed in the test 2027-01-01 (see Fix); fixed once its ledger row stops growing
Type: flake

On 2026-12-25 UTC in the preview gate of #337 at a716f75a (a local build), run 51792343206 attempt 1, Chromium shard 5
([job 160116499142](https://github.com/fardolieri/dave/actions/runs/51792343206/job/160116499142)), the first try of
"Puff Puff Pow: fighters picked, one Start for both, …" failed at e2e/brawl.spec.ts:112: Alice was to stand at x 340 in the
boss's arena and stood at 20 for the whole 20 s. Its automatic retry passed. No earlier row in the 30-day ledger.

## Cause

Read from the code, not reproduced.

- When Bob leads, Alice's `world` is replaced as his frame arrives (`src/client/brawl.ts`, `world = worldOfFrame(f)`), so
  the test's hook says `world.arena === 3` and shows the boss from that moment.
- Her fighter is put at the arena's start only in the next picture (`if (world.arena !== myArena)`, then `arrived`).
- The test waits for the arena and the boss, then places her at 340. In between the two it is undone by the picture after
  it: back at the arena's start, where nothing moves her again.

The gap is one picture, long on a runner without a GPU. Not the change of #337, which removes the voice repair setting and
touches neither the game nor its test. A friend cannot meet it: only the test's hook places a fighter.

Seen again on 2027-01-01 in the gate of #360 (run 53053711602, Chromium shard 6): the same line, the same 20.

## Fix

The hook tells the arena her fighter is in (`me.arena`) next to `world.arena`, and the test waits for both before it
places her. Placing her again and again until she stays would hide it instead.
