const assert = require('node:assert/strict');
const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext({ serviceWorkers: 'block' });
    await context.route('**/api/auth/**', route => route.fulfill({ json: { user: null, access_token: null } }));
    const page = await context.newPage(); page.setDefaultTimeout(20000);
    const errors = []; page.on('pageerror', error => errors.push(error.message));
    let mutations = 0;
    page.on('request', request => { if (request.url().includes('/api/') && request.method() !== 'GET' && !request.url().includes('/api/auth/')) mutations++; });
    await page.goto('http://127.0.0.1:4176/agent-theatre', { waitUntil: 'domcontentloaded' });
    const play = page.getByRole('button', { name: 'Replay saved run', exact: true });
    await play.waitFor(); await page.waitForFunction(() => !document.querySelector('.theatre-play').disabled);
    assert.equal(await page.locator('.theatre-actor').count(), 6);
    await play.click();
    await page.getByText('SAVED RUN REPLAY', { exact: false }).waitFor();
    await page.getByRole('button', { name: 'Pause', exact: true }).click();
    await page.getByRole('button', { name: 'Next handoff', exact: true }).click();
    assert((await page.locator('.stage-caption').textContent()).includes('2 of'));
    const range = page.locator('#theatre-position');
    const max = Number(await range.getAttribute('max'));
    await range.fill(String(max));
    await page.getByRole('heading', { name: 'The farmer makes the final decision', exact: true }).waitFor();
    await page.getByText('Farmer review required. No sale agreed.', { exact: true }).waitFor();
    assert.equal(await page.locator('.theatre-offer').count(), 1);
    await page.getByRole('button', { name: 'Previous handoff', exact: true }).click();
    assert(Number(await range.inputValue()) < max);
    await range.fill('2');
    await page.getByRole('button', { name: 'Play replay', exact: true }).click();
    await page.emulateMedia({ reducedMotion: 'reduce' });
    assert.equal(await page.locator('.theatre-packet').evaluate(el => getComputedStyle(el).display), 'none');
    await page.getByRole('button', { name: 'Pause', exact: true }).click();
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    for (const width of [320, 768, 1440]) {
      await page.setViewportSize({ width, height: 1000 });
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `Overflow at ${width}`);
    }
    await range.fill('4');
    await page.screenshot({ path: 'test-results/agent-theatre.png', fullPage: true, timeout: 15000 });
    assert.equal(mutations, 0, 'Presentation replay must not enqueue jobs or send messages');
    assert.deepEqual(errors, []);
    console.log('PASS: actual saved-run replay, six actors, play/pause/step/scrub, offer timing, reduced motion, 320/768/1440 layouts and zero mutations.');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
