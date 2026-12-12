import { expect, newSecret, test, type Friend } from './fixtures';
import { QUICK_REACTIONS } from '../src/core/reaction';

// Reactions (ADR 0015): emoji under a text or a file, sealed like a text, kept and synced like one. These pin what each
// friend sees under a line, how a pointer and a finger put them there, and that they are never news.

const PHONE = { width: 390, height: 844 };

/** The chat on screen: the room's, or the private conversation over it. */
const chatOf = (f: Friend) => f.page.locator('.chat:not([hidden])');
/** The line on screen that says `text`. */
const lineOf = (f: Friend, text: string) => chatOf(f).locator('.chat-log .msg').filter({ has: f.page.locator('.msg-text').getByText(text, { exact: true }) });
/** The chips under that line: the emoji, how many, whether mine is among them, and who (the tooltip). */
async function chips(f: Friend, text: string): Promise<string[]> {
  return lineOf(f, text).locator('.react-chip').evaluateAll((els) => els.map((e) =>
    `${e.querySelector('.react-emoji')!.textContent} ${e.querySelector('.react-count')!.textContent}${e.getAttribute('aria-pressed') === 'true' ? ' mine' : ''}: ${e.getAttribute('title')}`));
}
/** The emoji of a line's bar, in order, the picker's button left out. */
const bar = (f: Friend, text: string) => lineOf(f, text).locator('.msg-acts button:not(.react-more)').allTextContents();
/** Reacts to a line from its bar, as a pointer does: over the line, then a click on the emoji. */
async function react(f: Friend, text: string, emoji: string): Promise<void> {
  await lineOf(f, text).locator('.msg-text').hover();
  await lineOf(f, text).locator('.msg-acts').getByRole('button', { name: `React with ${emoji}`, exact: true }).click();
}
/** Reacts with any emoji, found in the picker by name; Enter takes the first match. */
async function reactFromPicker(f: Friend, text: string, name: string): Promise<void> {
  await lineOf(f, text).locator('.msg-text').hover();
  await lineOf(f, text).locator('.react-more').click();
  const picker = chatOf(f).locator('.emoji-picker');
  await expect(picker).toBeVisible();
  await picker.locator('.emoji-search').fill(name);
  await picker.locator('.emoji-search').press('Enter');
  await expect(picker).toBeHidden();
}

test('a reaction from the bar reaches everyone with who put it there, a tap on its chip adds mine or takes it back, and it is never news', async ({ crowd }) => {
  const other = { secret: newSecret(), name: 'Other' };
  const alice = await crowd.open('Alice', { rooms: [crowd.room, other] });
  const bob = await crowd.open('Bob');
  const carol = await crowd.open('Carol');
  await alice.say('lunch?');
  await expect.poll(() => bob.chatTexts()).toEqual(['lunch?']);
  // Alice reads another room: a reaction to her text counts nothing there and plays no cue.
  await alice.selectRoom('Other');
  const cues = await alice.cues();

  await react(bob, 'lunch?', '👍');
  await expect.poll(() => chips(bob, 'lunch?')).toEqual(['👍 1 mine: You']);
  await expect.poll(() => chips(carol, 'lunch?')).toEqual(['👍 1: Bob']);
  await carol.page.locator('.react-chip').click();
  await expect.poll(() => chips(carol, 'lunch?')).toEqual(['👍 2 mine: Bob, you']);
  await expect.poll(() => chips(bob, 'lunch?')).toEqual(['👍 2 mine: You, Carol']);
  // A second emoji goes after the first; Bob's chip tapped again takes his back.
  await react(carol, 'lunch?', '😂');
  await bob.page.locator('.react-chip', { hasText: '👍' }).click();
  await expect.poll(() => chips(bob, 'lunch?')).toEqual(['👍 1: Carol', '😂 1: Carol']);
  await expect.poll(() => chips(carol, 'lunch?')).toEqual(['👍 1 mine: You', '😂 1 mine: You']);

  // All four came to Alice, in the room she is not reading: no count, no cue.
  await expect.poll(() => alice.wire.log.filter((f) => f.dir === 'down' && f.frame.startsWith('{"t":"react"')).length).toBe(4);
  await expect(alice.page.locator('button.room-name', { hasText: crowd.room.name }).locator('.unread')).toHaveCount(0);
  expect(await alice.cues(), 'a reaction plays no cue').toBe(cues);
  await alice.selectRoom(crowd.room.name);
  await expect.poll(() => chips(alice, 'lunch?')).toEqual(['👍 1: Carol', '😂 1: Carol']);
  // The Room passed them on as it does texts, sealed: no emoji and no line in the clear on the wire.
  expect(bob.wire.log.filter((f) => f.dir === 'up' && f.frame.startsWith('{"t":"react"')).length).toBeGreaterThanOrEqual(2);
  for (const f of [...bob.wire.log, ...carol.wire.log]) expect(f.frame).not.toMatch(/👍|😂/);
});

