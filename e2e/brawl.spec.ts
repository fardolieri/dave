import { expect, needHooks, test, type Friend } from './fixtures';
import { ARENA_W, EXIT_ZONE, type BrawlView, type FoeKind, type ItemKind } from '../src/core/brawl';

// Puff Puff Pow (core/brawl.ts, client/brawl.ts): fighters picked, a round started by one Start for everyone, a foe
// punched down, the arrow that shows once enough are down, the next arena only once everyone walks over, a weapon picked
// up and fired, a special, the boss put down and the stage cleared on both screens; and on a phone, the stick and buttons
// under the scene. The foes and items come by the leader's dice; here the leader's app is told to send none of its own
// and to put these where the test wants (`window.__daveBrawl`). How long a round takes is test/brawl.test.ts's.
// E2E_SHOTS=<dir> keeps a screenshot of each step there, to look at.

const tile = (f: Friend) => f.page.locator('.shares .game[data-game="brawl"]');
const view = (f: Friend) => f.page.evaluate(() => (window as unknown as { __daveGame?: () => BrawlView }).__daveGame?.() ?? null);
type Hooks = {
  calm: (on?: boolean) => void; spawn: (kind: FoeKind, x: number, y: number, hp?: number) => number; item: (kind: ItemKind, x: number, y: number) => number;
  quota: (n: number) => void; boss: (hp: number, x?: number) => void; place: (x: number, y: number) => void; mp: (v: number) => void;
};
/** A hook of the game's on a friend's page (`window.__daveBrawl`). */
const hook = <K extends keyof Hooks>(f: Friend, name: K, ...args: Parameters<Hooks[K]>) =>
  f.page.evaluate(([n, a]) => (((window as unknown as { __daveBrawl: Record<string, (...x: unknown[]) => unknown> }).__daveBrawl)[n]!)(...a), [name, args] as const);
const shots = process.env['E2E_SHOTS'];
const shot = async (f: Friend, name: string) => { if (shots) await f.page.screenshot({ path: `${shots}/${f.name}-${name}.png` }); };
/** Presses a key a few times, a moment apart: a page drawing in software takes its keys late (ticket 93). */
async function press(f: Friend, key: string, times = 1): Promise<void> {
  for (let i = 0; i < times; i++) { await f.page.keyboard.press(key); await f.page.waitForTimeout(160); }
}

