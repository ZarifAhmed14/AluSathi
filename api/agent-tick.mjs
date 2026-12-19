import { timingSafeEqual } from 'node:crypto';
import { runPending } from '../server/agent-cloud.mjs';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({error:'method'});
  const secret = process.env.ALUSATHI_SCHEDULER_SECRET;
  const actual = Buffer.from(req.headers.authorization || '');
  const expected = Buffer.from('Bearer ' + (secret || ''));
  if (!secret || actual.length !== expected.length || !timingSafeEqual(actual, expected))
    return res.status(401).json({error:'unauthorized'});
  try {
    await runPending();
    return res.status(200).json({ok:true});
  } catch {
    return res.status(503).json({error:'queue_unavailable'});
  }
}
