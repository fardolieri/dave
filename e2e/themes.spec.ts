import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Page, TestInfo } from '@playwright/test';
import { expect, newSecret, openMenu, openRoomMenu, test, pickTheme, pickedTheme, themeNames } from './fixtures';

// Every look of the theme picker (client/theme.ts), on one app in a lived-in state: a room with a friend in the call and
// sharing a screen, a few chat lines, an unread count on another room. Each theme is picked the way a friend picks it and
// photographed at desktop and phone width, the phone in light and dark mode, so the owner can look through all of them
// from the CI artifact `theme-screenshots-chromium-<shard>` (e2e.yml) without running anything; a theme whose font is
// missing, or that pushes the phone layout wider than the screen, fails here.
// The options are read from the page: a theme added to themes/ is covered without touching this file.

/** Where the screenshots go: their own folder, not e2e-results, which e2e.yml keeps only for failures and flakes. */
const SHOTS = 'e2e-themes';
const DESKTOP = { width: 1200, height: 800 };
const PHONE = { width: 390, height: 780 };

/**
 * Waits for the fonts the page now uses and says which of them did not load: font families on screen (the first of each
 * rendered text's list) that the page declares with @font-face but has no loaded face of, and faces that failed outright.
 * Two frames first, so the style of a theme just picked has been applied and its fonts asked for before `fonts.ready`.
 */
async function fontTrouble(page: Page): Promise<{ failed: string[]; notLoaded: string[] }> {
  const { failed, notLoaded } = await fontState(page);
  return { failed, notLoaded };
}

/** `fontTrouble`, and the declared families the page has on screen (`used`). */
async function fontState(page: Page): Promise<{ used: string[]; failed: string[]; notLoaded: string[] }> {
  return page.evaluate(async () => {
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    await document.fonts.ready;
    const unquote = (s: string) => s.trim().replace(/^["']|["']$/g, '');
    const faces: FontFace[] = [];
    document.fonts.forEach((f) => faces.push(f));
    const declared = new Set(faces.map((f) => unquote(f.family)));
    const used = new Set<string>();
    for (const el of document.querySelectorAll('body *')) {
      if (!el.checkVisibility() || ![...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent!.trim())) continue;
      const first = unquote(getComputedStyle(el).fontFamily.split(',')[0]!);
      if (declared.has(first)) used.add(first);
    }
    return {
      used: [...used].sort(),
      failed: faces.filter((f) => f.status === 'error').map((f) => `${unquote(f.family)} ${f.weight} ${f.style}`),
      notLoaded: [...used].filter((fam) => !faces.some((f) => unquote(f.family) === fam && f.status === 'loaded')),
    };
  });
}

/**
 * What scrolls sideways at phone width, as "what: scroll width > width": the page itself, the column that scrolls (`.scroll`),
 * the sidebar in it and the composer. A pixel of rounding is let through on the parts, whose widths are fractions.
 */
function sideways(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const out: string[] = [];
    const root = document.documentElement;
    if (root.scrollWidth > root.clientWidth) out.push(`page: ${root.scrollWidth} > ${root.clientWidth}`);
    for (const sel of ['.scroll', '.side', '.rooms', '.chat-input']) {
      for (const el of document.querySelectorAll(sel)) if (el.scrollWidth > el.clientWidth + 1) out.push(`${sel}: ${el.scrollWidth} > ${el.clientWidth}`);
    }
    return out;
  });
}

/**
 * The endless CSS animations on the page whose style says they run, by name, without the app's own cues of something
 * going on (a dot pulsing while it connects, a spinner, a speaking ring): a theme's moving background must not be among
 * them for someone who asked for less motion (styles.css, --ambient-play). Read from the style, not from each animation's
 * play state: a screenshot with animations disabled restarts them by script, after which the style no longer pauses them.
 */
async function endless(page: Page): Promise<string[]> {
  const cues = ['pulse', 'spin', 'fd-lounge-glow'];
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const running = await page.evaluate((cues) => document.getAnimations().flatMap((a) => {
    const effect = a.effect as KeyframeEffect | null;
    if (!(a instanceof CSSAnimation) || cues.includes(a.animationName) || !effect?.target || effect.getComputedTiming().iterations !== Infinity) return [];
    const style = getComputedStyle(effect.target, effect.pseudoElement);
    const states = style.animationPlayState.split(',').map((s) => s.trim());
    const at = style.animationName.split(',').map((s) => s.trim()).indexOf(a.animationName);
    return states[at % states.length] === 'paused' ? [] : [a.animationName];
  }), cues);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  return running;
}

/**
 * Sizes the window and waits for the layout that goes with its width. The app hears of a new width a frame later
 * (client/layout.ts), and until then the page is still the other layout's: its rooms folded into the phone's menu, or
 * the call's row gone, under a helper that has just looked for them.
 */
async function resize(page: Page, size: { width: number; height: number }): Promise<void> {
  await page.setViewportSize(size);
  await expect(page.locator('.app.topmenu')).toHaveCount(size.width <= 700 ? 1 : 0);
}

/** Photographs the page into the themes' folder, by name, and into the test's report. */
function shooter(page: Page, testInfo: TestInfo): (name: string) => Promise<void> {
  const dir = join(SHOTS, testInfo.project.name);
  mkdirSync(dir, { recursive: true });
  return async (name) => {
    const body = await page.screenshot({ path: join(dir, `${name}.png`), animations: 'disabled' });
    // As a body, not a path: a path is copied into e2e-results, which e2e.yml would then keep as a flaky test's leftovers.
    await testInfo.attach(name, { body, contentType: 'image/png' });
  };
}

