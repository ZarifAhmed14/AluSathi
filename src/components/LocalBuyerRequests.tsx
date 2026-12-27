import { useEffect, useState } from "react";
import { useLanguage } from "@/contexts/LanguageContext";
import { DISTRICT_NAMES } from "@/lib/district-names";

type Request = { internal?:boolean; id: string; district: string; variety: string; quantity: number; readyDate: string; budget: number; note: string; contact: { name: string; phone: string } };

export default function BuyerRequests() {
  const { language } = useLanguage();
  const t = (bn: string, en: string) => language === "bn" ? bn : en;
  const [rows, setRows] = useState<Request[]>([]);
  const [status, setStatus] = useState<"loading" | "loaded" | "error">("loading");
  useEffect(() => {
    let pending: AbortController | undefined;
    const refresh = async () => {
      pending?.abort();
      const controller = new AbortController();
      pending = controller;
      try {
        const response = await fetch("/api/buyer-requests", { cache: "no-store", signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]) });
        if (!response.ok) throw new Error("Unavailable");
        const result: Request[] = await response.json();
        if (!Array.isArray(result)) throw new Error("Unavailable");
        if (controller.signal.aborted) return;
        setRows(result.filter(row => row && (row.internal===true || /^\+?[0-9]{8,15}$/.test(row.contact?.phone || ""))));
        setStatus("loaded");
      } catch {
        if (!controller.signal.aborted) { setRows([]); setStatus("error"); }
      }
    };
    void refresh();
    window.addEventListener("focus", refresh);
    window.addEventListener("online", refresh);
    return () => {
      pending?.abort();
      window.removeEventListener("focus", refresh);
      window.removeEventListener("online", refresh);
    };
  }, []);
  useEffect(() => {
    if (status !== "loaded") return;
    const id = new URLSearchParams(window.location.search).get("request");
    if (id) document.getElementById("buyer-request-"+id)?.scrollIntoView({block:"center"});
  }, [status]);
  const format = new Intl.NumberFormat(t("bn-BD", "en-BD"));
  return <section className="profile-sale-section" aria-labelledby="profile-requests-title">
    <header><div><h2 id="profile-requests-title">{t("ক্রেতাদের আলুর চাহিদা", "Buyer requests")}</h2>
      <p>{t("দর ও আলু নেওয়ার সময় ঠিক করতে ক্রেতার সঙ্গে সরাসরি কথা বলুন।", "Talk directly to buyers to agree on price and pickup.")}</p></div></header>
    {status === "loading" ? <p role="status">{t("চাহিদা দেখা হচ্ছে…", "Loading requests…")}</p> :
      status === "error" ? <p role="status">{t("চাহিদা দেখা যাচ্ছে না। ইন্টারনেট দেখে আবার প্রোফাইল খুলুন।", "Requests are unavailable. Check your connection and reopen the profile.")}</p> :
      rows.length ? <ul className="divide-y">{rows.map(row => <li className="py-4 break-words" key={row.id} id={"buyer-request-"+row.id}>
        <h3>{row.variety || t("আলু", "Potatoes")} · {format.format(row.quantity)} {t("কেজি", "kg")}</h3>
        <p>{language === "bn" ? DISTRICT_NAMES[row.district] || row.district : row.district} · {t("দরকার", "Needed by")}: {row.readyDate}{row.budget > 0 ? " · " + t("বাজেট", "Budget") + ": ৳" + format.format(row.budget) : ""}</p>
        {row.note && <p>{row.note}</p>}
        {/^\+?8801[3-9][0-9]{8}$|^01[3-9][0-9]{8}$/.test(row.contact.phone) && <a className="underline mr-4" href={"https://wa.me/"+row.contact.phone.replace(/^\+/, "").replace(/^01/, "8801")} target="_blank" rel="noopener noreferrer">WhatsApp</a>}
        {row.internal ? <a className="underline" href="/farmer#market">{t("অ্যাপে প্রস্তাব দিতে আলু তালিকাভুক্ত করুন","List your lot for in-app matching")}</a> : <a className="underline" href={"tel:" + row.contact.phone}>{t("ক্রেতাকে ফোন করুন", "Call buyer")} · {row.contact.name || row.contact.phone}</a>}
      </li>)}</ul> : <p>{t("এখন প্রকাশিত কোনো চাহিদা নেই।", "No active buyer requests yet.")}</p>}
  </section>;
}
