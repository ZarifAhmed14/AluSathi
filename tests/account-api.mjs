import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { createAuthHandler } from '../api/auth/[action].mjs';

const calls = [], origin = 'https://alusathi-fieldwatch.vercel.app';
const handler = createAuthHandler({ url: 'https://identity.invalid', key: 'public-test-key', origins: [origin], request: async (url, options) => {
  calls.push({ url, body: JSON.parse(options.body) });
  return Response.json(url.includes('/signup') || url.includes('/recover') ? {} : { user: { id: 'account-a' }, access_token: 'test-access', refresh_token: 'test-refresh' });
} });
const server = createServer(handler); await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const base = `http://127.0.0.1:${server.address().port}/api/auth/`;
async function send(action, body = {}, cookie = '', from = origin) {
  return fetch(base + action, { method: 'POST', headers: { Origin: from, 'Content-Type': 'application/json', 'X-AluSathi-Request': '1', Cookie: cookie }, body: JSON.stringify(body) });
}
try {
  assert.equal((await send('signin', {}, '', 'https://untrusted.invalid')).status, 403); assert.equal(calls.length, 0);
  assert.equal((await send('signin', { email: 'bad', password: 'x' })).status, 400);
  assert.equal((await send('signin', { email: 'farmer@example.invalid', password: 'x'.repeat(5000) })).status, 413);
  for (let i=0;i<65;i++) assert.equal((await send('session')).status,200);
  let response = await send('signin', { email: 'farmer@example.invalid', password: 'temporary-test-only' });
  assert.equal(response.status, 200);
  assert.match(response.headers.get('set-cookie'), /HttpOnly; SameSite=Strict; Path=\/api\/auth;.*Secure/);
  assert(!Object.hasOwn(await response.json(), 'refresh_token'));
  assert.equal((await (await send('session')).json()).user, null);
  response = await send('recover', { email: 'farmer@example.invalid' });
  const cookie = response.headers.getSetCookie()[0].split(';')[0], verifier = cookie.split('=')[1].split('.')[0];
  assert.equal(calls.at(-1).body.code_challenge, createHash('sha256').update(verifier).digest('base64url'));
  assert.equal((await send('exchange', { code: 'abcdefghijklmnop' })).status, 400, 'Another browser cannot exchange a code without its verifier');
  response = await send('exchange', { code: 'abcdefghijklmnop' }, cookie);
  assert.equal(response.status, 200); assert.equal((await response.json()).recovering, true);
  assert.equal(calls.at(-1).body.code_verifier, verifier);
  assert(response.headers.getSetCookie().some(value => value.startsWith('alusathi_pkce=;')));
  response = await send('signup', { email: 'farmer@example.invalid', password: 'temporary-test-only', name: 'Farmer' });
  const signupCookie = response.headers.getSetCookie()[0].split(';')[0];
  assert.equal((await (await send('exchange', { code: 'abcdefghijklmnop' }, signupCookie)).json()).recovering, false);
  response = await send('signout');
  assert(response.headers.getSetCookie().some(value => value.includes('Max-Age=0')));
  assert.equal((await send('password', { password: 'another-test-password' })).status, 401);
  for(let i=0;i<30;i++) await send('signin', {});
  assert.equal((await send('signin', {})).status,429);
  console.log('PASS: account API origin guard, body limits, HttpOnly sessions, PKCE-bound recovery/confirmation, sign-out and password authorization. No real emails sent.');
} finally { await new Promise(resolve => server.close(resolve)); }
