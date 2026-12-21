import ScannerPreparation from "./ScannerPreparation";
import { flushDeviceStorage } from '@/mobile/runtime';
import { foliageFirst, reviewPhoto, type Review } from "@/lib/photo-review";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import "@/farmer-photo.css";
import { Camera, Loader2, ScanLine } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { clearVariety, varietyDecision } from "@/lib/scan-policy";
import { prepareDetector, detectPotato, type PotatoDetection } from "@/lib/potato-object-model";
import { scanPotatoTuberOffline, type TuberModelResult } from "@/lib/tuber-offline-model";
import { scanPotatoVarietyOffline } from "@/lib/variety-offline-model";
import { PHOTO_DEMO_ADVICE, PHOTO_DEMO_CASES } from "@/lib/photo-demo-cases";
import { readFieldActions, saveFieldActions, type FieldAction } from "@/lib/field-actions";
import { localToday } from "@/lib/local-date";
import { photoThumbnail } from "@/lib/photo-thumbnail";
import { centreCropPhoto, checkPhotoQuality, modelCheck, PhotoCheckError } from "@/lib/photo-check";
import PhotoCameraButton from "@/components/PhotoCameraButton";
import { scanPotatoLeafOffline } from "@/lib/leaf-offline-model";

const VARIETY_NAMES = {
  diamant: "Diamant · BARI Alu-7",
  asterix: "Asterix · BARI Alu-25",
  lal_pakri: "Lal Pakri",
};
const MAX_PHOTOS = 3;
const AGE_SIGNS = ["none", "sprouts", "shriveled", "both"] as const;

type VarietyResult = Awaited<ReturnType<typeof scanPotatoVarietyOffline>>;
type Reading = { photoKey?: string; presence?: PotatoDetection; review?: Review | null; variety?: VarietyResult; condition?: TuberModelResult; thumbnail?: string };
type Status = "empty" | "invalid" | "ready-more" | "not-potato" | "needs-potato" | "needs-detail" | "unclear" | "conflict" | "error" | "done";

function storageAgeReading(signs: typeof AGE_SIGNS[number], bn: boolean) {
  if (signs === "sprouts" || signs === "both") return bn
    ? "আন্দাজ: তোলার পর কয়েক সপ্তাহ থেকে কয়েক মাস, অনেক ক্ষেত্রে ১–৫ মাস বা বেশি। গরমে তাড়াতাড়ি, ঠান্ডায় দেরিতে অঙ্কুর বের হতে পারে।"
    : "A guess: a few weeks to months since harvest. This is often 1–5 months or more. Sprouts can grow sooner in warm storage and later in cold storage.";
  if (signs === "shriveled") return bn
    ? "আন্দাজ: কিছুদিন রাখা হয়ে থাকতে পারে, কিন্তু কত দিন তা বলা যায় না। পানি কমে গেলে দ্রুতও আলু কুঁচকে যেতে পারে।"
    : "A guess: it may have been stored for some time. The number of days is not known. Losing water can make potatoes wrinkle quickly.";
  return bn
    ? "আন্দাজ: নতুন তোলা বা ভালোভাবে রাখা পুরোনো আলু—দুটোই হতে পারে। শুধু ছবি দেখে দিনের হিসাব করা যায় না।"
    : "A guess: it may be newly harvested or older and stored well. The photo cannot tell how many days have passed.";
}

function conditionText(label: TuberModelResult["label"], bn: boolean) {
  if (label === "defective") return bn
    ? "ছবিতে ত্রুটির লক্ষণ থাকতে পারে। আলুটি আলাদা করে সব দিক হাতে দেখুন।"
    : "There may be a visible mark or damaged area. Keep the potato separate and check every side by hand.";
  return bn ? "ছবিতে বড় ধরনের দৃশ্যমান ত্রুটি ধরা পড়েনি।" : "No major visible damage was found in this photo.";
}

