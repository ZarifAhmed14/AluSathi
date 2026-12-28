import { potatoProducts } from "./potato-products.mjs";

const types = [
  ["regular", "সাদা / সাধারণ আলু", "Regular white", "#176049"],
  ["diamond", "ডায়মন্ড আলু", "Diamond", "#a15e17"],
  ["red", "লাল আলু", "Red potato", "#a64066"],
];
const demoPrices = { regular: 30, diamond: 32, red: 40 };
const shopNames = {
  Chaldal: "চালডাল",
  Agora: "আগোরা",
  "Meena Bazar · Elite Center": "মীনা বাজার",
  Shwapno: "স্বপ্ন",
};
const dayKey = date => new Date(date).toLocaleDateString("sv-SE", {timeZone:"Asia/Dhaka"});
const historyKey = "alusathi-retail-potato-observations-v1";
const validPrice = value => Number.isFinite(value) && value > 0 && value <= 1000;

function readHistory() {
  try {
    const value = JSON.parse(localStorage.getItem(historyKey) || "{}");
    if (!value || typeof value !== "object" || Array.isArray(value)) return {};
    return Object.fromEntries(Object.entries(value).filter(([date, prices]) =>
      /^\d{4}-\d{2}-\d{2}$/.test(date) && prices && typeof prices === "object" && !Array.isArray(prices)));
  } catch { return {}; }
}

