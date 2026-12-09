const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawn } = require("node:child_process");
const { chromium } = require("playwright");

const root = path.resolve(__dirname, "..");
const read = name => fs.readFileSync(path.join(root, name), "utf8");

(async () => {
  assert(!fs.existsSync(path.join(root, "dist-mobile/sw.js")), "Native assets must exclude the PWA worker");
  assert(!read("dist-mobile/index.html").includes("registerSW.js"));
  for (const file of ["android/app/src/main/assets/capacitor.config.json"]) {
    const config = JSON.parse(read(file));
    assert.equal(config.appId, "io.github.zarifahmed14.alusathi");
    assert.equal(config.webDir, "dist-mobile");
    assert(!config.server?.url, "The app must use its bundled assets");
    assert(!config.server?.cleartext);
    assert(!config.server?.allowNavigation?.length);
    assert.equal(config.loggingBehavior,"none","Native logs must not expose private records or auth storage");
  }
  assert(read("android/app/src/main/AndroidManifest.xml").includes('android:allowBackup="false"'));
  assert(read("android/app/src/main/AndroidManifest.xml").includes('android:usesCleartextTraffic="false"'));
  assert.equal(JSON.parse(read("android/app/src/main/assets/capacitor.config.json")).android.webContentsDebuggingEnabled, false);

  const server = spawn(process.execPath, [
    path.join(root, "node_modules/vite/bin/vite.js"), "preview", "--outDir", "dist-mobile",
    "--host", "127.0.0.1", "--port", "4181", "--strictPort",
  ], { cwd: root, windowsHide: true, stdio: "pipe" });
  let output = "";
  server.stdout.on("data", chunk => { output += chunk; });
  server.stderr.on("data", chunk => { output += chunk; });
  let browser;
  try {
    let ready = false;
    for (let attempt = 0; attempt < 60; attempt++) {
      assert.equal(server.exitCode, null, output);
      try { ready = (await fetch("http://127.0.0.1:4181/")).ok; } catch { /* Server is starting. */ }
      if (ready) break;
      await new Promise(resolve => setTimeout(resolve, 500));
    }
    assert(ready, output);
    browser = await chromium.launch();
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    await context.addInitScript(() => {
      localStorage.setItem("alusathi-lang", "bn");
      sessionStorage.setItem("alusathi-demo", "true");
      sessionStorage.setItem("alusathi-role", "farmer");
    });
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    const errors = [];
    const remoteFonts = [];
    page.on("pageerror", error => errors.push(error.message));
    context.on("request", request => { if (/fonts\.(googleapis|gstatic)\.com/.test(request.url())) remoteFonts.push(request.url()); });
    for (const route of ["/", "/farmer#photos", "/marketplace/buyer.html"]) {
      const response = await page.goto("http://127.0.0.1:4181" + route, {waitUntil:"domcontentloaded"});
      assert.equal(response.status(), 200, route);
      await page.locator("header").first().waitFor();
      assert((await page.locator("body").innerText()).includes("আলুসাথী"), route);
    }
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto("http://127.0.0.1:4181/farmer#photos", {waitUntil:"domcontentloaded"});
      await page.locator(".farmer-bottom-tabs a").first().waitFor();
      assert.equal(await page.locator(".farmer-bottom-tabs a").count(), 5);
      const boxes = await page.locator(".farmer-bottom-tabs a").evaluateAll(nodes => nodes.map(node => { const r=node.getBoundingClientRect(); return {x:r.x,y:r.y,width:r.width,height:r.height}; }));
      assert(boxes.every(box => box.height >= 48 && box.width >= 44 && box.x >= 0 && box.x + box.width <= width + 1), JSON.stringify(boxes));
      assert.equal(new Set(boxes.map(box => Math.round(box.y))).size,1,"Five farmer tabs stay on one row");
      await page.goto("http://127.0.0.1:4181/marketplace/buyer.html", {waitUntil:"domcontentloaded"});
      await page.locator(".mobile-nav .nav-link").first().waitFor();
      assert.equal(await page.locator(".mobile-nav .nav-link").count(),4);
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `Buyer overflow at ${width}px`);
    }
    await context.setOffline(true);
    await page.evaluate(async () => {
      localStorage.setItem("alusathi-buyer-notebook-v1", JSON.stringify([{id:"offline-check",date:"2026-11-23",kind:"note",note:"Offline saved",amount:0}]));
      const { flushDeviceStorage } = await import("/mobile-runtime.js"); await flushDeviceStorage();
      localStorage.removeItem("unrelated-test-key");
      const disk = await new Promise((resolve,reject) => {
        const request = indexedDB.open("alusathi-device-records",1);
        request.onsuccess = () => { const db=request.result; const read=db.transaction("records").objectStore("records").getAll(); read.onsuccess=()=>{resolve(read.result);db.close();}; read.onerror=()=>reject(read.error); };
        request.onerror=()=>reject(request.error);
      });
      if (!disk.some(row => row.record.key === "alusathi-buyer-notebook-v1" && row.record.value?.includes("offline-check"))) throw new Error("Offline write did not reach durable storage: " + JSON.stringify(disk.map(row=>({key:row.record.key,workspace:row.workspace}))));
    });
    await context.setOffline(false);
    // Remove only the browser mirror, leaving the independently committed IndexedDB copy.
    await page.evaluate(() => { Object.defineProperty(window, "storageWasChecked", {value:true}); });
    await page.close();
    const recovery = await context.newPage();
    recovery.setDefaultTimeout(15000);
    await recovery.addInitScript(() => { if (window === window.top) Storage.prototype.removeItem.call(localStorage,"alusathi-buyer-notebook-v1"); });
    await recovery.goto("http://127.0.0.1:4181/marketplace/buyer.html", {waitUntil:"domcontentloaded"});
    await recovery.locator("header").first().waitFor();
    const recovered = await recovery.evaluate(async () => {
      await (await import("/mobile-runtime.js")).ready;
      return localStorage.getItem("alusathi-buyer-notebook-v1");
    });
    assert(recovered?.includes("offline-check"), `Durable recovery failed: ${recovered}`);
    console.log("320/390px navigation and offline record recovery passed.");
    await recovery.locator(".buyer-more summary").click();
    await recovery.locator(".buyer-more [data-device-store]").click();
    await recovery.locator("#device-records[open]").waitFor();
    assert((await recovery.locator("[data-device-state]").innerText()).length > 0);
    await recovery.evaluate(()=>localStorage.setItem("alusathi-auth-token","must-not-export"));
    const downloaded = recovery.waitForEvent("download");
    await recovery.locator("[data-export]").click();
    const backup = JSON.parse(fs.readFileSync(await (await downloaded).path(),"utf8"));
    assert(backup.records.some(row=>row.key==="alusathi-buyer-notebook-v1"));
    assert(!backup.records.some(row=>/auth|token/.test(row.key)),"Backups exclude credentials");
    await recovery.screenshot({path: path.join(require("node:os").tmpdir(), "alusathi-mobile-storage-check.png"), timeout:15000, animations:"disabled"});
    assert.deepEqual(errors, []);
    assert.deepEqual(remoteFonts, [],"Phone startup must not wait for remote fonts");
    assert.equal(context.serviceWorkers().length, 0);
    console.log("Mobile assets, native configuration, security defaults, and farmer/buyer browser smoke checks passed.");
  } finally {
    if (browser) await browser.close();
    server.kill();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
