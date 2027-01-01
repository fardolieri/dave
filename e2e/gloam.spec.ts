import { expect, needHooks, test, type Friend } from './fixtures';

// GLOAM (client/gloam.ts): friends walk one island, and see each other on it. What it looks like is looked at, not tested.

type Hooks = { me: () => { x: number; z: number }; others: () => string[]; persons: () => number[]; turned: () => { sky: string | null }; put: (x: number, z: number, yaw: number, pitch: number) => void; fells: () => { tree: number; hits: number }[]; ship: () => { x: number; z: number; mine: boolean; seat: number; taken: number[] } };
const ask = <T>(f: Friend, get: (g: Hooks) => T): Promise<T | null> => f.page.evaluate((src) => { const g = (window as unknown as { __gloam?: unknown }).__gloam; return g ? (new Function('g', `return (${src})(g)`)(g) as never) : null; }, get.toString());

test('GLOAM: two friends are on the same island, one walks, and a sky turned by one is turned for both', async ({ crowd }) => {
  test.setTimeout(300_000);
  const alice = await crowd.open('Alice'), bob = await crowd.open('Bob');
  await needHooks(alice);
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
  await alice.page.locator('.gloam').getByRole('button', { name: 'Weather' }).click();
  await expect.poll(() => ask(bob, (g) => g.turned().sky), { timeout: 60_000 }).toBe('fog');

  // Alice is somebody else from now on, and Bob sees whom.
  await alice.page.locator('.game .bonk').focus();
  await alice.page.keyboard.press('5');
  await expect.poll(() => ask(bob, (g) => g.persons().length), { timeout: 60_000, message: 'Bob hears who Alice is' }).toBe(1);

  // Alice takes her axe to the tree by the fire; Bob's stands struck too.
  await ask(alice, (g) => g.put(-6.5, -1.1, Math.PI / 2, 0));
  await alice.page.locator('.game .bonk').focus();
  await alice.page.keyboard.down('x');
  await expect.poll(async () => (await ask(bob, (g) => g.fells()))!.length, { timeout: 60_000, message: 'Bob hears of the tree' }).toBe(1);
  await alice.page.keyboard.up('x');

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

test('GLOAM in fullscreen: its buttons are clear of the bar over the picture', async ({ crowd, browserName }) => {
  test.skip(browserName !== 'chromium', 'headless Firefox does not grant fullscreen');
  test.setTimeout(240_000);
  const alice = await crowd.open('Alice');
  alice.expectWarning(/Failed to create WebGL context/);
  alice.expectWarning(/GPU stall due to ReadPixels/);
  await alice.join();
  await alice.startGame('GLOAM');
  const tile = alice.page.locator('.shares .game');
  await tile.getByRole('button', { name: 'Fullscreen' }).click();
  await expect.poll(() => alice.page.evaluate(() => document.fullscreenElement?.matches('.game') ?? false)).toBe(true);
  // A click that the bar over it would take never arrives.
  await tile.getByRole('button', { name: 'Lamp' }).click({ trial: true, timeout: 60_000 });
  await tile.getByRole('button', { name: 'Leave game' }).click({ trial: true, timeout: 60_000 });
});
