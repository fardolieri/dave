import { expect, test } from './fixtures';

// The app's icons are one set (client/icons.tsx), drawn as the two lines of the phone's menu button are: 2 px lines with
// round ends on a 24 px grid, in the colour of the words around them. Before 2026-12-10 most were letters of a font (⚙,
// ⋯, 📎, 🔊), which every device draws its own way and none like the next.

test('the icons are one set: each icon button holds a drawn icon and no letter of a font, every icon in the same line; on a phone ⚙ is the menu button\'s twin', async ({ crowd }) => {
  const alice = await crowd.open('Alice');
  const bob = await crowd.open('Bob');
  await alice.join();
  await bob.join();
  await alice.connectedTo('Bob');
  const { page } = alice;

  // Each button that is an icon: one drawn icon in it, and no letter beside what it says in words (a volume's percent).
  const buttons = ['aside.side .side-me button.gear', 'aside.side button.room-more', '.actions button.gear', 'li.prow button.vol', 'form.chat-input button.emoji-open:not(.attach-open)', 'form.chat-input button.attach-open'];
  for (const selector of buttons) {
    const found = await page.locator(selector).evaluateAll((els) => els.map((el) => ({ icons: el.querySelectorAll(':scope > svg.icon').length, letters: [...el.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE).map((n) => n.textContent!.trim()).join('') })));
    expect(found.length, `${selector} is on the page`).toBeGreaterThan(0);
    expect(found, selector).toEqual(found.map(() => ({ icons: 1, letters: '' })));
  }
  // Every icon on the page is of the one set: its grid, round ends, nothing filled, and its line: 2 of the grid's 24, a
  // little heavier only where an icon is drawn very small (a ×, a tick) or is three dots.
  const lines = () => page.locator('svg.icon').evaluateAll((els) => [...new Set(els.map((el) => { const s = getComputedStyle(el); return `${el.getAttribute('viewBox')} ${s.strokeLinecap} ${s.strokeLinejoin} ${el.matches('.icon-play') ? 'filled' : s.fill} ${el.matches('.icon-more, .check > *, .remove-picture > *') ? 'small' : s.strokeWidth}`; }))].sort());
  expect(await page.locator('svg.icon').count()).toBeGreaterThanOrEqual(7);
  expect(await lines()).toEqual(['0 0 24 24 round round none 2px', '0 0 24 24 round round none small']);
  expect(await page.locator('svg.icon').evaluateAll((els) => els.map((el) => parseFloat(getComputedStyle(el).strokeWidth)).filter((w) => w < 2 || w > 2.75))).toEqual([]);
  // In the colour of its button's words, whatever the look.
  expect(await page.locator('aside.side .side-me button.gear').evaluate((el) => getComputedStyle(el.querySelector('svg.icon')!).stroke === getComputedStyle(el).color)).toBe(true);

  // On a phone the bar's two buttons are twins: one size, one disc, a drawn icon each.
  await page.setViewportSize({ width: 390, height: 780 });
  await expect(page.locator('.topbar')).toBeVisible(); // the app hears of the width a frame later
  const look = (selector: string) => page.locator(selector).evaluate((el) => { const s = getComputedStyle(el); const r = el.getBoundingClientRect(); return { width: r.width, height: r.height, radius: s.borderRadius, disc: s.backgroundColor, border: s.borderTopWidth, icons: el.querySelectorAll(':scope > svg.icon').length }; });
  const menu = await look('.topbar button.menu-button');
  expect(menu).toMatchObject({ width: 40, height: 40, radius: '50%', border: '0px', icons: 1 });
  expect(menu.disc, 'on a disc, not bare').not.toBe('rgba(0, 0, 0, 0)');
  expect(await look('.topbar button.gear')).toEqual(menu);
  expect(await lines()).toContain('0 0 24 24 round round none 2px');
});
