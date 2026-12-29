import { aiHeaders } from "../mobile/runtime";
import { useEffect, useRef, useState } from "react";
import FarmQuestions from "./FarmQuestions";
import { Loader2, Sparkles } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { previewTaskIds, validateTaskIds } from "@/lib/today-ai.mjs";

export type Input = {
  language: "bn" | "en"; date: string; cropDay: number | null; weather: string; photo: string;
  tasks: { id: string; source: "field" | "photo"; title: string; why: string }[];
};
type Result = { mode: "ai" | "tasks"; taskIds: string[]; reason?: string };

export default function TodayTaskSummary({ input, onTask }: { input: Input; onTask: (id: string) => void }) {
  const { recordOwnerId } = useAuth();
  const bn = input.language === "bn";
  const signature = JSON.stringify(input);
  const cacheKey = `alusathi-today-summary-v1:${recordOwnerId || "guest"}:${input.language}`;
  const [result, setResult] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);
  const [cached, setCached] = useState(false);
  const request = useRef<AbortController | null>(null);
  useEffect(() => {
    setResult(null); setBusy(false); setCached(false);
    try {
      const saved = JSON.parse(localStorage.getItem(cacheKey) || "null");
      if (saved?.signature === signature && ["ai", "tasks"].includes(saved.result?.mode) && validateTaskIds(saved.result, JSON.parse(signature))) {
        setResult(saved.result); setCached(true);
      }
    } catch { /* Storage failure must not block today's tasks. */ }
    return () => { request.current?.abort(); request.current = null; };
  }, [signature, cacheKey]);

  async function arrange() {
    request.current?.abort();
    const controller = new AbortController(); request.current = controller;
    setBusy(true); setCached(false);
    let value: Result;
    if (!navigator.onLine) value = { mode: "tasks", reason: "offline", taskIds: previewTaskIds(input) };
    else {
      const timeout = window.setTimeout(() => controller.abort(), 18000);
      try {
        const response = await fetch("/api/today-ai", { method: "POST", headers: { ...aiHeaders(), "Content-Type": "application/json" }, body: signature, signal: controller.signal });
        const data = response.ok ? await response.json() : null;
        if (!["ai", "tasks"].includes(data?.mode) || !validateTaskIds(data, input)) throw new Error("invalid_summary");
        value = { mode: data.mode, taskIds: data.taskIds, reason: data.reason };
      } catch {
        if (controller.signal.aborted && request.current !== controller) return;
        value = { mode: "tasks", reason: "unavailable", taskIds: previewTaskIds(input) };
      } finally { window.clearTimeout(timeout); }
    }
    if (request.current !== controller) return;
    setResult(value); setBusy(false);
    try { localStorage.setItem(cacheKey, JSON.stringify({ signature, result: value })); } catch { /* The summary still works without storage. */ }
  }

  if (!input.tasks.length) return null;
  const note = result?.mode === "ai" ? (bn ? "AI দিয়ে সাজানো" : "Arranged with AI")
    : result?.reason === "offline" ? (bn ? "অফলাইনে আপনার কাজের তালিকা থেকে সাজানো।" : "Arranged offline from your task list.")
    : result?.reason && result.reason !== "not_configured" ? (bn ? "AI এখন পাওয়া যাচ্ছে না। আপনার কাজের তালিকা থেকে সাজানো হয়েছে।" : "AI is unavailable. Arranged from your task list.")
    : (bn ? "আপনার কাজের তালিকা থেকে সাজানো।" : "Arranged from your task list.");
  return <section className="today-summary" aria-labelledby="today-summary-title" aria-busy={busy}>
    <div className="today-summary-head"><div><h2 id="today-summary-title"><Sparkles size={20} aria-hidden="true" />{bn ? "আজকের কাজ এক নজরে" : "Today's work at a glance"}</h2><p>{bn ? "চাষের বয়স ও ছবির কাজ মিলিয়ে আগে কী করবেন দেখুন।" : "Bring crop-stage and photo tasks together to see what comes first."}</p></div>
      <button className="secondary-main" type="button" disabled={busy} onClick={arrange}>{busy && <Loader2 size={18} className="animate-spin" aria-hidden="true" />}{busy ? (bn ? "সাজানো হচ্ছে…" : "Arranging…") : result ? (bn ? "আবার সাজান" : "Arrange again") : (bn ? "সারাংশ দেখুন" : "Show summary")}</button>
    </div>
    <div role="status" aria-live="polite">{result && <p className="today-summary-note">{note}{cached ? (bn ? " · সংরক্ষিত সারাংশ" : " · Saved summary") : ""}</p>}</div>
    {result && <ol className="today-summary-list">{result.taskIds.map((id, index) => {
      const task = input.tasks.find(item => item.id === id);
      return task && <li key={id}><span>{(index + 1).toLocaleString(bn ? "bn-BD" : "en-GB")} · {task.source === "photo" ? (bn ? "ছবির কাজ" : "From your photo") : (bn ? "জমির কাজ" : "Field work")}</span><button type="button" onClick={() => onTask(id)}>{task.title}</button><details><summary>{bn ? "কেন এই কাজ?" : "Why this task?"}</summary><p>{task.why}</p></details></li>;
    })}</ol>}
    <p className="today-summary-privacy">{bn ? "শুধু চাষের বয়স, আবহাওয়া ও ছবির ফল ব্যবহার হয়। ছবি বা ব্যক্তিগত তথ্য পাঠানো হয় না।" : "Uses crop age, weather and the photo result. Photos and personal details are not sent."}</p>
    <FarmQuestions key={cacheKey + input.date} input={input} owner={recordOwnerId} onTask={onTask} />
  </section>;
}