test('Puff Puff Pow: fighters picked, one Start for both, a foe down, the arrow, the next arena with everyone, a weapon, a special, the boss and the stage cleared', async ({ crowd }) => {
  test.setTimeout(180_000);
  const alice = await crowd.open('Alice');
  await needHooks(alice);
  const bob = await crowd.open('Bob');
  await alice.join();
  await bob.join();

  // Alice starts it from the call: nine fighters to pick from.
  await alice.page.getByRole('button', { name: /Play Puff Puff Pow/ }).click();
  await expect(tile(alice).getByRole('radio')).toHaveCount(9);
  await tile(alice).getByRole('radio', { name: /Bongzilla/ }).click();
  await expect(tile(alice).getByRole('radio', { name: /Bongzilla/ })).toHaveAttribute('aria-checked', 'true');
  await expect(tile(alice)).toContainText('Bubble Quake');
  await shot(alice, '1-pick');
  await expect(tile(bob)).toContainText('1 friend plays. Click to play');
  await tile(bob).click();
  // Bob picks from the keyboard: the card keeps the focus, and his keys still reach the game once Alice starts it.
  await tile(bob).getByRole('radio', { name: /Packo/ }).focus();
  await bob.page.keyboard.press('Enter');
  await expect(tile(bob).getByRole('radio', { name: /Packo/ })).toHaveAttribute('aria-checked', 'true');
  for (const f of [alice, bob]) await expect.poll(async () => (await view(f))?.connected, { timeout: 30_000, message: `${f.name}'s game link opens` }).toBe(1);
  await expect(tile(alice).locator('.brawl-crew')).toContainText('Packo');

  // One Start, and both play.
  await tile(alice).getByRole('button', { name: 'Start!' }).click();
  for (const f of [alice, bob]) await expect.poll(async () => { const v = await view(f); return v?.phase === 'play' && v.playing; }, { timeout: 20_000, message: `${f.name} plays` }).toBe(true);
  await expect.poll(async () => { const [a, b] = [await view(alice), await view(bob)]; return a?.leader != null && a.leader === b?.leader; }, { timeout: 15_000, message: 'the same leader for both' }).toBe(true);
  expect((await view(alice))!.me.c).toBe('bong');
  await expect.poll(async () => (await view(alice))!.others[0]?.c).toBe('pack');
  const lead = (await view(alice))!.leading ? alice : bob;
  await hook(lead, 'calm');
  await hook(lead, 'quota', 1);

  // A foe right in front of Alice: punched down, and the arrow shows on both screens.
  await tile(alice).locator('.brawl').click();
  const a0 = (await view(alice))!.me;
  await hook(lead, 'spawn', 'jogger', a0.x + 55, a0.y, 30);
  await expect.poll(async () => (await view(alice))!.world.foes.length, { message: 'Alice sees the foe' }).toBe(1);
  await shot(alice, '2-foe');
  await expect.poll(async () => { await press(alice, 'KeyJ'); return (await view(bob))!.world.kills; }, { timeout: 20_000, message: 'the foe goes down' }).toBe(1);
  for (const f of [alice, bob]) await expect.poll(async () => (await view(f))!.world.go, { message: `${f.name} sees the arrow` }).toBe(true);
  expect(Object.values((await view(lead))!.world.kos)).toEqual([1]);
  await shot(bob, '3-arrow');

  // Alice walks to the arrow alone: the next arena waits for Bob.
  await alice.page.keyboard.down('ArrowRight');
  await expect.poll(async () => (await view(alice))!.me.x, { timeout: 15_000, message: 'Alice walks to the right edge' }).toBeGreaterThan(ARENA_W - EXIT_ZONE);
  await alice.page.keyboard.up('ArrowRight');
  await alice.page.waitForTimeout(1500);
  expect((await view(alice))!.world.arena).toBe(0);
  await shot(alice, '4-waiting');
  await bob.page.keyboard.down('ArrowRight');
  for (const f of [bob, alice]) await expect.poll(async () => (await view(f))!.world.arena, { timeout: 20_000, message: `${f.name} is in the next arena` }).toBe(1);
  await bob.page.keyboard.up('ArrowRight');
  // Each starts the new arena from its left, and stands while the screen goes over to it.
  await expect.poll(async () => (await view(bob))!.me.x, { timeout: 5000 }).toBeLessThan(300);

  // A pistol falls by Bob: he picks it up and fires, and Alice sees it in his hand.
  const b1 = (await view(bob))!.me;
  await hook(lead, 'item', 'pistol', b1.x, b1.y);
  await expect.poll(async () => (await view(bob))!.world.items.length, { message: 'the pistol is there for Bob' }).toBe(1);
  await expect.poll(async () => { await press(bob, 'KeyJ'); return (await view(bob))!.me.w; }, { timeout: 10_000, message: 'Bob picks up the pistol' }).toBe('pistol');
  await expect.poll(async () => (await view(alice))!.others[0]?.w, { message: 'Alice sees the pistol in his hand' }).toBe('pistol');
  await expect.poll(async () => (await view(alice))!.world.items.length, { message: 'it is gone from the ground' }).toBe(0);
  await press(bob, 'KeyJ', 2);
  await expect.poll(async () => (await view(bob))!.me.am).toBeLessThan(12);
  await shot(bob, '5-pistol');

  // Alice's special: Bubble Quake knocks down a foe beside her.
  const a2 = (await view(alice))!.me;
  await hook(alice, 'mp', 100);
  await hook(lead, 'spawn', 'patch', a2.x - 60, a2.y, 200);
  await expect.poll(async () => (await view(alice))!.world.foes.length).toBe(1);
  await tile(alice).locator('.brawl').click();
  await press(alice, 'KeyL');
  await expect.poll(async () => (await view(alice))!.me.mp, { message: 'the special costs her puff' }).toBeLessThan(70);
  await expect.poll(async () => (await view(lead))!.world.foes[0]?.hp ?? 200, { message: 'the quake hits the foe' }).toBeLessThan(200);
  await shot(alice, '6-special');

  // The boss: put down, and the stage is cleared for both.
  await hook(lead, 'boss', 40, 400);
  // Placed once her app has taken her to the boss's arena, which starts her at its left.
  await expect.poll(async () => { const v = (await view(alice))!; return v.world.arena === 3 && v.world.foes.some((e) => e.kind === 'janitor'); }, { message: 'Alice sees the boss' }).toBe(true);
  await hook(alice, 'place', 340, 95);
  await expect.poll(async () => (await view(alice))!.me.x).toBe(340);
  await shot(alice, '7-boss');
  await expect.poll(async () => { await press(alice, 'KeyJ'); return (await view(bob))!.phase; }, { timeout: 30_000, message: 'the boss goes down' }).toBe('over');
  for (const f of [alice, bob]) await expect.poll(async () => (await view(f))!.world.outcome).toBe(1);
  await expect(tile(bob).locator('.brawl-title')).toHaveText('Stage cleared! 🏆');
  const wins = (await view(alice))!.wins;
  expect(Object.values(wins)).toEqual([1, 1]);
  await shot(bob, '8-cleared');
  // And back to picking, for the next stage.
  for (const f of [alice, bob]) await expect.poll(async () => (await view(f))!.phase, { timeout: 20_000 }).toBe('wait');
  await expect(tile(alice).getByRole('button', { name: 'Start!' })).toBeVisible();
  // The next round plays the next stage, the one after the stage they cleared.
  await tile(alice).getByRole('button', { name: 'Start!' }).click();
  for (const f of [alice, bob]) await expect.poll(async () => { const v = (await view(f))!; return v.phase !== 'wait' ? v.world.stage : -1; }).toBe(1);
});

