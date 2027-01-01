import { expect, needHooks, newSecret, test, type Friend } from './fixtures';
import { monthSoFar } from '../src/core/relayusage';

// Screen shares. The sharer is always Chromium (its fake screen capture needs no picker); viewers run in the project's engine,
// so the Firefox project covers Firefox watching a Chromium share.

/** Opens the named friends and puts them all in the call. The first `sharers` of them run in Chromium. */
async function callOf<N extends string[]>(crowd: { open: (n: string, o?: object) => Promise<Friend> }, names: [...N], sharers = 1): Promise<{ [K in keyof N]: Friend }> {
  const friends: Friend[] = [];
  for (const [i, n] of names.entries()) friends.push(await crowd.open(n, i < sharers ? { engine: 'chromium' } : {}));
  for (const f of friends) await f.join();
  for (const f of friends) await f.connectedTo(...names.filter((n) => n !== f.name));
  return friends as { [K in keyof N]: Friend };
}

test('a share flows only to a viewer who asked for it, and stops when they stop watching', async ({ crowd }) => {
  const [alice, bob, carol] = await callOf(crowd, ['Alice', 'Bob', 'Carol']);
  await alice.startShare();
  await expect(bob.tile('Alice')).toHaveClass(/share-closed/);
  await expect(bob.tile('Alice')).toContainText('Click to watch');
  await bob.watchShare('Alice');
  await needHooks(bob);
  await expect.poll(() => bob.receivingShareFrom('Alice')).toBe(true);
  expect(await carol.videoBytesFrom('Alice')).toBe(0); // Carol never subscribed: the sharer sends her nothing

  await bob.tile('Alice').getByRole('button', { name: 'Stop watching' }).click();
  await expect(bob.tile('Alice')).toHaveClass(/share-closed/);
  await expect.poll(() => bob.receivingShareFrom('Alice'), { message: 'share video stops flowing' }).toBe(false);

  await alice.stopShare();
  await expect(bob.page.locator('.share')).toHaveCount(0);
});

test('regression: a share stopped and started again goes live for its viewer, not stuck on Opening', async ({ crowd }) => {
  // Problem report of Oct 3: the remote track can stay unmuted when the sharer only stops sending, so the second share
  // never fired the unmute that marks a tile live, and its frames played behind "Opening…".
  const [alice, bob] = await callOf(crowd, ['Alice', 'Bob']);
  await alice.startShare();
  await bob.watchShare('Alice');
  await expect(bob.tile('Alice')).toHaveClass(/share-live/);
  await alice.stopShare();
  await expect(bob.page.locator('.share')).toHaveCount(0);

  await alice.startShare();
  await bob.watchShare('Alice');
  await expect(bob.tile('Alice')).toHaveClass(/share-live/);
  await expect(bob.tile('Alice').locator('video')).toBeVisible();
});

