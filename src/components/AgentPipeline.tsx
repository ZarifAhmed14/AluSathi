import { useState } from 'react';
import { Check, CirclePause, ClipboardCheck, LoaderCircle, MailCheck, MessageSquare, Package, Search, Send, ShieldAlert } from 'lucide-react';

type Run = { id: string; status: string; stage: string; mode?: string; reason?: string; leads?: unknown[]; offer?: unknown };
type Event = { id: string; kind: string; agent: string; body: string; created_at: string; provider_message_id?: string | null };
type State = 'pending' | 'working' | 'waiting' | 'done' | 'blocked' | 'failed' | 'stopped';

export default function AgentPipeline({ run, events, lotLabel, bn }: { run?: Run; events: Event[]; lotLabel: string; bn: boolean }) {
  const [inspected, setInspected] = useState<string | null>(null);
  const t = (b: string, e: string) => bn ? b : e;
  const sent = events.find(event => event.kind === 'sent' && event.provider_message_id);
  const delivered = events.find(event => event.kind === 'delivered' && event.provider_message_id);
  const received = events.find(event => event.kind === 'received' && event.provider_message_id);
  const draft = events.find(event => event.kind === 'draft');
  const nodes = [
    { id: 'published', title: t('লট প্রকাশ', 'Lot published'), Icon: Package, agent: '', state: 'done' as State, note: t('বিক্রির তথ্য সেভ হয়েছে', 'Selling details saved') },
    { id: 'discovery', title: t('ক্রেতা খোঁজা', 'Find buyers'), Icon: Search, agent: 'discovery', state: (run?.leads?.length || draft ? 'done' : run?.stage === 'discovery' ? run.status === 'running' ? 'working' : 'waiting' : 'pending') as State, note: t('সম্ভাব্য ক্রেতা ও সূত্র', 'Potential buyers and sources') },
    { id: 'outreach', title: t('প্রস্তাব তৈরি', 'Prepare proposal'), Icon: Send, agent: 'outreach', state: (sent ? 'done' : draft ? 'waiting' : run?.stage === 'outreach' && run.status === 'running' ? 'working' : 'pending') as State, note: draft && !sent ? t('পাঠানোর অনুমতি চাই', 'Approval needed before sending') : t('খসড়া ও যোগাযোগের অনুমতি', 'Draft and contact permission') },
    { id: 'delivery', title: t('বার্তা পৌঁছানো', 'Deliver message'), Icon: MailCheck, agent: 'outreach', state: (delivered ? 'done' : sent ? 'waiting' : 'pending') as State, note: run?.mode === 'local_test' || sent?.provider_message_id?.startsWith('local-') ? t('শুধু স্থানীয় মেইলবক্স', 'Local mailbox only') : t('পৌঁছানোর রেকর্ড চাই', 'Requires delivery evidence') },
    { id: 'reply', title: t('ক্রেতার উত্তর', 'Buyer reply'), Icon: MessageSquare, agent: 'conversation', state: (received ? 'done' : run?.status === 'waiting_reply' ? 'waiting' : 'pending') as State, note: received ? t('উত্তর সেভ হয়েছে', 'Reply saved') : t('ক্রেতার উত্তরের অপেক্ষা', 'Waiting for a buyer response') },
    { id: 'review', title: t('কৃষকের পর্যালোচনা', 'Farmer review'), Icon: ClipboardCheck, agent: 'followup', state: (run?.offer ? 'waiting' : received && ['queued','running'].includes(run?.status || '') ? 'working' : 'pending') as State, note: run?.offer ? t('প্রস্তাব এসেছে; বিক্রি হয়নি', 'Offer ready; no sale agreed') : t('দর, খরচ ও শর্ত যাচাই', 'Check price, costs and terms') },
  ];
  const currentIndex = run?.stage === 'discovery' ? 1 : run?.stage === 'outreach' ? 2 : run?.stage === 'conversation' ? received ? 5 : 4 : 5;
  if (run && ['blocked','failed','stopped'].includes(run.status)) nodes[currentIndex].state = run.status as State;
  if (!run) nodes.slice(1).forEach(node => { node.state = 'pending'; });
  const focus = nodes.find(node => node.id === inspected) || nodes.find(node => ['blocked','failed','working','waiting','stopped'].includes(node.state)) || nodes[0];
  const evidence = focus.id === 'published' ? undefined : focus.id === 'delivery' ? delivered || sent : focus.id === 'reply' ? received : focus.id === 'review' ? events.find(event => event.agent === 'followup') : events.find(event => event.agent === focus.agent);
  const labels: Record<State, string> = { pending: t('শুরু হয়নি', 'Not started'), working: t('কাজ চলছে', 'Working'), waiting: t('অপেক্ষায়', 'Waiting'), done: t('শেষ', 'Done'), blocked: t('সংযোগ নেই', 'Blocked'), failed: t('ব্যর্থ', 'Failed'), stopped: t('বন্ধ', 'Stopped') };
  return <section className="agent-pipeline" aria-labelledby="agent-pipeline-title" key={run?.id || 'no-run'}>
    <header><div><p className="admin-eyebrow">{t('এজেন্টের কাজের পথ', 'AGENT WORKFLOW')}</p><h2 id="agent-pipeline-title">{lotLabel}</h2></div><span className="pipeline-mode">{run?.mode === 'local_test' ? t('স্থানীয় পরীক্ষা', 'Local test') : t('প্রকাশিত লট', 'Published lot')}</span></header>
    <ol className="pipeline-track" aria-label={t('এজেন্টের অগ্রগতি', 'Agent progress')}>
      {nodes.map(({ id, title, Icon, state, note }, index) => <li key={id} data-state={state}>
        <button type="button" className="pipeline-node" aria-pressed={focus.id === id} aria-label={`${index + 1}. ${title}: ${labels[state]}`} onClick={() => setInspected(id)}>
          <span className="pipeline-icon"><Icon size={23} aria-hidden="true"/>{state === 'done' && <Check className="pipeline-tick" size={14} aria-hidden="true"/>}</span>
          <strong>{title}</strong><span className="pipeline-state">{state === 'working' ? <LoaderCircle size={14} aria-hidden="true"/> : ['waiting','stopped'].includes(state) ? <CirclePause size={14} aria-hidden="true"/> : ['blocked','failed'].includes(state) ? <ShieldAlert size={14} aria-hidden="true"/> : null}{labels[state]}</span><small>{note}</small>
        </button>
      </li>)}
    </ol>
    <div className="pipeline-detail" aria-live="polite"><strong>{focus.title} · {labels[focus.state]}</strong><p>{['blocked','failed','stopped'].includes(focus.state) && run?.reason ? run.reason : evidence?.body || focus.note}</p></div>
  </section>;
}
