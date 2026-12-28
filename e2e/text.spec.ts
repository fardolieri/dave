import { createHash } from 'node:crypto';
import { expect, newSecret, test, openRoomMenu } from './fixtures';
import { roomIdOf } from '../src/core/rooms';

// Text chat as it works today (server relay, history per browser, and what the server keeps for those away: ADR 0009). These tests pin the behaviour friends see, so they
// must keep passing through any change to the transport underneath.

test('a text reaches everyone in the room, once, with the sender name', async ({ crowd }) => {
  const alice = await crowd.open('Alice');
  const bob = await crowd.open('Bob');
  const carol = await crowd.open('Carol');
  await alice.say('hello from alice');
  for (const f of [alice, bob, carol]) await expect.poll(() => f.chat()).toEqual([{ from: 'Alice', text: 'hello from alice' }]);
});

test('texts in a row from one writer go under one name', async ({ crowd }) => {
  const alice = await crowd.open('Alice');
  const bob = await crowd.open('Bob');
  await alice.say('one');
  await alice.say('two');
  await expect.poll(() => bob.chatTexts()).toEqual(['one', 'two']);
  await bob.say('three');
  await alice.say('four');
  await expect.poll(() => bob.chatTexts()).toEqual(['one', 'two', 'three', 'four']);
  await expect(bob.page.locator('.chat-log .msg-from')).toHaveCount(3); // Alice, Bob, Alice
  expect(await bob.chat()).toEqual([
    { from: 'Alice', text: 'one' }, { from: 'Alice', text: 'two' }, { from: 'Bob', text: 'three' }, { from: 'Alice', text: 'four' },
  ]);
});

test('everyone sees the same order, even for texts sent at the same moment', async ({ crowd }) => {
  const alice = await crowd.open('Alice');
  const bob = await crowd.open('Bob');
  await Promise.all([
    (async () => { for (let i = 1; i <= 5; i++) await alice.say(`a${i}`); })(),
    (async () => { for (let i = 1; i <= 5; i++) await bob.say(`b${i}`); })(),
  ]);
  await expect.poll(async () => (await alice.chatTexts()).length).toBe(10);
  await expect.poll(async () => (await bob.chatTexts()).length).toBe(10);
  expect(await bob.chatTexts()).toEqual(await alice.chatTexts());
  // Each sender's own texts stay in the order they were sent.
  const texts = await alice.chatTexts();
  expect(texts.filter((t) => t.startsWith('a'))).toEqual(['a1', 'a2', 'a3', 'a4', 'a5']);
  expect(texts.filter((t) => t.startsWith('b'))).toEqual(['b1', 'b2', 'b3', 'b4', 'b5']);
});

test('text is plain: markup arrives as text and links are clickable', async ({ crowd }) => {
  const alice = await crowd.open('Alice');
  const bob = await crowd.open('Bob');
  await alice.say('<img src=x onerror="window.pwned=1"> see https://example.com/a?b=c');
  await expect.poll(() => bob.chatTexts()).toEqual(['<img src=x onerror="window.pwned=1"> see https://example.com/a?b=c']);
  await expect(bob.page.locator('.chat-log a[href="https://example.com/a?b=c"]')).toHaveAttribute('rel', /noopener/);
  expect(await bob.page.evaluate(() => (window as unknown as { pwned?: number }).pwned)).toBeUndefined();
});

test('a text is written over several lines in markdown: its markers stay in the composer, the friend sees bold, a quote and code', async ({ crowd }) => {
  const alice = await crowd.open('Alice');
  const bob = await crowd.open('Bob');
  const field = alice.composer;
  const oneLine = (await field.boundingBox())!.height;
  await field.click();
  await field.pressSequentially('> she said **this**');
  // Shift+Enter breaks the line and goes on with the quote; on the quote's empty line it ends the quote instead.
  await field.press('Shift+Enter');
  await expect(field).toHaveValue('> she said **this**\n> ');
  await field.press('Shift+Enter');
  await expect(field).toHaveValue('> she said **this**\n');
  await field.pressSequentially('and I said ');
  // Ctrl+B makes the selection bold, its markers typed around it.
  await field.pressSequentially('no');
  await field.press('Shift+ArrowLeft');
  await field.press('Shift+ArrowLeft');
  await field.press('ControlOrMeta+b');
  await expect(field).toHaveValue('> she said **this**\nand I said **no**');
  await field.press('End');
  await field.pressSequentially(', `twice`');
  // The markers stay, dimmed; what they mark looks as it will.
  const mirror = alice.page.locator('.chat-mirror');
  await expect(mirror).toHaveText('> she said **this**\nand I said **no**, `twice`\u200b');
  await expect(mirror.locator('.md-bold')).toHaveText(['this', 'no']);
  await expect(mirror.locator('.md-quote-marker')).toHaveText(['> ']);
  await expect(mirror.locator('.md-code')).toHaveText(['twice']);
  expect((await field.boundingBox())!.height, 'the field grew to two lines').toBeGreaterThan(oneLine + 10);
  await field.press('Enter');
  await expect(field).toHaveValue('');
  expect((await field.boundingBox())!.height, 'and shrank back to one').toBeLessThan(oneLine + 1);

  await expect.poll(() => bob.chatTexts()).toEqual(['she said this\nand I said no, twice']);
  const text = bob.page.locator('.chat-log .msg-text');
  await expect(text.locator('blockquote')).toHaveText('she said this');
  await expect(text.locator('strong')).toHaveText(['this', 'no']);
  await expect(text.locator('code')).toHaveText('twice');
});

test('the composer grows with its text up to half the screen, then scrolls, its markdown scrolling with it', async ({ crowd }) => {
  const alice = await crowd.open('Alice');
  const field = alice.composer;
  await field.fill(Array.from({ length: 60 }, (_, i) => `line **${i + 1}**`).join('\n'));
  await expect.poll(async () => (await field.boundingBox())!.height).toBeGreaterThan(300);
  const box = await alice.page.evaluate(() => {
    const t = document.querySelector<HTMLTextAreaElement>('.chat-field > textarea')!, m = document.querySelector<HTMLElement>('.chat-mirror')!;
    t.scrollTop = t.scrollHeight;
    t.dispatchEvent(new Event('scroll'));
    return { height: t.offsetHeight, half: innerHeight / 2, scrolls: t.scrollHeight > t.clientHeight, field: t.scrollTop, mirror: m.scrollTop, mirrorHeight: m.offsetHeight };
  });
  expect(box.height).toBeLessThanOrEqual(box.half + 1);
  expect(box.scrolls).toBe(true);
  expect(box.mirrorHeight).toBe(box.height);
  await expect.poll(() => alice.page.evaluate(() => document.querySelector('.chat-mirror')!.scrollTop)).toBe(box.field);
});

