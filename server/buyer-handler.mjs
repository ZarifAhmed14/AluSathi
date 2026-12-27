import { createHash, randomBytes } from 'node:crypto';
import { districtPlaces } from '../public/marketplace/districts.mjs';

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const phone = /^\+?[0-9]{8,15}$/;
const day = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Dhaka' });
const text = (value, max) => typeof value === 'string' ? value.trim().slice(0, max) : '';
const ownerHash = value => createHash('sha256').update(value).digest('hex');

export function buyerHandler(store, siteOrigin) {
  const limits = new Map();
  return async (req, res) => {
    const reply = (status, body) => {
      res.statusCode = status;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify(body));
    };
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    const today = day();
    const token = req.headers.cookie?.match(/(?:^|;\s*)alusathi_request_owner=([a-f0-9]{64})(?:;|$)/)?.[1];
    const setOwner = value => res.setHeader('Set-Cookie', 'alusathi_request_owner=' + value +
      '; HttpOnly; SameSite=Strict; Path=/api/buyer-requests; Max-Age=31536000' + (siteOrigin ? '; Secure' : ''));
    if (req.method === 'GET') {
      const own = new URL(req.url, 'http://localhost').searchParams.has('mine');
      if (own && !token) {
        setOwner(randomBytes(32).toString('hex'));
        return reply(200, []);
      }
      return reply(200, await store('GET', own ? ownerHash(token) : null, today));
    }
    if (!['PUT', 'DELETE'].includes(req.method)) return reply(405, { error: 'method' });
    const origin = siteOrigin || 'http://' + req.headers.host;
    if (req.headers.origin !== origin || req.headers['x-alusathi-request'] !== '1' ||
        (!siteOrigin && !['localhost','127.0.0.1','[::1]'].includes(new URL(origin).hostname))) return reply(403, { error: 'origin' });
    const id = new URL(req.url, origin).searchParams.get('id');
    if (!uuid.test(id || '')) return reply(400, { error: 'invalid' });
    const ip = (siteOrigin && req.headers['x-client-id']) || req.socket.remoteAddress || 'unknown';
    const now = Date.now();
    for (const [key, value] of limits) if (value.until <= now) limits.delete(key);
    const rate = limits.get(ip) || { total: 0, until: now + 60000 };
    if (rate.total >= 20 || (limits.size >= 10000 && !limits.has(ip))) return reply(429, { error: 'limit' });
    rate.total++;
    limits.set(ip, rate);
    const mutate = async record => {
      const code = await store(req.method, ownerHash(token), today, id, record, ownerHash(ip));
      if (code === 200) {
        if (record) setOwner(token);
        return reply(200, { id });
      }
      return reply(code, { error: code === 404 ? 'not_found' : code === 429 ? 'limit' : 'invalid' });
    };
    if (req.method === 'DELETE') return token ? mutate(null) : reply(404, {error:'not_found'});
    if (req.headers['content-type']?.split(';')[0] !== 'application/json') return reply(415, { error: 'json_required' });
    try {
      let body = req.body;
      if (body === undefined) {
        const chunks = [];
        let bytes = 0;
        for await (const chunk of req) {
          bytes += Buffer.byteLength(chunk);
          if (bytes > 12000) return reply(413, { error: 'too_large' });
          chunks.push(Buffer.from(chunk));
        }
        body = Buffer.concat(chunks).toString();
      }
      if (typeof body !== 'string') body = JSON.stringify(body);
      if (Buffer.byteLength(body) > 12000) return reply(413, {error:'too_large'});
      const v = JSON.parse(body);
      const readyDate = v?.readyDate;
      const number = v?.contact?.phone;
      if (v?.shareContact !== true || typeof number !== 'string' || !phone.test(number) ||
          typeof v.district !== 'string' || typeof readyDate !== 'string' || !Object.hasOwn(districtPlaces, v.district) ||
          !Number.isFinite(v.quantity) || v.quantity <= 0 || v.quantity > 1000000 ||
          !Number.isFinite(v.budget) || v.budget < 0 || v.budget > 100000000 ||
          !/^\d{4}-\d{2}-\d{2}$/.test(readyDate || '') || readyDate < today ||
          !Number.isFinite(Date.parse(readyDate)) || new Date(readyDate).toISOString().slice(0, 10) !== readyDate) return reply(400, { error: 'invalid' });
      const record = { id, fullOnly:v.fullOnly===true,
        transport:['buyer','farmer','shared'].includes(v.transport)?v.transport:null,
        purpose:['seed','processing','table'].includes(v.purpose)?v.purpose:null,
        packaging:text(v.packaging,60), district: v.district, variety: text(v.variety, 60), quantity: v.quantity, readyDate, budget: v.budget, note: text(v.note, 240), contact: { phone: number, name: text(v.contact.name, 100) } };
      if (!token) return reply(403, { error: 'cookies_required' });
      return await mutate(record);
    } catch (error) {
      return reply(error instanceof SyntaxError ? 400 : 503, { error: 'could_not_publish' });
    }
  };
}