function failureText(error: PhotoCheckError | null, bn: boolean) {
  const messages = {
    photo_format: ["৮ MB-এর মধ্যে JPG, PNG বা WebP ছবি দিন।", "Choose a JPG, PNG or WebP up to 8 MB."],
    photo_decode: ["ছবিটি খোলা যাচ্ছে না। নতুন ছবি তুলুন বা অন্য JPG, PNG বা WebP দিন।", "This image cannot be opened. Retake it or choose another JPG, PNG or WebP."],
    photo_dimensions: ["ছবির প্রতিটি দিক ১২৮ থেকে ৮,০০০ পিক্সেলের মধ্যে হতে হবে। ফোনের সাধারণ ক্যামেরা মোডে আবার তুলুন।", "Use a photo with each side between 128 and 8,000 pixels. Retake it in your phone's standard camera mode."],
    photo_dark: ["ছবিতে আলো কম। দিনের আলোতে তুলুন, আলুর ওপর যেন ছায়া না পড়ে।", "The photo is too dark. Retake it in daylight without a shadow over the potato."],
    photo_bright: ["ছবিতে আলো বেশি পড়ে অংশ সাদা হয়ে গেছে। ফ্ল্যাশ বন্ধ করে আবার তুলুন।", "The photo is washed out. Turn off the flash and retake it."],
    photo_blurry: ["ছবিতে আলুর বিস্তারিত বোঝা যাচ্ছে না। ক্যামেরা স্থির রেখে আলুর গায়ে ট্যাপ করে ফোকাস করুন।", "The photo has too little detail. Hold the camera still and tap the potato to focus."],
    model_timeout: ["ছবি পরীক্ষা করতে বেশি সময় লাগছে। সংযোগ দেখে আবার চেষ্টা করুন।", "The photo check took too long. Check your connection and retry."],
  };
  if (error && messages[error.code]) return messages[error.code][bn ? 0 : 1];
  if (error?.stage === "leaf") return bn ? "পাতা শনাক্ত করার পরীক্ষাটি চালানো যায়নি। সংযোগ দেখে আবার চেষ্টা করুন।" : "The leaf check could not run. Check your connection and retry.";
  if (error?.stage === "condition") return bn ? "আলুর বাইরের দাগ পরীক্ষার মডেলটি চালানো যায়নি। সংযোগ দেখে আবার চেষ্টা করুন।" : "The surface-check model could not run. Check your connection and retry.";
  return bn ? "আলু শনাক্ত করার মডেলটি চালানো যায়নি। সংযোগ দেখে আবার চেষ্টা করুন।" : "The potato-recognition model could not run. Check your connection and retry.";
}

function statusText(status: Status, bn: boolean, finalCondition: TuberModelResult["label"] | null) {
  const messages = {
    empty: "",
    invalid: bn ? "৮ MB-এর মধ্যে JPG, PNG বা WebP ছবি দিন।" : "Choose a JPG, PNG or WebP up to 8 MB.",
    "ready-more": bn ? "আরেকটি ছবি প্রস্তুত। এবার পরীক্ষা করুন।" : "Another photo is ready. Check it now.",
    "not-potato": bn ? "ছবিতে আলু শনাক্ত হয়নি।" : "No potato detected in this photo.",
    "needs-potato": bn ? "ছবিতে আলু আছে কি না পরিষ্কার নয়। একটি আলু আলাদা করে কাছে থেকে পরিষ্কার ছবি দিন।" : "Potato presence is unclear. Take a clear close-up photo of one potato on its own.",
    "needs-detail": bn ? "এই ছবিতে ফল পরিষ্কার নয়। একই আলুর আরেক দিক থেকে ছবি দিন।" : "The result is unclear. Take another photo of the same potato from a different side.",
    conflict: bn ? "ফল অনিশ্চিত। যাচাইয়ের ফল মেলেনি। নতুন ছবি দিন বা সরাসরি পরীক্ষা করান।" : "Uncertain result. Checks disagree or could not confirm the subject. Retake the photo or ask for a manual review.",
    unclear: bn ? "এই ছবিগুলো থেকে আলু আছে কি না পরিষ্কার হয়নি। দিনের আলোতে একটি নতুন পরিষ্কার ছবি তুলুন।" : "Potato presence is still unclear. Start again with one clear photo in daylight.",
    error: bn ? "ছবিটি পরীক্ষা করা যায়নি। আবার চেষ্টা করুন।" : "The photo could not be checked. Please try again.",
    done: finalCondition ? conditionText(finalCondition, bn) : (bn ? "দৃশ্যমান অবস্থার ফল অনিশ্চিত।" : "The visible condition is unclear."),
  };
  return messages[status];
}

