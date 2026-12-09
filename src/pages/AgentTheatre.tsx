import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Check, ChevronLeft, ChevronRight, ClipboardCheck, Expand, Mail, MessageSquare, Pause, Play, Radio, Search, Send, Sprout, UserRound } from 'lucide-react';
import { getAccessToken } from '@/integrations/supabase/client';
import '@/agent-theatre.css';

type AgentEvent = { id: string; run_id: string; kind: string; agent: string; body: string; created_at: string; provider_message_id?: string };
type Run = { id: string; lot_id: string; mode?: string; stage: string; status: string; reason?: string; leads?: { title: string; url: string }[]; offer?: { gross: number; remainingKg: number; issues: string[] } };
type Lot = { id: string; variety: string; district: string; quantityKg: number; askingPriceKg: number };
const actors = [
  { id: 'farmer', name: 'Farmer', role: 'Publishes the harvest', Icon: UserRound, x: 10, y: 50 },
  { id: 'discovery', name: 'Discovery agent', role: 'Finds buyer sources', Icon: Search, x: 35, y: 23 },
  { id: 'outreach', name: 'Outreach agent', role: 'Prepares the proposal', Icon: Send, x: 65, y: 23 },
  { id: 'buyer', name: 'Buyer', role: 'Receives and replies', Icon: Mail, x: 90, y: 50 },
  { id: 'conversation', name: 'Conversation agent', role: 'Reads the buyer’s terms', Icon: MessageSquare, x: 65, y: 77 },
  { id: 'followup', name: 'Review agent', role: 'Checks the farmer’s limits', Icon: ClipboardCheck, x: 35, y: 77 },
];
const paths = ['M100 280 Q130 129 350 129', 'M350 129 L650 129', 'M650 129 Q870 129 900 280', 'M900 280 Q870 431 650 431', 'M650 431 L350 431', 'M350 431 Q130 431 100 280'];
function actorFor(event?: AgentEvent, run?: Run) {
  if (event?.kind === 'received') return 'conversation';
  if (event?.kind === 'delivered') return 'buyer';
  if (event?.body.startsWith('Published lot') || event?.body.startsWith('Local test created')) return 'farmer';
  return event?.agent || run?.stage || 'farmer';
}
function routeFor(event?: AgentEvent, actor = '') {
  return event?.kind === 'received' ? 3 : ['sent','delivered'].includes(event?.kind || '') ? 2 : actor === 'outreach' ? 1 : actor === 'followup' ? 4 : 0;
}