// Nov 2026, the owner on a phone, PR 120's preview: with the composer at its tallest, a line break typed at the end did
// not scroll the new line into view, until the next character did.
test('regression: a line break typed at the end of a composer at its tallest scrolls the new line into view', async ({ crowd }) => {
  const alice = await crowd.open('Alice');
  const field = alice.composer;
  await field.fill(Array.from({ length: 40 }, (_, i) => `line ${i + 1}`).join('\n'));
  await field.press('ControlOrMeta+End');
  await field.press('Shift+Enter');
  await expect(field).toHaveValue(/line 40\n$/);
  const atBottom = () => alice.page.evaluate(() => {
    const t = document.querySelector<HTMLTextAreaElement>('.chat-field > textarea')!, m = document.querySelector<HTMLElement>('.chat-mirror')!;
    return { field: t.scrollHeight - t.clientHeight - t.scrollTop <= 1, mirror: m.scrollTop === t.scrollTop };
  });
  await expect.poll(atBottom, { message: 'the empty last line in view, in the field and its mirror' }).toEqual({ field: true, mirror: true });
});

// Nov 2026, the owner on a phone, PR 120's preview: the empty composer was two lines tall. It had grown to the longer
// placeholder it showed while connecting, which wraps at phone width. A placeholder does not size the field: one line.
test('regression: the empty composer is one line tall at phone width, whatever its placeholder says', async ({ crowd }) => {
  const alice = await crowd.open('Alice', { viewport: { width: 360, height: 740 } });
  const height = async () => (await alice.composer.boundingBox())!.height;
  // As it came up, before anything was typed in it (typing measures it again).
  const loaded = await height();
  // One line as the field measures it, with one line of text in it, to a pixel (a measured height is rounded to one).
  await alice.composer.fill('x');
  const line = await height();
  const oneLine = async () => Math.abs((await height()) - line) <= 1;
  expect(Math.abs(loaded - line), 'one line as it came up, connecting first').toBeLessThanOrEqual(1);
  await alice.composer.fill('');
  await expect.poll(oneLine, { message: 'one line once emptied' }).toBe(true);
  await alice.wire.cut();
  await expect(alice.composer).toHaveAttribute('placeholder', /sent once reconnected/);
  await expect.poll(oneLine, { message: 'one line with the long placeholder' }).toBe(true);
  // The placeholder shows on that line, cut short there if longer: it does not wrap.
  const shown = alice.page.locator('.chat-mirror .md-placeholder');
  await expect(shown).toHaveText(/^Message Room, sent once reconnected$/);
  expect(await shown.evaluate((e) => e.getBoundingClientRect().height), 'on one line').toBeLessThanOrEqual(line);
  alice.wire.restore();
  await alice.connected();
  await expect(shown).toHaveText('Message Room');
  await expect.poll(oneLine, { message: 'one line again' }).toBe(true);
});

test('a long link with no spaces wraps inside the chat at phone width, under a name and as a follow-on line', async ({ crowd }) => {
  // Each line is only as wide as its words (so its time shows over them only), which must still be no wider than the log.
  const alice = await crowd.open('Alice');
  const bob = await crowd.open('Bob', { viewport: { width: 360, height: 740 } });
  const link = `https://example.com/${'a1b2c3d4'.repeat(40)}`;
  await alice.say(link);
  await alice.say(`see ${link}?utm_source=x`);
  await expect.poll(() => bob.chatTexts()).toEqual([link, `see ${link}?utm_source=x`]);
  await expect(bob.page.locator('.chat-log .msg-cont')).toHaveCount(1);
  const wide = await bob.page.evaluate(() => {
    const out: string[] = [];
    const root = document.documentElement;
    if (root.scrollWidth > root.clientWidth) out.push(`page: ${root.scrollWidth} > ${root.clientWidth}`);
    for (const el of document.querySelectorAll('.scroll, .chat-log')) if (el.scrollWidth > el.clientWidth + 1) out.push(`.${el.className}: ${el.scrollWidth} > ${el.clientWidth}`);
    for (const el of document.querySelectorAll('.chat-log .msg-text')) {
      const t = el.getBoundingClientRect(), log = el.closest('.chat-log')!.getBoundingClientRect();
      if (t.right > log.right + 1) out.push(`.msg-text: ${t.right} > ${log.right}`);
    }
    return out;
  });
  expect(wide).toEqual([]);
});

test('regression: on a phone the app is never taller than its page, so the composer is on screen from the start', async ({ crowd }) => {
  // Bug reports, 17 and 22 Oct: the installed app opened scrolled, the composer below the screen, until the keyboard had
  // been out once. Its window stayed 755 px tall throughout, so most likely 100dvh came out taller than the page at launch
  // (inferred, not measured). Chromium here never does that, so the test makes the page shorter than the viewport instead.
  const alice = await crowd.open('Alice', { viewport: { width: 360, height: 755 } });
  await alice.page.addStyleTag({ content: 'html { height: 600px; }' });
  await expect(alice.composer).toBeVisible();
  const sizes = await alice.page.evaluate(() => ({
    page: document.body.getBoundingClientRect().bottom,
    app: document.getElementById('app')!.getBoundingClientRect().bottom,
    composer: document.querySelector('.chat-input')!.getBoundingClientRect().bottom,
  }));
  expect(sizes.app, 'the app ends where the page does').toBeLessThanOrEqual(sizes.page);
  expect(sizes.composer, 'the composer is inside the page').toBeLessThanOrEqual(sizes.page);
});

test('received history survives a reload, and "Clear chat history" empties it', async ({ crowd }) => {
  const alice = await crowd.open('Alice');
  const bob = await crowd.open('Bob');
  // A slow disk, as Firefox's on a busy runner: Bob's history is written well after his lines show (ticket 43).
  await bob.slowStorage(1500);
  await alice.say('one');
  await bob.say('two');
  await expect.poll(() => bob.chatTexts()).toEqual(['one', 'two']);
  // A line shows before it is written to the history; a reload in between loses it (ticket 35 accepts that gap).
  await expect.poll(() => bob.storedTexts()).toEqual(['one', 'two']);
  await bob.page.reload();
  await bob.connected();
  await expect.poll(() => bob.chatTexts()).toEqual(['one', 'two']);

  await openRoomMenu(bob.page);
  await bob.page.getByRole('button', { name: 'Clear chat history' }).click();
  await bob.page.locator('dialog.clear').getByRole('button', { name: 'Clear', exact: true }).click();
  await expect.poll(() => bob.chatTexts()).toEqual([]);
  await bob.page.reload();
  await bob.connected();
  await expect.poll(() => bob.chatTexts()).toEqual([]);
  // Alice's copy is hers alone.
  expect(await alice.chatTexts()).toEqual(['one', 'two']);
});

