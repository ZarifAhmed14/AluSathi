import { useState } from 'react';

type Props = { bn: boolean; review: 'offers' | 'margin' | 'question'; data: unknown; answers: Record<string, string> };

export default function CloudReview(props: Props) {
  return <ReviewButton key={JSON.stringify([props.review, props.data, props.bn])} {...props} />;
}

function ReviewButton({ bn, review, data, answers }: Props) {
  const [busy, setBusy] = useState(false);
  const [answer, setAnswer] = useState('');
  const labels = {
    offers: bn ? 'নিট দরগুলো' : 'net prices',
    margin: bn ? 'লাভের হার' : 'profit margin',
    question: bn ? 'প্রশ্ন ও কাজের নাম' : 'question and task titles',
  };
  async function ask() {
    setBusy(true);
    setAnswer('');
    try {
      const response = await fetch('/api/today-ai', {
        method: 'POST', signal: AbortSignal.timeout(16000),
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ review, data }),
      });
      const result = await response.json();
      if (result.mode !== 'ai' || !Object.prototype.hasOwnProperty.call(answers, result.choice)) throw new Error();
      setAnswer(answers[result.choice]);
    } catch {
      setAnswer(bn ? 'অনলাইন যাচাই করা যায়নি। পরে আবার চেষ্টা করুন।' : 'Online check unavailable. Try again later.');
    } finally { setBusy(false); }
  }
  return <div className="my-2">
    <button className="secondary-main" type="button" disabled={busy} onClick={ask}>
      {busy ? (bn ? 'যাচাই চলছে…' : 'Checking…') : bn ? labels[review] + ' Groq AI-তে পাঠিয়ে যাচাই করুন' : 'Send ' + labels[review] + ' to Groq AI for review'}
    </button>
    <div role="status">{answer}</div>
  </div>;
}
