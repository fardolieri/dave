import { randomBytes } from 'node:crypto';
import { expect, needHooks, newSecret, openMenu, openRoomMenu, test, type Crowd, type Friend, type FriendOptions } from './fixtures';
import { roomIdOf } from '../src/core/rooms';

// Notifications of private messages (ADR 0017), and the rooms of a phone in a pocket. No test reaches a push service: the
// browser's subscription and the Worker's part between two browsers are played here, and what the Worker does is
// test/push.test.ts's. The rest is real: the passes friends give each other, when a push goes out, the service worker that
// takes it, its sync with the Room, and the notification in the browser.

type Push = { pass: string; hint: string; at: number };
/** A friend whose browser can take pushes and has not been asked. What it pushes to others is kept in `pushes`. */
async function openWithPushes(crowd: Crowd, name: string, options: Partial<FriendOptions> = {}): Promise<{ friend: Friend; pushes: Push[] }> {
  const friend = await crowd.open(name, { unaskedNotes: true, ...options, connect: false });
  const pushes: Push[] = [];
  // Every pass as the Worker makes them: one length, and nothing to tell whose they are but here.
  const passFor = (n: number) => Buffer.from(`${name} ${n} `.padEnd(1052, '.')).toString('base64url');
  let made = 0;
  await friend.context.route(/\/push\/key$/, (r) => r.fulfill({ json: { key: Buffer.concat([Buffer.from([4]), Buffer.alloc(64, 7)]).toString('base64url') } }));
  await friend.context.route(/\/push\/passes$/, (r) => r.fulfill({ json: { passes: Array.from({ length: 32 }, () => passFor(made++)) } }));
  await friend.context.route(/\/push\/send$/, (r) => { pushes.push({ ...(r.request().postDataJSON() as { pass: string; hint: string }), at: Date.now() }); return r.fulfill({ status: 204 }); });
  await friend.context.grantPermissions(['notifications']);
  // Granted for the service worker, which shows real notifications; the page asks first, as in a browser never asked.
  await friend.context.addInitScript(({ endpoint, p256dh, auth }) => {
    const ask = 'e2e.notifications';
    Object.defineProperty(Notification, 'permission', { get: () => localStorage.getItem(ask) ?? 'default' });
    Notification.requestPermission = () => {
      const answer = (localStorage.getItem('e2e.answer') ?? 'granted') as NotificationPermission;
      if (!navigator.userActivation?.isActive) throw new Error('asked without a click');
      localStorage.setItem(ask, answer);
      return Promise.resolve(answer);
    };
    const sub = () => (localStorage.getItem('e2e.sub') ? { endpoint, options: {}, toJSON: () => ({ endpoint, keys: { p256dh, auth } }), unsubscribe: () => { localStorage.removeItem('e2e.sub'); return Promise.resolve(true); } } : null);
    PushManager.prototype.getSubscription = () => Promise.resolve(sub() as unknown as PushSubscription | null);
    PushManager.prototype.subscribe = () => { localStorage.setItem('e2e.sub', '1'); return Promise.resolve(sub() as unknown as PushSubscription); };
  }, { endpoint: `https://fcm.googleapis.com/fcm/send/${randomBytes(8).toString('hex')}`, p256dh: Buffer.concat([Buffer.from([4]), randomBytes(64)]).toString('base64url'), auth: randomBytes(16).toString('base64url') });
  await friend.open();
  await friend.connected();
  return { friend, pushes };
}
const dialog = (f: Friend) => f.page.locator('dialog.notes[open]');
/** At the top of the conversation on screen: struck through, and called so, where its friend does not notify me. */
const bell = (f: Friend, name: 'Notifications' | 'Notifications off') => f.page.locator('.private-head').getByRole('button', { name, exact: true });
const all = (f: Friend) => dialog(f).getByRole('checkbox', { name: 'Direct messages' });
/** What the notifications in the dialog's three pictures say. */
const looks = (f: Friend) => dialog(f).locator('.note-card').evaluateAll((cards) => cards.map((c) => [...c.querySelectorAll('b, span')].map((e) => e.textContent)));
const PIZZA = [['Bob', 'Pizza tonight?'], ['Bob', 'New message'], ['Dave', 'New message']];
async function openConversation(f: Friend, name: string): Promise<void> {
  await f.settledOnline(name);
  await f.face(name).locator('button.avatar').click();
  await expect(f.page.locator('.private-head')).toContainText(name);
}
/** My choices as the service worker reads them. */
const setup = (f: Friend) => f.page.evaluate(() => new Promise<{ on: boolean | null; preview: string }>((resolve, reject) => {
  const open = indexedDB.open('dave', 1);
  open.onerror = () => reject(open.error);
  open.onsuccess = () => { const get = open.result.transaction('kv').objectStore('kv').get('pushSetup'); get.onsuccess = () => { open.result.close(); const { on, preview } = get.result as { on: boolean | null; preview: string }; resolve({ on, preview }); }; };
}));
/** As in update.spec.ts, wait for the worker to take the page. A failed install never settles serviceWorker.ready. */
const serviceWorker = (f: Friend) => expect.poll(() => f.page.evaluate(() => navigator.serviceWorker.controller !== null), { message: 'a service worker serves the page' }).toBe(true);
const passesOut = (f: Friend) => f.wire.log.filter((l) => l.dir === 'up' && l.frame.startsWith('{"t":"pass"')).length;
const passesIn = (f: Friend) => f.wire.log.filter((l) => l.dir === 'down' && l.frame.startsWith('{"t":"pass"')).length;
/** Opens the conversation and says yes; the friend has a pass then. */
async function enable(f: Friend, name: string): Promise<void> {
  await serviceWorker(f);
  await openConversation(f, name);
  await dialog(f).getByRole('button', { name: 'Enable' }).click();
  await expect(bell(f, 'Notifications')).toBeVisible();
  await expect.poll(() => passesOut(f), { message: 'a pass given' }).toBeGreaterThan(0);
}
async function say(f: Friend, text: string): Promise<void> {
  await f.composer.fill(text);
  await f.composer.press('Enter');
  await expect(f.page.locator('.chat.private .msg:not(.msg-pending) .msg-text', { hasText: text })).toBeVisible();
}
/** The page made to look hidden, as in the soak run: Playwright's never are. */
const hide = (f: Friend, hidden: boolean) => f.page.evaluate((hidden) => {
  Object.defineProperty(document, 'visibilityState', { value: hidden ? 'hidden' : 'visible', configurable: true });
  Object.defineProperty(document, 'hidden', { value: hidden, configurable: true });
  document.dispatchEvent(new Event('visibilitychange', { bubbles: true }));
}, hidden);