test('leaving a room forgets its history in this browser: the link brings the room back, from then on', async ({ crowd }) => {
  const other = { secret: newSecret(), name: 'Other' };
  const alice = await crowd.open('Alice');
  const bob = await crowd.open('Bob', { rooms: [crowd.room, other] });
  await alice.say('before');
  await expect.poll(() => bob.chatTexts()).toEqual(['before']);
  // Written first, so that the empty history waited for below is the delete's and not the write's still to come.
  await expect.poll(() => bob.storedTexts()).toEqual(['before']);
  bob.page.once('dialog', (d) => void d.accept());
  await openRoomMenu(bob.page);
  await bob.page.getByRole('button', { name: `Forget ${crowd.room.name}` }).click();
  await expect(bob.page.locator('button.room-name', { hasText: crowd.room.name })).toHaveCount(0);
  // The room goes from the list at once, its history a moment later; the room the link brings back loads its history
  // without waiting for that delete (ticket 43).
  await expect.poll(() => bob.storedTexts()).toEqual([]);
  await bob.page.goto(`/#${crowd.room.secret}/${encodeURIComponent(crowd.room.name)}`);
  await bob.connected();
  await expect(bob.selectedRoom.locator('.room-title')).toHaveText(crowd.room.name);
  // Joined again: what the server keeps from before (ADR 0009) is not brought back; a live line is.
  await alice.say('after');
  await expect.poll(() => bob.chatTexts()).toEqual(['after']);
  await bob.page.reload();
  await bob.connected();
  await expect.poll(() => bob.chatTexts()).toEqual(['after']);
});

