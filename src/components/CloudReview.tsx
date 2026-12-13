import { useState } from 'react';

async function resized(url: string) {
  const img = new Image();
  img.src = url;
  await img.decode();
  const scale = Math.min(1, 640 / Math.max(img.width, img.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(img.width * scale));
  canvas.height = Math.max(1, Math.round(img.height * scale));
  canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.75);
}

type Props = { bn: boolean; review: 'photo' | 'offers' | 'margin' | 'question'; data: unknown; answers: Record<string, string> };

export default function CloudReview(props: Props) {
  return <ReviewButton key={JSON.stringify([props.review, props.data, props.bn])} {...props} />;
}

function ReviewButton({ bn, review, data, answers }: Props) {
  const [busy, setBusy] = useState(false);
  const [answer, setAnswer] = useState('');
  const labels = {
    photo: bn ? 'ছোট ছবি' : 'resized photo',
    offers: bn ? 'নিট দরগুলো' : 'net prices',
    margin: bn ? 'লাভের হার' : 'profit margin',
    question: bn ? 'প্রশ্ন ও কাজের নাম' : 'question and task titles',
  };
  async function ask() {
    setBusy(true);
    setAnswer('');
    try {
      const photo = review === 'photo';
      const response = await fetch('/api/today-ai', {
        method: 'POST', signal: AbortSignal.timeout(16000),
        headers: { 'Content-Type': 'application/json', ...(photo ? { 'X-Photo-Review': '1' } : {}) },
        body: JSON.stringify({ review, data: photo ? await resized(String(data)) : data }),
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