test('a share shows who watches it: the sharer sees each viewer\'s stream on hover, a viewer sees who watches along', async ({ crowd, browserName }) => {
  const [alice, bob, carol] = await callOf(crowd, ['Alice', 'Bob', 'Carol']);
  const stream = /^\d+ fps · \d+×\d+ · [\d.]+ (kbps|Mbps)$/;
  // Firefox's receiver stats may leave the frame rate out, and the bar then leaves it out too.
  const received = browserName === 'chromium' ? stream : /^(\d+ fps · )?\d+×\d+ · [\d.]+ (kbps|Mbps)$/;
  const bitrate = /^[\d.]+ (kbps|Mbps)$/;
  const faces = (bar: ReturnType<Friend['tile']>) => bar.locator('.share-faces .face');
  const names = async (bar: ReturnType<Friend['tile']>) => (await faces(bar).evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')))).sort();
  await alice.startShare();
  const own = alice.tile('Your screen').locator('.share-bar');
  await expect(own.locator('.share-stats')).toHaveText('you are sharing · nobody watching yet');
  await expect(faces(own)).toHaveCount(0);

  // One viewer: the sharer's bar reads that viewer's stream, and the viewer's own picture is on both bars.
  await bob.watchShare('Alice');
  await expect(faces(own)).toHaveCount(1);
  await expect(faces(own)).toHaveAttribute('aria-label', 'Bob');
  await expect(own.locator('.share-stats')).toHaveText(stream);
  const bobBar = bob.tile('Alice').locator('.share-bar');
  await expect(faces(bobBar)).toHaveCount(1);
  await expect(faces(bobBar)).toHaveAttribute('aria-label', 'Bob');
  await expect(bobBar.locator('.share-stats')).toHaveText(received);

  // On hover, the sharer sees what goes to that viewer and how they are connected; a viewer's pictures say nothing.
  const tip = faces(own).first().locator('.share-tip');
  await expect(tip).toBeHidden();
  await faces(own).first().hover();
  await expect(tip).toBeVisible();
  await expect(tip).toHaveText(stream);
  await expect(tip.locator('.conn:is(.conn-direct, .conn-relayed) i')).toBeVisible(); // as connectedTo takes either
  await expect(bobBar.locator('.share-tip')).toHaveCount(0);

  // Two viewers: the sharer's bar reads the whole upload, and each viewer sees both.
  await carol.watchShare('Alice');
  const carolBar = carol.tile('Alice').locator('.share-bar');
  await expect(faces(own)).toHaveCount(2);
  await expect(own.locator('.share-stats')).toHaveText(bitrate);
  await expect.poll(() => names(bobBar)).toEqual(['Bob', 'Carol']);
  await expect.poll(() => names(carolBar)).toEqual(['Bob', 'Carol']);
  await expect(carolBar.locator('.share-stats')).toHaveText(received);

  // One stops watching: gone from every bar.
  await bob.tile('Alice').getByRole('button', { name: 'Stop watching' }).click();
  await expect.poll(() => names(own)).toEqual(['Carol']);
  await expect.poll(() => names(carolBar)).toEqual(['Carol']);
  await expect(own.locator('.share-stats')).toHaveText(stream);
});

test('two sharers at once: a viewer watches both and dropping one leaves the other flowing', async ({ crowd }) => {
  const [alice, bob, carol] = await callOf(crowd, ['Alice', 'Bob', 'Carol'], 2);
  await alice.startShare();
  await bob.startShare();
  await carol.watchShare('Alice');
  await carol.watchShare('Bob');
  await needHooks(carol);
  await carol.tile('Alice').getByRole('button', { name: 'Stop watching' }).click();
  await expect.poll(() => carol.receivingShareFrom('Alice')).toBe(false);
  expect(await carol.receivingShareFrom('Bob')).toBe(true);
});

test('fullscreen: a click on a running tile enters it, another leaves it, the share ending leaves it', async ({ crowd, browserName }) => {
  test.skip(browserName !== 'chromium', 'headless Firefox does not grant fullscreen');
  const [alice, bob] = await callOf(crowd, ['Alice', 'Bob']);
  await alice.startShare();
  await bob.watchShare('Alice');
  const fullscreen = () => bob.page.evaluate(() => document.fullscreenElement?.classList.contains('share') ?? false);
  await bob.tile('Alice').click();
  await expect.poll(fullscreen).toBe(true);
  await bob.tile('Alice').click();
  await expect.poll(fullscreen).toBe(false);
  await expect(bob.tile('Alice')).toHaveClass(/share-live/); // still watching
  await bob.tile('Alice').click();
  await expect.poll(fullscreen).toBe(true);
  await alice.stopShare();
  await expect.poll(fullscreen).toBe(false);
});

test('fullscreen on a large screen: a share I watch and my own take the clicks on their buttons and on the picture', async ({ crowd, browserName }) => {
  test.skip(browserName !== 'chromium', 'headless Firefox does not grant fullscreen');
  // A screen this large has the tiles beside the chat, over a page that takes the clicks between them: in fullscreen they
  // once let every click through too, and only Escape led out (review of #391).
  const sam = await crowd.open('Sam');
  const vic = await crowd.open('Vic', { viewport: { width: 1920, height: 1080 } });
  await sam.join();
  await vic.join();
  await vic.connectedTo('Sam');
  await sam.startShare();
  await vic.startShare();
  const fullscreen = () => vic.page.evaluate(() => document.fullscreenElement?.classList.contains('share') ?? false);
  for (const tile of [vic.tile('Your screen'), vic.tile('Sam')]) {
    if (await tile.evaluate((t) => t.classList.contains('share-closed'))) await vic.watchShare('Sam');
    await tile.locator('.fs').click();
    await expect.poll(fullscreen).toBe(true);
    await tile.locator('.fs').click();
    await expect.poll(fullscreen).toBe(false);
    await tile.locator('video').click();
    await expect.poll(fullscreen).toBe(true);
    await tile.locator('video').click();
    await expect.poll(fullscreen).toBe(false);
  }
});

test('a watched share\'s sound is set from its tile without going fullscreen, and leaves the voice alone', async ({ crowd }) => {
  const [alice, bob] = await callOf(crowd, ['Alice', 'Bob']);
  await alice.shareSound(true);
  await alice.startShare();
  await bob.watchShare('Alice');
  await needHooks(bob);
  const ofAlice = async () => (await bob.hook<{ peers: Array<{ name: string; view: number; shareView: number }> }>('volumes')).peers.find((p) => p.name === 'Alice');

  // The slider is on the tile's bar without a click, takes hold once sound has arrived, and leaves the bar as high as it was.
  const bar = bob.tile('Alice').locator('.share-bar');
  const slider = bar.locator('.share-vol input[type=range]');
  await expect(slider).toBeEnabled();
  const barHeight = async () => (await bar.boundingBox())?.height ?? 0;
  const statsHeight = (await bar.locator('.share-stats').boundingBox())?.height ?? 0;
  const fsHeight = (await bar.locator('button.fs').boundingBox())?.height ?? 0;
  const facesHeight = (await bar.locator('.share-faces').boundingBox())?.height ?? 0;
  expect(await barHeight()).toBeLessThanOrEqual(Math.max(statsHeight, fsHeight, facesHeight) + 8); // the bar's own padding, 3 px each side
  await slider.fill('40');
  await expect.poll(async () => (await ofAlice())?.shareView).toBeCloseTo(0.4);
  await expect(bar.locator('.share-vol')).toHaveAttribute('title', /40%/);
  expect((await ofAlice())?.view).toBe(1);
  expect(await bob.page.evaluate(() => document.fullscreenElement)).toBeNull();
  await expect(bob.tile('Alice')).toHaveClass(/share-live/);

  // The speaker mutes, and gives the 40 % back.
  await bar.locator('button.share-mute').click();
  await expect.poll(async () => (await ofAlice())?.shareView).toBe(0);
  await expect(bar.locator('button.share-mute .icon-speaker-off'), 'the speaker is crossed out').toBeVisible();
  await bar.locator('button.share-mute').click();
  await expect.poll(async () => (await ofAlice())?.shareView).toBeCloseTo(0.4);
  await expect(bar.locator('button.share-mute .icon-speaker'), 'the speaker plays').toBeVisible();
  await expect(alice.page.locator('.share .share-vol')).toHaveCount(0); // my own share plays nothing for me
});

test('a share without sound keeps its volume slider disabled, not even enabled for a moment after one with sound', async ({ crowd }) => {
  const [alice, bob] = await callOf(crowd, ['Alice', 'Bob']);
  await alice.shareSound(true);
  await alice.startShare();
  await bob.watchShare('Alice');
  await expect(bob.tile('Alice').locator('.share-vol input[type=range]')).toBeEnabled();
  await alice.stopShare();
  await expect(bob.page.locator('.share .share-vol')).toHaveCount(0);

  // Alice shares a window now, without sound. Bob notes every slider that takes hold, however briefly.
  await bob.page.evaluate(() => {
    const w = window as Window & { sliderEnabled?: boolean };
    w.sliderEnabled = false;
    new MutationObserver(() => { if (document.querySelector('.share .share-vol input:enabled, .share .share-mute:enabled')) w.sliderEnabled = true; })
      .observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['disabled'] });
  });
  await alice.shareSound(false);
  await alice.startShare();
  await bob.watchShare('Alice');
  const slider = bob.tile('Alice').locator('.share-vol input[type=range]');
  await expect(slider).toBeVisible();
  // Two stats windows that could have enabled it, each against a count read after Bob started watching.
  await needHooks(bob);
  const checks = async () => (await bob.hook<{ peers: Array<{ name: string; shareSoundChecks: number }> }>('volumes')).peers.find((p) => p.name === 'Alice')?.shareSoundChecks ?? 0;
  await expect.poll(checks).toBeGreaterThanOrEqual(2);
  expect(await bob.page.evaluate(() => (window as Window & { sliderEnabled?: boolean }).sliderEnabled)).toBe(false);
  await expect(slider).toBeDisabled();
  await expect(slider).toHaveAttribute('title', 'This video has no audio');
  await expect(bob.tile('Alice').locator('button.share-mute')).toBeDisabled();
});

