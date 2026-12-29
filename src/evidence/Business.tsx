import { useState } from "react";
import model from "../../public/evidence-finance.json?raw";
const data: typeof import("../../public/evidence-finance.json") =
  JSON.parse(model);
const fmt = (n: number) =>
  n == null ? "—" : n.toLocaleString("en-US", { maximumFractionDigits: 2 });
export default function Business({
  t,
}: {
  t: (a: string, b: string) => string;
}) {
  const [choice, set] = useState(1),
    [metric, pick] = useState(2),
    [year, focus] = useState(4);
  const c = data.cases[choice],
    y = c.years[year];
  const labels = [
    t("Revenue", "আয়"),
    t("Operating costs", "ব্যয়"),
    t("Operating profit", "পরিচালন মুনাফা"),
    t("New payers", "নতুন গ্রাহক"),
    t("Peak funding gap", "তহবিল ঘাটতি"),
  ];
  const values = c.years.map(
    (row) =>
      [row.revenue, row.costs, row.profit, row.newPaid, row.funding][metric]
  );
  const names = [
    t("Conservative", "সতর্ক"),
    t("Base", "মূল"),
    t("Upside", "আশাবাদী"),
  ];
  const stress = [
    t("No institutions", "প্রতিষ্ঠান নেই"),
    t("Half buyer conversion", "অর্ধেক ক্রেতা রূপান্তর"),
    t("Both shocks", "দুই ঝুঁকি"),
    t("3 months late", "৩ মাস দেরি"),
    t("6 months late", "৬ মাস দেরি"),
    t("Triple institutional churn", "প্রতিষ্ঠান হার তিনগুণ"),
    t("Half completion, double churn", "অর্ধেক বিক্রি, দ্বিগুণ গ্রাহক হারানো"),
  ];
  const percent = (v: number) => (v == null ? "—" : fmt(v * 100) + "%");
  return (
    <>
      <p>
        {t(
          "R1 · Hypothetical pricing. No verified revenue or recurring adoption. Farmers use core tools free. Monthly sourcing plans for buyers and institutions",
          "R1 · প্রস্তাবিত মূল্য। আয় ও নিয়মিত ব্যবহার যাচাই হয়নি। কৃষকের মূল সেবা বিনামূল্যে। ক্রেতা ও প্রতিষ্ঠানের মাসিক মূল্য"
        )}{" "}
        ৳{fmt(data.buyerPrice)} / ৳{fmt(data.institutionPrice)}.
      </p>
      <section className="ev-sheet">
        <label>
          {t("Projection", "প্রাক্কলন")}
          <select value={choice} onChange={(e) => set(+e.target.value)}>
            {names.map((name, i) => (
              <option key={i} value={i}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t("Five years", "পাঁচ বছর")}
          <select value={metric} onChange={(e) => pick(+e.target.value)}>
            {labels.map((name, i) => (
              <option value={i} key={i}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <table>
          <caption>
            {names[choice]} · {labels[metric]} {metric !== 3 ? "(BDT)" : ""}
          </caption>
          <tbody>
            {values.map((v, i) => (
              <tr key={i}>
                <th scope="row">{c.years[i].year}</th>
                <td>
                  <span
                    className="ev-bar"
                    style={{
                      background: v < 0 ? "#a34425" : undefined,
                      width:
                        (Math.abs(v) / Math.max(1, ...values.map(Math.abs))) *
                          100 +
                        "%",
                    }}
                  />
                </td>
                <td>{fmt(v)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <label>
          {t("Annual detail · BDT", "বার্ষিক তথ্য · টাকা")}
          <select value={year} onChange={(e) => focus(+e.target.value)}>
            {c.years.map((r, i) => (
              <option key={i} value={i}>
                {r.year}
              </option>
            ))}
          </select>
        </label>
        <dl aria-live="polite">
          {[
            ...labels,
            "GMV",
            t("Gross margin", "মোট মার্জিন"),
            t("Contribution margin", "অবদান মার্জিন"),
            "CAC",
            t("Payback · months", "খরচ ওঠার মাস"),
            "LTV",
            t("Institution share", "প্রাতিষ্ঠানিক অংশ"),
            t("Runway · months", "অবশিষ্ট মাস"),
            t("First annual surplus", "প্রথম লাভের বছর"),
            "TAM / SAM / SOM",
          ].map((label, i) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>
                {
                  [
                    ...[
                      y.revenue,
                      y.costs,
                      y.profit,
                      y.newPaid,
                      y.funding,
                      y.gmv,
                    ].map(fmt),
                    percent(y.margin),
                    percent(y.contributionMargin),
                    fmt(y.cac),
                    fmt(y.payback),
                    fmt(y.ltv),
                    percent(
                      y.revenue ? y.institutionRevenue / y.revenue : null
                    ),
                    fmt(y.runway),
                    c.years.find((r) => r.profit >= 0)?.year ?? "—",
                    [c.tam, c.sam, c.som].map(fmt).join(" / "),
                  ][i]
                }
              </dd>
            </div>
          ))}
        </dl>
        <p>
          {t(
            "TAM is potential annual subscriptions, SAM the reachable pool and SOM year-five subscriptions. Dashes mean unavailable or no burn.",
            "TAM সম্ভাব্য বার্ষিক চাঁদা, SAM নাগালের অংশ, SOM পঞ্চম বছরের চাঁদা। ড্যাশ মানে তথ্য নেই বা নগদ ঘাটতি নেই।"
          )}
        </p>
        <details>
          <summary>{t("Scenario inputs", "অনুমান")}</summary>
          <dl>
            {Object.entries(c.inputs).map(([k, v]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
        </details>
      </section>
      <h2>{t("Dependence on institutions", "প্রতিষ্ঠানের ওপর নির্ভরতা")}</h2>
      <table>
        <caption>
          {t("Base stress · operating profit", "মূল মডেলের ঝুঁকি · মুনাফা")}{" "}
          {y.year} (BDT)
        </caption>
        <tbody>
          {[data.cases[1].years, ...Object.values(data.downside)].map(
            (years, i) => (
              <tr key={i}>
                <th scope="row">{i ? stress[i - 1] : names[1]}</th>
                <td>{fmt(years[year].profit)}</td>
              </tr>
            )
          )}
        </tbody>
      </table>
      <p>
        {t(
          "Lead costs start immediately. Delayed contracts earn only after activation. A weaker buyer funnel alongside zero institutions can erase the surplus.",
          "শুরুতেই ক্রেতা খোঁজার খরচ হয়। চুক্তি চালু হলে আয় শুরু। প্রতিষ্ঠান না পেলে ও ক্রেতা কমলে লোকসান হতে পারে।"
        )}
      </p>
      <details>
        <summary>
          {t(
            "Base year 5 · sensitivity (BDT change)",
            "মূল পঞ্চম বছর · পরিবর্তন (টাকা)"
          )}
        </summary>
        <dl>
          {Object.entries(data.sensitivity).map(([key, v]) => (
            <div key={key}>
              <dt>{key}</dt>
              <dd>{fmt(v.delta)}</dd>
            </div>
          ))}
        </dl>
      </details>
      <h2>{t("What must buyers save?", "ক্রেতাকে কত সাশ্রয় করতে হবে?")}</h2>
      <p>
        {t(
          "Monthly fee ÷ monthly procurement. Required savings only, assuming each order is",
          "মাসিক ফি ÷ মাসিক ক্রয়। প্রয়োজনীয় সাশ্রয়, প্রতি অর্ডার"
        )}{" "}
        ৳{fmt(data.orderBDT)}
      </p>
      <dl>
        {data.affordability.map((a, i) => (
          <div key={i}>
            <dt>
              {a.orders} {t("orders/month", "অর্ডার/মাস")}
            </dt>
            <dd>{fmt(a.percent)}%</dd>
          </div>
        ))}
      </dl>
      <p>
        USD {fmt(data.feasibility.targetUSD)} ·{" "}
        {t(
          "Annual revenue is unsupported. At USD 2 per transaction this would require",
          "বার্ষিক আয়ের পক্ষে প্রমাণ নেই। প্রতি লেনদেনে ২ ডলার হলে লেনদেন দরকার"
        )}{" "}
        {fmt(data.feasibility.transactionsAt2)}.
      </p>
      <a href="/evidence-finance.json">BDT · JSON</a>
    </>
  );
}