test('notifications are asked about once, as I open a conversation, and are behind its bell from then on', async ({ crowd }) => {
  const bob = await crowd.open('Bob');
  const { friend: alice } = await openWithPushes(crowd, 'Alice');
  await serviceWorker(alice);
  await alice.settledOnline('Bob');
  await expect(dialog(alice), 'not on startup').toHaveCount(0);
  // My own page is no conversation.
  await alice.face('Alice').locator('button.avatar').click();
  await alice.page.waitForTimeout(500);
  await expect(dialog(alice)).toHaveCount(0);
  await openConversation(alice, 'Bob');
  await expect(dialog(alice)).toContainText('Get notified when a friend writes you, even with Dave closed?');
  await expect(dialog(alice).getByRole('checkbox'), 'only the question and what they show').toHaveCount(0);
  await expect(dialog(alice).getByRole('radio', { name: 'Sender and message', exact: true })).toBeChecked();
  expect(await looks(alice)).toEqual(PIZZA);
  await dialog(alice).getByRole('button', { name: 'Not now' }).click();
  await expect(dialog(alice)).toHaveCount(0);
  await expect(bell(alice, 'Notifications off')).toBeVisible();
  await alice.page.reload();
  await alice.connected();
  await openConversation(alice, 'Bob');
  await alice.page.waitForTimeout(1_000);
  await expect(dialog(alice), 'not again').toHaveCount(0);

  await openMenu(alice.page);
  await expect(alice.page.locator('#side-menu').getByRole('button', { name: 'New room' })).toBeVisible();
  await expect(alice.page.locator('#side-menu').getByRole('button', { name: 'Notifications' }), 'in one place only').toHaveCount(0);
  await alice.page.keyboard.press('Escape');
  await bell(alice, 'Notifications off').click();
  await expect(all(alice)).not.toBeChecked();
  await expect(dialog(alice).getByRole('radio')).toHaveCount(0);
  await all(alice).check();
  // Each choice shows the notification it would get, with the friend whose bell it is.
  await expect(dialog(alice).getByRole('radio', { name: 'Sender and message', exact: true })).toBeChecked();
  expect(await looks(alice)).toEqual(PIZZA);
  await dialog(alice).getByRole('radio', { name: 'Hide sender and message' }).check();
  await dialog(alice).getByRole('button', { name: 'Close' }).click();
  await expect.poll(() => passesIn(bob), { message: 'Bob has a pass' }).toBe(1);

  // Muted, Bob's app is told, and the setting stays over a reload.
  const his = dialog(alice).getByRole('checkbox', { name: 'From Bob' });
  await bell(alice, 'Notifications').click();
  await his.uncheck();
  await expect(his).not.toBeChecked();
  await expect.poll(() => passesIn(bob)).toBe(2);
  await alice.page.reload();
  await alice.connected();
  await openConversation(alice, 'Bob');
  await bell(alice, 'Notifications off').click();
  await expect(all(alice)).toBeChecked();
  await expect(his).not.toBeChecked();
  await his.check();
  await expect.poll(() => passesIn(bob)).toBe(3);
  await expect(dialog(alice).getByRole('radio', { name: 'Hide sender and message' })).toBeChecked();
  await all(alice).uncheck();
  await expect(all(alice)).not.toBeChecked();
  await expect(his).toHaveCount(0);
  await dialog(alice).getByRole('button', { name: 'Close' }).click();
  await expect(bell(alice, 'Notifications off')).toBeVisible();
  await expect.poll(() => passesIn(bob), { message: 'Bob is told' }).toBe(4);
});

test('what a notification may say is chosen in the question itself, and holds from the first one on', async ({ crowd }) => {
  const bob = await crowd.open('Bob');
  const { friend: alice } = await openWithPushes(crowd, 'Alice');
  await serviceWorker(alice);
  await openConversation(alice, 'Bob');
  await dialog(alice).getByRole('radio', { name: 'Hide sender and message' }).check();
  await dialog(alice).getByRole('button', { name: 'Enable' }).click();
  await expect(dialog(alice)).toHaveCount(0);
  await expect.poll(() => passesIn(bob), { message: 'Bob has a pass' }).toBe(1);
  // What the service worker goes by, on disk before Bob could have written.
  expect(await setup(alice)).toEqual({ on: true, preview: 'private' });
  await bell(alice, 'Notifications').click();
  await expect(dialog(alice).getByRole('radio', { name: 'Hide sender and message' })).toBeChecked();
});

