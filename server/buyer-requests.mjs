import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { FARMER_LOCATIONS } from '../src/data/farmer-locations.ts';

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const phone = /^\+?[0-9]{8,15}$/;
const day = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Dhaka' });
const text = (value, max) => typeof value === 'string' ? value.trim().slice(0, max) : '';
const ownerHash = value => createHash('sha256').update(value).digest('hex');

export function createBuyerRequests(file, { siteOrigin } = {}) {
  mkdirSync(dirname(resolve(file)), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS buyer_requests (id TEXT PRIMARY KEY, owner TEXT NOT NULL, due TEXT NOT NULL, payload TEXT NOT NULL, updated TEXT NOT NULL)');
  const list = db.prepare('SELECT payload FROM buyer_requests WHERE due >= ? ORDER BY updated DESC LIMIT 100');
  const mine = db.prepare('SELECT payload FROM buyer_requests WHERE owner=? AND due >= ? ORDER BY updated DESC');
  const write = db.prepare('INSERT INTO buyer_requests VALUES (?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET due=excluded.due,payload=excluded.payload,updated=excluded.updated WHERE buyer_requests.owner=excluded.owner');
  const remove = db.prepare('DELETE FROM buyer_requests WHERE id=? AND owner=?');
  const count = db.prepare('SELECT count(*) AS total FROM buyer_requests WHERE owner=?');
  const total = db.prepare('SELECT count(*) AS total FROM buyer_requests');
  const expire = db.prepare('DELETE FROM buyer_requests WHERE due < ?');
  const limits = new Map();
  const handler = async (req, res) => {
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
      const rows = own ? mine.all(ownerHash(token), today) : list.all(today);
      return reply(200, rows.map(row => JSON.parse(row.payload)));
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
    if (req.method === 'DELETE') return token && remove.run(id, ownerHash(token)).changes ? reply(200, { id }) : reply(404, { error: 'not_found' });
    if (req.headers['content-type']?.split(';')[0] !== 'application/json') return reply(415, { error: 'json_required' });
    try {
      const chunks = [];
      let bytes = 0;
      for await (const chunk of req) {
        bytes += chunk.length;
        if (bytes > 12000) return reply(413, { error: 'too_large' });
        chunks.push(chunk);
      }
      const v = JSON.parse(Buffer.concat(chunks).toString());
      const readyDate = v?.readyDate;
      const number = v?.contact?.phone;
      if (v?.shareContact !== true || typeof number !== 'string' || !phone.test(number) ||
          typeof v.district !== 'string' || typeof readyDate !== 'string' || !Object.hasOwn(FARMER_LOCATIONS, v.district) ||
          !Number.isFinite(v.quantity) || v.quantity <= 0 || v.quantity > 1000000 ||
          !Number.isFinite(v.budget) || v.budget < 0 || v.budget > 100000000 ||
          !/^\d{4}-\d{2}-\d{2}$/.test(readyDate || '') || readyDate < today ||
          !Number.isFinite(Date.parse(readyDate)) || new Date(readyDate).toISOString().slice(0, 10) !== readyDate) return reply(400, { error: 'invalid' });
      const record = { id, district: v.district, variety: text(v.variety, 60), quantity: v.quantity, readyDate, budget: v.budget, note: text(v.note, 240), contact: { phone: number, name: text(v.contact.name, 100) } };
      expire.run(today);
      if (!token) return reply(403, { error: 'cookies_required' });
      const owner = ownerHash(token);
      const existing = db.prepare('SELECT owner FROM buyer_requests WHERE id=?').get(id);
      if (existing && existing.owner !== owner) return reply(404, { error: 'not_found' });
      if (!existing && (count.get(owner).total >= 100 || total.get().total >= 2000)) return reply(429, { error: 'limit' });
      write.run(id, owner, readyDate, JSON.stringify(record), new Date().toISOString());
      setOwner(token);
      return reply(200, { id });
    } catch (error) {
      return reply(error instanceof SyntaxError ? 400 : 503, { error: 'could_not_publish' });
    }
  };
  handler.close = () => db.close();
  return handler;
}
