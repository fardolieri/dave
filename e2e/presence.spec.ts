import type { Locator } from '@playwright/test';
import { expect, newSecret, openMenu, openRoomMenu, test, type Friend } from './fixtures';

test('first visit through an invite link: pick a name, land in the room, the secret leaves the address bar', async ({ crowd }) => {
  const secret = newSecret();
  const vicky = await crowd.open('Vicky', { rooms: [], name: null, connect: false });
  await vicky.page.goto(`/#${secret}/Friends`);
  await vicky.page.getByPlaceholder('Your name').fill('Vicky');
  await vicky.page.getByRole('button', { name: 'Continue' }).click();
  await vicky.connected();
  await expect(vicky.selectedRoom.locator('.room-title')).toHaveText('Friends');
  expect(vicky.page.url()).not.toContain(secret);
  // A second friend with the same link lands in the same room.
  const walt = await crowd.open('Walt', { rooms: [{ secret, name: 'Friends' }] });
  await expect.poll(() => walt.online()).toEqual(['Walt', 'Vicky']);
});

test('the invite panel puts itself away once its link is copied, and stays open when the copy fails', async ({ crowd }) => {
  const alice = await crowd.open('Alice');
  const { page } = alice;
  // A clipboard of the test's own: the browsers' real ones ask for permissions this suite does not hand out.
  await page.evaluate(() => {
    const w = window as unknown as { copied: string[]; refuse: boolean; labels: string[] };
    w.copied = []; w.refuse = false; w.labels = [];
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (text: string) => { if (w.refuse) throw new Error('refused'); w.copied.push(text); } } });
    // What the copy button said, as it said it: "Copied" shows for half a second only, shorter than a check may take to come.
    new MutationObserver(() => {
      const label = document.querySelector('.panel.invite button.on')?.textContent;
      if (label && label !== w.labels.at(-1)) w.labels.push(label);
    }).observe(document.body, { subtree: true, childList: true, characterData: true });
  });
  const copied = () => page.evaluate(() => (window as unknown as { copied: string[] }).copied);
  const panel = page.locator('.panel.invite');
  const openInvite = async () => {
    await openRoomMenu(page);
    await page.locator('#side-menu').getByRole('button', { name: 'Invite', exact: true }).click();
    await expect(panel).toBeVisible();
  };
  await openInvite();
  const link = await panel.getByRole('textbox', { name: 'Invite link' }).inputValue();
  await panel.getByRole('button', { name: 'Copy link' }).click();
  await expect(panel).toBeHidden();
  expect(await copied()).toEqual([link]);
  expect(await page.evaluate(() => (window as unknown as { labels: string[] }).labels)).toEqual(['Copy link', 'Copied']);
  // Opened again, it starts over; a copy the browser refuses leaves the link selected and the panel where it is.
  await page.evaluate(() => { (window as unknown as { refuse: boolean }).refuse = true; });
  await openInvite();
  await panel.getByRole('button', { name: 'Copy link' }).click();
  await expect(panel.locator('.warn')).toContainText('Could not access the clipboard');
  await page.waitForTimeout(700); // longer than a copied link's panel stays
  await expect(panel).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Copy link' })).toBeVisible();
});

test('presence lists everyone online and drops a friend who closes the page', async ({ crowd }) => {
  const alice = await crowd.open('Alice');
  const bob = await crowd.open('Bob');
  const carol = await crowd.open('Carol');
  // You first, as in a call's list; then friends in the order they came, the newest first.
  await expect.poll(() => alice.online()).toEqual(['Alice', 'Carol', 'Bob']);
  await carol.close();
  await expect.poll(() => alice.online()).toEqual(['Alice', 'Bob']);
  await expect.poll(() => bob.online()).toEqual(['Bob', 'Alice']);
});

