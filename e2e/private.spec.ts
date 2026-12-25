import { crc32, deflateSync } from 'node:zlib';
import { expect, newSecret, openMenu, test, type Friend } from './fixtures';

/** A real PNG, `width` by `height`, all one colour, so the browser has something to decode. */
function png(width: number, height: number): Buffer {
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc32(body), body.length + 4);
    return out;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 2, 0, 0, 0], 8); // 8 bits per channel, RGB
  const rows = Buffer.alloc(height * (1 + width * 3), 0x80);
  for (let y = 0; y < height; y++) rows[y * (1 + width * 3)] = 0; // filter: none
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]);
}

// Private conversations (ADR 0011): one per friend, apart from every room, each a room of two whose secret only the two
// browsers derive, entered under keys of their own. These pin what each friend sees, what reaches Carol's browser at all,
// and what the server can tell.

/** Opens the private conversation with a friend from their face in the sidebar. */
async function openFromOnline(f: Friend, name: string): Promise<void> {
  await f.settledOnline(name);
  await f.face(name).locator('button.avatar').click();
  await expect(f.page.locator('.private-head')).toContainText(name);
}

/** Opens the conversation with a friend from their row under Direct messages, folded at the bottom of the sidebar, online or not. */
async function openFromList(f: Friend, name: string): Promise<void> {
  const dms = f.page.locator('aside.side details.dms');
  await dms.evaluate((el: HTMLDetailsElement) => { el.open = true; }); // as a click on its summary, minus folding it if the app just unfolded it
  await dms.locator('li', { hasText: name }).locator('button.avatar').click();
  await expect(f.page.locator('.private-head')).toContainText(name);
}

/** The conversation on screen: writer and text, sent ones only, a follow-on line taking the name above. */
async function conversation(f: Friend): Promise<Array<{ from: string; text: string }>> {
  return f.page.locator('.chat.private .msg:not(.msg-sys)').evaluateAll((els) => {
    let from = '';
    return els.flatMap((e) => {
      const own = e.querySelector('.msg-from');
      if (own) from = (own.firstChild?.textContent ?? '').trim();
      return e.classList.contains('msg-pending') ? [] : [{ from, text: (e.querySelector('.msg-text') as HTMLElement | null)?.innerText.trim() ?? '' }];
    });
  });
}

/** The friends under Direct messages with private texts I have not read, as "Name (n)". */
async function threads(f: Friend): Promise<string[]> {
  return f.page.locator('aside.side details.dms li:has(.unread)').evaluateAll((els) => els.map((e) => {
    const name = (e.querySelector('.tname')?.firstChild?.textContent ?? '').trim();
    return `${name} (${e.querySelector('.unread')!.textContent!.trim()})`;
  }));
}

test('a private text reaches only its friend, in a conversation of its own, and an answer goes back the same way', async ({ crowd }) => {
  const alice = await crowd.open('Alice');
  const bob = await crowd.open('Bob');
  const carol = await crowd.open('Carol');
  await openFromOnline(alice, 'Bob');
  await alice.composer.fill('just between us');
  await alice.composer.press('Enter');
  await expect.poll(() => conversation(alice)).toEqual([{ from: 'Alice', text: 'just between us' }]);
  // Bob reads the room; the conversation shows up in his list, unread, and never in the room's chat.
  await expect.poll(() => threads(bob)).toEqual(['Alice (1)']);
  expect(await bob.chatTexts()).toEqual([]);
  await openFromList(bob, 'Alice');
  await expect.poll(() => conversation(bob)).toEqual([{ from: 'Alice', text: 'just between us' }]);
  await expect.poll(() => threads(bob)).toEqual([]);
  await bob.composer.fill('got it');
  await bob.composer.press('Enter');
  await expect.poll(() => conversation(alice)).toEqual([{ from: 'Alice', text: 'just between us' }, { from: 'Bob', text: 'got it' }]);

  // Back to the room: a draft written privately goes with the conversation, so the next Enter cannot send it to the room.
  await expect(alice.page.locator('.private-head').getByRole('button', { name: `Back to ${crowd.room.name}` })).toBeVisible();
  await alice.composer.fill('a draft for Bob only');
  await alice.page.locator('.private-head .chat-back').click();
  await expect(alice.page.locator('.private-head')).toHaveCount(0);
  await expect(alice.composer).toHaveValue('');
  await alice.say('hello everyone');
  await expect.poll(() => carol.chatTexts()).toEqual(['hello everyone']);
  expect(await threads(carol)).toEqual([]);
  await expect(carol.page.locator('aside.side .unread'), 'no unread count anywhere in her sidebar').toHaveCount(0);
  expect(carol.wire.log.filter((f) => f.dir === 'down' && f.frame.startsWith('{"t":"private"'))).toEqual([]);
  // What the Room relayed holds neither text in the clear.
  for (const f of [...alice.wire.log, ...bob.wire.log]) expect(f.frame).not.toMatch(/between us|got it/);
});

