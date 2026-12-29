import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Leaf, RefreshCw, ShieldCheck } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { getAccessToken } from '@/integrations/supabase/client';
import '@/admin.css';
import AgentPipeline from '@/components/AgentPipeline';

type Lot = { id: string; variety: string; farmerName: string; district: string; quantityKg: number; askingPriceKg: number; readyDate: string };
type Run = { id: string; lot_id: string; status: string; stage: string; updated_at: string; mode?: string; decision?: string; reason?: string; attempts?: number; draft?: string; drafts?: {bn:string;en:string}; metrics?: {provider:string;model?:string;durationMs:number;tokens?:number;validation:string}; leads?: { title: string; url: string; description: string }[]; offer?: { gross: number; net: number | null; remainingKg: number; issues: string[] } | null };
type AgentEvent = { id: string; run_id: string; kind: string; agent: string; body: string; provider_message_id: string | null; created_at: string };
type Snapshot = { runs: Run[]; events: AgentEvent[]; checkedAt: string; monitoringAvailable: boolean; localAccess?: boolean; connections?: { ai: boolean; search: boolean; tavily?: boolean; messaging: string; email?: boolean } };

export default function Admin() {
  const { user, loading, configured, signIn, signOut } = useAuth();
  const { language, setLanguage } = useLanguage();
  const bn = language === 'bn';
  const t = (b: string, e: string) => bn ? b : e;
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [lots, setLots] = useState<Lot[]>([]);
  const [selected, setSelected] = useState('');
  const [query, setQuery] = useState('');
  const [outreachEmail, setOutreachEmail] = useState('');
  const [emailConsent, setEmailConsent] = useState('');
  const [error, setError] = useState('');
  const [listingError, setListingError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [messagesOnly, setMessagesOnly] = useState(false);
  const [runChoice, setRunChoice] = useState('');
  const [actionError, setActionError] = useState('');
  const [acting, setActing] = useState(false);
  const [consent, setConsent] = useState(false);
  const [testRequestId, setTestRequestId] = useState(() => crypto.randomUUID());

  useEffect(() => {
    const controller = new AbortController();
    let active = true, running = false;
    setSnapshot(null); setLots([]); setError('');
    async function load() {
      if (running || !active) return;
      running = true; setBusy(true);
      try {
        const response = await fetch('/api/admin', { headers: { Authorization: `Bearer ${getAccessToken() || ''}` }, cache: 'no-store', signal: controller.signal });
        if (!response.ok) throw new Error(response.status === 403 ? 'admin_required' : response.status === 401 ? 'signin_required' : 'unavailable');
        const data = await response.json();
        if (!Array.isArray(data.runs) || !Array.isArray(data.events)) throw new Error('unavailable');
        if (!active) return;
        setSnapshot(data); setError('');
        try {
          const result: Lot[] = [];
          for (let offset = 0; offset < 100000; offset += 2000) {
            const listingResponse = await fetch(`/api/public-listings?offset=${offset}`, { cache: 'no-store', signal: controller.signal });
            if (!listingResponse.ok) throw new Error('listing_unavailable');
            const rows = await listingResponse.json();
            if (!Array.isArray(rows)) throw new Error('listing_unavailable');
            result.push(...rows);
            if (rows.length < 2000) break;
          }
          if (active) { setLots(result); setListingError(false); setSelected(id => result.some(lot => lot.id === id) ? id : result[0]?.id || ''); }
        } catch { if (active && !controller.signal.aborted) { setLots([]); setListingError(true); } }
      } catch (reason) {
        if (active && !controller.signal.aborted) { setSnapshot(null); setLots([]); setError(reason instanceof Error ? reason.message : 'unavailable'); }
      } finally { running = false; if (active) setBusy(false); }
    }
    void load();
    const interval = window.setInterval(() => { if (!document.hidden) void load(); }, 3000);
    return () => { active = false; controller.abort(); clearInterval(interval); };
  }, [user, refresh]);

  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (busy) return;
    const form = new FormData(event.currentTarget); setBusy(true); setError('');
    const result = await signIn(String(form.get('email') || '').trim(), String(form.get('password') || ''));
    if (result.error) setError('login_failed');
    setBusy(false);
  }
  const n = (value: number) => Number(value).toLocaleString(bn ? 'bn-BD' : 'en-BD', { maximumFractionDigits: 2 });
  const time = (value: string) => Number.isFinite(Date.parse(value)) ? new Date(value).toLocaleString(bn ? 'bn-BD' : 'en-GB') : '—';
  const statuses: Record<string, string> = { internal:t('অ্যাপে আলোচনা','In-app conversations'), archived: t('পুরোনো', 'Archived'), blocked: t('সংযোগের অপেক্ষায়', 'Blocked'), waiting_reply: t('উত্তরের অপেক্ষায়', 'Waiting for reply'), queued: t('অপেক্ষায়', 'Queued'), running: t('চলছে', 'Running'), needs_approval: t('অনুমোদন চাই', 'Needs approval'), completed: t('শেষ হয়েছে', 'Completed'), failed: t('ব্যর্থ', 'Failed'), stopped: t('বন্ধ', 'Stopped') };
  const stages = [['discovery', t('ক্রেতা খোঁজা', 'Buyer discovery')], ['outreach', t('যোগাযোগ', 'Outreach')], ['conversation', t('ক্রেতার সাথে কথা', 'Conversation')], ['followup', t('পরবর্তী যোগাযোগ', 'Follow-up')]];
  const lot = lots.find(row => row.id === selected);
  const lotRuns = snapshot?.runs.filter(row => row.lot_id === selected) || [];
  const run = lotRuns.find(row => row.id === runChoice) || lotRuns[0];
  const [edit,setEdit]=useState<{id:string;text:string}>();
  const draft=edit?.id===run?.id && edit ? edit.text : run?.drafts?.[bn?'bn':'en'] || run?.draft || '';
  useEffect(()=>{setEmailConsent('');setConsent(false);setEdit(undefined);setOutreachEmail('');},[run?.id,bn]);
  async function agentAction(action: string) {
    if (acting) return;
    setActing(true); setActionError('');
    try {
      const response = await fetch('/api/local-agents', { method: 'POST', headers: { Authorization: `Bearer ${getAccessToken() || ''}`, 'Content-Type': 'application/json', 'X-AluSathi-Request': '1' }, body: JSON.stringify({ action, draft:action.startsWith("send_")?draft:undefined, lotId: selected, runId: run?.id, consent:action==='send_email'?emailConsent===run?.id:consent, email:outreachEmail, requestId: testRequestId }), signal: AbortSignal.timeout(15000) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Action failed.');
      setRunChoice(data.runId); if (action === 'local_test') setTestRequestId(crypto.randomUUID()); setConsent(false);setEmailConsent('');setOutreachEmail(''); setRefresh(x => x + 1);
    } catch (reason) { setActionError(reason instanceof Error ? reason.message : 'Action failed.'); }
    finally { setActing(false); }
  }
  const events = snapshot?.events.filter(row => row.run_id === run?.id) || [];
  const visibleLots = lots.filter(row => `${row.farmerName} ${row.variety} ${row.district} ${row.id}`.toLocaleLowerCase().includes(query.toLocaleLowerCase()));
  const label = (kind: string) => ({ activity: t('কাজের তথ্য', 'Activity'), draft: t('খসড়া', 'Draft'), sent: t('পাঠানো হয়েছে', 'Sent'), delivered: t('পৌঁছেছে', 'Delivered'), received: t('উত্তর এসেছে', 'Received'), failed: t('ব্যর্থ', 'Failed') })[kind] || kind;

  return <main className="admin-page"><header className="admin-header"><Link to="/" className="admin-brand"><Leaf aria-hidden="true"/><strong>AluSathi</strong><span>{t('অ্যাডমিন', 'ADMIN')}</span></Link><div><button onClick={() => setLanguage(bn ? 'en' : 'bn')}>{bn ? 'EN' : 'বাংলা'}</button>{user && <button onClick={() => void signOut().catch(() => setError('signout_failed'))}>{t('লগআউট', 'Sign out')}</button>}</div></header>
    <div className="admin-shell"><div className="admin-intro"><div><p className="admin-eyebrow">{t('বাজার পরিচালনা', 'MARKET OPERATIONS')}</p><h1>{t('লট থেকে ক্রেতা—সব এক জায়গায়', 'From listing to buyer, one clear view.')}</h1><p>{t('বিক্রির আলু, এজেন্টের কাজ ও ক্রেতাদের সাথে যোগাযোগ দেখুন।', 'Monitor potato lots, agent progress and buyer conversations.')}</p></div><ShieldCheck size={38} aria-hidden="true"/></div>
    {loading && !snapshot && !error ? <p role="status">{t('অ্যাকাউন্ট দেখা হচ্ছে…', 'Checking account…')}</p> : !user && !snapshot && error === 'signin_required' ? <section className="admin-login"><h2>{t('অ্যাডমিন লগইন', 'Admin sign-in')}</h2><p>{t('শুধু অনুমোদিত অ্যাকাউন্ট দিয়ে ঢোকা যাবে।', 'Use an account with administrator access.')}</p><form onSubmit={login}><label>{t('ইমেইল', 'Email')}<input name="email" type="email" autoComplete="username" required maxLength={254}/></label><label>{t('পাসওয়ার্ড', 'Password')}<input name="password" type="password" autoComplete="current-password" required maxLength={128}/></label><button className="admin-primary" disabled={busy || !configured}>{busy ? t('লগইন হচ্ছে…', 'Signing in…') : t('লগইন করুন', 'Sign in')}</button></form>{!configured && <p role="status">{t('অ্যাকাউন্ট সেবা চালু করতে হবে।', 'Account services need activation.')}</p>}</section> : null}
    {error && (user || error !== 'signin_required') && <div className="admin-error" role="alert">{error === 'admin_required' ? t('এই অ্যাকাউন্টের অ্যাডমিন অনুমতি নেই।', 'This account does not have administrator access.') : error === 'login_failed' ? t('লগইন হয়নি। ইমেইল ও পাসওয়ার্ড দেখুন।', 'Could not sign in. Check your email and password.') : error === 'signin_required' ? t('আবার লগইন করুন।', 'Please sign in again.') : t('সংযোগ পাওয়া যায়নি। আবার চেষ্টা করুন।', 'Could not connect. Please retry.')} {user && <button onClick={() => setRefresh(x => x + 1)}>{t('আবার চেষ্টা', 'Retry')}</button>}</div>}
    {user && !snapshot && !error && !loading && <p role="status">{t('অ্যাডমিন অনুমতি দেখা হচ্ছে…', 'Checking administrator access…')}</p>}
    {snapshot && <>
      <div className="admin-toolbar"><Link className="admin-mailbox-link" to="/transactions?cases">{t("অভিযোগ ও লেনদেন","Disputes and payments")}</Link><Link className="admin-mailbox-link" to={`/agent-theatre${run ? `?run=${encodeURIComponent(run.id)}` : ''}`}>{t('এজেন্টদের কাজ বড় পর্দায় দেখুন', 'Watch agents · presentation view')} →</Link><span>{t('শেষ দেখা', 'Last checked')}: {time(snapshot.checkedAt)}</span><button disabled={busy} onClick={() => setRefresh(x => x + 1)}><RefreshCw size={16} aria-hidden="true"/>{busy ? t('আসছে…', 'Refreshing…') : t('রিফ্রেশ', 'Refresh')}</button></div>
      <div className="admin-metrics"><article><span>{t('প্রকাশিত লট', 'Published lots')}</span><strong>{listingError ? '—' : n(lots.length)}</strong></article><article><span>{t('চলমান রান', 'Active runs')}</span><strong>{snapshot.monitoringAvailable ? n(snapshot.runs.filter(row => ['queued','running','needs_approval','waiting_reply'].includes(row.status)).length) : '—'}</strong></article><article><span>{t('অনুমোদনের অপেক্ষায়', 'Awaiting approval')}</span><strong>{snapshot.monitoringAvailable ? n(snapshot.runs.filter(row => row.status === 'needs_approval').length) : '—'}</strong></article><article><span>{t('পৌঁছানোর রেকর্ড', 'Delivery records')}</span><strong>{snapshot.monitoringAvailable ? n(snapshot.events.filter(row => row.kind === 'delivered' && row.provider_message_id).length) : '—'}</strong></article></div>
      <p className="admin-note">{t('সর্বশেষ ২০০ রান ও ৫০০ কাজের রেকর্ড দেখানো হয়। পাঠানো ও পৌঁছানো আলাদা অবস্থা।', 'Monitoring covers the latest 200 runs and 500 events. Sent and delivered are separate states.')}</p>
      {snapshot.connections && <p className="admin-warning" role="status">AI: {snapshot.connections.ai ? t('সংযুক্ত', 'Connected') : t('কী দেওয়া হয়নি', 'Key missing')} · {t('ক্রেতা খোঁজা', 'Buyer search')}: {snapshot.connections.messaging === 'internal' ? t('প্রকাশিত চাহিদা', 'Published buyer requests') + (snapshot.connections.tavily ? ' + Tavily' : '') : snapshot.connections.search ? t('সংযুক্ত', 'Connected') : t('কী দেওয়া হয়নি', 'Key missing')} · {snapshot.connections.messaging === 'internal' ? t('শুধু অভ্যন্তরীণ মেইলবক্স', 'Internal mailbox only') : t('বার্তা: শুধু এই পিসির স্থানীয় মেইলবক্স', 'Messaging: local mailbox on this PC only')}</p>}
      {!snapshot.monitoringAvailable && <p className="admin-warning" role="status">{t('এজেন্ট পর্যবেক্ষণের ডেটাবেস এখনো সংযুক্ত হয়নি।', 'Agent monitoring storage is not connected yet.')}</p>}
      {lot && <AgentPipeline key={run?.id || lot.id} run={run} events={events} lotLabel={`${lot.variety} · ${n(lot.quantityKg)} ${t('কেজি', 'kg')} · ${lot.district}`} bn={bn}/>}
      <div className="admin-workspace"><section className="admin-lots"><h2>{t('বাজারে দেওয়া আলু', 'Listed potato lots')}</h2><label className="admin-search">{t('কৃষক, জেলা বা জাত খুঁজুন', 'Search farmer, district or variety')}<input type="search" value={query} onChange={e => setQuery(e.target.value)} maxLength={100}/></label>
      {listingError ? <p role="alert">{t('প্রকাশিত লট আনা যায়নি। রিফ্রেশ করে আবার চেষ্টা করুন।', 'Published lots could not be loaded. Refresh to retry.')}</p> : !visibleLots.length ? <p>{t('কোনো লট পাওয়া যায়নি।', 'No matching lots.')}</p> : <ul>{visibleLots.map(row => { const rowRun = snapshot.runs.find(item => item.lot_id === row.id); return <li key={row.id}><button className="admin-lot" aria-pressed={selected === row.id} onClick={() => { setSelected(row.id); setRunChoice(''); setConsent(false);setEmailConsent('');setOutreachEmail(''); setActionError(''); }}><span><strong>{row.variety}</strong><small>{row.farmerName || t('নাম নেই', 'Name not provided')} · {row.district}</small></span><span><strong>{n(row.quantityKg)} {t('কেজি', 'kg')}</strong><small>৳{n(row.askingPriceKg)}/{t('কেজি', 'kg')}</small></span><em>{rowRun ? statuses[rowRun.status] || rowRun.status : t('শুরু হয়নি', 'Not started')}</em></button></li>; })}</ul>}
      </section><section className="admin-detail" aria-label={t('লটের এজেন্টের তথ্য', 'Lot agent details')}><h2>{lot ? `${lot.variety} · ${n(lot.quantityKg)} ${t('কেজি', 'kg')}` : t('একটি লট বাছুন', 'Select a lot')}</h2>{lot && <><p className="admin-note">{lot.farmerName} · {lot.district} · {t('নেওয়া যাবে', 'Available from')} {lot.readyDate}</p><code>{lot.id}</code>
      {snapshot.localAccess && <div className="admin-agent-controls">
        {lotRuns.length > 1 && <label>{t('রান বাছুন', 'Select run')}<select aria-label="Select run" value={run?.id || ''} onChange={e => {setRunChoice(e.target.value); setConsent(false);setEmailConsent('');setOutreachEmail('');}}>{lotRuns.map(item => <option key={item.id} value={item.id}>{item.mode === 'local_test' ? 'Local test' : 'Published lot'} · {statuses[item.status] || item.status}</option>)}</select></label>}
        {snapshot.connections?.messaging !== 'internal' && <><button disabled={acting} onClick={() => void agentAction('local_test')}>{t('স্থানীয় পরীক্ষা চালান', 'Run local test')}</button>
        <small>{t('পরীক্ষায় নির্দিষ্ট উত্তর ও স্থানীয় মেইলবক্স ব্যবহৃত হয়। বাইরের কাউকে বার্তা যায় না, AI খরচ হয় না।', 'The local test uses fixed search/model responses and a local mailbox. No outside messages or AI charges.')}</small></>}
        {run?.mode === 'local_test' && <p className="admin-warning">{t('স্থানীয় পরীক্ষা — লাইভ AI বা ওয়েব অনুসন্ধান নয়।', 'Local test — not live AI or web search.')}</p>}
        {run?.metrics && <small>{run.metrics.provider} {run.metrics.model} · {run.metrics.durationMs} ms · {run.metrics.validation}{run.metrics.tokens!=null && ' · '+run.metrics.tokens+' tokens'}</small>}
        {run?.reason && <p role="status">{run.reason}</p>}
        {run && ['blocked','failed'].includes(run.status) && (run.attempts||0)<3 && <button disabled={acting} onClick={() => void agentAction('retry')}>{t('একই রান আবার চেষ্টা করুন', 'Retry this run')}</button>}
        {run?.leads?.map((lead,i) => <p key={lead.url||i}><a href={/^https:\/\//.test(lead.url) || lead.url?.startsWith('/farmer?') ? lead.url : undefined} target="_blank" rel="noopener noreferrer">{lead.title}</a><small>{lead.description}</small></p>)}
        {run?.status==='internal' && <Link className="admin-mailbox-link" to={"/transactions?cases&run="+encodeURIComponent(run.id)}>{t("আলোচনা ও চুক্তির রেকর্ড","Review negotiation and settlement")}</Link>}
        {run?.stage === 'outreach' && run.status === 'needs_approval' && <><label>{t('বার্তার খসড়া','Outreach draft')}<textarea rows={5} style={{width:'100%',display:'block'}} maxLength={1500} value={draft} onChange={e=>{setEdit({id:run.id,text:e.target.value});setConsent(false);setEmailConsent('');}}/></label>{snapshot.connections?.email && <><label>{t('ক্রেতার ইমেইল', 'Buyer email')}<input type="email" value={outreachEmail} maxLength={254} onChange={e=>{setOutreachEmail(e.target.value);setEmailConsent('');}} /></label><label><input type="checkbox" checked={emailConsent===run.id} onChange={e=>setEmailConsent(e.target.checked?run.id:'')}/> {t('খসড়া দেখেছি এবং এই ঠিকানায় বার্তা পাঠানোর অনুমতি আছে।','I reviewed the draft and confirm permission to contact this email address.')}</label><button disabled={acting || !draft.trim() || emailConsent!==run.id || !outreachEmail.trim()} onClick={()=>void agentAction('send_email')}>{t('অনুমোদিত ইমেইল পাঠান', 'Send approved email')}</button></>}<label className="admin-consent"><input type="checkbox" checked={consent} onChange={e => setConsent(e.target.checked)}/>{t('খসড়া দেখে স্থানীয় মেইলবক্সে পাঠানোর অনুমতি দিচ্ছি।', 'I reviewed the draft and approve delivery to the local mailbox.')}</label><button disabled={acting || !draft.trim() || !consent} onClick={() => void agentAction('send_local')}>{t('স্থানীয় মেইলবক্সে পাঠান', 'Send to local mailbox')}</button></>}
        {run && ['waiting_reply','needs_approval','blocked','failed'].includes(run.status) && run.stage !== 'discovery' && <Link className="admin-mailbox-link" to={`/agent-mailbox?run=${encodeURIComponent(run.id)}`}>{t('ক্রেতার স্থানীয় মেইলবক্স খুলুন', 'Open buyer’s local mailbox')} →</Link>}
        {run?.decision && <p>{run.decision==='discuss' ? t('কৃষক আলোচনা এগিয়ে নিতে চান', 'Farmer wants to discuss') : t('কৃষক এখন আগ্রহী নন', 'Farmer declined for now')}</p>}
        {run?.offer && <div className="admin-empty"><h3>{t('কৃষকের পর্যালোচনার জন্য প্রস্তাব', 'Offer for farmer review')}</h3><p>{t('মোট দর', 'Gross')}: ৳{n(run.offer.gross)} · {t('অবশিষ্ট আলু', 'Uncommitted potatoes')}: {n(run.offer.remainingKg)} kg</p><ul>{run.offer.issues.map(issue => <li key={issue}>{issue}</li>)}</ul><strong>{t('কোনো আলু বিক্রি বা বুক করা হয়নি।', 'No potatoes sold or reserved.')}</strong></div>}
        {actionError && <p role="alert">{actionError}</p>}
      </div>}
      {!run && <div className="admin-empty"><h3>{t('এখনো এজেন্ট রান নেই', 'No agent run recorded')}</h3><p>{t('এই লটের জন্য ক্রেতা খোঁজা বা বার্তা পাঠানোর কোনো রেকর্ড নেই।', 'No buyer search or outreach has been recorded for this lot.')}</p></div>}
      <div className="admin-history-head"><h3>{t('কাজ ও বার্তার ইতিহাস', 'Activity & messages')}</h3><label><input type="checkbox" checked={messagesOnly} onChange={e => setMessagesOnly(e.target.checked)}/>{t('শুধু বার্তা', 'Messages only')}</label></div>
      <ol className="admin-events">{events.filter(row => !messagesOnly || row.kind !== 'activity').map(row => <li key={row.id}><div><span className={`admin-kind kind-${['sent','delivered','received','failed'].includes(row.kind) ? row.kind : 'other'}`}>{label(row.kind)}</span><small>{time(row.created_at)}</small></div><strong>{stages.find(([id]) => id === row.agent)?.[1] || row.agent}</strong><p>{row.body}</p>{row.provider_message_id && <small>{t('সেবাদাতার রেকর্ড', 'Provider reference')}: {row.provider_message_id}</small>}</li>)}</ol>{run && !events.length && <p>{t('এই রানের কাজের রেকর্ড এখনো নেই।', 'No events recorded for this run yet.')}</p>}
      </>}</section></div>
    </>}
    <Link to="/auth" className="admin-back"><ArrowLeft size={16} aria-hidden="true"/>{t('কাজ বাছাইয়ের পাতায় ফিরুন', 'Back to role selection')}</Link></div>
  </main>;
}
