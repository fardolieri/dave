import { expect, needHooks, newSecret, openMenu, test, openRoomMenu } from './fixtures';

test('two friends join the call, connect directly and hear each other', async ({ crowd }) => {
  const alice = await crowd.open('Alice');
  const bob = await crowd.open('Bob');
  await alice.join();
  await bob.join();
  await alice.connectedTo('Bob');
  await bob.connectedTo('Alice');
  await expect.poll(() => bob.inCall()).toEqual(['Bob', 'Alice']);
  await needHooks(alice);
  await alice.hearing('Bob');
  await bob.hearing('Alice');
});

test('a mesh of three: every pair connects, a visitor sees the call without being in it', async ({ crowd, browserName }) => {
  const [alice, bob, carol] = [await crowd.open('Alice'), await crowd.open('Bob'), await crowd.open('Carol')];
  const vera = await crowd.open('Vera');
  // Join within a moment of each other, the case that provokes offer collisions. Firefox's fake microphone does not always
  // answer three contexts asking in the same instant (a join then hangs in getUserMedia, CI 2026-09-26), so it joins in turn.
  if (browserName === 'firefox') for (const f of [alice, bob, carol]) await f.join();
  else await Promise.all([alice.join(), bob.join(), carol.join()]);
  await alice.connectedTo('Bob', 'Carol');
  await bob.connectedTo('Alice', 'Carol');
  await carol.connectedTo('Alice', 'Bob');
  await expect.poll(async () => (await vera.inCall()).sort()).toEqual(['Alice', 'Bob', 'Carol']);
  await expect.poll(async () => (await vera.online()).sort()).toEqual(['Alice', 'Bob', 'Carol', 'Vera']);
  await expect(vera.selectedRoom.locator('.conn')).toHaveCount(0); // a visitor holds no call connections
});

test('mute shows for everyone; leaving removes a participant at once', async ({ crowd }) => {
  const alice = await crowd.open('Alice');
  const bob = await crowd.open('Bob');
  await alice.join();
  await bob.join();
  await bob.connectedTo('Alice');
  await alice.desktopCall.getByRole('button', { name: 'Mute' }).click();
  const aliceRow = bob.row('Alice');
  await expect(aliceRow).toContainText('muted');
  await alice.desktopCall.getByRole('button', { name: 'Unmute' }).click();
  await expect(aliceRow).not.toContainText('muted');
  await alice.leave();
  await expect.poll(() => bob.inCall()).toEqual(['Bob']);
  await expect(bob.page.locator('aside.side .online li.face')).toHaveCount(1);
  await expect(bob.page.locator('aside.side .online').getByRole('button', { name: 'Alice', exact: true })).toBeVisible();
});

test('a friend without a microphone joins to listen, shown muted; Unmute takes one plugged in later', async ({ crowd }) => {
  const alice = await crowd.open('Alice');
  const nick = await crowd.open('Nick', { connect: false });
  // The browser finds no microphone until the test plugs one in.
  await nick.context.addInitScript(() => {
    const w = window as unknown as { __micPlugged: boolean };
    w.__micPlugged = false;
    const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = (c) => (c?.audio && !w.__micPlugged ? Promise.reject(new DOMException('Requested device not found', 'NotFoundError')) : real(c));
  });
  await nick.open();
  await alice.join();
  await nick.join();
  const hint = nick.desktopCall.locator('.hint', { hasText: 'No microphone found.' });
  await expect(hint).toBeVisible();
  await alice.connectedTo('Nick');
  await nick.connectedTo('Alice');
  const nickRow = alice.row('Nick');
  await expect(nickRow).toContainText('muted');
  await needHooks(nick);
  await nick.hearing('Alice');
  await nick.button('Unmute').click(); // still none: keeps listening
  await expect(hint).toBeVisible();
  await expect(nick.button('Unmute')).toBeVisible();
  await nick.page.evaluate(() => { (window as unknown as { __micPlugged: boolean }).__micPlugged = true; });
  await nick.button('Unmute').click();
  await expect(nick.button('Mute')).toBeVisible();
  await expect(hint).toHaveCount(0);
  await expect(nickRow).not.toContainText('muted');
  await alice.hearing('Nick');
});

