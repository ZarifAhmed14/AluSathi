import { DatabaseSync } from 'node:sqlite';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { createPublicListings } from '../server/public-listings.mjs';
import { createLocalAgents } from '../server/local-agents.mjs';

const folder = mkdtempSync(join(tmpdir(), 'alusathi-agent-'));
const file = join(folder, 'store.sqlite');
let network = 0, agents;
const listings = createPublicListings(file, { onPublish: (lot, preferences) => agents.enqueue(lot, preferences) });
agents = createLocalAgents(file, { pollMs: 60000, request: async () => { network++; throw new Error('Unexpected external call'); } });
const server = createServer((req, res) => req.url.startsWith('/api/public-listings') ? listings(req, res) : agents.handle(req, res));
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const base = `http://127.0.0.1:${server.address().port}`;
const headers = { Origin: base, 'Content-Type': 'application/json', 'X-AluSathi-Request': '1' };
const id = randomUUID();
const lot = { id, variety: 'Diamant', district: 'Rangpur', quantityKg: 1000, askingPriceKg: 22, readyDate: '2026-12-22', photos: [{ src: '/marketplace/listing-photos/potato-01.webp' }], agentPreferences: { minimumNetPrice: '20', paymentTiming: 'on_collection' } };
const publish = cookie => fetch(`${base}/api/public-listings/${id}`, { method: 'PUT', headers: { ...headers, ...(cookie ? { Cookie: cookie } : {}) }, body: JSON.stringify(lot) });
const action = body => fetch(`${base}/api/local-agents`, { method: 'POST', headers, body: JSON.stringify(body) });
async function settled() { for (let i = 0; i < 100; i++) { await agents.tick(); if (!agents.snapshot().runs.some(run => ['queued','running'].includes(run.status))) return; await new Promise(resolve => setTimeout(resolve, 10)); } throw new Error('Worker did not settle'); }
try {
  await agents.close();
  let response = await publish(); assert.equal(response.status, 200);
  agents = createLocalAgents(file, { pollMs:60000, request:async () => { network++; throw new Error('Unexpected network'); } });
  const cookie = response.headers.get('set-cookie').split(';')[0];
  // A concurrent listing write must leave the job queued for the next poll.
  const writer = new DatabaseSync(file);
  try {
    writer.exec('BEGIN IMMEDIATE');
    await agents.tick();
    assert.equal(agents.snapshot().runs[0].status, 'queued');
    writer.exec('ROLLBACK');
  } finally { writer.close(); }
  await settled();
  let snapshot = agents.snapshot();
  const audit = new DatabaseSync(file);
  try {
    assert.deepEqual(JSON.parse(audit.prepare('SELECT terms FROM local_agent_runs WHERE lot_id=?').get(id).terms),
      {minimumNetPrice:20, paymentDays:0});
  } finally { audit.close(); }
  assert.equal(snapshot.runs.length, 1); assert.equal(snapshot.runs[0].status, 'blocked'); assert.match(snapshot.runs[0].reason, /AI key missing/); assert.equal(network, 0);
  const liveId = snapshot.runs[0].id;
  assert.equal((await publish(cookie)).status, 200); await settled();
  assert.equal(agents.snapshot().runs.length, 1, 'Publishing retry must reuse job');
  const publicRows = await (await fetch(`${base}/api/public-listings`)).json();
  assert(!('agentPreferences' in publicRows[0]), 'Private price floor must not leak into public listing');
  const requestId = randomUUID();
  response = await action({ action: 'local_test', lotId: id, requestId }); assert.equal(response.status, 200);
  const testId = (await response.json()).runId; await settled();
  assert.equal((await (await action({ action: 'local_test', lotId: id, requestId })).json()).runId, testId, 'Same local-test request is idempotent');
  let run = agents.snapshot().runs.find(row => row.id === testId);
  assert.equal(run.status, 'needs_approval'); assert.equal(run.stage, 'outreach');
  assert.equal((await action({ action: 'send_local', runId: testId })).status, 400, 'Approval required');
  assert.equal((await action({ action: 'send_local', runId: testId, consent: true })).status, 200);
  assert.equal((await action({ action: 'send_local', runId: testId, consent: true })).status, 400, 'Duplicate send refused');
  assert.equal((await action({ action: 'reply', runId: testId, text: '600 kg at 21 taka' })).status, 200); await settled();
  run = agents.snapshot().runs.find(row => row.id === testId);
  assert.equal(run.stage, 'followup'); assert.equal(run.offer.gross, 12600); assert.equal(run.offer.remainingKg, 400); assert.equal(run.offer.net, null);
  assert(run.offer.issues.some(issue => issue.includes('costs not confirmed')));
  assert.equal(agents.snapshot().events.filter(row => row.run_id === testId && row.kind === 'sent').length, 1);
  assert.equal((await action({action:'reply',runId:testId,text:'600 kg at 21 taka'})).status,200);
  assert.equal(agents.snapshot().events.filter(row=>row.run_id===testId && row.kind==='received').length,1);
  assert.equal(network, 0, 'No provider calls during local test');
  assert.equal((await fetch(`${base}/api/local-agents`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).status, 403);
  await agents.close();
  agents = createLocalAgents(file, { pollMs: 60000 });
  assert.equal(agents.snapshot().runs.length, 2, 'Restart keeps both runs');
  assert.equal(agents.snapshot().runs.find(row => row.id === liveId).status, 'blocked');
  assert.equal(agents.snapshot().runs.find(row => row.id === testId).offer.gross, 12600);

  // Exercise actual HTTP provider adapters with injected responses, not production keys.
  await agents.close(); let badRank = false;
  agents = createLocalAgents(file, { aiKey: 'test-only', searchKey: 'test-only', pollMs: 60000, request: async (url, options) => {
    network++;
    if (url.startsWith('https://api.search.brave.com/')) {
      assert.equal(options.headers['X-Subscription-Token'], 'test-only');
      return Response.json({ web: { results: [{ title: 'Potential potato buyer', url: 'https://example.com/potatoes', description: 'Potato wholesale sourcing. Demand unconfirmed.' }] } });
    }
    assert.equal(url, 'https://openrouter.ai/api/v1/chat/completions');
    const body = JSON.parse(options.body); assert.equal(body.model, 'openrouter/free');
    return Response.json({ choices: [{ message: { content: JSON.stringify({ indices: badRank ? [99] : [0] }) } }] });
  } });
  assert.equal((await action({ action: 'retry', runId: liveId })).status, 200); await settled();
  assert.equal(agents.snapshot().runs.find(row => row.id === liveId).stage, 'outreach');
  assert.equal(network, 2);
  lot.askingPriceKg = 23;
  assert.equal((await publish(cookie)).status, 200); badRank = true; await settled();
  assert.equal(agents.snapshot().runs.find(row => row.id === liveId).status, 'stopped', 'Edited lot invalidates old run');
  assert.equal((await action({ action: 'send_local', runId: liveId, consent: true })).status, 400);
  assert(agents.snapshot().runs.some(row => row.status === 'failed' && row.reason.includes('invalid buyer sources')));
  const beforeRevert = agents.snapshot().runs.length;
  lot.askingPriceKg = 22;
  assert.equal((await publish(cookie)).status, 200); await settled();
  assert.equal(agents.snapshot().runs.length, beforeRevert + 1, 'Reverting edited values creates a fresh revision, not a stopped old job');
  assert.equal((await publish(cookie)).status, 200); await settled();
  assert.equal(agents.snapshot().runs.length, beforeRevert + 1, 'Retry of reverted revision remains idempotent');
  const observer=new DatabaseSync(file);
  try {
    const latest=agents.snapshot().runs[0].id;
    observer.prepare("UPDATE local_agent_runs SET status='running',updated_at=? WHERE id=?").run(new Date().toISOString(),latest);
    const second=createLocalAgents(file,{pollMs:60000});
    assert.equal(second.snapshot().runs.find(r=>r.id===latest).status,'running');
    await second.close();
    observer.prepare("UPDATE local_agent_runs SET updated_at='2000-01-01' WHERE id=?").run(latest);
    const restart=createLocalAgents(file,{pollMs:60000});
    assert.equal(restart.snapshot().runs.find(r=>r.id===latest).status,'queued');
    await restart.close();
  } finally {observer.close();}
  console.log('PASS: automatic trigger, no-key blocking, private terms, idempotent publish/send, local mailbox/reply, offer checks, restart recovery, CSRF, provider adapters, changed lots and invalid AI output.');
} finally {
  server.closeAllConnections(); await new Promise(resolve => server.close(resolve));
  listings.close(); await agents.close(); rmSync(folder, { recursive: true, force: true });
}
