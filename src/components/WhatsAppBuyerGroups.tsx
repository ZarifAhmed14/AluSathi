import { ExternalLink, MessageCircle } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { whatsappGroups, whatsappInvite } from "@/lib/whatsapp-groups";
import "@/whatsapp-buyer-groups.css";

export default function WhatsAppBuyerGroups() {
  const { language } = useLanguage();
  const bn = language === "bn";
  const mobile = import.meta.env.MODE === "mobile";
  const groups = whatsappGroups.flatMap(group => {
    const url = whatsappInvite(group.url);
    return url ? [{ ...group, url }] : [];
  });
  return <section className="whatsapp-buyer-groups" aria-label={bn ? "WhatsApp-এ ক্রেতাদের সঙ্গে যুক্ত হন" : "Connect with buyers on WhatsApp"}>
    <h2><MessageCircle size={24} aria-hidden="true" />{bn ? "WhatsApp-এ ক্রেতাদের সঙ্গে যুক্ত হন" : "Connect with buyers on WhatsApp"}</h2>
    {groups.length ? <>
      <p>{bn ? "গ্রুপে যোগ দিয়ে আপনার আলুর ছবি, পরিমাণ, দাম ও এলাকার তথ্য দিন। আগ্রহী ক্রেতাদের সঙ্গে সরাসরি কথা বলুন।" : "Join a group and post your potato photos, quantity, price and location. Talk directly with interested buyers."}</p>
      <ul>{groups.map(group => <li key={group.url}><h3>{bn ? group.nameBn : group.name}</h3><a href={group.url} target={mobile ? "_self" : "_blank"} rel="noopener noreferrer">{bn ? "গ্রুপে যোগ দিন" : "Join group"}<ExternalLink size={18} aria-hidden="true" /><span className="sr-only">{mobile ? (bn ? "— অ্যাপের বাইরে খুলবে" : " — opens outside the app") : (bn ? "— নতুন ট্যাবে" : " — opens in a new tab")}</span></a></li>)}</ul>
      <p className="whatsapp-groups-note">{bn ? "এখান থেকে ছবি বা তথ্য নিজে থেকে পাঠানো হবে না। গ্রুপে যোগ দিলে অন্য সদস্যরা আপনার ফোন নম্বর দেখতে পারেন।" : "Your photos and details are not sent automatically. Other group members may be able to see your phone number when you join."}</p>
    </> : <p>{bn ? "এখনো কোনো WhatsApp গ্রুপ যোগ করা হয়নি। গ্রুপের লিংক যোগ হলে এখান থেকে যোগ দিতে পারবেন।" : "No WhatsApp groups have been added yet. You can join here once the group links are added."}</p>}
  </section>;
}