test('Enable waits for the choice in the question to be written, and one that cannot be is said and shown first', async ({ crowd }) => {
  const bob = await crowd.open('Bob');
  const { friend: alice } = await openWithPushes(crowd, 'Alice');
  await serviceWorker(alice);
  await openConversation(alice, 'Bob');
  const enableIt = dialog(alice).getByRole('button', { name: 'Enable' });
  await expect(enableIt).toBeEnabled();
  // The disk is busy, and then has no room.
  alice.expectWarning(/push setup not kept/);
  await alice.page.evaluate(async () => {
    const w = window as unknown as { busy: boolean; full: boolean };
    w.busy = w.full = true;
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (this: IDBObjectStore, value: unknown, key?: IDBValidKey) {
      if (key !== 'pushSetup' || !w.full) return put.call(this, value, key);
      this.transaction.abort();
      return {} as IDBRequest<IDBValidKey>;
    };
    const db = await new Promise<IDBDatabase>((resolve, reject) => { const open = indexedDB.open('dave', 1); open.onsuccess = () => resolve(open.result); open.onerror = () => reject(open.error); });
    const store = db.transaction('kv', 'readwrite').objectStore('kv');
    const hold = (): void => { if (w.busy) store.get('none').onsuccess = hold; else db.close(); };
    hold();
  });
  await dialog(alice).getByRole('radio', { name: 'Hide sender and message' }).click();
  await expect(enableIt).toBeDisabled();
  await alice.page.evaluate(() => { (window as unknown as { busy: boolean }).busy = false; });
  await expect(dialog(alice)).toContainText("Couldn't save that. Try again.");
  await expect(dialog(alice).getByRole('radio', { name: 'Sender and message', exact: true })).toBeChecked();
  await expect(enableIt).toBeEnabled();
  await alice.page.evaluate(() => { (window as unknown as { full: boolean }).full = false; });
  await dialog(alice).getByRole('radio', { name: 'Hide sender and message' }).check();
  await expect(dialog(alice)).not.toContainText("Couldn't save that");
  await enableIt.click();
  await expect.poll(() => passesIn(bob), { message: 'Bob has a pass' }).toBe(1);
  expect(await setup(alice)).toEqual({ on: true, preview: 'private' });
});

test('a browser that allows notifications already has them on without a question, and off once I say so', async ({ crowd }) => {
  const bob = await crowd.open('Bob');
  const { friend: alice } = await openWithPushes(crowd, 'Alice');
  await serviceWorker(alice);
  // Allowed in the browser's own settings, while the app was closed.
  await alice.page.evaluate(() => localStorage.setItem('e2e.notifications', 'granted'));
  await alice.page.reload();
  await alice.connected();
  await expect.poll(() => passesIn(bob), { message: 'Bob has a pass' }).toBe(1);
  await openConversation(alice, 'Bob');
  await expect(dialog(alice)).toHaveCount(0);
  await bell(alice, 'Notifications').click();
  await all(alice).uncheck();
  await expect.poll(() => passesIn(bob)).toBe(2);
  await alice.page.reload();
  await alice.connected();
  await openConversation(alice, 'Bob');
  await alice.page.waitForTimeout(1_500);
  await expect(bell(alice, 'Notifications off'), 'still off').toBeVisible();
  expect(passesIn(bob)).toBe(2);
});

test('a friend who is away keeps their name in notifications; with the last room forgotten there are none any more: the subscription and what the worker had are gone', async ({ crowd }) => {
  const { friend: alice } = await openWithPushes(crowd, 'Alice');
  const bob = await crowd.open('Bob');
  await enable(alice, 'Bob');
  const left = () => alice.page.evaluate(() => new Promise<[boolean, boolean]>((resolve, reject) => {
    const open = indexedDB.open('dave', 1);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => { const get = open.result.transaction('kv').objectStore('kv').get('pushSetup'); get.onsuccess = () => { open.result.close(); resolve([localStorage.getItem('e2e.sub') !== null, !!(get.result as { pairs: unknown[] } | undefined)?.pairs.length]); }; };
  }));
  await expect.poll(left).toEqual([true, true]);
  // Nobody lists him on the next page, nor has he written: his first message is to come from him all the same.
  const called = () => alice.page.evaluate(() => new Promise<string[]>((resolve) => {
    const open = indexedDB.open('dave', 1);
    open.onsuccess = () => { const get = open.result.transaction('kv').objectStore('kv').get('pushSetup'); get.onsuccess = () => { open.result.close(); resolve((get.result as { pairs: Array<{ friend: { name: string } }> }).pairs.map((p) => p.friend.name)); }; };
  }));
  await expect.poll(called).toEqual(['Bob']);
  await bob.page.close();
  await expect.poll(() => alice.online()).not.toContain('Bob');
  await alice.page.reload();
  await alice.connected();
  await alice.page.waitForTimeout(1_500);
  expect(await called()).toEqual(['Bob']);
  await alice.selectRoom(crowd.room.name);
  alice.page.once('dialog', (d) => void d.accept());
  await openRoomMenu(alice.page);
  await alice.page.getByRole('button', { name: `Forget ${crowd.room.name}` }).click();
  await expect.poll(left).toEqual([false, false]);
});

