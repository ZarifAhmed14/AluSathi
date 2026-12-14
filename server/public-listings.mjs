import { DatabaseSync } from 'node:sqlite';
import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { FARMER_LOCATIONS } from '../src/data/farmer-locations.ts';

const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const photoSource = value => typeof value === 'string' && value.length <= 1_400_000 &&
  (/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/=]+$/.test(value) || /^\/marketplace\/listing-photos\/potato-0[123]\.webp$/.test(value));
const text = (value, max) => typeof value === 'string' ? value.trim().slice(0, max) : '';
const phone = value => /^\+?[0-9]{8,15}$/.test(value || '') ? value : '';
const validDay = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0,10) === value;

function validate(value, id) {
  if (!value || value.id !== id || !(Object.hasOwn(FARMER_LOCATIONS, value.district) || value.district === "Other") || !validDay(value.readyDate) ||
    !Number.isFinite(value.quantityKg) || value.quantityKg <= 0 || value.quantityKg > 100000 ||
    !Number.isFinite(value.askingPriceKg) || value.askingPriceKg <= 0 || value.askingPriceKg > 10000 ||
    !Array.isArray(value.photos) || !value.photos.length || value.photos.length > 3 || value.photos.some(p => !photoSource(p?.src))) throw new Error('invalid');
  const sharing = value.contactSharingEnabled === true;
  return { id, variety: text(value.variety, 60) || 'Potatoes', quantityKg: value.quantityKg, askingPriceKg: value.askingPriceKg,
    district: value.district, districtBn: FARMER_LOCATIONS[value.district]?.bn || "অন্য জেলা", upazila: text(value.upazila, 60), readyDate: value.readyDate,
    farmerName: text(value.farmerName, 100), notes: text(value.notes, 300), storageDescription: text(value.storageDescription, 200),
    condition: ['harvested','cold-storage','unharvested'].includes(value.condition) ? value.condition : 'harvested',
    purpose: ['table','seed','processing'].includes(value.purpose) ? value.purpose : 'unknown',
    contactSharingEnabled: sharing, phone: sharing ? phone(value.phone) : '', whatsapp: sharing ? phone(value.whatsapp) : '',
    photos: value.photos.map(p => ({ src: p.src })), updatedAt: new Date().toISOString(), sample: false };
}

