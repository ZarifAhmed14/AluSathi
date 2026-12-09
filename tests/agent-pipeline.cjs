const assert = require('node:assert/strict');
const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext({ serviceWorkers: 'block' });
    await context.addInitScript(() => localStorage.setItem('alusathi-lang', 'en'));
    await context.route('**/api/auth/**', route => route.fulfill({ json: { user: null, access_token: null } }));
    const lotId = 'e70291fe-94cd-4f46-a5f9-56aad8eb7c15';
    let run = { id: 'pipeline-run', lot_id: lotId, status: 'blocked', stage: 'discovery', reason: 'AI key missing.', leads: [] }, events = [];
    await context.route('**/api/admin', route => route.fulfill({ json: { localAccess: true, monitoringAvailable: true, checkedAt: new Date().toISOString(), runs: [run], events } }));
    await context.route('**/api/public-listings?*', route => route.fulfill({ json: [{ id: lotId, variety: 'Diamant', district: 'Rangpur', quantityKg: 1000, askingPriceKg: 22, readyDate: '2026-12-22' }] }));
    const page = await context.newPage(); page.setDefaultTimeout(20000);
    await page.goto('http://127.0.0.1:4176/admin', { waitUntil: 'domcontentloaded' });
    const node = index => page.locator('.pipeline-track > li').nth(index);
    async function state(index, expected) { await page.waitForFunction(({index, expected}) => document.querySelectorAll('.pipeline-track > li')[index]?.dataset.state === expected, {index, expected}); assert.equal(await node(index).getAttribute('data-state'), expected); }
    async function refresh() { await page.getByRole('button', { name: 'Refresh', exact: true }).click(); await page.locator('.pipeline-track').waitFor(); }
    await state(1, 'blocked');
    await page.locator('.pipeline-detail').getByText('AI key missing.', { exact: true }).waitFor();
    run = { ...run, status: 'running', reason: '' }; await refresh();
    await state(1, 'working');
    assert.equal(await node(1).locator('.pipeline-state svg').evaluate(el => getComputedStyle(el).animationName), 'pipeline-spin');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    assert.equal(await node(1).locator('.pipeline-state svg').evaluate(el => getComputedStyle(el).animationName), 'none');
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    run = { ...run, status: 'needs_approval', stage: 'outreach', leads: [{}] };
    events = [{ id: 'draft', run_id: run.id, kind: 'draft', agent: 'outreach', body: '<script>bad()</script> proposal', created_at: new Date().toISOString() }];
    await refresh();
    await state(1, 'done');
    await state(2, 'waiting');
    await node(2).getByRole('button').click();
    await page.locator('.pipeline-detail p').getByText('<script>bad()</script> proposal', { exact: true }).waitFor();
    assert.equal(await page.locator('.pipeline-detail script').count(), 0);
    run = { ...run, status: 'waiting_reply', stage: 'conversation' };
    events.push(...['sent', 'delivered'].map(kind => ({ id: kind, run_id: run.id, kind, agent: 'outreach', body: `${kind} locally`, provider_message_id: 'local-out-1', created_at: new Date().toISOString() })));
    await refresh();
    await state(3, 'done');
    await state(4, 'waiting');
    run = { ...run, status: 'running' };
    events.push({ id: 'received', run_id: run.id, kind: 'received', agent: 'conversation', body: '600 kg at 21 taka', provider_message_id: 'local-in-1', created_at: new Date().toISOString() });
    await refresh();
    await state(4, 'done');
    await state(5, 'working');
    run = { ...run, status: 'needs_approval', stage: 'followup', offer: { gross: 12600, net: null, remainingKg: 400, issues: ['Cost unknown.'] } };
    await refresh();
    await state(5, 'waiting');
    for (const width of [320, 768, 1440]) {
      await page.setViewportSize({ width, height: 1000 });
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
      const boxes = await page.locator('.pipeline-node').evaluateAll(nodes => nodes.map(el => { const r = el.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom }; }));
      assert(boxes.every(box => box.left >= 0 && box.right <= width));
      assert(boxes.every((box, i) => !i || box.left >= boxes[i - 1].right || box.top >= boxes[i - 1].bottom), 'Nodes must not overlap');
    }
    await page.screenshot({ path: 'test-results/agent-pipeline.png', fullPage: true, timeout: 15000 });
    console.log('PASS: real-state mapping, blocked/working/approval/reply/review stages, reduced motion, event inspection, XSS and 320/768/1440 layouts.');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
