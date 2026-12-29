import type { Locator, Page } from '@playwright/test';
import { expect, newSecret, openMenu as openGear, pickTheme, test, themeNames } from './fixtures';

// The phone layout (client/layout.ts), in a window as narrow as a phone's: a bar with the menu's button, who is online
// and ⚙; under it the room on screen in one row, its name and its call; the sidebar a menu that comes down from the top.
const PHONE = { width: 390, height: 780 };
const menuButton = (page: Page) => page.locator('.topbar .menu-button');
const menu = (page: Page) => page.locator('aside.side');
const title = (page: Page) => page.locator('.callstrip .room-title');
/** Who is on a line of faces, by their labels. */
const facesOn = (line: Locator) => line.locator('li.face > button.avatar').evaluateAll((els) => els.map((el) => el.getAttribute('aria-label')));
/** Who is online, in the bar over the chat. */
const barFaces = (page: Page) => facesOn(page.locator('.topbar .online'));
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
  await expect.poll(() => barFaces(page), { message: 'who is online, at a glance' }).toEqual(['Alice (you)', 'Bob']);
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
  expect(entries.slice(0, line)).toEqual(expect.arrayContaining(['Invite', 'Clear chat history', 'Forget Room']));
  expect(entries.slice(line + 1)).toEqual(expect.arrayContaining(['New room', 'Join by link', 'About']));
  expect(entries.slice(line + 1)).not.toContain('Invite');
  expect(entries.filter((e) => /phone layout/.test(e))).toEqual([]);
});

test('on a phone a line that arrives while the menu is open leaves a reader further up where they were', async ({ crowd }) => {
  // The page stands back, smaller, behind the open menu: the chat's lines are nearer to each other on the screen then.
  const alice = await crowd.open('Alice', { viewport: PHONE });
  const bob = await crowd.open('Bob');
  const { page } = alice;
  await bob.composer.fill(Array.from({ length: 20 }, (_, i) => `first ${i}`).join('\n'));
  await bob.composer.press('Enter');
  await bob.say('second');
  await bob.composer.fill(Array.from({ length: 60 }, (_, i) => `third ${i}`).join('\n'));
  await bob.composer.press('Enter');
  const log = page.locator('.chat-log');
  await expect(log).toContainText('third 59');
  const second = log.locator('.msg').filter({ hasText: 'second' });
  const settled = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await second.evaluate((row) => { const l = row.closest('.chat-log')!; l.scrollTop += row.getBoundingClientRect().top - l.getBoundingClientRect().top - 20; });
  await settled();
  const before = await log.evaluate((l) => l.scrollTop);
  await openMenu(page);
  await expect.poll(() => scale(page)).toBeCloseTo(0.94, 3);
  await bob.say('while the menu is open');
  await expect(log).toContainText('while the menu is open');
  await settled();
  expect(Math.abs((await log.evaluate((l) => l.scrollTop)) - before)).toBeLessThanOrEqual(1);
  await page.keyboard.press('Escape');
  await expect.poll(() => scale(page)).toBe(1);
  await bob.say('and after it');
  await expect(log).toContainText('and after it');
  await settled();
  expect(Math.abs((await log.evaluate((l) => l.scrollTop)) - before)).toBeLessThanOrEqual(1);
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
  await expect(menu(page).locator('.face'), 'who is online is in the bar, not here too').toHaveCount(0);

  // A tap on the page behind only puts the menu away: the composer under the tap is not taken. What dims the page takes
  // the tap, as something a tap is for (an iPhone sends no click for a tap on what nothing listens on).
  const composer = (await alice.composer.boundingBox())!;
  expect(await page.evaluate(([x, y]) => { const hit = document.elementFromPoint(x!, y!); return [hit?.className, hit && getComputedStyle(hit).cursor]; }, [composer.x + 40, composer.y + composer.height / 2])).toEqual(['menu-scrim', 'pointer']);
  // So is the strip around the smaller page, which is not the page's own: the root's, with the same cursor.
  expect(await page.evaluate(() => { const hit = document.elementFromPoint(3, innerHeight - 4); return [hit?.id, hit && getComputedStyle(hit).cursor, getComputedStyle(document.querySelector('aside.side .side-top')!).cursor]; })).toEqual(['app', 'pointer', 'auto']);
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
  // A swipe up, as the grip at its foot asks for.
  await openMenu(page);
  const sheet = (await menu(page).boundingBox())!;
  const touch = (y: number) => [{ identifier: 0, clientX: sheet.width / 2, clientY: y }];
  await menu(page).dispatchEvent('touchstart', { touches: touch(sheet.height - 10), changedTouches: touch(sheet.height - 10), targetTouches: touch(sheet.height - 10) });
  await menu(page).dispatchEvent('touchend', { touches: [], changedTouches: touch(sheet.height - 110), targetTouches: [] });
  await expect(menu(page)).toBeHidden();

  await openMenu(page);
  await menu(page).locator('button.room-name', { hasText: 'Room' }).click();
  await expect(title(page)).toHaveText('Room');
  await expect(menuButton(page).locator('.unread')).toHaveCount(0);
  await expect.poll(() => alice.chatTexts()).toContain('while you were away');
});

