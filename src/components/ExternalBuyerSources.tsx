import { useState } from "react";
import { ChevronDown, ExternalLink, MapPin, MessageCircle, Search, Users } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import "@/external-buyer-sources.css";

const groups = [
  { id: "120064833508166", name: "আলুর বাজার আপডেট", english: "Alur Bazar Update", area: "বাংলাদেশ", areaEnglish: "Bangladesh" },
  { id: "656158592459690", name: "জয়পুরহাটের আলুর বাজার", english: "Joypurhat Potato Market", area: "জয়পুরহাট", areaEnglish: "Joypurhat" },
  { id: "265101079938346", name: "আজকের আলুর বাজার বগুড়া জেলা", english: "Today's Potato Market — Bogura", area: "বগুড়া", areaEnglish: "Bogura" },
];

export default function ExternalBuyerSources() {
  const { language } = useLanguage();
  const bn = language === "bn";
  const t = (bangla: string, english: string) => bn ? bangla : english;
  const [requests, setRequests] = useState(false);
  const mobile = import.meta.env.MODE === "mobile";
  return <details className="external-buyers">
    <summary><Users size={22} aria-hidden="true" /><span>{t("আরও ক্রেতা খুঁজুন", "Find more buyers")}</span><ChevronDown size={20} aria-hidden="true" /></summary>
    <div className="external-buyers-content">
      <p>{t("বাইরের বাজার ও গ্রুপে আলুর ক্রেতা খুঁজুন। মূল পোস্টে চাহিদা ও যোগাযোগের তথ্য মিলিয়ে নিন।", "Find potato buyers in outside markets and groups. Check demand and contact details in the original post.")}</p>
      <div className="external-buyers-options" role="group" aria-label={t("যা দেখতে চান", "Choose what to see")}>
        <button type="button" aria-pressed={!requests} aria-controls="external-buyers-panel" onClick={() => setRequests(false)}>{t("বাজারের গ্রুপ", "Market groups")}</button>
        <button type="button" aria-pressed={requests} aria-controls="external-buyers-panel" onClick={() => setRequests(true)}>{t("চাহিদার পোস্ট", "Buying requests")}</button>
      </div>
      <div id="external-buyers-panel">
        {requests ? <div className="external-buyers-empty" role="status"><MessageCircle size={32} aria-hidden="true" /><h2>{t("এখন কোনো ক্রেতার অনুরোধ যোগ করা হয়নি", "No buying requests have been added yet")}</h2><p>{t("বাজারের গ্রুপে গিয়ে ক্রেতার চাহিদার পোস্ট খুঁজতে পারেন।", "You can look for buying requests in the market groups.")}</p><button type="button" onClick={() => setRequests(false)}>{t("বাজারের গ্রুপ দেখুন", "View market groups")}</button></div>
          : <ul className="external-buyers-groups">{groups.map(group => {
            const url = `https://www.facebook.com/groups/${group.id}/`;
            return <li key={group.id}><div className="external-buyers-icon"><Users size={26} aria-hidden="true" /></div><div className="external-buyers-copy"><h2>{bn ? group.name : group.english}</h2><p><span>{t("পাবলিক গ্রুপ", "Public group")}</span><span><MapPin size={15} aria-hidden="true" />{bn ? group.area : group.areaEnglish}</span></p></div><div className="external-buyers-links"><a href={url} target={mobile ? "_self" : "_blank"} rel="noopener noreferrer">{t("গ্রুপ খুলুন", "Open group")}<ExternalLink size={17} aria-hidden="true" /><span className="sr-only">{mobile ? t("— অ্যাপের বাইরে খুলবে", " — opens outside the app") : t("— নতুন ট্যাবে", " — opens in a new tab")}</span></a><a href={`${url}search/?q=${encodeURIComponent("আলু কিনবো")}`} target={mobile ? "_self" : "_blank"} rel="noopener noreferrer"><Search size={17} aria-hidden="true" />{t("ক্রেতার পোস্ট খুঁজুন", "Search buying posts")}<span className="sr-only">{mobile ? t("— অ্যাপের বাইরে খুলবে", " — opens outside the app") : t("— নতুন ট্যাবে", " — opens in a new tab")}</span></a></div></li>;
          })}</ul>}
      </div>
      <p className="external-buyers-note">{t("এগুলো বাইরের গ্রুপের লিংক। সদস্য বা পোস্ট যাচাই করা হয়নি; এখানে নতুন পোস্ট নিজে থেকে আসে না।", "These links open outside groups. Members and posts are not verified; new posts are not imported here automatically.")}</p>
    </div>
  </details>;
}