test('regression: a room left takes its call off the device list, which it no longer follows', async ({ crowd }) => {
  const other = { secret: newSecret(), name: 'Other' };
  const bob = await crowd.open('Bob', { rooms: [crowd.room, other], connect: false });
  // Counts the "devicechange" listeners alive on the page: each room's call follows the plugged-in microphones.
  await bob.page.addInitScript(() => {
    const live = new Set<unknown>();
    (window as unknown as { __deviceListeners: () => number }).__deviceListeners = () => live.size;
    const add = MediaDevices.prototype.addEventListener;
    const remove = MediaDevices.prototype.removeEventListener;
    MediaDevices.prototype.addEventListener = function (this: MediaDevices, type: string, l: unknown, ...rest: unknown[]) {
      if (type === 'devicechange') live.add(l);
      return (add as (...a: unknown[]) => void).call(this, type, l, ...rest);
    };
    MediaDevices.prototype.removeEventListener = function (this: MediaDevices, type: string, l: unknown, ...rest: unknown[]) {
      if (type === 'devicechange') live.delete(l);
      return (remove as (...a: unknown[]) => void).call(this, type, l, ...rest);
    };
  });
  await bob.open();
  const listeners = () => bob.page.evaluate(() => (window as unknown as { __deviceListeners: () => number }).__deviceListeners());
  await expect.poll(listeners).toBe(2);
  bob.page.once('dialog', (d) => void d.accept());
  await openRoomMenu(bob.page);
  await bob.page.getByRole('button', { name: `Forget ${crowd.room.name}` }).click();
  await expect(bob.page.locator('button.room-name', { hasText: crowd.room.name })).toHaveCount(0);
  await expect.poll(listeners).toBe(1);
});

test('a participant who rejoins is connected again', async ({ crowd }) => {
  const alice = await crowd.open('Alice');
  const bob = await crowd.open('Bob');
  await alice.join();
  await bob.join();
  await alice.connectedTo('Bob');
  await bob.leave();
  await bob.join();
  await alice.connectedTo('Bob');
  await bob.connectedTo('Alice');
});

test('Chromium and Firefox in one call connect and hear each other', async ({ crowd, browserName }) => {
  test.skip(browserName !== 'chromium', 'one mixed call is enough');
  test.skip(!process.env['CI'] && !process.env['E2E_FIREFOX'], 'needs Firefox installed: E2E_FIREFOX=1 after `pnpm exec playwright install firefox`');
  const chris = await crowd.open('Chris');
  const fiona = await crowd.open('Fiona', { engine: 'firefox' });
  await chris.join();
  await fiona.join();
  await chris.connectedTo('Fiona');
  await fiona.connectedTo('Chris');
  await needHooks(chris);
  await chris.hearing('Fiona');
  await fiona.hearing('Chris');
});

test('ticket 24: a reload rejoins the call with no click, watched shares included; after Leave a reload stays out', async ({ crowd, browserName }) => {
  const bob = await crowd.open('Bob', { engine: 'chromium' });
  const alice = await crowd.open('Alice', { autoplay: 'default' }); // the browser's real policy: a reload brings no gesture
  await bob.join();
  await alice.join();
  await alice.connectedTo('Bob');
  await bob.startShare();
  await alice.watchShare('Bob');

  await alice.page.reload();
  await alice.connected();
  await expect(alice.button('Leave')).toBeVisible();
  await alice.connectedTo('Bob');
  await expect(alice.tile('Bob')).toHaveClass(/share-live/);
  if (browserName === 'chromium') await expect(alice.page.locator('button.unblock')).toHaveCount(0); // the live microphone unlocks playback
  if (await alice.hasHooks()) await expect.poll(() => alice.receivingShareFrom('Bob')).toBe(true);

  // The sharer reloads: back in the call, the share is gone.
  await bob.page.reload();
  await bob.connected();
  await expect(bob.button('Leave')).toBeVisible();
  await expect(bob.button('Share screen')).toBeVisible();
  await expect(alice.page.locator('.share')).toHaveCount(0);

  // Leave, then reload: a visitor.
  await alice.leave();
  await alice.page.reload();
  await alice.connected();
  await expect(alice.selectedRoom.locator('button.join')).toBeVisible();
  await expect.poll(() => bob.inCall()).toEqual(['Bob']);
});