test('the speaker gives back the volume it took, also after the share started again', async ({ crowd }) => {
  const [alice, bob] = await callOf(crowd, ['Alice', 'Bob']);
  await alice.shareSound(true);
  await alice.startShare();
  await bob.watchShare('Alice');
  await needHooks(bob);
  const shareView = async () => (await bob.hook<{ peers: Array<{ name: string; shareView: number }> }>('volumes')).peers.find((p) => p.name === 'Alice')?.shareView;
  const bar = bob.tile('Alice').locator('.share-bar');
  await bar.locator('.share-vol input[type=range]').fill('40');
  await bar.locator('button.share-mute').click();
  await expect.poll(shareView).toBe(0);

  // Alice switches what she shares: Bob gets a new tile, as after a reload.
  await alice.stopShare();
  await expect(bob.tile('Alice')).toHaveCount(0);
  await alice.startShare();
  await bob.watchShare('Alice');
  await bar.locator('button.share-mute').click();
  await expect.poll(shareView).toBeCloseTo(0.4);
});

test('regression: a friend\'s voice volume and their share\'s volume are set apart, neither scales the other', async ({ crowd }) => {
  // Oct 2026, Daniel: a friend turned down to 5 % made their share play at 5 % too, while its slider said 100 %.
  const [alice, bob] = await callOf(crowd, ['Alice', 'Bob']);
  await alice.shareSound(true);
  await alice.startShare();
  await bob.watchShare('Alice');
  await needHooks(bob);
  const round = (g: number | null | undefined) => (g == null ? null : Math.round(g * 1000) / 1000);
  const gains = async () => {
    const p = (await bob.hook<{ peers: Array<{ name: string; voiceGain: number | null; shareGain: number | null }> }>('volumes')).peers.find((x) => x.name === 'Alice');
    return { voice: round(p?.voiceGain), share: round(p?.shareGain) };
  };

  await bob.row('Alice').locator('button.vol').click();
  await bob.page.locator('.volrow input[type=range]').fill('5');
  await expect.poll(gains).toEqual({ voice: 0.05, share: 1 });
  await bob.tile('Alice').locator('.share-vol input[type=range]').fill('50');
  await expect.poll(gains).toEqual({ voice: 0.05, share: 0.5 });
});

