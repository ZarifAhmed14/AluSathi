import { sale, allocate, sum } from "@/lib/income.mjs";
import { StorageScenario } from "./Income";
import { categories, readNotebookLedger } from "@/lib/notebook";
import { flushDeviceStorage } from "@/mobile/runtime";
import { useState } from "react";
import { Calculator } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { amountFromText, notebookToday, writeNotebookCalculation } from "@/lib/notebook";

export default function NotebookCalculator({
  bn,
  ledgerKey,
  spent,
  hasExpenses,
}: {
  bn: boolean;
  ledgerKey: string;
  spent: number;
  hasExpenses: boolean;
}) {
  const t = (b: string, e: string) => (bn ? b : e);
  const [open, setOpen] = useState(false);
  const [quantity, setQuantity] = useState("");
  const [price, setPrice] = useState("");
  const [review, setReview] = useState(false);
  const [harvest, setHarvest] = useState("");
  const [fixed, setFixed] = useState("");
  const [rateText, setRate] = useState("0");
  const [ids, select] = useState<string[]>([]);
  const rows = readNotebookLedger(ledgerKey)
    .filter((r) => r.type === "expense")
    .filter((r) => r.date <= notebookToday());
  const [result, setResult] = useState<{
    id: string;
    kg: number;
    price: number;
    cost: number;
    sales: number;
    profit: number | null;
    net: number | null;
    fee: number | null;
    floor: number | null;
    share: number | null;
    left: number | null;
  } | null>(null);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const number = (n: number) => n.toLocaleString(bn ? "bn-BD" : "en-GB", { maximumFractionDigits: 2 });
  const money = (n: number) => `৳${number(n)}`;
  function calculate(event: React.FormEvent) {
    event.preventDefault();
    const kg = amountFromText(quantity),
      rate = amountFromText(price);
    const pool = review ? sum(ids.map((id) => rows.find((r) => r.id === id)?.amount)) : spent;
    const part = allocate(pool, harvest, [{ id: "estimate", kg }]);
    const share = part?.shares.estimate ?? null;
    const value = sale(kg, rate, [fixed], review ? share : null, rateText);
    if (!kg || !rate || !value || (review && value.net == null)) {
      setError(
        t(
          "সঠিক ওজন, দাম ও বিক্রির খরচ দিন। খরচ না হলে ০ লিখুন।",
          "Enter valid kg, price and selling costs. Enter 0 for none."
        )
      );
      return;
    }
    setResult({
      id: crypto.randomUUID(),
      kg,
      price: rate,
      cost: spent,
      sales: value.gross,
      profit: value.profit,
      net: review ? value.net : null,
      fee: review ? value.cost : null,
      floor: value.floor,
      share,
      left: part?.left ?? null,
    });
    setSaved(false);
    setError("");
  }
  async function save() {
    if (!result || saved || saving) return;
    setSaving(true);
    try {
      writeNotebookCalculation(ledgerKey, {
        type: "calculation",
        id: result.id,
        date: notebookToday(),
        category: "profit",
        title: t("বিক্রির লাভ–লোকসানের হিসাব", "Sale profit/loss estimate"),
        result: {
          quantityKg: result.kg,
          pricePerKg: result.price,
          gross: result.sales,
          ...(review ? {} : { recordedCost: result.cost }),
          ...(result.net != null ? { sellingCosts: result.fee!, net: result.net } : {}),
          ...(result.profit != null ? { estimatedProfit: result.profit, production: result.share! } : {}),
          assumption: review
            ? t("নির্বাচিত খরচ ও আপনার অনুমান। বিক্রি নয়।", "Selected costs and your scenario only.")
            : t("শুধু মোট দাম ও খাতার মোট। লাভ অজানা।", "Gross and ledger total only. Profit unknown."),
        },
      });
      await flushDeviceStorage();
      setSaved(true);
      setError("");
    } catch {
      setError(
        t(
          "সেভ হয়নি। হিসাবটি আছে—আবার চেষ্টা করুন।",
          "Could not save. Your calculation is still here. Please try again."
        )
      );
    } finally {
      setSaving(false);
    }
  }
  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        setOpen(value);
        if (value) {
          setReview(false);
          select([]);
          setFixed("");
          setRate("0");
          setHarvest("");
          setResult(null);
          setSaved(false);
          setError("");
        }
      }}
    >
      <DialogTrigger asChild>
        <button type="button">
          <Calculator size={19} />
          {t("হিসাব করুন", "Calculate profit")}
        </button>
      </DialogTrigger>
      <DialogContent className={`notebook-calculator ${bn ? "font-bangla" : ""}`}>
        <DialogTitle>
          <Calculator size={24} />
          {t("বিক্রি করলে কত থাকবে?", "What would be left after selling?")}
        </DialogTitle>
        <DialogDescription>
          {t(
            "কেজি ও দাম দিন। খাতার খরচ বাদ দিয়ে হিসাব দেখুন।",
            "Enter kg and price. See the result after recorded expenses."
          )}
        </DialogDescription>
        {!result ? (
          <form onSubmit={calculate}>
            <div className="notebook-calc-fields">
              <label>
                {t("কত কেজি আলু?", "How many kg?")}
                <input
                  autoFocus
                  inputMode="decimal"
                  maxLength={20}
                  value={quantity}
                  onChange={(event) => setQuantity(event.target.value)}
                  required
                />
              </label>
              <label>
                {t("প্রতি কেজির দাম (৳)", "Price per kg (৳)")}
                <input
                  inputMode="decimal"
                  maxLength={20}
                  value={price}
                  onChange={(event) => setPrice(event.target.value)}
                  required
                />
              </label>
            </div>
            <p className="notebook-calc-cost">
              {t("খাতায় লেখা খরচ:", "Recorded expenses:")} <strong>{money(spent)}</strong>
            </p>
            <details className="income" open={review} onToggle={(e) => setReview(e.currentTarget.open)}>
              <summary>{t("বিক্রির খরচ ও চাষের অংশ দিন", "Include selling and farming costs")}</summary>
              {review && (
                <>
                  <label>
                    {t(
                      "ভাড়া, বস্তা, মজুরি ও সব নির্দিষ্ট বিক্রির খরচ (না হলে ০)",
                      "All fixed selling costs including freight, bags and handling (0 if none)"
                    )}
                    <input inputMode="decimal" value={fixed} onChange={(e) => setFixed(e.target.value)} />
                  </label>
                  <label>
                    {t("মোট দামের ওপর কমিশন (%)", "Commission on gross (%)")}
                    <input inputMode="decimal" value={rateText} onChange={(e) => setRate(e.target.value)} />
                  </label>
                  {hasExpenses && (
                    <>
                      <label>
                        {t("ব্যবহারযোগ্য মোট ফলন (কেজি)", "Total usable harvest (kg)")}
                        <input
                          inputMode="decimal"
                          value={harvest}
                          onChange={(e) => setHarvest(e.target.value)}
                        />
                      </label>
                      <p>
                        {t(
                          "শুধু একই জমি, জাত ও মৌসুমের সম্পূর্ণ চাষের খরচ বাছুন। অসম্পূর্ণ হলে ফাঁকা রাখুন।",
                          "Select complete growing costs for one field, variety and season only. Leave blank if incomplete."
                        )}
                      </p>
                      {rows.map((r) => (
                        <label key={r.id}>
                          <input
                            type="checkbox"
                            checked={ids.includes(r.id)}
                            onChange={(e) =>
                              select(e.target.checked ? [...ids, r.id] : ids.filter((x) => x !== r.id))
                            }
                          />
                          {r.date} ·{" "}
                          {categories[r.category as keyof typeof categories]?.[bn ? 0 : 1] ?? r.category}{" "}
                          {r.note} · {money(r.amount)}
                        </label>
                      ))}
                    </>
                  )}
                </>
              )}
            </details>
            <button className="notebook-calc-primary" type="submit" disabled={!quantity.trim() || !price.trim()}>
              {t("হিসাব দেখুন", "Calculate")}
            </button>
          </form>
        ) : (
          <>
            <div
              className={`notebook-calc-result ${
                result.profit != null && result.profit < 0 ? "is-loss" : ""
              }`}
              role="status"
            >
              {result.profit != null ? (
                <>
                  <p>{t("আনুমানিক লাভ (+) বা ক্ষতি (−)", "Estimated profit (+) or loss (−)")}</p>
                  <strong>{money(result.profit)}</strong>
                  {result.profit === 0 && <p>{t("লাভ বা ক্ষতি নেই", "No profit or loss")}</p>}
                </>
              ) : (
                <>
                  <p>
                    {t(
                      "লাভ অজানা। ফলন ও সম্পূর্ণ খরচ মিলিয়ে নিন।",
                      "Profit unknown. Check harvest and all costs."
                    )}
                  </p>
                  {!review && hasExpenses && (
                    <p>
                      {t(
                        "শুধু তুলনা · মোট দাম থেকে খাতার সব খরচ বাদ দিলে",
                        "Illustration only · gross minus entire ledger"
                      )}{" "}
                      {money(sale(result.kg, result.price, [spent]).net)}
                    </p>
                  )}
                </>
              )}
            </div>
            <p>
              {t("মোট দাম", "Gross")} {money(result.sales)} · {t("বিক্রির খরচ", "Selling costs")}{" "}
              {result.fee == null ? "—" : money(result.fee)} · {t("হাতে", "Net")}{" "}
              {result.net == null ? "—" : money(result.net)}
            </p>
            {result.floor != null ? (
              <p>
                {t("চাষের অংশ", "Growing share")} {money(result.share!)} · {t("অবশিষ্ট খরচ", "Unallocated")}{" "}
                {money(result.left!)} · {t("খরচ তুলতে প্রতি কেজির ন্যূনতম দাম", "Break-even per kg")}{" "}
                {money(result.floor)}
              </p>
            ) : (
              !review &&
              hasExpenses && (
                <p>
                  {t("শুধু খাতার মোট তুলতে প্রতি কেজির ন্যূনতম দাম", "Minimum per kg for ledger total alone")}{" "}
                  {money(sale(result.kg, result.price, [spent], 0).floor)} ·{" "}
                  {t("বিক্রির খরচ অজানা", "Selling costs unknown")}
                </p>
              )
            )}
            {result.net != null && <StorageScenario kg={result.kg} net={result.net} />}
            {saved ? (
              <p className="notebook-calc-saved" role="status">
                {t("হিসাব খাতায় রাখা হয়েছে।", "Calculation saved to Khata.")}
              </p>
            ) : (
              <div className="notebook-calc-save">
                <strong>{t("খাতায় রাখবেন?", "Save to Khata?")}</strong>
                <button className="notebook-calc-primary" type="button" disabled={saving} onClick={save}>
                  {t("হ্যাঁ, রাখুন", "Yes, save")}
                </button>
                <button type="button" onClick={() => setOpen(false)}>
                  {t("না", "No")}
                </button>
              </div>
            )}
            <button
              type="button"
              onClick={() => {
                setResult(null);
                setError("");
              }}
            >
              {t("আবার হিসাব করুন", "Calculate again")}
            </button>
          </>
        )}
        {error && <p role="alert">{error}</p>}
      </DialogContent>
    </Dialog>
  );
}