test('ticket 23: join and leave cues follow each friend\'s profile picture', async ({ crowd }) => {
  const alice = await crowd.open('Alice', { picture: '😀' });
  const bob = await crowd.open('Bob', { picture: '🦊' });
  const carol = await crowd.open('Carol', { picture: '💡' });
  const heard = async (f: typeof alice) => { let got: string[] = []; await expect.poll(async () => (got = await f.cuesPlayed()).length, { message: `${f.name} hears a cue` }).toBeGreaterThan(0); return got; };
  await alice.join();
  await needHooks(alice);
  // Cues only play on a running AudioContext. Headless Firefox on a runner without a sound device never gets one.
  const context = await alice.hook<{ context: string | null }>('playback').then((p) => p.context);
  test.skip(context !== 'running', `no running AudioContext here (${context}), so no cue can play`);
  await heard(alice); // my own join plays my own cue
  await bob.join();
  const bobJoin = await heard(alice);
  await carol.join();
  const carolJoin = await heard(alice);
  expect(carolJoin).not.toEqual(bobJoin); // another picture, another cue
  await carol.leave();
  const carolLeave = await heard(alice);
  expect(carolLeave).not.toEqual(carolJoin); // the leave is the picture's cue backwards and lower
  expect(await heard(carol)).toBeTruthy(); // Carol heard her own leave
});

test('the cues\' audio sleeps while nothing sounds, and wakes for the next cue', async ({ crowd }) => {
  // A running AudioContext keeps the audio device and the browser's audio renderer at work while it plays nothing:
  // about 9 % of a core on the dev box, from the first click on, for as long as the page is open (2026-11-26).
  const alice = await crowd.open('Alice', { picture: '😀' });
  const bob = await crowd.open('Bob', { picture: '🦊' });
  await needHooks(alice);
  const cues = () => alice.hook<{ cues: string | null }>('playback').then((p) => p.cues);
  await alice.composer.click(); // her first gesture starts the cues' audio
  // Headless Firefox on a runner without a sound device never gets a running AudioContext.
  await expect.poll(cues, { timeout: 3000 }).toMatch(/^(running|asleep)$/).catch(() => {});
  const first = await cues();
  test.skip(first !== 'running' && first !== 'asleep', `no running AudioContext for cues here (${first}), so no cue can play`);
  await expect.poll(cues, { message: 'with nothing to play, the cues\' audio sleeps', timeout: 15_000 }).toBe('asleep');
  await alice.cuesPlayed();

  // Bob joins the call: Alice, out of it, hears his cue, and it is played, not only scheduled on a stopped clock.
  await bob.join();
  await expect.poll(async () => (await alice.cuesPlayed()).length, { message: 'Alice hears Bob join' }).toBeGreaterThan(0);
  await expect.poll(cues, { message: 'the cue wakes the cues\' audio' }).toBe('running');
  await expect.poll(cues, { message: 'and it sleeps again once the cue has rung out', timeout: 15_000 }).toBe('asleep');

  // Sounds that come together while it sleeps, two friends' texts, a game's chord: all play, not the first alone.
  const play = (n: number) => alice.page.evaluate((k) => (window as unknown as { __davePlayCues: (n: number) => void }).__davePlayCues(k), n);
  await alice.cuesPlayed();
  await play(1);
  const one = (await alice.cuesPlayed()).length;
  expect(one, 'one cue starts its oscillators').toBeGreaterThan(0);
  await expect.poll(cues, { message: 'asleep again', timeout: 15_000 }).toBe('asleep');
  await play(2);
  expect((await alice.cuesPlayed()).length, 'two cues at once, while it sleeps, both play').toBe(2 * one);
});

test('the title says whether I am heard in my call, and that I am muted, and nothing once out', async ({ crowd }) => {
  const alice = await crowd.open('Alice', { picture: '🦊' });
  const bob = await crowd.open('Bob', { picture: '😀' });
  await bob.join();
  await expect(alice.page).toHaveTitle('dave 😀'); // not in the call: no mark
  await alice.join(); // my own face first, as the call list has it
  await expect(alice.page).toHaveTitle(/^(⚪|🟢) dave 🦊😀$/u);
  await alice.desktopCall.getByRole('button', { name: 'Mute' }).click();
  await expect(alice.page).toHaveTitle('🔇 dave 🦊😀');
  await alice.page.waitForTimeout(1000); // the fake microphone keeps beeping: muted, none of it is heard
  await expect(alice.page).toHaveTitle('🔇 dave 🦊😀');
  await alice.desktopCall.getByRole('button', { name: 'Unmute' }).click();
  await expect(alice.page).toHaveTitle(/^(⚪|🟢) dave 🦊😀$/u);
  await alice.leave();
  await expect(alice.page).toHaveTitle('dave 😀');
});

