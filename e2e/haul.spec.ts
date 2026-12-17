import { expect, needHooks, pickTheme, test, themeNames, type Friend } from './fixtures';
import { FINISH, gateAt } from '../src/core/hauldive';
import { SPECIES } from '../src/core/haul';
import { parseSkipper } from '../src/core/haulsave';

const tile = (f: Friend) => f.page.locator('.shares [data-game="haul"]');
const button = (f: Friend, name: string | RegExp) => tile(f).getByRole('button', { name, exact: typeof name === 'string' });
const saved = async (f: Friend) => parseSkipper(await f.page.evaluate(() => localStorage.getItem('dave.haulVoyage')));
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
  await a.page.getByRole('button', { name: 'Play HAUL' }).click();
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
    await aim(f, 'Haul!');
    if (f === a) {
      await expect(button(a, 'Holding')).toBeVisible();
      expect(await lanterns(a)).toBeNull();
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
  await expect(tile(b).locator('.haul-body')).toContainText('1 landed');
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
  await a.page.getByRole('button', { name: 'Play HAUL' }).click();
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
    }).then(async handle => {
      await shot(b, 'friend-catch');
      return handle.jsonValue();
    }),
    expect(tile(a).locator('.haul-news')).toContainText('New discovery').then(() => shot(a, 'catch')),
    aim(a, 'Reel', '.haul-gauge.on-star'),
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
  await a.page.evaluate(() => localStorage.setItem('dave.haulVoyage', JSON.stringify({
    beta: false, net: 8, hull: 3, paid: Date.now() - 3 * 3600000, best: [...Array(42).fill(0), 12], landed: 1,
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
  await expect(button(a, /Boat · 3/)).toBeDisabled();
  await button(a, 'Back').click();
  await button(a, 'Leave game').click();
  await a.page.evaluate(() => {
    const key = 'dave.haulVoyage';
    const boat = JSON.parse(localStorage.getItem(key)!);
    boat.best.splice(15, 4, 17, 18, 19, 20);
    boat.best[33] = 14000;
    localStorage.setItem(key, JSON.stringify(boat));
  });
  await a.page.getByRole('button', { name: 'Play HAUL' }).click();
  await button(a, 'Shipyard').click();
  await button(a, /Boat · 3/).click();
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
  await a.page.getByRole('button', { name: 'Play HAUL' }).click();
  await expect(button(a, /Midnight Trench/)).toBeVisible();
  await shot(a, 'trench');
  const boat = await saved(a);
  expect(boat.hull).toBe(4);
  expect(boat.best[42]).toBe(12);
  expect(boat.coins).toBeGreaterThanOrEqual(98400);
  expect(boat.coins).toBeLessThan(108000);
  await button(a, 'Logbook').click();
  await button(a, /Solar wyrm/).click();
  await expect(button(a, 'Buddy')).toHaveAttribute('aria-pressed', 'true');
  await button(a, 'Buddy').click();
  await button(a, 'Leave game').click();
  await a.page.getByRole('button', { name: 'Play HAUL' }).click();
  await button(a, 'Logbook').click();
  await expect(tile(a).locator('.haul-body')).not.toContainText('♥ Buddy');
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

test('HAUL: a beta skipper starts over once and friends can see the badge and dive together', async ({ crowd }) => {
  const a = await crowd.open('Alice');
  const b = await crowd.open('Bob', { viewport: { width: 390, height: 844 }, hasTouch: true });
  warnings(a); warnings(b);
  await a.join();
  await b.join();
  await a.page.evaluate(() => localStorage.setItem('dave.haul', '{"hull":1,"coins":70,"landed":8,"net":2}'));
  await b.page.evaluate(() => localStorage.setItem('dave.haulVoyage', '{"beta":false,"best":[10,0,0,87],"gold":[3],"landed":2}'));
  await a.page.getByRole('button', { name: 'Play HAUL' }).click();
  await expect(tile(a).locator('.haul-wallet .haul-beta')).toBeVisible();
  expect(await saved(a)).toMatchObject({ hull: 0, coins: 0, net: 0, landed: 0 });
  await tile(b).tap();
  await expect(button(b, 'Crew 2')).toBeVisible();
  await expect(tile(b).locator('.haul-wallet .haul-beta')).toHaveCount(0);
  await button(b, 'Crew 2').tap();
  await expect(tile(b).locator('.haul-row .haul-beta')).toHaveText('★ Beta tester');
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
  await a.page.keyboard.press('ArrowLeft');
  await expect(button(a, 'Left')).toHaveClass(/here/);
  await button(b, 'Right').tap();
  await expect(button(b, 'Right')).toHaveClass(/here/);
  await age(1000 + gateAt(0) - 700);
  await Promise.all([shot(a, 'reef'), shot(b, 'reef-phone')]);
  // Swim together, split up, then meet at the final ring. Escape cannot forfeit a completed dive.
  await Promise.all([a, b].map(f => tile(f).locator('.haul-lane.target').click()));
  await age(1000 + gateAt(0));
  for (const f of [a, b]) await expect(tile(f).locator('.haul-score')).toContainText('1 synced');
  for (const [i, fork] of [3, 7, 11].entries()) {
    await age(1000 + gateAt(fork - 1));
    for (const f of [a, b]) await expect(tile(f).locator('.haul-lane.fork')).toBeVisible();
    await Promise.all([
      tile(a).locator('.haul-lane.target:not(.fork)').click(),
      tile(b).locator('.haul-lane.fork').tap(),
    ]);
    await age(1000 + gateAt(fork));
    for (const f of [a, b]) {
      await expect(tile(f).locator('.haul-score')).toContainText(`${i + 1} split`);
      await expect(tile(f).locator('.haul-rescue .lit')).toHaveCount(i + 1);
    }
  }
  for (const f of [a, b]) await expect(tile(f).locator('.haul-instruction')).toContainText('Calf saved! +12');
  await age(1000 + gateAt(11) + 1450);
  await Promise.all([shot(a, 'rescue'), shot(b, 'rescue-phone')]);
  await age(1000 + gateAt(16));
  for (const f of [a, b]) await expect(tile(f).locator('.haul-lane.fork')).toHaveCount(0);
  await Promise.all([a, b].map(f => tile(f).locator('.haul-lane.target').click()));
  await age(1000 + gateAt(17));
  await expect(tile(b).locator('.haul-finish')).toBeVisible();
  await b.page.keyboard.press('Escape');
  await expect(tile(b).locator('.haul-finish')).toBeVisible();
  const chat = a.page.locator('.chat-field > textarea');
  await chat.focus();
  await age(1000 + FINISH);
  await expect(button(a, 'Cast')).toBeVisible();
  await expect(button(b, 'Cast')).toBeVisible();
  // Two synced singles, three splits and the rescue. No guardian for only five pearls.
  expect((await saved(a)).coins).toBe(31);
  await expect(chat).toBeFocused();
  expect((await saved(b)).coins).toBe(31);
  await button(a, 'Leave game').click();
  expect(await a.page.evaluate(() => JSON.parse(localStorage.getItem('dave.haul')!).hull)).toBe(1);
  await tile(a).click();
  await expect(tile(a).locator('.haul-wallet .haul-beta')).toBeVisible();
  expect((await saved(a)).coins).toBe(31);
});

// A repeatable real-time playthrough for judging the pace on a particular device. The bot uses only
// visible controls. Keep the results and frames with HAUL_PLAYTEST=1 E2E_SHOTS=<dir>.
if (process.env['HAUL_PLAYTEST']) test('HAUL playtest: dive, challenge, land', async ({ crowd }) => {
  const a = await crowd.open('Alice');
  warnings(a);
  await a.join();
  await a.page.getByRole('button', { name: 'Play HAUL' }).click();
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
  await expect(button(a, 'Risk · 13')).toBeVisible();
  await shot(a, 'surfaced');
  const b = await crowd.open('Bob', { viewport: { width: 390, height: 844 }, hasTouch: true });
  warnings(b);
  await b.join();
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
    expect(tile(a).locator('.haul-news')).toContainText('New discovery').then(async () => {
      if (shots) await a.page.screenshot({ path: `${shots}/guardian.png`, clip: views[0]! });
    }),
  ]);
  expect(counter).toBe('Counter! +3');
  expect((await saved(a)).best[30]).toBeGreaterThan(0);
  await button(a, 'Crew 2').click();
  await expect(tile(a).locator('.haul-row').first()).toContainText(SPECIES[30]![0]);
});
