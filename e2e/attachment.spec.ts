import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { crc32, deflateSync } from 'node:zlib';
import type { Locator, Route } from '@playwright/test';
import { expect, needHooks, test, type Crowd, type Friend, openMenu } from './fixtures';
import { monthSoFar } from '../src/core/relayusage';
import { KEPT_PIECE_BYTES } from '../src/core/kept';

// Attachments (ADR 0006): the announcement goes sealed through the Room, the bytes from friend to friend over a file
// link. Bob stays a visitor throughout: file links do not need the call.

/** A real PNG, `width` by `height`, in stripes, so the browser has something to decode and the bytes are known. */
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
  const rows = Buffer.alloc(height * (1 + width * 3));
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) rows.set(x % 8 < 4 ? [108, 140, 255] : [245, 182, 66], y * (1 + width * 3) + 1 + x * 3);
  }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]);
}

const sha256 = (b: Buffer) => createHash('sha256').update(b).digest('hex');
/** The SHA-256 of what a blob URL on the page holds, as the page reads it. */
const pageHash = (url: string) => async (u: string) => {
  const bytes = await (await fetch(u)).arrayBuffer();
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), (x) => x.toString(16).padStart(2, '0')).join('');
};

test('a picture reaches a friend who is not in the call, inline, with the same bytes', async ({ crowd }) => {
  const alice = await crowd.open('Alice');
  const bob = await crowd.open('Bob');
  const picture = png(640, 480);
  await alice.attach({ name: 'stripes.png', mimeType: 'image/png', buffer: picture });

  // Alice sees her own at once; Bob pulls it from her by himself.
  for (const f of [alice, bob]) {
    const shown = f.page.locator('.chat-log .att-media img:not(.att-preview)');
    await expect(shown).toHaveCount(1, { timeout: 30_000 });
    await expect.poll(() => shown.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(640);
    const url = await shown.getAttribute('src');
    expect(url).toMatch(/^blob:/);
    expect(await f.page.evaluate(pageHash(url!), url!)).toBe(sha256(picture));
  }
  await expect(bob.page.locator('.chat-log .msg-from')).toHaveText(['Alice']);
  // The full size opens on a click, and closes on one.
  await bob.page.locator('.chat-log .att-media img').click();
  await expect(bob.page.locator('dialog.viewer img')).toBeVisible();
  await bob.page.locator('dialog.viewer').click();
  await expect(bob.page.locator('dialog.viewer')).not.toBeVisible();
});

test('the arrow keys step through the pictures of the log in the viewer, and stop at either end', async ({ crowd }) => {
  const alice = await crowd.open('Alice');
  const bob = await crowd.open('Bob');
  await alice.attach({ name: 'one.png', mimeType: 'image/png', buffer: png(100, 80) });
  await alice.say('between them');
  await alice.attach({ name: 'two.png', mimeType: 'image/png', buffer: png(200, 80) });
  await alice.attach({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('not a picture') });
  await alice.attach({ name: 'three.png', mimeType: 'image/png', buffer: png(300, 80) });
  const inLog = bob.page.locator('.chat-log .att-media img:not(.att-preview)');
  await expect(inLog).toHaveCount(3, { timeout: 30_000 });

  const shown = bob.page.locator('dialog.viewer img');
  await inLog.nth(1).click();
  await expect(shown).toHaveAttribute('alt', 'two.png');
  await bob.page.keyboard.press('ArrowRight');
  await expect(shown).toHaveAttribute('alt', 'three.png');
  await expect.poll(() => shown.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(300);
  await bob.page.keyboard.press('ArrowRight');
  await expect(shown).toHaveAttribute('alt', 'three.png');
  for (const name of ['two.png', 'one.png', 'one.png']) {
    await bob.page.keyboard.press('ArrowLeft');
    await expect(shown).toHaveAttribute('alt', name);
  }
  await expect(shown).toHaveCount(1);
  await bob.page.keyboard.press('Escape');
  await expect(bob.page.locator('dialog.viewer')).not.toBeVisible();
});

/** A real video, 2 s at 320 by 180, recorded from a canvas in the friend's browser: a recorder is all both engines have to make one. */
const recordVideo = async (f: Friend): Promise<Buffer> => Buffer.from(await f.page.evaluate(async () => {
  const canvas = Object.assign(document.createElement('canvas'), { width: 320, height: 180 });
  const g = canvas.getContext('2d')!;
  const recorder = new MediaRecorder(canvas.captureStream(25), { mimeType: 'video/webm' });
  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => chunks.push(e.data);
  const done = new Promise((resolve) => { recorder.onstop = resolve; });
  recorder.start();
  for (let i = 0; i < 50; i++) {
    g.fillStyle = i % 2 ? '#6c8cff' : '#f5b642';
    g.fillRect(0, 0, 320, 180);
    await new Promise((r) => setTimeout(r, 40));
  }
  recorder.stop();
  await done;
  return Array.from(new Uint8Array(await new Blob(chunks).arrayBuffer()));
}));

test('a video goes big over the page on its button and back, playing on, the same video, the chat where it was', async ({ crowd }) => {
  const alice = await crowd.open('Alice');
  const bob = await crowd.open('Bob');
  // A log taller than the window, read at its newest line, as a video just sent is.
  await bob.page.setViewportSize({ width: 800, height: 500 });
  for (let i = 1; i <= 24; i++) await alice.say(`line ${i}`);
  await expect(bob.page.locator('.chat-log .msg-text').last()).toHaveText('line 24');
  const webm = await recordVideo(alice);
  await alice.attach({ name: 'flicker.webm', mimeType: 'video/webm', buffer: webm });

  const media = bob.page.locator('.chat-log figure.att-media');
  const video = media.locator('video');
  await expect(video).toHaveCount(1, { timeout: 30_000 });
  const log = bob.page.locator('.chat-log');
  expect(await log.evaluate((l) => l.scrollHeight > l.clientHeight + 200)).toBe(true);
  await expect.poll(async () => (await media.boundingBox())!.y + (await media.boundingBox())!.height).toBeLessThanOrEqual(500);
  const small = (await media.boundingBox())!;
  // Playing, muted so no browser holds it back, and marked: a video put somewhere else in the page would stop.
  await video.evaluate((v: HTMLVideoElement) => { v.muted = true; v.loop = true; (v as unknown as { mark: number }).mark = 1; return v.play(); });
  const open = () => media.evaluate((el) => el.matches(':popover-open'));
  const playing = () => video.evaluate((v: HTMLVideoElement) => !v.paused && (v as unknown as { mark?: number }).mark === 1);

  // Its button, in its corner, puts it over the page, as wide as the window lets it be at its own shape.
  await media.getByRole('button', { name: 'Big picture', exact: true }).click();
  await expect.poll(open).toBe(true);
  await expect(media.getByRole('button', { name: 'Big picture', exact: true })).toHaveCount(0);
  const viewport = bob.page.viewportSize()!;
  const big = (await video.boundingBox())!;
  expect(big.width).toBeGreaterThan(2 * small.width);
  expect(big.width / big.height).toBeCloseTo(16 / 9, 1);
  expect(big.y + big.height).toBeLessThanOrEqual(viewport.height - 40);
  expect(await playing()).toBe(true);
  // A click on the dimmed page beside it takes it back, as Esc and Back do (the YouTube test has those), and goes no
  // further: under it is the page, unseen.
  expect(await bob.page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.matches('.att-media:popover-open') ?? false, { x: 4, y: viewport.height / 2 })).toBe(true);
  await bob.page.mouse.click(4, viewport.height / 2);
  await expect.poll(open).toBe(false);
  // Back in the chat where it was, the log not moved under it.
  const back = (await media.boundingBox())!;
  expect([back.x, back.y, back.width, back.height].map(Math.round)).toEqual([small.x, small.y, small.width, small.height].map(Math.round));
  expect(await playing()).toBe(true);
});

test('regression: a video whose frame does not come in time still goes at its own shape, not 4:3', async ({ crowd }) => {
  const alice = await crowd.open('Alice');
  const bob = await crowd.open('Bob');
  const webm = await recordVideo(alice);
  // Alice's browser never gets to the frame the preview is taken from: it seeks nowhere, as Firefox on CI at times did not
  // within the 5 s the app waits (ticket 82). Its size is known before that, from the video's metadata.
  await alice.page.evaluate(() => { Object.defineProperty(HTMLMediaElement.prototype, 'currentTime', { configurable: true, get: () => 0, set: () => {} }); });
  await alice.attach({ name: 'clip.webm', mimeType: 'video/webm', buffer: webm });
  const media = bob.page.locator('.chat-log figure.att-media');
  await expect(media.locator('video')).toHaveCount(1, { timeout: 30_000 });
  const box = (await media.boundingBox())!;
  expect(box.width / box.height).toBeCloseTo(16 / 9, 1);
});

test('past 80 % of the relay this month a file link offers no relay, and a picture still comes directly', async ({ crowd }) => {
  // The Worker's answer is made up (as in settings.spec.ts), and every ICE server a peer connection is made with is kept:
  // Alice and Bob are not in the call, so each of theirs is a file link's. A preview mints TURN for them; a local build not.
  const usage = JSON.stringify({ bytes: 850e9, limit: 1e12, since: monthSoFar(Date.now()).from, asOf: Date.now() });
  const friends: Friend[] = [];
  for (const name of ['Alice', 'Bob']) {
    const f = await crowd.open(name, { connect: false });
    await f.context.route('**/relay-usage', (route) => route.fulfill({ contentType: 'application/json', body: usage }));
    await f.context.addInitScript(() => {
      const Real = window.RTCPeerConnection;
      const urls: string[] = [];
      (window as unknown as { __iceUrls: string[] }).__iceUrls = urls;
      window.RTCPeerConnection = class extends Real {
        constructor(config?: RTCConfiguration) { for (const s of config?.iceServers ?? []) urls.push(...[s.urls].flat()); super(config); }
      } as typeof RTCPeerConnection;
    });
    await f.open();
    // Known before the file comes: About says so.
    await openMenu(f.page);
    await f.page.getByRole('button', { name: 'About' }).click();
    await f.page.locator('dialog.about details.usage-all summary').click();
    await expect(f.page.locator('dialog.about .meter[data-meter="relay"]')).toContainText('This month is past 80%');
    await f.page.locator('dialog.about').getByRole('button', { name: 'Close' }).click();
    friends.push(f);
  }
  const [alice, bob] = friends as [Friend, Friend];
  const picture = png(320, 240);
  await alice.attach({ name: 'stripes.png', mimeType: 'image/png', buffer: picture });
  const shown = bob.page.locator('.chat-log .att-media img:not(.att-preview)');
  await expect(shown).toHaveCount(1, { timeout: 30_000 });
  expect(await bob.page.evaluate(pageHash((await shown.getAttribute('src'))!), (await shown.getAttribute('src'))!)).toBe(sha256(picture));
  for (const f of [alice, bob]) {
    const urls = await f.page.evaluate(() => (window as unknown as { __iceUrls: string[] }).__iceUrls);
    expect(urls.length, `${f.name} made a file link`).toBeGreaterThan(0);
    expect(urls.filter((u) => /^turns?:/.test(u)), `${f.name}'s file links had no TURN server`).toEqual([]);
  }
});

test('regression: a line under a name shows its time over the text or the picture, not over the empty space beside it', async ({ crowd }) => {
  // Oct 2026: the time was the title of the whole row, so it came up anywhere to the right of a short line or a picture.
  const alice = await crowd.open('Alice');
  const bob = await crowd.open('Bob');
  await alice.say('one');
  await alice.say('two');
  await expect.poll(() => bob.chatTexts()).toEqual(['one', 'two']);
  await alice.attach({ name: 'stripes.png', mimeType: 'image/png', buffer: png(64, 48) });
  await expect(bob.page.locator('.chat-log .att-media img:not(.att-preview)')).toHaveCount(1, { timeout: 30_000 });

  const rows = bob.page.locator('.chat-log .msg-cont');
  await expect(rows).toHaveCount(2); // "two" and the picture, both under Alice's name
  // The tooltip the browser would show at a point: the title of the nearest element there that has one.
  const tips = (row: number) => rows.nth(row).evaluate((el) => {
    const tip = (x: number, y: number) => document.elementFromPoint(x, y)?.closest('[title]')?.getAttribute('title') ?? null;
    const r = el.getBoundingClientRect();
    const c = el.firstElementChild!.getBoundingClientRect();
    return { over: tip(c.left + 2, c.top + c.height / 2), beside: tip(r.right - 4, c.top + c.height / 2) };
  });
  await rows.nth(1).scrollIntoViewIfNeeded();
  const text = await tips(0);
  expect(text.over).toMatch(/\d/);
  expect(text.beside).toBeNull();
  const picture = await tips(1);
  expect(picture.over).toMatch(/^stripes\.png, .*\d/); // its name, and its time
  expect(picture.beside).toBeNull();
});

/**
 * A real GIF, `side` pixels square, that loops through two frames: red, then blue, a tenth of a second each. Each frame is
 * one colour in 3-bit LZW codes, a clear code before every two pixels, so the code size never grows.
 */
function gif(side: number): Buffer {
  const screen = Buffer.alloc(7);
  screen.writeUInt16LE(side, 0);
  screen.writeUInt16LE(side, 2);
  screen[4] = 0x80; // a global colour table of two colours
  const loop = Buffer.from([0x21, 0xff, 0x0b, ...Buffer.from('NETSCAPE2.0', 'ascii'), 0x03, 0x01, 0x00, 0x00, 0x00]);
  const frame = (colour: number) => {
    const codes: number[] = [];
    for (let i = 0; i < side * side; i++) { if (i % 2 === 0) codes.push(4); codes.push(colour); }
    codes.push(5);
    const packed: number[] = [];
    codes.forEach((c, i) => { for (let b = 0; b < 3; b++) { const bit = i * 3 + b; packed[bit >> 3] = (packed[bit >> 3] ?? 0) | (((c >> b) & 1) << (bit & 7)); } });
    const blocks: number[] = [];
    for (let i = 0; i < packed.length; i += 255) { const part = packed.slice(i, i + 255); blocks.push(part.length, ...part); }
    const place = Buffer.alloc(10);
    place[0] = 0x2c;
    place.writeUInt16LE(side, 5);
    place.writeUInt16LE(side, 7);
    return Buffer.from([0x21, 0xf9, 0x04, 0x00, 0x0a, 0x00, 0x00, 0x00, ...place, 0x02, ...blocks, 0x00]);
  };
  return Buffer.concat([Buffer.from('GIF89a', 'ascii'), screen, Buffer.from([255, 0, 0, 0, 0, 255]), loop, frame(0), frame(1), Buffer.from([0x3b])]);
}

test('a GIF holds still while the window is not focused, and moves again when it is', async ({ crowd }) => {
  const alice = await crowd.open('Alice');
  const bob = await crowd.open('Bob');
  await alice.attach({ name: 'blink.gif', mimeType: 'image/gif', buffer: gif(32) });
  const shown = bob.page.locator('.chat-log .att-media img:not(.att-preview)');
  await expect.poll(() => shown.evaluate((img: HTMLImageElement) => img.naturalWidth), { timeout: 30_000 }).toBe(32);
  const still = bob.page.locator('.chat-log .att-media canvas.still');
  // What the app reads for focus (hasFocus, the focus and blur events); the window itself is not moved.
  const focus = (on: boolean) => bob.page.evaluate((on) => {
    document.hasFocus = () => on;
    window.dispatchEvent(new Event(on ? 'focus' : 'blur'));
  }, on);
  await focus(true);
  await expect(still).toHaveCount(0);
  await expect(shown).toHaveCSS('opacity', '1');

  await focus(false);
  await expect(still).toBeVisible();
  await expect(shown).toHaveCSS('opacity', '0');
  // The still is a frame of the GIF, not an empty box: red or blue, whole.
  const middle = await still.evaluate((c: HTMLCanvasElement) => Array.from(c.getContext('2d')!.getImageData(c.width >> 1, c.height >> 1, 1, 1).data));
  expect([[255, 0, 0, 255], [0, 0, 255, 255]]).toContainEqual(middle);
  // The picture under it still takes the click, and opens full size.
  await shown.click();
  await expect(bob.page.locator('dialog.viewer img')).toBeVisible();
  await expect(bob.page.locator('dialog.viewer canvas.still')).toBeVisible();
  await bob.page.locator('dialog.viewer').click();

  await focus(true);
  await expect(still).toHaveCount(0);
  await expect(shown).toHaveCSS('opacity', '1');
  // A picture that cannot move gets no still. The window is tall enough for both on screen, so the GIF's still showing
  // again says the blur has been seen.
  await bob.page.setViewportSize({ width: 1280, height: 1600 });
  await alice.attach({ name: 'stripes.png', mimeType: 'image/png', buffer: png(64, 48) });
  const stripes = bob.page.locator('.chat-log .att-media').filter({ has: bob.page.locator('img[alt="stripes.png"]') });
  await expect.poll(() => stripes.locator('img').evaluate((img: HTMLImageElement) => img.naturalWidth), { timeout: 30_000 }).toBe(64);
  await focus(false);
  await expect(still).toBeVisible();
  await expect(stripes.locator('img')).toBeInViewport();
  await expect(stripes.locator('img')).toHaveCSS('opacity', '1');
  await expect(stripes.locator('canvas')).toHaveCount(0);
});

test('a GIF that arrives in a window never focused shows held still, a whole frame, and moves once focused', async ({ crowd }) => {
  const alice = await crowd.open('Alice');
  const bob = await crowd.open('Bob');
  // Every load of Bob's page from here on starts without focus, as after a reload on the second screen: no blur ever fires.
  await bob.page.addInitScript(() => { document.hasFocus = () => false; });
  await bob.page.reload();
  await bob.connected();
  await alice.attach({ name: 'blink.gif', mimeType: 'image/gif', buffer: gif(32) });
  const shown = bob.page.locator('.chat-log .att-media img:not(.att-preview)');
  await expect.poll(() => shown.evaluate((img: HTMLImageElement) => img.naturalWidth), { timeout: 30_000 }).toBe(32);
  const still = bob.page.locator('.chat-log .att-media canvas.still');
  await expect(still).toBeVisible();
  await expect(shown).toHaveCSS('opacity', '0');
  // Drawn once the bytes were there: the GIF's own size, not an empty 300 by 150, and a whole frame.
  expect(await still.evaluate((c: HTMLCanvasElement) => [c.width, c.height])).toEqual([32, 32]);
  const middle = await still.evaluate((c: HTMLCanvasElement) => Array.from(c.getContext('2d')!.getImageData(16, 16, 1, 1).data));
  expect([[255, 0, 0, 255], [0, 0, 255, 255]]).toContainEqual(middle);
  await bob.page.evaluate(() => { document.hasFocus = () => true; window.dispatchEvent(new Event('focus')); });
  await expect(still).toHaveCount(0);
  await expect(shown).toHaveCSS('opacity', '1');
});

test('while the window is not focused only a GIF on screen is held still, and one scrolled back to gets a fresh still', async ({ crowd }) => {
  const alice = await crowd.open('Alice');
  const bob = await crowd.open('Bob');
  await bob.page.setViewportSize({ width: 1200, height: 500 });
  await alice.attach({ name: 'blink.gif', mimeType: 'image/gif', buffer: gif(32) });
  const shown = bob.page.locator('.chat-log .att-media img:not(.att-preview)');
  await expect.poll(() => shown.evaluate((img: HTMLImageElement) => img.naturalWidth), { timeout: 30_000 }).toBe(32);
  // Lines until the GIF has left the log: how many that takes is the layout's business, not this test's.
  const onScreen = () => shown.evaluate((img) => new Promise<boolean>((done) => {
    const seen = new IntersectionObserver(([e]) => { seen.disconnect(); done(!!e?.isIntersecting); });
    seen.observe(img);
  }));
  await bob.page.locator('.chat-log').hover();
  for (let i = 0; i < 100 && (await onScreen()); i++) {
    await alice.say(`line ${i}`);
    await bob.page.mouse.wheel(0, 10_000);
  }
  await expect(shown).not.toBeInViewport();
  await bob.page.evaluate(() => { document.hasFocus = () => false; window.dispatchEvent(new Event('blur')); });
  const still = bob.page.locator('.chat-log .att-media canvas.still');
  await expect(still).toHaveCount(0); // off screen: no copy made
  await bob.page.mouse.wheel(0, -10_000); // the wheel works over a window without focus
  await expect(shown).toBeInViewport();
  await expect(still).toBeVisible();
  const middle = await still.evaluate((c: HTMLCanvasElement) => Array.from(c.getContext('2d')!.getImageData(c.width >> 1, c.height >> 1, 1, 1).data));
  expect([[255, 0, 0, 255], [0, 0, 255, 255]]).toContainEqual(middle);
  await bob.page.mouse.wheel(0, 10_000);
  await expect(still).toHaveCount(0);
});

/** What a site serves behind a picture a browser copies as a still PNG: a GIF that moves. */
const served = gif(8);

/**
 * Pastes into the composer what a browser puts on the clipboard for a copied picture: a PNG, and HTML pointing at its
 * source. The PNG is the picture as the browser decoded it, so it has the original's size (`still` here must too).
 */
const pastePicture = (f: Friend, still: Buffer, html: string) => f.composer.evaluate((input, [b64, html]) => {
  const clipboardData = new DataTransfer();
  clipboardData.items.add(new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], 'image.png', { type: 'image/png' }));
  clipboardData.setData('text/html', html);
  // Set on the event itself: Firefox's constructor ignores `clipboardData` and makes an empty one of its own.
  const paste = new ClipboardEvent('paste', { bubbles: true, cancelable: true });
  Object.defineProperty(paste, 'clipboardData', { value: clipboardData });
  input.dispatchEvent(paste);
}, [still.toString('base64'), html] as const);