test('the bar holds the quick emoji, then my two most recent others; any other comes from the picker', async ({ crowd }) => {
  const alice = await crowd.open('Alice');
  const bob = await crowd.open('Bob');
  await alice.say('we won');
  await lineOf(bob, 'we won').locator('.msg-text').hover();
  await expect.poll(() => bar(bob, 'we won')).toEqual(QUICK_REACTIONS);
  await reactFromPicker(bob, 'we won', 'party popper');
  await expect.poll(() => chips(alice, 'we won')).toEqual(['🎉 1: Bob']);
  await reactFromPicker(bob, 'we won', 'folded hands');
  await reactFromPicker(bob, 'we won', 'rocket');
  // A quick one used again does not push them out.
  await react(bob, 'we won', '👍');
  await expect.poll(() => chips(alice, 'we won')).toEqual(['🎉 1: Bob', '🙏 1: Bob', '🚀 1: Bob', '👍 1: Bob']);
  await lineOf(bob, 'we won').locator('.msg-text').hover();
  await expect.poll(() => bar(bob, 'we won')).toEqual([...QUICK_REACTIONS, '🚀', '🙏']);
  // Picked again from the picker, one that is mine already stays: the picker only ever puts one there.
  await reactFromPicker(bob, 'we won', 'rocket');
  await expect.poll(() => chips(bob, 'we won')).toEqual(['🎉 1 mine: You', '🙏 1 mine: You', '🚀 1 mine: You', '👍 1 mine: You']);
  await bob.page.reload();
  await bob.connected();
  await lineOf(bob, 'we won').locator('.msg-text').hover();
  await expect.poll(() => bar(bob, 'we won'), { message: 'kept over a reload' }).toEqual([...QUICK_REACTIONS, '🚀', '🙏']);
});

