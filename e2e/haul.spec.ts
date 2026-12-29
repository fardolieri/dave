import { expect, needHooks, pickTheme, test, themeNames, type Crowd, type Friend } from './fixtures';
import { course, FINISH, gateAt } from '../src/core/hauldive';
import { chest, common, depthOf, heat, land, SPECIES, VENTURE_PAY } from '../src/core/haul';
import { CHARMS, dayOf, weatherOf } from '../src/core/haulday';
import { parseSailor, sailor, voyage } from '../src/core/haulsave';
import { EVERY, GRACE, LASTS, OPENS } from '../src/core/haulderby';
import { FALL, FLIGHT, FULL } from '../src/core/hauldrift';
import { HATCH, LOVE } from '../src/core/haulchick';
import type { Crated } from '../src/core/haulcrate';
import { reach } from '../src/core/haulfeel';
import { aloft, BOAT, CROSSING, lasts } from '../src/core/haulshow';
import { ENOUGH, LEAD, TAIL, TUNES, voices } from '../src/core/haultune';
import { COUNTS, LOOKS } from '../src/core/haulball';
import { ANTICS } from '../src/core/haulgnome';
import { COW, loot } from '../src/core/haulnado';
import { BOW, WAITS } from '../src/core/haulemperor';
import { TEETH, TUG } from '../src/core/haulshark';
import { GOLDEN, POSE, TUG as HEAVE } from '../src/core/haulstone';
import { RESTS, SNEAKS, SPARED, STARFISH } from '../src/core/haulshove';
import { BORED, FIRST } from '../src/core/haulnap';
import { DROPPED, FLY, FULL as LADEN, HOPS, LATE, LIT, SHOWN, SUIT } from '../src/core/haultree';
import { CAPE, FLIGHT as FLYING, HOLD, ENOUGH as WHACKS } from '../src/core/haulhero';

const tile = (f: Friend) => f.page.locator('.shares [data-game="haul"]');
const button = (f: Friend, name: string | RegExp) => tile(f).getByRole('button', { name, exact: typeof name === 'string' });
const saved = async (f: Friend) => parseSailor(await f.page.evaluate(() => localStorage.getItem('dave.haulSkipper')))!;
// Every day has a weather that changes the game, so a test sails one of its own choosing, before the first Play. It is
// years ahead, where the real day never turns it, and its fair winds make boats and gear cheaper and nothing else. It is
// in summer: at Christmas there is a tree in the harbour.
let FAIR = dayOf(Date.UTC(2100, 6, 1));
while (weatherOf(FAIR).name !== 'Fair winds') FAIR++;
const sail = (f: Friend, boat: Partial<ReturnType<typeof sailor>> = {}) => f.page.evaluate(boat =>
  localStorage.setItem('dave.haulSkipper', boat), JSON.stringify({ day: FAIR, ...boat }));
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
const tide = (f: Friend, ms = 33000) => f.page.evaluate(ms =>
  (window as unknown as { __daveHaulTime: (ms: number) => void }).__daveHaulTime(ms), ms);
const lanterns = (f: Friend) => f.page.evaluate(() =>
  (window as unknown as { __daveHaulLanterns: () => number | null }).__daveHaulLanterns());

// Watch the same painted target as the player. A round trip to the test process can take longer than
// the whole green window on a software renderer. Leave each sweep alone after one press.
async function aim(f: Friend, action: string, target = '.haul-gauge.in-zone') {
  await f.page.waitForFunction(({ action, target }) => {
    const button = document.querySelector<HTMLButtonElement>('.haul-action')!;
    if (button.textContent !== action) return true;
    if (document.querySelector(target)) button.click();
    return button.textContent !== action;
  }, { action, target }, { timeout: 20000 });
}

test('HAUL: answering the horn on a phone starts a duck parade on both screens', async ({ crowd }) => {
  const a = await crowd.open('Alice');
  await needHooks(a);
  const b = await crowd.open('Bob', { viewport: { width: 390, height: 844 }, hasTouch: true });
  warnings(a); warnings(b);
  await a.join();
  await b.join();
  for (const f of [a, b]) await sail(f);
  await a.startGame('HAUL');
  await expect(button(a, 'Cast')).toBeVisible();
  await tile(b).tap();
  for (const f of [a, b]) await expect(button(f, 'Crew 2')).toBeVisible();
  // Hold the room clock while a friend answers, including on slow software renderers.
  const age = (ms: number) => Promise.all([a, b].map(f => f.page.evaluate(ms =>
    (window as unknown as { __daveHaulAge: (ms: number) => void }).__daveHaulAge(ms), ms)));
  const ducks = (f: Friend) => f.page.evaluate(() =>
    (window as unknown as { __daveHaulDucks: () => boolean[] | null }).__daveHaulDucks());
  await age(1000);
  await button(a, 'Sound horn').click();
  await expect(button(a, 'Sound horn')).toBeDisabled();
  await expect(button(b, 'Sound horn')).toHaveClass(/answer/);
  if (await ducks(b)) await expect.poll(() => ducks(b)).toEqual([false]);
  await shot(b, 'quack');
  await age(4500);
  await button(b, 'Sound horn').tap();
  await age(9100);
  for (const f of [a, b]) {
    await expect(tile(f).getByRole('status').filter({ hasText: 'Duck parade!' })).toHaveCount(1);
    if (await ducks(f)) await expect.poll(() => ducks(f)).toEqual([true, true]);
    expect((await saved(f)).landed).toBe(0);
  }
  await Promise.all([shot(a, 'parade'), shot(b, 'parade-phone')]);
  await age(19000);
  for (const f of [a, b]) {
    await expect(button(f, 'Sound horn')).toBeEnabled();
    if (await ducks(f)) await expect.poll(() => ducks(f)).toEqual([]);
  }
  await button(a, 'Cast').click();
  await expect(button(a, 'Sound horn')).toBeHidden();
});

test('HAUL: a phone and a desktop reel together, keep the same discovery and cannot collect it twice', async ({ crowd }) => {
  const a = await crowd.open('Alice');
  await needHooks(a);
  const b = await crowd.open('Bob', { viewport: { width: 390, height: 844 }, hasTouch: true });
  warnings(a); warnings(b);
  await a.join();
  await b.join();
  for (const f of [a, b]) await sail(f);
  await a.startGame('HAUL');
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
    await aim(f, 'Haul!');
    if (f === a) {
      await expect(button(a, 'Holding')).toBeVisible();
      expect(await lanterns(a)).toBeNull();
      await expect(button(b, /Let go · 6\/10/)).toBeVisible();
      await button(a, 'Logbook').click();
      await expect(tile(a).locator('.haul-body')).toContainText('0/10');
    }
  }
  for (const f of [a, b]) await expect.poll(async () => (await saved(f)).landed).toBe(1);
  await expect(tile(a).locator('.haul-body')).toContainText('1/10');
  await button(a, 'Back').click();
  expect((await saved(a)).best).toEqual((await saved(b)).best);
  await shot(b, 'salvage');
  for (const f of [a, b]) {
    await tide(f, 41000);
    expect(await lanterns(f)).toBe(8);
  }
  await Promise.all([shot(a, 'lanterns'), shot(b, 'lanterns-phone')]);
  await button(b, 'Shipyard').tap();
  await button(b, /Nets/).tap();
  await expect.poll(async () => (await saved(b)).net).toBe(1);
  await button(b, 'Back').tap();
  await button(b, 'Leave game').tap();
  await expect(button(a, 'Crew 1')).toBeVisible();
  await tile(b).tap();
  await expect(button(b, 'Crew 2')).toBeVisible();
  await tide(b, 43000);
  await expect.poll(() => lanterns(b)).toBe(10);
  await tide(b, 51000);
  expect(await lanterns(b)).toBeNull();
  await button(b, 'Logbook').tap();
  await expect(tile(b).locator('.haul-body')).toContainText('1/10');
  await tile(b).locator('.haul-row').first().tap();
  await expect(tile(b).locator('.haul-specimen')).toBeVisible();
  await shot(b, 'tank');
  expect((await saved(b)).landed).toBe(1);
  expect((await saved(b)).net).toBe(1);
});

test('HAUL: cast under shooting stars and reel with Space, a friend can collect the displayed catch', async ({ crowd }) => {
  const a = await crowd.open('Alice');
  await needHooks(a);
  const b = await crowd.open('Bob', { viewport: { width: 390, height: 844 }, hasTouch: true });
  warnings(a); warnings(b);
  await a.join();
  await b.join();
  for (const f of [a, b]) await sail(f);
  await a.startGame('HAUL');
  await expect(button(a, 'Cast')).toBeVisible();
  await tile(b).tap();
  await expect(button(a, 'Crew 2')).toBeVisible();
  const catches = () => b.page.evaluate(() =>
    (window as unknown as { __daveHaulCatches: () => number[] | null }).__daveHaulCatches());
  await expect(button(b, 'Crew 2')).toBeVisible();
  const webgl = (await catches()) !== null;
  // Find the middle of this room's first shower. Both friends should see it at the same time.
  const showers = await Promise.all([a, b].map(f => f.page.evaluate(() => {
    const time = (window as unknown as { __daveHaulTime: (ms: number) => number | null }).__daveHaulTime;
    for (let ms = 0; ms < 100000; ms += 1000) if (time(ms) === 5) return ms;
    throw new Error('No starfall');
  })));
  expect(showers[0]).toBe(showers[1]);
  for (const f of [a, b]) await expect(tile(f).locator('.haul-stars')).toBeVisible();
  await Promise.all([shot(a, 'starfall'), shot(b, 'starfall-phone')]);
  await tile(a).locator('.bonk').focus();
  await a.page.keyboard.press('Space');
  await expect(button(a, 'Reel')).toBeVisible();
  // A slow browser takes longer to get here than the fish stays on the line.
  await a.page.evaluate(() => (window as unknown as { __daveHaulFight: (ms: number) => void }).__daveHaulFight(2000));
  // Casting during the shower keeps the chance of gold even as daylight returns.
  await Promise.all([a, b].map(f => f.page.evaluate(() =>
    (window as unknown as { __daveHaulTime: (ms: number) => void }).__daveHaulTime(99500))));
  await expect(tile(b).locator('.haul-stars')).toBeHidden();
  await expect(tile(a).locator('.haul-stars')).toBeVisible();
  await shot(a, 'reel');
  // Start watching both screens before the final pull. On a software renderer a slow screenshot or
  // a round trip to the other browser can outlast the reveal.
  const [shown] = await Promise.all([
    b.page.waitForFunction(() => {
      const fish = (window as unknown as { __daveHaulCatches: () => number[] | null }).__daveHaulCatches();
      return fish === null ? document.querySelector('.haul-friend')?.textContent : fish.length ? fish : false;
    }, undefined, { timeout: 30000 }).then(async handle => {
      await shot(b, 'friend-catch');
      return handle.jsonValue();
    }),
    expect(tile(a).locator('.haul-news')).toContainText('New!').then(() => shot(a, 'catch')),
    aim(a, 'Reel', '.haul-gauge.sweet'),
  ]);
  const id = (await saved(a)).best.findIndex(n => !!n);
  expect((await saved(a)).gold).toContain(id);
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
  await sail(a, { net: 8, hull: 3, paid: Date.now() - 3 * 3600000, best: [...Array(SPECIES.length + 2).fill(0), 12], landed: 1 });
  await a.startGame('HAUL');
  await expect(button(a, /Ember Rift/)).toBeVisible();
  await expect(tile(a).locator('.haul-wallet')).toContainText('30M');
  await shot(a, 'return');
  // A record from a newer app stays on disk but cannot be displayed by this one.
  await button(a, 'Crew 1').click();
  await expect(button(a, /^You · /).locator('small').first()).toHaveText('');
  await button(a, 'Back').click();
  await button(a, 'Shipyard').click();
  await shot(a, 'yard');
  await expect(button(a, /Boat · 3/)).toBeDisabled();
  await button(a, 'Back').click();
  await button(a, 'Leave game').click();
  await a.page.evaluate(() => {
    const key = 'dave.haulSkipper';
    const boat = JSON.parse(localStorage.getItem(key)!);
    boat.best.splice(15, 4, 17, 18, 19, 20);
    boat.best[33] = 14000;
    boat.today = [15, 16, 17, 18, 33];
    localStorage.setItem(key, JSON.stringify(boat));
  });
  await a.startGame('HAUL');
  await button(a, 'Shipyard').click();
  await button(a, /Boat · 3/).click();
  // A charm for the morning and one for each boat are waiting. The first card is taken, and the next are on the table.
  await expect(tile(a).locator('.haul-body')).toContainText('Pick one');
  const card = tile(a).locator('.haul-card').first();
  const charm = await card.locator('b').textContent();
  await card.click();
  await expect(tile(a).locator('.haul-line').first()).toContainText(charm!);
  await expect(tile(a).locator('.haul-card')).toHaveCount(3);
  await expect(tile(a).locator('.haul-card').filter({ hasText: charm! })).toHaveCount(0);
  await shot(a, 'charms');
  await button(a, 'Back').click();
  await button(a, /Midnight Trench/).click();
  await button(a, /Glacier Bay/).click();
  await expect(button(a, /Glacier Bay/)).toBeVisible();
  await button(a, 'Logbook').click();
  await button(a, /Solar wyrm/).click();
  await button(a, 'Buddy').click();
  await button(a, 'Back').click();
  await button(a, 'Back').click();
  await shot(a, 'ice');
  await button(a, 'Leave game').click();
  await a.startGame('HAUL');
  await expect(button(a, /Midnight Trench/)).toBeVisible();
  await shot(a, 'trench');
  const boat = await saved(a);
  expect(boat.hull).toBe(4);
  expect(boat.best[SPECIES.length + 2]).toBe(12);
  expect(boat.charms.map(i => CHARMS[i]!.name)).toEqual([charm]);
  // Two thirds of the two million it costs on another day.
  expect(boat.coins).toBeGreaterThanOrEqual(30000000 - 1340000);
  expect(boat.coins).toBeLessThan(30000000);
  await button(a, 'Logbook').click();
  await button(a, /Solar wyrm/).click();
  await expect(button(a, 'Buddy')).toHaveAttribute('aria-pressed', 'true');
  await button(a, 'Buddy').click();
  await button(a, 'Leave game').click();
  await a.startGame('HAUL');
  await button(a, 'Logbook').click();
  await expect(tile(a).locator('.haul-body')).not.toContainText('♥');
});

