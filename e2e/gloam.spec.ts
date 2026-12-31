import { expect, needHooks, test, type Friend } from './fixtures';

// GLOAM (client/gloam.ts): friends walk one island, and see each other on it. What it looks like is looked at, not tested.

type Hooks = { me: () => { x: number; z: number }; others: () => string[]; turned: () => { sky: string | null } };
const ask = <T>(f: Friend, get: (g: Hooks) => T): Promise<T | null> => f.page.evaluate((src) => { const g = (window as unknown as { __gloam?: unknown }).__gloam; return g ? (new Function('g', `return (${src})(g)`)(g) as never) : null; }, get.toString());

test('GLOAM: two friends are on the same island, one walks, and a sky turned by one is turned for both', async ({ crowd }) => {
  test.setTimeout(240_000);
  const alice = await crowd.open('Alice'), bob = await crowd.open('Bob');
  await needHooks(alice);
  for (const f of [alice, bob]) {
    f.expectWarning(/Failed to create WebGL context/);
    f.expectWarning(/GPU stall due to ReadPixels/);
    await f.join();
  }
  await alice.startGame('GLOAM');
  await expect(alice.page.locator('.gloam-world')).toBeVisible({ timeout: 60_000 });
  await bob.page.locator('.shares .game').click();
  for (const f of [alice, bob]) await expect.poll(() => ask(f, (g) => g.others().length), { timeout: 90_000, message: `${f.name} sees the other` }).toBe(1);
  const from = (await ask(alice, (g) => g.me()))!;
  await alice.page.locator('.game .bonk').focus();
  await alice.page.keyboard.down('w');
  await expect.poll(async () => { const at = (await ask(alice, (g) => g.me()))!; return Math.hypot(at.x - from.x, at.z - from.z); }, { timeout: 60_000 }).toBeGreaterThan(1);
  await alice.page.keyboard.up('w');
  await alice.page.locator('.gloam').getByRole('button', { name: 'Weather' }).click();
  await expect.poll(() => ask(bob, (g) => g.turned().sky), { timeout: 60_000 }).toBe('fog');
});