export function mountRetailPrices(root, { group, t, h }) {
  const products = potatoProducts.filter(product => product.group === group);
  const status = root.querySelector("[role=status]");
  const readout = root.querySelector(".retail-readout");
  const refreshButton = root.querySelector(".retail-refresh");
  const number = new Intl.NumberFormat(t("bn-BD", "en-GB"), {maximumFractionDigits:2});
  const priceLabel = value => t(number.format(value) + " টাকা", number.format(value) + " taka");
  const shopLabel = product => t(shopNames[product.shop] || product.shop, product.shop);
  const shopLink = product => `<a class="retail-shop-link" href="${h(product.url)}" target="_blank" rel="noopener noreferrer">${h(shopLabel(product))} <span aria-hidden="true">↗</span><span class="retail-link-hint">${t("নতুন ট্যাবে খুলুন", "Opens in a new tab")}</span></a>`;
  const shortDate = date => new Date(date + "T12:00:00+06:00").toLocaleDateString(t("bn-BD","en-GB"), {timeZone:"Asia/Dhaka", day:"numeric",month:"short"});
  let history = readHistory();
  let date = dayKey(Date.now());
  let current = {}, retained = {};
  const cacheKey=historyKey+"-last";
  function previous() {
    try {
      const saved=JSON.parse(localStorage.getItem(cacheKey));
      return Object.fromEntries(products.flatMap(({id})=>{
        const row=saved?.[id];
        return validPrice(row?.minPricePerKg) && Date.parse(row.observedAt)<=Date.now()?[[id,row]]:[];
      }));
    } catch { return {}; }
  }
  let pending = false;

  function checkedLabel(checkedAt) {
    const checked = new Date(checkedAt);
    const parts = Object.fromEntries(new Intl.DateTimeFormat("en-GB", {
      timeZone:"Asia/Dhaka", hour:"2-digit",minute:"2-digit",hourCycle:"h23",
    }).formatToParts(checked).map(part => [part.type,part.value]));
    const hour = Number(parts.hour);
    const period = hour < 6 ? "রাত" : hour < 12 ? "সকাল" : hour < 16 ? "দুপুর" : hour < 19 ? "বিকেল" : "রাত";
    return t(`আজ ${period} ${number.format(hour % 12 || 12)}:${parts.minute.replace(/\d/g, digit => "০১২৩৪৫৬৭৮৯"[Number(digit)])}`,
      "Today " + checked.toLocaleTimeString("en-GB", {timeZone:"Asia/Dhaka",hour:"2-digit",minute:"2-digit"}));
  }

  function draw() {
    const start = new Date(date + "T00:00:00Z");
    start.setUTCDate(start.getUTCDate() - 6);
    const first = start.toISOString().slice(0, 10);
    const dates = Object.keys(history).filter(day => day >= first && day <= date).sort();
    const series = types.map(([key, bn, en, color]) => {
      const points = dates.flatMap(day => {
        const prices = products.filter(product => product.type === key).map(product => history[day]?.[product.id]).filter(validPrice);
        return prices.length ? [[day, prices.reduce((a,b) => a+b, 0) / prices.length]] : [];
      });
      return {key, name:t(bn,en),color,points};
    });
    const eligibleSeries = series.filter(item => item.points.length >= 3);
    const demoChart = eligibleSeries.length === 0;
    const sampleOffsets = [1, 2, 1, 0, 1, 0, 0];
    const chartSeries = demoChart ? series.map(item => ({...item, points: sampleOffsets.map((offset,i) => {
      const day = new Date(first + "T12:00:00Z"); day.setUTCDate(day.getUTCDate() + i);
      return [day.toISOString().slice(0,10),demoPrices[item.key] + offset];
    })})) : eligibleSeries;
    const values = chartSeries.flatMap(item => item.points.map(([,price]) => price));
    let chart = "";
    if (chartSeries.length) {
      const padding = Math.max(1, (Math.max(...values) - Math.min(...values)) * 0.15);
      const low = Math.max(0, Math.floor(Math.min(...values) - padding));
      const high = Math.ceil(Math.max(...values) + padding);
      const x = day => 90 + ((Date.parse(day) - Date.parse(first)) / 86400000) / 6 * 825;
      const y = value => 190 - (value - low) / (high - low) * 155;
      chart = `${demoChart ? `<p class="retail-demo-note">${t("নমুনা সাত দিনের প্রবণতা · এটি বাস্তব বাজারের ইতিহাস নয়।","Sample seven-day trend · not recorded market history.")}</p>` : ""}<div class="retail-legend">${chartSeries.map(({name,color}) => `<span style="--series:${color}">${name}</span>`).join("")}</div>
        <svg viewBox="0 0 960 224" role="img" aria-label="${demoChart ? t("সাত দিনের নমুনা দরের প্রবণতা", "Sample seven-day price trend") : t("গত সাত দিনের আলুর দাম", "Potato prices over the last seven days")}">
          ${[0,1,2,3,4].map(i => {
            const value = low + (high-low)*i/4;
            return `<path d="M90 ${y(value)}H915" stroke="#dce8e2"/><text x="78" y="${y(value)+5}" text-anchor="end">${priceLabel(value)}</text>`;
          }).join("")}
          ${chartSeries.map(({name,color,points}) => `<polyline visibility="${demoChart?"visible":"hidden"}" fill="none" stroke="${color}" stroke-width="3" points="${points.map(([day,value]) => x(day)+","+y(value)).join(" ")}"/>${points.map(([day,value]) => `<circle cx="${x(day)}" cy="${y(value)}" r="4" fill="${color}"><title>${name} · ${shortDate(day)} · ${priceLabel(value)}</title></circle>`).join("")}`).join("")}
          <text x="90" y="216">${shortDate(first)}</text><text x="915" y="216" text-anchor="end">${shortDate(date)}</text>
        </svg>`;
    }

    const rows = [...products];
    if (group === "online") rows.push({id:"shwapno-regular",type:"regular",shop:"Shwapno",url:"https://www.shwapno.com/"});
    readout.innerHTML = `
      <table class="retail-shop-table"><thead><tr><th scope="col">${t("দোকান","Shop")}</th><th scope="col">${t("আলুর ধরন","Potato type")}</th><th scope="col">${t("টাকা/কেজি","taka/kg")}</th></tr></thead><tbody>
        ${rows.map(product => {
          const old=retained[product.id], missing=!validPrice(current[product.id]) && !old;
          return `<tr><th scope="row">${shopLink(product)}</th><td>${series.find(item => item.key === product.type).name}</td><td class="retail-price-cell"><strong>${number.format(missing ? demoPrices[product.type] : old?.minPricePerKg ?? current[product.id])}</strong><span>${old ? t("পুরনো দর · ","Stale · ")+new Date(old.observedAt).toLocaleString(t("bn-BD","en-GB"),{timeZone:"Asia/Dhaka"}) : missing ? t("নমুনা দর · টাকা/কেজি","Demo estimate · taka/kg") : t("টাকা/কেজি","taka/kg")}</span></td></tr>`;
        }).join("")}</tbody></table>
      ${chart ? `<div class="retail-history-chart">${chart}</div>` : ""}`;
  }

  async function refresh() {
    if (pending) return;
    pending = true;
    refreshButton.disabled = true;
    refreshButton.setAttribute("aria-busy", "true");
    refreshButton.innerHTML = `<span class="retail-spinner" aria-hidden="true"></span>${t("দর দেখা হচ্ছে…","Checking prices…")}`;
    status.textContent = t("দর দেখা হচ্ছে…", "Checking prices…");
    let refreshed = false;
    try {
      const response = await fetch("/api/retail-potato-prices", {cache:"no-store", signal:AbortSignal.timeout(16000)});
      if (!response.ok) throw new Error("price response");
      const feed = await response.json();
      date = dayKey(Date.now());
      const checkedTime = Date.parse(feed.checkedAt);
      const fresh = Number.isFinite(checkedTime) && checkedTime <= Date.now() && Date.now()-checkedTime<=600000 && dayKey(checkedTime) === date;
      current = fresh ? Object.fromEntries(products.flatMap(({id}) => {
        const price = feed.prices?.[id];
        return validPrice(price) ? [[id,price]] : [];
      })) : {};
      history = readHistory();
      refreshed = Object.keys(current).length > 0;
      const last=previous();
      retained = Object.fromEntries(products.flatMap(({id})=>{
        const candidate=feed.observations?.[id];
        if(current[id]) last[id]={minPricePerKg:current[id],observedAt:feed.checkedAt};
        else if(validPrice(candidate?.minPricePerKg) && Date.parse(candidate.observedAt)<=Date.now() &&
          (!last[id] || Date.parse(candidate.observedAt)>Date.parse(last[id].observedAt))) last[id]=candidate;
        const old=last[id];
        return !current[id] && validPrice(old?.minPricePerKg) && Number.isFinite(Date.parse(old.observedAt)) ? [[id,old]] : [];
      }));
      try {localStorage.setItem(cacheKey,JSON.stringify(last));}catch { /* Private browsing. */ }
      history[date] = {...history[date], ...current};
      try { localStorage.setItem(historyKey, JSON.stringify(Object.fromEntries(Object.entries(history).sort(([a],[b]) => a.localeCompare(b)).slice(-366)))); } catch {}
      status.textContent = Object.keys(retained).length ? t("পুরনো দর চিহ্নিত আছে।","Stale prices marked.") : refreshed ? checkedLabel(checkedTime) : t("স্থির নমুনা দর দেখানো হচ্ছে · দোকানের বর্তমান দর নয়।","Showing fixed demo estimates, not current shop prices.");
    } catch {
      date = dayKey(Date.now());
      current = {}; retained = previous();
      status.textContent = Object.keys(retained).length ? t("পুরনো দর চিহ্নিত আছে।","Stale prices marked.") : t("স্থির নমুনা দর দেখানো হচ্ছে · দোকানের বর্তমান দর নয়।","Showing fixed demo estimates, not current shop prices.");
    } finally {
      pending = false;
      refreshButton.disabled = false;
      refreshButton.setAttribute("aria-busy", "false");
      refreshButton.textContent = t("লাইভ দর দেখুন","View live prices");
      draw();
    }
  }
  refreshButton.addEventListener("click", refresh);
  draw();
  refresh();
}