export default function AgentTheatre() {
  const [params] = useSearchParams();
  const root = useRef<HTMLElement>(null);
  const [runs, setRuns] = useState<Run[]>([]), [events, setEvents] = useState<AgentEvent[]>([]), [lots, setLots] = useState<Lot[]>([]);
  const [selected, setSelected] = useState(params.get('run') || '');
  const [recording, setRecording] = useState<AgentEvent[] | null>(null);
  const [frame, setFrame] = useState(0), [playing, setPlaying] = useState(false), [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController(); let active = true, busy = false;
    async function load() {
      if (busy) return; busy = true;
      try {
        const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]);
        const response = await fetch('/api/admin', { headers: { Authorization: `Bearer ${getAccessToken() || ''}` }, cache: 'no-store', signal });
        if (!response.ok) throw new Error('Open Admin on the local server first. This view needs access to recorded runs.');
        const data = await response.json();
        const listing = await fetch('/api/public-listings', { cache: 'no-store', signal });
        if (!listing.ok) throw new Error('Could not load the published lots.');
        const rows = await listing.json();
        if (!Array.isArray(data.runs) || !Array.isArray(data.events) || !Array.isArray(rows)) throw new Error('Run data is unavailable.');
        if (active) { setRuns(data.runs); setEvents(data.events); setLots(rows); setError(''); setSelected(id => data.runs.some((run: Run) => run.id === id) ? id : data.runs.find((run: Run) => run.mode === 'local_test' && run.offer)?.id || data.runs[0]?.id || ''); }
      } catch (reason) { if (active) { setError(reason instanceof Error ? reason.message : 'Could not load the agent activity.'); setRuns([]); setEvents([]); setRecording(null); setPlaying(false); } }
      finally { busy = false; }
    }
    void load(); const timer = setInterval(() => { if (!document.hidden) void load(); }, 3000);
    return () => { active = false; controller.abort(); clearInterval(timer); };
  }, []);
  useEffect(() => {
    if (!playing || !recording?.length) return;
    const timer = setTimeout(() => { if (frame >= recording.length - 1) setPlaying(false); else setFrame(index => index + 1); }, 2800);
    return () => clearTimeout(timer);
  }, [playing, frame, recording]);
  useEffect(() => { const pause = () => { if (document.hidden) setPlaying(false); }; document.addEventListener('visibilitychange', pause); return () => document.removeEventListener('visibilitychange', pause); }, []);
  const run = runs.find(row => row.id === selected), lot = lots.find(row => row.id === run?.lot_id);
  const history = events.filter(event => event.run_id === selected).reverse();
  const event = recording ? recording[frame] : history[history.length - 1];
  const actor = actorFor(event, run), route = routeFor(event, actor);
  const moving = playing || !recording && run?.status === 'running';
  const blocked = !recording && ['blocked','failed','stopped'].includes(run?.status || '');
  const position = actors.find(item => item.id === actor) || actors[0];
  const hasOffer = Boolean(run?.offer && (!recording || recording.slice(0, frame + 1).some(item => item.agent === 'followup' && item.kind === 'activity')));
  function replay() { setRecording([...history]); setFrame(0); setPlaying(true); }
  const headline = blocked ? 'This run is paused' : hasOffer ? 'The farmer makes the final decision' : actor === 'farmer' ? 'A harvest becomes a buyer-finding job' : actor === 'discovery' ? 'Searching beyond AluSathi' : actor === 'outreach' ? 'Turning the lot into a proposal' : actor === 'buyer' ? 'The proposal reaches the buyer' : actor === 'conversation' ? 'A reply becomes clear commercial terms' : 'Checking the offer against the farmer’s limits';
  return <main ref={root} className="agent-theatre">
    <header className="theatre-header"><Link to="/admin"><ArrowLeft size={16}/><span>Admin</span></Link><div className="theatre-brand"><Sprout size={23}/><strong>AluSathi</strong><span>AGENT STAGE</span></div><button onClick={() => void root.current?.requestFullscreen?.().catch(() => setError('Full-screen is unavailable. Use your browser’s full-screen control.'))}><Expand size={17}/><span>Full screen</span></button></header>
    <div className="theatre-heading"><div><p>{recording ? 'SAVED RUN REPLAY' : 'CURRENT RUN STATUS'} {run?.mode === 'local_test' ? '· LOCAL TEST' : ''}</p><h1>{headline}</h1></div><label><span>Choose a recorded run</span><select value={selected} onChange={e => {setSelected(e.target.value);setRecording(null);setPlaying(false);setFrame(0);}}>{runs.map(item => { const match = lots.find(row => row.id === item.lot_id); return <option key={item.id} value={item.id}>{match?.variety || 'Potatoes'} · {match?.district || 'Lot'} · {item.mode === 'local_test' ? 'Local test' : 'Published'} · {item.status}</option>; })}</select></label></div>
    {error && <p className="theatre-error" role="alert">{error}</p>}
    <div className="theatre-content"><section className="theatre-stage" aria-label="Agent handoffs">
      <svg className="theatre-wires" viewBox="0 0 1000 560" preserveAspectRatio="none" aria-hidden="true"><defs><marker id="theatre-arrow" markerWidth="8" markerHeight="8" refX="6" refY="4" orient="auto"><path d="M1 1 L6 4 L1 7" fill="none" stroke="currentColor"/></marker></defs>{paths.map((path, index) => <path key={path} d={path} className={index === route ? 'wire active-wire' : 'wire'} markerEnd="url(#theatre-arrow)"/>)}{moving && <g key={`${event?.id}-${frame}`} className="theatre-packet"><animateMotion dur="2.2s" repeatCount={playing ? '1' : 'indefinite'} path={paths[route]}/><circle r="17"/><Mail x={-10} y={-10} size={20}/></g>}</svg>
      <div className="theatre-harvest"><Sprout size={35} aria-hidden="true"/><strong>{lot ? `${lot.quantityKg.toLocaleString('en-BD')} kg` : 'Your harvest'}</strong><span>{lot?.variety || 'Potatoes'}{lot?.district ? ` · ${lot.district}` : ''}</span><small>{lot ? `Asking ৳${lot.askingPriceKg}/kg` : 'Publish a lot to begin'}</small></div>
      {actors.map(({ id, name, role, Icon, x, y }) => <div key={id} className={`theatre-actor ${id === actor ? 'actor-active' : ''} ${id === actor && moving ? 'actor-working' : ''} ${id === actor && blocked ? 'actor-blocked' : ''}`} style={{ left: `${x}%`, top: `${y}%` }}><div className="theatre-avatar"><Icon size={29} aria-hidden="true"/>{id === actor && <span className="actor-signal"/>}</div><strong>{name}</strong><span>{role}</span>{id === actor && <small>{blocked ? 'Paused' : moving ? 'Working' : recording ? 'Recorded step' : 'Current stage'}</small>}</div>)}
      <span className="stage-caption"><Radio size={13}/>{recording ? `Recorded handoff ${frame + 1} of ${recording.length}` : 'Updates from the saved worker activity'}</span>
    </section><aside className="theatre-message" aria-live="polite"><div className="message-label"><position.Icon size={18}/><span>{position.name}</span><span className="message-kind">{event?.kind || run?.status || 'Ready'}</span></div><h2>{event?.kind === 'draft' ? 'The proposal' : event?.kind === 'received' ? 'The buyer’s reply' : hasOffer ? 'The offer, checked' : blocked ? 'What is missing?' : 'What is happening'}</h2><p className="message-body">{blocked ? run?.reason : event?.body || 'Publish a potato lot, then open its agent run here.'}</p>{event?.provider_message_id && <small className="message-receipt"><Check size={14}/>Recorded message reference</small>}
      {hasOffer && run?.offer && <div className="theatre-offer"><div><span>Gross offer</span><strong>৳{run.offer.gross.toLocaleString('en-BD')}</strong></div><div><span>Still uncommitted</span><strong>{run.offer.remainingKg.toLocaleString('en-BD')} kg</strong></div><p>Farmer review required. No sale agreed.</p></div>}
      {actor === 'discovery' && run?.leads?.length && (!recording || event?.body.startsWith('Kept ')) ? <div className="theatre-sources"><span>Saved source references</span>{run.leads.map(lead => <a key={lead.url} href={/^https:\/\//.test(lead.url) ? lead.url : undefined} target="_blank" rel="noopener noreferrer">{lead.title} ↗</a>)}</div> : null}
    </aside></div>
    <footer className="theatre-controls"><div className="theatre-buttons"><button className="theatre-play" disabled={!history.length} onClick={() => { if (!recording) replay(); else if (playing) setPlaying(false); else { if (frame >= recording.length - 1) setFrame(0); setPlaying(true); } }}>{playing ? <Pause size={19}/> : <Play size={19}/>}<span>{playing ? 'Pause' : recording ? 'Play replay' : 'Replay saved run'}</span></button><button aria-label="Previous handoff" disabled={!recording || frame === 0} onClick={() => {setPlaying(false);setFrame(value => value - 1);}}><ChevronLeft size={19}/></button><button aria-label="Next handoff" disabled={!recording || frame >= recording.length - 1} onClick={() => {setPlaying(false);setFrame(value => value + 1);}}><ChevronRight size={19}/></button>{recording && <button onClick={() => {setRecording(null);setPlaying(false);}}>Current status</button>}</div><div className="theatre-scrubber"><label htmlFor="theatre-position">{recording ? 'Recorded sequence' : 'Replay shows saved events without running AI or sending messages'}</label>{recording && <input id="theatre-position" type="range" min="0" max={Math.max(0, recording.length - 1)} value={frame} onChange={e => {setPlaying(false);setFrame(Number(e.target.value));}}/>}</div><span className="theatre-scope">{run?.mode === 'local_test' ? 'Local mailbox · No outside contact' : 'Source-backed activity · Farmer stays in control'}</span></footer>
  </main>;
}
