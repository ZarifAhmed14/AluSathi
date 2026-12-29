import { createHash } from 'node:crypto';

function origin(value) {
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.origin !== value) throw Error('Invalid service origin');
  return url.origin;
}

export async function forward(req, res, kind, env = process.env, request = fetch) {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  const error = (status, reason) => {
    res.statusCode = status;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ error: reason }));
  };
  try {
    const cloud = env === process.env && !env.ALUSATHI_WORKER_URL && env.ALUSATHI_AGENT_STORE_SECRET && kind !== 'buyer-requests';
    const secret = env.ALUSATHI_WORKER_TOKEN;
    if (!cloud && (!secret || secret.length < 32 || !env.ALUSATHI_WORKER_URL || !env.ALUSATHI_SITE_ORIGIN))
      return error(503, 'worker_not_configured');
    const site = origin(env.ALUSATHI_SITE_ORIGIN);
    const worker = cloud ? null : origin(env.ALUSATHI_WORKER_URL);
    const method = req.method;
    const lots = kind === 'lots';
    const buyerRequests = kind === 'buyer-requests';
    if (!((lots || buyerRequests) ? ['GET','PUT','DELETE'] : ['GET','POST']).includes(method)) return error(405,'method');
    if (method !== 'GET' && (req.headers.origin !== site || req.headers['x-alusathi-request'] !== '1'))
      return error(403, 'origin');
    const headers = { 'x-worker-token': secret };
    let account;
    if ((!lots && !buyerRequests) || (cloud && lots && (method !== 'GET' || new URL(req.url,site).searchParams.has('progress')) && req.headers.authorization)) {
      const token = req.headers.authorization;
      if (!/^Bearer [A-Za-z0-9._~-]{16,8192}$/.test(token || '')) return error(401,'signin_required');
      const auth = origin(env.SUPABASE_URL || env.VITE_SUPABASE_URL);
      const identity = await request(auth+'/auth/v1/user', {
        headers: { apikey: env.SUPABASE_PUBLISHABLE_KEY || env.VITE_SUPABASE_PUBLISHABLE_KEY, Authorization: token },
        redirect:'error', signal:AbortSignal.timeout(6000)
      });
      if (!identity.ok) return error(identity.status >= 500 ? 503 : 401,'session_unavailable');
      const user = await identity.json();
      if (!user.id) return error(401,'session_unavailable');
      if (lots) account = user.id;
      else if (user.app_metadata?.role !== 'admin') return error(403,'admin_required');
    }
    let path = '/api/local-agents';
    if (lots) {
      const url = new URL(req.url,site);
      if (!/^\/api\/public-listings(?:\/[a-f0-9-]{36}(?:\/photos\/[012])?)?\/?$/.test(url.pathname)) return error(404,'path');
      path = url.pathname;
      if (path === '/api/public-listings' || path === '/api/public-listings/') {
        const lot = req.query?.lot ?? url.searchParams.get('lot');
        const photo = req.query?.photo ?? url.searchParams.get('photo');
        if (lot !== null) {
          if (!/^[a-f0-9-]{36}$/.test(lot) || (photo !== null && !/^[012]$/.test(photo))) return error(400,'invalid');
          path = '/api/public-listings/'+lot+(photo === null ? '' : '/photos/'+photo);
        } else if (url.searchParams.has('offset')) path += '?offset='+encodeURIComponent(url.searchParams.get('offset'));
      }
      if (method==='GET' && url.searchParams.has('progress') && /^\/api\/public-listings\/[a-f0-9-]{36}$/.test(path)) path+='?progress';
      const owner = req.headers.cookie?.match(/(?:^|;\s*)(alusathi_market_owner=[a-f0-9]{64})(?:;|$)/);
      if (owner) headers.cookie = owner[1];
      const ip = (env.VERCEL === '1' && req.headers['x-real-ip']) || req.socket?.remoteAddress || 'unknown';
      headers['x-client-id'] = createHash('sha256').update(ip).digest('hex');
    } else if (buyerRequests) {
      const url = new URL(req.url, site);
      if (url.pathname !== '/api/buyer-requests') return error(404, 'path');
      path = url.pathname + url.search;
      const owner = req.headers.cookie?.match(/(?:^|;\s*)(alusathi_request_owner=[a-f0-9]{64})(?:;|$)/);
      if (owner) headers.cookie = owner[1];
      const ip = (env.VERCEL === '1' && req.headers['x-real-ip']) || req.socket?.remoteAddress || 'unknown';
      headers['x-client-id'] = createHash('sha256').update(ip).digest('hex');
    }
    let body;
    if (method !== 'GET') {
      headers.origin = site;
      headers['x-alusathi-request'] = '1';
      if (method !== 'DELETE') {
        if (!/^application\/json(?:;|$)/i.test(req.headers['content-type'] || '')) return error(415,'json_required');
        headers['content-type'] = 'application/json';
        const limit = lots ? 4300000 : 12000;
        body = req.body;
        if (body === undefined) {
          const chunks = [];
          let size = 0;
          for await (const chunk of req) {
            size += Buffer.byteLength(chunk);
            if (size > limit) return error(413,'too_large');
            chunks.push(Buffer.from(chunk));
          }
          body = Buffer.concat(chunks);
        } else if (typeof body !== 'string' && !Buffer.isBuffer(body)) body = JSON.stringify(body);
        if (Buffer.byteLength(body) > limit) return error(413,'too_large');
      }
    }
    const result = cloud ? await (await import('./agent-cloud.mjs')).handleHosted(path,{method,headers,body,account}) : await request(worker+path,{method,headers,body,redirect:'manual',signal:AbortSignal.timeout(12000)});
    if (result.status === 302 && /^\/marketplace\/listing-photos\/potato-0[123]\.webp$/.test(result.headers.get('location'))) {
      res.statusCode=302;
      res.setHeader('Location',result.headers.get('location'));
      return res.end();
    }
    if (![200,204,400,401,403,404,405,409,413,415,429,503].includes(result.status)) return error(502,'unexpected_worker_response');
    const cookie = result.headers.get('set-cookie');
    if ((lots && cookie?.startsWith('alusathi_market_owner=')) || (buyerRequests && cookie?.startsWith('alusathi_request_owner='))) res.setHeader('Set-Cookie', cookie);
    res.setHeader('Content-Type',result.headers.get('content-type')==='image/jpeg'?'image/jpeg':'application/json');
    res.statusCode=result.status;
    res.end(Buffer.from(await result.arrayBuffer()));
  } catch { return error(503,'worker_unavailable'); }
}