test('ADR 0009: Clear with "Also delete my messages from the server" takes all I wrote in the room off it, files too; friends keep theirs', async ({ crowd }) => {
  const alice = await crowd.open('Alice');
  const bob = await crowd.open('Bob');
  await alice.say('mine');
  await bob.say('his');
  await alice.attach({ name: 'notes.zip', mimeType: 'application/zip', buffer: Buffer.from('zip') });
  await expect.poll(() => bob.storedTexts()).toEqual(['mine', 'his', 'notes.zip']);
  // The file's piece is kept on the server, under its tag (ADR 0009), not its hash.
  await expect.poll(() => alice.wire.frames<{ ok: boolean }>('down', 'kept').filter((f) => f.ok).length).toBe(1);
  await openRoomMenu(alice.page);
  await alice.page.getByRole('button', { name: 'Clear chat history' }).click();
  const dialog = alice.page.locator('dialog.clear');
  await expect(dialog).toBeVisible();
  await dialog.getByLabel('Also delete my messages from the server').check();
  await dialog.getByRole('button', { name: 'Clear', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect.poll(() => alice.wire.frames<{ done: boolean }>('down', 'forgot').map((f) => f.done)).toEqual([true]);
  await expect.poll(() => alice.chatTexts()).toEqual([]);
  // Bob's copy is his.
  expect(await bob.storedTexts()).toEqual(['mine', 'his', 'notes.zip']);
  // A browser that holds the room from before starts were kept, and nothing of it: the server has only Bob's text.
  const carol = await crowd.open('Carol');
  await expect.poll(() => carol.storedTexts()).toEqual(['his']);
  // What Alice writes after it stays.
  await alice.say('after');
  await expect.poll(() => carol.storedTexts()).toEqual(['his', 'after']);
  await alice.page.reload();
  await alice.connected();
  await expect.poll(() => alice.chatTexts()).toEqual(['after']);
  expect(alice.wire.frames('up', 'forget'), 'asked once: the server said all of it was gone').toHaveLength(1);
});

test('ADR 0009: a delete from the server asked while away goes once back, and what waited to go never goes', async ({ crowd }) => {
  const alice = await crowd.open('Alice');
  const bob = await crowd.open('Bob');
  await alice.say('mine');
  await bob.say('his');
  await expect.poll(() => bob.storedTexts()).toEqual(['mine', 'his']);
  await alice.wire.cut();
  const sealedBefore = alice.wire.frames('up', 'sealed').length;
  await expect(alice.banner).toContainText(/Reconnecting|Server unavailable/);
  await alice.composer.fill('written while away');
  await alice.composer.press('Enter');
  await expect.poll(() => alice.pendingTexts()).toEqual(['written while away']);
  await openRoomMenu(alice.page);
  await alice.page.getByRole('button', { name: 'Clear chat history' }).click();
  const dialog = alice.page.locator('dialog.clear');
  await dialog.getByLabel('Also delete my messages from the server').check();
  await dialog.getByRole('button', { name: 'Clear', exact: true }).click();
  await expect.poll(() => alice.pendingTexts()).toEqual([]);
  // Asked over a reload too: the ask is kept until the server says it is done.
  await alice.page.reload();
  alice.wire.restore();
  await alice.connected();
  await expect.poll(() => alice.wire.frames<{ done: boolean }>('down', 'forgot').map((f) => f.done)).toEqual([true]);
  expect(alice.wire.frames('up', 'sealed').length, 'the text that waited never went').toBe(sealedBefore);
  const carol = await crowd.open('Carol');
  await expect.poll(() => carol.storedTexts()).toEqual(['his']);
  expect(await bob.chatTexts()).toEqual(['mine', 'his']);
});

test('ADR 0009: a friend who joins by the link reads nothing from before, and everything from then on, missed texts too', async ({ crowd }) => {
  const other = { secret: newSecret(), name: 'Other' };
  const alice = await crowd.open('Alice');
  await alice.say('before you came');
  await expect.poll(() => alice.storedTexts()).toEqual(['before you came']);
  const bob = await crowd.open('Bob', { rooms: [other] });
  // His first answer from the server is lost on the way: where his history starts must not hang on it.
  bob.wire.down = (frame) => (frame.includes('"t":"history"') ? null : frame);
  await bob.page.goto(`/#${crowd.room.secret}/${encodeURIComponent(crowd.room.name)}`);
  await bob.connected();
  await expect(bob.selectedRoom.locator('.room-title')).toHaveText(crowd.room.name);
  // His history starts at his welcome, by the Room's clock, and his sync asks from there.
  const from = () => bob.page.evaluate(() => Object.values(JSON.parse(localStorage.getItem('dave.historyFrom') ?? '{}') as Record<string, number>));
  await expect.poll(from).toHaveLength(1);
  const [start] = await from();
  expect(bob.wire.frames<{ at: number }>('down', 'welcome').map((f) => f.at)).toContain(start);
  await expect.poll(() => bob.wire.frames<{ since: number }>('up', 'sync').map((f) => f.since)).toContain(start);
  await alice.say('after');
  await expect.poll(() => bob.chatTexts()).toEqual(['after']);
  // Away, then back: the server brings what he missed since he came, still nothing from before.
  await bob.wire.cut();
  await alice.say('while you were out');
  bob.wire.down = null;
  bob.wire.restore();
  await bob.connected();
  await expect.poll(() => bob.chatTexts()).toEqual(['after', 'while you were out']);
  await expect.poll(() => bob.storedTexts()).toEqual(['after', 'while you were out']);
});

// Nov 2026, review of #126: until a sync was answered in full, the next one asked from the newest line on screen, and a
// text that came live moved it. A first answer lost (the day's share used up, a socket dropped) and a live text after
// it, and what the server kept before that text was never asked for again (more than SYNC_OVERLAP_MS before it).
test('regression: a live text before the first sync is answered does not move where the next sync asks from', async ({ crowd }) => {
  const alice = await crowd.open('Alice');
  // Bob's room as held before starts were kept (the fixture seeds it so): nothing held, no start, asked from 0.
  const bob = await crowd.open('Bob', { connect: false });
  bob.wire.down = (frame) => (frame.includes('"t":"history"') ? null : frame);
  await bob.open();
  // This room's syncs only: Bob's room of two with Alice (ADR 0011) syncs on a socket of its own (ticket 77).
  const room = await roomIdOf(crowd.room.secret);
  const sinces = () => bob.wire.frames<{ since: number }>('up', 'sync', room).map((s) => s.since);
  await expect.poll(() => sinces().length).toBeGreaterThan(0);
  expect(sinces(), 'the first asks from the start of the window').toEqual(sinces().map(() => 0));
  await alice.say('live');
  await expect.poll(() => bob.chatTexts()).toEqual(['live']);
  const asked = sinces().length;
  // Answers are let through only once the sockets are gone: one still on its way would otherwise come in full, and the
  // next sync rightly ask from after it (ticket 77).
  await bob.wire.cut();
  bob.wire.down = null;
  bob.wire.restore();
  await bob.connected();
  await expect.poll(() => sinces().length).toBeGreaterThan(asked);
  expect(sinces().slice(asked), 'asked again from where the first asked, not from the live text').toEqual(sinces().slice(asked).map(() => 0));
});

test('ADR 0009: a friend away, or a browser that held the room before starts were kept, gets the texts and files sent meanwhile from the server, in order, counted unread without a chime', async ({ crowd }) => {
  const other = { secret: newSecret(), name: 'Other' };
  const alice = await crowd.open('Alice');
  await alice.say('before anyone came');
  await alice.attach({ name: 'notes.zip', mimeType: 'application/zip', buffer: Buffer.from('zip') });
  await alice.say('after the file');
  // Bob's browser holds the room from before starts were kept, and nothing of it: the server brings all it keeps, nothing
  // unread, as he had nothing of it yet.
  const bob = await crowd.open('Bob', { rooms: [crowd.room, other] });
  await expect.poll(() => bob.page.locator('.chat-log .att-card .att-name').allTextContents()).toEqual(['notes.zip']);
  await expect.poll(() => bob.storedTexts()).toEqual(['before anyone came', 'notes.zip', 'after the file']);
  // Away: his socket is down while Alice writes, and his room is not on screen.
  await bob.selectRoom('Other');
  const unread = bob.page.locator('button.room-name', { hasText: crowd.room.name }).locator('.unread');
  await expect(unread).toHaveCount(0);
  await bob.wire.cut();
  await alice.say('while you were out');
  await alice.say('and this');
  const cues = await bob.cues();
  bob.wire.restore();
  await bob.connected();
  await expect(unread).toHaveText('2');
  expect(await bob.cues(), 'texts the server brought do not chime').toBe(cues);
  await bob.selectRoom(crowd.room.name);
  // In order by the Room's clock, each once, over a reload too.
  await expect.poll(() => bob.storedTexts()).toEqual(['before anyone came', 'notes.zip', 'after the file', 'while you were out', 'and this']);
  await bob.page.reload();
  await bob.connected();
  await alice.say('live again');
  await expect.poll(() => bob.storedTexts()).toEqual(['before anyone came', 'notes.zip', 'after the file', 'while you were out', 'and this', 'live again']);
  await expect(bob.page.locator('.chat-log .att-card .att-name')).toHaveText(['notes.zip']);
});

test('regression: texts the server brought after a night away, counted unread, are on screen when the room opens, not folded as older', async ({ crowd }) => {
  const other = { secret: newSecret(), name: 'Other' };
  const alice = await crowd.open('Alice');
  const bob = await crowd.open('Bob', { rooms: [crowd.room, other] });
  await alice.say('yesterday evening');
  await expect.poll(() => bob.storedTexts()).toEqual(['yesterday evening']);
  // Bob's own copy, as if it had come in 30 h ago; the reload reads it back as such.
  await bob.ageStoredTexts(30);
  await bob.page.reload();
  await bob.connected();
  await bob.selectRoom('Other');
  // Away overnight: his socket is down while Alice writes. The server's copies are seconds old, not 19 h.
  await bob.wire.cut();
  await alice.say('while you were out');
  await alice.say('and this');
  const aged = bob.ageKeptTexts(19);
  bob.wire.restore();
  await bob.connected();
  const unread = bob.page.locator('button.room-name', { hasText: crowd.room.name }).locator('.unread');
  await expect(unread).toHaveText('2');
  // He opens the room the badge points at: the two texts it counted are there to read, without unfolding anything.
  await bob.selectRoom(crowd.room.name);
  await expect.poll(() => bob.storedTexts()).toEqual(['yesterday evening', 'while you were out', 'and this']);
  expect(aged.size, 'both texts came 19 h old').toBe(2);
  // The line he read the day before stays folded, as before.
  await expect.poll(() => bob.chatTexts(), { message: 'the texts counted unread show when the room opens' }).toEqual(['while you were out', 'and this']);
  await expect(bob.page.locator('.chat-older')).toHaveText('Show older messages');
  // Read now: the next time the room comes on screen they are folded like any others of their age.
  await bob.selectRoom('Other');
  await bob.selectRoom(crowd.room.name);
  await expect(bob.page.locator('.chat-older')).toHaveText('Show older messages');
  await expect(bob.page.locator('.chat:not(.private) .chat-log .msg:not(.msg-sys)')).toHaveCount(0);
});

test('regression: texts the server brings into the room the page opens on, written the evening before, show there', async ({ crowd }) => {
  const alice = await crowd.open('Alice');
  const bob = await crowd.open('Bob');
  await alice.say('yesterday evening');
  await expect.poll(() => bob.storedTexts()).toEqual(['yesterday evening']);
  await bob.ageStoredTexts(30);
  // His browser is closed overnight while Alice writes; the next afternoon it opens on the room, which is read at once.
  await bob.wire.cut();
  await alice.say('while you were out');
  await alice.say('and this');
  const aged = bob.ageKeptTexts(19);
  await bob.page.reload();
  bob.wire.restore();
  await bob.connected();
  await expect.poll(() => bob.storedTexts()).toEqual(['yesterday evening', 'while you were out', 'and this']);
  expect(aged.size, 'both texts came 19 h old').toBe(2);
  await expect.poll(() => bob.chatTexts(), { message: 'the texts the server brought show in the room on screen' }).toEqual(['while you were out', 'and this']);
  await expect(bob.page.locator('.chat-older')).toHaveText('Show older messages');
});

test('regression: a badge kept over a reload leads to its texts, a day after they were written', async ({ crowd }) => {
  const other = { secret: newSecret(), name: 'Other' };
  const alice = await crowd.open('Alice');
  const bob = await crowd.open('Bob', { rooms: [crowd.room, other] });
  await bob.selectRoom('Other');
  await alice.say('last evening');
  await alice.say('good night');
  const unread = bob.page.locator('button.room-name', { hasText: crowd.room.name }).locator('.unread');
  await expect(unread).toHaveText('2');
  await expect.poll(() => bob.storedTexts()).toEqual(['last evening', 'good night']);
  // The next afternoon, in a browser closed meanwhile: the count is all it kept of what was new.
  await bob.ageStoredTexts(19);
  await bob.page.reload();
  await bob.connected();
  await expect(unread).toHaveText('2');
  await bob.selectRoom(crowd.room.name);
  await expect.poll(() => bob.chatTexts(), { message: 'the texts the kept badge counted show when the room opens' }).toEqual(['last evening', 'good night']);
});

test('ADR 0009: an answer from the server that stops short is asked on from where it stopped, with nothing lost between', async ({ crowd }) => {
  const alice = await crowd.open('Alice');
  const bob = await crowd.open('Bob');
  await alice.say('first');
  await expect.poll(() => bob.chatTexts()).toEqual(['first']);
  await bob.wire.cut();
  await alice.say('one');
  await alice.say('two');
  await alice.say('three');
  // Bob's next answer stops after its first entry, as one past SYNC_MAX does: "more", up to that entry's time.
  let cutAt: number | null = null;
  bob.wire.down = (frame) => {
    if (cutAt !== null || !frame.includes('"t":"history"') || !frame.includes('"last":true')) return frame;
    const h = JSON.parse(frame) as { entries: Array<{ at: number }>; upTo: number };
    const missed = h.entries.filter((e) => e.at > 0);
    if (missed.length < 3) return frame;
    cutAt = missed[0]!.at;
    return JSON.stringify({ ...h, entries: h.entries.filter((e) => e.at <= cutAt!), upTo: cutAt, more: true });
  };
  bob.wire.restore();
  await bob.connected();
  await expect.poll(() => cutAt).not.toBeNull();
  // Asked on from just before where it stopped, once the Room takes another sync, and so everything comes, in order.
  await expect.poll(() => bob.wire.frames<{ since: number }>('up', 'sync').map((f) => f.since), { timeout: 30_000 }).toContainEqual(cutAt! - 1);
  await expect.poll(() => bob.chatTexts()).toEqual(['first', 'one', 'two', 'three']);
  await expect.poll(() => bob.storedTexts()).toEqual(['first', 'one', 'two', 'three']);
});

test('ADR 0009, 0010: a new device shows a writer who has gone by the name the server kept, sealed, with the text', async ({ crowd }) => {
  const alice = await crowd.open('Alice');
  await alice.say('left for you');
  await expect.poll(() => alice.storedTexts()).toEqual(['left for you']);
  await alice.page.close();
  // Bob never met Alice: no presence, no address book. Only the entry's tag can say who wrote it.
  const bob = await crowd.open('Bob');
  await expect.poll(() => bob.chat()).toEqual([{ from: 'Alice', text: 'left for you' }]);
});

test('ADR 0009: an answer from the server lost on the way is asked again on the next connect, though live texts came meanwhile', async ({ crowd }) => {
  const alice = await crowd.open('Alice');
  const bob = await crowd.open('Bob');
  await alice.say('first');
  await expect.poll(() => bob.chatTexts()).toEqual(['first']);
  await bob.wire.cut();
  await alice.say('missed');
  // Bob's next socket loses what the server kept; a live text comes on it all the same.
  bob.wire.down = (frame) => (frame.includes('"t":"history"') ? null : frame);
  bob.wire.restore();
  await bob.connected();
  await expect.poll(() => bob.wire.frames('up', 'sync').length).toBeGreaterThanOrEqual(2);
  await alice.say('live');
  await expect.poll(() => bob.chatTexts()).toEqual(['first', 'live']);
  // The next socket's sync asks from before what was lost, not from the live text.
  bob.wire.down = null;
  await bob.wire.cut();
  bob.wire.restore();
  await bob.connected();
  await expect.poll(() => bob.chatTexts()).toEqual(['first', 'missed', 'live']);
  await expect.poll(() => bob.storedTexts()).toEqual(['first', 'missed', 'live']);
});

test('ADR 0009: texts older than four weeks go from this browser too, as from the server', async ({ crowd }) => {
  const alice = await crowd.open('Alice');
  const bob = await crowd.open('Bob');
  await alice.say('a month ago');
  await alice.say('last week');
  await expect.poll(() => bob.storedTexts()).toEqual(['a month ago', 'last week']);
  // Bob's own copy, as if the first had come 29 days ago and the second 7.
  await bob.page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => { const r = indexedDB.open('dave'); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
    const store = () => db.transaction('kv', 'readwrite').objectStore('kv');
    const keys = await new Promise<IDBValidKey[]>((resolve) => { const r = store().getAllKeys(); r.onsuccess = () => resolve(r.result); });
    for (const key of keys.filter((k) => String(k).startsWith('history:'))) {
      const list = await new Promise<Array<{ text: string; at: number }>>((resolve) => { const r = store().get(key); r.onsuccess = () => resolve(r.result); });
      const aged = list.map((m) => ({ ...m, at: Date.now() - (m.text === 'a month ago' ? 29 : 7) * 24 * 3600_000 }));
      await new Promise((resolve) => { const tx = db.transaction('kv', 'readwrite'); tx.objectStore('kv').put(aged, key); tx.oncomplete = resolve; });
    }
    db.close();
  });
  // The server's copies are minutes old, not a month: its answer, which would bring them again, is kept from Bob here.
  bob.wire.down = (frame) => (frame.includes('"t":"history"') ? null : frame);
  await bob.page.reload();
  await bob.connected();
  await bob.page.locator('.chat-older').click();
  await expect.poll(() => bob.chatTexts()).toEqual(['last week']);
  // The next write leaves it out for good.
  await alice.say('today');
  await expect.poll(() => bob.storedTexts()).toEqual(['last week', 'today']);
});

test('texts from more than 18 h before the room came on screen wait behind a button, folded again each time it does', async ({ crowd }) => {
  const other = { secret: newSecret(), name: 'Other' };
  const alice = await crowd.open('Alice');
  const bob = await crowd.open('Bob', { rooms: [crowd.room, other] });
  await alice.say('yesterday one');
  await alice.say('yesterday two');
  await alice.say('this morning');
  await expect.poll(() => bob.chatTexts()).toEqual(['yesterday one', 'yesterday two', 'this morning']);
  // Written, not only shown (ticket 43): a write landing between the read and the put below was overwritten by two aged
  // lines, and "this morning" was gone after the reload (Firefox, 2026-10-17).
  await expect.poll(() => bob.storedTexts()).toEqual(['yesterday one', 'yesterday two', 'this morning']);
  // Bob's own copy, as if the first two had come in 19 h ago and the third 17 h ago.
  await bob.page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => { const r = indexedDB.open('dave'); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
    const store = () => db.transaction('kv', 'readwrite').objectStore('kv');
    const keys = await new Promise<IDBValidKey[]>((resolve) => { const r = store().getAllKeys(); r.onsuccess = () => resolve(r.result); });
    for (const key of keys.filter((k) => String(k).startsWith('history:'))) {
      const list = await new Promise<Array<{ text: string; at: number }>>((resolve) => { const r = store().get(key); r.onsuccess = () => resolve(r.result); });
      const aged = list.map((m) => ({ ...m, at: Date.now() - (m.text.startsWith('yesterday') ? 19 : 17) * 3600_000 }));
      await new Promise((resolve) => { const tx = db.transaction('kv', 'readwrite'); tx.objectStore('kv').put(aged, key); tx.oncomplete = resolve; });
    }
    db.close();
  });
  await bob.page.reload();
  await bob.connected();
  const older = bob.page.locator('.chat-older');
  await expect(older).toHaveText('Show older messages');
  await expect.poll(() => bob.chat()).toEqual([{ from: 'Alice', text: 'this morning' }]); // the first line shown has its name
  await alice.say('now');
  await expect.poll(() => bob.chatTexts()).toEqual(['this morning', 'now']);

  await older.click();
  await expect(older).toHaveCount(0);
  expect(await bob.chatTexts()).toEqual(['yesterday one', 'yesterday two', 'this morning', 'now']);

  await bob.selectRoom('Other');
  await bob.selectRoom(crowd.room.name);
  await expect(older).toHaveText('Show older messages');
  expect(await bob.chatTexts()).toEqual(['this morning', 'now']);
});