test('ticket 39: starting a share plays the sharer\'s cue with a high C6 on top, for everyone and the sharer', async ({ crowd }) => {
  const alice = await crowd.open('Alice', { picture: '😀' });
  const bob = await crowd.open('Bob', { picture: '🐸' }); // no wobble, so the cue's first notes match the join's
  const heard = async (f: typeof alice) => { let got: string[] = []; await expect.poll(async () => (got = await f.cuesPlayed()).length, { message: `${f.name} hears a cue` }).toBeGreaterThan(0); return got; };
  await alice.join();
  await needHooks(alice);
  const context = await alice.hook<{ context: string | null }>('playback').then((p) => p.context);
  test.skip(context !== 'running', `no running AudioContext here (${context}), so no cue can play`);
  await heard(alice); // my own join
  await bob.join();
  const bobJoin = await heard(alice);
  await bob.cuesPlayed(); // Bob's own join, and Alice's
  await bob.startShare();
  const share = await heard(alice);
  expect(share.slice(0, bobJoin.length)).toEqual(bobJoin); // Bob's own tune first
  expect(share.at(-1)).toBe('sine 1047'); // then the sparkle
  expect((await heard(bob)).at(-1)).toBe('sine 1047'); // Bob hears his own
});

test('another room opens with a click, and joins with a second once I left the call I am in: no room\'s line has a button', async ({ crowd }) => {
  const other = { secret: newSecret(), name: 'Other' };
  const alice = await crowd.open('Alice', { rooms: [crowd.room, other] });
  await alice.join();
  const box = (name: string) => alice.page.locator('aside.side section.room', { has: alice.page.locator('.room-title', { hasText: name }) });
  const names = alice.page.locator('aside.side section.room .room-title');
  await alice.selectRoom('Other');
  await expect(box('Other').getByRole('button'), 'its name, and nothing to press by accident').toHaveCount(1);
  await expect(names, 'the call at the top').toHaveText([crowd.room.name, 'Other']);
  await alice.leave();
  await expect(names, 'out of it, back in the room I left').toHaveText([crowd.room.name, 'Other']);
  await expect(alice.composer).toHaveAttribute('placeholder', `Message ${crowd.room.name}`);
  await alice.selectRoom('Other');
  await expect(names).toHaveText(['Other', crowd.room.name]);
  await expect(box(crowd.room.name).getByRole('button')).toHaveCount(1);
  await alice.join();
  await expect(box('Other')).toHaveClass(/selected/);
  await expect(box('Other')).toHaveClass(/in-call/);
  await expect(box(crowd.room.name).locator('.callers li.face')).toHaveCount(0);
  await openRoomMenu(alice.page);
  const menu = alice.page.locator('#side-menu');
  await expect(menu.locator('.menu-head')).toHaveText('Other');
  await expect(menu.getByRole('button', { name: 'Forget Other' })).toBeVisible();
});

test('over another room\'s chat in a call there is a way back to the call\'s room, and no line of the chat goes under it', async ({ crowd }) => {
  const other = { secret: newSecret(), name: 'Other' };
  const alice = await crowd.open('Alice', { rooms: [crowd.room, other] });
  const { page } = alice;
  const back = page.getByRole('button', { name: `Back to ${crowd.room.name}` });
  await alice.selectRoom('Other');
  await expect(back, 'in no call').toHaveCount(0);
  await alice.selectRoom(crowd.room.name);
  await alice.join();
  await expect(back, 'at the call\'s room').toHaveCount(0);
  await alice.selectRoom('Other');
  await expect(back).toBeVisible();
  const [button, log] = await Promise.all([back, page.locator('.chat .chat-log')].map(async (l) => (await l.boundingBox())!));
  expect(log!.y).toBeGreaterThanOrEqual(button!.y + button!.height);
  // In a short window the lines go beside it: they need the height.
  const size = page.viewportSize()!;
  await page.setViewportSize({ width: 900, height: 400 });
  await expect.poll(async () => (await page.locator('.chat .chat-log').boundingBox())!.x).toBeGreaterThanOrEqual(button!.x + button!.width);
  await page.setViewportSize(size);
  await back.click();
  await expect(page.getByPlaceholder(`Message ${crowd.room.name}`)).toBeVisible();
  await expect(back).toHaveCount(0);
  expect(await alice.inCall()).toEqual(['Alice']);
  // By keyboard the focus goes on to the call's controls.
  await alice.selectRoom('Other');
  await back.press('Enter');
  await expect(page.locator('aside.side section.room.top').getByRole('button', { name: 'Mute', exact: true })).toBeFocused();
  // Out of the call there is nothing to go back to.
  await alice.selectRoom('Other');
  await alice.leave();
  await expect(back).toHaveCount(0);
});

