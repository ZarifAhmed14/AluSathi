import { createHash, randomBytes } from 'node:crypto';

export function createAuthHandler({ url, key, origins = [], request = fetch }) {
  const attempts = new Map(), refreshing = new Map();
  return async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Type', 'application/json');
    const send = (status, value) => { res.statusCode = status; res.end(JSON.stringify(value)); };
    const origin = req.headers.origin;
    if (req.method !== 'POST') return send(405, { detail: 'method_not_allowed' });
    if (!origins.includes(origin) || req.headers['x-alusathi-request'] !== '1') return send(403, { detail: 'request_not_allowed' });
    if (req.headers['content-type']?.split(';')[0] !== 'application/json') return send(415, { detail: 'json_required' });
    if (!url || !key) return send(503, { detail: 'Account services are unavailable.' });
    const sessionCheck = new URL(req.url, origin).pathname.endsWith('/session');
    const ip = (process.env.VERCEL === '1' ? req.headers['x-vercel-forwarded-for'] : null) || req.socket?.remoteAddress || 'unknown', now = Date.now();
    for (const [id, row] of attempts) if (row.until <= now) attempts.delete(id);
    const bucket = (sessionCheck ? 'session:' : 'auth:') + ip;
    const rate = attempts.get(bucket) || { total: 0, until: now + 60000 };
    if (rate.total >= (sessionCheck ? 240 : 30) || attempts.size >= 10000 && !attempts.has(bucket)) return send(429, { detail: 'Try again shortly.' });
    rate.total++; attempts.set(bucket, rate);
    const cookies = Object.create(null);
    for (const part of (req.headers.cookie || '').split(';')) { const [name, value] = part.trim().split(/=(.*)/s); if (value !== undefined && !Object.hasOwn(cookies, name)) cookies[name] = value; }
    const outgoing = [];
    const cookie = (name, value, age) => { outgoing.push(`${name}=${value}; HttpOnly; SameSite=Strict; Path=/api/auth; Max-Age=${age}${origin.startsWith('https:') ? '; Secure' : ''}`); res.setHeader('Set-Cookie', outgoing); };
    const call = async (path, body, token, method = 'POST') => {
      const response = await request(`${url}/auth/v1/${path}`, { method, headers: { apikey: key, 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body), signal: AbortSignal.timeout(15000) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) { const error = new Error(['email_not_confirmed', 'weak_password', 'over_email_send_rate_limit'].includes(data.error_code) ? data.error_code : 'auth_failed'); error.status = response.status === 429 ? 429 : response.status >= 500 ? 503 : 400; throw error; }
      return data;
    };
    const session = data => {
      if (data.refresh_token) {
        cookie('alusathi_refresh', data.refresh_token, 30 * 86400);
        outgoing.push(`alusathi_refresh=; HttpOnly; SameSite=Strict; Path=/api; Max-Age=0${origin.startsWith('https:') ? '; Secure' : ''}`); res.setHeader('Set-Cookie', outgoing);
      }
      return send(200, { user: data.user || null, access_token: data.access_token || null, recovering: data.recovering === true });
    };
    try {
      let raw = req.body === undefined ? '' : typeof req.body === 'string' ? req.body : JSON.stringify(req.body), bytes = Buffer.byteLength(raw);
      if (bytes > 4096) return send(413, { detail: 'request_too_large' });
      if (req.body === undefined) for await (const part of req) { bytes += Buffer.byteLength(part); if (bytes > 4096) return send(413, { detail: 'request_too_large' }); raw += part; }
      const body = JSON.parse(raw || '{}');
      if (!body || typeof body !== 'object' || Array.isArray(body)) return send(400, { detail: 'invalid_request' });
      const action = new URL(req.url, origin).pathname.split('/').pop();
      if (action === 'session') {
        const refresh = cookies.alusathi_refresh;
        if (!refresh) return session({});
        const hash = createHash('sha256').update(refresh).digest('hex');
        try {
          if (!refreshing.has(hash)) {
            if (refreshing.size >= 128) return send(429, { detail: 'Try again shortly.' });
            const pending = call('token?grant_type=refresh_token', { refresh_token: refresh });
            refreshing.set(hash, pending); void pending.finally(() => refreshing.delete(hash)).catch(() => {});
          }
          return session(await refreshing.get(hash));
        } catch (error) { if (error.status >= 500 || !error.status) throw error; cookie('alusathi_refresh', '', 0); return session({}); }
      }
      if (action === 'signout') {
        if (typeof body.access_token === 'string') await call('logout?scope=local', {}, body.access_token).catch(() => {});
        cookie('alusathi_refresh', '', 0);
        // Remove the previous Python handler's broader cookie as well.
        outgoing.push(`alusathi_refresh=; HttpOnly; SameSite=Strict; Path=/api; Max-Age=0${origin.startsWith('https:') ? '; Secure' : ''}`); res.setHeader('Set-Cookie', outgoing);
        return session({});
      }
      if (['signin', 'signup', 'recover'].includes(action) && (typeof body.email !== 'string' || !/^\S+@\S+\.\S+$/.test(body.email) || body.email.length > 254)) return send(400, { detail: 'Check your email address.' });
      if (['signin', 'signup', 'password'].includes(action) && (typeof body.password !== 'string' || body.password.length < (action === 'signin' ? 1 : 8) || body.password.length > 128)) return send(400, { detail: 'Check your password.' });
      if (action === 'signin') return session(await call('token?grant_type=password', { email: body.email, password: body.password }));
      if (action === 'signup' || action === 'recover') {
        if (action === 'signup' && (typeof body.name !== 'string' || !body.name.trim() || body.name.length > 80)) return send(400, { detail: 'Check your name.' });
        const verifier = randomBytes(32).toString('base64url');
        const challenge = createHash('sha256').update(verifier).digest('base64url');
        await call(`${action}?redirect_to=${encodeURIComponent(origin + '/account')}`, { email: body.email, ...(action === 'signup' ? { password: body.password, data: { farmer_name: body.name.trim() } } : {}), code_challenge: challenge, code_challenge_method: 's256' });
        cookie('alusathi_pkce', `${verifier}.${action}`, 600); return send(200, { sent: true });
      }
      if (action === 'exchange') {
        if (typeof body.code !== 'string' || !/^[A-Za-z0-9._~-]{16,2048}$/.test(body.code) || !/^[A-Za-z0-9_-]{43}\.(signup|recover)$/.test(cookies.alusathi_pkce || '')) return send(400, { detail: 'auth_link_expired' });
        const [verifier, flow] = cookies.alusathi_pkce.split('.');
        const data = await call('token?grant_type=pkce', { auth_code: body.code, code_verifier: verifier });
        data.recovering = flow === 'recover';
        cookie('alusathi_pkce', '', 0); return session(data);
      }
      if (action === 'password') {
        if (typeof body.access_token !== 'string' || !body.access_token) return send(401, { detail: 'Sign in first.' });
        await call('user', { password: body.password }, body.access_token, 'PUT'); return send(200, { updated: true });
      }
      return send(404, { detail: 'unknown_action' });
    } catch (error) { return send(error instanceof SyntaxError ? 400 : error.status || 503, { detail: error instanceof SyntaxError ? 'invalid_request' : error.status ? error.message : 'Account services are unavailable.' }); }
  };
}

export default createAuthHandler({
  url: process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL,
  key: process.env.SUPABASE_PUBLISHABLE_KEY || process.env.VITE_SUPABASE_PUBLISHABLE_KEY,
  origins: (process.env.ALUSATHI_ORIGINS || 'https://alusathi-fieldwatch.vercel.app').split(',').map(s => s.trim()),
});