test('every theme applies, loads its fonts and keeps the console quiet, at desktop and phone width; the pick survives a reload', async ({ crowd }, testInfo) => {
  const room = { secret: newSecret(), name: 'Friday night' };
  const other = { secret: newSecret(), name: 'Board games' };
  const alice = await crowd.open('Alice', { rooms: [room, other], viewport: DESKTOP });
  // Bob shares his screen, which only Chromium's fake capture does without a picker (share.spec.ts).
  const bob = await crowd.open('Bob', { rooms: [other, room], engine: 'chromium' });
  // An unread count on Board games: Bob writes there once Alice is in it too, while she looks at Friday night.
  await expect.poll(() => bob.online(), { message: 'Alice is in Board games too' }).toContain('Alice');
  await bob.say('anyone up for Carcassonne on Sunday?');
  await expect(alice.page.locator('button.room-name', { hasText: 'Board games' }).locator('.unread')).toHaveText('1');
  await bob.selectRoom('Friday night');
  await alice.say('evening! who is around?');
  await bob.say('me, give me a minute to find my headphones');
  await alice.say('no rush 🎧');
  await alice.join();
  await bob.join();
  await alice.connectedTo('Bob');
  await bob.startShare();
  await expect(alice.tile('Bob')).toHaveClass(/share-closed/);

  const page = alice.page;
  const themes = await themeNames(page);
  expect(themes.length, 'the picker offers the default look and at least one theme').toBeGreaterThan(1);

  // A font file the server does not have, or one the browser gives up on.
  const badFonts: string[] = [];
  page.on('response', (r) => { if (/\.woff2(\?|$)/.test(r.url()) && r.status() >= 400) badFonts.push(`${r.status()} ${r.url()}`); });
  page.on('requestfailed', (r) => { if (/\.woff2(\?|$)/.test(r.url())) badFonts.push(`${r.failure()?.errorText} ${r.url()}`); });

  const shoot = shooter(page, testInfo);
  /** Back to the top of whatever scrolls. */
  const toTop = () => page.evaluate(() => { for (const el of document.querySelectorAll('.rooms, .scroll')) el.scrollTop = 0; });

  for (const value of themes) {
    const name = value || 'default';
    await resize(page, DESKTOP);
    await pickTheme(page, value);
    if (value) await expect(page.locator('html')).toHaveAttribute('data-theme', value);
    else await expect(page.locator('html')).not.toHaveAttribute('data-theme');
    await expect.poll(() => fontTrouble(page), { message: `${name}: every font on screen loaded` }).toEqual({ failed: [], notLoaded: [] });
    // Someone who asked for less motion: whatever the theme moves stands still.
    expect(await endless(page), `${name}: nothing moves on its own with reduced motion`).toEqual([]);
    await toTop();
    await shoot(`${name}-desktop`);
    // Each room and the chat of a room wear their own look inside the page's: the next look on the other room and the
    // chat, for this one's page around them (so every look is seen in a box once). Set on the elements for the shot only.
    const next = themes[(themes.indexOf(value) + 1) % themes.length] || 'default';
    const was = await page.evaluate((n) => {
      const els = [document.querySelector<HTMLElement>('aside.side section.room:not(.selected)'), document.querySelector<HTMLElement>('.chat:not(.private)'), document.querySelector<HTMLElement>('form.chat-input')];
      const before = els.map((e) => e?.getAttribute('data-theme') ?? null);
      for (const e of els) e?.setAttribute('data-theme', n);
      return before;
    }, next);
    await page.evaluate(async () => { await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); await document.fonts.ready; });
    await shoot(`${name}-desktop-around-${next}`);
    await page.evaluate((before) => {
      const els = [document.querySelector<HTMLElement>('aside.side section.room:not(.selected)'), document.querySelector<HTMLElement>('.chat:not(.private)'), document.querySelector<HTMLElement>('form.chat-input')];
      els.forEach((e, i) => { if (!e) return; if (before[i] === null) e.removeAttribute('data-theme'); else e.setAttribute('data-theme', before[i]!); });
    }, was);

    // Phone width (styles.css, max-width: 700px): the bar, the call's row, what scrolls, the composer pinned below it.
    // The call's box and the menu from the top: the test below, which has its own two minutes.
    await resize(page, PHONE);
    await expect.poll(() => fontTrouble(page), { message: `${name}: every font on screen loaded at phone width` }).toEqual({ failed: [], notLoaded: [] });
    await toTop();
    await shoot(`${name}-phone`);
    await page.locator('.scroll').evaluate((el) => { el.scrollTop = el.scrollHeight; });
    await shoot(`${name}-phone-chat`);
    expect(await endless(page), `${name}: nothing moves on its own with reduced motion, at phone width`).toEqual([]);
    await expect.poll(() => sideways(page), { message: `${name}: nothing scrolls sideways at phone width` }).toEqual([]);

    // Dark mode: the themes that follow the system's (prefers-color-scheme) have a palette nobody sees otherwise.
    await page.emulateMedia({ colorScheme: 'dark' });
    await expect.poll(() => fontTrouble(page), { message: `${name}: every font on screen loaded in dark mode` }).toEqual({ failed: [], notLoaded: [] });
    await toTop();
    await shoot(`${name}-phone-dark`);
    expect(await endless(page), `${name}: nothing moves on its own with reduced motion, in dark mode`).toEqual([]);
    await expect.poll(() => sideways(page), { message: `${name}: nothing scrolls sideways at phone width in dark mode` }).toEqual([]);
    await page.emulateMedia({ colorScheme: 'light' }); // the context's own
    expect(badFonts, `${name}: no font request failed`).toEqual([]);
  }

  // The pick is kept in this browser (localStorage `dave.theme`): after a reload the theme is on and the menu says so.
  // Out of the call first: what a reload does to a call is other tests' business.
  const kept = themes[themes.length - 1]!;
  await resize(page, DESKTOP);
  await alice.leave();
  await pickTheme(page, kept);
  await page.evaluate(async () => { await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); await document.fonts.ready; }); // as below: a reload must not cut off a font download
  await page.reload();
  await alice.connected();
  await expect(page.locator('html')).toHaveAttribute('data-theme', kept);
  await expect.poll(() => pickedTheme(page)).toBe(kept);
});

// The phone's two other faces (client/layout.ts), in every look: the lists and the call's controls in the box under the
// call's row, and the rooms in the menu from the top. A test of its own beside the tour above, which fills its two minutes.
test('every theme at phone width: the call\'s box and the menu from the top load their fonts and scroll nowhere sideways', async ({ crowd }, testInfo) => {
  const room = { secret: newSecret(), name: 'Friday night' };
  const other = { secret: newSecret(), name: 'Board games' };
  const alice = await crowd.open('Alice', { rooms: [room, other], viewport: DESKTOP });
  const bob = await crowd.open('Bob', { rooms: [room] });
  await alice.say('evening! who is around?');
  await bob.say('me, give me a minute to find my headphones');
  await alice.join();
  await bob.join();
  await alice.connectedTo('Bob');

  const page = alice.page;
  const shoot = shooter(page, testInfo);
  for (const value of await themeNames(page)) {
    const name = value || 'default';
    // Picked where the picker is within reach, as the tour does.
    await resize(page, DESKTOP);
    await pickTheme(page, value);
    await resize(page, PHONE);
    await page.locator('.callstrip .strip-who').click();
    await expect(page.locator('.callstrip .strip-box')).toBeVisible();
    await expect.poll(() => fontTrouble(page), { message: `${name}: every font in the call's box loaded` }).toEqual({ failed: [], notLoaded: [] });
    await shoot(`${name}-phone-call`);
    await expect.poll(() => sideways(page), { message: `${name}: nothing scrolls sideways with the call's box open` }).toEqual([]);
    await page.locator('.topbar .menu-button').click();
    await expect(page.locator('aside.side')).toBeVisible();
    await expect.poll(() => fontTrouble(page), { message: `${name}: every font in the menu loaded` }).toEqual({ failed: [], notLoaded: [] });
    await shoot(`${name}-phone-menu`);
    await expect.poll(() => sideways(page), { message: `${name}: nothing scrolls sideways with the menu open` }).toEqual([]);
    await page.keyboard.press('Escape');
    await expect(page.locator('aside.side')).toBeHidden();
    await page.locator('.callstrip .strip-who').click();
    await expect(page.locator('.callstrip .strip-box')).toHaveCount(0);
  }
});