test('a text in a room not on screen counts as unread and chimes; own texts never chime', async ({ crowd }) => {
  const other = { secret: newSecret(), name: 'Other' };
  // Alice's open waits for the room on screen only. Her way into Other is slow here: her answer to its challenge goes out
  // 6 s late (well inside the server's 10 s). Preview run of PR #44, Firefox: her socket there was let in 0.3 s after
  // Bob's "psst" had gone round, so it never reached her (ticket 49). Told apart by the room's verifier, which a first
  // answer carries (`authKeyOf` in core/rooms.ts).
  const otherKey = createHash('sha256').update(`dave/auth-key\n${other.secret}`).digest('base64url');
  const alice = await crowd.open('Alice', { rooms: [crowd.room, other], connect: false });
  alice.wire.up = (frame, pass) => { if (!frame.includes(otherKey)) return frame; setTimeout(() => pass(frame), 6000); return null; };
  await alice.open();
  const bob = await crowd.open('Bob', { rooms: [other] });
  // A text goes to those in the room as it is sent; the server keeps none for later.
  await expect.poll(() => bob.online(), { message: 'Alice is in Other too' }).toContain('Alice');
  const cuesBefore = await alice.cues();
  await bob.say('psst');
  const unread = alice.page.locator('button.room-name', { hasText: 'Other' }).locator('.unread');
  await expect(unread).toHaveText('1');
  if (cuesBefore >= 0) await expect.poll(() => alice.cues()).toBe(cuesBefore + 1);
  await alice.selectRoom('Other');
  await expect(unread).toHaveCount(0);
  expect(await alice.chatTexts()).toEqual(['psst']);
  const bobCues = await bob.cues();
  await bob.say('mine');
  await expect.poll(() => alice.chatTexts()).toEqual(['psst', 'mine']);
  if (bobCues >= 0) expect(await bob.cues()).toBe(bobCues);
});