test('the browser\'s question closed without an answer leaves the box in the settings unchecked, and it can be asked again', async ({ crowd }) => {
  await crowd.open('Bob');
  const { friend: alice } = await openWithPushes(crowd, 'Alice');
  await serviceWorker(alice);
  await alice.page.evaluate(() => localStorage.setItem('e2e.answer', 'default'));
  await openConversation(alice, 'Bob');
  await dialog(alice).getByRole('button', { name: 'Not now' }).click();
  await bell(alice, 'Notifications off').click();
  const on = all(alice);
  await on.click();
  await expect.poll(() => alice.page.evaluate(() => localStorage.getItem('e2e.notifications'))).toBe('default');
  await expect(on).not.toBeChecked();
  await alice.page.evaluate(() => localStorage.setItem('e2e.answer', 'granted'));
  await on.click();
  await expect(dialog(alice).getByRole('radio', { name: 'Sender and message', exact: true })).toBeChecked();
  await expect(on).toBeChecked();
});

test('a browser that says no is not asked again, and the settings say how to undo it', async ({ crowd }) => {
  await crowd.open('Bob');
  const { friend: alice } = await openWithPushes(crowd, 'Alice');
  await alice.page.evaluate(() => localStorage.setItem('e2e.answer', 'denied'));
  // The question needs a registration. Saying no never waits for the offline copy or subscribes.
  await expect.poll(() => alice.page.evaluate(async () => !!(await navigator.serviceWorker.getRegistration()))).toBe(true);
  await openConversation(alice, 'Bob');
  await dialog(alice).getByRole('button', { name: 'Enable' }).click();
  await bell(alice, 'Notifications off').click();
  await expect(dialog(alice)).toContainText('Blocked by your browser');
  await expect(all(alice)).toBeDisabled();
  await dialog(alice).getByRole('button', { name: 'Close' }).click();
  expect(passesOut(alice)).toBe(0);
});

test('a conversation opened before the server can be asked gets its bell once there is a connection', async ({ crowd }) => {
  await crowd.open('Bob');
  const { friend: alice } = await openWithPushes(crowd, 'Alice');
  let away = true;
  let asked = 0;
  // A page of the network's own, as before a hotel's sign-in.
  await alice.context.route(/\/push\/key$/, (r) => { asked++; return away ? r.fulfill({ contentType: 'text/html', body: 'Sign in' }) : r.fallback(); });
  await serviceWorker(alice);
  await openConversation(alice, 'Bob');
  await expect.poll(() => asked).toBeGreaterThan(0);
  await alice.page.waitForTimeout(500);
  await expect(alice.page.locator('.private-head .notes-bell')).toHaveCount(0);
  away = false;
  await alice.wire.cut();
  alice.wire.restore();
  await expect(bell(alice, 'Notifications off')).toBeVisible({ timeout: 15_000 });
  await expect(dialog(alice), 'and no question out of nowhere').toHaveCount(0);
});