test('each room wears its own look, and the page that of my call\'s room, else (and always on a phone) of the room on screen, kept over a reload', async ({ crowd }) => {
  const other = { secret: newSecret(), name: 'Other' };
  const alice = await crowd.open('Alice', { rooms: [crowd.room, other] });
  const page = alice.page;
  const html = page.locator('html');
  const [look, next] = (await themeNames(page)).filter(Boolean);
  const box = (name: string) => page.locator('aside.side section.room', { has: page.locator('.room-title', { hasText: name }) });
  await pickTheme(page, look!);
  await expect(html).toHaveAttribute('data-theme', look!);
  await expect(box('Room')).toHaveAttribute('data-theme', look!);
  await expect(box('Other')).toHaveAttribute('data-theme', 'default');
  // Other on screen: the page goes along, though Room is still the first in the saved list.
  await alice.selectRoom('Other');
  await expect(html).not.toHaveAttribute('data-theme');
  await expect(box('Room')).toHaveAttribute('data-theme', look!);
  await pickTheme(page, next!);
  await expect(html).toHaveAttribute('data-theme', next!);
  // In Other's call the page stays Other's while I read Room, whose chat wears its own.
  await alice.join();
  await alice.selectRoom('Room');
  await expect(page.locator('.chat:not(.private)')).toHaveAttribute('data-theme', look!);
  await expect(html).toHaveAttribute('data-theme', next!);
  expect(await page.locator('.chat-back').evaluate((el) => el.closest('[data-theme]') === document.documentElement), 'the way back to Other over Room\'s chat is the page\'s').toBe(true);
  // On a phone Room's row and chat are what there is to see: ⚙ and the menu open in its look too.
  const wide = page.viewportSize()!;
  await page.setViewportSize({ width: 390, height: 780 });
  await expect(html).toHaveAttribute('data-theme', look!);
  await expect(page.locator('.topbar'), 'but for the call in the bar: it is Other\'s').toHaveAttribute('data-theme', next!);
  await page.setViewportSize(wide);
  await expect(html).toHaveAttribute('data-theme', next!);
  await alice.leave();
  await expect(alice.composer, 'back in Other').toHaveAttribute('placeholder', 'Message Other');
  await expect(html).toHaveAttribute('data-theme', next!);
  await alice.selectRoom('Room');
  await expect(html).toHaveAttribute('data-theme', look!);
  await alice.selectRoom('Other');
  await expect(html).toHaveAttribute('data-theme', next!);
  await page.evaluate(async () => { await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); await document.fonts.ready; }); // a reload must not cut off a font download
  await page.reload();
  await alice.connected();
  await expect(html).toHaveAttribute('data-theme', next!);
  await expect(box('Other')).toHaveClass(/\bselected\b/);
  await expect(box('Room')).toHaveAttribute('data-theme', look!);
});
test('Pastel fog gives each room\'s name a colour of its own, which stays with it as the room opens at the top', async ({ crowd }) => {
  const rooms = ['Two', 'Three', 'Four'].map((name) => ({ secret: newSecret(), name }));
  const alice = await crowd.open('Alice', { rooms: [crowd.room, ...rooms] });
  const { page } = alice;
  for (const { name } of [crowd.room, ...rooms]) { await alice.selectRoom(name); await pickTheme(page, 'fd-pastel-fog'); }
  const colours = () => page.locator('aside.side section.room .room-title').evaluateAll((els) => Object.fromEntries(els.map((el) => [el.textContent, getComputedStyle(el).color])));
  const before = await colours();
  expect(new Set(Object.values(before)).size).toBe(4);
  await alice.selectRoom('Three');
  await expect(page.locator('aside.side section.room.top .room-title')).toHaveText('Three');
  await expect.poll(colours).toEqual(before);
  await page.locator('aside.side button.room-name', { hasText: crowd.room.name }).hover();
  await expect(page.locator('.rooms.moved')).toHaveCount(0);
  expect(await colours(), 'under the pointer too').toEqual(before);
});
test('the ⚙ menu is in the page\'s look and has the settings of the room I read, but none while my call is in another; a card opened from a room\'s call wears that room\'s look', async ({ crowd }) => {
  const other = { secret: newSecret(), name: 'Other' };
  const alice = await crowd.open('Alice', { rooms: [crowd.room, other] });
  const bob = await crowd.open('Bob', { rooms: [other] });
  const page = alice.page;
  const box = (name: string) => page.locator('aside.side section.room', { has: page.locator('.room-title', { hasText: name }) });
  const look = 'fd-riso'; // light: its paper is nothing like the default look's dark panel
  const defaultPanel = 'rgb(26, 29, 36)'; // --panel of the default look (styles.css)
  await pickTheme(page, look); // for Room, whose call she is in: the page's look
  await alice.join();
  await expect(page.locator('html')).toHaveAttribute('data-theme', look);
  await alice.selectRoom('Other');
  // Reading Other from Room's call: only what is the app's, nothing of either room.
  await openMenu(page);
  const menu = page.locator('#side-menu');
  await expect(menu).not.toHaveCSS('background-color', defaultPanel);
  await expect(menu.locator('button.link').first()).toHaveText('New room');
  await expect(menu.locator('.menu-head, .menu-line')).toHaveCount(0);
  await expect(menu.getByRole('button', { name: /^(Invite|Overlay|Themes|Clear chat history|Forget .*)$/ })).toHaveCount(0);
  await page.keyboard.press('Escape');
  // Back at the call's room, they are Room's.
  await page.locator('.chat-back').click();
  await openRoomMenu(page);
  await expect(menu.locator('.menu-head')).toHaveText(crowd.room.name);
  await expect(menu.locator('button.link').first()).toHaveText('Invite');
  await menu.getByRole('button', { name: 'Themes', exact: true }).click();
  await expect(page.locator('.themes:popover-open')).not.toHaveCSS('background-color', defaultPanel);
  await page.keyboard.press('Escape');
  await expect(page.locator('.themes')).toBeHidden();
  // A profile card from a room's call wears that room's look, one from Online the page's.
  await bob.join();
  await box('Other').locator('.callers button.avatar').click();
  await expect(page.locator('.profile:popover-open')).toHaveCSS('background-color', defaultPanel);
  await page.keyboard.press('Escape');
  await expect(page.locator('.profile')).toBeHidden();
  await bob.leave();
  await page.locator('aside.side .online li.face button.avatar').click();
  await expect(page.locator('.profile:popover-open')).not.toHaveCSS('background-color', defaultPanel);
});
test('a stored theme whose file a later deploy dropped reads as the default look, and a theme picked then is kept', async ({ crowd }) => {
  const alice = await crowd.open('Alice', { connect: false });
  // Before the app reads it, and once: the reload below keeps what the app stores.
  await alice.context.addInitScript(() => {
    if (localStorage.getItem('dave.e2e-theme-seeded')) return;
    localStorage.setItem('dave.e2e-theme-seeded', '1');
    localStorage.setItem('dave.theme', 'fd-gone-in-a-later-deploy');
  });
  await alice.open();
  const page = alice.page;
  await expect(page.locator('html')).not.toHaveAttribute('data-theme');
  await expect.poll(() => pickedTheme(page)).toBe('');

  const themes = (await themeNames(page)).filter(Boolean);
  const kept = themes[0]!;
  await pickTheme(page, kept);
  await expect(page.locator('html')).toHaveAttribute('data-theme', kept);
  // Its fonts first: a reload cuts off a font still downloading, and Firefox logs that as an error (NS_BINDING_ABORTED).
  await page.evaluate(async () => { await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); await document.fonts.ready; });
  await page.reload();
  await alice.connected();
  await expect(page.locator('html')).toHaveAttribute('data-theme', kept);
  await expect.poll(() => pickedTheme(page)).toBe(kept);
});

