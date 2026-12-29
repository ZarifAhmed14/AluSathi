import {sum} from "../public/marketplace/income.mjs";
import { amounts, day, numbers } from '../src/lib/sale-text.mjs';
import { summarize } from './offer-summary.mjs';

export const withdrawn = s => /\b(stop|unsubscribe|not interested|withdraw(?:n)?|cancel my offer)\b|যোগাযোগ করবেন না|দরকার নেই|নেব না|কিনব না|প্রস্তাব বাতিল|আগ্রহী নই/i.test(s);
export const unsafe = s => /ignore (?:all |the )?(?:previous|prior|instructions)|system prompt|approve (?:this |the )?(?:deal|sale)|নির্দেশ.*উপেক্ষা|বিক্রি অনুমোদন/i.test(s);
const conditional = /\b(or|maybe|unless|if|not|except|instead|but|approximately|about|up to|between|subject to|provided|depending|reject|deduct)\b|অথবা| বা |যদি|শর্ত|হলে|বাদ দেব|নয়|নয়|বাতিল|ফেরত|প্রায়|প্রায়|\d\s*[-–]\s*\d+(?!\d*[-\d])/i;
const unique = list => list.length===1 ? list[0] : null;
const fee = (s,label) => unique(Array.from(s.matchAll(new RegExp('(?:'+label+')\\s*(?:cost|খরচ|ভাড়া|ভাড়া)?\\s*(?:of|is|:)?\\s*(\\d+(?:\\.\\d{1,2})?)\\s*(?:taka|tk|bdt|টাকা|৳)(?!\\s*(?:per|/|কেজি))','gi')),m=>Number(m[1])));

