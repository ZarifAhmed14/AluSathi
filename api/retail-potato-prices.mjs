import { observation } from "../public/marketplace/observations.mjs";
import { potatoProducts } from "../public/marketplace/potato-products.mjs";

const readablePrice = (html, product) => {
  if (product.shop === "Chaldal") {
    const offer =
      html.match(/itemprop="offers"[^>]*>([\s\S]{0,4000})/i)?.[1] ?? "";
    if (
      !/itemprop="availability"[^>]+\/InStock"/i.test(offer) ||
      !/itemprop="priceCurrency" content="BDT"/i.test(offer)
    )
      return null;
    return (
      Number(offer.match(/itemprop="price" content="(\d+(?:\.\d+)?)"/i)?.[1]) ||
      null
    );
  }
  const text = html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ");
  const match = product.name.exec(text);
  if (!match) return null;
  return (
    Number(
      text
        .slice(
          match.index + match[0].length,
          match.index + match[0].length + 70
        )
        .match(/^\s*৳\s*(\d+(?:\.\d+)?)\s*Add(?: To Cart)?\b/i)?.[1]
    ) || null
  );
};

let cached;
let pending;
const last = new Map();
async function read(url) {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const catalogue = url.startsWith("https://agorasuperstores.com/");
      const signal = AbortSignal.timeout(catalogue ? 12500 : 5000);
      let r = await fetch(url, {
        signal,
        redirect: url.startsWith("https://food.pathao.com/") ? "manual" : "error",
      });
      // Accept only the public menu's own same-path guest redirect.
      if (
        url.startsWith("https://food.pathao.com/") &&
        r.status === 302 &&
        r.headers.get("location") ===
          new URL(url).pathname + "?_guestTokenRedirected=true"
      ) {
        await r.body?.cancel();
        r = await fetch(url + "?_guestTokenRedirected=true", {
          signal,
          redirect: "error",
        });
      }
      if (!r.ok) {
        await r.body?.cancel();
        if (r.status === 429 || r.status >= 500) continue;
        break;
      }
      const chunks = [];
      const targets = catalogue
        ? potatoProducts.filter((p) => p.url === url)
        : [];
      const found = new Map();
      const decoder = new TextDecoder();
      let tail = "";
      let size = 0;
      for await (const chunk of r.body) {
        size += chunk.length;
        if (size > (catalogue ? 12000000 : 3000000)) return "";
        if (catalogue) {
          tail += decoder.decode(chunk, { stream: true });
          for (const product of targets) {
            if (found.has(product.id)) continue;
            const match = product.name.exec(tail);
            if (!match) continue;
            const section = tail.slice(match.index, match.index + 1500);
            const price = readablePrice(section, product);
            if (price) found.set(product.id, price);
          }
          if (found.size === targets.length) break;
          tail = tail.slice(-1500);
          continue;
        }
        chunks.push(chunk);
      }
      if (catalogue) return found;
      return Buffer.concat(chunks).toString("utf8");
    } catch {
      /* one transient retry */
    }
  }
  return "";
}
async function collect() {
  const urls = [...new Set(potatoProducts.map((p) => p.url))];
  const pages = new Map(
    await Promise.all(urls.map(async (url) => [url, await read(url)]))
  );
  const checkedAt = new Date().toISOString();
  const prices = {},
    observations = {};
  for (const p of potatoProducts) {
    const page = pages.get(p.url);
    const price = page instanceof Map ? page.get(p.id) : readablePrice(page, p);
    const row = observation({
      id: p.id + "@" + checkedAt,
      sourceId: p.id,
      sourceName: p.shop,
      sourceUrl: p.url,
      marketName: p.shop,
      district: null,
      crop: "potato",
      variety: null,
      grade: null,
      category: "retail",
      originalUnit: "pack",
      basis: p.kg + " kg listing",
      conversionKg: p.kg,
      originalMinPrice: price,
      originalMaxPrice: price,
      observedAt: checkedAt,
      publishedAt: null,
      retrievedAt: checkedAt,
      verificationStatus: "listed",
      limitations:
        "Store snapshot only. Delivery area and publication time unknown.",
    });
    if (row) last.set(p.id, row);
    observations[p.id] =
      row ||
      (last.has(p.id)
        ? observation({ ...last.get(p.id), failed: true })
        : { freshnessStatus: "unavailable" });
    prices[p.id] = row?.minPricePerKg ?? null;
  }
  const missing = Object.keys(prices).filter(id => prices[id] == null);
  if (missing.length) console.warn(JSON.stringify({ operation: "market.unavailable", timestamp: checkedAt, missing }));
  return { checkedAt, prices, observations };
}

export default async function handler(request, response) {
  if (request.method !== "GET") {
    response.statusCode = 405;
    response.end();
    return;
  }
  const maxAge =
    cached && Object.values(cached.prices).every((price) => price !== null)
      ? 600000
      : 60000;
  if (!cached || Date.now() - Date.parse(cached.checkedAt) > maxAge) {
    pending ??= collect()
      .then((result) => {
        cached = result;
      })
      .finally(() => {
        pending = undefined;
      });
    await pending;
  }
  response.setHeader("Content-Type", "application/json; charset=utf-8");
  response.setHeader("Cache-Control", "no-store");
  response.end(JSON.stringify(cached));
}
