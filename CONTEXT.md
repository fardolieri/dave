# Friends Chat

Shared spaces where small groups of friends text, talk, and share screens, with media flowing peer-to-peer and a small server only brokering connections.

## Language

**Room**:
One shared space, entered through its invite link. Has one text chat and at most one call. A browser can be in several rooms at once; one of them is on screen and at most one call is joined.
_Avoid_: Server (Discord sense), channel, lobby

**Room id**:
The room's name on the wire, derived from the shared secret by hashing. Knowing it gets nobody in.
_Avoid_: Room key, room token

**Auth key**:
What the server keeps of a room: a second hash of the shared secret, handed over by the first friend to enter. The challenge is keyed with it. Never the secret itself.
_Avoid_: Verifier (in UI copy; fine in code), password hash

**Text key**:
The key a room's texts are encrypted with, a third hash of the shared secret. Only friends have it; the server never does.
_Avoid_: Room key, chat password

**Sealed text**:
A text as it travels: encrypted with the text key and signed by its writer, so the server passes it on without being able to read or forge it.
_Avoid_: Encrypted message (in UI copy), ciphertext (fine in code)

**Kept history**:
What the server keeps of every room's sealed texts and file announcements, for friends who were away and for new devices: one window for all rooms, the oldest dropped first past 4 GB (ADR 0009). A browser asks it for what it missed each time it connects. It cannot read what it keeps.
_Avoid_: Backup, archive, cloud (in UI copy), mailbox

**Profile**:
The name and picture a friend shows, sealed with the room's text key and signed by their identity, so the server lists and passes on what it cannot read (ADR 0010). Each friend's app opens it.
_Avoid_: Account, user info

**Private text**:
A text to one friend, in our room of two, so that only the two of us can read it. Kept for the friend while they are away, like any text in a room (ADR 0011).
_Avoid_: DM, whisper, direct message (in UI copy)

**Private conversation**:
All private texts and files between me and one friend, apart from every room: our room of two. Opened by a click on the friend wherever they are listed (their face, their row under Online, in a call or under Direct messages), or from the sender button above the chat. Their profile heads it: name, fingerprint, since when this browser knows the key, and a nickname to give them.

**Room of two**:
The room a private conversation is in underneath: its secret derived by the two browsers alone from their private text keys, and entered under a key each makes for it, so the server cannot tell whose it is (ADR 0011). Not listed among the rooms.
_Avoid_: DM room, pair room (in UI copy)
_Avoid_: DM, thread (in UI copy), chat

**Notification**:
What a browser shows of a private conversation while dave is closed or out of sight: one for all of its unread texts (ADR 0017). Asked for once, set and muted behind the bell in the conversation's head.
_Avoid_: Push (in UI copy, but for the one question), alert

