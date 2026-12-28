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
      const r = await fetch(url, {
        signal: AbortSignal.timeout(5000),
        redirect: "error",
      });
      if (!r.ok) {
        await r.body?.cancel();
        if (r.status === 429 || r.status >= 500) continue;
        break;
      }
      const chunks = [];
      let size = 0;
      for await (const chunk of r.body) {
        size += chunk.length;
        if (size > 3000000) return "";
        chunks.push(chunk);
      }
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
    const price = readablePrice(pages.get(p.url), p);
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