test('regression: presence changes neither recreate a watched tile nor end its fullscreen', async ({ crowd, browserName }) => {
  // Sep 2026, production: someone leaving, joining or muting recreated every share tile and threw the viewer out of fullscreen.
  test.skip(browserName !== 'chromium', 'headless Firefox does not grant fullscreen');
  const [sam, vic, tom] = await callOf(crowd, ['Sam', 'Vic', 'Tom']);
  await sam.startShare();
  await vic.watchShare('Sam');
  await vic.tile('Sam').evaluate((t) => { t.dataset['mark'] = 'original'; });
  await vic.tile('Sam').click();
  const state = () => vic.page.evaluate(() => ({ fullscreen: document.fullscreenElement !== null, same: (document.querySelector('.share[data-mark="original"]') !== null) }));
  await expect.poll(state).toEqual({ fullscreen: true, same: true });
  await tom.leave();
  await expect.poll(() => vic.inCall()).toEqual(['Vic', 'Sam']);
  expect(await state()).toEqual({ fullscreen: true, same: true });
  await tom.join();
  await vic.connectedTo('Tom');
  expect(await state()).toEqual({ fullscreen: true, same: true });
  await tom.button('Mute').click();
  await expect(vic.row('Tom')).toContainText('muted');
  expect(await state()).toEqual({ fullscreen: true, same: true });
});

test('regression: a Watch click while the socket is down is asked for again after the reconnect', async ({ crowd }) => {
  // Sep 2026, production: the click was dropped for good and the tile promised a picture nobody had asked for.
  const [sam, vic] = await callOf(crowd, ['Sam', 'Vic']);
  await needHooks(vic);
  await sam.startShare();
  await expect(vic.tile('Sam')).toContainText('Click to watch');
  await vic.wire.cut();
  await expect(vic.away).toBeVisible();
  await vic.tile('Sam').click();
  vic.wire.restore();
  await vic.connected();
  await expect(vic.tile('Sam')).toHaveClass(/share-live/);
  await expect.poll(() => vic.receivingShareFrom('Sam')).toBe(true);
  await expect.poll(async () => (await sam.peers()).find((p) => p.name === 'Vic')).toMatchObject({ subscribedToMe: true });
});

test('a Stop watching lost with its socket is said again after the reconnect', async ({ crowd }) => {
  // Quality ticket 10 (Grumpy Friend review): the stop went out, the socket dropped under it, and the sharer went on
  // sending to a viewer whose tile said "Click to watch". Nothing asked again: the black-share watchdog only re-asks a
  // watched tile.
  const [sam, vic] = await callOf(crowd, ['Sam', 'Vic']);
  await needHooks(sam);
  await sam.startShare();
  await vic.watchShare('Sam');
  await expect.poll(async () => (await sam.peers()).find((p) => p.name === 'Vic')).toMatchObject({ subscribedToMe: true });
  // Written, never delivered: the network drops the socket under it, the Room none the wiser.
  vic.wire.up = (frame) => (frame.includes('"t":"subscribe"') && frame.includes('"on":false') ? null : frame);
  await vic.tile('Sam').getByRole('button', { name: 'Stop watching' }).click();
  await expect(vic.tile('Sam')).toContainText('Click to watch');
  vic.wire.up = null;
  await vic.wire.cut();
  vic.wire.restore();
  await vic.connected();
  await expect.poll(async () => (await sam.peers()).find((p) => p.name === 'Vic'), { message: 'Sam stops sending to Vic' }).toMatchObject({ subscribedToMe: false });
});

test('a Stop sharing lost with its socket still ends the share for everyone', async ({ crowd }) => {
  // The join after the reconnect says what was declared last (quality ticket 10), not what the lost frame said.
  const [sam, vic] = await callOf(crowd, ['Sam', 'Vic']);
  await sam.startShare();
  await expect(vic.tile('Sam')).toBeVisible();
  sam.wire.up = (frame) => (frame.includes('"t":"share"') ? null : frame);
  await sam.stopShare();
  sam.wire.up = null;
  await sam.wire.cut();
  sam.wire.restore();
  await sam.connected();
  await expect(vic.page.locator('.share')).toHaveCount(0);
  await expect(vic.row('Sam')).not.toContainText('sharing');
});