test('rooms are separate: presence and text do not cross', async ({ crowd }) => {
  const other = { secret: newSecret(), name: 'Other' };
  const alice = await crowd.open('Alice');
  const bob = await crowd.open('Bob', { rooms: [other] });
  await alice.say('only here');
  await bob.say('only there');
  await expect.poll(() => alice.chatTexts()).toEqual(['only here']);
  await expect.poll(() => bob.chatTexts()).toEqual(['only there']);
  expect(await alice.online()).toEqual(['Alice']);
});

test('who joins a call moves from Online into its room, by name in the one open at the top and as a face on the line of any other, and back on leaving; the others stay at the bottom', async ({ crowd }) => {
  const other = { secret: newSecret(), name: 'Other' };
  const last = { secret: newSecret(), name: 'Last' };
  const alice = await crowd.open('Alice', { rooms: [crowd.room, other, last] });
  const bob = await crowd.open('Bob');
  const carol = await crowd.open('Carol', { rooms: [other] });
  const dave = await crowd.open('Dave', { rooms: [other] });
  await expect.poll(() => alice.online()).toEqual(['Alice', 'Dave', 'Carol', 'Bob']);
  const side = alice.page.locator('aside.side');
  const line = (where: Locator) => where.locator('li.face > button.avatar').evaluateAll((els) => els.map((el) => el.getAttribute('aria-label')));
  const online = () => side.locator('.online li .nm').allTextContents();
  const calls = async () => [await side.locator('section.room.top li.prow .nm').allTextContents(), await line(side.locator('section.room').nth(1)), await line(side.locator('section.room').nth(2))];
  const places = () => side.locator('section.room:not(.top)').evaluateAll((els) => els.map((el) => [(el as HTMLElement).offsetTop, (el as HTMLElement).offsetHeight]));
  await expect(side.locator('section.room .room-title')).toHaveText([crowd.room.name, 'Other', 'Last']);
  const list = side.locator('.online');
  const tops = await list.locator('li').evaluateAll((els) => els.map((el) => el.getBoundingClientRect().top));
  expect(new Set(tops).size, 'each in a row of their own').toBe(4);
  const before = await places();
  expect(new Set(before.map(([, height]) => height)).size, 'one line each').toBe(1);
  expect(await side.evaluate((el) => el.clientHeight) - before.at(-1)!.reduce((a, b) => a + b), 'at the bottom').toBeLessThan(40);
  await carol.join();
  await dave.join();
  await expect.poll(calls).toEqual([[], ['Carol', 'Dave'], []]);
  expect(await online()).toEqual(['Alice (you)', 'Bob']);
  expect(await places(), 'two in a call').toEqual(before);
  await expect(side.locator('.callers button.avatar').first(), 'who it is, and what they do').toHaveAttribute('title', /^Carol, in the call/);
  // The second click of a double click on a room, another's faces under the pointer by then, opens no card and acknowledges no key.
  await side.locator('.callers button.avatar').first().dispatchEvent('click', { detail: 2 });
  await expect(side.locator('.callers .newdot')).toHaveCount(2);
  await alice.join();
  await bob.join();
  await expect.poll(calls).toEqual([['Alice (you)', 'Bob'], ['Carol', 'Dave'], []]);
  await expect(side.locator('section.room.top button.leave'), 'its controls are in it').toBeVisible();
  await expect(list.getByRole('img', { name: 'Online: nobody free', exact: true })).toBeVisible();
  await expect(list.locator('li')).toHaveCount(0);
  const height = () => list.evaluate((el) => el.getBoundingClientRect().height);
  const asleep = await height();
  await expect(side.locator('.side-heading')).toHaveText('Online');
  expect(await places(), 'everyone in a call').toEqual(before);
  const rings = side.locator(':is(.callers li.face, li.prow) .avatar');
  await expect(rings).toHaveCount(4);
  expect(await rings.evaluateAll((els) => els.filter((el) => getComputedStyle(el).boxShadow === 'none').length), 'a ring says in the call, in the open room as on a line').toBe(0);
  await carol.leave();
  await expect.poll(online).toEqual(['Carol']);
  expect(await height(), 'as tall with one row as with nobody').toBe(asleep);
  await bob.leave();
  await alice.leave();
  await expect.poll(calls).toEqual([[], ['Dave'], []]);
  await expect.poll(online).toEqual(['Alice (you)', 'Carol', 'Bob']);
  expect(await places()).toEqual(before);
});