// Owner, 2026-12-13: the log's scrollbar sat 14px in from the window's edge, not where a pointer thrown to the side lands.
test('the chat log reaches the window\'s edge, its scrollbar there, its lines 14px inside; a private conversation\'s column stays in the middle', async ({ crowd }) => {
  const alice = await crowd.open('Alice');
  await crowd.open('Bob');
  await alice.say('hi');
  const width = alice.page.viewportSize()!.width;
  /** Where the chat on screen, its log, the log's first line and the column inside the log and the head end, across. */
  const across = () => alice.page.locator('.chat:not([hidden])').evaluate((chat) => {
    const box = (e: Element) => e.getBoundingClientRect();
    const inside = (e: Element) => { const s = getComputedStyle(e); return { left: box(e).left + parseFloat(s.paddingLeft), right: box(e).right - parseFloat(s.paddingRight) }; };
    const log = chat.querySelector('.chat-log')!, head = chat.querySelector('.private-head');
    return { chat: box(chat).toJSON() as DOMRect, log: box(log).right, line: box(log.querySelector('.msg')!).right, column: inside(log), head: head && { ...inside(head), end: box(head).right } };
  });
  const room = await across();
  expect(room.log, 'the log reaches the edge').toBe(width);
  expect(width - room.line, 'its lines 14px inside').toBe(14);

  await openFromOnline(alice, 'Bob');
  await alice.composer.fill('just us');
  await alice.composer.press('Enter');
  await expect(alice.page.locator('.chat.private .chat-log .msg')).toHaveCount(1);
  const two = await across();
  expect(two.log, 'the log reaches the edge').toBe(width);
  // The column in the middle of the chat less its 14px each side, as wide as a conversation reads; the head's the same,
  // its divider 14px short of the edge as on the left.
  const { left, right } = two.column;
  expect(left - (two.chat.left + 14)).toBeCloseTo(two.chat.right - 14 - right, 0);
  expect(right - left).toBeCloseTo(720, 0);
  expect(two.head).toEqual({ left, right, end: two.chat.right - 14 });
});

test('two friends in the same two rooms have one conversation, whichever room each has on screen', async ({ crowd }) => {
  const other = { secret: newSecret(), name: 'Other' };
  const alice = await crowd.open('Alice', { rooms: [crowd.room, other] });
  const bob = await crowd.open('Bob', { rooms: [other, crowd.room] });
  await openFromOnline(alice, 'Bob');
  await alice.composer.fill('one');
  await alice.composer.press('Enter');
  await expect.poll(() => threads(bob)).toEqual(['Alice (1)']);
  await openFromList(bob, 'Alice');
  await bob.composer.fill('two');
  await bob.composer.press('Enter');
  await expect.poll(() => conversation(alice)).toEqual([{ from: 'Alice', text: 'one' }, { from: 'Bob', text: 'two' }]);
  await expect.poll(() => conversation(bob)).toEqual([{ from: 'Alice', text: 'one' }, { from: 'Bob', text: 'two' }]);
  expect(await threads(alice)).toEqual([]);
  // The head says where Bob is: in both rooms.
  await expect(alice.page.locator('.private-where')).toContainText(/Room.*Other|Other.*Room/);
});

test('a private conversation is still there after a reload', async ({ crowd }) => {
  const alice = await crowd.open('Alice');
  const bob = await crowd.open('Bob');
  await openFromOnline(alice, 'Bob');
  await alice.composer.fill('still ours');
  await alice.composer.press('Enter');
  await expect.poll(() => threads(bob)).toEqual(['Alice (1)']);
  // Kept before the reload: the list and the conversation are written as the text arrives.
  await expect.poll(() => bob.page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => { const r = indexedDB.open('dave'); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
    try {
      const store = db.transaction('kv', 'readonly').objectStore('kv');
      const get = (k: string) => new Promise<unknown>((resolve) => { const r = store.get(k); r.onsuccess = () => resolve(r.result); r.onerror = () => resolve(undefined); });
      const list = (await get('privateThreads')) as unknown[] | undefined;
      return list?.length ?? 0;
    } finally { db.close(); }
  })).toBe(1);
  await bob.page.reload();
  await bob.connected();
  await openFromList(bob, 'Alice');
  await expect.poll(() => conversation(bob)).toEqual([{ from: 'Alice', text: 'still ours' }]);
});

