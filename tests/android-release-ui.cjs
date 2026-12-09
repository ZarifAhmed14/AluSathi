const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { _android } = require('playwright');
const adb = 'D:/Android/sdk/platform-tools/adb.exe', serial = 'emulator-5554', app = 'io.github.zarifahmed14.alusathi';
const run = args => execFileSync(adb, ['-s', serial, ...args], { encoding: 'utf8', windowsHide: true, timeout: 30000 });
const shell = command => run(['shell', command]);
const pin = '903417'; // Disposable emulator fixture, never a real phone credential.
function tree() {
  shell('uiautomator dump /sdcard/alusathi-ui.xml');
  return [...run(['exec-out', 'cat', '/sdcard/alusathi-ui.xml']).matchAll(/<node\b([^>]+)>?/g)].map(match => Object.fromEntries([...match[1].matchAll(/([\w:-]+)="([^"]*)"/g)].map(m => [m[1], m[2]])));
}
function matches(node, selector) { return Object.entries(selector).every(([key, value]) => value instanceof RegExp ? value.test((node[key] || '').normalize('NFC')) : (node[key] || '').normalize('NFC') === value.normalize('NFC')); }
(async () => {
  assert.equal(shell('getprop ro.boot.qemu.avd_name').trim(), 'AluSathi_Release_API35', 'Never reset a real phone');
  assert.equal(process.env.ALUSATHI_DISPOSABLE_EMULATOR, '1', 'Explicit opt-in required: this test resets its dedicated emulator app data');
  shell('am force-stop com.microsoft.playwright.androiddriver'); shell('am force-stop com.microsoft.playwright.androiddriver.test');
  try { shell(`locksettings clear --old ${pin}`); } catch { /* A fresh emulator has no PIN. */ }
  shell('settings put system screen_off_timeout 1800000'); shell('input keyevent 224'); shell('wm dismiss-keyguard');
  shell(`pm clear ${app}`); shell(`pm revoke ${app} android.permission.POST_NOTIFICATIONS`); shell(`am start -W -n ${app}/.MainActivity`);
  const device = (await _android.devices()).find(d => d.serial() === serial); assert(device);
  let page;
  const input = {
    tap: ({ x, y }) => shell(`input tap ${Math.round(x)} ${Math.round(y)}`),
    swipe: (from, points) => shell(`input swipe ${from.x} ${from.y} ${points[0].x} ${points[0].y} 300`),
    press: key => shell(`input keyevent ${{ Enter: 66, Home: 3, Back: 4 }[key]}`),
  };
  async function find(selector, scroll = false) {
    for (let i = 0; i < 8; i++) {
      let nodes = []; try { nodes = tree(); } catch { /* Android may be switching native windows. */ }
      const node = nodes.find(n => matches(n, selector) && /\[(\d+),(\d+)\]\[(\d+),(\d+)\]/.test(n.bounds) && n.bounds !== '[0,0][0,0]');
      if (node) return node;
      if (scroll && i > 0) await input.swipe({ x: 540, y: 1750 }, [{ x: 540, y: 750 }]);
      await new Promise(resolve => setTimeout(resolve, 500));
    }
    throw Error('Native control missing: ' + JSON.stringify(selector));
  }
  async function tap(selector, scroll = false) { const n = await find(selector, scroll), b = n.bounds.match(/\d+/g).map(Number); await input.tap({ x: (b[0] + b[2]) / 2, y: (b[1] + b[3]) / 2 }); }
  async function confirmPin() {
    await tap({ class: 'android.widget.EditText' }); shell(`input text ${pin}`); await input.press('Enter');
    for (let i = 0; i < 40; i++) {
      if (shell('dumpsys activity activities').split('\n').some(line => /topResumedActivity/.test(line) && line.includes(`${app}/.MainActivity`))) return;
      await new Promise(resolve => setTimeout(resolve, 500));
    }
    throw Error('Phone credential activity did not return to AluSathi');
  }
  try {
    for (let i = 0; i < 40; i++) { const view = (await device.webViews()).find(v => v.pkg() === app); if (view) { page = await view.page(); break; } await new Promise(resolve => setTimeout(resolve, 500)); }
    assert(page, 'The userdebug emulator must expose its functional-test WebView'); page.setDefaultTimeout(30000);
    await page.getByRole('link', { name: 'আমি কৃষক', exact: true }).click();
    await page.locator('.farmer-more summary').click(); console.log('Native: farmer menu opened.');
    const pid = shell(`pidof ${app}`).trim();
    if (['userdebug', 'eng'].includes(shell('getprop ro.build.type').trim())) console.log('Native: development Android forces DevTools on; normal-phone runtime blocking remains pending.');
    else assert(!shell('cat /proc/net/unix').includes(`webview_devtools_remote_${pid}`), 'Production WebView must not expose DevTools');
    await page.getByRole('button', { name: 'সেভ ও ব্যাকআপ', exact: true }).click();
    shell(`locksettings set-pin ${pin}`);
    await page.getByRole('button', { name: 'খাতার লক চালু করুন', exact: true }).click(); await confirmPin();
    await page.getByRole('button', { name: 'খাতার লক বন্ধ করুন', exact: true }).waitFor(); console.log('Native: phone-PIN lock enabled.');
    await input.press('Home'); shell(`am start -n ${app}/.MainActivity`);
    await find({ text: /Notebook locked/ });
    assert(!tree().some(n => n.class === 'android.webkit.WebView'), 'Locked notebook must also be hidden from accessibility');
    await tap({ text: /Unlock/i }); await find({ class: 'android.widget.EditText' }); await input.press('Back'); await find({ text: /Notebook locked/ });
    await tap({ text: /Unlock/i }); await confirmPin();
    await page.getByRole('button', { name: 'খাতার লক বন্ধ করুন', exact: true }).waitFor(); console.log('Native: background relock, hidden content, cancel and correct unlock passed.');
    await page.getByRole('button', { name: 'খাতার লক বন্ধ করুন', exact: true }).click(); await confirmPin(); await page.getByRole('button', { name: 'খাতার লক চালু করুন', exact: true }).waitFor();
    await page.getByRole('button', { name: 'মনে করানো চালু করুন', exact: true }).click();
    await tap({ 'resource-id': 'com.android.permissioncontroller:id/permission_allow_button' });
    await page.getByText('প্রতিদিন এই সময়ের কাছাকাছি মনে করানো হবে।', { exact: true }).waitFor();
    let pending = await page.evaluate(() => window.Capacitor.nativePromise('LocalNotifications', 'getPending', {}));
    assert.equal(pending.notifications.filter(n => n.id === 4101).length, 1);
    await page.getByRole('button', { name: 'মনে করানো বন্ধ করুন', exact: true }).click();
    await page.getByText('মনে করানো বন্ধ হয়েছে।', { exact: true }).waitFor();
    pending = await page.evaluate(() => window.Capacitor.nativePromise('LocalNotifications', 'getPending', {})); assert(!pending.notifications.some(n => n.id === 4101));
    shell(`locksettings clear --old ${pin}`);
    console.log('PASS: signed Android release phone-PIN lock, background relock, hidden WebView, cancel/unlock, disable, notification permission and native alarm scheduling/cancellation UI.');
  } finally { await device.close(); }
})().catch(error => { console.error(error.message); process.exitCode = 1; });
