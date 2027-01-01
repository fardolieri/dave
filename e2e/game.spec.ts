import { expect, needHooks, test, type Friend } from './fixtures';
import { GUST_EVERY_MS, type GameView } from '../src/core/bonk';

// The call's games (client/game.ts, ADR 0014): started from the card behind Games in the call, joined from their tiles beside the shares,
// played over game links between the players (client/gamelinks.ts), never through the server.

const tile = (f: Friend) => f.page.locator('.shares .game');
/**
 * A friend who plays, in a browser that draws with no GPU. Headless Chromium composites the page in software, and reads
 * every frame of the game's WebGL canvas back to do so, which its GL driver notes, for the first such canvas of the
 * browser. A browser with a GPU composites it there and reads nothing back.
 */
async function open(crowd: { open: (name: string, options?: { viewport?: { width: number; height: number } }) => Promise<Friend> }, name: string, viewport?: { width: number; height: number }): Promise<Friend> {
  const f = await crowd.open(name, viewport ? { viewport } : {});
  // Headless Firefox on a machine with no GPU gives a page no WebGL 2 (this dev box, 2026-11-21): the game is played
  // blind there, as in any browser without it, and Firefox says why it gave none.
  f.expectWarning(/^warning: \[JavaScript Warning: "Failed to create WebGL context: WebGL creation failed: \n\* AllowWebgl2:false restricts context creation on this system\. \(\)" \{file: "[^"]+" line: \d+\}\]$/);
  f.expectWarning(/^warning: \[\.WebGL-0x[0-9a-f]+\]GL Driver Message \(OpenGL, Performance, GL_CLOSE_PATH_NV, High\): GPU stall due to ReadPixels( \(this message will no longer repeat\))?$/);
  return f;
}
const view = (f: Friend) => f.page.evaluate(() => (window as unknown as { __daveGame?: () => GameView }).__daveGame?.() ?? null);

test('a game: started from the call, joined from its tile, rounds counted down and played, a bonk felt on both sides', async ({ crowd }) => {
  test.setTimeout(120_000);
  const alice = await open(crowd, 'Alice');
  await needHooks(alice);
  const bob = await open(crowd, 'Bob');
  const carol = await crowd.open('Carol');
  await alice.join();
  await bob.join();

  // One click in the call starts it, for Alice; it shows for everyone, as a share does.
  await alice.startGame('Bonk');
  await expect(tile(alice).locator('.bonk')).toBeVisible();
  await expect.poll(async () => (await view(alice))?.phase, { timeout: 30_000, message: 'Alice waits for a friend' }).toBe('wait');
  await expect(tile(alice).locator('.bonk-banner')).toContainText('Waiting for a friend');
  await expect(tile(bob)).toContainText('1 friend plays. Click to play');
  await expect(tile(carol)).toContainText('Join the call to play');
  await tile(carol).click(); // not in the call: nothing
  await expect(tile(carol).locator('.bonk')).toHaveCount(0);
  // In the call, the button joins the game going on rather than starting another.
  await expect(bob.page.getByRole('button', { name: /Join Bonk/ })).toBeVisible();

  // Bob clicks the tile: in. Their apps link up, and the round is counted down and played.
  await tile(bob).click();
  await expect(tile(bob).locator('.share-faces .face')).toHaveCount(2);
  await expect(tile(carol).locator('.share-faces .face')).toHaveCount(2);
  for (const f of [alice, bob]) await expect.poll(async () => (await view(f))?.connected, { timeout: 30_000, message: `${f.name}'s game link opens` }).toBe(1);
  for (const f of [alice, bob]) await expect.poll(async () => { const v = await view(f); return v && v.round >= 1 && (v.phase === 'count' || v.phase === 'play') && v.playing; }, { timeout: 15_000, message: `${f.name} plays a round` }).toBe(true);
  // The same leader for both, once each has heard that the other knows the round (core `leaderOf`): until the other's next
  // ball frame says so, an app that just took round 1 may name itself, and the one who knew it first may too (ticket 98).
  await expect.poll(async () => { const [a, b] = [await view(alice), await view(bob)]; return a?.leader != null && a.leader === b?.leader ? 'one' : `${a?.leader?.slice(0, 11)} / ${b?.leader?.slice(0, 11)}`; }, { timeout: 15_000, message: 'the same leader for both' }).toBe('one');
  await expect.poll(async () => (await view(bob))?.phase, { timeout: 10_000, message: 'the play starts' }).toBe('play');

  const aliceWho = (await view(bob))!.others[0]!.key.slice(0, 11); // as the game's frames carry a player (core/bonk.ts, `whoOf`)
  const bobWho = (await view(alice))!.others[0]!.key.slice(0, 11);

  // Alice's ball goes giga, 50 times, a hyper giga (as one in some 50 from a mystery ball is): she is told how
  // mighty, never how many times, and Bob sees it.
  await alice.page.evaluate(() => (window as unknown as { __daveGiga: (power: number) => void }).__daveGiga(50));
  await expect(tile(alice).locator('.bonk-giga')).toHaveText('Hyper giga: your next bonk');
  await expect.poll(async () => (await view(bob))!.others[0]!.giga, { message: 'Bob sees Alice giga' }).toBe(50);

  // Alice dashes into Bob, who stands still: the giga bonk sends him far out to sea, and Alice wins the round, on both
  // screens. Either app may work the bonk out (core/bonk.ts, `bonk`, `HitFrame`), as the timing of the two apps decides;
  // the knock's sums are test/game.test.ts's.
  const { me: bobFrom, round: played } = (await view(bob))!;
  // No shared round here (TIE_MS is the tie test's): Alice wins once Bob is counted down, as she still stands. She dashes at
  // him by the mouse's right button and steers nothing, so the bonk leaves her standing near where it met him. A key held
  // until a read of Bob's page saw him pushed kept her rolling on after it, off the floe a second later; and her app, which
  // leads, counted her fall before Bob's page, drawing its game in software, said that he fell (ticket 97).
  await Promise.all([alice, bob].map((f) => f.page.evaluate(() => (window as unknown as { __daveTie: (ms: number) => void }).__daveTie(0))));
  const spot = await alice.page.evaluate(([x, z]) => (window as unknown as { __daveScreen: (x: number, z: number) => { x: number; y: number } }).__daveScreen(x!, z!), [bobFrom.x, bobFrom.z]);
  await alice.page.mouse.click(spot.x, spot.y, { button: 'right' });
  await expect.poll(async () => { const me = (await view(bob))!.me; return !me.alive || Math.abs(me.z - bobFrom.z) > 0.5; }, { timeout: 10_000, message: 'Bob is pushed' }).toBe(true);
  // A plain bonk lands him a few steps past the edge (FLOE_START, 9); a giga one throws him up and beyond 20.
  await expect.poll(async () => { const me = (await view(bob))!.me; return Math.hypot(me.x, me.z); }, { timeout: 5000, message: 'Bob flies far' }).toBeGreaterThan(20);
  expect((await view(alice))!.me.alive, 'Alice still stands').toBe(true);
  await expect.poll(async () => (await view(alice))!.me.giga, { message: 'the giga is spent' }).toBe(0);
  await expect(tile(alice).locator('.bonk-giga')).toBeHidden();
  for (const f of [alice, bob]) await expect.poll(async () => (await view(f))!.wins, { timeout: 15_000, message: `${f.name} sees Alice win` }).toEqual({ [aliceWho]: 1 });
  // The winner is said for a few seconds, and the wins stay up.
  await expect(tile(alice).locator('.bonk-board')).toHaveText('You 🏆');
  await expect(tile(bob).locator('.bonk-board')).toHaveText('Alice 🏆');

  // The next round: Alice rolls right, and Bob sees her ball go. Not round 2 for sure, nor the one after hers: a countdown
  // that lost a player for a while (HEARD_MS) goes back to waiting, and the next counts one on (this dev box, 2026-12-03).
  for (const f of [alice, bob]) await expect.poll(async () => { const v = await view(f); return v?.phase === 'play' && v.round > played ? 'next' : `${v?.phase} ${v?.round}`; }, { timeout: 20_000, message: `${f.name} plays the next round` }).toBe('next');
  const before = (await view(bob))!.others[0]!.x;
  await alice.page.keyboard.down('ArrowRight');
  await expect.poll(async () => (await view(bob))!.others[0]!.x, { timeout: 5000, message: 'Bob sees her ball go' }).toBeGreaterThan(before + 1);
  // On off the floe: Bob wins this one.
  await expect.poll(async () => (await view(alice))!.me.alive, { timeout: 10_000, message: 'Alice rolls off' }).toBe(false);
  await alice.page.keyboard.up('ArrowRight');
  for (const f of [alice, bob]) await expect.poll(async () => (await view(f))!.wins, { timeout: 15_000, message: `${f.name} sees Bob win` }).toEqual({ [aliceWho]: 1, [bobWho]: 1 });
  await expect(tile(bob).locator('.bonk-board li')).toHaveText(['Alice 🏆', 'You 🏆']);

  // Alice leaves the game; it goes on for Bob, alone, waiting for a friend.
  await tile(alice).getByRole('button', { name: 'Leave game' }).click();
  await expect(tile(alice)).toContainText('1 friend plays. Click to play');
  await expect.poll(async () => (await view(bob))?.connected, { timeout: 15_000, message: 'Bob plays alone' }).toBe(0);
  await expect.poll(async () => (await view(bob))?.phase, { timeout: 15_000, message: 'Bob waits for a friend' }).toBe('wait');

  // Bob leaves the call: the game ends with him.
  await bob.page.getByRole('button', { name: 'Leave', exact: true }).click();
  await expect(tile(alice)).toHaveCount(0);
  await expect(alice.page.getByRole('button', { name: 'Games', exact: true }), 'no game to join: the button says its name again').toHaveText('Games');
});

test('the games are behind one button in the call: a card with a cover of each, inside the window on a desktop and a phone, and a game going on is joined from the row in one click', async ({ crowd }) => {
  const alice = await open(crowd, 'Alice');
  const bob = await open(crowd, 'Bob');
  await alice.join();
  await bob.join();
  const row = (f: Friend) => f.page.locator('.actions .row.games > button');
  const covers = (f: Friend) => f.page.locator('.games-card .cover');
  /** The card and its covers as they are on screen: all in the window, no cover over another, the Games button not covered. */
  const laidOut = async (f: Friend) => {
    await expect(covers(f)).toHaveCount(5);
    await expect.poll(() => covers(f).locator('img').evaluateAll((els) => els.filter((el) => (el as HTMLImageElement).naturalWidth > 0).length), { message: 'every cover has its picture' }).toBe(5);
    await f.page.locator('.games-card').evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
    return f.page.evaluate(() => {
      const rect = (el: Element) => el.getBoundingClientRect();
      const apart = (a: DOMRect, b: DOMRect) => a.right <= b.left + 0.5 || b.right <= a.left + 0.5 || a.bottom <= b.top + 0.5 || b.bottom <= a.top + 0.5;
      const card = rect(document.querySelector('.games-card')!);
      const boxes = [...document.querySelectorAll('.games-card .cover')].map(rect);
      return {
        inWindow: [card, ...boxes].every((r) => r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight),
        apart: boxes.every((a, i) => boxes.slice(i + 1).every((b) => apart(a, b))),
        clear: apart(card, rect(document.querySelector('[popovertarget="games-card"]')!)),
        perRow: boxes.filter((b) => Math.abs(b.top - boxes[0]!.top) < 1).length,
      };
    });
  };
  const good = { inWindow: true, apart: true, clear: true, perRow: 2 };

  // One button for them all, and no game's own until it is pressed. Pressed again, or on Escape, the card goes.
  await expect(row(alice)).toHaveText(['Games']);
  await expect(alice.page.getByRole('button', { name: /^Play / })).toHaveCount(0);
  await alice.gamesCard();
  expect(await laidOut(alice)).toEqual(good);
  await row(alice).click();
  await expect(covers(alice).first()).toBeHidden();
  await alice.gamesCard();
  await alice.page.keyboard.press('Escape');
  await expect(covers(alice).first()).toBeHidden();

  // Alice starts Bonk: for Bob it is on the row, a click away, the button beside it an icon now, and the card says who is at it.
  await alice.startGame('Bonk');
  await expect(row(alice), 'playing one, she is offered none').toHaveCount(0);
  await expect(row(bob)).toHaveText([/Join Bonk$/, '']);
  await bob.gamesCard();
  await expect(bob.page.locator('.games-card').getByRole('button', { name: 'Join Bonk' })).toContainText('1 playing');
  expect(await laidOut(bob)).toEqual(good);
  await bob.page.keyboard.press('Escape');

  // On a phone the card has the page's width.
  await bob.page.setViewportSize({ width: 390, height: 780 });
  await expect(bob.page.locator('.topbar')).toBeVisible(); // the app hears of the width a frame later
  await bob.gamesCard();
  expect(await laidOut(bob)).toEqual(good);
  await bob.page.keyboard.press('Escape');
  await row(bob).first().click();
  await expect(tile(bob).locator('.share-faces .face')).toHaveCount(2);
});

test('a game link opens though its first offer was answered too late: only the newest offer is answered', async ({ crowd }) => {
  // CI, 2026-11-22: a page busy drawing (three pages draw their games in software on a runner) answered an offer after
  // its link's 15 s, when the offering side had offered again. It answered both, and the late answer was taken for the
  // new offer's, which no link then matched until the next try. Here the answering side gets every game link frame late:
  // all of them at once, once the second offer is out, as a page that did not run for a while does.
  test.setTimeout(120_000);
  const alice = await open(crowd, 'Alice');
  await needHooks(alice);
  const bob = await open(crowd, 'Bob');
  await alice.join();
  await bob.join();
  await alice.startGame('Bonk');
  await expect.poll(async () => (await view(alice))?.phase, { timeout: 30_000 }).toBe('wait');
  // Whoever has the greater key answers (client/gamelinks.ts): hold what reaches either until two offers have.
  let offers = 0;
  const held: Array<() => void> = [];
  const hold = (frame: string, pass: (frame: string) => void): string | null => {
    if (!frame.startsWith('{"t":"link"') || !frame.includes('"link":"game-')) return frame;
    if (frame.includes('"type":"offer"')) offers++;
    held.push(() => pass(frame));
    if (offers === 2) { alice.wire.down = bob.wire.down = null; for (const f of held.splice(0)) f(); }
    return null;
  };
  alice.wire.down = bob.wire.down = hold;
  await tile(bob).click();
  await expect.poll(() => offers, { timeout: 40_000, message: 'the offering side offers again' }).toBe(2);
  // The link opens, and the first offer was never answered: an answer to it would have been taken for the second's, and
  // the link opened only on another try (Chromium, once the wrong one failed) or not at all (Firefox, whose ICE then
  // failed). Answering every offer, the link opens with as many answers as offers; skipping the first, with fewer, however
  // many tries a slow link takes.
  for (const f of [alice, bob]) await expect.poll(async () => (await view(f))?.connected, { timeout: 45_000, message: `${f.name}'s game link opens` }).toBe(1);
  const sent = (type: string) => [alice, bob].flatMap((f) => f.wire.log.filter((l) => l.dir === 'up' && l.frame.includes('"link":"game-') && l.frame.includes(`"type":"${type}"`))).length;
  expect(sent('answer')).toBeLessThan(sent('offer'));
});

test('games of different kinds go on side by side, each linking only its own players, and a click on another moves a friend over', async ({ crowd }) => {
  test.setTimeout(180_000);
  const alice = await open(crowd, 'Alice');
  await needHooks(alice);
  const bob = await open(crowd, 'Bob');
  const carol = await open(crowd, 'Carol');
  const of = (f: Friend, name: string) => f.page.locator(`.shares .game[data-game="${name}"]`);
  /** The game a friend plays, as its view says (Bonk's names none), and how many links it has open. */
  const links = async (f: Friend) => { const v = await view(f) as { game?: string; connected: number } | null; return v && `${v.game ?? 'bonk'}:${v.connected}`; };
  /**
   * Three pages drawing their games in software slow one another down on a CI runner, a page by 15 s at times (the gate,
   * 2026-11-22): long enough for a link's first try to run out, and the next to open it.
   */
  const LINKS_OPEN = 60_000;
  await alice.join();
  await bob.join();
  await carol.join();

  // Alice plays Bonk; Bob, with Bonk going on, may join it or start Clink beside it.
  await alice.startGame('Bonk');
  await expect(bob.page.getByRole('button', { name: /Join Bonk/ })).toBeVisible();
  await bob.startGame('Clink');
  await expect(of(carol, 'bonk')).toContainText('1 friend plays. Click to play');
  await expect(of(carol, 'clink')).toContainText('1 friend plays. Click to play');
  // Playing one, Alice is offered the other in its tile, not in the call's buttons.
  await expect(of(alice, 'clink')).toContainText('Click to play this instead');
  await expect(alice.page.getByRole('button', { name: /Join Clink/ })).toHaveCount(0);

  // Carol joins Clink: linked to Bob, and not to Alice, whose Bonk goes on waiting for a friend.
  await of(carol, 'clink').click();
  await expect(of(alice, 'clink').locator('.share-faces .face')).toHaveCount(2);
  await expect(of(alice, 'bonk').locator('.share-faces .face')).toHaveCount(1);
  for (const f of [bob, carol]) await expect.poll(() => links(f), { timeout: LINKS_OPEN, message: `${f.name}'s Clink link opens` }).toBe('clink:1');
  await expect.poll(() => links(alice), { timeout: 15_000 }).toBe('bonk:0');
  await expect.poll(async () => (await view(alice))?.phase, { timeout: 15_000 }).toBe('wait');

  // Carol clicks Bonk's tile: out of Clink, into Bonk with Alice. Bob is left in Clink alone.
  await of(carol, 'bonk').click();
  await expect(of(bob, 'bonk').locator('.share-faces .face')).toHaveCount(2);
  await expect(of(bob, 'clink').locator('.share-faces .face')).toHaveCount(1);
  for (const f of [alice, carol]) await expect.poll(() => links(f), { timeout: LINKS_OPEN, message: `${f.name}'s Bonk link opens` }).toBe('bonk:1');
  await expect.poll(() => links(bob), { timeout: 15_000 }).toBe('clink:0');

  // Bob leaves Clink: it ends, and Bonk goes on.
  await of(bob, 'clink').getByRole('button', { name: 'Leave game' }).click();
  await expect(of(alice, 'clink')).toHaveCount(0);
  await expect(of(bob, 'bonk')).toContainText('2 friends play. Click to play');
  await expect(bob.page.getByRole('button', { name: /Join Bonk/ })).toBeVisible();
  await expect((await bob.gamesCard()).getByRole('button', { name: 'Play Clink' })).toBeVisible();
});

test('a friend back from a gap, moved over to the game of a kind started since, comes into it anew, without the rounds of the one that ended', async ({ crowd }) => {
  test.setTimeout(210_000);
  const alice = await open(crowd, 'Alice');
  await needHooks(alice);
  const bob = await open(crowd, 'Bob');
  const carol = await open(crowd, 'Carol');
  await alice.join();
  await bob.join();
  await carol.join();

  // Carol and Alice play a Bonk; Alice rolls off the floe, and Carol wins its first round.
  await carol.startGame('Bonk');
  await tile(alice).click();
  for (const f of [alice, carol]) await expect.poll(async () => { const v = await view(f); return v?.phase === 'play' && v.round === 1 && v.connected === 1; }, { timeout: 45_000 }).toBe(true);
  const carolWho = (await view(alice))!.others[0]!.key.slice(0, 11);
  await tile(alice).locator('.bonk').click();
  await alice.page.keyboard.down('ArrowRight');
  await expect.poll(async () => (await view(alice))!.me.alive, { timeout: 15_000 }).toBe(false);
  await alice.page.keyboard.up('ArrowRight');
  await expect.poll(async () => (await view(carol))!.wins, { timeout: 15_000 }).toEqual({ [carolWho]: 1 });
  // On to round 2, so Carol's Bonk knows a newer round than the one the others start next will for a while: brought
  // along, it would lead theirs whatever the keys.
  await expect.poll(async () => (await view(carol))!.round, { timeout: 20_000 }).toBeGreaterThanOrEqual(2);

  // Carol's socket goes away; she stays in the call, in her Bonk. Meanwhile Alice leaves it, and with Bob starts another.
  await carol.wire.cut();
  await expect(carol.away).toBeVisible();
  await tile(alice).getByRole('button', { name: 'Leave game' }).click();
  await expect(tile(alice)).toHaveCount(0, { timeout: 30_000 }); // the Room forgot Carol's with her socket
  await alice.startGame('Bonk');
  await tile(bob).click();
  for (const f of [alice, bob]) await expect.poll(async () => { const v = await view(f); return v?.round === 1 && v.connected === 1; }, { timeout: 45_000 }).toBe(true);

  // Carol is back: the others' Bonk has more players, so she moves over to it, and her game starts anew in it, as a
  // newcomer's. Her old round and its win stay behind, and the others' rounds go on under their own leader.
  carol.wire.restore();
  // Her room's wait between tries has grown to as much as 30 s by now (BACKOFF_MAX_MS, client/room.ts), and then it has to
  // be let in (ticket 95).
  await carol.connected(45_000);
  await expect(tile(carol).locator('.share-faces .face')).toHaveCount(3, { timeout: 30_000 });
  // Slow to link, as three pages drawing in software on a CI runner are (see the test before).
  await expect.poll(async () => (await view(carol))?.connected, { timeout: 60_000, message: 'Carol links up with both' }).toBe(2);
  // Not the win from before: Carol's game follows the others' rounds, and theirs do not take hers.
  for (const f of [carol, alice, bob]) expect((await view(f))!.wins[carolWho], `${f.name} sees no win of Carol's`).toBeUndefined();
});

test('Bonk items: a mystery ball pushed off the floe gives what is in it to who bonked it last, and ten wins drop one at the go', async ({ crowd }) => {
  test.setTimeout(150_000);
  const alice = await open(crowd, 'Alice');
  await needHooks(alice);
  const bob = await open(crowd, 'Bob');
  await alice.join();
  await bob.join();
  await alice.startGame('Bonk');
  await tile(bob).click();
  for (const f of [alice, bob]) await expect.poll(async () => { const v = await view(f); return v?.phase === 'play' && v.round === 1 && v.connected === 1; }, { timeout: 45_000 }).toBe(true);
  const aliceWho = (await view(bob))!.others[0]!.key.slice(0, 11);
  // The leader's app moves the mystery ball (core/bonk.ts, `Stage`); its hooks drop one.
  const a = (await view(alice))!;
  const lead = a.leader === a.others[0]!.key ? bob : alice;

  // A mystery ball, holding heavy, falls beside Alice, away from Bob; she rolls into it, and it goes off the floe.
  await lead.page.evaluate(([x, z]) => (window as unknown as { __daveItem: (what: string, x: number, z: number) => void }).__daveItem('heavy', x!, z!), [a.me.x + 2.5, a.me.z]);
  for (const f of [alice, bob]) await expect.poll(async () => (await view(f))!.item?.y, { timeout: 10_000, message: `${f.name} sees it land` }).toBe(0);
  // She holds the mouse a step past it: she rolls there and stops, so she does not slide off after it on the ice,
  // however slow the page is to answer.
  const spot = await alice.page.evaluate(([x, z]) => (window as unknown as { __daveScreen: (x: number, z: number) => { x: number; y: number } }).__daveScreen(x!, z!), [a.me.x + 3.5, a.me.z]);
  await alice.page.mouse.move(spot.x, spot.y);
  await alice.page.mouse.down();
  // Hers, on both screens, and said for a few seconds: heavy for the rest of the round.
  await expect(tile(alice).locator('.bonk-toast')).toHaveText('You got Heavy 🏋️', { timeout: 10_000 });
  await expect.poll(async () => (await view(alice))!.me.heavy).toBe(true);
  await expect(tile(bob).locator('.bonk-toast')).toHaveText('Alice got Heavy 🏋️');
  for (const f of [alice, bob]) await expect.poll(async () => (await view(f))!.got, { message: `${f.name} sees Alice get it` }).toEqual([{ who: aliceWho, item: 'heavy' }]);
  await alice.page.mouse.up();
  await expect(tile(alice).locator('.bonk-effects')).toHaveText('🏋️ Heavy');

  // Alice has ten wins: one mystery ball to drop. She rolls off, Bob wins, and the next round counts down.
  await lead.page.evaluate((who) => (window as unknown as { __daveWins: (who: string, wins: number) => void }).__daveWins(who, 10), aliceWho);
  await expect.poll(async () => (await view(alice))!.me.drops, { timeout: 10_000 }).toBe(1);
  await alice.page.keyboard.down('ArrowLeft');
  await expect.poll(async () => (await view(alice))!.me.alive, { timeout: 15_000 }).toBe(false);
  await alice.page.keyboard.up('ArrowLeft');
  // The next round counts down: she drops hers, and it falls at the go, for both; what she got is gone.
  await tile(alice).getByRole('button', { name: /Drop a mystery ball/ }).click({ timeout: 20_000 });
  expect((await view(alice))!.me.heavy).toBe(false);
  for (const f of [alice, bob]) await expect.poll(async () => { const v = await view(f); return v?.phase === 'play' && v.item !== null; }, { timeout: 10_000, message: `${f.name} sees it fall` }).toBe(true);
  await expect.poll(async () => (await view(alice))!.me.drops).toBe(0);
});

test('a mystery ball falls on smoothly on every screen, between the leader\'s frames', async ({ crowd }) => {
  test.setTimeout(90_000);
  const alice = await open(crowd, 'Alice');
  await needHooks(alice);
  const bob = await open(crowd, 'Bob');
  await alice.join();
  await bob.join();
  await alice.startGame('Bonk');
  await tile(bob).click();
  for (const f of [alice, bob]) await expect.poll(async () => { const v = await view(f); return v?.phase === 'play' && v.round === 1 && v.connected === 1; }, { timeout: 45_000 }).toBe(true);
  const a = (await view(alice))!;
  const [lead, other] = a.leader === a.others[0]!.key ? [bob, alice] : [alice, bob];
  // Dropped from as high up as a frame says (core/rounds.ts, `num`), so it falls a good while, some nine seconds: pages
  // drawn in software, two games at once, answer slowly.
  await lead.page.evaluate(() => (window as unknown as { __daveItem: (what: string, x: number, z: number, y: number) => void }).__daveItem('fast', 0, 0, 990));
  // It falls on, smoothly, on the other's screen too, between the leader's frames: even with none coming for a while,
  // as from a page busy (here, held up for two seconds: not so long that the other takes over the lead).
  await expect.poll(async () => (await view(other))!.item?.y ?? 999, { timeout: 10_000, message: `${other.name} sees it fall` }).toBeLessThan(980);
  // The other's page looks at every frame it draws for a while, and the leader's is held up within it: by the clock both
  // pages share, so only the frames drawn while it was held up count, whenever each began.
  const [falling, held] = await Promise.all([
    other.page.evaluate(() => new Promise<{ t: number; y: number }[]>((done) => {
      const seen: { t: number; y: number }[] = [], until = performance.now() + 3000;
      const look = () => { seen.push({ t: Date.now(), y: (window as unknown as { __daveGame: () => GameView }).__daveGame().item?.y ?? -1 }); if (performance.now() < until) requestAnimationFrame(look); else done(seen); };
      requestAnimationFrame(look);
    })),
    (async () => {
      await lead.page.waitForTimeout(300);
      return lead.page.evaluate(() => { const from = Date.now(), until = performance.now() + 2000; while (performance.now() < until); return { from, to: Date.now() }; });
    })(),
  ]);
  // Its last frames on the way (sent before it was held up) come in a moment: after them, none.
  const quiet = falling.filter((f) => f.t >= held.from + 150 && f.t <= held.to).map((f) => f.y);
  const drawn = falling.map((f) => `${f.t - held.from}:${f.y}`).join(', ');
  expect(quiet.length, `frames drawn while it was held up: ${drawn}`).toBeGreaterThanOrEqual(2);
  expect(Math.min(...quiet), `in the air all along: ${drawn}`).toBeGreaterThan(0);
  // Lower by the last of them than by the first: it falls on, though no frame of the leader's came.
  expect(quiet.at(-1)!, `heights drawn: ${drawn}`).toBeLessThan(quiet[0]!);
});

test('Bonk with the mouse: the ball rolls to where it is held and stops there, and the right button dashes', async ({ crowd }) => {
  test.setTimeout(90_000);
  const alice = await open(crowd, 'Alice');
  await needHooks(alice);
  await alice.join();
  await alice.startGame('Bonk');
  await expect.poll(async () => (await view(alice))?.phase, { timeout: 30_000 }).toBe('wait');

  // No toggle: on a desktop the mouse steers beside the keys, from the start.
  const game = tile(alice).locator('.bonk');
  await expect(game.getByRole('button', { name: /Controls/ })).toHaveCount(0);
  const box = (await game.boundingBox())!;
  const from = (await view(alice))!.me;

  // Held right of the middle, on the floe, the ball rolls there and stops on the spot. The spot stays under the mouse,
  // a wobble or not: with the camera following the ball a little, it would go on ahead of the ball, off the floe.
  await alice.page.mouse.move(box.x + box.width * 0.65, box.y + box.height / 2);
  await alice.page.mouse.down();
  await expect.poll(async () => (await view(alice))!.aim).not.toBeNull();
  const spot = (await view(alice))!.aim!;
  expect(spot.x).toBeGreaterThan(from.x + 2);
  await expect.poll(async () => { const v = (await view(alice))!; return Math.hypot(v.me.x - spot.x, v.me.z - spot.z); }, { timeout: 5000 }).toBeLessThan(0.3);
  await alice.page.mouse.move(box.x + box.width * 0.65 + 1, box.y + box.height / 2);
  await alice.page.mouse.move(box.x + box.width * 0.65, box.y + box.height / 2);
  await alice.page.waitForTimeout(1000);
  const there = (await view(alice))!;
  expect(Math.hypot(there.aim!.x - spot.x, there.aim!.z - spot.z)).toBeLessThan(0.05);
  expect(there.me.alive).toBe(true);
  expect(Math.hypot(there.me.x - spot.x, there.me.z - spot.z)).toBeLessThan(0.3); // stopped on it, not swinging round it
  await alice.page.mouse.up();
  await expect.poll(async () => (await view(alice))!.aim).toBeNull();

  // The right button, left of the middle: a dash that way (and on, off the floe: a dash goes some 15).
  expect((await view(alice))!.me.lastDash).toBeNull();
  await alice.page.mouse.click(box.x + box.width * 0.3, box.y + box.height / 2, { button: 'right' });
  await expect.poll(async () => (await view(alice))!.me.lastDash?.vx ?? 0, { timeout: 5000 }).toBeLessThan(-10);
});

test('regression: Bonk in fullscreen on a phone fills the whole screen, not the top of it', async ({ crowd, browserName }) => {
  // Report of 23 Nov 2026, Android Chrome, 360x755: fullscreen covered only the top half. A phone's layout gives the game
  // a set height in the page (62vh), and that height went into fullscreen with it.
  test.skip(browserName !== 'chromium', 'headless Firefox does not grant fullscreen');
  const phone = { width: 360, height: 755 };
  const alice = await open(crowd, 'Alice', phone);
  await alice.join();
  await alice.startGame('Bonk');
  const game = tile(alice).locator('.bonk');
  await expect(game).toBeVisible();
  await tile(alice).getByRole('button', { name: 'Fullscreen' }).click();
  await expect.poll(() => alice.page.evaluate(() => document.fullscreenElement?.matches('.game') ?? false)).toBe(true);
  await expect.poll(async () => { const b = await game.boundingBox(); return b && { top: Math.round(b.y), bottom: Math.round(b.y + b.height) }; })
    .toEqual({ top: 0, bottom: phone.height });
  // And back in the page, the tile has its height there again.
  await tile(alice).getByRole('button', { name: 'Leave fullscreen' }).click();
  await expect.poll(async () => Math.round((await game.boundingBox())?.height ?? 0)).toBe(Math.round(phone.height * 0.62));
});

test('regression: Bonk in fullscreen on a phone is as clear as in the page, not fogged over', async ({ crowd, browserName }) => {
  // Seen on a phone, 24 Nov 2026, once fullscreen filled the screen: the floe and the balls under a white haze. A tall
  // screen sets the camera further back to keep the floe's width in sight, and the fog stayed where it was.
  test.skip(browserName !== 'chromium', 'headless Firefox does not grant fullscreen');
  test.setTimeout(90_000);
  const alice = await open(crowd, 'Alice', { width: 360, height: 755 });
  await needHooks(alice);
  await alice.join();
  await alice.startGame('Bonk');
  await expect.poll(async () => (await view(alice))?.phase, { timeout: 30_000 }).toBe('wait');
  // A spot on the floe away from my ball, as the screen shows it: its colour, from a screenshot (the canvas keeps no frame to read).
  const floe = async () => {
    const me = (await view(alice))!.me;
    const at = await alice.page.evaluate(([x, z]) => (window as unknown as { __daveScreen: (x: number, z: number) => { x: number; y: number } }).__daveScreen(x!, z!), [me.x > 0 ? -4 : 4, 0]);
    const png = (await alice.page.screenshot({ clip: { x: Math.round(at.x) - 2, y: Math.round(at.y) - 2, width: 4, height: 4 } })).toString('base64');
    return alice.page.evaluate(async (src) => {
      const img = new Image();
      img.src = `data:image/png;base64,${src}`;
      await img.decode();
      const c = document.createElement('canvas');
      c.width = img.width; c.height = img.height;
      const g = c.getContext('2d')!;
      g.drawImage(img, 0, 0);
      return Array.from(g.getImageData(1, 1, 1, 1).data.slice(0, 3));
    }, png);
  };
  await alice.page.waitForTimeout(500); // a frame drawn: before it, the camera projects nothing
  const inPage = await floe();
  await tile(alice).getByRole('button', { name: 'Fullscreen' }).click();
  await expect.poll(() => alice.page.evaluate(() => document.fullscreenElement?.matches('.game') ?? false)).toBe(true);
  await expect.poll(async () => Math.round((await tile(alice).locator('.bonk').boundingBox())?.height ?? 0)).toBe(755);
  await alice.page.waitForTimeout(500); // a few frames drawn at the new size
  const full = await floe();
  for (let i = 0; i < 3; i++) expect(Math.abs(full[i]! - inPage[i]!), `channel ${i}: ${inPage} in the page, ${full} in fullscreen`).toBeLessThanOrEqual(8);
});

test('Bonk: the last two to fall together share the round, a photo finish on both screens', async ({ crowd }) => {
  test.setTimeout(90_000);
  const alice = await open(crowd, 'Alice');
  await needHooks(alice);
  const bob = await open(crowd, 'Bob');
  await alice.join();
  await bob.join();
  await alice.startGame('Bonk');
  await tile(bob).click();
  for (const f of [alice, bob]) await expect.poll(async () => { const v = await view(f); return v?.phase === 'play' && v.round === 1 && v.connected === 1; }, { timeout: 45_000 }).toBe(true);
  const aliceWho = (await view(bob))!.others[0]!.key.slice(0, 11);
  const bobWho = (await view(alice))!.others[0]!.key.slice(0, 11);

  // Both off the floe at once, by the clock both pages share: neither wins it alone, both do. The leader counts each fall a
  // frame or two late, and a page drawing in software takes up to half a second for one (CI, 2026-11-26: counted more
  // than TIE_MS apart, a win): the window is widened here, whoever leads. Its own sums are test/game.test.ts's.
  await Promise.all([alice, bob].map((f) => f.page.evaluate(() => (window as unknown as { __daveTie: (ms: number) => void }).__daveTie(3000))));
  const at = Date.now() + 1500;
  await Promise.all([alice, bob].map((f) => f.page.evaluate((at) => (window as unknown as { __daveFall: (at: number) => void }).__daveFall(at), at)));
  // Said big for a few seconds, and who shares it over it: looked at on both pages at once, before the next round.
  await Promise.all([{ f: alice, shared: 'You and Bob share the round' }, { f: bob, shared: 'You and Alice share the round' }].map(async ({ f, shared }) => {
    await expect.poll(async () => { const v = (await view(f))!; return { tied: v.tied, winner: v.winner, wins: v.wins }; }, { timeout: 15_000, message: `${f.name} sees the tie` })
      .toEqual({ tied: [aliceWho, bobWho].sort(), winner: null, wins: { [aliceWho]: 1, [bobWho]: 1 } });
    await expect(tile(f).locator('.bonk-banner')).toHaveText('📸 Photo finish!');
    await expect(tile(f).locator('.bonk-toast')).toHaveText(shared);
  }));
  // A win each, in either order: they have as many.
  await expect(tile(alice).locator('.bonk-board li')).toHaveCount(2);
  for (const won of ['You 🏆', 'Bob 🏆']) await expect(tile(alice).locator('.bonk-board li', { hasText: won })).toHaveCount(1);
  // The next round starts with no tie.
  for (const f of [alice, bob]) await expect.poll(async () => { const v = (await view(f))!; return v.round === 2 && v.tied.length === 0; }, { timeout: 15_000 }).toBe(true);
});

test('Bonk: one who fell off blows a wind the way they choose, every ten seconds, and it pushes the balls still on the floe', async ({ crowd }) => {
  test.setTimeout(150_000);
  const alice = await open(crowd, 'Alice');
  await needHooks(alice);
  const bob = await open(crowd, 'Bob');
  const carol = await open(crowd, 'Carol');
  for (const f of [alice, bob, carol]) await f.join();
  await alice.startGame('Bonk');
  for (const f of [bob, carol]) await tile(f).click();
  // Three pages drawing in software are slow to link (see the tests above).
  const all = [alice, bob, carol];
  for (const f of all) await expect.poll(async () => (await view(f))?.connected, { timeout: 60_000, message: `${f.name}'s game links open` }).toBe(2);
  // All three on the floe in one round's play. One linked after the countdown watches that round (one linked during it is
  // counted in, core/bonk.ts `advance`): it is ended, those in it off the floe (`__daveFall` acts only in a play), so the
  // next has all three.
  await expect.poll(async () => {
    const vs = (await Promise.all(all.map(view))).map((v) => v!);
    if (vs.every((v) => v.phase === 'play' && v.playing && v.me.alive) && new Set(vs.map((v) => v.round)).size === 1) return true;
    if (vs.some((v) => v.phase === 'play' && (!v.playing || !v.me.alive))) await Promise.all(all.map((f) => f.page.evaluate(() => (window as unknown as { __daveFall: () => void }).__daveFall())));
    return false;
  }, { timeout: 90_000, intervals: [1000], message: 'all three play one round' }).toBe(true);

  // Carol falls off: out of the round, she may blow a wind, now. The others stand still.
  const start = (await view(carol))!.me;
  expect(start.blow).toBe(-1);
  await carol.page.evaluate(() => (window as unknown as { __daveFall: () => void }).__daveFall());
  await expect.poll(async () => (await view(carol))!.me.blow, { timeout: 10_000 }).toBe(0);
  await expect(tile(carol).locator('.bonk-banner')).toHaveText('Splash! You are out · blow them a wind 💨');
  const before = await Promise.all([alice, bob].map(async (f) => (await view(f))!.me));
  expect(before.every((m) => m.alive)).toBe(true);

  // She aims it: with the keys first, then with the mouse, moved over the game with no button held, toward where she
  // started, so it blows the two others across the floe, not off its near edge at once.
  // How near the way she would blow is to `to` (1 for the same way), as a turn of a pixel or two allows.
  const along = async (to: { x: number; z: number }) => { const w = (await view(carol))!.me.way; return w ? w.x * to.x + w.z * to.z : -1; };
  await tile(carol).locator('.bonk').focus();
  await carol.page.keyboard.down('ArrowLeft');
  await expect.poll(() => along({ x: -1, z: 0 }), { message: 'the keys aim it' }).toBeGreaterThan(0.999);
  await carol.page.keyboard.up('ArrowLeft');
  const l = Math.hypot(start.x, start.z);
  const way = { x: start.x / l, z: start.z / l };
  const spot = await carol.page.evaluate(([x, z]) => (window as unknown as { __daveScreen: (x: number, z: number) => { x: number; y: number } }).__daveScreen(x!, z!), [start.x, start.z]);
  await carol.page.mouse.move(spot.x, spot.y);
  await expect.poll(() => along(way), { message: 'the mouse aims it' }).toBeGreaterThan(0.995);
  // Alice's and Bob's pages: how far their ball went that way at most, and what their toast said.
  type Watched = { moved: number; toasts: string[] };
  await Promise.all([alice, bob].map((f, i) => f.page.evaluate(({ from, way }) => {
    const w: Watched = { moved: -Infinity, toasts: [] };
    (window as unknown as { __watched: Watched }).__watched = w;
    const until = performance.now() + 30_000;
    const look = () => {
      const m = (window as unknown as { __daveGame: () => GameView }).__daveGame().me;
      w.moved = Math.max(w.moved, (m.x - from.x) * way.x + (m.z - from.z) * way.z);
      const t = document.querySelector('.bonk-toast')?.textContent;
      if (t && !w.toasts.includes(t)) w.toasts.push(t);
      if (performance.now() < until) requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  }, { from: { x: before[i]!.x, z: before[i]!.z }, way })));
  // A click there blows it, and Space right after does nothing, not for ten seconds. Every page here draws a frame in
  // up to half a second or more, and the round ends once the gust has blown one off: so what each page shows is recorded
  // in that page (above, and here), and read afterwards.
  const blew = await carol.page.evaluate(async (spot) => {
    const host = document.querySelector('.bonk')!;
    const frame = () => new Promise((done) => requestAnimationFrame(done));
    const at = { clientX: spot.x, clientY: spot.y, pointerType: 'mouse', pointerId: 1, bubbles: true };
    host.dispatchEvent(new PointerEvent('pointerdown', { ...at, button: 0, buttons: 1 }));
    window.dispatchEvent(new PointerEvent('pointerup', { ...at, button: 0, buttons: 0 }));
    // The game's frame comes before this one's: the click has blown by now, and Space is pressed after it.
    await frame();
    const second = performance.now();
    host.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', bubbles: true }));
    await frame();
    const since = performance.now() - second;
    const me = (window as unknown as { __daveGame: () => GameView }).__daveGame().me;
    return { blow: me.blow, since, banner: document.querySelector('.bonk-banner')?.textContent };
  }, spot);
  // Out and waiting to blow again, from the click: Space, had it blown, would have her wait from after `second`.
  expect(blew.blow).toBeGreaterThan(0);
  expect(blew.blow).toBeLessThan(GUST_EVERY_MS - blew.since);
  expect(blew.banner).toMatch(/^Splash! You are out · 💨 again in \d+$/);
  // Both are told who blew it, and both balls go the way she aimed.
  for (const f of [alice, bob]) {
    await expect.poll(async () => { const w = await f.page.evaluate(() => (window as unknown as { __watched: Watched }).__watched); return { blown: w.moved > 2, told: w.toasts.includes('Carol blew a wind 💨') }; }, { timeout: 20_000, message: `${f.name} is blown her way, and told` })
      .toEqual({ blown: true, told: true });
  }
});

test('Bonk maps: the first rounds are played on the star, and a hole in it swallows the ball over it, out of the round', async ({ crowd }) => {
  test.setTimeout(90_000);
  const alice = await open(crowd, 'Alice');
  await needHooks(alice);
  const bob = await open(crowd, 'Bob');
  await alice.join();
  await bob.join();
  // The maps in turn, as friends play them, with no hole until this test puts one (fixtures.ts plays the floe).
  for (const f of [alice, bob]) await f.page.evaluate(() => { (window as unknown as { __daveArena: unknown }).__daveArena = { hole: false }; });
  await alice.startGame('Bonk');
  await tile(bob).click();
  for (const f of [alice, bob]) await expect.poll(async () => { const v = await view(f); return v?.phase === 'play' && v.round === 1 && v.connected === 1; }, { timeout: 45_000 }).toBe(true);
  for (const f of [alice, bob]) {
    expect((await view(f))!.map).toBe('star');
    await expect(tile(f).locator('.bonk-map')).toHaveText('⭐ Star · 1/5');
  }
  const bobWho = (await view(alice))!.others[0]!.key.slice(0, 11);

  // A hole opens where Alice stands: she falls through it, and Bob wins, on both screens.
  const { x, z } = (await view(alice))!.me;
  for (const f of [alice, bob]) await f.page.evaluate((at) => { (window as unknown as { __daveArena: unknown }).__daveArena = { hole: at }; }, { x, z });
  await expect.poll(async () => (await view(alice))!.me.alive, { timeout: 10_000 }).toBe(false);
  for (const f of [alice, bob]) {
    await expect.poll(async () => { const v = (await view(f))!; return { winner: v.winner, hole: v.hole && { x: v.hole.x, z: v.hole.z } }; }, { timeout: 15_000, message: `${f.name} sees Bob win` })
      .toEqual({ winner: bobWho, hole: { x, z } });
  }
  await expect(tile(alice).locator('.bonk-banner')).toHaveText('🏆 Bob wins!');
});
