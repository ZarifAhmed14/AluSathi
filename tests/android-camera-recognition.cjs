const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { _android } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const adb = 'D:/Android/sdk/platform-tools/adb.exe';
const serial = 'emulator-5554', app = 'io.github.zarifahmed14.alusathi';
const shell = command => execFileSync(adb, ['-s', serial, 'shell', command], { encoding: 'utf8', windowsHide: true, timeout: 30000 });
const pause = () => new Promise(resolve => setTimeout(resolve, 500));

(async () => {
  assert.equal(shell('getprop ro.boot.qemu.avd_name').trim(), 'AluSathi_Release_API35', 'Use only the dedicated emulator');
  try { shell(`pm revoke ${app} android.permission.CAMERA`); } catch { /* Permission can already be revoked. */ }
  const device = (await _android.devices()).find(d => d.serial() === serial);
  assert(device, 'Emulator unavailable');
  let page;
  try {
    shell(`am start -W -n ${app}/.MainActivity`);
    for (let i = 0; i < 60; i++) {
      const view = (await device.webViews()).find(v => v.pkg() === app);
      if (view) { page = await view.page(); break; }
      await pause();
    }
    assert(page, 'Release WebView unavailable on the userdebug emulator');
    page.setDefaultTimeout(20000);
    await page.goto('https://localhost/');
    await page.evaluate(() => {
      sessionStorage.setItem('alusathi-demo', 'true'); sessionStorage.setItem('alusathi-role', 'farmer');
      localStorage.setItem('alusathi-lang', 'en');
    });
    await page.goto('https://localhost/farmer#photos');
    const scanner = page.locator('#scan');
    await scanner.getByRole('button', { name: 'Take photo', exact: true }).waitFor();
    await scanner.getByRole('button', { name: 'Take photo', exact: true }).click();
    let permissionShown = false;
    for (let i = 0; i < 30; i++) {
      shell('uiautomator dump /sdcard/alusathi-camera-permission.xml');
      const xml = shell('cat /sdcard/alusathi-camera-permission.xml');
      const node = [...xml.matchAll(/<node\b([^>]+)>?/g)].map(m => Object.fromEntries([...m[1].matchAll(/([\w:-]+)="([^"]*)"/g)].map(a => [a[1], a[2]])))
        .find(n => /permission_allow_foreground_only_button|permission_allow_button/.test(n['resource-id'] || ''));
      if (node) {
        const [x1, y1, x2, y2] = node.bounds.match(/\d+/g).map(Number);
        shell(`input tap ${Math.round((x1 + x2) / 2)} ${Math.round((y1 + y2) / 2)}`);
        permissionShown = true; break;
      }
      await pause();
    }
    assert(permissionShown, 'Android camera permission prompt must be shown');
    const dialog = page.getByRole('dialog', { name: 'Take a photo' });
    await page.waitForFunction(() => document.querySelector('[role=dialog] video')?.videoWidth > 0, null, { timeout: 30000 });
    await dialog.getByRole('button', { name: 'Capture photo', exact: true }).click();
    await dialog.waitFor({ state: 'hidden' });
    await scanner.locator('.camera-stage img').waitFor();
    assert(await scanner.getByRole('button', { name: 'Check photo', exact: true }).isEnabled());
    console.log('PASS: signed Android app requests native camera permission, streams the emulator camera, captures JPEG into farmer scanner.');
    const photo = fs.readFileSync(path.join(__dirname, 'fixtures/leaf-field-potato.jpg')).toString('base64');
    await scanner.getByLabel('Potato plant leaf', { exact: true }).check();
    await page.evaluate(base64 => {
      const bytes = Uint8Array.from(atob(base64), c => c.charCodeAt(0));
      const transfer = new DataTransfer(); transfer.items.add(new File([bytes], 'leaf.jpg', { type: 'image/jpeg' }));
      const input = document.querySelector('#scan input[type=file]'); input.files = transfer.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    }, photo);
    shell('svc wifi disable'); shell('svc data disable');
    await scanner.getByRole('button', { name: 'Check photo', exact: true }).click();
    await scanner.locator('.leaf-result').waitFor({ timeout: 120000 });
    assert.match(await scanner.locator('.leaf-result').innerText(), /Potato foliage identified/);
    assert.equal(await scanner.getByText('How long since harvest?', { exact: true }).count(), 0);
    await page.screenshot({ path: 'test-results/android-camera-recognition.png' });
    console.log('PASS: native Android runs bundled leaf ONNX and WASM without internet and does not infer tuber age/variety.');
  } finally {
    shell('svc wifi enable'); shell('svc data enable'); await device.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
