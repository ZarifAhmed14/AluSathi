import { chromium } from "playwright";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { report } from "../scripts/commercial.mjs";
const read = (p) => JSON.parse(readFileSync(p, "utf8"));
const { records } = read("public/evidence.json");
const base = "http://127.0.0.1:4175";
const model = report();
const browser = await chromium.launch();
const fmt = (n) => n.toLocaleString("en-US", { maximumFractionDigits: 2 });
try {
  for (const [width, height] of [
    [320, 568],
    [360, 800],
    [390, 844],
    [768, 1024],
    [1440, 900],
  ]) {
    const p = await browser.newPage({
      viewport: { width, height },
      serviceWorkers: "block",
      reducedMotion: "reduce",
    });
    p.setDefaultTimeout(8000);
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    p.on("request", (r) => {
      // Shared app bootstrap reads the session even on public pages.
      if (
        r.url() === base + "/api/auth/session" &&
        r.method() === "POST" &&
        r.postData() === "{}"
      )
        return;
      if (
        r.method() !== "GET" ||
        r.url().includes("/api/") ||
        !r.url().startsWith(base)
      )
        errors.push(r.url().split("?")[0]);
    });
    const click = async (target) => {
      await target.focus();
      await p.keyboard.press("Enter");
    };
    const check = async () => {
      await p.locator(".ev h1").waitFor();
      assert.ok(
        await p.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth
        ),
        p.url() + width
      );
      assert.deepEqual(errors, []);
    };
    await p.goto(base);
    await click(p.locator('footer a[href="/evidence"]'));
    await check();
    for (const lang of ["bn", "en"]) {
      if (lang === "en") await click(p.locator(".ev header button"));
      for (const r of records) {
        const path = "/" + r.id;
        assert.ok(
          read("vercel.json").rewrites.some(
            (w) => w.source === path && w.destination === "/index.html"
          )
        );
        if (width <= 800) await p.locator(".ev nav select").selectOption(r.id);
        else await click(p.locator('.ev nav a[href="' + path + '"]'));
        await p.waitForURL(base + path);
        await check();
        await p.goto(base + path);
        await p.reload();
        await p.locator('.ev[lang="' + lang + '"] h1').waitFor();
        const article = p.locator(".ev article");
        if (r.id === "business") {
          const controls = article.locator("select");
          for (const [i, c] of Object.values(model.scenarios).entries()) {
            await controls.first().selectOption(String(i));
            for (const j of [0, 2, 4]) {
              await controls.last().selectOption(String(j));
              const text = await article.innerText();
              for (const key of ["profit", "costs", "revenue", "funding"])
                assert.ok(text.includes(fmt(c.years[j][key])), key);
              assert.ok(text.includes(fmt(model.downside.combined[j].profit)));
            }
          }
          for (let k = 0; k < 5; k++) {
            await controls.nth(1).selectOption(String(k));
            assert.equal(
              await article.locator("table").first().locator("tr").count(),
              5
            );
          }
          for (const summary of await article.locator("summary").all())
            await click(summary);
        }
        if (r.id === "evidence") {
          for (const n of ["20,000", "19,000", "22,000"])
            assert.ok(
              (await article.locator(".ev-row b").allTextContents()).includes(
                "৳" + n
              )
            );
          const cost = article.locator("input").nth(1);
          await cost.fill("0");
          assert.match(
            await article.getByRole("status").innerText(),
            /Dhaka|ঢাকা/
          );
          await cost.fill("");
          assert.match(
            await article.getByRole("status").innerText(),
            /Enter|খরচ/
          );
          await click(article.locator("button"));
          assert.equal(await cost.inputValue(), "5000");
        }
        if (r.id === "demo") {
          const buttons = article.locator("button");
          const initial = await article.locator("h2").first().innerText();
          for (let i = 0; i < 9; i++) await click(buttons.first());
          for (const n of ["12,760", "2,760", "9,600", "12,360"])
            assert.ok((await article.innerText()).includes(n));
          await click(buttons.first());
          await click(buttons.first());
          assert.equal(
            await article.locator("h2").first().innerText(),
            initial
          );
          await click(buttons.first());
          await click(buttons.last());
          assert.equal(
            await article.locator("h2").first().innerText(),
            initial
          );
        }
        if (["evaluation", "impact"].includes(r.id))
          assert.match(await article.innerText(), /pending|বাকি/i);
        await check();
        for (const href of await article
          .locator("a")
          .evaluateAll((links) => links.map((a) => a.href))) {
          if (href.startsWith("https://github.com/"))
            assert.ok(readFileSync(href.split("/").slice(7).join("/")).length);
        }
        if (
          [320, 1440].includes(width) &&
          ["business", "evidence"].includes(r.id)
        )
          await p.screenshot({
            fullPage: true,
            path: join(tmpdir(), "alu-" + r.id + lang + width + ".png"),
          });
      }
      console.log(width, lang, "pass");
    }
    await click(p.locator(".ev header a"));
    await p.waitForURL(base + "/");
    await p.close();
  }
} finally {
  await browser.close();
}