// Oct 2026, ticket 53: the composer was disabled while the app reconnected, and a text written in that second stayed in
// the box, or was lost with the Enter pressed just as the socket dropped. It is queued now, as the owner decided (ticket 10).
test('regression: a text written while the server is unreachable waits, shown as such, and goes out once when it is back', async ({ crowd }) => {
  const alice = await crowd.open('Alice');
  const bob = await crowd.open('Bob');
  await alice.wire.cut();
  await expect(alice.banner).toContainText(/Reconnecting|Server unavailable/);
  await expect(alice.composer).toBeEnabled();
  await alice.composer.fill('written while away');
  await alice.composer.press('Enter');
  await expect(alice.composer).toHaveValue('');
  await expect.poll(() => alice.pendingTexts()).toEqual(['written while away']);
  expect(alice.wire.frames('up', 'sealed')).toEqual([]);
  alice.wire.restore();
  await alice.connected();
  await expect.poll(() => bob.chatTexts()).toEqual(['written while away']);
  await expect.poll(() => alice.chatTexts()).toEqual(['written while away']);
  expect(await alice.pendingTexts()).toEqual([]);
  await alice.say('back');
  await expect.poll(() => bob.chatTexts()).toEqual(['written while away', 'back']);
  expect(await alice.chatTexts()).toEqual(['written while away', 'back']);
});

// Oct 2026 (review of ticket 53): a text not yet back from the Room was kept in memory only, and a reload lost it for good.
test('regression: a text not yet back from the Room survives a reload, shows once as waiting, and goes out with its id', async ({ crowd }) => {
  const alice = await crowd.open('Alice');
  const bob = await crowd.open('Bob');
  // The socket is dying: Alice's text leaves her browser and never reaches the Room, and she reloads.
  alice.wire.up = (frame) => (frame.includes('"t":"sealed"') ? null : frame);
  await alice.composer.fill('kept over the reload');
  await alice.composer.press('Enter');
  await expect.poll(() => alice.wire.frames('up', 'sealed').length).toBe(1);
  const id = alice.wire.frames<{ id?: string }>('up', 'sealed')[0]?.id;
  expect(id).toBeTruthy();
  await alice.page.reload();
  await alice.connected();
  await expect.poll(() => alice.wire.frames<{ id?: string }>('up', 'sealed').map((m) => m.id), 'sent again after the welcome, with its id').toEqual([id, id]);
  await expect.poll(() => alice.pendingTexts()).toEqual(['kept over the reload']);
  expect(await alice.chatTexts()).toEqual([]);
  // The next socket gets it through.
  alice.wire.up = null;
  await alice.wire.cut();
  alice.wire.restore();
  await alice.connected();
  await expect.poll(() => bob.chatTexts()).toEqual(['kept over the reload']);
  await expect.poll(() => alice.chatTexts()).toEqual(['kept over the reload']);
  expect(await alice.pendingTexts()).toEqual([]);
  // Once through, it is forgotten: a further reload does not send it again.
  await alice.page.reload();
  await alice.connected();
  await alice.say('after');
  await expect.poll(() => bob.chatTexts()).toEqual(['kept over the reload', 'after']);
  expect(alice.wire.frames<{ id?: string }>('up', 'sealed').filter((m) => m.id === id)).toHaveLength(3);
  expect(await alice.pendingTexts()).toEqual([]);
});

