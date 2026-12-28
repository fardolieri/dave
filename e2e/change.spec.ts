import type { Locator, Page } from '@playwright/test';
import { expect, newSecret, test, type Friend } from './fixtures';
import { QUICK_REACTIONS } from '../src/core/reaction';

// Edits and deletes of one's own lines (ADR 0016): every friend's log, history and unread count, and the server's copy,
// follow the writer's last word, whoever was away meanwhile.

const PHONE = { width: 390, height: 844 };

/** The chat on screen: the room's, or the private conversation over it. */
const chatOf = (f: Friend) => f.page.locator('.chat:not([hidden])');
const lineOf = (f: Friend, text: string) => chatOf(f).locator('.chat-log .msg').filter({ has: f.page.locator('.msg-text').getByText(text, { exact: true }) });
const texts = (f: Friend) => chatOf(f).locator('.chat-log .msg:not(.msg-sys) .msg-text').allInnerTexts();
/** The texts on screen that say they were edited. */
const marked = (f: Friend) => chatOf(f).locator('.chat-log .msg-text.edited').allInnerTexts();
/** Opens a line's bar as a pointer does: over the line, then over the picker's button. */
async function openBar(line: Locator): Promise<Locator> {
  await line.hover({ position: { x: 4, y: 4 } });
  await line.locator('.react-more').hover();
  return line.locator('.msg-acts');
}
const pencil = (bar: Locator) => bar.getByRole('button', { name: 'Edit', exact: true });
const bin = (bar: Locator) => bar.getByRole('button', { name: 'Delete', exact: true });
const surely = (bar: Locator) => bar.getByRole('button', { name: 'Delete for everyone', exact: true });
const save = (f: Friend) => f.page.locator('form.chat-input').getByRole('button', { name: 'Save', exact: true });
const editing = (f: Friend) => f.page.locator('form.chat-input .editing');
async function edit(f: Friend, text: string, to: string): Promise<void> {
  await pencil(await openBar(lineOf(f, text))).click();
  await expect(f.composer).toHaveValue(text);
  await f.composer.fill(to);
  await f.composer.press('Enter');
  await expect(editing(f)).toHaveCount(0);
}
/** The second tap on the bin, as a person gives it: one right after the first is the end of a double tap (ChatLog.tsx, DOUBLE_MS). */
async function yes(bar: Locator, how: 'click' | 'tap' = 'click'): Promise<void> {
  await expect(surely(bar)).toBeVisible();
  await bar.page().waitForTimeout(300);
  await surely(bar)[how]();
}
async function remove(line: Locator): Promise<void> {
  const bar = await openBar(line);
  await bin(bar).click();
  await yes(bar);
  await expect(line).toHaveCount(0);
}
/** How many changes this friend's app sent up so far, and what the frames were. */
const changesUp = (f: Friend) => f.wire.log.filter((l) => l.dir === 'up' && l.frame.startsWith('{"t":"change"')).map((l) => JSON.parse(l.frame) as { on: string; text?: string; tag?: string });
/** The server's answers, as this friend's app got them: whether each change was made. */
const answers = (f: Friend) => f.wire.log.filter((l) => l.dir === 'down' && l.frame.startsWith('{"t":"changed"')).map((l) => (JSON.parse(l.frame) as { done: boolean }).done);
/** What this browser keeps in IndexedDB, as one string of JSON per key. */
const kept = (page: Page) => page.evaluate(async () => {
  const db = await new Promise<IDBDatabase>((resolve, reject) => { const r = indexedDB.open('dave'); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
  try {
    const store = db.transaction('kv').objectStore('kv');
    const all = <T>(r: IDBRequest<T>) => new Promise<T>((resolve, reject) => { r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
    const [keys, values] = await Promise.all([all(store.getAllKeys()), all(store.getAll())]);
    return Object.fromEntries(keys.map((k, i) => [String(k), JSON.stringify(values[i]) ?? '']));
  } finally { db.close(); }
});
const keptAt = async (f: Friend, prefix: string) => Object.entries(await kept(f.page)).filter(([k]) => k.startsWith(prefix)).map(([, v]) => v).join('\n');

test('an edit and a delete reach everyone: who is there at once, who was away on coming back, and who comes later', async ({ crowd }) => {
  const alice = await crowd.open('Alice');
  const bob = await crowd.open('Bob');
  const carol = await crowd.open('Carol');
  for (const t of ['hello', 'lnuch at noon?', 'wrong chat, sorry']) await alice.say(t);
  await bob.say('sure');
  for (const f of [bob, carol]) await expect.poll(() => texts(f)).toEqual(['hello', 'lnuch at noon?', 'wrong chat, sorry', 'sure']);
  await expect.poll(() => keptAt(carol, 'history:')).toContain('sure');
  await carol.wire.cut();

  // Only what I wrote is mine to change: Bob's bar over Alice's line has neither pencil nor bin.
  const his = await openBar(lineOf(bob, 'hello'));
  await expect(his.getByRole('button', { name: 'React with 👍', exact: true })).toBeVisible();
  await expect(his.locator('.act')).toHaveCount(0);
  await openBar(lineOf(bob, 'lnuch at noon?')).then((bar) => bar.getByRole('button', { name: 'React with 👍', exact: true }).click());
  await expect(lineOf(alice, 'lnuch at noon?').locator('.react-chip')).toHaveText('👍1');

  await edit(alice, 'lnuch at noon?', 'lunch at noon?');
  await remove(lineOf(alice, 'wrong chat, sorry'));
  const now = ['hello', 'lunch at noon?', 'sure'];
  for (const f of [alice, bob]) {
    await expect.poll(() => texts(f), { message: f.name }).toEqual(now);
    expect(await marked(f), `${f.name} sees which text was edited`).toEqual(['lunch at noon?']);
    await expect(lineOf(f, 'lunch at noon?').locator('.react-chip'), 'the reactions stay with the line').toHaveText('👍1');
  }
  await expect.poll(() => answers(alice)).toEqual([true, true]);
  // The words are gone from the browsers too, not only from the screen.
  for (const f of [alice, bob]) await expect.poll(async () => /lnuch|wrong chat/.test(await keptAt(f, ''))).toBe(false);

  carol.wire.restore();
  await carol.connected();
  await expect.poll(() => texts(carol), { message: 'Carol was away' }).toEqual(now);
  expect(await marked(carol)).toEqual(['lunch at noon?']);
  const dan = await crowd.open('Dan');
  await expect.poll(() => texts(dan), { message: 'Dan was never here' }).toEqual(now);
  expect(await marked(dan)).toEqual(['lunch at noon?']);
  // Kept as it is now: a page opened with no server to ask shows the same.
  await expect.poll(() => keptAt(bob, 'history:')).toContain('lunch at noon?');
  await bob.wire.cut();
  await bob.page.reload();
  await expect.poll(() => texts(bob)).toEqual(now);
  expect(await marked(bob)).toEqual(['lunch at noon?']);
  bob.wire.restore();
  // Sealed, as a text is.
  for (const f of [alice, bob, carol, dan]) for (const { frame } of f.wire.log) expect(frame).not.toMatch(/noon/);
});

test('a line deleted above the ones a friend is reading, or edited to be longer there, leaves those in place', async ({ crowd }) => {
  const alice = await crowd.open('Alice', { engine: 'chromium' });
  const bob = await crowd.open('Bob', { viewport: { width: 1000, height: 420 } });
  await alice.join();
  await bob.join();
  await bob.connectedTo('Alice');
  const words = ['gone soon', 'longer soon', ...Array.from({ length: 24 }, (_, i) => `line ${i}`)];
  for (const w of words) await alice.say(w);
  await expect.poll(() => texts(bob)).toEqual(words);
  const read = lineOf(bob, 'line 8');
  const settled = () => bob.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await read.evaluate((row) => { const l = row.closest('.chat-log')!; l.scrollTop += row.getBoundingClientRect().top - l.getBoundingClientRect().top - 20; });
  await settled();
  const y = async () => (await read.boundingBox())!.y;
  const before = await y();

  await remove(lineOf(alice, 'gone soon'));
  await expect(lineOf(bob, 'gone soon')).toHaveCount(0);
  await settled();
  expect(Math.abs((await y()) - before), 'after the delete').toBeLessThanOrEqual(1);
  await edit(alice, 'longer soon', Array.from({ length: 6 }, () => 'longer').join('\n'));
  await expect(bob.page.locator('.chat-log .msg-text.edited')).toHaveCount(1);
  await settled();
  expect(Math.abs((await y()) - before), 'after the edit').toBeLessThanOrEqual(1);
});

test('a text deleted before a friend read it is not unread any more, and neither an edit nor a delete is news', async ({ crowd }) => {
  const other = { secret: newSecret(), name: 'Other' };
  const alice = await crowd.open('Alice', { rooms: [crowd.room, other] });
  const bob = await crowd.open('Bob');
  await alice.selectRoom('Other');
  await bob.say('one');
  await bob.say('two');
  const badge = alice.page.locator('button.room-name', { hasText: crowd.room.name }).locator('.unread');
  await expect(badge).toHaveText('2');
  const cues = await alice.cues();
  await edit(bob, 'two', 'zwei');
  await remove(lineOf(bob, 'one'));
  await expect(badge).toHaveText('1');
  await remove(lineOf(bob, 'zwei'));
  await expect(badge).toHaveCount(0);
  expect(await alice.cues(), 'no cue').toBe(cues);
  await alice.selectRoom(crowd.room.name);
  expect(await texts(alice)).toEqual([]);
});

test('changes made with no server wait over a reload, and go again until the server says it made them', async ({ crowd }) => {
  const alice = await crowd.open('Alice');
  const bob = await crowd.open('Bob');
  for (const t of ['one', 'two', 'three']) await alice.say(t);
  await expect.poll(() => texts(bob)).toEqual(['one', 'two', 'three']);
  await expect.poll(() => keptAt(alice, 'history:')).toContain('three');
  await alice.wire.cut();
  await edit(alice, 'one', 'eins');
  await edit(alice, 'eins', 'uno');
  await remove(lineOf(alice, 'two'));
  expect(await texts(alice), 'at once, as if it had gone').toEqual(['uno', 'three']);
  await alice.page.reload();
  await expect.poll(() => texts(alice)).toEqual(['uno', 'three']);
  expect(await texts(bob)).toEqual(['one', 'two', 'three']);

  // The server's day is used up as they come: friends online have them, and the app asks again.
  let refused = 0;
  alice.wire.down = (frame) => {
    if (!frame.startsWith('{"t":"changed"') || refused >= 2) return frame;
    refused++;
    return frame.replace('"done":true', '"done":false');
  };
  alice.wire.restore();
  await alice.connected();
  await expect.poll(() => texts(bob)).toEqual(['uno', 'three']);
  await expect.poll(() => changesUp(alice).length, { message: 'sent again', timeout: 20_000 }).toBe(4);
  expect(new Set(changesUp(alice).map((c) => c.on)).size, 'one change a line, the newest').toBe(2);
  await expect.poll(() => alice.page.evaluate(() => localStorage.getItem('dave.unsentChanges')), { message: 'made: nothing waits' }).toBeNull();
  expect(await texts(bob)).toEqual(['uno', 'three']);
  await expect(bob.page.locator('.msg-sys')).toHaveCount(0);
});

test('a file deleted is gone from every browser and the server, once no other line of mine has it', async ({ crowd }) => {
  const alice = await crowd.open('Alice');
  const bob = await crowd.open('Bob');
  const picture = { name: 'dot.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64') };
  await alice.attach(picture);
  await alice.say('twice');
  await alice.attach(picture);
  const pictures = (f: Friend) => f.page.locator('.chat-log .msg', { has: f.page.locator('.att-media[data-status="ready"]') });
  for (const f of [alice, bob]) await expect(pictures(f)).toHaveCount(2);
  await expect.poll(() => alice.wire.log.filter((l) => l.dir === 'down' && l.frame.startsWith('{"t":"kept"')).length).toBeGreaterThan(0);
  await expect.poll(async () => Object.keys(await kept(bob.page)).filter((k) => k.startsWith('file:')).length).toBe(1);

  const bar = await openBar(pictures(alice).first());
  await expect(pencil(bar), 'a file has no words to edit').toHaveCount(0);
  await bin(bar).click();
  await yes(bar);
  for (const f of [alice, bob]) await expect(pictures(f), 'the other is as it was').toHaveCount(1);
  expect(changesUp(alice).map((c) => c.tag), 'the server keeps the bytes for the other').toEqual([undefined]);
  await pictures(bob).locator('img').click();
  await expect(bob.page.locator('dialog.viewer')).toBeVisible();
  await alice.page.locator('.chat-log .msg', { has: alice.page.locator('.att-media') }).first().hover({ position: { x: 2, y: 2 } });
  await remove(pictures(alice).first());
  await expect(pictures(bob)).toHaveCount(0);
  await expect(bob.page.locator('dialog.viewer'), 'nor in the viewer').toBeHidden();
  expect(changesUp(alice).map((c) => typeof c.tag)).toEqual(['undefined', 'string']);
  await expect.poll(() => answers(alice)).toEqual([true, true]);
  for (const f of [alice, bob]) await expect.poll(async () => Object.keys(await kept(f.page)).filter((k) => k.startsWith('file:')), { message: `${f.name} keeps no bytes` }).toEqual([]);
  // Sent once more, it is a new line like any other.
  await alice.attach(picture);
  for (const f of [alice, bob]) await expect(pictures(f)).toHaveCount(1);
});

// The app from before edits and deletes takes no change, and moves its mark of what it has on past them.
test('a browser that ran the app from before this asks once more for what it was never told', async ({ crowd }) => {
  const alice = await crowd.open('Alice');
  const bob = await crowd.open('Bob');
  await alice.say('secret');
  await alice.say('hi');
  await expect.poll(() => texts(bob)).toEqual(['secret', 'hi']);
  await expect.poll(() => keptAt(bob, 'history:')).toContain('"hi"');
  await bob.wire.cut();
  await remove(lineOf(alice, 'secret'));
  await expect.poll(() => answers(alice)).toEqual([true]);
  await bob.page.evaluate(() => {
    const synced = JSON.parse(localStorage.getItem('dave.historySynced')!) as Record<string, number>;
    // Half an hour on, past what a sync asks for over again: as the old app left it.
    localStorage.setItem('dave.historySynced', JSON.stringify(Object.fromEntries(Object.keys(synced).map((k) => [k, Date.now() + 30 * 60_000]))));
    localStorage.removeItem('dave.changesSynced');
  });
  bob.wire.restore();
  await bob.page.reload();
  await expect.poll(() => texts(bob)).toEqual(['hi']);
});

test('a text is edited in the composer: up for the last one, Escape for never mind, and what I was writing waits', async ({ crowd }) => {
  const other = { secret: newSecret(), name: 'Other' };
  const alice = await crowd.open('Alice', { rooms: [crowd.room, other] });
  await alice.say('first');
  await alice.say('second');
  await alice.composer.press('ArrowUp');
  await expect(alice.composer).toHaveValue('second');
  await expect(editing(alice)).toContainText('Editing');
  await expect(alice.page.locator('.chat-log .msg.editing')).toContainText('second');
  await alice.composer.press('End');
  await alice.page.keyboard.type('!');
  await alice.composer.press('Escape');
  await expect(alice.composer).toHaveValue('');
  expect(await texts(alice)).toEqual(['first', 'second']);

  // A draft and a file waiting to go: up moves in the text as ever, and the pencil sets both aside.
  await alice.composer.fill('half written');
  await alice.page.getByTestId('attach').setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('hi') });
  await expect(alice.staged).toHaveCount(1);
  await alice.composer.press('ArrowUp');
  await expect(alice.composer).toHaveValue('half written');
  await pencil(await openBar(lineOf(alice, 'first'))).click();
  await expect(alice.composer).toHaveValue('first');
  await expect(alice.composer).toBeFocused();
  await expect(alice.staged).toHaveCount(0);
  await alice.composer.fill('  ');
  await expect(save(alice), 'nothing to say is not a delete').toBeDisabled();
  await alice.composer.fill('/yt first');
  await save(alice).click();
  await expect.poll(() => texts(alice)).toEqual(['/yt first', 'second']);
  await expect(alice.page.locator('.msg-roll'), 'an edit rolls for nothing').toHaveCount(0);
  await expect(alice.composer).toHaveValue('half written');
  await expect(alice.staged).toHaveCount(1);

  // Saved as it was, nothing goes; another room on screen ends it.
  const sent = changesUp(alice).length;
  await pencil(await openBar(lineOf(alice, 'second'))).click();
  await alice.composer.press('Enter');
  await expect(editing(alice)).toHaveCount(0);
  await pencil(await openBar(lineOf(alice, 'second'))).click();
  await expect(editing(alice)).toHaveCount(1);
  await alice.selectRoom('Other');
  await expect(editing(alice)).toHaveCount(0);
  await expect(alice.composer).toHaveValue('half written');
  expect(changesUp(alice).length).toBe(sent);
  expect(sent).toBe(1);
  // One deleted while it is edited: the edit goes with it.
  await alice.selectRoom(crowd.room.name);
  await pencil(await openBar(lineOf(alice, 'second'))).click();
  await remove(lineOf(alice, 'second'));
  await expect(editing(alice)).toHaveCount(0);
  await expect(alice.composer).toHaveValue('half written');
});

test('under a pointer the bin asks in its place, and only a second click on it deletes', async ({ crowd }) => {
  const alice = await crowd.open('Alice', { viewport: { width: 1600, height: 800 } });
  await alice.say('Test');
  await alice.say('the newest');
  for (const width of [1600, 1000]) {
    await alice.page.setViewportSize({ width, height: 800 });
    const line = lineOf(alice, 'Test');
    const bar = await openBar(line);
    await expect(bin(bar)).toBeVisible();
    expect(await bar.locator('button:not(.react-more, .act)').allTextContents()).toEqual(QUICK_REACTIONS);
    const [open, at] = [(await bar.boundingBox())!, (await bin(bar).boundingBox())!];
    // A double click is one tap: it asks. Clicked in the page, where a slow machine cannot draw the two apart.
    await bin(bar).evaluate(async (b: HTMLElement) => { b.click(); await new Promise((r) => setTimeout(r, 20)); b.click(); });
    await expect(surely(bar)).toBeVisible();
    await expect(bar).toContainText('Delete for everyone?');
    expect((await bar.boundingBox())!, 'the bar as it was').toEqual(open);
    expect((await surely(bar).boundingBox())!, 'the bin where it was').toEqual(at);
    await expect(bar.getByRole('button', { name: 'React with 👍', exact: true })).toBeHidden();
    // Off the bar it asks no more: the next click asks again.
    await line.hover({ position: { x: 4, y: 4 } });
    await openBar(line);
    await expect(bin(bar)).toBeVisible();
    await expect(bar).not.toContainText('Delete for everyone?');
  }
  expect(await texts(alice)).toEqual(['Test', 'the newest']);
  await remove(lineOf(alice, 'Test'));
  expect(await texts(alice)).toEqual(['the newest']);
});

test('on a phone the pencil and the bin are in the bar a tap brings up, all of it on the screen', async ({ crowd }) => {
  const alice = await crowd.open('Alice', { viewport: PHONE, hasTouch: true });
  const bob = await crowd.open('Bob');
  const longer = 'a longer line, to have the bar as far right as it goes on a phone';
  for (const t of ['hello', longer]) {
    await alice.composer.fill(t);
    await alice.sendButton.tap(); // Enter breaks the line on a phone
    await expect(lineOf(alice, t)).toHaveCount(1);
    await expect(lineOf(alice, t)).not.toHaveClass(/msg-pending/);
  }
  const long = lineOf(alice, longer);
  await long.locator('.msg-text').tap();
  const box = (await long.locator('.msg-acts').boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(PHONE.width);
  await bin(long.locator('.msg-acts')).tap();
  await expect(surely(long.locator('.msg-acts'))).toBeVisible();
  // A tap elsewhere is no yes.
  await lineOf(alice, 'hello').locator('.msg-text').tap();
  await expect(long.locator('.msg-acts')).toBeHidden();
  await pencil(lineOf(alice, 'hello').locator('.msg-acts')).tap();
  await expect(alice.composer).toBeFocused();
  await expect(alice.composer).toHaveValue('hello');
  await alice.composer.fill('hello all');
  await save(alice).tap();
  await expect.poll(() => texts(bob)).toEqual(['hello all', longer]);
  await long.locator('.msg-text').tap();
  await bin(long.locator('.msg-acts')).tap();
  await yes(long.locator('.msg-acts'), 'tap');
  await expect.poll(() => texts(bob)).toEqual(['hello all']);
});

test('ADR 0011: a private conversation\'s lines are edited and deleted as a room\'s, and the friend sees it there', async ({ crowd }) => {
  const alice = await crowd.open('Alice');
  const bob = await crowd.open('Bob');
  await alice.settledOnline('Bob');
  await alice.face('Bob').locator('button.avatar').click();
  await expect(alice.page.locator('.private-head')).toContainText('Bob');
  for (const t of ['just us', 'and nobody else']) {
    await alice.composer.fill(t);
    await alice.composer.press('Enter');
    await expect(lineOf(alice, t)).toHaveCount(1);
    await expect(lineOf(alice, t)).not.toHaveClass(/msg-pending/);
  }
  const dms = bob.page.locator('aside.side details.dms');
  await dms.evaluate((el: HTMLDetailsElement) => { el.open = true; });
  await dms.locator('li', { hasText: 'Alice' }).locator('button.avatar').click();
  await expect.poll(() => texts(bob)).toEqual(['just us', 'and nobody else']);
  await alice.composer.press('ArrowUp');
  await expect(alice.composer).toHaveValue('and nobody else');
  await alice.composer.fill('and no one else');
  await alice.composer.press('Enter');
  await remove(lineOf(alice, 'just us'));
  await expect.poll(() => texts(bob)).toEqual(['and no one else']);
  expect(await marked(bob)).toEqual(['and no one else']);
  // Back in the room, the composer is the room's.
  await alice.composer.press('ArrowUp');
  await expect(editing(alice)).toHaveCount(1);
  await alice.page.locator('.private-head .chat-back').click();
  await expect(editing(alice)).toHaveCount(0);
  await expect(alice.composer).toHaveValue('');
});
