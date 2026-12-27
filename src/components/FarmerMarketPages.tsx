import { useAuth } from "@/contexts/AuthContext";
import { useFarmerListings } from "./useFarmerListings";
import BuyerProgress from './BuyerProgress';
import { numbers, parseListing, varieties as potatoVarieties } from '@/lib/sale-text.mjs';
import { flushDeviceStorage } from "@/mobile/runtime";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Check, ImagePlus, MapPin, MessageCircle, Package, Phone, Users } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { DISTRICT_NAMES } from "@/lib/district-names";
import { notebookToday } from "@/lib/notebook";
import { demoBuyerInterests } from "@/lib/demo-buyer-interests";
import { availableFrom, buyerInterests, draftKey, formDraftKey, marketEvent, providedPhotos, publishLot, readObject, salePhoto, savedPhotos, text, type BuyerInterest, type SaleLot, type ListingDetails } from "@/lib/farmer-market";
import "@/farmer-market.css";
import { record } from "@/lib/farmer-market";
import { publishSharedLot } from "@/lib/shared-listings";
import ExternalBuyerSources from "@/components/ExternalBuyerSources";
import WhatsAppBuyerGroups from "@/components/WhatsAppBuyerGroups";

const mobileBuyerDiscovery = import.meta.env.MODE === "mobile";
const buyerDiscoveryEnabled = import.meta.env.VITE_EXTERNAL_BUYERS === "true" || (mobileBuyerDiscovery && import.meta.env.VITE_EXTERNAL_BUYERS !== "false");
import Agent03FarmerOffers from "@/components/Agent03FarmerOffers";