test('the look picked before rooms had their own stays its room\'s, and a room joined later starts in the default look', async ({ crowd }) => {
  const alice = await crowd.open('Alice', { connect: false });
  const old = 'fd-nightbus'; // picked in the ⚙ menu of before
  await alice.context.addInitScript((name) => {
    if (localStorage.getItem('dave.e2e-theme-seeded')) return;
    localStorage.setItem('dave.e2e-theme-seeded', '1');
    localStorage.setItem('dave.theme', name);
  }, old);
  await alice.open();
  const page = alice.page;
  await expect(page.locator('html')).toHaveAttribute('data-theme', old); // nobody's look changes on the update
  // There is no picker left for the old look: a room new to this browser does not wear it.
  const fresh = { secret: newSecret(), name: 'Fresh' };
  await page.goto(`/#${fresh.secret}/${fresh.name}`);
  await alice.connected();
  const box = (name: string) => page.locator('aside.side section.room', { has: page.locator('.room-title', { hasText: name }) });
  await expect(box('Fresh')).toHaveAttribute('data-theme', 'default');
  await expect(box(crowd.room.name)).toHaveAttribute('data-theme', old);
  await page.evaluate(async () => { await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); await document.fonts.ready; }); // a reload must not cut off a font download
  await page.reload();
  await alice.connected();
  await expect(box('Fresh')).toHaveAttribute('data-theme', 'default');
  await expect(box(crowd.room.name)).toHaveAttribute('data-theme', old);
});

test('a look picked in a second tab stays when the first tab takes the app back, and a pick there keeps it', async ({ crowd }) => {
  const other = { secret: newSecret(), name: 'Other' };
  const alice = await crowd.open('Alice', { rooms: [crowd.room, other] });
  const [look, next] = (await themeNames(alice.page)).filter(Boolean);
  const box = (page: Page, name: string) => page.locator('aside.side section.room', { has: page.locator('.room-title', { hasText: name }) });
  // A link tapped elsewhere opens a second tab; Alice uses dave there and picks a look for the room on screen.
  const second = await alice.context.newPage();
  alice.watch(second);
  await second.goto('/');
  await second.getByRole('button', { name: 'Use it here instead' }).click();
  await expect(second.locator('.chat-field > textarea')).toBeEnabled();
  await pickTheme(second, look!);
  await expect(box(second, crowd.room.name)).toHaveAttribute('data-theme', look!);
  // Back in the first tab, which takes the app back without a reload: the look is there too.
  await alice.page.getByRole('button', { name: 'Use it here instead' }).click();
  await alice.connected();
  await expect(alice.page.locator('html')).toHaveAttribute('data-theme', look!);
  await expect(box(alice.page, crowd.room.name)).toHaveAttribute('data-theme', look!);
  // A pick for the other room there does not undo the one made in the second tab.
  await alice.selectRoom('Other');
  await pickTheme(alice.page, next!);
  await expect(box(alice.page, 'Other')).toHaveAttribute('data-theme', next!);
  await second.close();
  await alice.page.evaluate(async () => { await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); await document.fonts.ready; }); // a reload must not cut off a font download
  await alice.page.reload();
  await alice.connected();
  await expect(box(alice.page, crowd.room.name)).toHaveAttribute('data-theme', look!);
  await expect(box(alice.page, 'Other')).toHaveAttribute('data-theme', next!);
});

test('a theme\'s own fonts load with the server gone, from the service worker', { tag: '@local' }, async ({ crowd }) => {
  // The outage is staged at the preview server (vite.config.ts), as in update.spec.ts.
  const alice = await crowd.open('Alice');
  const page = alice.page;
  // Picked once the worker serves the page, so the font files are fetched through it, which keeps a copy (sw.ts, `fonts`).
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null), { message: 'a service worker serves the page' }).toBe(true);
  // A theme with two families of its own, in our Worker's fonts/ (themes/fd-lounge.css).
  const theme = 'fd-lounge';
  const families = ['Figtree', 'Young Serif'];
  await pickTheme(page, theme);
  /** Every font on screen loaded, the theme's two among them. */
  const fonts = async () => { const f = await fontState(page); return { ...f, used: families.filter((fam) => f.used.includes(fam)) }; };
  const loaded = { failed: [], notLoaded: [], used: families };
  await expect.poll(fonts, { message: `${theme}: its fonts loaded` }).toEqual(loaded);

  // The server cuts every connection before answering, the socket too: the page comes from the service worker, and so
  // must the fonts, or the theme falls back to the system's.
  await alice.context.addCookies([{ name: 'e2e-outage', value: '1', url: new URL(page.url()).origin }]);
  // The relay's usage is asked of the server as the app opens (client/relay.ts), and is not kept: Chromium says it failed,
  // with an error that depends on when the cut lands (seen: ERR_EMPTY_RESPONSE).
  alice.expectWarning(/^error: Failed to load resource: net::ERR_[A-Z0-9_]+ \(\S+\/relay-usage\)$/);
  await alice.wire.cut();
  await page.reload();
  await expect(page.locator('aside.side')).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
  await expect.poll(fonts, { message: `${theme}: its fonts loaded while the server is gone`, timeout: 20_000 }).toEqual(loaded);

  await alice.context.clearCookies({ name: 'e2e-outage' });
  alice.wire.restore();
  await alice.connected();
  await expect.poll(fonts, { message: `${theme}: its fonts still loaded once the server is back` }).toEqual(loaded);
});