test('regression: HAUL keeps its button lettering and corners in every room theme', async ({ crowd }) => {
  const a = await crowd.open('Alice');
  warnings(a);
  await a.join();
  await sail(a);
  await a.startGame('HAUL');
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

test('HAUL: a beta skipper wears the star, a buddy and an outfit are chosen, and friends dive together', async ({ crowd }) => {
  const a = await crowd.open('Alice');
  const b = await crowd.open('Bob', { viewport: { width: 390, height: 844 }, hasTouch: true });
  warnings(a); warnings(b);
  await a.join();
  await b.join();
  await sail(a, { beta: true });
  await sail(b, { best: [10, 0, 0, 87], gold: [3], landed: 2 });
  await b.page.evaluate(() => localStorage.setItem('dave.haulOutfit', '1'));
  await a.startGame('HAUL');
  await expect(tile(a).locator('.haul-wallet .haul-beta')).toBeVisible();
  await expect(button(a, /Sunlit Shoals/)).toBeVisible();
  await tile(b).tap();
  await expect(button(b, 'Crew 2')).toBeVisible();
  await expect(tile(b).locator('.haul-wallet .haul-beta')).toHaveCount(0);
  await button(b, 'Crew 2').tap();
  await expect(tile(b).locator('.haul-row .haul-beta')).toHaveText('★ Beta');
  await button(b, 'Back').tap();
  // Hold the room clock while both browsers steer. The round otherwise ends during a software readback.
  await needHooks(a);
  await needHooks(b);
  // Bob takes a different creature along without changing the catch offered to Alice.
  const buddies = (f: Friend) => f.page.evaluate(() =>
    (window as unknown as { __daveHaulBuddies: () => number[] | null }).__daveHaulBuddies());
  const webgl = (await buddies(a)) !== null;
  if (webgl) await expect.poll(() => buddies(a)).toEqual([0]);
  await button(b, 'Logbook').tap();
  await button(b, /Royal ray/).tap();
  await button(b, 'Buddy').tap();
  await expect(button(b, 'Buddy')).toHaveAttribute('aria-pressed', 'true');
  await shot(b, 'buddy-aquarium');
  await button(b, 'Back').tap();
  await button(b, 'Back').tap();
  if (webgl) await expect.poll(() => buddies(a)).toEqual([3]);
  // Bob changes out of the party hat. The outfits of bigger boats can be looked at, not worn.
  const outfits = (f: Friend) => f.page.evaluate(() =>
    (window as unknown as { __daveHaulOutfits: () => number[] | null }).__daveHaulOutfits());
  if (webgl) await expect.poll(async () => (await outfits(a))?.[1]).toBe(1);
  await button(b, 'Shipyard').tap();
  await expect(button(b, /Outfit · Party hat/)).toContainText('2/7');
  await button(b, /Outfit · Party hat/).tap();
  await expect(button(b, 'Wearing')).toBeDisabled();
  await shot(b, 'wardrobe');
  await button(b, '›').tap();
  await expect(tile(b).locator('.haul-specimen')).toContainText('Captain');
  await expect(tile(b).locator('.haul-specimen')).toContainText('With the Cutter');
  await expect(button(b, 'Wear')).toBeDisabled();
  await shot(b, 'wardrobe-locked');
  await button(b, '‹').tap();
  await button(b, '‹').tap();
  await expect(tile(b).locator('.haul-specimen')).toContainText('Sou’wester');
  await button(b, 'Wear').tap();
  await expect(button(b, 'Wearing')).toBeDisabled();
  expect(await b.page.evaluate(() => localStorage.getItem('dave.haulOutfit'))).toBe('0');
  if (webgl) await expect.poll(async () => (await outfits(a))?.[1]).toBe(0);
  await button(b, 'Back').tap();
  await expect(button(b, /Outfit · Sou’wester/)).toBeVisible();
  await button(b, 'Back').tap();
  await button(a, 'Crew 2').click();
  const bob = button(a, /Bob · Dinghy/);
  await expect(bob).toContainText('Tangerine tang');
  await expect(bob).toContainText('♥ Royal ray');
  await button(a, 'Back').click();
  await Promise.all([shot(a, 'buddy-friend'), shot(b, 'buddy-phone')]);
  const age = (ms: number) => Promise.all([a, b].map(f => f.page.evaluate(ms =>
    (window as unknown as { __daveHaulAge: (ms: number) => void }).__daveHaulAge(ms), ms)));
  await age(1000);
  await button(a, 'Dive').click();
  await button(b, 'Join dive').tap();
  await expect(tile(b).locator('.haul-reef')).toBeVisible();
  await age(1000 + gateAt(0) - 700);
  await Promise.all([shot(a, 'reef'), shot(b, 'reef-phone')]);
  // One steer per ring. Use the keyboard and touch together before splitting at a fork.
  const first = await tile(a).locator('.haul-lane.target').getAttribute('aria-label');
  await a.page.keyboard.press(first === 'Left' ? 'ArrowLeft' : 'ArrowRight');
  await tile(b).locator('.haul-lane.target').tap();
  for (const f of [a, b]) await expect(tile(f).locator('.haul-lane.target')).toHaveClass(/here/);
  await age(1000 + gateAt(0));
  for (const f of [a, b]) await expect(tile(f).locator('.haul-score')).toContainText('+1');
  for (const [i, fork] of [3, 7, 11].entries()) {
    await age(1000 + gateAt(fork - 1));
    for (const f of [a, b]) await expect(tile(f).locator('.haul-lane.fork')).toBeVisible();
    // One after the other: Firefox loses a click now and then while another window is pressed (ticket 118).
    await tile(a).locator('.haul-lane.target:not(.fork)').click();
    await tile(b).locator('.haul-lane.fork').tap();
    await age(1000 + gateAt(fork));
    for (const f of [a, b]) {
      await expect(tile(f).locator('.haul-score')).toContainText(`✦ ${i + 1}`);
      await expect(tile(f).locator('.haul-rescue .lit')).toHaveCount(i + 1);
    }
  }
  for (const f of [a, b]) await expect(tile(f).locator('.haul-instruction')).toContainText('Calf saved! +12');
  await age(1000 + gateAt(11) + 1450);
  await Promise.all([shot(a, 'rescue'), shot(b, 'rescue-phone')]);
  await age(1000 + gateAt(16));
  for (const f of [a, b]) await expect(tile(f).locator('.haul-lane.fork')).toHaveCount(0);
  for (const f of [a, b]) await tile(f).locator('.haul-lane.target').click();
  await age(1000 + gateAt(17));
  await expect(tile(b).locator('.haul-finish')).toBeVisible();
  await b.page.keyboard.press('Escape');
  await expect(tile(b).locator('.haul-finish')).toBeVisible();
  const chat = a.page.locator('.chat-field > textarea');
  await chat.focus();
  // The banner of the dive says for a few seconds which notice of the day it has done.
  const [told] = await Promise.all([
    a.page.waitForFunction(() => document.querySelector('.haul-news:not([hidden]) .haul-shell')?.textContent).then(handle => handle.jsonValue()),
    age(1000 + FINISH),
  ]);
  expect(told).toBe('Shell · Team up');
  await expect(button(a, 'Cast')).toBeVisible();
  await expect(button(b, 'Cast')).toBeVisible();
  // Two synced singles, three splits and the rescue. No guardian for only five pearls.
  expect((await saved(a)).coins).toBe(31);
  await expect(chat).toBeFocused();
  expect((await saved(b)).coins).toBe(31);
  // It is their haul of the day, and the notice brought a shell.
  const { haul, shells } = await saved(b);
  expect({ haul, shells }).toEqual({ haul: 31, shells: 1 });
});

test('HAUL: every day is a voyage of its own: boat, gear and coins start over, the logbook, the rank and the shells stay, and friends’ hauls stand on one board', async ({ crowd }) => {
  const a = await crowd.open('Alice');
  await needHooks(a);
  const b = await crowd.open('Bob', { viewport: { width: 390, height: 844 }, hasTouch: true });
  warnings(a); warnings(b);
  await a.join();
  await b.join();
  // Alice had everything there was before the daily voyages.
  const old = JSON.stringify({ beta: true, coins: 500000, hull: 4, net: 8, reel: 6, luck: 6, landed: 900, best: Array(35).fill(40) });
  const turn = (f: Friend, day: number) => f.page.evaluate(day => { (window as { __daveHaulDay?: number }).__daveHaulDay = day; }, day);
  await a.page.evaluate(old => localStorage.setItem('dave.haulExpedition', old), old);
  await turn(a, FAIR);
  await sail(b);
  await a.startGame('HAUL');
  // The page of the day opens by itself.
  const body = tile(a).locator('.haul-body'), weather = tile(a).locator('.haul-weather');
  await expect(weather).toHaveText('Boats and gear −33%');
  expect(await saved(a)).toMatchObject({ day: FAIR, hull: 0, coins: 0, net: 0, reel: 0, luck: 0, landed: 900, shells: 4, top: 4, best: Array(35).fill(40) });
  // Nothing writes to the old save any more, so a rollback finds the old boat.
  expect(await a.page.evaluate(() => localStorage.getItem('dave.haulExpedition'))).toBe(old);
  await shot(a, 'morning');
  const cards = tile(a).locator('.haul-card');
  await expect(cards).toHaveCount(3);
  await cards.last().click();
  await expect(cards).toHaveCount(0);
  const charms = (await saved(a)).charms;
  expect(charms).toHaveLength(1);
  await expect(tile(a).locator('.haul-line').first()).toContainText(CHARMS[charms[0]!]!.name);
  await button(a, 'Back').click();
  await expect(button(a, 'Today’s voyage')).toBeVisible();
  await expect(tile(a).locator('.haul-wallet .haul-beta')).toBeVisible();
  // Every boat she ever sailed has left her its outfit.
  await button(a, 'Shipyard').click();
  await expect(button(a, /Outfit/)).toContainText('6/7');
  await expect(button(a, /Boat · 0/)).toContainText('0/2 species');
  await button(a, 'Back').click();
  // Her crossings are waiting for the boat they need.
  await button(a, /Sunlit Shoals/).click();
  await expect(body).toContainText('Needs the Leviathan');
  await button(a, 'Back').click();
  // Bob sails the same day. What Alice lands is on his board, and stays there when she has left.
  await tile(b).tap();
  await expect(button(b, 'Crew 2')).toBeVisible();
  await button(a, 'Cast').click();
  await expect(button(a, 'Reel')).toBeVisible();
  await a.page.evaluate(() => (window as unknown as { __daveHaulFight: (ms: number) => void }).__daveHaulFight(2000));
  await aim(a, 'Reel');
  await expect.poll(async () => (await saved(a)).landed).toBe(901);
  const { haul, coins } = await saved(a);
  expect(haul).toBeGreaterThan(0);
  expect(coins).toBe(haul);
  await button(b, /^Today’s voyage/).tap();
  const board = tile(b).locator('.haul-line').filter({ hasText: '◉' });
  await expect(board.first()).toContainText('Alice');
  await expect(board.last()).toContainText('You');
  await button(b, 'Back').tap();
  await button(b, 'Crew 2').tap();
  await expect(button(b, /Alice · Dinghy/)).toContainText(/◉ \d/);
  // The day turns while she plays. It waits until she sets out.
  await turn(a, FAIR + 1);
  await button(a, 'A new day has begun').click();
  await expect(weather).toHaveText('Boats and gear −33%');
  await button(a, /New day.*Set sail/).click();
  await expect(weather).toHaveText(weatherOf(FAIR + 1).about);
  await expect(body).toContainText('Your best');
  await expect(cards).toHaveCount(3);
  expect(await saved(a)).toMatchObject({ day: FAIR + 1, coins: 0, haul: 0, charms: [], today: [], landed: 901, shells: 4,
    log: [{ day: FAIR, haul, hull: 0, shells: 0 }] });
  await shot(a, 'next-morning');
  await button(a, 'Leave game').click();
  // Bob's board is still the day he sails, and Alice, a day ahead, has not overwritten it.
  await button(b, 'Back').tap();
  await button(b, /^Today’s voyage/).tap();
  await expect(board.first()).toContainText('Alice');
  // Coming back on the same day opens no page.
  await a.startGame('HAUL');
  await expect(button(a, 'Cast')).toBeVisible();
  await expect(tile(a).locator('.haul-panel')).toBeHidden();
  expect(await saved(a)).toMatchObject({ day: FAIR + 1, landed: 901 });
});

test('HAUL: Atlas voyages keep a checkpoint after a failed deep dive and across a reload', async ({ crowd }) => {
  const a = await crowd.open('Alice', { viewport: { width: 390, height: 844 }, hasTouch: true });
  await needHooks(a);
  warnings(a);
  await a.join();
  await sail(a, { beta: true, hull: 4, top: 4, reel: 6, coins: 1000000, best: [...Array(34).fill(0), 25000] });
  await a.page.evaluate(() => {
    localStorage.setItem('dave.haulAtlas', JSON.stringify({ route: 99, leg: 2, fish: 9, special: 7 }));
  });
  await a.startGame('HAUL');
  await button(a, /Midnight Trench/).tap();
  await shot(a, 'atlas');
  await button(a, /Eventide.*Sail/).tap();
  await button(a, 'Shipyard').tap();
  await button(a, /Forge · 0/).tap();
  await button(a, 'Back').tap();
  await shot(a, 'eventide');
  const age = (ms: number) => a.page.evaluate(ms =>
    (window as unknown as { __daveHaulAge: (ms: number) => void }).__daveHaulAge(ms), ms);
  await age(1000);
  await button(a, 'Dive').tap();
  await expect(tile(a).locator('.haul-score')).toContainText('0/142');
  await age(5000);
  await shot(a, 'deep');
  // Half a minute without a turn runs through the six rings the last sea forgives.
  await age(31000);
  await expect(tile(a).locator('.haul-news')).toContainText('Dive lost');
  await expect(button(a, 'Cast')).toBeVisible();
  await button(a, 'Leave game').tap();
  await a.startGame('HAUL');
  await button(a, /Eventide/).tap();
  await expect(tile(a).locator('.haul-contract')).toContainText('Dive 2/3');
  expect(await a.page.evaluate(() => JSON.parse(localStorage.getItem('dave.haulAtlas')!))).toMatchObject({ route: 99, leg: 2, forge: 1 });
  expect((await saved(a)).coins).toBe(940000);
});

test('HAUL: friends in different waters join each other’s dives, and an easier course moves no voyage along', async ({ crowd }) => {
  const a = await crowd.open('Alice', { viewport: { width: 390, height: 844 }, hasTouch: true });
  const b = await crowd.open('Bob');
  await needHooks(a);
  warnings(a); warnings(b);
  await a.join();
  await b.join();
  await sail(a, { beta: true, hull: 4, top: 4, best: [...Array(34).fill(0), 25000] });
  await sail(b);
  await a.page.evaluate(() => {
    localStorage.setItem('dave.haulAtlas', JSON.stringify({ route: 99, leg: 2, sea: 10 }));
  });
  await a.startGame('HAUL');
  await expect(button(a, 'Cast')).toBeVisible();
  await tile(b).click();
  for (const f of [a, b]) await expect(button(f, 'Crew 2')).toBeVisible();
  const age = (ms: number) => Promise.all([a, b].map(f => f.page.evaluate(ms =>
    (window as unknown as { __daveHaulAge: (ms: number) => void }).__daveHaulAge(ms), ms)));
  await age(1000);
  // Bob's boat speaks as the app from before the Atlas does, still in the room during an update: its dive names no course.
  await b.page.evaluate(() => {
    const send = RTCDataChannel.prototype.send as (this: RTCDataChannel, data: string) => void;
    const seen = window as unknown as { untracked?: number };
    RTCDataChannel.prototype.send = function (this: RTCDataChannel, data: string) {
      try {
        const frame = JSON.parse(data);
        if (frame.dive && 'track' in frame.dive) {
          delete frame.dive.track;
          seen.untracked = (seen.untracked ?? 0) + 1;
          data = JSON.stringify(frame);
        }
      } catch { /* not a boat */ }
      send.call(this, data);
    } as RTCDataChannel['send'];
  });
  // Bob's first reef has 18 rings. Alice, a hundred crossings on, rides along and takes every one.
  await button(b, 'Dive').click();
  await button(a, 'Ride along').tap();
  await expect(tile(a).locator('.haul-score')).toContainText('0/18');
  await a.page.evaluate(gates => {
    const hold = (window as unknown as { __daveHaulAge: (ms: number) => void }).__daveHaulAge;
    const lanes = document.querySelectorAll<HTMLButtonElement>('.haul-lane');
    for (const gate of gates) {
      hold(1000 + gate.at - 300);
      lanes[gate.lane + 1]!.click();
    }
  }, course(1000, 0));
  await age(1000 + FINISH);
  await expect(tile(a).locator('.haul-news')).toContainText('18/18');
  for (const f of [a, b]) await expect(button(f, 'Cast')).toBeVisible();
  // A pearl each at the reef's rate, and still two of three legs on her own crossing.
  expect((await saved(a)).coins).toBe(18);
  expect(await b.page.evaluate(() => (window as unknown as { untracked?: number }).untracked)).toBeGreaterThan(0);
  expect(await a.page.evaluate(() => JSON.parse(localStorage.getItem('dave.haulAtlas')!))).toMatchObject({ route: 99, leg: 2 });
  await age(40000);
  await button(a, 'Dive').tap();
  await button(b, 'Join dive').click();
  for (const f of [a, b]) await expect(tile(f).locator('.haul-score')).toContainText('0/142');
  await age(71000);
  for (const f of [a, b]) {
    await expect(tile(f).locator('.haul-news')).toContainText('Dive lost');
    await expect(button(f, 'Cast')).toBeVisible();
  }
});

test('HAUL: a run of catches pays more, its fifth cast is golden and makes a rank, a friend is told and a lost fish ends it', async ({ crowd, browserName }) => {
  const a = await crowd.open('Alice');
  await needHooks(a);
  // What a phone would feel in the hand: the test keeps what the game asks the browser to vibrate.
  await a.page.evaluate(() => {
    const felt: (number | number[])[] = [];
    Object.defineProperty(navigator, 'vibrate', { configurable: true, value: (pattern: number | number[]) => (felt.push(pattern), true) });
    (window as unknown as { __felt: typeof felt }).__felt = felt;
  });
  const felt = () => a.page.evaluate(() => (window as unknown as { __felt: (number | number[])[] }).__felt);
  const b = await crowd.open('Bob', { viewport: { width: 390, height: 844 }, hasTouch: true });
  warnings(a); warnings(b);
  await a.join();
  await b.join();
  for (const f of [a, b]) await sail(f);
  await a.startGame('HAUL');
  await expect(button(a, 'Cast')).toBeVisible();
  await tile(b).tap();
  for (const f of [a, b]) await expect(button(f, 'Crew 2')).toBeVisible();
  const runs = () => b.page.evaluate(() => (window as unknown as { __daveHaulRuns: () => number[] | null }).__daveHaulRuns());
  const webgl = (await runs()) !== null;
  const run = tile(a).locator('.haul-run'), action = tile(a).locator('.haul-action');
  await expect(run).toBeHidden();
  await expect(action).not.toHaveClass(/gilded/);
  // The harbour is heard before anyone casts: the sea, and now and then what lives on it. The game counts what
  // started on the cues' context, which runs in Chromium since Alice's first click (and sleeps between sounds).
  const heard = () => a.page.evaluate(() => (window as unknown as { __daveHaulAmbience: () => string[] }).__daveHaulAmbience());
  const cues = async () => ['running', 'asleep'].includes((await a.hook<{ cues: string | null }>('playback')).cues ?? '');
  if (browserName === 'chromium') await expect.poll(cues, { message: 'the cues can sound' }).toBe(true);
  if (browserName === 'chromium' || await cues()) await expect.poll(heard, { timeout: 20000 }).not.toEqual([]);
  expect((await heard()).filter(sound => !['wash', 'gull', 'bell', 'gust', 'foghorn'].includes(sound))).toEqual([]);
  expect(await felt()).toEqual([]);
  // Nine fish landed so far: the next one makes her an Angler.
  await a.page.evaluate(() => (window as unknown as { __daveHaulLanded: (n: number) => void }).__daveHaulLanded(9));
  // Alice has landed four in a row: the wallet says so, and her fifth cast is golden.
  await a.page.evaluate(() => (window as unknown as { __daveHaulRun: (n: number) => void }).__daveHaulRun(4));
  await expect(run).toHaveText('4+20%');
  await expect(action).toHaveClass(/gilded/);
  await shot(a, 'run');
  await button(a, 'Cast').click();
  await expect(action).not.toHaveClass(/gilded/);
  await expect(button(a, 'Reel')).toBeVisible();
  // Watch Bob's screen from before the last pull: the catch is on it for a few seconds only.
  const [told] = await Promise.all([
    b.page.waitForFunction(() => [...document.querySelectorAll('.shares [data-game="haul"] [role="status"]')]
      .map(status => status.textContent ?? '').find(text => text.includes('in a row')) ?? false).then(handle => handle.jsonValue()),
    expect(tile(a).locator('.haul-news')).toContainText('5catches in a row').then(() => shot(a, 'run-catch')),
    expect(tile(a).locator('.haul-news .haul-tier')).toHaveText('Rank up · Angler'),
    aim(a, 'Reel'),
  ]);
  const boat = await saved(a);
  expect(boat.gold).toHaveLength(1);
  const fish = SPECIES[boat.gold[0]!]![0];
  expect(told).toContain(`Alice · Golden ${fish} · 5 in a row`);
  // The rank's chest came up with the fish: what the catch pays on a run of four, and 15 plain fish of these waters.
  expect(boat.landed).toBe(10);
  const id = boat.gold[0]!;
  expect([false, true].map(perfect => land(voyage(false), { id, weight: boat.best[id]!, gold: true }, perfect, heat(4)) + chest(1, 0)))
    .toContain(boat.coins);
  // Bob reads her rank on the crew's page.
  await button(b, 'Crew 2').tap();
  await expect(button(b, /Alice · Dinghy/).locator('.haul-beta')).toHaveText('Angler');
  await button(b, 'Back').tap();
  // The hand felt the bite first, then every pull, and the new rank last, longer than a jackpot.
  const landed = await felt();
  expect(landed[0]).toEqual([40, 50, 40]);
  expect(landed.at(-1)).toEqual([35, 40, 35, 40, 35, 40, 160]);
  expect(landed.length).toBeGreaterThan(2);
  // (A browser slow enough to take the fight into its last five seconds feels the heart too.)
  expect(landed.slice(1, -1).filter(pull => ![12, 22, 55].includes(pull as number) && String(pull) !== '20,60,30')).toEqual([]);
  await expect(run).toHaveText('5+25%');
  expect(await a.page.evaluate(() => localStorage.getItem('dave.haulRun'))).toBe('5');
  if (webgl) await expect.poll(runs).toContain(5);
  await shot(b, 'run-friend');
  // Two pulls beside the green and the line snaps (a browser too slow for that loses the fish to the 15 s instead).
  // Either way the run is over, and its record stays.
  // The game takes no cast for a moment after a catch: press in the page until one is out.
  await a.page.waitForFunction(() => {
    const cast = document.querySelector<HTMLButtonElement>('.haul-action')!;
    if (cast.textContent === 'Cast') cast.click();
    return cast.textContent !== 'Cast';
  });
  await a.page.waitForFunction(() => {
    const reel = document.querySelector<HTMLButtonElement>('.haul-action')!;
    if (reel.textContent === 'Cast') return true;
    if (reel.textContent === 'Reel' && !document.querySelector('.haul-gauge.in-zone')) reel.click();
    return false;
  }, undefined, { timeout: 40000 });
  await expect(tile(a).locator('.haul-news')).toContainText('Run 5');
  // A lost fish is the longest shake of all, after the strain of the pull that missed.
  const lost = (await felt()).slice(landed.length);
  expect(lost.at(-1)).toEqual([110, 50, 110]);
  if (await tile(a).locator('.haul-news').filter({ hasText: 'Line snapped' }).count()) expect(lost).toContainEqual(55);
  await expect(run).toBeHidden();
  expect(await a.page.evaluate(() => localStorage.getItem('dave.haulRun'))).toBe('5');
  if (webgl) await expect.poll(runs).not.toContain(5);
});

test('HAUL: a Titan on the line is named over the fight and is a storm on a friend’s screen too', async ({ crowd }) => {
  const a = await crowd.open('Alice');
  const b = await crowd.open('Bob', { viewport: { width: 390, height: 844 }, hasTouch: true });
  await needHooks(a);
  warnings(a); warnings(b);
  await a.join();
  await b.join();
  await sail(b);
  // Alice has done everything on her first crossing but face its Titan.
  await sail(a, { hull: 4, top: 4, best: [...Array(34).fill(0), 25000] });
  await a.page.evaluate(() => {
    localStorage.setItem('dave.haulAtlas', JSON.stringify({ route: 0, leg: 3, fish: 8, sea: 1 }));
  });
  await a.startGame('HAUL');
  await expect(button(a, 'Challenge')).toBeVisible();
  await tile(b).tap();
  for (const f of [a, b]) await expect(button(f, 'Crew 2')).toBeVisible();
  const age = (ms: number) => Promise.all([a, b].map(f => f.page.evaluate(ms =>
    (window as unknown as { __daveHaulAge: (ms: number) => void }).__daveHaulAge(ms), ms)));
  const storm = (f: Friend) => f.page.evaluate(() =>
    (window as unknown as { __daveHaulStorm: () => { dark: number; bolts: number } | null }).__daveHaulStorm());
  await age(1000);
  const webgl = (await storm(b)) !== null;
  if (webgl) for (const f of [a, b]) await expect.poll(() => storm(f)).toEqual({ dark: 0, bolts: 0 });
  const titan = SPECIES[85]![0];
  const bar = tile(a).locator('.haul-boss');
  await expect(bar).toBeHidden();
  await button(a, 'Challenge').click();
  // The fight is over 15 s after the bite whatever a test does, and a page that draws by software answers late. So
  // each page holds the room's clock at 5 s itself, when the sky is closed and the first bolt has fallen (the bite
  // comes at most 3.1 s after the cast), waits for its own picture and says what it shows, all in one go.
  type Seen = { storm: { dark: number; bolts: number } | null; bar: string | null; life: string; status: string };
  const [mine, friends] = await Promise.all([a, b].map(f => f.page.evaluate(() => new Promise<Seen>(done => {
    const w = window as unknown as { __daveHaulAge: (ms: number) => void; __daveHaulStorm: () => Seen['storm'] };
    w.__daveHaulAge(5000);
    const game = document.querySelector('.shares [data-game="haul"]')!, since = performance.now();
    const look = () => {
      const storm = w.__daveHaulStorm(), foe = game.querySelector<HTMLElement>('.haul-boss')!;
      const status = [...game.querySelectorAll('[role="status"]')].map(s => s.textContent ?? '').find(text => text.includes('challenges')) ?? '';
      // Twelve seconds without it and the answer is what there is, for the checks below to name what is missing.
      if ((!storm || storm.dark === 1) && (!foe.hidden || status) || performance.now() - since > 12000) {
        done({ storm, bar: foe.hidden ? null : foe.textContent, life: foe.querySelector<HTMLElement>('.haul-life i')!.style.width, status });
      } else requestAnimationFrame(look);
    };
    look();
  })))) as [Seen, Seen];
  expect(mine.bar).toMatch(/^Titan/);
  expect(mine.bar).toContain(titan);
  expect(mine.life).toBe('100%');
  expect(mine.status).toBe('');
  expect(friends.bar).toBeNull();
  expect(friends.status).toContain(`Alice · challenges ${titan}`);
  if (webgl) for (const seen of [mine, friends]) {
    expect(seen.storm!.dark).toBe(1);
    expect(seen.storm!.bolts).toBeGreaterThanOrEqual(1);
  }
  await shot(a, 'showdown');
  await shot(b, 'showdown-friend');
  // Two pulls beside the green and the line snaps (a browser too slow for that loses the Titan to the 15 s instead).
  // Either way it is still there to be challenged.
  await a.page.waitForFunction(() => {
    const reel = document.querySelector<HTMLButtonElement>('.haul-action')!;
    if (reel.textContent === 'Challenge') return true;
    if (reel.textContent === 'Reel' && !document.querySelector('.haul-gauge.in-zone')) reel.click();
    return false;
  }, undefined, { timeout: 40000 });
  await expect(tile(a).locator('.haul-news')).toContainText(/Line snapped|Got away/);
  await expect(bar).toBeHidden();
  await expect(button(a, 'Challenge')).toBeVisible();
  await expect(tile(b).getByRole('status').filter({ hasText: 'challenges' })).toHaveCount(0);
  if (webgl) for (const f of [a, b]) await expect.poll(() => storm(f)).toEqual({ dark: 0, bolts: 0 });
});

if (process.env['HAUL_PLAYTEST']) test('HAUL playtest: reel in the final Titan', async ({ crowd }) => {
  const a = await crowd.open('Alice', { viewport: { width: 390, height: 844 }, hasTouch: true });
  warnings(a);
  await a.join();
  await sail(a, { beta: true, hull: 4, top: 4, reel: 6, best: [...Array(34).fill(0), 25000] });
  await a.page.evaluate(() => {
    localStorage.setItem('dave.haulAtlas', JSON.stringify({ route: 99, leg: 3, fish: 9, special: 7, sea: 10, forge: 20 }));
  });
  await a.startGame('HAUL');
  const clip = await tile(a).boundingBox();
  await button(a, 'Challenge').tap();
  await expect(button(a, 'Reel')).toBeVisible();
  await Promise.all([
    aim(a, 'Reel'),
    expect(tile(a).locator('.haul-news')).toContainText('Atlas complete!').then(async () => {
      if (!shots) return;
      await a.page.waitForTimeout(930);
      await a.page.screenshot({ path: shots + '/titan.png', clip: clip! });
    }),
  ]);
  const boat = await saved(a);
  expect(boat.best[94]).toBeGreaterThan(0);
  expect(boat.coins).toBeGreaterThan(1000000000);
  await expect(tile(a).locator('.haul-total strong')).toHaveText('+' + boat.coins.toLocaleString('en-US'));
  expect(await tile(a).locator('.haul-news').evaluate(node => node.clientHeight)).toBeLessThan(150);
  await button(a, /Eventide/).tap();
  await expect(tile(a).locator('.haul-body')).toContainText('Atlas complete');
});

// A repeatable real-time playthrough for judging the pace on a particular device. The bot uses only
// visible controls. Keep the results and frames with HAUL_PLAYTEST=1 E2E_SHOTS=<dir>.
if (process.env['HAUL_PLAYTEST']) test('HAUL playtest: dive, challenge, land', async ({ crowd }) => {
  const a = await crowd.open('Alice');
  warnings(a);
  await a.join();
  await sail(a);
  await a.startGame('HAUL');
  // A fast clicker at the control breaks a line. Then let the same browser read the course.
  await button(a, 'Cast').click();
  await expect(button(a, 'Reel')).toBeVisible();
  await a.page.evaluate(() => {
    const action = document.querySelector<HTMLButtonElement>('.haul-action')!;
    const spam = setInterval(() => {
      if (action.textContent !== 'Reel') clearInterval(spam);
      else action.click();
    }, 80);
  });
  await expect(tile(a).locator('.haul-news')).toContainText('Line snapped');
  expect((await saved(a)).landed).toBe(0);
  await button(a, 'Dive').click();
  await a.page.evaluate(() => {
    function turn() {
      if (document.querySelector('.haul-reef[hidden]')) return;
      const lane = document.querySelector<HTMLButtonElement>('.haul-lane.fork') ??
        document.querySelector<HTMLButtonElement>('.haul-lane.target');
      if (lane && !lane.classList.contains('here')) lane.click();
      requestAnimationFrame(turn);
    }
    turn();
  });
  // Avoid three serial element screenshots during the slalom. On software rendering they can
  // stall a turn or leave the test looking for the rescue message after surfacing.
  await Promise.all([
    expect(tile(a).locator('.haul-instruction')).toContainText('Calf saved! +12', { timeout: FINISH }),
    shots && a.page.waitForTimeout(6400).then(() => shot(a, 'dive')),
  ]);
  await shot(a, 'rescue-solo');
  await expect(button(a, 'Challenge')).toBeVisible();
  await expect(button(a, 'Risk · 25')).toBeVisible();
  await shot(a, 'surfaced');
  const b = await crowd.open('Bob', { viewport: { width: 390, height: 844 }, hasTouch: true });
  warnings(b);
  await b.join();
  await sail(b);
  await tile(b).tap();
  await expect(button(a, 'Crew 2')).toBeVisible();
  const views = await Promise.all([a, b].map(f => tile(f).boundingBox()));
  await button(a, 'Challenge').click();
  await expect(button(a, 'Reel')).toBeVisible();
  // Reel until the first leap, then save at least one pull for a counter. Read the feedback in
  // the page itself, since reading two canvases on the test runner can outlast the message.
  const [counter] = await Promise.all([
    a.page.evaluate(() => new Promise<string>(resolve => {
      const action = document.querySelector<HTMLButtonElement>('.haul-action')!;
      const gauge = document.querySelector('.haul-gauge')!;
      const progress = document.querySelector('[aria-label="Your pulls"]')!;
      let result = '';
      function turn() {
        if (action.textContent !== 'Reel') { resolve(result); return; }
        const surge = gauge.classList.contains('surge');
        const pulls = Number(progress.getAttribute('aria-valuenow'));
        if ((pulls < 3 || surge || result) && gauge.classList.contains('in-zone')) {
          action.click();
          if (surge && !result) result = document.querySelector('.haul-hint')!.textContent ?? '';
        }
        requestAnimationFrame(turn);
      }
      turn();
    })),
    tile(a).locator('.haul-gauge.surge').waitFor().then(async () => {
      if (!shots) return;
      await a.page.waitForTimeout(380);
      await Promise.all([a, b].map((f, i) => f.page.screenshot({
        path: `${shots}/surge${i ? '-phone' : ''}.png`, clip: views[i]!,
      })));
    }),
    expect(tile(a).locator('.haul-news')).toContainText('New!').then(async () => {
      if (shots) await a.page.screenshot({ path: `${shots}/guardian.png`, clip: views[0]! });
    }),
  ]);
  expect(counter).toBe('Counter +3');
  expect((await saved(a)).best[30]).toBeGreaterThan(0);
  await button(a, 'Crew 2').click();
  await expect(tile(a).locator('.haul-row').first()).toContainText(SPECIES[30]![0]);
});

test('HAUL: a fight’s last seconds beat in the ear and the hand and close in red, a fish landed in them is a close call, and a strained line is in danger all along', async ({ crowd, browserName }) => {
  const a = await crowd.open('Alice');
  await needHooks(a);
  warnings(a);
  // What a phone would feel in the hand, as in the run's test.
  await a.page.evaluate(() => {
    const felt: (number | number[])[] = [];
    Object.defineProperty(navigator, 'vibrate', { configurable: true, value: (pattern: number | number[]) => (felt.push(pattern), true) });
    (window as unknown as { __felt: typeof felt }).__felt = felt;
  });
  const felt = () => a.page.evaluate(() => (window as unknown as { __felt: (number | number[])[] }).__felt);
  await a.join();
  await sail(a);
  await a.startGame('HAUL');
  await expect(button(a, 'Cast')).toBeVisible();
  // The fight's own clock, held: so long after the bite, of the 15 s a fish gives.
  const fight = (ms: number) => a.page.evaluate(ms => (window as unknown as { __daveHaulFight: (ms: number) => void }).__daveHaulFight(ms), ms);
  const dread = () => a.page.evaluate(() => (window as unknown as { __daveHaulDread: () => { level: number; beats: number } }).__daveHaulDread());
  const edge = () => tile(a).locator('.haul-dread').evaluate(node => Number(getComputedStyle(node).opacity));
  expect(await dread()).toEqual({ level: 0, beats: 0 });
  expect(await edge()).toBe(0);

  await button(a, 'Cast').click();
  await expect(button(a, 'Reel')).toBeVisible();
  if (browserName === 'chromium') await expect.poll(async () => (await a.hook<{ cues: string | null }>('playback')).cues, { message: 'the cues can sound' }).toMatch(/^(running|asleep)$/);
  // 1.8 s are left: the heart has beaten four times, the screen's edge is red, and the clock says 2.
  await fight(13200);
  await expect.poll(dread).toEqual({ level: .64, beats: 4 });
  await expect.poll(edge).toBeGreaterThan(.5);
  await expect(tile(a).locator('.haul-effort .haul-clock')).toHaveText('2');
  await expect(tile(a).locator('.haul-effort .haul-clock')).toHaveClass(/urgent/);
  expect(await felt()).toContainEqual([20, 60, 30]);
  // The heart was heard too, where the cues can sound: in Chromium since her first click, as in the run's test.
  if (browserName === 'chromium') expect(await a.page.evaluate(() => (window as unknown as { __daveHaulHearts: () => number }).__daveHaulHearts())).toBeGreaterThan(0);
  await shot(a, 'dread');
  // Landed with so little left: a close call, on a ribbon under her first discovery's.
  await Promise.all([
    expect(tile(a).locator('.haul-news em')).toHaveText([/New!/, 'Close call']).then(() => shot(a, 'close-call')),
    aim(a, 'Reel'),
  ]);
  await expect.poll(dread).toEqual({ level: 0, beats: 0 });
  await expect.poll(edge).toBe(0);

  // The next line holds at first: no danger two seconds in. One pull beside the green strains it, and the edge
  // stays red though the heart is quiet. Then the 15 s are over, and the fish is away.
  await a.page.waitForFunction(() => {
    const cast = document.querySelector<HTMLButtonElement>('.haul-action')!;
    if (cast.textContent === 'Cast') cast.click();
    return cast.textContent !== 'Cast';
  });
  await expect(button(a, 'Reel')).toBeVisible();
  await fight(2000);
  expect(await dread()).toEqual({ level: 0, beats: 0 });
  await a.page.waitForFunction(() => {
    const reel = document.querySelector<HTMLButtonElement>('.haul-action')!;
    const strained = document.querySelector('.haul-hearts.strained');
    if (!strained && reel.textContent === 'Reel' && !document.querySelector('.haul-gauge.in-zone')) reel.click();
    return !!strained;
  }, undefined, { timeout: 20000 });
  await expect.poll(dread).toEqual({ level: .35, beats: 0 });
  await expect.poll(edge).toBeGreaterThan(.25);
  await shot(a, 'strained');
  const before = (await felt()).length;
  await fight(15000);
  await expect(tile(a).locator('.haul-news')).toContainText('Got away');
  await expect(button(a, 'Cast')).toBeVisible();
  expect((await felt()).slice(before).at(-1)).toEqual([110, 50, 110]);
  await expect.poll(dread).toEqual({ level: 0, beats: 0 });
  await expect.poll(edge).toBe(0);
});

test('HAUL: now and then something vast passes beneath the boats, with a call from the deep', async ({ crowd, browserName }) => {
  const a = await crowd.open('Alice');
  await needHooks(a);
  warnings(a);
  await a.join();
  await sail(a);
  await a.startGame('HAUL');
  await expect(button(a, 'Cast')).toBeVisible();
  type Below = { at: number | null; noticed: boolean; calls: number; shadow: number | null };
  // The room's clock, held: what passes below and the shadow in the water at that moment.
  const below = (ms?: number) => a.page.evaluate(ms => (window as unknown as { __daveHaulBelow: (ms?: number) => Below }).__daveHaulBelow(ms), ms);
  // A room's first seconds are quiet.
  const { calls, shadow } = await below(0);
  const webgl = shadow !== null;
  await expect.poll(below).toMatchObject({ at: null });
  if (browserName === 'chromium') await expect.poll(async () => (await a.hook<{ cues: string | null }>('playback')).cues, { message: 'the cues can sound' }).toMatch(/^(running|asleep)$/);
  // The middle of the first passage after this room's first tide, which the page may have seen a part of by its
  // own clock: about one tide in four has one.
  const middle = await a.page.evaluate(() => {
    const at = (window as unknown as { __daveHaulBelow: (ms: number) => { at: number | null } }).__daveHaulBelow;
    for (let ms = 100000; ms < 20000000; ms += 1000) if (at(ms).at === 7) return ms;
    throw new Error('Nothing passes');
  });
  await expect.poll(below).toMatchObject({ at: 7, noticed: true });
  // Its shadow is in the water, far bigger than a boss's, and its call was heard once (in Chromium, where the cues can sound).
  if (webgl) await expect.poll(async () => (await below()).shadow).toBeGreaterThan(2.9);
  if (browserName === 'chromium') expect((await below()).calls).toBe(calls + 1);
  await shot(a, 'below');
  // Then the sea is as it was. It called once, not once a frame.
  await below(middle + 5000);
  await expect.poll(below).toMatchObject({ at: 12 });
  if (webgl) expect((await below()).shadow).toBeGreaterThan(2.9);
  await below(middle + 8000);
  await expect.poll(below).toMatchObject({ at: null, ...webgl ? { shadow: 0 } : {} });
  const heard = (await below()).calls - calls;
  expect(browserName === 'chromium' ? [1] : [0, 1]).toContain(heard);
});

test('HAUL: a skipper ventures into the water beyond the boat, where one slip loses the fish and a catch pays half of what it would there', async ({ crowd }) => {
  const a = await crowd.open('Alice');
  await needHooks(a);
  warnings(a);
  await a.join();
  await sail(a);
  await a.startGame('HAUL');
  await expect(button(a, 'Cast')).toBeVisible();
  // No cast is starlit.
  await tide(a);
  const chart = tile(a).locator('.haul-chart');
  await expect(chart).toHaveText(/Sunlit Shoals/);
  await expect(chart).not.toHaveClass(/far/);
  await expect(button(a, 'Dive')).toBeVisible();
  // The chart offers the Kelp Forest, which her dinghy is not built for. What lies beyond that stays locked.
  await chart.click();
  await expect(button(a, /Kelp Forest.*♥ · 0\/5.*Venture/)).toBeEnabled();
  await expect(button(a, /Glacier Bay.*Locked/)).toBeDisabled();
  await shot(a, 'venture-chart');
  await button(a, /Kelp Forest.*Venture/).click();
  await expect(tile(a).locator('.haul-news')).toContainText('Far waters');
  await expect(chart).toHaveText(/Kelp Forest/);
  await expect(chart).toHaveClass(/far/);
  // Nobody has charted a dive out there.
  await expect(button(a, 'Dive')).toBeHidden();
  // The line has one heart from the bite on, and the danger's red with it.
  const fight = (ms: number) => a.page.evaluate(ms => (window as unknown as { __daveHaulFight: (ms: number) => void }).__daveHaulFight(ms), ms);
  const dread = () => a.page.evaluate(() => (window as unknown as { __daveHaulDread: () => { level: number; beats: number } }).__daveHaulDread());
  await button(a, 'Cast').click();
  await expect(button(a, 'Reel')).toBeVisible();
  await fight(2000);
  await expect(tile(a).locator('.haul-hearts')).toHaveText('♥');
  await expect.poll(dread).toEqual({ level: .35, beats: 0 });
  await shot(a, 'venture');
  // She lands one without a slip: a fish of the Kelp Forest, for half of what it pays a boat that belongs there. On
  // a renderer that draws twice a second a press can meet a needle that has moved on since the last frame, which
  // costs a line with two hearts nothing and this one the fish: she casts again until one comes in.
  await expect(async () => {
    await a.page.waitForFunction(() => {
      const cast = document.querySelector<HTMLButtonElement>('.haul-action')!;
      if (cast.textContent === 'Cast') cast.click();
      return cast.textContent !== 'Cast';
    });
    await fight(2000);
    await aim(a, 'Reel');
    expect((await saved(a)).landed).toBe(1);
  }).toPass({ timeout: 100000 });
  const boat = await saved(a);
  const id = boat.best.findIndex(Boolean);
  expect(depthOf(id)).toBe(1);
  expect(boat.landed).toBe(1);
  expect([false, true].map(perfect => land(voyage(false), { id, weight: boat.best[id]!, gold: boat.gold.includes(id) }, perfect, VENTURE_PAY)))
    .toContain(boat.coins);
  // The next one she pulls beside the green once, and the line snaps at that.
  await a.page.waitForFunction(() => {
    const cast = document.querySelector<HTMLButtonElement>('.haul-action')!;
    if (cast.textContent === 'Cast') cast.click();
    return cast.textContent !== 'Cast';
  });
  await expect(button(a, 'Reel')).toBeVisible();
  await fight(2000);
  await a.page.waitForFunction(() => {
    const reel = document.querySelector<HTMLButtonElement>('.haul-action')!;
    if (reel.textContent === 'Reel' && !document.querySelector('.haul-gauge.in-zone')) reel.click();
    return reel.textContent !== 'Reel';
  }, undefined, { timeout: 20000 });
  await expect(tile(a).locator('.haul-news')).toContainText('Line snapped');
  expect((await saved(a)).landed).toBe(1);
  // Home again: the Shoals, two hearts' worth of line and the dive.
  await chart.click();
  await expect(button(a, /Kelp Forest.*1\/5.*Here/)).toBeVisible();
  await button(a, /Sunlit Shoals.*Sail/).click();
  await expect(chart).toHaveText(/Sunlit Shoals/);
  await expect(chart).not.toHaveClass(/far/);
  await expect(button(a, 'Dive')).toBeVisible();
  await a.page.waitForFunction(() => {
    const cast = document.querySelector<HTMLButtonElement>('.haul-action')!;
    if (cast.textContent === 'Cast') cast.click();
    return cast.textContent !== 'Cast';
  });
  await expect(button(a, 'Reel')).toBeVisible();
  await fight(2000);
  await expect(tile(a).locator('.haul-hearts')).toHaveText('♥♥');
  await expect.poll(dread).toEqual({ level: 0, beats: 0 });
});

test('HAUL: a friend’s catch worth a fuss can be cheered once, with a heart in the horn’s place, and the skipper is told who cheered', async ({ crowd }) => {
  const a = await crowd.open('Alice');
  await needHooks(a);
  const b = await crowd.open('Bob', { viewport: { width: 390, height: 844 }, hasTouch: true });
  warnings(a); warnings(b);
  await a.join();
  await b.join();
  for (const f of [a, b]) await sail(f);
  await a.startGame('HAUL');
  await expect(button(a, 'Cast')).toBeVisible();
  await tile(b).tap();
  for (const f of [a, b]) await expect(button(f, 'Crew 2')).toBeVisible();
  type Cheers = { fans: string[]; can: string | null };
  const cheers = (f: Friend) => f.page.evaluate(() => (window as unknown as { __daveHaulCheers: () => Cheers }).__daveHaulCheers());
  const heart = button(b, 'Cheer Alice'), horn = button(b, 'Sound horn');
  // Nothing to cheer yet: Bob has his horn.
  await expect(horn).toBeVisible();
  await expect(heart).toBeHidden();
  expect(await cheers(a)).toEqual({ fans: [], can: null });
  // Alice's next cast is golden (a run of four behind her): a catch worth a fuss. The fight's clock is held, so a
  // slow browser does not lose the fish to the 15 s.
  await a.page.evaluate(() => (window as unknown as { __daveHaulRun: (n: number) => void }).__daveHaulRun(4));
  await button(a, 'Cast').click();
  await expect(button(a, 'Reel')).toBeVisible();
  await a.page.evaluate(() => (window as unknown as { __daveHaulFight: (ms: number) => void }).__daveHaulFight(2000));
  // Bob taps the heart as soon as it is there (in the page: it is offered for ten seconds, and a slow browser's
  // round trips are long), and Alice is told while her screen still says so.
  const [told, seen] = await Promise.all([
    a.page.waitForFunction(() => document.querySelector('.shares [data-game="haul"] .haul-cheers:not([hidden])')?.textContent || false,
      undefined, { timeout: 30000 }).then(handle => handle.jsonValue()),
    b.page.waitForFunction(() => {
      const root = document.querySelector('.shares [data-game="haul"]')!;
      const heart = root.querySelector<HTMLButtonElement>('.haul-cheer:not([hidden])');
      if (!heart) return false;
      const seen = { name: heart.getAttribute('aria-label'), horn: !root.querySelector('.haul-horn:not(.haul-cheer)')!.hasAttribute('hidden'), gone: false };
      heart.click();
      seen.gone = heart.hasAttribute('hidden');
      return seen;
    }, undefined, { timeout: 30000 }).then(handle => handle.jsonValue()),
    aim(a, 'Reel'),
  ]);
  // The heart named her, stood in the horn's place, and went with the tap: a catch is cheered once.
  expect(seen).toEqual({ name: 'Cheer Alice', horn: false, gone: true });
  expect(told).toBe('♥ Bob cheers!');
  expect((await cheers(a)).fans).toEqual(['Bob']);
  // The horn is back in its place.
  await expect(heart).toBeHidden();
  await expect(horn).toBeVisible();
  expect((await cheers(b)).can).toBeNull();
  // Her screen stops saying so after a few seconds. Who cheered stays known until her next landing.
  await expect(tile(a).locator('.haul-cheers')).toBeHidden({ timeout: 15000 });
  expect((await cheers(a)).fans).toEqual(['Bob']);
  // Her next landing starts with no cheers, and offers Bob the heart again.
  await a.page.evaluate(() => (window as unknown as { __daveHaulRun: (n: number) => void }).__daveHaulRun(4));
  await a.page.waitForFunction(() => {
    const cast = document.querySelector<HTMLButtonElement>('.haul-action')!;
    if (cast.textContent === 'Cast') cast.click();
    return cast.textContent !== 'Cast';
  });
  await expect(button(a, 'Reel')).toBeVisible();
  await a.page.evaluate(() => (window as unknown as { __daveHaulFight: (ms: number) => void }).__daveHaulFight(2000));
  await aim(a, 'Reel');
  await expect(heart).toBeVisible();
  expect((await cheers(a)).fans).toEqual([]);
  if (shots) {
    await shot(b, 'cheer');
    await heart.tap();
    await shot(a, 'cheered');
  }
});

test('HAUL: a skipper with nothing to do for twenty seconds settles down with a mug of cocoa, friends on theirs are company, and the next cast ends it', async ({ crowd, browserName }) => {
  const a = await crowd.open('Alice');
  await needHooks(a);
  const b = await crowd.open('Bob', { viewport: { width: 390, height: 844 }, hasTouch: true });
  warnings(a); warnings(b);
  await a.join();
  await b.join();
  for (const f of [a, b]) await sail(f);
  await a.startGame('HAUL');
  await expect(button(a, 'Cast')).toBeVisible();
  await tile(b).tap();
  for (const f of [a, b]) await expect(button(f, 'Crew 2')).toBeVisible();
  // A stretch of the tide with nothing in it, held.
  await tide(a, 5000);
  type Cocoa = { settled: boolean; mugs: number | null; kettles: number };
  const cocoa = (f: Friend) => f.page.evaluate(() => (window as unknown as { __daveHaulCocoa: () => Cocoa }).__daveHaulCocoa());
  // Null in a browser that has no scene to draw them in.
  const { mugs } = await cocoa(a);
  // The twenty seconds are real ones here.
  await expect.poll(async () => (await cocoa(a)).settled, { timeout: 60000 }).toBe(true);
  // Firefox has no audio device to start a sound on where these run.
  const heard = browserName === 'chromium';
  if (heard) await expect.poll(async () => (await cocoa(a)).kettles).toBe(1);
  if (mugs !== null) await expect.poll(async () => (await cocoa(a)).mugs).toBe(2);
  await shot(a, 'cocoa');
  await shot(b, 'cocoa-phone');
  // Bob casts: his mug is gone on her screen, and she has hers to herself.
  await button(b, 'Cast').tap();
  if (mugs !== null) await expect.poll(async () => (await cocoa(a)).mugs).toBe(1);
  // So is hers with her own next cast. The kettle went on once for the whole break.
  await button(a, 'Cast').click();
  if (mugs !== null) await expect.poll(async () => (await cocoa(a)).mugs).toBe(0);
  if (heard) expect((await cocoa(a)).kettles).toBe(1);
});

test('HAUL: every pull brings the float nearer, and perfect ones in a row are counted until one is not', async ({ crowd }) => {
  const a = await crowd.open('Alice');
  await needHooks(a);
  warnings(a);
  await a.join();
  await sail(a);
  await a.startGame('HAUL');
  await expect(button(a, 'Cast')).toBeVisible();
  // She pulls in the bright middle until two in a row were perfect, over as many fish as it takes, and then beside it
  // with a fish still on the line. All in the page, with the fight's clock held. A slow browser may miss the middle
  // now and then, so every pull is judged by what it was worth.
  const pulls = await a.page.evaluate(() => new Promise<{ power: number; chain: number; text: string }[]>(resolve => {
    const w = window as unknown as { __daveHaulTug: () => { n: number; power: number; chain: number }; __daveHaulFight: (ms: number) => void };
    const action = document.querySelector<HTMLButtonElement>('.haul-action')!, seen: { power: number; chain: number; text: string }[] = [];
    let twice = false;
    function turn() {
      if (action.textContent === 'Cast') action.click();
      if (action.textContent === 'Reel') {
        w.__daveHaulFight(2000);
        if (document.querySelector(twice ? '.haul-gauge.in-zone:not(.sweet)' : '.haul-gauge.sweet')) {
          const { n } = w.__daveHaulTug();
          action.click();
          const { n: now, power, chain } = w.__daveHaulTug();
          if (now > n) seen.push({ power, chain, text: document.querySelector('.haul-chain')!.textContent! });
          if (twice && now > n && power === 1 && action.textContent === 'Reel' as string) { resolve(seen); return; }
          twice ||= chain > 1;
        }
      }
      requestAnimationFrame(turn);
    }
    turn();
  }));
  let row = 0;
  for (const { power, chain, text } of pulls) {
    row = power > 1 ? row + 1 : 0;
    expect({ chain, text }).toEqual({ chain: row, text: row > 1 ? `×${row}` : '' });
  }
  expect(pulls.map(pull => pull.text)).toContain('×2');
  expect(row).toBe(0);
  // The float has come in as far as the fish has.
  const line = tile(a).locator('.haul-pips[aria-label="Your pulls"]');
  const [made, all] = await Promise.all(['aria-valuenow', 'aria-valuemax'].map(name => line.getAttribute(name).then(Number)));
  expect(made).toBeGreaterThan(0);
  const out = () => a.page.evaluate(() => (window as unknown as { __daveHaulTug: () => { out: number | null } }).__daveHaulTug().out);
  if (await out() !== null) await expect.poll(out).toBeCloseTo(reach(made! / all!), 2);
});

test('HAUL: now and then something bigger swallows the fish at the line: a new fight begins, a friend is told, both fish come aboard, and a run outlives a line that snaps on it', async ({ crowd }) => {
  const a = await crowd.open('Alice');
  await needHooks(a);
  const b = await crowd.open('Bob', { viewport: { width: 390, height: 844 }, hasTouch: true });
  warnings(a); warnings(b);
  await a.join();
  await b.join();
  for (const f of [a, b]) await sail(f);
  await a.startGame('HAUL');
  await expect(button(a, 'Cast')).toBeVisible();
  await tile(b).tap();
  for (const f of [a, b]) await expect(button(f, 'Crew 2')).toBeVisible();
  // She fishes until it happens, which is with the first fish but for a ray or a bottle: no water has a bigger one
  // alive. All in the page, with the fight's clock held, as a slow browser's answers come after the moment.
  const swallowed = () => a.page.waitForFunction(() => {
    const w = window as unknown as { __daveHaulGulp: number; __daveHaulFight: (ms: number) => void };
    const action = document.querySelector<HTMLButtonElement>('.haul-action')!;
    w.__daveHaulGulp = 0;
    if (action.textContent === 'Cast') action.click();
    if (action.textContent !== 'Reel') return false;
    w.__daveHaulFight(2000);
    if (!document.querySelector('.haul-gauge.in-zone')) return false;
    action.click();
    const news = document.querySelector('.haul-news.gulped:not([hidden]) strong');
    if (!news) return false;
    w.__daveHaulGulp = 1;
    w.__daveHaulFight(2000);
    return { news: news.textContent!, button: action.textContent as string, before: localStorage.getItem('dave.haulSkipper')! };
  }, undefined, { timeout: 60000 }).then(handle => handle.jsonValue());
  const told = b.page.waitForFunction(() => [...document.querySelectorAll('.shares [data-game="haul"] [role="status"]')]
    .some(status => status.textContent!.includes('Alice · something bigger swallowed the catch')), undefined, { timeout: 60000 });
  const { before: raw, ...said } = await swallowed() as { news: string; button: string; before: string };
  await told;
  const before = parseSailor(raw)!;
  expect(said).toEqual({ news: 'Swallowed!', button: '…' });
  await shot(a, 'swallowed');
  await shot(b, 'swallowed-friend');
  // The bigger one is on the line, and has a whole fight in it.
  await expect(button(a, 'Reel')).toBeVisible();
  const [inside] = await Promise.all([
    tile(a).locator('.haul-news .haul-inside').textContent().then(async text => {
      await shot(a, 'inside');
      return text;
    }),
    aim(a, 'Reel'),
  ]);
  const small = SPECIES.findIndex(([name]) => inside === `+ ${name}`);
  expect(small).toBeGreaterThanOrEqual(0);
  const after = await saved(a);
  expect(after.landed).toBe(before.landed + 2);
  expect(after.best[small]).toBeGreaterThan(0);
  // Paid for both: more than for the bigger one alone, whose pay a perfect last pull may have raised.
  const big = small === 2 ? 3 : 2;
  const alone = land(voyage(false), { id: big, weight: Math.ceil(.8 * SPECIES[big]![3]), gold: false }, false, heat(before.landed));
  expect(after.coins - before.coins).toBeGreaterThan(alone);
  expect(after.coins).toBe(after.haul);
  await expect(tile(b).getByRole('status').filter({ hasText: 'swallowed the catch' })).toHaveCount(0);

  // The next time she pulls beside the green twice. Both fish are gone, and her run of three is not.
  await swallowed();
  await a.page.evaluate(() => (window as unknown as { __daveHaulRun: (n: number) => void }).__daveHaulRun(3));
  await expect(button(a, 'Reel')).toBeVisible();
  await a.page.waitForFunction(() => {
    const reel = document.querySelector<HTMLButtonElement>('.haul-action')!;
    if (reel.textContent !== 'Reel') return true;
    if (!document.querySelector('.haul-gauge.in-zone')) reel.click();
    return reel.textContent !== 'Reel';
  }, undefined, { timeout: 20000 });
  await expect(tile(a).locator('.haul-news')).toContainText('Line snapped');
  await expect(tile(a).locator('.haul-run')).toBeVisible();
});

test('HAUL: a cleared crossing is fireworks on every screen, the same ones at the same time, and a new boat gets a salute', async ({ crowd, browserName }) => {
  const a = await crowd.open('Alice');
  const b = await crowd.open('Bob', { viewport: { width: 390, height: 844 }, hasTouch: true });
  await needHooks(a);
  warnings(a); warnings(b);
  await a.join();
  await b.join();
  // Alice has done everything on her first crossing but land its Titan. Bob can have his second boat.
  await sail(a, { hull: 4, top: 4, reel: 6, best: [...Array(34).fill(0), 25000] });
  await a.page.evaluate(() => localStorage.setItem('dave.haulAtlas', JSON.stringify({ route: 0, leg: 3, fish: 8, sea: 1 })));
  await sail(b, { coins: 5000, best: SPECIES.map((_, i) => Number(i < 5 || i === 30)), today: [0, 1, 2, 3, 30] });
  await a.startGame('HAUL');
  await expect(button(a, 'Challenge')).toBeVisible();
  await tile(b).tap();
  for (const f of [a, b]) await expect(button(f, 'Crew 2')).toBeVisible();
  // Both hold the room's clock, as a page that draws by software is late for most of what goes on in the sky.
  const age = (ms: number) => Promise.all([a, b].map(f => f.page.evaluate(ms =>
    (window as unknown as { __daveHaulAge: (ms: number) => void }).__daveHaulAge(ms), ms)));
  type Show = { shows: { name: string; at: number; of: number }[]; open: number | null; booms: number };
  const show = (f: Friend) => f.page.evaluate(() => (window as unknown as { __daveHaulShow: () => Show }).__daveHaulShow());
  await age(1000);
  for (const f of [a, b]) expect((await show(f)).shows).toEqual([]);
  const webgl = (await show(b)).open !== null;
  if (browserName === 'chromium') await expect.poll(async () => (await a.hook<{ cues: string | null }>('playback')).cues, { message: 'the cues can sound' }).toMatch(/^(running|asleep)$/);
  // The Titan has all the time in the world, and whenever the line snaps it is there to be challenged again. With no
  // picture to draw meanwhile, a press is not late for the green it saw.
  await a.page.evaluate(() => { document.querySelector<HTMLElement>('.haul-world')!.style.display = 'none'; });
  await a.page.waitForFunction(() => {
    const act = document.querySelector<HTMLButtonElement>('.haul-action')!;
    if (document.querySelector('.haul-news')!.textContent!.includes('Crossing 1 cleared')) return true;
    if (act.textContent === 'Reel') (window as unknown as { __daveHaulFight: (ms: number) => void }).__daveHaulFight(2000);
    if (act.textContent === 'Challenge' || (act.textContent === 'Reel' && document.querySelector('.haul-gauge.in-zone'))) act.click();
    return false;
  }, undefined, { timeout: 60000 });
  await a.page.evaluate(() => { document.querySelector<HTMLElement>('.haul-world')!.style.display = ''; });
  // It begins when the banner has had its moment, at one time for both.
  const at = 3400, crossing = { name: 'Alice', at, of: CROSSING };
  for (const f of [a, b]) await expect.poll(async () => (await show(f)).shows).toEqual([crossing]);
  const omen = (f: Friend) => tile(f).locator('.haul-omen');
  await age(at + 2500);
  await expect(omen(b)).toHaveText('★ Alice ★');
  await expect(omen(b)).toHaveClass(/shown/);
  await expect(tile(b).getByRole('status').filter({ hasText: 'Alice · Fireworks!' })).toHaveCount(1);
  // Alice has her banner, and needs nobody to tell her.
  await expect(omen(a)).not.toHaveClass(/shown/);
  // The finale: as many in the sky on both screens as the show says, and heard on both.
  const heard = (await show(b)).booms;
  await age(at + 18900);
  const open = aloft([{ at, of: CROSSING }], (at + 18900) / 1000).filter(burst => burst.age >= 0).length;
  expect(open).toBeGreaterThan(4);
  if (webgl) for (const f of [a, b]) await expect.poll(async () => (await show(f)).open).toBe(open);
  if (browserName === 'chromium') await expect.poll(async () => (await show(b)).booms).toBeGreaterThan(heard);
  await expect(omen(b)).not.toHaveClass(/shown/);
  await Promise.all([shot(a, 'fireworks'), shot(b, 'fireworks-phone')]);
  // Then the sky is as it was.
  const end = Math.ceil(at + 1000 * lasts(crossing) + 1000);
  await age(end);
  for (const f of [a, b]) await expect.poll(() => show(f)).toMatchObject({ shows: [], ...webgl ? { open: 0 } : {} });
  // Bob buys the Cutter. His salute waits until he is back on deck.
  await button(b, 'Shipyard').tap();
  await button(b, /Boat · 0/).tap();
  await expect(tile(b).locator('.haul-body')).toContainText('Pick one');
  expect((await show(b)).shows).toEqual([]);
  await button(b, 'Back').tap();
  const salute = { name: 'Bob', at: end + 300, of: BOAT };
  for (const f of [a, b]) await expect.poll(async () => (await show(f)).shows).toEqual([salute]);
  await age(salute.at + 3000);
  await expect(omen(a)).toHaveText('★ Bob ★');
  await expect(omen(a)).toHaveClass(/shown/);
  if (webgl) for (const f of [a, b]) await expect.poll(async () => (await show(f)).open).toBeGreaterThan(1);
  await shot(a, 'salute');
});

test('HAUL: every few minutes friends fish against each other for one: the points are on both screens, the crown hangs over whoever leads, and the winner keeps a cup', async ({ crowd }) => {
  const a = await crowd.open('Alice');
  await needHooks(a);
  const b = await crowd.open('Bob', { viewport: { width: 390, height: 844 }, hasTouch: true });
  warnings(a); warnings(b);
  await a.join();
  await b.join();
  for (const f of [a, b]) await sail(f);
  const age = (seconds: number) => Promise.all([a, b].map(f => f.page.evaluate(ms =>
    (window as unknown as { __daveHaulAge: (ms: number) => void }).__daveHaulAge(ms), seconds * 1000)));
  type Derby = { list: [string, number][]; crowns: string[] | null; cups: number };
  const derby = (f: Friend) => f.page.evaluate(() => (window as unknown as { __daveHaulDerby: () => Derby }).__daveHaulDerby());
  await a.startGame('HAUL');
  await expect(button(a, 'Cast')).toBeVisible();
  // Nobody races alone.
  await a.page.evaluate(ms => (window as unknown as { __daveHaulAge: (ms: number) => void }).__daveHaulAge(ms), (OPENS + 1) * 1000);
  await expect(tile(a).locator('.haul-derby')).toBeHidden();
  await tile(b).tap();
  for (const f of [a, b]) await expect(button(f, 'Crew 2')).toBeVisible();
  await age(OPENS - 2);
  await expect(tile(b).getByRole('status').filter({ hasText: 'Derby!' })).toHaveCount(1);
  for (const f of [a, b]) await expect(tile(f).locator('.haul-derby .haul-clock')).toHaveText('2');
  await age(OPENS + 5);
  for (const f of [a, b]) await expect(tile(f).locator('.haul-racer')).toHaveText([/^You0$/, /0$/]);
  const webgl = (await derby(b)).crowns !== null;
  if (webgl) expect((await derby(b)).crowns).toEqual([]);
  // Alice lands one.
  await button(a, 'Cast').click();
  await expect(button(a, 'Reel')).toBeVisible();
  await a.page.evaluate(() => (window as unknown as { __daveHaulFight: (ms: number) => void }).__daveHaulFight(2000));
  await aim(a, 'Reel');
  await expect.poll(async () => (await saved(a)).landed).toBe(1);
  const [[name, points]] = (await derby(a)).list as [[string, number]];
  expect(name).toBe('Alice');
  expect(points).toBeGreaterThan(0);
  await expect(tile(a).locator('.haul-racer')).toHaveText([`You${points}`, 'Bob0']);
  await expect(tile(b).locator('.haul-racer')).toHaveText([`Alice${points}`, 'You0']);
  if (webgl) for (const f of [a, b]) await expect.poll(async () => (await derby(f)).crowns).toEqual(['Alice']);
  await Promise.all([shot(a, 'derby'), shot(b, 'derby-phone')]);
  const { coins } = await saved(a);
  // Three, two, one again.
  await age(OPENS + LASTS - 1);
  for (const f of [a, b]) await expect(tile(f).locator('.haul-derby .haul-clock')).toHaveText('1');
  await age(OPENS + LASTS + GRACE);
  await expect(tile(a).locator('.haul-news')).toContainText('You win!');
  await expect(tile(b).locator('.haul-news')).toContainText('Alice wins!');
  await Promise.all([shot(a, 'derby-won'), shot(b, 'derby-won-phone')]);
  for (const f of [a, b]) await expect(tile(f).locator('.haul-derby')).toBeHidden();
  expect((await saved(a)).coins).toBe(coins + chest(1, 0));
  expect([(await derby(a)).cups, (await derby(b)).cups]).toEqual([1, 0]);
  expect(await a.page.evaluate(() => localStorage.getItem('dave.haulCups'))).toBe('1');
  expect(await b.page.evaluate(() => localStorage.getItem('dave.haulCups'))).toBeNull();
  // She wears the crown until the next one begins, and Bob sees her cup with the crew.
  await age(OPENS + EVERY - 20);
  if (webgl) await expect.poll(async () => (await derby(b)).crowns).toEqual(['Alice']);
  await button(b, 'Crew 2').tap();
  await expect(button(b, /Alice · Dinghy/).locator('.haul-cups')).toContainText('1');
  await button(b, 'Back').tap();
  await age(OPENS + EVERY + 1);
  if (webgl) for (const f of [a, b]) await expect.poll(async () => (await derby(f)).crowns).toEqual([]);
  await expect(tile(b).locator('.haul-racer')).toHaveText([/0$/, /0$/]);
});

test('HAUL: a fishnado tears through the harbour on both screens, its fish are grabbed with the button or a finger, and a fish on the line keeps every tap', async ({ crowd }) => {
  const a = await crowd.open('Alice');
  await needHooks(a);
  const b = await crowd.open('Bob', { viewport: { width: 390, height: 844 }, hasTouch: true });
  warnings(a); warnings(b);
  await a.join();
  await b.join();
  for (const f of [a, b]) await sail(f);
  type Nado = { at: number | null; grabs: number; earned: number; spots: { key: number; x: number; y: number }[] | null };
  const nado = (f: Friend, ms?: number) => f.page.evaluate(ms => (window as unknown as { __daveHaulNado: (ms?: number) => Nado }).__daveHaulNado(ms), ms);
  await a.startGame('HAUL');
  await expect(button(a, 'Cast')).toBeVisible();
  await tile(b).tap();
  for (const f of [a, b]) await expect(button(f, 'Crew 2')).toBeVisible();
  // The middle of the first one there is, at the same time for both.
  const [when, same] = await Promise.all([a, b].map(f => f.page.evaluate(() => {
    const nado = (window as unknown as { __daveHaulNado: (ms: number) => Nado }).__daveHaulNado;
    for (let ms = 0; ms < 10000000; ms += 1000) if (nado(ms).at === 9) return ms;
    throw new Error('No fishnado');
  })));
  expect(when).toBe(same);
  expect(when).toBeGreaterThan(200000);
  for (const f of [a, b]) await expect(button(f, 'Grab!')).toBeVisible();
  const webgl = (await nado(a)).spots !== null;
  if (webgl) for (const f of [a, b]) await expect.poll(async () => (await nado(f)).spots!.length, { timeout: 20000 }).toBeGreaterThan(10);
  await Promise.all([shot(a, 'fishnado'), shot(b, 'fishnado-phone')]);
  // One press of the button, one fish.
  await button(a, 'Grab!').click();
  await expect.poll(async () => (await nado(a)).grabs).toBe(1);
  await button(a, 'Grab!').click();
  await expect.poll(async () => (await nado(a)).grabs).toBe(2);
  // A finger takes whatever it goes over, and casts no line.
  const world = (await tile(a).locator('.haul-world').boundingBox())!;
  const swipe = async () => {
    const { spots, grabs } = await nado(a);
    const aim = spots!.find(({ x, y }) => x > 40 && x < world.width - 40 && y > .3 * world.height && y < .65 * world.height)!;
    await a.page.mouse.move(world.x + aim.x - 30, world.y + aim.y);
    await a.page.mouse.down();
    await a.page.mouse.move(world.x + aim.x + 30, world.y + aim.y, { steps: 4 });
    await a.page.mouse.up();
    expect((await nado(a)).grabs).toBeGreaterThan(grabs);
  };
  if (webgl) {
    await swipe();
    await expect(button(a, 'Grab!')).toBeVisible();
  }
  const { earned } = await nado(a);
  await expect(tile(a).locator('.haul-spoils')).toHaveText(`+${earned}`);
  await shot(a, 'fishnado-grabbed');
  await expect.poll(async () => (await saved(a)).coins).toBe(earned);
  expect((await nado(b)).grabs).toBe(0);
  expect((await saved(b)).coins).toBe(0);
  // It is gone, and the line goes out again. With a fish on it the twister comes back: now a tap is the reel's, though
  // a finger still takes what it goes over.
  await nado(a, when! + 12000);
  // The game takes no cast for a moment after it, so press in the page until one is out.
  await a.page.waitForFunction(() => {
    const cast = document.querySelector<HTMLButtonElement>('.haul-action')!;
    if (cast.textContent === 'Cast') cast.click();
    return !['Cast', 'Grab!'].includes(cast.textContent!);
  });
  await expect(button(a, 'Reel')).toBeVisible();
  await a.page.evaluate(() => (window as unknown as { __daveHaulFight: (ms: number) => void }).__daveHaulFight(2000));
  await nado(a, when! + 2000);
  const pulls = () => a.page.evaluate(() => (window as unknown as { __daveHaulTug: () => { n: number } }).__daveHaulTug().n);
  if (webgl) {
    await expect.poll(async () => (await nado(a)).spots!.length).toBeGreaterThan(5);
    await swipe();
    expect(await pulls()).toBe(0);
    await shot(a, 'fishnado-reel');
    await a.page.mouse.click(world.x + 12, world.y + .5 * world.height);
    expect(await pulls()).toBe(1);
  }
  await expect(button(a, 'Reel')).toBeVisible();
});

// Moves the room's clock to when `name` drifts by, and says where they could be poked in the 1.5 s from their first moment on.
const comesBy = (f: Friend, seconds: number, name: string) => f.page.evaluate(({ seconds, name }) => new Promise<string[]>(resolve => {
  const places = new Set<string>();
  let until = performance.now() + 15000;
  (window as unknown as { __daveHaulAge: (ms: number) => void }).__daveHaulAge(1000 * seconds);
  (function look() {
    const poke = document.querySelector<HTMLElement>('.haul-poke')!;
    if (!poke.hidden && poke.getAttribute('aria-label') === name) {
      if (!places.size) until = performance.now() + 1500;
      places.add(poke.style.translate);
    }
    if (performance.now() < until) requestAnimationFrame(look); else resolve([...places]);
  })();
}), { seconds, name });

test('HAUL: a cat in a bathtub floats by for both friends, and every poke puts something on the poker’s head for both to see, until it all comes down', async ({ crowd }) => {
  const a = await crowd.open('Alice');
  await needHooks(a);
  const b = await crowd.open('Bob', { viewport: { width: 390, height: 844 }, hasTouch: true });
  warnings(a); warnings(b);
  await a.join();
  await b.join();
  for (const f of [a, b]) await sail(f);
  const age = (seconds: number) => Promise.all([a, b].map(f => f.page.evaluate(ms =>
    (window as unknown as { __daveHaulAge: (ms: number) => void }).__daveHaulAge(ms), Math.round(seconds * 1000))));
  type Piles = { mine: number[]; seen: number[][] | null };
  const piles = (f: Friend) => f.page.evaluate(() => (window as unknown as { __daveHaulPiles: () => Piles }).__daveHaulPiles());
  await a.startGame('HAUL');
  await expect(button(a, 'Cast')).toBeVisible();
  await tile(b).tap();
  for (const f of [a, b]) await expect(button(f, 'Crew 2')).toBeVisible();
  // Nobody comes by as the game opens.
  await age(10);
  for (const f of [a, b]) await expect(tile(f).locator('.haul-poke')).toBeHidden();
  let now = 114;
  await age(now);
  for (const f of [a, b]) await expect(button(f, 'Cat in a bathtub')).toBeVisible();
  await Promise.all([shot(a, 'drifter'), shot(b, 'drifter-phone')]);
  const webgl = (await piles(b)).seen !== null;
  if (webgl) expect((await piles(b)).seen).toEqual([[], []]);
  // Alice pokes it until her head is full.
  for (let n = 1; n <= FULL; n++) {
    await button(a, 'Cat in a bathtub').click();
    expect((await piles(a)).mine).toHaveLength(n);
    await expect(tile(b).getByRole('status').filter({ hasText: 'Alice · Foam' })).toHaveCount(1);
    if (n === 1) {
      await age(now + FLIGHT / 2);
      await Promise.all([shot(a, 'tossed'), shot(b, 'tossed-phone')]);
    }
    await age(now += FLIGHT + .1);
    if (webgl) for (const [f, i] of [[a, 0], [b, 1]] as const) await expect.poll(async () => (await piles(f)).seen![i]).toEqual(Array(n).fill(0));
  }
  await Promise.all([shot(a, 'pile'), shot(b, 'pile-phone')]);
  // She has not cast a line by poking, and with a fish on it every tap is the reel's.
  await expect(button(a, 'Cast')).toBeVisible();
  // One too many.
  await button(a, 'Cat in a bathtub').click();
  await expect(tile(b).getByRole('status').filter({ hasText: 'Alice · Splash!' })).toHaveCount(1);
  await age(now + FLIGHT + .4);
  await Promise.all([shot(a, 'toppling'), shot(b, 'toppling-phone')]);
  await age(now += FLIGHT + FALL + .1);
  if (webgl) for (const f of [a, b]) await expect.poll(async () => (await piles(f)).seen).toEqual([[], []]);
  // After a click the space bar is the reel's again.
  await a.page.keyboard.press('Space');
  await expect(button(a, 'Reel')).toBeVisible();
  await expect(button(a, 'Cat in a bathtub')).toBeHidden();
  // The next one is somebody else, and Bob keeps what he was given once it is gone.
  const [places] = await Promise.all([comesBy(b, 715, 'Sheep on balloons'), age(715)]);
  // From the first moment on where it is, not where the cat was until there is a picture of it: a tap would miss it.
  expect(places).toHaveLength(1);
  await expect(button(b, 'Sheep on balloons')).toHaveClass(/unknown/);
  await button(b, 'Sheep on balloons').tap();
  await expect(button(b, 'Sheep on balloons')).not.toHaveClass(/unknown/);
  await expect(tile(a).getByRole('status').filter({ hasText: 'Bob · Balloon dog' })).toHaveCount(1);
  await age(745);
  await expect(tile(b).locator('.haul-poke')).toBeHidden();
  if (webgl) await expect.poll(async () => (await piles(a)).seen![1]).toEqual([1]);
  await Promise.all([shot(a, 'kept'), shot(b, 'kept-phone')]);
});

test('HAUL: the egg every boat has in tow hatches on the third catch on both screens, can be petted, and is still there next time', async ({ crowd }) => {
  const a = await crowd.open('Alice');
  await needHooks(a);
  const b = await crowd.open('Bob', { viewport: { width: 390, height: 844 }, hasTouch: true });
  warnings(a); warnings(b);
  await a.join();
  await b.join();
  for (const f of [a, b]) await sail(f);
  const age = (seconds: number) => Promise.all([a, b].map(f => f.page.evaluate(ms =>
    (window as unknown as { __daveHaulAge: (ms: number) => void }).__daveHaulAge(ms), Math.round(seconds * 1000))));
  type Chicks = { fed: number; stroked?: number; seen: { fed: number; egg: boolean; loved: boolean; napping: boolean }[] | null };
  const chicks = (f: Friend, n?: number) => f.page.evaluate(n => (window as unknown as { __daveHaulChick: (n?: number) => Chicks }).__daveHaulChick(n), n);
  await a.startGame('HAUL');
  await expect(button(a, 'Cast')).toBeVisible();
  await tile(b).tap();
  for (const f of [a, b]) await expect(button(f, 'Crew 2')).toBeVisible();
  const webgl = (await chicks(a)).seen !== null && (await chicks(b)).seen !== null;
  // Nothing else comes up while she fishes.
  for (const f of [a, b]) await tide(f, 10000);
  expect((await chicks(a)).fed).toBe(0);
  await chicks(a, HATCH - 1);
  if (webgl) {
    for (const [f, fed] of [[a, [2, 0]], [b, [0, 2]]] as const) {
      await expect.poll(async () => (await chicks(f)).seen).toEqual(fed.map(fed => ({ fed, egg: true, loved: false, napping: false })));
      await expect(button(f, 'Pet the egg')).toBeVisible();
    }
    await Promise.all([shot(a, 'egg'), shot(b, 'egg-phone')]);
  }
  // Alice fishes until she has one aboard. With a fish on the line every tap is the reel's.
  const covered = await a.page.evaluate(() => new Promise<number>(resolve => {
    const fed = () => (window as unknown as { __daveHaulChick: () => { fed: number } }).__daveHaulChick().fed;
    const action = document.querySelector<HTMLButtonElement>('.haul-action')!, pet = document.querySelector<HTMLButtonElement>('.haul-pet')!;
    let covered = 0;
    function turn() {
      if (fed() > 2) { resolve(covered); return; }
      if (action.textContent === 'Cast') action.click();
      if (action.textContent === 'Reel' && document.querySelector('.haul-gauge.in-zone')) {
        covered += Number(!pet.hidden);
        action.click();
      }
      requestAnimationFrame(turn);
    }
    turn();
  }));
  expect(covered).toBe(0);
  await expect(tile(b).getByRole('status').filter({ hasText: 'Alice · Hatched!' })).toHaveCount(1);
  expect(await a.page.evaluate(() => localStorage.getItem('dave.haulChick'))).toBe('3');
  if (webgl) {
    // By day, however long she took. The clock stands from here on, so the hearts are up for as long as anybody looks.
    await age(20);
    await expect.poll(async () => (await chicks(a)).seen).toEqual([{ fed: 3, egg: false, loved: false, napping: false }, { fed: 0, egg: true, loved: false, napping: false }]);
    await expect.poll(async () => (await chicks(b)).seen).toEqual([{ fed: 0, egg: true, loved: false, napping: false }, { fed: 3, egg: false, loved: false, napping: false }]);
    await expect(button(a, 'Pet the chick')).toHaveClass(/unknown/);
    await button(a, 'Pet the chick').click();
    await expect(button(a, 'Pet the chick')).not.toHaveClass(/unknown/);
    expect((await chicks(a)).stroked).toBe(20000);
    await age(20.8);
    for (const [f, i] of [[a, 0], [b, 1]] as const) await expect.poll(async () => (await chicks(f)).seen!.map(c => c.loved)).toEqual([0, 1].map(n => n === i));
    await Promise.all([shot(a, 'petted'), shot(b, 'petted-phone')]);
    await age(20 + LOVE + 1);
    for (const f of [a, b]) await expect.poll(async () => (await chicks(f)).seen!.some(c => c.loved)).toBe(false);
    // Bob's is an egg still, and a finger does for it too.
    await button(b, 'Pet the egg').tap();
    await expect.poll(async () => (await chicks(a)).seen![1]!.loved).toBe(true);
    // At night the one that is out of its egg naps.
    await age(130);
    for (const [f, i] of [[a, 0], [b, 1]] as const) await expect.poll(async () => (await chicks(f)).seen!.map(c => c.napping)).toEqual([0, 1].map(n => n === i));
    await Promise.all([shot(a, 'nap'), shot(b, 'nap-phone')]);
    // After a click the space bar is the reel's again. That was long after the catch, so the line may go out.
    await button(a, 'Pet the chick').click();
    await a.page.keyboard.press('Space');
    await expect(button(a, 'Cast')).toBeHidden();
  }
  // It waits for whoever leaves.
  await button(a, 'Leave game').click();
  await a.startGame('HAUL');
  await expect(button(a, 'Cast')).toBeVisible();
  expect((await chicks(a)).fed).toBe(HATCH);
});

test('HAUL: a catch goes into the crate, fish alike are worth more sold together, some can go back for a better match, and a line that snaps tips it over', async ({ crowd }) => {
  const a = await crowd.open('Alice', { viewport: { width: 390, height: 844 }, hasTouch: true });
  await needHooks(a);
  warnings(a);
  await a.join();
  await sail(a);
  await a.startGame('HAUL');
  await expect(button(a, 'Cast')).toBeVisible();
  await tide(a, 10000);
  type Crate = { crate: Crated[]; back: number; price: number };
  const crate = (fish?: Crated[]) => a.page.evaluate(fish => (window as unknown as { __daveHaulCrate: (fish?: Crated[]) => Crate }).__daveHaulCrate(fish), fish);
  const box = tile(a).getByRole('group', { name: 'Crate' }), coins = async () => (await saved(a)).coins;
  const f = (id: number, gold = false): Crated => ({ id, gold, plain: 100 });
  // Presses until the line is out: the game takes no cast for a moment after a catch, a loss or a sale.
  const cast = () => a.page.waitForFunction(() => {
    const action = document.querySelector<HTMLButtonElement>('.haul-action')!;
    if (action.textContent === 'Cast') action.click();
    return action.textContent !== 'Cast';
  });
  // What is on the line comes aboard with pulls on green, and is lost with pulls beside it.
  const reel = (target: string) => a.page.waitForFunction(target => {
    const action = document.querySelector<HTMLButtonElement>('.haul-action')!;
    if (action.textContent === 'Reel' && document.querySelector(target)) action.click();
    return action.textContent === 'Cast';
  }, target, { timeout: 30000 });
  await expect(box).toBeHidden();
  // The first one that comes aboard is in it, and the banner that tells of it is not under it.
  const clear = a.page.waitForFunction(() => {
    const [news, crate] = ['.haul-news', '.haul-crate'].map(name => document.querySelector(name)!.getBoundingClientRect());
    return news!.height > 0 && crate!.height > 0 && news!.bottom <= crate!.top;
  }, null, { timeout: 90000 });
  await expect.poll(async () => {
    await cast();
    await reel('.haul-gauge.in-zone');
    return (await crate()).crate.length;
  }, { timeout: 60000 }).toBe(1);
  await clear;
  const [first] = (await crate()).crate;
  await expect(box.getByRole('button', { name: `Throw back ${first!.gold ? 'golden ' : ''}${SPECIES[first!.id]![0]}` })).toBeEnabled();
  await expect(box.getByRole('button', { name: 'Empty' })).toHaveCount(4);
  expect((await box.getByRole('button').first().boundingBox())!.width).toBeGreaterThan(25);
  // Where there is a scene the fish has its picture.
  if (await a.page.evaluate(() => (window as unknown as { __daveHaulCatches: () => unknown }).__daveHaulCatches()) !== null) await expect(box.locator('.drawn')).toHaveCount(1);
  await shot(a, 'crate-first');
  // Two alike and a golden one, which goes with them, are three of a kind. The puffer is alone.
  await crate([f(0), f(2), f(0), f(0, true)]);
  await expect(box.locator('.alike')).toHaveCount(3);
  await expect(box.getByRole('button', { name: 'Sell for 120 coins' })).toHaveText('+120');
  await shot(a, 'crate-match');
  // It can go back, and stay after all, until the next cast.
  const puffer = box.getByRole('button', { name: `Throw back ${SPECIES[2][0]}` });
  await puffer.click();
  await expect(puffer).toHaveAttribute('aria-pressed', 'true');
  await puffer.click();
  await expect(puffer).toHaveAttribute('aria-pressed', 'false');
  await puffer.click();
  await shot(a, 'crate-marked');
  await cast();
  await expect(puffer).toHaveCount(0);
  expect((await crate()).crate.map(({ id }) => id)).toEqual([0, 0, 0]);
  // With a fish on the line it is out of the way, and a line that snaps tips it over.
  await expect(button(a, 'Reel')).toBeVisible();
  await expect(box).toBeHidden();
  // What tells of it stays where it came up, though the crate goes from under it.
  const heights = a.page.evaluate(() => new Promise<number[]>(done => {
    const news = document.querySelector<HTMLElement>('.haul-news')!, seen = new Set<number>(), until = performance.now() + 90000;
    let since = 0;
    requestAnimationFrame(function look(now) {
      if (/^(Line snapped|Got away)/.test(news.textContent!) && !news.hidden) { since ||= now; seen.add(Math.round(news.getBoundingClientRect().bottom)); }
      if (now > until || since && now - since > 1200) done([...seen]); else requestAnimationFrame(look);
    });
  }));
  await reel('.haul-gauge:not(.in-zone)');
  expect((await crate()).crate).toEqual([]);
  expect(await heights).toHaveLength(1);
  await expect(box).toBeHidden();
  // Sold by hand.
  const before = await coins();
  await crate([f(1), f(1), f(1, true), f(1), f(1)]);
  await box.getByRole('button', { name: 'Sell for 1,250 coins' }).click();
  await expect(tile(a).locator('.haul-sold')).toContainText('+1,250');
  await shot(a, 'crate-sold');
  await expect.poll(coins).toBe(before + 1250);
  await expect(box).toBeHidden();
  // One that is still full as the line goes out is sold with it.
  await crate([f(0), f(0), f(1), f(2), f(3)]);
  await cast();
  await expect.poll(coins).toBe(before + 1270);
  expect((await crate()).crate).toEqual([]);
  // And whoever leaves gets what it would bring.
  await crate([f(4), f(4)]);
  await button(a, 'Leave game').click();
  await expect.poll(coins).toBe(before + 1290);
});

type Paint = { pot: number | null; on: number[]; arched: boolean };
const paint = (f: Friend, pot?: number | null, on?: number[]) => f.page.evaluate(([pot, on]) =>
  (window as unknown as { __daveHaulPaint: (pot?: number | null, on?: number[]) => Paint }).__daveHaulPaint(pot, on), [pot, on] as const);
// Most of those below start at 1300 s: nothing is on then, and neither the Emperor nor the shark is on the way.
const clock = (f: Friend, seconds: number) => f.page.evaluate(ms => (window as unknown as { __daveHaulAge: (ms: number) => void }).__daveHaulAge(ms), Math.round(seconds * 1000));

type Court = { here: boolean; bows: string[]; answer: number | null; blest: boolean; paid: boolean; seen: boolean | null };
test('HAUL: whoever bows to the Emperor has a golden fish next, and once two friends have bowed he bows back and it rains gold for both', async ({ crowd }) => {
  const a = await crowd.open('Alice');
  await needHooks(a);
  const b = await crowd.open('Bob', { viewport: { width: 390, height: 844 }, hasTouch: true });
  warnings(a); warnings(b);
  await a.join();
  await b.join();
  for (const f of [a, b]) await sail(f);
  await a.startGame('HAUL');
  await expect(button(a, 'Cast')).toBeVisible();
  await tile(b).tap();
  for (const f of [a, b]) await expect(button(f, 'Crew 2')).toBeVisible();
  const court = (f: Friend) => f.page.evaluate(() => (window as unknown as { __daveHaulEmperor: () => Court }).__daveHaulEmperor());
  const says = (f: Friend, text: string) => expect(tile(f).getByRole('status').filter({ hasText: text })).toHaveCount(1);
  const bowTo = (f: Friend) => button(f, 'Bow to the Emperor');
  for (const f of [a, b]) await clock(f, 395);
  for (const f of [a, b]) await expect(tile(f).locator('.haul-poke')).toBeHidden();
  let now = 411;
  for (const f of [a, b]) await clock(f, now);
  for (const f of [a, b]) await expect(bowTo(f)).toHaveClass(/unknown/, { timeout: 30000 });
  await Promise.all([shot(a, 'emperor'), shot(b, 'emperor-phone')]);
  const webgl = (await court(a)).seen !== null;
  if (webgl) for (const f of [a, b]) expect((await court(f)).seen).toBe(true);
  // Alice bows, and her next fish is a golden one. To one alone he does not bow back.
  await bowTo(a).click();
  await says(b, 'Alice · Bow');
  await expect(bowTo(a)).not.toHaveClass(/unknown/);
  await expect(bowTo(b)).toHaveClass(/unknown/);
  await expect(button(a, 'Cast')).toHaveClass(/gilded/);
  await expect(button(b, 'Cast')).not.toHaveClass(/gilded/);
  for (const f of [a, b]) await clock(f, now += BOW / 2);
  await Promise.all([shot(a, 'bow'), shot(b, 'bow-phone')]);
  expect(await court(b)).toMatchObject({ bows: ['Alice'], answer: null, blest: false });
  const before = await Promise.all([a, b].map(async f => (await saved(f)).coins));
  await bowTo(b).tap();
  const answer = Math.round(1000 * now) + 1000 * WAITS;
  for (const f of [a, b]) await expect.poll(async () => (await court(f)).answer).toBe(answer);
  expect(await court(b)).toMatchObject({ blest: true, paid: false });
  for (const f of [a, b]) await clock(f, answer / 1000 + 1.4);
  for (const f of [a, b]) await says(f, 'The Emperor bows back!');
  await Promise.all([shot(a, 'emperor-bows'), shot(b, 'emperor-bows-phone')]);
  // Once, and the same for both.
  for (const [i, f] of [a, b].entries()) await expect.poll(async () => (await saved(f)).coins).toBe(before[i]! + 2 * loot(COW, 0));
  for (const f of [a, b]) await clock(f, 440);
  for (const f of [a, b]) await expect(tile(f).locator('.haul-poke')).toBeHidden();
  if (webgl) for (const f of [a, b]) await expect.poll(async () => (await court(f)).seen).toBe(false);
  expect((await court(a)).blest).toBe(true);
  // What Alice was promised.
  const crate = await a.page.evaluate(() => new Promise<Crated[]>(resolve => {
    const w = window as unknown as { __daveHaulCrate: () => { crate: Crated[] }; __daveHaulFight: (ms: number) => void };
    const action = document.querySelector<HTMLButtonElement>('.haul-action')!;
    (function turn() {
      const { crate } = w.__daveHaulCrate();
      if (crate.length) { resolve(crate); return; }
      if (action.textContent === 'Cast') action.click();
      if (action.textContent === 'Reel') {
        w.__daveHaulFight(2000);
        if (document.querySelector('.haul-gauge.in-zone')) action.click();
      }
      requestAnimationFrame(turn);
    })();
  }));
  expect(crate.map(({ gold }) => gold)).toEqual([true]);
  expect((await court(a)).blest).toBe(false);
});

type Patient = { here: boolean; sore: number; out: [tooth: number, mine: boolean][]; end: 'snap' | 'cured' | null; held: number; paid: boolean; plasters: string[]; seen: number | null };
// Two friends, one of them on a phone, and what both tests of the shark do with them.
async function dentists(crowd: Crowd) {
  const a = await crowd.open('Alice');
  await needHooks(a);
  const b = await crowd.open('Bob', { viewport: { width: 390, height: 844 }, hasTouch: true });
  warnings(a); warnings(b);
  await a.join();
  await b.join();
  for (const f of [a, b]) await sail(f);
  await a.startGame('HAUL');
  await expect(button(a, 'Cast')).toBeVisible();
  await tile(b).tap();
  for (const f of [a, b]) await expect(button(f, 'Crew 2')).toBeVisible();
  // No fishnado either: whoever was in one is let go of a moment after it, and pulls nothing until then.
  for (const f of [a, b]) await tide(f, 10000);
  const shark = (f: Friend) => f.page.evaluate(() => (window as unknown as { __daveHaulShark: () => Patient }).__daveHaulShark());
  const says = (f: Friend, text: string) => expect(tile(f).getByRole('status').filter({ hasText: text })).toHaveCount(1);
  const tooth = (f: Friend, i: number) => button(f, `Pull tooth ${i + 1}`), all = (f: Friend) => button(f, /^Pull tooth/);
  const both = async (seconds: number) => { for (const f of [a, b]) await clock(f, seconds); };
  const coins = () => Promise.all([a, b].map(async f => (await saved(f)).coins));
  // Pulled by one, and nobody else's then.
  const extract = async (f: Friend, i: number, now: number) => {
    await both(now);
    if (f === b) await tooth(f, i).tap(); else await tooth(f, i).click();
    for (const f of [a, b]) await expect(tooth(f, i)).toBeHidden();
  };
  return { a, b, shark, says, tooth, all, both, coins, extract };
}
test('HAUL: friends pull the teeth of a shark, and whoever pulls the sore one is bitten and loses all of theirs', async ({ crowd }) => {
  const { a, b, shark, says, tooth, all, both, coins, extract } = await dentists(crowd);
  await both(595);
  for (const f of [a, b]) await expect(all(f)).toHaveCount(0);
  await both(605);
  for (const f of [a, b]) await expect(all(f)).toHaveCount(TEETH, { timeout: 30000 });
  for (const f of [a, b]) await expect(tooth(f, 0)).toHaveClass(/unknown/);
  await Promise.all([shot(a, 'shark'), shot(b, 'shark-phone')]);
  const { sore, seen } = await shark(a), safe = Array.from({ length: TEETH }, (_, i) => i).filter(i => i !== sore);
  expect((await shark(b)).sore).toBe(sore);
  await extract(a, safe[0]!, 605);
  // Nothing is won until it is out.
  expect((await shark(a)).held).toBe(0);
  await expect(tooth(a, sore)).not.toHaveClass(/unknown/);
  await both(605.3);
  await Promise.all([shot(a, 'tug'), shot(b, 'tug-phone')]);
  await both(605.9);
  await says(b, `Alice · Tooth ${safe[0]! + 1}`);
  await Promise.all([shot(a, 'tooth'), shot(b, 'tooth-phone')]);
  await extract(b, safe[1]!, 607);
  await both(608);
  await expect.poll(async () => (await shark(b)).held).toBeGreaterThan((await shark(a)).held);
  const { held } = await shark(a);
  expect(held).toBeGreaterThan(0);
  // A tap into its mouth that misses the teeth is not a cast.
  if (seen !== null) {
    const mouth = await b.page.evaluate(() => {
      const boxes = [...document.querySelectorAll('.haul-tooth:not([hidden])')].map(node => node.getBoundingClientRect());
      const middle = (of: number[]) => (Math.min(...of) + Math.max(...of)) / 2;
      return { x: middle(boxes.map(({ x, width }) => x + width / 2)), y: middle(boxes.map(({ y, height }) => y + height / 2)) };
    });
    expect(await b.page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.tagName, mouth)).toBe('CANVAS');
    await b.page.touchscreen.tap(mouth.x, mouth.y);
    await expect(button(b, 'Cast')).toBeVisible();
  }
  const before = await coins();
  await extract(b, sore, 609);
  // Until it snaps the sore one is like any other.
  for (const f of [a, b]) { expect((await shark(f)).end).toBeNull(); await expect(all(f)).toHaveCount(TEETH - 3); }
  await both(609.75);
  for (const f of [a, b]) await expect.poll(async () => (await shark(f)).end).toBe('snap');
  await says(a, 'Bob · Snap!');
  await says(b, 'You · Snap!');
  await expect(all(a)).toHaveCount(0);
  await Promise.all([shot(a, 'snap'), shot(b, 'snap-phone')]);
  await both(610.4);
  await Promise.all([shot(a, 'flung'), shot(b, 'flung-phone')]);
  await both(611);
  for (const f of [a, b]) await expect.poll(async () => (await shark(f)).paid).toBe(true);
  expect(await coins()).toEqual([before[0]! + held, before[1]!]);
  for (const f of [a, b]) await expect.poll(async () => (await shark(f)).plasters).toEqual(['Bob']);
  await both(616);
  for (const f of [a, b]) await expect.poll(async () => (await shark(f)).here).toBe(false);
  await Promise.all([shot(a, 'plaster'), shot(b, 'plaster-phone')]);
});
test('HAUL: a shark with only its sore tooth left is cured, and all that was pulled is worth double', async ({ crowd }) => {
  const { a, b, shark, says, tooth, all, both, coins, extract } = await dentists(crowd), before = await coins();
  let now = 1205;
  await both(now);
  for (const f of [a, b]) await expect(all(f)).toHaveCount(TEETH, { timeout: 30000 });
  const next = (await shark(a)).sore;
  const [first, second, ...rest] = Array.from({ length: TEETH }, (_, i) => i).filter(i => i !== next);
  // Alice has it from the keys: she is at another tooth then, and stays there while the first one gives way.
  await tooth(a, first!).press('Enter');
  for (const f of [a, b]) await expect(tooth(f, first!)).toBeHidden();
  const at = await a.page.evaluate(() => document.activeElement!.getAttribute('aria-label'));
  expect(at).toMatch(/^Pull tooth/);
  await a.page.keyboard.press('Enter');
  expect(await a.page.evaluate(() => document.activeElement!.getAttribute('aria-label'))).toBe(at);
  expect((await shark(a)).out).toHaveLength(1);
  await extract(b, second!, now += 1.5);
  for (const [k, i] of rest.entries()) await extract(k % 2 ? b : a, i, now += 1.5);
  await both(now + TUG - .1);
  const mine = await Promise.all([a, b].map(async f => (await shark(f)).held));
  await both(now += 1);
  for (const f of [a, b]) await says(f, 'No more toothache!');
  await Promise.all([shot(a, 'cured'), shot(b, 'cured-phone')]);
  const doubled = await Promise.all([a, b].map(async f => (await shark(f)).held));
  for (const i of [0, 1]) expect(doubled[i]).toBeGreaterThanOrEqual(2 * mine[i]! - 1);
  await both(now += 1);
  for (const f of [a, b]) await expect.poll(async () => (await shark(f)).paid).toBe(true);
  expect(await coins()).toEqual(before.map((n, i) => n + doubled[i]!));
});

test('HAUL: a catch leaves paint for my boat, all six colours are a rainbow, and the sea washes it off', async ({ crowd }) => {
  const a = await crowd.open('Alice', { viewport: { width: 390, height: 844 }, hasTouch: true });
  await needHooks(a);
  warnings(a);
  await a.join();
  await sail(a);
  await a.startGame('HAUL');
  await expect(button(a, 'Cast')).toBeVisible();
  await tide(a, 10000);
  await clock(a, 1300);
  expect(await paint(a)).toEqual({ pot: null, on: [], arched: false });
  const drop = tile(a).getByRole('button', { name: /^Throw \w+ paint at my boat$/ });
  // The last colour is replaced by that of the next catch. With a fish on the line there is no drop to hit by mistake.
  await paint(a, 3);
  await expect(drop).toBeVisible();
  const covered = await a.page.evaluate(() => new Promise<number>(resolve => {
    const aboard = () => (window as unknown as { __daveHaulCrate: () => { crate: unknown[] } }).__daveHaulCrate().crate.length;
    const action = document.querySelector<HTMLButtonElement>('.haul-action')!;
    let covered = 0;
    (function turn() {
      if (aboard()) { resolve(covered); return; }
      if (action.textContent === 'Cast') action.click();
      if (action.textContent === 'Reel' && document.querySelector('.haul-gauge.in-zone')) {
        covered += document.querySelectorAll('.haul-drop').length;
        action.click();
      }
      requestAnimationFrame(turn);
    })();
  }));
  expect(covered).toBe(0);
  const { pot } = await paint(a);
  await expect(drop).toBeVisible();
  await shot(a, 'paint-drop');
  await drop.tap();
  await expect(drop).toHaveCount(0);
  expect(await paint(a)).toEqual({ pot: null, on: [pot], arched: false });
  // A colour that is on the boat already is no use to it.
  await paint(a, pot);
  await clock(a, 1302);
  await expect(drop).toHaveCount(0);
  await paint(a, 5, [0, 1, 2, 3, 4]);
  await clock(a, 1304);
  await shot(a, 'paint-five');
  await tile(a).getByRole('button', { name: 'Throw violet paint at my boat' }).tap();
  await expect.poll(async () => (await paint(a)).on).toHaveLength(6);
  await clock(a, 1305.5);
  await expect(tile(a).getByRole('status').filter({ hasText: 'You · Rainbow!' })).toHaveCount(1);
  expect((await paint(a)).arched).toBe(true);
  await paint(a, 1);
  await shot(a, 'paint-rainbow');
  await clock(a, 1366);
  await expect.poll(() => paint(a)).toEqual({ pot: 1, on: [], arched: false });
  await expect(tile(a).getByRole('button', { name: 'Throw orange paint at my boat' })).toBeVisible();
});

test('HAUL: paint thrown at a friend sticks to their boat on both screens, and their rainbow is everyone’s', async ({ crowd }) => {
  const a = await crowd.open('Alice');
  await needHooks(a);
  const b = await crowd.open('Bob', { viewport: { width: 390, height: 844 }, hasTouch: true });
  warnings(a); warnings(b);
  await a.join();
  await b.join();
  for (const f of [a, b]) await sail(f);
  await a.startGame('HAUL');
  await expect(button(a, 'Cast')).toBeVisible();
  await tile(b).tap();
  for (const f of [a, b]) await expect(button(f, 'Crew 2')).toBeVisible();
  for (const f of [a, b]) { await tide(f, 10000); await clock(f, 1300); }
  await paint(b, null, [1, 2, 3, 4, 5]);
  await expect.poll(() => tile(a).getByRole('button', { name: /paint/ }).count()).toBe(0);
  // Bob has every colour but red, and Alice none.
  await paint(a, 2);
  await expect(button(a, 'Throw yellow paint at my boat')).toBeVisible();
  await expect(button(a, 'Throw yellow paint at Bob')).toHaveCount(0);
  await paint(a, 0);
  await expect(button(a, 'Throw red paint at my boat')).toBeVisible();
  await button(a, 'Throw red paint at Bob').click();
  await expect.poll(async () => (await paint(b)).on).toEqual([1, 2, 3, 4, 5, 0]);
  expect((await paint(a)).on).toEqual([]);
  // The red is still in the air. Once it has landed there is no more to throw as long as the rainbow stands.
  await paint(a, 2);
  await expect(button(a, 'Throw yellow paint at my boat')).toBeVisible();
  for (const f of [a, b]) await clock(f, 1301.5);
  await expect(tile(a).getByRole('status').filter({ hasText: 'Bob · Rainbow!' })).toHaveCount(1);
  await expect(tile(b).getByRole('status').filter({ hasText: 'You · Rainbow!' })).toHaveCount(1);
  for (const f of [a, b]) expect((await paint(f)).arched).toBe(true);
  await expect(button(a, 'Throw yellow paint at my boat')).toHaveCount(0);
  await Promise.all([shot(a, 'paint-friend'), shot(b, 'paint-friend-phone')]);
});

type Tune = { played: number; tones: number[]; name: string | null; second: number | null; heard: number; seen: { heads: number; air: number } | null };
const tune = (f: Friend, played?: number) => f.page.evaluate(n =>
  (window as unknown as { __daveHaulTune: (n?: number) => Tune }).__daveHaulTune(n), played);
// Casts and pulls until there is one more fish in the crate, and tells what the pulls played.
const reel = (f: Friend) => f.page.evaluate(() => new Promise<number[]>(resolve => {
  const hooks = window as unknown as { __daveHaulCrate: () => { crate: unknown[] }; __daveHaulTune: () => Tune };
  const aboard = () => hooks.__daveHaulCrate().crate.length, before = aboard(), tones: number[] = [];
  const action = document.querySelector<HTMLButtonElement>('.haul-action')!;
  (function turn() {
    if (aboard() > before) { resolve(tones); return; }
    if (action.textContent === 'Cast') action.click();
    if (action.textContent === 'Reel' && document.querySelector('.haul-gauge.in-zone')) {
      action.click();
      // Once this pull is over the next one has a gauge of its own.
      if (!document.querySelector('.haul-gauge.in-zone') || aboard() > before) tones.push(...hooks.__daveHaulTune().tones);
    }
    requestAnimationFrame(turn);
  })();
}));
const ROW = TUNES[0]!, sings = (f: Friend) => tile(f).getByRole('status').filter({ hasText: `♪ ${ROW.name}` });

test('HAUL: every good pull plays the next note of a tune, fish gather to listen, and in the end they sing it', async ({ crowd, browserName }) => {
  const a = await crowd.open('Alice', { viewport: { width: 390, height: 844 }, hasTouch: true });
  await needHooks(a);
  warnings(a);
  await a.join();
  await sail(a);
  await a.startGame('HAUL');
  await expect(button(a, 'Cast')).toBeVisible();
  await tide(a, 10000);
  await clock(a, 1300);
  const tones = await reel(a);
  expect(tones.length).toBeGreaterThan(2);
  expect(tones).toEqual(ROW.notes.slice(0, tones.length).map(({ tone }) => tone));
  expect(await tune(a)).toMatchObject({ played: tones.length, name: null, second: null, heard: 0 });
  // All but one of them are there, only listening.
  const all = voices(ROW).length, { seen } = await tune(a, ENOUGH - 1);
  if (seen) await expect.poll(async () => (await tune(a)).seen!.heads).toBe(all - 1);
  await shot(a, 'choir-listens');
  await reel(a);
  expect(await tune(a)).toMatchObject({ played: 0, name: ROW.name, second: null });
  await expect(sings(a)).toHaveCount(0);
  await clock(a, 1302.5 + LEAD + 3);
  await expect(sings(a)).toHaveCount(1);
  if (browserName === 'chromium') await expect.poll(async () => (await tune(a)).heard).toBeGreaterThan(0);
  expect((await tune(a)).second).toBeCloseTo(3, 5);
  if (seen) await expect.poll(async () => { const { heads, air } = (await tune(a)).seen!; return [heads, air > 2]; }).toEqual([all, true]);
  await shot(a, 'choir-sings');
  await clock(a, 1302.5 + LEAD + ROW.lasts + TAIL + .1);
  await expect(sings(a)).toHaveCount(0);
  expect(await tune(a)).toMatchObject({ played: 0, name: null });
  if (seen) await expect.poll(async () => (await tune(a)).seen!.heads).toBe(0);
});

test('HAUL: the choir that one friend calls up sings on both screens, and everybody starts over', async ({ crowd }) => {
  const a = await crowd.open('Alice');
  await needHooks(a);
  const b = await crowd.open('Bob', { viewport: { width: 390, height: 844 }, hasTouch: true });
  warnings(a); warnings(b);
  await a.join();
  await b.join();
  // Bob fishes another water, with a tune of its own.
  await sail(a);
  await sail(b, { hull: 1 });
  await a.startGame('HAUL');
  await expect(button(a, 'Cast')).toBeVisible();
  await tile(b).tap();
  for (const f of [a, b]) await expect(button(f, 'Crew 2')).toBeVisible();
  for (const f of [a, b]) { await tide(f, 10000); await clock(f, 1300); }
  await tune(b, 20);
  await tune(a, ENOUGH);
  await reel(a);
  await expect.poll(async () => { const { played, name } = await tune(b); return [played, name]; }).toEqual([0, ROW.name]);
  for (const f of [a, b]) await clock(f, 1302.5 + LEAD + 3);
  for (const f of [a, b]) {
    await expect(sings(f)).toHaveCount(1);
    if ((await tune(f)).seen) await expect.poll(async () => (await tune(f)).seen!.heads).toBe(voices(ROW).length);
  }
  await Promise.all([shot(a, 'choir-friend'), shot(b, 'choir-friend-phone')]);
  for (const f of [a, b]) await clock(f, 1302.5 + LEAD + ROW.lasts + TAIL + .1);
  for (const f of [a, b]) await expect(sings(f)).toHaveCount(0);
});

type Rescue = { of: string | null; grab: { at: number; freed?: number; by?: string } | null; hits: number; mine: number; capes: string[]; seen: { held: string[]; capes: string[] } | null };
const rescue = (f: Friend, now?: boolean) => f.page.evaluate(now =>
  (window as unknown as { __daveHaulHero: (now?: boolean) => Rescue }).__daveHaulHero(now), now);
const grown = (f: Friend) => f.page.evaluate(() => (window as unknown as { __daveHaulChick: (n: number) => unknown }).__daveHaulChick(40));
// So many whacks, as fast as the game takes them: it lets a press go by that comes too soon after another.
const whack = (f: Friend, n: number) => f.page.evaluate(n => new Promise<void>(resolve => {
  const action = document.querySelector<HTMLButtonElement>('.haul-action')!;
  const mine = () => (window as unknown as { __daveHaulHero: () => Rescue }).__daveHaulHero().mine;
  (function next() {
    if (n <= 0 || action.textContent !== 'Save!') { resolve(); return; }
    const before = mine();
    action.click();
    if (mine() > before) n--;
    setTimeout(next, 30);
  })();
}), n);
// Presses Cast until the game takes it, which it does not right after a landing.
const press = (f: Friend) => f.page.waitForFunction(() => {
  const action = document.querySelector<HTMLButtonElement>('.haul-action')!;
  if (action.textContent === 'Cast') action.click();
  return action.textContent !== 'Cast';
});

test('HAUL: an octopus grabs the chick instead of a cast, gives it back when it gets bored, and lets go when it is whacked: the hero wears a cape', async ({ crowd }) => {
  const a = await crowd.open('Alice', { viewport: { width: 390, height: 844 }, hasTouch: true });
  await needHooks(a);
  warnings(a);
  await a.join();
  await sail(a);
  await a.startGame('HAUL');
  await expect(button(a, 'Cast')).toBeVisible();
  await tide(a, 10000);
  await clock(a, 1300);
  // None comes for an egg.
  await rescue(a, true);
  await press(a);
  await expect(button(a, 'Casting…')).toBeVisible();
  expect((await rescue(a)).grab).toBeNull();
  await grown(a);
  await reel(a);
  await press(a);
  await expect(button(a, 'Save!')).toBeVisible();
  await expect(tile(a).getByRole('status').filter({ hasText: 'You · Save the chick!' })).toHaveCount(1);
  await expect(button(a, 'Pet the chick')).toHaveCount(0);
  await clock(a, 1302);
  const { seen } = await rescue(a);
  if (seen) await expect.poll(async () => (await rescue(a)).seen!.held).toEqual(['Alice']);
  await whack(a, 3);
  expect(await rescue(a)).toMatchObject({ of: 'Alice', hits: 3, capes: [] });
  await shot(a, 'octopus');
  await clock(a, 1300 + HOLD + FLYING + 1);
  await expect(button(a, 'Cast')).toBeVisible();
  await expect.poll(() => rescue(a)).toMatchObject({ grab: null, capes: [] });
  // The next one is whacked until it lets go.
  await clock(a, 1400);
  await rescue(a, true);
  await press(a);
  await expect(button(a, 'Save!')).toBeVisible();
  await clock(a, 1402);
  const { coins } = await saved(a);
  await whack(a, WHACKS - 1);
  // The last of them, and one more press right after it has let go. That casts no line.
  const pressed = await a.page.evaluate(() => {
    const action = document.querySelector<HTMLButtonElement>('.haul-action')!, texts: (string | null)[] = [];
    const hooks = window as unknown as { __daveHaulAge: (ms: number) => void };
    for (const ms of [1402000, 1402300]) {
      for (const from = performance.now(); performance.now() < from + 150;);
      hooks.__daveHaulAge(ms);
      action.click();
      texts.push(action.textContent);
    }
    return texts;
  });
  expect(pressed).not.toContain('Casting…');
  expect(await rescue(a)).toMatchObject({ mine: WHACKS });
  await expect(button(a, 'Cast')).toBeVisible();
  expect((await rescue(a)).grab).toMatchObject({ at: 1400000, freed: 1402250 });
  await clock(a, 1402.25 + .5 * FLYING);
  await expect(tile(a).getByRole('status').filter({ hasText: 'You · Hero!' })).toHaveCount(1);
  expect((await rescue(a)).capes).toEqual(['Alice']);
  expect((await saved(a)).coins).toBeGreaterThan(coins);
  if (seen) await expect.poll(async () => (await rescue(a)).seen!.capes).toEqual(['Alice']);
  await shot(a, 'hero');
  await clock(a, 1402.25 + FLYING + 1);
  await expect.poll(() => rescue(a)).toMatchObject({ grab: null, capes: ['Alice'] });
  await expect(button(a, 'Cast')).toBeVisible();
  await shot(a, 'cape');
  await clock(a, 1403 + CAPE);
  await expect.poll(async () => (await rescue(a)).capes).toEqual([]);
});

test('HAUL: friends whack an octopus together, the one who hit it most flies the chick home on both screens, and both wear capes', async ({ crowd }) => {
  const a = await crowd.open('Alice');
  await needHooks(a);
  const b = await crowd.open('Bob', { viewport: { width: 390, height: 844 }, hasTouch: true });
  warnings(a); warnings(b);
  await a.join();
  await b.join();
  for (const f of [a, b]) await sail(f);
  await a.startGame('HAUL');
  await expect(button(a, 'Cast')).toBeVisible();
  await tile(b).tap();
  for (const f of [a, b]) await expect(button(f, 'Crew 2')).toBeVisible();
  for (const f of [a, b]) { await tide(f, 10000); await clock(f, 1300); await grown(f); }
  await rescue(b, true);
  await press(b);
  for (const f of [a, b]) await expect(button(f, 'Save!')).toBeVisible();
  await expect(tile(a).getByRole('status').filter({ hasText: 'Bob · Save the chick!' })).toHaveCount(1);
  for (const f of [a, b]) await clock(f, 1302);
  await whack(b, 3);
  await whack(a, WHACKS - 4);
  for (const f of [a, b]) await expect.poll(async () => (await rescue(f)).hits).toBe(WHACKS - 1);
  await Promise.all([shot(a, 'octopus-friend'), shot(b, 'octopus-friend-phone')]);
  await whack(a, 1);
  for (const f of [a, b]) await expect.poll(async () => (await rescue(f)).grab?.freed).toBe(1302250);
  for (const f of [a, b]) await clock(f, 1302.25 + .5 * FLYING);
  await expect(tile(a).getByRole('status').filter({ hasText: 'You · Hero!' })).toHaveCount(1);
  await expect(tile(b).getByRole('status').filter({ hasText: 'Alice · Hero!' })).toHaveCount(1);
  for (const f of [a, b]) {
    await expect.poll(async () => (await rescue(f)).capes.sort()).toEqual(['Alice', 'Bob']);
    if ((await rescue(f)).seen) await expect.poll(async () => (await rescue(f)).seen!.capes.sort()).toEqual(['Alice', 'Bob']);
  }
  await Promise.all([shot(a, 'hero-friend'), shot(b, 'hero-friend-phone')]);
  for (const f of [a, b]) await clock(f, 1302.25 + FLYING + 1);
  for (const f of [a, b]) await expect(button(f, 'Cast')).toBeVisible();
});

type Toy = { ball: { of: number; n: number; at: number; by: string } | null; x: number; y: number; wet: number | null; ripe: boolean; longest: number; seen: number | null };
const toy = (f: Friend) => f.page.evaluate(() => (window as unknown as { __daveHaulBall: () => Toy }).__daveHaulBall());
const hits = async (f: Friend) => (await toy(f)).ball?.n ?? 0;
// Keeps the beach ball up until it was hit `n` times, each time as soon as it can be, with the room's clock held from `from`
// on. Answers what that shows in the end.
const volley = (f: Friend, n: number, from: number) => f.page.evaluate(({ n, from }) => new Promise<number>(resolve => {
  const hooks = window as unknown as { __daveHaulBall: () => Toy; __daveHaulAge: (ms: number) => void };
  let ms = 1000 * from;
  (function next() {
    for (let i = 0; i < 20; i++) {
      const { ball, ripe } = hooks.__daveHaulBall();
      if (ball && ball.n >= n) { resolve(ms / 1000); return; }
      if (!ball || ripe) document.querySelector<HTMLButtonElement>('.haul-toy')!.click();
      else hooks.__daveHaulAge(ms += 20);
    }
    setTimeout(next, 0);
  })();
}), { n, from });

test('HAUL: a beach ball is kept up on a phone, turns into something else, and pays when it falls: the best volley stays on it', async ({ crowd }) => {
  const a = await crowd.open('Alice', { viewport: { width: 390, height: 844 }, hasTouch: true });
  await needHooks(a);
  warnings(a);
  await a.join();
  await sail(a);
  await a.startGame('HAUL');
  await expect(button(a, 'Cast')).toBeVisible();
  await tide(a, 10000);
  await clock(a, 1300);
  await shot(a, 'ball');
  await button(a, 'Beach ball').tap();
  expect((await toy(a)).ball).toMatchObject({ of: 1300000, n: 1 });
  // On its way up it cannot be hit, and a tap that misses it is not a cast.
  await clock(a, 1300.8);
  await button(a, 'Beach ball').tap();
  // The click of that touch would be let go by anyway.
  await a.page.waitForTimeout(750);
  await tile(a).locator('.haul-world').tap({ position: { x: 60, y: 170 } });
  // Asked once: a line that was cast is in again after a while.
  expect(await tile(a).locator('.haul-action').textContent()).toBe('Cast');
  expect(await hits(a)).toBe(1);
  let now = await volley(a, 2, 1300.8);
  await clock(a, now += 1.35);
  await expect(tile(a).locator('.haul-toy')).toHaveClass(/ripe/);
  await shot(a, 'ball-ripe');
  const [name, , melon] = LOOKS[1];
  now = await volley(a, melon, now);
  await expect(button(a, name)).toBeVisible();
  const { seen } = await toy(a);
  if (seen !== null) await expect.poll(async () => (await toy(a)).seen).toBe(1);
  await clock(a, now += .4);
  await shot(a, 'ball-melon');
  const { coins } = await saved(a);
  await clock(a, now += 4);
  await expect(tile(a).getByRole('status').filter({ hasText: `Beach ball · ${melon}!` })).toHaveCount(1);
  expect((await saved(a)).coins).toBeGreaterThan(coins);
  expect(await a.page.evaluate(() => localStorage.getItem('dave.haulVolley'))).toBe(String(melon));
  await expect(tile(a).locator('.haul-toy')).toHaveText(new RegExp(`👑 ${melon}$`));
  await expect(button(a, 'Beach ball')).toBeVisible();
  await shot(a, 'ball-best');
  // Now that nobody plays the same tap casts, and once something bites every tap is the reel's.
  await tile(a).locator('.haul-world').tap({ position: { x: 60, y: 170 } });
  await expect(button(a, 'Casting…')).toBeVisible();
  await expect(tile(a).locator('.haul-toy')).toBeHidden();
});

test('HAUL: friends keep one beach ball up between them, see each other hit it, and both are paid for all of it', async ({ crowd }) => {
  const a = await crowd.open('Alice');
  await needHooks(a);
  const b = await crowd.open('Bob', { viewport: { width: 390, height: 844 }, hasTouch: true });
  warnings(a); warnings(b);
  await a.join();
  await b.join();
  for (const f of [a, b]) await sail(f);
  await a.startGame('HAUL');
  await expect(button(a, 'Cast')).toBeVisible();
  await tile(b).tap();
  for (const f of [a, b]) await expect(button(f, 'Crew 2')).toBeVisible();
  for (const f of [a, b]) { await tide(f, 10000); await clock(f, 1300); }
  const before = await Promise.all([a, b].map(async f => (await saved(f)).coins));
  // In turns: whoever has not hit it last hits it next.
  let now = 1300;
  for (let n = 1; n <= COUNTS; n++) {
    const [f, other] = n % 2 ? [a, b] : [b, a];
    await clock(f, now);
    now = await volley(f, n, now);
    await clock(other, now);
    await expect.poll(() => hits(other)).toBe(n);
    // A finger that is on it too early hits nothing, and casts no line either when its click goes to the water.
    if (n === 1) expect(await b.page.evaluate(() => {
      document.querySelector('.haul-toy')!.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true }));
      document.querySelector<HTMLElement>('.haul-world')!.click();
      return document.querySelector('.haul-action')!.textContent;
    })).toBe('Cast');
  }
  expect((await toy(a)).ball).toEqual((await toy(b)).ball);
  for (const f of [a, b]) await clock(f, now + .25);
  await Promise.all([shot(a, 'ball-friend'), shot(b, 'ball-friend-phone')]);
  for (const f of [a, b]) await clock(f, now + 5);
  for (const f of [a, b]) await expect(tile(f).getByRole('status').filter({ hasText: `Beach ball · ${COUNTS}!` })).toHaveCount(1);
  for (const [i, f] of [a, b].entries()) expect((await saved(f)).coins).toBeGreaterThan(before[i]!);
  // Anybody can serve the next one.
  await button(b, 'Beach ball').tap();
  await expect.poll(async () => (await toy(a)).ball).toMatchObject({ of: Math.round(1000 * (now + 5)), n: 1 });
});