// Owner, 2026-12-25: a conversation whose texts were all past the four weeks kept (ADR 0009) stayed under Direct messages,
// and opened on nothing.
test('regression: a conversation whose last text is past the four weeks kept leaves Direct messages, and a new text brings it back', async ({ crowd }) => {
  const alice = await crowd.open('Alice');
  const bob = await crowd.open('Bob');
  const carol = await crowd.open('Carol');
  for (const [f, text] of [[alice, 'a month ago'], [carol, 'today']] as const) {
    await openFromOnline(f, 'Bob');
    await f.composer.fill(text);
    await f.composer.press('Enter');
  }
  await expect.poll(async () => (await threads(bob)).sort()).toEqual(['Alice (1)', 'Carol (1)']);
  /** What Bob's browser keeps: the texts of his conversations, and the friends in his list of them. With `age`, "a month ago", its conversation and its unread count first become 29 days old. */
  const kept = (age = false) => bob.page.evaluate(async (age) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => { const r = indexedDB.open('dave'); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
    const ask = <T>(r: IDBRequest) => new Promise<T>((resolve, reject) => { r.onsuccess = () => resolve(r.result as T); r.onerror = () => reject(r.error); });
    const store = db.transaction('kv', 'readwrite').objectStore('kv');
    const at = Date.now() - 29 * 24 * 3600_000;
    const texts: string[] = [];
    for (const key of (await ask<IDBValidKey[]>(store.getAllKeys())).filter((k) => String(k).startsWith('history:'))) {
      const list = await ask<Array<{ text: string; at: number }>>(store.get(key));
      if (age && list.some((m) => m.text === 'a month ago')) {
        await ask(store.put(list.map((m) => ({ ...m, at })), key));
        localStorage.setItem('dave.unreadSince', JSON.stringify({ ...JSON.parse(localStorage.getItem('dave.unreadSince')!), [String(key).slice('history:'.length)]: at }));
      }
      texts.push(...list.map((m) => m.text));
    }
    const threads = await ask<Array<{ friend: { name: string }; at: number }> | undefined>(store.get('privateThreads')) ?? [];
    if (age) await ask(store.put(threads.map((t) => (t.friend.name === 'Alice' ? { ...t, at } : t)), 'privateThreads'));
    db.close();
    return { texts: texts.sort(), friends: threads.map((t) => t.friend.name).sort() };
  }, age);
  const both = { texts: ['a month ago', 'today'], friends: ['Alice', 'Carol'] };
  await expect.poll(() => kept()).toEqual(both);
  expect(await kept(true)).toEqual(both);
  // The server's copy is minutes old, not a month: its answer, which would bring it again, is kept from Bob here.
  bob.wire.down = (frame) => (frame.includes('"t":"history"') ? null : frame);
  const from = bob.wire.log.length;
  await bob.page.reload();
  await bob.connected();
  const listed = () => bob.page.locator('aside.side details.dms li .tname').allTextContents();
  await openFromList(bob, 'Carol');
  await expect.poll(() => conversation(bob)).toEqual([{ from: 'Carol', text: 'today' }]);
  expect(await listed()).toEqual(['Carol']);
  await expect(bob.page.locator('aside.side .unread'), 'Alice\'s text went unread, and its count with it').toHaveCount(0);
  // Alice's next text has to come live, as the server's history is kept from Bob: once he is back in the room and both conversations.
  const welcomed = () => new Set(bob.wire.log.slice(from).filter((l) => l.dir === 'down' && l.frame.startsWith('{"t":"welcome"')).map((l) => l.url)).size;
  await expect.poll(welcomed, { message: 'the room and both conversations let in again' }).toBe(3);
  await alice.composer.fill('and again');
  await alice.composer.press('Enter');
  await expect.poll(() => threads(bob)).toEqual(['Alice (1)']);
  expect(await listed()).toEqual(['Alice', 'Carol']);
  await openFromList(bob, 'Alice');
  await expect.poll(() => conversation(bob)).toEqual([{ from: 'Alice', text: 'and again' }]);
});

test('a private text written while the server is away survives a reload, and reaches its friend once it is back', async ({ crowd }) => {
  const alice = await crowd.open('Alice');
  const bob = await crowd.open('Bob');
  await openFromOnline(alice, 'Bob');
  await alice.wire.cut();
  await expect(alice.banner).toContainText(/Reconnecting|Server unavailable/);
  await alice.composer.fill('kept for you');
  await alice.composer.press('Enter');
  await expect(alice.page.locator('.chat.private .msg-pending .msg-text')).toHaveText(['kept for you']);
  await alice.page.reload();
  // Waiting, as written, before the Room is back: sealed only once it lists Bob. Bob is offline to her meanwhile, his row
  // under the folded Direct messages still the way in.
  await openFromList(alice, 'Bob');
  await expect(alice.page.locator('.chat.private .msg-pending .msg-text')).toHaveText(['kept for you']);
  alice.wire.restore();
  await alice.connected();
  await expect.poll(() => threads(bob)).toEqual(['Alice (1)']);
  await openFromList(bob, 'Alice');
  await expect.poll(() => conversation(bob)).toEqual([{ from: 'Alice', text: 'kept for you' }]);
  await expect.poll(() => conversation(alice)).toEqual([{ from: 'Alice', text: 'kept for you' }]);
  await expect(alice.page.locator('.chat .msg-pending')).toHaveCount(0);
});

