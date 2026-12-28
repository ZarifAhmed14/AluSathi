import { useEffect, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { useLanguage } from "@/contexts/LanguageContext";
import { categories, ledgerKey, ledgerEvent, notebookToday, readNotebookLedger } from "@/lib/notebook";
import { comparisonBasis, currentReference, linkedCost, decimal, allocate, sale, quote, reconcile, sum, difference, storage } from "@/lib/income.mjs";
import { rpc, type Book, type Order } from "@/pages/settlement";
import "./income.css";

function useCopy() {
  const { language } = useLanguage();
  const bn = language === "bn";
  const t = (a: string, b: string) => (bn ? a : b);
  const n = (x: number | null | undefined) =>
    x == null ? "—" : Number(x).toLocaleString(bn ? "bn-BD" : "en-BD", { maximumFractionDigits: 3 });
  const m = (x: number | null | undefined) => (x == null ? t("অজানা", "Unknown") : "৳" + n(x));
  return { t, n, m, bn };
}
type Values = Record<string, string>;
function fields(values: Values, update: (next: Values) => void) {
  return (key: string, label: string, text = false) => (
    <label key={key}>
      {label}
      <input
        name={key}
        maxLength={text ? 90 : 16}
        inputMode={text ? "text" : "decimal"}
        value={values[key] ?? ""}
        onChange={(e) => update({ ...values, [key]: e.target.value })}
      />
    </label>
  );
}

export function StorageScenario({ kg, net }: { kg: number; net: number }) {
  const { t, n, m } = useCopy();
  const [v, set] = useState<Values>({});
  const field = fields(v, set);
  const costs = [v.storage, v.handling];
  const outcome = storage(net, kg, v.price, v.loss, costs);
  const days = Number(v.days?.replace(/[০-৯]/g, (d) => String("০১২৩৪৫৬৭৮৯".indexOf(d))));
  return (
    <details className="income">
      <summary>{t("এখন বিক্রি নাকি সংরক্ষণ?", "Sell now or store?")}</summary>
      <p>
        {t(
          "আপনার অনুমান, ভবিষ্যৎ দর নিশ্চিত নয়। পরে বিক্রির সব খরচ দিন।",
          "Your scenario only. Future prices are uncertain. Include all later selling costs."
        )}
      </p>
      {field("days", t("দিন", "Days"))}
      {field("storage", t("সংরক্ষণ খরচ (৳)", "Storage (৳)"))}
      {field("handling", t("পরের ভাড়া ও অন্যান্য খরচ (৳)", "Later transport and handling (৳)"))}
      {field("loss", t("ওজন কমবে (%)", "Loss (%)"))}
      {field("price", t("ভবিষ্যৎ দর (৳/কেজি)", "Future price (৳/kg)"))}
      {outcome && Number.isInteger(days) && days > 0 && days <= 365 ? (
        <output>
          {n(outcome.kg)} {t("কেজি · মোট", "kg · gross")} {m(outcome.gross)} · {t("হাতে", "Net")}{" "}
          {m(outcome.net)} · {t("পার্থক্য", "Difference")} {m(outcome.delta)}
          <p>
            {t("আজকের সমান পেতে ন্যূনতম দর", "To match today, minimum per kg")} {m(outcome.floor)}
          </p>
          <p>
            {t("দর এক টাকা কমলে পার্থক্য", "Difference at ৳1/kg less")}{" "}
            {m(storage(net, kg, Math.max(0, difference(v.price, 1).delta), v.loss, costs)?.delta)}
          </p>
          {decimal(v.loss) < 99 && (
            <p>
              {t("ওজন আরও এক শতাংশ পয়েন্ট কমলে পার্থক্য", "Difference at one more percentage point of loss")}{" "}
              {m(storage(net, kg, v.price, sum([v.loss, 1]), costs)?.delta)}
            </p>
          )}
        </output>
      ) : (
        <p>{t("সঠিক তথ্য দিন। খরচ না হলে ০ লিখুন।", "Enter valid values, including zero for no cost.")}</p>
      )}
    </details>
  );
}

type Link = { values: Values; ids: string[]; at: string; signature: string };
type Links = Record<string, Link>;
type Props = { pickup?:string; variety?:string; lot: string; id: string; terms?: Values | null; orders?: Order[]; order?: Order };
const eventName = "income-links";
function read(key: string): Links {
  const parsed = JSON.parse(localStorage.getItem(key) ?? "{}");
  if (
    !parsed ||
    typeof parsed !== "object" ||
    Array.isArray(parsed) ||
    Object.values(parsed).some(
      (x: Link) =>
        !Array.isArray(x?.ids) ||
        !x.values ||
        !Object.values(x.values).every((v) => typeof v === "string") ||
        !x.ids.every((id) => typeof id === "string")
    )
  )
    throw Error();
  return parsed;
}
export function Income(props: Props) {
  const { user } = useAuth();
  const { t } = useCopy();
  const [open, set] = useState(false);
  if (!user || !props.lot) return null;
  return (
    <details className="income" onToggle={(e) => set(e.currentTarget.open)}>
      <summary>{t("লাভ–ক্ষতি ও স্থানীয় দর", "Profit and local quote")}</summary>
      {open && <Review key={user.id + props.id} {...props} uid={user.id} />}
    </details>
  );
}

function Review({ pickup,variety,lot, id, terms, orders, order, uid }: Props & { uid: string }) {
  const { t, n, m, bn } = useCopy();
  const key = "alusathi-income-v1-" + uid;
  const [book, setBook] = useState<Order[]>();
  const fetchBook = !orders;
  const [links, setLinks] = useState<Links>({});
  const [edit, change] = useState("");
  const [v, set] = useState<Values>({});
  const [ids, select] = useState<string[]>([]);
  const [failed, fail] = useState(false);
  useEffect(() => {
    let live = true;
    function reload() {
      try {
        setLinks(read(key));
        fail(false);
      } catch {
        fail(true);
      }
    }
    reload();
    const timer=setInterval(reload,60000);
    if (fetchBook)
      void rpc<Book>("book")
        .then((b) => {
          if (live) setBook(b.orders);
        })
        .catch(() => {});
    const events = ["storage", eventName, ledgerEvent, "focus"];
    events.forEach((e) => window.addEventListener(e, reload));
    return () => {
      clearInterval(timer);
      live = false;
      events.forEach((e) => window.removeEventListener(e, reload));
    };
  }, [key, fetchBook]);
  const expenses = readNotebookLedger(ledgerKey(uid))
    .filter((x) => x.type === "expense")
    .filter((x) => x.date <= notebookToday());
  const poolKey = "crop-" + lot,
    costKey = "sale-" + id,
    refKey = "local-" + id;
  const pool = links[poolKey],
    paid = links[costKey],
    local = links[refKey];
  const available = (k: string, x: string, all: Links) =>
    !Object.entries(all).some(([name, l]) => name !== k && l.ids.includes(x));
  function cost(link?: Link) {
    if (!link) return null;
    if (!link.ids.length) return link.values.zero === "yes" ? 0 : null;
    if (link.ids.some((x) => !available(link === pool ? poolKey : costKey, x, links))) return null;
    return linkedCost(link.ids, expenses);
  }
  const sales = (orders ?? book)
    ?.filter((p) => p.seller_id === uid && p.lot_id === lot && p.kg != null)
    .sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id));
  const entries = sales?.map((p) => ({ id: p.id, kg: p.kg }));
  const remaining = entries && pool ? allocate(cost(pool), pool.values.harvest, entries) : null;
  const simulated =
    entries && pool && order?.kg == null
      ? allocate(cost(pool), pool.values.harvest, [
          ...entries,
          { id, kg: order?.agreed_quantity_kg ?? terms?.quantity },
        ])
      : null;
  const production = order?.kg != null ? remaining?.shares[order.id] : simulated?.shares[id];
  const expected = terms ? quote(terms) : null;
  const kg = order?.kg ?? order?.agreed_quantity_kg ?? terms?.quantity;
  const paidCost = cost(paid);
  const actual = order ? reconcile(order, paid?.values.complete === "yes" ? paidCost : null, paidCost) : null;
  const accepted = order?.kg != null;
  const calc = accepted
    ? sale(
        order.kg,
        order.settled_price ?? order.price_kg,
        [actual?.net == null ? null : paidCost],
        production
      )
    : sale(kg, terms?.price, [expected?.cost], production);
  const signature=comparisonBasis(lot,terms,order,paidCost,pickup,variety);
  const base =
    local && !order?.disputed && currentReference(local.at) && local.values.same === "yes" && local.signature === signature
      ? sale(kg, local.values.price, [local.values.cost])
      : null;
  const field = fields(v, set);
  function start(k: string) {
    change(k);
    set({ ...links[k]?.values, same: "", zero: "", complete: "" });
    select((links[k]?.ids ?? []).filter((id) => expenses.some((r) => r.id === id)));
  }
  const reference = edit === refKey;
  const crop = edit === poolKey;
  const valid = reference
    ? v.source?.trim() && sale(kg, v.price, [v.cost])?.net != null && decimal(v.price) > 0
    : (ids.length || v.zero === "yes") &&
      ids.every((x) => expenses.some((r) => r.id === x)) &&
      (!crop || (v.field?.trim() && v.cycle?.trim() && allocate(0, v.harvest, entries ?? [])));
  function save(remove = false) {
    try {
      const next = read(key);
      if (JSON.stringify(next) !== JSON.stringify(links) || ids.some((x) => !available(edit, x, next)))
        throw Error();
      if (remove) delete next[edit];
      else next[edit] = { values: v, ids, signature, at: new Date().toISOString() };
      localStorage.setItem(key, JSON.stringify(next));
      window.dispatchEvent(new Event(eventName));
      change("");
    } catch {
      fail(true);
    }
  }
  const check = (name: string, label: string) => (
    <label>
      <input
        type="checkbox"
        checked={v[name] === "yes"}
        onChange={(e) => set({ ...v, [name]: e.target.checked ? "yes" : "" })}
      />
      {label}
    </label>
  );
  function delta(result: ReturnType<typeof sale>, name: string) {
    const d = difference(result?.net, base?.net);
    return (
      d && (
        <p>
          {name} · {m(d.delta)} {d.percent != null && "(" + n(d.percent) + "%)"} ·{" "}
          {t("খরচের পার্থক্য", "Cost difference")} {m(difference(result.cost, base.cost)?.delta)}
        </p>
      )
    );
  }
  if (failed)
    return (
      <p role="alert">
        {t("তথ্য পড়া বা রাখা যায়নি। আবার খুলুন।", "Could not read or save. Reopen to retry.")}
      </p>
    );
  return (
    <div>
      <p>{t("এই ডিভাইসের খাতা · একই খরচ একবারই ধরুন।", "This device’s Khata · count each cost once.")}</p>
      {order && (
        <>
          <p>
            {t("চুক্তি অনুযায়ী আনুমানিক খরচ ও প্রাপ্তি", "Original estimated cost and proceeds")}{" "}
            {m(expected?.cost)} · {m(expected?.net)}
          </p>
          <p>
            {t("খাতায় পরিশোধিত বিক্রির খরচ", "Selling expenses paid in Khata")} {m(paidCost)} ·{" "}
            {t("এখন হাতে (বিক্রির খরচ বাদে)", "Cash after selling costs")} {m(actual?.cash)}
          </p>
          <p>
            {t("গৃহীত আলুর মোট দাম", "Accepted gross")} {m(order.payable)} · {t("খরচ বাদে", "Net")}{" "}
            {m(actual?.net)} · {t("ক্রেতার বাকি", "Outstanding")} {m(actual?.balance)}
          </p>
          {accepted && (
            <p>
              {t("চুক্তি থেকে পরিবর্তন", "Change from agreement")} · {n(difference(order.kg, kg)?.delta)} kg ·{" "}
              {t("দর", "Rate")} {m(difference(order.settled_price ?? order.price_kg, order.price_kg)?.delta)}{" "}
              · {t("খরচ", "Expenses")} {m(difference(calc?.cost, expected?.cost)?.delta)} · {t("নিট", "Net")}{" "}
              {m(difference(actual?.net, expected?.net)?.delta)}
            </p>
          )}
          {order.kg != null && order.kg < order.agreed_quantity_kg && (
            <p>
              {t("চুক্তির চেয়ে কম গৃহীত", "Short of agreed quantity")}{" "}
              {n(difference(order.agreed_quantity_kg, order.kg).delta)} kg
            </p>
          )}
          {order.disputed && (
            <strong>{t("বিরোধ চলছে, হিসাব চূড়ান্ত নয়।", "Disputed, provisional figures.")}</strong>
          )}
          <button type="button" onClick={() => start(costKey)}>
            {t("বিক্রির খরচ মিলান", "Match paid selling expenses")}
          </button>
        </>
      )}
      {fetchBook && !book && (
        <p>
          {t(
            "বিক্রির ইতিহাস পাওয়া যায়নি। সংযোগ দেখে আবার খুলুন।",
            "Sale history unavailable. Check connection and reopen."
          )}
        </p>
      )}
      {pool && (
        <p>
          {pool.values.field} · {pool.values.cycle} · {m(cost(pool))} /{" "}
          {n(Number(pool.values.harvest?.replace(/[০-৯]/g, (d) => String("০১২৩৪৫৬৭৮৯".indexOf(d)))))} kg ·{" "}
          {t("এখনও বরাদ্দ হয়নি", "Unallocated")} {m(remaining?.left)} · {n(remaining?.remaining)} kg
        </p>
      )}
      {pool && entries?.length > 0 && remaining && (
        <details>
          <summary>{t("চাষের খরচের ভাগ", "Allocation history")}</summary>
          {entries.map((row) => (
            <p key={row.id}>
              {row.id.slice(0, 8)} · {n(row.kg)} kg · {m(remaining.shares[row.id])}
            </p>
          ))}
        </details>
      )}
      {calc?.profit != null ? (
        <p>
          <strong>
            {t("আনুমানিক লাভ (+) বা ক্ষতি (−)", "Estimated profit (+) or loss (−)")} {m(calc.profit)}
          </strong>{" "}
          · {m(calc.perKg)}/kg · {t("চাষের অংশ", "Production share")} {m(production)} ·{" "}
          {t("খরচ তুলতে অন্তত", "Break-even")} {m(calc.floor)}/kg
        </p>
      ) : (
        <p>
          {t(
            "চাষের খরচ, ফলন, বিক্রির খরচ বা বিক্রির ইতিহাস অসম্পূর্ণ হলে লাভ বলা যায় না।",
            "Profit needs full costs, usable harvest and sale history."
          )}
        </p>
      )}
      <button type="button" onClick={() => start(poolKey)}>
        {t("এই লটের চাষের খরচ মিলান", "Match growing costs for this lot")}
      </button>
      {terms && (
        <>
          {base ? (
            <>
              <p>
                {t("কৃষকের দেওয়া স্থানীয় দর", "Farmer-reported alternative")} · {local.values.source} ·{" "}
                {local.at?.slice(0, 10)} · {t("একই শর্তে", "Matched terms")} ·{" "}
                {m(decimal(local.values.price))}/kg × {n(Number(kg))} kg · {t("হাতে", "Net")} {m(base.net)}
              </p>
              {!accepted && delta(expected, t("আনুমানিক পার্থক্য", "Estimated difference"))}
              {order?.stage === "completed" &&
              !order.disputed &&
              accepted &&
              !order.balance &&
              !order.credit
                ? delta(calc, t("মেটানো বিক্রির পার্থক্য", "Reconciled difference"))
                : order && (
                    <p>{t("সমান পরিমাণে চূড়ান্ত তুলনা নেই।", "No settled like-for-like comparison.")}</p>
                  )}
            </>
          ) : (
            <p>
              {t(
                "তুলনাযোগ্য স্থানীয় দর ছাড়া বাড়তি আয় জানা যায় না।",
                "Income impact unknown without a comparable quote."
              )}
            </p>
          )}
          {local && (order?.disputed || local.signature!==signature) && <p>{t("শর্ত বদলেছে। স্থানীয় দর আবার যাচাই করুন।","Terms changed. Review the local quote.")}</p>}
          {local && !currentReference(local.at) && <p>{t("স্থানীয় দর পুরনো। নতুন দর দিন।","Local quote expired. Refresh it to compare.")}</p>}
          <button type="button" onClick={() => start(refKey)}>
            {t("স্থানীয় ক্রেতার দর", "Local buyer quote")}
          </button>
        </>
      )}
      {edit && (
        <fieldset>
          {reference ? (
            <>
              {field("source", t("দরের উৎস ও শর্ত", "Quote source and assumptions"), true)}
              {field("price", t("স্থানীয় দর (৳/কেজি)", "Local price (৳/kg)"))}
              {field("cost", t("স্থানীয় বিক্রির সব খরচ (৳)", "All local sale costs (৳)"))}
              {check(
                "same",
                t(
                  "একই আলু, মান, পরিমাণ, সময়, স্থান বা ভাড়া সমন্বয় ও একই পেমেন্ট শর্তে পাওয়া আসল দর।",
                  "Real quote, same lot, grade, weight, period, location or adjusted freight and payment terms."
                )
              )}
            </>
          ) : (
            <>
              {crop ? (
                <>
                  {field("field", t("জমির পরিচয়", "Field"), true)}
                  {field("cycle", t("আলুর মৌসুম ও জাত", "Potato season and variety"), true)}
                  {field(
                    "harvest",
                    t("এই লটের মোট ব্যবহারযোগ্য ফলন (কেজি)", "Total usable harvest for this lot (kg)")
                  )}
                </>
              ) : (
                check("complete", t("বিক্রির সব খরচ মেটানো হয়েছে", "All selling expenses are paid"))
              )}
              <p>
                {crop
                  ? t(
                      "শুধু এই লটের সব চাষের খরচ বাছুন। ভাগ করা খরচ আগে খাতায় আলাদা করুন।",
                      "Select all growing expenses for this lot only. Split shared costs in Khata first."
                    )
                  : t("শুধু এই বিক্রির পরিশোধিত খরচ বাছুন।", "Only paid expenses for this sale.")}
              </p>
              {expenses
                .filter((r) => available(edit, r.id, links))
                .map((r) => (
                  <label key={r.id}>
                    <input
                      type="checkbox"
                      checked={ids.includes(r.id)}
                      onChange={(e) =>
                        select(e.target.checked ? [...ids, r.id] : ids.filter((x) => x !== r.id))
                      }
                    />
                    {r.date} · {categories[r.category as keyof typeof categories]?.[bn ? 0 : 1] ?? r.category}{" "}
                    {r.note} · {m(r.amount)}
                  </label>
                ))}
              {!ids.length && check("zero", t("খরচ শূন্য নিশ্চিত করছি", "Confirm zero cost"))}
            </>
          )}
          <button type="button" disabled={!valid || (reference && v.same !== "yes")} onClick={() => save()}>
            {t("মিলিয়ে রাখুন", "Save match")}
          </button>
          {links[edit] && (
            <button type="button" onClick={() => save(true)}>
              {t("সংযোগ সরান", "Unlink")}
            </button>
          )}
          <button type="button" onClick={() => change("")}>
            {t("বন্ধ", "Close")}
          </button>
        </fieldset>
      )}
    </div>
  );
}
