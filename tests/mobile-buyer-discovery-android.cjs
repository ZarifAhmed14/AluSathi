const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { _android } = require('playwright');
const adb=process.env.ADB || 'D:/Android/sdk/platform-tools/adb.exe';
const serial=process.env.ANDROID_SERIAL || 'emulator-5554';
const app='io.github.zarifahmed14.alusathi';
const shell=command=>execFileSync(adb,['-s',serial,'shell',command],{encoding:'utf8',windowsHide:true});

(async()=>{
  const device=(await _android.devices()).find(device=>device.serial()===serial);
  assert(device,'Start the Android emulator and install the updated APK first');
  let page, previous;
  try {
    for(let attempt=0;attempt<40;attempt++) {
      const view=(await device.webViews()).find(view=>view.pkg()===app);
      if(view) { page=await view.page(); break; }
      await new Promise(resolve=>setTimeout(resolve,500));
    }
    assert(page,'AluSathi WebView did not start'); page.setDefaultTimeout(15000);
    await page.goto('https://localhost/farmer#market',{waitUntil:'domcontentloaded'});
    const farmer=page.getByRole('button',{name:/কৃষক হিসেবে ঢুকুন|Enter as farmer/i});
    await Promise.race([page.locator('.fm-form').waitFor(),farmer.waitFor()]);
    if(await farmer.isVisible()) await farmer.click();
    await page.locator('.fm-form').waitFor();
    await page.goto('https://localhost/farmer',{waitUntil:'domcontentloaded'});
    await page.locator('.farmer-more summary').click();
    await page.locator('.farmer-more a[href="/farmer#market"]').click();
    await page.locator('.fm-form').waitFor();
    const quantity=page.locator('.fm-form [name=quantityKg]'); previous=await quantity.inputValue();
    await quantity.fill('275');
    await page.locator('.external-buyers summary').click();
    await page.locator('.whatsapp-buyer-groups').waitFor();
    assert.equal(await page.locator('.external-buyers a').count(),6);
    assert.equal(await page.locator('.fm-success').count(),0);
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    await page.screenshot({path:'.local-data/mobile-buyer-discovery-android.png'});
    const opening=page.locator('.external-buyers a').first().click({noWaitAfter:true}).then(()=>null,error=>error);
    let activity='';
    for(let attempt=0;attempt<20;attempt++) {
      activity=shell('dumpsys activity activities').split('\n').filter(line=>/topResumedActivity|mResumedActivity/.test(line)).join('\n');
      if(/com.android.chrome|ResolverActivity|facebook/.test(activity)) break;
      await new Promise(resolve=>setTimeout(resolve,300));
    }
    assert(/com.android.chrome|ResolverActivity|facebook/.test(activity),'Facebook link must launch an external activity: '+activity);
    shell(`am start -n ${app}/.MainActivity`);
    const openError=await opening; if(openError) throw openError;
    assert(page.url().startsWith('https://localhost/'),'External page must not replace the app WebView');
    // Reset Playwright's cancelled external-navigation wait and verify native draft recovery.
    await page.goto('https://localhost/farmer#market',{waitUntil:'domcontentloaded'});
    await page.locator('.fm-form').waitFor();
    assert.equal(await quantity.inputValue(),'275');
    await quantity.fill(previous); previous=undefined;
    console.log('PASS: Android API35 buyer discovery before publishing, external Facebook activity, app WebView isolation and draft retention. No group joined.');
  } catch(error) { console.error('Native buyer discovery check:',error); throw error; } finally {
    if(page && previous!==undefined) await page.locator('.fm-form [name=quantityKg]').fill(previous).catch(()=>{});
    await Promise.race([device.close(),new Promise(resolve=>setTimeout(resolve,5000))]);
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
