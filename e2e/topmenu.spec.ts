import type { Page } from '@playwright/test';
import { expect, newSecret, test } from './fixtures';

// The phone layout (client/layout.ts), in a window as narrow as a phone's: a bar with the menu's button, the room's name
// and ⚙; the call in one row under it; the sidebar a menu that comes down from the top.
const PHONE = { width: 390, height: 780 };
const menuButton = (page: Page) => page.locator('.topbar .menu-button');
const menu = (page: Page) => page.locator('aside.side');
const title = (page: Page) => page.locator('.topbar .room-title');
/** How far back the page stands: 1 in place, smaller behind the open menu. */
const scale = (page: Page) => page.locator('.app').evaluate((el) => new DOMMatrixReadOnly(getComputedStyle(el).transform).a);
const openMenu = async (page: Page) => { await menuButton(page).click(); await expect(menu(page)).toBeVisible(); };

test('on a phone the chat has the screen under a bar and the call\'s row, the composer at its foot; ⚙ in the bar lists what is the room\'s first; the switch from while it was tried out changes nothing', async ({ crowd }) => {
  const alice = await crowd.open('Alice', { viewport: PHONE });
  const bob = await crowd.open('Bob');
  const { page } = alice;
  for (let i = 0; i < 15; i++) await bob.say(`line ${i}`);
  await expect.poll(async () => (await alice.chatTexts()).length).toBe(15);
  await expect(page.locator('.topbar')).toBeVisible();
  await expect(menu(page), 'the sidebar is the menu, put away').toBeHidden();
  await expect(title(page)).toHaveText('Room');
  await expect(page.locator('.callstrip .strip-note')).toHaveText('nobody in the call');
  // The bar and the call's row are all there is above the chat, and nothing scrolls sideways; the composer is at the foot.
  expect((await page.locator('.chat-log').boundingBox())!.y).toBeLessThan(130);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(PHONE.width);
  const box = (await alice.composer.boundingBox())!;
  expect(box.y + box.height).toBeLessThanOrEqual(PHONE.height);
  expect(box.y).toBeGreaterThan(PHONE.height - 120);
  await alice.say('from the phone');
  await expect.poll(() => bob.chatTexts()).toContain('from the phone');

  // A browser that switched the layout off again while it was tried out (`dave.topMenu`, which nothing reads now) has
  // it as every other, and keeps what it stored: a rollback finds it.
  await page.evaluate(() => localStorage.setItem('dave.topMenu', 'false'));
  await page.reload();
  await alice.connected();
  await expect(page.locator('.topbar')).toBeVisible();
  await expect(menu(page)).toBeHidden();
  expect(await page.evaluate(() => localStorage.getItem('dave.topMenu'))).toBe('false');

  // ⚙: its menu opens under it, right edges in line, inside the window.
  const gear = page.locator('.topbar button.gear');
  await gear.click();
  const gearMenu = page.locator('#side-menu');
  await expect(gearMenu).toBeVisible();
  await expect.poll(async () => {
    const g = (await gear.boundingBox())!, m = (await gearMenu.boundingBox())!;
    return m.y >= g.y + g.height && m.y - (g.y + g.height) < 20 && Math.abs(m.x + m.width - (g.x + g.width)) < 2 && m.y + m.height <= PHONE.height;
  }).toBe(true);
  // What is the room's first, under its name, a line, then what is the app's. Nothing there switches the layout.
  await expect(gearMenu.locator('.menu-head')).toHaveText('Room');
  const entries = await gearMenu.locator(':scope > :is(button.link, .menu-line), :scope > .about-link button.link').evaluateAll((els) => els.map((e) => (e.matches('.menu-line') ? '—' : e.textContent!.trim())));
  const line = entries.indexOf('—');
  expect(entries.slice(0, line)).toEqual(expect.arrayContaining(['Invite', 'Clear chat history', 'Leave Room']));
  expect(entries.slice(line + 1)).toEqual(expect.arrayContaining(['New room', 'Join by link', 'About']));
  expect(entries.slice(line + 1)).not.toContain('Invite');
  expect(entries.filter((e) => /phone layout/.test(e))).toEqual([]);
});

