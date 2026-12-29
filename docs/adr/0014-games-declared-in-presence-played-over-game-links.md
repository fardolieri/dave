---
status: accepted
date: 2026-11-21
---

# Games declared in presence, played over game links

The owner wants little multiplayer games friends start from within a call in one click (2026-11-21): this one first,
more later. A game moves many times a second, which the Room must not carry: every frame through it would cost the free
plan's requests (each run of the browser suite costs some 7,000 of them already, ticket 89) and keep the Durable Object
awake. So a game has two halves, as a watch party (ADR 0012) and a file (ADR 0006) have.

**Who plays which game** travels in presence, as a watch party does: each player declares the game they are in
(`src/core/game.ts`: which one, an id chosen by whoever started it, when by the Room's clock), sealed with the room's
text key under the domain `dave game v1` (`sealGame`), as a `game` field of their presence entry (`{ t: 'game', sealed }`).
The server learns that a friend plays, not what; a game it does not know is a field like any other, so a new game needs
no change to the Room. Leaving the call, or the socket, ends the declaration with the friend's place in the call. The
call's game of each kind is the one most players declare of it, then the one started first, then the smaller id, and
whoever is in another of that kind moves over (games of different kinds go on side by side, see Consequences): two friends who start one at the same moment end up in the same game, and a friend whose socket was away a
while, back with a game that ended meanwhile, moves over to the one the others started since (unless as many play it),
instead of pulling them back into theirs. The game ends when nobody declares it.

**Everything that moves** goes over **game links** (`src/client/gamelinks.ts`): a data-only RTCPeerConnection between
every two players, opened by the one with the smaller key, signaled through the Room as a file link's `link` frames are,
each description's DTLS fingerprints signed by the identity key (ADR 0004). A game link's name is `game-<id>`, which no
file link's (hex) ever is, so the Room and old apps need nothing new; an app answers a game link only for the game it
plays. Its channel is unordered and sends nothing twice: a ball's place a moment old is worth nothing once a newer one is
on its way. Its ICE servers are the file links' (`linkice`), with TURN even while files keep off the relay
(client/relay.ts): a game sends a few kilobytes a second.

**Bonk** (`src/core/bonk.ts`, `src/client/bonk.ts`, three.js) is the first game. Every app moves its own ball and no
other, and sends where it is twenty times a second. A bonk is worked out by the app whose ball runs into the other: it
bounces its own ball off and sends the other ball its knock (`HitFrame`), which that ball's app adds to it. Both apps may
work out the same bonk, from where each sees the other; the first taken counts, and another between the same two is not
taken for a quarter of a second. The rounds are run by a leader, the player who knows the newest round, then the
smallest key: one who just came in leads nobody until the round reaches them, so they cannot start it over. The leader's
frames are ordered by its clock, so a leader who reloads is followed again at once; a player who comes back during a
round watches it, and counts as fallen in it. A player not
heard from for 2.5 s is out of the leader's count (a hidden tab, a link gone), and the floe shrinks to nothing at last,
so every round ends.

three.js is most of 600 kB: it is loaded only once a friend plays (a chunk of its own, `bonk-*.js`), and the service
worker keeps it with the rest of the build, so a tab left open across a deploy still finds the chunk of its own version.

## Consequences

- A friend's app is trusted with its own ball: a changed app could cheat. Friends only, and nothing is at stake.
- A browser without WebGL 2 plays all the same, blind, and the game says so. Headless Firefox without a GPU gives none
  (this dev box, 2026-11-21): the browser suite plays there blind, and draws in Chromium.
- More games add a name to `GAME_NAMES`, a module like client/bonk.ts, a cover (client/covers) and an entry in client/Game.tsx; the declaration,
  the links and the Room stay as they are. An app that does not know a game does not show it. **Splotch** came second
  (2026-11-21): the rounds and their leader moved to `src/core/rounds.ts`, and what games draw alike to
  `src/client/gamekit.ts`. Every app paints its board from what it hears, so two boards may differ by a tile where two
  blobs crossed at once; the leader's board counts, and its count goes out with the round's end (`RoundFrame.sc`). A
  friend whose app knew only Bonk saw no Splotch, until it updated. **Skid**, a kart race, came third (2026-11-22): each
  app drives its own kart and counts its own laps and finish, which its frames carry; the leader ends the race once
  everyone in it has finished, or a while after the first did, and sends the times with its end. Item boxes are each
  app's own; an oil slick goes out in its dropper's frames, and each app spins its own kart on it. Skid was taken out
  the same day, not ready to play (ticket 04); an app that still knows it can start one that updated apps do not show. **Clink** took
  Splotch's place (2026-11-22). Its towers are no one app's: the leader picks a seed for each match (and for practice
  while waiting) and sends it with the round, and from the seed and the round's start every app works out every climb
  alike, which coin topples it, which are golden, how each sits, when each lands (`scriptOf`, `climbsTo`). Nothing about
  a tower goes over the wire, so no change of leader, lost frame or hidden tab can stall a tower or take back a coin:
  a first design, the leader landing coins and sending them, lost them in two reviews' worth of ways. The leader runs
  only the rounds, as in Bonk, and ends a match when its last climb is over; who leads goes by the newest
  round, then the furthest phase of it, and an app back from a gap follows a moment before leading, so a friend who
  missed a match's end does not end it again. Every player's chips, stake and grab are their own app's, sent in their
  frames, a grab judged by the coins that app has seen land; a friend not heard from but whose link is still open (a
  phone put down) stays in the match, counted by the chips they kept off the tower. A friend's app could read the
  coming coins from its own memory: friends only, as above. What one app does at the table is core/clinktable.ts,
  runtime-neutral and tested several at once over a pretend network (test/clinktable.test.ts). Its balance is checked
  by simulation: bots of several kinds play thousands of matches with the game's own rules, and the matches must land
  in bands for skill, drama (Browne's lead changes and comebacks), pacing and growth (`test/fun.ts`,
  `test/clink.fun.test.ts`), a kit the next game can use too. A friend whose app still knows Splotch can start one that
  updated apps do not show, as above. A renderer without a GPU, or one that turns out slow, draws Clink plainly (no
  reflections or shadows, fewer pixels and frames).
- **Puff Puff Pow** came fourth (2026-12-09, ticket 109): a beat 'em up in the manner of the arcade brawlers, played
  together, alone too. Each app moves its own fighter and its shots, and works out what they hit as it sees the foes;
  its hits go to the leader in its frames, each with an id of its own and repeated for 600 ms, since the channel may
  drop any frame and a hit lost is damage lost. The leader runs the round and the world (core/brawl.ts, `stepWorld`):
  the foes, what lies on the ground, the foes' shots, the arenas and the boss, sent ten times a second; a foe's blow goes
  out in it for 600 ms, and each app judges whether it hit its own fighter, once. A friend who comes in during a round
  says it knows only the round before until the leader's first world frame reaches it, and for 2.5 s after, while its
  links to the others open, so it never leads a round it would start over from its first arena or run without some of
  the players. An app back from a gap of more than 2.5 s (a phone put away) says so too, and runs nothing for as long,
  so a round that went on under another leader is not taken back to where it stood. A leader in a background tab steps
  about once a second; its world goes out every quarter of a second of each step, so no foe's blow is gone unsent. An item picked up is the picker's at once and gone from the ground once the
  leader hears; two who pick the same at once both have it. A follower keeps every hit and pick-up it hears until a
  world frame that came well after it, so a leader that leaves (noticed only some 2.5 s on) loses none of them: the new
  leader applies those after the newest of each player's the old leader's world frame says it had applied, so a handover
  with the old leader still there counts none twice. What the world frame does not carry starts over at a new leader:
  a foe's daze and timers, and the fall of one sent through a portal. How long a stage takes is checked by bots, as Clink's balance
  is (test/brawlsim.ts). It draws in a 2D canvas, not three.js: its chunk is its own and small.
- **Games side by side** (2026-11-22): the owner wanted more than one game going at once. The call has one game of each
  kind (`currents`), each with its tile, and a friend joins any of them, which takes them out of the one they played: a
  player still declares one game, so presence, the links and the Room stay as they were. What is said above of moving
  over holds within a kind: of two Bonks the friends still end up in one, and a friend back from a gap with a Bonk that
  ended meanwhile moves over only to a Bonk started since; with none, theirs goes on beside the others' games. The tiles
  keep the order the games are named in, so a tile played in does not move as others come and go. An app from before this picks one game of all the call's, whatever its kind, so until
  it updates it shows only that one, can start none beside it, and a friend whose old app plays a game that another
  overtakes in players is moved over into that one.

## Considered options

- Frames through the Room, as signals go: no peer connection to set up, but every frame a request on the free plan, and a
  Durable Object kept awake for as long as anyone plays.
- A data channel on the call's peer connections: they are negotiated once, with fixed transceivers (ADR 0001); a channel
  would mean renegotiating every connection, mid-call, for apps that may not know it.
- One app running the whole game and the others sending only their keys: one place for every bonk, but every friend's
  own ball a round trip late, and the game gone when that friend leaves.
- The game's state in the Room's storage: the Room keeps no state of its own outside the sockets' attachments.

## HAUL (2026-12-15)

HAUL has no leader. The game's start and the Room's clock give every boat the same tides. A friend can fish alone.
For a shared catch, each player counts their own pulls. Everyone sends the highest count heard for each player this
tide four times a second. Losing a frame, hearing it twice, or losing a friend after their pull came through cannot
take the crew backwards. A partition that lasts past the next tide can cost a friend the catch. As in Bonk the
players trust each other.

The boat, logbook and the last 64 tides paid live under a new key in this browser. A friend's displayed catch can go
in my logbook as a gift, with no sale or record for me. Nets earn for up to two hours away by this device's clock,
settled when the game next runs. No game state or timer on the server.

**A voyage a day (2026-12-23).** Once somebody had every boat there was nothing left to come back for. So the climb from
the dinghy to the last boat now takes a day's sitting (about half an hour) and starts over with the next day, and what a
skipper has found, earned or worn stays. The day's weather, notices and the cards a skipper is dealt all follow from the
day's number (`src/core/haulday.ts`): friends sail the same day with no message and no server. What each has hauled goes
along with the boat, and a browser remembers the friends it met that day. The day turns for a skipper when they open the
game or set sail for it, never in the middle of a catch. As with everything else in HAUL, a player who sets their clock
forward fools only themselves.

The skipper lives under a third key, `haulSkipper`. It is made once out of the one before, `haulExpedition`: logbook, rank,
gifts and beta star come along, the biggest boat sailed brings its outfit and a shell for each step to it, and the boat,
the gear and the coins stay behind. Nothing writes to the old key any more, so a rollback finds the old boat in it.

**Fireworks (2026-12-23).** What a skipper has done used to be a banner on their own screen and nothing on anyone else's.
Now it is a show over everyone's harbour. The boat sends when it starts, on the Room's clock, and what it is for, for as
long as it lasts; every rocket of it follows from those two (`src/core/haulshow.ts`). A friend who comes in halfway sees the
second half, as long as the skipper it is for is still there to send it, one whose link drops misses nothing, and an old app
sees none of it. Rockets open on a beat of the Room's clock, about three to a second, and never two on the same one, however
many shows are on at once; the lightning of a boss stays out of the sky meanwhile: more than three flashes in a second are a
danger to some who watch. Whether a rocket flies hangs on its own beat alone. An earlier version left out whatever opened
too soon after the rocket before, and with three shows at once the end of one could change every rocket after it.

**The derby (2026-12-23).** Friends had a board of the day's hauls to compare, but nothing to win from each other there and
then. For just under a minute in every five they now fish for points. When it is follows from the Room's clock, and each
boat sends its own points and when the last came aboard, so every app sorts the same standings and works out the same winner
while the links hold, with nobody running it (`src/core/haulderby.ts`). Two who lose each other in the last seconds can each
win. Points go by how rare a catch is and not by its water, or whoever had the biggest boat would always win. The winner is
settled two seconds after the end, when the last catches have reached everyone, and stays it until the next derby: whoever
leaves before the end is out, whoever leaves after it is not, though the cup needs them to stay those two seconds. Each
browser counts its own cups under a key of its own, `haulCups`, so a rollback leaves them alone.

**Drifters (2026-12-23).** Everything in the harbour had a use. Drifters have none: somebody silly floats by, and whoever
pokes them gets something daft on their penguin's head (`src/core/hauldrift.ts`). Who comes when follows from the Room's
clock, in the quiet water before a wreck and clear of the derby. A boat sends what its skipper has on their head and when the
last of it was tossed, and every app draws the flight, the pile and its fall from those two. Nothing of it is saved: it is
gone when the game is closed. The drifter can be poked through a button the page lays over it, so a key or a screen reader
finds it too, and it is away while a fish is on the line, as a tap anywhere is the reel's then.

**The Emperor (2026-12-24).** Every fourth visit is no drifter but the Emperor (`src/core/haulemperor.ts`): the time is taken
from the drifters, so nothing else had to move, and he too is bowed to through the button the page lays over him. A bow is a
golden cast owed, as for a run, but one that a lost fish does not take away. A boat sends when its skipper first bowed on this
visit and when last. Every app finds the second friend's first bow in those and has him bow back 1.3 s after it, by when it has
reached everybody, and holds on to that whoever leaves. Two are enough, not all: whoever is diving or away would keep the
others from it. Nothing of it is saved but the coins: whoever reloads the page while he is there can be blessed and paid once
more. An app from before him has a drifter pass at that time, and the drifters after it in another order, until it is
reloaded.

**The shark (2026-12-24).** Another visit in four is the shark's (`src/core/haulshark.ts`). Which of its eight teeth is sore comes
out of the Room's start and the number of the visit, so every app knows it and nobody has to be asked. A boat sends every tooth it
knows to be pulled on this visit, by whom and when, and not its own alone, so that whoever comes later has the same mouth before
them after a friend has left. Every app puts them together in the order of the Room's clock: of two who pulled the same tooth
the first has it, and nothing after the sore one counts. A tooth takes 0.6 s to come out, by when word of it has reached
everybody, and only then does anybody see what it was. Coins are paid once, a second after it has ended or 25 s into the visit, so
that a friend's late word still counts. Until then they are at stake, and whoever closes the game finds them again when they come
back. Whoever reloads the page has lost them, as friends pass their pulls back to them but nothing says whether those were paid. They
can pull what is left. Somebody who reads the code can work out the sore tooth. They would only cheat their friends.

**The golden rod (2026-12-24).** One visit in eight, taken from the drifters again, brings a stone with a golden rod stuck in it
(`src/core/haulstone.ts`): first in the sixth minute of a game and then every twenty. Everybody tugs at it through a button laid over its
handle, and their skipper leaps over to the stone for that. When it comes loose, seven to sixteen seconds into the visit, is worked out by every app from the
start of the game and the number of the visit, as the shark's sore tooth is. So nobody has to count tugs, which friends would never
agree on, and a crowd does not get it out any sooner than one alone. The first tug that began after that moment has it. A
boat sends its skipper's last tug, for the others to see, and the tug that got the rod out as far as its app knows, whoever's that
was. Of two the earlier one counts, and of two at the same moment the one whose name sorts first. A tug takes 0.8 s before
anybody is told, time enough for an earlier one to come in. From then on the rod is theirs for a minute by the room's clock: each of
their casts is golden, on top of the golden casts they are owed, which are kept for later. Nothing is stored. A friend who
comes later, and the chosen one after a reload, hear of it from the others. An app from before it has a drifter pass at that time.

**The Christmas tree (2026-12-24).** By the voyage's day it is Christmas from the first of December to the sixth of January, and then
it snows and a tree floats in the harbour (`src/core/haultree.ts`). A fish that somebody lands sets off for it a second and a half
later and hangs there. Every boat sends the whole tree as its app knows it: since when it is this one, and up to twelve
fish, each with whose it is, when it set off and its species, some 400 characters. Friends' fish are put together, and in the order in
which they set off the first twelve count. That second and a half is there so that all of them know the same twelve
before the last one arrives, as the moment in which the tree is lit follows from it. It is lit for 45 seconds by the
room's clock, and the next one, which begins right then, is bare. A present is each app's own business: whoever has a fish on
the tree is paid two common fish of their water for each, once, whether they open it, let it open by itself or leave the game before that. A
boat sends when its skipper last got one, and they are drawn as Santa Claus for five minutes from then on, whatever outfit they chose. Nothing is
stored. The browser tests sail on a day of the summer, but for those about the tree. An app from before it has no tree and passes none
on.

**The fishnado (2026-12-23).** Now and then a twister full of fish crosses the harbour (`src/core/haulnado.ts`), at the same
moment and with the same fish in the same places for everyone, by the Room's clock: nothing about it is sent. Everybody
grabs their own fish out of it, so a friend's quick hands take nothing away, and what they bring are coins and nothing else.
For its twenty seconds the big button grabs instead of casting, which a key and an app without the 3D view can do as well,
and a finger takes whatever it goes over. A fish that was on the line already keeps every tap. All of it together is worth
between one and three won derbies.

**The chick (2026-12-23).** Every boat tows an egg in a swim ring. The third catch hatches it, every one after that is a bite
for it, and it can be petted (`src/core/haulchick.ts`). It earns nothing. A boat sends two numbers, how many catches it was
there for and when it was last petted by the Room's clock, and every app draws its age, its hops, its hearts and its nap at
night from those. The first is kept under a key of its own, `haulChick`, and outlives the day, so it is there again tomorrow.
Everybody starts with an egg, whatever they have caught before. Petting is a button laid over it, as for the drifters.

**The crate (2026-12-23).** Between two casts there was nothing to decide. Now every fish landed also goes into a crate of
five (`src/core/haulcrate.ts`), and sold together, fish of a kind pay again: a tenth of what they were worth for a pair, two
fifths for three, all of it for four and two and a half times for five. A golden fish matches anything, at its plain price.
Before the next cast its skipper can throw some back, sell at once, or let it ride: a crate still full as the line goes out is
sold, and a fish that is lost takes the crate with it, wherever it ends a run. By simulation, whoever ignores it earns a fifth
more, and whoever fishes for matches up to three quarters more, or much less than that with a line that often snaps. It is
the skipper's own affair, so nothing of it is sent, and it lasts as long as the game is open: leaving sells it. The slots show
the scene's own models, drawn once each by its renderer.

**The paint (2026-12-23).** Every catch leaves a blob of paint, one of six colours at random, and only the latest is kept. A
drop of it floats over every boat that has not got the colour (`src/core/haulpaint.ts`); tapped, it flies there. Each colour
has its own place on a hull, so a gap shows what is missing. The thrower sends at whom, which colour and when. The boat that
was hit adds it to its own coat and sends that, so there is one truth about each boat, whoever joins later sees it too, and
two friends throwing the same colour do no harm. A rainbow follows from the coat and the Room's clock alone: forty seconds
from the sixth colour on, in which no paint can be thrown, then its owner's boat starts clean. It earns nothing: an earlier
draft had golden fish bite more often under it, which nobody would have noticed and four friends could have kept up for good.
A boat of an older app sends no coat, so nothing can be thrown at it. Nothing is kept: paint lasts as long as the game is
open.

**The tune (2026-12-24).** Every water has an old song everybody knows (`src/core/haultune.ts`), and at Christmas they all have
the same one. A good pull on a fish plays its next note, a perfect pull the next two; bosses and the salvage line keep the
sounds they had. For every few notes one more fish puts its head out of the water behind the boats, and with the next catch
after fifty notes they stand up and sing the whole song, some ten seconds of it. The skipper sends which song and when it
starts, two and a half seconds ahead, and every app sings and draws it from that and the Room's clock. Of two choirs called up
at once the earlier one sings and the other never does, on every screen alike, and everybody's count starts over with it: so
four friends hear one every few minutes, not four. Each app sets the notes less than half a second ahead on its own audio
clock, softer than a cue since friends may be talking, and leaves them out under water and behind a page. Nothing is recorded or
downloaded: the voices are two short samples made like the other sounds, played faster or slower. It earns nothing, and
nothing of it is kept.

**The rescue (2026-12-24).** Every four or five minutes (since the bomb, below, turn about with that) a cast brings no fish but an octopus, which grabs the chick of whoever
cast (`src/core/haulhero.ts`). While it holds on, sixteen seconds at most, the button and every tap of whoever has no line out
are whacks, as they are grabs in a fishnado. Everybody sends their own number of whacks for that chick, so a frame that is lost or
heard twice changes nothing, and the boat whose chick it is adds them up. At ten it says when the octopus lets go, a quarter of
a second ahead, and who hit it most; that skipper flies the chick home on every screen, by the Room's clock. Nobody has to come,
and nobody loses anything: a bored octopus puts the chick back. All who helped are paid ten common fish of their own water and
wear a cape for four minutes, which each of them sends as the moment it began. Everybody waits anew after each octopus, so
four friends do not see four times as many. An egg is left alone, and none comes while a choir, fireworks, a derby, a wreck or a
fishnado has the harbour, nor with a guardian or a Titan at stake. Whoever is still whacking as it lets go casts no line by it. Nothing is kept but the coins.

**The beach ball (2026-12-24).** A beach ball floats in the harbour, and whoever taps it serves it; from then on anybody may hit
it on its way down, but not on its way up (`src/core/haulball.ts`). A hit says all there is to know: when it was, how many there
were in this volley, and from where across the picture and how high up. Every app works out the same flight from that by the
Room's clock, and each fits it into its own picture, so it can be reached on a phone and on a wide screen alike. Nobody is in
charge of it: every boat sends the ball its app knows of, and of two balls everybody follows the one in the longer volley, or
that was hit first. So a volley outlives whoever began it, and somebody who has only just come and serves does not end one. It
comes back faster with every hit and turns into something else a few times on the way. From five hits on it pays, once it
falls, everybody who had a part in it: a common fish of their own water for every ten hits, far less than fishing does. While somebody is at it a tap
that misses the ball casts no line, and no choir and no octopus comes. The longest volley is kept in the browser under a key of
its own, `haulVolley`, which starts at none for everybody.

**The gnome (2026-12-24).** A garden gnome stows away by one of the boats (`src/core/haulgnome.ts`): on a raft in front of one's own,
and on top of the name over a friend's, as in the water he would be behind the nearer boats. Two things about him are kept apart.
Whose boat he is at is the same for everybody: every boat sends who was last given him and when, the latest wins, and until
somebody taps him, or once whoever had him has left, it is the first of those there by their keys. What he is up to belongs to
each app alone and is never sent. It changes only while nobody looks (a fish on the line, a page, a dive, a hidden tab) and as he
comes down from a flight (with motion reduced there is none, and he is there at once), so friends see him do different things and have that to argue about. What comes next is built ahead,
part by part, and until it is he stays as he is. He earns nothing and nothing is kept. Without a scene he is not there.

**The bomb (2026-12-24).** Every two or three minutes a cast now brings no fish but, turn about, an octopus or a bomb with its fuse
lit (`src/core/haulbomb.ts`), so each comes about as often as the octopus did. It is hot potato: whoever has the bomb throws it to
somebody who is not diving, and only straight back if there are two of them. The fuse burns for eight to fifteen seconds. Every app
works that out from the moment it was lit, so all bombs go off everywhere at once, and nothing on the screen says how long is left;
it ticks faster by how long it has burnt. The bomb is passed on like the ball: of two the one lit first is followed, and of that
the latest throw. When the fuse is out nothing happens for half a second, so that a throw at the last moment has reached everybody
before it goes off. Then everybody but whoever has it is paid three to fifteen common fish of their own water, by how long it
burnt, and that one is black for three minutes, which they send as the moment it began. They lose nothing. With nobody to
throw it to it goes overboard and off, and pays for as long as it was held: whoever holds it too long has the soot and no fish.
It comes when an octopus could, a skipper with an egg included, and no choir, octopus or cocoa comes meanwhile. A press
of the button when the fuse is already out does nothing, rather than cast a line. While a fish
fights only a tap on the bomb itself throws it. Nothing is kept but the coins.

**The shove (2026-12-24).** A skipper can swim over to a friend and push them into the sea (`src/core/haulshove.ts`). Whom is up to chance,
one tap has to do. Their boat sends whom they went for and when, and everything that is seen of it follows from that: a good four
seconds on the way, the shove, the way back. The friend's boat sends whom they spotted, and when that was. That only counts until a third of a
second before the shove, so that it has reached everybody by then, and whoever set off is paid (two common fish of their water) only
once it would have. Spotting somebody pays three. Whoever goes in keeps their line, their fish and their crate: this
is seen and heard and nothing else. The same skipper can do it again after 50 seconds, and nobody is picked twice
within 20. The snorkel can be tapped with a fish on the line, unlike everything else in the harbour. For whoever is alone and fishing there is a
stranger who comes every two or three minutes, which is never sent. Nothing is kept but the coins. An app from before it neither shows
nor spots anybody, so friends push it in unseen.

**Lamps and mist (2026-12-24).** The harbour's day of 260 s already said when it is night (`sunAt`). From dusk to sunrise, and in
a storm, every boat now has its lamp lit and light behind its windows (`src/client/haullamps.ts`: whatever is glass in the boat's
model, drawn once more in front of itself), the lamps lie on the water in the sea's own shader, and the lighthouse of the first
waters shines. Late in the night a mist comes up and the morning sun burns it off (`mistAt`). All of it comes from the Room's
clock and the boats everybody sees anyway, so no frame says anything about it and nothing is kept. Only the first three boats
light what is around them (one without a GPU), since every such light makes every model in the picture dearer to draw.

**Without a GPU (2026-12-24).** A browser that draws WebGL on the processor needed about a second of its time for one picture of
the harbour, and two pictures a second were asked of it: with two such windows on one machine, as in our tests, nothing was left
for a tap. There the scene now has no smooth edges, which was half of that, and rests after each picture half as long again as the
picture took, a second and a half at most (`src/client/haulpace.ts`). With a GPU nothing is different.

**The nap (2026-12-24).** A skipper who has not touched the game for 45 seconds, and by then has had their cocoa for a while, falls asleep on
a flamingo (`src/core/haulnap.ts`), unless something is going on in the harbour, a wreck or a lit Christmas tree included. Time
behind a page of the game or on another tab does not count. Their boat sends since when, and nothing else: where everybody floats
and when a fish jumps aboard follows from that. A cover over the whole game takes the first tap, so that nobody hits a control they
cannot see, and stays for another 0.7 seconds, so that one tap too many does nothing either. The bored fish are worth one common
fish of the water every 18 seconds, a good deal less than fishing for them, and only while the game is in sight. Nobody can push a
napping skipper into the sea, the stranger neither, or throw them the bomb. An app from before this can, and that wakes
them. The music box plays the tune of the water once and then leaves the sea alone, as friends may be talking.

**The film (2026-12-24).** The camera has always stood in one place. Now it leaves that for three shots (`src/core/haulfilm.ts`): the first
time that HAUL is opened after the page was loaded, while a boss is on my line, and as a catch comes in that is golden, legendary or a
boss, or that brings a new rank. A shot is a place, what it looks at and how much that counts, and whatever ends when, the
camera goes over to the next one within half a second and never jumps. Nothing of it is sent: every screen has its own. The first shot
lasts 4.6 seconds and has the harbour to itself, without names, so there is a cover over it as over a nap. One tap or key ends it, and so
does a friend who comes to push me into the sea. What the nets brought and the page of a new day wait for its end. In the other two
every control stays where it is, over the bars. There is no film for whoever wants less motion, and none without a GPU, where two
pictures a second would make a slide show of it.

**The big wave (2026-12-24).** The water lay flat whatever happened on it. Now a wave comes in from the horizon in most hundreds of seconds, after
the wreck and before the next visitor (`src/core/haulwave.ts`). When follows from the Room's clock, as with everything the harbour does by
itself, so nobody sends it; there is none with a derby or a fishnado. How high the water stands is one formula, once in the sea's shader and once
for whatever floats: the scene is drawn up flat as before, and right before the picture everything that is not land is lifted by as much as the
water is higher where it is. Whatever is tapped in the picture is asked for its place with the wave under it. For three seconds the big button is
for a leap, a line that is out waits with its fish, and a ring that closes in on the button says when, as does the picture and a sound that
breaks with the wave. A leap is judged on the leaper's own screen and told to the others with when and how it went, for six seconds. A good one
is worth 1 or 2.5 common fish of the water, and half as much again for every friend off the same wave: less than a cast brings in that time.
For whoever wants less motion it is a low swell that leaves the camera where it is.

**The ghost (2026-12-24).** Late in the night, while the mist is up, a ghost creeps up behind a skipper for twelve seconds (`src/core/haulghost.ts`).
Every other screen shows it and the skipper's own does not, so what has to go from one friend to the other goes through the call: the game
leaves that to them on purpose. Each boat has one of its own, a night at most and only when nothing else is going on, and says in its frame since
when it has been there and when its skipper looked round. Everything else follows from that and the Room's clock. The skipper's own page knows of
it and only does not say so. Alone, the lamp that burns low, a shiver and a whisper have to do. Whoever looks round gets 2 to 6 common fish of the water, the more the sooner, and every friend who is there one.
A look round for nothing puts it off for a while if it was about to come, so looking all the time never meets it, and never brings it sooner. Whoever is caught loses nothing. For whoever wants less
motion it does not rush at the picture. An app from before this shows none of it.
