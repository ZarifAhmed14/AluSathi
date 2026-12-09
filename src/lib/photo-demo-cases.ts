export const PHOTO_DEMO_CASES = [
  {
    id: "sample-1",
    image: "/demo-potatoes/sample-1.webp",
    bn: { variety: "ডায়মন্ড", age: "প্রায় ৭৫ দিন", health: "সুস্থ", title: "আলুটি সুস্থ আছে", body: "আলুর খোসায় পচন বা ক্ষতির দৃশ্যমান লক্ষণ নেই।", action: "নিয়মিত পরিচর্যা চালিয়ে যান। বিস্তারিত আজকের কাজে দেখুন।" },
    en: { variety: "Diamant", age: "About 75 days", health: "Healthy", title: "The potato is healthy", body: "No visible signs of rot or damage appear on the skin.", action: "Continue routine care. See today’s tasks for details." },
  },
  {
    id: "sample-2",
    image: "/demo-potatoes/sample-2.webp",
    bn: { variety: "অ্যাস্টেরিক্স", age: "প্রায় ৮২ দিন", health: "সুস্থ", title: "আলুটি সুস্থ আছে", body: "আলুর খোসা স্বাভাবিক দেখাচ্ছে। বড় কোনো ক্ষতির লক্ষণ নেই।", action: "নিয়মিত পরিচর্যা চালিয়ে যান। বিস্তারিত আজকের কাজে দেখুন।" },
    en: { variety: "Asterix", age: "About 82 days", health: "Healthy", title: "The potato is healthy", body: "The skin looks normal, with no signs of major damage.", action: "Continue routine care. See today’s tasks for details." },
  },
  {
    id: "sample-3",
    image: "/demo-potatoes/sample-3.webp",
    bn: { variety: "কার্ডিনাল", age: "প্রায় ৯০ দিন", health: "অসুস্থ", title: "আলুর গায়ে দাগ রয়েছে", body: "আলুর খোসার কয়েকটি জায়গায় দাগ দেখা যাচ্ছে। দাগের কারণ জানতে আরও পরীক্ষা প্রয়োজন।", action: "আলুটি আলাদা রাখুন। আলোতে ঘুরিয়ে দাগের অংশ নরম, ভেজা বা গভীর কি না দেখুন; এমন হলে বস্তায় মেশাবেন না এবং বাছাইয়ের আগে স্থানীয় কৃষি পরামর্শ নিন।" },
    en: { variety: "Cardinal", age: "About 90 days", health: "Unhealthy", title: "The potato has surface marks", body: "Several areas of the skin have visible marks. Further checks are needed to identify the cause.", action: "Keep it separate. Turn it in the light and check the marked area. If soft, wet or deep, do not mix it into a sack. Ask a local agriculture adviser before sorting." },
  },
  {
    id: "sample-4",
    image: "/demo-potatoes/sample-4.webp",
    bn: { variety: "গ্রানোলা", age: "প্রায় ৯৫ দিন", health: "অসুস্থ", title: "আলুতে ক্ষতির লক্ষণ রয়েছে", body: "আলুর খোসা ও বাইরের অংশ ক্ষতিগ্রস্ত হয়েছে। ভালো আলুর সঙ্গে রাখার আগে বাছাই করা প্রয়োজন।", action: "আলাদা রাখুন। হাতে আলতো করে দেখে নরম বা ভেজা অংশ পেলে ওই আলু বস্তায় দেবেন না; কাটাছেঁড়া বা পচন থাকলে স্থানীয় কৃষি পরামর্শ নিন।" },
    en: { variety: "Granola", age: "About 95 days", health: "Unhealthy", title: "Damage is visible", body: "Surface damage is visible in this photo.", action: "Keep it separate. Gently check by hand for soft or wet areas. If you find any, do not put it in the sack. Ask a local adviser if there are cuts or rot." },
  },
  {
    id: "sample-5",
    image: "/demo-potatoes/sample-5.webp",
    bn: { variety: "লেডি রোসেটা", age: "প্রায় ১০০ দিন", health: "অসুস্থ", title: "আলুতে গভীর ক্ষত রয়েছে", body: "আলুর কয়েকটি অংশে গভীর ক্ষত দেখা যাচ্ছে। পচন ছড়িয়েছে কি না যাচাই করা প্রয়োজন।", action: "আলুটি আলাদা পাত্রে রাখুন, বস্তায় বা ভালো আলুর সঙ্গে মেশাবেন না। ক্ষতি নরম, ভেজা বা পচা মনে হলে খাওয়া বা বিক্রির সিদ্ধান্তের আগে স্থানীয় কৃষি কর্মকর্তাকে দেখান।" },
    en: { variety: "Lady Rosetta", age: "About 100 days", health: "Unhealthy", title: "Deep damage is visible", body: "Deep surface damage is visible in this photo.", action: "Keep it in a separate container. Do not mix it into a sack or with good potatoes. If the damage seems soft, wet or rotten, ask a local agriculture officer. Do this before deciding whether to eat or sell it." },
  },
] as const;

export const PHOTO_DEMO_ADVICE = {
  "sample-1": "healthy",
  "sample-2": "healthy",
  "sample-3": "late-blight",
  "sample-4": "fusarium-wilt",
  "sample-5": "leaf-roll-vector",
} as const;

export const PHOTO_DEMO_CREDIT = {
  title: "Multi-view RGB image dataset of four potato varieties with visually assessed scab and dry-rot severity",
  authors: "Samiul Islam Saif, Mst. Fahmida Tasnim Saba, and M Shamim Kaiser",
  url: "https://data.mendeley.com/datasets/rgn2d2jb7f/1",
  license: "https://creativecommons.org/licenses/by/4.0/",
} as const;
