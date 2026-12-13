import { useEffect, useRef, useState } from "react";

type Speech = {
  lang: string; start(): void; abort(): void;
  onresult: (event: {results: ArrayLike<ArrayLike<{ transcript: string }>>}) => void;
  onerror: () => void; onend: () => void;
};
type BrowserSpeech = new () => Speech;

export default function VoiceExpense({bn, onDraft}: {bn: boolean; onDraft: (text: string, amount: string, category: string) => void}) {
  const browser = window as Window & {SpeechRecognition?: BrowserSpeech; webkitSpeechRecognition?: BrowserSpeech};
  const Engine = browser.SpeechRecognition || browser.webkitSpeechRecognition;
  const current = useRef<Speech | null>(null);
  const [listening, setListening] = useState(false);
  const [error, setError] = useState("");
  function stop() {
    const speech = current.current;
    current.current = null;
    speech?.abort();
  }
  useEffect(() => stop, [bn]);
  if (!Engine) return null;
  function listen() {
    if (listening || !Engine) { stop(); setListening(false); return; }
    setError("");
    const fail = () => {
      setListening(false);
      setError(bn ? "শোনা যায়নি। মাইকের অনুমতি দেখুন বা লিখে দিন।" : "Could not hear you. Check microphone permission or type instead.");
    };
    try {
      const speech = new Engine();
      current.current = speech;
      speech.lang = bn ? "bn-BD" : "en-US";
      speech.onerror = () => { if (current.current === speech) fail(); };
      speech.onend = () => { if (current.current === speech) { current.current = null; setListening(false); } };
      speech.onresult = event => {
        if (current.current !== speech) return;
        const text = event.results[0]?.[0]?.transcript?.trim() || "";
        const numbers = text.match(/[০-৯0-9]+(?:[.,][০-৯0-9]+)*/g);
        if (!text || text.length > 120 || numbers?.length !== 1 || numbers[0].includes(",") || text.includes("-")) {
          setError(bn ? "একবারে একটি খরচ ও টাকার অঙ্ক বলুন বা লিখুন।" : "Say one expense and one amount, or type it.");
          return;
        }
        const kind = /সার|গোবর|fertili[sz]er|manure/i.test(text) ? "manure" :
          /শ্রম|মজুরি|labou?r|wage/i.test(text) ? "labour" : /বীজ|seed/i.test(text) ? "seed" :
          /সেচ|irrigation/i.test(text) ? "irrigation" : /পরিবহন|ট্রাক|transport|truck/i.test(text) ? "transport" : "other";
        onDraft(text, numbers[0], kind);
      };
      setListening(true);
      speech.start();
    } catch { fail(); }
  }
  return <aside className="mb-3">
    <button type="button" className="secondary-main" onClick={listen}>{listening ? (bn ? "থামুন" : "Stop") : (bn ? "খরচ বলুন" : "Dictate expense")}</button>
    <p>{bn ? "একটি খরচ বলুন, যেমন সার ৪০০ টাকা। ব্রাউজার অনলাইনে শব্দ পাঠাতে পারে। সংরক্ষণের আগে মিলিয়ে নিন।" : "Say one expense, e.g. fertiliser 400 taka. Your browser may process audio online. Check the fields before saving."}</p>
    <span role="status">{error}</span>
  </aside>;
}
