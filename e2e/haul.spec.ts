import { expect, needHooks, pickTheme, test, themeNames, type Friend } from './fixtures';
import { SPECIES } from '../src/core/haul';
import { parseSkipper } from '../src/core/haulsave';

const tile = (f: Friend) => f.page.locator('.shares [data-game="haul"]');
const button = (f: Friend, name: string | RegExp) => tile(f).getByRole('button', { name, exact: typeof name === 'string' });
const saved = async (f: Friend) => parseSkipper(await f.page.evaluate(() => localStorage.getItem('dave.haul')));
const shots = process.env['E2E_SHOTS'];
async function shot(f: Friend, name: string) {
  if (shots) await tile(f).screenshot({ path: `${shots}/${name}.png` });
}
// Software rendering and headless Firefox without WebGL 2, as in game.spec.ts.
function warnings(f: Friend) {
  f.expectWarning(/^warning: \[JavaScript Warning: "Failed to create WebGL context: WebGL creation failed: \n\* AllowWebgl2:false restricts context creation on this system\. \(\)" \{file: "[^"]+" line: \d+\}\]$/);
  f.expectWarning(/^warning: \[\.WebGL-0x[0-9a-f]+\]GL Driver Message \(OpenGL, Performance, GL_CLOSE_PATH_NV, High\): GPU stall due to ReadPixels( \(this message will no longer repeat\))?$/);
}
// Hold the tide while the two browsers take turns. The meter and the cast below use real time.
const tide = (f: Friend) => f.page.evaluate(() => (window as unknown as { __daveHaulTime: (ms: number) => void }).__daveHaulTime(33000));

test('HAUL: a phone and a desktop reel together, keep the same discovery and cannot collect it twice', async ({ crowd }) => {
  const a = await crowd.open('Alice');
  await needHooks(a);
  const b = await crowd.open('Bob', { viewport: { width: 390, height: 844 }, hasTouch: true });
  warnings(a); warnings(b);
  await a.join();
  await b.join();
  await a.page.getByRole('button', { name: 'Play HAUL' }).click();
  await expect(button(a, 'Cast')).toBeVisible();
  await shot(a, 'solo');
  await tile(b).tap();
  for (const f of [a, b]) await expect(button(f, 'Crew 2')).toBeVisible();
  await shot(b, 'phone');
  await shot(a, 'friends');

  await b.page.setViewportSize({ width: 844, height: 390 });
  await Promise.all([tide(a), tide(b)]);
  await expect(button(b, /Join salvage/)).toBeVisible();
  await shot(b, 'landscape');
  await button(b, /Join salvage/).tap();
  await b.page.setViewportSize({ width: 390, height: 844 });
  await button(a, /Join salvage/).click();
  for (const f of [a, b]) await expect(button(f, 'Haul!')).toBeVisible();
  await shot(a, 'tow');
  // One boat can pull no further than six. See that same six on the other screen before it pulls too.
  for (const f of [a, b]) {
    await expect.poll(async () => {
      const act = tile(f).locator('.haul-action');
      if (await act.textContent() !== 'Haul!') return 'done';
      if (f === b) await act.tap(); else await act.click();
      return await act.textContent() === 'Haul!' ? 'pulling' : 'done';
    }, { intervals: [400], timeout: 18000 }).toBe('done');
    if (f === a) {
      await expect(button(a, 'Holding')).toBeVisible();
      await expect(button(b, /Let go · 6\/10/)).toBeVisible();
      await button(a, 'Logbook').click();
      await expect(tile(a).locator('.haul-body')).toContainText('0 landed');
    }
  }
  for (const f of [a, b]) await expect.poll(async () => (await saved(f)).landed).toBe(1);
  await expect(tile(a).locator('.haul-body')).toContainText('1 landed');
  await button(a, 'Back').click();
  expect((await saved(a)).best).toEqual((await saved(b)).best);
  await shot(b, 'salvage');
  await button(b, 'Shipyard').tap();
  await button(b, /Nets/).tap();
  await expect.poll(async () => (await saved(b)).net).toBe(1);
  await button(b, 'Back').tap();
  await button(b, 'Leave game').tap();
  await expect(button(a, 'Crew 1')).toBeVisible();
  await tile(b).tap();
  await expect(button(b, 'Crew 2')).toBeVisible();
  await tide(b);
  await button(b, 'Logbook').tap();
  await expect(tile(b).locator('.haul-body')).toContainText('1 landed');
  await tile(b).locator('.haul-row').first().tap();
  await expect(tile(b).locator('.haul-specimen')).toBeVisible();
  await shot(b, 'tank');
  expect((await saved(b)).landed).toBe(1);
  expect((await saved(b)).net).toBe(1);
});

test('HAUL: cast and reel with Space, a friend can collect the displayed catch', async ({ crowd }) => {
  const a = await crowd.open('Alice');
  await needHooks(a);
  const b = await crowd.open('Bob', { viewport: { width: 390, height: 844 }, hasTouch: true });
  warnings(a); warnings(b);
  await a.join();
  await b.join();
  await a.page.getByRole('button', { name: 'Play HAUL' }).click();
  await expect(button(a, 'Cast')).toBeVisible();
  await tile(b).tap();
  await expect(button(a, 'Crew 2')).toBeVisible();
  const catches = () => b.page.evaluate(() =>
    (window as unknown as { __daveHaulCatches: () => number[] | null }).__daveHaulCatches());
  await expect(button(b, 'Crew 2')).toBeVisible();
  const webgl = (await catches()) !== null;
  await tile(a).locator('.bonk').focus();
  await a.page.keyboard.press('Space');
  await expect(button(a, 'Reel')).toBeVisible();
  await shot(a, 'reel');
  // Start watching both screens before the final pull. On a software renderer a slow screenshot or
  // a round trip to the other browser can outlast the reveal.
  const [shown] = await Promise.all([
    b.page.waitForFunction(() => {
      const fish = (window as unknown as { __daveHaulCatches: () => number[] | null }).__daveHaulCatches();
      return fish === null ? document.querySelector('.haul-friend')?.textContent : fish.length ? fish : false;
    }).then(async handle => {
      await shot(b, 'friend-catch');
      return handle.jsonValue();
    }),
    expect(tile(a).locator('.haul-news')).toContainText('New discovery').then(() => shot(a, 'catch')),
    expect.poll(async () => {
      if (!(await saved(a)).landed) await a.page.keyboard.press('Space');
      return (await saved(a)).landed;
    }, { intervals: [450], timeout: 14000 }).toBe(1),
  ]);
  const id = (await saved(a)).best.findIndex(n => !!n);
  if (webgl) expect(shown).toEqual([id]);
  else expect(shown).toContain(SPECIES[id]![0]);
  await button(a, 'Logbook').click();
  const entry = tile(a).locator('.haul-row.unseen');
  await expect(entry).toContainText(SPECIES[id]![0]);
  await entry.click();
  await button(a, 'Back').click();
  await expect(entry).toHaveCount(0);
  await button(a, 'Back').click();
  await expect(button(a, 'Cast')).toBeVisible();
  await expect(tile(a).locator('.haul-boost')).toBeHidden();
  if (webgl) await expect.poll(catches).toEqual([]);
  await button(b, 'Crew 2').click();
  await button(b, /Collect/).click();
  const copy = await saved(b);
  expect(copy.shared).toEqual([(await saved(a)).best.findIndex(n => !!n)]);
  expect(copy.coins).toBe(0);
  expect(copy.landed).toBe(0);
  await button(b, 'Back').tap();
  await button(b, 'Back').tap();
  const boost = tile(b).locator('.haul-boost');
  await expect(boost).toBeVisible();
  await button(b, 'Cast').tap();
  await expect(button(b, 'Reel')).toBeVisible();
  await expect(tile(b).locator('.haul-zone.boosted')).toBeVisible();
  await shot(b, 'boost');
  await button(b, 'Reel').tap();
  await expect(boost).toBeHidden();
});

test('HAUL: a returning skipper spends the nets’ earnings, sails and keeps the new boat', async ({ crowd }) => {
  const a = await crowd.open('Alice');
  warnings(a);
  await a.join();
  await a.page.evaluate(() => localStorage.setItem('dave.haul', JSON.stringify({
    net: 8, hull: 3, paid: Date.now() - 3 * 3600000, best: [...Array(32).fill(0), 12], landed: 1,
  })));
  await a.page.getByRole('button', { name: 'Play HAUL' }).click();
  await expect(button(a, /Ember Rift/)).toBeVisible();
  await expect(tile(a).locator('.haul-wallet')).toContainText('108,000');
  await shot(a, 'return');
  // A record from a newer app stays on disk but cannot be displayed by this one.
  await button(a, 'Crew 1').click();
  await expect(tile(a).locator('.haul-body')).toContainText('No catch yet');
  await button(a, 'Back').click();
  await button(a, 'Shipyard').click();
  await shot(a, 'yard');
  await button(a, /Boat · 3/).click();
  await button(a, 'Back').click();
  await button(a, /Midnight Trench/).click();
  await button(a, /Glacier Bay/).click();
  await expect(button(a, /Glacier Bay/)).toBeVisible();
  await shot(a, 'ice');
  await button(a, 'Leave game').click();
  await a.page.getByRole('button', { name: 'Play HAUL' }).click();
  await expect(button(a, /Midnight Trench/)).toBeVisible();
  await shot(a, 'trench');
  const boat = await saved(a);
  expect(boat.hull).toBe(4);
  expect(boat.best[32]).toBe(12);
  expect(boat.coins).toBeGreaterThanOrEqual(98400);
  expect(boat.coins).toBeLessThan(108000);
});

test('regression: HAUL keeps its button lettering and corners in every room theme', async ({ crowd }) => {
  const a = await crowd.open('Alice');
  warnings(a);
  await a.join();
  await a.page.getByRole('button', { name: 'Play HAUL' }).click();
  await expect(button(a, 'Cast')).toBeVisible();
  const controls = tile(a).locator('.haul-controls button');
  await expect(controls).toHaveText(['Shipyard', 'Cast', 'Logbook']);
  await pickTheme(a.page, 'fd-pixel-grove');
  await shot(a, 'grove');
  // Compare each theme's button rules against the same three buttons with the page in its default look.
  const changed = await controls.evaluateAll((buttons, looks) => {
    const page = document.documentElement;
    const before = page.dataset.theme;
    const styles = () => buttons.map(b => {
      const css = getComputedStyle(b);
      return [css.fontFamily, css.textTransform, css.letterSpacing, css.borderRadius].join(' ');
    });
    delete page.dataset.theme;
    const plain = styles();
    const changes: string[] = [];
    for (const look of looks.filter(Boolean)) {
      page.dataset.theme = look;
      styles().forEach((style, i) => {
        if (style !== plain[i]) changes.push(look + ' ' + buttons[i]!.textContent + ' ' + style);
      });
    }
    if (before) page.dataset.theme = before;
    else delete page.dataset.theme;
    return changes;
  }, await themeNames(a.page));
  await a.page.setViewportSize({ width: 390, height: 844 });
  await expect(a.page.locator('.app.topmenu')).toBeVisible();
  await shot(a, 'grove-phone');
  expect(changed).toEqual([]);
  for (const b of await controls.all()) expect(await b.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
});
