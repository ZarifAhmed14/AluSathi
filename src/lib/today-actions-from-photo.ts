type Copy = { bn: string; en: string };
type Photo = { date?: string; condition: "healthy" | "marks" | "unclear" };
type Input = {
  photo: Photo | null;
  season: { today: string; day: number | null; language: "bn" | "en" };
  weather: { rain48h: boolean; humid: boolean; fog: boolean };
  khata: { completedIds: string[] };
};

// Fixed order and existing plan wording keep photo findings out of generated advice.
const actionCopy = {
  separate_spotted: {
    text: { bn: "দাগযুক্ত আলুটি আলাদা করে ক্ষতির জায়গা দেখুন।", en: "Keep the marked potato separate and check the damaged area." },
    why: { bn: "ছবির দাগের কারণ নিশ্চিত নয়।", en: "The cause of the marks is not clear." },
  },
  open_drains: {
    text: { bn: "বৃষ্টির আগে পানি বের হওয়ার নালা খোলা আছে কি না দেখুন।", en: "Check that the drainage outlet is clear before the rain." },
    why: { bn: "আজ এলাকায় বৃষ্টির সম্ভাবনা আছে।", en: "Rain is forecast for your area today." },
  },
  check_leaves: {
    text: { bn: "আগে দাগ দেখেছিলেন যে গাছে, সেই গাছ আবার দেখুন।", en: "Recheck plants where you saw marks before." },
    why: { bn: "একই জায়গা আবার দেখলে দাগের পরিবর্তন বোঝা সহজ হয়।", en: "Rechecking the same spot makes changes easier to see." },
  },
  check_crop: {
    text: { bn: "জমির কয়েকটি গাছের পাতা ও গোড়া দেখে নতুন দাগ বা পচনের লক্ষণ আছে কি না দেখুন।", en: "Check the leaves and bases of a few plants for new marks or signs of rot." },
    why: { bn: "আলুটি সুস্থ থাকলেও জমির নিয়মিত পরিচর্যা ও নজরদারি চালিয়ে যেতে হবে।", en: "A healthy potato still needs routine field care and monitoring." },
  },
  retake_photo: {
    text: { bn: "জমির বর্তমান অবস্থার একটি নতুন ছবি খাতায় রাখুন।", en: "Add a new photo to Khata to record the current field condition." },
    why: { bn: "সাম্প্রতিক পরিষ্কার ছবি থাকলে আগের অবস্থার সঙ্গে পরিবর্তন মিলিয়ে দেখা যায়।", en: "A recent clear photo helps you compare changes with the previous record." },
  },
} satisfies Record<string, { text: Copy; why: Copy }>;

export function todayActionsFromPhoto({ photo, season, weather, khata }: Input) {
  const language = season.language;
  const photoAgeDays = photo?.date ? Math.floor((Date.parse(season.today) - Date.parse(photo.date)) / 86400000) : null;
  const old = photoAgeDays === null || !Number.isFinite(photoAgeDays) || photoAgeDays > 7 || photoAgeDays < 0;
  if (!photo) return { actions: [], photoAgeDays: null, stale: false };
  const spotted = photo.condition === "marks";
  const leafStage = season.day !== null && season.day >= 15 && season.day <= 70;
  const candidates = {
    separate_spotted: spotted,
    open_drains: weather.rain48h,
    check_leaves: !old && leafStage && (weather.humid || weather.fog),
    check_crop: !old && photo.condition === "healthy",
    retake_photo: old || photo.condition === "unclear",
  };
  const actions = (Object.keys(actionCopy) as (keyof typeof actionCopy)[])
    .filter(id => candidates[id] && !khata.completedIds.includes(id))
    .slice(0, 3)
    .map(id => ({ id, text: actionCopy[id].text[language], why: actionCopy[id].why[language] }));
  return { actions, photoAgeDays: photoAgeDays !== null && Number.isFinite(photoAgeDays) && photoAgeDays >= 0 ? photoAgeDays : null,
    stale: old, spreadPrevention: spotted ? {
      title: language === "bn" ? "অন্য আলুতে পচন ছড়ানো ঠেকান" : "Prevent rot from spreading to other potatoes",
      body: language === "bn" ? "নরম, ভেজা বা পচা আলু বেছে ভালো আলু থেকে সরিয়ে রাখুন। বাকি আলু শুকনো, ছায়াযুক্ত ও বাতাস চলাচল করে এমন জায়গায় রাখুন। বাছাইয়ের সময় আলুতে আঘাত লাগাবেন না।" : "Separate soft, wet or rotten potatoes from healthy ones. Keep the remaining potatoes in a dry, shaded, well-ventilated place. Avoid bruising potatoes while sorting.",
    } : undefined };
}