test('a picture sent privately reaches only its friend, inline, and nobody else in the room is asked for it', async ({ crowd }) => {
  const alice = await crowd.open('Alice');
  const bob = await crowd.open('Bob');
  const carol = await crowd.open('Carol');
  const picture = png(2, 1);
  await openFromOnline(alice, 'Bob');
  await alice.attach({ name: 'secret.png', mimeType: 'image/png', buffer: picture });
  await expect.poll(() => threads(bob)).toEqual(['Alice (1)']);
  await openFromList(bob, 'Alice');
  for (const f of [alice, bob]) {
    const shown = f.page.locator('.chat.private .att-media img:not(.att-preview)');
    await expect(shown).toHaveCount(1, { timeout: 30_000 });
    await expect.poll(() => shown.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(2);
  }
  // Nothing of it in the room, and Carol hears of no file: no announcement, and no file link to her.
  expect(await bob.page.locator('.chat:not(.private) .att-media').count()).toBe(0);
  expect(carol.wire.log.filter((f) => f.dir === 'down' && /^\{"t":"(private|file|link)"/.test(f.frame))).toEqual([]);
});

test('a click on a friend opens our conversation, headed by who they are, from Online and from a call', async ({ crowd }) => {
  const alice = await crowd.open('Alice');
  await crowd.open('Bob');
  const carol = await crowd.open('Carol');
  await alice.settledOnline('Carol', 'Bob', 'Alice');
  const head = alice.page.locator('.private-head');
  const face = (name: string) => alice.onlineRow(name).locator('button.avatar');
  await expect(alice.onlineRow('Bob').locator('.new')).toBeVisible();
  await face('Bob').click();
  await expect(head.locator('.profile-name strong')).toHaveText('Bob');
  await expect(alice.composer).toHaveAttribute('placeholder', 'Message Bob');
  await expect(alice.onlineRow('Bob').locator('.new'), 'their key is acknowledged').toHaveCount(0);
  // What only this browser says of them is to change there.
  await expect(head.getByTitle('Fingerprint')).toHaveText(/^[a-z2-9]{6}$/);
  // The field takes the name's place and nothing around it moves; Escape leaves the name as it was.
  const boxes = () => Promise.all([head, head.locator('.avatar.big'), alice.composer].map((l) => l.boundingBox()));
  await head.locator('.avatar.big').evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished))); // its hello
  const before = await boxes();
  await head.getByRole('button', { name: 'Give a nickname' }).click();
  expect(await boxes()).toEqual(before);
  await head.locator('.profile-edit input').fill('Bert');
  await head.locator('.profile-edit input').press('Escape');
  await expect(head.locator('.profile-name strong')).toHaveText('Bob');
  await expect(head.getByRole('button', { name: 'Give a nickname' })).toBeFocused();
  await head.getByRole('button', { name: 'Give a nickname' }).click();
  await head.locator('.profile-edit input').fill('Bobby');
  await head.getByRole('button', { name: 'Save' }).click();
  await expect(alice.onlineRow('Bobby')).toHaveCount(1);
  // The next friend, by name; Bob's, only looked at, leaves the list.
  await alice.onlineRow('Carol').locator('.nm').click();
  await expect(head.locator('.profile-name strong')).toHaveText('Carol');
  await expect(alice.page.locator('aside.side details.dms li')).toHaveText(['CCarol']);
  // She joins the call: she moves into the room, and the conversation stays. Her row there opens it too.
  await carol.join();
  await expect(face('Carol')).toHaveCount(0);
  await expect(head.locator('.profile-name strong')).toHaveText('Carol');
  await head.locator('.chat-back').click();
  await expect(head).toHaveCount(0);
  await alice.selectedRoom.locator('li.prow .nm', { hasText: 'Carol' }).click();
  await expect(head.locator('.profile-name strong')).toHaveText('Carol');
});

test('a click on myself opens a page of my own, with my name and picture to change and no chat, and the room is as I left it', async ({ crowd }) => {
  const alice = await crowd.open('Alice');
  const bob = await crowd.open('Bob');
  const { page } = alice;
  const own = page.locator('.chat.own');
  await alice.settledOnline('Bob');
  await alice.composer.fill('half a thought');
  await alice.me.locator('.nm').click();
  await expect(own.locator('.profile-name strong')).toHaveText('Alice (you)');
  await expect(own.getByTitle('Fingerprint')).toBeVisible();
  await expect(own.getByRole('button', { name: 'Delete conversation' })).toHaveCount(0);
  // Nobody to write to: no log, no message box, no conversation in the list.
  await expect(page.locator('.chat-log')).toBeHidden();
  await expect(alice.composer).toBeHidden();
  await expect(alice.sendButton).toBeHidden();
  await expect(page.locator('aside.side details.dms')).toHaveCount(0);
  // Nor anywhere for a file to go.
  const dropped = await page.evaluateHandle(() => { const d = new DataTransfer(); d.items.add(new File(['x'], 'x.txt')); return d; });
  for (const kind of ['dragenter', 'dragover']) await own.dispatchEvent(kind, { dataTransfer: dropped });
  await expect(page.locator('.drop-hint')).toHaveCount(0);
  await own.dispatchEvent('drop', { dataTransfer: dropped });
  await expect(alice.staged).toHaveCount(0);
  // The mascot, who sits on the message box, still comes when asked.
  await openMenu(page);
  await page.locator('#side-menu').getByRole('button', { name: /help(ing)? find bugs/i }).click();
  await expect(page.locator('.consent .bubble')).toBeInViewport({ ratio: 1 });
  await openMenu(page);
  await page.locator('#side-menu').getByRole('button', { name: /help(ing)? find bugs/i }).click();
  await expect(page.locator('.consent')).toHaveCount(0);
  // What the room gets meanwhile is not read behind it.
  await bob.say('anyone?');
  await expect(alice.selectedRoom.locator('.unread')).toHaveText('1');
  await own.getByRole('button', { name: `Back to ${crowd.room.name}` }).click();
  await expect(own).toHaveCount(0);
  await expect(alice.selectedRoom.locator('.unread')).toHaveCount(0);
  await expect.poll(() => alice.chatTexts()).toEqual(['anyone?']);
  await expect(alice.composer).toHaveValue('half a thought');
  // From a call, and on to a friend and back to me.
  await alice.join();
  await alice.row('Alice').locator('button.avatar').click();
  await expect(own).toBeVisible();
  await alice.onlineRow('Bob').locator('button.avatar').click();
  await expect(own).toHaveCount(0);
  await expect(page.locator('.private-head')).toContainText('Bob');
  await expect(alice.composer, 'a conversation starts empty').toHaveValue('');
  await alice.row('Alice').locator('.nm').click();
  await expect(own.locator('.profile-name strong')).toHaveText('Alice (you)');
  await expect(page.locator('.private-head').filter({ visible: true })).toHaveCount(1);
});

