const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const { _android } = require("playwright");
const path = require("node:path");
const adb = process.env.ADB || "D:/Android/sdk/platform-tools/adb.exe";
const app = "io.github.zarifahmed14.alusathi";
const serial = "emulator-5554";
const shell = command => execFileSync(adb, ["-s", serial, "shell", command], {encoding:"utf8",windowsHide:true});
const pause = () => new Promise(resolve => setTimeout(resolve,500));
async function attach() {
  const device = (await _android.devices()).find(d=>d.serial()===serial);
  assert(device,"Start the AluSathi Android emulator first");
  for(let attempt=0;attempt<60;attempt++) {
    const view=(await device.webViews()).find(v=>v.pkg()===app);
    if(view) { const page=await view.page();page.setDefaultTimeout(15000);return {device,page}; }
    await pause();
  }
  await device.close();throw Error("App WebView did not start");
}
(async()=>{
  let device;
  try {
    assert.equal(shell('getprop ro.boot.qemu.avd_name').trim(), 'AluSathi_Release_API35', 'Use the dedicated emulator');
    shell(`am start -W -n ${app}/.MainActivity`);
    let connected=await attach();device=connected.device;let page=connected.page;
    await page.evaluate(() => localStorage.setItem('alusathi-lang', 'bn'));
    await page.goto("https://localhost/", {waitUntil:"domcontentloaded"});
    await page.getByRole("link",{name:/আমি কৃষক/}).click();
    await page.locator(".farmer-bottom-tabs").waitFor();
    assert.equal(await page.locator(".farmer-bottom-tabs a").count(),5);
    for(const route of ["/farmer#photos","/farmer","/farmer#season","/farmer#diary","/selling-preparation","/farmer#market"]) {
      await page.goto("https://localhost"+route, {waitUntil:"domcontentloaded"});
      await page.locator(".farmer-bottom-tabs").waitFor();
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),route+" overflows");
    }
    await page.goto("https://localhost/farmer#diary", {waitUntil:"domcontentloaded"});
    await page.getByRole("button",{name:"খরচ লিখুন",exact:true}).click();
    const form=page.locator(".notebook-entry-form");
    await form.getByLabel("টাকা",{exact:true}).fill("125");
    await form.getByLabel("নোট",{exact:true}).fill("Emulator offline check");
    shell("svc wifi disable");
    await form.getByRole("button",{name:"খরচ রাখুন",exact:true}).click();
    await form.waitFor({state:"hidden"});
    const saved=await page.evaluate(()=>localStorage.getItem("alusathi-farm-ledger-v1"));
    assert(saved?.includes("Emulator offline check"),"Expense saved through the real form");
    // Signed releases block run-as. Verify the private journal by restoring its data below.
    // Clear the browser mirror through a fresh realm; keep the private file journal intact.
    await page.evaluate(()=>{
      const frame=document.createElement("iframe");document.body.append(frame);
      frame.contentWindow.Storage.prototype.removeItem.call(localStorage,"alusathi-farm-ledger-v1");frame.remove();
    });
    await device.close();device=null;
    shell(`am force-stop ${app}`);shell(`am start -n ${app}/.MainActivity`);
    connected=await attach();device=connected.device;page=connected.page;
    await page.locator("header").first().waitFor();
    await page.goto("https://localhost/", {waitUntil:"domcontentloaded"});
    await page.getByRole("link",{name:/আমি কৃষক/}).click();
    await page.goto("https://localhost/farmer#diary", {waitUntil:"domcontentloaded"});
    await page.locator(".farmer-bottom-tabs").waitFor();
    for(let reload=0;reload<2;reload++) {
      await page.reload({waitUntil:"domcontentloaded"});
      await page.locator(".farmer-bottom-tabs").waitFor();
    }
    assert((await page.evaluate(()=>localStorage.getItem("alusathi-farm-ledger-v1")))?.includes("Emulator offline check"),"Private journal restores after offline force-stop and browser mirror loss");
    shell("svc wifi enable");
    await page.screenshot({path:path.join(require("node:os").tmpdir(),"alusathi-android-farmer.png"),timeout:15000});
    await page.goto("https://localhost/marketplace/buyer.html", {waitUntil:"domcontentloaded"});
    await page.locator(".mobile-nav .nav-link").first().waitFor();
    assert.equal(await page.locator(".mobile-nav .nav-link").count(),4);
    await page.locator(".buyer-more summary").click();
    await page.locator(".buyer-more [data-device-store]").click();
    await page.locator("#device-records[open]").waitFor();
    await page.screenshot({path:path.join(require("node:os").tmpdir(),"alusathi-android-backup.png"),timeout:15000});
    console.log("Android API35: six farmer routes, buyer navigation, real expense form, native journal, offline restart and mirror recovery passed.");
  } finally { shell("svc wifi enable");if(device)await device.close(); }
})().catch(error=>{console.error(error);process.exitCode=1;});