// Oct 2026, Grumpy Friend review of ticket 10 step 2a: a friend knew the texts he had shown by id in memory only, and his
// history keeps no ids. A text sent again after he reloaded, now likelier since a text waiting survives the writer's
// reload, showed twice, and stayed twice in his history.
test('regression: a text sent again after my reload shows once for a friend who reloaded meanwhile', async ({ crowd }) => {
  const alice = await crowd.open('Alice');
  const bob = await crowd.open('Bob');
  // The Room brings the text to Bob; the copy back to Alice is lost.
  alice.wire.down = (frame) => (frame.includes('"t":"sealed"') ? null : frame);
  await alice.composer.fill('on my way');
  await alice.composer.press('Enter');
  await expect.poll(() => bob.chatTexts()).toEqual(['on my way']);
  await expect.poll(() => bob.storedTexts()).toEqual(['on my way']);
  await bob.page.reload();
  await bob.connected();
  alice.wire.down = null;
  await alice.page.reload(); // the line still waits: it goes out again
  await alice.connected();
  await expect.poll(() => alice.chatTexts()).toEqual(['on my way']);
  await alice.say('after');
  await expect.poll(() => bob.chatTexts()).toContain('after');
  expect(await bob.chatTexts()).toEqual(['on my way', 'after']);
  await expect.poll(() => bob.storedTexts()).toEqual(['on my way', 'after']);
});

// Oct 2026: unread counts are kept over a reload now, so a text the Room brought twice, the second time while my history
// was still being read after a reload, counted twice for good, and showed twice: the check for a text seen before had
// nothing to go on until the history was in.
test('regression: a text sent again while my history is still being read after a reload counts once and shows once', async ({ crowd }) => {
  const other = { secret: newSecret(), name: 'Other' };
  const alice = await crowd.open('Alice', { rooms: [crowd.room, other] });
  const bob = await crowd.open('Bob', { rooms: [other] });
  // The Room brings Bob's text to Alice; the copy back to him is lost, so it waits to go again.
  bob.wire.down = (frame) => (frame.includes('"t":"sealed"') ? null : frame);
  await bob.composer.fill('on my way');
  await bob.composer.press('Enter');
  const unread = alice.page.locator('button.room-name', { hasText: 'Other' }).locator('.unread');
  await expect(unread).toHaveText('1');
  await expect.poll(() => alice.storedTexts()).toContain('on my way');
  // Alice's tab comes back on a slow disk for her rooms' histories alone (client/history.ts reads one with a get of
  // `history:<room id>`): their reads take seconds, her identity and sockets do not wait for them. Registered before the
  // app sets `onsuccess`, so it runs first: the event is held back and handed on later.
  await alice.context.addInitScript(() => {
    const get = IDBObjectStore.prototype.get;
    IDBObjectStore.prototype.get = function (this: IDBObjectStore, key: IDBValidKey | IDBKeyRange) {
      const req = get.call(this, key);
      if (typeof key === 'string' && key.startsWith('history:')) {
        req.addEventListener('success', (e) => { e.stopImmediatePropagation(); setTimeout(() => req.dispatchEvent(new Event('success')), 6000); }, { once: true });
      }
      return req;
    };
  });
  // Her rooms' welcomes, under her identity: not her room of two's with Bob (ADR 0011), under a key of its own.
  const aliceIs = alice.wire.frames<{ you: { publicKey: string } }>('down', 'welcome')[0]!.you.publicKey;
  const roomWelcomes = () => alice.wire.frames<{ you: { publicKey: string } }>('down', 'welcome').filter((w) => w.you.publicKey === aliceIs).length;
  const welcomes = roomWelcomes();
  await alice.page.reload();
  await expect.poll(roomWelcomes, { timeout: 20_000 }).toBe(welcomes + 2);
  // Bob's next socket sends the text again, while Alice's history is still being read.
  bob.wire.down = null;
  await bob.wire.cut();
  bob.wire.restore();
  await bob.connected();
  await bob.say('after');
  await expect.poll(() => alice.storedTexts(), { timeout: 20_000 }).toContain('after'); // its write reads the history first
  await expect(unread).toHaveText('2');
  await alice.selectRoom('Other');
  await expect.poll(() => alice.chatTexts()).toEqual(['on my way', 'after']);
});

// Oct 2026, ticket 51: the network drops a socket now and then (1006, the Room none the wiser), and a text written into it
// was gone: never shown to anyone, the sender's own included, and nothing said.
test('regression: a text lost with its socket is sent again on the next one', async ({ crowd }) => {
  const alice = await crowd.open('Alice');
  const bob = await crowd.open('Bob');
  // The socket is dying: Alice's text leaves her browser and never reaches the Room.
  alice.wire.up = (frame) => (frame.includes('"t":"sealed"') ? null : frame);
  await alice.composer.fill('lost on the way');
  await alice.composer.press('Enter');
  await expect.poll(() => alice.wire.frames('up', 'sealed').length).toBe(1);
  alice.wire.up = null;
  await alice.wire.cut();
  alice.wire.restore();
  await alice.connected();
  await expect.poll(() => bob.chatTexts()).toEqual(['lost on the way']);
  await expect.poll(() => alice.chatTexts()).toEqual(['lost on the way']);
});

test('regression: a text that reached the Room before its socket was lost shows once, for the others too', async ({ crowd }) => {
  const alice = await crowd.open('Alice');
  const bob = await crowd.open('Bob');
  // The Room relays Alice's text, and the socket dies before it comes back to her.
  alice.wire.down = (frame) => (frame.includes('"t":"sealed"') ? null : frame);
  await alice.composer.fill('half way');
  await alice.composer.press('Enter');
  await expect.poll(() => bob.chatTexts()).toEqual(['half way']);
  alice.wire.down = null;
  await alice.wire.cut();
  alice.wire.restore();
  await alice.connected();
  await expect.poll(() => alice.chatTexts()).toEqual(['half way']);
  await alice.say('after');
  await expect.poll(() => bob.chatTexts()).toEqual(['half way', 'after']);
  expect(await alice.chatTexts()).toEqual(['half way', 'after']);
});