test('my own page lies over the conversation I was in: what I was writing there waits, and the way back goes to it', async ({ crowd }) => {
  const alice = await crowd.open('Alice');
  const bob = await crowd.open('Bob');
  await crowd.open('Carol');
  const { page } = alice;
  const own = page.locator('.chat.own');
  await alice.settledOnline('Bob', 'Carol');
  await openFromOnline(alice, 'Bob');
  await alice.composer.fill('for bob only');
  await page.getByTestId('attach').setInputFiles({ name: 'plan.txt', mimeType: 'text/plain', buffer: Buffer.from('the plan') });
  await expect(alice.staged).toHaveCount(1);
  await alice.me.locator('.nm').click();
  await expect(own).toBeVisible();
  await expect(alice.composer).toBeHidden();
  await expect(alice.staged.first()).toBeHidden();
  // Nothing of it goes to the room, nor is his answer read behind my page.
  await openFromOnline(bob, 'Alice');
  await bob.composer.fill('hello?');
  await bob.composer.press('Enter');
  await expect(alice.onlineRow('Bob').locator('.unread')).toHaveText('1');
  await own.getByRole('button', { name: 'Back to Bob' }).click();
  await expect(own).toHaveCount(0);
  await expect(page.locator('.private-head .profile-name strong')).toHaveText('Bob');
  await expect(alice.onlineRow('Bob').locator('.unread')).toHaveCount(0);
  await expect(alice.composer).toHaveValue('for bob only');
  await expect(alice.staged).toHaveCount(1);
  await alice.composer.press('Enter');
  await expect(bob.page.locator('.chat.private .msg-text', { hasText: 'for bob only' })).toBeVisible();
  // Where I was in its log is where I am again.
  await alice.composer.fill(Array.from({ length: 80 }, (_, i) => `line ${i + 1}`).join('\n'));
  await alice.composer.press('Enter');
  const log = page.locator('.chat.private:not(.own) .chat-log');
  await expect(log).toContainText('line 80');
  await expect.poll(() => log.evaluate((el) => el.scrollTop)).toBeGreaterThan(300);
  const place = await log.evaluate(async (el) => { el.scrollTop = 200; await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); return el.scrollTop; });
  await alice.me.locator('.nm').click();
  await expect(log).toBeHidden();
  await own.getByRole('button', { name: 'Back to Bob' }).click();
  await expect(log).toBeVisible();
  await expect.poll(() => log.evaluate((el) => el.scrollTop)).toBe(place);
  // Another friend from my page, or the room by its name: his conversation is over, and its draft with it.
  await alice.composer.fill('half a thought for bob');
  await alice.me.locator('.nm').click();
  await alice.onlineRow('Carol').locator('.nm').click();
  await expect(alice.composer).toHaveAttribute('placeholder', 'Message Carol');
  await expect(alice.composer).toHaveValue('');
  await alice.composer.fill('half a thought for carol');
  await alice.me.locator('.nm').click();
  await alice.selectedRoom.locator('button.room-name').click();
  await expect(own).toHaveCount(0);
  await expect(page.locator('.chat.private')).toHaveCount(0);
  await expect(alice.composer).toHaveValue('');
});

test('on a phone Back takes my own page away, then the conversation, and stays in dave', async ({ crowd }) => {
  const alice = await crowd.open('Alice', { viewport: { width: 390, height: 844 }, hasTouch: true });
  await crowd.open('Bob');
  const { page } = alice;
  await alice.settledOnline('Bob');
  // Its close watcher: Chrome's, whose Back on Android goes where Escape does here. Without one, Back leaves dave as before.
  test.skip(!(await page.evaluate(() => 'CloseWatcher' in window)), 'no close watcher in this browser');
  const face = (name: string) => page.locator('.topbar .online').getByRole('button', { name, exact: true });
  const back = () => page.keyboard.press('Escape');
  await face('Bob').click();
  await expect(page.locator('.private-head .profile-name strong')).toHaveText('Bob');
  await face('Alice (you)').click();
  await expect(page.locator('.chat.own')).toBeVisible();
  // What is open over it goes first.
  await page.getByRole('button', { name: 'Choose a profile picture' }).click();
  await expect(page.locator('#profile-emoji')).toBeVisible();
  await back();
  await expect(page.locator('#profile-emoji')).toBeHidden();
  await expect(page.locator('.chat.own')).toBeVisible();
  // So does the name's field, which the focus has left: Android sends no key with its Back.
  await page.getByRole('button', { name: 'Change your name' }).click();
  await page.locator('.chat.own .profile-edit input').evaluate((el: HTMLElement) => el.blur());
  await back();
  await expect(page.locator('.profile-edit')).toHaveCount(0);
  await expect(page.locator('.chat.own')).toBeVisible();
  await back();
  await expect(page.locator('.chat.own')).toHaveCount(0);
  await expect(page.locator('.private-head .profile-name strong')).toHaveText('Bob');
  await back();
  await expect(page.locator('.chat.private')).toHaveCount(0);
  await expect(page.locator('.chat')).toBeVisible();
});