test('HAUL: a boat has its lamp lit from dusk until the sun comes up in the mist', async ({ crowd }) => {
  const a = await crowd.open('Alice', { viewport: { width: 390, height: 844 }, hasTouch: true });
  await needHooks(a);
  warnings(a);
  await a.join();
  await sail(a);
  await a.startGame('HAUL');
  await expect(button(a, 'Cast')).toBeVisible();
  await tide(a, 10000);
  const lit = () => a.page.evaluate(() => (window as unknown as { __daveHaulLamps: () => number | null }).__daveHaulLamps());
  // A day of the harbour lasts 260 s: noon at 1040, then dusk, midnight, dawn and noon again.
  await clock(a, 1040);
  test.skip(await lit() === null, 'no WebGL here, so nothing to light');
  for (const [name, at, lamps] of [['noon', 1040, 0], ['midnight', 1170, 1], ['dawn', 1235, 0], ['noon', 1300, 0]] as const) {
    await clock(a, at);
    await expect.poll(lit, { message: `lamps at ${name}` }).toBe(lamps);
    await shot(a, `lamps-${name}`);
  }
});

type Stowaway = { by: string; antic: number; ready: boolean; down: boolean; seen: number | null };
const gnome = (f: Friend, antic?: number) => f.page.evaluate(n => (window as unknown as { __daveHaulGnome: (n?: number) => Stowaway }).__daveHaulGnome(n), antic);

