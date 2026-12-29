import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch();
const errors = [];
const dir = "../AluSathi-coordination-evidence/";
const url = "http://127.0.0.1:5189/__test";

const form = (p, name) => p.locator('form[data-action="' + name + '"]').first();
async function screen(p, name) {
  await p.evaluate(() => document.fonts.ready);
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), name);
  await p.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
  await p.screenshot({ path: dir + name + ".png", fullPage: true });
}
async function login(role, width) {
  const context = await browser.newContext({ viewport: { width, height: 820 }, hasTouch: width < 500 });
  const p = await context.newPage();
  p.on("response", (r) => {
    if (r.status() >= 400 && /market_|public-listings/.test(r.url())) console.log(r.status(), r.url());
  });
  p.on("pageerror", (e) => errors.push(e.message));
  p.setDefaultTimeout(26000);
  await p.goto(url);
  await p.getByText(role, { exact: true }).click();
  await p.locator(".tx-tools").waitFor();
  return p;
}
async function refresh(p) {
  const response = p.waitForResponse(/market_book$/);
  await p.locator(".tx-notice button").click();
  await (await response).finished();
  await p.waitForTimeout(150);
}
async function send(p, name, fields = {}, bad = false) {
  const f = name === "offer" ? p.locator("details[open] > form[data-action=offer]").first() : form(p, name);
  for (const [k, v] of Object.entries(fields)) {
    const input = f.locator('[name="' + k + '"]');
    if (["method", "category", "rating"].includes(k)) await input.selectOption(v);
    else await input.fill(v);
  }
  await f.locator("button").click();
  if (bad) return;
  await p.locator(".tx-notice").filter({ hasText: "সংরক্ষিত" }).waitFor({ state: "attached", timeout: 6000 });
  await p.locator(".tx-notice button:enabled").waitFor();
  console.log("OK", name);
}
const base = new URL(url).origin;
const field = (p, name) => p.locator('[name="' + name + '"]');
const click = (p, key) =>
  p
    .locator('[data-do="' + key + '"]')
    .first()
    .click();
