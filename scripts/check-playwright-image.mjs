// The browser jobs run in Playwright's image (e2e.yml says why), whose browsers fit one Playwright version only: an image
// older or newer than the installed @playwright/test sends every job to download the right ones (e2e.yml's install step).
// They pull it from this repo's copy in GitHub's registry (playwright-image.yml says why), which has a new tag only once
// copied: a bump that pushes the new tag before the copy is made fails its red-green in "Initialize containers".
import { createRequire } from 'node:module';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const { version } = createRequire(import.meta.url)('@playwright/test/package.json');
const root = fileURLToPath(new URL('../.github/workflows/', import.meta.url));
const files = readdirSync(root).filter((f) => f.endsWith('.yml'));
let images = 0, bad = 0;
for (const f of files) {
  for (const [, registry, tag] of readFileSync(join(root, f), 'utf8').matchAll(/image: (\S+)\/playwright:v([^\s-]+)/g)) {
    images++;
    if (registry !== 'ghcr.io/fardolieri') {
      console.error(`.github/workflows/${f} pulls Playwright's image from ${registry}; pull it from the copy, ghcr.io/fardolieri/playwright (playwright-image.yml says why)`);
      bad++;
    }
    if (tag !== version) {
      console.error(`.github/workflows/${f} runs in Playwright's image v${tag}, but @playwright/test is ${version}: copy v${version} first (gh workflow run playwright-image.yml -f version=${version}), then bump the image to v${version}`);
      bad++;
    }
  }
}
// None found means the pattern no longer matches how the workflows name the image, not that all is well.
if (!images) { console.error('no job in .github/workflows runs in ghcr.io/fardolieri/playwright:v<version>; update this check'); bad++; }
if (bad) process.exit(1);
console.log(`playwright image ok (v${version}, ${images} jobs)`);