// The test above photographs every theme while Bob shares, so a theme whose background goes dark under a share (Kino's
// house lights) is never seen lit there. Read from the computed style: a gradient the engine cannot compute (a typo, or
// a colour syntax one engine does not take) reads as `none` without a word on the console.
test('Kino\'s house lights are on with nobody sharing, go down under a share and come up when it ends', async ({ crowd }) => {
  const room = { secret: newSecret(), name: 'Friday night' };
  const alice = await crowd.open('Alice', { rooms: [room], viewport: DESKTOP });
  // Bob shares his screen, which only Chromium's fake capture does without a picker (share.spec.ts).
  const bob = await crowd.open('Bob', { rooms: [room], engine: 'chromium' });
  await alice.join();
  await bob.join();
  await alice.connectedTo('Bob');
  const page = alice.page;
  await pickTheme(page, 'imp-kino');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'imp-kino');
  const ambient = page.locator('.ambient');
  const lit = () => ambient.evaluate((el) => ({
    shown: getComputedStyle(el).display,
    glows: [...el.children].slice(0, 5).filter((i) => getComputedStyle(i).backgroundImage.startsWith('radial-gradient')).length,
    grain: getComputedStyle(el, '::after').backgroundImage.startsWith('url('),
  }));
  const on = { shown: 'block', glows: 5, grain: true };
  await expect.poll(lit, { message: 'the house lights are on: five glows and the grain' }).toEqual(on);
  expect(await endless(page), 'the glows stand still with reduced motion').toEqual([]);

  await bob.startShare();
  await expect(ambient, 'the house goes dark under the stage').toBeHidden();
  await bob.stopShare();
  await expect.poll(lit, { message: 'the lights come up again when the share ends' }).toEqual(on);
  expect(await endless(page), 'and still stand still with reduced motion').toEqual([]);
});

test('Pixel grove presses the edges of a button without moving it or its label', async ({ crowd }) => {
  const { page } = await crowd.open('Alice', { viewport: DESKTOP });
  await pickTheme(page, 'fd-pixel-grove');
  await page.evaluate(() => document.fonts.ready);
  for (const size of [DESKTOP, PHONE]) {
    await resize(page, size);
    const join = page.locator('button.join:visible');
    await expect(join).toBeEnabled();
    await join.hover();
    const read = () => join.evaluate((el) => {
      const label = document.createRange();
      label.selectNodeContents(el);
      return {
        button: el.getBoundingClientRect().toJSON(), label: label.getBoundingClientRect().toJSON(),
        edge: getComputedStyle(el).boxShadow,
      };
    });
    const raised = await read();
    await page.mouse.down();
    const pressed = await read();
    await page.mouse.move(0, 0); // release off the button so we can try Join at both widths
    await page.mouse.up();
    expect(pressed.button).toEqual(raised.button);
    expect(pressed.label).toEqual(raised.label);
    expect(raised.edge).toContain('inset');
    expect(pressed.edge).toContain('inset');
    expect(pressed.edge).not.toBe(raised.edge);
  }
});

// A narrow viewport crops the approaches off. In the full picture the planks should run into the
// trees on both banks. A whole plank (six columns) used to go black at either end.
test('Pixel grove on a wide screen has planks all the way to both banks', async ({ crowd }) => {
  const { page } = await crowd.open('Alice', { viewport: { width: 2560, height: 1080 } });
  await pickTheme(page, 'fd-pixel-grove');
  const gaps = await page.locator('.ambient').evaluate(async (el) => {
    const url = getComputedStyle(el, '::before').backgroundImage.match(/url\("([^"]+)"\)/)![1]!;
    const scene = await createImageBitmap(await (await fetch(url)).blob());
    const ctx = new OffscreenCanvas(scene.width, scene.height).getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(scene, 0, 0);
    scene.close();
    function longestGap(left: number, right: number, top: number) {
      let gap = 0, longest = 0;
      for (let x = left; x <= right; x++) {
        const { data } = ctx.getImageData(x, top, 1, 13);
        // Even in shade, the boards and the trunks they meet are not black and have as much red as blue, unlike the
        // forest behind them and the water under them.
        const wood = data.some((r, i) => i % 4 === 0 && r >= 24 && r >= data[i + 2]!);
        gap = wood ? 0 : gap + 1;
        longest = Math.max(longest, gap);
      }
      return longest;
    }
    return { left: longestGap(41, 87, 80), right: longestGap(268, 287, 69) };
  });
  expect(Math.max(gaps.left, gaps.right), JSON.stringify(gaps)).toBeLessThan(6);
});

test('Pixel grove has sage planks and the pool is brighter than the falls in the mist', async ({ crowd }) => {
  const { page } = await crowd.open('Alice', { viewport: DESKTOP });
  await pickTheme(page, 'fd-pixel-grove');
  const colours = await page.locator('.ambient').evaluate(async (el) => {
    const url = getComputedStyle(el, '::before').backgroundImage.match(/url\("([^"]+)"\)/)![1]!;
    const scene = await createImageBitmap(await (await fetch(url)).blob());
    const ctx = new OffscreenCanvas(scene.width, scene.height).getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(scene, 0, 0);
    scene.close();
    // Two boards of the same grain, the falls behind the bridge and the pool in front.
    const pixel = (x: number, y: number) => [...ctx.getImageData(x, y, 1, 1).data];
    return [pixel(110, 82), pixel(180, 82), pixel(180, 36), pixel(174, 127)];
  });
  expect(colours).toEqual([[80, 101, 68, 255], [116, 138, 88, 255], [28, 150, 135, 255], [33, 157, 139, 255]]);
});