test('ADR 0009: reactions are kept over a reload, and come from the server to a friend who was away', async ({ crowd }) => {
  const alice = await crowd.open('Alice');
  const bob = await crowd.open('Bob');
  await alice.say('hi all');
  await alice.attach({ name: 'notes.zip', mimeType: 'application/zip', buffer: Buffer.from('zip') });
  await expect(bob.page.locator('.chat-log .att-card .att-name')).toHaveText(['notes.zip']);
  await react(bob, 'hi all', '❤️');
  // A file's line takes them too.
  await bob.page.locator('.chat-log .msg', { has: bob.page.locator('.att-card') }).hover();
  await bob.page.locator('.chat-log .msg', { has: bob.page.locator('.att-card') }).locator('.msg-acts').getByRole('button', { name: 'React with 🔥', exact: true }).click();
  const fileChips = (f: Friend) => f.page.locator('.chat-log .msg', { has: f.page.locator('.att-card') }).locator('.react-chip').allTextContents();
  await expect.poll(() => chips(alice, 'hi all')).toEqual(['❤️ 1: Bob']);
  await expect.poll(() => fileChips(alice)).toEqual(['🔥1']);

  // Carol was away: the server brings the texts, and the reactions with them.
  const carol = await crowd.open('Carol');
  await expect.poll(() => chips(carol, 'hi all')).toEqual(['❤️ 1: Bob']);
  await expect.poll(() => fileChips(carol)).toEqual(['🔥1']);
  // Kept here: back after a reload with no server to bring them again.
  await expect.poll(() => alice.page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => { const r = indexedDB.open('dave'); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
    try {
      const keys = await new Promise<IDBValidKey[]>((resolve, reject) => { const r = db.transaction('kv').objectStore('kv').getAllKeys(); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
      const key = keys.find((k) => String(k).startsWith('reactions:'));
      if (!key) return 0;
      return new Promise<number>((resolve, reject) => { const r = db.transaction('kv').objectStore('kv').get(key); r.onsuccess = () => resolve((r.result as unknown[]).length); r.onerror = () => reject(r.error); });
    } finally { db.close(); }
  })).toBe(2);
  await alice.wire.cut();
  await alice.page.reload();
  await expect.poll(() => chips(alice, 'hi all')).toEqual(['❤️ 1: Bob']);
  await expect.poll(() => fileChips(alice)).toEqual(['🔥1']);
  alice.wire.restore();
  await alice.connected();
  // Taken back while Carol is away: she finds it gone when she comes.
  await carol.wire.cut();
  await bob.page.locator('.react-chip', { hasText: '❤️' }).click();
  await expect.poll(() => chips(alice, 'hi all')).toEqual([]);
  carol.wire.restore();
  await carol.connected();
  await expect.poll(() => chips(carol, 'hi all')).toEqual([]);
  await expect.poll(() => fileChips(carol)).toEqual(['🔥1']);
});

test('on a phone a tap on a line shows its bar, a tap elsewhere hides it, and a chip held says who put it there', async ({ crowd }) => {
  const alice = await crowd.open('Alice');
  const bob = await crowd.open('Bob', { viewport: PHONE, hasTouch: true });
  await alice.say('first');
  await alice.say('second');
  await expect.poll(() => bob.chatTexts()).toEqual(['first', 'second']);
  const barOf = (text: string) => lineOf(bob, text).locator('.msg-acts');
  await expect(barOf('second')).toBeHidden();
  await lineOf(bob, 'second').locator('.msg-text').tap();
  await expect(barOf('second')).toBeVisible();
  // As wide as the phone allows: the quick emoji and the picker's button, inside the screen.
  const box = (await barOf('second').boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(PHONE.width);
  // Another line takes it over; the same line again puts it away.
  await lineOf(bob, 'first').locator('.msg-text').tap();
  await expect(barOf('second')).toBeHidden();
  await expect(barOf('first')).toBeVisible();
  await lineOf(bob, 'first').locator('.msg-text').tap();
  await expect(barOf('first')).toBeHidden();

  await lineOf(bob, 'second').locator('.msg-text').tap();
  await barOf('second').getByRole('button', { name: 'React with ❤️', exact: true }).tap();
  await expect(barOf('second'), 'gone once used').toBeHidden();
  await expect.poll(() => chips(alice, 'second')).toEqual(['❤️ 1: Bob']);
  await react(alice, 'second', '❤️');
  await expect.poll(() => chips(bob, 'second')).toEqual(['❤️ 2 mine: You, Alice']);

  // Held, the chip says who put it there, and the hold changes nothing; a tap elsewhere puts it away.
  const chip = lineOf(bob, 'second').locator('.react-chip');
  await chip.dispatchEvent('pointerdown', { pointerType: 'touch', isPrimary: true });
  await expect(lineOf(bob, 'second').locator('.react-who')).toHaveText('❤️ You, Alice');
  await chip.dispatchEvent('pointerup', { pointerType: 'touch', isPrimary: true });
  await chip.dispatchEvent('click');
  await expect.poll(() => chips(bob, 'second')).toEqual(['❤️ 2 mine: You, Alice']);
  await lineOf(bob, 'first').locator('.msg-text').tap();
  await expect(lineOf(bob, 'second').locator('.react-who')).toHaveCount(0);
  // A short tap on the chip takes mine back.
  await chip.tap();
  await expect.poll(() => chips(alice, 'second')).toEqual(['❤️ 1 mine: You']);
});

// Owner, 2026-12-12: on a wide window the bar came up at the far side of the log, a screen's width away from a short line.
test('on a wide window the bar comes up just past the line it is for, over no words, inside the log', async ({ crowd }) => {
  const alice = await crowd.open('Alice', { viewport: { width: 1600, height: 800 } });
  const log = (await chatOf(alice).locator('.chat-log').boundingBox())!;
  /** The bar of the line that says `text`, as a pointer over it shows it, and where that line's words end. */
  async function barOf(text: string) {
    const line = lineOf(alice, text);
    await line.locator('.msg-text').hover();
    await expect(line.locator('.msg-acts')).toBeVisible();
    const box = (await line.locator('.msg-acts').boundingBox())!;
    expect(box.x + box.width, 'inside the log').toBeLessThanOrEqual(log.x + log.width);
    return { box, ends: await line.locator(':scope > .msg-from, :scope > .msg-at, :scope > .msg-text').evaluateAll((els) => Math.max(...els.map((e) => e.getBoundingClientRect().right))) };
  }
  await alice.say('Test');
  const first = await barOf('Test');
  expect(first.box.x, 'just past the line').toBeGreaterThanOrEqual(first.ends);
  expect(first.box.x - first.ends, 'just past the line').toBeLessThan(40);

  // Under a longer line, it reaches over that line's foot, its chips there too: just past its words, not over them.
  const before = 'a longer line before it, which goes on for a while';
  await alice.say(before);
  await react(alice, before, '👍');
  await expect.poll(() => chips(alice, before)).toEqual(['👍 1 mine: You']);
  await alice.say('Test again');
  const { box } = await barOf('Test again');
  const above = (await lineOf(alice, before).locator('.msg-text').boundingBox())!;
  const clear = box.y >= above.y + above.height || box.x >= above.x + above.width;
  expect(clear, 'over none of the words above').toBe(true);
  expect(box.x - (above.x + above.width), 'just past them').toBeLessThan(40);
});

test('ADR 0011: a reaction in a private conversation shows by who put it there, and stays out of the room', async ({ crowd }) => {
  const alice = await crowd.open('Alice');
  const bob = await crowd.open('Bob');
  await alice.settledOnline('Bob');
  await alice.page.locator('aside.side ul.plist.visitors li', { hasText: 'Bob' }).first().locator('.nm').click();
  await alice.page.locator('.profile .profile-message').click();
  await expect(alice.page.locator('.private-head')).toContainText('Bob');
  await alice.composer.fill('just us');
  await alice.composer.press('Enter');
  await expect(lineOf(alice, 'just us')).toHaveCount(1);
  await expect(lineOf(alice, 'just us')).not.toHaveClass(/msg-pending/);
  const dms = bob.page.locator('aside.side details.dms');
  await dms.evaluate((el: HTMLDetailsElement) => { el.open = true; });
  await dms.locator('li', { hasText: 'Alice' }).locator('button.avatar').click();
  await expect(bob.page.locator('.private-head')).toContainText('Alice');
  await react(bob, 'just us', '😮');
  await expect.poll(() => chips(alice, 'just us')).toEqual(['😮 1: Bob']);
  await expect.poll(() => chips(bob, 'just us')).toEqual(['😮 1 mine: You']);
  await react(alice, 'just us', '😮');
  await expect.poll(() => chips(bob, 'just us')).toEqual(['😮 2 mine: You, Alice']);
  await alice.page.locator('.private-back').click();
  await expect(alice.page.locator('.chat:not(.private) .react-chip')).toHaveCount(0);
});
