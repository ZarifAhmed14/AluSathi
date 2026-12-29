// Append only reviewed aggregates. See docs/evidence.md.
export const approved: {
  page: "evaluation" | "impact";
  topic: string;
  source: string;
  version: string;
  date: string;
  sample: number;
  summary: { en: string; bn: string };
  limit: { en: string; bn: string };
}[] = [{
  page: "evaluation",
  topic: "Buyer ranking · ক্রেতা বাছাই",
  source: "docs/evaluation/README.md",
  version: "v2",
  date: "2026-12-29",
  sample: 50,
  summary: {
    en: "Across 35 development and 15 held-out pools, rankings stayed stable in 1,530 orderings. The simple baseline changed in 1,413.",
    bn: "৩৫টি উন্নয়ন ও ১৫টি আলাদা পরীক্ষার সেটে ১,৫৩০টি বিন্যাসে ক্রম একই ছিল। সাধারণ পদ্ধতিতে ১,৪১৩ বার বদলেছে।",
  },
  limit: {
    en: "Synthetic regression tests only. Across 90 replies and 20 web cases, 33 results differed from expectations.",
    bn: "শুধু কৃত্রিম নমুনায় পরীক্ষা। ৯০টি উত্তর ও ২০টি ওয়েব নমুনায় ৩৩টি ফল প্রত্যাশার সঙ্গে মেলেনি।",
  },
}];
