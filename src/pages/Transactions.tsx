import {Income} from "@/components/Income";
import Coordination from "@/components/Coordination";
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { useLanguage } from "@/contexts/LanguageContext";
import { useAuth } from "@/contexts/AuthContext";
import { draw, normalize, rpc, type Book, type Order } from "./settlement";
import "./transactions.css";

const categories = {
  weight: "ওজনে ভুল",
  damage: "ক্ষতিগ্রস্ত আলু",
  quality: "গুণমান",
  price: "দামে ভুল",
  missing: "টাকা পাইনি",
  partial: "আংশিক পরিশোধ",
  late: "সংগ্রহে দেরি",
  confirmation: "ভুল পেমেন্ট তথ্য",
  other: "অন্যান্য",
};
const actions: Record<string, string> = {
  list: "আলুর লট প্রকাশ করুন",
  offer: "দর পাঠান",
  accept: "চুক্তি করুন",
  reject: "ফিরিয়ে দিন",
  withdraw: "দর তুলে নিন",
  collect: "সংগ্রহের তথ্য দিন",
  receive: "ওজন নিশ্চিত করুন",
  restock: "মজুতের হিসাব নিশ্চিত করুন",
  return_delivery: "ওজন সংশোধনে ফেরত দিন",
  pay: "পেমেন্টের তথ্য দিন",
  refund: "ফেরতের তথ্য দিন",
  confirm: "টাকা পেয়েছি",
  discrepancy: "অমিল জানান",
  complete: "লেনদেন শেষ করুন",
  open: "সমস্যা জানান",
  attach: "প্রমাণ যোগ করুন",
  erase: "ছবি মুছুন",
  reply: "উত্তর দিন",
  escalate: "পর্যালোচনা চান",
  propose: "সমাধানের প্রস্তাব দিন",
  agree: "প্রস্তাবে রাজি",
  decline: "প্রস্তাবে আপত্তি",
  withdraw_case: "অভিযোগ তুলে নিন",
  review: "মূল্যায়ন দিন",
  flag: "অভিযোগ করুন",
  moderate: "সিদ্ধান্ত সংরক্ষণ করুন",
};
const states: Record<string, string> = {
  ...categories,
  awaiting: "উত্তরের অপেক্ষায়",
  review: "পর্যালোচনায়",
  proposed: "সমাধানের প্রস্তাব",
  escalated: "প্রশাসকের অপেক্ষায়",
  resolved: "সমাধান হয়েছে",
  withdrawn: "তুলে নেওয়া হয়েছে",
  reported: "জানানো হয়েছে",
  confirmed: "প্রাপ্তি নিশ্চিত",
  disputed: "অমিল আছে",
  completed: "সম্পন্ন",
  agreed: "চুক্তি হয়েছে",
  collected: "সংগ্রহ নিশ্চিত",
  collection_reported: "ওজন নিশ্চিত করা বাকি",
  flagged: "অভিযোগ এসেছে",
  visible: "প্রকাশিত",
  hidden: "লুকানো",
  restored: "পুনর্বহাল",
  returned: "ফেরত",
  cash: "নগদ",
  bank: "ব্যাংক",
  pickup: "সংগ্রহের দিন",
  "7days": "সংগ্রহের ৭ দিন পর",
};
const english: Record<string, string> = {
  pay: "Report payment",
  receive: "Confirm weight",
  confirm: "Confirm receipt",
  agree: "Accept settlement",
  accept: "Accept agreement",
  list: "Publish lot",
  open: "Report problem",
  discrepancy: "Report discrepancy",
  collect: "Record delivery",
  review: "Submit review",
  flag: "Flag review",
  refund: "Report refund",
  complete: "Complete transaction",
  restock: "Confirm stock decision",
  return_delivery: "Return for correction",
  missing: "Missing payment",
  confirmation: "Incorrect confirmation",
  pickup: "At pickup",
  "7days": "7 days after pickup",
};
const methods = ["cash", "bKash", "Nagad", "Rocket", "bank"];
function useCopy() {
  const { language } = useLanguage(),
    bn = language === "bn";
  const n = (v: number) =>
    v == null ? "—" : v.toLocaleString(bn ? "bn-BD" : "en-IN", { maximumFractionDigits: 3 });
  return {
    t: (b: string, e: string) => (bn ? b : e),
    n,
    money: (v: number) => (v == null ? "—" : "৳" + n(v)),
    stamp: (v: string) =>
      v
        ? new Date(v).toLocaleString(bn ? "bn-BD" : "en-GB", {
            dateStyle: "medium",
            timeStyle: "short",
            timeZone: "Asia/Dhaka",
          })
        : "—",
    label: (v: string, isAction = false) =>
      bn
        ? (isAction ? actions : states)[v] || v
        : (isAction || !(v in actions) ? english[v] : null) || v?.replace(/_/g, " "),
  };
}
function Photo({ id }: { id: string }) {
  const el = useRef<HTMLCanvasElement>(null),
    [state, set] = useState("idle"),
    { t } = useCopy();
  async function inspect() {
    set("loading");
    try {
      const data = await rpc<string>("photo", { p_photo: id });
      if (el.current) draw(el.current, data);
      set("shown");
    } catch {
      set("error");
    }
  }
  return (
    <div>
      <button type="button" disabled={state === "loading"} onClick={inspect}>
        {state === "error" ? t("আবার চেষ্টা", "Retry") : t("ছবি দেখুন", "View photo")}
      </button>
      <canvas
        aria-label={t("প্রমাণের ছবি", "Case evidence")}
        ref={el}
        width={320}
        height={240}
        hidden={state !== "shown"}
      />
    </div>
  );
}
export default function Transactions() {
  const { user, loading } = useAuth(),
    { language, setLanguage } = useLanguage(),
    { t } = useCopy();
  return (
    <main className="tx" lang={language}>
      <header>
        <Link to="/">আলুসাথী</Link>
        <a href="/farmer#my-listings">{t("কৃষক", "Farmer")}</a>
        <a href="/marketplace/buyer.html">{t("ক্রেতা", "Buyer")}</a>
        <button onClick={() => setLanguage(language === "bn" ? "en" : "bn")}>
          {language === "bn" ? "EN" : "বাংলা"}
        </button>
      </header>
      <h1>{t("লেনদেন ও বাকি টাকা", "Transactions and balances")}</h1>
      <p>
        {t(
          "এখানে শুধু বাইরের লেনদেনের তথ্য রাখা হয়। আলুসাথী টাকা পাঠায় না বা ব্যাংকের পক্ষে যাচাই করে না। পিন বা ওটিপি দেবেন না।",
          "Records only. AluSathi does not transfer or verify funds. Never enter PINs or OTPs."
        )}
      </p>
      {loading ? (
        <p role="status">{t("অপেক্ষা করুন…", "Loading…")}</p>
      ) : user ? (
        <Ledger key={user.id} uid={user.id} />
      ) : (
        <Link to="/account?next=transactions">{t("অ্যাকাউন্টে লগইন করুন", "Sign in to your account")}</Link>
      )}
    </main>
  );
}
function Ledger({ uid }: { uid: string }) {
  const { t, label, n, money, stamp } = useCopy();
  const [book, setBook] = useState<Book>(),
    [selected, select] = useState(new URLSearchParams(location.search).get("order")||""),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState("");
  const [filter, setFilter] = useState(location.search.includes("cases") ? "all_cases" : ""),
    [search, setSearch] = useState("");
  const lock = useRef(false),
    dirty = useRef(false),
    seq = useRef(0);
  const error = useRef<HTMLDivElement>(null);
  const refresh = useCallback(async (quiet = false) => {
    const version = ++seq.current;
    try {
      const b = await rpc<Book>("book");
      if (version === seq.current && (!quiet || !dirty.current)) {
        setBook(b);
        if (!quiet) setNotice("");
      }
    } catch {
      if (version === seq.current) setNotice("failed");
    }
  }, []);
  useEffect(() => {
    void refresh();
    const timer = setInterval(() => {
      if (!lock.current && !dirty.current && !document.hidden) void refresh(true);
    }, 15000);
    return () => {
      clearInterval(timer);
    };
  }, [refresh]);
  const casesOnly = book?.admin && filter;
  const orders =
    book?.orders.filter((o) => {
      const pending = o.reviews.some((r) => r.state === "flagged");
      return (
        (!casesOnly ||
          (filter === "all_cases"
            ? o.cases.length || pending
            : filter === "flagged"
            ? pending
            : o.cases.some((c) => (filter === "expired" ? c.expired : c.state === filter)))) &&
        [o.id, o.variety, o.seller_id, o.buyer_id, ...o.cases.map((c) => c.id)]
          .join(" ")
          .toLowerCase()
          .includes(search.toLowerCase().trim())
      );
    }) || [];
  const p = orders.find((o) => o.id === selected) || orders[0];
  useEffect(() => {
    if (p?.id && !selected) select(p.id);
  }, [p?.id, selected]);
  const buyer = p?.buyer_id === uid,
    seller = p?.seller_id === uid,
    participant = buyer || seller;
  const moderator = book?.admin && !participant;
  const attention = (o: Order) =>
    (o.buyer_id === uid || o.seller_id === uid) &&
    o.reports.some((r) => r.status === "reported" && r.refund === (o.buyer_id === uid));
  const pending = p?.reports.find((r) => r.status === "reported");
  const closed = p?.stage === "completed" || p?.stage==="cancelled",
    delivery = p?.delivery;
  const rejected = delivery?.status==="confirmed" && p.kg!=null ? Number((delivery.received_kg-p.kg).toFixed(3)) : 0;
  const trust = (u: Order["buyer"]) => (
    <small>
      {t("সম্পন্ন", "Completed")} {n(u.completed)} ·{" "}
      {u.reviews
        ? t("গড়", "Average") + " " + n(u.average) + "/5 · " + n(u.reviews) + " " + t("মূল্যায়ন", "reviews")
        : t("মূল্যায়নের তথ্য নেই", "No ratings yet")}
    </small>
  );
  async function submit(
    e: FormEvent<HTMLFormElement>,
    action: string,
    extra: Record<string, unknown>,
    trade: boolean
  ) {
    e.preventDefault();
    if (lock.current) return;
    const form = e.currentTarget,
      fields = new FormData(form),
      file = fields.get("file");
    fields.delete("file");
    lock.current = true;
    setBusy(true);
    seq.current++;
    setNotice("");
    try {
      const data: Record<string, unknown> = { ...extra, ...Object.fromEntries(fields) };
      if (action==="restock") data.inspected = fields.has("inspected");
      if (file instanceof File) data.pixels = await normalize(file);
      const key = (form.dataset.key ||= crypto.randomUUID());
      await rpc(trade ? "trade" : action === "restock" ? "restock" : "action", {
        p_key: key,
        ...(action !== "restock" && { p_action: action }),
        p_data: data,
        ...(!trade && { p_id: p.id, p_version: p.version }),
      });
      form.reset();
      const panel = form.closest("details");
      if (panel) panel.open = false;
      if (trade) form.closest(".tx-tools")?.querySelector("details")?.removeAttribute("open");
      delete form.dataset.key;
      dirty.current = false;
      const b = await rpc<Book>("book");
      setNotice("saved");
      setBook(b);
      if (action === "accept") {
        select(b.orders[0]?.id || "");
        setFilter("");
        setSearch("");
      }
      if (action === "list" || action === "offer") error.current?.focus();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "";
      setNotice(["file", "stale", "invalid"].includes(msg) ? msg : "failed");
      requestAnimationFrame(() => error.current?.focus());
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  const command = (
    action: string,
    fields?: ReactNode,
    extra: Record<string, unknown> = {},
    trade = false
  ) => (
    <form
      data-action={action}
      onInput={(e) => {
        dirty.current = true;
        delete e.currentTarget.dataset.key;
      }}
      onSubmit={(e) => void submit(e, action, extra, trade)}
    >
      {fields}
      <button type="submit" disabled={busy}>
        {label(action, true)}
      </button>
    </form>
  );
  const reason = (optional = false) => (
    <label>
      {optional ? t("মন্তব্য (ঐচ্ছিক)", "Feedback (optional)") : t("কারণ লিখুন", "Explanation")}
      <textarea required={!optional} name="reason" maxLength={300} />
    </label>
  );
  const kg = t("কেজি", "kg");
  const weight = (title: string, max?: number, optional = false, allowZero = optional) => (
    <label>
      {title} ({kg})
      <input
        name="quantity"
        inputMode="decimal"
        required={!optional}
        type="number"
        step=".001"
        min={allowZero ? 0 : 0.001}
        max={max}
      />
    </label>
  );
  const amount = (max?: number, optional = false) => (
    <label>
      {t("টাকা", "Amount")} ৳
      <input
        name="amount"
        inputMode="decimal"
        type="number"
        required={!optional}
        min=".01"
        step=".01"
        max={max}
      />
    </label>
  );
  const method = (
    <label>
      {t("পদ্ধতি", "Method")}
      <select name="method">
        {methods.map((m) => (
          <option value={m} key={m}>
            {label(m)}
          </option>
        ))}
      </select>
    </label>
  );
  const date = (future = false) => (
    <label>
      {t("তারিখ", "Date")}
      <input
        name="date"
        type="date"
        defaultValue={book?.today}
        min={future ? book?.today : undefined}
        max={future ? undefined : book?.today}
        required
      />
    </label>
  );
  const stats = (o: Order) =>
    o.stage==="cancelled"?t("বাতিল","Cancelled"):o.credit > 0
      ? t("ফেরত বাকি", "Refund due")
      : o.overdue
      ? t("সময় পেরিয়েছে", "Overdue")
      : o.stage === "completed"
      ? label(o.stage)
      : o.balance === 0
      ? t("পুরো পরিশোধিত", "Fully paid")
      : o.net > 0
      ? t("আংশিক পরিশোধিত", "Partially paid")
      : o.kg != null
      ? t("অপরিশোধিত", "Unpaid")
      : label(o.stage);
  const notices: Record<string, string> = {
    failed: t("সংযোগ হয়নি। আবার চেষ্টা করুন।", "Connection lost. Retry."),
    file: t("সর্বোচ্চ ৫ এমবি ছবি দিন।", "Use a valid image up to 5 MB."),
    stale: t("তথ্য বদলেছে। হালনাগাদ করে আবার দেখুন।", "Record changed. Refresh and review."),
    invalid: t("তথ্য, অনুমতি ও আগের রেকর্ড দেখুন।", "Check the details, permissions and existing records."),
    saved: t("সংরক্ষিত হয়েছে।", "Saved."),
  };
  return (
    <>
      <div className="tx-notice" ref={error} tabIndex={-1} role="status">
        {busy || (!book && !notice) ? t("অপেক্ষা করুন…", "Loading…") : notices[notice]}
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            dirty.current = false;
            void refresh();
          }}
        >
          {t("হালনাগাদ করুন", "Refresh")}
        </button>
      </div>
      {book && (
        <Coordination admin={book.admin} orders={book.orders} refresh={refresh}/>
      )}
      {book && (
        <section className="tx-tools">
          {book.admin && (
            <>
              <Link to="/admin">{t("অ্যাডমিন", "Admin")}</Link>
              <label>
                {t("অভিযোগের অবস্থা", "Case status")}
                <select value={filter} onChange={(e) => setFilter(e.target.value)}>
                  <option value="">{t("সব", "All")}</option>
                  <option value="all_cases">{t("সব অভিযোগ", "All cases")}</option>
                  <option value="expired">{t("সময় পেরিয়েছে", "Overdue")}</option>
                  {["awaiting", "review", "proposed", "escalated", "resolved", "withdrawn", "flagged"].map(
                    (s) => (
                      <option value={s} key={s}>
                        {label(s)}
                      </option>
                    )
                  )}
                </select>
              </label>
            </>
          )}
          <label>
            {t("লেনদেন, জাত বা অভিযোগের নম্বর", "Find by transaction, variety or case")}
            <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} />
          </label>
          <details>
            <summary>{t("নতুন চুক্তি", "New agreement")}</summary>
            <p>
              {t(
                "শুধু চুক্তির জন্য লট দিন। ক্রেতা নিজে আলু সংগ্রহ করবেন।",
                "List for an agreement. Buyer arranges pickup."
              )}
            </p>
            {command(
              "list",
              <>
                <label>
                  {t("জাত", "Variety")}
                  <input name="variety" maxLength={60} required />
                </label>
                <label>
                  {t("জেলা", "District")}
                  <input name="district" required maxLength={60} />
                </label>
                {weight(t("পরিমাণ", "Quantity"), 1000000)}
              </>,
              {},
              true
            )}
            {book.lots.map((l) => (
              <details key={l.id}>
                <summary>
                  {l.variety} · {l.district} · {n(l.available)} {kg}
                </summary>
                <p>
                  {t("কৃষক", "Farmer")} {l.seller} {trust(l.trust)}
                </p>
                {l.seller !== uid &&
                  command(
                    "offer",
                    <>
                      {weight(t("পরিমাণ", "Quantity"), l.available)}
                      <label>
                        {t("প্রতি কেজি", "Price/kg")} ৳
                        <input type="number" name="price" step=".01" min=".01" max="100000" required />
                      </label>
                      {date(true)}
                      {method}
                      <label>
                        {t("টাকা দেওয়ার সময়", "Payment due")}
                        <select name="timing">
                          <option value="pickup">{label("pickup")}</option>
                          <option value="7days">{label("7days")}</option>
                        </select>
                      </label>
                    </>,
                    { lot: l.id },
                    true
                  )}
              </details>
            ))}
          </details>
          {book.offers.map((o) => (
            <section key={o.id}>
              <h2>
                {o.variety} · {n(o.quantity)} {kg} × {money(o.price)}
              </h2>
              <p>
                {t("ক্রেতা", "Buyer")} {o.buyer} {trust(o.trust)}
              </p>
              <p>
                {t("ক্রেতা নেবেন", "Buyer pickup")} {o.date} · {label(o.method)} · {label(o.timing)}
              </p>
              {(o.seller === uid ? ["accept", "reject"] : ["withdraw"]).map((a) => (
                <div key={a}>{command(a, null, { id: o.id, version: o.version }, true)}</div>
              ))}
            </section>
          ))}
          {!orders.length && <p>{t("কোনো লেনদেন পাওয়া যায়নি।", "No transactions found.")}</p>}
          {orders.map((o) => (
            <button
              key={o.id}
              aria-pressed={p?.id === o.id}
              onClick={() => {
                select(o.id);
                dirty.current = false;
                setNotice("");
              }}
            >
              {o.variety} · {o.id.slice(0, 8)} · {stats(o)} {o.disputed && label("disputed")}{" "}
              {attention(o) && t("প্রাপ্তি যাচাই করুন", "Check receipt")}
            </button>
          ))}
        </section>
      )}
      {p && (
        <article key={p.id}>
          <section className="tx-receipt">
            <h2>
              {t("আলু", "Potato")} · {p.variety} · {stats(p)}
            </h2>
            <small>
              {p.id} · {stamp(p.created_at)}
            </small>
            <dl>
              {(
                [
                  [t("মোট মূল্য", "Payable"), p.payable],
                  [t("পরিশোধিত", "Net confirmed"), p.net],
                  [t("বাকি টাকা", "Outstanding"), p.balance],
                ] as [string, number][]
              ).map(([k, v]) => (
                <div key={k}>
                  <dt>{k}</dt>
                  <dd>{money(v)}</dd>
                </div>
              ))}
            </dl>
            <p>
              {t("শেষ তারিখ", "Due")} {p.due_on || "—"} · {label(p.method)}{" "}
              {p.credit > 0 && (
                <strong>
                  {t("ফেরত বাকি", "Refund due")} {money(p.credit)}
                </strong>
              )}
            </p>
            <p>
              {t("চুক্তি", "Agreed")} {n(p.agreed_quantity_kg)} {kg} × {money(p.price_kg)} ={" "}
              {money(p.agreed_value)} · {t("গৃহীত", "Accepted")} {n(p.kg)} {kg}{" "}
              {p.settled_price != null && <> × {money(p.settled_price)}</>}
            </p>
            {seller && p.stage!=="cancelled" && <Income lot={p.lot_id} id={p.dialog_id||p.id} order={p} terms={p.estimate} orders={book.orders}/>}
            {delivery && (
              <p>
                {delivery.collected_on} · {t("সংগ্রহ", "Delivered")} {n(delivery.received_kg)} {kg} ·{" "}
                {t("প্রথমে বাতিল", "Originally rejected")} {n(delivery.rejected_kg)} {kg} ·{" "}
                {label(delivery.status)}
              </p>
            )}
            {seller && rejected>0 && <section className="tx-stock">
              <h3>{t("বাতিল আলু","Rejected potatoes")} · {n(rejected)} {kg}</h3>
              {p.restocked_kg!=null ?
                <p>{t("মজুতে ফিরেছে","Restocked")} {n(p.restocked_kg)} {kg} · {t("আলাদা রাখা হয়েছে","Kept aside")} {n(rejected-p.restocked_kg)} {kg}</p>
                : p.stage!=="completed" || p.disputed ?
                <p>{t("লেনদেন ও অভিযোগ নিষ্পত্তির পর মজুত ঠিক করুন।","Review this stock after settlement and dispute resolution.")}</p>
                : command("restock",<>
                  <p>{t("ফেরত পাওয়া আলু পরীক্ষা করুন। বিক্রির উপযোগী পরিমাণই তালিকায় ফিরবে। কিছুই না হলে ০ লিখুন। একবারই নিশ্চিত করা যাবে।","Inspect returned stock. Restore only saleable kg to this lot. Enter 0 to keep all aside. This is a one-time decision.")}</p>
                  {weight(t("মজুতে ফেরাব","Return to stock"),rejected,false,true)}
                  <label><input name="inspected" type="checkbox" value="true" required />{t("পরিমাণ যাচাই করেছি","I checked the quantity")}</label>
                </>)}
            </section>}
            <p>
              {t("কৃষক", "Farmer")} {p.seller_id} {trust(p.seller)}
            </p>
            <p>
              {t("ক্রেতা", "Buyer")} {p.buyer_id} {trust(p.buyer)}
            </p>
            <small>
              {t(
                "শুধু সম্পন্ন লেনদেনের মূল্যায়ন। পরিচয়ের প্রমাণ নয়।",
                "Completed trades only. No identity check."
              )}
            </small>
            <p>
              {t("অভিযোগের অবস্থা", "Dispute status")} ·{" "}
              {p.disputed ? label("disputed") : t("খোলা অভিযোগ নেই", "No open case")}
            </p>
            <button onClick={() => window.print()}>{t("বিবরণ প্রিন্ট করুন", "Print record")}</button>
          </section>
          {participant && !closed && (
            <section>
              {seller && p.stage === "agreed" && (
                <p>{t("ক্রেতার সংগ্রহের তথ্যের অপেক্ষায়।", "Waiting for the buyer’s delivery report.")}</p>
              )}
              {buyer && p.stage === "collection_reported" && (
                <p>{t("কৃষকের ওজন নিশ্চিত করার অপেক্ষায়।", "Waiting for weight confirmation.")}</p>
              )}
              {seller && p.balance > 0 && !pending && (
                <p>{t("ক্রেতার পেমেন্টের অপেক্ষায়।", "Awaiting buyer payment.")}</p>
              )}
              {buyer &&
                p.stage === "agreed" &&
                command(
                  "collect",
                  <>
                    {weight(t("মোট সংগ্রহ", "Total delivered"), p.agreed_quantity_kg)}
                    <label>
                      {t("বাতিল", "Rejected")} ({kg})
                      <input type="number" name="rejected" min="0" step=".001" defaultValue="0" required />
                    </label>
                    {date()}
                  </>
                )}
              {seller && delivery?.status === "reported" && (
                <>
                  {command("receive", null, { target: delivery.id })}
                  <details>
                    <summary>{t("ওজনে ভুল", "Incorrect weight")}</summary>
                    {command("return_delivery", reason(), { target: delivery.id })}
                  </details>
                </>
              )}
              {pending && (
                <p role="status">
                  {attention(p)
                    ? t("টাকা হাতে পেলে তবেই নিশ্চিত করুন।", "Confirm only after receiving funds.")
                    : t("অন্য পক্ষের নিশ্চিতকরণের অপেক্ষায়।", "Waiting for confirmation.")}
                </p>
              )}
              {!pending &&
                ((buyer && p.balance > 0) || (seller && p.credit > 0)) &&
                command(
                  buyer ? "pay" : "refund",
                  <>
                    {amount(buyer ? p.balance : p.credit)}
                    {method}
                    {date()}
                    <label>
                      {t("রেফারেন্স (ঐচ্ছিক, ৫–৬৪ অক্ষর)", "Reference (optional, 5–64 characters)")}
                      <input
                        name="reference"
                        autoComplete="off"
                        pattern="[A-Za-z0-9_\-]{5,64}"
                        maxLength={64}
                      />
                    </label>
                  </>
                )}
              {!pending && !p.disputed && p.balance === 0 && !p.credit && command("complete")}
            </section>
          )}
          <section className="tx-history">
            <h2>{t("লেনদেনের ইতিহাস", "Payment history")}</h2>
            {p.reports.map((r) => (
              <div key={r.id} className="tx-line">
                <strong>
                  {r.refund ? t("কৃষকের ফেরত", "Farmer refund") : t("ক্রেতার পেমেন্ট", "Buyer payment")} ·{" "}
                  {money(r.amount)}
                </strong>
                <p>
                  {r.id.slice(0, 8)} · {r.payment_date} · {label(r.method)} {r.suffix && "••••" + r.suffix} ·{" "}
                  {label(r.status)} {r.confirmed_at && stamp(r.confirmed_at)}
                </p>
                {participant && r.status === "reported" && r.refund === buyer && (
                  <>
                    {command("confirm", null, { target: r.id })}
                    <details>
                      <summary>{label("discrepancy", true)}</summary>
                      {command("discrepancy", reason(), { target: r.id })}
                    </details>
                  </>
                )}
              </div>
            ))}
            {!p.reports.length && <p>{t("এখনো পেমেন্টের তথ্য নেই।", "No reports yet.")}</p>}
            <p>
              {t("প্রাপ্তি নিশ্চিত", "Confirmed")} {money(p.paid)} · {t("ফেরত নিশ্চিত", "Refunded")}{" "}
              {money(p.refunded)}{" "}
              {p.corrected > 0 && (
                <>
                  {" "}
                  · {t("ভুল প্রাপ্তি বাদ", "Reversed in error")} {money(p.corrected)}
                </>
              )}
            </p>
            {participant && (
              <details>
                <summary>{label("open", true)}</summary>
                {command(
                  "open",
                  <>
                    <label>
                      {t("সমস্যার ধরন", "Category")}
                      <select name="category">
                        {Object.keys(categories).map((c) => (
                          <option key={c} value={c}>
                            {label(c)}
                          </option>
                        ))}
                      </select>
                    </label>
                    {reason()}
                    {weight(
                      t("বিতর্কিত পরিমাণ (ঐচ্ছিক)", "Disputed quantity (optional)"),
                      p.agreed_quantity_kg,
                      true
                    )}
                    {amount(undefined, true)}
                  </>
                )}
              </details>
            )}
          </section>
          {p.cases.map((c) => {
            const target = { target: c.id },
              active = !c.resolved_at;
            return (
              <section key={c.id} className="tx-case">
                <h2>
                  {label(c.category)} · {label(c.state)}
                </h2>
                <small>{c.id}</small>
                <p>
                  {t("অভিযোগকারী", "Reported by")}{" "}
                  {c.reported_by === p.buyer_id ? t("ক্রেতা", "Buyer") : t("কৃষক", "Farmer")} · {c.detail}
                </p>
                <p>
                  {c.quantity_kg != null && n(c.quantity_kg) + " " + kg} {c.amount != null && money(c.amount)}
                </p>
                <p>
                  {t("অন্য পক্ষের উত্তর", "Other party’s response")} ·{" "}
                  {c.response || t("এখনও পাওয়া যায়নি", "None yet")}
                </p>
                {c.state === "awaiting" && (
                  <p>
                    {t("উত্তরের সময়সীমা", "Respond by")} {stamp(c.deadline)}{" "}
                    {c.expired && t("সময় পেরিয়েছে। পর্যালোচনা প্রয়োজন।", "Overdue. Review needed.")}
                  </p>
                )}
                {c.photos.map((f) => (
                  <div key={f.id}>
                    <Photo id={f.id} />
                    {!active && f.owner === uid && command("erase", null, { ...target, photo: f.id })}
                  </div>
                ))}
                {participant && active && (
                  <>
                    {command(
                      "attach",
                      <label>
                        {t(
                          "ছবি · ৫ এমবি পর্যন্ত। ব্যক্তিগত তথ্য ঢেকে দিন।",
                          "Photo · up to 5 MB. Cover private details."
                        )}
                        <input required name="file" type="file" accept="image/png,image/jpeg,image/webp" />
                      </label>,
                      target
                    )}
                    {uid !== c.reported_by &&
                      !c.response &&
                      ["awaiting", "escalated"].includes(c.state) &&
                      command("reply", reason(), target)}
                    {uid === c.reported_by && c.state !== "proposed" && (
                      <details>
                        <summary>{label("withdraw_case", true)}</summary>
                        {command("withdraw_case", reason(), target)}
                      </details>
                    )}
                    {c.expired && command("escalate", reason(), target)}
                  </>
                )}
                {moderator &&
                  active &&
                  (c.expired || c.stale || ["review", "escalated"].includes(c.state)) &&
                  command(
                    "propose",
                    <>
                      {p.kg != null &&
                        weight(
                          t(
                            "চূড়ান্ত গৃহীত ওজন (খালি রাখলে অপরিবর্তিত)",
                            "Final accepted weight (blank keeps current)"
                          ),
                          delivery.received_kg,
                          true
                        )}
                      {c.category === "price" && (
                        <label>
                          {t("সংশোধিত দর (ঐচ্ছিক)", "Adjusted price/kg (optional)")}
                          <input type="number" name="price" step=".01" min=".01" max="100000" />
                        </label>
                      )}
                      {c.category === "confirmation" && (
                        <label>
                          {t("ভুল প্রাপ্তি বাতিল", "Reverse mistaken receipt")}
                          <select name="correction">
                            <option value="">{t("পরিবর্তন নেই", "No change")}</option>
                            {p.reports
                              .filter(
                                (r) =>
                                  !r.refund &&
                                  r.status === "confirmed" &&
                                  !p.cases.some((x) => x.state === "resolved" && x.correction === r.id)
                              )
                              .map((r) => (
                                <option key={r.id} value={r.id}>
                                  {r.id.slice(0, 8)} · {money(r.amount)} · {r.payment_date}
                                </option>
                              ))}
                          </select>
                        </label>
                      )}
                      {reason()}
                    </>,
                    target
                  )}
                {["proposed", "resolved"].includes(c.state) && (
                  <>
                    <h3>{t("সমাধানের প্রস্তাব", "Settlement proposal")}</h3>
                    <p>
                      {c.reason} ·{" "}
                      {c.proposed_kg == null
                        ? t("ওজন অপরিবর্তিত", "No weight change")
                        : n(c.proposed_kg) + " " + kg}
                    </p>
                    {c.proposed_price != null && (
                      <p>
                        {t("সংশোধিত দর", "Adjusted price/kg")} {money(c.proposed_price)}
                      </p>
                    )}
                    {c.correction && (
                      <p>
                        {t("ভুল প্রাপ্তি বাতিল", "Reverse mistaken receipt")} {c.correction.slice(0, 8)} ·{" "}
                        {money(p.reports.find((r) => r.id === c.correction)?.amount)}
                      </p>
                    )}
                    {c.stale && (
                      <p>
                        {t(
                          "হিসাব বদলেছে। নতুন প্রস্তাব প্রয়োজন।",
                          "Terms changed. A new proposal is required."
                        )}
                      </p>
                    )}
                    {participant && active && !c.stale && !pending && (
                      <>
                        {c.accepted_by === uid ? (
                          <p>{t("অন্য পক্ষের অপেক্ষায়", "Waiting for other party")}</p>
                        ) : (
                          command("agree", null, target)
                        )}
                        {command("decline", reason(), target)}
                      </>
                    )}
                  </>
                )}
              </section>
            );
          })}
          {(closed || !!p.reviews.length) && (
            <section>
              <h2>{t("মূল্যায়ন", "Reviews")}</h2>
              {p.reviews.map((r) => (
                <div key={r.id}>
                  <p>
                    {r.reviewer === p.buyer_id ? t("ক্রেতা", "Buyer") : t("কৃষক", "Farmer")} ·{" "}
                    {label(r.state)} {r.state !== "hidden" && n(r.rating) + "/5 " + (r.feedback || "")}
                  </p>
                  {r.state === "visible" && r.subject === uid && (
                    <details>
                      <summary>{label("flag", true)}</summary>
                      {command("flag", reason(), { target: r.id })}
                    </details>
                  )}
                  {moderator &&
                    r.state === "flagged" &&
                    command(
                      "moderate",
                      <>
                        <label>
                          {t("সিদ্ধান্ত", "Decision")}
                          <select name="decision">
                            <option value="hidden">{label("hidden")}</option>
                            <option value="restored">{label("restored")}</option>
                          </select>
                        </label>
                        {reason()}
                      </>,
                      { target: r.id }
                    )}
                </div>
              ))}
              {participant &&
                closed &&
                p.kg > 0 &&
                !p.reviews.some((r) => r.reviewer === uid) &&
                command(
                  "review",
                  <>
                    <label>
                      {buyer
                        ? t("আলুর মান ও সরবরাহ", "Quality and delivery")
                        : t("পেমেন্ট ও সংগ্রহ", "Payment and pickup")}
                      <select name="rating" required>
                        <option value="">—</option>
                        {[1, 2, 3, 4, 5].map((r) => (
                          <option value={r} key={r}>
                            {n(r)}/5
                          </option>
                        ))}
                      </select>
                    </label>
                    {reason(true)}
                  </>
                )}
            </section>
          )}
          <section className="tx-log">
            <h2>{t("সময়ের ক্রমে", "Activity log")}</h2>
            {p.events.map((e) => (
              <div className="tx-line" key={e.id}>
                <strong>{label(e.event_type, true)}</strong> ·{" "}
                {e.actor_id === p.buyer_id
                  ? t("ক্রেতা", "Buyer")
                  : e.actor_id === p.seller_id
                  ? t("কৃষক", "Farmer")
                  : t("প্রশাসক", "Administrator")}
                <small>
                  {stamp(e.created_at)} · {e.payload.target?.slice(0, 8)}
                </small>
                {(e.payload.before?.balance ?? null) !== (e.payload.after?.balance ?? null) && (
                  <p>
                    {money(e.payload.before?.balance)} → {money(e.payload.after?.balance)}
                  </p>
                )}
                {e.payload.reason && e.event_type !== "review" && <p>{e.payload.reason}</p>}
              </div>
            ))}
          </section>
        </article>
      )}
    </>
  );
}