const open = async (p, selector) => {
  const box = p.locator(selector);
  if (!(await box.evaluate((e) => e.open))) await box.locator("summary").first().click();
};
const fill = async (component, values) => {
  for (const [k, v] of Object.entries(values)) {
    const c = field(component, k);
    if (["transport", "timing", "method"].includes(k)) await c.selectOption(v);
    else await c.fill(v);
  }
};
try {
  const f = await login("farmer", 360),
    b = await login("buyer", 390);
  const date = new Date(Date.now() + 86400000 + 21600000).toISOString().slice(0, 10);
  await b.locator(".coord summary").first().click();
  const req = b.locator("[data-coord=request]");
  await fill(req, { name: "রহিম ট্রেডার্স", district: "Bogura", variety: "Diamant", quantity: "৬০০", date });
  await field(req, "consent").check();
  await req.locator("button").click();
  await b.locator("[data-do=optout]").first().waitFor();
  await f.goto(base + "/farmer#market");
  await field(f, "coordinate").waitFor();
  await f.evaluate(() => {
    window.counts = [];
    for (const k of ["click", "change", "submit"])
      document.addEventListener(
        k,
        (e) =>
          counts.push([
            k,
            e.target.closest("button,summary,input,select,form")?.getAttribute("name") ||
              e.target.closest("form")?.dataset.action ||
              e.target.innerText?.slice(0, 16),
          ]),
        true
      );
  });
  await f.locator(".fm-form .buyer-progress summary").first().click();
  await f.locator(".fm-form textarea").first().fill("Bogura 1 tonne Diamant at 22 taka per kg next week");
  await f.locator(".fm-form .buyer-progress button").first().click();
  await field(f, "pickupDays").selectOption("0");
  await f.locator(".fm-provided-photos button").first().click();
  await field(f, "coordinate").check();
  await f.locator(".coord-pref summary").click();
  await field(f, "partial").check();
  await screen(f, "01-consent");
  await f.locator(".fm-form [type=submit]").click();
  await f.locator(".fm-success").waitFor();
  console.log("published", await f.evaluate(() => counts));
  const id = await f.evaluate(
    () => JSON.parse(localStorage.getItem("alusathi-marketplace-pilot-v1")).listings[0].id
  );
  const dialog = b.locator(".coord-card").first();
  const bid = dialog.locator("form[data-coord=reply]");
  await field(bid, "text").fill("500 ba 600 kg 20 taka/kg");
  assert.equal(await field(bid, "quantity").inputValue(), "");
  await field(bid, "text").fill("৬০০ কেজি ২০ টাকা/কেজি");
  assert.equal(await field(bid, "price").inputValue(), "20");
  await bid.locator("[data-help]").click();
  await bid.locator("output").filter({ hasText: "পরিমাণ, দাম" }).waitFor();
  await field(bid, "text").fill("৬০০ keji 20 taka/kg");
  assert.equal(await field(bid, "quantity").inputValue(), "600");
  await bid.locator("[type=submit]").click();
  await b.locator("[data-state=counter]").waitFor();
  await screen(b, "02-counter");
  await field(bid, "price").fill("২২");
  await open(b, ".coord-card:first-of-type form details");
  await field(bid, "transport").selectOption("buyer");
  await bid.locator("[type=submit]").click();
  await b.locator("[data-state=clarify]").waitFor();
  assert.equal(await field(bid, "price").inputValue(), "22");
  await fill(bid, {
    date,
    time: "15:00",
    method: "cash",
    timing: "pickup",
    fee: "0",
    loading: "0",
    other: "0",
    quality: "শুকনো ও পরিষ্কার",
  });
  await field(bid, "confirm").check();
  await screen(b, "03-clarification");
  await bid.locator("[type=submit]").click();
  await f.locator("[data-do=approve]").waitFor();
  assert.ok((await f.locator(".coord").innerText()).includes("১৩,২০০"));
  await screen(f, "04-approval");
  const panel=f.locator(".coord-card .income").first();
  await panel.locator("summary").click();
  await panel.getByText("স্থানীয় ক্রেতার দর",{exact:true}).click();
  await fill(panel,{source:"Synthetic local quote",price:"20",cost:"0"});
  await panel.locator("input[type=checkbox]").check();
  await panel.getByText("মিলিয়ে রাখুন").click();
  await panel.getByText(/১,২০০.*১০%/).waitFor();
  await panel.locator("summary").click();
  const evidence=f.locator(".offer-evidence").first();
  await evidence.locator(":scope > summary").click();
  await evidence.getByText("অন্য গাড়ির দর যাচাই").click();
  await fill(evidence,{provider:"Local truck",destination:"Dhaka",capacity:"1000",fare:"1000",expiry:date});
  await evidence.getByText("ভাড়া রাখুন",{exact:true}).click();
  await evidence.getByText("হিসাব দেখুন",{exact:true}).click();
  await evidence.getByText(/সম্ভাব্য প্রাপ্তি.*১৩,২০০/).waitFor();
  await fill(evidence,{source:"Test market",market:"Bogura",day:new Date(Date.now()+21600000).toISOString().slice(0,10),low:"২০",high:"২২"});
  await evidence.locator("input[type=checkbox]").check();
  await evidence.getByText("দর রাখুন",{exact:true}).click();
  await evidence.getByText(/Test market.*২০.*২২/).waitFor();
  await fill(evidence,{source:"Test market",market:"Bogura",day:new Date(Date.now()+21600000).toISOString().slice(0,10),low:"20",high:"22"});
  await evidence.locator("input[type=checkbox]").check();
  await evidence.getByText("দর রাখুন",{exact:true}).click();
  await evidence.getByText(/আগেই রাখা/).waitFor();
  assert.equal(await evidence.getByText(/Test market.*২০.*২২/).count(),1);
  await screen(f,"04-evidence");
  for(const width of [320,390,1280,360]){
    await f.setViewportSize({width,height:820});
    assert.ok(await f.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  }
  await f.evaluate(async()=>{await (await import("/src/mobile/runtime.ts")).syncRecords(true)});
  const repeat=await login("farmer",390);
  repeat.setDefaultTimeout(20000);
  await repeat.goto(f.url());
  const saved=repeat.locator(".offer-evidence").first();
  await saved.locator(":scope > summary").click();
  await saved.getByText(/Test market.*২০.*২২/).waitFor();
  await saved.getByText(/Local truck/).waitFor();
  await repeat.close();
  await evidence.locator(":scope > summary").click();
  const before = await f.evaluate(() => counts.length);
  await click(f, "approve");
  await f.locator("[data-state=agreed]").waitFor();
  await screen(f, "05-agreed");
  const available = async () =>
    (await (await f.request.get(base + "/api/public-listings/" + id)).json()).quantityKg;
  assert.equal(await available(), 400);
  await refresh(b);
  await send(b, "collect", { quantity: "600", rejected: "0" });
  await click(f, "receive");
  await f.locator("[data-do=receive]").waitFor({ state: "detached" });
  await refresh(b);
  await send(b, "pay", { amount: "13200" });
  await f.locator("[data-do=confirm]").waitFor();
  await screen(f, "06-payment");
  await click(f, "confirm");
  await f.locator(".coord").getByText("আপনার আলু বিক্রি সম্পন্ন হয়েছে।").waitFor();
  assert.equal(await available(), 400);
  await screen(f, "07-completed");
  console.log("post-publication", await f.evaluate((i) => counts.slice(i), before));
  const second = await login("farmer",360);
  const unavailable = r=>r.fulfill({status:503,json:{}});
  await second.route("**/market_my_listings", unavailable);
  for (const page of [f,second]){
    await page.goto(base+"/farmer#my-listings");
    if (page === second) {
      const alert = page.locator(".farmer-market-page > [role=alert]");
      await alert.waitFor();
      await second.unroute("**/market_my_listings", unavailable);
      await alert.locator("button").click();
      await alert.waitFor({state:"detached"});
    }
    const row=page.locator(".farmer-market-page article.fm-form");
    await row.getByText(/৪০০ কেজি/).waitFor();
    assert.equal(await row.count(),1);
    assert.doesNotMatch(await row.innerText(),/১,০০০/);
    assert.equal(await row.getByText("এডিট করুন").count(),0);
    await page.goto(base+"/farmer#profile");
    await page.locator('button[aria-pressed]').filter({hasText:"আমার তালিকা"}).first().click();
    await page.locator(".profile-lot").getByText(/৪০০ কেজি/).waitFor();
    await page.locator(".profile-lot img").evaluate(img=>img.decode());
  }
  await screen(second,"11-other-browser");
  await second.route("**/market_coordination",unavailable);
  await second.goto(base+"/farmer#today");
  await second.locator(".coord [role=alert]").waitFor();
  await screen(second,"12-offline");
  await second.unroute("**/market_coordination",unavailable);
  await second.locator(".coord [role=alert] button").click();
  await second.locator(".coord [role=alert]").waitFor({state:"detached"});
  await second.locator(".coord-summary summary").first().click();
  await second.locator(".coord").getByText(/৪০০ kg/).waitFor();
  await second.route("**/market_coordination",unavailable);
  await second.evaluate(()=>window.dispatchEvent(new Event("focus")));
  await second.locator(".coord [role=alert]").waitFor();
  assert.match(await second.locator(".coord").innerText(),/৪০০ kg/);
  await second.unroute("**/market_coordination",unavailable);
  await second.evaluate(()=>window.dispatchEvent(new Event("online")));
  await second.locator(".coord [role=alert]").waitFor({state:"detached"});
  await second.close();
  await f.goto(base+"/farmer#market");
  console.log("PASS same stock on both browsers and profile, outage, cached view, retry and online recovery");
  const a = await login("admin", 1280);
  await a.locator(".coord summary").click();
  await a
    .locator(".coord")
    .getByText(/বিক্রি সম্পন্ন/)
    .first()
    .waitFor();
  assert.ok(!(await a.locator(".coord").innerText()).includes("রহিম"));
  await screen(a, "08-audit");
  assert.deepEqual(errors, []);
  console.log("PASS 1000 → 600 × 22 → 13200 confirmed, 400 available");
  // One price advantage disappears after expenses. Keep the seller away during negotiation.
  await click(b, "optout");
  await b.locator("[data-do=optout]").waitFor({ state: "detached" });
  const people = [b, await login("other", 390), await login("third", 390)];
  for (const [i, person] of people.entries()) {
    await person.locator(".coord summary").first().click();
    const request = person.locator("[data-coord=request]");
    await fill(request, {
      name: ["Buyer A", "Buyer B", "Buyer C"][i],
      district: "Bogura",
      variety: "Diamant",
      quantity: "1000",
      date,
    });
    await field(request, "consent").check();
    await request.locator("button").click();
    await person.locator("[data-do=optout]").waitFor();
  }
  await field(f,"coordinate").waitFor();
  await f.locator(".fm-form .buyer-progress summary").first().click();
  await f.locator(".fm-form textarea").first().fill("Bogura 1 tonne Diamant at 22 taka per kg");
  await f.locator(".fm-form .buyer-progress button").first().click();
  await field(f, "pickupDays").selectOption("0");
  await f.locator(".fm-provided-photos button").first().click();
  await field(f, "coordinate").check();
  await f.locator(".coord-pref summary").click();
  await field(f, "flexible").check();
  await field(f, "minimum").fill("17");
  await field(f, "maxCosts").fill("5000");
  await f.locator(".fm-form [type=submit]").click();
  await f.locator(".fm-success").waitFor();
  await f.goto("about:blank");
  for (const [i, person] of people.entries()) {
    const offer = person.locator("form[data-coord=reply]");
    await offer.waitFor();
    await field(offer, "text").fill("1000 kg " + [24, 22, 23][i] + " taka/kg");
    assert.equal(await field(offer, "quantity").inputValue(), "1000");
    await offer.locator("summary").click();
    await fill(offer, {
      transport: i === 1 ? "buyer" : "farmer",
      date,
      time: "15:00",
      method: "cash",
      timing: "pickup",
      fee: ["5000", "0", "2000"][i],
      loading: "0",
      other: "0",
      quality: "Standard",
    });
    await field(offer, "confirm").check();
    await field(offer, "quality").fill("Clean");
    assert.equal(await field(offer, "confirm").isChecked(), false);
    await field(offer, "confirm").check();
    await offer.locator("[type=submit]").click();
    await person.locator("[data-state=ready]").waitFor();
  }
  await f.goto(base + "/farmer#today");
  await f.locator(".coord-summary > summary").waitFor();
  await f.evaluate(()=>document.fonts.ready);
  const position=await f.locator(".farmer-today h1").boundingBox();
  console.log("Today heading at",position.y);
  assert.ok(position.y < 600);
  await f.screenshot({path:dir+"10-today.png"});
  await f.locator(".coord-summary > summary").click();
  const best = f.locator(".coord-card[data-state=ready]").first();
  await best.waitFor();
  assert.match(await best.innerText(), /Buyer B/);
  assert.match(await best.innerText(), /২২,০০০/);
  await f
    .getByText(/দাম কিছুটা কম/)
    .first()
    .waitFor();
  await f
    .locator(".coord summary")
    .filter({ hasText: /অন্য প্রস্তাব/ })
    .click();
  assert.equal(await f.locator(".coord-card[data-state=ready]:visible").count(), 3);
  await f.locator("summary").filter({hasText:/কেন এই প্রস্তাব/}).click();
  await f.getByText(/পার্থক্য.*৩,০০০/).first().waitFor();
  await screen(f, "09-ranking");
  const shared=f.locator(".coord-card[data-state=ready]:visible").filter({hasText:"Buyer A"}).locator(".offer-evidence");
  await shared.locator(":scope > summary").click();
  await shared.getByText("অন্য গাড়ির দর যাচাই").click();
  await fill(shared,{provider:"Test carrier",destination:"Dhaka",capacity:"১০০০০১",fare:"৬০০০",partner:"২০০০"});
  await shared.getByText("ভাড়া রাখুন",{exact:true}).click();
  await shared.locator('[role=alert]').waitFor();
  await field(shared,"capacity").fill("৩০০০");
  await shared.getByText("ভাড়া রাখুন",{exact:true}).click();
  await shared.getByText("হিসাব দেখুন",{exact:true}).click();
  await shared.getByText(/সম্ভাব্য প্রাপ্তি.*২২,০০০.*২,০০০/).waitFor();
  assert.match(await best.innerText(),/Buyer B/);
  await click(best, "better");
  await people[1].locator("[data-state=better]").waitFor();
  await f
    .locator(".coord summary")
    .filter({ hasText: /সীমা ও অনুমতি/ })
    .first()
    .click();
  await click(f, "revoke");
  await people[1].locator("[data-state=better]").waitFor({ state: "detached" });
  await f.locator("[data-do=approve]").first().waitFor({ state: "detached" });
  assert.deepEqual(errors, []);
  console.log(
    "PASS three quotes with farmer away, consent reset on edit, ranked B first, better price and revocation"
  );
} catch (e) {
  for (const c of browser.contexts())
    for (const p of c.pages())
      console.log(p.url(), (await p.locator(".coord,.fm-error").allInnerTexts()).join(" ").slice(0, 550));
  console.error(errors);
  throw e;
} finally {
  await browser.close();
}