const gnomeless = (f: Friend) => f.page.evaluate(() => (window as unknown as { __daveHaulLamps: () => number | null }).__daveHaulLamps() === null);

test('HAUL: the gnome never moves while a friend looks, but is up to something else whenever they looked away', async ({ crowd }) => {
  const a = await crowd.open('Alice', { viewport: { width: 390, height: 844 }, hasTouch: true });
  await needHooks(a);
  warnings(a);
  await a.join();
  await sail(a);
  await a.startGame('HAUL');
  await expect(button(a, 'Cast')).toBeVisible();
  await tide(a, 10000);
  await clock(a, 1300);
  test.skip(await gnomeless(a), 'no WebGL here, so no gnome');
  await gnome(a, 2);
  // He is built bit by bit, and so is what comes next.
  const settled = (antic: number) => expect.poll(() => gnome(a), { timeout: 60000 }).toMatchObject({ by: 'Alice', antic, seen: antic, ready: true, down: true });
  await settled(2);
  await expect(button(a, 'Gnome on the loo')).toBeVisible();
  await shot(a, 'gnome-alone');
  await clock(a, 1304);
  expect((await gnome(a)).antic).toBe(2);
  // A page is enough to look away...
  await button(a, 'Crew 1').tap();
  await expect.poll(async () => (await gnome(a)).antic).not.toBe(2);
  await expect(tile(a).locator('.haul-imp')).toBeHidden();
  const { antic } = await gnome(a);
  await button(a, 'Back').tap();
  await settled(antic);
  // ...and so is a fish on the line, which has every tap.
  await expect(button(a, ANTICS[antic]!)).toBeVisible();
  await button(a, 'Cast').tap();
  await expect(tile(a).locator('.haul-imp')).toBeHidden();
  await expect.poll(async () => (await gnome(a)).antic).not.toBe(antic);
});