test('unread senders open in one click from the chat, on a phone and a wide screen', async ({ crowd }) => {
  const alice = await crowd.open('Alice');
  const bob = await crowd.open('Bob', { viewport: { width: 390, height: 844 }, hasTouch: true });
  const carol = await crowd.open('Carol');
  const { page } = bob;
  await bob.composer.fill('room draft');
  await openFromOnline(alice, 'Bob');
  for (const text of ['one', 'two']) {
    await alice.composer.fill(text);
    await alice.composer.press('Enter');
  }
  await expect.poll(() => threads(bob)).toEqual(['Alice (2)']);
  const aliceButton = page.getByRole('button', { name: '2 private messages from Alice, new key', exact: true });
  await expect(aliceButton).toBeInViewport();
  await expect(aliceButton.locator('.new')).toBeVisible();
  await expect(page).toHaveTitle('(2) dave');
  await expect(page.locator('aside.side')).toBeHidden();
  await expect(page.locator('.unread-direct')).not.toContainText('two');
  await openFromOnline(carol, 'Bob');
  await carol.composer.fill('three');
  await carol.composer.press('Enter');
  const carolButton = page.getByRole('button', { name: '1 private message from Carol, new key', exact: true });
  await expect(carolButton).toBeInViewport();
  await aliceButton.tap();
  await expect.poll(() => conversation(bob)).toEqual([{ from: 'Alice', text: 'one' }, { from: 'Alice', text: 'two' }]);
  await expect(aliceButton).toHaveCount(0);
  await expect(carolButton).toBeInViewport();
  await page.setViewportSize({ width: 1100, height: 700 });
  await expect(page.locator('aside.side')).toBeVisible();
  await carolButton.click();
  await expect.poll(() => conversation(bob)).toEqual([{ from: 'Carol', text: 'three' }]);
  await expect(page.locator('.unread-direct button')).toHaveCount(0);
  await expect(page).toHaveTitle('dave');
  await page.locator('.private-head .chat-back').click();
  await expect(bob.composer).toHaveValue('room draft');
});

test('a friend\'s count of unread private texts opens our conversation, under Online and in a call', async ({ crowd }) => {
  const alice = await crowd.open('Alice');
  const bob = await crowd.open('Bob');
  await openFromOnline(alice, 'Bob');
  await alice.composer.fill('one');
  await alice.composer.press('Enter');
  // Bob comes back to the room on screen: Alice's face there carries the count, and a click on it, his first, is the
  // conversation, and lets the cues sound as any first click does.
  await expect.poll(() => threads(bob)).toEqual(['Alice (1)']);
  await bob.page.reload();
  await bob.connected();
  await bob.settledOnline('Alice');
  // The cues' state is read through the inspection hooks: against a copy without them, the rest of the test still runs.
  const hooks = await bob.hasHooks();
  const cues = () => bob.hook<{ cues: string | null }>('playback').then((p) => p.cues);
  if (hooks) expect(await cues(), 'no gesture yet, no cues').toBeNull();
  const listed = bob.page.locator('aside.side .online li .unread');
  await expect(listed).toHaveText('1');
  await listed.click();
  await expect(bob.page.locator('.private-head')).toContainText('Alice');
  if (hooks) expect(await cues(), 'the click on the count unlocked the cues').not.toBeNull();
  await expect.poll(() => conversation(bob)).toEqual([{ from: 'Alice', text: 'one' }]);
  await expect.poll(() => threads(bob)).toEqual([]);
  // Back in the room, Alice in its call: her row in the room carries the next count, and does the same.
  await bob.page.locator('.private-head .chat-back').click();
  await alice.page.locator('.private-head .chat-back').click();
  await alice.join();
  await openFromList(alice, 'Bob');
  await alice.composer.fill('two');
  await alice.composer.press('Enter');
  const inCall = bob.selectedRoom.locator('li.prow .unread');
  await expect(inCall).toHaveText('1');
  await inCall.click();
  await expect(bob.page.locator('.private-head')).toContainText('Alice');
  await expect.poll(() => conversation(bob)).toEqual([{ from: 'Alice', text: 'one' }, { from: 'Alice', text: 'two' }]);
});

test('room names always open chat and who is in the call stays visible through a private conversation, which stays on screen as I leave mine', async ({ crowd }) => {
  const alice = await crowd.open('Alice', { rooms: [crowd.room, { secret: newSecret(), name: 'Other' }] });
  const bob = await crowd.open('Bob');
  await bob.join();
  const room = alice.selectedRoom;
  const name = room.locator('button.room-name');
  await name.click();
  await expect(name).toHaveAttribute('aria-current', 'page');
  await expect.poll(() => alice.inCall()).toEqual(['Bob']);
  await openFromOnline(alice, 'Bob');
  await expect(name).not.toHaveAttribute('aria-current');
  await expect.poll(() => alice.inCall()).toEqual(['Bob']);
  await alice.composer.fill('hi');
  await alice.composer.press('Enter');
  await expect(alice.page.locator('aside.side details.dms li.on')).toContainText('Bob');
  await name.click();
  await expect(alice.page.locator('.private-head')).toBeHidden();
  await expect(name).toHaveAttribute('aria-current', 'page');
  // Another room read since: it is my call's room that stays open at the top, under the conversation.
  await alice.join();
  await alice.selectRoom('Other');
  await openFromOnline(alice, 'Bob');
  await alice.desktopCall.locator('button.leave').click();
  const top = alice.page.locator('aside.side section.room.top');
  await expect(top.locator('button.join')).toBeVisible();
  await expect(top.locator('.room-title')).toHaveText(crowd.room.name);
  await expect(alice.page.locator('.private-head')).toContainText('Bob');
});