test('Puff Puff Pow on a phone: picked and started by touch, the stick and buttons under the scene, a jump and a punch', async ({ crowd }) => {
  test.setTimeout(120_000);
  const alice = await crowd.open('Alice', { viewport: { width: 390, height: 844 }, hasTouch: true });
  await needHooks(alice);
  await alice.join();
  // Its button is under the audio settings, further down the page than the screen: the game shows from its top all the same.
  const call = await alice.callControls();
  await call.getByRole('button', { name: 'Audio settings' }).click();
  await expect(call.locator('.panel')).toBeVisible();
  await call.getByRole('button', { name: /Play Puff Puff Pow/ }).click();
  await expect(alice.page.locator('.strip-box'), 'the call folds to give the game the screen').toHaveCount(0);
  await expect.poll(async () => { const [row, game] = [(await alice.page.locator('.callstrip').boundingBox())!, (await tile(alice).boundingBox())!]; return game.y - row.y - row.height; }).toBeGreaterThanOrEqual(0);
  await tile(alice).getByRole('radio', { name: /Cloud Chad/ }).tap();
  await expect(tile(alice).getByRole('radio', { name: /Cloud Chad/ })).toHaveAttribute('aria-checked', 'true');
  await shot(alice, 'phone-1-pick');
  // Alone is enough: a beat 'em up plays solo too.
  await tile(alice).getByRole('button', { name: 'Start!' }).tap();
  await expect.poll(async () => { const v = await view(alice); return v?.phase === 'play' && v.playing; }, { timeout: 20_000 }).toBe(true);
  await hook(alice, 'calm');
  const game = tile(alice).locator('.brawl');
  await expect(game).toHaveClass(/brawl-below/);
  const pad = { hit: tile(alice).getByRole('button', { name: 'Hit' }), jump: tile(alice).getByRole('button', { name: 'Jump' }), special: tile(alice).getByRole('button', { name: 'Special' }) };
  for (const b of Object.values(pad)) await expect(b).toBeVisible();
  // The whole game in sight, its buttons above the message box.
  const composer = (await alice.page.getByPlaceholder(/^Message /).boundingBox())!;
  await expect.poll(async () => { const j = (await pad.jump.boundingBox())!; return j.y + j.height <= composer.y; }, { message: 'the buttons are above the message box' }).toBe(true);
  // The buttons sit under the scene, not over it.
  const box = (await game.boundingBox())!;
  const hitBox = (await pad.hit.boundingBox())!;
  const scene = (box.width / 560) * 450;
  expect(hitBox.y).toBeGreaterThan(box.y + scene - 2);
  await shot(alice, 'phone-2-play');

  await pad.jump.tap();
  await expect.poll(async () => (await view(alice))!.me.z, { timeout: 5000, intervals: [30], message: 'a tap on Jump jumps' }).toBeGreaterThan(5);
  const me = (await view(alice))!.me;
  await hook(alice, 'spawn', 'jogger', me.x + 50, me.y, 100);
  await expect.poll(async () => { await pad.hit.tap(); return (await view(alice))!.world.foes[0]?.hp ?? 100; }, { timeout: 15_000, message: 'a tap on Hit punches the foe' }).toBeLessThan(100);
  // The stick: a thumb dragged right, on the left of the scene, walks her right.
  const x0 = (await view(alice))!.me.x;
  const at = { x: box.x + 60, y: box.y + scene / 2 };
  // Real touches in Chromium (CDP); Firefox has no CDP, so there the touch's pointer events, as the page would get them.
  const cdp = await alice.page.context().newCDPSession(alice.page).catch(() => null);
  const touch = async (type: 'start' | 'move' | 'end', x: number) => {
    if (cdp) {
      const cdpType = ({ start: 'touchStart', move: 'touchMove', end: 'touchEnd' } as const)[type];
      await cdp.send('Input.dispatchTouchEvent', { type: cdpType, touchPoints: type === 'end' ? [] : [{ x, y: at.y, id: 1 }] });
      return;
    }
    await alice.page.evaluate(({ type, x, y }) => {
      const name = ({ start: 'pointerdown', move: 'pointermove', end: 'pointerup' } as const)[type];
      const target = type === 'start' ? document.elementFromPoint(x, y)! : document;
      target.dispatchEvent(new PointerEvent(name, { bubbles: true, cancelable: true, pointerId: 7, pointerType: 'touch', isPrimary: true, clientX: x, clientY: y }));
    }, { type, x, y: at.y });
  };
  await touch('start', at.x);
  for (let i = 1; i <= 5; i++) await touch('move', at.x + i * 10);
  await expect.poll(async () => (await view(alice))!.me.x, { timeout: 5000, message: 'the stick walks her right' }).toBeGreaterThan(x0 + 30);
  await touch('end', at.x + 50);
  await shot(alice, 'phone-3-fight');
});