**Pass**:
What a friend's app is given to push to mine: my browser's push subscription, sealed so that only the Worker can use it and nobody can tell whose it is. One for each friend, none while notifications are off or that friend is muted (ADR 0017).
_Avoid_: Token, subscription (the browser's own, inside it)

**Hint**:
All that a push says: a time, sealed for the conversation. The service worker asks the conversation's Room for the rest (ADR 0017).
_Avoid_: Payload, preview

**Private text key**:
The second keypair of a browser, next to its identity, that its rooms of two are derived from. Published in presence, signed by the identity, so the server cannot slip in its own.
_Avoid_: Encryption key, DM key

**Attachment**:
A file sent into the chat: a picture, a GIF, a video or anything else. Its announcement travels like a sealed text, with a small preview; its bytes go from friend to friend and never through the server (ADR 0006).
_Avoid_: Upload, media, image (unless it is one)

**Reaction**:
An emoji a friend puts under a text or a file, several per friend if they like; a chip under the line counts who put it
there. Sealed like a text, and kept and synced like one; it names its line inside, so the server cannot tell which
(ADR 0015). Never news: no unread count, no chime.
_Avoid_: Like, emote, react (as a noun)

**Change**:
What the writer of a line makes of it later: an **edit**, which gives a text new words, or a **delete**, which takes a
text or a file away for everyone. Sealed like a text and taken only from the line's own writer; the newest one counts, and
a delete is final (ADR 0016). Never news.
_Avoid_: Revision, tombstone (fine in code), unsend, revoke

**Pull**:
Fetching an attachment's bytes from a friend who has them, over a file link. Pictures and videos up to 16 MB are pulled by themselves; anything else on a click. A running pull can be cancelled.
_Avoid_: Download (what the browser does with a pulled file), fetch, sync

**File link**:
A data-only connection between two friends, opened for a pull and closed after it. Visitors have them too. Not part of the call.
_Avoid_: Data channel (its transport, fine in code), peer connection, transfer

**Call**:
The live voice and screen session in the room. Exists while at least one participant is in it.
_Avoid_: Voice channel, session, meeting

**Rejoin**:
Re-entering the Call without a click because this browser was in it moments ago and the page has since reloaded, whatever caused the reload. Shares you were watching come back with it; your own share does not.
_Avoid_: Reconnect (reserved for the server socket), resume, restore, auto-join

**Participant**:
A friend currently in the call.
_Avoid_: Member, peer (reserve "peer" for the transport layer), user

**Visitor**:
A friend who has the page open but is not in the call. Visitors see presence and can read and write text.
_Avoid_: Lurker, spectator, viewer (reserve "viewer" for someone watching a share)

**Online**:
Everyone who is in no call, over all my rooms, me first: a row each on the desktop, a line of faces on a phone. Whoever joins a call moves from it into that call's room.
_Avoid_: Visitors (in UI copy), online list, counter

**Presence**:
The list of participants and visitors, published by the server and visible without joining the call.
_Avoid_: Roster, online list

**Share**:
One screen or window stream published by a participant. Several participants may share at once; each other participant chooses which shares to view.
_Avoid_: Screencast, stream (transport term)

**Still**:
A small picture of a share, made in its sharer's browser now and then and sent sealed to the participants, for the card of a share they are not watching. Kept nowhere.
_Avoid_: Thumbnail, preview (a pull request's copy of dave, and the small picture of an attachment)

**Viewer**:
A participant who has chosen to watch a particular share. A share has zero or more viewers; a participant may view several shares.
_Avoid_: Subscriber, watcher, spectator

**Watch party**:
A YouTube video of the room's chat that participants watch together, in step, each in YouTube's player of their own. Anyone in it plays, pauses, seeks or puts another card of the chat on, for everyone in it. It shows beside the shares while anyone is in it; one at a time per call.
_Avoid_: Watch together (the button's words, fine in UI copy), stream, share (a share is a screen)

**Queue** (of a watch party):
What plays next in a watch party, in order: cards of the chat its friends lined up with Add to queue. When the video ends, the first plays. Part of the party's state, and gone with it.
_Avoid_: Playlist (YouTube's, made elsewhere)

**Game**:
A little game the participants of a call play together, picked from the covers behind **Games** in the call, beside the shares while anyone plays it. Games of different kinds go on side by side in a call, one of each kind at a time; a participant plays one at a time. Who plays it travels sealed in presence; everything that moves in it goes from player to player over game links, never through the server (ADR 0014). Bonk is the first.
_Avoid_: Match, session, lobby, minigame (in UI copy)

**Game link**:
A data-only connection between two players of a call's game, open while both play it. Like a file link, not part of the call.
_Avoid_: Data channel (its transport, fine in code), game connection

**Bonk**:
The first game: every player is a ball with their face on it, on an ice floe in the sea. Roll, dash, bonk the others into the water; the floe shrinks while a round plays, and the last one on it wins the round.


**Clink**:
A game of chance and nerve: a tower of coins in the middle of the table, everyone's stake on it. Coin by coin it grows, and with it what a stake pays; any coin may topple it, the next one's odds shown to all. Grab before it falls and the stake comes back multiplied; ride it down and it is gone. Golden coins pay the pot to everyone still on. Between climbs, winnings buy things that make the next climbs pay (a piggy bank, a lucky charm, a safety net, a magnet). A match is ten climbs; most chips at the end wins it. Replaced Splotch, the second game, which the owner did not take to (2026-11-22). Skid, a kart race, came third and was taken out the same day, not ready to play.
_Avoid_: Casino, bet (UI copy says stake), crash game

**Puff Puff Pow**:
The fourth game, a beat 'em up: everyone picks one of nine fighters, all of them smoking goods with fists (a pack of
cigarettes, a bong, a lighter, a joint, a grinder, an ashtray, a pipe, a hookah, a vape pen), each with a special, and
the friends fight their way from left to right through a stage's arenas, foes coming in from the sides and weapons
falling from the sky. Enough foes down and an arrow shows; once everyone still standing walks to it, the next arena
comes. The last arena holds the stage's boss. A round is one stage, three to four minutes; alone works too, and a friend
who comes in during one jumps in.
_Avoid_: Level (in UI copy, a stage or an arena), enemy (UI copy says foe)

**Arena** (in Puff Puff Pow):
One screen-and-a-half of a stage, fought through until enough foes are down; four to a stage, the last the boss's.

**Climb** (in Clink):
One tower, from the stakes closing to its fall or its top. A match of Clink is ten; while one waits alone for a friend, climbs go on for practice.

**HAUL**:
A fishing game that goes on as friends come and go. Each friend has their own boat and logbook, kept by this browser. They can fish alone or help one another bring up something too heavy for one boat.

**Voyage** (in HAUL):
One day of it, from four in the morning UTC to the next, under a weather that is the same for everyone. It starts in a dinghy without a coin. Boat, gear, coins and charms end with it. The logbook, the rank, the outfits, the Atlas and the shells stay.
_Avoid_: Run (that is catches in a row), season

**Charm** (in HAUL):
What a skipper picks from three cards in the morning and with every new boat: it changes how that one voyage plays or pays.

**Notice** (in HAUL):
One of the day's five tasks, the same for everyone. Each brings a **shell**, which stays and is never spent: with enough of them come new charms and better mornings, for good.
_Avoid_: Quest, mission

**Show** (in HAUL):
Fireworks over the harbour on every friend's screen, the same at the same time, when a skipper ends a voyage, clears a crossing or completes the Atlas. A new boat and a won derby get a short one, a **salute**.

**Derby** (in HAUL):
Just under a minute in every five in which friends fish against each other. A catch brings points for how rare it is, whatever water it is from. The crown hangs over whoever leads, and over the winner until the next one. The winner keeps a **cup**.
_Avoid_: Tournament, race

**Drifter** (in HAUL):
Somebody silly who floats through everyone's harbour twice in five minutes: a cat in a bathtub, a sheep on balloons, a snail with a teapot, a frog in a paper boat. Poked, they toss a **gift** onto the poker's penguin, which everyone sees. Gifts pile up until one too many brings the **pile** down. It is only for fun: nothing is won or kept.
_Avoid_: Visitor, NPC, hat (that is part of an outfit)

**The Emperor** (in HAUL):
An emperor penguin with a crown who sails through everyone's harbour every ten minutes, in a golden barge pulled by two swans. Whoever **bows** to him has a golden fish on their next cast. Once two friends have bowed he bows back, and it rains coins for everyone who did.
_Avoid_: King, boss

**The shark** (in HAUL):
A huge shark with a toothache that comes up in everyone's harbour every ten minutes and opens wide. Everybody may pull its **teeth**, each worth more than the one before. One of the eight is **sore**: whoever pulls that is bitten, loses all they pulled on this visit and wears a plaster for a while. With only the sore one left the shark is **cured**, and everything is worth double.
_Avoid_: Boss, monster, dentist

**Fishnado** (in HAUL):
A twister that now and then carries fish, some of them golden, and one cow through everyone's harbour for twenty seconds. Whoever grabs them gets coins. Boats without a line out are spun around.
_Avoid_: Storm (that is the weather of a wreck or a boss), tornado

**Chick** (in HAUL):
The baby penguin every boat tows along in a swim ring. It is an egg until the third catch, grows with every catch after that and stays from day to day. It can be petted. It is only for fun: it earns nothing.
_Avoid_: Companion (that is the sea creature swimming along), pet (as a noun), buddy

**Crate** (in HAUL):
Where every fish a skipper lands also goes, five at most. Sold, fish of a kind in it pay again, the more alike the more, and golden ones match anything. Between casts some can be thrown back. A lost fish tips it over.
_Avoid_: Hold, inventory, hand

**Paint** (in HAUL):
What every catch leaves a skipper, in one of six colours. Thrown at a boat that has not got that colour, their own or a friend's, it sticks there for everyone to see. All six are a **rainbow** over everyone's harbour for a while, and then the boat is clean again. It is only for fun: it earns nothing.
_Avoid_: Splat, skin, dye

**Octopus** (in HAUL):
Who comes up every few minutes instead of a cast and holds up a skipper's chick. Everybody with no line out whacks it until it lets go; left alone it puts the chick back. Whoever hit it most is the **hero** and flies the chick home, and all who helped are paid and wear a **cape** for some minutes.
_Avoid_: Kraken, monster, boss (that is a guardian or a Titan on the line)

**Golden rod** (in HAUL):
A fishing rod of gold in a **stone** that comes up in everyone's harbour every twenty minutes. Everybody may tug at it, and it stays stuck until its time has come, which nobody knows. The first to tug at it then has it: they hold it up on the stone while all the others bow, and for a minute every fish they cast for is a golden one.
_Avoid_: Sword, Excalibur, legendary item

**Christmas tree** (in HAUL):
It floats in everyone's harbour from the first of December to the sixth of January, in the snow. Every fish anybody lands hangs on it as a **bauble**. With a dozen it is full: its star comes down, it is **lit**, and whoever has a fish on it finds a **present** under it, with coins and a Santa suit in it. After that the fish jump off and it is trimmed anew.
_Avoid_: Advent calendar, event, Santa (that is a skipper in the suit)

**Bomb** (in HAUL):
What a cast brings up every few minutes instead of a fish, with its fuse lit. Whoever has it throws it to a friend, and nobody knows how long the fuse is. The longer it burns the more fish it is worth. When it goes off whoever has it is black with **soot** for some minutes, and everybody else is paid. A skipper who is alone throws it overboard, and is paid if that was in time.
_Avoid_: Mine, dynamite, grenade

**Shove** (in HAUL):
What a skipper plots in the thought bubble over their head: one tap, and they swim over to a friend with only a **snorkel** to be seen, and push them into the sea. Whoever taps the snorkel in time stays dry and is paid instead. Whoever went in wears a starfish for a while. A skipper who is alone has a **stranger** to look out for. Nobody loses anything.
_Avoid_: Prank, attack, thief

**Nap** (in HAUL):
What a skipper takes who leaves the game alone for a while: asleep on a **flamingo** in front of the boat, with the controls gone, a music box playing the water's tune once, and a **bored fish** jumping aboard now and then. Whatever they touch, they are up again. Friends who nap at the same time float side by side.
_Avoid_: AFK, idle mode, screensaver

**Film** (in HAUL):
The camera leaves its place for a **shot**, with a black bar over and under it: the first one, from the lighthouse over the harbour to my boat, one from down at the water while a guardian or Titan is on my line, and one half around a catch that is golden, legendary or a boss, or that brings a new rank. Everybody has their own.
_Avoid_: Cutscene, cinematic, intro

**Big wave** (in HAUL):
A wave that rolls in from the horizon now and then, at the same moment for everybody, under every boat and the camera. While it is close the big button is for a **leap**: at its top the skipper turns over in the air, twice if it was right on top, for coins, and half as much again for every friend who leaps off the same one. Too early or too late is a belly flop.
_Avoid_: tsunami, surf

**Ghost** (in HAUL):
Comes out of the mist late in the night and creeps up behind a skipper, while its **ghost ship** passes far out. Everybody sees it but the skipper it is behind, whose friends have to say so. Whoever **looks round** in time has the coins it drops, and each friend a few; whoever does not gets a fright, and wears its **sheet** for a while.
_Avoid_: spirit, monster, jump scare

**Beach ball** (in HAUL):
What floats in everyone's harbour for whoever taps it. Then all friends keep the same one out of the water, as long as they can: that is a **volley**. The longer it goes on the faster and sillier it gets, and once the ball falls everybody who hit it is paid. The longest volley a skipper had a flipper in is kept.
_Avoid_: Rally, match, toy

**Gnome** (in HAUL):
The garden gnome who stows away by one boat of the harbour. He never moves while a skipper looks, but is up to something else whenever they looked away, and something different for each of them. Whoever taps him sends him to another boat. He is only for fun: he does nothing.
_Avoid_: Dwarf, elf, mascot

**Lamp** (in HAUL):
What every boat has out from dusk to sunrise, and in a storm. Its windows are lit then too, and the lighthouse of the first waters shines.
_Avoid_: Lantern (those are the glowing jellyfish that rise out of the sea)

**Graphics** (in HAUL):
How finely the harbour is drawn, and how often: High, Medium or Low, behind the gear. The skipper chooses it for this browser, and the game never changes it by itself, however slow the device.
_Avoid_: Quality (that is the voice's), lite mode, performance mode

**Tune** (in HAUL):
The old song that belongs to a water. Every good pull plays its next note, a perfect one two, and the more of it is played the more fish come to listen. In the end they are the **choir**, and sing the whole of it on every screen. It is only for fun: it earns nothing.
_Avoid_: Song, melody, concert

**Round** (of a game):
From the countdown to the winner: who was there at the countdown plays it, whoever comes in later watches until the next. Run by one player's app, the leader, whom the others follow; in Bonk it ends when one is left on the floe, in Clink (a match) after its tenth climb, the most chips winning.
_Avoid_: Match, game (the whole of it), level

**Signaling**:
The exchange, through the server, of the offers, answers, and candidates two participants need to connect directly. Never carries media.
_Avoid_: Handshake, negotiation (reserve for the WebRTC offer/answer state machine)

**Relayed**:
A link between two participants whose media passes through a TURN relay because a direct path could not be established. The relay cannot read the media.
_Avoid_: Proxied, tunnelled

**Shared secret**:
The random string in a room's invite link that gates entry to that room. Everyone who holds it is a friend. The room id, the auth key and the text key are derived from it.
_Avoid_: Password, token, invite code

**Fingerprint**:
A short, human-comparable code derived from an identity's public key. Never shown beside the name, even when two identities show the same one (friends switch between phone and PC, each its own identity); it lives in the hover title, at the head of a private conversation and on my own page.
_Avoid_: Hash, ID, key ID

**Nickname**:
The name this browser shows for a friend's identity instead of their self-declared name. Local: nobody else sees it, and it follows the key, so a friend on a new device starts without one.
_Avoid_: Alias, rename, pet name, contact name

**Invite link**:
The URL a friend receives to enter a room. Carries the shared secret and the room's name in its fragment, which never reaches the server. Opening or pasting one adds the room to the browser's list. The invite panel shows it as text and as a QR code for a phone to scan.
_Avoid_: Join link, room URL

**Unread**:
Texts from others that arrived while their room or private conversation was off screen. Counted beside the room’s name or on the sender’s button above the chat.
_Avoid_: Notifications, badge count (in UI copy)

**Identity**:
A per-browser keypair that makes a friend's display name stable and unforgeable across sessions.
_Avoid_: Account, login, profile

**My own page**:
Who I am: my fingerprint, and my name and profile picture to change for everyone. What a click on myself opens, in Online or in the room whose call I am in, as one on a friend opens our private conversation; it has no chat, and lies over the room or the conversation I was in, which is there again as it goes.
_Avoid_: Profile card, account, settings

**Profile picture**:
The one emoji a friend chose to fill their avatar instead of their initial. Self-declared like the name, travels with it, seen by everyone; none means the initial. It is also the friend's sound: the cue others hear when they join or leave a call is derived from it.
_Avoid_: Avatar (the circle itself, which shows either), icon, emoji (the picker's currency, not the role), image, photo

**Avatar**:
The circle that stands for a friend, beside their name or alone in a line of faces: the profile picture when there is one, else the initial. In the call it has a green ring, filled and brighter while they talk. A click opens our private conversation, on mine my own page.
_Avoid_: Badge, bubble, icon

**Acknowledged**:
An identity this browser has seen and clicked once. Until then it wears a "new" badge. Acknowledging or nicknaming a friend records the key in the browser's address book.
_Avoid_: Trusted, verified, known (in UI copy; fine in code)

**Noise removal**:
Cleaning your outgoing voice in your own browser before anything is sent, and feeding the voice gate. Full, Light or Off on the Audio panel. **Full** is RNNoise, a small neural network: it takes out keyboard clicks, fans and other noise. **Light** is the same network on a smaller copy of its weights (8-bit, as its makers ship it; ticket 106): a little less memory, the same work for the device, to compare with Full. Until ticket 106 Light was a classic spectral filter (ticket 104), everyone's default for a day; Full was the default again from 2026-12-07, and Light, now the 8-bit RNNoise, is everyone's default since 2026-12-09. The browser's own noise suppression steps aside while either runs. It runs on the microphone's own frames where the browser allows it, and stops by itself if the voice it sends runs off real time or the device cannot keep up.
_Avoid_: Noise suppression (the browser's built-in filter, a different thing), noise cancellation, denoiser (in UI copy)

**Voice gate**:
What lets your voice out only while you speak: it opens when the voice probability of noise removal (RNNoise's) passes the threshold on the Audio panel's slider and holds open briefly after. Below it friends receive silence, and your speaking ring follows it.
_Avoid_: Noise gate (that one goes by loudness), voice activity detection (the measurement, not the gate), input sensitivity

**Mic test**:
Hearing your own voice as friends get it, from the Audio panel: live while you change the settings, or as 5 seconds recorded and played back. While it runs you are out of the call: friends get silence and see you muted, and you hear none of them.
_Avoid_: Echo test, loopback (in UI copy; fine in code), sound check

**Low bandwidth voice**:
The setting for a slow or overloaded internet line: voices go at about a third of the data, sounding a little duller, so they stop arriving seconds late, and play from a slightly longer buffer, so an uneven line does not stutter. Asked for by one side, it holds both ways between the two; at the slow end it covers all of that friend's connections.
_Avoid_: Low quality mode, data saver, low bitrate (in UI copy; fine in code)

**Round trip**:
How long a packet takes to a friend and back, shown beside their name. You hear them about half of it late. A line that queues packets makes it seconds.
_Avoid_: Ping, lag, latency (in UI copy; fine in code)

**Voice buffer**:
How long a friend's voice waits in this browser before it plays, so packets that arrive unevenly still play evenly. The browser sets it; low bandwidth voice holds it at 200 ms at least; and it rises by itself, to 200 then 400 ms, when a friend's voice measures rough (made-up stretches or jitter past the marks, judged every 5 s), and falls a step after a clean minute. Per friend, local only.
_Avoid_: Jitter buffer (in UI copy; fine in code), delay, latency