test('leaving while sharing ends the share; rejoining does not bring it back', async ({ crowd }) => {
  const [alice, bob] = await callOf(crowd, ['Alice', 'Bob']);
  await alice.startShare();
  await expect(bob.tile('Alice')).toBeVisible();
  await alice.leave();
  await expect(bob.page.locator('.share')).toHaveCount(0);
  await alice.join();
  await expect(alice.button('Share screen')).toBeVisible();
  await expect(alice.page.locator('.share')).toHaveCount(0);
  await expect(bob.row('Alice')).not.toContainText('sharing');
});

test('regression: a viewer whose browser blocks autoplay gets the picture on a real click', async ({ crowd }) => {
  // Sep 2026: friends on Brave with autoplay set to Block saw a black tile while frames decoded fine.
  const sam = await crowd.open('Sam', { engine: 'chromium' });
  const vic = await crowd.open('Vic', { autoplay: 'blocked' });
  vic.expectWarning(/Autoplay is only allowed/); // Firefox says so while the tile waits for the click
  await sam.join();
  await vic.join();
  await vic.connectedTo('Sam');
  await sam.startShare();
  await vic.watchShare('Sam'); // Playwright's click is a trusted user gesture, like the friend's
  const video = vic.tile('Sam').locator('video');
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.paused)).toBe(false);
  // The picture actually paints: the fake screen is colourful, a blocked element paints black.
  const brightness = () => video.evaluate((v: HTMLVideoElement) => {
    const c = document.createElement('canvas'); c.width = 32; c.height = 32;
    const g = c.getContext('2d')!; g.drawImage(v, 0, 0, 32, 32);
    const d = g.getImageData(0, 0, 32, 32).data; let sum = 0;
    for (let i = 0; i < d.length; i += 4) sum += d[i]! + d[i + 1]! + d[i + 2]!;
    return sum / (d.length / 4) / 3;
  });
  await expect.poll(brightness).toBeGreaterThan(10);
});

test('share settings reach the capture and the encoder live', async ({ crowd, browserName }) => {
  test.skip(browserName !== 'chromium', 'the sharer is Chromium; one run is enough');
  const [alice, bob] = await callOf(crowd, ['Alice', 'Bob']);
  await needHooks(alice);
  await alice.startShare();
  await bob.watchShare('Alice');
  await alice.desktopCall.getByTitle('Share settings').click();
  // Anchored: "Under pressure keep" offers "resolution" and "frame rate" as options too.
  await alice.page.locator('.panel label', { hasText: /^Frame rate/ }).locator('select').selectOption('15');
  await alice.page.locator('.panel label', { hasText: /^Resolution/ }).locator('select').selectOption('720');
  await expect.poll(async () => (await alice.hook<{ settings: { frameRate: number; maxHeight: number } }>('share')).settings).toMatchObject({ frameRate: 15, maxHeight: 720 });
  await expect.poll(async () => (await alice.hook<{ senders: Array<{ name: string; active: boolean; maxFramerate?: number }> }>('share')).senders.find((s) => s.name === 'Bob')).toMatchObject({ active: true, maxFramerate: 15 });
  await expect.poll(async () => (await alice.hook<{ track: { height?: number } | null }>('share')).track?.height ?? 9999).toBeLessThanOrEqual(720);
  // The highest the panel takes: one viewer gets all of it, shown without a trailing ".0".
  const budget = alice.page.locator('.panel label', { hasText: /^Upload budget/ }).locator('input');
  await budget.fill('200');
  await budget.press('Tab');
  await expect.poll(async () => (await alice.hook<{ senders: Array<{ name: string; maxBitrate?: number }> }>('share')).senders.find((s) => s.name === 'Bob')?.maxBitrate).toBe(200_000_000);
  await expect(budget).toHaveValue('200');
});

