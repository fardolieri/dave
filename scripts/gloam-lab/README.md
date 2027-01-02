# GLOAM's lab

GLOAM's people without the game around them: keys go through the game's own rules (`walk`), its own gait and its own
figures, on a chequered ground. It answers two questions in seconds: is it better than before, and what does it look like.

```
node scripts/gloam-lab/lab.mjs numbers --against origin/master            # every case, half a second
node scripts/gloam-lab/lab.mjs strip weave --at 1.3,2.5 --from low --cloak off --out <dir>
node scripts/gloam-lab/lab.mjs film weave --from game --against origin/master --out <dir>   # 7 s of film in 20 s
node scripts/gloam-lab/lab.mjs hunt 40                                    # players at random on the island: where a leg went wrong
node scripts/gloam-lab/lab.mjs strip hunt:36 --at 17.75,18.15 --cloak off --out <dir>   # and that moment drawn
node scripts/gloam-lab/lab.mjs strip walk --take takes.json:easy          # the same figure with a recorded round in place of its own
node scripts/gloam-lab/lab.mjs pick pick.json --out pick.html             # a page to choose a walk on, one file, for a phone too
node scripts/gloam-lab/lab.mjs turn hart rocks:1 --out <dir>              # a model from all round
node scripts/gloam-lab/lab.mjs turn hart:worn hart:doe:0.6 pod             # a friend's hart in what it wears, one without a crown in wool of another hue, the pod one carries
node scripts/gloam-lab/lab.mjs strip hart:flee:worn --from back            # and that at a gallop: do the thighs come through the blanket?
```

- `cases.ts`: what the players do. A complaint about a movement starts as a case here, as near to what they did as it gets.
- `beasts.ts`: the same for a hart, as `hart:walk`, `hart:bolts` and so on, in `strip` and `film`; as `rider:walk`, `rider:leap` or `rider:mounts` with somebody on its back.
- `measure.ts`: what the eye trips over, in numbers. `out`: how far a foot is sideways from under its own hip; `cross`:
  how far over the middle (below zero: on its own side); `skate`: how fast a foot slides that should stand.
- `take.py` makes one round of steps out of a recording, and `bake.py` turns two of them into `src/core/gloamwalk.ts`, which the gait
  plays. Watch the recording on the figure first (`--take`, `pick`): that is what was chosen, and the gait has to look like it.
- `hunt.ts`: the cases run on even ground and measure feet. The worst was neither: a knee that sprang 40 cm aside within one
  picture, on a slope. So `hunt` lets players at random (`chance.ts`, the same for a seed) run about on the real island and
  lists the moments in which a knee or a foot went sideways the quickest. Look at the first few: what is left of them should
  be sharp turns. (`--against` works only from the commit on that has `kneeOf`.)
- `--against <commit>` runs the same with the code of that commit: in a film it is on the left, in a strip below.
  (A strip or a film needs one that has `client/gloamrig.ts`: before it a figure was hung into the scene another way.)
- `--from` back, side, front, low, top, or game, which is the player's camera. `--cloak off` shows the knees.
  `--slow 2` is half speed. `--fps` in `numbers` is the game's picture rate: try 20 and 144 as well.

Order of work that held: numbers and the hunt, then a strip without the cloak, then a film from `game`, then somebody else looks at the
film. No model here plays a video: they see single pictures of it, so say what to look at and when.
