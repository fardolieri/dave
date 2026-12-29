# 109 · Puff Puff Pow: a beat 'em up for the call, nine smoking fighters, weapons from the sky, a boss a stage

Status: live since 2026-12-10 (#241)
Raised by: a friend of the owner's, through the owner, 2026-12-09 ("Erstelle ein Spiel für Dave im Stil von Little
Fighter 2, wo man sich von links nach rechts durch die Level kloppt. Neun spielbare Charaktere … alle mit Rauchwaren
u./o. Cannabis assoziiert … jede Runde ca. 3–4 Minuten, mit einem Bosskampf … erst wenn man z.B. fünf Gegner besiegt
hat, erscheint ein Pfeil … insofern alle Spieler mitgehen … Waffen, die ins Level reinfallen … Cartoonstil … Smartphone
und Desktop, wie Bonk.")

**What was built:** Puff Puff Pow (core/brawl.ts, client/brawl.ts, client/brawlart.ts), a fourth game in the call's
buttons. Our own game in that genre, not a copy of one: its own fighters, foes, stages and look.
- Nine fighters, each with stats and a special that costs puff (a bar that fills by itself): Packo, a pack of
  cigarettes (Chain Smoke, three lit cigarettes in a fan); Bongzilla, a bong (Bubble Quake, a shockwave all round);
  Flint, a lighter (Flame Jet); Jay Doobie, a joint (Hotbox, a cloud that dazes); Grindy, a grinder (Grind Spin, a
  shredding dash); Ashley, an ashtray (Butt Stomp, a leap and a landing); Professor Pipe (Smoke Ring, through every foe);
  Sultan Shisha, a hookah (Hose Whirl, all round, and heals friends near); Cloud Chad, a vape pen (Cloud Hop, behind the
  nearest foe and a stab in the back).
- Punches in a combo of three (the third knocks down; Hit held keeps hitting), a jump and a jump kick, three lives a
  round. Every hit landed fills a little puff. A foe knocked into the air takes two more hits on its way down, so friends
  can keep it up there. Down for good, a fighter is back for the next arena with one life and half their health, and
  meanwhile watches the friends still fighting. A friend who opens the game during a round jumps in with three lives, as
  at an arcade; one who closes it and comes back in the same round does too (nothing of a fighter is kept): left so.
- Three stages, a round each, the next once one is cleared (a stage lost is played again; after all three, a big
  finish and the first again): The Smoking Corner (a schoolyard), Downtown After Dark, The Fresh Air Clinic. Foes
  who hate smoke: Fitness Freaks, Nicotine Patches, Smoke Detectors that fly and beep, Fire Extinguishers that spray; and one of each
  stage's own: Hall Monitors with a whistle in the schoolyard, the Neighbourhood Watch with a torch downtown, Air
  Purifiers at the clinic.
  Bosses: Janitor Moppins (a mop sweep along the floor, which a jump clears), Officer Buzzkill (a fan of foam), Dr. Lung
  (a gust that blows everyone back). Where a boss's own move lands is marked red on the ground while it winds up, and at
  half its health a boss is furious: quicker, and its own move more often. Foes close in from both sides and keep
  apart, not one on top of another.
- Four arenas a stage: so many foes down (8, 9, 11, three more for each friend more) and an arrow shows on the right;
  the next arena comes once everyone still standing is at it, and the arrow's label names who it waits for. Someone who
  does not come (gone from the keyboard, the game left open) holds the rest up 25 s, counted down the last 15, and then
  everyone goes on. A friend off the screen has a mark at its edge. The fourth arena is the boss's.
- Weapons fall in every 13 to 22 s, more often the more play (two and a half times as often with four): a pistol, a rocket launcher, throwing stars, a portal gun (a foe hit drops out of the
  sky elsewhere, hard), a baseball bat, a lava lamp to throw, a leaf blower; and munchies that heal (foes drop them too).
  Hit over a weapon takes it: the same fills up, another is swapped for the one in hand once that is half used.
- On a phone: a stick where the left thumb goes down, buttons for hit, jump and special; held upright, they sit under the
  scene, not over it, and the nine to pick from are three rows of three, Start always in sight. On a desktop: arrows or WASD, J hit, K jump, L special.

**How it was checked:**
- test/brawl.test.ts: the moves, hits, specials (each of the nine hurts a foe), lives, the foes, the arenas (the next
  only once everyone standing is at the arrow), the boss, a lost round, the rounds, the frames. And whole rounds played
  by bots (test/brawlsim.ts), every stage and every fighter in turn (at the end: 2 to 4 bots 177 to 195 s at the median
  and all but one of 36 stages cleared; one alone 196 s and 12 of 18): a stage must take 150 to 230 s at the median for 2
  to 4 bots (240 alone), who line up and hit faster than friends do, so friends take three to four minutes; four in five
  must be cleared by a crowd, one in two by one alone; a crowd that does nothing must lose. Tuned there: once the foes'
  shots really hit (the first review found they never reached the leader's fighter), bosses and shooting foes hit
  softer, the bosses' helpers come less often, the frailer fighters got more to them, and one alone takes a third less
  from every blow (`harmOf`): one alone has nobody to cover them. Bots alone still clear some fighters' stages more often
  than others' (a bong or an ashtray 9 or 10 in 12, a pipe 5).
- A second opinion: Fable 5.2 rated the game against the brief, four times (7.5, 8.7, 9.3, 9.4), and what it asked for was built (the owner asked
  for at least 9.5 out of 10 from both). It gives the 9.5 once a playtest on a real phone, with friends, finds the touch
  feel, the fit on the screen, the round length, the crowds and the boss fair; nothing in the code was left on its list.
- e2e/brawl.spec.ts: two friends pick (one from the keyboard, whose keys still reach the game when the other starts it), one Start for both, a foe punched down, the arrow on both screens, the next arena
  only once both walk over, a pistol picked up and fired and seen in his hand, a special, the boss down and the stage
  cleared on both screens, back to picking, and the next round on the next stage; and on a phone (390 × 844, touch): picked and started by touch, the buttons
  under the scene, a jump, a punch, the stick.

**Not done:** tried on no real phone (rung 4 for the owner and his friend); sound is synth tones only (hits, shots, pick-ups, a KO, the boss's horn); the
picked fighter is not kept across reloads (nothing stored, so no stored state to migrate).
