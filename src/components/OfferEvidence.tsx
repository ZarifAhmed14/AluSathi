import { recordOwnerId } from "@/mobile/runtime";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { useLanguage } from "@/contexts/LanguageContext";
import { decimal, freightPreview } from "@/lib/income.mjs";
import {
  evidence,
  observation,
  observationKey,
} from "../../public/marketplace/observations.mjs";
import type { Dialog } from "./Coordination";

type Fields = Record<string, string>;
function read(key: string): Fields[] {
  try {
    const rows = JSON.parse(localStorage.getItem(key) || "[]");
    return Array.isArray(rows)
      ? rows
          .filter(
            (r) =>
              r &&
              typeof r === "object" &&
              Object.values(r).every((v) => typeof v === "string")
          )
          .slice(0, 20)
      : [];
  } catch {
    return [];
  }
}

export function OfferEvidence({ d, lot }: { d: Dialog; lot: string }) {
  const { user } = useAuth();
  const scope = JSON.stringify([
    user?.id,
    lot,
    d.run,
    d.id,
    d.revision,
    d.location,
    d.variety,
    d.pickup,
    d.terms,
  ]);
  return user?.id ? (
    <Records key={scope} scope={scope} owner={user.id} d={d} />
  ) : null;
}

function Records({
  scope,
  owner,
  d,
}: {
  scope: string;
  owner: string;
  d: Dialog;
}) {
  const { language } = useLanguage();
  const t = (bn: string, en: string) => (language === "bn" ? bn : en);
  const key = "alusathi-evidence-v2:" + owner + ":" + d.id + ":" + d.revision;
  const legacy = "alusathi-evidence-v1:" + scope;
  const load = useCallback(
    () =>
      read(localStorage.getItem(key) === null ? legacy : key).filter(
        (r) => r.scope === scope
      ),
    [key, legacy, scope]
  );
  const [rows, setRows] = useState(() => {
    try {
      return load();
    } catch {
      return [];
    }
  });
  useEffect(() => {
    try {
      if (recordOwnerId(true) === owner && localStorage.getItem(key) === null) {
        const previous = load();
        if (previous.length) localStorage.setItem(key, JSON.stringify(previous));
      }
    } catch { /* Keep the original readable if storage is full. */ }
    const reload = () => {
      try {
        setRows(load());
      } catch {
        setRows([]);
      }
    };
    window.addEventListener("storage", reload);
    return () => window.removeEventListener("storage", reload);
  }, [load, owner, key]);
  const [error, setError] = useState("");
  const [open, setOpen] = useState(false);
  const [selected, select] = useState("");
  const [, refresh] = useState(0);
  useEffect(() => {
    if (!open) return;
    const id = setInterval(() => refresh(Date.now()), 10000);
    return () => clearInterval(id);
  }, [open]);
  const v = d.terms;
  const terms = {
    crop: "potato",
    district: d.location,
    variety: d.variety,
    grade: v.quality,
    quantityKg: v.quantity,
    conditions: v.transport + " " + v.timing,
  };
  function market(r: Fields) {
    return {
      ...terms,
      id: r.id,
      sourceId: r.source,
      sourceName: r.source,
      sourceUrl: null,
      marketName: r.market,
      category: r.category,
      originalUnit: r.unit,
      originalMinPrice: r.low,
      originalMaxPrice: r.high,
      conversionKg: r.kg,
      basis: r.basis,
      observedAt: r.observedAt,
      publishedAt: null,
      retrievedAt: r.at,
      verificationStatus: "manual",
      limitations: "Farmer reported",
    };
  }
  function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const r: Fields = {
      scope,
      origin: d.location,
      route: d.run,
      id: crypto.randomUUID(),
      at: new Date().toISOString(),
    };
    new FormData(form).forEach((value, k) => (r[k] = String(value).trim()));
    if (
      (r.day && !/^\d{4}-\d{2}-\d{2}$/.test(r.day)) ||
      (r.expiry && !/^\d{4}-\d{2}-\d{2}$/.test(r.expiry))
    ) {
      setError(t("তারিখ যাচাই করুন।", "Check the date."));
      return;
    }
    if (r.day) r.observedAt = new Date(r.day + "T00:00:00+06:00").toISOString();
    if (r.expiry) r.until = r.expiry + "T23:59:59+06:00";
    if (r.unit === "kg") r.kg = "1";
    if (
      r.category
        ? !r.market || !r.observedAt || !observation(market(r))
        : !freightPreview(r, scope, v)
    ) {
      setError(
        t(
          "দর, ওজন, তারিখ ও তথ্য যাচাই করুন।",
          "Check price, weight, dates and source."
        )
      );
      return;
    }
    try {
      const existing = load();
      const incoming = r.category && observation(market(r));
      if (
        incoming &&
        existing.some((item) => {
          const prior = item.category && observation(market(item));
          return prior && observationKey(prior) === observationKey(incoming);
        })
      ) {
        setError(t("এই দর আগেই রাখা হয়েছে।", "Already recorded."));
        return;
      }
      const next = [r, ...existing].slice(0, 20);
      localStorage.setItem(key, JSON.stringify(next));
      setRows(next);
      setError("");
      form.reset();
      select("");
    } catch {
      setError(t("সংরক্ষণ হয়নি।", "Could not save."));
    }
  }
  const field = (
    name: string,
    bn: string,
    en: string,
    type = "text",
    required = true
  ) => (
    <label>
      {t(bn, en)}
      <input
        name={name}
        defaultValue={name === "expiry" ? v.date : undefined}
        type={type}
        required={required}
        maxLength={100}
      />
    </label>
  );
  const prices = [
    ...new Map(
      rows.flatMap((row) => {
        const raw = market(row);
        const price = row.category && observation(raw);
        return price ? [[observationKey(price), raw] as const] : [];
      })
    ).values(),
  ];
  const cargo = rows.filter((r) => r.provider && r.scope === scope);
  const money = (n: number) => "৳" + n.toLocaleString(t("bn-BD", "en-BD"));
  return (
    <details
      className="income offer-evidence"
      onToggle={(e) => setOpen(e.currentTarget.open)}
    >
      <summary>{t("ভাড়া ও বাজারদর", "Freight and market evidence")}</summary>
      <p>
        {d.location} · {d.variety} · {v.quality} · {v.quantity} kg · {v.date}
      </p>
      <p>
        {t(
          "আনুমানিক হিসাব। বুকিং বা চুক্তি বদলাবে না।",
          "Estimate only. No booking or change to the agreement."
        )}
      </p>
      {cargo.map((r) => {
        const result = freightPreview(r, scope, v);
        return (
          <p key={r.id}>
            {r.provider} → {r.destination} ·{" "}
            {decimal(r.fare) == null ? "—" : money(decimal(r.fare))} ·{" "}
            {r.capacity} kg · {r.expiry}
            {result?.net != null && Date.parse(d.expires) > Date.now() ? (
              selected === r.id ? (
                <strong>
                  {" "}
                  · {t("সম্ভাব্য প্রাপ্তি", "Projected net")}{" "}
                  {money(result.net)}
                  {r.partner && (
                    <>
                      {" "}
                      · {t("ওজন অনুযায়ী আপনার ভাড়া", "Freight by weight")}{" "}
                      {money(result.freight)}
                    </>
                  )}
                </strong>
              ) : (
                <button type="button" onClick={() => select(r.id)}>
                  {t("হিসাব দেখুন", "Preview")}
                </button>
              )
            ) : (
              t(" · মেয়াদ বা শর্ত দেখুন", " · Check expiry or terms")
            )}
          </p>
        );
      })}
      <p>
        {v.transport === "buyer"
          ? t(
              "ক্রেতা ভাড়া দেবেন। আপনার ভাড়া ৳০।",
              "Buyer pays freight. Your cost is ৳0."
            )
          : t("প্রস্তাবে আপনার ভাড়া", "Offered freight share") +
            " " +
            money(decimal(v.fee))}
      </p>
      <details>
        <summary>
          {t("অন্য গাড়ির দর যাচাই", "Check another vehicle quote")}
        </summary>
        <form onSubmit={save}>
          {field("provider", "পরিবহন সংস্থা", "Operator")}
          {field("destination", "গন্তব্য", "Destination")}
          {field("capacity", "ধারণক্ষমতা (কেজি)", "Vehicle capacity (kg)")}
          {field(
            "fare",
            v.transport === "buyer" ? "ক্রেতার ভাড়া" : "মোট গাড়িভাড়া",
            v.transport === "buyer" ? "Buyer freight" : "Whole vehicle fare"
          )}
          {v.transport !== "buyer" &&
            field(
              "partner",
              "একই পথে অন্যের আলু (কেজি, ঐচ্ছিক)",
              "Other load on this trip (kg, optional)",
              "text",
              false
            )}
          {field("expiry", "দরের মেয়াদ", "Valid through (Dhaka)", "date")}
          <button>{t("ভাড়া রাখুন", "Record quote")}</button>
        </form>
      </details>
      <a
        href="https://market.dam.gov.bd/market_daily_price_report"
        target="_blank"
        rel="noreferrer"
      >
        {t("কৃষি বিপণন অধিদপ্তরের দর", "DAM daily prices")}
      </a>
      <p>
        {t(
          "নিজের সংগ্রহ করা দর। খুচরা দর বা নিশ্চিত বিক্রি নয়।",
          "Self-reported references only. Excludes retail and completed sales."
        )}
      </p>
      {prices.map((raw) => {
        const r = observation(raw);
        if (!r) return null;
        const group = evidence(prices, r);
        return (
          <p key={r.id}>
            {r.sourceName} · {r.marketName} ·{" "}
            {r.category === "farmgate"
              ? t("খামার", "Farmgate")
              : t("পাইকারি", "Wholesale")}{" "}
            ·{" "}
            {new Date(r.observedAt).toLocaleDateString(t("bn-BD", "en-GB"), {
              timeZone: "Asia/Dhaka",
            })}{" "}
            · {money(r.minPricePerKg)}–{money(r.maxPricePerKg)}/kg
            {r.freshnessStatus !== "recent"
              ? t(" · পুরনো", " · Historical")
              : group.conflict
              ? t(" · দরে অমিল", " · Conflicting sources")
              : t(" · সাম্প্রতিক", " · Recent")}
          </p>
        );
      })}
      <form onSubmit={save}>
        {field("source", "উৎস বা লিংক", "Source or URL")}
        {field("market", "বাজার", "Market")}
        {field("day", "দরের তারিখ", "Observation date", "date")}
        <label>
          {t("দরের ধরন", "Price type")}
          <select name="category">
            <option value="farmgate">{t("খামার", "Farmgate")}</option>
            <option value="wholesale">{t("পাইকারি", "Wholesale")}</option>
          </select>
        </label>
        <label>
          {t("একক", "Unit")}
          <select name="unit">
            <option value="kg">kg</option>
            <option value="sack">{t("বস্তা", "Sack")}</option>
            <option value="maund">{t("মণ", "Maund")}</option>
          </select>
        </label>
        {field(
          "kg",
          "বস্তা বা মণের ওজন (কেজি)",
          "Sack or maund weight (kg)",
          "text",
          false
        )}
        {field("basis", "ওজনের প্রমাণ", "Weight source", "text", false)}
        {field("low", "সর্বনিম্ন দর", "Minimum price")}
        {field("high", "সর্বোচ্চ দর", "Maximum price")}
        <label>
          <input type="checkbox" required />
          {t(
            "এলাকা, জাত, মান, পরিমাণ ও শর্ত একই",
            "Same location, variety, grade, quantity and terms"
          )}
        </label>
        <button>{t("দর রাখুন", "Record price")}</button>
      </form>
      {error && <p role="alert">{error}</p>}
    </details>
  );
}
