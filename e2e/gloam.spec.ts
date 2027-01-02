import { expect, needHooks, test, type Friend } from './fixtures';

// GLOAM (client/gloam.ts): friends walk one island, and see each other on it. What it looks like is looked at, not tested.

type Hooks = { me: () => { x: number; z: number }; others: () => string[]; persons: () => number[]; turned: () => { sky: string | null }; put: (x: number, z: number, yaw: number, pitch: number) => void; fells: () => { tree: number; hits: number }[]; fires: (wood?: number) => { laid: unknown[] }; bond: () => { can: string | null; rides: boolean; riders: string[] }; ship: () => { x: number; z: number; mine: boolean; seat: number; taken: number[] } };
const ask = <T>(f: Friend, get: (g: Hooks) => T): Promise<T | null> => f.page.evaluate((src) => { const g = (window as unknown as { __gloam?: unknown }).__gloam; return g ? (new Function('g', `return (${src})(g)`)(g) as never) : null; }, get.toString());

test('GLOAM: two friends are on the same island, one walks, and a sky turned by one is turned for both', async ({ crowd }) => {
  test.setTimeout(300_000);
  const alice = await crowd.open('Alice'), bob = await crowd.open('Bob');
  await needHooks(alice);
  // One of the harts is Alice's friend from another day.
  await alice.page.evaluate(() => localStorage.setItem('dave.gloamHart', '1'));
  for (const f of [alice, bob]) {
    f.expectWarning(/Failed to create WebGL context/);
    f.expectWarning(/GPU stall due to ReadPixels/);
    await f.join();
  }
  await alice.startGame('GLOAM');
  await expect(alice.page.locator('.gloam-world')).toBeVisible({ timeout: 120_000 });
  await bob.page.locator('.shares .game').click();
  for (const f of [alice, bob]) await expect.poll(() => ask(f, (g) => g.others().length), { timeout: 90_000, message: `${f.name} sees the other` }).toBe(1);
  const from = (await ask(alice, (g) => g.me()))!;
  await alice.page.locator('.game .bonk').focus();
  await alice.page.keyboard.down('w');
  await expect.poll(async () => { const at = (await ask(alice, (g) => g.me()))!; return Math.hypot(at.x - from.x, at.z - from.z); }, { timeout: 60_000 }).toBeGreaterThan(1);
  await alice.page.keyboard.up('w');
  // The sky is turned from the menu, which Esc opens and shuts.
  await alice.page.keyboard.press('Escape');
  await alice.page.locator('.gloam').getByRole('button', { name: 'Weather' }).click();
  await alice.page.keyboard.press('Escape');
  await expect.poll(() => ask(bob, (g) => g.turned().sky), { timeout: 60_000 }).toBe('fog');

  // Alice is somebody else from now on, and Bob sees whom.
  await alice.page.locator('.game .bonk').focus();
  await alice.page.keyboard.press('5');
  await expect.poll(() => ask(bob, (g) => g.persons().length), { timeout: 60_000, message: 'Bob hears who Alice is' }).toBe(1);

  // Her hart is with her: it comes when she whistles, and carries her, and Bob sees her on it.
  await alice.page.locator('.game .bonk').focus();
  await expect.poll(async () => { const can = await ask(alice, (g) => g.bond().can); if (can === 'call') await alice.page.keyboard.press('e'); return can; }, { timeout: 60_000, message: 'the hart comes' }).toBe('ride');
  await alice.page.keyboard.press('e');
  await expect.poll(() => ask(bob, (g) => g.bond().riders.length), { timeout: 60_000, message: 'Bob sees Alice ride' }).toBe(1);
  await alice.page.keyboard.press('e');
  await expect.poll(() => ask(alice, (g) => g.bond().rides), { timeout: 60_000, message: 'Alice gets off' }).toBe(false);

  // Alice takes her axe to the tree by the fire; Bob's stands struck too.
  await ask(alice, (g) => g.put(-6.5, -1.1, Math.PI / 2, 0));
  await alice.page.locator('.game .bonk').focus();
  await alice.page.keyboard.down('x');
  await expect.poll(async () => (await ask(bob, (g) => g.fells()))!.length, { timeout: 60_000, message: 'Bob hears of the tree' }).toBe(1);
  await alice.page.keyboard.up('x');

  // With wood from a tree she lights a fire, and Bob has it too.
  await ask(alice, (g) => { g.put(74, 102, 2.4, 0); g.fires(1); });
  await expect.poll(async () => { await alice.page.keyboard.press('g'); return (await ask(bob, (g) => g.fires()))!.laid.length; }, { timeout: 60_000, message: 'Bob sees the fire' }).toBe(1);

  // Alice takes the boat's helm and rows out; Bob, who boards after her, sits behind her and goes along.
  const atJetty = (g: Hooks) => g.put(-202, 31.6, 1.5, -0.1);
  await ask(alice, atJetty);
  await alice.page.locator('.gloam-board.near').click();
  await expect.poll(() => ask(alice, (g) => g.ship().seat)).toBe(0);
  await expect.poll(() => ask(bob, (g) => g.ship().taken), { timeout: 60_000 }).toEqual([0]);
  await ask(bob, atJetty);
  await bob.page.locator('.gloam-board.near').click();
  await expect.poll(() => ask(bob, (g) => g.ship().seat)).toBe(1);
  const berth = (await ask(bob, (g) => g.ship()))!;
  await alice.page.keyboard.press('KeyW');
  await expect.poll(async () => { const now = (await ask(bob, (g) => ({ ship: g.ship(), me: g.me() })))!; return Math.hypot(now.ship.x - berth.x, now.ship.z - berth.z) > 3 && Math.hypot(now.me.x - now.ship.x, now.me.z - now.ship.z) < 4; }, { timeout: 90_000, message: 'the boat carries Bob along' }).toBe(true);
  // Its helmsman gone, the boat is his to keep.
  await alice.page.getByRole('button', { name: 'Leave game' }).click();
  await expect.poll(() => ask(bob, (g) => g.ship().mine), { timeout: 60_000, message: 'Bob keeps the boat' }).toBe(true);
});

