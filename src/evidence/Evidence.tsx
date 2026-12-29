import { useState, useEffect, lazy, Suspense } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Leaf } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { sale, reconcile } from "@/lib/income.mjs";
import registry from "../../public/evidence.json?raw";
import { approved } from "./approved";
import { notes } from "./notes";
import "./Evidence.css";

const Business = lazy(() => import("./Business"));
const records: {
  id: string;
  title: string;
  bn: string;
  status: string;
  source: string;
}[] = JSON.parse(registry).records;
const statuses = {
  "Synthetic example": "নমুনা হিসাব",
  Implemented: "বাস্তবায়িত",
  "Locally verified": "স্থানীয় পরীক্ষা",
  Projected: "প্রাক্কলন",
  "Pending verification": "যাচাই বাকি",
};
const root =
  "https://github.com/ZarifAhmed14/AluSathi/blob/eb6951d459ed551d441b9cde86dd3d9661eec475/";
type Translate = (en: string, bn: string) => string;
function Comparison({ t }: { t: Translate }) {
  const [cost, set] = useState(["0", "5000", "1000"]);
  const offers = [20, 24, 23].map((price, i) => sale(1000, price, [cost[i]]));
  const names = [
    t("Local", "স্থানীয়"),
    t("Dhaka", "ঢাকা"),
    t("Rajshahi", "রাজশাহী"),
  ];
  const known = offers.every((r) => r.net != null);
  const top = known ? Math.max(...offers.map((r) => r.net)) : null;
  const fmt = (n: number) =>
    n == null ? "—" : "৳" + n.toLocaleString("en-US");
  return (
    <section className="ev-sheet">
      <h2>{t("1,000 kg of potatoes", "১,০০০ কেজি আলু")}</h2>
      <p>
        {t(
          "Change total selling expenses in BDT. Net = weight × price less seller costs, before cultivation costs.",
          "টাকায় মোট বিক্রির খরচ বদলান। ওজন × দর থেকে বিক্রির খরচ বাদ দিন। চাষের খরচ এখানে ধরা হয়নি।"
        )}
      </p>
      {offers.map((r, i) => (
        <div className="ev-row" key={i}>
          <div>
            {names[i]} · {fmt(r.gross / 1000)}/kg
            <small>
              {t("Gross", "মোট")} {fmt(r.gross)}
            </small>
          </div>
          <label>
            {t("Cost", "খরচ")} ৳
            <input
              inputMode="decimal"
              aria-label={names[i] + " " + t("cost", "খরচ")}
              maxLength={12}
              value={cost[i]}
              onChange={(e) =>
                set(cost.map((c, j) => (j === i ? e.target.value : c)))
              }
            />
          </label>
          <div>
            {t("Net", "নিট")} <b>{fmt(r.net)}</b>
            <span
              className="ev-bar"
              style={{ width: Math.max(0, r.net / 240) + "%" }}
            />
          </div>
        </div>
      ))}
      <p role="status">
        {known
          ? t("Highest net", "সবচেয়ে বেশি নিট") +
            " — " +
            names.filter((_, i) => offers[i].net === top).join(" / ")
          : t(
              "Enter all costs to compare. Use 0 if free.",
              "সব খরচ লিখুন। খরচ না থাকলে ০ দিন।"
            )}
      </p>
      {cost.join() === "0,5000,1000" && (
        <p>
          {t(
            "Rajshahi leaves ৳2,000 more than local and ৳3,000 more than the highest bid.",
            "রাজশাহীতে স্থানীয় দরের চেয়ে ৳২,০০০ ও সর্বোচ্চ দরের চেয়ে ৳৩,০০০ বেশি থাকে।"
          )}
        </p>
      )}
      <button onClick={() => set(["0", "5000", "1000"])}>
        {t("Reset costs", "আগের খরচ")}
      </button>
    </section>
  );
}
function Journey({ t }: { t: Translate }) {
  const [step, set] = useState(0);
  const steps = [
    t(
      "List once · 1,000 kg, Rangpur. The same lot follows the sale.",
      "একবার তালিকা দিন · রংপুরের ১,০০০ কেজি। একই লটে বিক্রি চলবে।"
    ),
    t(
      "Agent 01 reads the lot. Agent 02 finds a buyer request and a public lead.",
      "এজেন্ট ০১ লট পড়ে। ০২ একটি চাহিদা ও একটি সম্ভাব্য ক্রেতা খুঁজে পায়।"
    ),
    t(
      "The public lead has no confirmed demand. The request matches 600 kg and pickup date.",
      "বাইরের চাহিদা নিশ্চিত নয়। অন্য অনুরোধে ৬০০ কেজি ও তারিখ মিলেছে।"
    ),
    t(
      "Buyer offers ৳22/kg. Freight payer missing. Agent 03 asks who pays before ranking.",
      "দর ৳২২। ভাড়া কার? তুলনার আগে এজেন্ট ০৩ জানতে চায়।"
    ),
    t(
      "Seller pays ৳400. For 600 kg, ৳12,800 net versus ৳12,000 locally at ৳20 with free pickup.",
      "কৃষক ৳৪০০ ভাড়া দিলে ৬০০ কেজিতে নিট ৳১২,৮০০। স্থানীয় দর ৳২০ ও বিনা ভাড়ায় ৳১২,০০০।"
    ),
    t(
      "Buyer agrees to inspection at pickup. Farmer approves 600 kg. Reserve once, 400 kg left.",
      "ক্রেতা সংগ্রহের সময় পরীক্ষায় রাজি। কৃষক ৬০০ কেজি অনুমোদন করেন। বাকি ৪০০।"
    ),
    t(
      "Both arrange a truck independently. Farmer pays ৳400. No automatic booking.",
      "দুই পক্ষ গাড়ি ঠিক করেন। কৃষক ৳৪০০ দেন। স্বয়ংক্রিয় বুকিং নেই।"
    ),
    t(
      "Collect 600 kg. Reject 20 kg for review. Accept 580 kg. Only accepted weight is payable.",
      "সংগ্রহ ৬০০। বাতিল ২০ কেজি পর্যালোচনায়। গৃহীত ৫৮০ কেজির দাম প্রাপ্য।"
    ),
    t(
      "Buyer reports ৳12,760. No receipt confirmed yet.",
      "ক্রেতা ৳১২,৭৬০ দেওয়ার কথা জানান। প্রাপ্তি নিশ্চিত হয়নি।"
    ),
    t(
      "Farmer confirms only ৳10,000. Dispute the difference and review the receipt.",
      "কৃষক শুধু ৳১০,০০০ পেয়েছেন। বাকি টাকা নিয়ে বিরোধ। রসিদ যাচাই করুন।"
    ),
    t(
      "Farmer confirms the remaining ৳2,760 after review. Close the balance. Rejected stock stays separate.",
      "যাচাই শেষে কৃষক বাকি ৳২,৭৬০ নিশ্চিত করেন। বকেয়া শেষ। বাতিল আলু আলাদা।"
    ),
  ];
  const payable = sale(580, 22, [400]).gross;
  const paid = step === 10 ? payable : step === 9 ? 10000 : 0;
  const r = reconcile(
    { paid, payable, balance: payable - paid, refunded: 0, corrected: 0 },
    400,
    400
  );
  return (
    <section className="ev-sheet">
      <small>
        {t(
          "Simulation only · No messages or transfers",
          "শুধু নমুনা · বার্তা বা লেনদেন হয় না"
        )}{" "}
        · {step + 1}/11
      </small>
      <progress value={step + 1} max={11} />
      <div aria-live="polite">
        <h2>{steps[step]}</h2>
        {step >= 7 && (
          <dl>
            {[
              t("Payable", "প্রাপ্য"),
              t("Confirmed", "প্রাপ্ত"),
              t("Outstanding", "বকেয়া"),
              t("Expected net", "প্রত্যাশিত নিট"),
              t("Cash after freight", "ভাড়ার পর হাতে"),
            ].map((name, i) => (
              <div key={i}>
                <dt>{name}</dt>
                <dd>
                  ৳
                  {[payable, paid, r.balance, r.net, r.cash][i].toLocaleString(
                    "en-US"
                  )}
                </dd>
              </div>
            ))}
          </dl>
        )}
      </div>
      <button onClick={() => set((step + 1) % 11)}>
        {step === 10 ? t("Replay", "আবার দেখুন") : t("Next", "পরবর্তী")} →
      </button>{" "}
      <button disabled={!step} onClick={() => set(step - 1)}>
        {t("Back", "আগের")}
      </button>{" "}
      <button onClick={() => set(0)}>{t("Reset", "শুরু")}</button>
    </section>
  );
}
export default function Evidence({ id }: { id: string }) {
  const { language, setLanguage } = useLanguage(),
    bn = language === "bn";
  const t: Translate = (en, b) => (bn ? b : en);
  const navigate = useNavigate();
  const page = records.find((r) => r.id === id);
  useEffect(() => {
    document.querySelector<HTMLElement>(".ev h1")?.focus();
    window.scrollTo(0, 0);
  }, [id]);
  return (
    <main className="ev" lang={language}>
      <header>
        <Link to="/">
          <Leaf aria-hidden /> {t("Back to AluSathi", "আলুসাথীতে ফিরুন")}
        </Link>
        <button onClick={() => setLanguage(bn ? "en" : "bn")}>
          {bn ? "English" : "বাংলা"}
        </button>
      </header>
      <div className="ev-layout">
        <nav aria-label={t("Evidence", "প্রমাণ")}>
          <label>
            {t("Explore", "দেখুন")}
            <select value={id} onChange={(e) => navigate("/" + e.target.value)}>
              {records.map((r) => (
                <option key={r.id} value={r.id}>
                  {t(r.title, r.bn)}
                </option>
              ))}
            </select>
          </label>
          {records.map((r, i) => (
            <Link
              key={r.id}
              aria-current={id === r.id ? "page" : undefined}
              to={"/" + r.id}
            >
              {String(i + 1).padStart(2, "0")} {t(r.title, r.bn)}
            </Link>
          ))}
        </nav>
        <article>
          <small>
            {t("Project evidence", "প্রকল্পের তথ্য ও প্রমাণ")} /
            {t(page.status, statuses[page.status])}
          </small>
          <h1 tabIndex={-1}>
            {id === "evidence"
              ? t(
                  "The highest bid can leave you with less.",
                  "বেশি দরেও হাতে কম টাকা থাকতে পারে।"
                )
              : t(page.title, page.bn)}
          </h1>
          {id === "evidence" && (
            <>
              <p>
                {t(
                  "For potato farmers in Bangladesh, a phone quote rarely tells the whole story. Compare buyers after freight, rejection and unpaid balances. These examples use synthetic data. Field gains remain unmeasured.",
                  "বাংলাদেশের আলুচাষির জন্য ফোনে বলা দরই সব নয়। ভাড়া, বাতিল আলু আর বকেয়া ধরে ক্রেতা তুলনা করুন। হিসাবগুলো নমুনা। মাঠে লাভ এখনও মাপা হয়নি।"
                )}
              </p>
              <Comparison t={t} />
              <Link to="/demo">
                {t("Follow one sale", "বিক্রির ধাপ দেখুন")} →
              </Link>{" "}
              · <a href="/marketplace/">{t("Marketplace", "বাজার")}</a> ·{" "}
              <Link to="/impact">{t("Method", "হিসাব পদ্ধতি")}</Link>
              <dl>
                {records.slice(1).map((r) => (
                  <div key={r.id}>
                    <dt>
                      <Link to={"/" + r.id}>{t(r.title, r.bn)}</Link>
                    </dt>
                    <dd>{t(r.status, statuses[r.status])}</dd>
                  </div>
                ))}
              </dl>
            </>
          )}
          {id === "demo" && <Journey t={t} />}
          {id === "business" && (
            <Suspense fallback="…">
              <Business t={t} />
            </Suspense>
          )}
          {id === "architecture" && (
            <figure>
              <figcaption>
                {t("Transaction and recovery paths", "লেনদেন ও পুনরুদ্ধার")}
              </figcaption>
              {[
                [
                  t("Farmer listing", "কৃষকের লট"),
                  t("Worker checks bids", "প্রস্তাব যাচাই"),
                  t("Farmer approves", "কৃষকের অনুমোদন"),
                  t("Stock reserved", "মজুত সংরক্ষণ"),
                ],
                [
                  t("Pickup", "সংগ্রহ"),
                  t("Accepted weight", "গৃহীত ওজন"),
                  t("Buyer report", "ক্রেতার দাবি"),
                  t("Seller receipt", "প্রাপ্তি নিশ্চিত"),
                ],
                [
                  t("Offline note", "অফলাইন খাতা"),
                  "IndexedDB",
                  t("Owner check", "মালিক যাচাই"),
                  t("Sync or review", "সিঙ্ক বা পর্যালোচনা"),
                ],
              ].map((row) => (
                <ol key={row[0]}>
                  {row.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ol>
              ))}
            </figure>
          )}
          {approved
            .filter((row) => row.page === id)
            .map((row) => (
              <section key={row.topic}>
                <h2>{row.topic}</h2>
                <p>
                  {row.version} · {row.date} · n={row.sample}
                </p>
                <p>{t(row.summary.en, row.summary.bn)}</p>
                <p>{t(row.limit.en, row.limit.bn)}</p>
                <a href={root + row.source}>{row.source}</a>
              </section>
            ))}
          {notes[id]?.map(([title, bTitle, body, bBody, path], i) => (
            <section key={i}>
              <h2>{t(title, bTitle)}</h2>
              <p>{t(body, bBody)}</p>
              {path && (
                <a
                  href={
                    path === "docs/business/assumptions.json"
                      ? "/evidence-finance.json"
                      : root + path
                  }
                >
                  {path === "docs/business/assumptions.json"
                    ? "evidence-finance.json"
                    : path}{" "}
                  ↗
                </a>
              )}
            </section>
          ))}
          <aside>
            {t(
              "Reassessment · Local reference",
              "পুনর্মূল্যায়ন · স্থানীয় সূত্র"
            )}{" "}
            099b2e4 · 2026-12-29
            <br />
            <a
              href={
                id === "business"
                  ? "/evidence-finance.json"
                  : root + page.source
              }
            >
              {id === "business" ? "evidence-finance.json" : page.source} ↗
            </a>{" "}
            · <a href="/evidence.json">JSON</a>
          </aside>
        </article>
      </div>
    </main>
  );
}