/** The picture a friend's log shows, by the SHA-256 of its bytes, once it is there. */
async function shownHash(f: Friend): Promise<string> {
  const shown = f.page.locator('.chat-log .att-media img:not(.att-preview)');
  await expect(shown).toHaveCount(1, { timeout: 30_000 });
  const url = (await shown.getAttribute('src'))!;
  return f.page.evaluate(pageHash(url), url);
}

/** What a friend's log shows, top to bottom: the name of each picture, the words of each text. */
const order = (f: Friend) => f.page.locator('.chat-log .att-media img:not(.att-preview), .chat-log .msg-text')
  .evaluateAll((els) => els.map((el) => (el instanceof HTMLImageElement ? el.alt : el.textContent)));

const serveGif = (r: Route) => r.fulfill({ status: 200, contentType: 'image/gif', headers: { 'access-control-allow-origin': '*' }, body: served });

test('a GIF pasted from a browser waits above the composer as the GIF its site serves, and goes with Enter', async ({ crowd }) => {
  const alice = await crowd.open('Alice');
  const bob = await crowd.open('Bob');
  await alice.context.route('https://gifs.example/**', serveGif);
  await pastePicture(alice, png(8, 8), '<meta charset="utf-8"><img src="https://gifs.example/media/dancing%20cat.gif?w=1&amp;h=1" alt="cat">');

  // Shown before it goes: the GIF's own name and size, and the GIF itself as the thumbnail.
  await expect(alice.staged).toHaveCount(1);
  await expect(alice.staged.locator('.name')).toHaveText('dancing cat.gif');
  await expect(alice.staged.locator('.size')).toHaveText(`${served.length} B`);
  const thumb = (await alice.staged.locator('.thumb img').getAttribute('src'))!;
  expect(await alice.page.evaluate(pageHash(thumb), thumb)).toBe(sha256(served));
  await expect(bob.page.locator('.chat-log .att-media')).toHaveCount(0); // nothing sent yet

  await alice.composer.fill('look');
  await alice.composer.press('Enter');
  await expect(alice.staged).toHaveCount(0);
  for (const f of [alice, bob]) expect(await shownHash(f)).toBe(sha256(served));
  await expect(bob.page.locator('.chat-log .msg-text')).toContainText(['look']);
});