test('a private text not read yet is still unread after a reload', async ({ crowd }) => {
  const alice = await crowd.open('Alice');
  const bob = await crowd.open('Bob');
  await openFromOnline(alice, 'Bob');
  await alice.composer.fill('call me when you see this');
  await alice.composer.press('Enter');
  await expect.poll(() => threads(bob)).toEqual(['Alice (1)']);
  await bob.page.reload(); // the phone dropped the background tab
  await bob.connected();
  await expect.poll(() => threads(bob)).toEqual(['Alice (1)']);
  await expect(bob.page.locator('aside.side details.dms > summary .unread')).toHaveText('1');
  // Read, it stays read over the next reload.
  await openFromList(bob, 'Alice');
  await expect.poll(() => threads(bob)).toEqual([]);
  await bob.page.reload();
  await bob.connected();
  await expect.poll(() => threads(bob)).toEqual([]);
});

test('ADR 0011: a private text to a friend online nowhere reaches them when they come, unread', async ({ crowd }) => {
  const alice = await crowd.open('Alice');
  const bob = await crowd.open('Bob');
  await openFromOnline(alice, 'Bob');
  await alice.composer.fill('hi');
  await alice.composer.press('Enter');
  await expect.poll(() => threads(bob)).toEqual(['Alice (1)']);
  await openFromList(bob, 'Alice');
  await bob.page.locator('.private-head .chat-back').click();
  // Bob is gone: online in none of Alice's rooms. She can still write to him.
  await bob.wire.cut();
  await expect.poll(() => alice.online()).not.toContain('Bob');
  await expect(alice.composer).toBeEnabled();
  await alice.composer.fill('for when you are back');
  await alice.composer.press('Enter');
  await expect.poll(() => conversation(alice)).toEqual([{ from: 'Alice', text: 'hi' }, { from: 'Alice', text: 'for when you are back' }]);
  bob.wire.restore();
  await bob.connected();
  await expect.poll(() => threads(bob)).toEqual(['Alice (1)']);
  await openFromList(bob, 'Alice');
  await expect.poll(() => conversation(bob)).toEqual([{ from: 'Alice', text: 'hi' }, { from: 'Alice', text: 'for when you are back' }]);
});

// Report of 2026-11-09: "I got a new message notification but the chat didnt show the new messages, beucase they have
// been old." The log folded every line from more than 18 h before it came on screen, the ones just counted unread too.
test('regression: private texts the server brought after a night away, counted unread, are on screen when the conversation opens', async ({ crowd }) => {
  const alice = await crowd.open('Alice');
  const bob = await crowd.open('Bob');
  await openFromOnline(alice, 'Bob');
  // Bob is away overnight while Alice writes. The server's copies are seconds old, not 19 h.
  await bob.wire.cut();
  await expect.poll(() => alice.online()).not.toContain('Bob');
  for (const text of ['are you up?', 'tomorrow then']) {
    await alice.composer.fill(text);
    await alice.composer.press('Enter');
  }
  const written = [{ from: 'Alice', text: 'are you up?' }, { from: 'Alice', text: 'tomorrow then' }];
  await expect.poll(() => conversation(alice)).toEqual(written);
  const aged = bob.ageKeptTexts(19);
  bob.wire.restore();
  await bob.connected();
  await expect.poll(() => threads(bob)).toEqual(['Alice (2)']);
  expect(aged.size, 'both texts came 19 h old').toBe(2);
  // He opens the conversation the badge points at: both texts are there to read, without unfolding anything.
  await openFromList(bob, 'Alice');
  await expect.poll(() => conversation(bob), { message: 'the private texts counted unread show when the conversation opens' }).toEqual(written);
});

test('regression: texts counted in the room behind a conversation are on screen when the page opens on that room a day later', async ({ crowd }) => {
  const alice = await crowd.open('Alice');
  const bob = await crowd.open('Bob');
  await openFromOnline(bob, 'Alice');
  await alice.say('last evening');
  await alice.say('good night');
  const unread = bob.page.locator('button.room-name', { hasText: crowd.room.name }).locator('.unread');
  await expect(unread).toHaveText('2');
  await expect.poll(() => bob.storedTexts()).toEqual(['last evening', 'good night']);
  // The next afternoon, in a browser closed meanwhile: the page opens on the room, read at once, before its history is.
  await bob.ageStoredTexts(19);
  await bob.page.reload();
  await bob.connected();
  await expect(bob.page.locator('.private-head')).toHaveCount(0);
  await expect.poll(() => bob.chatTexts(), { message: 'the texts the kept badge counted show when the page opens on their room' }).toEqual(['last evening', 'good night']);
  await expect(unread).toHaveCount(0);
});