test('HAUL: friends have the gnome by the same boat but each see him do something else, and a tap sends him to the other boat', async ({ crowd }) => {
  const a = await crowd.open('Alice');
  await needHooks(a);
  const b = await crowd.open('Bob', { viewport: { width: 390, height: 844 }, hasTouch: true });
  // Alice sees no flight: for her he is on the other boat at once.
  await a.page.emulateMedia({ reducedMotion: 'reduce' });
  warnings(a); warnings(b);
  await a.join();
  await b.join();
  for (const f of [a, b]) await sail(f);
  await a.startGame('HAUL');
  await expect(button(a, 'Cast')).toBeVisible();
  await tile(b).tap();
  for (const f of [a, b]) await expect(button(f, 'Crew 2')).toBeVisible();
  for (const f of [a, b]) { await tide(f, 10000); await clock(f, 1300); }
  test.skip(await gnomeless(a) || await gnomeless(b), 'no WebGL here, so no gnome');
  await gnome(a, 2);
  await gnome(b, 6);
  for (const [f, antic] of [[a, 2], [b, 6]] as const) await expect.poll(() => gnome(f), { timeout: 60000 }).toMatchObject({ antic, seen: antic, ready: true, down: true });
  const { by } = await gnome(a), other = by === 'Alice' ? 'Bob' : 'Alice';
  expect((await gnome(b)).by).toBe(by);
  await expect(button(a, 'Gnome on the loo')).toBeVisible();
  await expect(button(b, 'Definitely a penguin')).toBeVisible();
  await Promise.all([shot(a, 'gnome'), shot(b, 'gnome-phone')]);
  // A tap too many on him casts no line. In the air he cannot be tapped.
  expect(await b.page.evaluate(() => {
    document.querySelector<HTMLElement>('.haul-imp')!.click();
    document.querySelector<HTMLElement>('.haul-world')!.click();
    return document.querySelector('.haul-action')!.textContent;
  })).toBe('Cast');
  await expect.poll(() => gnome(b)).toMatchObject({ by: other, down: false, antic: 6 });
  await expect(tile(b).locator('.haul-imp')).toBeHidden();
  await expect.poll(() => gnome(a)).toMatchObject({ by: other, down: true });
  const { antic: next } = await gnome(a);
  expect(next).not.toBe(2);
  for (const f of [a, b]) await clock(f, 1300.5);
  await shot(b, 'gnome-flies-phone');
  // On the other boat he is up to something else for both, and she did not see him change.
  for (const [f, was] of [[a, 2], [b, 6]] as const) {
    await clock(f, 1302);
    await expect.poll(() => gnome(f)).toMatchObject({ by: other, down: true });
    const { antic } = await gnome(f);
    expect(antic).not.toBe(was);
    await expect(button(f, ANTICS[antic]!)).toBeVisible();
  }
  expect((await gnome(a)).antic).toBe(next);
  await Promise.all([shot(a, 'gnome-moved'), shot(b, 'gnome-moved-phone')]);
});