test('regression: the chat keeps its place when the share strip comes and goes', async ({ crowd }) => {
  // Sep 2026: the strip halving the log hid the newest line; a reader who had scrolled up was snapped to the bottom.
  const alice = await crowd.open('Alice', { engine: 'chromium' });
  const bob = await crowd.open('Bob', { viewport: { width: 1000, height: 420 } });
  await alice.join();
  await bob.join();
  await bob.connectedTo('Alice');
  // Enough to overflow the log even without the strip; one writer's lines sit close together under one name.
  const start = Date.now();
  for (let i = 0; i < 24; i++) await alice.say(`filler line ${i}`);
  // Every line reaches Bob, unless the network dropped his socket meanwhile: what the Room sent into it is gone (ticket 51,
  // the Room keeps none), which is not this test's claim (ticket 53). Once he is back, Alice makes up for the lost lines,
  // each seen by Bob before the next, so none is still on its way when he starts reading.
  await expect.poll(async () => (await bob.chatTexts()).length === 24 || (bob.wire.droppedSince(start) && await bob.isConnected())).toBe(true);
  for (let i = 24; (await bob.chatTexts()).length < 24; i++) {
    await alice.say(`filler line ${i}`);
    await expect.poll(() => bob.chatTexts()).toContain(`filler line ${i}`);
  }
  const log = bob.page.locator('.chat-log');
  const gap = () => log.evaluate((l) => Math.round(l.scrollHeight - l.clientHeight - l.scrollTop));
  await expect.poll(gap).toBeLessThan(8);

  await alice.startShare();
  await expect(bob.tile('Alice')).toBeVisible();
  await expect.poll(gap, { message: 'newest line still in view with the strip' }).toBeLessThan(8);

  await log.evaluate((l) => { l.scrollTop -= 60; });
  const scrolled = await gap();
  expect(scrolled).toBeGreaterThanOrEqual(52);
  await alice.say('arrives while Bob reads older lines');
  await expect(bob.page.locator('.chat-new')).toBeVisible();
  const withNew = await gap();
  expect(withNew).toBeGreaterThan(scrolled); // the reader was not moved: only the distance to the bottom grew

  await alice.stopShare();
  await expect(bob.page.locator('.share')).toHaveCount(0);
  await expect.poll(gap, { message: 'the reader stays in place when the strip goes' }).toBeGreaterThanOrEqual(withNew - 2);
  await bob.page.locator('.chat-new').click();
  await expect.poll(gap).toBeLessThan(8);
  await expect(bob.page.locator('.chat-new')).toHaveCount(0);
});

test('a line in the chat that gets taller by itself moves nobody: the newest line stays in view, and a reader further up keeps their lines in place', async ({ crowd }) => {
  // Ticket 124: nothing told the log of it, so the newest line slipped out of view and the next scroll up was undone.
  const alice = await crowd.open('Alice', { engine: 'chromium' });
  const bob = await crowd.open('Bob', { viewport: { width: 1000, height: 420 } });
  await alice.join();
  await bob.join();
  await bob.connectedTo('Alice');
  await alice.composer.fill(Array.from({ length: 12 }, (_, i) => `first ${i}`).join('\n'));
  await alice.composer.press('Enter');
  await alice.say('second');
  await alice.composer.fill(Array.from({ length: 30 }, (_, i) => `third ${i}`).join('\n'));
  await alice.composer.press('Enter');
  const log = bob.page.locator('.chat-log');
  const gap = () => log.evaluate((l) => Math.round(l.scrollHeight - l.clientHeight - l.scrollTop));
  await expect(log).toContainText('third 29');
  await expect.poll(gap).toBeLessThan(8);
  /** A line that starts with `text` gets taller, as a card does whose title takes one more line. */
  const taller = (text: string) => log.locator('.msg').filter({ hasText: text }).evaluate((row: HTMLElement) => { row.style.paddingBottom = `${parseFloat(row.style.paddingBottom || '0') + 40}px`; });
  const settled = () => bob.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));

  await taller('second');
  await expect.poll(gap, { message: 'the newest line still in view' }).toBeLessThan(8);
  await taller('second');
  await log.evaluate((l) => { l.scrollTop -= 60; });
  await settled();
  expect(await gap(), 'the scroll up is not undone').toBeGreaterThanOrEqual(52);

  // Up at the second line, the first one gets taller above it.
  const second = log.locator('.msg').filter({ hasText: 'second' });
  await second.evaluate((row) => { const l = row.closest('.chat-log')!; l.scrollTop += row.getBoundingClientRect().top - l.getBoundingClientRect().top - 20; });
  await settled();
  const before = (await second.boundingBox())!.y;
  await taller('first');
  await settled();
  expect(Math.abs((await second.boundingBox())!.y - before), 'the line read stays in place').toBeLessThanOrEqual(1);
  await taller('third');
  await settled();
  expect(Math.abs((await second.boundingBox())!.y - before), 'and so with one below it').toBeLessThanOrEqual(1);
});

test('a draft of several lines leaves the newest line in view as it is written, and the next one comes into view', async ({ crowd }) => {
  // The field was measured one line tall for a moment, the log that much taller, and the browser put the log at its end.
  const alice = await crowd.open('Alice', { engine: 'chromium' });
  const bob = await crowd.open('Bob', { viewport: { width: 1000, height: 420 } });
  await alice.join();
  await bob.join();
  await bob.connectedTo('Alice');
  await alice.composer.fill(Array.from({ length: 30 }, (_, i) => `line ${i}`).join('\n'));
  await alice.composer.press('Enter');
  const log = bob.page.locator('.chat-log');
  const gap = () => log.evaluate((l) => Math.round(l.scrollHeight - l.clientHeight - l.scrollTop));
  await expect(log).toContainText('line 29');
  await expect.poll(gap).toBeLessThan(8);
  const settled = () => bob.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await bob.composer.click();
  for (const key of ['a', 'Shift+Enter', 'b', 'Shift+Enter', 'c', 'd', 'e']) {
    await bob.page.keyboard.press(key);
    await settled();
    expect(await gap(), `after ${key}`).toBeLessThan(8);
  }
  await expect(bob.composer).toHaveValue('a\nb\ncde');
  // Lines taken away again, the field is as low as with those left, also with the row of a line being edited over it.
  const tall = async () => (await bob.composer.boundingBox())!.height;
  const three = await tall();
  await bob.composer.fill('a');
  await settled();
  const one = await tall();
  expect(one, 'one line of three').toBeLessThan(three - 20);
  expect(await gap(), 'after the shorter draft').toBeLessThan(8);
  await bob.composer.fill('');
  await bob.say('mine');
  await bob.composer.press('ArrowUp');
  await expect(bob.page.locator('form.chat-input .editing')).toBeVisible();
  await bob.composer.fill('a\nb\nc');
  await settled();
  expect(await tall(), 'three lines in an edit').toBe(three);
  await bob.composer.fill('a');
  await settled();
  expect(await tall(), 'and one').toBe(one);
  await bob.composer.press('Escape');
  await alice.say('the next one');
  await expect(log).toContainText('the next one');
  await expect.poll(gap).toBeLessThan(8);
  await expect(bob.page.locator('.chat-new')).toHaveCount(0);
});

test('a room\'s unread count is kept over a reload, and goes once the room is read', async ({ crowd }) => {
  const other = { secret: newSecret(), name: 'Other' };
  const alice = await crowd.open('Alice', { rooms: [crowd.room, other] });
  const bob = await crowd.open('Bob', { rooms: [other] });
  await expect.poll(() => bob.online(), { message: 'Alice is in Other too' }).toContain('Alice');
  // Reloaded before the text is written here, the history reads empty: the count stays all the same.
  await alice.slowStorage(1500);
  await bob.say('while you were away');
  const unread = alice.page.locator('button.room-name', { hasText: 'Other' }).locator('.unread');
  await expect(unread).toHaveText('1');
  await alice.page.reload(); // a phone dropped the tab in the background
  await alice.connected();
  await expect(unread).toHaveText('1');
  await alice.selectRoom('Other');
  await expect(unread).toHaveCount(0);
  await alice.page.reload();
  await alice.connected();
  await expect(alice.page.locator('button.room-name .unread')).toHaveCount(0);
});