test('one viewer gets the whole upload budget, and more of them split it', async ({ crowd, browserName }) => {
  test.skip(browserName !== 'chromium', 'the sharer is Chromium; one run is enough');
  const [alice, bob, carol] = await callOf(crowd, ['Alice', 'Bob', 'Carol']);
  await needHooks(alice);
  /** What each friend may get of Alice's share at most, in Mbps; those she sends nothing are left out. */
  const shares = async () => Object.fromEntries((await alice.hook<{ senders: Array<{ name: string; active?: boolean; maxBitrate?: number }> }>('share')).senders.filter((s) => s.active && s.maxBitrate).map((s) => [s.name, s.maxBitrate! / 1e6]));
  await alice.startShare();
  await bob.watchShare('Alice');
  await expect.poll(shares).toEqual({ Bob: 50 });
  await carol.watchShare('Alice');
  await expect.poll(shares).toEqual({ Bob: 25, Carol: 25 });

  await alice.desktopCall.getByTitle('Share settings').click();
  const budget = alice.page.locator('.panel label', { hasText: /^Upload budget/ }).locator('input');
  await expect(budget).toHaveValue('50');
  await budget.fill('1');
  await budget.press('Tab');
  await expect.poll(shares, { message: 'no least each, which would go over a small budget' }).toEqual({ Bob: 0.5, Carol: 0.5 });
  await budget.fill('30');
  await budget.press('Tab');
  await expect.poll(shares).toEqual({ Bob: 15, Carol: 15 });

  await carol.page.reload(); // back in the call and watching on her own (ticket 24), over a new connection
  await carol.connected();
  await expect(carol.tile('Alice')).toHaveClass(/share-live/);
  await expect.poll(shares).toEqual({ Bob: 15, Carol: 15 });
  await carol.leave();
  await expect.poll(shares, { message: 'hers goes to who is left' }).toEqual({ Bob: 30 });
});

test('every friend starts over at the default upload budget once, and one picked after stays', async ({ crowd }) => {
  const alice = await crowd.open('Alice', { engine: 'chromium' });
  await needHooks(alice);
  const stored = () => alice.page.evaluate(() => ({ old: localStorage.getItem('dave.shareSettings'), now: localStorage.getItem('dave.shareSetup') }));
  // As the app before stored it, for a friend who had picked each of them.
  const old = '{"frameRate":30,"maxHeight":1080,"degradation":"balanced","budgetBps":8000000,"ceilingBps":2500000}';
  await alice.page.evaluate((old) => { localStorage.setItem('dave.shareSettings', old); localStorage.removeItem('dave.shareSetup'); }, old);
  await alice.page.reload();
  // Nothing until the page has its hooks: just after a reload the new page may not have made them yet (ticket 107)
  const settings = async () => ((await alice.hasHooks()) ? (await alice.hook<{ settings: object }>('share')).settings : null);
  await expect.poll(settings).toEqual({ frameRate: 30, maxHeight: 1080, degradation: 'balanced', budgetBps: 50_000_000 });

  await alice.join();
  await alice.desktopCall.getByTitle('Share settings').click();
  const budget = alice.page.locator('.panel label', { hasText: /^Upload budget/ }).locator('input');
  await expect(budget).toHaveValue('50');
  await budget.fill('20');
  await budget.press('Tab');
  await expect.poll(async () => JSON.parse((await stored()).now ?? 'null')).toEqual({ frameRate: 30, maxHeight: 1080, degradation: 'balanced', budgetBps: 20_000_000 });
  await alice.page.reload();
  await expect.poll(settings).toMatchObject({ budgetBps: 20_000_000 });
  expect((await stored()).old, 'left as it was, for a rollback').toBe(old);
});

test('regression: an upload budget picked in one room\'s call is the budget in the next room too', async ({ crowd }) => {
  // Each room's call had a copy of its own, read as the page loaded: the next room shared at the old budget, and any
  // change there put it back for every room.
  const other = { secret: newSecret(), name: 'Other' };
  const alice = await crowd.open('Alice', { engine: 'chromium', rooms: [crowd.room, other] });
  const budget = alice.page.locator('.panel label', { hasText: /^Upload budget/ }).locator('input');
  await alice.join();
  await alice.desktopCall.getByTitle('Share settings').click();
  await budget.fill('20');
  await budget.press('Tab');
  await alice.leave();
  await alice.selectRoom('Other');
  await alice.join();
  await alice.desktopCall.getByTitle('Share settings').click();
  await expect(budget).toHaveValue('20');
  await alice.page.locator('.panel label', { hasText: /^Frame rate/ }).locator('select').selectOption('30');
  await expect.poll(() => alice.page.evaluate(() => JSON.parse(localStorage.getItem('dave.shareSetup') ?? 'null'))).toMatchObject({ frameRate: 30, budgetBps: 20_000_000 });
});

