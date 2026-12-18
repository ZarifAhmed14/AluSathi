import { forward } from '../server/hosted-gateway.mjs';
export function createAdminHandler({ url, key, request = fetch, localAccess = false, snapshot }) {
  const attempts = new Map();
  return async (req, res) => {
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    const send = (status, body) => { res.statusCode = status; res.end(JSON.stringify(body)); };
    if (req.method !== 'GET') { res.setHeader('Allow', 'GET'); return send(405, { error: 'method' }); }
    if (localAccess && ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket?.remoteAddress) &&
        /^(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/.test(req.headers.host || '') &&
        (!req.headers['sec-fetch-site'] || ['same-origin', 'none'].includes(req.headers['sec-fetch-site']))) {
      return send(200, snapshot ? snapshot() : { localAccess: true, checkedAt: new Date().toISOString(), runs: [], events: [], monitoringAvailable: false });
    }
    const token = req.headers.authorization;
    if (typeof token !== 'string' || !/^Bearer [A-Za-z0-9._~-]{16,8192}$/.test(token)) return send(401, { error: 'signin_required' });
    if (!url || !key) return send(503, { error: 'accounts_unavailable' });
    const now = Date.now(), ip = (process.env.VERCEL === '1' ? req.headers['x-vercel-forwarded-for'] : null) || req.socket?.remoteAddress || 'unknown';
    for (const [id, row] of attempts) if (row.until <= now) attempts.delete(id);
    const rate = attempts.get(ip) || { total: 0, until: now + 60000 };
    if (rate.total >= 60 || attempts.size >= 10000 && !attempts.has(ip)) return send(429, { error: 'try_later' });
    rate.total++; attempts.set(ip, rate);
    const headers = { apikey: key, Authorization: token };
    try {
      const identity = await request(`${url}/auth/v1/user`, { headers, signal: AbortSignal.timeout(10000) });
      if (!identity.ok) return send(identity.status >= 500 ? 503 : 401, { error: 'session_unavailable' });
      const user = await identity.json();
      // Only server-managed app metadata grants access; profile fields and user metadata cannot.
      if (!user.id || user.app_metadata?.role !== 'admin') return send(403, { error: 'admin_required' });
      const paths = {
        runs: 'agent_runs?select=id,lot_id,status,stage,updated_at&order=updated_at.desc&limit=200',
        events: 'agent_events?select=id,run_id,kind,agent,body,provider_message_id,created_at&order=created_at.desc&limit=500',
      };
      const data = { user: { id: user.id, email: user.email }, checkedAt: new Date().toISOString(), runs: [], events: [], monitoringAvailable: true };
      for (const [name, path] of Object.entries(paths)) {
        const response = await request(`${url}/rest/v1/${path}`, { headers, signal: AbortSignal.timeout(10000) });
        if (!response.ok) { data.monitoringAvailable = false; continue; }
        const rows = await response.json();
        if (!Array.isArray(rows)) throw new Error('invalid_response');
        data[name] = rows;
      }
      return send(200, data);
    } catch { return send(503, { error: 'admin_unavailable' }); }
  };
}

const admin = createAdminHandler({
  url: process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL,
  key: process.env.SUPABASE_PUBLISHABLE_KEY || process.env.VITE_SUPABASE_PUBLISHABLE_KEY,
});

export default function monitor(req,res) {
  if ((process.env.ALUSATHI_WORKER_URL || process.env.ALUSATHI_AGENT_STORE_SECRET) && req.method === 'GET') return forward(req,res,'agents');
  return admin(req,res);
}
