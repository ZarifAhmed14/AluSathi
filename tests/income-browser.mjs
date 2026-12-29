import assert from "node:assert/strict";
import { chromium } from "playwright";
const browser = await chromium.launch();
try {
  for (const width of [320, 360, 390, 1280]) {
    const page = await browser.newPage({ viewport: { width, height: 820 }, serviceWorkers: "block" });
    page.setDefaultTimeout(15000);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.route("**/*", (r) =>
      r.request().url().startsWith("http://127.0.0.1:4175/") ? r.continue() : r.abort()
    );
    await page.addInitScript(() => {
      sessionStorage.setItem("alusathi-demo", "true");
      sessionStorage.setItem("alusathi-role", "farmer");
      if (!localStorage.getItem("alusathi-farm-ledger-v1"))
        localStorage.setItem(
          "alusathi-farm-ledger-v1",
          JSON.stringify([
            { id: "a", type: "expense", date: "2026-01-01", amount: 160000, category: "Seed", note: "North" },
          ])
        );
    });
    await page.goto("http://127.0.0.1:4175/farmer#diary");
    const calc = page.locator(".notebook-calculator");
    const open = () => page.locator(".notebook-heading button").filter({ hasText: "হিসাব করুন" }).click();
    await open();
    await page.context().setOffline(true);
    const fields = calc.locator("input[inputmode=decimal]");
    await fields.first().fill("১০০০");
    await fields.nth(1).fill("23");
    await calc.locator("summary").click();
    await fields.nth(2).fill("1000");
    await fields.nth(4).fill("10000");
    await calc.locator("[type=checkbox]").check();
    await calc.locator("[type=submit]").click();
    await calc.getByText("৳৬,০০০", { exact: true }).waitFor();
    assert.match(await calc.innerText(), /১৬,০০০.*১,৪৪,০০০.*১৭/);
    await calc.locator(".notebook-calc-save button").first().click();
    await calc.locator(".notebook-calc-saved").waitFor();
    await calc.getByText("আবার হিসাব করুন").click();
    await fields.nth(1).fill("20");
    await fields.nth(2).fill("500");
    await calc.locator("[type=submit]").click();
    await calc.locator("summary").click();
    for (const [name, x] of Object.entries({ days: 30, storage: 1500, handling: 500, loss: 5, price: 23 }))
      await calc.locator("[name=" + name + "]").fill(String(x));
    assert.match(await calc.locator("output").innerText(), /১৯,৮৫০.*৩৫০/);
    assert.match(await calc.innerText(), /২২.৬৪/);
    assert.ok(
      await calc.evaluate(
        (el) => el.scrollWidth <= el.clientWidth + 1 && document.documentElement.scrollWidth <= innerWidth
      )
    );
    await calc.locator("output").scrollIntoViewIfNeeded();
    await page.screenshot({ path: "../AluSathi-income-evidence/storage-" + width + ".png" });
    await page.context().setOffline(false);
    await page.reload();
    await page.locator(".notebook-heading").waitFor();
    assert.ok(
      await page.evaluate(() =>
        JSON.parse(localStorage.getItem("alusathi-farm-ledger-v1")).some(
          (x) => x.result?.estimatedProfit === 6000
        )
      )
    );
    await page.goto("http://127.0.0.1:4175/selling-preparation");
    await page.locator("summary").filter({ hasText: "দর ও সংরক্ষণের হিসাব" }).click();
    for (const [name, value] of Object.entries({
      saleQuantity: 1000,
      salePrice: 20,
      saleFreight: 500,
      saleOther: 0,
    })) {
      await page.locator("[name=" + name + "]").fill(String(value));
    }
    assert.match(await page.locator(".selling-net").innerText(), /১৯,৫০০/);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert.deepEqual(errors, []);
    console.log("PASS", width);
    await page.close();
  }
} finally {
  await browser.close();
}