// The theme tour sees the empty bridge. Step through a visit on the browser's own clock: a timing
// function on a separate keyframe at the same offset once left the stag invisible for the whole walk.
test('Pixel grove blooms and changes colour as the stag crosses the bridge', async ({ crowd }) => {
  const { page } = await crowd.open('Alice', { viewport: DESKTOP });
  await pickTheme(page, 'fd-pixel-grove');
  const visit = page.locator('.ambient > i').nth(3);
  await expect(visit).toBeHidden();
  const pane = await lantern(page);
  await page.mouse.click(pane.x, pane.y);
  await expect(page.locator('.ambient [data-taps]')).toHaveCount(1);
  // Returning to the window picks up the walk from the water's clock.
  await visit.evaluate((el) => {
    const water = el.parentElement!.children[1]!.getAnimations()[0]!;
    water.pause();
    water.currentTime = 181_000;
    window.dispatchEvent(new Event('focus'));
  });
  await expect(visit).toBeVisible();
  await expect(page.locator('.ambient :is([data-hint], [data-taps])')).toHaveCount(0);
  // The animation runs even if its pictures are missing. Decode the cooler palette, the lanterns, the flowers and the stag.
  // Fetch the bytes directly: Firefox upgrades an Image on the local runner's HTTP address to HTTPS.
  const pictures = await visit.evaluate((el) => Promise.all([
    getComputedStyle(el.parentElement!.firstElementChild!, '::before'),
    getComputedStyle(el.parentElement!.firstElementChild!, '::after'),
    getComputedStyle(el, '::before'),
    getComputedStyle(el, '::after'),
  ].map(async (style, index) => {
    const url = style.backgroundImage.match(/url\("([^"]+)"\)/)?.[1];
    if (!url) return null;
    const picture = await createImageBitmap(await (await fetch(url)).blob());
    const size = [picture.width, picture.height];
    // The trees hide part of the stag a second into either end of the walk. Count solid
    // pixels only, leaving out the reflection and the lights that follow it.
    const visible: number[] = [];
    if (index === 3) {
      const ctx = new OffscreenCanvas(64, 112).getContext('2d', { willReadFrequently: true })!;
      for (const f of [0, 8, 64, 152, 159]) {
        ctx.clearRect(0, 0, 64, 112);
        ctx.drawImage(picture, f % 16 * 64, Math.floor(f / 16) * 112, 64, 112, 0, 0, 64, 112);
        const { data } = ctx.getImageData(0, 0, 64, 112);
        visible.push(data.filter((a, i) => i % 4 === 3 && a === 255).length);
      }
    }
    picture.close();
    return { size, visible };
  })));
  expect(pictures.map((p) => p?.size)).toEqual([[320, 180], [16 * 176, 10 * 96], [320, 60], [16 * 64, 10 * 112]]);
  const [start, emerging, clear, disappearing, end] = pictures[3]!.visible;
  expect([start, end]).toEqual([0, 0]);
  expect(clear).toBeGreaterThan(250);
  for (const part of [emerging, disappearing]) {
    expect(part).toBeGreaterThan(0);
    expect(part).toBeLessThan(clear! / 2);
  }
  const frames = await visit.evaluate((el) => {
    const dusk = el.parentElement!.firstElementChild!;
    const water = el.parentElement!.children[1]!.getAnimations()[0]!;
    return [0, 181, 183, 188, 189, 197, 199, 201, 508, 908].map((second) => {
      water.currentTime = second * 1000 + 60;
      window.dispatchEvent(new Event('focus'));
      const stag = getComputedStyle(el, '::after');
      return {
        opacity: Number(getComputedStyle(el).opacity) * Number(stag.opacity),
        left: parseFloat(stag.left),
        pose: stag.backgroundPosition,
        colour: getComputedStyle(dusk, '::before').maskImage,
        lanterns: getComputedStyle(dusk, '::after').backgroundPosition,
        strength: Number(getComputedStyle(dusk).opacity),
        flowers: getComputedStyle(el, '::before').maskImage,
      };
    });
  });
  expect(frames.map((f) => f.opacity)).toEqual([0, 1, 1, 1, 1, 1, 1, 0, 1, 1]);
  expect(frames.map((f) => f.lanterns)).toEqual(frames.map((f) => f.pose));
  expect(frames.map((f) => f.strength)).toEqual([0, expect.closeTo(2 / 3), 1, 1, 1, 1, expect.closeTo(2 / 3), 0, 1, 1]);
  const [, entering, arriving, middle, looking, leaving, exiting] = frames;
  expect(entering!.left).toBeLessThan(arriving!.left);
  expect(leaving!.left).toBeLessThan(exiting!.left);
  expect(arriving!.left).toBeLessThan(middle!.left);
  expect(middle!.left).toBe(looking!.left);
  expect(middle!.pose).not.toBe(looking!.pose);
  expect(looking!.left).toBeLessThan(leaving!.left);
  expect(new Set([arriving!.colour, middle!.colour, leaving!.colour]).size).toBe(3);
  expect(new Set([arriving!.flowers, middle!.flowers, leaving!.flowers]).size).toBe(3);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(visit).toBeHidden();
  await expect(page.locator('.ambient > i').first()).toBeHidden();
  await expect(page.locator('.ambient')).not.toHaveAttribute('data-visit');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await visit.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(visit).toBeHidden();
});

// The panes are in the artwork. Aim at the picture, independently of the hit areas.
function lantern(page: Page, right = false) {
  // The water is always present, from (96, 24) to (256, 180) in the picture.
  return page.locator('.ambient > i').nth(1).evaluate((el, right) => {
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width * ((right ? 227.5 : 123.5) - 96) / 160, y: r.top + r.height * ((right ? 61.5 : 65.5) - 24) / 156 };
  }, right);
}
const crossing = (page: Page) => page.locator('.ambient > i').nth(3).evaluate((el) =>
  Number(getComputedStyle(el).getPropertyValue('--pg-frame')));

test('Pixel grove gathers fireflies at a lantern and the third tap summons the stag for the call', async ({ crowd }) => {
  const alice = await crowd.open('Alice');
  const bob = await crowd.open('Bob');
  await pickTheme(alice.page, 'fd-pixel-grove');
  await alice.join();
  // Bob's local walk must give way to the call's first shared one.
  await pickTheme(bob.page, 'fd-pixel-grove');
  await bob.page.bringToFront();
  const pane = await lantern(bob.page);
  await bob.page.mouse.click(pane.x, pane.y, { clickCount: 3 });
  await expect.poll(() => crossing(bob.page)).toBeGreaterThan(8);
  await bob.join();
  const { page } = alice;
  await page.bringToFront();
  const left = await lantern(page), right = await lantern(page, true);
  const lamp = page.locator('.ambient > i').nth(4);
  await page.mouse.move(left.x, left.y);
  await expect(lamp).toHaveAttribute('data-hint', '');
  await page.mouse.click(left.x, left.y);
  await expect(lamp).toHaveAttribute('data-taps', '1');
  await page.mouse.click(right.x, right.y);
  await expect(lamp).not.toHaveAttribute('data-taps');
  await page.mouse.click(left.x, left.y, { clickCount: 2 });
  await expect(lamp).toHaveAttribute('data-taps', '2');
  expect(await crossing(page)).toBe(0);
  await page.mouse.click(left.x, left.y);
  await expect.poll(() => crossing(page)).toBeGreaterThan(8);
  const { offset, started } = await page.locator('.ambient').evaluate((scene) => {
    const time = (n: number) => Number(scene.children[n]!.getAnimations()[0]!.currentTime);
    return { offset: (time(1) - time(3)) / 125, started: Date.now() - time(3) };
  });
  expect(offset).toBeCloseTo(Math.round(offset), 2);
  // Alice may pause as Bob comes to the front. Compare the start times so Bob cannot
  // pass by starting at zero and eventually reaching Alice's frozen frame.
  await bob.page.bringToFront();
  await expect.poll(() => bob.page.locator('.ambient > i').nth(3).evaluate((el, start) => {
    const frame = Number(getComputedStyle(el).getPropertyValue('--pg-frame'));
    return frame > 8 && frame < 160 && Math.abs(Date.now() - frame * 125 - start) <= 5 * 125;
  }, started)).toBe(true);
  // Leaving the call replaces the listener. If the tab then sleeps past the end of
  // the visit, the paused water must not bring the stag back on focus.
  await bob.leave();
  await bob.page.clock.setFixedTime(new Date(Date.now() + 60_000));
  const resumed = await bob.page.locator('.ambient').evaluate((scene) => {
    window.dispatchEvent(new Event('focus'));
    return scene.hasAttribute('data-visit');
  });
  expect(resumed).toBe(false);
});