type Fuse = { on: string | null; n: number; left: number; off: number | null; black: string[]; seen: { ready: boolean; bomb: 'bomb' | 'bang' | null; black: string[] } | null };
// The bomb as this friend's app has it. With `now` their next cast brings one.
const bomb = (f: Friend, now?: boolean) => f.page.evaluate(now => (window as unknown as { __daveHaulBomb: (now?: boolean) => Fuse }).__daveHaulBomb(now), now);
const AWAY = .65, PAUSE = .55;

test('HAUL: alone a bomb is thrown overboard, the later the better, but whoever waits too long is black with soot', async ({ crowd }) => {
  const a = await crowd.open('Alice', { viewport: { width: 390, height: 844 }, hasTouch: true });
  await needHooks(a);
  warnings(a);
  await a.join();
  await sail(a);
  await a.startGame('HAUL');
  await expect(button(a, 'Cast')).toBeVisible();
  await tide(a, 10000);
  let now = 1300;
  await clock(a, now);
  await expect.poll(async () => (await bomb(a)).seen?.ready ?? true, { timeout: 60000 }).toBe(true);
  const says = (text: string) => expect(tile(a).getByRole('status').filter({ hasText: text })).toHaveCount(1);
  const stake = async () => Number((await tile(a).locator('.haul-pot').textContent())!.replace(/\D/g, ''));
  await bomb(a, true);
  await button(a, 'Cast').tap();
  await says('You · Bomb!');
  const early = await stake();
  // It is still on its way up, so a second tap neither throws it nor casts a line.
  await button(a, 'Throw!').tap();
  expect(await bomb(a)).toMatchObject({ on: 'You', n: 0 });
  await clock(a, now += 5);
  await expect.poll(stake).toBeGreaterThan(early);
  await expect(button(a, 'Throw the bomb')).toBeVisible();
  await shot(a, 'bomb');
  const { coins } = await saved(a);
  await button(a, 'Throw the bomb').tap();
  await expect(tile(a).locator('.haul-bomb')).toBeHidden();
  expect((await saved(a)).coins).toBe(coins);
  await clock(a, now += AWAY + PAUSE + .4);
  await says('Boom!');
  await shot(a, 'bomb-overboard');
  const { coins: paid } = await saved(a);
  expect(paid).toBeGreaterThan(coins + early);
  await clock(a, now += 4);
  await expect.poll(() => bomb(a)).toMatchObject({ on: null, black: [] });
  // The next one is held for too long.
  await bomb(a, true);
  await press(a);
  await says('You · Bomb!');
  const { left } = await bomb(a);
  await clock(a, now += left + .2);
  await expect(tile(a).locator('.haul-bomb')).toBeHidden();
  // Too late to throw it, and that casts no line.
  await button(a, 'Cast').tap();
  expect(await tile(a).locator('.haul-action').textContent()).toBe('Cast');
  expect((await bomb(a)).black).toEqual([]);
  await clock(a, now += PAUSE);
  await says('You · Boom!');
  await shot(a, 'bomb-bang');
  await clock(a, now += 4);
  await expect.poll(() => bomb(a)).toMatchObject({ on: null, black: ['Alice'] });
  if ((await bomb(a)).seen) await expect.poll(async () => (await bomb(a)).seen!.black).toEqual(['Alice']);
  await expect(button(a, 'Cast')).toBeVisible();
  await shot(a, 'bomb-soot');
  expect((await saved(a)).coins).toBe(paid);
});

test('HAUL: friends throw a bomb to each other, and when it goes off one of them is black and the other has the fish', async ({ crowd }) => {
  const a = await crowd.open('Alice');
  await needHooks(a);
  const b = await crowd.open('Bob', { viewport: { width: 390, height: 844 }, hasTouch: true });
  warnings(a); warnings(b);
  await a.join();
  await b.join();
  for (const f of [a, b]) await sail(f);
  await a.startGame('HAUL');
  await expect(button(a, 'Cast')).toBeVisible();
  await tile(b).tap();
  for (const f of [a, b]) await expect(button(f, 'Crew 2')).toBeVisible();
  let now = 1300;
  const both = async (seconds: number) => { for (const f of [a, b]) await clock(f, seconds); };
  for (const f of [a, b]) await tide(f, 10000);
  await both(now);
  for (const f of [a, b]) await expect.poll(async () => (await bomb(f)).seen?.ready ?? true, { timeout: 60000 }).toBe(true);
  const before = await Promise.all([a, b].map(async f => (await saved(f)).coins));
  // Bob has a line out meanwhile.
  await press(b);
  await b.page.evaluate(() => (window as unknown as { __daveHaulBite: (ms: number) => void }).__daveHaulBite(600000));
  await bomb(a, true);
  await button(a, 'Cast').click();
  await expect.poll(() => bomb(b)).toMatchObject({ on: 'Alice', n: 0 });
  await expect(button(b, 'Casting…')).toBeVisible();
  await both(now += AWAY);
  await expect(button(a, 'Throw the bomb')).toBeVisible();
  await button(a, 'Throw the bomb').click();
  await expect.poll(() => bomb(b)).toMatchObject({ on: 'You', n: 1 });
  await expect(tile(a).locator('.haul-bomb')).toBeHidden();
  await both(now += AWAY);
  await expect(button(b, 'Throw the bomb')).toBeVisible();
  await Promise.all([shot(a, 'bomb-friend'), shot(b, 'bomb-friend-phone')]);
  // The big button does it as well, even if his fish has just bitten, and with it the space bar.
  await expect(button(b, 'Throw!')).toBeVisible();
  await b.page.evaluate(() => {
    const w = window as unknown as { __daveHaulBite: (ms: number) => void; __daveHaulFight: (ms?: number) => void };
    w.__daveHaulBite(0);
    document.querySelector<HTMLButtonElement>('.haul-action')!.click();
    // That one is not for him.
    w.__daveHaulFight(600000);
  });
  await expect.poll(() => bomb(a)).toMatchObject({ on: 'You', n: 2 });
  await expect(button(b, 'Cast')).toBeVisible();
  await b.page.evaluate(() => (window as unknown as { __daveHaulFight: (ms?: number) => void }).__daveHaulFight());
  await both(now += AWAY);
  await a.page.keyboard.press('Space');
  await expect.poll(() => bomb(b)).toMatchObject({ on: 'You', n: 3 });
  const { left } = await bomb(b);
  await both(now += left + PAUSE + .25);
  for (const [f, who] of [[a, 'Bob'], [b, 'You']] as const) await expect(tile(f).getByRole('status').filter({ hasText: `${who} · Boom!` })).toHaveCount(1);
  await Promise.all([shot(a, 'bomb-friend-bang'), shot(b, 'bomb-friend-bang-phone')]);
  await both(now += 5);
  for (const f of [a, b]) await expect.poll(() => bomb(f)).toMatchObject({ on: null, black: ['Bob'] });
  const after = await Promise.all([a, b].map(async f => (await saved(f)).coins));
  expect(after[0]).toBeGreaterThan(before[0]!);
  expect(after[1]).toBe(before[1]);
  if ((await bomb(a)).seen) await expect.poll(async () => (await bomb(a)).seen!.black).toEqual(['Bob']);
  await Promise.all([shot(a, 'bomb-friend-soot'), shot(b, 'bomb-friend-soot-phone')]);
});

