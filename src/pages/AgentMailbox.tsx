import { getAccessToken } from '@/integrations/supabase/client';
import { useEffect, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useLanguage } from '@/contexts/LanguageContext';
import '@/admin.css';

type MailEvent = { id: string; run_id: string; kind: string; body: string; created_at: string };
export default function AgentMailbox() {
  const [params] = useSearchParams();
  const id = params.get('run') || '';
  const { language } = useLanguage(), bn = language === 'bn';
  const [events, setEvents] = useState<MailEvent[]>([]);
  const [status, setStatus] = useState('');
  const [mode, setMode] = useState('');
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch('/api/local-agents', { headers: { Authorization: `Bearer ${getAccessToken() || ''}` }, cache: 'no-store', signal: controller.signal });
        if (!response.ok) throw new Error('Mailbox unavailable. Check your admin access and worker connection.');
        const data = await response.json();
        const run = data.runs.find((row: { id: string }) => row.id === id);
        if (!run) throw new Error('Run not found.');
        if (active) { setStatus(run.channel==='email' || run.emailReplyEnabled?'external':run.stage==='followup' && run.status==='needs_approval' && run.mode!=='local_test'?'waiting_reply':run.status); setMode(run.mode); setEvents(data.events.filter((row: MailEvent) => row.run_id === id && ['sent','received'].includes(row.kind)).reverse()); setError(''); }
      } catch (reason) { if (active) { setEvents([]); setStatus(''); setError(reason instanceof Error ? reason.message : 'Mailbox unavailable.'); } }
    }
    void load(); const timer = setInterval(() => { if (!document.hidden) void load(); }, 3000);
    return () => { active = false; controller.abort(); clearInterval(timer); };
  }, [id, refresh]);
  async function reply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (busy) return;
    setBusy(true); setError('');
    try {
      const response = await fetch('/api/local-agents', { method: 'POST', headers: { Authorization: `Bearer ${getAccessToken() || ''}`, 'Content-Type': 'application/json', 'X-AluSathi-Request': '1' }, body: JSON.stringify({ action: 'reply', runId: id, text }), signal: AbortSignal.timeout(10000) });
      const data = await response.json(); if (!response.ok) throw new Error(data.error || 'Could not save reply.');
      setText(''); setRefresh(x => x + 1);
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not save reply.'); }
    finally { setBusy(false); }
  }
  return <main className="admin-page"><div className="admin-shell"><Link to="/admin">← {bn ? 'অ্যাডমিনে ফিরুন' : 'Back to Admin'}</Link><section className="admin-detail admin-mailbox"><p className="admin-eyebrow">ALUSATHI · LOCAL MAILBOX</p><h1>{bn ? 'ক্রেতার মেইলবক্স' : 'Buyer mailbox'}</h1><p className="admin-warning">{bn ? 'বার্তা ও উত্তর অভ্যন্তরীণ মেইলবক্সে থাকে। বাইরের কোনো ইমেইল বা WhatsApp-এ যায় না।' : 'Messages and replies stay in the internal mailbox. Nothing is sent to external email or WhatsApp.'}</p>
    <ol className="admin-events">{events.map(row => <li key={row.id}><strong>{row.kind === 'sent' ? (bn ? 'আলুসাথী থেকে' : 'From AluSathi') : (bn ? 'ক্রেতার উত্তর' : 'Buyer reply')}</strong><p>{row.body}</p></li>)}</ol>
    {status === 'waiting_reply' && <form onSubmit={reply}><label>{bn ? 'আপনার উত্তর' : 'Your reply'}<textarea aria-label="Your reply" required maxLength={4000} value={text} onChange={e => setText(e.target.value)}/></label>{mode === 'local_test' && <p>{bn ? 'পরীক্ষার উত্তর এভাবে লিখুন: 600 kg at 21 taka. অন্য শর্ত নিশ্চিত ধরে নেওয়া হবে না।' : 'For the local test, reply: 600 kg at 21 taka. Other terms will stay unconfirmed.'}</p>}<button className="admin-primary" disabled={busy}>{bn ? 'উত্তর পাঠান' : 'Send reply'}</button></form>}
    {status && status !== 'waiting_reply' && <p role="status">{bn ? 'এই কথোপকথন এখন নতুন উত্তরের অপেক্ষায় নেই। অ্যাডমিনে অগ্রগতি দেখুন।' : 'This conversation is not waiting for another reply. Check progress in Admin.'}</p>}
    {error && <p role="alert">{error}</p>}</section></div></main>;
}
