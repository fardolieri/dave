# 121 · The Puff Puff Pow test puts Alice in the boss's arena before her own app has moved her there

Status: open, cause known (a race in the test)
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

## Fix, not made yet

Have the hook tell the arena her fighter is in (`myArena`) next to `world.arena`, and let the test wait for that before it
places her. Placing her again and again until she stays would hide it instead.