test('a phone keyboard may put a picture in the text field, and it waits above it under a name', async ({ crowd, browserName }) => {
  test.skip(browserName !== 'chromium', "Chrome on Android's own rule, by a property Firefox does not have");
  const alice = await crowd.open('Alice', { viewport: { width: 390, height: 844 }, hasTouch: true });
  // What Chrome on Android goes by as the field takes the focus, before it tells the keyboard that pictures are taken.
  await expect(alice.composer).toHaveCSS('-webkit-user-modify', 'read-write');
  // The picture as Chrome hands it over: a paste with the file alone, which has no name.
  const picture = gif(8);
  await alice.composer.evaluate((input, b64) => {
    const clipboardData = new DataTransfer();
    clipboardData.items.add(new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], '', { type: 'image/gif' }));
    input.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData }));
  }, picture.toString('base64'));
  await expect(alice.staged.locator('.name')).toHaveText('image.gif');

  // The field still takes plain text alone.
  await alice.composer.pressSequentially('look **here**');
  await alice.composer.press('Enter');
  await alice.composer.pressSequentially('now');
  await expect(alice.composer).toHaveValue('look **here**\nnow');
  await alice.sendButton.click();
  await expect(alice.staged).toHaveCount(0);
  await expect.poll(() => order(alice)).toEqual(['image.gif', 'look here\nnow']);
});

test('Send waits for a picture whose original is still coming; then the pictures go in the order shown, and the text after them', async ({ crowd }) => {
  const alice = await crowd.open('Alice');
  const bob = await crowd.open('Bob');
  let release!: () => void;
  const held = new Promise<void>((r) => { release = r; });
  const second = gif(12); // other bytes, so another file
  await alice.context.route('https://gifs.example/first.gif', async (r) => { await held; await serveGif(r); });
  await alice.context.route('https://gifs.example/second.gif', (r) => r.fulfill({ status: 200, contentType: 'image/gif', headers: { 'access-control-allow-origin': '*' }, body: second }));
  await pastePicture(alice, png(8, 8), '<img src="https://gifs.example/first.gif">');
  await pastePicture(alice, png(12, 12), '<img src="https://gifs.example/second.gif">');
  await expect(alice.staged.locator('.name')).toHaveText(['image.png', 'second.gif']);
  await alice.composer.fill('look at these');
  await expect(alice.staged.nth(1)).not.toHaveClass(/pending/);
  await alice.composer.press('Enter');
  // Nothing went: the first picture is still coming, and the text stays where it was written.
  await expect(alice.staged.nth(0)).toHaveClass(/pending/);
  await expect(alice.staged.nth(0).locator('.size')).toHaveText('Getting the original…');
  await expect(alice.sendButton).toBeDisabled();
  await expect(alice.composer).toHaveValue('look at these');
  expect(alice.wire.frames('up', 'file')).toEqual([]);
  release();
  await expect(alice.staged.locator('.name')).toHaveText(['first.gif', 'second.gif']);
  await expect(alice.sendButton).toBeEnabled(); // the original in, and made ready to send
  await alice.composer.press('Enter');
  await expect(alice.staged).toHaveCount(0);

  for (const f of [alice, bob]) await expect.poll(() => order(f), { timeout: 30_000 }).toEqual(['first.gif', 'second.gif', 'look at these']);
});

test('a picture pasted from a site that does not let the page read it waits as the still picture the browser copied', async ({ crowd }) => {
  const alice = await crowd.open('Alice');
  const bob = await crowd.open('Bob');
  // How a fetch the site's CORS refuses ends for the page: a network error, as here.
  await alice.context.route('https://gifs.example/**', (r) => r.abort('failed'));
  alice.expectWarning(/gifs\.example|Failed to load resource/);
  const still = png(640, 480);
  await pastePicture(alice, still, '<img src="https://gifs.example/media/cat.gif">');

  await expect(alice.staged.locator('.name')).toHaveText('image.png');
  await alice.sendButton.click();
  expect(await shownHash(bob)).toBe(sha256(still));
});

test('a photo copied from a page whose img src is a placeholder goes as the photo the browser copied', async ({ crowd }) => {
  const alice = await crowd.open('Alice');
  const bob = await crowd.open('Bob');
  // A page that loads pictures late: its src a 1-pixel GIF of its own, the photo shown from srcset. The browser copies the photo.
  await alice.context.route('https://news.example/spacer.gif', (r) => r.fulfill({ status: 200, contentType: 'image/gif', headers: { 'access-control-allow-origin': '*' }, body: gif(1) }));
  const still = png(640, 480);
  await pastePicture(alice, still, '<img src="https://news.example/spacer.gif" srcset="https://news.example/photo-1280.jpg 2x" alt="">');
  await expect(alice.staged).not.toHaveClass(/pending/);
  await expect(alice.staged.locator('.name')).toHaveText('image.png');
  await alice.sendButton.click();
  expect(await shownHash(bob)).toBe(sha256(still));
});

test('a file removed from above the composer is not sent, and one picked with the attach button waits for Send', async ({ crowd }) => {
  const alice = await crowd.open('Alice');
  const bob = await crowd.open('Bob');
  await alice.page.getByTestId('attach').setInputFiles([
    { name: 'stripes.png', mimeType: 'image/png', buffer: png(64, 48) },
    { name: 'notes.zip', mimeType: 'application/zip', buffer: Buffer.from('zip') },
  ]);
  await expect(alice.staged.locator('.name')).toHaveText(['stripes.png', 'notes.zip']);
  await expect(alice.staged.nth(1).locator('.thumb')).toHaveText('ZIP'); // no picture of a file that is not one
  await expect(alice.sendButton).toBeEnabled(); // with no text
  await alice.staged.nth(0).getByRole('button', { name: 'Remove stripes.png' }).click();
  await expect(alice.staged.locator('.name')).toHaveText(['notes.zip']);
  await alice.sendButton.click();

  await expect(bob.page.locator('.chat-log .att-card .att-name')).toHaveText(['notes.zip']);
  await expect(bob.page.locator('.chat-log .att-media')).toHaveCount(0);
});

/**
 * Drags a file from the desktop onto an element and drops it there, as the browser does: enter and over, then (once
 * the page has said what a drop does) the drop. Returns whether the page kept the drop from the browser, which would
 * open the file in place of the app. With `drop` false the drag stops there, with no leave and no drop.
 */
async function dropFile(target: Locator, hint: string, name: string, bytes: Buffer, type: string, drop = true): Promise<boolean> {
  const dataTransfer = await target.page().evaluateHandle(([name, b64, type]) => {
    const d = new DataTransfer();
    d.items.add(new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], name, { type }));
    return d;
  }, [name, bytes.toString('base64'), type] as const);
  const fire = (kind: string) => target.evaluate((el, [kind, dataTransfer]) => {
    const e = new DragEvent(kind, { bubbles: true, cancelable: true, dataTransfer });
    el.dispatchEvent(e);
    return e.defaultPrevented;
  }, [kind, dataTransfer] as const);
  await fire('dragenter');
  // Over and over while it waits, as a browser fires it: one dragover keeps the frame up for a few seconds only.
  await expect(async () => {
    expect(await fire('dragover')).toBe(true); // a page that does not take dragover gets no drop at all
    await expect(target.page().locator('.drop-hint')).toHaveText(hint, { timeout: 250 });
  }).toPass();
  return drop && fire('drop');
}

test('a file dropped on the text field or the sidebar waits above the composer, as one dropped on the log does', async ({ crowd }) => {
  const alice = await crowd.open('Alice');
  const bob = await crowd.open('Bob');
  const hint = `Drop to send to ${await alice.page.locator('.room.selected .room-title').textContent()}`;
  for (const [where, name] of [[alice.composer, 'field.png'], [alice.page.locator('aside.side .room-head').first(), 'side.png'], [alice.page.locator('.chat-log'), 'log.png']] as const) {
    expect(await dropFile(where, hint, name, png(16, 12), 'image/png')).toBe(true);
    await expect(alice.page.locator('.drop-hint')).toHaveCount(0); // gone once dropped
  }
  await expect(alice.staged.locator('.name')).toHaveText(['field.png', 'side.png', 'log.png']);
  await expect(alice.composer).toHaveValue(''); // not the file's name typed into the field
  // A drag whose leave never reaches the page (the element under it was taken away) stops sending dragover: the
  // frame goes by itself.
  await dropFile(alice.page.locator('aside.side .room-head').first(), hint, 'gone.png', png(16, 12), 'image/png', false);
  await expect(alice.page.locator('.drop-hint')).toHaveCount(0);
  await expect(alice.staged).toHaveCount(3);
  await alice.sendButton.click();

  await expect(bob.page.locator('.chat-log .att-media img:not(.att-preview)')).toHaveCount(3, { timeout: 30_000 });
});

test('a file dropped on the Report a problem dialog is not staged, unseen, for the room behind it', async ({ crowd }) => {
  const alice = await crowd.open('Alice');
  await openMenu(alice.page);
  await alice.page.getByRole('button', { name: 'Report a problem' }).click();
  const field = alice.page.locator('dialog.report textarea');
  await expect(field).toBeVisible();
  // Not dropFile: no hint shows over a dialog, which sits above the frame.
  const kept = await field.evaluate((el, b64) => {
    const dataTransfer = new DataTransfer();
    dataTransfer.items.add(new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], 'screenshot.png', { type: 'image/png' }));
    const fire = (kind: string) => { const e = new DragEvent(kind, { bubbles: true, cancelable: true, dataTransfer }); el.dispatchEvent(e); return e.defaultPrevented; };
    fire('dragenter');
    const over = fire('dragover');
    fire('drop');
    return over;
  }, png(16, 12).toString('base64'));
  expect(kept).toBe(true); // still never opened by the browser in place of the app
  await alice.page.locator('dialog.report').getByRole('button', { name: 'Close' }).click();
  await expect(alice.page.locator('.drop-hint')).toHaveCount(0);
  await expect(alice.staged).toHaveCount(0);
});