export default function TuberScan({ onLeafPhoto }: {
  onLeafPhoto?: (file: File) => void;
} = {}) {
  const { language } = useLanguage();
  const bn = language === "bn";
  const [review, setReview] = useState<Review | null>();
  const [checkingOnline, setCheckingOnline] = useState(false);
  const activeScan = useRef<AbortController>();
  const recentScans = useRef(new Map<string, { reading: Reading; leaf: typeof leafResult }>());
  const photoIds = useRef(new Map<string, string>());
  const [leafResult, setLeafResult] = useState<Awaited<ReturnType<typeof scanPotatoLeafOffline>> | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [readings, setReadings] = useState<Reading[]>([]);
  const [needsMore, setNeedsMore] = useState(false);
  const [suggestion, setSuggestion] = useState("");
  const [variety, setVariety] = useState<keyof typeof VARIETY_NAMES | null>(null);

  const [ageSigns, setAgeSigns] = useState<typeof AGE_SIGNS[number] | null>(null);
  const [finalCondition, setFinalCondition] = useState<TuberModelResult["label"] | null>(null);
  const [checked, setChecked] = useState(false);
  const [status, setStatus] = useState<Status>("empty");
  const download = useRef<AbortController>();
  const [preparing, setPreparing] = useState(false);
  useEffect(() => () => { download.current?.abort(); activeScan.current?.abort(); }, []);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<PhotoCheckError | null>(null);
  const [varietyUnavailable, setVarietyUnavailable] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [demoId, setDemoId] = useState<string | null>(null);
  const [demoBusy, setDemoBusy] = useState(false);
  const demoTimer = useRef<number>();
  useEffect(() => () => window.clearTimeout(demoTimer.current), []);
  const [savedPhoto, setSavedPhoto] = useState<FieldAction | undefined>();
  const text = status === "error" ? failureText(failure, bn) : statusText(status, bn, finalCondition);
  const demo = PHOTO_DEMO_CASES.find(item => item.id === demoId);

  function savePhotoAdvice(id: string, entry: Pick<FieldAction, "assessments" | "photoKey" | "status" | "details" | "variety" | "cropAge" | "cause" | "advice" | "title" | "body" | "image" | "tuberModelResult">) {
    const date = localToday();
    const action: FieldAction = {
      id, date, district: localStorage.getItem("alusathi-district") || "Rangpur",
      kind: "observation", category: "photo", text: bn ? "ছবি পরীক্ষা" : "Photo check", ...entry,
    };
    saveFieldActions([action, ...readFieldActions().filter(item => item.id !== action.id)].slice(0, 100));
    setSavedPhoto(action);
  }

  function cancelReview() {
    activeScan.current?.abort();
    setCheckingOnline(false);
    setReview(undefined);
  }

  function chooseDemo(item: typeof PHOTO_DEMO_CASES[number]) {
    if (demoBusy || busy) return;
    cancelReview(); setLeafResult(null);
    setFile(null); setPreview(item.image); setChecked(false); setNeedsMore(false);
    setSaveFailed(false); setVarietyUnavailable(false); setFailure(null);
    setDemoId(item.id); setSavedPhoto(undefined); setStatus("empty");
    setDemoBusy(true);
    demoTimer.current = window.setTimeout(() => {
      const profile = item[language];
      const entry: FieldAction = {
        id: `demo-${item.id}-${localToday()}`, date: localToday(), district: localStorage.getItem("alusathi-district") || "Rangpur",
        kind: "observation", category: "photo", text: `${bn ? "ছবি পরীক্ষা" : "Photo check"} · ${profile.variety}`,
        status: profile.health, details: profile.action, variety: profile.variety, cropAge: profile.age,
        title: profile.title, body: profile.body, image: item.image, cause: `${profile.title}. ${profile.body}`,
        advice: PHOTO_DEMO_ADVICE[item.id],
      };
      try { saveFieldActions([entry, ...readFieldActions().filter(action => action.id !== entry.id)].slice(0, 100)); setSavedPhoto(entry); setDemoId(item.id); }
      catch { setDemoId(null); setStatus("error"); }
      setDemoBusy(false);
    }, 1000);
  }

  useEffect(() => () => { if (preview.startsWith("blob:")) URL.revokeObjectURL(preview); }, [preview]);

  function choose(next?: File) {
    if (!next || busy || demoBusy) return;
    setLeafResult(null); cancelReview();
    setDemoId(null);
    setSavedPhoto(undefined);
    setFailure(null); setVarietyUnavailable(false); setSaveFailed(false);
    if (!needsMore) {
      setReadings([]); setVariety(null); setAgeSigns(null); setFinalCondition(null); setChecked(false);
    }
    if (!["image/jpeg", "image/png", "image/webp"].includes(next.type) || next.size > 8 * 1024 * 1024) {
      setFile(null); setPreview("");
      setStatus("invalid");
      return;
    }
    setFile(next); setPreview(URL.createObjectURL(next));
    setStatus(needsMore ? "ready-more" : "empty");
  }

  async function cropPhoto() {
    if (!file || busy || demoBusy) return;
    setBusy(true);
    setLeafResult(null); cancelReview();
    try {
      const cropped = await centreCropPhoto(file);
      setFile(cropped); setPreview(URL.createObjectURL(cropped));
      setReadings([]); setNeedsMore(false); setChecked(false); setStatus("empty");
      setVariety(null); setFinalCondition(null); setAgeSigns(null); setSaveFailed(false);
    } catch (error) { setFailure(error instanceof PhotoCheckError ? error : new PhotoCheckError("photo_decode")); setStatus("error"); }
    finally { setBusy(false); }
  }

  async function inspect() {
    if (!file || busy) return;
    setBusy(true);
    setLeafResult(null);
    setChecked(false);
    setAgeSigns(null);
    setFailure(null); setVarietyUnavailable(false); setSaveFailed(false);
    cancelReview();
    let actionId: string;
    const scan = new AbortController();
    activeScan.current = scan;
    setReview(undefined);
    const previous = needsMore ? readings : [];
    let dayKey: string;
    let prior: FieldAction | undefined;
    const showResult = async (reading: Reading) => {
      const cloud = reading.review;
      const device = reading.presence?.decision ?? "unavailable";
      const condition = reading.condition?.label;
      const subjectConflict = cloud && cloud.choice !== "unclear" &&
        (cloud.choice === "potato" ? device !== "accepted" : device === "accepted");
      const damageConflict = cloud?.choice === "potato" &&
        ((condition === "healthy" && cloud.damage === "marks") ||
         (condition === "defective" && cloud.damage === "clear"));
      const conflict = Boolean(subjectConflict || damageConflict);
      const history = Array.isArray(prior?.assessments) ? prior.assessments : [];
      const assessments = [...history, { at: new Date().toISOString(), device, condition, cloud, conflict }];
      if (conflict || history.some(a => a.conflict)) {
        setChecked(false); setFinalCondition(null); setVariety(null);
        setReadings([]); setNeedsMore(false);
        const warning = statusText("conflict", bn, null);
        try {
          savePhotoAdvice(actionId, {
            photoKey: dayKey, assessments, status: bn ? "অনিশ্চিত" : "Uncertain",
            title: bn ? "ছবি যাচাই প্রয়োজন" : "Photo needs review",
            details: warning, body: warning, image: reading.thumbnail ?? prior?.image,
            advice: assessments.some(item => item.condition === "defective" ||
              (item.device === "accepted" && item.cloud?.damage === "marks")) ? "observe" : undefined,
          });
          await flushDeviceStorage();
        } catch { if (!scan.signal.aborted) setSaveFailed(true); }
        if (!scan.signal.aborted) setStatus("conflict");
        return;
      }
      const next = [...previous, { ...reading, photoKey: dayKey }];
      setReadings(next);
      const accepted = next.filter(item => item.presence?.decision === "accepted");
      const distinct = [...new Map(accepted.map(item => [item.photoKey, item])).values()];
      const match = varietyDecision(distinct.flatMap(item => item.variety ? [item.variety] : []));
      const marks = prior?.advice === "observe" || accepted.some(r => r.condition?.label === "defective" || (r.review?.choice === "potato" && r.review.damage === "marks"));
      const clear = accepted.some(r => r.condition?.label === "healthy");
      const label = marks ? "defective" : clear ? "healthy" : null;
      const hints = distinct.flatMap(({review}) =>
        review?.choice === "potato" && review.variety !== "unknown" ? [review.variety] : []);
      const labels = new Set([...hints, ...accepted.flatMap(r => r.variety ? [r.variety.label] : [])]);
      const confirmed = labels.size === 1 ? match.matched : null;
      const hint = labels.size === 1 && hints.length >= 2 && !confirmed ? hints[0] : null;
      const possible = hint ? (hint === "hagrai" ? "Hagrai" : VARIETY_NAMES[hint]) : "";
      setVariety(confirmed);
      setSuggestion(possible);

      if (accepted.length) {
        setFinalCondition(label);
        setChecked(true);
        setNeedsMore(false);
        setStatus("done");
        const description = (label ? conditionText(label, bn) : (bn ? "আলু শনাক্ত হয়েছে। দৃশ্যমান অবস্থার ফল অনিশ্চিত।" : "Potato detected. The visible condition is unclear.")) + (possible ? (bn ? " সম্ভাব্য জাত: " : " Possible variety: ") + possible : "");
        try { setSaveFailed(false); savePhotoAdvice(actionId, {
          photoKey: dayKey, assessments,
          status: label ? (label === "healthy" ? (bn ? "সুস্থ" : "Healthy") : (bn ? "দাগ আছে" : "Visible marks")) : (bn ? "আলু শনাক্ত হয়েছে" : "Potato detected"),
          details: description, variety: confirmed ? VARIETY_NAMES[confirmed] : undefined,
          title: confirmed ? VARIETY_NAMES[confirmed] : (bn ? "আলুর ছবি" : "Potato photo"), body: description,
          cause: description,
          advice: label === "healthy" ? "healthy" : label ? "observe" : undefined,
          image: accepted.find(r => marks ? r.condition?.label === "defective" || r.review?.damage === "marks" : r.thumbnail)?.thumbnail,
          tuberModelResult: condition === "uncertain" ? undefined : condition,
        }); await flushDeviceStorage(); } catch { if (!scan.signal.aborted) setSaveFailed(true); }
        return;
      }

      setVariety(null); setChecked(false);
      if (next.length < MAX_PHOTOS) {
        setNeedsMore(true);
        setStatus(reading.presence?.decision !== "accepted" ? "needs-potato" : "needs-detail");
      } else {
        setNeedsMore(false);
        setStatus("unclear");
      }
    };
    try {
      const hash = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
      if (scan.signal.aborted) return;
      const key = Array.from(new Uint8Array(hash)).join(".");
      dayKey = [localToday(), localStorage.getItem("alusathi-district"), key].join(":");
      prior = readFieldActions().find(a => a.photoKey === dayKey);
      actionId = prior?.id ?? photoIds.current.get(dayKey) ?? `photo-${crypto.randomUUID()}`;
      if (photoIds.current.size >= 100) photoIds.current.delete(photoIds.current.keys().next().value!);
      photoIds.current.set(dayKey, actionId);
      const cached = recentScans.current.get(key);
      if (!cached) await checkPhotoQuality(file);
      const leaf = cached ? cached.leaf : await foliageFirst(preview)
        ? await modelCheck("leaf", scanPotatoLeafOffline(file)).catch(() => null) : null;
      if (scan.signal.aborted) return;
      function remember(reading: Reading) {
        if (recentScans.current.size >= 16) recentScans.current.delete(recentScans.current.keys().next().value!);
        recentScans.current.set(key, { reading, leaf });
      }
      if (leaf?.label === "potato_plant") {
        remember({});
        setLeafResult(leaf);
        setStatus("empty");
        return;
      }
      let reading: Reading = cached?.reading ?? {};
      let presence = reading.presence;
      if (!cached) {
        const controller = new AbortController();
        download.current = controller;
        setPreparing(true);
        try {
          await prepareDetector(controller.signal);
          if (controller.signal.aborted) return;
          setPreparing(false);
          presence = await modelCheck("presence", detectPotato(file));
        } catch {
          if (controller.signal.aborted) return;
          if (!leaf && !navigator.onLine) throw new PhotoCheckError("model_unavailable", "presence");
        } finally {
          setPreparing(false);
          download.current = undefined;
        }
        if (scan.signal.aborted) return;
        reading = { presence };
        if (presence?.decision === "accepted") {
          const [condition, varietyResult] = await Promise.allSettled([
            modelCheck("condition", scanPotatoTuberOffline(file)), modelCheck("variety", scanPotatoVarietyOffline(file, true)),
          ]);
          if (condition.status === "fulfilled") {
            reading.condition = condition.value;
            if (reading.condition) reading.thumbnail = await photoThumbnail(file).catch(() => undefined);
          } else {
            setFailure(condition.reason instanceof PhotoCheckError ? condition.reason : new PhotoCheckError("model_unavailable", "condition"));
          }
          setVarietyUnavailable(varietyResult.status === "rejected");
          if (varietyResult.status === "fulfilled") reading.variety = varietyResult.value;
        }
        if (presence && (presence.decision !== "accepted" || (reading.condition && reading.variety))) remember(reading);
      }
      const local = presence?.decision === "accepted";
      if (scan.signal.aborted) return;
      const uncertain = !local || !reading.condition || reading.condition.label === "uncertain" ||
        !reading.variety || !clearVariety(reading.variety);
      if (navigator.onLine && uncertain) {
        // Do not publish a provisional all-clear while another assessment is pending.
        setStatus("empty");
        setBusy(false);
        setCheckingOnline(true);
        const assessment = await reviewPhoto(preview, scan.signal);
        if (scan.signal.aborted) return;
        setReview(assessment);

        reading = { ...reading, review: assessment };
      }
      const cloud = reading.review;
      if (!local && cloud?.choice !== "potato") {
        if (leaf || cloud?.choice === "leaf") {
          const foliage = leaf ?? await modelCheck("leaf", scanPotatoLeafOffline(file)).catch(() => null);
          if (scan.signal.aborted) return;
          if (foliage) { setLeafResult(foliage); setStatus("empty"); return; }
        }
        if (!presence) throw new PhotoCheckError("model_unavailable", "presence");
        if (presence.decision === "rejected") {
          setReadings([]); setNeedsMore(false); setVariety(null);
          setStatus("not-potato");
          return;
        }
      }

      if (scan.signal.aborted) return;
      await showResult(reading);
    } catch (error) {
      if (scan.signal.aborted) return;
      setFailure(error instanceof PhotoCheckError ? error : new PhotoCheckError("photo_decode"));
      setStatus("error");
    } finally {
      if (!scan.signal.aborted) { setCheckingOnline(false); setBusy(false); }
    }
  }

  return <section id="scan" className="app-shell potato-scan scroll-mt-24 py-12">
    <span id="tuber" />
    <div className="section-heading"><div><p className="section-kicker"><ScanLine size={16} />{bn ? "ছবি স্ক্যানার" : "Photo check"}</p><h2>{bn ? "ছবি দিন" : "Add a photo"}</h2><p>{bn ? "ছবি বেছে নিলে তার ফল এখানেই দেখাবে।" : "Choose a photo to see its result here."}</p></div></div>
    <div className={`scan-workspace ${!file && !text ? "scan-workspace-empty" : ""}`}>
      <div className="scan-capture">
        <label className={`camera-stage ${preview ? "has-image" : ""}`}>
          <input aria-label={bn ? "ছবি বাছুন" : "Choose photo"} className="sr-only" type="file" accept="image/jpeg,image/png,image/webp" disabled={busy || demoBusy} onChange={event => { choose(event.target.files?.[0]); event.currentTarget.value = ""; }} />
          {preview ? <img src={preview} alt={bn ? "বেছে নেওয়া ছবি" : "Selected photo"} /> : <div className="camera-empty"><span className="leaf-frame"><Camera size={52} /></span><strong>{needsMore ? (bn ? "আরেকটি ছবি দিন" : "Add another photo") : (bn ? "ছবি দিন" : "Add a photo")}</strong><small>JPG, PNG, WebP · {bn ? "সর্বোচ্চ ৮ MB" : "up to 8 MB"}</small></div>}
          {preview && <span className="replace-photo">{bn ? "অন্য ছবি দিন" : "Choose another photo"}</span>}
        </label>
        <div className="photo-capture-actions"><PhotoCameraButton disabled={busy || demoBusy} onCapture={choose} />
          {file && !checked && <button className="secondary-main" type="button" disabled={busy || demoBusy} onClick={cropPhoto}>{bn ? "মাঝের অংশ রাখুন" : "Keep centre square"}</button>}</div>
        <p className="photo-guidance">{bn ? "একটি আলু বা পাতার পরিষ্কার ছবি দিন।" : "Take a clear close-up of one potato or leaf."}</p>
        {file && !demo && <details className="my-2 text-sm">
          <summary id="photo-review-notice">{bn ? "অনলাইন যাচাই ও গোপনীয়তা" : "Online check and privacy"}</summary>
          <p>{bn ? "ফল অনিশ্চিত হলে যাচাইয়ের জন্য ছবির ছোট কপি Groq AI-তে পাঠানো হতে পারে।" : "An uncertain result may send a resized photo to Groq AI for review."}</p>
        </details>}
        {!demo && <button className="main-button" aria-describedby={file ? "photo-review-notice" : undefined} disabled={!file || busy || checkingOnline || demoBusy || status === "needs-potato" || status === "needs-detail"} onClick={inspect}>{busy ? <Loader2 className="animate-spin" /> : <ScanLine />}{busy ? (bn ? "ছবি দেখা হচ্ছে…" : "Checking…") : (bn ? "ছবি পরীক্ষা করুন" : "Check photo")}</button>}
        <details className="my-3 text-sm">
          <summary>{bn ? "অফলাইন সেটিংস" : "Offline settings"}</summary>
          <ScannerPreparation bn={bn} disabled={busy || demoBusy} />
        </details>
      </div>
      {demoBusy && <p className="result-stage photo-demo-calculating" role="status"><Loader2 size={20} className="animate-spin" />{bn ? "ছবি দেখা হচ্ছে…" : "Checking your photo…"}</p>}
      {checkingOnline && <p role="status">{bn ? "অনলাইনে যাচাই চলছে…" : "Checking online…"}</p>}
      {!busy && status !== "conflict" && review !== undefined && <p role="status" className="text-sm">
        {review === null ? (bn ? "অনলাইন যাচাই হয়নি।" : "Online check unavailable.") :
          (bn ? "অনলাইন যাচাই · " : "Online assessment · ") +
          (bn ? { potato: "সম্ভবত আলু", leaf: "সম্ভবত আলুর পাতা", other: "অন্য কিছু", unclear: "স্পষ্ট নয়" }
              : { potato: "Likely potato", leaf: "Likely potato foliage", other: "Other subject", unclear: "Unclear" })[review.choice]}
      </p>}
      {leafResult && <article className="result-stage leaf-result" aria-live="polite"><h3>{bn ? "পাতার ছবির ফল" : "Leaf photo result"}</h3>
        <p>{leafResult.label === "potato_plant" ? (bn ? "ছবিতে আলু গাছের পাতা শনাক্ত হয়েছে।" : "Potato foliage identified in this photo.") : leafResult.label === "other_plant" ? (bn ? "এই ছবিতে আলু গাছের পাতা শনাক্ত হয়নি।" : "Potato foliage was not identified in this photo.") : (bn ? "এই ছবি থেকে আলু গাছের পাতা নিশ্চিত করা যায়নি। একটি পাতার পরিষ্কার ছবি দিন।" : "This photo could not confirm potato foliage. Take a clearer close-up of one leaf.")}</p>
        {leafResult.label === "potato_plant" && onLeafPhoto && file && <button className="secondary-main" type="button" onClick={() => onLeafPhoto(file)}>{bn ? "পাতার লক্ষণ লিখুন" : "Record leaf symptoms"}</button>}
      </article>}
      {!demoBusy && !demo && (busy || text) && <div className="result-stage tuber-result" aria-live="polite"><h3>{bn ? "ছবির ফল" : "Photo result"}</h3>
        {checked && <p><strong>{bn ? "আলু শনাক্ত হয়েছে।" : "Potato detected"}</strong></p>}
        {checked && (variety || suggestion) && <p>
          {variety ? (bn ? "ছবিতে সবচেয়ে মিলছে: " : "Closest photo match: ") : (bn ? "সম্ভাব্য জাত: " : "Possible variety: ")}
          <strong>{variety ? VARIETY_NAMES[variety] : suggestion}</strong>
        </p>}
        {checked && !variety && !suggestion && <p>{readings.length < MAX_PHOTOS
          ? (bn ? "জাত মিলিয়ে দেখতে একই আলুর আরেক পাশ দেখান।" : "Show the other side of this potato to check the variety.")
          : (bn ? "জাত জানতে বীজের রেকর্ড দেখুন।" : "Check the seed record for the variety.")}</p>}
        {checked && readings.length < MAX_PHOTOS && <button className="secondary-main" type="button" onClick={() => { setNeedsMore(true); cancelReview(); setFile(null); setPreview(""); setStatus("ready-more"); }}>{bn ? "আরেক দিকের ছবি দিন" : "Add another angle"}</button>}

        {preparing ? <>
          <p role="status">{bn ? "মডেল প্রস্তুত হচ্ছে। প্রথমবার ডাউনলোডের জন্য ওয়াই-ফাই ব্যবহার করুন।" : "Preparing scanner. Use Wi-Fi for the first download."}</p>
          <progress aria-label={bn ? "প্রস্তুত হচ্ছে" : "Preparing scanner"} />
          <button type="button" className="secondary-main" onClick={() => download.current?.abort()}>{bn ? "বাতিল" : "Cancel"}</button>
        </> : <p>{busy ? (bn ? "ছবি দেখা হচ্ছে…" : "Checking your photo…") : text}</p>}
        {checked && <details className="my-2 text-sm"><summary>{bn ? "ফল সম্পর্কে" : "About this result"}</summary>
          <p>{bn ? "জাত মিলিয়ে নিতে বীজের রেকর্ড দেখুন।" : "Check the seed record to verify the variety."}</p>
          <p>{bn ? "ছবিটি এই ডিভাইসেই পরীক্ষা করা হয়েছে। এই ফল রোগের নাম, খাওয়ার নিরাপত্তা বা বাজারের গ্রেড নিশ্চিত করে না।" : "The photo was checked on this device. This result does not confirm a disease name, food safety or a market grade."}</p>
        </details>}
        {checked && varietyUnavailable && <p role="status">{bn ? "জাত পরীক্ষাটি চালানো যায়নি। আলুর বাইরের অবস্থার ফল দেখানো হয়েছে।" : "Variety check is unavailable. The surface result is still shown."}</p>}
        {checked && failure?.stage === "condition" && <p role="status">{failureText(failure, bn)}</p>}
        {saveFailed && <p role="alert">{bn ? "ফল দেখানো হয়েছে, কিন্তু সেভ হয়নি। ফোনে কিছু জায়গা খালি করে আবার পরীক্ষা করুন।" : "The result is shown, but could not be saved. Free some device storage and check again."}</p>}
        {checked && finalCondition && <fieldset className="mt-5 border-t border-stone-200 pt-4"><legend className="font-semibold">{bn ? "তোলার পর কতদিন?" : "How long since harvest?"}</legend><p className="my-2 text-sm">{bn ? "ছবিতে কী দেখছেন? অঙ্কুর বা কুঁচকানো আছে কি না বেছে নিন। এই মডেল এখনো নিজে তা চিনতে পারে না।" : "What do you see in the photo? Choose sprouts, wrinkles, both or neither. This model cannot find these signs by itself yet."}</p><div className="flex flex-wrap gap-2">{AGE_SIGNS.map(signs => <label key={signs} className={`cursor-pointer rounded-full border px-3 py-2 text-sm ${ageSigns === signs ? "border-emerald-800 bg-emerald-50" : "border-stone-300"}`}><input type="radio" className="sr-only" name="potato-age-signs" value={signs} checked={ageSigns === signs} onChange={() => setAgeSigns(signs)} />{({ none: bn ? "কোনোটিই না" : "Neither", sprouts: bn ? "অঙ্কুর আছে" : "Sprouts", shriveled: bn ? "কুঁচকে গেছে" : "Wrinkled", both: bn ? "দুটোই আছে" : "Both" })[signs]}</label>)}</div>{ageSigns && <p className="mt-3" role="status">{storageAgeReading(ageSigns, bn)}</p>}</fieldset>}
        {onLeafPhoto && (status === "needs-potato" || status === "unclear") && file && <div className="mt-5 border-t border-stone-200 pt-4"><p>{bn ? "এটি পাতার ছবি হলে পাতার প্রশ্নগুলোতে এগিয়ে যান।" : "If this is a leaf photo, continue with the leaf questions."}</p><button className="secondary-main mt-3" disabled={busy} type="button" onClick={() => onLeafPhoto(file)}>{bn ? "পাতার ছবি হিসেবে চালিয়ে যান" : "Continue with leaf questions"}</button></div>}
      </div>}
      {!demoBusy && demo && savedPhoto && <article className="result-stage photo-demo-result" aria-live="polite">
        <p className="section-kicker">{bn ? "ছবির ফল" : "Photo result"}</p><h3>{demo[language].title}</h3><p>{demo[language].body}</p>
      </article>}
      {!demoBusy && !busy && (demo && savedPhoto || checked) && <div className="photo-next-action"><Link className="main-button" to="/farmer">{bn ? "আজকের কাজে বিস্তারিত দেখুন" : "See details in today's tasks"}<span aria-hidden="true">→</span></Link></div>}
    </div>
    <section className="photo-demo-section" aria-labelledby="photo-demo-heading"><div className="photo-demo-heading"><div><strong id="photo-demo-heading">{bn ? "দেওয়া ছবি বেছে নিন" : "Choose an example photo"}</strong><small>{bn ? "ফল দেখতে একটি ছবিতে চাপুন।" : "Choose an example photo to see what a result looks like."}</small></div></div><div className="photo-demo-grid" aria-label={bn ? "আলুর ছবি" : "Potato photos"}>
      {PHOTO_DEMO_CASES.map((item, index) => <button key={item.id} type="button" className="photo-demo-card" aria-pressed={demoId === item.id} disabled={demoBusy || busy} onClick={() => chooseDemo(item)}>
        <img src={item.image} loading="lazy" alt={bn ? `আলুর ছবি ${index + 1}` : `Potato photo ${index + 1}`} />
        <span>{bn ? `ছবি ${index + 1}` : `Photo ${index + 1}`}</span>
      </button>)}
    </div></section>
  </section>;
}