type Legend = { here: boolean; loose: number; rod: string | null; golden: boolean; seen: { ready: boolean; out: boolean | null; on: string[]; gilt: string[] } | null };
// The stone with the golden rod as this friend's app has it. It comes at 301 s of the room's clock.
const stone = (f: Friend) => f.page.evaluate(() => (window as unknown as { __daveHaulStone: () => Legend }).__daveHaulStone());
const RISEN = 301;

test('HAUL: a golden rod is stuck in a stone, nobody gets it out before its time, and whoever does fishes gold with it for a minute', async ({ crowd }) => {
  const a = await crowd.open('Alice', { viewport: { width: 390, height: 844 }, hasTouch: true });
  await needHooks(a);
  warnings(a);
  await a.join();
  await sail(a);
  await a.startGame('HAUL');
  await expect(button(a, 'Cast')).toBeVisible();
  await tide(a, 10000);
  const grip = tile(a).locator('.haul-grip'), says = (text: string) => expect(tile(a).getByRole('status').filter({ hasText: text })).toHaveCount(1);
  await clock(a, RISEN + .5);
  await says('A golden rod in a stone!');
  await expect(grip).toBeHidden();
  await expect.poll(async () => (await stone(a)).seen?.ready ?? true, { timeout: 60000 }).toBe(true);
  await clock(a, RISEN + 4);
  await expect(button(a, 'Pull the golden rod')).toHaveClass(/unknown/);
  // Too early. She is over at the stone for it, and has cast no line.
  await button(a, 'Pull the golden rod').tap();
  await expect(grip).not.toHaveClass(/unknown/);
  await clock(a, RISEN + 4.3);
  if ((await stone(a)).seen) await expect.poll(async () => (await stone(a)).seen!.on).toEqual(['Alice']);
  await shot(a, 'stone');
  await clock(a, RISEN + 4 + HEAVE + .1);
  await expect(grip).toBeVisible();
  expect(await stone(a)).toMatchObject({ here: true, rod: null, golden: false });
  await expect(button(a, 'Cast')).toBeVisible();
  // Its time has come, which nobody can tell until it is out. Whoever goes on tapping then casts no line.
  const { loose } = await stone(a), out = RISEN + loose + .2 + HEAVE;
  await clock(a, RISEN + loose + .2);
  await button(a, 'Pull the golden rod').tap();
  await expect(grip).toBeVisible();
  expect(await stone(a)).toMatchObject({ rod: null, golden: false });
  await a.page.waitForTimeout(800);
  const verb = await a.page.evaluate(ms => new Promise<string | null>(resolve => {
    const grip = document.querySelector<HTMLButtonElement>('.haul-grip')!, action = document.querySelector<HTMLButtonElement>('.haul-action')!;
    (window as unknown as { __daveHaulAge: (ms: number) => void }).__daveHaulAge(ms);
    (function next() {
      if (!grip.hidden) { requestAnimationFrame(next); return; }
      action.click();
      resolve(action.textContent);
    })();
  }), Math.round(1000 * (out + .3)));
  expect(verb).toBe('Cast');
  await says('You · Golden rod!');
  await expect(grip).toBeHidden();
  expect(await stone(a)).toMatchObject({ rod: 'You', golden: true });
  await clock(a, out + 1.6);
  if ((await stone(a)).seen) await expect.poll(async () => (await stone(a)).seen).toMatchObject({ out: true, on: ['Alice'], gilt: [] });
  await shot(a, 'stone-out');
  // Back on her boat every fish is a golden one, until the minute is over.
  await clock(a, out + POSE + 1);
  if ((await stone(a)).seen) await expect.poll(async () => (await stone(a)).seen).toMatchObject({ on: [], gilt: ['Alice'] });
  await shot(a, 'stone-gilt');
  for (let n = 1; n <= 2; n++) {
    await expect(tile(a).locator('.haul-action')).toHaveClass(/gilded/);
    await press(a);
    await reel(a);
    await expect(tile(a).locator('.haul-news')).toContainText('Golden');
  }
  await clock(a, out + GOLDEN + .1);
  await expect.poll(() => stone(a)).toMatchObject({ here: false, rod: null, golden: false });
  if ((await stone(a)).seen) await expect.poll(async () => (await stone(a)).seen!.gilt).toEqual([]);
});

test('HAUL: friends tug at the golden rod together, one of them gets it on both screens, and the other one bows', async ({ crowd }) => {
  const a = await crowd.open('Alice');
  await needHooks(a);
  const b = await crowd.open('Bob', { viewport: { width: 390, height: 844 }, hasTouch: true });
  warnings(a); warnings(b);
  await a.join();
  await b.join();
  for (const f of [a, b]) await sail(f);
  await a.startGame('HAUL');
  await expect(button(a, 'Cast')).toBeVisible();
  await tile(b).tap();
  for (const f of [a, b]) await expect(button(f, 'Crew 2')).toBeVisible();
  const both = async (seconds: number) => { for (const f of [a, b]) await clock(f, seconds); };
  for (const f of [a, b]) await tide(f, 10000);
  await both(RISEN + .5);
  for (const f of [a, b]) await expect.poll(async () => (await stone(f)).seen?.ready ?? true, { timeout: 60000 }).toBe(true);
  await both(RISEN + 4);
  await button(b, 'Pull the golden rod').tap();
  await both(RISEN + 4.3);
  for (const f of [a, b]) if ((await stone(f)).seen) await expect.poll(async () => (await stone(f)).seen!.on).toEqual(['Bob']);
  // Both at the same moment: then it is still only one of them who has it, and both apps say the same one.
  const { loose } = await stone(a), out = RISEN + loose + .2 + HEAVE;
  expect((await stone(b)).loose).toBe(loose);
  await both(RISEN + loose + .2);
  await button(a, 'Pull the golden rod').click();
  await button(b, 'Pull the golden rod').tap();
  await both(RISEN + loose + .5);
  for (const f of [a, b]) if ((await stone(f)).seen) await expect.poll(async () => (await stone(f)).seen!.on.sort()).toEqual(['Alice', 'Bob']);
  await Promise.all([shot(a, 'stone-friends'), shot(b, 'stone-friends-phone')]);
  await both(out + 1.6);
  // (Until they have heard of each other's tug, both take it for theirs.)
  await expect.poll(async () => [(await stone(a)).rod, (await stone(b)).rod].filter(rod => rod === 'You')).toHaveLength(1);
  const [won, lost, name] = (await stone(a)).rod === 'You' ? [a, b, 'Alice'] as const : [b, a, 'Bob'] as const;
  await expect.poll(() => stone(lost)).toMatchObject({ rod: name, golden: false });
  await expect.poll(() => stone(won)).toMatchObject({ rod: 'You', golden: true });
  await expect(tile(lost).getByRole('status').filter({ hasText: `${name} · Golden rod!` })).toHaveCount(1);
  for (const f of [a, b]) if ((await stone(f)).seen) await expect.poll(async () => (await stone(f)).seen).toMatchObject({ out: true, on: [name] });
  await Promise.all([shot(a, 'stone-bow'), shot(b, 'stone-bow-phone')]);
  await both(out + POSE + 1);
  for (const f of [a, b]) if ((await stone(f)).seen) await expect.poll(async () => (await stone(f)).seen!.gilt).toEqual([name]);
  await Promise.all([shot(a, 'stone-theirs'), shot(b, 'stone-theirs-phone')]);
});

type Fir = { hung: number; mine: number; full: boolean; lit: number | null; waits: boolean; santas: string[]; seen: { hung: number; lit: boolean; gifts: number; away: number } | null };
// The Christmas tree as this friend's app has it, or with `n` fish on it, `own` of them theirs and the rest nobody's who is here.
const fir = (f: Friend, n?: number, own = 0) => f.page.evaluate(([n, own]) => (window as unknown as { __daveHaulTree: (n?: number, own?: number) => Fir }).__daveHaulTree(n, own), [n, own] as const);
const looks = (f: Friend) => f.page.evaluate(() => (window as unknown as { __daveHaulOutfits: () => number[] | null }).__daveHaulOutfits());
// Under the same weather as every other test's day, but at Christmas.
let XMAS = dayOf(Date.UTC(2100, 11, 1));
while (weatherOf(XMAS).name !== 'Fair winds') XMAS++;

test('HAUL: at Christmas a landed fish hangs on the tree, the last one lights it, and the present under it is opened with one tap', async ({ crowd }) => {
  const a = await crowd.open('Alice', { viewport: { width: 390, height: 844 }, hasTouch: true });
  await needHooks(a);
  warnings(a);
  await a.join();
  await sail(a, { day: XMAS });
  await a.startGame('HAUL');
  await expect(button(a, 'Cast')).toBeVisible();
  await tide(a, 10000);
  const start = 1300, gift = tile(a).locator('.haul-gift'), says = (text: string) => expect(tile(a).getByRole('status').filter({ hasText: text })).toHaveCount(1);
  await clock(a, start);
  if ((await looks(a)) !== null) await expect.poll(async () => (await fir(a)).seen, { timeout: 60000 }).toEqual({ hung: 0, lit: false, gifts: 0, away: 0 });
  expect(await fir(a, LADEN - 1)).toMatchObject({ mine: 0, full: false, lit: null });
  await reel(a);
  // It is on its way there now.
  expect(await fir(a)).toMatchObject({ hung: LADEN - 1, mine: 1, full: true, lit: null, waits: false });
  const lit = start + SHOWN + FLY;
  await clock(a, lit + .1);
  await says('The Christmas tree is lit!');
  expect(await fir(a)).toMatchObject({ hung: LADEN, waits: true });
  await expect(gift).toBeHidden();
  await clock(a, lit + DROPPED + 1);
  await expect(button(a, 'Open your present')).toBeVisible();
  if ((await fir(a)).seen) await expect.poll(async () => (await fir(a)).seen).toEqual({ hung: LADEN, lit: true, gifts: 1, away: 0 });
  // The drop of paint that came with the fish does not hang in front of it.
  expect((await paint(a)).pot).not.toBeNull();
  await expect(tile(a).locator('.haul-drop')).toHaveCount(0);
  await shot(a, 'fir');
  const { coins } = await saved(a);
  await button(a, 'Open your present').tap();
  await expect(gift).toBeHidden();
  // One tap too many casts no line.
  const verb = await a.page.evaluate(() => {
    const gift = document.querySelector<HTMLButtonElement>('.haul-gift')!, action = document.querySelector<HTMLButtonElement>('.haul-action')!;
    gift.click();
    action.click();
    return action.textContent;
  });
  expect(verb).toBe('Cast');
  expect((await saved(a)).coins - coins).toBe(Math.ceil(2 * common(0)));
  // On its way.
  await clock(a, lit + DROPPED + 1 + HOPS / 2);
  expect((await fir(a)).santas).toEqual([]);
  if ((await fir(a)).seen) await expect.poll(async () => (await fir(a)).seen!.away).toBe(1);
  await shot(a, 'fir-present');
  await clock(a, lit + DROPPED + 1 + HOPS + .2);
  await says('You · Ho ho ho!');
  expect(await fir(a)).toMatchObject({ waits: false, santas: ['Alice'] });
  if ((await looks(a)) !== null) await expect.poll(() => looks(a)).toEqual([7]);
  await shot(a, 'fir-santa');
  // The next tree is bare, and there was one present only.
  await clock(a, lit + LIT + 1);
  await expect.poll(() => fir(a)).toMatchObject({ hung: 0, mine: 0, full: false, lit: null, waits: false });
  expect((await saved(a)).coins - coins).toBe(Math.ceil(2 * common(0)));
  await clock(a, lit + SUIT + 10);
  await expect.poll(async () => (await fir(a)).santas).toEqual([]);
  // Whoever leaves with a present under the tree has what was in it.
  await a.page.evaluate(() => (window as unknown as { __daveHaulCrate: (fish: Crated[]) => void }).__daveHaulCrate([]));
  expect(await fir(a, LADEN, 2)).toMatchObject({ mine: 2, waits: true });
  const before = (await saved(a)).coins;
  await button(a, 'Leave game').click();
  await expect.poll(async () => (await saved(a)).coins - before).toBe(Math.ceil(4 * common(0)));
});

test('HAUL: friends trim one Christmas tree together, each finds a present under it, and one that nobody opens opens itself', async ({ crowd }) => {
  const a = await crowd.open('Alice');
  await needHooks(a);
  const b = await crowd.open('Bob', { viewport: { width: 390, height: 844 }, hasTouch: true });
  warnings(a); warnings(b);
  await a.join();
  await b.join();
  for (const f of [a, b]) await sail(f, { day: XMAS });
  await a.startGame('HAUL');
  await expect(button(a, 'Cast')).toBeVisible();
  await tile(b).tap();
  for (const f of [a, b]) await expect(button(f, 'Crew 2')).toBeVisible();
  const start = 1300, lit = start + SHOWN + FLY, both = async (seconds: number) => { for (const f of [a, b]) await clock(f, seconds); };
  for (const f of [a, b]) await tide(f, 10000);
  await both(start);
  for (const f of [a, b]) if ((await looks(f)) !== null) await expect.poll(async () => (await fir(f)).seen, { timeout: 60000 }).not.toBeNull();
  await fir(a, LADEN - 1, 1);
  await expect.poll(async () => (await fir(b)).hung).toBe(LADEN - 1);
  await reel(b);
  for (const f of [a, b]) await expect.poll(() => fir(f)).toMatchObject({ mine: 1, full: true, lit: null });
  await both(lit + DROPPED + 1);
  for (const f of [a, b]) {
    await expect(button(f, 'Open your present')).toBeVisible();
    if ((await fir(f)).seen) await expect.poll(async () => (await fir(f)).seen).toEqual({ hung: LADEN, lit: true, gifts: 2, away: 0 });
  }
  await Promise.all([shot(a, 'fir-friends'), shot(b, 'fir-friends-phone')]);
  await button(b, 'Open your present').tap();
  await both(lit + DROPPED + 1 + HOPS + .3);
  await expect(tile(a).getByRole('status').filter({ hasText: 'Bob · Ho ho ho!' })).toHaveCount(1);
  expect(await fir(a)).toMatchObject({ waits: true, santas: ['Bob'] });
  if ((await looks(a)) !== null) await expect.poll(async () => (await looks(a))![1]).toBe(7);
  await Promise.all([shot(a, 'fir-theirs'), shot(b, 'fir-theirs-phone')]);
  const { coins } = await saved(a);
  await both(lit + LIT - LATE + .1);
  await expect.poll(async () => (await saved(a)).coins - coins).toBe(Math.ceil(2 * common(0)));
  await both(lit + LIT - LATE + 1);
  for (const f of [a, b]) await expect.poll(async () => (await fir(f)).santas.sort()).toEqual(['Alice', 'Bob']);
});

test('HAUL: whoever comes back to a Christmas tree that is lit has had their present, is still Santa Claus, and hears nothing of what is over', async ({ crowd }) => {
  const a = await crowd.open('Alice', { viewport: { width: 390, height: 844 } });
  await needHooks(a);
  const b = await crowd.open('Bob', { viewport: { width: 390, height: 844 }, hasTouch: true });
  warnings(a); warnings(b);
  await a.join();
  await b.join();
  for (const f of [a, b]) await sail(f, { day: XMAS });
  // What a phone would feel in the hand, as in the run's test, and how often that was the lights going on.
  await b.page.evaluate(() => {
    const felt: string[] = [];
    Object.defineProperty(navigator, 'vibrate', { configurable: true, value: (pattern: number | number[]) => (felt.push(String(pattern)), true) });
    (window as unknown as { __felt: typeof felt }).__felt = felt;
  });
  const lights = () => b.page.evaluate(() => (window as unknown as { __felt: string[] }).__felt.filter(p => p === '40,60,40,60,40,60,40,60,160').length);
  await a.startGame('HAUL');
  await expect(button(a, 'Cast')).toBeVisible();
  await tile(b).tap();
  for (const f of [a, b]) await expect(button(f, 'Crew 2')).toBeVisible();
  for (const f of [a, b]) { await tide(f, 10000); await clock(f, 1300); }
  if ((await looks(b)) !== null) await expect.poll(async () => (await fir(b)).seen, { timeout: 60000 }).not.toBeNull();
  // All of them are Bob's. The lights go on, and then there is a present for him.
  await fir(b, LADEN, LADEN);
  await expect.poll(async () => (await fir(a)).full).toBe(true);
  await clock(b, 1300 + DROPPED + 1);
  await button(b, 'Open your present').tap();
  await clock(b, 1300 + DROPPED + 1 + HOPS + .3);
  await expect.poll(() => fir(b)).toMatchObject({ waits: false, santas: ['Bob'] });
  await button(b, 'Leave game').tap();
  const before = await lights();
  await expect(button(a, 'Crew 1')).toBeVisible();
  await tile(b).tap();
  await expect(button(b, 'Crew 2')).toBeVisible();
  await clock(b, 1300 + DROPPED + 3);
  await expect.poll(() => fir(b)).toMatchObject({ hung: LADEN, mine: LADEN, waits: false, santas: ['Bob'] });
  expect(await lights()).toBe(before);
});

type Raids = { raids: { by: string | null; on: string; seen: boolean }[]; wet: boolean; prey: string[]; seen: { out: string[]; wet: string[]; stranger: boolean } | null };
// Who is out to push whom into the sea, as this friend's app has it. `now`: a stranger sets off for them.
const mischief = (f: Friend, now?: boolean) => f.page.evaluate(now => (window as unknown as { __daveHaulShove: (now?: boolean) => Raids }).__daveHaulShove(now), now);
test('HAUL: a friend who does not look out is pushed into the sea, and one who taps the snorkel in time is not', async ({ crowd }) => {
  const a = await crowd.open('Alice');
  await needHooks(a);
  const b = await crowd.open('Bob', { viewport: { width: 390, height: 844 }, hasTouch: true });
  warnings(a); warnings(b);
  await a.join();
  await b.join();
  for (const f of [a, b]) await sail(f);
  await a.startGame('HAUL');
  await expect(button(a, 'Cast')).toBeVisible();
  // Nobody to push yet.
  await expect(button(a, 'Push a friend into the sea')).toBeHidden();
  await tile(b).tap();
  for (const f of [a, b]) await expect(button(f, 'Crew 2')).toBeVisible();
  let now = 1300;
  const both = async (seconds: number) => { for (const f of [a, b]) await clock(f, seconds); };
  for (const f of [a, b]) await tide(f, 10000);
  await both(now);
  const { coins } = await saved(b);
  await button(a, 'Push a friend into the sea').click();
  await expect(tile(a).locator('.haul-plot')).toBeHidden();
  for (const f of [a, b]) await expect.poll(async () => (await mischief(f)).raids).toEqual([{ by: 'Alice', on: 'Bob', seen: false }]);
  await both(now += 2.4);
  await expect(button(b, 'Somebody is behind you')).toBeVisible();
  if ((await mischief(b)).seen) await expect.poll(async () => (await mischief(b)).seen!.out).toEqual(['Alice']);
  await Promise.all([shot(a, 'shove-sneak'), shot(b, 'shove-sneak-phone')]);
  // Sooner or later a scene that is drawn once a second puts the button where it is by now.
  await button(b, 'Somebody is behind you').tap();
  await expect(tile(b).locator('.haul-peeper')).toBeHidden();
  await expect.poll(async () => (await mischief(a)).raids).toEqual([{ by: 'Alice', on: 'Bob', seen: true }]);
  expect((await saved(b)).coins - coins).toBe(Math.ceil(3 * common(0)));
  await both(now += .4);
  await expect(tile(a).getByRole('status').filter({ hasText: 'Bob · Caught you!' })).toHaveCount(1);
  await Promise.all([shot(a, 'shove-caught'), shot(b, 'shove-caught-phone')]);
  await both(now += SNEAKS);
  for (const f of [a, b]) expect((await mischief(f)).wet).toBe(false);
  // Bob has peace for a while, and Alice has to wait for longer than that. She has nothing for being seen, then or later.
  await expect(tile(a).locator('.haul-plot')).toBeHidden();
  const before = (await saved(a)).coins;
  await both(now = 1300 + SPARED + 2);
  for (const f of [a, b]) await expect.poll(async () => (await mischief(f)).raids).toEqual([]);
  await expect(tile(a).locator('.haul-plot')).toBeHidden();
  await both(now = 1300 + RESTS + 1);
  await expect(button(a, 'Push a friend into the sea')).toBeVisible();
  await shot(a, 'shove-plot');
  expect((await saved(a)).coins).toBe(before);
  await button(a, 'Push a friend into the sea').click();
  await expect.poll(async () => (await mischief(b)).raids).toEqual([{ by: 'Alice', on: 'Bob', seen: false }]);
  await both(now += SNEAKS + .4);
  await expect.poll(async () => (await mischief(b)).wet).toBe(true);
  await expect(tile(a).getByRole('status').filter({ hasText: 'Bob · Splash!' })).toHaveCount(1);
  await Promise.all([shot(a, 'shove-splash'), shot(b, 'shove-splash-phone')]);
  await both(now += 1);
  await expect.poll(async () => (await saved(a)).coins - before).toBe(Math.ceil(2 * common(0)));
  await both(now += 4);
  for (const f of [a, b]) if ((await mischief(f)).seen) await expect.poll(async () => (await mischief(f)).seen).toEqual({ out: [], wet: ['Bob'], stranger: false });
  await Promise.all([shot(a, 'shove-wet'), shot(b, 'shove-wet-phone')]);
  expect((await saved(a)).coins - before).toBe(Math.ceil(2 * common(0)));
});

test('HAUL: whoever plays alone has a stranger to look out for, who can be tapped with a fish on the line', async ({ crowd }) => {
  const a = await crowd.open('Alice', { viewport: { width: 390, height: 844 }, hasTouch: true });
  await needHooks(a);
  warnings(a);
  await a.join();
  await sail(a);
  await a.startGame('HAUL');
  await expect(button(a, 'Cast')).toBeVisible();
  await tide(a, 10000);
  await clock(a, 1300);
  const { coins } = await saved(a);
  expect((await mischief(a, true)).raids).toEqual([{ by: null, on: 'Alice', seen: false }]);
  await clock(a, 1302.4);
  await button(a, 'Cast').tap();
  await a.page.evaluate(() => (window as unknown as { __daveHaulBite: (ms: number) => void }).__daveHaulBite(0));
  await expect(button(a, 'Reel')).toBeVisible();
  await expect(button(a, 'Somebody is behind you')).toBeVisible();
  if ((await mischief(a)).seen) await expect.poll(async () => (await mischief(a)).seen!.stranger).toBe(true);
  await shot(a, 'shove-stranger');
  await button(a, 'Somebody is behind you').tap();
  expect((await mischief(a)).raids).toEqual([{ by: null, on: 'Alice', seen: true }]);
  expect((await saved(a)).coins - coins).toBe(Math.ceil(3 * common(0)));
  await clock(a, 1320);
  await expect.poll(async () => (await mischief(a)).raids).toEqual([]);
  expect((await mischief(a)).wet).toBe(false);
  // The next one is quicker.
  await mischief(a, true);
  await clock(a, 1320 + SNEAKS + .7);
  await expect.poll(async () => (await mischief(a)).wet).toBe(true);
  await shot(a, 'shove-stranger-splash');
  await clock(a, 1340);
  await expect.poll(async () => (await mischief(a)).raids).toEqual([]);
  await clock(a, 1340 + STARFISH);
  await expect.poll(async () => (await mischief(a)).wet).toBe(false);
});

type Nap = { on: string[]; since: number | null; idle: number; cast: boolean; fish: number; notes: number; seen: string[] | null };
const nap = (f: Friend, ms?: number) => f.page.evaluate(ms => (window as unknown as { __daveHaulNap: (ms?: number) => Nap }).__daveHaulNap(ms), ms);
// Asleep, with all the rest gone.
const asleep = async (f: Friend) => {
  await expect(button(f, 'Get up')).toBeVisible();
  await expect(tile(f).locator('.haul-bottom')).toBeHidden();
  await expect(tile(f).locator('.haul-top')).toBeHidden();
};

