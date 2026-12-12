const { chromium } = require("playwright");
const assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({ headless: true, channel: process.env.PLAYWRIGHT_CHANNEL || undefined });
  try {
    for (const width of [1280, 390]) {
      const page = await browser.newPage({
        viewport: { width, height: 850 },
        timezoneId: "Asia/Dhaka",
      });
      page.setDefaultTimeout(7000);
      page.on("pageerror", (e) => console.log(e.message));
      const date = (n) =>
        new Date(Date.now() + 6 * 3600000 + n * 86400000)
          .toISOString()
          .slice(0, 10);
      await page.addInitScript(({day,lang}) => {
        localStorage.setItem("alusathi-lang", lang);
        localStorage.setItem("alusathi-planting-date", day);
        sessionStorage.setItem("alusathi-demo", "true");
        sessionStorage.setItem("alusathi-role", "farmer");
      }, {day:date(-10),lang:width===390?"bn":"en"});
      await page.route("**/*", (r) =>
        r.request().url().startsWith("http://127.0.0.1:5189/")
          ? r.continue()
          : r.abort(),
      );
      await page.route("**/api/auth/session", (r) =>
        r.fulfill({ json: { user: { id: "11111111-1111-4111-8111-111111111111" }, access_token: "fixture" } }),
      );
      const shared = {
        business: "Test Buyer",
        variety: "Diamond",
        district: "Rangpur",
        received_at: new Date().toISOString(),
        thread: "abc123",
      };
      const rows = [
        {
          ...shared,
          seq: 1,
          direction: "outbound",
          body: "How many kilos would you like?",
        },
      ];
      await page.route("**/rpc/agent03_farmer_messages*", (r) =>
        r.fulfill({
          headers: { "access-control-allow-origin": "*" },
          json: rows.slice(0, r.request().postDataJSON().p_limit),
        }),
      );
      await page.goto("http://127.0.0.1:5189/farmer#season");
      try {
        const bar = page.locator(".farmer-updates");
        await bar.locator("input").fill(date(2));
        await bar.getByText(/Fertilizer due in 2 days|২ দিন পর আপনার সার দেওয়ার সময়/).waitFor();
        await bar.getByText(/Agent messaged Test Buyer|এজেন্ট বার্তা পাঠিয়েছে · Test Buyer/).click();
        await bar.getByText(/How many kilos/).waitFor();
        assert(page.url().endsWith("#profile-messages"));
        const homeCheck = page.waitForResponse(
          (r) =>
            r.url().includes("agent03_farmer_messages?select=") &&
            r.url().includes("business"),
        );
        await page.evaluate(() => (location.hash = "today"));
        await (await homeCheck).finished();
        await bar.locator("#profile-messages").waitFor({ state: "detached" });
        rows.unshift({
          ...shared,
          seq: 2,
          direction: "inbound",
          body: "500 kg please",
        });
        await page.waitForFunction(
          () => {
            document.dispatchEvent(new Event("visibilitychange"));
            return document.querySelector(".unread") !== null;
          },
          null,
          { polling: 500 },
        );
        await bar.getByText(/Reply from Test Buyer|নতুন উত্তর · Test Buyer/).click();
        await bar.getByText("500 kg please").waitFor();
        assert.equal(await bar.locator(".unread").count(), 0);
        assert(await bar.evaluate((el) => el.scrollWidth <= innerWidth));
        console.log("Inbox and season passed", width);
      } catch (e) {
        console.log(
          page.url(),
          (await page.locator("body").innerText()).slice(0, 450),
        );
        throw e;
      }
      await page.close();
    }
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
