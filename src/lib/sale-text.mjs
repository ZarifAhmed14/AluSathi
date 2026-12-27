export const digits = value => String(value ?? '').normalize('NFC').replace(/[০-৯]/g, d => String('০১২৩৪৫৬৭৮৯'.indexOf(d)));
export const numbers = value => digits(value).replace(/(\d),(?=\d{3}(?:\D|$))/g,'$1');
export const varieties = [['Diamant','ডায়মন্ড'],['Cardinal','কার্ডিনাল'],['Granola','গ্রানোলা'],['Asterix','অ্যাস্টেরিক্স'],['Lady Rosetta','লেডি রোসেটা'],['Courage','কারেজ'],['Lal Pakri','লাল পাকরি'],['Hagrai','হাগরাই']];
const norm = s => digits(s).toLowerCase().trim();
const aliases = ([en,bn]) => [en,bn,...(en==='Diamant'?['diamond','ডায়মন্ড','ডায়মন্ট']:[])].map(norm);
export function varietyKey(value) {
  const key = norm(value);
  if (['','potatoes','potato','আলু','any'].includes(key)) return '';
  return varieties.find(pair=>aliases(pair).includes(key))?.[0] || key;
}
export function day(value) {
  const s=digits(value);
  return /^\d{4}-\d\d-\d\d$/.test(s) && Number.isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0,10)===s ? s : null;
}
const single = values => new Set(values).size===1 ? values[0] : null;
export function amounts(input) {
  const s = numbers(input).toLowerCase();
  const prices = [];
  const rest=s.replace(/(?<![\d.,+-])(\d+(?:\.\d{1,2})?)\s*(?:taka|tk|bdt|টাকা|৳)\s*(?:per|প্রতি|\/)?\s*(?:kg\b|কেজি)|(?<!\d\s)(?<!\d)(?:per kg|কেজি(?:তে)?|প্রতি কেজি)\s*(\d+(?:\.\d{1,2})?)\s*(?:টাকা|taka|tk|bdt|৳)|(?:৳|bdt|tk)\s*(\d+(?:\.\d{1,2})?)\s*(?:per|\/)\s*(?:kg\b|কেজি)/gi,(_,a,b,c)=>{
    prices.push(Number(a||b||c)); return ' ';
  });
  const quantities=Array.from(rest.matchAll(/(?<![\d.,+-])(\d+(?:\.\d{1,2})?)\s*(kg[s]?\b|কেজি|কিলোগ্রাম|tonnes?\b|tons?\b|টন)/gi), m=>Number(m[1])*(/^(?:t|ট)/.test(m[2])?1000:1));
  return {quantityKg:single(quantities),priceKg:single(prices)};
}
export function parseListing(input,districts) {
  const s=norm(input);
  const district=single(Object.entries(districts).filter(([en,bn])=>s.includes(norm(en)) || (bn && s.includes(norm(bn)))).map(([en])=>en));
  const variety=single(varieties.filter(pair=>aliases(pair).some(name=>s.includes(name))).map(([en])=>en));
  let {quantityKg,priceKg:askingPriceKg}=amounts(s);
  if (/\bor\b|অথবা| বা |থেকে \d|\d\s*[-–]\s*\d/.test(s.replace(/\d{4}-\d\d-\d\d/g,""))) quantityKg=askingPriceKg=null;
  const readyDate=day(single(s.match(/\d{4}-\d\d-\d\d/g)||[]));
  const fields={district,variety,quantityKg,askingPriceKg,readyDate};
  return {...fields,original:input,transport:null,gross:quantityKg && askingPriceKg ? Math.round(quantityKg*askingPriceKg*100)/100 : null,
    missing:Object.keys(fields).filter(k=>!fields[k])};
}