test('with more rooms than fit, they scroll under ⚙, and the last is in reach', async ({ crowd }) => {
  const rooms = Array.from({ length: 12 }, (_, i) => ({ secret: newSecret(), name: `Room ${i + 1}` }));
  const alice = await crowd.open('Alice', { rooms: [crowd.room, ...rooms] });
  const { page } = alice;
  await page.setViewportSize({ width: 900, height: 420 });
  const last = page.locator('aside.side section.room').last();
  // The edge past which there is more fades, where a scroll can drive that (not in Firefox, whose scrollbar tells).
  const fades = () => page.locator('.rooms').evaluate((el) => CSS.supports('animation-timeline: scroll()') ? ['--rooms-above', '--rooms-below'].map((p) => parseFloat(getComputedStyle(el).getPropertyValue(p)) > 0) : null);
  const at = async (above: boolean, below: boolean) => expect.poll(async () => (await fades()) ?? [above, below]).toEqual([above, below]);
  await at(false, true);
  await expect(last).not.toBeInViewport();
  await last.scrollIntoViewIfNeeded();
  await expect(last).toBeInViewport({ ratio: 1 });
  await page.locator('.rooms').evaluate((el) => { el.scrollTop = el.scrollHeight; });
  await at(true, false);
  await expect(page.locator('.side-head button.gear')).toBeInViewport({ ratio: 1 });
  // Picked, it opens at the top, in view; the room that is under the pointer by then does not light up as if it was picked.
  await last.locator('button.room-name').click();
  const top = page.locator('aside.side section.room.top');
  await expect(top.locator('.room-title')).toHaveText('Room 12');
  await expect(top).toBeInViewport();
  const lit = () => page.locator('aside.side section.room:not(.top) .room-title').evaluateAll((els) => {
    const dim = getComputedStyle(document.querySelector('.side-heading')!).color;
    return els.filter((el) => getComputedStyle(el).color !== dim).map((el) => el.textContent);
  });
  const low = page.locator('aside.side section.room:not(.top)').nth(2).locator('button.room-name');
  await expect(page.locator('.rooms.moved')).toHaveCount(1);
  expect(await lit()).toEqual([]);
  await low.hover(); // moved, it says what a click would open
  await expect(page.locator('.rooms.moved')).toHaveCount(0);
  await expect.poll(lit).toHaveLength(1);
});

