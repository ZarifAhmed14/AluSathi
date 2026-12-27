import { useEffect, useState } from "react";
import { getAccessToken } from "@/integrations/supabase/client";
import { useLanguage } from "@/contexts/LanguageContext";
import { DISTRICT_NAMES } from "@/lib/district-names";
import { archiveLot } from "@/lib/farmer-market";

type Match = {
  id:string; title:string; category:string; url:string; description:string; district:string;
  budget:number; matchedKg:number; readyDate:string; requirements:string; retrievedAt:string; factors:string[]; missing:string[];
};
type Offer = {
  gross:number; remainingKg:number; priceKg:number; quantityKg:number; payer:string; farmerTransport:number;
  transportCost:number; loading:number; packaging:number; finalNet:number; paymentMethod:string; paymentDays:number;
  collectionDate:string; window?:string[]; inherited:boolean; evidence:string[];
};
type Run = {id:string; stage:string; status:string; leads:Match[]; drafts?:{bn:string;en:string}; offer?:Offer; empty:boolean; clarification?:{evidence:string[];interest?:boolean}};

export default function BuyerProgress({id,withdraw=false}:{id:string;withdraw?:boolean}) {
  const {language}=useLanguage(), bn=language==="bn";
  const t=(b:string,e:string)=>bn?b:e;
  const n=(v:number)=>Number.isFinite(v)?v.toLocaleString(bn?"bn-BD":"en-BD"):"—";
  const [run,setRun]=useState<Run>(), [error,setError]=useState(false), [busy,setBusy]=useState(false);
  const [refresh,setRefresh]=useState(0);
  const path="/api/public-listings/"+encodeURIComponent(id);
  useEffect(()=>{
    const controller=new AbortController();
    let timer:number;
    async function load(){
      try {
        const token=getAccessToken();
        const r=await fetch(path+"?progress",{headers:token?{Authorization:"Bearer "+token}:{},cache:"no-store",signal:AbortSignal.any([controller.signal,AbortSignal.timeout(10000)])});
        if (!r.ok) throw Error();
        const data=await r.json();
        if (controller.signal.aborted) return;
        if (!data?.status || !Array.isArray(data.leads)) throw Error();
        setRun(data);setError(false);
        if (["queued","running"].includes(data.status)) timer=window.setTimeout(load,3500);
      } catch { if (!controller.signal.aborted) setError(true); }
    }
    const retry=()=>setRefresh(x=>x+1);
    void load();
    window.addEventListener("online",retry);
    window.addEventListener("focus",retry);
    return ()=>{controller.abort();clearTimeout(timer);window.removeEventListener("online",retry);window.removeEventListener("focus",retry);};
  },[path,refresh]);
  async function remove(){
    if (!confirm(t("তালিকা সরিয়ে ক্রেতা খোঁজা বন্ধ করবেন?","Withdraw this listing and stop outreach?"))) return;
    setBusy(true);
    try {
      const token=getAccessToken();
      const r=await fetch(path,{method:"DELETE",headers:{"X-AluSathi-Request":"1",...(token?{Authorization:"Bearer "+token}:{})},signal:AbortSignal.timeout(12000)});
      if (!r.ok) throw Error();
      archiveLot(id);
    } catch {setError(true);} finally {setBusy(false);}
  }
  const labels:Record<string,string>={
    date:t("সময়","Date"),variety:t("জাত","Variety"),budget:t("বাজেট","Budget"),local:t("এলাকা","Location"),
    transport:t("পরিবহন","Transport"),use:t("ব্যবহার","Use"),packaging:t("মোড়ক","Packaging"),
    partial:t("আংশিক পরিমাণ","Partial quantity"),full:t("পুরো পরিমাণ","Full quantity"),interest:t("আগ্রহ","Interest"),
    payment:t("পেমেন্ট","Payment"),evidence:t("কেনার উল্লেখ","Purchasing evidence"),quantity:t("পরিমাণ","Quantity"),
  };
  const status=run && ({
    internal:t("অ্যাপের আলোচনা আমার বিক্রিতে দেখুন","See in-app conversations in My sales"),
    queued:t("খোঁজার অপেক্ষায়","Search queued"),running:run.stage==="discovery"?t("ক্রেতা খোঁজা হচ্ছে","Searching for buyers"):t("উত্তর দেখা হচ্ছে","Checking reply"),
    blocked:run.empty?t("কোনো উপযুক্ত ক্রেতা পাওয়া যায়নি। পরে চাহিদা দেখুন।","No suitable buyer found. Check requests later."):t("মিল নেই। ওয়েব অনুসন্ধান বন্ধ।","No internal matches. Web search unavailable."),
    failed:t("যাচাই করা যায়নি। প্রকাশিত চাহিদা দেখুন।","Check failed. Review published requests."),
    needs_approval:run.stage==="outreach"?t("খসড়া অনুমোদনের অপেক্ষায়","Draft awaiting approval"):t("ক্রেতার উত্তর এসেছে। শর্ত যাচাই করুন।","Reply received. Review the terms."),
    sending:t("পাঠানো হচ্ছে","Sending"),waiting_reply:t("উত্তরের অপেক্ষায়","Awaiting reply"),
    stopped:t("যোগাযোগ বন্ধ","Outreach stopped"),completed:t("সিদ্ধান্ত রাখা হয়েছে","Preference saved")
  })[run.status];
  const offer=run?.offer;
  return <div className="buyer-progress">
    <p role="status">{error?t("হালনাগাদ করা যায়নি। আবার চেষ্টা করুন।","Could not update. Try again."):run?t("প্রকাশিত","Listed")+" · "+status:t("অবস্থা দেখা হচ্ছে…","Checking status…")}</p>
    {!error && run && <>
      {run.leads.length>0 && <strong>{t("সম্ভাব্য ক্রেতা","Candidates")} · {n(run.leads.length)}</strong>}
      {run.drafts && <p>{t("আগ্রহ নিশ্চিত করা বাকি","Interest in your listing is unconfirmed")}</p>}
      {run.leads.map(m=><details key={m.id||m.url}>
        <summary>{m.title} · {m.category==="request"?t("প্রকাশিত চাহিদা","Published request"):t("সম্ভাব্য ব্যবসা","Business lead")}</summary>
        <p>{m.description} {m.requirements}</p>
        {m.district && <p>{bn?DISTRICT_NAMES[m.district]||m.district:m.district} · {t("মিলেছে","Matched")} {n(m.matchedKg)} {t("কেজি","kg")} · {t("মোট বাজেট","Total budget")} ৳{n(m.budget)}</p>}
        <p>{t("মিল","Why")} · {m.factors?.map(k=>labels[k]).join(", ")}</p>
        <p>{t("যাচাই বাকি","Check")} · {m.missing?.map(k=>labels[k]).join(", ")}</p>
        {m.retrievedAt && <small>{new Date(m.retrievedAt).toLocaleString(bn?"bn-BD":"en-GB")}</small>}{" "}
        {(/^https:\/\//.test(m.url)||m.url?.startsWith("/farmer?")) && <a href={m.url} rel="noopener noreferrer" target="_blank">{t("উৎস দেখে আগ্রহ যাচাই করুন","Check source and confirm interest")} ↗</a>}
      </details>)}
      {run.drafts && <details><summary>{t("বার্তার খসড়া দেখুন","Review draft")}</summary><p>{bn?run.drafts.bn:run.drafts.en}</p>
        <small>{t("অনুমতি ছাড়া বার্তা যাবে না।","Sending requires approval.")}</small></details>}
      {run.clarification && <p>{run.clarification.interest && <strong>{t("ক্রেতা আগ্রহ জানিয়েছেন। ","Buyer expressed interest. ")}</strong>}{t("দাম, পরিমাণ ও শর্ত আবার জেনে নিন।","Clarify price, quantity and conditions.")} {run.clarification.evidence.join(" · ")}</p>}
      {offer && <>
        <strong>{t("প্রস্তাব যাচাই করুন","Review offer")}</strong>
        {offer.inherited && <strong>{t("আগের শর্তগুলো আবার নিশ্চিত করুন।","Reconfirm terms carried over from the previous offer.")}</strong>}
        <p>{n(offer.quantityKg)} {t("কেজি","kg")} × ৳{n(offer.priceKg)} = ৳{n(offer.gross)} · {t("নিলে বাকি","Remaining if accepted")} {n(offer.remainingKg)} {t("কেজি","kg")}</p>
        <p>{t("পরিবহন","Transport")} · {({buyer:t("ক্রেতা","Buyer"),farmer:t("কৃষক","Farmer"),shared:t("ভাগাভাগি","Shared")})[offer.payer]||"—"} · {t("মোট পরিবহন খরচ","Total transport cost")} ৳{n(offer.transportCost)} · {t("আপনার খরচ","Your transport")} ৳{n(offer.farmerTransport)}</p>
        <p>{t("তোলা","Loading")} ৳{n(offer.loading)} · {t("মোড়ক","Packaging")} ৳{n(offer.packaging)} · {t("নিট","Net")} ৳{n(offer.finalNet)}</p>
        <p>{t("সংগ্রহ","Collection")} · {offer.collectionDate||offer.window?.join(" – ")||"—"} · {offer.paymentMethod==="cash"?t("নগদ","Cash"):offer.paymentMethod||"—"} · {offer.paymentDays===0?t("সংগ্রহের সময়","On collection"):offer.paymentDays? n(offer.paymentDays)+t(" দিন"," days"):"—"}</p>
        <small>{t("ড্যাশ মানে তথ্য বাকি। বিক্রির সিদ্ধান্ত আপনার।","A dash means unknown. You decide whether to sell.")}</small>
        <details><summary>{t("উত্তর দেখুন","Review evidence")}</summary>{offer.evidence?.join(" · ")}</details>
      </>}
    </>}
    <button type="button" onClick={()=>setRefresh(x=>x+1)}>{t("আবার দেখুন","Refresh status")}</button>
    {withdraw && <button type="button" disabled={busy} onClick={()=>void remove()}>{t("তালিকা সরান","Withdraw listing")}</button>}
  </div>;
}
