import { getAccessToken } from '@/integrations/supabase/client';
import {useEffect,useState,useRef} from 'react';
import {useAuth} from '@/contexts/AuthContext';
import '@/agent03.css';
type Offer={offer_id:string;lot_id:string;lot_variety:string;lot_district:string;terms:Record<string,unknown>;created_at:string;decision:string|null};
function OfferComparison({offers}: {offers: Offer[]}) {
 const [costs, setCosts] = useState<Record<string,string>>({});
 const groups = new Map<string, Offer[]>();
 for (const offer of offers) {
   if (!offer.lot_id || offer.decision === 'not_now') continue;
   const group = groups.get(offer.lot_id) || [];
   group.push(offer);
   groups.set(offer.lot_id, group);
 }
 return <>{Array.from(groups, ([lot, group]) => {
   if (group.length < 2) return null;
   const rows = group.map(o => {
     const price = o.terms.pricePerKg, kg = o.terms.quantityKg;
     const text = (costs[o.offer_id+':'+o.created_at] || '').trim().replace(/[০-৯]/g, d => String('০১২৩৪৫৬৭৮৯'.indexOf(d)));
     const valid = typeof price === 'number' && price > 0 && typeof kg === 'number' && kg > 0 && Number.isFinite(price * kg);
     const net = valid && /^\d{1,9}(?:\.\d{1,2})?$/.test(text) ? (price * kg - Number(text)) / kg : null;
     return {o,price,kg,net};
   });
   const best = rows.every(r => r.net !== null) ? Math.max(...rows.map(r => r.net!)) : null;
   return <details key={lot}><summary>দর তুলনা করুন · {group[0].lot_variety} · {group[0].lot_district}</summary>
     <p>প্রতিটি প্রস্তাবের পরিবহন ও অন্যান্য খরচ দিন। খরচ না থাকলে ০ লিখুন। সংগ্রহ ও পেমেন্টের শর্ত মিলিয়ে নিন।</p>
     {rows.map(({o, price, kg, net}, i) => <p key={o.offer_id}>প্রস্তাব {i+1} · {
       typeof price === 'number' && price > 0 && typeof kg === 'number' && kg > 0 && Number.isFinite(price * kg)
       ? "৳" + price + " × " + kg + " কেজি = ৳" + (price * kg).toLocaleString('bn-BD', {maximumFractionDigits: 2})
       : "দাম বা পরিমাণ যাচাই করুন"
     } · {o.terms.buyerConfirmed === true ? "নিশ্চিত" : "যাচাই বাকি"}
       <label className="block">আপনার মোট বিক্রির খরচ (৳) <input className="max-w-full border rounded p-2" inputMode="decimal" maxLength={12} value={costs[o.offer_id+':'+o.created_at] || ''} onChange={e => setCosts({...costs,[o.offer_id+':'+o.created_at]:e.target.value})}/></label>
       {net !== null && <span>খরচ বাদে প্রতি কেজি ৳{net.toLocaleString('bn-BD',{maximumFractionDigits:2})}{net === best ? ' · সর্বোচ্চ নিট দর' : ''}</span>}
     </p>)}
   </details>;
 })}</>;
}
export default function Agent03FarmerOffers(){
 const {user}=useAuth();
 return user ? <FarmerInbox key={user.id}/> : null;
}

function money(value:unknown){
 return typeof value==='number' && Number.isFinite(value) ? '৳'+value.toLocaleString('bn-BD',{maximumFractionDigits:2}) : 'যাচাই বাকি';
}