test('more in a call than its line has room for: three faces and a +2, which has everybody by name, each with their card', async ({ crowd }) => {
  const alice = await crowd.open('Alice', { rooms: [crowd.room, { secret: newSecret(), name: 'Other' }] });
  const names = ['Bob', 'Carol', 'Dave', 'Eve', 'Frank'];
  // Alice hears of each of them as in the call. They are not: five friends' voices would cost this test two minutes.
  const joined: string[] = [];
  let me = '';
  alice.wire.down = (frame) => {
    if (!frame.includes('"t":"presence"')) return frame;
    const m = JSON.parse(frame) as { people: Array<{ publicKey: string; role: string; joinSeq: number | null }> };
    for (const p of m.people) {
      if (p.publicKey === me) continue;
      if (!joined.includes(p.publicKey)) joined.push(p.publicKey);
      Object.assign(p, { role: 'participant', joinSeq: joined.indexOf(p.publicKey) + 1 });
    }
    return JSON.stringify(m);
  };
  me = alice.wire.frames<{ you: { publicKey: string } }>('down', 'welcome')[0]!.you.publicKey;
  const friends: Friend[] = [];
  const come = async (name: string) => { const f = await crowd.open(name, { connect: false }); friends.push(f); return f.open(); }; // `crowd.open` waits for Alice to show their face
  for (const name of names.slice(0, 4)) await come(name);
  // On a line of the list, as the room at the top has everybody by name
  await alice.selectRoom('Other');
  const room = alice.page.locator('aside.side section.room:not(.top)');
  const callers = () => room.locator('.callers li.face button.avatar').evaluateAll((els) => els.map((el) => el.getAttribute('aria-label')));
  const card = alice.page.locator('.profile');
  await expect.poll(callers).toEqual(['Bob', 'Carol', 'Dave', 'Eve']);
  const tall = (which: Locator) => which.evaluate((el) => (el as HTMLElement).offsetHeight);
  const height = await tall(room);
  // A nickname half typed on Eve's card as Frank comes, and her face goes behind the +2, is still there.
  await alice.face('Eve').locator('button.avatar').click();
  await card.locator('button.edit').click();
  await card.locator('.profile-edit input').fill('Evi');
  const frank = await come('Frank');
  await expect.poll(callers).toEqual(['Bob', 'Carol', 'Dave']);
  const more = room.locator('.callers button.more');
  await expect(more).toHaveText('+2');
  await alice.page.waitForTimeout(300); // the card follows within a frame, or is gone
  await expect(card.locator('.profile-edit input')).toHaveValue('Evi');
  expect(await tall(room)).toBe(height);
  await alice.page.keyboard.press('Escape');
  await expect(card).toBeHidden();
  await more.click();
  const list = room.locator('.callers .room-menu:popover-open');
  await expect(list.locator('.nm')).toHaveText(names);
  expect(await list.locator('li .avatar').evaluateAll((els) => els.filter((el) => getComputedStyle(el).boxShadow === 'none').length), 'with the ring of who is in a call').toBe(0);
  await list.locator('.nm', { hasText: 'Frank' }).click();
  await expect(list).toBeHidden();
  await expect(card.locator('.profile-name strong')).toHaveText('Frank');
  // Their unread texts are counted in the list too, and a click on the count is the conversation, the list gone.
  await frank.face('Alice').locator('button.avatar').click();
  await frank.page.locator('.profile .profile-message').click();
  await expect(frank.page.locator('.private-head')).toContainText('Alice');
  await frank.composer.fill('psst');
  await frank.composer.press('Enter');
  await alice.page.keyboard.press('Escape');
  await expect(card).toBeHidden();
  await more.click();
  await list.locator('li', { hasText: 'Frank' }).locator('.unread').click();
  await expect(alice.page.locator('.private-head')).toContainText('Frank');
  await expect(list).toBeHidden();
  // With one fewer they all fit again.
  await friends[0]!.close();
  await expect.poll(callers).toEqual(['Carol', 'Dave', 'Eve', 'Frank']);
  await expect(more).toHaveCount(0);
  // Opened, it is at the top with all of them by name.
  await alice.selectRoom(crowd.room.name);
  await expect.poll(() => alice.inCall()).toEqual(['Carol', 'Dave', 'Eve', 'Frank']);
});