test('files waiting for Send, photographed on a phone and a desktop for the owner to look at', async ({ crowd }, testInfo) => {
  // Into the folder e2e.yml keeps from Chromium on every run (as themes.spec.ts does), so the look can be judged from CI.
  const dir = join('e2e-themes', testInfo.project.name);
  mkdirSync(dir, { recursive: true });
  const phone = await crowd.open('Alice', { viewport: { width: 390, height: 780 }, deviceScaleFactor: 3 });
  const desktop = await crowd.open('Carol', { viewport: { width: 1200, height: 800 }, deviceScaleFactor: 2 });
  for (const f of [phone, desktop]) {
    await f.context.route('https://gifs.example/**', () => new Promise(() => {})); // still coming, for the whole test
    f.expectWarning(/gifs\.example|Failed to load resource/); // given up on after 10 s, should the test take that long
    await f.page.getByTestId('attach').setInputFiles([
      { name: 'holiday-photo-from-the-beach-at-sunset-2026.png', mimeType: 'image/png', buffer: png(640, 480) },
      { name: 'notes.zip', mimeType: 'application/zip', buffer: Buffer.from('zip') },
    ]);
    await pastePicture(f, png(64, 48), '<img src="https://gifs.example/media/cat.gif">');
    await expect(f.staged).toHaveCount(3);
    await f.composer.fill('the beach!');
    const name = f === phone ? 'staged-phone' : 'staged-desktop';
    const body = await f.page.screenshot({ path: join(dir, `${name}.png`), animations: 'disabled' });
    await testInfo.attach(name, { body, contentType: 'image/png' });
    // Nothing of the composer runs off a phone's screen.
    expect(await f.page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  }
});

test('a file that does not show inline waits for a click, then saves under its own name', async ({ crowd }) => {
  const alice = await crowd.open('Alice');
  const bob = await crowd.open('Bob');
  const notes = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="window.pwned=1"/>');
  await alice.attach({ name: 'notes.svg', mimeType: 'image/svg+xml', buffer: notes });

  const card = bob.page.locator('.chat-log .att-card');
  await expect(card.locator('.att-name')).toHaveText('notes.svg');
  await expect(card.locator('a.att-save')).toHaveCount(0);
  await card.locator('button.att-get').click();
  const save = card.locator('a.att-save');
  await expect(save).toHaveAttribute('download', 'notes.svg', { timeout: 30_000 });
  const url = (await save.getAttribute('href'))!;
  expect(await bob.page.evaluate(pageHash(url), url)).toBe(sha256(notes));
  // Never rendered: an SVG is offered as bytes, not as a picture of the app's origin.
  expect(await bob.page.evaluate(async (u) => (await fetch(u)).headers.get('content-type'), url)).toBe('application/octet-stream');
  expect(await bob.page.evaluate(() => (window as unknown as { pwned?: number }).pwned)).toBeUndefined();
});

/** The same PNG with `bytes` of noise in a private chunk before its end: still a picture, as heavy as a phone photo. */
function heavy(picture: Buffer, bytes: number): Buffer {
  const data = randomBytes(bytes);
  const body = Buffer.concat([Buffer.from('daVe', 'ascii'), data]);
  const chunk = Buffer.alloc(body.length + 8);
  chunk.writeUInt32BE(data.length, 0);
  body.copy(chunk, 4);
  chunk.writeUInt32BE(crc32(body), body.length + 4);
  return Buffer.concat([picture.subarray(0, picture.length - 12), chunk, picture.subarray(picture.length - 12)]); // IEND last
}

test('a pull outlives a blip of the puller\'s socket, and the picture still shows by itself', async ({ crowd }) => {
  test.slow();
  const alice = await crowd.open('Alice');
  const bob = await crowd.open('Bob');
  // Alice's uplink stalls after four chunks of a pull (64 KB slices), until let go: a slow line, held still by the test.
  await alice.page.evaluate(() => {
    const read = Blob.prototype.arrayBuffer;
    let chunks = 0;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    (window as unknown as { releasePull: () => void }).releasePull = release;
    Blob.prototype.arrayBuffer = async function (this: Blob) {
      if (this.size === 64 * 1024 && ++chunks > 4) await gate;
      return read.call(this);
    };
  });
  const picture = heavy(png(640, 480), 2 * 1024 * 1024);
  await alice.attach({ name: 'big.png', mimeType: 'image/png', buffer: picture });
  await expect(bob.page.locator('.chat-log .att-media figcaption')).toHaveText(/\b[1-9]\d?% of/, { timeout: 30_000 });

  // Bob's socket drops and comes back, as on a Wi-Fi to mobile handover; the file link between them is not the socket.
  await bob.wire.cut();
  await expect.poll(() => alice.online()).not.toContain('Bob');
  bob.wire.restore();
  await bob.connected();
  await alice.page.evaluate(() => (window as unknown as { releasePull: () => void }).releasePull());

  const shown = bob.page.locator('.chat-log .att-media img:not(.att-preview)');
  await expect(shown).toHaveCount(1, { timeout: 60_000 });
  await expect.poll(() => shown.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(640);
  const url = (await shown.getAttribute('src'))!;
  expect(await bob.page.evaluate(pageHash(url), url)).toBe(sha256(picture));
});

test('a picture that could not be pulled while its sender was frozen is pulled once she is back', async ({ crowd }) => {
  test.slow();
  const alice = await crowd.open('Alice');
  const bob = await crowd.open('Bob');
  // Alice's tab is in the background: her socket is still there, but nothing she is sent is answered.
  alice.wire.down = (frame) => (frame.includes('"t":"link"') ? null : frame);
  // From her alone: the server does not get to keep it (ADR 0009), else it would give it while she cannot be reached.
  alice.wire.up = (frame) => (frame.startsWith('{"t":"piece"') ? null : frame);
  const picture = png(640, 480);
  await alice.attach({ name: 'stripes.png', mimeType: 'image/png', buffer: picture });
  await expect(bob.page.locator('.chat-log .att-media figcaption')).toContainText("Couldn't reach Alice", { timeout: 45_000 });

  // She opens the tab again: the phone had dropped her socket, and she comes back online.
  alice.wire.down = null;
  await alice.wire.cut();
  await expect.poll(() => bob.online()).not.toContain('Alice');
  alice.wire.restore();
  await alice.connected();
  await expect.poll(() => bob.online()).toContain('Alice');

  // Pictures load by themselves (ADR 0006): no click, now that whoever has it is here again.
  const shown = bob.page.locator('.chat-log .att-media img:not(.att-preview)');
  await expect(shown).toHaveCount(1, { timeout: 30_000 });
  const url = (await shown.getAttribute('src'))!;
  expect(await bob.page.evaluate(pageHash(url), url)).toBe(sha256(picture));
});

test('a file sent again by a second friend comes from her while the first is away', async ({ crowd }) => {
  const alice = await crowd.open('Alice');
  const bob = await crowd.open('Bob');
  const carol = await crowd.open('Carol');
  const meme = randomBytes(50_000);
  await alice.attach({ name: 'meme.zip', mimeType: 'application/zip', buffer: meme });
  const cards = bob.page.locator('.chat-log .att-card');
  await expect(cards).toHaveCount(1);

  await alice.close();
  await expect.poll(() => bob.online()).not.toContain('Alice');
  await carol.attach({ name: 'meme.zip', mimeType: 'application/zip', buffer: meme });
  await expect(cards).toHaveCount(2);

  // Bob asks for Carol's copy: Carol is online and has it.
  const carols = cards.nth(1);
  await carols.locator('button.att-get').click();
  await expect(carols).not.toContainText('Waiting for Carol');
  const save = carols.locator('a.att-save');
  await expect(save).toHaveAttribute('download', 'meme.zip', { timeout: 30_000 });
  const url = (await save.getAttribute('href'))!;
  expect(await bob.page.evaluate(pageHash(url), url)).toBe(sha256(meme));
});

// Report of 2026-10-16 (PR #67 preview, Android): "Couldn't reach" a friend, and "Try again" stayed at 0% though she was
// online. The pulls that never connected left their links open on her side for a minute, two per friend at most, so
// every new ask from that friend in that minute went unanswered.
test('regression: a pull tried again after its friend could not be reached is answered', async ({ crowd }) => {
  test.slow();
  const alice = await crowd.open('Alice');
  const bob = await crowd.open('Bob');
  // Alice's answers never reach Bob: his pulls do not connect, and give up. Nor does the server get to keep the files
  // (ADR 0009), else it would give them while she cannot be reached.
  alice.wire.up = (frame) => (frame.startsWith('{"t":"link"') || frame.startsWith('{"t":"piece"') ? null : frame);
  for (const [i, name] of ['one.png', 'two.png'].entries()) {
    await alice.attach({ name, mimeType: 'image/png', buffer: png(64 + i, 48) });
  }
  const failed = bob.page.locator('.chat-log .att-media figcaption', { hasText: "Couldn't reach Alice" });
  await expect(failed).toHaveCount(2, { timeout: 60_000 });

  // The line is fine again; Bob tries once more, at once.
  alice.wire.up = null;
  await failed.first().getByRole('button', { name: 'Try again' }).click();
  await expect(bob.page.locator('.chat-log .att-media img:not(.att-preview)')).toHaveCount(1, { timeout: 15_000 });
});

/** Every 64 KB slice a holder reads for a pull takes a second: a phone's slow uplink, so pulls stay under way a while. */
const slowUplink = () => {
  const read = Blob.prototype.arrayBuffer;
  Blob.prototype.arrayBuffer = async function (this: Blob) {
    if (this.size === 64 * 1024) await new Promise((resolve) => setTimeout(resolve, 1000));
    return read.call(this);
  };
};

// Review of PR #68 (Grumpy Friend), 2026-10-16: a phone's browser kills the tab mid-pull, and its links never say
// goodbye. Alice's two links to Bob were up and busy, so neither counted as given up, and every ask from his reopened
// tab found no place.
test('regression: pictures asked again after the puller\'s tab died mid-pull come, though his old links never closed', async ({ crowd, browserName }) => {
  test.skip(browserName !== 'chromium', 'crashes the renderer through CDP');
  test.slow();
  const alice = await crowd.open('Alice');
  const bob = await crowd.open('Bob');
  await alice.page.evaluate(slowUplink);
  for (const [i, buffer] of [heavy(png(640, 480), 2 * 1024 * 1024), heavy(png(480, 640), 2 * 1024 * 1024)].entries()) {
    await alice.attach({ name: `big-${i}.png`, mimeType: 'image/png', buffer });
  }
  // Both under way, and kept: the reopened tab finds them in its history and pulls them by itself.
  await expect(bob.page.locator('.chat-log .att-media figcaption', { hasText: /\b[1-9]\d?% of/ })).toHaveCount(2, { timeout: 30_000 });
  await expect.poll(async () => (await bob.storedTexts()).sort()).toEqual(['big-0.png', 'big-1.png']);

  // The tab is killed: nothing goes out, on the socket or on the links. He opens it again at once, same browser.
  const cdp = await bob.context.newCDPSession(bob.page);
  const crashed = bob.page.waitForEvent('crash');
  void cdp.send('Page.crash').catch(() => {});
  await crashed;
  bob.page = await bob.context.newPage();
  bob.watch(bob.page);
  await bob.open();

  await expect(bob.page.locator('.chat-log .att-media img:not(.att-preview)')).toHaveCount(2, { timeout: 120_000 });
});

/** A room's attachment hooks (client/room.ts), in a page that shows one room. */
const files = (f: Friend) => ({
  call: <T>(name: string, ...args: unknown[]) => f.page.evaluate(([n, a]) => {
    const rooms = (window as unknown as { __daveFiles: Record<string, Record<string, (...x: unknown[]) => unknown>> }).__daveFiles;
    return Object.values(rooms)[0]![n as string]!(...(a as unknown[]));
  }, [name, args] as const) as Promise<T>,
  fired: async () => (await files(f).call<Array<{ kind: string }>>('invariants')).map((v) => v.kind),
});

// Attachments ticket 04: the chat never says a file is coming when nothing can bring it. Every other test checks that the
// watchdog stays quiet ([invariant] warnings fail a test); here each invariant is broken on purpose through the hooks.
test('a pull shown under way with none running is reported (file_pulling_stuck)', async ({ crowd }) => {
  const alice = await crowd.open('Alice');
  const bob = await crowd.open('Bob');
  await needHooks(bob);
  await alice.attach({ name: 'stripes.png', mimeType: 'image/png', buffer: png(64, 48) });
  await expect(bob.page.locator('.chat-log .att-media img:not(.att-preview)')).toHaveCount(1, { timeout: 30_000 });
  const [hash] = Object.keys(await files(bob).call<Record<string, string>>('attachments'));
  bob.expectInvariant('file_pulling_stuck');
  await files(bob).call('pretend', hash, 'pulling');
  await expect.poll(files(bob).fired, { timeout: 30_000 }).toEqual(['file_pulling_stuck']);
  const [report] = await files(bob).call<Array<{ heldMs: number; snapshot: Record<string, unknown> }>>('invariants');
  expect(report!.heldMs).toBeGreaterThanOrEqual(10_000);
  expect(report!.snapshot).toMatchObject({ file: { status: 'pulling', running: false } });
  expect(JSON.stringify(report)).not.toContain(hash!); // no hashes
});

test('waiting for a friend to come online while one who has it is online is reported (file_waiting_online)', async ({ crowd }) => {
  const alice = await crowd.open('Alice');
  const bob = await crowd.open('Bob');
  await needHooks(bob);
  await alice.attach({ name: 'notes.zip', mimeType: 'application/zip', buffer: Buffer.from('zip') });
  await expect(bob.page.locator('.chat-log .att-card')).toHaveCount(1);
  const [hash] = Object.keys(await files(bob).call<Record<string, string>>('attachments'));
  bob.expectInvariant('file_waiting_online');
  await files(bob).call('pretend', hash, 'waiting');
  await expect(bob.page.locator('.chat-log .att-card')).toContainText('Waiting for Alice');
  await expect.poll(files(bob).fired, { timeout: 30_000 }).toEqual(['file_waiting_online']);
});

// Review of PR #69 (Grumpy Friend), 2026-10-16: a pull cancelled and asked again while the first still waited for its
// ICE servers ran twice; the first one's end set the picture back to the button over the second, and took the second's
// bookkeeping with it, so Cancel then stopped nothing.
test('regression: a picture cancelled and asked again while its first pull waited is one pull, and Cancel stops it', async ({ crowd }) => {
  test.slow();
  const alice = await crowd.open('Alice');
  const bob = await crowd.open('Bob');
  await alice.page.evaluate(slowUplink);
  // The Room's ICE servers for links never reach Bob: each pull of his waits its 5 s for them (client/links.ts).
  bob.wire.down = (frame) => (frame.includes('"t":"linkice"') ? null : frame);
  await alice.attach({ name: 'big.png', mimeType: 'image/png', buffer: heavy(png(640, 480), 2 * 1024 * 1024) });
  const media = bob.page.locator('.chat-log .att-media');
  await media.getByRole('button', { name: 'Cancel' }).click({ timeout: 30_000 });
  await media.locator('button.att-get').click(); // both within the first pull's 5 s wait
  await expect(media.locator('figcaption')).toHaveText(/\b[1-9]\d?% of/, { timeout: 30_000 });
  // Bob changes his mind once more: it stops, and stays stopped while five more slices would have come.
  await media.getByRole('button', { name: 'Cancel' }).click();
  await expect(media.locator('button.att-get')).toBeVisible();
  await bob.page.waitForTimeout(5_000);
  await expect(media.locator('button.att-get')).toBeVisible();
  await expect(media.locator('img:not(.att-preview)')).toHaveCount(0);
});

// Attachments ticket 05 (Grumpy Friend, review of PR #68): Alice switches apps for half a minute after posting. The Room
// keeps her online (silence sweep 90 s), Bob's pull finds nobody answering, and when she answers again nothing tried it.
test('a picture that could not be pulled while its sender was briefly away comes by itself once she answers', async ({ crowd }) => {
  test.slow();
  const alice = await crowd.open('Alice');
  const bob = await crowd.open('Bob');
  const held: string[] = [];
  alice.wire.down = (frame) => { if (!frame.includes('"t":"link"')) return frame; held.push(frame); return null; };
  // From her alone: the server does not get to keep it (ADR 0009), else it would give it while she cannot be reached.
  alice.wire.up = (frame) => (frame.startsWith('{"t":"piece"') ? null : frame);
  const picture = png(640, 480);
  await alice.attach({ name: 'stripes.png', mimeType: 'image/png', buffer: picture });
  await expect(bob.page.locator('.chat-log .att-media figcaption')).toContainText("Couldn't reach Alice. Trying again soon.", { timeout: 45_000 });

  // She is back: what was sent meanwhile reaches her at once, and she answers it. Nobody left the room or came back.
  alice.wire.down = null;
  for (const frame of held.splice(0)) alice.wire.deliver(frame);
  expect(await bob.online()).toContain('Alice');

  const shown = bob.page.locator('.chat-log .att-media img:not(.att-preview)');
  await expect(shown).toHaveCount(1, { timeout: 60_000 });
  const url = (await shown.getAttribute('src'))!;
  expect(await bob.page.evaluate(pageHash(url), url)).toBe(sha256(picture));
});

// Attachments ticket 05 (Grumpy Friend, review of PR #68): a holder serves eight links at once. Five friends pulling two
// photos each from a slow phone ask for ten: she now answers the two she has no place for "busy", and they ask again.
test('every friend gets the pictures of a busy holder by itself, once her places free', async ({ crowd }) => {
  test.slow();
  const alice = await crowd.open('Alice');
  const pullers = [];
  for (const name of ['Bob', 'Carol', 'Dave', 'Erin', 'Frank']) pullers.push(await crowd.open(name));
  await alice.page.evaluate(slowUplink);
  for (const [i, buffer] of [heavy(png(640, 480), 1024 * 1024), heavy(png(480, 640), 1024 * 1024)].entries()) {
    await alice.attach({ name: `big-${i}.png`, mimeType: 'image/png', buffer });
  }
  for (const f of pullers) {
    await expect(f.page.locator('.chat-log .att-media img:not(.att-preview)'), `${f.name} has both`).toHaveCount(2, { timeout: 180_000 });
  }
});

// PR #69's preview, 2026-10-16 (Firefox): Bob's Try again came in the second his socket was being replaced after a
// drop (ticket 57). The pull's offer could not go out, nothing said so, and it sat at 0% for its whole connect timeout.
test('regression: a pull asked while the socket is being replaced is not left waiting for an offer that never went', async ({ crowd }) => {
  test.slow();
  const alice = await crowd.open('Alice');
  const bob = await crowd.open('Bob');
  await alice.attach({ name: 'notes.zip', mimeType: 'application/zip', buffer: Buffer.from('zip, zip') });
  const card = bob.page.locator('.chat-log .att-card');
  await expect(card).toHaveCount(1);
  // His socket is gone and not back yet: he asks all the same.
  await bob.wire.cut();
  await card.locator('button.att-get').click();
  bob.wire.restore();
  await bob.connected();
  // Well inside the 20 s a pull waits for an answer: the ask did not wait for one that could never come.
  await expect(card.locator('a.att-save')).toHaveAttribute('download', 'notes.zip', { timeout: 15_000 });
});

// Attachments ticket 02: a file comes from any friend who has it, not only from those who sent it. Bob pulled Alice's
// file; Alice is gone, and so is Bob for a while. Carol asks Dave, who never pulled it: he says so, and the file waits.
// When Bob is back Carol asks him, not Dave again, and gets it from him.
test('a file comes from a friend who pulled it once its sender is gone, past one who does not have it', async ({ crowd }) => {
  test.slow();
  const alice = await crowd.open('Alice');
  const bob = await crowd.open('Bob');
  const carol = await crowd.open('Carol');
  const dave = await crowd.open('Dave');
  const notes = randomBytes(40_000);
  // Friend to friend only: the server does not get to keep it (ADR 0009), else it would give it once Alice is gone.
  alice.wire.up = (frame) => (frame.startsWith('{"t":"piece"') ? null : frame);
  await alice.attach({ name: 'notes.zip', mimeType: 'application/zip', buffer: notes });
  const bobs = bob.page.locator('.chat-log .att-card');
  await bobs.locator('button.att-get').click();
  await expect(bobs.locator('a.att-save')).toHaveAttribute('download', 'notes.zip', { timeout: 30_000 });
  await expect(dave.page.locator('.chat-log .att-card')).toHaveCount(1);
  const keyOf = (f: Friend) => (JSON.parse(f.wire.log.find((x) => x.dir === 'down' && x.frame.startsWith('{"t":"welcome"'))!.frame) as { you: { publicKey: string } }).you.publicKey;
  const [daveKey, bobKey] = [keyOf(dave), keyOf(bob)];
  /** The links Carol opened to a friend, by their offers. */
  const offersTo = (key: string) => carol.wire.log.filter((x) => x.dir === 'up' && x.frame.startsWith(`{"t":"link","to":"${key}"`) && x.frame.includes('"type":"offer"')).length;

  // Alice leaves; Bob closes his tab, his store kept in his browser.
  await alice.close();
  await bob.page.close();
  await expect.poll(async () => (await carol.online()).sort()).toEqual(['Carol', 'Dave']);
  const carols = carol.page.locator('.chat-log .att-card');
  await carols.locator('button.att-get').click();
  await expect(carols).toContainText('Waiting for Alice', { timeout: 30_000 });
  expect(offersTo(daveKey), 'Dave was asked, and said it is not there').toBeGreaterThanOrEqual(1);

  // Bob is back: Carol asks him, not Dave again, and gets it.
  const asked = offersTo(daveKey);
  bob.page = await bob.context.newPage();
  bob.watch(bob.page);
  await bob.open();
  const save = carols.locator('a.att-save');
  await expect(save).toHaveAttribute('download', 'notes.zip', { timeout: 30_000 });
  const url = (await save.getAttribute('href'))!;
  expect(await carol.page.evaluate(pageHash(url), url)).toBe(sha256(notes));
  expect(offersTo(bobKey), 'Bob gave it').toBeGreaterThanOrEqual(1);
  expect(offersTo(daveKey), 'Dave, who said it is not there, was not asked again').toBe(asked);
});

// Report of 2026-10-17: "Why is my own 24 MB file gone? Didn't I send it?" A file over 16 MB is served from the file
// picked, never copied (ticket 03), so it is gone with the tab that sent it unless a friend pulled it. Asked for again,
// it said "Alice doesn't have it any more" to Alice herself.
test('regression: my own large file, gone with the tab that sent it, says why to me, not as if a friend had lost it', async ({ crowd }) => {
  test.slow();
  const alice = await crowd.open('Alice');
  const bob = await crowd.open('Bob');
  await alice.attach({ name: 'big.png', mimeType: 'image/png', buffer: heavy(png(640, 480), 17 * 1024 * 1024) });
  await expect(bob.page.locator('.chat-log .att-media button.att-get')).toBeVisible({ timeout: 60_000 });
  await alice.page.reload();
  const mine = alice.page.locator('.chat-log .att-media');
  await mine.locator('button.att-get').click({ timeout: 30_000 });
  const caption = mine.locator('figcaption');
  await expect(caption).toContainText('files over 16 MB stay only while the tab that sent them is open', { timeout: 30_000 });
  await expect(caption).not.toContainText('Alice');
});

// Attachments ticket 03: a large file comes in pieces, each checked and written to disk as it comes, and a pull that
// stopped goes on from the last piece it checked instead of from the start.
test('a large file stopped part way goes on from there, and arrives whole', async ({ crowd }) => {
  test.slow();
  const alice = await crowd.open('Alice');
  const bob = await crowd.open('Bob');
  const picture = heavy(png(640, 480), 20 * 1024 * 1024); // over 16 MB: in pieces, and pulled on a click
  await alice.attach({ name: 'big.png', mimeType: 'image/png', buffer: picture });
  const media = bob.page.locator('.chat-log .att-media');
  await expect(media.locator('button.att-get')).toBeVisible({ timeout: 60_000 });
  // Once it is announced, Alice's uplink stalls after 272 slices of 64 KB (17 MB, past the first segment), until let go.
  await alice.page.evaluate(() => {
    const read = Blob.prototype.arrayBuffer;
    let slices = 0;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    (window as unknown as { releasePull: () => void }).releasePull = release;
    Blob.prototype.arrayBuffer = async function (this: Blob) {
      if (this.size === 64 * 1024 && ++slices > 272) await gate;
      return read.call(this);
    };
  });
  await media.locator('button.att-get').click();
  await expect(media.locator('figcaption')).toHaveText(/\b8\d% of 20 MB/, { timeout: 60_000 });
  // Bob stops it: the 17 MB he checked are kept (of a little over 20), and the button says so.
  const kept = Math.floor((100 * 17 * 1024 * 1024) / picture.length);
  await media.getByRole('button', { name: 'Cancel' }).click();
  await expect(media.locator('button.att-get')).toHaveText(new RegExp(`Resume, ${kept}% of 20 MB`));
  // Going on, with Alice's uplink still held: it starts there, not at 0, before a byte more can come.
  await media.locator('button.att-get').click();
  await expect(media.locator('figcaption')).toHaveText(new RegExp(`\\b${kept}% of 20 MB`), { timeout: 30_000 });
  await alice.page.evaluate(() => (window as unknown as { releasePull: () => void }).releasePull());
  const shown = media.locator('img:not(.att-preview)');
  await expect(shown).toHaveCount(1, { timeout: 120_000 });
  const url = (await shown.getAttribute('src'))!;
  expect(await bob.page.evaluate(pageHash(url), url)).toBe(sha256(picture));
});

// Report of 2026-10-16: a friend's download of a 24 MB photo on an iPhone was cut off by leaving the app, and started
// again from 0 bytes. Only whole segments of 16 MB were kept, so nothing of a file under 32 MB ever was before its end.
test('a large file cut off by a reload before 16 MB goes on from what it checked', async ({ crowd }) => {
  test.slow();
  const alice = await crowd.open('Alice');
  const bob = await crowd.open('Bob');
  const picture = heavy(png(640, 480), 20 * 1024 * 1024);
  await alice.attach({ name: 'big.png', mimeType: 'image/png', buffer: picture });
  const media = bob.page.locator('.chat-log .att-media');
  await expect(media.locator('button.att-get')).toBeVisible({ timeout: 60_000 });
  // Alice's uplink stalls after 160 slices of 64 KB (10 MB, inside the first segment), until let go.
  await alice.page.evaluate(() => {
    const read = Blob.prototype.arrayBuffer;
    let slices = 0;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    (window as unknown as { releasePull: () => void }).releasePull = release;
    Blob.prototype.arrayBuffer = async function (this: Blob) {
      if (this.size === 64 * 1024 && ++slices > 160) await gate;
      return read.call(this);
    };
  });
  await media.locator('button.att-get').click();
  const half = Math.floor((100 * 10 * 1024 * 1024) / picture.length);
  await expect(media.locator('figcaption')).toHaveText(new RegExp(`\\b${half}% of 20 MB`), { timeout: 60_000 });
  // What Bob checked reaches his disk while the pull still runs: a phone leaving the app gets no chance to save it.
  await expect.poll(() => bob.page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => { const r = indexedDB.open('dave'); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
    try {
      const store = db.transaction('kv', 'readonly').objectStore('kv');
      const all = await new Promise<{ keys: IDBValidKey[]; values: unknown[] }>((resolve, reject) => {
        const keys = store.getAllKeys(), values = store.getAll();
        values.onsuccess = () => resolve({ keys: keys.result, values: values.result });
        values.onerror = () => reject(values.error);
      });
      return all.keys.flatMap((k, i) => (String(k).startsWith('partial:') ? [(all.values[i] as { verified: number }).verified] : []));
    } finally { db.close(); }
  }), { message: 'the 10 MB Bob checked are kept on disk', timeout: 15_000 }).toEqual([10 * 1024 * 1024]);
  await bob.page.reload();
  const again = bob.page.locator('.chat-log .att-media');
  await expect(again.locator('button.att-get')).toHaveText(new RegExp(`Resume, ${half}% of 20 MB`), { timeout: 30_000 });
  // Going on, with Alice's uplink still held: it starts there, not at 0, before a byte more can come.
  await again.locator('button.att-get').click();
  await expect(again.locator('figcaption')).toHaveText(new RegExp(`\\b${half}% of 20 MB`), { timeout: 30_000 });
  await alice.page.evaluate(() => (window as unknown as { releasePull: () => void }).releasePull());
  const shown = again.locator('img:not(.att-preview)');
  await expect(shown).toHaveCount(1, { timeout: 120_000 });
  const url = (await shown.getAttribute('src'))!;
  expect(await bob.page.evaluate(pageHash(url), url)).toBe(sha256(picture));
});

// Grumpy Friend, review of the report of 2026-10-16: each piece is flushed to disk and its progress saved before the next,
// and a cheap phone does that slower than Wi-Fi brings the bytes. Every byte was in and still being written when the
// wait for a sign of life, fed by arriving frames only, called the link lost (client/links.ts, `receive`).
test('a large file that comes faster than the disk takes it is not called a dropped connection', async ({ crowd }) => {
  test.slow();
  const alice = await crowd.open('Alice');
  const bob = await crowd.open('Bob');
  const picture = heavy(png(640, 480), 20 * 1024 * 1024);
  await alice.attach({ name: 'big.png', mimeType: 'image/png', buffer: picture });
  const media = bob.page.locator('.chat-log .att-media');
  await expect(media.locator('button.att-get')).toBeVisible({ timeout: 60_000 });
  // Bob's disk takes 1.5 s a piece: some 30 s of writing after Alice's last byte, past the 20 s wait.
  await bob.page.evaluate(() => {
    const post = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function (this: Worker, message: unknown, transfer?: Transferable[]) {
      const go = () => post.call(this, message, { transfer: transfer ?? [] });
      if ((message as { t?: string })?.t === 'write') setTimeout(go, 1500); else go();
    } as Worker['postMessage'];
    const w = window as unknown as { failed: boolean };
    w.failed = false;
    new MutationObserver(() => { if (document.querySelector('.chat-log .att-media[data-status="failed"]')) w.failed = true; })
      .observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-status'] });
  });
  await media.locator('button.att-get').click();
  const shown = media.locator('img:not(.att-preview)');
  await expect(shown).toHaveCount(1, { timeout: 120_000 });
  expect(await bob.page.evaluate(() => (window as unknown as { failed: boolean }).failed), 'the pull never failed').toBe(false);
  const url = (await shown.getAttribute('src'))!;
  expect(await bob.page.evaluate(pageHash(url), url)).toBe(sha256(picture));
});

// Grumpy Friend: a pull stopped on the app before 2026-10-17 kept its first 16 MB as a segment, `<hash>.0`, and its button
// says "Resume, 79%" after the update. It goes on from there, not from 0.
test('a large file part pulled by the app before 2026-10-17 goes on from its segments, as its button says', async ({ crowd }) => {
  test.slow();
  const alice = await crowd.open('Alice');
  const bob = await crowd.open('Bob');
  await needHooks(bob);
  const picture = heavy(png(640, 480), 20 * 1024 * 1024);
  await alice.attach({ name: 'big.png', mimeType: 'image/png', buffer: picture });
  const media = bob.page.locator('.chat-log .att-media');
  await expect(media.locator('button.att-get')).toBeVisible({ timeout: 60_000 });
  // Alice's uplink stalls after 272 slices of 64 KB (17 MB), until let go.
  await alice.page.evaluate(() => {
    const read = Blob.prototype.arrayBuffer;
    let slices = 0;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    (window as unknown as { releasePull: () => void }).releasePull = release;
    Blob.prototype.arrayBuffer = async function (this: Blob) {
      if (this.size === 64 * 1024 && ++slices > 272) await gate;
      return read.call(this);
    };
  });
  await media.locator('button.att-get').click();
  await expect(media.locator('figcaption')).toHaveText(/\b8\d% of 20 MB/, { timeout: 60_000 });
  await media.getByRole('button', { name: 'Cancel' }).click();
  await expect(media.locator('button.att-get')).toHaveText(/Resume/);
  const [hash] = Object.keys(await files(bob).call<Record<string, string>>('attachments'));
  // What the app before left instead: the first 16 MB as segment `<hash>.0`, and its record.
  await bob.page.evaluate(async ([hash, size]) => {
    const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle('files');
    const whole = await (await dir.getFileHandle(hash)).getFile();
    const segment = await (await dir.getFileHandle(`${hash}.0`, { create: true })).createWritable();
    await segment.write(await whole.slice(0, 16 * 1024 * 1024).arrayBuffer());
    await segment.close();
    await dir.removeEntry(hash);
    const db = await new Promise<IDBDatabase>((resolve, reject) => { const r = indexedDB.open('dave'); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('kv', 'readwrite');
      tx.objectStore('kv').put({ verified: 16 * 1024 * 1024, size, at: Date.now() }, `partial:${hash}`);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  }, [hash!, picture.length] as const);
  await bob.page.reload();
  const kept = Math.floor((100 * 16 * 1024 * 1024) / picture.length);
  const again = bob.page.locator('.chat-log .att-media');
  await expect(again.locator('button.att-get')).toHaveText(new RegExp(`Resume, ${kept}% of 20 MB`), { timeout: 30_000 });
  // Going on, with Alice's uplink still held: it starts there, not at 0, before a byte more can come.
  await again.locator('button.att-get').click();
  await expect(again.locator('figcaption')).toHaveText(new RegExp(`\\b${kept}% of 20 MB`), { timeout: 30_000 });
  await alice.page.evaluate(() => (window as unknown as { releasePull: () => void }).releasePull());
  const shown = again.locator('img:not(.att-preview)');
  await expect(shown).toHaveCount(1, { timeout: 120_000 });
  const url = (await shown.getAttribute('src'))!;
  expect(await bob.page.evaluate(pageHash(url), url)).toBe(sha256(picture));
});

// Review of PR #72 (Grumpy Friend): a 4 GB video on a phone with 1 GB free. A full disk was taken for a dropped
// connection and tried again; it says so instead, and is not tried again by itself.
test('a browser out of room for a large file says so, and does not call it a dropped connection', async ({ crowd }) => {
  test.slow();
  const alice = await crowd.open('Alice');
  const bob = await crowd.open('Bob');
  const picture = heavy(png(640, 480), 20 * 1024 * 1024);
  await alice.attach({ name: 'big.png', mimeType: 'image/png', buffer: picture });
  const media = bob.page.locator('.chat-log .att-media');
  await expect(media.locator('button.att-get')).toBeVisible({ timeout: 60_000 });
  // Bob's disk is full after 3 pieces: his file writer (client/filewriter.ts) answers the fourth with the browser's error.
  await bob.page.evaluate(() => {
    const post = Worker.prototype.postMessage;
    let pieces = 0;
    Worker.prototype.postMessage = function (this: Worker, message: unknown, transfer?: Transferable[]) {
      const ask = message as { t?: string; id?: number };
      if (ask?.t === 'write' && ++pieces > 3) {
        setTimeout(() => this.onmessage?.(new MessageEvent('message', { data: { id: ask.id, error: { name: 'QuotaExceededError', message: 'The quota has been exceeded.' } } })));
        return;
      }
      post.call(this, message, { transfer: transfer ?? [] });
    } as Worker['postMessage'];
  });
  await media.locator('button.att-get').click();
  await expect(media).toContainText("This browser can't keep files this large", { timeout: 60_000 });
  await expect(media).not.toContainText('Trying again soon');
});

test('ADR 0009: a picture sent while nobody else was there comes from the server, sealed, once its sender is gone', async ({ crowd }) => {
  const alice = await crowd.open('Alice');
  const picture = heavy(png(640, 480), 2.5 * 1024 * 1024); // three pieces
  await alice.attach({ name: 'stripes.png', mimeType: 'image/png', buffer: picture });
  // All its pieces gone up to the server, sealed: nothing of the picture's bytes in the clear on the wire.
  const pieces = Math.ceil(picture.length / KEPT_PIECE_BYTES);
  expect(pieces).toBe(3);
  await expect.poll(() => new Set(alice.wire.frames<{ n: number }>('up', 'piece').map((p) => p.n)).size).toBe(pieces);
  // Under the file's tag, not its hash, by which whoever has the picture could tell it was sent.
  const hash = createHash('sha256').update(picture).digest('base64url');
  expect(alice.wire.log.filter((l) => l.frame.includes(hash))).toEqual([]);
  // And kept: the server said so of each (on a preview the Store takes a moment; a friend who asks before waits for her).
  await expect.poll(() => new Set(alice.wire.frames<{ n: number; ok: boolean }>('down', 'kept').filter((k) => k.ok).map((k) => k.n)).size).toBe(pieces);
  const plain = picture.subarray(100, 132).toString('base64url');
  expect(alice.wire.log.filter((l) => l.frame.includes(plain))).toEqual([]);
  // Gone as a closed tab goes, and the Room told (ticket 59): one it still lists would be asked first, over a link.
  await alice.close();
  // Bob was never there with Alice: nobody online has it, so the server gives it, and his app checks it.
  const bob = await crowd.open('Bob');
  const shown = bob.page.locator('.chat-log .att-media img:not(.att-preview)');
  await expect(shown).toHaveCount(1, { timeout: 30_000 });
  const url = (await shown.getAttribute('src'))!;
  expect(await bob.page.evaluate(pageHash(url), url)).toBe(sha256(picture));
  expectOnePullOf(bob, pieces);
});

/**
 * The pieces a friend in one room asked the server for, socket by socket (each socket starts with the Room's `challenge`;
 * the app has one at a time per room). A pull from the server asks for them in order, one at a time, from the first: two
 * pulls of the one file would ask for a piece twice on one socket. A socket the network drops under a `fetch` takes its
 * answer with it, and the pull after asks again on the next socket (ticket 81: four `fetch`es for three pieces, every time
 * Bob's first socket on a preview ended with 1006 before the answer came, unheard by the Room).
 */
function expectOnePullOf(f: Friend, pieces: number): void {
  const asked: number[][] = [];
  for (const l of f.wire.log) {
    if (l.dir === 'down' && l.frame.startsWith('{"t":"challenge"')) asked.push([]);
    else if (l.dir === 'up' && l.frame.startsWith('{"t":"fetch"')) asked.at(-1)!.push((JSON.parse(l.frame) as { n: number }).n);
  }
  const all = [...Array(pieces).keys()];
  const each = asked.filter((a) => a.length);
  for (const a of each) expect(a, `pieces asked on one socket: ${JSON.stringify(each)}`).toEqual(all.slice(0, a.length));
  expect(each.at(-1), `every piece, once, on the socket that brought the file: ${JSON.stringify(each)}`).toEqual(all);
}

test('ADR 0009: a picture from the server whose socket drops under a fetch is asked again on the next socket, once', async ({ crowd }) => {
  const alice = await crowd.open('Alice');
  const picture = heavy(png(640, 480), 2.5 * 1024 * 1024); // three pieces
  const pieces = Math.ceil(picture.length / KEPT_PIECE_BYTES);
  await alice.attach({ name: 'stripes.png', mimeType: 'image/png', buffer: picture });
  await expect.poll(() => new Set(alice.wire.frames<{ n: number; ok: boolean }>('down', 'kept').filter((k) => k.ok).map((k) => k.n)).size).toBe(pieces);
  await alice.close();
  // Bob's first socket goes down after his first `fetch` reached the Room and before its answer reached him, as on the
  // previews (ticket 81). The Room answered: the answer is lost with the socket.
  const bob = await crowd.open('Bob', { connect: false });
  let dropped = false;
  bob.wire.down = (frame) => {
    if (dropped || !frame.startsWith('{"t":"piece"')) return frame;
    dropped = true;
    void bob.wire.cut().then(() => bob.wire.restore());
    return null;
  };
  await bob.open();
  // Within the 20 s a `fetch` waits for its answer (client/room.ts, FETCH_TIMEOUT_MS): asked again because the socket
  // went, not because the answer was given up on.
  const shown = bob.page.locator('.chat-log .att-media img:not(.att-preview)');
  await expect(shown).toHaveCount(1, { timeout: 15_000 });
  const url = (await shown.getAttribute('src'))!;
  expect(await bob.page.evaluate(pageHash(url), url)).toBe(sha256(picture));
  // Asked on the socket that lost the answer, then all of it on another. Not a count: a drop of the network's own on
  // top would ask from the first piece once more, and that too is one pull at a time.
  expect(dropped).toBe(true);
  expectOnePullOf(bob, pieces);
});

test('regression: pictures whose socket drops as they come from the server wait for the next socket, none failed, none left out', async ({ crowd }) => {
  // More than are pulled at once (two): the drop finds some under way and the others in the queue.
  const alice = await crowd.open('Alice');
  const pictures = [0, 1, 2, 3, 4].map((n) => heavy(png(640, 480), 300 * 1024 + n)); // one piece each
  for (const [n, buffer] of pictures.entries()) await alice.attach({ name: `${n}.png`, mimeType: 'image/png', buffer });
  const pieces = pictures.reduce((sum, p) => sum + Math.ceil(p.length / KEPT_PIECE_BYTES), 0);
  await expect.poll(() => alice.wire.frames<{ ok: boolean }>('down', 'kept').filter((k) => k.ok).length).toBe(pieces);
  await alice.close();
  const bob = await crowd.open('Bob', { connect: false });
  // Everything his tiles say, from the first on: a word of failure is gone again within a second or two.
  await bob.page.addInitScript(() => {
    const said = new Set<string>();
    (window as unknown as { tilesSaid: Set<string> }).tilesSaid = said;
    new MutationObserver(() => { for (const el of document.querySelectorAll('.att-state')) said.add(el.textContent ?? ''); })
      .observe(document, { subtree: true, childList: true, characterData: true });
  });
  let dropped = false;
  bob.wire.down = (frame) => {
    if (dropped || !frame.startsWith('{"t":"piece"')) return frame;
    dropped = true;
    void bob.wire.cut().then(() => bob.wire.restore());
    return null;
  };
  await bob.open();
  await expect(bob.page.locator('.chat-log .att-media img:not(.att-preview)')).toHaveCount(pictures.length, { timeout: 20_000 });
  expect(dropped).toBe(true);
  const said = await bob.page.evaluate(() => [...(window as unknown as { tilesSaid: Set<string> }).tilesSaid]);
  expect(said.length, 'the tiles were watched').toBeGreaterThan(0);
  expect(said.filter((t) => !/^\d+% of /.test(t)), 'every tile only ever said how far it was').toEqual([]);
});

/** Five pictures of one piece each that the server keeps, their sender gone: a page opened after pulls each from it. Their tags, oldest first. */
async function fivePicturesKept(crowd: Crowd): Promise<string[]> {
  const alice = await crowd.open('Alice');
  const kept = () => alice.wire.frames<{ tag: string; ok: boolean }>('down', 'kept').filter((k) => k.ok);
  const tags: string[] = [];
  for (const n of [0, 1, 2, 3, 4]) {
    await alice.attach({ name: `${n}.png`, mimeType: 'image/png', buffer: heavy(png(640, 480), 300 * 1024 + n) });
    await expect.poll(() => kept().length).toBe(n + 1);
    tags.push(kept().at(-1)!.tag);
  }
  await alice.close();
  return tags;
}
/** The pictures a friend asked the server for, in that order, 0 the oldest. Once each: a drop of the network's own asks again. */
const askedFor = (friend: Friend, tags: string[]): number[] => [...new Set(friend.wire.frames<{ tag: string }>('up', 'fetch').map((f) => tags.indexOf(f.tag)))];

// A friend on Android Chrome, 2026-12-31: opening the app found many GIFs in the chat loading slowly, the newest, on
// screen at the bottom, last. What a page opens with was queued oldest first, two pulled at a time.
test('regression: pictures a page opens with are pulled newest first, the ones on screen at the bottom before older ones', async ({ crowd }) => {
  const tags = await fivePicturesKept(crowd);
  const bob = await crowd.open('Bob');
  await expect(bob.page.locator('.chat-log .att-media img:not(.att-preview)')).toHaveCount(tags.length, { timeout: 30_000 });
  const asked = askedFor(bob, tags);
  expect(asked.length, 'every picture asked of the server').toBe(tags.length);
  // Two go at a time: the first two asked are the two newest, 4 and 3, not the two oldest.
  expect(asked.slice(0, 2).sort(), `pictures in the order asked, 0 the oldest: ${JSON.stringify(asked)}`).toEqual([3, 4]);
});

test('regression: newer pictures that a later frame of the history brings are pulled before older ones still in the queue', async ({ crowd }) => {
  const tags = await fivePicturesKept(crowd);
  const bob = await crowd.open('Bob', { connect: false });
  // A long history comes in several frames, its oldest first: here the three oldest, then, with two of them under way, the rest.
  // On the next socket, should the network drop this one with the two under way, all at once.
  const pieces: Array<() => void> = [];
  let rest = (): void => {};
  bob.wire.down = (frame, pass) => {
    const m = JSON.parse(frame) as { t: string; entries?: unknown[] };
    if (m.t === 'piece') { if (pieces.push(() => pass(frame)) === 2) rest(); return null; }
    if (m.t !== 'history' || m.entries?.length !== tags.length || pieces.length >= 2) return frame;
    rest = () => pass(JSON.stringify({ ...m, entries: m.entries!.slice(3) }));
    return JSON.stringify({ t: 'history', entries: m.entries.slice(0, 3) });
  };
  await bob.open();
  await expect(bob.page.locator('.chat-log .att-media')).toHaveCount(tags.length);
  bob.wire.down = null;
  for (const pass of pieces) pass();
  await expect(bob.page.locator('.chat-log .att-media img:not(.att-preview)')).toHaveCount(tags.length, { timeout: 30_000 });
  const asked = askedFor(bob, tags);
  expect([asked.slice(0, 2).sort(), asked.slice(2, 4).sort(), asked.slice(4)], `pictures in the order asked, 0 the oldest: ${JSON.stringify(asked)}`).toEqual([[1, 2], [3, 4], [0]]);
});

test('ADR 0009: pictures wanted before the Room said who is here come from their sender, who is, not from the server', async ({ crowd }) => {
  const alice = await crowd.open('Alice');
  const bob = await crowd.open('Bob');
  const captions = bob.page.locator('.chat-log .att-media figcaption');
  // Bob's page is opened again while a picture is on its way: he has its announcement, and not its bytes.
  bob.wire.down = (frame) => (frame.includes('"t":"link"') ? null : frame);
  await alice.attach({ name: 'before.png', mimeType: 'image/png', buffer: heavy(png(640, 480), 300 * 1024) });
  await expect(captions).toHaveText([/0% of/]);
  // Let in, and not told yet who is here: a moment, held open by the test. Another picture comes in it. Still no link: the
  // old page could end its pull before the new one opens.
  bob.wire.down = (frame) => (frame.startsWith('{"t":"presence"') || frame.includes('"t":"link"') ? null : frame);
  await bob.page.reload();
  await bob.connected();
  await alice.attach({ name: 'after.png', mimeType: 'image/png', buffer: heavy(png(640, 480), 301 * 1024) });
  await expect(captions).toHaveText([/0% of/, /0% of/]);
  await expect.poll(() => alice.wire.frames<{ ok: boolean }>('down', 'kept').filter((k) => k.ok).length).toBe(2);
  // Carol comes, and the Room says who is here.
  bob.wire.down = null;
  await crowd.open('Carol');
  await expect(bob.page.locator('.chat-log .att-media img:not(.att-preview)')).toHaveCount(2, { timeout: 30_000 });
  expect(bob.wire.frames('up', 'fetch'), 'nothing asked of the server').toEqual([]);
});

test('ADR 0009: a picture whose sender is online but cannot be reached comes from the server', async ({ crowd }) => {
  const alice = await crowd.open('Alice');
  const bob = await crowd.open('Bob');
  // Alice's tab answers no file link (a frozen phone, a network that lets nothing through): she is online all the same.
  alice.wire.down = (frame) => (frame.includes('"t":"link"') ? null : frame);
  const picture = heavy(png(640, 480), 300 * 1024); // two pieces
  await alice.attach({ name: 'stripes.png', mimeType: 'image/png', buffer: picture });
  const shown = bob.page.locator('.chat-log .att-media img:not(.att-preview)');
  await expect(shown).toHaveCount(1, { timeout: 60_000 });
  const url = (await shown.getAttribute('src'))!;
  expect(await bob.page.evaluate(pageHash(url), url)).toBe(sha256(picture));
  expect(await bob.online()).toContain('Alice');
  expect(bob.wire.frames('up', 'fetch').length, 'from the server, after Alice could not be reached').toBeGreaterThan(0);
});

test('ADR 0009: pictures whose sender is online but cannot be reached all come from the server after one wait for her, not one wait each', async ({ crowd }) => {
  test.slow();
  // Report of 2026-11-17: alone in a room with a few YouTube cards, a friend waited about a minute for their pictures.
  // Each waited the 20 s of a link to their sender that never opened, two at a time, then came from the server at once.
  const alice = await crowd.open('Alice');
  alice.wire.down = (frame) => (frame.includes('"t":"link"') ? null : frame);
  const pictures = [0, 1, 2, 3, 4, 5].map((i) => png(320 + i, 180));
  for (const [i, picture] of pictures.entries()) await alice.attach({ name: `card-${i}.png`, mimeType: 'image/png', buffer: picture });
  await expect.poll(() => alice.wire.frames<{ ok: boolean }>('down', 'kept').filter((k) => k.ok).length).toBe(pictures.length);
  const bob = await crowd.open('Bob');
  const started = Date.now();
  const shown = bob.page.locator('.chat-log .att-media img:not(.att-preview)');
  await expect(shown).toHaveCount(pictures.length, { timeout: 90_000 });
  const waited = Date.now() - started;
  expect(await bob.online()).toContain('Alice');
  // One link to Alice gives up after 20 s; once it has, she is no better for the next picture than for the first.
  expect(waited, `all ${pictures.length} pictures shown ${Math.round(waited / 1000)} s after Bob came in`).toBeLessThan(32_000);
});

/**
 * The Room's clock as Cloudflare runs it: time stands still between a Worker's I/O, so frames that come in together get the
 * same millisecond. A text sent with a file comes back with the file's time then (seen on PR #142's preview, report of
 * 2026-11-14). A local build's clock moves on, so this gives a text the time of the file just before it from its writer.
 */
function oneMillisecond(): ((frame: string) => string) & { given: number } {
  const fileAt = new Map<string, number>();
  const same = (e: { t?: string; at?: number; from?: { publicKey?: string } }): void => {
    const writer = e.from?.publicKey;
    if (typeof e.at !== 'number' || !writer) return;
    if (e.t === 'file') fileAt.set(writer, e.at);
    else if (e.t === 'sealed') {
      const at = fileAt.get(writer);
      if (at !== undefined && e.at - at < 2000) { e.at = at; tamper.given++; }
    }
  };
  const tamper = Object.assign((frame: string) => {
    const m = JSON.parse(frame) as { t: string; at?: number; entries?: Array<{ t?: string; at?: number }> };
    if (m.t === 'history') m.entries?.forEach(same);
    else same(m);
    return JSON.stringify(m);
  }, { given: 0 });
  return tamper;
}

test('regression: a text sent with a picture, given the same time by the Room, shows and is kept with it', async ({ crowd }) => {
  const alice = await crowd.open('Alice');
  const aliceClock = oneMillisecond();
  alice.wire.down = aliceClock;
  await alice.page.getByTestId('attach').setInputFiles({ name: 'stripes.png', mimeType: 'image/png', buffer: png(64, 48) });
  await alice.composer.fill('with the picture');
  await expect(alice.sendButton).toBeEnabled(); // the picture prepared: Enter before then sends nothing
  await alice.composer.press('Enter');
  await expect(alice.staged).toHaveCount(0);
  const both = ['stripes.png', 'with the picture'];
  await expect.poll(() => alice.storedTexts(), { message: 'both kept in her history' }).toEqual(both);
  await expect(alice.page.locator('.chat-log .att-media img')).toHaveCount(1);
  await expect.poll(() => alice.chatTexts()).toContain('with the picture');
  // After a reload, from her history and the server's.
  await alice.page.reload();
  await alice.connected();
  await expect(alice.page.locator('.chat-log .att-media img')).toHaveCount(1);
  await expect.poll(() => alice.chatTexts()).toContain('with the picture');
  expect(aliceClock.given, 'her text came back with the time of her picture').toBeGreaterThan(0);
  // A friend who was away gets both from the server's history, the same time on them from his first socket on.
  const bob = await crowd.open('Bob', { connect: false });
  const bobClock = oneMillisecond();
  bob.wire.down = bobClock;
  await bob.open();
  await bob.connected();
  await expect(bob.page.locator('.chat-log .att-media img')).toHaveCount(1);
  await expect.poll(() => bob.chatTexts()).toContain('with the picture');
  await expect.poll(() => bob.storedTexts()).toEqual(both);
  expect(bobClock.given, 'the history brought the text with the time of the picture').toBeGreaterThan(0);
});

/**
 * Alice's uplink is a slow line: frames reach the server one after another, in the order her page wrote them, each taking
 * its length at this rate. Returns the frames as they arrive there, by type.
 */
function slowSocketUplink(f: Friend, bytesPerSecond: number): string[] {
  const arrived: string[] = [];
  let free = Date.now();
  f.wire.up = (frame, pass) => {
    free = Math.max(free, Date.now()) + (frame.length / bytesPerSecond) * 1000;
    const type = /^\{"t":"([a-z]+)"/.exec(frame)?.[1] ?? '?';
    setTimeout(() => { pass(frame); arrived.push(type); }, free - Date.now());
    return null;
  };
  return arrived;
}

// Report of 2026-11-12: a friend on a phone sent a picture and then a text, and the text came long after. The picture's
// copy for the server (ADR 0009) goes up on the same socket as texts: a text written while it goes up should not wait for
// all of it.
test('a text written while a picture goes up to the server reaches a friend before the whole picture has', async ({ crowd }) => {
  const alice = await crowd.open('Alice');
  const bob = await crowd.open('Bob');
  const arrived = slowSocketUplink(alice, 500 * 1024); // some 20 s for the picture below
  const picture = heavy(png(640, 480), 6.5 * 1024 * 1024);
  const pieces = Math.ceil(picture.length / KEPT_PIECE_BYTES);
  expect(pieces).toBe(7);
  await alice.attach({ name: 'stripes.png', mimeType: 'image/png', buffer: picture });
  // The picture has started going up when she writes.
  await expect.poll(() => alice.wire.frames('up', 'piece').length).toBeGreaterThan(0);
  await alice.composer.fill('and one more thing');
  await alice.composer.press('Enter');
  await expect.poll(() => bob.chatTexts(), { timeout: 60_000 }).toContain('and one more thing');
  const before = arrived.filter((t) => t === 'piece').length;
  expect(before, `pieces of the picture the server got before Bob read the text (of ${pieces})`).toBeLessThan(pieces);
});