export default function FarmerMarketPages({view, district}: {view: "market" | "interest" | "my-listings"; district: string}) {
  const {language} = useLanguage(), bn = language === "bn";
  const t = (a:string,b:string) => bn ? a : b;
  const n = (value:number) => value.toLocaleString(bn ? "bn-BD" : "en-BD", {maximumFractionDigits: 3});
  const money = (value:number) => `৳${n(value)}`;
  const {user} = useAuth();
  const profile = readObject("alusathi-farmer-profile-v1");
  const [draft] = useState(() => readObject(draftKey));
  const [unfinished] = useState(() => readObject(formDraftKey));
  const publicationId = useRef(text(unfinished.publicationId,100) || crypto.randomUUID());
  const [details,setDetails] = useState<ListingDetails>(() => Object.fromEntries(["variety","notes","harvestDate","storageDescription","condition","country","purpose","batchCode","packedMonth","collectBy","transport","packaging","readyDate","original"].map(key => [key,text(record(unfinished.details)[key] ?? (key === "variety" ? profile.variety ?? draft.variety : draft[key]),key === "original" ? 500 : key === "notes" ? 300 : key === "storageDescription" ? 200 : 60)])) as ListingDetails);
  const [pickupDays,setPickupDays] = useState([14,30].includes(Number(unfinished.pickupDays)) ? Number(unfinished.pickupDays) : 0);
  const [pickupChanged, setPickupChanged] = useState(false);
  const [quantity,setQuantity] = useState(typeof unfinished.quantity === "string" ? unfinished.quantity : String(draft.quantityKg || ""));
  const [price,setPrice] = useState(typeof unfinished.price === "string" ? unfinished.price : String(draft.askingPriceKg || ""));
  const [photos,setPhotos] = useState(() => savedPhotos(unfinished.photos ?? draft.photos));
  const [editing,setEditing] = useState(text(unfinished.editingId,100));
  const [source,setSource]=useState(details.original||"");
  const [draftWarning,setDraftWarning] = useState("");
  const {lots, pending, failed: stockFailed, retry} = useFarmerListings(user?.id, view==="my-listings");
  const [interests,setInterests] = useState(buyerInterests);
  const [saved,setSaved] = useState<SaleLot | null>(null), [error,setError] = useState("");
  const [busy,setBusy] = useState(false), lock = useRef(false);
  const [filter,setFilter] = useState("all"), [contact,setContact] = useState<string | null>(null);
  const [showExamples,setShowExamples] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null), success = useRef<HTMLDivElement>(null);
  const editLot = editing ? lots.find(l=>l.id===editing) : undefined;
  const [area, setArea] = useState(() => text(unfinished.area,60) || editLot?.district || text(profile.district,60) || district);
  const [upazila, setUpazila] = useState(() => text(unfinished.upazila ?? editLot?.upazila ?? profile.upazila ?? draft.upazila,60));
  const [editLocation, setEditLocation] = useState(false);
  const place = [upazila, bn ? DISTRICT_NAMES[area] || area : area].filter(Boolean).join(", ");
  function updateForm(values: {area?:string; upazila?:string; quantity?:string; price?:string; photos?:{src:string}[]; editingId?:string; details?:ListingDetails; pickupDays?:number}) {
    const next={publicationId:publicationId.current,area:values.area ?? area,upazila:values.upazila ?? upazila,quantity:values.quantity ?? quantity,price:values.price ?? price,photos:values.photos ?? photos,editingId:values.editingId ?? editing,details:values.details ?? details,pickupDays:values.pickupDays ?? pickupDays};
    setArea(next.area);setUpazila(next.upazila);
    setQuantity(next.quantity);setPrice(next.price);setPhotos(next.photos);setEditing(next.editingId);setDetails(next.details);setPickupDays(next.pickupDays);
    try { localStorage.setItem(formDraftKey,JSON.stringify(next));setDraftWarning(""); }
    catch { setDraftWarning(t("লেখা এই মুহূর্তে রাখা যায়নি। পাতা ছাড়ার আগে আবার চেষ্টা করুন।", "Could not save your unfinished details. Try again before leaving this page.")); }
  }
  function startNew() { setSource("");setPickupChanged(false); publicationId.current=crypto.randomUUID();setSaved(null);setError("");updateForm({quantity:"",price:"",photos:[],editingId:"",area:text(profile.district,60)||district,upazila:text(profile.upazila,60),details:{variety:text(profile.variety,60),notes:"",harvestDate:"",storageDescription:""}}); }
  useEffect(() => {
    const refresh = () => { setInterests(buyerInterests()); };
    window.addEventListener("storage",refresh); window.addEventListener("focus",refresh); window.addEventListener(marketEvent,refresh);
    refresh(); return () => { window.removeEventListener("storage",refresh); window.removeEventListener("focus",refresh); window.removeEventListener(marketEvent,refresh); };
  }, []);
  useEffect(() => { if (saved) success.current?.focus(); }, [saved]);
  async function addPhotos(files: FileList | null) {
    if (!files?.length || lock.current) return;
    setError(""); if (files.length > 3) { setError(t("সর্বোচ্চ ৩টি ছবি দিন।", "Add up to 3 photos.")); return; }
    lock.current = true; setBusy(true);
    try { updateForm({photos:await Promise.all(Array.from(files).map(salePhoto))}); }
    catch { setError(t("ছবি রাখা যায়নি। JPG, PNG বা WEBP দিন; প্রতিটি ২ MB-এর মধ্যে।", "Could not add photos. Use JPG, PNG or WebP photos, up to 2 MB each.")); }
    finally { lock.current = false; setBusy(false); if (fileInput.current) fileInput.current.value = ""; }
  }
  async function publish(event: React.FormEvent) {
    event.preventDefault(); if (lock.current) return;
    if (details.original && (!area || !details.variety)) {
      setError(t("জেলা ও জাত নিশ্চিত করুন।","Confirm the district and variety.")); return;
    }
    if (details.original && !details.readyDate && !pickupChanged) {
      setError(t("কবে থেকে নেওয়া যাবে তা নিশ্চিত করুন।","Confirm when collection can start.")); return;
    }
    setError("");
    if (details.collectBy && details.collectBy<(details.readyDate||availableFrom(pickupDays))) {
      setError(t("শেষ তারিখ আগে হতে পারে না।","Check the collection window.")); return;
    }
    const fields=new FormData(event.currentTarget as HTMLFormElement);
    const minimum=numbers(fields.get("minimum")).trim();
    const coordination=user && fields.has("coordinate") ? {
      version:1, flexible:fields.has("flexible"), partial:fields.has("partial"), minimum:minimum?Number(minimum):null,
      minKg:Number(numbers(fields.get("minKg"))), maxCosts:Number(numbers(fields.get("maxCosts"))),timing:fields.get("timing")
    } : undefined;
    if(coordination && (!details.variety || details.variety==="Potatoes" || !area ||
       [coordination.minKg,coordination.maxCosts,coordination.minimum??0].some(v=>!Number.isFinite(v)||v<0||Number(v.toFixed(2))!==v)
       || coordination.minKg>Number(numbers(quantity)) || (minimum && !coordination.minimum) || (coordination.minimum??0)>Number(numbers(price)))){
      setError(t("জাত, জেলা, পরিমাণ ও বিক্রির সীমা মিলিয়ে নিন।","Check variety, district, quantity and limits."));return;
    }
    lock.current=true; setBusy(true);
    try { localStorage.setItem(formDraftKey,JSON.stringify({...readObject(formDraftKey),publicationId:publicationId.current})); await flushDeviceStorage(); const published = publishLot(numbers(quantity),numbers(price),photos,area,editing || undefined,details,pickupDays,upazila,!editing || pickupChanged,publicationId.current); await flushDeviceStorage(); await publishSharedLot(published,details.original,coordination); setSaved(published);setSource("");setPickupChanged(false);publicationId.current=crypto.randomUUID();updateForm({quantity:"",price:"",photos:[],editingId:"",pickupDays:0,area:text(profile.district,60)||district,upazila:text(profile.upazila,60),details:{variety:text(profile.variety,60),notes:"",harvestDate:"",storageDescription:""}}); }
    catch (reason) { setError(reason instanceof Error && reason.message === "shared_database_not_configured" ? t("তালিকা এই ডিভাইসে আছে। বাজারের সার্ভার সংযুক্ত নেই, তাই ক্রেতারা দেখতে পাচ্ছেন না।", "Saved on this device. Shared storage is not configured, so buyers cannot see this listing.") : reason instanceof Error && reason.message === "shared_publish_failed" ? t("তালিকা এই ফোনে আছে, কিন্তু ক্রেতাদের কাছে পৌঁছায়নি। ইন্টারনেট দেখে আবার বাজারে ছাড়ুন।", "Your listing is saved on this device but has not reached buyers. Check your connection and publish again.") : reason instanceof Error && reason.message === "harvest" ? t("আলু তোলার সঠিক তারিখ দিন—ভবিষ্যতের নয়।", "Please check the harvest date. It cannot be in the future.") : reason instanceof Error && reason.message === "invalid" ? t("পরিমাণ, দাম ও অন্তত একটি ছবি দিন। এলাকা প্রোফাইলে ঠিক করুন।", "Enter the quantity, price and at least 1 photo. Set your location in your profile.") : t("রাখা যায়নি। ব্রাউজারের জায়গা খালি করে আবার চেষ্টা করুন; আপনার লেখা আছে।", "Could not save. Free some space in this browser and try again. Your details are still here.")); }
    finally { lock.current = false; setBusy(false); }
  }
  const current = interests.filter(item => !/^\d{4}-\d{2}-\d{2}$/.test(item.expires) || item.expires >= notebookToday());
  const exampleMode = showExamples || !current.length;
  const examples: BuyerInterest[] = demoBuyerInterests.map(item => ({id:item.id,buyer:bn ? item.nameBn : item.name,quantity:item.quantity,lot:bn ? "ডায়মন্ড" : item.variety,notes:bn ? item.noteBn : item.note,district:item.district,price:item.price,phone:"",whatsapp:"",expires:""}));
  const displayed = (exampleMode ? examples : current).filter(item => filter === "all" || item.district === area);
  const preview = (lot:SaleLot) => `/marketplace/buyer.html?lot=${encodeURIComponent(lot.id)}&preview=farmer#buyer-detail`;
  if (view === "my-listings") return <section className="farmer-market-page app-shell"><h1>{t("আমার তালিকা", "My listings")}</h1><Link to="/transactions">{t("লেনদেন ও বাকি টাকা", "Transactions and balances")}</Link><Agent03FarmerOffers bn={bn}/>{buyerDiscoveryEnabled && lots.length > 0 && <WhatsAppBuyerGroups />}{stockFailed && <p role="alert">{t("তালিকা হালনাগাদ হয়নি।","Listings could not be refreshed.")} <button type="button" onClick={retry}>{t("আবার চেষ্টা করুন","Retry")}</button></p>}
  {pending ? <p role="status">{t("তালিকা দেখা হচ্ছে…","Loading listings…")}</p> : lots.length ? lots.map(lot=><article className="fm-form" key={lot.id}><h2>{lot.variety}</h2><p>{lot.available == null ? t("এই ডিভাইসের কপি · মজুত যাচাই হয়নি","Device copy · stock unverified") : n(lot.available)+" "+t("কেজি", "kg")} · {money(lot.askingPriceKg)} / {t("কেজি", "kg")}</p><p>{lot.upazila && lot.upazila+", "}{bn ? DISTRICT_NAMES[lot.district] || lot.district : lot.district}</p>{!lot.remoteOnly && <BuyerProgress id={lot.id} withdraw/>}{lot.editable && <button type="button" onClick={()=>{setPickupChanged(false);updateForm({area:lot.district,upazila:lot.upazila,editingId:lot.id,quantity:String(lot.quantityKg),price:String(lot.askingPriceKg),photos:lot.photos,details:{variety:lot.variety,notes:text(lot.notes,300),harvestDate:text(lot.harvestDate,10),storageDescription:text(lot.storageDescription,200),condition:text(lot.condition,20),purpose:text(lot.purpose),country:text(lot.country),batchCode:text(lot.batchCode),packedMonth:text(lot.packedMonth),transport:text(lot.transport),packaging:text(lot.packaging),collectBy:text(lot.collectBy),readyDate:text(lot.readyDate)}});window.location.hash="market";}}>{t("এডিট করুন", "Edit")}</button>} {!!lot.available && <a href={preview(lot)}>{t("তালিকা দেখুন", "View listing")}</a>}</article>) : !stockFailed && <p>{t("এখনো কোনো তালিকা নেই।", "No listings yet.")}</p>}<Link to="/farmer#market">{t("আলু বাজারে দিন", "List for sale")}</Link></section>;
  return <section className="farmer-market-page app-shell" aria-labelledby="farmer-market-title">
    <header className="fm-heading"><p className="section-kicker">{view === "market" ? <Package size={18}/> : <Users size={18}/>} {t("কৃষক ও ক্রেতার যোগাযোগ", "Farmer and Buyer contact")}</p><h1 id="farmer-market-title">{view === "market" ? t("আলু বাজারে দিন", "List your potatoes for sale") : t("ক্রেতার আগ্রহ", "Buyer interest")}</h1><p>{view === "market" ? t("পরিমাণ, দাম আর ছবি দিন—ক্রেতারা আপনার আলু দেখতে পারবেন।", "Add your lot details and preview how buyers would see them.") : t("আপনার আলু নিতে আগ্রহী ক্রেতার তথ্য দেখে সরাসরি কথা বলুন।", "See Buyers interested in your potatoes and contact them directly.")}</p></header>
    {view === "market" ? <>
      {buyerDiscoveryEnabled && <ExternalBuyerSources />}
      {buyerDiscoveryEnabled && mobileBuyerDiscovery && <WhatsAppBuyerGroups />}
      {saved ? <><div className="fm-success" ref={success} tabIndex={-1}><span><Check size={28}/></span><h2>{t("বাজারের তালিকায় রাখা হয়েছে", "Successfully listed")}</h2><p>{n(saved.quantityKg)} {t("কেজি", "kg")} · {money(saved.askingPriceKg)} / {t("কেজি", "kg")}</p><div className="fm-actions"><a className="main-button" href={preview(saved)} target="_blank" rel="noopener noreferrer">{t("ক্রেতার পাতায় দেখুন", "View Buyer page")}<ArrowRight size={18}/></a><button className="secondary-main" onClick={startNew}>{t("আরও আলু যোগ করুন", "Add another lot")}</button></div><small>{t("এটি তালিকায় যোগ হয়েছে—বিক্রি হয়ে যায়নি।", "Listed does not mean sold.")}</small></div><BuyerProgress id={saved.id}/>{buyerDiscoveryEnabled && !mobileBuyerDiscovery && <WhatsAppBuyerGroups />}</> : <form className="fm-form" onSubmit={publish} noValidate>
        {editing && <div className="fm-editing"><strong>{t("আগের তালিকা বদলাচ্ছেন", "Editing an existing listing")}</strong><button type="button" className="secondary-main" onClick={startNew}>{t("বাতিল করুন", "Cancel edit")}</button></div>}
        {!editing && <details className="buyer-progress"><summary>{t("বর্ণনা থেকে তথ্য নিন","Fill from a description")}</summary>
          <label>{t("আলুর বিবরণ","Lot description")}<textarea maxLength={500} value={source} onChange={e=>setSource(e.target.value)}/></label>
          <button type="button" disabled={!source.trim()} onClick={()=>{
            const data=parseListing(source,DISTRICT_NAMES);
            setPickupChanged(false);setEditLocation(true);setError("");
            updateForm({quantity:String(data.quantityKg||""),price:String(data.askingPriceKg||""),area:data.district||"",upazila:"",
              details:{...details,original:source,variety:data.variety||"",readyDate:data.readyDate||""}});
          }}>{t("তথ্য সাজান","Extract details")}</button>
        </details>}
        {details.original && <p role="status">{t("খসড়া। অনুপস্থিত তথ্য দিন ও তারিখ নিশ্চিত করুন।","Suggested details. Fill in gaps and confirm the date.")}</p>}
        <div className="fm-location"><MapPin size={19}/><span>{place}</span><button type="button" onClick={()=>setEditLocation(!editLocation)}>{t("বদলান", "Edit area")}</button></div>
        {editLocation && <div className="fm-fields"><label>{t("জেলা", "District")}<select value={area} onChange={e=>updateForm({area:e.target.value,upazila:""})}>{!area && <option value="">{t("জেলা বাছুন","Select district")}</option>}{Object.entries(DISTRICT_NAMES).map(([id,name])=><option key={id} value={id}>{bn ? name : id}</option>)}</select></label><label>{t("উপজেলা", "Upazila")}<input value={upazila} maxLength={60} onChange={e=>updateForm({upazila:e.target.value})}/></label><button type="button" onClick={()=>setEditLocation(false)}>{t("ঠিক আছে", "Done")}</button></div>}
        <div className="fm-fields"><label><span>{n(1)} · {t("কত কেজি বিক্রি করবেন?", "How many kg?")}</span><div className="fm-unit"><input name="quantityKg" inputMode="decimal" value={quantity} maxLength={12} onChange={e=>updateForm({quantity:e.target.value})} placeholder={t("যেমন ২০০", "e.g. 200")}/><b>{t("কেজি", "kg")}</b></div></label><label><span>{n(2)} · {t("প্রতি কেজি কত টাকা চান?", "Asking price per kg?")}</span><div className="fm-unit"><input name="askingPriceKg" inputMode="decimal" value={price} maxLength={10} onChange={e=>updateForm({price:e.target.value})} placeholder={t("যেমন ২২", "e.g. 22")}/><b>৳ / {t("কেজি", "kg")}</b></div></label>
          <label className="fm-pickup"><span>{n(3)} · {t("কবে থেকে নিতে পারবেন?", "When can buyers collect?")}</span><select name="pickupDays" value={details.readyDate ? -2 : details.original && !pickupChanged ? -3 : editing && !pickupChanged ? -1 : pickupDays} onChange={e=>{setPickupChanged(true);updateForm({pickupDays:Number(e.target.value),details:{...details,readyDate:""}});}}>
            {details.readyDate && <option value={-2}>{details.readyDate}</option>}
            {details.original && !pickupChanged && <option disabled value={-3}>{t("সময় বাছুন","Select availability")}</option>}{editing && !pickupChanged && <option value={-1}>{t("আগের তারিখ", "Existing date")}: {text(editLot?.readyDate,10)}</option>}<option value={0}>{t("আজ থেকে", "From today")}</option><option value={14}>{t("২ সপ্তাহ পর", "In 2 weeks")}</option><option value={30}>{t("১ মাস পর", "In 1 month")}</option></select></label>
          <label><span>{t("আলুর জাত", "Potato variety")}</span><select name="variety" value={details.variety === "Potatoes" ? "" : details.variety} onChange={e=>updateForm({details:{...details,variety:e.target.value}})}>
            <option value="">{t("জাত বাছুন", "Choose a variety")}</option>
            {details.variety && details.variety !== "Potatoes" && !potatoVarieties.some(([value])=>value===details.variety) && <option value={details.variety}>{details.variety}</option>}
            {potatoVarieties.map(([value,label])=><option key={value} value={value}>{t(label,value)}</option>)}
          </select></label>
        </div>
        <details className="buyer-progress"><summary>{t("সংগ্রহের সময়, মোড়ক ও পরিবহন","Collection window, packaging and transport")}</summary>
          <div className="fm-fields">
            <label>{t("শুরুর তারিখ","Exact start date")}<input type="date" value={details.readyDate||""} onChange={e=>updateForm({details:{...details,readyDate:e.target.value}})}/></label>
            <label>{t("শেষ তারিখ","Collect by")}<input type="date" value={details.collectBy||""} onChange={e=>updateForm({details:{...details,collectBy:e.target.value}})}/></label>
            <label>{t("অবস্থা","Condition")}<select value={details.condition||""} onChange={e=>updateForm({details:{...details,condition:e.target.value}})}>
              <option value="">{t("জানা নেই","Unknown")}</option><option value="harvested">{t("তোলা হয়েছে","Harvested")}</option><option value="unharvested">{t("জমিতে","In field")}</option><option value="cold-storage">{t("হিমাগারে","Cold storage")}</option>
            </select></label>
            <label>{t("ব্যবহার","Intended use")}<select value={details.purpose||""} onChange={e=>updateForm({details:{...details,purpose:e.target.value}})}>
              <option value="">{t("জানা নেই","Unknown")}</option><option value="table">{t("খাবার","Table")}</option><option value="seed">{t("বীজ","Seed")}</option><option value="processing">{t("প্রক্রিয়াজাতকরণ","Processing")}</option>
            </select></label>
            <label>{t("মোড়ক","Packaging")}<input maxLength={60} value={details.packaging||""} onChange={e=>updateForm({details:{...details,packaging:e.target.value}})}/></label>
            <label>{t("পরিবহন","Transport")}<select value={details.transport||""} onChange={e=>updateForm({details:{...details,transport:e.target.value}})}>
              <option value="">{t("আলোচনা বাকি","To discuss")}</option><option value="buyer">{t("ক্রেতা","Buyer")}</option><option value="farmer">{t("কৃষক","Farmer")}</option><option value="shared">{t("ভাগাভাগি","Shared")}</option>
            </select></label>
          </div>
        </details>
        <fieldset className="fm-photos"><legend>{n(4)} · {t("আলুর ছবি দিন", "Add potato photos")}</legend><p>{t("নিজের ছবি দিন, অথবা নিচের দেওয়া ছবি বাছুন।", "Upload your photos or choose the provided photos below.")}</p><div className="fm-photo-strip">{photos.map((p,i)=><div key={i}><img src={p.src} alt={`${t("বাছাই করা ছবি", "Selected photo")} ${i+1}`}/><button type="button" disabled={busy} aria-label={`${t("ছবি সরান", "Remove photo")} ${i+1}`} onClick={()=>updateForm({photos:photos.filter((_,index)=>index!==i)})}>×</button></div>)}<label className="fm-upload"><ImagePlus size={26}/><strong>{busy ? t("ছবি তৈরি হচ্ছে…", "Preparing photos…") : t("ছবি যোগ করুন", "Add photos")}</strong><small>JPG / PNG / WEBP · 2 MB · {t("সর্বোচ্চ ৩টি", "up to 3")}</small><input ref={fileInput} type="file" accept="image/jpeg,image/png,image/webp" multiple disabled={busy} onChange={e=>void addPhotos(e.target.files)}/></label></div><div className="fm-provided-photos" aria-label={t("দেওয়া ছবি", "Provided photos")}>{providedPhotos.map((p,i)=><button type="button" key={p.src} disabled={busy} aria-label={`${t("দেওয়া ছবি", "Provided photo")} ${i+1}`} aria-pressed={photos.some(s=>s.src===p.src)} onClick={()=>updateForm({photos:photos.some(s=>s.src===p.src) ? photos.filter(s=>s.src!==p.src) : [...photos,p].slice(-3)})}><img src={p.src} alt=""/><span>{t("ছবি", "Photo")} {n(i+1)}{photos.some(s=>s.src===p.src) && <Check size={15}/>}</span></button>)}</div><button type="button" className="fm-provided" disabled={busy} onClick={()=>updateForm({photos:providedPhotos})}>{t("তিনটি ছবিই নিন", "Use all three photos")}</button></fieldset>
        {Number(numbers(price))>0 && Number(numbers(quantity))>0 && <p>{t("মোট চাওয়া দাম","Gross asking value")} · {money(Number(numbers(price))*Number(numbers(quantity)))} · {t("তথ্য মিলিয়ে তারপর প্রকাশ করুন।","Check the details before publishing.")}</p>}
        {quantity && price && (!details.original || details.readyDate || pickupChanged) && <p>{t("প্রকাশের আগে যাচাই করুন","Check before publishing")} · {quantity} {t("কেজি","kg")} × ৳{price} · {details.readyDate||availableFrom(pickupDays)}</p>}
        {user && <div className="coord-pref" key={editing||"new"}>
          <label><input type="checkbox" name="coordinate"/> {t("এই তালিকার জন্য আলুসাথীকে আগ্রহী ক্রেতাদের সঙ্গে অ্যাপে কথা বলতে ও দরদাম করতে দিচ্ছি। চুক্তি শুধু আমার অনুমতিতে।","Allow in-app matching and negotiation for this listing. Only I can approve a deal.")}</label>
          <small>{t("অনুমতি ফিরিয়ে নিতে পারবেন। শুরু থেকে ১৪ দিন বা নির্ধারিত শেষ তারিখ পর্যন্ত।","Revocable. Until your deadline or 14 days after availability.")}</small>
          <details><summary>{t("বিক্রির সীমা ও পেমেন্ট","Limits and payment")}</summary>
            {!details.transport&&<label><input type="checkbox" name="flexible"/> {t("খরচের সীমার মধ্যে পরিবহন নিয়ে আলোচনা চলবে","Consider other transport arrangements within my cost cap")}</label>}
            <label><input type="checkbox" name="partial"/> {t("আংশিক বিক্রি চলবে","Allow partial sale")}</label>
            <label>{t("খরচ বাদে সর্বনিম্ন ৳/কেজি (গোপন)","Private minimum net ৳/kg")}<input name="minimum" inputMode="decimal" defaultValue={text(profile.minimumNetPrice,12)}/></label>
            <label>{t("সর্বনিম্ন পরিমাণ (কেজি)","Minimum kg")}<input name="minKg" inputMode="decimal"/></label>
            <label>{t("আমার সর্বোচ্চ খরচ (৳)","My cost limit (৳)")}<input name="maxCosts" inputMode="decimal" defaultValue="0"/></label>
            <label>{t("টাকা নেব","Payment")}<select name="timing"><option value="pickup">{t("সংগ্রহের সময়","At pickup")}</option><option value="7days">{t("৭ দিনের মধ্যে","Within 7 days")}</option></select></label>
          </details>
          <small>{t("অন্য কিছু না বাছলে পুরো পরিমাণ, ক্রেতার পরিবহন, আপনার খরচ শূন্য, সংগ্রহের সময় পেমেন্ট। চাওয়া দামের নিচে নয়। গাড়ি ছাড়ার আগে ক্রেতা বাতিল করতে পারবেন।","Default is full lot, buyer pickup, no farmer expenses, payment at pickup. Asking price or higher. The buyer can cancel before dispatch.")}</small>
        </div>}
        {draftWarning && <p className="fm-error" role="status">{draftWarning}</p>}{error && <p className="fm-error" role="alert">{error}</p>}<div className="fm-form-bottom"><p>{t("ক্রেতা যোগাযোগ করবেন। কেনাবেচার সিদ্ধান্ত আপনারা নেবেন।", "Use WhatsApp to discuss the lot directly with the buyer.")}</p><button className="main-button" type="submit" disabled={busy}>{editing ? t("পরিবর্তন রাখুন", "Save changes") : t("বাজারে ছাড়ুন", "List for sale")}<ArrowRight size={19}/></button></div>
      </form>}
      {saved && error && <p className="fm-error" role="alert">{error}</p>}
    </> : <>
      <div className="fm-example-bar"><div><strong>{exampleMode ? t("ক্রেতার আগ্রহের উদাহরণ", "Example buyer enquiries") : t("আপনার ক্রেতার আগ্রহ", "Your buyer enquiries")}</strong><p>{exampleMode ? t("এই তালিকায় যোগাযোগের নম্বর নেই; কোনো বিজ্ঞপ্তি পাঠানো হয় না।", "These examples have no contact numbers. No notifications are sent.") : t("ক্রেতার সঙ্গে কথা বলুন। দর ও কেনাবেচা আপনারা বাইরে ঠিক করবেন।", "Talk directly. Agree any price and sale outside AluSathi.")}</p></div>{current.length > 0 && <button className="secondary-main" onClick={()=>{setShowExamples(!showExamples);setContact(null)}}>{exampleMode ? t("আসল আগ্রহ দেখুন", "Show actual enquiries") : t("উদাহরণ দেখুন", "View examples")}</button>}</div><div className="fm-interest-toolbar"><div className="fm-filters" aria-label={t("ক্রেতার তালিকা বাছুন", "Filter enquiries")}>{[["area",t("আমার জেলা", "My district")],["all",t("সব ক্রেতা", "All buyers")]].map(([id,label])=><button key={id} aria-pressed={filter===id} onClick={()=>setFilter(id)}>{label}</button>)}</div><span>{t("এলাকা", "Area")}: {bn ? DISTRICT_NAMES[area] || area : area}</span></div>
      <div className="fm-interest-list">{displayed.length ? displayed.map(item=><article key={item.id}>
        <div className="fm-buyer-avatar"><Users size={25}/></div><div className="fm-buyer-copy">
          {exampleMode && <span className="fm-example-label">{t("উদাহরণ", "Example")}</span>}<h2>{item.buyer || t("ক্রেতা", "Buyer")}</h2><p>{n(item.quantity)} {t("কেজি আলু নিতে আগ্রহী", "kg of potatoes wanted")} · {bn ? DISTRICT_NAMES[item.district] || item.district : item.district}</p>
          <dl><div><dt>{t("আলু", "Potatoes")}</dt><dd>{item.lot === "Potatoes" ? t("আলু", "Potatoes") : item.lot}</dd></div><div><dt>{item.contactOnly ? t("তালিকায় দেখানো দাম", "Listed asking price") : t("ক্রেতার বলা দাম", "Buyer’s stated price")}</dt><dd>{item.price ? `${money(item.price)} / ${t("কেজি", "kg")}` : t("কথা বলে জানুন", "Ask the buyer")}</dd></div><div><dt>{item.contactOnly ? t("ওই দরে মোট", "Total at that price") : t("মোট", "Total")}</dt><dd>{item.price ? money(item.quantity * item.price) : "—"}</dd></div></dl>
          {item.contactOnly && <p className="fm-enquiry-note">{t("এটি শুধু আগ্রহের খবর, দামে সম্মতি বা কেনাকাটা নয়।", "This is only an enquiry. It is not an agreed price or purchase.")}</p>}
          {exampleMode && <p className="fm-example-description">{item.notes}</p>}{!exampleMode && item.notes && <details><summary>{t("আরও কথা", "Notes")}</summary><p>{item.notes}</p></details>}
          <button className="secondary-main" aria-expanded={contact===item.id} onClick={()=>setContact(contact===item.id ? null : item.id)}><MessageCircle size={18}/>{t("যোগাযোগ করুন", "Contact buyer")}</button>
          {contact===item.id && <div className="fm-contact">{item.phone && <a className="main-button" href={`tel:${item.phone}`}><Phone size={17}/>{t("ফোন করুন", "Call")}</a>}{item.whatsapp && <a className="secondary-main" href={`https://wa.me/${item.whatsapp.replace(/^\+/,"")}`} target="_blank" rel="noopener noreferrer">WhatsApp</a>}{!item.phone && !item.whatsapp && <p>{exampleMode ? t("আসল ক্রেতা নম্বর দিলে এখানে ফোন ও WhatsApp বোতাম দেখা যাবে। উদাহরণ থেকে কাউকে কল করা যাবে না।", "Call and WhatsApp appear here if a Buyer shares a number. You cannot call anyone from an example.") : t("এই ক্রেতার যোগাযোগের নম্বর রাখা নেই।", "No contact number is saved for this buyer.")}</p>}</div>}
        </div></article>) : <div className="fm-empty fm-interest-empty"><Users size={36}/><h2>{t("এখন কোনো ক্রেতার খবর নেই", "No buyer enquiries here yet")}</h2><p>{filter === "area" && current.length ? t("আপনার জেলার জন্য চাহিদা নেই। অন্য জেলার ক্রেতাদেরও দেখতে পারেন।", "No enquiries match your district. You can also check other districts.") : t("আলু বাজারে রাখুন। এখানে ক্রেতার আগ্রহের তথ্য থাকলে দেখতে পারবেন।", "List your potatoes for sale. Any saved Buyer enquiries will appear here.")}</p><Link className="main-button" to="/farmer#market">{t("আলু বাজারে দিন", "List for sale")}<ArrowRight size={18}/></Link></div>}</div>
      <p className="fm-footnote">{t("এখানে রাখা আগ্রহের তথ্য দেখা যাচ্ছে; নতুন খবর অন্য ফোন থেকে নিজে আসবে না। যোগাযোগ মানেই বিক্রি নয়।", "These enquiries are saved in this browser. New enquiries from other devices do not appear automatically. Contact does not confirm a sale.")}</p>
    </>}
  </section>;
}