test('another room opens at the top, and joined stays there while I read another; the last chat survives a reload', async ({ crowd }) => {
  const other = { secret: newSecret(), name: 'Other' };
  const alice = await crowd.open('Alice', { rooms: [crowd.room, other] });
  const side = alice.page.locator('aside.side');
  const names = side.locator('section.room .room-title');
  await expect(names).toHaveText(['Room', 'Other']);
  const top = side.locator('section.room.top');
  // The second click of a double click is not for the room that is under it by then.
  await side.locator('section.room').nth(1).locator('button.room-name').dblclick();
  await expect(names).toHaveText(['Other', 'Room']);
  await alice.join();
  await expect(top).toHaveClass(/in-call/);
  await expect(alice.selectedRoom.locator('.room-title')).toHaveText('Other');
  await expect(names).toHaveText(['Other', 'Room']);
  await alice.selectRoom('Room');
  await expect(names).toHaveText(['Other', 'Room']);
  await expect(top).toHaveClass(/in-call/);
  await expect(top.locator('li.prow[data-me]')).toHaveCount(1);
  await side.locator('button.leave').click();
  await expect(top.locator('button.join')).toBeVisible();
  await expect(names, 'out of the call, its room is on screen and stays at the top').toHaveText(['Other', 'Room']);
  await expect(alice.selectedRoom.locator('.room-title')).toHaveText('Other');
  await alice.selectRoom('Room');
  await expect(names).toHaveText(['Room', 'Other']);
  // Picked far down a list that scrolls, a room opens in view.
  await alice.page.setViewportSize({ width: 950, height: 200 });
  await alice.selectRoom('Other');
  await expect(top.locator('button.room-name')).toBeInViewport({ ratio: 1 });
  await alice.page.setViewportSize({ width: 950, height: 680 });
  await alice.page.reload();
  await alice.connected();
  await expect(names).toHaveText(['Other', 'Room']);
  await expect(alice.selectedRoom.locator('.room-title')).toHaveText('Other');
});

