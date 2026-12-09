const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ serviceWorkers: 'block' });
    await page.addInitScript(() => {
      sessionStorage.setItem('alusathi-demo', 'true');
      sessionStorage.setItem('alusathi-role', 'farmer');
      localStorage.setItem('alusathi-lang', 'en');
    });
    await page.goto('http://127.0.0.1:4176/farmer#photos', { waitUntil: 'domcontentloaded' });
    const scanner = page.locator('.potato-scan');
    await scanner.waitFor();
    const input = scanner.locator('input[type=file]:not([capture])');
    const button = scanner.getByRole('button', { name: 'Check photo', exact: true });
    async function inspect(file) {
      await input.setInputFiles(file);
      await button.click();
      await page.waitForFunction(() => !document.querySelector('.potato-scan button .animate-spin'), null, { timeout: 90000 });
      return scanner.innerText();
    }
    for (const file of ['potato-diamant.jpg', 'potato-diamant-side.jpg']) {
      const result = await inspect(path.join(__dirname, 'fixtures', file));
      assert(!result.includes('No potato detected'), `Real potato rejected: ${file}`);
      assert(result.includes('The photo was checked on this device'), `Close-up did not complete: ${file}`);
    }
    // Exercise retry handling deterministically as recognition models improve.
    await page.route(/\/src\/lib\/potato-presence-model\.ts(?:\?|$)/, route => route.fulfill({
      contentType: 'text/javascript',
      body: 'export const POTATO_MATCH_SCORE = .95; export async function potatoPresenceScore(file) { const bitmap = await createImageBitmap(file); bitmap.close(); return .5; }',
    }));
    await page.reload();
    await scanner.waitFor();
    await page.evaluate(() => localStorage.removeItem('alusathi-field-actions-v1'));
    for (let photo = 1; photo <= 3; photo++) {
      const result = await inspect(path.resolve(`public/marketplace/listing-photos/potato-0${photo}.webp`));
      assert(!result.includes('No potato detected'), 'An inconclusive model score must not deny a visible potato');
      assert(!result.includes('Closest photo match'), 'An inconclusive photo must not get a variety');
      if (photo < 3) assert(result.includes(`Photo ${photo + 1} of 3`), 'Keep the retry count across unconfirmed photos');
      else assert(result.includes('These photos could not confirm a potato'), 'Three unconfirmed views need a fresh-photo message');
      assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('alusathi-field-actions-v1') || '[]').length), 0, 'Unconfirmed photos must not save a health result');
    }
    const other = await inspect(path.join(__dirname, 'fixtures/not-potato-orange.jpg'));
    assert(!other.includes('Closest photo match') && !other.includes('How long since harvest'), 'Unrelated photo must not receive potato results');
    await input.setInputFiles({ name: 'broken.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('not an image') });
    await button.click();
    await scanner.getByText('This image cannot be opened. Retake it or choose another JPG, PNG or WebP.', { exact: true }).waitFor();
    assert(await button.isEnabled(), 'Decode failures must allow retry');
    await input.setInputFiles({ name: 'unsafe.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg onload="alert(1)"/>') });
    assert(await button.isDisabled(), 'Reject SVG');
    await page.setViewportSize({ width: 320, height: 844 });
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'Photo screen must fit a narrow phone');
    fs.mkdirSync('test-results', { recursive: true });
    await page.screenshot({ path: 'test-results/potato-detection-320.png', fullPage: true });
    console.log('Real potato close-ups, controlled uncertainty/retries and invalid files passed.');

    const failure = await browser.newPage({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
    await failure.addInitScript(() => {
      sessionStorage.setItem('alusathi-demo', 'true');
      sessionStorage.setItem('alusathi-role', 'farmer');
      localStorage.setItem('alusathi-lang', 'bn');
    });
    await failure.route(/\/src\/lib\/tuber-offline-model\.ts(?:\?|$)/, route => route.fulfill({ contentType: 'text/javascript', body: 'export async function scanPotatoTuberOffline() { throw new Error("model_load_failed"); }' }));
    await failure.goto('http://127.0.0.1:4176/farmer#photos', { waitUntil: 'domcontentloaded' });
    const failedScanner = failure.locator('.potato-scan');
    await failedScanner.locator('input[type=file]:not([capture])').setInputFiles(path.join(__dirname, 'fixtures/potato-diamant.jpg'));
    const retry = failedScanner.getByRole('button', { name: 'ছবি পরীক্ষা করুন', exact: true });
    await retry.click();
    await failedScanner.getByText('আলুর বাইরের দাগ পরীক্ষার মডেলটি চালানো যায়নি। সংযোগ দেখে আবার চেষ্টা করুন।', { exact: true }).waitFor({ timeout: 90000 });
    assert(await retry.isEnabled(), 'A missing model must allow retry');
    assert.equal(await failure.evaluate(() => JSON.parse(localStorage.getItem('alusathi-field-actions-v1') || '[]').length), 0, 'A failed model must not save a result');
    console.log('Unavailable condition model shows a retryable error in Bangla.');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