test('on a phone: the + at the menu\'s head takes a new room\'s name there, no room moving for it, and the room comes on screen with its invite link', async ({ crowd }) => {
  const alice = await crowd.open('Alice', { viewport: PHONE, hasTouch: true });
  const { page } = alice;
  const head = menu(page).locator('.side-top');
  const plus = head.getByRole('button', { name: 'New room', exact: true });
  const field = head.getByLabel('Name of the new room');
  const rooms = menu(page).locator('section.room');
  const open = async () => { await openMenu(page); await expect.poll(async () => (await menu(page).boundingBox())!.y).toBe(0); };
  await open();
  await page.mouse.move(200, 700); // off the cross, which came down under it
  // The cross's twin, at the other end, where the bar has ⚙.
  const disc = (b: Locator) => b.evaluate((el) => { const s = getComputedStyle(el), r = el.getBoundingClientRect(); return [r.width, r.height, r.y, s.borderRadius, s.backgroundColor, s.color]; });
  expect(await disc(plus)).toEqual(await disc(menu(page).locator('.menu-close')));
  const [left, right] = [(await menu(page).locator('.menu-close').boundingBox())!.x, (await plus.boundingBox())!];
  expect(PHONE.width - right.x - right.width).toBeCloseTo(left, 0);
  const y = (await rooms.first().boundingBox())!.y;
  await plus.tap();
  await expect(field, 'typed into at once').toBeFocused();
  expect((await rooms.first().boundingBox())!.y).toBe(y);
  await expect(head.getByRole('button', { name: 'Start' })).toBeDisabled();
  await expect(head.getByRole('button', { name: 'Start' })).toBeInViewport({ ratio: 1 });
  // Put away with the menu, the + is back, the focus on the button that brings the menu, and a half-typed name is gone:
  // the second tap of a double tap, on Start by then, would start a room by it.
  await field.fill('Attic');
  await page.keyboard.press('Escape');
  await expect(menu(page)).toBeHidden();
  await expect(menuButton(page)).toBeFocused();
  await open();
  await expect(field).toHaveCount(0);
  await plus.dblclick();
  await expect(field).toHaveValue('');
  await expect(title(page)).toHaveText('Room');
  await field.fill('Den');
  await head.getByRole('button', { name: 'Start' }).tap();
  await expect(menu(page)).toBeHidden();
  await expect(title(page)).toHaveText('Den');
  await expect(page.locator('.strip-box .invite input')).toHaveValue(/#.+\/Den$/);
  await open();
  await expect(rooms.locator('.room-title')).toHaveText(['Room', 'Den']);
  await expect(plus).toBeVisible();
});

test('on a phone: the room is one row, its name, its call\'s faces and Join, then Mute and Leave; a tap unfolds the list and controls under it, which stay until another folds them', async ({ crowd }) => {
  const other = { secret: newSecret(), name: 'Other' };
  const alice = await crowd.open('Alice', { rooms: [crowd.room, other], viewport: PHONE });
  const bob = await crowd.open('Bob');
  const { page } = alice;
  const strip = page.locator('.callstrip');
  const row = strip.locator('.strip-row');
  const box = page.locator('.strip-box');
  const faces = () => strip.locator('.roomfaces .face').evaluateAll((els) => els.map((e) => `${e.querySelector('.avatar')!.getAttribute('title')!.split(/[.,]/)[0]!.trim()}${e.matches('.in-call') ? ' (in the call)' : ''}`));

  // Bob is online: a face in the bar, none on the room's row. Then in the call: from the bar to the row, ringed.
  await expect.poll(() => barFaces(page)).toEqual(['Alice (you)', 'Bob']);
  await expect(title(page)).toHaveText('Room');
  expect(await faces()).toEqual([]);
  // His name is on his face alone, which PostHog is kept from (`ph-no-capture`): what it reads from a tap on the row,
  // the attributes on the way up, names nobody.
  const named = () => page.locator('.callstrip, .strip-box').evaluateAll((els) => els.flatMap((el) => [el, ...el.querySelectorAll('*')]).filter((n) => !n.closest('.ph-no-capture, .ph-no-autocapture')).flatMap((n) => [...n.attributes].map((a) => `${a.name}=${a.value}`)).filter((v) => v.includes('Bob')));
  // With nobody in the call there is nothing to unfold: no arrow, and the row is no button.
  const who = strip.locator('.strip-who');
  const arrow = strip.locator('.strip-fold');
  await expect(who).toBeDisabled();
  await expect(arrow).toBeHidden();
  const alone = (await title(page).boundingBox())!;
  // Invite, behind ⚙, shows the link in the box all the same, and nothing else there.
  const gear = page.locator('#side-menu');
  const invite = async () => {
    await page.locator('.topbar button.gear').click();
    await expect(gear.getByRole('button', { name: 'Hide invite link' })).toHaveCount(0);
    await gear.getByRole('button', { name: 'Invite', exact: true }).click();
    await expect(box.locator('.invite input')).toHaveValue(/#.+\/Room$/);
  };
  await invite();
  await expect(box.locator('.plist')).toHaveCount(0);
  await expect(arrow).toBeHidden();
  await box.locator('.invite').getByRole('button', { name: 'Done' }).click();
  await expect(box).toHaveCount(0);
  await bob.join();
  await expect.poll(() => barFaces(page)).toEqual(['Alice (you)']);
  // Somebody in it: the arrow, beside a name that stayed where it was.
  await expect(arrow).toBeVisible();
  await expect(who).toBeEnabled();
  expect(await title(page).boundingBox()).toEqual(alone);
  // The link shown now goes with the box: ⚙ offers it again, not to hide it.
  await invite();
  await expect(box.locator('.invite').getByRole('button', { name: 'Done' }), 'its buttons in sight with it').toBeInViewport({ ratio: 1 });
  await who.click();
  await expect(box).toHaveCount(0);
  await who.click();
  await expect(box.locator('li.prow .nm')).toHaveText(['Bob']);
  await expect(box.locator('.invite'), 'the link did not wait in the box').toHaveCount(0);
  expect(await named(), 'nor with the box open').toEqual([]);
  await who.click();
  await page.locator('.topbar button.gear').click();
  await expect(gear.getByRole('button', { name: 'Invite', exact: true })).toBeVisible();
  await expect(gear.getByRole('button', { name: 'Hide invite link' })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(gear).toBeHidden();
  await expect.poll(faces).toEqual(['Bob (in the call)']);
  await expect(strip.locator('.roomfaces')).toHaveAttribute('title', 'Bob');
  await expect(row.getByRole('button', { name: 'Room In the call: Bob' }), 'a screen reader is told who').toBeVisible();
  const [name, bobs] = [(await title(page).boundingBox())!, (await strip.locator('.roomfaces .face').first().boundingBox())!];
  expect(bobs.x - name.x - name.width, 'by the room\'s name, not by the button').toBeLessThan(50);
  expect(await named()).toEqual([]);

  // The box under the row: who is in the call. Join stays on the row, and the box has no second one.
  await expect(box).toHaveCount(0);
  await strip.locator('.strip-who').click();
  await expect(box).toBeVisible();
  await expect(strip.locator('.strip-who')).toHaveAttribute('aria-expanded', 'true');
  await expect(box.locator('li.prow .nm')).toHaveText(['Bob']);
  await expect(row.locator('button.join')).toBeVisible();
  await expect(box.locator('button.join')).toHaveCount(0);
  // In the page, the chat under it: nothing of the chat is behind it.
  const log = (await page.locator('.chat-log').boundingBox())!;
  const lists = (await box.boundingBox())!;
  expect(lists.y + lists.height).toBeLessThanOrEqual(log.y);
  expect(log.height).toBeGreaterThan(200);
  // It stays as I use the chat: a tap on it, a text written and sent.
  await page.locator('.chat-log').click({ position: { x: 100, y: log.height - 40 } });
  await alice.composer.click();
  await expect(alice.composer).toBeFocused();
  await alice.say('still open');
  await expect.poll(() => bob.chat()).toEqual([{ from: 'Alice', text: 'still open' }]);
  await expect(box).toBeVisible();
  // With a keyboard out (an Android phone's makes the page shorter) the newest line is in sight above the composer: at
  // 500px there is room for the chat and the box, at 330px the box makes way while I type (the test after this one).
  for (const height of [330, 500]) {
    await page.setViewportSize({ width: PHONE.width, height });
    const newest = page.locator('.chat-log').getByText('still open', { exact: true });
    await expect.poll(async () => (await alice.composer.boundingBox())!.y - (await newest.boundingBox())!.y - (await newest.boundingBox())!.height, { message: `the newest line above the composer, ${height}px tall` }).toBeGreaterThanOrEqual(0);
    await expect(box).toHaveCount(height === 330 ? 0 : 1);
  }
  await page.setViewportSize(PHONE);
  await expect(box).toBeVisible();
  // The banner of a lost connection is under the box, over the top of the chat, which does not move for it.
  await alice.wire.cut();
  await expect(alice.away).toBeVisible();
  const [open, banner, chat] = [(await box.boundingBox())!, (await alice.away.boundingBox())!, (await page.locator('.scroll .chat').boundingBox())!];
  expect(Math.abs(banner.y - (open.y + open.height))).toBeLessThan(2);
  expect(Math.abs(chat.y - (open.y + open.height))).toBeLessThan(2);
  alice.wire.restore();
  await alice.connected();
  // Another room is folded, as I left it there; back in this one, after a reload too, it is open. A tap on the row folds it.
  await openMenu(page);
  await expect(box, 'nor does the menu fold it').toBeVisible();
  expect(await box.evaluate((el) => (el as HTMLElement).inert), 'out of reach under the menu').toBe(true);
  await menu(page).locator('button.room-name', { hasText: 'Other' }).click();
  await expect(title(page)).toHaveText('Other');
  await expect(box).toHaveCount(0);
  await openMenu(page);
  await menu(page).locator('button.room-name', { hasText: 'Room' }).click();
  await expect(box).toBeVisible();
  await page.reload();
  await alice.connected();
  await expect(box.locator('li.prow .nm')).toHaveText(['Bob']);
  await strip.locator('.strip-who').click();
  await expect(box).toHaveCount(0);

  const onlineLine = page.locator('.topbar .online');
  const onlineHeight = await onlineLine.evaluate((el) => el.getBoundingClientRect().height);
  // Join from the row: me first among the faces, Mute and Leave in Join's place.
  await row.locator('button.join').click();
  await expect(row.locator('button.room-leave')).toBeVisible();
  await expect.poll(faces).toEqual(['Alice (you) (in the call)', 'Bob (in the call)']);
  await expect(onlineLine.getByRole('img', { name: 'Online: nobody free', exact: true })).toBeVisible();
  await expect(onlineLine.locator('.face')).toHaveCount(0);
  expect(await onlineLine.evaluate((el) => el.getBoundingClientRect().height)).toBe(onlineHeight);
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
  await expect(box, 'only the row\'s own button folds the box').toBeVisible();
  await expect(row.locator('button.room-leave')).toBeVisible();
  await strip.locator('.strip-who').click();
  await expect(box).toHaveCount(0);

  // Another room on screen: the bar has the call I am in, with its faces and Leave, in place of who is online.
  const callInBar = page.locator('.topbar .bar-call');
  await expect(callInBar).toHaveCount(0);
  await expect(page.locator('.topbar .online')).toBeVisible();
  await openMenu(page);
  await menu(page).locator('button.room-name', { hasText: 'Other' }).click();
  await expect(title(page)).toHaveText('Other');
  await expect(callInBar.locator('.room-title')).toHaveText(crowd.room.name);
  await expect(callInBar.locator('.face')).toHaveCount(2);
  await expect(page.locator('.topbar .online')).toHaveCount(0);
  // A tap on it goes back to the call's room.
  await callInBar.click();
  await expect(title(page)).toHaveText(crowd.room.name);
  await expect(callInBar).toHaveCount(0);
  await openMenu(page);
  await menu(page).locator('button.room-name', { hasText: 'Other' }).click();
  await expect(title(page)).toHaveText('Other');
  await expect(row.locator('button.join'), 'the call I am in is left first').toBeDisabled();
  await expect(row.locator('button.join')).toHaveAttribute('title', 'Leave your call first');
  // ⚙ beside the call has no settings of the room under it then, nor of the call's.
  await page.locator('.topbar button.gear').click();
  await expect(gear.locator('button.link').first()).toHaveText('New room');
  await expect(gear.locator('.menu-head')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(gear).toBeHidden();
  await openMenu(page);
  const rooms = menu(page).locator('section.room');
  await expect.poll(() => facesOn(rooms.nth(0).locator('.callers'))).toEqual(['Alice (you)', 'Bob']);
  await expect(menu(page).locator('.room-head').getByRole('button', { name: /^(Join|Leave)$/ }), 'the menu only picks a room').toHaveCount(0);
  await menu(page).locator('.menu-close').click();
  await expect(menu(page)).toBeHidden();
  await page.locator('.topbar button.room-leave').click();
  await expect.poll(() => bob.inCall()).toEqual(['Bob']);
  await expect(callInBar).toHaveCount(0);
  await expect(page.locator('.topbar .online')).toBeVisible();
  await expect(row.locator('button.join')).toBeEnabled();

  // Joining keeps the room order.
  await expect(title(page)).toHaveText('Other');
  await expect(who, 'nobody is in this one').toBeDisabled();
  await row.locator('button.join').click();
  await who.click();
  await expect(menu(page).locator('section.room .room-title'), 'room order stays fixed').toHaveText(['Room', 'Other']);
  await expect(row.locator('button.room-leave')).toBeVisible();
  await expect(box.locator('li.prow .nm')).toHaveText(['Alice (you)']);
  await expect(box.getByRole('button', { name: 'Share screen' })).toBeVisible();
  // The last one out takes the box along, which is back, as I left it, with the next one in.
  await row.locator('button.room-leave').click();
  await expect(row.locator('button.join')).toBeVisible();
  await expect(box).toHaveCount(0);
  await expect(arrow).toBeHidden();
  await row.locator('button.join').click();
  await expect(box.getByRole('button', { name: 'Share screen' })).toBeVisible();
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
  (e.querySelector('.avatar')?.getAttribute('title') ?? '').replace(/^Chat with /, '').split(/[.,]/)[0]!.trim(),
  getComputedStyle(e).getPropertyValue('--vt').trim(),
]).filter(([, vt]) => vt)));

test('on a phone: in a narrow window with wide buttons the faces give way before the room loses its name', async ({ crowd }) => {
  const alice = await crowd.open('Alice', { viewport: { width: 390, height: 640 } });
  const friends = [await crowd.open('Bob'), await crowd.open('Carol')];
  for (const f of friends) await f.join();
  const { page } = alice;
  const row = page.locator('.callstrip .strip-row');
  await row.locator('button.join').click();
  await expect(row.locator('.face')).toHaveCount(3);
  await pickTheme(page, 'fd-pixel-grove'); // its letters are the widest
  await row.locator('button.strip-mute').click();
  await expect(row.locator('button.strip-mute')).toHaveText('Unmute');
  await expect(row.locator('.face')).toHaveCount(1);
  await expect(row.locator('.more')).toHaveText('+2');
  const fits = async (width: number) => {
    const [name, more, mute, leave] = await Promise.all(['.room-title', '.more', '.strip-mute', '.room-leave'].map(async (s) => (await row.locator(s).boundingBox())!));
    expect(name!.width, 'still says which room').toBeGreaterThan(30);
    expect(more!.x + more!.width, 'nothing cut off').toBeLessThanOrEqual(mute!.x);
    expect(leave!.x + leave!.width).toBeLessThanOrEqual(width);
    for (const b of [mute!, leave!]) expect(b.height, 'a finger\'s').toBeGreaterThanOrEqual(40);
  };
  await fits(390);
  await page.setViewportSize({ width: 344, height: 640 });
  await expect(row.locator('.more'), 'no room for a face: how many').toHaveText('3');
  await expect(row.locator('.face')).toHaveCount(0);
  await fits(344);
  await page.setViewportSize({ width: 390, height: 640 });
  await pickTheme(page, '');
  await expect(row.locator('.face')).toHaveCount(3);
});

/** Where something starts and ends on the screen, from its top. */
const spans = async (l: Locator) => { const b = (await l.boundingBox())!; return [b.y, b.y + b.height]; };
/** The page scrolled from over the call's box, as far as it goes: down, or up. */
const wheel = async (page: Page, by: 1 | -1) => { await page.mouse.move(PHONE.width / 2, 130); await page.mouse.wheel(0, by * 5000); };

test('on a phone: the call\'s box is never cut off: longer than the screen, the page scrolls, down to a chat with room of its own', async ({ crowd }) => {
  const alice = await crowd.open('Alice', { viewport: PHONE });
  const bob = await crowd.open('Bob');
  const { page } = alice;
  const who = page.locator('.callstrip .strip-who');
  const box = page.locator('.strip-box');
  const log = page.locator('.chat-log');
  const newest = log.getByText('line 7', { exact: true });
  const share = box.getByRole('button', { name: 'Share screen' });
  const mine = box.locator('li.prow[data-me] .nm');
  for (let i = 0; i < 8; i++) await bob.say(`line ${i}`);
  await bob.join();
  await page.locator('.strip-row button.join').click();
  await expect.poll(() => bob.inCall()).toEqual(['Bob', 'Alice']);
  await who.click();
  // With room for both, the box and the chat share the screen.
  await expect(share).toBeInViewport({ ratio: 1 });
  await expect(newest).toBeInViewport({ ratio: 1 });
  // A little too short for both, the page stays at the newest line, which was in sight. What I open then does not move it.
  await page.setViewportSize({ width: PHONE.width, height: 600 });
  await expect.poll(async () => (await spans(newest))[1]! - (await spans(page.locator('.chat-input')))[0]!).toBeLessThanOrEqual(0);
  const settings = box.getByRole('button', { name: 'Audio settings' });
  await expect(settings).toBeInViewport({ ratio: 1 });
  await settings.click();
  await expect(box.locator('.panel').getByLabel('Noise suppression')).toBeAttached();
  const opened = await spans(settings);
  await page.setViewportSize({ width: PHONE.width, height: 540 });
  await page.waitForTimeout(300); // longer than the page takes to follow its new size
  expect(await spans(settings), 'the settings I opened stay under my finger').toEqual(opened);
  await settings.click();
  await page.setViewportSize(PHONE);
  // What stays where it is, whatever scrolls: the row with Mute and Leave, and the message box.
  const pinned = async () => [await spans(page.locator('.strip-row')), await spans(page.locator('.chat-input'))];
  const before = await pinned();
  const [top, foot] = [before[0]![1]!, before[1]![0]!];

  // The audio settings make it longer than the screen: all of it is in the page, from its first row, the rest further down.
  await settings.click();
  await expect.poll(async () => { const [from, to] = await spans(box); return to! - from!; }).toBeGreaterThan(foot - top);
  expect(await box.evaluate((el) => el.scrollHeight - el.clientHeight), 'nothing of it is cut off').toBeLessThanOrEqual(0);
  await expect(mine).toBeInViewport({ ratio: 1 });
  await wheel(page, 1);
  await expect.poll(async () => (await spans(newest))[1], { message: 'the end of the page: the newest line, over the message box' }).toBeLessThanOrEqual(foot);
  const [from, to] = await spans(log);
  expect(to! - from!, 'about twelve lines of the chat').toBeGreaterThan(250);
  expect((await spans(share))[0], 'and the end of the box over it').toBeGreaterThan(top);
  expect(await pinned()).toEqual(before);
  await wheel(page, -1);
  await expect.poll(async () => (await spans(mine))[0]).toBeGreaterThan(top);
  // The phone turned, and back: still at its top.
  await page.setViewportSize({ width: 1100, height: 780 });
  await expect(page.locator('aside.side')).toBeVisible();
  await expect(box).toHaveCount(0);
  await page.setViewportSize(PHONE);
  await expect(box).toBeVisible();
  await page.waitForTimeout(300); // longer than the page takes to follow its new size
  expect((await spans(mine))[0]).toBeGreaterThan(top);

  // Folded from down there, and unfolded: from its first row. So is the invite link, asked for from down there.
  await wheel(page, 1);
  await expect.poll(async () => (await spans(mine))[1]).toBeLessThan(top);
  await who.click();
  await expect(box).toHaveCount(0);
  await expect(newest).toBeInViewport({ ratio: 1 });
  await who.click();
  await expect.poll(async () => (await spans(mine))[0]).toBeGreaterThan(top);
  await wheel(page, 1);
  await expect.poll(async () => (await spans(mine))[1]).toBeLessThan(top);
  await page.locator('.topbar button.gear').click();
  await page.locator('#side-menu').getByRole('button', { name: 'Invite', exact: true }).click();
  await expect.poll(async () => (await spans(box.locator('.invite input')))[0]).toBeGreaterThan(top);
  await expect(box.locator('.invite').getByRole('button', { name: 'Done' })).toBeInViewport({ ratio: 1 });
});

test('on a phone: down at the chat under a long call\'s box, the page stays at the newest line as a private message comes, and after I read it; a lost connection shows over the box', async ({ crowd }) => {
  const alice = await crowd.open('Alice', { viewport: PHONE });
  const bob = await crowd.open('Bob');
  const { page } = alice;
  const box = page.locator('.strip-box');
  const newest = page.locator('.chat-log').getByText('line 7', { exact: true });
  for (let i = 0; i < 8; i++) await bob.say(`line ${i}`);
  await bob.join();
  await page.locator('.strip-row button.join').click();
  await expect.poll(() => bob.inCall()).toEqual(['Bob', 'Alice']);
  const [, top] = await spans(page.locator('.strip-row'));
  const [foot] = await spans(page.locator('.chat-input'));
  await page.locator('.callstrip .strip-who').click();
  await box.getByRole('button', { name: 'Audio settings' }).click();
  await expect.poll(async () => { const [from, to] = await spans(box); return to! - from!; }).toBeGreaterThan(foot! - top!);
  const newestInSight = async (message: string) => expect.poll(async () => (await spans(newest))[1], { message }).toBeLessThanOrEqual(foot!);
  await wheel(page, 1);
  await newestInSight('the end of the page');

  await bob.page.locator('li.prow', { hasText: 'Alice' }).locator('button.avatar').click();
  const waiting = page.locator('.unread-direct button');
  for (const text of ['psst', 'you there?']) {
    // The second comes as I type in the room, the box out of the way.
    if (text !== 'psst') { await alice.composer.click(); await expect(box).toHaveCount(0); }
    await bob.composer.fill(text);
    await bob.composer.press('Enter');
    await expect(waiting).toBeVisible();
    await newestInSight(`"${text}" waiting over the page`);
    await waiting.click();
    await expect(page.locator('.chat.private').getByText(text, { exact: true })).toBeInViewport();
    await page.locator('.private-head').getByRole('button', { name: 'Back to Room' }).click();
    await expect(box).toBeVisible();
    await newestInSight(`back from "${text}"`);
  }

  await wheel(page, -1);
  await expect(box.locator('li.prow[data-me] .nm')).toBeInViewport({ ratio: 1 });
  await alice.wire.cut();
  await expect(alice.away).toBeVisible();
  await expect.poll(async () => (await spans(alice.away))[1], { message: 'the banner, with the box longer than the screen' }).toBeLessThanOrEqual(foot!);
  alice.wire.restore();
  await alice.connected();
});

test('on a phone: the call\'s box makes way while I type and the chat has little room, and is back after, above the chat I wrote in', async ({ crowd }) => {
  const alice = await crowd.open('Alice', { viewport: PHONE });
  const bob = await crowd.open('Bob');
  const { page } = alice;
  const who = page.locator('.callstrip .strip-who');
  const box = page.locator('.strip-box');
  /** Between the newest line's end and the message box: under 0, the line is behind it. */
  const above = (text: string) => async () => {
    const line = (await page.locator('.chat-log').getByText(text, { exact: true }).boundingBox())!;
    return (await page.locator('.chat-input').boundingBox())!.y - line.y - line.height;
  };
  const tall = (height: number) => page.setViewportSize({ width: PHONE.width, height });
  await bob.join();
  await bob.say('hello');
  await page.locator('.strip-row button.join').click();
  await expect.poll(() => bob.inCall()).toEqual(['Bob', 'Alice']);
  await who.click();
  await expect(box.getByRole('button', { name: 'Share screen' })).toBeVisible();
  // Room for both: typing folds nothing.
  await alice.composer.click();
  await expect(alice.composer).toBeFocused();
  await expect(box).toBeVisible();
  // The keyboard comes: the row alone, with everybody's face, Mute and Leave, and the chat has the rest.
  await tall(400);
  await expect(box).toHaveCount(0);
  await expect(who).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator('.callstrip .roomfaces .face')).toHaveCount(2);
  await expect.poll(above('hello')).toBeGreaterThanOrEqual(0);
  // Mute and Send leave me in the message box, the keyboard out and the box away.
  await page.locator('.strip-mute').click();
  await expect(page.locator('.strip-mute')).toHaveText('Unmute');
  await alice.composer.fill('one');
  await page.getByRole('button', { name: 'Send' }).click();
  await expect.poll(() => bob.chat()).toEqual([{ from: 'Bob', text: 'hello' }, { from: 'Alice', text: 'one' }]);
  await expect(alice.composer).toBeFocused();
  await expect(box).toHaveCount(0);
  // The keyboard goes, the message box still in focus (an Android phone's back button): the box is back, as I left it.
  await tall(PHONE.height);
  await expect(box).toBeVisible();
  await expect(alice.composer).toBeFocused();
  // Out again, and a tap on the row asks for the box: it comes, I am out of the message box, and it stays.
  await tall(400);
  await expect(box).toHaveCount(0);
  await who.click({ delay: 500 }); // a slow press too
  await expect(box).toBeVisible();
  await expect(alice.composer).not.toBeFocused();
  await page.waitForTimeout(500); // longer than a tap elsewhere takes to end the typing (stripfit.ts)
  await expect(box).toBeVisible();
  // Asked for, it is there from its first row, the chat further down the page.
  const mine = box.locator('li.prow[data-me] .nm');
  await expect(mine).toBeInViewport({ ratio: 1 });
  await expect.poll(async () => (await mine.boundingBox())!.y).toBeGreaterThan(99);
  await expect.poll(above('one')).toBeLessThan(0);
  // Back by itself it is above the chat I wrote in, whose newest line stays in sight, over a draft of several lines too.
  await alice.composer.fill('a\nb\nc');
  await expect(box).toHaveCount(0);
  await alice.composer.blur();
  await expect(box).toBeVisible();
  await expect.poll(above('one')).toBeGreaterThanOrEqual(0);
  await alice.composer.fill('');
  await alice.composer.blur();
  await expect(box).toBeVisible();
  await expect.poll(above('one')).toBeGreaterThanOrEqual(0);
  // Into the message box once more it makes way, and done typing it is back, with no change of the window.
  await alice.composer.click();
  await expect(box).toHaveCount(0);
  await alice.composer.blur();
  await expect(box).toBeVisible();
});

test('on a phone: a share makes way while I type and the chat has little room, as the call\'s box does, and is back after', async ({ crowd }) => {
  const alice = await crowd.open('Alice', { viewport: PHONE });
  const bob = await crowd.open('Bob', { engine: 'chromium' }); // the one engine whose fake capture shares
  const { page } = alice;
  const tile = alice.tile('Bob');
  const tall = (height: number) => page.setViewportSize({ width: PHONE.width, height });
  await bob.join();
  await bob.say('hello');
  await bob.startShare();
  await expect(tile).toBeVisible();
  // Room for both: typing hides nothing, once measured (stripfit.ts, on the next frame).
  await alice.composer.click();
  await expect(alice.composer).toBeFocused();
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await expect(tile).toBeVisible();
  // The keyboard comes: the share makes way, and the chat has the rest.
  await tall(400);
  await expect(tile).toBeHidden();
  await expect(page.locator('.chat-log').getByText('hello', { exact: true })).toBeInViewport();
  // The keyboard goes, the message box still in focus: the share is back.
  await tall(PHONE.height);
  await expect(tile).toBeVisible();
  // Out again, then done typing with no change of the window: back too.
  await tall(400);
  await expect(tile).toBeHidden();
  await alice.composer.blur();
  await expect(tile).toBeVisible();
  // Over a private conversation, which has no call's box, the same.
  await tall(PHONE.height);
  await openMenu(page);
  await menu(page).locator('.callers').getByRole('button', { name: 'Bob', exact: true }).click();
  await expect(page.locator('.chat.private')).toBeVisible();
  await expect(tile).toBeVisible();
  await alice.composer.click();
  await tall(400);
  await expect(tile).toBeHidden();
  await expect(page.locator('.private-head')).toBeInViewport();
  await alice.composer.blur();
  await expect(tile).toBeVisible();
});

test('on a phone: the keyboard put away with the message box still in focus, the call\'s box, a share and a game are back, though they leave the chat little room on the whole screen', async ({ crowd }) => {
  const alice = await crowd.open('Alice', { viewport: PHONE });
  const bob = await crowd.open('Bob', { engine: 'chromium' }); // the one engine whose fake capture shares
  const { page } = alice;
  const tile = alice.tile('Bob');
  const box = page.locator('.strip-box');
  const game = page.locator('.share.game');
  const tall = (height: number) => page.setViewportSize({ width: PHONE.width, height });
  /** The keyboard comes for a tap on the message box, and an Android phone's back button puts it away: the box keeps the focus. */
  const typeAndPutAway = async (gone: Locator[], back: Locator[]) => {
    await alice.composer.click();
    await tall(400);
    for (const one of gone) await expect(one).toBeHidden();
    await tall(PHONE.height);
    for (const one of back) await expect(one).toBeVisible();
    await expect(alice.composer).toBeFocused();
  };
  await bob.join();
  await alice.join();
  await bob.startShare();
  await page.locator('.callstrip .strip-who').click();
  await expect(box.getByRole('button', { name: 'Share screen' })).toBeVisible();
  await expect(tile).toBeVisible();
  await typeAndPutAway([box, tile], [box, tile]);
  await expect(tile, 'in sight, above the chat').toBeInViewport();
  // Once more, with no new focus: the keyboard comes for a tap on the box that has it.
  await typeAndPutAway([box, tile], [box, tile]);
  // Another app and back, or the phone turned and back: the message box has the focus again, and no keyboard comes with it.
  const stay = async (when: string) => {
    await expect(alice.composer).toBeFocused();
    await page.waitForTimeout(500); // longer than it takes to end the typing, or to fold anything (stripfit.ts)
    for (const one of [box, tile]) await expect(one, when).toBeVisible();
  };
  await alice.composer.blur();
  await page.waitForTimeout(500);
  await alice.composer.focus();
  await stay('back from another app');
  await page.setViewportSize({ width: 844, height: 390 });
  await expect(page.locator('.app.topmenu')).toHaveCount(0);
  await tall(PHONE.height);
  await expect(page.locator('.app.topmenu')).toBeVisible();
  await stay('turned and back');
  // Two apps share the screen: made smaller while the other one has the focus, that is this one's whole height.
  await page.evaluate(() => { document.hasFocus = () => false; });
  await tall(400);
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await page.evaluate(() => { delete (document as { hasFocus?: unknown }).hasFocus; });
  await stay('beside another app');
  await tall(PHONE.height);
  // The box folded, a game takes most of the screen by itself.
  await page.locator('.callstrip .strip-who').click();
  await expect(box).toHaveCount(0);
  await bob.page.getByRole('button', { name: /Play Puff Puff Pow/ }).click();
  await game.click();
  await expect(game.locator('.bonk')).toBeVisible();
  await typeAndPutAway([game, tile], [game, tile]);
  await expect(game).toBeInViewport();
});

test('on a phone: the faces on the call\'s row are in the box\'s order and go down into their rows as it opens, and back up as it shuts, the buttons staying on the row; at once with less motion asked for', async ({ crowd }) => {
  const alice = await crowd.open('Alice', { viewport: PHONE });
  const bob = await crowd.open('Bob');
  const carol = await crowd.open('Carol');
  const { page } = alice;
  const strip = page.locator('.callstrip');
  const row = strip.locator('.strip-row');
  const box = page.locator('.strip-box');
  const rowFaces = () => row.locator('.roomfaces .face .avatar').evaluateAll((els) => els.map((e) => e.getAttribute('title')!.split(/[.,]/)[0]!.trim()));
  await bob.join();
  await carol.join();
  await expect.poll(rowFaces).toEqual(['Bob', 'Carol']);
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
  expect((await moved(page)).filter((p) => !/\(strip-(face-\d+|box|more)\)$/.test(p)), 'nothing else moved').toEqual([]);
  await expect(row.locator('.roomfaces'), 'nobody is both on the row and in the box').toHaveCount(0);
  await expect(row.locator('button.join')).toBeVisible();
  await expect(box.locator('button.join')).toHaveCount(0);
  expect(await flightNames(box, '.plist li'), 'each face has the name of its friend\'s row in the box').toEqual(before);
  // The row's order is the box's, top to bottom.
  await expect(box.locator('.plist li .nm')).toHaveText(order);

  // Folded by another tap on the row: back up, the box folding away.
  await watchMoves(page);
  await strip.locator('.strip-who').click();
  await expect(box).toHaveCount(0);
  await expect.poll(() => moved(page)).toEqual(expect.arrayContaining([
    '::view-transition-group(strip-face-0)', '::view-transition-group(strip-face-1)', '::view-transition-old(strip-box)',
  ]));
  await expect(page.locator('html')).not.toHaveClass(/strip-moving/);
  await expect.poll(rowFaces).toEqual(order);

  // In the call, me first among the call's faces, and my face flies to my row in the call's list. Mute and Leave stay
  // on the row; the box has the rest of the call's controls.
  await alice.join();
  await expect.poll(rowFaces).toEqual(['Alice (you)', 'Bob', 'Carol']);
  await watchMoves(page);
  await strip.locator('.strip-who').click();
  await expect.poll(() => moved(page)).toEqual(expect.arrayContaining([
    '::view-transition-group(strip-face-0)', '::view-transition-group(strip-face-1)', '::view-transition-group(strip-face-2)',
  ]));
  await expect(page.locator('html')).not.toHaveClass(/strip-moving/);
  expect((await moved(page)).filter((p) => !/\(strip-(face-\d+|box|more)\)$/.test(p)), 'nothing else moved').toEqual([]);
  await expect(row.locator('button.strip-mute')).toBeVisible();
  await expect(row.locator('button.room-leave')).toBeVisible();
  await expect(box.getByRole('button', { name: 'Audio settings' })).toBeVisible();
  await strip.locator('.strip-who').click();
  await expect(box).toHaveCount(0);
  await expect(page.locator('html')).not.toHaveClass(/strip-moving/);
  // Faces still flying back to the row (here slowed to ten seconds) do not fly over the menu: its coming ends their flight.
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

/**
 * The faces that fly as somebody joins or leaves (client/faceflight.ts), from now on: whose, from where and to where on
 * the screen, and whose slid along beside them. Seen as they take off, however slowly the page draws. `slow`: each takes
 * ten seconds then, to see what ends it.
 */
const watchFlights = (page: Page) => page.evaluate(() => {
  const w = window as unknown as { e2eFlights: object[]; e2eSlowFlights?: boolean };
  w.e2eFlights = [];
  const app = document.querySelector('.app')!;
  const translate = (el: Element) => { for (const a of el.getAnimations()) { const t = (a.effect as KeyframeEffect).getKeyframes()[0]!.translate; if (t) return (t as string).split(' ').map(parseFloat); } return null; };
  new MutationObserver((changes) => {
    for (const node of changes.flatMap((c) => [...c.addedNodes])) {
      if (!(node instanceof HTMLElement) || !node.matches('.avatar')) continue;
      const [dx = 0, dy = 0] = translate(node) ?? [];
      const x = parseFloat(node.style.left) + parseFloat(node.style.width) / 2, y = parseFloat(node.style.top) + parseFloat(node.style.height) / 2;
      const slid = [...app.querySelectorAll('.face, .prow .avatar')].filter((el) => translate(el)).map((el) => el.textContent![0]).sort();
      w.e2eFlights.push({ who: node.textContent, from: [Math.round(x + dx), Math.round(y + dy)], to: [Math.round(x), Math.round(y)], slid });
      if (w.e2eSlowFlights) for (const a of node.getAnimations()) a.playbackRate = .04;
    }
  }).observe(app, { childList: true });
});
const flights = (page: Page) => page.evaluate(() => (window as unknown as { e2eFlights: { who: string; from: number[]; to: number[]; slid: string[] }[] }).e2eFlights.splice(0));
/** The faces in the air. */
const inTheAir = (page: Page) => page.locator('.app > .avatar');

test('on a phone: a face flies from Online into the call as its friend joins, or I do, and back as they leave, to the row or into the open box; the menu, the box and a window grown wide end a flight; at once with less motion asked for', async ({ crowd }) => {
  const alice = await crowd.open('Alice', { viewport: PHONE });
  const bob = await crowd.open('Bob');
  const carol = await crowd.open('Carol');
  const { page } = alice;
  const strip = page.locator('.callstrip');
  const box = page.locator('.strip-box');
  await expect.poll(() => barFaces(page)).toEqual(['Alice (you)', 'Carol', 'Bob']);
  await expect.poll(() => page.locator('.topbar .online').evaluate((el) => el.getAnimations({ subtree: true }).length), { message: 'popped in, as they came' }).toBe(0);
  /** Where the middle of somebody's picture is, in the bar's Online or in the call under it, its row or its open box. */
  const at = async (where: '.topbar .online' | 'call', initial: string) => {
    const b = (await page.locator(where === 'call' ? '.callstrip .avatar, .strip-box .avatar' : `${where} .avatar`, { hasText: initial }).boundingBox())!;
    return [Math.round(b.x + b.width / 2), Math.round(b.y + b.height / 2)];
  };
  /** One change, and the one flight it makes, between the two places as they are before and after it. */
  const flies = async (who: string, change: () => Promise<unknown>, way: 'in' | 'out', slid: string[]) => {
    const places = ['.topbar .online', 'call'] as const;
    const from = await at(places[way === 'in' ? 0 : 1], who);
    await change();
    let seen: Awaited<ReturnType<typeof flights>> = [];
    await expect.poll(async () => (seen = seen.concat(await flights(page))).length, { message: `${who} flies ${way}` }).toBe(1);
    await expect(inTheAir(page), 'and lands').toHaveCount(0);
    expect(seen).toEqual([{ who, from, to: await at(places[way === 'in' ? 1 : 0], who), slid }]);
    expect(await page.locator('.topbar .online .face, .callstrip .face, .strip-box .avatar').evaluateAll((els) => els.filter((el) => getComputedStyle(el).opacity === '0').length), 'nobody is left invisible').toBe(0);
  };
  await watchFlights(page);
  // Into the row, while I am at a message: it stays under my cursor.
  await alice.composer.fill('half a wo');
  await flies('C', () => carol.join(), 'in', ['B']);
  await expect(alice.composer).toBeFocused();
  await expect(alice.composer).toHaveValue('half a wo');
  await flies('B', () => bob.join(), 'in', []);
  await flies('A', () => alice.join(), 'in', ['B', 'C']); // me first in the call
  await flies('C', () => carol.leave(), 'out', ['B']);
  await flies('A', () => alice.leave(), 'out', ['B', 'C']);
  // The box open: into my row there, and out of it. The names are at their place at once.
  await strip.locator('.strip-who').click();
  await expect(box).toBeVisible();
  await expect(page.locator('html')).not.toHaveClass(/strip-moving/);
  await flies('C', () => carol.join(), 'in', []);
  await flies('A', () => alice.join(), 'in', ['B', 'C']);
  await flies('B', () => bob.leave(), 'out', ['C']);

  // Slowed down: turned back halfway it is still one face, and it follows a place that moves; the menu coming, the box
  // shutting, and a window grown wide, where it was going is no more, end it.
  await page.evaluate(() => { (window as unknown as { e2eSlowFlights: boolean }).e2eSlowFlights = true; });
  await bob.join();
  await expect(inTheAir(page)).toHaveText(['B']);
  await bob.leave();
  let turned = 0;
  await expect.poll(async () => (turned += (await flights(page)).length)).toBe(2);
  await expect(inTheAir(page)).toHaveText(['B']);
  await openMenu(page);
  await expect(inTheAir(page)).toHaveCount(0);
  await menu(page).locator('.menu-close').click();
  await expect(menu(page)).toBeHidden();
  await bob.join();
  await expect(inTheAir(page)).toHaveText(['B']);
  await strip.locator('.strip-who').click();
  await expect(inTheAir(page)).toHaveCount(0);
  await expect(box).toHaveCount(0);
  await expect(page.locator('html')).not.toHaveClass(/strip-moving/);
  await bob.leave();
  await expect(inTheAir(page)).toHaveText(['B']);
  await bob.join();
  await expect(strip.locator('.roomfaces .avatar', { hasText: 'B' })).toHaveCount(1);
  const [before] = await at('call', 'B');
  await page.addStyleTag({ content: '.callstrip .room-title { letter-spacing: 5px !important; }' });
  await expect.poll(async () => (await at('call', 'B'))[0]).toBeGreaterThan(before! + 10);
  await expect.poll(async () => inTheAir(page).evaluate((el) => Math.round(parseFloat(el.style.left) + parseFloat(el.style.width) / 2))).toBe((await at('call', 'B'))[0]);
  await page.setViewportSize({ width: 1100, height: 780 });
  await expect(inTheAir(page)).toHaveCount(0);
  await page.setViewportSize(PHONE);
  await expect(strip).toBeVisible();

  // Less motion asked for: they are where they are.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await flights(page);
  await bob.leave();
  await expect(page.locator('.topbar .online .avatar', { hasText: 'B' })).toBeVisible();
  expect(await flights(page)).toEqual([]);
});

test('on a phone: a face in the bar or the menu opens a conversation, mine my own page, with no room\'s row and nothing of a room behind ⚙', async ({ crowd }) => {
  const alice = await crowd.open('Alice', { viewport: PHONE });
  await crowd.open('Bob');
  const carol = await crowd.open('Carol');
  const { page } = alice;
  await carol.join(); // somebody in the call, for the box to show
  // My own page first: my picture and name, and nowhere to write.
  await page.locator('.topbar .online').getByRole('button', { name: 'Alice (you)', exact: true }).click();
  await expect(page.locator('.chat.own .profile-name strong')).toHaveText('Alice (you)');
  await expect(page.locator('.chat.own button.avatar.own')).toBeInViewport({ ratio: 1 });
  await expect(alice.composer).toBeHidden();
  await expect(page.locator('.callstrip')).toHaveCount(0);
  await page.locator('.chat.own .chat-back').click();
  await expect(alice.composer).toBeVisible();
  await page.locator('.callstrip .strip-who').click();
  await expect(page.locator('.strip-box')).toBeVisible();
  await page.locator('.topbar .online').getByRole('button', { name: 'Bob', exact: true }).click();
  await expect(page.locator('.chat.private')).toBeVisible();
  await expect(page.locator('.private-head')).toContainText('Bob');
  await expect.poll(() => barFaces(page), { message: 'the bar stays as it is' }).toEqual(['Alice (you)', 'Bob']);
  await expect(page.locator('.callstrip')).toHaveCount(0);
  await page.locator('.topbar button.gear').click();
  await expect(page.locator('#side-menu')).toBeVisible();
  await expect(page.locator('#side-menu .menu-head')).toHaveCount(0);
  await expect(page.locator('#side-menu').getByRole('button', { name: 'Invite' })).toHaveCount(0);
  await expect(page.locator('#side-menu').getByRole('button', { name: 'New room' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#side-menu')).toBeHidden();

  // From a face in the menu too, which goes for it.
  await openMenu(page);
  await menu(page).locator('.callers').getByRole('button', { name: 'Carol', exact: true }).click();
  await expect(menu(page)).toBeHidden();
  await expect(page.locator('.private-head .profile-name strong')).toHaveText('Carol');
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
  // ⚙ is at the head of the sidebar there, and has the room on screen first, as on a phone.
  await page.locator('aside.side .side-head button.gear').click();
  await expect(page.locator('#side-menu')).toBeVisible();
  await expect(page.locator('#side-menu .menu-head')).toHaveText(crowd.room.name);
  await expect(page.locator('#side-menu').getByRole('button', { name: 'Invite', exact: true })).toBeVisible();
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

test('two taps join a room from the phone menu, and Leave stays in reach in another chat', async ({ crowd }) => {
  const other = { secret: newSecret(), name: 'Other' };
  const alice = await crowd.open('Alice', { rooms: [crowd.room, other], viewport: PHONE, hasTouch: true });
  const bob = await crowd.open('Bob', { rooms: [other] });
  await bob.join();
  const { page } = alice;
  await openMenu(page);
  const room = menu(page).locator('section.room').nth(1);
  await expect.poll(() => facesOn(room.locator('.callers'))).toEqual(['Bob']);
  await room.locator('button.room-name').tap();
  await expect(menu(page)).toBeHidden();
  await expect(title(page)).toHaveText('Other');
  await page.locator('.strip-row button.join').tap();
  await expect(page.locator('.strip-row button.room-leave')).toBeVisible();
  await page.locator('.strip-row .strip-mute').tap();
  await openMenu(page);
  await room.locator('button.room-unmute').tap();
  await expect(room.locator('button.room-unmute')).toHaveCount(0);
  await menu(page).locator('button.room-name', { hasText: 'Room' }).tap();
  await expect(title(page)).toHaveText('Room');
  await page.locator('.topbar button.room-leave').tap();
  await expect.poll(() => bob.inCall()).toEqual(['Bob']);
  await expect(page.locator('.topbar button.room-leave')).toHaveCount(0);
});

test('on a phone: no field\'s letters are smaller than 16px in any look, for Safari on an iPhone zooms the page in on one that has them', async ({ crowd }) => {
  const alice = await crowd.open('Alice', { viewport: PHONE, hasTouch: true });
  const { page } = alice;
  // The fields that come with a panel, beside the composer's: a list and a text in the report, a list in the audio settings.
  await alice.join();
  await page.locator('.callstrip .strip-who').tap();
  await page.getByRole('button', { name: 'Audio settings' }).tap();
  await expect(page.locator('.panel select').first()).toBeVisible();
  await openGear(page);
  await page.getByRole('button', { name: 'Report a problem' }).tap();
  await expect(page.locator('dialog.report select')).toBeVisible();
  for (const look of await themeNames(page)) {
    const fields = await page.evaluate((name) => {
      if (name) document.documentElement.dataset['theme'] = name; else delete document.documentElement.dataset['theme'];
      return [...document.querySelectorAll('input:not([type=range], [type=checkbox], [type=radio], [type=file]), textarea, select')]
        .filter((el) => el.checkVisibility()).map((el) => ({ field: `${el.closest('[class]')?.className} ${el.localName}`, px: parseFloat(getComputedStyle(el).fontSize) }));
    }, look);
    expect(fields.length, 'the composer, the report\'s two and the audio settings\' list').toBeGreaterThanOrEqual(4);
    expect(fields.filter((f) => f.px < 16), `in ${look || 'the default look'}`).toEqual([]);
  }
});