test('regression: Puff Puff Pow in fullscreen: the tile\'s buttons take a tap while a fighter is picked, and the game lies between its head and its bar', async ({ crowd, browserName }) => {
  // Report of 11 Dec 2026, Firefox for Android: in fullscreen neither Leave fullscreen nor Leave game did anything. The
  // tile's head and bar lie over the game there, and the picking screen, a layer of the game's above them in the stack,
  // lay over both: a tap on a button of theirs was a tap on it. In every browser; a phone has no Escape to leave by.
  test.skip(browserName !== 'chromium', 'headless Firefox does not grant fullscreen');
  const alice = await crowd.open('Alice', { viewport: { width: 414, height: 851 }, hasTouch: true });
  await alice.join();
  await (await alice.callControls()).getByRole('button', { name: /Play Puff Puff Pow/ }).click();
  await expect(tile(alice).getByRole('button', { name: 'Start!' })).toBeVisible();
  const full = () => alice.page.evaluate(() => document.fullscreenElement?.matches('.game') ?? false);
  await tile(alice).getByRole('button', { name: 'Fullscreen' }).tap();
  await expect.poll(full).toBe(true);
  await tile(alice).getByRole('button', { name: 'Leave fullscreen' }).tap();
  await expect.poll(full).toBe(false);

  // All of the game is in sight between the two: the picking screen's title, the bars along the top of its scene, the
  // buttons at its foot.
  await tile(alice).getByRole('button', { name: 'Fullscreen' }).tap();
  await expect.poll(full).toBe(true);
  await expect.poll(async () => {
    const [head, bar, game] = await Promise.all(['.share-head', '.share-bar', '.brawl'].map(async (part) => (await tile(alice).locator(part).boundingBox())!));
    return game!.y >= head!.y + head!.height - 1 && game!.y + game!.height <= bar!.y + 1;
  }, { message: 'the game lies between the head and the bar' }).toBe(true);
  await shot(alice, 'fullscreen-pick');
  await tile(alice).getByRole('button', { name: 'Leave game' }).tap();
  await expect(tile(alice)).toHaveCount(0);
  await expect.poll(full).toBe(false);
});