test('the second click of a double click on a room does not join its call, and the invite link of a room started during a call opens in view under it', async ({ crowd }) => {
  const others = ['Two', 'Three', 'Four', 'Five', 'Six', 'Seven'].map((name) => ({ secret: newSecret(), name }));
  const alice = await crowd.open('Alice', { rooms: [crowd.room, ...others] });
  const { page } = alice;
  const top = page.locator('aside.side section.room.top');
  await page.setViewportSize({ width: 950, height: 540 });
  // A room picked can open with its Join where its name was: the double click's second one lands there.
  await alice.selectRoom('Two');
  await expect(top.locator('button.join')).toBeEnabled();
  await top.locator('button.join').dispatchEvent('click', { detail: 2 });
  await page.waitForTimeout(500); // a join would be on its way by then
  await alice.join();
  expect(alice.wire.frames('up', 'join'), 'one join, by the single click').toHaveLength(1);
  // The call makes the room longer: in a window with just room for it, it scrolls into view, clear of the list's faded edge.
  const list = (await page.locator('.rooms').boundingBox())!.y;
  const inCall = (await top.boundingBox())!.height;
  await alice.leave();
  await page.setViewportSize({ width: 950, height: Math.ceil(list + inCall + 24 + 36 + 4) });
  await page.locator('.rooms').evaluate((el) => { el.scrollTop = 0; });
  await alice.join();
  await expect.poll(async () => { const b = (await top.locator('button.leave').boundingBox())!; return page.viewportSize()!.height - b.y - b.height; }).toBeGreaterThanOrEqual(36);
  await page.setViewportSize({ width: 950, height: 540 });
  await openMenu(page);
  await page.locator('#side-menu').getByRole('button', { name: 'New room', exact: true }).click();
  await page.locator('#side-menu').getByLabel('Name of the new room').fill('Eight');
  await page.keyboard.press('Enter');
  await expect(page.locator('.panel.invite input')).toHaveValue(/#.+\/Eight$/);
  await expect(page.locator('.panel.invite button').last()).toBeInViewport({ ratio: 1 });
});

test('a friend the server lost during my call keeps their one face there, and gets none under Online', async ({ crowd }) => {
  const alice = await crowd.open('Alice');
  const bob = await crowd.open('Bob');
  await alice.join();
  await bob.join();
  await alice.connectedTo('Bob');
  // Bob back as a visitor while his rejoin is on its way, as Alice hears it: the last to join is him.
  alice.wire.down = (frame) => {
    if (!frame.includes('"t":"presence"')) return frame;
    const m = JSON.parse(frame) as { people: Array<{ role: string; joinSeq: number | null }> };
    const last = m.people.filter((p) => p.role === 'participant').sort((x, y) => y.joinSeq! - x.joinSeq!)[0];
    if (last) Object.assign(last, { role: 'visitor', joinSeq: null });
    return JSON.stringify(m);
  };
  await bob.desktopCall.getByRole('button', { name: 'Mute' }).click(); // a presence frame
  await expect(alice.lostRows).toContainText('Bob');
  await expect(alice.lostRows).toContainText('connection to server lost');
  await expect(alice.page.locator('aside.side .online li')).toHaveCount(0);
});

test('a friend in two shared rooms has one face, under Online and then in a call', async ({ crowd }) => {
  const other = { secret: newSecret(), name: 'Other' };
  const alice = await crowd.open('Alice', { rooms: [crowd.room, other] });
  const bob = await crowd.open('Bob', { rooms: [other, crowd.room] });
  await expect.poll(() => alice.online()).toEqual(['Alice', 'Bob']);
  await bob.join();
  await expect(alice.page.locator('aside.side section.room').nth(1).getByRole('button', { name: 'Bob', exact: true })).toBeVisible();
  expect(await alice.online()).toEqual(['Alice', 'Bob']);
});

test('a new name reaches everyone', async ({ crowd }) => {
  const alice = await crowd.open('Alice');
  const bob = await crowd.open('Bob');
  await alice.me.locator('button.avatar').click();
  await alice.page.locator('.profile button.edit').click();
  await alice.page.locator('.profile-edit input').fill('Alicia');
  await alice.page.locator('.profile-edit button.on').click();
  await expect.poll(() => bob.online()).toContain('Alicia');
});

test('a hovered avatar in the call\'s list has no ring of its own: the picture and name around it light up together, as the one handle', async ({ crowd }) => {
  const alice = await crowd.open('Alice');
  const ring = (el: Element) => getComputedStyle(el).boxShadow;
  await alice.join();
  await alice.button('Mute').click(); // no ring for talking either
  const who = alice.row('Alice').locator('.who');
  await expect(who.locator('button.avatar')).not.toHaveClass(/speaking/);
  const calm = await who.locator('button.avatar').evaluate(ring); // the call's, thin
  await who.locator('button.avatar').hover();
  await expect.poll(() => who.evaluate(ring), 'the row lights up').not.toBe('none');
  expect(await who.locator('button.avatar').evaluate(ring), 'the avatar adds nothing').toBe(calm);
  // My big avatar in my card does something else, the emoji picker, and still rings.
  await alice.me.locator('button.avatar').click();
  const own = alice.page.locator('.profile button.avatar.own');
  await own.hover();
  await expect.poll(() => own.evaluate(ring)).not.toBe('none');
});

test('my card stays open on a name half typed as my face moves into the call, and back to Online', async ({ crowd }) => {
  const alice = await crowd.open('Alice');
  const card = alice.page.locator('.profile');
  const input = card.locator('.profile-edit input');
  const beside = async () => Math.abs((await card.boundingBox())!.y - (await alice.me.boundingBox())!.y);
  await alice.me.locator('button.avatar').click();
  await card.locator('button.edit').click();
  await input.fill('Alici');
  // Not by the pointer, whose press puts the card away: as a join that was under way when the card opened
  await alice.selectedRoom.locator('button.join').evaluate((el) => (el as HTMLElement).click());
  await expect.poll(() => alice.inCall()).toEqual(['Alice']);
  await expect(input).toHaveValue('Alici');
  await expect.poll(beside, 'the card moved along').toBeLessThan(40);
  await alice.desktopCall.getByRole('button', { name: 'Leave', exact: true }).evaluate((el) => (el as HTMLElement).click());
  await expect(alice.page.locator('aside.side .online [data-me]')).toHaveCount(1);
  await expect(input).toHaveValue('Alici');
  await expect.poll(beside).toBeLessThan(40);
  // A press on my face, wherever it is now, still puts the card away.
  await alice.me.locator('button.avatar').click();
  await expect(card).toBeHidden();
});

test('the cross on your own picture takes it off, and focus stays in the card', async ({ crowd }) => {
  const alice = await crowd.open('Alice', { picture: '😀' });
  await alice.me.locator('button.avatar').click();
  const card = alice.page.locator('.profile');
  await card.getByRole('button', { name: 'Remove the picture' }).focus();
  await alice.page.keyboard.press('Enter');
  await expect(card.getByRole('button', { name: 'Remove the picture' })).toHaveCount(0);
  await expect(card.getByRole('button', { name: 'Choose a profile picture' })).toHaveText('A');
  await expect(card.getByRole('button', { name: 'Choose a profile picture' }), 'focus moves to the picture, not out of the card').toBeFocused();
});

test('a new name and picture chosen during the handshake reach everyone', async ({ crowd }) => {
  // Review on 10-10 (quality ticket 10): a rename made after the auth went out, before the welcome, was lost. The auth
  // carried the old name, and the rename itself was written to no socket.
  const alice = await crowd.open('Alice', { picture: '😀' });
  const bob = await crowd.open('Bob');
  await alice.join();
  await bob.join();
  await bob.connectedTo('Alice');
  // The new name typed, not saved yet. In CI a click on the call list or its controls waited out the whole handshake,
  // which the app gives up 9 s after the socket opened: only the last two clicks, inside the open card, happen during it.
  await alice.row(alice.name).locator('button.avatar').click();
  await alice.page.locator('.profile button.edit').click();
  await alice.page.locator('.profile-edit input').fill('Alicia');
  // Alice's next welcome to the room is held back: her socket is open, the Room has her in with the auth she sent, she
  // waits. The room's, under her identity: not her room of two's with Bob (ADR 0011), under a key of its own.
  const aliceIs = alice.wire.frames<{ you: { publicKey: string } }>('down', 'welcome')[0]!.you.publicKey;
  const roomAuths = () => alice.wire.frames<{ publicKey: string; profile?: string }>('up', 'auth').filter((a) => a.publicKey === aliceIs);
  const held: { welcome?: () => void } = {};
  alice.wire.down = (frame, pass) => {
    if (!frame.includes('"t":"welcome"') || !frame.includes(aliceIs)) return frame;
    alice.wire.down = null;
    held.welcome = () => pass(frame);
    return null;
  };
  await alice.wire.cut();
  alice.wire.restore();
  await expect.poll(() => held.welcome !== undefined, { message: 'Alice\'s socket is back and its welcome held' }).toBe(true);
  const auths = roomAuths();
  // The old name and picture, sealed (ADR 0010): the server sees neither.
  expect(typeof auths.at(-1)!.profile).toBe('string');
  expect(auths.at(-1)).not.toHaveProperty('name');

  await alice.page.locator('.profile-edit button.on').click();
  await alice.page.locator('.profile').getByRole('button', { name: 'remove the picture' }).click();
  held.welcome!();
  await alice.connected();
  // Not the app giving up on the handshake and trying again, with an auth that carries the new name.
  expect(roomAuths(), 'the welcome held is the one let in').toHaveLength(auths.length);

  // In the call list, where Bob sees her.
  const row = bob.row('Alicia');
  await expect(row, 'Bob sees the new name').toHaveCount(1);
  await expect(row.locator('button.avatar'), 'Bob sees the picture gone').toHaveText('A');
});

test('ticket 25: one tab at a time; the first keeps working, a second waits, takes over on request or when the first closes', async ({ crowd }) => {
  const alice = await crowd.open('Alice');
  const bob = await crowd.open('Bob');
  await alice.join();
  await bob.join();
  await bob.connectedTo('Alice');

  const second = await alice.context.newPage();
  alice.watch(second);
  await second.goto('/');
  const notice = (p: typeof second) => p.locator('main.notice h2', { hasText: 'already open in another tab' });
  await expect(notice(second)).toBeVisible();
  await expect(second.locator('aside.side')).toHaveCount(0); // no workspace, no socket
  await expect(alice.button('Leave')).toBeVisible(); // the first tab is still in the call
  await expect.poll(() => bob.inCall()).toEqual(['Bob', 'Alice']);

  // A reload of the first tab keeps the app there (and rejoins), though the second is ahead in the lock queue.
  await alice.page.reload();
  await alice.connected();
  await expect(alice.button('Leave')).toBeVisible();
  await expect(notice(second)).toBeVisible();
  await alice.connectedTo('Bob');

  // "Use it here instead": the first tab steps back and leaves the call cleanly.
  await second.getByRole('button', { name: 'Use it here instead' }).click();
  await expect(second.locator('.chat-field > textarea')).toBeEnabled();
  await expect(notice(alice.page)).toBeVisible();
  await expect.poll(() => bob.inCall()).toEqual(['Bob']);
  await expect.poll(() => bob.online()).toEqual(['Alice', 'Bob']);

  // The tab in charge closes: the waiting one takes over by itself, and does not pull Alice back into a call.
  await second.locator('section.room.selected button.join').click();
  await expect.poll(() => bob.inCall()).toEqual(['Bob', 'Alice']);
  await second.close();
  await alice.connected();
  await expect(alice.selectedRoom.locator('button.join')).toBeVisible();
});

test('Online waits for fresh presence after a disconnect, even after the room reconnects; my own face stays, dimmed, with my card open on it', async ({ crowd }) => {
  const alice = await crowd.open('Alice');
  await crowd.open('Bob');
  await expect.poll(() => alice.online()).toEqual(['Alice', 'Bob']);
  await expect(alice.me).not.toHaveClass(/pending/);
  // A name half typed as the socket drops, and comes back, is still there.
  await alice.me.locator('button.avatar').click();
  await alice.page.locator('.profile button.edit').click();
  await alice.page.locator('.profile-edit input').fill('Alici');
  await alice.wire.cut();
  await expect(alice.away).toBeVisible();
  await expect.poll(() => alice.online()).toEqual(['Alice']);
  await expect(alice.me).toHaveClass(/pending/);
  const held: string[] = [];
  alice.wire.down = (frame) => frame.includes('"t":"presence"') ? (held.push(frame), null) : frame;
  alice.wire.restore();
  await alice.connected();
  await expect.poll(() => held.length).toBeGreaterThan(0);
  expect(await alice.online()).toEqual(['Alice']);
  alice.wire.down = null;
  for (const frame of held) alice.wire.deliver(frame);
  await expect.poll(() => alice.online()).toEqual(['Alice', 'Bob']);
  await expect(alice.me).not.toHaveClass(/pending/);
  await expect(alice.page.locator('.profile-edit input')).toHaveValue('Alici');
});

test('a caller has one face, with a fresh name from another room, while the call’s room reconnects', async ({ crowd }) => {
  const rooms = [crowd.room, { secret: newSecret(), name: 'Other' }];
  const alice = await crowd.open('Alice', { rooms });
  const bob = await crowd.open('Bob', { rooms });
  await bob.join();
  await expect.poll(() => alice.inCall()).toEqual(['Bob']);
  await alice.wire.cut();
  await expect(alice.away).toBeVisible();
  // Only Room has a participant. Keep its old snapshot on Alice's page while Other gets updates.
  alice.wire.down = (frame) => frame.includes('"t":"presence"') && frame.includes('"role":"participant"') ? null : frame;
  alice.wire.restore();
  await alice.connected();
  await expect.poll(() => alice.online()).toEqual(['Alice', 'Bob']);
  await expect(alice.selectedRoom).toHaveClass(/frozen/);
  await bob.me.locator('button.avatar').click();
  await bob.page.locator('.profile button.edit').click();
  await bob.page.locator('.profile-edit input').fill('Bobby');
  await bob.page.locator('.profile-edit button.on').click();
  await expect.poll(() => alice.online()).toEqual(['Alice', 'Bobby']);
});
