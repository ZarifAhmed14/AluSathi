import { OfferEvidence } from "./OfferEvidence";
import {splitComparison,freightExplains,compare,quote,difference,allocate} from "@/lib/income.mjs";
import { Income } from "./Income";
import { useEffect, useState, useRef, useCallback, type FormEvent } from "react";
import { useLanguage } from "@/contexts/LanguageContext";
import { getAccessToken } from "@/integrations/supabase/client";
import { rpc, type Order } from "@/pages/settlement";
import { numbers, amounts } from "@/lib/sale-text.mjs";
import "@/pages/transactions.css";

type Terms = Record<string, string>;
type Entry = {
  kind: string;
  at: string;
  detail?: { text?: string; result?: string; terms?: Terms; pickup?: string };
};
export type Dialog = {
  id: string;
  revision: number;
  run: string;
  name: string;
  seller: boolean;
  terms: Terms;
  state: string;
  rounds: number;
  location: string;
  purchase: string;
  pickup: string;
  proposed: string;
  dispatched: boolean;
  available: number;
  limit: number;
  price: number;
  transport: string;
  timing: string;
  start: string;
  end: string;
  variety: string;
  expires: string;
  trust: { completed: number };
  history: Entry[];
  receipt?: Order;
};
type Inbox = {
  sales: {
    id: string;
    lot: string;
    variety: string;
    available: number;
    rules: Terms;
    until: string;
    status: string;
    checked: string;
  }[];
  requests: { id: string; quantity: number; district: string; variety: string; readyDate: string }[];
  dialogs: Dialog[];
  audit: {
    kind: string;
    at: string;
    result: string;
    stage: string;
    variety: string;
    version: number;
    run: string;
    rounds: number;
    confirmed?: Terms;
  }[];
};
type Props = { compact?: boolean; farmer?: boolean; admin?: boolean; refresh?: () => Promise<void>; orders?: Order[] };
const words: Record<string, string> = {
  any: "আলোচনা সাপেক্ষে",
  language: "ভাষা সহায়তার অনুরোধ",
  invite: "ক্রেতাকে প্রস্তাব দিতে বলা হয়েছে",
  counter: "চাওয়া দামে নতুন প্রস্তাব দিন",
  better: "আরও ভালো দাম দিতে পারবেন?",
  quantity: "পরিমাণ বদলে আবার নিশ্চিত করুন",
  clarify: "শর্ত মিলিয়ে বাকি তথ্য নিশ্চিত করুন",
  ready: "ক্রেতার প্রস্তাব নিশ্চিত",
  reject: "কৃষক রাজি হননি",
  decline: "ক্রেতা আগ্রহী নন",
  limit: "দরদামের সীমা শেষ",
  expired: "সময় বা অনুমতি শেষ",
  revoked: "অনুমতি প্রত্যাহার",
  approve: "চুক্তি হয়েছে",
  agreed: "চুক্তি হয়েছে",
  dispatch: "গাড়ি রওনা হয়েছে",
  cancelled: "বাতিল",
  propose_time: "নতুন সময়ের প্রস্তাব",
  agree_time: "সময় পরিবর্তন হয়েছে",
  deny_time: "সময় পরিবর্তন হয়নি",
  cancel: "বাতিল",
  missed: "নির্ধারিত সময় পেরিয়েছে। সংগ্রহ না হলে নতুন সময় প্রস্তাব করুন।",
  reminder: "সংগ্রহের সময় আসছে",
  payment_due: "বকেয়া পরিশোধের সময় হয়েছে",
  follow_up: "আগ্রহী হলে উত্তর দিন",
  reply: "উত্তর",
  collect: "সংগ্রহের তথ্য এসেছে",
  receive: "পরিমাণ নিশ্চিত",
  pay: "পেমেন্টের তথ্য এসেছে",
  confirm: "প্রাপ্তি নিশ্চিত",
  complete: "বিক্রি সম্পন্ন",
  open: "অভিযোগ",
  publish: "প্রকাশের অনুমতি",
  revoke: "অনুমতি প্রত্যাহার",
  buyer: "ক্রেতা",
  farmer: "কৃষক",
  shared: "ভাগাভাগি",
  cash: "নগদ",
  bank: "ব্যাংক",
  pickup: "সংগ্রহের সময়",
  "7days": "৭ দিনের মধ্যে",
  discrepancy: "প্রাপ্তিতে অমিল",
  partial_receipt: "আংশিক প্রাপ্তি",
  restock: "বাতিল আলুর হিসাব",
};
export default function Coordination({ compact, farmer, admin, refresh, orders }: Props) {
  const { language } = useLanguage(),
    bn = language === "bn";
  const t = (a: string, b: string) => (bn ? a : b);
  const label = (s: string) => (bn && Object.prototype.hasOwnProperty.call(words, s) ? words[s] : s?.replace(/_/g, " "));
  const n = (v: string | number) =>
    Number(v).toLocaleString(bn ? "bn-BD" : "en-BD", { maximumFractionDigits: 3 });
  const stamp = (v: string) =>
    new Date(v).toLocaleString(bn ? "bn-BD" : "en-BD", {
      timeZone: "Asia/Dhaka",
      dateStyle: "medium",
      timeStyle: "short",
    });
  const [data, set] = useState<Inbox>(),
    [notice, say] = useState(""),
    [busy, wait] = useState(false);
  const [preference,prefer]=useState("net");
  const [offline, setOffline] = useState(false);
  const reading = useRef(false);
  const seq = useRef(0),
    lock = useRef(false);
  const load = useCallback(async () => {
    const i = ++seq.current;
    reading.current = true;
    try {
      const next = await rpc<Inbox>("coordination");
      if (!Array.isArray(next?.dialogs) || !Array.isArray(next?.sales) || !Array.isArray(next?.requests) || !Array.isArray(next?.audit)) throw Error("invalid");
      if (i === seq.current) {
        set(next);
        setOffline(false);
      }
    } catch {
      if (i === seq.current) setOffline(true);
    } finally {
      if (i === seq.current) reading.current=false;
    }
  }, []);
  useEffect(() => {
    const poll = () => {
      if (!reading.current && !lock.current && !document.hidden) void load();
    };
    poll();
    const timer = setInterval(poll, 8000);
    window.addEventListener("focus", poll);
    window.addEventListener("online", poll);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", poll);
      window.removeEventListener("online", poll);
    };
  }, [load]);
  const pending = useRef({ fingerprint: "", key: "" });
  async function send(action: string, fields: object = {}, d?: Dialog, p?: Order) {
    if (lock.current) return;
    const args = {
      p_action: action,
      p_data: d ? { id: d.id, revision: d.revision, ...fields } : fields,
      ...(p && { p_id: p.id, p_version: p.version }),
    };
    const fingerprint = JSON.stringify(args);
    if (pending.current.fingerprint !== fingerprint)
      pending.current = { fingerprint, key: crypto.randomUUID() };
    lock.current = true;
    wait(true);
    seq.current++;
    say("");
    try {
      await rpc(p ? "action" : "coordinate", { ...args, p_key: pending.current.key });
      await Promise.all([load(), refresh?.()]);
      say("saved");
      pending.current = { fingerprint: "", key: "" };
      return true;
    } catch (e) {
      say(e instanceof Error ? e.message : "failed");
      await load();
    } finally {
      lock.current = false;
      wait(false);
    }
  }
  function button(
    action: string,
    title: string,
    d?: Dialog,
    fields: object = {},
    p?: Order,
    primary = false
  ) {
    return (
      <button
        type="button"
        data-do={action}
        disabled={busy}
        className={primary ? "coord-main" : ""}
        onClick={() => void send(action, fields, d, p)}
      >
        {title}
      </button>
    );
  }
  const inputs = (fields: string[][], defaults: Terms = {}) =>
    fields.map(([name, b, e, type]) => (
      <label key={name}>
        {t(b, e)}
        <input
          name={name}
          type={type || "text"}
          required={name === "name" || name === "district" || name === "variety"}
          inputMode={type ? "text" : "decimal"}
          maxLength={name === "quality" ? 100 : 60}
          defaultValue={defaults[name] || ""}
        />
      </label>
    ));
  const read = (form: HTMLFormElement) =>
    Object.fromEntries(
      Array.from(new FormData(form), ([key, value]) => [key, numbers(String(value)).trim()])
    ) as Terms;
  function interpret(form: HTMLFormElement) {
    const output = form.querySelector("output");
    if (output) output.textContent = "";
    const raw = numbers(new FormData(form).get("text"))
      .toLowerCase()
      .replace(/\b(keji|kilo|kgs)\b/g, "kg");
    const ambiguous =
      /\b(or|ba|othoba|if|maybe|na|not|to|between)\b|অথবা| বা |যদি|থেকে|নয়|না |\d\s*[-–/]\s*\d/.test(raw);
    const values = amounts(raw);
    for (const [field, value] of [
      ["quantity", values.quantityKg],
      ["price", values.priceKg],
    ] as const) {
      const input = form.elements.namedItem(field) as HTMLInputElement;
      input.value = ambiguous || !value ? "" : String(value);
    }
    (form.elements.namedItem("confirm") as HTMLInputElement).checked = false;
    say(ambiguous || !values.quantityKg || !values.priceKg ? "clarify" : "review");
  }
  const prompts: Record<string, string> = {
    quantity: t("একটি নির্দিষ্ট পরিমাণ কত কেজি?", "How many kg exactly?"),
    price: t("কেজিতে কত টাকা দেবেন?", "What is your price per kg?"),
    pickup: t("কোন দিন, কয়টায় নেবেন?", "What day and time will you collect?"),
    costs: t("কৃষকের মোট কাটতি কত?", "What charges will the farmer pay?"),
    payment: t("কীভাবে ও কখন টাকা দেবেন?", "How and when will you pay?"),
    review: t("পরিমাণ, দাম ও শর্ত মিলিয়ে লিখুন।", "Check the quantity, price and terms."),
  };
  async function help(form: HTMLFormElement, d: Dialog) {
    const text = String(new FormData(form).get("text") || "");
    const output = form.querySelector("output")!;
    if (!text.trim()) {
      output.textContent = prompts.review;
      return;
    }
    output.textContent = t("দেখছি…", "Checking…");
    try {
      const response = await fetch("/api/agent03/language", {
        method: "POST",
        headers: {
          "X-AluSathi-Request": "1",
          Authorization: "Bearer " + getAccessToken(),
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ id: d.id, revision: d.revision, text }),
        signal: AbortSignal.timeout(10000),
      });
      if (!response.ok) throw Error();
      const { topic } = await response.json();
      output.textContent = Object.prototype.hasOwnProperty.call(prompts, topic)
        ? prompts[topic]
        : prompts.review;
    } catch {
      output.textContent = prompts.review;
    }
  }
  function reply(e: FormEvent<HTMLFormElement>, d: Dialog) {
    e.preventDefault();
    const { text, confirm, ...terms } = read(e.currentTarget);
    void send("reply", { text, terms, confirm: !!confirm }, d);
  }
  function needsStockReview(d: Dialog) {
    const p = d.receipt;
    return d.seller && p?.stage === "completed" && p.kg != null && p.delivery?.received_kg > p.kg &&
      !d.history.some(h => h.kind === "restock");
  }
  const receiptLink = (d: Dialog) => {
    return <a href={"/transactions?order=" + d.purchase}>{needsStockReview(d) ?
      t("বাতিল আলুর হিসাব দিন","Review rejected stock") : t("হিসাব দেখুন বা সমস্যা জানান", "Receipt or dispute")}</a>;
  };
  function card(d: Dialog) {
    const v = d.terms,
      ledger = orders?.find((o) => o.id === d.purchase),
      p = ledger && ledger.version >= (d.receipt?.version || 0) ? ledger : d.receipt;
    const totals=quote(v);
    const lot=data?.sales.find(s=>s.id===d.run)?.lot||"";
    const preview=d.seller && d.state==="ready";
    const report = p?.reports.find((r) => !r.refund && r.status === "reported");
    const active = ["invite", "clarify", "counter", "better", "quantity", "ready"].includes(d.state);
    const confirmed = d.state === "ready" || !!d.purchase;
    const relevant = d.history
      .filter((h) => ["missed", "reminder", "follow_up", "payment_due"].includes(h.kind))
      .at(-1);
    return (
      <section key={d.id} data-state={d.state} className="coord-card">
        <h3>
          {d.seller ? d.name + " · " : ""}
          {d.variety} · {d.location}
        </h3>
        {confirmed && !preview && (
          <>
            <p>
              {n(v.quantity)} {t("কেজি", "kg")} × ৳{n(v.price)} = ৳{n(v.gross)}
            </p>
            <p>
              {t("পরিবহন", "Transport")} · {label(v.transport)} · {d.pickup?.replace("T", " ").slice(0, 16)} ·{" "}
              {label(v.method)} · {label(v.timing)}
            </p>
            <p>
              {t("মান", "Quality")} · {v.quality}
            </p>
          </>
        )}
        {d.state === "ready" && (
          <>
            {preview && <p>{n(v.quantity)} kg · {label(v.transport)} · {d.pickup?.replace("T"," ").slice(0,16)} · {label(v.timing)}</p>}
            <dl>
              <div>
                <dt>{t("খরচ বাদে সম্ভাব্য প্রাপ্তি", "Estimated proceeds")}</dt>
                <dd>{totals?.net==null?"—":"৳"+n(totals.net)}</dd>
              </div>
            </dl>
            <details className="income-breakdown" open={!preview || undefined}>
              <summary>{t("হিসাব ও শর্ত","Calculation and terms")}</summary>
              <p>{n(v.quantity)} kg × ৳{n(v.price)} = ৳{n(v.gross)} · {v.quality} · {label(v.method)}</p>
              <p>{t("প্রতি কেজি","Per kg")} {totals?.unit==null?"—":"৳"+n(totals.unit)}</p>
            <small>
              {t("বিক্রির খরচ","Selling costs")} {totals?.cost==null?"—":"৳"+n(totals.cost)} · {t("ভাড়া, ওঠানো-নামানো ও অন্য কাটতি", "Transport, handling and other deductions")} · ৳{n(v.fee)}{" "}
              + ৳{n(v.loading)} + ৳{n(v.other)}
            </small>
            <small>
              {t(
                "চাষের খরচ বাদ যায়নি। ক্রেতার সম্পন্ন লেনদেন",
                "Before production costs. Buyer’s completed trades"
              )}{" "}
              · {n(d.trust.completed)}
            </small>
            </details>
            {d.seller && <Income pickup={d.pickup} variety={d.variety} id={d.id} lot={lot} terms={v} orders={orders}/>}
            {preview && lot && <OfferEvidence key={JSON.stringify([lot,d.id,d.revision])} d={d} lot={lot}/>}
            {d.seller && (
              <div>
                {Date.parse(d.expires)>Date.now() && Number(v.quantity)<=d.limit && button("approve", t("রাজি আছি", "Approve"), d, {}, undefined, true)}
                {d.rounds < 3 && button("better", t("আরও ভালো দাম চাই", "Ask for more"), d)}
                {button("reject", t("এখন নয়", "Decline"), d)}
              </div>
            )}
          </>
        )}
        {!d.purchase && (
          <p>
            {label(d.state)} · {t("মেয়াদ", "Expires")} {stamp(d.expires)}
          </p>
        )}
        {relevant &&
        ((!p && active && d.state !== "ready" && relevant.kind === "follow_up") ||
          (p?.stage === "agreed" && relevant.detail?.pickup === d.pickup) ||
          (p?.balance && relevant.kind === "payment_due" && !report)) ? (
          <p>{label(relevant.kind)}</p>
        ) : null}
        {!d.seller && active && (
          <>
            <p>
              {t("চাওয়া দাম", "Asking")} ৳{n(d.price)}/{t("কেজি", "kg")} · {t("আছে", "Available")}{" "}
              {n(d.available)} {t("কেজি", "kg")}
            </p>
            {d.state === "quantity" && (
              <p>
                {t("এখন সর্বোচ্চ নিতে পারবেন", "You can request up to")} {n(d.limit)} kg
              </p>
            )}
            {d.state === "clarify" && (
              <p role="status">
                {t(
                  "কবে, কখন ও কীভাবে নেবেন? ভাড়া, কাটতি, মান, টাকা দেওয়ার পদ্ধতি ও সময় মিলিয়ে নিন।",
                  "Confirm pickup date, time, transport, costs, quality, payment method and timing."
                )}
              </p>
            )}
            {v.above && (
              <strong>
                {t("এর চেয়ে বেশি দর দিন", "Offer above")} ৳{n(v.above)}
              </strong>
            )}
            {d.state !== "ready" && (
              <form
                key={d.revision}
                data-coord="reply"
                onChange={(e) => {
                  if ((e.target as HTMLInputElement).name !== "confirm")
                    (e.currentTarget.elements.namedItem("confirm") as HTMLInputElement).checked = false;
                }}
                onSubmit={(e) => reply(e, d)}
              >
                <label>
                  {t("দর ও পরিমাণ লিখুন (ঐচ্ছিক)", "Describe your bid (optional)")}
                  <input
                    name="text"
                    maxLength={300}
                    placeholder="৬০০ কেজি ২২ টাকা/কেজি"
                    onChange={(e) => interpret(e.currentTarget.form!)}
                  />
                </label>
                <button type="button" data-help onClick={(e) => void help(e.currentTarget.form!, d)}>
                  {t("শুধু কথাটি অনলাইন এআই দিয়ে বুঝুন", "Check just this message with online AI")}
                </button>
                <output />
                {inputs(
                  [
                    ["quantity", "পরিমাণ (কেজি)", "Quantity (kg)"],
                    ["price", "দাম (৳/কেজি)", "Price (৳/kg)"],
                  ],
                  v
                )}
                <details open={d.state === "clarify"}>
                  <summary>{t("সংগ্রহ, খরচ ও টাকা", "Pickup, costs and payment")}</summary>
                  <p>
                    {d.start} — {d.end} · {label(d.transport)} · {label(d.timing)}
                  </p>
                  {inputs(
                    [
                      ["date", "সংগ্রহের দিন", "Pickup date", "date"],
                      ["time", "সময় (বাংলাদেশ)", "Time (Bangladesh)", "time"],
                    ],
                    v
                  )}
                  {(
                    [
                      [
                        "transport",
                        "পরিবহন",
                        "Transport",
                        d.transport === "any" ? ["buyer", "farmer", "shared"] : [d.transport],
                      ],
                      ["method", "টাকা দেব", "Method", ["cash", "bKash", "Nagad", "Rocket", "bank"]],
                      ["timing", "কখন", "Timing", [d.timing]],
                    ] as [string, string, string, string[]][]
                  ).map(([key, b, e, options]) => (
                    <label key={key}>
                      {t(b, e)}
                      <select name={key} defaultValue={v[key] || ""}>
                        <option value="">—</option>
                        {options.map((s) => (
                          <option value={s} key={s}>
                            {label(s)}
                          </option>
                        ))}
                      </select>
                    </label>
                  ))}
                  <p>{t("কৃষকের খরচ না থাকলে ০ লিখুন।", "Enter 0 only if the farmer owes nothing.")}</p>
                  {inputs(
                    [
                      ["fee", "কৃষকের ভাড়া (৳)", "Farmer freight (৳)"],
                      ["loading", "ওঠানো-নামানো (৳)", "Handling (৳)"],
                      ["other", "অন্য কাটতি (৳)", "Other deductions (৳)"],
                      ["quality", "মানের শর্ত", "Quality required", "text"],
                    ],
                    v
                  )}
                </details>
                <label>
                  <input type="checkbox" name="confirm" />
                  {t(
                    "ফর্মের তথ্য ও শর্তে কিনতে রাজি। কৃষক রাজি হলে চুক্তি হবে।",
                    "I agree to buy on the terms in these fields if the farmer accepts."
                  )}
                </label>
                <button type="submit" disabled={busy}>
                  {t("উত্তর পাঠান", "Send reply")}
                </button>
              </form>
            )}
            {button("decline", t("আগ্রহী নই", "Decline"), d)}
          </>
        )}
        {p && (
          <>
            {p.disputed && <strong>{t("অভিযোগের নিষ্পত্তি বাকি", "Open dispute")}</strong>}
            {p.stage === "agreed" && (
              <>
                <p>
                  {d.dispatched
                    ? label("dispatch")
                    : t(
                        "নির্ধারিত স্থানে আলু প্রস্তুত রাখুন।",
                        "Prepare for collection at the agreed place."
                      )}
                </p>
                {d.proposed ? (
                  <>
                    <p>
                      {t("নতুন সময়", "Proposed time")} · {d.proposed.replace("T", " ")}
                    </p>
                    {d.seller && (
                      <>
                        {button("agree_time", t("সময় ঠিক আছে", "Accept time"), d)}
                        {button("deny_time", t("সময় বদলাব না", "Keep time"), d)}
                      </>
                    )}
                  </>
                ) : (
                  !d.seller &&
                  !d.dispatched &&
                  p.delivery?.status !== "reported" &&
                  !p.disputed && (
                    <>
                      {button("dispatch", t("গাড়ি ছেড়েছে", "Report dispatch"), d)}
                      <details>
                        <summary>{t("সময় পরিবর্তন বা বাতিল", "Reschedule or cancel")}</summary>
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            void send("propose_time", read(e.currentTarget), d);
                          }}
                        >
                          {inputs([
                            ["date", "দিন", "Date", "date"],
                            ["time", "সময়", "Time", "time"],
                          ])}
                          <button disabled={busy}>{t("নতুন সময় প্রস্তাব", "Propose time")}</button>
                        </form>
                        {button(
                          "cancel",
                          t("সংগ্রহ বাতিল ও চুক্তি বন্ধ করুন", "Cancel pickup and agreement"),
                          d
                        )}
                      </details>
                    </>
                  )
                )}
              </>
            )}
            {p.stage === "cancelled" && <p>{label("cancelled")}</p>}
            {p.stage === "completed" && (
              <strong>{t("আপনার আলু বিক্রি সম্পন্ন হয়েছে।", "Transaction completed.")}</strong>
            )}
            {p.kg != null && (
              <p>
                {t("মোট", "Total")} ৳{n(p.payable)} · {t("প্রাপ্তি", "Received")} ৳{n(p.net)} ·{" "}
                {t("বাকি", "Due")} ৳{n(p.balance)}
              </p>
            )}
            {farmer && p.delivery?.status === "reported" && (
              <>
                <p>
                  {t("ক্রেতার হিসাবে সংগ্রহ", "Buyer reports collection")} {n(p.delivery.received_kg)} kg ·{" "}
                  {t("বাতিল", "Rejected")} {n(p.delivery.rejected_kg)} kg
                </p>
                {button(
                  "receive",
                  t("হ্যাঁ, সঠিক", "Confirm quantity"),
                  undefined,
                  { target: p.delivery.id },
                  p,
                  true
                )}
                {button(
                  "return_delivery",
                  t("পরিমাণ ঠিক নেই", "Incorrect quantity"),
                  undefined,
                  { target: p.delivery.id, reason: "Please check the quantity" },
                  p
                )}
              </>
            )}
            {farmer && report && (
              <>
                <p>
                  {t("ক্রেতা টাকা দিয়েছেন বলে জানিয়েছেন। পেয়েছেন?", "Buyer reports payment. Received?")} ৳
                  {n(report.amount)}
                </p>
                {button("confirm", t("টাকা পেয়েছি", "Received"), undefined, { target: report.id }, p, true)}
                <details>
                  <summary>{t("আংশিক পেয়েছি", "Received part")}</summary>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void send(
                        "partial_receipt",
                        { target: report.id, ...read(e.currentTarget) },
                        undefined,
                        p
                      );
                    }}
                  >
                    {inputs([["amount", "পেয়েছি (৳)", "Received (৳)"]])}
                    <button disabled={busy}>
                      {t("প্রাপ্তি লিখে অমিল জানান", "Record receipt and flag difference")}
                    </button>
                  </form>
                </details>
                {button(
                  "discrepancy",
                  t("পাইনি", "Not received"),
                  undefined,
                  { target: report.id, reason: "Payment not received" },
                  p
                )}
              </>
            )}
            {receiptLink(d)}
          </>
        )}
        <details>
          <summary>{t("কথা ও কাজের ইতিহাস", "Conversation and activity")}</summary>
          {d.history.map((h, i) => (
            <p key={i}>
              {stamp(h.at)} · {label(h.kind)} {h.detail?.text}{" "}
              {h.detail?.terms && [h.detail.terms.quantity, "kg · ৳", h.detail.terms.price].join(" ")}{" "}
              {label(h.detail?.result || "")}
            </p>
          ))}
        </details>
      </section>
    );
  }
  const list = data?.dialogs.filter((d) => !farmer || d.seller) || [];
  const ready=list.filter(d=>d.seller&&d.state==="ready");
  const lead=ready.find(d=>Date.parse(d.expires)>Date.now()&&Number(d.terms.quantity)<=d.limit)??ready[0];
  const group=ready.filter(d=>d.run===lead?.run);
  const rules=data?.sales.find(s=>s.id===group[0]?.run)?.rules;
  const ranking=compare(offline?[]:group,Date.now(),preference,rules);
  const best:Dialog|undefined=ranking.best??ranking.rows[0]??lead;
  const pair=ranking.pair;
  const split=splitComparison(pair,best);
  const alt = list.filter((d) => d !== best && d.seller && d.state === "ready" && d.run === best?.run);
  const otherLots = list.filter((d) => d.seller && d.state === "ready" && d.run !== best?.run);
  const lower = ranking.best && best && ranking.rows.some((d:Dialog)=>freightExplains(best,d));
  const runFilter = new URLSearchParams(location.search).get("run");
  const rest = list.filter((d) => d.seller && !d.purchase && d.state !== "ready");
  if (farmer && !offline && !data?.sales.length && !list.length) return null;
  const title = farmer ? t("আমার বিক্রি","My sales") : t("প্রস্তাব ও সংগ্রহ","Offers and pickup");
  const sales = <>
        {notice && (
          <p role="status">
            {notice === "saved"
              ? t("সংরক্ষিত", "Saved")
              : notice === "review"
              ? t("পরিমাণ ও দাম মিলিয়ে নিন।", "Check quantity and price.")
              : notice === "clarify"
              ? t("একটি পরিমাণ ও একটি দাম লিখুন।", "Specify one quantity and price.")
              : t("তথ্য, সময় ও সংযোগ দেখে আবার চেষ্টা করুন।", "Check terms, time and connection. Retry.")}
          </p>
        )}
        {!farmer && !admin && (
          <details>
            <summary>{t("ক্রেতা হিসেবে চাহিদা দিন", "Request potatoes as a buyer")}</summary>
            <form
              data-coord="request"
              onSubmit={async (e) => {
                e.preventDefault();
                const form = e.currentTarget;
                if (await send("request", { ...read(form), consent: true })) {
                  form.reset();
                  form.closest("details")!.open = false;
                }
              }}
            >
              {inputs([
                ["name", "নাম", "Name", "text"],
                ["district", "জেলা", "District", "text"],
                ["variety", "জাত", "Variety", "text"],
                ["quantity", "পরিমাণ (কেজি)", "Quantity (kg)"],
                ["date", "শেষ দিন", "Collect by", "date"],
              ])}
              <label>
                <input type="checkbox" name="consent" required />
                {t(
                  "এই নামে চাহিদা প্রকাশ ও অ্যাপে ক্রয় প্রস্তাব পেতে রাজি।",
                  "Publish my request under this name and receive in-app offers."
                )}
              </label>
              <button type="submit" disabled={busy}>
                {t("প্রকাশ করুন", "Publish")}
              </button>
            </form>
          </details>
        )}
        {data?.requests.map((r) => (
          <p key={r.id}>
            {r.variety} · {r.district} · {n(r.quantity)} kg · {r.readyDate}{" "}
            {button("optout", t("চাহিদা ও বার্তা বন্ধ", "Stop request and messages"), undefined, {
              id: r.id,
            })}
          </p>
        ))}
        {best && (
          <>
            <h3>{ranking.best?t("ভালো একটি প্রস্তাব পাওয়া গেছে", "Recommended offer"):t("শর্ত ও সময় মিলিয়ে নিন","Check terms and validity")}</h3>
            {pair && split && pair.net>Number(best.terms.net) && <p>
              <strong>{t("দুই ক্রেতার কাছে বিক্রি করলে","Combined offer")} · ৳{n(pair.net)}</strong>
              {" "}{pair.a.name} ({n(pair.a.terms.quantity)} kg) + {pair.b.name} ({n(pair.b.terms.quantity)} kg)
              {" "}· {n(split.quantity)} kg
              {split.extra!=null ? <> · {t("অতিরিক্ত সম্ভাব্য প্রাপ্তি","Potential extra proceeds")} ৳{n(split.extra)}</> :
                split.left>0 ? <> · {t("একক প্রস্তাবে অবিক্রীত, একসঙ্গে অতিরিক্ত বিক্রি","Unsold with one offer, additional quantity sold together")} {n(split.left)} kg</> :
                <> · {t("শর্ত ভিন্ন","Different terms")}</>}
              {" "}· {t("দুটি আলাদা অনুমতি ও সংগ্রহ লাগবে।","Two separate approvals and pickups required.")}
            </p>}
            {group.length>1&&<details className="income">
              <summary>{t("কেন এই প্রস্তাব?","Why this offer?")}</summary>
              <label>{t("আগে দেখান","Show first")}<select value={preference} onChange={e=>prefer(e.target.value)}>
                <option value="net">{t("মোট হাতে বেশি","Highest total proceeds")}</option>
                <option value="pickup">{t("সংগ্রহের সময় টাকা","Pay at pickup")}</option>
                <option value="full">{t("সব আলু","All stock")}</option>
                <option value="buyer">{t("ক্রেতার পরিবহন","Buyer transport")}</option>
              </select></label>
              {ranking.best?<>
              <p>{t("আপনার পছন্দ অনুযায়ী আগে বাছাই, তারপর মোট প্রাপ্তি ও দ্রুত পরিশোধ। অবিক্রীত আলুর দাম ধরা হয়নি।","Within preference, highest proceeds first, then faster payment. No assumed resale.")}</p>
              {ranking.rows.map((d:Dialog)=>{
                const gap=difference(best.terms.net,d.terms.net);
                const left=allocate(0,d.available,[{id:d.id,kg:d.terms.quantity}]);
                return <p key={d.id}>{d.name} · {n(d.terms.quantity)} kg · ৳{n(d.terms.net)} · ৳{n(quote(d.terms).unit)}/kg · {label(d.terms.timing)} · {t("বাকি","Left")} {n(left.remaining)} kg
                {d!==best&&Number(best.terms.quantity)===Number(d.terms.quantity)&&<strong> · {best.name} {t("পার্থক্য","difference")} ৳{n(gap.delta)} ({n(gap.percent)}%)</strong>}</p>
              })}
              {ranking.rows.some((d:Dialog)=>Number(d.terms.quantity)<Number(best.terms.quantity)&&quote(d.terms).unit>quote(best.terms).unit)&&<p>{t("কম পরিমাণের প্রস্তাবে কেজিপ্রতি বেশি পাওয়া যায়, তবে সব আলু বিক্রি হয় না।","A smaller bid pays more per kg but leaves stock unsold.")}</p>}
              {best.terms.timing==="7days"&&<p>{t("এই দরে টাকা পেতে ৭ দিন অপেক্ষা করতে হবে।","Payment comes seven days after pickup.")}</p>}

              </>:t("তথ্য অসম্পূর্ণ বা শর্ত ভিন্ন। তুলনা হয়নি।","Missing or incompatible terms. No ranking.")}
            </details>}
            {ranking.best && ranking.rows.length>1 && <p>{best.name} · {t("খরচ বাদে হাতে থাকবে","Estimated after costs")} ৳{n(best.terms.net)} · {t("বাকি","Unsold")} {n(allocate(0,best.available,[{id:best.id,kg:best.terms.quantity}]).remaining)} kg</p>}
            {lower && (
              <p>
                {t(
                  "এই ক্রেতার দাম কিছুটা কম হলেও পরিবহন খরচ আপনাকে দিতে হবে না। তাই আপনার হাতে বেশি টাকা থাকবে।",
                  "Lower price, but buyer-paid freight leaves you more."
                )}
              </p>
            )}
            {card(best)}
          </>
        )}
        {otherLots.length > 0 && (
          <details>
            <summary>{t("অন্য তালিকার প্রস্তাব", "Offers for other listings")}</summary>
            {otherLots.map(card)}
          </details>
        )}
        {alt.length > 0 && (
          <details>
            <summary>
              {t("অন্য প্রস্তাবগুলো দেখুন", "Other offers")} · {n(alt.length)}
            </summary>
            {alt.map(card)}
          </details>
        )}
        {list
          .filter((d) => (!d.seller || d.purchase) && (!farmer || d.receipt?.stage !== "completed"))
          .map(card)}
        {farmer &&
          list
            .filter((d) => d.receipt?.stage === "completed")
            .map((d) => (
              <p key={d.id}>
                {d.name} · <strong> {t("আপনার আলু বিক্রি সম্পন্ন হয়েছে।", "Transaction completed.")}</strong>{" "}
                {receiptLink(d)}
              </p>
            ))}
        {rest.length > 0 && (
          <details>
            <summary>
              {t("আলোচনা ও অসম্পূর্ণ প্রস্তাব", "Talks and incomplete offers")} · {n(rest.length)}
            </summary>
            {rest.map(card)}
          </details>
        )}
        {data?.sales.map((s) => (
          <div key={s.id}>
            <p>
              {s.variety} · {t("অবশিষ্ট", "Available")} {n(s.available)} kg · {s.until}
            </p>
            {!list.some((d) => d.run === s.id) && (
              <p>
                {s.checked
                  ? t("যোগ্য ক্রেতার উত্তর এখনো নেই।", "Awaiting eligible replies.")
                  : ["blocked", "failed", "stopped"].includes(s.status)
                  ? t("ক্রেতা খোঁজা থেমেছে। তালিকাটি দেখুন।", "Search paused. Review listing.")
                  : t("ক্রেতা খোঁজার অনুরোধ রাখা হয়েছে।", "Buyer search requested.")}
              </p>
            )}
            <details>
              <summary>{t("সীমা ও অনুমতি", "Limits and consent")}</summary>
              <p>
                {t("সর্বনিম্ন দাম", "Minimum")} {s.rules.minimum ? "৳" + n(s.rules.minimum) : "—"} ·{" "}
                {s.rules.partial ? n(s.rules.minKg) + " kg" : t("পুরোটা", "Full lot")} ·{" "}
                {t("সর্বোচ্চ খরচ", "Cost cap")} ৳{n(s.rules.maxCosts)} · {label(s.rules.transport)} ·{" "}
                {label(s.rules.timing)}
              </p>
              {button("revoke", t("নতুন আলোচনা বন্ধ করুন", "Revoke negotiation permission"), undefined, {
                id: s.id,
              })}
            </details>
          </div>
        ))}
        {admin && (
          <details>
            <summary>{t("এজেন্টের কাজের রেকর্ড", "Agent coordination log")}</summary>
            {data?.audit
              .filter((e) => !runFilter || e.run === runFilter)
              .map((e, i) => (
                <p key={i}>
                  {stamp(e.at)} · {e.variety} ·{" "}
                  {e.rounds != null && (
                    <>
                      {t("আলোচনার ধাপ", "Round")} {n(e.rounds)} ·{" "}
                    </>
                  )}{" "}
                  {label(e.kind)} {label(e.result || e.stage || "")}{" "}
                  {e.confirmed &&
                    [
                      e.confirmed.quantity,
                      "kg · ৳",
                      e.confirmed.price,
                      e.confirmed.transport,
                      e.confirmed.method,
                      e.confirmed.date,
                      e.confirmed.time,
                    ].join(" ")}
                </p>
              ))}
          </details>
        )}
  </>;
  const attention = list.filter(d => needsStockReview(d) || d.state === "ready" || d.proposed || d.receipt?.delivery?.status === "reported" ||
    d.receipt?.reports.some(r=>!r.refund && r.status==="reported") || d.receipt?.disputed).length;
  return (
    <div className={farmer ? "tx coord-wrap" : "coord-wrap"}>
      <section className="coord">
        {offline && <p role="alert">
          {t("বিক্রির তথ্য হালনাগাদ হয়নি।", "Sales could not be refreshed.")}
          {data && t(" আগের তথ্য দেখানো হচ্ছে।"," Showing the last update.")}
          <button type="button" disabled={busy} onClick={()=>void load()}>{t("আবার চেষ্টা করুন","Retry")}</button>
        </p>}
        {compact ? <details className="coord-summary">
          <summary>{title} · {attention ? n(attention)+t("টি দেখুন"," to review") : t("বিস্তারিত দেখুন","View details")}</summary>
          {sales}
        </details> : <><h2>{title}</h2>{sales}</>}
      </section>
    </div>
  );
}
