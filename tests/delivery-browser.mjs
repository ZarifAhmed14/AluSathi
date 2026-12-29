import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch();
try {
  for (const [width, lang] of [
    [320, "bn"],
    [360, "en"],
    [390, "bn"],
    [1280, "en"],
  ]) {
    const page = await browser.newPage({
      viewport: { width, height: 850 },
      serviceWorkers: "block",
    });
    page.setDefaultTimeout(12000);
    await page.addInitScript(
      (l) => localStorage.setItem("alusathi-lang", l),
      lang
    );
    await page.route("**/api/public-listings*", (r) => r.fulfill({ json: [] }));
    await page.route("**/api/retail-potato-prices", (r) => r.abort());
    await page.goto(
      "http://127.0.0.1:4175/marketplace/buyer.html?transportLot=illustrative-lot-1&transportKg=1000#transport"
    );
    const block = page.locator("#buyer-delivery");
    await block.locator("summary").click();
    await block.locator("[name=fare]").fill("3000");
    assert.equal(await block.locator("output").innerText(), "—");
    await block.locator("[name=other]").fill("0");
    assert.equal(
      await block.locator("output").innerText(),
      lang === "bn" ? "৳২৫,০০০" : "৳25,000"
    );
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1
      )
    );
    console.log("PASS delivery", width, lang);
    await page.close();
  }
  const page = await browser.newPage({ serviceWorkers: "block" });
  page.setDefaultTimeout(10000);
  const a = "00000000-0000-4000-8000-000000000001";
  let owner = a;
  await page.route("**/api/auth/session", (r) =>
    r.fulfill({
      json: owner ? { user: { id: owner }, access_token: "synthetic" } : {},
    })
  );
  await page.route("**/api/public-listings*", (r) => r.fulfill({ json: [] }));
  await page.route("**/rest/v1/**", (r) => r.fulfill({ json: [] }));
  await page.goto("http://127.0.0.1:4175/marketplace/farmer.html#transport");
  const form = page.locator("#transport-plan");
  const set = async (name, value) =>
    form.locator("[name=" + name + "]").fill(value);
  await set("quantityKg", "1000");
  await set("priceKg", "22");
  await set("fare", "1000");
  await set("operator", "Scoped quote");
  await form.locator("[data-transport=save]").click();
  await page.locator(".transport-quote").waitFor();
  assert.ok(
    await page.evaluate(
      (id) =>
        localStorage
          .getItem("alusathi-transport-account-v2:" + id)
          ?.includes("Scoped quote"),
      a
    )
  );
  for (owner of ["00000000-0000-4000-8000-000000000002", null, a]) {
    await page.reload();
    await set("quantityKg", "1000");
    await form.locator("[name=quantityKg]").blur();
    assert.equal(
      await page.locator(".transport-quote").count(),
      owner === a ? 1 : 0
    );
  }
  console.log("PASS distinct accounts, guest and reload");
} finally {
  await browser.close();
}
