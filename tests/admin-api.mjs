import assert from 'node:assert/strict';
import { createServer, request as httpRequest } from 'node:http';
import { createAdminHandler } from '../api/admin.mjs';

let role = 'farmer', invalid = false, storage = true, calls = 0;
const handler = createAdminHandler({ url: 'https://identity.invalid', key: 'public-key', request: async url => {
  calls++;
  if (url.endsWith('/auth/v1/user')) return Response.json({ id: 'admin-account', user_metadata: { role: 'admin' }, app_metadata: { role } }, { status: invalid ? 401 : 200 });
  return Response.json(storage ? [] : {}, { status: storage ? 200 : 404 });
} });
const server = createServer(handler);
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const url = `http://127.0.0.1:${server.address().port}/api/admin`;
const headers = { Authorization: 'Bearer test-valid-looking-token' };
try {
  assert.equal((await fetch(url)).status, 401); assert.equal(calls, 0);
  assert.equal((await fetch(url, { method: 'POST', headers })).status, 405);
  assert.equal((await fetch(url, { headers })).status, 403, 'User-editable metadata must not grant admin');
  assert.equal(calls, 1, 'No database query before permission check');
  invalid = true;
  assert.equal((await fetch(url, { headers })).status, 401);
  invalid = false; role = 'admin';
  let response = await fetch(url, { headers });
  assert.equal(response.status, 200); assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal((await response.json()).monitoringAvailable, true);
  storage = false;
  response = await fetch(url, { headers });
  assert.equal((await response.json()).monitoringAvailable, false, 'Missing storage must not look like healthy empty history');
  console.log('PASS: anonymous/expired/non-admin requests denied; editable profile role rejected; admin authorized; missing monitoring storage reported.');
} finally { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }

const localServer = createServer(createAdminHandler({ localAccess: true }));
await new Promise(resolve => localServer.listen(0, '127.0.0.1', resolve));
const localUrl = `http://127.0.0.1:${localServer.address().port}/api/admin`;
try {
  const response = await fetch(localUrl);
  assert.equal(response.status, 200);
  assert.equal((await response.json()).localAccess, true);
  const status = headers => new Promise((resolve, reject) => { const request = httpRequest(localUrl, { headers }, response => { response.resume(); resolve(response.statusCode); }); request.on('error', reject); request.end(); });
  assert.equal(await status({ Host: 'untrusted.invalid' }), 401);
  assert.equal(await status({ 'Sec-Fetch-Site': 'cross-site' }), 401);
  console.log('PASS: local access needs no credentials; foreign hosts and cross-site requests denied.');
} finally { localServer.closeAllConnections(); await new Promise(resolve => localServer.close(resolve)); }