function FarmerInbox(){
 const revision=useRef(0);
 const [unavailable,setUnavailable]=useState(false);
 const [offers,setOffers]=useState<Offer[]>([]),[error,setError]=useState('');
 useEffect(()=>{
   let active=true, pending=false;
   const refresh=async()=>{
     if(pending || document.hidden || !navigator.onLine) return;
     pending=true;
     const current=revision.current;
     try {
       const response=await fetch('/api/agent03/offers',{
         credentials:'same-origin',headers:{Authorization:'Bearer '+getAccessToken()},signal:AbortSignal.timeout(10000)
       });
       if(!response.ok) throw Error();
       const rows=await response.json();
       if(!Array.isArray(rows)) throw Error();
       if(active && current===revision.current){
         setOffers(rows);
         setUnavailable(false);
       }
     } catch { if(active) setUnavailable(true); }
     finally { pending=false; }
   };
   void refresh();
   const timer=setInterval(refresh,30000);
   document.addEventListener('visibilitychange',refresh);
   window.addEventListener('online',refresh);
   return ()=>{
     active=false;
     clearInterval(timer);
     document.removeEventListener('visibilitychange',refresh);
     window.removeEventListener('online',refresh);
   };
 },[]);
 async function decide(id:string,decision:string){try{const r=await fetch('/api/agent03/decision',{method:'POST',credentials:'same-origin',headers:{Authorization:'Bearer '+getAccessToken(),'Content-Type':'application/json','X-AluSathi-Request':'1'},body:JSON.stringify({offerId:id,decision})});if(!r.ok)throw Error();revision.current++;setError('');setOffers(current=>current.map(o=>o.offer_id===id?{...o,decision}:o));}catch{setError('সিদ্ধান্ত রাখা যায়নি। আবার চেষ্টা করুন।')}}

 return <section className="agent03-card"><h2>ক্রেতার প্রস্তাব</h2>{unavailable&&<p role="alert">প্রস্তাব এখন হালনাগাদ করা যাচ্ছে না।</p>}{error&&<p role="alert">{error}</p>}{!offers.length&&!unavailable&&!error&&<p>এখনও কোনো প্রস্তাব নেই।</p>}<OfferComparison offers={offers}/>{offers.map(o=><article key={o.offer_id}><p>তালিকা: {o.lot_variety} · {o.lot_district}</p><p>দাম: {String(o.terms.pricePerKg??'জানা যায়নি')} টাকা/কেজি · পরিমাণ: {String(o.terms.quantityKg??'জানা যায়নি')} কেজি</p>{"gross" in o.terms && <p>মোট দাম {money(o.terms.gross)} · পরিবহন খরচ {money(o.terms.transportCost)} · আপনার খরচ {money(o.terms.sellingCost)} · হাতে পাবেন {money(o.terms.net)}</p>}<p>সংগ্রহ: {String(o.terms.collectionDateText??'জানা যায়নি')} · পরিবহন: {String(o.terms.transportCostResponsibility??'জানা যায়নি')} · পেমেন্ট: {String(o.terms.paymentTiming??'জানা যায়নি')} {String(o.terms.paymentMethod??'')}</p><p>{o.terms.buyerConfirmed===true?"ক্রেতা শর্ত নিশ্চিত করেছেন।":"ক্রেতার শর্ত নিশ্চিত করা বাকি।"}</p><p>শর্ত: {Array.isArray(o.terms.conditions)&&o.terms.conditions.length?o.terms.conditions.map(String).join("; "):"জানা যায়নি"} · অস্পষ্ট বিষয়: {Array.isArray(o.terms.missingFields)&&o.terms.missingFields.length?o.terms.missingFields.map(String).join(", "):"আরও যাচাই প্রয়োজন"}</p><p>ক্রেতার শর্ত ও অস্পষ্ট তথ্য যাচাই করুন। বিক্রির সিদ্ধান্ত আপনার।</p><button onClick={()=>void decide(o.offer_id,'discuss')}>আলোচনা এগিয়ে নিতে চাই</button> <button onClick={()=>void decide(o.offer_id,'not_now')}>এখন নয়</button>{o.decision&&<p>আপনার পছন্দ সংরক্ষিত।</p>}</article>)}</section>;
}