test('regression: Pixel grove keeps a tap that beats the notification that motion is back', async ({ crowd }) => {
  const { page } = await crowd.open('Alice', { hasTouch: true });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  // Media queries are notified in creation order. Click while motion is back but before the grove hears about it.
  const motion = await page.evaluateHandle(() => matchMedia('(prefers-reduced-motion: reduce)'));
  await pickTheme(page, 'fd-pixel-grove');
  await page.setViewportSize(PHONE);
  const pane = await lantern(page);
  await motion.evaluate((query, { x, y }) => {
    query.addEventListener('change', () => {
      document.elementFromPoint(x, y)!.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: x, clientY: y }));
    }, { once: true });
  }, pane);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect(page.locator('.ambient [data-taps="1"]')).toHaveCount(1);
  await page.touchscreen.tap(pane.x, pane.y);
  await page.touchscreen.tap(pane.x, pane.y);
  await expect.poll(() => crossing(page)).toBeGreaterThan(0);
});

test('Pixel grove also answers three touches locally, except with reduced motion', async ({ crowd }) => {
  const { page } = await crowd.open('Alice', { hasTouch: true });
  await pickTheme(page, 'fd-pixel-grove');
  // Just above the phone breakpoint the sidebar can hide the entire left lantern.
  await page.setViewportSize({ width: 720, height: 1440 });
  const tablet = await lantern(page);
  expect(tablet.x).toBeGreaterThan(300);
  await page.touchscreen.tap(tablet.x, tablet.y);
  await expect(page.locator('.ambient [data-taps="1"]')).toHaveCount(1);
  await page.setViewportSize(PHONE);
  const { x, y } = await lantern(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(page.locator('.ambient [data-taps]')).toHaveCount(0);
  await page.touchscreen.tap(x, y);
  await expect(page.locator('.ambient [data-taps]')).toHaveCount(0);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  for (let i = 0; i < 3; i++) await page.touchscreen.tap(x, y);
  await expect.poll(() => crossing(page)).toBeGreaterThan(0);
});

// The invite panel and the rows below it: a row hovered lays its ground 4px past its edges (styles.css, `.who:hover`), so
// with nothing between them a friend's row hovered under the panel ran into its border, in every theme (report of Oct 30).
test('the invite panel stands clear of the rows below it, in every theme', async ({ crowd }) => {
  const alice = await crowd.open('Alice', { rooms: [crowd.room, { secret: newSecret(), name: 'Other' }], viewport: DESKTOP });
  const page = alice.page;
  await openRoomMenu(page);
  await page.locator('#side-menu').getByRole('button', { name: 'Invite', exact: true }).click();
  const panel = page.locator('.panel.invite');
  await expect(panel).toBeVisible();
  const gap = () => panel.evaluate((el) => el.closest('section.room')!.nextElementSibling!.getBoundingClientRect().top - el.getBoundingClientRect().bottom);
  const themes = await themeNames(page);
  expect(themes.length, 'the picker offers the default look and at least one theme').toBeGreaterThan(1);
  const gaps: Record<string, number> = {};
  for (const value of themes) {
    await pickTheme(page, value);
    await expect(panel).toBeVisible();
    gaps[value || 'default'] = await gap();
  }
  const tight = Object.entries(gaps).filter(([, px]) => px < 8);
  expect(tight, 'themes whose invite panel has less than 8px below it, more than a hovered row\'s 4px').toEqual([]);
});

test('in every look the room open at the top has a box only while another chat is on screen, nothing in it moves with the box, and no ring sticks out of a picture in its call', async ({ crowd }) => {
  const alice = await crowd.open('Alice', { rooms: [crowd.room, { secret: newSecret(), name: 'Other' }], viewport: DESKTOP });
  const page = alice.page;
  await alice.join();
  await alice.desktopCall.getByRole('button', { name: 'Mute' }).click(); // no glow of who talks
  const top = page.locator('aside.side section.room.top');
  await expect(top.locator('li.prow .avatar.speaking')).toHaveCount(0);
  const drawn = () => top.evaluate((el) => {
    const text = document.createRange();
    text.selectNodeContents(el.querySelector('.room-title')!);
    const at = (r: DOMRect) => [r.x, r.y].map(Math.round).join();
    const s = getComputedStyle(el);
    const ring = getComputedStyle(el.querySelector('li.prow .avatar')!).boxShadow;
    return { ring: ring === 'none' || ring.includes('inset') ? 'inside' : ring, box: s.backgroundImage !== 'none' || s.boxShadow !== 'none', at: `name ${at(text.getBoundingClientRect())}, Leave ${at(el.querySelector('button.leave')!.getBoundingClientRect())}` };
  });
  for (const look of await themeNames(page)) {
    await pickTheme(page, look);
    const read = await drawn();
    await alice.selectRoom('Other');
    await expect(top.locator('button.room-name')).not.toHaveClass(/here/);
    const behind = await drawn();
    await top.locator('button.room-name').click();
    await expect(top.locator('button.room-name')).toHaveClass(/here/);
    expect.soft({ read: read.box, behind: behind.box }, look || 'default').toEqual({ read: false, behind: true });
    expect.soft(behind.at, look || 'default').toBe(read.at);
    expect.soft(read.ring, look || 'default').toBe('inside');
  }
});

// Nov 2026, the owner in tf-campfire: a text of many lines turned the composer into an oval. The looks that make the
// field a pill rounded it by 999px, which on a field of many lines rounds its whole height away.
test('regression: in every look a composer of many lines keeps its corners: rounded by at most a quarter of its height', async ({ crowd }) => {
  const alice = await crowd.open('Alice');
  await alice.composer.fill('one\ntwo\nthree\nfour\nfive');
  const corners = () => alice.composer.evaluate((t: HTMLTextAreaElement) => {
    const cs = getComputedStyle(t);
    const radius = Math.max(...[cs.borderTopLeftRadius, cs.borderTopRightRadius, cs.borderBottomLeftRadius, cs.borderBottomRightRadius].map(parseFloat));
    const frame = ['paddingTop', 'paddingBottom', 'borderTopWidth', 'borderBottomWidth'].reduce((sum, p) => sum + parseFloat(cs[p as 'paddingTop']), 0);
    return { radius, height: t.offsetHeight, lines: (t.offsetHeight - frame) / parseFloat(cs.lineHeight) };
  });
  const rounder: string[] = [];
  for (const look of await themeNames(alice.page)) {
    await pickTheme(alice.page, look);
    const c = await corners();
    expect(c.lines, `${look || 'default'}: the field is five lines tall`).toBeGreaterThan(4.9);
    // Corners take at most a quarter of its height between them, top and bottom: of five lines, about one line each.
    if (c.radius > c.height / 4) rounder.push(`${look || 'default'}: ${c.radius}px on a field ${c.height}px tall`);
  }
  expect(rounder).toEqual([]);
});

// Dec 2026, the owner in fd-pixel-grove: the smile button that comes up over a line under a pointer had round corners in a
// look of square ones. The bar kept the app's own 10px in every look, and its buttons 8px where a look rounds its buttons
// by a plain `button` rule. Rounded as the look's own little popover is, the bar is no rounder than the emoji picker it
// opens beside it, square where that is square, and its buttons fit in its corners. Corners as drawn: a radius past half
// the box's side draws as half of it.
test('regression: in every look a line\'s reaction bar is no rounder than its emoji picker, and its buttons no rounder than the bar', async ({ crowd }) => {
  const alice = await crowd.open('Alice');
  await alice.say('corners');
  const line = alice.page.locator('.chat:not([hidden]) .chat-log .msg').first();
  const corners = () => line.evaluate((msg) => {
    const drawn = (el: Element) => {
      const cs = getComputedStyle(el);
      const r = cs.borderTopLeftRadius;
      const { width, height } = el.getBoundingClientRect();
      const side = Math.min(width, height) || parseFloat(cs.height) || 0;
      return Math.min(r.endsWith('%') ? parseFloat(r) / 100 * side : parseFloat(r), side / 2);
    };
    const bar = msg.querySelector('.msg-acts')!;
    const picker = msg.closest('.chat')!.querySelector('.emoji-picker')!;
    return {
      bar: drawn(bar),
      buttons: Math.max(...[...bar.querySelectorAll('button')].map(drawn)),
      // Shut, the picker has no box: its radius as written, which never passes half its 380px.
      picker: parseFloat(getComputedStyle(picker).borderTopLeftRadius),
    };
  });
  const rounder: string[] = [];
  for (const look of await themeNames(alice.page)) {
    await pickTheme(alice.page, look);
    await line.hover({ position: { x: 4, y: 4 } });
    await line.locator('.react-more').hover();
    await expect(line.locator('.msg-acts button:not(.react-more)').first(), `${look || 'default'}: the bar opened out`).toBeVisible();
    const c = await corners();
    if (c.bar > c.picker) rounder.push(`${look || 'default'}: the bar ${c.bar}px, its picker ${c.picker}px`);
    if (c.buttons > c.bar) rounder.push(`${look || 'default'}: its buttons ${c.buttons}px in a bar of ${c.bar}px`);
  }
  expect(rounder).toEqual([]);
});

// Nov 2026, the owner: dave ate the CPU in an idle call, and felt laggy, in Kino and in Campfire. A theme's moving
// background was moved a little in every frame, so the browser drew the whole screen again sixty times a second, and
// with no graphics card to do it (as on the CI runners and the dev box) that took a core and dropped the page to 10
// frames a second. The backgrounds now move in steps on a shared beat, and the screen is drawn again only when one
// changes. Counted from the animations themselves, paused and stepped through by script in sixtieths of a second, so
// the count does not depend on how fast the machine draws: how many of those sixtieths something on screen changes in.
// Campfire's sparks are left smooth on purpose: a burst is quick, and dark for nine tenths of its cycle.
test('regression: in every look the moving background changes at most 30 times a second, not in every frame', async ({ crowd }) => {
  const alice = await crowd.open('Alice', { viewport: DESKTOP });
  const page = alice.page;
  const changesPerSecond = () => page.evaluate(() => {
    const smooth = ['tf-campfire-burst', 'pulse', 'spin', 'fd-lounge-glow'];
    const anims = document.getAnimations().filter((a): a is CSSAnimation => a instanceof CSSAnimation && !smooth.includes(a.animationName)
      && a.playState === 'running' && a.effect?.getComputedTiming().iterations === Infinity);
    const props = anims.map((a) => [...new Set((a.effect as KeyframeEffect).getKeyframes().flatMap((k) => Object.keys(k)))]
      .filter((p) => !['offset', 'computedOffset', 'easing', 'composite'].includes(p))
      .map((p) => p.startsWith('--') ? p : p.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)));
    const read = () => anims.map((a, i) => {
      const effect = a.effect as KeyframeEffect;
      const style = getComputedStyle(effect.target!, effect.pseudoElement);
      return props[i]!.map((p) => style.getPropertyValue(p)).join('|');
    }).join(';');
    const from = anims.map((a) => Number(a.currentTime));
    // Paused, Firefox may hold an animation a frame on from where it was read: every one is set where the count starts.
    for (const a of anims) a.pause();
    anims.forEach((a, i) => { a.currentTime = from[i]!; });
    const seconds = 3;
    let changes = 0;
    let before = read();
    for (let k = 1; k <= seconds * 60; k++) {
      anims.forEach((a, i) => { a.currentTime = from[i]! + k * 1000 / 60; });
      const now = read();
      if (now !== before) changes++;
      before = now;
    }
    anims.forEach((a, i) => { a.currentTime = from[i]!; a.play(); });
    return { animations: anims.length, perSecond: changes / seconds };
  });
  const busy: string[] = [];
  let moving = 0;
  for (const look of await themeNames(page)) {
    await pickTheme(page, look);
    await page.waitForTimeout(500);
    const { animations, perSecond } = await changesPerSecond();
    if (animations) moving++;
    // The busiest looks step twenty times a second; a background moved in every frame changes sixty times.
    if (perSecond > 30) busy.push(`${look || 'default'}: ${perSecond} times a second, from ${animations} animations`);
  }
  expect(moving, 'some looks have a moving background, so the count is of something').toBeGreaterThan(3);
  expect(busy, 'looks whose background has the screen drawn again more than 30 times a second').toEqual([]);
});
