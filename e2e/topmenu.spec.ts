import type { Page } from '@playwright/test';
import { expect, newSecret, test } from './fixtures';

// The phone layout being tried out (client/layout.ts): a bar with the menu's button, the room's name and ⚙; the call in
// one row under it; the sidebar a menu that comes down from the top. Off until switched on behind ⚙, at a phone's width.
const PHONE = { width: 390, height: 780 };
const menuButton = (page: Page) => page.locator('.topbar .menu-button');
const menu = (page: Page) => page.locator('aside.side');
const title = (page: Page) => page.locator('.topbar .room-title');
/** How far back the page stands: 1 in place, smaller behind the open menu. */
const scale = (page: Page) => page.locator('.app').evaluate((el) => new DOMMatrixReadOnly(getComputedStyle(el).transform).a);
const openMenu = async (page: Page) => { await menuButton(page).click(); await expect(menu(page)).toBeVisible(); };

test('the phone layout being tried out is switched on behind ⚙, gives the chat the screen, survives a reload, and is switched off there again', async ({ crowd }) => {
  const alice = await crowd.open('Alice', { viewport: PHONE });
  const bob = await crowd.open('Bob');
  const { page } = alice;
  for (let i = 0; i < 15; i++) await bob.say(`line ${i}`);
  await expect.poll(async () => (await alice.chatTexts()).length).toBe(15);
  // As it was: dave heads the sidebar, which is on the page above the chat.
  await expect(page.locator('aside.side .side-top .brand')).toHaveText('dave');
  await expect(page.locator('.topbar')).toHaveCount(0);
  const chatTop = async () => (await page.locator('.chat-log').boundingBox())!.y;
  const before = await chatTop();

  await page.locator('aside.side .side-top button.gear').click();
  await page.locator('#side-menu').getByRole('button', { name: 'Try the new phone layout' }).click();
  await expect(page.locator('.topbar')).toBeVisible();
  await expect(menu(page), 'the sidebar is the menu, put away').toBeHidden();
  await expect(title(page)).toHaveText('Room');
  await expect(page.locator('.callstrip .strip-note')).toHaveText('nobody in the call');
  expect(await page.evaluate(() => localStorage.getItem('dave.topMenu'))).toBe('true');
  // The bar and the call's row are all there is above the chat, and nothing scrolls sideways; the composer is at the foot.
  expect(await chatTop()).toBeLessThan(130);
  expect(await chatTop()).toBeLessThan(before);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(PHONE.width);
  const box = (await alice.composer.boundingBox())!;
  expect(box.y + box.height).toBeLessThanOrEqual(PHONE.height);
  expect(box.y).toBeGreaterThan(PHONE.height - 120);
  await alice.say('from the phone');
  await expect.poll(() => bob.chatTexts()).toContain('from the phone');

  await page.reload();
  await alice.connected();
  await expect(page.locator('.topbar')).toBeVisible();
  await expect(menu(page)).toBeHidden();

  // ⚙: what is the room's first, under its name, a line, then what is the app's.
  await page.locator('.topbar button.gear').click();
  const gearMenu = page.locator('#side-menu');
  await expect(gearMenu).toBeVisible();
  await expect(gearMenu.locator('.menu-head')).toHaveText('Room');
  const entries = await gearMenu.locator(':scope > :is(button.link, .menu-line), :scope > .about-link button.link').evaluateAll((els) => els.map((e) => (e.matches('.menu-line') ? '—' : e.textContent!.trim())));
  const line = entries.indexOf('—');
  expect(entries.slice(0, line)).toEqual(expect.arrayContaining(['Invite', 'Clear chat history', 'Leave Room']));
  expect(entries.slice(line + 1)).toEqual(expect.arrayContaining(['New room', 'Join by link', 'Back to the old phone layout']));
  expect(entries.slice(line + 1)).not.toContain('Invite');

  await gearMenu.getByRole('button', { name: 'Back to the old phone layout' }).click();
  await expect(page.locator('.topbar')).toHaveCount(0);
  await expect(page.locator('aside.side .side-top .brand')).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('dave.topMenu'))).toBe('false');
});

test('phone layout tried out: the menu comes down from the top while the page steps back, and a room picked, its cross, Escape, a swipe up or a tap on the page behind puts it away', async ({ crowd }) => {
  const other = { secret: newSecret(), name: 'Other' };
  const alice = await crowd.open('Alice', { rooms: [crowd.room, other], viewport: PHONE, hasTouch: true, topMenu: true });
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

test('phone layout tried out: the call is one row of faces with Join, then Mute and Leave; a tap opens the lists and controls under it, and a tap on the chat or the composer puts them away', async ({ crowd }) => {
  const other = { secret: newSecret(), name: 'Other' };
  const alice = await crowd.open('Alice', { rooms: [crowd.room, other], viewport: PHONE, topMenu: true });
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

  // The box under the row: who is in the call, and Join; the row keeps no second Join while it is open.
  await expect(box).toHaveCount(0);
  await strip.locator('.strip-who').click();
  await expect(box).toBeVisible();
  await expect(strip.locator('.strip-who')).toHaveAttribute('aria-expanded', 'true');
  await expect(box.locator('li.prow .nm')).toHaveText(['Bob']);
  await expect(box.locator('ul.plist.here .nm')).toHaveText(['Alice (you)']);
  await expect(box.locator('button.join')).toBeVisible();
  await expect(row.locator('button.join')).toHaveCount(0);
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
  // Open, the box has the call in full: everyone's row, and the call's controls.
  await strip.locator('.strip-who').click();
  await expect(box.locator('li.prow .nm')).toHaveText(['Alice (you)', 'Bob']);
  await expect(box.getByRole('button', { name: 'Share screen' })).toBeVisible();
  await expect(box.locator('button.leave')).toBeVisible();
  await expect(row.locator('button.room-leave')).toHaveCount(0);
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

  // Join from the box, in a room that is not the top one: its room goes to the top of the list, and the box stays open
  // on the call it began, with the call's controls.
  await expect(title(page)).toHaveText('Other');
  await strip.locator('.strip-who').click();
  await box.locator('button.join').click();
  await expect(menu(page).locator('section.room .room-title'), 'the room of my call is the top one, in the menu put away').toHaveText(['Other', 'Room']);
  await expect(box.locator('button.leave')).toBeVisible();
  await expect(box.locator('li.prow .nm')).toHaveText(['Alice (you)']);
  await box.locator('button.leave').click();
  await expect(box.locator('button.join')).toBeVisible();
});

test('phone layout tried out: a conversation is named by its friend in the bar, with no call row and nothing of a room behind ⚙; the cards open over the menu and Escape puts them away first', async ({ crowd }) => {
  const alice = await crowd.open('Alice', { viewport: PHONE, topMenu: true });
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

test('phone layout tried out: a wide window keeps the sidebar and does not offer the switch, and a phone turned with the menu open has the sidebar in its place', async ({ crowd }) => {
  const alice = await crowd.open('Alice', { viewport: { width: 1100, height: 700 }, topMenu: true });
  const { page } = alice;
  const inPlace = async () => { const b = (await menu(page).boundingBox())!; return b.x === 0 && b.y === 0 && b.width < 400 && Math.round(b.height) === 700; };
  await expect(menu(page)).toBeVisible();
  await expect(page.locator('.topbar')).toHaveCount(0);
  expect(await inPlace()).toBe(true);
  await page.locator('aside.side .side-me button.gear').click();
  await expect(page.locator('#side-menu')).toBeVisible();
  await expect(page.locator('#side-menu').getByRole('button', { name: /phone layout/ })).toHaveCount(0);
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
