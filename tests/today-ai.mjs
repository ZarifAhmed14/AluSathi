import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import handler from '../api/today-ai.mjs';

const savedKey = process.env.OPENROUTER_API_KEY;
const savedFetch = globalThis.fetch;
const savedVercel = process.env.VERCEL;
delete process.env.VERCEL;
let counter = 0;
const input = {
  date: '2026-11-30', language: 'bn', cropDay: 30, weather: 'heavy', photo: 'marks',
  tasks: [
    { id: 'field:rain-heavy', source: 'field', title: 'নালা দেখুন', why: 'বৃষ্টির সম্ভাবনা আছে।' },
    { id: 'field:leaf-check', source: 'field', title: 'পাতা দেখুন', why: 'নিয়মিত পরিচর্যা।' },
    { id: 'photo:spread-prevention', source: 'photo', title: 'পচা আলু আলাদা রাখুন', why: 'অন্য আলুতে পচন ছড়ানো ঠেকান।' },
  ],
};
async function call(body = input, options = {}) {
  const req = Readable.from([typeof body === 'string' ? body : JSON.stringify(body)]);
  req.method = options.method || 'POST';
  req.headers = { ...options.headers, host: 'localhost:4176', origin: options.origin === null ? undefined : options.origin || 'http://localhost:4176', 'content-type': 'application/json', ...(options.site ? { 'sec-fetch-site': options.site } : {}) };
  req.socket = { remoteAddress: options.ip || `test-${++counter}` };
  const res = { headers: {}, setHeader(key, value) { this.headers[key] = value; }, end(value) { this.body = JSON.parse(value); } };
  await handler(req, res);
  return res;
}
try {
  delete process.env.OPENROUTER_API_KEY;
  globalThis.fetch = () => { throw new Error('No provider calls allowed without a key'); };
  assert.equal((await call()).body.mode, 'tasks');
  assert.equal((await call()).body.reason, 'not_configured');
  assert.equal((await call({}, { method: 'GET' })).statusCode, 405);
  assert.equal((await call(input, { origin: 'https://attacker.invalid' })).statusCode, 403);
  assert.equal((await call(input, { origin: 'https://localhost:4176' })).statusCode, 403, 'Different schemes are different origins');
  assert.equal((await call(input, { origin: 'http://localhost:4176/path' })).statusCode, 403, 'Origin must not include a path');
  assert.equal((await call(input, { origin: null, site: 'cross-site' })).statusCode, 403, 'Cross-site fetch metadata must fail closed');
  process.env.VERCEL = '1';
  assert.equal((await call(input, { origin: 'https://localhost:4176' })).statusCode, 200);
  assert.equal((await call(input, { origin: 'http://localhost:4176' })).statusCode, 403);
  delete process.env.VERCEL;
  assert.equal((await call('{broken')).statusCode, 400);
  assert.equal((await call({ ...input, tasks: [{ ...input.tasks[0], id: '<script>' }] })).statusCode, 400);
  assert.equal((await call('x'.repeat(33000))).statusCode, 413);
  process.env.OPENROUTER_API_KEY = 'unit-test-only';
  let calls = 0, bytes = 0;
  globalThis.fetch = async (url, options) => {
    calls++; bytes += Buffer.byteLength(options.body);
    assert.equal(url, 'https://openrouter.ai/api/v1/chat/completions');
    const body = JSON.parse(options.body);
    assert.equal(body.model, 'openrouter/free');
    assert.deepEqual(body.provider.max_price, { prompt: 0, completion: 0, request: 0 });
    assert.equal(body.provider.data_collection, 'deny');
    assert(!body.messages[1].content.includes('private-photo-or-phone'));
    return { ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify({ taskIds: ['photo:spread-prevention', 'field:rain-heavy'] }) } }] }) };
  };
  const [ai, duplicate] = await Promise.all([
    call({ ...input, model: 'paid/model', image: 'private-photo-or-phone' }, {ip:'same'}),
    call(input, {ip:'same'}),
  ]);
  assert.deepEqual(duplicate.body, ai.body);
  assert.equal(calls, 1);
  console.log('Provider body bytes for duplicate pair', bytes);
  assert.equal(ai.body.mode, 'ai');
  assert(!JSON.stringify(ai.body).includes('unit-test-only'));
  assert.equal((await call(input)).body.mode, 'ai');
  assert.equal(calls, 1, 'Repeated context must use cache');
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ choices: [{ message: { content: '{"taskIds":["invented-spray-dose"]}' } }] }) });
  assert.equal((await call({ ...input, cropDay: 31 })).body.reason, 'unavailable');
  globalThis.fetch = async () => ({ ok: false, status: 429 });
  assert.equal((await call({ ...input, cropDay: 32 })).body.reason, 'limit');
  globalThis.fetch = async () => { throw new Error('provider secret error'); };
  assert.equal((await call({ ...input, cropDay: 33 })).body.mode, 'tasks');
  for (let n = 0; n < 3; n++) await call({ ...input, cropDay: 40 + n }, { ip: 'rate-check' });
  assert.equal((await call({ ...input, cropDay: 44 }, { ip: 'rate-check' })).body.reason, 'limit');
  process.env.VITE_SUPABASE_URL = "https://fixture.invalid";
  process.env.VITE_SUPABASE_PUBLISHABLE_KEY = "fixture";
  let attempts = 0;
  globalThis.fetch = async url => {
    if (url.endsWith("/auth/v1/user")) return {ok:true,json:async()=>({id:"fixture-account"})};
    attempts++;
    throw Error("sensitive");
  };
  const headers = {authorization:"Bearer synthetic"};
  for (let i=0;i<5;i++) await call({...input,cropDay:80+i},{headers,ip:"network"+i});
  assert.equal(attempts,3);
  console.log('Today AI: free-only routing, preview, validation, private-data stripping, cache, quota and failure fallback passed.');
} finally {
  globalThis.fetch = savedFetch;
  if (savedKey === undefined) delete process.env.OPENROUTER_API_KEY; else process.env.OPENROUTER_API_KEY = savedKey;
  if (savedVercel !== undefined) process.env.VERCEL = savedVercel;
}