test('ADR 0011: the server sees a room of two keys found in no other room, not who is in it', async ({ crowd }) => {
  const alice = await crowd.open('Alice');
  const bob = await crowd.open('Bob');
  await openFromOnline(alice, 'Bob');
  await alice.composer.fill('just us');
  await alice.composer.press('Enter');
  await expect.poll(() => threads(bob)).toEqual(['Alice (1)']);
  type Welcome = { you: { publicKey: string } };
  const keysOf = (f: Friend) => f.wire.frames<Welcome>('down', 'welcome').map((w) => w.you.publicKey);
  const aliceIs = keysOf(alice)[0]!;
  const bobIs = keysOf(bob)[0]!;
  const alicePair = keysOf(alice).find((k) => k !== aliceIs)!;
  const bobPair = keysOf(bob).find((k) => k !== bobIs)!;
  expect(alicePair, 'Alice goes by a key of her own in the room of two').toBeDefined();
  expect(bobPair).toBeDefined();
  // In the room of two, presence lists those two keys and nobody's identity; nowhere else are they listed.
  const presences = (f: Friend) => f.wire.frames<{ people: Array<{ publicKey: string }> }>('down', 'presence').map((p) => p.people.map((x) => x.publicKey));
  for (const f of [alice, bob]) {
    for (const people of presences(f)) {
      const pair = people.includes(alicePair) || people.includes(bobPair);
      if (pair) expect(people.every((k) => k === alicePair || k === bobPair), 'a room of two lists its two keys only').toBe(true);
      else expect(people.some((k) => k === alicePair || k === bobPair), 'a room lists no key of a room of two').toBe(false);
    }
    // No frame names a friend to deliver to, and the room of two's auth publishes no private text key.
    expect(f.wire.log.filter((l) => l.frame.startsWith('{"t":"private"'))).toEqual([]);
  }
  const auths = alice.wire.frames<{ publicKey: string; privateTexts?: unknown }>('up', 'auth');
  expect(auths.filter((a) => a.publicKey === alicePair).every((a) => a.privateTexts === undefined)).toBe(true);
  expect(auths.find((a) => a.publicKey === aliceIs)?.privateTexts, 'published where friends meet, to derive rooms of two from').toBeDefined();
});

// Server-history ticket 05: four weeks after rooms of two (#126, 2026-11-09) every conversation from before them read
// as empty, so what that app kept of them goes from the browser as the app starts.
test('what the app from before rooms of two kept of a conversation is deleted on start, and the conversation is its room of two\'s', async ({ crowd }) => {
  const alice = await crowd.open('Alice');
  const bob = await crowd.open('Bob');
  await bob.settledOnline('Alice', 'Bob');
  const aliceIs = alice.wire.frames<{ you: { publicKey: string; fingerprint: string } }>('down', 'welcome')[0]!.you;
  const oldKey = `private:${aliceIs.publicKey}`;
  // As that app wrote it in Bob's browser (ADR 0007): the conversation, a text that waited to go, an unread count.
  await bob.page.evaluate(async ({ a, oldKey }) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => { const r = indexedDB.open('dave'); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
    const put = (k: string, v: unknown) => new Promise((resolve) => { const tx = db.transaction('kv', 'readwrite'); tx.objectStore('kv').put(v, k); tx.oncomplete = resolve; });
    const friend = { publicKey: a.publicKey, fingerprint: a.fingerprint, name: 'Alice' };
    await put(oldKey, [{ from: friend, text: 'from before', at: Date.now() - 3600_000, id: '0a1b2c3d4e5f60718293a4b5' }]);
    await put('privateThreads', [{ friend, at: Date.now() - 3600_000 }]);
    db.close();
    localStorage.setItem('dave.unsentPrivate', JSON.stringify({ roomA: [{ id: '1a1b2c3d4e5f60718293a4b5', to: friend, text: 'waited to go', at: Date.now() - 60_000 }] }));
    localStorage.setItem('dave.unreadPrivate', JSON.stringify({ [a.publicKey]: 2 }));
  }, { a: aliceIs, oldKey });
  await bob.page.reload();
  await bob.connected();
  const left = () => bob.page.evaluate(async (oldKey) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => { const r = indexedDB.open('dave'); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
    const keys = await new Promise<IDBValidKey[]>((resolve) => { const r = db.transaction('kv').objectStore('kv').getAllKeys(); r.onsuccess = () => resolve(r.result); });
    db.close();
    return { idb: keys.filter((k) => k === oldKey || k === 'privateThreads'), local: ['dave.unsentPrivate', 'dave.unreadPrivate'].filter((k) => localStorage.getItem(k) !== null) };
  }, oldKey);
  // The list of conversations stays: it is the rooms of two's too.
  await expect.poll(left).toEqual({ idb: ['privateThreads'], local: [] });
  await openFromList(bob, 'Alice');
  await openFromOnline(alice, 'Bob');
  await alice.composer.fill('and now');
  await alice.composer.press('Enter');
  // Neither the old texts nor the one that waited: only the room of two's.
  await expect.poll(() => conversation(bob)).toEqual([{ from: 'Alice', text: 'and now' }]);
  await expect.poll(() => conversation(alice)).toEqual([{ from: 'Alice', text: 'and now' }]);
});
