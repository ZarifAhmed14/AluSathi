import CloudReview from "./CloudReview";
import { useState } from "react";
import { ledgerKey, readNotebookLedger } from "@/lib/notebook";
import type { Input } from "./TodayTaskSummary";

import { previewTaskIds } from "@/lib/today-ai.mjs";

function findTask(input: Input, question: string) {
  const ranked = previewTaskIds(input);
  if (/আগে কী|প্রথম|আজ কী|আজ কি|first|what should i do/i.test(question)) return input.tasks.find(t => t.id === ranked[0]);
  if (/ছবি|photo|image/i.test(question)) return input.tasks.find(t => t.source === "photo");
  const tokens = (s: string) => new Set(s.toLowerCase().match(/[\p{L}\p{M}]{3,}/gu));
  const terms = [...tokens(question)].filter(w => !/^(the|and|for|how|what|should|করব|কখন|কেন|আমার|জন্য|কিভাবে)$/.test(w));
  const docs = input.tasks.map(task => ({task, words: tokens(task.title + " " + task.why)}));
  // Weight uncommon words higher so the most specific matching guidance wins.
  const weights = terms.map(w => Math.log(1 + docs.length / (1 + docs.filter(d => d.words.has(w)).length)));
  const scores = docs.map(({task, words}) => ({task, score: terms.reduce((sum, w, i) => sum + (words.has(w) ? weights[i] : 0), 0)}));
  return scores.filter(r => r.score > 0).sort((a,b) => b.score - a.score)[0]?.task;
}

export default function FarmQuestions({ input, owner, onTask }: { input: Input; owner?: string; onTask: (id: string) => void }) {
  const bn = input.language === "bn";
  const [query, setQuery] = useState("");
  const [answer, setAnswer] = useState("");
  const [taskQuestion, setTaskQuestion] = useState("");
  const number = (n: number) => n.toLocaleString(bn ? "bn-BD" : "en-GB", { maximumFractionDigits: 2 });

  function ask(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const question = String(new FormData(event.currentTarget).get("question")).trim();
    if (!question) return;
    setTaskQuestion(""); setAnswer("");
    if (/খরচ|expense|spent|spend/i.test(question)) {
      const total = readNotebookLedger(ledgerKey(owner)).reduce((sum, row) =>
        row.type === "expense" && row.date <= input.date ? sum + row.amount : sum, 0);
      return setAnswer((bn ? "আজ পর্যন্ত খাতায় মোট খরচ ৳" : "Total recorded expenses through today ৳") + number(total));
    }
    if (/বয়স|বয়স|কত দিন|crop age|how old/i.test(question)) {
      return setAnswer(input.cropDay === null ? (bn ? "লাগানোর তারিখ দিন।" : "Set the planting date.") :
        bn ? "চাষের দিন " + number(input.cropDay) : "Crop day " + number(input.cropDay));
    }
    const match = findTask(input, question);
    if (match) setTaskQuestion(question);
    else setAnswer(bn ? "আজকের কাজে মিল পাইনি। ফসলের বয়স বা মোট খরচ জানতে পারেন।" : "No matching task. Try crop age or total expenses.");
  }
  const task = taskQuestion ? findTask(input, taskQuestion) : undefined;
  return <details className="mt-3">
    <summary className="cursor-pointer font-semibold">{bn ? "আলুসাথীকে প্রশ্ন করুন" : "Ask AluSathi"}</summary>
    <p>{bn ? "আজকের কাজ, ছবি, ফসলের বয়স বা মোট খরচ নিয়ে প্রশ্ন করুন। শুধু Groq বোতাম চাপলে প্রশ্ন অনলাইনে যাবে।" : "Ask about today’s tasks, photos, crop age or total expenses. Only the Groq button sends your question online."}</p>
    <form className="flex flex-wrap gap-2 my-2" onSubmit={ask}>
      <input className="min-w-0 flex-1 rounded-lg border p-2" required name="question" onChange={e => setQuery(e.target.value.trim())} maxLength={160}
        aria-label={bn ? "প্রশ্ন" : "Question"} placeholder={bn ? "মোট খরচ কত?" : "Total expenses?"}/>
      <button className="secondary-main">{bn ? "জিজ্ঞাসা করুন" : "Ask"}</button>
    </form>
    {query && input.tasks.length > 0 && <CloudReview bn={bn} review="question"
      data={{ question: query, tasks: input.tasks.map(t => t.title) }}
      answers={{ "-1": bn ? "মিল পাওয়া যায়নি।" : "No matching task.", ...Object.fromEntries(input.tasks.map((t,i) => [i, t.title + " — " + t.why])) }} />}
    <div role="status">{answer}{task && <><button type="button" className="underline" onClick={() => onTask(task.id)}>{task.title}</button><p>{task.why}</p></>}</div>
  </details>;
}