export function createPublicListings(file, { onPublish = () => {}, siteOrigin } = {}) {
  mkdirSync(dirname(resolve(file)), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS public_listings (id TEXT PRIMARY KEY, owner_hash TEXT NOT NULL, payload TEXT NOT NULL, updated_at TEXT NOT NULL); CREATE INDEX IF NOT EXISTS public_listings_owner ON public_listings(owner_hash);');
  db.exec('CREATE TABLE IF NOT EXISTS pending_publications (id TEXT PRIMARY KEY, revision TEXT NOT NULL, preferences TEXT NOT NULL)');
  const pending = db.prepare('INSERT OR REPLACE INTO pending_publications VALUES (?,?,?)');
  const ack = db.prepare('DELETE FROM pending_publications WHERE id=? AND revision=?');
  const read = db.prepare('SELECT payload FROM public_listings WHERE id=?');
  const recent = db.prepare('SELECT payload FROM public_listings ORDER BY updated_at DESC, id LIMIT 2000 OFFSET ?');
  const write = db.prepare('INSERT INTO public_listings(id,owner_hash,payload,updated_at) VALUES (?,?,?,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload,updated_at=excluded.updated_at WHERE public_listings.owner_hash=excluded.owner_hash');
  const count = db.prepare('SELECT count(*) AS total FROM public_listings WHERE owner_hash=?');
  const remove = db.prepare('DELETE FROM public_listings WHERE id=? AND owner_hash=?');
  const attempts = new Map();
  const publicLot = raw => {
    const lot = JSON.parse(raw);
    return { ...lot, farmerPhone:lot.phone, farmerWhatsapp:lot.whatsapp, photos: lot.photos.map((_p, i) => ({ src: `/api/public-listings/${lot.id}/photos/${i}` })), photo: `/api/public-listings/${lot.id}/photos/0`, shared: true };
  };
  const handler = async (request, response) => {
    const send = (status, data) => { response.statusCode = status; response.setHeader('Content-Type','application/json'); response.end(JSON.stringify(data)); };
    response.setHeader('Cache-Control','no-store'); response.setHeader('X-Content-Type-Options','nosniff');
    const url = new URL(request.url, 'http://localhost');
    const parts = url.pathname.replace(/^\/api\/public-listings\/?/, '').split('/').filter(Boolean);
    const id = parts[0];
    if (id && !uuid.test(id)) return send(400,{ error:'invalid' });
    if (request.method === 'GET') {
      if (!id) {
        const offset = Number(url.searchParams.get('offset') || 0);
        if (!Number.isSafeInteger(offset) || offset < 0 || offset > 100000) return send(400,{error:'invalid'});
        return send(200, recent.all(offset).map(row => publicLot(row.payload)));
      }
      const row = read.get(id); if (!row) return send(404,{error:'not_found'});
      if (parts.length === 1) return send(200, publicLot(row.payload));
      if (parts.length !== 3 || parts[1] !== 'photos' || !/^[012]$/.test(parts[2])) return send(404,{error:'not_found'});
      const src = JSON.parse(row.payload).photos[Number(parts[2])]?.src;
      if (!src) return send(404,{error:'not_found'});
      if (src.startsWith('/marketplace/')) { response.statusCode=302; response.setHeader('Location',src); response.end(); return; }
      response.setHeader('Content-Type','image/jpeg'); response.end(Buffer.from(src.split(',')[1],'base64')); return;
    }
    if (!['PUT','DELETE'].includes(request.method)) { response.setHeader('Allow','GET, PUT, DELETE'); return send(405,{error:'method'}); }
    const expected = siteOrigin || `http://${request.headers.host}`;
    if (request.headers.origin !== expected || (!siteOrigin && !['localhost','127.0.0.1','[::1]'].includes(new URL(expected).hostname)) || request.headers['x-alusathi-request'] !== '1') return send(403,{error:'origin'});
    if (!id || parts.length !== 1) return send(400,{error:'invalid'});
    const now = Date.now(), ip = (siteOrigin && request.headers['x-client-id']) || request.socket.remoteAddress || 'unknown';
    for (const [key, row] of attempts) if (row.until <= now) attempts.delete(key);
    const rate = attempts.get(ip) || { total:0, until:now+60000 };
    if (rate.total >= 30 || attempts.size >= 10000 && !attempts.has(ip)) return send(429,{error:'limit'});
    rate.total++; attempts.set(ip,rate);
    let token = request.headers.cookie?.match(/(?:^|;\s*)alusathi_market_owner=([a-f0-9]{64})(?:;|$)/)?.[1];
    if (!token) {
      token = randomBytes(32).toString('hex');
      response.setHeader('Set-Cookie',`alusathi_market_owner=${token}; HttpOnly; SameSite=Strict; Path=/api/public-listings; Max-Age=31536000${siteOrigin ? "; Secure" : ""}`);
    }
    const owner = createHash('sha256').update(token).digest('hex');
    if (request.method === 'DELETE') return remove.run(id, owner).changes ? send(200,{id}) : send(404,{error:'not_found'});
    if (request.headers['content-type']?.split(';')[0] !== 'application/json') return send(415,{error:'json_required'});
    try {
      const chunks=[]; let bytes=0;
      for await (const chunk of request) { bytes+=chunk.length; if (bytes>4_300_000) return send(413,{error:'too_large'}); chunks.push(chunk); }
      const input = JSON.parse(Buffer.concat(chunks).toString());
      const lot = validate(input, id);
      const previous = read.get(id);
      lot.createdAt = previous ? JSON.parse(previous.payload).createdAt || JSON.parse(previous.payload).updatedAt : lot.updatedAt;
      if (!previous && (count.get(owner).total >= 100 || db.prepare("SELECT count(*) AS total FROM public_listings").get().total >= 2000)) return send(429,{error:'limit'});
      const revision = randomBytes(16).toString('hex');
      const { minimumNetPrice, paymentTiming } = input.agentPreferences ?? {};
      const preferences = { minimumNetPrice, paymentTiming };
      db.exec('BEGIN IMMEDIATE');
      try {
        const result = write.run(id, owner, JSON.stringify(lot), lot.updatedAt);
        if (!result.changes) {
          db.exec('ROLLBACK');
          return send(404,{error:'not_found'});
        }
        pending.run(id, revision, JSON.stringify(preferences));
        db.exec('COMMIT');
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
      try {
        if (onPublish(lot, preferences)) ack.run(id, revision);
      } catch { /* Retry pending publication on the next worker poll. */ }
      return send(200,{id,updatedAt:lot.updatedAt});
    } catch (error) { return send(error.message === 'invalid' || error instanceof SyntaxError ? 400 : 503,{error:error.message === 'invalid' || error instanceof SyntaxError ? 'invalid' : 'unavailable'}); }
  };
  handler.close = () => db.close();
  return handler;
}
