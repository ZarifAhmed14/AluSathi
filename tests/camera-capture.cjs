const assert = require('node:assert/strict');
const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, permissions: ['camera'], serviceWorkers: 'block' });
  const page = await context.newPage();
  try {
    await page.addInitScript(() => {
      sessionStorage.setItem('alusathi-demo', 'true');
      sessionStorage.setItem('alusathi-role', 'farmer');
      localStorage.setItem('alusathi-lang', 'en');
      window.cameraTracks = [];
      const original = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
      navigator.mediaDevices.getUserMedia = async constraints => {
        window.cameraConstraints = constraints;
        const stream = await original(constraints);
        window.cameraTracks.push(...stream.getTracks());
        return stream;
      };
    });
    await page.goto((process.env.BASE_URL || 'http://127.0.0.1:4176') + '/farmer#photos', { waitUntil: 'domcontentloaded' });
    const scanner = page.locator('#scan');
    await scanner.waitFor();
    let filePickers = 0;
    page.on('filechooser', () => filePickers++);
    await scanner.getByRole('button', { name: 'Take photo', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Take a photo' });
    await dialog.waitFor({ timeout: 10000 });
    assert.equal(filePickers, 0, 'Taking a photo must open a live camera, not the album');
    await dialog.getByRole('button', { name: 'Capture photo', exact: true }).waitFor();
    await page.waitForFunction(() => document.querySelector('[role=dialog] video')?.videoWidth > 0);
    await page.screenshot({ path: 'test-results/camera-mobile.png' });
    await dialog.getByRole('button', { name: 'Capture photo', exact: true }).click();
    await dialog.waitFor({ state: 'hidden' });
    await scanner.locator('.camera-stage img').waitFor();
    assert(await scanner.getByRole('button', { name: 'Check photo', exact: true }).isEnabled());
    assert(await page.evaluate(() => cameraTracks.every(track => track.readyState === 'ended')));
    assert.deepEqual(await page.evaluate(() => cameraConstraints), { video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });
    await scanner.getByRole('button', { name: 'Take photo', exact: true }).click();
    await page.waitForFunction(() => document.querySelector('[role=dialog] video')?.videoWidth > 0);
    await dialog.getByRole('button', { name: 'Close', exact: true }).click();
    await dialog.waitFor({ state: 'hidden' });
    assert(await page.evaluate(() => cameraTracks.every(track => track.readyState === 'ended')));
    await page.evaluate(() => { navigator.mediaDevices.getUserMedia = async () => { throw new DOMException('Denied', 'NotAllowedError'); }; });
    await scanner.getByRole('button', { name: 'Take photo', exact: true }).click();
    assert.match(await dialog.getByRole('alert').innerText(), /allow camera/i);
    await dialog.getByRole('button', { name: 'Close', exact: true }).click();
    assert.equal(filePickers, 0);
    assert.equal(await scanner.locator('input[type=file]:not([capture])').count(), 1, 'Gallery upload remains available');
    await page.evaluate(() => { navigator.mediaDevices.getUserMedia = () => new Promise(resolve => { window.resolveCamera = resolve; }); });
    await scanner.getByRole('button', { name: 'Take photo', exact: true }).click();
    await dialog.getByText('Opening camera…', { exact: true }).waitFor();
    await dialog.getByRole('button', { name: 'Close', exact: true }).click();
    assert(await page.evaluate(async () => {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 128;
      const stream = canvas.captureStream();
      window.resolveCamera(stream);
      await new Promise(resolve => setTimeout(resolve, 100));
      return stream.getTracks().every(track => track.readyState === 'ended');
    }), 'A camera permission result arriving after cancel must immediately stop');
    await page.reload();
    await page.setViewportSize({ width: 1440, height: 900 });
    await scanner.getByRole('button', { name: 'Take photo', exact: true }).click();
    await page.waitForFunction(() => document.querySelector('[role=dialog] video')?.videoWidth > 0);
    await page.screenshot({ path: 'test-results/camera-desktop.png' });
    await page.evaluate(() => { location.hash = '#today'; });
    await dialog.waitFor({ state: 'hidden' });
    assert(await page.evaluate(() => cameraTracks.every(track => track.readyState === 'ended')), 'Navigation must stop camera');
    console.log('PASS: live camera instead of album; JPEG enters scanner; rear camera preference; audio off; tracks stopped after capture/cancel; denied permission guidance; gallery retained.');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