test('on a phone: the menu comes down from the top while the page steps back, and a room picked, its cross, Escape, a swipe up or a tap on the page behind puts it away', async ({ crowd }) => {
  const other = { secret: newSecret(), name: 'Other' };
  const alice = await crowd.open('Alice', { rooms: [crowd.room, other], viewport: PHONE, hasTouch: true });
  const bob = await crowd.open('Bob');
  const { page } = alice;
  await expect(menu(page)).toBeHidden();
  expect(await scale(page)).toBe(1);

  await openMenu(page);
  // From the top edge, as wide as the screen, short of its foot; the page behind smaller, and out of reach.
  await expect.poll(async () => { const b = (await menu(page).boundingBox())!; return [Math.round(b.x), Math.round(b.y), Math.round(b.width), b.y + b.height < PHONE.height - 80]; }).toEqual([0, 0, PHONE.width, true]);
  await expect.poll(() => scale(page)).toBeCloseTo(0.94, 2);
  await expect(menuButton(page)).toHaveAttribute('aria-expanded', 'true');
  expect(await page.locator('form.chat-input').evaluate((el) => (el as HTMLElement).inert)).toBe(true);
  await expect(menu(page).locator('section.room .room-title')).toHaveText(['Room', 'Other']);
  await expect(menu(page).locator('.side-me .nm')).toHaveText('Alice');

  // A tap on the page behind only puts the menu away: the composer under the tap is not taken. What dims the page takes
  // the tap, as something a tap is for (an iPhone sends no click for a tap on what nothing listens on).
  const composer = (await alice.composer.boundingBox())!;
  expect(await page.evaluate(([x, y]) => { const hit = document.elementFromPoint(x!, y!); return [hit?.className, hit && getComputedStyle(hit).cursor]; }, [composer.x + 40, composer.y + composer.height / 2])).toEqual(['menu-scrim', 'pointer']);
  // So is the strip around the smaller page, which is not the page's own: the root's, with the same cursor.
  expect(await page.evaluate(() => { const hit = document.elementFromPoint(3, innerHeight - 4); return [hit?.id, hit && getComputedStyle(hit).cursor, getComputedStyle(document.querySelector('aside.side .side-me')!).cursor]; })).toEqual(['app', 'pointer', 'auto']);
  await page.mouse.click(composer.x + 40, composer.y + composer.height / 2);
  await expect(menu(page)).toBeHidden();
  await expect.poll(() => scale(page)).toBe(1);
  await expect(alice.composer).not.toBeFocused();
  expect(await page.locator('form.chat-input').evaluate((el) => (el as HTMLElement).inert)).toBe(false);
  await expect(menuButton(page)).toHaveAttribute('aria-expanded', 'false');

  // A room picked is on screen, the menu gone.
  await openMenu(page);
  await menu(page).locator('button.room-name', { hasText: 'Other' }).click();
  await expect(menu(page)).toBeHidden();
  await expect(title(page)).toHaveText('Other');
  await expect(alice.composer).toHaveAttribute('placeholder', 'Message Other');
  // What waits in the room left behind is on the menu's button, and on its row in the menu.
  await expect(menuButton(page).locator('.unread')).toHaveCount(0);
  await bob.say('while you were away');
  await expect(menuButton(page).locator('.unread')).toHaveText('1');
  await openMenu(page);
  await expect(menu(page).locator('section.room', { hasText: 'Room' }).locator('.unread')).toHaveText('1');

  await menu(page).locator('.menu-close').click();
  await expect(menu(page)).toBeHidden();
  await openMenu(page);
  await page.keyboard.press('Escape');
  await expect(menu(page)).toBeHidden();
  await expect(title(page), 'none of them picked a room').toHaveText('Other');
  // A swipe up, as the grip at its foot asks for. My card, open from my row in the menu, goes with it: a swipe is no
  // tap, which would have put the card away first.
  await openMenu(page);
  await menu(page).locator('.side-me .who').click();
  await expect(page.locator('.profile')).toBeVisible();
  const sheet = (await menu(page).boundingBox())!;
  const touch = (y: number) => [{ identifier: 0, clientX: sheet.width / 2, clientY: y }];
  await menu(page).dispatchEvent('touchstart', { touches: touch(sheet.height - 10), changedTouches: touch(sheet.height - 10), targetTouches: touch(sheet.height - 10) });
  await menu(page).dispatchEvent('touchend', { touches: [], changedTouches: touch(sheet.height - 110), targetTouches: [] });
  await expect(menu(page)).toBeHidden();
  await expect(page.locator('.profile')).toBeHidden();

  await openMenu(page);
  await menu(page).locator('button.room-name', { hasText: 'Room' }).click();
  await expect(title(page)).toHaveText('Room');
  await expect(menuButton(page).locator('.unread')).toHaveCount(0);
  await expect.poll(() => alice.chatTexts()).toContain('while you were away');
});