test('the room I read is no button in the sidebar: no box, no hand, no light under the pointer, no ring at the next key; another room, and my call\'s behind another chat, are', async ({ crowd }) => {
  const other = { secret: newSecret(), name: 'Other' };
  const alice = await crowd.open('Alice', { rooms: [crowd.room, other] });
  const { page } = alice;
  const room = (name: string) => page.locator('aside.side section.room', { has: page.locator('.room-title', { hasText: name }) });
  const name = (of: string) => room(of).locator('button.room-name');
  const shade = (of: string) => room(of).evaluate((el) => getComputedStyle(el).backgroundImage);
  await alice.selectRoom('Other');
  await name('Other').click(); // the focus is on it, as after the click that opened it
  await page.keyboard.press('Shift');
  await expect(room('Other')).toHaveCSS('outline-style', 'none');
  await expect(name('Other')).toHaveCSS('cursor', 'default');
  expect(await shade('Other'), 'under the pointer').toBe('none');
  await page.mouse.move(700, 300);
  expect(await shade('Other'), 'with the pointer away').toBe('none');
  const rest = await shade(crowd.room.name);
  await name(crowd.room.name).hover();
  await expect(name(crowd.room.name)).toHaveCSS('cursor', 'pointer');
  await expect.poll(() => shade(crowd.room.name)).not.toBe(rest);
  await alice.join();
  await alice.selectRoom(crowd.room.name);
  await expect(name('Other'), 'my call\'s room takes me back to its chat').toHaveCSS('cursor', 'pointer');
  expect(await shade('Other')).not.toBe('none');
  await expect(name(crowd.room.name)).toHaveCSS('cursor', 'default');
});

test('by keyboard: Join hands the focus to the call\'s controls and Leave back to Join; Themes opens on the look the room has', async ({ crowd }) => {
  const alice = await crowd.open('Alice');
  const { page } = alice;
  const open = page.locator('aside.side section.room.top .actions');
  await open.locator('button.join').press('Enter');
  await expect(open.getByRole('button', { name: 'Mute', exact: true })).toBeFocused();
  await open.locator('button.leave').press('Enter');
  await expect(open.locator('button.join')).toBeFocused();
  // By mouse it goes nowhere: Space, in a game, is not a press of Mute.
  await open.locator('button.join').click();
  await expect(open.getByRole('button', { name: 'Mute', exact: true })).toBeVisible();
  await expect(open.getByRole('button', { name: 'Mute', exact: true })).not.toBeFocused();
  await page.locator('.side-head button.gear').press('Enter');
  await page.locator('#side-menu').getByRole('button', { name: 'Themes', exact: true }).press('Enter');
  await expect(page.locator('.themes .theme-choice[aria-pressed="true"]')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.locator('.side-head button.gear')).toBeFocused();
});

