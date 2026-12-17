import { createServer } from 'node:http';
import { timingSafeEqual } from 'node:crypto';
import { isAbsolute } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createBuyerRequests } from './buyer-requests.mjs';
import { createPublicListings } from './public-listings.mjs';
import { createLocalAgents } from './local-agents.mjs';

export function createWorker(env = process.env) {
  const { ALUSATHI_WORKER_TOKEN: secret, ALUSATHI_SITE_ORIGIN: siteOrigin, ALUSATHI_LISTINGS_DB: file } = env;
  if (!secret || secret.length < 32 || !file || !isAbsolute(file) || !siteOrigin?.startsWith('https://') ||
      new URL(siteOrigin).origin !== siteOrigin) throw Error('Set an HTTPS site origin, worker token and absolute database path');
  const expected = Buffer.from(secret);
  const authorized = req => {
    const received = Buffer.from(req.headers['x-worker-token'] || '');
    return received.length === expected.length && timingSafeEqual(expected, received);
  };
  const requests = createBuyerRequests(file, { siteOrigin });
  let agents;
  const listings = createPublicListings(file,{siteOrigin,onPublish:(lot,prefs)=>agents.enqueue(lot,prefs)});
  agents = createLocalAgents(file,{
    groqKey: env.GROQ_FREE_CONFIRMED === 'true' ? env.GROQ_API_KEY : '',
    aiKey: env.OPENROUTER_API_KEY, searchKey: env.BRAVE_SEARCH_API_KEY,
    authorize: (req,write) => authorized(req) && (!write ||
      (req.headers.origin === siteOrigin && req.headers['x-alusathi-request'] === '1'))
  });
  const server = createServer(async(req,res)=>{
    res.setHeader('Cache-Control','no-store');
    if (!authorized(req)) { res.writeHead(403); return res.end(); }
    try {
      if (new URL(req.url, siteOrigin).pathname === '/api/buyer-requests') return await requests(req,res);
      if (req.url === '/api/local-agents') return await agents.handle(req,res);
      if (/^\/api\/public-listings(?:[/?]|$)/.test(req.url)) return await listings(req,res);
      res.writeHead(404); res.end();
    } catch {
      if (!res.headersSent) res.writeHead(503);
      res.end();
    }
  });
  return {server, async close(){
    await new Promise(resolve=>server.close(resolve));
    await agents.close();
    listings.close();
    requests.close();
  }};
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const worker = createWorker();
  worker.server.listen(Number(process.env.PORT || 8787), '127.0.0.1');
  for (const signal of ['SIGTERM','SIGINT']) process.once(signal,()=>void worker.close());
}
