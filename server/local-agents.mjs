import { rankRequests, webSources, selectSources, drafts, reviewed, rankingPrompt, compact, cachedSearch, today } from './buyer-match.mjs';
import { interpret, withdrawn } from './buyer-reply.mjs';
import { boundedJson } from './tavily.mjs';
import { DatabaseSync } from 'node:sqlite';
import { createHash, randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

export function localRequest(req, mutation = false) {
  const host = req.headers.host || '';
  return ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket?.remoteAddress) &&
    /^(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/.test(host) &&
    (!req.headers['sec-fetch-site'] || ['same-origin', 'none'].includes(req.headers['sec-fetch-site'])) &&
    (!mutation || req.headers.origin === `http://${host}` && req.headers['x-alusathi-request'] === '1');
}
const clean = (value, max = 4000) => typeof value === 'string' ? value.trim().slice(0, max) : '';
const parse = value => JSON.parse(value);
function facts(lot) {
  const {id,variety,district,quantityKg,askingPriceKg,readyDate,upazila,transport,packaging,purpose,condition,collectBy,contactSharingEnabled}=lot;
  const digest=createHash('sha256').update(JSON.stringify([lot.photos,lot.notes,lot.storageDescription])).digest('hex');
  return {id,variety,district,quantityKg,askingPriceKg,readyDate,upazila,transport,packaging,purpose,condition,collectBy,contactSharingEnabled,digest};
}
import { groqURL, groqOptions } from './groq.mjs';
export function createLocalAgents(file, { groqKey = '', aiKey = '', searchKey = '', request = fetch, pollMs = 2000, authorize = localRequest } = {}) {
  mkdirSync(dirname(resolve(file)), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(`PRAGMA journal_mode=WAL;
    CREATE TABLE IF NOT EXISTS local_agent_runs(id TEXT PRIMARY KEY, lot_id TEXT NOT NULL, fingerprint TEXT UNIQUE NOT NULL, mode TEXT NOT NULL, status TEXT NOT NULL, stage TEXT NOT NULL, lot TEXT NOT NULL, terms TEXT NOT NULL, leads TEXT NOT NULL DEFAULT '[]', offer TEXT, reason TEXT NOT NULL DEFAULT '', updated_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS local_agent_events(id TEXT PRIMARY KEY, run_id TEXT NOT NULL, kind TEXT NOT NULL, agent TEXT NOT NULL, body TEXT NOT NULL, provider_message_id TEXT, created_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS local_agent_mail(id TEXT PRIMARY KEY, run_id TEXT NOT NULL, direction TEXT NOT NULL, body TEXT NOT NULL, created_at TEXT NOT NULL, UNIQUE(run_id,direction));
    CREATE TABLE IF NOT EXISTS local_agent_calls(day TEXT PRIMARY KEY, count INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS local_events_run ON local_agent_events(run_id,created_at);
  `);
  for (const [name,type] of Object.entries({attempts:'INTEGER DEFAULT 0',metrics:'TEXT'})) {
    if (!db.prepare('PRAGMA table_info(local_agent_runs)').all().some(col=>col.name===name)) db.exec('ALTER TABLE local_agent_runs ADD COLUMN '+name+' '+type);
  }
  const cache=cachedSearch();
  const get = id => db.prepare('SELECT * FROM local_agent_runs WHERE id=?').get(id);
  let closed = false, working = false;
  const abort = new AbortController();
  const stamp = () => new Date().toISOString();
  const event = (run, kind, body, receipt = null) => db.prepare('INSERT INTO local_agent_events VALUES (?,?,?,?,?,?,?)').run(randomUUID(), run.id, kind, run.stage, clean(body), receipt, stamp());
  function update(id, status, stage, reason = '') {
    db.prepare('UPDATE local_agent_runs SET status=?,stage=?,reason=?,updated_at=? WHERE id=?').run(status, stage, reason, stamp(), id);
    return get(id);
  }
  function ensureCurrent(run) {
    const row = db.prepare('SELECT payload FROM public_listings WHERE id=?').get(run.lot_id);
    const saved = row ? parse(row.payload) : null, lot = parse(run.lot);
    const current=saved && facts(saved);
    const pending=db.prepare("SELECT name FROM sqlite_master WHERE name='pending_publications'").get() &&
      db.prepare('SELECT 1 FROM pending_publications WHERE id=?').get(run.lot_id);
    if (pending) throw Error('Publication pending. Try again.');
    if (!saved || (lot.collectBy && lot.collectBy<today()) || get(run.id)?.status === 'stopped' || Object.entries(lot).some(([key,value])=>current[key]!==value)) {
      update(run.id, 'stopped', run.stage, 'Listing changed or removed.');
      throw new Error('Listing changed or removed. Run stopped.');
    }
  }
  function reserveCall(kind = 'ai') {
    const day = `${stamp().slice(0, 10)}:${kind}`;
    db.prepare('INSERT OR IGNORE INTO local_agent_calls VALUES (?,0)').run(day);
    if (db.prepare('UPDATE local_agent_calls SET count=count+1 WHERE day=? AND count<10').run(day).changes !== 1) throw new Error(`Daily ${kind} limit reached (10 calls).`);
  }
  async function jsonRequest(url, options) {
    const response = await request(url, { ...options, redirect: 'error', signal: AbortSignal.any([abort.signal, AbortSignal.timeout(20000)]) });
    if (!response.ok) throw new Error(`Provider request failed (${response.status}). Retry from Admin.`);
    return boundedJson(response);
  }
  if (groqKey) aiKey = groqKey;
  async function ai(input,metrics) {
    reserveCall();
    const data = await jsonRequest(groqKey ? groqURL : 'https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST', headers: { Authorization: `Bearer ${aiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...(groqKey ? { ...groqOptions, max_completion_tokens: 64 } : { model: 'openrouter/free', max_tokens: 400, temperature: 0, provider: { max_price: { prompt: 0, completion: 0, request: 0 }, data_collection: 'deny' } }), messages: [{ role: 'system', content: rankingPrompt }, { role: 'user', content: JSON.stringify(input) }] }),
    });
    if (Number.isSafeInteger(data.usage?.total_tokens)) metrics.tokens=data.usage.total_tokens;
    const content = data.choices?.[0]?.message?.content;
    if (typeof content !== 'string' || content.length > 6000) throw new Error('AI returned an invalid response.');
    try { return parse(content.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '')); } catch { throw new Error('AI returned invalid JSON.'); }
  }
  function enqueue(...args) {
    db.exec('BEGIN IMMEDIATE');
    try { const id=insert(...args); db.exec('COMMIT'); return id; }
    catch (error) { db.exec('ROLLBACK'); throw error; }
  }
  function insert(lot, preferences = {}, mode = 'live', requestId = '') {
    if (!preferences || typeof preferences !== 'object' || Array.isArray(preferences)) preferences = {};
    if (closed || !lot?.id || !Number.isFinite(lot.quantityKg) || !Number.isFinite(lot.askingPriceKg)) return null;
    const safe = facts(lot);
    const minimum = Number(preferences.minimumNetPrice);
    const terms = { minimumNetPrice: Number.isFinite(minimum) && minimum > 0 && minimum <= 500 ? minimum : null, paymentDays: preferences.paymentTiming === 'on_collection' ? 0 : preferences.paymentTiming === 'within_2_days' ? 2 : null };
    if (typeof preferences.original==='string') terms.original=preferences.original.slice(0,500);
    const testRequest = mode === 'local_test' && /^[a-f0-9-]{36}$/i.test(requestId) ? `local-test:${requestId}` : '';
    if (testRequest) {
      const existing = db.prepare('SELECT id,lot_id FROM local_agent_runs WHERE fingerprint=?').get(testRequest);
      if (existing) { if (existing.lot_id !== lot.id) throw new Error('Request belongs to another lot.'); return existing.id; }
    }
    const previous = db.prepare('SELECT id,lot,terms,reason FROM local_agent_runs WHERE lot_id=? AND mode=? ORDER BY rowid DESC LIMIT 1').get(lot.id, mode);
    if (!testRequest && previous?.reason!=='Listing removed.' && previous?.lot === JSON.stringify(safe) && previous?.terms === JSON.stringify(terms)) return previous.id;
    const fingerprint = testRequest || `${createHash('sha256').update(JSON.stringify({ safe, terms, mode })).digest('hex')}:${randomUUID()}`;
    if (db.prepare('SELECT count(*) AS n FROM local_agent_runs').get().n >= 2000) throw new Error('Local agent job limit reached.');
    const id = randomUUID();
    for (const prior of db.prepare("SELECT * FROM local_agent_runs WHERE lot_id=? AND mode=? AND status NOT IN ('stopped','completed')").all(lot.id, mode)) {
      update(prior.id, 'stopped', prior.stage, 'Lot details changed. Superseded by a new job.');
      event(prior, 'activity', 'Lot details changed. Previous run stopped; no further messages allowed.');
    }
    db.prepare('INSERT INTO local_agent_runs(id,lot_id,fingerprint,mode,status,stage,lot,terms,updated_at) VALUES (?,?,?,?,?,?,?,?,?)').run(id, safe.id, fingerprint, mode, 'queued', 'discovery', JSON.stringify(safe), JSON.stringify(terms), stamp());
    event(get(id), 'activity', mode === 'local_test' ? 'Local test created. Fixed search/model responses; local mailbox only. No external contact or AI charges.' : 'Published lot received. Buyer-finding job queued.');
    return id;
  }
  async function discovery(run,metrics) {
    const lot=parse(run.lot);
    ensureCurrent(run);
    let leads=[];
    if (run.mode==='local_test') {
      leads=[{title:'Local buyer mailbox',url:'https://buyer.example.test/potatoes',description:'Controlled local test recipient. Not a real buyer or current demand.'}];
    } else {
      const available=db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='buyer_requests'").get();
      const rows=available?db.prepare('SELECT payload,updated FROM buyer_requests WHERE due>=? ORDER BY updated DESC,id LIMIT 2000').all(today()):[];
      leads=rankRequests(lot,rows.map(r=>({...parse(r.payload),updated:r.updated})));
      if (!leads.length) {
        if (!aiKey) throw Error('AI key missing. No matching requests. Web search unavailable.');
        if (!searchKey) throw Error('Buyer search key missing. No matching requests. Web search unavailable.');
        metrics.provider=groqKey?'Brave + Groq':'Brave + OpenRouter';
        metrics.model=groqKey?groqOptions.model:'openrouter/free';
        metrics.cached=true;
        const results=await cache(lot.district,async()=>{
          metrics.cached=false;
          reserveCall('search');
          const query='potato wholesale buyers procurement Bangladesh '+lot.district;
          const data=await jsonRequest('https://api.search.brave.com/res/v1/web/search?q='+encodeURIComponent(query)+'&count=5',{headers:{'X-Subscription-Token':searchKey,Accept:'application/json'}});
          if (!Array.isArray(data.web?.results)) throw Error('Invalid search response.');
          return webSources(data.web.results);
        });
        ensureCurrent(run);
        if (results.length) leads=selectSources(results,await ai({results:compact(results)},metrics));
      }
    }
    ensureCurrent(run);
    if (!leads.length) {
      update(run.id,'blocked','discovery','No relevant purchasing evidence. Check again later.');
      return;
    }
    db.prepare('UPDATE local_agent_runs SET leads=? WHERE id=?').run(JSON.stringify(leads),run.id);
    event(run,'activity','Kept '+leads.length+' potential matches. Buying interest and permission remain unconfirmed.');
    run=update(run.id,'needs_approval','outreach');
    event(run,'draft',drafts(lot).en);
  }
  function conversation(run) {
    const {body}=db.prepare("SELECT body FROM local_agent_mail WHERE run_id=? AND direction='inbound'").get(run.id);
    const offer=interpret(body,parse(run.lot),parse(run.terms),parse(run.offer));
    ensureCurrent(run);
    db.prepare('UPDATE local_agent_runs SET offer=? WHERE id=?').run(JSON.stringify(offer.review?offer:{...offer,offerId:randomUUID()}),run.id);
    run=update(run.id,'needs_approval','followup',offer.review?'Clarify the reply before calculating proceeds.':'');
    event(run,'activity',offer.review?run.reason:'Offer: '+offer.quantityKg+' kg at Tk '+offer.priceKg+'/kg. Gross Tk '+offer.gross+'; '+offer.remainingKg+' kg remains uncommitted. '+offer.issues.join(' ')+' Farmer review required; nothing sold or reserved.');
  }
  async function tick() {
    if (working || closed) return;
    working = true;
    try {
      const rows = db.prepare("SELECT * FROM local_agent_runs WHERE status='queued' ORDER BY updated_at LIMIT 1").all();
      for (let run of rows) {
        const row = db.prepare('SELECT payload FROM public_listings WHERE id=?').get(run.lot_id);
        if (!row) { update(run.id, 'stopped', run.stage, 'Listing removed.'); event(run, 'activity', 'Listing removed; run stopped.'); continue; }
        // Claim only a still-queued job. A busy writer leaves it for the next poll.
        try {
          const claim = db.prepare("UPDATE local_agent_runs SET status='running',attempts=attempts+1,reason='',updated_at=? WHERE id=? AND status='queued' AND attempts<3").run(stamp(), run.id);
          if (!claim.changes) continue;
          run = get(run.id);
        } catch (error) {
          if (error.code === 'ERR_SQLITE_ERROR' && error.errcode === 5) return;
          throw error;
        }
        const started=Date.now(),metrics={task:run.stage,attempt:run.attempts,provider:'rules'};
        try { if (run.stage === 'discovery') await discovery(run,metrics); else if (run.stage === 'conversation') await conversation(run); }
        catch (error) { if (!closed && get(run.id)?.status !== 'stopped') { const reason = clean(error.message, 200); run = update(run.id, reason.includes('key missing') ? 'blocked' : 'failed', run.stage, reason); event(run, 'failed', reason); } }
        const result=get(run.id);
        metrics.outcome=result.status;
        metrics.durationMs=Date.now()-started;
        metrics.validation=result.reason?'unverified':'valid';
        db.prepare('UPDATE local_agent_runs SET metrics=? WHERE id=?').run(JSON.stringify(metrics),run.id);
      }
    } finally { working = false; }
  }
  // No automatic retry of an outbound message. Local delivery is transactional and idempotent.
  function sendLocal(run, consent, edited) {
    ensureCurrent(run);
    if (run.status !== 'needs_approval' || run.stage !== 'outreach' || consent !== true) throw new Error('Approve the draft and local recipient permission first.');
    const draft = db.prepare("SELECT body FROM local_agent_events WHERE run_id=? AND kind='draft' ORDER BY created_at DESC LIMIT 1").get(run.id);
    if (!draft) throw new Error('No draft to send.');
    draft.body=reviewed(edited,draft.body);
    db.exec('BEGIN IMMEDIATE');
    try {
      ensureCurrent(run);
      for (const lead of parse(run.leads)) {
        if (lead.requestId && !db.prepare('SELECT 1 FROM buyer_requests WHERE id=? AND updated=? AND due>=?').get(lead.requestId,lead.updated,today()))
          throw Error('Request changed or expired. Review current demand.');
      }
      const id = `local-out-${run.id}`;
      db.prepare('INSERT INTO local_agent_mail VALUES (?,?,?,?,?)').run(id, run.id, 'outbound', draft.body, stamp());
      event(run, 'sent', `Sent to the local buyer mailbox only.\n${draft.body}`, id);
      event(run, 'delivered', 'Available in the local mailbox. No external email, SMS or WhatsApp sent.', id);
      update(run.id, 'waiting_reply', 'conversation');
      db.exec('COMMIT');
    } catch (error) { db.exec('ROLLBACK'); throw error; }
  }
  function replyLocal(run, body) {
    ensureCurrent(run);
    if (typeof body==='string' && db.prepare("SELECT 1 FROM local_agent_events WHERE run_id=? AND kind='received' AND body=?").get(run.id,clean(body))) return;
    if (run.status !== 'waiting_reply' && !(run.stage==='followup' && run.status==='needs_approval')) throw new Error('This run is not waiting for a reply.');
    const text = clean(body);
    if (!text || typeof body !== 'string' || body.length > 4000) throw new Error('Enter a reply of 1–4000 characters.');
    db.exec('BEGIN IMMEDIATE');
    try {
      const id=randomUUID();
      db.prepare('INSERT OR REPLACE INTO local_agent_mail VALUES (?,?,?,?,?)').run(id,run.id,'inbound',text,stamp());
      db.prepare('UPDATE local_agent_runs SET attempts=0 WHERE id=?').run(run.id);
      event(run, 'received', text, id);
      if (withdrawn(text)) {
        db.prepare('UPDATE local_agent_runs SET offer=NULL WHERE id=?').run(run.id);
        update(run.id, 'stopped', 'followup', 'Buyer declined or opted out. No further messages.');
        event(run, 'activity', 'Buyer declined or opted out. Run stopped; no follow-up will be sent.');
      } else update(run.id, 'queued', 'conversation');
      db.exec('COMMIT');
    } catch (error) { db.exec('ROLLBACK'); throw error; }
  }
  function snapshot() {
    return { monitoringAvailable: true, localAccess: true, connections: { ai: Boolean(aiKey), search: Boolean(searchKey), messaging: 'local_mailbox' },
      runs: db.prepare('SELECT id,lot_id,mode,status,stage,lot,attempts,metrics,leads,offer,reason,updated_at FROM local_agent_runs ORDER BY updated_at DESC,rowid DESC LIMIT 200').all().map(({lot,...row}) => ({ ...row, metrics:parse(row.metrics), drafts:drafts(parse(lot)),draft:drafts(parse(lot)).en, leads: parse(row.leads), offer: row.stage==='followup' && row.offer && !parse(row.offer).review ? parse(row.offer) : null })),
      events: db.prepare('SELECT * FROM local_agent_events ORDER BY created_at DESC,rowid DESC LIMIT 500').all(), checkedAt: stamp() };
  }
  function recover() {
    db.prepare("UPDATE local_agent_runs SET status=CASE WHEN attempts>=3 THEN 'failed' ELSE 'queued' END WHERE status='running' AND updated_at<?").run(new Date(Date.now()-120000).toISOString());
    if (!db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='pending_publications'").get()) return;
    const pending = db.prepare('SELECT p.id,p.revision,p.preferences,l.payload FROM pending_publications p JOIN public_listings l ON l.id=p.id LIMIT 20');
    const ack = db.prepare('DELETE FROM pending_publications WHERE id=? AND revision=?');
    for (const row of pending.all()) {
      if (enqueue(parse(row.payload), parse(row.preferences))) ack.run(row.id, row.revision);
    }
  }
  recover();
  const timer = setInterval(() => { try { recover(); void tick(); } catch { /* A failed scan is retried; saved jobs remain intact. */ } }, pollMs);
  timer.unref();
  async function handle(req, res) {
    res.setHeader('Content-Type', 'application/json'); res.setHeader('Cache-Control', 'no-store'); res.setHeader('X-Content-Type-Options', 'nosniff');
    const send = (status, data) => { res.statusCode = status; res.end(JSON.stringify(data)); };
    if (!authorize(req, req.method !== 'GET')) return send(403, { error: 'local_access_only' });
    if (req.method === 'GET') return send(200, snapshot());
    if (req.method !== 'POST') return send(405, { error: 'method' });
    if (req.headers['content-type']?.split(';')[0] !== 'application/json') return send(415, { error: 'json_required' });
    try {
      let text = ''; for await (const part of req) { text += part; if (Buffer.byteLength(text) > 12000) return send(413, { error: 'too_large' }); }
      const body = parse(text); if (!body || typeof body !== 'object') throw new Error('Invalid request.');
      let run = get(clean(body.runId, 36));
      if (body.action === 'local_test') {
        const row = db.prepare('SELECT payload FROM public_listings WHERE id=?').get(clean(body.lotId, 36));
        if (!row) return send(404, { error: 'Lot not found.' });
        const previous = db.prepare("SELECT terms FROM local_agent_runs WHERE lot_id=? AND mode='live' ORDER BY rowid DESC LIMIT 1").get(clean(body.lotId, 36));
        const terms = previous ? parse(previous.terms) : {};
        const id = enqueue(parse(row.payload), { minimumNetPrice: terms.minimumNetPrice, paymentTiming: terms.paymentDays === 0 ? 'on_collection' : terms.paymentDays === 2 ? 'within_2_days' : '' }, 'local_test', clean(body.requestId, 36));
        void tick(); return send(200, { runId: id });
      }
      if (!run) return send(404, { error: 'Run not found.' });
      if (body.action === 'retry' && ['blocked','failed'].includes(run.status) && run.attempts<3) { ensureCurrent(run); update(run.id, 'queued', run.stage); event(run, 'activity', 'Retry requested. Existing job retained.'); }
      else if (body.action === 'send_local') sendLocal(run, body.consent,body.draft);
      else if (body.action === 'reply') replyLocal(run, body.text);
      else return send(409, { error: 'Action is not available in this state.' });
      void tick(); return send(200, { runId: run.id });
    } catch (error) { return send(400, { error: clean(error instanceof SyntaxError ? 'Invalid JSON.' : error.message, 200) }); }
  }
  return { enqueue, snapshot, handle, tick, close: async () => { closed = true; clearInterval(timer); abort.abort(); while (working) await new Promise(resolve => setTimeout(resolve, 10)); db.close(); } };
}