test('a text to a friend who is gone is pushed; the service worker shows it, and the app opened after has it once, unread till read', async ({ crowd, browserName }) => {
  test.skip(browserName !== 'chromium', 'only Chromium lets a test deliver a push');
  const { friend: alice } = await openWithPushes(crowd, 'Alice');
  const { friend: bob, pushes } = await openWithPushes(crowd, 'Bob');
  await enable(alice, 'Bob');
  await openConversation(bob, 'Alice');
  await dialog(bob).getByRole('button', { name: 'Not now' }).click();
  await say(bob, 'seen live');
  await expect(alice.page.locator('.chat.private .msg-text', { hasText: 'seen live' })).toBeVisible();
  await bob.page.waitForTimeout(4_000);
  expect(pushes, 'Alice looks at the app: nothing is pushed').toEqual([]);

  const cdp = await alice.context.newCDPSession(alice.page);
  const registration = new Promise<string>((resolve) => cdp.on('ServiceWorker.workerRegistrationUpdated', ({ registrations }) => { if (registrations[0]) resolve(registrations[0].registrationId); }));
  await cdp.send('ServiceWorker.enable');
  const registrationId = await registration;
  const origin = new URL(alice.page.url()).origin;
  const worker = alice.context.serviceWorkers()[0]!;
  // The headless shell shows no notification from a worker, whatever it is allowed: what this one shows is kept in its place.
  await worker.evaluate(() => {
    const shown: Array<{ title: string; body: string; tag: string; data: unknown; close(): void }> = [];
    Object.assign((self as unknown as { registration: ServiceWorkerRegistration }).registration, {
      showNotification: async (title: string, o: { body: string; tag: string; data: unknown }) => {
        const was = shown.findIndex((n) => n.tag === o.tag);
        if (was >= 0) shown.splice(was, 1);
        const note = { title, body: o.body, tag: o.tag, data: o.data, close: () => { const at = shown.indexOf(note); if (at >= 0) shown.splice(at, 1); } };
        shown.push(note);
      },
      getNotifications: async (o?: { tag?: string }) => shown.filter((n) => !o?.tag || n.tag === o.tag),
    });
  });
  const deliver = (hint: string) => cdp.send('ServiceWorker.deliverPushMessage', { origin, registrationId, data: hint });
  const notes = () => worker.evaluate(async () => (await (self as unknown as { registration: ServiceWorkerRegistration }).registration.getNotifications()).map((n) => ({ title: n.title, body: n.body })));

  // Dave closed. The fixtures' seed wants a storage, which an empty page has not.
  alice.expectWarning(/^exception: Failed to read the 'localStorage' property/);
  await alice.page.goto('about:blank');
  await expect.poll(() => bob.online()).not.toContain('Alice');
  await say(bob, 'are you there?');
  await say(bob, 'call me');
  await expect.poll(() => pushes.length, { message: 'pushed' }).toBeGreaterThan(0);
  expect(JSON.stringify(pushes), 'nothing of it to read').not.toMatch(/call me|Bob"/);
  await deliver(pushes.at(-1)!.hint);
  await expect.poll(notes).toEqual([{ title: 'Bob', body: 'are you there?\ncall me' }]);
  // Another: the same notification says all of it.
  await say(bob, 'or not');
  await expect.poll(() => pushes.length, { timeout: 25_000, message: 'pushed once its turn comes' }).toBeGreaterThan(1);
  await deliver(pushes.at(-1)!.hint);
  await expect.poll(notes).toEqual([{ title: 'Bob', body: 'are you there?\ncall me\nor not' }]);

  // The app opened by hand: unread, once each, read as I open the conversation.
  await alice.page.goto('/');
  await alice.connected();
  await expect(alice.page.locator('aside.side details.dms li', { hasText: 'Bob' }).locator('.unread')).toHaveText('3');
  await alice.page.locator('aside.side details.dms').evaluate((el: HTMLDetailsElement) => { el.open = true; });
  await alice.page.locator('aside.side details.dms li', { hasText: 'Bob' }).locator('button.avatar').click();
  const texts = () => alice.page.locator('.chat.private .msg-text').allInnerTexts();
  await expect.poll(texts).toEqual(['seen live', 'are you there?', 'call me', 'or not']);
  // The page closes it, through its own registration; here, by its word that all is read.
  await expect(alice.page.locator('aside.side details.dms li', { hasText: 'Bob' }).locator('.unread')).toHaveCount(0);
  await expect(dialog(alice)).toHaveCount(0);

  // An older dave, from before notifications, was here in between, as after a rollback: it moved the room's mark and left
  // the worker's. What was read is not unread again.
  await alice.page.goto('about:blank');
  await worker.evaluate(() => new Promise<void>((resolve, reject) => {
    const open = indexedDB.open('dave', 1);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const tx = open.result.transaction('kv', 'readwrite');
      const cursor = tx.objectStore('kv').openCursor();
      cursor.onsuccess = () => { const c = cursor.result; if (!c) return; if (String(c.key).startsWith('pushPlace:')) c.update({ ...c.value, synced: c.value.synced - 1, read: 0 }); c.continue(); };
      tx.oncomplete = () => { open.result.close(); resolve(); };
    };
  }));
  await alice.page.goto('/');
  await alice.connected();
  await alice.page.locator('aside.side details.dms').evaluate((el: HTMLDetailsElement) => { el.open = true; });
  await expect(alice.page.locator('aside.side details.dms li', { hasText: 'Bob' })).toBeVisible();
  await alice.page.waitForTimeout(1_500);
  await expect(alice.page.locator('aside.side details.dms li', { hasText: 'Bob' }).locator('.unread')).toHaveCount(0);

  // A tap on one opens its conversation, in a page opened for it.
  await alice.page.goto('about:blank');
  await expect.poll(() => bob.online()).not.toContain('Alice');
  const before = pushes.length;
  await say(bob, 'last one');
  await expect.poll(() => pushes.length, { timeout: 25_000 }).toBeGreaterThan(before);
  await deliver(pushes.at(-1)!.hint);
  await expect.poll(notes).toEqual([{ title: 'Bob', body: 'last one' }]);
  // Only a person can tap: what the tap leaves for the page (test/push.test.ts) is left here by hand.
  const friend = await worker.evaluate(async () => ((await (self as unknown as { registration: ServiceWorkerRegistration }).registration.getNotifications())[0]!.data as { friend: unknown }).friend);
  const tap = () => worker.evaluate((friend) => new Promise<void>((resolve, reject) => {
    const open = indexedDB.open('dave', 1);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => { const tx = open.result.transaction('kv', 'readwrite'); tx.objectStore('kv').put({ friend, at: Date.now() }, 'pushOpen'); tx.oncomplete = () => { open.result.close(); resolve(); }; };
  }), friend);
  const letGo = () => expect.poll(() => alice.page.evaluate(() => new Promise<unknown>((resolve) => {
    const open = indexedDB.open('dave', 1);
    open.onsuccess = () => { const get = open.result.transaction('kv').objectStore('kv').get('pushOpen'); get.onsuccess = () => { open.result.close(); resolve(get.result ?? null); }; };
  })), { message: 'the tap is let go of', intervals: [50] }).toBeNull();
  await tap();
  // Its message is on screen before anything is written for the service worker again, which the reading of it would wait
  // for, and until then nothing is said to be missing. First the keys of their room of two come only once the conversation
  // is open: it does not wait for them for good.
  await alice.context.addInitScript(() => {
    const seen = { written: [] as string[], words: [] as string[], empty: false, shown: false };
    Object.assign(window, { opening: seen });
    const derive = SubtleCrypto.prototype.deriveBits;
    SubtleCrypto.prototype.deriveBits = async function (...a) {
      for (let i = 0; i < 100 && !localStorage.getItem('e2e.soon') && !document.querySelector('.private-head'); i++) await new Promise((r) => setTimeout(r, 50));
      await new Promise((r) => setTimeout(r, 50));
      return derive.apply(this, a);
    };
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (value, key) { if (!seen.shown) seen.written.push(String(key)); return put.call(this, value, key); };
    new MutationObserver(() => {
      const chat = document.querySelector('.chat.private');
      if (!chat || seen.shown) return;
      const lines = [...chat.querySelectorAll('.msg-text')].map((e) => e.textContent);
      seen.empty ||= !lines.length;
      seen.shown = lines.includes('last one');
      seen.words.push(...[...chat.querySelectorAll('.private-where, .chat-empty')].map((e) => e.textContent!), document.querySelector<HTMLTextAreaElement>('.chat-field > textarea')?.placeholder ?? '');
    }).observe(document, { subtree: true, childList: true, characterData: true, attributes: true });
  });
  await alice.page.goto('/');
  await expect(alice.page.locator('.private-head')).toContainText('Bob');
  await expect.poll(texts).toEqual(['seen live', 'are you there?', 'call me', 'or not', 'last one']);
  const openingNow = () => alice.page.evaluate(() => (window as unknown as { opening: { written: string[]; words: string[]; empty: boolean; shown: boolean } }).opening);
  const opening = await openingNow();
  expect([opening.empty, opening.shown], 'open before it could show anything').toEqual([true, true]);
  expect(opening.written.filter((k) => k.startsWith('push'))).toEqual([]);
  expect(opening.words.filter((w) => /Can't write|just you two/.test(w))).toEqual([]);
  await letGo();
  // A room I choose while it waits stays on screen.
  await tap();
  await alice.page.goto('/');
  await letGo();
  await alice.selectedRoom.locator('button.room-name').click();
  await alice.page.waitForTimeout(2_500);
  await expect(alice.page.locator('.private-head'), 'I went to the room').toHaveCount(0);
  // With the keys there in a moment, it opens with its messages in it and never stands empty.
  await alice.page.evaluate(() => localStorage.setItem('e2e.soon', '1'));
  await tap();
  await alice.page.goto('/');
  await expect.poll(async () => (await openingNow()).shown).toBe(true);
  expect((await openingNow()).empty, 'never empty').toBe(false);
  await letGo();
  await alice.page.reload();
  await alice.connected();
  await expect(alice.page.locator('.private-head'), 'a tap opens it once').toHaveCount(0);
});

test('a text is pushed to a friend whose page is out of sight; mine leaving the screen right after sending pushes at once', async ({ crowd }) => {
  const { friend: alice } = await openWithPushes(crowd, 'Alice');
  const { friend: bob, pushes } = await openWithPushes(crowd, 'Bob');
  await needHooks(alice);
  await bob.page.addInitScript(() => { (window as unknown as { __davePushEveryMs: number }).__davePushEveryMs = 1_000; });
  await bob.page.reload();
  await enable(alice, 'Bob');
  await openConversation(bob, 'Alice');
  await dialog(bob).getByRole('button', { name: 'Not now' }).click();
  await hide(alice, true);
  await say(bob, 'psst');
  await expect.poll(() => pushes.length, { message: 'still connected, out of sight' }).toBe(1);
  await hide(alice, false);
  await expect(alice.page.locator('.chat.private .msg-text', { hasText: 'psst' })).toHaveCount(1);
  // Bob puts his phone away with the answer of Alice's app still out: it comes no more.
  await hide(alice, true);
  await bob.page.waitForTimeout(1_500); // his next push may go
  const at = Date.now();
  await say(bob, 'bye');
  await hide(bob, true);
  await expect.poll(() => pushes.length, { timeout: 2_500, message: 'not after the seconds it waits on screen' }).toBe(2);
  expect(pushes[1]!.at - at).toBeLessThan(2_500);
  // Muted: Bob's app pushes no more.
  await hide(alice, false);
  await hide(bob, false);
  await bell(alice, 'Notifications').click();
  await expect(dialog(alice).getByRole('checkbox', { name: 'From Bob' })).toBeChecked();
  // Closed before it is written.
  await dialog(alice).evaluate((d: HTMLDialogElement) => { [...d.querySelectorAll<HTMLInputElement>('input[type=checkbox]')].at(-1)!.click(); d.close(); });
  await expect(bell(alice, 'Notifications off')).toBeVisible();
  await expect.poll(() => passesIn(bob)).toBeGreaterThan(1);
  await hide(alice, true);
  await say(bob, 'hello?');
  await bob.page.waitForTimeout(5_000);
  expect(pushes).toHaveLength(2);
});

test('a phone in a pocket whose sockets go lets no room in again until it is shown, but for a text to send or its call', async ({ crowd }) => {
  const rooms = Array.from({ length: 3 }, (_, i) => ({ secret: newSecret(), name: `Room ${i + 1}` }));
  const alice = await crowd.open('Alice', { rooms, hasTouch: true, viewport: { width: 390, height: 844 } });
  const welcomed = (from: number) => new Set(alice.wire.log.slice(from).filter((l) => l.dir === 'down' && l.frame.startsWith('{"t":"welcome"')).map((l) => l.url)).size;
  await expect.poll(() => welcomed(0)).toBe(rooms.length);
  const lose = async () => { await alice.wire.cut(); const from = alice.wire.log.length; alice.wire.restore(); return from; };

  // Out of sight with its sockets up, it keeps them.
  await hide(alice, true);
  const sockets = alice.wire.log.length;
  await alice.page.waitForTimeout(2_000);
  expect(welcomed(sockets), 'nothing opened anew').toBe(0);
  let from = await lose();
  await alice.page.waitForTimeout(6_000);
  expect(welcomed(from), 'out of sight, none').toBe(0);
  await hide(alice, false);
  await expect.poll(() => welcomed(from), { timeout: 4_000, message: 'all at once as it is shown' }).toBe(rooms.length);
  await alice.connected();

  // A text written as it goes out of sight brings its room back, and it alone.
  await hide(alice, true);
  from = await lose();
  await alice.page.waitForTimeout(1_000);
  await alice.composer.evaluate((el: HTMLTextAreaElement) => { el.value = 'on my way'; el.dispatchEvent(new InputEvent('input', { bubbles: true })); });
  await alice.page.getByRole('button', { name: 'Send', exact: true }).click();
  await expect.poll(() => welcomed(from), { message: 'the room with a text to send' }).toBe(1);
  await expect.poll(() => alice.chatTexts()).toContain('on my way');
  await hide(alice, false);
  await expect.poll(() => welcomed(from)).toBe(rooms.length);

  // In a call its room comes back by itself.
  await alice.connected();
  await alice.join();
  await hide(alice, true);
  from = await lose();
  await expect.poll(() => welcomed(from), { message: 'the call\'s room' }).toBe(1);
  await alice.page.waitForTimeout(4_000);
  expect(welcomed(from), 'and no other').toBe(1);
});

test('a phone in a pocket brings back the room of a file still going up, though another is on screen', async ({ crowd }) => {
  const rooms = Array.from({ length: 3 }, (_, i) => ({ secret: newSecret(), name: `Room ${i + 1}` }));
  const alice = await crowd.open('Alice', { rooms, hasTouch: true });
  const welcomed = (from: number) => [...new Set(alice.wire.log.slice(from).filter((l) => l.dir === 'down' && l.frame.startsWith('{"t":"welcome"')).map((l) => l.url))];
  await expect.poll(() => welcomed(0).length).toBe(rooms.length);
  // The server's word that it keeps the file does not come.
  alice.wire.down = (frame) => (frame.startsWith('{"t":"kept"') ? null : frame);
  await alice.selectRoom('Room 2');
  await alice.attach({ name: 'notes.zip', mimeType: 'application/zip', buffer: Buffer.from('zip') });
  const piece = () => alice.wire.log.find((l) => l.dir === 'up' && l.frame.startsWith('{"t":"piece"'));
  await expect.poll(() => !!piece()).toBe(true);
  await alice.selectRoom('Room 1');
  await hide(alice, true);
  await alice.wire.cut();
  const from = alice.wire.log.length;
  alice.wire.restore();
  await expect.poll(() => welcomed(from)).toEqual([piece()!.url]);
  await alice.page.waitForTimeout(3_000);
  expect(welcomed(from), 'and no other').toEqual([piece()!.url]);
});

test('a text that cannot be opened is not said to have come: its writer pushes it, though I look at the app', async ({ crowd }) => {
  const { friend: alice } = await openWithPushes(crowd, 'Alice');
  const { friend: bob, pushes } = await openWithPushes(crowd, 'Bob');
  await enable(alice, 'Bob');
  await openConversation(bob, 'Alice');
  await dialog(bob).getByRole('button', { name: 'Not now' }).click();
  const got = () => alice.wire.frames('up', 'got').length;
  await say(bob, 'this one opens');
  await expect.poll(got).toBe(1);
  alice.expectWarning(/text rejected/);
  alice.wire.down = (frame) => (frame.startsWith('{"t":"sealed"') ? frame.replace(/"sealed":"[^"]{8}/, '"sealed":"AAAAAAAA') : frame);
  await say(bob, 'this one does not');
  await expect.poll(() => pushes.length, { message: 'pushed' }).toBe(1);
  expect(got()).toBe(1);
});

test('a notification opens the conversation and leaves a new key marked as new, until I click on them', async ({ crowd }) => {
  const { friend: alice } = await openWithPushes(crowd, 'Alice');
  await crowd.open('Bob');
  await alice.settledOnline('Bob');
  // Names are sealed on the wire: in the room, not in our room of two, he is the one who is not Alice.
  const room = await roomIdOf(crowd.room.secret);
  const mine = alice.wire.frames<{ publicKey: string }>('up', 'auth', room)[0]!.publicKey;
  const bob = alice.wire.frames<{ people: Array<{ publicKey: string; fingerprint: string }> }>('down', 'presence', room).at(-1)!.people.find((p) => p.publicKey !== mine)!;
  // What a tap leaves for the page (test/push.test.ts): only a person can tap.
  await alice.page.evaluate((friend) => new Promise<void>((resolve, reject) => {
    const open = indexedDB.open('dave', 1);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => { const tx = open.result.transaction('kv', 'readwrite'); tx.objectStore('kv').put({ friend, at: Date.now() }, 'pushOpen'); tx.oncomplete = () => { open.result.close(); resolve(); }; };
  }), { publicKey: bob.publicKey, fingerprint: bob.fingerprint, name: 'Bob' });
  await alice.page.reload();
  await expect(alice.page.locator('.private-head')).toContainText('Bob');
  await alice.settledOnline('Bob');
  await expect(alice.onlineRow('Bob').locator('.new')).toBeVisible();
  await alice.onlineRow('Bob').locator('button.avatar').click();
  await expect(alice.onlineRow('Bob').locator('.new')).toHaveCount(0);
});

test('a text its writer deletes takes the notification of it with it, though nobody looks at the page', async ({ crowd }) => {
  const { friend: alice } = await openWithPushes(crowd, 'Alice');
  const { friend: bob } = await openWithPushes(crowd, 'Bob');
  await enable(alice, 'Bob');
  await openConversation(bob, 'Alice');
  await dialog(bob).getByRole('button', { name: 'Not now' }).click();
  await say(bob, 'read');
  await expect(alice.page.locator('.chat.private .msg-text', { hasText: 'read' })).toBeVisible();
  await hide(alice, true);
  // The notification the service worker shows meanwhile is played: which ones the page closes is what counts.
  await alice.page.evaluate(() => {
    const closed: string[] = [];
    (window as unknown as { closedNotes: string[] }).closedNotes = closed;
    ServiceWorkerRegistration.prototype.getNotifications = (o?: GetNotificationOptions) => Promise.resolve([{ close: () => { closed.push(o?.tag ?? ''); } } as Notification]);
  });
  const closed = () => alice.page.evaluate(() => (window as unknown as { closedNotes: string[] }).closedNotes.length);
  await say(bob, 'oops');
  await expect(alice.page.locator('.chat.private .msg-text', { hasText: 'oops' })).toHaveCount(1);
  await alice.page.waitForTimeout(500);
  expect(await closed(), 'not read, and there to read').toBe(0);
  const line = bob.page.locator('.chat.private .msg', { hasText: 'oops' });
  await line.hover({ position: { x: 4, y: 4 } });
  await line.locator('.react-more').hover();
  await line.getByRole('button', { name: 'Delete', exact: true }).click();
  await bob.page.waitForTimeout(300); // a second tap right after the first is a double tap (change.spec.ts)
  await line.getByRole('button', { name: 'Delete for everyone', exact: true }).click();
  await expect(alice.page.locator('.chat.private .msg-text', { hasText: 'oops' })).toHaveCount(0);
  await expect.poll(closed).toBeGreaterThan(0);
});

test('what I read while the server could not say what I missed is not unread again on the next page', async ({ crowd }) => {
  const { friend: alice } = await openWithPushes(crowd, 'Alice');
  const { friend: bob } = await openWithPushes(crowd, 'Bob');
  await enable(alice, 'Bob');
  await openConversation(bob, 'Alice');
  await dialog(bob).getByRole('button', { name: 'Not now' }).click();
  // The day's syncs are used up, or the Store fails: every answer says so.
  alice.wire.down = (frame) => (frame.startsWith('{"t":"history"') ? '{"t":"history","entries":[],"last":true,"unavailable":true}' : frame);
  await alice.page.reload();
  await alice.connected();
  await openConversation(alice, 'Bob');
  await say(bob, 'read live');
  await expect(alice.page.locator('.chat.private .msg-text', { hasText: 'read live' })).toBeVisible();
  await alice.page.waitForTimeout(500);
  await alice.page.reload();
  await alice.connected();
  await alice.page.locator('aside.side details.dms').evaluate((el: HTMLDetailsElement) => { el.open = true; });
  const row = alice.page.locator('aside.side details.dms li', { hasText: 'Bob' });
  await expect(row).toBeVisible();
  await alice.page.waitForTimeout(1_500);
  await expect(row.locator('.unread')).toHaveCount(0);
});

test('a phone locked right after Join goes on into the call, though its socket went with the join', async ({ crowd }) => {
  const bob = await crowd.open('Bob');
  await bob.join();
  const alice = await crowd.open('Alice', { hasTouch: true, viewport: { width: 390, height: 844 } });
  let cutting: Promise<void> | null = null;
  alice.wire.up = (frame) => {
    if (cutting || !frame.includes('"t":"join"')) return frame;
    cutting = hide(alice, true).then(() => alice.wire.cut()).then(() => alice.wire.restore());
    return null;
  };
  await alice.join();
  expect(cutting, 'the join was lost with its socket').not.toBeNull();
  await expect.poll(() => bob.inCall()).toEqual(['Bob', 'Alice']);
});

test('a server that says nothing of passes yet, as in the minutes after a deploy, is asked again until it does', async ({ crowd }) => {
  const { friend: alice } = await openWithPushes(crowd, 'Alice');
  await crowd.open('Bob');
  await needHooks(alice);
  let before = true;
  alice.wire.down = (frame) => (before && frame.startsWith('{"t":"history"') ? frame.replace(/,"passes":\[[^\]]*\]/, '') : frame);
  // The Room takes a sync every 10 s (core/kept.ts, SYNC_COOLDOWN_MS).
  await alice.page.addInitScript(() => { (window as unknown as { __davePassesAgainMs: number }).__davePassesAgainMs = 10_500; });
  await serviceWorker(alice);
  await alice.page.reload();
  await alice.connected();
  await serviceWorker(alice);
  await openConversation(alice, 'Bob');
  await dialog(alice).getByRole('button', { name: 'Enable' }).click();
  await expect(bell(alice, 'Notifications')).toBeVisible();
  expect(passesOut(alice), 'not known whether Bob has one').toBe(0);
  before = false;
  // Asked again after 10.5, 21 and 42 s: a slow runner can have used up the first two by here.
  await expect.poll(() => passesOut(alice), { message: 'a pass given', timeout: 45_000 }).toBe(1);
});