test('past 80 % of the relay this month a share keeps off it, voice does not, and it goes again once that is over', async ({ crowd }) => {
  const [alice, bob] = await callOf(crowd, ['Alice', 'Bob']);
  await needHooks(alice);
  // The Worker's answer is made up here (as in settings.spec.ts): 850 GB of the free terabyte this month, then 100 GB.
  let bytes = 850e9;
  for (const f of [alice, bob]) {
    await f.context.route('**/relay-usage', (route) => route.fulfill({ contentType: 'application/json', body: JSON.stringify({ bytes, limit: 1e12, since: monthSoFar(Date.now()).from, asOf: Date.now() }) }));
  }
  const ask = () => Promise.all([alice, bob].map((f) => f.hook('refreshRelayUsage')));
  await ask();
  await alice.startShare();
  await bob.watchShare('Alice');
  await expect.poll(() => bob.receivingShareFrom('Alice'), { message: 'a direct connection is not the relay: the share goes' }).toBe(true);

  // Onto the relay, as the stuck-connecting watchdog puts a connection there (resilience.spec.ts): Alice rebuilds it relay-only.
  for (const f of [alice, bob]) f.expectWarning(/signal handling failed/);
  const r = await alice.hook<string>('rebuild', 'Bob', 1);
  test.skip(r === 'rebuilt Bob, relayOnly=false', 'no TURN server behind this copy: run it against a preview');
  expect(r).toBe('rebuilt Bob, relayOnly=true');
  await expect(bob.badge('Alice')).toHaveText('via relay', { timeout: 45_000 });
  await expect(bob.tile('Alice')).toHaveClass(/share-saved/);
  await expect(bob.tile('Alice')).toContainText('goes through the relay');
  await expect.poll(() => bob.receivingShareFrom('Alice'), { message: 'no share video over the relay', timeout: 20_000 }).toBe(false);
  await bob.hearing('Alice');
  await alice.hearing('Bob');

  bytes = 100e9;
  await ask();
  await expect(bob.tile('Alice'), 'the same subscription, the share goes again').toHaveClass(/share-live/, { timeout: 20_000 });
  await expect.poll(() => bob.receivingShareFrom('Alice')).toBe(true);
});

test('regression: a new friend muted and sharing keeps "new" off the badges, centred on the line with them', async ({ crowd }) => {
  // Nov 2026, production: in the 300px sidebar the name gave way to nothing and "new" spilt over the muted badge, and
  // sat on the name's baseline, higher than the badges.
  const [sam, vic] = await callOf(crowd, ['Samantha Featherstonehaugh', 'Vic']);
  await sam.button('Mute').click();
  await sam.startShare();
  const row = vic.row('Samantha Featherstonehaugh');
  await expect(row.locator('.pflags em')).toHaveText(['muted', 'sharing']);
  await expect(row.locator('.new')).toBeVisible();
  // How far "new" runs past the end of who it is or into the badges, and how far its middle is from theirs (px).
  const layout = () => row.evaluate((li) => {
    const box = (s: string) => li.querySelector(s)!.getBoundingClientRect();
    const [who, fresh, flags, em] = [box('.who'), box('.new'), box('.pflags'), box('.pflags em')];
    return { spill: Math.max(0, Math.round(fresh.right - Math.min(who.right, flags.left))), offCentre: Math.round(Math.abs(fresh.top + fresh.bottom - em.top - em.bottom) / 2) };
  });
  await expect.poll(layout).toEqual({ spill: 0, offCentre: 0 });
});

/** Where a tile is, where its picture is, and where the chat's lines may reach. */
const placed = (f: Friend, of: string) => f.tile(of).evaluate((tile) => {
  const box = (el: Element) => { const r = el.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height }; };
  const log = document.querySelector('.chat:not([hidden]) .chat-log')!;
  return { tile: box(tile), picture: box([...tile.querySelectorAll('video, .share-note')].find((e) => e.getBoundingClientRect().height)!), lines: log.getBoundingClientRect().right - parseFloat(getComputedStyle(log).paddingRight), chat: box(log), page: innerWidth };
});