test('regression: the call\'s sound that stopped playing while voices arrive plays again, and a report says how it plays', async ({ crowd, browserName }) => {
  // Reports of 2026-11-22: a friend on Android saw another's ring light up as he spoke and heard nothing, until several
  // reloads. The ring measures the voice as it arrives, so it reached the tab: what plays it had stopped.
  const alice = await crowd.open('Alice', { telemetry: 'off', plainUserAgent: true });
  const bob = await crowd.open('Bob');
  await alice.join();
  await bob.join();
  await alice.connectedTo('Bob');
  await needHooks(alice);
  await alice.hearing('Bob');
  // Where the call's context plays the call (ticket 96) no element plays it, and nothing can stop one; on desktop Chromium
  // Bob's voice plays from an element of its own, which can stop as the call's could.
  const viaElement = (await alice.hook<{ via: 'context' | 'element' }>('playback')).via === 'element';
  const ownElement = !viaElement && (await alice.hook('pauseOutput', 'Bob')) === 'paused';
  if (viaElement) {
    // Bob's voice arrives, so the call's sound is being played: stopped now, as a browser that stops it on its own does.
    expect(await alice.hook('pauseOutput')).toBe('paused');
    const playing = async () => (await alice.hook<{ output: boolean | null }>('playback')).output === true;
    await expect.poll(playing, { message: "the call's sound plays again for Alice" }).toBe(true);
  } else {
    expect(await alice.hook('pauseOutput')).toBe('nothing plays');
    if (ownElement) {
      const playing = async () => (await alice.hook<{ paused: Array<{ keepAlive: boolean }> }>('playback')).paused[0]?.keepAlive === false;
      await expect.poll(playing, { message: "Bob's voice plays again for Alice" }).toBe(true);
    }
  }

  // A report from the one who cannot hear says whether the call's sound plays there, and how loud each friend arrives.
  await openMenu(alice.page);
  await alice.page.getByRole('button', { name: 'Report a problem' }).click();
  const dialog = alice.page.locator('dialog.report');
  await dialog.locator('select').selectOption('audio');
  await dialog.getByLabel(/Blocking/).check();
  await dialog.locator('textarea').fill('automated test report, please ignore');
  const sent = alice.page.waitForRequest((r) => /\/diag\/e\/$/.test(r.url()) && r.postDataJSON()?.event === 'bug_report');
  await dialog.getByRole('button', { name: 'Send' }).click();
  const report = JSON.parse((await sent).postDataJSON().properties.report);
  const playback = report.call.playback;
  if (viaElement) expect(playback).toMatchObject({ via: 'element', blocked: false, attached: true, paused: false, ended: false, error: null, restarts: 1, lastError: null, speaker: 'default' });
  else expect(playback).toMatchObject({ via: 'context', blocked: false, attached: true, paused: null, error: null, restarts: 0, speaker: 'default' });
  expect(typeof playback.stillMs).toBe('number');
  if (browserName === 'chromium') expect(playback.stillMs, "the call's sound moves on").toBeLessThan(3000);
  expect(report.call.peers[0].playback).toMatchObject(ownElement ? { gain: 1, paused: false, error: null, restarts: 1, lastError: null } : { gain: 1, paused: null, restarts: null });
  expect(ownElement, 'desktop Chromium plays Bob from an element of his own').toBe(browserName === 'chromium');
});

