# GLOAM's lab

GLOAM's people without the game around them: keys go through the game's own rules (`walk`), its own gait and its own
figures, on a chequered ground. It answers two questions in seconds: is it better than before, and what does it look like.

```
node scripts/gloam-lab/lab.mjs numbers --against origin/master            # every case, half a second
node scripts/gloam-lab/lab.mjs strip weave --at 1.3,2.5 --from low --cloak off --out <dir>
node scripts/gloam-lab/lab.mjs film weave --from game --against origin/master --out <dir>   # 7 s of film in 20 s
node scripts/gloam-lab/lab.mjs turn hart rocks:1 --out <dir>              # a model from all round
```

- `cases.ts`: what the players do. A complaint about a movement starts as a case here, as near to what they did as it gets.
- `measure.ts`: what the eye trips over, in numbers. `out`: how far a foot is sideways from under its own hip; `cross`:
  how far over the middle (below zero: on its own side); `skate`: how fast a foot slides that should stand.
- `--against <commit>` runs the same with the code of that commit: in a film it is on the left, in a strip below.
- `--from` back, side, front, low, top, or game, which is the player's camera. `--cloak off` shows the knees.
  `--slow 2` is half speed. `--fps` in `numbers` is the game's picture rate: try 20 and 144 as well.

Order of work that held: numbers, then a strip without the cloak, then a film from `game`, then somebody else looks at the
film. No model here plays a video: they see single pictures of it, so say what to look at and when.