test('a share is a small card with a still of it until I watch, then grows beside the chat in its own ratio, and is a card again after', async ({ crowd, browserName }) => {
  const sam = await crowd.open('Sam', { engine: 'chromium' });
  const vic = await crowd.open('Vic', { viewport: { width: 1920, height: 1080 } });
  await vic.say('the chat stays where it is');
  await sam.join();
  await sam.startShare();
  // Not in the call, Vic sees that Sam shares and nothing of what.
  await expect(vic.tile('Sam')).toContainText('Join to watch');
  await vic.join();
  await vic.connectedTo('Sam');
  // The still comes to a friend who joins a share under way, with no click, and nothing of the share itself does.
  const still = vic.tile('Sam').locator('.share-note img');
  await expect.poll(() => still.evaluate((img: HTMLImageElement) => img.naturalWidth / img.naturalHeight)).toBeCloseTo(16 / 9, 1);
  if (await vic.hasHooks()) expect(await vic.videoBytesFrom('Sam')).toBe(0);
  const card = await placed(vic, 'Sam');
  expect(card.tile.right).toBeCloseTo(card.page - 14, 0);
  expect(card.tile.width).toBeLessThanOrEqual(400);
  expect(card.tile.top).toBeLessThan(20);
  expect(card.picture.width / card.picture.height).toBeCloseTo(16 / 9, 1);

  // Vic shares too. In no picture on the way is a tile over another (owner, 2027-01-01: a card slid over the one that grew).
  if (browserName === 'chromium') {
    await vic.startShare();
    await expect(vic.page.locator('.share')).toHaveCount(2);
  }
  await vic.page.evaluate(() => {
    const seen = { looks: 0, met: 0 };
    Object.assign(window, { seen });
    (function look() {
      const tiles = [...document.querySelectorAll('.share')].map((e) => e.getBoundingClientRect());
      seen.looks++;
      if (tiles.some((a, i) => tiles.slice(i + 1).some((b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1))) seen.met++;
      requestAnimationFrame(look);
    })();
  });
  const apart = async () => {
    const seen = await vic.page.evaluate(() => (window as unknown as { seen: { looks: number; met: number } }).seen);
    expect(seen.looks).toBeGreaterThan(10);
    expect(seen.met, 'pictures with a tile over another').toBe(0);
  };
  await vic.watchShare('Sam');
  const size = await vic.tile('Sam').locator('video').evaluate((v: HTMLVideoElement) => v.videoWidth / v.videoHeight);
  await expect.poll(async () => (await placed(vic, 'Sam')).tile.width, { message: 'it grows' }).toBeGreaterThan(900);
  await expect.poll(async () => { const { picture } = await placed(vic, 'Sam'); return picture.width / picture.height; }).toBeCloseTo(size, 1);
  await apart();
  const big = await placed(vic, 'Sam');
  expect(big.lines, 'no line of the chat under it').toBeLessThanOrEqual(big.tile.left);
  expect(big.chat.top, 'the chat keeps its height').toBeCloseTo(card.chat.top, 0);
  expect(big.chat.left).toBeCloseTo(card.chat.left, 0);

  // In a smaller window there is not room for both: it is above the chat, whole. A phone on its side is the smallest.
  for (const [width, height, beside] of [[2560, 1279, true], [1536, 730, true], [1440, 900, false], [1024, 700, false], [844, 390, false]] as const) {
    await vic.page.setViewportSize({ width, height });
    const at = await placed(vic, 'Sam'), what = `${width}x${height}`;
    if (height > 400) expect(at.picture.width / at.picture.height, what).toBeCloseTo(size, 1);
    else expect(at.tile.width, `${what}: its bar needs more than the picture is wide`).toBeCloseTo(280, 0);
    expect(at.tile.right, what).toBeLessThanOrEqual(width - 13);
    if (beside) expect(at.lines, what).toBeLessThanOrEqual(at.tile.left);
    else expect(at.tile.bottom, what).toBeLessThanOrEqual(at.chat.top);
    expect(at.chat.height, what).toBeGreaterThan(80);
  }
  await vic.page.setViewportSize({ width: 1920, height: 1080 });

  await vic.tile('Sam').getByRole('button', { name: 'Stop watching' }).click();
  await expect.poll(async () => Math.round((await placed(vic, 'Sam')).tile.width)).toBe(Math.round(card.tile.width));
  await expect(still).toBeVisible();
  await apart();
  if (browserName === 'chromium') await vic.stopShare();

  // The server passes the stills on and cannot see one.
  expect(sam.wire.log.some((f) => f.frame.includes('"event"')), 'a still went through the server').toBe(true);
  expect(sam.wire.log.some((f) => f.frame.includes('data:image'))).toBe(false);
  await sam.stopShare();
  await expect(vic.page.locator('.shares')).toHaveCount(0);
  await expect.poll(() => vic.page.locator('.chat-log').evaluate((log) => getComputedStyle(log).paddingRight)).toBe('14px');
});

test('a private conversation makes room for a share beside it, its composer with it', async ({ crowd }) => {
  const sam = await crowd.open('Sam', { engine: 'chromium' });
  const vic = await crowd.open('Vic', { viewport: { width: 1920, height: 1080 } });
  await sam.join();
  await vic.join();
  await vic.connectedTo('Sam');
  await sam.startShare();
  await vic.watchShare('Sam');
  await vic.face('Sam').locator('button.avatar').click();
  const chat = vic.page.locator('.chat.private');
  await expect(chat).toBeVisible();
  const sides = async () => {
    const [tile, head, field, side] = await Promise.all([vic.tile('Sam'), chat.locator('.private-who'), vic.page.locator('.chat-input.private .chat-field'), vic.page.locator('aside.side')].map(async (l) => (await l.boundingBox())!));
    return { tile: tile!.x, side: side!.x + side!.width, head: head!.x + head!.width, left: head!.x, field: field!.x };
  };
  await expect.poll(async () => { const s = await sides(); return s.head <= s.tile; }).toBe(true);
  const s = await sides();
  expect(s.left).toBeGreaterThanOrEqual(s.side);
  expect(Math.abs(s.field - s.left), 'the composer starts where the conversation does').toBeLessThanOrEqual(16);
});
