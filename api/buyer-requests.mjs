import { forward } from '../server/hosted-gateway.mjs';
import { buyerHandler } from '../server/buyer-handler.mjs';

const { ALUSATHI_BUYER_SECRET, ALUSATHI_SITE_ORIGIN, VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY } = process.env;

const hosted = buyerHandler(async (operation, actor, _today, request_id = null, record_data = null, client_hash = null) => {
  const response = await fetch(VITE_SUPABASE_URL + '/rest/v1/rpc/alusathi_buyer_requests', {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(9000),
    headers: { apikey: VITE_SUPABASE_PUBLISHABLE_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({secret: ALUSATHI_BUYER_SECRET.trim(), operation, actor, request_id, record_data, client_hash}),
  });
  if (!response.ok) throw new Error('Buyer database unavailable');
  return response.json();
}, ALUSATHI_SITE_ORIGIN?.trim());

export default async function handler(req, res) {
  if (!ALUSATHI_BUYER_SECRET || !ALUSATHI_SITE_ORIGIN) return forward(req, res, 'buyer-requests');
  req.headers['x-client-id'] = req.headers['x-real-ip'] || req.socket.remoteAddress;
  try {
    await hosted(req, res);
  } catch {
    res.statusCode = 503;
    res.end(JSON.stringify({error:'unavailable'}));
  }
}
