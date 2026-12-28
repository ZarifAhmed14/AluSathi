import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch();
const errors = [];
const dir = "../AluSathi-payment-evidence/";
const url = "http://127.0.0.1:5189/__test";
const variety = "Diamant " + Date.now().toString().slice(-6);
const form = (p, name) => p.locator('form[data-action="' + name + '"]').first();
async function screen(p, name) {
  await p.evaluate(() => document.fonts.ready);
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), name);
  await p.screenshot({ path: dir + name + ".png", fullPage: true });
}
async function login(role, width) {
  const p = await browser.newPage({ viewport: { width, height: 820 }, hasTouch: width < 500 });
  p.on("pageerror", (e) => errors.push(e.message));
  p.setDefaultTimeout(18000);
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
async function check(p, ...strings) {
  for (const s of strings) await p.locator(".tx-receipt").filter({ hasText: s }).waitFor();
}
let b, f, a, u;
try {
  f = await login("farmer", 360);
  b = await login("buyer", 390);
  a = await login("admin", 1280);
  u = await login("other", 390);
  await f.locator(".tx-tools>details>summary").click();
  await send(f, "list", { variety, district: "রংপুর", quantity: "1000" });
  await refresh(b);
  await b.locator(".tx-tools>details>summary").click();
  await b.locator("summary").filter({ hasText: variety }).click();
  await send(b, "offer", { quantity: "600", price: "22" });
  await refresh(f);
  await send(f, "accept");
  await refresh(b);
  await send(b, "collect", { quantity: "600", rejected: "20" });
  await refresh(f);
  await send(f, "receive");
  await refresh(b);
  await check(b, "১২,৭৬০", "৫৮০");
  const pay = form(b, "pay");
  await b.route(
    "**/market_action",
    async (r) => {
      const result = await r.fetch();
      assert.ok(result.ok());
      await r.abort();
    },
    { times: 1 }
  );
  await send(b, "pay", { amount: "10000", method: "Nagad", reference: "ALUTEST" + Date.now() }, true);
  await b.locator(".tx-notice").filter({ hasText: "সংযোগ হয়নি" }).waitFor();
  assert.equal(await pay.locator("[name=amount]").inputValue(), "10000");
  await send(b, "pay");
  await f
    .locator(".tx-tools")
    .getByText(/প্রাপ্তি যাচাই করুন/)
    .first()
    .waitFor({ timeout: 30000 });
  await check(f, "১২,৭৬০");
  assert.equal(await f.locator(".tx-history .tx-line").count(), 1);
  await screen(f, "farmer-pending-360");
  await send(f, "confirm");
  await refresh(b);
  await check(b, "২,৭৬০");
  await b.reload();
  await b.locator(".tx-tools [aria-pressed]").filter({ hasText: variety }).click();
  await check(b, "২,৭৬০");
  console.log("PASS T29 T32");
  await b.locator(".tx-history>details>summary").click();
  await send(b, "open", { category: "damage", quantity: "20", reason: "২০ কেজি ক্ষতিগ্রস্ত বলে মনে হয়েছে" });
  const image = await b.locator(".tx-receipt").screenshot();
  await form(b, "attach")
    .locator("input")
    .setInputFiles({ name: "synthetic.png", mimeType: "image/png", buffer: image });
  await send(b, "attach");
  await refresh(f);
  await send(f, "reply", { reason: "বাতিল ২০ কেজি আগেই বাদ দেওয়া হয়েছে" });
  await refresh(a);
  await a.locator(".tx-tools select").first().selectOption("review");
  await a.locator("[type=search]").fill(variety);
  await a.locator(".tx-case canvas").locator("..").locator("button").click();
  await a.locator("canvas:visible").first().waitFor();
  await screen(a, "admin-review-desktop");
  await send(a, "propose", { reason: "বাতিল ওজন একবার বাদ দিন", quantity: "580" });
  await refresh(f);
  await send(f, "agree");
  await refresh(b);
  await send(b, "agree");
  await check(b, "২,৭৬০");
  await screen(b, "buyer-resolution-390");
  await refresh(f);
  const income=f.locator(".tx-receipt .income").first();
  await f.evaluate(async()=>{
    const {ledgerKey,writeNotebookExpense,notebookToday}=await import("/src/lib/notebook.ts");
    const {rpc}=await import("/src/pages/settlement.ts");
    const book=await rpc("book");
    for(const [id,amount] of [["Transport",400],["Seed",16000]]){
      writeNotebookExpense(ledgerKey(book.orders[0].seller_id),{id,type:"expense",date:notebookToday(),category:id.toLowerCase(),note:id,amount});
    }
  });
  await income.locator(":scope > summary").click();
  await income.getByText("বিক্রির খরচ মিলান").click();
  await income.locator("label").filter({hasText:"Transport"}).locator("input").check();
  await income.locator("label").filter({hasText:"সব খরচ"}).locator("input").check();
  await income.getByText("মিলিয়ে রাখুন").click();
  await income.getByText(/৯,৬০০/).waitFor();
  assert.match(await income.innerText(),/১২,৩৬০.*২,৭৬০/);
  await income.getByText("এই লটের চাষের খরচ মিলান").click();
  assert.equal(await income.locator("label").filter({hasText:"Transport"}).count(),0);
  await income.locator("[name=field]").fill("North");
  await income.locator("[name=cycle]").fill(variety);
  await income.locator("[name=harvest]").fill("1000");
  await income.locator("label").filter({hasText:"Seed"}).locator("input").check();
  await income.getByText("মিলিয়ে রাখুন").click();
  await income.getByText(/৩,০৮০/).waitFor();
  await screen(f,"income-360");
  await f.reload();
  await income.locator(":scope > summary").click();
  await income.getByText(/৩,০৮০/).waitFor();
  await f.evaluate(async()=>{
    const {ledgerKey,writeNotebookExpense,notebookToday}=await import("/src/lib/notebook.ts");
    const {rpc}=await import("/src/pages/settlement.ts");
    const book=await rpc("book");
    writeNotebookExpense(ledgerKey(book.orders[0].seller_id),{type:"expense",date:notebookToday(),id:"Seed",note:"Seed",category:"seed",amount:15000});
  });
  await income.getByText(/৩,৬৬০/).waitFor();
  assert.equal(await b.locator(".tx-receipt .income").count(),0);
  await income.locator(":scope > summary").click();
  await send(b, "pay", { amount: "2760" });
  await refresh(f);
  await send(f, "confirm");
  await send(f, "complete");
  await form(f, "restock").locator("[name=inspected]").check();
  await send(f, "restock", { quantity: "5" });
  await f.locator(".tx-stock").getByText(/মজুতে ফিরেছে ৫.*১৫/).waitFor();
  await check(f, "১২,৭৬০");
  await screen(f, "restock-360");
  await send(f, "review", { rating: "4", reason: "সময়মতো নিয়েছেন" });
  await refresh(b);
  await send(b, "review", { rating: "5" });
  await check(b, "সম্পন্ন", "১২,৭৬০");
  assert.equal(await b.locator(".tx-history .tx-line").count(), 2);
  await refresh(u);
  assert.equal(await u.locator("article").count(), 0);
  await b.emulateMedia({ media: "print" });
  await b.pdf({ path: dir + "receipt.pdf", format: "A4" });
  assert.equal(await b.locator(".tx-history").isVisible(), true);
  await b.emulateMedia({ media: "screen" });
  await b.locator(".tx header button").click();
  await check(b, "completed");
  await screen(b, "receipt-en");
  assert.deepEqual(errors, []);
  console.log("PASS T16 T18 T19 T20 T25 T30 T31 T33 T34 T35 synthetic accounts, no AI");
} catch (e) {
  console.log(errors, e.message.slice(0, 650));
  for (const p of browser.contexts().flatMap((c) => c.pages()))
    console.log(
      p.url(),
      (
        await p
          .locator("body")
          .innerText()
          .catch(() => "")
      ).slice(0, 230)
    );
  process.exitCode = 1;
} finally {
  await browser.close();
}