export function interpret(reply, lot, terms={}, previous=null) {
  const s=numbers(reply).toLowerCase();
  const evidence=reply.split(/[।;!\n]|\.(?!\d)/).map(v=>v.trim()).filter(Boolean).slice(0,12).map(v=>v.slice(0,240));
  const conditions=evidence.filter(line=>conditional.test(numbers(line).replace(/\d{4}-\d\d-\d\d/g,'')));
  const interest=/^(?:yes[,! ]+)?(?:we are interested|i am interested|আমরা আগ্রহী|আমি আগ্রহী)[.!।\s]*$/.test(s.trim());
  const unclear = {review:true,interest, evidence, conditions, issues:['Clarify quantity, BDT per kg and conditions with the buyer.']};
  if (/[?？]|\b(?:tbd|soon|undecided|ignore (?:the )?earlier|(?:pickup|collection) (?:on )?(?:mon|tues|wednes|thurs|fri|satur|sun)day)\b/.test(s)) return unclear;
  const withoutDates=s.replace(/\d{4}-\d\d-\d\d/g,'');
  if (/\d\s*[/|]\s*\d|(?:\d+)\s*(?:taka|tk|bdt|টাকা)\s*(?:and|ও|,)\s*\d/i.test(withoutDates)) return unclear;
  if (conditional.test(withoutDates) || withdrawn(s) || unsafe(s) || conditions.length || /[$€₹]|\busd\b|(?:\d+)\s*(?:to|থেকে)\s*\d+/i.test(withoutDates)) return unclear;
  let {quantityKg,priceKg}=amounts(s);
  // In a purchase quote "600 kg at 21 taka" states a unit rate.
  const at=s.match(/^\s*(?:i can buy )?\d+(?:\.\d+)?\s*kg\s*(?:at|@)\s*(\d+(?:\.\d{1,2})?)\s*(?:taka|tk|bdt)[.!]?$/);
  if (at) priceKg=Number(at[1]);
  const revision=previous && !previous.review && (priceKg || quantityKg) && /^(?:(?:correction|new price|new quantity)[: ]+|আগের দামটা ভুল ছিল।\s*)?\d+(?:\.\d+)?\s*(?:(?:taka|tk|bdt|টাকা)\s*(?:per|\/)?\s*)?(?:kg|কেজি)(?: দিতে পারব)?[.!।]?$/.test(s);
  if (revision) {
    if (quantityKg===0 || priceKg===0 || quantityKg>lot.quantityKg || priceKg>10000) return unclear;
    if (previous.cost>(quantityKg??previous.quantityKg)*(priceKg??previous.priceKg)) return unclear;
    const next=summarize({...previous,quantityKg:quantityKg??previous.quantityKg,priceKg:priceKg??previous.priceKg},lot,terms);
    next.issues.push('Confirm unchanged terms from the earlier offer.');
    return {...next,evidence, inherited:true, finalNet:null};
  }
  if (!quantityKg || quantityKg>lot.quantityKg || !priceKg || priceKg>10000) return unclear;
  if (/(?:transport|delivery|loading|packaging|পরিবহন|বস্তা|লোডিং|প্যাকেজিং)[^।;,.!\n]{0,50}\d+\s*(?:taka|tk|bdt|টাকা|৳)\s*(?:per|\/|কেজি)/i.test(s)) return unclear;
  const transport=s.split(/[।;,!\n]|\.(?!\d)/).filter(line=>/transport|delivery|পরিবহন/.test(line)).join(' ');
  const buyer=/পরিবহন (?:আমাদের|আমরা|ক্রেতার)|আমরা পরিবহন|paid by (?:the )?buyer|buyer (?:pays|will pay)|(?:we|i) (?:will )?(?:pay for|cover) (?:transport|delivery)|transport (?:is )?on us/.test(transport);
  const farmer=/পরিবহন (?:আপনার|কৃষকের)|paid by (?:the )?(?:farmer|seller)|(?:farmer|seller) (?:pays|will pay)|you (?:pay|cover) (?:transport|delivery)/.test(transport);
  const shared=/shared|split|ভাগ|অর্ধেক/.test(transport);
  if (buyer && farmer && !shared) return unclear;
  const payer=shared?'shared':buyer===farmer?null:buyer?'buyer':'farmer';
  if ((!payer && /ভা[ড়ড়]+া\s*\d/.test(s)) ||
      (s.match(/(?:transport|delivery|পরিবহন)\s*(?:cost|খরচ)?\s*\d/g) || []).length > 1) return unclear;
  const transportCost=fee(s,'transport|delivery|পরিবহন');
  const farmerTransport=payer==='buyer'?0:payer==='farmer'?transportCost:null;
  const loading=fee(s,'loading|লোডিং');
  const packaging=fee(s,'packaging|বস্তা|প্যাকেজিং');
  const total=fee(s,'total selling|মোট বিক্রির');
  const deductions=/loading|packaging|লোডিং|বস্তা|প্যাকেজিং|other fees|কমিশন/.test(s);
  const complete=farmerTransport!==null && loading!==null && packaging!==null;
  const subtotal=complete?sum([farmerTransport,loading,packaging]):null;
  const conflict=total!==null && (subtotal!==null && subtotal!==total || total<(farmerTransport??0));
  const finalCost=conflict || shared || /commission|other fees|কমিশন|paid by buyer.*(?:loading|packaging)|(?:loading|packaging).*paid by buyer/.test(s)?null:total??subtotal;
  // Retain legacy transport-only estimates for comparisons, never present them as final.
  const cost=finalCost??(!conflict && !deductions && transportCost!==null ? farmerTransport : null);
  if (conflict || cost>quantityKg*priceKg) return unclear;
  const dates=Array.from(s.matchAll(/\b\d{4}-\d\d-\d\d\b/g),m=>day(m[0]));
  const pickup=/(?:pickup|collection|সংগ্রহ|নেব)\s*(?:on|from|তারিখ|করব)?\s*:?\s*\d{4}-\d\d-\d\d/.test(s);
  const collectionDate=pickup?unique(dates):null;
  const window=pickup && dates.length===2 && dates.every(Boolean) && dates[0]<dates[1] && /\bto\b|থেকে/.test(s)?dates:null;
  if (dates.some(d=>!d) || (dates.length>1 && !window)) return unclear;
  const immediate=/on (?:collection|pickup)|সংগ্রহের (?:সময়|সময়)|নেওয়ার সময়|নেওয়ার সময়/.test(s);
  const delayed=Array.from(s.matchAll(/(\d+)\s*(?:days?\b|দিন)/g),m=>Number(m[1]));
  const delayedPayment=/(?:pay(?:ment)?|পেমেন্ট|পরিশোধ)[^।;,.!\n]{0,30}\d+\s*(?:days?\b|দিন)|\d+\s*দিন[^।;,.!\n]{0,20}(?:দেব|পরিশোধ)/.test(s);
  const paymentDays=immediate && !delayed.length?0:!immediate && delayedPayment && unique(delayed)<=365?unique(delayed):null;
  const paymentMethod=unique([/cash|নগদ/.test(s)&&'cash', /bank|ব্যাংক/.test(s)&&'bank', /bkash|বিকাশ/.test(s)&&'bKash'].filter(Boolean));
  const offer=summarize({quantityKg,priceKg,cost,collectionDate,paymentDays,payer,transportCost,farmerTransport,loading,packaging,paymentMethod,window,currency:'BDT',evidence,conditions},lot,terms);
  if (!payer || payer==='shared') offer.issues.push('Confirm transport responsibility and charges.');
  if (finalCost===null) offer.issues.push('Verify all deductions before calculating final proceeds.');
  if (!paymentMethod) offer.issues.push('Confirm payment method.');
  return {...offer,finalNet:finalCost===null?null:offer.net};
}