test('on a phone: the call is one row of faces with Join, then Mute and Leave; a tap opens the lists and controls under it, and a tap on the chat or the composer puts them away', async ({ crowd }) => {
  const other = { secret: newSecret(), name: 'Other' };
  const alice = await crowd.open('Alice', { rooms: [crowd.room, other], viewport: PHONE });
  const bob = await crowd.open('Bob');
  const { page } = alice;
  const strip = page.locator('.callstrip');
  const row = strip.locator('.strip-row');
  const box = strip.locator('.strip-box');
  const faces = () => strip.locator('.roomfaces .face').evaluateAll((els) => els.map((e) => `${e.querySelector('.avatar')!.getAttribute('title')!.split(/[.,]/)[0]!.trim()}${e.matches('.in-call') ? ' (in the call)' : ''}`));

  // Bob is here: a face, in no call. Then in the call: ringed, and counted.
  await expect.poll(faces).toEqual(['Bob']);
  await expect(strip.locator('.strip-note')).toHaveText('nobody in the call');
  // His name is on his face alone, which PostHog is kept from (`ph-no-capture`): what it reads from a tap on the row,
  // the attributes on the way up, names nobody.
  const named = () => strip.evaluate((el) => [el, ...el.querySelectorAll('*')].filter((n) => !n.closest('.ph-no-capture, .ph-no-autocapture')).flatMap((n) => [...n.attributes].map((a) => `${a.name}=${a.value}`)).filter((v) => v.includes('Bob')));
  await expect(strip.locator('.roomfaces')).toHaveAttribute('title', 'Bob');
  expect(await named()).toEqual([]);
  // Invite, behind ⚙, shows the link in the box, and the link goes with the box: ⚙ offers it again, not to hide it.
  const gear = page.locator('#side-menu');
  await page.locator('.topbar button.gear').click();
  await gear.getByRole('button', { name: 'Invite', exact: true }).click();
  await expect(box.locator('.invite input')).toHaveValue(/#.+\/Room$/);
  await alice.composer.click();
  await expect(box).toHaveCount(0);
  await strip.locator('.strip-who').click();
  await expect(box).toBeVisible();
  await expect(box.locator('.invite'), 'the link did not wait in the box').toHaveCount(0);
  await alice.composer.click();
  await page.locator('.topbar button.gear').click();
  await expect(gear.getByRole('button', { name: 'Invite', exact: true })).toBeVisible();
  await expect(gear.getByRole('button', { name: 'Hide invite link' })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(gear).toBeHidden();
  // Bob's card from his row in the box goes when the row does: he joins the call, and it would point at whoever is
  // there now.
  await strip.locator('.strip-who').click();
  await box.locator('ul.plist.here li', { hasText: 'Bob' }).locator('.nm').click();
  await expect(page.locator('.profile')).toBeVisible();
  await bob.join();
  await expect(page.locator('.profile')).toBeHidden();
  expect(await named(), 'nor with the box open').toEqual([]);
  await alice.composer.click();
  await expect.poll(faces).toEqual(['Bob (in the call)']);
  await expect(strip.locator('.strip-note')).toHaveText('1 in the call');

  // The box under the row: who is in the call. Join stays on the row, and the box has no second one.
  await expect(box).toHaveCount(0);
  await strip.locator('.strip-who').click();
  await expect(box).toBeVisible();
  await expect(strip.locator('.strip-who')).toHaveAttribute('aria-expanded', 'true');
  await expect(box.locator('li.prow .nm')).toHaveText(['Bob']);
  await expect(box.locator('ul.plist.here .nm')).toHaveText(['Alice (you)']);
  await expect(row.locator('button.join')).toBeVisible();
  await expect(box.locator('button.join')).toHaveCount(0);
  // Over the chat, not pushing it down.
  const log = (await page.locator('.chat-log').boundingBox())!;
  const lists = (await box.boundingBox())!;
  expect(lists.y + lists.height).toBeGreaterThan(log.y);
  // A tap on the chat puts it away.
  await page.locator('.chat-log').click({ position: { x: 100, y: log.height - 40 } });
  await expect(box).toHaveCount(0);
  // And the composer does, taking the tap.
  await strip.locator('.strip-who').click();
  await expect(box).toBeVisible();
  await alice.composer.click();
  await expect(box).toHaveCount(0);
  await expect(alice.composer).toBeFocused();

  // Join from the row: me first among the faces, Mute and Leave in Join's place.
  await row.locator('button.join').click();
  await expect(row.locator('button.room-leave')).toBeVisible();
  await expect.poll(faces).toEqual(['Alice (you) (in the call)', 'Bob (in the call)']);
  await expect(strip.locator('.strip-note')).toHaveText('2 in the call');
  await expect.poll(() => bob.inCall()).toEqual(['Bob', 'Alice']);
  await row.locator('button.strip-mute').click();
  await expect(row.locator('button.strip-mute')).toHaveText('Unmute');
  await row.locator('button.strip-mute').click();
  await expect(row.locator('button.strip-mute')).toHaveText('Mute');
  // Open, the box has the call in full: everyone's row, and the rest of the call's controls. Mute and Leave stay on the
  // row, and work from there with the box open.
  await strip.locator('.strip-who').click();
  await expect(box.locator('li.prow .nm')).toHaveText(['Alice (you)', 'Bob']);
  await expect(box.getByRole('button', { name: 'Share screen' })).toBeVisible();
  await expect(box.getByRole('button', { name: /^(Mute|Unmute|Leave|Click to hear the call)$/ })).toHaveCount(0);
  await box.getByRole('button', { name: 'Audio settings' }).click();
  await expect(box.locator('.panel').getByLabel('Noise suppression')).toBeVisible();
  await box.getByRole('button', { name: 'Audio settings' }).click();
  await expect(box.locator('.panel')).toHaveCount(0);
  await row.locator('button.strip-mute').click();
  await expect(row.locator('button.strip-mute')).toHaveText('Unmute');
  await row.locator('button.strip-mute').click();
  await expect(row.locator('button.strip-mute')).toHaveText('Mute');
  await expect(box, 'a tap on the row is no tap outside the box').toBeVisible();
  await expect(row.locator('button.room-leave')).toBeVisible();
  await alice.composer.click();
  await expect(box).toHaveCount(0);

  // Another room on screen: the call I am in is a dot on the menu's button, and Leave is on its room's row in the menu.
  await expect(menuButton(page).locator('.in-call-dot')).toHaveCount(0);
  await openMenu(page);
  await menu(page).locator('button.room-name', { hasText: 'Other' }).click();
  await expect(title(page)).toHaveText('Other');
  await expect(menuButton(page).locator('.in-call-dot')).toBeVisible();
  await expect(row.locator('button.join'), 'the room on screen has a call of its own to join').toBeVisible();
  await openMenu(page);
  await menu(page).locator('section.room', { hasText: 'Room' }).locator('button.room-leave').click();
  await expect.poll(() => bob.inCall()).toEqual(['Bob']);
  await expect(menuButton(page).locator('.in-call-dot')).toHaveCount(0);
  await menu(page).locator('.menu-close').click();
  await expect(menu(page)).toBeHidden();

  // Join from the row with the box open, in a room that is not the top one: its room goes to the top of the list, and
  // the box stays open on the call it began, with the call's controls.
  await expect(title(page)).toHaveText('Other');
  await strip.locator('.strip-who').click();
  await row.locator('button.join').click();
  await expect(menu(page).locator('section.room .room-title'), 'the room of my call is the top one, in the menu put away').toHaveText(['Other', 'Room']);
  await expect(row.locator('button.room-leave')).toBeVisible();
  await expect(box.locator('li.prow .nm')).toHaveText(['Alice (you)']);
  await expect(box.getByRole('button', { name: 'Share screen' })).toBeVisible();
  await row.locator('button.room-leave').click();
  await expect(row.locator('button.join')).toBeVisible();
  await expect(box).toBeVisible();
});

/**
 * Starts noting what view transitions move on the page, by their pseudo-elements, frame by frame from now on, until
 * `moved` reads them: the page's animations have them while one runs.
 */
const watchMoves = (page: Page) => page.evaluate(() => {
  const seen = new Set<string>();
  const w = window as unknown as { e2eMoves?: Set<string> };
  w.e2eMoves = seen;
  const look = () => {
    for (const a of document.getAnimations()) { const p = (a.effect as KeyframeEffect | null)?.pseudoElement; if (p?.startsWith('::view-transition')) seen.add(p); }
    if (w.e2eMoves === seen) requestAnimationFrame(look);
  };
  look();
});
const moved = (page: Page) => page.evaluate(() => [...(window as unknown as { e2eMoves?: Set<string> }).e2eMoves ?? []].sort());
/** The view-transition name each friend's face has on the call's row, or their row in the box (`--vt`), by name. */
const flightNames = (where: ReturnType<Page['locator']>, each: string) => where.locator(each).evaluateAll((els) => Object.fromEntries(els.map((e) => [
  (e.querySelector('.avatar')?.getAttribute('title') ?? '').replace(/'s profile$/, '').split(/[.,]/)[0]!.trim(),
  getComputedStyle(e).getPropertyValue('--vt').trim(),
]).filter(([, vt]) => vt)));

test('on a phone: the faces on the call\'s row are in the box\'s order and go down into their rows as it opens, and back up as it shuts, the buttons staying on the row; at once with less motion asked for', async ({ crowd }) => {
  const alice = await crowd.open('Alice', { viewport: PHONE });
  const bob = await crowd.open('Bob');
  await crowd.open('Carol');
  const { page } = alice;
  const strip = page.locator('.callstrip');
  const row = strip.locator('.strip-row');
  const box = strip.locator('.strip-box');
  const rowFaces = () => row.locator('.roomfaces .face .avatar').evaluateAll((els) => els.map((e) => e.getAttribute('title')!.split(/[.,]/)[0]!.trim()));
  await bob.join();
  await expect(strip.locator('.strip-note')).toHaveText('1 in the call');
  await expect.poll(rowFaces).toHaveLength(2);
  const before = await flightNames(row, '.roomfaces .face');
  const order = await rowFaces();

  // Open: the faces leave the row for their rows in the box, each by its own name. One transition moves them all: a
  // name twice on the page would have skipped it. Join stays where it is, live: no picture of it moves.
  await watchMoves(page);
  await strip.locator('.strip-who').click();
  await expect(box).toBeVisible();
  await expect.poll(() => moved(page), { message: 'the faces and the box moved' }).toEqual(expect.arrayContaining([
    '::view-transition-group(strip-face-0)', '::view-transition-group(strip-face-1)', '::view-transition-new(strip-box)',
  ]));
  await expect(page.locator('html')).not.toHaveClass(/strip-moving/);
  expect((await moved(page)).filter((p) => !/\(strip-(face-\d+|box|note|fold|more)\)$/.test(p)), 'nothing else moved').toEqual([]);
  await expect(row.locator('.roomfaces'), 'nobody is both on the row and in the box').toHaveCount(0);
  await expect(row.locator('button.join')).toBeVisible();
  await expect(box.locator('button.join')).toHaveCount(0);
  expect(await flightNames(box, '.plist li'), 'each face has the name of its friend\'s row in the box').toEqual(before);
  // The row's order is the box's, top to bottom: who is here first, then the call. Me first among who is here, as in the
  // call's list, and no face on the row while I am in no call.
  await expect(box.locator('ul.plist.here .nm')).toHaveText(['Alice (you)', 'Carol']);
  const listed = (await box.locator('.plist li .nm').allTextContents()).filter((n) => !n.endsWith('(you)'));
  expect(listed).toEqual(order);
  expect(order).toEqual(['Carol', 'Bob']);

  // Shut by a tap on the chat: back up, the box folding away.
  await watchMoves(page);
  const log = (await page.locator('.chat-log').boundingBox())!;
  await page.locator('.chat-log').click({ position: { x: 100, y: log.height - 40 } });
  await expect(box).toHaveCount(0);
  await expect.poll(() => moved(page)).toEqual(expect.arrayContaining([
    '::view-transition-group(strip-face-0)', '::view-transition-group(strip-face-1)', '::view-transition-old(strip-box)',
  ]));
  await expect(page.locator('html')).not.toHaveClass(/strip-moving/);
  await expect.poll(rowFaces).toEqual(order);

  // In the call, me first among the call's faces, and my face flies to my row in the call's list. Mute and Leave stay
  // on the row; the box has the rest of the call's controls.
  await alice.join();
  await expect.poll(rowFaces).toEqual(['Carol', 'Alice (you)', 'Bob']);
  await watchMoves(page);
  await strip.locator('.strip-who').click();
  await expect.poll(() => moved(page)).toEqual(expect.arrayContaining([
    '::view-transition-group(strip-face-0)', '::view-transition-group(strip-face-1)', '::view-transition-group(strip-face-2)',
  ]));
  await expect(page.locator('html')).not.toHaveClass(/strip-moving/);
  expect((await moved(page)).filter((p) => !/\(strip-(face-\d+|box|note|fold|more)\)$/.test(p)), 'nothing else moved').toEqual([]);
  await expect(row.locator('button.strip-mute')).toBeVisible();
  await expect(row.locator('button.room-leave')).toBeVisible();
  await expect(box.getByRole('button', { name: 'Audio settings' })).toBeVisible();
  await strip.locator('.strip-who').click();
  await expect(box).toHaveCount(0);
  await expect(page.locator('html')).not.toHaveClass(/strip-moving/);
  // A tap elsewhere does what it is for as well as putting the box away: the transition waits for its click. What it
  // opened over the page is not flown over: the box goes at once under it.
  await strip.locator('.strip-who').click();
  await expect(box).toBeVisible();
  await expect(page.locator('html')).not.toHaveClass(/strip-moving/);
  await watchMoves(page);
  await openMenu(page);
  await expect(box).toHaveCount(0);
  await page.waitForTimeout(500);
  expect(await moved(page), 'nothing flew over the menu').toEqual([]);
  await menu(page).locator('.menu-close').click();
  await expect(menu(page)).toBeHidden();
  // Nor the faces still flying back to the row (here slowed to ten seconds): the menu coming ends their flight.
  await strip.locator('.strip-who').click();
  await expect(box).toBeVisible();
  await expect(page.locator('html')).not.toHaveClass(/strip-moving/);
  const slow = await page.addStyleTag({ content: 'html.strip-moving::view-transition-group(*), html.strip-moving::view-transition-old(*), html.strip-moving::view-transition-new(*) { animation-duration: 10s !important; }' });
  await strip.locator('.strip-who').click();
  await expect(box).toHaveCount(0);
  await expect(page.locator('html')).toHaveClass(/strip-moving/);
  await openMenu(page);
  await expect(page.locator('html'), 'the flight ended as the menu came').not.toHaveClass(/strip-moving/, { timeout: 3000 });
  await slow.evaluate((el) => (el as Element).remove());
  await menu(page).locator('.menu-close').click();
  await expect(menu(page)).toBeHidden();

  // Less motion asked for: the box opens at once, nothing flies.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await watchMoves(page);
  await strip.locator('.strip-who').click();
  await expect(box).toBeVisible();
  await page.waitForTimeout(500);
  expect(await moved(page)).toEqual([]);
});

test('on a phone: a conversation is named by its friend in the bar, with no call row and nothing of a room behind ⚙; the cards open over the menu and Escape puts them away first', async ({ crowd }) => {
  const alice = await crowd.open('Alice', { viewport: PHONE });
  await crowd.open('Bob');
  const { page } = alice;
  // Bob's profile from his row in the box, and from there our conversation.
  await page.locator('.callstrip .strip-who').click();
  await page.locator('.strip-box ul.plist.here li', { hasText: 'Bob' }).locator('.nm').click();
  await expect(page.locator('.profile')).toBeVisible();
  await expect(page.locator('.strip-box'), 'the card is not a tap on the chat').toBeVisible();
  await page.locator('.profile button.profile-message').click();
  await expect(page.locator('.chat.private')).toBeVisible();
  await expect(title(page)).toHaveText('Bob');
  await expect(page.locator('.callstrip')).toHaveCount(0);
  await page.locator('.topbar button.gear').click();
  await expect(page.locator('#side-menu')).toBeVisible();
  await expect(page.locator('#side-menu .menu-head')).toHaveCount(0);
  await expect(page.locator('#side-menu').getByRole('button', { name: 'Invite' })).toHaveCount(0);
  await expect(page.locator('#side-menu').getByRole('button', { name: 'New room' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#side-menu')).toBeHidden();

  // My own card from my row in the menu lies over it; Escape puts the card away, and only the next one the menu.
  await openMenu(page);
  await menu(page).locator('.side-me .who').click();
  const card = page.locator('.profile');
  await expect(card).toBeVisible();
  await expect(card).toContainText('Alice (you)');
  expect(await card.evaluate((el) => { const r = el.getBoundingClientRect(); return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.closest('.profile') === el; }), 'the card is over the menu').toBe(true);
  await page.keyboard.press('Escape');
  await expect(card).toBeHidden();
  await expect(menu(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(menu(page)).toBeHidden();
  // The room's row in the menu is the way back to it.
  await openMenu(page);
  await menu(page).locator('button.room-name', { hasText: 'Room' }).click();
  await expect(menu(page)).toBeHidden();
  await expect(page.locator('.chat.private')).toHaveCount(0);
  await expect(page.locator('.callstrip')).toBeVisible();
  await expect(title(page)).toHaveText('Room');
});

test('a wide window has the sidebar beside the chat, and a phone turned with the menu open has the sidebar in its place', async ({ crowd }) => {
  const alice = await crowd.open('Alice', { viewport: { width: 1100, height: 700 } });
  const { page } = alice;
  const inPlace = async () => { const b = (await menu(page).boundingBox())!; return b.x === 0 && b.y === 0 && b.width < 400 && Math.round(b.height) === 700; };
  await expect(menu(page)).toBeVisible();
  await expect(page.locator('.topbar')).toHaveCount(0);
  expect(await inPlace()).toBe(true);
  // ⚙ is at the foot of the sidebar there, by my name, and lists nothing of a room: each has its ⋯.
  await page.locator('aside.side .side-me button.gear').click();
  await expect(page.locator('#side-menu')).toBeVisible();
  await expect(page.locator('#side-menu .menu-head')).toHaveCount(0);
  await page.keyboard.press('Escape');

  await page.setViewportSize(PHONE);
  await expect(page.locator('.topbar')).toBeVisible();
  await expect(menu(page)).toBeHidden();
  await openMenu(page);
  await expect.poll(() => scale(page)).toBeCloseTo(0.94, 2);
  // Turned while the menu is open: the sidebar it was, the page its full size, everything in reach again.
  await page.setViewportSize({ width: 1100, height: 700 });
  await expect(page.locator('.topbar')).toHaveCount(0);
  await expect(menu(page)).toBeVisible();
  await expect.poll(inPlace).toBe(true);
  await expect.poll(() => scale(page)).toBe(1);
  expect(await page.locator('form.chat-input').evaluate((el) => (el as HTMLElement).inert)).toBe(false);
  await alice.say('from the wide window');
  // And back: the menu starts put away.
  await page.setViewportSize(PHONE);
  await expect(page.locator('.topbar')).toBeVisible();
  await expect(menu(page)).toBeHidden();
  expect(await scale(page)).toBe(1);
});