test('HAUL: whoever leaves it all alone falls asleep on a flamingo, a fish jumps aboard, and one tap gets them up and does nothing else', async ({ crowd }) => {
  const a = await crowd.open('Alice', { viewport: { width: 390, height: 844 }, hasTouch: true });
  await needHooks(a);
  warnings(a);
  await a.join();
  await sail(a);
  await a.startGame('HAUL');
  await expect(button(a, 'Cast')).toBeVisible();
  await tide(a, 10000);
  await clock(a, 1300);
  const { coins } = await saved(a), at = (await button(a, 'Cast').boundingBox())!, middle = { x: at.x + at.width / 2, y: at.y + at.height / 2 };
  await nap(a, 500);
  // Not before the cocoa.
  expect((await nap(a)).on).toEqual([]);
  await expect.poll(async () => (await nap(a)).on, { timeout: 40000 }).toEqual(['Alice']);
  await nap(a, 1e9);
  await asleep(a);
  if ((await nap(a)).seen) await expect.poll(async () => (await nap(a)).seen, { timeout: 20000 }).toEqual(['Alice']);
  await shot(a, 'nap');
  await clock(a, 1300 + FIRST + BORED / 2);
  expect((await saved(a)).coins).toBe(coins);
  await shot(a, 'nap-fish');
  await clock(a, 1300 + FIRST + BORED + .2);
  await expect.poll(async () => (await saved(a)).coins - coins).toBe(common(0));
  expect(await nap(a)).toMatchObject({ fish: 1 });
  // Right where the big button is, twice, on whatever is on top there. All within the page, as the second is only one too many for a moment.
  await a.page.evaluate(({ x, y }) => { for (let i = 0; i < 2; i++) (document.elementFromPoint(x, y) as HTMLElement).click(); }, middle);
  await expect(button(a, 'Get up')).toBeHidden();
  // A line would be out for longer than this.
  expect(await nap(a)).toMatchObject({ on: [], since: null, cast: false });
  await expect(button(a, 'Cast')).toBeVisible();
  // Whoever comes back to the page has only just touched something.
  await expect.poll(async () => (await nap(a)).idle).toBeGreaterThan(.7);
  expect(await a.page.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); return (window as unknown as { __daveHaulNap: () => Nap }).__daveHaulNap().idle; })).toBeLessThan(.3);
  // A key does as well.
  await nap(a, 0);
  await asleep(a);
  await a.page.evaluate(() => { for (let i = 0; i < 2; i++) document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', key: ' ', bubbles: true, cancelable: true })); });
  await expect(button(a, 'Get up')).toBeHidden();
  expect((await nap(a)).cast).toBe(false);
  await button(a, 'Cast').tap();
  await expect(button(a, 'Cast')).toBeHidden();
  expect(await nap(a)).toMatchObject({ on: [], cast: true });
});

test('HAUL: friends who doze float side by side, and nobody pushes them into the sea meanwhile', async ({ crowd }) => {
  const a = await crowd.open('Alice');
  await needHooks(a);
  const b = await crowd.open('Bob', { viewport: { width: 390, height: 844 }, hasTouch: true });
  warnings(a); warnings(b);
  await a.join();
  await b.join();
  for (const f of [a, b]) await sail(f);
  await a.startGame('HAUL');
  await expect(button(a, 'Cast')).toBeVisible();
  await tile(b).tap();
  for (const f of [a, b]) await expect(button(f, 'Crew 2')).toBeVisible();
  for (const f of [a, b]) await tide(f, 41000);
  for (const f of [a, b]) await clock(f, 1300);
  // Nobody falls asleep while there is a wreck to raise, however long they have had their cocoa.
  await nap(b, 500);
  await expect(button(b, /Join salvage/)).toBeVisible();
  await expect.poll(() => b.page.evaluate(() => (window as unknown as { __daveHaulCocoa: () => { settled: boolean } }).__daveHaulCocoa().settled), { timeout: 40000 }).toBe(true);
  await b.page.waitForTimeout(1000);
  expect((await nap(b)).on).toEqual([]);
  await expect(button(a, 'Push a friend into the sea')).toBeVisible();
  for (const f of [a, b]) await tide(f, 10000);
  await expect.poll(async () => (await nap(b)).on, { timeout: 20000 }).toEqual(['Bob']);
  await nap(b, 1e9);
  await expect(tile(a).getByRole('status').filter({ hasText: 'Bob · Zzz' })).toHaveCount(1);
  await expect(tile(a).locator('.haul-plot')).toBeHidden();
  await expect(button(a, 'Cast')).toBeVisible();
  if ((await nap(a)).seen) await expect.poll(async () => (await nap(a)).seen, { timeout: 20000 }).toEqual(['Bob']);
  await shot(a, 'nap-friend');
  await nap(a, 0);
  for (const f of [a, b]) {
    await expect.poll(async () => (await nap(f)).on.sort()).toEqual(['Alice', 'Bob']);
    await asleep(f);
    if ((await nap(f)).seen) await expect.poll(async () => (await nap(f)).seen!.sort(), { timeout: 20000 }).toEqual(['Alice', 'Bob']);
  }
  await shot(a, 'nap-raft');
  await shot(b, 'nap-raft-phone');
  await button(b, 'Get up').tap();
  await expect.poll(async () => (await nap(a)).on).toEqual(['Alice']);
  await button(a, 'Get up').click();
  await expect.poll(async () => (await nap(b)).on).toEqual([]);
  await expect(button(a, 'Push a friend into the sea')).toBeVisible();
});

type Film = { scene: string; on: number; lens: [number, number, number] | null };
const film = (f: Friend, opens?: boolean) => f.page.evaluate(opens => (window as unknown as { __daveHaulFilm: (opens?: boolean) => Film }).__daveHaulFilm(opens), opens);
const filming = async (f: Friend) => (await film(f)).scene;
const bars = (f: Friend) => tile(f).locator('.haul');

test('HAUL: the first shot goes over the harbour to the boat, once and before the news of the day, one tap skips it, and a Titan is filmed from down at the water', async ({ crowd }) => {
  const a = await crowd.open('Alice', { viewport: { width: 390, height: 844 }, hasTouch: true });
  await needHooks(a);
  warnings(a);
  await a.join();
  // A boat that has not been out since yesterday.
  await sail(a, { day: FAIR - 1 });
  await a.page.evaluate(day => Object.assign(window, { __daveHaulPremiere: true, __daveHaulDay: day }), FAIR);
  const play = () => a.startGame('HAUL');
  await play();
  await expect(tile(a).locator('.haul')).toBeVisible();
  // Without a scene there is nothing to film, and the game is there at once.
  const { lens } = await film(a);
  if (!lens) {
    await expect(tile(a).locator('.haul-weather')).toBeVisible();
    expect(await film(a)).toEqual({ scene: '', on: 0, lens: null });
    return;
  }
  await expect.poll(() => filming(a)).toBe('opening');
  await expect(tile(a).locator('.haul-bottom')).toBeHidden();
  await expect(bars(a)).toHaveClass(/film/);
  await shot(a, 'film-opening');
  // It ends by itself, where the camera always is, and takes the keys from nobody.
  await a.page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await expect(tile(a).locator('.haul-weather')).toBeVisible({ timeout: 20000 });
  await expect(button(a, 'Skip')).toBeHidden();
  await expect.poll(() => film(a)).toMatchObject({ scene: '', on: 0 });
  expect(await a.page.evaluate(() => document.activeElement === document.body)).toBe(true);
  await expect(bars(a)).not.toHaveClass(/film/);
  await expect.poll(async () => (await film(a)).lens![2]).toBeGreaterThan(10.5);
  // The next time there is none.
  await button(a, 'Leave game').tap();
  await sail(a, { hull: 4, top: 4, best: [...Array(34).fill(0), 25000], net: 5, paid: Date.now() - 600000 });
  await a.page.evaluate(() => localStorage.setItem('dave.haulAtlas', JSON.stringify({ route: 0, leg: 3, fish: 8, sea: 1 })));
  await play();
  await expect(bars(a)).toBeVisible();
  expect(await bars(a).evaluate(node => node.classList.contains('opening'))).toBe(false);
  await expect(button(a, 'Challenge')).toBeVisible();
  await expect(tile(a).locator('.haul-weather')).toBeHidden();
  // Or it ends with a tap, which is good for nothing else. What the nets brought is told after it, whatever was told before.
  const news = tile(a).locator('.haul-news');
  await expect(news).toContainText('Nets');
  await expect(news).toBeHidden();
  await film(a, true);
  await button(a, 'Skip').tap();
  await expect(news).toBeVisible();
  await expect(news).toContainText('Nets');
  await expect(button(a, 'Challenge')).toBeVisible();
  await expect(button(a, 'Skip')).toBeHidden();
  expect(await filming(a)).toBe('');
  await button(a, 'Challenge').tap();
  await a.page.evaluate(() => (window as unknown as { __daveHaulBite: (ms: number) => void }).__daveHaulBite(0));
  await expect.poll(async () => (await film(a)).on, { timeout: 12000 }).toBeGreaterThan(.95);
  expect(await filming(a)).toBe('boss');
  // The camera is there with the next picture, which takes its time without a GPU.
  await expect.poll(async () => (await film(a)).lens![1]).toBeLessThan(2.4);
  await expect(bars(a)).toHaveClass(/film/);
  // All that a fight needs is still there to be seen.
  await expect(tile(a).locator('.haul-gauge')).toBeVisible();
  await expect(tile(a).locator('.haul-boss')).toBeVisible();
  await shot(a, 'film-boss');
  // Nobody pulls, so it gets away, and the film is over.
  await expect.poll(() => film(a), { timeout: 25000 }).toMatchObject({ scene: '', on: 0 });
  await expect(bars(a)).not.toHaveClass(/film/);
});

test('HAUL: the camera goes around a golden catch and back again', async ({ crowd }) => {
  const a = await crowd.open('Alice');
  await needHooks(a);
  warnings(a);
  await a.join();
  await sail(a);
  await a.startGame('HAUL');
  await expect(button(a, 'Cast')).toBeVisible();
  await tide(a, 10000);
  await clock(a, 1300);
  const { lens } = await film(a, false);
  if (!lens) return;
  await a.page.evaluate(() => (window as unknown as { __daveHaulRun: (n: number) => void }).__daveHaulRun(4));
  await button(a, 'Cast').click();
  await a.page.evaluate(() => (window as unknown as { __daveHaulBite: (ms: number) => void }).__daveHaulBite(0));
  await expect(button(a, 'Reel')).toBeVisible();
  // The page watches by itself: the shot is over in a few seconds.
  const [seen] = await Promise.all([
    a.page.evaluate(() => new Promise<{ on: number; x: number[] }>(done => {
      const read = (window as unknown as { __daveHaulFilm: () => Film }).__daveHaulFilm, seen = { on: 0, x: [] as number[] };
      const timer = setInterval(() => {
        const { scene, on, lens } = read();
        if (scene === 'catch') { seen.on = Math.max(seen.on, on); seen.x.push(lens![0]); } else if (seen.x.length) { clearInterval(timer); done(seen); }
      }, 50);
    })),
    aim(a, 'Reel'),
    expect(tile(a).locator('.haul-news')).toHaveClass(/jackpot/).then(() => shot(a, 'film-catch')),
  ]);
  expect(seen.on).toBeGreaterThan(.95);
  // Without a GPU there are only a few pictures of it.
  expect(Math.max(...seen.x) - Math.min(...seen.x)).toBeGreaterThan(1);
  await expect.poll(() => film(a)).toMatchObject({ scene: '', on: 0 });
  await expect(button(a, 'Cast')).toBeVisible();
});

type Surf = { since: number | null; good: number | null; seen: { high: number; up: string[] } | null };
const surf = (f: Friend) => f.page.evaluate(() => (window as unknown as { __daveHaulWave: () => Surf }).__daveHaulWave());
// The wave held `since` seconds after it set out, in the hundred seconds `n` of the tide.
const swell = (f: Friend, n: number, since: number) => tide(f, 1000 * (100 * n + 80 + since));
// The first hundreds that have one: two in three, but for those with a fishnado.
async function swells(f: Friend) {
  const waves: number[] = [];
  for (let n = 0; waves.length < 2; n++) {
    await swell(f, n, 1);
    if ((await surf(f)).since !== null) waves.push(n);
  }
  return waves as [number, number];
}

// What the big button says right after a press: that stands for little more than a second, and without a GPU a look can take as long.
const answer = (f: Friend) => f.page.evaluate(() => {
  const action = document.querySelector<HTMLButtonElement>('.haul-action')!;
  action.click();
  return action.textContent;
});
test('HAUL: the big button is for a leap while the big wave is close: too early is a belly flop, once for every wave, and a fish waits until it is past', async ({ crowd }) => {
  const a = await crowd.open('Alice');
  await needHooks(a);
  warnings(a);
  await a.join();
  await sail(a);
  await a.startGame('HAUL');
  await expect(button(a, 'Cast')).toBeVisible();
  await clock(a, 1300);
  const [first, second] = await swells(a);
  // It is only just coming, and one can still cast.
  await expect(button(a, 'Cast')).toBeVisible();
  // A tap that was meant for a cast is no leap, one in time for nothing is.
  await swell(a, first, 5.6);
  await expect(button(a, 'Jump!')).toBeEnabled();
  await a.page.waitForTimeout(1200);
  expect(await answer(a)).toBe('Ouch!');
  expect((await surf(a)).good).toBe(0);
  // That was the one try, and nothing was cast by it.
  await swell(a, first, 7);
  await expect(button(a, 'Cast')).toBeVisible();
  expect((await saved(a)).coins).toBe(0);
  // Whoever has their hands free only now is too late for a good one, so there is none.
  await swell(a, second, 7.2);
  await a.page.waitForTimeout(1200);
  await expect(button(a, 'Cast')).toBeVisible();
  await swell(a, second, 1);
  await expect.poll(async () => (await surf(a)).since).toBe(1);
  // In one go: without a GPU it can take the test longer to look than the fish to bite.
  expect(await a.page.evaluate(ms => {
    const hooks = window as unknown as { __daveHaulBite: (ms: number) => void; __daveHaulTime: (ms: number) => void };
    const action = document.querySelector<HTMLButtonElement>('.haul-action')!;
    action.click();
    const said = action.textContent;
    hooks.__daveHaulBite(2500);
    hooks.__daveHaulTime(ms);
    return said;
  }, 1000 * (100 * second + 86.8))).toBe('Casting…');
  await a.page.waitForTimeout(4000);
  expect(await answer(a)).toBe('Whee!');
  expect((await surf(a)).good).toBe(1);
  await expect(button(a, 'Reel')).toBeVisible();
  expect((await saved(a)).coins).toBeGreaterThan(0);
});

test('HAUL: a leap off the top of the big wave is seen by a friend, and is worth more to whoever leaps off the same one', async ({ crowd }) => {
  const a = await crowd.open('Alice');
  await needHooks(a);
  const b = await crowd.open('Bob', { viewport: { width: 390, height: 844 }, hasTouch: true });
  warnings(a); warnings(b);
  await a.join();
  await b.join();
  await sail(a);
  await sail(b);
  await a.startGame('HAUL');
  await expect(button(a, 'Cast')).toBeVisible();
  await tile(b).tap();
  await expect(button(b, 'Cast')).toBeVisible();
  for (const f of [a, b]) await clock(f, 1300);
  const [n] = await swells(a);
  await surf(b);
  for (const f of [a, b]) { await swell(f, n, 6.3); await expect(button(f, 'Jump!')).toBeVisible(); }
  await shot(b, 'wave-ring');
  for (const f of [a, b]) await swell(f, n, 7.05);
  await expect(button(b, 'Jump!')).toHaveClass(/now/);
  await b.page.waitForTimeout(1200);
  await button(b, 'Jump!').tap();
  await expect.poll(async () => (await surf(b)).good).toBe(2);
  await expect(tile(a).getByRole('status').filter({ hasText: 'Bob · Whee!' })).toHaveCount(1);
  const { seen } = await surf(a);
  if (seen) {
    await expect.poll(async () => (await surf(a)).seen!.up).toEqual(['Bob']);
    await expect.poll(async () => (await surf(a)).seen!.high).toBeGreaterThan(2);
  }
  await expect.poll(async () => (await saved(b)).coins).toBeGreaterThan(0);
  expect(await answer(a)).toBe('Whee!');
  await expect.poll(async () => (await saved(a)).coins).toBeGreaterThan(0);
  // Half as much again.
  const together = (await saved(a)).coins / (await saved(b)).coins;
  expect(together).toBeGreaterThan(1.3);
  expect(together).toBeLessThan(1.7);
  for (const f of [a, b]) { await clock(f, 1300.6); await swell(f, n, 7.6); }
  await shot(a, 'wave');
  await shot(b, 'wave-phone');
});

type Ghost = { haunt: { at: number; seen?: number } | null; doing: string | null; seen: { ghosts: string[]; sheets: string[]; ship: boolean } | null };
const ghost = (f: Friend, now?: boolean | 'soon') => f.page.evaluate(now => (window as unknown as { __daveHaulGhost: (now?: boolean | 'soon') => Ghost }).__daveHaulGhost(now), now);
const says = (f: Friend, text: string) => tile(f).getByRole('status').filter({ hasText: text });
test('HAUL: everybody sees the ghost but the one it is behind, who looks round in time, and there is something in it for both', async ({ crowd }) => {
  const a = await crowd.open('Alice');
  await needHooks(a);
  const b = await crowd.open('Bob', { viewport: { width: 390, height: 844 }, hasTouch: true });
  warnings(a); warnings(b);
  await a.join();
  await b.join();
  await sail(a);
  await sail(b);
  await a.startGame('HAUL');
  await expect(button(a, 'Cast')).toBeVisible();
  await tile(b).tap();
  await expect(button(b, 'Cast')).toBeVisible();
  await expect(button(a, 'Crew 2')).toBeVisible();
  // The sixth night: in the first one friends have a derby.
  for (const f of [a, b]) { await tide(f, 10000); await clock(f, 1465); }
  await ghost(b, true);
  for (const f of [a, b]) await clock(f, 1473);
  await expect(says(a, 'Bob · A ghost!')).toHaveCount(1);
  const { seen } = await ghost(a);
  if (seen) await expect.poll(async () => (await ghost(a)).seen).toEqual({ ghosts: ['Bob'], sheets: [], ship: true });
  await shot(a, 'ghost');
  // Nothing on his own screen says so.
  await expect(says(b, 'ghost')).toHaveCount(0);
  if (seen) expect((await ghost(b)).seen!.ghosts).toEqual([]);
  await shot(b, 'ghost-behind-me');
  await button(b, 'Look behind you').tap();
  await expect(says(b, 'You · Peekaboo!')).toHaveCount(1);
  await expect(says(a, 'Bob · Peekaboo!')).toHaveCount(1);
  if (seen) await expect.poll(async () => (await ghost(b)).seen!.ghosts).toEqual(['Bob']);
  // It dropped something, and there is some of it for whoever was there to tell him.
  await expect.poll(async () => (await saved(a)).coins).toBeGreaterThan(0);
  expect((await saved(b)).coins).toBeGreaterThan((await saved(a)).coins);
  // That was the one for this night, as misty as it still is, also for whoever closes the game and comes back.
  for (const f of [a, b]) await clock(f, 1480);
  await expect(button(a, 'Look behind you')).toBeVisible();
  await expect.poll(async () => (await ghost(b)).haunt).toBe(null);
  await expect(button(b, 'Look behind you')).toBeHidden();
  await button(b, 'Leave game').tap();
  await expect(button(a, 'Crew 1')).toBeVisible();
  await tile(b).tap();
  await expect(button(b, 'Crew 2')).toBeVisible();
  await tide(b, 10000);
  await clock(b, 1480);
  await ghost(b, 'soon');
  await expect.poll(async () => (await ghost(b)).haunt).toBe(null);
  await b.page.waitForTimeout(1000);
  await expect(button(b, 'Look behind you')).toBeHidden();
});

test('HAUL: whoever does not look round has the ghost in their face and its sheet over their head, and loses nothing by it', async ({ crowd }) => {
  const a = await crowd.open('Alice', { viewport: { width: 390, height: 844 }, hasTouch: true });
  await needHooks(a);
  warnings(a);
  await a.join();
  await sail(a, { coins: 70 });
  await (await a.gamesCard()).getByRole('button', { name: 'Play HAUL' }).tap();
  await expect(button(a, 'Cast')).toBeVisible();
  await tide(a, 10000);
  await clock(a, 163);
  await ghost(a, 'soon');
  // There is nothing behind her yet.
  await button(a, 'Look behind you').tap();
  expect((await ghost(a)).haunt).toBe(null);
  // By now one has come, whenever it wanted to.
  await clock(a, 185);
  await expect.poll(async () => (await ghost(a)).haunt).toEqual({ at: 185000 });
  await clock(a, 197.5);
  await expect(says(a, 'You · Boo!')).toHaveCount(1);
  const { seen } = await ghost(a);
  if (seen) await expect.poll(async () => (await ghost(a)).seen!.ghosts).toEqual(['Alice']);
  await expect(button(a, 'Look behind you')).toBeHidden();
  await shot(a, 'boo');
  await clock(a, 199);
  if (seen) await expect.poll(async () => (await ghost(a)).seen).toEqual({ ghosts: [], sheets: ['Alice'], ship: true });
  await shot(a, 'sheet');
  expect((await saved(a)).coins).toBe(70);
  // It slips off, and with the day there is nothing to be afraid of.
  await clock(a, 250);
  await expect.poll(async () => (await ghost(a)).haunt).toBe(null);
  if (seen) await expect.poll(async () => (await ghost(a)).seen).toEqual({ ghosts: [], sheets: [], ship: false });
  await expect(button(a, 'Look behind you')).toBeHidden();
});

// How many pixels wide the harbour is drawn, for every pixel of the page it is wide.
const sharpness = (f: Friend) => tile(f).locator('.haul-world').evaluate((canvas: HTMLCanvasElement) => canvas.width / canvas.clientWidth);

test('regression: HAUL stays as sharp as it was, however many of its pictures come late', async ({ crowd }) => {
  const a = await crowd.open('Alice', { viewport: { width: 390, height: 640 }, deviceScaleFactor: 2, hasTouch: true });
  await needHooks(a);
  warnings(a);
  await a.join();
  await sail(a);
  // The runners have no GPU, and HAUL knows that by the renderer's name: here it has another. And every picture comes 40 ms
  // after the one before by the clock it is given, however long it took.
  await a.page.evaluate(() => {
    const { prototype } = WebGL2RenderingContext, ask = prototype.getParameter, next = window.requestAnimationFrame.bind(window);
    prototype.getParameter = function (this: WebGL2RenderingContext, what: number) {
      const answer: unknown = ask.call(this, what);
      return typeof answer === 'string' && /SwiftShader|llvmpipe|softpipe|Software/i.test(answer) ? 'A GPU' : answer;
    };
    const late = window as unknown as { pictures: number };
    late.pictures = 0;
    let at = performance.now();
    window.requestAnimationFrame = then => next(() => { late.pictures++; then(at += 40); });
  });
  await a.startGame('HAUL');
  await expect(button(a, 'Cast')).toBeVisible();
  test.skip(await a.page.evaluate(() => (window as unknown as { __daveHaulLamps: () => number | null }).__daveHaulLamps()) === null, 'no WebGL here, so nothing is drawn');
  await expect.poll(() => sharpness(a)).toBeGreaterThan(1.5);
  const from = await a.page.evaluate(() => (window as unknown as { pictures: number }).pictures);
  await a.page.waitForFunction(n => (window as unknown as { pictures: number }).pictures > n, from + 80, { timeout: 90000 });
  expect(await sharpness(a)).toBeGreaterThan(1.5);
});

test('HAUL: the graphics are the ones the skipper chose, at once and the next time too', async ({ crowd }) => {
  const a = await crowd.open('Alice', { viewport: { width: 390, height: 640 }, deviceScaleFactor: 2, hasTouch: true });
  await needHooks(a);
  warnings(a);
  await a.join();
  await sail(a);
  const play = async () => {
    await a.startGame('HAUL');
    await expect(button(a, 'Cast')).toBeVisible();
  };
  const choose = async (name: string) => {
    await button(a, new RegExp(`^${name}`)).tap();
    await expect(tile(a).locator('.haul-row[aria-pressed="true"]')).toContainText(name);
  };
  await play();
  if (await gnomeless(a)) {
    // Nothing is drawn here, so there is nothing to choose.
    await expect(button(a, 'Graphics')).toBeHidden();
    return;
  }
  await button(a, 'Graphics').tap();
  await choose('High');
  await shot(a, 'graphics');
  await expect.poll(() => sharpness(a)).toBeGreaterThan(1.6);
  await choose('Low');
  await expect.poll(() => sharpness(a)).toBeLessThan(1.05);
  await choose('Medium');
  await expect.poll(() => sharpness(a)).toBeGreaterThan(1.2);
  expect(await sharpness(a)).toBeLessThan(1.45);
  // The keys are still the game's once a row was pressed.
  await a.page.keyboard.press('Escape');
  await expect(button(a, 'Cast')).toBeVisible();
  // Out of the game and into it again: it starts with Medium, whatever this device would have had by itself.
  await tile(a).getByRole('button', { name: 'Leave game' }).tap();
  await play();
  await expect.poll(() => sharpness(a)).toBeGreaterThan(1.2);
  expect(await sharpness(a)).toBeLessThan(1.45);
  await button(a, 'Graphics').tap();
  await expect(tile(a).locator('.haul-row[aria-pressed="true"]')).toContainText('Medium');
  // A bar goes over its place while a boss is on the line, so it makes way for every fish, as the horn does.
  await button(a, 'Back').tap();
  await button(a, 'Cast').tap();
  await expect(button(a, 'Graphics')).toBeHidden();
});