test('regression: every friend\'s voice plays from its own element, which plays the arriving track, and share sounds through the call\'s one output', async ({ crowd, browserName }) => {
  // Reports of 2026-11-26: in a call of six, a friend on Android heard none of the friends who had just joined, though
  // their voices arrived and each element that played one said it was playing. Chrome gives every element that plays a
  // mixed stream a sound output of its own, two per friend: ten in that call. The phone's output for the newest friend had
  // failed (its element's error 3, which Chrome sets when an element's audio renderer fails, and leaves it "playing").
  // Ticket 96: even one element is a second output after the call's context, and made voices reach the speaker some
  // 100 ms later than the context does by itself. Where a context's speaker can be chosen (Chromium), it plays the call.
  // Report of 2026-11-29: still slower than a game's voice chat. The context's own input and output cost some 30 ms more
  // than an element that plays the arriving track, which Chrome plays with every other arriving track through the one
  // output WebRTC has anyway: on desktop Chromium each friend's voice plays from such an element. Report of 2026-11-30:
  // calls of four friends or more are common, and those went back to the mix. That output mixes every arriving track
  // (the latency rig's many-voices), so four friends' voices play from their elements too. Firefox plays the whole call
  // from one element however many friends there are: two will do there.
  const alice = await crowd.open('Alice');
  const names = browserName === 'chromium' ? ['Bob', 'Carol', 'Dave', 'Erin'] : ['Bob', 'Carol'];
  const friends = [];
  for (const name of names) friends.push(await crowd.open(name));
  // Their voices go out as the microphone has them: noise removal takes a fake microphone's tone or beeps for noise, and
  // the end of this test listens for them.
  for (const f of friends) await f.pickNoiseRemoval('off');
  // The elements that play the call are never in the page: every one that is given a stream is noted on the way.
  await alice.page.evaluate(() => {
    const given = new Set<HTMLMediaElement>();
    const src = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'srcObject')!;
    Object.defineProperty(HTMLMediaElement.prototype, 'srcObject', { ...src, set(this: HTMLMediaElement, v: MediaProvider | null) { if (v) given.add(this); src.set!.call(this, v); } });
    (window as unknown as { audible: () => number }).audible = () => [...given].filter((el) => el instanceof HTMLAudioElement && el.srcObject && !el.muted && !el.paused).length;
    // Those that play a context's mix, each an output of its own in Chrome, rather than an arriving track.
    const mixes = new Set<MediaProvider>();
    const destination = AudioContext.prototype.createMediaStreamDestination;
    AudioContext.prototype.createMediaStreamDestination = function (this: AudioContext) { const d = destination.call(this); mixes.add(d.stream); return d; };
    (window as unknown as { mixed: () => number }).mixed = () => [...given].filter((el) => el.srcObject && mixes.has(el.srcObject) && !el.muted && !el.paused).length;
    // And every node connected to a context's own output, the speaker, in a context that takes in streams: the call's, not the cues'.
    const toSpeaker = new Set<AudioNode>();
    const streamContexts = new Set<BaseAudioContext>();
    const connect = AudioNode.prototype.connect as (this: AudioNode, ...a: unknown[]) => unknown;
    AudioNode.prototype.connect = function (this: AudioNode, ...a: unknown[]) { if (a[0] instanceof AudioDestinationNode) toSpeaker.add(this); return connect.apply(this, a); } as typeof AudioNode.prototype.connect;
    const source = AudioContext.prototype.createMediaStreamSource;
    AudioContext.prototype.createMediaStreamSource = function (this: AudioContext, stream: MediaStream) { streamContexts.add(this); return source.call(this, stream); };
    (window as unknown as { toSpeaker: () => number }).toSpeaker = () => [...toSpeaker].filter((n) => streamContexts.has(n.context)).length;
  });
  for (const f of [alice, ...friends]) await f.join();
  await alice.connectedTo(...names);
  await needHooks(alice);
  await alice.hearing(...names);
  const audible = () => alice.page.evaluate(() => (window as unknown as { audible: () => number }).audible());
  const contextPlays = await alice.page.evaluate(() => 'setSinkId' in AudioContext.prototype);
  if (contextPlays) {
    // Each voice from an element of its own, and the share sounds, which arrive silent here, through the call's context.
    await expect.poll(audible, { message: 'an element plays each friend\'s voice for Alice' }).toBe(names.length);
    expect(await alice.page.evaluate(() => (window as unknown as { mixed: () => number }).mixed()), 'none plays a mix, an output of its own').toBe(0);
    await expect.poll(async () => (await alice.hook<number | null>('loudestOutput')) !== null, { message: 'the call has a mix' }).toBe(true);
    expect(await alice.page.evaluate(() => (window as unknown as { toSpeaker: () => number }).toSpeaker()), 'the mix goes to the call\'s context\'s own output').toBe(1);
  } else {
    await expect.poll(audible, { message: 'one element plays the whole call for Alice' }).toBe(1);
  }
  // And the friends' voices are in what it plays: Chromium's fake microphones beep on and off, so the loudest moment is listened for.
  // Headless Firefox on a runner without a sound device never gets a running AudioContext, which the mix needs.
  const context = (await alice.hook<{ context: string | null }>('playback')).context;
  if (context !== 'running') { test.info().annotations.push({ type: 'not checked', description: `the voices in what it plays: no running AudioContext here (${context})` }); return; }
  const loudest = async (part?: 'mix') => (await alice.hook<number | null>('loudestOutput', part)) ?? 0;
  await expect.poll(() => loudest(), { message: "the friends' voices are in what plays the call" }).toBeGreaterThan(0.01);
  if (!contextPlays) return;
  // Not twice: the mix carries the share sounds alone, silent here.
  expect(await loudest('mix'), 'no voice in the mix while elements play them').toBeLessThan(0.01);
});