test('GLOAM in fullscreen is the picture alone: its menu keeps the sound, takes a controller, and is the way out', async ({ crowd, browserName }) => {
  test.skip(browserName !== 'chromium', 'headless Firefox does not grant fullscreen');
  test.setTimeout(240_000);
  const alice = await crowd.open('Alice');
  alice.expectWarning(/Failed to create WebGL context/);
  alice.expectWarning(/GPU stall due to ReadPixels/);
  // Turned down on an earlier day.
  await alice.page.evaluate(() => localStorage.setItem('dave.gloamSound', '0.3'));
  await alice.join();
  await alice.startGame('GLOAM');
  const page = alice.page, tile = page.locator('.shares .game'), menu = tile.getByRole('dialog', { name: 'Menu' });
  const kept = () => page.evaluate(() => localStorage.getItem('dave.gloamSound'));

  // Esc at the game opens the menu; the arrows go through it and move a slider, which is kept; Esc again shuts it.
  await page.locator('.game .bonk').focus();
  await page.keyboard.press('Escape');
  const sound = menu.getByRole('slider', { name: 'Sound' });
  await expect(sound).toHaveValue('0.3');
  await page.keyboard.press('ArrowDown');
  await expect(sound).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await expect(sound).toHaveValue('0.4');
  expect(await kept()).toBe('0.4');
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();

  // Into fullscreen from the menu, which shuts once the screen is the game's. Nothing of dave's lies over the picture there.
  await tile.getByRole('button', { name: 'Menu' }).click();
  await menu.getByRole('button', { name: 'Fullscreen' }).click();
  await expect.poll(() => page.evaluate(() => document.fullscreenElement?.matches('.game') ?? false)).toBe(true);
  await expect(menu).toBeHidden();
  await expect(tile.locator('.share-head')).toBeHidden();
  await expect(tile.locator('.share-bar')).toBeHidden();

  // A controller: its left stick walks, its Start opens the menu.
  const pad = (axes: number[], ...down: number[]) => page.evaluate(([a, d]) => {
    const state = { connected: true, mapping: 'standard', axes: a, buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: d!.includes(i), touched: d!.includes(i), value: d!.includes(i) ? 1 : 0 })) };
    navigator.getGamepads = () => [state as unknown as Gamepad];
  }, [axes, down]);
  const from = (await ask(alice, (g) => g.me()))!;
  await pad([0, -1, 0, 0]);
  await expect.poll(async () => { const at = (await ask(alice, (g) => g.me()))!; return Math.hypot(at.x - from.x, at.z - from.z); }, { timeout: 60_000 }).toBeGreaterThan(1);
  await pad([0, 0, 0, 0], 9);
  await expect(menu).toBeVisible();
  await pad([0, 0, 0, 0]);

  // Out of fullscreen from the menu, and out of the game.
  await menu.getByRole('button', { name: 'Leave fullscreen' }).click();
  await expect.poll(() => page.evaluate(() => document.fullscreenElement === null)).toBe(true);
  await expect(tile.locator('.share-head')).toBeVisible();
  // Esc twice in a row is out of it as well, with the menu shut. (Both from within the page: a slow machine answers each key late.)
  await menu.getByRole('button', { name: 'Fullscreen' }).click();
  await expect.poll(() => page.evaluate(() => document.fullscreenElement !== null)).toBe(true);
  await expect(menu).toBeHidden();
  await page.evaluate(() => { for (let i = 0; i < 2; i++) document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true })); });
  await expect.poll(() => page.evaluate(() => document.fullscreenElement === null)).toBe(true);
  await expect(menu).toBeHidden();

  await tile.getByRole('button', { name: 'Menu' }).click();
  await menu.getByRole('button', { name: 'Leave game' }).click();
  await expect(page.locator('.gloam')).toHaveCount(0);
});
